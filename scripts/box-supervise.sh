#!/bin/bash
# Keeps the Handed stack up: hub + payer Fiber nodes, the peer watchdog and the local app.
# Restarts any piece that has died, every 15s. Start it with ./up.sh (idempotent).
cd "$(dirname "$0")"
APP=/workspace/handed-app/handed
log() { echo "$(date '+%F %T') WAT $*" >> supervise.log; }
log "supervisor started (pid $$)"
while true; do
  for n in hub payer; do
    if ! pgrep -f "fnn -c $n/config.yml" > /dev/null; then log "starting $n node"; ./start.sh $n; sleep 5; fi
  done
  if ! pgrep -f "node watchdog.mjs" > /dev/null; then log "starting watchdog"; nohup node watchdog.mjs >> watchdog.log 2>&1 & fi
  if ! pgrep -f "next-server|next start" > /dev/null && [ -d "$APP/.next" ]; then
    log "starting app on :3000"; (cd "$APP" && PORT=3000 nohup npm run start > /tmp/handed-app.log 2>&1 &)
  fi
  # Authenticated gateway for a serverless deployment (localhost only).
  if ! pgrep -f "rpc-proxy.mjs" > /dev/null && [ -f .proxy-token ]; then
    log "starting rpc-proxy"; PROXY_TOKEN_FILE=.proxy-token STORE_FILE=./deploy-store.json nohup node "$APP/scripts/rpc-proxy.mjs" >> rpc-proxy.log 2>&1 &
  fi
  # Public tunnel to the gateway, only when deploy.enabled exists. Quick-tunnel creation is
  # rate limited, so retry at most every 15 min. The URL changes on every new tunnel.
  if [ -f deploy.enabled ] && ! pgrep -f "cloudflared tunnel" > /dev/null; then
    now=$(date +%s); last=$(cat .tunnel-last-try 2>/dev/null || echo 0)
    if [ $((now - last)) -ge 900 ]; then
      echo "$now" > .tunnel-last-try; log "starting cloudflared quick tunnel"
      nohup ./cloudflared tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:8300 > tunnel.log 2>&1 &
    fi
  fi
  if [ -f tunnel.log ]; then
    u=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' tunnel.log | head -1)
    if [ -n "$u" ] && [ "$u" != "$(cat tunnel-url.txt 2>/dev/null)" ]; then echo "$u" > tunnel-url.txt; log "tunnel URL changed (see tunnel-url.txt); redeploy the preview"; fi
  fi
  sleep 15
done
