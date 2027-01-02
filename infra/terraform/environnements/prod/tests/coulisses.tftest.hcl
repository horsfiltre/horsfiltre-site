# L'interrupteur des Coulisses, dans ses deux positions (ADR-0027). Aucun compte, aucun droit, aucun réseau : le fournisseur est simulé.
#   npm.cmd run construire:api ; terraform init -backend=false ; terraform test
# Ce que ces essais prouvent : ce que Terraform DEMANDERAIT. Ce qu'Amazon accepte se voit au plan et à l'installation.

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "452473973922" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  mock_data "aws_cloudwatch_event_bus" {
    defaults = { arn = "arn:aws:events:eu-west-3:452473973922:event-bus/default" }
  }
  mock_data "aws_servicequotas_service_quota" {
    defaults = { value = 1000 }
  }
  mock_resource "aws_dynamodb_table" {
    defaults = { arn = "arn:aws:dynamodb:eu-west-3:452473973922:table/horsfiltre" }
  }
  mock_data "aws_lambda_function" {
    defaults = { memory_size = 2048 }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::452473973922:role/essai" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { arn = "arn:aws:lambda:eu-west-3:452473973922:function:essai", invoke_arn = "arn:aws:apigateway:eu-west-3:lambda:path/2015-03-31/functions/essai/invocations" }
  }
  mock_resource "aws_cloudwatch_event_rule" {
    defaults = { arn = "arn:aws:events:eu-west-3:452473973922:rule/essai" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:eu-west-3:452473973922:log-group:essai" }
  }
  mock_resource "aws_sns_topic" {
    defaults = { arn = "arn:aws:sns:eu-west-3:452473973922:essai" }
  }
  mock_resource "aws_acm_certificate" {
    defaults = { arn = "arn:aws:acm:eu-west-3:452473973922:certificate/00000000-0000-0000-0000-000000000000", domain_validation_options = [] }
  }
  mock_resource "aws_apigatewayv2_api" {
    defaults = { id = "passerelle", execution_arn = "arn:aws:execute-api:eu-west-3:452473973922:passerelle", api_endpoint = "https://passerelle.execute-api.eu-west-3.amazonaws.com" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::horsfiltre-coffre-452473973922" }
  }
  mock_resource "aws_cognito_user_pool" {
    defaults = { id = "eu-west-3_essai", arn = "arn:aws:cognito-idp:eu-west-3:452473973922:userpool/eu-west-3_essai" }
  }
  mock_resource "aws_guardduty_malware_protection_plan" {
    defaults = { id = "plan-antivirus" }
  }
}

# Le moteur a ses propres essais : ici, seule compte son interface.
override_module {
  target  = module.moteur_cv
  outputs = { nom_fonction = "horsfiltre-moteur-cv", arn_fonction = "arn:aws:lambda:eu-west-3:452473973922:function:horsfiltre-moteur-cv" }
}

override_resource {
  target = module.api.aws_apigatewayv2_integration.fonction
  values = { id = "reservation" }
}

run "eteint_rien_ne_change" {
  assert {
    condition     = var.coulisses_installees == false
    error_message = "L'interrupteur doit être éteint par défaut."
  }
  assert {
    condition     = length(module.coulisses) == 0 && length(module.moteur_cv) == 0 && output.coulisses == null
    error_message = "Éteint, aucune ressource des Coulisses ne doit exister."
  }
  assert {
    condition     = module.api.routes == { for r in ["GET /v1/creneaux", "POST /v1/reservations", "GET /v1/reservations/{id}", "POST /v1/reservations/{id}/annulation", "POST /v1/reservations/{id}/report", "OPTIONS /v1/{proxy+}", "GET /v1/admin/{proxy+}", "POST /v1/admin/{proxy+}", "PUT /v1/admin/{proxy+}", "PATCH /v1/admin/{proxy+}", "DELETE /v1/admin/{proxy+}"] : r => "integrations/reservation" }
    error_message = "Éteint, les onze routes d'aujourd'hui mènent toutes à la fonction de la réservation, et il n'y en a pas d'autre."
  }
  assert {
    condition     = module.api.debits == { "par défaut" = "20/40", "POST /v1/reservations" = "2/5" }
    error_message = "Éteint, les limites de débit sont celles d'aujourd'hui."
  }
}

run "allume_les_routes" {
  variables {
    coulisses_installees = true
  }

  assert {
    condition     = alltrue([for r, cible in module.api.routes : cible == "integrations/${strcontains(r, "/v1/admin/") || strcontains(r, "/v1/coulisses/") ? output.coulisses.vers_les_coulisses : "reservation"}"]) && output.coulisses.vers_les_coulisses != "reservation"
    error_message = "Les Coulisses et l'administration vont à leur fonction ; la réservation et la question préalable restent où elles étaient."
  }
  assert {
    condition     = toset([for r, _ in module.api.routes : r if strcontains(r, "/v1/coulisses/")]) == toset(["POST /v1/coulisses/connexion", "POST /v1/coulisses/entree", "GET /v1/coulisses/{proxy+}", "POST /v1/coulisses/{proxy+}", "PUT /v1/coulisses/{proxy+}", "DELETE /v1/coulisses/{proxy+}", "OPTIONS /v1/coulisses/{proxy+}"])
    error_message = "Sept routes pour Les Coulisses, ni plus ni moins."
  }
  assert {
    condition     = alltrue([for m in ["GET", "POST", "PUT", "PATCH", "DELETE"] : module.api.routes_gardees["${m} /v1/admin/{proxy+}"] == "JWT"]) && length(module.api.routes_gardees) == 5
    error_message = "L'administration reste derrière la vérification du jeton de l'équipe, sur chaque méthode."
  }
  assert {
    condition     = module.api.debits["par défaut"] == "20/40" && module.api.debits["POST /v1/reservations"] == "2/5"
    error_message = "Ouvrir Les Coulisses n'affaiblit pas les limites de la réservation."
  }
  assert {
    condition     = module.api.debits["POST /v1/coulisses/connexion"] == "5/10" && module.api.debits["POST /v1/coulisses/entree"] == "5/10"
    error_message = "Demander un code et l'essayer ont une limite stricte."
  }
  assert {
    condition     = length(setsubtract(keys(module.api.debits), concat(["par défaut"], keys(module.api.routes)))) == 0
    error_message = "Une limite posée sur une route qui n'existe pas fait échouer l'installation."
  }
}

run "allume_la_veille" {
  variables {
    coulisses_installees = true
  }

  assert {
    condition = jsondecode(module.coulisses[0].veille) == {
      fonctions = [
        { cle = "api", nom = "horsfiltre-api", go = 0.25 },
        { cle = "coulisses", nom = "horsfiltre-coulisses", go = 0.5 },
        { cle = "alertes", nom = "horsfiltre-alertes", go = 0.5 },
        { cle = "moteur", nom = "horsfiltre-moteur-cv", go = 2 },
      ]
      api       = ["passerelle"]
      table     = "horsfiltre"
      index     = ["GSI2", "GSI3", "GSI5"]
      ensemble  = "horsfiltre-transactionnel"
      seau      = "horsfiltre-coffre-452473973922"
      antivirus = "plan-antivirus"
      budget    = 5
      limite    = 1000
    }
    error_message = "La veille ne mesure pas ce qu'elle doit."
  }
}
