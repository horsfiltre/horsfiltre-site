// Sans réseau, Les Coulisses s'ouvrent quand même. Avec le réseau, c'est toujours la dernière version qui gagne :
// la copie ne sert qu'en secours, une mise en ligne n'est donc jamais retenue par un vieux téléphone.
const COPIE = 'coulisses-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const n of await caches.keys()) if (n !== COPIE) await caches.delete(n); await self.clients.claim(); })()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/v1/') || u.pathname.startsWith('/cdn-cgi/')) return; // ni les données, ni la porte de Cloudflare Access
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request);
      if (r.ok && !r.redirected) { const copie = r.clone(); e.waitUntil(caches.open(COPIE).then((c) => c.put(e.request, copie))); }
      return r;
    } catch (erreur) {
      const garde = await caches.match(e.request) ?? (e.request.mode === 'navigate' ? await caches.match('/') : undefined);
      if (garde) return garde;
      throw erreur;
    }
  })());
});
// Une alerte arrive, même page fermée. Le message est déjà déchiffré par le téléphone.
self.addEventListener('push', (e) => {
  let m; try { m = e.data.json(); } catch { m = {}; }
  e.waitUntil(self.registration.showNotification(m.titre || 'Hors Filtre', { body: m.texte || 'Quelque chose vous attend.', tag: m.marque || 'hors-filtre', lang: 'fr', icon: '/icone-512.png', data: { url: typeof m.url === 'string' && m.url.startsWith('/') && !m.url.startsWith('//') ? m.url : '/' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url ?? '/';
  e.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (page) { page.postMessage({ aller: url }); return page.focus(); }
    return self.clients.openWindow(url);
  })());
});
