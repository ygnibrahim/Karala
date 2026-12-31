// Bağlantıyı ayakta tutan önlemler.
import { socket } from './socket';

const serverUrl = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? '';

/** Ücretsiz sunucu uzun süre HTTP isteği almazsa uyuyabilir: oyun sırasında ara ara haber ver. */
const KEEP_ALIVE_MS = 4 * 60_000;

/**
 * Telefon ekranı açılınca / sekmeye dönülünce bağlantı kopmuşsa beklemeden yeniden bağlan.
 * (Socket.IO kendisi de dener ama artan bekleme süresiyle; kullanıcı döndüğünde gecikme olmasın.)
 */
export function reconnectOnReturn(): () => void {
  const onVisible = () => {
    if (document.visibilityState === 'visible' && !socket.connected) socket.connect();
  };
  const onOnline = () => {
    if (!socket.connected) socket.connect();
  };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
  };
}

/** Kopma bu süreden kısaysa oyuncuya söylenmez: açılışta ve uygulamaya dönünce bağlantı genelde hemen kurulur. */
export const OFFLINE_NOTICE_MS = 8_000;

interface ConnectionEvents {
  connected: boolean;
  on(event: 'connect' | 'disconnect', listener: () => void): unknown;
  off(event: 'connect' | 'disconnect', listener: () => void): unknown;
}

/**
 * Bağlantı uzun süre gelmezse bildirir. Uygulama arka plandayken süre işlemez ve dönünce baştan başlar;
 * yoksa her dönüşte uyarı bir an görünürdü.
 */
export function watchOffline(connection: ConnectionEvents, onChange: (offline: boolean) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const update = () => {
    clearTimeout(timer);
    onChange(false);
    if (!connection.connected && document.visibilityState === 'visible')
      timer = setTimeout(() => onChange(true), OFFLINE_NOTICE_MS);
  };
  connection.on('connect', update);
  connection.on('disconnect', update);
  document.addEventListener('visibilitychange', update);
  update();
  return () => {
    clearTimeout(timer);
    connection.off('connect', update);
    connection.off('disconnect', update);
    document.removeEventListener('visibilitychange', update);
  };
}

/** Odadayken sunucuya düzenli küçük istek atar. Dönen fonksiyon durdurur. */
export function keepServerAwake(): () => void {
  const ping = () => {
    fetch(`${serverUrl}/health`, { cache: 'no-store' }).catch(() => {
      /* bağlantı yoksa bir sonrakinde denenir */
    });
  };
  const id = setInterval(ping, KEEP_ALIVE_MS);
  return () => clearInterval(id);
}
