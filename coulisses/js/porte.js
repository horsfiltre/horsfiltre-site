// La porte : un rideau fermé. Une adresse, un code, puis un regard les fois suivantes ; et le rideau s'ouvre.
import { h } from './dom.js';
import { atelier, BLEU, tissu } from './etoffe.js';
import { attendre, calme, memoire, vibrer } from './gestes.js';
import { clePossible, creerCle, presenterCle } from './cle.js';
import { tourner } from './pieces.js';

const LONGUEUR = 8, DUREE = 1500, souvenir = memoire('porte');

export function creerRideau() {
  const toile = h('canvas', { 'aria-hidden': 'true' }), seuil = h('div', { class: 'seuil', role: 'region', 'aria-label': 'Entrée' }), el = h('div', { class: 'rideau' }, toile, seuil), peindre = atelier(toile), etoffe = tissu(BLEU, 'Les Coulisses');
  const large = () => innerWidth > innerHeight, plis = () => (large() ? 3.1 : 4.2);
  const taille = () => { const d = Math.min(devicePixelRatio || 1, 1.5); toile.width = Math.round(innerWidth * d); toile.height = Math.round(innerHeight * d); peindre?.(etoffe, 0, 0, plis()); };
  addEventListener('resize', taille);
  const partir = () => { removeEventListener('resize', taille); el.remove(); };
  return {
    el, seuil, enlever: partir,
    fermer() { document.body.append(el); taille(); },
    ouvrir(scene) {
      el.classList.add('part'); vibrer([10, 40, 16]);
      if (calme() || !peindre) { partir(); return Promise.resolve(); }
      removeEventListener('resize', taille);
      scene.animate([{ transform: 'scale(1.07)', filter: 'brightness(.35)' }, { transform: 'none', filter: 'none' }], { duration: DUREE + 150, easing: 'cubic-bezier(.3,0,.1,1)' });
      return new Promise((ok) => {
        const t0 = performance.now(), z = plis();
        const pas = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / DUREE)), k = p < .5 ? 8 * p ** 4 : 1 - ((-2 * p + 2) ** 4) / 2; peindre(etoffe, Math.max(.002, k * 1.18), (t - t0) / 1000, z); if (p < 1) requestAnimationFrame(pas); else { partir(); ok(); } };
        requestAnimationFrame(pas);
        setTimeout(() => { partir(); ok(); }, DUREE + 2500); // un onglet en arrière-plan ne reste pas derrière le rideau
      });
    },
  };
}

/** `mot` : pourquoi la porte s'est refermée, quand ce n'est pas la personne qui l'a voulu. */
export function ouvrirPorte(zone, { api, annoncer, mot }) {
  return new Promise((entree) => {
    let email = souvenir.lire('email') ?? '', defi = '';
    const erreur = () => h('p', { class: 'erreur', role: 'alert', id: 'err' }), titre = (t) => h('h1', { tabindex: '-1' }, t), lien = (t, f) => h('button', { type: 'button', class: 'lien', onclick: f }, t);
    const demander = async () => { ({ defi } = await api('POST', '/connexion', { email, avec: 'code' })); };
    async function occuper(bouton, err, faire) {
      bouton.disabled = true; err.textContent = '';
      try { await faire(); } catch (e) { err.textContent = e.message; vibrer([20, 60, 20]); } finally { bouton.disabled = false; }
    }

    function adresse() {
      const champ = h('input', { id: 'email', type: 'email', name: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', required: true, placeholder: 'Votre e-mail', value: email, 'aria-label': 'Votre e-mail', 'aria-describedby': 'err' });
      const err = erreur(), bouton = h('button', { class: 'plein' }, 'Recevoir mon code');
      tourner(zone, titre('Les Coulisses'), h('p', {}, mot ?? 'Votre espace de candidat.'), h('form', { novalidate: true, onsubmit: (e) => { e.preventDefault(); email = champ.value.trim(); if (!champ.validity.valid || !email) { err.textContent = 'Indiquez votre adresse e-mail.'; champ.focus(); return; } occuper(bouton, err, async () => { await demander(); code(); }); } }, champ, err, bouton));
    }

    function code() {
      const champ = h('input', { id: 'code', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: String(LONGUEUR + 2), placeholder: '········', 'aria-label': 'Le code reçu par e-mail, huit chiffres', 'aria-describedby': 'err' }), err = erreur();
      let occupe = false;
      champ.addEventListener('input', async () => {
        const v = champ.value.replace(/\D/g, '').slice(0, LONGUEUR);
        if (champ.value !== v) champ.value = v;
        err.textContent = '';
        if (v.length < LONGUEUR || occupe) return;
        occupe = true; champ.readOnly = true;
        try {
          const r = await api('POST', '/entree', { defi, code: v });
          souvenir.ecrire('email', email); vibrer([8, 40, 20]); champ.blur(); await attendre(250);
          if (!r.cle && await clePossible()) regard(r); else entree(r);
        } catch (e) { err.textContent = e.message; vibrer([20, 60, 20]); champ.value = ''; champ.readOnly = false; occupe = false; champ.focus(); }
      });
      const renvoyer = lien('Renvoyer un code', () => occuper(renvoyer, err, async () => { await demander(); annoncer('Un nouveau code est demandé.'); renvoyer.textContent = 'C’est demandé'; setTimeout(() => { renvoyer.textContent = 'Renvoyer un code'; }, 6000); }));
      tourner(zone, titre('Votre code.'), h('p', {}, 'Huit chiffres, envoyés si cette adresse a un accès : ', h('b', {}, email), '.'), h('form', { onsubmit: (e) => e.preventDefault() }, champ, err), h('div', { class: 'deux' }, renvoyer, lien('Changer d’adresse', adresse)));
      champ.focus({ preventScroll: true });
    }

    function regard(r) {
      const err = erreur(), oui = h('button', { type: 'button', class: 'plein' }, 'Activer');
      oui.addEventListener('click', () => occuper(oui, err, async () => {
        try {
          const { options } = await api('POST', '/cle/preparation', {});
          await api('POST', '/cle', { cle: await creerCle(options) });
          souvenir.ecrire('cle', true); entree({ ...r, cle: true });
        } catch (e) { if (e.name === 'NotAllowedError') throw new Error('Rien n’a changé. Vous pouvez réessayer, ou passer.'); throw e.statut === undefined ? new Error('Ce téléphone n’a pas pu le faire. Vous pouvez passer.') : e; }
      }));
      tourner(zone, titre('Ensuite, un regard suffit.'), h('p', {}, 'Face ID, ou votre empreinte. Votre visage ne quitte jamais votre téléphone.'), err, oui, lien('Plus tard', () => entree(r)));
    }

    /** Cet appareil a déjà une clé : on la demande d'un geste. Si elle manque, le code reste toujours possible. */
    function retour() {
      const err = erreur(), oui = h('button', { type: 'button', class: 'plein' }, 'Entrer');
      oui.addEventListener('click', () => occuper(oui, err, async () => {
        const d = await api('POST', '/connexion', { email, avec: 'cle' });
        if (!d.cle) { souvenir.oublier('cle'); await demander(); code(); return; }
        let cle;
        try { cle = await presenterCle(d.cle); } catch { throw new Error('Votre téléphone n’a pas répondu. Réessayez, ou recevez un code.'); }
        entree(await api('POST', '/entree', { defi: d.defi, cle }));
      }));
      tourner(zone, titre('Les Coulisses'), h('p', {}, mot ?? 'Votre espace de candidat.'), err, oui, lien('Recevoir un code', () => { souvenir.oublier('cle'); adresse(); }));
    }

    if (email && souvenir.lire('cle')) retour(); else adresse();
  });
}
