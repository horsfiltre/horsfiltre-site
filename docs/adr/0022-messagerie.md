# ADR-0022 : La messagerie, d'abord les mots

Date : 1er janvier 2027. Statut : Proposée.

## Contexte
Le candidat et son accompagnant s'écrivent pendant des mois. L'échange doit être aussi vivant que sur les messageries qu'ils utilisent déjà.

## Décision
- **Un seul écran pour les deux côtés** : `conversation.js`, `conversation.css` et `emojis.js` sont les mêmes fichiers dans les Coulisses et l'administration. Un test refuse qu'ils diffèrent.
- **Le direct sans connexion permanente** : la conversation ouverte demande `/direct` toutes les 3 secondes, puis toutes les 12 après deux minutes sans geste, et jamais quand la page est cachée. Le serveur lit trois petites fiches ; il ne relit les messages que si le repère `fil` a changé. Une connexion WebSocket reste possible plus tard, sans changer l'écran.
- **Un message ne se perd pas et n'arrive pas deux fois** : il attend dans la mémoire de l'appareil avec un numéro d'envoi. Le serveur reconnaît ce numéro, et finit le travail s'il a été coupé au milieu.
- **Supprimer efface vraiment** : le texte disparaît de la base. Une réponse ne garde que le numéro du message cité.
- **Garder est personnel** : l'autre ne le voit pas. L'ambiance reste sur l'appareil.
- **Emojis** : ceux du téléphone, avec les mots français d'emojibase-data 17.0.0 (MIT), chargés à l'ouverture du panneau. Aucune image, aucun service extérieur.

## Conséquences
- Aucune ressource AWS nouvelle pour cette étape.
- Photos, fichiers, messages vocaux et stickers viennent ensuite : ils demandent un espace de fichiers, une analyse antivirus et un accord sur le coût.
