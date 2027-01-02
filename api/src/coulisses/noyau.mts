// Le noyau des Coulisses. Il fait entrer les candidats et donne la parole aux modules ; il ne sait rien de ce qu'ils font.
//
// Ajouter une fonction = un fichier dans `modules/`, une ligne dans `modules/index.mts`. Le contrat (ADR-0018) :
//   - un module ne répond que sous `/v1/coulisses/m/<son nom>` ;
//   - il ne voit que le rayon du candidat connecté, jamais un identifiant fourni par le navigateur ;
//   - il ne lit un autre module que s'il le déclare (`lit`), et en lecture seule ;
//   - s'il tombe, lui seul tombe ;
//   - il peut être en ligne sans être visible (`essai`), puis ouvert à tous sans nouveau code.
import { FORMAT_EMAIL_SIMPLE, nettoyerEmail } from './saisie.mts';
import { Candidats, Defis, Sessions, cookieEfface, cookieSession, lireCookie, type Candidat } from './candidats.mts';
import { ErreurVersion, rayon, rayonCommun, type Magasin, type Rayon } from './magasin.mts';
import type { Fabrication, Fabrique } from './fabrique.mts';
import type { Portier } from './portier.mts';
import { coffreDe, type Coffre, type CoffreCandidat } from './coffre.mts';
import { agendaDe, type Agenda } from './agenda.mts';
import { abonner, apresGeste, etatAlertes, retirer, type Alertes } from './alertes.mts';
import { MODULES } from './modules/index.mts';
import { marquer } from './resume.mts';
import { dateParis } from '../../../shared/src/index.mts';
import { lireJson, json, origineAutorisee, probleme, type Contexte, type Reponse, type Route } from '../commun.mts';
import { cleEssais } from '../reseau.mts';

export type ContexteModule = {
  candidat: Readonly<Pick<Candidat, 'id' | 'prenom' | 'recherche' | 'premiereVisite'>>; accompagnant: string; accompagnantId: string; maintenant: Date;
  rayon: Rayon; autre: (module: string) => Pick<Rayon, 'lire' | 'lister'>;
  /** Commun à tous les candidats. Lisible par tous ; seule l'équipe peut y écrire. */
  commun: Rayon;
  /** Un code LaTeX devient un PDF. Compté par candidat et par jour. */
  fabriquer: (code: string) => Promise<Fabrication>;
  /** Les heures ouvertes de l'équipe : les voir, en prendre, en rendre. */
  agenda: Agenda;
  /** Les fichiers de ce candidat. Aucun quota : chaque module note ce qu'il range, et l'équipe voit qui utilise quoi. */
  fichiers: CoffreCandidat & { surveiller: () => Promise<void> };
  /** La clé de la banque publique de stickers. Absente : l'onglet ne se montre pas. */
  banque: () => Promise<string | undefined>;
  requete: Record<string, string | undefined>; corps: () => unknown;
  /** Pour `aFaire` et `nouvelles` : « à cet instant, ma réponse peut changer toute seule ». Un seuil oublié retarde une alerte d'un jour : un test les cherche tous. */
  revoir: (quand: number) => void;
};
export type RoutesModule = Record<string, (c: ContexteModule) => Promise<unknown>>;
export type ModuleServeur = {
  id: string; etat: 'ouvert' | 'essai' | 'ferme'; lit?: readonly string[];
  /** Le chemin est celui qui suit le nom du module : `''` ou `/quelque-chose`. */
  routes: RoutesModule;
  /** Les gestes de l'équipe sur le dossier de ce candidat, servis par l'administration seulement. */
  equipe?: RoutesModule;
  /** Ce qui attend l'équipe dans ce dossier. L'administration rassemble et trie, chaque module répond pour lui. */
  aFaire?: (c: ContexteModule) => Promise<Tache[]>;
  /** Ce qui attend le candidat, en ce moment. Le module décrit, il n'envoie rien : les alertes voient ce qui est nouveau. */
  nouvelles?: (c: ContexteModule) => Promise<Nouvelle[]>;
};
/**
 * `cle` : la même tant que c'est la même chose. Le texte s'affiche sur un téléphone verrouillé : une entreprise et un prénom, jamais plus.
 * `calendrier` : à écrire aussi par e-mail, avec l'événement à ajouter.
 */
export type Nouvelle = { cle: string; titre: string; texte: string; urgent?: boolean; detail?: string; calendrier?: { contenu: string; methode: 'PUBLISH' | 'CANCEL' } };
/**
 * L'ordre voulu par l'équipe (1er janvier 2027) : débloquer quelqu'un d'abord, puis son CV, puis ce qui suit un envoi, l'entretien ensuite.
 * Ce qui a une heure passe devant : un rendez-vous qui commence, un entretien proche sans aucune heure libre.
 */
export const PRIORITES = ['imminent', 'bloque', 'urgence', 'relire', 'feu_vert', 'deplacer', 'demande', 'message', 'offre', 'patch', 'rendezvous', 'bilan', 'entretien'] as const;
/** `depuis` : quand c'est arrivé (pour un entretien, quand il a lieu). `candidatureId` : la page à ouvrir, s'il y en a une. */
export type Tache = { quoi: (typeof PRIORITES)[number]; depuis: string; candidatureId: string | null; titre: string | null; poste?: string; nombre?: number; rendezVousId?: string };
/** La plus pressée d'abord ; à égalité, celle qui attend depuis le plus longtemps. */
export const trierTaches = <T extends Tache>(l: T[]): T[] => l.sort((a, b) => PRIORITES.indexOf(a.quoi) - PRIORITES.indexOf(b.quoi) || a.depuis.localeCompare(b.depuis));
export class RefusModule extends Error {
  readonly statut: number; readonly code: string; /** Secondes avant de réessayer. */ readonly attendre: number | undefined;
  constructor(statut: number, code: string, message: string, attendre?: number) { super(message); this.statut = statut; this.code = code; this.attendre = attendre; }
}

export type DependancesCoulisses = {
  magasin: Magasin; portier: Portier; urlCoulisses: string;
  inviter: (c: Candidat) => Promise<boolean>;
  /** Candidats qui voient aussi les modules à l'essai. */
  essayeurs?: readonly string[];
  modules?: readonly ModuleServeur[];
  /** Le moteur de CV. Absent : on le dit, et le reste fonctionne. */
  fabrique?: Fabrique;
  /** Les vocaux, photos et documents. Absent : on le dit, et les mots passent toujours. */
  coffre?: Coffre;
  /** La clé de la banque publique, relue de temps en temps : la déposer suffit, sans remise en ligne. */
  banque?: () => Promise<string | undefined>;
  /** Absentes : rien n'est envoyé, tout reste visible à l'écran. */
  alertes?: Alertes;
};

/** Un CV se refait beaucoup, un robot bien plus. L'équipe, elle, voit la page se refaire pendant qu'elle tape. */
const FABRICATIONS_PAR_JOUR = { candidat: 80, equipe: 600 };
/** Personne n'envoie mille fichiers dans la journée : c'est un robot, ou un compte volé. Ce n'est pas un quota. */
const FICHIERS_D_UN_ROBOT = 1000;
const MAX_CODES_PAR_ADRESSE = 8, MAX_ESSAIS_PAR_CONNEXION = 60;
const REFUS_CODE = () => probleme(422, 'code_refuse', 'Ce code ne convient pas. Vérifiez-le, ou demandez-en un nouveau.');
const SORTIE = () => probleme(401, 'non_connecte', 'Votre session est terminée. Reconnectez-vous.');
const texte = (v: unknown, max: number) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined);

export const visibles = (d: DependancesCoulisses, id: string) => (d.modules ?? MODULES).filter((m) => m.etat === 'ouvert' || (m.etat === 'essai' && d.essayeurs?.includes(id)));

async function entrer(c: Contexte, d: DependancesCoulisses, email: string, acces: string): Promise<Reponse> {
  const candidats = new Candidats(d.magasin), f = await candidats.parEmail(email);
  if (!f || f.valeur.etat === 'suspendu') return REFUS_CODE();
  const quand = c.maintenant.toISOString();
  await candidats.modifier(f.valeur.id, { etat: 'actif', derniereVisite: quand, ...(f.valeur.premiereVisite ? {} : { premiereVisite: quand }) });
  return { ...json(200, { premiere: !f.valeur.premiereVisite, cle: f.valeur.cle }), cookies: [cookieSession(await new Sessions(d.magasin).ouvrir(f.valeur.id, acces, c.maintenant))] };
}

type Connecte = { candidat: Candidat; jeton: string; acces: string | undefined };
async function qui(c: Contexte, d: DependancesCoulisses): Promise<Connecte | undefined> {
  const jeton = lireCookie(c.req.cookies), s = await new Sessions(d.magasin).lire(jeton, c.maintenant);
  const f = s && await new Candidats(d.magasin).lire(s.candidatId);
  if (!f || f.valeur.etat === 'suspendu') return undefined;
  return { candidat: f.valeur, jeton: jeton!, acces: s.acces && Date.parse(s.acces.jusqua) > c.maintenant.getTime() ? s.acces.jeton : undefined };
}

/** Ce qu'un module reçoit : le rayon de ce candidat, la lecture de ce qu'il a déclaré, et rien d'autre. */
export const contexteDe = async (c: Contexte, d: DependancesCoulisses, candidat: Candidat, m: ModuleServeur, corps: unknown, equipe: boolean, o: { revoir?: (quand: number) => void; /** Avant chaque écriture. */ avant?: () => Promise<void> } = {}): Promise<ContexteModule> => ({
  candidat: Object.freeze({ id: candidat.id, prenom: candidat.prenom, recherche: candidat.recherche, premiereVisite: candidat.premiereVisite }),
  accompagnant: await c.deps.prenomDe(candidat.accompagnantId), accompagnantId: candidat.accompagnantId, maintenant: c.maintenant, rayon: o.avant ? surveille(rayon(d.magasin, candidat.id, m.id), o.avant) : rayon(d.magasin, candidat.id, m.id),
  autre(nom) { if (!m.lit?.includes(nom)) throw new Error(`lecture_non_declaree:${m.id}:${nom}`); const { lire, lister } = rayon(d.magasin, candidat.id, nom); return { lire, lister }; },
  commun: equipe ? rayonCommun(d.magasin, m.id) : lectureSeule(rayonCommun(d.magasin, m.id), m.id),
  async fabriquer(code) {
    if (!d.fabrique) throw new RefusModule(503, 'moteur_absent', 'La fabrication se repose un instant. Votre code est gardé.');
    const jour = dateParis(c.maintenant), qui = equipe ? 'equipe' : 'candidat';
    if (!(await c.deps.stockage.prendreQuota(`coulisses-cv:${qui}:${candidat.id}`, jour, FABRICATIONS_PAR_JOUR[qui]))) throw new RefusModule(429, 'trop_de_cv', 'Beaucoup d’essais aujourd’hui. Écrivez à votre accompagnant, il vous aide.');
    const r = await d.fabrique(code);
    if (!r.ok && r.type === 'occupe') throw new RefusModule(503, 'moteur_occupe', 'Beaucoup de CV en même temps. Réessayez dans un instant.');
    return r;
  },
  agenda: agendaDe(c, candidat),
  get fichiers() {
    if (!d.coffre) throw new RefusModule(503, 'coffre_absent', 'Les fichiers se reposent un instant. Vos mots, eux, passent.');
    const qui = equipe ? 'equipe' : 'candidat';
    return { ...coffreDe(d.coffre, candidat.id, equipe ? `equipe-${candidat.accompagnantId}` : candidat.id), async surveiller() {
      if (await c.deps.stockage.prendreQuota(`coulisses-fichier:${qui}:${candidat.id}`, dateParis(c.maintenant), FICHIERS_D_UN_ROBOT)) return;
      c.deps.journal?.({ niveau: 'erreur', evenement: 'envois_anormaux', qui, cible: candidat.id });
      throw new RefusModule(429, 'envois_anormaux', 'Les envois sont en pause par sécurité. Écrivez-nous, on regarde tout de suite.');
    } };
  },
  banque: async () => d.banque?.(),
  requete: c.req.requete, corps: () => corps, revoir: o.revoir ?? (() => {}),
});
const surveille = (r: Rayon, avant: () => Promise<void>): Rayon => ({ ...r, ecrire: async (...a) => { await avant(); return r.ecrire(...a); }, supprimer: async (cle) => { await avant(); return r.supprimer(cle); } });
const lectureSeule = (r: Rayon, module: string): Rayon => { const non = () => { throw new Error(`ecriture_interdite:${module}`); }; return { ...r, ecrire: non, supprimer: non }; };

/** Ces écritures-là ne préviennent pas l'autre : une page qui se fait, une lecture, un morceau de fichier. */
const SANS_ECHO = /^(GET |POST \/(fabriquer|lire|heures|impression|depot)$|PUT \/(vu|lu|ecrit|reaction|garder|impression\/morceau|consignes|analyse|plus-tard|stickers\/(garder|retirer))$)/;
/** Et celles-ci ne changent ni ce qui attend l'équipe, ni ce qui attend le candidat : le résumé n'a pas à suivre. Dans le doute, une route n'est pas ici. */
const SANS_EFFET = /^(GET |POST \/(fabriquer|lire|heures|depot)$|PUT \/(ecrit|reaction|garder|impression\/morceau|consignes|stickers\/(garder|retirer))$)/;
/**
 * Personne n'écrit trois mille fois en une heure : c'est un robot, ou un compte volé. Ce n'est pas un quota d'usage (décision du 2 janvier
 * 2027). Pour l'équipe, le compte est par personne, tous dossiers réunis, et l'atelier écrit une page à chaque pause de frappe.
 */
export const ECRITURES_D_UN_ROBOT = { candidat: 3000, equipe: 12_000 };
async function surveillerEcritures(c: Contexte, candidat: Candidat, equipe: boolean): Promise<void> {
  const qui = equipe ? 'equipe' as const : 'candidat' as const, cible = equipe ? c.req.identite?.sub ?? 'inconnu' : candidat.id, iso = c.maintenant.toISOString(), jour = iso.slice(0, 10), cle = `${qui}:${cible}:${iso.slice(11, 13)}`;
  if (await c.deps.stockage.prendreQuota(`coulisses-ecritures:${cle}`, jour, ECRITURES_D_UN_ROBOT[qui])) return;
  // Une seule ligne par heure : un robot ne remplit pas aussi le journal.
  if (await c.deps.stockage.prendreQuota(`coulisses-ecritures-dites:${cle}`, jour, 1)) c.deps.journal?.({ niveau: 'erreur', evenement: 'ecritures_anormales', qui, cible });
  throw new RefusModule(429, 'ecritures_anormales', 'Tout est en pause par sécurité, et rien n’est perdu. Écrivez-nous, on regarde tout de suite.', 3600 - Math.floor(c.maintenant.getTime() / 1000) % 3600);
}
/** Fait travailler un module, et un seul : ce qu'il reçoit, ce qu'il peut lire, et ce qui se passe s'il tombe. */
export async function executer(c: Contexte, d: DependancesCoulisses, candidat: Candidat, m: ModuleServeur | undefined, routes: RoutesModule | undefined, cle: string, equipe = false): Promise<Reponse> {
  const faire = routes && Object.hasOwn(routes, cle) ? routes[cle] : undefined;
  if (!m || !faire) return probleme(404, 'route_inconnue', 'Cette adresse n’existe pas.');
  try {
    const corps = /^(GET|DELETE) /.test(cle) ? {} : objet(c, CORPS_MODULE);
    if (estReponse(corps)) return corps;
    // Juste avant la première écriture, et pas avant : une lecture ou un refus ne coûtent rien. Le signe « en train d'écrire » se limite tout seul.
    let marque: string | undefined, premiere: Promise<void> | undefined;
    const avant = () => (premiere ??= (async () => { if (cle !== 'PUT /ecrit') await surveillerEcritures(c, candidat, equipe); if (!SANS_EFFET.test(cle)) marque = await marquer(d.magasin, candidat.id, m.id, c.maintenant); })());
    const r = json(200, await faire(await contexteDe(c, d, candidat, m, corps, equipe, { avant })) ?? {});
    if (marque) await apresGeste(c, d, candidat, { module: m.id, marque, parEquipe: equipe, echo: !SANS_ECHO.test(cle) });
    return r;
  } catch (e) {
    if (e instanceof RefusModule) return probleme(e.statut, e.code, e.message, e.attendre ? { attendre: e.attendre } : {}, e.attendre ? { 'retry-after': String(e.attendre) } : {});
    if (e instanceof ErreurVersion) return probleme(409, 'deja_modifie', 'Quelqu’un vient de modifier cette page. Relisez-la, puis recommencez.');
    c.deps.journal?.({ niveau: 'erreur', evenement: 'module_en_echec', module: m.id, idRequete: c.req.idRequete, erreur: e instanceof Error ? e.name : 'inconnue' });
    return probleme(503, 'module_indisponible', 'Cette partie se repose un instant. Le reste fonctionne.');
  }
}

type Traiter = (c: Contexte, d: DependancesCoulisses) => Promise<Reponse>;
const route = (methode: string, motif: RegExp, nom: string, traiter: Traiter): Route => ({
  methode, motif, nom: `coulisses_${nom}`, coulisses: true,
  async traiter(c) {
    if (!c.deps.coulisses) return probleme(404, 'route_inconnue', 'Cette adresse n’existe pas.');
    // Le cookie part tout seul avec chaque requête : une écriture doit donc prouver qu'elle vient de notre page.
    if (methode !== 'GET' && !origineAutorisee(c.req.entetes.origin, c.deps.originesCoulisses ?? [])) return probleme(403, 'origine_refusee', "Cette origine n'est pas autorisée.");
    return traiter(c, c.deps.coulisses);
  },
});
const connecte = (traiter: (c: Contexte, d: DependancesCoulisses, moi: Connecte) => Promise<Reponse>): Traiter => async (c, d) => { const moi = await qui(c, d); return moi ? traiter(c, d, moi) : SORTIE(); };
/** Un CV ou un patch entier tient dans une requête de module ; partout ailleurs, la petite limite reste. */
const CORPS_MODULE = 128 * 1024;
const objet = (c: Contexte, max?: number): Record<string, unknown> | Reponse => { const r = lireJson(c.req, max); return r.ok ? (r.valeur && typeof r.valeur === 'object' && !Array.isArray(r.valeur) ? r.valeur as Record<string, unknown> : {}) : r.reponse; };
const estReponse = (v: Record<string, unknown> | Reponse): v is Reponse => 'statut' in v && 'corps' in v && 'entetes' in v;

export const ROUTES_COULISSES: Route[] = [
  route('POST', /^\/v1\/coulisses\/connexion$/, 'connexion', async (c, d) => {
    const o = objet(c); if (estReponse(o)) return o;
    const email = nettoyerEmail(o.email), avec = o.avec === 'cle' ? 'cle' as const : 'code' as const, jour = dateParis(c.maintenant);
    if (!email || !FORMAT_EMAIL_SIMPLE.test(email)) return probleme(422, 'donnees_invalides', 'Indiquez votre adresse e-mail.', { erreurs: { email: 'Indiquez votre adresse e-mail.' } });
    const trop = () => probleme(429, 'trop_d_essais', 'Trop d’essais aujourd’hui. Écrivez à votre accompagnant, il vous ouvre la porte.');
    if (c.req.ip && !(await c.deps.stockage.prendreQuota(`coulisses:${cleEssais(c.deps.secretJeton, c.req.ip, jour)}`, jour, MAX_ESSAIS_PAR_CONNEXION))) return trop();
    const f = await new Candidats(d.magasin).parEmail(email), defis = new Defis(d.magasin);
    // Adresse inconnue, accès suspendu, trop de codes : même réponse, et aucun message envoyé à quelqu'un qui n'a rien demandé.
    const permis = f && f.valeur.etat !== 'suspendu' && (avec === 'cle' || await c.deps.stockage.prendreQuota(`coulisses-code:${f.valeur.id}`, jour, MAX_CODES_PAR_ADRESSE));
    const r = permis ? await d.portier.commencer(email, avec) : undefined;
    return json(200, { defi: await defis.ouvrir(r && { email, session: r.session }, c.maintenant), ...(avec === 'cle' ? { cle: r?.cle ?? null } : {}) });
  }),
  route('POST', /^\/v1\/coulisses\/entree$/, 'entree', async (c, d) => {
    const o = objet(c); if (estReponse(o)) return o;
    const jeton = texte(o.defi, 64), code = texte(o.code, 12), jour = dateParis(c.maintenant);
    if (!jeton || (code ? !/^\d{6,8}$/.test(code) : !o.cle)) return REFUS_CODE();
    if (c.req.ip && !(await c.deps.stockage.prendreQuota(`coulisses:${cleEssais(c.deps.secretJeton, c.req.ip, jour)}`, jour, MAX_ESSAIS_PAR_CONNEXION))) return probleme(429, 'trop_d_essais', 'Trop d’essais aujourd’hui.');
    const defis = new Defis(d.magasin), defi = await defis.essayer(jeton);
    const r = defi && await d.portier.verifier(defi.email, defi.session, code ? { code } : { cle: o.cle });
    if (!r) return REFUS_CODE();
    if (!('acces' in r)) { await defis.avancer(jeton, r.session); return REFUS_CODE(); }
    await defis.fermer(jeton);
    return entrer(c, d, defi.email, r.acces);
  }),
  route('GET', /^\/v1\/coulisses\/moi$/, 'moi', connecte(async (c, d, { candidat: x }) =>
    json(200, { prenom: x.prenom, recherche: x.recherche, cle: x.cle, accompagnant: await c.deps.prenomDe(x.accompagnantId), depuis: x.premiereVisite, modules: visibles(d, x.id).map((m) => m.id) }))),
  route('POST', /^\/v1\/coulisses\/cle\/preparation$/, 'cle_preparation', connecte(async (_c, d, moi) =>
    (moi.acces ? json(200, { options: await d.portier.preparerCle(moi.acces) }) : probleme(409, 'code_a_refaire', 'Entrez un nouveau code pour ajouter une clé.')))),
  route('POST', /^\/v1\/coulisses\/cle$/, 'cle', connecte(async (c, d, moi) => {
    const o = objet(c); if (estReponse(o)) return o;
    if (!moi.acces || !o.cle) return probleme(409, 'code_a_refaire', 'Entrez un nouveau code pour ajouter une clé.');
    await d.portier.enregistrerCle(moi.acces, o.cle);
    await new Candidats(d.magasin).modifier(moi.candidat.id, { cle: true });
    return json(200, { cle: true });
  })),
  route('POST', /^\/v1\/coulisses\/sortie$/, 'sortie', async (c, d) => {
    const jeton = lireCookie(c.req.cookies);
    if (jeton) await new Sessions(d.magasin).fermer(jeton);
    return { ...json(200, {}), cookies: [cookieEfface] };
  }),
  route('GET', /^\/v1\/coulisses\/alertes$/, 'alertes', connecte(async (_c, d) => etatAlertes(d))),
  route('POST', /^\/v1\/coulisses\/alertes$/, 'alertes_appareil', connecte((c, d, { candidat }) => abonner(c, d, candidat))),
  route('POST', /^\/v1\/coulisses\/alertes\/retrait$/, 'alertes_retrait', connecte((c, d, { candidat }) => retirer(c, d, candidat))),
  ...['GET', 'POST', 'PUT', 'DELETE'].map((methode) => route(methode, /^\/v1\/coulisses\/m\/([a-z][a-z-]{1,23})(\/[\w/-]{1,80})?$/, 'module', connecte(async (c, d, { candidat }) => {
    const [nom, chemin = ''] = c.parametres, m = visibles(d, candidat.id).find((x) => x.id === nom);
    return executer(c, d, candidat, m, m?.routes, `${methode} ${chemin}`);
  }))),
];
