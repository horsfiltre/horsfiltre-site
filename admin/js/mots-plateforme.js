// Les mots de l'écran « La plateforme », sans toucher à la page : tout est décidé ici, et testé.
import { chiffre, nomsCibles, pluriel } from './mots-pilotage.js';

const MUETTE_MS = 25 * 60_000;
const NOMS = ['Zéro', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit'];
export const dollars = (n) => `${n > 0 && n < .01 ? 'moins de 0,01' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u00a0$`;
/** Une veille qui se tait n'est pas une bonne nouvelle : au-delà de deux contrôles manqués, on le dit. */
export const muette = (r, maintenant = Date.now()) => Boolean(r.branchee) && (!r.veille || maintenant - Date.parse(r.veille.vuLe) > MUETTE_MS);
/** L'état d'ensemble. La panne d'abord, puis le silence, puis ce qui attend. */
export function resume(r, maintenant = Date.now()) {
  const v = r.veille?.voyants ?? [], graves = v.filter((x) => x.niveau === 'grave'), voir = v.filter((x) => x.niveau === 'a_voir');
  if (r.sante?.enPanne) return { niveau: 'grave', titre: 'En panne.', sous: `Touché : ${nomsCibles(r.sante.enPanne.cibles)}.` };
  if (graves.length) return { niveau: 'grave', titre: 'Des gens sont bloqués.', sous: graves[0].phrase };
  if (!r.branchee) return { niveau: 'muet', titre: 'Pas encore branchée.', sous: 'La veille complète tourne sur la version d’essai.' };
  if (muette(r, maintenant)) return { niveau: 'muet', titre: 'La veille ne dit rien.', sous: r.veille ? 'Ces chiffres datent. Demandez à Claude de regarder.' : 'Premier contrôle dans quelques minutes.' };
  if (voir.length) return { niveau: 'a_voir', titre: voir.length === 1 ? 'Une chose à voir.' : `${NOMS[voir.length] ?? chiffre(voir.length)} choses à voir.`, sous: 'Personne n’est bloqué. Rien d’urgent.' };
  return { niveau: 'ok', titre: 'Tout va bien.', sous: 'Rien à faire. Si quelque chose casse, vous le saurez ici.' };
}
export const ETAT = { ok: 'Tout va bien', a_voir: 'À voir', grave: 'En panne' };
const mo = (o) => (o >= 1e9 ? `${(o / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}\u00a0Go` : `${chiffre(Math.max(1, Math.round(o / 1e6)))}\u00a0Mo`);
export const consomme = (x) => { const t = (k) => x.mois.candidat[k] + x.mois.equipe[k], min = Math.round(t('voix') / 60); return `${mo(t('octets'))}, ${pluriel(t('fichiers'), 'fichier')}${min ? `, ${chiffre(min)}\u00a0min de vocal` : ''}`; };
/** Six lignes au plus. Ce qui coûte moins d'un centime se dit d'un mot ; si tout est là, le total suffit. */
export function lignesCout(l) {
  const vues = l.filter((x) => x.n >= .01).slice(0, 5), reste = l.filter((x) => !vues.includes(x)).reduce((t, x) => t + x.n, 0);
  return reste && vues.length ? [...vues, { nom: 'Tout le reste', n: reste }] : vues;
}
/** Où en est le budget, en parts de cent : dépensé, et prévu. */
export const budget = (c) => ({ depense: Math.min(100, c.depense / c.budget * 100), prevu: Math.min(100, c.prevu / c.budget * 100) });
