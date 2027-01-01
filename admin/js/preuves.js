// Une demande de l'offre à la fois, et sa preuve allumée sur la page. Le même écran chez le candidat et chez l'équipe.
import { h } from './dom.js';
import { POIDS } from './offre.js';

/** @param {{ liste: any[], f: any, repondre?: (reponses: { demande: string, texte: string }[]) => void, garde?: Record<string, string> }} o */
export function preuves({ liste, f, repondre, garde = {} }) {
  const carte = h('div', { class: 'demande', role: 'status' }), points = h('div', { class: 'reperesD', role: 'group', 'aria-label': 'Les demandes de l’offre' }), envoyer = h('button', { type: 'button', class: 'plein principal', onclick: () => repondre(liste.filter((x) => garde[x.demande]?.trim()).map((x) => ({ demande: x.demande, texte: garde[x.demande].trim() }))) }, 'Copier mes réponses pour Claude');
  const el = h('div', { class: 'preuves' }, points, carte, repondre ? envoyer : null), suivre = () => { envoyer.hidden = !liste.some((x) => garde[x.demande]?.trim()); };
  function aller(i) {
    const x = liste[i]; [...points.children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    const zone = !x.preuve && repondre ? h('textarea', { 'aria-label': x.question, maxlength: '600', placeholder: 'Oui : dites où, et le résultat.\nNon : laissez vide.', oninput: (e) => { garde[x.demande] = e.target.value; suivre(); } }) : null; if (zone) zone.value = garde[x.demande] ?? '';
    carte.replaceChildren(h('small', { class: x.preuve ? '' : 'sans' }, `${POIDS[x.poids]}${x.preuve ? '' : ', sans preuve'}`), h('h2', {}, x.demande), h('p', { class: 'mots' }, `« ${x.mots} »`), h('p', { class: 'question' }, x.preuve ?? x.question), ...(zone ? [zone] : []));
    f.allumer(x.marques, x.marques.length > 0); suivre();
  }
  points.append(...liste.map((x, i) => h('button', { type: 'button', class: x.preuve ? 'oui' : x.poids === 'indispensable' ? 'grave' : 'non', 'aria-pressed': 'false', 'aria-label': `${x.demande}, ${x.preuve ? 'preuve sur la page' : 'sans preuve'}`, onclick: () => aller(i) }, h('i', { 'aria-hidden': 'true' }))));
  // On commence par ce qui manque et qui compte ; sinon, par la première demande.
  const d = liste.findIndex((x) => !x.preuve && x.poids === 'indispensable');
  return { el, montrer: () => aller(d < 0 ? 0 : d) };
}
