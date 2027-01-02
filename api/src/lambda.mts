// Point d'entrée de la fonction Lambda : traduit un événement d'API Gateway (HTTP API, format 2.0) en requête,
// la passe au gestionnaire (http.mts), et traduit la réponse. Le câblage (stockage, secrets) se fait une seule fois,
// au premier appel, puis la fonction le garde en mémoire.
//
// Identité : elle ne vient QUE du contexte que renseigne l'autorisation JWT d'API Gateway, après vérification de
// la signature du jeton. Aucun en-tête, aucun paramètre fourni par l'appelant n'est jamais lu comme une identité.
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import type { Stockage } from '../../shared/src/index.mts';
import { groupesDepuisClaim, type DependancesHttp, type Identite, type Reponse, type Requete } from './commun.mts';
import { creerGestionnaire } from './http.mts';
import { creerEnvoyeurSes, type Envoyeur } from './courriel.mts';
import { motifErreur } from './motif-erreur.mts';
import { creerNotifications } from './notifications.mts';
import { envoyerBilan } from './bilans.mts';
import { creerObservation } from './observation.mts';
import { CloudWatchClient } from '@aws-sdk/client-cloudwatch';
import { creerMarque } from './guet.mts';
import { CLES_ALERTE, creerIlert, type Ligne } from './ilert.mts';
import { lireCibles, mesurer } from './veille-aws.mts';
import { executerRappels } from './rappels.mts';
import { adresseVisiteur } from './reseau.mts';
import { traiterRetour } from './retours.mts';
import { creerClientDocument, StockageDynamoDB } from './stockage-dynamodb.mts';
import { creerVerificateurTurnstile } from './turnstile.mts';
import { CognitoIdentityProviderClient } from '@aws-sdk/client-cognito-identity-provider';
import { MagasinDynamoDB } from './coulisses/magasin.mts';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { S3Client } from '@aws-sdk/client-s3';
import { CoffreS3 } from './coulisses/coffre.mts';
import { fabriqueLambda } from './coulisses/fabrique.mts';
import { creerInvitation } from './coulisses/invitation.mts';
import { portierCognito } from './coulisses/portier.mts';
import { creerPoussee, vapidDe } from './coulisses/pousser.mts';
import { passage, type Veille } from './coulisses/alertes.mts';

// ------------------------------------------------------------------------------------------------ événement et réponse

export type EvenementApi = {
  rawPath: string;
  queryStringParameters?: Record<string, string | undefined>;
  headers?: Record<string, string | undefined>;
  cookies?: string[];
  body?: string | null;
  isBase64Encoded?: boolean;
  requestContext: {
    requestId: string;
    http: { method: string; sourceIp?: string };
    authorizer?: { jwt?: { claims?: Record<string, unknown> } };
  };
};

export type ReponseApi = { statusCode: number; headers: Record<string, string>; body: string; cookies?: string[] };

/** L'identité vérifiée par API Gateway, s'il y en a une. Rien d'autre que le contexte de l'autorisation n'est lu. */
export function identiteDepuisEvenement(evt: EvenementApi): Identite | undefined {
  const claims = evt.requestContext.authorizer?.jwt?.claims;
  if (!claims) return undefined;
  const sub = claims.sub;
  if (typeof sub !== 'string' || !sub) return undefined;
  return { sub, groupes: groupesDepuisClaim(claims['cognito:groups']) };
}

export function versRequete(evt: EvenementApi): Requete {
  const entetes: Record<string, string | undefined> = {};
  for (const [nom, valeur] of Object.entries(evt.headers ?? {})) entetes[nom.toLowerCase()] = valeur;
  const corps = evt.body == null ? null : evt.isBase64Encoded ? Buffer.from(evt.body, 'base64').toString('utf8') : evt.body;
  const identite = identiteDepuisEvenement(evt);
  return {
    methode: evt.requestContext.http.method.toUpperCase(),
    chemin: evt.rawPath,
    requete: { ...(evt.queryStringParameters ?? {}) },
    entetes,
    corps,
    ...(evt.cookies ? { cookies: evt.cookies } : {}),
    ip: adresseVisiteur(evt.requestContext.http.sourceIp, entetes['cf-connecting-ip']),
    idRequete: evt.requestContext.requestId,
    ...(identite ? { identite } : {}),
  };
}

export function versReponseApi(r: Reponse): ReponseApi {
  return { statusCode: r.statut, headers: r.entetes, body: r.corps, ...(r.cookies ? { cookies: r.cookies } : {}) };
}

// ------------------------------------------------------------------------------------------------ configuration

export type Configuration = {
  nomTable: string;
  originesPubliques: string[];
  originesAdministration: string[];
  paramSecretJeton: string;
  paramSecretTurnstile: string;
  /** Noms d'hôte sur lesquels le widget Turnstile peut s'afficher. Vide : pas de contrôle (préproduction). */
  hotesTurnstile: string[] | undefined;
  /** Envoi des e-mails. Absent : la réservation fonctionne, aucun e-mail ne part (préproduction sans SES, essais). */
  courriel: ConfigurationCourriel | undefined;
  /** Les Coulisses. Absentes : rien ne change pour le site ni pour l'administration. */
  coulisses?: ConfigurationCoulisses | undefined;
};

export type ConfigurationCoulisses = { pool: string; client: string; url: string; essayeurs: string[]; moteur?: string; coffre?: string; banque?: string };

/** Tout ou rien, comme pour les e-mails. */
export function lireConfigurationCoulisses(env: Record<string, string | undefined>): ConfigurationCoulisses | undefined {
  const noms = ['COULISSES_POOL', 'COULISSES_CLIENT', 'COULISSES_URL'] as const, presentes = noms.filter((n) => env[n]?.trim());
  if (!presentes.length) return undefined;
  if (presentes.length < noms.length) throw new Error(`Configuration des Coulisses incomplète, variable(s) manquante(s) : ${noms.filter((n) => !env[n]?.trim()).join(', ')}`);
  const url = env.COULISSES_URL!.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(url)) throw new Error('COULISSES_URL doit être une adresse https sans chemin');
  return { pool: env.COULISSES_POOL!.trim(), client: env.COULISSES_CLIENT!.trim(), url, essayeurs: liste(env.COULISSES_ESSAYEURS), ...(env.COULISSES_MOTEUR?.trim() ? { moteur: env.COULISSES_MOTEUR.trim() } : {}), ...(env.PARAM_BANQUE?.trim() ? { banque: env.PARAM_BANQUE.trim() } : {}), ...(env.COULISSES_COFFRE?.trim() ? { coffre: env.COULISSES_COFFRE.trim() } : {}) };
}

export type ConfigurationCourriel = { expediteur: string; ensemble: string; copieInterne: string; urlSite: string };

/** Les quatre variables vont ensemble : toutes présentes, ou aucune. Une configuration à moitié remplie est une erreur, pas un silence. */
export function lireConfigurationCourriel(env: Record<string, string | undefined>): ConfigurationCourriel | undefined {
  const noms = ['EXPEDITEUR', 'ENSEMBLE_CONFIGURATION', 'COPIE_INTERNE', 'URL_SITE'] as const;
  const presentes = noms.filter((n) => env[n]?.trim());
  if (presentes.length === 0) return undefined;
  const manquantes = noms.filter((n) => !env[n]?.trim());
  if (manquantes.length) throw new Error(`Configuration des e-mails incomplète, variable(s) manquante(s) : ${manquantes.join(', ')}`);
  const url = env.URL_SITE!.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(url)) throw new Error("URL_SITE doit être une adresse https sans chemin, par exemple https://horsfiltre.fr");
  return { expediteur: env.EXPEDITEUR!.trim(), ensemble: env.ENSEMBLE_CONFIGURATION!.trim(), copieInterne: env.COPIE_INTERNE!.trim(), urlSite: url };
}

const liste = (v: string | undefined): string[] => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);

/** Lit la configuration dans l'environnement de la fonction. Une valeur manquante est une erreur claire, jamais une valeur par défaut silencieuse. */
export function lireConfiguration(env: Record<string, string | undefined>): Configuration {
  const requis = (nom: string): string => {
    const v = env[nom]?.trim();
    if (!v) throw new Error(`Variable d'environnement manquante : ${nom}`);
    return v;
  };
  const hotes = liste(env.TURNSTILE_HOTES);
  return {
    nomTable: requis('TABLE_NAME'),
    originesPubliques: liste(requis('ORIGINES_PUBLIQUES')),
    originesAdministration: liste(requis('ORIGINES_ADMINISTRATION')),
    paramSecretJeton: requis('PARAM_SECRET_JETON'),
    paramSecretTurnstile: requis('PARAM_SECRET_TURNSTILE'),
    hotesTurnstile: hotes.length ? hotes : undefined,
    courriel: lireConfigurationCourriel(env),
    coulisses: lireConfigurationCoulisses(env),
  };
}

// ------------------------------------------------------------------------------------------------ secrets

/** Une clé facultative, relue au plus toutes les cinq minutes. Absente ou illisible : la fonction qu'elle ouvre reste fermée, le reste marche. */
export function creerLecteurCle(ssm: ClientParametres, nom: string, heure: () => number, journal: (e: Record<string, unknown>) => void) {
  let connue: { cle: string | undefined; jusqua: number } | undefined;
  return async () => {
    if (connue && connue.jusqua > heure()) return connue.cle;
    try { const v = (await ssm.send(new GetParametersCommand({ Names: [nom], WithDecryption: true }))).Parameters?.[0]?.Value?.trim(); connue = { cle: v && /^[\w-]{10,200}$/.test(v) ? v : undefined, jusqua: heure() + 300_000 }; }
    catch (e) { journal({ niveau: 'erreur', evenement: 'cle_illisible', erreur: e instanceof Error ? e.name : 'inconnue' }); connue = { cle: connue?.cle, jusqua: heure() + 60_000 }; }
    return connue.cle;
  };
}
export type ClientParametres = { send: (commande: GetParametersCommand) => Promise<{ Parameters?: { Name?: string; Value?: string }[]; InvalidParameters?: string[] }> };

const LONGUEUR_MIN_SECRET_JETON = 32;

/** Lit les deux secrets. Les erreurs nomment le paramètre, jamais sa valeur. */
export async function lireSecrets(ssm: ClientParametres, config: Pick<Configuration, 'paramSecretJeton' | 'paramSecretTurnstile'>): Promise<{ jeton: string; turnstile: string }> {
  const r = await ssm.send(new GetParametersCommand({ Names: [config.paramSecretJeton, config.paramSecretTurnstile], WithDecryption: true }));
  if (r.InvalidParameters?.length) throw new Error(`Paramètre introuvable dans le magasin de paramètres : ${r.InvalidParameters.join(', ')}`);
  const valeur = (nom: string): string => {
    const v = r.Parameters?.find((p) => p.Name === nom)?.Value;
    if (!v) throw new Error(`Paramètre vide ou illisible : ${nom}`);
    return v;
  };
  const jeton = valeur(config.paramSecretJeton);
  if (jeton.length < LONGUEUR_MIN_SECRET_JETON) throw new Error(`Le secret ${config.paramSecretJeton} est trop court (${LONGUEUR_MIN_SECRET_JETON} caractères au moins)`);
  return { jeton, turnstile: valeur(config.paramSecretTurnstile) };
}

/** Lit un seul secret, avec les mêmes garde-fous : paramètre introuvable, vide ou trop court = erreur qui nomme le paramètre, jamais la valeur. */
export async function lireSecretJeton(ssm: ClientParametres, nom: string): Promise<string> {
  const r = await ssm.send(new GetParametersCommand({ Names: [nom], WithDecryption: true }));
  if (r.InvalidParameters?.length) throw new Error(`Paramètre introuvable dans le magasin de paramètres : ${nom}`);
  const v = r.Parameters?.find((p) => p.Name === nom)?.Value;
  if (!v) throw new Error(`Paramètre vide ou illisible : ${nom}`);
  if (v.length < LONGUEUR_MIN_SECRET_JETON) throw new Error(`Le secret ${nom} est trop court (${LONGUEUR_MIN_SECRET_JETON} caractères au moins)`);
  return v;
}

// ------------------------------------------------------------------------------------------------ application

/**
 * La ligne qui réveille, avec sa clé lue dans SSM au moment de s'en servir. `PARAM_ALARME` n'est donné qu'à la fonction des alertes :
 * ailleurs, et tant qu'il manque, rien ne sonne. `alerte` sépare les sources : en fermer une ne touche pas aux autres.
 */
export function creerAlarme(param: string | undefined, alerte: Parameters<typeof creerIlert>[1], o: { ssm: ClientParametres; heure: () => number; journal: (e: Record<string, unknown>) => void; fetchImpl?: typeof fetch | undefined }): (Ligne & Required<Pick<Veille, 'prete'>>) | undefined {
  const nom = param?.trim(); if (!nom) return undefined;
  const cle = creerLecteurCle(o.ssm, nom, o.heure, o.journal);
  return { ...creerIlert(cle, alerte, o.fetchImpl), prete: async () => Boolean(await cle()) };
}

const DUREE_CACHE_PRENOMS_MS = 5 * 60_000;

export type Injections = {
  ssm?: ClientParametres;
  stockage?: Stockage;
  maintenant?: () => Date;
  fetchImpl?: typeof fetch;
  journal?: (evenement: Record<string, unknown>) => void;
  /** Remplace l'environnement pour `VEILLE` et `PARAM_ALARME` (essais). */
  env?: Record<string, string | undefined>;
  /** Remplace l'envoi réel par SES (essais). */
  envoyeur?: Envoyeur;
  /** La mesure d'audience et la surveillance, pour Pilotage. */
  observation?: Pick<DependancesHttp, 'mesure' | 'sante'>;
};

/** Construit le gestionnaire : lit les secrets, branche le stockage et la vérification Turnstile. */
export const creerApplication = async (config: Configuration, injections: Injections = {}): Promise<(req: Requete) => Promise<Reponse>> => creerGestionnaire(await creerDependances(config, injections));
export async function creerDependances(config: Configuration, injections: Injections = {}): Promise<DependancesHttp> {
  const ssm = injections.ssm ?? (new SSMClient({}) as unknown as ClientParametres);
  const secrets = await lireSecrets(ssm, config);
  const stockage = injections.stockage ?? new StockageDynamoDB(creerClientDocument({}), config.nomTable);

  // Les prénoms changent rarement, et la liste des créneaux en a besoin pour chaque ligne : une courte mémoire évite des lectures.
  const prenoms = new Map<string, { prenom: string; jusqua: number }>();
  const maintenant = injections.maintenant ?? (() => new Date());
  const prenomDe: DependancesHttp['prenomDe'] = async (id) => {
    const connu = prenoms.get(id);
    if (connu && connu.jusqua > maintenant().getTime()) return connu.prenom;
    const prenom = (await stockage.lireAccompagnant(id))?.prenom ?? '';
    prenoms.set(id, { prenom, jusqua: maintenant().getTime() + DUREE_CACHE_PRENOMS_MS });
    return prenom;
  };

  const journal = injections.journal ?? ((e: Record<string, unknown>) => console.log(JSON.stringify(e)));
  const envoyer = config.courriel && (injections.envoyeur ?? creerEnvoyeurSes(new SESv2Client({}), { expediteur: config.courriel.expediteur, ensemble: config.courriel.ensemble, maintenant }));
  // Sans e-mail, pas d'invitation possible : les Coulisses restent fermées plutôt qu'à moitié ouvertes.
  const vapid = vapidDe(secrets.jeton, `mailto:${config.courriel?.expediteur ?? 'contact@horsfiltre.fr'}`);
  const env = injections.env ?? process.env, cibles = lireCibles(env.VEILLE);
  if (env.VEILLE?.trim() && !cibles) journal({ niveau: 'erreur', evenement: 'veille_mal_configuree' }); // l'écran dira « pas encore branchée »
  const alarme = creerAlarme(env.PARAM_ALARME, CLES_ALERTE.plateforme, { ssm, heure: () => maintenant().getTime(), journal, fetchImpl: injections.fetchImpl });
  const coulisses = config.coulisses && envoyer && {
    magasin: new MagasinDynamoDB(creerClientDocument({}), config.nomTable),
    portier: portierCognito(new CognitoIdentityProviderClient({}), config.coulisses),
    urlCoulisses: config.coulisses.url, essayeurs: config.coulisses.essayeurs,
    inviter: creerInvitation({ envoyer, journal, url: config.coulisses.url, prenomDe }),
    alertes: { pousser: creerPoussee(vapid, injections.fetchImpl, journal), clePublique: vapid.publique, envoyer, equipe: config.courriel!.copieInterne, urlAdministration: config.originesAdministration[0]! },
    ...(config.coulisses.banque ? { banque: creerLecteurCle(ssm, config.coulisses.banque, () => maintenant().getTime(), journal) } : {}),
    ...(config.coulisses.coffre ? { coffre: new CoffreS3(new S3Client({}), config.coulisses.coffre) } : {}),
    // Un seul essai, et une attente bornée : mieux vaut dire « réessayez » que laisser quelqu'un devant un rideau fermé.
    ...(config.coulisses.moteur ? { fabrique: fabriqueLambda(new LambdaClient({ maxAttempts: 2 }), config.coulisses.moteur) } : {}),
  };
  const notifications = config.courriel && envoyer
    ? creerNotifications({
        stockage, maintenant, journal, secretJeton: secrets.jeton, config: { copieInterne: config.courriel.copieInterne, urlSite: config.courriel.urlSite },
        envoyer,
      })
    : undefined;

  return {
    ...(notifications ?? {}),
    stockage,
    maintenant,
    secretJeton: secrets.jeton,
    verifierTurnstile: creerVerificateurTurnstile({ secret: secrets.turnstile, hotesAutorises: config.hotesTurnstile, ...(injections.fetchImpl ? { fetchImpl: injections.fetchImpl } : {}) }),
    prenomDe,
    originesAutorisees: config.originesPubliques,
    originesAdministration: config.originesAdministration,
    journal,
    ...(coulisses ? { coulisses, originesCoulisses: [config.coulisses!.url] } : {}),
    ...(injections.observation ?? {}),
    ...(cibles ? { veille: { budget: cibles.budget, mesurer: (quand: Date) => mesurer(new CloudWatchClient({}), cibles, quand), ...alarme } } : {}),
  };
}

// ------------------------------------------------------------------------------------------------ gestionnaire Lambda

/**
 * Fabrique le gestionnaire. L'initialisation (secrets, stockage) se fait au premier appel et est conservée ; si elle
 * échoue, elle sera retentée à l'appel suivant, et l'appelant reçoit une erreur générique sans aucun détail.
 */
export function creerHandler(initialiser: () => Promise<(req: Requete) => Promise<Reponse>>, journal: (e: Record<string, unknown>) => void = (e) => console.log(JSON.stringify(e))) {
  let application: Promise<(req: Requete) => Promise<Reponse>> | undefined;
  return async (evt: EvenementApi): Promise<ReponseApi> => {
    try {
      application ??= initialiser();
      const gestionnaire = await application.catch((e: unknown) => {
        application = undefined; // on réessaiera au prochain appel
        throw e;
      });
      return versReponseApi(await gestionnaire(versRequete(evt)));
    } catch (e) {
      journal({ niveau: 'erreur', evenement: 'initialisation_ou_traitement_en_echec', ...motifErreur(e) });
      return versReponseApi({
        statut: 500,
        entetes: { 'content-type': 'application/problem+json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
        corps: JSON.stringify({ type: 'https://horsfiltre.fr/erreurs/erreur-interne', title: "Une erreur s'est produite. Réessayez dans un instant.", status: 500, code: 'erreur_interne' }),
      });
    }
  };
}

const observer = () => creerObservation(process.env, { ssm: () => new SSMClient({}), document: () => creerClientDocument({}) });
export const handler = creerHandler(() => creerApplication(lireConfiguration(process.env), { observation: observer() }));

// ------------------------------------------------------------------------------------------------ rappels et retours (hors API)

const journalConsole = (e: Record<string, unknown>) => console.log(JSON.stringify(e));
const tache = <E, R>(initialiser: () => Promise<(evenement: E) => Promise<R>>) => {
  let prete: Promise<(evenement: E) => Promise<R>> | undefined;
  return async (evenement: E): Promise<R> => {
    try {
      prete ??= initialiser();
      const executer = await prete.catch((e: unknown) => { prete = undefined; throw e; });
      return await executer(evenement);
    } catch (e) {
      journalConsole({ niveau: 'erreur', evenement: 'tache_en_echec', ...motifErreur(e) });
      throw e; // EventBridge réessaie, et l'échec reste visible
    }
  };
};

/** Toutes les 5 minutes : les rappels de la veille et d'une heure avant. */
export const handlerRappels = tache<unknown, unknown>(async () => {
  const courriel = lireConfigurationCourriel(process.env);
  if (!courriel) throw new Error("Les rappels exigent la configuration des e-mails (EXPEDITEUR, ENSEMBLE_CONFIGURATION, COPIE_INTERNE, URL_SITE)");
  const nomSecret = process.env.PARAM_SECRET_JETON?.trim();
  const nomTable = process.env.TABLE_NAME?.trim();
  if (!nomSecret || !nomTable) throw new Error('Variables manquantes : PARAM_SECRET_JETON, TABLE_NAME');
  const secret = (await lireSecretJeton(new SSMClient({}) as unknown as ClientParametres, nomSecret));
  const stockage = new StockageDynamoDB(creerClientDocument({}), nomTable);
  const envoyer = creerEnvoyeurSes(new SESv2Client({}), { expediteur: courriel.expediteur, ensemble: courriel.ensemble });
  const urlAdministration = process.env.URL_ADMINISTRATION?.trim(), observation = observer();
  return async () => {
    const rappels = await executerRappels({ stockage, envoyer, secretJeton: secret, urlSite: courriel.urlSite, maintenant: () => new Date(), journal: journalConsole });
    // Après les rappels, et à part : un bilan raté ne doit jamais empêcher quelqu'un de recevoir son rappel.
    if (urlAdministration) {
      await envoyerBilan({ stockage, envoyer, destinataire: courriel.copieInterne, urlAdministration, maintenant: () => new Date(), journal: journalConsole, ...observation })
        .catch((e: unknown) => journalConsole({ niveau: 'erreur', evenement: 'courriel_echec', type: 'bilan', ...motifErreur(e) }));
    }
    return rappels;
  };
});

/** `{"essai":"sonnerie"}`, puis `{"essai":"fin"}` : l'équipe vérifie que le téléphone sonne, sans panne. Une alerte à part, qui n'en ferme aucune vraie. */
export async function essayerSonnerie(evenement: unknown, ligne: Ligne | undefined): Promise<{ essai: string } | undefined> {
  const quoi = (evenement as { essai?: unknown } | null | undefined)?.essai; if (quoi === undefined) return undefined;
  if (quoi !== 'sonnerie' && quoi !== 'fin') throw new Error('essai doit valoir « sonnerie » ou « fin »');
  if (!ligne) throw new Error('Variable manquante : PARAM_ALARME');
  if (quoi === 'fin') { await ligne.cesser(); return { essai: 'terminé' }; }
  await ligne.sonner('Hors Filtre : essai de l’alarme', 'Ceci est un essai. Personne n’est bloqué. Lancez la commande de fin pour l’arrêter.');
  return { essai: 'ilert a accepté l’alarme' };
}
/** Sans les Coulisses ou les e-mails, le passage ne ferait rien, en silence, toutes les cinq minutes : mieux vaut une erreur qui se voit. */
export function exigerPourAlertes(config: Configuration): void {
  if (!config.coulisses || !config.courriel) throw new Error('Les alertes exigent la configuration des Coulisses (COULISSES_POOL, COULISSES_CLIENT, COULISSES_URL) et des e-mails (EXPEDITEUR, ENSEMBLE_CONFIGURATION, COPIE_INTERNE, URL_SITE)');
}
/** Toutes les 5 minutes : la veille de la plateforme, les alertes des Coulisses qui dépendent de l'heure, et leurs e-mails de secours. */
export const handlerAlertes = tache<unknown, unknown>(async () => {
  const config = lireConfiguration(process.env); exigerPourAlertes(config);
  const deps = await creerDependances(config), table = process.env.TABLE_SURVEILLANCE?.trim();
  if (table) deps.noterPassageAlertes = creerMarque(creerClientDocument({}), table);
  const essai = creerAlarme(process.env.PARAM_ALARME, CLES_ALERTE.essai, { ssm: new SSMClient({}) as unknown as ClientParametres, heure: Date.now, journal: journalConsole });
  return async (evenement) => (await essayerSonnerie(evenement, essai)) ?? passage(deps);
});

/** À chaque retour de SES (rebond, plainte), par EventBridge. */
export const handlerRetours = tache<unknown, number>(async () => {
  const nomTable = process.env.TABLE_NAME?.trim();
  if (!nomTable) throw new Error('Variable manquante : TABLE_NAME');
  const stockage = new StockageDynamoDB(creerClientDocument({}), nomTable);
  return async (evenement) => traiterRetour(stockage, evenement, new Date(), journalConsole);
});
