// Les CV. Un code LaTeX entre, le moteur en fait un PDF, et c'est toujours le candidat qui confirme.
//   - Une « feuille » est un code et son PDF, rangés sous l'empreinte du code : elle ne change jamais, et le même code ne se refait pas.
//   - Un « CV » désigne une feuille : un CV de base par domaine, ou le CV d'une candidature. Les anciennes versions restent.
//   - L'équipe propose, le candidat confirme. Tant qu'il n'a pas confirmé, sa version à lui reste la bonne.
import { createHash } from 'node:crypto';
import { nouvelIdentifiant } from '../../../../shared/src/index.mts';
import type { ContexteModule, ModuleServeur, Tache } from '../noyau.mts';
import type { Candidature } from './candidatures.mts';
import { introuvable, ligne, objet, refuser, texteLong, version } from './outils.mts';

export type Version = { empreinte: string; pages: number; le: string; par: 'equipe' | 'candidat' };
export type Cv = {
  id: string; domaine: string | null; candidatureId: string | null;
  /** Celle que le candidat a confirmée en dernier. */
  actuelle: Version | null;
  /** Celle que l'équipe propose, tant que le candidat n'a pas répondu. */
  proposee: Version | null;
  versions: Version[];
  /** Le candidat a changé quelque chose que l'équipe n'a pas encore ouvert. */
  aLire: boolean;
  /** Une petite image de la première page, pour reconnaître le CV d'un coup d'œil. */
  vignette: string | null;
  /** Ce que l'offre demande, et la phrase qui le prouve. Lu par Claude, contrôlé à l'écran contre l'offre et la page. */
  analyse: Demande[] | null;
};
export type Demande = { demande: string; mots: string; poids: 'indispensable' | 'souhaite' | 'plus'; preuve: string | null; question: string | null };
type Feuille = { code: string; pages: number; manque: string[]; morceaux: number };
export type Aide = { id: string; code: string; ligne: number | null; dit: string; le: string };

const BASES_MAX = 12, VERSIONS_MAX = 30, MORCEAU = 300_000, CODE_MAX = 60_000, BROUILLON_JOURS = 2, CONSIGNES_MAX = 60_000;
const cle = (id: unknown) => `l-${String(id ?? '').slice(0, 40)}`;
const EMPREINTE = /^[0-9a-f]{40}$/;
const empreinteDe = (code: string) => createHash('sha256').update(code).digest('hex').slice(0, 40);
const vignetteSure = (v: unknown) => (typeof v === 'string' && v.length <= 60_000 && /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : null);
/** Ce texte vient d'une IA, par le candidat : des lignes courtes, en nombre compté, et rien d'autre. */
const lireDemandes = (v: unknown): Demande[] | null => {
  const l = (Array.isArray(v) ? v.slice(0, 14) : []).flatMap((x) => { const o = objet(x), demande = ligne(o.demande, 90), mots = ligne(o.mots, 300); return demande && mots ? [{ demande, mots, poids: (['indispensable', 'souhaite', 'plus'] as const).find((p) => p === o.poids) ?? 'souhaite' as const, preuve: ligne(o.preuve, 400) ?? null, question: ligne(o.question, 240) ?? null }] : []; });
  return l.length ? l : null;
};
const lireCode = (v: unknown) => { const t = texteLong(v, CODE_MAX); return t || refuser('Il manque le code du CV.'); };

const liste = async ({ rayon, commun }: ContexteModule) => {
  const [tous, consignes] = await Promise.all([rayon.lister<Cv>('l-'), commun.lire<{ texte: string }>('consignes')]);
  const vues = tous.map((f) => ({ ...f.valeur, version: f.version }));
  return { bases: vues.filter((c) => c.domaine).sort((a, b) => a.domaine!.localeCompare(b.domaine!, 'fr')), offres: vues.filter((c) => c.candidatureId).map(({ vignette: _v, ...c }) => c), consignes: Boolean(consignes?.valeur.texte) };
};

/** Un brouillon s'efface seul au bout de deux jours ; une feuille confirmée ou proposée reste. */
const expire = (maintenant: Date) => Math.floor(maintenant.getTime() / 1000) + BROUILLON_JOURS * 86_400;
async function fabriquer(c: ContexteModule) {
  const code = lireCode(objet(c.corps()).code), empreinte = empreinteDe(code), deja = await ouvrirFeuille(c, empreinte);
  if (deja) return { ok: true, empreinte, pages: deja.pages, manque: deja.manque, pdf: deja.pdf };
  const r = await c.fabriquer(code);
  if (!r.ok) return r;
  const fin = expire(c.maintenant), morceaux = Math.ceil(r.pdf.length / MORCEAU);
  // Le PDF d'abord, la feuille ensuite : une feuille lisible a toujours son PDF entier.
  await Promise.all(Array.from({ length: morceaux }, (_, i) => poser(c, `g-${empreinte}-${i}`, r.pdf.slice(i * MORCEAU, (i + 1) * MORCEAU), fin)));
  await poser<Feuille>(c, `f-${empreinte}`, { code, pages: r.pages, manque: r.manque, morceaux }, fin);
  return { ok: true, empreinte, pages: r.pages, manque: r.manque, pdf: r.pdf };
}
/** Écrit quoi qu'il y ait déjà : ces lignes-là portent le nom de leur contenu, deux écritures disent la même chose. */
async function poser<T>({ rayon }: ContexteModule, k: string, valeur: T, fin?: number) { const f = await rayon.lire(k); await rayon.ecrire<T>(k, valeur, f?.version ?? 0, fin); }
async function ouvrirFeuille({ rayon }: ContexteModule, empreinte: unknown) {
  if (typeof empreinte !== 'string' || !EMPREINTE.test(empreinte)) return undefined;
  const f = await rayon.lire<Feuille>(`f-${empreinte}`);
  if (!f) return undefined;
  const m = await Promise.all(Array.from({ length: f.valeur.morceaux }, (_, i) => rayon.lire<string>(`g-${empreinte}-${i}`)));
  return m.every(Boolean) ? { ...f.valeur, pdf: m.map((x) => x!.valeur).join('') } : undefined;
}
/** Ce qui est confirmé ou proposé ne doit plus s'effacer. */
async function garder(c: ContexteModule, empreinte: unknown) {
  const f = await ouvrirFeuille(c, empreinte);
  if (!f) return refuser('Cette page n’est plus là. Refaites-la, puis recommencez.', 409, 'feuille_absente');
  const { pdf, ...feuille } = f;
  await Promise.all(Array.from({ length: feuille.morceaux }, (_, i) => poser(c, `g-${empreinte}-${i}`, pdf.slice(i * MORCEAU, (i + 1) * MORCEAU))));
  await poser<Feuille>(c, `f-${empreinte}`, feuille);
  return feuille;
}
const rendre = (f: { valeur: Cv; version: number }) => ({ ...f.valeur, version: f.version });
const ajouter = (v: Version[], x: Version) => [x, ...v.filter((y) => y.empreinte !== x.empreinte)].slice(0, VERSIONS_MAX);

/** Le CV visé : celui qui existe, ou un nouveau pour cette candidature (ou, pour l'équipe, pour ce domaine). */
async function viser({ rayon, autre }: ContexteModule, o: Record<string, unknown>, equipe: boolean): Promise<{ cv: Cv; version: number }> {
  const neuf = (x: Partial<Cv>): Cv => ({ id: '', domaine: null, candidatureId: null, actuelle: null, proposee: null, versions: [], aLire: false, vignette: null, analyse: null, ...x });
  const id = typeof o.candidatureId === 'string' ? o.candidatureId : o.id;
  if (id) {
    const f = await rayon.lire<Cv>(cle(id));
    if (f) return { cv: f.valeur, version: version(o.version) };
    if (typeof o.candidatureId !== 'string' || !(await autre('candidatures').lire<Candidature>(`c-${o.candidatureId}`))) return introuvable('Ce CV n’existe plus.');
    return { cv: neuf({ id: o.candidatureId, candidatureId: o.candidatureId }), version: 0 };
  }
  if (!equipe) return introuvable('Ce CV n’existe plus.');
  const domaine = ligne(o.domaine, 60) ?? refuser('Indiquez le domaine de ce CV.'), bases = (await rayon.lister<Cv>('l-')).filter((f) => f.valeur.domaine);
  if (bases.length >= BASES_MAX) return refuser('Douze CV de base, c’est déjà beaucoup.', 409, 'trop_de_cv');
  return { cv: neuf({ id: nouvelIdentifiant(), domaine }), version: 0 };
}
async function lireFeuille(c: ContexteModule, avecCode: (empreinte: string) => Promise<boolean>) {
  const { empreinte } = objet(c.corps()), f = await ouvrirFeuille(c, empreinte);
  if (!f) return introuvable('Cette page n’est plus là.');
  return { empreinte, pages: f.pages, manque: f.manque, pdf: f.pdf, ...(await avecCode(String(empreinte)) ? { code: f.code } : {}) };
}
const consignes = async ({ commun }: ContexteModule) => { const f = await commun.lire<{ texte: string }>('consignes'); return { texte: f?.valeur.texte ?? '', version: f?.version ?? 0 }; };

export const cv: ModuleServeur = {
  id: 'cv', etat: 'ouvert', lit: ['candidatures'],
  // Les CV d'une candidature sont annoncés avec elle ; ici, seulement les CV de base.
  nouvelles: async (c) => (await c.rayon.lister<Cv>('l-')).flatMap(({ valeur: v }) => (v.proposee && !v.candidatureId ? [{ cle: `cv:${v.id}:${v.proposee.empreinte}`, titre: `Votre CV, ${v.domaine}`, texte: v.actuelle ? `${c.accompagnant} l’a repris. Voyez ce qui change.` : `${c.accompagnant} l’a écrit. Dites si c’est bien vous.` }] : [])),
  aFaire: async (c) => {
    const [tous, aides] = await Promise.all([c.rayon.lister<Cv>('l-'), c.rayon.lister<Aide>('a-')]), par = new Map(aides.map((f) => [f.valeur.id, f.valeur]));
    return tous.flatMap(({ valeur: v }): Tache[] => { const x = { candidatureId: null, titre: v.domaine }, aide = par.get(v.id); return !v.domaine ? [] : aide ? [{ ...x, quoi: 'bloque', depuis: aide.le }] : v.aLire && v.actuelle ? [{ ...x, quoi: 'relire', depuis: v.actuelle.le }] : []; });
  },
  routes: {
    'GET ': liste,
    'GET /consignes': consignes,
    'POST /fabriquer': fabriquer,
    // Le code d'un CV de base lui sert à préparer les autres ; pour une candidature, il ne voit que la page.
    'POST /lire': async (c) => lireFeuille(c, async (e) => (await c.rayon.lister<Cv>('l-')).some(({ valeur: v }) => v.domaine && [v.actuelle, v.proposee, ...v.versions].some((x) => x?.empreinte === e))),
    'PUT /confirmer': async (c) => {
      const o = objet(c.corps()), vise = await viser(c, o, false), f = await garder(c, o.empreinte);
      const v: Version = { empreinte: String(o.empreinte), pages: f.pages, le: c.maintenant.toISOString(), par: 'candidat' };
      const r = await c.rayon.ecrire<Cv>(cle(vise.cv.id), { ...vise.cv, actuelle: v, proposee: null, versions: ajouter(vise.cv.versions, v), aLire: true, vignette: vignetteSure(o.vignette), analyse: lireDemandes(o.analyse) }, vise.version);
      await c.rayon.supprimer(`a-${vise.cv.id}`); // il n'est plus bloqué
      return rendre(r);
    },
    'PUT /accord': async ({ rayon, corps, maintenant }) => {
      const o = objet(corps()), f = await rayon.lire<Cv>(cle(o.id)), p = f?.valeur.proposee;
      if (!f) return introuvable('Ce CV n’existe plus.');
      if (!p || p.empreinte !== o.empreinte) return refuser('Cette version vient de changer. Relisez-la, puis confirmez.', 409, 'deja_modifie');
      const v = { ...p, le: maintenant.toISOString() };
      return rendre(await rayon.ecrire<Cv>(cle(o.id), { ...f.valeur, actuelle: v, proposee: null, versions: ajouter(f.valeur.versions, v) }, version(o.version)));
    },
    'PUT /aide': async (c) => {
      const o = objet(c.corps()), { cv: x } = await viser(c, o, false), n = Number(o.ligne);
      await poser<Aide>(c, `a-${x.id}`, { id: x.id, code: lireCode(o.code), ligne: Number.isInteger(n) && n > 0 ? n : null, dit: texteLong(o.dit ?? '', 400), le: c.maintenant.toISOString() });
      return {};
    },
  },
  equipe: {
    'GET ': async (c) => ({ ...(await liste(c)), aides: (await c.rayon.lister<Aide>('a-')).map((f) => f.valeur) }),
    'GET /consignes': consignes,
    'PUT /consignes': async ({ commun, corps }) => { const o = objet(corps()); const r = await commun.ecrire('consignes', { texte: texteLong(o.texte, CONSIGNES_MAX) }, version(o.version)); return { version: r.version }; },
    'POST /fabriquer': fabriquer,
    'POST /lire': (c) => lireFeuille(c, async () => true),
    'PUT /vu': async ({ rayon, corps }) => {
      const f = await rayon.lire<Cv>(cle(objet(corps()).id));
      if (!f) return introuvable('Ce CV n’existe plus.');
      return rendre(f.valeur.aLire ? await rayon.ecrire<Cv>(cle(f.valeur.id), { ...f.valeur, aLire: false }, f.version) : f);
    },
    'PUT /analyse': async ({ rayon, corps }) => {
      const o = objet(corps()), f = await rayon.lire<Cv>(cle(o.id));
      if (!f) return introuvable('Ce CV n’existe plus.');
      return rendre(await rayon.ecrire<Cv>(cle(o.id), { ...f.valeur, analyse: lireDemandes(o.analyse) }, version(o.version)));
    },
    'PUT /proposer': async (c) => {
      const o = objet(c.corps()), vise = await viser(c, o, true), f = await garder(c, o.empreinte);
      if (vise.cv.actuelle?.empreinte === o.empreinte) return refuser('C’est déjà la version confirmée. Rien n’a changé.', 409, 'sans_changement');
      const r = await c.rayon.ecrire<Cv>(cle(vise.cv.id), { ...vise.cv, proposee: { empreinte: String(o.empreinte), pages: f.pages, le: c.maintenant.toISOString(), par: 'equipe' }, aLire: false, vignette: vignetteSure(o.vignette) ?? vise.cv.vignette }, vise.version);
      await c.rayon.supprimer(`a-${vise.cv.id}`);
      return rendre(r);
    },
  },
};
