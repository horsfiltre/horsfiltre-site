// Les CV : un par domaine, jamais un seul pour tout. L'équipe et le candidat modifient le même texte ; un numéro de version
// empêche l'un d'effacer l'autre.
import { nouvelIdentifiant } from '../../../../shared/src/index.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import { introuvable, ligne, objet, refuser, texteLong, version } from './outils.mts';

export type Cv = { id: string; domaine: string; texte: string; modifieLe: string; par: 'equipe' | 'candidat'; accordLe: string | null };
const MAXIMUM = 12;
const liste = async ({ rayon }: ContexteModule) => ({ cv: (await rayon.lister<Cv>('v-')).map((f) => ({ ...f.valeur, version: f.version })).sort((a, b) => a.domaine.localeCompare(b.domaine, 'fr')) });

export const cv: ModuleServeur = {
  id: 'cv', etat: 'ouvert',
  routes: {
    'GET ': liste,
    'PUT ': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), f = await rayon.lire<Cv>(`v-${String(o.id ?? '')}`), texte = texteLong(o.texte);
      if (!f) return introuvable('Ce CV n’existe plus.');
      if (!texte) return refuser('Un CV ne peut pas être vide.');
      const r = await rayon.ecrire<Cv>(`v-${f.valeur.id}`, { ...f.valeur, texte, modifieLe: maintenant.toISOString(), par: 'candidat', accordLe: maintenant.toISOString() }, version(o.version));
      return { ...r.valeur, version: r.version };
    },
    'PUT /accord': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), f = await rayon.lire<Cv>(`v-${String(o.id ?? '')}`);
      if (!f) return introuvable('Ce CV n’existe plus.');
      const r = await rayon.ecrire<Cv>(`v-${f.valeur.id}`, { ...f.valeur, accordLe: maintenant.toISOString() }, version(o.version));
      return { ...r.valeur, version: r.version };
    },
  },
  equipe: {
    'GET ': liste,
    'PUT ': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), domaine = ligne(o.domaine, 60) ?? refuser('Indiquez le domaine de ce CV.'), texte = texteLong(o.texte) || refuser('Un CV ne peut pas être vide.');
      const f = o.id ? await rayon.lire<Cv>(`v-${String(o.id)}`) : undefined;
      if (o.id && !f) return introuvable('Ce CV n’existe plus.');
      if (!f && (await rayon.lister('v-')).length >= MAXIMUM) return refuser('Douze CV, c’est déjà beaucoup.', 409, 'trop_de_cv');
      const id = f?.valeur.id ?? nouvelIdentifiant();
      const r = await rayon.ecrire<Cv>(`v-${id}`, { id, domaine, texte, modifieLe: maintenant.toISOString(), par: 'equipe', accordLe: null }, f ? version(o.version) : 0);
      return { ...r.valeur, version: r.version };
    },
  },
};
