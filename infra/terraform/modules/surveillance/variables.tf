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
  description = "Chemin de l'archive de la fonction, construite par `npm run construire:api` (dist/surveillance.zip)."
  type        = string
}

variable "mode" {
  description = "« observation » : e-mails seulement. « actif » : l'alarme sonne et le site peut revenir à la version d'avant."
  type        = string
  default     = "observation"

  validation {
    condition     = contains(["observation", "actif"], var.mode)
    error_message = "mode vaut « observation » ou « actif »."
  }
}

variable "url_site" {
  description = "Adresse du site public, sans barre finale."
  type        = string
}

variable "url_api" {
  description = "Adresse de l'API, sans barre finale."
  type        = string
}

variable "param_cle_alarme" {
  description = "Nom du paramètre qui porte la clé de la source d'alertes ilert. Il se crée À LA MAIN : un secret ne passe jamais par Terraform."
  type        = string
}

variable "param_cle_battement" {
  description = "Nom du paramètre qui porte la clé du battement ilert. Il se crée À LA MAIN."
  type        = string
}

variable "courriel" {
  description = "Envoi des comptes rendus de panne, avec l'identité SES déjà en place."
  type = object({
    expediteur   = string
    domaine      = string
    ensemble     = string
    destinataire = string
    arn_alertes  = string # sujet SNS, prévenu si la surveillance elle-même échoue
  })
}

variable "cloudflare" {
  description = "Retour automatique à la version d'avant. `null` : désactivé. Le jeton se crée À LA MAIN, avec le seul droit « Cloudflare Pages : Modifier »."
  type = object({
    compte      = string
    projet      = string
    param_jeton = string
  })
  default = null
}

variable "retention_journaux_jours" {
  description = "Durée de conservation des journaux. Ils ne contiennent aucune donnée personnelle."
  type        = number
  default     = 30
}
