variable "prefixe" {
  description = "Préfixe des noms : « preprod- » pour la préproduction provisoire, vide pour la production."
  type        = string
  default     = ""
}

variable "region" {
  description = "Région AWS de l'API."
  type        = string
  default     = "eu-west-3"
}

variable "archive" {
  description = "Chemin de l'archive de la fonction, construite par `npm run construire:api` (dist/api.zip)."
  type        = string
}

variable "nom_table" {
  description = "Nom de la table DynamoDB."
  type        = string
}

variable "arn_table" {
  description = "ARN de la table DynamoDB : la fonction n'a de droits que sur elle et sur ses index."
  type        = string
}

variable "origines_publiques" {
  description = "Origines autorisées à appeler les routes publiques depuis un navigateur. `https://*.exemple.fr` désigne un sous-domaine."
  type        = list(string)
}

variable "origines_administration" {
  description = "Origines autorisées à appeler les routes d'administration depuis un navigateur."
  type        = list(string)
}

variable "hotes_turnstile" {
  description = "Noms d'hôte sur lesquels le widget Turnstile peut s'afficher. Vide : pas de contrôle (préproduction)."
  type        = list(string)
  default     = []
}

variable "param_secret_jeton" {
  description = "Nom du paramètre qui porte le secret de signature des liens d'annulation. Il se crée À LA MAIN : un secret ne passe jamais par Terraform."
  type        = string
}

variable "param_secret_turnstile" {
  description = "Nom du paramètre qui porte la clé secrète Turnstile. Il se crée À LA MAIN."
  type        = string
}

variable "emetteur" {
  description = "Émetteur des jetons des administrateurs (sortie du module identité)."
  type        = string
}

variable "id_client" {
  description = "Client Cognito de l'interface d'administration : seuls ses jetons sont acceptés."
  type        = string
}

variable "memoire_mo" {
  description = "Mémoire de la fonction. Une fonction Lambda reçoit du processeur en proportion de sa mémoire."
  type        = number
  default     = 256
}

variable "delai_secondes" {
  description = "Durée maximale d'une exécution."
  type        = number
  default     = 10
}

variable "retention_journaux_jours" {
  description = "Durée de conservation des journaux. Ils ne contiennent aucune donnée personnelle."
  type        = number
  default     = 30
}

variable "debit_par_defaut" {
  description = "Requêtes par seconde autorisées sur l'ensemble de l'API."
  type        = number
  default     = 20
}

variable "rafale_par_defaut" {
  description = "Rafale autorisée sur l'ensemble de l'API."
  type        = number
  default     = 40
}

variable "debit_reservation" {
  description = "Requêtes par seconde autorisées pour la création d'une réservation : la route la plus exposée aux abus."
  type        = number
  default     = 2
}

variable "rafale_reservation" {
  description = "Rafale autorisée pour la création d'une réservation."
  type        = number
  default     = 5
}

variable "courriel" {
  description = <<-EOT
    Envoi des e-mails (confirmation, rappels, annulation). `null` : la réservation fonctionne, aucun e-mail ne part.
    L'identité SES (domaine) et l'ensemble de configuration existent déjà : ils sont créés par l'environnement `prod`.
  EOT
  type = object({
    expediteur    = string # adresse d'expédition, seule autorisée par la politique IAM
    domaine       = string # identité SES vérifiée
    ensemble      = string # ensemble de configuration : c'est lui qui publie les rebonds et les plaintes
    copie_interne = string # reçoit une copie de chaque réservation, annulation et report
    url_site      = string # site vers lequel pointent les rappels, par exemple https://horsfiltre.fr
    arn_alertes   = string # sujet SNS qui prévient l'équipe
  })
  default = null

  # Une adresse d'expédition hors du domaine ne serait couverte par aucune identité de la politique : l'envoi serait refusé.
  validation {
    condition     = try(length(split("@", var.courriel.expediteur)) == 2 && lower(split("@", var.courriel.expediteur)[1]) == lower(var.courriel.domaine), var.courriel == null)
    error_message = "courriel.expediteur doit être une adresse du domaine courriel.domaine (par exemple contact@horsfiltre.fr pour horsfiltre.fr)."
  }
}

variable "observation" {
  description = "Ce que lit Pilotage : la mesure d'audience (clé créée à la main, en lecture seule) et la mémoire de la surveillance. `null` : Pilotage dit que la mesure n'est pas branchée."
  type = object({
    param_cle_mesure   = string
    projet_mesure      = string
    table_surveillance = string
    url_administration = string
  })
  default = null
}

variable "coulisses" {
  description = <<-EOT
    La fonction des Coulisses (module coulisses). `null` : elles n'existent pas, et l'administration reste servie par la fonction de l'API.
    Sinon, `/v1/coulisses/*` et `/v1/admin/*` vont à cette fonction, qui seule a les droits sur les fichiers et sur les comptes.
  EOT
  type = object({
    nom_fonction   = string
    arn_d_appel    = string
    delai_secondes = number
  })
  default = null
}

variable "debit_coulisses" {
  description = "Demandes par seconde sur chaque route des Coulisses et de l'administration. Une page en envoie une dizaine d'un coup."
  type        = number
  default     = 50
}

variable "rafale_coulisses" {
  description = "Rafale autorisée sur chaque route des Coulisses et de l'administration."
  type        = number
  default     = 100
}

variable "debit_connexion" {
  description = "Demandes par seconde pour demander un code et pour l'essayer. L'API compte en plus les essais par code, par personne et par connexion."
  type        = number
  default     = 5
}

variable "rafale_connexion" {
  description = "Rafale autorisée pour demander un code et pour l'essayer."
  type        = number
  default     = 10
}
