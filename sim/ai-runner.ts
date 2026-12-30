/**
 * The EXTERNAL driver for AI players (convex/ai.ts, shared/ai.ts): it asks the server for pending AI turns with a
 * room's runner key and answers each with ONE headless `claude -p` call (no tools, no MCP, no polling by the model),
 * or with a scripted fake brain for tests. Every model call goes through the one budget meter (sim/budget.ts).
 *
 *   Serve one room you host in the browser (lobby: "Connect an AI runner" gives the key):
 *     npx tsx sim/ai-runner.ts serve --key cwr_... [--brain claude|fake|file|seat] [--model opus] [--effort medium]
 *
 *   Play all-AI games through the real server (local backend with AUTH_DEV_BYPASS=1); the host sits out and watches:
 *     npx tsx sim/ai-runner.ts games <spec.json> [--out sim/runs/ai/<name>] [--brain claude|fake|file|files|queue|seat] [--cap 220]
 *                                  [--budget docs/research/ai-players/budget.json] [--only label,label] [--project 1.5]
 *
 * A spec is { "defaults"?: {...}, "games": [ { "label", "deck": [...], "center": 3, "rules"?: {...},
 *   "timers"?: { "dusk", "day", "vote" }, "tier"?: "strong", "heuristics"?: [ids], "model"?: "opus", "effort"?: "medium",
 *   "nightOrder"?: [...], "scenario"?: { "cards": [...] (seat order, then centre), "seed"?: n,
 *   "plans"?: { "<seat>": [{ "step", "plan", "as"? }] } }, "replays"?: n, "stopRule"?: "sequential" } ] }.
 * With a scenario the deal is fixed (play-test table); seats with plans get them without a model call (a replayed
 * night). "stopRule": "sequential" stops a scenario's replays at the first different winner or after 3 identical ones.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync, renameSync } from "node:fs";
import { resolve, basename } from "node:path";
import { tmpdir } from "node:os";
import { aiName } from "../shared/ai";
import { memberLayer, openCore, type PlayerSpec } from "../shared/aiPrompt";
import { SITE_URL, connectSeat, run, token, tool, view } from "./lib";
import { Budget } from "./budget";

const argv = process.argv.slice(2);
const flag = (name: string, dflt?: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const mode = argv[0];
const BRAIN = flag("brain", "claude")!;
const CAP = Number(flag("cap", "220"));
const BUDGET_FILE = resolve(flag("budget", "docs/research/ai-players/budget.json")!);
/** --brain files: where the seats' request and answer files live (one game per runner process). */
const SEAT_DIR = resolve(flag("seat-dir", resolve(tmpdir(), "cw-seats"))!);
/** Request format: "conversation" (each turn only what is new; the seat keeps its own context) or "oneshot". The
 * "agent" format is a conversation whose answers keep a short private thought for the records. The
 * `claude -p` brain is one-shot by nature; the files brain's seats are long-lived sessions, so they default to it. */
const FORMAT = flag("format", BRAIN === "files" ? "conversation" : BRAIN === "agent" ? "agent" : "oneshot")!;
const PER_CALL_MAX = Number(flag("per-call-max", "0.6"));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const stamp = () => new Date().toISOString().slice(11, 19);
const ENV_KEEP = ["PATH", "ANTHROPIC_BASE_URL", "ANTHROPIC_API_KEY", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy", "NO_PROXY", "no_proxy", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "CLAUDE_CODE_OAUTH_TOKEN"];
const SANDBOX = resolve(tmpdir(), "cw-ai-runner");

interface Request { kind: "plan" | "speak" | "vote"; system: string; user: string; promptVersion: string; chatCount: number; seatBlock?: string; messages?: unknown[] }
interface Turn { turn: string; kind: Request["kind"]; code: string; seat: number; deadline: number; tier: string; request: Request }
interface Answered { turn: string; seat: number; kind: string; costUsd: number; ms: number; systemChars: number; userChars: number; text: string; usage?: Record<string, number>; error?: string; scripted?: boolean; numTurns?: number }

async function post<T>(path: string, key: string, body: unknown): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(`${SITE_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
      return (await res.json()) as T;
    } catch (e) { if (i >= 4) throw e; await sleep(500 * 2 ** i); }
  }
}

// ───────────── brains ─────────────

/** One `claude -p` call: the request's system prompt and user message, nothing else (no tools, settings or MCP). */
function claudeBrain(model: string, effort: string, budget: Budget) {
  return async (t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> => {
    const box = resolve(SANDBOX, `${t.code}-${t.seat}`);
    mkdirSync(`${box}/home`, { recursive: true }); mkdirSync(`${box}/work`, { recursive: true });
    writeFileSync(`${box}/system.txt`, t.request.system);
    // 5-minute prompt-cache writes (1.25x input) instead of the CLI's 1-hour default in print mode (2x): every turn of
    // a game is seconds apart, and each turn's own message is never read again (docs/research/ai-players-budget.md).
    const env: Record<string, string> = { HOME: `${box}/home`, FORCE_PROMPT_CACHING_5M: "1" };
    for (const k of ENV_KEEP) if (process.env[k]) env[k] = process.env[k]!;
    // The account connection: the CLI's own credentials must be reachable from the scrubbed HOME.
    const realHome = process.env.HOME ?? "/root";
    for (const f of [".claude/.credentials.json", ".claude.json"]) if (existsSync(`${realHome}/${f}`) && !existsSync(`${box}/home/${f}`)) { mkdirSync(`${box}/home/.claude`, { recursive: true }); writeFileSync(`${box}/home/${f}`, readFileSync(`${realHome}/${f}`)); }
    const args = ["-p", "--model", model, "--effort", effort, "--output-format", "json", "--system-prompt-file", `${box}/system.txt`, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--max-budget-usd", String(PER_CALL_MAX)];
    const started = Date.now();
    const out = await new Promise<{ code: number | null; stdout: string; stderr: string }>(res => {
      const child = spawn("claude", args, { cwd: `${box}/work`, env, stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "", stderr = "";
      child.stdout.on("data", d => { stdout += d; });
      child.stderr.on("data", d => { stderr += d; });
      const kill = setTimeout(() => child.kill("SIGKILL"), Math.max(20_000, t.deadline - Date.now() + 5_000));
      child.on("exit", code => { clearTimeout(kill); res({ code, stdout, stderr }); });
      child.stdin.end(t.request.user);
    });
    const ms = Date.now() - started;
    let r: { result?: string; total_cost_usd?: number; usage?: Record<string, number>; is_error?: boolean; num_turns?: number; subtype?: string } = {};
    try { r = JSON.parse(out.stdout); } catch { /* below */ }
    const cost = r.total_cost_usd ?? 0;
    budget.spend(`player:${t.kind}`, cost);
    if (/rate.?limit|usage limit|weekly limit/i.test(out.stdout + out.stderr)) { console.error(`${stamp()} RATE/USAGE LIMIT signalled by the CLI: stopping.\n${(out.stdout + out.stderr).slice(0, 400)}`); process.exit(3); }
    return { costUsd: cost, ms, systemChars: t.request.system.length, userChars: t.request.user.length, text: r.result ?? "", usage: r.usage, numTurns: r.num_turns, ...(r.is_error || out.code !== 0 ? { error: `claude exit ${out.code}: ${(r.result ?? out.stderr).slice(0, 300)}` } : {}) };
  };
}

/**
 * The QUEUE brain: each turn is written as a file to a per-seat folder and answered by whoever watches that folder
 * (in the cloud sessions of 9 Dec 2026: one Claude subagent per seat, because the claude CLI was not signed in there).
 * Folder: <qdir>/<label>/seat<n>/; request <k>.req.json {k, kind, deadline, system?, user}; answer <k>.ans.json (the
 * seat's JSON). The system prompt is sent only when it changes. `done` marks the end of the game. Cost is not metered.
 */
const QDIR = resolve(flag("qdir", "/tmp/cw-queue")!);
function queueBrain(label: string) {
  const counters = new Map<number, number>(), lastSystem = new Map<number, string>();
  return async (t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> => {
    const dir = `${QDIR}/${label}/seat${t.seat}`;
    mkdirSync(dir, { recursive: true });
    const k = (counters.get(t.seat) ?? 0) + 1; counters.set(t.seat, k);
    const sys = lastSystem.get(t.seat) === t.request.system ? undefined : t.request.system;
    lastSystem.set(t.seat, t.request.system);
    writeFileSync(`${dir}/${k}.req.json`, JSON.stringify({ k, kind: t.kind, deadline: new Date(t.deadline).toISOString(), secondsLeft: Math.round((t.deadline - Date.now()) / 1000), ...(sys ? { system: sys } : {}), user: t.request.user }, null, 1));
    const started = Date.now();
    while (Date.now() < t.deadline - 500) {
      const f = `${dir}/${k}.ans.json`;
      if (existsSync(f)) {
        await sleep(150);
        const text = readFileSync(f, "utf8").trim();
        return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text };
      }
      await sleep(400);
    }
    return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text: "", error: "queue: no answer before the deadline" };
  };
}

/** Night rules that pick every target at random (the server draws them from the table's night seed), for each step a
 * plan request offers. With a fixed deal and night seed this makes the whole night a fixed, reproducible draw. */
function randomNightRules(user: string, seed = "") {
  // A copier's copied step that also names a role (a copied Lure, say): a rule without the role is refused and asked for
  // again until dusk ends, 150 idle seconds. Name one, the same in every replay: picked by the seat and the roles on offer.
  const roles = user.match(/Role to name, one of: ([^\n]+)/)?.[1].split(", ").sort() ?? [], seat = Number(user.match(/, seat (\d+)\./)?.[1] ?? 0);
  const named = (copied: boolean) => (copied && roles.length ? { role: roles[(seat * 7 + roles.length) % roles.length] } : {});
  // One Night's optional swappers (Cutpurse, Ostler, Wrangler, Horse Thief) stay their hand on one night in three, fixed by
  // the draw's seeds. Other optional steps always act, as they have since 9 Dec: changing them would need a new epoch.
  const idle = (step: string, line: string) => { if (!seed || !/^(steal|peek|wrangle|horsethief)$/.test(step) || !/Optional/.test(line)) return false; let h = 2166136261; for (const ch of `${seed}/${seat}/${step}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h ^ (h >>> 15)) >>> 0) % 3 === 0; };
  return [...user.matchAll(/Step "([^"]+)"(?: \(as your copied [^:]+: put "as": "([^"]+)"\))?[^\n]*\n\s+Pick/g)].map(m => ({ step: m[1], ...(m[2] ? { as: m[2] } : {}), plan: { branches: [], otherwise: idle(m[1], m[0]) ? { kind: "skip" } : { kind: "pick", targets: [], random: { avoid: [] }, ...named(!!m[2]) } } }));
}

/** A scripted brain for tests: valid decisions, no model. Plans random target rules; speaks once; votes the first seat listed. */
async function fakeBrain(t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> {
  const u = t.request.user;
  let answer: unknown;
  if (t.kind === "plan") {
    answer = { notes: "fake: random targets", rules: randomNightRules(u) };
  } else if (t.kind === "speak") {
    const said = new RegExp(`\\(seat ${t.seat}\\): `).test(u.slice(u.indexOf("# Table talk")));
    answer = { notes: "fake", say: said ? "" : `Seat ${t.seat} here. I have nothing to hide.`, ready: said, lean: (t.seat + 1) % 3 };
  } else {
    const m = u.match(/Seats you may vote for: (\d+)/);
    answer = { notes: "fake", vote: m ? Number(m[1]) : (t.seat + 1) % 3 };
  }
  await sleep(200 + Math.random() * 1500); // latency that varies by seat: the server decides who speaks, never the fastest model
  return { costUsd: 0, ms: 0, systemChars: t.request.system.length, userChars: u.length, text: JSON.stringify(answer) };
}

/**
 * A FILE brain: each turn is written to <queue>/<game label>/seat-<n>/turn-<k>.md and answered by whoever writes
 * turn-<k>.answer.json beside it (in the cloud sessions: one Claude subagent per seat on the arm's model, which waits
 * with sim/ai-seat-wait.mjs). Used where no `claude` CLI is signed in. Cost is not metered here (0).
 */
const QUEUE = resolve(flag("queue", resolve(tmpdir(), "cw-seat-queue"))!);
function fileBrain(label: string) {
  const counters = new Map<number, number>();
  return async (t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> => {
    const dir = resolve(QUEUE, label.replace(/[^\w#.-]/g, "_"), `seat-${t.seat}`);
    mkdirSync(dir, { recursive: true });
    const k = (counters.get(t.seat) ?? 0) + 1; counters.set(t.seat, k);
    const ans = `${dir}/turn-${k}.answer.json`;
    const body = `# Turn ${k} (${t.kind}) for seat ${t.seat}\n\nWrite your answer (exactly the ONE JSON object the instructions ask for, nothing else) to:\n${ans}\n\n## SYSTEM INSTRUCTIONS\n\n${t.request.system}\n\n## YOUR MESSAGE\n\n${t.request.user}\n`;
    writeFileSync(`${dir}/turn-${k}.tmp`, body);
    const { renameSync } = await import("node:fs");
    renameSync(`${dir}/turn-${k}.tmp`, `${dir}/turn-${k}.md`);
    const started = Date.now();
    while (!existsSync(ans) && Date.now() < t.deadline + 5_000) await sleep(500);
    await sleep(150);
    const text = existsSync(ans) ? readFileSync(ans, "utf8").trim() : "";
    return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text, ...(text ? {} : { error: "file brain: no answer before the deadline" }) };
  };
}

/**
 * A brain answered through files, for players run as separate agent sessions (one per seat) that cannot be called as
 * a CLI: each request is written to `<dir>/seat<N>/req-<k>.txt` (the seat's system prompt once, as `system.txt`), and
 * the answer is read from `ans-<k>.txt`. `sim/ai/seat-wait.sh` is the seat's side. `<dir>/DONE` ends the game.
 */
function seatFilesBrain(dir: string) {
  const counts = new Map<number, number>();
  return async (t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> => {
    const box = `${dir}/seat${t.seat}`;
    mkdirSync(box, { recursive: true });
    if (!existsSync(`${box}/system.txt`)) writeFileSync(`${box}/system.txt`, t.request.system);
    const k = (counts.get(t.seat) ?? 0) + 1; counts.set(t.seat, k);
    const started = Date.now();
    const left = Math.max(5, Math.round((t.deadline - Date.now()) / 1000) - 5);
    writeFileSync(`${box}/req-${k}.tmp`, `[${t.kind} turn ${k}: answer within ${left} seconds]\n\n${t.request.user}`);
    renameSync(`${box}/req-${k}.tmp`, `${box}/req-${k}.txt`);
    const ans = `${box}/ans-${k}.txt`;
    while (Date.now() < t.deadline - 2000) {
      if (existsSync(ans)) {
        await sleep(400); // let a write finish
        const text = readFileSync(ans, "utf8").trim();
        return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text };
      }
      await sleep(500);
    }
    return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text: "", error: "no answer file before the deadline" };
  };
}

/**
 * A SEAT brain (`--brain seat`, used for docs/research/results/confirm2.md): each turn is written to <queue>/<game label>/seat-<n>/<turn>.req.json and answered by whoever writes
 * <turn>.ans (one model per seat, e.g. a subagent driven by sim/ai-seat.mjs, which sees only its own seat's files).
 * Cost is not metered here (the seat's own session pays it).
 */
function seatBrain(queue: string, label: string) {
  return async (t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> => {
    const dir = resolve(queue, label, `seat-${t.seat}`);
    mkdirSync(dir, { recursive: true });
    const id = `${Date.now()}-${t.kind}-${t.turn}`;
    writeFileSync(`${dir}/${id}.req.json`, JSON.stringify({ turn: t.turn, kind: t.kind, seat: t.seat, deadline: t.deadline, system: t.request.system, user: t.request.user }));
    const started = Date.now();
    while (Date.now() < t.deadline + 2_000) {
      if (existsSync(`${dir}/${id}.ans`)) {
        const text = readFileSync(`${dir}/${id}.ans`, "utf8").trim();
        return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text };
      }
      await sleep(400);
    }
    writeFileSync(`${dir}/${id}.late`, "");
    return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text: "", error: "seat did not answer before the deadline" };
  };
}

/**
 * An AGENT brain (--brain agent --queue DIR): each turn's request is written to <queue>/<turn>.md and the answer is read from <queue>/<turn>.answer
 * (one JSON object), written by whoever plays the seat: for example one fresh model agent per request, started by an
 * orchestrating session (sim/seat.ts serves one seat's turns to one agent). Used where no `claude` CLI is signed in.
 */
function agentBrain(dir: string) {
  mkdirSync(dir, { recursive: true });
  return async (t: Turn): Promise<Omit<Answered, "turn" | "seat" | "kind">> => {
    const id = `${t.code}-${t.seat}-${t.kind}-${t.turn.slice(-6)}`;
    const ask = `${dir}/${id}.md`, ans = `${dir}/${id}.answer`;
    writeFileSync(ask, `<!-- deadline ${new Date(t.deadline).toISOString()} -->\nYou are playing ONE seat of a hidden-role board game simulation. Below are a SYSTEM PROMPT (your instructions as this player, with the game's rules) and a USER MESSAGE (your current turn). Play that seat to win, exactly as they say. Read no other file, list or search no directory, and run no commands. Write your answer, ONE JSON object and nothing else, to ${ans} with the Write tool, then reply with just the word done.\n\n# SYSTEM PROMPT\n\n${t.request.system}\n\n# USER MESSAGE\n\n${t.request.user}\n`);
    const started = Date.now();
    while (!existsSync(ans)) {
      if (Date.now() > t.deadline + 5_000) return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text: "", error: "queue: no answer before the deadline" };
      await sleep(250);
    }
    await sleep(150);
    const text = readFileSync(ans, "utf8");
    return { costUsd: 0, ms: Date.now() - started, systemChars: t.request.system.length, userChars: t.request.user.length, text };
  };
}

// ───────────── serving turns ─────────────

/** Claims and answers turns for one runner key until `stop()` says so. Scripted answers (fixed plans) bypass the brain. */
async function serve(key: string, brain: (t: Turn) => Promise<Omit<Answered, "turn" | "seat" | "kind">>, opts: { stop: () => boolean; scripted?: (t: Turn) => unknown | undefined; heuristics?: string[]; aids?: string[]; layer?: (seat: number, system: string) => string; onAnswer?: (a: Answered) => void; onRequest?: (t: Turn, a: Answered) => void; budget?: Budget }) {
  const inFlight = new Set<string>();
  // Cache warming: the first call with a new system prompt writes it to the prompt cache; calls started at the same
  // moment would each write it again. So the first turn with a new system prompt goes alone, the rest wait for it.
  const warmed = new Set<string>(), warming = new Map<string, Promise<void>>();
  const warm = async <T>(sys: string, call: () => Promise<T>): Promise<T> => {
    const key = `${sys.length}:${sys.slice(-400)}`;
    if (BRAIN === "file" || BRAIN === "files" || BRAIN === "agent" || warmed.has(key)) return call();
    const w = warming.get(key);
    if (w) { await w; return call(); }
    let done!: () => void;
    warming.set(key, new Promise<void>(r => { done = r; }));
    try { return await call(); } finally { warmed.add(key); warming.delete(key); done(); }
  };
  while (!opts.stop()) {
    const { turns = [] } = await post<{ turns?: Turn[] }>("/ai/turns", key, { heuristics: opts.heuristics, format: FORMAT, aids: opts.aids }).catch(() => ({ turns: [] as Turn[] }));
    for (const t of turns) {
      if (inFlight.has(t.turn)) continue;
      inFlight.add(t.turn);
      if (opts.layer) t.request.system = opts.layer(t.seat, t.request.system);
      void (async () => {
        let a: Answered;
        const fixed = opts.scripted?.(t);
        if (fixed !== undefined) a = { turn: t.turn, seat: t.seat, kind: t.kind, costUsd: 0, ms: 0, systemChars: 0, userChars: 0, text: JSON.stringify(fixed), scripted: true };
        else if (opts.budget && opts.budget.total >= opts.budget.cap) a = { turn: t.turn, seat: t.seat, kind: t.kind, costUsd: 0, ms: 0, systemChars: 0, userChars: 0, text: "", error: "budget cap reached: no model call" };
        else a = { turn: t.turn, seat: t.seat, kind: t.kind, ...(await (BRAIN === "queue" || BRAIN === "seat" ? brain(t) : warm(t.request.system, () => brain(t))).catch(e => ({ costUsd: 0, ms: 0, systemChars: 0, userChars: 0, text: "", error: String(e) }))) };
        opts.onAnswer?.(a);
        opts.onRequest?.(t, a);
        await post("/ai/answer", key, { turn: t.turn, answer: a.text, chatSeen: t.request.chatCount, meta: { driver: "runner", costUsd: a.costUsd, ms: a.ms, prompt: t.request.promptVersion, scripted: !!a.scripted }, ...(a.error ? { error: a.error } : {}), ...(FORMAT !== "oneshot" && a.text && !a.scripted ? { sent: t.request.user, reply: a.text, seatBlock: t.request.seatBlock } : {}) }).catch(e => console.error(`answer failed: ${e}`));
        inFlight.delete(t.turn);
      })();
    }
    await sleep(300);
  }
  while (inFlight.size) await sleep(300);
}

// ───────────── all-AI games ─────────────

interface GameSpec { label: string; deck: string[]; center: number; /** Load the built-in recommended preset for this many seats instead of deck/center/rules. */ recommended?: number; rules?: Record<string, boolean | number | string>; timers?: { dusk: number; day: number; vote: number }; tier?: string; heuristics?: string[]; aids?: string[]; playtest?: boolean; model?: string; effort?: string; nightOrder?: string[]; /** Required cards by team (setup.setMustDeal). */ mustDeal?: Record<string, string[]>; scenario?: { cards?: string[]; seed?: number; dealSeed?: number; /** "random": every seat without a plan gets random-target rules (no model call), so deal + night are a fixed draw and only the day is played. */ night?: "random"; plans?: Record<string, { step: string; plan: unknown; as?: string }[]> }; replays?: number; stopRule?: "sequential"; project?: number; note?: string; /** Seconds of talk, counted as if spoken aloud, before the discussion ends (shared/ai.ts spokenSeconds). */ talkSeconds?: number; /** Family members by seat (seat s plays players[s % length]); see docs/design/ai-family.md. */ players?: string[] }

/** The family member behind each seat (gym/family/players/<id>.json). */
const membersOf = (g: GameSpec) => (g.players ?? []).map(id => JSON.parse(readFileSync(resolve(`gym/family/players/${id}.json`), "utf8")) as PlayerSpec);
/** Makes the shared system prompt this seat's own: the core its member plays with, and its member's layer at the end. */
function memberLayers(g: GameSpec): ((seat: number, system: string) => string) | undefined {
  const all = membersOf(g);
  if (!all.length) return undefined;
  return (seat, system) => { const p = all[seat % all.length]; return (p.core === "open" ? openCore(system) : system) + memberLayer(p, all); };
}

/** Players with a name of their own keep it from game to game; the others get one not in use. */
function namesOf(g: GameSpec, seats: number): string[] {
  const all = membersOf(g), out: string[] = [];
  for (let i = 0; i < seats; i++) { const own = all[i % all.length].name; out.push(own && !out.includes(own) ? own : aiName([...out, ...all.flatMap(p => p.name ?? [])])); }
  return out;
}

async function playGame(g: GameSpec, outDir: string, budget: Budget, brainFor: (g: GameSpec) => (t: Turn) => Promise<Omit<Answered, "turn" | "seat" | "kind">>) {
  const seats = g.recommended ?? g.deck.length - g.center;
  const dir = `${outDir}/${g.label.replace(/[^\w#.-]/g, "_")}`;
  if (existsSync(`${dir}/game.json`)) { console.log(`${stamp()} [${g.label}] already played: skipping`); return JSON.parse(readFileSync(`${dir}/game.json`, "utf8")); }
  mkdirSync(dir, { recursive: true });
  const host = token();
  const { code } = (await run("room.create", host, undefined, { name: "Host", ...(g.scenario || g.playtest ? { playtest: true } : {}) })) as { code: string };
  await run("room.sitOut", host, code, { out: true });
  const { key } = (await run("ai.connectRunner", host, code, { ...(g.talkSeconds ? { talkSeconds: g.talkSeconds } : {}), ...(g.players?.length && membersOf(g).some(p => p.name) ? { names: namesOf(g, seats) } : {}) })) as { key: string };
  for (let i = 0; i < seats; i++) await run("room.addAI", host, code);
  if (g.recommended) {
    await run("setup.useRecommended", host, code);
    const st = (await view(code, host))!.settings;
    g.deck = st.deck; g.center = st.centerCount; g.rules = { ...st.rules, ...g.rules };
  } else {
    await run("setup.setCenter", host, code, { count: g.center });
    for (const role of (await view(code, host))!.settings.deck) await run("setup.removeRole", host, code, { role });
    for (const role of g.deck) await run("setup.addRole", host, code, { role });
  }
  const timers = g.timers ?? { dusk: 150, day: 420, vote: 60 };
  for (const [timer, seconds] of Object.entries(timers)) await run("setup.setTimer", host, code, { timer, seconds });
  for (const [rule, value] of Object.entries(g.rules ?? {})) await run("setup.setRule", host, code, { rule, value });
  for (const [team, roles] of Object.entries(g.mustDeal ?? {})) await run("setup.setMustDeal", host, code, { team, roles });
  if (g.nightOrder) await run("setup.setNightOrder", host, code, { order: g.nightOrder });
  const players = ((await view(code, host))!.players as { id: string; name: string; ai: boolean; sittingOut?: boolean }[]).filter(p => p.ai);
  if (g.scenario) await run("setup.fixDeal", host, code, { seats: players.map(p => p.id), ...(g.scenario.cards ? { cards: g.scenario.cards } : {}), ...(g.scenario.dealSeed !== undefined ? { seed: g.scenario.dealSeed } : {}), nightSeed: g.scenario.seed ?? 1 });
  if (BRAIN === "agent") writeFileSync(`${resolve(flag("queue", "sim/runs/agent-queue")!)}/${g.label}.code`, code);
  const hostKey = (await connectSeat(host, code, "read", "spectator", 168)).key;
  const t0 = Date.now();
  await run("game.start", host, code);
  const answers: Answered[] = [];
  let phase = "night", ended = false;
  if (BRAIN === "file") { const d = resolve(QUEUE, g.label.replace(/[^\w#.-]/g, "_")); mkdirSync(d, { recursive: true }); writeFileSync(`${d}/STARTED`, String(seats)); }
  const scripted = (t: Turn) => (t.kind !== "plan" ? undefined
    : g.scenario?.plans?.[String(t.seat)] ? { notes: "This night was fixed by the scenario: these were your rules.", rules: g.scenario.plans[String(t.seat)] }
    : g.scenario?.night === "random" ? { notes: "This night was drawn at random for the test (your targets were picked for you).", rules: randomNightRules(t.request.user, `${g.scenario.dealSeed}/${g.scenario.seed}`) }
    : undefined);
  const watcher = (async () => {
    while (!ended) {
      await sleep(2000);
      const v = await tool<{ phase: string }>(hostKey, "room_view", { compact: true }).catch(() => null);
      if (v && v.phase !== phase) { phase = v.phase; console.log(`${stamp()} [${g.label}] ${phase} at ${Math.round((Date.now() - t0) / 1000)}s`); }
      if (phase === "ended" || Date.now() - t0 > (timers.dusk + timers.day + timers.vote + 120) * 1000) ended = true;
    }
  })();
  await serve(key, brainFor(g), { layer: memberLayers(g), stop: () => ended, scripted, heuristics: g.heuristics, aids: g.aids, budget, onAnswer: a => { answers.push(a); writeFileSync(`${dir}/answers.json`, JSON.stringify(answers, null, 1)); }, onRequest: (t, a) => appendFileSync(`${dir}/requests.jsonl`, JSON.stringify({ seat: t.seat, kind: t.kind, system: t.request.system, user: t.request.user, answer: a.text, error: a.error }) + "\n") });
  await watcher;
  if (BRAIN === "file") writeFileSync(resolve(QUEUE, g.label.replace(/[^\w#.-]/g, "_"), "DONE"), "game over");
  if (BRAIN === "queue") for (let i = 0; i < seats; i++) { const d = `${QDIR}/${g.label}/seat${i}`; mkdirSync(d, { recursive: true }); writeFileSync(`${d}/done`, "game over\n"); }
  if (BRAIN === "files") writeFileSync(`${SEAT_DIR}/DONE`, "game over\n");
  if (BRAIN === "agent") writeFileSync(`${resolve(flag("queue", "sim/runs/agent-queue")!)}/${code}.ended`, new Date().toISOString());
  const result = await tool<Record<string, any>>(hostKey, "room_view");
  // Everything that happened, for an exact replay (shared/gameLog.ts): the local server's copy goes with the container.
  await post<{ log: unknown[] }>("/ai/log", key, {}).then(({ log }) => writeFileSync(`${dir}/gamelog.jsonl`, log.map(e => JSON.stringify(e)).join("\n") + "\n")).catch(e => console.error(`${stamp()} [${g.label}] the game log was NOT saved: ${e}`));
  const usd = answers.reduce((x, a) => x + a.costUsd, 0);
  const summary = summarise(g, code, result, answers, Date.now() - t0);
  writeFileSync(`${dir}/result.json`, JSON.stringify(result, null, 1));
  writeFileSync(`${dir}/game.json`, JSON.stringify(summary, null, 1));
  appendFileSync(`${outDir}/games.jsonl`, JSON.stringify(summary) + "\n");
  // The compact record kept in git (raw runs stay ignored), beside the budget file.
  if (BRAIN === "claude") appendFileSync(resolve(BUDGET_FILE, "../games.jsonl"), JSON.stringify(summary) + "\n");
  budget.game(g.label, usd, answers.filter(a => !a.scripted).length, seats, g.note);
  console.log(`${stamp()} [${g.label}] ${summary.winner} in ${Math.round(summary.seconds)}s, $${usd.toFixed(2)} (${answers.length} turns). ${budget.line()}`);
  return summary;
}

/** The compact per-game record kept in git (raw runs stay ignored). */
function summarise(g: GameSpec, code: string, v: Record<string, any>, answers: Answered[], ms: number) {
  const r = v.result ?? {};
  const byKind: Record<string, { n: number; usd: number; ms: number; userChars: number }> = {};
  for (const a of answers) { const k = (byKind[a.kind] ??= { n: 0, usd: 0, ms: 0, userChars: 0 }); k.n++; k.usd += a.costUsd; k.ms += a.ms; k.userChars += a.userChars; }
  const chat = ((v.chat ?? []) as { from: string; text: string; phase: string }[]).filter(m => m.phase === "day");
  return {
    label: g.label, code, at: new Date().toISOString(), seats: g.deck.length - g.center, deck: g.deck, center: g.center, rules: g.rules ?? {}, ...(g.mustDeal ? { mustDeal: g.mustDeal } : {}), talk: "flow", talkSeconds: g.talkSeconds ?? null, scenario: !!g.scenario, heuristics: g.heuristics ?? null, players: g.players ?? null, model: g.model ?? null, dealSeed: g.scenario?.dealSeed ?? null, nightSeed: g.scenario?.seed ?? null, aids: g.aids ?? null, note: g.note ?? null, format: FORMAT, brain: BRAIN,
    winner: r.headline ?? "(no result)", winningTeam: r.winningTeam ?? null, pyreWon: r.pyreWon ?? null,
    seatsResult: (r.seats ?? []).map((s: Record<string, unknown>) => ({ seat: s.seat, player: g.players?.length ? g.players[(s.seat as number) % g.players.length] : undefined, dealt: s.dealt, held: s.endedHolding, team: s.endedOnTeam, bitten: s.bitten || undefined, won: s.won, eliminated: s.eliminated, votedFor: s.votedFor, randomVote: s.voteWasRandom || undefined, votes: s.votesReceived })),
    centre: r.dealtCentre ?? null,
    usd: answers.reduce((x, a) => x + a.costUsd, 0), turns: answers.length, errors: answers.filter(a => a.error).map(a => `${a.kind}@${a.seat}: ${a.error}`), byKind,
    messages: chat.length, seconds: ms / 1000, fingerprint: r.scenario?.fingerprint ?? null,
    promptVersion: null as string | null,
  };
}

async function games(file: string) {
  const spec = JSON.parse(readFileSync(file, "utf8")) as { defaults?: Partial<GameSpec>; games: GameSpec[] };
  const out = resolve(flag("out", `sim/runs/ai/${basename(file, ".json")}`)!);
  mkdirSync(out, { recursive: true });
  const budget = new Budget(BUDGET_FILE, CAP);
  const only = flag("only")?.split(",");
  const projectDefault = Number(flag("project", "1.5"));
  const brainFor = (g: GameSpec) => (BRAIN === "fake" ? fakeBrain : BRAIN === "file" ? fileBrain(g.label) : BRAIN === "queue" ? queueBrain(g.label) : BRAIN === "files" ? seatFilesBrain(SEAT_DIR) : BRAIN === "seat" ? seatBrain(resolve(flag("queue", "/tmp/cw-seats")!), g.label) : BRAIN === "agent" ? agentBrain(resolve(flag("queue", "sim/runs/agent-queue")!)) : claudeBrain(g.model ?? flag("model", "opus")!, g.effort ?? flag("effort", "medium")!, budget));
  console.log(`${stamp()} ${spec.games.length} game spec(s) → ${out}; brain ${BRAIN}. ${budget.line()}`);
  for (const base of spec.games) {
    const g0 = { ...spec.defaults, ...base, rules: { ...spec.defaults?.rules, ...base.rules } } as GameSpec;
    if (only && !only.some(o => g0.label === o)) continue;
    const n = g0.replays ?? 1;
    const winners: string[] = [];
    for (let k = 1; k <= n; k++) {
      const g = { ...g0, label: n > 1 ? `${g0.label}#${k}` : g0.label };
      const projected = BRAIN === "fake" || BRAIN === "queue" || BRAIN === "seat" || BRAIN === "agent" ? 0 : g.project ?? projectDefault;
      if (!budget.allows(projected)) { console.log(`${stamp()} [${g.label}] REFUSED: projected $${projected} would pass the cap. ${budget.line()}`); return; }
      const s = await playGame(g, out, budget, brainFor);
      if (BRAIN === "seat") { const q = resolve(flag("queue", "/tmp/cw-seats")!, g.label); mkdirSync(q, { recursive: true }); writeFileSync(`${q}/DONE`, JSON.stringify(s)); }
      winners.push(String(s.winningTeam ?? s.winner) + (s.pyreWon ? "+pyre" : ""));
      // Sequential stopping: a different winner settles "talk-live"; 3 identical results settle the other way.
      if (g0.stopRule === "sequential" && (new Set(winners).size > 1 || (winners.length >= 3 && new Set(winners).size === 1))) { console.log(`${stamp()} [${g0.label}] stopped after ${k}: ${winners.join(", ")}`); break; }
    }
  }
  console.log(`${stamp()} done. ${budget.line()}`);
}

if (mode === "serve") {
  const key = flag("key");
  if (!key) { console.error("serve needs --key (from the lobby's \"Connect an AI runner\")"); process.exit(2); }
  const budget = new Budget(BUDGET_FILE, CAP);
  const brain = BRAIN === "fake" ? fakeBrain : claudeBrain(flag("model", "opus")!, flag("effort", "medium")!, budget);
  console.log(`${stamp()} serving AI turns for this key with the ${BRAIN} brain. ${budget.line()}`);
  await serve(key, brain, { stop: () => false, budget, onAnswer: a => console.log(`${stamp()} ${a.kind} seat ${a.seat}: $${a.costUsd.toFixed(3)} ${a.error ?? ""}`) });
} else if (mode === "games") {
  await games(argv[1]);
  process.exit(0);
} else {
  console.error("usage: tsx sim/ai-runner.ts serve --key <key> | games <spec.json> [--brain fake]");
  process.exit(2);
}
