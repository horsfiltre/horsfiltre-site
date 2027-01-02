# Les droits et les réglages exacts du module, sans compte ni réseau. Une permission de plus ou de moins fait échouer l'essai : c'est voulu.
# Chaque essai porte sur le module seul ; il vit ici pour n'avoir qu'un dossier à initialiser (voir coulisses.tftest.hcl).

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_data "aws_servicequotas_service_quota" {
    defaults = { value = 10 }
  }
  mock_data "aws_lambda_function" {
    defaults = { memory_size = 2048 }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::111122223333:role/essai" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { arn = "arn:aws:lambda:eu-west-3:111122223333:function:essai" }
  }
  mock_resource "aws_cloudwatch_event_rule" {
    defaults = { arn = "arn:aws:events:eu-west-3:111122223333:rule/essai" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:journaux" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::coffre" }
  }
  mock_resource "aws_cognito_user_pool" {
    defaults = { id = "pool", arn = "arn:aws:cognito-idp:eu-west-3:111122223333:userpool/pool" }
  }
}

variables {
  archive                 = "tests/droits.tftest.hcl" # n'importe quel fichier : seule son empreinte est lue
  table                   = { nom = "table", arn = "arn:table", index = ["GSI2"] }
  api                     = { id = "passerelle", fonction = "horsfiltre-api", memoire_mo = 256, metrique = "CourrielsEnEchec", espace = "Horsfiltre/horsfiltre-api" }
  moteur                  = { nom = "moteur", arn = "arn:moteur" }
  url_coulisses           = "https://coulisses.exemple.fr"
  origines_publiques      = ["https://exemple.fr"]
  origines_administration = ["https://admin.exemple.fr"]
  hotes_turnstile         = ["exemple.fr"]
  parametres              = { jeton = "/p/jeton", turnstile = "/p/turnstile", banque = "/p/banque", alarme = "/p/alarme" }
  courriel                = { expediteur = "contact@exemple.fr", nom = "Exemple", domaine = "exemple.fr", ensemble = "ensemble", copie_interne = "contact@exemple.fr", url_site = "https://exemple.fr" }
  observation             = { param_cle_mesure = "/p/mesure", projet_mesure = "1", table_surveillance = "surveillance", url_administration = "https://admin.exemple.fr" }
}

run "droits_de_la_fonction" {
  module {
    source = "../../modules/coulisses"
  }

  assert {
    condition = jsonencode({ for s in jsondecode(aws_iam_role_policy.coulisses.policy).Statement : s.Sid => [sort(flatten([s.Action])), sort(flatten([s.Resource]))] }) == jsonencode({
      Journaux              = [["logs:CreateLogStream", "logs:PutLogEvents"], ["arn:aws:logs:journaux:*"]]
      Table                 = [["dynamodb:DeleteItem", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query", "dynamodb:UpdateItem"], ["arn:table", "arn:table/index/*"]]
      Envoyer               = [["ses:SendRawEmail"], ["arn:aws:ses:eu-west-3:111122223333:configuration-set/ensemble", "arn:aws:ses:eu-west-3:111122223333:identity/exemple.fr"]]
      Secrets               = [["ssm:GetParameters"], [for p in ["banque", "jeton", "turnstile"] : "arn:aws:ssm:eu-west-3:111122223333:parameter/p/${p}"]]
      CleDeMesure           = [["ssm:GetParameter"], ["arn:aws:ssm:eu-west-3:111122223333:parameter/p/mesure"]]
      MemoireDeSurveillance = [["dynamodb:GetItem"], ["arn:aws:dynamodb:eu-west-3:111122223333:table/surveillance"]]
      ComptesDesCandidats   = [["cognito-idp:AdminCreateUser", "cognito-idp:AdminDeleteUser", "cognito-idp:AdminDisableUser", "cognito-idp:AdminEnableUser"], ["arn:aws:cognito-idp:eu-west-3:111122223333:userpool/pool"]]
      FabriquerUnCv         = [["lambda:InvokeFunction"], ["arn:moteur"]]
      Fichiers              = [["s3:DeleteObject", "s3:GetObject", "s3:GetObjectTagging", "s3:PutObject"], [for r in ["collection", "depot", "document", "photo", "sticker", "video", "voix"] : "arn:aws:s3:::coffre/${r}/*"]]
      ListerLeCoffre        = [["s3:ListBucket"], ["arn:aws:s3:::coffre"]]
    })
    error_message = "Les droits de la fonction des Coulisses ont changé."
  }
  assert {
    condition     = alltrue([for s in jsondecode(aws_iam_role_policy.coulisses.policy).Statement : !contains(flatten([s.Resource]), "*") && alltrue([for a in flatten([s.Action]) : !strcontains(a, "*")]) && s.Effect == "Allow"])
    error_message = "Aucun « * » ne doit ouvrir une action ou toutes les ressources."
  }
  assert {
    condition     = !strcontains(aws_iam_role_policy.coulisses.policy, "/p/alarme") && !contains(keys(aws_lambda_function.coulisses.environment[0].variables), "PARAM_ALARME")
    error_message = "La clé qui réveille n'appartient qu'aux alertes."
  }
  assert {
    condition     = aws_lambda_function.coulisses.runtime == "nodejs22.x" && aws_lambda_function.coulisses.architectures == tolist(["arm64"]) && aws_lambda_function.coulisses.memory_size == 512 && aws_lambda_function.coulisses.timeout == 29 && aws_lambda_function.coulisses.handler == "index.handler"
    error_message = "Les réglages de la fonction des Coulisses ont changé."
  }
  assert {
    condition     = aws_cloudwatch_log_group.coulisses.retention_in_days == 30 && aws_cloudwatch_log_group.alertes.retention_in_days == 30
    error_message = "Les journaux se gardent 30 jours."
  }
}

run "droits_des_alertes" {
  module {
    source = "../../modules/coulisses"
  }

  assert {
    condition = jsonencode({ for s in jsondecode(aws_iam_role_policy.alertes.policy).Statement : s.Sid => [sort(flatten([s.Action])), sort(flatten([s.Resource]))] }) == jsonencode({
      Journaux         = [["logs:CreateLogStream", "logs:PutLogEvents"], ["arn:aws:logs:journaux:*"]]
      Table            = [["dynamodb:DeleteItem", "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:Query", "dynamodb:UpdateItem"], ["arn:table", "arn:table/index/*"]]
      Envoyer          = [["ses:SendRawEmail"], ["arn:aws:ses:eu-west-3:111122223333:configuration-set/ensemble", "arn:aws:ses:eu-west-3:111122223333:identity/exemple.fr"]]
      Secrets          = [["ssm:GetParameters"], [for p in ["alarme", "jeton", "turnstile"] : "arn:aws:ssm:eu-west-3:111122223333:parameter/p/${p}"]]
      MesuresDAmazon   = [["cloudwatch:GetMetricStatistics"], ["*"]]
      DireQuOnEstPasse = [["dynamodb:UpdateItem"], ["arn:aws:dynamodb:eu-west-3:111122223333:table/surveillance"]]
    })
    error_message = "Les droits de la fonction des alertes ont changé."
  }
  assert {
    condition     = one([for s in jsondecode(aws_iam_role_policy.alertes.policy).Statement : s.Condition["ForAllValues:StringEquals"]["dynamodb:LeadingKeys"] if s.Sid == "DireQuOnEstPasse"]) == ["alertes"]
    error_message = "Dans la mémoire de la surveillance, les alertes ne touchent qu'à leur ligne."
  }
  assert {
    condition     = aws_lambda_function.alertes.handler == "index.handlerAlertes" && aws_lambda_function.alertes.environment[0].variables.PARAM_ALARME == "/p/alarme" && length(setintersection(keys(aws_lambda_function.alertes.environment[0].variables), ["COULISSES_COFFRE", "COULISSES_MOTEUR", "PARAM_BANQUE"])) == 0
    error_message = "Les alertes n'ont ni les fichiers, ni le moteur, ni la banque."
  }
  assert {
    condition     = aws_cloudwatch_event_rule.alertes.schedule_expression == "rate(5 minutes)" && aws_lambda_function_event_invoke_config.alertes.maximum_retry_attempts == 0 && aws_cloudwatch_event_target.alertes.retry_policy[0].maximum_retry_attempts == 1
    error_message = "Un passage toutes les cinq minutes, et presque jamais rejoué."
  }
}

run "coffre_ferme" {
  module {
    source = "../../modules/coulisses"
  }

  assert {
    condition     = alltrue([for c in ["block_public_acls", "block_public_policy", "ignore_public_acls", "restrict_public_buckets"] : aws_s3_bucket_public_access_block.coffre[c]])
    error_message = "Les quatre verrous contre l'accès public doivent être mis."
  }
  assert {
    condition     = jsondecode(aws_s3_bucket_policy.coffre.policy).Statement == [{ Sid = "HttpsSeulement", Effect = "Deny", Principal = "*", Action = "s3:*", Resource = ["arn:aws:s3:::coffre", "arn:aws:s3:::coffre/*"], Condition = { Bool = { "aws:SecureTransport" = "false" } } }]
    error_message = "La politique du coffre ne fait qu'une chose : refuser tout ce qui n'est pas en HTTPS."
  }
  assert {
    condition     = one(aws_s3_bucket_ownership_controls.coffre.rule).object_ownership == "BucketOwnerEnforced" && one(one(aws_s3_bucket_server_side_encryption_configuration.coffre.rule).apply_server_side_encryption_by_default).sse_algorithm == "AES256" && one(aws_s3_bucket_versioning.coffre.versioning_configuration).status == "Disabled"
    error_message = "Propriétaire imposé, chiffré, et sans versions cachées (ADR-0027)."
  }
  assert {
    condition     = jsonencode({ for r in aws_s3_bucket_cors_configuration.coffre.cors_rule : "regle" => [sort(r.allowed_origins), sort(r.allowed_methods), sort(r.allowed_headers)] }) == jsonencode({ regle = [["https://admin.exemple.fr", "https://coulisses.exemple.fr"], ["GET", "POST"], ["content-type", "range"]] })
    error_message = "Deux pages seulement parlent au coffre."
  }
  assert {
    condition     = one([for r in aws_s3_bucket_lifecycle_configuration.coffre.rule : one(r.expiration).days if one(r.filter).prefix == "depot/"]) == 1 && length([for r in aws_s3_bucket_lifecycle_configuration.coffre.rule : r if length(r.expiration) > 0]) == 1 && anytrue([for r in aws_s3_bucket_lifecycle_configuration.coffre.rule : one(r.abort_incomplete_multipart_upload[*].days_after_initiation) == 1])
    error_message = "L'entrée se vide en un jour, et rien d'autre ne s'efface tout seul."
  }
}

run "antivirus" {
  module {
    source = "../../modules/coulisses"
  }

  assert {
    condition     = one(one(aws_guardduty_malware_protection_plan.documents.protected_resource).s3_bucket).object_prefixes == toset(["document/"]) && aws_guardduty_malware_protection_plan.documents.actions[0].tagging[0].status == "ENABLED"
    error_message = "L'antivirus regarde les documents, et laisse sa marque."
  }
  assert {
    condition     = jsondecode(aws_iam_role.antivirus.assume_role_policy).Statement == [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "malware-protection-plan.guardduty.amazonaws.com" }, Condition = { StringEquals = { "aws:SourceAccount" = "111122223333" } } }]
    error_message = "Seul GuardDuty, pour ce compte, endosse ce rôle."
  }
  assert {
    condition     = toset(flatten([for s in jsondecode(aws_iam_role_policy.antivirus.policy).Statement : s.Resource if anytrue([for a in s.Action : strcontains(a, "s3:GetObject") || strcontains(a, "s3:PutObject")])])) == toset(["arn:aws:s3:::coffre/document/*", "arn:aws:s3:::coffre/malware-protection-resource-validation-object"])
    error_message = "L'antivirus n'ouvre que les documents."
  }
}

run "comptes_des_candidats" {
  module {
    source = "../../modules/coulisses"
  }

  assert {
    condition     = one(aws_cognito_user_pool.candidats.admin_create_user_config).allow_admin_create_user_only && aws_cognito_user_pool.candidats.deletion_protection == "ACTIVE" && aws_cognito_user_pool.candidats.user_pool_tier == "ESSENTIALS" && one(one(aws_cognito_user_pool.candidats.account_recovery_setting).recovery_mechanism).name == "admin_only"
    error_message = "Seule l'équipe ouvre un accès, et le pool ne s'efface pas."
  }
  assert {
    condition     = one(aws_cognito_user_pool.candidats.sign_in_policy).allowed_first_auth_factors == toset(["PASSWORD", "EMAIL_OTP", "WEB_AUTHN"]) && one(aws_cognito_user_pool.candidats.web_authn_configuration).relying_party_id == "coulisses.exemple.fr" && one(aws_cognito_user_pool.candidats.web_authn_configuration).user_verification == "required"
    error_message = "Un code ou une clé d'accès, liée au nom exact de la page."
  }
  assert {
    condition     = one(aws_cognito_user_pool.candidats.email_configuration).email_sending_account == "DEVELOPER" && one(aws_cognito_user_pool.candidats.email_configuration).source_arn == "arn:aws:ses:eu-west-3:111122223333:identity/exemple.fr" && one(aws_cognito_user_pool.candidats.email_configuration).from_email_address == "Exemple <contact@exemple.fr>"
    error_message = "Les codes partent de notre domaine."
  }
  assert {
    condition     = aws_cognito_user_pool_client.coulisses.explicit_auth_flows == toset(["ALLOW_USER_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]) && aws_cognito_user_pool_client.coulisses.prevent_user_existence_errors == "ENABLED" && aws_cognito_user_pool_client.coulisses.auth_session_validity == 15
    error_message = "Aucune connexion par mot de passe, et rien qui dise si une adresse est connue."
  }
}
