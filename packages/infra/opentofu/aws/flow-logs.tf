module "flow-logs" {
  source = "./modules/flow-logs"

  name                    = var.name
  region                  = var.region
  enable_vpc_flow_logs    = var.enable_vpc_flow_logs
  flow_log_retention_days = var.flow_log_retention_days
  flow_log_kms_key_arn    = var.flow_log_kms_key_arn
  vpc_id                  = module.network.vpc_id
}
