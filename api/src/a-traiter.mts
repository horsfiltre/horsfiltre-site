// « À traiter » : ce que l'équipe doit faire maintenant, du plus urgent au moins urgent (ADR-0014).
// Rien n'est stocké : la liste est recalculée à chaque lecture, à partir des réservations et de l'agenda. Une chose disparaît
// quand elle est vraiment réglée, jamais parce qu'on l'a masquée.
import { HORIZON_JOURS, diagnostiquerConflits, fenetreReservation, type Accompagnant, type Reservation, type Stockage } from '../../shared/src/index.mts';

import { Candidats } from './coulisses/candidats.mts';
import type { Magasin } from './coulisses/magasin.mts';

export type TypeChose =
  /** L'accompagnant n'est plus disponible à cette heure. */
  | 'conflit'
  /** L'adresse e-mail ne reçoit plus : la personne n'aura ni son lien, ni ses rappels. */
  | 'injoignable'
  /** L'échange a lieu dans les 24 heures, ou est en cours. */
  | 'echange'
  /** L'échange est fini : l'équipe décide. */
  | 'decision'
  /** La personne est acceptée, mais n'a pas encore reçu son accès aux Coulisses. */
  | 'acces'
  /** Aucune place libre dans les sept prochains jours. */
  | 'agenda'
  /** Une réservation que personne n'a encore vue, ou qui vient d'être déplacée. */
  | 'nouvelle';
export type Chose = { type: TypeChose; urgent: boolean; reservation?: Reservation; accompagnant?: Accompagnant };

const HEURE = 3_600_000, JOUR = 24 * HEURE;
/** Au-delà d'un mois, une décision oubliée n'a plus de sens : elle reste visible dans les échanges. */
export const JOURS_POUR_DECIDER = 30;
export const JOURS_SANS_PLACE = 7;
const ORDRE: TypeChose[] = ['echange', 'decision', 'acces', 'agenda', 'nouvelle'];

export async function listerATraiter(stockage: Stockage, maintenant: Date, coulisses?: Magasin): Promise<{ choses: Chose[]; prochainLibre: string | null }> {
  const t = maintenant.getTime(), iso = (ms: number) => new Date(ms).toISOString(), fenetre = fenetreReservation(maintenant);
  const [toutes, accompagnants, conflits, creneaux] = await Promise.all([
    stockage.listerReservations(iso(t - JOURS_POUR_DECIDER * JOUR), iso(t + (HORIZON_JOURS + 1) * JOUR)),
    stockage.listerAccompagnants(),
    diagnostiquerConflits(stockage, maintenant),
    stockage.listerCreneaux(fenetre.debut.toISOString(), fenetre.fin.toISOString()),
  ]);
  const enConflit = new Set(conflits.map((c) => c.reservationId));
  const choses = await Promise.all(toutes.filter((r) => r.statut === 'confirmee').map(async (r): Promise<Chose | undefined> => {
    const debut = Date.parse(r.debut), accompagnant = accompagnants.find((a) => a.id === r.accompagnantId);
    const chose = (type: TypeChose, urgent: boolean): Chose => ({ type, urgent, reservation: r, ...(accompagnant ? { accompagnant } : {}) });
    if (Date.parse(r.fin) <= t) {
      if (!r.issue) return chose('decision', false);
      return coulisses && r.issue === 'accompagne' && !(await new Candidats(coulisses).lire(r.id))?.valeur.inviteLe ? chose('acces', false) : undefined;
    }
    // Une seule ligne par personne : la raison la plus grave l'emporte.
    if (enConflit.has(r.id) && r.gardePour !== r.debut) return chose('conflit', true);
    if (r.jointPour !== r.debut && await stockage.adresseInjoignable(r.empreinteEmail)) return chose('injoignable', true);
    if (debut - t <= JOUR) return chose('echange', debut - t <= 2 * HEURE);
    return r.vuPour === r.debut ? undefined : chose('nouvelle', false);
  }));
  const libres = creneaux.filter((c) => c.statut === 'libre').map((c) => c.debut).sort();
  const prochainLibre = libres[0] ?? null;
  const liste = choses.filter((c) => c !== undefined);
  if (!prochainLibre || Date.parse(prochainLibre) - t > JOURS_SANS_PLACE * JOUR) liste.push({ type: 'agenda', urgent: false });
  // Les urgences d'abord, la plus proche en tête ; puis le reste, par nature et par date.
  const rang = (c: Chose) => (c.urgent ? -1 : ORDRE.indexOf(c.type));
  liste.sort((a, b) => rang(a) - rang(b) || (a.reservation?.debut ?? '').localeCompare(b.reservation?.debut ?? ''));
  return { choses: liste, prochainLibre };
}
