module "eks" {
  source = "./modules/eks"

  name                        = var.name
  cluster_version             = var.cluster_version
  cluster_admin_principal_arn = var.cluster_admin_principal_arn
  node_instance_types         = var.node_instance_types
  app_subnet_ids              = module.network.app_subnet_ids
}
