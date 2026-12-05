#!/bin/bash
# Deploys a Vercel *preview* of Handed that talks to the node box through the tunnel.
# Run on the node box. Secrets are read from files and passed straight to the Vercel CLI;
# nothing secret is echoed. Production is never touched (no --prod).
#   NODE_DIR   box dir with .proxy-token, .review-key, tunnel-url.txt (default /workspace/handed-node)
set -euo pipefail
cd "$(dirname "$0")/.."
NODE_DIR=${NODE_DIR:-/workspace/handed-node}
TUNNEL=$(cat "$NODE_DIR/tunnel-url.txt")
[ -n "$TUNNEL" ] || { echo "no tunnel URL in $NODE_DIR/tunnel-url.txt" >&2; exit 1; }
KEYWAY_ID=$(grep -E '^NEXT_PUBLIC_KEYWAY_APP_ID=' .env.local | cut -d= -f2- || true)
[ -d .vercel ] || vercel link --yes --project use-handed > /dev/null
vercel deploy --yes \
  -e FIBER_RPC_URL="$TUNNEL/rpc" \
  -e FIBER_RPC_TOKEN="$(cat "$NODE_DIR/.proxy-token")" \
  -e HANDED_STORE_URL="$TUNNEL/store" \
  -e HANDED_REVIEW_KEY="$(cat "$NODE_DIR/.review-key")" \
  -e HANDED_RELEASE_WINDOW_HOURS=48 \
  -e HANDED_FINAL_EXPIRY_DELTA_MS=345600000 \
  -e HANDED_INVOICE_EXPIRY_SECONDS=345600 \
  -b NEXT_PUBLIC_KEYWAY_APP_ID="$KEYWAY_ID" \
  -b NEXT_PUBLIC_HANDED_ASSET=ckb \
  2>&1 | grep -vi 'token\|secret' | tail -5
