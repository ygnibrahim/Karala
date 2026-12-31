// Bağlantı uyarısı: kısa kopmalarda ve uygulamaya dönünce görünmez, bağlantı gerçekten yoksa görünür.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('./socket', () => ({ socket: {} }));

import { OFFLINE_NOTICE_MS, watchOffline } from './connection';

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
const listeners = new Map<string, () => void>();
const connection = {
  connected: false,
  on: (event: string, fn: () => void) => listeners.set(event, fn),
  off: (event: string) => listeners.delete(event),
};
let offline = false;
let stop = () => {};

const setConnected = (value: boolean) => {
  connection.connected = value;
  listeners.get(value ? 'connect' : 'disconnect')?.();
};
const setVisible = (value: boolean) => {
  page.visibilityState = value ? 'visible' : 'hidden';
  page.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', page);
  connection.connected = false;
  page.visibilityState = 'visible';
  offline = false;
  stop = watchOffline(connection, (value) => {
    offline = value;
  });
});
afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('açılışta bağlantı kurulana kadar uyarı görünmez', () => {
  vi.advanceTimersByTime(OFFLINE_NOTICE_MS - 1);
  expect(offline).toBe(false);
  setConnected(true);
  vi.advanceTimersByTime(OFFLINE_NOTICE_MS * 2);
  expect(offline).toBe(false);
});

it('bağlantı uzun süre gelmezse uyarı çıkar, gelince kaybolur', () => {
  vi.advanceTimersByTime(OFFLINE_NOTICE_MS);
  expect(offline).toBe(true);
  setConnected(true);
  expect(offline).toBe(false);
});

it('başka uygulamadan dönünce uyarı hemen görünmez, süre baştan başlar', () => {
  setVisible(false);
  setConnected(false);
  vi.advanceTimersByTime(10 * 60_000);
  expect(offline).toBe(false);
  setVisible(true);
  vi.advanceTimersByTime(OFFLINE_NOTICE_MS - 1);
  expect(offline).toBe(false);
  vi.advanceTimersByTime(1);
  expect(offline).toBe(true);
});
