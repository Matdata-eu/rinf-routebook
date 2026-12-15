#!/bin/bash
# Follows RouteBook's releases on routebook.matdata.eu (README.md, "Automatic deploys"). Run as root
# by the systemd timer rinf-routebook-update.timer every 15 minutes, or by hand to update now:
#
#   sudo /opt/rinf-routebook/update.sh
#
# 1. Pulls ghcr.io/matdata-eu/rinf-routebook:latest, which the image workflow moves only on a release
#    tag (vX.Y.Z), and reads the version it carries.
# 2. Takes that release's deploy/ folder from GitHub (tag vX.Y.Z) into releases/X.Y.Z, so the image
#    and the compose file and config it runs with always match.
# 3. When the version changed, starts it (pinned as ROUTEBOOK_IMAGE=...:X.Y.Z) and waits for
#    /healthz. When it is not healthy within 10 minutes it goes back to the release before and
#    skips this one until a newer release comes out.
#
# Pulls only: no deploy key, token or secret in any repository or workflow. The data volume is
# never touched; a release that changes FETCH_VERSION refetches in the background as usual.
# Log: /opt/rinf-routebook/status.log and journalctl -u rinf-routebook-update.
set -euo pipefail
HOME_="${ROUTEBOOK_HOME:-/opt/rinf-routebook}"
PROJECT="${ROUTEBOOK_PROJECT:-rinf-routebook}"
LOG="$HOME_/status.log"
KEEP_RELEASES=3
exec 9>"$HOME_/update.lock"
flock -n 9 || exit 0
say() { echo "$(date -u +%FT%TZ) $*" | tee -a "$LOG"; }
setting() { { grep "^$1=" "$HOME_/.env" || true; } | tail -1 | cut -d= -f2-; }

FOLLOW=$(setting ROUTEBOOK_FOLLOW); FOLLOW="${FOLLOW:-ghcr.io/matdata-eu/rinf-routebook:latest}"
REPO_IMAGE="${FOLLOW%:*}"
SOURCE_URL="${ROUTEBOOK_SOURCE_URL:-https://codeload.github.com/Matdata-eu/rinf-routebook/tar.gz}"

compose() {   # compose <release folder> <version> <args...>
  local rel=$1 v=$2; shift 2
  (cd "$rel" && ROUTEBOOK_IMAGE="$REPO_IMAGE:$v" docker compose -p "$PROJECT" --env-file "$HOME_/.env" \
    -f deploy/matdata/docker-compose.yml "$@")
}
# Asked inside the container, so another service on the same host port can never answer for it.
healthy() {
  local id; id=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.service=routebook" | head -1)
  [ -n "$id" ] && docker exec "$id" wget -qO- -T 10 http://127.0.0.1:8080/healthz 2>/dev/null | grep -q '"ok":true'
}
wait_healthy() { for _ in $(seq 60); do healthy && return 0; sleep 10; done; return 1; }

# --- 1: the newest release
docker pull -q "$FOLLOW" >/dev/null || { say "pull of $FOLLOW failed; trying again later"; exit 0; }
v=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$FOLLOW")
[[ "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { say "$FOLLOW carries no release version ($v)"; exit 1; }
cur_rel=""; [ -L "$HOME_/current" ] && cur_rel=$(readlink -f "$HOME_/current")
cur=$(basename "${cur_rel:-none}")
running=$(docker ps -q --filter "label=com.docker.compose.project=$PROJECT" \
  --filter "label=com.docker.compose.service=routebook" | head -1 | xargs -r docker inspect -f '{{.Config.Image}}')
if [ "$v" = "$cur" ] && [ "$running" = "$REPO_IMAGE:$v" ]; then exit 0; fi
if [ "$v" = "$(cat "$HOME_/skip" 2>/dev/null)" ]; then exit 0; fi
# Never downgrade: `latest` going back means a tag was moved by hand; leave that to a person.
if [ "$cur" != none ] && [ "$(printf '%s\n%s\n' "$cur" "$v" | sort -V | tail -1)" != "$v" ]; then
  say "latest is $v, older than the running $cur: not going back by myself"; exit 0
fi
docker pull -q "$REPO_IMAGE:$v" >/dev/null || { say "pull of $REPO_IMAGE:$v failed; trying again later"; exit 0; }

# --- 2: the release's deploy files
REL="$HOME_/releases/$v"
if [ ! -f "$REL/deploy/matdata/docker-compose.yml" ]; then
  rm -rf "$REL.new" && mkdir -p "$REL.new"
  if ! curl -fsSL -m 300 "$SOURCE_URL/v$v" | tar -xz --strip-components=1 -C "$REL.new" \
      --wildcards --no-wildcards-match-slash '*/deploy'; then
    rm -rf "$REL.new"; say "could not fetch the deploy files of v$v; trying again later"; exit 0
  fi
  # A release older than automatic deploys has a compose file that ignores ROUTEBOOK_IMAGE and
  # the .env settings: run it with the deploy files install.sh left (the ones from main).
  if ! grep -q ROUTEBOOK_IMAGE "$REL.new/deploy/matdata/docker-compose.yml" 2>/dev/null; then
    [ -f "$HOME_/deploy/matdata/docker-compose.yml" ] || { rm -rf "$REL.new"; say "v$v predates automatic deploys and $HOME_/deploy is missing: rerun install.sh"; exit 1; }
    rm -rf "$REL.new/deploy/matdata" && cp -a "$HOME_/deploy/matdata" "$REL.new/deploy/matdata"
    say "v$v predates automatic deploys: using the deploy files of $HOME_/deploy"
  fi
  rm -rf "$REL" && mv "$REL.new" "$REL"
fi
# The compose file reads .env next to it too (env_file).
ln -sfn "$HOME_/.env" "$REL/deploy/matdata/.env"

# --- 3: start it
say "updating to $v (was $cur)"
start() { compose "$1" "$2" up -d --quiet-pull --remove-orphans --force-recreate; }
if start "$REL" "$v" && wait_healthy; then
  ln -sfn "$REL" "$HOME_/current"
  rm -f "$HOME_/skip"
  say "ready: $v"
  # This script follows the releases too (the running copy keeps its own open file).
  install -m 755 "$REL/deploy/matdata/update.sh" "$HOME_/update.sh"
  rm -rf "$HOME_/deploy.new" && mkdir -p "$HOME_/deploy.new" && cp -a "$REL/deploy/matdata" "$HOME_/deploy.new/" \
    && rm -rf "$HOME_/deploy" && mv "$HOME_/deploy.new" "$HOME_/deploy"
  # Old release folders and their images; the release before stays, to go back to.
  ls -1dt "$HOME_"/releases/*/ | tail -n +"$((KEEP_RELEASES + 1))" | while read -r old; do
    docker image rm "$REPO_IMAGE:$(basename "$old")" >/dev/null 2>&1 || true
    rm -rf "${old:?}"
  done
  exit 0
fi

compose "$REL" "$v" logs --tail 40 routebook >>"$LOG" 2>&1 || true
# With nothing to go back to (a first install), the next run tries this release again.
if [ -z "$cur_rel" ] || [ ! -d "$cur_rel" ]; then
  say "FAILED: $v did not start or is not healthy after 10 minutes (no earlier release to go back to)"; exit 1
fi
echo "$v" > "$HOME_/skip"
say "FAILED: $v did not start or is not healthy after 10 minutes; going back to $cur"
if start "$cur_rel" "$cur" && wait_healthy; then say "back on $cur; $v is skipped until a newer release"
else say "FAILED: $cur does not start either; see deploy/matdata/README.md"; fi
exit 1
