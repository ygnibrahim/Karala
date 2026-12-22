// Son şikâyetler: oyunun sahibi korumalı sayfadan (/sikayetler) görsün diye bellekte tutulur.
// IP, cihaz/oturum kimliği ve şikâyet edenin adı tutulmaz. Kalıcı disk olmadığı için sunucu yeniden başlayınca
// silinir; aynı şikâyetler sunucu loglarında `player-report` satırlarında kalır (bkz. reports.ts, README).
import type { ReportReason } from '@shared';
import type { ReportRecord } from './reports';

export interface StoredReport {
  /** Şikâyet zamanı (ISO, UTC). */
  at: string;
  room: string;
  /** Şikâyet edilen oyuncunun takma adı. */
  player: string;
  reason: ReportReason;
  /** Şikâyet edilen oyuncunun son mesajları (eskiden yeniye). */
  recentMessages: string[];
  /** Bu odada aynı oyuncuyu şikâyet eden kişi sayısı. */
  reportCount: number;
  /** Yeterli şikâyetle odadan otomatik çıkarıldı mı? */
  autoKicked: boolean;
}

const MAX_REPORTS = 200;
/** Gizlilik metninde yazan süre: sunucu hiç yeniden başlamasa da daha eskisi gösterilmez ve silinir. */
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export class ReportStore {
  private reports: { time: number; report: StoredReport }[] = [];
  /** Listenin başladığı an: sayfa "bundan öncesi loglarda" diyebilsin. */
  readonly since: string;

  constructor(private readonly now: () => number = Date.now) {
    this.since = new Date(this.now()).toISOString();
  }

  add(r: ReportRecord): void {
    const time = this.now();
    this.reports.push({
      time,
      report: {
        at: new Date(time).toISOString(),
        room: r.room,
        player: r.target.name,
        reason: r.reason,
        recentMessages: [...r.recentMessages],
        reportCount: r.reportCount,
        autoKicked: r.autoKicked,
      },
    });
    this.prune();
  }

  /** Şikâyetler, en yenisi üstte. */
  list(): StoredReport[] {
    this.prune();
    return this.reports.map((r) => r.report).reverse();
  }

  private prune(): void {
    const oldest = this.now() - MAX_AGE_MS;
    this.reports = this.reports.filter((r) => r.time >= oldest).slice(-MAX_REPORTS);
  }
}
