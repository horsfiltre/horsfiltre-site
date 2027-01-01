import { h, champ, lienCourriel } from '../dom.js';
import { aujourdhuiParis, ajouterJours, libelleJour, heureTexte } from '../paris.js';
import { demanderAnnulation } from '../annulation.js';
import { ISSUES, RECHERCHES } from '../mots.js';

const STATUTS = { confirmee: 'Confirmée', annulee: 'Annulée', passee: 'Passée' };

export async function monter(el, ctx) {
  const accompagnants = await ctx.accompagnants();
  const prenomDe = (id) => accompagnants.find((a) => a.id === id)?.prenom ?? id;
  const du = h('input', { type: 'date', value: ajouterJours(aujourdhuiParis(), -7) });
  const au = h('input', { type: 'date', value: ajouterJours(aujourdhuiParis(), 21) });
  const liste = h('div');

  async function charger() {
    liste.replaceChildren(h('p', { class: 'discret' }, 'Chargement…'));
    try {
      const reservations = await ctx.api.get('/v1/admin/reservations', { du: du.value, au: au.value });
      reservations.sort((a, b) => a.debut.localeCompare(b.debut));
      liste.replaceChildren(...(reservations.length ? reservations.map(carte) : [h('p', { class: 'discret' }, 'Aucune réservation sur cette période.')]));
    } catch (e) { ctx.signaler(e); liste.replaceChildren(); }
  }

  function carte(r) {
    return h('article', { class: `carte ${r.statut}` },
      h('div', { class: 'ligne' },
        h('span', { class: 'titre' }, `${libelleJour(r.debut)} · ${heureTexte(r.debut)}`),
        h('span', { class: `badge ${r.statut}` }, STATUTS[r.statut] ?? r.statut),
        r.issue ? h('span', { class: `badge ${r.issue}` }, ISSUES[r.issue]) : null,
        h('span', { class: 'discret' }, `avec ${prenomDe(r.accompagnantId)}`)),
      h('div', { class: 'ligne' },
        h('span', { class: 'titre' }, r.prenom), lienCourriel(r.email), r.whatsapp ? h('span', {}, r.whatsapp) : null,
        h('span', { class: 'discret' }, r.canal === 'whatsapp' ? 'Échange par WhatsApp' : 'Échange en visio')),
      h('div', { class: 'discret' }, `Cherche : ${(RECHERCHES[r.recherche] ?? r.recherche).toLocaleLowerCase('fr').replace(/cd[id]/, (x) => x.toUpperCase())}`),
      r.motivation ? h('p', { class: 'motivation' }, r.motivation) : null,
      r.statut === 'confirmee' ? h('div', { class: 'actions' }, h('button', { type: 'button', class: 'danger', onclick: () => demanderAnnulation(r, ctx, () => Promise.all([charger(), ctx.actualiserConflits()])) }, 'Annuler cet échange…')) : null);
  }

  el.append(h('h2', { class: 'grand' }, 'Les échanges.'),
    h('div', { class: 'outils' }, champ('Du', du), champ('Au', au), h('button', { type: 'button', onclick: charger }, 'Afficher')),
    liste);
  await charger();
}
