# La surveillance de la production (ADR-0010) : une fonction par minute, sa petite mémoire, et rien d'autre.
# Elle n'a aucun droit sur la table de la plateforme : elle regarde le service de l'extérieur, comme un visiteur.

data "aws_caller_identity" "courant" {}

locals {
  nom        = "${var.prefixe}horsfiltre-surveillance"
  compte     = data.aws_caller_identity.courant.account_id
  parametres = concat([var.param_cle_alarme, var.param_cle_battement], var.cloudflare != null ? [var.cloudflare.param_jeton] : [])
}

# Deux lignes : la panne en cours s'il y en a une, puis le dernier passage et les vingt dernières pannes. Aucune donnée personnelle.
resource "aws_dynamodb_table" "etat" {
  name         = local.nom
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }
}

resource "aws_cloudwatch_log_group" "surveillance" {
  name              = "/aws/lambda/${local.nom}"
  retention_in_days = var.retention_journaux_jours
}

resource "aws_iam_role" "surveillance" {
  name = local.nom

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "surveillance" {
  name = "acces-minimal"
  role = aws_iam_role.surveillance.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Journaux", Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.surveillance.arn}:*" },
      { Sid = "Etat", Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"], Resource = aws_dynamodb_table.etat.arn },
      { Sid = "Secrets", Effect = "Allow", Action = ["ssm:GetParameters"], Resource = [for p in local.parametres : "arn:aws:ssm:${var.region}:${local.compte}:parameter${p}"] },
      {
        Sid    = "Envoyer"
        Effect = "Allow"
        Action = ["ses:SendRawEmail"]
        Resource = [
          "arn:aws:ses:${var.region}:${local.compte}:identity/${var.courriel.domaine}",
          "arn:aws:ses:${var.region}:${local.compte}:configuration-set/${var.courriel.ensemble}",
        ]
        Condition = { StringEquals = { "ses:FromAddress" = var.courriel.expediteur } }
      },
    ]
  })
}

resource "aws_lambda_function" "surveillance" {
  function_name = local.nom
  role          = aws_iam_role.surveillance.arn

  runtime       = "nodejs22.x"
  architectures = ["arm64"]
  handler       = "index.handler"

  filename         = var.archive
  source_code_hash = filebase64sha256(var.archive)
  memory_size      = 256
  # Trois essais de six secondes, deux pauses de huit, puis les appels qui réparent ou réveillent.
  timeout = 90

  environment {
    variables = merge({
      MODE                   = var.mode
      URL_SITE               = var.url_site
      URL_API                = var.url_api
      TABLE_ETAT             = aws_dynamodb_table.etat.name
      EXPEDITEUR             = var.courriel.expediteur
      ENSEMBLE_CONFIGURATION = var.courriel.ensemble
      DESTINATAIRE           = var.courriel.destinataire
      PARAM_CLE_ALARME       = var.param_cle_alarme
      PARAM_CLE_BATTEMENT    = var.param_cle_battement
      }, var.cloudflare != null ? {
      CLOUDFLARE_COMPTE      = var.cloudflare.compte
      CLOUDFLARE_PROJET      = var.cloudflare.projet
      PARAM_JETON_CLOUDFLARE = var.cloudflare.param_jeton
    } : {})
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.surveillance.name
  }

  depends_on = [aws_iam_role_policy.surveillance]
}

# Un passage raté n'est pas rejoué : le suivant arrive dans la minute.
resource "aws_lambda_function_event_invoke_config" "surveillance" {
  function_name                = aws_lambda_function.surveillance.function_name
  maximum_retry_attempts       = 0
  maximum_event_age_in_seconds = 60
}

resource "aws_cloudwatch_event_rule" "surveillance" {
  name                = local.nom
  description         = "Vérifie le site, la réservation et l'API une fois par minute."
  schedule_expression = "rate(1 minute)"
}

resource "aws_cloudwatch_event_target" "surveillance" {
  rule = aws_cloudwatch_event_rule.surveillance.name
  arn  = aws_lambda_function.surveillance.arn
}

resource "aws_lambda_permission" "surveillance" {
  statement_id  = "AutoriserEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.surveillance.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.surveillance.arn
}

# Qui surveille la surveillance ? Le battement d'ilert réveille ; cet e-mail dit pourquoi.
resource "aws_cloudwatch_metric_alarm" "erreurs" {
  alarm_name          = "${local.nom}-erreurs"
  alarm_description   = "La surveillance elle-même a échoué."
  namespace           = "AWS/Lambda"
  metric_name         = "Errors"
  dimensions          = { FunctionName = aws_lambda_function.surveillance.function_name }
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.courriel.arn_alertes]
}
