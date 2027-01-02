import { h } from './dom.js';
import { creerApi } from './api.js';
import { creerRideau, ouvrirPorte } from './porte.js';
import { creerNoyau } from './noyau.js';
import { couperAlertes, entretenirAlertes, suivreAlertes } from './alertes.js';
import { memoire } from './gestes.js';
import { MODULES } from '../modules/index.js';
import { portePerimee, surveillerPorte } from './acces.js';
import { creerAttente, poster, purger } from './attente.js';
import { compteDe, fermerSession, libererCopies, noterSortie, ouvrirSession, sessionDe, sortieDue } from './session.js';

const $ = (id) => document.getElementById(id), scene = $('scene');
const annoncer = (t) => { $('annonce').textContent = ''; setTimeout(() => { $('annonce').textContent = t; }, 50); };
const souvenir = memoire('noyau');

async function demarrer() {
  const { api: base } = await (await fetch('/config.json')).json(), api = creerApi(base);
  let noyau, compte, rideau, occupe = false, depart = null, mot, entreAilleurs = () => {};
  // Les onglets d'un même navigateur partagent la session : quand l'un sort ou entre, les autres suivent.
  const onglets = 'BroadcastChannel' in window ? new BroadcastChannel('coulisses') : null, crier = (quoi) => onglets?.postMessage(quoi);
  const file = (c) => creerAttente(`${c}:messages`, { liberer: libererCopies });
  const envoyerAttente = async () => { const c = compte; if (noyau && sessionDe(c)) await poster(file(c), (corps) => { if (c !== compte || !sessionDe(c)) throw new Error('autre_compte'); return api('POST', '/m/messages', corps); }); };

  /** La seule sortie. Sept refus en même temps, un autre onglet, un bouton : on ne ferme qu'une fois, et tout s'arrête avant que la porte se montre. */
  function sortir({ voulue = false, ailleurs = false } = {}) {
    if (!noyau) return;
    const n = noyau, f = file(compte); noyau = undefined;
    const ou = n.arreter(); f.couper(); if (voulue) f.vider();
    fermerSession(voulue); if (!ailleurs) crier(voulue ? 'sortie' : 'fin');
    depart = voulue ? null : { compte, ou }; mot = voulue ? undefined : 'Votre session est finie. Reconnectez-vous.'; compte = undefined;
    scene.replaceChildren(); entrer().catch(echouer);
  }
  let partant = false;
  async function deconnecter() {
    if (partant) return; partant = true;
    try {
      await Promise.race([envoyerAttente().catch(() => {}), new Promise((ok) => { setTimeout(ok, 3000); })]); // ce qui peut encore partir part
      await couperAlertes((endpoint) => api('POST', '/alertes/retrait', { endpoint })).catch(() => {});
      noterSortie(true); try { await api('POST', '/sortie', {}); noterSortie(false); } catch { /* la porte se ferme quand même ici, et le serveur l'apprendra avant qu'elle se rouvre */ }
    } finally { partant = false; }
    sortir({ voulue: true });
  }
  const alertes = { cle: async () => (await api('GET', '/alertes')).cle, ranger: (appareil) => api('POST', '/alertes', { appareil }) };

  async function quiEstLa() {
    if (sortieDue()) { await api('POST', '/sortie', {}); noterSortie(false); }
    try { const moi = await api('GET', '/moi'); ouvrirSession(compteDe(moi)); souvenir.ecrire('moi', moi); return moi; } catch (e) {
      if (e.statut === 401) return null;
      const moi = souvenir.lire('moi'); // sans réseau, on garde la dernière visite
      if (!moi) throw e;
      return moi;
    }
  }
  /** Un seul chemin pour entrer, même si la session finit pendant qu'on entre : on recommence, avec le même rideau. */
  async function entrer() {
    if (occupe) return; occupe = true;
    try {
      for (let tours = 0; ;) {
        const moi = await quiEstLa();
        if (!moi) {
          fermerSession(false); crier('fin');
          if (!rideau) { rideau = creerRideau(); rideau.fermer(); }
          await Promise.race([ouvrirPorte(rideau.seuil, { api, annoncer, mot }), new Promise((ok) => { entreAilleurs = ok; })]); continue;
        }
        if (++tours > 2) throw new Error('session_instable');
        compte = compteDe(moi); const c = compte;
        const n = noyau = creerNoyau({ scene, api, moi, modules: MODULES, alertes, sortir, deconnecter, encoreMoi: () => sessionDe(c), attente: (module) => creerAttente(`${c}:${module}`, { liberer: libererCopies }), signaler: (id, quoi) => console.warn(`[coulisses] ${id} : ${quoi}`) });
        await n.demarrer();
        if (noyau !== n) continue;
        if (depart?.compte === c) n.rouvrir(depart.ou); // la même personne revient où elle était ; une autre, non
        depart = null; mot = undefined; break;
      }
    } catch (e) { rideau?.enlever(); rideau = undefined; throw e; } finally { occupe = false; }
    crier('entree'); purger(compte); envoyerAttente().catch(() => {});
    entretenirAlertes(alertes).catch(() => {});
    const r = rideau; rideau = undefined;
    if (r) { await r.ouvrir(scene); if (!document.documentElement.classList.contains('ouvert')) scene.querySelector('h2')?.focus({ preventScroll: true }); }
  }
  onglets?.addEventListener('message', ({ data }) => { if (data === 'entree') entreAilleurs(); else sortir({ voulue: data === 'sortie', ailleurs: true }); });
  addEventListener('online', () => envoyerAttente().catch(() => {}));
  // Revenir sur la page : on relit, sans rien déranger.
  let parti = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) { parti = Date.now(); return; } noyau?.revenir(parti ? Date.now() - parti : 0).catch(() => {}); envoyerAttente().catch(() => {}); });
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
async function echouer() {
  const [titre, quoi, bouton] = await portePerimee() ? ['Votre accès est à confirmer.', 'Identifiez-vous à nouveau. Vous reviendrez ici.', 'Continuer'] : ['Le rideau ne s’ouvre pas.', 'Vérifiez votre réseau, puis réessayez.', 'Réessayer'];
  scene.replaceChildren(h('section', { class: 'grandT' }, h('h1', { tabindex: '-1' }, titre), h('p', {}, quoi), h('button', { type: 'button', class: 'plein', onclick: () => location.reload() }, bouton)));
}
demarrer().catch(echouer);
