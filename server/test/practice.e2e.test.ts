// Deneme odası: tek başına gelen oyuncu bir botla klasik oyunu baştan sona oynar.
// Botun süreleri testlerde kısaltılmıştır (vitest.config.mts → BOT_*).
import type { AckResult, ChatMessage, DrawOp, GalleryItem, JoinPayload, RoomState } from '@shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BOT } from '../src/config';
import { BOT_DRAWINGS, botDrawOps, botWords } from '../src/game/botDrawings';
import { DrawingBuffer } from '../src/game/DrawingBuffer';
import { categoryOf, decoysFor, isKnownWord } from '../src/game/wordPicker';
import { ReportStore } from '../src/moderation/ReportStore';
import { UsageStats } from '../src/stats/UsageStats';
import { sanitizeDrawOp } from '../src/validation/drawOp';
import {
  type Client,
  connectClient,
  eventsOf,
  join,
  nextEvent,
  payload,
  reconnect,
  settle,
  startServer,
  type TestServer,
  waitForState,
} from './helpers';

const reports = new ReportStore();
const stats = new UsageStats(Date.now, () => {});
let ts: TestServer;
beforeEach(async () => {
  ts = await startServer({ reports, stats });
});
afterEach(async () => {
  await ts.stop();
});

const lastState = (c: Client) => eventsOf(c, 'room:state').at(-1) as RoomState;
const notes = (c: Client) => (eventsOf(c, 'chat:message') as ChatMessage[]).map((m) => m.key);
const botOf = (s: RoomState) => {
  const bot = s.players.find((p) => p.name === BOT.name);
  if (!bot) throw new Error('bot yok');
  return bot;
};

async function practice(extra: Partial<JoinPayload> = {}) {
  const socket = await connectClient(ts);
  const p = payload('Ayşe', extra);
  const res: AckResult = await socket.timeout(3000).emitWithAck('room:practice', p);
  if (!res.ok) throw new Error(res.error);
  return { socket, id: res.playerId, code: res.code, sessionId: p.sessionId };
}

/** Botun çizdiği turda, resim başladıktan sonra kelimeyi bilir. */
async function guessBotWord(socket: Client, fromIndex = 0): Promise<void> {
  const s = await nextEvent<RoomState>(
    socket,
    'room:state',
    (x) => x.phase === 'drawing' && x.drawerId === botOf(x).id,
    fromIndex,
  );
  await nextEvent<DrawOp>(socket, 'draw:op', () => true, fromIndex);
  const length = s.hint?.length;
  for (const word of botWords(s.settings.language).filter((w) => w.length === length)) socket.emit('chat:send', word);
}

/** Oyuncunun kendi turu: kelimeyi seçer ve bir çizgi çizer. */
async function drawOwnTurn(socket: Client, id: string, fromIndex = 0): Promise<void> {
  await nextEvent<RoomState>(socket, 'room:state', (x) => x.phase === 'choosing' && x.drawerId === id, fromIndex);
  const drawing = waitForState(socket, (x) => x.phase === 'drawing' && x.drawerId === id);
  socket.emit('word:choose', 0);
  await drawing;
  socket.emit('draw:op', { t: 'start', color: '#000000', size: 6, x: 100, y: 100 });
  socket.emit('draw:op', { t: 'move', pts: [200, 200, 300, 100] });
}

describe('deneme odası', () => {
  it('oyun tek oyuncuyla hemen başlar; önce bot hazır bir resim çizer', async () => {
    const { socket, id } = await practice();
    const s = await nextEvent<RoomState>(socket, 'room:state', (x) => x.phase === 'drawing');
    expect(s.players).toHaveLength(2);
    expect(s.players.find((p) => p.id === id)?.isHost).toBe(true);
    expect(s.drawerId).toBe(botOf(s).id);
    expect(notes(socket)).toContain('practiceStarted');
    const op = await nextEvent<DrawOp>(socket, 'draw:op');
    expect(['start', 'shape']).toContain(op.t);
    // Kelime oyuncuya verilmez.
    expect(eventsOf(socket, 'word:secret')).toHaveLength(0);
  });

  it('oyuncu bilir, sonra çizer ve bot bilir; oyun biter, galeri dolar ve yeniden başlar', async () => {
    const { socket, id } = await practice();
    let from = 0;
    for (let round = 1; round <= BOT.rounds; round++) {
      await guessBotWord(socket, from);
      await nextEvent<RoomState>(
        socket,
        'room:state',
        (x) => x.phase === 'turnEnd' && x.round === round && x.drawerId !== id && x.turnResult?.reason === 'allGuessed',
        from,
      );
      from = socket.log.length;
      await drawOwnTurn(socket, id, from);
      await nextEvent<RoomState>(
        socket,
        'room:state',
        (x) => x.phase === 'turnEnd' && x.drawerId === id && x.turnResult?.reason === 'allGuessed',
        from,
      );
      from = socket.log.length;
    }
    const end = await nextEvent<RoomState>(socket, 'room:state', (x) => x.phase === 'gameEnd', from);
    expect(end.players.every((p) => p.score > 0)).toBe(true);

    socket.emit('gallery:get');
    expect(await nextEvent<GalleryItem[]>(socket, 'game:gallery')).toHaveLength(BOT.rounds * 2);

    from = socket.log.length;
    socket.emit('game:restart');
    const again = await nextEvent<RoomState>(socket, 'room:state', (x) => x.phase === 'drawing', from);
    expect(again.drawerId).toBe(botOf(again).id);
  }, 20_000);

  it('oyuncu hiç çizmezse bot tahmin etmez; çizince önce yanlış tahminler söyler', async () => {
    const { socket, id } = await practice({ lang: 'en' });
    await guessBotWord(socket);
    await nextEvent<RoomState>(socket, 'room:state', (x) => x.phase === 'choosing' && x.drawerId === id);
    const from = socket.log.length;
    socket.emit('word:choose', 0);
    const word = await nextEvent<string>(socket, 'word:secret', () => true, from);
    const said = () =>
      (eventsOf(socket, 'chat:message') as ChatMessage[])
        .filter((m) => m.kind === 'chat' && m.name === BOT.name)
        .map((m) => m.text);
    await settle(BOT.guessMs * 5);
    expect(said()).toHaveLength(0);

    socket.emit('draw:op', { t: 'start', color: '#000000', size: 6, x: 100, y: 100 });
    await nextEvent<RoomState>(socket, 'room:state', (x) => x.turnResult?.reason === 'allGuessed', from);
    expect(said()).toHaveLength(BOT.wrongGuesses);
    expect(said()).not.toContain(word);
  });

  it('dışarıdan kimse giremez; oyuncu çıkınca oda kapanır', async () => {
    const { socket, code } = await practice();
    const stranger = await connectClient(ts);
    expect(await join(stranger, payload('Yabancı', { code }))).toEqual({ ok: false, error: 'full' });
    expect(ts.server.rooms.size).toBe(1);
    socket.emit('room:leave');
    await settle();
    expect(ts.server.rooms.size).toBe(0);
  });

  it('bağlantısı kopan oyuncu aynı oyuna döner; dönmezse oda kapanır, bot oda sahibi olmaz', async () => {
    const { socket, id, code, sessionId } = await practice();
    const back = await reconnect(ts, socket, 'Ayşe', sessionId, code);
    expect(back.res).toMatchObject({ ok: true, playerId: id });
    back.socket.disconnect();
    await settle(900); // oda sahibini bekleme süresi doldu
    const room = ts.server.rooms.get(code);
    expect(room?.hostId).toBe(id);
    await settle(1000); // geri dönme süresi de doldu
    expect(ts.server.rooms.size).toBe(0);
  });

  it('bot bildirilebilir (kayda geçmez) ve çıkarılabilir; oda sıradan bir odaya döner', async () => {
    const { socket, code } = await practice();
    const bot = botOf(lastState(socket) ?? (await waitForState(socket, () => true)));
    socket.emit('player:report', bot.id, 'drawing');
    await settle();
    expect(notes(socket)).toContain('reportThanks');
    expect(reports.list()).toHaveLength(0);

    const lobby = waitForState(socket, (x) => x.phase === 'lobby' && x.players.length === 1);
    socket.emit('room:kick', bot.id);
    await lobby;
    const friend = await connectClient(ts);
    expect((await join(friend, payload('Arkadaş', { code }))).ok).toBe(true);
  });

  it('istatistiğe sayılmaz; ardından kurulan gerçek oda sayılır', async () => {
    const before = stats.today();
    const { socket } = await practice();
    await waitForState(socket, (x) => x.phase === 'drawing');
    expect(stats.today()).toMatchObject({
      sessions: before.sessions,
      roomsCreated: before.roomsCreated,
      gamesStarted: before.gamesStarted,
    });
    socket.emit('room:leave');
    await socket.timeout(3000).emitWithAck('room:create', payload('Ayşe'));
    expect(stats.today()).toMatchObject({ sessions: before.sessions + 1, roomsCreated: before.roomsCreated + 1 });
  });

  it('oda kurma sınırı deneme odaları için de geçerli', async () => {
    const socket = await connectClient(ts);
    const results: AckResult[] = [];
    for (let i = 0; i < 7; i++) results.push(await socket.timeout(3000).emitWithAck('room:practice', payload('Ayşe')));
    expect(results.at(-1)).toEqual({ ok: false, error: 'tooFast' });
    // Yeni denemeye geçince önceki oda kapanır.
    expect(ts.server.rooms.size).toBe(1);
  });
});

describe('botun hazır çizimleri', () => {
  it.each(['tr', 'en'] as const)('%s adları kelime listesinde ve birbirinden farklı', (lang) => {
    const words = botWords(lang);
    expect(new Set(words).size).toBe(words.length);
    expect(words.length).toBeGreaterThanOrEqual(BOT.rounds * 4);
    for (const w of words) expect(isKnownWord(w), w).toBe(true);
  });

  it.each(BOT_DRAWINGS.map((d) => [d.name.tr, d] as const))(
    '%s: geçerli işlemlere bölünür ve aynı resmi verir',
    (word, drawing) => {
      const ops = botDrawOps(word, 'tr');
      const canvas = new DrawingBuffer();
      for (const op of ops) {
        // Oyunculardan gelen çizimlerle aynı kurallar: tuvalin içinde, geçerli renk ve kalınlık.
        expect(sanitizeDrawOp(op)).toEqual(op);
        expect(canvas.apply(op)).toBe(true);
      }
      expect(canvas.items).toEqual(drawing.items);
    },
  );

  it('yanlış tahminler aynı kategoriden gelir ve doğru kelime değildir', () => {
    const decoys = decoysFor('kedi', 'tr', 2);
    expect(decoys).toHaveLength(2);
    for (const w of decoys) {
      expect(w).not.toContain('kedi');
      expect(categoryOf(w)).toBe('hayvanlar');
    }
  });
});
