// Clockwork service worker: makes the Home Screen / Dock app start fast and show its shell when offline.
// Never touches /api — data is always live. Bump VERSION only to drop the caches on every client.
const VERSION = 'v1';
const SHELL = `cw-shell-${VERSION}`;
const ASSETS = `cw-assets-${VERSION}`;
const MAX_ASSETS = 80;
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== SHELL && key !== ASSETS) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') event.respondWith(page(req));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(asset(req));
});

/** index.html: network first (so a deploy shows up at once), the cached copy if the network is down or slow. */
async function page(req) {
  const cache = await caches.open(SHELL);
  const network = fetch(req).then(async (res) => {
    if (res.ok && (res.headers.get('Content-Type') || '').includes('text/html')) await cache.put('/', res.clone());
    return res;
  });
  const cached = await cache.match('/');
  if (!cached) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(cached), NETWORK_TIMEOUT_MS));
  return Promise.race([network.catch(() => cached), timeout]);
}

/** Hashed, immutable build files: cache first. */
async function asset(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(old);
  }
  return res;
}
