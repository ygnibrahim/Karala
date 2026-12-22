// Şikâyet listesi: neyin tutulduğu, sınırları ve korumalı /admin/reports adresi.
import { randomUUID } from 'node:crypto';
import type { ChatMessage } from '@shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportStore } from '../src/moderation/ReportStore';
import type { ReportRecord } from '../src/moderation/reports';
import { settle, setupRoom, startServer, type TestServer, waitFor } from './helpers';

const DAY = 24 * 60 * 60 * 1000;

const record = (name: string): ReportRecord => ({
  room: 'ABCDE',
  reason: 'abuse',
  target: { id: 'hedef-kimlik', name },
  reporter: { id: 'bildiren-kimlik', name: 'Bildiren' },
  recentMessages: ['bir', 'iki'],
  reportCount: 1,
  autoKicked: false,
});

describe('ReportStore', () => {
  it('sadece gereken alanları tutar: kimlikler ve şikâyet edenin adı yok', () => {
    const store = new ReportStore(() => Date.parse('2026-12-22T10:00:00Z'));
    store.add(record('Kaba'));
    expect(store.list()).toEqual([
      {
        at: '2026-12-22T10:00:00.000Z',
        room: 'ABCDE',
        player: 'Kaba',
        reason: 'abuse',
        recentMessages: ['bir', 'iki'],
        reportCount: 1,
        autoKicked: false,
      },
    ]);
  });

  it('en yenisi üstte; en fazla 200 şikâyet tutulur', () => {
    const store = new ReportStore();
    for (let i = 1; i <= 205; i++) store.add(record(`Oyuncu${i}`));
    const names = store.list().map((r) => r.player);
    expect(names).toHaveLength(200);
    expect(names[0]).toBe('Oyuncu205');
    expect(names.at(-1)).toBe('Oyuncu6');
  });

  it('30 günden eskiler silinir', () => {
    let now = Date.parse('2026-12-01T00:00:00Z');
    const store = new ReportStore(() => now);
    store.add(record('Eski'));
    now += 20 * DAY;
    store.add(record('Yeni'));
    now += 11 * DAY;
    expect(store.list().map((r) => r.player)).toEqual(['Yeni']);
  });
});

describe('/admin/reports', () => {
  let ts: TestServer | null = null;
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(async () => {
    await ts?.stop();
    ts = null;
    vi.restoreAllMocks();
  });
  const get = (token?: string) =>
    fetch(`${ts?.url}/admin/reports`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });

  it('oyundaki şikâyet anahtarla görülür; gizli bilgi içermez ve loga da yazılır', async () => {
    const token = randomUUID();
    ts = await startServer({ adminToken: token });
    const game = await setupRoom(ts, 2);
    const [bad, reporter] = game.others;
    bad.socket.emit('chat:send', 'kaba mesaj');
    await settle();
    reporter.socket.emit('player:report', bad.id, 'abuse');
    await waitFor<ChatMessage>(reporter.socket, 'chat:message', (m) => m.key === 'reportThanks');

    const res = await get(token);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const text = await res.text();
    expect(JSON.parse(text).reports).toMatchObject([
      { room: game.code, player: 'Oyuncu1', reason: 'abuse', recentMessages: ['kaba mesaj'], reportCount: 1 },
    ]);
    for (const secret of [bad.sessionId, bad.id, reporter.sessionId, reporter.id, 'Oyuncu2', '127.0.0.1']) {
      expect(text).not.toContain(secret);
    }
    // Yeniden başlatmada liste sıfırlanır; loglardaki kayıt kalır.
    expect(vi.mocked(console.warn).mock.calls.some(([line]) => String(line).includes('player-report'))).toBe(true);
  });

  it('anahtar tanımlı değilse 404; eksik ya da yanlışsa 401; istatistik anahtarıyla açılmaz', async () => {
    ts = await startServer({ adminToken: null });
    expect((await get('herhangi')).status).toBe(404);
    await ts.stop();

    const statsToken = randomUUID();
    ts = await startServer({ adminToken: randomUUID(), statsToken });
    expect((await get()).status).toBe(401);
    expect((await get('yanlis')).status).toBe(401);
    expect((await get(statsToken)).status).toBe(401);
  });

  it('art arda denemeler 429 ile durdurulur', async () => {
    const token = randomUUID();
    ts = await startServer({ adminToken: token });
    for (let i = 0; i < 5; i++) expect((await get('yanlis')).status).toBe(401);
    expect((await get(token)).status).toBe(429);
  });
});
