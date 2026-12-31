// Para que la app abra sin señal. Los datos no pasan por acá: están en IndexedDB.
const CACHE = 'pastoreo-n1', FOTOS = 'pastoreo-fotos', MAX_FOTOS = 900;
const LEAFLET = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet';

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll([new Request('./', { cache: 'reload' }), `${LEAFLET}.js`, `${LEAFLET}.css`]))
  .then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== FOTOS && /^past/.test(k)).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

/** Red primero, con límite de espera: siempre se ve la última versión y sin señal abre igual. */
async function pagina(pedido) {
  const guardada = await caches.match('./');
  try {
    const r = await Promise.race([fetch(pedido, { cache: 'no-cache' }), ...(guardada ? [new Promise((_, no) => setTimeout(no, 3500))] : [])]);
    if (r.ok) (await caches.open(CACHE)).put('./', r.clone());
    return r;
  } catch { return guardada ?? Response.error(); }
}

async function guardado(pedido, nombre) {
  const hay = await caches.match(pedido);
  if (hay) return hay;
  const r = await fetch(pedido);
  if (r.ok) {
    const c = await caches.open(nombre);
    await c.put(pedido, r.clone()).catch(() => {});
    if (nombre === FOTOS && Math.random() < 0.05) {
      const ks = await c.keys();
      await Promise.all(ks.slice(0, Math.max(0, ks.length - MAX_FOTOS)).map(k => c.delete(k)));
    }
  }
  return r;
}

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (e.request.mode === 'navigate' && u.href.startsWith(self.registration.scope)) e.respondWith(pagina(e.request));
  else if (/jsdelivr|fonts\.g/.test(u.hostname)) e.respondWith(guardado(e.request, CACHE));
  else if (u.hostname.includes('arcgisonline')) e.respondWith(guardado(e.request, FOTOS));   // lo que ya viste del lote
});
