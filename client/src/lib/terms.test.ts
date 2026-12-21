// Kullanım koşulları: onaysız oyun açılmaz, onay cihazda sürümüyle saklanır, sayfalar gerekli maddeleri içerir.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import trPage from '../../public/kosullar.html?raw';
import enPage from '../../public/terms.html?raw';

/** Tarayıcı deposunun yerine geçen basit depo. */
function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

/** Uygulama yeniden açılmış gibi: modüller sıfırdan yüklenir, depo aynı kalır. */
async function reopen() {
  vi.resetModules();
  const terms = await import('./terms');
  const { default: TermsGate } = await import('../screens/Terms');
  return { terms, html: () => renderToStaticMarkup(createElement(TermsGate, null, 'OYUN EKRANI')) };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  // lib/pwa.ts yüklenirken pencereye olay dinleyicisi ekler.
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('onay ekranı', () => {
  it('ilk açılışta oyun yerine koşullar, bağlantısı ve onay düğmesi görünür', async () => {
    const app = await reopen();
    const html = app.html();
    expect(html).not.toContain('OYUN EKRANI');
    expect(html).toMatch(/href="[^"]*\/(kosullar|terms)\.html"/);
    expect(html).toMatch(/<button[^>]*>(Kabul ediyorum|I agree)<\/button>/);
  });

  it('onaylanınca oyun açılır ve uygulama yeniden açılınca bir daha sorulmaz', async () => {
    (await reopen()).terms.acceptTerms();
    const app = await reopen();
    expect(app.terms.termsAccepted()).toBe(true);
    expect(app.html()).toBe('OYUN EKRANI');
  });

  it('koşulların sürümü değişirse tekrar sorulur', async () => {
    vi.stubGlobal('localStorage', fakeStorage({ 'karala.terms': '2020-01-01' }));
    const app = await reopen();
    expect(app.terms.termsAccepted()).toBe(false);
    expect(app.html()).not.toContain('OYUN EKRANI');
  });

  it('depolama kapalıysa onay en azından bu açılışta geçerlidir', async () => {
    const blocked = () => {
      throw new Error('depolama kapalı');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    const app = await reopen();
    expect(app.terms.termsAccepted()).toBe(false);
    app.terms.acceptTerms();
    expect(app.html()).toBe('OYUN EKRANI');
  });
});

describe('koşullar sayfaları', () => {
  it('sayfaların sürümü uygulamadaki sürümle aynı (değişince ikisi birlikte artar)', async () => {
    const { terms } = await reopen();
    for (const page of [trPage, enPage]) expect(page).toContain(`data-terms-version="${terms.TERMS_VERSION}"`);
  });

  it.each([
    ['Türkçe', trPage, ['sıfır tolerans', 'küfür', 'taciz', 'nefret söylemi', 'uygunsuz çizim', 'engellen', '24 saat içinde']],
    [
      'İngilizce',
      enPage,
      ['zero tolerance', 'profanity', 'harassment', 'hate speech', 'inappropriate drawings', 'blocked', 'within 24 hours'],
    ],
  ])('%s sayfa gerekli maddeleri ve iletişim adresini içerir', (_lang, page, required) => {
    const text = page.toLocaleLowerCase('tr');
    for (const phrase of required) expect(text).toContain(phrase.toLocaleLowerCase('tr'));
    expect(page).toContain('mailto:cizbiloyun@gmail.com');
  });
});
