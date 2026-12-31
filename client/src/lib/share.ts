// Davet linkini kopyalama ve çizimleri paylaşma: telefon uygulamasında sistem menüsü, tarayıcıda desteklenen en iyi yol.
import { Capacitor } from '@capacitor/core';
import { nativeShareImage } from './nativeShare';

const TITLE = 'Çizbil';

/** Linki panoya kopyalar; kopyalanamazsa hata fırlatır (ekranda söylenir). */
export async function copyLink(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    // Pano erişimi yok ya da reddedildi (bazı telefonlarda uygulamanın içinde): eski yöntem.
    const field = Object.assign(document.createElement('textarea'), { value: url, readOnly: true });
    field.style.cssText = 'position:fixed;top:0;opacity:0';
    document.body.append(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    if (!ok) throw new Error('link kopyalanamadı');
  }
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
