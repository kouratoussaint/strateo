/* Service worker de Stratéo (ADR-0030) — généré au build par pwa/plugin.ts, ne pas modifier à la main.
 * Rôle unique : rendre l'application chargeable sans réseau. Seuls les fichiers de l'application sont mis en cache ;
 * aucune donnée de l'API n'y passe (les données sont gérées par l'application elle-même). */
const VERSION = '__VERSION__';
/** Préchargés à l'installation : de quoi ouvrir et utiliser l'application sans réseau. */
const PRECACHE = __PRECACHE__;
/** Lourds ou facultatifs (rapport PDF, alphabets non latins) : mis en cache à leur première utilisation. */
const ON_DEMAND = __ON_DEMAND__;
const CACHE = `strateo-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('strateo-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Autres origines (API Supabase, etc.) : jamais interceptées.
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    // Page : réseau d'abord (version à jour), sinon l'application en cache.
    event.respondWith(fetch(request).catch(() => caches.match('/', { cacheName: CACHE })));
    return;
  }
  if (PRECACHE.includes(url.pathname)) {
    // Fichier de l'application (nom versionné) : cache d'abord.
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((hit) => hit || fetch(request)));
    return;
  }
  if (ON_DEMAND.includes(url.pathname)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(url.pathname);
        if (hit) return hit;
        const response = await fetch(request);
        // Réponse complète seulement (pas de réponse partielle ni d'erreur en cache).
        if (response.status === 200) await cache.put(url.pathname, response.clone());
        return response;
      }),
    );
  }
});
