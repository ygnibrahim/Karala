// Odaya katılma isteğini ve sohbet metnini doğrular.
import { AVATAR_COLORS, AVATAR_FACES, type Avatar, LANGUAGES, type Lang, LIMITS, SESSION_TOKEN_PATTERN } from '@shared';
import { containsProfanity, maskProfanity } from '../moderation/profanity';
import { cleanText } from '../utils/text';

export interface CleanJoin {
  sessionId: string;
  name: string;
  avatar: Avatar;
  /** Oyuncunun arayüz dili (yeni odanın kelime dili için). */
  lang: Lang;
  /** Cihazın son gördüğü kelimeler (temizlenmiş, sınırlı). Sadece tekrar etmesin diye kullanılır. */
  recentWords: string[];
}

/** İstemcinin gönderdiği "son görülen kelimeler" listesi: bozuk öğeler atılır, sayı ve uzunluk sınırlanır. */
function sanitizeRecentWords(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const out = new Set<string>();
  for (const w of input.slice(-LIMITS.recentWords * 2)) {
    if (typeof w !== 'string' || w.length > LIMITS.recentWordLength) continue;
    const clean = cleanText(w, LIMITS.recentWordLength).toLocaleLowerCase('tr');
    if (clean) out.add(clean);
  }
  return [...out].slice(-LIMITS.recentWords);
}

export function sanitizeJoin(input: unknown): CleanJoin | null {
  if (!input || typeof input !== 'object') return null;
  const p = input as Record<string, unknown>;

  // Oturum anahtarı tahmin edilemez olmalı: istemci crypto.randomUUID() ile üretir.
  if (typeof p.sessionId !== 'string' || !SESSION_TOKEN_PATTERN.test(p.sessionId)) return null;

  const lang: Lang = LANGUAGES.includes(p.lang as Lang) ? (p.lang as Lang) : 'tr';
  const cleaned = typeof p.name === 'string' ? cleanText(p.name, LIMITS.nameLength) : '';
  // Küfürlü isim herkese görünmesin.
  const name = cleaned && !containsProfanity(cleaned) ? cleaned : lang === 'en' ? 'Player' : 'Oyuncu';

  const avatarIn = (p.avatar && typeof p.avatar === 'object' ? p.avatar : {}) as Record<string, unknown>;
  const color = typeof avatarIn.color === 'string' && AVATAR_COLORS.includes(avatarIn.color) ? avatarIn.color : AVATAR_COLORS[0];
  const face = typeof avatarIn.face === 'string' && AVATAR_FACES.includes(avatarIn.face) ? avatarIn.face : AVATAR_FACES[0];

  return { sessionId: p.sessionId, name, avatar: { color, face }, lang, recentWords: sanitizeRecentWords(p.recentWords) };
}

export function sanitizeRoomCode(input: unknown): string | null {
  const code = typeof input === 'string' ? input.trim().toUpperCase() : '';
  return code.length === LIMITS.roomCodeLength && /^[A-Z]+$/.test(code) ? code : null;
}

export function sanitizeChat(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const clean = cleanText(input, LIMITS.chatLength);
  return clean ? maskProfanity(clean) : null;
}
