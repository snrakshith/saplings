variable "name" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,23}$", var.name)) && !endswith(var.name, "-")
    error_message = "Use a 3–24 character lowercase resource prefix, without a trailing hyphen."
  }
}

variable "postgres_engine_version" {
  type        = string
  description = "Select an available RDS PostgreSQL version in the chosen region."
}

variable "postgres_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "valkey_engine_version" {
  type        = string
  description = "Select an available ElastiCache Valkey version in the chosen region."
}

variable "valkey_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "valkey_auth_token" {
  type        = string
  sensitive   = true
  description = "Supply a randomly generated token via a protected secret input; it is stored in state."
  validation {
    condition     = can(regex("^[A-Za-z0-9]{32,128}$", var.valkey_auth_token))
    error_message = "Use 32–128 random alphanumeric characters."
  }
}

variable "vpc_id" {
  type = string
}

variable "client_security_group_id" {
  type = string
}

variable "data_subnet_ids" {
  type = list(string)
}
