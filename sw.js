// Garde l'appli en mémoire sur le téléphone pour qu'elle s'ouvre sans réseau.
// À chaque modification de l'appli, augmenter VERSION (et VERSION_APPLI dans js/app.js).
const VERSION = 'courses-v10';
const FICHIERS = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/store.js', 'js/parse.js', 'js/rayons.js', 'js/util.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  // cache: 'reload' : télécharger les fichiers neufs depuis le site, jamais une ancienne copie du navigateur.
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(cles => Promise.all(cles.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Réponse immédiate depuis le téléphone (marche sans réseau), puis rafraîchissement discret en arrière-plan.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const enCache = await cache.match(e.request, { ignoreSearch: true });
    const reseau = fetch(e.request, { cache: 'no-cache' })
      .then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; })
      .catch(() => null);
    if (enCache) { e.waitUntil(reseau); return enCache; }
    return (await reseau) || (await cache.match('index.html')) || Response.error();
  }));
});
