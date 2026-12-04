output "vpc_id" {
  value = aws_vpc.main.id
}

output "public_subnet_ids" {
  value = [for az in var.availability_zones : aws_subnet.public[az].id]
}

output "app_subnet_ids" {
  value      = [for az in var.availability_zones : aws_subnet.app[az].id]
  depends_on = [aws_route.app, aws_route_table_association.app]
}

output "data_subnet_ids" {
  value      = [for az in var.availability_zones : aws_subnet.data[az].id]
  depends_on = [aws_route_table_association.data]
}
