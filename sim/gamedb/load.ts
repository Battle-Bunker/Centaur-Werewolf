/**
 * The game database's loaders: one finished game in, rows out (docs/gym/GAMEDB.md). Pure, so they can be tested.
 * Every role is written with today's name, whatever it was called when the game was played.
 */
import { ROLE, ROLES } from "../../shared/roles.ts";
import { parseTalk } from "../../shared/claims.ts";

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY, source TEXT, at TEXT, campaign TEXT, session TEXT, epoch TEXT, role_key TEXT, current INTEGER, valid INTEGER, invalid_why TEXT,
  roster TEXT, roster_name TEXT, players INTEGER, centre INTEGER, night TEXT, talk TEXT, draw TEXT, night_key TEXT, deal_seed INTEGER, night_seed INTEGER,
  winner TEXT, centaur_won INTEGER, werewolf_won INTEGER, pyre_won INTEGER, headline TEXT, notes TEXT,
  wolves_dealt INTEGER, wolves INTEGER, wolf_team INTEGER, pyre_team INTEGER, phoenix INTEGER, moved INTEGER,
  fell INTEGER, wolves_fell INTEGER, centaurs_fell INTEGER, phoenix_fell INTEGER, messages INTEGER, seconds REAL, deck TEXT, rules TEXT, path TEXT);
CREATE TABLE IF NOT EXISTS seats (
  game TEXT, seat INTEGER, name TEXT, player TEXT, model TEXT, dealt TEXT, held TEXT, became TEXT, plays TEXT, dealt_team TEXT, team TEXT, is_wolf INTEGER,
  moved INTEGER, won INTEGER, fell INTEGER, votes_against INTEGER, vote INTEGER, vote_random INTEGER, vote_plays TEXT, vote_team TEXT, vote_wolf INTEGER, vote_fell INTEGER,
  claim TEXT, claim_true INTEGER, messages INTEGER, why TEXT, PRIMARY KEY (game, seat));
CREATE TABLE IF NOT EXISTS centre (game TEXT, card INTEGER, dealt TEXT, final TEXT, PRIMARY KEY (game, card));
CREATE TABLE IF NOT EXISTS events (game TEXT, n INTEGER, step TEXT, seat INTEGER, kind TEXT, target INTEGER, target2 INTEGER, centre INTEGER, role TEXT, true_role TEXT, text TEXT, PRIMARY KEY (game, n));
CREATE TABLE IF NOT EXISTS messages (game TEXT, n INTEGER, seat INTEGER, phase TEXT, text TEXT, PRIMARY KEY (game, n));
CREATE TABLE IF NOT EXISTS turns (game TEXT, n INTEGER, seat INTEGER, kind TEXT, notes TEXT, say TEXT, ready INTEGER, pick INTEGER, pick_plays TEXT, pick_team TEXT, raw TEXT, PRIMARY KEY (game, n));
CREATE TABLE IF NOT EXISTS claims (game TEXT, n INTEGER, seat INTEGER, kind TEXT, target INTEGER, centre INTEGER, role TEXT, is_true INTEGER);
CREATE TABLE IF NOT EXISTS roles (id TEXT, name TEXT PRIMARY KEY, team TEXT, wolf INTEGER, library TEXT);
CREATE INDEX IF NOT EXISTS claims_game ON claims (game, seat);
CREATE INDEX IF NOT EXISTS games_night ON games (night_key);
DROP VIEW IF EXISTS nights;
CREATE VIEW nights AS SELECT night_key, min(roster) roster, min(epoch) epoch, count(*) replays, sum(centaur_won) centaur, sum(werewolf_won) werewolf, sum(pyre_won) pyre,
  count(DISTINCT winner) outcomes, count(DISTINCT winner) > 1 AS flipped, group_concat(id, ' ') games FROM games WHERE valid = 1 AND night_key IS NOT NULL GROUP BY night_key;
`;
export type Row = Record<string, string | number | null>;
export interface Rows { games: Row; seats: Row[]; centre: Row[]; events: Row[]; messages: Row[]; turns: Row[]; claims: Row[] }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const byName = new Map<string, string>();
for (const r of ROLES) { byName.set(norm(r.name), r.id); if (!byName.has(norm(r.id))) byName.set(norm(r.id), r.id); }
// Cards renamed on 10 Dec 2026: "Centaur" now means only the team.
byName.set("centaur", "centaur"); byName.set("duncentaur", byName.get("dunfoal") ?? "duncentaur");
/** A role's id from its id or any name it has had, forgiving case, spaces and hyphens; undefined when unknown. */
export const roleId = (s: string | null | undefined): string | undefined => (s ? byName.get(norm(s)) : undefined);
/** Today's name of a role; an unknown one keeps its own words. */
export const today = (s: string | null | undefined): string | null => (s ? ROLE[roleId(s) ?? ""]?.name ?? s : null);
const TEAM: Record<string, string> = { "Centaur team": "centaur", "Werewolf team": "werewolf", Pyre: "pyre" };
export const team = (s: string | null | undefined) => (s ? TEAM[s] ?? (/loner/i.test(s) ? "loner" : s.toLowerCase()) : null);
const isWolf = (s: string | null) => Number(ROLE[roleId(s) ?? ""]?.tags.includes("wolf") ?? false);
const roleTeam = (s: string | null) => ROLE[roleId(s) ?? ""]?.team ?? null;
const seatOf = (s: unknown): number | null => { if (typeof s === "number") return s; const m = /\(seat (\d+)\)/.exec(String(s ?? "")); return m ? Number(m[1]) : null; };
const bit = (x: unknown) => (x === null || x === undefined ? null : Number(!!x));

/** One line of the night log as columns. Lines of a shape it does not know keep their text, with kind "other". */
export function parseEvent(line: string): Row {
  const m = /^\[([^\]]*)\]\s*(.*)$/s.exec(line), step = m?.[1] ?? null, text = m?.[2] ?? line;
  const truly = /\[truly ([^\]]+)\]/.exec(text)?.[1];
  const actor = /^\S.*? \(seat (\d+)\)/.exec(text), rest = (actor ? text.slice(actor[0].length) : text).replace(/\s*(\[(truly|acted)[^\]]*\]|\((random|acted)[^)]*\))/g, "").replace(/\.\s*$/, "");
  const seat = actor ? Number(actor[1]) : null, seats = [...rest.matchAll(/\(seat (\d+)\)/g)].map(x => Number(x[1])), centre = /centre card (\d)/.exec(rest);
  const own = /their own card/.test(rest);
  const e: Row = { step, seat, kind: "other", target: seats[0] ?? null, target2: seats[1] ?? null, centre: centre ? Number(centre[1]) : null, role: null, true_role: null, text };
  const role = (r?: string) => { e.role = today(r?.trim()); e.true_role = today(truly) ?? e.role; };
  let x: RegExpExecArray | null;
  if (/did not happen|Nothing happened/.test(rest)) e.kind = "nothing";
  else if (/^ chose:/.test(rest)) e.kind = "chose";
  else if ((x = /^ looked at .*?card(?: \d)?: (.+)$/.exec(rest))) { e.kind = "look"; if (own) e.target = seat; role(x[1]); }
  else if (/^ swapped /.test(rest)) { e.kind = "swap"; if (own) { e.target2 = e.target; e.target = seat; } }
  else if (/^ stampeded /.test(rest)) e.kind = "rotate";
  else if ((x = /^ distorted .* shows (.+)$/.exec(rest))) { e.kind = "disguise"; if (own) e.target = seat; e.role = today(x[1].trim()); }
  else if ((x = /^ became a copy of the (.+)$/.exec(rest))) { e.kind = "copy"; role(x[1]); }
  else if (/^ learned the team of/.test(rest)) e.kind = "team";
  else if (/^ learned "/.test(rest)) e.kind = "learned";
  else if (/^'s census:/.test(rest)) e.kind = "census";
  else if (/^ checked the watch/.test(rest)) { e.kind = "watch"; }
  else if (/^ compared /.test(rest)) e.kind = "compare";
  else if (/^ counted /.test(rest)) e.kind = "count";
  else if (step === "Day") e.kind = "day";
  return e;
}

/** An AI seat's answer: private notes, what it said, and its lean (speak) or vote. */
export function parseTurn(t: { seat: string | number; kind: string; answer?: string }): Row {
  const raw = t.answer ?? ""; let a: Record<string, unknown> | null = null;
  try { a = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); } catch { /* kept as raw */ }
  const pick = a?.vote ?? a?.lean, str = (v: unknown) => (typeof v === "string" && v ? v : null);
  return { seat: Number(t.seat), kind: t.kind, notes: str(a?.notes), say: str(a?.say), ready: bit(a?.ready), pick: pick === null || pick === undefined || pick === "" || !Number.isInteger(Number(pick)) ? null : Number(pick), raw: a && t.kind !== "plan" ? null : raw };
}

/** What the ledger knows and the raw game does not. */
export interface Ledger { label: string; campaign?: string; session?: string; epoch?: string; roleKey?: string; roster?: string; draw?: string; seeds?: string; night?: string; valid?: boolean; why?: string; raw?: string; seats?: { seat: number; player: string; model: string; servedModel?: string }[] }

type Any = any;
const sum = (xs: Row[], k: string) => xs.reduce((a, x) => a + Number(x[k] ?? 0), 0);

/** The columns that come from other columns, the same for every source. */
function finish(g: Row, seats: Row[], rest: Omit<Rows, "games" | "seats">): Rows {
  for (const s of seats) {
    const v = seats.find(o => o.seat === s.vote);
    Object.assign(s, { dealt_team: roleTeam(s.dealt as string), is_wolf: isWolf(s.plays as string), vote_plays: v?.plays ?? null, vote_team: v?.team ?? null, vote_wolf: v ? isWolf(v.plays as string) : null, vote_fell: v ? v.fell : null });
  }
  for (const t of rest.turns) { const v = seats.find(o => o.seat === t.pick); t.pick_plays = v?.plays ?? null; t.pick_team = v?.team ?? null; }
  const fell = seats.filter(s => s.fell), on = (t: string, xs = seats) => xs.filter(s => s.team === t).length;
  Object.assign(g, {
    players: seats.length, centre: rest.centre.length, winner: [...(["centaur", "werewolf"].filter(t => g[`${t}_won`])), ...(g.pyre_won ? ["pyre"] : [])].join("+") || "nobody",
    wolves_dealt: seats.filter(s => isWolf(s.dealt as string)).length, wolves: sum(seats, "is_wolf"), wolf_team: on("werewolf"), pyre_team: on("pyre"), phoenix: seats.filter(s => s.plays === "Phoenix").length, moved: sum(seats, "moved"),
    fell: fell.length, wolves_fell: sum(fell, "is_wolf"), centaurs_fell: on("centaur", fell), phoenix_fell: fell.filter(s => s.plays === "Phoenix").length,
  });
  for (const r of [...seats, ...Object.values(rest).flat()]) r.game = g.id;
  return { games: g, seats, ...rest };
}

/** A game of the AI players: `result` is result.json (the host's view), `game` game.json, `answers` the seats' turns. */
export function aiGame(result: Any, game: Any, answers: { seat: string | number; kind: string; answer?: string }[], led: Ledger): Rows {
  const r = result.result, chat = (result.chat ?? []) as Any[];
  const deck = (game.deck ?? []) as string[], names = ((result.table?.deck ?? []) as Any[]).map(d => ({ id: d.id as string, name: d.role as string }));
  const seats: Row[] = r.seats.map((s: Any) => {
    const p = led.seats?.find(x => x.seat === s.seat), inst = r.heldInstances?.seats?.[s.seat];
    const dealt = today(s.dealt), held = today(s.endedHolding);
    return {
      seat: s.seat, name: s.name, player: (p?.player ?? game.players?.[s.seat % (game.players?.length || 1)] ?? null)?.replace(/@.*/, "") ?? null, model: p?.servedModel ?? p?.model ?? game.model ?? null,
      dealt, held, became: today(s.became), plays: today(s.endedHoldingCopyOf) ?? held, team: team(s.endedOnTeam), moved: Number(inst === undefined ? dealt !== held : inst !== s.seat),
      won: bit(s.won), fell: bit(s.eliminated), votes_against: s.votesReceived, vote: seatOf(s.votedFor), vote_random: bit(s.voteWasRandom), messages: chat.filter(m => m.seat === s.seat && m.phase === "day").length, why: s.why, claim: null, claim_true: null,
    };
  });
  const events: Row[] = (r.nightLog ?? []).map((l: string, n: number) => ({ n, ...parseEvent(l) }));
  const turns = answers.map((a, n) => ({ n, ...parseTurn(a) })) as Row[];
  // What each seat said about itself and its looks, checked against the record (shared/claims.ts misses some, invents few).
  const talk = parseTalk(chat.map((m, i) => ({ n: m.n ?? i, seat: m.seat, from: m.from, text: m.text, phase: m.phase })), names, seats.map(s => ({ seat: s.seat as number, name: s.name as string })));
  const claims: Row[] = [
    ...talk.claims.map(c => { const s = seats[c.seat], role = today(c.role); return { n: c.n, seat: c.seat, kind: "role", target: c.seat, centre: null, role, is_true: s ? Number([s.dealt, s.became, s.held, s.plays].includes(role)) : null }; }),
    ...talk.looks.map(c => ({ n: c.n, seat: c.by, kind: "look", target: c.seat, centre: null, role: today(c.role), is_true: Number(events.some(e => e.kind === "look" && e.seat === c.by && e.target === c.seat && e.role === today(c.role))) })),
    ...talk.centre.map(c => ({ n: c.n, seat: c.by, kind: "centre", target: null, centre: c.i, role: today(c.role), is_true: Number(events.some(e => e.kind === "look" && e.seat === c.by && e.centre === c.i && e.role === today(c.role))) })),
  ].sort((a, b) => a.n - b.n);
  for (const s of seats) { const c = claims.find(x => x.kind === "role" && x.seat === s.seat); if (c) { s.claim = c.role; s.claim_true = c.is_true; } }
  return finish({
    id: led.label, source: "ai", at: game.at, campaign: led.campaign ?? null, session: led.session ?? null, epoch: led.epoch ?? null, role_key: led.roleKey ?? "", current: 0, valid: Number(led.valid ?? true), invalid_why: led.why ?? null,
    roster: led.roster ?? null, roster_name: null, night: led.night ?? null, talk: game.talk ?? "rounds", draw: led.draw ? `${led.seeds ?? led.campaign}/${led.draw}` : null, night_key: r.scenario?.fingerprint ? `${led.epoch}/${led.roster}/${r.scenario.fingerprint}` : null, deal_seed: game.dealSeed ?? r.dealSeed ?? null, night_seed: game.nightSeed ?? r.scenario?.nightSeed ?? null,
    centaur_won: Number(r.winningTeam === "centaur"), werewolf_won: Number(r.winningTeam === "werewolf"), pyre_won: Number(!!r.pyreWon), headline: r.headline, notes: (r.notes ?? []).join(" ") || null,
    messages: chat.filter(m => m.phase === "day" && m.seat !== null).length, seconds: game.seconds ?? null, deck: deck.map(today).join(", "), rules: JSON.stringify(game.rules ?? {}), path: led.raw ?? null,
  }, seats, {
    centre: (r.dealtCentre ?? r.scenario?.dealtCentre ?? []).map((d: string, i: number) => ({ card: i + 1, dealt: today(d), final: today(r.centre?.[i]) })),
    events, turns, claims, messages: chat.map((m, i) => ({ n: m.n ?? i, seat: m.seat ?? null, phase: m.phase ?? null, text: m.text })),
  });
}

/** A game whose raw files were not kept: the deal, the votes and the winner from its ledger row, and no talk or night. */
export function ledgerGame(led: Ledger & Any): Rows {
  const x = aiGame({ chat: [], result: {
    headline: led.winner, winningTeam: led.winningTeam, pyreWon: led.pyreWon, notes: ["Only the ledger row of this game was kept."], scenario: { fingerprint: led.fingerprint }, dealtCentre: [], nightLog: [],
    seats: led.seats.map((s: Any) => ({ seat: s.seat, name: `Seat ${s.seat}`, dealt: s.dealt, endedHolding: s.held, endedOnTeam: s.team, won: s.won, votedFor: s.votedFor, voteWasRandom: s.randomVote, votesReceived: null })),
  } }, { at: led.at, deck: led.deck ?? [], dealSeed: led.dealSeed, nightSeed: led.nightSeed, seconds: led.seconds }, [], led);
  Object.assign(x.games, { rules: null, messages: led.messages ?? null, fell: null, wolves_fell: null, centaurs_fell: null, phoenix_fell: null }); for (const s of x.seats) s.messages = null;
  return x;
}

/** A game played by people in the app: one row of the `roundResults` table. It has no talk, notes or night log. */
export function peopleGame(x: Any): Rows {
  const seats: Row[] = x.seats.map((s: Any, i: number) => ({
    seat: i, name: s.name, player: null, model: null, dealt: today(s.dealt), held: today(s.held), became: null, plays: today(s.playedAs), team: team(s.team), moved: Number(s.dealt !== s.held),
    won: bit(s.won), fell: bit(s.eliminated), votes_against: s.votesAgainst, vote: s.vote, vote_random: bit(s.randomVote), messages: null, why: s.counted?.text ?? null, claim: null, claim_true: null,
  }));
  return finish({
    id: `table-${x.code}-${new Date(x.at).toISOString().slice(0, 10)}-${x.round}`, source: "people", at: new Date(x.at).toISOString(), campaign: null, session: x.code, epoch: null, role_key: "", current: null, valid: 1, invalid_why: null,
    roster: null, roster_name: null, night: "played", talk: "aloud", draw: null, night_key: null, deal_seed: x.dealSeed ?? null, night_seed: null,
    centaur_won: Number(x.winningTeam === "centaur"), werewolf_won: Number(x.winningTeam === "werewolf"), pyre_won: Number(!!(x.pyreWon ?? x.burned)), headline: x.headline, notes: (x.notes ?? []).join(" ") || null,
    messages: null, seconds: null, deck: x.deck.map(today).join(", "), rules: JSON.stringify(x.rules ?? {}), path: "convex roundResults",
  }, seats, { centre: x.dealtCenter.map((d: string, i: number) => ({ card: i + 1, dealt: today(d), final: today(x.center[i]) })), events: [], turns: [], claims: [], messages: [] });
}
