# ADR-0013 — Empêcher une personne de remplir l'agenda

Statut : acceptée
Date : 2027-01-01

## Contexte

Une personne peut réserver plusieurs échanges avec des adresses e-mail toutes différentes. L'agenda a peu de places : quelques réservations suffisent à le fermer aux autres. Mais une protection qui bloque quelqu'un d'honnête coûte plus cher que l'abus : annuler, puis réserver de nouveau, doit toujours marcher.

## Décision

**On ne compte pas des réservations par jour ou par semaine : on regarde les échanges encore à venir.** Chaque limite est une « place » qui porte l'identifiant de la réservation qui l'occupe. La place est libre dès que cette réservation est annulée ou passée. Il n'y a donc rien à rendre à l'annulation : ni un changement d'appareil, ni une annulation par l'équipe, ni une panne ne peut laisser quelqu'un bloqué.

| Ce qu'on reconnaît | Échanges à venir |
| --- | --- |
| La boîte mail, même écrite autrement (`+2`, points de Gmail) | 1 |
| L'appareil, même s'il change de connexion | 1 |
| Le numéro WhatsApp, même écrit autrement | 1 |
| La connexion (en IPv6, le foyer entier) | 3 |

S'y ajoutent : le contrôle anti-robot à chaque demande, huit réservations par jour et par connexion, annulées comprises, et le refus des adresses jetables les plus connues.

**L'équipe est prévenue** par e-mail, une fois par jour au plus et par motif, quand une série est refusée ou quand il y a plus de huit réservations dans la journée. Dans ce second cas, rien n'est bloqué.

## Contournements étudiés

| Tentative | Réponse |
| --- | --- |
| Dix adresses e-mail différentes | L'appareil est reconnu |
| `nom+2@`, points de Gmail, `googlemail.com` | Même boîte |
| Passer du Wi-Fi à la 4G, utiliser un VPN | L'appareil est reconnu |
| Navigation privée, cookies effacés, autre navigateur, autre appareil | Trois au plus par connexion |
| Même numéro WhatsApp depuis un autre appareil | Numéro reconnu |
| Dix demandes au même instant | La base décide à l'écriture : une seule obtient la place |
| Réserver, annuler, recommencer en boucle | Huit par jour |
| Appeler l'API sans passer par le site | Mêmes règles, et contrôle anti-robot à usage unique |
| Écrire une fausse adresse de connexion dans la demande | Crue seulement si la connexion vient de Cloudflare |
| Modifier ou fabriquer la marque de l'appareil | Elle est signée |
| Adresse jetable | Refusée si le service est connu |
| Adresse inventée | Le message revient : l'adresse ne peut plus servir. La réservation reste, l'équipe l'annule |
| **Effacer ses cookies ET changer de connexion à chaque fois, sans WhatsApp** | **Passe encore.** L'équipe est prévenue à partir de la neuvième réservation du jour |

## Cas honnêtes, tous essayés

Annuler puis réserver aussitôt, le lendemain, deux jours ou une semaine après ; réserver sur un ordinateur et annuler sur un téléphone ; être annulé par l'équipe ; revenir après un échange passé ; déplacer son échange ; choisir un créneau qui vient d'être pris ; renvoyer la demande après une coupure.

Restent à traiter à la main : deux personnes qui partagent un téléphone, et plus de trois personnes sur une même connexion (une salle de classe). Le message les invite à nous écrire.

## Données

- La marque de l'appareil est un cookie posé **seulement après une réservation**, pour 30 jours. Il contient un identifiant sans signification, une date et une signature. Aucun script ne peut le lire, et il ne sert à aucune mesure. Il sert à la sécurité du service demandé `[À VALIDER : dispense de consentement, à confirmer par l'avocat]`.
- Les places ne contiennent que des empreintes qui dépendent d'un secret. Elles disparaissent après 45 jours.

## Si cela ne suffit pas

Au premier incident réel, l'étape suivante est la vérification du numéro de téléphone par un code. Écartée aujourd'hui par l'équipe : elle est payante et ajoute une étape à chaque visiteur.

## Mise en service

L'API d'abord, le site ensuite : un navigateur refuserait la réponse si le site joignait la marque avant que l'API ne l'autorise.
