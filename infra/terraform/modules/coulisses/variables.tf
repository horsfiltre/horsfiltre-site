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
  description = "Chemin de l'archive des fonctions, la même que celle de l'API (dist/api.zip)."
  type        = string
}

variable "table" {
  description = "La table de la plateforme, partagée avec la réservation : ses fonctions n'ont de droits que sur elle et sur ses index."
  type = object({
    nom   = string
    arn   = string
    index = list(string)
  })
}

variable "api" {
  description = "La passerelle existante et la fonction de la réservation publique : la veille les mesure, rien d'autre."
  type = object({
    id         = string
    fonction   = string
    memoire_mo = number
    metrique   = string # nom de la mesure « un e-mail n'est pas parti », que surveille déjà une alarme de l'API
    espace     = string # son espace de noms
  })
}

variable "moteur" {
  description = "Le moteur de CV (module moteur-cv) : la seule fonction que Les Coulisses peuvent appeler."
  type = object({
    nom = string
    arn = string
  })
}

variable "url_coulisses" {
  description = "Adresse de la page des candidats, sans barre finale. Les clés d'accès sont liées à ce nom pour toujours : le changer oblige chacun à recréer la sienne."
  type        = string

  validation {
    condition     = can(regex("^https://[a-z0-9.-]+$", var.url_coulisses))
    error_message = "url_coulisses est une adresse https sans chemin ni barre finale."
  }
}

variable "origines_publiques" {
  description = "Origines du site public. Le code partagé les exige au démarrage, même si aucune route publique n'arrive ici."
  type        = list(string)
}

variable "origines_administration" {
  description = "Origines de l'administration. La première est aussi l'adresse des liens dans les alertes de l'équipe."
  type        = list(string)

  validation {
    condition     = length(var.origines_administration) > 0
    error_message = "Il faut au moins l'adresse de l'administration."
  }
}

variable "hotes_turnstile" {
  description = "Noms d'hôte du contrôle anti-robot : la même valeur que l'API."
  type        = list(string)
}

variable "parametres" {
  description = "Noms des paramètres SSM. Ils se créent tous À LA MAIN : un secret ne passe jamais par Terraform. `banque` et `alarme` peuvent manquer, la fonction qu'ils ouvrent reste alors fermée."
  type = object({
    jeton     = string
    turnstile = string
    banque    = string # clé KLIPY
    alarme    = string # clé ilert
  })
}

variable "courriel" {
  description = "Envoi des e-mails, avec l'identité SES déjà en place."
  type = object({
    expediteur    = string
    nom           = string # nom affiché devant l'adresse dans les codes de connexion
    domaine       = string
    ensemble      = string
    copie_interne = string
    url_site      = string
  })
}

variable "observation" {
  description = "Ce que lit Pilotage, servi par cette fonction avec le reste de l'administration. Même valeur que pour l'API."
  type = object({
    param_cle_mesure   = string
    projet_mesure      = string
    table_surveillance = string
    url_administration = string
  })
}

variable "budget_mensuel" {
  description = "Budget du mois, dans l'unité des prix de la veille. Au-delà, la veille prévient ; elle ne coupe rien."
  type        = number
  default     = 5
}

variable "protection_suppression" {
  description = "Empêche la suppression du pool des candidats. À laisser actif en production."
  type        = bool
  default     = true
}

variable "retention_journaux_jours" {
  description = "Durée de conservation des journaux. Ils ne contiennent aucune donnée personnelle."
  type        = number
  default     = 30
}
