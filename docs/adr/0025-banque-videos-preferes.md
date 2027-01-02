# ADR-0025 : La banque publique, les vidéos, et les préférés d'abord

Date : 2 janvier 2027. Statut : Proposée. Complète les ADR-0022 à 0024.

## La banque publique : KLIPY
- **Le téléphone l'appelle lui-même**, comme elle l'exige : aucun passage par notre serveur, aucune image recopiée, l'ordre des résultats reste le sien, et le champ dit « Search KLIPY ». Ses contenus ne se mélangent pas aux stickers personnels.
- **Aucun identifiant ne lui est envoyé.** Elle voit les mots cherchés et l'adresse du téléphone, y compris de celui qui reçoit : à écrire dans les pages légales.
- **La clé se dépose dans Parameter Store** (`PARAM_BANQUE`), relue toutes les cinq minutes. Sans clé, l'onglet « Tendances » n'existe pas. Elle part au téléphone : ce n'est pas un secret.
- Le serveur n'accepte d'un message que des adresses `https` de `klipy.com` : personne ne peut faire charger autre chose au téléphone de l'autre.
- **Aucune mémoire de ses contenus pour l'instant.** Ses conditions (23 juin 2026) interdisent d'en faire une collection. La ligne « Vous les utilisez » est écrite mais éteinte des deux côtés (`BANQUE_RETENIR`, `RANG_PERSONNEL`), jusqu'à son accord écrit. La mention « Powered by KLIPY » est visible dans l'onglet.
- Un extrait tourne sans bruit ; le son vient quand on le touche, un seul à la fois. On peut signaler un contenu.

## Les vidéos
- Envoyées telles quelles, 200 Mo au plus, lues en grand avec les commandes du téléphone.
- Le lieu et l'appareil sont effacés avant l'envoi : les boîtes qui les portent sont renommées sans changer de taille. Vérifié : image et son identiques, octet pour octet.

## Les préférés d'abord
`api/src/coulisses/preferes.mts`, une seule règle pour les stickers personnels et ceux de la banque :
- deux mémoires qui s'effacent seules, l'une de moitié en 4 jours, l'autre de moitié en 60 jours ;
- une rafale (moins de dix minutes) ne compte presque pas ; servir dans une autre discussion compte une fois et demie ;
- un préféré a servi à deux moments différents au moins ; huit places, puis tous les autres, le plus récent devant ;
- rien ne change de place pendant que la liste est ouverte.

L'équipe a une seule mémoire pour tous ses candidats, chaque candidat a la sienne. On garde deux nombres par sticker, pas l'historique des envois.

## À vérifier
- Avec la vraie clé : la forme des réponses (lue dans des bibliothèques publiques, pas encore reçue), le français, le filtre de contenu, et si la ligne « Vous les utilisez » leur convient.
- Sur un vrai iPhone : l'envoi et la lecture d'une vidéo.
- La politique de sécurité de production devra ouvrir `https://*.klipy.com` (images, médias) et `https://api.klipy.com`.
