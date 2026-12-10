import { describe, expect, it } from "vitest";
import { inRound, isStale, MAX_RELOADS, NO_RELOADS, RELOAD_GAP_MS, staleDecision, type Situation } from "./staleClient";

const NOW = 1_000_000;

describe("a tab running an old build", () => {
  it("does nothing when the ids match", () => {
    expect(staleDecision("abc", "abc", NO_RELOADS, NOW)).toEqual({ action: "none" });
    expect(staleDecision("abc", "abc", { count: MAX_RELOADS, last: NOW }, NOW)).toEqual({ action: "none" });
  });

  it("does nothing until the server has answered", () => {
    expect(staleDecision("abc", undefined, NO_RELOADS, NOW)).toEqual({ action: "none" });
  });

  it("never treats an unstamped build as stale, on either side", () => {
    expect(staleDecision("dev", "abc", NO_RELOADS, NOW)).toEqual({ action: "none" });
    expect(staleDecision("abc", "dev", NO_RELOADS, NOW)).toEqual({ action: "none" });
    expect(staleDecision("dev", "dev", NO_RELOADS, NOW)).toEqual({ action: "none" });
    expect(isStale("dev", "abc")).toBe(false);
  });

  it("reloads when the ids differ", () => {
    expect(isStale("abc", "def")).toBe(true);
    expect(staleDecision("abc", "def", NO_RELOADS, NOW)).toEqual({ action: "reload" });
  });

  it("waits out the gap after a reload that did not help, then reloads again", () => {
    expect(staleDecision("abc", "def", { count: 1, last: NOW - 3_000 }, NOW)).toEqual({ action: "wait", ms: RELOAD_GAP_MS - 3_000 });
    expect(staleDecision("abc", "def", { count: 1, last: NOW - RELOAD_GAP_MS }, NOW)).toEqual({ action: "reload" });
    expect(staleDecision("abc", "def", { count: MAX_RELOADS - 1, last: NOW - RELOAD_GAP_MS - 1 }, NOW)).toEqual({ action: "reload" });
  });

  it("stops after the last allowed reload and asks the person", () => {
    expect(staleDecision("abc", "def", { count: MAX_RELOADS, last: NOW - 60_000 }, NOW)).toEqual({ action: "ask" });
    expect(staleDecision("abc", "def", { count: MAX_RELOADS + 4, last: 0 }, NOW)).toEqual({ action: "ask" });
  });

  it("asks instead of reloading when it cannot remember its reloads", () => {
    expect(staleDecision("abc", "def", null, NOW)).toEqual({ action: "ask" });
  });

  it("reloads if the clock went backwards rather than waiting for ever", () => {
    expect(staleDecision("abc", "def", { count: 1, last: NOW + 50_000 }, NOW)).toEqual({ action: "reload" });
  });
});

describe("a tab running an old build, by where the person is", () => {
  const at = (phase: Situation["phase"], broken = false): Situation => ({ phase, broken });

  it("never reloads a player in a round in progress: it offers a dismissible bar", () => {
    for (const phase of ["night", "day", "vote"] as const) {
      expect(staleDecision("abc", "def", NO_RELOADS, NOW, at(phase))).toEqual({ action: "offer" });
      expect(staleDecision("abc", "def", { count: 1, last: NOW - 1_000 }, NOW, at(phase))).toEqual({ action: "offer" });
      expect(staleDecision("abc", "def", null, NOW, at(phase))).toEqual({ action: "offer" });
    }
  });

  it("does not reload blind while the phase is not known yet", () => {
    expect(inRound("unknown")).toBe(true);
    expect(staleDecision("abc", "def", NO_RELOADS, NOW, at("unknown"))).toEqual({ action: "offer" });
  });

  it("reloads by itself in the lobby, on the result screen and outside a room", () => {
    for (const phase of ["lobby", "ended", "home"] as const) {
      expect(inRound(phase)).toBe(false);
      expect(staleDecision("abc", "def", NO_RELOADS, NOW, at(phase))).toEqual({ action: "reload" });
    }
  });

  it("reloads mid-round when the old bundle has broken, still within the loop guard", () => {
    expect(staleDecision("abc", "def", NO_RELOADS, NOW, at("day", true))).toEqual({ action: "reload" });
    expect(staleDecision("abc", "def", { count: 1, last: NOW - 3_000 }, NOW, at("vote", true))).toEqual({ action: "wait", ms: RELOAD_GAP_MS - 3_000 });
    expect(staleDecision("abc", "def", { count: MAX_RELOADS, last: 0 }, NOW, at("night", true))).toEqual({ action: "ask" });
    expect(staleDecision("abc", "def", null, NOW, at("night", true))).toEqual({ action: "ask" });
  });

  it("the round's end brings the reload: the same tab, once the phase reaches the result", () => {
    expect(staleDecision("abc", "def", NO_RELOADS, NOW, at("vote"))).toEqual({ action: "offer" });
    expect(staleDecision("abc", "def", NO_RELOADS, NOW, at("ended"))).toEqual({ action: "reload" });
  });

  it("a current tab is left alone wherever it is, broken or not", () => {
    expect(staleDecision("abc", "abc", NO_RELOADS, NOW, at("day", true))).toEqual({ action: "none" });
    expect(staleDecision("dev", "def", NO_RELOADS, NOW, at("vote"))).toEqual({ action: "none" });
  });
});
