// Les CV : un par domaine. Le candidat lit, corrige lui-même, ou dit que c'est bien lui.
import { h } from '../../js/dom.js';
import { bouton, lecture, papier } from '../../js/pieces.js';
import { depuis } from '../../js/mots.js';

const nouveau = (c) => c.par === 'equipe' && !c.accordLe;
export const affiches = (ctx, { cv }) => cv.filter(nouveau).map((c) => ({ rang: 40, haut: c.domaine, titre: 'Votre CV est prêt.', texte: `${ctx.moi.accompagnant} vient de l’écrire. Dites-lui si c’est bien vous.`, bouton: 'Le lire', etoffe: 4, nom: c.domaine, geste: () => lire(ctx, c) }));
export const etage = (ctx, { cv }) => ({ titre: 'Vos CV', sous: 'un par domaine', cartes: cv.map((c) => h('button', { type: 'button', class: 'page', onclick: () => lire(ctx, c) }, h('b', {}, c.domaine), h('u', { class: 'c' }), h('u'), h('u'), h('u'), h('u', { class: 'c' }), h('u'), h('u'), h('em', {}, nouveau(c) ? 'À lire' : `Modifié ${depuis(c.modifieLe)}`))) });

function lire(ctx, c) {
  const accord = bouton('C’est bien moi', async () => {
    accord.disabled = true;
    try { await ctx.api('PUT', '/accord', { id: c.id, version: c.version }); await ctx.relire(); ctx.fermer(); ctx.dire(`C’est noté. ${ctx.moi.accompagnant} peut continuer.`); } catch (e) { ctx.dire(e.message); accord.disabled = false; }
  });
  ctx.ouvrir(c.domaine, lecture(c.domaine, papier(c.texte), bouton('Modifier', () => modifier(ctx, c), 'plein doux'), ...(nouveau(c) ? [accord] : [])));
}
function modifier(ctx, c) {
  const zone = h('textarea', { class: 'editer', 'aria-label': `CV ${c.domaine}`, spellcheck: 'true' }), brouillon = ctx.memoire.lire(c.id);
  zone.value = brouillon?.version === c.version ? brouillon.texte : c.texte; // un appel au milieu d'une phrase ne fait rien perdre
  zone.addEventListener('input', () => ctx.memoire.ecrire(c.id, { version: c.version, texte: zone.value }));
  const garder = bouton('Garder', async () => {
    garder.disabled = true;
    try { await ctx.api('PUT', '', { id: c.id, texte: zone.value, version: c.version }); ctx.memoire.oublier(c.id); await ctx.relire(); ctx.fermer(2); ctx.dire(`C’est gardé. ${ctx.moi.accompagnant} le verra.`); } catch (e) { ctx.dire(e.message); garder.disabled = false; }
  });
  ctx.ouvrir(`Modifier ${c.domaine}`, lecture(c.domaine, zone, garder));
}
