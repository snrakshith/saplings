# Optional regional protection for a separately provisioned ALB. Not an NLB.
resource "aws_wafv2_web_acl" "project" {
  count = var.project_alb_arn == null ? 0 : 1
  name  = "${var.name}-project"
  scope = "REGIONAL"

  default_action {
    allow {}
  }

  rule {
    name     = "source-ip-rate"
    priority = 0
    action {
      block {}
    }
    statement {
      rate_based_statement {
        limit              = var.project_waf_ip_limit
        aggregate_key_type = "IP"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "source-ip-rate"
      sampled_requests_enabled   = false
    }
  }

  rule {
    name     = "aws-ip-reputation"
    priority = 10
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesAmazonIpReputationList"
        vendor_name = "AWS"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "aws-ip-reputation"
      sampled_requests_enabled   = false
    }
  }

  rule {
    name     = "aws-known-bad-inputs"
    priority = 20
    override_action {
      none {}
    }
    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
        vendor_name = "AWS"
      }
    }
    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "aws-known-bad-inputs"
      sampled_requests_enabled   = false
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.name}-project"
    sampled_requests_enabled   = false
  }
}

resource "aws_wafv2_web_acl_association" "project" {
  count        = var.project_alb_arn == null ? 0 : 1
  resource_arn = var.project_alb_arn
  web_acl_arn  = aws_wafv2_web_acl.project[0].arn
}
