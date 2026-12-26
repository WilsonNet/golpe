# Running the Game

Every way to launch golpe, and what each one is for.

## The live instance

**Play at [https://golpe.quest/](https://golpe.quest/).**

The public build is whatever is on the **`deploy`** branch, shipped by
`.github/workflows/deploy.yml` to one Oracle Cloud VM (São Paulo). That VM runs two Docker
containers: Caddy (the Vite client on 443, and the game server's HTTPS/WSS
surface proxied on 9208) and the authoritative game server (UDP 9208 for the
WebRTC data channels). The full runbook — first-boot public IP, security-list
ports, secrets, logs — is [`deploy/oracle/README.md`](../deploy/oracle/README.md).

`main` and `develop` are development branches and never deploy. **Only push to
`deploy` when the user explicitly asks for a deploy.**

- [Prerequisites](#prerequisites)
- [Starting the dev servers](#starting-the-dev-servers)
- [Playing with real people](#playing-with-real-people)
- [Game modes](#game-modes)
  - [Player vs AI (solo)](#1-player-vs-ai-solo)
  - [AI vs AI](#2-ai-vs-ai)
  - [Player vs Player](#3-player-vs-player)
  - [AI vs AI across two clients](#4-ai-vs-ai-across-two-clients)
  - [Offline escape hatch](#5-offline-escape-hatch)
- [Controls](#controls)
- [URL parameters](#url-parameters)
- [Debug console hooks](#debug-console-hooks)
- [Automated diagnostics](#automated-diagnostics)
- [Asset, audio & map commands](#asset-audio--map-commands)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

Node.js and pnpm are required. If you use asdf, the versions are pinned in
`.tool-versions` at the repo root:

```bash
asdf install            # installs the pinned nodejs + pnpm
pnpm install
```

Otherwise, the `packageManager` field in `package.json` lets corepack provide
the same pnpm: Two ports are used, and **both bind every interface**, so
either is reachable from another machine on the network:

| Port | Process | Needed for |
|---|---|---|
| 8084 | Vite dev server | everything |
| 9208 | Geckos.io game server | every mode except `?offline=true` |
| 9308 | Directory (control plane) | multi-region listings only — see [regions](regions.md) |

The client connects to the game server at `location.hostname:9208`, so whatever
address a player loads the page from is the address their game traffic uses too.
That is why `localhost` works only on the host machine.

Your LAN address:

```bash
ip -4 addr show scope global | grep inet     # Linux
```

---

## Hosting a LAN game without the dev servers

The **LAN pack** is the distributable host: one process serves the built client,
the authoritative game and discovery on port **9208 (TCP and UDP)**. Only the
host runs it; guests open the URL it prints and install nothing.

```bash
pnpm run lan:package                 # -> build/golpe-lan/ (and a .tar.gz)
./build/golpe-lan/golpe-lan          # prints the LAN URL, opens it
```

- The launcher opens the **LAN address**, not `127.0.0.1`, so the address bar is
  already the invitation. Share that URL.
- The host creates a room in the menu as usual. Guests open the URL and play.
- Allow **9208/tcp and 9208/udp** through the host's firewall. The first run may
  ask; on Windows, allow the private network.
- Other packs on the same network appear in the host page's server browser,
  pinned first with a `LAN` badge. mDNS is the search; the room list is still
  each host's `/rooms`.
- The pack serves its client and server from one commit and refuses a seat from
  a different build. A cross-build LAN row offers **Open host**, which opens
  that host's own page.
- To re-stage after a code change, re-run `pnpm run lan:package`. It builds a
  separate `build/lan-dist` with the commit id, so the dev server's `dist` is
  untouched; a pack server refuses a client whose build id is `"dev"`.

The pack is a host tool. There is no client pack: a guest on `golpe.quest`
cannot discover LAN rooms, because a browser cannot scan a LAN. The host's URL
is the whole invitation.

---

## Starting the dev servers

### Recommended — visible herdr panes

Runs both servers in named panes you can watch, and waits for the ports before
reporting success.

```bash
pnpm run dev:herdr          # start
pnpm run dev:herdr:status   # pane liveness + real port checks
pnpm run dev:herdr:logs     # tail both panes
pnpm run dev:herdr:down     # stop and close the tab
```

Requires a running [herdr](https://herdr.dev) server (just run `herdr` in a
terminal). See [the herdr-dev-workspace skill](../.agents/skills/herdr-dev-workspace/SKILL.md)
for the full model and the socket-API gotchas.

### Alternatives

```bash
pnpm run dev:all      # both servers, interleaved in one terminal via concurrently
pnpm run dev          # Vite only  — enough for ?offline=true
pnpm run dev:server   # game server only
pnpm run dev:regions  # four game servers (local/sa/us-east/eu :9208-9211) + directory :9308
```

> **Avoid backgrounding these with `&`.** A detached server is invisible when it
> dies, and `pgrep -f "tsx server/index.ts"` matches its own shell command line,
> so it reports "running" when nothing is listening. That combination has already
> caused a physics diagnostic to report `PASS` against a dead server.

Restart the game server after editing anything in `server/`, `lan/`,
`src/game/simulation/`, `src/game/characters/`, `src/game/training/`, or
`src/game/online/wire.ts` — `tsx` does not hot-reload. A wire change with a
stale server and fresh client surfaces as melee prediction desyncs rather than
a wire error.

---

## Playing with real people

The deathmatch is the mode: **thirty-two fighters, first to 21 frags, or the best
score in five minutes.** Full rules in
[specs/deathmatch.md](../specs/deathmatch.md).

**The root URL is a menu, not a match.** Opening the game with no launch
parameters shows the menu: *Quick match*, *Host a match*, *Join a match*,
*Practice*, and the options. Every choice the menu commits lands in the query
string, so the address bar is always the truth and a link shared from it always
works. See [specs/menu.md](../specs/menu.md).

**Rooms are addressed, not matchmade.** A URL with a `room=` puts you in *that*
room; one without makes a new one. So one person hosts and everyone else
follows their link.

1. Start both servers, and make sure port **8084** and port **9208** are both
   reachable from wherever the players are. The client connects to the game server
   at `location.hostname:9208`, so anyone typing your machine's address or hostname
   in the browser gets there — but `localhost` will not work from another machine.
2. **One person opens** `http://<your-host>:8084/`. The menu greets them: name
   themselves, then *Quick match* for an immediate duel or *Host a match* for the
   mode, arena and rules.
3. **They send their link to everyone else.** The room's link lands in the address
   bar the moment the room is created, and the name prompt (or a message in the
   fight window, for a player who already has a name) says so. Anyone who opens the
   link lands in the same room. Opening the bare URL instead makes a *different*
   room — that is the one mistake to watch for, and holding Tab shows the room id
   so it is easy to check. *Join a match* in the menu takes a link or a bare room
   id typed by hand.
4. Each player **types a name** and presses *Enter the arena*. It is remembered, so
   they only do it once per browser — and a player who named themselves in the menu
   never sees the prompt at all.

**Bots are opt-in**, so the room holds exactly the people in it. If you would
rather not wait around for a full arena, the host adds bots when they create the
room — they are named, they play like anyone else, and each one leaves as a human
takes its seat:

```
http://<host>:8084/?fill=32     # keep the arena at 32 fighters, bots as ballast
http://<host>:8084/?fill=8      # ...or 8
```

Only the host's link decides. Everyone else just follows it.

> On a plain-HTTP address the browser blocks the modern clipboard API, so **Copy**
> falls back to selecting the link — press Ctrl+C if it says to. The link in the
> address bar is always correct either way.

While playing:

- **Hold Tab** for the scoreboard — every fighter, frags and deaths, your own row
  highlighted, bots marked `BOT`, and the room id in the header so you can tell
  whether the friend who said "I'm in" is in *this* room.
- The fight HUD — a minimal DOM overlay in the arena's own colours — keeps your
  HP, your frags against the limit, the clock, your stance and your ultimate
  charge, with a mirrored panel for your opponent in a duel.
- When the match ends, a **podium** shows first, second and third by name and the
  rest of the field in a table. The next match starts 15 seconds later, with scores
  zeroed and fresh bot personalities.


## Game modes

**This game is online first.** Every mode below except the escape hatch runs
through the authoritative server — including single player, where the server
fills the other slot with a bot. Playing the game is dogfooding the netcode.

All are the same build, selected by URL. The game server on :9208 is required
for everything except `?offline=true`.

| Mode | URL | Tabs |
|---|---|---|
| The menu | `http://localhost:8084/` | 1 |
| Player vs AI (solo) | `http://localhost:8084/?bots=1` | 1 |
| AI vs AI | `http://localhost:8084/?ai=true&bots=1` | 1 |
| Sixteen-fighter deathmatch | `http://localhost:8084/?ai=true&bots=15` | 1 |
| Player vs Player | the menu's Quick match / Host, then the room link | 2 |
| AI vs AI, two clients | `?online=true&ai=true&room=x` | 2 |
| Offline escape hatch | `http://localhost:8084/?offline=true` | 1 |

**The bare URL is the menu now.** `?ai=true` makes *your* fighter AI-driven.
**`?bots=N` is what puts bots in the room** — without it there are none, so
`?bots=0` is the empty arena, and the menu's Quick match is exactly `?bots=1`.
Two tabs only share a match if they share a `?room=`.

### 1. Player vs AI (solo)

```
http://localhost:8084/?bots=1
```

You control your fighter; the other is a **server-hosted bot** running the same
`EnemyBrain`. This is a real online match — same rooms, same authoritative tick,
same prediction and reconciliation as PvP — so playing solo exercises the whole
netcode path. The menu's **Quick match** is exactly this URL.

**`?bots=1` is required, not decoration.** Bots are opt-in, so `?bots=0` gives
you an empty room — a legitimate mode of its own (fully served, predicted and
reconciled, with nobody else in it) and what `aim-probe.ts` measures in,
because a bot closing to melee range eats the measurement.

### 2. AI vs AI

```
http://localhost:8084/?ai=true&bots=1
```

Your fighter is AI-driven and the opponent is a server bot, so you get a full
AI vs AI match **in a single tab**. Both brains use randomised configs, so each
match plays differently. Press **P** to toggle your own fighter's AI, or call
`window.__toggleAIVsAI()`.

For a whole arena of it, ask for more: `?ai=true&bots=31` is the canonical
thirty-two-fighter test.

### 3. Player vs Player

```
http://localhost:8084/                                  # the host opens the menu
http://localhost:8084/?room=<the same uuid>             # everyone else follows the link
```

The host opens the bare URL, picks **Quick match** (a duel with a bot to warm
the arena) or **Host a match** for a custom room — and the address bar gains a
`?room=<uuid>` the moment the room is created; **that link is the invitation.**
Two tabs at the bare URL are two separate rooms, because rooms are addressed
rather than matchmade. No bots unless the host asked for them.

The room holds up to thirty-two fighters. Add `&fill=32` when creating it if you want
bots making up the numbers until people arrive — each one gives up its seat as a
human takes it.

Every fighter is predicted locally and rolled back when the server disagrees —
yours from your own input, everyone else's from the last input the server reported
for them — so nothing on screen is drawn in the past. Measured client/server
disagreement for your own fighter is 0.00px. At 0 HP you are down for 2s and then
respawn at the point furthest from anyone alive; nobody else is interrupted.

> Local same-keyboard hotseat is **not** supported — PvP is online only. Two
> tabs on one machine is fine for testing.

### 4. AI vs AI across two clients

```
http://localhost:8084/?online=true&ai=true&room=duel    # both tabs, same room
```

Two real clients, each with an AI fighter. **This is the canonical mode for the
physics harness** — it exercises prediction, reconciliation, remote rollback and
projectile rendering across two connections at once. No bots, so the room holds
exactly the two clients.

### 5. Offline escape hatch

```
http://localhost:8084/?offline=true&ai=true
```

Bypasses the server entirely, for working without one. **Not a supported mode**:
it skips prediction, reconciliation and server-owned bullets, so a clean result
here says nothing about the netcode.

> Online damage is applied server-side and is **not** logged as `[FIGHT]` — read
> HP from `window.__gameState()` to confirm a fight is really happening.

---

## Controls

### Movement

| Input | Action |
|---|---|
| **Space** | Jump — hold for height, release early to cut the arc (again in the air = double jump) |
| **A** / **D** | Move left / right |
| Double-tap **A** / **D** | Dash |
| **Mouse** | Aim — **you face where you aim**, which is how you keep your guard toward an attacker while retreating |
| **Arrows** | The keyboard's d-pad: left/right move, up/down aim in controller mode |
| **P** | Toggle AI vs AI |
| **Esc** | Menu — and the controls dialog, where every button here can be rebound |

A gamepad, a trackpad and a touchscreen all play this too — see *Playing with a
controller, a trackpad, or a phone* below.

Jumping is forgiving on both sides of a ledge: 100ms of coyote time after
walking off, and a 120ms jump buffer before landing. While airborne and touching
a wall, jump again to wall jump — world edges count, so a flat wall can be
climbed with chained wall jumps.

### Combat

**Q** draws the sword, **E** the gun. **Sword is the default** — this is a sword
game, and the gun answers a range problem.

| Input | Sword | Gun |
|---|---|---|
| **Left click** (tap) | Slash | Fire |
| **Left click** (hold ~1600ms, then release) | **Massive Strike** — a floor slam, or the plunge bomb if airborne | Fire |
| **Shift** (hold) | **Block** | — |
| **W** | **Uppercut** | — |
| **F** | **Item** | **Item** |

The three things worth knowing before your first match:

- **Cancel your slash into a block.** Only the slash can be cancelled, and doing
  it the instant the swing lands cuts 330ms down to ~160ms while leaving you
  guarding. That is the *butterfly*, and it is the correct way to apply pressure.
- **Blocking is strong — every guard that stops a swing breaks you.** A slash, a
  chain link, even the massive's own swing: land it on a raised guard and *you*
  spend a second helpless while the defender collects a free Massive Strike.
  Only the unblockables open a turtle: the uppercut, the blast behind the
  swing, and the plunge bomb from above.
- **A guard only covers the side you face.** The answers to a turtle are the
  uppercut (unblockable, launches them), the *back massive* (turn away, slam,
  and the blast stuns through the guard), the plunge bomb, and simply getting
  behind them — a backstab ignores the guard entirely.

Heavy moves are a commitment: the Massive Strike roots your walk while charging,
and neither the Massive nor the uppercut can be cancelled, so whiffing one — or
throwing it into a read guard — loses the exchange. A bomb plants you in the
ground afterwards; only a sword hit pulls you out early.

Full frame data and the reasoning behind every number is in
[`specs/melee.md`](../specs/melee.md).

### Playing with a controller, a trackpad, or a phone

**Esc → Controls → Aiming** switches between the two schemes.

- **Mouse** — you face the cursor. The default on anything with a real pointer.
- **Controller** — the d-pad or left stick aims with the same
  input that moves you. An analog stick aims at the angle it is pushed — more
  than eight directions — while the d-pad is stuck with eight; and the right
  stick overrides it with the full 360° until
  you let go. On a laptop with no controller, *sliding the mouse* drives that
  right stick, which is what makes the game playable on a trackpad.

A gamepad works with no setup beyond flipping that switch: the defaults put jump
on A, slash on X, uppercut on Y, block on the left trigger and the stances on the
shoulders, and the controls dialog will capture a pad button into any slot.

**Controller mode draws a beam** out of your fighter showing where it is aiming —
gold for the Contra aim, turning cyan while the right stick (or the deck's aim
drag) is overriding it, and fading back to gold as that hands over. Mouse mode
has no beam, because the cursor is already telling you the same thing.

**On a phone**, the game starts in controller mode with a **two-thumb deck**.
It is an overlay, not a second layout: the 4:3 arena keeps the page, the hands
float over the bottom corners inside the safe area, and the middle of the arena
stays clear.
- **Left thumb — feet and defence.** A one-axis move rocker with a **jump cap**
  as its top band (push up to jump, keep steering); **Guard** is a hold above it,
  and **Dash** a tap beside Guard.
- **Right thumb — weapon and aim.** The weapon button is the largest control:
  tap to attack, hold for the kit's charge move, and in gun stance **press-drag
  to aim and fire**. Uppercut, item, ultimate and stance sit around it.
- **The item and ultimate are press-drag-release** on their own buttons. The
  ultimate arms after a short hold, so a brush spends nothing.
- **Guard is on the left** so the right thumb never leaves the weapon — the
  butterfly, a charged Massive + jump and charge + guard work with two thumbs.

The deck has its own **Menu** button, because a phone has no Escape key. A
first-run coach names the two thumb jobs and gets out of the way on the first
touch. The sword gets a narrow aim assist (a held attack or a guard turns to a nearby
foe; a standing fighter only within a cone) that can be turned off in Controls.

**Attach a Bluetooth keyboard and mouse to that phone** and you can go straight
back to the normal scheme: set *Aiming* to Mouse, or set *On-screen deck* to
Off. They are two separate settings precisely so that this works, and a small
Menu pill survives the deck being off.

### Rebinding

**Esc** opens the menu, and *Controls* opens the binding dialog: click a slot,
press the key, mouse button or gamepad button you want, and that is the binding.
Escape cancels a capture, right-click clears a slot, and *Reset to defaults* puts
everything back. There are three slots per action — a key, an alternate and a pad
button — and bindings are kept in `localStorage` per browser. The same dialog is
reachable before a match from the root menu's *Options*.

The menu **does not pause the match** — the server is authoritative and the other
fifteen fighters are still swinging. What it does is take the keyboard away from
the game, so choosing a key does not also play the game with it. *Exit to menu*
leaves the match for good (your fighter leaves the room; the fight goes on), and
asks before it does.

Defaults and the reasoning behind them are in
[`specs/controls.md`](../specs/controls.md).

---

## URL parameters

| Parameter | Effect |
|---|---|
| *(none)* | **The root menu** — choose a mode there, or see below for a direct boot |
| `?room=<id>` | Play in that room. **This is how two people meet** |
| `?server=<host>[:port]` | Play on that game server. **This is how two people meet across regions** |
| `?region=<id>` | Preselect the server browser's region filter — a hint, never an address |
| `?online=true` | Vestigial — every room is online. Kept for older links; alone it is the menu |
| `?bots=N` | **N bots to fight. Absent means none** (`?bots=0` is the empty room) |
| `?fill=N` | Keep the room at N fighters, bots as ballast |
| `?ai=true` | Make **your** fighter AI-driven (and skip the name prompt) |
| `?mode=tdm` | **Team deathmatch**: two sides, no friendly fire, wipe-out rounds, first to 15. Forces the arena to at least 3 screens |
| `?mode=5cp` | **Five control points**: TF2's symmetric 5CP on its own five-screen map. First to 3 full captures |
| `?autoBalance=true` | **Opt-in team auto-balance** (default off, team modes only): keeps humans balanced with humans and bots with bots; togglable mid-match by any admin |
| `?freezeTime=S` | Seconds of freezetime before each team round (default 4, `0` for none) |
| `?capTime=S` | The middle point's capture seconds in `5cp` (default 8, 1–30; a non-positive value means the default) — a practice-room flag |
| `?screen=N` | Widen the arena to N 800px screens (1-8). Ignored in `5cp`: the map is five screens |
| `?scoreLimit=N` | Frags to win — **rounds** in `tdm`, **full captures** in `5cp` |
| `?timeLimit=S` | Match length in seconds |
| `?training=true` | A scriptable practice dummy and its menu |
| `?offline=true` | Escape hatch: no server, no netcode (unsupported) |

**A launch parameter in the URL always boots straight into the match it asks
for — the menu only appears for the bare URL.** That is what keeps shared links
and automated probes working with no clicks in between. The menu is the
discoverable face of the same parameters, and commits them to the address bar
exactly as they appear here. See [specs/menu.md](../specs/menu.md).

`mode`, `screen`, `freezeTime`, `capTime`, `fill`, `scoreLimit` and `timeLimit` are honoured **only for
the client that creates the room** — everyone arriving later gets the room as it already is. One
player must not be able to resize or end a match everybody else is playing.

---

## Debug console hooks

Open DevTools (F12):

```js
window.__gameState()            // HP, AI states, full playerPhys / enemyPhys
window.__matchState()           // scores, clock, winner, rollback and bandwidth
window.__setPlayerName("Bob")   // answer the name prompt from a script
window.__toggleAIVsAI()         // same as pressing P
window.__physicsDiagnostic(5000) // collect 5s of frames, print a JSON report
window.__aimState()             // cursor, aim angle, facing and live shot headings
window.__inputState()           // scheme, deck, and both controller aim layers
window.__setInputScheme("controller")  // the same store the Esc menu writes
```

---

## Automated diagnostics

The feedback-loop harness drives real browsers, handles two-tab matchmaking and
prints a digest:

```bash
node scripts/diagnose.ts --mode=online --runs=3  # the canonical duel
node scripts/deathmatch-probe.ts                 # 32 AI fighters, played to a winner
node scripts/tdm-probe.ts                       # two sides, wipe-out rounds, no friendly fire
node scripts/cp-probe.ts                        # five control points: captures, forward spawns, overtime
tsx scripts/menu-probe.ts                       # the root menu: every click a URL, boots a match
node scripts/potg-probe.ts                      # play of the game — the only probe that reads past the final whistle
node scripts/potg-fidelity-probe.ts             # ...and the reel is loyal: right heroes, every effect, no stutter
node scripts/trap-probe.ts                      # no root ever comes from a mine that was not on screen first
pnpm run diagnose                                  # offline + online, 8s each
node scripts/verify-modes.ts                     # smoke-check every launch mode
node scripts/probe-online.ts                     # raw console from one online client
```

Diagnose **online**. An offline PASS skips prediction, reconciliation and
server-owned bullets, which is where the bugs have been.

A run is only healthy when `verdict` is `PASS` **and**
`collisionSummary.penetrationFrames` is 0. Also glance at `movementSummary` and
`playerMovement.xRange/yRange` — a fighter wedged in a corner is perfectly
jitter-free — and `bulletSummary`, where `teleportFrames`/`frozenFrames` must be
0 and `maxStepRatio` should sit near 1.0. See [the feedback-loop skill](../.agents/skills/feedback-loop/SKILL.md).

Unit tests are the faster inner loop for anything about collision, jump feel or
arena layout:

```bash
npx vitest run
```

---

## Asset, audio & map commands

```bash
pnpm map:pr <id>                                   # open a PR for maps/<id>/ with gh (--dry-run, --record)
.venv/bin/python scripts/tilesets/generate.py      # regenerate platform art & src/game/maps/propCatalog.json from scripts/tilesets/props.py (see scripts/tilesets/CONTRACT.md)
.venv/bin/python scripts/tilesets/themes.py        # regenerate Castle/Meadow/Snow tilesets (run after generate.py)
python3 scripts/make-audio.py                      # re-render music loops from MIDI sources -> public/audio/
python3 scripts/make-potg-art.py                   # regenerate PotG ceremony sunburst and medal
.venv/bin/python scripts/make-logo.py              # regenerate solarpunk badge (public/assets/logo*.png + art/logo/)
pnpm exec tsx scripts/make-seo-art.ts              # regenerate riso share card, favicons and PWA icons
pnpm run bench:party                               # benchmark a 32-fighter server room without a browser
python3 scripts/make-anands-art.py                 # cut Anands' dragon ride from boards (--legacy for old strips)
python3 scripts/make-hero-art.py <hero>            # render hero from art/<hero>/<hero>.blend (lia|jeffs|anands|ibiriki, needs Blender)
python3 scripts/make-he-grenade-art.py             # render Lia's HE and its fireball -> he-grenade.png, he-blast.png
python3 scripts/make-smoke-grenade-art.py          # render Jeffs' smoke canister -> tumble strip smoke-grenade.png
python3 scripts/make-trap-art.py                   # render Anands' jaw trap -> trap.png (tumble, opening, bite)
python3 scripts/cut-turnaround.py <board> <out>    # split Gemini T-pose turnaround into Tripo multi-view inputs
tsx scripts/record-gameplay.ts                     # record busiest 30s of AI deathmatch -> media/ (MP4 + WebP)
```

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| "Connecting..." never clears | Game server is down. `pnpm run dev:herdr:status`, or `curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:9208/.wrtc/v2/connections` |
| Online run reports `INVALID: no server snapshots received` | The harness caught a dead server — start it and re-run |
| Server changes have no effect | `tsx` does not hot-reload; restart `pnpm run dev:server` (or `dev:herdr`) |
| Port already in use / stale server | A dead dev pane behind a zombie process can make `dev:herdr` report `ready :9208` while the new server exited with `EADDRINUSE` — check `tsx scripts/dev-herdr.ts logs server`, run `pnpm run dev:herdr:down`, or find survivors with `pgrep -af "tsx server"`. **Never** run `pkill -f "tsx server/index.ts"`: it matches its own shell and kills it mid-chain |
| Both fighters idle in AI vs AI | Check `xRange`/`yRange` in the diagnostic — a fighter may be stuck on geometry |
