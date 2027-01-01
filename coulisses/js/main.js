import { h } from './dom.js';
import { creerApi } from './api.js';
import { ouvrirPorte } from './porte.js';
import { creerNoyau } from './noyau.js';
import { memoire, toutOublier } from './gestes.js';
import { MODULES } from '../modules/index.js';

const $ = (id) => document.getElementById(id), scene = $('scene'), barre = $('barre');
const annoncer = (t) => { $('annonce').textContent = ''; setTimeout(() => { $('annonce').textContent = t; }, 50); };
const nuit = (oui) => { document.body.classList.toggle('nuit', oui); document.querySelector('meta[name="theme-color"]').content = oui ? '#0b0c11' : '#F3F2F6'; };
const souvenir = memoire('noyau');

async function demarrer() {
  const { api: base } = await (await fetch('/config.json')).json(), api = creerApi(base);
  let noyau;
  const sortir = () => { noyau?.arreter(); noyau = undefined; toutOublier(); nuit(true); entrer(); }; // rien de personnel ne reste sur un appareil qui n'a plus accès
  const deconnecter = async () => { try { await api('POST', '/sortie', {}); } catch { /* la porte se ferme quand même ici */ } sortir(); };
  async function entrer(accueil) {
    let moi;
    try { moi = await api('GET', '/moi'); souvenir.ecrire('moi', moi); } catch (e) {
      if (e.statut === 401) { await ouvrirPorte(scene, { api, annoncer }).then(() => entrer(true)); return; }
      moi = souvenir.lire('moi'); // sans réseau, on garde la dernière visite
      if (!moi) throw e;
    }
    nuit(false);
    if (accueil) history.replaceState(null, '', '/');
    noyau = creerNoyau({ scene, barre, nuit, api, moi, modules: MODULES, annoncer, sortir, deconnecter, signaler: (id, quoi) => console.warn(`[coulisses] ${id} : ${quoi}`) });
    await noyau.demarrer();
  }
  await entrer();
  garder().catch(() => {});
}
/** La première visite suffit : tout ce que la page vient de charger est gardé, pour s'ouvrir ensuite sans réseau. */
async function garder() {
  await navigator.serviceWorker?.register('/sw.js');
  const copie = await caches.open('coulisses-1');
  const ranger = async () => Promise.allSettled([...new Set(['/', ...performance.getEntriesByType('resource').map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && !u.pathname.startsWith('/v1/')).map((u) => u.pathname)])].map(async (u) => { if (!(await caches.match(u))) await copie.add(u); }));
  await ranger();
  addEventListener('hashchange', () => setTimeout(ranger, 4000));
  setTimeout(ranger, 5000); // le badge arrive après la page
}
demarrer().catch(() => {
  scene.replaceChildren(h('section', { class: 'repos' }, h('h1', { tabindex: '-1' }, 'La porte ne s’ouvre pas.'), h('p', { class: 'sous' }, 'Vérifiez votre réseau, puis réessayez.'), h('button', { type: 'button', class: 'principal', onclick: () => location.reload() }, 'Réessayer')));
});
