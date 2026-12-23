/**
 * Table-wide rule variants. Each is a room setting the host sets in the lobby (`setup.setRule`), shown to every player
 * in the app and over MCP, and described in the rules text for that table. Defaults are the recommended rules of
 * docs/design/synthesis.md; `LEGACY_RULES` turns the new table rules off, for control arms in play-tests.
 *
 * Nothing here imports anything: the engine, the registry and the server all read these definitions.
 */

export interface Rules {
  /** R1: the Centaurs win only if more Werewolves than Centaurs are eliminated. Off: any Werewolf eliminated wins. */
  bloodPrice: boolean;
  /** R2: what the pack learns of the centre at its turn: every role dealt there, three of them, or nothing. */
  census: "all" | "three" | "allButOne" | "off";
  /** R3: proclamations are published together at dawn, in random order. Off: each is shown as it is made. */
  dawnProclamations: boolean;
  /** A bitten player is told which seat bit them. Off: only that they were bitten. */
  biteNamesBiter: boolean;
  /** When nobody holds the role the Eavesdropper names, it gets a real result of its own as if it held it. Off: nothing. */
  eavesdropGhost: boolean;
  /** With a Phoenix held, eliminating a non-Phoenix Pyre card (and no Werewolf) voids the main result instead of being a wolf win. */
  kindlerDeathVoids: boolean;
  /** The Lure may not dress the card dealt as a Phoenix (it may still dress any other card). */
  lureSparesPhoenix: boolean;
  /** The Lure dresses after the Ember-Carrier has carried, and first sees which two seats the ember swapped. */
  lureAfterEmber: boolean;
  /** The discussion opens with simultaneous opening statements (held, revealed together in seat order). */
  openingStatements: boolean;
  /** How long the opening-statement window lasts, in seconds. */
  openingSeconds: number;
  /** Blood Price counts an eliminated Centaur against the Centaurs only if a non-Werewolf-team player voted for them. */
  bloodPriceCondemned: boolean;
  /** The census also hands each pack member a different Centaur-team role from the centre as a cover to claim. */
  packCovers: boolean;
  /** The Moon-Thief has its day swap (a vote-lock swap). Off by default: it rewrites the outcome after the talking. */
  daySwap: boolean;
  /** The Moon-Thief may be in the deck only at tables of at least this many players (with the day swap on). */
  thiefMinPlayers: number;
  /** A seat is eliminated only with at least this many votes (and the most votes). */
  eliminationVotes: number;
  /** Optional night steps (trade or keep, give or not, bite or not, scent or not) may not be declined. */
  mandatorySteps: boolean;
  /** Chat stays open during the vote phase. */
  chatDuringVote: boolean;
  /** How long a Hush's cut lasts, in seconds. */
  cutSeconds: number;
  /** A Hush may cut during the vote phase too, and a cut may run on into it. Off by default: a vote forced at random after the talk is outcome noise. */
  cutDuringVote: boolean;
  /** The Phoenix wakes with the brood and learns the Kindlers' seats. */
  phoenixKnowsKindlers: boolean;
  /** A burning (a Phoenix holder eliminated) denies the Werewolf team its win, and the Centaurs win only if a Werewolf also fell (Blood Price as usual). */
  burningDeniesWolves: boolean;
  /** What the Pyre needs when no player holds a Phoenix at the count: any Kindler eliminated, or nothing (it cannot win). */
  pyreFallback: "kindler" | "none";
  /** The Centaurs' second quarry: with nobody on the Werewolf team and a Pyre card held, they win by eliminating a Kindler without a burning. */
  kindlerHunt: boolean;
  /** Night noise, a percentage 0-100: the chance that a look at a card at night reports a random card of the deck instead (shared/engine.ts `inform`). */
  nightNoise: number;
  /**
   * After the night, a player who performed a MUTATING action that several cards share (two Rustlers) is shown where in
   * that stack they acted. Off: they see only that their event happened with that entry, so nobody can say which copy
   * they were. Read-only stacks have no order to reveal, whatever this says.
   */
  revealInstance: boolean;
}

export const DEFAULT_RULES: Rules = {
  bloodPrice: true,
  census: "all",
  dawnProclamations: true,
  biteNamesBiter: true,
  eavesdropGhost: true,
  kindlerDeathVoids: false,
  lureSparesPhoenix: false,
  lureAfterEmber: false,
  openingStatements: false,
  openingSeconds: 60,
  bloodPriceCondemned: false,
  packCovers: false,
  daySwap: false,
  thiefMinPlayers: 7,
  eliminationVotes: 2,
  mandatorySteps: false,
  chatDuringVote: false,
  cutSeconds: 60,
  cutDuringVote: false,
  phoenixKnowsKindlers: false,
  burningDeniesWolves: true,
  pyreFallback: "kindler",
  kindlerHunt: true,
  nightNoise: 0,
  revealInstance: false,
};

/** The rules as they were before the defector mechanics: for control arms. */
export const LEGACY_RULES: Partial<Rules> = { bloodPrice: false, census: "off", dawnProclamations: false };

export type RuleId = keyof Rules;

interface RuleBase { id: RuleId; title: string; tooltip: string }
export type RuleDef =
  | (RuleBase & { kind: "boolean"; on: string; off: string })
  | (RuleBase & { kind: "choice"; options: { value: string; means: string }[] })
  | (RuleBase & { kind: "number"; min: number; max: number; /** Shown after the value ("%"). */ unit?: string; means: (n: number) => string });

export const RULE_DEFS: RuleDef[] = [
  {
    id: "bloodPrice", kind: "boolean", title: "Blood Price", tooltip: "Whether a tie that takes down a Centaur with a Werewolf counts as a Centaur loss.",
    on: "The Centaurs win only if more Werewolves than Centaurs are eliminated: a tie that takes down a Centaur along with a Werewolf is a loss for the Centaurs.",
    off: "The Centaurs win if at least one Werewolf is eliminated, however many Centaurs fall with it.",
  },
  {
    id: "census", kind: "choice", title: "Den Census", tooltip: "What the Werewolves learn about the centre cards at their turn.",
    options: [
      { value: "all", means: "Every card of the pack (Werewolves and the cards that wake with them) learns which roles were dealt to the centre: the roles, not their positions." },
      { value: "three", means: "Every card of the pack learns three of the roles dealt to the centre, chosen at random: the roles, not their positions." },
      { value: "allButOne", means: "Every card of the pack learns all but one of the roles dealt to the centre (the one left out is chosen at random, separately for each): the roles, not their positions." },
      { value: "off", means: "The pack learns nothing about the centre." },
    ],
  },
  {
    id: "dawnProclamations", kind: "boolean", title: "Proclamations at dawn", tooltip: "Whether the Herald's proclamations are published together at dawn or as they are made.",
    on: "Every proclamation (the Herald's, and a Forger's) is published together at dawn, in random order, each marked \"Herald's turn\" and true at that moment of the night.",
    off: "The Herald's proclamation is shown to everyone during the Herald's turn.",
  },
  {
    id: "biteNamesBiter", kind: "boolean", title: "The bitten know the Biter", tooltip: "Whether a bitten player is told which seat bit them.",
    on: "A bitten player is told which seat bit them.",
    off: "A bitten player is told only that they were bitten, not by whom.",
  },
  {
    id: "eavesdropGhost", kind: "boolean", title: "Eavesdropper's own result", tooltip: "What the Eavesdropper gets when nobody holds the role it names.",
    on: "If nobody was dealt the role the Eavesdropper names, it secretly gets a real result of its own as if it held that role (looks only, never moves), and is not told which case happened.",
    off: "If nobody was dealt the role the Eavesdropper names, it learns nothing.",
  },
  {
    id: "kindlerDeathVoids", kind: "boolean", title: "A Kindler's fall voids the day", tooltip: "Whether eliminating a Kindler (while a Phoenix is held) can be a Werewolf-team win.",
    on: "If a player holding a Pyre card that is not a Phoenix is eliminated while a Phoenix is held, and no Werewolf falls, no main team wins (and the Pyre does not win either). Eliminating a Kindler is no longer a free win for the wolves.",
    off: "With a Werewolf team at the table, eliminating a Kindler while a Phoenix is held is, like any elimination without a Werewolf, a Werewolf-team win.",
  },
  {
    id: "lureSparesPhoenix", kind: "boolean", title: "The Lure spares the Phoenix", tooltip: "Whether the Lure may dress the card dealt as the Phoenix.",
    on: "The Lure may not dress the card dealt as a Phoenix (a dress aimed at it does not happen); it may still dress any other card. The Pyre must get its Phoenix burned by talk, not by an honest seer's sincere testimony.",
    off: "The Lure may dress any card, the Phoenix included.",
  },
  {
    id: "lureAfterEmber", kind: "boolean", title: "The Lure follows the ember", tooltip: "Whether the Lure dresses after the Ember-Carrier's swap, knowing where it went.",
    on: "The Lure dresses its card after the Ember-Carrier has carried, and is first shown which two seats the ember swapped (seats only, never the cards). Knowing where the Phoenix was dealt, the Lure can dress it where it lies now, so the two Pyre tools work together.",
    off: "The Lure dresses in the night order's usual place and is told nothing of the ember's swap.",
  },
  {
    id: "openingStatements", kind: "boolean", title: "Opening statements", tooltip: "Whether the discussion opens with simultaneous opening statements.",
    on: "The discussion opens with opening statements: each player posts ONE message, which is held unseen; all are revealed together, in seat order, once every player has posted or the opening window ends. Nobody sees who has posted. Free chat (and getting ready, and sealed messages) opens after the reveal.",
    off: "The discussion opens straight into free chat.",
  },
  {
    id: "openingSeconds", kind: "number", title: "Opening window", tooltip: "How long players have to post their opening statement.", min: 20, max: 180,
    means: n => `With opening statements, the window for them lasts ${n} seconds (it ends early once every player has posted).`,
  },
  {
    id: "bloodPriceCondemned", kind: "boolean", title: "Blood Price counts the condemned", tooltip: "Whether a Centaur eliminated by Werewolf-team votes alone counts against the Centaurs under the Blood Price.",
    on: "Under the Blood Price, an eliminated Centaur-team player counts against the Centaurs only if at least one player NOT on the Werewolf team voted for them: a Werewolf-team bloc cannot buy a tie with its own votes alone (a Centaur hedge still costs the Centaurs).",
    off: "Every eliminated Centaur-team player counts against the Centaurs under the Blood Price, whoever voted for them.",
  },
  {
    id: "packCovers", kind: "boolean", title: "Pack covers", tooltip: "Whether the census also gives each pack member a different cover role to claim.",
    on: "With the census, every pack card is also told a cover for each pack seat: a different Centaur-team role among those dealt to the centre with no copy in any player's hand (the same assignment for the whole pack), so the pack's claims need not collide.",
    off: "The pack gets no cover roles: each pack member chooses its own claim.",
  },
  {
    id: "daySwap", kind: "boolean", title: "Moon-Thief's day swap", tooltip: "Whether the Moon-Thief may swap two players' cards as the votes lock.",
    on: "The player dealt the Moon-Thief may queue a swap of two other players' cards, made as the vote ends, before counting.",
    off: "The Moon-Thief has no day swap: it is a Werewolf of the pack and nothing more. (Off by default: a swap after the talking makes the talking irrelevant.)",
  },
  {
    id: "thiefMinPlayers", kind: "number", title: "Moon-Thief table size", tooltip: "The smallest table at which the Moon-Thief may be in the deck.", min: 3, max: 12,
    means: n => `With the day swap on, the Moon-Thief may be in the deck only with ${n} or more players.`,
  },
  {
    id: "eliminationVotes", kind: "number", title: "Votes to eliminate", tooltip: "How many votes a player needs to be eliminated.", min: 2, max: 4,
    means: n => `The player or players with the most votes are eliminated, if that is at least ${n} votes; otherwise nobody is.`,
  },
  {
    id: "mandatorySteps", kind: "boolean", title: "Mandatory night steps", tooltip: "Whether optional night steps (trade, give, bite, scent) may be declined.",
    on: "Every night step must be done: nobody may decline a trade, a gift, a bite or a scent. Cards are sure to move wherever a role can move them.",
    off: "Optional night steps (trade or keep, give or not, bite or not, scent or not) may be declined.",
  },
  {
    id: "chatDuringVote", kind: "boolean", title: "Chat during the vote", tooltip: "Whether chat stays open during the vote phase.",
    on: "Chat stays open during the vote phase.", off: "Chat closes when the vote phase begins.",
  },
  {
    id: "cutSeconds", kind: "number", title: "Hush cut length", tooltip: "How long a Hush's cut lasts.", min: 15, max: 180,
    means: n => `A Hush's cut lasts ${n} seconds.`,
  },
  {
    id: "cutDuringVote", kind: "boolean", title: "Hush during the vote", tooltip: "Whether a Hush may cut during the vote phase, and a cut may run on into it.",
    on: "A Hush may cut during discussion or the vote phase, and a cut may run on into the vote.",
    off: "A Hush may cut only during discussion, and a cut ends when the vote phase begins.",
  },
  {
    id: "phoenixKnowsKindlers", kind: "boolean", title: "Phoenix knows its kin", tooltip: "Whether the Phoenix learns where the Kindlers sit.",
    on: "The Phoenix wakes with the brood and learns which seats were dealt Kindler cards.",
    off: "The Phoenix does not know who the Kindlers are; the Kindlers know where the Phoenix was dealt.",
  },
  {
    id: "burningDeniesWolves", kind: "boolean", title: "A burning denies the wolves", tooltip: "Whether the Phoenix's burning takes the win from the main teams.",
    on: "When a Phoenix holder is eliminated (a burning), the Werewolf team cannot win, and the Centaurs win only if a Werewolf was eliminated too (with Blood Price deciding ties as usual).",
    off: "A burning wins for the Pyre alongside whatever main result the vote gives.",
  },
  {
    id: "pyreFallback", kind: "choice", title: "When no Phoenix is held", tooltip: "What the Pyre needs if no player holds a Phoenix at the count.",
    options: [
      { value: "kindler", means: "If no player holds a Phoenix card at the count, the Pyre wins if any player holding a Kindler card is eliminated (that counts as a burning). In a Kindler hunt it is the reverse: the Pyre wins if no Kindler falls." },
      { value: "none", means: "If no player holds a Phoenix card at the count, the Pyre cannot win." },
    ],
  },
  {
    id: "kindlerHunt", kind: "boolean", title: "The Kindler hunt", tooltip: "What the Centaurs hunt when there is no Werewolf team to face.",
    on: "The Centaurs hunt Werewolves first. If nobody is on the Werewolf team, they hunt Kindlers: they win if a Kindler falls and no Phoenix burns (the Blood Price still applies). Facing a Phoenix with no Kindlers, they win if it does not burn; facing Kindlers with no Phoenix, the Pyre wins if none of them falls. Nobody is told which hunt is on.",
    off: "If nobody is on the Werewolf team, the Centaurs win only if nobody is eliminated.",
  },
  {
    id: "nightNoise", kind: "number", title: "Night noise", tooltip: "Roughly the chance, in percent, that a look at a card at night shows a random card from the deck instead.", min: 0, max: 100, unit: "%",
    means: n => (n === 0
      ? "No noise: a night look reports the card as that viewer sees it (distortion cards aside)."
      : `Night noise is ${n}%: about ${n}% of night looks at a card show a random card from the deck instead of the card looked at. The random card may happen to match, so slightly fewer than ${n}% of looks are actually wrong. Every look is drawn separately, for every player on every team, and nobody is told when it happens. Only card looks are affected, with one exception: a copier (Gleaner, Echo) always sees the card it copies. The card itself is unchanged; the results show which looks were noisy.`),
  },
  {
    id: "revealInstance", kind: "boolean", title: "Reveal the order within a stack", tooltip: "Whether a player learns where in a stack of the same swapping or changing action they acted.",
    on: "When several cards share an action that changes the game (two Rustlers, two Glamours), each of their players is shown, after the night, where in that stack they acted (first, second…).",
    off: "When several cards share an action that changes the game, their players are shown only that they acted with that entry of the night, not in which place: nobody can say which copy they were.",
  },
];
/** The warning every reader of night information needs while noise is on (null with no noise). */
export const noiseWarning = (rules: Pick<Rules, "nightNoise">): string | null => (rules.nightNoise > 0
  ? `Night noise is ${rules.nightNoise}% at this table: about ${rules.nightNoise}% of night looks at a card (yours included) show a random card from the deck instead. A copier's look at the card it copies is never noisy. Nobody is told when it happens, so an honest account of a look can be wrong.`
  : null);

export const RULE_DEF: Record<RuleId, RuleDef> = Object.fromEntries(RULE_DEFS.map(r => [r.id, r])) as Record<RuleId, RuleDef>;

/** Stored settings may predate a rule or hold junk: fill in the defaults and drop what is not valid. */
export function rulesOf(stored: Partial<Record<string, unknown>> | undefined | null): Rules {
  const out = { ...DEFAULT_RULES } as Record<RuleId, unknown>;
  for (const def of RULE_DEFS) {
    const v = stored?.[def.id];
    if (ruleValueProblem(def.id, v) === null) out[def.id] = v;
  }
  return out as unknown as Rules;
}

/** Why a value is not valid for a rule, or null. */
export function ruleValueProblem(id: string, value: unknown): string | null {
  const def = RULE_DEF[id as RuleId];
  if (!def) return `There is no rule ${id}.`;
  if (def.kind === "boolean") return typeof value === "boolean" ? null : `${def.title} is on or off: true or false.`;
  if (def.kind === "choice") return def.options.some(o => o.value === value) ? null : `${def.title} is one of ${def.options.map(o => JSON.stringify(o.value)).join(", ")}.`;
  return typeof value === "number" && Number.isInteger(value) && value >= def.min && value <= def.max ? null : `${def.title} is a whole number from ${def.min} to ${def.max}.`;
}

/** One sentence per rule, for players and models: what it is set to and what that means at this table. */
export function describeRules(rules: Rules): { rule: RuleId; title: string; value: Rules[RuleId]; isDefault: boolean; means: string }[] {
  return RULE_DEFS.map(def => {
    const value = rules[def.id];
    const means = def.kind === "boolean" ? (value ? def.on : def.off) : def.kind === "choice" ? def.options.find(o => o.value === value)!.means : def.means(value as number);
    return { rule: def.id, title: def.title, value, isDefault: value === DEFAULT_RULES[def.id], means };
  });
}
