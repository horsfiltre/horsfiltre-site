// L'administration ne garde aucune copie : ce fichier ne sert qu'aux alertes.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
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
