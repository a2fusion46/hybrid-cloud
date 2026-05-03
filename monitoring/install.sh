#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# install.sh — Install node_exporter as a systemd service
# Usage: sudo ./install.sh
# ═══════════════════════════════════════════════════════════════
set -euo pipefail

NODE_EXPORTER_VERSION="1.8.1"
NODE_EXPORTER_USER="node_exporter"
ARCH="linux-amd64"
DOWNLOAD_URL="https://github.com/prometheus/node_exporter/releases/download/v${NODE_EXPORTER_VERSION}/node_exporter-${NODE_EXPORTER_VERSION}.${ARCH}.tar.gz"
INSTALL_DIR="/usr/local/bin"
TEXTFILE_DIR="/var/lib/node_exporter/textfile_collector"

G='\033[0;32m'; Y='\033[1;33m'; C='\033[0;36m'; N='\033[0m'
log()  { echo -e "${C}[$(date +%H:%M:%S)]${N} $1"; }
ok()   { echo -e "${G}[✓]${N} $1"; }
skip() { echo -e "${Y}[SKIP]${N} $1"; }

[[ $EUID -ne 0 ]] && { echo "Run as root (sudo)"; exit 1; }

# ── 1. Create dedicated user ───────────────────────────────
log "Creating node_exporter user..."
if id "${NODE_EXPORTER_USER}" &>/dev/null; then
    skip "User ${NODE_EXPORTER_USER} exists"
else
    useradd --no-create-home --shell /bin/false "${NODE_EXPORTER_USER}"
    ok "User ${NODE_EXPORTER_USER} created"
fi

# ── 2. Download and install binary ─────────────────────────
if [[ -f "${INSTALL_DIR}/node_exporter" ]]; then
    CURRENT_VER=$("${INSTALL_DIR}/node_exporter" --version 2>&1 | head -1 | grep -oP 'version \K[0-9.]+' || echo "unknown")
    if [[ "$CURRENT_VER" == "$NODE_EXPORTER_VERSION" ]]; then
        skip "node_exporter ${NODE_EXPORTER_VERSION} already installed"
    else
        log "Upgrading node_exporter from ${CURRENT_VER} to ${NODE_EXPORTER_VERSION}..."
    fi
fi

if [[ ! -f "${INSTALL_DIR}/node_exporter" ]] || ! "${INSTALL_DIR}/node_exporter" --version 2>&1 | grep -q "${NODE_EXPORTER_VERSION}"; then
    log "Downloading node_exporter v${NODE_EXPORTER_VERSION}..."
    cd /tmp
    wget -q "${DOWNLOAD_URL}" -O node_exporter.tar.gz
    tar xzf node_exporter.tar.gz
    cp "node_exporter-${NODE_EXPORTER_VERSION}.${ARCH}/node_exporter" "${INSTALL_DIR}/"
    chown "${NODE_EXPORTER_USER}:${NODE_EXPORTER_USER}" "${INSTALL_DIR}/node_exporter"
    chmod 755 "${INSTALL_DIR}/node_exporter"
    rm -rf node_exporter.tar.gz "node_exporter-${NODE_EXPORTER_VERSION}.${ARCH}"
    ok "node_exporter ${NODE_EXPORTER_VERSION} installed to ${INSTALL_DIR}"
fi

# ── 3. Create textfile collector directory ─────────────────
mkdir -p "${TEXTFILE_DIR}"
chown "${NODE_EXPORTER_USER}:${NODE_EXPORTER_USER}" "${TEXTFILE_DIR}"
ok "Textfile collector dir: ${TEXTFILE_DIR}"

# ── 4. Create systemd unit ─────────────────────────────────
log "Creating systemd service..."
cat > /etc/systemd/system/node_exporter.service <<EOF
[Unit]
Description=Prometheus Node Exporter
Documentation=https://github.com/prometheus/node_exporter
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
User=${NODE_EXPORTER_USER}
Group=${NODE_EXPORTER_USER}
ExecStart=${INSTALL_DIR}/node_exporter \\
    --web.listen-address=":9100" \\
    --web.telemetry-path="/metrics" \\
    --collector.textfile.directory="${TEXTFILE_DIR}" \\
    --collector.filesystem.mount-points-exclude="^/(sys|proc|dev|host|etc)($$|/)" \\
    --collector.netclass.ignored-devices="^(veth|docker|br-).*" \\
    --collector.systemd \\
    --collector.processes
Restart=always
RestartSec=5
SyslogIdentifier=node_exporter

# Hardening
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
ProtectControlGroups=yes
ProtectKernelModules=yes
ReadWritePaths=${TEXTFILE_DIR}

[Install]
WantedBy=multi-user.target
EOF

# ── 5. Enable and start ───────────────────────────────────
systemctl daemon-reload
systemctl enable node_exporter
systemctl restart node_exporter

sleep 2
if systemctl is-active --quiet node_exporter; then
    ok "node_exporter running on :9100"
    curl -s http://localhost:9100/metrics | head -3
else
    echo "FAILED — check: journalctl -u node_exporter -n 20"
    exit 1
fi

# ── 6. VPN health textfile metric (cron) ──────────────────
log "Setting up VPN health probe cron..."
cat > /usr/local/bin/vpn-health-probe.sh <<'SCRIPT'
#!/bin/bash
# Writes VPN tunnel health as a Prometheus textfile metric
TEXTFILE="/var/lib/node_exporter/textfile_collector/vpn_health.prom"
T1_IP="${VPN_TUNNEL1_IP:-203.0.113.x}"
T2_IP="${VPN_TUNNEL2_IP:-203.0.113.y}"

T1_UP=0; T2_UP=0
ping -c 2 -W 3 "$T1_IP" &>/dev/null && T1_UP=1
ping -c 2 -W 3 "$T2_IP" &>/dev/null && T2_UP=1

cat > "$TEXTFILE" <<PROM
# HELP vpn_tunnel_up Whether the VPN tunnel is reachable (1=up, 0=down)
# TYPE vpn_tunnel_up gauge
vpn_tunnel_up{tunnel="1",peer="${T1_IP}"} ${T1_UP}
vpn_tunnel_up{tunnel="2",peer="${T2_IP}"} ${T2_UP}
# HELP vpn_tunnels_total Total number of VPN tunnels
# TYPE vpn_tunnels_total gauge
vpn_tunnels_total 2
PROM
SCRIPT
chmod +x /usr/local/bin/vpn-health-probe.sh

if ! crontab -l 2>/dev/null | grep -q "vpn-health-probe"; then
    (crontab -l 2>/dev/null; echo "* * * * * /usr/local/bin/vpn-health-probe.sh") | crontab -
    ok "VPN health cron installed (every minute)"
else
    skip "VPN health cron already exists"
fi

# Run once immediately
/usr/local/bin/vpn-health-probe.sh
ok "VPN metrics written to ${TEXTFILE_DIR}/vpn_health.prom"

echo ""
echo "═══════════════════════════════════════════════════════"
echo "  node_exporter v${NODE_EXPORTER_VERSION} ready"
echo "  Metrics: http://localhost:9100/metrics"
echo "  Service: systemctl status node_exporter"
echo "═══════════════════════════════════════════════════════"
