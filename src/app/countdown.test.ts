import { describe, expect, it } from "vitest";
import { countdown, cueAt, digits } from "./countdown";

const day = (left: number) => countdown({ phase: "day", ends: 1_000_000, now: 1_000_000 - left * 1000, voted: false });
const vote = (left: number, voted = false) => countdown({ phase: "vote", ends: 1_000_000, now: 1_000_000 - left * 1000, voted });

describe("the countdown to the vote", () => {
  it("is calm until the final minute, then only ever gets hotter", () => {
    expect(day(61)).toMatchObject({ stage: "calm", heat: 0, big: null });
    expect(day(60)).toMatchObject({ stage: "final", secs: 60, big: null });
    const heats = Array.from({ length: 61 }, (_, i) => day(60 - i).heat);
    heats.slice(1).forEach((h, i) => expect(h).toBeGreaterThan(heats[i]));
    expect(heats.at(-1)).toBe(1);
  });
  it("counts the last ten seconds across the table, and never below zero", () => {
    expect(day(10)).toMatchObject({ stage: "last", big: 10 });
    expect(day(0)).toMatchObject({ secs: 0, big: null });
    expect(day(-5).secs).toBe(0);
  });
  it("keeps its digits in one shape", () => {
    expect([300, 61, 60, 9, 0].map(digits)).toEqual(["5:00", "1:01", "1:00", "0:09", "0:00"]);
  });
  it("is loud in the vote until you have voted", () => {
    expect(vote(20)).toMatchObject({ stage: "vote", heat: 1, big: null });
    expect(vote(5).big).toBe(5);
    expect(vote(5, true)).toMatchObject({ stage: "cast", big: null });
  });
});

describe("the sounds", () => {
  const cue = (phase: "day" | "vote", was: number | null, secs: number, voted = false) => cueAt({ phase, was, secs, voted });
  it("marks the minute, the half minute and each of the last ten seconds, once", () => {
    const heard: string[] = [];
    for (let s = 90; s >= 0; s--) { const c = cue("day", s + 1, s); if (c) heard.push(`${c}${s}`); }
    expect(heard).toEqual(["minute60", "half30", ...Array.from({ length: 10 }, (_, i) => `tick${10 - i}`)]);
  });
  it("plays nothing on opening the page, on a repeat, or for marks it slept through", () => {
    expect(cue("day", null, 60)).toBeNull();
    expect(cue("day", 60, 60)).toBeNull();
    expect(cue("day", 90, 40)).toBeNull();
    expect(cue("day", 61, 59)).toBe("minute");
  });
  it("ticks at the end of the vote only for someone who has not voted", () => {
    expect(cue("vote", 11, 10)).toBe("tick");
    expect(cue("vote", 11, 10, true)).toBeNull();
    expect(cue("vote", 16, 15)).toBeNull();
  });
});
