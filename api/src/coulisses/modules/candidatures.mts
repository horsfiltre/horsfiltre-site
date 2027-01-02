// Les candidatures, et le dossier de chacune. Le candidat les ajoute, les fait avancer et envoie toujours lui-même.
// L'équipe écrit les documents : le patch, le CV envoyé, la lettre, le message au recruteur, l'offre gardée.
import { nouvelIdentifiant } from '../../../../shared/src/index.mts';
import { trierTaches, type ContexteModule, type ModuleServeur, type Tache } from '../noyau.mts';
import type { Aide, Cv } from './cv.mts';
import type { Entretien } from './entretiens.mts';
import { introuvable, lienSur, ligne, objet, refuser, texteLong, version } from './outils.mts';

/** `a_relire` : l'équipe regarde avant l'envoi. `prete` : elle a donné son feu vert. Ces deux-là ne se choisissent pas à la main. */
export const ETAPES = ['a_relire', 'prete', 'envoyee', 'relancee', 'entretien', 'proposition', 'signee', 'refusee'] as const;
export type Etape = (typeof ETAPES)[number];
/** `etoffe` : la couleur de son affiche. Choisie une fois, elle ne change plus : c'est à elle qu'on reconnaît l'entreprise. */
export type Candidature = { id: string; entreprise: string; poste: string; lien: string | null; etape: Etape; /** Le jour où elle a été ajoutée, qu'elle soit partie ou non. */ envoyeeLe: string; bougeLe: string; etoffe: number; passages?: Passages };
/** Le jour de chaque étape vraiment passée. Ajoutée « déjà envoyée » : le jour de l'envoi n'est pas connu, il n'y est pas. */
export type Passages = Partial<Record<Etape, string>>;
export const FINIES: readonly Etape[] = ['signee', 'refusee'];
const AVANT_ENVOI: readonly Etape[] = ['a_relire', 'prete'];
/** Revenir en arrière corrige une erreur de doigt : ce qui venait après n'a pas eu lieu. La première date d'une étape reste la bonne. */
export function avancer(c: Candidature, etape: Etape, quand: string): Candidature {
  const garde = Object.fromEntries(Object.entries(c.passages ?? {}).filter(([e]) => ETAPES.indexOf(e as Etape) < ETAPES.indexOf(etape))) as Passages;
  return { ...c, etape, bougeLe: quand, passages: { ...garde, [etape]: c.passages?.[etape] ?? quand } };
}
/** Est-elle vraiment partie ? Une candidature abandonnée avant l'envoi ne compte pas comme envoyée. */
export const partie = (c: Candidature) => (c.etape === 'refusee' && c.passages?.a_relire ? ETAPES.slice(2, 7).some((e) => c.passages![e]) : !AVANT_ENVOI.includes(c.etape));
export const DOCUMENTS = ['patch', 'lettre', 'message', 'offre', 'entreprise'] as const;
export type Documents = Partial<Record<(typeof DOCUMENTS)[number], string>>;
/** L'offre imprimée par l'équipe, en PDF. Rangée en morceaux sous son empreinte ; seule cette fiche dit qu'elle est complète. */
export type Impression = { empreinte: string; pages: number; morceaux: number; le: string };
export const MAXIMUM = 300, ETOFFES = 6;
/** `c-` la candidature, `d-` ses documents : l'équipe écrit sans gêner le candidat qui change une étape au même moment. */
export const cleDe = (id: string) => `c-${id}`, cleDocuments = (id: string) => `d-${id}`;

async function tout({ rayon }: ContexteModule) {
  const [liste, documents, impressions] = await Promise.all([rayon.lister<Candidature>('c-'), rayon.lister<Documents>('d-'), rayon.lister<Impression>('i-')]);
  const offres = new Map(impressions.map((f) => [f.cle.slice(2), f.valeur])), par = new Map(documents.map((d) => [d.cle.slice(2), d]));
  return { candidatures: liste.map((f) => ({ ...f.valeur, version: f.version, documents: par.get(f.valeur.id)?.valeur ?? {}, versionDocuments: par.get(f.valeur.id)?.version ?? 0, impression: offres.get(f.valeur.id) ?? null })).sort((a, b) => b.bougeLe.localeCompare(a.bougeLe)) };
}

async function ajouter({ rayon, corps, maintenant }: ContexteModule) {
  const o = objet(corps()), entreprise = ligne(o.entreprise, 80) ?? refuser('Indiquez le nom de l’entreprise.'), poste = ligne(o.poste, 120) ?? refuser('Indiquez le poste.'), lien = lienSur(o.lien), etape = o.etape === 'a_relire' ? 'a_relire' as const : 'envoyee' as const;
  if (lien === undefined) return refuser('Ce lien n’a pas l’air juste. Copiez-le depuis l’annonce.');
  const deja = await rayon.lister<Candidature>('c-');
  if (deja.length >= MAXIMUM) return refuser('Votre liste est pleine. Parlez-en à votre accompagnant.', 409, 'trop_de_candidatures');
  // La couleur la moins portée : deux affiches voisines ne se ressemblent pas.
  const portees = Array.from({ length: ETOFFES }, (_, i) => deja.filter((f) => f.valeur.etoffe === i).length), etoffe = portees.indexOf(Math.min(...portees));
  const quand = maintenant.toISOString(), id = nouvelIdentifiant();
  const f = await rayon.ecrire<Candidature>(cleDe(id), { id, entreprise, poste, lien, etape, envoyeeLe: quand, bougeLe: quand, etoffe, passages: etape === 'a_relire' ? { a_relire: quand } : {} }, 0);
  return { ...f.valeur, version: f.version, documents: {}, versionDocuments: 0, impression: null };
}

const MORCEAU_MAX = 100_000, MORCEAUX_MAX = 80, PAR_LECTURE = 24, cleMorceau = (e: string, i: number) => `p-${e}-${String(i).padStart(3, '0')}`;
const empreinteSure = (v: unknown) => (typeof v === 'string' && /^[0-9a-f]{40}$/.test(v) ? v : refuser('Ce fichier est abîmé. Recommencez.'));
const entier = (v: unknown, min: number, max: number) => (Number.isInteger(v) && Number(v) >= min && Number(v) <= max ? Number(v) : refuser('Ce fichier est abîmé. Recommencez.'));
/** Le PDF revient en plusieurs fois : une réponse de l'API a une taille limitée. */
async function lireImpression({ rayon, corps }: ContexteModule) {
  const o = objet(corps()), f = await rayon.lire<Impression>(`i-${String(o.id ?? '').slice(0, 40)}`), de = entier(o.de ?? 0, 0, MORCEAUX_MAX);
  if (!f) return introuvable('L’offre n’a pas encore été gardée.');
  const m = await Promise.all(Array.from({ length: Math.max(0, Math.min(PAR_LECTURE, f.valeur.morceaux - de)) }, (_, i) => rayon.lire<string>(cleMorceau(f.valeur.empreinte, de + i))));
  if (m.some((x) => !x)) return introuvable('L’offre n’est plus entière.');
  return { ...f.valeur, pdf: m.map((x) => x!.valeur).join(''), suite: de + m.length < f.valeur.morceaux ? de + m.length : null };
}

const PLUS_TARD_MS = 2 * 3_600_000, ENTRETIEN_PROCHE_MS = 3 * 86_400_000;
/** « Plus tard » ne vaut que pour la chose remise : si le candidat se retrouve bloqué entre-temps, l'offre revient aussitôt. */
type Remise = { quoi: string; jusqua: string };
const RELANCE_MS = 7 * 86_400_000;
/** Une chose au plus par offre : la plus pressée. Réglée, la suivante prend sa place. */
async function taches(c: ContexteModule): Promise<(Tache & { jusqua: string | null })[]> {
  const [{ candidatures: l }, cvs, aides, rdv, remises] = await Promise.all([tout(c), c.autre('cv').lister<Cv>('l-'), c.autre('cv').lister<Aide>('a-'), c.autre('entretiens').lister<Entretien>('e-'), c.rayon.lister<Remise>('s-')]);
  const t = c.maintenant.getTime(), cv = new Map(cvs.map((f) => [f.valeur.candidatureId, f.valeur])), aide = new Map(aides.map((f) => [f.valeur.id, f.valeur])), remise = new Map(remises.map((f) => [f.cle.slice(2), f.valeur]));
  for (const { valeur: e } of rdv) { c.revoir(Date.parse(e.debut) - ENTRETIEN_PROCHE_MS); c.revoir(Date.parse(e.debut)); } for (const { valeur: r } of remises) c.revoir(Date.parse(r.jusqua));
  return l.flatMap((x) => {
    if (['refusee', 'signee'].includes(x.etape)) return [];
    const v = cv.get(x.id), bloque = aide.get(x.id), avantEnvoi = ['a_relire', 'prete'].includes(x.etape);
    const proche = rdv.map((f) => f.valeur).filter((e) => e.candidatureId === x.id && !e.questions && Date.parse(e.debut) > t && Date.parse(e.debut) - t < ENTRETIEN_PROCHE_MS).sort((a, b) => a.debut.localeCompare(b.debut))[0];
    const [quoi, depuis] = bloque ? ['bloque', bloque.le] as const : v?.aLire && v.actuelle ? ['relire', v.actuelle.le] as const : x.etape === 'a_relire' && v?.actuelle && !v.proposee ? ['feu_vert', v.actuelle.le] as const
      : x.lien && !x.impression ? ['offre', x.envoyeeLe] as const : !avantEnvoi && !x.documents.patch ? ['patch', x.bougeLe] as const : proche ? ['entretien', proche.debut] as const : [null, ''] as const;
    if (!quoi) return [];
    const r = remise.get(x.id);
    return [{ quoi, depuis, candidatureId: x.id, titre: x.entreprise, poste: x.poste, jusqua: r?.quoi === quoi && Date.parse(r.jusqua) > t ? r.jusqua : null }];
  });
}

export const candidatures: ModuleServeur = {
  id: 'candidatures', etat: 'ouvert', lit: ['cv', 'entretiens'],
  aFaire: async (c) => (await taches(c)).filter((t) => !t.jusqua).map(({ jusqua: _j, ...t }) => t),
  async nouvelles(c) {
    const [{ candidatures: l }, cvs, rdv] = await Promise.all([tout(c), c.autre('cv').lister<Cv>('l-'), c.autre('entretiens').lister<Entretien>('e-')]), repondu = new Set(rdv.map((f) => f.valeur.candidatureId)), cv = new Map(cvs.map((f) => [f.valeur.candidatureId, f.valeur]));
    return l.filter((x) => !['refusee', 'signee'].includes(x.etape)).flatMap((x) => {
      c.revoir(Date.parse(x.passages?.envoyee ?? x.bougeLe) + RELANCE_MS);
      const p = cv.get(x.id)?.proposee, un = (cle: string, texte: string) => ({ cle: `${cle}:${x.id}`, titre: x.entreprise, texte });
      return [p ? un(`cv-${p.empreinte}`, cv.get(x.id)?.actuelle ? `${c.accompagnant} a repris votre CV. Voyez ce qui change.` : `${c.accompagnant} a écrit votre CV. Dites si c’est bien vous.`) : null, x.etape === 'prete' && !p ? un('feu', 'Feu vert. Votre candidature peut partir.') : null, x.documents.patch ? un('patch', 'Votre patch est prêt.') : null,
        x.etape === 'envoyee' && !repondu.has(x.id) && x.documents.message && c.maintenant.getTime() - Date.parse(x.passages?.envoyee ?? x.bougeLe) >= RELANCE_MS ? un('relance', 'Toujours pas de réponse ? Votre relance est écrite.') : null].filter((y) => y !== null);
    });
  },
  routes: {
    'GET ': tout,
    'POST ': ajouter,
    'PUT /etape': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), etape = ETAPES.slice(2).find((e) => e === o.etape) ?? refuser('Choisissez une étape.'), f = typeof o.id === 'string' ? await rayon.lire<Candidature>(cleDe(o.id)) : undefined;
      if (!f) return introuvable('Cette candidature n’existe plus.');
      const r = await rayon.ecrire<Candidature>(cleDe(f.valeur.id), avancer(f.valeur, etape, maintenant.toISOString()), version(o.version));
      return { ...r.valeur, version: r.version };
    },
    'POST /impression': lireImpression,
  },
  equipe: {
    'GET ': async (c) => { const [t, l] = await Promise.all([tout(c), taches(c)]); return { ...t, taches: trierTaches(l) }; },
    'PUT /plus-tard': async (c) => {
      const o = objet(c.corps()), x = (await taches(c)).find((y) => y.candidatureId === o.id);
      if (!x) return introuvable('Cette chose est déjà réglée.');
      const jusqua = new Date(c.maintenant.getTime() + PLUS_TARD_MS), k = `s-${x.candidatureId}`, f = await c.rayon.lire(k);
      await c.rayon.ecrire<Remise>(k, { quoi: x.quoi, jusqua: jusqua.toISOString() }, f?.version ?? 0, Math.ceil(jusqua.getTime() / 1000));
      return { jusqua: jusqua.toISOString() };
    },
    'POST ': ajouter,
    'POST /impression': lireImpression,
    /** Un morceau du PDF. Il s'efface seul si le dépôt n'est jamais terminé. */
    'PUT /impression/morceau': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), e = empreinteSure(o.empreinte), i = entier(o.i, 0, MORCEAUX_MAX - 1), m = o.morceau;
      if (!(await rayon.lire(cleDe(String(o.id ?? ''))))) return introuvable('Cette candidature n’existe plus.');
      if (typeof m !== 'string' || !m || m.length > MORCEAU_MAX || !/^[A-Za-z0-9+/]+={0,2}$/.test(m) || (i === 0 && !m.startsWith('JVBERi'))) return refuser('Ce fichier n’est pas un PDF.');
      const k = cleMorceau(e, i), f = await rayon.lire(k);
      await rayon.ecrire(k, m, f?.version ?? 0, Math.floor(maintenant.getTime() / 1000) + 2 * 86_400);
      return {};
    },
    /** Tout est arrivé : les morceaux restent pour de bon, et le candidat voit l'offre. */
    'PUT /impression': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), e = empreinteSure(o.empreinte), n = entier(o.morceaux, 1, MORCEAUX_MAX), pages = entier(o.pages, 1, 40), texte = texteLong(o.texte ?? ''), id = String(o.id ?? '');
      if (!(await rayon.lire(cleDe(id)))) return introuvable('Cette candidature n’existe plus.');
      const m = await Promise.all(Array.from({ length: n }, (_, i) => rayon.lire<string>(cleMorceau(e, i))));
      if (m.some((x) => !x)) return refuser('Le fichier n’est pas arrivé entier. Recommencez.', 409, 'incomplet');
      await Promise.all(m.map((x, i) => rayon.ecrire(cleMorceau(e, i), x!.valeur, x!.version)));
      const avant = await rayon.lire<Impression>(`i-${id}`);
      await rayon.ecrire<Impression>(`i-${id}`, { empreinte: e, pages, morceaux: n, le: maintenant.toISOString() }, avant?.version ?? 0);
      const d = await rayon.lire<Documents>(cleDocuments(id)), { offre: _ancienne, ...reste } = d?.valeur ?? {};
      await rayon.ecrire<Documents>(cleDocuments(id), texte ? { ...reste, offre: texte } : reste, d?.version ?? 0);
      // La même page peut servir à deux candidatures : on n'efface l'ancienne que si plus personne ne la montre.
      const vieille = avant?.valeur; if (vieille && vieille.empreinte !== e && !(await rayon.lister<Impression>('i-')).some((x) => x.valeur.empreinte === vieille.empreinte)) await Promise.all(Array.from({ length: vieille.morceaux }, (_, i) => rayon.supprimer(cleMorceau(vieille.empreinte, i))));
      return {};
    },
    'PUT /feu-vert': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), f = await rayon.lire<Candidature>(cleDe(String(o.id ?? '')));
      if (!f) return introuvable('Cette candidature n’existe plus.');
      if (f.valeur.etape !== 'a_relire') return { ...f.valeur, version: f.version }; // déjà donné, ou déjà partie
      const r = await rayon.ecrire<Candidature>(cleDe(f.valeur.id), avancer(f.valeur, 'prete', maintenant.toISOString()), version(o.version));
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
