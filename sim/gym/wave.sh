#!/bin/sh
# Starts one agent-brain runner per game label of a spec (seat agents then play through sim/seat.ts on the queue).
#   sim/gym/wave.sh <spec.json> <outDir> <queueDir> <label>...
spec=$1; out=$2; q=$3; shift 3; mkdir -p "$out" "$q"
for g in "$@"; do mkdir -p /tmp/gbudget-$g; nohup npx tsx sim/ai-runner.ts games "$spec" --out "$out" --brain agent --queue "$q" --only "$g" --budget /tmp/gbudget-$g/budget.json > "$out/$g.log" 2>&1 & done
