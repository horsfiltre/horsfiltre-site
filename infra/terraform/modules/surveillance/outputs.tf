output "nom_fonction" {
  description = "Nom de la fonction, pour la lancer à la main pendant un essai."
  value       = aws_lambda_function.surveillance.function_name
}
