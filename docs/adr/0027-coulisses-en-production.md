# ADR-0027 : Les Coulisses en production

Date : 2 janvier 2027. Statut : Proposée. Complète les ADR-0005, 0018, 0019, 0021, 0023 et 0026.

## Ce qu'on veut
Installer Les Coulisses dans `horsfiltre-prod` sans rien changer pour le visiteur qui réserve, et sans les ouvrir : elles restent derrière Cloudflare Access tant que l'équipe ne décide pas le contraire.

## Décision

### Un interrupteur, et un seul
`coulisses_installees`, dans `production.tf`. Éteint, rien n'existe et rien ne change. Allumé, tout se crée, et l'administration passe sur la nouvelle fonction. Il ne revient jamais en arrière : Terraform refuse d'effacer les fichiers et les comptes. Le retour d'urgence change cinq routes à la main, sans rien supprimer (voir le pas à pas).

### Trois fonctions, trois niveaux de droits
| Fonction | Qui l'appelle | Ce qu'elle peut toucher en plus de la table et des e-mails |
|---|---|---|
| `horsfiltre-api` | Tout le monde | Rien de neuf : elle ne change pas |
| `horsfiltre-coulisses` | Les candidats et l'équipe | Les fichiers, les comptes des candidats, le moteur de CV, la mesure d'audience |
| `horsfiltre-alertes` | Une horloge, toutes les cinq minutes | Les mesures d'Amazon, la clé qui réveille, une ligne chez la surveillance |

Une attaque réussie sur la page de réservation n'ouvre donc aucun fichier. Elle atteindrait la table, que les trois partagent : c'est la limite de ce choix.

Le seul « * » est la lecture des mesures (`cloudwatch:GetMetricStatistics`) : Amazon ne sait pas la limiter à une ressource. Ce sont des nombres, jamais un contenu.

### La passerelle
- Les routes des Coulisses n'ont pas de vérification de jeton à la passerelle : c'est notre session que la fonction contrôle. Celles de l'administration gardent la leur, à l'identique.
- Les limites de la réservation ne bougent pas (2 par seconde, rafale de 5), ni celles des routes publiques (20 et 40).
- Les Coulisses et l'administration ont les leurs : 50 par seconde et rafale de 100 sur chaque route, parce qu'une page envoie une dizaine de demandes d'un coup.
- Demander un code et l'essayer : 5 par seconde, rafale de 10. Ces limites valent pour tout le monde à la fois ; plus bas, un seul robot fermerait la porte à tous. Le vrai frein est dans l'API : cinq essais par code, huit codes par jour et par personne, soixante essais par jour et par connexion.

### Le coffre, sans versions
S3 peut garder une copie cachée de chaque fichier supprimé. **On ne l'active pas.** Supprimer un message efface son fichier, et un candidat qui demande l'effacement doit l'obtenir : une copie cachée rendrait cette phrase fausse.

Le prix de ce choix : une suppression par erreur ne se rattrape pas. Ce qui le rend acceptable :
- le code n'écrase jamais un fichier rangé, chaque clé est tirée au hasard ;
- la fonction ne peut pas supprimer le coffre, seulement des fichiers, dans sept dossiers nommés ;
- un plan Terraform qui voudrait effacer le coffre échoue.

Options écartées : des versions gardées quelques jours (l'effacement serait différé, et il faudrait le dire au candidat) ; une copie dans un autre compte (même défaut, en plus cher).

À savoir : la table, elle, garde 35 jours de sauvegardes. Un texte effacé y reste restaurable jusque-là. C'est à écrire dans les pages légales.

Le coffre est privé, chiffré par Amazon (AES-256), refuse tout ce qui n'est pas en HTTPS, et n'accepte d'être appelé que par les pages `coulisses.horsfiltre.fr` et `admin.horsfiltre.fr`. L'entrée `depot/` se vide en un jour.

### L'antivirus
- GuardDuty Malware Protection for S3, sur `document/` seulement. Son rôle ne peut ouvrir que ce dossier.
- Seul notre compte peut le faire agir (`aws:SourceAccount`). `aws:SourceArn` n'est pas ajouté : la documentation d'Amazon ne le décrit pas pour ce service, et l'adresse du plan n'existe pas encore au moment où le rôle est vérifié.
- On n'interdit pas, dans le coffre lui-même, de lire un document pas encore analysé : l'API relit ses premiers octets en cas de coupure, et cette règle la casserait. C'est l'API qui refuse de donner l'adresse.

### Les comptes des candidats
- Un pool Cognito à eux, sans inscription libre, sans mot de passe utilisable et sans « mot de passe oublié ».
- Les clés d'accès sont liées à `coulisses.horsfiltre.fr`, et non à `horsfiltre.fr` : elles ne répondent ni sur le site public, ni sur l'administration. Amazon accepte un nom qui n'est pas le sien quand l'application a sa propre page de connexion, ce qui est notre cas. **Ce nom ne doit plus changer** : chacun devrait recréer sa clé. Il remplace l'hypothèse de l'ADR-0018.
- Les codes partent de `contact@horsfiltre.fr`. Quinze minutes pour s'en servir, comme le prévoit déjà l'API ; Cognito en laisse trois par défaut.

### Aucune alarme de plus
L'ADR-0026 veut un seul endroit. La veille mesure les quatre fonctions, et la surveillance du site écrit si les alertes se taisent. On n'ajoute donc aucune alarme CloudWatch. Un e-mail d'annulation qui n'est pas parti depuis la nouvelle fonction rejoint l'alarme qui existait déjà.

La limite de demandes simultanées du compte est lue chez Amazon à chaque plan, jamais recopiée.

## Conséquences
- Tant que le compte a une petite limite de demandes simultanées, les quatre fonctions se la partagent : une foule dans Les Coulisses pourrait gêner la réservation. À relever avant d'ouvrir. On ne réserve rien à une fonction, car Amazon exige d'en laisser 100 libres.
- Cloudflare Access garde la page, pas l'API. Ce qui protège l'API est la session : sans invitation de l'équipe, aucune adresse n'entre.
- L'e-mail du code a le texte par défaut de Cognito. Amazon ne permet de le réécrire que si la double authentification est au moins facultative dans le pool : pas essayé, donc pas fait. À reprendre avant d'ouvrir, c'est le premier e-mail que voit un candidat qui entre.
- La surveillance du site ne vérifie pas encore l'adresse des Coulisses : ses cibles sont écrites dans son code. Derrière Access, elle ne verrait de toute façon que la page de connexion de Cloudflare.

## Comment c'est vérifié
`infra/terraform/environnements/prod/tests/` : huit essais, sans compte ni réseau. Éteint, les onze routes d'aujourd'hui et leurs limites sont les mêmes. Allumé, chaque droit est comparé mot pour mot. Ils prouvent ce que Terraform demanderait, pas ce qu'Amazon acceptera : cela, seule l'installation le montre.
