output "vpc_id" {
  value = module.network.vpc_id
}

output "public_subnet_ids" {
  value = module.network.public_subnet_ids
}

output "app_subnet_ids" {
  value = module.network.app_subnet_ids
}

output "data_subnet_ids" {
  value = module.network.data_subnet_ids
}

output "cluster_name" {
  value = module.eks.cluster_name
}

output "postgres_endpoint" {
  value = module.data.postgres_endpoint
}

output "postgres_master_secret_arn" {
  value = module.data.postgres_master_secret_arn
}

output "valkey_endpoint" {
  value = module.data.valkey_endpoint
}

output "project_waf_arn" {
  value = module.waf.project_waf_arn
}

output "flow_log_group_name" {
  value = module.flow-logs.log_group_name
}
