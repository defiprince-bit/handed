#!/bin/bash
# Deploys a Vercel *preview* of Handed in relay mode. Production is never touched (no --prod).
# The site never calls the node: it writes invoice jobs to the hosted database and the
# relay worker on the box answers them. Run on the node box. Secrets are read from files
# and passed straight to the Vercel CLI; nothing secret is echoed.
#   NODE_DIR  box dir with relay.env (HANDED_DB_URL, HANDED_DB_TOKEN) and .review-key
set -euo pipefail
cd "$(dirname "$0")/.."
NODE_DIR=${NODE_DIR:-/workspace/handed-node}
get() { grep -E "^$1=" "$2" | head -1 | cut -d= -f2- || true; }
DB_URL=$(get HANDED_DB_URL "$NODE_DIR/relay.env")
DB_TOKEN=$(get HANDED_DB_TOKEN "$NODE_DIR/relay.env")
case "$DB_URL" in libsql://*) ;; *) echo "relay.env needs a hosted HANDED_DB_URL (libsql://...)" >&2; exit 1;; esac
[ -n "$DB_TOKEN" ] || { echo "relay.env has no HANDED_DB_TOKEN" >&2; exit 1; }
KEYWAY_ID=$(get NEXT_PUBLIC_KEYWAY_APP_ID .env.local)
# A brand-new Vercel project makes its first deployment production, whatever the flags.
# So the preview goes to its own project (handed-preview); the production project
# (use-handed, the KeyWay-registered origin) is never deployed to by this script.
PROJECT=${VERCEL_PREVIEW_PROJECT:-handed-preview}
[ "$PROJECT" != "use-handed" ] || { echo "refusing to deploy a preview to the production project" >&2; exit 1; }
[ -d .vercel ] || vercel link --yes --project "$PROJECT" > /dev/null
# link may write VERCEL_OIDC_TOKEN into .env.local; drop it again
sed -i '/^VERCEL_OIDC_TOKEN=/d' .env.local 2>/dev/null || true
vercel deploy --yes --environment preview \
  -e HANDED_FIBER=relay \
  -e HANDED_STORE=db \
  -e HANDED_DB_URL="$DB_URL" \
  -e HANDED_DB_TOKEN="$DB_TOKEN" \
  -e HANDED_REVIEW_KEY="$(cat "$NODE_DIR/.review-key")" \
  -e HANDED_TEST_WINDOWS=true \
  -e HANDED_RELEASE_WINDOW_HOURS=48 \
  -e HANDED_FINAL_EXPIRY_DELTA_MS=345600000 \
  -e HANDED_INVOICE_EXPIRY_SECONDS=345600 \
  -b NEXT_PUBLIC_KEYWAY_APP_ID="$KEYWAY_ID" \
  -b NEXT_PUBLIC_HANDED_ASSET=ckb \
  2>&1 | grep -vi 'token\|secret' | tail -5
