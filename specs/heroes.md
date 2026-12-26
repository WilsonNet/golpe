# Heroes

**Intent:** the game is a hero shooter with one shared skeleton — movement,
aiming, stances, the ultimate meter, the deathmatch lifecycle are the same for
everybody. What differs is the **kit**: which melee weapon, which ranged weapon,
which ultimate and which item a hero carries. Heroes are compositions of
weapons, Brawlhalla style: two heroes can share a weapon or an item, and an
ultimate is the one thing that is always unique.

Lia is the first hero and the reference kit: sword + gun + black hole + HE
grenade. Anands is the second: dagger + machine gun + dragon thrust + trap — see
[anands.md](anands.md) for her full kit and [items.md](items.md) for the item
half of the kit. Jeffs is the third: sword + shotgun + death blossom + smoke
grenade — see [jeffs.md](jeffs.md). Ibiriki is the fourth: viking sword + throwing
axes + Rupture + trap, and the first hero with a **passive** (Bloodlust) — see
[ibiriki.md](ibiriki.md).

## What a hero is

A hero is defined by these, and nothing else:

| | Lia | Anands | Jeffs | Ibiriki |
|---|---|---|---|---|
| **Melee weapon** (sword stance) | Sword | Dagger | Sword | Viking sword |
| **Ranged weapon** (gun stance) | Gun | Machine gun | Shotgun | Throwing axes |
| **Ultimate** | Black Hole | Dragon Thrust | Death Blossom | Rupture |
| **Item** | HE Grenade | Trap | Smoke Grenade | Trap |
| **Passive** | — | — | — | Bloodlust |
| **Health** | 100 | 100 | 100 | 120 |

Everything else a fighter has — movement, jumps, dashes, the stance system,
the meter economy — is shared code that a hero does not get to
change. This is the whole point of the composition: a future hero is a new
weapon table, a new ultimate entry and a new item, not a fork of the
simulation.

## The kit on the wire

The hero is an argument to `tickPlayer` — never a field of `PlayerPosition` —
for exactly the reason the black hole's pull is: it decides how the simulation
behaves, so both sides must agree on it, and it is a static property of the
fighter (like their name), so nothing about it ever has to be replayed.

- The hero travels in the snapshot, **beside `team`** (`SnapshotPlayer.hero`),
  for the same reason teams do: it is an input to the client's own `tickPlayer`
  for every fighter it predicts and replays. The roster is on a 2s heartbeat;
  a hero that arrived there could not be rolled back with the state that
  depends on it.
- `?hero=lia|anands|jeffs|ibiriki` in the URL picks the hero a client boots with. **Per-client,
  never creator-only** — it is the answer to "who do you want to be", and the
  last person through the door still gets to pick.
- The Esc menu's *Heroes* item changes the hero. The request is a reliable
  one-shot (`hero` message), but the change is **queued for the next new life**
  — the next respawn (deathmatch) or the next round (team deathmatch) — never
  applied mid-fight, so a switch cannot land while the fighter is in combat.
  It comes home in the next snapshot's `hero` field once it takes effect, where
  the client swaps the sheet, the kit and the HUD. Because the spend belongs to
  the new kit, changing hero spends the ultimate meter and the life's item
  charges **at the moment the new life begins**, not when the button is pressed
  — so a pick made mid-life costs nothing until the new life actually starts,
  and the old kit's meter and charges stay with the fighter until then. A
  fresh pick overwrites an older pending one; picking the current hero cancels
  any pending switch. A hero change resets the ultimate meter — ultimates are
  unique per hero, and a free dragon thrust would be a cheese.
- The stance enum on the wire stays `"sword" | "gun"` because it is the *slot*:
  melee weapon out or ranged weapon out. Which weapon that slot means is the
  hero's business, so the wire format never changes when a hero does.

## The kit parameter

`tickPlayer(pos, intent, dt, world, field, kit, traps)` — the kit is the sixth
argument, defaulting to Lia's so every pre-hero caller behaves exactly as it
always has; `traps` is the seventh, the room's floor traps already filtered for
friendly fire, defaulting to none. The kit threads through the whole prediction
path: `PredictedPlayer` and `RemoteFighter` each carry a kit (the local one from
the URL, the remotes from the snapshot), and the server ticks every fighter with
`kitFor(player.hero)`.

A kit is:

```ts
interface HeroKit {
  hero: HeroId;
  melee: MeleeWeaponDef;   // which moves, whether block/charge/chain exist
  ranged: RangedWeaponDef; // cooldown, damage, speed, and the shotgun's pellets
  ultimate: UltimateId;    // black-hole | dragon-thrust | death-blossom | rupture
  item: ItemDef;           // he-grenade | trap | smoke-grenade, and its charge count
  passive: PassiveId;      // "bloodlust" | null
}
```

The melee weapon's definition lives in `simulation/Melee.ts` beside the shared
frame-data table: every weapon lists the moves it can start, whether the shift
button blocks or thrusts, whether a charge exists, and its dash numbers. The
moves themselves stay in the one global `MOVES` table — a move is globally
unique (`slash` is the sword's, `stab` is the dagger's), which is what keeps
`meleePhase`, the hitboxes and the diagnostics weapon-agnostic.

**A passive is state, never a hero check.** Ibiriki's Bloodlust is a reading
of the room the server writes into `PlayerPosition.bloodlust` every tick (only
the server knows every fighter's HP and position); `tickPlayer` reads the field
— the walk speed and the melee clock — on both sides. The kit's `passive` is what tells the server
to produce it; the simulation never asks which hero it is. A **thrown** ranged
weapon (`RangedWeaponDef.thrown`) charges on a held trigger in shared state
(`throwChargeTimer`) and fires on the release, server-side.

## The hero select

- **The root menu** has a *Heroes* row showing the current pick. The choice is
  remembered in `localStorage` (`golpe.hero`) and written into every launch URL
  the menu commits, so a menu commit and a boot can never disagree.
- **The Esc menu** has a *Heroes* item with the same three cards. It changes the
  fighter mid-match (see above) and updates the remembered preference.
- A shared room link (`?room=…`) deliberately does **not** carry a hero: a
  joiner plays whoever the menu last picked. Only a boot URL the menu wrote
  (or a probe) carries `?hero=`.
- The hero cards render the hero's actual art — a cell of the sheet, or the
  hero's portrait rendered from the same source (Lia's `lia-portrait.png` is
  her Blender model at 4x density; Anands' is cut from her boards) — the
  sheet is the character, and a card that drew something else would be a
  card that lied.

## The art

Each hero's art has one source, and the game only ever loads what it made:

| Hero | Source | Made by | Ships |
|---|---|---|---|
| Lia | `art/lia/lia.blend` — an SNES-shaded 3D model in round tinted sunglasses, rig and one Action per clip | `scripts/make-hero-art.py lia` (see `art/README.md`) | `lia.png` + `lia.json` (packed, trimmed, every clip incl. both facings), `lia-portrait.png` |
| Anands | `art/anands/anands.blend` — her Tripo mesh (from her Gemini boards) on the same rig, her own clips | `scripts/make-hero-art.py anands` (with her boards' palette snapped back) | `anands.png` + `anands.json`, `anands-portrait.png`; the dragon ride `anands-dragon.png` is still cut from her boards |
| Jeffs | `art/jeffs/jeffs.blend` — his Tripo mesh (from his Gemini turnaround) on the same rig, every sword clip plus the item throw | `scripts/make-hero-art.py jeffs` | `jeffs.png` + `jeffs.json`, `jeffs-portrait.png`; his smoke canister's tumble `smoke-grenade.png` (from its model, `scripts/make-smoke-grenade-art.py`) |
| Ibiriki | `art/ibiriki/ibiriki.blend` — a Tripo mesh of his T-pose turnaround on the shared rig (the ball rigid on the chest), his sword and axe cut from his first model by Tripo's segmentation, his own clips (hews, Sunder, frenzy, dual wield, axe wind-up, stomp) and the heavy cartoon outline | `scripts/make-hero-art.py ibiriki` | `ibiriki.png` + `ibiriki.json`, `ibiriki-portrait.png`; the flying axe `ibiriki-axe.png` (rendered from his model's axe) |

- **The draw scale is the collider over the sheet's body height** (`bodyH`,
  default the cell height). Lia's cells are padded to whatever her raised
  sword needs, and that never changes her on-screen size.
- **Anands' boards are still the look every hero chases** (flat front
  elevation, a flat fill with a shade band on the far edge, a face turned to
  the viewer, chunky proportions). Her own sprites are rendered from a Blender
  model of them, and pass back through her boards' palette on the way out.
  The work log is [`docs/anands-art.md`](../docs/anands-art.md).
- **Every rendered hero's art draws its melee weapon — Lia's and Jeffs'
  sword, Anands' dagger — so they get the trail and no stand-in blade.** Their cuts, the uppercut and the massive are *move-driven* clips: the frame is
  her progress through the move, so the steel is where the hitbox is. The
  other heroes keep the walk cycle under `MeleeFx`'s drawn blade.
- **The gun follows the aim** (Lia's rifle, Jeffs' shotgun). The gun clips
  are *aim-banded*: nine
  elevations from straight up to straight down for the hold and the shot, five
  for the run (the stride keeps its clock when the band changes). The local
  fighter uses the live aim; a remote uses the snapshot's `aim` (see
  [netcode.md](netcode.md)).
- The rendered heroes also draw states the strips do not: the guard, the charge (standing and
  walking), jump and fall, and a left-facing twin of every pose.
  `scripts/art-probe.ts` counts every clip drawn in a live match and any frame
  that fell back to a generated placeholder (must be zero).

## The HUD

The stance badge names the actual weapon — SWORD/RIFLE for Lia, DAGGER/MACHINE
GUN for Anands, SWORD/SHOTGUN for Jeffs — because the stance is the slot and
the hero is the weapon in it. The foe panel's plaque adds the foe's hero. The
health bar is never tinted, whatever the hero. The item's charge pips sit in
the bottom-right corner above the ultimate meter, so a player reads "how much
item do I have left" at a glance.

## Bots

A bot's hero is **random per bot** by default, so a busy room exercises every
kit and the AI-vs-AI loop covers all three heroes' brains. `?botHero=`
(creator-only) pins the room's bots to one hero — how a probe measures the
dagger or the shotgun at thirty-two fighters. The bot brain is constructed with
its hero, and `EnemyBrain` picks its melee module (`MeleeBrain` for the sword,
`DaggerBrain` for the dagger), its ultimate module (`UltimateBrain` for the
hole, `DragonBrain` for the thrust, `BlossomBrain` for the storm, `RuptureBrain`
for the curse — and `AxeBrain`, the thrown weapon's release-to-throw trigger) and its item
behaviour from it — see [anands.md](anands.md) for the dagger's strategies and
[jeffs.md](jeffs.md) for the executioner's.

**Team roles are hero-aware.** A side's support is its most ranged kit —
Lia's rifle kites, while the dagger and the shotgun are blades first and hold
the line — and a jeffs support is a *smoke* support: it keeps the sword for
the last stand, holds its fire at band range (the shotgun cannot reach) and
smokes the vanguard when it is rushed. See [jeffs.md](jeffs.md).

## Not implemented

- More than four heroes. The registry (`HEROES` in `simulation/Heroes.ts`) is
  the single place a fourth is added.
- Shared heroes with the same ultimate. Ultimates are unique by design.
- Per-hero body sizes. Every hero collides as 32x48; a different collider is a
  wire and arena change, deliberately out of scope.
