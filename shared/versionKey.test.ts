import { describe, expect, it } from "vitest";
import { versionKey } from "./commands";

const night = "r1.phnight.tplan.c1-0.v0-0.j1.s1p607m7.d0.w-";
const day = "r1.phday.tdone.c1-0.v0-0.j2.s1p607m7.d0.w-";
describe("versionKey (room_wait modes)", () => {
  it("sees a phase change with until phase", () => expect(versionKey(night, "phase")).not.toBe(versionKey(day, "phase")));
  it("sees a night turn change with until turn", () => expect(versionKey(night, "turn")).not.toBe(versionKey(night.replace("tplan", "tdone"), "turn")));
  it("ignores chat with until phase", () => expect(versionKey(day, "phase")).toBe(versionKey(day.replace("c1-0", "c1-5"), "phase")));
  it("sees chat with until chat", () => expect(versionKey(day, "chat")).not.toBe(versionKey(day.replace("c1-0", "c1-5"), "chat")));
  it("keeps the part names", () => expect(versionKey(night, "phase")).toBe("r1.phnight"));
});
