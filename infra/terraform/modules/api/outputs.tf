output "adresse" {
  description = "Adresse de l'API. Pour la préproduction, c'est l'adresse fournie par API Gateway : aucun nom de domaine n'est nécessaire."
  value       = aws_apigatewayv2_api.api.api_endpoint
}

output "nom_fonction" {
  value = aws_lambda_function.api.function_name
}

output "groupe_journaux_fonction" {
  value = aws_cloudwatch_log_group.fonction.name
}

output "fonctions_courriel" {
  description = "Les fonctions des rappels et des retours, vides tant que les e-mails sont désactivés."
  value       = local.courriel ? { rappels = aws_lambda_function.rappels[0].function_name, retours = aws_lambda_function.retours[0].function_name } : {}
}

output "id_passerelle" {
  description = "Identifiant de la passerelle, que mesure la veille."
  value       = aws_apigatewayv2_api.api.id
}

output "memoire_mo" {
  description = "Mémoire de la fonction, dont la veille a besoin pour calculer le coût."
  value       = aws_lambda_function.api.memory_size
}

output "mesure_courriels_en_echec" {
  description = "La mesure que surveille l'alarme des e-mails : toute fonction qui en envoie y ajoute les siens."
  value       = local.mesure_courriels
}

output "integrations" {
  description = "Où vont les demandes : la fonction de la réservation et, si elles sont installées, celle des Coulisses. Sert au retour en arrière."
  value       = { reservation = aws_apigatewayv2_integration.fonction.id, coulisses = one(aws_apigatewayv2_integration.coulisses[*].id) }
}

output "routes" {
  description = "Chaque route et sa destination. Lu par les essais (environnements/prod/tests)."
  value       = { for r in concat(values(aws_apigatewayv2_route.publiques), values(aws_apigatewayv2_route.administration), values(aws_apigatewayv2_route.coulisses), [aws_apigatewayv2_route.prealable]) : r.route_key => r.target }
}

output "routes_gardees" {
  description = "Les routes qui exigent le jeton de l'équipe. Lu par les essais."
  value       = { for r in concat(values(aws_apigatewayv2_route.administration), values(aws_apigatewayv2_route.publiques), values(aws_apigatewayv2_route.coulisses)) : r.route_key => r.authorization_type if r.authorization_type == "JWT" && r.authorizer_id == aws_apigatewayv2_authorizer.administration.id }
}

output "debits" {
  description = "Les limites de la passerelle, « par seconde/rafale ». Lu par les essais."
  value = merge(
    { for d in aws_apigatewayv2_stage.defaut.default_route_settings : "par défaut" => "${d.throttling_rate_limit}/${d.throttling_burst_limit}" },
    { for d in aws_apigatewayv2_stage.defaut.route_settings : d.route_key => "${d.throttling_rate_limit}/${d.throttling_burst_limit}" },
  )
}
