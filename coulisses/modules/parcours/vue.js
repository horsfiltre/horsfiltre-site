// L'accompagnement : ce qui bloquait, où l'on en est, le paiement, et le jour de la signature.
import { h } from '../../js/dom.js';
import { calme } from '../../js/gestes.js';
import { carte, scene, titre } from '../../js/pieces.js';
import { leJour } from '../../js/mots.js';

const s = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const points = (d) => d.bloquait.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => l.split('>').map((x) => x.trim()));
const PAYE = { a_venir: ['Rien à payer aujourd’hui.', '50 €, à venir', 'À la réception de votre premier CV.'], attendu: ['50 € à régler.', '50 €, par virement', 'Votre premier CV est là.'], recu: ['Rien à payer aujourd’hui.', '50 €, reçus', 'Merci. Tout est en ordre.'] };
const SOLDE = { sans_objet: ['Le reste, si vous signez', '15 % de votre premier salaire brut mensuel, 350 € au plus.'], attendu: ['Le reste, à régler', '15 % de votre premier salaire brut mensuel, 350 € au plus.'], recu: ['Le reste, reçu', 'Merci. Vous ne devez plus rien.'] };

export const affiches = (ctx, d) => (d.signature ? [{ rang: 0, haut: d.signature.entreprise, titre: 'C’est signé.', texte: `Bravo ${ctx.moi.prenom}. Tout le monde ici est heureux pour vous.`, bouton: 'Revoir le chemin', etoffe: 4, nom: 'C’est signé', geste: () => progres(ctx, d) }] : []);
export const etage = (ctx, d) => ({ titre: 'Votre accompagnement', cartes: [
  points(d).length ? carte(1, 'Ce qui bloquait', `${s(points(d).length, 'point')}, trouvé${points(d).length > 1 ? 's' : ''} ensemble`, () => bloquait(ctx, d)) : null,
  d.candidatures ? carte(2, 'Où vous en êtes', `${s(d.reponses.length, 'réponse')}, ${s(d.entretiens.length, 'entretien')}`, () => progres(ctx, d)) : null,
  carte(5, 'Le paiement', PAYE[d.acompte][0].replace(/\.$/, ''), () => paiement(ctx, d)),
].filter(Boolean) });

const lignes = (l) => h('div', { class: 'lignesP' }, l.map(([a, b]) => h('div', {}, h('b', {}, a), b ? h('em', {}, b) : null)));
const bloquait = (ctx, d) => ctx.ouvrir('Ce qui bloquait', scene(1, 'Ce qui bloquait', titre('Ce qui bloquait.'), h('p', {}, 'Trouvé ensemble, au premier échange.'), lignes(points(d))));
const paiement = (ctx, d) => ctx.ouvrir('Le paiement', scene(5, 'Le paiement', titre(d.solde === 'attendu' ? 'Le reste à régler.' : PAYE[d.acompte][0]), lignes([PAYE[d.acompte].slice(1), SOLDE[d.solde]])));

const NS = 'http://www.w3.org/2000/svg', svg = (nom, a, texte) => { const e = document.createElementNS(NS, nom); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (texte !== undefined) e.textContent = texte; return e; };
function progres(ctx, d) {
  const passes = d.entretiens.filter((x) => Date.parse(x) <= Date.now()), R = d.reponses, t0 = Date.parse(d.depuis ?? R[0] ?? new Date()), t1 = Math.max(Date.now(), t0 + 86_400_000), max = Math.max(2, R.length, passes.length);
  const x = (t) => 20 + Math.max(0, Math.min(1, (Date.parse(t) - t0) / (t1 - t0))) * 296, y = (n) => 130 - n / max * 110;
  const trace = (l) => `M20 ${y(0)}${l.map((t, i) => `H${x(t).toFixed(1)}V${y(i + 1).toFixed(1)}`).join('')}H316`;
  const dessin = svg('svg', { viewBox: '0 0 360 156', role: 'img', 'aria-label': `${s(R.length, 'réponse')} et ${s(passes.length, 'entretien')} depuis le ${leJour(new Date(t0).toISOString())}` });
  dessin.append(svg('path', { d: 'M20 130H316', stroke: 'rgb(255 255 255 / .25)' }));
  // Deux courbes au même niveau : on décale à peine la seconde, pour que les deux se voient.
  const egal = R.length === passes.length;
  for (const [l, couleur, dy] of [[R, '#fff', egal ? -2 : 0], [passes, '#f2b36b', egal ? 2 : 0]]) {
    const g = svg('g', { transform: `translate(0 ${dy})` }), p = svg('path', { d: trace(l), fill: 'none', stroke: couleur, 'stroke-width': 2.5, 'stroke-linejoin': 'round', pathLength: 1 });
    g.append(p, svg('circle', { cx: 316, cy: y(l.length), r: 5, fill: couleur })); dessin.append(g);
    if (!calme()) { p.style.strokeDasharray = '1'; p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1300, easing: 'cubic-bezier(.3,0,.1,1)', fill: 'both' }); }
  }
  dessin.append(svg('text', { x: 20, y: 150 }, leJour(new Date(t0).toISOString())), svg('text', { x: 316, y: 150, 'text-anchor': 'end' }, 'aujourd’hui'));
  const pastille = (c) => { const i = h('i'); i.style.background = c; return i; }, chiffre = (n, mot, c) => h('div', {}, h('b', {}, n), h('span', {}, pastille(c), n > 1 ? `${mot}s` : mot));
  ctx.ouvrir('Où vous en êtes', scene(2, 'Où vous en êtes', titre(d.signature ? 'C’est signé.' : R.length ? 'Ça avance.' : 'C’est parti.'), h('p', {}, `${s(d.candidatures, 'candidature')} envoyée${d.candidatures > 1 ? 's' : ''}.`), h('div', { class: 'chiffres' }, chiffre(R.length, 'réponse', '#fff'), chiffre(passes.length, 'entretien', '#f2b36b')), h('div', { class: 'courbe' }, dessin)));
}
