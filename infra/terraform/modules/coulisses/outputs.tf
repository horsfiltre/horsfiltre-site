output "fonction" {
  description = "La fonction que la passerelle appelle pour Les Coulisses et l'administration."
  value = {
    nom             = aws_lambda_function.coulisses.function_name
    arn_d_appel     = aws_lambda_function.coulisses.invoke_arn
    delai_secondes  = aws_lambda_function.coulisses.timeout
    nom_des_alertes = aws_lambda_function.alertes.function_name
  }
}

output "coffre" {
  description = "Le coffre des fichiers, et son adresse à autoriser dans la politique de sécurité des deux pages."
  value       = { nom = aws_s3_bucket.coffre.bucket, adresse = "https://${local.coffre}.s3.${var.region}.amazonaws.com" }
}

output "id_pool" {
  description = "Pool Cognito des candidats."
  value       = aws_cognito_user_pool.candidats.id
}

output "id_client" {
  description = "Client Cognito des Coulisses. L'API seule s'en sert."
  value       = aws_cognito_user_pool_client.coulisses.id
}

output "veille" {
  description = "Ce que la veille mesure, tel que la fonction le reçoit. Lu par les essais."
  value       = aws_lambda_function.alertes.environment[0].variables.VEILLE
}
