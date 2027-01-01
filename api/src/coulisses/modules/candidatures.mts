// Les candidatures, et le dossier de chacune. Le candidat les ajoute, les fait avancer et envoie toujours lui-même.
// L'équipe écrit les documents : le patch, le CV envoyé, la lettre, le message au recruteur, l'offre gardée.
import { nouvelIdentifiant } from '../../../../shared/src/index.mts';
import type { ContexteModule, ModuleServeur } from '../noyau.mts';
import type { Cv } from './cv.mts';
import { compte, introuvable, lienSur, ligne, objet, refuser, texteLong, version } from './outils.mts';

/** `a_relire` : l'équipe regarde avant l'envoi. `prete` : elle a donné son feu vert. Ces deux-là ne se choisissent pas à la main. */
export const ETAPES = ['a_relire', 'prete', 'envoyee', 'relancee', 'entretien', 'proposition', 'signee', 'refusee'] as const;
export type Etape = (typeof ETAPES)[number];
/** `etoffe` : la couleur de son affiche. Choisie une fois, elle ne change plus : c'est à elle qu'on reconnaît l'entreprise. */
export type Candidature = { id: string; entreprise: string; poste: string; lien: string | null; etape: Etape; envoyeeLe: string; bougeLe: string; etoffe: number };
export const DOCUMENTS = ['patch', 'lettre', 'message', 'offre', 'entreprise'] as const;
export type Documents = Partial<Record<(typeof DOCUMENTS)[number], string>>;
export const MAXIMUM = 300, ETOFFES = 6;
/** `c-` la candidature, `d-` ses documents : l'équipe écrit sans gêner le candidat qui change une étape au même moment. */
export const cleDe = (id: string) => `c-${id}`, cleDocuments = (id: string) => `d-${id}`;

async function tout({ rayon }: ContexteModule) {
  const [liste, documents] = await Promise.all([rayon.lister<Candidature>('c-'), rayon.lister<Documents>('d-')]);
  const par = new Map(documents.map((d) => [d.cle.slice(2), d]));
  return { candidatures: liste.map((f) => ({ ...f.valeur, version: f.version, documents: par.get(f.valeur.id)?.valeur ?? {}, versionDocuments: par.get(f.valeur.id)?.version ?? 0 })).sort((a, b) => b.bougeLe.localeCompare(a.bougeLe)) };
}

async function ajouter({ rayon, corps, maintenant }: ContexteModule) {
  const o = objet(corps()), entreprise = ligne(o.entreprise, 80) ?? refuser('Indiquez le nom de l’entreprise.'), poste = ligne(o.poste, 120) ?? refuser('Indiquez le poste.'), lien = lienSur(o.lien), offre = texteLong(o.offre ?? ''), etape = o.etape === 'a_relire' ? 'a_relire' as const : 'envoyee' as const;
  if (lien === undefined) return refuser('Ce lien n’a pas l’air juste. Copiez-le depuis l’annonce.');
  const deja = await rayon.lister<Candidature>('c-');
  if (deja.length >= MAXIMUM) return refuser('Votre liste est pleine. Parlez-en à votre accompagnant.', 409, 'trop_de_candidatures');
  // La couleur la moins portée : deux affiches voisines ne se ressemblent pas.
  const portees = Array.from({ length: ETOFFES }, (_, i) => deja.filter((f) => f.valeur.etoffe === i).length), etoffe = portees.indexOf(Math.min(...portees));
  const quand = maintenant.toISOString(), id = nouvelIdentifiant();
  const f = await rayon.ecrire<Candidature>(cleDe(id), { id, entreprise, poste, lien, etape, envoyeeLe: quand, bougeLe: quand, etoffe }, 0);
  // L'annonce disparaît souvent du site de l'entreprise : sa copie, elle, reste ici.
  const d = offre ? await rayon.ecrire<Documents>(cleDocuments(id), { offre }, 0) : undefined;
  return { ...f.valeur, version: f.version, documents: d?.valeur ?? {}, versionDocuments: d?.version ?? 0 };
}

export const candidatures: ModuleServeur = {
  id: 'candidatures', etat: 'ouvert', lit: ['cv'],
  aFaire: async (c) => {
    const [{ candidatures: l }, cv] = await Promise.all([tout(c), c.autre('cv').lister<Cv>('l-')]), lus = new Set(cv.filter((f) => f.valeur.actuelle && !f.valeur.aLire).map((f) => f.valeur.candidatureId));
    return [...compte(l.filter((x) => x.etape === 'a_relire' && lus.has(x.id)).length, 'Un feu vert à donner', 'feux verts à donner'), ...compte(l.filter((x) => !['a_relire', 'prete', 'refusee', 'signee'].includes(x.etape) && !x.documents.patch).length, 'Un patch à écrire', 'patchs à écrire')];
  },
  routes: {
    'GET ': tout,
    'POST ': ajouter,
    'PUT /etape': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), etape = ETAPES.slice(2).find((e) => e === o.etape) ?? refuser('Choisissez une étape.'), f = typeof o.id === 'string' ? await rayon.lire<Candidature>(cleDe(o.id)) : undefined;
      if (!f) return introuvable('Cette candidature n’existe plus.');
      const r = await rayon.ecrire<Candidature>(cleDe(f.valeur.id), { ...f.valeur, etape, bougeLe: maintenant.toISOString() }, version(o.version));
      return { ...r.valeur, version: r.version };
    },
    'PUT /offre': async ({ rayon, corps }) => {
      const o = objet(corps()), offre = texteLong(o.texte) || refuser('Collez le texte de l’annonce.'), id = String(o.id ?? '');
      if (!(await rayon.lire(cleDe(id)))) return introuvable('Cette candidature n’existe plus.');
      const avant = await rayon.lire<Documents>(cleDocuments(id)), r = await rayon.ecrire<Documents>(cleDocuments(id), { ...avant?.valeur, offre }, version(o.version));
      return { documents: r.valeur, versionDocuments: r.version };
    },
  },
  equipe: {
    'GET ': tout,
    'POST ': ajouter,
    'PUT /feu-vert': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), f = await rayon.lire<Candidature>(cleDe(String(o.id ?? '')));
      if (!f) return introuvable('Cette candidature n’existe plus.');
      if (f.valeur.etape !== 'a_relire') return { ...f.valeur, version: f.version }; // déjà donné, ou déjà partie
      const r = await rayon.ecrire<Candidature>(cleDe(f.valeur.id), { ...f.valeur, etape: 'prete', bougeLe: maintenant.toISOString() }, version(o.version));
      return { ...r.valeur, version: r.version };
    },
    'PUT /document': async ({ rayon, corps }) => {
      const o = objet(corps()), quoi = DOCUMENTS.find((d) => d === o.quoi) ?? refuser('Document inconnu.'), t = texteLong(o.texte), id = String(o.id ?? '');
      if (!(await rayon.lire(cleDe(id)))) return introuvable('Cette candidature n’existe plus.');
      const avant = await rayon.lire<Documents>(cleDocuments(id)), { [quoi]: _ancien, ...reste } = avant?.valeur ?? {};
      const r = await rayon.ecrire<Documents>(cleDocuments(id), t ? { ...reste, [quoi]: t } : reste, version(o.version));
      return { documents: r.valeur, versionDocuments: r.version };
    },
  },
};
