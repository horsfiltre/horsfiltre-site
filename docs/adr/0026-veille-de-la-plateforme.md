# ADR-0026 : Une seule veille, un seul écran, une seule sonnerie

Date : 2 janvier 2027. Statut : Proposée. Prolonge les ADR-0010 (la surveillance du site) et 0021 (les alertes).

## Ce qu'on veut
Toutes les alertes au même endroit, gratuitement : les pannes, les erreurs, les coûts. Ne jamais être réveillé pour rien.

## Décision
- **Un écran** : Pilotage, page « La plateforme ». Sept questions (elle répond, elle est rapide, les e-mails arrivent, les CV se fabriquent, les données suivent, les fichiers sont sains, le budget tient), le coût du mois, qui utilise le plus, l'historique.
- **Une sonnerie** : ilert, réservée à ce qui bloque des gens. Tout le reste est une notification de l'administration, entre 8 h et 21 h, et une ligne dans « À traiter ».
- **Des règles écrites et testées** (`api/src/veille.mts`), pas d'IA. Un minimum de monde avant de conclure, deux contrôles d'accord avant de déranger, deux contrôles calmes avant de dire que c'est fini.
- **On lit les mesures qu'Amazon tient déjà, gratuitement.** Aucune mesure à nous, donc aucune cardinalité à payer. Un contrôle toutes les dix minutes, environ 45 lectures (`GetMetricStatistics`) : moins de 210 000 par mois, sur le million offert. `GetMetricData` est exclu : il est payant dès la première lecture.
- **Le coût est calculé en direct**, aux prix publics de Paris relevés le 2 janvier 2027, sans retirer les quantités offertes. C'est une estimation haute, disponible tout de suite. La vraie facture arrive avec un jour de retard : l'alerte de budget d'Amazon, à créer dans le compte de gestion, reste le second garde-fou.
- Une veille muette depuis 25 minutes n'est jamais présentée comme une bonne nouvelle.

## Options écartées
- **Datadog** : l'offre gratuite vise des serveurs (cinq, un jour d'historique). Nous n'avons que des fonctions, facturées à part, et chaque mesure personnalisée compte. Très bon outil pour une équipe qui a des serveurs et des dizaines de services ; ici, il ferait payer ce qu'on lit gratuitement.
- **Grafana Cloud** : l'offre gratuite est large (10 000 séries, 50 Go de journaux, 14 jours). Elle nous donnerait des graphiques à construire et un endroit de plus à ouvrir. C'est le premier choix si un jour cet écran ne suffit plus.
- **Alarmes CloudWatch pour tout** : une alarme par question, chacune avec son e-mail. C'est exactement l'éparpillement qu'on veut éviter.

## À faire
- Production : la variable `VEILLE`, le droit `cloudwatch:GetMetricStatistics`, et l'adresse des Coulisses parmi celles qui réveillent, en Terraform.
- Brancher `sonner` sur ilert en production : aujourd'hui, seule la surveillance du site y est reliée.
- PostHog et Cloudflare ont leurs propres limites gratuites : à ajouter si on s'en approche.
