"""PR6 / Institute: the product picture of a record, path-traced in a small studio of its own (Dec 2026).

Each Series has a colour (tones.json): the vial's flip-off cap is made in it, the label carries it as a band with the
Series number, and the studio's paper takes a faint wash of it, so two vials can be told apart at a glance even though
every one of them holds the same white cake. The compound's name and strength are the largest type on the label
(labels.py).

  PY vialshot.py -- --labels LABELS_DIR --out OUT_DIR [--ids PR6-C-0201,...] [--lineup] [--samples 256] [--scale 1.5]

Writes OUT_DIR/<id>.webp (456 x 760 at scale 1) and, with --lineup, OUT_DIR/lineup.webp (one of each Series).
"""
import argparse, json, math, os, sys
import bpy
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import common as C
import mats as M
from common import plain, nodes, lin, CHALK, MIST, INK
import formulary as FM

S = FM.S
TONES = json.load(open(os.path.join(HERE, "tones.json")))
RECS = json.load(open(os.path.join(HERE, "catalog.json")))
WHITE = (0.92, 0.95, 1.0)


def srgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def to_lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def cap_mat(c):
    hexs, _, finish = TONES[c]; rgb = to_lin(srgb(hexs))
    if finish == "metal":
        m = plain("cap" + c, rgb, 0.24, 1.0)
        C.noise_bump(m, scale=900, strength=0.05, dist=0.002, detail=2)          # a fine brushed grain
    elif finish == "satin":
        m = plain("cap" + c, rgb, 0.3, 0.5)
    elif finish == "pearl":
        m = plain("cap" + c, rgb, 0.4, 0.0, coat=0.3)
    else:
        m = plain("cap" + c, rgb, 0.5, 0.0, spec=0.35)                            # moulded plastic, soft sheen
    return m


def cake_mat():
    """Freeze-dried cake: chalk white, porous, a little translucent at its edges."""
    m = plain("cake", (0.97, 0.97, 0.96), 0.95); b = m.node_tree.nodes["Principled BSDF"]
    # light scatters through a porous cake and it reads white even in the shade of the label: a faint glow stands in
    b.inputs["Emission Color"].default_value = (0.95, 0.96, 0.97, 1); b.inputs["Emission Strength"].default_value = 0.5
    C.noise_bump(m, scale=220, strength=0.35, dist=0.004, detail=8)
    return m


def backdrop(rgb):
    """A paper sweep: floor curving up into the back wall."""
    prof = []
    for k in range(0, 9):
        prof.append((-9 + k * 1.2, 0.0))
    R = 3.2
    for k in range(1, 17):
        a = k / 16 * math.pi / 2; prof.append((0.6 + R * math.sin(a), R - R * math.cos(a)))
    prof += [(0.6 + R, 6), (0.6 + R, 14)]
    V, F = [], []
    for x in (-14, 14):
        for (y, z) in prof:
            V.append((x, y, z))
    n = len(prof)
    for i in range(n - 1):
        F.append((i, i + 1, n + i + 1, n + i))
    me = bpy.data.meshes.new("sweep"); me.from_pydata(V, [], F); me.update()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new("sweep", me); bpy.context.scene.collection.objects.link(o)
    m = plain("paper_bg", rgb, 0.92); C.noise_bump(m, scale=60, strength=0.03, dist=0.01, detail=3)
    me.materials.append(m)
    return o


def plinth(x=0.0, r=0.95):
    """The kit's slide-4 disc: honed pale stone with a debossed ring the vial stands in."""
    stone = C.mineral("disc", tuple(0.62 * v for v in CHALK), 0.03, (1, 1, 1), (0.4, 0.55), 0.01)
    C.cyl("disc", (x, 0, 0), (x, 0, 0.09), r, stone, 128)
    ring = plain("ring", tuple(0.8 * v for v in CHALK), 0.6)
    C.cyl("ring", (x, 0, 0.0895), (x, 0, 0.0905), FM.BODY[2][0] * S * 1.25, ring, 96)
    return 0.0905


def vial_at(rid, c, loc, labels, mats):
    lab = FM.paper("label_" + rid, os.path.join(labels, rid + ".png"))
    return FM.vial("v_" + rid, loc, 0.0, mats, cap_mat(c), lab)


def studio(tone_hex, wash=0.13):
    t = srgb(tone_hex); base = srgb("DDE3E6")
    bg = to_lin(tuple(base[k] * (1 - wash) + t[k] * wash for k in range(3)))
    backdrop(bg)
    kick = tuple(WHITE[k] * (1 - 0.4) + to_lin(t)[k] * 0.4 for k in range(3))      # the far strip carries the Series colour
    # light: a big soft key high at the left front, two tall strips behind for the glass's long edges, a top sheet
    C.area("key", "", (-3.2, -3.8, 3.2), (0, 0, 0.6), 2.4, 300, WHITE, spread=70)
    C.area("stripL", "", (-2.4, 1.6, 1.4), (0, 0, 0.6), 0.22, 160, WHITE, sy=4.2)
    C.area("stripR", "", (2.4, 1.2, 1.4), (0, 0, 0.6), 0.22, 240, kick, sy=4.2)
    C.area("top", "", (0.3, 0.4, 4.2), (0, 0, 0.8), 1.6, 55, WHITE, spread=60)
    C.area("fill", "", (2.8, -5.0, 0.45), (0, 0, 0.35), 3.0, 240, WHITE)
    return bg


def mats_common():
    return dict(glass=FM.glass("vial"), alu=plain("alu", (0.8, 0.82, 0.84), 0.26, 1.0), cake=cake_mat(),
                plug=plain("plug", (0.30, 0.32, 0.34), 0.7))


def setup(w, h, samples):
    sc = C.setup(max(w, h), samples)
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.cycles.adaptive_threshold = 0.008
    C.world(sc, (0.9, 0.93, 0.95), 0.08)
    return sc


def shoot(sc, cam, path, expo=0.3):
    """Render, tone-map with the page's film curve (vialpics.py) and save."""
    tmp = path + ".exr"
    sc.render.image_settings.file_format = "OPEN_EXR"; sc.render.image_settings.color_depth = "32"
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp); w, h = im.size; a = np.empty(w * h * im.channels, np.float32)
    im.pixels.foreach_get(a); bpy.data.images.remove(im); os.remove(tmp)
    x = np.maximum(a.reshape(h, w, -1)[::-1, :, :3], 0) * expo
    x = np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0, 1) ** (1 / 2.2)
    Image.fromarray((x * 255 + 0.5).astype(np.uint8)).save(path, quality=90, method=6)
    print("SHOT", path, flush=True)


def one(r, a):
    w, h = int(456 * a.scale), int(760 * a.scale)
    sc = setup(w, h, a.samples)
    studio(TONES[r["c"]][0])
    z = plinth()
    vial_at(r["id"], r["c"], (0, 0, z), a.labels, mats_common())
    cam = C.camera((0.0, -7.0, 1.0), (0, 0, 0.56), lens=235)
    sc.camera = cam
    shoot(sc, cam, os.path.join(a.out, r["id"] + ".webp"))


def lineup(a):
    w, h = int(1600 * a.scale / 1.5), int(820 * a.scale / 1.5)
    sc = setup(w, h, a.samples)
    studio("CAD5DA", 0.0)
    firsts = [r for r in RECS if r["i"] == 1]
    gap = 0.62; x0 = -gap * 4
    stone = C.mineral("slab", CHALK, 0.03, (1, 1, 1), (0.4, 0.55), 0.01)
    C.box("slab", (0, 0, 0.045), (gap * 9 + 0.5, 1.0, 0.09), stone)
    m = mats_common()
    for k, r in enumerate(firsts):
        vial_at(r["id"], r["c"], (x0 + k * gap, 0, 0.09), a.labels, m)
    cam = C.camera((0.0, -9.6, 1.6), (0, 0, 0.5), lens=58)
    sc.camera = cam
    shoot(sc, cam, os.path.join(a.out, "lineup.webp"), expo=0.24)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--labels", required=True); ap.add_argument("--out", required=True)
    ap.add_argument("--ids", default=""); ap.add_argument("--lineup", action="store_true")
    ap.add_argument("--samples", type=int, default=256); ap.add_argument("--scale", type=float, default=1.5)
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
    os.makedirs(a.out, exist_ok=True)
    if a.lineup:
        lineup(a)
    for rid in [x for x in a.ids.split(",") if x]:
        one(next(r for r in RECS if r["id"] == rid), a)
