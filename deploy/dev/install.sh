#!/bin/bash
# Sets up routebook-dev.matdata.eu (deploy/dev/README.md): a second RouteBook that follows main,
# with its own data (a few countries of PROD and UAT), reached only through a Cloudflare Tunnel.
# Run as root from a copy of this repository at main, once; again to change the port or to
# install a changed update.sh or timer right away:
#
#   sudo bash deploy/dev/install.sh
#
# Asks for the Cloudflare Tunnel's token the first time (or takes ROUTEBOOK_DEV_TUNNEL_TOKEN).
# It touches only /opt/routebook-dev, the compose project routebook-dev and the systemd units
# routebook-dev-update.{service,timer}. Production (routebook.matdata.eu), the other apps on the
# host and its reverse proxy are left as they are.
set -euo pipefail
DEV="${ROUTEBOOK_DEV_HOME:-/opt/routebook-dev}"
REPO=$(cd "$(dirname "$0")/../.." && pwd)
PROJECT=routebook-dev
: "${ROUTEBOOK_DEV_PORT:=8098}"
[ "$(id -u)" = 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
for cmd in docker curl flock tar ss; do
  command -v "$cmd" >/dev/null || { echo "$cmd is missing" >&2; exit 1; }
done
install -d -m 755 "$DEV" "$DEV/releases"
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$DEV/status.log"; }

# The port: free, or already ours.
ours=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" | head -1)
if [ -z "$ours" ] && ss -tlnH "sport = :$ROUTEBOOK_DEV_PORT" | grep -q .; then
  echo "port $ROUTEBOOK_DEV_PORT is taken; choose another with ROUTEBOOK_DEV_PORT" >&2; exit 1
fi

if [ ! -f "$DEV/.env" ]; then
  token="${ROUTEBOOK_DEV_TUNNEL_TOKEN:-}"
  if [ -z "$token" ] && [ -t 0 ]; then
    read -rsp "Cloudflare Tunnel token for dev (Zero Trust, Networks, Tunnels): " token; echo
  fi
  [ -n "$token" ] || { echo "no tunnel token: set ROUTEBOOK_DEV_TUNNEL_TOKEN or run this in a terminal" >&2; exit 1; }
  umask 077
  sed -e "s|^ROUTEBOOK_DEV_TUNNEL_TOKEN=.*|ROUTEBOOK_DEV_TUNNEL_TOKEN=$token|" \
      "$REPO/deploy/dev/.env.example" > "$DEV/.env"
  umask 022
  say "wrote $DEV/.env (NOR and SWE, PROD and UAT; change ROUTEBOOK_DATASETS there)"
fi
# The port is install.sh's to set (update.sh reads it for its health check).
if grep -q '^ROUTEBOOK_DEV_PORT=' "$DEV/.env"; then
  sed -i "s|^ROUTEBOOK_DEV_PORT=.*|ROUTEBOOK_DEV_PORT=$ROUTEBOOK_DEV_PORT|" "$DEV/.env"
else
  echo "ROUTEBOOK_DEV_PORT=$ROUTEBOOK_DEV_PORT" >> "$DEV/.env"
fi
chmod 600 "$DEV/.env"

install -m 755 "$REPO/deploy/dev/update.sh" "$DEV/update.sh"
cat > /etc/systemd/system/routebook-dev-update.service <<UNIT
[Unit]
Description=Update routebook-dev.matdata.eu to main's latest build
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=$DEV/update.sh
TimeoutStartSec=30min
UNIT
cat > /etc/systemd/system/routebook-dev-update.timer <<UNIT
[Unit]
Description=Check for a new RouteBook main build every 5 minutes

[Timer]
OnBootSec=5min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable routebook-dev-update.timer >/dev/null

# A run by hand tries main's newest build again, also one update.sh skipped as not healthy.
rm -f "$DEV/skip"
say "first update (pulls main's image, starts dev, waits for it to answer)"
if "$DEV/update.sh" && [ -L "$DEV/current" ]; then
  systemctl start routebook-dev-update.timer
  say "installed: dev answers on 127.0.0.1:$ROUTEBOOK_DEV_PORT and through the tunnel; the sync now fetches its datasets (Datasets dialog)"
else
  systemctl start routebook-dev-update.timer
  say "the first update did not finish; see $DEV/status.log. The timer tries again every 5 minutes."
  exit 1
fi
