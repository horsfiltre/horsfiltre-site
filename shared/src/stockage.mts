// Ce que le cœur de la réservation demande au stockage. DynamoDB l'implémentera avec des écritures
// conditionnelles et des transactions ; l'implémentation en mémoire ci-dessous sert aux tests.
import type { Canal, Recherche } from './constantes.mts';
import type { Absence, Creneau, Regle } from './creneaux.mts';

export type Reservation = {
  id: string;
  creneauId: string;
  accompagnantId: string;
  debut: string;
  fin: string;
  statut: 'confirmee' | 'annulee';
  prenom: string;
  email: string;
  empreinteEmail: string;
  recherche: Recherche;
  canal: Canal;
  whatsapp: string | null;
  motivation: string | null;
  fuseau: string;
  creeLe: string;
  /** L'horaire pour lequel l'équipe a pris connaissance de la réservation : après un report, elle redevient nouvelle. */
  vuPour?: string | null;
  /** L'équipe l'a jointe autrement que par e-mail, pour cet horaire. */
  jointPour?: string | null;
  /** L'équipe garde ce rendez-vous malgré un changement de disponibilités, pour cet horaire. */
  gardePour?: string | null;
  /** Ce que l'équipe a décidé après l'échange. */
  issue?: Issue | null;
};

export type Suivi = { vuPour?: string; jointPour?: string; gardePour?: string; issue?: Issue | null };
export const ISSUES = ['accompagne', 'sans_suite', 'absent'] as const;
export type Issue = (typeof ISSUES)[number];

/** Un associé qui accompagne. Seuls les accompagnants actifs ont des créneaux. */
export type Accompagnant = { id: string; prenom: string; lienVisio: string; actif: boolean };

export type CodeErreur =
  | 'creneau_indisponible'
  | 'creneau_introuvable'
  | 'reservation_introuvable'
  | 'reservation_deja_annulee'
  | 'reservation_passee'
  | 'trop_de_reservations'
  | 'adresse_injoignable'
  | 'jeton_invalide'
  | 'jeton_expire';

export class ErreurMetier extends Error {
  readonly code: CodeErreur;
  constructor(code: CodeErreur) {
    super(code);
    this.name = 'ErreurMetier';
    this.code = code;
  }
}

export interface Stockage {
  /** Écrit les créneaux absents ; n'écrase jamais un créneau déjà réservé ou fermé. */
  ecrireCreneaux(creneaux: readonly Creneau[]): Promise<void>;
  lireCreneau(id: string): Promise<Creneau | undefined>;
  /** Créneaux dont le début est compris entre deux instants ISO, inclus. */
  listerCreneaux(depuis: string, jusqua: string): Promise<Creneau[]>;
  /** Atomique : échoue avec `creneau_indisponible` si le créneau n'est plus libre. */
  reserver(creneauId: string, reservation: Reservation): Promise<void>;
  lireReservation(id: string): Promise<Reservation | undefined>;
  /** La personne a demandé l'effacement (ADR-0029) : sa réservation et ses rappels partent, et son créneau l'oublie. Recommencer ne fait rien. */
  supprimerReservation(id: string): Promise<void>;
  /** Réservations confirmées dont l'échange est encore à venir : un échange passé ne compte plus. */
  compterReservationsActives(empreinteEmail: string, maintenant: string): Promise<number>;
  /** Atomique : la réservation passe à « annulée » et son créneau redevient libre. */
  annuler(reservationId: string): Promise<Reservation>;
  /** Atomique : le nouveau créneau est pris et l'ancien libéré, ou rien ne change. */
  reporter(reservationId: string, nouveauCreneauId: string): Promise<Reservation>;
  changerStatutCreneau(id: string, statut: 'libre' | 'ferme'): Promise<Creneau>;
  /**
   * Un rendez-vous des Coulisses prend des créneaux, en rend d'autres, ou les deux à la fois. Atomique : tout, ou rien.
   * `creneau_indisponible` si l'un des créneaux voulus n'est plus libre.
   */
  deplacerCreneaux(occupant: { id: string; candidatId: string }, prendre: readonly string[], rendre: readonly string[]): Promise<void>;

  // -------------------------------------------------------------------------------- administration

  listerAccompagnants(): Promise<Accompagnant[]>;
  lireAccompagnant(id: string): Promise<Accompagnant | undefined>;
  /** Crée ou remplace un accompagnant. */
  ecrireAccompagnant(accompagnant: Accompagnant): Promise<void>;

  listerRegles(accompagnantId: string): Promise<Regle[]>;
  lireRegle(id: string): Promise<Regle | undefined>;
  /** Crée ou remplace une règle (même identifiant, même accompagnant). */
  ecrireRegle(regle: Regle): Promise<void>;
  /** Faux si la règle n'existe pas. */
  supprimerRegle(id: string): Promise<boolean>;

  listerAbsences(accompagnantId: string): Promise<Absence[]>;
  lireAbsence(id: string): Promise<Absence | undefined>;
  ecrireAbsence(absence: Absence): Promise<void>;
  /** Faux si l'absence n'existe pas. */
  supprimerAbsence(id: string): Promise<boolean>;

  /**
   * Supprime un créneau qui n'est pas réservé. Atomique : un créneau réservé entre-temps n'est jamais supprimé.
   * Rend `absent` si le créneau n'existe pas, `reserve` s'il porte une réservation.
   */
  supprimerCreneau(id: string): Promise<'supprime' | 'absent' | 'reserve'>;

  /** Note ce que l'équipe a vu ou décidé, sans toucher au reste de la réservation. */
  noterSuivi(reservationId: string, suivi: Suivi): Promise<Reservation>;

  /** Réservations (confirmées et annulées) dont le début est compris entre deux instants ISO, inclus. */
  listerReservations(depuis: string, jusqua: string): Promise<Reservation[]>;

  /**
   * Note qu'un rappel a été envoyé pour CE créneau précis. Vrai la première fois, faux ensuite : un seul envoi, même si
   * deux exécutions se chevauchent. Clé par l'horaire : un report fait repartir de nouveaux rappels, sans rien réinitialiser.
   */
  marquerRappelEnvoye(reservationId: string, debut: string, type: 'veille' | 'heure'): Promise<boolean>;
  /** Une adresse dont un message a rebondi définitivement ou fait l'objet d'une plainte : on n'y écrit plus. Seule l'empreinte est gardée. */
  marquerAdresseInjoignable(empreinteEmail: string, motif: 'rebond' | 'plainte', quand: string): Promise<void>;
  adresseInjoignable(empreinteEmail: string): Promise<boolean>;

  /** Prend une place dans le quota du jour. Atomique : faux si `maximum` est atteint, même quand les demandes arrivent ensemble. */
  prendreQuota(cle: string, jour: string, maximum: number): Promise<boolean>;

  /** Une mémoire courte, pour ne pas redemander à chaque affichage ce qui change lentement. Jamais de donnée personnelle. */
  lireMemo(cle: string): Promise<{ valeur: unknown; quand: string } | undefined>;
  ecrireMemo(cle: string, valeur: unknown, quand: string): Promise<void>;

  // Les places d'une même personne (limites.mts) : chacune porte la réservation qui l'occupe.
  lirePlace(cle: string): Promise<{ reservationId: string; priseLe: string } | undefined>;
  /** Atomique : vrai si la place était vide, ou occupée par `ancien` exactement. */
  prendrePlace(cle: string, reservationId: string, quand: string, ancien?: string): Promise<boolean>;
  /** Sans effet si la place est occupée par une autre réservation. */
  rendrePlace(cle: string, reservationId: string): Promise<void>;
}

export class StockageMemoire implements Stockage {
  readonly creneaux = new Map<string, Creneau>();
  readonly reservations = new Map<string, Reservation>();
  readonly accompagnants = new Map<string, Accompagnant>();
  readonly regles = new Map<string, Regle>();
  readonly absences = new Map<string, Absence>();
  readonly rappels = new Set<string>();
  readonly quotas = new Map<string, number>();
  readonly memos = new Map<string, { valeur: unknown; quand: string }>();
  readonly places = new Map<string, { reservationId: string; priseLe: string }>();
  readonly injoignables = new Map<string, { motif: 'rebond' | 'plainte'; quand: string }>();

  async ecrireCreneaux(creneaux: readonly Creneau[]): Promise<void> {
    for (const c of creneaux) if (!this.creneaux.has(c.id)) this.creneaux.set(c.id, { ...c });
  }
  async lireCreneau(id: string): Promise<Creneau | undefined> {
    const c = this.creneaux.get(id);
    return c && { ...c };
  }
  async listerCreneaux(depuis: string, jusqua: string): Promise<Creneau[]> {
    return [...this.creneaux.values()].filter((c) => c.debut >= depuis && c.debut <= jusqua).map((c) => ({ ...c }));
  }
  async reserver(creneauId: string, reservation: Reservation): Promise<void> {
    const c = this.creneaux.get(creneauId);
    if (!c) throw new ErreurMetier('creneau_introuvable');
    if (c.statut !== 'libre') throw new ErreurMetier('creneau_indisponible');
    c.statut = 'reserve';
    c.reservationId = reservation.id;
    this.reservations.set(reservation.id, { ...reservation });
  }
  async lireReservation(id: string): Promise<Reservation | undefined> {
    const r = this.reservations.get(id);
    return r && { ...r };
  }
  async supprimerReservation(id: string): Promise<void> {
    for (const c of this.creneaux.values()) if (c.reservationId === id) { c.statut = 'libre'; c.reservationId = null; }
    for (const k of this.rappels) if (k.startsWith(`${id}#`)) this.rappels.delete(k);
    this.reservations.delete(id);
  }
  async compterReservationsActives(empreinteEmail: string, maintenant: string): Promise<number> {
    return [...this.reservations.values()].filter((r) => r.empreinteEmail === empreinteEmail && r.statut === 'confirmee' && r.debut > maintenant).length;
  }
  async annuler(reservationId: string): Promise<Reservation> {
    const r = this.reservations.get(reservationId);
    if (!r) throw new ErreurMetier('reservation_introuvable');
    if (r.statut === 'annulee') throw new ErreurMetier('reservation_deja_annulee');
    r.statut = 'annulee';
    const c = this.creneaux.get(r.creneauId);
    if (c && c.reservationId === r.id) {
      c.statut = 'libre';
      c.reservationId = null;
    }
    return { ...r };
  }
  async reporter(reservationId: string, nouveauCreneauId: string): Promise<Reservation> {
    const r = this.reservations.get(reservationId);
    if (!r) throw new ErreurMetier('reservation_introuvable');
    if (r.statut === 'annulee') throw new ErreurMetier('reservation_deja_annulee');
    const nouveau = this.creneaux.get(nouveauCreneauId);
    if (!nouveau) throw new ErreurMetier('creneau_introuvable');
    if (nouveau.statut !== 'libre') throw new ErreurMetier('creneau_indisponible');
    const ancien = this.creneaux.get(r.creneauId);
    nouveau.statut = 'reserve';
    nouveau.reservationId = r.id;
    if (ancien && ancien.reservationId === r.id) {
      ancien.statut = 'libre';
      ancien.reservationId = null;
    }
    r.creneauId = nouveau.id;
    r.accompagnantId = nouveau.accompagnantId;
    r.debut = nouveau.debut;
    r.fin = nouveau.fin;
    return { ...r };
  }
  async changerStatutCreneau(id: string, statut: 'libre' | 'ferme'): Promise<Creneau> {
    const c = this.creneaux.get(id);
    if (!c) throw new ErreurMetier('creneau_introuvable');
    if (c.statut === 'reserve') throw new ErreurMetier('creneau_indisponible');
    c.statut = statut;
    return { ...c };
  }

  async deplacerCreneaux(occupant: { id: string; candidatId: string }, prendre: readonly string[], rendre: readonly string[]): Promise<void> {
    const voulus = prendre.filter((id) => !rendre.includes(id)).map((id) => this.creneaux.get(id) ?? (() => { throw new ErreurMetier('creneau_introuvable'); })());
    if (voulus.some((c) => c.statut !== 'libre')) throw new ErreurMetier('creneau_indisponible');
    for (const id of rendre) { const c = this.creneaux.get(id); if (!prendre.includes(id) && c?.reservationId === occupant.id) { c.statut = 'libre'; c.reservationId = null; delete c.candidatId; } }
    for (const c of voulus) Object.assign(c, { statut: 'reserve', reservationId: occupant.id, candidatId: occupant.candidatId });
  }

  async listerAccompagnants(): Promise<Accompagnant[]> {
    return [...this.accompagnants.values()].map((a) => ({ ...a })).sort((a, b) => a.id.localeCompare(b.id));
  }
  async lireAccompagnant(id: string): Promise<Accompagnant | undefined> {
    const a = this.accompagnants.get(id);
    return a && { ...a };
  }
  async ecrireAccompagnant(a: Accompagnant): Promise<void> {
    this.accompagnants.set(a.id, { ...a });
  }

  async listerRegles(accompagnantId: string): Promise<Regle[]> {
    return [...this.regles.values()].filter((r) => r.accompagnantId === accompagnantId).map((r) => ({ ...r })).sort((a, b) => a.id.localeCompare(b.id));
  }
  async lireRegle(id: string): Promise<Regle | undefined> {
    const r = this.regles.get(id);
    return r && { ...r };
  }
  async ecrireRegle(r: Regle): Promise<void> {
    this.regles.set(r.id, { ...r, valideAu: r.valideAu ?? null });
  }
  async supprimerRegle(id: string): Promise<boolean> {
    return this.regles.delete(id);
  }

  async listerAbsences(accompagnantId: string): Promise<Absence[]> {
    return [...this.absences.values()].filter((a) => a.accompagnantId === accompagnantId).map((a) => ({ ...a })).sort((a, b) => a.du.localeCompare(b.du) || a.id.localeCompare(b.id));
  }
  async lireAbsence(id: string): Promise<Absence | undefined> {
    const a = this.absences.get(id);
    return a && { ...a };
  }
  async ecrireAbsence(a: Absence): Promise<void> {
    this.absences.set(a.id, { ...a });
  }
  async supprimerAbsence(id: string): Promise<boolean> {
    return this.absences.delete(id);
  }

  async supprimerCreneau(id: string): Promise<'supprime' | 'absent' | 'reserve'> {
    const c = this.creneaux.get(id);
    if (!c) return 'absent';
    if (c.statut === 'reserve') return 'reserve';
    this.creneaux.delete(id);
    return 'supprime';
  }

  async listerReservations(depuis: string, jusqua: string): Promise<Reservation[]> {
    return [...this.reservations.values()].filter((r) => r.debut >= depuis && r.debut <= jusqua).map((r) => ({ ...r })).sort((a, b) => a.debut.localeCompare(b.debut) || a.id.localeCompare(b.id));
  }

  async noterSuivi(reservationId: string, suivi: Suivi): Promise<Reservation> {
    const r = this.reservations.get(reservationId);
    if (!r) throw new ErreurMetier('reservation_introuvable');
    Object.assign(r, suivi);
    return { ...r };
  }

  async marquerRappelEnvoye(reservationId: string, debut: string, type: 'veille' | 'heure'): Promise<boolean> {
    const cle = `${reservationId}#${debut}#${type}`;
    if (this.rappels.has(cle)) return false;
    this.rappels.add(cle);
    return true;
  }
  async marquerAdresseInjoignable(empreinteEmail: string, motif: 'rebond' | 'plainte', quand: string): Promise<void> {
    if (!this.injoignables.has(empreinteEmail)) this.injoignables.set(empreinteEmail, { motif, quand });
  }
  async adresseInjoignable(empreinteEmail: string): Promise<boolean> {
    return this.injoignables.has(empreinteEmail);
  }

  async prendreQuota(cle: string, jour: string, maximum: number): Promise<boolean> {
    const n = this.quotas.get(`${jour}#${cle}`) ?? 0;
    if (n >= maximum) return false;
    this.quotas.set(`${jour}#${cle}`, n + 1);
    return true;
  }
  async lireMemo(cle: string): Promise<{ valeur: unknown; quand: string } | undefined> {
    return structuredClone(this.memos.get(cle));
  }
  async ecrireMemo(cle: string, valeur: unknown, quand: string): Promise<void> {
    this.memos.set(cle, structuredClone({ valeur, quand }));
  }

  async lirePlace(cle: string): Promise<{ reservationId: string; priseLe: string } | undefined> {
    return this.places.get(cle);
  }
  async prendrePlace(cle: string, reservationId: string, quand: string, ancien?: string): Promise<boolean> {
    if (this.places.get(cle)?.reservationId !== ancien) return false;
    this.places.set(cle, { reservationId, priseLe: quand });
    return true;
  }
  async rendrePlace(cle: string, reservationId: string): Promise<void> {
    if (this.places.get(cle)?.reservationId === reservationId) this.places.delete(cle);
  }
}

