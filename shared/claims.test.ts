import { describe, expect, it } from "vitest";
import { claimLedger, parseTalk } from "./claims";

const deck = ([["werewolf", "Werewolf", "werewolf", 2], ["sage", "Sage", "centaur", 1], ["rustler", "Rustler", "centaur", 1], ["centaur", "Centaur", "centaur", 1], ["phoenix", "Phoenix", "pyre", 1], ["sentry", "Sentry", "centaur", 1], ["echo", "Echo", "centaur", 1]] as const)
  .map(([id, name, team, copies]) => ({ id, name, team, copies }));
const players = ["Ada", "Bram", "Cobalt", "Dahlia", "Elm"].map((name, seat) => ({ seat, name }));
const msg = (n: number, seat: number, text: string) => ({ n, seat, from: players[seat].name, text });

describe("claim parsing", () => {
  it("reads first-person claims, not team talk, negations or conditionals", () => {
    const { claims } = parseTalk([
      msg(0, 0, "I'm the Sage."), msg(1, 1, "Rustler here, I swapped nothing."), msg(2, 2, "I'm a Centaur, on the Centaur team."),
      msg(3, 3, "I'm not the Sage. If I were the Phoenix I'd say so."), msg(4, 4, "I was dealt the Centaur card."),
    ], deck, players);
    expect(claims.map(c => [c.seat, c.role])).toEqual([[0, "sage"], [1, "rustler"], [4, "centaur"]]);
  });
  it("reads \"a Foal\" as the card, though \"a Centaur\" is the team", () => {
    const foal = deck.map(d => (d.id === "centaur" ? { ...d, name: "Foal" } : d));
    expect(parseTalk([msg(0, 0, "I'm a Foal."), msg(1, 1, "I'm a Centaur.")], foal, players).claims.map(c => [c.seat, c.role])).toEqual([[0, "centaur"]]);
  });
  it("reads looks at seats and at centre cards", () => {
    const { looks, centre } = parseTalk([msg(0, 0, "I'm the Sage. I read Cobalt's card: Werewolf."), msg(1, 3, "I looked at centre card 2 and saw Echo.")], deck, players);
    expect(looks).toEqual([{ by: 0, seat: 2, role: "werewolf", n: 0 }]);
    expect(centre).toEqual([{ by: 3, i: 2, role: "echo", n: 1 }]);
  });
});

describe("claim ledger", () => {
  it("flags over-claims, clashing looks and the truthful world", () => {
    const text = claimLedger({ chat: [msg(0, 0, "I'm the Sage. I saw seat 2 as a Werewolf."), msg(1, 2, "I am the Sage!"), msg(2, 1, "Rustler here.")], deck, players, center: 3, you: 4 });
    expect(text).toContain("Sage x1 in the deck, claimed by 2");
    expect(text).toContain("CLASHES with seat 2 Cobalt's claim of Sage");
    expect(text).toContain("Impossible");
  });
  it("says where the wolves must be when every claim is distinct", () => {
    const text = claimLedger({ chat: [msg(0, 0, "I'm the Sage."), msg(1, 1, "Rustler here."), msg(2, 2, "I'm the Sentry."), msg(3, 3, "I'm the Echo."), msg(4, 4, "I'm the Centaur. I saw centre card 1 as Sage.")], deck, players, center: 3 });
    expect(text).toContain("would be exactly the 3 centre cards");
    expect(text).toContain("A table where NO player is a Werewolf is rare");
    expect(text).toContain("CLASHES with the claims: every Sage in the deck is claimed (seat 0 Ada)");
  });
});
