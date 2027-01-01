// Les mots de Pilotage, sans toucher à la page : tout est décidé ici, et testé.
export const chiffre = (n) => Number(n).toLocaleString('fr-FR');
export const pluriel = (n, un, plusieurs = `${un}s`) => `${chiffre(n)} ${n > 1 ? plusieurs : un}`;

/** En dessous de trente, un pourcentage trompe : on montre les personnes. */
export const MONDE_MINIMUM = 30;
export const tauxAffiche = (x) => (!x.sur ? '–' : x.sur < MONDE_MINIMUM ? `${chiffre(x.restent)} sur ${chiffre(x.sur)}` : `${Math.round((x.restent / x.sur) * 100)} %`);

const QUOI = {
  agenda: ['visite a ouvert l’agenda', 'visites ont ouvert l’agenda'], heure: ['personne a choisi une heure', 'personnes ont choisi une heure'],
  reserve: ['personne a réservé', 'personnes ont réservé'], venu: ['personne est venue', 'personnes sont venues'], accompagne: ['personne est accompagnée', 'personnes sont accompagnées'],
};
export function legendePassage(x) {
  if (!x.sur) return x.cle === 'venu' || x.cle === 'accompagne' ? 'Rien à compter : aucun échange terminé n’a encore reçu de réponse dans « À traiter ».' : 'Rien à compter cette semaine.';
  const [un, plusieurs] = QUOI[x.cle], avant = x.avant.sur ? ` Les sept jours d’avant : ${chiffre(x.avant.restent)} sur ${chiffre(x.avant.sur)}.` : ' Rien à comparer pour l’instant.';
  return `${chiffre(x.restent)} ${x.restent > 1 ? plusieurs : un}, sur ${chiffre(x.sur)}.${avant}`;
}

/** La surveillance nomme déjà ce qu'elle contrôle : « le site », « l'agenda »… */
export const nomsCibles = (cibles) => cibles.join(', ') || 'à préciser';

/** « 2 min », « 1 h 05 ». Une panne de quelques secondes dure « moins d'une minute ». */
export function duree(depuis, jusqua) {
  const min = Math.round((Date.parse(jusqua) - Date.parse(depuis)) / 60_000);
  if (!(min >= 1)) return 'Moins d’une minute';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}
