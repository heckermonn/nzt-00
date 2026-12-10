"""PR6 / Institute: the Formulary, built once for both the baked world (world.py) and the still pictures (rooms.py).

Nine lit cases in a quiet stone wall. Each case holds one series: its three sealed vials stand on a round stand that
turns, so the record being read is the one at the front. The vials are display objects, about twenty times life size.
The page draws the vials itself (real geometry, js/vials.js); here they only stand in the light so that the baked
walls and stands carry their shadows, and so that the still pictures and the product pictures show them.
"""
import math, os
import bpy
import common as C
import mats as M
from common import plain, emit, nodes, CHALK, MIST, STEEL_BLUE, INK

DAY = (0.86, 0.93, 1.0)
NW, NH, GX, GZ, Z0, DEPTH = 1.8, 2.3, 2.5, 2.95, 2.0, 1.3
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


def niche(i):
    """Centre of case i (0 to 8) on the wall: x, z."""
    r, c = divmod(i, 3); return (c - 1) * GX, Z0 + (2 - r) * GZ


def stand(i):
    """Centre of the top of case i's stand."""
    x, z = niche(i); return (x, YW + PAD_Y, z - NH / 2 + PAD_H)


def place(i, k, turn=0.0):
    """Where vial k (0, 1, 2) of case i stands and which way its label faces, the stand turned by `turn` radians.
    Vial 0 is at the front (towards the room, -y) when the stand is at rest."""
    x, y, z = stand(i); a = -math.pi / 2 + k * 2 * math.pi / 3 + turn
    return (x + RING * math.cos(a), y + RING * math.sin(a), z), a + math.pi / 2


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


def label_mesh(name, mat):
    """The label: part of a cylinder, its middle facing -y, with u running left to right as it is read."""
    r, z0, z1 = LABEL[0] * S, LABEL[1] * S, LABEL[2] * S; seg = 56; V, F, UV = [], [], []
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


def vial(name, loc, face, mats, cap, label):
    """One sealed vial standing at loc, its label facing the angle `face` (0 = towards -y). Returns its parts."""
    sc = lambda prof: [(r * S, z * S) for r, z in prof]
    parts = []
    g = M.lathe(name + "_glass", sc(BODY[:-1] + INNER), mats["glass"], 96, loc)      # one closed wall: outside up, inside down
    parts.append(g)
    parts.append(M.lathe(name + "_cake", sc(CAKE), mats["cake"], 72, loc))
    parts.append(M.lathe(name + "_plug", sc(PLUG), mats["plug"], 48, loc))
    parts.append(M.lathe(name + "_crimp", sc(CRIMP), mats["alu"], 96, loc))
    parts.append(M.lathe(name + "_cap", sc(CAP), cap, 96, loc))
    lb = label_mesh(name + "_label", label); lb.location = loc; lb.rotation_euler = (0, 0, face); parts.append(lb)
    return parts


def build(K, labels=None, turn=None, wall_half=None):
    """K gives the builder's own way of making things: box, cut, glow, into, flag, quad, add, r2.
    labels: folder of <id>.png label pictures (None: plain paper). turn: {case: radians} for stands not at rest.
    Returns (anchors, vial objects, opts)."""
    sc = bpy.context.scene
    C.world(sc, DAY, 0.12)
    # a wall of mid stone: the cases are the light in this room
    WALLC = tuple(0.55 * (0.6 * STEEL_BLUE[k] + 0.4 * MIST[k]) for k in range(3))
    WALL = C.mineral("wall", WALLC, 0.05, (0.7, 0.7, 5.0), (0.5, 0.7), 0.04)
    LINE = C.mineral("lining", CHALK, 0.03, (1, 1, 1), (0.45, 0.6), 0.015)
    FLOOR = C.mineral("floor", tuple(0.42 * (STEEL_BLUE[k] + MIST[k]) for k in range(3)), 0.06, (1, 1, 1), (0.05, 0.16), 0.012)
    PAD = C.mineral("pad", CHALK, 0.03, (1, 1, 1), (0.35, 0.5), 0.012)
    RIM = plain("rim", (INK[0] * 1.6, INK[1] * 1.6, INK[2] * 1.6), 0.45)        # dark satin, not metal: its light can be baked
    mats = vial_mats()
    caps = [plain("cap%d" % i, CAPS[i], 0.42) for i in range(9)]
    half = wall_half or (HX + 0.6)
    FRAME = M.worn_steel("frame", (INK[0] * 2.4, INK[1] * 2.4, INK[2] * 2.6), 0.5)
    K.into("wall", "split", K.r2(1024), K.r2(256)); K.flag("wall", grain=[1.6, 0.11])
    wall = K.box("wall", (0, YW + 1.0, 6.0), (2 * half, 2.0, 12.0), WALL)
    wall["shave"] = "+y,-z,+z,+x,-x"
    anch, vials = {}, []
    T = 0.03                                                   # lining thickness
    for i in range(9):
        x, z = niche(i)
        K.cut(wall, C.box("cut", (x, YW + DEPTH / 2 - 0.05, z), (NW, DEPTH + 0.1, NH), None))
        lg = "lining%d" % (i // 3)                             # one light map to a row of cases: a case is read from close by
        K.into(lg, "split", K.r2(2048), K.r2(128)); K.flag(lg, grain=[0.7, 0.05])
        K.box("line_b", (x, YW + DEPTH - T / 2, z), (NW, T, NH), LINE)
        for s in (-1, 1):
            K.box("line_s", (x + s * (NW / 2 - T / 2), YW + DEPTH / 2, z), (T, DEPTH, NH), LINE)
            K.box("line_t", (x, YW + DEPTH / 2, z + s * (NH / 2 - T / 2)), (NW - 2 * T, DEPTH, T), LINE)
        # two lines of light up the sides of each case, near the front (they draw long highlights down the glass),
        # and a low even glow from the back
        for s_ in (-1, 1):
            K.glow(C.box("side%d" % (i + 1), (x + s_ * (NW / 2 - T - 0.011), YW + 0.10, z), (0.02, 0.07, NH * 0.8), emit("side%d" % i, DAY, SIDE_W)), DAY, SIDE_W)
        K.glow(C.box("back%d" % (i + 1), (x, YW + DEPTH - T - 0.012, z + 0.1), (NW - 2 * T - 0.3, 0.02, NH - 2 * T - 0.5), emit("back%d" % i, DAY, BACK_W)), DAY, BACK_W)
        # the stand: a dark metal drum with a stone top
        px, py, pz = stand(i)
        K.into("fit", "split", K.r2(1024), K.r2(64))
        drum = K.add(C.cyl("drum", (px, py, pz - PAD_H), (px, py, pz - 0.004), PAD_R, RIM, 96))
        bv = drum.modifiers.new("b", "BEVEL"); bv.width = 0.008; bv.segments = 3; bv.limit_method = "ANGLE"; bv.angle_limit = math.radians(40)
        # a slim dark frame round the mouth of the case, standing a little proud of the stone
        fw, fp = 0.035, 0.014
        for s_ in (-1, 1):
            K.box("frame_s", (x + s_ * (NW / 2 + fw / 2), YW - fp / 2 + 0.002, z), (fw, fp + 0.004, NH + 2 * fw), FRAME, 0.004)
            K.box("frame_t", (x, YW - fp / 2 + 0.002, z + s_ * (NH / 2 + fw / 2)), (NW, fp + 0.004, fw), FRAME, 0.004)
        K.into("pads", "split", K.r2(768), K.r2(64)); K.flag("pads", pads=True)
        K.add(pad_top("pad%d" % (i + 1), i, PAD))
        for k in range(3):
            loc, face = place(i, k, (turn or {}).get(i, 0.0))
            rid = "PR6-C-%02d%02d" % (i + 1, k + 1)
            lab = paper("label_" + rid, os.path.join(labels, rid + ".png") if labels else None)
            vials += vial("v%d_%d" % (i + 1, k + 1), loc, face, mats, caps[i], lab)
        anch["n%d" % (i + 1)] = dict(rect=[[x - NW / 2, YW, z + NH / 2], [x + NW / 2, YW, z - NH / 2]], vial=[px, py, pz], p=[x, YW, z])
    K.into("floor", "split", K.r2(1024), K.r2(256)); K.flag("floor", reflect=0.6, grain=[1.8, 0.07])
    K.quad("floor", [(-half, -HD - 2, 0), (half, -HD - 2, 0), (half, YW, 0), (-half, YW, 0)], FLOOR)
    K.into("shell", "split", K.r2(512), K.r2(128)); K.flag("shell", grain=[1.6, 0.10])
    K.box("ceil", (0, -HD / 2, 12.1), (2 * half, HD, 0.2), WALL)
    for s in (-1, 1):
        K.box("return", (s * (half - 0.3), -HD / 2, 6), (0.6, HD, 12), WALL)
    C.area("wash", "", (0, -3.0, 11.6), (0, YW, 5.0), 16, 260, DAY, sy=0.8)
    C.area("fill", "", (0, -12, 5), (0, 0, 5), 14, 120, DAY, sy=8)
    anch.update(cam=dict(p=[0, -13.6, 4.6], t=[0, YW, 4.72]),
                dims=dict(NW=NW, NH=NH, HX=HX, HD=HD, vial_h=VH, vial_s=S, pad_r=PAD_R, pad_h=PAD_H, pad_y=PAD_Y, pad_span=PAD_SPAN, ring=RING, GX=GX, GZ=GZ, Z0=Z0,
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
