import { h } from './dom.js';
import { creerApi } from './api.js';
import { creerRideau, ouvrirPorte } from './porte.js';
import { creerNoyau } from './noyau.js';
import { couperAlertes, entretenirAlertes, suivreAlertes } from './alertes.js';
import { memoire, toutOublier } from './gestes.js';
import { MODULES } from '../modules/index.js';
import { portePerimee, surveillerPorte } from './acces.js';

const $ = (id) => document.getElementById(id), scene = $('scene');
const annoncer = (t) => { $('annonce').textContent = ''; setTimeout(() => { $('annonce').textContent = t; }, 50); };
const souvenir = memoire('noyau');

async function demarrer() {
  const { api: base } = await (await fetch('/config.json')).json(), api = creerApi(base);
  let noyau;
  const sortir = () => { noyau?.arreter(); noyau = undefined; toutOublier(); scene.replaceChildren(); entrer(); }; // rien de personnel ne reste sur un appareil qui n'a plus accès
  const alertes = { cle: async () => (await api('GET', '/alertes')).cle, ranger: (appareil) => api('POST', '/alertes', { appareil }) };
  const deconnecter = async () => { await couperAlertes((endpoint) => api('POST', '/alertes/retrait', { endpoint })).catch(() => {}); try { await api('POST', '/sortie', {}); } catch { /* la porte se ferme quand même ici */ } sortir(); };
  async function entrer(rideau) {
    let moi;
    try { moi = await api('GET', '/moi'); souvenir.ecrire('moi', moi); } catch (e) {
      if (e.statut === 401) { const r = creerRideau(); r.fermer(); await ouvrirPorte(r.seuil, { api, annoncer }); return entrer(r); }
      moi = souvenir.lire('moi'); // sans réseau, on garde la dernière visite
      if (!moi) throw e;
    }
    noyau = creerNoyau({ scene, api, moi, modules: MODULES, alertes, sortir, deconnecter, signaler: (id, quoi) => console.warn(`[coulisses] ${id} : ${quoi}`) });
    await noyau.demarrer();
    entretenirAlertes(alertes).catch(() => {});
    if (rideau) { await rideau.ouvrir(scene); scene.querySelector('h2')?.focus({ preventScroll: true }); }
  }
  // Revenir sur la page après une heure : on relit, sans rien déranger.
  let parti = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) parti = Date.now(); else if (noyau && parti && Date.now() - parti > 60_000) noyau.reprendre().catch(() => {}); });
  suivreAlertes(() => noyau?.reprendre().catch(() => {}));
  surveillerPorte(() => { if (!document.querySelector('.mot')) document.body.append(h('button', { type: 'button', class: 'mot', onclick: () => location.reload() }, 'Votre accès est à confirmer. Touchez pour continuer.')); });
  await entrer();
  garder().catch(() => {});
}
/** La première visite suffit : tout ce que la page vient de charger est gardé, pour s'ouvrir ensuite sans réseau. */
async function garder() {
  await navigator.serviceWorker?.register('/sw.js');
  const copie = await caches.open('coulisses-1');
  const ranger = async () => Promise.allSettled([...new Set(['/', ...performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && !u.pathname.startsWith('/v1/')).map((u) => u.pathname)])].map(async (u) => { if (!(await caches.match(u))) await copie.add(u); }));
  await ranger();
  setTimeout(ranger, 5000);
}
demarrer().catch(async () => {
  const [titre, quoi, bouton] = await portePerimee() ? ['Votre accès est à confirmer.', 'Identifiez-vous à nouveau. Vous reviendrez ici.', 'Continuer'] : ['Le rideau ne s’ouvre pas.', 'Vérifiez votre réseau, puis réessayez.', 'Réessayer'];
  scene.replaceChildren(h('section', { class: 'grandT' }, h('h1', { tabindex: '-1' }, titre), h('p', {}, quoi), h('button', { type: 'button', class: 'plein', onclick: () => location.reload() }, bouton)));
});
