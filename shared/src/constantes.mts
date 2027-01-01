// Règles de la réservation, décidées par l'équipe le 1er novembre 2026 (docs/sources/00-decisions-equipe).
// Elles sont écrites ici une seule fois : l'API, l'administration et les tests les partagent.

export const FUSEAU = 'Europe/Paris';

/** Durée d'un premier échange. */
export const DUREE_MINUTES = 30;
/** Pause entre deux échanges d'un même accompagnant (décision D5). */
export const PAUSE_MINUTES = 15;
/** Délai minimum entre la réservation et le créneau (décision D3). */
export const DELAI_MINIMUM_HEURES = 12;
/** Horizon de réservation : trois semaines (décision D4). */
export const HORIZON_JOURS = 21;
/** Durée de validité du lien d'annulation et de report après le début du créneau. */
export const VALIDITE_JETON_APRES_DEBUT_HEURES = 24;
/** [À VALIDER] Nombre de réservations actives par adresse e-mail : évite qu'une personne accapare les créneaux. */
export const MAX_RESERVATIONS_ACTIVES_PAR_EMAIL = 1;
// Les limites ci-dessous ne comptent que les échanges À VENIR : annulé, passé ou déplacé, un échange ne bloque plus personne (ADR-0013).
/** Échanges à venir depuis un même appareil, quelles que soient les adresses e-mail. */
export const MAX_A_VENIR_PAR_APPAREIL = 1;
/** Échanges à venir avec un même numéro WhatsApp. */
export const MAX_A_VENIR_PAR_NUMERO = 1;
/** Échanges à venir depuis une même connexion. Trois, et non un : une famille, une école ou un opérateur mobile partagent souvent la même. */
export const MAX_A_VENIR_PAR_CONNEXION = 3;
/** Réservations par jour depuis une même connexion, annulées comprises : arrête « réserver, annuler, recommencer » en boucle. */
export const MAX_ESSAIS_PAR_CONNEXION_ET_PAR_JOUR = 8;
/** L'appareil qui a réservé est reconnu un peu plus longtemps que l'horizon de réservation. */
export const DUREE_MARQUE_JOURS = 30;
/** Au-delà, l'équipe reçoit un message : rien n'est bloqué, le rythme est seulement inhabituel. */
export const RESERVATIONS_PAR_JOUR_AVANT_ALERTE = 8;

export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'] as const;
export type Jour = (typeof JOURS)[number];

export const RECHERCHES = ['alternance', 'stage', 'cdi', 'cdd', 'freelance', 'orientation'] as const;
export type Recherche = (typeof RECHERCHES)[number];

export const CANAUX = ['visio', 'whatsapp'] as const;
export type Canal = (typeof CANAUX)[number];
