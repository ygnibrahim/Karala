// Oda sahibinin sayfayı yenilemesi, oyun sonu beraberlik mesajı ve yenileyen oyuncunun sohbet geçmişi.
// Bekleme süreleri testlerde kısaltılmıştır (vitest.config.mts → HOST_GRACE_MS).
import type { ChatMessage, RoomState } from '@shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TIMING } from '../src/config';
import { gameOverNote } from '../src/game/results';
import {
  type Client,
  connectClient,
  eventsOf,
  join,
  payload,
  reconnect,
  settle,
  setupRoom,
  startServer,
  type TestServer,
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
const hostIdOf = (c: Client) => lastState(c).players.find((p) => p.isHost)?.id;
const notes = (c: Client) => (eventsOf(c, 'chat:message') as ChatMessage[]).map((m) => m.key);

describe('oda sahibi sayfayı yenileyince', () => {
  it('kısa kopmada oda sahipliği hemen devredilmez; dönünce oda sahibi olarak devam eder', async () => {
    const game = await setupRoom(ts, 2);
    const watcher = game.others[0].socket;
    game.host.disconnect();
    await settle(200);
    expect(hostIdOf(watcher)).toBe(game.hostId);

    const back = await reconnect(ts, game.host, 'Ev Sahibi', game.hostSession, game.code);
    expect(back.res).toMatchObject({ ok: true, playerId: game.hostId });
    await settle(TIMING.hostGraceMs + 200);
    expect(hostIdOf(watcher)).toBe(game.hostId);
    expect(notes(watcher)).not.toContain('newHost');
  });

  it('oda sahibi dönmezse kısa bekleme sonunda sahiplik bağlı bir oyuncuya geçer', async () => {
    const game = await setupRoom(ts, 2);
    const watcher = game.others[0].socket;
    game.host.disconnect();
    const state = await waitForState(
      watcher,
      (s) => s.players.find((p) => p.isHost)?.id !== game.hostId,
      TIMING.hostGraceMs + 2000,
    );
    expect(state.players).toHaveLength(3); // oyuncu henüz odadan çıkmadı, sadece sahiplik devredildi
    expect(notes(watcher)).toContain('newHost');
  });

  it('beklerken başka bir oyuncunun kopması sahipliği erkenden devretmez', async () => {
    const game = await setupRoom(ts, 2);
    const watcher = game.others[0].socket;
    game.host.disconnect();
    await settle(100);
    game.others[1].socket.disconnect();
    await settle(200);
    expect(hostIdOf(watcher)).toBe(game.hostId);
  });
});

describe('oda sahibi davet göndermek için uygulamadan çıkınca', () => {
  /** Sahip kopar, süre dolar ve sahiplik ilk misafire geçer. */
  const loseHost = async (extra: number) => {
    const game = await setupRoom(ts, extra);
    game.host.disconnect();
    await waitForState(
      game.others[0].socket,
      (s) => s.players.find((p) => p.isHost)?.id === game.others[0].id,
      TIMING.hostGraceMs + 2000,
    );
    return game;
  };

  it('süre dolup sahiplik geçse bile geri dönünce yeniden oda sahibi olur', async () => {
    const game = await loseHost(1);
    const back = await reconnect(ts, game.host, 'Ev Sahibi', game.hostSession, game.code);
    expect(back.res).toMatchObject({ ok: true, playerId: game.hostId });
    await settle();
    expect(hostIdOf(game.others[0].socket)).toBe(game.hostId);
    expect(lastState(back.socket).players.filter((p) => p.isHost)).toHaveLength(1);
  });

  it('kimse yokken beklemesi dolan sahip, sonra gelen arkadaşına sahipliği kalıcı kaptırmaz', async () => {
    const game = await setupRoom(ts, 0);
    game.host.disconnect();
    await settle(TIMING.hostGraceMs + 200);
    const friend = await connectClient(ts);
    expect((await join(friend, payload('Arkadaş', { code: game.code }))).ok).toBe(true);
    await reconnect(ts, game.host, 'Ev Sahibi', game.hostSession, game.code);
    await settle();
    expect(hostIdOf(friend)).toBe(game.hostId);
  });

  it('arada sahiplik ikinci kez el değiştirse de ilk sahip dönünce geri alır', async () => {
    const game = await loseHost(2);
    game.others[0].socket.emit('room:leave');
    await waitForState(game.others[1].socket, (s) => s.players.find((p) => p.isHost)?.id === game.others[1].id);
    await reconnect(ts, game.host, 'Ev Sahibi', game.hostSession, game.code);
    await settle();
    expect(hostIdOf(game.others[1].socket)).toBe(game.hostId);
  });

  it('"Çık" düğmesiyle ayrılan sahip geri gelse de sahipliği almaz; sahiplik hemen devredilir', async () => {
    const game = await setupRoom(ts, 1);
    const watcher = game.others[0].socket;
    game.host.emit('room:leave');
    await waitForState(watcher, (s) => s.players.find((p) => p.isHost)?.id === game.others[0].id, 400);
    await reconnect(ts, game.host, 'Ev Sahibi', game.hostSession, game.code);
    await settle();
    expect(hostIdOf(watcher)).toBe(game.others[0].id);
  });
});

describe('oyun sonu mesajı', () => {
  const p = (name: string, score: number) => ({ name, score });

  it('tek lider varsa kazananı söyler', () => {
    expect(gameOverNote([p('Ali', 10), p('Ayşe', 5)])).toEqual({ key: 'winner', vars: { name: 'Ali' } });
  });

  it('en yüksek puan eşitse beraberlik der ve liderlerin hepsini sayar', () => {
    expect(gameOverNote([p('Ali', 10), p('Can', 3), p('Ayşe', 10)])).toEqual({
      key: 'tie',
      vars: { names: 'Ali, Ayşe' },
    });
  });

  it('kimse puan alamadıysa kazanan ilan etmez', () => {
    expect(gameOverNote([p('Ali', 0), p('Ayşe', 0)])).toEqual({ key: 'noPoints' });
  });
});

describe('sohbet geçmişi', () => {
  it('sayfayı yenileyen oyuncu odadaki herkese açık sohbeti geri alır', async () => {
    const game = await setupRoom(ts, 2);
    game.host.emit('chat:send', 'merhaba');
    game.others[0].socket.emit('chat:send', 'selam');
    await settle();

    const dropper = game.others[1];
    const back = await reconnect(ts, dropper.socket, 'Oyuncu2', dropper.sessionId, game.code);
    expect(back.res).toMatchObject({ ok: true });
    const history = eventsOf(back.socket, 'chat:history').at(-1) as ChatMessage[];
    expect(history.map((m) => m.text)).toEqual(expect.arrayContaining(['merhaba', 'selam']));
  });

  it('yeni katılan oyuncuya kendisinden önceki konuşmalar gönderilmez', async () => {
    const game = await setupRoom(ts, 1);
    game.host.emit('chat:send', 'gizli plan');
    await settle();

    const late = await connectClient(ts);
    const res = await join(late, payload('Geç Gelen', { code: game.code }));
    expect(res.ok).toBe(true);
    await settle();
    const history = (eventsOf(late, 'chat:history').at(-1) as ChatMessage[] | undefined) ?? [];
    expect(history.some((m) => m.text === 'gizli plan')).toBe(false);
  });

  it('kelimeyi bilenlerin kendi aralarındaki mesajları geçmişe girmez', async () => {
    const game = await setupRoom(ts, 2);
    game.host.emit('game:start');
    await waitForState(game.host, (s) => s.phase === 'choosing');
    const state = lastState(game.host);
    const drawer = state.drawerId === game.hostId ? game.host : game.others.find((o) => o.id === state.drawerId)?.socket;
    drawer?.emit('word:choose', 0);
    await waitForState(game.host, (s) => s.phase === 'drawing');
    drawer?.emit('chat:send', 'ipucu veriyorum');
    await settle();

    const dropper = game.others.find((o) => o.socket !== drawer) ?? game.others[0];
    const back = await reconnect(ts, dropper.socket, 'Oyuncu', dropper.sessionId, game.code);
    expect(back.res).toMatchObject({ ok: true });
    const history = (eventsOf(back.socket, 'chat:history').at(-1) as ChatMessage[] | undefined) ?? [];
    expect(history.some((m) => m.text === 'ipucu veriyorum')).toBe(false);
  });
});
