// L'invitation : un seul message, un seul bouton. Aucun code et aucun lien secret dedans : la transférer n'ouvre rien.
import type { Envoyeur } from '../courriel.mts';
import { envoyerSurs, type Journal } from '../notifications.mts';
import type { Candidat } from './candidats.mts';

const sur = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function messageInvitation(c: Pick<Candidat, 'prenom' | 'email'>, accompagnant: string, url: string) {
  const lien = `${url}/`;
  return {
    sujet: `${c.prenom}, vos Coulisses sont prêtes`,
    texte: `Bonjour ${c.prenom},\n\n${accompagnant} vous ouvre la porte. Tout votre accompagnement est là.\n\nEntrer : ${lien}\n\nUtilisez cette adresse e-mail. Vous recevrez un code, et c’est tout : pas de mot de passe.\n\nHors Filtre, contact@horsfiltre.fr`,
    html: `<div style="background:#F3F2F6;padding:40px 20px;font-family:Helvetica,Arial,sans-serif;color:#1d1d1f"><div style="max-width:460px;margin:0 auto;background:#ffffff;border-radius:28px;padding:40px 30px"><p style="margin:0 0 14px;font-size:16px;color:#5f6067">Les Coulisses</p><h1 style="margin:0 0 18px;font-size:36px;line-height:1.05;letter-spacing:-1.5px;font-weight:600">${sur(c.prenom)}, vos Coulisses sont prêtes.</h1><p style="margin:0 0 28px;font-size:18px;line-height:1.45;color:#5f6067">${sur(accompagnant)} vous ouvre la porte. Tout votre accompagnement est là.</p><a href="${lien}" style="display:block;background:#1F5C94;color:#ffffff;text-decoration:none;text-align:center;font-size:18px;padding:18px;border-radius:30px">Entrer</a><p style="margin:26px 0 0;font-size:15px;line-height:1.45;color:#5f6067">Utilisez cette adresse e-mail. Vous recevrez un code, et c’est tout&nbsp;: pas de mot de passe.</p></div><p style="max-width:460px;margin:22px auto 0;font-size:13px;color:#5f6067;text-align:center">Hors Filtre, contact@horsfiltre.fr</p></div>`,
  };
}

export function creerInvitation(d: { envoyer: Envoyeur; journal: Journal; url: string; prenomDe: (id: string) => Promise<string> }): (c: Candidat) => Promise<boolean> {
  return (c) => envoyerSurs(d, 'invitation_coulisses', c.id, async () => ({ a: c.email, ...messageInvitation(c, (await d.prenomDe(c.accompagnantId)) || 'L’équipe', d.url) }));
}
