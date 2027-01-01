// L'accompagnement : ce qui bloquait, où la personne en est, et le paiement. Jamais un compteur de refus.
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import type { Candidature } from './candidatures.mts';
import type { Entretien } from './entretiens.mts';
import { objet, texteLong, version } from './outils.mts';

/** `bloquait` : un texte, une ligne par point, « ce qui bloquait > ce qui a changé ». */
export type Parcours = { bloquait: string; acompte: 'a_venir' | 'attendu' | 'recu'; solde: 'sans_objet' | 'attendu' | 'recu' };
const DEPART: Parcours = { bloquait: '', acompte: 'a_venir', solde: 'sans_objet' };
const lire = async ({ rayon, autre, candidat }: ContexteModule) => {
  const [p, c, e] = await Promise.all([rayon.lire<Parcours>('p'), autre('candidatures').lister<Candidature>('c-'), autre('entretiens').lister<Entretien>('e-')]);
  const entretiens = e.map((f) => f.valeur.debut).sort(), reponses = c.flatMap(({ valeur: v }) => (['entretien', 'proposition', 'signee'].includes(v.etape) ? [v.bougeLe] : [])).sort();
  const signee = c.find((f) => f.valeur.etape === 'signee')?.valeur;
  return { ...DEPART, ...p?.valeur, version: p?.version ?? 0, depuis: candidat.premiereVisite, candidatures: c.length, entretiens, reponses, signature: signee ? { entreprise: signee.entreprise, etoffe: signee.etoffe, le: signee.bougeLe } : null };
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
