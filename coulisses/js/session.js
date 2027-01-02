// À qui est cette page, et ce qui reste sur l'appareil quand la session se termine. Sans page : tout se teste.
import { memoire, toutOublier } from './gestes.js';

const porte = memoire('porte');
/** Le compte, sans prénom ni e-mail : l'instant de sa toute première entrée, que le serveur ne change jamais. Inconnu : rien n'est partagé. */
export const compteDe = (moi) => { const t = Date.parse(moi?.depuis ?? ''); return Number.isNaN(t) ? `page-${crypto.randomUUID()}` : t.toString(36); };

/** Écrit par la personne, et pas encore envoyé : gardé si la session finit toute seule. Le reste se relit, donc s'efface. */
const ECRITS = ['hf:m:messages:brouillon', 'hf:m:candidatures:ajout'];
const enlever = (garder) => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('hf:') && !garder(k)) localStorage.removeItem(k); } catch { /* rien à effacer */ } };
/** Fait de la place pour un message : la copie du dossier se relira avec le réseau. */
export const libererCopies = () => enlever((k) => !k.startsWith('hf:lu:'));

/** La porte est ouverte à `compte`. Ce qu'un autre avait laissé s'efface d'abord. */
export function ouvrirSession(compte) {
  if (![null, compte].includes(porte.lire('dernier'))) toutOublier();
  porte.ecrire('dernier', compte); porte.ecrire('compte', compte);
}
/** `voulue` : la personne se déconnecte, tout part. Sinon, ce qu'elle a écrit l'attend. */
export function fermerSession(voulue) {
  porte.oublier('compte');
  if (voulue) { toutOublier(); porte.oublier('dernier'); } else enlever((k) => k.startsWith('hf:porte:') || ECRITS.includes(k));
}
/** Un autre onglet a pu se déconnecter, ou ouvrir la porte à quelqu'un d'autre : le cookie est commun. Sans mémoire, on ne sait pas : vrai. */
export const sessionDe = (compte) => { const c = porte.lire('compte'); return c === compte || (c === null && porte.lire('dernier') === null && !memoireSure()); };
const memoireSure = () => { porte.ecrire('essai', 1); const oui = porte.lire('essai') === 1; porte.oublier('essai'); return oui; };

/** Déconnecté sans réseau : le serveur ne le sait pas encore. Tant qu'il ne le sait pas, la porte ne s'ouvre pas. */
let due = false;
export const sortieDue = () => due || porte.lire('sortie') === true;
export const noterSortie = (oui) => { due = oui; if (oui) porte.ecrire('sortie', true); else porte.oublier('sortie'); };
