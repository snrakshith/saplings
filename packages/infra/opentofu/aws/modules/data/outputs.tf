output "postgres_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "postgres_master_secret_arn" {
  value = aws_db_instance.postgres.master_user_secret[0].secret_arn
}

output "valkey_endpoint" {
  value = aws_elasticache_replication_group.cache.primary_endpoint_address
}
