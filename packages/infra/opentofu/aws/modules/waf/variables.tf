variable "name" {
  type = string
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,23}$", var.name)) && !endswith(var.name, "-")
    error_message = "Use a 3–24 character lowercase resource prefix, without a trailing hyphen."
  }
}

variable "project_alb_arn" {
  type        = string
  default     = null
  description = "Optional ARN of an existing regional application load balancer in this account and region; enables chargeable WAF protection."
  validation {
    condition     = var.project_alb_arn == null || can(regex("^arn:[^:]+:elasticloadbalancing:[a-z0-9-]+:[0-9]{12}:loadbalancer/app/[^/]+/[a-f0-9]+$", var.project_alb_arn))
    error_message = "Supply an ALB ARN, not an NLB or listener ARN."
  }
}

variable "project_waf_ip_limit" {
  type        = number
  default     = 2000
  description = "Approximate requests per source IP per five minutes; review for shared NAT clients."
  validation {
    condition     = var.project_waf_ip_limit >= 100 && var.project_waf_ip_limit <= 100000 && floor(var.project_waf_ip_limit) == var.project_waf_ip_limit
    error_message = "Use an integer from 100 to 100000."
  }
}
