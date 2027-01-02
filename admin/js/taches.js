// Ce qui attend l'équipe chez un candidat, dit partout avec les mêmes mots : « À traiter », la liste, la fiche, l'offre.
import { heureTexte, libelleCourt } from './paris.js';
import { motJour } from './mots.js';

/** Dans l'ordre du serveur (PRIORITES) : la fiche range avec le même. */
const DIT = {
  imminent: ['Rendez-vous maintenant', 'Rejoindre'], bloque: ['Bloqué sur son CV', 'Débloquer son CV'], urgence: ['Cherche une heure, entretien proche', 'Proposer des heures'],
  relire: ['CV à relire', 'Lire son CV'], feu_vert: ['Feu vert à donner', 'Revoir et donner le feu vert'], deplacer: ['Rendez-vous pendant votre absence', 'Voir'], demande: ['Attend une heure', 'Proposer des heures'],
  message: ['Message à lire', 'Répondre'], offre: ['Offre à imprimer', 'Imprimer l’offre'], patch: ['Patch à écrire', 'Écrire le patch'], rendezvous: ['Rendez-vous pris', 'Voir'], bilan: ['Ce qu’on retient, à écrire', 'L’écrire'], entretien: ['Entretien à préparer', 'Préparer l’entretien'],
};
export const ORDRE = Object.keys(DIT);
/** Ces choses-là ont une heure : on dit quand elles ont lieu, pas depuis combien de temps elles attendent. */
export const aUneHeure = (t) => ['imminent', 'deplacer', 'rendezvous', 'entretien'].includes(t.quoi);
export const quoiFaire = (t) => (t.quoi === 'message' && t.nombre > 1 ? `${t.nombre} messages à lire` : DIT[t.quoi]?.[0] ?? 'À regarder');
/** Ce qui s'écrit en grand sur la carte : l'offre, le domaine, ou combien de messages. */
export const nomTache = (t) => t.titre ?? (t.quoi === 'message' ? (t.nombre > 1 ? `${t.nombre} messages` : 'Un message') : 'À regarder');
export const geste = (t) => DIT[t.quoi]?.[1] ?? 'Ouvrir';
/** « Il y a 10 minutes », « il y a 3 h », « hier », puis le jour. Un entretien, lui, dit quand il a lieu. */
export function depuis(t, maintenant = new Date()) {
  const min = Math.round((maintenant.getTime() - Date.parse(t.depuis)) / 60_000);
  if (aUneHeure(t) || min < 0) return `${libelleCourt(t.depuis)}, ${heureTexte(t.depuis)}`;
  const j = motJour(t.depuis, maintenant);
  return min < 2 ? 'à l’instant' : min < 60 ? `il y a ${min} min` : j === 'AUJ.' ? `il y a ${Math.round(min / 60)} h` : j === 'HIER' ? 'hier' : libelleCourt(t.depuis);
}
export const adresse = (candidatId, t) => `#candidats/${candidatId}/${t.candidatureId ?? (t.rendezVousId ? `rendez-vous/${t.rendezVousId}` : t.quoi === 'message' ? 'messages' : 'cv')}`;
/** Chez qui est la balle ? « à vous », « chez lui », « chez eux », ou c'est fini. */
export function chezQui(x, tache, cv) {
  if (['refusee', 'signee'].includes(x.etape)) return 'fini';
  if (tache) return 'vous';
  return cv?.proposee || ['a_relire', 'prete'].includes(x.etape) ? 'candidat' : 'eux';
}
