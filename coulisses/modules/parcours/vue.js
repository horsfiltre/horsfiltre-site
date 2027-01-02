// L'accompagnement : ce qui bloquait, où l'on en est, le paiement, et le jour de la signature.
import { h } from '../../js/dom.js';
import { calme } from '../../js/gestes.js';
import { carte, scene, titre } from '../../js/pieces.js';
import { leJour } from '../../js/mots.js';
import { bilan, chiffres, phraseCalme, phraseEnvois, resume, titreBilan } from '../../js/bilan.js';

const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const points = (d) => d.bloquait.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('>').map((x) => x.trim()));
const PAYE = { a_venir: ['Rien à payer aujourd’hui.', '50 €, à venir', 'À la réception de votre premier CV.'], attendu: ['50 € à régler.', '50 €, par virement', 'Votre premier CV est là.'], recu: ['Rien à payer aujourd’hui.', '50 €, reçus', 'Merci.'] };
const SOLDE = { sans_objet: ['Le reste, si vous signez', '15 % de votre premier salaire brut mensuel, 350 € au plus.'], attendu: ['Le reste, à régler', '15 % de votre premier salaire brut mensuel, 350 € au plus.'], recu: ['Le reste, reçu', 'Merci.'] };
/** La carte et l'écran disent la même chose : ce qui est à régler passe devant. Une fois signé, « si vous signez » n'a plus de sens. */
const titrePaiement = (d) => (d.solde !== 'attendu' ? PAYE[d.acompte][0] : d.acompte === 'attendu' ? '50 € et le reste à régler.' : 'Le reste à régler.');
const lignesPaiement = (d) => [PAYE[d.acompte].slice(1), d.signature && d.solde === 'sans_objet' ? ['Le reste, à venir', SOLDE.sans_objet[1]] : d.acompte === 'recu' && d.solde === 'recu' ? [SOLDE.recu[0], 'Merci. Vous ne devez plus rien.'] : SOLDE[d.solde]];

export const affiches = (ctx, d) => (d.signature ? [{ rang: 0, haut: d.signature.entreprise, titre: 'C’est signé.', texte: `Bravo ${ctx.moi.prenom}. Tout le monde ici est heureux pour vous.`, bouton: 'Revoir le chemin', etoffe: 4, nom: 'C’est signé', geste: () => progres(ctx, d) }] : []);
/** Un jour sans rien à faire, l'accueil dit où l'on en est, avec les mêmes nombres. */
export const point = (ctx, d) => { const b = bilan(d); return b.candidatures ? { texte: phraseCalme(b) } : { vide: true, texte: 'Ajoutez votre première candidature.' }; };
export const etage = (ctx, d) => ({ titre: 'Votre accompagnement', cartes: [
  points(d).length ? carte(1, 'Ce qui bloquait', `${s(points(d).length, 'point')}, trouvé${points(d).length > 1 ? 's' : ''} ensemble`, () => bloquait(ctx, d)) : null,
  d.candidatures ? carte(2, 'Où vous en êtes', resume(bilan(d)), () => progres(ctx, d)) : null,
  carte(5, 'Le paiement', titrePaiement(d).replace(/\.$/, ''), () => paiement(ctx, d)),
].filter(Boolean) });

const lignes = (l) => h('div', { class: 'lignesP' }, l.map(([a, b]) => h('div', {}, h('b', {}, a), b ? h('em', {}, b) : null)));
const bloquait = (ctx, d) => ctx.ouvrir('Ce qui bloquait', scene(1, 'Ce qui bloquait', titre('Ce qui bloquait.'), h('p', {}, 'Trouvé ensemble.'), lignes(points(d))));
const paiement = (ctx, d) => ctx.ouvrir('Le paiement', scene(5, 'Le paiement', titre(titrePaiement(d)), lignes(lignesPaiement(d))));

const NS = 'http://www.w3.org/2000/svg', svg = (nom, a, texte) => { const e = document.createElementNS(NS, nom); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (texte !== undefined) e.textContent = texte; return e; };
const COULEURS = { interesses: '#fff', entretiens: '#8fc0ee' };
function progres(ctx, d) {
  const b = bilan(d), C = chiffres(b), passes = b.passes, R = b.interesses, t0 = Date.parse(d.depuis ?? R[0] ?? new Date()), t1 = Math.max(Date.now(), t0 + 86_400_000), max = Math.max(2, R.length, passes.length);
  const x = (t) => 20 + Math.max(0, Math.min(1, (Date.parse(t) - t0) / (t1 - t0))) * 296, y = (n) => 130 - n / max * 110;
  const trace = (l) => `M20 ${y(0)}${l.map((t, i) => `H${x(t).toFixed(1)}V${y(i + 1).toFixed(1)}`).join('')}H316`;
  const dessin = svg('svg', { viewBox: '0 0 360 156', role: 'img', 'aria-label': `${[R.length ? s(R.length, 'intéressé') : '', passes.length ? `${s(passes.length, 'entretien')} passé${passes.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' et ')}, depuis le ${leJour(new Date(t0).toISOString())}` });
  dessin.append(svg('path', { d: 'M20 130H316', stroke: 'rgb(255 255 255 / .25)' }));
  // Deux courbes au même niveau : on décale à peine la seconde, pour que les deux se voient.
  const egal = R.length === passes.length;
  for (const [l, couleur, dy] of [[R, COULEURS.interesses, egal ? -2 : 0], [passes, COULEURS.entretiens, egal ? 2 : 0]].filter(([l]) => l.length)) {
    const g = svg('g', { transform: `translate(0 ${dy})` }), p = svg('path', { d: trace(l), fill: 'none', stroke: couleur, 'stroke-width': 2.5, 'stroke-linejoin': 'round', pathLength: 1 });
    g.append(p, svg('circle', { cx: 316, cy: y(l.length), r: 5, fill: couleur })); dessin.append(g);
    if (!calme()) { p.style.strokeDasharray = '1'; p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1300, easing: 'cubic-bezier(.3,0,.1,1)', fill: 'both' }); }
  }
  dessin.append(svg('text', { x: 20, y: 150 }, leJour(new Date(t0).toISOString())), svg('text', { x: 316, y: 150, 'text-anchor': 'end' }, 'aujourd’hui'));
  const pastille = (c) => { const i = h('i'); i.style.background = c; return i; };
  ctx.ouvrir('Où vous en êtes', scene(2, 'Où vous en êtes', titre(titreBilan(b)), h('p', {}, phraseEnvois(b)),
    // Un zéro ne s'affiche pas en grand, et une courbe plate ne dit rien : on ne montre que ce qui existe.
    C.length ? h('div', { class: 'chiffres' }, C.map((x) => h('div', {}, h('b', {}, x.n), h('span', {}, pastille(COULEURS[x.cle]), x.mot)))) : null, R.length || passes.length ? h('div', { class: 'courbe' }, dessin) : null));
}
