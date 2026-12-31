# ADR-0009 — Nouvelle direction du site : tout centré, fond clair, un objet animé par page

Statut : proposée
Date : 2026-12-31

## Contexte

La direction précédente (orange, Bricolage Grotesque, « Pulse v3 ») ne correspond plus à la marque voulue par l'équipe.

## Décision

- Fond clair, tout centré, bleu #1F5C94, une seule écriture : Geist.
- Une page, un objet en trois dimensions, qui se transforme au défilement et révèle quelque chose.
- Les films sont des suites d'images, lues par le navigateur. Une image fixe s'affiche d'abord ; le film arrive après le chargement, ou au premier geste.
- Si la personne demande moins d'animations, la page montre des images fixes.
- La réservation garde son moteur. Seul l'habillage change, avec un afficheur à palettes.

## Conséquences

- Remplace les règles visuelles de `CLAUDE.md` et du dossier de marque sur la couleur, l'écriture et les scènes longues : à mettre à jour dans un lot suivant.
- Les nouvelles pages portent `noindex` jusqu'à l'arrivée des pages légales.
- Prix affiché : 50 € puis 350 € au plus, 400 € au maximum. `shared/src/prix.mts` compte encore 350 € tout compris : à corriger dans un lot séparé.
