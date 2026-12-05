#!/usr/bin/env bash
# Exposes the Foto Roulette server on a public HTTPS URL with a Cloudflare quick tunnel, so players
# can join over mobile data. Quick tunnels need no Cloudflare account, but the URL changes on every run.
#
# Usage: scripts/tunnel.sh            (PORT defaults to 3000)
#
# If a server already answers on PORT, it is reused and left running. Otherwise this script starts
# the built server in the background and stops it again when the tunnel closes.

set -euo pipefail

PORT="${PORT:-3000}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVER_ENTRY="$ROOT/apps/server/dist/main.js"
WEB_INDEX="$ROOT/apps/web/dist/index.html"
HEALTH_URL="http://localhost:$PORT/healthz"
URL_PATTERN='https://[a-zA-Z0-9-]+\.trycloudflare\.com'

die() {
  printf 'tunnel.sh: %s\n' "$1" >&2
  exit 1
}

if ! command -v cloudflared >/dev/null 2>&1; then
  die "cloudflared is not installed. Install it from https://github.com/cloudflare/cloudflared/releases (macOS: 'brew install cloudflared'), then run this script again."
fi

if ! command -v node >/dev/null 2>&1; then
  die "node is not installed. Install Node 22 (see .nvmrc), then run this script again."
fi

is_healthy() {
  node -e 'fetch(process.argv[1], { signal: AbortSignal.timeout(2000) }).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' "$HEALTH_URL"
}

server_pid=""

cleanup() {
  if [[ -n "$server_pid" ]] && kill -0 "$server_pid" 2>/dev/null; then
    kill "$server_pid" 2>/dev/null || true
    wait "$server_pid" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if is_healthy; then
  printf 'Using the server already running on port %s.\n' "$PORT"
else
  if [[ ! -f "$SERVER_ENTRY" || ! -f "$WEB_INDEX" ]]; then
    die "the app is not built. Run 'npm ci' and 'npm run build' in the repository root first, or start the server yourself with 'PORT=$PORT npm start -w @foto-roulette/server'."
  fi

  server_log="$(mktemp "${TMPDIR:-/tmp}/foto-roulette-server.XXXXXX")"
  PORT="$PORT" node "$SERVER_ENTRY" >"$server_log" 2>&1 &
  server_pid=$!

  for _ in $(seq 1 50); do
    if is_healthy; then
      break
    fi
    if ! kill -0 "$server_pid" 2>/dev/null; then
      die "the server exited during start-up. See the log: $server_log"
    fi
    sleep 0.2
  done

  if ! is_healthy; then
    die "the server did not answer on $HEALTH_URL within 10 seconds. See the log: $server_log"
  fi

  printf 'Started the server on port %s (log: %s).\n' "$PORT" "$server_log"
fi

printf 'Opening a Cloudflare quick tunnel to http://localhost:%s ...\n' "$PORT"

announced=""
cloudflared tunnel --no-autoupdate --url "http://localhost:$PORT" 2>&1 | while IFS= read -r line; do
  printf '%s\n' "$line"
  if [[ -z "$announced" && "$line" =~ $URL_PATTERN ]]; then
    announced=1
    printf '\n'
    printf '============================================================\n'
    printf '  Public URL: %s\n' "${BASH_REMATCH[0]}"
    printf '  Players open this link on their phones. Keep this window open.\n'
    printf '============================================================\n'
    printf '\n'
  fi
done
