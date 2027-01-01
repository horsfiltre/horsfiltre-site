# ADR-0018 : Les Coulisses, un noyau et des modules

Date : 1er janvier 2027. Statut : Proposée. Remplace l'ADR-0006, prévu et jamais rédigé (session et connexion).

## Contexte
Les Coulisses vont grandir pendant des années : candidatures, CV, entretiens, messages, progrès. Chaque ajout doit être possible sans risque pour ce qui marche déjà.

## Décision
Un **noyau** fait entrer le candidat, affiche la barre et donne la parole. Il ne sait rien du métier. Tout le reste est un **module**.

Ajouter un onglet demande un dossier et une ligne de chaque côté :
- écran : `coulisses/modules/<nom>/` et `coulisses/modules/index.js` ;
- serveur : `api/src/coulisses/modules/<nom>.mts` et `modules/index.mts`.

| Promesse | Ce qui la tient |
|---|---|
| Un module qui plante n'arrête que lui | Le noyau intercepte l'erreur et montre une page calme, avec « Réessayer » |
| Un module n'abîme pas un autre | Chacun ne reçoit que son rayon de données ; lire ailleurs se déclare, et reste en lecture seule |
| Un candidat ne voit que ses données | L'identité vient de la session, jamais d'un identifiant envoyé par le navigateur |
| Essayer sans risque | `essai` : en ligne, visible des seuls essayeurs. `ferme` : invisible. Sans nouveau code pour l'écran |
| La barre ne déborde jamais | Quatre places. Au-delà, la dernière devient « Plus » |
| Sans réseau, tout s'ouvre | Le noyau garde la dernière lecture de chaque module. Aucun module n'a à s'en occuper |
| Deux personnes modifient le même CV | Numéro de version : la seconde écriture est refusée au lieu d'écraser |
| Tout effacer | Un candidat, un tiroir. Le vider efface aussi les modules ajoutés plus tard |

Des tests vérifient ces règles sur chaque module inscrit : pas d'accès direct à la page, au réseau ou au stockage, et un style qui ne sort pas de son module.

## Connexion
- Cognito, offre Essentials : code par e-mail, puis clé d'accès (Face ID, empreinte). Derrière l'interface `Portier`, remplaçable.
- La session est la nôtre : un cookie `__Host-`, `HttpOnly`, `SameSite=Strict`, de 30 jours. Seule son empreinte est gardée. Aucun jeton Cognito n'arrive au navigateur.
- Une adresse inconnue reçoit la même réponse qu'une adresse connue, et aucun message.
- Cinq essais par code, huit codes par jour et par personne.
- Suspendre un candidat ferme tous ses appareils aussitôt.

**À fixer avant la première clé d'accès** : le domaine auquel les clés sont liées (`horsfiltre.fr`). Le changer plus tard oblige chacun à recréer la sienne.

## Mise en page
Un écran qui ne dit qu'une chose est centré. Seules les listes à parcourir se lisent depuis la gauche.

## Conséquences
- L'infrastructure reste à écrire : pool Cognito des candidats, routes, domaine `coulisses.horsfiltre.fr`. Sans elle, les routes répondent 404 et rien ne change en production.
- Limite connue : demander une clé d'accès pour une adresse qui en possède une donne une réponse plus longue. Cela révèle qu'un compte existe, sans rien ouvrir.

## Mise à jour du 1er janvier 2027 : contrat 2, « la scène »

- **Écran** : un module donne une rangée (`etage`), et s'il a quelque chose d'important à dire, une grande affiche (`affiches`, avec un rang). Le noyau choisit l'ordre ; un module ne connaît jamais les autres. `toujours` (« Qui vous appelle ? ») et `coin` (les messages) n'ont qu'une place chacun.
- **Serveur** : deux portes par module. `routes` pour le candidat connecté, `equipe` pour l'administration (`/v1/admin/candidats/:id/m/<module>`). `aFaire` dit ce qui attend l'équipe ; l'administration rassemble.
- **Textes** : les patchs, les CV et les lettres sont du texte simple. `patch.js` les met en page, avec le même fichier dans l'administration et sur le téléphone ; un test refuse qu'ils diffèrent.
- **Ajouter une fonction** : un fichier côté serveur, un dossier côté écran, une ligne dans chacun des deux index. Un test vérifie que les deux listes se répondent.
