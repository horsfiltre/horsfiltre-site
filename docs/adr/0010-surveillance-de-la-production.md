# ADR-0010 — Surveiller la production, et ne réveiller quelqu'un que si c'est utile

Statut : proposée
Date : 2027-01-01

## Contexte

Aujourd'hui, une panne du site ou de la réservation ne prévient personne : seuls les e-mails en échec ont une alarme. L'équipe veut être réveillée pour une panne majeure, à toute heure, sauf si elle se règle toute seule. La solution doit être gratuite, ou presque.

## Décision

- **Une fonction, une fois par minute**, dans `horsfiltre-prod`, sans aucun droit sur la table de la plateforme. Elle ouvre le site, la page de réservation et la liste des créneaux, comme un visiteur. Trois essais ratés dans la même minute font une panne.
- **Le retour à la version d'avant**, par l'API de Cloudflare Pages, seulement si la dernière mise en ligne date de moins de 30 minutes, et jamais deux fois en 24 heures. Il ne touche ni l'API, ni les données.
- **L'alarme : ilert**, offre gratuite. Elle sonne si le retour ne suffit pas en deux minutes, ou si la panne a une autre cause.
- **Le battement** : la fonction signale à ilert qu'elle tourne. Si elle s'arrête, ou si une alarme n'a pas pu partir, c'est ce silence qui réveille.
- **Deux modes.** « observation » raconte par e-mail ce qui se serait passé. « actif » agit. On commence par deux jours d'observation.
- **Personne d'autre ne modifie la production seul**, IA comprise : elle peut lire les journaux et préparer une correction, qui passe par une pull request.

## Options écartées

- Better Stack : l'appel téléphonique demande un abonnement. Pushover : pas d'appel, et une licence à acheter.
- CloudWatch Synthetics : facturé à chaque passage, pour un besoin que trois requêtes couvrent.

## Conséquences

- La fonction et l'API partagent la même région AWS. Une panne de la région arrête les deux : le battement manquant réveille alors l'équipe.
- Trois secrets de plus, créés à la main dans le magasin de paramètres. Celui de Cloudflare a le droit de modifier les projets Pages du compte : c'est le plus sensible, et il est facultatif.
- L'offre gratuite d'ilert s'arrête à 100 SMS ou appels par mois, et compte un seul battement.
- Après un retour automatique, `main` contient toujours le défaut : la prochaine mise en ligne doit le corriger.
