// Titreşim: uygulamada sistemin dokunsal geri bildirimi, tarayıcıda navigator.vibrate; ses kapalıyken hiçbiri.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// sound.ts yüklenirken window'a dinleyici ekler; Node'da window yok.
vi.hoisted(() => vi.stubGlobal('window', { addEventListener: () => {} }));
const native = vi.hoisted(() => ({ value: true }));
const haptics = vi.hoisted(() => ({ impact: vi.fn(), notification: vi.fn(), vibrate: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native.value } }));
vi.mock('@capacitor/haptics', () => ({
  Haptics: haptics,
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM' },
  NotificationType: { Success: 'SUCCESS', Warning: 'WARNING' },
}));

import { type HapticName, haptic } from './haptics';
import { setMuted } from './sound';

const ALL: HapticName[] = ['close', 'step', 'turn', 'correct', 'win'];
const webVibrate = vi.fn();
const nativeCalls = () => Object.values(haptics).reduce((n, f) => n + f.mock.calls.length, 0);

beforeEach(() => {
  vi.resetAllMocks();
  for (const f of Object.values(haptics)) f.mockResolvedValue(undefined);
  native.value = true;
  setMuted(false);
  vi.stubGlobal('navigator', { vibrate: webVibrate });
});
afterEach(() => vi.unstubAllGlobals());

it('uygulamada her olay sistemin titreşimini kullanır', () => {
  for (const name of ALL) haptic(name);
  expect(nativeCalls()).toBe(ALL.length);
  expect(webVibrate).not.toHaveBeenCalled();
});

it('tarayıcıda navigator.vibrate kullanılır', () => {
  native.value = false;
  for (const name of ALL) haptic(name);
  expect(webVibrate).toHaveBeenCalledTimes(ALL.length);
  expect(nativeCalls()).toBe(0);
});

it('ses kapalıyken titreşim yok', () => {
  setMuted(true);
  for (const name of ALL) haptic(name);
  native.value = false;
  for (const name of ALL) haptic(name);
  expect(nativeCalls() + webVibrate.mock.calls.length).toBe(0);
});

it('titreşimi desteklemeyen cihazda hata çıkmaz', async () => {
  haptics.impact.mockRejectedValue(new Error('desteklenmiyor'));
  haptic('close');
  await Promise.resolve();
  native.value = false;
  vi.stubGlobal('navigator', {});
  expect(() => haptic('win')).not.toThrow();
});
