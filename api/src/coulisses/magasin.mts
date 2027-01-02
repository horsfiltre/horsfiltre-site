// Le rangement des Coulisses : des tiroirs, une clé, une valeur, un numéro de version.
//
// Chaque candidat a UN tiroir (`CAND#<id>`), et chaque module y a son rayon (`<module>#…`). Un module ne reçoit que son rayon
// (voir `rayon`) : il ne peut ni lire ni abîmer celui d'un autre. Effacer un candidat vide le tiroir entier, y compris ce
// qu'un module ajouté plus tard y aura rangé.
import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, GetCommand, PutCommand, QueryCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export type Fiche<T = unknown> = { cle: string; valeur: T; version: number };
export class ErreurVersion extends Error { constructor() { super('version_depassee'); this.name = 'ErreurVersion'; } }

export interface Magasin {
  lire<T>(tiroir: string, cle: string): Promise<Fiche<T> | undefined>;
  lister<T>(tiroir: string, prefixe?: string): Promise<Fiche<T>[]>;
  /** `version` : celle qu'on a lue (0 pour une création). Si quelqu'un a écrit entre-temps, rien ne change et `ErreurVersion` est levée. */
  /** `echeance` : la fiche est à rouvrir à cet instant (voir `echus`). Comme `expireLe`, elle se redonne à chaque écriture. */
  ecrire<T>(tiroir: string, cle: string, valeur: T, version: number, expireLe?: number, echeance?: string): Promise<Fiche<T>>;
  supprimer(tiroir: string, cle: string): Promise<void>;
  /** Les clés seulement, jamais ce qu'elles contiennent : un tiroir plein de PDF se compte sans se charger en mémoire. */
  cles(tiroir: string, prefixe?: string, max?: number): Promise<string[]>;
  /** Les dernières fiches, la plus récente d'abord, sans lire les autres. `avant` est exclu, `depuis` est inclus ; tous deux suivent le préfixe. */
  derniers<T>(tiroir: string, prefixe: string, plage: Plage): Promise<Fiche<T>[]>;
  /** Tout ce qui est à rouvrir, tous tiroirs confondus. L'index a parfois un instant de retard : la fiche elle-même fait foi. */
  echus(jusqua: string): Promise<{ tiroir: string; cle: string }[]>;
}
export type Plage = { max: number; avant?: string; depuis?: string };
/** Après toute clé d'un préfixe : nos clés n'emploient que des signes simples. */
const FIN = '\uffff', ECHEANCES = 'RESUMES';

export class MagasinMemoire implements Magasin {
  readonly tiroirs = new Map<string, Map<string, Fiche & { expireLe?: number; echeance?: string }>>();
  async lire<T>(t: string, cle: string) { return structuredClone(this.tiroirs.get(t)?.get(cle)) as Fiche<T> | undefined; }
  async lister<T>(t: string, prefixe = '') {
    return [...(this.tiroirs.get(t)?.values() ?? [])].filter((f) => f.cle.startsWith(prefixe)).sort((a, b) => (a.cle < b.cle ? -1 : 1)).map((f) => structuredClone(f)) as Fiche<T>[];
  }
  async ecrire<T>(t: string, cle: string, valeur: T, version: number, expireLe?: number, echeance?: string) {
    const tiroir = this.tiroirs.get(t) ?? new Map();
    if ((tiroir.get(cle)?.version ?? 0) !== version) throw new ErreurVersion();
    const fiche = { cle, valeur: structuredClone(valeur), version: version + 1, ...(expireLe ? { expireLe } : {}), ...(echeance ? { echeance } : {}) };
    tiroir.set(cle, fiche); this.tiroirs.set(t, tiroir);
    return structuredClone(fiche) as Fiche<T>;
  }
  async supprimer(t: string, cle: string) { this.tiroirs.get(t)?.delete(cle); }
  async cles(t: string, prefixe = '', max = Infinity) { return [...(this.tiroirs.get(t)?.keys() ?? [])].filter((c) => c.startsWith(prefixe)).sort().slice(0, max); }
  async derniers<T>(t: string, prefixe: string, { max, avant, depuis = '' }: Plage) {
    return [...(this.tiroirs.get(t)?.values() ?? [])].filter((f) => f.cle.startsWith(prefixe) && f.cle >= prefixe + depuis && (avant === undefined || f.cle < prefixe + avant)).sort((a, b) => (a.cle < b.cle ? 1 : -1)).slice(0, max).map((f) => structuredClone(f)) as Fiche<T>[];
  }
  async echus(jusqua: string) { return [...this.tiroirs].flatMap(([tiroir, l]) => [...l.values()].filter((f) => f.echeance && f.echeance <= jusqua).map((f) => ({ tiroir, cle: f.cle, quand: f.echeance! }))).sort((a, b) => a.quand.localeCompare(b.quand)).map(({ tiroir, cle }) => ({ tiroir, cle })); }
}

export class MagasinDynamoDB implements Magasin {
  private readonly client: Pick<DynamoDBDocumentClient, 'send'>;
  private readonly table: string;
  constructor(client: Pick<DynamoDBDocumentClient, 'send'>, table: string) { this.client = client; this.table = table; }
  private static fiche<T>(e: Record<string, unknown>): Fiche<T> { return { cle: e.SK as string, valeur: e.valeur as T, version: e.version as number }; }
  async lire<T>(t: string, cle: string) {
    const r = await this.client.send(new GetCommand({ TableName: this.table, Key: { PK: t, SK: cle }, ConsistentRead: true }));
    return r.Item ? MagasinDynamoDB.fiche<T>(r.Item) : undefined;
  }
  async lister<T>(t: string, prefixe = '') {
    const tout: Fiche<T>[] = [];
    let suite: Record<string, unknown> | undefined;
    do {
      const r = await this.client.send(new QueryCommand({
        TableName: this.table, ConsistentRead: true, ExclusiveStartKey: suite,
        KeyConditionExpression: prefixe ? 'PK = :t AND begins_with(SK, :p)' : 'PK = :t', ExpressionAttributeValues: { ':t': t, ...(prefixe ? { ':p': prefixe } : {}) },
      }));
      tout.push(...(r.Items ?? []).map((e) => MagasinDynamoDB.fiche<T>(e)));
      suite = r.LastEvaluatedKey;
    } while (suite);
    return tout;
  }
  async ecrire<T>(t: string, cle: string, valeur: T, version: number, expireLe?: number, echeance?: string) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.table, Item: { PK: t, SK: cle, entite: 'coulisses', valeur, version: version + 1, ...(expireLe ? { expireLe } : {}), ...(echeance ? { GSI2PK: ECHEANCES, GSI2SK: echeance } : {}) },
        ...(version ? { ConditionExpression: 'version = :v', ExpressionAttributeValues: { ':v': version } } : { ConditionExpression: 'attribute_not_exists(PK)' }),
      }));
    } catch (e) {
      if (e instanceof ConditionalCheckFailedException || (e as Error)?.name === 'ConditionalCheckFailedException') throw new ErreurVersion();
      throw e;
    }
    return { cle, valeur, version: version + 1 };
  }
  async supprimer(t: string, cle: string) { await this.client.send(new DeleteCommand({ TableName: this.table, Key: { PK: t, SK: cle } })); }
  async cles(t: string, prefixe = '', max = Infinity) {
    const tout: string[] = [];
    let suite: Record<string, unknown> | undefined;
    do {
      const r = await this.client.send(new QueryCommand({
        TableName: this.table, ConsistentRead: true, ExclusiveStartKey: suite, ProjectionExpression: 'SK', ...(Number.isFinite(max) ? { Limit: max - tout.length } : {}),
        KeyConditionExpression: prefixe ? 'PK = :t AND begins_with(SK, :p)' : 'PK = :t', ExpressionAttributeValues: { ':t': t, ...(prefixe ? { ':p': prefixe } : {}) },
      }));
      tout.push(...(r.Items ?? []).map((e) => e.SK as string));
      suite = r.LastEvaluatedKey;
    } while (suite && tout.length < max);
    return tout;
  }
  async derniers<T>(t: string, prefixe: string, { max, avant, depuis = '' }: Plage) {
    const tout: Fiche<T>[] = [], fin = avant === undefined ? prefixe + FIN : prefixe + avant;
    let suite: Record<string, unknown> | undefined;
    do {
      // « entre » compte les deux bouts : une ligne de plus, pour pouvoir écarter celle d'`avant`.
      const r = await this.client.send(new QueryCommand({
        TableName: this.table, ConsistentRead: true, ExclusiveStartKey: suite, ScanIndexForward: false, Limit: max - tout.length + (avant === undefined ? 0 : 1),
        KeyConditionExpression: 'PK = :t AND SK BETWEEN :a AND :b', ExpressionAttributeValues: { ':t': t, ':a': prefixe + depuis, ':b': fin },
      }));
      tout.push(...(r.Items ?? []).filter((e) => e.SK !== fin).map((e) => MagasinDynamoDB.fiche<T>(e)));
      suite = r.LastEvaluatedKey;
    } while (suite && tout.length < max);
    return tout.slice(0, max);
  }
  async echus(jusqua: string) {
    const tout: { tiroir: string; cle: string }[] = [];
    let suite: Record<string, unknown> | undefined;
    do {
      const r = await this.client.send(new QueryCommand({ TableName: this.table, IndexName: 'GSI2', ExclusiveStartKey: suite, ProjectionExpression: 'PK, SK', KeyConditionExpression: 'GSI2PK = :p AND GSI2SK <= :q', ExpressionAttributeValues: { ':p': ECHEANCES, ':q': jusqua } }));
      tout.push(...(r.Items ?? []).map((e) => ({ tiroir: e.PK as string, cle: e.SK as string })));
      suite = r.LastEvaluatedKey;
    } while (suite);
    return tout;
  }
}
/** Une lecture, une fois : deux calculs qui se suivent partagent ce qu'ils lisent. Jamais pour écrire. */
export function lectureUnique(m: Magasin): Magasin {
  const vues = new Map<string, Promise<unknown>>(), une = <T,>(nom: string, faire: () => Promise<T>, ...a: unknown[]) => { const k = JSON.stringify([nom, ...a]); let p = vues.get(k) as Promise<T> | undefined; if (!p) { p = faire(); vues.set(k, p); } return p; }, non = () => { throw new Error('lecture_seule'); };
  return { lire: <T,>(t: string, c: string) => une('lire', () => m.lire<T>(t, c), t, c), lister: <T,>(t: string, p = '') => une('lister', () => m.lister<T>(t, p), t, p), derniers: <T,>(t: string, p: string, x: Plage) => une('derniers', () => m.derniers<T>(t, p, x), t, p, x), cles: (t, p, x) => m.cles(t, p, x), echus: (q) => m.echus(q), ecrire: non, supprimer: non };
}
/** Beaucoup de petites lectures, sans toutes les lancer d'un coup. */
export async function parLots<T, R>(l: readonly T[], n: number, faire: (x: T) => Promise<R>): Promise<R[]> { const r: R[] = []; for (let i = 0; i < l.length; i += n) r.push(...await Promise.all(l.slice(i, i + n).map(faire))); return r; }

/** Le rayon d'un module dans le tiroir d'un candidat. C'est tout ce qu'un module reçoit : le reste n'existe pas pour lui. */
export const rayon = (magasin: Magasin, candidatId: string, module: string) => dansTiroir(magasin, `CAND#${candidatId}`, module);
/** Ce qu'un module partage entre tous les candidats, écrit par l'équipe seulement. */
export const rayonCommun = (magasin: Magasin, module: string) => dansTiroir(magasin, 'COMMUN', module);
function dansTiroir(magasin: Magasin, t: string, module: string) {
  const p = `${module}#`, sans = <T,>(f: Fiche<T>): Fiche<T> => ({ ...f, cle: f.cle.slice(p.length) });
  return {
    lire: async <T,>(cle: string) => { const f = await magasin.lire<T>(t, p + cle); return f && sans(f); },
    lister: async <T,>(prefixe = '') => (await magasin.lister<T>(t, p + prefixe)).map(sans),
    /** La plus récente d'abord, et jamais plus que demandé. */
    derniers: async <T,>(prefixe: string, plage: Plage) => (await magasin.derniers<T>(t, p + prefixe, plage)).map(sans),
    /** `expireLe` : en secondes. Une écriture sans date garde la ligne pour de bon. */
    ecrire: async <T,>(cle: string, valeur: T, version: number, expireLe?: number) => sans(await magasin.ecrire<T>(t, p + cle, valeur, version, expireLe)),
    supprimer: (cle: string) => magasin.supprimer(t, p + cle),
  };
}
export type Rayon = ReturnType<typeof rayon>;
