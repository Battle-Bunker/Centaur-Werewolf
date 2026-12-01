import { describe, expect, it } from "vitest";
import { heldRoles, dealFixed, resolveVote } from "../../shared/engine";
import type { RoleId } from "../../shared/roles";
import { endingLine, endingWas, seatEnding } from "./ending";

/** A finished game as the result view carries it, from a real engine state. */
function finalOf(dealt: RoleId[], centre: RoleId[], change: (s: ReturnType<typeof dealFixed>) => void, votes: (number | null)[]) {
  const s = dealFixed([...dealt, ...centre], dealt.length);
  change(s);
  const outcome = resolveVote(heldRoles(s), votes, { bitten: s.bitten, marks: s.marks, held: s.inst, rules: s.rules });
  return { dealt: s.dealt, cards: s.cards, inst: s.inst, adopted: s.adopted, bitten: s.bitten, phoenixInst: s.phoenixInst, votes, forcedVotes: [] as number[], outcome } as unknown as Parameters<typeof seatEnding>[0];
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
});
