// Sans réseau, Les Coulisses s'ouvrent quand même. Avec le réseau, c'est toujours la dernière version qui gagne :
// la copie ne sert qu'en secours, une mise en ligne n'est donc jamais retenue par un vieux téléphone.
const COPIE = 'coulisses-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const n of await caches.keys()) if (n !== COPIE) await caches.delete(n); await self.clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/v1/')) return; // les données passent par les modules, jamais par ici
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      if (r.ok) { const copie = r.clone(); e.waitUntil(caches.open(COPIE).then((c) => c.put(e.request, copie))); }
      return r;
    } catch (erreur) {
      const garde = await caches.match(e.request) ?? (e.request.mode === 'navigate' ? await caches.match('/') : undefined);
      if (garde) return garde;
      throw erreur;
    }
  })());
});
