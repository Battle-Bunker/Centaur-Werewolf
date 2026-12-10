import { describe, expect, it } from "vitest";
import { heldRoles, dealFixed, resolveVote } from "../../shared/engine";
import type { RoleId } from "../../shared/roles";
import { endingLine, endingReason, endingWas, randomNight, seatEnding } from "./ending";

/** A finished game as the result view carries it, from a real engine state. */
function finalOf(dealt: RoleId[], centre: RoleId[], change: (s: ReturnType<typeof dealFixed>) => void, votes: (number | null)[]) {
  const s = dealFixed([...dealt, ...centre], dealt.length);
  change(s);
  const outcome = resolveVote(heldRoles(s), votes, { bitten: s.bitten, marks: s.marks, held: s.inst, rules: s.rules });
  return { dealt: s.dealt, cards: s.cards, inst: s.inst, adopted: s.adopted, bitten: s.bitten, phoenixInst: s.phoenixInst, marks: s.marks, votes, forcedVotes: [] as number[], outcome } as unknown as Parameters<typeof seatEnding>[0];
}
const swap = (s: ReturnType<typeof dealFixed>, a: number, b: number) => {
  [s.cards[a], s.cards[b]] = [s.cards[b], s.cards[a]];
  [s.inst[a], s.inst[b]] = [s.inst[b], s.inst[a]];
};

describe("what a seat ended as", () => {
  it("a copier ends as the card it copied, on that card's team", () => {
    const f = finalOf(["echo", "whisperer", "werewolf", "sage"], ["centaur", "centaur", "sentry"], s => { s.adopted["0"] = "whisperer"; }, [3, 3, 3, 0]);
    const e = seatEnding(f, 0);
    expect([e.role, e.team, e.copier, e.dealt, e.won]).toEqual(["whisperer", "werewolf", "echo", "echo", true]);
    expect(endingLine(e)).toBe("Whisperer · Werewolf team");
    expect(endingWas(e)).toBe("dealt Echo");
    expect(seatEnding(f, 3).won).toBe(false);
  });
  it("a swapped card carries its team, and a copier's card its copy, to the new holder", () => {
    const f = finalOf(["rustler", "werewolf", "echo", "sage"], ["centaur", "centaur", "sentry"], s => { s.adopted["2"] = "werewolf"; swap(s, 0, 1); swap(s, 2, 3); }, [1, 0, 0, 0]);
    expect(endingLine(seatEnding(f, 0))).toBe("Werewolf · Werewolf team");
    expect(endingWas(seatEnding(f, 0))).toBe("dealt Rustler");
    expect(endingLine(seatEnding(f, 1))).toBe("Rustler · Centaur team");
    const holder = seatEnding(f, 3);
    expect([holder.role, holder.team, holder.copier]).toEqual(["werewolf", "werewolf", "echo"]);
    expect(endingWas(holder)).toBe("dealt Sage · holds Echo (a copy)");
    expect(endingLine(seatEnding(f, 2))).toBe("Sage · Centaur team");
  });
  it("a bitten player keeps the card and ends on the Werewolf team", () => {
    const f = finalOf(["biter", "sage", "centaur", "centaur"], ["centaur", "centaur", "sentry"], s => { s.bitten.push({ seat: 1, by: 0 }); }, [2, 2, 3, 2]);
    const e = seatEnding(f, 1);
    expect([e.role, e.team, e.teamChanged, e.bitten, e.won]).toEqual(["sage", "werewolf", true, true, true]);
    expect(endingLine(e)).toBe("Sage · Werewolf team");
    expect(seatEnding(f, 2).teamChanged).toBe(false);
  });
  const name = (seat: number) => ["Frank", "Pejman", "Di", "Chris", "Robin"][seat];
  it("an Oxpecker takes the side of the seat it bonded to, win or lose", () => {
    // Bonded to a Whisperer; a Centaur is eliminated, so the Werewolf team wins and the Oxpecker with it.
    const won = finalOf(["oxpecker", "whisperer", "centaur", "werewolf"], ["centaur", "centaur", "sentry"], s => { s.marks["0"] = 1; }, [2, 2, 3, 2]);
    const e = seatEnding(won, 0);
    expect([e.role, e.ownTeam, e.team, e.teamChanged, e.won, e.mark]).toEqual(["oxpecker", "loner", "werewolf", true, true, { kind: "with", seat: 1 }]);
    expect(endingLine(e, name)).toBe("Oxpecker · with the Werewolf team (bonded to Pejman)");
    expect(endingReason(e, name)).toBe("bonded to Pejman");
    // The same bond when the Werewolf is eliminated: lost, still shown with the Werewolf team.
    const lost = seatEnding(finalOf(["oxpecker", "whisperer", "centaur", "werewolf"], ["centaur", "centaur", "sentry"], s => { s.marks["0"] = 1; }, [3, 3, 3, 2]), 0);
    expect([lost.team, lost.won]).toEqual(["werewolf", false]);
  });
  it("bonded to a copier, it takes the side the copy plays for; the bond follows the card", () => {
    const f = finalOf(["oxpecker", "echo", "werewolf", "sage"], ["centaur", "centaur", "sentry"], s => { s.adopted["1"] = "werewolf"; s.marks["0"] = 1; swap(s, 0, 3); }, [2, 2, 3, 2]);
    expect(seatEnding(f, 0).mark).toBeNull();
    const holder = seatEnding(f, 3);
    expect([holder.role, holder.team, holder.won]).toEqual(["oxpecker", "werewolf", false]);
    expect(endingLine(holder, name)).toBe("Oxpecker · with the Werewolf team (bonded to Pejman)");
    expect(endingWas(holder)).toBe("dealt Sage");
  });
  it("an Oxpecker with no bond, and a Cuckoo, stay loners; the Cuckoo names its egg", () => {
    const f = finalOf(["oxpecker", "cuckoo", "centaur", "werewolf"], ["centaur", "centaur", "sentry"], s => { s.marks["1"] = 2; }, [2, 2, 3, 2]);
    const ox = seatEnding(f, 0), cuckoo = seatEnding(f, 1);
    expect([ox.team, ox.teamChanged, ox.won]).toEqual(["loner", false, false]);
    expect(endingLine(ox, name)).toBe("Oxpecker · Loner (bonded to nobody)");
    expect([cuckoo.team, cuckoo.won, cuckoo.mark]).toEqual(["loner", true, { kind: "fall", seat: 2 }]);
    expect(endingLine(cuckoo, name)).toBe("Cuckoo · Loner (egged Di: wins if Di is eliminated)");
  });
  it("a bitten Oxpecker is no longer a loner: the bite decides, not the bond", () => {
    const f = finalOf(["oxpecker", "centaur", "biter", "centaur"], ["centaur", "centaur", "sentry"], s => { s.marks["0"] = 1; s.bitten.push({ seat: 0, by: 2 }); }, [1, 3, 1, 1]);
    const e = seatEnding(f, 0);
    expect([e.team, e.mark, e.bitten, e.won]).toEqual(["werewolf", null, true, true]);
    expect(endingLine(e, name)).toBe("Oxpecker · Werewolf team (bitten)");
  });
});

describe("night decisions left to chance", () => {
  it("names each seat whose night had a random decision, once, with the count", () => {
    const log = [
      { seat: 2, via: "forced" }, { seat: 0, via: "queued" }, { seat: 2, via: "forced" },
      { seat: 1, via: "forced" }, { seat: -1, via: "forced" }, { seat: 3, via: "auto" },
    ];
    expect(randomNight(log)).toEqual([{ seat: 1, count: 1 }, { seat: 2, count: 2 }]);
    expect(randomNight([])).toEqual([]);
  });
});
