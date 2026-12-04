variable "name" {
  type = string
}

variable "monthly_usd" {
  type = number
  validation {
    condition     = var.monthly_usd >= 1 && var.monthly_usd <= 1000000
    error_message = "Supply a reviewed monthly budget between 1 and 1000000 USD."
  }
}

variable "notification_emails" {
  type = set(string)
  validation {
    condition = length(var.notification_emails) >= 1 && length(var.notification_emails) <= 10 && alltrue([
      for email in var.notification_emails : can(regex("^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$", email))
    ])
    error_message = "Supply one to ten valid billing notification email addresses."
  }
}
