variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_id" {
  type = string
}

variable "ami_id" {
  type = string
}

variable "instance_type" {
  type    = string
  default = "m6i.large"
}

variable "kms_key_arn" {
  type = string
}

variable "instance_profile_name" {
  type        = string
  description = "Existing least-privilege SSM instance profile."
}

variable "egress_cidr" {
  type        = string
  description = "Approved IPv4 HTTPS egress destination, such as a VPC endpoint range."
  validation {
    condition     = can(cidrnetmask(var.egress_cidr)) && var.egress_cidr != "0.0.0.0/0"
    error_message = "Supply a restricted IPv4 range."
  }
}
