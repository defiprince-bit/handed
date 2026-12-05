#!/bin/bash
# One command to bring the Handed stack back after a box restart (this box has no cron,
# systemd or boot hook: PID 1 is tini). Safe to run any time; does nothing if already up.
cd "$(dirname "$0")"
if pgrep -f "supervise.sh" > /dev/null; then echo "supervisor already running"; else
  setsid nohup ./supervise.sh > /dev/null 2>&1 < /dev/null & echo "supervisor started"; fi
