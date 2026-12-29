#!/usr/bin/env bash
# FIELDLINE production redeploy.
#
# Pulls the latest main, runs the repo's own checks, refreshes all declared
# service images, builds api/worker/web, previews the schema diff, refuses to
# auto-apply anything that looks destructive, backs up Postgres before syncing,
# converges the complete Compose stack, then verifies health and feature routes.
# Mirrors the manual procedure used to ship every release so far —
# see git log for the individual sessions this was distilled from.
#
# Usage:
#   deploy/redeploy.sh                  Full pull + checks + build + deploy
#   deploy/redeploy.sh --skip-checks    Skip typecheck/lint/test (faster)
#   deploy/redeploy.sh --dry-run        Pull, check, build, preview schema —
#                                       stop before touching any container
#   deploy/redeploy.sh --allow-destructive-schema
#                                       Proceed even if the schema preview
#                                       contains a DROP TABLE/COLUMN
#   deploy/redeploy.sh --rollback SHA   Re-point api/worker/web at the images
#                                       already tagged :SHA and restart them.
#                                       Does NOT touch the database — restore
#                                       from deploy/backups/ yourself if the
#                                       commit you're rolling back past also
#                                       changed the schema.
#   deploy/redeploy.sh --domain HOST    Public host name to verify against
#                                       (default realwear.nishimweprince.dev)
#   deploy/redeploy.sh --nginx-site NAME
#                                       Nginx site name under sites-available;
#                                       its source is deploy/nginx-NAME.conf
#                                       (default: same as the domain)
#
# The domain and site can also come from FIELDLINE_DOMAIN and
# FIELDLINE_NGINX_SITE, either exported or set in the untracked, server-local
# deploy/redeploy.env. Flags win over the environment, which wins over that
# file.
#
# Requires passwordless sudo for docker (or run this whole script as a user
# already in the docker group).

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="deploy/compose.production.yaml"
PROJECT_NAME="fieldline"
DEFAULT_DOMAIN_HOST="realwear.nishimweprince.dev"
DB_USER="consultation"
DB_NAME="consultation"
LOCK_FILE="$REPO_ROOT/deploy/.redeploy.lock"
SETTINGS_FILE="$REPO_ROOT/deploy/redeploy.env"

# Server-local settings must not override values exported by the caller.
ENV_DOMAIN="${FIELDLINE_DOMAIN:-}"
ENV_NGINX_SITE="${FIELDLINE_NGINX_SITE:-}"
if [ -f "$SETTINGS_FILE" ]; then
  # shellcheck disable=SC1090
  . "$SETTINGS_FILE"
fi
DOMAIN_HOST="${ENV_DOMAIN:-${FIELDLINE_DOMAIN:-$DEFAULT_DOMAIN_HOST}}"
NGINX_SITE_NAME="${ENV_NGINX_SITE:-${FIELDLINE_NGINX_SITE:-}}"

SKIP_CHECKS=0
DRY_RUN=0
ALLOW_DESTRUCTIVE=0
ROLLBACK_SHA=""

while [ $# -gt 0 ]; do
  case "$1" in
    --skip-checks) SKIP_CHECKS=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --allow-destructive-schema) ALLOW_DESTRUCTIVE=1 ;;
    --domain)
      DOMAIN_HOST="${2:-}"
      [ -n "$DOMAIN_HOST" ] || { echo "--domain requires a host name" >&2; exit 1; }
      shift
      ;;
    --nginx-site)
      NGINX_SITE_NAME="${2:-}"
      [ -n "$NGINX_SITE_NAME" ] || { echo "--nginx-site requires a site name" >&2; exit 1; }
      shift
      ;;
    --rollback)
      ROLLBACK_SHA="${2:-}"
      [ -n "$ROLLBACK_SHA" ] || { echo "--rollback requires a commit SHA" >&2; exit 1; }
      shift
      ;;
    -h|--help)
      sed -n '2,37p' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
  shift
done

# Accept a bare host or a full URL for the domain.
DOMAIN_HOST="${DOMAIN_HOST#http://}"
DOMAIN_HOST="${DOMAIN_HOST#https://}"
DOMAIN_HOST="${DOMAIN_HOST%%/*}"
NGINX_SITE_NAME="${NGINX_SITE_NAME:-$DOMAIN_HOST}"
for value in "$DOMAIN_HOST" "$NGINX_SITE_NAME"; do
  case "$value" in
    ""|*[!A-Za-z0-9.-]*)
      echo "Invalid domain or nginx site name: '$value'" >&2
      exit 1
      ;;
  esac
done
DOMAIN="https://$DOMAIN_HOST"
PLATFORM_URL="$DOMAIN/platform/login"
NGINX_SITE_SOURCE="$REPO_ROOT/deploy/nginx-$NGINX_SITE_NAME.conf"
NGINX_SITE_AVAILABLE="/etc/nginx/sites-available/$NGINX_SITE_NAME"
NGINX_SITE_ENABLED="/etc/nginx/sites-enabled/$NGINX_SITE_NAME"

cd "$REPO_ROOT"
exec 9>"$LOCK_FILE"
flock -n 9 || { echo "Another redeploy is already running (lock: $LOCK_FILE)." >&2; exit 1; }

log() { echo; echo "==> $*"; }
dc() { sudo docker compose -f "$COMPOSE_FILE" -p "$PROJECT_NAME" "$@"; }

publish_nginx_site() {
  local backup=""
  local enabled_target=""

  [ -f "$NGINX_SITE_SOURCE" ] || {
    echo "Missing nginx site configuration: $NGINX_SITE_SOURCE" >&2
    return 1
  }

  if [ -L "$NGINX_SITE_ENABLED" ]; then
    enabled_target="$(readlink -f "$NGINX_SITE_ENABLED")"
    if [ "$enabled_target" != "$NGINX_SITE_AVAILABLE" ]; then
      echo "$NGINX_SITE_ENABLED points to unexpected target $enabled_target; refusing to replace it." >&2
      return 1
    fi
  elif [ -e "$NGINX_SITE_ENABLED" ]; then
    echo "$NGINX_SITE_ENABLED exists but is not a symlink; refusing to replace it." >&2
    return 1
  fi

  if sudo test -f "$NGINX_SITE_AVAILABLE"; then
    backup="$(mktemp)"
    sudo cp "$NGINX_SITE_AVAILABLE" "$backup"
  fi

  sudo install -o root -g root -m 0644 "$NGINX_SITE_SOURCE" "$NGINX_SITE_AVAILABLE"
  if [ ! -L "$NGINX_SITE_ENABLED" ]; then
    sudo ln -s "$NGINX_SITE_AVAILABLE" "$NGINX_SITE_ENABLED"
  fi

  if ! sudo nginx -t; then
    echo "Nginx validation failed; restoring the previous site configuration." >&2
    sudo rm -f "$NGINX_SITE_ENABLED"
    if [ -n "$backup" ]; then
      sudo install -o root -g root -m 0644 "$backup" "$NGINX_SITE_AVAILABLE"
      sudo ln -s "$NGINX_SITE_AVAILABLE" "$NGINX_SITE_ENABLED"
    else
      sudo rm -f "$NGINX_SITE_AVAILABLE"
    fi
    [ -z "$backup" ] || rm -f "$backup"
    return 1
  fi

  [ -z "$backup" ] || rm -f "$backup"
  sudo systemctl reload nginx
}

# ---------------------------------------------------------------------------
if [ -n "$ROLLBACK_SHA" ]; then
  log "Rolling back api/worker/web to :$ROLLBACK_SHA (database untouched)"
  for image in fieldline-api fieldline-worker fieldline-web; do
    sudo docker image inspect "$image:$ROLLBACK_SHA" >/dev/null 2>&1 || {
      echo "Missing image $image:$ROLLBACK_SHA — nothing to roll back to." >&2
      exit 1
    }
    sudo docker tag "$image:$ROLLBACK_SHA" "$image:latest"
  done
  dc up -d --no-deps api worker web
  sleep 8
  for c in fieldline-api-1 fieldline-worker-1 fieldline-web-1; do
    sudo docker inspect "$c" --format "$c: {{.State.Status}} restarts={{.RestartCount}}"
  done
  curl -sS -o /dev/null -w "public api: %{http_code}\n" "$DOMAIN/api/v1/health/ready"
  curl -sS -o /dev/null -w "public web: %{http_code}\n" "$DOMAIN/"
  log "Rollback to $ROLLBACK_SHA complete."
  exit 0
fi

# ---------------------------------------------------------------------------
log "Target: $DOMAIN (nginx site $NGINX_SITE_NAME)"
[ -f "$NGINX_SITE_SOURCE" ] || {
  echo "Missing nginx site configuration: $NGINX_SITE_SOURCE" >&2
  exit 1
}

log "Checking working tree"
DIRTY_APP_FILES="$(git status --porcelain --untracked-files=all | grep -vE '^.. ([.]gitignore|apps/web/nginx[.]conf|deploy/redeploy[.]sh|deploy/nginx-realwear[.]nishimweprince[.]dev[.]conf)$' || true)"
if [ -n "$DIRTY_APP_FILES" ]; then
  echo "Working tree is not clean — commit, stash, or discard local changes first." >&2
  git status --short
  exit 1
fi

log "Pulling latest main (fast-forward only)"
git fetch origin
git pull --ff-only origin main

SHA="$(git rev-parse --short HEAD)"
PREVIOUS_SHA="$(sudo docker image inspect "$(sudo docker inspect "${PROJECT_NAME}-api-1" --format '{{.Image}}')" --format '{{range .RepoTags}}{{println .}}{{end}}' 2>/dev/null | cut -d: -f2 | head -1 || true)"
log "Deploying commit $SHA"

if [ "$SKIP_CHECKS" -eq 0 ]; then
  log "Installing dependencies"
  npm install

  log "Typecheck"
  npm run typecheck

  log "Lint"
  npm run lint

  log "Tests"
  npm run test --workspace=@realwear/api
  npm run test --workspace=@consultation/web
else
  log "Skipping typecheck/lint/test (--skip-checks)"
fi

# ---------------------------------------------------------------------------
log "Pruning unused Docker build cache older than 24 hours"
sudo docker builder prune -af --filter until=24h
log "Refreshing pinned infrastructure images"
dc pull postgres redis livekit coturn livekit-egress

log "Building api and worker images"
dc build --pull api worker

log "Building web image (including apps/web/src/platform, without cache)"
dc build --no-cache web
for image in fieldline-api fieldline-worker fieldline-web; do
  sudo docker tag "$image:latest" "$image:$SHA"
done

# ---------------------------------------------------------------------------
log "Previewing schema changes"
SCHEMA_LOG="$(dc run -T --rm --no-deps api \
  sh -c "cd /workspace/apps/api && node ../../node_modules/typeorm/cli.js -d dist/database/data-source.js schema:log" 2>&1)"
echo "$SCHEMA_LOG"

if echo "$SCHEMA_LOG" | grep -qiE '\bDROP (TABLE|COLUMN)\b'; then
  if [ "$ALLOW_DESTRUCTIVE" -eq 0 ]; then
    echo
    echo "Schema preview contains a DROP TABLE/COLUMN. Refusing to auto-apply." >&2
    echo "Review the statements above. If they're intentional, re-run with" >&2
    echo "--allow-destructive-schema. The currently running deployment has" >&2
    echo "NOT been touched." >&2
    exit 1
  fi
  log "Destructive schema change acknowledged via --allow-destructive-schema"
fi

SCHEMA_UP_TO_DATE=0
if echo "$SCHEMA_LOG" | grep -q "Your schema is up to date"; then
  SCHEMA_UP_TO_DATE=1
fi

if [ "$DRY_RUN" -eq 1 ]; then
  log "Dry run — images built and tagged :$SHA, nothing deployed. Stopping here."
  exit 0
fi

# ---------------------------------------------------------------------------
if [ "$SCHEMA_UP_TO_DATE" -eq 0 ]; then
  TS="$(date +%Y%m%d%H%M%S)"
  BACKUP_PATH="deploy/backups/${PROJECT_NAME}-postgres-pre-schema-sync-${TS}.sql"
  log "Backing up Postgres to $BACKUP_PATH"
  sudo docker exec "${PROJECT_NAME}-postgres-1" pg_dump -U "$DB_USER" "$DB_NAME" > "$BACKUP_PATH"
  [ -s "$BACKUP_PATH" ] || { echo "Backup is empty — aborting before schema sync." >&2; exit 1; }
  sudo chown "$(id -un)":"$(id -gn)" "$BACKUP_PATH"
  chmod 600 "$BACKUP_PATH"

  log "Applying schema sync"
  dc run -T --rm --no-deps api \
    sh -c "cd /workspace/apps/api && node ../../node_modules/typeorm/cli.js -d dist/database/data-source.js schema:sync"
else
  log "Schema already up to date — nothing to sync"
fi

# ---------------------------------------------------------------------------
log "Converging the complete production stack"
dc up -d --remove-orphans

log "Publishing host nginx site configuration"
publish_nginx_site

log "Waiting for health checks"
sleep 8
FAILED=0
for c in \
  "${PROJECT_NAME}-postgres-1" \
  "${PROJECT_NAME}-redis-1" \
  "${PROJECT_NAME}-livekit-1" \
  "${PROJECT_NAME}-coturn-1" \
  "${PROJECT_NAME}-livekit-egress-1" \
  "${PROJECT_NAME}-api-1" \
  "${PROJECT_NAME}-worker-1" \
  "${PROJECT_NAME}-web-1"; do
  CSTATUS="$(sudo docker inspect "$c" --format '{{.State.Status}}')"
  RESTARTS="$(sudo docker inspect "$c" --format '{{.RestartCount}}')"
  echo "$c: $CSTATUS restarts=$RESTARTS"
  if [ "$CSTATUS" != "running" ] || [ "$RESTARTS" != "0" ]; then
    FAILED=1
  fi
done

API_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$DOMAIN/api/v1/health/ready" || echo "000")"
WEB_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$DOMAIN/" || echo "000")"
PLATFORM_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$PLATFORM_URL" || echo "000")"
MESSAGES_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$DOMAIN/messages" || echo "000")"
DASHBOARD_API_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$DOMAIN/api/v1/dashboard/summary?range=7d" || echo "000")"
MESSAGING_API_CODE="$(curl -sS -o /dev/null -w '%{http_code}' "$DOMAIN/api/v1/messaging/conversations" || echo "000")"
echo "public api: $API_CODE"
echo "public web: $WEB_CODE"
echo "public platform: $PLATFORM_CODE"
echo "public messages: $MESSAGES_CODE"
echo "dashboard route (unauthenticated): $DASHBOARD_API_CODE"
echo "messaging route (unauthenticated): $MESSAGING_API_CODE"
[ "$API_CODE" = "200" ] && \
  [ "$WEB_CODE" = "200" ] && \
  [ "$PLATFORM_CODE" = "200" ] && \
  [ "$MESSAGES_CODE" = "200" ] && \
  [ "$DASHBOARD_API_CODE" = "401" ] && \
  [ "$MESSAGING_API_CODE" = "401" ] || FAILED=1

echo
if [ "$FAILED" -eq 1 ]; then
  echo "==> Deployed $SHA but health checks look wrong — investigate before walking away." >&2
  echo "    Rollback: deploy/redeploy.sh --rollback <previous-sha>" >&2
  exit 1
fi
log "Pruning obsolete release images (keeping $SHA and previous ${PREVIOUS_SHA:-none})"
for image in fieldline-api fieldline-worker fieldline-web; do
  while IFS= read -r tag; do
    case "$tag" in
      latest|"$SHA"|"$PREVIOUS_SHA") ;;
      *) sudo docker image rm "$image:$tag" ;;
    esac
  done < <(sudo docker image ls "$image" --format '{{.Tag}}')
done
sudo docker builder prune -af --filter until=24h
echo "==> Deployed $SHA successfully. Rollback if ever needed: deploy/redeploy.sh --rollback <sha>"
