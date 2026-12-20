import type { IncomingHttpHeaders } from 'node:http';
import { IS_HOSTED } from '../config';
import type { GameSocket } from '../game/Room';

/**
 * İsteğin gerçek IP adresi. Render gibi bir vekil sunucunun arkasındaysak istemci adresi
 * X-Forwarded-For'un ilk değeridir; değilsek bu başlık sahte olabileceği için yok sayılır.
 */
export function requestIp(headers: IncomingHttpHeaders, address: string | undefined): string {
  if (IS_HOSTED) {
    const forwarded = headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
    if (first) return first;
  }
  return address ?? 'unknown';
}

/** Socket bağlantısının gerçek IP adresi. */
export function clientIp(socket: GameSocket): string {
  return requestIp(socket.handshake.headers, socket.handshake.address);
}
