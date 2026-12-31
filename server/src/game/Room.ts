// Tek bir oyun odasının durumu ve kuralları.
// Gelen veriler bu sınıfa ulaşmadan önce socket katmanında doğrulanmış olur (bkz. validation/).

import {
  type Avatar,
  type ChatKind,
  type ChatMessage,
  type ClientToServer,
  CUSTOM_ONLY_CATEGORY,
  DEFAULT_SETTINGS,
  type DrawItem,
  type DrawOp,
  type ErrorCode,
  GAME_MODES,
  type GalleryItem,
  type GameMode,
  type Lang,
  LIMITS,
  type MessageKey,
  type MessageVars,
  type Phase,
  type ReactionKind,
  type ReportReason,
  type RoomState,
  type ServerToClient,
  type Settings,
  TEAM_IDS,
  type TeamId,
  type TeamsPublic,
  type TurnResult,
} from '@shared';
import type { Server, Socket } from 'socket.io';
import { BOT, CHAT, GALLERY, MODERATION, REACTIONS, TEAMS, TIMING } from '../config';
import { defaultReportSink, type ReportSink } from '../moderation/reports';
import { pickRandom, randomId, randomItem, randomToken } from '../utils/random';
import { isClose, normalizeGuess } from '../utils/text';
import { applySettings } from '../validation/settings';
import { blockKeyFor } from './blockKey';
import { botDrawOps, botWords } from './botDrawings';
import { DrawingBuffer } from './DrawingBuffer';
import { hintsDue, maskWord, maxHints, revealableIndexes } from './hints';
import { ImpostorGame } from './ImpostorGame';
import { uniqueName } from './names';
import { PracticeBot } from './PracticeBot';
import { gameOverNote } from './results';
import { DRAWER_POINTS_PER_GUESS, guessPoints } from './scoring';
import { TeamRaceGame } from './TeamRaceGame';
import { TelephoneGame } from './TelephoneGame';
import { categoryOf, decoysFor, isKnownWord, pickWords, wordPool } from './wordPicker';

export type IO = Server<ClientToServer, ServerToClient>;
export type GameSocket = Socket<ClientToServer, ServerToClient>;

export interface Player {
  /** Herkese açık kimlik (rastgele). */
  id: string;
  /** Gizli oturum anahtarı: yeniden bağlanırken oyuncuyu tanımak için. Asla yayınlanmaz. */
  sessionId: string;
  /** Odalar arasında değişmeyen, herkese açık kod: diğer oyuncular bununla engeller. */
  blockKey: string;
  socketId: string | null;
  name: string;
  avatar: Avatar;
  score: number;
  guessed: boolean;
  /** Son tepki zamanı (ms): tepkiler sınırsız ama aralarında kısa bekleme var. */
  lastReactAt: number;
  leaveTimer: NodeJS.Timeout | null;
  /** Bağlantısının koptuğu an (ms). */
  awaySince: number;
  /** Son sohbet mesajları: bildirim gelirse bağlam olarak eklenir. */
  recent: string[];
  /** Odaya ilk girdiği andaki mesaj sayacı: sohbet geçmişinde bundan öncesi ona gösterilmez. */
  chatFrom: number;
}

export type JoinResult = { ok: true; playerId: string } | { ok: false; error: ErrorCode };

/** Botun gerçek bağlantısı yoktur; hep bağlı görünsün diye bu ad kullanılır. Ona gönderilen olaylar kimseye gitmez. */
const BOT_SOCKET = 'bot';

const isActiveTurn = (phase: Phase) => phase === 'choosing' || phase === 'drawing';
const isInGame = (phase: Phase) => phase !== 'lobby' && phase !== 'gameEnd';
const isTelephone = (phase: Phase) => phase === 'telephone' || phase === 'reveal';

export class Room {
  players: Player[] = [];
  hostId: string | null = null;
  settings: Settings = { ...DEFAULT_SETTINGS, customWords: [] };
  phase: Phase = 'lobby';
  round = 0;
  drawerId: string | null = null;

  private queue: string[] = [];
  /** Klasik modda bu turda çizmiş oturumlar: çıkıp yeniden giren ikinci kez çizmesin. */
  private drewThisRound = new Set<string>();
  private choices: string[] = [];
  private word: string | null = null;
  private revealed = new Set<number>();
  private phaseStart = 0;
  private deadline = 0;
  private ticker: NodeJS.Timeout | null = null;
  /** Klasik modda odanın ortak tuvali. */
  private canvas = new DrawingBuffer();
  /** Kırık Telefon oyunu (sadece o modda). */
  private telephone: TelephoneGame | null = null;
  /** Sahtekâr oyunu (sadece o modda). */
  private impostor: ImpostorGame | null = null;
  /** Çizim Yarışı oyunu (sadece o modda). */
  private teamRace: TeamRaceGame | null = null;
  /** Oyuncu → takım. Her oyuncu katılınca bir takıma yerleşir; sadece takım modunda kullanılır. */
  private teamOf = new Map<string, TeamId>();
  /** Takım skorları: oyun sürerken ve oyun sonu ekranında. */
  private teamScore: Record<TeamId, number> = { red: 0, blue: 0 };
  /**
   * Bu odada gösterilmiş kelimeler (en eski başta). Yeni oyunda sıfırlanmaz: aynı grup art arda oynayınca
   * kelimeler tekrar etmesin. Havuz bitince en eskiler geri açılır (bkz. pickWords).
   */
  private usedWords = new Set<string>();
  private turnGains: Record<string, number> = {};
  private turnResult: TurnResult | null = null;
  /** Bu oyunda çizilen resimler: oyun sonunda istenince gönderilir, yeni oyunda sıfırlanır. */
  private gallery: GalleryItem[] = [];
  private galleryPoints = 0;
  /** Klasik modda bu turun çizeninin adı: çizen turu yarıda bırakıp çıksa da galeride adı görünsün. */
  private drawerName: string | null = null;
  private drawerKey: string | null = null;
  private msgId = 0;
  /** Oda sahibinin çıkardığı oyuncuların oturum anahtarları: aynı odaya geri giremezler. */
  private banned = new Set<string>();
  /** Bildirilen oyuncu → onu bildirenler (her kişi bir oyuncuyu bir kez bildirebilir). */
  private reports = new Map<string, Set<string>>();
  /** Bağlantısı kopan çizenin dönmesini bekleyen zamanlayıcı. */
  private drawerGraceTimer: NodeJS.Timeout | null = null;
  /** Bağlantısı kopan oda sahibinin dönmesini bekleyen zamanlayıcı (sayfa yenileme sahipliği kaybettirmesin). */
  private hostGraceTimer: NodeJS.Timeout | null = null;
  /** Bağlantısı koptuğu için sahipliği devredilen oyuncu: odadan çıkarılmadan dönerse sahipliği geri alır. */
  private awayHostId: string | null = null;
  /** Odadaki herkese giden son mesajlar: sayfayı yenileyen oyuncunun sohbeti boş kalmasın. */
  private chatLog: ChatMessage[] = [];
  /** Deneme odasındaki bot (diğer odalarda null). */
  private bot: PracticeBot | null = null;

  constructor(
    private readonly io: IO,
    readonly code: string,
    private readonly onEmpty: (room: Room) => void,
    private readonly reportSink: ReportSink = defaultReportSink,
    /** Anonim istatistik: bir oyun başladığında (sadece mod bilgisi). */
    private readonly onGameStart: (mode: GameMode) => void = () => {},
  ) {}

  // ---------- Oyuncu yönetimi ----------

  get connectedPlayers(): Player[] {
    return this.players.filter((p) => p.socketId !== null);
  }

  findPlayer(id: string): Player | undefined {
    return this.players.find((p) => p.id === id);
  }

  /** Oyuncuyu odaya ekler ya da aynı oturum anahtarıyla gelen oyuncuyu yeniden bağlar. */
  join(socket: GameSocket, sessionId: string, name: string, avatar: Avatar, lang?: Lang, recentWords: string[] = []): JoinResult {
    // Yeni odanın kelime dili, odayı kuranın arayüz diliyle başlar (oda sahibi lobide değiştirebilir).
    if (this.players.length === 0 && lang) this.settings.language = lang;
    if (this.banned.has(sessionId)) return { ok: false, error: 'banned' };
    let player = this.players.find((p) => p.sessionId === sessionId);

    if (player) {
      if (player.leaveTimer) clearTimeout(player.leaveTimer);
      player.leaveTimer = null;
      const previousSocket = player.socketId;
      if (previousSocket && previousSocket !== socket.id) {
        // Aynı oyuncu başka bir bağlantıdan döndü: eski bağlantı artık odanın yayınlarını almasın.
        this.io.in(previousSocket).socketsLeave(this.code);
      }
      player.socketId = socket.id;
      if (player.id === this.hostId) this.clearHostGrace();
      if (player.id === this.drawerId) this.clearDrawerGrace();
      // Bağlantısı koptuğu sırada sırası geldiyse atlanmıştı: bu turda çizmediyse sıraya geri girer.
      else if (!this.queue.includes(player.id)) this.queueLateDrawer(player);
      // Geri dönen oyuncu odadaki adını/avatarını korur.
      if (!previousSocket) this.system('returned', { name: player.name });
    } else {
      if (this.players.length >= this.settings.maxPlayers) return { ok: false, error: 'full' };
      name = uniqueName(
        name,
        this.players.map((p) => p.name),
        LIMITS.nameLength,
      );
      player = {
        id: randomId(),
        sessionId,
        blockKey: blockKeyFor(sessionId),
        socketId: socket.id,
        name,
        avatar,
        score: 0,
        guessed: false,
        lastReactAt: 0,
        leaveTimer: null,
        awaySince: 0,
        recent: [],
        chatFrom: this.msgId,
      };
      this.players.push(player);
      this.teamOf.set(player.id, this.smallerTeam());
      // Klasik oyun sürerken gelen oyuncu bu turun çizim sırasına eklenir: sonraki turu beklemesin
      // (son turda katılan hiç çizemezdi).
      this.queueLateDrawer(player);
      // Sahtekâr modunda bir sonraki turdan itibaren oyuna katılır.
      this.impostor?.addParticipant(player.id);
      this.system('joined', { name });
    }

    this.renewLongAway();
    this.rememberSeen(recentWords);
    if (!this.hostId || !this.findPlayer(this.hostId)) this.hostId = player.id;
    else if (player.id === this.awayHostId) this.makeHost(player);
    // Oda sahibi bekleme süresinden sonra hâlâ yoksa ve o sırada kimse bağlı değildiyse, dönen oyuncu devralır.
    else this.reassignHost();
    socket.join(this.code);
    this.broadcastState();
    this.sendPrivateState(socket, player);
    return { ok: true, playerId: player.id };
  }

  /**
   * Oyuncunun cihazında son görülen kelimeler en eski "kullanılmış" kelimeler olarak eklenir: yeni kurulan
   * odada önce taze kelimeler gelir, havuz bitince ilk geri açılanlar da bunlar olur.
   */
  private rememberSeen(words: string[]): void {
    const known = words.filter((w) => !this.usedWords.has(w) && (isKnownWord(w) || this.settings.customWords.includes(w)));
    if (known.length > 0) this.usedWords = new Set([...known, ...this.usedWords]);
  }

  /** Klasik oyun sürerken gelen (ya da geri dönen) oyuncu, bu turda çizmediyse çizim sırasına eklenir. */
  private queueLateDrawer(p: Player): void {
    if (!isActiveTurn(this.phase) && this.phase !== 'turnEnd') return;
    if (this.drewThisRound.has(p.sessionId)) return;
    this.queue.push(p.id);
  }

  /** Bağlantı koptu: oyuncunun geri dönmesi için kısa bir süre bekle. */
  disconnect(playerId: string): void {
    const p = this.findPlayer(playerId);
    if (!p) return;
    p.socketId = null;
    p.awaySince = Date.now();
    this.waitForReturn(p, TIMING.reconnectGraceMs);

    if (p.id === this.drawerId && isActiveTurn(this.phase)) {
      // Kısa kopmalarda (tünel, ağ değişimi) turu hemen bitirme: çizenin dönmesini bekle.
      this.system('drawerLost', { name: p.name });
      this.clearDrawerGrace();
      this.drawerGraceTimer = setTimeout(() => {
        this.drawerGraceTimer = null;
        const drawer = this.drawerId ? this.findPlayer(this.drawerId) : undefined;
        if (drawer && !drawer.socketId && isActiveTurn(this.phase)) {
          this.endTurn('drawerLeft');
        }
      }, TIMING.drawerGraceMs);
    } else {
      // Oyuncu sayısını hemen kontrol etme: sayfayı yenileyen oyuncu birkaç saniyede döner.
      // Gerçekten ayrıldıysa süre dolunca remove() bunu halleder.
      this.checkAllGuessed();
    }
    if (p.id === this.hostId) this.waitForHost();
    else this.reassignHost();
    this.telephone?.onPresenceChange();
    this.impostor?.onPresenceChange();
    this.teamRace?.onPresenceChange();
    this.broadcastState();
  }

  /** Süre dolunca oyuncuyu çıkarır; lobide bağlı kimse yoksa oda (davet linki) bir süre daha açık tutulur. */
  private waitForReturn(p: Player, ms: number): void {
    if (p.leaveTimer) clearTimeout(p.leaveTimer);
    p.leaveTimer = setTimeout(() => {
      const left = p.awaySince + TIMING.emptyLobbyMs - Date.now();
      const nobodyHere = this.phase === 'lobby' && !this.bot && this.connectedPlayers.length === 0;
      if (nobodyHere && left > 0) this.waitForReturn(p, Math.min(left, TIMING.reconnectGraceMs));
      else this.remove(p.id);
    }, ms);
  }

  /**
   * Boş lobiye biri girdi: uzun süredir uzakta olan oyuncu (ör. daveti gönderen) o anda düşmesin, dönmesi beklensin.
   * Toplam süre yine emptyLobbyMs'i aşmaz.
   */
  private renewLongAway(): void {
    for (const p of this.players) {
      const away = Date.now() - p.awaySince;
      if (!p.socketId && away >= TIMING.reconnectGraceMs)
        this.waitForReturn(p, Math.max(0, Math.min(TIMING.reconnectGraceMs, TIMING.emptyLobbyMs - away)));
    }
  }

  /** Oyuncuyu odadan tamamen çıkarır. */
  remove(playerId: string, socket?: GameSocket, reason: 'left' | 'kicked' | 'silent' = 'left'): void {
    const p = this.findPlayer(playerId);
    if (!p) return;
    if (p.leaveTimer) clearTimeout(p.leaveTimer);
    socket?.leave(this.code);
    this.players = this.players.filter((x) => x.id !== playerId);
    this.queue = this.queue.filter((id) => id !== playerId);
    this.teamOf.delete(playerId);
    this.reports.delete(playerId);
    for (const reporters of this.reports.values()) reporters.delete(playerId);
    if (reason !== 'silent') this.system(reason, { name: p.name });

    if (this.isBot(playerId)) this.removeBot();

    // Odada sadece bot kaldıysa da oda kapanır.
    if (this.players.every((x) => this.isBot(x.id))) {
      this.dispose();
      this.onEmpty(this);
      return;
    }
    // Oda sahibi kendisi çıktıysa (ya da bekleme süresi doldu) beklemeye gerek yok: hemen devredilir.
    if (playerId === this.hostId) this.clearHostGrace();
    if (playerId === this.awayHostId) this.awayHostId = null;
    this.reassignHost();
    if (p.id === this.drawerId && isActiveTurn(this.phase)) this.endTurn('drawerLeft');
    // Çizen çıktıysa da bakılır: 2 kişilik oyunda kalan oyuncu tek başına oynamasın.
    this.checkEnoughPlayers();
    this.checkAllGuessed();
    this.telephone?.onPresenceChange();
    this.impostor?.onPresenceChange();
    this.teamRace?.onPresenceChange();
    this.broadcastState();
  }

  /** Oda sahibi bir oyuncuyu çıkarır; çıkarılan aynı odaya geri giremez. */
  kick(hostId: string, targetId: string): void {
    if (hostId !== this.hostId || hostId === targetId) return;
    const target = this.findPlayer(targetId);
    if (target) this.expel(target);
  }

  /**
   * Bir oyuncuyu bildirir. Kayıt sadece sunucu günlüğüne gider. Odadaki diğer oyuncuların
   * yarısı aynı kişiyi bildirirse kişi odadan çıkarılır ve geri giremez.
   */
  report(reporterId: string, targetId: string, reason: ReportReason): void {
    const reporter = this.findPlayer(reporterId);
    const target = this.findPlayer(targetId);
    if (!reporter || !target || reporterId === targetId) return;
    const reporters = this.reports.get(targetId) ?? new Set<string>();
    if (reporters.has(reporterId)) {
      this.emitTo(reporter, 'chat:message', this.note('system', 'alreadyReported', { name: target.name }));
      return;
    }
    reporters.add(reporterId);
    this.reports.set(targetId, reporters);

    const others = this.players.length - 1;
    const needed = Math.max(MODERATION.minReportsForAutoKick, Math.ceil(others * MODERATION.autoKickRatio));
    const autoKick = reporters.size >= needed;
    // Bot bildirilince teşekkür edilir ama kayda geçmez: incelenecek bir kişi yok, gerçek şikâyetler arasına karışmasın.
    if (!this.isBot(target.id))
      this.reportSink({
        room: this.code,
        reason,
        target: { id: target.id, name: target.name },
        reporter: { id: reporter.id, name: reporter.name },
        recentMessages: [...target.recent],
        reportCount: reporters.size,
        autoKicked: autoKick,
      });
    // Bildirenin adı kimseye söylenmez; bildirilen kişiye de haber verilmez.
    this.emitTo(reporter, 'chat:message', this.note('system', 'reportThanks'));
    if (autoKick) this.expel(target, true);
  }

  /** Oyuncuyu odadan atar ve geri girmesini engeller (oda sahibi çıkarması ya da bildirimler). */
  private expel(target: Player, byReports = false): void {
    this.banned.add(target.sessionId);
    this.reports.delete(target.id);
    if (target.socketId) {
      this.io.to(target.socketId).emit('room:kicked');
      this.io.in(target.socketId).socketsLeave(this.code);
    }
    if (byReports) this.system('autoKicked', { name: target.name });
    this.remove(target.id, undefined, byReports ? 'silent' : 'kicked');
  }

  /** Odanın zamanlayıcılarını durdurur (oda kapanırken). */
  dispose(): void {
    this.stopTicker();
    this.bot?.stop();
    this.clearDrawerGrace();
    this.clearHostGrace();
    this.telephone?.dispose();
    this.impostor?.dispose();
    this.teamRace?.dispose();
    for (const p of this.players) if (p.leaveTimer) clearTimeout(p.leaveTimer);
  }

  private clearDrawerGrace(): void {
    if (this.drawerGraceTimer) clearTimeout(this.drawerGraceTimer);
    this.drawerGraceTimer = null;
  }

  private clearHostGrace(): void {
    if (this.hostGraceTimer) clearTimeout(this.hostGraceTimer);
    this.hostGraceTimer = null;
  }

  /** Oda sahibinin bağlantısı koptu: hemen devretme, kısa bir süre dönmesini bekle. */
  private waitForHost(): void {
    if (this.hostGraceTimer) return;
    this.hostGraceTimer = setTimeout(() => {
      this.hostGraceTimer = null;
      this.reassignHost();
      this.broadcastState();
    }, TIMING.hostGraceMs);
  }

  /** Oda sahibi bağlı değilse sahipliği ilk bağlı oyuncuya verir (sahibin dönmesi beklenirken vermez). */
  private reassignHost(): void {
    if (this.hostGraceTimer) return;
    const host = this.hostId ? this.findPlayer(this.hostId) : undefined;
    if (host?.socketId) return;
    const next = this.connectedPlayers.find((p) => !this.isBot(p.id));
    if (next && next.id !== this.hostId) {
      // Sahip odadaysa sadece bağlantısı kopmuştur. Arada başkaları da koparsa ilk sahibin hakkı korunur.
      if (host) this.awayHostId ??= host.id;
      this.makeHost(next);
    }
  }

  private makeHost(player: Player): void {
    this.clearHostGrace();
    this.hostId = player.id;
    if (player.id === this.awayHostId) this.awayHostId = null;
    this.system('newHost', { name: player.name });
    this.sendCustomWords(player);
  }

  private checkEnoughPlayers(): void {
    if (!isInGame(this.phase)) return;
    if (this.connectedPlayers.length < 2) {
      this.system('notEnoughPlayers');
      this.backToLobby();
    }
  }

  // ---------- Ayarlar & oyun akışı ----------

  updateSettings(playerId: string, input: unknown): void {
    if (playerId !== this.hostId || this.phase !== 'lobby') return;
    this.settings = applySettings(this.settings, input, this.players.length);
    this.broadcastState();
    const host = this.findPlayer(playerId);
    if (host) this.sendCustomWords(host);
  }

  start(playerId: string): void {
    if (playerId !== this.hostId || this.phase !== 'lobby') return;
    const mode = GAME_MODES.find((m) => m.id === this.settings.mode) ?? GAME_MODES[0];
    if (this.connectedPlayers.length < mode.minPlayers) {
      this.system('modeNeedsPlayers', { mode: mode.id, count: mode.minPlayers });
      return;
    }
    if (wordPool(this.settings).length < 3) {
      this.system('needWords', { count: 3 });
      return;
    }
    for (const p of this.players) p.score = 0;
    this.clearGallery();
    this.onGameStart(this.settings.mode);
    if (this.settings.mode === 'telephone') {
      this.startTelephone();
      return;
    }
    if (this.settings.mode === 'impostor') {
      this.startImpostor();
      return;
    }
    if (this.settings.mode === 'teams') {
      this.startTeams();
      return;
    }
    this.round = 1;
    this.queue = this.drawOrder();
    this.drewThisRound.clear();
    if (this.bot) this.system('practiceStarted', { name: this.findPlayer(this.bot.playerId)?.name ?? BOT.name });
    else this.system('gameStarted');
    this.nextTurn();
  }

  restart(playerId: string): void {
    if (playerId !== this.hostId || this.phase !== 'gameEnd') return;
    this.backToLobby();
    // Deneme odasında ayarlanacak bir şey ya da beklenecek kimse yok: doğrudan yeni oyun.
    if (this.bot) this.start(playerId);
  }

  chooseWord(playerId: string, index: number): void {
    if (this.phase !== 'choosing' || playerId !== this.drawerId) return;
    const word = this.choices[index];
    if (word) this.beginDrawing(word);
  }

  private backToLobby(): void {
    this.stopTicker();
    this.bot?.stop();
    this.clearDrawerGrace();
    this.telephone?.dispose();
    this.telephone = null;
    this.impostor?.dispose();
    this.impostor = null;
    this.teamRace?.dispose();
    this.teamRace = null;
    this.teamScore = { red: 0, blue: 0 };
    this.phase = 'lobby';
    this.round = 0;
    this.drawerId = null;
    this.word = null;
    this.turnResult = null;
    this.clearGallery();
    this.canvas.reset();
    for (const p of this.players) {
      p.score = 0;
      p.guessed = false;
    }
    this.io.to(this.code).emit('draw:history', []);
    this.broadcastState();
  }

  private nextTurn(): void {
    this.stopTicker();
    const drawer = this.nextDrawer();
    if (drawer === 'gameOver') {
      this.endGame();
      return;
    }
    if (!drawer) {
      this.backToLobby();
      return;
    }

    this.phase = 'choosing';
    this.drawerId = drawer.id;
    this.drawerName = drawer.name;
    this.drawerKey = drawer.blockKey;
    this.drewThisRound.add(drawer.sessionId);
    this.word = null;
    // Bot sadece hazır resmi olan kelimeleri çizebilir.
    this.choices = this.isBot(drawer.id)
      ? pickWords(botWords(this.settings.language), this.usedWords, 1)
      : pickWords(wordPool(this.settings), this.usedWords, 3);
    this.canvas.reset();
    this.turnGains = {};
    this.turnResult = null;
    for (const p of this.players) {
      p.guessed = false;
    }
    this.setPhaseTimer(TIMING.chooseMs);
    this.io.to(this.code).emit('draw:history', []);
    this.broadcastState();
    this.emitTo(drawer, 'word:choices', this.choices);
    if (this.isBot(drawer.id)) this.bot?.choose();
  }

  /** Turun çizim sırası. Deneme odasında önce bot çizer: yeni gelen oyuncu oyunu görerek öğrensin. */
  private drawOrder(): string[] {
    const ids = this.connectedPlayers.map((p) => p.id);
    return [...ids.filter((id) => this.isBot(id)), ...ids.filter((id) => !this.isBot(id))];
  }

  /** Sıradaki çizeni bulur; tur biterse yeni tura geçer. Oyun bittiyse 'gameOver'. */
  private nextDrawer(): Player | 'gameOver' | null {
    for (;;) {
      if (this.queue.length === 0) {
        this.round++;
        if (this.round > this.settings.rounds) return 'gameOver';
        this.queue = this.drawOrder();
        this.drewThisRound.clear();
        if (this.queue.length === 0) return null;
      }
      const p = this.findPlayer(this.queue.shift() as string);
      if (p?.socketId) return p;
    }
  }

  private beginDrawing(word: string): void {
    this.phase = 'drawing';
    this.word = word;
    this.usedWords.add(word);
    this.revealed.clear();
    this.setPhaseTimer(this.settings.drawTime * 1000);
    this.broadcastState();
    const drawer = this.drawerId ? this.findPlayer(this.drawerId) : undefined;
    if (drawer) {
      this.emitTo(drawer, 'word:secret', word);
      this.system('drawing', { name: drawer.name });
    }
    const { language } = this.settings;
    if (this.isBot(this.drawerId)) this.bot?.draw(botDrawOps(word, language));
    else this.bot?.guess([...decoysFor(word, language, BOT.wrongGuesses), word]);
  }

  private endTurn(reason: TurnResult['reason']): void {
    if (!isActiveTurn(this.phase)) return;
    this.bot?.stop();
    this.clearDrawerGrace();
    const word = this.word ?? '';
    this.phase = 'turnEnd';
    this.turnResult = { word, drawerId: this.drawerId, gains: { ...this.turnGains }, reason };
    if (word) this.archive(word, { name: this.drawerName, blockKey: this.drawerKey }, null, this.canvas.items);
    this.setPhaseTimer(TIMING.turnEndMs);
    if (word) this.system('wordWas', { word });
    this.broadcastState();
  }

  private endGame(): void {
    this.stopTicker();
    this.phase = 'gameEnd';
    this.drawerId = null;
    this.word = null;
    this.round = this.settings.rounds;
    this.announceResult();
    this.broadcastState();
  }

  /** Oyun sonu mesajı: kazanan, beraberlik ya da kimse puan alamadı. */
  private announceResult(): void {
    const { key, vars } = gameOverNote(this.players);
    this.system(key, vars);
  }

  // ---------- Galeri ----------

  /** Biten turun çizimini galeriye ekler (boşsa ya da sınır dolduysa eklemez). */
  private archive(
    word: string,
    drawer: { name: string | null; blockKey: string | null } | null,
    team: TeamId | null,
    drawing: DrawItem[],
    together = false,
  ): void {
    if (drawing.length === 0 || this.gallery.length >= GALLERY.maxItems) return;
    const points = drawing.reduce((n, it) => n + (it.k === 'stroke' ? it.pts.length / 2 : 1), 0);
    if (this.galleryPoints + points > GALLERY.maxPoints) return;
    this.galleryPoints += points;
    // Kopya: tuval yeni turda sıfırlansa da galerideki çizim değişmesin.
    const copy = drawing.map((it) => (it.k === 'stroke' ? { ...it, pts: [...it.pts] } : { ...it }));
    this.gallery.push({
      word,
      drawerName: drawer?.name ?? null,
      drawerKey: drawer?.blockKey ?? null,
      team,
      together,
      drawing: copy,
    });
  }

  private clearGallery(): void {
    this.gallery = [];
    this.galleryPoints = 0;
  }

  /** Oyun sonu galerisini isteyen oyuncuya gönderir (sadece oyun bittiğinde). */
  sendGallery(socket: Socket<ClientToServer, ServerToClient>): void {
    if (this.phase === 'gameEnd') socket.emit('game:gallery', this.gallery);
  }

  // ---------- Zamanlayıcı ----------

  private setPhaseTimer(ms: number): void {
    this.phaseStart = Date.now();
    this.deadline = this.phaseStart + ms;
    if (!this.ticker) this.ticker = setInterval(() => this.tick(), TIMING.tickMs);
  }

  private stopTicker(): void {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  private tick(): void {
    const now = Date.now();
    if (this.phase === 'drawing' && this.word) this.updateHints(now);
    if (now < this.deadline) return;
    if (this.phase === 'choosing') this.beginDrawing(randomItem(this.choices));
    else if (this.phase === 'drawing') this.endTurn('time');
    else if (this.phase === 'turnEnd') this.nextTurn();
  }

  private updateHints(now: number): void {
    if (!this.word) return;
    const progress = (now - this.phaseStart) / (this.deadline - this.phaseStart);
    if (this.revealed.size >= Math.min(hintsDue(this.word, progress), maxHints(this.word))) return;
    const candidates = revealableIndexes(this.word, this.revealed);
    if (candidates.length === 0) return;
    this.revealed.add(randomItem(candidates));
    this.broadcastState();
  }

  // ---------- Tahmin & sohbet ----------

  /** `text` socket katmanında temizlenmiş olmalı. */
  chat(playerId: string, text: string): void {
    const p = this.findPlayer(playerId);
    if (!p) return;
    // Bildirim gelirse bağlam olsun diye son birkaç mesaj tutulur (sadece bellekte, oda kapanınca silinir).
    p.recent = [...p.recent.slice(-(MODERATION.recentMessages - 1)), text];

    if (this.teamRace && this.phase === 'teams') {
      this.teamChat(p, text);
      return;
    }

    if (this.impostor?.revealsWord(text)) {
      this.emitTo(p, 'chat:message', this.note('close', 'impostorNoWord'));
      return;
    }

    if (this.phase === 'drawing' && this.word) {
      // Çizen ve bilenler sadece kendi aralarında konuşur: kelime sızmasın.
      if (p.id === this.drawerId || p.guessed) {
        const msg = this.msg('insider', text, p);
        for (const other of this.players) {
          if (other.id === this.drawerId || other.guessed) this.emitTo(other, 'chat:message', msg);
        }
        return;
      }

      const guess = normalizeGuess(text);
      const target = normalizeGuess(this.word);
      if (guess === target) {
        this.correctGuess(p);
        return;
      }
      if (isClose(guess, target)) this.emitTo(p, 'chat:message', this.note('close', 'close', { text }));
    }

    this.broadcastMessage(this.msg('chat', text, p));
  }

  private correctGuess(p: Player): void {
    const points = guessPoints(this.players.filter((x) => x.guessed).length);
    p.guessed = true;
    this.addPoints(p, points);

    const drawer = this.drawerId ? this.findPlayer(this.drawerId) : undefined;
    if (drawer) this.addPoints(drawer, DRAWER_POINTS_PER_GUESS);

    this.broadcastMessage(this.note('correct', 'guessed', { name: p.name, points }));
    if (this.word) this.emitTo(p, 'word:secret', this.word);
    this.broadcastState();
    this.checkAllGuessed();
  }

  private addPoints(p: Player, points: number): void {
    p.score += points;
    this.turnGains[p.id] = (this.turnGains[p.id] ?? 0) + points;
  }

  private checkAllGuessed(): void {
    if (this.phase !== 'drawing') return;
    // Bağlantısı anlık kopanlar da tahmin edecek sayılır: kısa kopmada tur erkenden bitmesin.
    // Gerçekten ayrılan oyuncu remove() ile listeden çıkar.
    const guessers = this.players.filter((p) => p.id !== this.drawerId);
    if (guessers.length > 0 && guessers.every((p) => p.guessed)) this.endTurn('allGuessed');
  }

  react(playerId: string, kind: ReactionKind): void {
    const p = this.findPlayer(playerId);
    if (!p || this.phase !== 'drawing' || p.id === this.drawerId) return;
    const now = Date.now();
    if (now - p.lastReactAt < REACTIONS.cooldownMs) return;
    p.lastReactAt = now;
    this.io.to(this.code).emit('reaction', { kind, name: p.name, fromKey: p.blockKey });
  }

  // ---------- Çizim ----------

  /** Sadece sıradaki çizen, çizim aşamasında çizebilir. `op` doğrulanmış olmalı. */
  canDraw(playerId: string): boolean {
    if (this.impostor) return this.impostor.isTurnOf(playerId);
    if (this.teamRace) return this.teamRace.drawerTeam(playerId) !== null;
    return this.phase === 'drawing' && playerId === this.drawerId;
  }

  /**
   * Çizim işlemini geçmişe ekleyip diğer oyunculara iletir. Kabul edilmezse false döner;
   * bu durumda çağıran, çizenin ekranını sunucudaki geçmişle yeniden eşitlemelidir.
   */
  draw(socket: GameSocket, playerId: string, op: DrawOp): boolean {
    if (this.teamRace) {
      // Takım modunda çizim sadece çizenin kendi takımına gider.
      const team = this.teamRace.draw(playerId, op);
      if (!team) return false;
      for (const p of this.teamMembers(team)) if (p.id !== playerId) this.emitTo(p, 'draw:op', op);
      return true;
    }
    const allowed = this.impostor ? this.impostor.allowOp(playerId, op) : this.canDraw(playerId);
    if (this.impostor && (op.t === 'start' || op.t === 'fill' || op.t === 'shape')) {
      // Ortak tuval: her çizginin sahibi belli olsun ki engelleyen oyuncu onu gizleyebilsin.
      op = { ...op, by: this.findPlayer(playerId)?.blockKey };
    }
    if (!allowed || !this.canvas.apply(op)) return false;
    socket.to(this.code).emit('draw:op', op);
    this.impostor?.afterOp(op);
    return true;
  }

  /** İşlem odaya ulaşmadan reddedildi (ör. istek sınırı): açık çizgiyi kapat. */
  rejectDraw(playerId: string): void {
    if (this.teamRace) this.teamRace.rejectDraw(playerId);
    else this.canvas.reject();
  }

  /** Oyuncunun görmesi gereken tuval: Kırık Telefon'da kendi taslağı, takım modunda takımının tuvali, diğerlerinde ortak tuval. */
  private canvasFor(playerId: string) {
    if (this.teamRace) return this.teamRace.canvasFor(this.teamOf.get(playerId));
    return this.telephone?.draftOf(playerId) ?? this.canvas.items;
  }

  /** Oyuncunun ekranındaki tahtayı sunucudaki çizimle eşitler. */
  syncDrawing(socket: GameSocket, playerId: string): void {
    socket.emit('draw:history', this.canvasFor(playerId));
  }

  /** Socket'i odanın yayınlarından çıkarır (oyuncuya dokunmadan). */
  leaveChannel(socket: GameSocket): void {
    socket.leave(this.code);
  }

  /** Bu socket, oyuncunun şu anki (en son) bağlantısı mı? Eski sekmeler işlem yapamasın. */
  isActiveSocket(playerId: string, socketId: string): boolean {
    return this.findPlayer(playerId)?.socketId === socketId;
  }

  // ---------- Kırık Telefon ----------

  private startTelephone(): void {
    this.stopTicker();
    this.round = 1;
    this.drawerId = null;
    this.canvas.reset();
    this.phase = 'telephone';
    this.telephone = new TelephoneGame(
      this.connectedPlayers.map((p) => p.id),
      this.settings.drawTime * 1000,
      {
        find: (id) => this.findPlayer(id),
        sendTask: (id, task) => {
          const p = this.findPlayer(id);
          if (p) this.emitTo(p, 'tp:task', task);
        },
        broadcastReveal: (data) => this.io.to(this.code).emit('tp:reveal', data),
        changed: () => {
          if (this.telephone) this.phase = this.telephone.phase === 'play' ? 'telephone' : 'reveal';
          this.broadcastState();
        },
        randomPrompt: () => pickWords(wordPool(this.settings), this.usedWords, 1)[0],
        finished: (laughs) => this.endTelephone(laughs),
      },
    );
    this.system('telephoneStarted');
    this.telephone.start();
  }

  private endTelephone(laughs: Record<string, number>): void {
    this.telephone?.dispose();
    this.telephone = null;
    for (const p of this.players) p.score = laughs[p.id] ?? 0;
    this.phase = 'gameEnd';
    // Eşit 😂 alanların hepsi "Günün Komedyeni" olur.
    const top = Math.max(0, ...this.players.map((p) => p.score));
    const comedians = this.players.filter((p) => p.score === top).map((p) => p.name);
    if (top > 0) this.system('comedian', { name: comedians.join(', ') });
    else this.system('telephoneOver');
    this.broadcastState();
  }

  /** `text` socket katmanında temizlenmiş olmalı (çizim adımında null). */
  telephoneSubmit(playerId: string, step: number, text: string | null): void {
    this.telephone?.submit(playerId, step, text);
  }

  /** Çizim adımında oyuncunun kendi tuvaline işlem; kabul edilmezse false. */
  telephoneDraw(playerId: string, step: number, op: DrawOp): boolean {
    return this.telephone?.draw(playerId, step, op) ?? false;
  }

  telephoneRejectDraw(playerId: string): void {
    this.telephone?.rejectDraw(playerId);
  }

  /** Oyuncunun ekranını sunucudaki yarım çizimiyle eşitler. */
  telephoneResync(socket: GameSocket, playerId: string): void {
    const draft = this.telephone?.draftOf(playerId);
    if (draft) socket.emit('draw:history', draft);
  }

  telephoneNext(playerId: string): void {
    if (playerId === this.hostId) this.telephone?.next();
  }

  telephoneLaugh(playerId: string): void {
    this.telephone?.laugh(playerId);
  }

  // ---------- Sahtekâr ----------

  private startImpostor(): void {
    this.stopTicker();
    this.round = 1;
    this.drawerId = null;
    this.phase = 'impostor';
    this.impostor = new ImpostorGame(
      this.connectedPlayers.map((p) => p.id),
      this.settings.rounds,
      {
        find: (id) => this.findPlayer(id),
        sendRole: (id, role) => {
          const p = this.findPlayer(id);
          if (p) this.emitTo(p, 'imp:role', role);
        },
        changed: () => {
          if (this.impostor) this.round = this.impostor.round;
          this.broadcastState();
        },
        newCanvas: () => {
          this.canvas.reset();
          this.io.to(this.code).emit('draw:history', []);
        },
        pickWord: () => {
          const [word] = pickWords(wordPool(this.settings), this.usedWords, 1);
          this.usedWords.add(word);
          return {
            word,
            category:
              this.settings.category === CUSTOM_ONLY_CATEGORY ? CUSTOM_ONLY_CATEGORY : categoryOf(word, this.settings.language),
          };
        },
        award: (gains) => {
          for (const [id, points] of Object.entries(gains)) {
            const p = this.findPlayer(id);
            if (p) p.score += points;
          }
        },
        system: (key, vars) => this.system(key, vars),
        finished: () => this.endImpostor(),
        archive: (word) => this.archive(word, null, null, this.canvas.items, true),
      },
    );
    this.system('impostorStarted');
    this.impostor.start();
  }

  private endImpostor(): void {
    this.impostor?.dispose();
    this.impostor = null;
    this.phase = 'gameEnd';
    this.round = this.settings.rounds;
    this.announceResult();
    this.broadcastState();
  }

  impostorDone(playerId: string): void {
    this.impostor?.done(playerId);
  }

  impostorVote(playerId: string, targetId: string): void {
    this.impostor?.vote(playerId, targetId);
  }

  /** `text` socket katmanında temizlenmiş olmalı. */
  impostorGuess(playerId: string, text: string): void {
    this.impostor?.guessWord(playerId, text);
  }

  // ---------- Çizim Yarışı (takım modu) ----------

  /** Yeni gelen oyuncunun yerleşeceği takım: daha az kişi olan. */
  private smallerTeam(): TeamId {
    const count = (team: TeamId) => [...this.teamOf.values()].filter((t) => t === team).length;
    return count('blue') < count('red') ? 'blue' : 'red';
  }

  private teamMembers(team: TeamId): Player[] {
    return this.players.filter((p) => this.teamOf.get(p.id) === team);
  }

  /** Lobide oyuncu kendi takımını seçer. */
  joinTeam(playerId: string, team: TeamId): void {
    if (this.phase !== 'lobby' || !this.findPlayer(playerId) || this.teamOf.get(playerId) === team) return;
    this.teamOf.set(playerId, team);
    this.broadcastState();
  }

  /** Oda sahibi takımları rastgele ve dengeli dağıtır. */
  shuffleTeams(playerId: string): void {
    if (playerId !== this.hostId || this.phase !== 'lobby') return;
    const shuffled = pickRandom(this.players, this.players.length);
    shuffled.forEach((p, i) => {
      this.teamOf.set(p.id, TEAM_IDS[i % 2]);
    });
    this.system('teamsShuffled');
    this.broadcastState();
  }

  private startTeams(): void {
    const short = TEAM_IDS.find((team) => this.teamMembers(team).filter((p) => p.socketId).length < TEAMS.minPerTeam);
    if (short) {
      this.system('teamsNeedPlayers', { count: TEAMS.minPerTeam, team: short });
      return;
    }
    this.stopTicker();
    this.drawerId = null;
    this.canvas.reset();
    this.teamScore = { red: 0, blue: 0 };
    this.phase = 'teams';
    const biggest = Math.max(...TEAM_IDS.map((team) => this.teamMembers(team).length));
    this.teamRace = new TeamRaceGame(this.settings.rounds * biggest, this.settings.drawTime * 1000, {
      find: (id) => this.findPlayer(id),
      members: (team) => this.teamMembers(team).map((p) => p.id),
      sendSecret: (id, word) => {
        const p = this.findPlayer(id);
        if (p) this.emitTo(p, 'word:secret', word);
      },
      sendHistory: (team, items) => {
        for (const p of this.teamMembers(team)) this.emitTo(p, 'draw:history', items);
      },
      changed: () => {
        if (this.teamRace) {
          this.round = this.teamRace.turn;
          this.teamScore = { ...this.teamRace.score };
        }
        this.broadcastState();
      },
      pickWord: () => {
        const [word] = pickWords(wordPool(this.settings), this.usedWords, 1);
        this.usedWords.add(word);
        return word;
      },
      award: (id, points) => {
        const p = this.findPlayer(id);
        if (p) p.score += points;
      },
      system: (key, vars) => this.system(key, vars),
      finished: (score) => this.endTeams(score),
      archive: (word, team, drawerId, drawing) =>
        this.archive(word, (drawerId && this.findPlayer(drawerId)) || null, team, drawing),
    });
    this.system('teamsStarted');
    this.teamRace.start();
  }

  private endTeams(score: Record<TeamId, number>): void {
    this.teamRace?.dispose();
    this.teamRace = null;
    this.teamScore = score;
    this.phase = 'gameEnd';
    const winner = score.red === score.blue ? null : score.red > score.blue ? 'red' : 'blue';
    if (winner) this.system('teamWon', { team: winner, red: score.red, blue: score.blue });
    else this.system('teamDraw', { red: score.red, blue: score.blue });
    this.broadcastState();
  }

  /** Takım modunda sohbet: tahminler ve konuşmalar sadece kendi takımına gider. */
  private teamChat(p: Player, text: string): void {
    if (!this.teamRace) return;
    const team = this.teamOf.get(p.id);
    const action = this.teamRace.chat(p.id, team, text);
    switch (action.kind) {
      case 'all':
        this.broadcastMessage(this.msg('chat', text, p));
        break;
      case 'team': {
        const msg = this.msg('chat', text, p);
        for (const other of this.teamMembers(action.team)) this.emitTo(other, 'chat:message', msg);
        break;
      }
      case 'close':
        this.emitTo(p, 'chat:message', this.note('close', 'close', { text }));
        break;
      case 'blocked':
        this.emitTo(p, 'chat:message', this.note('close', 'drawerNoWord'));
        break;
      case 'correct':
        break;
    }
  }

  private teamsState(): TeamsPublic | null {
    if (this.settings.mode !== 'teams' && !this.teamRace) return null;
    return {
      members: Object.fromEntries(this.teamOf),
      score: { ...this.teamScore },
      race: this.teamRace && this.phase === 'teams' ? this.teamRace.publicState() : null,
    };
  }

  // ---------- Deneme odası (bot) ----------

  /** Tek oyuncunun botla oynadığı deneme odası mı? */
  get practice(): boolean {
    return this.bot !== null;
  }

  /** Odadaki tek oyuncunun yanına botu ekler ve oyunu hemen başlatır. Oda dolu sayılır: dışarıdan kimse giremez. */
  startPractice(): void {
    if (this.bot || this.players.length !== 1 || !this.hostId) return;
    // Bot da sıradan bir oyuncudur: bildirme, engelleme ve çıkarma onda da denenebilir. Oturum anahtarı her odada
    // yenidir; engellenen bot sonraki denemede yine görünür.
    const sessionId = randomToken();
    const bot: Player = {
      id: randomId(),
      sessionId,
      blockKey: blockKeyFor(sessionId),
      socketId: BOT_SOCKET,
      name: uniqueName(
        BOT.name,
        this.players.map((p) => p.name),
        LIMITS.nameLength,
      ),
      avatar: { ...BOT.avatar },
      score: 0,
      guessed: false,
      lastReactAt: 0,
      leaveTimer: null,
      awaySince: 0,
      recent: [],
      chatFrom: 0,
    };
    this.players.push(bot);
    this.teamOf.set(bot.id, this.smallerTeam());
    this.settings = { ...this.settings, mode: 'classic', rounds: BOT.rounds, maxPlayers: this.players.length };
    this.bot = new PracticeBot(bot.id, {
      chooseWord: () => this.chooseWord(bot.id, 0),
      draw: (op) => this.botDraw(bot.id, op),
      say: (text) => this.chat(bot.id, text),
      hasDrawing: () => this.canvas.items.length > 0,
    });
    this.start(this.hostId);
  }

  private isBot(playerId: string | null): boolean {
    return this.bot !== null && this.bot.playerId === playerId;
  }

  private botDraw(botId: string, op: DrawOp): void {
    if (this.canDraw(botId) && this.canvas.apply(op)) this.io.to(this.code).emit('draw:op', op);
  }

  /** Bot odadan çıkarıldı: oda, arkadaşların da girebileceği sıradan bir odaya döner. */
  private removeBot(): void {
    this.bot?.stop();
    this.bot = null;
    this.settings = { ...this.settings, maxPlayers: DEFAULT_SETTINGS.maxPlayers };
  }

  // ---------- Yayın ----------

  publicState(): RoomState {
    const modeTiming =
      this.phase === 'telephone'
        ? this.telephone?.timing()
        : this.phase === 'impostor'
          ? this.impostor?.timing()
          : this.phase === 'teams'
            ? this.teamRace?.timing()
            : null;
    const timed = isInGame(this.phase) && !isTelephone(this.phase) && this.phase !== 'impostor' && this.phase !== 'teams';
    const hint =
      this.phase === 'drawing' && this.word
        ? maskWord(this.word, this.revealed)
        : this.phase === 'teams'
          ? (this.teamRace?.hint() ?? null)
          : null;
    const { customWords, ...settings } = this.settings;
    return {
      code: this.code,
      phase: this.phase,
      players: this.players.map((p) => ({
        id: p.id,
        blockKey: p.blockKey,
        name: p.name,
        avatar: p.avatar,
        score: p.score,
        guessed: p.guessed,
        connected: p.socketId !== null,
        isHost: p.id === this.hostId,
      })),
      settings: { ...settings, customWordCount: customWords.length },
      round: this.round,
      drawerId: this.drawerId,
      hint,
      timeLeftMs: modeTiming ? modeTiming.timeLeftMs : timed ? Math.max(0, this.deadline - Date.now()) : null,
      phaseDurationMs: modeTiming ? modeTiming.durationMs : timed ? this.deadline - this.phaseStart : null,
      turnResult: this.phase === 'turnEnd' ? this.turnResult : null,
      telephone: this.telephone && isTelephone(this.phase) ? this.telephone.publicState() : null,
      impostor: this.impostor && this.phase === 'impostor' ? this.impostor.publicState() : null,
      teams: this.teamsState(),
    };
  }

  broadcastState(): void {
    this.io.to(this.code).emit('room:state', this.publicState());
  }

  /** Yeni bağlanan/geri dönen oyuncuya sadece onu ilgilendiren bilgileri gönderir. */
  private sendPrivateState(socket: GameSocket, p: Player): void {
    socket.emit('draw:history', this.canvasFor(p.id));
    const history = this.chatLog.filter((m) => m.id > p.chatFrom);
    if (history.length > 0) socket.emit('chat:history', history);
    if (this.teamRace && this.phase === 'teams' && this.teamRace.isDrawerNow(p.id)) {
      socket.emit('word:secret', this.teamRace.secretWord);
    }
    if (this.telephone && this.phase === 'telephone') {
      const task = this.telephone.taskFor(p.id);
      if (task) socket.emit('tp:task', task);
    }
    if (this.impostor && this.phase === 'impostor') {
      const role = this.impostor.roleFor(p.id);
      if (role) socket.emit('imp:role', role);
    }
    if (this.telephone && this.phase === 'reveal') {
      const data = this.telephone.revealData();
      if (data) socket.emit('tp:reveal', data);
    }
    if (p.id === this.hostId) socket.emit('room:customWords', this.settings.customWords);
    if (this.phase === 'choosing' && p.id === this.drawerId) socket.emit('word:choices', this.choices);
    if (this.phase === 'drawing' && this.word && (p.id === this.drawerId || p.guessed)) {
      socket.emit('word:secret', this.word);
    }
  }

  private sendCustomWords(host: Player): void {
    this.emitTo(host, 'room:customWords', this.settings.customWords);
  }

  private emitTo<E extends keyof ServerToClient>(p: Player, event: E, ...args: Parameters<ServerToClient[E]>): void {
    if (p.socketId) this.io.to(p.socketId).emit(event, ...args);
  }

  private msg(kind: ChatKind, text: string, from?: Player): ChatMessage {
    return {
      id: ++this.msgId,
      kind,
      text,
      name: from?.name,
      color: from?.avatar.color,
      from: from?.id,
      fromKey: from?.blockKey,
    };
  }

  /** Sunucunun hazır mesajı: metin yerine kimlik gider, her oyuncu kendi dilinde görür. */
  private note(kind: ChatKind, key: MessageKey, vars?: MessageVars): ChatMessage {
    return { id: ++this.msgId, kind, text: '', key, vars };
  }

  private system(key: MessageKey, vars?: MessageVars): void {
    this.broadcastMessage(this.note('system', key, vars));
  }

  /** Odadaki herkese giden mesaj; sadece bunlar geçmişe yazılır (özel/takım/bilenler mesajları yazılmaz). */
  private broadcastMessage(m: ChatMessage): void {
    this.chatLog.push(m);
    if (this.chatLog.length > CHAT.historySize) this.chatLog.shift();
    this.io.to(this.code).emit('chat:message', m);
  }
}
