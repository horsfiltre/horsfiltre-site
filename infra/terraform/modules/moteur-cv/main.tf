# Le moteur de CV (ADR-0019, ADR-0028) : une fonction qui reçoit du code LaTeX écrit par d'autres et rend un PDF.
# On la traite comme si elle pouvait tomber aux mains d'un pirate : un réseau sans sortie, un rôle sans droit, aucun secret.
# Rien ici ne coûte quand personne ne s'en sert : ni passerelle NAT, ni point de terminaison, ni adresse publique.

data "aws_caller_identity" "courant" {}

data "aws_availability_zones" "ouvertes" {
  state = "available"
}

locals {
  nom = "${var.prefixe}horsfiltre-moteur-cv"
  # Écrit ici plutôt que lu sur la fonction : elle attend son rôle, le rôle ne peut pas l'attendre.
  arn = "arn:aws:lambda:${var.region}:${data.aws_caller_identity.courant.account_id}:function:${local.nom}"
}

# --- Le réseau fermé : ni Internet, ni service AWS, ni même un nom de domaine à résoudre.

resource "aws_vpc" "ferme" {
  cidr_block           = var.plage
  enable_dns_support   = false
  enable_dns_hostnames = false

  tags = { Name = local.nom }
}

# Deux zones, pour qu'une panne d'Amazon dans l'une n'arrête pas le moteur.
resource "aws_subnet" "ferme" {
  count = 2

  vpc_id                  = aws_vpc.ferme.id
  cidr_block              = cidrsubnet(var.plage, 2, count.index)
  availability_zone       = data.aws_availability_zones.ouvertes.names[count.index]
  map_public_ip_on_launch = false

  tags = { Name = "${local.nom}-${count.index + 1}" }
}

# La table de routage du réseau, vidée : il ne reste que la route locale, qu'AWS ne permet pas d'ôter. Une route ajoutée à la main
# se verrait au plan suivant.
resource "aws_default_route_table" "ferme" {
  default_route_table_id = aws_vpc.ferme.default_route_table_id
  route                  = []

  tags = { Name = local.nom }
}

# Aucune entrée, aucune sortie. AWS ouvre toute la sortie d'un groupe neuf ; le fournisseur Terraform la referme à la création.
# `[]` en toutes lettres, et non rien : sans cela, Terraform ne verrait pas une règle rajoutée plus tard à la main.
resource "aws_security_group" "ferme" {
  name        = local.nom
  description = "Moteur de CV : aucune entree, aucune sortie."
  vpc_id      = aws_vpc.ferme.id
  ingress     = []
  egress      = []

  tags = { Name = local.nom }
}

# Le groupe qu'AWS crée avec chaque réseau laisse tout sortir. Personne ne s'en sert : on le vide aussi.
resource "aws_default_security_group" "ferme" {
  vpc_id  = aws_vpc.ferme.id
  ingress = []
  egress  = []

  tags = { Name = "${local.nom}-inutilise" }
}

# --- Le rôle : écrire ses journaux, et laisser Lambda brancher la fonction au réseau. Rien d'autre.

resource "aws_cloudwatch_log_group" "moteur" {
  name              = "/aws/lambda/${local.nom}"
  retention_in_days = var.retention_journaux_jours
}

resource "aws_iam_role" "moteur" {
  name = local.nom

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "moteur" {
  name = "presque-rien"
  role = aws_iam_role.moteur.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "Journaux", Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.moteur.arn}:*" },
      # Le service Lambda en a besoin pour brancher la fonction. AWS n'accepte pas de ressource plus précise pour tous ces droits.
      {
        Sid      = "BrancherLeReseau"
        Effect   = "Allow"
        Action   = ["ec2:CreateNetworkInterface", "ec2:DescribeNetworkInterfaces", "ec2:DescribeSubnets", "ec2:DeleteNetworkInterface", "ec2:AssignPrivateIpAddresses", "ec2:UnassignPrivateIpAddresses"]
        Resource = "*"
      },
      # Le service, oui ; le code de la fonction, jamais. Une demande venue du code porte l'ARN de la fonction : elle est refusée.
      {
        Sid       = "RienDepuisLeCode"
        Effect    = "Deny"
        NotAction = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource  = "*"
        Condition = { ArnEquals = { "lambda:SourceFunctionArn" = local.arn } }
      },
    ]
  })
}

# --- La fonction. Aucune variable d'environnement : elle n'a rien à savoir de la plateforme.

resource "aws_lambda_function" "moteur" {
  function_name = local.nom
  description   = "Un code LaTeX entre, un PDF ou une faute sort. Aucun acces aux donnees."
  role          = aws_iam_role.moteur.arn

  # x86_64 : c'est là que le moteur a été essayé.
  runtime       = "nodejs22.x"
  architectures = ["x86_64"]
  handler       = "index.handler"

  filename                       = var.archive
  source_code_hash               = filebase64sha256(var.archive)
  memory_size                    = 2048
  timeout                        = 45 # un CV s'arrête de lui-même à 8 secondes ; le reste est la marge du premier démarrage
  reserved_concurrent_executions = var.simultanes

  vpc_config {
    subnet_ids         = aws_subnet.ferme[*].id
    security_group_ids = [aws_security_group.ferme.id]
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.moteur.name
  }

  depends_on = [aws_iam_role_policy.moteur]
}
