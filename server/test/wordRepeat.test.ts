// Oyuncular kelimelerin çok tekrar ettiğini bildirdi. Bu testler tekrarın nereden geldiğini kapatır:
// gösterilip seçilmeyen kelimeler, oyunlar arası sıfırlanan hafıza ve "kedi / kara kedi" gibi akraba kelimeler.
import type { RoomState } from '@shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pickWords, relatedTo, wordPool } from '../src/game/wordPicker';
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
  waitForState,
} from './helpers';

describe('akraba kelimeler', () => {
  it('biri diğerinin tam kelime olarak içinde geçiyorsa akrabadır', () => {
    expect(relatedTo('kedi', ['kara kedi', 'yavru kedi', 'kedicik', 'köpek'])).toEqual(['kara kedi', 'yavru kedi']);
    expect(relatedTo('kara kedi', ['kedi', 'kara', 'köpek'])).toEqual(['kedi', 'kara']);
  });
});

describe('pickWords', () => {
  it('gösterilen her kelimeyi (seçilmese de) kullanılmış sayar', () => {
    const pool = ['a', 'b', 'c', 'd', 'e', 'f'];
    const used = new Set<string>();
    const first = pickWords(pool, used, 3);
    const second = pickWords(pool, used, 3);
    expect(new Set([...first, ...second]).size).toBe(6);
  });

  it('aynı seçenek üçlüsünde akraba kelimeleri yan yana göstermez', () => {
    const pool = ['kedi', 'kara kedi', 'yavru kedi', 'masa', 'kalem', 'bulut'];
    for (let i = 0; i < 50; i++) {
      const choice = pickWords(pool, new Set(), 3);
      const cats = choice.filter((w) => w.includes('kedi'));
      expect(cats.length).toBeLessThanOrEqual(1);
    }
  });

  it('bir kelime çıkınca akrabaları da bir süre gelmez', () => {
    const pool = ['kedi', 'kara kedi', 'masa', 'kalem', 'bulut', 'ağaç', 'gemi', 'top'];
    const used = new Set<string>();
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) seen.push(...pickWords(pool, used, 2));
    expect(seen.filter((w) => w.includes('kedi')).length).toBeLessThanOrEqual(1);
  });

  it('havuz bitince hepsini değil, en uzun süredir görülmeyenleri geri açar', () => {
    const pool = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const used = new Set<string>();
    const order: string[] = [];
    for (let i = 0; i < 4; i++) order.push(...pickWords(pool, used, 2)); // havuz tamamen kullanıldı
    const recent = order.slice(-2);
    const next = pickWords(pool, used, 2);
    // Az önce gösterilenler hemen geri gelmez.
    for (const w of next) expect(recent).not.toContain(w);
  });

  it('büyük havuzda 30 tur boyunca hiç tekrar yok', () => {
    const pool = wordPool({ category: 'karisik', customWords: [], language: 'tr' });
    const used = new Set<string>();
    const all: string[] = [];
    for (let i = 0; i < 30; i++) all.push(...pickWords(pool, used, 3));
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('oda: oyunlar arası kelime hafızası', () => {
  let ts: TestServer;
  beforeEach(async () => {
    ts = await startServer();
  });
  afterEach(async () => {
    await ts.stop();
  });

  const lastState = (c: Client) => eventsOf(c, 'room:state').at(-1) as RoomState;

  it('aynı odada yeni oyuna geçince önceki oyunda gösterilen kelimeler tekrar gelmez', async () => {
    const game = await setupRoom(ts, 1);
    const players = [game.host, game.others[0].socket];
    // Sadece özel kelimeler: havuz küçük ve bilinen, tekrar kolayca görülür.
    const words = Array.from({ length: 12 }, (_, i) => `kelime${i + 1}`);
    game.host.emit('room:settings', { category: 'ozel', customWords: words, rounds: 2 });
    await settle();

    const offered = async () => {
      game.host.emit('game:start');
      await waitForState(game.host, (s) => s.phase === 'choosing');
      const drawerId = lastState(game.host).drawerId;
      const drawer = drawerId === game.hostId ? game.host : players[1];
      await settle();
      return eventsOf(drawer, 'word:choices').at(-1) as string[];
    };

    const firstGame = await offered();
    // Oyunu yarıda bırakıp lobiye dön (oyuncu sayısı yetmeyince oda lobiye döner), sonra yeni oyun başlat.
    game.others[0].socket.emit('room:leave');
    await waitForState(game.host, (s) => s.phase === 'lobby');
    const back = await connectClient(ts);
    await join(back, payload('Geri', { code: game.code }));
    players[1] = back;
    await settle();

    const secondGame = await offered();
    for (const w of secondGame) expect(firstGame).not.toContain(w);
  });
});

describe('cihazın hatırladığı kelimeler (yeni oda kurulsa da)', () => {
  let ts: TestServer;
  beforeEach(async () => {
    ts = await startServer();
  });
  afterEach(async () => {
    await ts.stop();
  });

  it('oyuncunun son gördüğü kelimeler yeni odada önce gösterilmez', async () => {
    const words = ['elma', 'armut', 'kiraz', 'masa', 'kalem', 'bulut'];
    const seen = ['elma', 'armut', 'kiraz'];
    const host = await connectClient(ts);
    const made = await create(host, { ...payload('Ev'), recentWords: seen });
    if (!made.ok) throw new Error(made.error);
    const guest = await connectClient(ts);
    await join(guest, payload('Misafir', { code: made.code, recentWords: ['masa'] }));
    host.emit('room:settings', { category: 'ozel', customWords: words });
    await settle();
    host.emit('game:start');
    await waitForState(host, (s) => s.phase === 'choosing');
    await settle();
    const choices = [...eventsOf(host, 'word:choices'), ...eventsOf(guest, 'word:choices')].at(-1) as string[];
    // Bu cihazlarda görülmemiş olanlar sadece kalem ve bulut: ikisi de mutlaka seçeneklerde olmalı.
    expect(choices).toContain('kalem');
    expect(choices).toContain('bulut');
  });

  it('bozuk ya da aşırı uzun liste katılmayı engellemez', async () => {
    const host = await connectClient(ts);
    const made = await create(host, {
      ...payload('Ev'),
      recentWords: [42, null, 'x'.repeat(500), ...Array(5000).fill('kedi')] as unknown as string[],
    });
    expect(made.ok).toBe(true);
  });
});
