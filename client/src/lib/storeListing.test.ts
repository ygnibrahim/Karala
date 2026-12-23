// Mağaza metinleri: karakter sınırları, anahtar kelime kuralları ve inceleme notundaki düğme adlarının uygulamayla uyumu.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { en } from '../i18n/en';
import type { Key } from '../i18n/tr';

const read = (name: string) => readFileSync(new URL(`../../../store/${name}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** "**Alan** (sınır): `metin`" ya da altındaki kod bloğu. */
function fields(markdown: string) {
  const pattern = /\*\*([^*]+)\*\* \((\d+)\):\s*(?:```\n([\s\S]*?)\n```|`([^`\n]+)`)/g;
  return [...markdown.matchAll(pattern)].map((m) => ({ name: m[1], limit: Number(m[2]), text: m[3] ?? m[4] }));
}

const appStore = fields(read('app-store.md'));
const text = (name: string) => {
  const field = appStore.find((f) => f.name === name);
  if (!field) throw new Error(`app-store.md içinde "${name}" yok`);
  return field.text;
};

it.each([
  ['listing.md', 6],
  ['app-store.md', 11],
])('%s: bütün alanlar karakter sınırının içinde', (file, count) => {
  const all = fields(read(file));
  expect(all).toHaveLength(count);
  for (const f of all) expect([...f.text].length, f.name).toBeLessThanOrEqual(f.limit);
});

describe.each([
  ['Türkçe', 'Anahtar kelimeler', ['Ad', 'Alt başlık']],
  ['English', 'Keywords', ['Name', 'Subtitle']],
])('%s anahtar kelimeler', (_lang, keywords, titles) => {
  const words = text(keywords).split(',');

  it('boşluksuz virgülle ayrılır, tekrar etmez', () => {
    for (const w of words) expect(w).toBe(w.trim());
    expect(new Set(words).size).toBe(words.length);
  });

  it('ad ve alt başlıktaki kelimeleri tekrarlamaz (Apple onları zaten arar)', () => {
    const used = titles.flatMap((t) =>
      text(t)
        .toLocaleLowerCase('tr')
        .split(/[^\p{L}]+/u),
    );
    for (const w of words) expect(used).not.toContain(w);
  });
});

it('App Store metinlerinde başka oyunun ya da mağazanın adı geçmez (Apple reddeder)', () => {
  const all = appStore.map((f) => f.text).join('\n');
  expect(all).not.toMatch(/skribbl|gartic|pictionary|draw something|among us|android|google|play store/i);
});

describe('inceleme notu', () => {
  const BUTTONS: Key[] = [
    'terms.accept',
    'home.create',
    'home.join',
    'home.deleteData',
    'settings.start',
    'actions.report',
    'actions.block',
    'blocked.title',
  ];

  it.each(BUTTONS)('"%s" düğmesinin adı uygulamadakiyle aynı', (key) => {
    expect(text('Notes')).toContain(`"${en[key].replace(/^[^\p{L}]+/u, '')}"`);
  });
});
