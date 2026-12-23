/**
 * Video and audio: the pure part. What a player may send and receive in each phase (`mediaPolicy`, THE one place that
 * decides it), how that becomes a LiveKit grant, and how a LiveKit access token is minted.
 *
 * Nothing here imports Convex, React or a LiveKit SDK. A LiveKit access token is a plain HS256 JWT, so it is signed
 * with Web Crypto, which exists in the Convex runtime (queries, mutations and actions alike), in Node and in browsers.
 * The API secret only ever reaches `signJwt` on the server (convex/media.ts); the client never imports the minting half.
 *
 * See docs/design/video.md.
 */
import type { Phase } from "./commands";
import type { Rules } from "./settings";

/** What one participant may do in the media room right now. */
export interface MediaPolicy {
  /** May send microphone audio. */
  audio: boolean;
  /** May send camera video. */
  video: boolean;
  /** May receive the others' audio and video. */
  subscribe: boolean;
  /** One sentence for the person, shown where the controls are, when something is closed. Empty when all is open. */
  note: string;
}

export const MEDIA_OPEN: MediaPolicy = { audio: true, video: true, subscribe: true, note: "" };
export const MEDIA_CLOSED: MediaPolicy = { audio: false, video: false, subscribe: false, note: "" };

/**
 * THE phase rule for media. Change the defaults here and nowhere else: tokens (convex/media.ts `issueToken`), the
 * server-side permission sync (`reconcile`), the view the app draws from and the tiles all follow this one function.
 *
 * Defaults, and why:
 *  - lobby, ended: everything open, for everyone in the room.
 *  - night: everything closed. Players act in secret, in turn; a face lit by a plan builder, eyes moving, a click or a
 *    breath on an open microphone all tell the table who is awake. The table is silent at night for chat already.
 *  - day (discussion): everything open for seated players. This is the talk the game is about.
 *  - vote: everything closed, for everyone at once: with the crimson screen and the gong, the call going dark is how
 *    the table knows the talk is over and it is time to vote. A table that keeps its chat open during the vote
 *    (`chatDuringVote`) keeps talking on the call too.
 *  - someone watching a game they are not seated in: receives, never sends (they have no tile and no part in the talk).
 *
 * The Hush is not decided here: a closed gate (convex/presence.ts `gateOf`) overrides every policy (see `mediaAccess`).
 */
export function mediaPolicy(i: { phase: Phase; seated: boolean; rules: Pick<Rules, "chatDuringVote"> }): MediaPolicy {
  switch (i.phase) {
    case "home": return MEDIA_CLOSED;
    case "lobby": case "ended": return MEDIA_OPEN;
    case "night": return { ...MEDIA_CLOSED, note: "The table is dark and silent at night: cameras and microphones rest until dawn." };
    case "day": return i.seated ? MEDIA_OPEN : { audio: false, video: false, subscribe: true, note: "You are watching this round: you can see and hear the table, but not join the talk." };
    case "vote":
      if (!i.rules.chatDuringVote) return { ...MEDIA_CLOSED, note: "Voting: cameras and microphones are off until the votes are in." };
      return i.seated ? MEDIA_OPEN : { audio: false, video: false, subscribe: true, note: "You are watching this round: you can see and hear the table, but not join the talk." };
  }
}

/** A closed gate (the Hush's cut) beats every policy: nothing in, nothing out, and no token at all. */
export function mediaAccess(gateOpen: boolean, policy: MediaPolicy): { open: boolean; policy: MediaPolicy } {
  return gateOpen ? { open: true, policy } : { open: false, policy: MEDIA_CLOSED };
}

/** One LiveKit room per game room, named by the room's database id: stable for the room's life and never reused. */
export const mediaRoomName = (roomId: string) => `cw-${roomId}`;
/** A participant's identity IS the player's id: stable across reconnects and rounds, and the key recordings will use. */
export const mediaIdentity = (playerId: string) => playerId;

/** How long an access token can be used to connect. Once connected, a participant stays until removed. */
export const TOKEN_TTL_S = 60;
/** How long a server-to-LiveKit API token lives. */
export const SERVER_TTL_S = 30;

/** LiveKit's video grant, as it sits in the token (https://docs.livekit.io/home/get-started/authentication/). */
export interface VideoGrant {
  room: string;
  roomJoin?: boolean;
  roomAdmin?: boolean;
  roomCreate?: boolean;
  roomList?: boolean;
  canPublish?: boolean;
  canSubscribe?: boolean;
  canPublishData?: boolean;
  canPublishSources?: ("camera" | "microphone")[];
  canUpdateOwnMetadata?: boolean;
}

/** The sources a policy lets a participant publish. */
export const publishSources = (p: MediaPolicy): ("camera" | "microphone")[] => [...(p.video ? ["camera" as const] : []), ...(p.audio ? ["microphone" as const] : [])];

/**
 * A player's grant: join THIS room only, publish only what the policy allows (camera and microphone, never a screen),
 * no data messages (chat is the game's own, behind the gate), no changing their own name or metadata.
 */
export function playerGrant(room: string, policy: MediaPolicy): VideoGrant {
  const sources = publishSources(policy);
  return { room, roomJoin: true, canPublish: sources.length > 0, canPublishSources: sources.length ? sources : ["camera", "microphone"], canSubscribe: policy.subscribe, canPublishData: false, canUpdateOwnMetadata: false };
}

/** The same permission, in the shape LiveKit's RoomService.UpdateParticipant takes. */
export function participantPermission(policy: MediaPolicy) {
  const g = playerGrant("", policy);
  return { canSubscribe: !!g.canSubscribe, canPublish: !!g.canPublish, canPublishData: false, canPublishSources: g.canPublishSources!.map(s => s.toUpperCase()), canUpdateMetadata: false };
}
export type ParticipantPermission = ReturnType<typeof participantPermission>;
/**
 * Whether a participant's live permission, as LiveKit's API reports it, already equals the wanted one. The API answers
 * with the protocol's own field names (`can_publish`), leaves out whatever is false or empty, and accepts either
 * spelling in requests; both spellings are read here.
 */
export function samePermission(have: Record<string, unknown> | undefined, want: ParticipantPermission): boolean {
  if (!have) return false;
  const get = (camel: string, snake: string) => have[snake] ?? have[camel];
  const src = (xs: unknown) => (Array.isArray(xs) ? [...xs].map(String).sort().join() : "");
  return !!get("canSubscribe", "can_subscribe") === want.canSubscribe && !!get("canPublish", "can_publish") === want.canPublish && !!get("canPublishData", "can_publish_data") === want.canPublishData
    && src(get("canPublishSources", "can_publish_sources")) === src(want.canPublishSources);
}

/** What the server writes into a participant's metadata: enough to key a recording without asking the database. */
export interface ParticipantMeta { player: string; room: string; code: string }
/** What the server writes into the LiveKit room's metadata at every sync: the game's public clock. */
export interface RoomMeta { room: string; code: string; round: number; phase: Phase; at: number }

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64json = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));

/** An HS256 JWT. */
export async function signJwt(claims: Record<string, unknown>, secret: string): Promise<string> {
  const body = `${b64json({ alg: "HS256", typ: "JWT" })}.${b64json(claims)}`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return `${body}.${b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))))}`;
}

export interface MediaKeys { apiKey: string; apiSecret: string }

/** The claims of a player's access token: who (identity = player id), where (one room), what (the policy), until when. */
export function accessClaims(i: { apiKey: string; identity: string; name: string; room: string; policy: MediaPolicy; meta: ParticipantMeta; now: number; ttl?: number }) {
  const s = Math.floor(i.now / 1000);
  return { iss: i.apiKey, sub: i.identity, name: i.name, nbf: s - 10, exp: s + (i.ttl ?? TOKEN_TTL_S), metadata: JSON.stringify(i.meta), video: playerGrant(i.room, i.policy) };
}
export async function mintAccessToken(keys: MediaKeys, i: Omit<Parameters<typeof accessClaims>[0], "apiKey">): Promise<string> {
  return signJwt(accessClaims({ ...i, apiKey: keys.apiKey }), keys.apiSecret);
}
/** The server's own token for LiveKit's RoomService, scoped to one room. */
export async function mintServerToken(keys: MediaKeys, room: string, now: number): Promise<string> {
  const s = Math.floor(now / 1000);
  return signJwt({ iss: keys.apiKey, sub: "centaur-werewolf-server", nbf: s - 10, exp: s + SERVER_TTL_S, video: { room, roomAdmin: true, roomCreate: true, roomList: true } satisfies VideoGrant }, keys.apiSecret);
}

/** The three settings, read from the server's environment. Null when any is missing: the game then runs without media. */
export function mediaConfig(env: Record<string, string | undefined>): (MediaKeys & { /** For browsers: wss://… */ url: string; /** For the server API: https://… */ api: string }) | null {
  const url = env.LIVEKIT_URL?.trim(), apiKey = env.LIVEKIT_API_KEY?.trim(), apiSecret = env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;
  return { url: url.replace(/^http/, "ws").replace(/\/+$/, ""), api: url.replace(/^ws/, "http").replace(/\/+$/, ""), apiKey, apiSecret };
}

/**
 * Why our own camera could not be used, from the browser's error name. The one that matters most in practice is
 * "in-use": on Windows a camera is held by one application at a time, so with a Google Meet, Zoom or Teams call open
 * alongside, opening it fails with NotReadableError ("Could not start video source"); the 9 Dec 2026 play-test's host
 * hit it for eleven hours of joins. "stopped": a camera that was working ended by itself (unplugged, or taken).
 */
export type CameraProblem = "in-use" | "not-found" | "refused" | "stopped" | "failed";

export function cameraProblem(errorName: string | undefined): CameraProblem {
  switch (errorName) {
    // Chrome: NotReadableError ("Could not start video source"); older Chrome: TrackStartError; Firefox: AbortError.
    case "NotReadableError": case "TrackStartError": case "AbortError": return "in-use";
    case "NotFoundError": case "DevicesNotFoundError": case "OverconstrainedError": case "ConstraintNotSatisfiedError": return "not-found";
    case "NotAllowedError": case "PermissionDeniedError": case "SecurityError": return "refused";
    default: return "failed";
  }
}

/**
 * What the person is told: `short` stays beside the call's controls with a "Try camera again" button until the camera
 * works or they turn it off; `long` is said once, as a toast. `mic`: whether they are in the call with the microphone.
 */
export function cameraProblemText(p: CameraProblem, mic: boolean): { short: string; long: string } {
  const still = mic ? " You are in the call with your microphone only." : " You can still see and hear the table.";
  switch (p) {
    case "in-use": return {
      short: "Camera in use by another app or tab (Meet, Zoom, Teams, another game tab).",
      long: `Your camera is in use by another app or tab: a Google Meet, Zoom or Teams call, or this game open in another tab.${still} Close the camera there, then choose "Try camera again".`,
    };
    case "not-found": return { short: "No camera found.", long: `No camera was found.${still} Plug one in, or pick another with the settings button (the sliders), then choose "Try camera again".` };
    case "refused": return { short: "The browser was not allowed to use your camera.", long: `The browser was not allowed to use your camera.${still} Allow it for this site (the icon at the left of the address bar), then choose "Try camera again".` };
    case "stopped": return { short: "Your camera stopped.", long: `Your camera stopped (unplugged, or taken by another app).${still} Choose "Try camera again", or pick another camera.` };
    case "failed": return { short: "Your camera could not be started.", long: `Your camera could not be started.${still} Choose "Try camera again", or pick another camera with the settings button (the sliders).` };
  }
}
