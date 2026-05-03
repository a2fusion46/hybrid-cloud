#!/bin/bash
# /etc/ipsec.d/aws-updown.sh — Called by strongSwan on tunnel up/down events
# Deploy: sudo cp aws-updown.sh /etc/ipsec.d/aws-updown.sh
#         sudo chmod +x /etc/ipsec.d/aws-updown.sh
#
# strongSwan passes environment variables:
#   PLUTO_VERB          — up-client, down-client, etc.
#   PLUTO_PEER          — remote gateway IP
#   PLUTO_PEER_CLIENT   — remote subnet (e.g. 10.0.0.0/16)
#   PLUTO_ME             — local gateway IP
#   PLUTO_MY_CLIENT     — local subnet (e.g. 192.168.1.0/24)
#   PLUTO_INTERFACE     — tunnel virtual interface
#   PLUTO_REQID         — unique request ID for this SA
#   PLUTO_MARK_OUT      — outbound mark
#   PLUTO_CONNECTION    — connection name

set -euo pipefail

LOG_TAG="aws-vpn-updown"
REMOTE_CIDR="10.0.0.0/16"
VTI_IF="vti${PLUTO_REQID}"
VTI_LOCAL_IP="169.254.${PLUTO_REQID}.1/30"
VTI_REMOTE_IP="169.254.${PLUTO_REQID}.2"
TABLE_ID=$((100 + PLUTO_REQID))
MARK="${PLUTO_MARK_OUT%%/*}"

log_event() {
    logger -t "${LOG_TAG}" "$1"
    echo "$(date '+%Y-%m-%d %H:%M:%S') [${LOG_TAG}] $1"
}

case "${PLUTO_VERB}" in
    up-client)
        log_event "TUNNEL UP: ${PLUTO_CONNECTION} → peer=${PLUTO_PEER}, remote=${PLUTO_PEER_CLIENT}"

        # Create VTI (Virtual Tunnel Interface)
        if ! ip link show "${VTI_IF}" &>/dev/null; then
            ip tunnel add "${VTI_IF}" local "${PLUTO_ME}" remote "${PLUTO_PEER}" mode vti key "${MARK}"
            ip addr add "${VTI_LOCAL_IP}" dev "${VTI_IF}"
            ip link set "${VTI_IF}" up mtu 1419
            log_event "Created VTI interface ${VTI_IF} (mtu=1419)"
        fi

        # Disable reverse path filtering on VTI
        sysctl -w "net.ipv4.conf.${VTI_IF}.disable_policy=1" >/dev/null
        sysctl -w "net.ipv4.conf.${VTI_IF}.rp_filter=2" >/dev/null

        # Add route to remote CIDR via VTI
        if ! ip route show table "${TABLE_ID}" | grep -q "${REMOTE_CIDR}"; then
            ip rule add from "${PLUTO_MY_CLIENT}" lookup "${TABLE_ID}" prio "${TABLE_ID}" 2>/dev/null || true
            ip route add default dev "${VTI_IF}" table "${TABLE_ID}"
            ip route add "${REMOTE_CIDR}" dev "${VTI_IF}" metric "${PLUTO_METRIC:-100}"
            log_event "Route added: ${REMOTE_CIDR} via ${VTI_IF} (metric=${PLUTO_METRIC:-100})"
        fi

        # Enable IP forwarding
        sysctl -w net.ipv4.ip_forward=1 >/dev/null

        # Add iptables rules for NAT traversal and forwarding
        iptables -t nat -C POSTROUTING -s "${PLUTO_MY_CLIENT}" -d "${REMOTE_CIDR}" -j MASQUERADE 2>/dev/null || \
            iptables -t nat -A POSTROUTING -s "${PLUTO_MY_CLIENT}" -d "${REMOTE_CIDR}" -j MASQUERADE

        iptables -C FORWARD -s "${PLUTO_MY_CLIENT}" -d "${REMOTE_CIDR}" -j ACCEPT 2>/dev/null || \
            iptables -A FORWARD -s "${PLUTO_MY_CLIENT}" -d "${REMOTE_CIDR}" -j ACCEPT

        iptables -C FORWARD -s "${REMOTE_CIDR}" -d "${PLUTO_MY_CLIENT}" -j ACCEPT 2>/dev/null || \
            iptables -A FORWARD -s "${REMOTE_CIDR}" -d "${PLUTO_MY_CLIENT}" -j ACCEPT

        log_event "Firewall rules applied for ${PLUTO_MY_CLIENT} ↔ ${REMOTE_CIDR}"
        ;;

    down-client)
        log_event "TUNNEL DOWN: ${PLUTO_CONNECTION} → peer=${PLUTO_PEER}"

        # Remove routes
        ip route del "${REMOTE_CIDR}" dev "${VTI_IF}" 2>/dev/null || true
        ip route flush table "${TABLE_ID}" 2>/dev/null || true
        ip rule del from "${PLUTO_MY_CLIENT}" lookup "${TABLE_ID}" 2>/dev/null || true

        # Remove VTI interface
        if ip link show "${VTI_IF}" &>/dev/null; then
            ip link set "${VTI_IF}" down
            ip tunnel del "${VTI_IF}"
            log_event "Removed VTI interface ${VTI_IF}"
        fi

        # Clean iptables rules
        iptables -t nat -D POSTROUTING -s "${PLUTO_MY_CLIENT}" -d "${REMOTE_CIDR}" -j MASQUERADE 2>/dev/null || true
        iptables -D FORWARD -s "${PLUTO_MY_CLIENT}" -d "${REMOTE_CIDR}" -j ACCEPT 2>/dev/null || true
        iptables -D FORWARD -s "${REMOTE_CIDR}" -d "${PLUTO_MY_CLIENT}" -j ACCEPT 2>/dev/null || true

        log_event "Firewall rules removed for ${PLUTO_MY_CLIENT} ↔ ${REMOTE_CIDR}"
        ;;

    up-host)
        log_event "HOST UP: ${PLUTO_CONNECTION}"
        ;;

    down-host)
        log_event "HOST DOWN: ${PLUTO_CONNECTION}"
        ;;

    *)
        log_event "UNKNOWN VERB: ${PLUTO_VERB} for ${PLUTO_CONNECTION}"
        ;;
esac

exit 0
