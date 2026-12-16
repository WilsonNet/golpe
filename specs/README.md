# Specs

**These documents are the source of truth. The code is the implementation.**

Code is volatile — it gets refactored, rewritten and regenerated. Intent stated
in English survives all of that. When a spec and the code disagree, that is a
defect: either the code drifted, or the spec was not updated when the behaviour
was deliberately changed. Both are bugs, and both are fixed by making the two
agree again in the *same* change.

Every spec here states intent first and numbers second, because the intent is
what has to survive; the numbers are how this implementation currently achieves
it.

## Index

| Spec | Covers |
|---|---|
| [heroes.md](heroes.md) | The hero system: kits, the wire, hero select, and who exists |
| [interactions.md](interactions.md) | How hero-vs-hero rules are expressed: declared attributes, statuses, predicates, and the one rule for matchup exceptions |
| [anands.md](anands.md) | The dagger hero: stab spam, the thrust, the shoryuken, the dragon thrust, the trap |
| [jeffs.md](jeffs.md) | The executioner: the shotgun, the smoke grenade, and the Death Blossom |
| [ibiriki.md](ibiriki.md) | The bloodthirsty: the viking sword and Sunder, throwing axes, Bloodlust/Berserk, and Rupture |
| [items.md](items.md) | The kit's finite resource: charges, Lia's HE grenade, Anands' trap |
| [controls.md](controls.md) | Default bindings, rebinding, the Esc menu, and what a binding may never touch |
| [movement.md](movement.md) | Walking, jumping, dashing, wall jumps, the feel constants and why they hold |
| [combat.md](combat.md) | Stances, ranged attacks, damage, round lifecycle |
| [melee.md](melee.md) | Sword combat: frame data, blocking, parries, the butterfly, the Massive Strike |
| [ultimate.md](ultimate.md) | The black hole grenade: charge, the cinematic freeze, the field, no friendly fire |
| [arena.md](arena.md) | World bounds, platform layout, reachability rules, spawn points |
| [tilemap.md](tilemap.md) | The map format and the two platform skins: 9-slice autotiling, solid grids, props, and the map maker's contract |
| [map-maker.md](map-maker.md) | The map maker: the editor, themes, the play-test against bots, the checks, and publishing a map as a pull request with screenshots and a clip |
| [skybox.md](skybox.md) | The parallax backdrop: the hand-painted Waterfront, layer factors, animated falls, and how the depth is measured |
| [deathmatch.md](deathmatch.md) | 32 fighters, frags, respawns, the win condition, names, the podium |
| [play-of-the-game.md](play-of-the-game.md) | The end-of-match highlight: how a play is scored, how it is recorded, and the camera edit |
| [team-deathmatch.md](team-deathmatch.md) | Two sides, no friendly fire, wipe-out rounds, and the team colour scheme |
| [control-points.md](control-points.md) | TF2's symmetric 5CP: five points, adjacency locks, captures, forward spawns, overtime, and the mode's own map |
| [netcode.md](netcode.md) | Online-first model, rollback, reconciliation, the wire format, projectiles, bots |
| [lan.md](lan.md) | The host pack: one port, mDNS discovery, the LAN badge, the build/protocol gate, and its security boundary |
| [menu.md](menu.md) | The root menu: when it shows, how choices become URLs, hosting and joining |
| [waiting-room.md](waiting-room.md) | The opt-in waiting room: lobby, names, heroes, ready, live host rule edits, start |
| [audio.md](audio.md) | The soundtrack and sound FX: the loops, the bank, the mixer, and what plays when |
| [training-room.md](training-room.md) | The scriptable practice dummy, its beat format, and the agent API |
| [tutorial.md](tutorial.md) | The guided course: lessons, live opponents, honest counters, and the campaign layer it is built on |

## Rules

- **Change behaviour, change the spec, in the same commit.** A spec updated
  later is a spec nobody trusts.
- **State the intent, then the number.** "A jump must clear the ledge above it
  (136px)" outlives "JUMP_VELOCITY = -700".
- **Record why a number holds**, especially when other things depend on it.
  Gravity and jump velocity determine level reachability, so changing them
  silently breaks the arena.
- **Mark what is not built** explicitly as *Not implemented*, so a gap is never
  mistaken for a regression.
- Verify against the code with the `specs` skill before trusting any number here.
