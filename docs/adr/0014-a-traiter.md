# ADR-0014 — L'administration s'ouvre sur ce qu'il faut traiter

Statut : proposée
Date : 2027-01-01

## Contexte

L'administration montrait des listes. Pour savoir quoi faire, il fallait les relire. L'équipe veut un premier écran qui dise ce qu'il y a à traiter, du plus urgent au moins urgent, sur téléphone comme sur ordinateur.

## Décision

L'administration s'ouvre sur « À traiter », un tableau à palettes. Six raisons seulement, toutes tirées des données réelles :

| Raison | Disparaît quand |
| --- | --- |
| Un échange a lieu dans les 24 heures (urgent à deux heures) | il est terminé |
| L'accompagnant n'est plus disponible (urgent) | on garde le rendez-vous, ou on l'annule |
| Les e-mails n'arrivent pas à la personne (urgent) | elle est prévenue autrement, ou on annule |
| Un échange est terminé | l'équipe dit oui, pas cette fois, ou échange manqué |
| Aucune place libre dans les sept jours | une heure est ouverte |
| Une nouvelle réservation, ou un échange déplacé | quelqu'un l'a vue |

- **Rien n'est stocké en double.** La liste est recalculée à chaque lecture (`GET /v1/admin/a-traiter`). Seuls les gestes de l'équipe sont notés, sur la réservation (`POST /v1/admin/reservations/{id}/suivi`).
- Un geste vaut pour **un horaire** : si la personne déplace son échange, il redevient nouveau.
- Dire oui à quelqu'un demande de garder le bouton appuyé une seconde. Au clavier et avec un lecteur d'écran, un appui suffit. On peut revenir sur sa décision.
- Accepter quelqu'un **note la décision, et rien d'autre** : aucun message ne part. L'espace du candidat viendra avec Les Coulisses.
- Les fiches, les réponses d'entreprises et les candidats silencieux attendront Les Coulisses : ces données n'existent pas encore.

## Conséquences

- Tous les administrateurs voient tout. « Chacun voit les siens » demandera de relier chaque compte à un accompagnant.
- La décision est une donnée sur une personne : elle suit la durée de conservation de la réservation et n'apparaît dans aucun journal.
- La page relit la liste chaque minute, et au retour sur l'onglet.
