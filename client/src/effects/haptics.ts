// Titreşim: telefon uygulamasında işletim sisteminin dokunsal geri bildirimi (iPhone'da navigator.vibrate yoktur),
// tarayıcıda destekleniyorsa navigator.vibrate. Ses kapalıyken titreşim de kapalıdır.
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isMuted } from './sound';

/** close: çok yakın tahmin · step: yeni adım · turn: sıra sende · correct: bildin · win: oyun bitti */
export type HapticName = 'close' | 'step' | 'turn' | 'correct' | 'win';

const WEB: Record<HapticName, number | number[]> = {
  close: 30,
  step: 40,
  turn: [60, 40, 60],
  correct: 90,
  win: [100, 50, 100, 50, 220],
};

const NATIVE: Record<HapticName, () => Promise<void>> = {
  close: () => Haptics.impact({ style: ImpactStyle.Light }),
  step: () => Haptics.impact({ style: ImpactStyle.Medium }),
  turn: () => Haptics.notification({ type: NotificationType.Warning }),
  correct: () => Haptics.notification({ type: NotificationType.Success }),
  win: () => Haptics.vibrate({ duration: 400 }),
};

export function haptic(name: HapticName): void {
  if (isMuted()) return;
  try {
    if (Capacitor.isNativePlatform()) NATIVE[name]().catch(() => {});
    else navigator.vibrate?.(WEB[name]);
  } catch {
    /* desteklenmiyorsa titreşimsiz devam */
  }
}
