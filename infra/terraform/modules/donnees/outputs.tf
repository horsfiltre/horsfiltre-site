output "nom_table" {
  description = "Nom de la table, à donner aux fonctions de l'API."
  value       = aws_dynamodb_table.principale.name
}

output "arn_table" {
  description = "ARN de la table, pour les droits des fonctions."
  value       = aws_dynamodb_table.principale.arn
}

output "arn_index" {
  description = "ARN des index, pour les droits de lecture."
  value       = "${aws_dynamodb_table.principale.arn}/index/*"
}

output "noms_index" {
  description = "Noms des index de main.tf, que mesure la veille. À compléter avec chaque index : Amazon les facture à part."
  value       = ["GSI2", "GSI3", "GSI5"]
}
