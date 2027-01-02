# Le coffre (ADR-0023 et 0027) : les vocaux, les photos, les documents, les vidéos et les stickers des conversations.

locals {
  # `depot` : l'entrée, où le téléphone écrit. Les autres : une place par nature de fichier, et les stickers gardés (api/src/coulisses/coffre.mts).
  rayons  = ["depot", "voix", "photo", "document", "sticker", "video", "collection"]
  analyse = "document/"
  coffre  = "${var.prefixe}horsfiltre-coffre-${local.compte}"
}

resource "aws_s3_bucket" "coffre" {
  bucket = local.coffre

  # Les fichiers des candidats n'existent nulle part ailleurs. Un plan qui voudrait effacer le coffre échoue.
  lifecycle {
    prevent_destroy = true
  }
}

resource "aws_s3_bucket_public_access_block" "coffre" {
  bucket                  = aws_s3_bucket.coffre.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "coffre" {
  bucket = aws_s3_bucket.coffre.id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "coffre" {
  bucket = aws_s3_bucket.coffre.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# Écrit en toutes lettres, parce que c'est un choix (ADR-0027) : avec des versions, « supprimer » ne supprimerait rien.
resource "aws_s3_bucket_versioning" "coffre" {
  bucket = aws_s3_bucket.coffre.id

  versioning_configuration {
    status = "Disabled"
  }
}

resource "aws_s3_bucket_policy" "coffre" {
  bucket = aws_s3_bucket.coffre.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "HttpsSeulement"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.coffre.arn, "${aws_s3_bucket.coffre.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })

  depends_on = [aws_s3_bucket_public_access_block.coffre]
}

resource "aws_s3_bucket_lifecycle_configuration" "coffre" {
  bucket = aws_s3_bucket.coffre.id

  # Un envoi jamais rangé : une page fermée au mauvais moment, ou un fichier refusé.
  rule {
    id     = "entree-un-jour"
    status = "Enabled"
    filter {
      prefix = "depot/"
    }
    expiration {
      days = 1
    }
  }

  # Un envoi en morceaux abandonné ne se voit pas, mais se paie.
  rule {
    id     = "morceaux-abandonnes"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

# Le téléphone envoie (POST, avec sa jauge) et la page lit un PDF, parfois par morceaux (Range). Rien d'autre, et de nulle part ailleurs.
resource "aws_s3_bucket_cors_configuration" "coffre" {
  bucket = aws_s3_bucket.coffre.id

  cors_rule {
    allowed_origins = concat([var.url_coulisses], var.origines_administration)
    allowed_methods = ["GET", "POST"]
    allowed_headers = ["content-type", "range"]
    max_age_seconds = 3600
  }
}

# ---------------------------------------------------------------------------------------------- l'antivirus des documents

# Le rôle que GuardDuty endosse. `aws:SourceAccount` : aucun autre compte ne peut s'en servir à travers GuardDuty.
# Pas de `aws:SourceArn` : l'adresse du plan n'existe pas encore quand GuardDuty essaie le rôle, et Amazon ne la documente pas ici.
resource "aws_iam_role" "antivirus" {
  name = "${var.prefixe}horsfiltre-antivirus"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "malware-protection-plan.guardduty.amazonaws.com" }
      Condition = { StringEquals = { "aws:SourceAccount" = local.compte } }
    }]
  })
}

# La politique d'Amazon, resserrée aux documents : l'antivirus n'ouvre ni les vocaux, ni les photos.
resource "aws_iam_role_policy" "antivirus" {
  name = "documents-seulement"
  role = aws_iam_role.antivirus.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "RegleGereeParGuardDuty"
        Effect    = "Allow"
        Action    = ["events:PutRule", "events:DeleteRule", "events:PutTargets", "events:RemoveTargets"]
        Resource  = ["arn:aws:events:${var.region}:${local.compte}:rule/DO-NOT-DELETE-AmazonGuardDutyMalwareProtectionS3*"]
        Condition = { StringLike = { "events:ManagedBy" = "malware-protection-plan.guardduty.amazonaws.com" } }
      },
      { Sid = "SuivreCetteRegle", Effect = "Allow", Action = ["events:DescribeRule", "events:ListTargetsByRule"], Resource = ["arn:aws:events:${var.region}:${local.compte}:rule/DO-NOT-DELETE-AmazonGuardDutyMalwareProtectionS3*"] },
      {
        Sid      = "AnalyserEtMarquer"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:GetObjectVersion", "s3:GetObjectTagging", "s3:GetObjectVersionTagging", "s3:PutObjectTagging", "s3:PutObjectVersionTagging"]
        Resource = ["${aws_s3_bucket.coffre.arn}/${local.analyse}*"]
      },
      { Sid = "EtrePrevenuDesArrivees", Effect = "Allow", Action = ["s3:GetBucketNotification", "s3:PutBucketNotification"], Resource = [aws_s3_bucket.coffre.arn] },
      { Sid = "VerifierLeCoffre", Effect = "Allow", Action = ["s3:ListBucket"], Resource = [aws_s3_bucket.coffre.arn] },
      { Sid = "FichierDEssai", Effect = "Allow", Action = ["s3:PutObject"], Resource = ["${aws_s3_bucket.coffre.arn}/malware-protection-resource-validation-object"] },
    ]
  })
}

resource "aws_guardduty_malware_protection_plan" "documents" {
  role = aws_iam_role.antivirus.arn

  protected_resource {
    s3_bucket {
      bucket_name     = aws_s3_bucket.coffre.bucket
      object_prefixes = [local.analyse]
    }
  }

  # La marque que lit l'API. Sans elle, aucun document ne s'ouvre.
  actions = [{ tagging = [{ status = "ENABLED" }] }]

  # GuardDuty essaie le rôle aussitôt : il passe en dernier, pour laisser à Amazon le temps de le connaître partout.
  depends_on = [
    aws_iam_role_policy.antivirus, aws_s3_bucket_policy.coffre, aws_s3_bucket_lifecycle_configuration.coffre, aws_s3_bucket_cors_configuration.coffre,
    aws_s3_bucket_ownership_controls.coffre, aws_s3_bucket_server_side_encryption_configuration.coffre, aws_s3_bucket_versioning.coffre,
    aws_cognito_user_pool_client.coulisses,
  ]
}
