/** How a wolf ally's knowledge of the Werewolves reads in the app: the pins on the table and the journal's sentence. */
import { expect, it } from "vitest";
import type { LogEntry } from "../../shared/engine";
import { describe as say } from "../../shared/text";
import { markersFor } from "./knowledge";
import type { View } from "./store";

const v = { players: ["Ada", "Bo", "Cy", "Di"].map(name => ({ name })) } as unknown as View;
const entry = (seats: number[]): LogEntry => ({ turn: 2, seat: 0, role: "moonsage", step: "allies", via: "auto", ev: { kind: "seats", label: "The Werewolves (as dealt)", seats } });

it("pins each Werewolf's seat as a Werewolf, in the Werewolf team's colour", () => {
  const pins = markersFor(v, [entry([1, 3])], 0);
  expect(Object.keys(pins)).toEqual(["p1", "p3"]);
  expect(pins.p1[0]).toMatchObject({ label: "Werewolf", team: "werewolf", tone: "kin" });
});
it("names them in the journal, or says there are none", () => {
  expect(say(entry([1, 3]), v, 0)).toMatch(/^The Werewolves \(as dealt\): Bo.*, Di/);
  expect(say(entry([]), v, 0)).toMatch(/No other player was dealt one/);
});
