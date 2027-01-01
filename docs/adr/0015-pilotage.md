# ADR-0015 — Piloter : où l'on perd du monde, et une seule chose à faire

Statut : acceptée
Date : 2027-01-01

## Contexte

L'équipe veut savoir ce qui fait avancer la plateforme, et y travailler le week-end. Un tableau de bord rempli de chiffres ne dit pas quoi faire.

## Décision

Un troisième onglet, « Pilotage ». Il commence par une phrase, puis une seule action.

| Question | Source |
| --- | --- |
| Où perd-on du monde ? Cinq passages, de la visite à l'accompagnement, comparés aux sept jours d'avant | PostHog, puis nos échanges |
| Combien de réservations, semaine après semaine ? Que cherchent ces personnes ? | Notre base |
| D'où viennent-elles ? Réseaux, IA, moteurs, et combien réservent | PostHog |
| Reste-t-il des places ? | Notre agenda |
| Le site tient-il debout ? | La mémoire de la surveillance (ADR-0010) |

- **Les mots sont écrits dans le code, par des règles simples** (`api/src/pilotage.mts`). Aucune IA n'interprète les chiffres.
- **Sous trente personnes, aucun pourcentage et aucune conclusion.** Une baisse de moins de 10 % est du bruit.
- **Des totaux, jamais une personne.** La clé PostHog ne permet que de lire. Elle est rangée dans SSM, chiffrée.
- **Dix minutes de mémoire.** Si PostHog se tait, les derniers chiffres de la journée restent affichés.
- Une surveillance muette depuis dix minutes n'est jamais présentée comme une bonne nouvelle.
- **Deux messages par semaine** : vendredi à 17 h, où l'on perd du monde ; lundi à 8 h, ce qui attend. Envoyés par la tâche des rappels, après les rappels.
- Trois onglets : À traiter, Agenda (qui contient les échanges), Pilotage.

## Conséquences

- Les bloqueurs de publicité cachent une partie des visites, et l'écran le dit. Les réservations sont toutes comptées.
- Sans accord, l'étiquette d'un lien (« ?utm_source=tiktok ») n'est pas relevée : seul le site d'origine l'est. Une application qui ne le transmet pas apparaît en « Lien direct ».
- Sans cookie, une personne qui revient le lendemain compte deux fois.
- L'argent et les candidats viendront avec Les Coulisses.
