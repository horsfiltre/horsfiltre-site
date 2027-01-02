// Le résumé d'un dossier (ADR-0030) : ce qui attend l'équipe, ce qui attend le candidat, et quand relire.
//
// Sans lui, savoir s'il y a du neuf demande de relire tout le dossier. Avec lui, une petite fiche suffit, et un index dit
// lesquelles rouvrir. Trois règles le gardent juste :
//   1. Avant la première écriture d'un geste, une marque est posée. Coupé n'importe où ensuite, le geste laisse sa marque, et le
//      passage suivant recalcule. Un résumé faux est donc toujours signalé.
//   2. Le résumé s'écrit sur la version lue. Si quelqu'un a écrit entre-temps, on relit le dossier et on recommence.
//   3. Chaque module dit quand l'heure, seule, change sa réponse (`revoir`). Et de toute façon, tout est refait une fois par jour.
// Il se recalcule toujours depuis le dossier. Seul ce qui a déjà été annoncé (`connues`) ne se devine pas : ces lignes-là restent.
import { createHash, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Contexte } from '../commun.mts';
import { conflitsDe } from './agenda.mts';
import { PROFIL, tiroir, type Candidat } from './candidats.mts';
import { ErreurVersion, lectureUnique, type Magasin } from './magasin.mts';
import { heureParis } from './mots.mts';
import { MODULES } from './modules/index.mts';
import { contexteDe, trierTaches, visibles, type ContexteModule, type DependancesCoulisses, type ModuleServeur, type Nouvelle, type Tache } from './noyau.mts';

/** Ce qu'un module annonce au candidat, sans le texte : il se réécrit au moment d'envoyer, avec les bons mots pour l'heure. */
type Signal = { cle: string; urgent?: true; agenda?: true };
/** `revoir` : à partir de quand la réponse peut changer toute seule. `genes` : les rendez-vous en conflit avec l'agenda, si le module en dépend. */
type Partie = { taches: Tache[]; nouvelles: Signal[]; revoir: string | null; genes?: string };
/** Ce qui a déjà été annoncé. Une heure : connu depuis, un e-mail peut encore partir. `1` : plus rien à écrire. */
export type Connues = Record<string, string | 1>;
export type Cote = 'equipe' | 'candidat';
export type Resume = { forme: number; parties: Record<string, Partie>; connues: Record<Cote, Connues>; completLe: string; du: string };

/** À augmenter quand la forme ou la règle d'un module change : chaque résumé se refait, sans rien annoncer deux fois. */
const FORME = 1;
export const CLE_RESUME = 'resume#etat';
const MARQUE = 'resume#ecriture-', FORMAT_MARQUE = /^resume#ecriture-(.*)-[0-9a-f]{16}$/;
const SECONDE = 1000, MINUTE = 60 * SECONDE, HEURE = 60 * MINUTE;
/** Une requête vit 29 secondes au plus : passé ce délai, une marque encore là dit qu'un geste a été coupé. */
export const GESTE_MS = 35 * SECONDE;
export const ATTENTE_MS = 10 * MINUTE;
const ESSAIS = 6;

const actifs = (d: DependancesCoulisses): ModuleServeur[] => (d.modules ?? MODULES).filter((m) => m.etat !== 'ferme' && (m.aFaire || m.nouvelles));
/** Écrire dans un module change sa réponse, et celle des modules qui le lisent. */
const touches = (d: DependancesCoulisses, module: string) => actifs(d).filter((m) => m.id === module || m.lit?.includes(module)).map((m) => m.id);
export const cleTache = (t: Tache) => `${t.quoi}:${t.candidatureId ?? t.rendezVousId ?? t.titre ?? ''}:${t.depuis}`;
export const URGENT: ReadonlySet<Tache['quoi']> = new Set(['imminent', 'bloque', 'urgence', 'deplacer']);
/** Une fois par jour, mais pas tous à la même minute : chaque dossier a son décalage, toujours le même. */
const complet = (id: string) => 20 * HEURE + (createHash('sha256').update(id).digest().readUInt16BE(0) % 240) * MINUTE;

// ------------------------------------------------------------------------------------------------ les marques

/** Un geste commence dans ce dossier. Sans relire ni attendre personne : chacun a sa marque. Rend de quoi l'enlever. */
export async function marquer(m: Magasin, id: string, module: string, maintenant: Date): Promise<string> {
  const cle = `${MARQUE}${module}-${randomBytes(8).toString('hex')}`;
  await m.ecrire(tiroir(id), cle, {}, 0, undefined, new Date(maintenant.getTime() + GESTE_MS).toISOString());
  return cle;
}
/** L'accès va changer (invité, rouvert) : un passage regardera ce dossier juste après. À poser avant le changement, comme toute marque. */
export const reveiller = (m: Magasin, id: string, maintenant: Date) => marquer(m, id, '', maintenant);
export const moduleDe = (cle: string) => FORMAT_MARQUE.exec(cle)?.[1];

/** Ses rendez-vous posés sur une heure où l'accompagnant n'est plus là. */
const genesDe = async (c: Contexte, id: string) => [...new Set((await conflitsDe(c)).filter((x) => x.candidatId === id).map((x) => x.reservationId!))].sort().join();

// ------------------------------------------------------------------------------------------------ calculer

type Calcul = { parties: Record<string, Partie>; pleines: Map<string, Nouvelle> };
/** Fait répondre les modules demandés. Un module qui tombe garde sa dernière réponse, et sera rappelé : se taire ferait oublier, puis annoncer deux fois. */
async function calculer(c: Contexte, d: DependancesCoulisses, x: Candidat, lecture: Magasin, modules: ReadonlySet<string>, avant: Record<string, Partie>): Promise<Calcul> {
  const t = c.maintenant.getTime(), pleines: Calcul['pleines'] = new Map();
  const parties = await Promise.all(actifs(d).filter((m) => modules.has(m.id)).map(async (m): Promise<[string, Partie]> => {
    const instants: number[] = []; let agenda = false;
    // À l'instant pile, « avant » et « après » dépendent du sens de la comparaison : on revient une milliseconde plus tard.
    const revoir = (quand: number) => { if (quand >= t) instants.push(Math.max(quand, t + 1)); };
    const faire = async <T,>(f: ((c: ContexteModule) => Promise<T[]>) | undefined, equipe: boolean): Promise<T[] | null> => {
      if (!f) return [];
      try {
        const k = await contexteDe(c, { ...d, magasin: lecture }, x, m, {}, equipe, { revoir }), { genes } = k.agenda;
        k.agenda = { ...k.agenda, genes: () => { agenda = true; return genes(); } };
        return await f(k);
      } catch (e) { c.deps.journal?.({ niveau: 'erreur', evenement: 'module_en_echec', module: m.id, idRequete: c.req.idRequete, erreur: e instanceof Error ? e.name : 'inconnue' }); return null; }
    };
    const [taches, nouvelles] = await Promise.all([faire(m.aFaire, true), faire(m.nouvelles, false)]);
    for (const n of nouvelles ?? []) pleines.set(n.cle, n);
    return [m.id, {
      taches: taches ?? avant[m.id]?.taches ?? [], nouvelles: nouvelles?.map((n): Signal => ({ cle: n.cle, ...(n.urgent ? { urgent: true } : {}), ...(n.calendrier ? { agenda: true } : {}) })) ?? avant[m.id]?.nouvelles ?? [],
      revoir: !taches || !nouvelles ? new Date(t).toISOString() : instants.length ? new Date(Math.min(...instants)).toISOString() : null, ...(agenda ? { genes: await genesDe(c, x.id) } : {}),
    }];
  }));
  return { parties: Object.fromEntries(parties), pleines };
}

const toutes = (r: Resume, d: DependancesCoulisses) => trierTaches(actifs(d).flatMap((m) => r.parties[m.id]?.taches ?? []));
const signaux = (r: Resume, d: DependancesCoulisses, id: string) => visibles(d, id).flatMap((m) => r.parties[m.id]?.nouvelles ?? []);
/** Ce qui est là maintenant, pour un côté. */
const presentes = (r: Resume, d: DependancesCoulisses, x: Candidat, cote: Cote): Signal[] => (cote === 'equipe' ? toutes(r, d).map((t) => ({ cle: cleTache(t), ...(URGENT.has(t.quoi) ? { urgent: true as const } : {}) })) : signaux(r, d, x.id));

const deJour = (t: number) => { const h = heureParis(new Date(t)); return h >= 8 && h < 21; };
/** Quand un e-mail de secours peut partir, à partir de `maintenant`. Au candidat, jamais la nuit, sauf si ça commence. */
export function heureDuCourriel(cote: Cote, s: Signal, connueLe: string, maintenant: number): number {
  let t = Math.max(Date.parse(connueLe) + ATTENTE_MS, maintenant); if (cote === 'equipe' || s.urgent || deJour(t)) return t;
  do t = (Math.floor(t / HEURE) + 1) * HEURE; while (!deJour(t)); // Paris a toujours un nombre entier d'heures d'écart
  return t;
}
/** Le prochain instant où ce dossier demande quelque chose. */
function echeance(r: Resume, d: DependancesCoulisses, x: Candidat, t: number): string {
  const l = [Date.parse(r.completLe) + complet(x.id)];
  for (const m of actifs(d)) { const p = r.parties[m.id]; if (!p) l.push(t); else { if (p.revoir) l.push(Date.parse(p.revoir)); if (p.genes) l.push(t); } } // une heure en conflit : on regarde à chaque passage si elle l'est encore
  for (const cote of ['equipe', ...(x.inviteLe ? ['candidat' as const] : [])] as const) {
    const ici = presentes(r, d, x, cote), connues = r.connues[cote];
    if (new Set(ici.map((s) => s.cle)).size !== Object.keys(connues).length) l.push(t);
    for (const s of ici) { const k = connues[s.cle]; if (k === undefined || (s.agenda && k !== 1)) l.push(t); else if (k !== 1) l.push(heureDuCourriel(cote, s, k, t)); }
  }
  return new Date(Math.min(...l)).toISOString();
}

// ------------------------------------------------------------------------------------------------ tenir à jour

/** Avant le résumé, ce qui était annoncé vivait dans deux fiches. On les reprend, pour ne rien annoncer une seconde fois. */
async function dejaAnnoncees(m: Magasin, id: string): Promise<Resume['connues']> {
  const lire = async (cote: Cote): Promise<Connues> => Object.fromEntries(Object.entries((await m.lire<{ connues: Record<string, { le: string; mail: boolean }> }>(tiroir(id), `alertes#${cote}`))?.valeur.connues ?? {}).map(([k, v]) => [k, v.mail ? 1 : v.le]));
  return { equipe: await lire('equipe'), candidat: await lire('candidat') };
}
/** Les modules dont la réponse n'est plus sûre. `agenda` : vérifier aussi les heures en conflit, ce qui demande de lire l'agenda. */
async function perimees(c: Contexte, d: DependancesCoulisses, x: Candidat, r: Resume, agenda: boolean): Promise<Set<string>> {
  const t = c.maintenant.getTime(), l = actifs(d); if (r.forme !== FORME || t >= Date.parse(r.completLe) + complet(x.id)) return new Set(l.map((m) => m.id));
  const vieux = new Set<string>();
  for (const m of l) { const p = r.parties[m.id]; if (!p || (p.revoir && Date.parse(p.revoir) <= t) || (agenda && p.genes !== undefined && p.genes !== await genesDe(c, x.id))) vieux.add(m.id); }
  return vieux;
}

/** `neuves` : ce qui vient d'apparaître. `courriels` : ce que `choisir` a retenu. `pleines` : les textes des unes et des autres, pour le candidat. */
export type Vue = { resume: Resume; taches: Tache[]; signaux: Signal[]; neuves: Record<Cote, ReadonlySet<string>>; courriels: Record<Cote, ReadonlySet<string>>; pleines: ReadonlyMap<string, Nouvelle> };
export type Travail = {
  /** Les modules qui viennent de changer. */
  modules?: Iterable<string>;
  /** Les côtés à prévenir maintenant. L'autre le sera au passage suivant. */
  cotes?: readonly Cote[]; agenda?: boolean;
  /** Les e-mails à écrire maintenant. Ils sont notés avant de partir : un e-mail ne part jamais deux fois. */
  choisir?: (v: Omit<Vue, 'courriels'>) => Promise<Partial<Record<Cote, readonly string[]>>>;
};
/**
 * Met le résumé d'accord avec le dossier. L'écriture porte sur la version lue, et précède tout envoi : si deux gestes se croisent,
 * le second relit tout et n'annonce que ce que le premier n'a pas annoncé. Indéfini : le dossier n'existe plus, ou on l'efface.
 */
export async function actualiser(c: Contexte, d: DependancesCoulisses, x: Candidat, { modules = [], cotes = [], agenda = false, choisir }: Travail = {}): Promise<Vue | undefined> {
  const m = d.magasin, ou = tiroir(x.id), le = c.maintenant.toISOString(), t = c.maintenant.getTime(), changes = [...modules].flatMap((k) => touches(d, k));
  for (let essai = 1; ; essai++) {
    const f = await m.lire<Resume>(ou, CLE_RESUME);
    // Rien à cet endroit : dossier neuf, d'avant le résumé, ou qu'on vient d'effacer. Le dernier cas ne doit rien recréer.
    if (!f) { const p = await m.lire<Candidat>(ou, PROFIL); if (!p || p.valeur.effacement) return undefined; }
    const avant: Resume = f?.valeur ?? { forme: 0, parties: {}, connues: await dejaAnnoncees(m, x.id), completLe: le, du: le };
    const aFaire = await perimees(c, d, x, avant, agenda), tout = !f || (aFaire.size > 0 && aFaire.size === actifs(d).length), lecture = lectureUnique(m); for (const k of changes) aFaire.add(k);
    const noms = new Set(actifs(d).map((k) => k.id)), gardees = Object.fromEntries(Object.entries(avant.parties).filter(([k]) => noms.has(k)));
    let calcul = aFaire.size ? await calculer(c, d, x, lecture, aFaire, gardees) : { parties: {}, pleines: new Map<string, Nouvelle>() }, v: Vue;
    for (;;) {
      const r: Resume = { forme: FORME, parties: { ...gardees, ...calcul.parties }, connues: { ...avant.connues }, completLe: tout ? le : avant.completLe, du: le }, neuves: Record<Cote, ReadonlySet<string>> = { equipe: new Set(), candidat: new Set() };
      for (const cote of cotes) { const k = avant.connues[cote], ici = [...new Set(presentes(r, d, x, cote).map((s) => s.cle))]; neuves[cote] = new Set(ici.filter((y) => !Object.hasOwn(k, y))); r.connues[cote] = Object.fromEntries(ici.map((y) => [y, k[y] ?? le])); }
      const sans = { resume: r, taches: toutes(r, d), signaux: signaux(r, d, x.id), neuves, pleines: calcul.pleines }, choix = await choisir?.(sans) ?? {};
      v = { ...sans, courriels: { equipe: new Set(choix.equipe), candidat: new Set(choix.candidat) } };
      // Un texte manque : son module n'a pas été relu. On le relit, avec ce qui est déjà lu.
      const voulus = new Set([...neuves.candidat, ...v.courriels.candidat].filter((k) => !calcul.pleines.has(k))), manquent = actifs(d).filter((k) => !aFaire.has(k.id) && r.parties[k.id]?.nouvelles.some((s) => voulus.has(s.cle)));
      if (!manquent.length) break;
      for (const k of manquent) aFaire.add(k.id);
      const plus = await calculer(c, d, x, lecture, new Set(manquent.map((k) => k.id)), gardees); calcul = { parties: { ...calcul.parties, ...plus.parties }, pleines: new Map([...calcul.pleines, ...plus.pleines]) };
    }
    // Son module est en panne : sans texte, rien ne part, et rien n'est noté comme parti.
    v.courriels.candidat = new Set([...v.courriels.candidat].filter((k) => v.pleines.has(k)));
    const r = v.resume; for (const cote of ['equipe', 'candidat'] as const) r.connues[cote] = { ...r.connues[cote], ...Object.fromEntries([...v.courriels[cote]].map((k) => [k, 1 as const])) };
    const quand = echeance(r, d, x, t), passee = quand <= le && f && f.valeur.du <= le; r.du = passee ? f.valeur.du : quand; // déjà à rouvrir : inutile de réécrire pour le redire
    if (f && isDeepStrictEqual(f.valeur, r)) return v;
    try { await m.ecrire<Resume>(ou, CLE_RESUME, r, f?.version ?? 0, undefined, r.du); return v; } catch (e) { if (!(e instanceof ErreurVersion) || essai === ESSAIS) throw e; }
  }
}
/** L'alerte est arrivée sur un téléphone : plus besoin d'e-mail pour ces choses-là. */
export async function regler(c: Contexte, d: DependancesCoulisses, x: Candidat, cote: Cote, cles: readonly string[]): Promise<void> {
  for (let essai = 1; ; essai++) {
    const f = await d.magasin.lire<Resume>(tiroir(x.id), CLE_RESUME), l = f ? cles.filter((k) => typeof f.valeur.connues[cote][k] === 'string') : []; if (!f || !l.length) return;
    const r: Resume = { ...f.valeur, connues: { ...f.valeur.connues, [cote]: { ...f.valeur.connues[cote], ...Object.fromEntries(l.map((k) => [k, 1])) } } }; r.du = echeance(r, d, x, c.maintenant.getTime());
    try { await d.magasin.ecrire<Resume>(tiroir(x.id), CLE_RESUME, r, f.version, undefined, r.du); return; } catch (e) { if (!(e instanceof ErreurVersion) || essai === ESSAIS) throw e; }
  }
}
/** Accès fermé : rien à lui dire. On y revient une fois par jour, ou dès qu'il rouvre. */
export async function laisserDormir(c: Contexte, d: DependancesCoulisses, x: Candidat): Promise<void> {
  const f = await d.magasin.lire<Resume>(tiroir(x.id), CLE_RESUME); if (!f || Date.parse(f.valeur.du) > c.maintenant.getTime()) return;
  const du = new Date(c.maintenant.getTime() + complet(x.id)).toISOString(); await d.magasin.ecrire<Resume>(tiroir(x.id), CLE_RESUME, { ...f.valeur, du }, f.version, undefined, du);
}

/** Ce qui attend l'équipe chez ce candidat, à cet instant. Le résumé suffit presque toujours ; sinon, il se refait ici. */
export async function tachesDe(c: Contexte, d: DependancesCoulisses, x: Candidat): Promise<Tache[]> {
  const f = await d.magasin.lire<Resume>(tiroir(x.id), CLE_RESUME);
  if (f && !(await perimees(c, d, x, f.valeur, true)).size) return toutes(f.valeur, d);
  try { return (await actualiser(c, d, x, { agenda: true }))?.taches ?? []; }
  catch (e) {
    // Trop d'écritures au même moment pour le ranger : on répond quand même juste, et le passage le rangera.
    if (!(e instanceof ErreurVersion)) throw e;
    const r = await calculer(c, d, x, lectureUnique(d.magasin), new Set(actifs(d).map((m) => m.id)), {}); return trierTaches(Object.values(r.parties).flatMap((p) => p.taches));
  }
}
