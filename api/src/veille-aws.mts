// Lire les mesures qu'Amazon tient déjà, gratuitement. On ne crée aucune mesure à nous : c'est leur nombre qui fait monter les factures.
// Une soixantaine de lectures par contrôle, un contrôle toutes les dix minutes : moins de 300 000 par mois, sur le million offert.
// `GetMetricData` n'est pas dans l'offre gratuite ; `GetMetricStatistics`, si. D'où ce choix.
import { GetMetricStatisticsCommand, type CloudWatchClient, type Statistic } from '@aws-sdk/client-cloudwatch';
import { FONCTIONS, type CleFonction, type Jour, type Mesures, type Serie } from './veille.mts';

export type Cibles = {
  fonctions: { cle: CleFonction; nom: string; go: number }[]; api: string[]; table: string; index?: string[]; ensemble?: string; seau?: string; antivirus?: string; budget: number; /** Combien de demandes Amazon accepte en même temps sur ce compte : elle dépend du compte, donc de l'installation, jamais du code. */ limite?: number;
};
/** La configuration vient de l'installation. Une erreur ici ne doit jamais empêcher l'API de démarrer : on rend `undefined`. */
export function lireCibles(brut: string | undefined): Cibles | undefined {
  try {
    const c = JSON.parse(brut ?? '') as Cibles, { limite, ...reste } = c;
    const bonnes = Array.isArray(c.fonctions) && c.fonctions.every((f) => Object.hasOwn(FONCTIONS, f.cle) && typeof f.nom === 'string' && f.nom !== '' && f.go > 0) && new Set(c.fonctions.map((f) => f.cle)).size === c.fonctions.length;
    // Une limite absente ou absurde ne se devine pas : l'écran parle alors de la limite sans la chiffrer.
    return bonnes && Array.isArray(c.api) && typeof c.table === 'string' && c.budget > 0 ? { ...reste, ...(Number.isInteger(limite) && limite! > 0 ? { limite: limite! } : {}) } : undefined;
  } catch { return undefined; }
}
type Dim = Record<string, string>;
export async function mesurer(cw: Pick<CloudWatchClient, 'send'>, c: Cibles, maintenant: Date): Promise<Mesures> {
  const fin = new Date(Math.ceil(maintenant.getTime() / 300_000) * 300_000), jour0 = new Date(Date.UTC(maintenant.getUTCFullYear(), maintenant.getUTCMonth(), maintenant.getUTCDate() - 35));
  const lire = async (espace: string, nom: string, dim: Dim, periode: number, debut: Date, stat: Statistic = 'Sum') => {
    const r = await cw.send(new GetMetricStatisticsCommand({ Namespace: espace, MetricName: nom, Dimensions: Object.entries(dim).map(([Name, Value]) => ({ Name, Value })), StartTime: debut, EndTime: fin, Period: periode, Statistics: [stat] }));
    return (r.Datapoints ?? []).map((p) => ({ t: p.Timestamp!.toISOString(), n: p[stat] ?? 0 })).sort((a, b) => a.t.localeCompare(b.t));
  };
  const jours = async (e: string, n: string, d: Dim): Promise<Jour[]> => (await lire(e, n, d, 86_400, jour0)).map((x) => ({ jour: x.t.slice(0, 10), n: x.n }));
  const cinq = (e: string, n: string, d: Dim) => lire(e, n, d, 300, new Date(fin.getTime() - 86_400_000));
  const serie = async (e: string, n: string, d: Dim): Promise<Serie> => { const [mois, c5] = await Promise.all([jours(e, n, d), cinq(e, n, d)]); return { mois, cinq: c5 }; };
  const derniere = async (e: string, n: string, d: Dim, s: Statistic, j = 3) => (await lire(e, n, d, 86_400, new Date(fin.getTime() - j * 86_400_000), s)).at(-1)?.n ?? null;
  const ajouter = <T extends { n: number }>(listes: T[][], cle: (x: T) => string): T[] => { const m = new Map<string, T>(); for (const x of listes.flat()) { const k = cle(x), y = m.get(k); m.set(k, y ? { ...y, n: y.n + x.n } : x); } return [...m.values()].sort((a, b) => cle(a).localeCompare(cle(b))); };
  const ensemble = async (l: Promise<Serie>[]): Promise<Serie> => { const s = await Promise.all(l); return { mois: ajouter(s.map((x) => x.mois), (x) => x.jour), cinq: ajouter(s.map((x) => x.cinq), (x) => x.t) }; };
  const api = (n: string) => ensemble(c.api.map((id) => serie('AWS/ApiGateway', n, { ApiId: id })));
  const base = async (n: string) => ajouter(await Promise.all([jours('AWS/DynamoDB', n, { TableName: c.table }), ...(c.index ?? []).map((i) => jours('AWS/DynamoDB', n, { TableName: c.table, GlobalSecondaryIndexName: i }))]), (x) => x.jour);
  const av = c.seau && c.antivirus ? { 'Malware Protection Plan Id': c.antivirus, 'Resource Name': c.seau } : undefined, analyse = (n: string) => (av ? jours('AWS/GuardDuty/MalwareProtection', n, av) : Promise.resolve([]));
  const lenteurs = Promise.all(c.api.map(async (id) => (await cw.send(new GetMetricStatisticsCommand({ Namespace: 'AWS/ApiGateway', MetricName: 'Latency', Dimensions: [{ Name: 'ApiId', Value: id }], StartTime: new Date(fin.getTime() - 86_400_000), EndTime: fin, Period: 86_400, ExtendedStatistics: ['p95'] }))).Datapoints?.at(0)?.ExtendedStatistics?.p95 ?? null));
  const reputation = c.ensemble ? { 'ses:configuration-set': c.ensemble } : {};
  const [demandes, pannes, refus, sortie, p95, lectures, ecritures, freinsL, freinsE, envoyes, rebonds, plaintes, octets, analyses, octetsAnalyses, bloques, rates, fonctions, journaux] = await Promise.all([
    api('Count'), api('5xx'), ensemble(c.fonctions.filter((f) => f.cle !== 'alertes').map(async (f) => ({ mois: [], cinq: await cinq('AWS/Lambda', 'Throttles', { FunctionName: f.nom }) }))), api('DataProcessed'), lenteurs, base('ConsumedReadCapacityUnits'), base('ConsumedWriteCapacityUnits'),
    cinq('AWS/DynamoDB', 'ReadThrottleEvents', { TableName: c.table }), cinq('AWS/DynamoDB', 'WriteThrottleEvents', { TableName: c.table }),
    jours('AWS/SES', 'Send', {}), derniere('AWS/SES', 'Reputation.BounceRate', reputation, 'Maximum'), derniere('AWS/SES', 'Reputation.ComplaintRate', reputation, 'Maximum'),
    c.seau ? derniere('AWS/S3', 'BucketSizeBytes', { BucketName: c.seau, StorageType: 'StandardStorage' }, 'Average', 4) : Promise.resolve(null),
    analyse('CompletedScanCount'), analyse('CompletedScanBytes'), analyse('InfectedScanCount'), analyse('FailedScanCount'),
    Promise.all(c.fonctions.map(async (f) => { const [appels, erreurs, duree] = await Promise.all((['Invocations', 'Errors', 'Duration'] as const).map((n) => serie('AWS/Lambda', n, { FunctionName: f.nom }))); return { cle: f.cle, go: f.go, appels: appels!, erreurs: erreurs!, duree: duree! }; })),
    Promise.all(c.fonctions.map((f) => jours('AWS/Logs', 'IncomingBytes', { LogGroupName: `/aws/lambda/${f.nom}` }))),
  ]);
  const vraies = p95.filter((x): x is number => x !== null);
  return {
    demandes, pannes, refus, limite: c.limite ?? null, sortie, p95: vraies.length ? Math.max(...vraies) : null, fonctions,
    base: { lectures, ecritures, freins: { mois: [], cinq: ajouter([freinsL, freinsE], (x) => x.t) } },
    courriels: { envoyes, rebonds, plaintes }, fichiers: { octets, analyses, analyse: octetsAnalyses, bloques, rates }, journaux: ajouter(journaux, (x) => x.jour),
  };
}
