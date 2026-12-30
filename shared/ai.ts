/**
 * The AI turn contract, shared by the server (convex/ai.ts) and both drivers (the external runner sim/ai-runner.ts and
 * the server driver in convex/ai.ts). Pure: no Convex, no network.
 *
 * A TURN is one decision asked of one AI seat: PLAN its night rules, SPEAK (one message or a pass, plus notes and an
 * intent), or VOTE. The server decides when a turn exists. The request is built from that seat's OWN view, the same
 * object the MCP `room_view` returns to an assistant connected for that seat (convex/agent.ts `view`, the secrecy
 * boundary), plus the public rules text and the seat's own notes from its previous turn. Nothing else goes in, so a
 * request can never hold anything the seat's own view does not.
 *
 * Request layout, for prompt caching (stable first):
 *   system = prompt pack (shared/aiPrompt.ts: identical everywhere)
 *          + table digest (the game's rules, the deck, its rule settings and night order: identical for every seat of
 *            a table, and across tables with the same setup)
 *   user   = the seat block (who you are, what you learned at night: stable through the day)
 *          + the turn block (the table talk so far with the new part marked, what is asked now, your notes)
 * The answer is ONE JSON object, validated here, then turned into registry commands (`commandsFor`) that the server
 * dispatches as that player, through the same dispatcher and checks as a person's.
 */
import { z } from "zod";
import { ROLE } from "./roles";
import { playerPrompt } from "./aiPrompt";
import { claimLedger } from "./claims";

export type AiTurnKind = "plan" | "speak" | "vote";
export type AiTier = "strong" | "fast";
export const AI_TIERS: Record<AiTier, string> = { strong: "Strong (slower, sharper)", fast: "Fast (cheaper, quicker)" };
/** At most this many AI players at a table. */
export const AI_MAX_SEATS = 11;

/** The scheduler's pace (convex/ai.ts). There is no cap on talking: the discussion's clock is the limit. */
export const AI_LIMITS = {
  /** A turn not answered by then is dropped (ms). */
  answerMs: 120_000,
  /** How long one seat may compose before another may speak instead (ms). */
  floorMs: 30_000,
  /** With people at the table: the pause after a message before an AI player takes the floor (ms). */
  breathMs: 3500,
  /** With people at the table: words are heard this long after the seat got the floor, at random in between (ms). */
  paceMs: [5000, 14_000],
  /** With people at the table: a seat interrupted this often in a row speaks up anyway. */
  redrafts: 2,
  /** A seat named in what it has not answered yet is this much likelier to speak next. */
  namedWeight: 4,
  /** A seat that said it is ready is asked again after this many new messages, or if it is named. */
  readyStirs: 3,
  /** A safety stop against a runaway table, far above any real talk: speaking turns per AI seat per discussion. */
  runawayTurns: 60,
  /** Characters per message. */
  sayMax: 600,
  /** After a message that puts a question to someone by name, how often that person is the next to have the floor. */
  answersNext: 0.8,
  /** Table clock (AI-only tables that ask for it): seconds a message takes to say, plus characters said per second (about 150 words a minute). */
  beatS: 2,
  charsPerS: 14,
};

/** How long these messages take to say aloud, in seconds: the clock of a table of AI players, whose own thinking takes minutes a person never needs. */
export const spokenSeconds = (texts: readonly string[]) => texts.reduce((s, t) => s + AI_LIMITS.beatS + t.length / AI_LIMITS.charsPerS, 0);

const wordRe = (w: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu");
/** Is this player meant by name or seat number? */
export const mentions = (text: string, name: string, seat: number) => wordRe(name).test(text) || new RegExp(`seat ${seat}\\b`, "i").test(text);
/** The seats a message puts a question to: those named in a sentence that ends in a question mark, never the speaker. */
export function askedBy(text: string, speaker: number | null, players: readonly { seat: number; name: string }[]): number[] {
  const questions = text.match(/[^.!?\n]*\?/g) ?? [];
  return players.filter(p => p.seat !== speaker && questions.some(q => mentions(q, p.name, p.seat))).map(p => p.seat);
}

// ───────────── what the view looks like (the fields read here; convex/agent.ts `view`) ─────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
export type SeatView = Record<string, any>;

export interface TurnInput {
  kind: AiTurnKind;
  view: SeatView;
  /** The public rules text (convex/agent.ts RULES, the part about the game itself). */
  rulesText: string;
  /** The seat's notes from its previous turn this game. */
  notes?: string;
  /** How many chat messages the seat had already seen at its previous turn (the delta starts there). */
  chatSeen?: number;
  /** Asked because the table has gone quiet. */
  quiet?: boolean;
  /** What the seat was about to say when others spoke first (nobody heard it). */
  draft?: string;
  /** Heuristic ids of the prompt pack (default: the pack's default set). */
  heuristics?: string[];
  /**
   * The conversation format: this seat's earlier turns of this game, oldest first ([] for its first turn). Each turn
   * then sends only what is new (the seat block if it changed, the new table talk, the ask) after the earlier turns
   * and answers, so everything before it is a cache read and the model keeps its own memory (no notes to rewrite).
   * Absent: the one-shot format (the whole state and the seat's notes in every request).
   */
  conversation?: PriorTurn[];
  /**
   * Conversation format for a seat that is one long agent session (sim/seat.ts): as `conversation`, but each answer still
   * carries a one-line score card in "notes", which the game records keep.
   */
  scoreCard?: boolean;
  /** Seconds of talk left on the table clock (spokenSeconds), where the table has one. */
  talkLeft?: number;
  /** Deduction aids to add to SPEAK and VOTE requests (AI_AIDS ids; default none). */
  aids?: string[];
}

/** Deduction aids a runner may ask for (shared/claims.ts, docs/research/deduction-aids.md). */
export const AI_AIDS = ["claim-ledger", "liar-teams"] as const;

/** The claim ledger for this seat's view (public talk and deck only). */
export function ledgerFor(view: SeatView, opts: { liarTeams?: boolean } = {}): string {
  const t = view.table;
  if (!t) return "";
  const chat = ((view.chat ?? []) as { n: number; from: string; seat: number | null; text: string; phase: string }[]).filter(m => m.phase === "day");
  const deck = (t.deck as { id: string; copies: number }[]).map(d => ({ id: d.id, name: ROLE[d.id]?.name ?? d.id, team: ROLE[d.id]?.team ?? "", copies: d.copies }));
  const players = ((view.players ?? []) as { seat: number | null; name: string }[]).filter(p => p.seat !== null) as { seat: number; name: string }[];
  return claimLedger({ chat, deck, players, center: t.centreCards ?? 0, you: view.you?.seat ?? null, liarTeams: opts.liarTeams });
}
/** One earlier turn of a seat, as sent and answered (conversation format). */
export interface PriorTurn {
  /** The user message that was sent. */
  user: string;
  /** The answer as the model gave it: its content blocks (thinking included, unchanged) or its text. */
  reply: unknown;
  /** The seat block as of that turn (a new one is sent only when it changed). */
  seatBlock: string;
  /** Table-talk messages seen by that turn. */
  chatSeen: number;
}
export type ConversationMessage = { role: "user" | "assistant"; content: unknown };
export interface AiRequest {
  kind: AiTurnKind;
  system: string;
  user: string;
  /** The prompt pack's version (recorded with every answer). */
  promptVersion: string;
  chatCount: number;
  /** Conversation format: the whole message list (earlier turns, then `user`), and this turn's seat block. */
  messages?: ConversationMessage[];
  seatBlock?: string;
}

// ───────────── the request ─────────────

const lines = (xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join("\n");
const slotText = (s: { k: string; i: number }) => JSON.stringify({ k: s.k, i: s.i });

/** The table digest: everything about this table that is the same for every seat (and every turn of the game). */
export function tableDigest(view: SeatView, rulesText: string): string {
  const t = view.table;
  if (!t) return "";
  const roles = (t.deck as { id: string; role: string; team: string; copies: number; doesTheSameAtNightAs?: string }[]).map(d =>
    `- ${d.role} (id "${d.id}") x${d.copies}, ${d.team}${d.doesTheSameAtNightAs ? `, does the same at night as the ${d.doesTheSameAtNightAs}` : ""}: ${ROLE[d.id]?.rules ?? ""}`);
  const order = (t.nightOrder?.entries ?? []) as { position: number; name: string; does: string; performedBy: string[]; cards: number; kind: string }[];
  return lines([
    "# The game's rules",
    rulesText.trim(),
    "",
    "# This table",
    `Deck: ${t.deckSize} cards, ${t.centreCards} in the centre, one per player. By team: ${(t.deckByTeam as { team: string; cards: number }[]).map(x => `${x.team} ${x.cards}`).join(", ")}.`,
    t.werewolves,
    ...((t.requiredCards ?? []) as string[]).map(r => `Certain about the deal: ${r}`),
    "Cards in the deck:",
    ...roles,
    "",
    `Night order (${t.nightOrder?.inForce ?? "default"}):`,
    ...order.map(e => `${e.position}. ${e.name} [${e.performedBy.join(", ")}${e.cards > 1 ? ` x${e.cards}` : ""}]: ${e.does}${e.kind.startsWith("one card") ? "" : ` (${e.kind})`}`),
    "",
    "Rule settings:",
    ...(t.rules as { title: string; means: string }[]).map(r => `- ${r.title}: ${r.means}`),
    t.nightNoise ? `Night noise: ${typeof t.nightNoise === "string" ? t.nightNoise : JSON.stringify(t.nightNoise)}` : null,
    "",
    "What this deck means for anything you see or hear:",
    ...(t.caveats as string[]).map(c => `- ${c}`),
    `Timers: night planning ${t.timersSeconds?.nightPlanning}s, discussion ${t.timersSeconds?.discussion}s, vote ${t.timersSeconds?.vote}s.`,
  ]);
}

/** The seat block: who this seat is and what it knows privately. */
export function seatBlock(view: SeatView): string {
  const you = view.you ?? {};
  const players = (view.players ?? []) as { seat: number | null; name: string; you: boolean }[];
  const status = you.status ?? {};
  const timeline = (view.nightTimeline ?? []) as { position: number; name: string; yourEvents: string[]; yourPlaceInThisStack?: string }[];
  const mine = timeline.filter(r => r.yourEvents.length);
  return lines([
    "# You",
    `You are ${you.name}, seat ${you.seat}. You were dealt: ${you.dealt ? `${you.dealt.name} (${you.dealt.team}). Its rule: ${you.dealt.rule}` : "nothing (watching)"}`,
    status.bitten ? `BITTEN by ${status.bitten.by}: ${status.winsBy}` : status.heir ? `HEIR: ${status.winsBy}` : status.winsBy ? `You win ${status.winsBy.replace(/^By/, "by")}` : null,
    view.copier ? `Copier: ${view.copier.became ? `you copied the ${view.copier.became}. ${view.copier.note}` : view.copier.note}` : null,
    `Players, clockwise: ${players.map(p => `seat ${p.seat} ${p.name}${p.you ? " (you)" : ""}`).join(" · ")}`,
    mine.length ? "\n# Your night (where your events sat in the night order; only you know these)" : null,
    ...mine.map(r => `${r.position}. ${r.name}${r.yourPlaceInThisStack ? ` (you were ${r.yourPlaceInThisStack} in this stack)` : ""}: ${r.yourEvents.join(" ")}`),
    !mine.length && (view.learned ?? []).length ? `\n# What you learned at night\n${(view.learned as string[]).join("\n")}` : null,
    (view.proclamations ?? []).length ? `\n# Proclamations (public)\n${(view.proclamations as { says: string }[]).map(p => `- ${p.says}`).join("\n")}` : null,
    (view.revealed ?? []).length ? `\n# Revealed to everyone\n${(view.revealed as { says: string; note: string }[]).map(r => `- ${r.says} ${r.note}`).join("\n")}` : null,
    (view.marks ?? []).length ? `\n# Public marks\n${(view.marks as { what: string; on: string; note: string | null }[]).map(m => `- ${m.what} on ${m.on}${m.note ? `: ${m.note}` : ""}`).join("\n")}` : null,
  ]);
}

/** The table talk: every message of this game, with the new ones (since the seat's last turn) marked. */
function talk(view: SeatView, chatSeen: number, onlyNew = false): string {
  const all = ((view.chat ?? []) as { n: number; from: string; text: string; phase: string; yours?: boolean }[]).filter(m => m.phase !== "lobby");
  if (onlyNew) {
    const me = `${view.you?.name} (seat ${view.you?.seat})`;
    const fresh = all.filter(m => m.n >= chatSeen && !m.yours && m.from !== me); // its own messages are in its own replies
    return fresh.length ? lines([`# New table talk (${fresh.length})`, ...fresh.map(m => `[${m.n}] ${m.from}: ${m.text}`)]) : "# New table talk\n(nothing new)";
  }
  const chat = all;
  if (!chat.length) return "# Table talk\n(nothing said yet)";
  const fresh = chat.filter(m => m.n >= chatSeen).length;
  return lines([
    `# Table talk (${chat.length} message${chat.length === 1 ? "" : "s"}${chatSeen > 0 && fresh ? `; the last ${fresh} are new since your last turn` : ""})`,
    ...chat.map(m => `[${m.n}] ${m.from}${m.yours ? " (yours)" : ""}: ${m.text}`),
  ]);
}

const NOTES_FIELD = `"notes": "<your private notes>", `;
const SCORE_FIELD = `"notes": "<your score card, one line: what you have claimed, whom you suspect>", `;

/** What anybody at a real table notices without counting: who has said how much, and who was asked something and has not answered. */
export function tableSense(view: SeatView): string {
  const players = ((view.players ?? []) as { seat: number | null; name: string }[]).filter(p => p.seat !== null) as { seat: number; name: string }[];
  const chat = ((view.chat ?? []) as { from: string; seat?: number | null; text: string; phase: string }[]).filter(m => m.phase === "day");
  if (!chat.length || !players.length) return "";
  const seatOf = (m: { from: string; seat?: number | null }) => m.seat ?? players.find(p => m.from.startsWith(p.name))?.seat ?? null;
  const spoke = players.map(p => ({ ...p, n: chat.filter(m => seatOf(m) === p.seat).length }));
  const waiting = new Map<number, string>();
  for (const m of chat) {
    const by = seatOf(m);
    if (by !== null) waiting.delete(by);
    for (const s of askedBy(m.text, by, players)) if (!waiting.has(s)) waiting.set(s, players.find(p => p.seat === by)?.name ?? "someone");
  }
  return lines([
    `Times spoken: ${spoke.map(p => `${p.name} ${p.n}`).join(", ")}.`,
    waiting.size ? `Asked something and silent since: ${[...waiting].map(([s, by]) => `${players.find(p => p.seat === s)!.name} (by ${by})`).join(", ")}.` : null,
  ]);
}

function planAsk(view: SeatView): string {
  const steps = ((view.yourNightSteps ?? []) as SeatView[]).filter(s => s.choices);
  if (!steps.length) return "You have no night step to plan. Answer {\"notes\": \"...\", \"rules\": []}.";
  const out = steps.map(s => {
    const pick = s.choices.find((c: SeatView) => c.kind === "pick");
    return lines([
      `Step "${s.step}"${s.as ? ` (as your copied ${ROLE[s.as]?.name ?? s.as}: put "as": "${s.as}")` : ""}: ${s.title}. ${s.mandatory ? "Mandatory." : "Optional (\"skip\" allowed)."}${s.note ? ` ${s.note}` : ""}${s.queuedPlan ? " (already has a rule: you may replace it)" : ""}`,
      pick ? `  Pick ${pick.targetsNeeded} target${pick.targetsNeeded > 1 ? "s" : ""} from: ${(pick.legalTargets as { slot: { k: string; i: number }; is: string }[]).map(t => `${slotText(t.slot)} = ${t.is}`).join("; ")}` : null,
      s.legalRoles ? `  Role to name, one of: ${(s.legalRoles as { id: string }[]).map(r => r.id).join(", ")}` : null,
      !pick && !s.legalRoles ? `  Decisions: ${s.choices.map((c: SeatView) => `{"kind":"${c.kind}"} (${c.means})`).join(" or ")}` : null,
      s.youSaw ? `  You already saw: ${s.youSaw.join(", ")}` : null,
      s.canBranchOn ? `  May branch on ${s.canBranchOn}; possible cards: ${s.possibleCards.join(", ")}` : null,
      s.canUse ? `  You will have learned (usable as variables): ${(s.canUse as { var: string; what: string; as: string[] }[]).map(x => `{"var":"${x.var}"} = ${x.what} (${x.as.join(", ")})`).join("; ")}` : null,
    ]);
  });
  return lines([
    "# Now: PLAN your night",
    ...out,
    "",
    "Answer with ONE JSON object:",
    `{${NOTES_FIELD}"rules": [{"step": "<id>", ${steps.some(s => s.as) ? "\"as\": \"<copied role id, only for its steps>\", " : ""}"plan": {"branches": [{"roles": ["<role id>", ...], "decision": <decision>}], "otherwise": <decision>}}]}`,
    "A decision is {\"kind\":\"pick\",\"targets\":[<slot>, ...]} with exactly the number of targets asked (add \"role\":\"<id>\" where a role is named),",
    "or {\"kind\":\"pick\",\"targets\":[],\"random\":{\"avoid\":[\"known\"]}} (a target rule), {\"kind\":\"name\",\"role\":\"<id>\"}, {\"kind\":\"do\"} or {\"kind\":\"skip\"} (optional steps only).",
    "\"branches\" may be empty; the first branch naming the card you saw at the earlier step applies, \"otherwise\" covers the rest. Write a rule for EVERY step listed.",
    ...(steps.some(s => s.canUse) ? ["A variable stands for what an earlier step will have told you: {\"var\":\"<id>\"} in place of a target slot or of a role id, or in a branch's conditions: {\"when\": [{\"var\":\"<id>\",\"some\":true|false} or {\"var\":\"<id>\",\"has\":<slot>} or {\"var\":\"<id>\",\"roles\":[\"<role id>\"]} or {\"var\":\"<id>\",\"teams\":[\"centaur\"]}], \"decision\": <decision>} (all must hold; \"roles\" may be left out). A decision whose variable holds nothing is passed over for the next that applies."] : []),
  ]);
}

function speakAsk(view: SeatView, input: TurnInput): string {
  const day = view.day ?? {};
  const powers = powerOptions(view);
  return lines([
    input.draft !== undefined ? "# Now: others spoke before you could. SPEAK or pass" : input.quiet ? "# Now: the table has gone quiet. SPEAK or pass" : "# Now: SPEAK or pass",
    `Ready to vote: ${(day.ready ?? []).join(", ") || "nobody"}. Discussion time left: ${input.talkLeft !== undefined ? `${Math.max(0, Math.round(input.talkLeft))}s of talk` : `${day.discussionEnds?.secondsLeft ?? "?"}s`}.${input.talkLeft !== undefined && input.talkLeft < 60 ? " The timer is about to run out: only a few more words from anyone, then the vote." : ""}`,
    tableSense(view) || null,
    input.draft !== undefined ? `You were about to say: "${input.draft}". NOBODY HEARD IT: the newest messages came first. Say it, change it, or drop it, now that you have heard them.` : null,
    input.quiet ? "Nobody has more to say so far. If nobody speaks now, the talk ends." : null,
    powers.length ? `Your once-per-game powers (use at most one, via "power"): ${powers.join(" | ")}` : null,
    "",
    "Answer with ONE JSON object:",
    `{${NOTES_FIELD}"say": "<one message, or \\"\\" to pass>", "ready": <true when you have nothing more to say>, "lean": <the seat you would vote for now, or null>${powers.length ? ", \"power\": null or {\"command\": \"...\", \"args\": {...}}" : ""}}`,
  ]);
}

function voteAsk(view: SeatView): string {
  const me = view.you?.seat;
  const seats = ((view.players ?? []) as { seat: number; name: string }[]).filter(p => p.seat !== me);
  return lines([
    "# Now: VOTE",
    "Chat is closed. Vote to eliminate one other player. Remember the win conditions and Blood Price.",
    `Seats you may vote for: ${seats.map(p => `${p.seat} ${p.name}`).join(", ")}`,
    "",
    "Answer with ONE JSON object:",
    "{\"notes\": \"<one line: why>\", \"vote\": <seat number>}",
  ]);
}

/** The day powers this seat may use now, as commands with their argument shapes. */
export function powerOptions(view: SeatView): string[] {
  const out: string[] = [];
  const day = view.day ?? {};
  const powers = (view.you?.powers ?? view.powers ?? null) as string[] | null;
  if (day.yourCut) out.push(`{"command":"day.cutLine","args":{"seat":<n>}}: ${day.yourCut}`);
  if (day.yourSwap?.none) out.push(`{"command":"day.queueSwap","args":{"a":<seat>,"b":<seat>}}: ${day.yourSwap.none}`);
  for (const p of powers ?? []) out.push(p);
  return out;
}

/** The whole request for one turn. */
export function buildRequest(input: TurnInput): AiRequest {
  if (input.conversation) return buildConversationTurn(input, input.conversation);
  const { view, kind } = input;
  const pack = playerPrompt(input.heuristics);
  const system = `${pack.text}\n\n${tableDigest(view, input.rulesText)}`;
  const ask = kind === "plan" ? planAsk(view) : kind === "speak" ? speakAsk(view, input) : voteAsk(view);
  const user = lines([
    seatBlock(view),
    "",
    kind === "plan" ? null : talk(view, input.chatSeen ?? 0),
    kind === "plan" ? null : "",
    kind !== "plan" && input.aids?.includes("claim-ledger") ? (l => (l ? `${l}\n` : null))(ledgerFor(view, { liarTeams: input.aids.includes("liar-teams") })) : null,
    `# Your notes from your last turn\n${input.notes?.trim() || "(none yet)"}`,
    "",
    ask,
  ]);
  return { kind, system, user, promptVersion: pack.version, chatCount: view.chatCount ?? 0 };
}

/**
 * The conversation format (TurnInput.conversation). The system prompt is the same as the one-shot format's but for the
 * memory rule. The first turn sends the seat block, the talk so far and the ask; every later turn sends only the seat
 * block when it changed (night results arrive after the plan), the table talk since the seat's last turn and the ask.
 */
function buildConversationTurn(input: TurnInput, prior: PriorTurn[]): AiRequest {
  const { view, kind } = input;
  const pack = playerPrompt(input.heuristics, { conversation: true });
  const system = `${pack.text}\n\n${tableDigest(view, input.rulesText)}`;
  const seat = seatBlock(view);
  const last = prior[prior.length - 1];
  const asked = kind === "plan" ? planAsk(view) : kind === "speak" ? speakAsk(view, input) : voteAsk(view);
  const ask = input.scoreCard ? asked.replace(NOTES_FIELD, SCORE_FIELD) : asked.replace(NOTES_FIELD, "").replace('"notes": "...", ', "");
  const user = !last
    ? lines([seat, "", kind === "plan" ? null : talk(view, 0), kind === "plan" ? null : "", ask])
    : lines([
      seat !== last.seatBlock ? `${seat.replace(/^# You/, "# You (updated)")}\n` : null,
      kind === "plan" ? null : talk(view, last.chatSeen, true),
      kind === "plan" ? null : "",
      ask,
    ]);
  const messages: ConversationMessage[] = [
    ...prior.flatMap(p => [{ role: "user" as const, content: p.user }, { role: "assistant" as const, content: p.reply }]),
    { role: "user", content: user },
  ];
  return { kind, system, user, promptVersion: pack.version, chatCount: view.chatCount ?? 0, messages, seatBlock: seat };
}

// ───────────── the answer ─────────────

const notes = z.string().max(2000).default("");
const anyPlan = z.object({ branches: z.array(z.any()).default([]), otherwise: z.any().optional() }).passthrough();
export const DECISIONS = {
  plan: z.object({ notes, rules: z.array(z.object({ step: z.string(), as: z.string().optional(), plan: anyPlan })).default([]) }),
  speak: z.object({
    notes,
    say: z.string().nullable().default(""),
    ready: z.boolean().default(false),
    lean: z.number().int().nullable().default(null),
    power: z.object({ command: z.string(), args: z.record(z.string(), z.any()).default({}) }).nullable().optional(),
  }),
  vote: z.object({ notes, vote: z.number().int() }),
};
export type PlanDecision = z.infer<typeof DECISIONS.plan>;
export type SpeakDecision = z.infer<typeof DECISIONS.speak>;
export type VoteDecision = z.infer<typeof DECISIONS.vote>;
export type AiDecision = PlanDecision | SpeakDecision | VoteDecision;

/** The first JSON object in a model's text (it may be fenced or surrounded by prose). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  if (start < 0) throw new Error("no JSON object in the answer");
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === "\"") inStr = false; continue; }
    if (c === "\"") inStr = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return JSON.parse(body.slice(start, i + 1));
  }
  throw new Error("unterminated JSON object in the answer");
}

/** Parses and validates an answer of this kind. Throws with the reason. */
export function parseDecision(kind: AiTurnKind, answer: unknown): AiDecision {
  const raw = typeof answer === "string" ? extractJson(answer) : answer;
  const r = DECISIONS[kind].safeParse(raw);
  if (!r.success) throw new Error(`invalid ${kind} answer: ${r.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return r.data;
}

/** Day powers an AI may use through a SPEAK answer (each still checked by the registry and the dispatcher). */
export const AI_POWER_COMMANDS = ["day.cutLine", "day.queueSwap", "chat.sendSigned", "chat.sendReport", "chat.forgeSeal"] as const;

export interface Command { id: string; args: Record<string, unknown> }
/**
 * The registry commands a decision becomes, in order. They are dispatched as the AI player, exactly as a person's
 * commands are: anything the rules refuse is refused there, with the same reason.
 */
export function commandsFor(kind: AiTurnKind, d: AiDecision): { now: Command[]; ready: boolean; lean: number | null } {
  if (kind === "plan") {
    const p = d as PlanDecision;
    return { now: p.rules.map(r => ({ id: "night.planStep", args: { step: r.step, plan: r.plan, ...(r.as ? { as: r.as } : {}) } })), ready: true, lean: null };
  }
  if (kind === "vote") return { now: [{ id: "day.vote", args: { seat: (d as VoteDecision).vote } }], ready: false, lean: (d as VoteDecision).vote };
  const s = d as SpeakDecision;
  const now: Command[] = [];
  const say = (s.say ?? "").trim();
  if (say && !/^(pass|\(pass\))$/i.test(say)) now.push({ id: "chat.send", args: { text: say.slice(0, AI_LIMITS.sayMax) } });
  if (s.power && (AI_POWER_COMMANDS as readonly string[]).includes(s.power.command)) now.push({ id: s.power.command, args: s.power.args });
  return { now, ready: s.ready, lean: s.lean };
}

// ───────────── names ─────────────

const NAMES = ["Ada", "Bramble", "Cobalt", "Dahlia", "Elm", "Flint", "Garnet", "Heron", "Indigo", "Jasper", "Kite", "Linden", "Moss", "Nettle", "Onyx", "Pike", "Quill", "Rook", "Sorrel", "Thistle", "Umber", "Vale", "Wren", "Yarrow"];
/** A name for a new AI player, not taken at the table. */
export function aiName(taken: string[], pick: (n: number) => number = n => Math.floor(Math.random() * n)): string {
  // Never a role's name: "Echo is the Sage" would be ambiguous at the table and in every text.
  const roles = new Set(Object.values(ROLE).map(r => r.name.toLowerCase()));
  const free = NAMES.filter(n => !taken.includes(n) && !roles.has(n.toLowerCase()));
  return free.length ? free[pick(free.length)] : `AI ${taken.length + 1}`;
}
