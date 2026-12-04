# Account-wide cost budget. Notifications do not cap or stop spending.
resource "aws_budgets_budget" "monthly" {
  name         = var.name
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  dynamic "notification" {
    for_each = { actual80 = { threshold = 80, type = "ACTUAL" }, actual100 = { threshold = 100, type = "ACTUAL" }, forecast100 = { threshold = 100, type = "FORECASTED" } }
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value.threshold
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value.type
      subscriber_email_addresses = var.notification_emails
    }
  }
}
