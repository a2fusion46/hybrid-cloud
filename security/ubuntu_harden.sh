#!/bin/bash
# ubuntu_harden.sh — Idempotent security hardening for Ubuntu 22.04
# Usage: sudo ./ubuntu_harden.sh
set -euo pipefail

SSHD_HARDENING="/etc/ssh/sshd_config.d/99-hardening.conf"
FAIL2BAN_LOCAL="/etc/fail2ban/jail.local"
SYSCTL_HARDENING="/etc/sysctl.d/99-security.conf"
AUDIT_RULES="/etc/audit/rules.d/hybrid-cloud.rules"
ONPREM_CIDR="192.168.1.0/24"
AWS_VPC_CIDR="10.0.0.0/16"
LOG="/var/log/ubuntu_harden.log"

G='\033[0;32m'; Y='\033[1;33m'; C='\033[0;36m'; N='\033[0m'
log()  { echo -e "${C}[$(date +%H:%M:%S)]${N} $1" | tee -a "$LOG"; }
ok()   { echo -e "${G}[✓]${N} $1" | tee -a "$LOG"; }
skip() { echo -e "${Y}[SKIP]${N} $1" | tee -a "$LOG"; }

[[ $EUID -ne 0 ]] && { echo "Run as root"; exit 1; }

echo ""; log "═══ Ubuntu 22.04 Hardening — $(date) ═══"; echo ""
apt-get update -qq

# ── 1. SSH: disable root, key-only, protocol hardening ──────
log "─── SSH Hardening ───"
if [[ -f "$SSHD_HARDENING" ]] && grep -q "hybrid-cloud" "$SSHD_HARDENING" 2>/dev/null; then
    skip "SSH hardening (already applied)"
else
    mkdir -p /etc/ssh/sshd_config.d
    cat > "$SSHD_HARDENING" <<'EOF'
# hybrid-cloud hardening
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
ChallengeResponseAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
PermitEmptyPasswords no
MaxAuthTries 3
MaxSessions 3
LoginGraceTime 30
ClientAliveInterval 300
ClientAliveCountMax 2
X11Forwarding no
AllowTcpForwarding no
AllowAgentForwarding no
Protocol 2
Ciphers aes256-gcm@openssh.com,chacha20-poly1305@openssh.com,aes256-ctr
MACs hmac-sha2-512-etm@openssh.com,hmac-sha2-256-etm@openssh.com
KexAlgorithms curve25519-sha256,curve25519-sha256@libssh.org
LogLevel VERBOSE
Banner /etc/ssh/banner
EOF
    cat > /etc/ssh/banner <<'EOF'
══════════════════════════════════════════════
 AUTHORIZED ACCESS ONLY — Hybrid Cloud Node
 All connections are monitored and logged.
══════════════════════════════════════════════
EOF
    sshd -t 2>/dev/null && systemctl reload sshd && ok "SSH hardened" || { rm -f "$SSHD_HARDENING"; log "SSH config failed"; }
fi

# ── 2. UFW Firewall ─────────────────────────────────────────
log "─── UFW Firewall ───"
apt-get install -y ufw > /dev/null 2>&1
if ufw status | grep -q "$ONPREM_CIDR.*22/tcp" 2>/dev/null; then
    skip "UFW rules (already applied)"
else
    ufw --force reset > /dev/null 2>&1
    ufw default deny incoming
    ufw default allow outgoing
    ufw allow from "$ONPREM_CIDR" to any port 22 proto tcp comment "SSH on-prem"
    ufw allow 500/udp comment "IKE"
    ufw allow 4500/udp comment "NAT-T"
    ufw allow proto esp comment "ESP"
    ufw allow from "$AWS_VPC_CIDR" comment "AWS VPC via VPN"
    ufw limit ssh comment "Rate-limit SSH"
    ufw --force enable
    ufw logging medium
    ok "UFW: deny-all, SSH from on-prem, IPsec, AWS VPC allowed"
fi

# ── 3. Fail2ban ─────────────────────────────────────────────
log "─── Fail2Ban ───"
apt-get install -y fail2ban > /dev/null 2>&1
if [[ -f "$FAIL2BAN_LOCAL" ]] && grep -q "hybrid-cloud" "$FAIL2BAN_LOCAL" 2>/dev/null; then
    skip "Fail2ban config (already applied)"
else
    cat > "$FAIL2BAN_LOCAL" <<'EOF'
# hybrid-cloud hardening
[DEFAULT]
bantime   = 3600
findtime  = 600
maxretry  = 3
banaction = ufw
backend   = systemd

[sshd]
enabled  = true
port     = ssh
filter   = sshd
logpath  = /var/log/auth.log
maxretry = 3
bantime  = 7200

[recidive]
enabled  = true
filter   = recidive
logpath  = /var/log/fail2ban.log
bantime  = 604800
findtime = 86400
maxretry = 3
EOF
    systemctl enable fail2ban && systemctl restart fail2ban
    ok "Fail2ban: SSH jail + 7-day recidive ban"
fi

# ── 4. Kernel Hardening ─────────────────────────────────────
log "─── Kernel Hardening ───"
if [[ -f "$SYSCTL_HARDENING" ]] && grep -q "hybrid-cloud" "$SYSCTL_HARDENING" 2>/dev/null; then
    skip "Kernel hardening (already applied)"
else
    cat > "$SYSCTL_HARDENING" <<'EOF'
# hybrid-cloud hardening
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.default.send_redirects = 0
net.ipv4.conf.all.log_martians = 1
net.ipv4.tcp_syncookies = 1
net.ipv4.icmp_echo_ignore_broadcasts = 1
net.ipv4.icmp_ignore_bogus_error_responses = 1
kernel.dmesg_restrict = 1
kernel.kptr_restrict = 2
kernel.randomize_va_space = 2
kernel.perf_event_paranoid = 3
net.ipv4.ip_forward = 1
EOF
    sysctl -p "$SYSCTL_HARDENING" > /dev/null 2>&1
    ok "Kernel: anti-spoofing, SYN cookies, ASLR, martian logging"
fi

# ── 5. AWS Credential Security ──────────────────────────────
log "─── AWS Credential Security ───"
if ! command -v aws-vault &>/dev/null; then
    wget -q "https://github.com/99designs/aws-vault/releases/download/v7.2.0/aws-vault-linux-amd64" \
        -O /usr/local/bin/aws-vault 2>/dev/null && chmod +x /usr/local/bin/aws-vault \
        && ok "aws-vault 7.2.0 installed" || log "aws-vault download failed — install manually"
else
    skip "aws-vault (already installed)"
fi

mkdir -p "${HOME}/.aws"
[[ -f "${HOME}/.aws/credentials" ]] && chmod 600 "${HOME}/.aws/credentials" && ok "AWS creds: 600 permissions"

# Create scoped profile
if ! grep -q "hybrid-cloud-burst" "${HOME}/.aws/config" 2>/dev/null; then
    cat >> "${HOME}/.aws/config" <<'EOF'

[profile hybrid-cloud-burst]
region = ap-south-1
output = json
duration_seconds = 3600

[profile hybrid-cloud-admin]
region = ap-south-1
source_profile = hybrid-cloud-burst
duration_seconds = 900
EOF
    ok "AWS scoped profiles created"
else
    skip "AWS profiles (already exist)"
fi

# Credential age check cron
if ! crontab -l 2>/dev/null | grep -q "aws-cred-age-check"; then
    cat > /usr/local/bin/aws-cred-age-check.sh <<'SCRIPT'
#!/bin/bash
AGE=$(aws iam list-access-keys --query 'AccessKeyMetadata[0].CreateDate' --output text 2>/dev/null)
[[ -z "$AGE" ]] && exit 0
DAYS=$(( ($(date +%s) - $(date -d "$AGE" +%s)) / 86400 ))
[[ $DAYS -gt 80 ]] && logger -t aws-security "WARNING: AWS key is ${DAYS} days old — rotate!"
SCRIPT
    chmod +x /usr/local/bin/aws-cred-age-check.sh
    (crontab -l 2>/dev/null; echo "0 9 * * 1 /usr/local/bin/aws-cred-age-check.sh # aws-cred-age-check") | crontab -
    ok "Weekly credential age check cron installed"
else
    skip "Credential age check cron"
fi

# ── 6. Audit Logging (auditd) ──────────────────────────────
log "─── Audit Logging ───"
apt-get install -y auditd > /dev/null 2>&1
if [[ -f "$AUDIT_RULES" ]] && grep -q "hybrid-cloud" "$AUDIT_RULES" 2>/dev/null; then
    skip "Audit rules (already applied)"
else
    cat > "$AUDIT_RULES" <<'EOF'
# hybrid-cloud hardening
-w /etc/ssh/sshd_config -p wa -k sshd_config
-w /etc/ssh/sshd_config.d/ -p wa -k sshd_config
-w /etc/passwd -p wa -k identity
-w /etc/shadow -p wa -k identity
-w /etc/sudoers -p wa -k sudoers
-w /etc/ipsec.conf -p wa -k vpn_config
-w /etc/ipsec.secrets -p wa -k vpn_secrets
-w /etc/ipsec.d/ -p wa -k vpn_config
-a always,exit -F arch=b64 -F euid=0 -S execve -k root_commands
EOF
    systemctl enable auditd && systemctl restart auditd
    augenrules --load 2>/dev/null || true
    ok "Audit rules: SSH, VPN, identity, root commands"
fi

# ── 7. Auto Security Updates ───────────────────────────────
log "─── Automatic Updates ───"
apt-get install -y unattended-upgrades > /dev/null 2>&1
dpkg-reconfigure -plow unattended-upgrades 2>/dev/null && ok "Unattended security upgrades enabled" || skip "Auto updates"

# ── 8. Disable Unnecessary Services ────────────────────────
log "─── Disable Unnecessary Services ───"
for svc in avahi-daemon cups bluetooth rpcbind; do
    if systemctl is-active --quiet "$svc" 2>/dev/null; then
        systemctl stop "$svc" && systemctl disable "$svc" && systemctl mask "$svc"
        ok "Disabled: ${svc}"
    else
        skip "${svc} (not running)"
    fi
done

# ── 9. File Permission Hardening ───────────────────────────
log "─── File Permissions ───"
[[ ! -f /etc/cron.allow ]] && echo "root" > /etc/cron.allow && chmod 600 /etc/cron.allow
chmod 644 /etc/passwd; chmod 640 /etc/shadow; chmod 644 /etc/group; chmod 640 /etc/gshadow
find /home -maxdepth 1 -mindepth 1 -type d -exec chmod 750 {} \; 2>/dev/null
ok "File permissions hardened"

# ── 10. Verification ───────────────────────────────────────
log ""; log "═══ Verification ═══"
P=0; F=0
sshd -T 2>/dev/null | grep -qi "permitrootlogin no"       && { ok "SSH root disabled"; ((P++)); }   || { log "FAIL: SSH root"; ((F++)); }
sshd -T 2>/dev/null | grep -qi "passwordauthentication no" && { ok "SSH key-only"; ((P++)); }        || { log "FAIL: SSH password"; ((F++)); }
ufw status | grep -q "Status: active"                      && { ok "UFW active"; ((P++)); }          || { log "FAIL: UFW"; ((F++)); }
systemctl is-active --quiet fail2ban                        && { ok "Fail2ban running"; ((P++)); }    || { log "FAIL: Fail2ban"; ((F++)); }
systemctl is-active --quiet auditd                          && { ok "auditd running"; ((P++)); }      || { log "FAIL: auditd"; ((F++)); }
[[ $(cat /proc/sys/net/ipv4/ip_forward) == "1" ]]          && { ok "IP forwarding on"; ((P++)); }    || { log "FAIL: IP fwd"; ((F++)); }

log ""; log "═══ Results: ${P} passed, ${F} failed ═══"
log "IMPORTANT: Test SSH from on-prem before closing this session!"
