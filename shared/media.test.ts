import { describe, expect, it } from "vitest";
import { availability, COMMAND, HOME_CONTEXT, toolDefinitions } from "./commands";
import { accessClaims, cameraProblem, cameraProblemText, MEDIA_CLOSED, MEDIA_OPEN, mediaAccess, mediaConfig, mediaIdentity, mediaPolicy, mediaRoomName, mintAccessToken, mintServerToken, participantPermission, playerGrant, publishSources, samePermission, SERVER_TTL_S, TOKEN_TTL_S } from "./media";
import { DEFAULT_RULES } from "./settings";
import { accessOf } from "../convex/media";
import type { Game } from "../convex/game";

const rules = DEFAULT_RULES;
const unb64 = (p: string) => atob(p.replace(/-/g, "+").replace(/_/g, "/"));
const b64 = (text: string) => btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (jwt: string) => jwt.split(".").slice(0, 2).map(p => JSON.parse(unb64(p)));
/** Checks the signature independently of the code under test's own signing. */
async function verify(jwt: string, secret: string) {
  const [h, p, s] = jwt.split(".");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, Uint8Array.from(unb64(s), c => c.charCodeAt(0)), new TextEncoder().encode(`${h}.${p}`));
}

describe("the phase rule for media (mediaPolicy)", () => {
  it("opens everything in the lobby and after the game, for everyone", () => {
    for (const phase of ["lobby", "ended"] as const) for (const seated of [true, false]) expect(mediaPolicy({ phase, seated, rules })).toEqual(MEDIA_OPEN);
  });
  it("closes everything at night, for everyone, and says why", () => {
    for (const seated of [true, false]) expect(mediaPolicy({ phase: "night", seated, rules })).toMatchObject({ audio: false, video: false, subscribe: false, note: expect.stringMatching(/night/) });
  });
  it("opens the discussion to seated players", () => {
    expect(mediaPolicy({ phase: "day", seated: true, rules })).toEqual(MEDIA_OPEN);
  });
  it("closes everything in the vote, for everyone, unless the table keeps talking through it", () => {
    for (const seated of [true, false]) expect(mediaPolicy({ phase: "vote", seated, rules })).toMatchObject({ audio: false, video: false, subscribe: false, note: expect.stringMatching(/Voting/) });
    expect(mediaPolicy({ phase: "vote", seated: true, rules: { ...rules, chatDuringVote: true } })).toEqual(MEDIA_OPEN);
  });
  it("lets someone watching a game receive but never send", () => {
    for (const phase of ["day", "vote"] as const) expect(mediaPolicy({ phase, seated: false, rules: { ...rules, chatDuringVote: true } })).toMatchObject({ audio: false, video: false, subscribe: true });
  });
  it("gives nothing outside a room", () => {
    expect(mediaPolicy({ phase: "home", seated: false, rules })).toEqual(MEDIA_CLOSED);
  });
});

describe("the gate over the policy (mediaAccess, accessOf)", () => {
  it("a closed gate closes everything, whatever the phase allows", () => {
    expect(mediaAccess(false, MEDIA_OPEN)).toEqual({ open: false, policy: MEDIA_CLOSED });
    expect(mediaAccess(true, MEDIA_OPEN)).toEqual({ open: true, policy: MEDIA_OPEN });
  });
  const now = 1_000_000;
  const game = (effects: Game["seatEffects"]) => ({ seats: ["a", "b", "c"], seatEffects: effects }) as unknown as Game;
  const room = (phase: "lobby" | "night" | "day" | "vote" | "ended", g: Game | undefined, r: Record<string, boolean | number | string> = {}) => ({ phase, game: g, settings: { deck: [], centerCount: 3, duskSeconds: 1, turnSeconds: 1, daySeconds: 1, rules: r } });
  const cut = [{ seat: 1, kind: "blackout" as const, from: now - 1000, until: now + 59_000, by: 0, source: "hush" }];
  it("the Hush's cut closes media for the cut seat only, for exactly its window", () => {
    expect(accessOf(room("day", game(cut)), 1, now)).toEqual({ open: false, policy: MEDIA_CLOSED });
    expect(accessOf(room("day", game(cut)), 0, now)).toEqual({ open: true, policy: MEDIA_OPEN });
    expect(accessOf(room("day", game(cut)), 1, now + 59_000)).toEqual({ open: true, policy: MEDIA_OPEN });
    expect(accessOf(room("day", game(cut)), 1, now - 1001)).toEqual({ open: true, policy: MEDIA_OPEN });
  });
  it("follows the gate's own rule for a cut that runs into the vote", () => {
    expect(accessOf(room("vote", game(cut)), 1, now)).toMatchObject({ open: true, policy: { video: false, audio: false, subscribe: false } });
    expect(accessOf(room("vote", game(cut), { cutDuringVote: true }), 1, now)).toEqual({ open: false, policy: MEDIA_CLOSED });
  });
  it("counts everyone as a player before a deal, and an unseated member as a watcher during one", () => {
    expect(accessOf(room("lobby", undefined), -1, now).policy).toEqual(MEDIA_OPEN);
    expect(accessOf(room("day", game([])), -1, now).policy).toMatchObject({ audio: false, video: false, subscribe: true });
    expect(accessOf(room("night", game([])), 0, now).policy).toMatchObject({ audio: false, video: false, subscribe: false });
  });
});

describe("grants and permissions", () => {
  it("scopes a player's grant to one room, to camera and microphone, with no data and no self-renaming", () => {
    expect(playerGrant("cw-r1", MEDIA_OPEN)).toEqual({ room: "cw-r1", roomJoin: true, canPublish: true, canPublishSources: ["camera", "microphone"], canSubscribe: true, canPublishData: false, canUpdateOwnMetadata: false });
    const g = { ...playerGrant("cw-r1", MEDIA_OPEN) } as Record<string, unknown>;
    for (const k of ["roomAdmin", "roomCreate", "roomList", "roomRecord", "hidden"]) expect(g[k]).toBeUndefined();
  });
  it("publishes only what the policy allows", () => {
    const cameraOnly = { audio: false, video: true, subscribe: true, note: "" };
    expect(publishSources(cameraOnly)).toEqual(["camera"]);
    expect(playerGrant("r", cameraOnly)).toMatchObject({ canPublish: true, canPublishSources: ["camera"], canSubscribe: true });
    expect(playerGrant("r", mediaPolicy({ phase: "vote", seated: true, rules }))).toMatchObject({ canPublish: false, canSubscribe: false });
    expect(playerGrant("r", mediaPolicy({ phase: "night", seated: true, rules }))).toMatchObject({ canPublish: false, canSubscribe: false });
    expect(playerGrant("r", mediaPolicy({ phase: "day", seated: false, rules }))).toMatchObject({ canPublish: false, canSubscribe: true });
  });
  it("gives the same permission to LiveKit's RoomService, and recognises it in either spelling", () => {
    const cameraOnly = participantPermission({ audio: false, video: true, subscribe: true, note: "" });
    expect(cameraOnly).toEqual({ canSubscribe: true, canPublish: true, canPublishData: false, canPublishSources: ["CAMERA"], canUpdateMetadata: false });
    expect(samePermission({ can_subscribe: true, can_publish: true, can_publish_sources: ["CAMERA"] }, cameraOnly)).toBe(true);
    expect(samePermission({ canSubscribe: true, canPublish: true, canPublishSources: ["CAMERA"] }, cameraOnly)).toBe(true);
    expect(samePermission({ can_subscribe: true, can_publish: true, can_publish_sources: ["MICROPHONE", "CAMERA"] }, cameraOnly)).toBe(false);
    expect(samePermission({ can_subscribe: true, can_publish: true, can_publish_sources: ["MICROPHONE", "CAMERA"] }, participantPermission(MEDIA_OPEN))).toBe(true);
    // LiveKit leaves out what is false: a participant with nothing allowed reports only the sources it once had.
    const night = participantPermission(MEDIA_CLOSED);
    expect(samePermission({ can_publish_sources: ["CAMERA", "MICROPHONE"] }, night)).toBe(true);
    expect(samePermission({ can_subscribe: true, can_publish_sources: ["CAMERA", "MICROPHONE"] }, night)).toBe(false);
    expect(samePermission(undefined, night)).toBe(false);
  });
});

describe("access tokens", () => {
  const keys = { apiKey: "APItestkey", apiSecret: "a-secret-that-is-long-enough-for-hs256" };
  const now = Date.UTC(2026, 10, 30, 12, 0, 0);
  const input = { identity: mediaIdentity("player123"), name: "Ann", room: mediaRoomName("room456"), policy: MEDIA_OPEN, meta: { player: "player123", room: "room456", code: "ABCD" }, now };
  it("binds the token to the player, the room and a short life", async () => {
    const jwt = await mintAccessToken(keys, input);
    const [header, claims] = decode(jwt);
    expect(header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(claims).toMatchObject({ iss: "APItestkey", sub: "player123", name: "Ann", video: { room: "cw-room456", roomJoin: true } });
    expect(claims.exp - Math.floor(now / 1000)).toBe(TOKEN_TTL_S);
    expect(TOKEN_TTL_S).toBeLessThanOrEqual(120);
    expect(JSON.parse(claims.metadata)).toEqual({ player: "player123", room: "room456", code: "ABCD" });
    expect(claims).toEqual(accessClaims({ ...input, apiKey: keys.apiKey }));
  });
  it("signs with the secret and never carries it", async () => {
    const jwt = await mintAccessToken(keys, input);
    expect(await verify(jwt, keys.apiSecret)).toBe(true);
    expect(await verify(jwt, "another secret")).toBe(false);
    const [h, p, s] = jwt.split(".");
    expect(await verify(`${h}.${b64(JSON.stringify({ ...decode(jwt)[1], sub: "someone-else" }))}.${s}`, keys.apiSecret)).toBe(false);
    expect(unb64(p)).not.toContain(keys.apiSecret);
  });
  it("carries the phase's policy in its grants", async () => {
    const night = decode(await mintAccessToken(keys, { ...input, policy: mediaPolicy({ phase: "night", seated: true, rules }) }))[1];
    expect(night.video).toMatchObject({ canPublish: false, canSubscribe: false });
  });
  it("names rooms by the room's id and participants by the player's id", () => {
    expect(mediaRoomName("abc")).toBe("cw-abc");
    expect(mediaIdentity("p1")).toBe("p1");
  });
  it("gives the server a room-scoped admin token that players never get", async () => {
    const [, claims] = decode(await mintServerToken(keys, "cw-room456", now));
    expect(claims.video).toEqual({ room: "cw-room456", roomAdmin: true, roomCreate: true, roomList: true });
    expect(claims.exp - Math.floor(now / 1000)).toBe(SERVER_TTL_S);
  });
});

describe("configuration", () => {
  it("is off unless all three variables are set", () => {
    expect(mediaConfig({})).toBeNull();
    expect(mediaConfig({ LIVEKIT_URL: "wss://x.livekit.cloud", LIVEKIT_API_KEY: "k" })).toBeNull();
    expect(mediaConfig({ LIVEKIT_URL: " ", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s" })).toBeNull();
  });
  it("derives the browser's and the server's URL from one setting", () => {
    expect(mediaConfig({ LIVEKIT_URL: "wss://x.livekit.cloud/", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s" })).toEqual({ url: "wss://x.livekit.cloud", api: "https://x.livekit.cloud", apiKey: "k", apiSecret: "s" });
    expect(mediaConfig({ LIVEKIT_URL: "https://x.livekit.cloud", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s" })).toMatchObject({ url: "wss://x.livekit.cloud", api: "https://x.livekit.cloud" });
    expect(mediaConfig({ LIVEKIT_URL: "ws://localhost:7880", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s" })).toMatchObject({ url: "ws://localhost:7880", api: "http://localhost:7880" });
  });
});

describe("the video commands in the registry", () => {
  const lobby = { ...HOME_CONTEXT, phase: "lobby" as const, member: true, players: 3 };
  it("are not offered at all where video is not set up", () => {
    for (const id of ["media.join", "ui.toggleMic", "ui.toggleCamera", "ui.retryCamera", "ui.leaveMedia"]) {
      expect(availability(COMMAND[id], { ...lobby, media: false }), id).toMatchObject({ ok: false, hidden: true });
      expect(availability(COMMAND[id], { ...lobby, media: true }), id).toEqual({ ok: true });
    }
  });
  it("can be joined in every phase of a room, by members only", () => {
    for (const phase of ["lobby", "night", "day", "vote", "ended"] as const) expect(availability(COMMAND["media.join"], { ...lobby, phase, media: true })).toEqual({ ok: true });
    expect(availability(COMMAND["media.join"], { ...lobby, member: false, media: true })).toMatchObject({ ok: false });
    expect(availability(COMMAND["media.join"], { ...HOME_CONTEXT, media: true })).toMatchObject({ ok: false });
  });
  it("makes joining perceivable, so every seat effect that silences a player refuses it", () => {
    expect(COMMAND["media.join"].perceivable).toBe(true);
  });
  it("never reaches an assistant: no media tool is listed", () => {
    expect(toolDefinitions().some(t => t.name.startsWith("media_"))).toBe(false);
  });
});

describe("our own camera failing (cameraProblem)", () => {
  it("a camera held by another app or tab is 'in use', in every browser's words", () => {
    for (const n of ["NotReadableError", "TrackStartError", "AbortError"]) expect(cameraProblem(n)).toBe("in-use");
  });
  it("tells a missing camera, a refusal and anything else apart", () => {
    expect(cameraProblem("NotFoundError")).toBe("not-found");
    expect(cameraProblem("OverconstrainedError")).toBe("not-found");
    expect(cameraProblem("NotAllowedError")).toBe("refused");
    expect(cameraProblem("SecurityError")).toBe("refused");
    expect(cameraProblem("TypeError")).toBe("failed");
    expect(cameraProblem(undefined)).toBe("failed");
  });
  it("says what holds the camera, that they are still in the call, and how to try again", () => {
    const t = cameraProblemText("in-use", true);
    expect(t.short).toMatch(/in use by another app or tab/);
    expect(t.short).toMatch(/Meet/);
    expect(t.long).toMatch(/microphone only/);
    expect(t.long).toMatch(/Try camera again/);
    expect(cameraProblemText("in-use", false).long).toMatch(/still see and hear/);
    for (const p of ["not-found", "refused", "stopped", "failed"] as const) expect(cameraProblemText(p, true).long).toMatch(/Try camera again|try camera again/i);
  });
});
