// « La plateforme » : tout ce qui pourrait casser ou coûter, sur un seul écran. On lit le dernier contrôle, on n'en lance pas.
import { h } from '../dom.js';
import { creerHorloge } from '../horloge.js';
import { dateCourte } from '../mots.js';
import { duree, nomsCibles } from '../mots-pilotage.js';
import { ETAT, budget, consomme, dollars, lignesCout, resume } from '../mots-plateforme.js';
import { heureTexte } from '../paris.js';

const RELIRE_MS = 60_000;
const calme = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function monter(el, ctx, pages) {
  let horloge, premiere = true; const ouverts = new Set();

  async function relire() {
    const r = await ctx.api.get('/v1/admin/veille');
    if (!el.isConnected) return;
    const e = resume(r); horloge?.arreter(); horloge = cadran(r);
    el.replaceChildren(pages,
      h('div', { class: 'tete' }, h('h2', { class: `grand etat-${e.niveau}` }, e.titre), h('p', { class: 'sous' }, e.sous)),
      h('div', { class: 'colonnes de-plateforme' }, h('div', {}, r.veille ? voyants(r.veille.voyants) : null, regles(r)), h('div', {}, r.veille ? argent(r) : null, horloge.carte)));
    horloge.placer();
    if (premiere && !calme()) for (const [i, b] of [...el.querySelectorAll('.pouls i, .enveloppe i, .barres i')].entries()) b.animate([{ transform: b.closest('.enveloppe') ? 'scaleX(0)' : 'scaleY(0)' }, { transform: 'none' }], { duration: 800, delay: 80 + Math.min(i, 60) * 9, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' });
    premiere = false;
  }

  // ------------------------------------------------------------------------------------------ les sept questions

  function voyants(l) {
    const rang = { grave: 0, a_voir: 1, ok: 2 }, tries = l.map((v, i) => [v, i]).sort(([a, i], [b, j]) => rang[a.niveau] - rang[b.niveau] || i - j).map(([v]) => v);
    return h('section', { class: 'bloc voyants' }, h('h3', {}, 'Ce qu’on surveille.'), tries.map((v) => {
      const ouvert = ouverts.has(v.cle) || v.niveau !== 'ok', plus = Math.max(1, ...(v.serie ?? [1]));
      const pouls = v.serie ? h('span', { class: 'pouls', role: 'img', 'aria-label': `Les 24 dernières heures, ${v.serie.reduce((a, b) => a + b, 0).toLocaleString('fr-FR')} en tout` }, v.serie.map((n) => { const i = h('i'); i.style.setProperty('--h', n / plus); return i; })) : null;
      const b = h('button', { type: 'button', class: `voyant ${v.niveau}`, 'aria-expanded': String(ouvert), onclick: () => { const o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(o)); ouverts[o ? 'add' : 'delete'](v.cle); } },
        h('span', { class: 'tete-voyant' }, h('span', { class: 'signe', 'aria-hidden': 'true' }), h('span', { class: 'nom' }, v.nom, h('span', { class: 'invisible' }, `. ${ETAT[v.niveau]}.`)), h('b', {}, v.valeur)),
        h('span', { class: 'pli' }, h('span', {}, v.phrase, v.faire ? h('strong', {}, v.faire) : null, pouls, pouls ? h('small', {}, 'Heure par heure, depuis hier') : null,
          (v.faits ?? []).map(([a, c]) => h('small', { class: 'fait' }, h('span', {}, a), h('span', {}, c))), v.depuis && v.niveau !== 'ok' ? h('small', {}, `Depuis le ${dateCourte(v.depuis)}, ${heureTexte(v.depuis)}.`) : null)));
      return b;
    }));
  }

  // ------------------------------------------------------------------------------------------ l'argent

  function argent(r) {
    const c = r.veille.cout, x = budget(c), jauge = h('div', { class: 'enveloppe', role: 'img', 'aria-label': `${dollars(c.depense)} dépensés sur ${dollars(c.budget)}, ${dollars(c.prevu)} prévus à la fin du mois` }, h('i'), h('u'));
    jauge.style.setProperty('--a', x.depense); jauge.style.setProperty('--p', x.prevu);
    const plus = Math.max(...c.jours.map((j) => j.n), .01);
    return h('section', { class: 'bloc' }, h('p', { class: 'sur' }, 'Ce mois-ci'), h('h3', { class: 'somme' }, dollars(c.depense)), h('p', { class: 'sous' }, `Sur ${dollars(c.budget)}. À ce rythme, ${dollars(c.prevu)} à la fin du mois.`), jauge,
      c.jours.length > 3 ? h('div', { class: 'semaines-cout' }, h('ol', { class: 'barres quatorze', 'aria-hidden': 'true' }, c.jours.map((j, i) => { const b = h('li', { class: i === c.jours.length - 1 ? 'ici' : '' }, h('i')); b.style.setProperty('--h', j.n / plus); return b; })), h('p', { class: 'axe', 'aria-hidden': 'true' }, h('span', {}, dateCourte(`${c.jours[0].jour}T12:00:00Z`)), h('span', {}, 'Aujourd’hui'))) : null,
      c.lignes.length ? h('dl', { class: 'faits' }, lignesCout(c.lignes).map((l) => h('div', {}, h('dt', {}, l.nom), h('dd', {}, dollars(l.n))))) : null,
      r.usage.length ? h('details', {}, h('summary', {}, 'Qui utilise le plus'), h('dl', { class: 'faits' }, r.usage.map((u) => h('div', {}, h('dt', {}, h('a', { href: `#candidats/${u.id}` }, u.prenom)), h('dd', {}, consomme(u)))))) : null,
      h('p', { class: 'pied-bloc' }, 'Calculé à partir de ce qui est utilisé, au prix public d’Amazon à Paris. La vraie facture est plus basse : les quantités offertes ne sont pas retirées.'));
  }

  // ------------------------------------------------------------------------------------------ le dernier contrôle, et ce qui s'est passé

  function cadran(r) {
    const vuLe = r.veille?.vuLe ?? r.sante?.vuLe, c = vuLe ? creerHorloge() : null;
    const passe = [...(r.veille?.passe ?? []).map((p) => ({ le: p.depuis, fin: p.jusqua, quoi: p.nom })), ...(r.sante?.pannes ?? []).map((p) => ({ le: p.depuis, fin: p.jusqua, quoi: `Panne : ${nomsCibles(p.cibles)}` }))].sort((a, b) => b.le.localeCompare(a.le)).slice(0, 5);
    const carte = h('section', { class: 'bloc nuit' }, h('h3', {}, 'Dernier contrôle.'), h('p', { class: 'sous' }, r.veille ? 'Toutes les dix minutes, jour et nuit.' : 'Aucun contrôle reçu pour le moment.'), c?.el,
      passe.length ? h('dl', { class: 'faits' }, passe.map((p) => h('div', {}, h('dt', {}, p.quoi, h('small', {}, `${dateCourte(p.le)}, ${heureTexte(p.le)}`)), h('dd', {}, duree(p.le, p.fin))))) : h('p', { class: 'pied-bloc' }, 'Aucun incident pour l’instant.'));
    return { carte, placer: () => c?.demarrer(vuLe), arreter: () => c?.arreter() };
  }

  // ------------------------------------------------------------------------------------------ ce qui dérange, et quand

  const regles = (r) => h('section', { class: 'bloc regles' }, h('h3', {}, 'Ce qui vous dérange, et quand.'), h('ol', {},
    h('li', {}, h('b', {}, 'Votre téléphone sonne'), h('span', {}, `Le site, la réservation ou l’agenda ne répond plus, ou des gens sont bloqués. Même la nuit.${r.sonne || r.sante?.mode === 'actif' ? '' : ' Pas encore actif ici.'}`)),
    h('li', {}, h('b', {}, 'Une notification, une seule'), h('span', {}, 'Une erreur qui revient, un coût qui monte, des e-mails qui n’arrivent pas. Entre 8 h et 21 h, et une ligne dans « À traiter ».')),
    h('li', {}, h('b', {}, 'Rien'), h('span', {}, 'Une erreur isolée, ou qui s’est réparée toute seule. Elle reste écrite ici.'))));

  await relire();
  const actualiser = () => { if (!document.hidden && !el.querySelector('details[open]')) relire().catch(ctx.signaler); };
  const minuteur = setInterval(actualiser, RELIRE_MS);
  return () => { clearInterval(minuteur); horloge?.arreter(); };
}
