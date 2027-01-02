output "nom_fonction" {
  description = "Nom de la fonction, pour l'API (COULISSES_MOTEUR)."
  value       = aws_lambda_function.moteur.function_name
}

output "arn_fonction" {
  description = "ARN de la fonction, pour donner à l'API le seul droit de l'appeler."
  value       = aws_lambda_function.moteur.arn
}
