# ADR-0019 : le moteur de CV, et le CV dans Les Coulisses

- Statut : accepté, en préproduction seulement
- Date : 1er janvier 2027

## Contexte
Un CV de Hors Filtre est un code LaTeX. Le candidat le colle, voit la page, la confirme. Ce code vient d'ailleurs : il est traité comme une attaque possible.

## Décision
1. **Compiler ailleurs.** Une fonction à part, sans accès à nos données, dans un réseau sans Internet ni DNS. L'API lui envoie un code, elle rend un PDF ou une faute. Sa réponse est relue comme une donnée étrangère (`fabrique.mts`).
2. **Trois barrières dans le moteur.** Une liste de commandes permises ; pdfTeX en WebAssembly, sans disque réel, un ouvrier neuf par CV et huit secondes au plus ; une inspection du PDF produit.
3. **Une feuille ne change jamais.** Code et PDF sont rangés sous l'empreinte du code, dans le tiroir du candidat : effacer le candidat efface ses CV. Un brouillon disparaît après deux jours.
4. **Le candidat confirme.** L'équipe propose une version ; celle du candidat reste la bonne tant qu'il n'a pas dit oui. Les anciennes versions restent.
5. **Dessiner le PDF nous-mêmes.** PDF.js, version épinglée et servie par notre site, dessine la page sans rien exécuter. Il se charge seulement quand une page s'ouvre. C'est aussi lui qui place chaque mot, ce qui permet d'allumer les changements et les preuves.
6. **Réparer peu, et le dire.** Seules les fautes sans ambiguïté sont réparées, et chacune est montrée.
7. **Lire l'offre par les preuves, pas par les mots.** Compter les mots communs n'apprend rien : le comptage a été retiré. Claude rend les vraies demandes de l'offre, leur poids et la phrase du CV qui les prouve. L'écran contrôle : demande absente de l'offre, écartée ; preuve absente de la page, refusée ; sans preuve, une question au candidat.
8. **Contrat des modules.** Trois ajouts compatibles : `fabriquer` (compté par jour), `commun` (partagé, écrit par l'équipe seulement) et, à l'écran, `demander` (ouvrir l'écran d'un autre module déclaré).

## Conséquences
- Le moteur n'est pas encore décrit en Terraform ni rangé dans le dépôt (35 Mo de polices). À faire avant la production.
- Limites : 80 pages faites par jour et par candidat, 600 par dossier pour l'équipe.
- Ordre de grandeur : environ 3 Go-seconde par CV, donc rien à payer tant qu'on reste sous l'offre gratuite de Lambda.
