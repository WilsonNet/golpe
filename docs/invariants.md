# Invariants

**Every rule here was written by a real bug.** Breaking one reintroduces a defect
that took measurement to find, so each entry states the rule *and* what happened
without it — the war story is the part that makes the rule stick.

This file is engineering rules. For what the game is *supposed to do*, see
[`specs/`](../specs/README.md); numbers live there and in the code, not here.

## The simulation

- **One simulation.** `src/game/simulation/` must never import a rendering
  engine, touch the DOM, or read wall-clock time. Client and server run the
  *same* `tickPlayer`; any divergence becomes rubber-banding. It survived a whole
  engine swap untouched, which is the clearest evidence the boundary is real.
- **ECS stops at the entity and presentation layer.** Systems read simulation
  state and write only presentation. A system that wrote back into `body` would
  be changing authoritative state outside `tickPlayer`, and the two sides would
  immediately disagree. See the `ecs-architecture` skill.
- **Bodies are top-left, sprites are centre-origin.** Always position sprites via
  `syncSpriteToBody`. Assigning body coordinates straight to a sprite draws it
  half a body off — and the bug presents as "collision feels slightly wrong",
  which sends you looking in the wrong file.
- **The renderer must exist exactly once.** Pixi registers renderers and
  environment adapters in a global registry at import time, so two module
  instances kill the app on boot with `Extension type environment already has a
  handler`. Vite's dep optimiser will split it happily; `optimizeDeps.include`
  and `resolve.dedupe` both name `pixi.js` to stop that.
- **Only one game instance may boot.** Startup is async and React StrictMode
  mounts twice, so two `Match` instances race and both install the
  `window.__gameState` hooks — the winner is not necessarily the survivor. The
  diagnostic then reads a destroyed match and reports a fight frozen at 100 HP
  with no opponent. `GameCanvas` serialises boots through one promise chain.
- **Draw from the collider data.** `ArenaRenderer.drawArena` derives every
  platform sprite from `platforms`. Hand-placing sprites is how visuals and
  colliders silently disagreed — a 400px image for a 100px collider, so players
  appeared to walk through solid ground and stand on thin air.
- **No arena gap narrower than `PLAYER_WIDTH`.** Enforced by a test via
  `narrowGaps()`. A 30px gap under an overhang once pinned the AI in a 36px
  pocket for an entire match: invisible on screen, fatal to the fight.
- **Changing gravity or jump velocity changes level reachability.** The curve is
  designed jump-first — pick the height a jump must clear, then solve for
  velocity. Every ledge sits within `JUMP_HEIGHT_PX` of the one below. Re-check
  `Arena.ts` and the reachability tests. It also retunes combat: the uppercut's
  launch is chosen relative to the jump.
- **Jump is edge-triggered.** `tickPlayer` starts a jump only on a press edge
  (`up && !jumpHeld`). Anything driving it must release between jumps — that is
  why `EnemyBrain` holds jump for 240ms then forces a 60ms release. Emitting
  `jump` on scattered single frames only ever produces a minimum-height hop.
- **Collision is sub-stepped at 12px**, so nothing tunnels even at dash speed
  (1000 px/s) or at 20fps. Contact flags are valid whether or not the actor is
  grounded; gating side collision on `!grounded` once let a walking player pass
  through every platform.

## The server boundary

**Anything `server/` reaches through must be an explicit named export.** Two
separate traps, one root cause: the server's module boundary does not preserve
the shapes you expect, and `tsc` cannot see either failure because the *types*
are perfectly fine.

- A **default export** resolves to the *module namespace object*. `typeof
  EnemyBrain` was `object` with keys `AIState,default`, so `new EnemyBrain()`
  threw "not a constructor" inside a native geckos callback and killed the
  process.
- **`export *` resolves to nothing, silently.** `Physics.ts` re-exported
  `./Melee` with a star and `server/physics.ts` re-exports `Physics`; every
  explicitly-named symbol arrived and every starred one vanished, with no
  resolution error — just `SyntaxError: does not provide an export named
  'applyMeleeResult'` on boot.
- **knip goes blind at the same boundary.** A `server/physics.ts` `export *`
  is untraceable, so *every* name behind it reports as an unused export —
  which is the whole reason the explicit re-export block in `Physics.ts` is
  load-bearing. When knip flags a line of that block, trace the name
  (`npx knip --trace-export <name>`) and check `server/GameRoom.ts`'s
  `./physics.js` import before deleting anything.

To debug this class of bug, write a `.mts` probe that imports each layer of the
chain and diffs `Object.keys`. It localises the break in one run.

**A re-export is not an import.** `Physics.ts` re-exports `meleePhase` from
`Melee.js` for the server's benefit, and that line creates *no local binding* —
using `meleePhase` inside `Physics.ts` is a plain "cannot find name". Import what
the module itself uses, separately from what it re-exports (aliasing, e.g.
`meleePhase as meleePhaseOf`, keeps the two apart and readable).

**`tsx` does not hot-reload, and `src/game/training/` counts as server code.**
Restart after touching `server/`, `src/game/simulation/`, `src/game/characters/`
or `src/game/training/` — all four are inside `tsconfig.server.json`. A stale
server is a genuinely confusing failure because the *client* reloads: a training
scenario read its new spawn positions back from its own config and then measured
the fighters standing at the old ones, with nothing in the report to say why.

**`server/` must stay inside `tsc`.** For a long time it was not: `tsconfig.json`
included only `src`, so the authoritative half of the game was never
typechecked. It grew a real bug behind that gap — `botInput` read `foe.facingDir`
after facing moved into `PlayerPosition`, so `playerFacingDirection` was
`undefined`, `undefined * n` was `NaN`, every `playerFacesMe` test was false, and
**the server's bots could never evade**. Nothing failed, nothing logged; the bots
were simply worse. `pnpm run typecheck` now covers both projects.

## Combat authority

- **One source of bullets.** `combat/BulletSystem` (offline) or the server
  (online). Nothing else may spawn a ranged sprite — the fighter classes used to,
  producing projectiles nothing simulated, which froze on screen forever.
- **The server is the only judge of a melee hit.** The client predicts the swing
  *state machine* so it draws on the press frame; it never decides that it
  connected. Damage, stun, launch and knockback are applied server-side in
  `GameRoom.resolveMeleeHits`.
- **Stun and launch are ordinary simulation fields.** That is why a stunned
  prediction converges with no special case: the client rewinds into the stun and
  replays inputs the simulation discards on both sides.
- **Impacts are events, not state.** The snapshot carries `melee[]` for effects
  only; a dropped datagram costs a spark, never a consequence.
- **Never freeze frames on impact.** Hitstop is the standard way to sell a heavy
  hit and it is unavailable here — pausing one side desyncs it. `MeleeFx` fakes
  it with camera shake and a sprite scale punch, purely in the renderer.
- **A fighter sprite's scale is per-hero, and every writer of it must know.**
  Sheets stopped being one size the day Anands' board-cut art landed
  (`SHEET_CELLS` in `render/assets.ts`, drawn at `sheetScale`), and the impact
  punch found the trap: it latched its resting scale from the hero the fighter
  *spawned* as, so a bot that spawned as the host's hero but was really another
  rendered at the wrong size until the end of the match. The resting scale must
  follow the hero latch (see `MeleeFx.updateFighter`), and the dragon ride's
  own scale must not be clobbered by the punch either.
- **The ultimate's cinematic is the one legal freeze, and it is legal because it
  is the opposite of hitstop.** Hitstop is a *local* decision one client makes
  about an impact it drew. The cinematic is the **server** declaring a range of
  ticks in which nobody — server included — advances anything: it consumes no
  input, marks every fighter's snapshot `input` as `null`, and a client that sees
  it stops running fixed steps at all. Each client freezes when the message
  reaches it and unfreezes when the next one does, so its lead over the server is
  identical on both sides of the event and the inputs already in flight simply
  wait in the queue. Nothing is dropped, so nothing diverges. A freeze that any
  client decides for itself is still forbidden. See
  [`specs/ultimate.md`](../specs/ultimate.md).

## The ultimate

Full rules in [`specs/ultimate.md`](../specs/ultimate.md).

- **The black hole's pull is an argument to `tickPlayer`, never something applied
  on top of it.** Anything that moves a fighter from outside the simulation is
  erased by the next reconciliation — the same lesson the dash taught. Both sides
  pass the room's field in, so a caught fighter's own client predicts the drag
  and reconciles to ~0px.
- **The friendly-fire rule is one predicate, `fieldAffects`.** Nothing compares
  ids itself. `tickPlayer` never learns whose hole it is; the caller hands it
  `null` for the caster. A team mode is a change to that one function.
- **Presentation must ask the simulation where the field reaches.** The renderer
  sizes the horizon ring from `SINGULARITY_RADIUS` and derives its victim list
  from `singularityGrip`, because an effect whose visible edge is not its real
  one is the most confusing thing a field ability can do.
- **The local fighter's entity key is `"local"`, not its server id.** Anything
  that asks a question the *server* also asks must translate first — the
  friendly-fire test did not, and the caster's own client drew them being torn
  apart inside their own hole.
- **Ult charge is not in `PlayerPosition`.** It is paid out of damage, which only
  the server sees, and the simulation never reads it — so it travels beside `hp`
  in the snapshot rather than on the replay path.
- **A sweeping latch is owned by one move, not by one fighter.** The thrust's and
  the dragon's "one hit per cast" latches used to share one map keyed by the
  attacking fighter, and each resolver cleared the entry whenever the fighter was
  *not* doing its own move — so the thrust pass deleted the dragon's latch on the
  very tick it was created, and the dragon's one-hit rule silently became one hit
  per tick. The knockback the dragon applies keeps the victim drifting inside the
  swept box, so the multi-hit was not a blip: a dig into the floor shredded
  fighters at 30 damage a tick. It was invisible because the probe row asserted
  `>= 30` damage, which a per-tick shredder satisfies — the row now asserts the
  exact number and event count.
- **An obstacle cannot end a ride on the launch tick it produced.** A grounded
  rider releasing into the floor is already touching it: the first tick's contact
  ended the dragon thrust instantly, the ride was zero ticks long, and a spent
  ultimate read as "the dragon never fired" — common, because the cursor naturally
  rests near the feet. The ride commits `DRAGON_MIN_RIDE_MS` (200ms, two strip
  cells: the lunge and the first flight frame) before an obstacle may claim it,
  in `tickPlayer`, so both sides dig in and stop together.

## Items

Full rules in [`specs/items.md`](../specs/items.md).

- **Item charges are a per-life resource, server-owned.** A use spends one charge
  on the press edge — there is no aim phase, unlike the ultimate's hold-release —
  and the charge count travels in the snapshot beside `ult`. The client never
  predicts a throw or a placement; it learns of them from the snapshot, exactly
  like bullets.
- **The trap's root is in `PlayerPosition`; the trap's consequences are not.**
  `rootTimer` is set by the shared `tickPlayer` on both sides — the caller hands
  it the room's traps already filtered by `trapFor`, so a caught fighter's own
  client reels and reconciles to ~0px, exactly like the black hole's pull. The
  catch also zeroes the victim's velocity and burst state on that same shared
  tick, so a dash, tumble or lunge caught mid-flight stops dead and predicts so.
  The trap's destruction, the damage, the burst and the "ROOTED!" caption are
  the server's alone.
- **A trap is single-use.** Nothing can destroy it before it springs, but the
  server removes it from the world the tick it catches somebody — so a trap in
  the snapshot is armed, and there is no spent state on the wire. That is what
  makes the friendly fade readable: your own and your team's traps are drawn at
  a fraction of opacity, because a trap you never need to worry about should
  not be doing the worrying for you.
- **A trap cannot catch its owner or a teammate.** `trapFor` is the same
  friendly-fire predicate (`hostile`) every weapon asks, so the trap cannot
  disagree with the sword about who is on your side.
- **Dying is the price of the next use.** A respawn grants the full kit again and
  takes the dead fighter's traps off the floor with them — otherwise a player
  would stack a fresh three on top of the three that just got them killed.

## Hero interactions

Full rules in [`specs/interactions.md`](../specs/interactions.md).

- **The hero is data; an interaction is a predicate over declared attributes —
  never a hero-id branch.** The simulation and `GameRoom` contain no
  `hero === "anands"`, no `case "jeffs"`, and the guard
  (`simulation/Interactions.test.ts`) greps for exactly that and fails naming
  the file and line. The near-miss was the trap fix: "the trap counters the
  thrust but not the dragon" reads as two hero cases, and the pair that almost
  shipped was `if (hero === "anands")`. It shipped as a predicate instead —
  `startMove` refuses moves whose def carries the body while `rootTimer` runs,
  and the ride is exempt because a ride is not a move. The exemption falling
  out of the classification is the whole system: a pairwise matrix is the
  O(n²) trap where adding a hero means editing every hero already in the game.
- **A matchup exception is data on the participants, never a second `if`.** If a
  rule genuinely applies to one pair only, it is a declared tag on the move or
  ultimate (or the one tagged exception table `specs/interactions.md` names) —
  so the rule reads generically even when one combination sets it. The shipped
  games agree: Dota 2's abilities declare behaviors and modifiers declare
  states, and interactions are comparisons of those declarations at runtime.
- **Per-hero branches belong to presentation, not to truth.** The HUD, the
  menu, the cinematic and the AI's animation choices may switch on hero; the
  deterministic simulation and the server's authority layer may not — those
  are the two places a branch would be the first cell of the matrix and the
  first thing to drift across the wire.

## Sword combat

Full frame data and rationale in [`specs/melee.md`](../specs/melee.md); the table
lives in `simulation/Melee.ts` and nowhere else.

**One asymmetry carries the whole design: a slash can be cancelled, a heavy move
cannot.** Cancelling a slash into a block is the butterfly; refusing to cancel the
Massive Strike and the uppercut is what makes them punishable, and therefore what
stops the butterfly being the only option.

- **A reaction window must be wider than the snapshot interval.** Blocking is
  specified as a *read*, so slash startup (75ms) is set by the 20Hz network, not
  by feel: at 55ms the defender learned of the swing too late to ever guard it,
  and three measured matches raised 19 guards while intercepting nothing.
  `BLOCK_STARTUP_MS` is 0 for the same reason — and anything under ~17ms would
  round away at 60Hz while still reading like a real cost. **Changing the
  snapshot rate retunes this.**
- **Facing lives in the simulation and follows aim, not feet.** The melee hitbox
  is built from it, so both sides must agree. Driving it from the walk direction
  meant a fighter standing still could never turn, and two who had crossed stayed
  back-to-back forever.
- **Facing is locked for a swing's startup and active frames only.** That is the
  window where the direction is a promise — a steerable live hitbox is an
  unreadable one. Locking the whole move made a player holding the attack button
  ignore the cursor for 332ms at a time; freeing recovery cut the worst case to
  154ms, both measured by `scripts/aim-probe.ts`.
- **Backstab needs a full body width of separation.** Fighters do not collide
  with each other, so in a scramble the bodies overlap and facing is locked
  mid-swing. Deciding "behind" from a few pixels made the backstab the default
  outcome (11 backstabs to 1 clean hit) and, since a backstab ignores the guard,
  silently disabled blocking entirely.
- **You cannot guard and swing at once**, or the butterfly would be strictly free
  rather than merely safe.
- **A slash is the first link of a three-hit ground chain**, and every rule about
  it is load-bearing. A link is available the moment the previous one enters
  recovery; a link's hitstun is set by the gap to the next link's hitbox, not by
  feel; links 2 and 3 pierce melee invulnerability because 180ms of iframes would
  otherwise swallow a combo that lands every 160ms; **the chain requires both
  feet on the floor**, or the butterfly's jump-in becomes three guaranteed hits;
  and **any cancel — block or stance switch — drops the chain**, so the next press
  is link 1 again. A cancel that kept the chain made every butterfly cycle advance
  the combo, which handed the safe loop the uncancellable finisher on its third
  guard.
- **The finisher's recovery equals its knockdown minus its active frames.** Both
  fighters come out of a landed combo on the same tick — that neutral is what pays
  for the finisher being uncancellable, and `Melee.test.ts` asserts the identity
  rather than trusting the two numbers to stay in step.
- **A knockdown the victim is airborne for is a debt in the state, not a choice
  made by the renderer.** The uppercut both launches (−700 px/s, a jump's own height) and knocks down,
  and on the tick of the hit those two point in opposite directions: a knockdown
  forces `KNOCKDOWN_SLAM_VY` downward and a launch *is* the upward impulse, so
  paying both at once ate the arc whole (`vy` measured 0, "dummy never rose").
  The hit therefore arms `knockdownPendingTimer` and `tickPlayer` collects it on
  the next tick whose feet are on the floor — as simulation state on the wire,
  because a knockdown applied on top of predicted state is erased by the next
  reconciliation exactly like a dash or the black hole's pull.
  **Collected *before* `tickMelee`, not after the collision**: the first version
  paid the debt at the end of the landing tick and left the victim lying on the
  floor still holding the guard they had out on the way down, which is precisely
  the "down but not stunned" contradiction `illegalActions` was written to catch —
  and it caught it, 4 flags in the first online training run. Paying it at the top
  makes the arrival indistinguishable from any other stun that landed between
  ticks, so the stun gate remains the one place that knows what a stun takes away.
  **The debt has three endings and all three are measured**: the floor pays it
  (`knockdownsPaidOnLanding`), a jump pressed on the way down cancels it
  (`knockdownsRecovered` — the safe fall, gated on `vy >= 0` so the rise is the
  launch's), or an airborne attacker's swing spikes it (`instaFalls` — the Insta
  Fall, which applies the knockdown immediately so the safe fall has nothing left
  to cancel). The accounting `armed = paid + recovered + insta-falled` is the
  invariant: a run's `knockdowns` total reads identically whether the victim was
  spiked out of the air or put down on the landing, and only one of those is the
  move as specified. The victim is **drawn horizontal from the hit tick** — the
  debt *is* "on your back in the air" — because a state nobody can see is a state
  that does not exist.
- **The horizontal half of a launch is helpless, not free air control.** While
  `knockdownPendingTimer > 0` the fighter is rooted: no walking, air steering,
  dashing, wall jumping or air jumping. The safe fall is the one input that gets
  through, and only on the way down (`vy >= 0`). The anti-air's hitstun covers
  just the first 260ms of the rise, so this root is what keeps the rest of the
  arc the punish the move paid for — without it a held direction steered the
  horizontal body out of the knockdown it was owed.
- **A landed hit must be visible on the fighter that took it.** Hitstun with no
  sprite for it read as nothing happening for a whole LAN playtest. The disabled
  and knocked-down poses are generated from the character strip at boot, so they
  cannot drift from the art they are standing in for.
- **Every guard that stops a sword attack is a guard break.** There is no
  rewardless "blocked" tier — a slash, a chain link or the massive's own swing
  on a raised guard incapacitates the *attacker* for a full second and arms the
  defender a Massive. That is what makes the unblockables (uppercut, the blast
  behind the swing, the bomb overhead) the designed answers to a turtle.
- **The massive's swing is blockable; the blast is not.** The swing's hitbox
  reaches exactly to the slam point (`MASSIVE_SLAM_OFFSET_PX` in front), so a
  defender *in* the path can read it; the blast that follows front and back of
  the slam point stuns through a guard. Geometry is the whole move: move the
  slam point and both the block window and the back-massive's reach move with
  it.
- **The charge is a hold state with delivery tools, not a lock.** `CHARGE_LOCK_MS`
  roots only the walk, and only after the slash's own cancel options have passed
  — a butterfly tap must never root. Block, dash and double jump survive the
  hold; a release before 2.5s, a hit, a stance switch and an ult cast all spend it.
- **A bomb's blast is derived from replayable state; only the damage is
  server-side.** `plungeOriginY` rides the wire, so both sides compute the same
  fall height, the same stuck duration, and the same blast placement —
  prediction plants the bomber and the server prices the blast against the same
  numbers. The stuck itself is a simulation timer that any melee hit clears;
  bullets cannot.
- **A plunge is a flag, not a move.** It has no hitbox and no phase table — it is
  a physics state (pinned `vy` at `PLUNGE_SPEED`, no gravity) that ends at floor
  contact. Making it a `meleeAction` would have broken the frame-data invariants
  (no move may outlive its declared duration) for a fall whose duration is
  dynamic.
- **AI reactions must be able to interrupt.** `EnemyBrain` plays melee as scripted
  rhythms of presses and releases, because inputs are edge-triggered and holding a
  button does nothing. A rhythm that ran to completion left the bot deaf for up to
  ~950ms — longer than any window it was supposed to react inside.

## Rendered art

**A sprite's draw scale is the collider over the sheet's *body* height, never
its cell height.** `sheetScale` used `PLAYER_HEIGHT / cell.h`, which is right
only while a cell *is* the body. Lia's Blender cells are padded to whatever her
raised sword needs (146x166 around a 96px body), so the old formula would have
drawn her at 48/166 — every longer blade a smaller fighter. The packed JSON
names `bodyH`; the cell's centre is the collider's centre because the render
camera is centred there.

**A pose that lowers the body must plant the feet.** The first render's crouch
poses moved the rig's root down and sank the soles 4-5px through the floor
line; nothing in-game would ever have reported it. `lia_build.py` now solves the
lowest sole onto z=0 for every grounded pose, and `make-hero-art.py` measures
feet-on-floor and figure height on each render and refuses to ship on drift.

**Art that draws its weapon gets no stand-in blade.** `MeleeFx` draws a
placeholder sword for strip heroes; over Lia's rendered sword it was a second,
bigger one, out of step with the hand. `sheetDrawsBlade` (a packed sheet with a
`slash` clip) hides it; the trail stays, because the trail is the hitbox's read.

**A baked effect texture must carry the renderer's resolution, not 1.**
`renderer.extract.canvas` returns **device** pixels (frame x resolution), while
a `CanvasSource` defaults to resolution 1 — so on a 2x/3x display every
generated effect was drawn `devicePixelRatio` times its world size. The HE
grenade became a beach ball and the sword's arc a white slab on a phone, while
the PNG sheets, which carry their own resolution, stayed correct. `bakeShared`
passes `rendered.source.resolution` into the source;
`render/bakedTexture.test.ts` pins the 1x and 3x bakes to one logical size.

**Never give a baked canvas to a `CanvasSource`; use `bakeShared`.** Pixi's
`CanvasSource` re-derives the canvas size as `width / resolution * resolution`.
At a display scale of 4/3 that is 115.9999 for a 116px canvas, so it "corrects"
the width, and writing a canvas's width erases it. Up to five effects at a time
(the smoke, the blade, the shards) were blank at 8 of 20 common scales, with
the right alpha and tint on every sprite, and nothing noticed: every probe ran at 1x or
2x, where the division is exact. `scripts/scale-probe.ts` counts the ink at
twenty scales. A player who says "invisible" may mean it literally: ask for
their `devicePixelRatio` before touching a colour.

**A theme-owned panorama must fall back to its procedural sky, not to a boot
failure.** The Castle and Snow themes load
`assets/skybox/<theme>/manifest.json` (`preloadThemeSkybox`, `loadedThemeSkybox`,
passed as the `Skybox` constructor's third argument) beside the player's global
Waterfront choice; `loadedThemeSkybox` returning `null` means `createBackdrop`
draws the old `ThemeSky` silhouette, and `?sky=off` still wins. The same
applies to a probe boot with no asset server: a missing art package costs the
parallax, not the match. The four image layers keep the Waterfront factors
(0.015 / 0.06 / 0.18 / 0.5) with Castle/Snow's `near` layer as a low
parapet/snowbank above the arena floor; a fixed foreground mass must never live
in a parallax layer, because the wrap carries it through the fight band (see
`scripts/skybox/castle/NOTES.md` and `scripts/skybox/snow/NOTES.md`).

**Atmospheric perspective is a container filter, not a per-sprite blur.**
`SkyboxItemDef.depth` (0/1/2) batches actors into one filtered container per
distance bucket (`Skybox.depthParent`), so each step gets more blur and less
saturation without a render target per actor. `SkyboxItemDef.filtered` keeps a
loop in the background container even when it has a `loops` group; the Snow
slope skiers use it so they receive the same grade as the piste patch each frame
carries. Do not mark crisp people (rescue, campers) as `filtered`.

**A timed background event is not a loop.** The Frostpeak avalanche lives in
`manifest.timed.events` (`firstMs` 40000, `repeatMs` 75000, `durationMs`
9000): `Skybox` owns two sprites for it, samples the strip frames across the
duration and hides it outside the window. It is skipped by the ordinary strip
list, so it has no `items` and no permanent `loops`/`ambient` actor. The debug
hook reports `timed: { events, active }`; the manifest test pins the late
first occurrence and the repeat period.

## Input and aim

- **Convert the cursor against the logical view, never `canvas.width`.** Under
  `autoDensity` the canvas backing store is the logical size times the device
  pixel ratio, so on a 2x display dividing by it doubled every cursor position:
  aim ran up to 162° wrong and bullets left in a direction nobody pointed at.
  `app.screen` is the logical rectangle; the camera scroll is added on top,
  because the pointer is a screen fact and body centres are world facts.
- **Store the pointer normalised and resolve it on read.** Converting on the
  pointer event freezes the world position at whatever the view and camera were
  when the mouse last twitched — a cursor held still while the camera moves is
  still aiming somewhere.
- **Aim is invisible to the AI-vs-AI loop.** The brains hand the simulation an
  angle and never touch a cursor, so `diagnose.ts` cannot fail on any of the
  above. `scripts/aim-probe.ts` drives a real mouse, and it must be run at
  `--dpr=2` — every backing-store bug is invisible at 1.
- **The simulation is handed an angle with no provenance.** A mouse points at a
  place; a controller gives a direction; a thumb gives a vector. All three become
  one number in `PlayerIntent`, which is the only reason a player can switch
  aiming scheme in the middle of a match without desyncing anything. The day the
  simulation branches on *how* the angle was made is the day it can disagree with
  the server about it.
- **One code alphabet across the physical devices.** Keys are
  `KeyboardEvent.code`, the mouse is `Mouse0`, a pad is `Pad0`/`PadUp`. An action
  asks "is any of my codes held" and gets one answer. Give a device its own code
  path and it silently stops being rebindable — which is exactly the state the
  mouse was in before block moved to Shift. **The on-screen deck is the
  deliberate exception**: a painted control is already a binding, so it sends
  actions and joins at `actionDown` (see the deck bullets below).
- **The gamepad is polled, so its press edges must be derived.** There are no
  button events in the Gamepad API. `Input.poll` diffs this frame's held set
  against the previous one; without that, holding a direction is a fresh press
  sixty times a second and reads as a dash.
- **Poll before anything reads the aim.** `Input.poll` also advances the handover
  from the fine stick back to the Contra aim by one frame. Called after the intent
  is built, it spends a frame of the hold window on input that has not arrived —
  invisible at 60Hz and a stutter in the aim at 20.
- **A virtual stick must rotate at the rim, not clamp.** Accumulating mouse
  deltas and clamping the magnitude looks correct and is not: from "aiming right",
  strokes straight up give 45°, 63°, 71° and never reach the ceiling. Splitting
  the delta into radial and tangential parts and rotating by the tangential
  component reaches vertical in two strokes and carries on round. Prior art:
  Steam Input's *Mouse Joystick*, and Flick Stick's rotation along the gate.
- **A virtual stick must recentre when it is let go.** A stick that resumed from
  where it was abandoned answers the same flick with a different angle every time.
- **The Contra aim is analog when the source is, and eight when it is not.** A
  physical left stick hands its raw deflection to `setContra`, so a push at 30°
  aims at 30°; only the d-pad and the arrow keys — which can feed nothing but
  {-1, 0, 1} — resolve to exactly eight. The *movement* codes stay quantised
  either way, so there is still one code path and one dash gesture; the analog
  stick just gains the angles in between. The deck's left hand is a one-axis
  rocker, so it feeds the same fallback and a swordfighter faces the way it
  walks; the gun and the throwables aim from the button that fires them.
- **Near-vertical aim sets `face: 0`.** `cos(-90°)` is a positive floating-point
  crumb, so without a dead band a fighter aiming at the ceiling snaps to facing
  right — and facing decides which side a guard covers. With an analog stick,
  vertical is exactly where a player holds a stick to wait, so the dead band is a
  place players sit rather than an accident of the cursor.
- **The suspend rule covers every device.** `input-suspended` has to release the
  gamepad and the on-screen deck as well as the keyboard. A held trigger behind an
  open dialog keeps blocking and has nothing that will ever deliver its release.
- **A window-level `pointerdown` is not "the player clicked the game".** The
  listener has to be on `window` so a drag that starts on the canvas keeps being
  tracked when it leaves — but button 0 is `Mouse0`, and `Mouse0` is attack, so
  *every tap anywhere on the page swung the sword*. Invisible until the page grew
  DOM the player is meant to press: with the on-screen deck, Jump jumped **and
  slashed**, the stance pills slashed, and so did the menu button. Gate the press
  on `e.target === canvas`; leave the *release* ungated, because deleting a code
  that was never added is free and a drag must always be able to end.
  `preventDefault` in the other handler is not a fix — it stops the browser's
  default, not another listener on the same event.
- **`movementX`/`movementY` are populated for touch pointers too.** The relative
  virtual stick exists for a trackpad, and without a `pointerType === "mouse"`
  filter every thumb sliding across the move pad drove it: holding *left* while
  dragging *right* aimed right, 180° from what the thumb was pressing. A
  touchscreen already has an absolute aim drag for that layer.
- **A probe that drives touch UI with `page.mouse` is measuring the wrong
  device.** Playwright's mouse reports `pointerType: "mouse"` even inside a
  `hasTouch` context, so it cannot see a bug in anything that branches on that
  field — and both touch bugs above passed a green probe until it was rewritten
  onto CDP `Input.dispatchTouchEvent`.
- **A gesture test needs the press and the travel to disagree.** A tap at the
  centre of a button agrees with a drag from the centre, and an absolute model
  and a relative one give the same answer; only a press *off* centre separates
  them. The deck probe's off-centre gun and item taps are the current case: the
  same thumb position must not become an aim.
- **The aim needs to be drawn when there is no cursor to look at.** A mouse
  player's cursor is the reticle; a controller has none, and facing is one bit —
  so the Contra aim and 360° of fine aim all collapsed into "left or
  right", with the fine layer's whole purpose (aiming away from where you run)
  being exactly the case facing cannot show. Draw it from the **drawn** position
  like the nameplates, or the beam detaches from its fighter by however much the
  render smoother is hiding.
- **One thumb, one hold.** The deck's split is by hand, not by console
  convention: the left thumb moves and defends, the right wields and aims. The
  old deck gave one thumb aim, slash, jump, block, uppercut and item, which made
  the butterfly (guard + slash at 6Hz), a charged Massive + jump (the plunge
  bomb), charge + guard and retreat-fire *physically impossible*. Guard belongs
  on the left, opposite the weapon; dash belongs on the left because dash-slash
  must not take the weapon thumb off the weapon.
- **The deck speaks actions, not pad codes.** A painted control is already a
  binding — the button that says Guard *is* the guard. Emitting `Pad6` meant a
  rebind of block to `Pad1` silently turned the deck's Guard into the ultimate
  and left guard unreachable. The deck joins at `actionDown`, beside the AI
  brain's intents; physical devices keep the code alphabet.
- **A tap jump is a half-hop unless the deck latches it.** The simulation cuts a
  jump on release, and a 70-100ms phone tap produced 76px of a 136px jump. The
  deck holds the jump action for 320ms after the thumb leaves — short of the
  389ms apex — so a tap is ~93% of a full jump (127px measured). The latch is a
  floor: a short hop is not available from a tap.
- **A second jump tap inside the latch is a double jump, not a no-op.** The
  latch keeps the action down, so a re-press has to *flush* the pending release
  and re-press a couple of fixed steps later. A false/true in the same JS task
  is one held button, and a held jump is not a double jump.
- **A control that changes stance must release what it was holding.** Gun stance
  disables Guard and Uppercut; a native disabled button can swallow its own
  pointerup, leaving the code down forever. The deck releases both on the
  stance change and remounts its controls whenever input is suspended.
- **The gun's trigger is its aim, and the drag starts where the thumb lands.**
  A press-drag on the weapon button in gun stance fires and aims at once; the
  fine layer wins immediately, because a touch drag is a fresh vector rather
  than a physical stick already in the hand. Measuring from the button's centre
  made a thumb landing near an edge an arbitrary aim — the item tap threw at the
  floor, the ultimate at the sky. A tap is zero displacement and uses the
  facing. This is what lets a two-thumb player run left and shoot right.
- **One aim channel, one owner — and one per press.** A gun drag, an item throw
  and an ultimate cast all write the same absolute aim, and the item/ultimate
  clear it on a timer. Without an owner, the ultimate's release timer wiped a
  gun drag that started 100ms later; with one owner per *control* rather than
  per *press*, a second item press's drag was wiped by the first press's pulse.
  Each press takes a fresh token; a timed null only clears its own.
- **A cancelled touch is not a release.** The ultimate casts on the server's
  release edge, so an OS `pointercancel` that emitted `ultimate: false` spent a
  minute of charge. The deck keeps the server's hold and the button armed; the
  next press/release casts. (An item's cancel simply drops the throw.)
- **A button that is drawn must be a fingertip.** No deck target below 44px —
  including the first-run coach's *Got it* — no two hit areas overlapping, the
  weapon button 96px+, the move pad 120x130+, and every cluster inside the
  safe-area insets. The old face cluster had a 38px item overlapping Jump by
  6px, so a jump tap could spend a grenade.
- **A first-run card must not sit on the controls.** The coach was a 360x135
  card at the bottom centre with `pointer-events: auto`; on a 568x320 it covered
  the movement rocker, so a new player's first 14 seconds were unplayable. It is
  a top toast now, `pointer-events: none` except its button, two/three stacked
  lines, and it leaves on the first deliberate touch.
- **The deck is an overlay, not a layout.** The 4:3 canvas keeps the page; the
  hands float over the bottom corners, and the middle of the arena stays clear.
  In portrait the canvas belongs at the top and the thumbs at the bottom, not a
  plastic slab half-way up the phone with the bottom sixth empty.
- **A hand that hides the fighter gets out of the way.** A one-screen room has
  no camera scroll, so a fighter at the edge stands under the move pad or the
  kit column. `HudState.playerScreenX/Y` drives a fade of that hand to just under half;
  the buttons stay hit-testable and return when the feet move. An opaque hand
  over the player's own feet is a lost exchange that no button size fixes.
- **A menu button that opens on pointerdown opens the page underneath.** The
  compatibility click after `touchend` lands on whatever mounted under the
  finger; in portrait that was Heroes, so the only way off the deck went to the
  wrong page. Open a tick after `pointerup` — `click` alone is not synthesised
  while another thumb holds a button — and suspend/remount the deck with the
  menu.

## Projectiles

A bullet flies at constant velocity, with no gravity and no collision response,
so its position is a closed-form function of time. That makes every technique
used for players wrong for bullets.

- **Dead-reckon, never interpolate.** Interpolation renders a bullet 150ms in the
  past — latency added to the thing that most needs to feel sharp.
- **Anchor once, then fly off the local clock.** Re-deriving position from the
  newest snapshot each frame looks right but is a sawtooth: every arriving
  snapshot moves the extrapolation base, giving a jump forward every 50ms and a
  stall between (measured: `maxStepRatio` 3.79, 5 jumps + 6 stalls per 8s).
- **Key sprites by bullet id.** The server `splice`s dead bullets, so a sprite
  indexed by array position jumps to an entirely different bullet mid-flight.
- **Occlusion is permanent.** When an extrapolated bullet reaches geometry the
  server has already destroyed it; retire the sprite for good. Letting it reappear
  past the platform made bullets blink and register as jumps.

Verified: `teleportFrames` 0, `frozenFrames` 0, `maxPathDeviationPx` 0,
`maxStepRatio` ~1.2 (1.0 ideal), `avgStepCv` ~0.05.

## Netcode

- **Input sequencing.** Every fixed step the client sends `{seq, ...intent}`. The
  server echoes `lastSeq` with the full `PlayerPosition`. `PlayerInput` extends
  `PlayerIntent` so a field added to the simulation cannot be left out of the
  packet.
- **Reconciliation is rewind + replay**, not a blend. `PredictedPlayer.reconcile`
  drops acknowledged inputs, rewinds to the authoritative state, and replays the
  rest. Because the sim is deterministic, a correct prediction replays to exactly
  where it already was — measured error **0.00px**. The old 15% blind lerp left a
  permanent ~14px standing error.
- **Never simulate a tick the client did not send.** When the server's input queue
  starves it freezes that player for up to `MAX_STARVED_TICKS` (6) rather than
  repeating input. Each invented tick is a permanent error the client cannot
  replay away (~8px per tick while falling, ~24px per snapshot).
- **The server keeps the whole `PlayerPosition`.** It used to rebuild it each tick
  with `wallTouch: "none", wallJumpTimer: 0`, so the server could never wall jump
  while the client could.
- **Remote fighters are rolled back, never interpolated.** They carry their last
  known input forward, are simulated on the client's own fixed step, and are
  rewound to the authoritative state and re-simulated on every snapshot. The old
  150ms interpolation delay was smooth and correct and drew every swing too late
  to react to — which in a game about reading a swing is the only thing that
  mattered. This also retired the split where position came from the interpolator
  and combat state came from the snapshot: one simulated state, one clock, and the
  two can no longer disagree.
- **Rollback depth is the local player's pending input count**, not a latency
  estimate. The server reported its state at seq *N* and the client holds *N+1..N+k*,
  so advancing remotes by *k* puts every fighter on one tick by construction.
  Capped at 9 ticks (150ms).
- **A snapshot's `input: null` means the server froze that fighter.** Reproduce
  the freeze. Inventing a tick of motion for it is the same mistake as the server
  inventing one, and costs the same permanent error.
- **Anything drawn from a position the simulation did not produce is
  depenetrated first** (`legaliseDrawn`). The render smoother offsets a sprite off
  its body deliberately, and that offset can put it inside a ledge the body never
  touched. The interpolator needed this for the same reason; forgetting it while
  replacing the interpolator turned zero jitter into six collision penetrations in
  one run.
- **The snapshot is the only authority on who is present.** `roster` supplies
  names and nothing else. Presence taken from the roster let a stale, unordered
  datagram delete a fighter the newest snapshot contained — destroying its entity
  and sprite, rebuilding them a frame later, and discarding its prediction. It
  showed up as `rollback.primarySwitches` counting more changes than anybody had
  joined or left, which is the only reason it was found.
- **A metric about "the opponent" must pin which opponent.** Thirty-two fighters
  means "the first remote" is a choice, and deriving it per call from a list that
  gets rebuilt made the subject change between frames. `enemy_x`/`enemy_y` compare
  this frame to the last, so they reported the gap between two fighters standing in
  different parts of the arena as 45-75px of jitter from a fighter that had not
  moved. The metric was wrong, not the netcode — and every fix aimed at the netcode
  would have been aimed at nothing.
- **The snapshot is serialized once per room, not once per client.** Geckos'
  `channel.emit` JSON-stringifies per channel; a 32-human room was doing 32
  identical full-snapshot serializations every 50ms. `GameRoom.broadcastState`
  builds `{"state":...}` once and raw-emits the same string to every channel; the
  client parser delivers the identical `state` event, so the wire format did not
  change. `pnpm run bench:party` keeps this measured (`serializeMBps`).
- **Every playable world can seat a full room.** The classic screen carries 39
  spawn points for 32 slots, 5CP modules carry 17 for a 16-fighter side, and
  `spawnCandidates()` deterministically tops up authored/custom maps from their
  platform tops. Otherwise greedy farthest-from-everyone spawn selection repeats
  a point once the list runs out and the depenetrator shoves bodies side by side
  on tick one. The per-fighter trap filter is cached per snapshot; rebuilding it
  for every remote on every 60Hz step was 240k array allocations a second at 32.
- **A room of bots still has a human seat.** `isOpen` tests `humanCount <
  MAX_PLAYERS`, not `!isFull`, because an arriving human evicts a bot. Conversely
  a disconnect before `join` cancels the join-grace timer, so a closed socket
  cannot become a phantom human the reaper never collects; a human leaving a
  `?fill=N` room refills the bot seat up to the room's target.
- **Judge a state machine's frame data against the authoritative state, never a
  predicted one.** The melee tracker asks whether a move honoured the MOVES table,
  which is only answerable about the state machine that *is* authoritative — a
  prediction being wrong is what prediction is. Once remote fighters became
  predicted, feeding the tracker their predicted state made a mispredicted uppercut
  read as an uncancellable move ending 500ms early, and reported correct netcode as
  a frame data violation. `DiagnosticSample.enemyState` is the snapshot's state;
  `DiagnosticSample.enemy` is the drawn position. The split is load-bearing.
- **A server-granted Massive is consumed by throwing it.** A guard break the client had
  not been told about arms a Massive server-side; the client predicts a plain slash
  on release, the replay lands on a Massive, and `massiveReady` is *already spent*.
  A reason check that only looks for the flag being newly set finds nothing and
  calls it an unexplained desync. Landing on a Massive the client did not know it
  had is the same event, one tick later — both spellings must be excused.
- **Wire packing is proved, not trusted.** `STATE_FIELDS` is asserted at compile
  time to cover every key of `PlayerPosition`, and a test replays 30 ticks from
  both a state and its round trip and requires them identical. A round-trip test
  alone is not enough: a fresh `createPlayerState` has every timer at zero and
  survives a packer that forgot half the fields.
- **Respawns are announced, not inferred — but an announcement can lose a race.**
  The server broadcasts `respawn { id }` for one fighter or `round-reset` for the
  arena, and the client drops that fighter's prediction outright; smoothing across
  a respawn drew the remote sliding through the arena.
  What that announcement cannot be trusted to do is *arrive first*: it is a
  datagram, and the snapshot carrying the respawned state races it. Melee
  tracking relied on it alone, so when the snapshot won it observed a fighter
  caught mid-Massive with the move gone, no stun and no invulnerability — which
  is indistinguishable from an uncancellable move ending 400ms early, and was
  reported as one in roughly one canonical run in five. Anything that must
  survive a respawn should also derive it from a fact the client can see: a
  correction past `RESPAWN_CORRECTION_PX` (100px) is the same event and cannot be
  dropped or reordered.
- **Instrumentation that captures a detail and never passes it is worse than
  none.** `ReconcileResult.meleeDivergence` was built to make a rare desync
  diagnosable, and the call site passed three of the four arguments — so the
  `[DESYNC]` log could only ever print nothing, and the metric it was meant to
  explain went unexplained for as long as it existed.

## The deathmatch

Full detail in [specs/deathmatch.md](../specs/deathmatch.md); these are the ways
thirty-two fighters breaks things two never could.

- **Death is a stun, not a flag.** A killed fighter gets
  `stunTimer = RESPAWN_DELAY_MS`. Stun already discards intent identically on both
  sides, already replays correctly through reconciliation, and is already the one
  legitimate way state changes without the client predicting it. A `dead` field in
  `PlayerPosition` would have needed all three built again.
- **Respawn one fighter, not the arena.** Resetting thirty-two fighters because one
  of them lost a duel is precisely what a deathmatch is not. The whole-arena reset
  survives for a new match and for the training room, which still runs rounds
  because a scenario is the unit of measurement there.
- **The standings tie-break chain must be total** — frags, deaths, name, id.
  Anything less leaves the order dependent on iteration order, which differs
  between the server's `Map` and a client's rebuild, so two clients would draw two
  different podiums from identical data. One pure `rankScores` both sides call.
- **A bot is a scoreboard row like anyone else.** It has a generated, unique name,
  it gives up its seat to a human (`rebalanceBots` works in both directions), and
  it targets the nearest living opponent. Filling up without evicting left a
  leftover bot in a room asked for two fighters, so a test that wanted a clean duel
  silently measured a three-way fight.
- **Bots are opt-in, and zero is a real target.** A room has none unless asked,
  and `rebalanceBots(0)` must not clamp up to one — that would quietly seat a bot in
  every humans-only room. An empty room is fully served, predicted and reconciled,
  and it is the only way to measure the local fighter's aim without a bot closing to
  melee range and eating the measurement; half the aim probe's runs used to fail for
  reasons that had nothing to do with aim.
- **A count assertion must be exact.** `>=` passes a room that seated a bot nobody
  asked for, which is precisely the regression worth catching once bots are opt-in.
- **A fighter is transient, so its sprites must be destroyed.** Thirty-two slots on
  a server that runs for hours means churn; three leaked effect sprites per departure
  is a leak nobody finds. `MeleeFx.forget` exists for that.
- **`fighter.side` was `"local" | "remote"` and was also the effects key.** At
  thirty-two that means every remote fighter's swing trail, guard and impact punch
  land on one shared set of sprites. Fighters are keyed by the id the server scores
  them under.
- **A melee event carries its victim.** Deriving it from
  `attackerId === myId` was correct in a duel and wrong the instant a third fighter
  existed: every hit between two other players punched the local fighter's sprite.

## The waiting room

Full detail in [specs/waiting-room.md](../specs/waiting-room.md). An opt-in lobby
(`?waiting=true`, creator-only) holds a room in `phase: "waiting"` until its host
starts the match.

- **Waiting is a phase, not a second simulation mode.** `GameRoom.fixedTick`
  returns after advancing the tick counter while `phase === "waiting"`; no input
  is consumed, nothing moves, and the match clock and Play of the Game recorder
  do not advance. Snapshots still broadcast at 20Hz so the lobby sees names,
  heroes, readiness and rule edits. On the client `OnlineSession.waiting` makes
  `Match.updateOnline` drain its accumulator and run zero fixed steps, the same
  rule as the ultimate's cinematic freeze.
- **Only the host/admin edits the rules or starts the match, and only while
  waiting.** `room-config` and `start-match` from anyone else (or in a live
  room) are ignored server-side. The server clamps every field and broadcasts a
  reliable full `RoomConfigMsg`; the same object rides the `match` message.
- **A rule edit rebuilds geometry on both sides through one function.**
  `GameRoom.applyRoomConfig` rebuilds the world for a mode/map/width change,
  reassigns sides when the mode changes, resets spawns and rebalances bots;
  clients apply the config through `Match.applyRoomGeometry`, so a joiner who
  arrived before the edit predicts against the same arena as one who arrived
  after it.
- **Names, heroes and ready flags are server state while waiting.** Renames are
  sanitised, 16-character capped and de-duplicated (other players only) before
  the roster echoes; hero picks apply immediately while waiting instead of being
  queued for the next life; ready flags exist only in the waiting phase and are
  information for the host, never a gate on starting.
- **Waiting rooms are gathered by link, not discovered.** `GameRoom.isOpen`
  still requires `phase === "live"`, so `/rooms` and quick match never route a
  stranger into someone's lobby. The room link (shown in the lobby with Copy)
  remains the whole invitation.

## Play of the Game

Full detail in [specs/play-of-the-game.md](../specs/play-of-the-game.md). These
are the ways an end-of-match cinematic breaks a game that is still running
underneath it.

- **The replay is a projector, never a simulation.** It draws recorded
  `PackedState` and calls `tickPlayer` exactly zero times. Re-simulating from
  recorded inputs was the obvious alternative and is the wrong one: it needs the
  exact server tick alignment, and the first floating-point difference has the
  replay diverging from the match it is a replay of.
- **The footage is the broadcast.** Frames are built from the `GameSnapshot` the
  room already composed, so the reel and the room can never show two different
  fights — and a field added to `PlayerPosition` reaches both at once. A parallel
  recording of the server's internal state would have drifted the first time
  anybody added a timer.
- **The live match keeps running underneath, and the replay is the last writer.**
  It re-points entities *after* `updateOnline` has pointed them at prediction, so
  the moment it stops running the live bindings are back with no restore step to
  forget. The session never stops predicting, reconciling or sending input.
- **A hidden fighter's plate, shadow and sword must be hidden too.** Hiding a
  sprite leaves the entity in every archetype query, so `nameplateSystem`,
  `shadowSystem` and `meleeFxSystem` all skip invisible fighters now — the first
  version left health bars floating over empty arena and swing trails coming from
  nobody.
- **A cut is made when the play closes, not when the match ends.** By the end of
  a match the footage of a play from four minutes ago is long gone from the ring
  buffer, and keeping the whole match to avoid that would be tens of megabytes
  per room.
- **The recorder's clock is not the match clock.** `matchElapsedMs` stops during
  a team round's freezetime and cooldown, and footage stamped with a clock that
  stands still is footage the replay cannot sample — hundreds of frames would
  share one timestamp. `potgClockMs` is monotonic and counts every tick,
  including the ones the ultimate's cinematic froze, so a cast replays as the
  held beat it actually was.
- **The replay owns its actors; it never borrows live fighters.** It used to
  re-point the live entities at recorded bodies, and the live update put the
  hero, the aim and the animation clock of *now* back every frame: a player who
  had changed hero was filmed as the wrong character with the wrong weapon. The
  clip records hero and aim per frame, and live fighters are hidden.
- **Footage is per tick, not per broadcast.** Interpolating a 20Hz recording
  smooths positions and nothing else: swings stood still on 81% of full-speed
  frames. `scripts/potg-fidelity-probe.ts` measures it.
- **Beats are moments, not events.** A frag emits one `kill` plus a modifier for
  each thing notable about it, all at one timestamp; the clip dedupes them, or a
  single kill would be slowed and shaken six times.
- **A beat's shake is counted, not time-windowed.** Slow motion holds a beat
  inside its own window for a dozen frames, and a re-triggered shake is a rattle
  instead of an impact.
- **The camera may never go wider than the world.** This game's arena is exactly
  one viewport tall, so the director's 0.82x establishing shot would draw a
  656x492 world inside an 800x600 canvas and frame the ceremony with a border of
  void. The replay floors the zoom at the fit.
- **`Stage.cameraX` divides the zoom back out.** The diagnostic compares it frame
  to frame; a getter reading the raw container position would report a cinematic
  push-in as several hundred pixels of camera jitter.
- **The podium is deferred, not cancelled.** `match-over` and the announcement
  arrive in the same breath, and `MATCH_OVER_LINGER_MS` has grown with the
  ending — 15s → 28s → 44s — to hold the breathing, the victory card, the reel
  and the podium; leaving it would have started a new match underneath a replay
  of the last one. The announcement waits in line behind the card: the client
  parks it until the victory window closes, so the reel can never cut the
  verdict short.
- **The breathing is what makes the verdict a verdict.** The first version cut
  from the winning blow straight to a full-screen card, and it read as an
  interruption of the fight. The arena holds for `VICTORY_BREATHING_MS` before
  the victory card lands, paced by the client's game loop — a timer would keep
  ticking inside a tab that has stalled the loop that draws it.
- **A title card must own the screen before it can hand it over.** The first
  version faded a title in over an already-playing replay and it read as a
  subtitle on footage, not as an event. The `curtain` reaching 1 — nothing else
  on screen — is the difference, and the probe asserts it: a caption satisfies
  every other metric in the snapshot.
- **The letterbox bars and the curtain are one pair of elements.** Two would
  have been two things to keep in step, and the reveal falls out for free: the
  halves open from meeting in the middle to being the 8% bars the rest of the
  ceremony is framed by. Their gold inner edges and glows are scaled by the
  curtain, or two lit edges meeting in the middle draw a rule straight through
  the wordmark.
- **The card's entrance is CSS keyframes, and only the card's.** Everything else
  is driven by the director because it runs against footage at a variable speed;
  the intro is the one movement with a fixed length, exactly like the ultimate's
  1100ms cutscene. `Director.test.ts` asserts the card's animation budget fits
  inside the intro with the wipe still to come — a card still in flight when the
  curtain opens is the one way this looks broken without anything throwing.
- **An absolutely positioned child of a grid or flex container takes its
  *static* position.** The flare was placed at its grid cell rather than the
  middle of the card, and the light sweep sized itself to the gap between two
  words and rendered as a grey block over "OF". `inset` on both, and `margin:
  auto` rather than a centring transform for anything that also animates one.
- **A tie between plays is kept by the earlier one.** Any other rule makes the
  winner depend on the order plays happen to close in, and two identical matches
  would produce two different cinematics.

## Teams

Full detail in [specs/team-deathmatch.md](../specs/team-deathmatch.md). These are
the ways a *side* breaks things a free-for-all could not.

- **Friendly fire is one predicate, `hostile(a, b)`, and every weapon asks it.**
  Swords, bullets, the grenade's contact test, the black hole's `fieldAffects`,
  and `damage()` as the backstop. A weapon that compared teams itself would be a
  weapon that disagreed with the sword the day the rule changed, and in a team
  game that bug loses the round for you rather than glitching.
- **`team: null` is hostile to everything, including another `null`.** That is
  not a quirk, it is the design: every fighter in a free-for-all carries `null`,
  so FFA falls out of the team rules with no `mode === "ffa"` test anywhere in
  the damage path. Deleting that property means branching every weapon.
- **A team is authoritative in the snapshot, beside `hp`.** Teams are an
  argument to `tickPlayer`: the client applies the black hole's friendly-fire
  rule for every fighter it predicts, and replays it on every reconciliation.
  The roster now *mirrors* `team` (plus `admin`/`creator`) so the Esc menu's
  Room panel can show who is on which side without waiting for the next
  snapshot, but the simulation never reads the roster's copy — a 2s heartbeat
  that was dropped would otherwise leave a client dragging its own side into a
  hole the server is not pulling them into, with nothing in any metric to
  explain it.
- **The hole carries its caster's side, copied from the grenade.** Looked up per
  fighter instead, a caster who left the room mid-flight would leave a hole that
  had forgotten whose side it was on and started eating its own team.
- **A round cannot end until both sides have somebody seated.** A room with one
  fighter in it otherwise "wipes" the empty side sixty times a second and wins
  the match before the second player has finished connecting. `roundResult`
  checks seats before it checks the living.
- **Both sides falling on the same tick is a draw, not a win for whoever the
  iteration reached first.** A black hole makes simultaneous elimination
  ordinary, and crediting it by `Map` order would be a score that differs between
  a replay and the run.
- **A teammate does not consume anything.** A blade passes through without
  spending `hitLatch`, a bullet flies on unconsumed, a grenade does not detonate.
  Consuming them was the obvious implementation and makes a firing line
  impossible, a corridor a queue, and the ultimate a way to lose the round.
- **A bot is never told about a teammate.** `nearestFoe` filters them out, so
  friendly fire is not a decision `EnemyBrain` declines to make — it is a
  situation the brain cannot perceive. The brain gained no team concept at all.
- **Never *auto*-reassign a side mid-match.** Balance only by where the *next*
  joiner goes; the server moving somebody across hands the round they are in to
  the other side. A *player* may still switch sides any time via the Esc menu's
  Room panel — that is a deliberate, visible teleport to the new spawn, not a
  silent balance. And evict bots from the **larger** side, or every arriving
  human is seated beside the bot that just left and the room drifts 9v7.
- **Only the creator and their admins may add or remove bots mid-match.** The
  roster carries `admin`/`creator` so every client can show who can; the server
  enforces the same rule on the `bots` channel, and a leaving creator passes the
  crown to the next human so the room never ends up admin-less.
- **A team tint blends toward the side's colour; it never replaces it.** Every
  combat colour in this game is frame data — white is the first slash, amber the
  finisher, cyan the uppercut, violet the ultimate. Painted flat you would know
  whose swing it was and no longer what it was. And the **health bar is never
  tinted**: it is the one reading that must be understood without a second
  thought.
- **Additive particles over a bright sky wash any tint toward white.** The same
  thing that forced the ultimate's aura to be painted rather than added. A blend
  that reads as clearly blue in isolation reads as white at 50% on this
  background, which is why the impact strengths are 0.62 and 0.8 rather than the
  half they started at.
- **Freezetime is a timer in `PlayerPosition`, not a stopped simulation.** Four
  seconds of the ultimate's cinematic mechanism would park four seconds of every
  client's input in the server's queue — that freeze is safe at 1.1s and nothing
  like safe at four; discarding the intent inside `tickPlayer`
  costs nothing and is replayed and rolled back like every other timer, so a
  client predicts the tick the round goes live instead of lurching a frame after
  being told. It is deliberately **not** a stun: a stun is drawn as one, and ten
  seconds of the staggered pose would say the whole team had just been hit.
- **Pause the clock, never the win condition.** The team match clock stops during
  freezetime and the cooldown — otherwise fifteen rounds of countdown decide the
  match — but returning early from the whole of `tickMatchClock` meant a deciding
  wipe went unread for five seconds, the arena reset, and the scoreboard counted
  a round nobody played.
- **A wipe that ends the match resets nothing.** The podium belongs over the
  arena as it was left.
- **The cast shadow is drawn from `world.platforms`,** like the arena itself, and
  sits a couple of pixels *below* the surface it lands on — an ellipse centred
  exactly on the line puts half of itself in the air off the front of a ledge and
  reads as a floating disc.

## Control points

Full detail in [specs/control-points.md](../specs/control-points.md). This is the
first mode whose *map* is part of its rules, and the first with a score that is
not made of kills.

- **A mode can change the map, not just its width.** `?mode=5cp` plays
  `buildControlWorld()` — five screens, a capture pad on each — and a client
  seated by link rebuilds *that*, not the classic arena resized. The seated
  message once carried only `screens`; a control client rebuilt the classic
  tiles at five screens and predicted collisions against geometry the server
  did not have. `applyControlWorld` is the fix, and the rule is general: the
  mode is the map's shape, the width is only one of its parameters.
- **The lock rule is one predicate, `unlockedFor`.** A point is open to a team
  when the point between it and that team's base is already theirs. Every 5CP
  lock behaviour falls out of that one sentence — the middle open to both at
  the start, the next enemy point opening after a capture, at most two points
  open at once, and no back-cap past the front line. A second lock written
  anywhere else is a second answer to "can they take that", and the first
  disagreement is a point captured through a closed pad.
- **Ownership is snapshot state, never roster state**, for the same reason team
  is: the roster has a 2s heartbeat, and a lost one must not move the front
  line — or the spawn screen a whole side respawns on.
- **The capture tick reads the simulation and writes only control state.**
  Presence is `onPad` against a living body; nothing about a pad pushes,
  blocks or heals anybody. A capture resolved inside a `tickPlayer`-adjacent
  path would be authoritative state changed outside `tickPlayer`.
- **Only contested freezes a bar.** A defender alone on their own point does
  not hold the attacker's progress still — TF2 loses progress when the
  offensive team is removed, and a frozen bar is one body permanently denying a
  point. The three states are contested (frozen), attacked (progress at the
  holder's harmonic rate) and abandoned (decay, 6× in overtime; a neutral point
  reverts at capture speed instead). **And a claim with an empty bar is no
  claim**: the state machine clears `attacker` the tick progress reaches zero.
  A stale `attacker` at `progress = 0` read as "in progress" forever — it
  declared overtime with nothing happening and could never let it end, which is
  exactly the kind of state no clean-run metric would have noticed.
- **A pad's drawing and its capture zone are one rectangle.** Both come from
  `CONTROL_PADS`, built from the same map constants the collider uses, so the
  pad a player sees is the pad the server counts. The `ArenaRenderer` rule
  ("draw from the collider data") extended to the objective.
- **The loser's respawn advantage is arithmetic on points owned**, asked at
  the moment of death. It is the comeback mechanic (TF2's rule), and deriving
  it from live ownership rather than a stored flag is what keeps it from
  drifting out of step with the line.
- **Overtime is one pure question** (`controlClockOutcome`): the clock with a
  capture in progress stops instead of ending, a completed capture pays a
  minute of it back, and only an empty bar lets time run out. The server owns
  the flag; the function has no state, so the whole rule is answerable in a
  unit test and observable in `cp-probe.ts` as the clock going *backwards*.
  **The stop is literal.** The clock kept ticking through the first version of
  overtime, so the 60s bonus subtracted from an already-overshot number — a
  long push bought nothing, and a completed capture could leave time still
  expired and award the round twice on one tick.

## Input and the UI

- **A programmatic entry point must drive the same *state* the UI does, not just
  fire the same event.** `window.__setPlayerName` emitted `player-name` and was
  documented as taking the path a player takes — while the modal closed only on its
  own submit handler. Called from a script it left the modal mounted over the game
  with its share-link field focused, and `Input` ignores keystrokes aimed at an
  editable element, so **every key a probe pressed afterwards was silently
  swallowed**. The claim was false in exactly the way that is hardest to notice:
  the game looked fine and simply did not respond.
- **Hand the keyboard back when an overlay closes.** A focused field behind a
  dismissed modal eats WASD, which reads as a dead game rather than a focus
  problem.
- **A feel constant needs a test with a fake clock.** The dash window is timing,
  not logic, so `DoubleTapDash` is separated from the DOM specifically to be
  testable — otherwise the only check is a human saying it feels wrong, which is
  how it got too tight in the first place.
- **An overlay that owns the keyboard must say so**, by emitting
  `input-suspended` — and everything held has to be released when it does. Half
  of a controls dialog is asking the player to press keys, and without the
  suspension binding block to `S` walks the fighter across the arena while they
  are choosing it, and clicking *Reset to defaults* swings the sword. A key that
  was already down when the overlay opened never delivers its keyup to the game
  and stays down forever.
- **A binding is a client fact and must never reach the wire.** The simulation is
  handed `block`, not `ShiftLeft`. The moment a key name travels, two clients
  with different keyboards are two clients running different games — and the
  packer would not even complain.
- **A compiled component must not read an external store mid-render.** The
  React Compiler memoises JSX on the values a render actually reads, so a
  `bindings.codesFor(...)` read straight off a module singleton is invisible to
  it: the controls dialog's slot table froze at whatever it showed when the
  dialog opened, and *Reset to defaults* — which rewrote the store and correctly
  refreshed the note below the table — kept showing the rebound key. The
  store's change events were arriving at an unread `[, bump]` state that no JSX
  depended on, which is the whole trap: the pattern worked under hand-written
  memoisation because `useCallback` made the closure the dependency; the
  compiler sees neither the store read nor the bump. (The bind path had masked
  it all along — binding a key also clears `capture`, and that *state* the JSX
  did read.) The fix is to snapshot the store into state
  (`useState(() => store.snapshot())`, resubscribed), and to ask the snapshot
  with a pure predicate (`isDefaultBindings`, `deckVisibleFor`) rather than the
  live store — the snapshot is a value the compiler sees, and the predicate
  keeps the question in one place. If a closure the compiler memoises is still
  flagged by Biome's `useExhaustiveDependencies`, the suppression is a
  *single-line* parameterised comment directly above the deps line — a
  multi-line block or any other placement is reported as unused.
- **One code belongs to one action.** Binding a key that another action already
  holds has to *take* it, visibly. Two owners means the loser is silently
  unbound, and the player finds out mid-fight that jump does nothing.
- **Nothing in AI vs AI presses a key.** The brains hand the simulation an intent
  directly, so every binding in the game can be wrong while `diagnose.ts`
  reports PASS — the same blind spot that made `aim-probe.ts` necessary.
  `scripts/controls-probe.ts` is the instrument for this one, and
  `scripts/pad-probe.ts` for the controller and `scripts/deck-probe.ts` for the on-screen deck.
- **A polled API can be stubbed; an evented one has to be driven.** Playwright
  cannot press a physical gamepad button, but the Gamepad API is `getGamepads()`
  returning a fresh snapshot — so an init script replacing it is *genuinely
  equivalent* from the game's point of view, on the same schedule with the same
  shape. That is what makes controller mode measurable at all.
- **The on-screen deck is DOM, so tap it.** Emitting its EventBus messages from
  a probe proves the wiring and nothing else; a probe that taps the actual
  control proves the geometry, the pointer capture and the layout too — the same
  argument as `controls-probe.ts` pressing real keys rather than calling
  `Input`.
- **The arena box is the largest 4:3 rectangle that fits the page, and
  `public/style.css` plus `src/ui/fitArena.ts` own that size.** Not the canvas's
  intrinsic size: Pixi's backing store is 800 x `devicePixelRatio`, which the
  browser treats as CSS pixels once the inline `autoDensity` sizes are cleared —
  1600x1200 on a retina laptop and 800x600 on a plain one, the same game reading
  "too big" on one machine and "too small" on the next. The old `max-height:
  100%` did not save it either: the parent's height was auto, so the percentage
  resolved to nothing and a short window cropped the arena instead of shrinking
  it. The box is `inset:0` for the HUD, so its container units are the arena's
  logical pixels. On a phone it is full-width at the top in portrait; the deck is
  a **fixed overlay** over the page, not a second layout, and in landscape the
  hands float over the letterbox margins.
- **The box is pinned in CSS pixels, because browser zoom must scale it.** A box
  sized in `vw`/`dvh` re-fits at every zoom level: the arena fills the window
  exactly as it did at 100%, so Ctrl/Cmd +/- changes nothing a player can see and
  reads as broken. The fit is therefore calculated on boot and on a *window*
  resize, and a zoom is told apart from a resize by the physical viewport (CSS
  size x `devicePixelRatio`), which a zoom leaves unchanged. Zoomed in, the
  arena is deliberately larger than the page and `#app` becomes a scroll
  container (`is-zoomed`); zoomed out it letterboxes. `--arena-max-height`
  (1200px, 2x the authored 600) caps the fitted size, so a 4K monitor does not
  turn a 4:3 game into a wall. `scripts/pad-probe.ts` measures the fit on a
  desktop window; `scripts/deck-probe.ts` measures it on six phone shapes.
- **A setting a player cannot undo is a trap.** The on-screen deck is reached by
  a setting and left by the Esc menu, and a phone has no Escape key — so the deck
  carries its own menu button. But the button used to live *inside* the deck:
  turning the deck Off (or switching Aiming to Mouse) took the only way back
  away. The bare deck now keeps a Menu pill on screen whenever a finger is the
  primary pointer, and turning the deck off is a probe gate.

## Rooms

- **A one-shot control message must be reliable.** Geckos datagrams are
  unreliable by default, which is right for anything that repeats — a lost input
  is what the starvation freeze exists for, a lost snapshot is followed by another
  in 50ms. It is wrong for a message with no second chance, and the failures are
  silent rather than glitchy: a lost `join` puts a player in a *different room*
  from the friend who invited them, a lost `match` means the client never learns
  the id it is scored under, a lost `match-over` means no podium, a lost
  `training-state` hangs an agent awaiting `set()`. `RELIABLE` in
  `online/types.ts` names the set — and names what is deliberately left out.
- **Both halves of the game must bind every interface.** The game server already
  did; Vite's default is localhost, so a LAN game failed before any netcode was
  involved, with nothing but a browser timeout to explain it.
- **Names are deduplicated for humans, not only bots.** Two rows reading
  `Wilson 4/2` and `Wilson 0/5` is indistinguishable from a scoring bug, and it
  happens constantly — people pick the same handle, and two tabs on one machine
  share the name remembered in `localStorage`.

- **Presence in a room is decided by an id, never by a queue.** No `?room=` means
  a new room. The consequence that bites: **two tabs at the same URL are in two
  different matches** unless that URL names a room, so every multi-client script
  must pass one — and a *fresh* one per run, or consecutive runs join the room the
  previous one has not finished leaving.
- **The client proposes a room id; the server decides.** It arrives from a client,
  becomes a `Map` key and is logged, so it is validated and replaced if malformed.
  The address bar is rewritten from what came back, never from what was asked for.
- **The room id has to reach the address bar** — before connecting, not after.
  Sharing the link *is* the matchmaking, and a host who cannot copy their own URL
  cannot invite anybody.
- **`crypto.randomUUID` and `navigator.clipboard` both require a secure context**,
  and a LAN game is served over plain HTTP. Reaching for either alone would leave
  every guest on `http://192.168.x.x:8084` unable to start or share a match.
  `getRandomValues` and `execCommand` are the fallbacks.
- **The LAN pack is a distribution, not a fork.** It calls the one
  `createGameServer` factory, serves the one `dist`, and contains no
  `tickPlayer`, no room and no tuning constant. `lan/architecture.test.ts` is
  the gate; a gameplay change belongs in `simulation/` or `server/`, never in
  `lan/`.
- **A LAN badge is derived, never claimed.** It comes from the page's own
  private origin or from a discovered peer whose endpoint validates as private.
  A query flag, a `lan: true` server field, or an mDNS TXT record never makes a
  row LAN. The public site never lists LAN rooms; only a page served by the host
  pack can ask its local discovery endpoint.
- **The host is the LAN search, not the guest's browser.** Browsers cannot scan
  a LAN or browse mDNS. The pack advertises, browses, and publishes the merged
  peer rooms at `/lan/rooms`; mDNS is an address book and that host's `/rooms`
  is the truth. A guest installs nothing and still sees the list because the
  page came from the host.
- **LAN is pinned, not sorted.** Every LAN row is above every internet row, and
  the chosen sort runs inside each group. A "Players ↓" sort must not put a
  200ms internet room above the machine on the same switch.
- **A LAN join is a build check.** The pack serves its client and server from
  one commit and runs `strictBuild`; `/health` and `/rooms` carry the build and
  protocol, and a mismatch is a refused seat, not a warning. A cross-build LAN
  row is opened on the host's own page, not joined through this page's client.
  Bump `PROTOCOL_VERSION` when the wire changes; `check:protocol` is the CI
  gate.
- **One port is the LAN pack's whole firewall story.** TCP 9208 serves the
  client, `/health`, `/rooms`, `/potg`, `/lan/rooms` and signalling; UDP 9208 is
  ICE. Do not make a guest open a second number for a feature.
- **Size and rules are fixed when the room is created.** Reading them from every
  arriving client let the last person through the door resize a match already in
  progress.
- **Quick match is discovery, not a queue — and probe rooms stay out of it.**
  `GET /rooms` lists what a stranger may join (`GameRoom.isOpen`), the menu joins
  by `?room=`, and a room created by an `?ai=true` client is marked `probe` and
  excluded for its whole life. The trap: a diagnostic mid-run and a human
  dropping in on it would corrupt the very measurement the probe exists to take,
  and no client would ever notice.

## The training room

Full detail in [specs/training-room.md](../specs/training-room.md); these are the
ways it goes wrong quietly.

- **The dummy is server-side, and never a simulation flag.** It is an *input
  source* with `EnemyBrain`'s exact contract, so `GameRoom` picks a source rather
  than growing a branch. If a `training` flag ever reaches `tickPlayer`, the
  design has gone wrong. A client-side dummy would be easy and worthless: it
  bypasses prediction, reconciliation and server-owned bullets, which is the
  whole of what a training session is used to test other things through.
- **The dummy must be deterministic.** No `Math.random`, no wall clock — only
  accumulated `dtMs`. The training room is the instrument other measurements are
  taken with, so a dummy that drifted between runs would launder its own
  flakiness into every later result.
- **A beat list is a controller recording, not a command list.** Buttons are held
  for the beat and the gaps carry as much meaning as the presses. A rhythm that
  holds `attack` forever produces exactly one swing.
- **The butterfly's cancel must land at `SLASH_CANCELLED_MS`.** A block pressed
  during startup is *ignored* — and, because the cancel is checked on the press
  edge only, the guard is then already held and never cancels at all. Measured, a
  butterfly cancelling at 55ms produced 7 swings where 15 were intended.
- **Aim, then swing — they cannot share a tick.** `tickMelee` starts the move
  before facing is applied, and facing is locked through startup and active, so a
  fighter that aims and attacks on the same tick commits to whichever way it was
  already facing. `__training.input()` leads with the aim, and deliberately does
  *not* release in between: a released frame hands the fighter back to the
  cursor, which turns it straight back round.
- **Moves start from neutral only.** Two programmatic holds back to back read as
  one press, and a step fired inside the previous move's recovery is silently
  swallowed — three chained attacks produced two moves, and the report could only
  say the third never happened.
- **A dummy spawn is a level-design decision.** The obvious `x=300` puts it on
  top of `PILLAR_LEFT`, 100px above the player, where no attack can reach it and
  every scenario reports a clean whiff. The defaults sit on the clear ground
  between the pillars, 60px apart — inside slash range and outside
  `BACKSTAB_MIN_SEPARATION_PX`.
- **A move that connects stuns the dummy.** A punish scenario whose setup *hits*
  never gets punished: the counter-attack is discarded along with every other
  input the stun eats. Whiff on purpose when the recovery is the thing under
  test.
- **Count damage before invincibility refills the bar.** Otherwise a practice
  session — where both fighters are invincible by default — reports that nothing
  ever landed.
- **The measurement window must open after the reset settles.** A respawn is a
  legitimate discontinuity worth a single ~40px correction; folding it into the
  window made a healthy scenario report several times a normal match's
  reconciliation error, measuring its own setup.
- **Typing is not gameplay.** `Input` ignores keydown on editable elements and
  the panel blurs on any canvas click. Without it, setting a walk bound to "500"
  also walked the fighter, and a menu that swallows WASD makes the mode useless.

## The tutorial

Full detail in [specs/tutorial.md](../specs/tutorial.md). It is the training
room with a director in front of it, so every rule above still applies; these
are the ones that are its own.

- **Count transitions and server decisions, never button presses.** A tutorial
  that counted its own buttons ticks "you dashed" for a dash the simulation
  refused — on cooldown, rooted, mid-recovery — and congratulates the player for
  something that never happened on screen. A jump is leaving the ground
  *upward*; an air jump is the jump budget going down; a hit is a
  `MeleeEventMsg` the server sent.
- **A delta needs its zero taken deliberately.** `training-state` is sent *on
  change*, so a lesson where nothing moves until the first big hit hands the
  tracker that hit as its baseline: the dragon thrust's 30 damage landed, became
  the opening figure, and "deal 20 damage" read 0/20 forever. The stats are
  seeded from `TrainingRoom.state()` the moment a lesson arms.
- **The same trap, once more, on item charges.** `item-charge` also fires on
  change, so the first count a lesson ever saw was the one *after* the throw —
  the first item use of every lesson was silently free. The charges are read off
  `hud-state`, which reports them every snapshot, so the baseline exists before
  anything is thrown.
- **A lesson is a complete description of a room, not a delta on the last one.**
  Its stage is merged onto the training *defaults* — the same rule
  `TrainingRoom.run` follows, for the same reason: a scenario that inherited the
  previous one's dummy hero and spawns measured a fight it never asked for.
- **The objectives cannot open already satisfied.** An inverted predicate looks
  identical to a working one until the lesson clears itself the frame it armed.
  `Campaign.test.ts` asserts every objective reads below its target against an
  empty counter set, and the director gives every lesson a settle window before
  it may complete at all.
- **A butterfly is a swing that ends early with the guard already up.** The
  block press ends the move and `blocking` reads true on the same tick
  (`BLOCK_STARTUP_MS` is 0), so the tracker asks the question on that frame.
  A late block after a hit-ended swing is not a cancel and must not count.
- **Enter continues a card and nothing else.** A global Enter handler that fell
  through to `advance()` abandoned a live drill on a stray keypress, on a held
  key's auto-repeat, and on Enter aimed at the Esc menu's Resume.
- **A returning player resumes, and Skip does not count as finishing.** The
  cleared set is seeded from storage before the first arm; the curtain says
  *Course complete* only when every id is there, and *Course over* otherwise.
- **A course owns its kit.** Changing hero mid-course would swap the server's
  weapon under a director still asking for the old one's moves; the Esc menu
  hides Heroes while the tutorial is running.
- **The drill must be reachable, and only playing it proves that.** Everything
  else about a broken lesson looks perfect: it stages, the enemy acts, the card
  draws — and the player can never leave. `tutorial-probe.ts --play` finishes
  every drill; it is what caught the two baseline bugs above, and a backstab
  drill that had walked *inside* `BACKSTAB_MIN_SEPARATION_PX`.
- **The player never dies in a drill.** `playerInvincible` and
  `disableRoundReset` on every stage — a respawn resets the counters under
  somebody who was halfway through. Only the graduation fight lets the dummy die.
- **Lesson ids are stable and hero-prefixed.** Progress is a `completed` list of
  ids in `localStorage`; reordering a chapter must not un-finish anything, and a
  collision would mark the wrong lesson complete in another hero's course.

## The AI

Behaviour detail lives in [specs/combat.md](../specs/combat.md); these are the
ways an AI-vs-AI match quietly stops being a fight.

- **A hold state must not outlast the alternative it competes with.** A retreat
  that held 2.2s against an attack that lasted one decision meant a hurt bot
  kited ~85% of every exchange — and the team round stopped wiping (measured:
  reverting to the old build gave 2 wipes in 3 rounds, the hold build gave 0).
  The peel is now allies-aware (`RETREAT_TEAM_DURATION_MS`, 900ms) and the
  mid-range hurt decision rolls a fight half the time when a teammate is on
  the line. An asymmetry of one committed state vs. one uncommitted other is
  a commitment to only one of them.
- **A per-tick movement roll is a per-exchange commitment.** The backstep was
  rolled every tick at 28-46% while an enemy swing was active — but an active
  window lasts ~6-9 ticks, so *every* exchange ended with a step back, and two
  bots backing out of each other's swings never traded a hit. The guard reads
  a swing once per threat (`willGuard`); the backstep now rolls once per
  threat too, and only when the guard refused. Same family as the stun-punish
  roll: decisions belong to the exchange, not the frame.
- **A chaser needs a closing tool *and* a finishing tool.** An equal-speed walk
  against a runner that also dashes is a permanent standoff: measured at
  400-500px for the last 30s of a duel, nobody damaged and the clock ran out.
  The burst (dash-approach from CHASE as well as ATTACK, with a fleeing-foe
  bonus) is the closer; the gun (CHASE presses the trigger when the stance
  has already holstered the sword) is the finisher. A chase state that only
  walks is not a chase, it is a parade.
- **The stance must serve the situation, not just the range.** The sword drawn
  inside 280px made a chaser at 200-280px swing at a kiter it could never
  reach — the fight concluded only when the fleeing read holstered the sword
  so the gun could finish the runner. A stance hysteresis with no situational
  override is why the ranged game loses to a jog.
- **A fleeing bot that never turns around is the match clock draining.** A hurt
  bot in a wide arena kites until the wall — with a 3-screen map that is a
  very long time. The exits are what make the flee a tactic instead of a
  stall: a flee that is walled or whose pursuer stays within ~130px for 700ms
  has failed, and the bot commits to the fight (`CORNERED_COMMIT_MS`). The
  "no other option besides fighting" rule is the wall and the pursuer's
  shadow.
- **`EnemyBrain` coordinates four tactic modules (`characters/`):** melee rhythms,
  the jump controller (scripted double jumps for high ground), the ultimate (hold,
  aim a solved lob, release), and hero-aware team play (vanguards/supports; Jeffs'
  sword-default, shotgun-finisher, and smoke plays).
- **A round never stalls because nobody made the press.** `pushDecision` sums
  each side's combined HP every decision so the side ahead pushes; a toss-up
  alternates via `(roundNumber + team) % 2` (no shared random).
- **Thirst and smoke:** an isolated low-HP foe (`THIRST_HP`, `THIRST_ISOLATED_PX`)
  swaps the target via `EnemyBrain.perceptionFor`, gated on per-viewer
  `smokeHidesFrom` so a smoke-concealed foe is not shot, clustered, ulted, or hunted.
- **Client brains respect the ultimate's cinematic freeze.** A client brain that
  kept deciding during the freeze held and released while no input could leave the
  client, so it is gated on the freeze exactly like the fixed simulation steps.

## Sound

- **The SFX bank is art-tuned code.** `src/game/sound/sfx.ts` is a sound recipe,
  so `biome.json` scopes `noMagicNumbers` off for `src/game/sound/**` (the same
  scope `render/` gets for colours).
- **`?mute` starts silent without bypassing the menu.** Presence is the signal
  (`/?mute=1` still shows the root menu) and it never writes back to `localStorage`.
  Playwright probes pass `&mute=1` except `scripts/audio-probe.ts`.

## Agent knowledge

- **`AGENTS.md` must stay under 24,000 bytes (`wc -c AGENTS.md`, target ≤ 22 KB).**
  `agy` (Antigravity CLI) caps each rule file at 24,000 UTF-8 bytes and truncates
  on line boundaries — when `AGENTS.md` grew to 74,476 bytes, `agy` silently
  dropped 50,489 bytes (~68%), cutting off `## Commands`, `## Controls`,
  `## Sound`, and `## Skills`. Keep `AGENTS.md` an index of one-line rules and
  pointers; put war stories, probe catalogues, and deep behaviour in `docs/` and
  `specs/` (enforced by `knowledge-sharpener` and `tidying-up`; see
  [docs/agent-config.md](agent-config.md)).
- **`CLAUDE.md` and `.claude/skills` stay symlinks.** `agy` and OpenCode read
  `AGENTS.md` and `.agents/skills/` natively; Claude Code reads them through
  `CLAUDE.md -> AGENTS.md` and `.claude/skills -> ../.agents/skills`. Never
  replace either with a regular file or directory.
