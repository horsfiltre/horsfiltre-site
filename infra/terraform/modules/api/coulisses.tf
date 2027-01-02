# Les routes des Coulisses (ADR-0027). Tout ce fichier est inactif quand `var.coulisses` vaut null.
#
# Elles vivent ici, et non dans le module coulisses, parce qu'une limite de débit ne se pose que sur une route qui existe déjà :
# la passerelle, ses routes et ses limites se créent dans cet ordre, au même endroit.

locals {
  coulisses = var.coulisses != null

  # Les deux portes où l'on peut essayer un code. Écrites en entier pour avoir leur propre limite ; le reste passe par « {proxy+} ».
  routes_connexion = local.coulisses ? toset(["POST /v1/coulisses/connexion", "POST /v1/coulisses/entree"]) : toset([])
  # « OPTIONS » aussi : la fonction de la réservation ne connaît pas l'adresse des Coulisses, et refuserait la question préalable.
  routes_coulisses = local.coulisses ? toset([for m in ["GET", "POST", "PUT", "DELETE", "OPTIONS"] : "${m} /v1/coulisses/{proxy+}"]) : toset([])

  # Les limites de la réservation et des routes publiques ne bougent pas.
  debits_coulisses = merge(
    { for r in local.routes_connexion : r => { debit = var.debit_connexion, rafale = var.rafale_connexion } },
    { for r in local.routes_coulisses : r => { debit = var.debit_coulisses, rafale = var.rafale_coulisses } },
    { for m in local.methodes_administration : "${m} /v1/admin/{proxy+}" => { debit = var.debit_coulisses, rafale = var.rafale_coulisses } if local.coulisses },
  )
}

resource "aws_lambda_permission" "coulisses" {
  count         = local.coulisses ? 1 : 0
  statement_id  = "AutoriserLaPasserelle"
  action        = "lambda:InvokeFunction"
  function_name = var.coulisses.nom_fonction
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.api.execution_arn}/*/*"
}

# Après l'autorisation, et donc avant que la moindre route n'y mène : l'administration change de fonction sans une seule erreur.
resource "aws_apigatewayv2_integration" "coulisses" {
  count                  = local.coulisses ? 1 : 0
  api_id                 = aws_apigatewayv2_api.api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = var.coulisses.arn_d_appel
  payload_format_version = "2.0"
  timeout_milliseconds   = var.coulisses.delai_secondes * 1000

  depends_on = [aws_lambda_permission.coulisses]
}

# Ouvertes au sens de la passerelle : c'est la session des Coulisses que la fonction vérifie, sur chacune.
resource "aws_apigatewayv2_route" "coulisses" {
  for_each  = setunion(local.routes_connexion, local.routes_coulisses)
  api_id    = aws_apigatewayv2_api.api.id
  route_key = each.value
  target    = "integrations/${aws_apigatewayv2_integration.coulisses[0].id}"
}
