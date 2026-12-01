output "vpc_id" {
  value = aws_vpc.main.id
}

output "app_subnet_ids" {
  value = [for az in var.availability_zones : aws_subnet.app[az].id]
}

output "cluster_name" {
  value = aws_eks_cluster.main.name
}

output "postgres_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "postgres_master_secret_arn" {
  value = aws_db_instance.postgres.master_user_secret[0].secret_arn
}

output "valkey_endpoint" {
  value = aws_elasticache_replication_group.cache.primary_endpoint_address
}

output "project_waf_arn" {
  value = try(aws_wafv2_web_acl.project[0].arn, null)
}
