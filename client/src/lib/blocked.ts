// Engellenen oyuncular: mesajları ve çizimleri sadece bu cihazda gizlenir (karşı taraf bilmez, sunucuya gitmez).
// Liste, oyuncunun odalar arasında değişmeyen koduyla (blockKey) tutulur; oda değişince de geçerli kalır.
import type { DrawItem } from '@shared';
import { useSyncExternalStore } from 'react';

const KEY = 'karala.blocked';
const MAX = 500;

export interface BlockedPlayer {
  key: string;
  /** Engellendiği andaki takma adı: listede tanınsın diye. */
  name: string;
  /** Engellenme zamanı (ms). */
  at: number;
}

export type BlockedMap = ReadonlyMap<string, BlockedPlayer>;

function load(): BlockedPlayer[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(list)) return [];
    return list
      .filter((p): p is BlockedPlayer => typeof p?.key === 'string' && typeof p.name === 'string' && typeof p.at === 'number')
      .slice(-MAX);
  } catch {
    return [];
  }
}

let blocked: BlockedMap = new Map(load().map((p) => [p.key, p]));
const listeners = new Set<() => void>();

function update(next: BlockedPlayer[]) {
  blocked = new Map(next.slice(-MAX).map((p) => [p.key, p]));
  try {
    localStorage.setItem(KEY, JSON.stringify([...blocked.values()]));
  } catch {
    /* gizli sekme vb.: sadece bu oturumda geçerli olur */
  }
  for (const l of listeners) l();
}

export function blockPlayer(key: string, name: string): void {
  update([...[...blocked.values()].filter((p) => p.key !== key), { key, name, at: Date.now() }]);
}

export function unblockPlayer(key: string): void {
  update([...blocked.values()].filter((p) => p.key !== key));
}

export const blockedPlayers = (): BlockedMap => blocked;

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Engellenenler (kod → oyuncu); liste değişince bileşen yeniden çizilir. */
export function useBlocked(): BlockedMap {
  return useSyncExternalStore(subscribe, blockedPlayers, blockedPlayers);
}

// ---- Odadaki oyuncu kimliği → kod ----
// Oda durumu çizeni oda içi kimliğiyle bildirir. Oyuncu odadan çıkınca listeden düşer ama çizimi bir süre daha
// ekranda kalabilir; o yüzden görülen oyuncuların kodu hatırlanır.

const MAX_SEEN = 500;
const seen = new Map<string, string>();

export function rememberPlayers(players: readonly { id: string; blockKey: string }[]): void {
  for (const p of players) seen.set(p.id, p.blockKey);
  for (const id of seen.keys()) {
    if (seen.size <= MAX_SEEN) break;
    seen.delete(id);
  }
}

/** Odadaki bu oyuncu (oda içi kimliğiyle) engelli mi? */
export function isBlockedId(blocked: BlockedMap, playerId: string | null | undefined): boolean {
  const key = playerId ? seen.get(playerId) : undefined;
  return key !== undefined && blocked.has(key);
}

// ---- İçeriği süzme ----

/** Engellenenlerin mesajları çıkarılmış sohbet. */
export function visibleMessages<T extends { fromKey?: string }>(messages: readonly T[], blocked: BlockedMap): T[] {
  return messages.filter((m) => !m.fromKey || !blocked.has(m.fromKey));
}

/** Ortak tuvalden (Sahtekâr) engellenenlerin çizgileri çıkarılmış çizim. */
export function visibleItems(items: readonly DrawItem[], blocked: BlockedMap): DrawItem[] {
  return items.filter((it) => !it.by || !blocked.has(it.by));
}

/**
 * Kırık Telefon: önüme gelen yazı ya da çizim kimin? Zincirler her adımda bir kişi kaydığı için hep
 * sıradaki bir önceki oyuncunun. (Kural sunucuda: TelephoneGame.chainIndexFor)
 */
export function previousAuthor(participants: readonly string[], playerId: string): string | null {
  const i = participants.indexOf(playerId);
  return i < 0 ? null : participants[(i - 1 + participants.length) % participants.length];
}
