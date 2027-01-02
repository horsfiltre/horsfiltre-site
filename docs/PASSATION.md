# Passation : où en est le projet (2 janvier 2027)

Document public. Les décisions internes et les consignes de l'équipe sont transmises à part.

## En production
- Site public `horsfiltre.fr`, réservation, e-mails, administration, surveillance du site (en observation). Branche `main`.

## Pas en production : Les Coulisses
L'espace des candidats tourne seulement sur un compte d'essai, avec des données inventées.

| Branche | Contenu | État |
|---|---|---|
| `lot-31-coulisses-production` | Tout Les Coulisses réuni (lots 29 et 30), plus : installation Terraform derrière un interrupteur éteint, pages prêtes pour Cloudflare, sonnerie de la plateforme, effacement d'un candidat, phrases fausses corrigées | 612 tests verts au moment de la réunion. **Base de tout travail.** |
| `correctifs-donnees` | Résumé par dossier pour ne plus relire toute la base (`api/src/coulisses/resume.mts`), début des autres correctifs serveur | Coupé en cours de route : 611 tests sur 612, commit « non vérifié » à relire |
| `correctifs-fiable` | Une seule fin de session, file de messages en attente (`coulisses/js/session.js`, `attente.js`, `admin/js/attente.js`), premiers parcours de bout en bout | Coupé en cours de route : des tests échouent, commit « non vérifié » à relire |
| `prod-moteur` | Construction reproductible du moteur de CV (`moteur-cv/`, sources épinglées par empreinte), module Terraform `moteur-cv` | Coupé en cours de route, à finir puis à réunir. Branche partie avant `lot-31` |

`lot-31` ne peut pas passer `terraform init` seul : il attend le module `moteur-cv` de `prod-moteur`.

## Suite, dans l'ordre
1. Nouveau dessin des Coulisses (toute la plateforme, côté candidat et côté équipe) : étude, puis maquettes montrées à l'équipe, puis code. Aucun écran ne change avant son accord.
2. Finir `correctifs-fiable`, puis `correctifs-donnees`, puis `prod-moteur` ; réunir chacun dans `lot-31` avec tous les tests verts.
3. Un dossier de code et de styles commun à `coulisses/` et `admin/`, avant de recoder le dessin.
4. Essai complet sur le compte d'essai, dont l'effacement d'un candidat inventé.
5. Contrôle de sécurité de l'ensemble, puis test par une personne extérieure.
6. Pages légales. Installation en production fermée (`docs/operations/coulisses-en-production.md`), puis ouverture avec l'accord de l'équipe.
7. Ensuite : une IA interne, puis la visibilité dans les moteurs d'IA.

## Lancer les contrôles
Node 22 ou plus. `npm ci`, `npm test`, `npm run lint:html`, `npm run lighthouse`. Terraform : version de `.github/workflows/infrastructure.yml`.

## À savoir
- ADR 0018 à 0030 : Les Coulisses (0028 et 0030 arrivent avec leurs branches).
- `api/` TypeScript exécuté sans compilation en test ; modules des Coulisses : `api/src/coulisses/modules/` et leur vue dans `coulisses/modules/`.
- Un test empêche les données d'essai d'entrer dans le code livré : ne pas le contourner.
- Le dessin actuel (rideaux sombres) est provisoire.
