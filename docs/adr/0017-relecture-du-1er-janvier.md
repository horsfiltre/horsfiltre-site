# ADR-0017 — Relecture complète du 1er janvier 2027

Statut : acceptée
Date : 2027-01-01

## Contexte

L'équipe a demandé une relecture de bout en bout : ce qui est cassé, ce qui traîne, ce qui n'est plus vrai.

## Trouvé, et corrigé

- **Confirmation et gestion d'un échange** étaient restées dans l'ancien site, avec douze liens vers des pages qui n'existent plus, cachés par une feuille de style. Elles ont maintenant le même menu, le même pied de page et la même horloge que la réservation.
- **Huit fichiers de l'ancien site** (styles, script, polices, logos) étaient encore en ligne. Un test lisait l'une de ces feuilles mortes : il ne protégeait rien. Il lit désormais celle que la page charge.
- **Scripts intégrés** : la politique de sécurité les tolérait encore, alors qu'aucune page n'en contient. Elle les refuse.
- **HTTPS imposé** : une semaine au lieu d'un jour. C'est l'étape 2 du calendrier écrit dans `public/_headers`.
- **Image de partage** : l'adresse déclarée n'existait pas. Un lien envoyé sur WhatsApp ou LinkedIn s'affichait sans image.
- **Prix** : `shared/src/prix.mts` comptait encore 350 € tout compris. 50 € s'ajoutent à 350 € : 400 € au maximum.
- **Aide aux employeurs d'apprentis** : prolongée pour 2027 par le décret n° 2026-1306 du 28 décembre 2026. La page Alternance la disait finie.
- **Contrastes** : des listes grises et le bouton sur fond noir ne respectaient pas WCAG AA.

## Vérifié, rien à changer

Smic à 1 897,35 € au 1er janvier 2027, gratification de stage à 4,50 € de l'heure, cotisations d'une activité libérale à 25,6 % plus 0,2 % de formation.

## Reste à faire

- `style-src 'unsafe-inline'` : les scènes animées posent encore des attributs `style=""`.
- Le rôle de déploiement GitHub a les droits d'administrateur sur AWS. À réduire d'après ce qu'il utilise vraiment (ADR-0004).
- La préproduction vit encore dans le compte de production (ADR-0008).
- `ws` et `basic-ftp` : failles signalées dans les outils de développement, jamais dans ce qui est mis en ligne. Correctifs publiés depuis moins de quatorze jours : à prendre ensuite.
