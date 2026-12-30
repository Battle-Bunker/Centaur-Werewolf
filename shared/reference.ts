/**
 * The rules reference (docs/rules-reference.md): a complete, self-contained statement of the game as built, for a
 * strategist who has never seen the code. The fixed sections are written here; every card's entry is generated from
 * the role data in shared/roles.ts, so it cannot drift from the engine. `sim/make-rules-reference.ts` writes the file
 * and a test fails if the committed file is out of date.
 */
import { isWolfAlly, pickCount, PRIMARY_ROLES, ROLE, ROLES, TEAM_NAME, type Effect, type RoleDef, type StepDef } from "./roles";
import { onuOf } from "./onu";
import { DEFAULT_RULES, describeRules, RULE_DEFS } from "./settings";
import { TIMERS } from "./commands";
import { NIGHT_ACTION, NIGHT_ACTIONS, NIGHT_PHASES, actionTraits, isCopy, isMutating } from "./nightActions";
import { defaultOrder, ORDER_RULES, performersOf } from "./nightOrder";

const POOL: Record<string, string> = { self: "your own card", others: "another player's card", center: "a centre card", cw: "the card of the player clockwise of you", ccw: "the card of the player counter-clockwise of you" };
const pools = (s: StepDef) => s.pick!.pools.map(p => POOL[p]).join(" or ");
const targets = (s: StepDef) => {
  const n = s.pick!.count, wide = s.pick!.wideCenter;
  const base = n === 1 ? pools(s) : `${n} different cards (each ${pools(s)})`;
  return wide ? `${base} (${wide[1]} centre cards when the centre holds ${wide[0]} or more)` : base;
};

function effectWords(e: Effect, s: StepDef): string {
  switch (e.kind) {
    case "look": return e.targets === "picks" ? `sees ${e.reveal === "role" ? "the role" : "only the team"} of the chosen card${s.pick && s.pick.count > 1 ? "s" : ""}` : `sees ${e.reveal === "role" ? "the role" : "the team"} of ${e.targets.map(t => (t === "self" ? "their own (new) card" : "a referenced card")).join(", ")}`;
    case "swap": return e.a === "self" ? "swaps their own card with it" : "swaps the two cards";
    case "rotate": return "moves the chosen cards one place along (first to second's place, second to third's, third to first's), seeing none of them";
    case "learnSeats": return `learns which other seats were DEALT a card tagged "${e.tag}"${e.limit ? ` (only ${e.limit}, chosen at random)` : ""}${e.named ? ", and which card each was dealt" : ""} (journal label "${e.label}")`;
    case "lookBelievers": return `sees the card, as it is now, of every other player who believes they hold a card tagged "${e.tag}" (what they were dealt, unless they have since learned otherwise about their own card); none if nobody does (journal label "${e.label}")`;
    case "followSwaps": return `learns which seats the swaps made so far tonight at the "${e.step}" step exchanged: seat numbers only, never the cards (journal label "${e.label}")`;
    case "swapIn": return `swaps the chosen card with a ${ROLE[e.role]?.name ?? e.role} card lying in the centre right now (one at random if there are several; nothing happens if there is none)${e.role === "werewolf" ? "; the deal always leaves one there" : ""}`;
    case "lookDealt": return `sees the card, as it is now, of every other player who was DEALT one of ${e.roles.map(r => ROLE[r]?.name ?? r).join(", ")} or a card that passes for one; none if nobody was`;
    case "learnActive": return `learns which other seats looked at or moved a card so far tonight: seat numbers only (journal label "${e.label}")`;
    case "countLookers": return `learns how many other players have looked so far tonight at the card in front of them, whichever card that was then (the lone wolf's scent counts, the Assayer's comparison does not): a number, never who (journal label "${e.label}")`;
    case "reveal": return "if the card just seen showed a Centaur-team role, everyone is shown that role at that seat at dawn (as the actor saw it: a disguise or a twin fools it too), not who revealed it";
    case "learnMoved": return e.count ? "learns how many cards, among their own and their two neighbours', have been moved so far tonight (never which)" : "learns, for their own seat and each neighbour, whether that card has been moved so far tonight (not by whom, not to where, not what it is)";
    case "announce": return "publishes to everyone \"at least one of these two centre cards is a <role>\", the role being what one of the two (chosen at random) shows right now; at dawn, without saying who proclaimed, indistinguishable from a Forger's";
    case "count": return `learns how many cards tagged "${e.tag}" lie in the centre right now (the truth: never distorted)`;
    case "countNeighbours": return `learns how many of their two neighbours are on the ${TEAM_NAME[e.team]} right now (0, 1 or 2, never which): the team each actually plays for (the card held now, a copy, a bite); never distorted (journal label "${e.label}")`;
    case "learnDealt": return `learns whether another player was DEALT a ${ROLE[e.role]?.name ?? e.role} or a card that passes for one (yes or no, never where)`;
    case "compare": return "learns whether the two cards are on the same team, by the role each shows to them (disguises fool it): yes or no, never which team";
    case "census": return "learns the roles DEALT to the centre (not where, not what is there now), per the Den Census rule";
    case "distort": return e.target === "card"
      ? `distorts the chosen card: until dawn every look at it (except Werewolf-team looks) shows ${e.value === "chosen" ? "the role they name" : e.value === "werewolf" ? "a Werewolf" : "one random other role from the deck, drawn once"}; it travels with the card`
      : `veils the chosen player: tonight every centre card they look at shows ${e.value === "chosen" ? "the role named" : "a random wrong role, drawn at each look"}`;
    case "witness": return `sees what the ${ROLE[e.by]?.name ?? e.by} proclaimed so far tonight (or that nothing was)`;
    case "forge": return `adds a forged proclamation "at least one of the two chosen centre cards is a <named role>", published at dawn exactly as the ${ROLE[e.as]?.name ?? e.as}'s, in random order with the real ones`;
    case "overhear": return "names a role; receives a copy of everything the first player clockwise who was DEALT it learned tonight (or, if nobody was, a ghost result per the table rule)";
    case "bite": return "bites the player at the looked-at seat: unless their card is on the Werewolf team, they join the Werewolf team at dawn (told privately)";
    case "adopt": return "becomes a copy of that card for the rest of the game (the card as dealt, never a distortion): team, Werewolf or not, win rule, vote/chat/day powers, and its night action, performed right after that card's own entry in the night order; a copy of another copier's card has no night action";
    case "convert": return "if the card just seen showed a character not on the Centaur team, becomes a PASSIVE copy of the role shown (its team, Werewolf or not, win rule and vote powers; it wakes with that role's group actions still to come tonight but performs no action of its own and gets no chat or day power)";
    case "mark": return e.public ? `lays ${e.label.toLowerCase()} on the chosen player (bound to THIS card; shown to everyone at dawn, not who laid it)` : `binds this card to the chosen player's seat (${e.label.toLowerCase()}, private)`;
  }
}

function stepWords(s: StepDef): string {
  const parts: string[] = [];
  if (s.onlyIfAlone) parts.push(`only if no other player was dealt a "${s.onlyIfAlone}" card`);
  if (s.unlessCopied) parts.push("only if it has not already become a copy tonight");
  if (s.ifNotDealt) parts.push(`only if no other player was dealt a ${ROLE[s.ifNotDealt]?.name ?? s.ifNotDealt} or a card that passes for one`);
  if (s.insteadOf) parts.push("only if the step before was declined");
  if (s.onlyAfter) parts.push("only if the step before was done");
  if (s.pick) parts.push(`chooses ${targets(s)}`);
  if (s.names) parts.push(s.names === "deck" ? "names any role in the deck" : "names a role in the deck that acts at night and is not of the pack (not itself)");
  parts.push(s.effects.map(e => effectWords(e, s)).join("; then "));
  const kind = s.optional ? "OPTIONAL (may be declined)" : s.pick || s.names ? "MANDATORY" : "automatic";
  return `*${s.title}* (${kind}): ${parts.join("; ")}.`;
}

const WIN: Record<string, string> = {
  markEliminated: "wins if the seat marked by THIS card is eliminated and the holder is not",
  markWins: "wins exactly when the seat bonded to THIS card wins (after everything else is decided)",
  eliminated: "wins if the holder is eliminated (the elimination counts for neither main team and is not a burning)",
  drawsVotes: "wins if at least two players vote for the holder and the holder is not eliminated",
};

function card(r: RoleDef, turnPos: Map<string, number>): string {
  const lines: string[] = [];
  const wolf = r.tags.includes("wolf"), pack = r.tags.includes("pack");
  lines.push(`### ${r.name} (\`${r.id}\`)`);
  lines.push("");
  lines.push(`- **Library:** ${r.library === "primary" ? "primary (shown first when building a deck)" : "extended (the archive: fully playable, shown on request)"}. **In one line:** ${r.card.replace(/\.$/, "")}.`);
  lines.push(`- **Team:** ${TEAM_NAME[r.team]}. **Counts as a Werewolf:** ${wolf ? "yes" : "no"}.${pack ? r.night?.includes("pack") ? " **Pack:** wakes knowing the other pack seats and gets the census." : " **Pack:** the pack learns its seat, but it does not wake with them." : ""} Tags: ${r.tags.length ? r.tags.join(", ") : "none"}. Copies allowed: up to ${r.max}.`);
  const where = (a: string) => `${NIGHT_ACTION[a].name} (\`${a}\`${NIGHT_ACTION[a].group ? ", a group action" : ""}; entry ${turnPos.get(a)} of the full roster's default night order${performersOf(a).length > 1 ? `, with ${performersOf(a).filter(x => x !== r.id).map(x => ROLE[x].name).join(", ")}` : ""})`;
  lines.push(`- **Night:** ${r.night?.length ? `performs ${r.night.map(where).join("; and ")}${r.twinOf ? `. A shadow twin of the ${ROLE[r.twinOf].name}` : ""}.` : "no night action."}`);
  for (const s of r.steps ?? []) lines.push(`  - ${stepWords(s)}`);
  lines.push(`- **A look at this card shows:** ${r.looksAs ? `a ${ROLE[r.looksAs].name} (it passes for its original), except to Werewolf-team looks` : "this card"}${r.looksAs ? "" : ", unless distorted"}.`);
  const powers: string[] = [];
  if (r.vote?.weight) powers.push(`the holder's vote counts ${r.vote.weight} times`);
  if (r.vote?.spared) powers.push("its holder's elimination never counts against the Centaurs under the Blood Price");
  if (r.vote?.protectsTarget) powers.push("the holder's vote target cannot be eliminated; if that leaves nobody with the most votes to fall, the next most voted (at least 2) fall instead");
  if (r.vote?.immune) powers.push("whoever holds it cannot be eliminated, however many votes they get; if nobody else has the most votes, the next most voted (at least 2) fall instead");
  if (r.vote?.takesTargetDown) powers.push("if the holder is eliminated, their vote target is too (and if that target is a Werewolf, the holder's own fall does not count towards the Blood Price)");
  if (r.vote?.turnsWolf) powers.push("if a player holding a Werewolf card votes for the holder, this card becomes a Werewolf before anything is counted");
  if (r.vote?.breaksTie) powers.push("if the vote ties for the most and the holder voted for one of the tied seats, only that seat is eliminated (before the Blood Price; a protection still applies)");
  if (r.chat === "signed") powers.push("once, the player DEALT it posts a free-text message sealed \"the Signet\", with no name on it (chat_sendSigned)");
  if (r.chat === "report") powers.push("once, the player DEALT it posts a sealed report the game composes from its night look, \"at least one of <A>'s and <B>'s cards was a <role>\", with no name on it (chat_sendReport)");
  if (r.chat === "forge") powers.push("once, the player DEALT it posts a forged Signet or Notary seal, identical to a real one until the end (chat_forgeSeal)");
  if (r.dayPower === "swap") powers.push("the player DEALT it may queue a swap of two other players' cards during discussion or the vote; it happens as the vote ends, before counting (day_queueSwap)");
  if (r.dayPower === "cut") powers.push("once, the player DEALT it may cut another player off for the cut length, exactly as a dropped connection (day_cutLine)");
  if (r.dayPower === "compare") powers.push("once, during discussion, the player DEALT it may learn whether two other players' cards are on the same team at that moment; nobody is told (day_compare). A card that passes for another counts as what it looks like");
  lines.push(`- **Day / vote / chat powers:** ${powers.length ? powers.join("; ") : "none"}.`);
  const win: string[] = [];
  if (r.win) win.push(`a loner: its holder ${WIN[r.win]}, alongside whatever team wins (lost if bitten)`);
  else if (r.team === "pyre") win.push("with the Pyre: every Pyre card's holder wins when a player holding a Phoenix card is eliminated (see section 5; the Kindler hunt, 4b, applies when nobody is on the Werewolf team)");
  else win.push(`with the ${TEAM_NAME[r.team]}`);
  if (r.decoy) win.push(`if its holder is eliminated, the ${TEAM_NAME[r.team]} wins the main result outright (unless a burning denies it)`);
  if (r.heir === "phoenix") win.push("if the deck's Phoenix is not held by any player at dawn, this card becomes a Phoenix (its holder is told)");
  if (r.heir === "werewolf") win.push("if no player holds a Werewolf card at dawn, this card becomes a Werewolf for the rest of the game (its holder is told, with the census under the Den Census rule)");
  if (r.vote?.weightAgainst) win.push(`its holder's vote counts ${r.vote.weightAgainst.weight} when cast for a holder of a "${r.vote.weightAgainst.tag}" card`);
  lines.push(`- **Win:** ${win.join("; ")}.`);
  const onu = onuOf(r.id);
  if (onu) lines.push(`- **One Night Ultimate Werewolf name:** ${onu.name}${onu.differs ? `. ${onu.differs}` : "."}`);
  lines.push(`- **Card text:** ${r.rules}`);
  return lines.join("\n");
}

export function rulesReference(): string {
  const order = defaultOrder(ROLES.map(r => r.id));
  const turnPos = new Map(order.map((r, i) => [r, i + 1]));
  const byTeam = (t: string) => ROLES.filter(r => r.team === t);
  const ruleRows = describeRules(DEFAULT_RULES).map(r => {
    const def = RULE_DEFS.find(d => d.id === r.rule)!;
    const values = def.kind === "boolean" ? "on / off" : def.kind === "choice" ? def.options.map(o => o.value).join(" / ") : `${def.min} to ${def.max}`;
    return `| \`${r.rule}\` | ${r.title} | ${JSON.stringify(r.value)} | ${values} | ${r.means} |`;
  });
  return `# Centaur Werewolf: rules reference

This file is generated (\`npx tsx sim/make-rules-reference.ts\`) from the engine's own data; a test fails if it is stale.
It states the game exactly as built. Design history: docs/design/synthesis.md and docs/design/owner-directions.md.

## 1. Setup

- 3 to 12 players. The deck holds one card per player plus 3 to 6 centre cards (a room setting, default 3). Any card may
  appear up to 12 times. Each player is dealt one card face down; the rest lie face down in the centre.
- **Required cards** (the room setting \`mustDeal\`, set by \`setup.setMustDeal { team, roles }\`, shown to everyone): for
  each team the host may name roles of which at least one card must be dealt to a player. The deck is reshuffled until
  every such set is met, so every deal that qualifies is equally likely. A team with no set (the default) requires
  nothing: all its cards may lie in the centre. A named role that is not in the deck is ignored.
- Seating is a random circle (seat 0 to n-1, clockwise). Every game records its shuffle seed (shown after the game).
- A **play-test table** (chosen at creation, shown to everyone) lets the host fix the seed, the seating or the exact
  deal, and see the deal. Ordinary tables cannot.

## 2. Phases and timers

| Phase | What happens | Ends |
| --- | --- | --- |
| Night: planning | Everyone reads their card and writes the rules for their night action(s): one rule per step, conditional where a step may depend on a card seen at an earlier step. A copier makes its copy now (see section 8). Nobody sees who is ready. Nothing is decided live. | The planning timer (${TIMERS.dusk.min}-${TIMERS.dusk.max} s, default 60), or every seated human ready |
| Night: resolution | The whole night resolves at once, in the table's night order (section 8), from everyone's rules, **whether or not anyone holds a card that performs an action**. Each player acts by the card they were DEALT (a copier: also by the card it copied). A step left without a rule gets a uniformly random legal decision (declining an optional step is one of the equally likely choices). There are no turns and no per-role timers: the night's length does not depend on the number of roles. Afterwards each player sees a personal timeline: the public sequence of the night's entries with their own events placed in it. | Immediately |
| Dawn | Proclamations are published (in random order under the dawn rule); a public mark nobody made (an unheld Cuckoo's egg) is laid on a random seat; if the deck's Phoenix is held by no player, every held Heir card becomes a Phoenix; bitten players and Heirs so turned are told privately. | Immediately |
| Discussion | Chat. Players mark themselves ready. A Hush may cut; a Day Mare may compare two players; a Moon-Thief may queue its swap (only under the day-swap rule, off by default). No voting. | Its timer (${TIMERS.day.min}-${TIMERS.day.max} s, default 300), the host, or every seated human ready |
| Vote | Each seated player votes for one other player and may change it. Votes are secret until the end; only "has voted" is public. Chat closed unless the rule opens it. | Its timer (${TIMERS.vote.min}-${TIMERS.vote.max} s, default 20) or every seated human has voted |
| Count | Missing votes are cast uniformly at random (marked "did not vote in time"). The Moon-Thief's swap happens (day-swap rule only). Then the resolution order below. | |

## 3. Table rule settings

| Rule | Title | Default | Values | Meaning (at the default) |
| --- | --- | --- | --- | --- |
${ruleRows.join("\n")}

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
- **Night noise** (rule \`nightNoise\`, 0 to 100, default 0): about that percentage of night looks at a card show a
  random card from the deck instead. When noise triggers, one card is drawn uniformly from every card of the deck in
  play (dealt and centre; a role with several copies weighs more) and the viewer is told that card's role, or for a
  team-only look its team. Nothing is excluded: the draw may be the true card, or what the look would have shown anyway,
  so the share of wrong looks is slightly under the setting. Each card of each look is a separate draw from the game's
  random source (a seeded scenario replays exactly; at 0 nothing is drawn). It strikes every viewer, the Werewolf team
  included, and the viewer is never told. **Card views only, except a copied card**: a copier's look at the card it
  copies (Gleaner, Echo: any \`adopt\` step) is never noisy and draws nothing, because the copier then plays that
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
   - **Wolf allies** are on the Werewolf team but are NOT Werewolves: ${ROLES.filter(isWolfAlly).map(r => r.name).join(", ")}.
     Under the Blood Price an ally's elimination counts for neither side (not in W, not in C). The shadow twins that
     ARE Werewolves count in W like any Werewolf: ${ROLES.filter(r => r.twinOf && r.team === "werewolf" && r.tags.includes("wolf")).map(r => r.name).join(", ")}.
   - With "Blood Price counts the condemned", C leaves out a Centaur-team player whom only Werewolf-team players voted for.
   - The result screen's "Eliminated" section lists each eliminated seat with how it counted (\`outcome.counted\`).
5. **The burning.** If a player holding a Phoenix card is eliminated (a Phoenix: the card, a copy of it, or an Heir's
   card turned at dawn), every player holding a Pyre card wins, alive or dead. If no player holds a Phoenix at the
   count, by default a Pyre card's holder being eliminated counts as the burning (rule "When no Phoenix is held"; never in a Kindler hunt). With
   "A burning denies the wolves" (default on), a burning removes any Werewolf-team win (the Stalking Horse's too), and
   the Centaurs keep their win only if it came from (c).
6. **Loners.** The Cuckoo holder wins if its card's egged seat is eliminated and they are not; then the Oxpecker holder
   wins if its card's bonded seat is a winner.

**Count as Werewolves:** ${ROLES.filter(r => r.tags.includes("wolf")).map(r => r.name).join(", ")}.
**Werewolf team but not Werewolves:** ${byTeam("werewolf").filter(r => !r.tags.includes("wolf")).map(r => r.name).join(", ")}.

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
1. Create the room with \`room.create { playtest: true }\` (everyone sees the play-test badge).
2. As host (host grant only), fix the deal and every random draw: \`setup.fixDeal { seats: [player ids, seat 0 first],
   cards: [seat 0, …, then centre card 1, …], nightSeed: n }\`. The night seed drives every random draw of the night and
   the count (random information, random distortions, night noise, forced moves, the unheld egg, random votes), each moment from its
   own seeded stream, so identical decisions give identical results. If only \`seed\` is given, the night seed is
   derived from it, so \`seed\` alone already fixes the whole scenario.
3. Queue every seat's night decisions up front with each seat's own key (\`night.planStep\`, with \`as\` for copiers),
   during planning. The planning time may be as short as 1 second at a play-test table (\`setup.setTimer\`).
4. After the count, \`result.scenario.fingerprint\` (MCP) or \`game.final.fingerprint\` (app) is a canonical hash of the
   deal, the night seed, the rules, the night order (when it is not the default), every night event (with what random draws produced) and the order the dawn
   proclamations were published in; runs with equal fingerprints differed only in the day.

## 8. Night actions and the night order

What happens at night is a set of **night actions**, entities of their own (\`shared/nightActions.ts\`). A card
references the actions it performs. Granularity: an action is everything a card does at one point of the night,
however many steps that takes; it is never split. A card has a second action only where part of its night is a
different thing in time: a **group action** it takes part in, plus its own.

- **Group action**: one entry performed together by every card that references it, whatever its role: "The pack
  wakes" (every pack card), "The allies learn the Werewolves" (every wolf ally outside the pack, except the Poacher,
  who trades its card away) and "The brood gathers" (every Kindler kind). It is one thing, not a stack.
- **Stack**: when the deck holds several copies of a role (two Sages), their
  copies are one entry by default, moving as a unit. The host may **unpack** it into one entry per copy
  (\`"<action>#1"\`, \`"<action>#2"\`, …) and re-stack it. Which card is which copy is fixed at the deal by a random
  draw of its own and is never shown as a number.
- **Read-only or mutating**, derived from the action's effects: a mutating action swaps, rotates, distorts, bites,
  marks, copies or proclaims; anything else only reveals information. The copies of a read-only stack have no order
  at all (each draws its random results from its own stream, so nothing depends on, or shows, an order). The copies of
  a mutating stack act one after another in the order fixed at the deal.

**The default order is derived**, not numbered: each action declares a phase and constraints, and the default is a
stable topological sort of the deck's actions over all of them. Ties go to the earlier phase, then to the action
declared first. The phases, in order:

${NIGHT_PHASES.map((p, i) => `${i + 1}. **${p.name}** (\`${p.id}\`): ${p.why}`).join("\n")}

The constraints (an order that breaks one marked *warning* still plays, with that consequence; one marked *refused*
cannot be run and is not accepted):

${ORDER_RULES.map(r => `- ${r.says} (${r.level === "block" ? "refused" : "warning"})`).join("\n")}
${NIGHT_ACTIONS.filter(a => !a.mirrors).flatMap(a => [...(a.after ?? []).filter(l => !NIGHT_ACTION[l.action].mirrors).map(l => `- "${a.name}" comes after "${NIGHT_ACTION[l.action].name}". ${l.why} (${l.level === "block" ? "refused" : "warning"})`), ...(a.before ?? []).filter(l => !NIGHT_ACTION[l.action].mirrors).map(l => `- "${a.name}" comes before "${NIGHT_ACTION[l.action].name}". ${l.why} (${l.level === "block" ? "refused" : "warning"})`)]).join("\n")}
- A constraint on an action holds for its mirrors too.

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
\`setup.setNightOrder\`, \`setup.moveNightAction\`, \`setup.unpackNightAction\`, \`setup.resetNightOrder\`). It is the
room setting \`nightOrder\`, a list of entries. Entries that are unknown or not in the deck are ignored; an action of
the deck that the list leaves out (for instance one added to the deck later) goes just before the first listed entry
whose action follows it in the default order. Reset restores the default with every stack stacked. The order in
force is public (the order of actions, never who performs them), is stated in the rules text every player and
assistant reads, is carried by presets, and is part of the scenario fingerprint when it is not the default.

**What a player learns about their place.** After the night each player's timeline places each of their events at
the entry it occurred with. For an entry that is a stack, nothing says where in the stack they stood, so nobody can
say which copy they were. The table rule \`revealInstance\` (default off) changes one thing: for a stack of a
MUTATING action that is still one entry, each of its players is shown their place in it. A read-only stack has no
order to show. If the host unpacked a stack, each copy's player sees which of the separate entries was theirs,
whatever the rule says. The results always show the true order.

**Rules written in advance.** A decision is fixed targets, a named role, do, skip, or a **target rule**: "at random
among the legal targets", optionally avoiding the seats the player is told of tonight (\`known\`: the pack it met, its
fellow Kindlers) and the cards it has already looked at (\`seen\`). A step may also use anything an
earlier step of the same player told them, in any of their actions, as a target, as the role to name or as a condition:
the Phoenix's seat, the pack, the roles in the centre, a card seen, a team scented. If it turns out to hold nothing, the
next rule that applies is used, and failing that only that part is drawn at random. Steps that only happen in some cases (the lone wolf's scent, the Phoenix's kin) are
decided by the game when the action resolves. What each action needs:

| Action | Steps | Conditions and target rules it uses |
| --- | --- | --- |
${NIGHT_ACTIONS.map(a => { const deciding = a.steps.filter(st => st.pick || st.optional || st.names); const branch = a.steps.some((st, i) => (st.pick || st.optional || st.names) && a.steps.slice(0, i).some(p => p.effects.some(e => e.kind === "look" && e.reveal === "role"))); return `| ${a.name} (\`${a.id}\`) | ${a.steps.map(st => st.title).join("; ")} | ${!deciding.length ? "nothing to decide" : [deciding.some(st => st.pick) ? "fixed targets or a target rule" : null, deciding.some(st => st.names) ? "a named role" : null, deciding.some(st => st.optional) ? "do or decline" : null, branch ? "may branch on the card seen at its earlier step" : null, a.steps.some(st => st.onlyIfAlone) ? "happens only for a lone pack card (decided by the game)" : null, a.steps.some(st => st.ifRule) ? "happens only under a table rule" : null, isCopy(a) ? "made live during planning" : null].filter(Boolean).join("; ")} |`; }).join("\n")}

Every existing action can be written as rules in advance, with nothing lost against a night played live: whatever a
player learns before a decision, the decision can depend on (shared/nightVars.ts).

How the special cases map onto actions:
- **Copiers** (Gleaner, Echo): above.
- **Shadow twins** do what their original does, so they can describe it truthfully. Like every role, each has an entry of
  its own, by default right after its original's; the host may move either.
- **A bitten player** changes team at dawn, not during the night: they perform the actions of the card they were dealt,
  whatever the order. The bite itself is the last step of the action "Bite".
- **Conditional actions** (the lone wolf's scent, the Phoenix's "Know your kin") keep their entry whenever a card that
  performs them is in the deck; whether a step happens is decided for each performer as the action resolves.

### The default order for the full roster

| # | Entry (\`id\`) | Phase | Kind | Performed by | What happens |
| --- | --- | --- | --- | --- | --- |
${order.map((t, i) => { const a = NIGHT_ACTION[t], tr = actionTraits(a); return `| ${i + 1} | ${a.name} (\`${a.id}\`) | ${NIGHT_PHASES.find(p => p.id === a.phase)!.name} | ${a.group ? "group" : isCopy(a) ? "copy" : isMutating(a) ? "mutating" : "read-only"} | ${performersOf(t).map(x => ROLE[x].name).join(", ")} | ${a.description}${tr.automatic ? " *Automatic.*" : tr.optional ? " *Optional.*" : ""}${tr.conditional ? " *Conditional.*" : ""} |`; }).join("\n")}

### Every character and its actions

| Character | Actions (default entry) |
| --- | --- |
${ROLES.filter(r => r.night?.length).map(r => `| ${r.name} | ${r.night!.map(a => `${NIGHT_ACTION[a].name} (${turnPos.get(a)})`).join("; ")} |`).join("\n")}

Roles with no night action: ${ROLES.filter(r => !r.steps).map(r => r.name).join(", ")}.

## 9. Every card

Cards are in two libraries. The **primary** library is the lean set offered first when building a deck, chosen from the
balance research (docs/design/library.md): ${PRIMARY_ROLES.map(r => r.name).join(", ")}. Every other card is in the **extended**
library: fully playable, one click away in the deck builder and the roles gallery, and addable by id (\`setup.addRole\`).

${(["werewolf", "centaur", "pyre", "loner"] as const).map(t => `## ${TEAM_NAME[t]}\n\n${byTeam(t).map(r => card(r, turnPos)).join("\n\n")}`).join("\n\n")}
`.replace(/\n{3,}/g, "\n\n");
}

/** For tests: how many targets a step takes at a given centre size. */
export const targetsAt = (s: StepDef, center: number) => pickCount(s, { players: 5, center });
