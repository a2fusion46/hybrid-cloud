#!/bin/bash
# vpn-manage.sh — Install, deploy, restart, and verify AWS Site-to-Site VPN
# Usage: sudo ./vpn-manage.sh [install|deploy|restart|status|verify|logs]

set -euo pipefail

# ─────────────────────────────────────────────────────────────
# Configuration — replace these or source from .env.local
# ─────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="${SCRIPT_DIR}/../.env.local"

REMOTE_CIDR="10.0.0.0/16"
LOCAL_CIDR="192.168.1.0/24"

# Load variables from .env.local if available
if [[ -f "${ENV_FILE}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source <(grep -v '^#' "${ENV_FILE}" | grep -v '^\s*$')
    set +a
    echo "✓ Loaded environment from ${ENV_FILE}"
fi

AWS_TUNNEL1="${VPN_TUNNEL1_IP:-203.0.113.x}"
AWS_TUNNEL2="${VPN_TUNNEL2_IP:-203.0.113.y}"

# ─────────────────────────────────────────────────────────────
# Color output helpers
# ─────────────────────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

info()    { echo -e "${CYAN}[INFO]${NC}  $1"; }
success() { echo -e "${GREEN}[OK]${NC}    $1"; }
warn()    { echo -e "${YELLOW}[WARN]${NC}  $1"; }
error()   { echo -e "${RED}[FAIL]${NC}  $1"; }

# ─────────────────────────────────────────────────────────────
# Functions
# ─────────────────────────────────────────────────────────────

check_root() {
    if [[ $EUID -ne 0 ]]; then
        error "This script must be run as root (sudo)"
        exit 1
    fi
}

install_strongswan() {
    info "Installing strongSwan and dependencies..."
    apt-get update -y
    apt-get install -y \
        strongswan \
        strongswan-pki \
        libcharon-extra-plugins \
        libcharon-extauth-plugins \
        libstrongswan-extra-plugins \
        net-tools \
        iptables-persistent

    success "strongSwan installed"
    strongswan version 2>/dev/null || ipsec version
}

deploy_configs() {
    info "Deploying configuration files..."

    # Backup existing configs
    for f in /etc/ipsec.conf /etc/ipsec.secrets; do
        if [[ -f "$f" ]]; then
            cp "$f" "${f}.bak.$(date +%Y%m%d%H%M%S)"
            info "Backed up ${f}"
        fi
    done

    # Deploy configs
    cp "${SCRIPT_DIR}/ipsec.conf" /etc/ipsec.conf
    cp "${SCRIPT_DIR}/ipsec.secrets" /etc/ipsec.secrets
    cp "${SCRIPT_DIR}/aws-updown.sh" /etc/ipsec.d/aws-updown.sh

    # Set permissions
    chmod 644 /etc/ipsec.conf
    chmod 600 /etc/ipsec.secrets
    chmod 755 /etc/ipsec.d/aws-updown.sh

    # Enable kernel parameters for VPN
    cat > /etc/sysctl.d/99-vpn.conf <<SYSCTL
# IPsec VPN kernel parameters
net.ipv4.ip_forward = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv4.conf.all.rp_filter = 0
net.ipv4.conf.default.rp_filter = 0
net.ipv4.conf.eth0.rp_filter = 0
SYSCTL
    sysctl -p /etc/sysctl.d/99-vpn.conf >/dev/null

    success "Configuration deployed and kernel parameters applied"
}

enable_on_boot() {
    info "Enabling strongSwan to start on boot..."

    # Enable the systemd service
    systemctl enable strongswan-starter 2>/dev/null || \
        systemctl enable strongswan 2>/dev/null || \
        systemctl enable ipsec 2>/dev/null

    # Save iptables rules to survive reboot
    netfilter-persistent save 2>/dev/null || iptables-save > /etc/iptables/rules.v4

    success "strongSwan enabled on boot"
}

restart_vpn() {
    info "Restarting strongSwan..."

    # Stop existing connections gracefully
    ipsec down aws-tunnel-1 2>/dev/null || true
    ipsec down aws-tunnel-2 2>/dev/null || true

    # Restart the service
    systemctl restart strongswan-starter 2>/dev/null || \
        systemctl restart strongswan 2>/dev/null || \
        systemctl restart ipsec 2>/dev/null

    sleep 3

    # Bring up tunnels explicitly
    ipsec up aws-tunnel-1 &
    ipsec up aws-tunnel-2 &
    wait

    success "strongSwan restarted and tunnels initiated"
}

show_status() {
    echo ""
    echo "═══════════════════════════════════════════════════════════"
    echo "  strongSwan VPN Status"
    echo "═══════════════════════════════════════════════════════════"
    echo ""

    # Service status
    info "Service status:"
    systemctl is-active strongswan-starter 2>/dev/null || \
        systemctl is-active strongswan 2>/dev/null || \
        systemctl is-active ipsec 2>/dev/null || \
        warn "Service not running"

    echo ""
    info "Security Associations (SAs):"
    ipsec statusall 2>/dev/null || warn "Could not query ipsec status"

    echo ""
    info "Tunnel interfaces:"
    ip -br link show type vti 2>/dev/null || echo "  No VTI interfaces found"

    echo ""
    info "Routes to ${REMOTE_CIDR}:"
    ip route show match "${REMOTE_CIDR}" 2>/dev/null || echo "  No routes found"
}

verify_tunnel() {
    echo ""
    echo "═══════════════════════════════════════════════════════════"
    echo "  VPN Tunnel Verification"
    echo "═══════════════════════════════════════════════════════════"
    echo ""

    local exit_code=0

    # 1. Check strongSwan service
    info "1/6  Checking strongSwan service..."
    if systemctl is-active --quiet strongswan-starter 2>/dev/null || \
       systemctl is-active --quiet strongswan 2>/dev/null || \
       systemctl is-active --quiet ipsec 2>/dev/null; then
        success "strongSwan service is running"
    else
        error "strongSwan service is NOT running"
        exit_code=1
    fi

    # 2. Check IKE SAs
    info "2/6  Checking IKE Security Associations..."
    local sa_count
    sa_count=$(ipsec statusall 2>/dev/null | grep -c "ESTABLISHED" || echo "0")
    if [[ "${sa_count}" -gt 0 ]]; then
        success "Found ${sa_count} ESTABLISHED IKE SA(s)"
    else
        error "No ESTABLISHED IKE SAs found"
        exit_code=1
    fi

    # 3. Check CHILD SAs
    info "3/6  Checking CHILD (IPsec) Security Associations..."
    local child_count
    child_count=$(ipsec statusall 2>/dev/null | grep -c "INSTALLED" || echo "0")
    if [[ "${child_count}" -gt 0 ]]; then
        success "Found ${child_count} INSTALLED CHILD SA(s)"
    else
        error "No INSTALLED CHILD SAs found"
        exit_code=1
    fi

    # 4. Check tunnel endpoint reachability
    info "4/6  Pinging AWS tunnel endpoints (ICMP)..."
    for tunnel_ip in "${AWS_TUNNEL1}" "${AWS_TUNNEL2}"; do
        if ping -c 2 -W 3 "${tunnel_ip}" &>/dev/null; then
            success "Tunnel endpoint ${tunnel_ip} is reachable"
        else
            warn "Tunnel endpoint ${tunnel_ip} is NOT reachable (ICMP may be blocked)"
        fi
    done

    # 5. Check route to remote CIDR
    info "5/6  Checking route to ${REMOTE_CIDR}..."
    if ip route get "10.0.1.1" 2>/dev/null | grep -q "vti"; then
        success "Route to ${REMOTE_CIDR} exists via VTI"
    else
        warn "No VTI route to ${REMOTE_CIDR} (may use policy-based routing)"
    fi

    # 6. Check IP forwarding
    info "6/6  Checking kernel IP forwarding..."
    local fwd
    fwd=$(cat /proc/sys/net/ipv4/ip_forward)
    if [[ "${fwd}" == "1" ]]; then
        success "IP forwarding is enabled"
    else
        error "IP forwarding is DISABLED"
        exit_code=1
    fi

    echo ""
    echo "═══════════════════════════════════════════════════════════"
    if [[ ${exit_code} -eq 0 ]]; then
        success "All checks passed — VPN tunnel is operational"
    else
        error "Some checks failed — review output above"
    fi
    echo "═══════════════════════════════════════════════════════════"

    return ${exit_code}
}

show_logs() {
    info "Recent strongSwan logs (last 50 lines):"
    journalctl -u strongswan-starter --no-pager -n 50 2>/dev/null || \
        journalctl -u strongswan --no-pager -n 50 2>/dev/null || \
        journalctl -u ipsec --no-pager -n 50 2>/dev/null || \
        tail -50 /var/log/syslog | grep -i "charon\|ipsec\|strongswan"
}

usage() {
    echo "Usage: sudo $0 {install|deploy|restart|status|verify|logs|full-setup}"
    echo ""
    echo "Commands:"
    echo "  install     Install strongSwan and dependencies"
    echo "  deploy      Deploy config files and set kernel parameters"
    echo "  restart     Restart strongSwan and bring up tunnels"
    echo "  status      Show current VPN status and SAs"
    echo "  verify      Run verification checks on the tunnel"
    echo "  logs        Show recent strongSwan logs"
    echo "  full-setup  Run install → deploy → enable → restart → verify"
    exit 1
}

# ─────────────────────────────────────────────────────────────
# Main
# ─────────────────────────────────────────────────────────────
check_root

case "${1:-}" in
    install)    install_strongswan ;;
    deploy)     deploy_configs ;;
    restart)    restart_vpn ;;
    status)     show_status ;;
    verify)     verify_tunnel ;;
    logs)       show_logs ;;
    full-setup)
        install_strongswan
        deploy_configs
        enable_on_boot
        restart_vpn
        sleep 5
        verify_tunnel
        ;;
    *)          usage ;;
esac
