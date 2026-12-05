#!/bin/bash
# Keeps the Handed stack up: hub + payer Fiber nodes, the peer watchdog, the local app and
# (when relay.env exists) the relay worker that serves the hosted site. Checks every 15s.
# Start it with ./up.sh (idempotent).
cd "$(dirname "$0")"
APP=/workspace/handed-app/handed
log() { echo "$(date '+%F %T') WAT $*" >> supervise.log; }
log "supervisor started (pid $$)"
while true; do
  for n in hub payer; do
    if ! pgrep -f "fnn -c $n/config.yml" > /dev/null; then log "starting $n node"; ./start.sh $n; sleep 5; fi
  done
  if ! pgrep -f "node watchdog.mjs" > /dev/null; then log "starting watchdog"; nohup node watchdog.mjs >> watchdog.log 2>&1 & fi
  # Local app (local mode: file store, direct node RPC) on :3000.
  if ! ss -ltn 2>/dev/null | grep -q ':3000 ' && [ -d "$APP/.next" ]; then
    log "starting app on :3000"; (cd "$APP" && PORT=3000 nohup npm run start > /tmp/handed-app.log 2>&1 &)
  fi
  # Relay worker for the hosted site: outbound only. relay.env (chmod 600) holds the
  # hosted database URL and token; it is never printed.
  if [ -f relay.env ] && ! pgrep -f "src/worker/relay.ts" > /dev/null; then
    log "starting relay worker"
    (cd "$APP" && set -a && . /workspace/handed-node/relay.env && set +a && nohup npm run relay >> /workspace/handed-node/relay.log 2>&1 &)
  fi
  sleep 15
done
