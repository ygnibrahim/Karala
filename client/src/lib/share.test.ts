// Paylaşma: telefon uygulamasında sistem menüsü (link ve resim), tarayıcıda navigator.share / pano.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ value: true }));
const share = vi.hoisted(() => vi.fn());
const fs = vi.hoisted(() => ({ writeFile: vi.fn(), rmdir: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@capacitor/share', () => ({ Share: { share } }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: fs, Directory: { Cache: 'CACHE' } }));

import { copyLink, shareOrDownload } from './share';

const LINK = 'https://cizbil.com/?oda=ABCDE';
const URI = 'file:///cache/paylas/cizbil-kedi.png';
const png = new Blob(['resim'], { type: 'image/png' });
const writeText = vi.fn();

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
  vi.stubGlobal('navigator', { userAgent: 'iPhone', clipboard: { writeText } });
});
afterEach(() => vi.unstubAllGlobals());

describe('telefon uygulamasında', () => {
  it('kullanıcı vazgeçerse bir şey yapılmaz', async () => {
    share.mockRejectedValue(new Error('Share canceled'));
    await expect(shareOrDownload(png, 'cizbil-kedi.png')).resolves.toBeUndefined();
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

describe('davet linki', () => {
  it('panoya kopyalanır', async () => {
    await copyLink(LINK);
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
