// Davet linkinin uygulamayı açması: Apple/Google dosyaları, değerlerin doğrulanması ve uygulama projelerindeki ayarlar.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_ID, parseFingerprints, parseTeamId } from '../src/wellKnown';
import { startServer, type TestServer } from './helpers';

const TEAM = 'A1B2C3D4E5';
const FINGERPRINT = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, '0').toUpperCase()).join(':');
const AASA = '/.well-known/apple-app-site-association';
const ASSETS = '/.well-known/assetlinks.json';

describe('.well-known dosyaları', () => {
  let ts: TestServer | null = null;
  afterEach(async () => {
    await ts?.stop();
    ts = null;
  });

  it('Apple dosyası JSON olarak, yönlendirmesiz sunulur ve sadece davet linkini kapsar', async () => {
    ts = await startServer({ appLinks: { teamId: TEAM, fingerprints: [] } });
    const res = await fetch(ts.url + AASA, { redirect: 'manual' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    const [detail] = (await res.json()).applinks.details;
    expect(detail.appIDs).toEqual([`${TEAM}.com.cizbil.app`]);
    expect(detail.components).toHaveLength(1);
    expect(detail.components[0]).toMatchObject({ '/': '/', '?': { oda: '?????' } });
  });

  it('Android dosyası JSON olarak uygulama kimliğini ve parmak izlerini verir', async () => {
    ts = await startServer({ appLinks: { teamId: null, fingerprints: [FINGERPRINT] } });
    const res = await fetch(ts.url + ASSETS, { redirect: 'manual' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/^application\/json/);
    expect(await res.json()).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: 'com.cizbil.app', sha256_cert_fingerprints: [FINGERPRINT] },
      },
    ]);
  });

  it('değer girilmediyse 404 döner (yarım dosya ya da oyun sayfası değil)', async () => {
    ts = await startServer({ appLinks: { teamId: null, fingerprints: [] } });
    for (const path of [AASA, ASSETS]) expect((await fetch(ts.url + path)).status).toBe(404);
  });
});

describe('Render panelinden girilen değerler', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('doğru değerler kabul edilir (boşluk ve küçük harf sorun olmaz, birden çok parmak izi olabilir)', () => {
    expect(parseTeamId(` ${TEAM} `)).toBe(TEAM);
    expect(parseFingerprints(`${FINGERPRINT.toLowerCase()}, ${FINGERPRINT}`)).toEqual([FINGERPRINT, FINGERPRINT]);
    expect(parseTeamId(undefined)).toBeNull();
    expect(parseFingerprints('')).toEqual([]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it('yanlış biçim yayınlanmaz ve loga hata yazılır', () => {
    expect(parseTeamId('com.cizbil.app')).toBeNull();
    expect(parseFingerprints('AA:BB')).toEqual([]);
    // SHA-1 (20 çift) sık yapılan hatadır.
    expect(parseFingerprints(FINGERPRINT.slice(0, 59))).toEqual([]);
    expect(console.error).toHaveBeenCalledTimes(3);
  });
});

describe('uygulama projeleri aynı adresi ve kimliği kullanır', () => {
  const read = (path: string) => readFileSync(new URL(`../../client/${path}`, import.meta.url), 'utf8');

  it('Android: autoVerify açık, https://cizbil.com/ kapsanır', () => {
    const filter = read('android/app/src/main/AndroidManifest.xml').match(
      /<intent-filter android:autoVerify="true">[\s\S]*?<\/intent-filter>/,
    )?.[0];
    for (const part of [
      'android.intent.action.VIEW',
      'category.BROWSABLE',
      'category.DEFAULT',
      'scheme="https"',
      'host="cizbil.com"',
      'path="/"',
    ]) {
      expect(filter).toContain(part);
    }
    expect(read('android/app/build.gradle')).toContain(`applicationId "${APP_ID}"`);
  });

  it('iOS: Associated Domains yetkisi projeye bağlı', () => {
    expect(read('ios/App/App/App.entitlements')).toContain('<string>applinks:cizbil.com</string>');
    const project = read('ios/App/App.xcodeproj/project.pbxproj');
    expect(project.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)).toHaveLength(2);
    expect(project).toContain(`PRODUCT_BUNDLE_IDENTIFIER = ${APP_ID};`);
  });
});
