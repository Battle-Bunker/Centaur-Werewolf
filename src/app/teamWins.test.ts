import { describe, expect, it } from "vitest";
import { DEFAULT_RULES } from "../../shared/settings";
import type { RoleId } from "../../shared/roles";
import { teamWins } from "./teamWins";

const deck = ["werewolf", "sage", "centaur"] as RoleId[];
const say = (...a: Parameters<typeof teamWins>) => teamWins(...a).join(" ");

describe("how a team wins, as its token says it", () => {
  it("follows the Blood Price rule", () => {
    expect(say("centaur", deck, { ...DEFAULT_RULES, bloodPrice: true })).toMatch(/more Werewolves than Centaurs/);
    expect(say("centaur", deck, { ...DEFAULT_RULES, bloodPrice: false })).toMatch(/at least one Werewolf/);
    expect(say("werewolf", deck, { ...DEFAULT_RULES, bloodPrice: false })).toBe("Wins if no Werewolf is eliminated.");
  });
  it("speaks of the Pyre, allies and decoys only when the deck has them", () => {
    expect(say("centaur", deck, DEFAULT_RULES)).not.toMatch(/Kindler|Phoenix|Pyre/);
    const pyre = [...deck, "phoenix", "kindler", "spooker"] as RoleId[];
    expect(say("centaur", pyre, DEFAULT_RULES)).toMatch(/more Kindlers than Centaurs without eliminating a Phoenix/);
    expect(say("werewolf", pyre, DEFAULT_RULES)).toMatch(/allies.*burning/);
    expect(say("pyre", pyre, DEFAULT_RULES)).toMatch(/holding a Phoenix is eliminated/);
    expect(say("pyre", pyre, { ...DEFAULT_RULES, pyreFallback: "none" })).not.toMatch(/If no player holds a Phoenix/);
  });
  it("gives each loner of the deck its own rule", () => {
    expect(say("loner", [...deck, "oldnag", "gadfly"] as RoleId[], DEFAULT_RULES)).toMatch(/Old Nag: if its holder is eliminated.*Gadfly: if at least two/);
  });
});
