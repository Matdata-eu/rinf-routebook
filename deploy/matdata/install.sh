#!/bin/bash
# Sets up automatic deploys of RouteBook's releases on routebook.matdata.eu (README.md, "Automatic
# deploys"): update.sh on a systemd timer follows ghcr.io/matdata-eu/rinf-routebook:latest, which
# moves only on a release tag. Run as root from a copy of this repository, once; again to install a
# changed update.sh or timer right away:
#
#   sudo bash deploy/matdata/install.sh
#
# The first time, it writes /opt/rinf-routebook/.env from .env.example and the settings below, and
# asks for the Esri key (or takes ESRI_API_KEY; empty = no aerial background). Settings it takes
# from the environment on that first run, to take over an existing instance with its data:
#   ROUTEBOOK_DATA       named volume or host folder with the data (default: a new volume)
#   ROUTEBOOK_PORT       host port the reverse proxy forwards to (default 8081)
#   ROUTEBOOK_HOST_IP    127.0.0.1 (default) or 0.0.0.0 for a reverse proxy in another container
#   ROUTEBOOK_CONTAINER  container name (default routebook)
# It touches only /opt/rinf-routebook, the compose project rinf-routebook and the systemd units
# rinf-routebook-update.{service,timer}. Stop any other copy of RouteBook on the same port or data first.
set -euo pipefail
HOME_="${ROUTEBOOK_HOME:-/opt/rinf-routebook}"
REPO=$(cd "$(dirname "$0")/../.." && pwd)
[ "$(id -u)" = 0 ] || { echo "run as root (sudo)" >&2; exit 1; }
for cmd in docker curl flock tar sort ss; do
  command -v "$cmd" >/dev/null || { echo "$cmd is missing" >&2; exit 1; }
done
install -d -m 755 "$HOME_" "$HOME_/releases"
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$HOME_/status.log"; }

if [ ! -f "$HOME_/.env" ]; then
  key="${ESRI_API_KEY-}"
  if [ -z "${ESRI_API_KEY+x}" ] && [ -t 0 ]; then
    read -rsp "Esri API key (ArcGIS Location Platform, Basemaps; empty for none): " key; echo
  fi
  umask 077
  { sed "s|^ESRI_API_KEY=.*|ESRI_API_KEY=$key|" "$REPO/deploy/matdata/.env.example"; echo; echo "# --- set by install.sh"; } > "$HOME_/.env"
  umask 022
  say "wrote $HOME_/.env"
fi
# The settings given to this run replace the ones in .env (a rerun can fix a wrong port).
for var in ROUTEBOOK_DATA ROUTEBOOK_PORT ROUTEBOOK_HOST_IP ROUTEBOOK_CONTAINER; do
  [ -n "${!var:-}" ] || continue
  if grep -q "^$var=" "$HOME_/.env"; then sed -i "s|^$var=.*|$var=${!var}|" "$HOME_/.env"
  else echo "$var=${!var}" >> "$HOME_/.env"; fi
done
chmod 600 "$HOME_/.env"
port=$({ grep '^ROUTEBOOK_PORT=' "$HOME_/.env" || true; } | tail -1 | cut -d= -f2-); port="${port:-8081}"
ours=$(docker ps -q --filter "label=com.docker.compose.project=rinf-routebook" | head -1)
if [ -z "$ours" ] && ss -tlnH "sport = :$port" | grep -q .; then
  echo "port $port is taken; give another with ROUTEBOOK_PORT=..." >&2; exit 1
fi
# A host folder for the data must belong to the image's node user (uid 1000), or the sync cannot
# write; Docker creates a missing one as root.
data=$({ grep '^ROUTEBOOK_DATA=' "$HOME_/.env" || true; } | tail -1 | cut -d= -f2-)
# Only a folder this script creates, or an empty one: never hand over a tree that holds other things.
if [[ "$data" == /* ]]; then
  case "$(realpath -m "$data")" in
    /|/bin|/boot|/dev|/etc|/home|/lib*|/opt|/proc|/root|/run|/sbin|/srv|/sys|/tmp|/usr|/var|/docker-volumes)
      echo "ROUTEBOOK_DATA=$data is not a folder of its own; give a dedicated one" >&2; exit 1;;
  esac
  if [ ! -e "$data" ]; then
    install -d -o 1000 -g 1000 "$data"
  elif [ -z "$(ls -A "$data")" ]; then
    chown 1000:1000 "$data"
  elif [ "$(stat -c %u "$data")" != 1000 ]; then
    echo "note: $data is not empty and not owned by uid 1000; the sync needs to write there" >&2
  fi
fi
say "settings: $(grep -E '^ROUTEBOOK_(DATA|PORT|HOST_IP|CONTAINER)=' "$HOME_/.env" | xargs)"

install -m 755 "$REPO/deploy/matdata/update.sh" "$HOME_/update.sh"
# The deploy files for a release that predates automatic deploys (update.sh uses them then).
rm -rf "$HOME_/deploy" && mkdir -p "$HOME_/deploy" && cp -a "$REPO/deploy/matdata" "$HOME_/deploy/"
cat > /etc/systemd/system/rinf-routebook-update.service <<UNIT
[Unit]
Description=Deploy the latest RouteBook release on routebook.matdata.eu
After=docker.service network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=$HOME_/update.sh
TimeoutStartSec=30min
UNIT
cat > /etc/systemd/system/rinf-routebook-update.timer <<UNIT
[Unit]
Description=Check for a new RouteBook release every 15 minutes

[Timer]
OnBootSec=5min
OnUnitActiveSec=15min

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable rinf-routebook-update.timer >/dev/null

# A run by hand tries the newest release again, also one update.sh skipped as not healthy.
rm -f "$HOME_/skip"
say "first update (pulls the latest release, starts it, waits for /healthz)"
if "$HOME_/update.sh" && [ -L "$HOME_/current" ]; then
  systemctl start rinf-routebook-update.timer
  say "installed: $(basename "$(readlink -f "$HOME_/current")") runs; the timer checks for a new release every 15 minutes"
else
  systemctl start rinf-routebook-update.timer
  say "the first update did not finish; see $HOME_/status.log. The timer tries again every 15 minutes."
  exit 1
fi
