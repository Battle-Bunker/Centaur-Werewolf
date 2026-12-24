#!/bin/sh
# Brings this container to the pinned gym commit with a local Convex backend running. Safe to run before every batch:
# when nothing changed it only checks. Usage: sh sim/gym/worker.sh   (docs/gym/WORKER.md)
# The pin is $GYM_HOME/PIN: one commit that every worker plays on, moved by the campaign lead between batches.
set -e
cd "$(dirname "$0")/../.."
HOME_DIR=${GYM_HOME:-/mnt/project-files/gym}
PIN=$(cat "$HOME_DIR/PIN" 2>/dev/null || true)
unset CONVEX_DEV_DEPLOY_KEY            # never push to a cloud deployment from a worker
export NODE_USE_ENV_PROXY=1 CONVEX_AGENT_MODE=anonymous

ready() { grep -q "functions ready" /tmp/convex.log 2>/dev/null && pgrep -f "convex-local-backend" >/dev/null && curl -s -m 5 -o /dev/null http://127.0.0.1:3210/version; }
stop() { pkill -f "[c]onvex dev" || true; pkill -f "[c]onvex-local-backend" || true; sleep 2; }

if [ -n "$PIN" ] && [ "$(git rev-parse HEAD)" != "$PIN" ]; then
  # A pin moves under no game: a worker calls this between batches only.
  git fetch -q origin && git checkout -q --detach "$PIN" && echo "now on pin $PIN"
  stop; rm -f /tmp/convex.log
fi
if [ ! -d node_modules ] || ! cmp -s package-lock.json node_modules/.gym-lock; then stop; rm -f /tmp/convex.log; npm ci --silent >/dev/null 2>&1; cp package-lock.json node_modules/.gym-lock; fi
for try in 1 2 3 4; do
  if ready; then break; fi
  stop; nohup npx convex dev > /tmp/convex.log 2>&1 &
  # The first run can crash while it downloads the dashboard; the next try gets past it.
  i=0; while [ $i -lt 45 ]; do sleep 1; i=$((i+1)); if ready; then break 2; fi; if grep -q "ERR_ASSERTION\|Error:" /tmp/convex.log && [ $i -gt 12 ]; then break; fi; done
done
ready || { echo "convex did not start; see /tmp/convex.log"; tail -5 /tmp/convex.log; exit 1; }
if [ ! -f /tmp/gym-env-ok-4 ]; then npx convex env set AUTH_DEV_BYPASS 1 >/dev/null 2>&1 && npx convex env set AI_ANSWER_MS 900000 >/dev/null 2>&1 && npx convex env set AI_FLOOR_MS 120000 >/dev/null 2>&1 && touch /tmp/gym-env-ok-4; fi
echo "worker ready on $(git rev-parse --short HEAD)"
