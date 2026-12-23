/** Words for slots, decisions and log entries, in the second person for your own journal and the third for the log. */
import { orderOf, type Decision, type GameState, type LogEntry, type LogEvent, type RandomPick } from "./engine";
import { actionName } from "./nightActions";
import { entryAction } from "./nightOrder";
import { isVar, scriptVars, type Cond, type Target, type VarRef } from "./nightVars";
import { aRole, ROLE, roleName, TEAM_NAME, type RoleId, type Slot, type StepDef } from "./roles";

/** All the wording needs of a table: its players' names by seat. */
export interface Names { players: { name: string }[] }

/** "Alice (seat 2)": a seat always comes with its number, so it can be used as an argument straight away. */
export const seatName = (i: number, v: Names) => `${v.players[i]?.name ?? "Seat"} (seat ${i})`;

/** "you", "Alice (seat 2)", "centre card 2". */
export function slotLabel(s: Slot, v: Names, viewer: number): string {
  if (s.k === "c") return `Centre ${s.i + 1}`;
  return s.i === viewer ? "You" : seatName(s.i, v);
}
/** "your card", "Alice (seat 2)'s card", "centre card 2". */
export function cardOf(s: Slot, v: Names, viewer: number): string {
  if (s.k === "c") return `centre card ${s.i + 1}`;
  return s.i === viewer ? "your card" : `${seatName(s.i, v)}'s card`;
}

/** A variable in the player's words ("The Phoenix (as dealt)"); `role`: whose script it belongs to. */
export const varLabel = (ref: VarRef | string, role: RoleId): string => {
  const name = (id: string) => scriptVars(ROLE[role]).find(v => v.id === id)?.label ?? id;
  if (typeof ref === "string") return name(ref);
  return `${name(ref.var)}${ref.except ? `, not ${lower(name(ref.except))}` : ""}`;
};
const lower = (x: string) => x[0].toLowerCase() + x.slice(1);
/** One of what a variable holds, as a target or a role to name: "A fellow Kindler". */
export const oneLabel = (ref: VarRef, role: RoleId): string => {
  const def = scriptVars(ROLE[role]).find(v => v.id === ref.var);
  return `${def?.one ?? varLabel(ref.var, role)}${ref.except ? `, not ${lower(oneLabel({ var: ref.except }, role))}` : ""}${ref.nearest ? " (nearest clockwise)" : ""}`;
};
export const targetLabel = (t: Target, v: Names, viewer: number, role: RoleId) => (isVar(t) ? oneLabel(t, role) : slotLabel(t, v, viewer));
const roleWord = (r: RoleId | VarRef, role: RoleId) => (isVar(r) ? lower(oneLabel(r, role)) : roleName(r));

/** A condition in words: "the Phoenix (as dealt) is Alice (seat 2)". */
export function condLabel(c: Cond, v: Names, viewer: number, role: RoleId): string {
  const what = lower(varLabel(c.var, role));
  if ("some" in c) return `${what}: ${c.some ? "at least one" : "none"}`;
  if ("has" in c) return `${what}: ${isVar(c.has) ? `includes ${lower(varLabel(c.has, role))}` : slotLabel(c.has, v, viewer)}`;
  if ("roles" in c) return `${what}: ${c.roles.map(roleName).join(" / ")}`;
  if ("teams" in c) return `${what}: ${c.teams.map(t => TEAM_NAME[t]).join(" / ")}`;
  if ("is" in c) return `${what}: ${c.is ? "yes" : "no"}`;
  return `${what}: ${c.min === c.max ? c.min : [c.min !== undefined ? `at least ${c.min}` : "", c.max !== undefined ? `at most ${c.max}` : ""].filter(Boolean).join(", ")}`;
}

/** `role`: the role whose step it is (needed only to name its variables). */
export function decisionLabel(d: Decision, step: StepDef, v: Names, viewer: number, role: RoleId = ""): string {
  if (d.kind === "skip") return step.skipLabel ?? "Skip";
  if (d.kind === "do") return step.doLabel ?? "Do it";
  if (d.kind === "name") return roleWord(d.role, role);
  const as = d.role ? ` as ${roleWord(d.role, role)}` : "";
  return d.random ? `${randomLabel(d.random, role)}${as}` : `${d.targets.map(t => targetLabel(t, v, viewer, role)).join(" + ")}${as}`;
}

/** A target rule in words: "At random, not my group". */
export const randomLabel = (r: RandomPick, role: RoleId = "") => `At random${r.avoid.map(a => `, not ${a === "known" ? "my group" : a === "seen" ? "a card I looked at" : lower(varLabel(a, role))}`).join("")}`;

const VIA: Record<LogEntry["via"], string> = { auto: "", queued: "by your rule", live: "chosen", forced: "random: no rule" };
export const viaLabel = (e: LogEntry) => VIA[e.via];

const teamWords = (t: keyof typeof TEAM_NAME) => (t === "loner" ? "a loner (wins alone)" : t === "pyre" ? "of the Pyre" : `on the ${TEAM_NAME[t]}`);
const seatWord = (i: number, v: Names, viewer: number) => (i === viewer ? "you" : seatName(i, v));

/**
 * One event as a sentence. `who` is the subject ("You", "Bo (seat 1)", "The Sage"); `self` is the actor's seat (whose
 * card is "their own card" in the third person); `viewer` is the seat reading (-1: nobody).
 */
function sentence(ev: LogEvent, role: RoleId, step: string, who: string, self: number, mine: boolean, v: Names, viewer: number): string {
  const own = (s: Slot) => (!mine && s.k === "p" && s.i === self ? "their own card" : cardOf(s, v, viewer));
  switch (ev.kind) {
    case "look": {
      if (!ev.slots.length) return `${who} found no card to look at.`;
      const parts = ev.slots.map((s, i) => `${own(s)}: ${ev.roles ? roleName(ev.roles[i]) : teamWords(ev.teams![i])}`);
      return `${who} ${ev.roles ? "looked at" : "learned the team of"} ${parts.join("; ")}.`;
    }
    case "swap": return `${who} swapped ${own(ev.a)} and ${own(ev.b)}.`;
    case "seats": {
      const names = ev.seats.map((i, k) => `${seatWord(i, v, viewer)}${ev.roles?.[k] ? ` (dealt ${aRole(ev.roles[k])})` : ""}`);
      if (mine) return names.length ? `${ev.label}: ${names.join(", ")}.` : `${ev.label}: nobody else. No other player was dealt one.`;
      return `${who} learned "${ev.label}": ${names.join(", ") || "nobody else"}.`;
    }
    case "moved": return `${who} checked the watch: ${ev.slots.map((s, i) => `${own(s)} ${ev.moved[i] ? "was moved" : "was not moved"}`).join("; ")}.`;
    case "rotate": return `${who} stampeded three cards: ${ev.slots.map(s => own(s)).join(" → ")} → back to the first.`;
    case "announce": return `${who} proclaimed: at least one of ${ev.slots.map(own).join(" and ")} is ${aRole(ev.roles[0])}. ${ev.atDawn ? "Everyone is shown this at dawn, with any other proclamation (a Forger's looks the same)." : "Everyone was shown this."}`;
    case "count": return mine ? `${ev.label}: ${ev.n}.` : `${who} counted ${ev.n} ${ev.label.toLowerCase()}.`;
    case "reveal": return ev.shown ? `${who} held up a torch: everyone is shown at dawn that ${seatWord(ev.seat, v, viewer)} had ${aRole(ev.role)}.` : `${who} saw a card that is not on the Centaur team, so it is not shown to anyone else.`;
    case "census": return `${who === "You" ? "The census" : `${who}'s census`}: ${ev.roles.length < ev.of ? `${ev.roles.length} of the ${ev.of} roles dealt to the centre` : `the ${ev.of} roles dealt to the centre`} are ${ev.roles.map(roleName).join(", ")} (not where).${ev.covers ? ` Pack covers (claim these so the pack's claims do not collide): ${ev.covers.map(c => `${seatWord(c.seat, v, viewer)}: ${c.role ? roleName(c.role) : "no cover"}`).join("; ")}.` : ""}`;
    case "distort":
      if (ev.slot) return `${who} distorted ${own(ev.slot)}: until dawn every look at it shows ${ev.role ? roleName(ev.role) : "a random wrong role"}.`;
      return `${who} veiled ${seatWord(ev.viewer!, v, viewer)}'s eyes: tonight every centre card they look at shows ${ev.role ? roleName(ev.role) : "a random wrong role"}.`;
    case "cut": return `${who} cut ${seatWord(ev.seat, v, viewer)} off for ${Math.round((ev.until - ev.from) / 1000)} seconds, as if their connection had dropped.`;
    case "witness": return ev.roles.length ? `${who} saw the ${roleName(ev.by)}'s proclamation: ${ev.roles.map((r, k) => `at least one of ${cardOf(ev.slots[2 * k], v, viewer)} and ${cardOf(ev.slots[2 * k + 1], v, viewer)} is ${aRole(r)}`).join("; ")}.` : `${who} saw that the ${roleName(ev.by)} proclaimed nothing tonight.`;
    case "forge": return `${who} forged a proclamation: at least one of ${ev.slots.map(s => cardOf(s, v, viewer)).join(" and ")} is ${aRole(ev.roles[0])}. At dawn it is published as the ${roleName(ev.as)}'s.`;
    case "overhear": {
      const name = roleName(ev.role);
      if (!ev.copied.length) return `${who} listened for the ${name} and heard nothing.`;
      const lines = ev.copied.map(c => sentence(c.ev, ev.role, c.step, `The ${name}`, -2, false, v, viewer));
      return `${who} overheard the ${name}: ${lines.join(" ")}`;
    }
    case "bite": return ev.took ? `${who} bit ${seatWord(ev.seat, v, viewer)}: at dawn they join the Werewolf team.` : `${who} went to bite ${seatWord(ev.seat, v, viewer)}, but their card is already on the Werewolf team, so nothing happened.`;
    case "mark":
      if (ev.unheld) return `Nobody held the ${roleName(role)}, so the game laid ${ev.label.toLowerCase()} on ${seatWord(ev.seat, v, viewer)} at random. It benefits nobody.`;
      return `${who} ${ev.public ? "laid" : "made"} ${ev.label.toLowerCase().replace(/^your /, mine ? "your " : "their ")} on ${seatWord(ev.seat, v, viewer)}${ev.public ? ". Everyone sees the egg at dawn, but not who laid it" : ""}.`;
    case "bitten": return mine ? `At dawn: you were bitten${ev.by === null ? "" : ` by ${seatWord(ev.by, v, viewer)}`}. You now win only with the Werewolf team. You are not a Werewolf, and you lose any creature rules.` : `${who} ${who === "You" ? "were" : "was"} bitten${ev.by === null ? "" : ` by ${seatWord(ev.by, v, viewer)}`} and joined the Werewolf team.`;
    case "heir":
      if (ev.role === "werewolf") return mine
        ? `At dawn: no player held a Werewolf card, so the card you hold (a Whelp's) has become a Werewolf. You are a Werewolf now: if you are eliminated, that counts as a Werewolf eliminated.${ev.census ? ` The census: the roles dealt to the centre are ${ev.census.map(roleName).join(", ")} (not where).` : ""}`
        : `${who} held a Whelp's card, which became a Werewolf at dawn (no player held one).`;
      return mine ? "At dawn: no player held a Phoenix, so the card you hold (an Heir's) has become a Phoenix. If you are eliminated, the Pyre wins." : `${who} held an Heir's card, which became a Phoenix at dawn (no player held one).`;
    case "dealt": return mine
      ? ev.dealt ? `Another player was dealt ${aRole(ev.role)} (or a card that passes for one): you do not read a card tonight.` : `No other player was dealt ${aRole(ev.role)}: you read a card in its place.`
      : `${who} learned that ${ev.dealt ? "another player was" : "no other player was"} dealt ${aRole(ev.role)}.`;
    case "compare": return `${who} compared ${ev.slots.map(x => cardOf(x, v, viewer)).join(" and ")}: they looked to be on ${ev.same ? "the same team" : "different teams"}.`;
    case "adopt":
      if (ev.passive) return `${who} saw a card not on the Centaur team and became a passive copy of the ${roleName(ev.role)}${mine ? ": from now on you are on its team, count as a Werewolf if it does and win by its rule, but you perform none of its actions (you wake only with a group of it still to come tonight)" : ""}.`;
      return `${who} became a copy of the ${roleName(ev.role)}${mine ? ": from now on you are that role (team, win, powers) and act in its turn" : ""}.`;
    case "void": return mine ? ev.why : `${who}: ${ev.why.replace(/\byou were\b/g, "they were").replace(/\byou\b/g, "they")}`;
    case "daySwap": return `${who} swapped the cards of ${seatWord(ev.a, v, viewer)} and ${seatWord(ev.b, v, viewer)} as the vote phase ended.`;
    case "skip": {
      const s = ROLE[role]?.steps?.find(x => x.id === step);
      return `${who} chose: ${s?.skipLabel ?? "skip"} (${s?.title ?? step}).`;
    }
  }
}

/** One log entry as a sentence. `viewer` is the seat reading it (-1 for nobody: everything in the third person). */
export function describe(e: LogEntry, v: Names, viewer: number): string {
  const mine = e.seat === viewer && e.seat >= 0;
  const who = e.seat < 0 ? "The game" : mine ? "You" : seatName(e.seat, v);
  let text = sentence(e.ev, e.role, e.step, who, e.seat, mine, v, viewer);
  if (e.cond) {
    const { saw, branch, when } = e.cond;
    const rule = branch === null ? "the \"otherwise\" decision" : when ? `the branch for ${[...(branch.length ? [branch.map(roleName).join(" / ")] : []), ...when.map(c => condLabel(c, v, viewer, e.role))].join(", and ")}` : `the branch for ${branch.map(roleName).join(" / ")}`;
    text += ` (${mine ? "your" : "their"} plan${saw.length ? ` for having seen ${saw.map(roleName).join(", ")}` : ""}: ${rule})`;
  }
  return text;
}

/** "NIGHT NOISE: told Sage, was Werewolf": one clause per noisy card of a look (for a team-only look: the team told, from a random other role). */
export function noiseNote(look: LogEvent | undefined, truth: RoleId[], noise: (RoleId | null)[]): string {
  const told = (i: number) => (look?.kind !== "look" ? "another role" : look.roles ? roleName(look.roles[i]) : `"${teamWords(look.teams![i])}" (the team of a random card)`);
  const parts = noise.flatMap((n, i) => (n === null ? [] : [`told ${told(i)}, was ${roleName(truth[i])}${n !== truth[i] ? ` (without the noise it would have shown ${roleName(n)})` : ""}`]));
  return `NIGHT NOISE: ${parts.join("; ")}`;
}

/** What only the post-game log adds to an entry: the truth behind a glamour, where an overheard copy came from. */
export function revealHidden(e: LogEntry, v: Names): string {
  const h = e.hidden;
  if (!h) return "";
  const out: string[] = [];
  if (h.cards) out.push(`the cards showed ${h.cards.map(roleName).join(" and ")}`);
  if (h.truth) out.push(`truly ${h.truth.map(roleName).join(", ")}`);
  if (h.noise) out.push(noiseNote(e.ev, h.truth ?? [], h.noise));
  h.copied?.forEach((c, k) => { if (c) out.push(`in the copy, ${noiseNote(e.ev.kind === "overhear" ? e.ev.copied[k]?.ev : undefined, c.truth, c.noise)}`); });
  if (h.role) out.push(`it showed ${roleName(h.role)}`);
  if (h.instance) out.push(`acted ${h.instance.n} of ${h.instance.of} in this stack`);
  if (h.source !== undefined) out.push(h.source === "ghost" ? "nobody held it: a ghost result from their own seat" : h.source === "none" ? "nobody held it" : `copied from ${seatName(h.source, v)}`);
  return out.length ? ` [${out.join("; ")}]` : "";
}

/** One log entry as the post-game log lists it: the action it belongs to, what happened, and what was really true. */
export function nightLine(e: LogEntry, s: GameState, v: Names): string {
  const order = orderOf(s), when = e.turn > order.length ? (e.step === "day" ? "Day" : "Dawn") : actionName(entryAction(order[e.turn - 1] ?? "?"));
  return `[${when}] ${describe(e, v, -1)}${revealHidden(e, v)}${e.via === "forced" ? " (random: no rule)" : ""}${e.hidden?.instance ? ` (acted ${e.hidden.instance.n} of ${e.hidden.instance.of} in this stack)` : ""}`;
}

/** How a seat's vote reads in the results: by whom, for whom, and whether the game cast it. */
export function voteLine(seat: number, target: number, random: boolean, v: Names): string {
  return random ? `${seatName(seat, v)} did not vote in time: voted at random for ${seatName(target, v)}.` : `${seatName(seat, v)} voted for ${seatName(target, v)}.`;
}

export const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000));
export function clock(ms: number): string {
  const s = seconds(ms);
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : `${s}s`;
}

/** "1st", "2nd", "3rd", "11th". */
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
