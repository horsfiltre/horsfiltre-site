# ADR-0012 — Mesurer l'audience avec PostHog, et demander l'accord sans gêner

Statut : proposée
Date : 2027-01-01

## Contexte

L'équipe veut savoir d'où viennent les visiteurs et où ils s'arrêtent avant de réserver, sans outil maison à entretenir, et gratuitement.

## Décision

- **PostHog, hébergé à Francfort**, offre gratuite. Un seul outil, deux modes.
- **Sans réponse, ou « Continuer sans accepter »** : compté sans cookie, sans rien écrire dans le navigateur.
- **« Accepter »** : un cookie de six mois au plus, l'enregistrement de la visite, les zones touchées, les touches sans effet, la vitesse ressentie, les erreurs et la campagne d'origine. Ce qui est tapé est masqué.
- **« Ne rien mesurer »**, ou un navigateur qui demande à ne pas être suivi : rien ne part.
- **La question est une petite carte en bas**, jamais un voile. Elle apparaît trois secondes après l'arrivée, dès que la personne ne défile plus, et au bout de huit secondes dans tous les cas ; elle attend si un menu ou un champ est ouvert (corrigé le 1er janvier 2027 : auparavant, elle renonçait trop souvent). « Accepter » est un bouton, « Continuer sans accepter » un lien clair en haut à droite, de taille comparable : le modèle de la CNIL que le Conseil d'État a maintenu le 19 juin 2026. Le rejeu de visite est annoncé sur la carte (CNIL, 5 novembre 2026). Sans réponse, elle revient à la page suivante ; après une réponse, plus pendant six mois.
- **Le script est servi par notre site, à une version épinglée**, et se charge une fois la page prête.
- **Une liste de ce qui peut partir** (`mesure/nettoyer.js`), et non de ce qui est interdit.
- Les pages à lien personnel (confirmation, gestion) ne sont jamais mesurées.

## Conséquences

- Le comptage sans cookie ne remplit pas tous les critères d'auto-évaluation de la CNIL : à faire relire par l'avocat.
- PostHog n'est pas la référence pour les réservations : la base de la plateforme l'est.
- Dans le projet PostHog : activer le comptage sans cookie et l'enregistrement, supprimer les adresses IP, refuser l'entraînement des modèles.
- Mettre à jour : `posthog-js` à une version de plus de 14 jours, puis `npm run construire:mesure`.
