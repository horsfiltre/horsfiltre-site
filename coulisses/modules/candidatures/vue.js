// Les candidatures : on en ajoute une en trois champs, on la fait avancer d'une touche.
import { h } from '../../js/dom.js';
import { entrer, vibrer } from '../../js/gestes.js';
import { creerObjet } from '../../js/objet.js';
import { ETAPES, leJour } from '../../js/mots.js';

export async function monter(el, ctx) {
  let objet, tout = (await ctx.api('GET')).candidatures;
  const zone = h('div', { class: 'tout' }), feuille = h('dialog', { class: 'feuille', 'aria-labelledby': 'cand-titre' });
  el.append(zone, feuille);
  const ouvrir = (...contenu) => { const c = h('div', {}, ...contenu); feuille.replaceChildren(c); if (!feuille.open) feuille.showModal(); entrer(c); };

  function dessiner() {
    objet?.fermer(); objet = undefined;
    zone.classList.toggle('vide', !tout.length);
    if (!tout.length) { objet = creerObjet('telephone', 31, 22); objet.jouer(); }
    zone.replaceChildren(...(objet ? [objet.el] : []), h('h1', { tabindex: '-1' }, tout.length ? 'Vos candidatures.' : 'Bientôt, ça va sonner.'),
      h('p', { class: 'sous' }, tout.length ? 'Touchez-en une pour la faire avancer.' : 'Ajoutez vos candidatures. Le jour de l’appel, vous saurez tout de suite qui c’est.'),
      h('button', { type: 'button', class: 'principal', onclick: ajouter }, 'Ajouter'),
      h('div', { class: 'cartes' }, tout.map((c) => h('button', { type: 'button', class: `carte ${c.etape}`, onclick: () => avancer(c) }, h('b', {}, c.entreprise), h('span', {}, c.poste), h('em', {}, `${ETAPES[c.etape]}, le ${leJour(c.bougeLe)}`)))));
  }

  function ajouter() {
    const entreprise = h('input', { id: 'c-e', maxlength: '80', autocomplete: 'organization', required: true }), poste = h('input', { id: 'c-p', maxlength: '120', autocomplete: 'off', required: true }), lien = h('input', { id: 'c-l', type: 'url', inputmode: 'url', autocomplete: 'off', placeholder: 'https://' });
    const err = h('p', { class: 'faute', role: 'alert' }), bouton = h('button', { class: 'principal' }, 'Ajouter');
    ouvrir(h('h2', { id: 'cand-titre', tabindex: '-1' }, 'Vous avez postulé où ?'), h('form', { novalidate: true, async onsubmit(e) {
      e.preventDefault(); bouton.disabled = true; err.textContent = '';
      try { tout = [await ctx.api('POST', '', { entreprise: entreprise.value, poste: poste.value, lien: lien.value }), ...tout]; vibrer([8, 30, 14]); feuille.close(); dessiner(); ctx.annoncer(`${entreprise.value} est ajoutée.`); } catch (x) { err.textContent = x.message; } finally { bouton.disabled = false; }
    } }, h('label', { for: 'c-e' }, 'Entreprise'), entreprise, h('label', { for: 'c-p' }, 'Poste'), poste, h('label', { for: 'c-l' }, 'Lien de l’offre, si vous l’avez'), lien, err, bouton), h('button', { type: 'button', class: 'lien large', onclick: () => feuille.close() }, 'Annuler'));
    entreprise.focus({ preventScroll: true });
  }

  function avancer(c) {
    const err = h('p', { class: 'faute', role: 'alert' });
    ouvrir(h('h2', { id: 'cand-titre', tabindex: '-1' }, `${c.entreprise}.`), h('p', { class: 'sous' }, 'Où en êtes-vous ?'),
      h('div', { class: 'etapes' }, Object.entries(ETAPES).map(([etape, nom]) => h('button', { type: 'button', 'aria-pressed': String(etape === c.etape), async onclick() {
        if (etape === c.etape) { feuille.close(); return; }
        try { const r = await ctx.api('PUT', '/etape', { id: c.id, etape, version: c.version }); tout = [r, ...tout.filter((x) => x.id !== c.id)]; vibrer([8, 30, 14]); feuille.close(); dessiner(); ctx.annoncer(`${c.entreprise} : ${nom}.`); } catch (x) { err.textContent = x.message; }
      } }, nom))), err,
      c.lien ? h('a', { class: 'lien large voir', href: c.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Revoir l’offre') : null, h('button', { type: 'button', class: 'lien large', onclick: () => feuille.close() }, 'Fermer'));
  }

  dessiner(); entrer(zone);
  return () => objet?.fermer();
}
