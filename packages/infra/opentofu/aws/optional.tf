variable "private_vm" {
  type = object({
    ami_id                = string
    instance_type         = string
    kms_key_arn           = string
    instance_profile_name = string
    egress_cidr           = string
  })
  default = null
}

variable "object_storage" {
  type = object({
    bucket_name               = string
    kms_key_arn               = string
    noncurrent_retention_days = number
  })
  default = null
}

module "private_vm" {
  count  = var.private_vm == null ? 0 : 1
  source = "./modules/ec2"

  name                  = "${var.name}-vm"
  vpc_id                = module.network.vpc_id
  subnet_id             = module.network.app_subnet_ids[0]
  ami_id                = var.private_vm.ami_id
  instance_type         = var.private_vm.instance_type
  kms_key_arn           = var.private_vm.kms_key_arn
  instance_profile_name = var.private_vm.instance_profile_name
  egress_cidr           = var.private_vm.egress_cidr
}

module "object_storage" {
  count  = var.object_storage == null ? 0 : 1
  source = "./modules/storage"

  bucket_name               = var.object_storage.bucket_name
  kms_key_arn               = var.object_storage.kms_key_arn
  noncurrent_retention_days = var.object_storage.noncurrent_retention_days
}

output "private_vm_id" {
  value = try(module.private_vm[0].instance_id, null)
}

output "object_storage_bucket_arn" {
  value = try(module.object_storage[0].bucket_arn, null)
}

variable "account_budget" {
  type = object({
    monthly_usd         = number
    notification_emails = set(string)
  })
  default = null
}

module "account_budget" {
  count  = var.account_budget == null ? 0 : 1
  source = "./modules/budget"

  name                = "${var.name}-account-monthly"
  monthly_usd         = var.account_budget.monthly_usd
  notification_emails = var.account_budget.notification_emails
}
