// Davet linkini ve çizimleri paylaşma: telefon uygulamasında sistem menüsü, tarayıcıda desteklenen en iyi yol.
import { Capacitor } from '@capacitor/core';
import { nativeShareImage, nativeShareLink } from './nativeShare';

const TITLE = 'Çizbil';

/** Linki paylaşır; paylaşım menüsü yoksa panoya kopyalar ('copied': ekranda "kopyalandı" gösterilir). */
export async function shareLink(text: string, url: string): Promise<'shared' | 'copied'> {
  if (Capacitor.isNativePlatform()) {
    try {
      await nativeShareLink(TITLE, text, url);
      return 'shared';
    } catch {
      /* menü açılamadı: aşağıda panoya kopyalanır */
    }
  } else if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    await navigator.share({ title: TITLE, text, url });
    return 'shared';
  }
  await navigator.clipboard.writeText(url);
  return 'copied';
}

/** Telefonda paylaşım menüsünü açar (WhatsApp vb.); desteklenmiyorsa dosyayı indirir. */
export async function shareOrDownload(blob: Blob, fileName: string): Promise<void> {
  if (Capacitor.isNativePlatform()) return nativeShareImage(TITLE, blob, fileName);

  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: TITLE });
      return;
    } catch (e) {
      // Kullanıcı vazgeçtiyse indirme de yapma.
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
