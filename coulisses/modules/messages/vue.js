// Les messages avec l'accompagnant. L'écran est `conversation.js`, le même que celui de l'administration.
import { creerConversation } from '../../js/conversation.js';

export const signal = (ctx, d) => d.nouveaux;
export function affiches(ctx, d) {
  const dernier = d.messages.findLast((m) => m.de === 'equipe' && !m.supprime);
  return d.nouveaux && dernier ? [{ rang: 30, haut: `${ctx.moi.accompagnant} vous a écrit`, titre: d.nouveaux > 1 ? `${d.nouveaux} messages.` : 'Un message.', texte: dernier.texte.length > 90 ? `${dernier.texte.slice(0, 88).trimEnd()}…` : dernier.texte, bouton: 'Répondre', etoffe: 1, nom: 'Messages', geste: () => ouvrir(ctx, d) }] : [];
}
export const gestes = { ouvrir: (ctx, d) => ouvrir(ctx, d) };
export function ouvrir(ctx, d) {
  const c = creerConversation({ moi: 'candidat', autre: ctx.moi.accompagnant, sous: 'Répond dans la journée', api: ctx.api, dire: ctx.dire, memoire: ctx.memoire, depart: d, plein: true });
  ctx.ouvrir('Messages', c.el, { enFermant: () => { c.arreter(); ctx.relire(); } });
}
