// Une alerte sur un téléphone : Web Push, sans dépendance. Le message est chiffré pour CET appareil (RFC 8291, aes128gcm) :
// Apple, Google ou Mozilla le transportent sans pouvoir le lire. La signature (VAPID, RFC 8292) prouve que c'est bien nous.
import { createCipheriv, createECDH, createHash, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';

export type Abonnement = { endpoint: string; p256dh: string; auth: string };
export type Alerte = { titre: string; texte: string; url: string; /** Deux alertes de même marque se remplacent à l'écran. */ marque: string };
export type Poussee = (a: Abonnement, x: Alerte, o: { urgent: boolean; maintenant: Date }) => Promise<'ok' | 'parti' | 'echec'>;
const b64 = (b: Buffer | Uint8Array | string) => Buffer.from(b as never).toString('base64url');

/** Seuls les vrais services d'alerte : une adresse fournie par un navigateur ne doit jamais nous faire appeler autre chose. */
const SERVICES = [/^web\.push\.apple\.com$/, /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^[a-z0-9-]+\.notify\.windows\.com$/];
export function lireAbonnement(v: unknown): Abonnement | undefined {
  const o = (v && typeof v === 'object' ? v : {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }, { p256dh, auth } = o.keys ?? {};
  if (typeof o.endpoint !== 'string' || o.endpoint.length > 1200 || typeof p256dh !== 'string' || typeof auth !== 'string') return undefined;
  let u: URL; try { u = new URL(o.endpoint); } catch { return undefined; }
  if (u.protocol !== 'https:' || u.port || u.username || !SERVICES.some((s) => s.test(u.hostname))) return undefined;
  const cle = Buffer.from(p256dh, 'base64url');
  if (cle.length !== 65 || cle[0] !== 4 || Buffer.from(auth, 'base64url').length !== 16) return undefined;
  try { const e = createECDH('prime256v1'); e.generateKeys(); e.computeSecret(cle); } catch { return undefined; } // un point qui n'est pas sur la courbe
  return { endpoint: u.href, p256dh, auth };
}
export const marqueDe = (a: Pick<Abonnement, 'endpoint'>) => createHash('sha256').update(a.endpoint).digest('hex').slice(0, 32);

export type Vapid = { publique: string; signer: (audience: string, maintenant: Date) => string };
/** La clé se déduit du secret de la plateforme, avec sa propre étiquette : aucun secret de plus à ranger, et elle ne révèle rien de l'autre. */
export function vapidDe(secret: string, contact: string): Vapid {
  for (let i = 0; ; i++) {
    const d = Buffer.from(hkdfSync('sha256', secret, 'horsfiltre-alertes', `vapid-p256-${i}`, 32)), e = createECDH('prime256v1');
    try { e.setPrivateKey(d); } catch { continue; } // hors de la courbe : une chance sur quatre milliards
    const pub = e.getPublicKey(), cle = createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: b64(d), x: b64(pub.subarray(1, 33)), y: b64(pub.subarray(33)) }, format: 'jwk' });
    return {
      publique: b64(pub),
      signer(audience, maintenant) {
        const corps = `${b64(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64(JSON.stringify({ aud: audience, exp: Math.floor(maintenant.getTime() / 1000) + 12 * 3600, sub: contact }))}`;
        return `vapid t=${corps}.${b64(sign('sha256', Buffer.from(corps), { key: cle, dsaEncoding: 'ieee-p1363' }))}, k=${b64(pub)}`;
      },
    };
  }
}

/** `essai` fixe la clé éphémère et le sel : seulement pour comparer avec l'exemple de la norme. */
export function chiffrer(a: Abonnement, clair: Buffer, essai?: { privee: Buffer; sel: Buffer }): Buffer {
  const lui = Buffer.from(a.p256dh, 'base64url'), e = createECDH('prime256v1'); if (essai) e.setPrivateKey(essai.privee); else e.generateKeys();
  const nous = e.getPublicKey(), sel = essai?.sel ?? randomBytes(16), h = (s: Buffer, ikm: Buffer, info: Buffer, n: number) => Buffer.from(hkdfSync('sha256', ikm, s, info, n));
  const ikm = h(Buffer.from(a.auth, 'base64url'), e.computeSecret(lui), Buffer.concat([Buffer.from('WebPush: info\0'), lui, nous]), 32);
  const c = createCipheriv('aes-128-gcm', h(sel, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), h(sel, ikm, Buffer.from('Content-Encoding: nonce\0'), 12));
  const entete = Buffer.alloc(21); sel.copy(entete); entete.writeUInt32BE(4096, 16); entete[20] = nous.length;
  return Buffer.concat([entete, nous, c.update(Buffer.concat([clair, Buffer.from([2])])), c.final(), c.getAuthTag()]);
}

/** `noter` reçoit le statut d'un refus, jamais l'adresse de l'appareil. */
export const creerPoussee = (vapid: Vapid, appeler: typeof fetch = fetch, noter: (e: Record<string, unknown>) => void = () => {}): Poussee => async (a, x, { urgent, maintenant }) => {
  try {
    const r = await appeler(a.endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000), body: new Uint8Array(chiffrer(a, Buffer.from(JSON.stringify(x)))),
      headers: { ttl: urgent ? '7200' : '86400', urgency: urgent ? 'high' : 'normal', topic: createHash('sha256').update(x.marque).digest('base64url').slice(0, 32), 'content-type': 'application/octet-stream', 'content-encoding': 'aes128gcm', authorization: vapid.signer(new URL(a.endpoint).origin, maintenant) },
    });
    if (r.status >= 300) noter({ niveau: 'info', evenement: 'alerte_refusee', service: new URL(a.endpoint).hostname, statut: r.status });
    return r.status < 300 ? 'ok' : r.status === 404 || r.status === 410 ? 'parti' : 'echec';
  } catch { return 'echec'; }
};
