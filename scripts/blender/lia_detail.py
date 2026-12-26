"""Lia's detail pass: richer meshes on the same skeleton.

    blender -b art/lia/lia.blend -P scripts/blender/lia_detail.py -- --save

`lia_build.py` made her out of plain solids. This replaces the *mesh* of each of
her parts, by name, and nothing else: bones, weights, clips, palette and
proportions stay, so her silhouette and every animation are the ones that were
already right. (The one exception is the portrait: `portrait_gaze`.) Running it again replaces its own work, so edit and re-run.

What it changes is what a close look finds: tinted sunglasses with
eyes behind them instead of buttons, fingers instead of mittens, a laced tunic with pleats,
plated shoulder, strapped boots, a fullered sword.

Sizes are chosen for the sprite: 1 px is 0.031 m, so anything thinner than that
is for the portrait, which is four times as dense.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Quaternion, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import sprite_rig  # noqa: E402
from sprite_rig import FLAT, PALETTE, SHINY  # noqa: E402

PALETTE.update(
    {
        "skin": ((1.00, 0.84, 0.68), (0.90, 0.58, 0.50), (1.00, 0.93, 0.84)),
        "neck": ((0.90, 0.62, 0.47), (0.78, 0.46, 0.38), (0.90, 0.62, 0.47)),
        "face_skin": ((1.00, 0.81, 0.62), (0.90, 0.58, 0.50), (1.00, 0.93, 0.84)),
        "hair": ((0.22, 0.80, 0.74), (0.10, 0.45, 0.56), (0.62, 0.98, 0.88)),
        "tunic": ((0.86, 0.18, 0.24), (0.52, 0.09, 0.26), (1.00, 0.46, 0.44)),
        "cape": ((0.98, 0.94, 0.84), (0.72, 0.66, 0.78), (1.00, 1.00, 1.00)),
        "leather": ((0.62, 0.36, 0.20), (0.38, 0.19, 0.14), (0.80, 0.52, 0.30)),
        "belt": ((0.45, 0.27, 0.17), (0.27, 0.14, 0.12), (0.60, 0.40, 0.26)),
        "tights": ((0.20, 0.22, 0.40), (0.10, 0.10, 0.24), (0.34, 0.36, 0.58)),
        "gold": ((1.00, 0.82, 0.32), (0.78, 0.50, 0.16), (1.00, 0.96, 0.70)),
        "steel": ((0.80, 0.86, 0.94), (0.46, 0.52, 0.68), (1.00, 1.00, 1.00)),
        "gunmetal": ((0.36, 0.38, 0.46), (0.18, 0.18, 0.26), (0.58, 0.62, 0.72)),
        "wood": ((0.66, 0.40, 0.22), (0.42, 0.22, 0.16), (0.82, 0.56, 0.34)),
        "gem": ((0.72, 0.44, 1.00), (0.42, 0.18, 0.82), (0.95, 0.85, 1.00)),
        # A blade's hollow, and the leather a glove is stitched from.
        "fuller": ((0.52, 0.59, 0.76), (0.36, 0.40, 0.58), (0.70, 0.78, 0.92)),
        "glove": ((0.70, 0.42, 0.24), (0.42, 0.21, 0.16), (0.86, 0.58, 0.34)),
    }
)
SHINY.update({"hair", "gold", "steel", "gem"})
FLAT.update(
    {
        "lens": (0.09, 0.07, 0.17),
        "lens_low": (0.27, 0.16, 0.38),
        "lens_glint": (0.66, 0.70, 0.94),
        # Her eyes, as the lens colours them.
        "tint_white": (0.60, 0.49, 0.76),
        "tint_iris": (0.44, 0.24, 0.78),
        "brow": (0.06, 0.27, 0.36),
        "skin_shadow": (0.86, 0.56, 0.42),
        "lip": (0.84, 0.36, 0.34),
        "skin_line": (0.50, 0.24, 0.20),
        "tunic_seam": (0.43, 0.06, 0.22),
    }
)

# ================================================================ helpers
# How much of the ink hull a swept shape gets. `lia_build.py`'s tubes came out
# with their faces inward, which hid their hull, and her light line at sprite
# size is that accident. At full weight she gains a pixel all round; at this
# one the hull is under half a pixel there and still a hairline in the portrait.
SWEPT_INK = 0.4


class Part(sprite_rig.Part):
    """A part that remembers which of its vertices were swept or are trim."""

    def __init__(self, name):
        super().__init__(name)
        self.swept, self.plain = set(), set()

    def tube(self, *args, **kwargs):
        before = set(self.bm.verts)
        super().tube(*args, **kwargs)
        self.swept |= set(self.bm.verts) - before


class trim:
    """Whatever is built inside gets no ink line of its own: a ring or a stitch
    is thinner than the line would be, and inked it turns to specks."""

    def __init__(self, part):
        self.part = part

    def __enter__(self):
        self.before = set(self.part.bm.verts)

    def __exit__(self, *_):
        self.part.plain |= set(self.part.bm.verts) - self.before


def patch(part, centre, shape, on, mat, rings=4):
    """A filled outline laid on a surface. `shape` is a loop of (u, v) round
    `centre`; `on(u, v)` puts a point on the surface."""
    bm = part.bm
    before = set(bm.verts)
    cu, cv = centre
    mid = bm.verts.new(on(cu, cv))
    prev = None
    n = len(shape)
    for r in range(1, rings + 1):
        k = r / rings
        ring = [bm.verts.new(on(cu + (u - cu) * k, cv + (v - cv) * k)) for u, v in shape]
        for i in range(n):
            j = (i + 1) % n
            if prev is None:
                bm.faces.new((mid, ring[i], ring[j]))
            else:
                bm.faces.new((prev[i], ring[i], ring[j], prev[j]))
        prev = ring
    part._assign(before, mat)


def ribbon(part, path, widths, on, mat, cross=2):
    """A flat stroke along `path` on a surface, `widths` thick at each point. A
    wide one needs a higher `cross`, or it cuts through the surface's curve."""
    bm = part.bm
    before = set(bm.verts)
    pts = [Vector((u, v)) for u, v in path]
    rows = []
    for i, p in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        side = Vector((-d.y, d.x)).normalized() * widths[i] / 2
        rows.append([bm.verts.new(on(*(p + side * (1 - 2 * k / cross)))) for k in range(cross + 1)])
    for a, b in zip(rows, rows[1:]):
        for k in range(cross):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    part._assign(before, mat)


def loft(part, sections, mat, sides=48, radius=lambda az, k: 1.0):
    """An open wall through elliptical `sections` of (cx, rx, ry, z); `radius`
    bends it: pleats, folds."""
    bm = part.bm
    before = set(bm.verts)
    rings = []
    for k, (cx, rx, ry, z) in enumerate(sections):
        ring = []
        for i in range(sides):
            az = 2 * math.pi * i / sides
            f = radius(az, k / (len(sections) - 1))
            ring.append(bm.verts.new((cx + math.cos(az) * rx * f, math.sin(az) * ry * f, z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((a[i], a[j], b[j], b[i]))
    part.swept |= set(bm.verts) - before
    part._assign(before, mat)


def ring_tube(part, centre, rx, ry, r, mat, sides=8, n=24, tilt=0.0):
    pts = []
    for k in range(n + 1):
        a = 2 * math.pi * k / n
        pts.append(Vector(centre) + Vector((math.cos(a) * rx, math.sin(a) * ry, tilt * math.cos(a))))
    with trim(part):
        part.tube(pts, [r] * (n + 1), mat, sides=sides, cap_start=False, cap_end=False)


def swap(part, name, outline=True, smooth=True):
    """Give the object `name` this part's mesh, keeping the object itself."""
    bmesh.ops.recalc_face_normals(part.bm, faces=[f for f in part.bm.faces])
    ob = bpy.data.objects[name]
    ink = {1.0: [], SWEPT_INK: []}
    for i, v in enumerate(part.bm.verts):
        if v not in part.plain:
            ink[SWEPT_INK if v in part.swept else 1.0].append(i)
    tmp = bpy.data.collections.new("lia-detail-tmp")
    new = part.build(tmp, outline=outline, smooth=smooth)
    mesh, count = new.data, len(new.data.materials)
    old = ob.data
    for user in [o for o in bpy.data.objects if o.data is old and o is not new]:
        user.data = mesh
        mod = user.modifiers.get("Outline")
        if mod:
            mod.material_offset = mod.material_offset_rim = count - 1
        user.vertex_groups.clear()
        group = user.vertex_groups.new(name="ink")
        if mod:
            # After `clear`, which also blanks the modifier's reference.
            mod.vertex_group = group.name
            mod.thickness_vertex_group = 0.0
        # The weights live in the mesh, which a second user already shares.
        for weight, verts in ink.items():
            group.add(verts, weight, "REPLACE")
    bpy.data.objects.remove(new)
    bpy.data.collections.remove(tmp)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    mesh.name = name
    return ob


# ================================================================ the head
# The skull in slices, top to bottom: height, how far the front and the back
# reach, half the width, and how square the slice is (2 is an ellipse). A round
# cranium, then one clean sweep from the temple to a small chin. No dip at the
# eye and no corner at the cheekbone: at the portrait's size a kink there is a
# jagged cheek. The jaw's taper and its ink line give the face its structure.
SKULL = [
    (2.400, 0.16, -0.02, 0.09, 2.0),
    (2.340, 0.30, -0.14, 0.22, 2.0),
    (2.240, 0.395, -0.23, 0.325, 2.1),
    (2.120, 0.425, -0.28, 0.372, 2.2),
    (2.010, 0.418, -0.30, 0.364, 2.25),
    (1.925, 0.412, -0.25, 0.330, 2.25),
    (1.850, 0.405, -0.09, 0.248, 2.2),
    (1.780, 0.395, 0.08, 0.154, 2.2),
    (1.728, 0.381, 0.18, 0.088, 2.2),
    (1.698, 0.364, 0.24, 0.052, 2.2),
]
SKULL_X = 0.07


def skull(z):
    """The slice at a height: a smooth curve through SKULL."""
    rows = SKULL
    z = max(rows[-1][0], min(rows[0][0], z))
    k = max(i for i in range(len(rows) - 1) if rows[i][0] >= z)

    def slope(i, col):
        a, b = rows[max(i - 1, 0)], rows[min(i + 1, len(rows) - 1)]
        return (b[col] - a[col]) / (b[0] - a[0])

    b, c = rows[k], rows[k + 1]
    span = c[0] - b[0]
    t = (z - b[0]) / span
    return [
        (2 * t**3 - 3 * t**2 + 1) * b[col]
        + (t**3 - 2 * t**2 + t) * span * slope(k, col)
        + (3 * t**2 - 2 * t**3) * c[col]
        + (t**3 - t**2) * span * slope(k + 1, col)
        for col in range(1, 5)
    ]


def skull_mesh(part, mat, rows=44, sides=56):
    bm = part.bm
    before = set(bm.verts)
    top, bottom = SKULL[0][0], SKULL[-1][0]
    rings = []
    for i in range(rows + 1):
        z = top + (bottom - top) * i / rows
        front, back, wide, power = skull(z)
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            c, d = math.cos(a), math.sin(a)
            mid = SKULL_X if back < SKULL_X < front else (front + back) / 2
            depth = front - mid if c > 0 else mid - back
            ring.append(
                bm.verts.new((mid + math.copysign(abs(c) ** (2 / power), c) * depth, math.copysign(abs(d) ** (2 / power), d) * wide, z))
            )
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            n = (k + 1) % sides
            bm.faces.new((a[k], a[n], b[n], b[k]))
    for ring, lift in ((rings[0], 0.012), (rings[-1], -0.012)):
        mid = sum((v.co for v in ring), Vector()) / sides
        tip = bm.verts.new(mid + Vector((0, 0, lift)))
        for k in range(sides):
            bm.faces.new((ring[k], ring[(k + 1) % sides], tip))
    part._assign(before, mat)


_skull_tree = None


def cast(origin, toward, lift):
    """Where a ray meets her bare skull, `lift` off the surface; None if it misses."""
    global _skull_tree
    if _skull_tree is None:
        probe = Part("probe")
        skull_mesh(probe, "face_skin")
        bmesh.ops.recalc_face_normals(probe.bm, faces=probe.bm.faces[:])
        probe.bm.normal_update()
        _skull_tree = BVHTree.FromBMesh(probe.bm)
        probe.bm.free()
    hit, normal, _, _ = _skull_tree.ray_cast(Vector(origin), Vector(toward))
    if hit is None:
        return None
    return hit + (normal if normal.dot(Vector(toward)) < 0 else -normal) * lift


def on_face(y, z, lift=0.0):
    """The point of her face seen straight ahead at (y, z). Past the edge of the
    face, the nearest point inside it."""
    for k in range(50):
        at = cast((2, y * (1 - k * 0.02), z), (-1, 0, 0), lift)
        if at:
            return at
    raise ValueError(f"no face at y={y} z={z}")


# Seen from the camera's side of her: every clip is rendered facing right and
# mirrored, so her -Y cheek is always the near one.
EAR_X = 0.045
NOSE = dict(top=1.960, z=1.900, out=0.064, base=1.876, wide=0.024)


def head():
    p = Part("Head")
    skull_mesh(p, "face_skin")
    for s in (-1, 1):
        # The ear: it anchors the jaw, and the arm of the glasses. Its front is
        # left open to the cheek, with one C drawn inside, as he draws them.
        size = Vector((0.070, 0.040, 0.102))
        hub = Vector((EAR_X, s * 0.402, 1.945))
        p.ellipsoid(hub, size, "face_skin", seg=20, rings=14)
        fold = []
        for a in range(60, 281, 20):
            x, z = math.cos(math.radians(a)) * 0.50 + 0.10, math.sin(math.radians(a)) * 0.56 + 0.08
            fold.append(hub + Vector((x * size.x, s * (size.y * math.sqrt(1 - x * x - z * z) + 0.002), z * size.z)))
        with trim(p):
            p.tube(fold, [0.003, 0.006, 0.007, 0.008, 0.008, 0.008, 0.008, 0.008, 0.007, 0.006, 0.005, 0.003], "skin_line", sides=6)
        p.ellipsoid((EAR_X + 0.006, s * 0.425, 1.825), (0.022, 0.022, 0.034), "gold")  # earring
    swap(p, "Head")


EYE_Y, EYE_Z = 0.148, 1.965
# Half the eye's width, how far it opens up and down, how much the lid drops
# toward the nose, and the iris: half its width and its height.
EYE = dict(w=0.064, up=0.040, down=0.056, slope=0.36, iris=(0.028, 0.044), lash=0.026)


def eye(p, s, at):
    """One eye as it shows through a tinted lens, u outward and v up, on the
    surface `at(lift)`. Toriyama's: a heavy flat lid that slopes to the nose and
    cuts the iris, tall whites, almost no line underneath."""
    w = EYE["w"]

    def lid(u):
        return EYE["up"] * max(0.0, 1 - (abs(u) / w) ** 3.2) ** 0.6 + EYE["slope"] * u

    def floor(u):
        return -EYE["down"] * max(0.0, 1 - (abs(u) / w) ** 2.4) ** 0.6 + EYE["slope"] * u * 0.5

    us = [w * math.cos(math.pi * i / 18) for i in range(19)]
    patch(p, (0, 0), [(u, lid(u)) for u in us] + [(u, floor(u)) for u in reversed(us[1:-1])], at(0.004), "tint_white", rings=6)

    def disc(cu, cv, ru, rv, lift, mat):
        loop = []
        for i in range(28):
            a = 2 * math.pi * i / 28
            u = max(-w * 0.96, min(w * 0.96, cu + math.cos(a) * ru))
            loop.append((u, max(floor(u) + 0.004, min(cv + math.sin(a) * rv, lid(u) - 0.002))))
        patch(p, (cu, min(cv, lid(cu) - rv * 0.4)), loop, at(lift), mat)

    ru, rv = EYE["iris"]
    iu, iv = -0.012, 0.0
    disc(iu, iv, ru, rv, 0.006, "lens")
    disc(iu, iv - rv * 0.30, ru * 0.66, rv * 0.52, 0.008, "tint_iris")
    disc(iu, iv + 0.002, ru * 0.36, rv * 0.46, 0.010, "lens")

    lash = EYE["lash"]
    top = [(u, lid(u) + lash * 0.25) for u in reversed(us[1:-1])]
    ribbon(p, top, [lash * (0.55 + 0.45 * i / 16) for i in range(17)], at(0.012), "lens")


# Round lenses: their radius, and how far each turns away from straight ahead.
LENS_R, LENS_TURN_DEG = 0.108, 20
# The frame's rim, and its bridge and arms: those have to survive at 32 px/m,
# or two dark circles on a face are eye sockets and not glasses.
RIM_R, ARM_R = 0.009, 0.024
# Where the dark band across the top of the portrait's tint ends, in lens radii.
TINT_BAND = 0.25


def shades(p, fine):
    """Her sunglasses: two flat round lenses standing off the face in a black
    wire frame. In the sprites they are solid dark. The portrait has the pixels
    for tinted glass, so `fine` holds what shows there and nowhere else: the
    lighter tint, her eyes through it, and the glints. (In a sprite, one light
    pixel in a dark circle is a staring eye.)"""
    r = LENS_R
    for s in (-1, 1):
        turn = math.radians(s * LENS_TURN_DEG)
        out = Vector((math.cos(turn), math.sin(turn), -0.10)).normalized()
        side = Vector((-math.sin(turn), math.cos(turn), 0)) * s  # away from the nose
        up = Vector((0, 0, 1)) - out * out.z
        up.normalize()
        hub = on_face(s * EYE_Y, EYE_Z, 0.045)

        def at(lift, hub=hub, side=side, up=up, out=out):
            return lambda u, v: hub + side * u + up * v + out * lift

        circle = [(math.cos(a) * r, math.sin(a) * r) for a in [2 * math.pi * i / 40 for i in range(40)]]
        patch(p, (0, 0), circle, at(0), "lens")
        low = [(u * 0.93, min(v * 0.93, -0.030 - 0.25 * r + 2.2 * u * u)) for u, v in circle]
        patch(p, (0, -0.07), low, at(0.003), "lens_low")

        # The tint: clear enough to see in, darker in a band across the top.
        patch(fine, (0, 0), circle, at(0.006), "lens_low")
        eye(fine, s, lambda lift, at=at: at(0.006 + lift))
        band = [(u, max(v, TINT_BAND * r + 1.2 * u * u)) for u, v in circle]
        patch(fine, (0, 0.9 * r), band, at(0.022), "lens")
        # Two slanted glints, a wide and a narrow, leaning the same way on both
        # lenses: a flat pane catching one light.
        for x, w in ((-0.30, 0.014), (-0.06, 0.006)):
            ends = [(s * (x - 0.16) * r, 0.34 * r), (s * (x + 0.10) * r, 0.78 * r)]
            ribbon(fine, ends if s > 0 else ends[::-1], [w, w], at(0.026), "lens_glint")

        rim = [at(0.002)(u, v) for u, v in circle + circle[:1]]
        p.tube(rim, [RIM_R] * len(rim), "ink", sides=8, cap_start=False, cap_end=False)
        # The rim again in front of the tint, or the fine layers cover its edge.
        rim = [at(0.022)(u, v) for u, v in circle + circle[:1]]
        fine.tube(rim, [RIM_R] * len(rim), "ink", sides=8, cap_start=False, cap_end=False)
        # The arm, back to the ear.
        hinge = at(0)(r * 0.96, r * 0.28)
        p.tube([hinge, Vector((0.17, s * 0.405, 2.035)), Vector((EAR_X + 0.02, s * 0.425, 2.045))], [ARM_R] * 3, "ink", sides=8)
        nose = at(0)(-r * 0.94, r * 0.34)
        p.tube([nose, on_face(s * 0.018, EYE_Z + r * 0.50, 0.045), on_face(0, EYE_Z + r * 0.53, 0.045)], [ARM_R] * 3, "ink", sides=8)


def face_shadows(p):
    """One hard shadow, under the fringe, and no other: a face shaded softly all
    over is a balloon. Its shape is drawn in ink instead."""
    ys = [-0.33 + 0.66 * i / 24 for i in range(25)]
    ribbon(p, [(y, 2.215 - 0.35 * y * y) for y in ys], [0.10] * 25, lambda u, v: on_face(u, v, 0.004), "skin_shadow", cross=8)


BROW = [(0.060, 2.084), (0.10, 2.099), (0.155, 2.118), (0.21, 2.122), (0.262, 2.102)]


def face():
    p = Part("Face")
    face_shadows(p)
    fine = Part("PortraitGlass")
    shades(p, fine)
    for s in (-1, 1):
        # The brows: slim, with a soft arch, down a little at the nose.
        ribbon(p, BROW, [0.014, 0.022, 0.021, 0.014, 0.003], lambda u, v, s=s: on_face(s * u, v, 0.012), "brow")

    def mid(lift):
        return lambda u, v: on_face(u, v, lift)

    # Toriyama's nose: a sharp little wedge, and one tick of ink down its far
    # edge, round the tip and back under it. The tick is the nose; nothing is shaded.
    n = NOSE
    top, base = on_face(0, n["top"], -0.004), on_face(0, n["base"], -0.004)
    tip = on_face(0, n["z"], n["out"])
    wings = [on_face(s * n["wide"], n["base"] + 0.006, -0.004) for s in (-1, 1)]
    bm = p.bm
    before = set(bm.verts)
    a, b, c, d, e = (bm.verts.new(v) for v in (top, tip, base, *wings))
    for f in ((a, d, b), (a, b, e), (d, c, b), (c, e, b)):
        bm.faces.new(f)
    p._assign(before, "face_skin")
    under = tip.lerp(wings[0], 0.75)
    p.tube([top.lerp(tip, 0.45) + Vector((0, 0.004, 0)), top.lerp(tip, 0.8) + Vector((0, 0.004, 0)), tip, tip.lerp(under, 0.5), under], [0.002, 0.006, 0.008, 0.007, 0.002], "ink", sides=6)
    # The mouth: a short level line close under the nose, and a lower lip that is
    # one small patch of colour.
    ribbon(p, [(-0.030, 1.801), (0.0, 1.797), (0.028, 1.801)], [0.008, 0.024, 0.008], mid(0.007), "lip")
    ribbon(p, [(-0.044, 1.815), (-0.016, 1.811), (0.016, 1.811), (0.040, 1.816)], [0.006, 0.013, 0.013, 0.006], mid(0.010), "ink")
    swap(p, "Face", outline=False)
    if fine.name not in bpy.data.objects:
        face_ob = bpy.data.objects["Face"]
        ob = bpy.data.objects.new(fine.name, bpy.data.meshes.new(fine.name))
        face_ob.users_collection[0].objects.link(ob)
        sprite_rig.parent_to_bone(ob, face_ob.parent, face_ob.parent_bone)
        ob["lia_only"] = "portrait"
    swap(fine, fine.name, outline=False)


# The lock in front of each ear, which cuts the width of the cheek.
LOCK = ((0.25, -0.405, 1.66), 0.10)
CAP_C = Vector((-0.04, 0, 2.17))


def on_cap(az, el, r=0.36):
    a, e = math.radians(az), math.radians(el)
    return CAP_C + Vector((math.cos(e) * math.cos(a) * r, math.cos(e) * math.sin(a) * r, math.sin(e) * r))


def hair():
    p = Part("Hair")
    p.ellipsoid(CAP_C, (0.42, 0.41, 0.4), "hair", seg=28, rings=18)
    # The big clumps are the silhouette, and they are lia_build's own.
    big = [
        (0, 55, (0.52, 0.02, 2.2), 0.16, (0.04, 0, 0.08)),
        (-28, 45, (0.47, -0.22, 2.14), 0.15, (0.04, 0, 0.08)),
        (28, 45, (0.47, 0.22, 2.14), 0.15, (0.04, 0, 0.08)),
        (-55, 30, (0.34, -0.4, 1.98), 0.13, (0.04, 0, 0.08)),
        (55, 30, (0.34, 0.4, 1.98), 0.13, (0.04, 0, 0.08)),
        (150, 70, (-0.4, 0.12, 2.7), 0.18, (0, 0, 0.1)),
        (-150, 70, (-0.4, -0.12, 2.7), 0.18, (0, 0, 0.1)),
        (30, 75, (0.26, 0.08, 2.68), 0.17, (0, 0, 0.1)),
        (-30, 75, (0.26, -0.08, 2.68), 0.17, (0, 0, 0.1)),
        (180, 20, (-0.6, 0.0, 1.92), 0.18, (0, 0, -0.04)),
        (140, 15, (-0.46, 0.32, 1.84), 0.16, (0, 0, -0.04)),
        (-140, 15, (-0.46, -0.32, 1.84), 0.16, (0, 0, -0.04)),
        (100, 15, (-0.05, 0.47, 1.66), 0.13, (0, 0, -0.04)),
        (-100, 15, (-0.05, -0.47, 1.66), 0.13, (0, 0, -0.04)),
        (110, 5, (-0.14, 0.5, 1.7), 0.11, (0, 0, -0.04)),
        (-110, 5, (-0.14, -0.5, 1.7), 0.11, (0, 0, -0.04)),
    ]
    for az, el, tip, r0, bend in big:
        p.spike(on_cap(az, el), tip, r0, "hair", bend=bend, steps=8, sides=10)
    # Locks over them: finer, so the mass breaks into strands.
    for az, el, tip, r0 in [
        (-12, 50, (0.535, -0.10, 2.13), 0.07),
        (14, 50, (0.535, 0.12, 2.15), 0.07),
        (-42, 40, (0.44, -0.33, 2.05), 0.075),
        (42, 40, (0.44, 0.33, 2.05), 0.075),
        (-68, 28, LOCK[0], LOCK[1]),
        (68, 28, (LOCK[0][0], -LOCK[0][1], LOCK[0][2]), LOCK[1]),
        (-106, 12, (-0.12, -0.5, 1.74), 0.07),
        (106, 12, (-0.12, 0.5, 1.74), 0.07),
        (-125, 30, (-0.34, -0.45, 1.86), 0.08),
        (125, 30, (-0.34, 0.45, 1.86), 0.08),
        (-90, 70, (-0.06, -0.38, 2.5), 0.09),
        (90, 70, (-0.06, 0.38, 2.5), 0.09),
    ]:
        p.spike(on_cap(az, el, 0.38), tip, r0, "hair", bend=(0.03, 0, 0.05), steps=8)
    # The circlet: a band with a raised rim, a set stone and two studs.
    band, rim = [], []
    for k in range(25):
        a = math.radians(-100 + k * (200 / 24))
        at = Vector((math.cos(a) * 0.455, math.sin(a) * 0.44, 0.02 + 0.03 * math.cos(a)))
        band.append(CAP_C + at)
        rim.append(CAP_C + at * 1.02 + Vector((0, 0, 0.03)))
    p.tube(band, [0.034] * 25, "gold", sides=8)
    with trim(p):
        p.tube(rim, [0.012] * 25, "gold", sides=6)
    p.ellipsoid(CAP_C + Vector((0.44, 0, 0.065)), (0.035, 0.064, 0.07), "gold")
    p.ellipsoid(CAP_C + Vector((0.462, 0, 0.065)), (0.035, 0.042, 0.048), "gem")
    for s in (-1, 1):
        a = math.radians(s * 34)
        p.ellipsoid(CAP_C + Vector((math.cos(a) * 0.475, math.sin(a) * 0.46, 0.045)), (0.024, 0.024, 0.024), "gem")
    swap(p, "Hair")


def ponytail():
    p = Part("Ponytail")
    pb = Vector((-0.3, 0, 2.42))
    ring_tube(p, pb + Vector((-0.02, 0, 0)), 0.05, 0.105, 0.045, "gold")
    p.ellipsoid(pb, (0.09, 0.1, 0.09), "gold")
    p.ellipsoid(pb + Vector((-0.01, -0.12, 0.03)), (0.035, 0.03, 0.035), "gem")
    root = pb + Vector((-0.04, 0, 0))
    for tip, r0, bend in [
        ((-1.08, 0.0, 2.12), 0.18, (-0.05, 0, 0.2)),
        ((-1.02, 0.12, 1.72), 0.16, (-0.05, 0, 0.14)),
        ((-0.9, -0.12, 1.5), 0.15, (0.0, 0, 0.1)),
        ((-1.0, -0.06, 2.46), 0.13, (0, 0, 0.12)),
        ((-0.7, 0.08, 1.36), 0.12, (0.05, 0, 0.05)),
        # finer strands between the clumps
        ((-1.07, -0.12, 1.93), 0.07, (-0.05, -0.08, 0.18)),
        ((-0.98, -0.16, 1.62), 0.07, (-0.02, -0.08, 0.13)),
        ((-1.05, -0.10, 2.3), 0.06, (0, -0.07, 0.17)),
        ((-0.8, -0.14, 1.42), 0.06, (0.03, -0.06, 0.08)),
    ]:
        p.spike(root, tip, r0, "hair", bend=bend, steps=10, sides=10)
    swap(p, "Ponytail")


# ================================================================ the body
TORSO = [(0.0, 0.30, 0.36, 1.06), (0.01, 0.31, 0.38, 1.3), (0.0, 0.28, 0.35, 1.52), (-0.01, 0.19, 0.22, 1.64)]


def on_torso(az, z, lift=0.0):
    """The tunic's surface: azimuth in degrees from the front, height."""
    rows = TORSO
    z = max(rows[0][3], min(rows[-1][3], z))
    lo = max(i for i in range(len(rows) - 1) if rows[i][3] <= z)
    a, b = rows[lo], rows[lo + 1]
    t = (z - a[3]) / (b[3] - a[3])
    cx, rx, ry = (a[k] + (b[k] - a[k]) * t for k in range(3))
    r = math.radians(az)
    return Vector((cx + math.cos(r) * (rx + lift), math.sin(r) * (ry + lift), z))


def torso():
    p = Part("Torso")
    p.tube([(c, 0, z) for c, _, _, z in TORSO], [(ry, rx) for _, rx, ry, _ in TORSO], "tunic", sides=32, up=(1, 0, 0))
    p.tube([(0, 0, 1.6), (0.03, 0, 1.88)], [0.075, 0.080], "neck", sides=18)

    def at(lift):
        return lambda az, z: on_torso(az, z, lift)

    # Strokes on the tunic are measured in degrees one way and metres the
    # other, so they are swept as thin tubes rather than laid as ribbons.
    def stroke(path, r, mat, lift=0.004):
        with trim(p):
            p.tube([on_torso(az, z, lift) for az, z in path], [r] * len(path), mat, sides=6)

    # The open front: a cream shirt in a deep V, gold-edged and laced.
    vee = [(0, 1.17), (13, 1.3), (22, 1.42), (30, 1.52), (38, 1.6)]
    shape = [(-a, z) for a, z in reversed(vee)] + vee[1:]
    patch(p, (0, 1.45), shape, at(0.008), "cape", rings=5)
    for s in (-1, 1):
        stroke([(s * a, z) for a, z in vee], 0.017, "gold", 0.01)
    for k in range(3):
        z = 1.27 + k * 0.085
        w = 9 + k * 6.5
        stroke([(-w, z), (0, z + 0.03), (w, z + 0.06)], 0.009, "leather", 0.02)
        stroke([(w, z), (0, z + 0.03), (-w, z + 0.06)], 0.009, "leather", 0.02)
    # Seams and the creases the belt pulls into the cloth.
    for s in (-1, 1):
        stroke([(s * 58, 1.14), (s * 54, 1.3), (s * 50, 1.46)], 0.008, "tunic_seam")
        stroke([(s * 82, 1.13), (s * 76, 1.21), (s * 72, 1.26)], 0.009, "tunic_seam")
        stroke([(s * 104, 1.13), (s * 108, 1.24), (s * 104, 1.36)], 0.009, "tunic_seam")

    # The scarf collar: a thick roll, a second fold, and a knot at the front.
    ring_tube(p, (0, 0, 1.64), 0.2, 0.23, 0.068, "cape", sides=10, tilt=-0.02)
    ring_tube(p, (0.01, 0, 1.705), 0.155, 0.18, 0.045, "cape", sides=10, tilt=-0.03)
    p.ellipsoid((0.245, -0.03, 1.6), (0.045, 0.05, 0.05), "cape")
    p.ellipsoid((0.285, -0.03, 1.6), (0.02, 0.03, 0.03), "gold")

    # Belt: a strap with edges, a framed buckle, and a slung second belt.
    p.tube([(0, 0, 1.0), (0, 0, 1.11)], [(0.38, 0.32)] * 2, "belt", sides=32, up=(1, 0, 0))
    for z in (1.005, 1.105):
        ring_tube(p, (0, 0, z), 0.322, 0.382, 0.011, "leather", sides=6)
    p.box((0.325, 0, 1.055), (0.05, 0.15, 0.13), "gold", bevel=0.015)
    p.box((0.342, 0, 1.055), (0.04, 0.085, 0.07), "belt", bevel=0.008)
    p.box((0.352, 0.01, 1.055), (0.035, 0.1, 0.016), "gold")
    for az in (-125, -100, 45, 70, 100):
        r = math.radians(az)
        p.ellipsoid((math.cos(r) * 0.325, math.sin(r) * 0.385, 1.055), (0.018, 0.018, 0.018), "gold", seg=10, rings=6)
    # The pouch: body, flap, stud.
    p.box((0.06, -0.405, 1.0), (0.15, 0.09, 0.14), "leather", bevel=0.025)
    p.box((0.06, -0.42, 1.045), (0.165, 0.085, 0.065), "belt", bevel=0.02)
    p.ellipsoid((0.06, -0.468, 1.02), (0.016, 0.012, 0.016), "gold", seg=10, rings=6)

    # The pauldron: three lames, gold-rimmed, a stone in the top one.
    for k, (z, y, r) in enumerate([(1.55, -0.335, 0.15), (1.5, -0.365, 0.142), (1.45, -0.385, 0.128)]):
        p.ellipsoid((0.0, y, z), (r, 0.12 - 0.008 * k, 0.075), "steel", rot=(24 + 6 * k, 0, 0), seg=20, rings=12)
    for k, (z, y, r) in enumerate([(1.515, -0.375, 0.143), (1.465, -0.4, 0.133)]):
        ring_tube(p, (0.0, y, z), r, 0.085, 0.013, "gold", sides=6)
    p.ellipsoid((0.02, -0.44, 1.575), (0.032, 0.022, 0.032), "gem")
    # The other shoulder's puffed sleeve and its band.
    p.ellipsoid((0.0, 0.36, 1.53), (0.13, 0.11, 0.1), "tunic", rot=(-18, 0, 0), seg=20, rings=12)
    ring_tube(p, (-0.005, 0.385, 1.465), 0.118, 0.1, 0.014, "gold", sides=6)
    swap(p, "Torso")


PLEATS = 9


def skirt():
    p = Part("Skirt")
    rows = [(0.0, 0.31, 0.37, 1.08), (0.01, 0.335, 0.39, 0.98), (0.02, 0.36, 0.41, 0.9), (0.035, 0.395, 0.435, 0.81), (0.05, 0.43, 0.46, 0.72)]

    def pleat(az, k):
        # Rounded folds with sharp valleys, opening toward the hem.
        return 1 + 0.075 * k * (abs(math.cos(az * PLEATS / 2)) - 0.55)

    loft(p, rows, "tunic", sides=108, radius=pleat)
    # The valleys, drawn: toon shading alone loses folds this shallow.
    for i in range(PLEATS):
        az = 2 * math.pi * (i + 0.5) / PLEATS * 1.0
        path = []
        for cx, rx, ry, z in rows[1:]:
            f = pleat(az, (1.08 - z) / 0.36)
            path.append((cx + math.cos(az) * rx * f, math.sin(az) * ry * f, z))
        with trim(p):
            p.tube(path, [0.004, 0.009, 0.013, 0.016], "tunic_seam", sides=6)
    for (z0, z1, lift, mat) in ((0.755, 0.70, 0.012, "gold"), (0.795, 0.775, 0.008, "cape")):
        before = set(p.bm.verts)
        bands = []
        for z in (z0, z1):
            k = (1.08 - z) / 0.36
            t = (0.81 - z) / 0.09
            cx, rx, ry = 0.035 + 0.015 * t, 0.395 + 0.035 * t, 0.435 + 0.025 * t
            row = []
            for i in range(108):
                az = 2 * math.pi * i / 108
                f = pleat(az, k)
                row.append(p.bm.verts.new((cx + math.cos(az) * (rx * f + lift), math.sin(az) * (ry * f + lift), z)))
            bands.append(row)
        for i in range(108):
            j = (i + 1) % 108
            p.bm.faces.new((bands[0][i], bands[0][j], bands[1][j], bands[1][i]))
        p._assign(before, mat)
    swap(p, "Skirt")


def cape():
    p = Part("Cape")
    bm = p.bm
    nu, nv = 24, 12
    rows = []
    for j in range(nv + 1):
        t = j / nv
        z = 1.58 - t * 0.78
        half = 0.26 + t * 0.14
        xback = -0.2 - t * 0.12
        row = []
        for k in range(nu + 1):
            u = k / nu * 2 - 1
            fold = 0.035 * t * math.cos(u * math.pi * 3.5)
            row.append(bm.verts.new((xback - 0.12 * (1 - u * u) + 0.1 * abs(u) + fold, u * half, z)))
        rows.append(row)
    cloth, trim = p.mat("cape"), p.mat("gold")
    for j in range(nv):
        for k in range(nu):
            f = bm.faces.new((rows[j][k], rows[j][k + 1], rows[j + 1][k + 1], rows[j + 1][k]))
            f.material_index = trim if j == nv - 1 else cloth
    # Not `swap`'s own normals pass: an open sheet has no outside to find.
    swap(p, "Cape")


# ================================================================ the limbs
def limbs():
    for side, s in (("R", -1), ("L", 1)):
        p = Part("UpperArm")
        p.tube([(0, s * 0.33, 1.5), (-0.025, s * 0.355, 1.35), (-0.05, s * 0.38, 1.2)], [0.115, 0.118, 0.1], "skin", sides=16)
        ring_tube(p, (-0.03, s * 0.36, 1.33), 0.12, 0.12, 0.014, "gold", sides=6)
        swap(p, f"UpperArm.{side}")

        p = Part("Forearm")
        p.ellipsoid((-0.05, s * 0.38, 1.2), (0.108, 0.108, 0.108), "skin", seg=20, rings=12)
        # The gauntlet: flared at the elbow, rolled edge, two straps, a plate.
        p.tube(
            [(-0.045, s * 0.383, 1.19), (-0.02, s * 0.39, 1.1), (0.0, s * 0.395, 1.03), (0.02, s * 0.4, 0.96)],
            [0.138, 0.118, 0.108, 0.112],
            "leather",
            sides=18,
        )
        ring_tube(p, (-0.045, s * 0.383, 1.185), 0.137, 0.137, 0.018, "gold", sides=8)
        ring_tube(p, (0.012, s * 0.398, 0.985), 0.114, 0.114, 0.014, "gold", sides=8)
        ring_tube(p, (-0.018, s * 0.391, 1.085), 0.12, 0.12, 0.013, "belt", sides=8)
        p.ellipsoid((-0.016, s * 0.49, 1.085), (0.055, 0.035, 0.065), "steel", seg=16, rings=10)
        # The hand: a fist round a grip that runs along X.
        c = Vector((0.03, s * 0.4, 0.89))
        p.ellipsoid(c + Vector((0, -s * 0.01, 0.01)), (0.115, 0.1, 0.11), "glove", seg=20, rings=14)
        for k in range(4):
            x = -0.082 + k * 0.055
            long = 1.0 - 0.07 * abs(k - 1.4)
            arc = []
            for i in range(9):
                a = math.radians(62 - i * 24)
                arc.append(c + Vector((x, s * math.cos(a) * 0.112 * long, math.sin(a) * 0.112 * long)))
            p.tube(arc, [0.031, 0.034, 0.034, 0.034, 0.033, 0.032, 0.031, 0.029, 0.024], "glove", sides=10)
        thumb = [c + Vector((0.03, -s * 0.09, 0.07)), c + Vector((0.09, -s * 0.05, 0.06)), c + Vector((0.115, s * 0.02, 0.03)), c + Vector((0.11, s * 0.065, 0.0))]
        p.tube(thumb, [0.04, 0.04, 0.036, 0.028], "glove", sides=10)
        swap(p, f"Forearm.{side}")

        p = Part("Thigh")
        p.tube([(0, s * 0.15, 0.95), (0.01, s * 0.155, 0.75), (0.02, s * 0.16, 0.55)], [0.16, 0.155, 0.135], "tights", sides=18)
        ring_tube(p, (0.016, s * 0.158, 0.645), 0.152, 0.152, 0.014, "belt", sides=6)
        swap(p, f"Thigh.{side}")

        p = Part("Shin")
        p.ellipsoid((0.02, s * 0.16, 0.55), (0.14, 0.14, 0.14), "tights", seg=20, rings=12)
        p.tube(
            [(0.02, s * 0.16, 0.5), (0.005, s * 0.16, 0.38), (0.0, s * 0.16, 0.26), (0.0, s * 0.16, 0.14)],
            [0.17, 0.162, 0.142, 0.15],
            "leather",
            sides=20,
        )
        # The turned cuff, gold on both edges.
        p.tube([(0.02, s * 0.16, 0.515), (0.018, s * 0.16, 0.43)], [0.186, 0.178], "leather", sides=20)
        for z, r in ((0.512, 0.184), (0.432, 0.178)):
            ring_tube(p, (0.02, s * 0.16, z), r, r, 0.017, "gold", sides=8)
        # Two straps and their buckles, on the side the camera sees.
        for z, r in ((0.335, 0.157), (0.215, 0.148)):
            ring_tube(p, (0.0, s * 0.16, z), r, r, 0.019, "belt", sides=8)
            p.box((0.05, s * 0.16 - 0.147, z), (0.052, 0.034, 0.052), "gold", rot=(0, 0, 18), bevel=0.008)
        swap(p, f"Shin.{side}")

        p = Part("Boot")
        y = s * 0.16
        p.ellipsoid((0.1, y, 0.115), (0.235, 0.15, 0.125), "leather", seg=24, rings=14)
        p.ellipsoid((0.235, y, 0.095), (0.128, 0.138, 0.098), "belt", seg=20, rings=12)  # toe cap
        arch = []
        for i in range(9):
            a = math.radians(-10 + i * 25)
            arch.append((0.128, y + math.cos(a) * 0.152, 0.112 + math.sin(a) * 0.128))
        with trim(p):
            p.tube(arch, [0.014] * 9, "gold", sides=6)
        p.box((0.12, y, 0.0), (0.46, 0.28, 0.04), "belt", bevel=0.015)
        p.box((-0.06, y, 0.015), (0.12, 0.26, 0.07), "belt", bevel=0.012)  # heel
        swap(p, f"Boot.{side}")


def sword():
    p = Part("Sword")
    g = Vector((0, 0, 1.0))
    # The grip: wound leather.
    p.tube([g + Vector((-0.13, 0, 0)), g + Vector((0.08, 0, 0))], [0.038, 0.038], "belt", sides=10)
    for k in range(6):
        x = -0.115 + k * 0.035
        p.tube([g + Vector((x, 0, 0)), g + Vector((x + 0.018, 0, 0))], [0.046, 0.046], "leather", sides=10)
    p.ellipsoid(g + Vector((-0.16, 0, 0)), (0.05, 0.055, 0.055), "gold")
    p.ellipsoid(g + Vector((-0.2, 0, 0)), (0.02, 0.026, 0.026), "gem")
    # The guard: a straight bar, stepped wider at the ends, a stone at the cross.
    # Swept quillons read as a raised thumb beside the fist.
    p.box(g + Vector((0.11, 0, 0)), (0.06, 0.075, 0.36), "gold", bevel=0.015)
    for s in (-1, 1):
        p.box(g + Vector((0.112, 0, s * 0.178)), (0.085, 0.09, 0.05), "gold", bevel=0.015)
    p.ellipsoid(g + Vector((0.115, 0, 0)), (0.06, 0.062, 0.062), "gold")
    for s in (-1, 1):
        p.ellipsoid(g + Vector((0.115, s * 0.05, 0)), (0.036, 0.024, 0.036), "gem")
    # The blade, its length and width unchanged: the trail is drawn to them.
    xs = (0.14, 0.24, 0.6, 1.2, 1.5, 1.66)
    p.tube(
        [g + Vector((x, 0, 0)) for x in xs],
        [(0.024, 0.07), (0.022, 0.086), (0.022, 0.082), (0.02, 0.075), (0.016, 0.05), (0.004, 0.006)],
        "steel",
        sides=4,
    )
    with trim(p):
        p.tube(
            [g + Vector((x, 0, 0)) for x in (0.16, 0.7, 1.12, 1.24)],
            [(0.028, 0.02), (0.027, 0.018), (0.026, 0.014), (0.018, 0.004)],
            "fuller",
            sides=6,
        )
    swap(p, "Sword", smooth=False)


def rifle():
    """The same rifle, with a bolt, a trigger, bands and a brass-capped scope."""
    p = Part("Rifle")
    g = Vector((0, 0, 1.0))

    def at(x, y, z):
        return g + Vector((x, y, z))

    p.box(at(0.14, 0, 0.07), (0.46, 0.1, 0.16), "gunmetal", bevel=0.015)
    p.box(at(0.16, 0, 0.075), (0.3, 0.112, 0.07), "steel", bevel=0.01)  # the engraved plate
    p.tube([at(0.36, 0, 0.1), at(1.08, 0, 0.1)], [0.032, 0.03], "gunmetal", sides=10)
    p.tube([at(1.02, 0, 0.1), at(1.085, 0, 0.1)], [0.042, 0.042], "gunmetal", sides=10)
    p.box(at(0.52, 0, 0.04), (0.34, 0.11, 0.1), "wood", bevel=0.015)
    p.box(at(-0.28, 0, -0.02), (0.44, 0.09, 0.15), "wood", rot=(0, 8, 0), bevel=0.02)
    p.box(at(-0.49, 0, -0.045), (0.035, 0.094, 0.155), "gold", rot=(0, 8, 0), bevel=0.01)  # butt plate
    p.box(at(0.02, 0, -0.07), (0.07, 0.08, 0.16), "wood", rot=(0, -15, 0))
    p.tube([at(0.04, 0, 0.21), at(0.34, 0, 0.21)], [0.04, 0.04], "gunmetal", sides=10)
    p.ellipsoid(at(0.35, 0, 0.21), (0.012, 0.035, 0.035), "gem")
    p.box(at(1.08, 0, 0.15), (0.03, 0.02, 0.05), "gunmetal")
    with trim(p):
        for x in (0.42, 0.66):
            p.box(at(x, 0, 0.055), (0.025, 0.12, 0.125), "gold", bevel=0.008)
        for x in (0.055, 0.325):
            p.tube([at(x - 0.014, 0, 0.21), at(x + 0.014, 0, 0.21)], [0.046, 0.046], "gold", sides=10)
        guard = [at(0.07, 0, -0.01), at(0.09, 0, -0.07), at(0.15, 0, -0.08), at(0.19, 0, -0.01)]
        p.tube(guard, [0.011] * 4, "gold", sides=6)
        p.tube([at(0.05, -0.05, 0.1), at(0.03, -0.1, 0.085)], [0.013, 0.013], "steel", sides=6)
        p.ellipsoid(at(0.025, -0.11, 0.08), (0.022, 0.022, 0.022), "steel", seg=10, rings=6)
    swap(p, "Rifle")


# How far her chin is up in the menu portrait, in degrees.
PORTRAIT_CHIN_UP = 16


def portrait_gaze():
    """She looks up and out of the portrait. The one pose this file touches; the
    fight clips are left as they are."""
    turn = Quaternion((0.9994, -0.0, -0.0349, 0.0)) @ Quaternion((0, 0, 1), math.radians(PORTRAIT_CHIN_UP))
    for layer in bpy.data.actions["clip.portrait"].layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for fc in bag.fcurves:
                    if fc.data_path == 'pose.bones["head"].rotation_quaternion':
                        for key in fc.keyframe_points:
                            key.co.y = turn[fc.array_index]
                        fc.update()


def apply():
    """Rebuild every part, and check that nobody's outline moved."""
    names = ["Head", "Face", "Hair", "Ponytail", "Torso", "Skirt", "Cape", "Sword", "Rifle"] + [
        f"{n}.{side}" for n in ("UpperArm", "Forearm", "Thigh", "Shin", "Boot") for side in "RL"
    ]

    def box(name):
        vs = bpy.data.objects[name].data.vertices
        return [f(v.co[i] for v in vs) for i in range(3) for f in (min, max)]

    was = {n: box(n) for n in names}
    for name in list(FLAT):
        # The unlit colours are read once, when a material is first made.
        mat = bpy.data.materials.get(name)
        if mat and mat.node_tree:
            for node in mat.node_tree.nodes:
                if node.type == "EMISSION":
                    node.inputs["Color"].default_value = (*sprite_rig.srgb_to_linear(FLAT[name]), 1)
    # The face is lit all over and its shadows are painted (`face_shadows`): the
    # key light is behind her, and any threshold put the shade on her nose.
    for name, below in (("skin", 0.3), ("face_skin", -2.0)):
        lit = sprite_rig.srgb_to_linear(PALETTE[name][0])
        for node in sprite_rig.toon_material(name).node_tree.nodes:
            if node.type == "GROUP":
                node.inputs["Shade Below"].default_value = below
                node.inputs["Lit"].default_value = (*lit, 1)
    for build in (head, face, hair, ponytail, torso, skirt, cape, limbs, sword, rifle):
        build()
    portrait_gaze()
    drift = {n: max(abs(a - b) for a, b in zip(was[n], box(n))) for n in names}
    for n, d in drift.items():
        print(f"  {n:<12} outline moved {d * sprite_rig.PX_PER_M:.1f} px")
    return drift


if __name__ == "__main__":
    apply()
    if "--save" in sys.argv:
        # No .blend1: the one on disk is an older Lia worth keeping.
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_mainfile()
