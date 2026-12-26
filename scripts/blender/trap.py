"""Anands' trap: a steel jaw trap, rendered as a tumble and an opening.

    python3 scripts/make-trap-art.py      # renders and stitches the strip

The jungle animal trap of her art brief: two toothed jaws on a round base, a
leaf spring either side and a red pan in the middle. It is a model because it
is seen from many angles and in several poses: it tumbles through depth with
its jaws folded while it is thrown, and the jaws spread while it arms.

Output cells, in order (`make-trap-art.py` stitches them):
`FLIP_FRAMES` of one end-over-end flip, jaws folded, then `OPEN_FRAMES` of
the jaws spreading on the floor, the last of which is the live trap, then
`BITE_FRAMES` of them snapping shut on a pair of legs — twice over: first the
half that is behind the legs, then the near jaw that is in front of them.
`--save` also writes `art/props/trap.blend`.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import sprite_rig  # noqa: E402
from sprite_rig import Part  # noqa: E402

BLEND = os.path.join(sprite_rig.ROOT, "art", "props", "trap.blend")

FLIP_FRAMES = 16
OPEN_FRAMES = 6
BITE_FRAMES = 4
CELL = 84  # px; drawn at half size, like the fighters' sheets
PX_PER_M = 48
# Seen from a little above and turned off square: the springs run left and
# right, one jaw falls toward the viewer and the other stands up behind it.
VIEW_TILT_DEG = 24.0
VIEW_YAW_DEG = -66.0
# A jaw's lean from upright. Folded is not zero: the teeth interlock.
FOLDED_DEG = 9.0
OPEN_DEG = 80.0
# Shut on a shin rather than on the other jaw.
BITE_DEG = 20.0
AXIS_LEAN_DEG = 28.0

JAW_R = 0.5
HINGE_Z = 0.12
TEETH = 4

sprite_rig.PALETTE.update(
    {
        # (lit, shade, highlight), shades hue-shifted toward violet.
        "steel": ((0.62, 0.66, 0.72), (0.33, 0.34, 0.46), (0.94, 0.97, 1.0)),
        "tooth": ((0.95, 0.94, 0.88), (0.6, 0.58, 0.68), (1.0, 1.0, 1.0)),
        "base": ((0.25, 0.37, 0.36), (0.13, 0.18, 0.24), (0.42, 0.58, 0.55)),
        "rim": ((0.42, 0.85, 0.84), (0.2, 0.48, 0.58), (0.8, 1.0, 1.0)),
        "spring": ((0.8, 0.58, 0.3), (0.48, 0.29, 0.25), (1.0, 0.86, 0.56)),
        "pan": ((0.95, 0.27, 0.25), (0.58, 0.1, 0.24), (1.0, 0.7, 0.62)),
    }
)
sprite_rig.SHINY.update({"steel", "spring", "pan"})


def ring(r, z, n=32):
    return [(math.cos(2 * math.pi * k / n) * r, math.sin(2 * math.pi * k / n) * r, z) for k in range(n + 1)]


def finish(part, col):
    """Build a part with every face turned outward, or the ink hull is culled."""
    bmesh.ops.recalc_face_normals(part.bm, faces=part.bm.faces)
    return part.build(col)


def build_trap(col):
    root = bpy.data.objects.new("Trap", None)
    col.objects.link(root)

    base = Part("TrapBase")
    base.tube([(0, 0, 0), (0, 0, 0.07)], [0.46, 0.42], "base", sides=28, up=(1, 0, 0))
    base.tube(ring(0.45, 0.05), [0.035] * 33, "rim", sides=8, cap_start=False, cap_end=False)
    # The pan: the red thing in the middle you must not step on.
    base.tube([(0, 0, 0.07), (0, 0, 0.15)], [0.08, 0.08], "steel", sides=12, up=(1, 0, 0))
    base.tube([(0, 0, 0.15), (0, 0, 0.21)], [0.21, 0.18], "pan", sides=20, up=(1, 0, 0))
    for s in (-1, 1):
        # The leaf spring: a bowed strip running out from under each hinge.
        leaf = [(0, s * 0.4, 0.04), (s * 0.06, s * 0.56, 0.13), (s * 0.1, s * 0.72, 0.05)]
        base.tube(leaf, [(0.075, 0.022)] * 3, "spring", sides=8)
        base.box((0, s * JAW_R, HINGE_Z), (0.13, 0.09, 0.15), "steel", bevel=0.02)

    jaws = []
    for s in (-1, 1):
        jaw = Part("TrapJawL" if s < 0 else "TrapJawR")
        arc = [(0, math.cos(math.pi * k / 20) * JAW_R, math.sin(math.pi * k / 20) * JAW_R) for k in range(21)]
        jaw.tube(arc, [(0.042, 0.06)] * 21, "steel", sides=8, up=(1, 0, 0))
        for k in range(TEETH):
            # Half a tooth's pitch apart, so the two rows interlock when shut.
            a = math.pi * (k + 0.75 + (0.25 if s > 0 else -0.25)) / (TEETH + 0.5)
            at = Vector((0, math.cos(a) * JAW_R, math.sin(a) * JAW_R))
            inward = at * 0.88
            jaw.tube([at, (-s * 0.25, inward.y, inward.z)], [0.095, 0.012], "tooth", sides=6)
        jaws.append((s, jaw))

    parts = [finish(base, col)]
    hinged = []
    for s, jaw in jaws:
        ob = finish(jaw, col)
        parts.append(ob)
        hinged.append((s, ob))
    for ob in parts:
        ob.parent = root
    return root, hinged


def spread(hinged, deg):
    for s, ob in hinged:
        ob.matrix_local = Matrix.Translation((0, 0, HINGE_Z)) @ Matrix.Rotation(math.radians(s * deg), 4, "Y")


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sprite_rig.build_scene()
    scene = bpy.context.scene
    scene.name = "Trap"
    cam = scene.camera
    tilt = math.radians(VIEW_TILT_DEG)
    cam.location = Vector((0, -math.cos(tilt) * 20, math.sin(tilt) * 20))
    cam.rotation_euler = (math.radians(90) - tilt, 0, 0)
    cam.data.ortho_scale = CELL / PX_PER_M
    scene.render.resolution_x = CELL
    scene.render.resolution_y = CELL
    col = bpy.data.collections.new("Prop")
    scene.collection.children.link(col)
    return scene, col


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out = argv[argv.index("--out") + 1]
    scene, col = setup_scene()
    root, hinged = build_trap(col)
    yaw = Matrix.Rotation(math.radians(VIEW_YAW_DEG), 4, "Z")

    def shoot(i):
        scene.render.filepath = os.path.join(out, f"{i:02d}.png")
        bpy.ops.render.render(write_still=True)

    # The flip: clockwise on screen, about an axis leaning toward the camera,
    # through the folded trap's middle.
    spread(hinged, FOLDED_DEG)
    lean = math.radians(AXIS_LEAN_DEG)
    axis = Vector((math.sin(lean), math.cos(lean), 0))
    for i in range(FLIP_FRAMES):
        turn = Matrix.Rotation(2 * math.pi * i / FLIP_FRAMES, 4, axis)
        root.matrix_world = turn @ yaw @ Matrix.Translation((0, 0, -0.3))
        shoot(i)

    root.matrix_world = yaw
    for i in range(OPEN_FRAMES):
        t = i / (OPEN_FRAMES - 1)
        spread(hinged, FOLDED_DEG + (OPEN_DEG - FOLDED_DEG) * t * t)
        shoot(FLIP_FRAMES + i)

    # The jaw that leans +X is the near one from this yaw.
    near = next(ob for s, ob in hinged if s > 0)
    for half in ("behind", "front"):
        for ob in root.children:
            ob.hide_render = (ob is near) != (half == "front")
        for i in range(BITE_FRAMES):
            t = i / (BITE_FRAMES - 1)
            spread(hinged, OPEN_DEG + (BITE_DEG - OPEN_DEG) * t)
            shoot(FLIP_FRAMES + OPEN_FRAMES + i + (BITE_FRAMES if half == "front" else 0))
    for ob in root.children:
        ob.hide_render = False

    if "--save" in argv:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND)


if __name__ == "__main__":
    main()
