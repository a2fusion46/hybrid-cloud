# ─────────────────────────────────────────────────────────────
# RDS MySQL – Private subnet, encrypted storage
# ─────────────────────────────────────────────────────────────

resource "aws_db_subnet_group" "main" {
  name        = "${local.project}-db-subnet-group"
  description = "Private subnets for RDS"
  subnet_ids  = [aws_subnet.private_a.id, aws_subnet.private_b.id]

  tags = {
    Name = "${local.project}-db-subnet-group"
  }
}

resource "aws_db_parameter_group" "mysql" {
  name        = "${local.project}-mysql-params"
  family      = "mysql8.0"
  description = "Custom parameter group for hybrid-cloud MySQL"

  parameter {
    name  = "character_set_server"
    value = "utf8mb4"
  }

  parameter {
    name  = "collation_server"
    value = "utf8mb4_unicode_ci"
  }

  parameter {
    name         = "slow_query_log"
    value        = "1"
    apply_method = "pending-reboot"
  }

  parameter {
    name  = "long_query_time"
    value = "2"
  }

  tags = {
    Name = "${local.project}-mysql-params"
  }
}

resource "aws_db_instance" "mysql" {
  identifier = "${local.project}-mysql"

  engine                = "mysql"
  engine_version        = "8.0"
  instance_class        = var.db_instance_class
  allocated_storage     = 20
  max_allocated_storage = 100 # autoscaling upper bound
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = var.db_name
  username = var.db_username
  password = var.db_password
  port     = local.mysql_port

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  parameter_group_name   = aws_db_parameter_group.mysql.name

  multi_az            = false
  publicly_accessible = false

  backup_retention_period = 0
  backup_window           = "03:00-04:00"
  maintenance_window      = "sun:04:30-sun:05:30"

  skip_final_snapshot       = false
  final_snapshot_identifier = "${local.project}-mysql-final-snapshot"
  copy_tags_to_snapshot     = true

  deletion_protection          = true
  performance_insights_enabled = false
  monitoring_interval          = 60

  # Enhanced monitoring IAM role
  monitoring_role_arn = aws_iam_role.rds_monitoring.arn

  tags = {
    Name = "${local.project}-mysql"
  }
}

# ─────────────────────────────────────────────────────────────
# RDS Enhanced Monitoring IAM Role
# ─────────────────────────────────────────────────────────────

resource "aws_iam_role" "rds_monitoring" {
  name = "${local.project}-rds-monitoring-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "monitoring.rds.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Name = "${local.project}-rds-monitoring-role"
  }
}

resource "aws_iam_role_policy_attachment" "rds_monitoring" {
  role       = aws_iam_role.rds_monitoring.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
}
