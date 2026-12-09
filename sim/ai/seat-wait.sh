#!/usr/bin/env bash
# The seat's side of `--brain files` (sim/ai-runner.ts): waits for request <k> of this seat and prints it.
#   bash sim/ai/seat-wait.sh <seat dir> <k>
# Prints the request, "GAME OVER" when the game has ended, or "STILL WAITING" after about 9 minutes.
dir="$1"; k="$2"
for _ in $(seq 1 1080); do
  if [ -f "$dir/req-$k.txt" ]; then cat "$dir/req-$k.txt"; exit 0; fi
  if [ -f "$dir/../DONE" ]; then echo "GAME OVER"; exit 0; fi
  sleep 0.5
done
echo "STILL WAITING"
