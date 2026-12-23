// Ayarlara göre kelime havuzunu oluşturur ve tekrarsız kelime seçer.
import { CUSTOM_ONLY_CATEGORY, type Lang, type Settings } from '@shared';
import { pickRandom } from '../utils/random';
import { WORDS } from './wordList';
import { WORDS_EN } from './wordListEn';

/** Dil → kategori → kelimeler. */
export const WORD_LISTS: Record<Lang, Record<string, string[]>> = { tr: WORDS, en: WORDS_EN };

/** Kelime listelerindeki tüm kelimeler (iki dil): istemciden gelen "son görülenler" listesi buna göre süzülür. */
const KNOWN_WORDS = new Set(Object.values(WORD_LISTS).flatMap((lists) => lists.karisik ?? []));

/** Kelime listelerimizde olan bir kelime mi? */
export const isKnownWord = (word: string) => KNOWN_WORDS.has(word);

export function wordPool(settings: Pick<Settings, 'category' | 'customWords' | 'language'>): string[] {
  if (settings.category === CUSTOM_ONLY_CATEGORY) return settings.customWords;
  const lists = WORD_LISTS[settings.language] ?? WORDS;
  const base = lists[settings.category] ?? lists.karisik;
  return [...new Set([...base, ...settings.customWords])];
}

/** Akrabalık için ortak sayılacak en kısa kelime parçası ("su", "of" gibi kısa parçalar akraba yapmaz). */
const MIN_SHARED_TOKEN = 4;

/**
 * İki kelime akraba mı? Biri diğerinin içinde tam kelime olarak geçiyorsa ("at" ↔ "at nalı") ya da
 * en az 4 harfli ortak bir parçaları varsa ("kara kedi" ↔ "yavru kedi").
 */
function isRelated(a: string, b: string): boolean {
  if (a === b) return false;
  if (` ${b} `.includes(` ${a} `) || ` ${a} `.includes(` ${b} `)) return true;
  const tokens = new Set(a.split(' ').filter((t) => t.length >= MIN_SHARED_TOKEN));
  return b.split(' ').some((t) => tokens.has(t));
}

/** Havuzdaki akraba kelimeler: oyuncular "kedi"den sonra "kara kedi"yi tekrar gibi algılıyor. */
export function relatedTo(word: string, pool: readonly string[]): string[] {
  return pool.filter((w) => isRelated(word, w));
}

/**
 * Havuzdan n kelime seçer ve hepsini (akrabalarıyla birlikte) kullanılmış sayar: gösterilip seçilmeyen
 * kelime de aynı oyunda tekrar gelmez. `used` eklenme sırasını korur (en eski başta); taze kelime
 * yetmezse hepsi birden değil, en uzun süredir görülmeyenler geri açılır.
 */
export function pickWords(pool: readonly string[], used: Set<string>, n: number): string[] {
  let fresh = pool.filter((w) => !used.has(w));
  if (fresh.length < n) {
    // Havuzun yarısı yeniden taze olana kadar en eskileri serbest bırak: az önce görülenler hemen dönmesin.
    const inPool = new Set(pool);
    const target = Math.max(n, Math.ceil(pool.length / 2));
    let freeCount = fresh.length;
    for (const w of used) {
      if (freeCount >= target) break;
      if (inPool.has(w)) {
        used.delete(w);
        freeCount++;
      }
    }
    fresh = pool.filter((w) => !used.has(w));
  }

  // Seçenekler arasında akraba kelime olmasın; yetmezse (çok küçük havuz) kalanlardan tamamlanır.
  const shuffled = pickRandom(fresh, fresh.length);
  const picked: string[] = [];
  for (const w of shuffled) {
    if (picked.length === n) break;
    if (!picked.some((p) => isRelated(p, w))) picked.push(w);
  }
  for (const w of shuffled) {
    if (picked.length === n) break;
    if (!picked.includes(w)) picked.push(w);
  }

  for (const w of picked) {
    // Sona taşı: en yeni kullanılan olsun.
    used.delete(w);
    used.add(w);
    for (const r of relatedTo(w, pool)) if (!used.has(r)) used.add(r);
  }
  return picked;
}

/** Kelimenin geldiği kategorinin kimliği (Sahtekâr modunda sahtekârın tek ipucu); listede yoksa özel kelime. */
export function categoryOf(word: string, language: Lang = 'tr'): string {
  for (const [id, list] of Object.entries(WORD_LISTS[language] ?? WORDS)) {
    if (id !== 'karisik' && list.includes(word)) return id;
  }
  return CUSTOM_ONLY_CATEGORY;
}

/** Kelimeyle aynı kategoriden, onunla akraba olmayan n kelime (deneme odasındaki botun yanlış tahminleri). */
export function decoysFor(word: string, language: Lang, n: number): string[] {
  const lists = WORD_LISTS[language] ?? WORDS;
  const list = lists[categoryOf(word, language)] ?? lists.karisik;
  return pickRandom(
    list.filter((w) => w !== word && !isRelated(w, word)),
    n,
  );
}
