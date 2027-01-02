# Effacer un candidat

À faire quand une personne le demande, ou quand l'équipe le décide. C'est définitif. La CNIL demande de répondre dans le mois.

## Avant
1. Vérifiez que la demande vient bien de cette personne : elle écrit depuis l'adresse de son dossier, ou vous le confirme de vive voix.
2. Gardez ce que la loi oblige à garder (une facture, par exemple), ailleurs que dans Les Coulisses.
3. Ouvrez « Mes stickers » : si l'on reconnaît la personne sur l'un d'eux, choisissez « Effacer aussi » à l'étape suivante.

## Le geste
1. **Candidats**, sa fiche, tout en bas : **Effacer son dossier**.
2. Lisez ce qui disparaît. Dites qui le demande. Écrivez son prénom. **Effacer pour toujours**.
3. Laissez la page ouverte, une minute environ pour un petit dossier. Si le réseau coupe, touchez **Reprendre**. Si la page se ferme, rouvrez la fiche, ou la liste des candidats au bout de cinq minutes : le travail reprend.
4. « C'est effacé. » : notez le numéro du reçu dans votre réponse à la personne.

## Après
- **Vos e-mails** : cherchez son prénom et son adresse dans la boîte de l'équipe, et effacez les messages. La plateforme ne peut pas le faire.
- **Sa réservation** : si le reçu dit « Gardée jusqu'au… », elle est encore là. Si la personne a demandé l'effacement, prévenez un développeur : elle doit partir aussi.
- **Le second contrôle** se fait quand quelqu'un ouvre la liste des candidats, une heure plus tard ou après. Le reçu, sous « Les dossiers effacés », passe à « Fait ».
- **Les sauvegardes** gardent une copie 35 jours. Dites-le dans votre réponse.

## Si ça bloque
| Ce que vous voyez | Ce que ça veut dire |
| --- | --- |
| « Ses fichiers ne sont pas joignables » | Le coffre n'est pas branché. Rien n'est effacé. Prévenez un développeur |
| En pause, encore et encore | Un droit manque sans doute (voir l'ADR-0029). L'accès de la personne est déjà fermé |
| « Ce dossier a été effacé » en rouvrant un accès | Normal. Si la personne revient, elle réserve un nouvel échange |

## Après une restauration de sauvegarde (développeur)
Une sauvegarde ramène les personnes effacées depuis. Avant de remettre la table en service :
1. Dans l'ancienne table, lisez la partition `EFFACEMENTS` : ce sont les numéros des dossiers effacés depuis 36 jours. Table perdue : cherchez `effacement_demande` dans les journaux, qui ne remontent qu'à 30 jours.
2. Dans la table restaurée, chaque dossier qui existe encore est à effacer de nouveau depuis l'administration.

Cette procédure n'a pas encore été essayée sur une vraie restauration.
