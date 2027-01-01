# ADR-0020 : les rendez-vous de suivi dans Les Coulisses

- Statut : proposée, à l’essai sur la préproduction
- Date : 1er janvier 2027

## Décision

1. **Un seul agenda.** Les candidats suivis réservent dans les mêmes créneaux que le site public. Une heure prise ici disparaît là-bas, et inversement : c'est la même écriture conditionnelle.
2. **Un rendez-vous n'est pas une réservation.** Il vit dans le rayon du candidat (module `rendez-vous`). Le créneau porte seulement son identifiant et celui du candidat. Le pilotage et les rappels du site public ne changent donc pas.
3. **Une heure = deux créneaux de suite**, pris dans une seule transaction (`deplacerCreneaux`). Déplacer prend les nouveaux et rend les anciens dans la même écriture : en cas de refus, rien ne bouge.
4. **Demander quand il n'y a rien.** Sans heure libre, ou pour quelqu'un du métier, le candidat demande ; l'équipe propose jusqu'à six heures hors agenda ; il choisit.
5. **Annuler ou déplacer à tout moment**, l'heure redevient libre aussitôt. Réserver demande deux heures d'avance. Trois rendez-vous à venir au plus par candidat.
6. **De la personne du métier**, on garde un prénom, un métier, une entreprise et un lien. Rien d'autre.

## Ce qui reste

- Les rappels et confirmations (lot des alertes).
- L'accès de la personne du métier, pour saisir elle-même ses heures et son retour.
