// Uygulama bir davet linkiyle (https://cizbil.com/?oda=KOD) açılınca oda kodunu bildirir. Tarayıcıda bir şey yapmaz:
// orada kod zaten sayfa adresindedir (bkz. session.roomFromUrl).
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LIMITS } from '@shared';
import { useEffect, useRef } from 'react';

const LINK_HOSTS = ['cizbil.com', 'www.cizbil.com'];
const LAUNCH_KEY = 'karala.launchUrl';

/** Davet linkindeki oda kodu; başka bir adresse ya da kod biçimi yanlışsa null. */
export function roomFromLink(link: string): string | null {
  try {
    const url = new URL(link);
    if (url.protocol !== 'https:' || !LINK_HOSTS.includes(url.hostname) || url.pathname !== '/') return null;
    const code = url.searchParams.get('oda')?.toUpperCase() ?? '';
    return new RegExp(`^[A-Z]{${LIMITS.roomCodeLength}}$`).test(code) ? code : null;
  } catch {
    return null;
  }
}

/**
 * Uygulamayı açan link, sayfa yenilense de (ör. "bilgilerimi sil") aynı kalır; ikinci kez işlenip oyuncuyu
 * çıktığı odaya geri sokmasın.
 */
function firstTime(url: string): boolean {
  try {
    if (sessionStorage.getItem(LAUNCH_KEY) === url) return false;
    sessionStorage.setItem(LAUNCH_KEY, url);
  } catch {
    /* depolama kapalı: linki yine de aç */
  }
  return true;
}

export function useInviteLinks(onInvite: (code: string) => void): void {
  const latest = useRef(onInvite);
  latest.current = onInvite;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const open = (url: string) => {
      const code = roomFromLink(url);
      if (code) latest.current(code);
    };
    // Uygulama açıkken gelen link (iOS'ta kapalıyken gelen de) olayla, Android'i kapalıyken açan link sorguyla gelir.
    const handle = App.addListener('appUrlOpen', ({ url }) => open(url));
    void App.getLaunchUrl().then((launch) => {
      if (launch && firstTime(launch.url)) open(launch.url);
    });
    return () => {
      void handle.then((h) => h.remove());
    };
  }, []);
}
