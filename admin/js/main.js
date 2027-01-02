import { creerSession } from './connexion.js';
import { creerClient, ErreurApi, messageErreur } from './api.js';
import { h } from './dom.js';
import { libelleJour } from './paris.js';
import { surveillerPorte } from './acces.js';

const SECTIONS = {
  'a-traiter': () => import('./vues/a-traiter.js'),
  candidats: () => import('./vues/candidats.js'),
  reservations: () => import('./vues/reservations.js'),
  creneaux: () => import('./vues/creneaux.js'),
  disponibilites: () => import('./vues/disponibilites.js'),
  equipe: () => import('./vues/equipe.js'),
  pilotage: () => import('./vues/pilotage.js'),
};
/** Les onglets, et les pages que chacun contient. « Candidats » n'apparaît que si Les Coulisses sont ouvertes sur ce serveur. */
const ONGLETS = { 'a-traiter': ['a-traiter'], candidats: ['candidats'], agenda: ['reservations', 'creneaux', 'disponibilites', 'equipe'], pilotage: ['pilotage'] };
import { ETAPES_IPHONE, activerAlertes, couperAlertes, entretenirAlertes, etatAlertes, suivreAlertes } from './alertes.js';

const $ = (id) => document.getElementById(id);

async function demarrer() {
  const config = await (await fetch('/config.json', { cache: 'no-store' })).json();
  const session = creerSession({ config });

  let etat;
  try {
    etat = await session.demarrer();
  } catch (e) {
    $('contenu').replaceChildren(
      h('h2', {}, 'Connexion impossible'),
      h('p', {}, e.message === 'access_denied' ? "L'accès a été refusé." : "La connexion n'a pas abouti. Réessayez."),
      h('button', { type: 'button', onclick: () => session.reconnecter() }, 'Se reconnecter'),
    );
    return;
  }
  if (etat === 'redirige') return;

  const revendications = session.revendications();
  if (!revendications.groupes.includes('administrateurs')) {
    $('contenu').replaceChildren(h('h2', {}, 'Accès refusé'), h('p', {}, "Votre compte n'est pas membre du groupe des administrateurs."), h('button', { type: 'button', class: 'secondaire', onclick: () => session.deconnecter() }, 'Se déconnecter'));
    return;
  }

  $('jour').textContent = libelleJour(new Date());
  $('session').textContent = revendications.courriel ?? 'Administrateur';
  $('deconnexion').hidden = false;
  $('deconnexion').addEventListener('click', async () => { await couperAlertes((endpoint) => api.post('/v1/admin/alertes/retrait', { endpoint })).catch(() => {}); session.deconnecter(); });
  $('nav').hidden = false;

  const api = creerClient({ base: config.api, jeton: () => session.jeton(), rafraichir: () => session.rafraichir() });
  let accompagnantsEnMemoire, effacement;

  const dialogue = $('dialogue');
  const ctx = {
    api, config,
    accompagnants: () => (accompagnantsEnMemoire ??= api.get('/v1/admin/accompagnants')),
    oublierAccompagnants: () => { accompagnantsEnMemoire = undefined; },
    /** `suite` : un bouton à côté du message, pour revenir en arrière. */
    annoncer(message, suite) {
      $('erreurs').replaceChildren();
      $('annonces').replaceChildren(message, ...(suite ? [' ', h('button', { type: 'button', class: 'lien', onclick: async () => { $('annonces').replaceChildren(); try { await suite.action(); } catch (e) { ctx.signaler(e); } } }, suite.libelle)] : []));
      clearTimeout(effacement);
      effacement = setTimeout(() => $('annonces').replaceChildren(), 8000);
    },
    /** Le nombre de choses à traiter, visible depuis tous les écrans. */
    compter(n, urgent) {
      const puce = $('compte');
      puce.hidden = !n; puce.textContent = n; puce.classList.toggle('urgent', urgent);
      $('onglet-a-traiter').setAttribute('aria-label', n ? `À traiter, ${n}` : 'À traiter');
    },
    /** Le serveur dit si Les Coulisses existent ici ; l'onglet suit. */
    coulisses(ouvertes) { $('onglet-candidats').hidden = !ouvertes; $('nav').classList.toggle('quatre', ouvertes); placer(); },
    signaler(e) {
      $('annonces').replaceChildren();
      if (e instanceof ErreurApi && e.statut === 401) { session.reconnecter(); return; }
      $('erreurs').textContent = e instanceof ErreurApi && e.statut === 403 ? "Votre compte n'est pas autorisé à faire cela." : messageErreur(e);
    },
    /** Les alertes sur cet appareil : un bouton quand elles manquent, rien quand tout va bien. */
    boutonAlertes() {
      const etat = etatAlertes(); if (['oui', 'absent'].includes(etat)) return null;
      if (etat === 'refuse') return h('p', { class: 'discret alertes-b' }, 'Les alertes sont bloquées pour cette page. Rouvrez-les dans les réglages de votre appareil.');
      const b = h('button', { type: 'button', class: 'lien alertes-b', onclick: async () => {
        if (etat === 'installer') { const fermer = ctx.dialogue('Les alertes sur votre iPhone', h('ol', { class: 'etapes-a' }, ETAPES_IPHONE('Hors Filtre').map(([t, x]) => h('li', {}, h('b', {}, t), h('span', {}, x)))), h('button', { type: 'button', class: 'principal', onclick: () => fermer() }, 'Compris')); return; }
        b.disabled = true;
        try { const r = await activerAlertes(alertes); if (r === 'oui') { b.remove(); ctx.annoncer('C’est prêt. Une alerte d’essai arrive.'); } else b.replaceWith(ctx.boutonAlertes() ?? ''); } catch (e) { ctx.signaler(e); b.disabled = false; }
      } }, 'Recevoir les alertes ici');
      return b;
    },
    effacerMessages() { $('annonces').replaceChildren(); $('erreurs').replaceChildren(); },
    /** Ouvre la boîte de dialogue avec le contenu donné ; rend une fonction qui la ferme. */
    dialogue(titre, ...contenu) {
      dialogue.replaceChildren(h('h2', { id: 'dialogue-titre' }, titre), ...contenu);
      if (!dialogue.open) dialogue.showModal();
      return () => dialogue.close();
    },
    async actualiserConflits() {
      try {
        const { choses, coulisses } = await api.get('/v1/admin/a-traiter');
        ctx.compter(choses.length, choses.some((c) => c.urgent)); ctx.coulisses(coulisses);
      } catch (e) { ctx.signaler(e); }
    },
  };

  const alertes = { cle: async () => (await api.get('/v1/admin/alertes')).cle, ranger: (appareil) => api.post('/v1/admin/alertes', { appareil }) };
  entretenirAlertes(alertes).catch(() => {}); // pas encore ouvertes ici, ou pas de réseau : rien ne change
  suivreAlertes((url) => { const a = url.slice(1) || '#a-traiter'; if (location.hash === a) afficher(); else location.hash = a; });

  surveillerPorte(() => { if (!$('erreurs').hasChildNodes()) $('erreurs').replaceChildren('Votre accès est à confirmer.', h('button', { type: 'button', class: 'lien', onclick: () => location.reload() }, 'Continuer')); });

  let sectionCourante, quitter;
  function placer() { const visibles = [...$('nav').querySelectorAll('a:not([hidden])')]; $('nav').style.setProperty('--i', Math.max(0, visibles.findIndex((a) => a.hasAttribute('aria-current')))); }
  async function afficher() {
    const [demande, ...suite] = location.hash.slice(1).split('/'), detail = suite.join('/'), nom = Object.hasOwn(SECTIONS, demande) ? demande : 'a-traiter', adresse = location.hash;
    const onglet = Object.keys(ONGLETS).findIndex((o) => ONGLETS[o].includes(nom));
    $('sous-nav').hidden = Object.values(ONGLETS)[onglet].length < 2;
    for (const [i, lien] of [...$('nav').querySelectorAll('a')].entries()) { if (i === onglet) lien.setAttribute('aria-current', 'page'); else lien.removeAttribute('aria-current'); }
    for (const lien of $('sous-nav').querySelectorAll('a')) { if (lien.getAttribute('href') === `#${nom}`) lien.setAttribute('aria-current', 'page'); else lien.removeAttribute('aria-current'); }
    if (nom === 'candidats') ctx.coulisses(true); else placer();
    ctx.effacerMessages();
    sectionCourante = adresse;
    const contenu = $('contenu');
    quitter?.(); quitter = undefined;
    contenu.className = nom;
    contenu.replaceChildren(h('p', { class: 'discret' }, 'Chargement…'));
    scrollTo(0, 0);
    try {
      const module = await SECTIONS[nom]();
      if (sectionCourante !== adresse) return;
      contenu.replaceChildren();
      const fin = await module.monter(contenu, ctx, detail);
      if (typeof fin === 'function') { if (sectionCourante === adresse) quitter = fin; else fin(); }
    } catch (e) { ctx.signaler(e); }
    contenu.focus({ preventScroll: true });
  }
  addEventListener('hashchange', afficher);
  await afficher();
  if (!['', '#a-traiter'].includes(sectionCourante)) ctx.actualiserConflits();
}

demarrer().catch(() => { $('contenu').replaceChildren(h('p', {}, "L'application n'a pas pu démarrer. Rechargez la page.")); });
