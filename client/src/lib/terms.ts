// Kullanım koşullarının onayı: cihazda, onaylanan sürümle birlikte saklanır. Sürüm değişince yeniden sorulur.

/** Koşullar değişince artır; client/public/kosullar.html ve terms.html'deki data-terms-version ile aynı olmalı. */
export const TERMS_VERSION = '2026-12-21';

const KEY = 'karala.terms';

/** Depolama kapalıysa (gizli sekme) onay sadece bu açılışta geçerlidir. */
let acceptedNow = false;

export function termsAccepted(): boolean {
  if (acceptedNow) return true;
  try {
    return localStorage.getItem(KEY) === TERMS_VERSION;
  } catch {
    return false;
  }
}

export function acceptTerms(): void {
  acceptedNow = true;
  try {
    localStorage.setItem(KEY, TERMS_VERSION);
  } catch {
    /* depolama kapalı: bir sonraki açılışta yeniden sorulur */
  }
}
