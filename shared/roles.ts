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

import { mirrorOf, NIGHT_ACTION, type ActionId } from "./nightActions";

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
export interface Shape { players: number; center: number; deck?: RoleId[]; }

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
  /** The card at `with` changes places with a `role` card lying in the centre right now (one at random if there are several); nothing happens if there is none. */
  | { kind: "swapIn"; with: Ref; role: RoleId }
  /**
   * The actor looks at the card, as it is now, of every other player who was DEALT a card that passes for one of
   * `roles` (the role itself, or a twin that looks as it).
   */
  | { kind: "lookDealt"; roles: RoleId[]; label: string }
  /** The actor learns which other players have looked at or moved a card so far tonight: seats only. */
  | { kind: "learnActive"; label: string }
  /** The actor learns how many other players have looked at the card in front of them so far tonight (a look at its team counts): a number, never who. */
  | { kind: "countLookers"; label: string }
  /** If the card the actor was just shown at this step's pick is on the Centaur team, everyone is shown it at dawn: the seat and the role the actor saw. */
  | { kind: "reveal" }
  /** The actor learns whether their own and each neighbour's card has been moved tonight; with `count`, only how many of the three were. */
  | { kind: "learnMoved"; scope: "selfAndNeighbours"; count?: true }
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
  /** The actor learns whether the two picked cards are on the same team, as each LOOKS to them (a disguise counts as what it shows): yes or no. */
  | { kind: "compare" }
  /** The actor learns which roles were dealt to the centre, not where (the table's Den Census rule says how many). */
  | { kind: "census" }
  /**
   * Corrupts what others see tonight, the victim never told. target card: every look at the picked card shows a wrong
   * role until dawn, and the distortion travels with the card. target viewer: every look the picked PLAYER takes at a
   * centre card shows a wrong role. value chosen: the role the actor names; random: a random other role from the deck
   * (for a card, drawn once when cast; for a viewer, at each look); werewolf: a Werewolf (cards only). The Werewolf team's own looks and counts see the truth.
   */
  | { kind: "distort"; target: "card" | "viewer"; value: "chosen" | "random" | "werewolf" }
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
  /** The step only happens if the actor declined this earlier step. */
  insteadOf?: string;
  /** This step happens only if the named earlier step was done, not declined. */
  onlyAfter?: string;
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
  vote?: { weight?: number; /** If the vote ties for the most, and the holder voted for one of the tied seats, only that seat is eliminated (before Blood Price). */ breaksTie?: boolean; /** Its holder's elimination never counts against the Centaurs under the Blood Price. */ spared?: boolean; protectsTarget?: boolean; takesTargetDown?: boolean; /** Whoever holds it cannot be eliminated: if nobody else has the most votes, the next most voted (2 votes or more) fall instead. */ immune?: boolean; /** If a player holding a Werewolf card votes for the holder, this card becomes a Werewolf before anything is counted. */ turnsWolf?: boolean; /** This weight when the vote goes to a holder of a card with the tag. */ weightAgainst?: { tag: string; weight: number } };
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
  dayPower?: "swap" | "cut" | "compare";
  /** A twin: does what the named role does at night, on another team, in a turn of its own. */
  twinOf?: RoleId;
  /** What a look at this card shows instead of the card itself (a twin that passes for its original). */
  looksAs?: RoleId;
}

const KINDLER_RULE = "You are a Kindler. At night you learn who was dealt the Phoenix and who the other Kindlers are. The Pyre wins if a player holding a Phoenix is eliminated. If no player holds one, it wins if a Kindler falls instead. Beware the Kindler hunt: with nobody on the Werewolf team, the Centaurs win if a Kindler falls and no Phoenix burns.";
const COPY_RULE = "You become a copy of it for the rest of the game: its team, its win rule and its powers. You then act in its turn, and learn what it would learn. You always see the true role, even through a disguise. Copying a copier gives you what it became; if it became nothing, you stay a Centaur. The pack is not told about you. A look at your card still shows your own role, and if your card moves, the copy moves with it.";
const PACK_RULE = "You wake with the pack: you learn which other players were dealt pack cards and, by the table's Den Census, which roles were dealt to the centre (not where).";

export const ROLES: RoleDef[] = [
  // ── Werewolf team: the pack ──
  {
    id: "werewolf", name: "Werewolf", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "scent"],
    card: "Meets the pack. Alone, scents a team.",
    library: "primary",
    blurb: "Knows the pack and the centre's roles. Alone, scents one player's team.",
    rules: `${PACK_RULE} If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Your team wins if no Werewolf is eliminated or, under the Blood Price, if at least as many Centaurs fall as Werewolves.`,
  },
  {
    id: "stalkinghorse", name: "Stalking Horse", team: "werewolf", tags: ["pack"], max: 12, night: ["pack", "scent-stalkinghorse"], decoy: true,
    card: "Knows the pack. Voted out, wolves win.",
    library: "extended",
    blurb: "Wakes with the pack and knows what it knows, but is not a Werewolf. Eliminated, its team wins.",
    rules: `${PACK_RULE} If you are the only pack card dealt to a player, you may also learn which team one player's card is on. You are not a Werewolf: if whoever holds this card is eliminated, the Werewolf team wins, even if a Werewolf falls too.`,
  },
  {
    id: "glamour", name: "Glamour", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "glamour"],
    card: "Disguises one card as any role",
    library: "extended",
    blurb: "A Werewolf who disguises one card as any role until dawn.",
    rules: `You are a Werewolf. ${PACK_RULE} Then choose any card, your own included, and any role in the deck: until dawn every look at that card shows that role, wherever it moves. The Werewolf team's looks and the Herder's count see the truth.`,
  },
  {
    id: "moonthief", name: "Moon-Thief", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack"], dayPower: "swap",
    card: "May swap two players' cards by day",
    library: "extended",
    blurb: "A Werewolf who, under the table's day-swap rule, may secretly queue a swap of two other players' cards, made as the votes lock.",
    rules: `You are a Werewolf. ${PACK_RULE} If the table's "Moon-Thief's day swap" rule is on, the player dealt this card may secretly choose two other players by day: their cards swap as the voting ends, before anything is counted.`,
  },
  {
    id: "tracker", name: "Tracker", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "track"],
    card: "Learns a scout's seat and card",
    library: "extended",
    blurb: "A Werewolf who is also told one Centaur scout's seat and card: a player dealt a Centaur-team card that learns something at night.",
    rules: `You are a Werewolf. ${PACK_RULE} You also learn the seat and the card of one random player dealt a scout: a Centaur-team card that learns something at night.`,
  },
  {
    id: "whisperer", name: "Whisperer", team: "werewolf", tags: [], max: 12,
    card: "Not a Werewolf. Knows every Werewolf.",
    library: "extended",
    blurb: "The plain wolf ally (Werewolf team, not a Werewolf): knows the Werewolves, and has no other power.",
    rules: "You have no other power.",
  },
  {
    id: "forger", name: "Forger", team: "werewolf", tags: [], max: 12, night: ["forge"],
    card: "Not a Werewolf. Forges a Herald's news.",
    library: "extended",
    blurb: "A wolf ally who sees the Herald's proclamation, then forges one of their own.",
    rules: "You see what the Herald proclaimed, if anything. Then choose two centre cards and any role in the deck: at dawn everyone is told that at least one of those cards is that role, exactly as if the Herald had said it.",
  },
  {
    id: "spooker", name: "Spooker", team: "werewolf", tags: [], max: 12, night: ["stampede"],
    card: "Not a Werewolf. Shuffles three cards.",
    library: "primary",
    blurb: "A wolf ally who stampedes three cards around, unseen.",
    rules: "Choose three cards other than your own, from players or the centre. The first moves to the second's place, the second to the third's and the third to the first's. You see none of them.",
  },
  {
    id: "eavesdropper", name: "Eavesdropper", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "listen"],
    card: "Overhears one role's night",
    library: "extended",
    blurb: "A Werewolf who names a role and learns exactly what its holder learned tonight.",
    rules: `You are a Werewolf. ${PACK_RULE} Then name a role in the deck that acts at night outside the pack: you learn everything its holder learned (with two holders, the first clockwise from you). If no player was dealt it, you get a true result as if you had held it, by the table's ghost rule, and are not told so.`,
  },
  {
    id: "biter", name: "Biter", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "bite"],
    card: "Sees a player's card, may bite them",
    library: "extended",
    blurb: "A Werewolf who looks at a player's true card, then may bite them onto the Werewolf team.",
    rules: `You are a Werewolf. ${PACK_RULE} Last of all, look at another player's true card, then choose whether to bite them. Unless their card is on the Werewolf team, they join it at dawn, though not as a Werewolf, and are told (and told your seat, if the table's rule says so).`,
  },
  {
    id: "wisp", name: "Will-o'-Wisp", team: "werewolf", tags: [], max: 12, night: ["wisp"],
    card: "Not a Werewolf. Makes a card look wrong.",
    library: "extended",
    blurb: "A wolf ally who makes one card show a random wrong role to every look tonight.",
    rules: "Choose any card, your own included: until dawn every look at it shows one wrong role, drawn at random from the deck, wherever it moves. The Werewolf team's looks and the Herder's count see the truth.",
  },
  {
    id: "denkeeper", name: "Den Keeper", team: "werewolf", tags: [], max: 12, night: ["den"],
    card: "Not a Werewolf. Sees would-be wolves' cards.",
    library: "extended",
    blurb: "A wolf ally who, after the moves, looks at the cards of everyone who believes they are a Werewolf.",
    rules: "After the cards have moved, you look at the card of every other player who still believes they hold a Werewolf. You see each card as it is now, so you can spot a Werewolf whose card was moved without their knowing.",
  },
  {
    id: "whelp", name: "Whelp", team: "werewolf", tags: [], max: 12, heir: "werewolf",
    card: "Becomes a Werewolf if nobody holds one",
    library: "extended",
    blurb: "A wolf ally; if no player holds a Werewolf card at dawn, its card becomes one.",
    rules: "If no player holds a Werewolf card at dawn, this card becomes a Werewolf for the rest of the game. Its holder is told, and learns what the Den Census tells the pack.",
  },
  {
    id: "mistweaver", name: "Mistweaver", team: "werewolf", tags: [], max: 12, night: ["veil"],
    card: "Not a Werewolf. Rigs centre looks for one.",
    library: "extended",
    blurb: "A wolf ally who makes one player see a role of their choosing in every centre card they look at tonight.",
    rules: "Choose another player and any role in the deck: every centre card they look at tonight shows that role. They are not told.",
  },
  {
    id: "fogbank", name: "Fogbank", team: "werewolf", tags: [], max: 12, night: ["fog"],
    card: "Not a Werewolf. Fogs centre looks for one.",
    library: "extended",
    blurb: "A wolf ally who makes one player see random wrong roles in every centre card they look at tonight.",
    rules: "Choose another player: every centre card they look at tonight shows a wrong role, drawn at random. They are not told.",
  },
  {
    id: "poacher", name: "Poacher", team: "werewolf", tags: [], max: 12, night: ["poach"],
    card: "Not a Werewolf. Must swap, then looks.",
    library: "extended",
    blurb: "A wolf ally who must swap cards with a player, then looks at what they took.",
    rules: "You start on the Werewolf team, but you are not a Werewolf. You must swap cards with another player, then you look at your new card and join its team. They are not told.",
  },
  {
    id: "counterfeiter", name: "Counterfeiter", team: "werewolf", tags: [], max: 12, chat: "forge",
    card: "Not a Werewolf. Forges one sealed message.",
    library: "extended",
    blurb: "A wolf ally who can post one sealed message as if from a sealing role, indistinguishable from the real thing.",
    rules: "Once by day you may post one sealed message as a role in the deck that seals: free text as the Signet, or as the Notary \"at night, at least one of <A>'s and <B>'s cards was a <role>\". It looks exactly like a real one.",
  },
  {
    id: "hush", name: "Hush", team: "werewolf", tags: [], max: 12, dayPower: "cut",
    card: "Not a Werewolf. Cuts one player off.",
    library: "primary",
    blurb: "A wolf ally who can, once, cut a player off for a while, as if their connection dropped.",
    rules: "Once by day you may cut another player off for the table's set time: nothing they send goes through and nothing new reaches them. Everyone sees it as a dropped connection until the results.",
  },
  // ── Centaur team ──
  {
    id: "sage", name: "Sage", team: "centaur", tags: ["seer"], max: 12, night: ["read"],
    card: "Looks at another player's card",
    library: "primary",
    blurb: "Reads one other player's card.",
    rules: "Look at one other player's card.",
  },
  {
    id: "apprentice", name: "Apprentice Sage", team: "centaur", tags: ["seer"], max: 12, night: ["apprentice"],
    card: "Reads a card if the Sage is away",
    library: "extended",
    blurb: "Learns whether a Sage was dealt; if not, reads one other player's card in the Sage's place.",
    rules: "At night you learn whether another player was dealt a Sage, or a card that passes for one. If not, look at one other player's card.",
  },
  {
    id: "centaur", name: "Foal", team: "centaur", tags: [], max: 12, night: ["glance"],
    card: "Looks at one centre card",
    library: "primary",
    blurb: "Looks at one centre card.",
    rules: "Look at one centre card.",
  },
  {
    id: "herald", name: "Herald", team: "centaur", tags: ["seer"], max: 12, night: ["proclaim"],
    card: "Announces a role in two centre cards",
    library: "extended",
    blurb: "Proclaims to everyone that at least one of two centre cards is a certain role. A Forger's proclamation looks the same.",
    rules: "Choose two centre cards. At dawn everyone is told that at least one of them is a certain role: the role of one of the two, picked at random. Nobody is told who proclaimed it, and a Forger's proclamation looks the same.",
  },
  {
    id: "notary", name: "Notary", team: "centaur", tags: ["seer"], max: 12, night: ["attest"], chat: "report",
    card: "Reads two cards, may post a report",
    library: "extended",
    blurb: "Reads two players' cards; once in the day, posts a sealed report that at least one of them was a certain role.",
    rules: "Look at two other players' cards. Once by day you may post a sealed report: \"at night, at least one of <A>'s and <B>'s cards was a <role>\", naming one of the roles you saw. It does not carry your name, and a forged one looks the same.",
  },
  {
    id: "turncoat", name: "Turncoat", team: "centaur", tags: [], max: 12, night: ["turn"],
    card: "Joins the first foe it looks at",
    library: "extended",
    blurb: "Looks at up to two other players' cards, one at a time; the first one it sees that is not on the Centaur team, it becomes (passively).",
    rules: "Look at another player's card. If it is not a Centaur-team card, you become it: its team, its win rule and its vote, but none of its own actions or powers. If it is, you may look at a second card, with the same rule. You become what you are shown, even if it is a disguise. If its group wakes later tonight, you wake with it. If your card moves, the change moves with it.",
  },
  {
    id: "rustler", name: "Rustler", team: "centaur", tags: [], max: 12, night: ["rustle"],
    card: "Peeks at a card, may trade for it",
    library: "primary",
    blurb: "Peeks at a player's card, then decides whether to trade cards with them.",
    rules: "Look at one other player's card. You may then swap your card with it and join its team.",
  },
  {
    id: "farrier", name: "Farrier", team: "centaur", tags: [], max: 12, night: ["shoe"],
    card: "Sees a centre card, may swap it in",
    library: "extended",
    blurb: "Peeks at a centre card, then may shoe themselves or the next seat clockwise with it.",
    rules: "Look at one centre card. You may then swap it with your own card or with the card of the next player clockwise.",
  },
  {
    id: "cutpurse", name: "Cutpurse", team: "centaur", tags: [], max: 12, night: ["steal"],
    card: "May swap with a player, then looks",
    library: "primary",
    blurb: "May swap cards with a player, then looks at the card they took.",
    rules: "You may swap cards with another player. If you do, look at your new card: you are now on its team. They are not told.",
  },
  {
    id: "pickpocket", name: "Pickpocket", team: "centaur", tags: [], max: 12, night: ["lift"],
    card: "Must swap blind with a player",
    library: "primary",
    blurb: "Must swap cards with a player, blind: learns nothing of what they took.",
    rules: "You must swap cards with another player, without looking. You are now on your new card's team.",
  },
  {
    id: "stablemate", name: "Stablemate", team: "centaur", tags: [], max: 12, night: ["jostle"],
    card: "Swaps blind with a neighbour",
    library: "extended",
    blurb: "Must swap cards with the player on their left or right, blind.",
    rules: "You must swap cards with the player on your left or right, without looking. You are now on your new card's team.",
  },
  {
    id: "nomad", name: "Nomad", team: "centaur", tags: [], max: 12, night: ["wander"],
    card: "Swaps blind with a centre card",
    library: "extended",
    blurb: "Must swap their card with a centre card of their choice, blind.",
    rules: "You must swap your card with a centre card, without looking. You are now on your new card's team.",
  },
  {
    id: "ostler", name: "Ostler", team: "centaur", tags: [], max: 12, night: ["stable"],
    card: "May see and give out a centre card",
    library: "primary",
    blurb: "May look at a centre card, but must then swap it with any player's card (their own included).",
    rules: "You may look at one centre card. If you do, you must swap it with a player's card: your own or anyone's. Another player is not told.",
  },
  {
    id: "drifter", name: "Drifter", team: "centaur", tags: [], max: 12, night: ["drift"],
    card: "Swaps with a centre card, then looks",
    library: "extended",
    blurb: "Must swap their card with a centre card, then looks at their new card.",
    rules: "You must swap your card with a centre card, then you look at your new card and join its team.",
  },
  {
    id: "herder", name: "Herder", team: "centaur", tags: ["seer"], max: 12, night: ["count"],
    card: "Counts the wolves in the centre",
    library: "primary",
    blurb: "After the cards have moved, counts the Werewolves in the centre.",
    rules: "After the cards have moved, you learn how many Werewolf cards are in the centre, not which. Disguises do not fool you.",
  },
  {
    id: "outrider", name: "Outrider", team: "centaur", tags: ["seer"], max: 12, night: ["flank"],
    card: "Counts the wolf team beside them",
    library: "extended",
    blurb: "At the end of the night, learns how many of their two neighbours are on the Werewolf team.",
    rules: "At the end of the night you learn how many of your two neighbours are on the Werewolf team, not which. Disguises do not fool you, and a bitten player counts.",
  },
  {
    id: "latecomer", name: "Latecomer", team: "centaur", tags: [], max: 12, night: ["lateswap"],
    card: "Swaps blind with a player, late",
    library: "extended",
    blurb: "Late in the night, must swap cards with a player, blind.",
    rules: "Late in the night, you must swap cards with another player, without looking. You are now on your new card's team.",
  },
  {
    id: "stalwart", name: "Stalwart", team: "centaur", tags: [], max: 12, vote: { immune: true },
    card: "Cannot be eliminated",
    library: "extended",
    blurb: "Whoever holds this card at the vote cannot be eliminated.",
    rules: "Whoever holds this card at the vote cannot be eliminated. Anyone tied with them still falls; if they alone have the most votes, whoever has the next most (at least 2) falls instead.",
  },
  {
    id: "bellwether", name: "Bellwether", team: "centaur", tags: [], max: 12, vote: { breaksTie: true },
    card: "Breaks a tie with their vote",
    library: "extended",
    blurb: "If the vote ties for the most, and whoever holds this card voted for one of the tied seats, only that seat falls.",
    rules: "If the vote ties for the most and whoever holds this card voted for one of the tied players, only that player is eliminated.",
  },
  {
    id: "wrangler", name: "Wrangler", team: "centaur", tags: [], max: 12, night: ["wrangle"],
    card: "May swap two other players' cards, blind",
    library: "primary",
    blurb: "May swap the cards of two other players, seeing neither. Their holders are not told.",
    rules: "You may swap the cards of two other players, without looking. They are not told.",
  },
  {
    id: "matchmaker", name: "Matchmaker", team: "centaur", tags: [], max: 12, night: ["matchmake"],
    card: "Sees a card, may swap it with another's",
    library: "extended",
    blurb: "Looks at another player's card, then may swap it with a third player's card. Neither holder is told.",
    rules: "Look at one other player's card. You may then swap it with a third player's card, without looking at that one. Neither is told.",
  },
  {
    id: "sentry", name: "Sentry", team: "centaur", tags: [], max: 12, night: ["watch"],
    card: "Learns if nearby cards were moved",
    library: "primary",
    blurb: "Near the end of the night, learns whether their own or their neighbours' cards were moved.",
    rules: "Near the end of the night you learn which cards were moved tonight, among your own and your two neighbours'.",
  },
  {
    id: "chiron", name: "Chiron", team: "centaur", tags: [], max: 12,
    card: "Their vote counts twice",
    library: "extended",
    blurb: "Their vote counts twice.",
    rules: "The vote of whoever holds this card counts twice.",
    vote: { weight: 2 },
  },
  {
    id: "signet", name: "Signet", team: "centaur", tags: [], max: 12, chat: "signed",
    card: "May post one sealed message",
    library: "extended",
    blurb: "May post one nameless message sealed \"the Signet\". A forger's seal looks the same.",
    rules: "Once by day you may post a message sealed \"the Signet\". It does not carry your name, and a forged one looks the same.",
  },
  // ── The Pyre: a third team. The Phoenix must burn (be eliminated) for its Kindlers to win. ──
  {
    id: "phoenix", name: "Phoenix", team: "pyre", tags: ["phoenix"], max: 12, night: ["kin"],
    card: "If eliminated, the Pyre wins",
    library: "primary",
    blurb: "The Pyre's sacrifice: the Pyre wins if whoever holds this card is eliminated.",
    rules: "The Pyre wins if whoever holds this card is eliminated. The Kindlers know who was dealt it, but you do not know them (unless the table's \"Phoenix knows its kin\" rule is on).",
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
    rules: `${KINDLER_RULE} You also choose any card and any role in the deck: until dawn every look at that card shows that role, wherever it moves (the Werewolf team sees the truth). If the table's "The Lure follows the ember" rule is on, you act after the Ember-Carrier and see which two seats it swapped.`,
  },
  {
    id: "falsewitness", name: "False Witness", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"], chat: "forge",
    card: "Kindler who may forge a sealed message",
    library: "extended",
    blurb: "A Kindler who can post one forged seal, e.g. a Notary's report naming the Phoenix as a Werewolf.",
    rules: `${KINDLER_RULE} Once by day you may post one sealed message as a role in the deck that seals: free text as the Signet, or as the Notary "at night, at least one of <A>'s and <B>'s cards was a <role>". It looks exactly like a real one.`,
  },
  {
    id: "embercarrier", name: "Ember-Carrier", team: "pyre", tags: ["kindler"], max: 12, night: ["brood", "carry"],
    card: "Kindler who swaps two players' cards",
    library: "primary",
    blurb: "A Kindler who must blindly swap two other players' cards.",
    rules: `${KINDLER_RULE} You must also swap the cards of two other players, without looking. Nobody is told.`,
  },
  {
    id: "heavyhand", name: "Heavy Hand", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"], vote: { weight: 2 },
    card: "Kindler whose vote counts twice",
    library: "extended",
    blurb: "A Kindler whose vote counts double.",
    rules: `${KINDLER_RULE} The vote of whoever holds this card counts twice.`,
  },
  {
    id: "heir", name: "Heir", team: "pyre", tags: ["kindler"], max: 12, night: ["brood"], heir: "phoenix",
    card: "Kindler who becomes the Phoenix if none",
    library: "extended",
    blurb: "A Kindler whose card becomes a Phoenix if no player holds one at dawn.",
    rules: `${KINDLER_RULE} If no player holds a Phoenix at dawn, this card becomes one, and its holder is told.`,
  },
  // ── Loners: each wins by its own rule, alongside whatever team wins. ──
  {
    id: "cuckoo", name: "Cuckoo", team: "loner", tags: [], max: 12, night: ["egg"], win: "markEliminated",
    card: "Eggs a player. Wins if they fall.",
    library: "extended",
    blurb: "A loner: looks at a card, then lays its egg on a player; wins if the egged player is eliminated.",
    rules: "Look at one other player's card, then lay your egg on another player. At dawn everyone sees who has the egg, not who laid it. Whoever holds this card wins if the egg's player is eliminated and they are not, whatever team wins.",
  },
  {
    id: "oxpecker", name: "Oxpecker", team: "loner", tags: [], max: 12, night: ["bond"], win: "markWins",
    card: "Bonds to a player. Wins with them.",
    library: "extended",
    blurb: "A loner: looks at a player's card and bonds to them; wins exactly when they win.",
    rules: "Late in the night, look at one other player's card and bond to that player. Whoever holds this card wins exactly when that player wins.",
  },
  {
    id: "oldnag", name: "Old Nag", team: "loner", tags: [], max: 12, win: "eliminated",
    card: "Wins if voted out",
    library: "extended",
    blurb: "A loner who does nothing at night and wins only if whoever holds this card is eliminated.",
    rules: "Whoever holds this card wins if they are eliminated, whatever team wins. The elimination counts for neither side.",
  },
  {
    id: "gadfly", name: "Gadfly", team: "loner", tags: [], max: 12, night: ["glance-gadfly"], win: "drawsVotes",
    card: "Wins if voted for, but survives",
    library: "extended",
    blurb: "A loner who looks at one centre card, and wins if at least two players vote for its holder but the holder is not eliminated.",
    rules: "Look at one centre card. Whoever holds this card wins if at least two players vote for them and they are not eliminated, whatever team wins.",
  },
  // ── Copiers: become another role for the rest of the game. ──
  {
    id: "gleaner", name: "Gleaner", team: "centaur", tags: [], max: 12, night: ["glean"],
    card: "Becomes a role from the centre",
    library: "extended",
    blurb: "Wakes first, looks at a centre card and becomes that role for the rest of the game.",
    rules: `You wake first. Look at one centre card. ${COPY_RULE}`,
  },
  {
    id: "echo", name: "Echo", team: "centaur", tags: [], max: 12, night: ["echo"],
    card: "Becomes another player's role",
    library: "primary",
    blurb: "Wakes first, looks at another player's card and becomes that role for the rest of the game.",
    rules: `You wake first. Look at another player's card. ${COPY_RULE}`,
  },
];

/**
 * Shadow twins: an enemy-team card that does the SAME at night as a Centaur original, in a turn of its own (by default right after the
 * original's, see MIRRORS in shared/nightActions.ts). Its holder can truthfully describe the original's action. `looksAs`:
 * whether a look at it shows the original (it passes) or the twin itself. `wolf`: whether it counts as a Werewolf.
 */
const TWINS: { id: RoleId; name: string; of: RoleId; team: Team; wolf: boolean; passes: boolean; library: Library; card: string; blurb: string }[] = [
  { id: "moonsage", name: "Moonsage", of: "sage", team: "werewolf", wolf: false, passes: true, library: "primary", card: "Not a Werewolf. Reads, passes as Sage.", blurb: "A wolf ally who reads a card exactly as the Sage does, and looks like a Sage." },
  { id: "duncentaur", name: "Dun Foal", of: "centaur", team: "werewolf", wolf: true, passes: false, library: "extended", card: "Werewolf who looks at a centre card", blurb: "A Werewolf outside the pack who looks at a centre card, as the Foal does." },
  { id: "paleherald", name: "Pale Herald", of: "herald", team: "werewolf", wolf: false, passes: true, library: "extended", card: "Not a Werewolf. Proclaims, passes as Herald.", blurb: "A wolf ally who proclaims exactly as the Herald does, and looks like a Herald." },
  { id: "duskrustler", name: "Dusk Rustler", of: "rustler", team: "werewolf", wolf: true, passes: false, library: "extended", card: "Werewolf who peeks, may trade", blurb: "A Werewolf outside the pack who peeks and may trade, as the Rustler does." },
  { id: "hollowsage", name: "Hollow Sage", of: "sage", team: "werewolf", wolf: true, passes: true, library: "primary", card: "A Werewolf: reads, passes as Sage.", blurb: "A Werewolf outside the pack who reads a card exactly as the Sage does, and looks like a Sage." },
  { id: "strayherder", name: "Stray Herder", of: "herder", team: "werewolf", wolf: false, passes: true, library: "primary", card: "Not a Werewolf. Counts, passes as Herder.", blurb: "A wolf ally who counts the centre's wolves as the Herder does, and looks like a Herder." },
  { id: "horsethief", name: "Horse Thief", of: "wrangler", team: "werewolf", wolf: false, passes: true, library: "extended", card: "Not a Werewolf. Swaps, passes as Wrangler.", blurb: "A wolf ally who may swap two other players' cards exactly as the Wrangler does, and looks like a Wrangler." },
  { id: "strayoutrider", name: "Stray Outrider", of: "outrider", team: "werewolf", wolf: false, passes: true, library: "extended", card: "Not a Werewolf. Counts, passes as Outrider.", blurb: "A wolf ally who counts the Werewolf team beside it as the Outrider does, and looks like an Outrider." },
];
/** A rule quoted after a colon. */
const lowerFirst = (x: string) => x[0].toLowerCase() + x.slice(1);
for (const t of TWINS) {
  const o = ROLES.find(r => r.id === t.of)!;
  ROLES.push({
    id: t.id, name: t.name, team: t.team, tags: t.wolf ? ["wolf"] : [], max: 12, night: o.night?.map(a => mirrorOf(a, t.id)), twinOf: o.id, ...(t.passes ? { looksAs: o.id } : {}), library: t.library, card: t.card, blurb: t.blurb,
    rules: `${t.wolf ? "You are a Werewolf, but not of the pack: you and the pack are not told about each other. " : ""}At night you do exactly what the ${o.name} does: ${lowerFirst(o.rules)} ${t.passes ? `Every look at your card shows ${/^[AEIOU]/.test(o.name) ? "an" : "a"} ${o.name}, except the Werewolf team's.` : `A look at your card shows the ${t.name}.`}`,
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
      rules: `You are a Werewolf. ${PACK_RULE} Then choose any card but your own, and any role in the deck: until dawn every look at that card shows that role, wherever it moves. The Werewolf team's looks and the Herder's count see the truth.`,
    },
    {
      id: "greyherder", name: "Grey Herder", team: "werewolf", tags: ["pack"], max: 12, night: ["pack", ...herder.night!.map(a => mirrorOf(a, "greyherder"))], twinOf: "herder", looksAs: "herder",
      card: "Not a Werewolf. Knows pack, counts wolves.",
      library: "extended",
      blurb: "A Stray Herder (Werewolf team, not a Werewolf) that wakes with the pack: it knows the pack and the census, and the pack knows it.",
      rules: `You are on the Werewolf team, but not a Werewolf. ${PACK_RULE} You also do exactly what the Herder does: ${lowerFirst(herder.rules)} Every look at your card shows a Herder, except the Werewolf team's.`,
    },
  );
}

/**
 * Characters added so that every One Night Ultimate Werewolf role has an equivalent here (shared/onu.ts maps the names).
 * All extended library: none has been balance-tested.
 */
ROLES.push(
  {
    id: "sire", name: "Sire", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "sire"],
    card: "Makes a player a Werewolf, unseen",
    library: "extended",
    blurb: "A Werewolf who swaps another player's card with a Werewolf card from the centre. That player is not told.",
    rules: `You are a Werewolf. ${PACK_RULE} If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Then you must swap another player's card with a Werewolf card from the centre; they are not told. With a Sire in the deck, at least one Werewolf card is always dealt to the centre.`,
  },
  {
    id: "keeneye", name: "Keen-Eye", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "pry"],
    card: "A Werewolf who may see a player's card",
    library: "extended",
    blurb: "A Werewolf who may look at another player's card.",
    rules: `You are a Werewolf. ${PACK_RULE} If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Then you may look at another player's card.`,
  },
  {
    id: "sleeper", name: "Sleeper", team: "werewolf", tags: ["wolf", "pack"], max: 12,
    card: "The pack knows it. It knows nobody.",
    library: "extended",
    blurb: "A Werewolf who sleeps while the pack wakes: the pack learns who it is, but it learns nothing.",
    rules: "You are a Werewolf, but you sleep through the night. The pack learns that you are one of them; you do not learn who they are.",
  },
  {
    id: "yokemate", name: "Yokemate", team: "centaur", tags: ["yoke"], max: 12, night: ["yoke"],
    card: "Yokemates know each other",
    library: "extended",
    blurb: "Learns which other players were dealt a Yokemate.",
    rules: "You learn which other players were dealt a Yokemate, if any.",
  },
  {
    id: "stargazer", name: "Stargazer", team: "centaur", tags: ["seer"], max: 12, night: ["stargaze"],
    card: "Sees a player's card or two centre cards",
    library: "extended",
    blurb: "Looks at another player's card, or at two centre cards.",
    rules: "Look at another player's card, or at two centre cards.",
  },
  {
    id: "dewreader", name: "Dewreader", team: "centaur", tags: ["seer"], max: 12, night: ["dew"],
    card: "Learns who looked at or moved cards",
    library: "extended",
    blurb: "At the end of the night, learns which players looked at or moved a card.",
    rules: "At the end of the night, you learn which other players looked at a card or moved one tonight: who, not what they did.",
  },
  {
    id: "brumby", name: "Brumby", team: "centaur", tags: [], max: 12, night: ["bolt"],
    card: "May swap any two players' cards, blind",
    library: "extended",
    blurb: "May swap any two players' cards, their own included, without looking.",
    rules: "You may swap any two players' cards, your own included, without looking. They are not told. If you move your own card, you are now on your new card's team.",
  },
  {
    id: "nightmare", name: "Night Mare", team: "centaur", tags: [], max: 12, night: ["wake"],
    card: "Sees its own card at night's end",
    library: "extended",
    blurb: "At the end of the night, looks at their own card.",
    rules: "At the end of the night, you look at your own card, which may have changed. You are on its team.",
  },
  {
    id: "daymare", name: "Day Mare", team: "centaur", tags: ["seer"], max: 12, dayPower: "compare",
    card: "By day, compares two players' teams",
    library: "extended",
    blurb: "Once during the discussion, learns whether two other players' cards are on the same team.",
    rules: "Once during the discussion, choose two other players. You learn whether their cards are on the same team, but not which.",
  },
  {
    id: "groom", name: "Groom", team: "centaur", tags: [], max: 12, night: ["tend"],
    card: "Sees the seers' cards at night's end",
    library: "extended",
    blurb: "At the end of the night, looks at the card of every player dealt a Stargazer, a Sage, an Apprentice Sage or a Foal.",
    rules: "At the end of the night, you look at the card of every other player who was dealt a Stargazer, a Sage, an Apprentice Sage or a Foal, or a card that passes for one. You see each card as it is then.",
  },
  {
    id: "torchbearer", name: "Torchbearer", team: "centaur", tags: ["seer"], max: 12, night: ["unmask"],
    card: "Reveals a Centaur's card to everyone",
    library: "extended",
    blurb: "May look at another player's card; if it is on the Centaur team, everyone is shown it at dawn.",
    rules: "At the end of the night, you may look at another player's card. If you see a Centaur-team card, everyone is shown it at dawn; otherwise only you know. A disguise fools you, and so everyone.",
  },
  {
    id: "yearling", name: "Yearling", team: "centaur", tags: [], max: 12,
    card: "Has no power at all",
    library: "extended",
    blurb: "A Centaur with no power.",
    rules: "You have no power. Find the Werewolves by talking, and vote.",
  },
  {
    id: "mule", name: "Mule", team: "centaur", tags: [], max: 12, vote: { takesTargetDown: true },
    card: "If eliminated, takes their target too",
    library: "extended",
    blurb: "If whoever holds this card is eliminated, so is the player they voted for.",
    rules: "If whoever holds this card is eliminated, the player they voted for is eliminated too. If that player is a Werewolf, the Mule's own fall does not count towards the Blood Price.",
  },
  {
    id: "warder", name: "Warder", team: "centaur", tags: [], max: 12, vote: { protectsTarget: true },
    card: "Whoever they vote for is safe",
    library: "extended",
    blurb: "The player that this card's holder votes for cannot be eliminated.",
    rules: "The player that this card's holder votes for cannot be eliminated. If that player has the most votes, whoever has the next most (at least 2) falls instead.",
  },
  {
    id: "moonstruck", name: "Moonstruck", team: "centaur", tags: [], max: 12, vote: { turnsWolf: true },
    card: "A Werewolf's vote makes it a Werewolf",
    library: "extended",
    blurb: "If a player holding a Werewolf card votes for this card's holder, it becomes a Werewolf.",
    rules: "If any player holding a Werewolf card votes for whoever holds this card, it becomes a Werewolf before the votes are counted: its holder is on the Werewolf team, and counts as a Werewolf if eliminated. Otherwise it stays a Centaur-team card.",
  },
);

/**
 * Research additions (players-5 session): Centaur-team twins of Werewolf-team originals. Same steps,
 * so a true description of the original's night no longer proves its team.
 */
{
  ROLES.push({
    id: "drover", name: "Drover", team: "centaur", tags: [], max: 12, night: ["stampede-drover"], twinOf: "spooker",
    card: "Centaur who shuffles three cards, unseen",
    library: "primary",
    blurb: "A Centaur who stampedes three cards, exactly as the Spooker does.",
    rules: "At night you do exactly what the Spooker does: choose three cards other than your own, from players or the centre. The first moves to the second's place, the second to the third's and the third to the first's. You see none of them. You are on the Centaur team.",
  });
}

/** The 24 Dec 2026 additions (docs/research/roster-candidates.md section 18): evidence for talk to find. */
ROLES.push(
  {
    id: "blinkered", name: "Blinkered Sage", team: "werewolf", tags: [], max: 12, looksAs: "sage",
    card: "Not a Werewolf. Blind, passes as Sage.",
    library: "extended",
    blurb: "A wolf ally who looks like a Sage but reads no card, so it must invent what it saw.",
    rules: "You look like a Sage but read no card: every look at your card shows a Sage, except the Werewolf team's.",
  },
  {
    id: "showpony", name: "Show Pony", team: "centaur", tags: ["seer"], max: 12, night: ["preen"],
    card: "Counts the players who looked at it",
    library: "extended",
    blurb: "Learns how many other players looked at the card in front of it tonight.",
    rules: "At the end of the night, you learn how many other players looked at the card in front of you tonight.",
  },
);

/** The 23 Dec 2026 additions (docs/research/roster-candidates.md section 9): chosen for effect per word of rules. */
ROLES.push(
  {
    id: "palefoal", name: "Pale Foal", team: "werewolf", tags: ["wolf", "pack"], max: 12, night: ["pack", "scent-palefoal"], looksAs: "centaur",
    card: "A Werewolf that looks like a Foal",
    library: "primary",
    blurb: "A Werewolf of the pack who looks like a Foal to every look.",
    rules: `You are a Werewolf. ${PACK_RULE} If you are the only pack card dealt to a player, you may also learn which team one player's card is on. Every look at your card shows a Foal, except the Werewolf team's.`,
  },
  {
    id: "assayer", name: "Assayer", team: "centaur", tags: ["seer"], max: 12, night: ["compare"],
    card: "Learns if two players share a team",
    library: "primary",
    blurb: "Chooses two other players and learns whether their cards are on the same team.",
    rules: "Choose two other players. You learn whether their cards are on the same team, but not which. A disguised card counts as what it looks like.",
  },
  {
    id: "scapegoat", name: "Scapegoat", team: "centaur", tags: [], max: 12, vote: { spared: true },
    card: "Falls without a Blood Price",
    library: "extended",
    blurb: "If this card's holder is eliminated, it does not count against the Centaurs.",
    rules: "Eliminating whoever holds this card never counts against the Centaurs under the Blood Price. They still need a Werewolf to fall.",
  },
  {
    id: "picket", name: "Picket", team: "centaur", tags: [], max: 12, night: ["picket"],
    card: "Counts nearby cards that moved",
    library: "extended",
    blurb: "Near the end of the night, learns how many cards moved among their own and their neighbours'.",
    rules: "Near the end of the night you learn how many cards were moved tonight among your own and your two neighbours', but not which.",
  },
  {
    id: "brander", name: "Brander", team: "pyre", tags: ["kindler"], max: 12, night: ["brood", "brand"],
    card: "Kindler who brands a card as a Werewolf",
    library: "extended",
    blurb: "A Kindler who makes one card look like a Werewolf tonight.",
    rules: `${KINDLER_RULE} You also choose any card: until dawn it looks like a Werewolf, wherever it moves (the Werewolf team sees the truth).`,
  },
  {
    id: "stoker", name: "Stoker", team: "pyre", tags: ["kindler"], max: 12, night: ["brood", "stoke"],
    card: "Kindler who gives a player the Phoenix",
    library: "extended",
    blurb: "A Kindler who, if a Phoenix lies in the centre, swaps it with another player's card.",
    rules: `${KINDLER_RULE} If a Phoenix lies in the centre, you must swap it with another player's card. They are not told.`,
  },
  {
    id: "firefly", name: "Firefly", team: "pyre", tags: [], max: 12, night: ["glance-firefly"], twinOf: "centaur",
    card: "Wins if the Phoenix burns. Must find it.",
    library: "extended",
    blurb: "A Pyre card that looks at a centre card as the Foal does, and does not know who the Phoenix is.",
    rules: "Look at one centre card. The Pyre wins if a player holding a Phoenix is eliminated, but you do not know who that is. You and the Kindlers are not told about each other. For every other rule you are a Kindler.",
  },
);

/**
 * Wolf allies (Werewolf team, no `wolf` tag, not a decoy): how their elimination counts, said the same way on every
 * such card. Mirrors shared/engine.ts `resolveVote` (its `allies` and stand-ins).
 */
export const ALLY_COUNT = "Eliminating this card's holder counts for neither side (but if no player holds a Werewolf card, everyone on the Werewolf team counts as a Werewolf).";
export const isWolfAlly = (r: Pick<RoleDef, "team" | "tags" | "decoy">) => r.team === "werewolf" && !r.tags.includes("wolf") && !r.decoy;
/**
 * Wolf allies know who the Werewolves are (the owner's rule, 23 Dec 2026): every one outside the pack performs the group
 * action `allies` before its own. Given here, once, so a new ally cannot be written without it. The exception is the
 * Poacher: it must trade its card away and usually ends the night on another team, which would carry the Werewolves'
 * seats straight to the Centaurs.
 */
export const ALLY_KNOWS = "You are a wolf ally: on the Werewolf team, but not a Werewolf. At night you learn which players were dealt Werewolf cards; they are not told about you.";
export const knowsWolves = (r: Pick<RoleDef, "id" | "team" | "tags" | "decoy">) => isWolfAlly(r) && !r.tags.includes("pack") && r.id !== "poacher";
for (const r of ROLES) if (knowsWolves(r)) { r.night = ["allies", ...(r.night ?? [])]; r.rules = `${ALLY_KNOWS} ${r.rules}`; }
for (const r of ROLES) if (isWolfAlly(r)) r.rules = `${r.rules} ${ALLY_COUNT}`;

// A role's script is derived from the actions it references, once, here: nothing above writes `steps`.
for (const r of ROLES) if (r.night?.length) r.steps = r.night.flatMap(a => NIGHT_ACTION[a].steps);
/** Effects by which a card learns something at night. */
export const LEARNING_EFFECTS: Effect["kind"][] = ["look", "lookBelievers", "learnSeats", "lookDealt", "learnActive", "countLookers", "followSwaps", "learnMoved", "count", "countNeighbours", "learnDealt", "compare", "census", "witness"];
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
  5: ["werewolf", "palefoal", "phoenix", "lure", "sage", "rustler", "centaur", "centaur"], // Two-Foal Pale Pyre (DF5; replaced Little Pyre, docs/research/results/gbo1.md)
  6: ["werewolf", "werewolf", "phoenix", "lure", "sage", "moonsage", "rustler", "centaur", "pickpocket"], // PY6
  7: ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "rustler", "sentry", "centaur", "pickpocket"], // Pyre Seven (P7 ember; replaced Shadow Court K7, docs/research/results/confirm2.md)
  8: ["werewolf", "werewolf", "phoenix", "lure", "embercarrier", "sage", "hollowsage", "echo", "sentry", "centaur", "rustler"], // Pyre Eight (Hollow Sage)
};
/** Other decks that did well in the balance research, by table size: also built in, beside the one that size starts with. */
export const MORE_DECKS: { players: number; slug: string; name: string; about: string; deck: RoleId[] }[] = [
  { players: 6, slug: "assayer-six", name: "Assayer Six", about: "Pyre Six with an Assayer in place of the Pickpocket. Closer to even in testing, though the Werewolves still lead.",
    deck: ["werewolf", "werewolf", "phoenix", "lure", "sage", "moonsage", "rustler", "centaur", "assayer"] }, // AS6 (docs/research/results/gbo2.md)
];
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
