import { describe, expect, it } from "vitest";
import { isStale, MAX_RELOADS, NO_RELOADS, RELOAD_GAP_MS, staleDecision } from "./staleClient";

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
