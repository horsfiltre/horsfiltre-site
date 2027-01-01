// Les mots de « À traiter », sans toucher à la page : tout ce qui se lit est décidé ici, et testé.
import { ajouterJours, aujourdhuiParis, dateParis, heureTexte } from './paris.js';

const COURTS = ['DIM.', 'LUNDI', 'MARDI', 'MERCR.', 'JEUDI', 'VEND.', 'SAMEDI'];
const MOIS = ['JANV.', 'FÉVR.', 'MARS', 'AVRIL', 'MAI', 'JUIN', 'JUIL.', 'AOÛT', 'SEPT.', 'OCT.', 'NOV.', 'DÉC.'];
const NOMBRES = ['Rien', 'Une chose', 'Deux choses', 'Trois choses', 'Quatre choses', 'Cinq choses', 'Six choses', 'Sept choses', 'Huit choses', 'Neuf choses', 'Dix choses'];
export const RECHERCHES = { alternance: 'Une alternance', stage: 'Un stage', cdi: 'Un CDI', cdd: 'Un CDD', freelance: 'Des missions', orientation: 'Son orientation' };
export const ISSUES = { accompagne: 'On accompagne', sans_suite: 'Sans suite', absent: 'Absence' };

export const titreTableau = (n) => `${NOMBRES[n] ?? `${n} choses`} à traiter.`;

/** Le jour d'un échange, en un mot de tableau : AUJ., DEMAIN, HIER, un jour de la semaine, puis une date. */
export function motJour(iso, maintenant = new Date()) {
  const jour = dateParis(new Date(iso)), auj = aujourdhuiParis(maintenant);
  if (jour === auj) return 'AUJ.';
  if (jour === ajouterJours(auj, 1)) return 'DEMAIN';
  if (jour === ajouterJours(auj, -1)) return 'HIER';
  const [, m, j] = jour.split('-').map(Number);
  if (jour > auj ? jour <= ajouterJours(auj, 6) : jour >= ajouterJours(auj, -6)) return COURTS[new Date(`${jour}T12:00:00Z`).getUTCDay()];
  return `${j} ${MOIS[m - 1]}`;
}

export const dateCourte = (iso) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' }).format(new Date(iso)).replace(/^1 /, '1er ');

/** La phrase d'une ligne du tableau. */
export function phrase(chose, prochainLibre, maintenant = new Date()) {
  const r = chose.reservation, qui = chose.accompagnant?.prenom ?? 'La personne qui accompagne';
  switch (chose.type) {
    case 'conflit': return `${qui} n’est plus disponible à ${heureTexte(r.debut)}.`;
    case 'injoignable': return 'Nos e-mails ne lui arrivent pas.';
    case 'echange': return Date.parse(r.debut) <= maintenant.getTime() ? 'L’échange est en cours.' : `Échange à ${heureTexte(r.debut)}, ${r.canal === 'whatsapp' ? 'sur WhatsApp' : 'en visio'}.`;
    case 'decision': return 'Échange terminé. À vous de décider.';
    case 'acces': return 'C’est oui. Ouvrez-lui Les Coulisses.';
    case 'agenda': return prochainLibre ? `Aucune place avant le ${dateCourte(prochainLibre)}.` : 'Aucune place ouverte.';
    default: return `Nouvelle réservation, ${heureTexte(r.debut)}.`;
  }
}

/** Une conversation WhatsApp, seulement si le numéro est bien un numéro. « 06… » est un numéro français. */
export function lienWhatsapp(numero) {
  const n = String(numero ?? '').replace(/[\s.\-()]/g, '').replace(/^\+/, '').replace(/^00/, '').replace(/^0(?=\d{9}$)/, '33');
  return /^[1-9]\d{7,14}$/.test(n) ? `https://wa.me/${n}` : null;
}
