// Oyuncu bildirimlerinin kaydı. Bildirimler sunucu kaydına (Render → Logs) yazılır ve son şikâyetler sayfası için
// bellekte tutulur (bkz. ReportStore); başka yere gönderilmez.
// Gizli oturum anahtarı ve IP adresi gibi bilgiler asla eklenmez.
import type { ReportReason } from '@shared';

export interface ReportRecord {
  room: string;
  reason: ReportReason;
  target: { id: string; name: string };
  reporter: { id: string; name: string };
  /** Bildirilen oyuncunun son mesajları (bağlam için). */
  recentMessages: string[];
  /** Bu oyuncuyu bu odada bildiren farklı kişi sayısı. */
  reportCount: number;
  autoKicked: boolean;
}

export type ReportSink = (record: ReportRecord) => void;

/** Varsayılan kayıt: sunucu günlüğüne tek satır JSON. Testlerde değiştirilebilir. */
export const defaultReportSink: ReportSink = (record) => {
  console.warn(JSON.stringify({ type: 'player-report', at: new Date().toISOString(), ...record }));
};
