/**
 * One Night Ultimate Werewolf names: for each role of that game (as listed on netgames.io), the character here that
 * does the same thing. A player who knows that game can search for a familiar name and find ours; the names are search
 * tags only, and nothing in the rules reads them. Every name maps to exactly one character (shared/onu.test.ts).
 *
 * `differs`: how our character departs from the original, where a player used to the original would be surprised.
 */
import type { RoleId } from "./roles";

export interface OnuRole { name: string; role: RoleId; differs?: string }

export const ONU_ROLES: OnuRole[] = [
  { name: "Copycat", role: "gleaner" },
  { name: "Doppelgänger", role: "echo", differs: "It acts in the copied role's own turn, not at once." },
  { name: "Werewolf", role: "werewolf", differs: "Alone, it learns one player's team instead of seeing a centre card." },
  { name: "Alpha Wolf", role: "sire", differs: "The Werewolf it gives away is one of the ordinary centre cards, not an extra one." },
  { name: "Mystic Wolf", role: "keeneye" },
  { name: "Minion", role: "whisperer", differs: "If no player holds a Werewolf, it counts as one, so it must survive the vote." },
  { name: "Apprentice Tanner", role: "heir" },
  { name: "Mason", role: "yokemate" },
  { name: "Seer", role: "stargazer" },
  { name: "Apprentice Seer", role: "centaur" },
  { name: "Paranormal Investigator", role: "turncoat" },
  { name: "Robber", role: "cutpurse", differs: "The swap is not optional." },
  { name: "Witch", role: "ostler", differs: "The swap is not optional." },
  { name: "Troublemaker", role: "wrangler", differs: "The swap is not optional." },
  { name: "Aura Seer", role: "dewreader" },
  { name: "Gremlin", role: "brumby" },
  { name: "Drunk", role: "nomad" },
  { name: "Insomniac", role: "nightmare" },
  { name: "Squire", role: "denkeeper", differs: "It sees the cards of players who still believe they are Werewolves. If no player holds a Werewolf, it counts as one." },
  { name: "Beholder", role: "groom" },
  { name: "Revealer", role: "torchbearer" },
  { name: "Dream Wolf", role: "sleeper" },
  { name: "Villager", role: "yearling" },
  { name: "Tanner", role: "phoenix" },
  { name: "Hunter", role: "mule" },
  { name: "Bodyguard", role: "warder" },
  { name: "Prince", role: "stalwart" },
  { name: "Cursed", role: "moonstruck" },
];

const BY_ROLE = new Map(ONU_ROLES.map(o => [o.role, o]));
/** The One Night Ultimate Werewolf role a character matches, if any. */
export const onuOf = (role: RoleId): OnuRole | undefined => BY_ROLE.get(role);

/** Lower case without accents, so "doppelganger" finds "Doppelgänger". */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** The words a character is searched by: its name, its card, its one-line description and its One Night name. */
export const searchText = (r: { id: RoleId; name: string; card: string; blurb: string }) => plain(`${r.name} ${r.card} ${r.blurb} ${onuOf(r.id)?.name ?? ""} ${onuOf(r.id) ? "ONU One Night Ultimate" : ""}`);
/** Whether a typed query finds a character (an empty one finds all). */
export const foundBy = (r: Parameters<typeof searchText>[0], query: string) => searchText(r).includes(plain(query.trim()));
/** Whether a typed query names a character's One Night role: such a hit is always shown, even from the extended library. */
export const foundByOnu = (role: RoleId, query: string) => { const q = plain(query.trim()), o = onuOf(role); return q.length > 1 && !!o && plain(o.name).includes(q); };
