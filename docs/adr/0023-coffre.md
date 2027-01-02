# ADR-0023 : Le coffre des vocaux, des photos et des documents

Date : 2 janvier 2027. Statut : Proposée. Complète l'ADR-0022.

## Décision
- **Un espace S3 privé à Paris.** Aucun accès public, HTTPS obligatoire, chiffré. Le fichier va du téléphone au coffre par une adresse signée, sans traverser l'API ; Amazon refuse pendant l'envoi ce qui dépasse la taille permise (voix 12 Mo, photo 6 Mo, document 15 Mo).
- **Une entrée, puis une place.** Le fichier arrive dans `depot/`. Le serveur lit ses premiers octets, décide de son vrai type, puis le copie ailleurs sous un nom tiré au hasard. Ce qui a été vérifié ne peut plus être remplacé. L'entrée se vide seule au bout d'un jour.
- **Un antivirus pour les documents** : GuardDuty Malware Protection for S3, sur `document/` seulement. Tant qu'il n'a pas répondu, le document ne s'ouvre pas. Dangereux ou impossible à vérifier : il est effacé.
- **Les photos sont refaites par le téléphone** : 1 600 px au plus, sans le lieu de prise de vue. Le serveur vérifie que c'est bien une image.
- **Lire** : une adresse valable une heure, demandée à l'API, qui vérifie la session.
- **Supprimer un message efface son fichier.**
- **Limites** : 80 fichiers par jour pour un candidat, 200 pour l'équipe sur un dossier.
- **Pas de transcription dans la conversation** : un vocal s'écoute. Un seul lecteur, hors de la page : un message qui arrive ne coupe jamais l'écoute.

## À faire avant l'ouverture
- Durée de conservation : à décider.
- Effacer tout un candidat doit aussi vider ses fichiers du coffre.
- L'infrastructure est dans le gabarit d'essai : la réécrire en Terraform.
- Alerte de budget : à créer depuis le compte de gestion, seul autorisé.
- Un fichier pas encore parti est perdu si la page se ferme ; un texte, lui, est gardé.
