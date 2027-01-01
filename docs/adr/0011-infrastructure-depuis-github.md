# ADR-0011 — Appliquer l'infrastructure de production depuis GitHub

Statut : proposée
Date : 2027-01-01

## Contexte

`terraform apply` en production se lance aujourd'hui depuis l'ordinateur d'une personne. L'équipe veut pouvoir le faire depuis un téléphone. Le rôle `horsfiltre-github-deploiement` existe pour cela depuis l'ADR-0004, avec ses garde-fous, mais aucun workflow ne s'en servait.

## Décision

- Un workflow `Infrastructure`, lancé à la main, sur `main` seulement, dans l'environnement GitHub `production` : **chaque passage attend l'approbation de l'équipe**.
- Deux passages. « plan » affiche les ressources concernées et une empreinte. « appliquer » refait le plan et refuse si l'empreinte a changé.
- **Une suppression ou un remplacement est toujours refusé** par ce chemin : il se fait à la main.
- Aucune clé AWS stockée : droits temporaires de 30 minutes, par OIDC.
- Les journaux du dépôt sont publics : seules les adresses des ressources et les actions s'affichent, jamais une valeur.
- Chaque pull request qui touche à l'infrastructure est vérifiée (mise en forme et validation), sans aucun droit.

## Conséquences

- Les deux clés ilert passent par les secrets de l'environnement `production`, puis sont rangées dans le magasin de paramètres. L'équipe les retire de GitHub aussitôt après.
- Le rôle de déploiement garde des droits larges, comme prévu par l'ADR-0004 : à réduire d'après ce qui aura servi.
- L'amorçage (`infra/terraform/amorcage`) reste manuel. Il doit être mis à jour une fois : GitHub nomme désormais le dépôt avec ses identifiants (`horsfiltre@348726965/horsfiltre-site@1435495896`), et le rôle attendait l'ancien nom.
