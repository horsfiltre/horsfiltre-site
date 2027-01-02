# Installer Les Coulisses en production

Le pourquoi est dans l'ADR-0027. Ici, les gestes, dans l'ordre. Aucun ne demande de savoir programmer. Les commandes se tapent dans **PowerShell**, sous Windows 10.

À la fin, Les Coulisses fonctionnent sur `coulisses.horsfiltre.fr`, mais **restent fermées** : seules les personnes autorisées dans Cloudflare Access voient la page.

**La règle d'or** : à chaque étape, « Attendu » dit ce que vous devez voir. Si vous voyez autre chose, arrêtez-vous et montrez l'écran à Claude. Ne sautez aucune étape.

Les noms des menus d'Amazon et de Cloudflare changent parfois un peu. Le nom anglais est entre parenthèses quand il aide.

## Étape 1 : préparer

À faire avant tout le reste. Rien ici ne touche au site.

### 1.1 Ouvrir une session

```powershell
aws sso login --profile horsfiltre-prod
$env:AWS_PROFILE = "horsfiltre-prod"
aws sts get-caller-identity --query Account --output text
```

Attendu : `452473973922`. C'est le compte de production. Gardez cette fenêtre ouverte pour la suite.

### 1.2 Combien de demandes en même temps ?

```powershell
aws lambda get-account-settings --region eu-west-3 --query AccountLimit.ConcurrentExecutions
```

Attendu : `1000`. Un compte récent affiche souvent moins. Dans ce cas, demandez plus, c'est gratuit :

1. Console AWS, région **Europe (Paris)** en haut à droite. Dans la recherche : **Service Quotas**.
2. **Services AWS**, puis **AWS Lambda**, puis **Concurrent executions** (exécutions simultanées).
3. **Demander une augmentation** (Request increase), valeur `1000`, envoyer.

Amazon répond par e-mail, parfois après plusieurs jours. Vous pouvez installer sans attendre, **mais pas ouvrir aux candidats** : Les Coulisses et la réservation se partagent ce nombre.

### 1.3 Les e-mails partent-ils vers tout le monde ?

```powershell
aws sesv2 get-account --region eu-west-3 --query ProductionAccessEnabled
```

Attendu : `true`. Si c'est `false`, aucun candidat ne recevrait son code : voir `ses-sortie-mode-essai.md`, et s'arrêter là.

### 1.4 Les clés déjà rangées

```powershell
aws ssm describe-parameters --region eu-west-3 --query "Parameters[?starts_with(Name,'/horsfiltre/prod/')].Name" --output table
```

Attendu, au moins : `jeton-secret`, `turnstile-secret`, `ilert-alarme`, `ilert-battement`, `posthog-lecture`. S'il en manque une, voir `PRODUCTION.md` (les deux premières) ou `surveillance.md`. Cette commande montre les noms, jamais les valeurs.

### 1.5 La clé KLIPY (facultative)

Elle ouvre l'onglet « Tendances » des GIF. Sans elle, l'onglet n'existe pas et tout le reste marche. Elle peut se ranger plus tard : l'application la voit en cinq minutes.

```powershell
$s = Read-Host "Clé KLIPY" -AsSecureString
$clair = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
aws ssm put-parameter --name /horsfiltre/prod/klipy --type SecureString --value $clair --region eu-west-3
Remove-Variable s, clair
```

Attendu : `"Version": 1`.

### 1.6 L'alerte de budget d'Amazon

La plateforme estime son coût, mais seule l'alerte d'Amazon lit la vraie facture. Elle se crée dans le compte de gestion `horsfiltre-org`, et dans aucun autre : **Facturation et gestion des coûts** (Billing), **Budgets**. Si le budget de 1 $ de `aws-organisation.md` existe déjà, gardez-le et ajoutez-en un second de 5 $.

### 1.7 La page, et sa porte

Dans Cloudflare, **avant** de fusionner quoi que ce soit. L'ordre compte : la porte d'abord, l'adresse ensuite.

1. Créer le projet, dans PowerShell, depuis le dossier du site :

```powershell
npx.cmd wrangler login
npx.cmd wrangler pages project create horsfiltre-coulisses --production-branch=main
```

2. **Zero Trust**, **Access**, **Applications**, **Ajouter une application**, **Auto-hébergée** :
   - domaines : `coulisses.horsfiltre.fr` **et** `horsfiltre-coulisses.pages.dev` ;
   - une politique « Autoriser », avec les adresses e-mail de l'équipe, et elles seules ;
   - connexion par code envoyé par e-mail.
3. **Workers et Pages**, `horsfiltre-coulisses`, **Domaines personnalisés** : ajouter `coulisses.horsfiltre.fr`.

Attendu : en navigation privée, `https://coulisses.horsfiltre.fr` demande un code. S'il montre autre chose, la porte n'est pas fermée : ne continuez pas.

## Étape 2 : mettre le code en place, éteint

1. Fusionner les pull requests des Coulisses, comme d'habitude. Dans `production.tf`, `coulisses_installees` vaut encore `false`.
2. GitHub, **Actions**, **Infrastructure**, **Run workflow**, action **plan**. Approuver.

Attendu : seulement des lignes « modifier », sur des fonctions (`aws_lambda_function`), parce que leur code est neuf. **Aucune ligne « ajouter », aucune ligne « SUPPRIMER ».**

3. Noter l'empreinte affichée. **Run workflow** à nouveau, action **appliquer**, avec l'empreinte. Approuver.
4. Ouvrir `https://horsfiltre.fr/reserver/` et `https://admin.horsfiltre.fr` : tout marche comme avant.

## Étape 3 : allumer

**Prévenez les associés** : dès que l'installation est finie, la veille de la plateforme peut faire sonner les téléphones si des gens sont bloqués, même si la surveillance du site est encore en observation.

1. Une pull request qui change **une seule ligne** de `infra/terraform/environnements/prod/production.tf`, dans la variable `coulisses_installees` : `default = false` devient `default = true`. La relire, la fusionner.
2. **Actions**, **Infrastructure**, **Run workflow**, action **plan**. Approuver.

Attendu :

| Ligne | Combien |
|---|---|
| « ajouter » sur `module.coulisses[0]` | 26 |
| « ajouter » sur `module.api`, avec le mot `coulisses` | 9 |
| « ajouter » sur `module.moteur_cv[0]` | voir la documentation du moteur |
| « modifier » sur `module.api.aws_apigatewayv2_route.administration[…]` (`target`) | 5 |
| « modifier » sur `module.api.aws_apigatewayv2_stage.defaut` (`route_settings`) | 1 |
| « SUPPRIMER » | **0** |

3. Noter l'empreinte, puis **appliquer**, comme à l'étape 2.

Attendu : `Apply complete!`, sans le mot « destroyed » suivi d'un autre chiffre que 0. L'administration reste utilisable pendant l'opération.

**Si l'application s'arrête sur `aws_guardduty_malware_protection_plan`** : Amazon n'a pas encore fini de faire connaître le nouveau rôle. Rien n'est cassé. Attendre cinq minutes, refaire **plan** (il ne reste que quelques ajouts, nouvelle empreinte), puis **appliquer**.

Ne remettez **jamais** la ligne à `false` : cela demanderait d'effacer les fichiers et les comptes des candidats. Terraform refuse. Pour revenir en arrière, voir plus bas.

## Étape 4 : vérifier, sans candidat

```powershell
function Code($methode, $url, $origine) { curl.exe -s -o NUL -w "%{http_code}\n" -X $methode -H "Origin: $origine" -H "Access-Control-Request-Method: GET" $url }
Code GET https://api.horsfiltre.fr/v1/creneaux https://horsfiltre.fr
Code GET https://api.horsfiltre.fr/v1/admin/veille https://admin.horsfiltre.fr
Code GET https://api.horsfiltre.fr/v1/coulisses/moi https://coulisses.horsfiltre.fr
Code OPTIONS https://api.horsfiltre.fr/v1/coulisses/moi https://coulisses.horsfiltre.fr
Code OPTIONS https://api.horsfiltre.fr/v1/coulisses/moi https://exemple.fr
Code GET https://horsfiltre-coffre-452473973922.s3.eu-west-3.amazonaws.com/ https://exemple.fr
```

Attendu, dans cet ordre :

| Réponse | Ce qu'elle prouve |
|---|---|
| `200` | La réservation marche |
| `401` | L'administration demande toujours de se connecter |
| `401` | Les Coulisses répondent, et demandent de se connecter (`404` : elles ne sont pas installées ; `500` : il manque une clé) |
| `204` | La page des candidats peut parler à l'API |
| `403` | Une autre page ne le peut pas |
| `403` | Le coffre est fermé |

Puis, dans la console AWS, région **Europe (Paris)** :

1. **S3**, `horsfiltre-coffre-452473973922`, **Autorisations** : « Bloquer tous les accès publics » est **Activé**. **Propriétés** : la gestion des versions est **Désactivée** (c'est voulu).
2. **GuardDuty**, **Protection contre les logiciels malveillants pour S3** (Malware Protection for S3) : le coffre est **Actif**. S'il est en **Avertissement** ou en **Erreur**, aucun document ne s'ouvrira : montrer l'écran à Claude. Si Amazon propose d'activer GuardDuty tout entier, refuser : c'est un autre service, payant, dont on n'a pas besoin.
3. Dix minutes après l'installation, dans l'administration, **Pilotage**, **La plateforme** : un contrôle récent est affiché.

## Étape 5 : essayer la sonnerie

Suivre `surveillance.md`, **étape 7**. Ne pas s'appuyer sur la veille tant que l'iPhone n'a pas sonné.

## Étape 6 : un vrai essai, avec vous

Dans l'administration, créer un candidat d'essai **avec votre propre adresse e-mail**, et l'inviter. Jamais celle d'un vrai candidat.

Sur l'iPhone, ouvrir le lien, passer la porte de Cloudflare, puis vérifier une chose à la fois :

- [ ] le code arrive par e-mail en moins d'une minute, et fonctionne ;
- [ ] l'ajout de la clé d'accès (Face ID), puis une nouvelle connexion avec elle ;
- [ ] un vocal, une photo, une vidéo, dans les deux sens ;
- [ ] un PDF : il attend quelques instants, puis s'ouvre ;
- [ ] un CV se fabrique ;
- [ ] une alerte arrive sur le téléphone ;
- [ ] dans l'administration : réservations, créneaux et Pilotage marchent comme avant ;
- [ ] effacer le candidat d'essai : sa fiche disparaît, et le reçu s'affiche.

Tant qu'une case est vide, Les Coulisses restent fermées.

## Revenir en arrière, en urgence

À faire **seulement si l'administration ne marche plus** après l'étape 3. Ces commandes la renvoient vers l'ancienne fonction, en quelques secondes. Rien n'est effacé : les fichiers et les comptes restent. Pendant ce temps, les fiches des candidats ne répondent plus dans l'administration.

```powershell
$api = aws apigatewayv2 get-apis --region eu-west-3 --query "Items[?Name=='horsfiltre-api'].ApiId" --output text
$ancienne = aws apigatewayv2 get-integrations --api-id $api --region eu-west-3 --query "Items[?contains(IntegrationUri,'function:horsfiltre-api/')].IntegrationId" --output text
$routes = (aws apigatewayv2 get-routes --api-id $api --region eu-west-3 --query "Items[?contains(RouteKey,'/v1/admin/')].RouteId" --output text) -split '\s+'
"$api | $ancienne | $($routes.Count) routes"
```

Attendu : un identifiant, un identifiant, `5 routes`. Sinon, s'arrêter. Puis :

```powershell
foreach ($r in $routes) { aws apigatewayv2 update-route --api-id $api --route-id $r --target "integrations/$ancienne" --region eu-west-3 --query "[RouteKey,AuthorizationType]" --output text }
```

Attendu : cinq lignes, qui finissent toutes par `JWT`.

Prévenir Claude ensuite : **la prochaine installation par GitHub remettrait la nouvelle fonction**. Ne rien appliquer avant la correction.

Pour arrêter seulement les alertes : `aws events disable-rule --name horsfiltre-alertes --region eu-west-3`. La surveillance enverra un e-mail au bout de 25 minutes, c'est normal. Pour les remettre : la même commande avec `enable-rule`.

## Retirer Les Coulisses pour de bon

Cela **efface** tous les fichiers et tous les comptes des candidats. Ce n'est pas une urgence, et cela ne passe pas par GitHub, qui refuse toute suppression. À préparer avec Claude, dans une pull request à part. À ne pas oublier ce jour-là : supprimer la ligne `alertes` de la table `horsfiltre-surveillance`, sinon la surveillance écrira que les alertes ne passent plus. Console AWS, **DynamoDB**, **Explorer les éléments** (Explore items), `horsfiltre-surveillance`, cocher la ligne `alertes` et elle seule, **Actions**, **Supprimer les éléments**.

## Ce que cela coûte sans personne

Presque rien : chaque ressource se paie à l'usage, aucune n'a d'abonnement. Seules les alertes tournent toutes seules, environ 8 700 fois par mois, bien en dessous de ce qu'Amazon offre.
