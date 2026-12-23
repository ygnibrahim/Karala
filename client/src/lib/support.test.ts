// Destek sayfaları: iletişim adresi, bildirme anlatımı ve uygulamadaki düğme adlarıyla uyum; ana ekrandaki bağlantı.
import { AVATAR_COLORS, AVATAR_FACES } from '@shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import trPage from '../../public/destek.html?raw';
import enPage from '../../public/support.html?raw';
import { en } from '../i18n/en';
import { type Key, tr } from '../i18n/tr';

/** Karşılaştırma için: etiketler, satır sonları ve düğmelerdeki emoji/oklar atılır. */
const plain = (html: string) =>
  html
    .split('<')
    .map((part) => part.slice(part.indexOf('>') + 1))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
const label = (text: string) => text.replace(/^[^\p{L}]+/u, '');

/** Sayfada adı geçen düğmeler: adı değişirse sayfa da güncellenmeli. */
const BUTTONS: Key[] = [
  'home.create',
  'lobby.invite',
  'actions.report',
  'actions.block',
  'blocked.title',
  'home.deleteData',
  'report.abuse',
];

describe.each([
  ['Türkçe', trPage, tr, '24 saat içinde', ['/gizlilik.html', '/kosullar.html', '/support.html']],
  ['İngilizce', enPage, en, 'within 24 hours', ['/privacy.html', '/terms.html', '/destek.html']],
] as const)('%s destek sayfası', (_lang, page, texts, review, links) => {
  it('iletişim adresini, inceleme süresini ve ilgili sayfaları verir', () => {
    expect(page).toContain('href="mailto:cizbiloyun@gmail.com"');
    expect(plain(page)).toContain(review);
    for (const link of links) expect(page).toContain(`href="${link}"`);
  });

  it.each(BUTTONS)('"%s" düğmesinin adı uygulamadakiyle aynı', (key) => {
    expect(plain(page).toLocaleLowerCase('tr')).toContain(label(texts[key]).toLocaleLowerCase('tr'));
  });
});

describe('ana ekrandaki destek bağlantısı', () => {
  beforeEach(() => {
    vi.resetModules();
    // lib/pwa.ts yüklenirken pencereye olay dinleyicisi ekler.
    vi.stubGlobal('window', new EventTarget());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.doUnmock('@capacitor/core');
  });

  async function homeHtml() {
    const { default: Home } = await import('../screens/Home');
    const noop = () => {};
    const props = {
      profile: { name: 'Ayşe', avatar: { color: AVATAR_COLORS[0], face: AVATAR_FACES[0] } },
      onProfile: noop,
      initialCode: null,
      busy: false,
      error: null,
      onCreate: noop,
      onPractice: noop,
      onJoin: noop,
    };
    return renderToStaticMarkup(createElement(Home, props));
  }

  it('tarayıcıda aynı sitedeki sayfayı açar', async () => {
    expect(await homeHtml()).toMatch(/<a href="\/(destek|support)\.html"/);
  });

  it('telefon uygulamasında canlı sitedeki sayfayı açar', async () => {
    vi.doMock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
    vi.stubEnv('VITE_PUBLIC_URL', 'https://cizbil.com');
    expect(await homeHtml()).toMatch(/<a href="https:\/\/cizbil\.com\/(destek|support)\.html"/);
  });
});
