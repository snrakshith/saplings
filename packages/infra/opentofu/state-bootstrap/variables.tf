variable "region" {
  type = string
}

variable "bucket_name" {
  type = string
  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$", var.bucket_name))
    error_message = "Use a globally unique lowercase S3 bucket name."
  }
}

variable "lock_table_name" {
  type = string
  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]{3,255}$", var.lock_table_name))
    error_message = "Use a valid DynamoDB table name."
  }
}
