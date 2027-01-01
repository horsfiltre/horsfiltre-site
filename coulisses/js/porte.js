// La porte : une adresse, un code qui tourne sur l'afficheur, puis un regard les fois suivantes.
import { h } from './dom.js';
import { Palette } from './palettes.js';
import { attendre, entrer, memoire, vibrer } from './gestes.js';
import { clePossible, creerCle, presenterCle } from './cle.js';
import { preparerBadge } from './badge.js';

const LONGUEUR = 8;
const souvenir = memoire('porte');

export function ouvrirPorte(scene, { api, annoncer }) {
  return new Promise((entree) => {
    let email = souvenir.lire('email') ?? '', defi = '';
    const erreur = () => h('p', { class: 'erreur', role: 'alert' });
    const montrer = (classe, ...contenu) => {
      const p = h('section', { class: `porte ${classe}` }, ...contenu);
      scene.replaceChildren(p); entrer(p); scrollTo(0, 0);
      p.querySelector('h1').focus({ preventScroll: true });
      return p;
    };
    const titre = (...t) => h('h1', { tabindex: '-1' }, ...t);

    const demander = async () => { ({ defi } = await api('POST', '/connexion', { email, avec: 'code' })); };
    async function occuper(bouton, err, faire) {
      bouton.disabled = true; err.textContent = '';
      try { await faire(); } catch (e) { err.textContent = e.message; vibrer([20, 60, 20]); } finally { bouton.disabled = false; }
    }

    function adresse() {
      const champ = h('input', { id: 'email', type: 'email', name: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'vous@exemple.fr', value: email, 'aria-describedby': 'err' });
      const err = erreur(); err.id = 'err';
      const bouton = h('button', { class: 'principal' }, 'Recevoir mon code');
      montrer('adresse', grille(), h('div', { class: 'mots' }, titre('Les Coulisses.'), h('p', { class: 'sous' }, 'L’entrée des candidats.')),
        h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); email = champ.value.trim(); if (!champ.validity.valid || !email) { err.textContent = 'Indiquez votre adresse e-mail.'; champ.focus(); return; } occuper(bouton, err, async () => { await demander(); code(); }); } },
          h('label', { for: 'email' }, 'Votre e-mail'), champ, err, bouton));
    }

    function code() {
      const tuiles = Array.from({ length: LONGUEUR }, () => h('span', { class: 'palette', 'aria-hidden': 'true' }));
      const pal = tuiles.map((t) => new Palette(t, ['3', '7', '1', '9', '4'], 1));
      const champ = h('input', { id: 'code', class: 'cache', inputmode: 'numeric', autocomplete: 'one-time-code', pattern: '[0-9]*', maxlength: String(LONGUEUR + 2), 'aria-label': 'Le code reçu par e-mail, huit chiffres' });
      const err = erreur(), renvoyer = h('button', { type: 'button', class: 'lien' }, 'Renvoyer un code');
      const tableau = h('label', { class: 'tableau' }, champ, h('span', { class: 'chiffres' }, tuiles));
      let occupe = false;
      const ecrire = async () => {
        const v = champ.value.replace(/\D/g, '').slice(0, LONGUEUR);
        if (champ.value !== v) champ.value = v;
        err.textContent = '';
        pal.forEach((p, i) => p.vers(v[i] ?? ' ', v[i] && v.length === LONGUEUR && i > 1 ? 3 : 1));
        tuiles.forEach((t, i) => t.classList.toggle('ici', i === v.length));
        if (v.length < LONGUEUR || occupe) return;
        occupe = true; champ.readOnly = true; tableau.classList.add('juge');
        try {
          const [r] = await Promise.all([api('POST', '/entree', { defi, code: v }), attendre(900)]);
          souvenir.ecrire('email', email); preparerBadge(); vibrer([8, 40, 20]); tableau.classList.add('juste');
          await attendre(650);
          if (!r.cle && await clePossible()) regard(r); else entree(r);
        } catch (e) {
          tableau.classList.remove('juge'); tableau.classList.add('faux'); vibrer([20, 60, 20]);
          err.textContent = e.message; champ.value = ''; champ.readOnly = false; occupe = false;
          pal.forEach((p) => p.vers(' ', 1)); tuiles.forEach((t, i) => t.classList.toggle('ici', i === 0)); champ.focus();
          setTimeout(() => tableau.classList.remove('faux'), 600);
        }
      };
      champ.addEventListener('input', ecrire);
      renvoyer.addEventListener('click', () => occuper(renvoyer, err, async () => { await demander(); annoncer('Un nouveau code est parti.'); renvoyer.textContent = 'C’est parti'; setTimeout(() => { renvoyer.textContent = 'Renvoyer un code'; }, 6000); }));
      montrer('code', h('div', { class: 'mots' }, titre('Huit chiffres, et vous y êtes.'), h('p', { class: 'sous' }, 'Le code vient de partir vers ', h('b', {}, email), '.')), tableau, err,
        h('div', { class: 'deux' }, renvoyer, h('button', { type: 'button', class: 'lien', onclick: adresse }, 'Changer d’adresse')));
      ecrire(); champ.focus({ preventScroll: true });
    }

    function regard(r) {
      const err = erreur(), oui = h('button', { type: 'button', class: 'principal' }, 'Activer');
      oui.addEventListener('click', () => occuper(oui, err, async () => {
        try {
          const { options } = await api('POST', '/cle/preparation', {});
          await api('POST', '/cle', { cle: await creerCle(options) });
          souvenir.ecrire('cle', true); entree({ ...r, cle: true });
        } catch (e) { if (e.name === 'NotAllowedError') throw new Error('Rien n’a changé. Vous pouvez réessayer, ou passer.'); throw e.statut === undefined ? new Error('Ce téléphone n’a pas pu le faire. Vous pouvez passer.') : e; }
      }));
      montrer('regard', oeil(), h('div', { class: 'mots' }, titre('La prochaine fois, un regard suffit.'), h('p', { class: 'sous' }, 'Face ID, ou votre empreinte. Votre visage ne quitte jamais votre téléphone.')),
        h('div', { class: 'bas' }, err, oui, h('button', { type: 'button', class: 'lien', onclick: () => entree(r) }, 'Plus tard')));
    }

    /** Cet appareil a déjà une clé : on la demande d'un geste. Si elle manque, le code reste toujours possible. */
    function retour() {
      const err = erreur(), oui = h('button', { type: 'button', class: 'principal' }, 'Entrer');
      oui.addEventListener('click', () => occuper(oui, err, async () => {
        const d = await api('POST', '/connexion', { email, avec: 'cle' });
        if (!d.cle) { souvenir.oublier('cle'); await demander(); code(); return; }
        let cle;
        try { cle = await presenterCle(d.cle); } catch { throw new Error('Votre téléphone n’a pas répondu. Réessayez, ou recevez un code.'); }
        const r = await api('POST', '/entree', { defi: d.defi, cle });
        preparerBadge(); entree(r);
      }));
      montrer('regard', oeil(), h('div', { class: 'mots' }, titre('Vous revoilà.'), h('p', { class: 'sous' }, email)),
        h('div', { class: 'bas' }, err, oui, h('button', { type: 'button', class: 'lien', onclick: () => { souvenir.oublier('cle'); adresse(); } }, 'Recevoir un code')));
    }

    if (email && souvenir.lire('cle')) retour(); else adresse();
  });
}

const grille = () => h('div', { class: 'grille', 'aria-hidden': 'true' }, Array.from({ length: 9 }, () => h('i')));
function oeil() {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 120 120'); s.setAttribute('class', 'oeil'); s.setAttribute('aria-hidden', 'true');
  for (const d of ['M8 36V24A16 16 0 0 1 24 8H36', 'M84 8H96A16 16 0 0 1 112 24V36', 'M112 84V96A16 16 0 0 1 96 112H84', 'M36 112H24A16 16 0 0 1 8 96V84', 'M42 44V54', 'M78 44V54', 'M42 76A26 26 0 0 0 78 76']) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('pathLength', '1'); s.append(p); }
  return s;
}
