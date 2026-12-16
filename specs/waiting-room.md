# The Waiting Room

**Intent:** sometimes a group wants to gather before fighting. A host can opt a
room into a waiting room — a lobby printed on the same fight bill as the root
menu — where everybody lands instead of dropping straight into the arena. The
room shows everyone who has arrived, each player can say who they are (name,
hero) and mark themselves ready, the host keeps editing the room's rules while
people arrive, and the host starts the match when the room looks right.

## Opt-in and the URL

- **Off by default, opted in on the host form** with one checkbox, **Waiting
  room**, above the room's privacy settings. Ticking it appends `?waiting=true`
  to the launch request and adds `· waiting room` to the summary line.
- **`?waiting=true` is a launch key and creator-only**, like `?mode=`,
  `?private=` and `?autoBalance=`. It is honoured only when the room is created;
  a latecomer's `waiting` is ignored, so a link that carries it from the host
  still lands in the room the host made. The room answers with its actual state
  in `match.config`.
- **A waiting room is gathered by link, not by quick match.** `GameRoom.isOpen`
  requires `phase === "live"`, so `/rooms`, Quick match and the server browser
  never send a stranger into a lobby. Everybody else joins through the room link
  — the waiting room prints that link in a copyable field with a Copy button.
- The launch request pins the room's initial rules as usual; the waiting room is
  where the host adjusts them before the fight starts.

## The lobby sheet

The waiting room is a full-page riso sheet (`WaitingRoom.tsx`, under `.gm-page`
so it shares `menuStyles.ts`): sea-teal stock, grain, registration marks, the
sliced wordmark, Archivo from 62% to 125%, Midnight rules, Sunflower/Coral as the
two accents, square corners and no glow. It replaces the frozen arena until the
host starts the match.

- **Masthead** — the wordmark and **Waiting room**, a line saying how many
  fighters are in the room and that nobody fights until the host starts.
- **Invite strip** — a labelled readonly field with the room link and **Copy
  invite link**, with a status line that says whether the copy landed; on phones
  the field and button stack.
- **The card** — every fighter in the room, humans first (host at the top), bots
  after. Each row has the fighter's hero portrait printed in the ink filters
  (the same `RisoInks` filters as the menu's hero picker), their name, their hero
  (and side — `AZURE`/`EMBER` — in team modes; `bot` for bots), and stamped tags:
  `HOST`/`ADMIN`, `YOU`, and `READY` (with a drawn check, Sunflower tag) or
  `NOT READY` (dashed), or `BOT`. The card head counts players, bots and how
  many humans are ready. With only the host in the room, a hint points at the
  invite link. Rows are ruled lines, not cards; your own row is a paper tint.
- **Your fighter** — the name field (**Fighting as**, Save name; Enter submits),
  the four hero chips, and the ready action. The name is the server's:
  sanitised, capped at 16 characters, de-duplicated with a numeric suffix, and
  the field adopts the server's answer; a name that was taken comes back with a
  sentence saying so. Switching hero while waiting applies immediately rather
  than waiting for the next life. The ready action is a Sunflower slab for a
  guest until they are ready (then Midnight with Sunflower text), and a quiet
  ruled button for the host so the Start slab stays the sheet's one main event.
- **Match settings** — editable for the host/admin and read-only for everyone
  else. The host gets the same `HostRulesFields` block as the host form: mode,
  arena/map, arena width, bots, score/rounds/captures to win, match length,
  auto-balance (team modes), and the Advanced disclosure (freezetime, ultimate
  charge floor). Every edit is live for the whole room as soon as the server
  accepts it. Everybody sees the same one-line ticket summary (`rulesSummary`)
  with the room's current rules, including privacy/password markers.
- **Actions** — the host has the Sunflower **Start match** slab (with fighter
  and ready counts); everyone else sees a Midnight **Waiting for the host**
  strip with the ready count. **Leave room** is a quiet link that asks once
  ("Leave the waiting room? Your seat is freed for someone else.") before
  calling `exitToMenu`; it is the sheet's only destructive action and uses the
  Coral confirm button, not Sunflower.
- On a phone the masthead and sections stack; the roster wraps its tags onto a
  second right-aligned line; name field and Save button stack. Nothing scrolls
  sideways; the page scrolls vertically.

## Identity, ready, and what the server owns

- **Names** — any player may rename themselves while the room is waiting. The
  server sanitises, trims to the 16-character cap, checks the room's other
  names (never their own) and appends `2`..`99` on collision, then broadcasts
  the roster. The client updates its `localStorage` name, the local fighter's
  HUD name and the card from the roster echo. Renaming is ignored once the
  match is live.
- **Heroes** — `hero-select` carries the same `hero` message as the Esc menu.
  While waiting the server applies it immediately (swapping kit, resetting the
  ultimate meter and item charges for the new kit) and broadcasts the roster
  with each fighter's `hero`; once live it keeps its existing behaviour and
  queues the switch for the next new life.
- **Ready** — every human starts not ready. A `ready {ready}` message toggles
  the flag while the room is waiting and rebroadcasts the roster; bots are not
  ready and ready flags are absent from the roster once the match is live.
  Readiness is information for the host, not a lock: **the host may start the
  match whether everybody is ready or not**, and the Start slab says how many
  are ready so the choice is informed.
- **Leaving** — disconnecting removes the fighter from the roster as usual; the
  creator crown passes to the next human if the host leaves, so the room always
  has a host. If the connection drops while waiting, the lobby hides and the
  connection-lost prompt takes over.

## Host rule edits while waiting

Hosts and admins may change the room's rules until the match starts; the
`room-config` client message carries only the changed fields (`RoomConfigPatch`).
The server ignores it from non-admins or a live room, clamps every value to the
same limits the join path enforces, and applies it:

| Setting | Effect while waiting |
|---|---|
| Mode (`ffa` / `tdm` / `5cp`) | Rebuilds the world for the mode; 5CP installs its five-screen control map and ammo packs, team modes enforce the 3-screen floor, mode changes reassign sides evenly (auto-balance applies if on) and reset the match's round/capture counters. Switching to free-for-all clears auto-balance. |
| Arena map / width | Sanitises the map, refuses a map narrower than three screens in TDM (falls back to Classic), sets the room's width from the map or the clamped screen count, rebuilds the world, and re-seats everyone on fresh spawns. |
| Bots | The value is the exact number of bots now; the server sets `fillTarget = humans + bots` (capped at `MAX_PLAYERS`) and rebalances. As humans join later they keep replacing bots, as in any fill room. |
| Score/time limits, freezetime, ult charge floor | Clamped and stored; they take effect when the host starts the match. |
| Auto-balance teams | Applies immediately in team modes, rebalancing humans and bots; hidden in free-for-all. |

`private` and `password`/`passworded` are fixed when the room is created and are
carried in the config only so the summary can name them; the waiting room does
not change a door password.

Every accepted edit broadcasts a reliable full **`RoomConfigMsg`** (mode,
screens, map, scoreLimit, timeLimitMs, freezeTimeMs, startUltCharge,
autoBalance, bots, waiting, private, passworded) so every client's settings and
summary agree; the same object rides the `match` message when a player is
seated. Clients apply the geometry through the same `applyRoomGeometry` used on
seating — the shared `World` is rebuilt in place and redrawn — so a joiner who
arrived before an edit and a joiner who arrived after it simulate the room the
host finally starts.

## Starting and the phase model

`MatchPhase` grows a third value: **`"waiting" | "live" | "over"`**. A waiting
room is created in `waiting`; everything else behaves as before.

- **The server holds the simulation in `waiting`.** `GameRoom.fixedTick`
  advances the tick counter and returns before consuming inputs, moving
  fighters, ticking timers or advancing the match clock; the Play of the Game
  recorder captures no footage; snapshots still broadcast at 20Hz, which is how
  the lobby learns heroes, names, teammates, the match status and config
  changes. No inputs are simulated while waiting.
- **The client holds it too.** `OnlineSession.waiting` follows the phase/config;
  `Match.updateOnline` runs no fixed steps, sends no input and predicts no
  remote while waiting — the same accumulator-drain rule as the ultimate
  cinematic freeze — and only syncs presentation under the opaque lobby sheet.
- **The host starts it** with `start-match` (admin-only, only in `waiting`).
  `GameRoom.startMatchFromWaiting` clears ready flags, calls `restartMatch()`
  (zeroing scores, ultimate, items and the highlight reel, resetting rounds,
  control points, freezetime and spawns), and broadcasts the reliable
  `round-reset`, the roster without ready flags and the config with
  `waiting: false`. The next snapshot is `phase: "live"`; the lobby sheet
  disappears on every client and the first FIGHT banner belongs to the real
  match.
- **It starts once.** There is no return to waiting after a match; the normal
  end-of-match restart goes straight back to `live`, like every room without a
  waiting room.
- **Wire changes are protocol changes.** `MatchMessage` gains `config`;
  `RosterEntry` gains `hero` and waiting-only `ready`; the new
  `RoomConfigMsg`/`RoomConfigPatch` shapes and the client→server `name`,
  `ready`, `room-config` and `start-match` messages bump `PROTOCOL_VERSION`
  (2 → 3), so a LAN pack from the old protocol refuses the mismatch cleanly.

## Invariants

- **A waiting room is a phase, not a flag the simulation has to remember to
  check.** Every simulation path already gates on `phase === "live"` or sits
  inside `fixedTick`; holding `fixedTick` in `waiting` is one guard, not a
  second mode.
- **Only the host/admin edits the rules and starts the match, and only while
  `waiting`.** Guests' `room-config`/`start-match` messages are ignored
  server-side, not hidden only by CSS.
- **The server clamps every edit and broadcasts the full config.** The client
  updates optimistically for responsiveness and snaps to the server's answer;
  the snapshot `match.status` and the reliable `RoomConfigMsg` are the truth.
- **A rule change rebuilds geometry on both sides through one function.** The
  same `applyRoomGeometry` handles seating and live waiting-room edits; a
  fighting client must never predict against a different map than the server.
- **Ready is information, not a gate.** The host can start at any time; the UI
  reports the ready count rather than locking the room.
- **Waiting rooms stay out of discovery.** `isOpen` requires `phase ===
  "live"`, so quick match and `/rooms` never route a stranger into someone's
  lobby; the room link remains the invitation.

## Verification

- **Server unit tests:** `server/GameRoom.waiting.test.ts` covers the frozen
  phase, ready/name uniqueness/hero immediate pick, admin-only config edits with
  world/team/side rebuilds, host-only start and live transitions, and that a
  normal room ignores all waiting-room messages.
- **Online probe:** `tsx scripts/waiting-room-probe.ts` drives the real menu and
  two clients through host-form opt-in, invite-link join, the roster card, ready
  toggle and un-ready, rename and collision suffix, hero pick, host mode/map/
  width/bots/score/freezetime/ult edits reaching the guest and rebuilding the
  arena, guest permission refusal, absence from `/rooms` while waiting, the
  host-only start, both clients going live with the final config, and input
  moving the local fighter in the live match.
