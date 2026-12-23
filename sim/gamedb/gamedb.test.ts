import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { ROLES } from "../../shared/roles.ts";
import { aiGame, parseEvent, parseTurn, peopleGame, SCHEMA, today, type Row } from "./load.ts";
import { parseFlags, where } from "./query.ts";

const seat = (n: number, name: string, dealt: string, held: string, team: string, vote: string, more = {}) => ({ seat: n, name, dealt, endedHolding: held, endedHoldingCopyOf: null, became: null, endedOnTeam: team, won: team === "Centaur team", eliminated: false, votedFor: vote, votesReceived: 0, voteWasRandom: false, why: "", ...more });
const result = {
  chat: [{ n: 0, seat: 0, from: "Ada (seat 0)", phase: "day", text: "I'm the Sage. I looked at Onyx and saw the Werewolf." }, { n: 1, seat: 1, from: "Onyx (seat 1)", phase: "day", text: "I'm the Rustler." }, { n: 2, seat: 2, from: "Moss (seat 2)", phase: "day", text: "I'm a Centaur." }],
  table: { deck: [{ id: "sage", role: "Sage" }, { id: "werewolf", role: "Werewolf" }, { id: "rustler", role: "Rustler" }, { id: "centaur", role: "Centaur" }] },
  result: {
    headline: "A Werewolf was eliminated. The Centaurs win.", winningTeam: "centaur", pyreWon: false, notes: [], dealtCentre: ["Rustler"], centre: ["Rustler"], scenario: { fingerprint: "f1", nightSeed: 2 },
    nightLog: ["[Read a card] Ada (seat 0) looked at Onyx (seat 1)'s card: Werewolf."],
    seats: [seat(0, "Ada", "Sage", "Sage", "Centaur team", "Onyx (seat 1)"), seat(1, "Onyx", "Werewolf", "Werewolf", "Werewolf team", "Ada (seat 0)", { eliminated: true }), seat(2, "Moss", "Centaur", "Centaur", "Centaur team", "Onyx (seat 1)")],
  },
};
const game = { at: "2026-12-09T00:00:00Z", deck: ["sage", "werewolf", "rustler", "centaur"], rules: {} };
const led = { label: "g1", roster: "T3", epoch: "e", campaign: "c" };
const rows = aiGame(result, game, [{ seat: "0", kind: "vote", answer: '```json\n{"notes":"Onyx is the wolf","vote":1}\n```' }], led);

describe("night log lines", () => {
  const cases: [string, Row][] = [
    ["[Read a card] Flint (seat 4) looked at Elm (seat 2)'s card: Foal. [truly Pale Foal]", { kind: "look", seat: 4, target: 2, role: "Foal", true_role: "Pale Foal" }],
    ["[Look at the centre] Ada (seat 0) looked at centre card 3: Ember-Carrier.", { kind: "look", seat: 0, target: null, centre: 3, role: "Ember-Carrier" }],
    ["[Cut a purse] Ada (seat 0) looked at their own card: Sage.", { kind: "look", seat: 0, target: 0, role: "Sage" }],
    ["[Pick a pocket] Sorrel (seat 1) swapped their own card and Vale (seat 3)'s card. [acted 1 of 2 in this stack] (acted 1 of 2 in this stack)", { kind: "swap", target: 1, target2: 3 }],
    ["[Stoke the fire] Heron (seat 0) swapped Dahlia (seat 1)'s card and centre card 1.", { kind: "swap", target: 1, target2: null, centre: 1 }],
    ["[Dress a card for the pyre] Elm (seat 0) distorted their own card: until dawn every look at it shows Phoenix. (random: no rule)", { kind: "disguise", target: 0, role: "Phoenix" }],
    ["[Echo a role] Umber (seat 0) became a copy of the Rustler.", { kind: "copy", role: "Rustler" }],
    ["[Stoke the fire] Rook (seat 2): Nothing happened, because no Phoenix card lay in the centre.", { kind: "nothing", seat: 2 }],
    ["[New step] Something new.", { kind: "other", text: "Something new." }],
  ];
  it.each(cases)("%s", (line, want) => expect(parseEvent(line)).toMatchObject(want));
});

describe("loading", () => {
  it("uses today's role names and checks votes and claims against the truth", () => {
    expect(today("Centaur")).toBe("Foal");
    expect(rows.seats[2]).toMatchObject({ dealt: "Foal", vote_wolf: 1, vote_fell: 1, claim: null });
    expect(rows.seats[1]).toMatchObject({ is_wolf: 1, claim: "Rustler", claim_true: 0 });
    expect(rows.claims.find(c => c.kind === "look")).toMatchObject({ seat: 0, target: 1, role: "Werewolf", is_true: 1 });
    expect(rows.games).toMatchObject({ winner: "centaur", wolves: 1, wolves_fell: 1, centaurs_fell: 0 });
  });
  it("reads a fenced answer, and keeps an unreadable one", () => {
    expect(rows.turns[0]).toMatchObject({ notes: "Onyx is the wolf", pick: 1, pick_team: "werewolf" });
    expect(parseTurn({ seat: 1, kind: "speak", answer: "no" })).toMatchObject({ notes: null, pick: null, raw: "no" });
  });
  it("loads a round people played", () => {
    const s = (dealt: string, team: string, vote: number, eliminated = false) => ({ name: "P", dealt, held: dealt, playedAs: dealt, team, vote, randomVote: false, votesAgainst: 0, eliminated, won: false });
    const p = peopleGame({ code: "ABCD", round: 2, at: 0, seats: [s("centaur", "centaur", 1), s("phoenix", "pyre", 0, true)], center: ["sage"], dealtCenter: ["sage"], winningTeam: "nobody", pyreWon: true, burned: true, headline: "", notes: [], rules: {}, deck: ["centaur", "phoenix", "sage"] });
    expect(p.games).toMatchObject({ id: "table-ABCD-1970-01-01-2", winner: "pyre", phoenix_fell: 1 });
  });
});

describe("searching", () => {
  const db = new DatabaseSync(":memory:"); db.exec(SCHEMA); db.function("regexp", (p, s) => Number(new RegExp(String(p), "i").test(String(s))));
  const put = (t: string, r: Row) => db.prepare(`INSERT INTO ${t} (${Object.keys(r)}) VALUES (${Object.keys(r).map(() => "?")})`).run(...Object.values(r));
  for (const r of ROLES) put("roles", { id: r.id, name: r.name, team: r.team, wolf: Number(r.tags.includes("wolf")), library: r.library });
  for (const [t, v] of Object.entries(rows)) for (const r of Array.isArray(v) ? v : [v]) put(t, r);
  const hits = (...argv: string[]) => db.prepare(`SELECT id FROM games g WHERE ${where(parseFlags(argv).flags)}`).all().length;
  it.each([
    [["--dealt", "Sage,foal"], 1], [["--dealt", "Foal:2"], 0], [["--no-dealt", "@wolf"], 0], [["--no-dealt", "Pale Foal,Phoenix"], 1], [["--fell", "@wolf", "--won", "centaur"], 1],
    [["--held", "@pyre"], 0], [["--centre", "rustler"], 1], [["--deck", "Rustler", "--no-deck", "Lure"], 1], [["--said", "looked at onyx"], 1], [["--thought", "is the wolf"], 1], [["--no-thought", "is the wolf"], 0],
    [["--seat", "x.dealt = 'Sage' AND x.vote_wolf"], 1], [["--where", "g.wolves = 0"], 0], [["--roster", "T3,T4", "--players", "3"], 1], [["--talk", "rounds"], 1], [["--talk", "flow"], 0], [["--current"], 0], [["--flipped"], 0],
  ] as [string[], number][])("%j finds %i", (argv, n) => expect(hits(...argv)).toBe(n));
  it("refuses what it does not know", () => {
    expect(() => hits("--dealt", "Wizard")).toThrow(/Unknown role/); expect(() => hits("--delt", "Sage")).toThrow(/Unknown flag/); expect(() => hits("--won", "wolves")).toThrow(/--won/);
  });
});
