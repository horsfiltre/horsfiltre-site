// Où en est une candidature, sans page et sans réseau : tout se teste. Une étape ne s'affiche que si elle a vraiment eu lieu.
import { ETAPES, nuits } from './mots.js';

export const RELANCE_JOURS = 7;
const ORDRE = ['envoyee', 'relancee', 'entretien', 'proposition', 'signee'], TOUJOURS = ['envoyee', 'entretien', 'signee'];
export const finie = (c) => ['refusee', 'signee'].includes(c.etape);
/** Le jour où cette étape a été notée. `null` quand personne ne le sait : une candidature ajoutée déjà envoyée n'a pas de date d'envoi. */
export const noteeLe = (c) => (c.passages ? c.passages[c.etape] ?? null : c.bougeLe);
/** Depuis combien de nuits elle attend, au moins. */
export const attente = (c, maintenant = new Date()) => -nuits(noteeLe(c) ?? c.bougeLe, maintenant);
/** Un entretien, prévu ou passé, est une réponse : on ne relance plus. */
export const aRelancer = (c, entretien = false, maintenant = new Date()) => c.etape === 'envoyee' && !entretien && attente(c, maintenant) >= RELANCE_JOURS;
/**
 * Le fil, étape par étape : `oui` faite, `ici` en cours, `''` à venir. Une étape sautée n'y est pas ; « Relancée » et
 * « Proposition » n'apparaissent qu'une fois arrivées. Rien avant l'envoi, rien après un refus.
 */
export function fil(c, entretien = false) {
  const i = Math.max(ORDRE.indexOf(c.etape), entretien && ORDRE.includes(c.etape) ? ORDRE.indexOf('entretien') : -1);
  if (i < 0) return [];
  return ORDRE.flatMap((e, k) => {
    const faite = e === 'envoyee' || Boolean(c.passages?.[e]) || (e === 'entretien' && entretien);
    if (k > i ? !TOUJOURS.includes(e) : k < i && !faite) return [];
    return [{ nom: ETAPES[e], etat: k < i || (k === i && e === 'signee') ? 'oui' : k === i ? 'ici' : '' }];
  });
}
