module "data" {
  source = "./modules/data"

  name                     = var.name
  postgres_engine_version  = var.postgres_engine_version
  postgres_instance_class  = var.postgres_instance_class
  valkey_engine_version    = var.valkey_engine_version
  valkey_node_type         = var.valkey_node_type
  valkey_auth_token        = var.valkey_auth_token
  vpc_id                   = module.network.vpc_id
  client_security_group_id = module.eks.cluster_security_group_id
  data_subnet_ids          = module.network.data_subnet_ids
}
