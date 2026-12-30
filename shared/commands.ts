/**
 * The command registry: every operation a person (or, later, an assistant over MCP) can perform, declared once.
 *
 *  - the server runs every `runs: "server"` command through ONE Convex mutation (convex/commands.ts `run`), which
 *    checks `availability` and validates `params` from this file before calling the handler;
 *  - the command palette lists exactly these entries, dimming the ones `availability` rejects, with its reason;
 *  - buttons use `useCommand(id)`, so a button is enabled exactly when the palette row and the server agree it is;
 *  - `toolDefinitions(grant)` turns the same entries into the MCP tools convex/mcp.ts serves to connected assistants.
 *
 * Nothing here imports Convex or React.
 */
import { z } from "zod";
import { deckProblem } from "./engine";
import { CENTER_DEFAULT, CENTER_MAX, CENTER_MIN, ROLE, ROLES, type RoleId } from "./roles";
import { PRESET_LIMITS } from "./presets";
import { AI_MAX_SEATS } from "./ai";
import { DEFAULT_RULES, RULE_DEFS, ruleValueProblem, type Rules } from "./settings";
import { TURN_ACTIONS, type ActionId } from "./nightActions";
import { mustDealProblem, type MustDeal } from "./mustDeal";
import { canUnpack, entryAction, moveInOrder, nightOrderProblem, nightSchedule, unpackInOrder } from "./nightOrder";
import { TOKENS_PER_SEAT, tokenPlace, tokenProblem } from "./suspicions";

export type Phase = "home" | "lobby" | "night" | "day" | "vote" | "ended";
export type Caller = "anyone" | "member" | "seated" | "host";
export type Group = "play" | "talk" | "room" | "setup" | "connect" | "view" | "help";
/** The surfaces generated from the registry besides the server itself and the app's buttons. */
export type Surface = "palette" | "mcp";
/**
 * Assistants over MCP (docs/auth.md, "Assistants"). A connection belongs to a person's ACCOUNT, not to a seat. What it
 * may do outside any room is a set of account permissions, one per kind of account operation, chosen by the person
 * when they connect it. Everything inside a room needs a GRANT: a code the person hands over for one room and a chosen
 * set of room permissions, through the grant_request tool and the site's grant page. The code works only for that
 * room, that seat, that connection and those permissions, until it expires or is revoked.
 */
export type AccountScope = "rooms:list" | "rooms:create" | "rooms:join" | "presets:read" | "presets:write" | "grants:request";
export const ACCOUNT_SCOPES: Record<AccountScope, { label: string; detail: string }> = {
  "grants:request": { label: "Ask for access to a table", detail: "It can ask you, on this site, for a grant to one of your tables. It does nothing in a room until you approve a grant for that room." },
  "rooms:list": { label: "See which tables you sit at", detail: "Their codes, your name there, the phase and the number of players." },
  "rooms:create": { label: "Open new tables", detail: "It can open a table with you as host." },
  "rooms:join": { label: "Join tables by code", detail: "It can sit you down at a table whose code it has." },
  "presets:read": { label: "Read your presets", detail: "List and export your saved setups." },
  "presets:write": { label: "Change your presets", detail: "Import, save, rename, copy and delete your saved setups." },
};
export const SCOPE_ORDER = Object.keys(ACCOUNT_SCOPES) as AccountScope[];
export const isAccountScope = (s: string): s is AccountScope => s in ACCOUNT_SCOPES;

/** What a grant lets an assistant do at one table. `view` comes with every grant. */
export type RoomPermission = "view" | "play" | "chat" | "host";
export const ROOM_PERMISSIONS: Record<RoomPermission, { label: string; detail: string }> = {
  view: { label: "See the table", detail: "What you see: your card, what you learned, the players, the chat. Every grant includes it." },
  play: { label: "Play for you", detail: "Write your night rules, vote, use your day powers, sit out or leave." },
  chat: { label: "Talk for you", detail: "Post in the table chat as you, including signed and sealed messages." },
  host: { label: "Run the table", detail: "What the host does: the deck, rules, timers, presets, starting and ending games. Only if you are the host." },
};
export const PERMISSION_ORDER = Object.keys(ROOM_PERMISSIONS) as RoomPermission[];
export const isRoomPermission = (s: string): s is RoomPermission => s in ROOM_PERMISSIONS;
/** How long a grant may last, in hours: the person picks one on the grant page. */
export const GRANT_HOURS = [1, 8, 24, 168] as const;
export const GRANT_HOURS_DEFAULT = 24;
export type Effect = "read" | "write" | "destructive";
/** none: runs at once. inline: the palette asks for a second Enter and names the consequence. */
export type Confirm = "none" | "inline";

/** Everything availability depends on. The client builds it from its room subscription, the server from the room. */
export interface CommandContext {
  phase: Phase;
  member: boolean;
  /** Holds a seat in the game in view (a member who joined mid-game watches, unseated). */
  seated: boolean;
  host: boolean;
  players: number;
  /** How many cards the centre holds at this table. */
  center: number;
  deck: RoleId[];
  /** Night: the ids of the viewer's own steps that still take a decision. */
  openSteps: string[];
  /** Night, copiers: the role the viewer copied and may write rules for (empty before the copy, and for a copy with no night action). */
  adoptOpen: RoleId[];
  voted: boolean;
  /** The unused once-per-game chat power of the card the viewer was dealt, if any. */
  chatPower: "signed" | "unsigned" | "report" | "forge" | null;
  /** The unused day power of the card the viewer was dealt, if any (the Moon-Thief's swap, the Hush's cut, the Day Mare's question). */
  dayPower: "swap" | "cut" | "compare" | null;
  /** Day: the viewer has said they are ready to vote. */
  ready: boolean;
  /** The viewer has a day swap queued. */
  swapQueued: boolean;
  /** A play-test table: chosen when the room was created, shown to everyone, and the only kind where the deal can be fixed. */
  playtest: boolean;
  /** The table's rule settings. */
  rules: Rules;
  /** The table's own night order (action ids), or null when the night runs in the default order. */
  nightOrder: ActionId[] | null;
  /** The table's required cards by team (shared/mustDeal.ts), or null when none are set. */
  mustDeal: MustDeal | null;
  /** Video and audio are set up on this server (LiveKit). Without it the video commands are not offered at all. */
  media: boolean;
  /** Who answers AI players' turns at this table: the server (an API key is set) or a connected runner; null: nobody can. */
  aiDriver: "server" | "external" | null;
  /** AI players seated in the room. */
  aiSeats: number;
  /** The viewer sits out the next games (watches instead of taking a seat). */
  sittingOut: boolean;
}
export const HOME_CONTEXT: CommandContext = { phase: "home", member: false, seated: false, host: false, players: 0, center: CENTER_DEFAULT, deck: [], openSteps: [], adoptOpen: [], voted: false, chatPower: null, dayPower: null, ready: false, swapQueued: false, aiDriver: null, aiSeats: 0, sittingOut: false, playtest: false, rules: DEFAULT_RULES, nightOrder: null, mustDeal: null, media: false };

export type Availability = { ok: true } | { ok: false; reason: string; hidden?: boolean };
const OK: Availability = { ok: true };
const no = (reason: string, hidden = false): Availability => ({ ok: false, reason, hidden });

export interface CommandDef<P extends z.ZodObject = z.ZodObject> {
  /** `namespace.verb`. */
  id: string;
  /** Verb first, for a person: "Start the game". */
  title: string;
  /** For a model: what it does, when to use it, what comes back. */
  description: string;
  /** For a person, one sentence. */
  tooltip: string;
  /** Palette search aliases. */
  keywords: string[];
  group: Group;
  params: P;
  /** The phases it is offered in. */
  contexts: Phase[];
  caller: Caller;
  effect: Effect;
  confirm: Confirm;
  /** server: the Convex `run` mutation. client: a view operation on this person's own layout. */
  runs: "server" | "client";
  shortcut?: string;
  /** Why it is not offered in a phase it leaves out, where the general "Only …" would not say. Such rows are dimmed, not hidden. */
  contextReasons?: Partial<Record<Phase, string>>;
  /**
   * Surfaces it is left off, and why. `consent`: authorising an assistant must be a person's own click. `personal`: it
   * changes something of the person's own that outlives the room (their saved presets), which a room-scoped grant does not cover.
   */
  surfaces?: { except: Surface[]; because: "consent" | "shown" | "agent" | "personal" };
  /**
   * An account command: it runs outside any room, for the signed-in person (or, over MCP, for the account a connection
   * belongs to). The app may call it from any page; the room in view, if any, plays no part.
   */
  account?: boolean;
  /** Over MCP, the account permission it needs: alone for an account command, besides the room grant for a room command. */
  mcpScope?: AccountScope;
  /** Over MCP, the room permission its grant needs, where the rule (`roomPermissionOf`) would pick another. */
  grantPermission?: RoomPermission;
  /** Over MCP, a room command that also runs without a grant, as an account operation (`mcpScope`, if any, applies then). */
  grantOptional?: boolean;
  /** Arguments that are a seat number: the palette and the MCP description pair them with names. */
  seatArgs?: string[];
  /**
   * Whether running it produces a signal other players can perceive in real time (a chat line, a ready or "has voted"
   * mark, presence, and later typing, reactions, video, audio). Required on every command: the dispatcher enforces
   * seat effects that silence a player (convex/presence.ts) from this one property, so a new command cannot forget.
   */
  perceivable: boolean;
  /** Checks beyond phase and caller. Pure. */
  available?(ctx: CommandContext, args?: Record<string, unknown>): Availability;
}

const define = <P extends z.ZodObject>(c: CommandDef<P>): CommandDef<P> => c;
const none = z.object({}).strict();
const roleId = z.enum(ROLES.map(r => r.id) as [string, ...string[]]).describe("A role id, e.g. \"werewolf\".");
const slot = z.object({ k: z.enum(["p", "c"]).describe("p: a player's seat. c: a centre card."), i: z.number().int().min(0).max(63).describe("The seat number (from 0), or the centre card's index (from 0).") }).strict();
const seatNo = (what: string) => z.number().int().min(0).max(63).describe(`${what}: a seat number from the room view's players list (seats count from 0).`);
const centreNo = (what: string) => z.number().int().min(0).max(CENTER_MAX - 1).describe(`${what}: its index, counted from 0 ("Centre 1" is 0).`);
const variable = z.string().min(3).max(60).describe("The id of a variable the step lists in canUse, e.g. \"gather.phoenix\".");
const varRef = z.object({ var: variable, except: variable.optional().describe("Targets only: leave out the cards this other variable holds."), nearest: z.literal(true).optional().describe("Targets only: if it holds several, take the first clockwise from you, not one at random.") }).strict();
const target = z.union([slot, varRef]).describe("A slot from legalTargets, or { \"var\": <id> }: a card you will have learned of by then.");
const roleChoice = z.union([roleId, varRef]).describe("A role from legalRoles, or { \"var\": <id> }: a role you will have learned by then.");
const decision = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("pick"), targets: z.array(target).max(4).describe("Exactly targetsNeeded targets. Empty with \"random\"."), random: z.object({ avoid: z.array(z.string().max(60)).max(6).describe("What to leave out where possible. known: the seats you are told of tonight (your pack, your fellow Kindlers). seen: cards you have already looked at tonight. Or the id of a variable that holds cards.") }).strict().optional().describe("A target rule: draw the targets at random among the legal ones when your action resolves."), role: roleChoice.optional().describe("Only at a step that also names a role (legalRoles): the role to name.") }).strict(),
  z.object({ kind: z.literal("name"), role: roleChoice }).strict(),
  z.object({ kind: z.literal("do") }).strict(),
  z.object({ kind: z.literal("skip") }).strict(),
]);
const cond = z.union([
  z.object({ var: variable, some: z.boolean().describe("true: it holds at least one; false: none.") }).strict(),
  z.object({ var: variable, has: target.describe("This card, or any card of another variable, is among its cards.") }).strict(),
  z.object({ var: variable, roles: z.array(roleId).min(1).describe("It holds any of these roles.") }).strict(),
  z.object({ var: variable, teams: z.array(z.enum(["centaur", "werewolf", "pyre", "loner"])).min(1).describe("It is any of these teams.") }).strict(),
  z.object({ var: variable, is: z.boolean() }).strict(),
  z.object({ var: variable, min: z.number().int().optional(), max: z.number().int().optional() }).strict(),
]);
const DECISION_SHAPES = '{ "kind": "pick", "targets": [], "random": { "avoid": ["known"] } } (a target RULE: any legal target at random, leaving out the seats you learn of tonight, e.g. your pack; "avoid" may also hold "seen", or be empty), { "kind": "pick", "targets": [{ "k": "p", "i": 2 }] } (a seat), { "kind": "pick", "targets": [{ "k": "c", "i": 0 }] } (a centre card, counted from 0), { "kind": "pick", "targets": [{ "var": "gather.phoenix" }] } (a card you will have learned of at an earlier step: any variable in the step\'s canUse), { "kind": "pick", "targets": [...], "role": "sage" } (a step that also names a role; the role may be { "var": ... } too), { "kind": "name", "role": "sage" } (a step that only names a role), { "kind": "do" } or { "kind": "skip" }';
const actionId = z.string().min(1).max(40).describe(`A night action id from the table's night order (room_view table.nightOrder), e.g. ${TURN_ACTIONS.slice(0, 3).map(a => JSON.stringify(a.id)).join(", ")}.`);
const orderEntry = z.string().min(1).max(48).describe("An entry of the night order: a night action id (\"read\"), or \"<action>#<k>\" for copy k of a stack that is unpacked (\"read#2\").");
const ruleValue = z.union([z.boolean(), z.number().int(), z.string()]);
const presetRef = z.string().trim().min(1).max(80).describe("A preset's id from preset_list: one of the caller's own, or a built-in (\"builtin:…\").");
const presetName = z.string().trim().min(1).max(PRESET_LIMITS.name).describe(`A name for the preset, up to ${PRESET_LIMITS.name} characters.`);
const presetText = z.string().min(1).max(PRESET_LIMITS.text).describe("A preset as text: its code (\"cwp.…\") or its JSON ({ \"v\", \"name\", \"config\" }).");
const stepPlan = z.object({
  branches: z.array(z.object({
    roles: z.array(roleId).min(1).optional().describe("The card seen at the earlier step is one of these."),
    when: z.array(cond).min(1).max(6).optional().describe("Conditions on the step's canUse variables; all must hold."),
    decision,
  }).strict().refine(b => b.roles || b.when, "A branch needs \"roles\" or \"when\".")).max(12)
    .describe("Conditional decisions, tried in order: the first that applies is made. One whose target or role variable turns out empty is passed over."),
  otherwise: decision.optional().describe("The decision for every outcome no branch names. Alone, it is an unconditional decision."),
}).strict();

/** Every page: an account command may be run from the front page and from any room. */
const ANYWHERE: Phase[] = ["home", "lobby", "night", "day", "vote", "ended"];
const scopeList = z.array(z.enum(Object.keys(ACCOUNT_SCOPES) as [AccountScope, ...AccountScope[]])).min(1).max(6).describe("Account permissions.");
const permissionList = z.array(z.enum(Object.keys(ROOM_PERMISSIONS) as [RoomPermission, ...RoomPermission[]])).min(1).max(4).describe("Room permissions: view, play, chat, host.");

export const TIMERS = {
  dusk: { label: "Night planning (read your card, write your night rules)", min: 10, max: 600 },
  day: { label: "Day discussion", min: 30, max: 1800 },
  vote: { label: "Vote", min: 5, max: 120 },
} as const;

export const COMMANDS = [
  // ── room ──
  define({
    id: "room.create", perceivable: false, title: "Create a room", group: "room", runs: "server", effect: "write", confirm: "none", caller: "anyone", contexts: ["home"], account: true, mcpScope: "rooms:create",
    description: "Creates a new room with the caller (the person you act for) as host and returns its four-letter code. Others join with the code. To act in it, ask for a grant to it with grant_request. `playtest: true` makes a play-test table (shown to everyone as such): its host can fix the deal and sees every card.",
    tooltip: "Open a new table and invite others with its code.", keywords: ["new", "host", "table", "game"],
    params: z.object({ playtest: z.boolean().optional().describe("A play-test table: everyone sees the badge; the host may fix the deal and sees all cards. Default false.") }).strict(),
  }),
  define({
    id: "room.join", perceivable: true, title: "Join a room", group: "room", runs: "server", effect: "write", confirm: "none", caller: "anyone", contexts: ["home"], account: true, mcpScope: "rooms:join",
    description: "Joins the room with this code. The caller is seated under their account's display name; nobody chooses a name. Joining a game in progress seats the caller as a spectator until the next round. To act in it, ask for a grant to it with grant_request.",
    tooltip: "Sit down at a table using its code.", keywords: ["enter", "code", "sit"],
    params: z.object({ code: z.string().trim().length(4).describe("The room's four-letter code.") }).strict(),
  }),
  define({
    id: "room.leave", perceivable: true, title: "Leave the room", group: "room", runs: "server", effect: "destructive", confirm: "inline", caller: "member", contexts: ["lobby", "ended"],
    description: "Removes the caller from the room. If the host leaves, the longest-seated person becomes host.",
    tooltip: "Give up your seat at this table.", keywords: ["exit", "quit"], params: none,
  }),
  define({
    id: "room.addBot", perceivable: true, title: "Add a practice bot", group: "room", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Seats a bot that never decides anything, so every one of its night moves and its vote are the forced random ones. For trying the game alone.",
    tooltip: "Fill a seat with a bot that plays at random.", keywords: ["ai", "fill", "seat", "practice"], params: none,
    available: ctx => (ctx.players >= 12 ? no("The table is full (12 seats).") : OK),
  }),
  define({
    id: "room.addAI", perceivable: true, title: "Add an AI player", group: "room", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Seats an AI player: it plans its night, talks and votes for its seat through the same commands as a person, seeing only what its seat may see. It is marked as AI at the table and in the result. You, the host, are responsible for it.",
    tooltip: "Fill a seat with an AI player that plays for real.", keywords: ["ai", "fill", "seat", "robot", "computer", "model"], params: none,
    surfaces: { except: ["mcp"], because: "consent" },
    available: ctx => (!ctx.aiDriver ? no("AI players are not configured on this server: the deployment needs an Anthropic API key (ANTHROPIC_API_KEY), or the host connects an AI runner for local play.") : ctx.players + (ctx.sittingOut ? 1 : 0) >= 12 ? no("The table is full (12 seats).") : ctx.aiSeats >= AI_MAX_SEATS ? no(`At most ${AI_MAX_SEATS} AI players at a table.`) : OK),
  }),
  define({
    id: "room.setAITier", perceivable: false, title: "Choose the AI players' model", group: "room", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Sets which model tier the server uses for this table's AI players: \"strong\" (slower, sharper) or \"fast\" (cheaper, quicker).",
    tooltip: "Strong or fast AI players.", keywords: ["ai", "model", "tier", "strong", "fast"],
    params: z.object({ tier: z.enum(["strong", "fast"]).describe("strong or fast.") }).strict(),
    surfaces: { except: ["mcp"], because: "consent" },
    available: ctx => (ctx.aiDriver === "server" ? OK : no("Only where the server plays the AI players.", true)),
  }),
  define({
    id: "ai.connectRunner", perceivable: false, title: "Connect an AI runner", group: "room", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Creates a secret key with which a runner process on your own machine (sim/ai-runner.ts) answers this table's AI turns, instead of the server. Returns the key once. Creating a new one replaces the old.",
    tooltip: "Play this table's AI players from your own machine.", keywords: ["ai", "runner", "local", "key"], params: none,
    surfaces: { except: ["mcp"], because: "consent" },
  }),
  define({
    id: "room.sitOut", perceivable: true, title: "Sit out the next game", group: "room", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby"],
    description: "Watch the next games instead of taking a seat (for a host running a table of AI players), or take a seat again.",
    tooltip: "Watch instead of playing, or play again.", keywords: ["watch", "spectate", "spectator", "ai"],
    params: z.object({ out: z.boolean().describe("true: watch; false: take a seat.") }).strict(),
  }),
  define({
    id: "room.remove", perceivable: true, title: "Remove a player", group: "room", runs: "server", effect: "destructive", confirm: "inline", caller: "host", contexts: ["lobby"],
    description: "Removes another player or a bot from the room. Arguments: { \"player\": <their id or their name, from the room view's players> }.", tooltip: "Take a player or bot off the table.", keywords: ["kick", "bot"],
    params: z.object({ player: z.string().describe("The player's id (players[].id in the room view) or their exact name.") }).strict(),
  }),
  // ── setup ──
  define({
    id: "setup.addRole", perceivable: true, title: "Add a role to the deck", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Adds one copy of a role to the deck. Arguments: { \"role\": <role id> }. The deck must hold one card per player plus the centre cards. Any role may be added: the primary library is the lean set the app offers first, the extended library the rest (rules_read lists both).",
    tooltip: "Put one more copy of a role in the deck.", keywords: ["card", "include", "deck"],
    params: z.object({ role: roleId }).strict(),
    available: (ctx, args) => {
      const r = args?.role as RoleId | undefined;
      if (r && ROLE[r] && ctx.deck.filter(x => x === r).length >= ROLE[r].max) return no(`The deck already has every copy of ${ROLE[r].name}.`);
      return OK;
    },
  }),
  define({
    id: "setup.removeRole", perceivable: true, title: "Remove a role from the deck", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Removes one copy of a role from the deck. Arguments: { \"role\": <role id> }.", tooltip: "Take one copy of a role out of the deck.", keywords: ["card", "exclude", "deck"],
    params: z.object({ role: roleId }).strict(),
    available: (ctx, args) => {
      const r = args?.role as RoleId | undefined;
      if (r && !ctx.deck.includes(r)) return no("That role is not in the deck.");
      return ctx.deck.length ? OK : no("The deck is empty.");
    },
  }),
  define({
    id: "setup.useRecommended", perceivable: true, title: "Use the recommended setup", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Loads the built-in preset recommended for the current number of players: the research deck for that size (trimmed or topped up for other sizes and centre counts) with its recommended rule settings. Timers are left as they are. The same as preset_load { \"preset\": \"builtin:recommended\" }.",
    tooltip: "Load the recommended deck and rules for this many players.", keywords: ["preset", "default", "auto", "deck", "recommended", "balanced"], params: none,
    available: ctx => (ctx.players < 3 ? no(`Needs 3 players (${ctx.players} seated).`) : OK),
  }),
  define({
    id: "setup.setTimer", perceivable: true, title: "Set a timer", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Sets how long the night's planning, the day discussion or the vote phase lasts, in seconds. Arguments: { \"timer\": \"dusk\" | \"day\" | \"vote\", \"seconds\": n } (dusk, the night's planning time: 10-600, default 60; day 30-1800; vote 5-120, default 20). The night is one planning phase of this length for everyone (it ends early when every player is ready) and then resolves at once: its length does not depend on the number of roles.",
    tooltip: "Change how long the night's planning, the day or the vote lasts.", keywords: ["duration", "time", "seconds", "night", "planning", "day", "speed"],
    params: z.object({ timer: z.enum(["dusk", "day", "vote"]), seconds: z.number().int().min(1).max(1800) }).strict(),
    available: (ctx, args) => {
      const t = args?.timer as keyof typeof TIMERS | undefined, s = args?.seconds as number | undefined;
      // A play-test table may run a fully pre-queued night fast: dusk and turns down to 1 second.
      const min = t && ctx.playtest && t === "dusk" ? 1 : t ? TIMERS[t].min : 5;
      // ...and may run slow: any timer up to 30 minutes (simulations whose AI players answer slowly, sim/ai-runner.ts).
      const max = t && ctx.playtest ? 1800 : t ? TIMERS[t].max : 1800;
      if (t && s !== undefined && (s < min || s > max)) return no(`Between ${min} and ${max} seconds.`);
      return OK;
    },
  }),
  define({
    id: "setup.setCenter", perceivable: true, title: "Set the number of centre cards", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Sets how many cards lie face down in the centre (3 to 6). More centre cards mean more roles that nobody holds, so claims are harder to check.",
    tooltip: "Choose how many cards lie face down in the centre (3 to 6).", keywords: ["middle", "centre", "center", "cards", "extra"],
    params: z.object({ count: z.number().int().min(CENTER_MIN).max(CENTER_MAX) }).strict(),
  }),
  define({
    id: "setup.setRule", perceivable: true, title: "Change a table rule", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: `Sets one of the table's rule variants, shown to every player. Arguments: { "rule": <id>, "value": <value> }. Rules: ${RULE_DEFS.map(r => `${r.id} (${r.kind === "boolean" ? "true/false" : r.kind === "choice" ? r.options.map(o => JSON.stringify(o.value)).join("/") : `${r.min} to ${r.max}`}, default ${JSON.stringify(DEFAULT_RULES[r.id])}): ${r.tooltip}`).join(" ")}`,
    tooltip: "Turn one of the table's rule variants on or off, or change its value.", keywords: ["rule", "variant", "blood price", "census", "setting", "option"],
    params: z.object({ rule: z.enum(RULE_DEFS.map(r => r.id) as [string, ...string[]]).describe("The rule's id."), value: ruleValue.describe("true/false, a choice's value, or a whole number, as the rule takes.") }).strict(),
    available: (_ctx, args) => (args?.rule !== undefined && args.value !== undefined ? ((p) => (p ? no(p) : OK))(ruleValueProblem(String(args.rule), args.value)) : OK),
  }),
  define({
    id: "setup.setMustDeal", perceivable: true, title: "Require a team's cards to be dealt", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Sets which roles of one team must not all lie in the centre: at least one card among them is always dealt to a player. Arguments: { \"team\": <team>, \"roles\": [<role id>, ...] }, replacing that team's set; an empty list requires nothing of the team (the default for every team). The roles must be in the deck and on that team. Every other random deal stays equally likely, and every player sees the requirement. A role later taken out of the deck stops counting. An exact deal fixed with setup_fixDeal's `cards` is dealt as given.",
    tooltip: "Choose roles of a team of which at least one is always dealt to a player.", keywords: ["require", "mandatory", "guarantee", "deal", "must", "at least one", "team", "centre", "werewolf"],
    params: z.object({ team: z.enum([...new Set(ROLES.map(r => r.team))] as [string, ...string[]]).describe("The team."), roles: z.array(roleId).max(60).describe("Role ids of that team; at least one is dealt to a player. Empty: no requirement.") }).strict(),
    available: (ctx, args) => (args?.team !== undefined && args.roles !== undefined ? (p => (p ? no(p) : OK))(mustDealProblem(ctx.deck, String(args.team), args.roles as string[])) : OK),
  }),
  define({
    id: "setup.setNightOrder", perceivable: true, title: "Set the night order", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Sets the order the night's actions resolve in at this table, shown to every player. Arguments: { \"order\": [<entry>, ...] }, first to resolve first. An entry is a night action id (room_view table.nightOrder lists them with their names, performers and default positions): the whole action, i.e. the stack of every copy of it in the deck. To unpack a stack, list its copies separately as \"<action>#1\", \"<action>#2\", … at the places wanted. Entries that are unknown or not in the deck are ignored; an action the list leaves out keeps its default place, and so does one added to the deck later. An order that breaks a declared constraint is accepted and answered with its warnings (e.g. a look placed before the disguise meant to fool it); only an order the engine cannot run is refused (the copy phase must come first and hold only copies). Returns the order in force and its warnings.",
    tooltip: "Choose the order the night's actions resolve in.", keywords: ["night", "order", "action", "wake", "sequence", "reorder", "schedule", "advanced"],
    params: z.object({ order: z.array(orderEntry).max(96).describe("Entries, first to resolve first.") }).strict(),
    available: (ctx, args) => {
      const order = args?.order as string[] | undefined;
      if (!nightSchedule(ctx.deck).length) return no("No card in the deck acts at night.");
      const p = order ? nightOrderProblem(ctx.deck, order) : null;
      return p ? no(p) : OK;
    },
  }),
  define({
    id: "setup.moveNightAction", perceivable: true, title: "Move a night action", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Moves one entry of this table's night order to a position, keeping the others in sequence. Arguments: { \"action\": <entry: an action id, or \"<action>#<k>\" for an unpacked copy>, \"position\": n } (1 = first). Warnings and refusals as for setup_setNightOrder. Returns the order in force and its warnings.",
    tooltip: "Move one night action earlier or later.", keywords: ["night", "order", "action", "earlier", "later", "reorder", "up", "down", "advanced"],
    params: z.object({ action: orderEntry, position: z.number().int().min(1).max(96).describe("Where it goes, counted from 1.") }).strict(),
    available: (ctx, args) => {
      const now = nightSchedule(ctx.deck, ctx.nightOrder), a = args?.action as string | undefined, at = args?.position as number | undefined;
      if (!now.length) return no("No card in the deck acts at night.");
      if (a !== undefined && !now.includes(a)) return no(`There is no entry "${a}" in this table's night order: choose one of ${now.join(", ")}.`);
      if (at !== undefined && at > now.length) return no(`The night has ${now.length} entr${now.length === 1 ? "y" : "ies"}: choose a position from 1 to ${now.length}.`);
      const p = a !== undefined && at !== undefined ? nightOrderProblem(ctx.deck, moveInOrder(now, a, at)) : null;
      return p ? no(p) : OK;
    },
  }),
  define({
    id: "setup.unpackNightAction", perceivable: true, title: "Unpack or re-stack a night action", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "When several cards of the deck perform the same night action, their copies are one stack that moves as a unit. Arguments: { \"action\": <action id>, \"unpack\": true } gives each copy an entry of its own (\"<action>#1\", …), which can then be moved separately; { \"unpack\": false } gathers them back into one stack. Which card is which copy is fixed at the deal and never shown as a number. A group action (the pack, the brood) is one thing and cannot be unpacked. Returns the order in force and its warnings.",
    tooltip: "Split a stack of the same night action into separate entries, or gather it back.", keywords: ["night", "order", "stack", "unpack", "split", "copies", "duplicate", "advanced"],
    params: z.object({ action: actionId, unpack: z.boolean().describe("true: one entry per copy. false: one stack.") }).strict(),
    available: (ctx, args) => {
      const now = nightSchedule(ctx.deck, ctx.nightOrder), a = args?.action as ActionId | undefined;
      if (a === undefined) return now.length ? OK : no("No card in the deck acts at night.");
      if (!now.some(e => entryAction(e) === a)) return no(`There is no night action "${a}" in this deck.`);
      if (!canUnpack(a, ctx.deck)) return no("Only an action that several cards of the deck perform, and that is not a group action, forms a stack.");
      const p = nightOrderProblem(ctx.deck, unpackInOrder(ctx.deck, now, a, !!args?.unpack));
      return p ? no(p) : OK;
    },
  }),
  define({
    id: "setup.resetNightOrder", perceivable: true, title: "Reset the night order", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Returns the night to the default order (derived from each action's phase and constraints), with every stack stacked.",
    tooltip: "Go back to the default order of the night.", keywords: ["night", "order", "default", "reset", "undo", "advanced"], params: none,
    available: ctx => (ctx.nightOrder ? OK : no("The night already runs in the default order.")),
  }),
  define({
    id: "setup.fixDeal", perceivable: false, title: "Fix the next deal (play-test table)", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "At a play-test table only: fixes the next deal (and with `nightSeed`, every random draw of the night and the count: replaying a scenario). `seed` (a whole number) makes the seating and the shuffle repeatable, so different rule arms can be played on the same deal. `seats` (player ids in the order they will sit, seat 0 first) fixes who sits where. `cards` (role ids: one per seat in seat order, then the centre cards) fixes exactly who is dealt what; it must be a rearrangement of the deck. Any of the three may be given; what is not fixed is random. The fixed deal is used by every game until cleared.",
    tooltip: "Make the next deal repeatable, or choose exactly who gets which card.", keywords: ["seed", "deal", "test", "playtest", "fix", "rig"],
    params: z.object({
      seed: z.number().int().min(0).max(2 ** 31).optional().describe("Seeds the seating and the shuffle."),
      seats: z.array(z.string()).min(3).max(12).optional().describe("Player ids in seat order (seat 0 first): every player in the room exactly once."),
      cards: z.array(roleId).min(6).max(18).optional().describe("Role ids: the card of seat 0, seat 1, …, then centre card 1, 2, …"),
      nightSeed: z.number().int().min(0).max(2 ** 32).optional().describe("Seeds every random draw of the night and the count (random information, random distortions, the Eavesdropper's ghost result, forced moves, the unheld egg, the order of dawn proclamations, random votes), so identical decisions give identical results. Derived from seed when omitted."),
    }).strict(),
    available: ctx => (ctx.playtest ? OK : no("Only at a play-test table (chosen when the room is created).", true)),
  }),
  define({
    id: "setup.clearDeal", perceivable: false, title: "Clear the fixed deal", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "At a play-test table: the next deal is random again.", tooltip: "Go back to random deals.", keywords: ["seed", "deal", "random"], params: none,
    available: ctx => (ctx.playtest ? OK : no("Only at a play-test table.", true)),
  }),
  // ── presets: whole configurations, saved and loaded ──
  define({
    id: "preset.list", perceivable: false, title: "List the presets", group: "setup", runs: "server", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    grantOptional: true, mcpScope: "presets:read",
    description: "Lists the saved game configurations the caller can load: `mine` (the presets of the person the caller acts for) and `builtIn` (read-only: the research decks with their recommended rules, and \"builtin:recommended\" for this table's size), each with an id, a name and a summary (cards, players it fits, changed rules, whether it has a custom night order); and `loaded`, the preset this room was last loaded from and whether the setup has been modified since. A preset is the whole setup: the deck in its order, the centre cards, the timers, every rule, and the night-action order. A play-test scenario (a fixed deal, seeds) is never part of one. Without a grant it answers for your account alone: your presets and the built-ins, with no table-specific recommendation or `loaded`.",
    tooltip: "See the saved setups you can load.", keywords: ["preset", "saved", "configuration", "setup"], params: none,
    surfaces: { except: ["palette"], because: "shown" },
  }),
  define({
    id: "preset.load", perceivable: true, title: "Load a preset", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Replaces this table's setup with a preset's: the deck, centre cards, timers, rules and night-action order. Arguments: { \"preset\": <id from preset_list> }, or { \"text\": <a preset's code or JSON> } to load one directly without saving it. Every value is checked as the same change made by hand would be; a card or setting that no longer exists is left out and listed in `dropped`, a setting the preset lacks takes its default (a built-in leaves the timers as they are), and a deck that does not fit the number of players loads anyway (`deckProblem` says what to fix before starting). A fixed play-test deal is not touched.",
    tooltip: "Replace the table's setup with a saved one.", keywords: ["preset", "saved", "configuration", "setup", "recommended", "deck", "import"],
    params: z.object({ preset: presetRef.optional(), text: presetText.optional() }).strict(),
    available: (_ctx, args) => (args && (args.preset === undefined) === (args.text === undefined) ? no("Give one of \"preset\" (an id) or \"text\" (a preset's code or JSON).") : OK),
  }),
  define({
    id: "preset.export", perceivable: false, title: "Export a preset as text", group: "setup", runs: "server", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    grantOptional: true, mcpScope: "presets:read",
    description: "Returns a preset as text to share by copy and paste: `code` (one unbroken token) and `json` (the same, readable). Arguments: { \"preset\": <id from preset_list> }, or (with a grant) none for this table's current setup. Either text can be given to preset_load { \"text\" } or imported by a person in the app.",
    tooltip: "Get a preset as a code or JSON to share.", keywords: ["preset", "share", "code", "json", "copy"],
    params: z.object({ preset: presetRef.optional() }).strict(),
    surfaces: { except: ["palette"], because: "shown" },
  }),
  define({
    id: "preset.save", perceivable: false, title: "Save this setup as a preset", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "ended"],
    description: `Saves this table's whole setup (deck, centre, timers, rules, night-action order) to the caller's own presets under a name, or over one of their presets with { "replace": <its id> }. A person keeps at most ${PRESET_LIMITS.perOwner}. Over MCP it needs both a grant to this room and the account permission to change your presets.`,
    tooltip: "Keep this table's whole setup under a name, to load at another table.", keywords: ["preset", "save", "store", "configuration", "setup", "keep"],
    params: z.object({ name: presetName, replace: presetRef.optional().describe("One of the caller's own presets to overwrite.") }).strict(),
    // It reads the table and writes only the person's own presets: seeing the table and the account permission suffice.
    mcpScope: "presets:write", grantPermission: "view",
  }),
  define({
    id: "preset.rename", perceivable: false, title: "Rename a preset", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "ended"],
    description: "Renames one of the caller's own presets.", tooltip: "Give one of your presets another name.", keywords: ["preset", "name"],
    params: z.object({ preset: presetRef, name: presetName }).strict(),
    surfaces: { except: ["mcp"], because: "personal" },
  }),
  define({
    id: "preset.duplicate", perceivable: false, title: "Duplicate a preset", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "ended"],
    description: "Copies a preset (one of the caller's own, or a built-in) into the caller's presets under a new name.", tooltip: "Make a copy of a preset that you can change.", keywords: ["preset", "copy", "clone"],
    params: z.object({ preset: presetRef, name: presetName.optional() }).strict(),
    surfaces: { except: ["mcp"], because: "personal" },
  }),
  define({
    id: "preset.delete", perceivable: false, title: "Delete a preset", group: "setup", runs: "server", effect: "destructive", confirm: "inline", caller: "member", contexts: ["lobby", "ended"],
    description: "Deletes one of the caller's own presets for good. Tables already loaded from it keep their setup.", tooltip: "Delete one of your presets for good.", keywords: ["preset", "remove", "erase"],
    params: z.object({ preset: presetRef }).strict(),
    surfaces: { except: ["mcp"], because: "personal" },
  }),
  define({
    id: "preset.import", perceivable: false, title: "Import a preset from text", group: "setup", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "ended"],
    description: "Saves a preset someone shared (its code or JSON) to the caller's own presets. The text is checked as untrusted input; nothing is loaded into the table until the preset is loaded.", tooltip: "Add a preset someone shared with you, from its code or JSON.", keywords: ["preset", "paste", "code", "json", "share"],
    params: z.object({ text: presetText, name: presetName.optional() }).strict(),
    surfaces: { except: ["mcp"], because: "personal" },
  }),
  // ── talk ──
  define({
    id: "chat.send", perceivable: true, title: "Say something to the table", group: "talk", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "day", "vote", "ended"],
    description: "Posts a chat message everyone in the room can read. Arguments: { \"text\": <up to 600 characters> }. The table is silent at night: chat is open in the lobby, during the day discussion and after the game. Use it to make claims, ask questions and argue for a vote. Name players with their seat numbers, e.g. \"Bo (seat 1)\".",
    tooltip: "Send a message to everyone at the table.", keywords: ["chat", "message", "talk", "claim", "say", "text"],
    params: z.object({ text: z.string().trim().min(1).max(600).describe("The message, up to 600 characters.") }).strict(),
    contextReasons: { night: "The table is silent at night." },
    available: ctx => (ctx.phase === "vote" && !ctx.rules.chatDuringVote ? no("Chat is closed during the vote at this table.") : OK),
  }),
  define({
    id: "chat.sendSigned", perceivable: true, title: "Post your signed message", group: "talk", runs: "server", effect: "write", confirm: "inline", caller: "seated", contexts: ["day"],
    description: "Once per game, the player DEALT Signet may post a message sealed \"the Signet\". The seal names the role, never the player: no name or seat is shown until the game ends, and a forger's Signet seal looks exactly the same.",
    tooltip: "Post your one nameless message sealed \"the Signet\".", keywords: ["signet", "seal", "verified", "prove"],
    params: z.object({ text: z.string().trim().min(1).max(600) }).strict(),
    available: ctx => (ctx.chatPower === "signed" ? OK : no("Only the player dealt Signet can do this, once.", true)),
  }),
  define({
    id: "chat.sendReport", perceivable: true, title: "Post your sealed report", group: "talk", runs: "server", effect: "write", confirm: "inline", caller: "seated", contexts: ["day"],
    description: "Once per game, the player DEALT Notary posts a sealed report the game composes from their night look at two players: \"Sealed report: at night, at least one of <A> (seat a)'s and <B> (seat b)'s cards was a <role>.\" Arguments: { \"card\": <role id> } naming one of the two roles you saw (optional: one of the two at random). Sealed \"the Notary\", with no name or seat until the game ends; a forger's report looks exactly the same.",
    tooltip: "Post the sealed report of what you saw at night.", keywords: ["notary", "seal", "report", "prove"],
    params: z.object({ card: roleId.optional().describe("Which of the two roles you saw the report names.") }).strict(),
    available: ctx => (ctx.chatPower === "report" ? OK : no("Only the player dealt Notary can do this, once.", true)),
  }),
  define({
    id: "chat.forgeSeal", perceivable: true, title: "Post a forged seal", group: "talk", runs: "server", effect: "write", confirm: "inline", caller: "seated", contexts: ["day"],
    description: "Once per game, the player DEALT Counterfeiter posts a message carrying another role's seal, identical in every view to the real one until the game ends. Arguments: { \"as\": \"signet\", \"text\": <up to 600 characters> } or { \"as\": \"notary\", \"seat\": <seat>, \"seat2\": <another seat>, \"card\": <role id> } (published as \"Sealed report: at night, at least one of <A> (seat a)'s and <B> (seat b)'s cards was a <role>.\"). The sealing role must be in the deck. Seals carry no name until the game ends.",
    tooltip: "Post one message under another role's seal.", keywords: ["counterfeit", "forge", "seal", "fake"],
    params: z.object({
      as: z.enum(["signet", "notary"]).describe("The seal to forge."),
      text: z.string().trim().min(1).max(600).optional().describe("With \"signet\": the message."),
      seat: seatNo("With \"notary\": the first player the report names").optional(),
      seat2: seatNo("With \"notary\": the second player the report names").optional(),
      card: roleId.optional().describe("With \"notary\": the role the report says at least one of the two cards was."),
    }).strict(), seatArgs: ["seat", "seat2"],
    available: (ctx, args) => {
      if (ctx.chatPower !== "forge") return no("Only the player dealt Counterfeiter can do this, once.", true);
      const as = args?.as as "signet" | "notary" | undefined;
      if (as === "signet" && args && args.text === undefined) return no("A Signet seal needs \"text\".");
      if (as === "notary" && args && (args.seat === undefined || args.seat2 === undefined || args.card === undefined)) return no("A Notary seal needs \"seat\", \"seat2\" and \"card\".");
      if (as === "notary" && args && args.seat === args.seat2) return no("A Notary report names two different players.");
      if (as && !ctx.deck.includes(as)) return no(`There is no ${ROLE[as].name} in this deck, so its seal would give you away.`);
      return OK;
    },
  }),
  // ── connect an assistant: account connections, and grants to one room ──
  define({
    id: "connect.createKey", perceivable: false, title: "Connect an assistant with a key", group: "connect", runs: "server", effect: "write", confirm: "none", caller: "anyone", contexts: ANYWHERE, account: true,
    description: "Creates a key that connects an AI assistant to the caller's account over MCP, with the chosen account permissions. It can act in a room only with a grant the person approves for that room. The key is shown once.",
    tooltip: "Make a key that connects your AI assistant to your account.", keywords: ["mcp", "ai", "agent", "claude", "api key", "token", "assistant"],
    params: z.object({ scopes: scopeList, label: z.string().trim().min(1).max(40) }).strict(),
    surfaces: { except: ["mcp"], because: "consent" },
  }),
  define({
    id: "connect.revoke", perceivable: false, title: "Disconnect an assistant", group: "connect", runs: "server", effect: "destructive", confirm: "inline", caller: "anyone", contexts: ANYWHERE, account: true,
    description: "Revokes one of the caller's assistant connections at once, with every grant it holds.", tooltip: "Cut off one of your connected assistants.", keywords: ["revoke", "remove", "mcp", "key", "disconnect"],
    params: z.object({ connection: z.string() }).strict(),
    surfaces: { except: ["mcp", "palette"], because: "consent" },
  }),
  define({
    id: "connect.approve", perceivable: false, title: "Approve an assistant's request to connect", group: "connect", runs: "server", effect: "write", confirm: "none", caller: "anyone", contexts: ANYWHERE, account: true,
    description: "Approves a pending OAuth request: that assistant is connected to the caller's account with the chosen account permissions.", tooltip: "Connect the assistant that asked to your account.", keywords: ["oauth", "allow"],
    params: z.object({ request: z.string().min(20), scopes: scopeList, completion: z.string().min(20) }).strict(),
    surfaces: { except: ["mcp", "palette"], because: "consent" },
  }),
  define({
    id: "connect.deny", perceivable: false, title: "Refuse an assistant's request to connect", group: "connect", runs: "server", effect: "write", confirm: "none", caller: "anyone", contexts: ANYWHERE, account: true,
    description: "Refuses a pending OAuth request.", tooltip: "Refuse the assistant that asked.", keywords: ["oauth", "deny"],
    params: z.object({ request: z.string().min(20), completion: z.string().min(20) }).strict(),
    surfaces: { except: ["mcp", "palette"], because: "consent" },
  }),
  define({
    id: "grant.approve", perceivable: false, title: "Grant an assistant access to this table", group: "connect", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Approves an assistant's request for a grant to this room: it may act at this table, as the caller, with the chosen permissions, for the chosen number of hours.", tooltip: "Let the assistant that asked act for you at this table.", keywords: ["grant", "allow"],
    params: z.object({ request: z.string().min(20), permissions: permissionList, hours: z.number().int().refine(h => (GRANT_HOURS as readonly number[]).includes(h), "Not one of the offered durations.") }).strict(),
    surfaces: { except: ["mcp", "palette"], because: "consent" },
    available: (ctx, args) => (Array.isArray(args?.permissions) && args.permissions.includes("host") && !ctx.host ? no("Only the host can hand over the table.") : OK),
  }),
  define({
    id: "grant.give", perceivable: false, title: "Let one of your assistants act at this table", group: "connect", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Grants one of the caller's connected assistants access to this room without waiting for it to ask: it may act here, as the caller, with the chosen permissions, for the chosen number of hours. The assistant uses it by passing the room's code as its grant.", tooltip: "Let your connected assistant act for you at this table.", keywords: ["grant", "allow", "assistant", "mcp"],
    params: z.object({ connection: z.string(), permissions: permissionList, hours: z.number().int().refine(h => (GRANT_HOURS as readonly number[]).includes(h), "Not one of the offered durations.") }).strict(),
    surfaces: { except: ["mcp", "palette"], because: "consent" },
    available: (ctx, args) => (Array.isArray(args?.permissions) && args.permissions.includes("host") && !ctx.host ? no("Only the host can hand over the table.") : OK),
  }),
  define({
    id: "grant.deny", perceivable: false, title: "Refuse an assistant's request for a grant", group: "connect", runs: "server", effect: "write", confirm: "none", caller: "anyone", contexts: ANYWHERE, account: true,
    description: "Refuses an assistant's pending request for a grant.", tooltip: "Refuse the assistant that asked.", keywords: ["grant", "deny"],
    params: z.object({ request: z.string().min(20) }).strict(),
    surfaces: { except: ["mcp", "palette"], because: "consent" },
  }),
  define({
    id: "grant.revoke", perceivable: false, title: "Revoke an assistant's grant", group: "connect", runs: "server", effect: "destructive", confirm: "inline", caller: "anyone", contexts: ANYWHERE, account: true,
    description: "Revokes one of the caller's grants at once: the assistant can no longer act in that room with it.", tooltip: "Take back an assistant's access to a table.", keywords: ["grant", "revoke", "remove", "disconnect"],
    params: z.object({ grant: z.string() }).strict(),
    surfaces: { except: ["mcp"], because: "consent" },
  }),
  // ── reading, for assistants (the app shows all of this on screen) ──
  define({
    id: "room.view", perceivable: false, title: "Look at the table", group: "view", runs: "server", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Returns everything the caller may see right now: phase, players by seat, the table rules, the deck, timers, the night's timetable and the countdown to your own turn, your dealt card and status (bitten, Imago), the steps of your night action with the legal choices for each, what you have learned, the dawn proclamations and the egg, the chat, who has voted, your queued day swap, and after the game every card, vote, why each seat won or lost, and the full log. Every top-level key is always present (null when it does not apply in this phase). Arguments (all optional): { \"compact\": true } leaves out what does not change during a game (deck, rules, role texts, timetable); { \"chatSince\": n } returns only chat messages numbered n and later (each message has `n`; `chatCount` is the total). The chat holds the current game's talk only: it and its numbering start again when the table returns to the lobby for the next game. Call it first, and again whenever `version` changes.",
    tooltip: "See the table.", keywords: ["state", "look"],
    params: z.object({
      compact: z.boolean().optional().describe("Leave out the deck, rules, role texts and timetable."),
      chatSince: z.number().int().min(0).optional().describe("Only chat messages with n >= this. Use the chatCount you last saw."),
    }).strict(),
    surfaces: { except: ["palette"], because: "shown" },
  }),
  define({
    id: "room.wait", perceivable: false, title: "Wait for something to happen", group: "view", runs: "server", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Waits until something you care about changes, or `seconds` pass, then returns the new `version`, `changed`, and what changed. Arguments: { \"version\": <from your last room_view or room_wait>, \"until\": \"any\" | \"phase\" | \"chat\" | \"turn\", \"seconds\": 1-25 }. until \"any\" (default): anything you can see (phase, your night turn, your journal, chat, votes, players, settings); \"phase\": only a new phase; \"chat\": a new chat message or a new phase; \"turn\": your own night turn starting or ending, or a new phase. The version does not tick on the clock or on other players' night turns. Loop: call room_wait with the version it returned until `changed` is true, then room_view. Use it instead of polling room_view.",
    tooltip: "Wait for the table to change.", keywords: ["poll"],
    params: z.object({
      version: z.string().optional().describe("The version you last saw; omit to wait for the next change from now."),
      until: z.enum(["any", "phase", "chat", "turn"]).default("any").describe("What to wait for."),
      seconds: z.number().int().min(1).max(25).default(20),
    }).strict(),
    surfaces: { except: ["palette"], because: "shown" },
  }),
  define({
    id: "rules.read", perceivable: false, title: "Read the rules", group: "help", runs: "server", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"], grantOptional: true,
    description: "Returns how the game works, how to win (the resolution order), how plans and timers work, and, with a grant to a room, this table's rule settings with what each means, warnings about the deck (glamour, forgery, curse…), and the rule of every role in this room's deck. Read it once before playing, and again if the host changes the deck or the rules.",
    tooltip: "How the game works.", keywords: ["help", "how to play"], params: none,
    surfaces: { except: ["palette"], because: "shown" },
  }),
  // ── play ──
  define({
    id: "game.start", perceivable: true, title: "Start the game", group: "play", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["lobby"],
    description: "Seats the players in a random circle, deals the deck (one card each, the rest to the centre) and begins the night.",
    tooltip: "Deal the cards and begin the night.", keywords: ["begin", "deal", "go", "play"], params: none, shortcut: "S",
    available: ctx => { const p = deckProblem(ctx.deck, ctx.players, ctx.center, ctx.rules, ctx.mustDeal) ?? nightOrderProblem(ctx.deck, ctx.nightOrder); return p ? no(p) : OK; },
  }),
  define({
    id: "night.planStep", perceivable: false, title: "Write a night rule", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["night"],
    description: `Sets the caller's rule for one step of a night action, during the night's planning. Nothing is decided live: when planning ends, the whole night resolves at once from everyone's rules. Arguments: { "step": <step id from yourNightSteps>, "plan": { "branches": [], "otherwise": <decision> } } for an unconditional decision, or with branches [{ "roles": [<role ids>], "decision": <decision> }] tried in order against the card you will see at the earlier step (only where the step says canBranchOn), or [{ "when": [{ "var": <id>, "some": true }], "decision": <decision> }] tested on anything in the step's canUse. A decision is one of ${DECISION_SHAPES}. You can change a rule until planning ends. A step left with no rule gets a uniformly random legal decision. COPIERS (Gleaner, Echo): the copy is the one thing that happens during planning: setting the rule for your copy step makes the copy at once (it cannot be changed), you are told the card you copied, and you then write the rules for that card's action with "as": <its role id>.`,
    tooltip: "Decide a step of your night action; the whole night plays by itself when planning ends.", keywords: ["plan", "decide", "rule", "move", "action", "target", "swap", "look", "copy"],
    params: z.object({
      step: z.string().describe("The step id, from yourNightSteps (with \"as\", from the steps of the role you copied)."),
      plan: stepPlan,
      as: roleId.optional().describe("Copiers only, after copying: the role you became. The rule is for that role's step."),
    }).strict(),
    available: (ctx, args) => {
      if (args?.as !== undefined) return ctx.adoptOpen.includes(String(args.as)) ? OK : no(ctx.adoptOpen.length ? `You became a ${ROLE[ctx.adoptOpen[0]]?.name ?? ctx.adoptOpen[0]}: write rules for that role.` : ctx.openSteps.length ? "Make your copy first (the rule for your own copy step); then write the rules of the card you copied." : "You have no copied role to write rules for.");
      // No step named (the palette's page, which offers a copier's copied steps too): a copied role's rules count.
      if (!args?.step) return ctx.openSteps.length || ctx.adoptOpen.length ? OK : no("You have nothing to decide tonight.");
      if (!ctx.openSteps.length) return no(ctx.adoptOpen.length ? "Your copy is made: write the rules of the card you copied with \"as\"." : "You have nothing to decide tonight.");
      if (!ctx.openSteps.includes(String(args.step))) return no("That step is already done.");
      return OK;
    },
  }),
  define({
    id: "night.clearStep", perceivable: false, title: "Clear a night rule", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["night"],
    description: "Removes the caller's rule for a step, during planning: the step goes back to a random legal decision. Arguments: { \"step\": <step id> } (with \"as\" for a copied role's step).",
    tooltip: "Remove a rule you wrote: that step is left to chance again.", keywords: ["undo", "unqueue", "reset", "plan", "rule"],
    params: z.object({ step: z.string().describe("The step id, from yourNightSteps."), as: roleId.optional().describe("Copiers: clear the rule for the role you copied.") }).strict(),
    available: (ctx, args) => (args?.as !== undefined ? (ctx.adoptOpen.includes(String(args.as)) ? OK : no("You cannot change that rule now.")) : args?.step && !ctx.openSteps.includes(String(args.step)) ? no("That step is already done.") : ctx.openSteps.length || (!args?.step && ctx.adoptOpen.length) ? OK : no("You have no rule to clear.")),
  }),
  define({
    id: "night.ready", perceivable: false, title: "Say your night rules are ready", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["night"],
    description: "Marks the caller done (or not) with planning the night. Arguments: { \"ready\": true | false }. Nobody else sees who is ready. When every seated human is ready the night resolves at once; otherwise it resolves when the planning timer runs out. Steps you left without a rule get a random legal decision.",
    tooltip: "Tell the game you are done planning; the night plays as soon as everyone is.", keywords: ["ready", "done", "night", "plan", "finish", "sleep"],
    params: z.object({ ready: z.boolean().describe("true: done planning; false: not yet.") }).strict(),
  }),
  define({
    id: "day.vote", perceivable: true, title: "Vote to eliminate", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["vote"],
    contextReasons: { day: "Voting opens when the discussion ends (its timer, the host, or everyone ready: day_ready { \"ready\": true })." },
    description: "During the vote phase only: casts or changes the caller's vote for the seat to eliminate. Arguments: { \"seat\": <seat number of another player> }. The vote phase ends when its timer runs out, or early once every seated human has voted; anyone who has not voted then gets a random vote, marked as such in the results.",
    tooltip: "Vote for who you think is a Werewolf. You can change it until the day ends.", keywords: ["accuse", "eliminate", "kill", "choose"],
    params: z.object({ seat: seatNo("The player to vote for") }).strict(), seatArgs: ["seat"],
  }),
  define({
    id: "day.clearVote", perceivable: true, title: "Take back your vote", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["vote"],
    description: "Withdraws the caller's vote.", tooltip: "Withdraw your vote while you think again.", keywords: ["undo", "unvote", "retract"], params: none,
    available: ctx => (ctx.voted ? OK : no("You have not voted.")),
  }),
  define({
    id: "day.queueSwap", perceivable: false, title: "Queue your day swap", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["day", "vote"],
    description: "Only for the player DEALT the Moon-Thief, during discussion or the vote: queues a secret swap of two other players' cards, made the instant the vote phase ends, before anything is counted. Arguments: { \"a\": <seat>, \"b\": <seat> }, two different seats, neither your own. Call again to change it; day_clearSwap to cancel. Nobody else sees it until the game ends.",
    tooltip: "Secretly swap two other players' cards the moment voting ends.", keywords: ["moon-thief", "thief", "swap", "steal"],
    params: z.object({ a: seatNo("One player whose card moves"), b: seatNo("The other player whose card moves") }).strict(), seatArgs: ["a", "b"],
    available: ctx => (ctx.dayPower === "swap" ? OK : no("Only the player dealt the Moon-Thief can do this.", true)),
  }),
  define({
    id: "day.clearSwap", perceivable: false, title: "Cancel your day swap", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["day", "vote"],
    description: "Only for the player DEALT the Moon-Thief: cancels the queued day swap.", tooltip: "Cancel your queued swap.", keywords: ["moon-thief", "undo", "swap"], params: none,
    available: ctx => (ctx.dayPower !== "swap" ? no("Only the player dealt the Moon-Thief can do this.", true) : ctx.swapQueued ? OK : no("You have no swap queued.")),
  }),
  define({
    id: "day.ready", perceivable: true, title: "Say you are ready to vote", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["day"],
    description: "Marks the caller ready (or not) to end the discussion. Arguments: { \"ready\": true | false }. Everyone sees who is ready. When every seated human is ready, the vote phase begins.",
    tooltip: "Tell the table you are ready to vote; the vote starts when everyone is.", keywords: ["ready", "done", "vote", "finish"],
    params: z.object({ ready: z.boolean().describe("true: ready to vote; false: not yet.") }).strict(),
  }),
  define({
    id: "day.cutLine", perceivable: false, title: "Cut a player off", group: "play", runs: "server", effect: "write", confirm: "inline", caller: "seated", contexts: ["day", "vote"],
    description: "Only for the player DEALT Hush, once per game: cuts another player off for the table's cut length (60 s by default). For that time nothing they send goes through and nothing new reaches them, and everyone sees them drop offline and come back exactly as a lost connection looks. Revealed only in the results. Arguments: { \"seat\": <another player's seat> }.",
    tooltip: "Silently cut one player off for a minute, as if their connection dropped.", keywords: ["hush", "silence", "cut", "disconnect", "mute"],
    params: z.object({ seat: seatNo("The player to cut off") }).strict(), seatArgs: ["seat"],
    available: ctx => (ctx.dayPower !== "cut" ? no("Only the player dealt Hush can do this, once.", true) : ctx.phase === "vote" && !ctx.rules.cutDuringVote ? no("At this table the Hush may cut only during the discussion.") : OK),
  }),
  define({
    id: "day.compare", perceivable: false, title: "Compare two players' teams", group: "play", runs: "server", effect: "write", confirm: "inline", caller: "seated", contexts: ["day"],
    description: "Only for the player DEALT the Day Mare, once per game, during discussion: learns whether the cards two other players hold now are on the same team (yes or no, never which team). The answer is yours alone (room_view, what you learned); nobody is told that you asked. Arguments: { \"a\": <seat>, \"b\": <seat> }, two different seats, neither your own.",
    tooltip: "Learn whether two players' cards are on the same team. You can do this once.", keywords: ["day mare", "compare", "same", "team", "weigh", "two"],
    params: z.object({ a: seatNo("One of the two players"), b: seatNo("The other player") }).strict(), seatArgs: ["a", "b"],
    available: ctx => (ctx.dayPower === "compare" ? OK : no("Only the player dealt the Day Mare can do this, once.", true)),
  }),
  define({
    id: "notes.token", perceivable: false, title: "Place a suspicion token", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["night", "day", "vote"],
    description: `Places (or, with "on": false, removes) one of your own PRIVATE suspicion tokens on a player's seat or on a centre card: a note of what you think that card is, e.g. a Werewolf token on the player you suspect, or a Sage token on a centre card. Nobody else ever sees your tokens, not even after the game, and the game never reads them: they are only your notes, shown back to you in room_view (yourTokens). Arguments: { "seat": <seat> or "center": <centre card index, from 0>, "token": <a role id from the deck, e.g. "werewolf", or a team: "team:werewolf" | "team:centaur" | "team:pyre" | "team:loner">, "on": true | false }. At most ${TOKENS_PER_SEAT} tokens on one seat or centre card (a fourth replaces the oldest). Your own seat may hold tokens too (what you think your card has become).`,
    tooltip: "Put a private guess on a player or a centre card: only you ever see it.", keywords: ["token", "suspect", "guess", "mark", "note", "label", "werewolf", "accuse", "tag", "hypothesis", "centre", "center"],
    params: z.object({ seat: seatNo("The player to put the token on (leave out for a centre card)").optional(), center: centreNo("The centre card to put the token on (leave out for a player)").optional(), token: z.string().min(1).max(40).describe("A role id from the deck (\"werewolf\") or a team (\"team:werewolf\", \"team:centaur\", \"team:pyre\", \"team:loner\")."), on: z.boolean().optional().describe("true (the default): place it; false: take it off.") }).strict(), seatArgs: ["seat"],
    available: (ctx, args) => {
      if (args?.token === undefined) return OK;
      const at = tokenPlace(args, ctx), problem = typeof at === "string" ? at : tokenProblem(String(args.token), ctx.deck);
      return problem ? no(problem) : OK;
    },
  }),
  define({
    id: "notes.clearTokens", perceivable: false, title: "Clear your suspicion tokens", group: "play", runs: "server", effect: "write", confirm: "none", caller: "seated", contexts: ["night", "day", "vote"],
    description: "Takes your private suspicion tokens off one seat ({ \"seat\": <seat> }), off one centre card ({ \"center\": <index> }), or off everything ({}).",
    tooltip: "Take your private guesses off one player or centre card, or off all of them.", keywords: ["token", "suspect", "guess", "clear", "reset", "note"],
    params: z.object({ seat: seatNo("The player to clear").optional(), center: centreNo("The centre card to clear").optional() }).strict(), seatArgs: ["seat"],
    available: (ctx, args) => {
      if (args?.seat === undefined && args?.center === undefined) return OK;
      const at = tokenPlace(args, ctx);
      return typeof at === "string" ? no(at) : OK;
    },
  }),
  define({
    id: "day.endDiscussion", perceivable: true, title: "End the discussion now", group: "play", runs: "server", effect: "write", confirm: "inline", caller: "host", contexts: ["day"],
    description: "Ends the discussion and opens the vote phase at once.",
    tooltip: "Move on to the vote now.", keywords: ["finish", "vote", "skip"], params: none,
  }),
  define({
    id: "presence.heartbeat", perceivable: true, title: "Say you are still here", group: "view", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Keeps the caller shown as online. The app sends it every few seconds; every MCP call counts as one, so an assistant never needs to call it.",
    tooltip: "Keep your seat shown as online.", keywords: ["online", "presence", "ping"], params: none,
    surfaces: { except: ["palette", "mcp"], because: "agent" },
  }),
  // ── video and audio ──
  define({
    id: "media.join", perceivable: true, title: "Join the video call", group: "talk", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "For a person at the app only: returns a short-lived LiveKit access token for the caller's own seat in this room's video call (identity = their player id; publish and subscribe rights follow the phase: closed at night, microphones closed during the vote unless chat is open then). The app asks for camera and microphone permission and connects with it. Assistants have no camera or microphone and cannot call it.",
    tooltip: "Turn on your camera and microphone for the table. Your browser asks you first.", keywords: ["video", "camera", "microphone", "audio", "call", "webcam", "voice", "livekit"], params: none,
    surfaces: { except: ["mcp"], because: "agent" },
    available: ctx => (ctx.media ? OK : no("Video is not set up on this server.", true)),
  }),
  define({
    id: "media.report", perceivable: true, title: "Report how the video call is working", group: "talk", runs: "server", effect: "write", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "For the app only: what the video call looked like from the caller's browser (connection path, pictures received, problems), kept for the people fixing video. Never shown at the table.",
    tooltip: "Send video diagnostics.", keywords: ["video", "diagnostics"], params: z.object({ report: z.string().max(24_000).describe("The diagnostics, as JSON (src/app/mediaDiag.ts MediaReport).") }).strict(),
    surfaces: { except: ["palette", "mcp"], because: "agent" },
    available: ctx => (ctx.media ? OK : no("Video is not set up on this server.", true)),
  }),
  define({
    id: "game.abandon", perceivable: true, title: "Abandon this round", group: "play", runs: "server", effect: "destructive", confirm: "inline", caller: "host", contexts: ["night", "day", "vote"],
    description: "At a play-test table only: ends the round with no result and returns everyone to the lobby.",
    tooltip: "Stop this round without a result and go back to the lobby.", keywords: ["abort", "stop", "cancel", "reset"], params: none,
    available: ctx => (ctx.playtest ? OK : no("Only at a play-test table.", true)),
  }),
  define({
    id: "game.playAgain", perceivable: true, title: "Play again", group: "play", runs: "server", effect: "write", confirm: "none", caller: "host", contexts: ["ended"],
    description: "Returns the room to the lobby with the same players, deck, rules and timers.",
    tooltip: "Go back to the lobby with the same table.", keywords: ["rematch", "restart", "new round", "lobby"], params: none,
  }),
  // ── view (client only) ──
  define({
    id: "ui.toggleAssistant", perceivable: false, title: "Show or hide the assistant panel", group: "view", runs: "client", effect: "read", confirm: "none", caller: "anyone", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Shows or hides the assistant panel at the bottom of the screen.", tooltip: "Open or close the assistant panel at the bottom.", keywords: ["ai", "chat", "panel", "bottom"], params: none, shortcut: "A",
  }),
  define({
    id: "ui.toggleSidebar", perceivable: false, title: "Show or hide your notes panel", group: "view", runs: "client", effect: "read", confirm: "none", caller: "anyone", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Shows or hides the side panel with the caller's role, plan and journal.", tooltip: "Open or close the side panel, to give the table more room.", keywords: ["side", "journal", "role", "plan", "focus"], params: none, shortcut: "N",
  }),
  define({
    id: "ui.toggleSounds", perceivable: false, title: "Turn the clock's sounds on or off", group: "view", runs: "client", effect: "read", confirm: "none", caller: "anyone", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Turns the sounds of the countdown to the vote, and of the vote opening, on or off in this browser.", tooltip: "Turn the countdown's bells, ticks and the vote's gong on or off, for you alone.", keywords: ["sound", "bell", "gong", "timer", "countdown", "quiet", "mute"], params: none,
  }),
  define({
    id: "ui.toggleMic", perceivable: false, title: "Mute or unmute your microphone", group: "talk", runs: "client", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Turns the caller's microphone off or on in the video call.", tooltip: "Mute or unmute your microphone.", keywords: ["mic", "mute", "audio", "voice", "sound"], params: none, shortcut: "M",
    available: ctx => (ctx.media ? OK : no("Video is not set up on this server.", true)),
  }),
  define({
    id: "ui.toggleCamera", perceivable: false, title: "Turn your camera off or on", group: "talk", runs: "client", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Turns the caller's camera off or on in the video call.", tooltip: "Turn your camera off or on.", keywords: ["video", "camera", "webcam", "hide"], params: none, shortcut: "V",
    available: ctx => (ctx.media ? OK : no("Video is not set up on this server.", true)),
  }),
  define({
    id: "ui.retryCamera", perceivable: false, title: "Try camera again", group: "talk", runs: "client", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Opens the caller's camera anew without leaving the video call, after it could not be used (held by another app or tab, missing, or stopped).", tooltip: "Open your camera again, staying in the call: close it in the other app or tab first.", keywords: ["video", "camera", "webcam", "retry", "in use", "busy"], params: none,
    available: ctx => (ctx.media ? OK : no("Video is not set up on this server.", true)),
  }),
  define({
    id: "ui.leaveMedia", perceivable: false, title: "Leave the video call", group: "talk", runs: "client", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Turns the caller's camera and microphone off and leaves the video call. They keep their seat.", tooltip: "Turn your camera and microphone off and leave the call. You keep your seat.", keywords: ["video", "camera", "hang up", "stop", "call"], params: none,
    available: ctx => (ctx.media ? OK : no("Video is not set up on this server.", true)),
  }),
  define({
    id: "ui.showRoles", perceivable: false, title: "Read the roles", group: "help", runs: "client", effect: "read", confirm: "none", caller: "anyone", contexts: ["home", "lobby", "night", "day", "vote", "ended"],
    description: "Opens the role reference: every role, its team and its rule.", tooltip: "See every role and what it does.", keywords: ["rules", "help", "characters", "cards", "how to play"], params: none, shortcut: "R",
  }),
  define({
    id: "ui.showInPlay", perceivable: false, title: "See the roles in play", group: "help", runs: "client", effect: "read", confirm: "none", caller: "member", contexts: ["night", "day", "vote", "ended"],
    description: "Opens the roster of this game's deck: every character in play with how many copies exist, by team. Public: the deck only, never where a card is.", tooltip: "Every character in this game's deck, with counts, by team.", keywords: ["deck", "roster", "roles", "characters", "cards", "counts", "teams", "in play", "claims"], params: none, shortcut: "D",
  }),
  define({
    id: "ui.showAdvanced", perceivable: false, title: "Open the night order", group: "setup", runs: "client", effect: "read", confirm: "none", caller: "member", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Opens the night order panel: the order the night's actions resolve in (stacks, unpacking, warnings). The host edits it in the lobby; everyone else reads it.", tooltip: "The order the night's actions resolve in.", keywords: ["advanced", "night", "order", "stack", "configuration", "settings"], params: none,
  }),
  define({
    id: "ui.copyInvite", perceivable: false, title: "Copy the invite link", group: "room", runs: "client", effect: "read", confirm: "none", caller: "anyone", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Copies a link that opens this room.", tooltip: "Copy a link others can use to join this table.", keywords: ["share", "url", "code", "invite"], params: none,
  }),
  define({
    id: "ui.goHome", perceivable: false, title: "Go to the front page", group: "room", runs: "client", effect: "read", confirm: "none", caller: "anyone", contexts: ["lobby", "night", "day", "vote", "ended"],
    description: "Leaves the room's page without giving up the seat.", tooltip: "Back to the front page. You keep your seat.", keywords: ["home", "back", "exit"], params: none,
  }),
] as const satisfies readonly CommandDef[];

export type CommandId = (typeof COMMANDS)[number]["id"];
export const COMMAND: Record<string, CommandDef> = Object.fromEntries(COMMANDS.map(c => [c.id, c]));

const PHASE_WORDS: Record<Phase, string> = { home: "on the front page", lobby: "in the lobby", night: "at night", day: "during the day's discussion", vote: "during the vote", ended: "after the game" };
const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`);

/** Whether a command can run now, and if not, why. The one rule the server, the palette and every button share. */
export function availability(cmd: CommandDef, ctx: CommandContext, args?: Record<string, unknown>): Availability {
  if (!cmd.contexts.includes(ctx.phase)) return cmd.contextReasons?.[ctx.phase] ? no(cmd.contextReasons[ctx.phase]!) : no(`Only ${list(cmd.contexts.map(p => PHASE_WORDS[p]))}: the table is ${PHASE_WORDS[ctx.phase]} now.`, true);
  if (cmd.caller === "member" && !ctx.member) return no("Join the room first.", true);
  if (cmd.caller === "seated" && !ctx.seated) return no("You are watching this round.", true);
  if (cmd.caller === "host" && !ctx.host) return no("Only the host can do this.", !ctx.member);
  return cmd.available?.(ctx, args) ?? OK;
}

/** The room permission a grant needs for a room command. */
export function roomPermissionOf(cmd: CommandDef): RoomPermission {
  if (cmd.grantPermission) return cmd.grantPermission;
  if (cmd.caller === "host") return "host";
  if (cmd.effect === "read") return "view";
  if (cmd.group === "talk") return "chat";
  return "play";
}
/** Whether a command is served over MCP at all. */
export const onMcp = (cmd: CommandDef) => cmd.runs === "server" && !cmd.surfaces?.except.includes("mcp");
/** An account command: no room, no grant. Room creation and joining, and the connect.* commands. */
export const isAccountCommand = (cmd: CommandDef) => !!cmd.account || (cmd.contexts.length === 1 && cmd.contexts[0] === "home");
export const toolName = (id: string) => id.replace(".", "_");

/**
 * room_wait's modes. A room version is a list of named parts (round, phase, own night turn, chat count, votes, own
 * journal, settings, proclamations, own swap); each mode watches some of them. Shared so a proxy (sim/mcp-shim.ts) can
 * answer room_wait exactly as the server does.
 */
export const WAIT_PARTS: Record<string, string[]> = { any: ["r", "ph", "t", "c", "v", "j", "s", "d", "w"], phase: ["r", "ph"], chat: ["r", "ph", "c"], turn: ["r", "ph", "t"] };
const VERSION_PART = /^(ph|r|t|c|v|j|s|d|w)(.*)$/;
export function versionKey(version: string, until: string): string {
  // Parts are named by a known prefix: a greedy /^[a-z]+/ would swallow alphabetic values ("phnight", "tplan") into the
  // name, so a phase or turn change never registered for until "phase" or "turn".
  const parts = Object.fromEntries(version.split(".").map(x => { const m = VERSION_PART.exec(x); return m ? [m[1], m[2]] : [x, ""]; }));
  return (WAIT_PARTS[until] ?? WAIT_PARTS.any).map(k => `${k}${parts[k] ?? ""}`).join(".");
}

/**
 * Account tools: MCP operations of the account itself that are not app commands (the app shows all of this on its
 * own pages). Each names the account permission it needs; none needs a grant. Served by convex/mcp.ts.
 */
export interface AccountTool { id: string; title: string; description: string; scope: AccountScope | null; effect: Effect; params: z.ZodObject }
export const ACCOUNT_TOOLS: AccountTool[] = [
  {
    id: "account.view", title: "See this connection", scope: null, effect: "read", params: none,
    description: "Returns the person this connection acts for (their name), its account permissions, and the room grants it holds now (room code, permissions, when each expires; never the codes themselves). Start here.",
  },
  {
    id: "rooms.list", title: "List your tables", scope: "rooms:list", effect: "read", params: none,
    description: "Lists the tables the person sits at: each room's code, their name there, whether they host it, its phase and how many players it has. To act in one, get a grant for it with grant_request.",
  },
  {
    id: "grant.request", title: "Ask for a grant to a room", scope: "grants:request", effect: "write",
    params: z.object({
      room: z.string().trim().length(4).describe("The room's four-letter code."),
      permissions: permissionList.describe("What you ask to do there: \"view\" (see the table; always included), \"play\" (night rules, votes, day powers, sit out, leave), \"chat\" (talk at the table as the person), \"host\" (setup, presets, start and end games; only if they host it). Ask for no more than you need: the person may grant less."),
      reason: z.string().trim().max(300).optional().describe("One sentence the person sees on the grant page: what you will do there."),
    }).strict(),
    description: "Asks the person you act for to grant you access to one room. Returns `url`, a page on the Centaur Werewolf site: give it to the person and ask them to open it, sign in, choose what to grant and approve. Then call grant_await with `request`. Every room tool then takes the room's code (or the grant code grant_await returns) as its `grant` argument. If this connection already holds a grant for the room that covers what you ask, it answers `alreadyGranted` at once. A request lasts 10 minutes. The code works only in that room, only for the permissions granted, only through this connection, until it expires or the person revokes it.",
  },
  {
    id: "grant.await", title: "Wait for a grant", scope: "grants:request", effect: "read",
    params: z.object({
      request: z.string().trim().min(20).max(120).describe("The request id grant_request returned."),
      seconds: z.number().int().min(1).max(25).default(20).describe("How long to wait for the person's answer."),
    }).strict(),
    description: "Waits for the person's answer to a grant request. Returns `status`: \"pending\" (not answered yet: call again), \"denied\", \"expired\", or \"granted\" with `grant` (the code: pass it as the `grant` argument of every room tool for that room), the room, the permissions granted and when it expires. The code is given out once; if it is lost, the room's four-letter code works as `grant` too, for as long as the grant lasts.",
  },
  {
    id: "grant.release", title: "Give up a grant", scope: "grants:request", effect: "destructive",
    params: z.object({ grant: z.string().trim().min(4).max(120).describe("The grant to give up: the room's four-letter code, or its grant code.") }).strict(),
    description: "Gives up one of this connection's grants at once (when you are done at a table).",
  },
  ...(["preset.import", "preset.rename", "preset.duplicate", "preset.delete"] as const).map(id => {
    const c = COMMAND[id];
    return { id, title: c.title, scope: "presets:write" as const, effect: c.effect, params: c.params, description: c.description };
  }),
];
export const ACCOUNT_TOOL: Record<string, AccountTool> = Object.fromEntries(ACCOUNT_TOOLS.map(t => [toolName(t.id), t]));

/** How a tool is reached over MCP: an account tool, an account command, or a room command (with its grant). */
export type McpAccess =
  | { kind: "tool"; tool: AccountTool }
  | { kind: "account"; cmd: CommandDef; scope: AccountScope | null }
  | { kind: "room"; cmd: CommandDef; permission: RoomPermission; scope: AccountScope | null; grantOptional: boolean };
const BY_TOOL: Record<string, McpAccess> = Object.fromEntries([
  ...COMMANDS.filter(c => onMcp(c)).map(c => [toolName(c.id), isAccountCommand(c)
    ? { kind: "account", cmd: c, scope: c.mcpScope ?? null }
    : { kind: "room", cmd: c, permission: roomPermissionOf(c), scope: c.mcpScope ?? null, grantOptional: !!c.grantOptional }] as const),
  ...ACCOUNT_TOOLS.map(t => [toolName(t.id), { kind: "tool", tool: t }] as const),
]);
export const mcpAccess = (name: string): McpAccess | null => BY_TOOL[name] ?? null;

const PERMISSION_WORDS: Record<RoomPermission, string> = { view: "view", play: "play", chat: "chat", host: "host" };
const grantArg = (optional: boolean, permission: RoomPermission) =>
  z.string().trim().min(4).max(120).describe(`Your grant for the room, which must include the "${PERMISSION_WORDS[permission]}" permission: the room's four-letter code (once this connection holds a grant there: see account_view), or the grant code grant_await returned.${optional ? " Optional: without one this answers for your account alone." : ""}`);

/**
 * The MCP tool list for a connection's account permissions. It does not change with the phase or the grants held,
 * because MCP clients read it once: a tool that cannot run now answers with the reason. Room tools are listed when the
 * connection may ask for grants; each takes the grant code as its `grant` argument.
 */
export function toolDefinitions(scopes: readonly AccountScope[] = SCOPE_ORDER) {
  const has = (s: AccountScope | null) => s === null || scopes.includes(s);
  const annotations = (effect: Effect) => ({ readOnlyHint: effect === "read", destructiveHint: effect === "destructive", openWorldHint: false });
  const out: { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations: ReturnType<typeof annotations> }[] = [];
  for (const [name, a] of Object.entries(BY_TOOL)) {
    if (a.kind === "tool") {
      if (has(a.tool.scope)) out.push({ name, title: a.tool.title, description: a.tool.description, inputSchema: z.toJSONSchema(a.tool.params, { io: "input" }) as Record<string, unknown>, annotations: annotations(a.tool.effect) });
      continue;
    }
    const c = a.cmd;
    if (a.kind === "account") {
      if (has(a.scope)) out.push({ name, title: c.title, description: c.description, inputSchema: z.toJSONSchema(c.params, { io: "input" }) as Record<string, unknown>, annotations: annotations(c.effect) });
      continue;
    }
    // A room tool: listed when the connection can get a grant, or (grant optional) when it may run without one.
    const withGrant = scopes.includes("grants:request") && (a.grantOptional || has(a.scope));
    const without = a.grantOptional && has(a.scope);
    if (!withGrant && !without) continue;
    const params = c.params.extend({ grant: withGrant ? (a.grantOptional ? grantArg(true, a.permission).optional() : grantArg(false, a.permission)) : grantArg(true, a.permission).optional() });
    const needs = a.scope && !a.grantOptional ? ` It also needs the account permission "${a.scope}".` : "";
    out.push({ name, title: c.title, description: `${c.description} [Room tool: pass \"grant\", a grant code for the room with the \"${a.permission}\" permission.${needs}]`, inputSchema: z.toJSONSchema(params, { io: "input" }) as Record<string, unknown>, annotations: annotations(c.effect) });
  }
  return out;
}
