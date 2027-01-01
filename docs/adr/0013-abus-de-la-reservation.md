# ADR-0013 — Empêcher une personne de remplir l'agenda

Statut : proposée
Date : 2027-01-01

## Contexte

Une personne peut réserver plusieurs échanges avec des adresses e-mail toutes différentes. L'agenda a peu de places : quelques réservations suffisent à le fermer aux autres.

## Décision

Les règles existantes restent : contrôle anti-robot, une réservation active par adresse e-mail, douze heures de délai. S'y ajoutent :

- **Un appareil : une réservation par semaine.** L'appareil est reconnu par sa connexion et son navigateur. Annuler depuis le même appareil rend la place.
- **Une connexion : trois réservations par jour.** Une famille, une école ou un opérateur mobile partagent souvent la même.
- **Une boîte mail est comptée une fois**, même écrite autrement (`+2`, points de Gmail).
- **L'adresse annoncée par Cloudflare n'est crue que si la connexion vient de Cloudflare.**
- Rien n'est gardé en clair : des empreintes qui dépendent d'un secret, changent à chaque période et disparaissent après neuf jours.

## Limite

Quelqu'un qui change d'appareil et de connexion passe encore. Seule la vérification du numéro de téléphone l'arrête : à décider par l'équipe, car chaque code envoyé est payant.
