# Centaur Werewolf: rules reference

This file is generated (`npx tsx sim/make-rules-reference.ts`) from the engine's own data; a test fails if it is stale.
It states the game exactly as built. Design history: docs/design/synthesis.md and docs/design/owner-directions.md.

## 1. Setup

- 3 to 12 players. The deck holds one card per player plus 3 to 6 centre cards (a room setting, default 3). Any card may
  appear up to 12 times. Each player is dealt one card face down; the rest lie face down in the centre.
- **Required cards** (the room setting `mustDeal`, set by `setup.setMustDeal { team, roles }`, shown to everyone): for
  each team the host may name roles of which at least one card must be dealt to a player. The deck is reshuffled until
  every such set is met, so every deal that qualifies is equally likely. A team with no set (the default) requires
  nothing: all its cards may lie in the centre. A named role that is not in the deck is ignored.
- Seating is a random circle (seat 0 to n-1, clockwise). Every game records its shuffle seed (shown after the game).
- A **play-test table** (chosen at creation, shown to everyone) lets the host fix the seed, the seating or the exact
  deal, and see the deal. Ordinary tables cannot.

## 2. Phases and timers

| Phase | What happens | Ends |
| --- | --- | --- |
| Night: planning | Everyone reads their card and writes the rules for their night action(s): one rule per step, conditional where a step may depend on a card seen at an earlier step. A copier makes its copy now (see section 8). Nobody sees who is ready. Nothing is decided live. | The planning timer (10-600 s, default 60), or every seated human ready |
| Night: resolution | The whole night resolves at once, in the table's night order (section 8), from everyone's rules, **whether or not anyone holds a card that performs an action**. Each player acts by the card they were DEALT (a copier: also by the card it copied). A step left without a rule gets a uniformly random legal decision (declining an optional step is one of the equally likely choices). There are no turns and no per-role timers: the night's length does not depend on the number of roles. Afterwards each player sees a personal timeline: the public sequence of the night's entries with their own events placed in it. | Immediately |
| Dawn | Proclamations are published (in random order under the dawn rule); a public mark nobody made (an unheld Cuckoo's egg) is laid on a random seat; if the deck's Phoenix is held by no player, every held Heir card becomes a Phoenix; bitten players and Heirs so turned are told privately. | Immediately |
| Discussion | Chat. Players mark themselves ready. A Hush may cut; a Moon-Thief may queue its swap (only under the day-swap rule, off by default). No voting. | Its timer (30-1800 s, default 300), the host, or every seated human ready |
| Vote | Each seated player votes for one other player and may change it. Votes are secret until the end; only "has voted" is public. Chat closed unless the rule opens it. | Its timer (5-120 s, default 20) or every seated human has voted |
| Count | Missing votes are cast uniformly at random (marked "did not vote in time"). The Moon-Thief's swap happens (day-swap rule only). Then the resolution order below. | |

## 3. Table rule settings

| Rule | Title | Default | Values | Meaning (at the default) |
| --- | --- | --- | --- | --- |
| `bloodPrice` | Blood Price | true | on / off | The Centaurs win only if more Werewolves than Centaurs are eliminated: a tie that takes down a Centaur along with a Werewolf is a loss for the Centaurs. |
| `census` | Den Census | "all" | all / three / allButOne / off | Every card of the pack (Werewolves and the cards that wake with them) learns which roles were dealt to the centre: the roles, not their positions. |
| `dawnProclamations` | Proclamations at dawn | true | on / off | Every proclamation (the Herald's, and a Forger's) is published together at dawn, in random order, each marked "Herald's turn" and true at that moment of the night. |
| `biteNamesBiter` | The bitten know the Biter | true | on / off | A bitten player is told which seat bit them. |
| `eavesdropGhost` | Eavesdropper's own result | true | on / off | If nobody was dealt the role the Eavesdropper names, it secretly gets a real result of its own as if it held that role (looks only, never moves), and is not told which case happened. |
| `kindlerDeathVoids` | A Kindler's fall voids the day | false | on / off | With a Werewolf team at the table, eliminating a Kindler while a Phoenix is held is, like any elimination without a Werewolf, a Werewolf-team win. |
| `lureSparesPhoenix` | The Lure spares the Phoenix | false | on / off | The Lure may dress any card, the Phoenix included. |
| `lureAfterEmber` | The Lure follows the ember | false | on / off | The Lure dresses in the night order's usual place and is told nothing of the ember's swap. |
| `openingStatements` | Opening statements | false | on / off | The discussion opens straight into free chat. |
| `openingSeconds` | Opening window | 60 | 20 to 180 | With opening statements, the window for them lasts 60 seconds (it ends early once every player has posted). |
| `bloodPriceCondemned` | Blood Price counts the condemned | false | on / off | Every eliminated Centaur-team player counts against the Centaurs under the Blood Price, whoever voted for them. |
| `packCovers` | Pack covers | false | on / off | The pack gets no cover roles: each pack member chooses its own claim. |
| `daySwap` | Moon-Thief's day swap | false | on / off | The Moon-Thief has no day swap: it is a Werewolf of the pack and nothing more. (Off by default: a swap after the talking makes the talking irrelevant.) |
| `thiefMinPlayers` | Moon-Thief table size | 7 | 3 to 12 | With the day swap on, the Moon-Thief may be in the deck only with 7 or more players. |
| `eliminationVotes` | Votes to eliminate | 2 | 2 to 4 | The player or players with the most votes are eliminated, if that is at least 2 votes; otherwise nobody is. |
| `mandatorySteps` | Mandatory night steps | false | on / off | Optional night steps (trade or keep, give or not, bite or not, scent or not) may be declined. |
| `chatDuringVote` | Chat during the vote | false | on / off | Chat closes when the vote phase begins. |
| `cutSeconds` | Hush cut length | 60 | 15 to 180 | A Hush's cut lasts 60 seconds. |
| `cutDuringVote` | Hush during the vote | false | on / off | A Hush may cut only during discussion, and a cut ends when the vote phase begins. |
| `phoenixKnowsKindlers` | Phoenix knows its kin | false | on / off | The Phoenix does not know who the Kindlers are; the Kindlers know where the Phoenix was dealt. |
| `burningDeniesWolves` | A burning denies the wolves | true | on / off | When a Phoenix holder is eliminated (a burning), the Werewolf team cannot win, and the Centaurs win only if a Werewolf was eliminated too (with Blood Price deciding ties as usual). |
| `pyreFallback` | When no Phoenix is held | "kindler" | kindler / none | If no player holds a Phoenix card at the count, the Pyre wins if any player holding a Kindler card is eliminated (that counts as a burning). In a Kindler hunt it is the reverse: the Pyre wins if no Kindler falls. |
| `kindlerHunt` | The Kindler hunt | true | on / off | The Centaurs hunt Werewolves first. If nobody is on the Werewolf team, they hunt Kindlers: they win if a Kindler falls and no Phoenix burns (the Blood Price still applies). Facing a Phoenix with no Kindlers, they win if it does not burn; facing Kindlers with no Phoenix, the Pyre wins if none of them falls. Nobody is told which hunt is on. |
| `nightNoise` | Night noise | 0 | 0 to 100 | No noise: a night look reports the card as that viewer sees it (distortion cards aside). |
| `revealInstance` | Reveal the order within a stack | false | on / off | When several cards share an action that changes the game, their players are shown only that they acted with that entry of the night, not in which place: nobody can say which copy they were. |

## 4. Information, looks and movement

- **A look shows a card as it is at that moment**, as seen by that viewer. Later moves may change what is there.
- **Cards move**: swaps, rotations and the Moon-Thief's day swap move cards between seats and the centre. A moved card
  carries its team, its win rule and anything bound to it (an egg, a bond, a distortion token). Nobody is told their
  card moved (the Sentry may detect *that* a nearby card moved; nothing detects direction or destination).
- **You act by the card you were DEALT; you win by the card you HOLD at the count** (unless bitten: a bitten player plays for the Werewolf team; a copier's card counts as what it copied).
- **Card instances**: every physical card is distinct even when several copies of a role exist; marks bind to the
  physical card.
- **What a look shows**, in order: a passing twin shows its original; then the latest card distortion (Glamour: a chosen
  role; Will-o'-Wisp: one random wrong role); then, for a look at a centre card, the viewer's veil (Mistweaver: a chosen
  role; Fogbank: a random wrong role at each look). **Werewolf-team looks and the Herder's count always see the truth.**
  Team-only looks show the team of the role seen. Proclamations publish what their maker saw. Conditional plans branch
  on what the actor saw. Distortions last until dawn.
- **Night noise** (rule `nightNoise`, 0 to 100, default 0): about that percentage of night looks at a card show a
  random card from the deck instead. When noise triggers, one card is drawn uniformly from every card of the deck in
  play (dealt and centre; a role with several copies weighs more) and the viewer is told that card's role, or for a
  team-only look its team. Nothing is excluded: the draw may be the true card, or what the look would have shown anyway,
  so the share of wrong looks is slightly under the setting. Each card of each look is a separate draw from the game's
  random source (a seeded scenario replays exactly; at 0 nothing is drawn). It strikes every viewer, the Werewolf team
  included, and the viewer is never told. **Card views only, except a copied card**: a copier's look at the card it
  copies (Gleaner, Echo: any `adopt` step) is never noisy and draws nothing, because the copier then plays that
  card's action. There is no other exemption: a look at a card just taken (Poacher, Cutpurse, Drifter) and the Biter's
  look are noisy. No other information is ever noisy (counts, the census, seat knowledge, movement notices,
  proclamations, overheard copies, dawn notices). Only what is TOLD changes: the journal, a conditional plan's branch
  and a Notary's sealed report use what the player was told, while every action operates on the real card (a bite, a
  count, a win), so an outcome can contradict a look. The results mark every look that noise changed: told X, was Y.
- **The evidence amendment**: the game never publishes a pure, easy confirmation. Everything it vouches for in public is
  indirect (a pair, a relation), ambiguous, and fakeable: a defector card in the deck can produce the identical artefact,
  and the deck rules guarantee one is in the deck (it may lie in the centre). Private looks are unaffected.
- **Proclamations** (Herald, Pale Herald) say "at least one of these two centre cards is a <role>", published at dawn,
  anonymous. A deck with a proclamation must hold a Forger, whose forged proclamations are identical (any two centre
  cards, any role in the deck). Only the results tell them apart.
- **Seals**: a sealed chat message is signed by a ROLE only ("Sealed: the Signet"), never by a player: no name, seat,
  avatar or assistant marker until the game ends (the poster sees it is theirs). Real and forged seals are identical;
  a deck with a sealing card (Signet, Notary) must hold a seal forger (Counterfeiter, False Witness). A Notary's report is
  indirect: "at least one of <A>'s and <B>'s cards was a <role>".
- **Presence**: a player shows offline after 16 s without a heartbeat. A Hush's cut makes its victim's connection fail for
  the cut length; others see exactly what a real drop looks like. Nothing a cut player sends goes through; a vote they
  could not cast becomes random. Only the results reveal cuts.

## 5. How a game is decided (in this order)

1. **Swap.** The Moon-Thief's queued swap, only if the day-swap rule is on (off by default).
2. **Tally.** Each vote weighs by the voter's HELD card (Chiron and Heavy Hand: 2). Every seat tied on the most votes is
   eliminated, if that is at least the "Votes to eliminate" rule (default 2). Otherwise nobody is.
   The Bellwether: if several seats tie on the most votes and whoever HOLDS the Bellwether voted for one of them, only
   that seat is eliminated. Then protections and immunity apply.
3. **Teams.** A bitten seat is on the Werewolf team; everyone else is on the team of the card they hold (a copier's
   card: the team of what it copied).
4. **Main result** (Centaurs v. Werewolves).
   - (a) If an eliminated player holds a decoy (Stalking Horse), the Werewolf team wins.
   - (b) Else, if nobody is on the Werewolf team at all (no Werewolf-team card held, nobody bitten):
     - **The Kindler hunt** (rule on by default), if any Pyre card is held. The Centaurs hunt Werewolves first; with none
       to face, they hunt Kindlers (K = Kindlers eliminated: Pyre cards that are not a Phoenix). They win if K ≥ 1
       (with Blood Price, K > C) and no Phoenix burns; if a Phoenix burns, only the Pyre wins. No Kindler held: they win
       if the Phoenix does not burn. No Phoenix held: a Kindler's elimination is no burning, and the Pyre wins if K = 0
       (unless "When no Phoenix is held" says the Pyre cannot win). Otherwise no team wins. Nobody is told that there
       is no Werewolf team.
     - With no Pyre card held, or the rule off: Centaurs win if nobody is eliminated; otherwise no main team wins.
   - (c) Else, with Blood Price: Centaurs win only if W > C (W = Werewolves eliminated, C = Centaur-team players
     eliminated). Without it: Centaurs win if W ≥ 1. Otherwise the Werewolf team wins (nobody eliminated included).
   - **No Werewolf held.** If no player holds a Werewolf card at the count (after a Whelp's turn at dawn) but someone is
     on the Werewolf team, every Werewolf-team player (a wolf ally's holder, a bitten player) counts as a Werewolf in W.
   - Every member of the winning team wins, alive or dead. Pyre and loner cards count in neither W nor C; while a
     Werewolf is held, neither do bitten players and Werewolf-team cards that are not Werewolves (eliminating one then
     never wins for the Centaurs).
   - **Wolf allies** are on the Werewolf team but are NOT Werewolves: Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Poacher, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Grey Herder.
     Under the Blood Price an ally's elimination counts for neither side (not in W, not in C). The shadow twins that
     ARE Werewolves count in W like any Werewolf: Dun Foal, Dusk Rustler, Hollow Sage.
   - With "Blood Price counts the condemned", C leaves out a Centaur-team player whom only Werewolf-team players voted for.
   - The result screen's "Eliminated" section lists each eliminated seat with how it counted (`outcome.counted`).
5. **The burning.** If a player holding a Phoenix card is eliminated (a Phoenix: the card, a copy of it, or an Heir's
   card turned at dawn), every player holding a Pyre card wins, alive or dead. If no player holds a Phoenix at the
   count, by default a Pyre card's holder being eliminated counts as the burning (rule "When no Phoenix is held"; never in a Kindler hunt). With
   "A burning denies the wolves" (default on), a burning removes any Werewolf-team win (the Stalking Horse's too), and
   the Centaurs keep their win only if it came from (c).
6. **Loners.** The Cuckoo holder wins if its card's egged seat is eliminated and they are not; then the Oxpecker holder
   wins if its card's bonded seat is a winner.

**Count as Werewolves:** Werewolf, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Dun Foal, Dusk Rustler, Hollow Sage, Mirage.
**Werewolf team but not Werewolves:** Stalking Horse, Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Poacher, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider, Grey Herder.

## 6. Calibration: abilities act on beliefs, not on the result

The owner's principle (docs/design/owner-directions.md, section 11): an ability may change what is true at night or what
can credibly be said, but nothing should rewrite who holds what after the table has made up its mind. Applied:
- **Ember-Carrier**: a mandatory blind swap of two other players' cards at NIGHT (in the brood's turn), not a vote-lock
  move. It can carry the Phoenix to someone who does not know, but the table talks after it, and the Sentry may notice.
- **Moon-Thief**: its vote-lock swap is kept but OFF by default (rule "Moon-Thief's day swap").
- **Heavy Hand**: its vote counts double whoever it goes to (like Chiron), so a misplaced vote costs the Pyre too; it is
  no longer a free weight that only ever helps the burning.
- **Heir**: kept; it acts at dawn, before the talk, and its holder must still persuade the table.
- **Stacking**: several Pyre supporters of one kind are allowed; each acts at night or through talk.

## 7. Scenario replay (play-test tables)

To replay one scenario many times with only the day varying:
1. Create the room with `room.create { playtest: true }` (everyone sees the play-test badge).
2. As host (host grant only), fix the deal and every random draw: `setup.fixDeal { seats: [player ids, seat 0 first],
   cards: [seat 0, …, then centre card 1, …], nightSeed: n }`. The night seed drives every random draw of the night and
   the count (random information, random distortions, night noise, forced moves, the unheld egg, random votes), each moment from its
   own seeded stream, so identical decisions give identical results. If only `seed` is given, the night seed is
   derived from it, so `seed` alone already fixes the whole scenario.
3. Queue every seat's night decisions up front with each seat's own key (`night.planStep`, with `as` for copiers),
   during planning. The planning time may be as short as 1 second at a play-test table (`setup.setTimer`).
4. After the count, `result.scenario.fingerprint` (MCP) or `game.final.fingerprint` (app) is a canonical hash of the
   deal, the night seed, the rules, the night order (when it is not the default), every night event (with what random draws produced) and the order the dawn
   proclamations were published in; runs with equal fingerprints differed only in the day.

## 8. Night actions and the night order

What happens at night is a set of **night actions**, entities of their own (`shared/nightActions.ts`). A card
references the actions it performs. Granularity: an action is everything a card does at one point of the night,
however many steps that takes; it is never split. A card has a second action only where part of its night is a
different thing in time: a **group action** it takes part in, plus its own.

- **Group action**: one entry performed together by every card that references it, whatever its role: "The pack
  wakes" (every pack card), "The allies learn the Werewolves" (every wolf ally outside the pack, except the Poacher,
  who trades its card away) and "The brood gathers" (every Kindler kind). It is one thing, not a stack.
- **Stack**: when several cards of the deck perform the same ordinary action (two Sages; a Sage and its twin), their
  copies are one entry by default, moving as a unit. The host may **unpack** it into one entry per copy
  (`"<action>#1"`, `"<action>#2"`, …) and re-stack it. Which card is which copy is fixed at the deal by a random
  draw of its own and is never shown as a number.
- **Read-only or mutating**, derived from the action's effects: a mutating action swaps, rotates, distorts, bites,
  marks, copies or proclaims; anything else only reveals information. The copies of a read-only stack have no order
  at all (each draws its random results from its own stream, so nothing depends on, or shows, an order). The copies of
  a mutating stack act one after another in the order fixed at the deal.

**The default order is derived**, not numbered: each action declares a phase and constraints, and the default is a
stable topological sort of the deck's actions over all of them. Ties go to the earlier phase, then to the action
declared first. The phases, in order:

1. **Copies** (`copy`): Copiers take their role before anything else, live, while everyone plans: the copied card's action then runs right after that card's entry.
2. **Gathering and disguises** (`opening`): Teams recognise each other and every disguise or distortion is cast, so that every later look can meet it.
3. **Looks** (`look`): Cards are read where they were dealt, before anything is stolen or swapped.
4. **Steals and swaps** (`move`): Cards change hands after the looks, so a look reports the deal and a thief can still surprise it.
5. **After the moves** (`aftermath`): Reads that want the table as the movers left it.
6. **Late movers** (`late`): A last move after the others, so that almost nothing can answer it.
7. **Last word** (`last`): Whoever must see or use the night as it finally stands: the watch, the overheard copy, the bite.

The constraints (an order that breaks one marked *warning* still plays, with that consequence; one marked *refused*
cannot be run and is not accepted):

- The copy phase opens the night: it holds every copy action and nothing else. (refused)
- A group wakes before its members act on their own. (warning)
- Disguises and distortions are cast before the looks they are meant to fool. (warning)
- Looks read the cards as dealt, before the steals and swaps. (warning)
- Reads of the table as the movers left it come after the steals and swaps. (warning)
- The late mover moves after the other steals and swaps. (warning)
- The watch comes after every move it could notice. (warning)
- A count of the neighbours' teams comes after every move that could change it. (warning)
- An overheard copy comes after everything it could copy. (warning)
- The bite comes after the cards have stopped moving. (warning)
- "Read in the Sage's place" comes after "Read a card". The Apprentice Sage wakes in the Sage's turn, right after it: placed elsewhere, its read no longer stands in for the Sage's, and a claim of either can be told apart by timing. (warning)
- "Forge a proclamation" comes after "Proclaim". The forger sees the proclamations made so far before forging its own. Placed before "Proclaim", it would see none, and could not shape its forgery around the real one. (warning)
- "Count the flanks" comes after "Bite". The count is of the team each neighbour plays for when it wakes: placed before the bite, a neighbour bitten later is not counted. (warning)

**The copy phase.** Every copy action (any action with the copy effect) belongs to the copy phase, which opens the
night and holds nothing else; within it the copy entries can be reordered. It coincides with planning: a copier's
copy is made the moment the player chooses it, against the table exactly as dealt (nothing has acted, so no disguise
applies and the look is never noisy), and cannot be changed. The player is shown the card and then writes the rules
of that card's action in the time left. A copier that has not chosen when planning ends copies a random legal card,
and the copied action runs on random decisions. Because every copy reads the table as dealt, the results of the copy
phase do not depend on the order within it. A copier that copies another copier's card gets no night action: it is a
member of that card's team and nothing more (no chain). Nobody can observe that a player is copying.

**Where a copied action runs.** A copier that became card X performs X's own action right after the original X
entry (after the last X entry when the stack is unpacked; also when the X card lies in the centre), and X's group
action with the group. Several copiers of the same card act in the order of their copy entries in the copy phase
(within a stack of copiers, in the order fixed at the deal). For a mutating X: the original cards in their order,
then the copiers.

**A table may set its own order** (the host, in the lobby, in the setup's Night order panel:
`setup.setNightOrder`, `setup.moveNightAction`, `setup.unpackNightAction`, `setup.resetNightOrder`). It is the
room setting `nightOrder`, a list of entries. Entries that are unknown or not in the deck are ignored; an action of
the deck that the list leaves out (for instance one added to the deck later) goes just before the first listed entry
whose action follows it in the default order. Reset restores the default with every stack stacked. The order in
force is public (the order of actions, never who performs them), is stated in the rules text every player and
assistant reads, is carried by presets, and is part of the scenario fingerprint when it is not the default.

**What a player learns about their place.** After the night each player's timeline places each of their events at
the entry it occurred with. For an entry that is a stack, nothing says where in the stack they stood, so nobody can
say which copy they were. The table rule `revealInstance` (default off) changes one thing: for a stack of a
MUTATING action that is still one entry, each of its players is shown their place in it. A read-only stack has no
order to show. If the host unpacked a stack, each copy's player sees which of the separate entries was theirs,
whatever the rule says. The results always show the true order.

**Rules written in advance.** A decision is fixed targets, a named role, do, skip, or a **target rule**: "at random
among the legal targets", optionally avoiding the seats the player is told of tonight (`known`: the pack it met, its
fellow Kindlers) and the cards it has already looked at (`seen`). A step that follows a look in the same action may
branch on the card seen. Steps that only happen in some cases (the lone wolf's scent, the Phoenix's kin) are
decided by the game when the action resolves. What each action needs:

| Action | Steps | Conditions and target rules it uses |
| --- | --- | --- |
| Glean a role (`glean`) | Take a role from the centre | fixed targets or a target rule; made live during planning |
| Echo a role (`echo`) | Take a role from a player | fixed targets or a target rule; made live during planning |
| The brood gathers (`brood`) | The brood gathers | nothing to decide |
| Know your kin (`kin`) | Know your kin | nothing to decide |
| Dress a card for the pyre (`lure`) | Follow the ember; Dress a card for the pyre | fixed targets or a target rule; a named role; happens only under a table rule |
| Carry the ember (`carry`) | Carry the ember | fixed targets or a target rule |
| The pack wakes (`pack`) | Meet the pack | nothing to decide |
| The allies learn the Werewolves (`allies`) | Learn the Werewolves | nothing to decide |
| The lone wolf's scent (`scent`) | Alone: scent a player | fixed targets or a target rule; do or decline; happens only for a lone pack card (decided by the game) |
| Cast a glamour (`glamour`) | Cast a glamour | fixed targets or a target rule; a named role |
| Lead a look astray (`wisp`) | Lead a look astray | fixed targets or a target rule |
| Pick up a trail (`track`) | Pick up a trail | nothing to decide |
| Veil a player's eyes (`veil`) | Veil a player's eyes | fixed targets or a target rule; a named role |
| Fog a player's eyes (`fog`) | Fog a player's eyes | fixed targets or a target rule |
| Cast a mirage (`mirage`) | Cast a mirage | fixed targets or a target rule; a named role |
| Lay the egg (`egg`) | Look at a player's card; Lay your egg on a player | fixed targets or a target rule; may branch on the card seen at its earlier step |
| Read a card (`read`) | Read a player's card | fixed targets or a target rule |
| Read in the Sage's place (`apprentice`) | Learn whether a Sage was dealt; Read a player's card | fixed targets or a target rule |
| Look for a side (`turn`) | Look at a player's card; Look at a second card? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Read two cards (`attest`) | Read two players' cards | fixed targets or a target rule |
| Look at the centre (`glance`) | Look at a centre card | fixed targets or a target rule |
| Proclaim (`proclaim`) | Proclaim two centre cards | fixed targets or a target rule |
| Forge a proclamation (`forge`) | See the Herald's proclamation; Forge a proclamation | fixed targets or a target rule; a named role |
| Poach a card (`poach`) | Swap with a player | fixed targets or a target rule |
| Peek and trade (`rustle`) | Peek at a player's card; Trade cards with them? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Cut a purse (`steal`) | Swap with a player | fixed targets or a target rule |
| Pick a pocket (`lift`) | Swap blind with a player | fixed targets or a target rule |
| Jostle a neighbour (`jostle`) | Swap blind with a neighbour | fixed targets or a target rule |
| Drift to the centre (`drift`) | Swap with a centre card | fixed targets or a target rule |
| Wander off (`wander`) | Swap blind with a centre card | fixed targets or a target rule |
| Shoe a horse (`shoe`) | Peek at a centre card; Give that card to… | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Stable a horse (`stable`) | Peek at a centre card; Give that card to… | fixed targets or a target rule; may branch on the card seen at its earlier step |
| Wrangle two cards (`wrangle`) | Swap two players' cards, blind | fixed targets or a target rule |
| Make a match (`matchmake`) | Look at a player's card; Swap it with another player's card? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Stampede (`stampede`) | Stampede three cards | fixed targets or a target rule |
| Count the strays (`count`) | Count the strays | nothing to decide |
| Keep the den (`den`) | Keep the den | nothing to decide |
| Bond to a player (`bond`) | Bond to a player | fixed targets or a target rule |
| Arrive late (`lateswap`) | Swap blind with a player | fixed targets or a target rule |
| Check the watch (`watch`) | Check the watch | nothing to decide |
| Overhear a role (`listen`) | Name a role to overhear | a named role |
| Bite (`bite`) | Look at a player's true card; Bite them? | fixed targets or a target rule; do or decline; may branch on the card seen at its earlier step |
| Count the flanks (`flank`) | Count the Werewolf team beside you | nothing to decide |

Every existing action can be written as rules in advance. The one loss against a night played live: a second
decision can branch only on a card seen earlier in the SAME action (the Rustler's trade, the Farrier's gift, the
Biter's bite), not on what the player learned in an earlier, separate action; the target rule `known` covers the
case that matters (a pack card avoiding its packmates).

How the special cases map onto actions:
- **Copiers** (Gleaner, Echo): above.
- **Shadow twins** reference the same actions as their original, so they share its entry (one stack) and can
  describe it truthfully.
- **A bitten player** changes team at dawn, not during the night: they perform the actions of the card they were dealt,
  whatever the order. The bite itself is the last step of the action "Bite".
- **Conditional actions** (the lone wolf's scent, the Phoenix's "Know your kin") keep their entry whenever a card that
  performs them is in the deck; whether a step happens is decided for each performer as the action resolves.

### The default order for the full roster

| # | Entry (`id`) | Phase | Kind | Performed by | What happens |
| --- | --- | --- | --- | --- | --- |
| 1 | Glean a role (`glean`) | Copies | copy | Gleaner | Looks at one centre card and becomes a copy of it for the rest of the game. |
| 2 | Echo a role (`echo`) | Copies | copy | Echo | Looks at another player's card and becomes a copy of it for the rest of the game. |
| 3 | The brood gathers (`brood`) | Gathering and disguises | group | Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Heir | The Pyre's Kindlers wake together: each learns where the Phoenix was dealt and who the other Kindlers are. *Automatic.* |
| 4 | Know your kin (`kin`) | Gathering and disguises | read-only | Phoenix | Only under the "Phoenix knows its kin" rule: the Phoenix learns the Kindlers' seats. *Automatic.* *Conditional.* |
| 5 | Dress a card for the pyre (`lure`) | Gathering and disguises | mutating | Lure | Makes one card show a chosen role to every look until dawn. *Conditional.* |
| 6 | Carry the ember (`carry`) | Gathering and disguises | mutating | Ember-Carrier | Must blindly swap two other players' cards. |
| 7 | The pack wakes (`pack`) | Gathering and disguises | group | Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder | Every card of the pack (the Werewolves and the cards that wake with them) learns which other players were dealt pack cards and, under the Den Census rule, which roles lie in the centre. *Automatic.* |
| 8 | The allies learn the Werewolves (`allies`) | Gathering and disguises | group | Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider | Every wolf ally that is not in the pack learns which players were dealt Werewolf cards. The Werewolves are not told who their allies are. *Automatic.* |
| 9 | The lone wolf's scent (`scent`) | Gathering and disguises | read-only | Werewolf, Stalking Horse | A pack card with no other pack card at the table may learn which team one player's card is on. *Optional.* *Conditional.* |
| 10 | Cast a glamour (`glamour`) | Gathering and disguises | mutating | Glamour | Disguises one card as a chosen role: every look at it shows that role until dawn, wherever the card moves. |
| 11 | Lead a look astray (`wisp`) | Gathering and disguises | mutating | Will-o'-Wisp | Makes one card show a random wrong role to every look until dawn. |
| 12 | Pick up a trail (`track`) | Gathering and disguises | read-only | Tracker | Is told the seat of one player dealt a scout (a Centaur-team card that learns something at night), and which card it was. *Automatic.* |
| 13 | Veil a player's eyes (`veil`) | Gathering and disguises | mutating | Mistweaver | Makes every centre card one player looks at tonight show a chosen role. |
| 14 | Fog a player's eyes (`fog`) | Gathering and disguises | mutating | Fogbank | Makes every centre card one player looks at tonight show a random wrong role. |
| 15 | Cast a mirage (`mirage`) | Gathering and disguises | mutating | Mirage | Disguises a card that is not the caster's own as a chosen role until dawn. |
| 16 | Lay the egg (`egg`) | Looks | mutating | Cuckoo | Looks at one player's card, then lays an egg on a player; everyone sees the egg at dawn. |
| 17 | Read a card (`read`) | Looks | read-only | Sage, Moonsage, Hollow Sage | Looks at one other player's card. |
| 18 | Read in the Sage's place (`apprentice`) | Looks | read-only | Apprentice Sage | Learns whether a player was dealt a Sage; if none was, looks at one other player's card. *Conditional.* |
| 19 | Look for a side (`turn`) | Looks | mutating | Turncoat | Looks at up to two other players' cards, one at a time; at the first that is not on the Centaur team, becomes a passive copy of it and stops. *Conditional.* |
| 20 | Read two cards (`attest`) | Looks | read-only | Notary | Looks at two other players' cards. A sealed report by day comes from this look. |
| 21 | Look at the centre (`glance`) | Looks | read-only | Foal, Gadfly, Dun Foal | Looks at one centre card. |
| 22 | Proclaim (`proclaim`) | Looks | mutating | Herald, Pale Herald | Chooses two centre cards: at dawn everyone is shown that at least one of them is a certain role. |
| 23 | Forge a proclamation (`forge`) | Looks | mutating | Forger | Sees what has been proclaimed tonight, then adds a forged proclamation that looks exactly the same. |
| 24 | Poach a card (`poach`) | Steals and swaps | mutating | Poacher | Must swap cards with a player, then looks at the card taken. |
| 25 | Peek and trade (`rustle`) | Steals and swaps | mutating | Rustler, Dusk Rustler | Looks at one other player's card, then may trade cards with them. |
| 26 | Cut a purse (`steal`) | Steals and swaps | mutating | Cutpurse | Must swap cards with a player, then looks at the card taken. |
| 27 | Pick a pocket (`lift`) | Steals and swaps | mutating | Pickpocket | Must swap cards with a player, blind. |
| 28 | Jostle a neighbour (`jostle`) | Steals and swaps | mutating | Stablemate | Must swap cards with a neighbour, blind. |
| 29 | Drift to the centre (`drift`) | Steals and swaps | mutating | Drifter | Must swap its card with a centre card, then looks at the card taken. |
| 30 | Wander off (`wander`) | Steals and swaps | mutating | Nomad | Must swap cards with a centre card, blind. |
| 31 | Shoe a horse (`shoe`) | Steals and swaps | mutating | Farrier | Looks at one centre card, then may give it to itself or to the next seat clockwise. |
| 32 | Stable a horse (`stable`) | Steals and swaps | mutating | Ostler | Looks at a centre card, then must swap it with any player's card. |
| 33 | Wrangle two cards (`wrangle`) | Steals and swaps | mutating | Wrangler, Horse Thief | Must swap two other players' cards, seeing neither. |
| 34 | Make a match (`matchmake`) | Steals and swaps | mutating | Matchmaker | Looks at one other player's card, then may swap it with a third player's card, seeing that one not at all. |
| 35 | Stampede (`stampede`) | Steals and swaps | mutating | Spooker, Drover | Moves three cards one place along, seeing none of them. |
| 36 | Count the strays (`count`) | After the moves | read-only | Herder, Stray Herder, Grey Herder | Learns how many Werewolf cards lie in the centre at that moment. *Automatic.* |
| 37 | Keep the den (`den`) | After the moves | read-only | Den Keeper | Looks at the cards of the players who, by now, believe they are Werewolves. *Automatic.* |
| 38 | Bond to a player (`bond`) | After the moves | mutating | Oxpecker | Looks at one player's card and bonds to that seat. |
| 39 | Arrive late (`lateswap`) | Late movers | mutating | Latecomer | Must swap cards with a player, blind, after the other movers. |
| 40 | Check the watch (`watch`) | Last word | read-only | Sentry | Learns whether its own card and each neighbour's card has been moved tonight. *Automatic.* |
| 41 | Bite (`bite`) | Last word | mutating | Biter | Looks at one player's true card, then may bite them: at dawn they join the Werewolf team. |
| 42 | Count the flanks (`flank`) | Last word | read-only | Outrider, Stray Outrider | Learns how many of its two neighbours are on the Werewolf team at that moment (bitten players included). *Automatic.* |
| 43 | Overhear a role (`listen`) | Last word | read-only | Eavesdropper | Names a role and gets a copy of everything its holder has learned tonight. |

### Every character and its actions

| Character | Actions (default entry) |
| --- | --- |
| Werewolf | The pack wakes (7); The lone wolf's scent (9) |
| Stalking Horse | The pack wakes (7); The lone wolf's scent (9) |
| Glamour | The pack wakes (7); Cast a glamour (10) |
| Moon-Thief | The pack wakes (7) |
| Tracker | The pack wakes (7); Pick up a trail (12) |
| Whisperer | The allies learn the Werewolves (8) |
| Forger | The allies learn the Werewolves (8); Forge a proclamation (23) |
| Spooker | The allies learn the Werewolves (8); Stampede (35) |
| Eavesdropper | The pack wakes (7); Overhear a role (43) |
| Biter | The pack wakes (7); Bite (41) |
| Will-o'-Wisp | The allies learn the Werewolves (8); Lead a look astray (11) |
| Den Keeper | The allies learn the Werewolves (8); Keep the den (37) |
| Whelp | The allies learn the Werewolves (8) |
| Mistweaver | The allies learn the Werewolves (8); Veil a player's eyes (13) |
| Fogbank | The allies learn the Werewolves (8); Fog a player's eyes (14) |
| Poacher | Poach a card (24) |
| Counterfeiter | The allies learn the Werewolves (8) |
| Hush | The allies learn the Werewolves (8) |
| Sage | Read a card (17) |
| Apprentice Sage | Read in the Sage's place (18) |
| Foal | Look at the centre (21) |
| Herald | Proclaim (22) |
| Notary | Read two cards (20) |
| Turncoat | Look for a side (19) |
| Rustler | Peek and trade (25) |
| Farrier | Shoe a horse (31) |
| Cutpurse | Cut a purse (26) |
| Pickpocket | Pick a pocket (27) |
| Stablemate | Jostle a neighbour (28) |
| Nomad | Wander off (30) |
| Ostler | Stable a horse (32) |
| Drifter | Drift to the centre (29) |
| Herder | Count the strays (36) |
| Outrider | Count the flanks (42) |
| Latecomer | Arrive late (39) |
| Wrangler | Wrangle two cards (33) |
| Matchmaker | Make a match (34) |
| Sentry | Check the watch (40) |
| Phoenix | Know your kin (4) |
| Kindler | The brood gathers (3) |
| Lure | The brood gathers (3); Dress a card for the pyre (5) |
| False Witness | The brood gathers (3) |
| Ember-Carrier | The brood gathers (3); Carry the ember (6) |
| Heavy Hand | The brood gathers (3) |
| Heir | The brood gathers (3) |
| Cuckoo | Lay the egg (16) |
| Oxpecker | Bond to a player (38) |
| Gadfly | Look at the centre (21) |
| Gleaner | Glean a role (1) |
| Echo | Echo a role (2) |
| Moonsage | The allies learn the Werewolves (8); Read a card (17) |
| Dun Foal | Look at the centre (21) |
| Pale Herald | The allies learn the Werewolves (8); Proclaim (22) |
| Dusk Rustler | Peek and trade (25) |
| Hollow Sage | Read a card (17) |
| Stray Herder | The allies learn the Werewolves (8); Count the strays (36) |
| Horse Thief | The allies learn the Werewolves (8); Wrangle two cards (33) |
| Stray Outrider | The allies learn the Werewolves (8); Count the flanks (42) |
| Mirage | The pack wakes (7); Cast a mirage (15) |
| Grey Herder | The pack wakes (7); Count the strays (36) |
| Drover | Stampede (35) |

Roles with no night action: Stalwart, Bellwether, Chiron, Signet, Old Nag.

## 9. Every card

Cards are in two libraries. The **primary** library is the lean set offered first when building a deck, chosen from the
balance research (docs/design/library.md): Werewolf, Spooker, Hush, Sage, Foal, Rustler, Pickpocket, Herder, Sentry, Phoenix, Kindler, Lure, Ember-Carrier, Echo, Moonsage, Hollow Sage, Stray Herder, Mirage, Drover. Every other card is in the **extended**
library: fully playable, one click away in the deck builder and the roles gallery, and addable by id (`setup.addRole`).

## Werewolf team

### Werewolf (`werewolf`)

- **Library:** primary (shown first when building a deck). **In one line:** Meets the pack. Alone, scents a team.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder); and The lone wolf's scent (`scent`; entry 9 of the full roster's default night order, with Stalking Horse).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). If no other pack card was dealt, you may also scent one player and learn which team their card is on. Your team wins by the table's win rule: no Werewolf eliminated, or (with Blood Price) no more Werewolves than Centaurs eliminated.

### Stalking Horse (`stalkinghorse`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Knows the pack. Voted out, wolves win.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. **Pack:** wakes knowing the other pack seats and gets the census. Tags: pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder); and The lone wolf's scent (`scent`; entry 9 of the full roster's default night order, with Werewolf).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Alone: scent a player* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): only if no other player was dealt a "pack" card; chooses another player's card; sees only the team of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team; if its holder is eliminated, the Werewolf team wins the main result outright (unless a burning denies it).
- **Card text:** You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). If no other pack card was dealt, you may scent one player's team. You are NOT a Werewolf. If whoever holds this card is eliminated, the Werewolf team wins, even if a Werewolf falls too.

### Glamour (`glamour`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Disguises one card as any role.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage, Grey Herder); and Cast a glamour (`glamour`; entry 10 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Cast a glamour* (MANDATORY): chooses your own card or another player's card or a centre card; names any role in the deck; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows the role they name; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). Then choose any one card (a player's, your own, or a centre card) and any role in the deck: until dawn, every look at that card shows the role you chose and its team, wherever the card moves. This fools reads, centre glances, proclamations and creatures' looks; the Werewolf team's own looks and the Herder's count see the truth.

### Moon-Thief (`moonthief`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** May swap two players' cards by day.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Tracker, Eavesdropper, Biter, Mirage, Grey Herder).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the player DEALT it may queue a swap of two other players' cards during discussion or the vote; it happens as the vote ends, before counting (day_queueSwap).
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). Only if the table's "Moon-Thief's day swap" rule is on (it is off by default): during the day, if you were DEALT this card, you may secretly queue one swap of two other players' cards, and change or clear it until the votes lock. The swap happens the instant voting ends, before anything is counted: votes are weighed and every win is decided by the cards after the swap.

### Tracker (`tracker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Learns a scout's seat and card.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Eavesdropper, Biter, Mirage, Grey Herder); and Pick up a trail (`track`; entry 12 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Pick up a trail* (automatic): learns which other seats were DEALT a card tagged "scout" (only 1, chosen at random), and which card each was dealt (journal label "A scout").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). You are also told the seat of one player dealt a scout, and which card they were dealt, chosen at random. A scout is any Centaur-team card that learns something at night: the Sage, the Foal, the Herald, the Herder, the Rustler and the like (the cards that only swap blind, or sleep, are not scouts).

### Whisperer (`whisperer`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Knows every Werewolf.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. You have no power beyond knowing them. You win when the Werewolf team wins, even if you are eliminated. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Forger (`forger`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Forges a Herald's news.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Forge a proclamation (`forge`; entry 23 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *See the Herald's proclamation* (automatic): sees what the Herald proclaimed so far tonight (or that nothing was).
  - *Forge a proclamation* (MANDATORY): chooses 2 different cards (each a centre card); names any role in the deck; adds a forged proclamation "at least one of the two chosen centre cards is a <named role>", published at dawn exactly as the Herald's, in random order with the real ones.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. You see what the Herald proclaimed tonight, or that nothing was. Then you choose two centre cards and a role in the deck: at dawn "at least one of these two centre cards is a <role>" is published exactly like a Herald's proclamation, and nobody can tell which is which until the results. A deck with a Forger has a Herald, and a deck with a Herald has a Forger. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Spooker (`spooker`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Shuffles three cards.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Stampede (`stampede`; entry 35 of the full roster's default night order, with Drover).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Stampede three cards* (MANDATORY): chooses 3 different cards (each another player's card or a centre card); moves the chosen cards one place along (first to second's place, second to third's, third to first's), seeing none of them.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. Choose three cards other than your own, from players or the centre. The first goes to the second's place, the second to the third's, the third to the first's. You look at none of them. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Eavesdropper (`eavesdropper`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Overhears one role's night.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Biter, Mirage, Grey Herder); and Overhear a role (`listen`; entry 43 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Name a role to overhear* (MANDATORY): names a role in the deck that acts at night and is not of the pack (not itself); names a role; receives a copy of everything the first player clockwise who was DEALT it learned tonight (or, if nobody was, a ghost result per the table rule).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). Then name one role in the deck that acts at night and does not wake with the pack. If a player was dealt it (with two copies, the first clockwise from you), you get a copy of everything that player learned tonight, trades included. If nobody was dealt it, then under the table's rule the game secretly runs that role's looks from your seat on random targets and gives you those true results (it moves no card); you are not told which case happened.

### Biter (`biter`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a player's card, may bite them.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Mirage, Grey Herder); and Bite (`bite`; entry 41 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Look at a player's true card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Bite them?* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): bites the player at the looked-at seat: unless their card is on the Werewolf team, they join the Werewolf team at dawn (told privately).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf and wake last. You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). Look at one other player's card (glamour does not fool you), then decide whether to bite them; you can queue that decision on the card you will see. If their card is not on the Werewolf team, at dawn they are told they were bitten (and, under the table's rule, by your seat): from then on they win only with the Werewolf team, though they are not a Werewolf. A bitten creature loses its creature rules.

### Will-o'-Wisp (`wisp`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Makes a card look wrong.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Lead a look astray (`wisp`; entry 11 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Lead a look astray* (MANDATORY): chooses your own card or another player's card or a centre card; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows one random other role from the deck, drawn once; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. Choose any one card (a player's, your own, or a centre card): until dawn every look at it shows a random other role from the deck (the same one for everyone), wherever the card moves. Its holder is never told. The Werewolf team's looks and the Herder's count see the truth. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Den Keeper (`denkeeper`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Sees would-be wolves' cards.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Keep the den (`den`; entry 37 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Keep the den* (automatic): sees the card, as it is now, of every other player who believes they hold a card tagged "wolf" (what they were dealt, unless they have since learned otherwise about their own card); none if nobody does (journal label "Players who believe they are Werewolves").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. After the cards have moved, you look at the card of every other player who, at that moment, believes they hold a Werewolf card: what they were dealt, unless they have since learned otherwise about their own card (a look at it, or a swap into a card they saw). You see each card as it is now, so you can spot a Werewolf whose card was moved without their knowing. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Whelp (`whelp`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Becomes a Werewolf if nobody holds one.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team; if no player holds a Werewolf card at dawn, this card becomes a Werewolf for the rest of the game (its holder is told, with the census under the Den Census rule).
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. You do nothing else at night. If at dawn no player holds a Werewolf card, the card of the Whelp becomes a Werewolf for the rest of the game, and whoever holds it is told (and, under the Den Census rule, which roles were dealt to the centre). Otherwise you win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Mistweaver (`mistweaver`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Rigs centre looks for one.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Veil a player's eyes (`veil`; entry 13 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Veil a player's eyes* (MANDATORY): chooses another player's card; names any role in the deck; veils the chosen player: tonight every centre card they look at shows the role named.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. Choose another player and a role in the deck: tonight, every centre card that player looks at (a glance, a peek, a proclamation) shows that role. They are never told. It does not touch looks at players' cards, the Werewolf team's looks or the Herder's count. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Fogbank (`fogbank`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Fogs centre looks for one.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Fog a player's eyes (`fog`; entry 14 of the full roster's default night order).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Fog a player's eyes* (MANDATORY): chooses another player's card; veils the chosen player: tonight every centre card they look at shows a random wrong role, drawn at each look.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. Choose another player: tonight, every centre card that player looks at shows a random other role from the deck. They are never told. It does not touch looks at players' cards, the Werewolf team's looks or the Herder's count. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Poacher (`poacher`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Must swap, then looks.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Poach a card (`poach`; entry 24 of the full roster's default night order).
  - *Swap with a player* (MANDATORY): chooses another player's card; swaps their own card with it; then sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You start on the Werewolf team, but you are not a Werewolf. You must swap your card with another player's card, then you look at your new card. Your Poacher card, and its team, go to them: you are now on the team of the card you took. They are not told. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Counterfeiter (`counterfeiter`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Forges one sealed message.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a forged Signet or Notary seal, identical to a real one until the end (chat_forgeSeal).
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. You do nothing else at night. Once during the day you may post one sealed message carrying the seal of a role in the deck that can seal (Signet: free text; Notary: "at night, at least one of <A>'s and <B>'s cards was a <role>" with the players and role of your choosing). Seals carry no name, and until the game ends yours is identical, in every view, to a real one. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Hush (`hush`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Cuts one player off.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Moonsage, Pale Herald, Stray Herder, Horse Thief, Stray Outrider).
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it may cut another player off for the cut length, exactly as a dropped connection (day_cutLine).
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You are on the Werewolf team, but you are not a Werewolf. You do nothing else at night. Once during the day you may silently cut one other player off: for the table's set time (a minute by default) nothing they send goes through and nothing new reaches them, and everyone sees them go offline and come back exactly as if their connection had dropped. Only the results reveal it. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Moonsage (`moonsage`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Reads, passes as Sage.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Pale Herald, Stray Herder, Horse Thief, Stray Outrider); and Read a card (`read`; entry 17 of the full roster's default night order, with Sage, Hollow Sage). A shadow twin of the Sage.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Read a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** a Sage (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You act in the Sage's turn and do exactly what the Sage does: Look at one other player's card. You see it as it is at that moment (a glamour, if one is on it). But you are on the Werewolf team, and you are not a Werewolf. Any look at your card shows a Sage. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Dun Foal (`duncentaur`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Werewolf who looks at a centre card.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. Tags: wolf. Copies allowed: up to 12.
- **Night:** performs Look at the centre (`glance`; entry 21 of the full roster's default night order, with Foal, Gadfly). A shadow twin of the Foal.
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You act in the Foal's turn and do exactly what the Foal does: Look at one centre card. Your team wins by the table's win rule: a Werewolf eliminated (with Blood Price: more Werewolves than Centaurs eliminated). But you are on the Werewolf team and you ARE a Werewolf: your elimination counts as a Werewolf's, Blood Price included (you do not wake with the pack, and the pack does not know you). A look at your card shows the Dun Foal. You win when the Werewolf team wins.

### Pale Herald (`paleherald`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Proclaims, passes as Herald.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Stray Herder, Horse Thief, Stray Outrider); and Proclaim (`proclaim`; entry 22 of the full roster's default night order, with Herald). A shadow twin of the Herald.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Proclaim two centre cards* (MANDATORY): chooses 2 different cards (each a centre card); publishes to everyone "at least one of these two centre cards is a <role>", the role being what one of the two (chosen at random) shows right now; at dawn, without saying who proclaimed, indistinguishable from a Forger's.
- **A look at this card shows:** a Herald (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You act in the Herald's turn and do exactly what the Herald does: Choose two centre cards. At dawn everyone, you included, is shown "at least one of these two centre cards is a <role>", the role being what one of the two (chosen at random) showed at that moment. It does not say which of the two, nor who proclaimed it. A deck with a Herald always holds a Forger, whose forged proclamations look exactly the same; only the results tell them apart. The cards stay face down and may still be moved later. But you are on the Werewolf team, and you are not a Werewolf. Any look at your card shows a Herald. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Dusk Rustler (`duskrustler`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Werewolf who peeks, may trade.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. Tags: wolf. Copies allowed: up to 12.
- **Night:** performs Peek and trade (`rustle`; entry 25 of the full roster's default night order, with Rustler). A shadow twin of the Rustler.
  - *Peek at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Trade cards with them?* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You act in the Rustler's turn and do exactly what the Rustler does: Look at one other player's card. Then decide whether to swap your card with it. If you swap, you are now on that card's team. But you are on the Werewolf team and you ARE a Werewolf: your elimination counts as a Werewolf's, Blood Price included (you do not wake with the pack, and the pack does not know you). A look at your card shows the Dusk Rustler. You win when the Werewolf team wins.

### Hollow Sage (`hollowsage`)

- **Library:** primary (shown first when building a deck). **In one line:** A Werewolf: reads, passes as Sage.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. Tags: wolf. Copies allowed: up to 12.
- **Night:** performs Read a card (`read`; entry 17 of the full roster's default night order, with Sage, Moonsage). A shadow twin of the Sage.
  - *Read a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** a Sage (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You act in the Sage's turn and do exactly what the Sage does: Look at one other player's card. You see it as it is at that moment (a glamour, if one is on it). But you are on the Werewolf team and you ARE a Werewolf: your elimination counts as a Werewolf's, Blood Price included (you do not wake with the pack, and the pack does not know you). Any look at your card shows a Sage. You win when the Werewolf team wins.

### Stray Herder (`strayherder`)

- **Library:** primary (shown first when building a deck). **In one line:** Not a Werewolf. Counts, passes as Herder.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Horse Thief, Stray Outrider); and Count the strays (`count`; entry 36 of the full roster's default night order, with Herder, Grey Herder). A shadow twin of the Herder.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Count the strays* (automatic): learns how many cards tagged "wolf" lie in the centre right now (the truth: never distorted).
- **A look at this card shows:** a Herder (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You act in the Herder's turn and do exactly what the Herder does: Late in the night, you learn how many Werewolf cards are in the centre at that moment: a number, not which ones. Glamour does not fool the count. But you are on the Werewolf team, and you are not a Werewolf. Any look at your card shows a Herder. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Horse Thief (`horsethief`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Swaps, passes as Wrangler.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Stray Outrider); and Wrangle two cards (`wrangle`; entry 33 of the full roster's default night order, with Wrangler). A shadow twin of the Wrangler.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Swap two players' cards, blind* (MANDATORY): chooses 2 different cards (each another player's card); swaps the two cards.
- **A look at this card shows:** a Wrangler (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You act in the Wrangler's turn and do exactly what the Wrangler does: You must swap the cards of two other players. You look at neither card, and they are not told. Your own card does not move, so you stay on your own team (unless someone else moves your card). Each of them is now on the team of the card they were given. But you are on the Werewolf team, and you are not a Werewolf. Any look at your card shows a Wrangler. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Stray Outrider (`strayoutrider`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Counts, passes as Outrider.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs The allies learn the Werewolves (`allies`, a group action; entry 8 of the full roster's default night order, with Whisperer, Forger, Spooker, Will-o'-Wisp, Den Keeper, Whelp, Mistweaver, Fogbank, Counterfeiter, Hush, Moonsage, Pale Herald, Stray Herder, Horse Thief); and Count the flanks (`flank`; entry 42 of the full roster's default night order, with Outrider). A shadow twin of the Outrider.
  - *Learn the Werewolves* (automatic): learns which other seats were DEALT a card tagged "wolf" (journal label "The Werewolves (as dealt)").
  - *Count the Werewolf team beside you* (automatic): learns how many of their two neighbours are on the Werewolf team right now (0, 1 or 2, never which): the team each actually plays for (the card held now, a copy, a bite); never distorted (journal label "Neighbours on the Werewolf team").
- **A look at this card shows:** a Outrider (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are. You act in the Outrider's turn and do exactly what the Outrider does: You wake at the end of the night, after every move and the bite. You learn how many of your two neighbours (the players on your left and right) are on the Werewolf team at that moment: 0, 1 or 2, never which. It counts the team each neighbour actually plays for then: the card they hold now (a Werewolf, a wolf ally, a copy of one), or a bite. No disguise fools it. But you are on the Werewolf team, and you are not a Werewolf. Any look at your card shows an Outrider. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

### Mirage (`mirage`)

- **Library:** primary (shown first when building a deck). **In one line:** Disguises another card as any role.
- **Team:** Werewolf team. **Counts as a Werewolf:** yes. **Pack:** wakes knowing the other pack seats and gets the census. Tags: wolf, pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Grey Herder); and Cast a mirage (`mirage`; entry 15 of the full roster's default night order).
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Cast a mirage* (MANDATORY): chooses another player's card or a centre card; names any role in the deck; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows the role they name; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You are a Werewolf. You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where). Then choose one card that is not yours (another player's, or a centre card) and any role in the deck: until dawn, every look at that card shows the role you chose and its team, wherever the card moves. You cannot disguise your own card. The Werewolf team's own looks and the Herder's count see the truth.

### Grey Herder (`greyherder`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Not a Werewolf. Knows pack, counts wolves.
- **Team:** Werewolf team. **Counts as a Werewolf:** no. **Pack:** wakes knowing the other pack seats and gets the census. Tags: pack. Copies allowed: up to 12.
- **Night:** performs The pack wakes (`pack`, a group action; entry 7 of the full roster's default night order, with Werewolf, Stalking Horse, Glamour, Moon-Thief, Tracker, Eavesdropper, Biter, Mirage); and Count the strays (`count`; entry 36 of the full roster's default night order, with Herder, Stray Herder). A shadow twin of the Herder.
  - *Meet the pack* (automatic): learns which other seats were DEALT a card tagged "pack" (journal label "The pack"); then learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule.
  - *Count the strays* (automatic): learns how many cards tagged "wolf" lie in the centre right now (the truth: never distorted).
- **A look at this card shows:** a Herder (it passes for its original), except to Werewolf-team looks.
- **Day / vote / chat powers:** none.
- **Win:** with the Werewolf team.
- **Card text:** You act in the Herder's turn and do exactly what the Herder does: Late in the night, you learn how many Werewolf cards are in the centre at that moment: a number, not which ones. Glamour does not fool the count. You also wake with the pack: you learn which players were dealt cards of the pack and, under the Den Census rule, which roles lie in the centre (not where), and the pack learns your seat. You are on the Werewolf team, and you are not a Werewolf. Any look at your card shows a Herder. You win when the Werewolf team wins. Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)

## Centaur team

### Sage (`sage`)

- **Library:** primary (shown first when building a deck). **In one line:** Looks at another player's card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read a card (`read`; entry 17 of the full roster's default night order, with Moonsage, Hollow Sage).
  - *Read a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one other player's card. You see it as it is at that moment (a glamour, if one is on it).

### Apprentice Sage (`apprentice`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Reads a card if the Sage is away.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read in the Sage's place (`apprentice`; entry 18 of the full roster's default night order).
  - *Learn whether a Sage was dealt* (automatic): learns whether another player was DEALT a Sage or a card that passes for one (yes or no, never where).
  - *Read a player's card* (MANDATORY): only if no other player was dealt a Sage or a card that passes for one; chooses another player's card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You wake in the Sage's turn and learn whether another player was dealt a Sage (a card that passes for one counts: a Moonsage or a Hollow Sage), never where. If none was, you look at one other player's card exactly as the Sage would: you see it as it is at that moment (a disguise, if one is on it). If one was, you learn only that.

### Foal (`centaur`)

- **Library:** primary (shown first when building a deck). **In one line:** Looks at one centre card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Look at the centre (`glance`; entry 21 of the full roster's default night order, with Gadfly, Dun Foal).
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one centre card. Your team wins by the table's win rule: a Werewolf eliminated (with Blood Price: more Werewolves than Centaurs eliminated).

### Herald (`herald`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Announces a role in two centre cards.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Proclaim (`proclaim`; entry 22 of the full roster's default night order, with Pale Herald).
  - *Proclaim two centre cards* (MANDATORY): chooses 2 different cards (each a centre card); publishes to everyone "at least one of these two centre cards is a <role>", the role being what one of the two (chosen at random) shows right now; at dawn, without saying who proclaimed, indistinguishable from a Forger's.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Choose two centre cards. At dawn everyone, you included, is shown "at least one of these two centre cards is a <role>", the role being what one of the two (chosen at random) showed at that moment. It does not say which of the two, nor who proclaimed it. A deck with a Herald always holds a Forger, whose forged proclamations look exactly the same; only the results tell them apart. The cards stay face down and may still be moved later.

### Notary (`notary`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Reads two cards, may post a report.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Read two cards (`attest`; entry 20 of the full roster's default night order).
  - *Read two players' cards* (MANDATORY): chooses 2 different cards (each another player's card); sees the role of the chosen cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a sealed report the game composes from its night look, "at least one of <A>'s and <B>'s cards was a <role>", with no name on it (chat_sendReport).
- **Win:** with the Centaur team.
- **Card text:** Look at two other players' cards. Once during the day you may post a sealed report the game composes from what you saw: "at night, at least one of <A>'s and <B>'s cards was a <role>", naming one of the two roles you saw (your choice). It is sealed "the Notary" and carries no name: nobody learns who posted it until the game ends. A deck with a Notary always holds a seal forger (Counterfeiter or False Witness), whose forged reports look exactly the same.

### Turncoat (`turncoat`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Joins the first foe it looks at.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Look for a side (`turn`; entry 19 of the full roster's default night order).
  - *Look at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card; then if the card just seen showed a character not on the Centaur team, becomes a PASSIVE copy of the role shown (its team, Werewolf or not, win rule and vote powers; it wakes with that role's group actions still to come tonight but performs no action of its own and gets no chat or day power).
  - *Look at a second card?* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): only if it has not already become a copy tonight; chooses another player's card; sees the role of the chosen card; then if the card just seen showed a character not on the Centaur team, becomes a PASSIVE copy of the role shown (its team, Werewolf or not, win rule and vote powers; it wakes with that role's group actions still to come tonight but performs no action of its own and gets no chat or day power).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at another player's card. If it shows a character not on the Centaur team, you become a passive copy of it for the rest of the game and look no further: you are on its team, you count as a Werewolf if it does, you win by its rule, and your card's vote counts as its card's would. You perform none of its night actions and get none of its chat or day powers, but if a group it belongs to (the pack, the brood) wakes later tonight, you wake with it. If the first card is on the Centaur team, you may look at a second player's card, with the same rule. You copy what you are SHOWN (a disguise fools you). If you become nothing, you stay on the Centaur team. A look at your card shows the Turncoat, and if your card is moved its new holder holds the copy.

### Rustler (`rustler`)

- **Library:** primary (shown first when building a deck). **In one line:** Peeks at a card, may trade for it.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Peek and trade (`rustle`; entry 25 of the full roster's default night order, with Dusk Rustler).
  - *Peek at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Trade cards with them?* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one other player's card. Then decide whether to swap your card with it. If you swap, you are now on that card's team.

### Farrier (`farrier`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a centre card, may swap it in.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Shoe a horse (`shoe`; entry 31 of the full roster's default night order).
  - *Peek at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
  - *Give that card to…* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): chooses your own card or the card of the player clockwise of you; swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one centre card. Then you may swap it with your own card or with the card of the player clockwise of you.

### Cutpurse (`cutpurse`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Must swap with a player, then looks.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Cut a purse (`steal`; entry 26 of the full roster's default night order).
  - *Swap with a player* (MANDATORY): chooses another player's card; swaps their own card with it; then sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap your card with another player's card, then you look at your new card: you know what you became, they do not. You are now on the team of the card you took.

### Pickpocket (`pickpocket`)

- **Library:** primary (shown first when building a deck). **In one line:** Must swap blind with a player.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Pick a pocket (`lift`; entry 27 of the full roster's default night order).
  - *Swap blind with a player* (MANDATORY): chooses another player's card; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap your card with another player's card. You do not look at what you took. You are now on the team of that card, whatever it is.

### Stablemate (`stablemate`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps blind with a neighbour.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Jostle a neighbour (`jostle`; entry 28 of the full roster's default night order).
  - *Swap blind with a neighbour* (MANDATORY): chooses the card of the player counter-clockwise of you or the card of the player clockwise of you; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap your card with the card of one of your two neighbours (the player on your left or on your right). You do not look at what you took. You are now on the team of that card, whatever it is.

### Nomad (`nomad`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps blind with a centre card.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Wander off (`wander`; entry 30 of the full roster's default night order).
  - *Swap blind with a centre card* (MANDATORY): chooses a centre card; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap your card with a centre card of your choice. You do not look at what you took. You are now on the team of that card, whatever it is, and your Nomad card lies in the centre.

### Ostler (`ostler`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a centre card, must give it out.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Stable a horse (`stable`; entry 32 of the full roster's default night order).
  - *Peek at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
  - *Give that card to…* (MANDATORY): chooses your own card or another player's card; swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one centre card. Then you must swap it with any player's card: your own, or another player's. The card it replaces goes to the centre. If you take it yourself you know your new card and are on its team; if you give it to another player, they are not told.

### Drifter (`drifter`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps with a centre card, then looks.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Drift to the centre (`drift`; entry 29 of the full roster's default night order).
  - *Swap with a centre card* (MANDATORY): chooses a centre card; swaps their own card with it; then sees the role of their own (new) card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap your card with a centre card, then you look at your new card. You are now on its team.

### Herder (`herder`)

- **Library:** primary (shown first when building a deck). **In one line:** Counts the wolves in the centre.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Count the strays (`count`; entry 36 of the full roster's default night order, with Stray Herder, Grey Herder).
  - *Count the strays* (automatic): learns how many cards tagged "wolf" lie in the centre right now (the truth: never distorted).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Late in the night, you learn how many Werewolf cards are in the centre at that moment: a number, not which ones. Glamour does not fool the count.

### Outrider (`outrider`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Counts the wolf team beside them.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: seer, scout. Copies allowed: up to 12.
- **Night:** performs Count the flanks (`flank`; entry 42 of the full roster's default night order, with Stray Outrider).
  - *Count the Werewolf team beside you* (automatic): learns how many of their two neighbours are on the Werewolf team right now (0, 1 or 2, never which): the team each actually plays for (the card held now, a copy, a bite); never distorted (journal label "Neighbours on the Werewolf team").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You wake at the end of the night, after every move and the bite. You learn how many of your two neighbours (the players on your left and right) are on the Werewolf team at that moment: 0, 1 or 2, never which. It counts the team each neighbour actually plays for then: the card they hold now (a Werewolf, a wolf ally, a copy of one), or a bite. No disguise fools it.

### Latecomer (`latecomer`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps blind with a player, late.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Arrive late (`lateswap`; entry 39 of the full roster's default night order).
  - *Swap blind with a player* (MANDATORY): chooses another player's card; swaps their own card with it.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Late in the night, after almost every other move, you must swap your card with another player's card. You do not look at it. You are now on the team of that card.

### Stalwart (`stalwart`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Cannot be eliminated.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** whoever holds it cannot be eliminated, however many votes they get.
- **Win:** with the Centaur team.
- **Card text:** You have no night action. Whoever holds this card when the votes are counted cannot be eliminated, however many votes they get: if they have the most, the others tied with them still fall. The power is the card's: if it is moved to another player, they hold it instead.

### Bellwether (`bellwether`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Breaks a tie with their vote.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** if the vote ties for the most and the holder voted for one of the tied seats, only that seat is eliminated (before the Blood Price; a protection still applies).
- **Win:** with the Centaur team.
- **Card text:** You have no night action. If the vote ends in a tie for the most votes (enough to eliminate) and whoever holds this card voted for one of the tied players, only that player is eliminated (a protection still applies to them). This happens before the Blood Price is counted. The power is the card's: if it is moved to another player, they hold it instead, untold.

### Wrangler (`wrangler`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Swaps two other players' cards, blind.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Wrangle two cards (`wrangle`; entry 33 of the full roster's default night order, with Horse Thief).
  - *Swap two players' cards, blind* (MANDATORY): chooses 2 different cards (each another player's card); swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You must swap the cards of two other players. You look at neither card, and they are not told. Your own card does not move, so you stay on your own team (unless someone else moves your card). Each of them is now on the team of the card they were given.

### Matchmaker (`matchmaker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Sees a card, may swap it with another's.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Make a match (`matchmake`; entry 34 of the full roster's default night order).
  - *Look at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Swap it with another player's card?* (OPTIONAL (may be declined, unless the Mandatory-night-steps rule is on)): chooses another player's card; swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** Look at one other player's card. Then you may swap that card with the card of another player (not your own): you see only the card you looked at, never the one it is swapped with, and neither holder is told. Your own card does not move, so you stay on your own team (unless someone else moves your card).

### Sentry (`sentry`)

- **Library:** primary (shown first when building a deck). **In one line:** Learns if nearby cards were moved.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: scout. Copies allowed: up to 12.
- **Night:** performs Check the watch (`watch`; entry 40 of the full roster's default night order).
  - *Check the watch* (automatic): learns, for their own seat and each neighbour, whether that card has been moved so far tonight (not by whom, not to where, not what it is).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You wake near the end of the night. You learn whether your card, and the card of the player on each side of you, was moved during the night so far.

### Chiron (`chiron`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Their vote counts twice.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the holder's vote counts 2 times.
- **Win:** with the Centaur team.
- **Card text:** You do nothing at night. Whoever holds this card when the votes are counted has a vote that counts twice.

### Signet (`signet`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** May post one sealed message.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a free-text message sealed "the Signet", with no name on it (chat_sendSigned).
- **Win:** with the Centaur team.
- **Card text:** You do nothing at night. Once during the day you may post a message sealed "the Signet". The seal names the role, never you: nobody learns who posted it until the game ends. A deck with a Signet always holds a seal forger (Counterfeiter or False Witness), whose forged Signet messages look exactly the same.

### Gleaner (`gleaner`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Becomes a role from the centre.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Glean a role (`glean`; entry 1 of the full roster's default night order).
  - *Take a role from the centre* (MANDATORY): chooses a centre card; sees the role of the chosen card; then becomes a copy of that card for the rest of the game (the card as dealt, never a distortion): team, Werewolf or not, win rule, vote/chat/day powers, and its night action, performed right after that card's own entry in the night order; a copy of another copier's card has no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You wake before everyone else. For the rest of the game you are a copy of the card you take: its team, whether it counts as a Werewolf, its win rule, its vote and chat and day powers (your own uses of them), and its night action, which you then perform in that role's own turn (decide it live, or queue it in advance for each role you might become; undecided steps get a random move). You take the card's TRUE identity even if a distortion showed you something else, and you are told what you became. If the card is itself a copier, you become what it has become (or, if it has not, a copier with nothing left to do, on the Centaur team). The pack does not learn about you; if you become a pack card, you do see the pack, and if you become a wolf ally, you learn the Werewolves as it does. A look at your card always shows your own face (Gleaner or Echo), and if your card is moved its new holder holds the copy. If you never become anything, you are on the Centaur team. You look at one centre card and become a copy of it.

### Echo (`echo`)

- **Library:** primary (shown first when building a deck). **In one line:** Becomes another player's role.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Echo a role (`echo`; entry 2 of the full roster's default night order).
  - *Take a role from a player* (MANDATORY): chooses another player's card; sees the role of the chosen card; then becomes a copy of that card for the rest of the game (the card as dealt, never a distortion): team, Werewolf or not, win rule, vote/chat/day powers, and its night action, performed right after that card's own entry in the night order; a copy of another copier's card has no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You wake before everyone else. For the rest of the game you are a copy of the card you take: its team, whether it counts as a Werewolf, its win rule, its vote and chat and day powers (your own uses of them), and its night action, which you then perform in that role's own turn (decide it live, or queue it in advance for each role you might become; undecided steps get a random move). You take the card's TRUE identity even if a distortion showed you something else, and you are told what you became. If the card is itself a copier, you become what it has become (or, if it has not, a copier with nothing left to do, on the Centaur team). The pack does not learn about you; if you become a pack card, you do see the pack, and if you become a wolf ally, you learn the Werewolves as it does. A look at your card always shows your own face (Gleaner or Echo), and if your card is moved its new holder holds the copy. If you never become anything, you are on the Centaur team. You look at another player's card and become a copy of it.

### Drover (`drover`)

- **Library:** primary (shown first when building a deck). **In one line:** Centaur who shuffles three cards, unseen.
- **Team:** Centaur team. **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Stampede (`stampede`; entry 35 of the full roster's default night order, with Spooker). A shadow twin of the Spooker.
  - *Stampede three cards* (MANDATORY): chooses 3 different cards (each another player's card or a centre card); moves the chosen cards one place along (first to second's place, second to third's, third to first's), seeing none of them.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Centaur team.
- **Card text:** You act in the Spooker's turn and do exactly what the Spooker does: choose three cards other than your own, from players or the centre. The first goes to the second's place, the second to the third's, the third to the first's. You look at none of them. But you are on the Centaur team. A look at your card shows the Drover.

## Pyre

### Phoenix (`phoenix`)

- **Library:** primary (shown first when building a deck). **In one line:** If eliminated, the Pyre wins.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: phoenix. Copies allowed: up to 12.
- **Night:** performs Know your kin (`kin`; entry 4 of the full roster's default night order).
  - *Know your kin* (automatic): learns which other seats were DEALT a card tagged "kindler" (journal label "Your Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are the Pyre's sacrifice. The whole Pyre team (you and every Kindler) wins if the player HOLDING a Phoenix card is eliminated. You do not know who the Kindlers are (unless the table's "Phoenix knows its kin" rule is on: then you wake with the brood and learn their seats). If the card moves, its new holder is the Phoenix, untold.

### Kindler (`kindler`)

- **Library:** primary (shown first when building a deck). **In one line:** Knows the Phoenix. Wins if it burns.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Lure, False Witness, Ember-Carrier, Heavy Hand, Heir).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler of the Pyre. In the early turn "The brood gathers" (shared by every Kindler kind, and by the Phoenix only under the "Phoenix knows its kin" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns.

### Lure (`lure`)

- **Library:** primary (shown first when building a deck). **In one line:** Kindler who disguises one card.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, False Witness, Ember-Carrier, Heavy Hand, Heir); and Dress a card for the pyre (`lure`; entry 5 of the full roster's default night order).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
  - *Follow the ember* (automatic): learns which seats the swaps made so far tonight at the "carry" step exchanged: seat numbers only, never the cards (journal label "Seats the ember swapped").
  - *Dress a card for the pyre* (MANDATORY): chooses your own card or another player's card or a centre card; names any role in the deck; distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows the role they name; it travels with the card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler of the Pyre. In the early turn "The brood gathers" (shared by every Kindler kind, and by the Phoenix only under the "Phoenix knows its kin" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns. Then choose any one card and any role in the deck: until dawn every look at that card (except the Werewolf team's) shows that role, wherever it moves. Dress the Phoenix as a Werewolf and let honest seers condemn it. Under the table rule "The Lure follows the ember" you dress after the Ember-Carrier has carried, and you are first shown which two seats it swapped, so you can dress the Phoenix where it lies now.

### False Witness (`falsewitness`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler who may forge a sealed message.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, Ember-Carrier, Heavy Hand, Heir).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** once, the player DEALT it posts a forged Signet or Notary seal, identical to a real one until the end (chat_forgeSeal).
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler of the Pyre. In the early turn "The brood gathers" (shared by every Kindler kind, and by the Phoenix only under the "Phoenix knows its kin" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns. Once during the day you may post one forged sealed message (a Signet message, or a Notary's report "at night, at least one of <A>'s and <B>'s cards was a <role>" of your choosing), identical to a real one until the game ends. The sealing role must be in the deck.

### Ember-Carrier (`embercarrier`)

- **Library:** primary (shown first when building a deck). **In one line:** Kindler who swaps two players' cards.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Heavy Hand, Heir); and Carry the ember (`carry`; entry 6 of the full roster's default night order).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
  - *Carry the ember* (MANDATORY): chooses 2 different cards (each another player's card); swaps the two cards.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler of the Pyre. In the early turn "The brood gathers" (shared by every Kindler kind, and by the Phoenix only under the "Phoenix knows its kin" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns. Then, still in the brood's turn, you must swap the cards of two other players, seeing neither. Knowing where the Phoenix was dealt, you can carry it to a player who does not know they now want to burn (and the brood's knowledge goes stale). Nobody is told.

### Heavy Hand (`heavyhand`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler whose vote counts twice.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Ember-Carrier, Heir).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** the holder's vote counts 2 times.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team).
- **Card text:** You are a Kindler of the Pyre. In the early turn "The brood gathers" (shared by every Kindler kind, and by the Phoenix only under the "Phoenix knows its kin" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns. Whoever holds this card when the votes are counted has a vote that counts twice, whoever it goes to (so a misplaced vote costs the Pyre too).

### Heir (`heir`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Kindler who becomes the Phoenix if none.
- **Team:** Pyre. **Counts as a Werewolf:** no. Tags: kindler. Copies allowed: up to 12.
- **Night:** performs The brood gathers (`brood`, a group action; entry 3 of the full roster's default night order, with Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand).
  - *The brood gathers* (automatic): learns which other seats were DEALT a card tagged "phoenix" (journal label "The Phoenix (as dealt)"); then learns which other seats were DEALT a card tagged "kindler" (journal label "Fellow Kindlers").
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team); if the deck's Phoenix is not held by any player at dawn, this card becomes a Phoenix (its holder is told).
- **Card text:** You are a Kindler of the Pyre. In the early turn "The brood gathers" (shared by every Kindler kind, and by the Phoenix only under the "Phoenix knows its kin" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns. If at dawn no player holds a Phoenix card (it lies in the centre or was moved there), the card of the Heir becomes a Phoenix for the rest of the game and whoever holds it is told: the Pyre always has something to burn.

## Loner (wins alone)

### Cuckoo (`cuckoo`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Eggs a player. Wins if they fall.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Lay the egg (`egg`; entry 16 of the full roster's default night order).
  - *Look at a player's card* (MANDATORY): chooses another player's card; sees the role of the chosen card.
  - *Lay your egg on a player* (MANDATORY): chooses another player's card; lays the egg on the chosen player (bound to THIS card; shown to everyone at dawn, not who laid it).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins if the seat marked by THIS card is eliminated and the holder is not, alongside whatever team wins (lost if bitten).
- **Card text:** You are a loner: you win by your own rule, alongside whatever team wins, and lose otherwise. Look at one other player's card, then lay your egg on any other player. At dawn everyone sees which seat holds the egg, but not who laid it. The egg stays with this CARD: whoever holds it when the votes are counted wins if the egged player is eliminated and they are not. If nobody holds the Cuckoo at night, the game lays the egg on a random seat and it benefits nobody.

### Oxpecker (`oxpecker`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Bonds to a player. Wins with them.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Bond to a player (`bond`; entry 38 of the full roster's default night order).
  - *Bond to a player* (MANDATORY): chooses another player's card; sees the role of the chosen card; then binds this card to the chosen player's seat (your bond, private).
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins exactly when the seat bonded to THIS card wins (after everything else is decided), alongside whatever team wins (lost if bitten).
- **Card text:** You are a loner. Late in the night, look at one other player's card and bond to that seat. The bond stays with this CARD: whoever holds it wins exactly when the player in the bonded seat wins, whatever side that turns out to be, and loses otherwise.

### Old Nag (`oldnag`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Wins if voted out.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** no night action.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins if the holder is eliminated (the elimination counts for neither main team and is not a burning), alongside whatever team wins (lost if bitten).
- **Card text:** You are a loner: you win by your own rule, alongside whatever team wins, and lose otherwise. You do nothing at night. Whoever holds this card when the votes are counted wins if they are eliminated. Your elimination counts for neither main team (it is not a Werewolf, and not a Centaur-team card), and it is not a burning. The win is the card's: if it is moved to another player, they hold it instead, untold.

### Gadfly (`gadfly`)

- **Library:** extended (the archive: fully playable, shown on request). **In one line:** Wins if voted for, but survives.
- **Team:** Loner (wins alone). **Counts as a Werewolf:** no. Tags: none. Copies allowed: up to 12.
- **Night:** performs Look at the centre (`glance`; entry 21 of the full roster's default night order, with Foal, Dun Foal).
  - *Look at a centre card* (MANDATORY): chooses a centre card; sees the role of the chosen card.
- **A look at this card shows:** this card, unless distorted.
- **Day / vote / chat powers:** none.
- **Win:** a loner: its holder wins if at least two players vote for the holder and the holder is not eliminated, alongside whatever team wins (lost if bitten).
- **Card text:** You are a loner: you win by your own rule, alongside whatever team wins, and lose otherwise. At night you look at one centre card, in the Foal's turn. Whoever holds this card when the votes are counted wins if at least two players voted for them and they are not eliminated. The win is the card's: if it is moved to another player, they hold it instead, untold.
