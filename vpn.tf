# ─────────────────────────────────────────────────────────────
# VPN Gateway – Site-to-Site VPN for hybrid connectivity
# ─────────────────────────────────────────────────────────────

resource "aws_vpn_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name = "${local.project}-vgw"
  }
}

resource "aws_customer_gateway" "onprem" {
  bgp_asn    = var.onprem_bgp_asn
  ip_address = var.onprem_gateway_ip
  type       = "ipsec.1"

  tags = {
    Name = "${local.project}-cgw"
  }
}

resource "aws_vpn_connection" "main" {
  vpn_gateway_id      = aws_vpn_gateway.main.id
  customer_gateway_id = aws_customer_gateway.onprem.id
  type                = "ipsec.1"
  static_routes_only  = true

  tunnel1_preshared_key = var.vpn_tunnel1_psk != "" ? var.vpn_tunnel1_psk : null
  tunnel2_preshared_key = var.vpn_tunnel2_psk != "" ? var.vpn_tunnel2_psk : null

  tags = {
    Name = "${local.project}-vpn"
  }
}

resource "aws_vpn_connection_route" "onprem" {
  vpn_connection_id      = aws_vpn_connection.main.id
  destination_cidr_block = var.onprem_cidr
}

# Propagate VPN routes into route tables
resource "aws_vpn_gateway_route_propagation" "public" {
  vpn_gateway_id = aws_vpn_gateway.main.id
  route_table_id = aws_route_table.public.id
}

resource "aws_vpn_gateway_route_propagation" "private" {
  vpn_gateway_id = aws_vpn_gateway.main.id
  route_table_id = aws_route_table.private.id
}
