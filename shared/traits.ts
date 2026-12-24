/**
 * What a character is like, in a few plain dimensions: the taxonomy the character gallery browses by
 * (docs/design/character-gallery.md). Everything here is DERIVED from the role data (shared/roles.ts) and the night
 * actions it references (shared/nightActions.ts): no role is classified by hand, so a new card is filed as soon as it
 * is defined.
 *
 * The dimensions mirror how a role is built:
 *   night    what its night steps DO, one verb per effect family (look, learn seats, swap, distort/forge, adopt, mark)
 *   touches  WHOSE card each of those acts on (the step's pick pools and the refs of the effect: other players, the
 *            actor's own card, the centre). Night and touches are matched together, per effect: "swaps · own card"
 *            finds the cards that swap their OWN card, not those that swap something and look at their own.
 *   day      its powers in the day: a vote modifier, a chat seal, a day power
 *   nature   what it is: counts as a Werewolf, a wolf ally (Werewolf team, not a Werewolf), wakes with the pack, a shadow twin, special when eliminated
 * The team is not a facet: it is the gallery's tabs.
 */
import { isWolfAlly, ROLE, ROLES, type Effect, type Pool, type Ref, type RoleDef, type RoleId, type StepDef } from "./roles";

export type NightVerb = "see" | "learn" | "move" | "deceive" | "copy" | "mark" | "sleep";
export type Zone = "players" | "own" | "centre";
export type DayTrait = "vote" | "seal" | "act";
export type NatureTrait = "wolf" | "ally" | "pack" | "twin" | "fate" | "immune";

/** One thing a character does at night: a verb and, unless it touches no card (sleeping), whose card. */
export interface NightDeed { verb: NightVerb; zone?: Zone }
export interface Profile { night: NightDeed[]; day: DayTrait[]; nature: NatureTrait[] }

export type FacetId = "night" | "touches" | "day" | "nature";
export interface FacetValue { id: string; label: string; /** One line for the chip's tooltip and the detail pane. */ means: string }
export interface Facet { id: FacetId; /** The facet's heading, a question a deck builder asks. */ label: string; values: FacetValue[] }

/** The gallery's filters, in the order shown. Few on purpose: four facets, twenty-one values in all. */
export const FACETS: Facet[] = [
  {
    id: "night", label: "At night it…", values: [
      { id: "see", label: "Sees", means: "Looks at a card, counts the centre, or reads a proclamation: it learns something true (unless deceived)." },
      { id: "learn", label: "Learns who", means: "Is told which seats were dealt certain cards: the pack, the brood, a Werewolf, a seer." },
      { id: "move", label: "Swaps", means: "Moves cards between places. Whoever ends up holding a card plays for its team." },
      { id: "deceive", label: "Deceives", means: "Disguises a card, fogs a player's eyes, or forges a proclamation." },
      { id: "copy", label: "Copies", means: "Becomes another role for the rest of the game." },
      { id: "mark", label: "Marks a player", means: "Puts something on a player: an egg, a bond, a bite." },
      { id: "sleep", label: "Sleeps", means: "Has no night action." },
    ],
  },
  {
    id: "touches", label: "…touching", values: [
      { id: "players", label: "Other players' cards", means: "Its night acts on other players' cards or seats." },
      { id: "own", label: "Its own card", means: "Its night acts on its own card: a swap here changes its own team." },
      { id: "centre", label: "The centre", means: "Its night acts on the face-down centre cards." },
    ],
  },
  {
    id: "day", label: "By day it…", values: [
      { id: "vote", label: "Has extra vote power", means: "Its holder's vote counts for more (or does more) at the count." },
      { id: "seal", label: "Posts a sealed message", means: "Once, posts a message sealed with a role's name (real or forged)." },
      { id: "act", label: "Acts in the day", means: "Has a day power: a secret swap, or cutting a player off." },
    ],
  },
  {
    id: "nature", label: "It is…", values: [
      { id: "wolf", label: "A Werewolf", means: "Counts as a Werewolf when eliminated (what the Centaurs hunt)." },
      { id: "ally", label: "Not a Werewolf (wolf ally)", means: "On the Werewolf team but not a Werewolf: under the Blood Price its elimination counts for neither side." },
      { id: "pack", label: "In the pack", means: "Wakes with the pack: knows the other pack cards, and they know it." },
      { id: "twin", label: "A shadow twin", means: "Does exactly what another role does at night, for another team." },
      { id: "fate", label: "Special when eliminated", means: "Its elimination decides something on its own: the Phoenix burns, a decoy wins for its team, an heir takes over." },
      { id: "immune", label: "Cannot be eliminated", means: "Whoever holds it survives the vote, however many votes they get." },
    ],
  },
];
export const FACET: Record<FacetId, Facet> = Object.fromEntries(FACETS.map(f => [f.id, f])) as Record<FacetId, Facet>;
export const facetValue = (facet: FacetId, id: string) => FACET[facet].values.find(v => v.id === id);

const POOL_ZONE: Record<Pool, Zone> = { self: "own", others: "players", cw: "players", ccw: "players", center: "centre" };

/** The zones a ref can name, within a script: the actor's card, or the pools its pick came from. */
function refZones(ref: Ref, step: StepDef, steps: StepDef[]): Zone[] {
  if (ref === "self") return ["own"];
  if ("cw" in ref) return ["players"];
  const from = "from" in ref ? steps.find(s => s.id === ref.from) : step;
  return (from?.pick?.pools ?? []).map(p => POOL_ZONE[p]);
}
const picks = (step: StepDef) => (step.pick?.pools ?? []).map(p => POOL_ZONE[p]);

/** What one effect does, as deeds. */
function deeds(e: Effect, step: StepDef, steps: StepDef[]): NightDeed[] {
  const at = (verb: NightVerb, zones: Zone[]) => [...new Set(zones)].map(zone => ({ verb, zone }));
  switch (e.kind) {
    case "look": return at("see", e.targets === "picks" ? picks(step) : e.targets.flatMap(r => refZones(r, step, steps)));
    case "swapIn": return at("move", [...refZones(e.with, step, steps), "centre"]);
    case "swap": return at("move", [...refZones(e.a, step, steps), ...refZones(e.b, step, steps)]);
    case "rotate": return at("move", picks(step));
    case "learnSeats": case "followSwaps": case "learnActive": case "countLookers": return at("learn", ["players"]);
    case "learnMoved": return at("see", ["own", "players"]);
    case "lookBelievers": case "lookDealt": case "reveal": return at("see", ["players"]);
    case "announce": case "count": case "census": case "witness": return at("see", ["centre"]);
    case "countNeighbours": case "compare": return at("see", ["players"]);
    case "learnDealt": return at("learn", ["players"]);
    case "convert": return at("copy", picks(step));
    case "overhear": return at("see", ["players"]);
    case "distort": return at("deceive", e.target === "viewer" ? ["players"] : picks(step));
    case "forge": return at("deceive", ["centre"]);
    case "adopt": return at("copy", picks(step));
    case "bite": return at("mark", refZones(e.target, step, steps));
    case "mark": return at("mark", refZones(e.target, step, steps));
  }
}

function derive(r: RoleDef): Profile {
  const steps = r.steps ?? [];
  const night: NightDeed[] = [];
  // A step that happens only in some games (the lone wolf's scent, a step behind a table rule) does not define the card.
  for (const s of steps) if (!s.onlyIfAlone && !s.ifRule) for (const e of s.effects) for (const d of deeds(e, s, steps)) if (!night.some(x => x.verb === d.verb && x.zone === d.zone)) night.push(d);
  if (!night.length) night.push({ verb: "sleep" });
  const day: DayTrait[] = [];
  if (r.vote && (r.vote.weight || r.vote.weightAgainst || r.vote.breaksTie || r.vote.turnsWolf || r.vote.protectsTarget || r.vote.takesTargetDown)) day.push("vote"); // immunity is what it IS (nature), not a vote power
  if (r.chat) day.push("seal");
  if (r.dayPower) day.push("act");
  const nature: NatureTrait[] = [];
  if (r.tags.includes("wolf")) nature.push("wolf");
  else if (isWolfAlly(r)) nature.push("ally");
  if (r.night?.includes("pack")) nature.push("pack");
  if (r.twinOf) nature.push("twin");
  if (r.vote?.immune) nature.push("immune");
  if (r.decoy || r.heir || r.tags.includes("phoenix") || r.vote?.takesTargetDown) nature.push("fate");
  return { night, day, nature };
}

const PROFILES: Record<RoleId, Profile> = Object.fromEntries(ROLES.map(r => [r.id, derive(r)]));
export const profileOf = (id: RoleId): Profile => PROFILES[id] ?? derive(ROLE[id]);

/** A filter: per facet, the values chosen. Values of one facet are alternatives (OR); facets narrow each other (AND). */
export type Selection = Partial<Record<FacetId, string[]>>;
const on = (sel: Selection, f: FacetId) => sel[f]?.length ? sel[f]! : null;

/** Whether a role matches a selection. Night and touches are matched together, on the same deed. */
export function matches(id: RoleId, sel: Selection): boolean {
  const p = profileOf(id);
  const verbs = on(sel, "night"), zones = on(sel, "touches");
  if ((verbs || zones) && !p.night.some(d => (!verbs || verbs.includes(d.verb)) && (!zones || (d.zone !== undefined && zones.includes(d.zone))))) return false;
  const day = on(sel, "day"); if (day && !p.day.some(t => day.includes(t))) return false;
  const nature = on(sel, "nature"); if (nature && !p.nature.some(t => nature.includes(t))) return false;
  return true;
}

/** Toggle one value of a facet in a selection (a new selection). */
export function toggle(sel: Selection, facet: FacetId, value: string): Selection {
  const cur = sel[facet] ?? [];
  const next = cur.includes(value) ? cur.filter(v => v !== value) : [...cur, value];
  return { ...sel, [facet]: next };
}
export const selectedCount = (sel: Selection) => Object.values(sel).reduce((n, v) => n + (v?.length ?? 0), 0);

/** How many of `ids` a value would show if chosen ON ITS OWN in its facet, the other facets as selected (the chip's count). */
export function countWith(ids: RoleId[], sel: Selection, facet: FacetId, value: string): number {
  const s = { ...sel, [facet]: [value] };
  return ids.filter(id => matches(id, s)).length;
}

/** The role's traits as short phrases, for the gallery's detail pane: "Swaps: its own card, other players' cards". */
export function describeProfile(id: RoleId): { facet: Facet; values: string[] }[] {
  const p = profileOf(id), out: { facet: Facet; values: string[] }[] = [];
  const verbs = [...new Set(p.night.map(d => d.verb))];
  out.push({
    facet: FACET.night, values: verbs.map(v => {
      const zs = p.night.filter(d => d.verb === v && d.zone).map(d => facetValue("touches", d.zone!)!.label.toLowerCase());
      return `${facetValue("night", v)!.label}${zs.length ? `: ${zs.join(", ")}` : ""}`;
    }),
  });
  if (p.day.length) out.push({ facet: FACET.day, values: p.day.map(t => facetValue("day", t)!.label) });
  if (p.nature.length) out.push({ facet: FACET.nature, values: p.nature.map(t => facetValue("nature", t)!.label) });
  return out;
}
