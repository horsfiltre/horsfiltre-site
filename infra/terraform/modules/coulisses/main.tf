# Les Coulisses (ADR-0018 et 0027) : la fonction des candidats et de l'administration, et celle des alertes.
# La réservation publique garde sa propre fonction, qui n'a aucun droit sur ce qui est créé ici.

data "aws_caller_identity" "courant" {}

# Combien de demandes Amazon accepte en même temps, toutes fonctions confondues. Un compte récent en a beaucoup moins que 1 000.
data "aws_servicequotas_service_quota" "executions" {
  service_code = "lambda"
  quota_name   = "Concurrent executions"
}

# La mémoire du moteur, pour calculer son coût : lue chez Amazon, pas recopiée. Par son ARN, inconnu avant la création : à la
# première installation, la lecture attend donc que le moteur existe.
data "aws_lambda_function" "moteur" {
  function_name = var.moteur.arn
}

locals {
  nom         = "${var.prefixe}horsfiltre-coulisses"
  nom_alertes = "${var.prefixe}horsfiltre-alertes"
  compte      = data.aws_caller_identity.courant.account_id
  memoire_mo  = 512

  parametre = { for cle, nom in var.parametres : cle => "arn:aws:ssm:${var.region}:${local.compte}:parameter${nom}" }
  arn_ses   = [for r in ["identity/${var.courriel.domaine}", "configuration-set/${var.courriel.ensemble}"] : "arn:aws:ses:${var.region}:${local.compte}:${r}"]
  # Le même nom que dans le module surveillance, qui possède cette table.
  arn_surveillance = "arn:aws:dynamodb:${var.region}:${local.compte}:table/${var.observation.table_surveillance}"

  # Ce que la veille mesure (ADR-0026 ; forme exacte : `Cibles`, api/src/veille-aws.mts). Les noms des deux fonctions d'ici viennent
  # des `locals`, pas des ressources : une fonction qui citerait sa propre ressource ferait un cycle.
  veille = {
    fonctions = [
      { cle = "api", nom = var.api.fonction, go = var.api.memoire_mo / 1024 },
      { cle = "coulisses", nom = local.nom, go = local.memoire_mo / 1024 },
      { cle = "alertes", nom = local.nom_alertes, go = local.memoire_mo / 1024 },
      { cle = "moteur", nom = var.moteur.nom, go = data.aws_lambda_function.moteur.memory_size / 1024 },
    ]
    api       = [var.api.id]
    table     = var.table.nom
    index     = var.table.index
    ensemble  = var.courriel.ensemble
    seau      = aws_s3_bucket.coffre.bucket
    antivirus = aws_guardduty_malware_protection_plan.documents.id
    budget    = var.budget_mensuel
    limite    = data.aws_servicequotas_service_quota.executions.value
  }

  variables_communes = {
    TABLE_NAME              = var.table.nom
    ORIGINES_PUBLIQUES      = join(",", var.origines_publiques)
    ORIGINES_ADMINISTRATION = join(",", var.origines_administration)
    PARAM_SECRET_JETON      = var.parametres.jeton
    PARAM_SECRET_TURNSTILE  = var.parametres.turnstile
    TURNSTILE_HOTES         = join(",", var.hotes_turnstile)
    EXPEDITEUR              = var.courriel.expediteur
    ENSEMBLE_CONFIGURATION  = var.courriel.ensemble
    COPIE_INTERNE           = var.courriel.copie_interne
    URL_SITE                = var.courriel.url_site
    COULISSES_POOL          = aws_cognito_user_pool.candidats.id
    COULISSES_CLIENT        = aws_cognito_user_pool_client.coulisses.id
    COULISSES_URL           = var.url_coulisses
    TABLE_SURVEILLANCE      = var.observation.table_surveillance
    VEILLE                  = jsonencode(local.veille)
  }

  # Les droits que les deux fonctions partagent, et qu'elles utilisent toutes les deux.
  droits_communs = [
    {
      # Les transactions n'ont pas d'action propre : elles s'appuient sur ces cinq-là.
      Sid      = "Table"
      Effect   = "Allow"
      Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem", "dynamodb:Query"]
      Resource = [var.table.arn, "${var.table.arn}/index/*"]
    },
    # `ses:SendRawEmail`, et non `ses:SendEmail` : voir modules/api/courriel.tf.
    { Sid = "Envoyer", Effect = "Allow", Action = ["ses:SendRawEmail"], Resource = local.arn_ses, Condition = { StringEquals = { "ses:FromAddress" = var.courriel.expediteur } } },
  ]
}

data "aws_iam_policy_document" "approbation_lambda" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# ---------------------------------------------------------------------------------------------- les candidats et l'administration

resource "aws_cloudwatch_log_group" "coulisses" {
  name              = "/aws/lambda/${local.nom}"
  retention_in_days = var.retention_journaux_jours
}

resource "aws_iam_role" "coulisses" {
  name               = local.nom
  assume_role_policy = data.aws_iam_policy_document.approbation_lambda.json
}

resource "aws_iam_role_policy" "coulisses" {
  name = "acces-minimal"
  role = aws_iam_role.coulisses.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      { Sid = "Journaux", Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.coulisses.arn}:*" },
      { Sid = "Secrets", Effect = "Allow", Action = ["ssm:GetParameters"], Resource = [local.parametre.jeton, local.parametre.turnstile, local.parametre.banque] },
      # Pilotage (ADR-0015) : lire la mesure d'audience et la mémoire de la surveillance.
      { Sid = "CleDeMesure", Effect = "Allow", Action = ["ssm:GetParameter"], Resource = ["arn:aws:ssm:${var.region}:${local.compte}:parameter${var.observation.param_cle_mesure}"] },
      { Sid = "MemoireDeSurveillance", Effect = "Allow", Action = ["dynamodb:GetItem"], Resource = [local.arn_surveillance] },
      # Inviter, suspendre, rouvrir, effacer. Se connecter ne demande aucun droit : Cognito vérifie alors le code ou la clé d'accès.
      { Sid = "ComptesDesCandidats", Effect = "Allow", Action = ["cognito-idp:AdminCreateUser", "cognito-idp:AdminDeleteUser", "cognito-idp:AdminDisableUser", "cognito-idp:AdminEnableUser"], Resource = [aws_cognito_user_pool.candidats.arn] },
      { Sid = "FabriquerUnCv", Effect = "Allow", Action = ["lambda:InvokeFunction"], Resource = [var.moteur.arn] },
      { Sid = "Fichiers", Effect = "Allow", Action = ["s3:PutObject", "s3:GetObject", "s3:GetObjectTagging", "s3:DeleteObject"], Resource = [for r in local.rayons : "${aws_s3_bucket.coffre.arn}/${r}/*"] },
      # Effacer un candidat vide ses dossiers : il faut pouvoir les lister. Et sans ce droit, Amazon répond « interdit » au lieu de « absent » pour un fichier qui n'est pas arrivé, et le code ne peut plus distinguer.
      { Sid = "ListerLeCoffre", Effect = "Allow", Action = ["s3:ListBucket"], Resource = [aws_s3_bucket.coffre.arn] },
    ], local.droits_communs)
  })
}

resource "aws_lambda_function" "coulisses" {
  function_name = local.nom
  role          = aws_iam_role.coulisses.arn

  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "index.handler"

  filename         = var.archive
  source_code_hash = filebase64sha256(var.archive)
  memory_size      = local.memoire_mo
  # La passerelle coupe à 30 secondes. Fabriquer un CV est le seul geste qui s'en approche.
  timeout = 29

  environment {
    variables = merge(local.variables_communes, {
      COULISSES_MOTEUR   = var.moteur.nom
      COULISSES_COFFRE   = aws_s3_bucket.coffre.bucket
      PARAM_BANQUE       = var.parametres.banque
      PARAM_CLE_MESURE   = var.observation.param_cle_mesure
      PROJET_MESURE      = var.observation.projet_mesure
      URL_ADMINISTRATION = var.observation.url_administration
    })
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.coulisses.name
  }

  depends_on = [aws_iam_role_policy.coulisses]
}

# Annuler un échange depuis l'administration écrit au candidat depuis cette fonction. Le même mot, la même mesure : l'alarme qui
# existe déjà (« un e-mail n'est pas parti ») continue de tout voir, sans en ajouter une.
resource "aws_cloudwatch_log_metric_filter" "courriel_echec" {
  name           = "${local.nom}-courriel-echec"
  log_group_name = aws_cloudwatch_log_group.coulisses.name
  pattern        = "\"courriel_echec\""

  metric_transformation {
    name      = var.api.metrique
    namespace = var.api.espace
    value     = "1"
  }
}

# ---------------------------------------------------------------------------------------------- les alertes (toutes les 5 minutes)

resource "aws_cloudwatch_log_group" "alertes" {
  name              = "/aws/lambda/${local.nom_alertes}"
  retention_in_days = var.retention_journaux_jours
}

resource "aws_iam_role" "alertes" {
  name               = local.nom_alertes
  assume_role_policy = data.aws_iam_policy_document.approbation_lambda.json
}

# Ni fichiers, ni moteur, ni comptes : un passage lit la table, prévient, et regarde les mesures d'Amazon. Elle seule a la clé qui réveille.
resource "aws_iam_role_policy" "alertes" {
  name = "acces-minimal"
  role = aws_iam_role.alertes.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat([
      { Sid = "Journaux", Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.alertes.arn}:*" },
      { Sid = "Secrets", Effect = "Allow", Action = ["ssm:GetParameters"], Resource = [local.parametre.jeton, local.parametre.turnstile, local.parametre.alarme] },
      # Le seul « * » du module : Amazon ne sait pas limiter cette lecture à une ressource. Des nombres, jamais un contenu.
      { Sid = "MesuresDAmazon", Effect = "Allow", Action = ["cloudwatch:GetMetricStatistics"], Resource = "*" },
      {
        # Laisser la date du dernier passage là où la surveillance, qui tourne à part, la relit. Une seule ligne, et aucune lecture.
        Sid      = "DireQuOnEstPasse"
        Effect   = "Allow"
        Action   = ["dynamodb:UpdateItem"]
        Resource = [local.arn_surveillance]
        Condition = {
          "ForAllValues:StringEquals" = { "dynamodb:LeadingKeys" = ["alertes"] }
          Null                        = { "dynamodb:LeadingKeys" = "false" }
        }
      },
    ], local.droits_communs)
  })
}

resource "aws_lambda_function" "alertes" {
  function_name = local.nom_alertes
  role          = aws_iam_role.alertes.arn

  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "index.handlerAlertes"

  filename         = var.archive
  source_code_hash = filebase64sha256(var.archive)
  memory_size      = local.memoire_mo
  # Personne n'attend derrière un écran : de quoi faire le tour de tous les candidats, et finir bien avant le passage suivant.
  timeout = 120

  environment {
    variables = merge(local.variables_communes, { PARAM_ALARME = var.parametres.alarme })
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.alertes.name
  }

  depends_on = [aws_iam_role_policy.alertes]
}

# Un passage raté n'est pas rejoué : le suivant arrive dans les cinq minutes et reprend ce qui manque.
resource "aws_lambda_function_event_invoke_config" "alertes" {
  function_name                = aws_lambda_function.alertes.function_name
  maximum_retry_attempts       = 0
  maximum_event_age_in_seconds = 240
}

resource "aws_cloudwatch_event_rule" "alertes" {
  name                = local.nom_alertes
  description         = "Les alertes des Coulisses, toutes les cinq minutes."
  schedule_expression = "rate(5 minutes)"
}

resource "aws_cloudwatch_event_target" "alertes" {
  rule = aws_cloudwatch_event_rule.alertes.name
  arn  = aws_lambda_function.alertes.arn

  # Si Amazon n'arrive pas à remettre l'appel : un seul autre essai, et plus rien quand le passage suivant est dû.
  retry_policy {
    maximum_retry_attempts       = 1
    maximum_event_age_in_seconds = 240
  }

  depends_on = [aws_lambda_permission.alertes, aws_lambda_function_event_invoke_config.alertes]
}

resource "aws_lambda_permission" "alertes" {
  statement_id  = "AutoriserEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.alertes.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.alertes.arn
}
