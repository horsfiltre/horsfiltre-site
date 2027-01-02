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
  ecrire<T>(tiroir: string, cle: string, valeur: T, version: number, expireLe?: number): Promise<Fiche<T>>;
  supprimer(tiroir: string, cle: string): Promise<void>;
  /** Les clés seulement, jamais ce qu'elles contiennent : un tiroir plein de PDF se compte sans se charger en mémoire. */
  cles(tiroir: string, prefixe?: string, max?: number): Promise<string[]>;
}

export class MagasinMemoire implements Magasin {
  readonly tiroirs = new Map<string, Map<string, Fiche & { expireLe?: number }>>();
  async lire<T>(t: string, cle: string) { return structuredClone(this.tiroirs.get(t)?.get(cle)) as Fiche<T> | undefined; }
  async lister<T>(t: string, prefixe = '') {
    return [...(this.tiroirs.get(t)?.values() ?? [])].filter((f) => f.cle.startsWith(prefixe)).sort((a, b) => (a.cle < b.cle ? -1 : 1)).map((f) => structuredClone(f)) as Fiche<T>[];
  }
  async ecrire<T>(t: string, cle: string, valeur: T, version: number, expireLe?: number) {
    const tiroir = this.tiroirs.get(t) ?? new Map();
    if ((tiroir.get(cle)?.version ?? 0) !== version) throw new ErreurVersion();
    const fiche = { cle, valeur: structuredClone(valeur), version: version + 1, ...(expireLe ? { expireLe } : {}) };
    tiroir.set(cle, fiche); this.tiroirs.set(t, tiroir);
    return structuredClone(fiche) as Fiche<T>;
  }
  async supprimer(t: string, cle: string) { this.tiroirs.get(t)?.delete(cle); }
  async cles(t: string, prefixe = '', max = Infinity) { return [...(this.tiroirs.get(t)?.keys() ?? [])].filter((c) => c.startsWith(prefixe)).sort().slice(0, max); }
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
  async ecrire<T>(t: string, cle: string, valeur: T, version: number, expireLe?: number) {
    try {
      await this.client.send(new PutCommand({
        TableName: this.table, Item: { PK: t, SK: cle, entite: 'coulisses', valeur, version: version + 1, ...(expireLe ? { expireLe } : {}) },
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
}

/** Le rayon d'un module dans le tiroir d'un candidat. C'est tout ce qu'un module reçoit : le reste n'existe pas pour lui. */
export const rayon = (magasin: Magasin, candidatId: string, module: string) => dansTiroir(magasin, `CAND#${candidatId}`, module);
/** Ce qu'un module partage entre tous les candidats, écrit par l'équipe seulement. */
export const rayonCommun = (magasin: Magasin, module: string) => dansTiroir(magasin, 'COMMUN', module);
function dansTiroir(magasin: Magasin, t: string, module: string) {
  const p = `${module}#`, sans = <T,>(f: Fiche<T>): Fiche<T> => ({ ...f, cle: f.cle.slice(p.length) });
  return {
    lire: async <T,>(cle: string) => { const f = await magasin.lire<T>(t, p + cle); return f && sans(f); },
    lister: async <T,>(prefixe = '') => (await magasin.lister<T>(t, p + prefixe)).map(sans),
    /** `expireLe` : en secondes. Une écriture sans date garde la ligne pour de bon. */
    ecrire: async <T,>(cle: string, valeur: T, version: number, expireLe?: number) => sans(await magasin.ecrire<T>(t, p + cle, valeur, version, expireLe)),
    supprimer: (cle: string) => magasin.supprimer(t, p + cle),
  };
}
export type Rayon = ReturnType<typeof rayon>;
