// Her socket bağlantısı için olay işleyicileri.
// Görevleri: istek sınırlama, gelen veriyi doğrulama ve doğru odaya iletme. Oyun kuralları Room'da.
import { type AckResult, type JoinPayload, REPORT_REASONS, type ReportReason } from '@shared';
import { IP_RATE_LIMITS, RATE_LIMITS } from '../config';
import type { GameSocket, IO, Room } from '../game/Room';
import type { RoomManager } from '../game/RoomManager';
import type { UsageStats } from '../stats/UsageStats';
import { sanitizeDrawOp } from '../validation/drawOp';
import { sanitizeChat, sanitizeJoin, sanitizeRoomCode } from '../validation/player';
import { clientIp } from './clientIp';
import { KeyedRateLimiter } from './KeyedRateLimiter';
import { RateLimiter } from './RateLimiter';

/** Reddedilen çizimlerden sonra çizenin ekranı en fazla bu sıklıkta yeniden eşitlenir. */
const RESYNC_INTERVAL_MS = 500;

export function registerHandlers(io: IO, rooms: RoomManager, stats?: UsageStats): void {
  // Tüm bağlantılarda ortak: aynı IP'den çok sayıda bağlantıyla oda yağdırılmasın.
  const ipLimiter = new KeyedRateLimiter(IP_RATE_LIMITS);

  io.on('connection', (socket: GameSocket) => {
    const limiter = new RateLimiter(RATE_LIMITS);
    const ip = clientIp(socket);
    let room: Room | null = null;
    let playerId: string | null = null;
    let lastResync = 0;
    /** Anonim istatistik: bu bağlantının odaya girdiği an (oturum sürüyorsa). Kimlik tutulmaz. */
    let sessionStartedAt: number | null = null;
    /** Yayın sonrası canlı test ve geliştirme botları kendini böyle tanıtır; istatistiğe girmezler. */
    const counter = socket.handshake.auth?.noStats === true ? undefined : stats;

    const endSession = () => {
      if (sessionStartedAt !== null) counter?.sessionEnded(sessionStartedAt);
      sessionStartedAt = null;
    };

    /** Bu socket odadaki oyuncunun güncel bağlantısı mı? (Aynı oturum başka sekmede açıldıysa değil.) */
    const isActive = (): boolean => !!room && !!playerId && room.isActiveSocket(playerId, socket.id);

    /** Socket'i bir odaya sokar. Başka bir odadaysa ancak yeni odaya girebildikten sonra eskisinden çıkar. */
    const enter = (target: Room, payload: unknown, practice = target.practice): AckResult => {
      const info = sanitizeJoin(payload);
      if (!info) return { ok: false, error: 'invalid' };
      const result = target.join(socket, info.sessionId, info.name, info.avatar, info.lang, info.recentWords);
      if (!result.ok) return result;
      if (room && room !== target && playerId) room.remove(playerId, socket);
      room = target;
      playerId = result.playerId;
      // Botla deneme istatistiğe sayılmaz.
      if (practice) endSession();
      else if (sessionStartedAt === null && counter) sessionStartedAt = counter.sessionStarted();
      return { ok: true, code: target.code, playerId: result.playerId };
    };

    /** Odadaki oyuncu olarak, istek sınırı dahilinde bir işlem çalıştırır. */
    const asPlayer =
      <A extends unknown[]>(bucket: keyof typeof RATE_LIMITS, fn: (room: Room, playerId: string, ...args: A) => void) =>
      (...args: A) => {
        if (!room || !playerId || !isActive() || !limiter.take(bucket)) return;
        fn(room, playerId, ...args);
      };

    /** Reddedilen çizimden sonra çizenin ekranını sunucudaki haliyle eşitler (sık tekrarlanmaz). */
    const resync = (send: () => void) => {
      const now = Date.now();
      if (now - lastResync < RESYNC_INTERVAL_MS) return;
      lastResync = now;
      send();
    };

    socket.on('room:create', (payload: JoinPayload, ack: (r: AckResult) => void) => {
      if (typeof ack !== 'function') return;
      if (!limiter.take('room') || !ipLimiter.take(ip, 'room')) return ack({ ok: false, error: 'tooFast' });
      const newRoom = rooms.create(counter !== undefined);
      if (!newRoom) return ack({ ok: false, error: 'busy' });
      const result = enter(newRoom, payload);
      if (!result.ok) rooms.discard(newRoom);
      else counter?.roomCreated();
      ack(result);
    });

    socket.on('room:practice', (payload: JoinPayload, ack: (r: AckResult) => void) => {
      if (typeof ack !== 'function') return;
      if (!limiter.take('room') || !ipLimiter.take(ip, 'room')) return ack({ ok: false, error: 'tooFast' });
      const newRoom = rooms.create(false);
      if (!newRoom) return ack({ ok: false, error: 'busy' });
      const result = enter(newRoom, payload, true);
      if (!result.ok) rooms.discard(newRoom);
      ack(result);
      if (result.ok) newRoom.startPractice();
    });

    socket.on('room:join', (payload: JoinPayload, ack: (r: AckResult) => void) => {
      if (typeof ack !== 'function') return;
      if (!limiter.take('room')) return ack({ ok: false, error: 'tooFast' });
      const code = sanitizeRoomCode((payload as Partial<JoinPayload> | undefined)?.code);
      const target = code ? rooms.get(code) : undefined;
      if (!target) return ack({ ok: false, error: 'notFound' });
      ack(enter(target, payload));
    });

    socket.on('room:leave', () => {
      // Eski bir sekme, oyuncunun güncel bağlantısını odadan atamasın.
      if (room && playerId && isActive()) room.remove(playerId, socket);
      else room?.leaveChannel(socket);
      room = null;
      playerId = null;
      endSession();
    });

    socket.on(
      'room:settings',
      asPlayer('action', (r, id, s: unknown) => r.updateSettings(id, s)),
    );
    socket.on(
      'room:kick',
      asPlayer('action', (r, id, target: unknown) => {
        if (typeof target === 'string') r.kick(id, target);
      }),
    );
    socket.on(
      'player:report',
      asPlayer('action', (r, id, target: unknown, reason: unknown) => {
        if (typeof target === 'string' && REPORT_REASONS.includes(reason as ReportReason)) {
          r.report(id, target, reason as ReportReason);
        }
      }),
    );
    socket.on(
      'game:start',
      asPlayer('action', (r, id) => r.start(id)),
    );
    socket.on(
      'game:restart',
      asPlayer('action', (r, id) => r.restart(id)),
    );
    socket.on(
      'word:choose',
      asPlayer('action', (r, id, index: unknown) => {
        if (Number.isInteger(index)) r.chooseWord(id, index as number);
      }),
    );
    socket.on(
      'react',
      asPlayer('action', (r, id, kind: unknown) => {
        if (kind === 'like' || kind === 'dislike') r.react(id, kind);
      }),
    );
    socket.on(
      'chat:send',
      asPlayer('chat', (r, id, text: unknown) => {
        const clean = sanitizeChat(text);
        if (clean) r.chat(id, clean);
      }),
    );

    socket.on(
      'draw:sync',
      asPlayer('action', (r, id) => r.syncDrawing(socket, id)),
    );
    socket.on(
      'gallery:get',
      asPlayer('action', (r) => r.sendGallery(socket)),
    );

    socket.on('draw:op', (input: unknown) => {
      if (!room || !playerId || !isActive() || !room.canDraw(playerId)) return;
      const op = sanitizeDrawOp(input);
      if (!op) return;
      // Boya kovası her istemcide pahalı bir işlem: ayrıca sınırla.
      const allowed = limiter.take('draw') && (op.t !== 'fill' || limiter.take('fill'));
      const id = playerId;
      if (!allowed) room.rejectDraw(id);
      if (!allowed || !room.draw(socket, id, op)) resync(() => room?.syncDrawing(socket, id));
    });

    // ---- Kırık Telefon ----
    socket.on(
      'tp:submit',
      asPlayer('action', (r, id, step: unknown, text: unknown) => {
        if (!Number.isInteger(step)) return;
        r.telephoneSubmit(id, step as number, text === undefined || text === null ? null : sanitizeChat(text));
      }),
    );
    socket.on('tp:draw', (step: unknown, input: unknown) => {
      if (!room || !playerId || !isActive() || !Number.isInteger(step)) return;
      const op = sanitizeDrawOp(input);
      if (!op) return;
      const allowed = limiter.take('draw') && (op.t !== 'fill' || limiter.take('fill'));
      if (!allowed) room.telephoneRejectDraw(playerId);
      const id = playerId;
      if (!allowed || !room.telephoneDraw(id, step as number, op)) resync(() => room?.telephoneResync(socket, id));
    });
    socket.on(
      'tp:next',
      asPlayer('action', (r, id) => r.telephoneNext(id)),
    );
    socket.on(
      'tp:laugh',
      asPlayer('action', (r, id) => r.telephoneLaugh(id)),
    );

    // ---- Sahtekâr ----
    socket.on(
      'imp:done',
      asPlayer('action', (r, id) => r.impostorDone(id)),
    );
    socket.on(
      'imp:vote',
      asPlayer('action', (r, id, target: unknown) => {
        if (typeof target === 'string') r.impostorVote(id, target);
      }),
    );
    socket.on(
      'imp:guess',
      asPlayer('action', (r, id, text: unknown) => {
        const clean = sanitizeChat(text);
        if (clean) r.impostorGuess(id, clean);
      }),
    );

    // ---- Çizim Yarışı ----
    socket.on(
      'team:join',
      asPlayer('action', (r, id, team: unknown) => {
        if (team === 'red' || team === 'blue') r.joinTeam(id, team);
      }),
    );
    socket.on(
      'team:shuffle',
      asPlayer('action', (r, id) => r.shuffleTeams(id)),
    );

    socket.on('disconnect', () => {
      endSession();
      // Oyuncu bu arada başka bir bağlantıyla döndüyse dokunma.
      if (room && playerId && isActive()) room.disconnect(playerId);
    });
  });
}
