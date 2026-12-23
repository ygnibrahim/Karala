import type { IncomingHttpHeaders } from 'node:http';
import { IS_HOSTED } from '../config';
import type { GameSocket } from '../game/Room';

const firstValue = (value: string | string[] | undefined): string | undefined =>
  (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim() || undefined;

/**
 * İsteğin gerçek IP adresi; IP başına sınırlar buna göre sayılır.
 *
 * Render'da bütün trafik Cloudflare'den geçer. CF-Connecting-IP'yi Cloudflare yazar, istemci kendisi gönderirse istek
 * reddedilir. X-Forwarded-For'un ilk değeri ise istemcinin yazdığı olabilir (Render üstüne ekler, silmez): ona
 * güvenilirse her istekte başka bir adres yazan biri sınırları aşar. Sadece Cloudflare başlığı hiç yoksa kullanılır.
 * Vekil sunucu arkasında değilsek iki başlık da sahte olabileceği için yok sayılır.
 */
export function requestIp(headers: IncomingHttpHeaders, address: string | undefined, hosted = IS_HOSTED): string {
  const forwarded = hosted ? (firstValue(headers['cf-connecting-ip']) ?? firstValue(headers['x-forwarded-for'])) : undefined;
  return forwarded ?? address ?? 'unknown';
}

/** Socket bağlantısının gerçek IP adresi. */
export function clientIp(socket: GameSocket): string {
  return requestIp(socket.handshake.headers, socket.handshake.address);
}
