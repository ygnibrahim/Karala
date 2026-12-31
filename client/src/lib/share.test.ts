// Paylaşma: telefon uygulamasında sistem menüsü (link ve resim), tarayıcıda navigator.share / pano.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ value: true }));
const share = vi.hoisted(() => vi.fn());
const fs = vi.hoisted(() => ({ writeFile: vi.fn(), rmdir: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@capacitor/share', () => ({ Share: { share } }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: fs, Directory: { Cache: 'CACHE' } }));

import { copyLink, shareLink, shareOrDownload, whatsappUrl } from './share';

const LINK = 'https://cizbil.com/?oda=ABCDE';
const URI = 'file:///cache/paylas/cizbil-kedi.png';
const png = new Blob(['resim'], { type: 'image/png' });
const writeText = vi.fn();
const webShare = vi.fn();

/** FileReader Node'da yok: sadece kullanılan kısmı. */
class FakeFileReader {
  result: string | null = null;
  onload: (() => void) | null = null;
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((b) => {
      this.result = `data:image/png;base64,${Buffer.from(b).toString('base64')}`;
      this.onload?.();
    });
  }
}

beforeEach(() => {
  vi.resetAllMocks();
  native.value = true;
  share.mockResolvedValue({});
  fs.rmdir.mockRejectedValue(new Error('klasör yok'));
  fs.writeFile.mockResolvedValue({ uri: URI });
  vi.stubGlobal('FileReader', FakeFileReader);
  vi.stubGlobal('navigator', { userAgent: 'iPhone', share: webShare, clipboard: { writeText } });
});
afterEach(() => vi.unstubAllGlobals());

describe('telefon uygulamasında', () => {
  it('davet linki sistemin paylaşım menüsüyle gönderilir', async () => {
    expect(await shareLink('Gel birlikte çizelim!', LINK)).toBe('shared');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ text: `Gel birlikte çizelim! ${LINK}` }));
    // Ayrı link verilmez: iOS menüyü açarken önizleme için siteye bağlanmasın.
    expect(share.mock.calls[0][0]).not.toHaveProperty('url');
    expect(share.mock.calls[0][0]).not.toHaveProperty('title');
    expect(webShare).not.toHaveBeenCalled();
  });

  it('kullanıcı vazgeçerse bir şey yapılmaz', async () => {
    share.mockRejectedValue(new Error('Share canceled'));
    expect(await shareLink('', LINK)).toBe('shared');
    expect(writeText).not.toHaveBeenCalled();
    await expect(shareOrDownload(png, 'cizbil-kedi.png')).resolves.toBeUndefined();
  });

  it('menü açılamazsa link panoya kopyalanır', async () => {
    share.mockRejectedValue(new Error('Error sharing item'));
    expect(await shareLink('', LINK)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it('çizim geçici klasöre yazılıp dosya olarak paylaşılır; önceki dosya silinir', async () => {
    await shareOrDownload(png, 'cizbil-kedi.png');
    expect(fs.rmdir).toHaveBeenCalledWith(expect.objectContaining({ path: 'paylas', directory: 'CACHE' }));
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'paylas/cizbil-kedi.png',
        directory: 'CACHE',
        data: Buffer.from('resim').toString('base64'),
      }),
    );
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [URI] }));
  });
});

it('WhatsApp adresi mesajı ve linki eksiksiz taşır', () => {
  const target = new URL(whatsappUrl('Gel birlikte çizelim!', LINK));
  expect(target.origin).toBe('https://wa.me');
  expect(target.searchParams.get('text')).toBe(`Gel birlikte çizelim! ${LINK}`);
});

describe('tarayıcıda', () => {
  beforeEach(() => {
    native.value = false;
  });

  it('telefonda tarayıcının paylaşım menüsü açılır', async () => {
    expect(await shareLink('Gel', LINK)).toBe('shared');
    expect(webShare).toHaveBeenCalledWith({ title: 'Çizbil', text: 'Gel', url: LINK });
    expect(share).not.toHaveBeenCalled();
  });

  it('kullanıcı vazgeçerse kopyalanmaz, menü açılamazsa kopyalanır', async () => {
    webShare.mockRejectedValueOnce(new DOMException('', 'AbortError'));
    expect(await shareLink('Gel', LINK)).toBe('shared');
    expect(writeText).not.toHaveBeenCalled();
    webShare.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
    expect(await shareLink('Gel', LINK)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(LINK);
  });

  it('pano erişimi yoksa eski yöntem denenir; o da olmazsa hata bildirilir', async () => {
    writeText.mockRejectedValue(new Error('izin yok'));
    const field = { style: {}, select: vi.fn(), remove: vi.fn() };
    const execCommand = vi.fn().mockReturnValueOnce(true).mockReturnValueOnce(false);
    vi.stubGlobal('document', { createElement: () => field, body: { append: vi.fn() }, execCommand });
    await expect(copyLink(LINK)).resolves.toBeUndefined();
    expect(field).toMatchObject({ value: LINK });
    await expect(copyLink(LINK)).rejects.toThrow();
    expect(field.remove).toHaveBeenCalledTimes(2);
  });

  it('bilgisayarda link panoya kopyalanır', async () => {
    vi.stubGlobal('navigator', { userAgent: 'Windows', share: webShare, clipboard: { writeText } });
    expect(await shareLink('Gel', LINK)).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(LINK);
  });
});

describe('iOS projesi', () => {
  const read = (path: string) => readFileSync(new URL(`../../ios/App/${path}`, import.meta.url), 'utf8');

  it('"Resmi Kaydet" için gereken açıklama iki dilde var (yoksa iOS uygulamayı kapatır)', () => {
    expect(read('App/Info.plist')).toMatch(/<key>NSPhotoLibraryAddUsageDescription<\/key>\s*<string>[^<]{10,}/);
    expect(read('App/en.lproj/InfoPlist.strings')).toMatch(/^NSPhotoLibraryAddUsageDescription = ".{10,}";/m);
  });

  it('dosya eklentisinin istediği gizlilik bildirimi uygulamaya eklenir', () => {
    expect(read('App/PrivacyInfo.xcprivacy')).toContain('NSPrivacyAccessedAPICategoryFileTimestamp');
    const project = read('App.xcodeproj/project.pbxproj');
    const resources = project.slice(
      project.indexOf('Begin PBXResourcesBuildPhase'),
      project.indexOf('End PBXResourcesBuildPhase'),
    );
    expect(resources).toContain('PrivacyInfo.xcprivacy in Resources');
    expect(resources).toContain('InfoPlist.strings in Resources');
  });
});
