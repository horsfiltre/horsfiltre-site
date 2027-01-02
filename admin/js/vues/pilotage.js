import { h } from '../dom.js';
import { creerHorloge } from '../horloge.js';
import { RECHERCHES, dateCourte } from '../mots.js';
import { chiffre, duree, legendePassage, nomsCibles, pluriel, tauxAffiche } from '../mots-pilotage.js';
import { heureTexte } from '../paris.js';
import { monter as monterPlateforme } from './plateforme.js';

const RELIRE_MS = 5 * 60_000;
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const pourcent = (x) => (x.sur ? Math.min(100, (x.restent / x.sur) * 100) : 0);

/** `#pilotage` : les visiteurs. `#pilotage/plateforme` : la machine. Deux questions, jamais mélangées. */
export const choisirPage = (page) => h('nav', { class: 'deux-pages', 'aria-label': 'Pilotage' }, [['', 'Les visiteurs'], ['/plateforme', 'La plateforme']].map(([x, nom]) => h('a', { href: `#pilotage${x}`, 'aria-current': x === page ? 'page' : null }, nom)));

export async function monter(el, ctx, detail = '') {
  if (detail === 'plateforme') return monterPlateforme(el, ctx, choisirPage('/plateforme'));
  let horloge, premiere = true, ouvert = -1;

  async function relire() {
    const p = await ctx.api.get('/v1/admin/pilotage');
    if (!el.isConnected) return;
    horloge?.arreter();
    horloge = sante(p);
    el.replaceChildren(
      choisirPage(''),
      h('div', { class: 'tete' }, h('h2', { class: 'grand' }, p.titre), h('p', { class: 'sous' }, p.sous)),
      h('div', { class: 'colonnes' },
        h('div', {}, p.conseil ? conseil(p.conseil) : null, passages(p), origines(p), details(p)),
        h('div', {}, semaines(p), horloge.carte)),
      h('p', { class: 'note' }, 'Les sept derniers jours, comparés aux sept d’avant. Les bloqueurs de publicité cachent une partie des visites. Les réservations et les échanges, eux, sont tous comptés.'));
    horloge.placer();
    if (premiere) animer();
    premiere = false;
  }

  function animer() {
    if (calme()) return;
    for (const [i, b] of [...el.querySelectorAll('.jauge i, .barres i')].entries()) b.animate([{ transform: b.closest('.barres') ? 'scaleY(0)' : 'scaleX(0)' }, { transform: 'none' }], { duration: 900, delay: 120 + i * 40, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
  }

  // ------------------------------------------------------------------------------------------ une seule chose à faire

  const LIENS = { creneaux: ['#creneaux', 'Ouvrir des heures'], 'a-traiter': ['#a-traiter', 'Voir les personnes'] };
  function conseil(c) {
    const lien = LIENS[c.lien];
    return h('section', { class: 'bloc' }, h('p', { class: 'sur' }, 'Une seule chose à faire'), h('h3', {}, c.titre), h('p', { class: 'sous' }, c.texte), lien ? h('a', { class: 'principal', href: lien[0] }, lien[1]) : null);
  }

  // ------------------------------------------------------------------------------------------ les cinq passages

  function passages(p) {
    const lignes = p.passages.map((x, i) => {
      const jauge = h('span', { class: 'jauge' }, h('i'), x.avant.sur ? h('u') : null);
      jauge.style.setProperty('--a', pourcent(x)); jauge.style.setProperty('--p', pourcent(x.avant));
      const b = h('button', { type: 'button', class: 'passage', 'aria-expanded': String(i === ouvert), onclick: () => {
        ouvert = ouvert === i ? -1 : i;
        for (const [k, l] of lignes.entries()) l.setAttribute('aria-expanded', String(k === ouvert));
      } }, h('span', { class: 'tete-passage' }, x.nom, h('b', {}, tauxAffiche(x))), jauge, h('span', { class: 'pli' }, h('span', {}, legendePassage(x))));
      return b;
    });
    return h('section', { class: 'passages' }, h('h3', {}, 'De la visite à l’accompagnement.'),
      h('p', { class: 'legende', 'aria-hidden': 'true' }, h('span', {}, h('i'), 'Ces sept jours'), h('span', {}, h('u'), 'Les sept d’avant')), lignes);
  }

  // ------------------------------------------------------------------------------------------ les réservations, semaine après semaine

  function semaines(p) {
    const plus = Math.max(1, ...p.semaines.map((s) => s.reservees)), r = p.reservations;
    const barres = p.semaines.map((s, i) => {
      const b = h('li', { class: i === p.semaines.length - 1 ? 'ici' : '' }, h('span', { class: 'invisible' }, `Jusqu’au ${dateCourte(s.au)} : `), h('b', {}, s.reservees), h('i'));
      b.style.setProperty('--h', s.reservees / plus);
      return b;
    });
    return h('section', { class: 'bloc' }, h('h3', {}, r.total ? `${pluriel(r.total, 'réservation')}.` : 'Aucune réservation.'),
      h('p', { class: 'sous' }, `${r.avant ? `${chiffre(r.avant)} les sept jours d’avant.` : 'Aucune les sept jours d’avant.'}${r.annulees ? ` ${pluriel(r.annulees, 'annulée')}.` : ''}`),
      h('ol', { class: 'barres' }, barres),
      h('p', { class: 'axe', 'aria-hidden': 'true' }, h('span', {}, 'Il y a huit semaines'), h('span', {}, 'Maintenant')),
      r.recherches.length ? h('dl', { class: 'faits' }, r.recherches.map((x) => h('div', {}, h('dt', {}, RECHERCHES[x.recherche] ?? x.recherche), h('dd', {}, chiffre(x.n))))) : null,
      h('p', { class: 'pied-bloc' }, `${pluriel(p.placesLibres, 'place libre', 'places libres')} dans les sept jours, ${pluriel(p.placesPrises, 'prise')}.${!p.placesLibres && p.prochainLibre ? ` La prochaine : le ${dateCourte(p.prochainLibre)}.` : ''}`));
  }

  // ------------------------------------------------------------------------------------------ d'où ils viennent

  function origines(p) {
    if (p.mesure !== 'ok') return null;
    const plus = Math.max(1, ...p.origines.map((o) => o.visites));
    return h('section', { class: 'bloc' }, h('h3', {}, 'D’où ils viennent.'),
      p.origines.length ? h('table', { class: 'table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Origine'), h('th', { scope: 'col' }, 'Visites'), h('th', { scope: 'col' }, 'Réservations'))),
        h('tbody', {}, p.origines.map((o) => {
          const fond = h('i', { 'aria-hidden': 'true' }); fond.style.setProperty('--a', (o.visites / plus) * 100);
          return h('tr', {}, h('th', { scope: 'row' }, fond, h('span', {}, o.nom), o.famille === 'ia' ? h('small', {}, 'IA') : null), h('td', {}, chiffre(o.visites)), h('td', {}, h('b', {}, chiffre(o.reservations))));
        }))) : h('p', { class: 'sous' }, 'Aucune visite à ranger pour le moment.'));
  }

  // ------------------------------------------------------------------------------------------ le détail, pour qui veut comprendre

  function details(p) {
    if (p.mesure !== 'ok') return null;
    const suite = (titre, lignes, avecReservations) => (lignes.length ? h('details', {}, h('summary', {}, titre), h('dl', { class: 'faits' }, lignes.map((x) => h('div', {}, h('dt', {}, x.nom), h('dd', {}, avecReservations && x.r ? `${chiffre(x.n)}, dont ${pluriel(x.r, 'réservation')}` : chiffre(x.n)))))) : null);
    const blocs = [suite('Par quelle page ils arrivent', p.entrees, true), suite('D’où ils repartent', p.details.depart), suite('Ce qui les bloque', p.details.blocage), suite('Ce qu’ils touchent le plus', p.details.touche)].filter(Boolean);
    return blocs.length ? h('section', { class: 'bloc' }, h('h3', {}, 'Dans le détail.'), p.visites ? h('p', { class: 'sous' }, `${Math.round((p.telephone / p.visites) * 100)} % sur téléphone.`) : null, blocs) : null;
  }

  // ------------------------------------------------------------------------------------------ le site tient-il debout ?

  function sante(p) {
    const s = p.sante, derniere = s?.pannes?.[0], enPanne = s?.enPanne;
    const age = s?.vuLe ? Date.now() - Date.parse(s.vuLe) : Infinity;
    // Une surveillance muette n'est pas une bonne nouvelle : on ne dit « tout fonctionne » que si elle a parlé il y a moins de dix minutes.
    const sait = age < 10 * 60_000, quand = enPanne?.depuis || s?.vuLe;
    const titre = enPanne ? `En panne : ${nomsCibles(enPanne.cibles)}.` : sait ? 'Tout fonctionne.' : 'La surveillance ne dit rien.';
    const sous = enPanne ? `Depuis ${heureTexte(enPanne.depuis)}.` : sait ? 'Le site, la réservation et les données. Dernier contrôle :' : s?.vuLe ? 'Dernier contrôle reçu :' : 'Aucun contrôle reçu pour le moment.';
    const corps = h('section', { class: `bloc nuit${enPanne ? ' panne' : ''}` }, h('h3', {}, titre), h('p', { class: 'sous' }, sous));
    const cadran = quand ? creerHorloge() : null;
    if (cadran) corps.append(cadran.el);
    corps.append(derniere
      ? h('dl', { class: 'faits' }, s.pannes.slice(0, 3).map((x) => h('div', {}, h('dt', {}, `${dateCourte(x.depuis)}, ${heureTexte(x.depuis)}`), h('dd', {}, `${duree(x.depuis, x.jusqua)}. ${x.retour ? 'Réparée seule' : x.alarme ? 'Vous avez été prévenu' : 'Revenue d’elle-même'}`))))
      : h('p', { class: 'pied-bloc' }, 'Aucune panne enregistrée.'));
    if (s?.mode === 'observation') corps.append(h('p', { class: 'pied-bloc' }, 'La surveillance est en observation : elle écrit, elle ne sonne pas encore.'));
    return { carte: corps, placer: () => cadran?.demarrer(quand), arreter: () => cadran?.arreter() };
  }

  await relire();
  // Relire sans cesse ne sert à rien : les chiffres changent toutes les dix minutes au plus. Jamais pendant qu'on lit un détail.
  const actualiser = () => { if (!document.hidden && !el.querySelector('details[open]')) relire().catch(ctx.signaler); };
  const minuteur = setInterval(actualiser, RELIRE_MS);
  return () => { clearInterval(minuteur); horloge?.arreter(); };
}
