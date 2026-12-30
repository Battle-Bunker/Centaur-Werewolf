import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

const grant = v.union(v.literal("read"), v.literal("act"), v.literal("host"));

export default defineSchema({
  rooms: defineTable({
    code: v.string(),
    phase: v.union(v.literal("lobby"), v.literal("night"), v.literal("day"), v.literal("vote"), v.literal("ended")),
    /** Incremented at every deal, so a timer scheduled for an earlier round does nothing. */
    round: v.number(),
    host: v.optional(v.id("players")),
    settings: v.object({
      deck: v.array(v.string()), centerCount: v.number(), duskSeconds: v.number(), daySeconds: v.number(),
      /** Legacy: the length of a night turn, from before the night resolved at once. Ignored. */
      turnSeconds: v.optional(v.number()),
      /** The vote phase's length; 20 s when absent. */
      voteSeconds: v.optional(v.number()),
      /** Rule variants (shared/settings.ts); missing ones take their defaults. */
      rules: v.optional(v.record(v.string(), v.union(v.boolean(), v.number(), v.string()))),
      /** The table's own night order: night action ids (shared/nightOrder.ts `nightSchedule`); absent for the default order. */
      nightOrder: v.optional(v.array(v.string())),
      /** Required cards (shared/mustDeal.ts): per team, roles of which at least one is dealt to a player; absent for none. */
      mustDeal: v.optional(v.record(v.string(), v.array(v.string()))),
      /** Play-test tables only: a fixed seed, seating and/or cards for the next deal. */
      fixedDeal: v.optional(v.object({ seed: v.optional(v.number()), seats: v.optional(v.array(v.id("players"))), cards: v.optional(v.array(v.string())), nightSeed: v.optional(v.number()) })),
    }),
    /** A play-test table: chosen at creation, shown to everyone; its host may fix the deal and sees every card. */
    playtest: v.optional(v.boolean()),
    /** The game in progress (convex/game.ts `Game`). It holds hidden information: only convex/rooms.ts reads it out. */
    game: v.optional(v.any()),
    /**
     * The preset this room's setup was last loaded from or saved as (convex/presets.ts), and the setup as it was then
     * (canonical JSON), to tell whether it has been changed since. `by`: the owner key of who loaded it.
     */
    preset: v.optional(v.object({ name: v.string(), source: v.union(v.literal("builtin"), v.literal("mine"), v.literal("import")), ref: v.optional(v.string()), by: v.optional(v.string()), loaded: v.string() })),
    /** When a video-call token was last issued for this room (convex/media.ts): rooms that never used video are never synced to LiveKit. */
    mediaAt: v.optional(v.number()),
    /** The game whose log (`gameLog`) has begun: its first entry keeps the table as it stood (convex/recorded.ts). */
    logged: v.optional(v.number()),
    /**
     * AI players at this table (convex/ai.ts): which driver answers their turns ("server": a Convex action calling the
     * Anthropic API, only where ANTHROPIC_API_KEY is set; "external": a runner process holding this room's runner key,
     * stored as a hash), and the model tier the server driver uses.
     */
    ai: v.optional(v.object({ driver: v.union(v.literal("server"), v.literal("external")), tier: v.union(v.literal("strong"), v.literal("fast")), runnerKeyHash: v.optional(v.string()),
      /** Simulations: the discussion ends after this much talk, measured as if spoken aloud (shared/ai.ts spokenSeconds). */
      talkSeconds: v.optional(v.number()),
      /** Simulations: names for the AI players, in the order they are added. */
      names: v.optional(v.array(v.string())) })),
  }).index("code", ["code"]).index("runner", ["ai.runnerKeyHash"]),

  players: defineTable({
    room: v.id("rooms"),
    /**
     * The signed-in person this seat belongs to (convex/identity.ts): a Better Auth user id, or `dev:<token>` under the
     * development bypass. A bot has none; neither has a player from before accounts, whom nobody can be again.
     */
    user: v.optional(v.string()),
    /** Before accounts: the secret a browser kept in localStorage. Kept so old rows still validate; never read. */
    token: v.optional(v.string()),
    /** The name this player chose for this room. */
    name: v.string(),
    /** Their account's picture when they sat down, if any. Shown to the table; the account's email never is. */
    image: v.optional(v.string()),
    bot: v.boolean(),
    /**
     * An AI player (convex/ai.ts): no account of its own; the signed-in host who added it is the responsible person.
     * It plays through the same dispatcher as everyone, and is marked as AI at the table and in the result.
     */
    ai: v.optional(v.object({ addedBy: v.id("players") })),
    /** A member who watches the next games instead of taking a seat (a host running an all-AI table). Lobby setting. */
    sitOut: v.optional(v.boolean()),
    /** The last heartbeat (convex/presence.ts): the only source of what others see of this player's connection. */
    lastSeenAt: v.optional(v.number()),
  }).index("room", ["room"]).index("user", ["user", "room"]),

  /**
   * What the video call looked like from one browser, for one join (src/app/mediaDiag.ts `MediaReport`): kept for the
   * people fixing video, read with `npx convex data mediaReports`. Written only by `media.report`, one row per join,
   * replaced as the call goes on. Never shown at the table.
   */
  mediaReports: defineTable({
    room: v.id("rooms"),
    player: v.id("players"),
    /** The join it describes (random, per join). */
    session: v.string(),
    at: v.number(),
    /** One line: the problems seen, or "ok". */
    summary: v.string(),
    /** The whole report, as JSON. */
    report: v.string(),
  }).index("room", ["room", "at"]).index("session", ["player", "session"]),

  /**
   * Everything that happened at a table, in order: one row per transaction that changed something, with what was done and
   * every stored value it changed (convex/recorded.ts, shared/gameLog.ts). Rows are never changed or deleted, whatever
   * becomes of the room. It rebuilds a game exactly as it was at any moment. It holds hidden information and no player
   * is ever served it: read with `npx convex data gameLog` (docs/architecture.md, "The game log").
   */
  gameLog: defineTable({
    room: v.id("rooms"),
    code: v.string(),
    /** The game it belongs to (convex/scope.ts `talkGame`): the lobby counts to the game that follows. */
    game: v.number(),
    at: v.number(),
    /** The commit the server ran (shared/buildId.ts): the rules and card texts of that moment. */
    build: v.string(),
    /** On a game's first row: the room and its players just before. */
    start: v.optional(v.object({ room: v.optional(v.any()), players: v.array(v.object({ id: v.string(), doc: v.any() })) })),
    acts: v.array(v.object({ id: v.string(), via: v.string(), seat: v.optional(v.number()), player: v.optional(v.string()), args: v.optional(v.any()) })),
    changes: v.array(v.object({ t: v.string(), id: v.string(), act: v.optional(v.number()), ops: v.array(v.object({ p: v.array(v.union(v.string(), v.number())), v: v.optional(v.any()), kept: v.optional(v.boolean()) })) })),
    hash: v.string(),
  }).index("game", ["room", "game"]).index("code", ["code", "game"]),

  /**
   * One row per resolved round (convex/game.ts `recordRound`), written when the vote is counted and never deleted or
   * changed (a re-deal or Play again does not touch it): what was dealt, what each seat ended holding, the votes, who was
   * eliminated and how each counted, and who won. For reconstructing a game after the room has moved on; read with
   * `npx convex data roundResults` (docs/architecture.md). Never shown at the table.
   */
  roundResults: defineTable({
    room: v.id("rooms"),
    code: v.string(),
    /** `rooms.round` of the game: the game number within the room. */
    round: v.number(),
    at: v.number(),
    seats: v.array(v.object({
      name: v.string(),
      /** The card dealt; the card held at the count (as printed); the character it played as (a copier's copy). */
      dealt: v.string(), held: v.string(), playedAs: v.string(),
      team: v.string(),
      vote: v.union(v.number(), v.null()),
      randomVote: v.boolean(),
      votesAgainst: v.number(),
      eliminated: v.boolean(),
      /** How the elimination counted (shared/engine.ts `Counted`): its kind and the sentence shown. */
      counted: v.optional(v.object({ as: v.string(), text: v.string() })),
      won: v.boolean(),
    })),
    center: v.array(v.string()),
    dealtCenter: v.array(v.string()),
    eliminated: v.array(v.number()),
    winningTeam: v.string(),
    winners: v.array(v.number()),
    burned: v.boolean(),
    /** The Pyre won, by a burning or by surviving a Kindler hunt; and the hunt's Kindlers held and eliminated (absent: no hunt, or an older row). */
    pyreWon: v.optional(v.boolean()),
    hunt: v.optional(v.object({ held: v.number(), down: v.number() })),
    wolvesDown: v.number(),
    centaursDown: v.number(),
    headline: v.string(),
    notes: v.array(v.string()),
    /** The rules in force (shared/settings.ts `Rules`) and the deck, as they were. */
    rules: v.any(),
    deck: v.array(v.string()),
    dealSeed: v.optional(v.number()),
    fingerprint: v.optional(v.string()),
  }).index("room", ["room", "round"]).index("code", ["code", "at"]),

  /**
   * Saved presets (shared/presets.ts): a named snapshot of a room's whole configuration, belonging to `owner`
   * (convex/presets.ts `ownerKey`: the only reader and writer of that field). `config` is plain JSON of bounded size,
   * checked on the way in and again, value by value, when it is loaded into a room.
   */
  presets: defineTable({
    owner: v.string(),
    name: v.string(),
    /** The preset format it was written in (PRESET_VERSION then). */
    version: v.number(),
    config: v.any(),
    updatedAt: v.number(),
  }).index("owner", ["owner"]),

  /** Table talk. Public to everyone in the room. */
  messages: defineTable({
    room: v.id("rooms"),
    round: v.number(),
    /**
     * The game it belongs to (convex/scope.ts `talkGame`): every view shows the current game's talk only. Older games'
     * messages stay stored. Absent on messages from before talk was kept per game: those belong to no current game.
     */
    game: v.optional(v.number()),
    phase: v.string(),
    player: v.id("players"),
    name: v.string(),
    text: v.string(),
    /** How it was sent: by the person at the app, or by an assistant acting for them over MCP. */
    via: v.union(v.literal("app"), v.literal("agent"), v.literal("ai")),
    /** signed: the game vouches it came from the player dealt Signet. unsigned: the sender's name is withheld until the game ends. */
    mark: v.optional(v.union(v.literal("signed"), v.literal("unsigned"))),
    /** An authenticated message: the role whose seal it carries ("signet", "notary"). Real and forged look identical. */
    seal: v.optional(v.string()),
    /** A forged seal: revealed only after its game has ended. */
    forged: v.optional(v.boolean()),
  }).index("room", ["room"]).index("game", ["room", "game"]),

  /**
   * A player's private suspicion tokens for one game (shared/suspicions.ts): the seat ("2") or centre card ("c0") → the
   * tokens they put on it. Read only
   * by that player's own view; the game never reads them and nobody else ever sees them. One row per player per round.
   */
  suspicions: defineTable({
    room: v.id("rooms"),
    round: v.number(),
    player: v.id("players"),
    tokens: v.record(v.string(), v.array(v.string())),
  }).index("player", ["room", "round", "player"]),

  /**
   * AI players' turns (convex/ai.ts): one decision asked of one AI seat. The server decides when a turn exists; a
   * driver claims it, builds the request from that seat's own view, and answers with a structured decision, which the
   * server applies through the dispatcher. The votes of one `batch` are released together; spoken words are
   * heard one at a time, as they are said.
   */
  aiTurns: defineTable({
    room: v.id("rooms"),
    round: v.number(),
    player: v.id("players"),
    seat: v.number(),
    kind: v.union(v.literal("plan"), v.literal("speak"), v.literal("vote")),
    batch: v.number(),
    /** Legacy: an opening statement (a rule removed 24 Dec 2026). Ignored. */
    opening: v.optional(v.boolean()),
    /** Speak turns: asked in a silence; what the seat was about to say when others spoke, and how often that happened in a row. */
    quiet: v.optional(v.boolean()),
    draft: v.optional(v.string()),
    redrafts: v.optional(v.number()),
    /** Others spoke before this answer could be heard: none of it reached the table. */
    unsaid: v.optional(v.boolean()),
    status: v.union(v.literal("pending"), v.literal("claimed"), v.literal("answered"), v.literal("applied"), v.literal("dropped")),
    createdAt: v.number(),
    deadline: v.number(),
    claimedAt: v.optional(v.number()),
    claimedBy: v.optional(v.string()),
    answeredAt: v.optional(v.number()),
    /** How many table-talk messages the seat had seen when its request was built (the next turn's delta starts there). */
    chatSeen: v.optional(v.number()),
    answer: v.optional(v.any()),
    /** The seat's private notes after this turn: carried into its next request. */
    notes: v.optional(v.string()),
    /** Conversation format (shared/ai.ts): the user message sent, the model's reply as given, and the seat block then. */
    sent: v.optional(v.string()),
    reply: v.optional(v.any()),
    seatBlock: v.optional(v.string()),
    /** Who answered and what it cost (reported by the driver), and anything refused when the answer was applied. */
    meta: v.optional(v.any()),
    errors: v.optional(v.array(v.string())),
  }).index("room", ["room", "round"]).index("status", ["status"]),

  /** Per room: the AI day scheduler's state (convex/ai.ts). */
  aiState: defineTable({
    room: v.id("rooms"),
    round: v.number(),
    batch: v.number(),
    /** When the floor is offered next, if that is scheduled. */
    tickAt: v.optional(v.number()),
    /** Legacy (speaking rounds, until 24 Dec 2026). Ignored. */
    open: v.optional(v.boolean()),
    dayBatches: v.optional(v.number()),
  }).index("room", ["room"]),

  /**
   * An assistant's connection to a person's ACCOUNT (docs/auth.md, "Assistants"): what it may do outside any room
   * (`scopes`, shared/commands.ts AccountScope). It acts in a room only with a grant (`grants`). Only SHA-256 hashes of
   * secrets are stored. kind "key": a pasted bearer key. kind "oauth": an access token with a rotating refresh token.
   *
   * Rows from before account connections carry `player`, `room` and `permission` and no `user`: they no longer work
   * (convex/mcpAuth.ts `resolve`), and are kept only so they still validate.
   */
  credentials: defineTable({
    tokenHash: v.string(),
    /** The person it acts for (`players.user`), and their name and picture when they connected it (seats it opens take them). */
    user: v.optional(v.string()),
    userName: v.optional(v.string()),
    userImage: v.optional(v.string()),
    scopes: v.optional(v.array(v.string())),
    player: v.optional(v.id("players")),
    room: v.optional(v.id("rooms")),
    permission: v.optional(grant),
    label: v.string(),
    kind: v.union(v.literal("key"), v.literal("oauth")),
    clientId: v.optional(v.string()),
    expiresAt: v.number(),
    revokedAt: v.optional(v.number()),
    lastUsedAt: v.optional(v.number()),
    refreshHash: v.optional(v.string()),
    refreshExpiresAt: v.optional(v.number()),
    /** The refresh token this one replaced, kept briefly so a replay revokes the grant. */
    retiredRefreshHash: v.optional(v.string()),
  }).index("token", ["tokenHash"]).index("player", ["player"]).index("user", ["user"]).index("refresh", ["refreshHash"]).index("retired", ["retiredRefreshHash"]),

  /**
   * A grant: one connection's access to one room, as one seat, with chosen room permissions (shared/commands.ts
   * RoomPermission), until it expires. It starts as a request the assistant makes (grant_request) and the person answers
   * on the site's grant page; the assistant collects the code once (grant_await). Only the code's hash is stored, and a
   * code works only when presented by the connection that asked for it (convex/grants.ts).
   */
  grants: defineTable({
    /** Hash of the request id: in the grant page's address, and what the assistant collects the code with. */
    requestHash: v.string(),
    credential: v.id("credentials"),
    user: v.string(),
    room: v.id("rooms"),
    asked: v.array(v.string()),
    /** The assistant's own words to the person. Untrusted: shown as such. */
    reason: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("denied"), v.literal("issued")),
    /** Until when the request can be answered and its code collected. */
    requestExpiresAt: v.number(),
    /** Set on approval: the seat it acts as, what was granted, and until when. */
    player: v.optional(v.id("players")),
    permissions: v.optional(v.array(v.string())),
    expiresAt: v.optional(v.number()),
    codeHash: v.optional(v.string()),
    revokedAt: v.optional(v.number()),
    lastUsedAt: v.optional(v.number()),
  }).index("request", ["requestHash"]).index("code", ["codeHash"]).index("credential", ["credential"]).index("player", ["player"]).index("user", ["user"]),

  /** OAuth clients registered by dynamic client registration (RFC 7591). Public clients only. */
  oauthClients: defineTable({
    clientId: v.string(),
    name: v.string(),
    redirectUris: v.array(v.string()),
    /** Hash of the registration metadata: the same metadata gets the same client. */
    metaHash: v.string(),
  }).index("clientId", ["clientId"]).index("meta", ["metaHash"]),

  /** One pass through the OAuth authorization-code flow, from /oauth/authorize to the token exchange. */
  oauthRequests: defineTable({
    keyHash: v.string(),
    clientId: v.string(),
    clientName: v.string(),
    redirectUri: v.string(),
    state: v.optional(v.string()),
    challenge: v.string(),
    /** Before account connections: the seat permission asked for. */
    scope: v.optional(grant),
    /** The account permissions asked for (from the `scope` parameter; all of them when it names none we know). */
    scopes: v.optional(v.array(v.string())),
    expiresAt: v.number(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("denied"), v.literal("released"), v.literal("used")),
    /** Set on approval: the account, and the account permissions granted. (`player`, `room`, `permission`: before account connections.) */
    user: v.optional(v.string()),
    userName: v.optional(v.string()),
    userImage: v.optional(v.string()),
    granted: v.optional(v.array(v.string())),
    player: v.optional(v.id("players")),
    room: v.optional(v.id("rooms")),
    permission: v.optional(grant),
    /** Hash of the secret only the approving browser holds: the code is released to that browser alone. */
    completionHash: v.optional(v.string()),
    codeHash: v.optional(v.string()),
    /** The credential the code produced, so a replayed code revokes it. */
    credential: v.optional(v.id("credentials")),
  }).index("key", ["keyHash"]).index("code", ["codeHash"]),
});
