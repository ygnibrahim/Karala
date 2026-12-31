import type { ClientToServer, ServerToClient } from '@shared';
import { io, type Socket } from 'socket.io-client';

// Geliştirmede Vite, /socket.io isteklerini sunucuya yönlendirir; bu yüzden aynı adrese bağlanmak yeterli.
const serverUrl = import.meta.env.VITE_SERVER_URL as string | undefined;

// tryAllTransports: bazı ağlar (okul, iş yeri) WebSocket'i engeller; o zaman düz HTTP ile bağlanılır.
const options = { transports: ['websocket', 'polling'], tryAllTransports: true };

export const socket: Socket<ServerToClient, ClientToServer> = serverUrl ? io(serverUrl, options) : io(options);
