// Anonim kullanım sayacı: günlük toplamlar, İstanbul gün sınırı, loga yazılan özet ve korumalı /stats adresi.
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { istanbulDay, UsageStats } from '../src/stats/UsageStats';
import { connectClient, create, join, payload, setupRoom, startServer, type TestServer, waitForState } from './helpers';

/** Elle ilerletilen saat ve yakalanan log satırları. */
function fakeStats(start: string) {
  let now = Date.parse(start);
  const lines: string[] = [];
  const stats = new UsageStats(
    () => now,
    (line) => lines.push(line),
  );
  return {
    stats,
    lines,
    advance(ms: number) {
      now += ms;
    },
  };
}

const MIN = 60_000;

describe('UsageStats', () => {
  it('günü İstanbul saatine göre böler (UTC 21:00 = İstanbul gece yarısı)', () => {
    expect(istanbulDay(Date.parse('2026-12-20T20:59:00Z'))).toBe('2026-12-20');
    expect(istanbulDay(Date.parse('2026-12-20T21:00:00Z'))).toBe('2026-12-21');
  });

  it('oturum, oda, oyun ve süre toplamlarını tutar', () => {
    const { stats, advance } = fakeStats('2026-12-20T10:00:00Z');
    stats.roomCreated();
    const a = stats.sessionStarted();
    const b = stats.sessionStarted();
    stats.gameStarted('classic');
    stats.gameStarted('classic');
    stats.gameStarted('telephone');
    advance(10 * MIN);
    stats.sessionEnded(a);
    advance(20 * MIN);
    stats.sessionEnded(b);

    expect(stats.today()).toEqual({
      date: '2026-12-20',
      sessions: 2,
      roomsCreated: 1,
      gamesStarted: 3,
      gamesByMode: { classic: 2, telephone: 1 },
      totalSessionMinutes: 40,
      avgSessionMinutes: 20,
      peakConcurrent: 2,
      partial: true,
    });
  });

  it('aynı anda bağlı en fazla oyuncuyu sayar', () => {
    const { stats } = fakeStats('2026-12-20T10:00:00Z');
    const s1 = stats.sessionStarted();
    const s2 = stats.sessionStarted();
    stats.sessionEnded(s1);
    stats.sessionEnded(s2);
    stats.sessionStarted();
    expect(stats.today().peakConcurrent).toBe(2);
  });

  it('gün bitince özeti tek satır [stats] olarak loga yazar ve yeni güne sıfırdan başlar', () => {
    const { stats, lines, advance } = fakeStats('2026-12-20T20:30:00Z'); // İstanbul 23:30
    stats.roomCreated();
    const s = stats.sessionStarted();
    advance(45 * MIN); // İstanbul 00:15, ertesi gün
    stats.rollover();

    expect(lines).toHaveLength(1);
    expect(lines[0].startsWith('[stats] ')).toBe(true);
    const summary = JSON.parse(lines[0].slice('[stats] '.length));
    expect(summary).toMatchObject({ date: '2026-12-20', sessions: 1, roomsCreated: 1 });
    expect(summary.partial).toBeUndefined();

    // Gece yarısını geçen oyuncu yeni günün zirvesinde görünür; süresi bittiği güne yazılır.
    expect(stats.today()).toMatchObject({ date: '2026-12-21', sessions: 0, roomsCreated: 0, peakConcurrent: 1 });
    stats.sessionEnded(s);
    expect(stats.today().totalSessionMinutes).toBe(45);
    expect(stats.days().map((d) => d.date)).toEqual(['2026-12-20']);
  });

  it('kapanırken yarım günün özetini yazar', () => {
    const { stats, lines } = fakeStats('2026-12-20T10:00:00Z');
    stats.roomCreated();
    stats.flush();
    expect(JSON.parse(lines[0].slice('[stats] '.length))).toMatchObject({ date: '2026-12-20', roomsCreated: 1, partial: true });
  });

  it('özette kimlik, ad ya da IP yok: sadece sayılar', () => {
    const { stats, lines } = fakeStats('2026-12-20T10:00:00Z');
    stats.sessionEnded(stats.sessionStarted());
    stats.flush();
    expect(Object.keys(JSON.parse(lines[0].slice(8))).sort()).toEqual(
      [
        'avgSessionMinutes',
        'date',
        'gamesByMode',
        'gamesStarted',
        'partial',
        'peakConcurrent',
        'roomsCreated',
        'sessions',
        'totalSessionMinutes',
      ].sort(),
    );
  });
});

describe('sunucuda sayaç ve /stats', () => {
  let ts: TestServer | null = null;
  afterEach(async () => {
    await ts?.stop();
    ts = null;
  });

  it('oda kurma, katılma ve oyun başlatmayı sayar', async () => {
    ts = await startServer();
    const game = await setupRoom(ts, 1);
    const playing = waitForState(game.host, (s) => s.phase === 'choosing');
    game.host.emit('game:start');
    await playing;

    expect(ts.server.stats.today()).toMatchObject({
      sessions: 2,
      roomsCreated: 1,
      gamesStarted: 1,
      gamesByMode: { classic: 1 },
      peakConcurrent: 2,
    });
  });

  it('bağlantı kopunca oturum biter ve süresi toplanır', async () => {
    const fake = fakeStats('2026-12-20T10:00:00Z');
    ts = await startServer({ stats: fake.stats });
    const game = await setupRoom(ts, 1);
    fake.advance(5 * MIN);
    game.others[0].socket.disconnect();
    await expect.poll(() => fake.stats.today().totalSessionMinutes).toBe(5);
    // Bir oturum bitti (5 dk), diğeri sürüyor: ortalama sadece bitenlerden hesaplanır.
    expect(fake.stats.today()).toMatchObject({ sessions: 2, avgSessionMinutes: 5 });
  });

  it('noStats ile bağlanan test oyuncuları hiçbir sayıya girmez, gerçek oyuncular sayılmaya devam eder', async () => {
    ts = await startServer();
    const bots = [await connectClient(ts, { noStats: true }), await connectClient(ts, { noStats: true })];
    const room = await create(bots[0], payload('Bot1'));
    if (!room.ok) throw new Error(room.error);
    expect((await join(bots[1], payload('Bot2', { code: room.code }))).ok).toBe(true);
    const playing = waitForState(bots[0], (s) => s.phase === 'choosing');
    bots[0].emit('game:start');
    await playing;
    expect(ts.server.stats.today()).toMatchObject({ sessions: 0, roomsCreated: 0, gamesStarted: 0, peakConcurrent: 0 });

    await setupRoom(ts, 0);
    for (const b of bots) b.disconnect();
    await expect.poll(() => ts?.server.rooms.get(room.code)?.connectedPlayers.length ?? 0).toBe(0);
    // Botların ayrılması gerçek oyuncunun sayısını düşürmez.
    expect(ts.server.stats.today()).toMatchObject({ sessions: 1, roomsCreated: 1, gamesStarted: 0, peakConcurrent: 1 });
  });

  it('anahtar tanımlı değilse /stats 404 döner', async () => {
    ts = await startServer({ statsToken: null });
    const res = await fetch(`${ts.url}/stats`);
    expect(res.status).toBe(404);
  });

  it('yanlış ya da eksik anahtarla 401, doğru anahtarla özet döner', async () => {
    // Anahtar her çalıştırmada rastgele: kodda anahtara benzeyen sabit bir yazı durmasın (gitleaks).
    const token = randomUUID();
    ts = await startServer({ statsToken: token });
    const socket = await connectClient(ts);
    await new Promise((resolve) => socket.emit('room:create', payload('Sayaç'), resolve));

    expect((await fetch(`${ts.url}/stats`)).status).toBe(401);
    expect((await fetch(`${ts.url}/stats`, { headers: { Authorization: 'Bearer yanlis' } })).status).toBe(401);

    const res = await fetch(`${ts.url}/stats`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body.timeZone).toBe('Europe/Istanbul');
    expect(body.today).toMatchObject({ sessions: 1, roomsCreated: 1, partial: true });
    expect(body.days).toEqual([]);
    expect(JSON.stringify(body)).not.toContain('Sayaç');
  });

  it('art arda denemeler 429 ile durdurulur (anahtar tahmin edilemesin), doğru anahtar da beklemek zorunda', async () => {
    const token = randomUUID();
    ts = await startServer({ statsToken: token });
    const attempt = (auth: string) => fetch(`${ts?.url}/stats`, { headers: { Authorization: `Bearer ${auth}` } });
    for (let i = 0; i < 5; i++) expect((await attempt('yanlis')).status).toBe(401);
    const blocked = await attempt(token);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('20');
    // Sınır sadece /stats içindir: sağlık kontrolü çalışmaya devam eder.
    expect((await fetch(`${ts.url}/health`)).status).toBe(200);
  });
});
