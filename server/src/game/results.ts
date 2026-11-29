import type { MessageKey, MessageVars } from '@shared';

/**
 * Oyun sonu sohbet mesajı: tek lider varsa kazanan, en yüksek puan eşitse beraberlik,
 * kimse puan alamadıysa kazanan ilan edilmez.
 */
export function gameOverNote(players: { name: string; score: number }[]): { key: MessageKey; vars?: MessageVars } {
  const top = Math.max(0, ...players.map((p) => p.score));
  if (top === 0) return { key: 'noPoints' };
  const leaders = players.filter((p) => p.score === top).map((p) => p.name);
  if (leaders.length > 1) return { key: 'tie', vars: { names: leaders.join(', ') } };
  return { key: 'winner', vars: { name: leaders[0] } };
}
