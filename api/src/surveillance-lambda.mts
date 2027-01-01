// Point d'entrée de la fonction de surveillance (une fois par minute). Elle a sa propre archive et ses propres droits :
// elle ne peut ni lire une réservation, ni écrire dans la table de la plateforme.
import { GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm';
import { SESv2Client } from '@aws-sdk/client-sesv2';
import { GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { creerEnvoyeurSes } from './courriel.mts';
import { motifErreur } from './motif-erreur.mts';
import { creerClientDocument } from './stockage-dynamodb.mts';
import { cibles, surveiller, verifierCible, type DependancesSurveillance, type Deploiement, type Etat, type Hebergeur, type PanneFinie } from './surveillance.mts';

const CLE_ALERTE = 'horsfiltre-production';

export type ConfigurationSurveillance = {
  mode: 'observation' | 'actif'; urlSite: string; urlApi: string; table: string;
  expediteur: string; ensemble: string; destinataire: string;
  paramAlarme: string; paramBattement: string;
  cloudflare: { compte: string; projet: string; paramJeton: string } | undefined;
};

export function lireConfigurationSurveillance(env: Record<string, string | undefined>): ConfigurationSurveillance {
  const requis = (nom: string): string => { const v = env[nom]?.trim(); if (!v) throw new Error(`Variable d'environnement manquante : ${nom}`); return v; };
  const mode = requis('MODE');
  if (mode !== 'observation' && mode !== 'actif') throw new Error('MODE doit valoir « observation » ou « actif »');
  const cf = ['CLOUDFLARE_COMPTE', 'CLOUDFLARE_PROJET', 'PARAM_JETON_CLOUDFLARE'].map((n) => env[n]?.trim() ?? '');
  if (cf.some(Boolean) && !cf.every(Boolean)) throw new Error('Configuration Cloudflare incomplète : les trois variables vont ensemble');
  return {
    mode, urlSite: requis('URL_SITE'), urlApi: requis('URL_API'), table: requis('TABLE_ETAT'),
    expediteur: requis('EXPEDITEUR'), ensemble: requis('ENSEMBLE_CONFIGURATION'), destinataire: requis('DESTINATAIRE'),
    paramAlarme: requis('PARAM_CLE_ALARME'), paramBattement: requis('PARAM_CLE_BATTEMENT'),
    cloudflare: cf.every(Boolean) ? { compte: cf[0]!, projet: cf[1]!, paramJeton: cf[2]! } : undefined,
  };
}

const exiger = async (r: Response, quoi: string) => { if (!r.ok) throw new Error(`${quoi} : code ${r.status}`); return r; };

/** ilert : l'alarme (priorité haute), sa fin, et le battement qui prouve que la surveillance elle-même tourne. */
export function creerIlert(cleAlarme: string, cleBattement: string, fetchImpl: typeof fetch = fetch) {
  const evenement = async (corps: Record<string, unknown>) => {
    await exiger(await fetchImpl('https://api.ilert.com/api/events', { method: 'POST', signal: AbortSignal.timeout(6_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ integrationKey: cleAlarme, alertKey: CLE_ALERTE, ...corps }) }), 'ilert');
  };
  return {
    sonner: (summary: string, details: string) => evenement({ eventType: 'ALERT', priority: 'HIGH', summary, details }),
    cesser: () => evenement({ eventType: 'RESOLVE' }),
    battre: async () => { await exiger(await fetchImpl(`https://beat.ilert.com/api/pings/${encodeURIComponent(cleBattement)}`, { method: 'POST', signal: AbortSignal.timeout(6_000) }), 'battement'); },
  };
}

type DeploiementCloudflare = { id: string; created_on: string; latest_stage?: { name?: string; status?: string } };
/** Cloudflare Pages : lire les versions en ligne, et revenir à l'une d'elles. Rien d'autre. */
export function creerHebergeur(c: { compte: string; projet: string; jeton: string }, fetchImpl: typeof fetch = fetch): Hebergeur {
  const base = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(c.compte)}/pages/projects/${encodeURIComponent(c.projet)}`;
  const appel = async <T,>(chemin: string, method: 'GET' | 'POST' = 'GET'): Promise<T> => {
    const r = await exiger(await fetchImpl(`${base}${chemin}`, { method, signal: AbortSignal.timeout(8_000), headers: { authorization: `Bearer ${c.jeton}` } }), 'Cloudflare');
    const corps = await r.json() as { success?: boolean; result?: T };
    if (!corps.success || !corps.result) throw new Error('Cloudflare : réponse refusée');
    return corps.result;
  };
  const lire = (x: DeploiementCloudflare): Deploiement => ({ id: x.id, creeLe: x.created_on, reussi: x.latest_stage?.name === 'deploy' && x.latest_stage.status === 'success' });
  return {
    actuel: async () => lire((await appel<{ canonical_deployment: DeploiementCloudflare }>('')).canonical_deployment),
    precedents: async () => (await appel<DeploiementCloudflare[]>('/deployments?env=production&per_page=10')).map(lire),
    revenir: async (id) => { await appel(`/deployments/${encodeURIComponent(id)}/rollback`, 'POST'); },
  };
}

const journal = (e: Record<string, unknown>) => console.log(JSON.stringify(e));

async function initialiser(): Promise<DependancesSurveillance> {
  const c = lireConfigurationSurveillance(process.env);
  const noms = [c.paramAlarme, c.paramBattement, ...(c.cloudflare ? [c.cloudflare.paramJeton] : [])];
  const r = await new SSMClient({}).send(new GetParametersCommand({ Names: noms, WithDecryption: true }));
  const secret = (nom: string): string => { const v = r.Parameters?.find((p) => p.Name === nom)?.Value?.trim(); if (!v) throw new Error(`Paramètre introuvable ou vide : ${nom}`); return v; };
  const ilert = creerIlert(secret(c.paramAlarme), secret(c.paramBattement));
  const document = creerClientDocument({});
  return {
    mode: c.mode,
    verifier: () => Promise.all(cibles(c.urlSite, c.urlApi).map((x) => verifierCible(x))),
    lireEtat: async () => ((await document.send(new GetCommand({ TableName: c.table, Key: { id: 'production' }, ConsistentRead: true }))).Item?.etat as Etat | undefined) ?? { panne: false },
    ecrireEtat: async (etat) => { await document.send(new PutCommand({ TableName: c.table, Item: { id: 'production', etat } })); },
    noterPassage: async (vuLe, panne) => {
      const cle = { id: 'passages' };
      const avant = panne ? ((await document.send(new GetCommand({ TableName: c.table, Key: cle, ConsistentRead: true }))).Item?.pannes as PanneFinie[] | undefined) ?? [] : undefined;
      await document.send(new UpdateCommand({
        TableName: c.table, Key: cle, UpdateExpression: panne ? 'SET vuLe = :v, #m = :m, pannes = :p' : 'SET vuLe = :v, #m = :m', ExpressionAttributeNames: { '#m': 'mode' },
        ExpressionAttributeValues: { ':v': vuLe, ':m': c.mode, ...(panne ? { ':p': [panne, ...avant!].slice(0, 20) } : {}) },
      }));
    },
    ...ilert,
    ...(c.cloudflare ? { hebergeur: creerHebergeur({ compte: c.cloudflare.compte, projet: c.cloudflare.projet, jeton: secret(c.cloudflare.paramJeton) }) } : {}),
    envoyer: creerEnvoyeurSes(new SESv2Client({}), { expediteur: c.expediteur, ensemble: c.ensemble }),
    destinataire: c.destinataire, maintenant: () => new Date(), journal,
  };
}

let pretes: Promise<DependancesSurveillance> | undefined;
export const handler = async () => {
  try {
    pretes ??= initialiser();
    const d = await pretes.catch((e: unknown) => { pretes = undefined; throw e; });
    return await surveiller(d);
  } catch (e) {
    journal({ niveau: 'erreur', evenement: 'surveillance_en_echec', ...motifErreur(e) });
    throw e; // pas de battement : ilert sonne si cela dure
  }
};
