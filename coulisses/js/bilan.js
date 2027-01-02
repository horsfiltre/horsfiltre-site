// « Où vous en êtes » : le serveur compte (`compter`, dans api/src/coulisses/modules/parcours.mts), et tout ce qui se lit vient d'ici.
// La carte, l'écran et l'accueil lisent le même bilan : ils ne peuvent plus se contredire. Jamais un compteur de refus ; un zéro ne s'écrit pas.
import { nuits } from './mots.js';

const s = (n, un, des = `${un}s`) => `${n} ${n > 1 ? des : un}`;
export function bilan(d, maintenant = new Date()) {
  const entretiens = d.entretiens ?? [], devant = entretiens.filter((x) => Date.parse(x) > maintenant.getTime()).sort(), interesses = d.interesses ?? [];
  return { candidatures: d.candidatures ?? 0, envoyees: d.envoyees ?? 0, enCours: d.enCours ?? 0, enAttente: d.enAttente ?? 0, enDiscussion: d.enDiscussion ?? 0, signee: Boolean(d.signature), interesses, entretiens: entretiens.length, passes: entretiens.filter((x) => !devant.includes(x)), devant };
}
/** Le nombre d'entretiens et son mot : « 1 », « entretien demain ». */
export function motEntretiens(b, maintenant = new Date()) {
  const n = b.entretiens, a = b.devant.length, mot = `entretien${n > 1 ? 's' : ''}`;
  if (!a) return [n, mot];
  if (a < n) return [n, `${mot}, dont ${a} à venir`];
  const dans = nuits(b.devant[0], maintenant);
  return [n, n === 1 && dans === 0 ? 'entretien aujourd’hui' : n === 1 && dans === 1 ? 'entretien demain' : `${mot} à venir`];
}
/** Les grands nombres de l'écran : ceux qui existent, dans l'ordre. Un intéressé a répondu oui à quelque chose : un entretien, une proposition. */
export const chiffres = (b, maintenant = new Date()) => [b.interesses.length ? { cle: 'interesses', n: b.interesses.length, mot: b.interesses.length > 1 ? 'intéressés' : 'intéressé' } : null, b.entretiens ? { cle: 'entretiens', n: b.entretiens, mot: motEntretiens(b, maintenant)[1] } : null].filter(Boolean);
export const phraseEnvois = (b) => (b.envoyees ? `${s(b.envoyees, 'candidature envoyée', 'candidatures envoyées')}.` : 'Aucune candidature n’est encore partie.');
export const titreBilan = (b) => (b.signee ? 'C’est signé.' : b.enDiscussion ? 'Ça avance.' : b.envoyees ? 'C’est parti.' : 'Avant l’envoi.');
/** La ligne sous la carte : les mêmes nombres que l'écran, et les mêmes mots. */
export const resume = (b, maintenant = new Date()) => chiffres(b, maintenant).map((x) => `${x.n} ${x.mot}`).join(', ') || phraseEnvois(b).replace(/\.$/, '');
/** Un jour sans rien à faire : ce qui est en cours, et rien d'autre. */
export const phraseCalme = (b) => (b.enAttente ? `${s(b.enAttente, 'candidature')} en attente de réponse.` : b.enCours ? `${s(b.enCours, 'candidature')} en cours.` : 'Aucune candidature en cours.');
