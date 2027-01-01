// Le premier écran : ce dont le candidat a besoin maintenant. Pour l'instant, un seul moment : l'arrivée.
import { h } from '../../js/dom.js';
import { attendre, calme, entrer } from '../../js/gestes.js';
import { creerBadge } from '../../js/badge.js';

const MOTS = { alternance: 'Alternance', stage: 'Stage', cdi: 'Emploi, CDI', cdd: 'Emploi, CDD', freelance: 'Freelance', orientation: 'Orientation' };
const pose = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const apple = () => /iPhone|iPad/.test(navigator.userAgent);

export async function monter(el, ctx) {
  const d = await ctx.api('GET');
  const badge = creerBadge({ haut: MOTS[d.recherche] ?? 'Candidat', prenom: d.prenom, lignes: [['Avec vous', d.accompagnant], ['Accès', 'Les Coulisses']] });
  const suite = h('div', { class: 'pied' });
  const mots = h('div', { class: 'mots' }, h('h1', { tabindex: '-1' }, `${d.prenom}, vous y êtes.`), h('p', { class: 'sous' }, `${d.accompagnant} prépare votre première étape. Vous la trouverez ici.`), suite);
  if (!pose()) suite.append(h('button', { type: 'button', class: 'principal', onclick: poser }, 'Garder sur mon téléphone'));
  el.append(badge.el, mots);

  const feuille = h('dialog', { class: 'feuille', 'aria-labelledby': 'poser-titre' });
  el.append(feuille);
  function poser() {
    const etapes = apple() ? ['Touchez Partager, en bas de Safari.', 'Choisissez « Sur l’écran d’accueil ».', 'Touchez Ajouter.'] : ['Ouvrez le menu de votre navigateur.', 'Choisissez « Ajouter à l’écran d’accueil ».', 'Confirmez.'];
    const corps = h('div', { class: 'corps' }, h('h2', { id: 'poser-titre', tabindex: '-1' }, 'Trois gestes.'), h('ol', {}, etapes.map((t) => h('li', {}, t))), h('p', { class: 'sous' }, 'Les Coulisses s’ouvriront comme une application, même sans réseau.'), h('button', { type: 'button', class: 'principal', onclick: () => feuille.close() }, 'C’est fait'));
    feuille.replaceChildren(corps); feuille.showModal(); entrer(corps);
  }

  if (!calme()) { mots.classList.add('attend'); }
  (async () => { await Promise.race([badge.jouer(), attendre(1900)]); mots.classList.remove('attend'); if (!calme()) entrer(mots); })();
  return () => badge.fermer();
}
