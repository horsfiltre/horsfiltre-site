# La surveillance et l'alarme

Le pourquoi est dans l'ADR-0010. Ici, le pas à pas, sous Windows (PowerShell). Aucun secret ne s'écrit dans un fichier, un commit ou une conversation.

## 1. Le compte ilert (gratuit)

1. Créer un compte sur `ilert.com`, offre **Free**, et choisir l'hébergement européen s'il est proposé.
2. Installer l'application ilert sur l'iPhone, s'y connecter, et **autoriser les alertes critiques** quand l'iPhone le demande.
3. Dans ses réglages de notification, pour la priorité haute : notification de l'application tout de suite, puis appel téléphonique après deux minutes.
4. Créer une source d'alertes de type **API**, nommée « Production ». Noter sa clé d'intégration.
5. Créer un moniteur de **battement** (heartbeat), intervalle **5 minutes**, relié à la même source. Noter sa clé : c'est la fin de son adresse.

## Depuis un téléphone, sans ordinateur (remplace les étapes 2 et 3)

1. GitHub, dépôt `horsfiltre-site`, Settings, Environments, `production`, « Add environment secret » : `ILERT_CLE_ALARME`, puis `ILERT_CLE_BATTEMENT`.
2. Actions, « Infrastructure », « Run workflow », action **plan**. Approuver. Relire la liste et noter l'empreinte.
3. « Run workflow » à nouveau, action **appliquer**, avec l'empreinte. Approuver.

Le premier passage de la surveillance s'affiche à la fin : `{"action":"rien"}`.

4. **Retirer les deux secrets de GitHub.** Ils sont maintenant chiffrés dans AWS, et les installations suivantes n'en ont plus besoin.

## 2. Ranger les deux clés

```powershell
aws sso login --profile horsfiltre-prod
$env:AWS_PROFILE = "horsfiltre-prod"

function Ranger($nom, $invite) {
  $s = Read-Host $invite -AsSecureString
  $clair = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
  aws ssm put-parameter --name $nom --type SecureString --value $clair --region eu-west-3
}
Ranger "/horsfiltre/prod/ilert-alarme" "Clé de la source d'alertes"
Ranger "/horsfiltre/prod/ilert-battement" "Clé du battement"
```

## 3. Mettre en place, en observation

```powershell
git switch main; git pull
npm.cmd ci --ignore-scripts
npm.cmd run construire:api
cd infra\terraform\environnements\prod
terraform init
terraform validate
terraform plan -out prod.tfplan
```

Attendu : **10 ajouts**, tous dans `module.surveillance`, **0 destruction**. Une modification des trois fonctions de `module.api` est possible si leur code a changé depuis la dernière mise en place. Dans tout autre cas, ne pas appliquer.

```powershell
terraform apply "prod.tfplan"
aws lambda invoke --function-name horsfiltre-surveillance --region eu-west-3 reponse.json; Get-Content reponse.json; Remove-Item reponse.json
```

Attendu : `{"action":"rien"}`, et le battement passe au vert dans ilert. Si un e-mail « [Observation] Panne » arrive alors que le site marche, c'est sans doute Cloudflare qui arrête la fonction : ne pas passer en actif, et regarder le motif dans l'e-mail.

## 4. Essayer l'alarme pour de vrai

Avec le téléphone en silencieux et en Ne pas déranger :

```powershell
aws events disable-rule --name horsfiltre-surveillance --region eu-west-3
```

Sans battement, l'iPhone doit sonner au bout de cinq minutes environ. Remettre aussitôt :

```powershell
aws events enable-rule --name horsfiltre-surveillance --region eu-west-3
```

L'alerte se ferme seule au battement suivant. **Ne pas s'appuyer sur l'alarme tant que cet essai n'a pas sonné.**

## 5. Passer en actif

Après deux jours sans fausse alerte : dans `production.tf`, `mode_surveillance = "actif"`, par une pull request, puis l'étape 3 à nouveau. Attendu : 1 modification.

## 6. Le retour automatique (facultatif)

1. Dans Cloudflare, Mon profil, Jetons d'API : créer un jeton personnalisé avec **un seul droit**, Compte, Cloudflare Pages, Modifier, limité au compte de Hors Filtre.
2. `Ranger "/horsfiltre/prod/cloudflare-retour" "Jeton Cloudflare"`
3. Remplir `cloudflare` dans `production.tf`, puis l'étape 3.

## 7. La veille de la plateforme (ADR-0026)

La surveillance regarde le site de l'extérieur. La veille, elle, lit les mesures d'Amazon depuis la fonction `horsfiltre-alertes`. Les deux sonnent sur la même ligne ilert, avec la même clé d'intégration, mais chacune a son alerte : en fermer une ne ferme pas l'autre.

| Ce qui arrive | Ce qui se passe |
|---|---|
| Des gens sont bloqués : sur un quart d'heure, au moins 5 demandes échouent, et 30 % du total | Le téléphone sonne, jour et nuit |
| Deux contrôles de suite sans gravité | L'alarme s'arrête toute seule, en général une demi-heure après la panne |
| ilert ne répond pas | Nouvel essai à chaque passage, toutes les cinq minutes |
| Les mesures d'Amazon ne se lisent plus, trois fois de suite | Une notification, de jour. Une alarme en cours continue |
| La fonction des alertes ne finit plus aucun passage depuis 25 minutes | La surveillance envoie un e-mail, puis un autre quand c'est revenu |

**À savoir avant d'installer** : la veille n'a pas de mode « observation ». Dès que `horsfiltre-alertes` tourne avec `PARAM_ALARME`, elle peut sonner, même si la surveillance du site est encore en observation.

### Essayer la sonnerie, sans panne

À faire une fois après l'installation, puis après chaque changement de clé ou de téléphone. L'essai ouvre une alerte à part : il ne peut pas fermer une vraie alarme. Prévenir les autres associés avant.

1. Mettre l'iPhone en silencieux et en Ne pas déranger.
2. Lancer l'alarme :

```powershell
aws sso login --profile horsfiltre-prod
$env:AWS_PROFILE = "horsfiltre-prod"

Set-Content essai.json '{"essai":"sonnerie"}' -Encoding ascii
aws lambda invoke --function-name horsfiltre-alertes --region eu-west-3 --payload fileb://essai.json reponse.json
Get-Content reponse.json
```

Attendu : `{"essai":"ilert a accepté l’alarme"}` (l'accent peut s'afficher mal dans PowerShell), puis l'iPhone sonne avec « Hors Filtre : essai de l’alarme ».

3. L'arrêter, sans toucher au téléphone :

```powershell
Set-Content essai.json '{"essai":"fin"}' -Encoding ascii
aws lambda invoke --function-name horsfiltre-alertes --region eu-west-3 --payload fileb://essai.json reponse.json
Get-Content reponse.json
Remove-Item essai.json, reponse.json
```

Attendu : `{"essai":"terminé"}`, et l'alerte passe à « résolue » dans ilert.

Si ça ne marche pas :

- `PARAM_ALARME` manquante : la fonction n'a pas la variable. Revoir l'installation.
- `clé absente ou illisible` : le paramètre n'existe pas, contient un espace, ou la fonction n'a pas le droit de le lire. Attendre cinq minutes après une correction : la clé est gardée en mémoire.
- `code 400`, `401` ou `404` : ilert refuse la demande. Vérifier la clé de la source d'alertes.
- ilert a accepté, mais rien ne sonne : regarder dans ilert si l'alerte existe. Si oui, le réglage est dans le téléphone (étape 1). Si non, vérifier que la source est active et que sa priorité est haute.

**Ne pas s'appuyer sur la veille tant que cet essai n'a pas sonné.** Il prouve la clé, le réseau et le téléphone. La décision de sonner, elle, est couverte par les tests (`api/test/veille-sonnerie.test.mts`).

### Essayer l'e-mail « Les alertes ne passent plus » (facultatif)

Pendant cet essai, aucune alerte ne part, ni vers l'équipe, ni vers les candidats : choisir une heure calme.

```powershell
aws events disable-rule --name horsfiltre-alertes --region eu-west-3
```

Attendre 30 minutes : un e-mail arrive, un seul. Remettre **aussitôt** :

```powershell
aws events enable-rule --name horsfiltre-alertes --region eu-west-3
```

Un second e-mail annonce le retour, dans les cinq à dix minutes.

## Arrêter la surveillance

`aws events disable-rule`, comme à l'étape 4, **et** mettre le battement en pause dans ilert, sinon il sonnera.
