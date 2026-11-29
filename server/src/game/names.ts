import { normalizeGuess } from '../utils/text';

/** İki adın aynı sayılacağı biçim: büyük/küçük harf ve Türkçe karakter farkı yok sayılır. */
const nameKey = (name: string) => normalizeGuess(name) || name.toLocaleLowerCase('tr').trim();

/**
 * Odadaki adlarla çakışmayan bir ad döndürür: "Deniz" alınmışsa "Deniz 2", o da alınmışsa "Deniz 3"…
 * Sohbetteki "Deniz bildi!" gibi mesajlar kimin olduğu belli olsun diye. Uzunluk sınırı aşılmaz.
 */
export function uniqueName(name: string, taken: string[], maxLength: number): string {
  const used = new Set(taken.map(nameKey));
  if (!used.has(nameKey(name))) return name;
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`;
    const candidate = `${name.slice(0, maxLength - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(nameKey(candidate))) return candidate;
  }
}
