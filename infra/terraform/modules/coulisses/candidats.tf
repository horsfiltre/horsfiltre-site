# Le pool Cognito des candidats (ADR-0005, 0018 et 0027), à part de celui de l'équipe. Aucune inscription libre, aucun mot de passe :
# un code par e-mail, puis une clé d'accès (Face ID, empreinte). Derrière l'interface `Portier`, côté serveur : le navigateur
# ne voit jamais un jeton de Cognito.

resource "aws_cognito_user_pool" "candidats" {
  name                = "${var.prefixe}horsfiltre-candidats"
  user_pool_tier      = "ESSENTIALS" # l'offre qui ouvre le code par e-mail et les clés d'accès
  deletion_protection = var.protection_suppression ? "ACTIVE" : "INACTIVE"

  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]
  mfa_configuration        = "OFF" # un code à usage unique ne se combine pas avec une double authentification obligatoire

  username_configuration {
    case_sensitive = false
  }

  # Seule l'équipe ouvre un accès.
  admin_create_user_config {
    allow_admin_create_user_only = true
  }

  sign_in_policy {
    # « PASSWORD » est gardé tel que l'essai l'a validé. Personne n'a de mot de passe : l'API invite sans, et ne le propose jamais.
    allowed_first_auth_factors = ["PASSWORD", "EMAIL_OTP", "WEB_AUTHN"]
  }

  password_policy {
    minimum_length                   = 20
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = true
    temporary_password_validity_days = 1
  }

  # « Mot de passe oublié » n'existe pas ici : sans cela, n'importe qui pourrait faire écrire à un candidat.
  account_recovery_setting {
    recovery_mechanism {
      name     = "admin_only"
      priority = 1
    }
  }

  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email"]
  }

  # Le nom exact de la page, pas le domaine entier : une clé d'accès ne répond ni sur le site public, ni sur l'administration.
  web_authn_configuration {
    relying_party_id  = trimprefix(var.url_coulisses, "https://")
    user_verification = "required"
  }

  # Les codes partent de notre domaine, avec la même identité SES que le reste. Cognito crée seul son rôle d'envoi.
  email_configuration {
    email_sending_account = "DEVELOPER"
    source_arn            = "arn:aws:ses:${var.region}:${local.compte}:identity/${var.courriel.domaine}"
    from_email_address    = "${var.courriel.nom} <${var.courriel.expediteur}>"
    configuration_set     = var.courriel.ensemble
  }

  # Perdre ce pool obligerait chaque candidat à être invité de nouveau et à recréer sa clé.
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_cognito_user_pool_client" "coulisses" {
  name         = "${var.prefixe}horsfiltre-coulisses"
  user_pool_id = aws_cognito_user_pool.candidats.id

  generate_secret               = false
  explicit_auth_flows           = ["ALLOW_USER_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]
  prevent_user_existence_errors = "ENABLED"
  enable_token_revocation       = true

  # Le temps d'aller chercher le code dans ses e-mails : 15 minutes, comme le défi que garde l'API. Par défaut, Cognito en laisse trois.
  auth_session_validity = 15

  # La session des Coulisses est la nôtre (30 jours) : ces jetons ne servent qu'à ajouter une clé d'accès juste après un code.
  access_token_validity  = 1
  id_token_validity      = 1
  refresh_token_validity = 1
  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }
}
