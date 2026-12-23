/**
 * Role definitions for Centaur Werewolf. A role is DATA. What it does at night is not written here: a role REFERENCES
 * the night actions it performs (`night`, shared/nightActions.ts), each a short script of steps built from a few
 * primitive effects (look, swap, learn, mark…), so the engine, the plan builder, the forced-random mover, the journal
 * and the post-game log all work for any role without role-specific code. Add a role by adding an entry to ROLES.
 *
 * What a role can be made of (see docs/architecture.md): night actions, `vote` modifiers applied by
 * the card held at the count, a `win` rule that is not simply the team's, flags the resolution reads (`decoy`,
 * `curse`, `metamorph`), a once-per-game `chat` power and a `dayPower` of the player dealt the card.
 */

import { NIGHT_ACTION, type ActionId } from "./nightActions";

/** pyre: the third team (the Phoenix and its Kindlers). loner: cards that win by their own rule alongside the result. */
export type Team = "centaur" | "werewolf" | "pyre" | "loner";
export type RoleId = string;
/** primary: shown first when building a deck; extended: the archive behind "Show full library" (docs/design/library.md). */
export type Library = "primary" | "extended";

/** A card position: a player's seat or one of the centre cards. */
export type Slot = { k: "p"; i: number } | { k: "c"; i: number };
export const slotKey = (s: Slot) => `${s.k}${s.i}`;
export const sameSlot = (a: Slot, b: Slot) => a.k === b.k && a.i === b.i;
/** How many cards lie face down in the centre: a room setting. */
export const CENTER_MIN = 3, CENTER_MAX = 6, CENTER_DEFAULT = 3;
/** The size of a table, and (where known) its deck: what legal choices depend on. */
export interface Shape { players: number; center: number; deck?: RoleId[]; /** Optional night steps may not be declined (a table rule). */ mandatory?: boolean }

/** Where a step's targets may be picked from. `cw` / `ccw`: the seat clockwise / counter-clockwise of the actor. */
export type Pool = "self" | "others" | "center" | "cw" | "ccw";

/**
 * A slot named relative to the actor: themselves, the nth target picked in this step, the nth target picked in an
 * earlier step, or the next seat clockwise from another ref (skipping the actor).
 */
export type Ref = "self" | { pick: number } | { from: string; pick: number } | { cw: Ref };

export type Effect =
  /**
   * The actor sees the card (or only its team) at each target, as it is at that moment. A glamoured card shows its
   * glamour, unless the actor's dealt card is on the Werewolf team. A `role` look is what later steps can branch on.
   */
  | { kind: "look"; targets: Ref[] | "picks"; reveal: "role" | "team" }
  /** Two cards change places, carrying any glamour with them. Nobody is told. */
  | { kind: "swap"; a: Ref; b: Ref }
  /** Every picked card moves one place along the picks, the last to the first. Nobody is told. */
  | { kind: "rotate" }
  /**
   * The actor learns which other seats were dealt a role with `tag` (`limit`: only that many, chosen at random).
   * `named`: and which role each of them was dealt.
   */
  | { kind: "learnSeats"; tag: string; label: string; limit?: number; named?: boolean }
  /**
   * The actor looks at the card of every other player who, at that moment, BELIEVES they hold a card with `tag`: what
   * they were dealt, unless they have since learned otherwise about their own card (shared/engine.ts `beliefs`). The
   * look shows each card as it is now, so a believer whose card was moved without their knowing shows its new card.
   */
  | { kind: "lookBelievers"; tag: string; label: string }
  /**
   * The actor learns which seats the swaps made so far tonight at step `step` (of any script) exchanged: seat numbers
   * only, never the cards. The Lure under the table rule "The Lure follows the ember" sees the Ember-Carrier's swap.
   */
  | { kind: "followSwaps"; step: string; label: string }
  /** The actor learns whether their own and each neighbour's card has been moved tonight. */
  | { kind: "learnMoved"; scope: "selfAndNeighbours" }
  /** Everyone is shown "at least one of the two picked centre cards is a <role>" (one of the two, at random), not who showed it, at dawn. */
  | { kind: "announce" }
  /** The actor learns how many cards with `tag` are in the centre right now: a number, never which. Sees the truth. */
  | { kind: "count"; zone: "center"; tag: string; label: string }
  /**
   * The actor learns how many of their two neighbours are on `team` right now: a number, never which. Sees the truth:
   * the team each neighbour actually plays for at that moment (a bite, a copy and every move applied; no disguise).
   */
  | { kind: "countNeighbours"; team: Team; label: string }
  /** The actor learns whether another player was DEALT a card that passes for `role` (the role itself or a twin that looks as it): yes or no, never where. */
  | { kind: "learnDealt"; role: RoleId }
  /**
   * If the role the actor was just shown at this step's pick is not on the Centaur team, the actor becomes a PASSIVE copy
   * of it for the rest of the game: its team, whether it is a Werewolf, its win rule and the vote powers of its card, and
   * it wakes with that role's group actions still to come tonight (the pack, the brood), but performs none of its own
   * actions and gets none of its chat or day powers. Recorded on the actor's card (instance), like a copy.
   */
  | { kind: "convert" }
  /** The actor learns which roles were dealt to the centre, not where (the table's Den Census rule says how many). */
  | { kind: "census" }
  /**
   * Corrupts what others see tonight, the victim never told. target card: every look at the picked card shows a wrong
   * role until dawn, and the distortion travels with the card. target viewer: every look the picked PLAYER takes at a
   * centre card shows a wrong role. value chosen: the role the actor names; random: a random other role from the deck
   * (for a card, drawn once when cast; for a viewer, at each look). The Werewolf team's own looks and counts see the truth.
   */
  | { kind: "distort"; target: "card" | "viewer"; value: "chosen" | "random" }
  /** The actor sees what the `by` role proclaimed tonight so far, or that nothing was. */
  | { kind: "witness"; by: RoleId }
  /** A proclamation of the NAMED role at each picked card, published as if by the `as` role, indistinguishable from its. */
  | { kind: "forge"; as: RoleId }
  /** The actor gets a copy of what the player dealt the NAMED role learned tonight, or (table rule) a ghost result. */
  | { kind: "overhear" }
  /** The player at `target` joins the Werewolf team at dawn, unless their card is already on it. Binds to the SEAT. */
  | { kind: "bite"; target: Ref }
  /** The actor's dealt card is marked with the seat at `target`; a `public` mark is shown to everyone at dawn. */
  | { kind: "mark"; target: Ref; public: boolean; label: string }
  /**
   * The actor becomes a copy of the card at the step's first pick, for the rest of the game: the copy is recorded on
   * the actor's CARD (instance), takes that card's true, current identity (what it has become, if it is a copier;
   * never a distortion), and from then on acts in that role's turn with its script, and wins, votes and speaks as it.
   */
  | { kind: "adopt" };

/**
 * The card an effect ACTS on by its true identity: the engine reads the card itself there, whatever anyone was told
 * about it. `ref` names that card from the effect's own step. A look at the same card in the same script "feeds" that
 * action; `sparesNoise` says whether such a look is exempt from night noise (rule nightNoise, shared/engine.ts `inform`).
 *  - adopt: the copier becomes the card and then plays that card's script, so it must be told the card it became. Exempt.
 *  - bite: whether the bite takes depends on the card's true team. Not exempt (the owner's rule): a player's actions
 *    operate on the real card whatever they believe it is, and inferring noise from a bite's outcome is acceptable.
 * Effects that move or mark without reading the card (swap, rotate, mark) are not listed: their outcome is the same
 * whatever the card is.
 */
export function actsOnCard(e: Effect): { ref: Ref; sparesNoise: boolean } | null {
  if (e.kind === "adopt") return { ref: { pick: 0 }, sparesNoise: true };
  if (e.kind === "bite") return { ref: e.target, sparesNoise: false };
  return null;
}

export interface StepDef {
  id: string;
  /** Short imperative shown on the step card: "Peek at a centre card". */
  title: string;
  /** Targets the actor chooses. Absent: nothing to choose (an automatic step, or a yes/no step when `optional`). */
  pick?: { pools: Pool[]; count: number; /** [n, count]: with n or more centre cards, pick this many instead. */ wideCenter?: [number, number] };
  /**
   * The actor also names a role: any role in the deck, or a role in the deck that has a night turn and does not wake
   * with the pack (and is not this one). With `pick`, the decision is a pick with a `role`; without, a `name`.
   */
  names?: "deck" | "nightNonPack";
  /** The actor may decline the step. */
  optional?: boolean;
  doLabel?: string;
  skipLabel?: string;
  /** The step only happens when no other player was dealt a role sharing this tag (the lone wolf's step). */
  onlyIfAlone?: string;
  /** The step only happens when no other player was DEALT a card that passes for this role (the role, or a twin that looks as it). */
  ifNotDealt?: RoleId;
  /** The step only happens if the actor has not become a copy earlier tonight (the Turncoat's second look). */
  unlessCopied?: boolean;
  /** The step only happens when this table rule is on. */
  ifRule?: string;
  effects: Effect[];
}

/** How a loner's holder wins. */
export type WinRule =
  /** Wins if the seat this card marked is eliminated and the holder is not. */
  | "markEliminated"
  /** Wins exactly when the seat this card marked wins. */
  | "markWins"
  /** Wins if the holder is eliminated (the Old Nag). */
  | "eliminated"
  /** Wins if at least two players vote for the holder and the holder is not eliminated (the Gadfly). */
  | "drawsVotes";

export interface RoleDef {
  id: RoleId;
  name: string;
  team: Team;
  /**
   * Free-form labels other roles and the rules refer to. wolf: counts as a Werewolf when eliminated. pack: wakes
   * knowing the other pack cards (and the census). seer: an information role. scout (DERIVED, never written): a Centaur-team card that learns something at night (the Tracker's quarry). wild: a creature
   * (the Elderbark's map).
   */
  tags: string[];
  /** How many copies a deck may hold. */
  max: number;
  /**
   * The card's own description: a few plain words (about 3 to 8; at most two short lines on the card) saying what it
   * does, in the register of a printed card ("Looks at another player's card"). See docs/design/avatars.md.
   */
  card: string;
  /**
   * Which library the card is in. primary: the lean set the deck builder and the roles gallery show first, chosen from
   * the balance research (docs/design/library.md). extended: the archive, one click away and fully playable.
   */
  library: Library;
  /** One line for chips and tooltips. */
  blurb: string;
  /** The full rule, in the second person. */
  rules: string;
  /**
   * The night actions this role performs (ids of shared/nightActions.ts), in the order it performs them; absent for
   * roles that sleep through the night. When each happens is the night order's business (shared/nightOrder.ts).
   */
  night?: ActionId[];
  /** DERIVED, never written in a role definition: the role's whole night script, the steps of its `night` actions in order. */
  steps?: StepDef[];
  /** Day-vote modifiers, applied by the card a player HOLDS when the vote is counted. */
  vote?: { weight?: number; /** If the vote ties for the most, and the holder voted for one of the tied seats, only that seat is eliminated (before Blood Price). */ breaksTie?: boolean; protectsTarget?: boolean; takesTargetDown?: boolean; /** Whoever holds it cannot be eliminated. */ immune?: boolean; /** This weight when the vote goes to a holder of a card with the tag. */ weightAgainst?: { tag: string; weight: number } };
  /** How a loner's holder wins (a bitten holder loses it). */
  win?: WinRule;
  /** If the holder is eliminated, this card's team wins the main result, whatever else falls. */
  decoy?: boolean;
  /**
   * An heir: what this card becomes at dawn if no player holds one. phoenix: if the deck's Phoenix is held by no player
   * (the Heir). werewolf: if no player holds a Werewolf card (the Whelp). Its holder is told.
   */
  heir?: "phoenix" | "werewolf";
  /**
   * A once-per-game chat power of the player DEALT this card. signed: a free-text post sealed as from the player dealt
   * this card. report: a sealed post the game composes from the actor's night look. forge: a post carrying any seal of
   * the forger's choosing, identical to the real one. unsigned: a post with no name (no card uses it now).
   */
  chat?: "signed" | "unsigned" | "report" | "forge";
  /**
   * A day power of the player DEALT this card. swap: queue a swap of two other players' cards, made when the vote
   * phase ends. cut: once, cut one player off the table for a while, exactly as if their connection dropped.
   */
  dayPower?: "swap" | "cut";
  /** A twin: performs the named role's night actions (so it acts in the same turn), on another team. */
  twinOf?: RoleId;
  /** What a look at this card shows instead of the card itself (a twin that passes for its original). */
  looksAs?: RoleId;
}

const KINDLER_RULE = "You are a Kindler of the Pyre. In the early turn \"The brood gathers\" (shared by every Kindler kind, and by the Phoenix only under the \"Phoenix knows its kin\" rule) you learn which seats were DEALT a Phoenix and which were dealt Kindler cards. You and every Kindler win exactly when a player holding a Phoenix card is eliminated, whether or not you survive (see the Pyre rules for when no player holds one). Beware the Kindler hunt: with no Werewolf team at the table, the Centaurs win if a Kindler falls and no Phoenix burns.";
const COPY_RULE = "You wake before everyone else. For the rest of the game you are a copy of the card you take: its team, whether it counts as a Werewolf, its win rule, its vote and chat and day powers (your own uses of them), and its night action, which you then perform in that role's own turn (decide it live, or queue it in advance for each role you might become; undecided steps get a random move). You take the card's TRUE identity even if a distortion showed you something else, and you are told what you became. If the card is itself a copier, you become what it has become (or, if it has not, a copier with nothing left to do, on the Centaur team). The pack does not learn about you; if you become a pack card, you do see the pack, and if you become a wolf ally, you learn the Werewolves as it does. A look at your card always shows your own face (Gleaner or Echo), and if your card is moved its new holder holds the copy. If you never become anything, you are on the Centaur team.";
const PACK_RULE = "You wake knowing which other players were dealt cards of the pack (the Werewolves and the cards that wake with them) and, under the Den Census rule, which roles lie in the centre (not where).";

export const ROLES: RoleDef[] = [
  // ── Werewolf team: the pack ──
  {
    id: "werewolf", name: "Werewolf", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "scent"],
    card: "Meets the pack. Alone, scents a team.",
    library: "primary",
    blurb: "Knows the pack and the centre's roles. Alone, scents one player's team.",
    rules: `${PACK_RULE} If no other pack card was dealt, you may also scent one player and learn which team their card is on. Your team wins by the table's win rule: no Werewolf eliminated, or (with Blood Price) no more Werewolves than Centaurs eliminated.`,
  },
  {
    id: "stalkinghorse", name: "Stalking Horse", team: "werewolf", tags: ["pack"], max: 12, night: ["pack", "scent"], decoy: true,
    card: "Knows the pack. Voted out, wolves win.",
    library: "extended",
    blurb: "Wakes with the pack and knows what it knows, but is not a Werewolf. Eliminated, its team wins.",
    rules: `${PACK_RULE} If no other pack card was dealt, you may scent one player's team. You are NOT a Werewolf. If whoever holds this card is eliminated, the Werewolf team wins, even if a Werewolf falls too.`,
  },
  {
    id: "glamour", name: "Glamour", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "glamour"],
    card: "Disguises one card as any role",
    library: "extended",
    blurb: "A Werewolf who disguises one card as any role until dawn.",
    rules: `You are a Werewolf. ${PACK_RULE} Then choose any one card (a player's, your own, or a centre card) and any role in the deck: until dawn, every look at that card shows the role you chose and its team, wherever the card moves. This fools reads, centre glances, proclamations and creatures' looks; the Werewolf team's own looks and the Herder's count see the truth.`,
  },
  {
    id: "moonthief", name: "Moon-Thief", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack"], dayPower: "swap",
    card: "May swap two players' cards by day",
    library: "extended",
    blurb: "A Werewolf who, under the table's day-swap rule, may secretly queue a swap of two other players' cards, made as the votes lock.",
    rules: `You are a Werewolf. ${PACK_RULE} Only if the table's "Moon-Thief's day swap" rule is on (it is off by default): during the day, if you were DEALT this card, you may secretly queue one swap of two other players' cards, and change or clear it until the votes lock. The swap happens the instant voting ends, before anything is counted: votes are weighed and every win is decided by the cards after the swap.`,
  },
  {
    id: "tracker", name: "Tracker", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "track"],
    card: "Learns a scout's seat and card",
    library: "extended",
    blurb: "A Werewolf who is also told one Centaur scout's seat and card: a player dealt a Centaur-team card that learns something at night.",
    rules: `You are a Werewolf. ${PACK_RULE} You are also told the seat of one player dealt a scout, and which card they were dealt, chosen at random. A scout is any Centaur-team card that learns something at night: the Sage, the Foal, the Herald, the Herder, the Rustler and the like (the cards that only swap blind, or sleep, are not scouts).`,
  },
  {
    id: "whisperer", name: "Whisperer", team: "werewolf", tags: [], max: 12,
    card: "Not a Werewolf. Knows every Werewolf.",
    library: "extended",
    blurb: "The plain wolf ally (Werewolf team, not a Werewolf): knows the Werewolves, and has no other power.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. You have no power beyond knowing them. You win when the Werewolf team wins, even if you are eliminated.",
  },
  {
    id: "forger", name: "Forger", team: "werewolf", tags: [], max: 12, night: ["forge"],
    card: "Not a Werewolf. Forges a Herald's news.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who sees the Herald's proclamation, then forges one of their own.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. You see what the Herald proclaimed tonight, or that nothing was. Then you choose two centre cards and a role in the deck: at dawn \"at least one of these two centre cards is a <role>\" is published exactly like a Herald's proclamation, and nobody can tell which is which until the results. A deck with a Forger has a Herald, and a deck with a Herald has a Forger. You win when the Werewolf team wins.",
  },
  {
    id: "spooker", name: "Spooker", team: "werewolf", tags: [], max: 12, night: ["stampede"],
    card: "Not a Werewolf. Shuffles three cards.",
    library: "primary",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who stampedes three cards around, unseen.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. Choose three cards other than your own, from players or the centre. The first goes to the second's place, the second to the third's, the third to the first's. You look at none of them. You win when the Werewolf team wins.",
  },
  {
    id: "eavesdropper", name: "Eavesdropper", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "listen"],
    card: "Overhears one role's night",
    library: "extended",
    blurb: "A Werewolf who names a role and learns exactly what its holder learned tonight.",
    rules: `You are a Werewolf. ${PACK_RULE} Then name one role in the deck that acts at night and does not wake with the pack. If a player was dealt it (with two copies, the first clockwise from you), you get a copy of everything that player learned tonight, trades included. If nobody was dealt it, then under the table's rule the game secretly runs that role's looks from your seat on random targets and gives you those true results (it moves no card); you are not told which case happened.`,
  },
  {
    id: "biter", name: "Biter", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "bite"],
    card: "Sees a player's card, may bite them",
    library: "extended",
    blurb: "A Werewolf who looks at a player's true card, then may bite them onto the Werewolf team.",
    rules: `You are a Werewolf and wake last. ${PACK_RULE} Look at one other player's card (glamour does not fool you), then decide whether to bite them; you can queue that decision on the card you will see. If their card is not on the Werewolf team, at dawn they are told they were bitten (and, under the table's rule, by your seat): from then on they win only with the Werewolf team, though they are not a Werewolf. A bitten creature loses its creature rules.`,
  },
  {
    id: "wisp", name: "Will-o'-Wisp", team: "werewolf", tags: [], max: 12, night: ["wisp"],
    card: "Not a Werewolf. Makes a card look wrong.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who makes one card show a random wrong role to every look tonight.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. Choose any one card (a player's, your own, or a centre card): until dawn every look at it shows a random other role from the deck (the same one for everyone), wherever the card moves. Its holder is never told. The Werewolf team's looks and the Herder's count see the truth. You win when the Werewolf team wins.",
  },
  {
    id: "denkeeper", name: "Den Keeper", team: "werewolf", tags: [], max: 12, night: ["den"],
    card: "Not a Werewolf. Sees would-be wolves' cards.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who, after the moves, looks at the cards of everyone who believes they are a Werewolf.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. After the cards have moved, you look at the card of every other player who, at that moment, believes they hold a Werewolf card: what they were dealt, unless they have since learned otherwise about their own card (a look at it, or a swap into a card they saw). You see each card as it is now, so you can spot a Werewolf whose card was moved without their knowing. You win when the Werewolf team wins.",
  },
  {
    id: "whelp", name: "Whelp", team: "werewolf", tags: [], max: 12, heir: "werewolf",
    card: "Becomes a Werewolf if nobody holds one",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one); if no player holds a Werewolf card at dawn, its card becomes one.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. You do nothing else at night. If at dawn no player holds a Werewolf card, the card of the Whelp becomes a Werewolf for the rest of the game, and whoever holds it is told (and, under the Den Census rule, which roles were dealt to the centre). Otherwise you win when the Werewolf team wins.",
  },
  {
    id: "mistweaver", name: "Mistweaver", team: "werewolf", tags: [], max: 12, night: ["veil"],
    card: "Not a Werewolf. Rigs centre looks for one.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who makes one player see a role of their choosing in every centre card they look at tonight.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. Choose another player and a role in the deck: tonight, every centre card that player looks at (a glance, a peek, a proclamation) shows that role. They are never told. It does not touch looks at players' cards, the Werewolf team's looks or the Herder's count. You win when the Werewolf team wins.",
  },
  {
    id: "fogbank", name: "Fogbank", team: "werewolf", tags: [], max: 12, night: ["fog"],
    card: "Not a Werewolf. Fogs centre looks for one.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who makes one player see random wrong roles in every centre card they look at tonight.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. Choose another player: tonight, every centre card that player looks at shows a random other role from the deck. They are never told. It does not touch looks at players' cards, the Werewolf team's looks or the Herder's count. You win when the Werewolf team wins.",
  },
  {
    id: "poacher", name: "Poacher", team: "werewolf", tags: [], max: 12, night: ["poach"],
    card: "Not a Werewolf. Must swap, then looks.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team, not a Werewolf) who must swap cards with a player, then looks at what they took.",
    rules: "You start on the Werewolf team, but you are not a Werewolf. You must swap your card with another player's card, then you look at your new card. Your Poacher card, and its team, go to them: you are now on the team of the card you took. They are not told.",
  },
  {
    id: "counterfeiter", name: "Counterfeiter", team: "werewolf", tags: [], max: 12, chat: "forge",
    card: "Not a Werewolf. Forges one sealed message.",
    library: "extended",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who can post one sealed message as if from a sealing role, indistinguishable from the real thing.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. You do nothing else at night. Once during the day you may post one sealed message carrying the seal of a role in the deck that can seal (Signet: free text; Notary: \"at night, at least one of <A>'s and <B>'s cards was a <role>\" with the players and role of your choosing). Seals carry no name, and until the game ends yours is identical, in every view, to a real one. You win when the Werewolf team wins.",
  },
  {
    id: "hush", name: "Hush", team: "werewolf", tags: [], max: 12, dayPower: "cut",
    card: "Not a Werewolf. Cuts one player off.",
    library: "primary",
    blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who can, once, cut one player off the table for a minute, exactly as if their connection dropped.",
    rules: "You are on the Werewolf team, but you are not a Werewolf. You do nothing else at night. Once during the day you may silently cut one other player off: for the table's set time (a minute by default) nothing they send goes through and nothing new reaches them, and everyone sees them go offline and come back exactly as if their connection had dropped. Only the results reveal it. You win when the Werewolf team wins.",
  },
  // ── Centaur team ──
  {
    id: "sage", name: "Sage", team: "centaur", tags: ["seer"], max: 12, night: ["read"],
    card: "Looks at another player's card",
    library: "primary",
    blurb: "Reads one other player's card.",
    rules: "Look at one other player's card. You see it as it is at that moment (a glamour, if one is on it).",
  },
  {
    id: "apprentice", name: "Apprentice Sage", team: "centaur", tags: ["seer"], max: 12, night: ["apprentice"],
    card: "Reads a card if the Sage is away",
    library: "extended",
    blurb: "Learns whether a Sage was dealt; if not, reads one other player's card in the Sage's place.",
    rules: "You wake in the Sage's turn and learn whether another player was dealt a Sage (a card that passes for one counts: a Moonsage or a Hollow Sage), never where. If none was, you look at one other player's card exactly as the Sage would: you see it as it is at that moment (a disguise, if one is on it). If one was, you learn only that.",
  },
  {
    id: "centaur", name: "Foal", team: "centaur", tags: [], max: 12, night: ["glance"],
    card: "Looks at one centre card",
    library: "primary",
    blurb: "Looks at one centre card.",
    rules: "Look at one centre card. Your team wins by the table's win rule: a Werewolf eliminated (with Blood Price: more Werewolves than Centaurs eliminated).",
  },
  {
    id: "herald", name: "Herald", team: "centaur", tags: ["seer"], max: 12, night: ["proclaim"],
    card: "Announces a role in two centre cards",
    library: "extended",
    blurb: "Proclaims to everyone that at least one of two centre cards is a certain role. A Forger's proclamation looks the same.",
    rules: "Choose two centre cards. At dawn everyone, you included, is shown \"at least one of these two centre cards is a <role>\", the role being what one of the two (chosen at random) showed at that moment. It does not say which of the two, nor who proclaimed it. A deck with a Herald always holds a Forger, whose forged proclamations look exactly the same; only the results tell them apart. The cards stay face down and may still be moved later.",
  },
  {
    id: "notary", name: "Notary", team: "centaur", tags: ["seer"], max: 12, night: ["attest"], chat: "report",
    card: "Reads two cards, may post a report",
    library: "extended",
    blurb: "Reads two players' cards; once in the day, posts a sealed report that at least one of them was a certain role.",
    rules: "Look at two other players' cards. Once during the day you may post a sealed report the game composes from what you saw: \"at night, at least one of <A>'s and <B>'s cards was a <role>\", naming one of the two roles you saw (your choice). It is sealed \"the Notary\" and carries no name: nobody learns who posted it until the game ends. A deck with a Notary always holds a seal forger (Counterfeiter or False Witness), whose forged reports look exactly the same.",
  },
  {
    id: "turncoat", name: "Turncoat", team: "centaur", tags: [], max: 12, night: ["turn"],
    card: "Joins the first foe it looks at",
    library: "extended",
    blurb: "Looks at up to two other players' cards, one at a time; the first one it sees that is not on the Centaur team, it becomes (passively).",
    rules: "Look at another player's card. If it shows a character not on the Centaur team, you become a passive copy of it for the rest of the game and look no further: you are on its team, you count as a Werewolf if it does, you win by its rule, and your card's vote counts as its card's would. You perform none of its night actions and get none of its chat or day powers, but if a group it belongs to (the pack, the brood) wakes later tonight, you wake with it. If the first card is on the Centaur team, you may look at a second player's card, with the same rule. You copy what you are SHOWN (a disguise fools you). If you become nothing, you stay on the Centaur team. A look at your card shows the Turncoat, and if your card is moved its new holder holds the copy.",
  },
  {
    id: "rustler", name: "Rustler", team: "centaur", tags: [], max: 12, night: ["rustle"],
    card: "Peeks at a card, may trade for it",
    library: "primary",
    blurb: "Peeks at a player's card, then decides whether to trade cards with them.",
    rules: "Look at one other player's card. Then decide whether to swap your card with it. If you swap, you are now on that card's team.",
  },
  {
    id: "farrier", name: "Farrier", team: "centaur", tags: [], max: 12, night: ["shoe"],
    card: "Sees a centre card, may swap it in",
    library: "extended",
    blurb: "Peeks at a centre card, then may shoe themselves or the next seat clockwise with it.",
    rules: "Look at one centre card. Then you may swap it with your own card or with the card of the player clockwise of you.",
  },
  {
    id: "cutpurse", name: "Cutpurse", team: "centaur", tags: [], max: 12, night: ["steal"],
    card: "Must swap with a player, then looks",
    library: "extended",
    blurb: "Must swap cards with a player, then looks at the card they took.",
    rules: "You must swap your card with another player's card, then you look at your new card: you know what you became, they do not. You are now on the team of the card you took.",
  },
  {
    id: "pickpocket", name: "Pickpocket", team: "centaur", tags: [], max: 12, night: ["lift"],
    card: "Must swap blind with a player",
    library: "primary",
    blurb: "Must swap cards with a player, blind: learns nothing of what they took.",
    rules: "You must swap your card with another player's card. You do not look at what you took. You are now on the team of that card, whatever it is.",
  },
  {
    id: "stablemate", name: "Stablemate", team: "centaur", tags: [], max: 12, night: ["jostle"],
    card: "Swaps blind with a neighbour",
    library: "extended",
    blurb: "Must swap cards with the player on their left or right, blind.",
    rules: "You must swap your card with the card of one of your two neighbours (the player on your left or on your right). You do not look at what you took. You are now on the team of that card, whatever it is.",
  },
  {
    id: "nomad", name: "Nomad", team: "centaur", tags: [], max: 12, night: ["wander"],
    card: "Swaps blind with a centre card",
    library: "extended",
    blurb: "Must swap their card with a centre card of their choice, blind.",
    rules: "You must swap your card with a centre card of your choice. You do not look at what you took. You are now on the team of that card, whatever it is, and your Nomad card lies in the centre.",
  },
  {
    id: "ostler", name: "Ostler", team: "centaur", tags: [], max: 12, night: ["stable"],
    card: "Sees a centre card, must give it out",
    library: "extended",
    blurb: "Looks at a centre card, then must swap it with any player's card (their own included).",
    rules: "Look at one centre card. Then you must swap it with any player's card: your own, or another player's. The card it replaces goes to the centre. If you take it yourself you know your new card and are on its team; if you give it to another player, they are not told.",
  },
  {
    id: "drifter", name: "Drifter", team: "centaur", tags: [], max: 12, night: ["drift"],
    card: "Swaps with a centre card, then looks",
    library: "extended",
    blurb: "Must swap their card with a centre card, then looks at their new card.",
    rules: "You must swap your card with a centre card, then you look at your new card. You are now on its team.",
  },
  {
    id: "herder", name: "Herder", team: "centaur", tags: ["seer"], max: 12, night: ["count"],
    card: "Counts the wolves in the centre",
    library: "primary",
    blurb: "After the cards have moved, counts the Werewolves in the centre.",
    rules: "Late in the night, you learn how many Werewolf cards are in the centre at that moment: a number, not which ones. Glamour does not fool the count.",
  },
  {
    id: "outrider", name: "Outrider", team: "centaur", tags: ["seer"], max: 12, night: ["flank"],
    card: "Counts the wolf team beside them",
    library: "extended",
    blurb: "At the end of the night, learns how many of their two neighbours are on the Werewolf team.",
    rules: "You wake at the end of the night, after every move and the bite. You learn how many of your two neighbours (the players on your left and right) are on the Werewolf team at that moment: 0, 1 or 2, never which. It counts the team each neighbour actually plays for then: the card they hold now (a Werewolf, a wolf ally, a copy of one), or a bite. No disguise fools it.",
  },
  {
    id: "latecomer", name: "Latecomer", team: "centaur", tags: [], max: 12, night: ["lateswap"],
    card: "Swaps blind with a player, late",
    library: "extended",
    blurb: "Late in the night, must swap cards with a player, blind.",
    rules: "Late in the night, after almost every other move, you must swap your card with another player's card. You do not look at it. You are now on the team of that card.",
  },
  {
    id: "stalwart", name: "Stalwart", team: "centaur", tags: [], max: 12, vote: { immune: true },
    card: "Cannot be eliminated",
    library: "extended",
    blurb: "Whoever holds this card at the vote cannot be eliminated.",
    rules: "You have no night action. Whoever holds this card when the votes are counted cannot be eliminated, however many votes they get: if they have the most, the others tied with them still fall. The power is the card's: if it is moved to another player, they hold it instead.",
  },
  {
    id: "bellwether", name: "Bellwether", team: "centaur", tags: [], max: 12, vote: { breaksTie: true },
    card: "Breaks a tie with their vote",
    library: "extended",
    blurb: "If the vote ties for the most, and whoever holds this card voted for one of the tied seats, only that seat falls.",
    rules: "You have no night action. If the vote ends in a tie for the most votes (enough to eliminate) and whoever holds this card voted for one of the tied players, only that player is eliminated (a protection still applies to them). This happens before the Blood Price is counted. The power is the card's: if it is moved to another player, they hold it instead, untold.",
  },
  {
    id: "wrangler", name: "Wrangler", team: "centaur", tags: [], max: 12, night: ["wrangle"],
    card: "Swaps two other players' cards, blind",
    library: "extended",
    blurb: "Must swap the cards of two other players, seeing neither. Their holders are not told.",
    rules: "You must swap the cards of two other players. You look at neither card, and they are not told. Your own card does not move, so you stay on your own team (unless someone else moves your card). Each of them is now on the team of the card they were given.",
  },
  {
    id: "matchmaker", name: "Matchmaker", team: "centaur", tags: [], max: 12, night: ["matchmake"],
    card: "Sees a card, may swap it with another's",
    library: "extended",
    blurb: "Looks at another player's card, then may swap it with a third player's card. Neither holder is told.",
    rules: "Look at one other player's card. Then you may swap that card with the card of another player (not your own): you see only the card you looked at, never the one it is swapped with, and neither holder is told. Your own card does not move, so you stay on your own team (unless someone else moves your card).",
  },
  {
    id: "sentry", name: "Sentry", team: "centaur", tags: [], max: 12, night: ["watch"],
    card: "Learns if nearby cards were moved",
    library: "primary",
    blurb: "Near the end of the night, learns whether their own or their neighbours' cards were moved.",
    rules: "You wake near the end of the night. You learn whether your card, and the card of the player on each side of you, was moved during the night so far.",
  },
  {
    id: "chiron", name: "Chiron", team: "centaur", tags: [], max: 12,
    card: "Their vote counts twice",
    library: "extended",
    blurb: "Their vote counts twice.",
    rules: "You do nothing at night. Whoever holds this card when the votes are counted has a vote that counts twice.",
    vote: { weight: 2 },
  },
  {
    id: "signet", name: "Signet", team: "centaur", tags: [], max: 12, chat: "signed",
    card: "May post one sealed message",
    library: "extended",
    blurb: "May post one nameless message sealed \"the Signet\". A forger's seal looks the same.",
    rules: "You do nothing at night. Once during the day you may post a message sealed \"the Signet\". The seal names the role, never you: nobody learns who posted it until the game ends. A deck with a Signet always holds a seal forger (Counterfeiter or False Witness), whose forged Signet messages look exactly the same.",
  },
  // ── The Pyre: a third team. The Phoenix must burn (be eliminated) for its Kindlers to win. ──
  {
    id: "phoenix", name: "Phoenix", team: "pyre", tags: ["phoenix"], max: 12, night: ["kin"],
    card: "If eliminated, the Pyre wins",
    library: "primary",
    blurb: "The Pyre's sacrifice: the Pyre wins if whoever holds this card is eliminated.",
    rules: "You are the Pyre's sacrifice. The whole Pyre team (you and every Kindler) wins if the player HOLDING a Phoenix card is eliminated. You do not know who the Kindlers are (unless the table's \"Phoenix knows its kin\" rule is on: then you wake with the brood and learn their seats). If the card moves, its new holder is the Phoenix, untold.",
  },
  {
    id: "kindler", name: "Kindler", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"],
    card: "Knows the Phoenix. Wins if it burns.",
    library: "primary",
    blurb: "Pyre: learns where the Phoenix was dealt and who the other Kindlers are; wins when the Phoenix burns.",
    rules: `${KINDLER_RULE}`,
  },
  {
    id: "lure", name: "Lure", team: "pyre", tags: ["kindler"], max: 12, night: ["brood", "lure"],
    card: "Kindler who disguises one card",
    library: "primary",
    blurb: "A Kindler who makes one card read as a role of their choosing tonight, so honest eyes accuse it.",
    rules: `${KINDLER_RULE} Then choose any one card and any role in the deck: until dawn every look at that card (except the Werewolf team's) shows that role, wherever it moves. Dress the Phoenix as a Werewolf and let honest seers condemn it. Under the table rule "The Lure follows the ember" you dress after the Ember-Carrier has carried, and you are first shown which two seats it swapped, so you can dress the Phoenix where it lies now.`,
  },
  {
    id: "falsewitness", name: "False Witness", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"], chat: "forge",
    card: "Kindler who may forge a sealed message",
    library: "extended",
    blurb: "A Kindler who can post one forged seal, e.g. a Notary's report naming the Phoenix as a Werewolf.",
    rules: `${KINDLER_RULE} Once during the day you may post one forged sealed message (a Signet message, or a Notary's report \"at night, at least one of <A>'s and <B>'s cards was a <role>\" of your choosing), identical to a real one until the game ends. The sealing role must be in the deck.`,
  },
  {
    id: "embercarrier", name: "Ember-Carrier", team: "pyre", tags: ["kindler"], max: 12, night: ["brood", "carry"],
    card: "Kindler who swaps two players' cards",
    library: "primary",
    blurb: "A Kindler who, at night, must blindly swap two other players' cards: carry the Phoenix to someone who does not know.",
    rules: `${KINDLER_RULE} Then, still in the brood's turn, you must swap the cards of two other players, seeing neither. Knowing where the Phoenix was dealt, you can carry it to a player who does not know they now want to burn (and the brood's knowledge goes stale). Nobody is told.`,
  },
  {
    id: "heavyhand", name: "Heavy Hand", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"], vote: { weight: 2 },
    card: "Kindler whose vote counts twice",
    library: "extended",
    blurb: "A Kindler whose vote counts double.",
    rules: `${KINDLER_RULE} Whoever holds this card when the votes are counted has a vote that counts twice, whoever it goes to (so a misplaced vote costs the Pyre too).`,
  },
  {
    id: "heir", name: "Heir", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"], heir: "phoenix",
    card: "Kindler who becomes the Phoenix if none",
    library: "extended",
    blurb: "A Kindler whose card becomes a Phoenix if no player holds one at dawn.",
    rules: `${KINDLER_RULE} If at dawn no player holds a Phoenix card (it lies in the centre or was moved there), the card of the Heir becomes a Phoenix for the rest of the game and whoever holds it is told: the Pyre always has something to burn.`,
  },
  // ── Loners: each wins by its own rule, alongside whatever team wins. ──
  {
    id: "cuckoo", name: "Cuckoo", team: "loner", tags: [], max: 12, night: ["egg"], win: "markEliminated",
    card: "Eggs a player. Wins if they fall.",
    library: "extended",
    blurb: "A loner: looks at a card, then lays its egg on a player; wins if the egged player is eliminated.",
    rules: "You are a loner: you win by your own rule, alongside whatever team wins, and lose otherwise. Look at one other player's card, then lay your egg on any other player. At dawn everyone sees which seat holds the egg, but not who laid it. The egg stays with this CARD: whoever holds it when the votes are counted wins if the egged player is eliminated and they are not. If nobody holds the Cuckoo at night, the game lays the egg on a random seat and it benefits nobody.",
  },
  {
    id: "oxpecker", name: "Oxpecker", team: "loner", tags: [], max: 12, night: ["bond"], win: "markWins",
    card: "Bonds to a player. Wins with them.",
    library: "extended",
    blurb: "A loner: looks at a player's card and bonds to them; wins exactly when they win.",
    rules: "You are a loner. Late in the night, look at one other player's card and bond to that seat. The bond stays with this CARD: whoever holds it wins exactly when the player in the bonded seat wins, whatever side that turns out to be, and loses otherwise.",
  },
  {
    id: "oldnag", name: "Old Nag", team: "loner", tags: [], max: 12, win: "eliminated",
    card: "Wins if voted out",
    library: "extended",
    blurb: "A loner who does nothing at night and wins only if whoever holds this card is eliminated.",
    rules: "You are a loner: you win by your own rule, alongside whatever team wins, and lose otherwise. You do nothing at night. Whoever holds this card when the votes are counted wins if they are eliminated. Your elimination counts for neither main team (it is not a Werewolf, and not a Centaur-team card), and it is not a burning. The win is the card's: if it is moved to another player, they hold it instead, untold.",
  },
  {
    id: "gadfly", name: "Gadfly", team: "loner", tags: [], max: 12, night: ["glance"], win: "drawsVotes",
    card: "Wins if voted for, but survives",
    library: "extended",
    blurb: "A loner who looks at one centre card, and wins if at least two players vote for its holder but the holder is not eliminated.",
    rules: "You are a loner: you win by your own rule, alongside whatever team wins, and lose otherwise. At night you look at one centre card, in the Foal's turn. Whoever holds this card when the votes are counted wins if at least two players voted for them and they are not eliminated. The win is the card's: if it is moved to another player, they hold it instead, untold.",
  },
  // ── Copiers: become another role for the rest of the game. ──
  {
    id: "gleaner", name: "Gleaner", team: "centaur", tags: [], max: 12, night: ["glean"],
    card: "Becomes a role from the centre",
    library: "extended",
    blurb: "Wakes first, looks at a centre card and becomes that role for the rest of the game.",
    rules: `${COPY_RULE} You look at one centre card and become a copy of it.`,
  },
  {
    id: "echo", name: "Echo", team: "centaur", tags: [], max: 12, night: ["echo"],
    card: "Becomes another player's role",
    library: "primary",
    blurb: "Wakes first, looks at another player's card and becomes that role for the rest of the game.",
    rules: `${COPY_RULE} You look at another player's card and become a copy of it.`,
  },
];

/**
 * Shadow twins: an enemy-team card that performs the SAME night actions as a Centaur original, so it acts IN the original's turn (the
 * public timetable shows one turn for both), so its holder can truthfully describe the original's action. `looksAs`:
 * whether a look at it shows the original (it passes) or the twin itself. `wolf`: whether it counts as a Werewolf.
 */
const TWINS: { id: RoleId; name: string; of: RoleId; team: Team; wolf: boolean; passes: boolean; library: Library; card: string; blurb: string }[] = [
  { id: "moonsage", name: "Moonsage", of: "sage", team: "werewolf", wolf: false, passes: true, library: "primary", card: "Not a Werewolf. Reads, passes as Sage.", blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who reads a card in the Sage's turn, exactly as the Sage does, and shows as a Sage to every look." },
  { id: "duncentaur", name: "Dun Foal", of: "centaur", team: "werewolf", wolf: true, passes: false, library: "extended", card: "Werewolf who looks at a centre card", blurb: "A Werewolf (it counts as one, though outside the pack) who looks at a centre card in the Foal's turn." },
  { id: "paleherald", name: "Pale Herald", of: "herald", team: "werewolf", wolf: false, passes: true, library: "extended", card: "Not a Werewolf. Proclaims, passes as Herald.", blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who makes a Herald's proclamation in the Herald's turn and shows as a Herald to every look." },
  { id: "duskrustler", name: "Dusk Rustler", of: "rustler", team: "werewolf", wolf: true, passes: false, library: "extended", card: "Werewolf who peeks, may trade", blurb: "A Werewolf (it counts as one, though outside the pack) who peeks and may trade in the Rustler's turn." },
  { id: "hollowsage", name: "Hollow Sage", of: "sage", team: "werewolf", wolf: true, passes: true, library: "primary", card: "A Werewolf: reads, passes as Sage.", blurb: "A Werewolf (it counts as one, though outside the pack) who reads a card in the Sage's turn, exactly as the Sage does, and shows as a Sage to every look." },
  { id: "strayherder", name: "Stray Herder", of: "herder", team: "werewolf", wolf: false, passes: true, library: "primary", card: "Not a Werewolf. Counts, passes as Herder.", blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who counts the centre's wolves in the Herder's turn and shows as a Herder to every look." },
  { id: "horsethief", name: "Horse Thief", of: "wrangler", team: "werewolf", wolf: false, passes: true, library: "extended", card: "Not a Werewolf. Swaps, passes as Wrangler.", blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who swaps two other players' cards in the Wrangler's turn, exactly as the Wrangler does, and shows as a Wrangler to every look." },
  { id: "strayoutrider", name: "Stray Outrider", of: "outrider", team: "werewolf", wolf: false, passes: true, library: "extended", card: "Not a Werewolf. Counts, passes as Outrider.", blurb: "A wolf ally (Werewolf team; knows the Werewolves, is not one) who counts the Werewolf team beside it in the Outrider's turn and shows as an Outrider to every look." },
];
for (const t of TWINS) {
  const o = ROLES.find(r => r.id === t.of)!;
  ROLES.push({
    id: t.id, name: t.name, team: t.team, tags: t.wolf ? ["wolf"] : [], max: 12, night: o.night, twinOf: o.id, ...(t.passes ? { looksAs: o.id } : {}), library: t.library, card: t.card, blurb: t.blurb,
    rules: `You act in the ${o.name}'s turn and do exactly what the ${o.name} does: ${o.rules} But you are on the Werewolf team${t.wolf ? " and you ARE a Werewolf: your elimination counts as a Werewolf's, Blood Price included (you do not wake with the pack, and the pack does not know you)" : ", and you are not a Werewolf"}. ${t.passes ? `Any look at your card shows ${/^[AEIOU]/.test(o.name) ? "an" : "a"} ${o.name}.` : `A look at your card shows the ${t.name}.`} You win when the Werewolf team wins.`,
  });
}
// Research variants (players-7 study, docs/research/results/players-7-log.md): additive, the originals are unchanged.
{
  const herder = ROLES.find(r => r.id === "herder")!;
  ROLES.push(
    {
      id: "mirage", name: "Mirage", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "mirage"],
      card: "Disguises another card as any role",
      library: "primary",
      blurb: "A Werewolf who must disguise ANOTHER card (never its own) as any role until dawn.",
      rules: `You are a Werewolf. ${PACK_RULE} Then choose one card that is not yours (another player's, or a centre card) and any role in the deck: until dawn, every look at that card shows the role you chose and its team, wherever the card moves. You cannot disguise your own card. The Werewolf team's own looks and the Herder's count see the truth.`,
    },
    {
      id: "greyherder", name: "Grey Herder", team: "werewolf", tags: ["pack"], max: 12, night: ["pack", ...herder.night!], twinOf: "herder", looksAs: "herder",
      card: "Not a Werewolf. Knows pack, counts wolves.",
      library: "extended",
      blurb: "A Stray Herder (Werewolf team, not a Werewolf) that wakes with the pack: it knows the pack and the census, and the pack knows it.",
      rules: `You act in the Herder's turn and do exactly what the Herder does: ${herder.rules} You also wake with the pack: you learn which players were dealt cards of the pack and, under the Den Census rule, which roles lie in the centre (not where), and the pack learns your seat. You are on the Werewolf team, and you are not a Werewolf. Any look at your card shows a Herder. You win when the Werewolf team wins.`,
    },
  );
}

/**
 * Research additions (players-5 session): Centaur-team twins of Werewolf-team originals. Same steps, same public turn,
 * so a true description of the original's night no longer proves its team.
 */
{
  const sp = ROLES.find(r => r.id === "spooker")!;
  ROLES.push({
    id: "drover", name: "Drover", team: "centaur", tags: [], max: 12, night: sp.night, twinOf: "spooker",
    card: "Centaur who shuffles three cards, unseen",
    library: "primary",
    blurb: "A Centaur who stampedes three cards in the Spooker's turn, exactly as the Spooker does.",
    rules: "You act in the Spooker's turn and do exactly what the Spooker does: choose three cards other than your own, from players or the centre. The first goes to the second's place, the second to the third's, the third to the first's. You look at none of them. But you are on the Centaur team. A look at your card shows the Drover.",
  });
}

/**
 * Wolf allies (Werewolf team, no `wolf` tag, not a decoy): how their elimination counts, said the same way on every
 * such card. Mirrors shared/engine.ts `resolveVote` (its `allies` and stand-ins).
 */
export const ALLY_COUNT = "Under the Blood Price, the elimination of this card's holder counts for neither side: it is not a Werewolf, and not a Centaur-team card. (If no player holds a Werewolf card, the Werewolf team's players count as Werewolves instead.)";
export const isWolfAlly = (r: Pick<RoleDef, "team" | "tags" | "decoy">) => r.team === "werewolf" && !r.tags.includes("wolf") && !r.decoy;
/**
 * Wolf allies know who the Werewolves are (the owner's rule, 23 Dec 2026): every one outside the pack performs the group
 * action `allies` before its own. Given here, once, so a new ally cannot be written without it. The exception is the
 * Poacher: it must trade its card away and usually ends the night on another team, which would carry the Werewolves'
 * seats straight to the Centaurs.
 */
export const ALLY_KNOWS = "At the start of the night you learn which players were dealt Werewolf cards (every Werewolf, in the pack or not). They are not told who you are.";
export const knowsWolves = (r: Pick<RoleDef, "id" | "team" | "tags" | "decoy">) => isWolfAlly(r) && !r.tags.includes("pack") && r.id !== "poacher";
for (const r of ROLES) if (knowsWolves(r)) { r.night = ["allies", ...(r.night ?? [])]; r.rules = `${ALLY_KNOWS} ${r.rules}`; }
for (const r of ROLES) if (isWolfAlly(r)) r.rules = `${r.rules} ${ALLY_COUNT}`;

// A role's script is derived from the actions it references, once, here: nothing above writes `steps`.
for (const r of ROLES) if (r.night?.length) r.steps = r.night.flatMap(a => NIGHT_ACTION[a].steps);
/** Effects by which a card learns something at night. */
export const LEARNING_EFFECTS: Effect["kind"][] = ["look", "lookBelievers", "learnSeats", "followSwaps", "learnMoved", "count", "countNeighbours", "learnDealt", "census", "witness"];
// The derived tag "scout": a Centaur-team card that learns something at night (the Tracker's quarry). A copier is not
// one: what it looks at is the card it becomes.
for (const r of ROLES) {
  const effects = (r.steps ?? []).flatMap(s => s.effects);
  if (r.team === "centaur" && (r.tags.includes("seer") || effects.some(e => LEARNING_EFFECTS.includes(e.kind))) && !effects.some(e => e.kind === "adopt") && !r.tags.includes("scout")) r.tags.push("scout");
}

export const ROLE: Record<RoleId, RoleDef> = Object.fromEntries(ROLES.map(r => [r.id, r]));
/** The primary library, in roster order. */
export const PRIMARY_ROLES = ROLES.filter(r => r.library === "primary");
export const isPrimary = (id: RoleId) => ROLE[id]?.library === "primary";
export const roleName = (id: RoleId) => ROLE[id]?.name ?? id;
/** "a Sage", "an Eavesdropper": a role name with its article, for the texts the game composes. */
export const aRole = (id: RoleId) => `${/^[AEIOU]/i.test(roleName(id)) ? "an" : "a"} ${roleName(id)}`;
export const TEAM_NAME: Record<Team, string> = { centaur: "Centaur team", werewolf: "Werewolf team", pyre: "Pyre", loner: "Loner (wins alone)" };

/** The step whose `role` look a later step can branch on: the nearest earlier step that looks at a card's role. */
export function condSource(role: RoleDef, stepId: string): StepDef | undefined {
  const steps = role.steps ?? [];
  const at = steps.findIndex(s => s.id === stepId);
  for (let i = at - 1; i >= 0; i--) if (steps[i].effects.some(e => e.kind === "look" && e.reveal === "role")) return steps[i];
  return undefined;
}

/** How many targets a step takes at a table of this shape. */
export const pickCount = (step: StepDef, shape: Shape) => (!step.pick ? 0 : step.pick.wideCenter && shape.center >= step.pick.wideCenter[0] ? step.pick.wideCenter[1] : step.pick.count);

/** The roles a naming step may name, given the deck (the actor's own role excluded from `nightNonPack`). */
export function legalRoles(step: StepDef, deck: RoleId[], actor?: RoleId): RoleId[] {
  if (!step.names) return [];
  const ids = [...new Set(deck)].filter(r => ROLE[r]);
  if (step.names === "deck") return ids;
  return ids.filter(r => r !== actor && ROLE[r].steps && !ROLE[r].tags.includes("pack"));
}

/**
 * The research's leading decks (docs/research/overnight-summary.md, docs/design/library.md), all from the primary
 * library, for 3 centre cards. 8 players is not solved: its deck is the best primary-only candidate (the 8-player
 * session's Pyre Eight with the Hollow Sage in place of the Moonsage, as its own amendment recommends), untested as is.
 */
export const RESEARCH_DECKS: Record<number, RoleId[]> = {
  5: ["werewolf", "werewolf", "phoenix", "lure", "sage", "rustler", "sentry", "centaur"], // Little Pyre
  6: ["werewolf", "werewolf", "phoenix", "lure", "sage", "moonsage", "rustler", "centaur", "pickpocket"], // PY6
  7: ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "rustler", "sentry", "centaur", "pickpocket"], // Pyre Seven (P7 ember; replaced Shadow Court K7, docs/research/results/confirm2.md)
  8: ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "hollowsage", "echo", "sentry", "centaur", "rustler"], // Pyre Eight (Hollow Sage)
};
/** Groups taken out first when a table needs fewer cards than its research deck (the Pyre pair goes together). */
const TRIM: RoleId[][] = [["embercarrier"], ["echo"], ["lure", "phoenix"], ["moonsage"], ["pickpocket"], ["herder", "strayherder"], ["centaur"], ["sentry"]];
/** Groups added in turn when a table needs more (a Herder only with its Stray Herder); a group already in the deck is skipped, except plain Centaurs and Werewolves. */
const FILL: RoleId[][] = [["pickpocket"], ["spooker", "drover"], ["centaur"], ["werewolf"], ["herder", "strayherder"], ["kindler"], ["sentry"], ["mirage"], ["hush"], ["centaur"], ["werewolf"], ["centaur"]];
const REPEATABLE = new Set(["centaur", "werewolf"]);

/** A sensible deck for a table, from the primary library: the research deck for the nearest size, trimmed or filled. */
export function recommendedDeck(players: number, center: number = CENTER_DEFAULT): RoleId[] {
  const need = players + center;
  const deck = [...RESEARCH_DECKS[Math.min(8, Math.max(5, players))]];
  for (const group of TRIM) {
    if (deck.length <= need) break;
    for (const id of group) { const i = deck.lastIndexOf(id); if (i >= 0) deck.splice(i, 1); }
  }
  for (let k = 0; deck.length < need && k < 100; k++) {
    const group = FILL[k % FILL.length];
    if (k < FILL.length && group.some(id => deck.includes(id) && !REPEATABLE.has(id))) continue;
    if (deck.length + group.length <= need) deck.push(...group);
  }
  while (deck.length < need) deck.push("centaur");
  return deck;
}

/** The deck recommended before the card library existed, kept for the simulation stages generated from it. */
export function legacyRecommendedDeck(players: number, center: number = CENTER_DEFAULT): RoleId[] {
  const order = ["werewolf", "werewolf", "sage", "rustler", "centaur", "farrier", "drifter", "sentry", "centaur", "herder", "whisperer", "chiron", "cuckoo", "spooker", "latecomer", "centaur", "tracker", "oxpecker"];
  return order.slice(0, Math.min(order.length, players + center));
}
