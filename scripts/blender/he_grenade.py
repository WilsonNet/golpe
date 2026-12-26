"""Lia's HE grenade: a 3D frag, and the fireball it goes off in.

    python3 scripts/make-he-grenade-art.py      # renders and packs both sheets

The grenade is a model because every frame of its tumble is a new angle. The
blast is one because a fireball is a *volume*: lumps of fire that swell past
each other, burn from white through orange to soot and break up into smoke.

Each lump is a displaced sphere shaded by one number, its heat. The shader
steps that number (nudged by the light and by noise) through a hard-edged ramp,
so the fire has the same flat bands as the fighters' toon look.

`--save` also writes `art/props/he-grenade.blend`, with the blast keyed by hand
at its peak (frames are posed by `pose_blast`, not by the timeline).
"""

import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

import sprite_rig  # noqa: E402
from sprite_rig import Part, srgb_to_linear  # noqa: E402

BLEND = os.path.join(sprite_rig.ROOT, "art", "props", "he-grenade.blend")

# ---- the grenade: one full flip, drawn at half size like the fighters
FLIP_FRAMES = 16
FLIP_CELL = 64  # px
FLIP_PX_PER_M = 64
AXIS_LEAN_DEG = 28.0

# ---- the blast. One metre is the damage radius, so the art cannot drift from
# the 130 px the server judges: the game scales a metre to the radius.
BLAST_FRAMES = 20
BLAST_CELL = 384  # px
BLAST_SPAN_M = 2.5
SEED = 7

sprite_rig.PALETTE.update(
    {
        # (lit, shade, highlight), shades hue-shifted toward violet.
        "he_body": ((0.5, 0.58, 0.27), (0.25, 0.29, 0.2), (0.78, 0.86, 0.5)),
        "he_groove": ((0.2, 0.23, 0.15), (0.12, 0.13, 0.13), (0.3, 0.34, 0.2)),
        "he_band": ((0.98, 0.78, 0.24), (0.72, 0.42, 0.18), (1.0, 0.95, 0.65)),
        "he_fuze": ((0.42, 0.44, 0.5), (0.2, 0.2, 0.29), (0.75, 0.78, 0.86)),
        "he_spoon": ((0.8, 0.82, 0.87), (0.46, 0.48, 0.6), (1.0, 1.0, 1.0)),
        "he_ring": ((0.95, 0.76, 0.36), (0.62, 0.42, 0.2), (1.0, 0.95, 0.66)),
    }
)
sprite_rig.SHINY.update({"he_body", "he_fuze", "he_spoon", "he_ring"})

BODY_R = 0.235
BODY_H = 0.29  # half-height of the egg


def egg(z):
    """The body's radius at height `z`: a little fuller below the middle."""
    k = max(0.0, 1 - (z / BODY_H) ** 2)
    return BODY_R * math.sqrt(k) * (1 - 0.1 * z / BODY_H)


def finish(part, col, outline):
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    ob = part.build(col)
    ob.modifiers["Outline"].thickness = outline
    return ob


def build_grenade(col):
    root = bpy.data.objects.new("HEGrenade", None)
    col.objects.link(root)
    body = Part("HEBody")
    zs = [-BODY_H * 0.97 + BODY_H * 1.94 * k / 16 for k in range(17)]
    body.tube([(0, 0, z) for z in zs], [egg(z) * 0.93 for z in zs], "he_groove", sides=24, up=(1, 0, 0))
    # The pineapple: raised steel blocks in rows, grooves showing between them.
    rows, cols = 4, 8
    for r in range(rows):
        z = BODY_H * (-0.66 + 1.32 * r / (rows - 1))
        radius = egg(z)
        slope = math.degrees(math.atan2(egg(z - 0.02) - egg(z + 0.02), 0.04))
        for c in range(cols):
            a = 360 * c / cols
            at = Vector((math.cos(math.radians(a)), math.sin(math.radians(a)), 0)) * radius * 0.95
            size = (0.07, 2 * math.pi * radius / cols * 0.8, 0.125)
            body.box((at.x, at.y, z), size, "he_body", rot=(0, -slope, a), bevel=0.02)
    # The yellow HE band, round the shoulder.
    top = BODY_H * 0.93
    body.tube([(0, 0, top - 0.03), (0, 0, top + 0.03)], [0.125, 0.115], "he_band", sides=20, up=(1, 0, 0))
    body.tube([(0, 0, top + 0.03), (0, 0, top + 0.12)], [0.085, 0.075], "he_fuze", sides=14, up=(1, 0, 0))
    body.box((0.015, 0, top + 0.14), (0.17, 0.11, 0.07), "he_fuze", bevel=0.015)
    # The spoon: over the fuze and down the side of the body.
    spoon = [(-0.04, 0, top + 0.19), (0.12, 0, top + 0.18), (0.25, 0, top + 0.03), (0.29, 0, -0.02)]
    body.tube(spoon, [(0.055, 0.018)] * 4, "he_spoon", sides=8, up=(0, 1, 0))
    ring = [
        (-0.17 + math.cos(2 * math.pi * k / 16) * 0.085, 0.0, top + 0.13 + math.sin(2 * math.pi * k / 16) * 0.085)
        for k in range(17)
    ]
    body.tube(ring, [0.02] * 17, "he_ring", sides=6, cap_start=False, cap_end=False)
    ob = finish(body, col, 0.024)
    ob.parent = root
    ob.location.z = -0.1  # spin about the whole thing's middle, not the egg's
    return root


def tumble(i):
    t = 2 * math.pi * i / FLIP_FRAMES
    lean = math.radians(AXIS_LEAN_DEG)
    axis = Vector((0, math.cos(lean), math.sin(lean))).normalized()
    # One roll about its own length per flip, so the spoon comes round.
    return (
        Matrix.Rotation(t, 4, axis)
        @ Matrix.Rotation(math.radians(-35), 4, "Z")
        @ Matrix.Rotation(t, 4, "Z")
    )


# ================================================================ the blast

# Heat bands, coldest first: (from this value up, sRGB).
HEAT_BANDS = [
    (0.0, (0.2, 0.16, 0.23)),
    (0.12, (0.31, 0.26, 0.33)),
    (0.23, (0.44, 0.38, 0.43)),
    (0.35, (0.5, 0.2, 0.2)),
    (0.42, (0.78, 0.2, 0.13)),
    (0.52, (0.96, 0.38, 0.1)),
    (0.66, (1.0, 0.62, 0.16)),
    (0.8, (1.0, 0.86, 0.36)),
    (0.93, (1.0, 0.98, 0.86)),
]


def fire_material():
    """Heat in the object colour's red, how eaten away it is in the green."""
    mat = bpy.data.materials.new("HEFire")
    mat.use_nodes = True
    mat.surface_render_method = "DITHERED"
    nt = mat.node_tree
    nt.nodes.clear()
    n, ln = nt.nodes.new, nt.links.new

    def math_node(op, a, b):
        node = n("ShaderNodeMath")
        node.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                node.inputs[i].default_value = v
            else:
                ln(v, node.inputs[i])
        return node.outputs[0]

    info = n("ShaderNodeObjectInfo")
    split = n("ShaderNodeSeparateColor")
    ln(info.outputs["Color"], split.inputs[0])
    heat, eaten = split.outputs[0], split.outputs[1]

    geo = n("ShaderNodeNewGeometry")
    cam = n("ShaderNodeVectorTransform")
    cam.vector_type, cam.convert_from, cam.convert_to = "NORMAL", "WORLD", "CAMERA"
    ln(geo.outputs["Normal"], cam.inputs[0])
    dot = n("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    dot.inputs[1].default_value = Vector(sprite_rig.LIGHT_CAM).normalized()
    ln(cam.outputs[0], dot.inputs[0])

    tex = n("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = 1.5
    tex.inputs["Detail"].default_value = 2.0
    coord = n("ShaderNodeTexCoord")
    ln(coord.outputs["Object"], tex.inputs["Vector"])
    grain = tex.outputs[0]

    lit = math_node("MULTIPLY", dot.outputs["Value"], 0.2)
    rough = math_node("MULTIPLY", math_node("SUBTRACT", grain, 0.5), 0.55)
    value = math_node("ADD", math_node("ADD", heat, lit), rough)

    ramp = n("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    els = ramp.color_ramp.elements
    while len(els) < len(HEAT_BANDS):
        els.new(1.0)
    for el, (at, colour) in zip(els, HEAT_BANDS):
        el.position = at
    for el, (at, colour) in zip(els, HEAT_BANDS):
        el.color = (*srgb_to_linear(colour), 1)
    ln(value, ramp.inputs[0])

    fire = n("ShaderNodeEmission")
    ln(ramp.outputs[0], fire.inputs["Color"])
    gone = n("ShaderNodeBsdfTransparent")
    mix = n("ShaderNodeMixShader")
    # Noise sits in about 0.25..0.75, so `eaten` 0..1 sweeps past both ends.
    ln(math_node("GREATER_THAN", grain, math_node("ADD", math_node("MULTIPLY", eaten, 0.65), 0.15)), mix.inputs[0])
    ln(gone.outputs[0], mix.inputs[1])
    ln(fire.outputs[0], mix.inputs[2])
    out = n("ShaderNodeOutputMaterial")
    ln(mix.outputs[0], out.inputs["Surface"])
    return mat


def build_blast(col):
    """The lumps: a ball of fire, tongues thrown out of it, and a rising cap."""
    rng = random.Random(SEED)
    mat = fire_material()
    lumps = []

    def lump(kind, direction, reach, size, heat, delay):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=4, radius=1.0)
        off = Vector((rng.uniform(-50, 50), rng.uniform(-50, 50), rng.uniform(-50, 50)))
        for v in bm.verts:
            p = v.co.copy()
            # Billows: rounded bulges with creases between them, not spikes.
            puff = 1 - abs(noise.noise(p * 1.7 + off)) * 1.6
            fine = 1 - abs(noise.noise(p * 3.9 + off)) * 1.6
            v.co = p * (0.74 + 0.24 * puff + 0.1 * fine)
        me = bpy.data.meshes.new(f"HE{kind}")
        bm.to_mesh(me)
        bm.free()
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.materials.append(mat)
        ob = bpy.data.objects.new(me.name, me)
        col.objects.link(ob)
        ob.rotation_euler = [rng.uniform(0, 6.28) for _ in range(3)]
        lumps.append(
            dict(
                ob=ob, kind=kind, dir=direction, reach=reach, size=size, heat=heat, delay=delay,
                spin=rng.uniform(-1, 1),
                # How long it burns, and when it starts to thin: each lump its
                # own, so the ball breaks up instead of fading as one slab.
                burn=rng.uniform(0.42, 0.78), thins=rng.uniform(0.3, 0.5),
            )
        )

    def around(k, n, jitter):
        a = 2 * math.pi * (k + rng.uniform(-jitter, jitter)) / n
        return Vector((math.cos(a), rng.uniform(-0.5, 0.3), math.sin(a)))

    lump("Core", Vector((0, 0, 0)), 0.0, 0.56, 1.12, 0.0)
    for k in range(9):
        lump("Ball", around(k, 9, 0.3), rng.uniform(0.42, 0.62), rng.uniform(0.27, 0.42), rng.uniform(0.94, 1.1), rng.uniform(0, 0.03))
    for k in range(16):
        lump("Rim", around(k, 16, 0.4), rng.uniform(0.66, 0.94), rng.uniform(0.13, 0.27), rng.uniform(0.84, 1.0), rng.uniform(0.0, 0.05))
    # Tongues: strings of shrinking lumps thrown past the edge of the ball, no
    # two alike. Even spacing and equal lengths read as a spiked mine.
    for k in range(13):
        d = around(k, 13, 0.45)
        far = rng.choice((0.85, 0.95, 1.1, 1.18))
        fat = rng.uniform(0.09, 0.2)
        droop = rng.uniform(-0.16, 0.12)
        for j in range(14):
            s = j / 13
            aim = d + Vector((-d.z, 0, d.x)) * droop * s
            lump("Tongue", aim, 0.55 + (far - 0.55) * s, fat * (1 - s) + 0.022, 1.08 - 0.12 * s, 0.0)
    return lumps


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def pose_blast(lumps, t):
    """The whole blast at `t` in 0..1: out hard, burn down, break into smoke."""
    for p in lumps:
        age = max(0.0, (t - p["delay"]) / (1 - p["delay"]))
        tongue = p["kind"] == "Tongue"
        out = 1 - (1 - min(1.0, age * (1.0 if not tongue else 1.4) + 0.16)) ** 4
        swell = 0.45 + 0.55 * out + 0.16 * age
        size = p["size"] * swell
        if tongue:
            size *= 1 - smooth((age - 0.1) / 0.32)
        else:
            size *= 1 - 0.75 * smooth((age - p["thins"]) / (1 - p["thins"]))
        at = p["dir"] * p["reach"] * (out + 0.14 * age)
        # Hot gas climbs, and drags its outside round as it goes.
        at = at + Vector((0, 0, 0.14 * age * age + 0.03 * age - 0.03))
        ob = p["ob"]
        ob.location = at
        ob.scale = [max(1e-4, size)] * 3
        ob.rotation_euler.y = p["spin"] * (1 + age * 1.6)
        cool = p["heat"] - 0.98 * smooth(age / p["burn"])
        eaten = smooth((age - p["thins"]) / (0.98 - p["thins"]))
        ob.color = (max(0.22, cool), eaten, 0, 1)
        ob.hide_render = size < 0.01 or age <= 0 and p["delay"] > 0


# ================================================================ rendering


def new_scene(name, cell, span_m):
    """A scene of its own, so building in a live Blender touches nothing else."""
    scene = bpy.data.scenes.new(name)
    if bpy.context.window:
        bpy.context.window.scene = scene
    with bpy.context.temp_override(scene=scene):
        sprite_rig.build_scene()
    scene.name = name
    scene.camera.location = Vector((0, -20, 0))
    scene.camera.data.ortho_scale = span_m
    scene.render.resolution_x = scene.render.resolution_y = cell
    col = bpy.data.collections.new(name)
    scene.collection.children.link(col)
    return scene, col


def shoot(scene, path):
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)


def render_flip(out):
    scene, col = new_scene("HEGrenade", FLIP_CELL, FLIP_CELL / FLIP_PX_PER_M)
    root = build_grenade(col)
    for i in range(FLIP_FRAMES):
        root.matrix_world = tumble(i)
        shoot(scene, os.path.join(out, f"flip-{i:02d}.png"))
    root.matrix_world = tumble(0)


def render_blast(out):
    scene, col = new_scene("HEBlast", BLAST_CELL, BLAST_SPAN_M)
    lumps = build_blast(col)
    for i in range(BLAST_FRAMES):
        pose_blast(lumps, i / BLAST_FRAMES)
        shoot(scene, os.path.join(out, f"blast-{i:02d}.png"))
    pose_blast(lumps, 0.2)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out = argv[argv.index("--out") + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    render_flip(out)
    render_blast(out)
    if "--save" in argv:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND)


if __name__ == "__main__":
    main()
