# Gym worker: how a cloud thread plays gym games

You are one of several workers. You only play and record games; the campaign lead decides which games, on which commit,
and how many ([../balance/README.md](../balance/README.md)). Everything runs in this cloud container, never on Chris's PC.

**Prompt for a new worker thread** (the lead fills in the name):

> Be gym worker `w1`: follow docs/gym/WORKER.md in Battle-Bunker/Centaur-Werewolf (branch develop) exactly, looping
> until the gym prints STOP, PAUSED, BUDGET or NOTHING, or a usage limit stops you. Use subagents as that page says.

## Setup (about 1 minute)

```sh
cd /home/user/Centaur-Werewolf && git fetch -q origin && git checkout -q --detach origin/develop
sh sim/gym/worker.sh        # goes to the pinned commit, installs, starts the local Convex backend; repeat it if it fails
```

## Loop

1. One Bash call (use your own worker name; `record` does nothing the first time):
   ```sh
   cd /home/user/Centaur-Werewolf && export GYM_SESSION=w1 && npx tsx sim/gym/cli.ts record; sh sim/gym/worker.sh && npx tsx sim/gym/cli.ts next --slots 20 --start
   ```
   It records the last batch, follows the pin if it moved, claims games that fit in 20 seats, starts them, and prints
   one line per seat: `model<TAB>prompt`. For skewed games it first waits a few seconds for dawn, because the models are
   dealt by team then ([SKILL.md](../balance/SKILL.md)): use exactly the model each line names.
2. At once launch ONE subagent of type `seat` per printed line, **all in a single message**: `model` from the line, the
   prompt verbatim, description "seat". The day clock is running; a seat launched later is a dead seat.
3. When all have returned, go to 1. Do not read transcripts, analyse, summarise or post between batches: other
   sessions do that, and your context has to last for 20 or more batches.

A batch takes 5 to 25 minutes (one voice at a time). An invalid game now and then is normal. If two batches in a row record nothing valid, say
so in your thread and stop.

## Ending

- `STOP`, `PAUSED`, `BUDGET`: run `record` once more, post one line with your game count, and stop. `NOTHING`: wait
  for one minute, try once more, then the same.
- A usage or rate limit in a subagent's result is the normal end of a campaign: run `record` once and stop. Seats that
  report a limit may still have finished their game, so always record.
- Never edit ledger files, never merge or push, never start games any other way.

- If a seat is stopped by a safety check, say so in your thread and finish the batch. Two such batches in a row: stop. Do not change a brief to get past it.
- "convex did not start" after the pin moved BACK to an older commit: the local database holds rooms of the newer one. Move `.convex/local`
  aside, remove `/tmp/gym-env-ok-4` and `/tmp/convex.log`, and run `sh sim/gym/worker.sh` again. Recorded games are safe in the ledger.
- Players must be of type `seat` (`.claude/agents/seat.md`), whose only tool is Bash. Any other type can reach Chris's connectors, and with them the live app's rooms and
  presets. If `seat` is not among your agent types, stop and say so in your thread; never use another type instead.
