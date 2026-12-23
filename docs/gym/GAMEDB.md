# The game database

Every recorded game in one SQLite file, `$GYM_HOME/games.db` (`/mnt/project-files/gym/games.db`), so that a question such
as "games with a Pale Foal and no plain Werewolf that the Centaurs won" takes a second instead of a script over 1,700
folders. It holds the deal, the night, the talk, each AI player's private notes and leans, the votes and the result.

```sh
npm ci                                      # once in a new container
npx tsx sim/gamedb/cli.ts find --dealt "Pale Foal" --no-dealt Werewolf --won centaur --current
npx tsx sim/gamedb/cli.ts show gbo1-DF5-d11-r1-w10
```

`find` prints the win split of all matches, then the newest 20. It says so when recorded games are not loaded yet; then
run `sync` (it only reads the new ones).

## Search flags

Flags combine with AND. Any flag with a value can be negated with `--no-`, and repeated.

| Flag | Finds games where |
| --- | --- |
| `--dealt A,B` | players were dealt all of these cards. `--no-dealt A,B`: no player was dealt either |
| `--held A` | a player held it at the vote (a copier counts as what it copied) |
| `--fell A` | a player holding it was eliminated |
| `--centre A`, `--deck A` | it was dealt to the centre; it is in the deck |
| `--won centaur` | that team won (`centaur`, `werewolf`, `pyre`, or `nobody`). The Pyre can win alongside another team |
| `--said REGEX`, `--thought REGEX` | someone said it at the table; an AI player wrote it in its private notes |
| `--roster DF5`, `--players 5,6`, `--campaign`, `--epoch`, `--source ai` or `people` | as named; commas mean "any of" |
| `--talk rounds` | how the discussion ran, see below |
| `--current` | the game followed today's rules and card versions |
| `--flipped`, `--replays 2` | the same deal and night, played again, ended differently; was played at least this often |
| `--seat SQL` | some seat matches, e.g. `--seat "x.dealt='Sage' AND x.fell AND x.claim_true"` |
| `--event`, `--message`, `--turn`, `--claim`, `--action SQL` | the same for a night event, message, AI turn, claim, or thing done in the app |
| `--where SQL` | anything about the game `g`, e.g. `--where "g.wolves = 0 AND g.moved >= 2"` |
| `--invalid` | also include games the gym ruled invalid (left out by default) |

A card is a role's name or id. `Foal:2` means at least two. `@wolf` is any card that counts as a Werewolf, **which
includes the Pale Foal**; `@centaur`, `@werewolf` and `@pyre` are any card of that team.

Output: `--count`, `--limit N`, `--random` (a random sample), `--show` (whole games), `--no-notes`, `--json`, and
`--by EXPR` for the win split per value, e.g. `--by roster` or `--by g.wolves_fell`.

## SQL

`sql "SELECT ..."` runs any query (`REGEXP` works, ignoring case) and `schema` lists the columns.

| Table | One row per | Worth knowing |
| --- | --- | --- |
| `games` | game | `winner` such as `centaur+pyre`; `wolves`, `phoenix`, `wolf_team`, `pyre_team` count seats at the vote; `*_fell` count eliminations; `current` |
| `seats` | player | `plays` is the card that counted; `claim` and `claim_true` are the first role claimed; `vote_wolf`, `vote_team`: what the voted player held; `player` and `model` are the AI's style and model |
| `events` | night log line | `kind` (look, swap, disguise, copy, team, learned, ...), `role` as shown and `true_role` |
| `messages` | chat message | in people's games also the time, and `seal` / `forged` for a sealed one |
| `actions` | thing done in the app, in order | people's games only: night rules set and changed, votes and changes of vote, tokens, ready, timers; `args` as sent, `changed` every stored value it changed |
| `turns` | AI decision | `notes`, `say`, and `pick`: the seat it leaned to or voted for, with `pick_team` and `pick_plays` |
| `claims` | role or look claimed in chat | read by pattern matching, see below |
| `centre`, `roles` | centre card; role as it is today | |
| `nights` | deal and night played (a view) | `replays`, wins per team, `flipped` |

Did talk or luck decide? Compare days that followed the same night:

```sh
npx tsx sim/gamedb/cli.ts sql "SELECT * FROM nights WHERE roster = 'DF5' AND replays > 1 ORDER BY flipped DESC"
```

How did the Centaurs' suspicion move during the talk (share of leans on the Werewolf team, by speaking turn)?

```sh
npx tsx sim/gamedb/cli.ts sql "SELECT turn, count(*) n, avg(pick_team = 'werewolf') on_wolves FROM (SELECT t.*, row_number() OVER (PARTITION BY t.game, t.seat ORDER BY t.n) turn FROM turns t JOIN seats s USING (game, seat) WHERE t.kind = 'speak' AND s.team = 'centaur') WHERE pick IS NOT NULL GROUP BY turn"
```

## What to be careful about

- **Older rules.** Without `--current` a search mixes rules. `epoch` is the rule set (sim/gym/epoch.ts); games before 23
  December had no Kindler hunt, and wolf allies did not know the Werewolves.
- **How they talked.** `talk` is `rounds` when the AI players wrote each round of messages at the same time, unseen by each
  other. Every AI game up to 23 December is like that, and nobody at a real table can do it: matching claims made in one
  round could not have been copied. Games with a natural flow say `flow` (the runner writes `talk` in `game.json`; a game
  without it counts as `rounds`). People's games say `aloud`.
- **Random nights.** Most games have `night = 'random'`: night targets were drawn, not chosen, so they say nothing about
  night skill.
- **Claims are read by patterns.** The role claims are good enough to count. A look claim (`kind = 'look'`) is often
  misread, so read the message before calling someone a liar.
- **Names are today's.** The Foal was called Centaur until 10 December, and the chat of those games still says so.
- **People's games** (`source = 'people'`) hold the night, votes, tokens, typed talk and every action, but not what was
  said aloud. Their rules are whatever that table set (`rules`, `settings`, and the commit in `build`), so `current` is
  empty and `--current` leaves them out. An unfinished game is there with `--invalid`. Games before 10 December have only
  their typed talk. In the 12 games of 23 December, recovered from the database's change log, `actions` were worked out
  from what changed (`via = 'worked out'`).

## Loading

`sync` adds every game in the gym's ledger that is missing, about 700 games a minute. `sync --rebuild` starts again,
which is needed after a change to `SCHEMA` or to how rows are read. People's games are then loaded again from their copies;
the extra source needs:

```sh
# 109 AI games from before the gym (9 December)
mkdir -p /tmp/confirm2 && tar xzf /mnt/project-files/roster-confirm2/runs.tgz -C /tmp/confirm2
npx tsx sim/gamedb/cli.ts sync --dir /tmp/confirm2/sim/runs/ai/confirm2 --campaign confirm2 --raw roster-confirm2/runs.tgz
```

People's games: `npx tsx sim/gamedb/cli.ts sync --app` copies the app's records (reading only, with the dev deploy key in the
environment) to `/mnt/project-files/app-games/`, then loads them. A game still going is read again the next time.
