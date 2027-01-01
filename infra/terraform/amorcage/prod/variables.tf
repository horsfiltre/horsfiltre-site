variable "compte_id" {
  description = "Identifiant du compte AWS de production."
  type        = string
  default     = "452473973922"

  validation {
    condition     = can(regex("^[0-9]{12}$", var.compte_id))
    error_message = "L'identifiant d'un compte AWS comporte 12 chiffres."
  }
}

variable "depot_github" {
  description = <<-EOT
    Dépôt GitHub autorisé à déployer, tel que GitHub le nomme dans ses jetons : organisation@identifiant/dépôt@identifiant.
    Les identifiants ne changent jamais : un dépôt recréé plus tard sous le même nom n'aurait aucun accès.
    Mesuré le 1er janvier 2027 dans un jeton réel. Sans eux, AWS refuse (AccessDenied).
  EOT
  type        = string
  default     = "horsfiltre@348726965/horsfiltre-site@1435495896"
}

variable "environnement_github" {
  description = "Environnement GitHub dont le jeton OIDC est accepté. Il impose une validation manuelle et la branche main."
  type        = string
  default     = "production"
}

variable "bucket_etat" {
  description = "Bucket S3 qui contient l'état de Terraform."
  type        = string
  default     = "horsfiltre-tfstate-452473973922"
}
