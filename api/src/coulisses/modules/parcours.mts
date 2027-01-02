// L'accompagnement : ce qui bloquait, où la personne en est, et le paiement. Jamais un compteur de refus.
import { FINIES, partie } from './candidatures.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import type { Candidature } from './candidatures.mts';
import type { Entretien } from './entretiens.mts';
import { objet, texteLong, version } from './outils.mts';

/** `bloquait` : un texte, une ligne par point, « ce qui bloquait > ce qui a changé ». */
export type Parcours = { bloquait: string; acompte: 'a_venir' | 'attendu' | 'recu'; solde: 'sans_objet' | 'attendu' | 'recu' };
const DEPART: Parcours = { bloquait: '', acompte: 'a_venir', solde: 'sans_objet' };
/** La seule source de « Où vous en êtes ». L'écran met en mots (coulisses/js/bilan.js), il ne recompte rien. */
export function compter(candidatures: readonly Candidature[], liste: readonly Entretien[]) {
  const par = new Map(candidatures.map((c) => [c.id, c])), finie = (c: Candidature) => FINIES.includes(c.etape), enCours = candidatures.filter((c) => !finie(c));
  // Un entretien encore à venir quand la candidature s'est finie n'a pas eu lieu, sauf s'il a été raconté.
  const entretiens = liste.filter((e) => { const c = par.get(e.candidatureId); return c && (!finie(c) || Boolean(e.retour) || e.debut <= c.bougeLe); }), rencontre = new Map([...entretiens].sort((a, b) => b.debut.localeCompare(a.debut)).map((e) => [e.candidatureId, e.debut]));
  /** Une entreprise qui a proposé un entretien ou un contrat s'est intéressée, même si elle a dit non ensuite. */
  const interet = (c: Candidature) => (['entretien', 'proposition', 'signee'] as const).flatMap((e) => c.passages?.[e] ?? (c.etape === e ? c.bougeLe : [])).sort()[0] ?? rencontre.get(c.id) ?? [];
  return {
    candidatures: candidatures.length, envoyees: candidatures.filter(partie).length, enCours: enCours.length,
    enAttente: enCours.filter((c) => ['envoyee', 'relancee'].includes(c.etape) && !rencontre.has(c.id)).length,
    enDiscussion: enCours.filter((c) => ['entretien', 'proposition'].includes(c.etape) || rencontre.has(c.id)).length,
    interesses: candidatures.flatMap(interet).sort(), entretiens: entretiens.map((e) => e.debut).sort(),
  };
}
const lire = async ({ rayon, autre, candidat }: ContexteModule) => {
  const [p, c, e] = await Promise.all([rayon.lire<Parcours>('p'), autre('candidatures').lister<Candidature>('c-'), autre('entretiens').lister<Entretien>('e-')]);
  const signee = c.find((f) => f.valeur.etape === 'signee')?.valeur;
  return { ...DEPART, ...p?.valeur, version: p?.version ?? 0, depuis: candidat.premiereVisite, ...compter(c.map((f) => f.valeur), e.map((f) => f.valeur)), signature: signee ? { entreprise: signee.entreprise, etoffe: signee.etoffe, le: signee.bougeLe } : null };
};
export const parcours: ModuleServeur = {
  id: 'parcours', etat: 'ouvert', lit: ['candidatures', 'entretiens'],
  routes: { 'GET ': lire },
  equipe: {
    'GET ': lire,
    'PUT ': async ({ rayon, corps }) => {
      const o = objet(corps()), acompte = (['a_venir', 'attendu', 'recu'] as const).find((x) => x === o.acompte) ?? 'a_venir', solde = (['sans_objet', 'attendu', 'recu'] as const).find((x) => x === o.solde) ?? 'sans_objet';
      const r = await rayon.ecrire<Parcours>('p', { bloquait: texteLong(o.bloquait ?? '', 2000), acompte, solde }, version(o.version));
      return { ...r.valeur, version: r.version };
    },
  },
};
