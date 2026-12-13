// tr.ts / en.ts tutarlılığı. Aynı anahtarların varlığını TypeScript zaten denetliyor (en: Record<Key, string>);
// bu test onun göremediklerine bakar: {yer tutucular}, boş metin, çevrilmeden kalan Türkçe ve sunucu mesajları.

import { describe, expect, it } from 'vitest';
import messagesSrc from '../../../shared/messages.ts?raw';
import typesSrc from '../../../shared/types.ts?raw';
import { en } from './en';
import { type Key, tr } from './tr';

const keys = Object.keys(tr) as Key[];
const placeholders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

/** Kaynak dosyadaki `type Ad = 'a' | 'b' ...` birleşimindeki değerleri döner (tür çalışma anında yok). */
function unionValues(src: string, typeName: string): string[] {
  const body = src.match(new RegExp(`type ${typeName} =([^;]+);`))?.[1];
  if (!body) throw new Error(`${typeName} türü bulunamadı`);
  return [...body.matchAll(/'(\w+)'/g)].map((m) => m[1]);
}

describe('çeviriler (tr / en)', () => {
  it('her metinde iki dilin {yer tutucuları} aynı', () => {
    const wrong = keys
      .filter((k) => placeholders(tr[k]).join() !== placeholders(en[k]).join())
      .map((k) => `${k}: tr ${placeholders(tr[k]).join(' ')} · en ${placeholders(en[k]).join(' ')}`);
    expect(wrong).toEqual([]);
  });

  it('boş metin yok', () => {
    expect(keys.filter((k) => !tr[k].trim() || !en[k].trim())).toEqual([]);
  });

  it('İngilizce metinlerde çevrilmeden kalan Türkçe yok', () => {
    // Oyunun adı, ülkenin resmi adı gibi bilerek Türkçe kalan sözcükler buraya eklenir.
    const allowed = /Çizbil|Türkçe|Türkiye/g;
    const turkish = /[çğıöşüÇĞİÖŞÜ]/;
    expect(keys.filter((k) => turkish.test(en[k].replace(allowed, '')))).toEqual([]);
  });

  it('sunucunun her hazır mesajının iki dilde de metni var', () => {
    const messageKeys = unionValues(messagesSrc, 'MessageKey');
    expect(messageKeys.length).toBeGreaterThan(10);
    expect(messageKeys.map((m) => `msg.${m}`).filter((k) => !(k in tr) || !(k in en))).toEqual([]);
  });

  it('mesajlarda çevrilen oyun modu ve takım adlarının metni var', () => {
    const needed = [
      ...unionValues(typesSrc, 'GameMode').map((m) => `mode.${m}.name`),
      ...unionValues(typesSrc, 'TeamId').map((t) => `team.${t}`),
    ];
    expect(needed.filter((k) => !(k in tr))).toEqual([]);
  });
});
