/**
 * What this viewer knows about each card position, as markers pinned to seats and centre cards on the table: what
 * their own night taught them (from their journal), what everyone was shown (proclamations at dawn) and the public
 * marks (the egg). Driven by the log's event kinds, not by card ids; an event kind this file does not know pins
 * nothing and still reads as a sentence in the journal (shared/text.ts).
 */
import type { LogEntry, LogEvent } from "../../shared/engine";
import { aRole, ROLE, ROLES, roleName, slotKey, type RoleId, type Slot, type Team } from "../../shared/roles";
import type { View } from "./store";
import { teamShort } from "./teams";

export interface Marker {
  /** Short words on the pin: "Saw Werewolf", "Moved". */
  label: string;
  /** The sentence behind it, for the tooltip and screen readers. */
  title: string;
  role?: RoleId;
  team?: Team;
  tone: "seen" | "team" | "kin" | "moved" | "still" | "swap" | "shown" | "mark" | "order" | "veil" | "bite" | "heard";
}

const who = (v: View, i: number, viewer: number) => (i === viewer ? "your card" : `${v.players[i]?.name ?? `seat ${i}`}'s card`);
const where = (s: Slot, v: View, viewer: number) => (s.k === "c" ? `centre card ${s.i + 1}` : who(v, s.i, viewer));
/** "The Phoenix (as dealt)" → "Phoenix", "Fellow Kindlers" → "Kindler", "The Werewolves (as dealt)" → "Werewolf", "The pack" → "Pack". */
const pinWord = (label: string) => {
  const w = label.replace(/\s*\(.*\)$/, "").replace(/^(A|An|The|Your|Fellow)\s+/i, "");
  const one = /^\w+$/.test(w) ? w.replace(/lves$/, "lf").replace(/(\w\w)s$/, "$1") : w;
  return one.charAt(0).toUpperCase() + one.slice(1);
};

/** Markers for one event. `heard`: copied from someone else's night (the Eavesdropper), so marked as such. */
function eventMarkers(ev: LogEvent, e: LogEntry, v: View, viewer: number, add: (s: Slot, m: Marker) => void, heard = false) {
  const pre = heard ? "Heard: " : "";
  const tone = (t: Marker["tone"]): Marker["tone"] => (heard ? "heard" : t);
  switch (ev.kind) {
    case "look":
      ev.slots.forEach((s, i) => {
        if (ev.roles) add(s, { label: `${pre}${heard ? "" : "Saw "}${roleName(ev.roles[i])}`, role: ev.roles[i], team: ROLE[ev.roles[i]]?.team, tone: tone("seen"), title: `${heard ? "Overheard: the card" : "You saw"} ${roleName(ev.roles[i])} at ${where(s, v, viewer)} (night turn ${e.turn}). It may have moved since${heard ? "" : ", and a look can be misled"}.` });
        else if (ev.teams) add(s, { label: `${pre}${teamShort(ev.teams[i])}`, team: ev.teams[i], tone: tone("team"), title: `${heard ? "Overheard" : "You learned"}: ${where(s, v, viewer)} is on the ${teamShort(ev.teams[i])} side.` });
      });
      return;
    case "seats": {
      // Coloured by team when the label names a card ("Phoenix") or a tag of the learner's own card ("pack").
      const word = pinWord(ev.label);
      const named = ROLES.find(r => r.name.toLowerCase() === word.toLowerCase());
      const team = named?.team ?? (ROLE[e.role]?.tags.includes(word.toLowerCase()) ? ROLE[e.role].team : undefined);
      ev.seats.forEach((i, k) => {
        const r = ev.roles?.[k];
        // A named seat (the Tracker's scout): the pin shows the card it was dealt.
        if (r) add({ k: "p", i }, { label: `${pre}Dealt ${roleName(r)}`, role: r, team: ROLE[r]?.team, tone: tone("kin"), title: `${ev.label}: ${v.players[i]?.name ?? `seat ${i}`} was dealt ${aRole(r)} (the card may have moved since).` });
        else add({ k: "p", i }, { label: `${pre}${word}`, team, tone: tone("kin"), title: `${ev.label}: ${v.players[i]?.name ?? `seat ${i}`} (as dealt; the card may have moved since).` });
      });
      return;
    }
    case "swap":
      for (const s of [ev.a, ev.b]) add(s, { label: `${pre}Swapped`, tone: tone("swap"), title: `${heard ? "Overheard: swapped" : "You swapped"} ${where(ev.a, v, viewer)} and ${where(ev.b, v, viewer)}.` });
      return;
    case "rotate":
      ev.slots.forEach((s, i) => add(s, { label: `${pre}Stampede ${i + 1}`, tone: tone("order"), title: `The stampede: this card went on to ${where(ev.slots[(i + 1) % ev.slots.length], v, viewer)}.` }));
      return;
    case "moved":
      ev.slots.forEach((s, i) => add(s, ev.moved[i] ? { label: `${pre}Moved`, tone: tone("moved"), title: `${where(s, v, viewer)} was moved during the night (so far, when checked).` } : { label: `${pre}Not moved`, tone: tone("still"), title: `${where(s, v, viewer)} had not been moved when checked.` }));
      return;
    case "distort":
      if (ev.slot) add(ev.slot, { label: ev.role ? `Shows ${roleName(ev.role)}` : "Led astray", role: ev.role ?? undefined, tone: "veil", title: `You distorted ${where(ev.slot, v, viewer)}: until dawn every look at it shows ${ev.role ? roleName(ev.role) : "a random wrong role"}.` });
      else if (ev.viewer !== undefined) add({ k: "p", i: ev.viewer }, { label: "Veiled", tone: "veil", title: `You veiled ${v.players[ev.viewer]?.name ?? "this player"}'s eyes: tonight every centre card they look at shows ${ev.role ? roleName(ev.role) : "a random wrong role"}.` });
      return;
    case "witness":
      // Pairs: slots[2k] and slots[2k+1] are one proclamation about roles[k].
      ev.roles.forEach((r, k) => [ev.slots[2 * k], ev.slots[2 * k + 1]].filter(Boolean).forEach(s => add(s, { label: `1 of 2: ${roleName(r)}?`, role: r, tone: "shown", title: `You saw the ${roleName(ev.by)}'s proclamation: at least one of ${where(ev.slots[2 * k], v, viewer)} and ${where(ev.slots[2 * k + 1], v, viewer)} is ${roleName(r)}.` })));
      return;
    case "forge":
      ev.slots.forEach(s => add(s, { label: `Forged: ${roleName(ev.roles[0])}`, role: ev.roles[0], tone: "veil", title: `Your forgery, published at dawn as the ${roleName(ev.as)}'s: at least one of ${ev.slots.map(x => where(x, v, viewer)).join(" and ")} is ${roleName(ev.roles[0])}.` }));
      return;
    case "overhear":
      for (const c of ev.copied) eventMarkers(c.ev, e, v, viewer, add, true);
      return;
    case "bite":
      if (ev.took) add({ k: "p", i: ev.seat }, { label: "Bitten", tone: "bite", title: `You bit ${v.players[ev.seat]?.name ?? "this player"}: they join the Werewolf team at dawn.` });
      return;
    case "mark":
      if (!ev.public) add({ k: "p", i: ev.seat }, { label: pinWord(ev.label), tone: "mark", title: `${ev.label}: on ${v.players[ev.seat]?.name ?? `seat ${ev.seat}`}. It stays with the card that made it.` });
      return;
    default:
      return;
  }
}

export function markersFor(v: View, journal: LogEntry[], viewer: number): Record<string, Marker[]> {
  const out: Record<string, Marker[]> = {};
  const add = (s: Slot, m: Marker) => { (out[slotKey(s)] ??= []).push(m); };
  for (const e of journal) eventMarkers(e.ev, e, v, viewer, add);
  for (const sh of v.game?.shown ?? []) {
    const slots = shownSlots(sh);
    for (const s of slots) add(s, { label: slots.length > 1 ? `1 of ${slots.length}: ${roleName(sh.role)}?` : `Said ${roleName(sh.role)}`, role: sh.role, team: ROLE[sh.role]?.team, tone: "shown", title: shownSentence(sh, v, viewer) });
  }
  for (const r of v.game?.revealed ?? []) {
    add({ k: "p", i: r.seat }, { label: `Shown ${roleName(r.role)}`, role: r.role, team: ROLE[r.role]?.team, tone: "shown", title: revealedSentence(r, v, viewer) });
  }
  for (const m of v.game?.marks ?? []) {
    add({ k: "p", i: m.seat }, { label: pinWord(m.label), tone: "mark", title: `${m.label} lies on ${v.players[m.seat]?.name ?? `seat ${m.seat}`}: everyone sees it, nobody knows who laid it.` });
  }
  return out;
}

/** A card a Torchbearer revealed, as a sentence. */
export const revealedSentence = (r: { seat: number; role: RoleId }, v: View, viewer: number) => `Revealed to everyone: at the end of the night, ${who(v, r.seat, viewer)} looked like ${aRole(r.role)}. A disguise can fool a Torchbearer.`;

type ShownLike = { slots?: Slot[]; slot?: Slot; role: RoleId; by: RoleId; atDawn: boolean };
/** The cards a proclamation names (pairs now; a single slot from older data). */
export const shownSlots = (sh: ShownLike): Slot[] => sh.slots ?? (sh.slot ? [sh.slot] : []);
/** A proclamation as a sentence that never claims certainty. */
export function shownSentence(sh: ShownLike, v: View, viewer: number): string {
  const slots = shownSlots(sh);
  const names = slots.map(s => where(s, v, viewer));
  const what = slots.length > 1 ? `at least one of ${names.join(" and ")} is ${roleName(sh.role)}` : `${names[0]} is ${roleName(sh.role)}`;
  return `Proclaimed${sh.atDawn ? " at dawn" : ""} as the ${roleName(sh.by)}'s: ${what}. Not proof: a forger may have made it, a look may have been distorted, and cards may have moved since.`;
}

/** Facts that are not about one card: counts, the census, what was heard of nobody. */
export function looseFacts(journal: LogEntry[]): string[] {
  const out: string[] = [];
  for (const e of journal) {
    if (e.ev.kind === "count") out.push(`${e.ev.label}: ${e.ev.n}`);
    if (e.ev.kind === "census") out.push(`In the centre (dealt, not where): ${e.ev.roles.map(roleName).join(", ")}${e.ev.roles.length < e.ev.of ? ` (${e.ev.roles.length} of ${e.ev.of})` : ""}.`);
  }
  return out;
}

/** Private dawn notices to this player: their team changed, their card changed, what they became. */
export function notices(v: View): { tone: "bite" | "phoenix" | "copy"; title: string; text: string; role?: RoleId }[] {
  const mine = v.game?.mine;
  if (!mine) return [];
  const out: ReturnType<typeof notices> = [];
  if (mine.status.became) out.push({ tone: "copy", role: mine.status.became, title: `You became the ${roleName(mine.status.became)}`, text: mine.status.passive ? `Your card is a passive copy of the ${roleName(mine.status.became)} for the rest of the game: its team and its win (a Werewolf if it is one), but none of its actions or powers.` : `Your card is a copy of the ${roleName(mine.status.became)} for the rest of the game: its team, its win, its powers.` });
  if (mine.status.bitten) {
    const e = mine.journal.find(x => x.ev.kind === "bitten");
    const by = e?.ev.kind === "bitten" ? e.ev.by : null;
    out.push({ tone: "bite", title: "You were bitten", text: `${by === null ? "" : `${v.players[by]?.name ?? `Seat ${by}`} bit you. `}You now win only with the Werewolf team, whatever card you hold. You are not a Werewolf.` });
  }
  if (mine.status.heir === "werewolf") out.push({ tone: "bite", role: "werewolf", title: "Your card became a Werewolf", text: "No player held a Werewolf card at dawn, so the Whelp's card you hold has become one. You are a Werewolf now: if you are eliminated, that counts as a Werewolf eliminated." });
  else if (mine.status.heir) out.push({ tone: "phoenix", role: "phoenix", title: "Your card became a Phoenix", text: "No player held a Phoenix at dawn, so the Heir's card you hold has become one. If you are eliminated, the Pyre wins." });
  return out;
}
