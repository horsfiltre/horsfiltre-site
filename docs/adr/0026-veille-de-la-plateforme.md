# ADR-0026 : Une seule veille, un seul écran, une seule sonnerie

Date : 2 janvier 2027. Statut : Proposée. Prolonge les ADR-0010 (la surveillance du site) et 0021 (les alertes).

## Ce qu'on veut
Toutes les alertes au même endroit, gratuitement : les pannes, les erreurs, les coûts. Ne jamais être réveillé pour rien.

## Décision
- **Un écran** : Pilotage, page « La plateforme ». Huit questions quand tout est installé (elle répond, elle est rapide, les e-mails arrivent, les CV se fabriquent, les alertes partent, les données suivent, les fichiers sont sains, le budget tient), le coût du mois, qui utilise le plus, l'historique.
- **Une sonnerie** : ilert, réservée à ce qui bloque des gens. Tout le reste est une notification de l'administration, entre 8 h et 21 h, et une ligne dans « À traiter ».
- **Des règles écrites et testées** (`api/src/veille.mts`), pas d'IA. Un minimum de monde avant de conclure, deux contrôles d'accord avant de déranger, deux contrôles calmes avant de dire que c'est fini.
- **On lit les mesures qu'Amazon tient déjà, gratuitement.** Aucune mesure à nous, donc aucune cardinalité à payer. Un contrôle toutes les dix minutes, 60 lectures au plus avec quatre fonctions (`GetMetricStatistics`) : moins de 300 000 par mois, sur le million offert. `GetMetricData` est exclu : il est payant dès la première lecture.
- **Le coût est calculé en direct**, aux prix publics de Paris relevés le 2 janvier 2027, sans retirer les quantités offertes. C'est une estimation haute, disponible tout de suite. La vraie facture arrive avec un jour de retard : l'alerte de budget d'Amazon, à créer dans le compte de gestion, reste le second garde-fou.
- Une veille muette depuis 25 minutes n'est jamais présentée comme une bonne nouvelle.

## La sonnerie
- **Un client ilert** (`api/src/ilert.mts`), partagé avec la surveillance du site. Une clé d'alerte par source : `horsfiltre-production`, `horsfiltre-plateforme`, et une troisième pour les essais. Seule `horsfiltre-alertes` a la clé d'intégration, lue dans SSM par `PARAM_ALARME`.
- **L'état dit ce qui doit sonner, une seconde ligne dit ce qui sonne vraiment.** À chaque passage, on remet les deux d'accord. Un appel refusé n'est donc jamais noté comme fait, et repart cinq minutes plus tard, pour l'alarme comme pour sa fin.
- **Un seul appel, même à deux.** Le passage réserve l'appel avant de le faire. S'il meurt en route, la réservation tombe après deux minutes. Si la mémoire est en panne, on sonne quand même : un second appel sur une alerte ouverte s'y ajoute sans relancer l'alerte ([documentation d'ilert](https://docs.ilert.com/alerting/understanding-event-flows), lue le 2 janvier 2027).
- **Se taire demande une preuve.** Deux contrôles calmes, et un état lisible. Une mesure en panne n'arrête rien.
- **La veille passe en premier** dans chaque passage : une base de données en panne n'empêche plus de sonner.
- **L'écran lit `sonne` dans l'état écrit par les alertes**, seules à savoir si la clé se lit. Il ne le croit plus au bout de 25 minutes (`peutSonner`).

## Qui prévient si la veille s'arrête
La surveillance du site, qui tourne à part, chaque minute. À la fin d'un passage complet, `horsfiltre-alertes` laisse une date dans la table de la surveillance (ligne `alertes`) ; si cette date a plus de 25 minutes, la surveillance envoie un e-mail (`api/src/guet.mts`). Dans ce sens, et pas dans l'autre : la surveillance n'a toujours aucun droit sur les données (ADR-0010). Un e-mail et pas une sonnerie : personne n'est bloqué. Un second battement ilert ferait sonner, et l'offre gratuite n'en compte qu'un.

## Options écartées
- **Datadog** : l'offre gratuite vise des serveurs (cinq, un jour d'historique). Nous n'avons que des fonctions, facturées à part, et chaque mesure personnalisée compte. Très bon outil pour une équipe qui a des serveurs et des dizaines de services ; ici, il ferait payer ce qu'on lit gratuitement.
- **Grafana Cloud** : l'offre gratuite est large (10 000 séries, 50 Go de journaux, 14 jours). Elle nous donnerait des graphiques à construire et un endroit de plus à ouvrir. C'est le premier choix si un jour cet écran ne suffit plus.
- **Alarmes CloudWatch pour tout** : une alarme par question, chacune avec son e-mail. C'est exactement l'éparpillement qu'on veut éviter.

## À faire
- Production : les variables et les droits en Terraform, puis l'essai de sonnerie (docs/operations/surveillance.md, étape 7).
- L'adresse des Coulisses parmi celles que la surveillance du site vérifie.
- L'écran : `GET /v1/admin/veille` doit rendre `sonne` par `peutSonner`.
- PostHog et Cloudflare ont leurs propres limites gratuites : à ajouter si on s'en approche.
