import { createHash } from 'node:crypto';

/**
 * Oyuncunun odalar arasında değişmeyen, herkese açık kodu. "Engelle" listesi bununla tutulur: oyuncu kimliği her
 * odada yeniden üretildiği için o iş görmez. Gizli oturum anahtarının tek yönlü özetidir; anahtar rastgele ve uzun
 * olduğundan koddan anahtara dönülemez, kodu bilen o oyuncunun yerine geçemez. Sunucu bunu hiçbir yere yazmaz.
 */
export function blockKeyFor(sessionId: string): string {
  return createHash('sha256').update(`cizbil-engelleme:${sessionId}`).digest('base64url').slice(0, 22);
}
