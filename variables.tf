# ─────────────────────────────────────────────────────────────
# Variables
# ─────────────────────────────────────────────────────────────

variable "aws_region" {
  description = "AWS region for all resources"
  type        = string
  default     = "ap-south-1"
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "public_subnet_cidr" {
  description = "CIDR block for the public subnet A"
  type        = string
  default     = "10.0.1.0/24"
}

variable "public_subnet_b_cidr" {
  description = "CIDR block for the public subnet B (required for ALB)"
  type        = string
  default     = "10.0.4.0/24"
}

variable "private_subnet_cidr" {
  description = "CIDR block for the private subnet"
  type        = string
  default     = "10.0.2.0/24"
}

variable "onprem_cidr" {
  description = "CIDR block for the on-premises network"
  type        = string
  default     = "192.168.1.0/24"
}

variable "db_name" {
  description = "Name of the RDS MySQL database"
  type        = string
  default     = "hybriddb"
}

variable "db_username" {
  description = "Master username for the RDS instance"
  type        = string
  default     = "admin"
  sensitive   = true
}

variable "db_password" {
  description = "Master password for the RDS instance"
  type        = string
  sensitive   = true
}

variable "ec2_key_pair_name" {
  description = "Name of the EC2 key pair for SSH access"
  type        = string
  default     = "hybrid-cloud-key"
}

variable "s3_bucket_name" {
  description = "Name of the S3 bucket"
  type        = string
  default     = "hybrid-cloud-bucket-yourname"
}

variable "ec2_instance_type" {
  description = "EC2 instance type for the Auto Scaling Group"
  type        = string
  default     = "t3.micro"
}

variable "db_instance_class" {
  description = "Instance class for the RDS database"
  type        = string
  default     = "db.t3.micro"
}

variable "vpn_tunnel1_psk" {
  description = "Pre-shared key for VPN tunnel 1"
  type        = string
  sensitive   = true
  default     = ""
}

variable "vpn_tunnel2_psk" {
  description = "Pre-shared key for VPN tunnel 2"
  type        = string
  sensitive   = true
  default     = ""
}

variable "onprem_gateway_ip" {
  description = "Public IP of the on-premises VPN gateway"
  type        = string
  default     = "203.0.113.1"
}

variable "onprem_bgp_asn" {
  description = "BGP ASN of the on-premises gateway"
  type        = number
  default     = 65000
}
