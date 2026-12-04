module "waf" {
  source = "./modules/waf"

  name                 = var.name
  project_alb_arn      = var.project_alb_arn
  project_waf_ip_limit = var.project_waf_ip_limit
}
