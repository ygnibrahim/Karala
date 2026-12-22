import { describe, expect, it } from 'vitest';
import { roomFromLink } from './inviteLinks';

describe('davet linkinden oda kodu', () => {
  it('davet linkindeki kodu bulur', () => {
    expect(roomFromLink('https://cizbil.com/?oda=ABCDE')).toBe('ABCDE');
    expect(roomFromLink('https://cizbil.com?oda=abcde')).toBe('ABCDE');
    expect(roomFromLink('https://www.cizbil.com/?utm=x&oda=ABCDE')).toBe('ABCDE');
  });

  it.each([
    ['kod yok', 'https://cizbil.com/'],
    ['kod eksik', 'https://cizbil.com/?oda=ABC'],
    ['kodda geçersiz karakter', 'https://cizbil.com/?oda=AB%3CDE'],
    ['başka sayfa', 'https://cizbil.com/gizlilik.html?oda=ABCDE'],
    ['başka site', 'https://cizbil.com.kotu.site/?oda=ABCDE'],
    ['şifresiz adres', 'http://cizbil.com/?oda=ABCDE'],
    ['adres değil', 'merhaba'],
  ])('%s: yok sayılır', (_neden, link) => {
    expect(roomFromLink(link)).toBeNull();
  });
});
