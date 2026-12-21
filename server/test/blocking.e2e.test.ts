// Engelleme için sunucunun verdiği bilgi: odalar arasında değişmeyen kod ve içeriğin sahibini gösteren alanlar.
import type { ChatMessage, DrawItem, DrawOp, RoomState } from '@shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { previousAuthor } from '../../client/src/lib/blocked';
import { blockKeyFor } from '../src/game/blockKey';
import { TelephoneGame } from '../src/game/TelephoneGame';
import {
  type Client,
  connectClient,
  create,
  eventsOf,
  join,
  payload,
  settle,
  setupRoom,
  startServer,
  type TestServer,
  waitFor,
  waitForState,
} from './helpers';

let ts: TestServer;
beforeEach(async () => {
  ts = await startServer();
});
afterEach(async () => {
  await ts.stop();
});

const lastState = (c: Client) => eventsOf(c, 'room:state').at(-1) as RoomState;

describe('engelleme kodu', () => {
  it('aynı oyuncu başka odada da aynı kodu alır (oda kimliği değişse de); farklı oyuncuların kodu farklıdır', async () => {
    const p = payload('Gezgin');
    const c = await connectClient(ts);
    const seen: { id: string; key: string }[] = [];
    for (let i = 0; i < 2; i++) {
      const res = await create(c, p);
      if (!res.ok) throw new Error(res.error);
      await settle();
      const me = lastState(c).players.find((x) => x.id === res.playerId);
      seen.push({ id: res.playerId, key: me?.blockKey ?? '' });
    }
    expect(seen[0].id).not.toBe(seen[1].id);
    expect(seen[0].key).toBe(seen[1].key);
    expect(seen[0].key).toMatch(/^[\w-]{22}$/);

    const other = await connectClient(ts);
    await join(other, payload('Başka', { code: lastState(c).code }));
    await settle();
    expect(new Set(lastState(c).players.map((x) => x.blockKey)).size).toBe(2);
  });

  it('kod gizli oturum anahtarını ele vermez', () => {
    const session = 'gizli-oturum-anahtari-0123456789';
    const key = blockKeyFor(session);
    expect(session).not.toContain(key);
    expect(key).not.toContain('gizli');
    expect(blockKeyFor(`${session}x`)).not.toBe(key);
  });
});

describe('içeriğin sahibi', () => {
  it('sohbet mesajı ve tepki yazanın koduyla gelir', async () => {
    const game = await setupRoom(ts, 1);
    const key = lastState(game.host).players.find((p) => p.id === game.others[0].id)?.blockKey;
    game.others[0].socket.emit('chat:send', 'merhaba');
    const m = await waitFor<ChatMessage>(game.host, 'chat:message', (x) => x.text === 'merhaba');
    expect(m.fromKey).toBe(key);
  });

  it('Sahtekâr: her çizgi çizenin koduyla gelir; istemcinin yazdığı sahte sahip yok sayılır', async () => {
    const game = await setupRoom(ts, 2);
    const sockets = new Map([[game.hostId, game.host], ...game.others.map((o) => [o.id, o.socket] as const)]);
    game.host.emit('room:settings', { mode: 'impostor' });
    await waitForState(game.host, (s) => s.settings.mode === 'impostor');
    game.host.emit('game:start');
    const state = await waitForState(game.host, (s) => s.impostor?.stage === 'draw', 10_000);
    const drawerId = state.impostor?.turnPlayerId as string;
    const drawer = sockets.get(drawerId) as Client;
    const watcher = [...sockets].find(([id]) => id !== drawerId)?.[1] as Client;
    const key = state.players.find((p) => p.id === drawerId)?.blockKey;

    const op = waitFor<DrawOp>(watcher, 'draw:op', (o) => o.t === 'start');
    drawer.emit('draw:op', { t: 'start', color: '#000000', size: 5, x: 10, y: 10, by: 'baskasi' });
    expect(await op).toMatchObject({ t: 'start', by: key });

    // Sayfayı yenileyen de sahibini görür.
    const history = waitFor<DrawItem[]>(watcher, 'draw:history', (items) => items.length === 1);
    watcher.emit('draw:sync');
    expect((await history)[0].by).toBe(key);
  }, 15_000);

  it('Kırık Telefon: önüme gelen içerik her adımda sıradaki bir önceki oyuncunundur ve gösterimde kodu vardır', () => {
    const order = ['a', 'b', 'c', 'd'];
    const game = new TelephoneGame(order, 1000, {
      find: (id) => ({ id, name: id, socketId: id, blockKey: `kod-${id}` }),
      sendTask: () => {},
      broadcastReveal: () => {},
      changed: () => {},
      randomPrompt: () => 'öneri',
      finished: () => {},
    });
    game.start();
    for (const id of order) game.submit(id, 0, `${id} yazdı`);
    // Bekleme zamanlayıcısını beklemeden sonraki adıma geç.
    (game as unknown as { endStep(): void }).endStep();
    for (const id of order) {
      expect(game.taskFor(id)?.prompt).toEqual({ text: `${previousAuthor(order, id)} yazdı` });
    }
    for (let i = 1; i < 4; i++) (game as unknown as { endStep(): void }).endStep();
    expect(game.revealData()?.entries[0]).toMatchObject({ authorId: 'a', authorKey: 'kod-a' });
    game.dispose();
  });
});
