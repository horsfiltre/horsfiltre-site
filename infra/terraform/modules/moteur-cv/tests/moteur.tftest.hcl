# Essais sans compte AWS : le fournisseur est imité. On vérifie ce qui ferme la boîte, pas ce qu'Amazon en fait.
#   terraform init -backend=false && terraform test

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  mock_data "aws_availability_zones" {
    defaults = { names = ["eu-west-3a", "eu-west-3b", "eu-west-3c"] }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/essai" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:eu-west-3:123456789012:log-group:/aws/lambda/essai" }
  }
}

variables {
  archive = "./versions.tf" # n'importe quel fichier : seule son empreinte est lue
}

run "reseau_ferme" {
  assert {
    condition     = length(aws_security_group.ferme.egress) == 0 && length(aws_security_group.ferme.ingress) == 0
    error_message = "Le groupe de sécurité du moteur ne laisse rien entrer ni sortir."
  }
  assert {
    condition     = length(aws_default_security_group.ferme.egress) == 0 && length(aws_default_security_group.ferme.ingress) == 0
    error_message = "Le groupe par défaut du réseau est vidé."
  }
  assert {
    condition     = length(aws_default_route_table.ferme.route) == 0
    error_message = "Aucune route ne mène dehors."
  }
  assert {
    condition     = !aws_vpc.ferme.enable_dns_support && !aws_vpc.ferme.enable_dns_hostnames
    error_message = "Aucun nom de domaine ne se résout dans ce réseau."
  }
  assert {
    condition     = length(aws_subnet.ferme) == 2 && length(distinct(aws_subnet.ferme[*].availability_zone)) == 2 && length(distinct(aws_subnet.ferme[*].cidr_block)) == 2 && alltrue([for s in aws_subnet.ferme : !s.map_public_ip_on_launch])
    error_message = "Deux sous-réseaux, deux zones, aucune adresse publique."
  }
  assert {
    condition     = tolist(aws_lambda_function.moteur.vpc_config[0].security_group_ids) == tolist([aws_security_group.ferme.id]) && length(aws_lambda_function.moteur.vpc_config[0].subnet_ids) == 2
    error_message = "La fonction vit dans ce réseau, avec ce seul groupe."
  }
}

run "role_presque_vide" {
  assert {
    condition = toset(flatten([for s in jsondecode(aws_iam_role_policy.moteur.policy).Statement : s.Action if s.Effect == "Allow"])) == toset([
      "logs:CreateLogStream", "logs:PutLogEvents", "ec2:CreateNetworkInterface", "ec2:DescribeNetworkInterfaces", "ec2:DescribeSubnets",
      "ec2:DeleteNetworkInterface", "ec2:AssignPrivateIpAddresses", "ec2:UnassignPrivateIpAddresses",
    ])
    error_message = "Le rôle ne reçoit aucun autre droit : ni table, ni coffre, ni secret, ni autre fonction."
  }
  assert {
    condition = one([for s in jsondecode(aws_iam_role_policy.moteur.policy).Statement : s if s.Effect == "Deny"]) == {
      Sid       = "RienDepuisLeCode"
      Effect    = "Deny"
      NotAction = ["logs:CreateLogStream", "logs:PutLogEvents"]
      Resource  = "*"
      Condition = { ArnEquals = { "lambda:SourceFunctionArn" = "arn:aws:lambda:eu-west-3:123456789012:function:horsfiltre-moteur-cv" } }
    }
    error_message = "Le code de la fonction ne peut se servir d'aucun droit du rôle."
  }
}

run "fonction" {
  assert {
    condition     = output.nom_fonction == "horsfiltre-moteur-cv" && aws_lambda_function.moteur.architectures == tolist(["x86_64"]) && aws_lambda_function.moteur.memory_size == 2048 && aws_lambda_function.moteur.timeout == 45
    error_message = "Le nom attendu par l'API, et les réglages essayés en préproduction."
  }
  assert {
    condition     = length(aws_lambda_function.moteur.environment) == 0
    error_message = "Aucune variable d'environnement : rien à voler."
  }
  assert {
    condition     = aws_cloudwatch_log_group.moteur.retention_in_days == 30 && aws_lambda_function.moteur.logging_config[0].log_group == "/aws/lambda/horsfiltre-moteur-cv"
    error_message = "Les journaux vont dans notre groupe et s'effacent après 30 jours."
  }
}

run "prefixe" {
  variables {
    prefixe = "preprod-"
  }
  assert {
    condition     = output.nom_fonction == "preprod-horsfiltre-moteur-cv" && strcontains(aws_iam_role_policy.moteur.policy, ":function:preprod-horsfiltre-moteur-cv")
    error_message = "Le préfixe suit partout, jusque dans le refus."
  }
}

run "limite_refusee" {
  command = plan
  variables {
    simultanes = 0
  }
  expect_failures = [var.simultanes]
}
