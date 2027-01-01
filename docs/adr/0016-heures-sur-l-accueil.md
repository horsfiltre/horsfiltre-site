# ADR-0016 — Montrer de vraies heures sur l'accueil : deux, puis « Un autre moment »

Statut : acceptée
Date : 2027-01-01

## Contexte

L'accueil montrait trois heures inventées, signalées par « Créneaux d'exemple ». Elles sont parties en production : c'était contraire à nos règles. L'équipe l'a vu et a demandé une étude avant de trancher.

## Ce que dit la recherche

- Trop peu d'heures affichées donne l'impression d'un service débordé, trop en donne celle d'un service que personne ne demande. Un nombre moyen est préféré pour un dentiste ou un coiffeur, avec des résultats variables (Kaluza, Voigt et Paetz, *Journal of Business Economics*, 8 juin 2023, vérifié le 1er janvier 2027).
- Proposer plusieurs rendez-vous au lieu d'un seul a diminué l'envie de confirmer, sans différence nette entre deux, quatre et six, chez 1 908 personnes réticentes à un dépistage (von Wagner et coll., University College London, vérifié le 1er janvier 2027). Le cadre est médical et les heures étaient imposées : à lire avec prudence.
- Aucune étude trouvée ne porte sur des heures affichées dans une page d'accueil. La règle ci-dessous est donc un choix raisonné, à mesurer.

## Décision

1. **Deux heures réelles**, lues dans l'agenda au moment où la personne approche du bloc : la plus proche, puis une autre **à un autre jour et à un autre moment de la journée**. Trois soirées de suite perdent tous ceux qui ne sont pas libres le soir.
2. **« Un autre moment »**, aussi visible que les heures. Personne ne doit croire que ces deux heures sont les seules. Sur téléphone, le nombre d'heures encore libres est écrit à côté ; il vient de l'agenda.
3. Toucher une heure ouvre la réservation **avec cette heure déjà choisie**.
4. **Jamais d'invention.** Agenda lent : deux places vides. Agenda muet : seul « Un autre moment ». Agenda plein : on le dit, et on propose d'écrire.
5. Un essai automatique refuse désormais toute page publique qui contiendrait des créneaux d'exemple.

## Mesure

Deux signaux : « heure touchée sur l'accueil » et « autre moment demandé sur l'accueil ». À relire après une centaine de visites du bloc : si presque tout le monde demande un autre moment, les deux heures sont mal choisies.
