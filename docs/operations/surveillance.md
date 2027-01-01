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

## Arrêter la surveillance

`aws events disable-rule`, comme à l'étape 4, **et** mettre le battement en pause dans ilert, sinon il sonnera.
