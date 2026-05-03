# ─────────────────────────────────────────────────────────────
# Locals – single source of truth for repeated values
# ─────────────────────────────────────────────────────────────

locals {
  project     = "hybrid-cloud"
  environment = "production"

  common_tags = {
    Project     = local.project
    Environment = local.environment
    ManagedBy   = "Terraform"
  }

  availability_zone_a = "${var.aws_region}a"
  availability_zone_b = "${var.aws_region}b"

  # Ubuntu 22.04 LTS HVM AMI for ap-south-1 (Canonical official)
  ubuntu_ami = "ami-0f58b397bc5c1f2e8"

  mysql_port = 3306
  ssh_port   = 22
}
