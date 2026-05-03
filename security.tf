# ─────────────────────────────────────────────────────────────
# Security Groups
# ─────────────────────────────────────────────────────────────

# --- ALB Security Group ---
resource "aws_security_group" "alb" {
  name        = "${local.project}-alb-sg"
  description = "Allow HTTP from anywhere"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name = "${local.project}-alb-sg"
  }
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  security_group_id = aws_security_group.alb.id
  description       = "HTTP from anywhere"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
  cidr_ipv4         = "0.0.0.0/0"

  tags = {
    Name = "${local.project}-alb-http"
  }
}

resource "aws_vpc_security_group_egress_rule" "alb_all_out" {
  security_group_id = aws_security_group.alb.id
  description       = "Allow all outbound traffic"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"

  tags = {
    Name = "${local.project}-alb-egress-all"
  }
}

# --- EC2 Security Group ---
resource "aws_security_group" "ec2" {
  name        = "${local.project}-ec2-sg"
  description = "Allow SSH from on-premises, HTTP from ALB, and all outbound"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name = "${local.project}-ec2-sg"
  }
}

resource "aws_vpc_security_group_ingress_rule" "ec2_http_from_alb" {
  security_group_id            = aws_security_group.ec2.id
  description                  = "HTTP from ALB"
  from_port                    = 80
  to_port                      = 80
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.alb.id

  tags = {
    Name = "${local.project}-ec2-http-from-alb"
  }
}

resource "aws_vpc_security_group_ingress_rule" "ec2_http_direct" {
  security_group_id = aws_security_group.ec2.id
  description       = "HTTP direct from anywhere for burst instances"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
  cidr_ipv4         = "0.0.0.0/0"

  tags = {
    Name = "${local.project}-ec2-http-direct"
  }
}

resource "aws_vpc_security_group_ingress_rule" "ec2_ssh_onprem" {
  security_group_id = aws_security_group.ec2.id
  description       = "SSH from on-premises network"
  from_port         = local.ssh_port
  to_port           = local.ssh_port
  ip_protocol       = "tcp"
  cidr_ipv4         = var.onprem_cidr

  tags = {
    Name = "${local.project}-ec2-ssh-onprem"
  }
}

resource "aws_vpc_security_group_ingress_rule" "ec2_icmp_onprem" {
  security_group_id = aws_security_group.ec2.id
  description       = "ICMP (ping) from on-premises for diagnostics"
  from_port         = -1
  to_port           = -1
  ip_protocol       = "icmp"
  cidr_ipv4         = var.onprem_cidr

  tags = {
    Name = "${local.project}-ec2-icmp-onprem"
  }
}

resource "aws_vpc_security_group_egress_rule" "ec2_all_out" {
  security_group_id = aws_security_group.ec2.id
  description       = "Allow all outbound traffic"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"

  tags = {
    Name = "${local.project}-ec2-egress-all"
  }
}

# --- RDS Security Group (MySQL from EC2 SG only) ---
resource "aws_security_group" "rds" {
  name        = "${local.project}-rds-sg"
  description = "Allow MySQL from EC2 security group only"
  vpc_id      = aws_vpc.main.id

  tags = {
    Name = "${local.project}-rds-sg"
  }
}

resource "aws_vpc_security_group_ingress_rule" "rds_mysql_from_ec2" {
  security_group_id            = aws_security_group.rds.id
  description                  = "MySQL from EC2 instances"
  from_port                    = local.mysql_port
  to_port                      = local.mysql_port
  ip_protocol                  = "tcp"
  referenced_security_group_id = aws_security_group.ec2.id

  tags = {
    Name = "${local.project}-rds-mysql-from-ec2"
  }
}

resource "aws_vpc_security_group_egress_rule" "rds_all_out" {
  security_group_id = aws_security_group.rds.id
  description       = "Allow all outbound traffic"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"

  tags = {
    Name = "${local.project}-rds-egress-all"
  }
}
