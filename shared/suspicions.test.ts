import { describe, expect, it } from "vitest";
import { availability, COMMAND, HOME_CONTEXT } from "./commands";
import { clearTokens, placeToken, TOKENS_PER_SEAT, tokenChoices, tokenName, tokenProblem, tokenRight } from "./suspicions";
import type { RoleId } from "./roles";

const deck = ["werewolf", "werewolf", "sage", "centaur", "centaur", "rustler"] as RoleId[];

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
    let s = placeToken({}, 2, "werewolf", true);
    s = placeToken(s, 2, "werewolf", true);
    expect(s).toEqual({ 2: ["werewolf"] });
    for (const t of ["sage", "rustler", "team:werewolf"]) s = placeToken(s, 2, t, true);
    expect(s["2"]).toHaveLength(TOKENS_PER_SEAT);
    expect(s["2"]).toEqual(["sage", "rustler", "team:werewolf"]);
    s = placeToken(placeToken(s, 2, "sage", false), 4, "centaur", true);
    expect(s).toEqual({ 2: ["rustler", "team:werewolf"], 4: ["centaur"] });
    expect(clearTokens(s, 2)).toEqual({ 4: ["centaur"] });
    expect(clearTokens(s)).toEqual({});
    expect(placeToken({ 1: ["sage"] }, 1, "sage", false)).toEqual({});
  });
  it("scores a token against the card held at the end", () => {
    expect(tokenRight("werewolf", "werewolf", "werewolf")).toBe(true);
    expect(tokenRight("team:werewolf", "spooker", "werewolf")).toBe(true);
    expect(tokenRight("sage", "centaur", "centaur")).toBe(false);
  });
  it("is a private, seated command for the night, the discussion and the vote, checked against the deck", () => {
    const cmd = COMMAND["notes.token"];
    expect(cmd.perceivable).toBe(false);
    const ctx = { ...HOME_CONTEXT, phase: "day" as const, member: true, seated: true, deck };
    expect(availability(cmd, ctx, { seat: 1, token: "werewolf" }).ok).toBe(true);
    expect(availability(cmd, ctx, { seat: 1, token: "phoenix" }).ok).toBe(false);
    expect(availability(cmd, { ...ctx, phase: "lobby" }, { seat: 1, token: "werewolf" }).ok).toBe(false);
    expect(availability(cmd, { ...ctx, seated: false }, { seat: 1, token: "werewolf" }).ok).toBe(false);
  });
});
