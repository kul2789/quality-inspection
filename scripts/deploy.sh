#!/usr/bin/env bash
# Deploys the app to a single Linux server over SSH. The build runs here, never on the
# server (it is small and shared with other apps, and a build there could run it out of
# memory). See README "Deploying to a server".
#
#   scripts/deploy.sh setup      one-time: folders, Node, shared/.env template
#   scripts/deploy.sh            build, upload, install, switch, restart, health check
#   scripts/deploy.sh rollback   switch back to the previous release
#   scripts/deploy.sh status     current release, PM2 state, health
#
# Settings come from scripts/deploy.env (git-ignored; copy deploy.env.example).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
[[ -f scripts/deploy.env ]] && source scripts/deploy.env

: "${DEPLOY_SSH:?set DEPLOY_SSH (e.g. ubuntu@203.0.113.10) in scripts/deploy.env}"
DEPLOY_KEY="${DEPLOY_KEY:-}"
DEPLOY_DIR="${DEPLOY_DIR:-/home/ubuntu/app/qi}"
APP_NAME="${APP_NAME:-quality-inspection}"
APP_PORT="${APP_PORT:-3100}"
NODE_VERSION="${NODE_VERSION:-24.15.0}"
KEEP_RELEASES="${KEEP_RELEASES:-3}"
# Root's PM2 (the daemon that already runs the other apps on the server).
PM2_NODE_BIN="${PM2_NODE_BIN:-/root/.nvm/versions/node/v24.15.0/bin}"
PM2_HOME_DIR="${PM2_HOME_DIR:-/root/.pm2}"

SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=10)
[[ -n "$DEPLOY_KEY" ]] && SSH_OPTS+=(-i "$DEPLOY_KEY" -o IdentitiesOnly=yes)

log() { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }

# Runs a bash script on the server. Settings are passed as variables, never interpolated
# into the script text.
remote() {
  ssh "${SSH_OPTS[@]}" "$DEPLOY_SSH" \
    DIR="$DEPLOY_DIR" APP="$APP_NAME" PORT="$APP_PORT" NODE_VERSION="$NODE_VERSION" \
    KEEP="$KEEP_RELEASES" PM2_BIN="$PM2_NODE_BIN" PM2_HOME_DIR="$PM2_HOME_DIR" \
    RELEASE="${RELEASE:-}" bash -s
}

# Shared by every remote script: PM2 wrapper and health check.
REMOTE_LIB='
set -euo pipefail
pm2() { sudo -n env PATH="$PM2_BIN:/usr/bin:/bin" PM2_HOME="$PM2_HOME_DIR" pm2 "$@"; }
healthy() {
  for _ in $(seq 1 30); do
    curl -fsS -m 2 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}
switch_to() { ln -sfn "releases/$1" "$DIR/current.tmp" && mv -Tf "$DIR/current.tmp" "$DIR/current"; }
# Re-registers the app from the ecosystem file of the live release, so config changes apply.
# Only this app is touched; the other PM2 apps keep running.
restart_app() {
  pm2 delete "$APP" >/dev/null 2>&1 || true
  pm2 start "$DIR/current/deploy/ecosystem.config.cjs" --only "$APP" >/dev/null
}
'

cmd_setup() {
  log "Setting up $DEPLOY_SSH:$DEPLOY_DIR"
  remote <<EOF
$REMOTE_LIB
[[ -w "\$DIR" ]] || { echo "\$DIR is not writable by \$(whoami); run: sudo chown \$(whoami): \$DIR"; exit 1; }
mkdir -p "\$DIR/releases" "\$DIR/shared/uploads" "\$DIR/logs"

if [[ -x "\$DIR/node/bin/node" ]] && [[ "\$("\$DIR/node/bin/node" -v)" == "v\$NODE_VERSION" ]]; then
  echo "Node v\$NODE_VERSION already installed"
else
  case "\$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo "unsupported arch"; exit 1 ;; esac
  name="node-v\$NODE_VERSION-linux-\$arch"
  tmp="\$(mktemp -d)"
  echo "Downloading \$name from nodejs.org"
  curl -fsSL "https://nodejs.org/dist/v\$NODE_VERSION/\$name.tar.xz" -o "\$tmp/\$name.tar.xz"
  curl -fsSL "https://nodejs.org/dist/v\$NODE_VERSION/SHASUMS256.txt" -o "\$tmp/SHASUMS256.txt"
  (cd "\$tmp" && grep " \$name.tar.xz\\\$" SHASUMS256.txt | sha256sum -c -) || { echo "checksum mismatch"; exit 1; }
  rm -rf "\$DIR/node" && mkdir -p "\$DIR/node"
  tar -xJf "\$tmp/\$name.tar.xz" -C "\$DIR/node" --strip-components=1
  rm -rf "\$tmp"
  echo "Installed \$("\$DIR/node/bin/node" -v)"
fi

if [[ -f "\$DIR/shared/.env" ]]; then
  echo "shared/.env exists, left unchanged"
else
  umask 077
  cat > "\$DIR/shared/.env" <<'ENV'
# Production settings. Secrets live only here (mode 600). HOST, PORT, NODE_ENV,
# WEB_DIST_DIR and TRUST_PROXY come from deploy/ecosystem.config.cjs.
DATABASE_URL=
STORAGE_DRIVER=s3
S3_BUCKET=
AWS_REGION=
UPLOAD_DIR=/home/ubuntu/app/qi/shared/uploads
AI_PROVIDER=mock
GEMINI_API_KEY=
PREDICTIONS_PER_HOUR=60
ENV
  echo "Created shared/.env (mode 600). Fill it in on the server before the first deploy."
fi
EOF
}

cmd_deploy() {
  local sha release bundle
  [[ -z "$(git status --porcelain)" || "${ALLOW_DIRTY:-}" == 1 ]] ||
    die "working tree has uncommitted changes (commit them, or ALLOW_DIRTY=1)"
  sha="$(git rev-parse --short HEAD)"
  [[ -z "$(git status --porcelain)" ]] || sha="$sha-dirty"
  release="$(date +%Y%m%d-%H%M%S)-$sha"

  if [[ "${SKIP_CHECKS:-}" != 1 ]]; then
    log "Checks: typecheck, lint, unit tests"
    npm run typecheck >/dev/null
    npm run lint >/dev/null
    npm run test:unit >/dev/null
  fi

  log "Building"
  npm run build >/dev/null

  log "Bundling release $release"
  stage="$(mktemp -d)"
  trap 'rm -rf "${stage:-}"' EXIT # stage is global so the EXIT trap can see it
  mkdir -p "$stage/app/packages/shared" "$stage/app/apps/api" "$stage/app/apps/web" "$stage/app/deploy"
  cp package-lock.json "$stage/app/"
  # Root package.json with only the runtime workspaces: the web app ships as static files,
  # so its dependencies (React etc.) are never installed on the server.
  node -e '
    const p = require("./package.json");
    p.workspaces = ["packages/shared", "apps/api"];
    for (const k of ["devDependencies", "scripts", "lint-staged"]) delete p[k];
    require("fs").writeFileSync(process.argv[1], JSON.stringify(p, null, 2) + "\n");
  ' "$stage/app/package.json"
  cp -R packages/shared/package.json packages/shared/dist "$stage/app/packages/shared/"
  cp -R apps/api/package.json apps/api/dist "$stage/app/apps/api/"
  cp -R apps/web/dist "$stage/app/apps/web/"
  cp deploy/ecosystem.config.cjs "$stage/app/deploy/"
  echo "$sha" >"$stage/app/REVISION"
  bundle="$stage/$release.tar.gz"
  # No macOS metadata in the archive (GNU tar on the server warns about it).
  COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -czf "$bundle" -C "$stage/app" .

  log "Uploading ($(du -h "$bundle" | cut -f1))"
  scp -q "${SSH_OPTS[@]}" "$bundle" "$DEPLOY_SSH:$DEPLOY_DIR/releases/$release.tar.gz"

  log "Installing and switching on the server"
  RELEASE="$release" remote <<EOF
$REMOTE_LIB
[[ -x "\$DIR/node/bin/node" && -f "\$DIR/shared/.env" ]] || { echo "run: scripts/deploy.sh setup"; exit 1; }
grep -q '^DATABASE_URL=.' "\$DIR/shared/.env" || { echo "shared/.env has no DATABASE_URL"; exit 1; }

rel="\$DIR/releases/\$RELEASE"
mkdir -p "\$rel"
tar -xzf "\$rel.tar.gz" -C "\$rel" && rm "\$rel.tar.gz"
ln -s "\$DIR/shared/.env" "\$rel/apps/api/.env"

# Production dependencies only. Scripts are skipped: the build already ran on the
# deploying machine, and the Prisma client is compiled into apps/api/dist.
(cd "\$rel" && PATH="\$DIR/node/bin:\$PATH" NODE_OPTIONS=--max-old-space-size=256 \
  npm ci --omit=dev --omit=peer --ignore-scripts --no-audit --no-fund --loglevel=error)

previous="\$(basename "\$(readlink "\$DIR/current" 2>/dev/null)" 2>/dev/null || true)"
switch_to "\$RELEASE"
restart_app

if healthy; then
  pm2 save >/dev/null
  echo "Release \$RELEASE is live (health OK on 127.0.0.1:\$PORT)"
  # Keep the newest \$KEEP releases (the live one is always among them).
  ls -1 "\$DIR/releases" | grep -v '\.tar\.gz\$' | sort -r | tail -n +\$((KEEP + 1)) |
    while read -r old; do [[ "\$old" != "\$RELEASE" ]] && rm -rf "\$DIR/releases/\$old"; done
else
  echo "Health check FAILED for \$RELEASE. Last log lines:"
  tail -n 30 "\$DIR/logs/error.log" 2>/dev/null || true
  if [[ -n "\$previous" && -d "\$DIR/releases/\$previous" ]]; then
    echo "Rolling back to \$previous"
    switch_to "\$previous" && restart_app
    healthy && echo "Rolled back, \$previous is live" || echo "Rollback is unhealthy too"
  fi
  exit 1
fi
EOF
}

cmd_rollback() {
  log "Rolling back"
  remote <<EOF
$REMOTE_LIB
current="\$(basename "\$(readlink "\$DIR/current")")"
previous="\$(ls -1 "\$DIR/releases" | grep -v '\.tar\.gz\$' | sort -r | grep -A1 -x "\$current" | sed -n 2p)"
[[ -n "\$previous" ]] || { echo "no release older than \$current"; exit 1; }
switch_to "\$previous" && restart_app
healthy && echo "\$previous is live" || { echo "health check failed after rollback"; exit 1; }
EOF
}

cmd_status() {
  remote <<'EOF'
set -euo pipefail
pm2() { sudo -n env PATH="$PM2_BIN:/usr/bin:/bin" PM2_HOME="$PM2_HOME_DIR" pm2 "$@"; }
echo "current:  $(basename "$(readlink "$DIR/current" 2>/dev/null)" 2>/dev/null || echo none)"
echo "releases: $(ls -1 "$DIR/releases" 2>/dev/null | tr '\n' ' ')"
pm2 jlist 2>/dev/null | "$DIR/node/bin/node" -e '
  let s = ""; process.stdin.on("data", d => s += d).on("end", () => {
    const p = JSON.parse(s).find(a => a.name === process.argv[1]);
    if (!p) return console.log("pm2:      not registered");
    const m = Math.round((p.monit?.memory ?? 0) / 1048576);
    console.log(`pm2:      ${p.pm2_env.status}, ${m} MB, ${p.pm2_env.restart_time} restarts, user ${p.pm2_env.uid ?? "?"}`);
  });' "$APP"
echo "health:   $(curl -fsS -m 3 "http://127.0.0.1:$PORT/api/health" 2>&1 || echo DOWN)"
EOF
}

case "${1:-deploy}" in
  setup) cmd_setup ;;
  deploy) cmd_deploy ;;
  rollback) cmd_rollback ;;
  status) cmd_status ;;
  *) die "usage: scripts/deploy.sh [setup|deploy|rollback|status]" ;;
esac
