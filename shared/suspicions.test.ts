import { describe, expect, it } from "vitest";
import { availability, COMMAND, HOME_CONTEXT } from "./commands";
import { clearTokens, placeToken, TOKENS_PER_SEAT, tokenChoices, tokenKey, tokenName, tokenPlace, tokenProblem, tokenRight, tokenSlot } from "./suspicions";
import type { RoleId, Slot } from "./roles";

const deck = ["werewolf", "werewolf", "sage", "centaur", "centaur", "rustler"] as RoleId[];
const seat = (i: number): Slot => ({ k: "p", i }), centre = (i: number): Slot => ({ k: "c", i });

describe("suspicion tokens", () => {
  it("offers each distinct role of the deck, then the teams the deck has", () => {
    expect(tokenChoices(deck)).toEqual(["werewolf", "sage", "centaur", "rustler", "team:werewolf", "team:centaur"]);
    expect(tokenName("team:werewolf")).toBe("Werewolf team");
    expect(tokenName("centaur")).toBe("Foal");
  });
  it("refuses a token the deck cannot hold, and nonsense", () => {
    expect(tokenProblem("werewolf", deck)).toBeNull();
    expect(tokenProblem("phoenix", deck)).toMatch(/no Phoenix/);
    expect(tokenProblem("team:pyre", deck)).toMatch(/no Pyre/);
    expect(tokenProblem("banana", deck)).toMatch(/not a token/);
  });
  it("toggles, keeps at most a few per seat (dropping the oldest), and clears", () => {
    let s = placeToken({}, seat(2), "werewolf", true);
    s = placeToken(s, seat(2), "werewolf", true);
    expect(s).toEqual({ 2: ["werewolf"] });
    for (const t of ["sage", "rustler", "team:werewolf"]) s = placeToken(s, seat(2), t, true);
    expect(s["2"]).toHaveLength(TOKENS_PER_SEAT);
    expect(s["2"]).toEqual(["sage", "rustler", "team:werewolf"]);
    s = placeToken(placeToken(s, seat(2), "sage", false), seat(4), "centaur", true);
    expect(s).toEqual({ 2: ["rustler", "team:werewolf"], 4: ["centaur"] });
    expect(clearTokens(s, seat(2))).toEqual({ 4: ["centaur"] });
    expect(clearTokens(s)).toEqual({});
    expect(placeToken({ 1: ["sage"] }, seat(1), "sage", false)).toEqual({});
  });
  it("keeps a centre card's tokens apart from the seat with the same number", () => {
    let s = placeToken(placeToken({}, seat(1), "werewolf", true), centre(1), "sage", true);
    expect(s).toEqual({ 1: ["werewolf"], c1: ["sage"] });
    expect(Object.keys(s).map(tokenSlot)).toEqual([seat(1), centre(1)]);
    expect(tokenKey(centre(0))).toBe("c0");
    s = clearTokens(s, centre(1));
    expect(s).toEqual({ 1: ["werewolf"] });
  });
  it("takes exactly one place, and only one the table has", () => {
    const table = { players: 5, center: 3 };
    expect(tokenPlace({ seat: 4 }, table)).toEqual(seat(4));
    expect(tokenPlace({ center: 2 }, table)).toEqual(centre(2));
    expect(tokenPlace({ seat: 5 }, table)).toMatch(/no such seat/);
    expect(tokenPlace({ center: 3 }, table)).toMatch(/no such centre card/);
    expect(tokenPlace({}, table)).toMatch(/one place/);
    expect(tokenPlace({ seat: 1, center: 1 }, table)).toMatch(/one place/);
  });
  it("scores a token against the card held at the end", () => {
    expect(tokenRight("werewolf", "werewolf", "werewolf")).toBe(true);
    expect(tokenRight("team:werewolf", "spooker", "werewolf")).toBe(true);
    expect(tokenRight("sage", "centaur", "centaur")).toBe(false);
  });
  it("is a private, seated command for the night, the discussion and the vote, checked against the deck", () => {
    const cmd = COMMAND["notes.token"];
    expect(cmd.perceivable).toBe(false);
    const ctx = { ...HOME_CONTEXT, phase: "day" as const, member: true, seated: true, players: 5, center: 3, deck };
    expect(availability(cmd, ctx, { seat: 1, token: "werewolf" }).ok).toBe(true);
    expect(availability(cmd, ctx, { seat: 1, token: "phoenix" }).ok).toBe(false);
    expect(availability(cmd, ctx).ok).toBe(true);
    expect(availability(cmd, ctx, { center: 2, token: "werewolf" }).ok).toBe(true);
    expect(availability(cmd, ctx, { center: 3, token: "werewolf" }).ok).toBe(false);
    expect(availability(cmd, ctx, { token: "werewolf" }).ok).toBe(false);
    expect(availability(COMMAND["notes.clearTokens"], ctx, {}).ok).toBe(true);
    expect(availability(COMMAND["notes.clearTokens"], ctx, { seat: 1, center: 1 }).ok).toBe(false);
    expect(availability(cmd, { ...ctx, phase: "lobby" }, { seat: 1, token: "werewolf" }).ok).toBe(false);
    expect(availability(cmd, { ...ctx, seated: false }, { seat: 1, token: "werewolf" }).ok).toBe(false);
  });
});
