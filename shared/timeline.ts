/**
 * A player's personal night timeline: the public sequence of the night's entries (the order in force), with that
 * player's own events placed at the entries where they happened. Other players' events never appear: an entry without
 * events of yours is just the public slot. Built on the server, for the app view and the assistant view alike.
 *
 * Instance concealment: an event is always placed at the entry it occurred with (a stack, or the one copy the host
 * gave a place of its own). Where in a still-stacked MUTATING entry a player stood is shown only under the table rule
 * `revealInstance`; a read-only stack has no order to show. Nothing here carries a number otherwise.
 */
import type { LogEntry } from "./engine";
import { isMutating, NIGHT_ACTION, type ActionId } from "./nightActions";
import { copiesOf, entryAction, entryCopy, type Entry } from "./nightOrder";
import type { RoleId } from "./roles";

export interface TimelineRow {
  /** The entry's place in the night, from 1. */
  position: number;
  entry: Entry;
  action: ActionId;
  name: string;
  /** How many cards of the deck this entry stands for (a stack or group), or 1 for a single action or an unpacked copy. */
  count: number;
  group: boolean;
  mutating: boolean;
  /** The viewer's own events at this entry, in order (as told: after distortion and noise). */
  events: LogEntry[];
  /** Under `revealInstance`, for a stacked mutating entry: where among its cards the viewer acted. */
  instance?: { n: number; of: number };
}

/**
 * `mine`: the viewer's own night log entries WITH their hidden part (it holds the place within a stack); `strip`
 * removes what the viewer may not see before the result. Entry i of the order is logged as turn i + 1.
 */
export function nightTimeline(order: readonly Entry[], deck: RoleId[], mine: LogEntry[], reveal: boolean, strip: (e: LogEntry) => LogEntry): TimelineRow[] {
  return order.map((entry, i) => {
    const action = NIGHT_ACTION[entryAction(entry)], events = mine.filter(e => e.turn === i + 1 && e.step !== "dawn" && e.step !== "day");
    const at = events.find(e => e.hidden?.instance)?.hidden?.instance;
    return {
      position: i + 1, entry, action: action.id, name: action.name, count: entryCopy(entry) === null ? copiesOf(action.id, deck) : 1,
      group: !!action.group, mutating: isMutating(action), events: events.map(strip),
      ...(reveal && at && entryCopy(entry) === null ? { instance: at } : {}),
    };
  });
}
