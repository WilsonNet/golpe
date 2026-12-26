# Jeffs, the Executioner

**Intent:** a point-blank executioner and a smoke-and-mirrors schemer. Where Lia
reads and guards and Anands takes the initiative, Jeffs *ambushes*: the shotgun
is the closest weapon in the game — lethal at touch, useless at range — and the
smoke grenade is what lets him decide the distance. He is the sword's oldest
trick — the blade — in the coat of a hired gun.

The visual reference is his Gemini board (`unprocessed-sprites/jeffs-actions.jpeg`,
and the A-pose turnaround `jeffs-apose-v3.jpeg`): a chunky middle-aged man in a long
dark charcoal trench coat to the knee, the collar up, a black shirt, dark
trousers and black boots, short salt-and-pepper hair (black, grey at the
temples and in streaks), stubble — and a **katana**. The katana is the look
of *the sword*, not a new weapon: its reach and frame data are the sword's.
His shotgun is drawn **big** — the thickest arms in the game carry the biggest
gun. He is drawn from a Blender model (`art/jeffs/jeffs.blend` — a Tripo mesh
of that turnaround on the same rig and clips as Lia) — see
[heroes.md](heroes.md#the-art) and `art/README.md`.

## The sword (melee stance)

Jeffs carries **the sword, unchanged** — `MELEE_WEAPONS.sword`: the slash
chain, the uppercut, the block, the Massive Strike. The blade is the kit's
honest answer at any range where the shotgun has no business; it is the same
frame data as Lia's, because a blade that changed its timing per wielder would
be two weapons wearing one name. The double-tap dash is the sword's.

## The shotgun (gun stance)

Reaper's Hellfire Shotguns, tuned to this game's scale: a slow, lethal,
cone-spread burst.

| Stat | Value |
|---|---|
| Pellets | 6 |
| Cooldown | 900ms (vs the rifle's 250) |
| Damage per pellet | 17 (102 if all six land) |
| Pellet speed | 900 px/s |
| Spread | ±16°, six fixed angles |
| Falloff | full ≤ 60px → 3 per pellet by 200px |
| Magazine | 5 shells |
| Magazines per life | 5 |
| Reload | shell-by-shell — 1300ms for the rack from empty, 1200ms per shell after |

- **The delay is the whole weapon.** Nine hundred milliseconds between shots
  is nearly four pistol shots and over eight machine-gun rounds — a missed
  blast is a window the room can walk through. The shotgun is a *commitment*
  weapon, like the Massive: you fire when you are sure, or you pay.
- **Point blank is lethal.** Six pellets at touching range all land: 102
  damage, a one-shot kill against a full bar. The weapon's entire identity is
  in that number — a shotgun that needed two blasts at touching range would be
  a slow pistol. The one-shot is the whole point of walking into smoke.
- **The spread is the range.** The cone is fixed at the muzzle, so distance
  *is* the miss: at 60px every pellet connects; by a hundred px the edge
  pellets are leaving a 32px body and only the middle four land; by 500px the
  fan has drifted off even the middle. No randomness — the six angles are
  fixed, so both sides spawn the same pattern from the same aim and the
  client's prediction never disagrees with the server's.
- **And the falloff is the range too.** A pellet that lands at a distance does
  less damage: the full 17 within 80px of the muzzle, sliding linearly down to
  a 4-per-pellet floor by 200px. This is the second, standard shotgun lever —
  TF2's scattergun falls 175%→53% over distance, Reaper's hellfire to about a
  third — and it is what makes the blast a point-blank weapon rather than a
  cone-shaped rifle: at 100px the four pellets that connect are at ~15 each
  (59, most of a bar, follow-up territory), at 140px about half a bar, at
  200px a warning shot. Only the shotgun has a falloff; the rifle and the machine gun
  deal their card damage at any range, and a shotgun pellet that never left
  the muzzle hurts for the full 17.
- **Pellets are bullets.** Each is an ordinary server-owned bullet: blocked
  by a front guard, stopped by geometry, dead-reckoned by the client. Six
  pellets into a raised guard is six absorbed shots.
- **Five shells, TF2's reload.** The shotgun loads one shell at a time, the
  rack from empty the slow one, and firing mid-reload keeps the loaded shells
  and loses only the shell being loaded. Each shell takes **longer than the
  900ms between blasts**, so the gun can never keep up with its own trigger:
  an emptied shotgun is a long silence, and a shell loaded mid-fight is a
  shell that can be fired the moment it lands. See [combat.md](combat.md) for
  the reload rules every weapon shares.
- **Five magazines per life — one more than the other guns.** The shotgun
  spends a whole blast (all five shells) to whiff, and the shell-by-shell
  reload is the longest silence in the game, so the extra rack is how a
  point-blank finisher stays a real option after a couple of missed blasts —
  the one-shot stays lethal, it just does not run dry as fast. See
  [combat.md](combat.md) for the magazine economy.
- **Feeds the meter like any bullet.** The shotgun is an ordinary weapon; a
  point-blank kill pays the ultimate.

## The smoke grenade (item)

A thrown canister that pops into a **vision cloud** — Counter-Strike's smoke
at this game's scale, and the trap's structural cousin: a server-placed world
object that travels in the snapshot in full, single-use, and is drawn per the
side that is looking at it.

- **Two per life.** The smoke hides — it does not hurt — so it gets the
  grenade's two charges, not the trap's three. Charges reset on respawn and
  round reset; a dead Jeffs' clouds leave the floor with him.
- **Thrown, then planted.** The canister arcs like the HE grenade (700 px/s,
  gravity 900, 0.4 restitution bounce) and its fuse runs out after 900ms;
  where it stops, the cloud blooms. A canister that is still rolling when the
  fuse ends blooms where it is — smoking mid-air is a real throw.
- **The cloud:** 200px radius, lasting 6.5s, anchored where it bloomed. The
  cloud is drawn as a deep dark grey — a wall that reads as a wall, not a
  light fog — scaled so the visible smoke matches the zone it conceals.
- **Allies see through it.** Your own smoke and every teammate's is drawn at a
  fraction of full opacity — a near-transparent haze that reads as "your
  smoke" without hiding the fight behind it, edged by a two-tone line that
  shows on any backdrop. The side a cloud belongs to is
  the same `sameTeam` predicate the friendly-fade of traps uses.
- **Enemies see a wall.** A hostile cloud is full-strength: layered, drifting
  puffs of dark grey that read as *something is in there* and hide exactly
  what. It is the point of the item — the enemy cannot count you, cannot see
  whether you are still there, cannot read how many walked in.
- **Ally smoke hides the people inside.** A fighter standing inside a cloud
  that belongs to *their own side* is invisible to everyone hostile to them:
  no sprite, no shadow, no nameplate, no health bar — the enemy cannot know
  *someone* is even in the smoke, never mind who. "Who is in the smoke" is
  the question the cloud exists to make unanswerable — the thrower
  can walk into their own smoke to vanish, and a teammate caught mid-retreat
  can be swallowed by a friendly cloud. The concealment breaks on a
  **commit**: a swing, a shot or an item use pops the fighter back at the
  ghost's low opacity for **150ms**, still with no shadow or nameplate — a
  glimpse of the attack, not a target to re-acquire. The local fighter
  ghosts for themself, standing in their own smoke: the fade is the cue that
  *you* are invisible right now, and it leaves you exactly where you are
  standing.
- **Enemy smoke hides nobody.** Walking into a cloud the *enemy* threw does
  not conceal you — you are in their smoke, their side can see you plainly,
  and your own side sees you too. The concealment belongs to the smoke's
  owner, which is the whole trade of the item: it is a *friendly* tool, not a
  neutral one.
- **It stops nothing.** No damage, no bullets blocked, no movement. The smoke
  is pure vision — the trap roots, the smoke *lies*.
- The one-shot visual (the canister's bloom puff) is client-side, edge-detected
  on new cloud ids like the singularity's detonation; a dropped datagram costs
  a puff, never the concealment, which is re-derived from the cloud list every
  snapshot.

## The Death Blossom (ultimate)

Reaper's Death Blossom, at this game's scale: the caster stops, and for two
seconds the world around them is a storm of gunfire. **Every ultimate gets the
announcement** — the same 1100ms freeze and portrait card the black hole has.

- **It is the cheap ultimate.** The blossom arms at **65** charge instead of a
  full 100 and fills **1.3×** as fast per source — a jeffs fighter is armed
  sooner from the same damage. A point-blank, interruptible, self-centred storm
  is a shorter commitment than a lob or a ride, so it earns faster; the HUD
  shows the smaller target (`37/65`), which is how a player reads it.
- **Casting:** hold R to aim. There is nothing to aim — the preview is a
  pulsing **ring at the blast radius** around the caster, because for a radial
  ultimate the radius is the information. Release to cast.
- **The channel:** after the freeze, the caster spins in place for **2000ms**.
  Walk speed is halved and dash, jump, block, stance and the sword are all
  unavailable for the whole channel — the storm is a commitment, exactly like
  Reaper's. **An airborne cast stops in the air:** gravity is suspended while
  the caster is off the floor, so an air Death Blossom holds the caster at the
  height it was cast for the whole channel — Reaper's hover — and walking off a
  ledge mid-spin leaves him floating there until the storm ends. The hover is
  not an immunity: the caster can still be shot, can still be sworded, can be
  carried by a black hole (the grip beats the hover, exactly as it beats a
  dash), and a knockdown ends the hover with the storm — the fall resumes from
  the height the storm was cut.
- **The storm:** every **250ms**, every enemy within **260px** of the caster
  with **line of sight** takes **13 damage** — 104 over the full channel, a
  full bar. A foe who stands in the storm dies; a foe who dashes out of the
  ring, or ducks behind a platform, or knocks the caster down, lives.
- **It pays nobody.** The storm feeds no meter and no Play of the Game burst —
  the ultimate is the one weapon that cannot feed itself, exactly like the
  hole and the dragon.
- **No friendly fire.** Allies walk through the storm untouched — the one
  `hostile` predicate, as always.
- **The one interrupt: a knockdown.** The channel is not stopped by ordinary
  hitstun — a slash's 190ms is a blink inside two seconds — but the big CC
  ends it instantly: the chain's finisher, the thrust, the dragon thrust, the
  shoryuken, a Massive's blast. That is the counterplay, and it is why the storm reads as a
  threat rather than a win button: the answer is the same read the sword has
  been teaching since the first match — commit the knockdown, or die.
- **A launch ends it at the launch.** The shoryuken and the uppercut owe their
  knockdown to the floor, but the storm stops the tick they connect: its hover
  would otherwise hold the caster in the air and the floor would never collect.
  Jeffs can still safe-fall the knockdown; the storm is gone either way.
- **A blade or dragon that lands the interrupt denies the blossom** — the
  shoryuken, the thrust, the uppercut, the chain's finisher. The meter
  was spent at the release and the channel is over, so the fighter who cut it
  short gets the comic-book **DENY** splash, the scoreboard counter and the
  reel note — the same loud deny a guard or a mid-hold kill earns.
- **The spin is simulated, the damage is not.** `blossomTimer` rides in
  `PlayerPosition` and both sides tick it — a client predicts its own spin
  exactly as it predicts a dash — while the interval damage is the server's
  alone, like the black hole's ticks. The whole channel (the walk slow, the
  hover, the gates, the interrupt) is shared code; only the hurt is the
  server's.
- **The draw:** a spinning storm — the caster's sprite rotated at full spin,
  radial streaks of gunfire, muzzle flashes circling, shell casings arcing
  away, smoke and sparks — the heaviest particle budget in the game, because
  the ultimate is the one moment the room is allowed to be loud.

## The AI

`EnemyBrain` picks Jeffs' modules: the **sword's** `MeleeBrain` (the blade is
the blade), a new **BlossomBrain** for the ultimate and a smoke behaviour in
the coordinator.

- **BlossomBrain** holds the button when the storm pays: two or more foes
  within ~240px of the caster, a team fight (a foe *and* an ally in the ring —
  the enemy is committed), a finisher inside the ring, an outnumbered fight,
  or a meter held ready for ten seconds (the patience rule the hole shares).
  It never overrides the aim — there is nothing to aim. It **waits out a
  readied knockdown**: a foe inside the ring mid-startup of the finisher, the
  thrust, the shoryuken or a massive would end the channel the moment it
  lands, so a storm thrown into that tell is a storm that dies unborn.
- **The executioner's stance.** The sword is the default at every range; the
  shotgun is a *point-blank finisher* — a jeffs bot pulls it at ~100px when
  the blast is the answer (a reeling foe is a free blast; a killshot is worth
  the gamble; both rolled once per approach), fires once, and holsters again
  so the sword covers the 900ms cooldown. A jeffs bot that kited with the
  shotgun at range would never hit anything, so the gun never comes out
  beyond the blast range at all.
- **The smoke, three plays.** (1) *The combo:* the moment the blossom is
  held, the bot smokes its own feet — the cloud blooms during the hold and
  the cinematic freeze, so the channel starts inside friendly smoke and the
  enemy cannot see the caster to shoot them through the storm. (2) *The team
  play:* an ally being rushed gets a smoke lobbed onto them — the cloud is
  *their* ally smoke, so they vanish from the enemy's screens mid-fight.
  (3) *The panic button:* hurt or outnumbered, the bot smokes its own feet
  and vanishes while still seeing everything. The aim is straight down for
  the self-smokes and a solved lob (`smokeLobAngle`) for the team play.

Every hero's bot knows the anti-spam guard too: when a hostile round is
heading at it (`incomingFire`) and the meter is not yet armed, the melee
module holds a guard instead of dodging — eating the stream and farming the
charge the guard now pays. The blossom's low cap makes this tactic pay off
soonest, which is the point: a jeffs bot baits a streamer into handing it a
storm.

## The art

`art/jeffs/jeffs.blend` is the source; `python3 scripts/make-hero-art.py
jeffs` renders it into `jeffs.png` + `jeffs.json` (a packed atlas of every
clip, both facings) and `jeffs-portrait.png`. He shares Lia's skeleton,
shader, camera and every clip's poses (`scripts/blender/sprite_rig.py`), so
he plays every clip the animation system picks — the sword's cuts driven by
move progress, the shotgun banded by aim — and only his look is his own
(`scripts/blender/jeffs_build.py`): the long coat skirt that ends above the
knee, coat tails on the cape bone that flap with the stride, a pump shotgun
stubbier than Lia's rifle, a sword on his back in the gun stance.
