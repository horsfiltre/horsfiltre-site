variable "prefixe" {
  description = "Préfixe des noms. Vide pour la production."
  type        = string
  default     = ""
}

variable "region" {
  description = "Région AWS."
  type        = string
  default     = "eu-west-3"
}

variable "archive" {
  description = "Chemin de l'archive du moteur, construite par `node scripts/construire-moteur.mjs` (dist/moteur-cv.zip)."
  type        = string
}

variable "plage" {
  description = "Plage d'adresses du réseau fermé. Il n'est relié à rien : elle ne peut gêner aucun autre réseau."
  type        = string
  default     = "10.90.0.0/24"
}

variable "simultanes" {
  description = "CV fabriqués en même temps, au plus. -1 : pas de limite propre. Une limite se prend sur le quota du compte, qui doit garder 100 places libres."
  type        = number
  default     = -1

  validation {
    condition     = var.simultanes == -1 || var.simultanes >= 1
    error_message = "simultanes vaut -1 (pas de limite propre) ou au moins 1."
  }
}

variable "retention_journaux_jours" {
  description = "Durée de conservation des journaux. Ils ne contiennent ni le code, ni le PDF, ni le message d'erreur."
  type        = number
  default     = 30
}
