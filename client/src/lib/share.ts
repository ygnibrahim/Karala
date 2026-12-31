// Davet linkini ve çizimleri paylaşma: telefon uygulamasında sistem menüsü, tarayıcıda desteklenen en iyi yol.
import { Capacitor } from '@capacitor/core';
import { nativeShareImage, nativeShareLink } from './nativeShare';

const TITLE = 'Çizbil';

/** Linki paylaşır; menü yoksa ya da açılamazsa panoya kopyalar ('copied'). O da olmazsa hata fırlatır. */
export async function shareLink(text: string, url: string): Promise<'shared' | 'copied'> {
  if (Capacitor.isNativePlatform()) {
    try {
      await nativeShareLink(TITLE, text, url);
      return 'shared';
    } catch {
      /* menü açılamadı: aşağıda panoya kopyalanır */
    }
  } else if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ title: TITLE, text, url });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'shared'; // kullanıcı vazgeçti
    }
  }
  await copyLink(url);
  return 'copied';
}

/**
 * WhatsApp'ı mesaj hazır yazılmış olarak açan adres (kişiyi kullanıcı WhatsApp'ta seçer). iPhone'da paylaşım menüsünden
 * WhatsApp seçilince pencere yüklenirken takılabiliyor; bu yol o pencereyi hiç kullanmaz.
 */
export const whatsappUrl = (text: string, url: string): string =>
  `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`.trim())}`;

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
