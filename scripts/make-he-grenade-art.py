#!/usr/bin/env python3
"""Render Lia's HE grenade and its fireball from their models.

    python3 scripts/make-he-grenade-art.py [--save]

Runs `scripts/blender/he_grenade.py` headless, then packs its cells into
`public/assets/he-grenade.png` (one row: a full flip) and
`public/assets/he-blast.png` (a grid, row by row, because a row of cells this
size is wider than a phone's largest texture). `--save` also writes
`art/props/he-grenade.blend`.
"""

import glob
import os
import subprocess
import sys
import tempfile

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SCRIPT = os.path.join(ROOT, "scripts", "blender", "he_grenade.py")
BLAST_COLUMNS = 5


def pack(folder, kind, columns, may_be_empty=0):
    cells = [Image.open(f).convert("RGBA") for f in sorted(glob.glob(os.path.join(folder, f"{kind}-*.png")))]
    w, h = cells[0].size
    rows = -(-len(cells) // columns)
    sheet = Image.new("RGBA", (w * columns, h * rows))
    empty = 0
    for i, c in enumerate(cells):
        box = c.getchannel("A").getbbox()
        if not box:
            empty += 1
            continue
        if box[0] == 0 or box[1] == 0 or box[2] == w or box[3] == h:
            sys.exit(f"{kind} cell {i} touches the cell edge: {box}")
        sheet.paste(c, (i % columns * w, i // columns * h))
    if empty > may_be_empty:
        sys.exit(f"{empty} empty {kind} cells")
    out = os.path.join(ROOT, "public", "assets", f"he-{'grenade' if kind == 'flip' else 'blast'}.png")
    # The toon look is a handful of flat colours: index them exactly.
    colours = [c for _, c in sheet.getcolors(1 << 24)]
    flat, extra = sheet, {}
    if len(colours) <= 256:
        index = {c: k for k, c in enumerate(colours)}
        flat = Image.new("P", sheet.size)
        flat.putpalette([v for c in colours for v in c[:3]])
        flat.putdata([index[c] for c in sheet.getdata()])
        extra["transparency"] = bytes(c[3] for c in colours)
    flat.save(out, optimize=True, **extra)
    print(f"wrote {out}: {len(cells)} x {w}x{h}px, {os.path.getsize(out) // 1024} KB")


with tempfile.TemporaryDirectory() as tmp:
    extra = ["--save"] if "--save" in sys.argv else []
    subprocess.run(
        ["blender", "-b", "--factory-startup", "-P", SCRIPT, "--", "--out", tmp, *extra],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    pack(tmp, "flip", 16)
    # The last of the smoke is allowed to be gone.
    pack(tmp, "blast", BLAST_COLUMNS, may_be_empty=2)
