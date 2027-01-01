// Les candidatures du candidat. Il les ajoute et les fait avancer ; il envoie toujours lui-même (jamais d'envoi d'ici).
import { nouvelIdentifiant } from '../../../../shared/src/index.mts';
import { RefusModule, type ModuleServeur } from '../noyau.mts';

export const ETAPES = ['envoyee', 'relancee', 'entretien', 'proposition', 'signee', 'refusee'] as const;
export type Etape = (typeof ETAPES)[number];
export type Candidature = { id: string; entreprise: string; poste: string; lien: string | null; etape: Etape; envoyeeLe: string; bougeLe: string };
/** Un document : des parties libres, dans l'ordre voulu. Le patch, le CV envoyé et la lettre ont la même forme. */
export type Partie = { titre: string; texte?: string; points?: string[] };
export type Documents = { patch?: Partie[]; cv?: Partie[]; lettre?: Partie[] };
export const MAXIMUM = 300;
/** `d-` : les documents, rangés à part. L'équipe écrit le patch sans gêner le candidat qui change une étape. */
export const cleDe = (id: string) => `c-${id}`, cleDocuments = (id: string) => `d-${id}`;

const ligne = (v: unknown, max: number) => { const t = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : ''; return t && t.length <= max ? t : undefined; };
const lienSur = (v: unknown): string | null | undefined => {
  if (v === undefined || v === null || v === '') return null;
  try { const u = new URL(String(v).trim()); return u.protocol === 'https:' && !u.username && u.href.length <= 800 ? u.href : undefined; } catch { return undefined; }
};
const avecVersion = (f: { valeur: Candidature; version: number }) => ({ ...f.valeur, version: f.version });

export const candidatures: ModuleServeur = {
  id: 'candidatures', etat: 'ouvert',
  routes: {
    'GET ': async ({ rayon }) => ({ candidatures: (await rayon.lister<Candidature>('c-')).map(avecVersion).sort((a, b) => b.bougeLe.localeCompare(a.bougeLe)) }),
    'POST ': async ({ rayon, corps, maintenant }) => {
      const o = corps() as Record<string, unknown>, entreprise = ligne(o.entreprise, 80), poste = ligne(o.poste, 120), lien = lienSur(o.lien);
      if (!entreprise) throw new RefusModule(422, 'donnees_invalides', 'Indiquez le nom de l’entreprise.');
      if (!poste) throw new RefusModule(422, 'donnees_invalides', 'Indiquez le poste.');
      if (lien === undefined) throw new RefusModule(422, 'donnees_invalides', 'Ce lien n’a pas l’air juste. Copiez-le depuis l’annonce.');
      if ((await rayon.lister('c-')).length >= MAXIMUM) throw new RefusModule(409, 'trop_de_candidatures', 'Votre liste est pleine. Parlez-en à votre accompagnant.');
      const quand = maintenant.toISOString(), id = nouvelIdentifiant();
      return avecVersion(await rayon.ecrire<Candidature>(cleDe(id), { id, entreprise, poste, lien, etape: 'envoyee', envoyeeLe: quand, bougeLe: quand }, 0));
    },
    'PUT /etape': async ({ rayon, corps, maintenant }) => {
      const o = corps() as Record<string, unknown>, etape = ETAPES.find((e) => e === o.etape), f = typeof o.id === 'string' ? await rayon.lire<Candidature>(cleDe(o.id)) : undefined;
      if (!f) throw new RefusModule(404, 'ressource_introuvable', 'Cette candidature n’existe plus.');
      if (!etape) throw new RefusModule(422, 'donnees_invalides', 'Choisissez une étape.');
      return avecVersion(await rayon.ecrire<Candidature>(cleDe(f.valeur.id), { ...f.valeur, etape, bougeLe: maintenant.toISOString() }, Number(o.version)));
    },
  },
};
