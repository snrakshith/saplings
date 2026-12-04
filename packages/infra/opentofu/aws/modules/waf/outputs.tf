output "project_waf_arn" {
  value = try(aws_wafv2_web_acl.project[0].arn, null)
}
