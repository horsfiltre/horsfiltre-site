# ADR-0029 : Effacer un candidat, et pouvoir le prouver

Date : 2 janvier 2027. Statut : Proposée. Complète les ADR-0018, 0021, 0023 et 0024.

## Ce qu'on veut
Quand l'équipe efface un candidat, tout ce qui le concerne disparaît, même si une panne coupe le travail, et un reçu le prouve sans rien dire de lui.

## Décision
- **Deux temps.** On ferme : dossier verrouillé, sessions supprimées, compte Cognito supprimé. Puis on efface par lots de trois secondes, parce qu'une fonction n'en a que 29. L'écran rappelle la même adresse jusqu'à la fin.
- **Un billet, écrit avant le premier geste.** Il dit où l'on en est. Coupé n'importe où, l'effacement reprend. Un effacement abandonné se termine au prochain affichage de la liste des candidats.
- **On vide des endroits entiers, on ne tient pas de liste par module.** Un module ajouté demain est vidé sans une ligne de plus.
- **Ce qui demande un droit d'Amazon passe d'abord.** Si le droit de supprimer le compte manque, rien n'est détruit.
- **Deux contrôles.** Le premier attend 35 secondes après la fermeture, car une requête déjà partie peut encore écrire, puis refouille chaque endroit. Sans « rien », pas de reçu. Le second passe 65 minutes après la demande : une place d'envoi dans le coffre vaut une heure.
- **Un reçu** : numéro, dates, origine de la demande (la personne ou l'équipe), compte de l'équipe (identifiant opaque), nombre de lignes et de fichiers, résultat des contrôles.
- **Le numéro du dossier, seul, reste 36 jours** dans le billet. Si l'on restaure une sauvegarde, c'est lui qui dit qui effacer de nouveau.

## Inventaire, lu dans le code
| Où | Ce qui s'y trouve | Ce qui se passe |
| --- | --- | --- |
| `CAND#<id>` | profil, candidatures, offres imprimées, CV (codes, PDF, vignettes), entretiens, rendez-vous, parcours et paiement, messages et réactions, compteurs d'usage, ses stickers et préférés, appareils et alertes connues, renvois de session | Vidé. Le profil, qui porte le verrou, part en dernier |
| `SESSION#<empreinte>` | la session, et le jeton Cognito | Effacé, retrouvé par son renvoi |
| `DEFI#<empreinte>` | l'adresse, pendant une connexion | Effacé. Son numéro est désormais noté sous l'adresse ; avant, rien ne permettait de le retrouver |
| `CANDMAIL#<empreinte>`, `CANDIDATS` | les deux index | Effacés |
| `COMMUN`, stickers et GIF de l'équipe | une marque de huit signes par discussion | La marque est retirée, le sticker reste |
| `EQUIPE`, alertes déjà connues | le numéro du dossier | Retiré |
| Créneaux | le numéro du dossier sur ses heures | Heures rendues, numéro retiré |
| Coffre : `voix`, `photo`, `document`, `sticker`, `video`, `depot`, `collection` | ses fichiers, sous `<dossier>/<id>/` | Vidés par liste, pas par références : un fichier orphelin part aussi |
| Cognito | le compte et ses clés d'accès | Supprimé |
| Navigateur de l'équipe | des brouillons, dans l'onglet | Effacés dans l'onglet qui a servi |

### Ce qui ne part pas avec ce geste
| Où | Pourquoi, et jusqu'à quand |
| --- | --- |
| `RESA#<id>`, `RAPPEL#<id>` : premier échange (prénom, adresse, motivation) | Le stockage ne sait pas encore supprimer une réservation. Elle suit sa règle, 12 mois après l'échange. Dès que `Stockage.supprimerReservation` existe, elle part avec le reste, sans autre changement. L'écran et le reçu disent lequel des deux cas s'applique |
| `INJOIGNABLE#<empreinte>` | 12 mois. L'empreinte seule, pour ne plus écrire à une adresse qui refuse |
| `PLACE#…`, `QUOTA#…` | 45 jours et 9 jours. Des empreintes, des nombres et le numéro du dossier, sans nom |
| Journaux | 30 jours dans la configuration d'essai. Le numéro du dossier, jamais un nom |
| Sauvegardes DynamoDB | **35 jours.** La restauration à un instant donné garde l'état d'avant ; elle ne s'édite pas |
| E-mails de l'équipe | Copies de réservation et alertes par e-mail portent le prénom : à effacer à la main |
| Stickers de la collection de l'équipe | Voir ci-dessous |
| Appareils du candidat | Les Coulisses effacent leur mémoire locale à la prochaine ouverture, quand la session est refusée |

## Les stickers partagés
L'ADR-0024 dit qu'un sticker gardé est une copie, et qu'il appartient à celui qui l'a gardé. On n'y touche donc pas par défaut. Mais un sticker se fait à partir d'une photo, et peut montrer un visage : l'écran compte ceux qui viennent de cette personne et propose de les effacer de la collection de l'équipe. Les copies déjà envoyées à d'autres candidats restent dans leurs conversations.

## Le test qui garde tout cela vrai
`api/test/effacement.test.mts` fait vivre une personne complète, efface, puis cherche son numéro, son adresse, son prénom et ses empreintes partout.
- Une écriture ajoutée à un module et absente du test le fait échouer.
- Une donnée rangée hors du tiroir est vue.
- Le travail est coupé à chaque écriture, l'une après l'autre : le résultat est toujours le même.

## Durée de conservation : à décider par l'équipe
Rien n'est automatique. L'effacement automatique n'est pas préparé : la base ne note pas la fin d'un accompagnement, et effacer sur une date devinée serait pire qu'attendre.

- **Option A : 12 mois après la fin de l'accompagnement** (recommandée). C'est déjà ce que disent `docs/brief/conformite.md` et `dossier-de-marque.md`. Il faut ajouter une date de fin, posée par l'équipe.
- **Option B : 2 ans après le dernier contact.** C'est le repère de la CNIL pour un candidat non retenu par un recruteur. Il aide quelqu'un qui revient, mais garde plus longtemps, et il faudrait corriger le brief.

Hors Filtre n'est pas un recruteur : la CNIL ne donne pas, dans les pages lues, de durée pour un service d'accompagnement. Les deux options sont donc des choix à justifier. Dans les deux cas, mieux vaut une ligne dans « À traiter » qu'un effacement sans personne. Les pièces comptables suivent leurs propres obligations et ne doivent pas dépendre des Coulisses.

Sources, consultées le 2 janvier 2027 :
- CNIL, [Les durées de conservation des données](https://www.cnil.fr/fr/passer-laction/les-durees-de-conservation-des-donnees), 2 avril 2026 : la durée se fixe selon l'objectif ; 2 ans au plus pour un candidat non retenu.
- CNIL, [Référentiel des durées de conservation, ressources humaines](https://www.cnil.fr/sites/default/files/2026-04/referentiel_durees_de_conservation_gestion_des_ressources_humaines.pdf), mis à jour le 20 mai 2026 : vivier de candidats, jusqu'à 2 ans après le dernier contact.
- CNIL, [Le droit à l'effacement](https://www.cnil.fr/fr/comprendre-mes-droits/le-droit-leffacement-supprimer-vos-donnees-en-ligne), 24 mai 2018 : un mois au plus pour répondre, trois si la demande est complexe, et des exceptions (obligation légale, défense en justice).

## Mise en ligne : à ne pas oublier
- Droits de `horsfiltre-coulisses` : `cognito-idp:AdminDeleteUser` sur le pool des candidats ; `s3:ListBucket` sur le coffre ; `s3:DeleteObject` sur les sept dossiers de l'inventaire. Aucun nouveau droit DynamoDB.
- **Le coffre ne doit pas être versionné** : sinon, supprimer un fichier en garderait une copie cachée.
