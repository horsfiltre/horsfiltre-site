// D'où vient vraiment une requête, et comment la compter sans garder l'adresse (ADR-0013).
import { createHmac } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { MAX_RESERVATIONS_PAR_APPAREIL_ET_PAR_SEMAINE, MAX_RESERVATIONS_PAR_RESEAU_ET_PAR_JOUR } from '../../shared/src/index.mts';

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

/** Le lundi de la semaine d'un jour (AAAA-MM-JJ). */
export function lundi(jour: string): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const empreinte = (secret: string, ...morceaux: string[]): string => createHmac('sha256', secret).update(JSON.stringify(morceaux)).digest('hex');

export type Quota = { cle: string; jour: string; maximum: number };

/**
 * Les deux compteurs d'une demande : l'appareil (la connexion et le navigateur ensemble), puis la connexion seule.
 * Ce sont des empreintes qui changent avec la période et dépendent du secret : ni l'adresse, ni le navigateur ne sont écrits.
 */
export function quotasDe(secret: string, ip: string | undefined, navigateur: string | undefined, jour: string): Quota[] {
  if (!ip) return [];
  const semaine = lundi(jour), r = reseau(ip);
  return [
    { cle: `appareil:${empreinte(secret, 'appareil', semaine, r, navigateur ?? '')}`, jour: semaine, maximum: MAX_RESERVATIONS_PAR_APPAREIL_ET_PAR_SEMAINE },
    { cle: `reseau:${empreinte(secret, 'reseau', jour, r)}`, jour, maximum: MAX_RESERVATIONS_PAR_RESEAU_ET_PAR_JOUR },
  ];
}
