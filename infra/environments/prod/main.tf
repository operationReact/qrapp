# =============================================================================
# PROD environment – main.tf
# Wires all modules together for the production environment.
# Deployed from the `main` branch via GitHub Actions (with approval gate).
# =============================================================================

terraform {
  required_version = ">= 1.11.0"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.8"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

# ── Providers ─────────────────────────────────────────────────────────────────
provider "aws" {
  region = var.aws_region
  allowed_account_ids = [var.expected_account_id]

  default_tags {
    tags = {
      Project     = "broandbro"
      Environment = "prod"
      ManagedBy   = "Terraform"
      Branch      = "main"
    }
  }
}

provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"
  allowed_account_ids = [var.expected_account_id]

  default_tags {
    tags = {
      Project     = "broandbro"
      Environment = "prod"
      ManagedBy   = "Terraform"
    }
  }
}

# ── Account-specific globally unique S3 names ───────────────────────────
data "aws_caller_identity" "current" {}

# Guard even direct Terraform CLI applies (not just GitHub workflow runs).
resource "terraform_data" "account_guard" {
  input = data.aws_caller_identity.current.account_id
  lifecycle {
    precondition {
      condition     = data.aws_caller_identity.current.account_id == var.expected_account_id
      error_message = "Unsafe AWS account: caller identity does not match expected_account_id."
    }
  }
}

locals {
  frontend_bucket = var.frontend_bucket_name != "" ? var.frontend_bucket_name : "broandbro-prod-ui-${data.aws_caller_identity.current.account_id}"
  media_bucket    = var.media_bucket_name != "" ? var.media_bucket_name : "broandbro-prod-media-${data.aws_caller_identity.current.account_id}"
  location_bucket = "broandbro-prod-locations-${data.aws_caller_identity.current.account_id}"
  artifact_bucket = "broandbro-prod-artifacts-${data.aws_caller_identity.current.account_id}"
}

module "media" {
  source      = "../../modules/media"
  environment = "prod"
  bucket_name = local.media_bucket
}
module "location_images" {
  source          = "../../modules/media"
  environment     = "prod"
  bucket_name     = local.location_bucket
  public_prefixes = ["locations"]
}
module "artifacts" {
  source      = "../../modules/artifacts"
  environment = "prod"
  bucket_name = local.artifact_bucket
}

# ── Automatic SSM application configuration ─────────────────────────────
module "ssm_config" {
  source                   = "../../modules/ssm-config"
  environment              = "prod"
  aws_region               = var.aws_region
  media_bucket_name        = local.media_bucket
  location_bucket_name     = local.location_bucket
  artifact_bucket_name     = local.artifact_bucket
  api_hostname             = var.api_hostname
  # Both canonical production hosts and the current production-preview host are trusted browser origins.
  app_cors_allowed_origins = "https://${var.frontend_hostname},https://${var.domain_name},https://www.${var.domain_name}"
}

# ── Terraform-created VPC and subnets (no default VPC reliance) ─────────────
module "network" {
  source      = "../../modules/network"
  environment = "prod"
  vpc_cidr    = "10.30.0.0/16"
}

# ── Security Groups ───────────────────────────────────────────────────────────
module "security_group" {
  source = "../../modules/security-group"

  environment       = "prod"
  vpc_id            = module.network.vpc_id
  ssh_allowed_cidrs = var.ssh_allowed_cidrs
}

# ── ACM Certificate (us-east-1) ───────────────────────────────────────────────
module "acm" {
  source = "../../modules/acm"

  providers = {
    aws.us_east_1 = aws.us_east_1
  }

  domain_name = var.domain_name
  subject_alternative_names = [
    "www.${var.domain_name}",
    var.frontend_hostname,
    var.api_hostname,
  ]
  hosted_zone_name            = var.domain_name
  environment                 = "prod"
  existing_certificate_arn    = var.existing_certificate_arn
}

# ── Production WAF managed in this AWS account ───────────────────────────────
module "waf" {
  count       = var.enable_waf ? 1 : 0
  source      = "../../modules/waf"
  environment = "prod"
  providers = {
    aws.us_east_1 = aws.us_east_1
  }
}

# ── CloudFront distribution ───────────────────────────────────────────────────
module "cloudfront" {
  count  = var.enable_cloudfront ? 1 : 0
  source = "../../modules/cloudfront"

  environment                    = "prod"
  s3_bucket_id                   = module.s3.bucket_id
  s3_bucket_regional_domain_name = module.s3.bucket_regional_domain_name
  s3_oac_id                      = module.s3.oac_id
  acm_certificate_arn            = module.acm.certificate_arn
  domain_aliases                 = var.frontend_hostname == var.domain_name ? [var.domain_name, "www.${var.domain_name}"] : [var.frontend_hostname]
  price_class                    = "PriceClass_200"
  web_acl_id                     = var.enable_waf ? module.waf[0].web_acl_arn : ""
}

# ── S3 frontend bucket ────────────────────────────────────────────────────────
module "s3" {
  source = "../../modules/s3"

  bucket_name                 = local.frontend_bucket # broandbro-prod-ui
  environment                 = "prod"
  cloudfront_distribution_arn = var.enable_cloudfront ? module.cloudfront[0].distribution_arn : ""
}

# ── EC2 backend ───────────────────────────────────────────────────────────────
module "ec2" {
  source = "../../modules/ec2"

  environment            = "prod"
  instance_type          = var.ec2_instance_type
  security_group_id      = module.security_group.ec2_sg_id
  subnet_id              = module.network.public_subnet_id
  depends_on             = [module.network]
  media_bucket_arn       = module.media.bucket_arn
  location_bucket_arn    = module.location_images.bucket_arn
  create_media_s3_policy = true
  artifact_bucket_arn     = module.artifacts.bucket_arn
  frontend_bucket_arn    = module.s3.bucket_arn
  root_volume_size       = 30
}

# ── RDS PostgreSQL ────────────────────────────────────────────────────────────
module "rds" {
  source = "../../modules/rds"

  environment           = "prod"
  subnet_ids            = module.network.private_subnet_ids
  security_group_id     = module.security_group.rds_sg_id
  instance_class        = var.rds_instance_class # db.t4g.small
  allocated_storage     = 20
  db_name               = var.db_name
  db_username           = var.db_username
  backup_retention_days = 7
  multi_az              = false # set true (~$26/mo) when uptime is critical
}

# EC2 reads ONLY the RDS-managed master secret of its own environment.
resource "aws_iam_role_policy" "db_secret_reader" {
  name = "broandbro-prod-db-secret-reader"
  role = module.ec2.role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = ["secretsmanager:GetSecretValue"]
      Resource = module.rds.db_secret_arn
    }]
  })
}

# ── CloudWatch Monitoring ─────────────────────────────────────────────────────
module "cloudwatch" {
  source = "../../modules/cloudwatch"

  environment        = "prod"
  aws_region         = var.aws_region
  ec2_instance_id    = module.ec2.instance_id
  log_retention_days = 90
  alarm_email        = var.alarm_email
}

# ── Optional scheduled dev cost reduction (production opt-in only) ─────────
module "cost_schedule" {
  count            = var.enable_cost_schedule ? 1 : 0
  source           = "../../modules/cost-scheduler"
  environment      = "prod"
  aws_region       = var.aws_region
  timezone         = var.schedule_timezone
  rds_start_cron   = var.schedule_rds_start_cron
  ec2_start_cron   = var.schedule_ec2_start_cron
  ec2_stop_cron    = var.schedule_ec2_stop_cron
  rds_stop_cron    = var.schedule_rds_stop_cron
  ec2_instance_id  = module.ec2.instance_id
  rds_instance_id  = module.rds.db_instance_id
}

# ── Route53 DNS ───────────────────────────────────────────────────────────────
module "route53" {
  source = "../../modules/route53"

  hosted_zone_name          = var.domain_name
  apex_domain               = var.frontend_hostname
  api_subdomain             = var.api_hostname
  cloudfront_domain_name    = var.enable_cloudfront ? module.cloudfront[0].domain_name : ""
  cloudfront_hosted_zone_id = var.enable_cloudfront ? module.cloudfront[0].hosted_zone_id : ""
  frontend_direct_to_ec2   = !var.enable_cloudfront
  ec2_elastic_ip            = module.ec2.elastic_ip
  create_www_record         = var.frontend_hostname == var.domain_name

}


# Transactional operator onboarding only. No wildcard SES identities or SMTP keys.
resource "aws_iam_role_policy" "operator_ses_send" {
  name = "broandbro-prod-operator-ses-send"
  role = module.ec2.role_name
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid      = "SendOperatorTransactionalMail"
      Effect   = "Allow"
      Action   = "ses:SendEmail"
      Resource = "arn:aws:ses:${var.aws_region}:${var.expected_account_id}:identity/broandbro.in"
      Condition = {
        StringEquals = { "ses:FromAddress" = "onboarding@broandbro.in" }
      }
    }]
  })
}
