#!/usr/bin/env python3
"""Render Anands' trap from its model and pack the strip.

    python3 scripts/make-trap-art.py [--save]

Runs `scripts/blender/trap.py` headless, then stitches its cells into
`public/assets/trap.png`: 16 of the folded flip, 6 of the jaws opening, and the
4-frame bite twice (behind the legs, then in front of them). The cells on the
floor are dropped together so the trap's lowest pixel is on the cell's
bottom row: the game anchors them there, on the floor. `--save` also writes
`art/props/trap.blend`.
"""

import os
import subprocess
import sys
import tempfile

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCRIPT = os.path.join(ROOT, "scripts", "blender", "trap.py")
OUT = os.path.join(ROOT, "public", "assets", "trap.png")
FLIP_FRAMES = 16

with tempfile.TemporaryDirectory() as tmp:
    extra = ["--save"] if "--save" in sys.argv else []
    subprocess.run(
        ["blender", "-b", "--factory-startup", "-P", SCRIPT, "--", "--out", tmp, *extra],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    cells = [Image.open(os.path.join(tmp, f)).convert("RGBA") for f in sorted(os.listdir(tmp))]

w, h = cells[0].size
boxes = [c.getchannel("A").getbbox() for c in cells]
for i, box in enumerate(boxes):
    if not box:
        sys.exit(f"cell {i} is empty")
    if box[0] == 0 or box[1] == 0 or box[2] == w or box[3] == h:
        sys.exit(f"cell {i} touches the cell edge: {box}")
drop = h - max(b[3] for b in boxes[FLIP_FRAMES:])
strip = Image.new("RGBA", (w * len(cells), h))
for i, c in enumerate(cells):
    strip.paste(c, (i * w, drop if i >= FLIP_FRAMES else 0))
strip.save(OUT)
print(f"wrote {OUT}: {len(cells)} x {w}x{h}px; extents {[(b[2] - b[0], b[3] - b[1]) for b in boxes]}")
