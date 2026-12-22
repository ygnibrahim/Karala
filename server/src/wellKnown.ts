// Davet linkinin (https://cizbil.com/?oda=KOD) telefonda uygulamayı açması için Apple ve Google'ın okuduğu dosyalar.
// Team ID ve imza parmak izi gizli değildir ama hesaba özeldir: Render panelinden girilir (bkz. README).
// Değer yoksa ya da biçimi yanlışsa dosya 404 döner: yarım bir dosya yayınlanırsa Apple/Google onu saklar ve
// doğrusu girildikten sonra da bir süre yanlışı kullanır.

/** client/android/app/build.gradle (applicationId) ve iOS projesindeki bundle kimliği. */
export const APP_ID = 'com.cizbil.app';

/** Apple Team ID: 10 büyük harf/rakam (ör. A1B2C3D4E5). */
export function parseTeamId(value: string | undefined): string | null {
  const id = value?.trim();
  if (!id) return null;
  if (/^[A-Z0-9]{10}$/.test(id)) return id;
  console.error('APPLE_TEAM_ID geçersiz: 10 büyük harf/rakam olmalı. iOS davet linkleri kapalı.');
  return null;
}

/** Virgülle ayrılmış SHA-256 parmak izleri (AA:BB:… 32 çift): Play imza anahtarı ve istenirse yükleme anahtarı. */
export function parseFingerprints(value: string | undefined): string[] {
  const list = (value ?? '')
    .split(',')
    .map((f) => f.trim().toUpperCase())
    .filter(Boolean);
  if (list.every((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f))) return list;
  console.error('ANDROID_CERT_SHA256 geçersiz: AA:BB:… biçiminde 32 çift olmalı. Android davet linkleri kapalı.');
  return [];
}

export interface AppLinks {
  teamId: string | null;
  fingerprints: readonly string[];
}

/** Render panelinden girilen değerler: APPLE_TEAM_ID ve ANDROID_CERT_SHA256. */
export const appLinksFromEnv = (): AppLinks => ({
  teamId: parseTeamId(process.env.APPLE_TEAM_ID),
  fingerprints: parseFingerprints(process.env.ANDROID_CERT_SHA256),
});

/** Sadece davet linki uygulamada açılır; gizlilik, koşullar, rapor gibi sayfalar tarayıcıda kalır. */
export function appleAppSiteAssociation(teamId: string) {
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${APP_ID}`],
          components: [{ '/': '/', '?': { oda: '?????' }, comment: 'Davet linki: /?oda=KODU' }],
        },
      ],
    },
  };
}

export function assetLinks(fingerprints: readonly string[]) {
  return [
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: fingerprints },
    },
  ];
}
