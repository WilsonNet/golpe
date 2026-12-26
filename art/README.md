# Hero art — edit in Blender, render to sprites

`art/<hero>/<hero>.blend` **is that hero's art** — Lia's, Jeffs', Anands' and Ibiriki's.
Every sprite they draw in-game, and their portraits on the menus and the
ultimate card, are rendered from these files. Open one, change anything,
save, run one command:

The arena's parallax backdrop is art too, and lives beside the heroes in
[`art/skybox/`](skybox/README.md): the hand-painted Waterfront, generated from
code. The wordmark is [`art/logo/`](logo/README.md): a construction badge on a
176 x 86 pixel grid in the same palette, in an ink or a cream plate. The
standable surfaces are a separate tile art set in
[`scripts/tilesets/`](../scripts/tilesets/CONTRACT.md), also generated from the
shared Waterfront palette — the map format and the two skins are specified in
[`specs/tilemap.md`](../specs/tilemap.md).

```bash
blender art/lia/lia.blend               # edit, then Ctrl+S   (or art/jeffs/jeffs.blend)
python3 scripts/make-hero-art.py lia    # render + pack → public/assets/lia.{png,json}, lia-portrait.png
```

| Hero | Source | Look module | Notes |
|---|---|---|---|
| Lia | `art/lia/lia.blend` | `scripts/blender/lia_build.py`, then `lia_detail.py` | Toriyama chibi swordswoman: teal ponytail, circlet, crimson tunic, sword and rifle |
| Jeffs | `art/jeffs/jeffs.blend` | `scripts/blender/jeffs_rig.py` · `jeffs_look.py` · `jeffs_clips.py` | the executioner, from his Gemini boards: a Tripo mesh of his T-pose turnaround, salt-and-pepper hair, charcoal trench coat, katana and pump shotgun. See *Jeffs* below. |
| Ibiriki | `art/ibiriki/ibiriki.blend` | `scripts/blender/ibiriki_rig.py` · `ibiriki_look.py` · `ibiriki_weapons.py` · `ibiriki_clips.py` | the bloodthirsty goblin-viking: a Tripo mesh of his T-pose turnaround, a rigid ball body with a painted face, the heavy cartoon outline, a viking sword and throwing axes cut from his first model. See *Ibiriki* below. |
| Anands | `art/anands/anands.blend` | `scripts/blender/anands_rig.py` (rig) · `scripts/blender/anands_clips.py` (weapons, clips) | **the flagship** — her Tripo mesh from her Gemini boards, rendered unlit and snapped back to her boards' palette (`art/anands/palette.json`). See *Anands* below and [`docs/anands-art.md`](../docs/anands-art.md). |

Every hero shares one skeleton, shader, camera and set of clip poses
(`scripts/blender/sprite_rig.py`); a hero's build module is only their
palette and their model.

Vite hot-reloads the PNG; refresh the page. Blender 4.4+ is required (5.2
tested — the scripts use slotted actions) and Python 3 with Pillow.

## The look, and where it comes from

The target is Toriyama by way of the SNES — Chrono Trigger, Dragon Quest III
and its HD-2D remake: chibi proportions (~2.6 heads), big dark eyes with one
hard shine, spiky clumped hair, heavy ink outlines, flat two-tone shading
with hue-shifted shadows. The technique is the Dead Cells pipeline: a real
3D model, toon-lit, rendered *small* with no anti-aliasing so every pixel is
a flat colour.

| What | Where in the .blend |
|---|---|
| Flat SNES shading | node group **LiaToon** — every material is one group node with *Lit*, *Shade*, *Highlight* colours. It lights a **camera-space normal flattened toward the viewer** (`Flatten`), so each shape is one flat fill with a shade band only along the edge facing away from the light — pixel-art shading, not form shading. `Flatten` up = flatter, `Shade Below` up = more shade; only hair, steel, gold and the gem get a highlight. The light direction is `LIGHT_CAM` in the build script (upper-left, frontal). |
| Ink lines | each part's **Outline** modifier (Solidify, flipped normals, `outline` material with back-face culling) — the inverted hull, for lines between overlapping parts. `make-hero-art.py` adds the silhouette line as a *selective outline* (ink tinted by the colour it borders) and removes single stray pixels. |
| The camera | **SpriteCam**, orthographic, 32 px per metre, **no tilt** — a flat front elevation like a drawn sprite. Don't move it: its centre is the collider's centre. (The **Key** sun is unused by the shader.) |
| Flat poses | limbs and swings stay in the picture plane: `SWING_DEPTH_DEG` keeps a blade's travel through the screen small, and every pose turns the head `HEAD_TO_VIEWER_DEG` toward the camera — body side-on, face to the viewer, the SNES convention. The reference is Anands' hand-drawn boards (`unprocessed-sprites/`). |

## Rules the game depends on

1. **Units: 1 m = 32 sprite px.** The fighter's collider is the *body box*:
   2 m × 3 m, feet at z = 0, centre at (0, 0, 1.5). A hero stands about 3 m
   tall (Lia exactly, Jeffs a little under). The game draws them at
   `PLAYER_HEIGHT / bodyH` — the body box, **never** the cell — so a longer
   sword or a raised blade grows the sprite's cell and never resizes them. `make-hero-art.py` measures
   this on every run (feet on the floor line, figure ≈ 96 px) and refuses to
   ship a render that broke it.
2. **The hero faces +X** inside the rig; the armature object is yawed −20°
   toward the camera, and the head a further −22°. Left-facing clips are mirrors made by
   the packer — never animate a left version.
3. **Every clip is an Action named `clip.<something>`**, and **every keyed
   frame is one sprite frame** (keys are 4 frames apart and constant
   interpolation — pose-to-pose). Its custom properties (Action editor → N
   panel → *Custom Properties*) tell the game what it is:

   | Property | Meaning |
   |---|---|
   | `lia_right` / `lia_left` | the game's clip names (`slash` / `slash-left`); must be `ClipName`s in `src/game/ecs/systems.ts` |
   | `lia_fps`, `lia_loop` | playback for clock-driven clips |
   | `lia_drive` | `"move"` = the frame is chosen by progress through the melee move, so the blade is where the hitbox is. Samples are evenly spaced over the move's whole duration (`lia_ms`) |
   | `lia_drive` = `"aim"`, `lia_bands` | an aim-banded clip (the gun): keys are laid out band-major — `lia_bands` equal runs, one per elevation from straight up to straight down — and the game picks the run from where the fighter aims. Keep every run the same length |
   | `lia_props` | `sword` (sword in hand), `rifle` (the gun in hands, sword on back), `none` (sword on back) |
   | `lia_ground` | the build planted the lowest sole on the floor for these poses; keep it there when you edit (the measurement will tell you) |

   `clip.portrait` is the menu/card hero shot, rendered at 4× density. (The
   properties keep their `lia_` prefix for every hero: it is the pipeline's
   namespace, where it started, not the character.)
4. **The weapon drives the hands.** The `weapon` bone holds the sword and the
   gun (named `Rifle`, `Shotgun` or `Gun`) (the right hand reaches its grip by IK). The off hand reaches
   `hand_ik.L` when `forearm.L`'s IK influence is keyed to 1 (two-handed
   swings, the rifle's fore-grip). To re-aim a swing, rotate the `weapon`
   bone; the arm follows. The swings were built from the game's own arc table
   (`SWING` in `src/game/render/MeleeFx.ts`), so the steel matches the trail.

## Common edits

- **Recolour** — select a part, Material tab, change *Lit* / *Shade* /
  *Highlight* on the LiaToon node. Keep shades hue-shifted (toward purple or
  red), not darker grey.
- **Reshape** — every part is its own mesh (`Head`, `Face`, `Hair`, `Torso`,
  `Skirt`, `Cape`, arms, legs, boots/shoes, `Sword`, the gun), parented to
  its bone. Edit Mode away; the Outline modifier follows.
- **Retime or repose a clip** — pick the action in the Action Editor, Pose
  Mode, change a key, `I` to re-key. Add a key 4 frames after the last to add
  a sprite frame; the game reads the new count from `<hero>.json`.
- **A new clip** — duplicate an action, rename it `clip.<name>`, set
  `lia_right`/`lia_left` to clip names the animation system knows. A brand new
  state also needs a line in `animationSystem`.

## Checking your work

```bash
python3 scripts/make-hero-art.py jeffs        # prints the scale measurement; fails if feet/height drift
pnpm exec vitest run src/game/render/heroAtlas.test.ts  # every rendered hero's atlas contract
tsx scripts/art-probe.ts --hero=jeffs         # in a live match: every clip drawn, zero fallbacks, the gun tracks the aim
```

## Starting over

`scripts/blender/<hero>_build.py` generated the first version of each file
procedurally (model, rig, materials, every clip). It refuses to overwrite
the .blend unless told to:

```bash
blender -b --factory-startup -P scripts/blender/jeffs_build.py -- --force   # DISCARDS every hand edit (and Jeffs' Tripo model)
```

**A new hero** is a new `<hero>_build.py` (copy Jeffs', change the palette
and the model), one line in `make-hero-art.py`'s `HEROES`, one in
`PACKED_SHEETS` (`render/assets.ts`) and the hero's `sheet` in
`simulation/Heroes.ts`.

Use it only to start over — the .blend, not the script, is the source of
truth once anyone has touched it.

**Scripting trap (Blender 4.4+):** actions are *slotted*. `action.fcurves` no
longer exists — keys live in `action.layers[].strips[].channelbags[].fcurves` —
and switching the rig's action also needs `animation_data.action_slot =
action.slots[0]`, or it plays nothing. Both scripts already do this.

## Jeffs — a Tripo mesh, Anands' pipeline

Built the way Anands was (the `ai-art-pipeline` skill), 2026-09-26.
`art/jeffs/jeffs.blend`:

| Collection | What it is |
|---|---|
| **Tripo** | **What ships.** `Jeffs.tripo` — the Tripo multi-view mesh of his A-pose turnaround (`unprocessed-sprites/jeffs-apose-v3.jpeg` → `art/jeffs/generated/jeffs-tripo-apose.glb`, 27.2k verts), skinned to `Rig`; `Sword` (the katana) and `Shotgun` (big, ×1.45) on the `weapon` bone, `SwordBack` (the katana sheathed) on the chest. Every `clip.*` action is his. |
| **Jeffs.primitive** (hidden) | The procedural primitive model he shipped with first (`jeffs_build.py`). Never renders. |

The modules, run in order in the live Blender (the .blend is the source once edited):

- `jeffs_rig.py` — `import_glb(path)` (bake, 3 m, front measured from the
  nose and turned to +X, UV seams merged), then `rig()`: Anands' procedure
  (`anands_rig.rig`) at his joints — the A-pose arms are weighted away from
  the body and dropped 25° more to rest.
- `jeffs_look.py` — `apply()`: he wears near-black, and the texture's coat,
  shirt, trousers and boots are one grey, so the **texture decides only skin
  and hair** (grey vs black) and **geometry decides the clothes** (below the
  cuff is boot, hugging a leg bone is trouser, the V on his chest is shirt,
  the rest is coat). Shading uses **bone-capsule normals** (each vertex's
  normal points away from its bones' axes): smoothed-copy normals left a
  generated coat's folds striped with shade.
- `jeffs_clips.py` — `build()`: the katana, the big shotgun and the sheath,
  every shared clip carried into his reach by `rebase` (the reach factor
  capped at 1.3: his 1.07 m arm at the full ×1.84 threw the grips off past
  his face), his own block and portrait grips (his shoulder sits 0.5 m above
  Lia's), the item throw, rig scale 0.97 for the contract.

His smoke canister is a model too: `scripts/blender/smoke_grenade.py`,
rendered by `python3 scripts/make-smoke-grenade-art.py [--save]` to
`public/assets/smoke-grenade.png` — 16 cells of one end-over-end flip about
an axis leaning toward the camera, with a roll about its length, so the
tumble goes through depth. `--save` writes `art/props/smoke-grenade.blend`.

Lia's meshes come from `scripts/blender/lia_detail.py`
(`blender -b art/lia/lia.blend -P scripts/blender/lia_detail.py -- --save`,
then `make-hero-art.py lia`). It replaces the mesh of each part by name and
leaves the rig, weights and clips alone, so it can be edited and re-run; mesh
edits made by hand in the .blend are overwritten by it. What to know:

- **Her face follows Toriyama's rules**: a sharp little wedge of a nose with one
  tick of ink, inked jaw and ear, one flat skin tone with a single hard shadow
  under the fringe (`face_shadows`), and a contour that is one clean sweep from
  temple to a small chin. Soft painted shading made her look like jelly; corners
  in the contour made her cheek jagged. A slim jaw, slim arched brows, a touch
  of lip and the `LOCK` of hair across the cheek keep her a woman: widen the jaw
  or thicken the brows and she reads as a man.
- **Her head is a stack of slices, not a ball** (`SKULL`: height, front, back,
  half-width, squareness). Reshape the face there; everything drawn on it is
  placed by a raycast (`on_face`) and follows. A wide painted strip
  needs a high `cross`, or the curve swallows its middle.
- **Swept shapes get 40% of the ink hull** (`SWEPT_INK`), rings and stitches
  none, through the `ink` vertex group. At full weight every sprite grew a
  pixel all round.
- **She wears round sunglasses, tinted only in the portrait** (`shades`, `eye`).
  The sprites get solid dark lenses: a light pixel in a dark circle there is a
  staring eye, and without a visible bridge and arms (`ARM_R`) the lenses are
  eye sockets. `PortraitGlass` adds the lighter tint, her eyes behind it and the
  glints. An object's `lia_only` property (`"portrait"` or `"sprite"`) tells
  `hero_render.py` which density draws it.

Lia's HE grenade and its fireball are models: `scripts/blender/he_grenade.py`,
rendered by `python3 scripts/make-he-grenade-art.py [--save]` to
`public/assets/he-grenade.png` and `he-blast.png`. One metre of the fireball is
the damage radius.

Anands' trap works the same way: `scripts/blender/trap.py`, rendered by
`python3 scripts/make-trap-art.py [--save]` to `public/assets/trap.png` — 16
cells of the flip with the jaws folded, 6 of them spreading, then the 4-frame
bite in two halves (behind and in front of the legs), at twice the drawn size. `--save` writes `art/props/trap.blend`.

## Ibiriki — a ball with a painted face

Built 2026-10-03 (the `ai-art-pipeline` skill). `art/ibiriki/ibiriki.blend`:
`Ibiriki.tripo` skinned to `Rig` (scale 0.89 for the contract), `Sword` and
`Gun` (the axe in hand) on the `weapon` bone, `AxeOff` (the second axe, for
the berserk dual wield and the Rupture stomp) on `forearm.L`.

- **Two models.** His first Tripo model held the sword and the axe in his
  fists. Tripo's **segmentation** split it into 13 parts
  (`generated/ibiriki-tripo-parts.glb`) and the weapons came off clean —
  `ibiriki_weapons.build()` reorients them into the rig's weapon convention
  and models a leather grip into the gap the fist left. The body was a poor
  rig, though: arms baked around the weapons, a face painted on a ball that
  had to be twisted to the camera — he stared at the player with both eyes
  while running sideways. The body that ships is a second model, from a
  **T-pose** board in his Gemini chat (`unprocessed-sprites/ibiriki-tpose-v1.jpeg`,
  front and back views only — the side views pointed a fist at the camera)
  through Tripo multi-view (`generated/ibiriki-tripo-tpose.glb`).
- `ibiriki_rig.py` — `import_tpose()` then `rig()`: Anands' procedure, then
  `rigidify_ball` — every vertex inside the ball (face included) rides the
  chest alone and the helmet the head, because a painted face must never
  stretch — and the arms dropped 58° to rest against the ball's flank.
- `ibiriki_look.py` — `apply_tpose()`: his eyes are a handful of texels on a
  sprite-sized mesh, so a per-face family vote erases them; the **texture
  drives LiaToon per texel** (linear filtering), the shade threshold drops
  to 0 (the ball otherwise sits half in shade), and the ink hull is
  `OUTLINE_TPOSE_M` 0.06 m — the user's call, from Tripo's cartoon preview —
  with `palette.json`'s `outline_px: 2` thickening the packed silhouette.
- `ibiriki_clips.py` — `build()`: the shared clips rebased to his short
  reach, the torso's twist damped (`TORSO_DAMP`, or the ball turns the face
  away), the head's yaw cancelled and the chest set to `CHEST_TURN_DEG` −8:
  **near profile, one eye leading**. The grips are pushed forward
  (`GRIP_FORWARD_Y`) so the steel does not vanish into the ball. His own
  clips: the hews, Sunder's raise and chop, the frenzy (dual wield), the axe
  wind-up, the stomp, berserk idle and walk.
- His flying axe is the model too: `ibiriki_weapons.render_axe_sprite()` →
  `public/assets/ibiriki-axe.png`.

## Anands — the flagship

Anands is built to a higher bar than Lia and Jeffs: her Gemini boards are the
target. The work log is [`docs/anands-art.md`](../docs/anands-art.md).

`art/anands/anands.blend`:

| Collection | What it is |
|---|---|
| **Tripo** | **What ships.** `Anands.tripo` — her Tripo multi-view mesh from the T-pose turnaround (27.4k verts), skinned to `Rig` (the shared bone names and IK at *her* joints, arms dropped to rest after weighting), shaded with LiaToon colour families by `anands_look.py` (`Anands.tripo.normals`, hidden, lends it smoothed normals). `Dagger` and `Gun` ride the `weapon` bone, `DaggerL` her left forearm. Every `clip.*` action is hers. |
| **Tripo.armsdown** (hidden) | The first, arms-down Tripo mesh — kept as a fallback. Never renders. |
| **Reference** | Her turnaround from the board's "Idle Stance (Full 360)" row (`art/anands/reference/`), as blueprints behind the model in orthographic views (face-on in Numpad 3, profile in Numpad 1). `BodyBox` is the collider; `Anands.hunyuan` (hidden) an early image-to-3D guide. Never renders. |
| **Anands**, **Anands.parts** | The hand blockout from before the Tripo mesh (`scripts/blender/anands_model.py`) — kept as a fallback. Never renders. |

Render and pack exactly like the others:

```bash
python3 scripts/make-hero-art.py anands      # → public/assets/anands.{png,json}, anands-portrait.png
tsx scripts/art-probe.ts --hero=anands       # every clip drawn in a live match, zero fallbacks
```

What `make-hero-art.py` does for her and not for Lia and Jeffs: when
`art/<hero>/palette.json` exists, each frame is snapped to that palette
(`board_look`); its `lift` / `inner_ink` flags add a saturation lift and inner
ink lines for an *unlit textured* render — off for her now that she is
toon-shaded.

The scripts that built the file (all run in the live Blender through the
Blender MCP; the .blend is the source once edited):

- `anands_rig.py` — `rig(tpose=True)`: her `Rig` and skin weights (weighted in T-pose, then `drop_arms` makes arms-down the rest pose) (merge the GLB's
  UV-seam splits first — heat weighting fails on 1000+ islands — and
  `heal_weightless` gives the ~300 weightless pack vertices their neighbour's
  weights, or a knocked-down Anands grows a strand back to where she stood).
- `anands_look.py` — `apply()`: the texture turned into LiaToon colour
  families in her boards' colours, the ink hull, smoothed shading normals.
- `anands_clips.py` — `build()`: the render scene, both daggers and the
  machine gun, the shared clips carried into her reach (`adapt`), and her
  stab, shoryuken, thrust wind-up, thrust dash and trap throw.
- `anands_model.py` — the blockout, and `compare()`: render front/side/back
  for `scripts/anands-compare.py` (board | model, silhouette IoU).

`unprocessed-sprites/anands-tpose.jpeg` is the T-pose turnaround the shipped
mesh was generated from. The whole pipeline, for the next hero, is the
`ai-art-pipeline` skill.
