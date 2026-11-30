// Mode hors ligne : la page s'ouvre même sans réseau, avec les dernières actus reçues.
// Le script d'installation remplace ce numéro à chaque mise à jour.
const VERSION = 'centrale-v1';
const DONNEES = 'centrale-donnees'; // les actus gardées hors ligne survivent aux mises à jour
const COQUILLE = [
  './', 'index.html', 'style.css', 'manifest.json',
  'js/theme-init.js', 'js/app.js', 'js/dom.js', 'js/memoire.js', 'js/temps.js', 'js/ressort.js', 'js/feuille.js',
  'js/actus.js', 'js/importance.js', 'js/calculs.js', 'js/graphiques.js', 'js/pea.js', 'js/paris.js', 'js/bilan.js', 'js/bourse.js', 'js/raccourcis.js', 'js/finances.js',
  'icones/icone-192.png', 'icones/icone-512.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' : on prend les fichiers frais du serveur, jamais un mélange ancien/nouveau
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(COQUILLE.map((u) => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((cles) => Promise.all(cles.filter((k) => k !== VERSION && k !== DONNEES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // Les actus : le réseau d'abord, la dernière version gardée sinon
  if (url.pathname.endsWith('/data/actus.json') || url.pathname.endsWith('/data/marches.json')) {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) { const copie = r.clone(); caches.open(DONNEES).then((c) => c.put(e.request, copie)); }
      return r;
    }).catch(() => caches.open(DONNEES).then((c) => c.match(e.request)).then((r) => r || new Response('{"actus":[]}', {
      status: 503, headers: { 'Content-Type': 'application/json' } }))));
    return;
  }

  // Les images des actus : directement depuis le serveur (le navigateur les garde 7 jours)
  if (url.pathname.includes('/data/img/')) return;

  // La page elle-même : le cache d'abord (instantané), mis à jour en arrière-plan
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((enCache) => {
    const reseau = fetch(e.request).then((r) => {
      if (r.ok && r.type === 'basic') { const copie = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copie)); }
      return r;
    }).catch(() => enCache || Response.error());
    return enCache || reseau;
  }));
});
