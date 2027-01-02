// Effacer un candidat, pour de vrai (ADR-0029).
//
// Deux temps. On ferme tout de suite : dossier verrouillé, compte supprimé, appareils déconnectés. Puis on efface par lots : une
// fonction n'a que 29 secondes, et un réseau se coupe. Un billet, écrit avant le premier geste, dit où l'on en est : rappeler
// la même adresse reprend le travail, autant de fois qu'il faut, sans rien abîmer.
//
// On ne tient AUCUNE liste de ce que les modules écrivent : on vide des endroits entiers (le tiroir, les dossiers du coffre). Ce
// qu'un module ajouté demain y rangera partira donc aussi. Ce qui vit ailleurs est dans `lieuxDe`, et nulle part ailleurs.
import { randomBytes } from 'node:crypto';
import type { Stockage } from '../../../shared/src/index.mts';
import { CONSERVATION_JOURS } from '../stockage-dynamodb.mts';
import type { Contexte } from '../commun.mts';
import { rangementsDe } from './coffre.mts';
import { Candidats, LISTE, PROFIL, Sessions, parEmail, tiroir, type Candidat } from './candidats.mts';
import { ErreurVersion } from './magasin.mts';
import type { Message } from './modules/messages.mts';
import { marqueDiscussion } from './modules/stickers.mts';
import type { DependancesCoulisses } from './noyau.mts';
import type { Habitude } from './preferes.mts';

export const ORIGINES = ['personne', 'equipe'] as const;
export type Origine = (typeof ORIGINES)[number];
/** Ce qui reste d'un effacement. Aucun prénom, aucune adresse, aucun numéro de candidat. `par` : le compte de l'équipe, opaque. */
export type Recu = {
  numero: string; origine: Origine; par: string | null; demandeLe: string; finiLe: string; elements: number; fichiers: number;
  /** Rien ne restait au moment du contrôle : sans cela, aucun reçu n'est écrit. */
  controle: 'rien';
  /** Le second contrôle, une heure plus tard, et ce qu'il a encore trouvé et effacé. */
  revu: { le: string; trouves: number } | null;
  /** La réservation du premier échange, si elle suit encore sa propre règle. */
  reservationJusqua: string | null;
  /** Les stickers de cette personne que l'équipe a choisi de garder. */
  stickersGardes: number;
};
/** Le billet d'un effacement. Une fois fini, il ne porte plus que le numéro du dossier, le temps que les sauvegardes passent. */
type Billet = {
  id: string; numero: string; demandeLe: string; fini: string | null; revu: boolean;
  travail?: { origine: Origine; par: string | null; total: number | null; elements: number; fichiers: number; stickers: string[]; stickersGardes: number; bail: string | null };
};
export type Avancement = { fini: false; faits: number; total: number; /** Secondes à attendre avant de rappeler. */ attendre: number } | { fini: true; recu: Recu };
export type Inventaire = { candidatures: number; cv: number; entretiens: number; rendezVous: number; messages: number; fichiers: number; stickers: number; reservationJusqua: string | null };

export const BILLETS = 'EFFACEMENTS', RECUS = 'EFFACES';
/** Les sauvegardes remontent à 35 jours (DynamoDB n'en garde jamais plus). Un jour de marge. */
export const SAUVEGARDES_JOURS = 35;
const SECONDE = 1000, MINUTE = 60 * SECONDE, JOUR = 1440 * MINUTE, LOT = 100;
/** Une requête partie avant la fermeture peut encore écrire pendant 29 secondes, la durée de vie d'une fonction. */
export const DERNIERES_ECRITURES_MS = 35 * SECONDE;
/** Une place d'envoi dans le coffre vaut une heure : on revient voir après. */
export const REVOIR_MS = 65 * MINUTE;
/** Court, pour que l'écran bouge ; loin des 29 secondes, pour que rien ne soit coupé. */
const BUDGET_MS = 3 * SECONDE, BAIL_MS = 35 * SECONDE, ABANDON_MS = 5 * MINUTE;

const parPaquets = async <T,>(l: readonly T[], faire: (x: T) => Promise<unknown>, n = 25) => { for (let i = 0; i < l.length; i += n) await Promise.all(l.slice(i, i + n).map(faire)); };
/** Attend la méthode dans `Stockage` (voir l'ADR). Tant qu'elle manque, la réservation garde sa règle, et on le dit. */
const sansReservation = (s: Stockage) => { const x = s as Stockage & { supprimerReservation?: (id: string) => Promise<void> }; return x.supprimerReservation ? (id: string) => x.supprimerReservation!(id) : undefined; };
async function reservationGardee(c: Contexte, id: string): Promise<string | null> {
  const r = sansReservation(c.deps.stockage) ? undefined : await c.deps.stockage.lireReservation(id);
  return r ? new Date(Date.parse(r.debut) + CONSERVATION_JOURS * JOUR).toISOString() : null;
}

// ------------------------------------------------------------------------------------------------ où sont ses données

type Lieu = { nom: string; fichiers?: true; chercher: (max: number) => Promise<string[]>; effacer: (cles: string[]) => Promise<unknown> };
const COLLECTION_EQUIPE = /^messages#st-(.+)-([0-9a-f]{32})$/;

/**
 * Chaque endroit sait se fouiller et se vider. Le même code sert à compter, à effacer et à contrôler : ce qui n'est pas vérifié
 * ne peut pas être annoncé. L'ordre compte : ce qui demande un droit d'Amazon passe avant la base, pour échouer avant de détruire.
 */
function lieuxDe(c: Contexte, d: DependancesCoulisses, id: string, email: string | undefined, stickers: readonly string[]): Lieu[] {
  const { magasin: m, coffre } = d, { stockage } = c.deps, t = c.maintenant.getTime(), marque = marqueDiscussion(id), oublier = sansReservation(stockage);
  const tiroirEntier = (nom: string, ou: string): Lieu => ({
    nom,
    chercher: async (max) => (await m.cles(ou, '', max + 1)).filter((k) => k !== PROFIL).slice(0, max), // le profil part en dernier : c'est lui qui porte le verrou
    // `session#` et `defi#` renvoient à une ligne rangée ailleurs : elle part d'abord.
    effacer: (cles) => parPaquets(cles, async (k) => { const ailleurs = /^(session|defi)#([0-9a-f]{64})$/.exec(k); if (ailleurs) await m.supprimer(`${ailleurs[1]!.toUpperCase()}#${ailleurs[2]}`, PROFIL); await m.supprimer(ou, k); }),
  });
  return [
    ...(coffre ? rangementsDe(id).map((p): Lieu => ({ nom: `coffre:${p.split('/')[0]}`, fichiers: true, chercher: (max) => coffre.lister(p, max), effacer: (cles) => parPaquets(Array.from({ length: Math.ceil(cles.length / 1000) }, (_, i) => cles.slice(i * 1000, (i + 1) * 1000)), (l) => coffre.vider(l), 1) })) : []),
    // Les stickers de cette personne que l'équipe avait gardés, si elle a choisi de les retirer.
    ...(coffre && stickers.length ? [{
      nom: 'stickers-equipe', fichiers: true as const,
      chercher: async (max: number) => (await m.cles('COMMUN', 'messages#st-')).filter((k) => stickers.includes(COLLECTION_EQUIPE.exec(k)?.[2] ?? '')).slice(0, max),
      effacer: (cles: string[]) => parPaquets(cles, async (k) => { const [, qui, numero] = COLLECTION_EQUIPE.exec(k)!; await coffre.supprimer(`collection/equipe-${qui}/${numero}`); await m.supprimer('COMMUN', k); }),
    }] : []),
    {
      // Ses heures dans l'agenda de l'équipe : celles à venir redeviennent libres, les passées oublient qui les occupait.
      nom: 'agenda',
      async chercher(max) {
        const siens = (await stockage.listerCreneaux(new Date(t - 60 * JOUR).toISOString(), new Date(t + 60 * JOUR).toISOString())).filter((x) => x.candidatId === id).slice(0, max);
        // L'index a parfois un instant de retard : seule la ligne elle-même fait foi.
        return (await Promise.all(siens.map((x) => stockage.lireCreneau(x.id)))).flatMap((x) => (x?.candidatId === id && x.reservationId ? [`${x.reservationId}/${x.id}`] : []));
      },
      effacer: (cles) => parPaquets(cles, async (k) => { const [rendezVous, creneau] = k.split('/') as [string, string]; await stockage.deplacerCreneaux({ id: rendezVous, candidatId: id }, [], [creneau]); }, 5),
    },
    ...(oublier ? [{ nom: 'reservation', chercher: async () => ((await stockage.lireReservation(id)) ? [id] : []), effacer: () => oublier(id) }] : []),
    {
      // Les deux seules traces dans ce que partage l'équipe : la marque de sa discussion dans les stickers préférés, et son numéro dans les alertes connues.
      nom: 'traces',
      async chercher(max) {
        const preferes = (await Promise.all(['messages#st-', 'messages#bk-'].map((p) => m.lister<{ usage?: Habitude }>('COMMUN', p)))).flat().filter((f) => f.valeur.usage?.avec?.includes(marque)).map((f) => `COMMUN/${f.cle}`);
        const alertes = (await m.lister<{ connues?: Record<string, unknown> }>('EQUIPE', 'alertes#')).filter((f) => Object.keys(f.valeur.connues ?? {}).some((k) => k.includes(id))).map((f) => `EQUIPE/${f.cle}`);
        return [...preferes, ...alertes].slice(0, max);
      },
      effacer: (cles) => parPaquets(cles, async (k) => {
        const i = k.indexOf('/'), ou = k.slice(0, i), cle = k.slice(i + 1), f = await m.lire<{ usage?: Habitude; connues?: Record<string, unknown> }>(ou, cle); if (!f) return;
        const { usage, connues } = f.valeur, v = { ...f.valeur, ...(usage?.avec ? { usage: { ...usage, avec: usage.avec.filter((x) => x !== marque) } } : {}), ...(connues ? { connues: Object.fromEntries(Object.entries(connues).filter(([x]) => !x.includes(id))) } : {}) };
        try { await m.ecrire(ou, cle, v, f.version); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; } // quelqu'un vient d'écrire : le tour suivant le reprendra
      }),
    },
    ...(email ? [tiroirEntier('adresse', parEmail(email))] : []),
    tiroirEntier('tiroir', tiroir(id)),
  ];
}

/** Ses stickers à lui dans la collection de l'équipe. Un sticker que l'équipe a envoyé la première reste le sien. */
async function stickersGardes(d: DependancesCoulisses, id: string): Promise<string[]> {
  const [messages, siens, equipe] = await Promise.all([d.magasin.lister<Message>(tiroir(id), 'messages#m-'), d.magasin.cles(tiroir(id), 'messages#st-'), d.magasin.cles('COMMUN', 'messages#st-')]);
  const premier = new Map<string, Message['de']>();
  for (const { valeur: x } of messages) if (x.piece?.nature === 'sticker' && x.piece.sticker && !premier.has(x.piece.sticker)) premier.set(x.piece.sticker, x.de); // la clé commence par l'heure : ils sont dans l'ordre
  for (const k of siens) { const n = k.slice('messages#st-'.length); if (!premier.has(n)) premier.set(n, 'candidat'); }
  return [...new Set(equipe.map((k) => COLLECTION_EQUIPE.exec(k)?.[2] ?? '').filter((n) => premier.get(n) === 'candidat'))];
}

/** Ce qui va disparaître, compté avant de demander. */
export async function inventorier(c: Contexte, d: DependancesCoulisses, x: Candidat): Promise<Inventaire> {
  const [cles, fichiers, stickers, reservationJusqua] = await Promise.all([d.magasin.cles(tiroir(x.id)), d.coffre ? Promise.all(rangementsDe(x.id).map((p) => d.coffre!.lister(p))) : [], stickersGardes(d, x.id), reservationGardee(c, x.id)]);
  const n = (p: string) => cles.filter((k) => k.startsWith(p)).length;
  return { candidatures: n('candidatures#c-'), cv: n('cv#l-'), entretiens: n('entretiens#e-'), rendezVous: n('rendez-vous#r-'), messages: n('messages#m-'), fichiers: fichiers.flat().length, stickers: stickers.length, reservationJusqua };
}

// ------------------------------------------------------------------------------------------------ le travail

const lireBillet = (d: DependancesCoulisses, id: string) => d.magasin.lire<Billet>(BILLETS, id);
/** Ces dossiers-là sont effacés, ou en train de l'être : on ne les rouvre pas, et rien ne les réclame. */
export const effaces = async (d: DependancesCoulisses): Promise<ReadonlySet<string>> => new Set(await d.magasin.cles(BILLETS));
export const listerRecus = async (d: DependancesCoulisses): Promise<Recu[]> => (await d.magasin.lister<Recu>(RECUS)).map((f) => f.valeur).sort((a, b) => b.finiLe.localeCompare(a.finiLe));

/** Des fichiers existent mais le coffre n'est pas branché : on refuse, plutôt que d'annoncer un effacement à moitié fait. */
export const coffreManquant = async (d: DependancesCoulisses, id: string) => !d.coffre && (await Promise.all(['messages#usage-', 'messages#st-'].map((p) => d.magasin.cles(tiroir(id), p, 1)))).some((l) => l.length);

/** Le billet d'abord, le verrou ensuite : même coupé ici, l'effacement demandé ne s'oublie pas. */
export async function commencer(c: Contexte, d: DependancesCoulisses, x: Candidat, choix: { origine: Origine; stickers: boolean }): Promise<void> {
  if (!(await lireBillet(d, x.id))) {
    const gardes = await stickersGardes(d, x.id), demandeLe = c.maintenant.toISOString();
    const b: Billet = { id: x.id, numero: `${demandeLe.slice(0, 10)}-${randomBytes(4).toString('hex')}`, demandeLe, fini: null, revu: false, travail: { origine: choix.origine, par: c.req.identite?.sub ?? null, total: null, elements: 0, fichiers: 0, stickers: choix.stickers ? gardes : [], stickersGardes: choix.stickers ? 0 : gardes.length, bail: null } };
    try { await d.magasin.ecrire(BILLETS, x.id, b, 0); } catch (e) { if (!(e instanceof ErreurVersion)) throw e; } // deux personnes en même temps : un seul billet
  }
  await new Candidats(d.magasin).modifier(x.id, { etat: 'suspendu', effacement: c.maintenant.toISOString() });
}

/** Vide tout, lieu après lieu, tant qu'il reste du temps. Vrai quand plus rien ne se trouve. */
async function vider(lieux: readonly Lieu[], jusqua: number, compter: (l: Lieu, n: number) => void): Promise<boolean> {
  for (const l of lieux) for (;;) {
    if (performance.now() > jusqua) return false;
    const cles = await l.chercher(LOT); if (!cles.length) break;
    await l.effacer(cles); compter(l, cles.length);
  }
  return true;
}

/** Reprend là où l'on en était. Indéfini : aucun effacement n'a été demandé pour ce dossier. */
export async function avancer(c: Contexte, d: DependancesCoulisses, id: string, budget = BUDGET_MS): Promise<Avancement | undefined> {
  const jusqua = performance.now() + budget, t = c.maintenant.getTime(), m = d.magasin;
  let f = await lireBillet(d, id); if (!f) return undefined;
  const fini = async (numero: string): Promise<Avancement> => ({ fini: true, recu: (await m.lire<Recu>(RECUS, numero))!.valeur });
  if (f.valeur.fini || !f.valeur.travail) return fini(f.valeur.numero);
  const w = { ...f.valeur.travail }, b = f.valeur;
  const etat = (attendre = 0): Avancement => ({ fini: false, faits: w.elements + w.fichiers, total: Math.max(w.total ?? 0, w.elements + w.fichiers), attendre });
  const noter = async (bail: string | null) => { w.bail = bail; f = await m.ecrire<Billet>(BILLETS, id, { ...b, travail: w }, f!.version); };
  // Un seul ouvrier à la fois. Si sa réponse s'est perdue, il travaille peut-être encore : on attend son tour.
  if (w.bail && Date.parse(w.bail) > t) return etat(3);
  try { await noter(new Date(t + BAIL_MS).toISOString()); } catch (e) { if (e instanceof ErreurVersion) return etat(3); throw e; }
  try {
    const candidats = new Candidats(m); let profil = (await candidats.lire(id))?.valeur;
    if (profil && !profil.effacement) profil = await candidats.modifier(id, { etat: 'suspendu', effacement: b.demandeLe });
    if (profil) { await d.portier.supprimer(profil.email); await new Sessions(m).fermerToutes(id); }
    const lieux = lieuxDe(c, d, id, profil?.email, w.stickers), compter = (l: Lieu, n: number) => { w[l.fichiers ? 'fichiers' : 'elements'] += n; };
    if (w.total === null) { w.total = (await Promise.all(lieux.map((l) => l.chercher(Infinity)))).flat().length; await noter(w.bail); }
    if (!(await vider(lieux, jusqua, compter))) return etat();
    const attente = Date.parse(b.demandeLe) + DERNIERES_ECRITURES_MS - t; if (attente > 0) return etat(Math.min(5, Math.ceil(attente / SECONDE)));
    // Le contrôle : on refouille chaque endroit, et le compte doit être déjà parti. Quelque chose reste : on recommence.
    if ((await Promise.all(lieux.map((l) => l.chercher(1)))).some((l) => l.length) || (profil && await d.portier.supprimer(profil.email))) return etat();
    // Ce qui permet de retrouver le dossier part en dernier, le profil après tout le reste.
    if (profil) { const a = parEmail(profil.email); if ((await m.lire<{ id: string }>(a, PROFIL))?.valeur.id === id) { await m.supprimer(a, PROFIL); w.elements++; } }
    await m.supprimer(LISTE, id); await m.supprimer(tiroir(id), PROFIL); w.elements += 2;
    if ((await m.cles(tiroir(id), '', 1)).length) return etat();
    const finiLe = c.maintenant.toISOString(), recu: Recu = { numero: b.numero, origine: w.origine, par: w.par, demandeLe: b.demandeLe, finiLe, elements: w.elements, fichiers: w.fichiers, controle: 'rien', revu: null, reservationJusqua: await reservationGardee(c, id), stickersGardes: w.stickersGardes };
    await m.ecrire(RECUS, b.numero, recu, (await m.lire(RECUS, b.numero))?.version ?? 0);
    // Le numéro du dossier reste le temps des sauvegardes : si l'on doit en restaurer une, on saura qui effacer de nouveau.
    f = await m.ecrire<Billet>(BILLETS, id, { id, numero: b.numero, demandeLe: b.demandeLe, fini: finiLe, revu: false }, f.version, Math.floor((t + (SAUVEGARDES_JOURS + 1) * JOUR) / 1000));
    c.deps.journal?.({ niveau: 'info', evenement: 'effacement_fini', numero: b.numero, elements: w.elements, fichiers: w.fichiers });
    return { fini: true, recu };
  } finally { if (!f.valeur.fini) await noter(null).catch(() => {}); }
}

/**
 * Le second contrôle, une heure après : un envoi commencé juste avant la fermeture a pu arriver depuis. Et un effacement laissé en
 * route (page fermée) se termine ici. Un dossier par passage : ouvrir la liste reste rapide. Ne lève jamais.
 */
export async function revoirEffacements(c: Contexte, d: DependancesCoulisses): Promise<void> {
  try {
    const t = c.maintenant.getTime(), m = d.magasin, billets = await m.lister<Billet>(BILLETS);
    const f = billets.find(({ valeur: b }) => (b.fini ? !b.revu && t - Date.parse(b.demandeLe) >= REVOIR_MS : t - Date.parse(b.demandeLe) >= ABANDON_MS)); if (!f) return;
    const b = f.valeur; if (!b.fini) { await avancer(c, d, b.id, 3 * SECONDE); return; }
    let trouves = 0; if (!(await vider(lieuxDe(c, d, b.id, undefined, []), performance.now() + 3 * SECONDE, (_l, n) => { trouves += n; }))) return;
    const r = await m.lire<Recu>(RECUS, b.numero); if (r) await m.ecrire<Recu>(RECUS, b.numero, { ...r.valeur, revu: { le: c.maintenant.toISOString(), trouves } }, r.version);
    await m.ecrire<Billet>(BILLETS, b.id, { ...b, revu: true }, f.version, Math.floor((Date.parse(b.fini) + (SAUVEGARDES_JOURS + 1) * JOUR) / 1000));
  } catch (e) { c.deps.journal?.({ niveau: 'erreur', evenement: 'effacement_a_revoir', erreur: e instanceof Error ? e.name : 'inconnue' }); }
}
