#!/bin/bash
# Follows main on routebook-dev.matdata.eu (deploy/dev/README.md). Run as root by the systemd
# timer routebook-dev-update.timer every 5 minutes, or by hand to update now:
#
#   sudo /opt/routebook-dev/update.sh
#
# 1. Pulls ghcr.io/matdata-eu/rinf-routebook:edge (main's newest build) and reads the commit it
#    was built from.
# 2. Takes that commit's deploy/ folder from GitHub into releases/<commit>, so the image and the
#    compose file and config it runs with always match.
# 3. When the image changed, tags it routebook-dev:current (the one before becomes :previous),
#    starts it and waits for /healthz. When it is not healthy within 10 minutes it goes back to
#    the build before and skips this one until main moves on.
#
# Pulls only: no deploy key, token or secret in any repository or workflow.
# Log: /opt/routebook-dev/status.log and journalctl -u routebook-dev-update.
set -euo pipefail
DEV="${ROUTEBOOK_DEV_HOME:-/opt/routebook-dev}"
PROJECT=routebook-dev
LOG="$DEV/status.log"
KEEP_RELEASES=3
exec 9>"$DEV/update.lock"
flock -n 9 || exit 0
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
setting() { { grep "^$1=" "$DEV/.env" || true; } | tail -1 | cut -d= -f2-; }

SOURCE=$(setting ROUTEBOOK_DEV_SOURCE); SOURCE="${SOURCE:-ghcr.io/matdata-eu/rinf-routebook:edge}"
SOURCE_URL="${ROUTEBOOK_DEV_SOURCE_URL:-https://codeload.github.com/Matdata-eu/rinf-routebook/tar.gz}"

compose() {   # compose <release folder> <args...>
  local rel=$1; shift
  (cd "$rel" && docker compose -p "$PROJECT" --env-file "$DEV/.env" -f deploy/dev/docker-compose.yml "$@")
}
# Asked inside the container, so another service on the same host port can never answer for it.
healthy() {
  local id; id=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.service=routebook" | head -1)
  [ -n "$id" ] && docker exec "$id" wget -qO- -T 10 http://127.0.0.1:8080/healthz 2>/dev/null | grep -q '"ok":true'
}
wait_healthy() { for _ in $(seq 60); do healthy && return 0; sleep 10; done; return 1; }
image_id() { docker image inspect -f '{{.Id}}' "$1" 2>/dev/null || true; }
revision() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" 2>/dev/null || true; }

# --- 1: main's newest build
docker pull -q "$SOURCE" >/dev/null || { say "pull of $SOURCE failed; trying again later"; exit 0; }
new=$(image_id "$SOURCE")
rev=$(revision "$SOURCE")
[[ "$rev" =~ ^[0-9a-f]{40}$ ]] || { say "$SOURCE has no commit label ($rev)"; exit 1; }
short=${rev:0:7}
cur=$(image_id routebook-dev:current)
running=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" \
  --filter "label=com.docker.compose.service=routebook" | head -1 | xargs -r docker inspect -f '{{.Image}}')
cur_rel=""; [ -L "$DEV/current" ] && cur_rel=$(readlink -f "$DEV/current")
cur_short=$(basename "${cur_rel:-none}")
if [ "$new" = "$cur" ] && [ "$running" = "$new" ] && [ "$short" = "$cur_short" ]; then exit 0; fi
if [ "$new" = "$(cat "$DEV/skip" 2>/dev/null)" ]; then exit 0; fi

# --- 2: the commit's deploy files
REL="$DEV/releases/$short"
if [ ! -f "$REL/deploy/dev/docker-compose.yml" ]; then
  rm -rf "$REL.new" && mkdir -p "$REL.new"
  if ! curl -fsSL -m 300 "$SOURCE_URL/$rev" | tar -xz --strip-components=1 -C "$REL.new" \
      --wildcards --no-wildcards-match-slash '*/deploy'; then
    rm -rf "$REL.new"; say "could not fetch the deploy files of $short; trying again later"; exit 0
  fi
  rm -rf "$REL" && mv "$REL.new" "$REL"
fi

# --- 3: start it
say "updating to main $short (${new:7:12}; was $cur_short)"
prev_old=$(image_id routebook-dev:previous)
if [ "$new" != "$cur" ]; then
  [ -n "$cur" ] && docker tag "$cur" routebook-dev:previous
  docker tag "$new" routebook-dev:current
fi
# A failed start is handled like an unhealthy one: back to the build before.
start() { compose "$1" up -d --quiet-pull --remove-orphans --force-recreate; }

if start "$REL" && wait_healthy; then
  ln -sfn "$REL" "$DEV/current"
  rm -f "$DEV/skip"
  say "ready: main $short"
  # This script follows main too (the running copy keeps its own open file).
  install -m 755 "$REL/deploy/dev/update.sh" "$DEV/update.sh"
  # Old release folders; the build before stays, to go back to.
  ls -1dt "$DEV"/releases/*/ | tail -n +"$((KEEP_RELEASES + 1))" | while read -r old; do
    rm -rf "${old:?}"
  done
  if [ -n "$prev_old" ] && [ "$prev_old" != "$cur" ] && [ "$prev_old" != "$new" ]; then
    docker image rm "$prev_old" >/dev/null 2>&1 || true
  fi
  exit 0
fi

compose "$REL" logs --tail 40 routebook >>"$LOG" 2>&1 || true
# With nothing to go back to (a first install), the next run tries this build again.
if [ -z "$cur" ] || [ -z "$cur_rel" ] || [ ! -d "$cur_rel" ]; then
  say "FAILED: main $short did not start or is not healthy after 10 minutes (no earlier build to go back to)"; exit 1
fi
echo "$new" > "$DEV/skip"
say "FAILED: main $short did not start or is not healthy after 10 minutes; going back to $cur_short"
docker tag "$cur" routebook-dev:current
if start "$cur_rel" && wait_healthy; then say "back on $cur_short; main $short is skipped until main moves on"
else say "FAILED: the build before does not start either; see deploy/dev/README.md"; fi
exit 1
