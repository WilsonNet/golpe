# golpe

An online-first 2D hero shooter: GunZ: The Duel's K-Style, rebuilt in two
dimensions on a deterministic simulation shared by client and server. Every
fighter is a **hero** — a composition of a melee weapon, a ranged weapon, a
unique ultimate and an item (see `specs/heroes.md`). Lia is the sword-and-rifle
reference kit; Anands is the dagger storm (see `specs/anands.md`); Ibiriki is
the bloodthirsty viking, the first hero with a passive (see `specs/ibiriki.md`).

**This file is an index.** It holds only what every session needs; everything
else lives one link away and is loaded when it is actually relevant.

## ████████████████████████████████████████████████████
## ██  THE FEEDBACK LOOP IS THE MOST IMPORTANT PART  ██
## ██  ALL FIXES MUST BE VERIFIED THROUGH MEASUREMENT ██
## ████████████████████████████████████████████████████

**Never guess at a fix. Measure, change, measure again** — and the second
measurement must move the metric you targeted.

**If there is no instrumentation to measure it, build the instrumentation.**
That is the first step of the loop, not a preliminary to it. Jitter alone could
not see moon-gravity jumps, players walking through walls, an AI wedged in a
corner, stuttering projectiles, or a sword system whose blocks and parries never
once happened. Every metric exists because a bug was invisible without it.

**Test online, in AI vs AI.** `tsx scripts/diagnose.ts --mode=online --runs=3`
is the canonical run. An offline PASS proves nothing about prediction,
reconciliation or projectiles, which is where the real bugs live.

**And test in a room full of AI.** `tsx scripts/deathmatch-probe.ts` plays
sixteen bots to a winner. A duel cannot see what only breaks at scale — snapshot
size, a quadratic hitbox pass, fighters joining mid-match, or a metric that
silently assumed there was exactly one opponent.

```
skill({ name: "feedback-loop" })    # the full workflow
```

## ████████████████████████████████████████████████████
## ██  NEVER PUSH TO `deploy` UNLESS EXPLICITLY ASKED  ██
## ████████████████████████████████████████████████████

**`deploy` is the public production branch.** A push to it triggers
`.github/workflows/deploy.yml`, which pulls the branch onto the Oracle VM,
rebuilds the Docker images and publishes the game to the world. It is not a
backup branch and it is not a place to park work. **Only push to `deploy` when
the user says so in that request** — "deploy", "push to deploy", "ship it".
Finishing a feature, merging to `main`, or a green `pnpm run verify` is *not*
permission. When in doubt, stop and ask.

Work on `main` (or a feature branch). The deploy itself is one command, run
only on request:

```bash
git push origin main:deploy
```

The live stack, its ports and its first-boot steps are documented in
[`deploy/oracle/README.md`](deploy/oracle/README.md).

## Where to look

| Question | File |
|---|---|
| What should the game *do*? | [`specs/`](specs/README.md) — the source of truth |
| **Where do the balance numbers live?** | [`src/tweakables/`](src/tweakables/README.md) — every tuning constant, one folder |
| Who are the heroes, and how do kits work? | [`specs/heroes.md`](specs/heroes.md) · [`specs/anands.md`](specs/anands.md) · [`specs/ibiriki.md`](specs/ibiriki.md) |
| How do heroes interact with each other? | [`specs/interactions.md`](specs/interactions.md) — attributes, statuses, predicates, and the one rule for matchup exceptions |
| What are items, and how do charges work? | [`specs/items.md`](specs/items.md) |
| What should the menu do? | [`specs/menu.md`](specs/menu.md) — when it shows, and how choices become URLs |
| How does a new player learn the game? | [`specs/tutorial.md`](specs/tutorial.md) — the guided course, and the campaign layer it is built on |
| **How do I host a LAN game, and what is in the pack?** | [`specs/lan.md`](specs/lan.md) — the host pack, one port, mDNS discovery, the LAN badge, the build/protocol gate · [`docs/running-the-game.md`](docs/running-the-game.md) |
| What happens when a match ends? | [`specs/play-of-the-game.md`](specs/play-of-the-game.md) — the reel, the camera edit, then the podium |
| What should the game sound like, and where does the music come from? | [`specs/audio.md`](specs/audio.md) · [`audio/README.md`](audio/README.md) — MIDI sources, the soundfont per track, the mixer |
| What is behind the arena, and how is it drawn? | [`specs/skybox.md`](specs/skybox.md) · [`art/skybox/README.md`](art/skybox/README.md) — the hand-painted Waterfront (house style), the Castle and Snow panoramas, and their loop / ambient / timed plans |
| What does the arena stand on? | [`specs/tilemap.md`](specs/tilemap.md) — the map format, the two platform skins, 9-slice autotiling and the props |
| **How do players build maps and send them as PRs?** | [`specs/map-maker.md`](specs/map-maker.md) — `?mapmaker=true`: the editor, the four themes, 125 decorations (the drawer, brushes, ✨ Prettify), vertical maps, the play-test against bots, the checks, and Publish (screenshots + a clip) · [`maps/`](maps/README.md) is the library |
| How do I regenerate the platform art? | `.venv/bin/python scripts/tilesets/generate.py` → `public/assets/tilesets/`; see [`scripts/tilesets/CONTRACT.md`](scripts/tilesets/CONTRACT.md) |
| **How do I add a decoration (prop)?** | Draw it in [`scripts/tilesets/props.py`](scripts/tilesets/props.py) and add one `Prop(...)` line to its catalogue; run `generate.py` then `themes.py`. That regenerates every theme's atlas *and* `src/game/maps/propCatalog.json` — the editor picks it up with no TS change |
| What rule will I break if I'm careless? | [`docs/invariants.md`](docs/invariants.md) |
| Where does this code live, and who owns it? | [`docs/architecture.md`](docs/architecture.md) |
| How do I measure anything? | [`docs/diagnostics.md`](docs/diagnostics.md) + the `feedback-loop` skill |
| How do I write a unit test — example or property? | the `property-testing` skill — when fast-check's `.prop` beats a hand-picked example, and the traps |
| How do I run the game? | [`docs/running-the-game.md`](docs/running-the-game.md) |
| **How does it get deployed?** | [`deploy/oracle/README.md`](deploy/oracle/README.md) — Oracle free-tier VM, two Docker images behind Caddy, GitHub Actions on the `deploy` branch |
| **Anands' art — the next big job?** | [`docs/anands-art.md`](docs/anands-art.md) — the brief: HD-2D characters (Octopath / DQ3 remake); fix the keying that eats 21% of her silhouette, then a Blender model that keeps her style, gated against her boards |
| How do I edit a hero's art — or build a new one in Blender? | [`art/README.md`](art/README.md) — Lia's and Jeffs' .blend files are the source; one command renders the atlas |
| How do I slice a raw art board into a game sheet? | [`docs/sprite-slicer.md`](docs/sprite-slicer.md) — the `?slicer=true` workshop |
| Why are there symlinks everywhere? | [`docs/agent-config.md`](docs/agent-config.md) |

# The same rules do not apply to every file — read the section that matches
# what you are about to touch. This is the index for the rest of the repo.

**`specs/` is the source of truth for behaviour.** Code is volatile; intent
stated in English survives. **Change behaviour, change the spec, in the same
commit** — and tuning a constant counts as changing behaviour. Read the relevant
spec before implementing: [movement](specs/movement.md) ·
[combat](specs/combat.md) · [melee](specs/melee.md) · [arena](specs/arena.md) ·
[deathmatch](specs/deathmatch.md) · [team deathmatch](specs/team-deathmatch.md) ·
[control points](specs/control-points.md) ·
[netcode](specs/netcode.md) ·
[controls](specs/controls.md) · [training room](specs/training-room.md) ·
[tutorial](specs/tutorial.md) ·
[ultimate](specs/ultimate.md) ·
[play of the game](specs/play-of-the-game.md).

## Tech Stack

PixiJS 8 (rendering) · miniplex (ECS, entity + render layer only) · React 19 (UI
overlay, **auto-memoised by the React Compiler**) · Vite 8 · TypeScript 7 strict
· Geckos.io (WebRTC) authoritative server · Vitest · Playwright.

**The React overlay is compiled, not hand-optimised.** `babel-plugin-react-compiler`
runs in both vite configs through `@vitejs/plugin-react`'s `reactCompilerPreset`
plus `@rolldown/plugin-babel`, so components and hooks in `src/ui/` are memoised
automatically. Do not hand-write `useCallback`/`useMemo` for performance — write
plain components and let the compiler earn its keep; the pre-existing ones stay
until they are touched, not because they are wanted.

- **A compiled component must not read an external store mid-render.** The
  compiler memoises on the values a render reads; a `bindings.codesFor`-style
  read off a module singleton is invisible to it and freezes at first render,
  and a change event arriving at an *unread* `[, bump]` state changes nothing
  the JSX depends on. Snapshot the store into state
  (`useState(() => store.snapshot())` + resubscribe) and ask the snapshot with
  a pure predicate (`isDefaultBindings`, `deckVisibleFor`) — never the live
  store. War story: docs/invariants.md.
- **If the compiler memoises a closure an effect depends on, Biome still
  fires** — `useExhaustiveDependencies` cannot see the compiler. Suppress with
  a *single-line* parameterised comment directly above the deps line
  (`// biome-ignore lint/correctness/useExhaustiveDependencies(fn): closes
  over setters only — the compiler memoises it stably.`); a multi-line block
  or any other placement is reported as unused.

**Custom AABB physics in `src/game/simulation/`.** Pixi draws; it does not
simulate. Input, the game loop and the camera are ours too — see the `pixi-*`
skills for what the engine does and does not provide.

**ECS stops at the entity and presentation layer.** The simulation stays plain
data and pure functions, because that is what makes rewind-and-replay a
three-line loop. Load the `ecs-architecture` skill before adding an entity,
component or system.

## The rules that bite

One line each; the war story behind every one is in
[`docs/invariants.md`](docs/invariants.md).

- **One simulation.** `src/game/simulation/` never imports a rendering engine,
  touches the DOM, or reads wall-clock time. Client and server run the same
  `tickPlayer`.
- **The LAN pack is a distribution, not a fork.** `lan/` calls the one
  `createGameServer` factory, serves the one `dist`, and owns no gameplay:
  `lan/architecture.test.ts` fails a `tickPlayer`, a `GameRoom`, a tuning import
  or a server→pack edge. The pack serves its client and server from one commit;
  `strictBuild` refuses a mismatch and a cross-build row opens the host's page.
- **The hero kit is an argument to `tickPlayer`, never state.** The hero is a
  static property of the fighter, like the name — it travels in the snapshot
  beside `team`, and both sides pass `kitFor(hero)` into every tick and every
  replay. A kit applied on top of predicted state would be erased by the next
  reconciliation.
- **The hero is data; an interaction is a predicate over state and declared
  attributes.** No `hero === "anands"` anywhere in `simulation/` or `GameRoom`
  — a pairwise matrix is the O(n²) trap, and `Interactions.test.ts` greps for
  the first cell. A matchup exception is a tag on the move or ultimate (see
  [specs/interactions.md](specs/interactions.md)); presentation (HUD, menu,
  cinematic, the AI's animation picks) is the only place a per-hero branch
  belongs.
- **The stance enum is the slot, not the weapon.** `"sword" | "gun"` means
  melee weapon out or ranged weapon out; which weapon that slot means is the
  hero's business. The wire format never changes when a hero does.
- **The moves table is global; the weapon names its moves.** `stab` is the
  dagger's, `slash` is the sword's — the shared `MOVES` table keeps the
  phases, hitboxes and diagnostics weapon-agnostic, and `MeleeWeaponDef`
  decides which moves a weapon can start, whether Shift blocks or thrusts,
  and whether a charge exists.
- **Changing hero resets the ultimate meter.** Ultimates are unique per hero,
  and a free dragon thrust would be a cheese. The Esc menu's hero change goes
  to the server (reliable) and is **queued for the next new life** — the next
  respawn or the next round — never applied mid-fight; the echo comes home in
  the snapshot's `hero` the life the new kit actually starts.
- **Item charges are a per-life resource, server-owned like the ultimate's
  charge.** A use spends one charge on the press edge — there is no aim phase —
  and the charges travel in the snapshot beside `ult`. They reset on respawn
  and round reset, never in between; a hero change spends them for the new kit.
  The trap's *root* is `rootTimer` in `PlayerPosition` (both sides simulate it,
  like `freezeTimer`); the trap is single-use — the server destroys it the tick
  it springs, and the burst and "ROOTED!" caption are the server's alone. The
  catch zeroes the victim's velocity and burst state, so a dash, tumble or
  lunge caught mid-flight stops dead — no momentum carries a caught fighter
  out of the patch — and the root discards buffered jumps. It counters the
  dagger's body-carrying moves (thrust, shoryuken) but not the dragon-thrust
  ride: a rooted Anands can still cast her ultimate.
  Friendly traps (your own and teammates') are drawn faded, so the side a mine
  belongs to is read at a glance.
- **Systems read the simulation and write only presentation.** A system that
  wrote back into `body` would change authoritative state outside `tickPlayer`.
- **`specs/` is the source of truth.** Update it in the same commit.
- **Draw from the collider data**, and position sprites via `syncSpriteToBody` —
  bodies are top-left, sprites are centre-origin.
- **A platform's art is a skin over its collider, and the two Graphics choices
  are independent.** `tilemapFromWorld` turns the same rectangles into the map
  format; the Waterfront 9-slice and the flat competitive blocks both draw them
  without moving one. `?sky=off` keeps the chosen platform art; `?tiles=flat`
  does not turn the city back on. A live platform switch redraws only
  `stage.arena`.
- **A packed sheet's PNG is loaded by the content hash its JSON names**
  (`<hero>.png?v=<version>`, JSON fetched uncached). A browser that paired a
  cached atlas with a re-render's JSON cropped every frame at the wrong rect,
  and the new art looked like the old broken strips.
- **A sprite's draw scale comes from its body box, never its cell.** A sheet
  whose cells are padded to fit a raised sword names its `bodyH`; scaling by
  the cell made every longer blade shrink the fighter. Lia's cell centre *is*
  the collider centre, and `make-hero-art.py` measures feet-on-floor and figure
  height on every render.
- **Art that draws its own weapon gets no `MeleeFx` blade** (`sheetDrawsBlade`)
  — only the trail. The stand-in steel over rendered art was a second, bigger
  sword out of step with the hand.
- **The server is the only judge of a hit**, bullet or sword. The client predicts
  the swing, never the outcome.
- **Never simulate a tick the client did not send.** That includes a *remote*
  fighter: `input: null` in a snapshot means the server froze it, so freeze it too.
- **Input travels as the whole unacknowledged window, and is queued by seq.**
  One input per datagram lost a tick per lost packet, and an arrival-ordered
  queue simulated reordered inputs swapped — 300 of 1,000 on a 40ms ±10ms link,
  invisible on localhost. The client's step clock is steered ±3% by the server's
  queue cushion (`q`), or every starved tick adds 16ms of latency for good.
  Measure a real link with `--netsim=40/10/2`; see specs/netcode.md.
- **Every fighter is simulated at the present instant.** Remotes carry their last
  known input forward and are rewound on each snapshot; nothing is interpolated
  into the past. Rollback depth is the local player's pending input count.
- **Ping is a round trip on the game's own data channel, never a `fetch`.** The
  fight's inputs and snapshots travel one WebRTC channel, so that is the link the
  scoreboard must report; an HTTP timing request measures a different connection,
  and a cross-origin one that is not a "simple request" pays a CORS preflight
  before its clock even starts. One tiny unreliable probe each way per second is
  the whole cost.
- **Anything drawn from a position the simulation did not produce is
  depenetrated first.** The render smoother offsets sprites off their bodies on
  purpose, and that offset can put one inside a ledge.
- **The snapshot is the only authority on who is present.** `roster` carries names
  and nothing else — datagrams are unordered, and a stale roster deleted fighters
  the newest snapshot contained.
- **A metric about "the opponent" must pin which opponent**, or the subject
  changes between frames and the metric reports the gap between two fighters as
  jitter. Check `rollback.primarySwitches` before believing `enemy_x`/`enemy_y`.
- **Add a field to `PlayerPosition` and the wire packer stops compiling.** That is
  deliberate: see `src/game/online/wire.ts`.
- **Anything `server/` reaches through must be an explicit named export** — both
  `export default` and `export *` silently resolve to the wrong thing, and
  neither `tsc` nor knip can see through them: the explicit re-export block in
  `simulation/Physics.ts` is what keeps the server's imports compiling *and*
  keeps dead-code analysis honest.
- **Never freeze frames on impact.** Hitstop desyncs; fake it in the renderer.
  The ultimate's cinematic is the one exception, and only because the *server*
  declares the frozen tick range and nobody simulates through it.
- **The black hole's pull is an argument to `tickPlayer`**, and the friendly-fire
  rule is one predicate (`fieldAffects`). A pull applied on top of predicted
  state is erased by the next reconciliation.
- **A dragon cast is never zero ticks long, and each sweep latch belongs to one
  move.** The obstacle-end is committed to 200ms (`DRAGON_MIN_RIDE_MS`) in
  `tickPlayer`, so a release into the floor at your feet is a dug-in slam, not a
  spent ultimate that never fired; and the thrust's and dragon's one-hit-per-cast
  latches live apart, because sharing one meant each resolver deleted the other's
  the tick it was born and the dragon hit at 30 damage a tick.
- **Friendly fire is one predicate too, and every weapon asks it.** `hostile()`
  in `simulation/Teams.ts`. A weapon that compares teams itself is a weapon that
  disagrees with the sword the day the rule changes — and `team: null` is hostile
  to everything, which is the whole of how free-for-all keeps working unbranched.
- **Freezetime discards intent; it never stops the simulation.** A timer in
  `PlayerPosition` that both sides tick, exactly like death being a stun. The one
  legal frame freeze in this game is 1.1s long and server-declared for a reason.
- **A team is snapshot state, not roster state.** It is an argument to
  `tickPlayer` through the black hole; the roster is on a 2s heartbeat, so a lost
  one would mean seconds of dragging your own side into a hole.
- **A TDM round ends by wipe-out, and only once both sides have somebody in
  them.** Otherwise a room with one fighter wipes the empty side sixty times a
  second and wins before the second player has connected.
- **A team tint blends, it never replaces**, and the health bar is never tinted
  at all. Every combat colour is frame data; paint it flat and you know whose
  swing it was and no longer what it was.
- **A link's hitstun is set by the gap to the next link's hitbox.** Shorten one and
  the combo silently stops being a combo — nothing reports it but a defender who
  blocks the second hit. The chain also pierces melee iframes, and only the chain.
- **A landed hit must be visible on the fighter that took it.** A disabled state
  with no sprite for it read as nothing happening for an entire playtest.
- **A knockdown the victim is airborne for is a debt, not an effect, and the debt
  has three endings.** The uppercut launches *and* knocks down, and those two
  contradict each other on the hit's tick, so the hit arms `knockdownPendingTimer`
  and `tickPlayer` collects it the next tick the feet are on the floor — before
  `tickMelee`, where the stun gate takes the guard away with everything else. Paid
  at the end of the landing tick it left a fighter lying on the floor holding a
  block, and `illegalActions` said so on the first online run. The victim is drawn
  horizontal from the hit tick; the floor pays it (`knockdownsPaidOnLanding`), a
  jump pressed on the way down cancels it (the **safe fall**,
  `knockdownsRecovered`), and an airborne attacker's swing spikes it (the **Insta
  Fall**, `instaFalls`). `armed = paid + recovered + insta-falled` is the
  accounting — `knockdowns` alone cannot tell the arc from a spike out of the air.
- **An authored map is untrusted input, and `sanitizeTilemap` is the one
  door.** It rides the join (creator-only, like `?screen=`), the server builds
  the room from the *sanitised* copy and sends that back in `match.map`; the
  client rebuilds by `mapKey`, which only works because the sanitiser is
  idempotent (a property test). A map with no standable top still gets two
  floor spawns — an empty spawn list crashes `pickSpawn`.
- **The map maker's play-test is the game, in a frame.** `?map=draft` reads
  the play-test slot and makes an ordinary room; nothing in `src/ui/mapmaker/`
  simulates. Its film is `captureStream` → 800×600 canvas → `MediaRecorder`,
  because the WebGL canvas reads back black outside its own frame.
- **A prop exists in one place: `scripts/tilesets/props.py`.** Its name,
  category, attach rule and pixels are there; `generate.py` writes the atlas
  *and* `src/game/maps/propCatalog.json` (never hand-edit it), and
  `dress.test.ts` fails if any theme's atlas disagrees. Props are drawn in
  palette **keys**, never RGB, or a theme cannot recolour them.
- **A vertical map is rows of screens, and the backdrop is screen-locked.**
  `height` (75 cells a row, `MAX_MAP_ROWS` = 4) sets `world.bottom`; the
  simulation and the follow camera already read `world.bottom`. The skyboxes
  are one screen tall, so on a tall map they ride `max(0, cameraY)` — a
  parallax there would scroll past the sky into void.
- **Changing gravity or jump velocity changes level reachability** — and retunes
  combat, because the uppercut's launch is derived from the jump.
- **A mode can change the map, not just its width.** `?mode=5cp` plays its own
  five-screen line; a client seated by link rebuilds *that*
  (`applyControlWorld`), not the classic arena resized. The mode is the map's
  shape.
- **Anything that moves a fighter travels in the intent.** A dash applied
  straight to predicted state was erased by the next reconciliation.
- **AI vs AI cannot test aim.** The brains hand the simulation an angle and never
  touch a cursor or a stick, so the mouse must be measured with
  `scripts/aim-probe.ts` at `--dpr=2`, and controller mode with
  `scripts/pad-probe.ts`.
- **Every physical input device speaks one alphabet.** Keys, `Mouse0` and
  `Pad0`/`PadUp` are code strings in one namespace, so an action asks "is any of
  my codes held" once. **The on-screen deck is the deliberate exception**: a
  painted control is already a binding, so it emits actions and joins at
  `actionDown`. A physical device with its own code path quietly stops being
  rebindable; a deck that emitted codes silently changed what a labelled button
  did when a pad button was rebound.
- **The gamepad has no events — it is polled**, in `Input.poll`, once per frame
  before anything reads an aim. Press edges are derived against the previous
  frame's set, or holding a direction reads as a dash sixty times a second.
- **The dummy is an input source, never a simulation flag.** The training room
  adds a third input source beside the network queue and `EnemyBrain`, and
  nothing else. It is server-side because a client-side dummy would bypass the
  netcode it exists to test through.
- **A clean run is not a good run.** Read `arenaSummary` and the `meleeSummary`
  counters: every must-be-zero metric is satisfied by a build where nothing
  happens.
- **The Play of the Game replay is a projector, never a simulation.** It draws
  recorded `PackedState`, re-pointing the live entities *after* the live update
  has pointed them at prediction — last writer wins, and the next live frame
  restores itself. Re-simulating from recorded input would diverge from the match
  it is a replay of on the first floating-point difference. Its **world** is
  presented on the footage clock (the pre-roll crawl, the beat's slow motion);
  only the camera edit runs on wall time. An animation fed the wall delta walks
  at 1x under a slow world, and the probe measures exactly that.
- **Only the server may decide what the play was.** A play is kills, denies and
  round wipes, and no client sees all of them; a client-side reel gives sixteen
  people sixteen different ceremonies.
- **The announcement is a datagram; the footage is an HTTP fetch.** Every way the
  fetch can fail costs the replay and leaves the splash card standing. A clip on
  the realtime channel would be a few hundred kilobytes in a datagram.
- **The root URL is a menu; the menu is a URL generator, never a matchmaker.**
  It writes the launch request to the query string and the game boots because
  the URL now carries one — one parser (`online/launch.ts`) serves menu, boot
  and probes, so they cannot disagree. A launch key in the URL always boots
  straight into the match it asks for, menu or no menu: agents and shared links
  never see a click.

## Commands

**Probes are local and headless.** `scripts/browser.ts` launches Chromium on this
machine, refuses a non-loopback `GOLPE_URL`/`GOLPE_SERVER`, and closes a page
served from another host — a probe must never drive a personal machine's open
game server and start a real match there. `GOLPE_ALLOW_REMOTE_PROBES=1` is the
explicit override; never route a probe through an MCP or remote browser.

```bash
pnpm run dev:herdr        # both servers in visible panes, waits for the ports
pnpm run dev:herdr:logs   # read their output
pnpm run dev:herdr:down

pnpm run verify           # typecheck (client AND server) + tests + build + dead-code (knip)
pnpm run lint             # biome, across src/ server/ scripts/
pnpm run knip             # unused exports/files/dependencies — run before believing the tree is lean

git push origin main:deploy   # PUBLIC DEPLOY — only on an explicit request (see above)
tsx scripts/diagnose.ts --mode=online --runs=3       # the feedback loop, in a duel
tsx scripts/diagnose.ts --mode=online --ultCharge=100 # ...and the bots cast their ultimates
tsx scripts/deathmatch-probe.ts                      # sixteen AI fighters, to a winner
tsx scripts/tdm-probe.ts                             # two sides, wipe-out rounds, no friendly fire
tsx scripts/tdm-probe.ts --ultCharge=100             # ...and the teams throw black holes
tsx scripts/cp-probe.ts                              # five control points: captures, forward spawns, overtime
tsx scripts/verify-modes.ts                          # smoke-check every mode
tsx scripts/aim-probe.ts                             # cursor, facing and shot direction
tsx scripts/pad-probe.ts                             # controller aim and the physical gamepad
tsx scripts/deck-probe.ts                            # the two-thumb deck: layout gates and real combos
tsx scripts/training-probe.ts                        # one interaction, against a scripted dummy
tsx scripts/training-probe.ts --hero=anands          # ...as the dagger (its rows are dagger-only)
tsx scripts/ibiriki-probe.ts                         # Ibiriki: hews, Sunder through a guard, axes thrown/stuck/recovered, bloodlust, Rupture
tsx scripts/tutorial-probe.ts                        # the guided course: every lesson stages its enemy, progress persists
tsx scripts/tutorial-probe.ts --play                 # ...and every drill is played to the end
tsx scripts/menu-probe.ts                            # the root menu: the riso bill (wordmark font, fold), every click a URL, boots a match
tsx scripts/movelist-probe.ts                        # the move list: every preview lands its move on the target dummies
tsx scripts/dash-probe.ts                            # double-tap dash delivery, at a forced frame rate
tsx scripts/connection-probe.ts                      # the server dies mid-match: the lost-connection prompt, and Rejoin
tsx scripts/ping-probe.ts                            # the scoreboard's ping: data-channel RTT, shaped vs not, zero HTTP requests
pnpm run lan:package                                # stage the host pack (client + game + discovery + Node) into build/golpe-lan
pnpm run lan:probe                                  # the packaged binary seats two clients through one port
pnpm run lan:ui                                     # the host room is badged LAN and pinned first
pnpm run lan:discovery                              # two packs: one hosts, the other discovers it over mDNS
pnpm run check:protocol                             # fail a wire change that forgot PROTOCOL_VERSION
tsx scripts/screens-probe.ts                         # ?screen=N room: spawn spread + follow camera
tsx scripts/ultimate-probe.ts                        # the black hole: hold to aim, release to cast, freeze, capture
tsx scripts/potg-probe.ts                            # play of the game: the reel, the camera edit, the podium waiting
tsx scripts/audio-probe.ts                           # the sound loop: music latches, combat sfx fire, the mixer persists
tsx scripts/smoke-probe.ts                           # the owner's smoke is readable: bloom, pale haze, footprint ring, enemy wall
tsx scripts/sky-probe.ts                             # the Waterfront: loaded, animated, parallax, movers and loops measured
tsx scripts/readability-probe.ts                     # fighter-vs-background value, silhouette and detail, gated against the old sky
tsx scripts/tiles-probe.ts                           # platform art: atlas loaded, Art/Flat live, skybox off stays off
tsx scripts/mapmaker-probe.ts                        # the map maker: edit, theme, checks, play-test vs bots, capture, publish sheet (--save: write maps/)
tsx scripts/decor-probe.ts                           # decorations + vertical maps: drawer, attach rules, Row brush, Prettify, a 3-row tower played
pnpm map:pr <id>                                     # open a PR for maps/<id>/ with gh (films it vs bots if media is missing; --dry-run, --record)
.venv/bin/python scripts/tilesets/themes.py          # regenerate the Castle/Meadow/Snow tilesets (recolours of the Waterfront's tiles and props) — run after generate.py
python3 scripts/make-audio.py                        # re-render the music loops from their MIDI sources (→ public/audio/)
python3 scripts/make-potg-art.py                       # regenerate the ceremony's sunburst and medal
.venv/bin/python scripts/make-logo.py                   # regenerate the solarpunk badge (public/assets/logo*.png + art/logo/)
tsx scripts/logo-probe.ts                             # the badge: contrast, one component per letter, and the thinnest stroke at menu size
python3 scripts/make-anands-art.py                       # cut Anands' dragon ride from her boards (--legacy: the old board-cut strips, for comparison)
python3 scripts/make-hero-art.py lia                   # render a hero from art/<hero>/<hero>.blend → <hero>.png/.json + portrait (lia|jeffs|anands|ibiriki, needs blender)
python3 scripts/make-smoke-grenade-art.py              # render Jeffs' smoke canister model → its tumble strip smoke-grenade.png
python3 scripts/cut-turnaround.py <board> <out-dir>    # split a Gemini T-pose turnaround into Tripo multi-view inputs
tsx scripts/art-probe.ts --hero=jeffs                 # a rendered hero's clips are what gets drawn: zero placeholder fallbacks, the gun tracks the aim
tsx scripts/record-gameplay.ts                        # record the README clip: the busiest 30s of an AI deathmatch → media/ (MP4 + inline WebP)
```

Both `diagnose.ts` and `deathmatch-probe.ts` take `--screens=N` to run their
measurement on a wide arena — the follow camera and the wide-world spawns are
part of what they must prove.

- Ports: Vite **8084**, Geckos **9208**, directory **9308** (multi-region only).
  The LAN pack serves the client and the game on **TCP 9208** and pins ICE to
  **UDP 9208**; guests open `http://<host>:9208/`.
- Regions: one identical game-server image per region (`GOLPE_REGION`), picked
  client-side via `?server=`; the browser filters by `?region=`. Control plane
  stays TypeScript (`directory/`, Turso later) — no second language until a
  metric says so. Full record: [`docs/regions.md`](docs/regions.md).
- **`pnpm run typecheck` covers every project.** `tsconfig.json` is client-only;
  `tsconfig.server.json` covers `server/`; `tsconfig.lan.json` covers the host
  pack; `tsconfig.scripts.json` and `tsconfig.directory.json` cover the tools.
  Running bare `tsc` checks half the game — which is how the server's bots
  silently lost the ability to evade.
- **Restart the server after touching `server/`, `lan/`, `src/game/simulation/`,
  `src/game/characters/`, `src/game/training/` or `src/game/online/wire.ts`** —
  all of them are inside the server/LAN typecheck and tsx does not hot-reload. The
  wire is the nastiest: a stale server and a fresh client disagree about every
  packed field after the one you added, and it surfaces as a storm of melee
  prediction desyncs rather than as anything to do with the wire.
- **A dev pane that died still holds the port open.** `dev:herdr` polls the port
  and will report `ready :9208` for a server that exited with `EADDRINUSE` behind
  a zombie process — so the room you connect to is running your *previous* code.
  Read `tsx scripts/dev-herdr.ts logs server` before believing a probe that
  suddenly fails everywhere. And **never `pkill -f "tsx server/index.ts"`**: the
  pattern matches the agent's own shell, kills it mid-chain, and silently skips
  every command after it. The client *does* reload,
  which makes a stale server look like a bug in your change.
- **Never background the servers with `&`.** A detached server is invisible when
  it dies, and `pgrep -f "tsx server/index.ts"` matches its own shell. Load the
  `herdr-dev-workspace` skill.

## Controls

**A/D** move · **Space** jump (**jump again in the air** = double jump) ·
**double-tap A/D** dash (melee stance) or tumble (gun stance) · **LMB** the
melee weapon's attack (hold 1.6s then release = Massive Strike for Lia — a
floor slam, or the plunge bomb if airborne) · **Shift** block (Lia) — or the
**thrust**, a knockdown lunge (Anands: the dagger has no block) · **W**
uppercut (Lia) — or the **shoryuken** anti-air (Anands) · **F** the item —
Lia's HE grenade, Anands' floor trap (2 and 3 uses per life; see
[specs/items.md](specs/items.md)) · **Q/E**
sword/gun stance · **P** toggle AI vs AI · **hold Tab** scoreboard · **Esc**
menu. Sword is the default stance.

**Every gun has a magazine and an auto-reload, and ammo is finite per life**
— no manual key (R is the ultimate). Every weapon carries **`magazinesPerLife`
magazines** (the rifle and the machine gun ship at 4, the shotgun at 5, tuned in `tweakables/ranged.ts`): one loaded,
the rest a reserve the reload draws from, so a **dry** gun (empty magazine, no
reserve) is done until the next life — the game's way of forcing the fight back
to the sword. The reload is the **TF2 pair**. **Clip weapons reload the whole
magazine in one action — full magazine or nothing** (the rifle's 890ms, the
machine gun's 1860ms): a single timer runs and the ammo does not move until it
completes, so an interruption produces nothing — a mid-reload stance switch
*resets all progress*, and a one-round top-up costs the same rack an
empty-to-full one does. **Shell weapons load one round per cycle** (the
shotgun: 1300ms for the rack from empty, 1200ms per shell after), and a landed
round is a real round — the partial reload that can shoot. The reload starts when the trigger is
released (or instantly on an empty magazine, even while held — the held
trigger fires the moment rounds land), firing aborts
it (TF2's clip-abort-by-fire: the rounds the magazine holds stay and the shot
goes, the load in progress is discarded), and a stance switch,
stun or death cancels it too — for a clip weapon nothing is kept and the next
reload starts from zero when the gun comes back out; the shotgun's loaded
shells survive a stance switch and its reload restarts from them. The ammo
count, reserve and reload bar live in the HUD's bottom-right corner — the count
reads **loaded/behind** (`12/36`), and DRY flashes where it stood when both hit
zero — and
`ammo` / `reserveRounds` / `reloadTimer` ride the wire **server-ticked only** —
the client draws them, never simulates them, exactly like the ultimate meter.
(The offline escape
hatch mirrors its own counters onto the body so the firing animation — an
ammo drop — reads the same in both modes.)

**Every button is rebindable, and these are only the defaults.** Esc → Controls
captures the key, mouse button *or gamepad button* you press — and the root
menu's *Options* opens the same dialog before a match exists, because a new
player should not have to guess that. Bindings live in
`localStorage`, never on the wire — the simulation is handed `block`, never
`ShiftLeft`. A DOM overlay that takes the keyboard must emit `input-suspended`,
or the canvas keeps playing the game with keys meant for the dialog. Nothing in
AI vs AI presses a key, so bindings are measured with
`scripts/controls-probe.ts`. See [specs/controls.md](specs/controls.md).

**Graphics is its own submenu**, beside Options and Sound in both menus. It
shows a side-by-side **Waterfront / Off — plain blue** skybox comparison, and a
second **Waterfront art / Flat — competitive** platform comparison. Off is the
low-distraction competitive background: the old flat blue gradient with no
grade, blur, scenery or motion. Flat is the original monochrome block. The two
choices are **independent** — Off keeps the painted platforms, and Flat does not
bring the city back. A choice **applies immediately in a live match** — the
skybox container or only the arena container is rebuilt in place, and the
simulation, camera and fighters keep running — and from the root menu it is
used by the next match. See [specs/skybox.md](specs/skybox.md) and
[specs/tilemap.md](specs/tilemap.md).

**A theme may own a panorama.** The Castle and Snow themes load
`assets/skybox/<theme>/manifest.json` through the same `Skybox`/manifest code
as the Waterfront (`preloadThemeSkybox`, `loadedThemeSkybox`, passed as the
`Skybox` constructor's third argument). They are preloaded beside the global
choice and are independent of it: `?sky=off` still wins, and a missing manifest
falls back to the procedural `ThemeSky` silhouette instead of a boot failure.
The Castle's fourth image layer (`near`) is a low parapet above the arena
floor; the Snow one is a low snowbank. Their vignettes align to `mid` (the
summit climbers and avalanche to `far`); see
[`scripts/skybox/castle/NOTES.md`](scripts/skybox/castle/NOTES.md) and
[`scripts/skybox/snow/NOTES.md`](scripts/skybox/snow/NOTES.md). Never put a
fixed foreground mass in a parallax layer: the wrap moves it through the fight
band.

**Atmospheric perspective is a container filter, not a per-sprite blur.**
`SkyboxItemDef.depth` (0 near, 1 middle, 2 far) batches actors into one
filtered container per bucket (`Skybox.depthParent`): each step adds a
`BlurFilter` and pulls saturation/brightness down. Use it for Snow's far
skiers, the summit climbers and high helicopters. A strip with
`"filtered": true` stays in the background container even with a loop plan, so
the slope skiers get the same grade as the piste they carry under their skis;
do not use `filtered` for the rescue team, campers or any actor that must stay
crisp.

**A timed event is not a loop.** The Frostpeak avalanche is in
`manifest.timed.events`: `firstMs` 40000, `repeatMs` 75000, `durationMs` 9000.
`Skybox` gives it two sprites (the panorama wrap), samples the strip across
the duration, and hides it outside the window. `__skyboxDebug().timed` reports
the count and active ids. A timed strip has no `items` and is skipped by the
ordinary strip loop; do not add it to `loops`/`ambient` as well.

**The *Move list* is a Guilty Gear-style command list** — opened by the root
menu's *More → Move list* (for the hero picked on the home screen) and the Esc menu's *Moves*
item: one move at a time, a category rail, live-keycap commands from the
player's *actual* bindings, a stat card, and a preview stage whose timeline
tracks the move's real frame data (it latches the named move's first tick, so a
charge's timeline starts on the release). It is a presentation module group
(`src/ui/moveData.ts`, `MoveList.tsx`, `MovePreview.tsx`, `src/game/preview/`)
that reads the tuning constants and never touches the simulation. See
[specs/menu.md](specs/menu.md).

**Aiming is a scheme, and there are two.** *Mouse* points at a place. *Controller*
is two layers: the d-pad or left stick gives Contra directions with the
same input that moves you — an analog stick aims at the angle it is pushed,
more than eight directions; only the d-pad is stuck with eight — and the right
stick, or a **relative mouse** for a trackpad, overrides it with the full 360°,
then eases back after **900ms**. The
virtual stick **rotates along the rim** rather than clamping, which is what lets a
straight stroke reach the ceiling instead of crawling at 63°; it is Steam Input's
Mouse Joystick, and it is in `src/game/input/Aim.ts`. Switching scheme mid-match
cannot desync — the simulation gets an angle with no provenance.

**Controller mode draws the aim.** A beam out of the local fighter's chest —
**gold** for Contra, **cyan** while the fine layer overrides — because facing is
one bit and a controller has no cursor. Mouse mode does not get one: the cursor
already is the reticle. `src/game/render/AimLine.ts`, drawn from the *drawn*
position like the nameplates.

**Mobile is controller mode plus a two-thumb deck.** `pointer: coarse` starts a
client in controller mode with an on-screen deck split by **hand**, not by
console convention: the **left thumb** moves on a one-axis rocker (full speed from
14px, with a **jump cap** as the top band, so a running jump is one thumb move),
holds **Guard** and taps **Dash**; the **right thumb** lives on the **weapon**
button (tap to slash, hold for the Massive, press-drag to aim and fire the gun),
with uppercut, item, ultimate and stance around it. Guard is on the left
*opposite the weapon* precisely so the butterfly, a charged Massive + jump and
charge + guard are possible — the old deck gave one thumb six jobs and lost the
butterfly, the plunge bomb, charge + guard and the aimed ultimate. A tap jump is
latched to near-full height (the simulation cuts a jump on release, and a phone
tap used to be a half-hop), and a second tap inside the latch flushes the release
so a fast double jump is not swallowed. The item and the ultimate are
press-drag-release on their own buttons; a 260ms hold arms the ult, so a brush
spends nothing. A narrow **sword-only aim assist** (a held attack or a guard turns at any angle,
a standing fighter within an 80° cone; 240px, switchable in Controls) turns a
thumb-only fighter toward a nearby foe — including the retreat-slash;
it changes only the aim angle handed to the simulation and never applies to the
gun, a live drag, a mouse client or a pad connected **now** (the dialog's
"ever paired" latch must not decide it). The jump cap carries the same 8px
release hysteresis as the rocker, or a thumb parked on its line hops and spends
the air jump. The item is press-drag-release; the ultimate is too, and it arms on
a 260ms hold **or a deliberate drag** — a dwell alone taxed the player who
already knew where the hole goes. The deck **emits actions, not pad codes** — a
painted control is already a binding, and rebinding a pad button must not
silently change what the button labelled Guard does. Every control has **one
owner pointer**: a second contact cannot stop a walk, re-anchor an aim drag, or
release a charge. It is a
**separate setting** so a phone with a Bluetooth keyboard can turn it off; it
carries its own menu button (opened on `pointerup` and a tick later, never
`pointerdown` — `click` is not synthesised while another thumb holds a button,
and a pointerdown-open menu gets the release click through to Heroes), and a
**bare Menu pill survives the deck being turned off** — the old deck took the
only way back with it. The hand over the fighter fades to just under half (the
buttons still work); a first-run coach names the two thumb jobs and gets out of
the way on the first touch. See
[specs/controls.md](specs/controls.md) and `scripts/deck-probe.ts`.

**DOM the player presses is not the game surface.** `Input`'s `pointerdown` is on
`window`, and `Mouse0` is attack — so until it was gated on `e.target === canvas`,
every button on the deck swung the sword as well as doing its own job. Likewise
`movementX` exists on *touch* pointers, so the relative-mouse aim layer is
filtered to `pointerType === "mouse"` or a thumb sliding on the move pad aims
180° wrong. Both are only reachable with real touch events — drive the deck with CDP,
never `page.mouse`.

**A slash is the first of three.** Tap again as each swing's hitbox closes and the
chain runs right-to-left diagonal → left-to-right diagonal → overhead finisher,
which knocks down for a little bonus damage. **The chain needs both feet on the
floor**, the first two links cancel into a block and the finisher does not, **and
a cancel always drops the chain** — so the butterfly is an endless opener loop and
walking the chain is a separate decision. It ends in neutral by construction.
Every landed sword hit disables its target and is drawn that way. See [specs/melee.md](specs/melee.md).

**Ibiriki is the bloodthirsty, and his kit is four new mechanics.** A heavy
**viking sword** (the hew chain: slower, more damage, a stagger per hit) whose
hold is the **Sunder** — 1s, then a top-down chop that **crushes a guard**
(40% damage, a 450ms mini stun, no guard break for him). **Throwing axes**:
three per life, charged on a held trigger in shared state (`throwChargeTimer`)
and thrown on the release, server-side; a ballistic arc that grows with the
charge, a full charge still goes through a guard for **half its damage**, and
**every axe stays where it sticks** until an axe-bearer walks over it — any
resting axe is claimable by anyone carrying axes — but every axe is bound to
the life that threw it: **when that Ibiriki dies, his axes leave with him**, so
a respawn never finds a free quiver on the floor. **Rupture**
is a global curse (150 charge — half again the universal meter): the
room freezes for the card, then for 6s everyone hostile bleeds per pixel
they move while he stomps. **Bloodlust** is the first passive: the server
reads every hostile's HP *times its proximity* (full inside 300px, gone at
1200px, a 400px hold once berserk), writes the strongest lure into
`PlayerPosition.bloodlust`, and `tickPlayer` reads it for walk speed and the
melee clock; a foe under 30% and close enough makes him **berserk**: forced into
melee (no axes, no stance key); the dual-wield frenzy runs on a **held** button
and **grinds through guards**
(35% chip and a shove, never a guard break), half speed on the sword alone once
every axe is thrown; resistant, blood-red glow and eyes; still dashes and traps.
The HUD shows the bloodlust % and the buff it buys, plus a prey pin over every
bleeding foe — clamped to the frame's edge, turned at it, when the foe is off
screen. A passive is state, never a hero check. See
[specs/ibiriki.md](specs/ibiriki.md) and `scripts/ibiriki-probe.ts`.

**The guard is strong, and the Massive is a 1.6-second commitment.** Every block
that stops a sword attack guard-breaks the attacker — a full second of the
helpless pose — and grants the defender a free Massive (fires on click, cyan,
4s to spend). The charge roots your walk while it fills (after 250ms) but keeps
dash and double-jump even then — and once it completes, walking returns: the
armed massive is carried, not endured, and delivery is the strategy. It dies to
a release before 1.6s, a hit, a stance switch or an ult. Released on the ground it
slams 56px in front and blasts 100px front *and back* of the slam point (the
**back massive**: turn away from a turtle and the blast stuns through their
guard); released in the air it becomes the **plunge bomb** — a 1500 px/s dive
that blasts bigger with the fall, stuns and knocks up through guards, and
plants the bomber in the ground afterwards (stuck, freed only by a melee hit).
The dive itself is a weapon: it **catches airborne enemies** in its column and
carries them down to be pinned by the landing blast, and it **cannot be
anti-aired** — a diving fighter is immune to melee, so the shoryuken and the
uppercut lose to it (only the black hole and the dragon thrust can stop a
dive). The swing itself is blockable: a front massive into a read guard is a gift, and
the uppercut is the third answer to a turtle. **The uppercut also knocks down**,
and it is the knockdown the victim is *airborne* for: it launches at −700 px/s —
a jump's own height — and the victim is drawn **horizontal** from the hit tick,
owing a 700ms floor time that `tickPlayer` collects on the landing. The launch is
escapable: press **jump on the way down** and the debt is dropped (GunZ's **safe
fall**). Follow them into the air and land a swing instead and the arc is **cut
short** — the **Insta Fall**: spiked down, knockdown locked, no jump can cancel
it. The dagger's shoryuken is the same launch wearing a dagger
(`ANTIAIR_KNOCKDOWN_MS`, and the thrust keeps its 1500ms for its 260ms tell).
Sword damage pays double ultimate charge.

**An airborne dash is a flat line** — no gravity, same Y throughout — and the
**air jump refills only on landing**. Both change reachability, which is a rule
that bites: see [specs/movement.md](specs/movement.md).

**Every fighter carries a nameplate** — name and health bar, drawn in the world
above its head, keyed by the id the server scores it under. It reads the *drawn*
position, not the body, or it drifts by exactly the correction the render
smoother is hiding.

**A human client asks for a name before it connects** and remembers it in
`localStorage`. A script answers with `window.__setPlayerName(name)` — the same
event the modal fires. A client with `?ai=true` names itself and never blocks,
which is why every probe runs that way.

**Deathmatch is the mode.** Up to sixteen fighters, 21 frags or 5 minutes,
individual respawns.

**`?mode=tdm` is team deathmatch, and it is a different game.** Two sides
(AZURE/EMBER), **no friendly fire**, and a round that ends when one side is
**wiped out** — a dead fighter stays dead until it does. First to 15 rounds, and
a round is **4s of CS-style freezetime → the fight → a 5s cooldown → the arena
resets**. The arena has a **three-screen floor** and each side spawns on its own
**end screen**, because a losing team needs somewhere to retreat to.
Creator-only, like `?screen=`; `?freezeTime=S` shortens the countdown for a
probe. **Freezetime is not a pause** — it is `PlayerPosition.freezeTimer`
discarding the intent inside `tickPlayer`, so both sides predict the tick a round
goes live; the ultimate's simulation freeze is safe for 1.1s and would park
four seconds of input here. **The match clock stops during freezetime and cooldown,
but the win condition is still checked** — pausing both cost a whole extra round
before it was caught. **The friendly-fire rule is one
predicate** (`hostile` in `simulation/Teams.ts`) and every weapon asks it; a
fighter with `team: null` — every fighter in a free-for-all — is hostile to
everybody, so FFA falls out of the same code with no mode check in any damage
path. **Bots know by construction**: `nearestFoe` only ever hands a brain a
living enemy, so a teammate is not a target the AI declines, it is a fighter the
AI is never told about. **Teams travel in the snapshot, not the roster** — they
are an argument to `tickPlayer`. See
[specs/team-deathmatch.md](specs/team-deathmatch.md).

**`?mode=5cp` is five control points — TF2's symmetric 5CP, the first mode with
its own map.** Five pads in a line between two bases; stand on one to take it,
and a round is won by capturing the enemy's last point. **Ownership is spatial**:
each side spawns on the screen of its furthest-forward point, so taking ground
shortens your walk and pushes theirs back. **The lock rule is one predicate**
(`unlockedFor`): a point is open to a side when the point between it and that
side's base is already theirs — the middle starts neutral to both, at most two
points are ever open, and a back-cap past the front line is impossible by
construction. Capture speed grows as a **harmonic number** (1×, 1.5×, 1.833×…)
and the line's times are the last points fastest (2s), yards 5s, middle 8s at
1×; contested pads freeze; abandoned progress decays (6× faster in overtime),
and **a defender standing alone on their own point does not hold the bar** —
only a contested pad freezes it. **A capture takes a crowd standing on the pad —
the server is the only judge**,
and the whole line arrives in the snapshot inside `TeamStatus.control`.
**Every ultimate in the mode costs double** — 5CP halves every charge source
(`CP_ULT_CHARGE_MULTIPLIER`), because a long round across lives that come back
in seconds was farming meter faster than it had fights to earn it. Dead
fighters respawn individually, **faster for the side with fewer points** (6s
even, −1.1s per point behind, floor 2s) — TF2's comeback rule, with the base
sized up for this game's mobility: a screen is four seconds of walking, so a
short respawn makes the kill meaningless. Time out with
a capture in flight is **overtime**: the clock holds, a completed capture pays
60s back, and only an empty bar lets time end the round. The map is
`buildControlWorld()` — five screens, one point per screen, mirrored modules —
and a client seated by link rebuilds *that*, not the classic arena resized.
`?capTime=S` is the practice-room flag that shortens the ladder for probes;
bots have a `ControlBrain` objective module. See
[specs/control-points.md](specs/control-points.md).

**Team colour is a feature, and it is a blend, never a replacement.** Every
combat colour already means something (white = first slash, amber = finisher,
violet = ultimate), so a tint pulls it toward the side at a strength from
`src/game/teamPalette.ts` — light where the colour was information, heavy where
it was neutral, full for names, bullets and shadows. **The health bar keeps
green-amber-red always.** Every fighter also casts a **team-tinted shadow** onto
the surface below them (`render/Shadows.ts`, its own Stage layer), which doubles
as the game's only altitude cue.

**Every hero has one ultimate, and every cast gets the announcement.** Lia's is
a black hole grenade, on R. Earned Overwatch-style
(0.35 charge/s passive, 0.2 per point of damage dealt, 3 a kill — 4x slower
than before, and **the hole itself pays nobody**: the ultimate is the one
weapon that cannot feed the ultimate meter). It survives death — except the
death that is a **deny**: killed while holding the button, the whole meter is
lost, and the killer gets a comic-book **DENY** caption popped over their
head. The other deny is the sword guard: a blocking fighter facing the throw
catches the grenade like a bullet, and the blocked ultimate is simply gone.
Spent at the **release** of a hold: holding R raises a special aim — the
grenade's own arc traced to its landing — and releasing casts. The cast
**freezes the whole room for 1100ms** behind a portrait card — the only legal
frame freeze in the game, and legal only because
the *server* declares the tick range and neither side simulates through it.
**Anands' dragon thrust gets the same freeze and card** — every ultimate
announces itself, and the portrait draws the caster's own sheet. The
freeze ends, the grenade launches along the angle you released on, and it arcs:
780 px/s under 860 px/s² gravity, so **707px is as far as it can be thrown** and
choosing the arc is the skill. Where it lands, a singularity holds for **4400ms** —
168px event horizon (caught: no gravity, no steering, stunned), 260px outer reach
(a tug you can dash out of), 7 damage every 250ms — 123 over a full hold. **The
caster is immune to
their own hole**, and that exclusion is one predicate. The pull is an argument to
`tickPlayer`, so a caught fighter's own client predicts it. `?ultCharge=N` is a
creator-only charge floor — the practice-room flag. See
[specs/ultimate.md](specs/ultimate.md).

**A match ends with a four-beat ceremony, and only then the podium.** First a
few seconds of breathing — the arena holds the last moment and nothing is said.
Then a **victory card** (VICTORY struck in gold, DEFEAT in silver, the same
generated wordmark face), then **Play of the Game**, then the podium. The
server films itself: a **17s ring buffer** of the snapshots it already
broadcast, plus a running score of every fighter's **plays** — a run of one
fighter's kills, denies, round wipes, **damage bursts and blocked damage** with
no gap over 5s, escalating +45% per frag so a double kill beats two unrelated
ones. **The ultimate pays nobody** — its damage never fires a burst event, the
same gate the meter uses. The best play's clip is cut **the moment the run
closes**, while the footage still exists. The announcement is a reliable
datagram; **the footage is `GET /potg/<roomId>` over the game server's HTTP
port**, because a clip is hundreds of kilobytes. The client replays it as a
projector — recorded `PackedState` re-pointed onto the live entities, drawn by
the ordinary animation, nameplate, shadow and sword-effect systems — under a
**seven-movement camera edit**: a 4.5s **title card that closes a curtain over
the arena and the victory card with it** (wordmark, medal, flare, staggered
word slam, the byline, a **stat line** — "3 KILLS · 1,240 DMG · 2 DENIES ·
310 BLOCKED" — then a wipe), establish wide on the rule-of-thirds line, an
**orbit** that cranes in an arc around the fighter, push in to 1.8x, a whip pan
that overshoots and swings back, the roll with slow motion, a zoom punch on
each beat (scaled by what the beat was — a deny punches hardest) and a **coil**
that winds the zoom out in the 320ms before it, then an outro holding the last
frame. **The curtain is the whole difference between a title card and a
caption** — the first version faded words in over a playing replay and read as
a subtitle. The wordmark and the verdict words are generated PNGs, because
their condensed uppercase face exists on no platform by default.
`MATCH_OVER_LINGER_MS` is **44s** because the breathing, the card, the ceremony
and the podium share it. Measured with `scripts/potg-probe.ts` — no other
probe can see any of it, because they all stop reading at the frame it begins.
See [specs/play-of-the-game.md](specs/play-of-the-game.md).

**Bots are opt-in.** A room has none unless asked: `?bots=N` seats N to fight,
`?fill=N` keeps the room at N fighters with bots as ballast, and neither means
humans only — still up to sixteen of them. `?scoreLimit`/`?timeLimit` shorten a
match for a probe. All four are honoured only for the client that *creates* the
room. **`?screen=N` widens the arena to N 800px screens** (1–8) — the same
creator-only rule, with the follow camera capping at 12px/frame so scroll never
reads as camera jitter. See [specs/deathmatch.md](specs/deathmatch.md) and
[specs/arena.md](specs/arena.md).

**Bots play the whole game, in modules.** `EnemyBrain` is a coordinator over four
tactic modules (`characters/`): melee rhythms, the jump controller (scripted
double jumps for high ground), the ultimate (hold, aim a solved lob, release)
and team play. A team room splits each side into **vanguards** (blades, the cover
line) and **supports** (gun, kiting bounded at their own end screen) — and the
roles are **hero-aware**: the side's support is its most ranged kit, and a jeffs
support is a *smoke* support that keeps the sword for the last stand and smokes
a rushed vanguard. Jeffs' own brain is the executioner's: the sword is the
default at every range and the shotgun is a point-blank finisher (pulled on a
reeling foe, holstered after one blast), the blossom waits out a readied
knockdown and casts into its own smoke, and the smoke has three plays — the
blossom combo, the team save, the panic button. Measured complementary roles,
not mirror fighters. **A round never stalls because nobody made the press**: the
team module sums each side's combined HP every decision (`pushDecision`) and the
side ahead pushes — supports advance, hurt fighters trade, zoning rolls shrink —
while a toss-up hands the press to the round's coin `(roundNumber + team) % 2`
(one side per round, alternating — no shared random). **And the thirst hunts
picks**: a living foe at `THIRST_HP` with no other enemy within
`THIRST_ISOLATED_PX` and not smoke-concealed becomes "the enemy" for the whole
decision (perception swap in `EnemyBrain.perceptionFor`), and smoke really does
hide: both perceives answer `smokeHidesFrom` per viewer, so a concealed foe is
not shot, clustered, ulted or hunted. A future weapon is a new module, never
a new branch. The brain decides inside the same gaps the server's tick allows:
a client brain that kept deciding through an ultimate's cinematic freeze held
and released while no input could leave the client, so it is gated on the freeze
exactly like the fixed steps.

**Rooms are addressed, not matchmade.** `?room=<uuid>` joins that room; no
`?room=` makes a new one, and the client writes the id into the address bar so the
URL is the invitation. **Two tabs at the same URL are in two different rooms unless
that URL names one** — every multi-client script passes an explicit `room`, with a
fresh id per run so consecutive runs cannot collide. **Quick match is the one
discovery path, and it is still a link join**: `GET /rooms` lists the open rooms
(`GameRoom.isOpen` — a human in the room, a free seat, and not a probe room, a
training room, private, or one mid-ceremony), the menu joins the busiest by `?room=`, and
falls back to a `?bots=1` duel that is itself open for the next player. **A room
whose creator is `?ai=true` is a probe room, excluded from quick match for its
whole life** — a diagnostic mid-run does not want a stranger in the measurement.
**A room can be private (`?private=true`) or passworded (`?password=`, which
implies private): both are creator-only and stay out of quick match and any future
listing, and a locked room answers `room-locked` with a prompt for the key rather
than a seat.** The join screen's server browser lists the same `GET /rooms` (mode,
player count, screens, region, HTTP ping) with filters for search/mode/region
and sort by ping/players/mode — private and probe rooms never appear.
**A bot's name begins with `BOT · `** so who to remove is readable on the
nameplate, not just the scoreboard; a room with no humans in it is reaped.

**`?mapmaker=true` is the map maker** (root menu → Map maker): draw platforms,
drop spawns and decor, pick one of four themes (Waterfront, Castle, Meadow,
Snow — a palette over the same tiles plus a painted or procedural backdrop), check it
live, **Test vs bots** in the real game in a frame, then **Publish** a pull
request with an overview, play-test screenshots and a 20s clip (GitHub device
sign-in via the server relay when `GOLPE_GITHUB_CLIENT_ID` is set, a pasted
token, or Save into this checkout + `pnpm map:pr`). `?map=<id>` plays a map
from `maps/`; the Host form lists them. **Decor is a catalogue of 125 props**
in seven categories (windows, doors, birds, cats, torches, banners, trees,
balloons…), browsed in a drawer with search and recents, placed by each
prop's **attach rule** (stand / hang / wall / air) with a Stamp, Row or
Scatter brush; animated ones (flags, fire, birds) animate in the match.
**✨ Prettify** dresses a selected platform's top, face and underside in a
style (Windows, Birds, Greenery, Lights, Festive, Surprise me — seeded,
theme-aware, press again to re-roll), or the whole map at once. **Maps can
be vertical**: 1–4 rows of screens, grown upward, and the follow camera
scrolls vertically. See [specs/map-maker.md](specs/map-maker.md).

**`?training=true`** opens the training room: a scriptable practice dummy, a DOM
menu over the canvas, and `window.__training` for agents. No key toggles the
panel — it is a URL mode, and its header collapses it. See
[specs/training-room.md](specs/training-room.md).

**`?tutorial=true` is the guided course, and it is the training room with a
director in front of it.** It is offered twice and lives in one place: a
first-time browser gets it in a **dialog** (Skip / `Play <hero> Tutorial` /
Don't show this again, remembered in `localStorage`), and the button stays in the
root menu's *Your fighter* column under the hero picker — the course teaches
that kit, so it belongs where the kit is chosen. Cuphead's model: a **live
opponent** (the server's scriptable dummy, restaged per lesson — `slash` to
teach the guard, `jump` to teach anti-air, `counterAttack` for the graduation
fight), a short brief, and objectives that only complete when the simulation
agrees the move happened.
**A tutorial that simulated anything itself would teach a game nobody else is
playing**, so it stages, counts and reports — and never decides an outcome.
- **Every counter is a transition or a server decision, never a button press.**
  A press-counting tutorial ticks "you dashed" for a dash the simulation refused
  and congratulates a player for something that never happened on screen.
- **A delta needs its zero taken deliberately.** `training-state` and
  `item-charge` are both sent *on change*, so the first value a lesson saw was
  the one *after* the thing it was counting: the dragon's 30 damage became the
  baseline and "deal 20" read 0/20 forever, and the first item use of every
  lesson was free. Both are seeded at arm time now — the stats from
  `TrainingRoom.state()`, the charges from the HUD's per-snapshot count.
- **The content layer is data, and it is the campaign's.** `src/game/campaign/`
  — a `CampaignModule` of chapters of lessons, each lesson a stage
  (`TrainingConfigPatch`) plus pure objectives over one counter record. A
  campaign act is another module in the registry; nothing in the director, the
  overlay or the menu changes to add one.
- **Lesson ids are stable and hero-prefixed**, because progress is stored by id
  in `localStorage` and never on the wire.
- Measured by `scripts/tutorial-probe.ts`; `--play` finishes all sixty-two
  drills, which is the only way to catch an objective nobody can satisfy. See
  [specs/tutorial.md](specs/tutorial.md).

**You face the cursor**, except through a swing's startup and active frames and
while stunned; the gun fires along the same angle. See
[movement](specs/movement.md) and [melee](specs/melee.md).

Buttons are passed to the simulation raw — it does its own press-edge detection,
and edge-detecting in the scene too would desync client and server.

## Sound

Four music loops — the title theme plus one per hero — and one synthesized
SFX bank, mixed on three channels in the **Sound** menu (root menu *and* Esc
menu — one component, one store, one `localStorage`). See
[specs/audio.md](specs/audio.md) and
[`audio/README.md`](audio/README.md).

- **The music is edit-and-render, never hand-tuned in the browser.** The
  source is a set of MIDI files (one per theme) in `audio/midi/`;
  `scripts/make-audio.py` renders each through the manifest's soundfont
  (`MuseScore_General.sf3`, MIT) **per stem, then mixes and masters in code**
  (mix sheet in dB, bus compression, ≈ −20 LUFS target, ≤ −1 dBFS true
  peak) into `public/audio/*.wav`. Want a new drum sound or a different
  voice? Swap the soundfont or edit the MIDI — never the WAV. The manifest's
  instrument table tells you exactly which synth voices each track.
- **The loop's seam is a composed thing.** 16-bar arrangements: intro, A, B,
  a crest, and a dominant hand-off bar that the wrap resolves (see the
  manifest's structure rules). Fills sit on section boundaries, never on the
  wrap.
- **A match plays the local fighter's theme** — `?hero=` (or the Esc menu
  hero change) picks it, like the kit. The title theme belongs to the root
  menu.
- **Combat sounds detect state edges, exactly like the smoke reveal.**
  `Match.scrubAudioCues` reads `meleeAction`, ammo, reload, grounded, dash and
  tumble transitions from the same snapshots the renderer reads; server events
  supply the rest (hits, blocks, explosions, ultimates, rounds). Every
  world-positioned sound is distance-attenuated and panned — the mixer never
  skips the fight, it mixes it.
- **The SFX bank is art-tuned code** (`src/game/sound/sfx.ts`) — that is why
  `biome.json` scopes `noMagicNumbers` off for `src/game/sound/**`, the same
  scope `render/` gets for colours. A sound is a recipe, not numbers to name.
- **The audio loop is measured** by `scripts/audio-probe.ts` (context reaches
  running after a gesture, the title theme and the hero theme both latch, real
  combat sounds fire, the mixer write persists across reload). Load the
  `game-audio` skill before touching the soundtrack.
- **`?mute` in the URL starts the game silent** — presence is the signal,
  like a launch key, but it is deliberately not one, so `?mute=1` on the bare
  root URL still shows the menu. Every Playwright probe (except
  `audio-probe.ts`, which must *hear*) boots its pages with `&mute=1`, so a
  verification run never plays over whatever else the machine is doing; a
  one-off browser test can just add it to the URL. It applies at load and
  never writes back to `localStorage` — nothing a probe silences is
  persisted.

## Skills

Every skill lives in `.agents/skills/<name>/SKILL.md` and is loaded with
`skill({ name: "<name>" })`. Keep this list in sync — the `knowledge-sharpener`
skill verifies it.

- **`feedback-loop`** — Diagnosing physics jitter, network desync, projectile or
  combat bugs. The canonical test is online AI vs AI; the training probe is the
  scalpel for a single interaction.
- **`property-testing`** — fast-check in the unit suite: when a property beats an
  example, the `.prop` syntax, and the traps (NaN floats, `fc.option` nulls, the
  sanitise fallback, order-independent grouping).
- **`ai-art-pipeline`** — Making hero art with AI tools: when an asset needs 3D
  at all (most of a 2D game does not), Gemini boards, Tripo multi-view, the
  Blender MCP rig / toon look / clips, and the gates. How Anands was built.
- **`game-audio`** — The soundtrack: editing the MIDI source, the per-stem
  render/mix/master pipeline (LUFS targets, seam rules), retuning the SFX bank
  and the client engine, verified with the audio probe.
- **`herdr-dev-workspace`** — Starting, inspecting or stopping the dev servers in
  visible herdr panes instead of background processes.
- **`hud-design`** — The in-match HUD: the canvas/DOM split, the Chrono Trigger /
  Fire Emblem design language, the `hud-state` contract, container-unit sizing,
  damage feedback, and the gotchas that made the first HUD invisible.
- **`specs`** — Keeping `specs/` authoritative: read before implementing, update
  in the same commit as any behaviour change.
- **`ux-menu`** — The root menu and every pre-match screen: Norman's principles
  and Nielsen's heuristics applied, the URL-as-state model, the host/join
  nesting rules, and the menu probe.
- **`knowledge-sharpener`** — Run at the END of a substantial session: fold what
  was learned into the docs and skills, verify the indexes, and review the
  routine itself — the run is evidence about the routine, and step 6 fixes it in
  the same commit.
- **`tidying-up`** — A maintenance day: knip-driven dead-code removal, constants
  and single source of truth, the noMagicNumbers art/logic scoping, the
  performance verdicts (esbuild, no worker_threads, no SoA), and the docs pass.
  Ends with the online probes proving the cleanup changed nothing.

### Engine and architecture reference

- **`ecs-architecture`** — Adding an entity, component or system, and the
  boundary that keeps the simulation out of ECS.
- **`pixi-application`** — The Pixi app, async init, the ticker, React mounting,
  and the Vite dep-optimiser trap.
- **`pixi-scene-graph`** — Containers, anchors, draw order, layers and the camera.
- **`pixi-assets`** — Loading textures, slicing sheets, generating placeholder art.
- **`pixi-graphics`** — The v8 shape-then-style API, and when to bake to a texture.
- **`pixi-effects`** — Particles, blend modes, filters, screen shake, and why
  hitstop is unavailable here.
- **`pixi-text-and-ui`** — Text, HUD layers, and the canvas/DOM split.
- **`pixi-input`** — Keyboard and pointer input, world coordinates, and why edge
  detection belongs in the simulation.
