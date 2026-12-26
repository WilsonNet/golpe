# golpe

An online-first 2D hero shooter: GunZ: The Duel's K-Style, rebuilt in two
dimensions on a deterministic simulation shared by client and server. Every
fighter is a **hero** — a melee weapon, a ranged weapon, a unique ultimate and
an item (see [specs/heroes.md](specs/heroes.md)).

**This file is an index.** It holds only what every session needs (and stays
under 24,000 bytes so `agy` never truncates it); details live one link away.

## ████████████████████████████████████████████████████
## ██  THE FEEDBACK LOOP IS THE MOST IMPORTANT PART  ██
## ██  ALL FIXES MUST BE VERIFIED THROUGH MEASUREMENT ██
## ████████████████████████████████████████████████████

**Never guess at a fix. Measure, change, measure again** — and the second
measurement must move the metric you targeted.

**If there is no instrumentation to measure it, build the instrumentation.**
That is the first step of the loop, not a preliminary to it.

**Test online, in AI vs AI.** `tsx scripts/diagnose.ts --mode=online --runs=3`
is the canonical run. An offline PASS proves nothing about prediction,
reconciliation or projectiles, which is where the real bugs live.

**And test in a room full of AI.** `tsx scripts/deathmatch-probe.ts` plays
thirty-two AI fighters to a winner. A duel cannot see what only breaks at scale — snapshot
size, a quadratic hitbox pass, fighters joining mid-match, or a metric assuming
one opponent.

```
skill({ name: "feedback-loop" })    # the full workflow
```

## ████████████████████████████████████████████████████
## ██  NEVER PUSH TO `deploy` UNLESS EXPLICITLY ASKED  ██
## ████████████████████████████████████████████████████

**`deploy` is the public production branch.** Pushing to it triggers
`.github/workflows/deploy.yml`, rebuilding Docker images on the Oracle VM and
publishing to the world. **Only push to `deploy` when the user says so in that
request** — "deploy", "push to deploy", "ship it". Finishing a feature, merging to
`main`, or a green `pnpm run verify` is *not* permission. Work on `main` (or a
feature branch); when explicitly requested: `git push origin main:deploy`. See
[`deploy/oracle/README.md`](deploy/oracle/README.md).

## Where to look

| Question | File |
|---|---|
| What should the game *do*? | [`specs/`](specs/README.md) — source of truth |
| **Where do balance numbers live?** | [`src/tweakables/`](src/tweakables/README.md) — every tuning constant |
| Who are the heroes & kits? | [`specs/heroes.md`](specs/heroes.md) · [`specs/anands.md`](specs/anands.md) · [`specs/jeffs.md`](specs/jeffs.md) · [`specs/ibiriki.md`](specs/ibiriki.md) |
| How do heroes interact? | [`specs/interactions.md`](specs/interactions.md) — attributes, predicates, matchup tags |
| What are items & charges? | [`specs/items.md`](specs/items.md) |
| What should the menu do? | [`specs/menu.md`](specs/menu.md) — when it shows, URL-as-state |
| How does a new player learn? | [`specs/tutorial.md`](specs/tutorial.md) — guided course + campaign layer |
| **How to host LAN / pack?** | [`specs/lan.md`](specs/lan.md) · [`docs/running-the-game.md`](docs/running-the-game.md) |
| What happens at match end? | [`specs/play-of-the-game.md`](specs/play-of-the-game.md) — PotG reel, camera edit, podium |
| Soundtrack, MIDI & mixer? | [`specs/audio.md`](specs/audio.md) · [`audio/README.md`](audio/README.md) |
| Skyboxes & backgrounds? | [`specs/skybox.md`](specs/skybox.md) · [`art/skybox/README.md`](art/skybox/README.md) |
| Arena tilemaps & props? | [`specs/tilemap.md`](specs/tilemap.md) |
| **Map maker & publishing?** | [`specs/map-maker.md`](specs/map-maker.md) (`?mapmaker=true`) · [`maps/`](maps/README.md) |
| Regenerate platform art? | `.venv/bin/python scripts/tilesets/generate.py` → `public/assets/tilesets/`; [`scripts/tilesets/CONTRACT.md`](scripts/tilesets/CONTRACT.md) |
| **Add a decoration (prop)?** | Add to [`scripts/tilesets/props.py`](scripts/tilesets/props.py), run `generate.py` then `themes.py` (updates atlases + `src/game/maps/propCatalog.json`) |
| Rules & war stories? | [`docs/invariants.md`](docs/invariants.md) |
| Code layout & ownership? | [`docs/architecture.md`](docs/architecture.md) |
| How to measure anything? | [`docs/diagnostics.md`](docs/diagnostics.md) + `feedback-loop` skill |
| Unit tests & properties? | `property-testing` skill (`fast-check` `.prop` vs examples) |
| How to run the game? | [`docs/running-the-game.md`](docs/running-the-game.md) |
| **How does it deploy?** | [`deploy/oracle/README.md`](deploy/oracle/README.md) |
| **Anands' art brief?** | [`docs/anands-art.md`](docs/anands-art.md) |
| Edit/build hero art? | [`art/README.md`](art/README.md) |
| Slice raw art boards? | [`docs/sprite-slicer.md`](docs/sprite-slicer.md) (`?slicer=true`) |
| Multi-tool config & symlinks? | [`docs/agent-config.md`](docs/agent-config.md) |

**`specs/` is the source of truth for behaviour.** Code is volatile; English
intent survives. **Change behaviour, change the spec, in the same commit** —
including tuning constants. Specs: [movement](specs/movement.md) ·
[combat](specs/combat.md) · [melee](specs/melee.md) · [arena](specs/arena.md) ·
[deathmatch](specs/deathmatch.md) · [team deathmatch](specs/team-deathmatch.md) ·
[control points](specs/control-points.md) · [netcode](specs/netcode.md) ·
[controls](specs/controls.md) · [training room](specs/training-room.md) ·
[tutorial](specs/tutorial.md) · [ultimate](specs/ultimate.md) ·
[play of the game](specs/play-of-the-game.md).

## Tech Stack

PixiJS 8 (rendering) · miniplex (ECS, entity + render layer only) · React 19 (UI
overlay, **auto-memoised by the React Compiler**) · Vite 8 · TypeScript 7 strict
· Geckos.io (WebRTC) authoritative server · Vitest · Playwright.

**The React overlay is compiled, not hand-optimised.** `babel-plugin-react-compiler`
runs in both Vite configs via `@vitejs/plugin-react`'s `reactCompilerPreset` +
`@rolldown/plugin-babel`. Write plain components; do not hand-write
`useCallback`/`useMemo` for performance.
- **Never read an external store mid-render.** Snapshot the store into state
  (`useState(() => store.snapshot())` + resubscribe) and query the snapshot with
  a pure predicate (`isDefaultBindings`, `deckVisibleFor`), or the compiler
  freezes the first render.
- **Biome `useExhaustiveDependencies` on compiler-memoised closures:** suppress
  with a *single-line* parameterised comment directly above the deps line
  (`// biome-ignore lint/correctness/useExhaustiveDependencies(fn): ...`).

**Custom AABB physics in `src/game/simulation/`.** Pixi draws; it does not
simulate. Load `pixi-*` skills as needed.

**ECS stops at the entity and presentation layer.** Simulation stays plain data
and pure functions so rewind-and-replay is a three-line loop. Load
`ecs-architecture` before adding an entity, component or system.

## The rules that bite

One line each; war stories and full context live in [`docs/invariants.md`](docs/invariants.md).

- **One simulation.** `src/game/simulation/` never imports rendering, touches DOM,
  or reads wall-clock time; client and server run the same `tickPlayer`.
- **The LAN pack is a distribution, not a fork.** `lan/` calls `createGameServer`,
  serves `dist`, and owns no gameplay (`lan/architecture.test.ts`, `strictBuild`).
- **The hero kit is an argument to `tickPlayer`, never state.** Static per
  fighter in the snapshot; both sides pass `kitFor(hero)` into every tick/replay.
- **The hero is data; interactions are predicates over state and tags.** Zero
  `hero === "..."` branches in `simulation/` or `GameRoom` (`Interactions.test.ts`);
  matchup exceptions use move/ult tags ([specs/interactions.md](specs/interactions.md)).
- **The stance enum is the slot, not the weapon.** `"sword" | "gun"` means melee
  or ranged slot; the wire format stays hero-agnostic.
- **The moves table is global; the weapon names its moves.** Shared `MOVES`
  table; `MeleeWeaponDef` picks valid moves, block vs thrust, and charge.
- **Changing hero resets the ultimate meter.** Esc menu changes are reliable and
  queued for the next new life (respawn or round reset), never mid-fight.
- **Item charges are per-life, server-owned (`F`, no aim phase).** Reset on
  respawn/round reset. Trap `rootTimer` zeroes velocity/burst and discards
  buffered jumps (blocks thrust/shoryuken, not dragon thrust); friendly traps
  render faded.
- **Systems read the simulation and write only presentation.** Never mutate `body`
  outside `tickPlayer`.
- **`specs/` is the source of truth.** Update it in the same commit.
- **Draw from collider data**, and position sprites via `syncSpriteToBody`
  (bodies top-left, sprites centre-origin).
- **A platform's art is a skin over its collider.** `tilemapFromWorld` feeds both
  Waterfront 9-slice and flat blocks; `?sky=off` and `?tiles=flat` are
  independent. Live switch redraws only `stage.arena`.
- **A packed sheet's PNG loads by content hash** (`<hero>.png?v=<version>`, JSON
  uncached) so browser cache never mismatches atlas crops.
- **Sprite scale comes from `bodyH`, never cell size.** Cell centre equals
  collider centre; `make-hero-art.py` gates feet-on-floor and figure height.
- **Art that draws its own weapon gets no `MeleeFx` blade** (`sheetDrawsBlade`) —
  only the trail.
- **The server is the only judge of a hit** (bullet or sword); client predicts
  swing, never outcome.
- **Never simulate a tick the client did not send.** `input: null` in a snapshot
  means freeze that remote fighter too.
- **Input travels as the unacknowledged window, queued by seq.** Client step
  clock steers ±3% by server queue cushion (`q`). Test real links with
  `--netsim=40/10/2` ([specs/netcode.md](specs/netcode.md)).
- **Every fighter is simulated at the present instant.** Remotes carry last
  input forward and rewind on snapshots; rollback depth = pending local inputs.
- **Ping is a round trip on the game's data channel, never a `fetch`.**
- **Anything drawn from a non-simulation position is depenetrated first** (e.g.
  render smoother offsets).
- **The snapshot is the only authority on who is present.** `roster` only carries
  names; stale datagrams must not delete live fighters.
- **A metric about "the opponent" must pin which opponent.** Check
  `rollback.primarySwitches` before trusting `enemy_x`/`enemy_y`.
- **Add a field to `PlayerPosition` and `src/game/online/wire.ts` stops compiling**
  — deliberate exhaustiveness check.
- **Anything `server/` imports must be an explicit named export** (no `export *`
  or `export default` — see `simulation/Physics.ts`).
- **Never freeze frames on impact.** Hitstop desyncs; fake it in the renderer.
  Only the server-declared 1.1s ultimate cinematic freezes simulation.
- **The black hole's pull is an argument to `tickPlayer`**, gated by one
  predicate (`fieldAffects`).
- **A dragon cast is never zero ticks (`DRAGON_MIN_RIDE_MS` = 200ms)**, and
  thrust vs dragon keep separate one-hit-per-cast latches.
- **Friendly fire is one predicate everywhere:** `hostile()` in `simulation/Teams.ts`
  (`team: null` is hostile to all).
- **Freezetime discards intent; it never stops the simulation.** `freezeTimer` in
  `PlayerPosition` ticks on both sides.
- **Team is snapshot state, not roster state** (passed to `tickPlayer` for fields).
- **A TDM round ends by wipe-out only once both sides have had a fighter.**
- **A team tint blends, never replaces**, and the health bar is never tinted
  (combat colours encode frame data).
- **A combo link's hitstun is set by the gap to the next hitbox.** Chain links
  pierce melee iframes, and only chains do.
- **A landed hit must be visible on the victim** (no invisible disabled state).
- **Airborne knockdown is a debt (`knockdownPendingTimer`), not an instant effect.**
  Victim draws horizontal on hit; floor collects before `tickMelee`
  (`knockdownsPaidOnLanding`), jump cancels (`knockdownsRecovered` safe fall),
  or airborne follow-up spikes (`instaFalls`).
- **Untrusted maps enter only through `sanitizeTilemap`** (idempotent, ensures
  ≥2 floor spawns; server echoes sanitized `match.map`).
- **Map maker play-test is the real game in a frame (`?map=draft`).** Film uses
  `captureStream` → 800×600 canvas → `MediaRecorder`.
- **Props exist in one place: `scripts/tilesets/props.py`** using palette keys.
  `generate.py` writes atlases + `src/game/maps/propCatalog.json` (`dress.test.ts` checks).
- **Vertical maps are 1–4 screen rows (`MAX_MAP_ROWS = 4`); skyboxes lock to
  `max(0, cameraY)`.**
- **Changing gravity or jump velocity changes level reachability** and uppercut
  launch tuning.
- **A mode can change the map.** `?mode=5cp` rebuilds `buildControlWorld()`
  (`applyControlWorld`) rather than resizing the classic arena.
- **Anything that moves a fighter travels in the intent**, or reconciliation
  erases it.
- **AI vs AI cannot test aim.** Test mouse with `scripts/aim-probe.ts --dpr=2`
  and pad with `scripts/pad-probe.ts`.
- **Every physical input speaks one code alphabet** (`Keys`/`Mouse0`/`Pad0`); the
  **on-screen deck is the exception**, emitting actions straight to `actionDown`.
  DOM presses must gate `e.target === canvas`, and relative mouse filters
  `pointerType === "mouse"`.
- **The gamepad is polled once per frame in `Input.poll`**, deriving press edges
  against the previous frame.
- **The dummy is a server-side input source, never a simulation flag.**
- **A clean run is not a good run.** Verify non-zero activity counters
  (`arenaSummary`, `meleeSummary`), not just zero violations.
- **Play of the Game replay is a projector, never a simulation.** Records
  `PackedState`, world runs on footage clock, camera edit on wall time; server
  picks the play, announcement is a datagram, footage is `GET /potg/<roomId>`.
  Footage is one frame per tick with each fighter's hero and aim; the replay
  draws its own actors and hides the live ones.
- **The root URL is a menu; the menu is a URL generator (`online/launch.ts`).**
  Any launch key in the URL boots straight into the match (agents/shared links
  never click).

## Commands

**Probes are local and headless.** `scripts/browser.ts` uses local Chromium,
refuses non-loopback `GOLPE_URL`/`GOLPE_SERVER` unless `GOLPE_ALLOW_REMOTE_PROBES=1`.
Never route a probe through an MCP or remote browser.

```bash
pnpm run dev:herdr        # both servers in visible panes, waits for ports
pnpm run dev:herdr:logs   # read their output
pnpm run dev:herdr:down

pnpm run verify           # typecheck (client, server, lan, scripts, directory) + tests + build + knip
pnpm run lint             # biome across src/ server/ scripts/
pnpm run knip             # unused exports/files/dependencies
pnpm run check:protocol   # fail a wire change that forgot PROTOCOL_VERSION

git push origin main:deploy                      # PUBLIC DEPLOY — explicit request only
tsx scripts/diagnose.ts --mode=online --runs=3   # canonical duel (--screens=N, --ultCharge=100)
tsx scripts/deathmatch-probe.ts                  # 32 AI fighters to a winner (--screens=N)
tsx scripts/tdm-probe.ts                         # TDM wipe-out rounds (--ultCharge=100)
tsx scripts/cp-probe.ts                          # 5CP captures, forward spawns, overtime
tsx scripts/verify-modes.ts                      # smoke-check every mode
tsx scripts/next-match-probe.ts                  # a vote and a host pick change the match, same players
```

Full probe list (training, tutorial, ibiriki, aim, pad, deck, controls, menu,
movelist, potg, potg-fidelity, trap, audio, smoke, scale, sky, readability, tiles, logo, mapmaker, decor,
art, ping, connection, dash, screens, LAN): [`docs/diagnostics.md`](docs/diagnostics.md).
LAN pack (`pnpm run lan:package`), asset/audio/map generators, and URL flags:
[`docs/running-the-game.md`](docs/running-the-game.md).

- **Ports:** Vite **8084**, Geckos **9208**, directory **9308** (multi-region;
  [`docs/regions.md`](docs/regions.md)). LAN pack serves client + game on **TCP
  9208** and pins ICE to **UDP 9208**.
- **`pnpm run typecheck` checks all five tsconfigs** (`tsconfig.json`,
  `tsconfig.server.json`, `tsconfig.lan.json`, `tsconfig.scripts.json`,
  `tsconfig.directory.json`). Bare `tsc` misses server/LAN/scripts/directory.
- **Restart the game server after editing** `server/`, `lan/`,
  `src/game/simulation/`, `src/game/characters/`, `src/game/training/`, or
  `src/game/online/wire.ts` (`tsx` does not hot-reload).
- **Dead dev panes can leave zombie servers on `:9208`.** `dev:herdr` can report
  `ready :9208` while a new server exits with `EADDRINUSE` — check
  `tsx scripts/dev-herdr.ts logs server`. **Never `pkill -f "tsx server/index.ts"`**
  (matches its own shell mid-chain) and **never background servers with `&`**
  (load `herdr-dev-workspace`).

## Controls & Reference

- **Defaults (sword default):** **A/D** move · **Space** jump/double-jump ·
  **double-tap A/D** dash/tumble · **LMB** melee (hold = Massive / Sunder) ·
  **Shift** block / thrust · **W** uppercut / shoryuken · **F** item · **Q/E**
  stance · **R** ultimate (hold to aim, release to cast) · **P** AI vs AI ·
  **Tab** scoreboard · **Esc** menu. All rebindable (`localStorage`); face the
  cursor (except swing startup/active/stun); pass raw buttons to simulation.
- **Ranged & reload:** finite `magazinesPerLife` (`tweakables/ranged.ts`); clip
  weapons reload full mag or lose progress on abort/switch; shotgun loads shell
  by shell; `ammo`/`reserveRounds`/`reloadTimer` are server-ticked. See
  [specs/combat.md](specs/combat.md).
- **Aiming & mobile deck:** Mouse (world cursor) or Controller (Contra d-pad/left
  stick + 360° right stick/relative mouse with 900ms ease-back); mobile uses a
  two-thumb deck + optional sword aim assist. See [specs/controls.md](specs/controls.md).
- **Heroes, items, modes & end-of-match:** Lia, Anands, Jeffs, Ibiriki (`bloodlust`,
  throwing axes, Sunder, Rupture); `?mode=tdm`, `?mode=5cp`, `?screen=N`,
  `?bots=N`, `?fill=N`, `?ai=true` (skips name prompt), `?training=true`,
  `?tutorial=true`, `?mapmaker=true`, `?private=true`/`?password=`,
  `?waiting=true` (opt-in lobby — `specs/waiting-room.md`). A room changes mode
  and map between matches (host pick or crowd vote): `GameRoom.applyMatch`, so
  never cache `mode`/`map`/`world` across a match. See `specs/`
  linked in **Where to look**.
- **Graphics & audio:** `?sky=off` and `?tiles=flat` are independent; theme
  panoramas fall back to procedural `ThemeSky`. Audio is MIDI-first
  (`scripts/make-audio.py`); `?mute` starts silent without bypassing the menu or
  writing `localStorage`. See [specs/skybox.md](specs/skybox.md) & [specs/audio.md](specs/audio.md).

## Skills

Skills live in `.agents/skills/<name>/SKILL.md` (discovered natively by `agy`
and OpenCode; symlinked at `.claude/skills` for Claude Code). Load with
`skill({ name: "<name>" })` or by reading `SKILL.md`. Keep this list in sync
and `AGENTS.md` under 24,000 bytes (`knowledge-sharpener` checks both).

- **`feedback-loop`** — Diagnosing physics jitter, network desync, projectile or combat bugs (online AI vs AI + training probe).
- **`property-testing`** — fast-check in the unit suite: `.prop` syntax, arbitraries, and traps.
- **`ai-art-pipeline`** — Making hero art with AI tools: Gemini boards, Tripo multi-view, Blender MCP rig/toon/clips.
- **`game-audio`** — MIDI-first soundtrack, per-stem render/mix/master pipeline, SFX bank, mixer, and `audio-probe.ts`.
- **`herdr-dev-workspace`** — Starting, inspecting, or stopping dev servers in visible herdr panes.
- **`hud-design`** — In-match DOM HUD, Chrono Trigger / Fire Emblem aesthetic, `hud-state`, container units.
- **`specs`** — Keeping `specs/` authoritative: read before implementing, update in the same commit.
- **`ux-menu`** — Root menu and pre-match screens: Norman/Nielsen principles, URL-as-state, host/join flows, `menu-probe.ts`.
- **`knowledge-sharpener`** — End-of-session knowledge upkeep: update docs/specs/skills, verify skill index, symlinks, and 24 KB cap.
- **`tidying-up`** — Maintenance pass: `knip` dead code, constants/DRY, `noMagicNumbers` scoping, perf, docs leanness.

### Engine and architecture reference

- **`ecs-architecture`** — Adding entities, components, or systems while keeping simulation out of ECS.
- **`pixi-application`** — PixiJS v8 `Application`, async init, ticker, React mounting, Vite dep-optimiser trap.
- **`pixi-scene-graph`** — Containers, sprites, anchors, draw order, layers, and camera.
- **`pixi-assets`** — Loading textures, spritesheets, slicing strips, generating placeholder art.
- **`pixi-graphics`** — PixiJS v8 shape-then-style vector API and baking textures.
- **`pixi-effects`** — Pooled particles, blend modes, filters, screen shake, and why hitstop is unavailable.
- **`pixi-text-and-ui`** — Text, BitmapText, HTMLText, and the canvas/DOM split.
- **`pixi-input`** — Keyboard/pointer input, world coordinates, and simulation-side edge detection.
