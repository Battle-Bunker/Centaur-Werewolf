import { describe, expect, it } from "vitest";
import { ROLE } from "./roles";
import { rosterOf } from "./roster";

const DECK = ["rustler", "werewolf", "phoenix", "rustler", "sage", "kindler", "glamour", "chiron", "oxpecker", "werewolf"];

describe("the roster of the deck in play", () => {
  it("lists every character once with its count, duplicates as one entry", () => {
    const r = rosterOf(DECK);
    const flat = r.teams.flatMap(t => t.entries);
    expect(flat.map(e => e.role).sort()).toEqual([...new Set(DECK)].sort());
    expect(flat.find(e => e.role === "rustler")!.count).toBe(2);
    expect(flat.find(e => e.role === "werewolf")!.count).toBe(2);
    expect(flat.find(e => e.role === "sage")!.count).toBe(1);
  });
  it("groups by team in the deck builder's order, with totals that add up to the deck", () => {
    const r = rosterOf(DECK);
    expect(r.teams.map(t => t.team)).toEqual(["werewolf", "centaur", "pyre", "loner"]);
    expect(r.teams.map(t => t.total)).toEqual([3, 4, 2, 1]);
    expect(r.total).toBe(DECK.length);
    for (const t of r.teams) for (const e of t.entries) expect(ROLE[e.role].team).toBe(t.team);
  });
  it("includes characters with no night action", () => {
    expect(ROLE.chiron.steps).toBeUndefined();
    expect(rosterOf(DECK).teams.flatMap(t => t.entries).some(e => e.role === "chiron")).toBe(true);
  });
  it("does not depend on the order of the deck, so it cannot show the deal", () => {
    const base = JSON.stringify(rosterOf(DECK));
    expect(JSON.stringify(rosterOf([...DECK].reverse()))).toBe(base);
    expect(JSON.stringify(rosterOf([...DECK].sort()))).toBe(base);
    // Seat-first then centre-last, as the engine holds it during a game.
    expect(JSON.stringify(rosterOf([...DECK.slice(4), ...DECK.slice(0, 4)]))).toBe(base);
  });
  it("leaves out a team with no card, and ignores ids it does not know", () => {
    const r = rosterOf(["werewolf", "sage", "centaur", "no-such-card"]);
    expect(r.teams.map(t => t.team)).toEqual(["werewolf", "centaur"]);
    expect(r.total).toBe(3);
  });
});
