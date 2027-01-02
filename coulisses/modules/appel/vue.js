// « Qui vous appelle ? » Un RH est au bout du fil : deux touches, et la bonne phrase est allumée.
import { h } from '../../js/dom.js';
import { drap } from '../../js/etoffe.js';
import { vibrer } from '../../js/gestes.js';
import { affiche, bouton, courrier, lecteur, titre } from '../../js/pieces.js';
import { ETAPES, correspond } from '../../js/mots.js';

const RECHERCHE_DES = 7, PAGES = [['patch', 'Patch'], ['cv', 'CV'], ['lettre', 'Lettre']];
/** L'appel arrive avant le patch : de quoi gagner une heure, sans rien perdre. */
const SECOURS = 'Dites ceci\nMerci de m’appeler. Je suis en déplacement. Puis-je vous rappeler dans une heure ?\n\nAvant de raccrocher\n(Notez son nom, son numéro et l’heure convenue.)\nQuel est votre numéro ? Et votre nom ?';

export function ouvrir(ctx, { candidatures }) {
  if (!candidatures.length) {
    ctx.ouvrir('Qui vous appelle ?', [drap(5, 'Ajouter', 'fond vif'), h('div', { class: 'grandT' }, titre('Personne, pour l’instant.'), h('p', {}, 'Ajoutez vos candidatures. Le jour où ça sonne, tout sera ici.'), bouton('D’accord', () => ctx.fermer()))]);
    return;
  }
  const rangs = candidatures.map((c) => ({ c, el: affiche(c.etoffe, c.entreprise, ETAPES[c.etape], (el) => fiche(ctx, c, el)) })), rien = h('p', { class: 'vide', role: 'status' });
  const filtrer = (v) => { const vus = rangs.filter((r) => { const oui = correspond(r.c.entreprise, v); r.el.hidden = !oui; return oui; }); rien.textContent = vus.length ? '' : 'Aucune entreprise à ce nom.'; rien.hidden = vus.length > 0; return vus; };
  const champ = candidatures.length >= RECHERCHE_DES ? h('input', { class: 'chercher', type: 'search', placeholder: 'Les premières lettres', 'aria-label': 'Chercher une entreprise', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', oninput: (e) => filtrer(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') { const [un] = filtrer(e.target.value); if (un) { e.target.blur(); fiche(ctx, un.c, un.el); } } } }) : null;
  rien.hidden = true;
  ctx.ouvrir('Qui vous appelle ?', [h('h1', { class: 'titre', tabindex: '-1' }, 'Qui vous appelle ?'), champ, rien, h('div', { class: 'grilleA' }, rangs.map((r) => r.el))]);
}

function fiche(ctx, c, depuis) {
  const zone = h('div', { class: 'zone' });
  const onglets = h('div', { class: 'onglets', role: 'group', 'aria-label': 'Documents' }, PAGES.map(([cle, nom]) => h('button', { type: 'button', onclick: () => { vibrer(6); montrer(cle); } }, nom)));
  const attend = (t) => h('div', { class: 'feuille' }, h('div', { class: 'papier' }, h('h2', {}, t)));
  // Le CV se prépare dès l'ouverture : quand on le demande, il est déjà là.
  let page, rate = false, ici = ''; const cv = c.cv ? Promise.resolve(ctx.demander('cv', 'page', c.cv)).then((el) => { page = el; rate = !el; }, () => { rate = true; }).then(() => { if (ici === 'cv') montrer('cv'); }) : null;
  function montrer(cle) {
    ici = cle;
    [...onglets.children].forEach((b, i) => { const ici = PAGES[i][0] === cle; b.classList.toggle('ici', ici); b.setAttribute('aria-pressed', String(ici)); });
    const t = c.documents[cle];
    zone.replaceChildren(...(cle === 'patch' ? lecteur(t || SECOURS) : cle === 'cv' ? [page ? h('div', { class: 'feuille' }, page) : attend(rate ? 'Votre CV ne s’affiche pas.' : cv ? 'Votre CV arrive.' : 'Pas encore de CV pour celle-ci.')] : [t ? h('div', { class: 'feuille' }, courrier(t)) : attend('Pas de lettre pour celle-ci.')]));
  }
  // L'écran ne s'éteint pas pendant qu'on parle.
  let verrou;
  const veiller = async () => { try { verrou = await navigator.wakeLock?.request('screen'); } catch { /* le téléphone refuse : rien de grave */ } };
  const revenir = () => { if (!document.hidden) veiller(); };
  document.addEventListener('visibilitychange', revenir);
  ctx.ouvrir(c.entreprise, [drap(c.etoffe, c.entreprise, 'fond'), h('div', { class: 'dire' }, h('h1', { class: 'qui', tabindex: '-1' }, c.entreprise), zone, onglets)], { depuis, enFermant: () => { document.removeEventListener('visibilitychange', revenir); verrou?.release().catch(() => {}); } });
  montrer('patch'); veiller();
}
