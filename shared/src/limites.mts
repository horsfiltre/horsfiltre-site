// Combien d'échanges à venir une même personne peut tenir (ADR-0013).
// Une place n'est pas un compteur : elle porte l'identifiant de la réservation qui l'occupe. Elle est libre dès que cette
// réservation est annulée ou passée. Rien n'est donc à « rendre » à l'annulation, qu'elle vienne de la personne, d'un
// autre appareil ou de l'équipe : aucun oubli, aucune panne ne peut laisser quelqu'un bloqué.
import type { Stockage } from './stockage.mts';

export type Limite = { nom: string; cle: string; maximum: number };

/** Une place prise il y a moins de deux minutes sans réservation : la demande est sans doute encore en cours. */
const EN_COURS_MS = 2 * 60_000;

async function libre(stockage: Stockage, occupant: { reservationId: string; priseLe: string }, maintenant: Date): Promise<boolean> {
  const r = await stockage.lireReservation(occupant.reservationId);
  if (!r) return maintenant.getTime() - Date.parse(occupant.priseLe) >= EN_COURS_MS;
  return r.statut === 'annulee' || Date.parse(r.debut) <= maintenant.getTime();
}

async function occuperUne(stockage: Stockage, l: Limite, reservationId: string, maintenant: Date): Promise<string | undefined> {
  const quand = maintenant.toISOString();
  const cles = Array.from({ length: l.maximum }, (_, i) => `${l.cle}#${i}`);
  // D'abord une place qui porterait déjà cette réservation : une demande rejouée n'en occupe jamais deux.
  const occupants = await Promise.all(cles.map((c) => stockage.lirePlace(c)));
  const deja = occupants.findIndex((o) => o?.reservationId === reservationId);
  if (deja >= 0) return cles[deja];
  for (const [i, cle] of cles.entries()) {
    const o = occupants[i] ?? (await stockage.prendrePlace(cle, reservationId, quand) ? null : await stockage.lirePlace(cle));
    if (o === null) return cle;
    // La place est reprise à CET occupant précis : si quelqu'un d'autre vient de la prendre, l'écriture échoue et on passe à la suivante.
    if (o && await libre(stockage, o, maintenant) && await stockage.prendrePlace(cle, reservationId, quand, o.reservationId)) return cle;
  }
  return undefined;
}

/** Tout, ou rien. En cas de refus, rend le nom de la limite atteinte. */
export async function occuper(stockage: Stockage, limites: readonly Limite[], reservationId: string, maintenant: Date): Promise<{ ok: true; places: string[] } | { ok: false; limite: string }> {
  const places: string[] = [];
  for (const l of limites) {
    const cle = await occuperUne(stockage, l, reservationId, maintenant);
    if (cle) { places.push(cle); continue; }
    await liberer(stockage, places, reservationId);
    return { ok: false, limite: l.nom };
  }
  return { ok: true, places };
}

/** La réservation n'a pas abouti (créneau pris entre-temps). Si cette écriture échoue, la place se libère seule après deux minutes. */
export async function liberer(stockage: Stockage, places: readonly string[], reservationId: string): Promise<void> {
  await Promise.allSettled(places.map((cle) => stockage.rendrePlace(cle, reservationId)));
}
