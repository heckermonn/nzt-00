"""PR6 / Institute: the Formulary, built once for both the baked world (world.py) and the still pictures (rooms.py).

One pale laboratory cold-store cabinet, three shelves by three bays, one Series to a bay (Dec 2026; it replaced the
dark wall of lit niches). Every record of a Series stands in its bay on a stepped rack, rows of five, front first. The
vials are display objects, about fifteen times life size (the product pictures use twenty).
The page draws the vials itself (real geometry, js/vials.js); here they only stand in the light so that the baked
walls and stands carry their shadows, and so that the still pictures and the product pictures show them.
"""
import math, os
import bpy
import common as C
import mats as M
from common import plain, emit, nodes, CHALK, MIST, STEEL_BLUE, INK

DAY = (0.86, 0.93, 1.0)
NW, NH, GX, GZ, Z0, DEPTH = 2.2, 2.45, 2.5, 2.95, 2.0, 1.6
YW, HX, HD = 0.0, 9.0, 18.0
S = 20.5                                   # vial scale: a 49 mm vial stands 1.0 m tall
PAD_R, PAD_H, RING, PAD_Y = 0.58, 0.10, 0.305, 0.665   # the stand: radius, height, the circle the vials stand on, its depth in the case
PAD_SPAN = 2 * PAD_R * 1.06                # the square of the pads' light map that one stand's top fills
LABEL_ARC = 0.6                            # the label wraps this much of the way round
SIDE_W, BACK_W = 30.0, 0.85                # how bright the side lines and the back of a case are
# the vial, life size in metres: (radius, height) profiles turned about the axis. A 10R tubing vial: a base with a
# shallow push-up, a rounded heel, a shoulder that runs into the neck in one S, and a bead with a rounded lip. The
# stopper's flange lies on the lip, the aluminium seal is rolled under the bead, and a flip-off cap sits on the seal.
def _s(r0, z0, r1, z1, n=12):
    """An S from (r0, z0) to (r1, z1), level at both ends (the shoulder)."""
    return [(round(r1 + (r0 - r1) * (0.5 + 0.5 * math.cos(math.pi * k / n)), 5), round(z0 + (z1 - z0) * k / n, 5)) for k in range(n + 1)]


def _arc(cr, cz, r, a0, a1, n=5):
    """Part of a circle about (cr, cz), angles in degrees from +r towards +z (fillets and rolled edges)."""
    return [(round(cr + r * math.cos(math.radians(a0 + (a1 - a0) * k / n)), 5), round(cz + r * math.sin(math.radians(a0 + (a1 - a0) * k / n)), 5)) for k in range(n + 1)]


BODY = ([(0.0, 0.0007), (0.0050, 0.0005), (0.0082, 0.0001), (0.0097, 0.0)] + _arc(0.0097, 0.0018, 0.0018, -90, 0, 6)[1:]
        + _s(0.0115, 0.0296, 0.0066, 0.0386, 14) + [(0.0066, 0.0420)] + _arc(0.0072, 0.0420, 0.0006, 180, 90, 3)[1:]
        + [(0.0079, 0.0427)] + _arc(0.0079, 0.0433, 0.0006, -90, 0, 3)[1:] + [(0.0085, 0.0454)] + _arc(0.0077, 0.0454, 0.0008, 0, 90, 4)[1:] + [(0.0, 0.0462)])
# the inside of the glass, from the mouth down (Cycles only: the wall is 1.1 mm, the heel and the base are thicker)
INNER = ([(0.0060, 0.0462)] + _arc(0.0060, 0.0457, 0.0005, 90, 180, 3)[1:] + [(0.0055, 0.0392)] + _s(0.0055, 0.0386, 0.0104, 0.0296, 14)
         + [(0.0104, 0.0044)] + _arc(0.0080, 0.0044, 0.0024, 0, -90, 6)[1:] + [(0.0040, 0.00185), (0.0, 0.00185)])
CAKE = [(0.0, 0.0019), (0.0095, 0.0019)] + _arc(0.0095, 0.0023, 0.0004, -90, 0, 3)[1:] + [(0.0099, 0.0100), (0.0098, 0.0105), (0.0094, 0.0108), (0.0086, 0.0107), (0.0068, 0.0103), (0.0036, 0.0100), (0.0, 0.0099)]
PLUG = [(0.0, 0.0372), (0.0048, 0.0372), (0.0054, 0.0378), (0.0054, 0.0462), (0.0084, 0.0462), (0.0084, 0.0479), (0.0081, 0.0482), (0.0, 0.0482)]
CRIMP = ([(0.0080, 0.0426)] + _arc(0.0087, 0.0430, 0.0005, -110, 0, 4) + [(0.0092, 0.0481)] + _arc(0.0086, 0.0481, 0.0006, 0, 90, 4)[1:] + [(0.0046, 0.0487), (0.0044, 0.0484), (0.0, 0.0484)])
CAP = ([(0.0, 0.0488), (0.0091, 0.0488)] + _arc(0.0091, 0.0493, 0.0005, -90, 0, 3)[1:] + [(0.0096, 0.0503)] + _arc(0.0088, 0.0503, 0.0008, 0, 90, 5)[1:]
       + [(0.0080, 0.0511), (0.0076, 0.05095), (0.0040, 0.0509), (0.0, 0.0509)])
LABEL = (0.01158, 0.0122, 0.0274)          # radius, bottom, top
CAPS = [CHALK, STEEL_BLUE, INK, STEEL_BLUE, MIST, INK, STEEL_BLUE, CHALK, MIST]   # one cap colour per series
VH = max(z for _, z in CAP) * S


def glass(name):
    """Clear glass that lets light through to what stands behind it (no caustics are traced, so shadow rays pass)."""
    m = C.glass(name, (0.95, 0.975, 0.985), 0.0, 1.47); n, l = nodes(m)
    b = n["Principled BSDF"]; out = n["Material Output"]
    lp = n.new("ShaderNodeLightPath"); tr = n.new("ShaderNodeBsdfTransparent"); tr.inputs[0].default_value = (0.9, 0.93, 0.94, 1)
    mix = n.new("ShaderNodeMixShader")
    l.new(lp.outputs["Is Shadow Ray"], mix.inputs[0]); l.new(b.outputs[0], mix.inputs[1]); l.new(tr.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs["Surface"])
    for k in ("use_transparent_shadow",):
        if hasattr(m, k):
            setattr(m, k, True)
    return m


def _objpos(n, l, scale=(1, 1, 1)):
    """Object coordinates, in life-size millimetres (the vials are built S times life size)."""
    tc = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = tuple(1000.0 / S * k for k in scale)
    l.new(tc.outputs["Object"], mp.inputs["Vector"])
    return mp.outputs[0]


def aluminium(name="alu", rgb=(0.80, 0.82, 0.84)):
    """The seal: spun aluminium. Fine grooves run round it, so its highlights stand as upright streaks."""
    m = plain(name, rgb, 0.30, 1.0); n, l = nodes(m); b = n["Principled BSDF"]
    b.inputs["Anisotropic"].default_value = 0.72
    tg = n.new("ShaderNodeTangent"); tg.direction_type = "RADIAL"; tg.axis = "Z"; l.new(tg.outputs[0], b.inputs["Tangent"])
    v = _objpos(n, l, (0.02, 0.02, 9.0))                       # stretched round the axis: rings
    nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 6.0; nz.inputs["Detail"].default_value = 3
    l.new(v, nz.inputs["Vector"])
    rr = n.new("ShaderNodeMapRange"); rr.inputs["To Min"].default_value = 0.24; rr.inputs["To Max"].default_value = 0.40
    l.new(nz.outputs["Fac"], rr.inputs["Value"]); l.new(rr.outputs[0], b.inputs["Roughness"])
    bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.12; bp.inputs["Distance"].default_value = 0.00002 * S
    l.new(nz.outputs["Fac"], bp.inputs["Height"]); l.new(bp.outputs[0], b.inputs["Normal"])
    return m


def rubber(name="plug", rgb=(0.085, 0.09, 0.095)):
    """Grey butyl: matt, very slightly mottled, with the dull sheen of a moulded surface."""
    m = plain(name, rgb, 0.62, 0.0, spec=0.35); n, l = nodes(m); b = n["Principled BSDF"]
    b.inputs["Sheen Weight"].default_value = 0.15
    nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.0; nz.inputs["Detail"].default_value = 5
    l.new(_objpos(n, l), nz.inputs["Vector"])
    bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.2; bp.inputs["Distance"].default_value = 0.00004 * S
    l.new(nz.outputs["Fac"], bp.inputs["Height"]); l.new(bp.outputs[0], b.inputs["Normal"])
    return m


def cake(name="cake", glow=0.0):
    """Freeze-dried cake: a chalk-white plug of sponge. Open pores (cells), a finer tooth over them, and light that
    gets a little way in, so it stays white and soft-edged in the shade of the label."""
    m = plain(name, (0.94, 0.945, 0.94), 0.96, 0.0, spec=0.2); n, l = nodes(m); b = n["Principled BSDF"]
    b.inputs["Subsurface Weight"].default_value = 0.55; b.inputs["Subsurface Scale"].default_value = 0.0012 * S
    b.inputs["Subsurface Radius"].default_value = (1.0, 0.95, 0.9)
    if glow:
        b.inputs["Emission Color"].default_value = (0.95, 0.96, 0.97, 1); b.inputs["Emission Strength"].default_value = glow
    v = _objpos(n, l)
    vo = n.new("ShaderNodeTexVoronoi"); vo.feature = "F1"; vo.inputs["Scale"].default_value = 2.6; vo.inputs["Randomness"].default_value = 1.0
    l.new(v, vo.inputs["Vector"])
    pore = n.new("ShaderNodeMapRange"); pore.inputs["From Min"].default_value = 0.0; pore.inputs["From Max"].default_value = 0.42
    l.new(vo.outputs["Distance"], pore.inputs["Value"])                    # 0 in a pore's middle, 1 on the walls between
    nz = n.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 9.0; nz.inputs["Detail"].default_value = 6; nz.inputs["Roughness"].default_value = 0.7
    l.new(v, nz.inputs["Vector"])
    lo = n.new("ShaderNodeTexNoise"); lo.inputs["Scale"].default_value = 0.5; lo.inputs["Detail"].default_value = 3
    l.new(v, lo.inputs["Vector"])
    h = n.new("ShaderNodeMath"); h.operation = "MULTIPLY_ADD"; h.inputs[1].default_value = 0.6
    l.new(pore.outputs[0], h.inputs[0]); l.new(nz.outputs["Fac"], h.inputs[2])
    h2 = n.new("ShaderNodeMath"); h2.operation = "MULTIPLY_ADD"; h2.inputs[1].default_value = 1.6
    l.new(lo.outputs["Fac"], h2.inputs[0]); l.new(h.outputs[0], h2.inputs[2])
    bp = n.new("ShaderNodeBump"); bp.inputs["Strength"].default_value = 0.8; bp.inputs["Distance"].default_value = 0.0006 * S
    l.new(h2.outputs[0], bp.inputs["Height"]); l.new(bp.outputs[0], b.inputs["Normal"])
    tone = n.new("ShaderNodeMapRange"); tone.inputs["To Min"].default_value = 0.8; tone.inputs["To Max"].default_value = 1.0
    l.new(pore.outputs[0], tone.inputs["Value"])
    mul = n.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs["Factor"].default_value = 1.0
    mul.inputs[6].default_value = (0.94, 0.945, 0.94, 1); l.new(tone.outputs[0], mul.inputs[7]); l.new(mul.outputs[2], b.inputs["Base Color"])
    return m


def vial_mats(glow=0.0):
    return dict(glass=glass("vial"), alu=aluminium(), cake=cake(glow=glow), plug=rubber())


def paper(name, image=None):
    m = plain(name, (0.86, 0.87, 0.85), 0.55)
    if image:
        n, l = nodes(m); t = n.new("ShaderNodeTexImage"); t.image = bpy.data.images.load(image); t.extension = "EXTEND"
        l.new(t.outputs["Color"], n["Principled BSDF"].inputs["Base Color"])
    return m


def label_mesh(name, mat, s=None):
    """The label: part of a cylinder, its middle facing -y, with u running left to right as it is read."""
    s = s or S; r, z0, z1 = LABEL[0] * s, LABEL[1] * s, LABEL[2] * s; seg = 56; V, F, UV = [], [], []
    for j in range(seg + 1):
        u = j / seg; a = -math.pi / 2 + (u - 0.5) * 2 * math.pi * LABEL_ARC
        V += [(r * math.cos(a), r * math.sin(a), z0), (r * math.cos(a), r * math.sin(a), z1)]
    for j in range(seg):
        F.append((2 * j, 2 * j + 2, 2 * j + 3, 2 * j + 1)); UV.append([(j / seg, 0), ((j + 1) / seg, 0), ((j + 1) / seg, 1), (j / seg, 1)])
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update()
    uv = me.uv_layers.new(name="UVMap")
    for p, c in zip(me.polygons, UV):
        p.use_smooth = True
        for li, co in zip(p.loop_indices, c):
            uv.data[li].uv = co
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def vial(name, loc, face, mats, cap, label, s=None):
    """One sealed vial standing at loc, its label facing the angle `face` (0 = towards -y). Returns its parts."""
    s = s or S; sc = lambda prof: [(r * s, z * s) for r, z in prof]
    parts = []
    g = M.lathe(name + "_glass", sc(BODY[:-1] + INNER), mats["glass"], 96, loc)      # one closed wall: outside up, inside down
    parts.append(g)
    parts.append(M.lathe(name + "_cake", sc(CAKE), mats["cake"], 72, loc))
    parts.append(M.lathe(name + "_plug", sc(PLUG), mats["plug"], 48, loc))
    parts.append(M.lathe(name + "_crimp", sc(CRIMP), mats["alu"], 96, loc))
    parts.append(M.lathe(name + "_cap", sc(CAP), cap, 96, loc))
    lb = label_mesh(name + "_label", label, s); lb.location = loc; lb.rotation_euler = (0, 0, face); parts.append(lb)
    return parts


def niche(i):
    """Centre of bay i (0 to 8) of the cabinet: x, z. (The same nine places the wall's cases had.)"""
    r, c = divmod(i, 3); return (c - 1) * GX, Z0 + (2 - r) * GZ


# ---------------------------------------------------------------------------------------------- the cold cabinet
# One pale laboratory cold-store against the far wall: three shelves by three bays, a glass door on each bay (the
# page draws the glass, frosted, so it is not in the bake), and in each bay a stepped rack of three tiers that holds
# every record of its Series in rows of five, front tier first. Each bay has a printed label on the rail under it.
CS = 14.5                                  # the cabinet's vial scale: a 49 mm vial stands 0.74 m tall
PITCH, TIERS, PER = 0.41, 3, 5             # vials along a tier, tiers, vials to a tier
TD, TH, T0 = 0.42, 0.46, 0.20              # tier depth, rise, and where the front tier begins behind the door
BAY_FLOOR = 0.06                           # the bay's floor stands this far above the bottom of its opening


def bay_floor(i):
    x, z = niche(i); return z - NH / 2 + BAY_FLOOR


def slot(i, k, n):
    """Where vial k of n stands in bay i: (x, y, z) of its foot. Tiers fill from the front; a tier is centred."""
    x, _ = niche(i); t = k // PER; m = min(PER, n - t * PER); j = k % PER
    return (x + (j - (m - 1) / 2) * PITCH, YW + T0 + TD * (t + 0.5), bay_floor(i) + t * TH + 0.004)


def stand(i):
    """The middle of the front tier of bay i (kept for the still pictures)."""
    x, _ = niche(i); return (x, YW + T0 + TD / 2, bay_floor(i))


def place(i, k, turn=0.0, n=3):
    return slot(i, k, n), 0.0


def strip_png(path, s):
    """The printed label on the rail under a bay: the Series colour, its number and its name."""
    from PIL import Image, ImageDraw, ImageFont
    W_, H_ = 1200, 160
    im = Image.new("RGB", (W_, H_), (232, 234, 230)); d = ImageDraw.Draw(im)
    fd = os.environ.get("PR6_FONTS", "/usr/share/fonts/truetype")
    def font(nm, sz):
        for p in (os.path.join(fd, "freefont", nm), os.path.join(fd, nm)):
            if os.path.exists(p):
                return ImageFont.truetype(p, sz)
        return ImageFont.load_default()
    tone = tuple(int(s["tone"][k:k + 2], 16) for k in (1, 3, 5))
    d.rectangle([0, 0, 22, H_], fill=tone)
    d.text((58, H_ / 2), s["c"], font=font("FreeMono.ttf", 64), fill=(70, 78, 84), anchor="lm")
    d.text((190, H_ / 2), s["f"], font=font("FreeSans.ttf", 74), fill=(23, 28, 31), anchor="lm")
    d.line([(W_ - 220, H_ - 40), (W_ - 40, H_ - 40)], fill=(150, 158, 162), width=3)
    for q in range(10):
        xq = W_ - 220 + q * 20; d.line([(xq, H_ - 40), (xq, H_ - (58 if q % 5 == 0 else 50))], fill=(150, 158, 162), width=3)
    im.save(path)


def card(name, c, w, h, mat):
    """A flat printed card facing the room (-y), its picture filling it."""
    x, y, z = c
    V = [(x - w / 2, y, z - h / 2), (x + w / 2, y, z - h / 2), (x + w / 2, y, z + h / 2), (x - w / 2, y, z + h / 2)]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], [(0, 1, 2, 3)]); me.update()
    uv = me.uv_layers.new(name="UVMap")
    for li, co in zip(me.polygons[0].loop_indices, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[li].uv = co
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o


def build(K, labels=None, turn=None, wall_half=None):
    """K gives the builder's own way of making things: box, cut, glow, into, flag, quad, add, r2.
    labels: folder of <id>.png label pictures (None: plain paper). Returns (anchors, vial objects, opts)."""
    import json, tempfile
    sc = bpy.context.scene
    C.world(sc, DAY, 0.18)
    here = os.path.dirname(os.path.abspath(__file__))
    recs = json.load(open(os.path.join(here, "catalog.json"))); tones = json.load(open(os.path.join(here, "tones.json")))
    series = []
    for c in sorted(set(r["c"] for r in recs)):
        its = sorted([r for r in recs if r["c"] == c], key=lambda r: r["i"])
        series.append(dict(c=c, f=its[0]["field"], tone="#" + tones[c][0], items=its))
    # the room: pale and cold. Epoxy floor, enamelled walls; the cabinet and its bays are the light
    WALLC = tuple(0.62 * (0.35 * STEEL_BLUE[k] + 0.65 * MIST[k]) for k in range(3))
    WALL = C.mineral("wall", WALLC, 0.03, (1, 1, 6.0), (0.4, 0.55), 0.015)
    FLOOR = C.mineral("floor", tuple(0.5 * (0.3 * STEEL_BLUE[k] + 0.7 * MIST[k]) for k in range(3)), 0.04, (1, 1, 1), (0.08, 0.18), 0.008)
    BODY_M = plain("carcass", tuple(0.86 * CHALK[k] for k in range(3)), 0.32, 0.0, coat=0.35)        # powder-coated steel
    TRIM = M.worn_steel("trim", (0.72, 0.74, 0.76), 0.28)                                            # brushed steel
    LINE = plain("enamel", tuple(0.93 * CHALK[k] for k in range(3)), 0.38, 0.0, coat=0.2)
    RACK = C.mineral("rack", CHALK, 0.02, (1, 1, 1), (0.3, 0.42), 0.006)
    KICK = plain("kick", (INK[0] * 2.2, INK[1] * 2.2, INK[2] * 2.4), 0.5)
    mats = vial_mats()
    half = wall_half or (HX + 0.6)
    # cabinet extents: three bays of pitch GX, with a stile each side; three rows of pitch GZ
    CW = 3 * GX + 0.3; CX0, CX1 = -CW / 2, CW / 2
    ZB, ZT = Z0 - NH / 2 - 0.62, Z0 + 2 * GZ + NH / 2 + 0.55             # plinth top, cornice bottom
    CD = DEPTH + 0.25                                                     # carcass depth behind the front face
    K.into("wall", "split", K.r2(1024), K.r2(256)); K.flag("wall", grain=[1.6, 0.06])
    wall = K.box("wall", (0, YW + CD + 0.5, 6.0), (2 * half, 1.0, 12.0), WALL); wall["shave"] = "+y,-z,+z,+x,-x"
    # ---- the carcass, its bays cut out of it
    K.into("carcass", "split", K.r2(2048), K.r2(256)); K.flag("carcass", grain=[0.9, 0.03])
    car = K.box("carcass", (0, YW + CD / 2, (ZB + ZT) / 2), (CW, CD, ZT - ZB), BODY_M); car["shave"] = "+y"
    for i in range(9):
        x, z = niche(i)
        K.cut(car, C.box("cut", (x, YW + DEPTH / 2 - 0.05, z), (NW, DEPTH + 0.1, NH), None))
    K.box("plinth", (0, YW + CD / 2 + 0.06, ZB / 2), (CW - 0.1, CD - 0.12, ZB), BODY_M, 0.01)
    K.box("kick", (0, YW + 0.09, 0.06), (CW - 0.12, 0.02, 0.12), KICK)
    K.box("cornice", (0, YW + CD / 2 - 0.03, ZT + 0.32), (CW + 0.12, CD + 0.06, 0.64), BODY_M, 0.012, seg=3)
    # ---- steel: the rails under each row (the labels sit on them), door frames and handles, the cornice's light slot
    K.into("steel", "combined", K.r2(1024))
    for r in range(3):
        z = Z0 + (2 - r) * GZ - NH / 2 - 0.20
        K.box("rail", (0, YW - 0.03, z), (CW - 0.2, 0.06, 0.22), TRIM, 0.01, seg=2)
    for i in range(9):
        x, z = niche(i); fw, fp = 0.05, 0.045
        for s_ in (-1, 1):
            K.box("door_s", (x + s_ * (NW / 2 + fw / 2 - 0.01), YW - fp / 2, z), (fw, fp, NH + 2 * fw - 0.02), TRIM, 0.006)
            K.box("door_t", (x, YW - fp / 2, z + s_ * (NH / 2 + fw / 2 - 0.01)), (NW - 0.02, fp, fw), TRIM, 0.006)
        hx = x + NW / 2 - 0.16
        K.box("handle", (hx, YW - 0.11, z), (0.035, 0.035, NH * 0.62), TRIM, 0.012, seg=3)
        for s_ in (-1, 1):
            K.box("handle_post", (hx, YW - 0.07, z + s_ * NH * 0.28), (0.03, 0.06, 0.03), TRIM, 0.006)
    # ---- the printed labels on the rails
    K.into("labels", "split", K.r2(1024), K.r2(1024))
    tmp = tempfile.mkdtemp(prefix="pr6strip")
    for i in range(9):
        s = series[i]; x, z = niche(i); p = os.path.join(tmp, "strip%d.png" % (i + 1)); strip_png(p, s)
        zr = z - NH / 2 - 0.20
        K.add(card("strip%d" % (i + 1), (x - NW / 2 + 0.62, YW - 0.061, zr), 1.12, 0.15, paper("strip%d" % (i + 1), p)))
    # ---- inside each bay: enamel lining, the stepped rack, a light along the top and a soft glow from the back
    anch, vials = {}, []
    T = 0.03
    for i in range(9):
        x, z = niche(i); s = series[i]; items = s["items"]; n = len(items)
        lg = "lining%d" % (i // 3)
        K.into(lg, "split", K.r2(2048), K.r2(128)); K.flag(lg, grain=[0.7, 0.03])
        K.box("line_b", (x, YW + DEPTH - T / 2, z), (NW, T, NH), LINE)
        for s_ in (-1, 1):
            K.box("line_s", (x + s_ * (NW / 2 - T / 2), YW + DEPTH / 2, z), (T, DEPTH, NH), LINE)
            K.box("line_t", (x, YW + DEPTH / 2, z + s_ * (NH / 2 - T / 2)), (NW - 2 * T, DEPTH, T), LINE)
        f0 = bay_floor(i)
        K.box("bayfloor", (x, YW + DEPTH / 2, (z - NH / 2 + T + f0) / 2), (NW - 2 * T, DEPTH, f0 - (z - NH / 2 + T) + 0.002), LINE)
        K.into("rack%d" % (i // 3), "split", K.r2(1024), K.r2(64))
        for t in range(TIERS):
            h = (t + 1) * TH if t else 0.004
            y0 = YW + T0 + TD * t
            K.box("tier", (x, (y0 + YW + DEPTH - T) / 2, f0 + (t * TH) / 2 if t else f0 + 0.002), (NW - 2 * T - 0.06, YW + DEPTH - T - y0, max(0.004, t * TH)), RACK, 0.006 if t else 0.0)
        # a cool line of light behind the top of the door, and the back of the bay lit low and even
        K.glow(C.box("side%d" % (i + 1), (x, YW + 0.12, z + NH / 2 - T - 0.03), (NW - 2 * T - 0.2, 0.06, 0.025), emit("side%d" % i, DAY, SIDE_W * 1.4)), DAY, SIDE_W * 1.4)
        # the whole back of the bay is a light box (as in a laboratory fridge): the vials stand against it
        K.glow(C.box("back%d" % (i + 1), (x, YW + DEPTH - T - 0.012, z), (NW - 2 * T - 0.01, 0.02, NH - 2 * T - 0.01), emit("back%d" % i, DAY, BACK_W * 0.5)), DAY, BACK_W * 0.5)
        for k, r in enumerate(items):
            loc = slot(i, k, n); rid = r["id"]
            lab = paper("label_" + rid, os.path.join(labels, rid + ".png") if labels and os.path.exists(os.path.join(labels, rid + ".png")) else None)
            vials += vial("v%d_%d" % (i + 1, k + 1), loc, 0.0, mats, plain("cap_%s" % rid, C.lin(s["tone"][1:]), 0.42), lab, s=CS)
        anch["n%d" % (i + 1)] = dict(rect=[[x - NW / 2, YW, z + NH / 2], [x + NW / 2, YW, z - NH / 2]], vial=[x, YW + T0 + TD / 2, f0], p=[x, YW, z], n=n)
    # ---- the room
    K.into("floor", "split", K.r2(1024), K.r2(256)); K.flag("floor", reflect=0.5, grain=[1.8, 0.05])
    K.quad("floor", [(-half, -HD - 2, 0), (half, -HD - 2, 0), (half, YW + CD, 0), (-half, YW + CD, 0)], FLOOR)
    K.into("shell", "split", K.r2(512), K.r2(128)); K.flag("shell", grain=[1.6, 0.06])
    K.box("ceil", (0, -HD / 2 + CD / 2, 12.1), (2 * half, HD + CD, 0.2), WALL)
    for s in (-1, 1):
        K.box("return", (s * (half - 0.3), -HD / 2 + CD / 2, 6), (0.6, HD + CD, 12), WALL)
    C.area("wash", "", (0, -4.0, 11.6), (0, YW, 4.0), 14, 380, DAY, sy=1.2)
    C.area("fill", "", (0, -12, 5), (0, 0, 5), 14, 160, DAY, sy=8)
    anch.update(cam=dict(p=[0, -13.6, 4.6], t=[0, YW, 4.72]),
                dims=dict(NW=NW, NH=NH, HX=HX, HD=HD, vial_h=max(z_ for _, z_ in CAP) * CS, vial_s=CS, GX=GX, GZ=GZ, Z0=Z0, YW=YW, DEPTH=DEPTH,
                          pitch=PITCH, tiers=TIERS, per=PER, td=TD, th=TH, t0=T0, bay_floor=BAY_FLOOR, cabinet=1,
                          label_arc=LABEL_ARC, body=BODY, cake=CAKE, plug=PLUG, crimp=CRIMP, cap=CAP, label=list(LABEL),
                          caps=[[round(v, 4) for v in c] for c in CAPS]))
    return anch, vials, dict(expo=0.6)


def pad_top(name, i, mat):
    """The top of one stand: a disc whose UVs are its own square of a three by three sheet, straight from position,
    so the page can turn the vials' shadows with the stand."""
    px, py, pz = stand(i); r, c = divmod(i, 3); seg = 72
    V = [(px, py, pz)] + [(px + PAD_R * math.cos(2 * math.pi * k / seg), py + PAD_R * math.sin(2 * math.pi * k / seg), pz) for k in range(seg)]
    F = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]
    me = bpy.data.meshes.new(name); me.from_pydata(V, [], F); me.update()
    uv = me.uv_layers.new(name="UVMap")
    for l in me.loops:
        p = me.vertices[l.vertex_index].co
        uv.data[l.index].uv = ((c + 0.5 + (p.x - px) / PAD_SPAN) / 3, (2 - r + 0.5 + (p.y - py) / PAD_SPAN) / 3)
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o
