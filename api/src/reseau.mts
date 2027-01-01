// D'où vient vraiment une requête, et comment la compter sans garder l'adresse (ADR-0013).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import {
  DUREE_MARQUE_JOURS, MAX_A_VENIR_PAR_APPAREIL, MAX_A_VENIR_PAR_CONNEXION, MAX_A_VENIR_PAR_NUMERO, MAX_RESERVATIONS_ACTIVES_PAR_EMAIL, empreinteEmail, type Limite,
} from '../../shared/src/index.mts';

// Les adresses de Cloudflare (https://www.cloudflare.com/ips/, relevées le 31 décembre 2026). Elles changent très rarement.
const CLOUDFLARE = new BlockList();
for (const plage of ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22',
  '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22']) { const [a, n] = plage.split('/'); CLOUDFLARE.addSubnet(a!, Number(n), 'ipv4'); }
for (const plage of ['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32']) { const [a, n] = plage.split('/'); CLOUDFLARE.addSubnet(a!, Number(n), 'ipv6'); }

const estCloudflare = (ip: string): boolean => isIP(ip) !== 0 && CLOUDFLARE.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');

/**
 * L'adresse du visiteur. L'en-tête de Cloudflare n'est cru que si la connexion vient de Cloudflare : en s'adressant
 * directement à AWS, n'importe qui pourrait sinon écrire une adresse différente à chaque demande.
 */
export function adresseVisiteur(connexion: string | undefined, enteteCloudflare: string | undefined): string | undefined {
  if (!connexion) return undefined;
  return estCloudflare(connexion) && enteteCloudflare && isIP(enteteCloudflare) ? enteteCloudflare : connexion;
}

/** En IPv6, un foyer a des milliards d'adresses : on compte son réseau (/64). */
export function reseau(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [gauche = '', droite] = ip.toLowerCase().split('%')[0]!.split('::');
  const g = gauche ? gauche.split(':') : [], d = droite ? droite.split(':') : [];
  const blocs = droite === undefined ? g : [...g, ...Array(Math.max(0, 8 - g.length - d.length)).fill('0'), ...d];
  return `${blocs.slice(0, 4).map((b) => parseInt(b || '0', 16).toString(16)).join(':')}::/64`;
}

const empreinte = (secret: string, ...morceaux: string[]): string => createHmac('sha256', secret).update(JSON.stringify(morceaux)).digest('hex');

/** « 06 12… », « 0033 6 12… » et « +33 6 12… » sont le même numéro. */
export function numeroReel(numero: string): string {
  const n = numero.replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
  return n.replace(/^330(?=\d{9}$)/, '33').replace(/^0(?=\d{9}$)/, '33');
}

/**
 * Ce qu'une demande occupe tant que l'échange est à venir. Des empreintes qui dépendent du secret : ni l'adresse de
 * connexion, ni le numéro, ni l'adresse e-mail ne sont écrits.
 */
export function limitesDe(secret: string, d: { email: string; whatsapp: string | null; marque: Marque; ip: string | undefined }): Limite[] {
  return [
    { nom: 'email', cle: `email:${empreinte(secret, 'email', empreinteEmail(d.email))}`, maximum: MAX_RESERVATIONS_ACTIVES_PAR_EMAIL },
    { nom: 'appareil', cle: `appareil:${d.marque.id}`, maximum: MAX_A_VENIR_PAR_APPAREIL },
    ...(d.whatsapp ? [{ nom: 'numero', cle: `numero:${empreinte(secret, 'numero', numeroReel(d.whatsapp))}`, maximum: MAX_A_VENIR_PAR_NUMERO }] : []),
    ...(d.ip ? [{ nom: 'connexion', cle: `connexion:${empreinte(secret, 'connexion', reseau(d.ip))}`, maximum: MAX_A_VENIR_PAR_CONNEXION }] : []),
  ];
}

export const cleEssais = (secret: string, ip: string, jour: string): string => `essais:${empreinte(secret, 'essais', jour, reseau(ip))}`;

// ------------------------------------------------------------------------------------------------ la marque de l'appareil

// Posée seulement APRÈS une réservation, elle reconnaît l'appareil même s'il passe du Wi-Fi à la 4G. Elle ne contient
// qu'un identifiant sans signification et sa date ; aucun script ne peut la lire, et elle ne sert à aucune mesure.
const NOM_MARQUE = '__Host-hf_resa';
export type Marque = { id: string; jour: string };

const signer = (secret: string, charge: string): string => empreinte(secret, 'marque', charge);
const ajouterJours = (jour: string, n: number): string => new Date(Date.parse(`${jour}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** L'identifiant dérive de la réservation : une réponse rejouée pose la même marque. */
export const nouvelleMarque = (secret: string, reservationId: string, jour: string): Marque => ({ id: empreinte(secret, 'marque-id', reservationId).slice(0, 32), jour });

export function cookieDeMarque(secret: string, m: Marque): string {
  const charge = `${m.id}.${m.jour}`;
  return `${NOM_MARQUE}=${charge}.${signer(secret, charge)}; Path=/; Max-Age=${DUREE_MARQUE_JOURS * 86_400}; Secure; HttpOnly; SameSite=Strict`;
}

/** Une marque absente, modifiée, recopiée à moitié ou périmée compte comme une absence. */
export function lireMarque(secret: string, cookies: readonly string[] | undefined, jour: string): Marque | undefined {
  for (const c of cookies ?? []) {
    const m = /^__Host-hf_resa=([0-9a-f]{32})\.(\d{4}-\d{2}-\d{2})\.([0-9a-f]{64})$/.exec(c.trim());
    if (!m) continue;
    if (!timingSafeEqual(Buffer.from(m[3]!), Buffer.from(signer(secret, `${m[1]}.${m[2]}`)))) continue;
    if (jour < ajouterJours(m[2]!, DUREE_MARQUE_JOURS)) return { id: m[1]!, jour: m[2]! };
  }
  return undefined;
}
