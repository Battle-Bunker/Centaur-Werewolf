#!/bin/sh
# Starts queue-brain runners for the given game labels of sim/ai/deduction-aids.json (agents then play the seats).
for g in "$@"; do mkdir -p /tmp/budget3-$g; nohup npx tsx sim/ai-runner.ts games sim/ai/deduction-aids.json --out sim/runs/da3 --brain queue --queue /tmp/q3 --only $g --budget /tmp/budget3-$g/budget.json > sim/runs/da3/$g.log 2>&1 & done
