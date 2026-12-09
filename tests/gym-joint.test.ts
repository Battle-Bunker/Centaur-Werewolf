import { describe, expect, it } from "vitest";
import { joint, type Row } from "../sim/gym/joint";

/** Synthetic ledger: two rosters (one balanced, one centaur-heavy), random draws, four members of which "ace" is
 * strong, seated at random. The joint fit should recover both the roster lean and the strong member. */
function synth(n: number, seed = 1): Row[] {
  let s = seed; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const members = ["ace", "b", "c", "d"], skill: Record<string, number> = { ace: 1.2, b: 0, c: 0, d: 0 };
  const rows: Row[] = [];
  for (let i = 0; i < n; i++) {
    const roster = i % 2 ? "LEAN" : "FLAT", draw = `${roster}/d${Math.floor(r() * 10)}`;
    const seats = Array.from({ length: 5 }, (_, seat) => ({ seat, player: `${members[Math.floor(r() * 4)]}@opus`, model: "opus", team: seat < 3 ? "Centaur team" : "Werewolf team", won: false }));
    const mean = (t: string) => { const xs = seats.filter(x => x.team === t).map(x => skill[x.player.split("@")[0]]); return xs.reduce((a, b) => a + b, 0) / xs.length; };
    const eta = (roster === "LEAN" ? 1.5 : 0) + mean("Centaur team") - mean("Werewolf team");
    const centaurWins = r() < 1 / (1 + Math.exp(-eta));
    for (const x of seats) x.won = (x.team === "Centaur team") === centaurWins;
    rows.push({ label: `g${i}`, campaign: "t", roster, draw, epoch: "gym-1", valid: true, winningTeam: centaurWins ? "centaur" : "werewolf", pyreWon: false, seats });
  }
  return rows;
}

describe("gym joint fit", () => {
  it("separates roster lean from player skill", () => {
    const res = joint(synth(1200), { roster: 0.3, draw: 4, skill: 1, side: 8, model: 1e6 });
    const lean = res.rosters.find(x => x.roster === "LEAN")!, flat = res.rosters.find(x => x.roster === "FLAT")!;
    expect(lean.byTeam.centaur.adjusted).toBeGreaterThan(0.7);
    expect(Math.abs(flat.byTeam.centaur.adjusted - 0.5)).toBeLessThan(0.1);
    expect(res.members[0].member).toBe("ace");
    expect(res.members[0].skill).toBeGreaterThan(0.4);
  });
});
