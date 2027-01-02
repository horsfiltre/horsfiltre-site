// Le coffre : les vocaux, les photos et les documents des conversations.
//
// Le téléphone envoie le fichier droit dans le coffre, jamais à travers notre API. Il arrive dans une entrée (`depot/`), où
// personne ne peut le relire. On regarde alors ce qu'il est VRAIMENT (ses premiers octets, pas son nom), puis on le range sous
// une autre clé : ce qui a été vérifié ne peut plus être remplacé. Un document attend en plus l'analyse antivirus.
import { createHash, randomBytes } from 'node:crypto';
import { CopyObjectCommand, DeleteObjectCommand, DeleteObjectsCommand, GetObjectCommand, GetObjectTaggingCommand, ListObjectsV2Command, type S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type Nature = 'voix' | 'photo' | 'document' | 'sticker' | 'video';
export type Piece = { nature: Nature; fichier: string; type: string; octets: number; nom?: string; duree?: number; onde?: number[]; l?: number; h?: number; refuse?: true; /** Pour un sticker : ce qu'il montre. Deux fois la même image, le même numéro. */ sticker?: string };
/** Un sticker, un GIF ou un extrait de la banque publique. Rien n'est copié chez nous : l'image vient de chez eux, à l'adresse qu'ils donnent. */
export type DeLaBanque = { nature: 'banque'; genre: 'stickers' | 'gifs' | 'clips'; slug: string; url: string; vue?: string; titre?: string; l?: number; h?: number };
export type Depot = { depot: string; url: string; champs: Record<string, string> };
const Mo = 1024 * 1024;
/**
 * Pas de quota (décision du 2 janvier 2027) : on regarde d'abord ce que les gens utilisent vraiment. Ce plafond n'en est pas un :
 * il dit seulement à Amazon où arrêter un envoi fou. Un vocal de dix heures passe dessous.
 */
export const TAILLES: Record<Nature, number> = { voix: 200 * Mo, photo: 50 * Mo, document: 200 * Mo, sticker: 5 * Mo, video: 200 * Mo };
/** Le temps d'envoyer un gros fichier en 3G, et d'écouter un long vocal deux fois. */
const ENVOI_S = 60 * 60, LECTURE_S = 60 * 60;
export const FORMAT_DEPOT = /^[a-z0-9]{32}$/;
export const numero = (t: string) => createHash('sha256').update(t).digest('hex').slice(0, 32);

const debute = (o: Uint8Array, ...x: number[]) => x.every((v, i) => o[i] === v), mot = (o: Uint8Array, i: number, t: string) => [...t].every((c, k) => o[i + k] === c.charCodeAt(0));
const BUREAU: Record<string, string> = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
/** Le vrai type, lu dans les premiers octets. Inconnu ou pas à sa place : rien. */
export function reconnaitre(nature: Nature, o: Uint8Array, nom = ''): string | undefined {
  const image = debute(o, 0xff, 0xd8, 0xff) ? 'image/jpeg' : debute(o, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? 'image/png' : mot(o, 0, 'RIFF') && mot(o, 8, 'WEBP') ? 'image/webp' : undefined;
  if (nature === 'photo') return image;
  if (nature === 'sticker') return image === 'image/jpeg' ? undefined : image; // un JPEG n'a pas de transparence
  if (nature === 'voix') return mot(o, 4, 'ftyp') ? 'audio/mp4' : debute(o, 0x1a, 0x45, 0xdf, 0xa3) ? 'audio/webm' : mot(o, 0, 'OggS') ? 'audio/ogg' : undefined;
  if (nature === 'video') return mot(o, 4, 'ftyp') ? (mot(o, 8, 'qt') ? 'video/quicktime' : 'video/mp4') : debute(o, 0x1a, 0x45, 0xdf, 0xa3) ? 'video/webm' : undefined;
  if (mot(o, 0, '%PDF-')) return 'application/pdf';
  if (debute(o, 0x50, 0x4b, 0x03, 0x04)) return BUREAU[nom.toLowerCase().split('.').at(-1) ?? ''];
  return image;
}

export interface Coffre {
  deposer(cle: string, max: number): Promise<{ url: string; champs: Record<string, string> }>;
  /** Le poids, les premiers octets, et l'empreinte du contenu. Absent : rien n'est arrivé. */
  regarder(cle: string): Promise<{ octets: number; debut: Uint8Array; empreinte: string } | undefined>;
  copier(de: string, vers: string, type: string): Promise<void>;
  adresse(cle: string, type: string, telecharger?: string): Promise<string>;
  analyse(cle: string): Promise<'attente' | 'sain' | 'refuse'>;
  supprimer(cle: string): Promise<void>;
  lister(prefixe: string, max?: number): Promise<string[]>;
  /** Plusieurs d'un coup, mille au plus. Si un seul résiste, l'erreur le dit : un fichier oublié n'est jamais compté comme effacé. */
  vider(cles: readonly string[]): Promise<void>;
}

export class CoffreS3 implements Coffre {
  private readonly s3: S3Client;
  private readonly seau: string;
  constructor(s3: S3Client, seau: string) { this.s3 = s3; this.seau = seau; }
  async deposer(cle: string, max: number) {
    // Le poids est vérifié par Amazon pendant l'envoi : au-delà, rien n'est gardé.
    const r = await createPresignedPost(this.s3, { Bucket: this.seau, Key: cle, Conditions: [['content-length-range', 1, max]], Expires: ENVOI_S });
    return { url: r.url, champs: r.fields };
  }
  async regarder(cle: string) {
    try {
      const r = await this.s3.send(new GetObjectCommand({ Bucket: this.seau, Key: cle, Range: 'bytes=0-15' }));
      return { octets: Number(r.ContentRange?.split('/')[1] ?? r.ContentLength ?? 0), debut: await r.Body!.transformToByteArray(), empreinte: numero(r.ETag ?? cle) };
    } catch (e) { if (['NoSuchKey', 'NotFound'].includes((e as Error)?.name)) return undefined; throw e; }
  }
  async copier(de: string, vers: string, type: string) {
    await this.s3.send(new CopyObjectCommand({ Bucket: this.seau, CopySource: `${this.seau}/${de}`, Key: vers, ContentType: type, MetadataDirective: 'REPLACE', CacheControl: 'private, max-age=3600' }));
  }
  adresse(cle: string, type: string, telecharger?: string) {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.seau, Key: cle, ResponseContentType: type, ...(telecharger ? { ResponseContentDisposition: `attachment; filename="document"; filename*=UTF-8''${encodeURIComponent(telecharger).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}` } : {}) }), { expiresIn: LECTURE_S });
  }
  async analyse(cle: string) {
    const r = await this.s3.send(new GetObjectTaggingCommand({ Bucket: this.seau, Key: cle })), v = r.TagSet?.find((t) => t.Key === 'GuardDutyMalwareScanStatus')?.Value;
    return !v ? 'attente' as const : v === 'NO_THREATS_FOUND' ? 'sain' as const : 'refuse' as const; // illisible ou protégé : on ne l'ouvre pas non plus
  }
  async supprimer(cle: string) { await this.s3.send(new DeleteObjectCommand({ Bucket: this.seau, Key: cle })); }
  async lister(prefixe: string, max = Infinity) {
    const tout: string[] = [];
    let suite: string | undefined;
    do {
      const r = await this.s3.send(new ListObjectsV2Command({ Bucket: this.seau, Prefix: prefixe, MaxKeys: Math.min(1000, max - tout.length), ...(suite ? { ContinuationToken: suite } : {}) }));
      tout.push(...(r.Contents ?? []).map((o) => o.Key!));
      suite = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (suite && tout.length < max);
    return tout;
  }
  async vider(cles: readonly string[]) {
    if (!cles.length) return;
    const r = await this.s3.send(new DeleteObjectsCommand({ Bucket: this.seau, Delete: { Quiet: true, Objects: cles.map((Key) => ({ Key })) } }));
    if (r.Errors?.length) throw Object.assign(new Error('coffre_effacement_partiel'), { name: r.Errors[0]!.Code ?? 'CoffreEffacementPartiel' });
  }
}

export class CoffreMemoire implements Coffre {
  readonly objets = new Map<string, { octets: Uint8Array; type: string; analyse: 'attente' | 'sain' | 'refuse' }>();
  private readonly base: string;
  constructor(base = 'https://coffre.exemple') { this.base = base; }
  async deposer(cle: string) { return { url: this.base, champs: { key: cle } }; }
  async regarder(cle: string) { const o = this.objets.get(cle); return o && { octets: o.octets.length, debut: o.octets.slice(0, 16), empreinte: numero(Buffer.from(o.octets).toString('latin1')) }; }
  async copier(de: string, vers: string, type: string) { this.objets.set(vers, { ...this.objets.get(de)!, type }); }
  async adresse(cle: string, _type: string, telecharger?: string) { return `${this.base}/${cle}${telecharger ? '?telecharger' : ''}`; }
  async analyse(cle: string) { return this.objets.get(cle)?.analyse ?? 'attente'; }
  async supprimer(cle: string) { this.objets.delete(cle); }
  async lister(prefixe: string, max = Infinity) { return [...this.objets.keys()].filter((k) => k.startsWith(prefixe)).sort().slice(0, max); }
  async vider(cles: readonly string[]) { for (const k of cles) this.objets.delete(k); }
}

/** Tous les endroits du coffre qui n'appartiennent qu'à un candidat. Une nature de plus dans `TAILLES` s'y ajoute toute seule. */
export const rangementsDe = (candidatId: string) => [...Object.keys(TAILLES), 'depot', 'collection'].map((d) => `${d}/${candidatId}/`);

/**
 * Le coffre d'un seul candidat : aucune clé venue du navigateur ne peut en sortir.
 * `collection` : à qui sont les stickers gardés. Le candidat a les siens, l'accompagnant les siens, les mêmes chez tous ses candidats.
 */
export const coffreDe = (coffre: Coffre, candidatId: string, collection = candidatId) => {
  const garde = (id: string) => `collection/${collection}/${id}`;
  const entree = (d: string) => `depot/${candidatId}/${d}`, place = (p: Pick<Piece, 'nature' | 'fichier'>) => `${p.nature}/${candidatId}/${p.fichier}`;
  return {
    async deposer(nature: Nature): Promise<Depot> { const depot = [...randomBytes(32)].map((x) => 'abcdefghijklmnopqrstuvwxyz234567'[x & 31]).join(''); return { depot, ...await coffre.deposer(entree(depot), TAILLES[nature]) }; },
    /** Vérifie et range. Recommencer après une coupure rend la même chose. */
    async ranger(depot: string, nature: Nature, nom?: string): Promise<{ type: string; octets: number; sticker?: string } | 'absent' | 'inconnu'> {
      const vers = place({ nature, fichier: depot }), arrive = await coffre.regarder(entree(depot)), deja = arrive ? undefined : await coffre.regarder(vers), vu = arrive ?? deja;
      if (!vu) return 'absent';
      const type = vu.octets <= TAILLES[nature] ? reconnaitre(nature, vu.debut, nom) : undefined;
      if (!type) { await coffre.supprimer(arrive ? entree(depot) : vers); return 'inconnu'; }
      if (arrive) { await coffre.copier(entree(depot), vers, type); await coffre.supprimer(entree(depot)); }
      return { type, octets: vu.octets, ...(nature === 'sticker' ? { sticker: vu.empreinte } : {}) };
    },
    // Un sticker gardé est une copie à soi : supprimer le message, ou la collection de l'autre, n'y change rien.
    async garder(p: Piece) { if (!await coffre.regarder(place(p))) return false; await coffre.copier(place(p), garde(p.sticker!), p.type); return true; },
    async reprendre(s: { id: string; type: string }, fichier: string) { if (!await coffre.regarder(garde(s.id))) return false; await coffre.copier(garde(s.id), place({ nature: 'sticker', fichier }), s.type); return true; },
    adresseGarde: (s: { id: string; type: string }) => coffre.adresse(garde(s.id), s.type),
    oublier: (id: string) => coffre.supprimer(garde(id)),
    adresse: (p: Piece) => coffre.adresse(place(p), p.type, p.nature === 'document' && p.type !== 'application/pdf' ? p.nom ?? 'document' : undefined),
    analyse: (p: Piece) => (p.nature === 'document' ? coffre.analyse(place(p)) : Promise.resolve('sain' as const)),
    supprimer: (p: Piece) => coffre.supprimer(place(p)),
  };
};
export type CoffreCandidat = ReturnType<typeof coffreDe>;
