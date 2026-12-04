module "network" {
  source = "./modules/network"

  name               = var.name
  availability_zones = var.availability_zones
  vpc_cidr           = var.vpc_cidr
}
