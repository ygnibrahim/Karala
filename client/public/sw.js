// Çizbil service worker
// - Sayfa (HTML) her zaman önce ağdan alınır: yeni sürüm yayınlanınca herkes hemen alır.
// - Derlenmiş dosyalar (/assets/*, adları içerik özetli) ve ikonlar önbellekten hızlı açılır.
// - İnternet yoksa bilgilendirme sayfası gösterilir.
// - Oyun bağlantısına (/socket.io) ve diğer adreslere dokunulmaz.

const CACHE = 'cizbil-v2'; // ad değişti: eski önbellekteki manifest ve çevrimdışı sayfa yenilensin
const PRECACHE = ['/offline.html', '/icons/icon-192.png', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/socket.io') || url.pathname === '/health') return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
