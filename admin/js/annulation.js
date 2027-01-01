// Annuler l'échange de quelqu'un : la même fenêtre depuis « À traiter » et depuis « Échanges ».
import { h, champ } from './dom.js';
import { heureTexte, libelleJour } from './paris.js';

/** `apres` est appelé quand l'annulation est faite. */
export function demanderAnnulation(r, ctx, apres) {
  const message = h('textarea', { required: true, maxlength: '1000' });
  const bouton = h('button', { type: 'button', class: 'danger' }, "Annuler l'échange");
  const fermer = ctx.dialogue(`Annuler l'échange de ${r.prenom} ?`,
    h('p', {}, `${libelleJour(r.debut)} à ${heureTexte(r.debut)}. L'heure redevient libre aussitôt.`),
    ctx.config.emailsActifs ? h('p', { class: 'discret' }, 'Ce message sera envoyé à la personne.')
      : h('p', { class: 'bandeau info' }, "L'envoi par e-mail n'est pas encore actif : écrivez à la personne vous-même, avec les coordonnées de la fiche. Le message ci-dessous est conservé avec l'annulation."),
    champ('Message pour la personne', message, { large: true }),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'secondaire', onclick: () => fermer() }, 'Retour'), bouton));
  bouton.addEventListener('click', async () => {
    if (!message.value.trim()) { message.focus(); return; }
    bouton.disabled = true;
    try {
      await ctx.api.post(`/v1/admin/reservations/${r.id}/annulation`, { message: message.value });
      fermer();
      await apres();
      ctx.annoncer(`L'échange de ${r.prenom} est annulé, l'heure est libre.`);
    } catch (e) { bouton.disabled = false; fermer(); ctx.signaler(e); }
  });
}
