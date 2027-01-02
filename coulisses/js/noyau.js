// Le noyau : la scène. Chaque module apporte sa rangée et ses grandes affiches ; le noyau les range, et les garde séparés.
// Un module qui échoue perd sa rangée, rien de plus.
import { h } from './dom.js';
import { drap, ENCRE } from './etoffe.js';
import { calme, memoire, vibrer } from './gestes.js';
import { choisir } from './registre.js';
import { ETAPES_IPHONE, activerAlertes, etatAlertes } from './alertes.js';
import { depuis, lHeure } from './mots.js';

const DELAI_MS = 15_000, AFFICHES = 5;
// La scène ouverte prend des nouvelles : une petite demande toutes les 30 secondes, tout relire toutes les cinq minutes. Ni page cachée,
// ni écran ouvert, ni table désertée depuis dix minutes : alors, plus rien ne part.
const BATTEMENT_MS = 30_000, TOUT_MS = 300_000, DESERTE_MS = 600_000;
const delai = (p, ms) => { let t; return Promise.race([p, new Promise((_, non) => { t = setTimeout(() => non(new Error('trop_long')), ms); })]).finally(() => clearTimeout(t)); };

/** La version d'une fiche, où qu'elle soit dans ce qu'un module a reçu. */
export function versionDe(d, id) {
  if (!d || typeof d !== 'object') return undefined;
  if (d.id === id && Number.isInteger(d.version)) return d.version;
  for (const x of Object.values(d)) { const v = versionDe(x, id); if (v !== undefined) return v; }
  return undefined;
}

/** `attente(module)` : la file des messages pas encore partis. `encoreMoi` : faux si un autre onglet a changé de compte. */
export function creerNoyau({ scene, api, moi, modules, sortir, alertes, deconnecter = sortir, signaler = () => {}, attente = () => undefined, encoreMoi = () => true }) {
  const tous = choisir(modules, moi.modules, (id) => signaler(id, 'contrat')), vues = new Map(), donnees = new Map(), echecs = new Set(), gardes = new Map(tous.map((m) => [m.id, memoire(`lu:${m.id}`)]));
  const toujours = tous.find((m) => m.place === 'toujours'), coin = tous.find((m) => m.place === 'coin');
  const pile = [];
  let vivant = true, enAttente = false, sansEffet = false;
  const lus = new Map(tous.map((m) => [m.id, gardes.get(m.id).lire('le')])), perimes = new Map(); // quand chaque module a été lu, et ceux qui n'ont pas pu l'être depuis
  let geste0 = Date.now(), dernier = Date.now(), toutLu = Date.now(), battement, signature = '';

  // ------------------------------------------------------------------------------------------ les écrans : ce qu'on touche grandit

  const dessous = () => pile.at(-1)?.el ?? scene;
  function passer(faire, avant, apres) {
    if (!document.startViewTransition || calme() || sansEffet) { faire(); return; }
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
    if (!pile.length) racine = touche;
    passer(() => { if (!vivant) { enFermant?.(); return; } dessous().inert = true; if (permanent) permanent.inert = true; document.body.append(el); pile.push({ el, depuis, retour, enFermant }); document.documentElement.classList.add('ouvert'); el.querySelector('h1,h2')?.focus({ preventScroll: true }); }, depuis, () => el.querySelector('.tete'));
    return el;
  }
  function fermer(combien = 1) {
    const partis = pile.splice(-combien);
    if (!partis.length) return;
    const premier = partis[0], dernier = partis.at(-1);
    passer(() => {
      if (!vivant) { for (const x of partis) { x.el.remove(); x.enFermant?.(); } return; }
      for (const x of partis) { x.el.remove(); try { x.enFermant?.(); } catch { signaler('ecran', 'fermeture'); } }
      if (!pile.length && enAttente) { enAttente = false; dessiner(); }
      dessous().inert = false; document.documentElement.classList.toggle('ouvert', pile.length > 0); if (!pile.length) { touche = null; if (permanent) permanent.inert = false; if (du()) battre(); }
      if (premier.retour?.isConnected) premier.retour.focus({ preventScroll: true });
    }, dernier.el.querySelector('.tete'), () => (premier.depuis?.isConnected ? premier.depuis : null));
  }
  const clavier = (e) => { if (e.key === 'Escape') fermer(); };
  addEventListener('keydown', clavier);

  function dire(texte) {
    if (!vivant) return;
    document.querySelector('.mot')?.remove();
    const m = h('div', { class: 'mot', role: 'status' }, texte);
    document.body.append(m); setTimeout(() => m.remove(), 3600);
  }

  // Ce qu'on a touché sur la scène pour ouvrir le premier écran. De quoi y revenir après une reconnexion, ou rouvrir une page relue.
  let touche = null, racine = null;
  const noter = (e) => { const b = e.target.closest?.('button'); touche = !b ? null : b.matches('.rond') ? { rond: true } : b.matches('.rang > *') ? { module: b.closest('section').dataset.module, nom: b.querySelector('b')?.textContent ?? '' } : null; };
  scene.addEventListener('click', noter, true);
  /** Une seule carte de ce nom, sinon rien : on ne rouvre jamais une page au hasard. */
  function rouvrir(ou) {
    const l = !ou ? [] : ou.appel ? [permanent] : ou.rond ? [...scene.querySelectorAll('.rond')] : [...scene.querySelectorAll('.rang > button')].filter((b) => b.closest('section').dataset.module === ou.module && b.querySelector('b')?.textContent === ou.nom);
    if (l.length !== 1 || pile.length) return;
    sansEffet = true; try { l[0].click(); } finally { sansEffet = false; }
  }

  // ------------------------------------------------------------------------------------------ ce que reçoit un module

  const fini = () => Object.assign(new Error('Votre session est finie. Reconnectez-vous.'), { statut: 401, code: 'non_connecte' });
  const reprises = new Map(), contenuA = (el) => [...el.querySelectorAll('textarea, input')].some((i) => !['file', 'range', 'search'].includes(i.type) && i.value.trim());
  /** Un module parle au serveur. Une fois la session finie, plus rien ne part, et rien de ce qui arrive encore n'est gardé. */
  async function appeler(m, methode, chemin, corps) {
    if (vivant && !encoreMoi()) sortir();
    if (!vivant) throw fini();
    const r = reprises.get(corps?.id ?? corps?.candidatureId);
    let d;
    try { d = await api(methode, `/m/${m.id}${chemin}`, r && corps.version === r.de ? { ...corps, version: r.a } : corps); } catch (e) {
      if (e.statut === 401) sortir(); else if (vivant && e.statut === 409 && methode !== 'GET') await apresRefus(m, corps, e);
      throw e;
    }
    if (!vivant) throw fini();
    return d;
  }
  /**
   * Quelqu'un est passé avant : on relit toujours. Un écran où l'on a écrit reste ouvert, et le second appui part avec la bonne version ;
   * un écran sans rien d'écrit se rouvre à jour, pour qu'on décide en voyant ce qui a changé.
   */
  async function apresRefus(m, corps, e) {
    const ecran = pile.at(-1);
    await relireAvec(m);
    if (!vivant || e.code !== 'deja_modifie' || !Number.isInteger(corps?.version) || !ecran || pile.at(-1) !== ecran) return;
    if (contenuA(ecran.el)) { const id = corps.id ?? corps.candidatureId, a = versionDe(donnees.get(m.id), id); if (a !== undefined) reprises.set(id, { de: corps.version, a }); return; }
    const ou = racine;
    setTimeout(() => { if (!vivant || pile.at(-1) !== ecran) return; sansEffet = true; try { fermer(pile.length); } finally { sansEffet = false; } rouvrir(ou); });
  }
  const relireAvec = async (m) => { await Promise.all(tous.filter((x) => x === m || x.lit?.includes(m.id)).map(charger)); redessiner(); };
  /** La mémoire d'un module se ferme avec la session : une réponse en retard n'y remet rien. */
  const memoireDe = (id) => { const x = memoire(`m:${id}`); return { lire: x.lire, ecrire: (k, v) => { if (vivant) x.ecrire(k, v); }, oublier: (k) => { if (vivant) x.oublier(k); }, attente: attente(id) }; };

  const contextes = new Map(tous.map((m) => [m.id, Object.freeze({
    moi: Object.freeze({ prenom: moi.prenom, recherche: moi.recherche, accompagnant: moi.accompagnant }),
    /** Le module n'appelle que ses propres adresses. */
    api: (methode, chemin = '', corps) => appeler(m, methode, chemin, corps),
    /** Ce qu'un autre module a affiché, en lecture, et seulement s'il l'a déclaré. */
    autre(id) { if (!m.lit?.includes(id)) throw new Error(`lecture_non_declaree:${m.id}:${id}`); return structuredClone(donnees.get(id) ?? null); },
    /** Demander à un autre module l'un de ses écrans (`gestes`). Il travaille avec ses propres droits, et on ne reçoit que ce qu'il rend. */
    demander(id, quoi, ...reste) {
      if (!m.lit?.includes(id)) throw new Error(`lecture_non_declaree:${m.id}:${id}`);
      const f = vues.get(id)?.gestes?.[quoi], d = donnees.get(id);
      if (!f || !d) { dire('Cette page ne s’ouvre pas. Réessayez dans un instant.'); return undefined; }
      try { return f(contextes.get(id), d, ...reste); } catch (e) { signaler(id, e.name); dire('Cette page ne s’ouvre pas. Réessayez dans un instant.'); return undefined; }
    },
    memoire: memoireDe(m.id), ouvrir, fermer, dire,
    /** Après une écriture : on relit ce module et ceux qui dépendent de lui, puis la scène suit. */
    async relire() { await relireAvec(m); return donnees.get(m.id); },
    donnees: () => donnees.get(m.id),
  })]));

  async function charger(m) {
    try {
      const d = await contextes.get(m.id).api('GET');
      retenir(m, d);
    } catch (e) {
      // Sans réseau, ce qu'on avait vu la dernière fois suffit. Sinon, sa rangée se repose.
      if (!donnees.has(m.id)) { echecs.add(m.id); signaler(m.id, e.code ?? e.name); } else if (e.statut !== 401) perimes.set(m.id, e.statut === 0);
    }
  }
  function retenir(m, d) { const le = new Date().toISOString(); donnees.set(m.id, d); lus.set(m.id, le); gardes.get(m.id).ecrire('', d); gardes.get(m.id).ecrire('le', le); echecs.delete(m.id); perimes.delete(m.id); }
  /** De quand date ce qu'on voit, quand on n'a pas pu le relire. La plus vieille des dates : on ne promet pas mieux. */
  function age() {
    if (!perimes.size) return null;
    const le = [...perimes.keys()].map((id) => lus.get(id)).filter(Boolean).sort()[0];
    return `${[...perimes.values()].some(Boolean) ? 'Pas de réseau.' : 'La mise à jour n’a pas pu se faire.'}${le ? ` Dernière mise à jour : ${depuis(le)}, ${lHeure(le)}.` : ''}`;
  }
  const essayer = (m, quoi, defaut) => { const v = vues.get(m.id), d = donnees.get(m.id); if (!v?.[quoi] || !d) return defaut; try { return v[quoi](contextes.get(m.id), d) ?? defaut; } catch (e) { echecs.add(m.id); signaler(m.id, e.name); return defaut; } };
  const geste = (m, f) => (depuis) => { try { const r = f(depuis); r?.catch?.(() => dire('Cette page ne s’ouvre pas. Réessayez dans un instant.')); } catch (e) { signaler(m.id, e.name); dire('Cette page ne s’ouvre pas. Réessayez dans un instant.'); } };

  // ------------------------------------------------------------------------------------------ la scène

  const permanent = toujours && h('button', { type: 'button', class: 'appel', onclick: () => { touche = { appel: true }; const m = toujours; geste(m, () => { if (!vues.get(m.id) || !donnees.has(m.id)) throw new Error('pas_pret'); return vues.get(m.id).ouvrir(contextes.get(m.id), donnees.get(m.id)); })(); } }, h('i', { 'aria-hidden': 'true' }), toujours.titre);
  /** Relire sans déranger : la scène ne se refait que si quelque chose a changé, l'heure comprise. */
  const signer = () => JSON.stringify([[...donnees], [...echecs], age(), new Date().toDateString(), tous.map((m) => essayer(m, 'affiches', []).map((a) => [a.titre, a.texte, a.bouton]))]);
  const suivreScene = () => { if (vivant && signer() !== signature) redessiner(); };
  async function toutRelire() { toutLu = dernier = Date.now(); await Promise.all(tous.map(charger)); suivreScene(); }
  /** Prendre des nouvelles. Le module du coin répond en une petite lecture quand rien n'a bougé (`/direct`) ; les autres, seulement de temps en temps. */
  async function battre() {
    if (!vivant || document.hidden || pile.length) return;
    dernier = Date.now();
    const d = coin && donnees.get(coin.id);
    if (Date.now() - toutLu >= TOUT_MS || !Number.isInteger(d?.repere)) { await toutRelire(); return; }
    try {
      const { ecrit: _ecrit, ...r } = await appeler(coin, 'GET', `/direct?repere=${d.repere}`);
      if ([...perimes.values()].some(Boolean)) await toutRelire(); else if (r.messages) { retenir(coin, { ...d, ...r }); suivreScene(); } // le réseau est revenu sans le dire
    } catch (e) { if (vivant && e.statut === 0) horsLigne(); }
  }
  const du = () => Date.now() - dernier > BATTEMENT_MS - 1000;
  const bouger = () => { const seul = Date.now() - geste0 > DESERTE_MS; geste0 = Date.now(); if (seul && du()) battre(); };
  const horsLigne = () => { for (const m of tous) if (donnees.has(m.id)) perimes.set(m.id, true); suivreScene(); };
  const enLigne = () => { if (!document.hidden) toutRelire(); };
  const ecoutes = [['offline', horsLigne], ['online', enLigne], ['pointerdown', bouger], ['keydown', bouger], ['scroll', bouger]];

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
    signature = signer();
    const la = scene.contains(document.activeElement) ? document.activeElement : null, avant = la && [la.className, la.textContent], rangs = new Map([...scene.querySelectorAll('.etage')].map((s) => [s.dataset.module, s.lastChild.scrollLeft]));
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
      if (echecs.has(m.id)) return h('section', { class: 'etage', 'data-module': m.id }, h('h3', {}, m.titre), h('div', { class: 'rang' }, h('button', { type: 'button', class: 'lecon repose', onclick: async (ev) => { ev.currentTarget.disabled = true; await charger(m); redessiner(); } }, drap(ENCRE, m.titre), h('div', { class: 'ombre' }), h('b', {}, 'Ne s’affiche pas'), h('em', {}, 'Touchez pour réessayer'))));
      return e?.cartes?.length ? h('section', { class: 'etage', 'data-module': m.id }, h('h3', {}, e.titre, e.sous ? h('span', {}, e.sous) : null), h('div', { class: 'rang' }, e.cartes)) : null;
    });
    const nouveaux = coin ? essayer(coin, 'signal', 0) : 0;
    const rond = coin && donnees.has(coin.id) ? h('button', { type: 'button', class: `rond${nouveaux ? ' neuf' : ''}`, 'aria-label': `${coin.titre}${nouveaux ? `, ${nouveaux} nouveau${nouveaux > 1 ? 'x' : ''}` : ''}`, onclick: () => geste(coin, () => vues.get(coin.id).ouvrir(contextes.get(coin.id), donnees.get(coin.id)))() }, [...(moi.accompagnant || '·')][0].toLocaleUpperCase('fr')) : null;
    scene.replaceChildren(h('h1', { class: 'invisible' }, `Les Coulisses de ${moi.prenom}`), rond ?? '', affiches, points, age() ? h('p', { class: 'vide', role: 'status' }, age()) : '', ...etages.filter(Boolean), h('footer', { class: 'bord' }, aProposer() ? h('button', { type: 'button', onclick: prevenir }, 'Être prévenu sur ce téléphone') : null, h('button', { type: 'button', onclick: deconnecter }, 'Se déconnecter de cet appareil')));
    affiches.scrollLeft = garde; scrollTo(0, haut); suivre();
    for (const s of scene.querySelectorAll('.etage')) s.lastChild.scrollLeft = rangs.get(s.dataset.module) ?? 0;
    if (avant) [...scene.querySelectorAll('button, [tabindex]')].find((x) => x.className === avant[0] && x.textContent === avant[1])?.focus({ preventScroll: true }); // le clavier reste où il était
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
      for (const [quoi, f] of ecoutes) addEventListener(quoi, f, { passive: true });
      battement = setInterval(() => { if (du() && Date.now() - geste0 <= DESERTE_MS) battre(); }, BATTEMENT_MS);
    },
    reprendre: toutRelire,
    /** On revient sur la page : après une minute on relit tout, avant on demande seulement s'il y a du nouveau. */
    async revenir(absence) { geste0 = Date.now(); if (absence > 60_000) await toutRelire(); else if (Date.now() - dernier > 5000) await battre(); },
    rouvrir,
    /** Tout s'arrête pour de bon : écrans, minuteries, écoutes. Rend l'endroit où l'on était. */
    arreter() {
      const ou = pile.length ? racine : null;
      vivant = false; clearInterval(battement); removeEventListener('keydown', clavier); scene.removeEventListener('click', noter, true); for (const [quoi, f] of ecoutes) removeEventListener(quoi, f);
      while (pile.length) { const x = pile.pop(); x.el.remove(); try { x.enFermant?.(); } catch { signaler('ecran', 'fermeture'); } }
      document.querySelector('.mot')?.remove(); document.documentElement.classList.remove('ouvert'); permanent?.remove(); scene.inert = false;
      return ou;
    },
  };
}
