// Le noyau : la scène. Chaque module apporte sa rangée et ses grandes affiches ; le noyau les range, et les garde séparés.
// Un module qui échoue perd sa rangée, rien de plus.
import { h } from './dom.js';
import { drap, ENCRE } from './etoffe.js';
import { calme, memoire, vibrer } from './gestes.js';
import { choisir } from './registre.js';
import { ETAPES_IPHONE, activerAlertes, etatAlertes } from './alertes.js';

const DELAI_MS = 15_000, AFFICHES = 5;
const delai = (p, ms) => { let t; return Promise.race([p, new Promise((_, non) => { t = setTimeout(() => non(new Error('trop_long')), ms); })]).finally(() => clearTimeout(t)); };

export function creerNoyau({ scene, api, moi, modules, sortir, alertes, deconnecter = sortir, signaler = () => {} }) {
  const tous = choisir(modules, moi.modules, (id) => signaler(id, 'contrat')), vues = new Map(), donnees = new Map(), echecs = new Set(), gardes = new Map(tous.map((m) => [m.id, memoire(`lu:${m.id}`)]));
  const toujours = tous.find((m) => m.place === 'toujours'), coin = tous.find((m) => m.place === 'coin');
  const pile = [];
  let vivant = true, enAttente = false;

  // ------------------------------------------------------------------------------------------ les écrans : ce qu'on touche grandit

  const dessous = () => pile.at(-1)?.el ?? scene;
  function passer(faire, avant, apres) {
    if (!document.startViewTransition || calme()) { faire(); return; }
    const a = avant?.isConnected ? avant : null;
    if (a) a.style.viewTransitionName = 'affiche';
    let b;
    const v = document.startViewTransition(() => { if (a) a.style.viewTransitionName = ''; faire(); b = apres(); if (b) b.style.viewTransitionName = 'affiche'; });
    v.ready.catch(() => {});
    v.finished.finally(() => { if (b) b.style.viewTransitionName = ''; });
  }
  function ouvrir(nom, contenu, { depuis, enFermant } = {}) {
    vibrer(8);
    const el = h('section', { class: 'ecran', role: 'dialog', 'aria-modal': 'true', 'aria-label': nom }, contenu, h('button', { type: 'button', class: 'croix', 'aria-label': 'Fermer', onclick: () => fermer() }));
    const retour = document.activeElement;
    passer(() => { dessous().inert = true; if (permanent) permanent.inert = true; document.body.append(el); pile.push({ el, depuis, retour, enFermant }); document.documentElement.classList.add('ouvert'); el.querySelector('h1,h2')?.focus({ preventScroll: true }); }, depuis, () => el.querySelector('.tete'));
    return el;
  }
  function fermer(combien = 1) {
    const partis = pile.splice(-combien);
    if (!partis.length) return;
    const premier = partis[0], dernier = partis.at(-1);
    passer(() => {
      for (const x of partis) { x.el.remove(); try { x.enFermant?.(); } catch { signaler('ecran', 'fermeture'); } }
      if (!pile.length && enAttente) { enAttente = false; dessiner(); }
      dessous().inert = false; document.documentElement.classList.toggle('ouvert', pile.length > 0); if (!pile.length && permanent) permanent.inert = false;
      if (premier.retour?.isConnected) premier.retour.focus({ preventScroll: true });
    }, dernier.el.querySelector('.tete'), () => (premier.depuis?.isConnected ? premier.depuis : null));
  }
  const clavier = (e) => { if (e.key === 'Escape') fermer(); };
  addEventListener('keydown', clavier);

  function dire(texte) {
    document.querySelector('.mot')?.remove();
    const m = h('div', { class: 'mot', role: 'status' }, texte);
    document.body.append(m); setTimeout(() => m.remove(), 3600);
  }

  // ------------------------------------------------------------------------------------------ ce que reçoit un module

  const contextes = new Map(tous.map((m) => [m.id, Object.freeze({
    moi: Object.freeze({ prenom: moi.prenom, recherche: moi.recherche, accompagnant: moi.accompagnant }),
    /** Le module n'appelle que ses propres adresses. */
    async api(methode, chemin = '', corps) { try { return await api(methode, `/m/${m.id}${chemin}`, corps); } catch (e) { if (e.statut === 401) sortir(); throw e; } },
    /** Ce qu'un autre module a affiché, en lecture, et seulement s'il l'a déclaré. */
    autre(id) { if (!m.lit?.includes(id)) throw new Error(`lecture_non_declaree:${m.id}:${id}`); return structuredClone(donnees.get(id) ?? null); },
    /** Demander à un autre module l'un de ses écrans (`gestes`). Il travaille avec ses propres droits, et on ne reçoit que ce qu'il rend. */
    demander(id, quoi, ...reste) {
      if (!m.lit?.includes(id)) throw new Error(`lecture_non_declaree:${m.id}:${id}`);
      const f = vues.get(id)?.gestes?.[quoi], d = donnees.get(id);
      if (!f || !d) { dire('Cette page ne s’ouvre pas. Réessayez dans un instant.'); return undefined; }
      try { return f(contextes.get(id), d, ...reste); } catch (e) { signaler(id, e.name); dire('Cette page ne s’ouvre pas. Réessayez dans un instant.'); return undefined; }
    },
    memoire: memoire(`m:${m.id}`), ouvrir, fermer, dire,
    /** Après une écriture : on relit ce module et ceux qui dépendent de lui, puis la scène suit. */
    async relire() { await Promise.all(tous.filter((x) => x === m || x.lit?.includes(m.id)).map(charger)); redessiner(); return donnees.get(m.id); },
    donnees: () => donnees.get(m.id),
  })]));

  async function charger(m) {
    try {
      const d = await contextes.get(m.id).api('GET');
      donnees.set(m.id, d); gardes.get(m.id).ecrire('', d); echecs.delete(m.id);
    } catch (e) {
      // Sans réseau, ce qu'on avait vu la dernière fois suffit. Sinon, sa rangée se repose.
      if (!donnees.has(m.id)) { echecs.add(m.id); signaler(m.id, e.code ?? e.name); }
    }
  }
  const essayer = (m, quoi, defaut) => { const v = vues.get(m.id), d = donnees.get(m.id); if (!v?.[quoi] || !d) return defaut; try { return v[quoi](contextes.get(m.id), d) ?? defaut; } catch (e) { echecs.add(m.id); signaler(m.id, e.name); return defaut; } };
  const geste = (m, f) => (depuis) => { try { const r = f(depuis); r?.catch?.(() => dire('Cette page ne s’ouvre pas. Réessayez dans un instant.')); } catch (e) { signaler(m.id, e.name); dire('Cette page ne s’ouvre pas. Réessayez dans un instant.'); } };

  // ------------------------------------------------------------------------------------------ la scène

  const permanent = toujours && h('button', { type: 'button', class: 'appel', onclick: () => { const m = toujours; geste(m, () => { if (!vues.get(m.id) || !donnees.has(m.id)) throw new Error('pas_pret'); return vues.get(m.id).ouvrir(contextes.get(m.id), donnees.get(m.id)); })(); } }, h('i', { 'aria-hidden': 'true' }), toujours.titre);
  const redessiner = () => { if (!vivant) return; if (pile.length) enAttente = true; else dessiner(); };

  // Être prévenu sur ce téléphone. Proposé une fois sur la scène ; « Plus tard » le laisse en bas de page.
  const choixAlertes = memoire('alertes');
  const aProposer = () => alertes && ['installer', 'demander'].includes(etatAlertes());
  function prevenir() {
    const zone = h('div', { class: 'grandT' }), non = h('button', { type: 'button', class: 'lien', onclick: () => { choixAlertes.ecrire('plus-tard', Date.now()); enAttente = true; fermer(); } }, 'Plus tard');
    const t = (x) => h('h1', { tabindex: '-1' }, x);
    if (etatAlertes() === 'installer') zone.append(t('Sur votre écran d’accueil.'), h('ol', { class: 'etapesA' }, ETAPES_IPHONE('Les Coulisses').map(([a, b]) => h('li', {}, h('b', {}, a), h('span', {}, b)))), non);
    else { const oui = h('button', { type: 'button', class: 'plein', onclick: async () => { oui.disabled = true; try { const r = await activerAlertes(alertes); enAttente = true; fermer(); dire(r === 'oui' ? 'C’est prêt.' : 'Pas de souci. Vous recevrez des e-mails.'); } catch { oui.disabled = false; dire('Ça n’a pas marché. Réessayez dans un instant.'); } } }, 'Me prévenir'); zone.append(t('Soyez prévenu.'), h('p', {}, 'Un patch prêt, une heure à choisir, un entretien qui approche. Rien d’autre.'), oui, non); }
    ouvrir('Être prévenu', [drap(ENCRE, 'Les Coulisses', 'fond vif'), zone]);
  }
  function dessiner() {
    const unes = tous.flatMap((m) => essayer(m, 'affiches', []).map((a) => ({ ...a, geste: geste(m, a.geste) }))).sort((a, b) => a.rang - b.rang).slice(0, AFFICHES);
    if (aProposer() && !choixAlertes.lire('plus-tard') && unes.length < AFFICHES) unes.push({ haut: 'Les Coulisses', titre: 'Soyez prévenu.', texte: 'Un patch prêt, une heure à choisir : votre téléphone vous le dit.', bouton: 'Me prévenir', etoffe: ENCRE, nom: 'Les Coulisses', geste: prevenir });
    // Rien à faire : chaque module dit ce qui est en cours (`point`). L'accueil ne devine rien, et n'annonce pas ce que fait l'équipe.
    if (!unes.length) {
      const points = tous.map((m) => essayer(m, 'point', null)).filter(Boolean), neuf = points.every((p) => p.vide) && !echecs.size;
      unes.push({ haut: 'Les Coulisses', titre: neuf ? `${moi.prenom}, vous y êtes.` : `Bonjour ${moi.prenom}.`, texte: [...points.map((p) => p.texte), echecs.size ? 'Une partie de la page ne s’affiche pas. Rechargez-la dans un instant.' : ''].filter(Boolean).join(' '), etoffe: 0, nom: 'Les Coulisses' });
    }
    const garde = scene.querySelector('.affiches')?.scrollLeft ?? 0, haut = scrollY;
    const points = h('div', { class: 'points', 'aria-hidden': 'true', hidden: unes.length < 2 }, unes.map(() => h('i')));
    const affiches = h('div', { class: 'affiches', tabindex: '0', role: 'region', 'aria-label': 'Maintenant' }, unes.map((u) => h('article', { class: 'une' }, drap(u.etoffe, u.nom), h('div', { class: 'ombre' }), h('small', {}, u.haut), h('h2', { tabindex: '-1' }, u.titre), h('p', {}, u.texte), u.bouton ? h('button', { type: 'button', class: 'plein', onclick: () => u.geste() }, u.bouton) : null)));
    const suivre = () => { const i = Math.round(affiches.scrollLeft / (affiches.clientWidth || 1)); [...points.children].forEach((p, k) => p.classList.toggle('ici', k === i)); };
    affiches.addEventListener('scroll', () => requestAnimationFrame(suivre), { passive: true });
    const etages = tous.filter((m) => m.place === 'etage').map((m) => {
      const e = essayer(m, 'etage', null);
      if (echecs.has(m.id)) return h('section', { class: 'etage' }, h('h3', {}, m.titre), h('div', { class: 'rang' }, h('button', { type: 'button', class: 'lecon repose', onclick: async (ev) => { ev.currentTarget.disabled = true; await charger(m); redessiner(); } }, drap(ENCRE, m.titre), h('div', { class: 'ombre' }), h('b', {}, 'Ne s’affiche pas'), h('em', {}, 'Touchez pour réessayer'))));
      return e?.cartes?.length ? h('section', { class: 'etage' }, h('h3', {}, e.titre, e.sous ? h('span', {}, e.sous) : null), h('div', { class: 'rang' }, e.cartes)) : null;
    });
    const nouveaux = coin ? essayer(coin, 'signal', 0) : 0;
    const rond = coin && donnees.has(coin.id) ? h('button', { type: 'button', class: `rond${nouveaux ? ' neuf' : ''}`, 'aria-label': `${coin.titre}${nouveaux ? `, ${nouveaux} nouveau${nouveaux > 1 ? 'x' : ''}` : ''}`, onclick: () => geste(coin, () => vues.get(coin.id).ouvrir(contextes.get(coin.id), donnees.get(coin.id)))() }, [...(moi.accompagnant || '·')][0].toLocaleUpperCase('fr')) : null;
    scene.replaceChildren(h('h1', { class: 'invisible' }, `Les Coulisses de ${moi.prenom}`), rond ?? '', affiches, points, ...etages.filter(Boolean), h('footer', { class: 'bord' }, aProposer() ? h('button', { type: 'button', onclick: prevenir }, 'Être prévenu sur ce téléphone') : null, h('button', { type: 'button', onclick: deconnecter }, 'Se déconnecter de cet appareil')));
    affiches.scrollLeft = garde; scrollTo(0, haut); suivre();
  }

  return {
    async demarrer() {
      for (const m of tous) { const g = gardes.get(m.id).lire(''); if (g) donnees.set(m.id, g); }
      await Promise.all(tous.map(async (m) => { try { vues.set(m.id, await delai(m.charger(), DELAI_MS)); } catch (e) { echecs.add(m.id); signaler(m.id, e.name); } }));
      const connu = tous.every((m) => donnees.has(m.id)), frais = Promise.all(tous.map((m) => delai(charger(m), DELAI_MS).catch(() => { if (!donnees.has(m.id)) echecs.add(m.id); })));
      if (connu) frais.then(redessiner); else await frais; // on montre aussitôt ce qu'on connaît
      if (!vivant) return;
      dessiner();
      if (permanent) document.body.append(permanent);
    },
    async reprendre() { await Promise.all(tous.map(charger)); redessiner(); },
    arreter() { vivant = false; removeEventListener('keydown', clavier); while (pile.length) pile.pop().el.remove(); document.documentElement.classList.remove('ouvert'); permanent?.remove(); scene.inert = false; },
  };
}
