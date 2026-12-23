/** Wolf allies know who the Werewolves are (the owner's rule, 23 Dec 2026): the group action `allies`. */
import { describe, expect, it } from "vitest";
import { dealFixed, freshProgress, orderOf, runTurn, seededRng, type GameState, type LogEntry, type NightSeat, type Plan } from "./engine";
import { NIGHT_ACTION } from "./nightActions";
import { isWolfAlly, knowsWolves, ROLE, ROLES, type RoleId } from "./roles";
import type { Rules } from "./settings";

const LABEL = "The Werewolves (as dealt)";
const state = (dealt: RoleId[], center: RoleId[], rules: Partial<Rules> = {}): GameState => dealFixed([...dealt, ...center], dealt.length, rules);
function night(s: GameState, plans: Record<number, Plan> = {}, adoptPlans: Record<number, Record<RoleId, Plan>> = {}): LogEntry[] {
  const log: LogEntry[] = [], rng = seededRng(5);
  const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress(), adoptPlans: adoptPlans[i] ?? {} }));
  orderOf(s).forEach((e, i) => log.push(...runTurn(s, e, seats, i + 1, rng, log, { force: true })));
  return log;
}
const told = (log: LogEntry[], seat: number) => log.filter(e => e.seat === seat && e.ev.kind === "seats").map(e => e.ev);

describe("wolf allies know the Werewolves", () => {
  it("every wolf ally wakes to it, with the pack or with the allies, except the Poacher", () => {
    const without = ROLES.filter(r => isWolfAlly(r) && !r.night?.includes("allies") && !r.tags.includes("pack")).map(r => r.id);
    expect(without).toEqual(["poacher"]);
    for (const r of ROLES.filter(knowsWolves)) {
      const s = state([r.id, "werewolf", "centaur", "hollowsage", "stalkinghorse"], ["sage", "centaur", "werewolf"]);
      expect(told(night(s), 0), r.id).toContainEqual({ kind: "seats", label: LABEL, seats: [1, 3] }); // the wolf outside the pack too; not the Stalking Horse
      expect(r.rules).toMatch(/you learn which players were dealt Werewolf cards/);
    }
  });
  it("tells the Moonsage before it reads, and tells neither the Werewolves nor the Sage", () => {
    const s = state(["moonsage", "werewolf", "sage", "werewolf"], ["centaur", "centaur", "rustler"]);
    const log = night(s);
    expect(log.filter(e => e.seat === 0).map(e => e.step)).toEqual(["allies", "read"]);
    expect(told(log, 1)).toEqual([{ kind: "seats", label: "The pack", seats: [3] }]);
    expect(told(log, 2)).toEqual([]);
  });
  it("lets an ally's target rule spare the Werewolves", () => {
    for (let k = 0; k < 20; k++) {
      const s = state(["moonsage", "werewolf", "sage", "werewolf"], ["centaur", "centaur", "rustler"]);
      const log = night(s, { 0: { read: { branches: [], otherwise: { kind: "pick", targets: [], random: { avoid: ["known"] } } } } });
      expect(log.find(e => e.seat === 0 && e.step === "read")!.ev).toMatchObject({ slots: [{ k: "p", i: 2 }] });
    }
  });
  it("tells an ally when nobody was dealt a Werewolf", () => {
    expect(told(night(state(["whelp", "sage", "centaur"], ["werewolf", "werewolf", "centaur"])), 0)).toEqual([{ kind: "seats", label: LABEL, seats: [] }]);
  });
  it("tells a copier that became an ally", () => {
    const s = state(["echo", "moonsage", "werewolf", "centaur"], ["centaur", "centaur", "sage"]);
    const log = night(s, { 0: { echo: { branches: [], otherwise: { kind: "pick", targets: [{ k: "p", i: 1 }] } } } });
    expect(told(log, 0)).toEqual([{ kind: "seats", label: LABEL, seats: [2] }]);
    expect(log.some(e => e.seat === 0 && e.step === "read")).toBe(true);
  });
  it("an Eavesdropper cannot tell a real ally's night from a ghost result by its own seat being missing", () => {
    const heard = (dealt: RoleId[], center: RoleId[]) => {
      const ev = night(state(dealt, center), { 0: { listen: { branches: [], otherwise: { kind: "name", role: "moonsage" } } } }).find(e => e.ev.kind === "overhear")!.ev;
      return ev.kind === "overhear" ? ev.copied.filter(c => c.step === "allies").map(c => c.ev) : [];
    };
    const both = [{ kind: "seats", label: LABEL, seats: [0, 2] }];
    expect(heard(["eavesdropper", "moonsage", "werewolf", "centaur"], ["centaur", "centaur", "sage"])).toEqual(both);
    expect(heard(["eavesdropper", "centaur", "werewolf", "centaur"], ["moonsage", "centaur", "sage"])).toEqual(both);
  });
  it("is read-only and named for the public order without saying who performs it", () => {
    expect(NIGHT_ACTION.allies.group).toBe(true);
    expect(ROLE.moonsage.night).toEqual(["allies", "read-moonsage"]);
    expect(ROLE.sage.night).toEqual(["read"]);
  });
});
