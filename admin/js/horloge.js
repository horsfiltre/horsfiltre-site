// L'horloge à palettes : un objet en volume, sur lequel de vraies palettes tournent. L'image donne la matière, le texte reste du texte.
import { h } from './dom.js';
import { Palette } from './palettes.js';
import { dateParis, heureParis } from './paris.js';

const JOURS = ['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'], MOIS = ['JAN', 'FÉV', 'MAR', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEP', 'OCT', 'NOV', 'DÉC'];
// Où se trouve le tableau de l'image, vu par l'appareil qui l'a photographiée : sa taille, puis sa matrice de projection (trois lignes de quatre).
const TABLEAU = { l: 23, h: 16.2, m: [2.361111, -0.043578, -0.498097, 48.297928, 0, -2.983736, -0.240867, 47.403423, 0, -0.087156, -0.996195, 96.595856] };

export function creerHorloge() {
  const cases = Object.fromEntries(['jour', 'numero', 'mois', 'heures', 'minutes'].map((n) => [n, h('span', { class: `palette ${n}` })]));
  const plan = h('div', { class: 'plan' }, h('div', { class: 'rangee' }, cases.jour, cases.numero, cases.mois), h('div', { class: 'rangee' }, cases.heures, cases.minutes));
  const objet = h('div', { class: 'horloge-objet' }, h('img', { src: '/objets/horloge.webp', alt: '', width: 1200, height: 960 }), plan);
  const phrase = h('p', { class: 'invisible' }), el = h('div', { class: 'horloge' }, phrase, objet);
  plan.setAttribute('aria-hidden', 'true');
  const deux = (n) => String(n).padStart(2, '0'), P = {
    jour: new Palette(cases.jour, JOURS, 3), numero: new Palette(cases.numero, ['3', '12', '27', '8'], 2), mois: new Palette(cases.mois, MOIS, 3),
    heures: new Palette(cases.heures, ['04', '11', '17', '22'], 2), minutes: new Palette(cases.minutes, ['08', '23', '37', '51'], 2),
  };
  function placer() {
    const L = objet.clientWidth, H = objet.clientHeight, u = TABLEAU.l / 1000, M = TABLEAU.m;
    if (!L) return;
    const lignes = [0, 4, 8].map((i) => [M[i] * u, -M[i + 1] * u, -M[i] * TABLEAU.l / 2 + M[i + 1] * TABLEAU.h / 2 + M[i + 3]]), t = lignes[2][2];
    const X = lignes[0].map((v) => v * L / t), Y = lignes[1].map((v) => v * H / t), Z = lignes[2].map((v) => v / t);
    plan.style.transform = `matrix3d(${[X[0], Y[0], 0, Z[0], X[1], Y[1], 0, Z[1], 0, 0, 1, 0, X[2], Y[2], 0, Z[2]].map((v) => v.toFixed(8)).join()})`;
  }
  const regarder = new ResizeObserver(placer);
  return {
    el,
    demarrer(iso) {
      regarder.observe(objet); placer();
      const jour = dateParis(new Date(iso)), [, m, j] = jour.split('-').map(Number), [heures, minutes] = heureParis(iso).split(':');
      P.jour.vers(JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()]); P.numero.vers(String(j)); P.mois.vers(MOIS[m - 1]); P.heures.vers(deux(heures)); P.minutes.vers(deux(minutes), 5);
      phrase.textContent = `${j} ${MOIS[m - 1].toLowerCase()}, ${Number(heures)} h ${minutes}`;
    },
    arreter() { regarder.disconnect(); },
  };
}
