output "log_group_name" {
  value = try(aws_cloudwatch_log_group.vpc_flow[0].name, null)
}
