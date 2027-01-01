// Les alertes sur cet appareil. Le même fichier sert au candidat et à l'équipe (un test le vérifie).
// Sur iPhone, elles n'existent que pour une page posée sur l'écran d'accueil : on le dit, au lieu d'un bouton qui ne fait rien.
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const posee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/** `installer`, `demander`, `refuse`, `oui`, ou `absent` : rien à proposer ici. */
export function etatAlertes() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return iphone() && !posee() ? 'installer' : 'absent';
  return { granted: 'oui', denied: 'refuse' }[Notification.permission] ?? 'demander';
}
const octets = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const pareil = (a, b) => { const x = new Uint8Array(a ?? []); return x.length === b.length && x.every((v, i) => v === b[i]); };
async function inscrire({ cle, ranger }) {
  await navigator.serviceWorker.register('/sw.js');
  const r = await navigator.serviceWorker.ready, k = octets(await cle());
  let a = await r.pushManager.getSubscription();
  if (a && !pareil(a.options?.applicationServerKey, k)) { await a.unsubscribe(); a = null; } // une ancienne clé : on recommence
  a ??= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: k });
  return ranger(a.toJSON());
}
/** À appeler depuis un toucher : le téléphone pose sa question tout de suite, avant tout réseau. */
export async function activerAlertes(serveur) {
  if (await Notification.requestPermission() !== 'granted') return 'refuse';
  await inscrire(serveur);
  return 'oui';
}
/** À chaque ouverture : si c'est permis, on s'assure que l'appareil est toujours connu. Sans bruit. */
export async function entretenirAlertes(serveur) { if (etatAlertes() === 'oui') await inscrire(serveur); }
export async function couperAlertes(retirer) {
  const a = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
  if (!a) return;
  await retirer(a.endpoint).catch(() => {}); await a.unsubscribe();
}
/** Une alerte touchée quand la page est déjà ouverte. */
export const suivreAlertes = (aller) => navigator.serviceWorker?.addEventListener('message', (e) => { if (typeof e.data?.aller === 'string' && e.data.aller.startsWith('/')) aller(e.data.aller); });
export const ETAPES_IPHONE = (nom) => [['Touchez Partager', 'Le carré avec une flèche, dans Safari. Parfois derrière les trois points.'], ['Choisissez « Sur l’écran d’accueil »', 'Puis « Ajouter ».'], [`Ouvrez ${nom} depuis son icône`, 'Entrez une dernière fois, puis acceptez les alertes.']];
