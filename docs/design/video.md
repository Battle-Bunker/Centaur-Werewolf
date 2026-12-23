# Video and audio

Each player's seat tile shows their live camera, with audio, through [LiveKit](https://livekit.io) (a LiveKit Cloud
project). This page covers what is built, the rules it keeps, and the plan for recording every stream (planned, not
built). The binding requirements are in [owner-directions.md](owner-directions.md) §6 and in
[architecture.md](../architecture.md), "Presence and the gate".

Without the three `LIVEKIT_*` variables on the backend, none of this is offered and the game is exactly as before.

## What is built

```
 browser                               Convex                                 LiveKit Cloud
 ───────                               ──────                                 ─────────────
 "Join with video"  ── media.join ──►  dispatch: auth, gate, availability
 (camera prompt)                       issueToken: accessOf → JWT (60 s)
                    ◄── url + token ─
 livekit-client     ───────────────────── connect, publish, subscribe ─────►  room cw-<room id>
                                                                              participant = player id
 phase change, cut,                    syncMedia → reconcile (action)  ────►  RoomService: ListParticipants,
 someone leaves     (any mutation)     desired = accessOf for each member     RemoveParticipant, UpdateParticipant,
                                                                              UpdateRoomMetadata
 room view          ◄── media.policy   (the same accessOf)
```

| Piece | Where | What it does |
|---|---|---|
| Phase rule | `shared/media.ts` `mediaPolicy` | The one function that says who may send audio, send video and receive, per phase. |
| The decision | `convex/media.ts` `accessOf` | The presence gate (`gateOf`, the Hush) over the phase rule. Tokens, the sync and the view all ask it. |
| Token | `convex/media.ts` `issueToken`, command `media.join` | A LiveKit access token for the caller only: one room, identity = their player id, grants = `accessOf` now, 60 s to connect with. Minted with Web Crypto inside the mutation; no LiveKit SDK on the server. |
| Enforcement | `convex/media.ts` `reconcile` | Makes the LiveKit room match `accessOf`: removes a closed seat or a non-member, sets everyone else's publish and subscribe permission. Runs after every phase change, cut and departure, 5 s and 65 s after each token, and every second while a cut lasts. |
| Client | `src/app/mediaSession.ts`, `src/app/media.tsx` | The connection, the person's own camera and microphone, and what each tile shows. |
| Tiles and controls | `src/components/SeatVideo.tsx`, `MediaBar.tsx` | The picture inside the 4:3 seat tile over the avatar, and the muted-mic badge; join, microphone, camera, devices (microphone, camera, speaker), leave. |

**One room per game room.** The LiveKit room is `cw-<Convex room id>`: stable for the room's life, never reused (a
four-letter code can be). It is created by the first join and closes itself when empty.

**Identity.** A participant's identity is the player's Convex id, and their metadata is `{ player, room, code }`. An
identity can be in a room once, so a second tab replaces the first.

**Commands.** `media.join` is a registry command, so it passes the same authentication, availability check and gate
as everything else, and appears in the palette. It is declared `perceivable`, so any seat effect that silences a player
refuses it. It is left off the MCP surface, and refused for an assistant's connection: AI players have no media and
their tiles stay avatars, as bots' do. `ui.toggleMic` (M), `ui.toggleCamera` (V), `ui.retryCamera` and `ui.leaveMedia` are
client commands in the same registry. All five are hidden when the server has no LiveKit.

**Muted microphone and speaker.** A seat whose owner has muted their own microphone (a published, muted microphone
track, said out loud as turning the camera off is) shows a small mic-off badge in the tile's lower right corner, on
every page including their own. It shows only while microphones are open (not at night or during the vote), not on an
offline seat, and not for a seat whose microphone is merely unpublished (closed by the phase, cut off, or absent),
since the owner did not do that. The device menu offers a Speaker choice where the browser can route audio
(`HTMLMediaElement.setSinkId`; not Safari or iOS, which play through the system's choice). It is kept in
`localStorage` (`cw.out`), applied to every remote voice as it arrives, and a device that has gone falls back to the
default silently (logged as `set-output-failed`).

**Joining is explicit.** Nothing is captured until the person presses "Join with video"; the browser's permission
prompt appears then, and their own picture shows the moment it is allowed (before the call has connected). With no
camera, or with it busy, they join with what they have (microphone only, or receive only). A refused or dismissed
prompt is not asked again device by device: they are told how to allow it and join again. A page reloaded while in the
call (every open tab reloads after a deploy) comes back into it without a click, when the browser already allows the
camera or microphone; leaving the call, or the room, forgets it.

**What can go wrong on a real device, and what the person sees.**

| Cause | Seen |
|---|---|
| LiveKit swaps the camera under the app (the system's default camera changes, a device is chosen, a phone returns from the background, dawn restarts the camera) | Nothing: their own picture follows the new track (`TrackEvent.Restarted`). Before 9 Dec 2026 it kept the stopped one and went black or froze while others still saw them. |
| Camera in use by another app or tab when joining (`NotReadableError: Could not start video source`; on Windows a camera serves one application at a time, so a Google Meet, Zoom or Teams call open alongside holds it) | They join with the microphone only. Them: "Your camera is in use by another app or tab…" once, and under the call's controls a notice ("Camera in use by another app or tab (Meet, Zoom, Teams, another game tab). You are on microphone only.") with **Try camera again**. Others: the avatar. |
| Camera unplugged or taken by another app mid-call | Others: the avatar. Them: "Your camera stopped…", camera off, and the same notice with **Try camera again**; turning it on also opens it anew. |
| "Try camera again" | Opens the camera anew without leaving the call: no rejoin, no new token, the microphone untouched (`MediaSession.retryCamera`). A kept camera track is restarted in place (it stays published); otherwise a new one is made and published. Still held: the notice says so again. The reason comes from the browser's error name (`shared/media.ts` `cameraProblem`: in use, not found, refused, stopped, failed). |
| Camera sends a black picture (privacy shutter, a virtual camera with nothing behind it) | Them, after about 6 s: "Your camera is sending a black picture…", pointing at the settings button (the sliders). Others see black, truthfully. |
| Subscribed, but no picture arrives (a network that carries the signalling and not the media) | The tile stays clear over the avatar until its first frame (`is-waiting`), instead of a dark box. |
| The call takes over 20 s to connect | "…the network here may be blocking video calls…: a phone's hotspot usually works." |

On 9 Dec 2026 the host's camera (a Logitech BRIO, Chrome on Windows) failed with `NotReadableError` on every join from
09:41 to 20:36 UTC, 13 sessions in the media reports (`npm run video:reports -- --since … --events`), after working at
09:33: something else had opened it. The app joined them with the microphone and said nothing about why; the notice and
"Try camera again" above came from that.

**Secrets.** `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` exist only in the backend's environment. The browser receives
the `wss://` URL and a token. Errors from LiveKit are logged without the request.

## Phase rules

`mediaPolicy` (one function, with unit tests) decides. The server enforces it twice: in the grants of each token, and
by `UpdateParticipant` on everyone connected when the phase changes. The client only follows.

| Phase | Send audio | Send video | Receive | Why |
|---|---|---|---|---|
| Lobby, after the game | yes | yes | yes | Social; members who joined mid-game included. |
| Night | no | no | no | Players act in secret, in turn. A lit face, moving eyes, a click or a breath says who is awake. Chat is closed at night too. |
| Discussion | yes | yes | yes | The talk the game is about. |
| Vote | no | no | no | The call going dark, with the crimson screen and the gong, says it is time to vote. A table with `chatDuringVote` on keeps everything open. |
| Watching a game (not seated) | no | no | yes (not at night) | No tile, no part in the talk. |

A closed gate (the Hush) overrides every row: nothing in, nothing out, no token.

Tiles at night and in the vote are avatars for everyone at once, and the controls say why. Cameras physically stop (the browser's
camera light goes off) and restart at dawn, or when the votes are in.

## The Hush

**Requirement.** A cut player neither sends nor receives audio or video, enforced by the server; to everyone, the cut
player included, it must look like that player's connection dropping, with the same states at the same times.

**Server side.** `day.cutLine` runs `reconcile` at once, which removes the cut seat's participant from the LiveKit room,
as its first call (measured from this sandbox: gone 0.25 to 0.5 s after the command; one run in a dozen took 2.7 s
when LiveKit's API answered slowly, before removal was made the first call). Nothing is forwarded to or from them
after that. `media.join` is refused for the seat in the words of an unreachable server, by the dispatcher and again in
`issueToken`. LiveKit cannot un-sign a token already issued, so while any seat is closed `reconcile` repeats every
second and removes the seat again if it is back (measured: a client reconnecting with a token minted before the cut
either failed to connect or was in the room 1.3 s). The cut ends with the gate, by `gateOf` alone: the next request
for a token succeeds.

Two rules keep the server from giving a cut away on the way out. A removal is never made on a decision more than
0.3 s old (LiveKit's calls can take seconds, and the seat may have reopened), and a seat whose gate opens within 2 s
is no longer swept: a removal still in flight when the cut ends would put the returning player out a second time,
which a real drop never does.

**How the two cases are made to look the same.** The principle: nothing on screen reacts to a LiveKit event that a
real drop and a cut would deliver differently. What is shown comes from two things that are identical in both cases:
the picture stops, and presence (the heartbeat) changes.

| What is seen | A real drop | A cut | Made the same by |
|---|---|---|---|
| Others: the player's picture | Frames stop arriving; the tile shows the last one. | LiveKit announces the participant has left, and the browser may blank the stream. | The announcement is not shown. A picture that stops without its owner having turned the camera off is "held": the last frame stays (`SeatVideo`). The held picture is a copy made of every frame while the stream was healthy, so it does not depend on what the browser does to a stream that is taken away. |
| Others: "Offline" | When the last heartbeat is 16 s old. | The same: a cut seat's heartbeats are refused, so its `lastSeenAt` stops. | One source, `liveness`. The held picture dims under the existing Offline overlay. |
| Others: the return | First heartbeat, then the picture a second or two later. | The same. | The client rejoins only once its heartbeat is answered, in both cases. |
| The player: the others' pictures | Frames stop arriving. | The connection is closed by the server. | Every picture is held on its last frame; nothing is blanked or labelled. When the heartbeat gives up on a real drop, pictures are held first and the dead connection let go after, so nothing moves then either. |
| The player: their own picture | Keeps running. | Keeps running. | Their camera belongs to the page, not to the connection. |
| The player: messages | "Reconnecting to the table…" from the heartbeat. | The same. | The call has no status line of its own. Rejoining is silent: it retries every few seconds, shows nothing, and goes the moment a heartbeat is answered again. Only a join the person asked for reports failure, at the same 10 s deadline as silence. |
| The player: the controls | Unchanged. | Unchanged. | The bar shows the person's own choices, not the connection. |
| Console | Quiet. | Quiet. | The LiveKit client's log is silenced, as the Convex client's is. |

What is said out loud is never held: turning the camera off, or leaving the call, sends a mute first, so others see
the avatar at once. A held picture whose seat stays online for 20 s without the picture returning goes back to the
avatar (longer than the 16 s presence timeout, so a seat on its way to "Offline" never gets there first).

**Measured** (`e2e/video.cjs`, three browsers, a 20 s window of each kind, one after the other on the same seat):

| | Real drop | Hush cut |
|---|---|---|
| Others see the picture freeze | within 1 s | within 1 s |
| Others see "Offline" over the frozen picture | 8 to 13 s in | 11 to 14 s in |
| Player's page says "Reconnecting" | 10 to 15 s in | 11 to 13 s in |
| Everyone live again | 2 to 6 s after the window | 2 to 4 s after the window |

These are the values seen over half a dozen runs, not bounds. By construction "Offline" comes 6 to 16 s in and
"Reconnecting" 10 to 15 s in, in both cases alike: both depend only on where in its 5 s cycle the heartbeat was. The
sequence of visible states is the same in both; the test asserts it.

**Where they can still differ.**

1. **Developer tools.** On the cut player's machine the LiveKit client learns it was removed (a disconnect reason),
   where a drop shows failing sockets. On others' machines the "participant left" event arrives at once instead of
   after LiveKit's own timeout (some tens of seconds). The page shows neither, but a player inspecting the client's
   internals can tell. The same limit already exists for the game's own socket.
2. **A fraction of a second.** Chat stops at the instant of the cut; media stops when LiveKit has processed the
   removal, about 0.3 s later. A real drop stops both together.
3. **The return.** After a real drop the LiveKit client may resume by itself slightly before or after the heartbeat
   path would; the ranges overlap but are not identical distributions.
4. **Short real drops.** A drop of a few seconds is repaired by LiveKit's own reconnect and never shows "Offline". A
   cut is at least 15 s. So "a short blip" is evidence of a real drop, as it already is for chat and presence.
5. **A tampered client** holding a token (its own, or the refresh token LiveKit hands every connected client) can
   re-enter for up to a second at a time until the sweep removes it, and for the last 2 s of a cut, and others' pages
   would show its picture move.
   An unmodified client never does this. Closing it fully needs LiveKit's webhook (`participant_joined` → check
   `accessOf` → remove), which needs a webhook URL configured in the LiveKit project; `reconcile` is where it would call.
6. **Audio-only cues.** A speaking ring left on a held tile clears on slightly different schedules (LiveKit's speaker
   update against a removal); both are under a second.

## Configuration

Backend environment variables (Convex): `LIVEKIT_URL` (`wss://<project>.livekit.cloud`), `LIVEKIT_API_KEY`,
`LIVEKIT_API_SECRET`. Nothing in the frontend build, nothing in GitHub. See [deploy.md](../deploy.md).

Rooms that never use video make no LiveKit calls (`rooms.mediaAt`).

## Checking it

Everything below runs in a cloud session (a Claude session has the LIVEKIT_* variables); nothing needs a person, a
camera or anyone's computer. Local stack: `CONVEX_AGENT_MODE=anonymous npx convex dev`, then on that backend
`npx convex env set` the three LIVEKIT_* variables and `AUTH_DEV_BYPASS 1`, and `npx vite`. In a sandbox with no UDP,
add `E2E_TURN_BRIDGE=1` to every command (`e2e/turn-bridge.cjs` explains); ordinary networks need nothing.

- `npm test`: `shared/media.test.ts` covers the phase rule, the gate over it (with real seat effects), grants, the
  token's claims and signature, the RoomService permission shape, configuration, the registry entries and what a
  camera error is called and told (`cameraProblem`, `cameraProblemText`).
- `npm run e2e:video`: three Chromium contexts with Chrome's fake devices against the local backend and the real
  LiveKit project. It asks LiveKit's own API what the server holds at each step, simulates a real network loss for one
  seat, then cuts the same seat with the Hush, and compares what was on screen (27 checks).
- `npm run e2e:video-scenarios [words…]`: the conditions real players bring, one fresh table each (12 scenarios):
  a slow, refused or dismissed permission prompt; a camera busy in another app at joining and taken mid-call (told
  why, "Try camera again" while still held and once released, in the same connection); a black, swapped or unplugged camera; a phone sent to the
  background; a reload mid-call; a network that carries signalling but not pictures; two rounds of night and day at
  four seats. Every seat has its own simulated camera, microphone and prompt (`e2e/media-sim.cjs`): each camera paints
  its seat's colour, name and a clock, so a check says WHOSE picture a tile shows, not just that frames move. The
  simulation replaces `getUserMedia`, `enumerateDevices` and `permissions.query` with a model of a real browser
  (no ids or labels before permission, a `devicechange` after it, remembered answers) and takes faults at any time
  (`__sim.unplug()`, `plug()`, `setBlack()`, `setFrozen()`, `setBusy()`, `background(ms)`, `revoke()`). Words select
  scenarios by name (`… prompt black`). On failure each seat's diagnostics, simulation log and a screenshot are kept.
- **By hand, with camera bots** (`npm run video:bots -- ABCD`): create a **play-test** table, add bots, and run it
  (against the shared dev deployment: `CONVEX_DEPLOY_KEY='dev:…'` before it, which needs this branch deployed there).
  Each bot seat gets a headless browser with a simulated camera sitting in its place in the call, so the table can be
  tried from a real phone or laptop with a full set of pictures. Their cameras close at night and return at dawn like
  anyone's (the server treats them as their seats; only at play-test tables). `--audio`, `--black Ash`,
  `--flaky Ash` (that bot loses its network for 20 s every 2 minutes, needs `E2E_TURN_BRIDGE=1`), `--minutes 30`.
  Ask a Claude cloud session to "start camera bots in room ABCD" and it runs this.
- **After a play-test**: every browser in the call sends what it saw (`media.report`, table `mediaReports`, from
  `src/app/mediaDiag.ts`: browser and OS, the network path each connection took (direct or relayed, UDP, TCP or TLS),
  frames sent and received per seat, whether its own camera was black, and a timed event log of permission, capture,
  connection, devices and drops). `npm run video:reports -- --since 2026-12-01T07:00 --limit 200 --events`, with the
  deployment's key, prints it per seat. In a page, `window.__cwMedia.diag.snapshot()` shows the same live.

What the harness cannot reach from here: real cameras and their drivers, Safari and Firefox (only Chromium is
installed in the cloud sandbox), iOS's own media rules, and real venue networks. The reports cover those after the
fact; a device lab (BrowserStack, LambdaTest) could run the scenarios on real Safari and phones if wanted.

Screenshots from that run (fake camera: Chrome's green test pattern):

| | |
|---|---|
| ![Three live tiles in the lobby](../screenshots/video-lobby.webp) The lobby, three people in the call | ![Eight seats, five of them bots](../screenshots/video-eight-seats.webp) Eight seats: bots keep their avatars |
| ![A cut player as the others see them](../screenshots/video-cut-observer.webp) 17 s into a Hush cut, as another player sees it | ![A dropped player as the others see them](../screenshots/video-drop-observer.webp) 17 s into a real network loss, the same view |
| ![The cut player's own page](../screenshots/video-cut-player.webp) The cut player's own page: others frozen, own picture running | ![The vote](../screenshots/video-vote.webp) The vote: cameras and microphones closed |
| ![Night](../screenshots/video-night.webp) Night: every tile an avatar | ![Phone](../screenshots/video-phone.webp) A phone: the controls take a row of their own |

## Recording plan (not built)

**Goal.** Every stream of every game recorded, so a play-test can be watched back beside the game log.

### What to record

One file per player per round, audio and video together: LiveKit **participant egress**, one per connected
participant. Not room composite: a composite bakes in one layout, loses per-player audio, costs a headless browser per
room, and cannot be re-cut. Not bare track egress as the default: it avoids transcoding and is cheapest, but gives two
files per player to be synchronised and muxed later, and a new pair every time a track is republished (after every
night). Track egress stays the fallback if transcoding cost matters more than convenience.

| Option | Files | Transcoding | Use |
|---|---|---|---|
| Participant egress | 1 per player per round (MP4, or HLS segments) | yes | **Default.** Follows the participant across mute, night and republish. |
| Track egress | 1 per track per publish | no | Cheapest; needs post-processing. |
| Room composite | 1 per room | yes, plus a rendered page | Only for a shareable "watch the game" video; could be made later from the per-player files. |

Night: media is closed, so a participant egress records silence and black, or pauses, depending on LiveKit's handling
of an empty participant. Decide by trial; either way the timeline below keeps alignment.

### Where files go

Egress writes straight from LiveKit to object storage; nothing passes through Convex.

| Storage | Needs |
|---|---|
| S3-compatible (AWS S3, Cloudflare R2, Backblaze B2) | bucket, region or endpoint, access key and secret with write-only rights to one prefix |
| Google Cloud Storage | bucket, a service account JSON with object-create rights |
| Azure Blob | account name, key, container |

New backend variables, for example `RECORDING_S3_BUCKET`, `RECORDING_S3_REGION` (or `_ENDPOINT`), `RECORDING_S3_KEY`,
`RECORDING_S3_SECRET`. They are sent to LiveKit inside each egress request (or stored once in the LiveKit project), never
to a browser. R2 is the suggested default: S3 API, no egress fees when watching back.

### Keys and alignment

File path: `recordings/<room id>/<round>/<player id>.mp4`, so a file is found from the game alone.

A new table, written by the server:

```ts
recordings: { room, round, player, seat, egressId, path, status, startedAt, endedAt, bytes }   // one per file
timeline:   { room, round, at, kind, phase?, turn?, seat? }                                   // one per event
```

`timeline` rows: `phase` (each change, with the server time), `turn` (each night turn's start), `join` / `leave`
(media), `cut` (start and end; revealed with the game, like the log). All times are the Convex server's clock.
`recordings.startedAt` is the time LiveKit reports for the first frame (`egress_started` / the file's start time in the
`egress_ended` webhook). Position in a file = event time − `startedAt`. The game log's entries carry turn numbers, and
the night's timetable (`game.turns`) already has absolute times, so log entries map onto the same clock.

Today only the night's timetable and the planned ends of the day and vote are stored; the actual moment a discussion
or vote ended early is not. `timeline` adds that. It is the one schema addition recording needs beyond `recordings`.

### Start and stop

- **Start:** when a round is dealt (`game.start`), one participant egress per connected participant; and when a
  participant joins mid-round. The lobby is not recorded.
- **Stop:** when the phase becomes `ended` plus a short tail (say 60 s, for the reactions), or `lobby` (abandoned), or
  the participant leaves.
- **Where in the code:** `reconcile` in `convex/media.ts`, at the comment `RECORDING HOOK`. It already runs on every
  phase change with the list of LiveKit participants and the game's round and phase in hand, and it is an action, so
  it can call LiveKit's Egress service the way it calls RoomService. Starting is `StartParticipantEgress { room_name,
  identity, file_outputs }`; stopping is `StopEgress { egress_id }`. Results arrive by LiveKit webhook
  (`egress_started`, `egress_updated`, `egress_ended`) at a new HTTP route in `convex/http.ts`, verified with the API
  secret, which fills `recordings`.
- **The Hush:** a cut participant is removed, so their egress ends and a new one starts on return: two files for that
  round, both keyed and timed. The gap is itself the record of the cut.

### Consent and the indicator

- A room setting `recording` (off by default), set by the host in the lobby, shown to everyone like the play-test badge.
- Joining the call at a recording table asks once: "This table is recorded: your camera and microphone will be saved
  for the people running the play-test." Declining joins without sending (receive only), which the policy already
  supports.
- While any egress is active a red "REC" mark sits beside the phase in the header and on each recorded tile. LiveKit
  sets the room's `active_recording` flag and the client fires `RoomEvent.RecordingStatusChanged`; the mark follows that,
  so it cannot be on when nothing is recorded or off when something is.
- The LiveKit token gets `roomRecord` for nobody: only the server starts egress.
- Who may watch: the host and the owner, through signed, expiring storage URLs minted by a host-only command.

### Retention

A lifecycle rule on the bucket prefix (suggested: 30 days, 180 for rounds marked "keep"), plus a host command that
deletes a round's files and rows. `recordings.status` records deletion so the log page can say "expired".

### Cost drivers

- **Egress minutes:** players × round length. Participant egress is transcoded and billed per minute; track egress is
  cheaper. An eight-player, fifteen-minute round is 120 participant-minutes.
- **Connection minutes and bandwidth** on LiveKit, already incurred by the call itself; tiles are small, so the camera
  is captured at 480×360 with simulcast.
- **Storage:** roughly 3 to 6 MB per player-minute at that size; watching back costs download bandwidth unless the
  store has free egress.
- Prices change: check LiveKit's current pricing before switching it on. A room setting keeps it off by default.

### What today's code already has for it

- Stable participant identity = player id, across reconnects and rounds; room name = room id.
- Participant metadata `{ player, room, code }` and room metadata `{ room, code, round, phase, at }`, rewritten on
  every phase change, so LiveKit's own records and webhooks carry the game's keys.
- One server-side sync point, `reconcile`, that sees every phase change, cut and departure, with a marked hook.
- A server-to-LiveKit client (`roomService`, a signed Twirp call) that the Egress service can reuse unchanged.
- `rooms.mediaAt`, so rooms without video cost nothing.
- A phase policy that already expresses "receive only" for someone who declines.
- Tokens that grant no recording rights.

### Order of work

1. `timeline` table and its writes (useful without recording).
2. Storage bucket and variables; `recording` room setting, consent prompt, REC mark.
3. Egress start and stop in `reconcile`; webhook route; `recordings` table.
4. Watch-back on the results page: per-seat players synchronised to the log by `timeline`.
5. Retention rule and delete command.
