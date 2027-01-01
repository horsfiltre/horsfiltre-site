// La mesure d'audience (ADR-0012). Ce petit script décide quoi mesurer, puis charge PostHog une fois la page prête, jamais avant.
//   sans réponse, ou « Continuer sans accepter » : compté sans cookie ;   « Accepter » : un cookie, et la visite enregistrée ;   « Ne pas me compter » : rien.
(function (d, w) {
  'use strict';
  var PROJET = ''; // clé publique du projet PostHog ; vide : rien n'est mesuré, rien n'est affiché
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
  var NOMS = { creneau: 'heure choisie', reservation_confirmee: 'échange réservé' }, attente = [], vus = {}, outils = {}, mode = null;
  function signaler(nom) { var o = outils[mode]; if (o) o.signaler(nom, { send_instantly: true, transport: 'sendBeacon' }); else attente.push(nom); }
  w.addEventListener('hf:mesure', function (e) {
    var nom = e.detail && NOMS[e.detail.evenement];
    if (!nom || vus[nom] || horsCompte()) return;
    vus[nom] = true; signaler(nom);
  });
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
      if (mode === voulu) attente.splice(0).forEach(signaler);
    };
    d.head.append(s);
  }
  function choisir(reponse) {
    ecrire('hf:accord', reponse + ':' + Date.now());
    if (reponse === 'oui') ecrire('hf:sans-mesure', null);
    else if (outils.accord) { mode = null; outils.accord.effacer(); }
    demarrer(); afficher();
  }
  function plusTard() { (w.requestIdleCallback || function (f) { setTimeout(f, 200); })(demarrer, { timeout: 3000 }); }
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
    carte = el('section', '', [non, el('strong', 'Un site qui s’améliore avec vous.'), el('p', 'Nos cookies nous aident à comprendre comment le site est utilisé, rejeu de visite compris, pour l’améliorer. ', [plus]), oui]);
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
    var dejaVue = false; try { dejaVue = sessionStorage.getItem('hf:accord-vu') === '1'; } catch (e) { /* */ }
    if (accord() || horsCompte() || dejaVue || location.pathname === '/mesure/') return;
    var minuteur, depart = Date.now();
    // Jamais à l'arrivée : il faut avoir commencé à descendre la page, et s'arrêter un instant.
    function pause() {
      clearTimeout(minuteur);
      minuteur = setTimeout(function () {
        if (scrollY < innerHeight * .35 || Date.now() - depart < 2500 || genant()) return;
        removeEventListener('scroll', pause);
        try { sessionStorage.setItem('hf:accord-vu', '1'); } catch (e) { /* */ }
        poser();
      }, 900);
    }
    addEventListener('scroll', pause, { passive: true });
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
