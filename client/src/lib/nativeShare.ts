// Telefon uygulamasında (Capacitor) işletim sisteminin paylaşım menüsü. Tarayıcıdaki navigator.share uygulamanın içinde
// Android'de hiç yoktur; resim indirme de çalışmaz. Tarayıcıda bu dosya kullanılmaz (bkz. lib/share.ts).
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share, type ShareOptions } from '@capacitor/share';

/** Paylaşılacak resmin yazıldığı geçici klasör (önbellekte; sistem gerektiğinde kendisi de silebilir). */
const SHARE_DIR = 'paylas';

/** Menüyü açar. Kullanıcı vazgeçerse sessizce döner; menü açılamazsa hata fırlatır. */
async function openMenu(options: ShareOptions): Promise<void> {
  try {
    await Share.share(options);
  } catch (e) {
    if (!(e instanceof Error) || !/cancel/i.test(e.message)) throw e;
  }
}

/** Link, metnin içinde gider: ayrı verilirse iOS menüyü açarken önizleme için siteye bağlanır, yavaş internette bekletir. */
export function nativeShareLink(title: string, text: string, url: string): Promise<void> {
  // title verilmez: iOS'ta belgelenmemiş bir yolla e-posta konusu olarak eklenir, bazı uygulamaları şaşırtabilir.
  return openMenu({ text: `${text} ${url}`.trim(), dialogTitle: title });
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error ?? new Error('resim okunamadı'));
    reader.readAsDataURL(blob);
  });
}

/** Resmi geçici dosyaya yazıp menüyü açar: "Resmi Kaydet", WhatsApp vb. oradan seçilir. */
export async function nativeShareImage(title: string, blob: Blob, fileName: string): Promise<void> {
  // Önceki resim ancak şimdi silinir: menü kapandıktan sonra da seçilen uygulama dosyayı okuyor olabilir.
  await Filesystem.rmdir({ path: SHARE_DIR, directory: Directory.Cache, recursive: true }).catch(() => {});
  const { uri } = await Filesystem.writeFile({
    path: `${SHARE_DIR}/${fileName}`,
    data: await toBase64(blob),
    directory: Directory.Cache,
    recursive: true,
  });
  await openMenu({ title, files: [uri], dialogTitle: title });
}
