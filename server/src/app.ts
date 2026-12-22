// HTTP + Socket.IO sunucusunu kurar. Dinlemeye başlamaz: bunu index.ts (ya da testler) yapar.
import { timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ClientToServer, ServerToClient } from '@shared';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { ADMIN_TOKEN, CORS_ORIGINS, HTTP_RATE_LIMITS, IS_HOSTED, SERVER_LIMITS, STATS_TOKEN, VERSION } from './config';
import type { IO } from './game/Room';
import { RoomManager } from './game/RoomManager';
import { ReportStore } from './moderation/ReportStore';
import { defaultReportSink } from './moderation/reports';
import { requestIp } from './socket/clientIp';
import { KeyedRateLimiter } from './socket/KeyedRateLimiter';
import { registerHandlers } from './socket/registerHandlers';
import { UsageStats } from './stats/UsageStats';
import { type AppLinks, appLinksFromEnv, appleAppSiteAssociation, assetLinks } from './wellKnown';

export interface KaralaServer {
  httpServer: HttpServer;
  io: IO;
  rooms: RoomManager;
  stats: UsageStats;
  close(): Promise<void>;
}

const CLIENT_DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));

export interface ServerOptions {
  serveClient?: boolean;
  /** Davet linkinin açacağı uygulamalar (testlerde sahte değer verilebilir). */
  appLinks?: AppLinks;
  /** Anonim kullanım sayacı (testlerde sahte saat/log verilebilir). */
  stats?: UsageStats;
  /** /stats anahtarı; null ise /stats 404 döner. */
  statsToken?: string | null;
  /** Son şikâyetler (testlerde sahte saat verilebilir). */
  reports?: ReportStore;
  /** /admin/reports anahtarı; null ise adres 404 döner. */
  adminToken?: string | null;
}

/** Gün bitişini olay gelmese de yakalamak için sayaç bu aralıkla kontrol edilir. */
const STATS_TICK_MS = 60_000;

/** Bearer anahtarını sabit sürede karşılaştırır (zamanlama ile tahmin edilmesin). */
function tokenMatches(header: string | undefined, token: string): boolean {
  const given = Buffer.from(header?.startsWith('Bearer ') ? header.slice(7).trim() : '');
  const expected = Buffer.from(token);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Anahtarla korunan adres: anahtar tanımlı değilse yokmuş gibi 404, eksik ya da yanlışsa 401. */
function requireToken(token: string | null): RequestHandler {
  return (req, res, next) => {
    if (!token) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    if (!tokenMatches(req.get('authorization'), token)) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }
    next();
  };
}

export function createKaralaServer({
  serveClient = true,
  appLinks = appLinksFromEnv(),
  stats = new UsageStats(),
  statsToken = STATS_TOKEN,
  reports = new ReportStore(),
  adminToken = ADMIN_TOKEN,
}: ServerOptions = {}): KaralaServer {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // React'in style={...} öznitelikleri satır içi stil gerektirir.
          styleSrc: ["'self'", "'unsafe-inline'"],
          fontSrc: ["'self'"],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'ws:', 'wss:'],
          workerSrc: ["'self'"],
          manifestSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          // Sadece HTTPS'te (Render) anlamlı; yerelde http ile test ederken kaynakları bozmasın.
          upgradeInsecureRequests: IS_HOSTED ? [] : null,
        },
      },
      // Google Fonts gibi dış kaynaklar CORP başlığı göndermediği için kapalı.
      crossOriginEmbedderPolicy: false,
    }),
  );

  // IP başına istek sınırı: sayfalar için cömert, /stats için sıkı (anahtar deneme yanılmayla aranmasın).
  const httpLimiter = new KeyedRateLimiter(HTTP_RATE_LIMITS);
  const rateLimit =
    (bucket: keyof typeof HTTP_RATE_LIMITS): RequestHandler =>
    (req, res, next) => {
      if (httpLimiter.take(requestIp(req.headers, req.socket.remoteAddress), bucket)) return next();
      res.status(429).set('Retry-After', '20').json({ error: 'tooManyRequests' });
    };
  app.use(rateLimit('page'));

  const httpServer = createServer(app);
  const io: IO = new Server<ClientToServer, ServerToClient>(httpServer, {
    cors: { origin: CORS_ORIGINS?.length ? CORS_ORIGINS : true },
    maxHttpBufferSize: SERVER_LIMITS.maxMessageBytes,
  });
  const rooms = new RoomManager(io, stats, (record) => {
    defaultReportSink(record);
    reports.add(record);
  });
  registerHandlers(io, rooms, stats);
  const statsTimer = setInterval(() => stats.rollover(), STATS_TICK_MS);
  statsTimer.unref();

  // Davet linki telefonda uygulamayı açsın (Universal Links / App Links). Değer girilmediyse 404.
  app.get('/.well-known/apple-app-site-association', (_req, res) => {
    if (appLinks.teamId) res.type('application/json').json(appleAppSiteAssociation(appLinks.teamId));
    else res.status(404).end();
  });
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    if (appLinks.fingerprints.length > 0) res.json(assetLinks(appLinks.fingerprints));
    else res.status(404).end();
  });

  // Barındırma servisinin "sunucu ayakta mı?" kontrolü.
  app.get('/health', (_req, res) => {
    res.json({ ok: true, version: VERSION, rooms: rooms.size });
  });

  // Anonim günlük kullanım özeti (sadece toplam sayılar). Anahtar tanımlı değilse adres yokmuş gibi davranır.
  app.get('/stats', rateLimit('stats'), requireToken(statsToken), (_req, res) => {
    res.json({ timeZone: 'Europe/Istanbul', today: stats.today(), days: stats.days() });
  });

  // Son şikâyetler (sayfası: client/public/sikayetler.html).
  app.get('/admin/reports', rateLimit('admin'), requireToken(adminToken), (_req, res) => {
    res.json({ since: reports.since, reports: reports.list() });
  });

  // Derlenmiş istemciyi de aynı adresten sun.
  if (serveClient && existsSync(CLIENT_DIST)) {
    app.use(
      express.static(CLIENT_DIST, {
        // /gizlilik → gizlilik.html (mağaza sayfalarında kısa adres)
        extensions: ['html'],
        setHeaders(res, path) {
          // İçerik özetli dosyalar hiç değişmez; sw.js ve index.html her zaman taze alınmalı.
          if (path.includes(`${sep}assets${sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          else res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get(/.*/, (_req, res) => res.sendFile('index.html', { root: CLIENT_DIST }));
  }

  return {
    httpServer,
    io,
    rooms,
    stats,
    async close() {
      clearInterval(statsTimer);
      rooms.closeAll();
      await io.close();
      // Kapanan bağlantıların oturum süreleri yazıldıktan sonra günün yarım özetini loga bırak.
      stats.flush();
    },
  };
}
