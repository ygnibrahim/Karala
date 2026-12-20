// Anonim, günlük toplam kullanım istatistiği. Kişiyi tanımlayan hiçbir şey (takma ad, IP, oyuncu/oturum
// kimliği, sohbet, çizim) tutulmaz: sadece sayılar ve süreler. Gün, Europe/Istanbul saatine göre bölünür.
// Kalıcı disk olmadığı için her gün bitince (ve sunucu kapanırken) özet tek satır olarak loga yazılır:
//   [stats] {"date":"2026-12-21","sessions":42,...}
import type { GameMode } from '@shared';

export interface DaySummary {
  /** Europe/Istanbul takvim günü (YYYY-AA-GG). */
  date: string;
  /** Odaya giren oyuncu oturumu sayısı (bir bağlantının odaya girmesinden ayrılmasına kadar). */
  sessions: number;
  roomsCreated: number;
  gamesStarted: number;
  gamesByMode: Partial<Record<GameMode, number>>;
  /** Bu gün biten oturumların toplam süresi (dakika). */
  totalSessionMinutes: number;
  avgSessionMinutes: number;
  /** Aynı anda odada bağlı en fazla oyuncu. */
  peakConcurrent: number;
  /** Gün henüz bitmediyse (anlık görünüm ya da sunucu kapanırken yazılan özet). */
  partial?: true;
}

interface DayCounters {
  date: string;
  sessions: number;
  roomsCreated: number;
  gamesStarted: number;
  gamesByMode: Partial<Record<GameMode, number>>;
  endedSessions: number;
  totalSessionMs: number;
  peakConcurrent: number;
}

const DAY_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Verilen anın İstanbul saatine göre takvim günü (YYYY-AA-GG). */
export function istanbulDay(ms: number): string {
  return DAY_FORMAT.format(ms);
}

/** Bellekte tutulan en fazla geçmiş gün (sunucu açık kaldığı sürece). */
const MAX_HISTORY_DAYS = 60;

const minutes = (ms: number) => Math.round((ms / 60_000) * 10) / 10;

export class UsageStats {
  private day: DayCounters;
  private history: DaySummary[] = [];
  private concurrent = 0;

  constructor(
    private readonly now: () => number = Date.now,
    // Proje kuralı: sunucu kayıtları console.warn/error ile yazılır (bildirim kayıtları da böyle).
    private readonly log: (line: string) => void = (line) => console.warn(line),
  ) {
    this.day = this.emptyDay(istanbulDay(this.now()));
  }

  /** Bir oyuncu bağlantısı odaya girdi. Oturumun başlangıç zamanını döner. */
  sessionStarted(): number {
    this.rollover();
    this.day.sessions++;
    this.concurrent++;
    this.day.peakConcurrent = Math.max(this.day.peakConcurrent, this.concurrent);
    return this.now();
  }

  /** Oturum bitti (odadan çıktı ya da bağlantı koptu). Süre, bittiği güne yazılır. */
  sessionEnded(startedAt: number): void {
    this.rollover();
    this.concurrent = Math.max(0, this.concurrent - 1);
    this.day.endedSessions++;
    this.day.totalSessionMs += Math.max(0, this.now() - startedAt);
  }

  roomCreated(): void {
    this.rollover();
    this.day.roomsCreated++;
  }

  gameStarted(mode: GameMode): void {
    this.rollover();
    this.day.gamesStarted++;
    this.day.gamesByMode[mode] = (this.day.gamesByMode[mode] ?? 0) + 1;
  }

  /** Gün değiştiyse önceki günü kapatır ve loga yazar. Olay olmasa da gün bitsin diye düzenli çağrılır. */
  rollover(): void {
    const today = istanbulDay(this.now());
    if (today === this.day.date) return;
    const summary = this.summarize(this.day);
    this.log(`[stats] ${JSON.stringify(summary)}`);
    this.history.push(summary);
    if (this.history.length > MAX_HISTORY_DAYS) this.history.shift();
    this.day = this.emptyDay(today);
    // Gece yarısını geçen oyuncular yeni günün anlık zirvesine de sayılır.
    this.day.peakConcurrent = this.concurrent;
  }

  /** Sunucu kapanırken: bitmemiş günün özetini loga yazar. */
  flush(): void {
    this.rollover();
    this.log(`[stats] ${JSON.stringify(this.today())}`);
  }

  /** Bugünün şu ana kadarki özeti. */
  today(): DaySummary {
    this.rollover();
    return { ...this.summarize(this.day), partial: true };
  }

  /** Sunucu açıldığından beri biten günler (eskiden yeniye). */
  days(): DaySummary[] {
    this.rollover();
    return [...this.history];
  }

  private summarize(d: DayCounters): DaySummary {
    return {
      date: d.date,
      sessions: d.sessions,
      roomsCreated: d.roomsCreated,
      gamesStarted: d.gamesStarted,
      gamesByMode: { ...d.gamesByMode },
      totalSessionMinutes: minutes(d.totalSessionMs),
      avgSessionMinutes: d.endedSessions ? minutes(d.totalSessionMs / d.endedSessions) : 0,
      peakConcurrent: d.peakConcurrent,
    };
  }

  private emptyDay(date: string): DayCounters {
    return {
      date,
      sessions: 0,
      roomsCreated: 0,
      gamesStarted: 0,
      gamesByMode: {},
      endedSessions: 0,
      totalSessionMs: 0,
      peakConcurrent: 0,
    };
  }
}
