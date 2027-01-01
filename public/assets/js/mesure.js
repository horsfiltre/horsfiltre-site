// La mesure d'audience (ADR-0012). Ce petit script décide quoi mesurer, puis charge PostHog une fois la page prête, jamais avant.
//   sans réponse, ou « Continuer sans accepter » : compté sans cookie ;   « Accepter » : un cookie, et la visite enregistrée ;   « Ne pas me compter » : rien.
(function (d, w) {
  'use strict';
  var PROJET = 'phc_sLWRVKr9yLQVDJ7Xke8cW8mFQ88dBAgf5xqpxbh4Y5EV'; // clé publique du projet PostHog ; vide : rien n'est mesuré, rien n'est affiché
  if (!PROJET || !/^(www\.)?horsfiltre\.fr$/.test(location.hostname)) return; // ni les aperçus, ni les postes de l'équipe

  /* ---------- les choix de la personne : la seule chose que ce script écrit dans le navigateur ---------- */
  var SIX_MOIS = 183 * 864e5;
  function lire(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function ecrire(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* navigation privée */ } }
  var signalNavigateur = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  function horsCompte() { return signalNavigateur || lire('hf:sans-mesure') === '1'; }
  /** 'oui', 'non', ou null : pas de réponse, ou une réponse de plus de six mois (on a alors le droit de reposer la question). */
  function accord() { var v = /^(oui|non):(\d+)$/.exec(lire('hf:accord') || ''); return v && Date.now() - v[2] < SIX_MOIS ? v[1] : null; }

  /* ---------- PostHog, dans un mode ou dans l'autre ---------- */
  var attente = [], vus = {}, outils = {}, mode = null;
  /** Un signal par page et par nom. `details` ne part qu'avec accord, et ne contient jamais ce que la personne a écrit. */
  function signaler(nom, details) {
    var cle = nom + JSON.stringify(details || '');
    if (vus[cle] || horsCompte()) return;
    vus[cle] = true; envoyer([nom, details]);
  }
  function envoyer(x) { var o = outils[mode]; if (o) o.signaler(x[0], { send_instantly: true, transport: 'sendBeacon' }, mode === 'accord' ? x[1] : undefined); else attente.push(x); }
  w.addEventListener('hf:mesure', function (e) {
    var nom = { creneau: 'heure choisie', reservation_confirmee: 'échange réservé', accueil_heure: 'heure touchée sur l’accueil', accueil_autre: 'autre moment demandé sur l’accueil' }[e.detail && e.detail.evenement];
    if (nom) signaler(nom);
  });
  // Là où l'on hésite : les questions ouvertes, et chaque étape du formulaire.
  d.addEventListener('toggle', function (e) { var q = e.target; if (q.tagName === 'DETAILS' && q.open && q.querySelector('summary')) signaler('question ouverte', { question: q.querySelector('summary').textContent.trim().slice(0, 120) }); }, true);
  var form = d.getElementById('resa'), dernier = null, fini = false;
  if (form) {
    form.addEventListener('focusin', function (e) { var n = e.target.name; if (/^(prenom|email|whatsapp|motivation)$/.test(n)) { dernier = n; signaler('formulaire commencé'); } });
    form.addEventListener('change', function (e) { if (e.target.name === 'recherche') signaler('recherche choisie', { recherche: e.target.value }); });
    form.addEventListener('submit', function () { setTimeout(function () { var r = form.querySelector('.err-summary'); if (r && !r.hidden) signaler('formulaire incomplet'); }, 0); });
    w.addEventListener('hf:mesure', function (e) { if (e.detail && e.detail.evenement === 'reservation_confirmee') fini = true; });
    w.addEventListener('pagehide', function () { if (dernier && !fini) signaler('formulaire abandonné', { champ: dernier }); });
    form.parentNode.addEventListener('agenda:vide', function () { signaler('aucun créneau libre'); }, true);
  }
  function demarrer() {
    if (horsCompte()) { mode = null; return; }
    var voulu = accord() === 'oui' ? 'accord' : 'simple';
    if (mode === voulu) return;
    mode = voulu;
    if (outils[voulu]) return;
    var s = d.createElement('script');
    s.src = voulu === 'accord' ? '/assets/js/posthog-accord.js' : '/assets/js/posthog.js'; s.async = true;
    s.onload = function () {
      outils[voulu] = (voulu === 'accord' ? w.HFposthogAccord : w.HFposthog)(PROJET, function () { return mode === voulu && !horsCompte(); }, !!outils.simple);
      if (mode === voulu) attente.splice(0).forEach(envoyer);
    };
    d.head.append(s);
  }
  function choisir(reponse) {
    ecrire('hf:accord', reponse + ':' + Date.now());
    if (reponse === 'oui') ecrire('hf:sans-mesure', null);
    else if (outils.accord) { mode = null; outils.accord.effacer(); }
    demarrer(); afficher();
  }
  // Une seconde et demie après la page, ou au premier geste : l'affichage passe toujours avant la mesure.
  function plusTard() {
    var fait = false, aller = function () { if (fait) return; fait = true; (w.requestIdleCallback || function (f) { setTimeout(f, 50); })(demarrer, { timeout: 1000 }); };
    setTimeout(aller, 1500); ['pointerdown', 'keydown', 'scroll'].forEach(function (n) { addEventListener(n, aller, { once: true, passive: true }); });
  }
  if (d.readyState === 'complete') plusTard(); else w.addEventListener('load', plusTard, { once: true });

  /* ---------- la question : une carte, posée quand la personne fait une pause dans sa lecture ---------- */
  function el(nom, texte, suite) { var e = d.createElement(nom); if (texte) e.textContent = texte; (suite || []).forEach(function (x) { e.append(x); }); return e; }
  var carte = null;
  function fermer() { if (!carte) return; var c = carte; carte = null; c.classList.add('cachee'); setTimeout(function () { c.remove(); }, 500); }
  function poser() {
    if (carte) return;
    var css = d.createElement('link'); css.rel = 'stylesheet'; css.href = '/assets/css/accord.css';
    var plus = el('a', 'En savoir plus'); plus.href = '/mesure/';
    var non = el('button', 'Continuer sans accepter'), oui = el('button', 'Accepter'); non.type = oui.type = 'button'; non.className = 'sans'; oui.className = 'avec';
    non.onclick = function () { fermer(); choisir('non'); }; oui.onclick = function () { fermer(); choisir('oui'); };
    // Le rejeu de visite doit être annoncé ici, dès le premier écran (CNIL, recommandation du 5 novembre 2026). Le détail est sur /mesure/.
    carte = el('section', '', [non, el('strong', 'Un site qui s’améliore avec vous.'), el('p', 'Nos cookies nous montrent ce qui vous amène et comment vous utilisez le site, rejeu de visite compris, pour l’améliorer. ', [plus]), oui]);
    carte.className = 'accord cachee'; carte.setAttribute('aria-label', 'Votre accord pour la mesure du site');
    var c = carte;
    css.onload = function () { d.body.append(c); c.offsetWidth; c.classList.remove('cachee'); };
    d.head.append(css);
  }
  function genant() {
    var barre = d.querySelector('.sticky-bar'), a = d.activeElement;
    return d.hidden || d.documentElement.classList.contains('mo') || (barre && !barre.hidden) || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
  }
  function guetter() {
    if (accord() || horsCompte() || location.pathname === '/mesure/') return;
    // Trois secondes après l'arrivée, dès que la personne ne défile plus ; au bout de huit, même si elle défile encore.
    // Si le moment est mauvais (menu ouvert, champ actif), on attend : on ne renonce jamais, et la question revient à chaque page sans réponse.
    var depart = Date.now(), dernierGeste = 0, minuteur = setInterval(function () {
      var maintenant = Date.now(), age = maintenant - depart;
      if (accord() || horsCompte()) { arreter(); return; }
      if (age < 3000 || genant() || (age < 8000 && maintenant - dernierGeste < 700)) return;
      arreter(); poser();
    }, 250);
    function bouge() { dernierGeste = Date.now(); }
    function arreter() { clearInterval(minuteur); removeEventListener('scroll', bouge); }
    addEventListener('scroll', bouge, { passive: true });
    // Elle s'efface dès qu'elle pourrait gêner : le menu, un champ, ou la barre « Continuer » de la réservation.
    d.addEventListener('focusin', function (e) { if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) fermer(); });
    w.addEventListener('hf:mesure', fermer);
  }
  guetter();

  /* ---------- l'information et les choix, en bas de chaque page et sur /mesure/ : changer d'avis reste possible partout ---------- */
  var ligne = el('p'), texte = el('span'), lien = el('a', 'En savoir plus'), bAccord = el('button'), bCompte = el('button');
  ligne.className = 'mesure-info'; texte.setAttribute('role', 'status'); lien.href = '/mesure/'; bAccord.type = bCompte.type = 'button';
  function afficher() {
    var hors = horsCompte(), oui = accord() === 'oui' && !hors;
    texte.textContent = (hors ? 'Vos visites sur cet appareil ne sont pas mesurées.' : oui ? 'Votre visite est enregistrée, avec votre accord.' : 'Nous mesurons l’usage du site, sans cookie.') + ' ';
    bAccord.textContent = oui ? 'Retirer mon accord' : 'Autoriser l’enregistrement'; bAccord.hidden = hors;
    bCompte.textContent = hors ? 'Mesurer à nouveau' : 'Ne rien mesurer'; bCompte.hidden = signalNavigateur;
  }
  bAccord.onclick = function () { fermer(); choisir(accord() === 'oui' ? 'non' : 'oui'); };
  bCompte.onclick = function () {
    fermer();
    if (horsCompte()) { ecrire('hf:sans-mesure', null); demarrer(); } else { if (accord() === 'oui') choisir('non'); ecrire('hf:sans-mesure', '1'); mode = null; }
    afficher();
  };
  // Par les propriétés, et non par un attribut « style » : la politique de sécurité des pages de réservation l'interdit.
  Object.assign(ligne.style, { margin: '0', padding: '20px 20px 28px', textAlign: 'center', fontSize: '13px', lineHeight: '1.6', color: '#5b5b60' });
  [lien, bAccord, bCompte].forEach(function (x) { Object.assign(x.style, { font: 'inherit', color: 'inherit', background: 'none', border: '0', padding: '12px 6px', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer' }); });
  afficher();
  ligne.append(texte); if (location.pathname !== '/mesure/') ligne.append(lien); else ligne.append(bAccord, bCompte);
  var place = d.querySelector('[data-choix]') || d.querySelector('footer.pied') || d.querySelector('main');
  if (place && place.hasAttribute('data-choix')) place.append(ligne); else if (place) place.after(ligne); else d.body.append(ligne);
})(document, window);
