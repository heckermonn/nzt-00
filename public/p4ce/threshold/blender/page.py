# PR6 · Threshold, "The Page": one simulated take that starts as the blank page the code was typed on.
# Frame 1 is flat chalk, the same as the web page. Developer floods across it from the top of the screen and the camera
# rises: the page was a sheet lying in a tray in a dark room. A slit of light passes, the insignia develops in grain,
# the sheet is lifted out by its top edge (cloth) shedding developer (FLIP liquid), hangs as the door, glows through its
# lines and burns open from them until the light takes the screen. Mantaflow + cloth, Cycles.
#
#   python insignia_maps.py /tmp/sim/ouroboros.svg /tmp/page
#   blender -b --factory-startup --python page.py -- --build --res 64 --out /tmp/page
#   blender -b /tmp/page/page.blend --python page.py -- --render 1 240 --out /tmp/page
import bpy, sys, math, os, argparse

a = argparse.ArgumentParser()
a.add_argument('--build', action='store_true'); a.add_argument('--res', type=int, default=112)
a.add_argument('--render', type=int, nargs=2); a.add_argument('--out', default='/tmp/page')
a.add_argument('--samples', type=int, default=32); a.add_argument('--size', type=int, nargs=2, default=[960, 540])
a.add_argument('--frames', type=int, default=240); a.add_argument('--nobake', action='store_true'); a.add_argument('--blank', type=float, default=4.2)
A = a.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
END = A.frames
S = 24                                              # the opening (blank page, flood) runs this many frames before the old take
PW, PH = 1.0, 1.5                                   # the sheet, metres; the insignia sits 36% down it, 95% of its width

def keys(obj, path, frames, interp='BEZIER'):
    for f, v in frames:
        setattr(obj, path, v); obj.keyframe_insert(path, frame=f)
    ad = obj.animation_data
    if ad and ad.action:
        for fc in ad.action.fcurves:
            for k in fc.keyframe_points: k.interpolation = interp

def value_keys(sock, frames):
    for f, v in frames: sock.default_value = v; sock.keyframe_insert('default_value', frame=f)

def emissive(name, strength, color=(1, 1, 1)):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], nt.nodes['Material Output'].inputs['Surface']); return m, e

def paper_material():
    m = bpy.data.materials.new('Print'); m.use_nodes = True; nt = m.node_tree; N, Lk = nt.nodes, nt.links
    out = N['Material Output']; base = N['Principled BSDF']
    base.inputs['Base Color'].default_value = (0.82, 0.83, 0.8, 1); base.inputs['Roughness'].default_value = 0.35
    base.inputs['Coat Weight'].default_value = 0.6; base.inputs['Coat Roughness'].default_value = 0.08    # wet
    uv = N.new('ShaderNodeUVMap'); sep = N.new('ShaderNodeSeparateXYZ'); Lk.new(uv.outputs[0], sep.inputs[0])
    # where on the sheet the insignia's square sits
    mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY_ADD'; mu.inputs[1].default_value = 1 / 0.95; mu.inputs[2].default_value = 0.5 - 0.5 / 0.95
    Lk.new(sep.outputs['X'], mu.inputs[0])
    hv = 0.95 * PW / PH
    mv = N.new('ShaderNodeMath'); mv.operation = 'MULTIPLY_ADD'; mv.inputs[1].default_value = 1 / hv; mv.inputs[2].default_value = 0.5 - 0.64 / hv
    Lk.new(sep.outputs['Y'], mv.inputs[0])
    comb = N.new('ShaderNodeCombineXYZ'); Lk.new(mu.outputs[0], comb.inputs[0]); Lk.new(mv.outputs[0], comb.inputs[1])
    def img(path, non_color=True):
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path); t.extension = 'CLIP'
        if non_color: t.image.colorspace_settings.name = 'Non-Color'
        Lk.new(comb.outputs[0], t.inputs[0]); return t
    mask, dist = img(os.path.join(A.out, 'mask.png')), img(os.path.join(A.out, 'dist.png'))
    dist.extension = 'EXTEND'
    # developing: silver grain gathers where the insignia is, as the developer works
    dev = N.new('ShaderNodeValue'); dev.name = 'Develop'; value_keys(dev.outputs[0], [(1, 0.0), (30, 0.0), (112, 1.0)])
    noise = N.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 900; noise.inputs['Detail'].default_value = 1
    Lk.new(uv.outputs[0], noise.inputs['Vector'])
    thr = N.new('ShaderNodeMath'); thr.operation = 'MULTIPLY_ADD'; thr.inputs[1].default_value = 1.5; thr.inputs[2].default_value = -0.25
    Lk.new(dev.outputs[0], thr.inputs[0])
    grain = N.new('ShaderNodeMath'); grain.operation = 'GREATER_THAN'; Lk.new(thr.outputs[0], grain.inputs[0]); Lk.new(noise.outputs['Fac'], grain.inputs[1])
    ink = N.new('ShaderNodeMath'); ink.operation = 'MULTIPLY'; Lk.new(mask.outputs['Color'], ink.inputs[0]); Lk.new(grain.outputs[0], ink.inputs[1])
    col = N.new('ShaderNodeMix'); col.data_type = 'RGBA'; col.inputs['A'].default_value = (0.82, 0.83, 0.8, 1); col.inputs['B'].default_value = (0.012, 0.014, 0.016, 1)
    Lk.new(ink.outputs[0], col.inputs['Factor']); Lk.new(col.outputs['Result'], base.inputs['Base Color'])
    # backlit paper: a share of the light comes through it
    tl = N.new('ShaderNodeBsdfTranslucent'); tl.inputs['Color'].default_value = (0.9, 0.95, 1.0, 1)
    tm = N.new('ShaderNodeMixShader'); tm.inputs[0].default_value = 0.02; Lk.new(base.outputs[0], tm.inputs[1]); Lk.new(tl.outputs[0], tm.inputs[2])
    # the lines glow, then the paper burns open from them: a cool-white edge, and a hole behind it
    glow = N.new('ShaderNodeValue'); glow.name = 'Glow'; value_keys(glow.outputs[0], [(1, 0.0), (140 + S, 0.0), (156 + S, 1.0)])
    burn = N.new('ShaderNodeValue'); burn.name = 'Burn'; value_keys(burn.outputs[0], [(1, -0.02), (160 + S, -0.02), (200 + S, 0.3), (END, 0.85)])
    wob = N.new('ShaderNodeTexNoise'); wob.inputs['Scale'].default_value = 7; Lk.new(uv.outputs[0], wob.inputs['Vector'])
    wd = N.new('ShaderNodeMath'); wd.operation = 'MULTIPLY_ADD'; wd.inputs[1].default_value = 0.08; Lk.new(wob.outputs['Fac'], wd.inputs[0]); Lk.new(dist.outputs['Color'], wd.inputs[2])
    hole = N.new('ShaderNodeMath'); hole.operation = 'LESS_THAN'; Lk.new(wd.outputs[0], hole.inputs[0]); Lk.new(burn.outputs[0], hole.inputs[1])
    edge = N.new('ShaderNodeMath'); edge.operation = 'SUBTRACT'; Lk.new(burn.outputs[0], edge.inputs[0]); Lk.new(wd.outputs[0], edge.inputs[1])
    ring = N.new('ShaderNodeMapRange'); ring.inputs['From Min'].default_value = -0.03; ring.inputs['From Max'].default_value = 0.0
    ring.inputs['To Min'].default_value = 0.0; ring.inputs['To Max'].default_value = 1.0; ring.clamp = True; Lk.new(edge.outputs[0], ring.inputs['Value'])
    lit = N.new('ShaderNodeMath'); lit.operation = 'MULTIPLY'; Lk.new(mask.outputs['Color'], lit.inputs[0]); Lk.new(glow.outputs[0], lit.inputs[1])
    em_f = N.new('ShaderNodeMath'); em_f.operation = 'MAXIMUM'; Lk.new(lit.outputs[0], em_f.inputs[0]); Lk.new(ring.outputs[0], em_f.inputs[1])
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (0.85, 0.93, 1.0, 1); em.inputs['Strength'].default_value = 14
    em_mix = N.new('ShaderNodeMixShader'); Lk.new(em_f.outputs[0], em_mix.inputs[0]); Lk.new(tm.outputs[0], em_mix.inputs[1]); Lk.new(em.outputs[0], em_mix.inputs[2])
    tr = N.new('ShaderNodeBsdfTransparent')
    hole_mix = N.new('ShaderNodeMixShader'); Lk.new(hole.outputs[0], hole_mix.inputs[0]); Lk.new(em_mix.outputs[0], hole_mix.inputs[1]); Lk.new(tr.outputs[0], hole_mix.inputs[2])
    # the blank page: until the developer reaches it, the sheet is exactly the web page's chalk (#F2F3EF), lit or not
    blank = N.new('ShaderNodeValue'); blank.name = 'Blank'; value_keys(blank.outputs[0], [(1, 1.0), (40, 1.0), (72, 0.0)])
    be = N.new('ShaderNodeEmission'); be.name = 'BlankEm'; be.inputs['Color'].default_value = (0.86, 0.9, 0.74, 1); be.inputs['Strength'].default_value = A.blank   # measured: renders as #F2F3EF through AgX
    bmix = N.new('ShaderNodeMixShader'); Lk.new(blank.outputs[0], bmix.inputs[0]); Lk.new(hole_mix.outputs[0], bmix.inputs[1]); Lk.new(be.outputs[0], bmix.inputs[2])
    Lk.new(bmix.outputs[0], out.inputs['Surface'])
    return m

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, END; sc.render.fps = 24
    # ---- the tray: the fluid domain is its inside; the walls and floor are the visible enamel
    TX, TY, TZ = 0.72, 0.92, 0.7
    bpy.ops.mesh.primitive_cube_add(location=(0, 0, TZ / 2 - 0.005)); dom = bpy.context.object; dom.name = 'Domain'
    dom.scale = (TX, TY, TZ / 2); bpy.ops.object.transform_apply(scale=True)
    md = dom.modifiers.new('Fluid', 'FLUID'); md.fluid_type = 'DOMAIN'; d = md.domain_settings
    d.domain_type = 'LIQUID'; d.resolution_max = A.res; d.use_mesh = True; d.mesh_scale = 2; d.mesh_smoothen_pos = 2; d.mesh_smoothen_neg = 2
    d.use_adaptive_timesteps = True; d.cfl_condition = 2; d.timesteps_max = 16; d.timesteps_min = 2; d.cache_type = 'ALL'; d.cache_directory = os.path.join(A.out, 'cache')
    d.cache_frame_start = 1; d.cache_frame_end = END; d.surface_tension = 0.0
    d.time_scale = 0.28                                                  # slow motion: the wash crosses the page in about two seconds
    # the developer starts tipped to one end, as if the tray had just been rocked, and sloshes back
    y0 = 0.6                                                           # the dam, out of shot at frame 1, released at once
    bpy.ops.mesh.primitive_cube_add(location=(0, (y0 + TY) / 2, 0.14)); w = bpy.context.object; w.name = 'Developer'
    w.scale = (TX - 0.01, (TY - y0) / 2 - 0.01, 0.13); bpy.ops.object.transform_apply(scale=True)
    fw = w.modifiers.new('Fluid', 'FLUID'); fw.fluid_type = 'FLOW'; fw.flow_settings.flow_type = 'LIQUID'; fw.flow_settings.flow_behavior = 'GEOMETRY'
    w.hide_render = True; w.display_type = 'WIRE'
    dev = bpy.data.materials.new('Developer'); dev.use_nodes = True; b = dev.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Transmission Weight'].default_value = 1.0
    va = dev.node_tree.nodes.new('ShaderNodeVolumeAbsorption'); va.inputs['Color'].default_value = (0.1, 0.22, 0.45, 1); va.inputs['Density'].default_value = 28
    dev.node_tree.links.new(va.outputs[0], dev.node_tree.nodes['Material Output'].inputs['Volume'])     # deep blue: the wash reads as it crosses the page
    b.inputs['Roughness'].default_value = 0.02; b.inputs['IOR'].default_value = 1.33
    dom.data.materials.append(dev)
    ng = bpy.data.node_groups.new('Smooth', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    gi = ng.nodes.new('NodeGroupInput'); go = ng.nodes.new('NodeGroupOutput'); ss = ng.nodes.new('GeometryNodeSetShadeSmooth')
    ng.links.new(gi.outputs[0], ss.inputs['Geometry']); ng.links.new(ss.outputs[0], go.inputs[0])
    dom.modifiers.new('Smooth', 'NODES').node_group = ng
    enamel = bpy.data.materials.new('Enamel'); enamel.use_nodes = True; e = enamel.node_tree.nodes['Principled BSDF']
    e.inputs['Base Color'].default_value = (0.02, 0.024, 0.028, 1); e.inputs['Roughness'].default_value = 0.18
    for (x, y, sx, sy) in [(0, TY + 0.03, TX + 0.06, 0.03), (0, -TY - 0.03, TX + 0.06, 0.03), (TX + 0.03, 0, 0.03, TY), (-TX - 0.03, 0, 0.03, TY)]:
        bpy.ops.mesh.primitive_cube_add(location=(x, y, 0.15)); c = bpy.context.object; c.scale = (sx, sy, 0.16); c.data.materials.append(enamel)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, -0.006)); fl = bpy.context.object; fl.name = 'TrayFloor'; fl.scale = (TX + 0.06, TY + 0.06, 1)
    fl.data.materials.append(enamel); fl.modifiers.new('Collision', 'COLLISION')
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -0.2)); bench = bpy.context.object
    bm = bpy.data.materials.new('Bench'); bm.use_nodes = True; bm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.01, 0.011, 0.012, 1)
    bm.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.5; bench.data.materials.append(bm)
    # ---- the sheet: cloth, pinned along its top edge to a hand that lifts it out
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=34, y_subdivisions=50, size=1, location=(0, 0, 0.004)); p = bpy.context.object; p.name = 'Sheet'
    p.scale = (PW, PH, 1); bpy.ops.object.transform_apply(scale=True)
    p.data.materials.append(paper_material())
    vg = p.vertex_groups.new(name='Pin'); vg.add([v.index for v in p.data.vertices if v.co.y > PH / 2 - 0.001], 1.0, 'REPLACE')
    bpy.ops.object.empty_add(location=(0, PH / 2, 0.004)); hand = bpy.context.object; hand.name = 'Hand'
    keys(hand, 'location', [(1, (0, PH / 2, 0.004)), (92 + S, (0, PH / 2, 0.004)), (128 + S, (0, PH / 2 - 0.05, 2.05)), (140 + S, (0, PH / 2 - 0.08, 2.1)), (END, (0, PH / 2 - 0.08, 2.1))])
    keys(hand, 'rotation_euler', [(92 + S, (0, 0, 0)), (128 + S, (math.radians(-6), 0, 0)), (150 + S, (math.radians(2), 0, 0)), (END, (0, 0, 0))])
    hk = p.modifiers.new('Hook', 'HOOK'); hk.object = hand; hk.vertex_group = 'Pin'
    sc.frame_set(1); bpy.context.view_layer.update()
    hk.matrix_inverse = hand.matrix_world.inverted(); hk.center = hand.location
    cl = p.modifiers.new('Cloth', 'CLOTH'); cs = cl.settings
    cs.quality = 8; cs.mass = 0.08; cs.tension_stiffness = 60; cs.compression_stiffness = 60; cs.shear_stiffness = 20; cs.bending_stiffness = 1.2
    cs.air_damping = 2.0; cs.vertex_group_mass = 'Pin'; cl.collision_settings.distance_min = 0.004
    cl.point_cache.frame_start = 1; cl.point_cache.frame_end = END; cl.point_cache.use_disk_cache = True
    so = p.modifiers.new('Card', 'SOLIDIFY'); so.thickness = 0.012; so.offset = 0      # a card, not a film: a closed body the liquid solver handles well
    fe = p.modifiers.new('Fluid', 'FLUID'); fe.fluid_type = 'EFFECTOR'; fe.effector_settings.effector_type = 'COLLISION'
    fe.effector_settings.use_plane_init = False; fe.effector_settings.subframes = 4
    for f, v in [(1, False), (88 + S, False), (89 + S, True), (118 + S, True), (119 + S, False)]:     # it only meets the liquid as it is lifted out
        fe.effector_settings.use_effector = v; fe.effector_settings.keyframe_insert('use_effector', frame=f)
    # ---- light: the slit scan, a dim blue safelight, the light behind the door, and haze for its beams
    bpy.ops.object.light_add(type='AREA', location=(0, -1.3, 0.55)); slit = bpy.context.object; slit.name = 'Slit'
    slit.data.shape = 'RECTANGLE'; slit.data.size = 2.6; slit.data.size_y = 0.012; slit.data.energy = 260; slit.data.color = (0.9, 0.95, 1.0)
    keys(slit, 'location', [(1, (0, -1.25, 0.45)), (44, (0, -1.25, 0.45)), (92, (0, 1.25, 0.45)), (110, (0, 1.25, 0.45))])
    slit.data.keyframe_insert('energy', frame=92); slit.data.energy = 0; slit.data.keyframe_insert('energy', frame=104)
    slit.data.energy = 0; slit.data.keyframe_insert('energy', frame=36); slit.data.energy = 300; slit.data.keyframe_insert('energy', frame=46)
    bar_m, bar_e = emissive('SlitBar', 30, (0.9, 0.95, 1.0))
    value_keys(bar_e.inputs['Strength'], [(1, 0.0), (36, 0.0), (44, 30.0), (92, 30.0), (104, 0.0)])
    bpy.ops.mesh.primitive_cube_add(location=(0, 0, 0)); bar = bpy.context.object; bar.name = 'SlitBar'; bar.scale = (1.3, 0.003, 0.003); bar.parent = slit
    bar.data.materials.append(bar_m); bar.visible_camera = False
    bpy.ops.object.light_add(type='AREA', location=(-2.2, -1.8, 2.2), rotation=(math.radians(55), 0, math.radians(-50))); safe = bpy.context.object
    safe.data.size = 1.5; safe.data.energy = 30; safe.data.color = (0.35, 0.55, 0.85)
    safe.data.energy = 0; safe.data.keyframe_insert('energy', frame=1); safe.data.keyframe_insert('energy', frame=14); safe.data.energy = 30; safe.data.keyframe_insert('energy', frame=40); safe.data.energy = 260; safe.data.keyframe_insert('energy', frame=96 + S); safe.data.keyframe_insert('energy', frame=140 + S)
    safe.data.energy = 12; safe.data.keyframe_insert('energy', frame=166 + S)
    # daylight over the page at the start (it lights the flood's surface), going out as the room is revealed
    bpy.ops.object.light_add(type='AREA', location=(0, 0.1, 2.6)); day = bpy.context.object; day.data.size = 3.0; day.data.color = (0.95, 0.96, 0.94)
    for f, v in [(1, 0), (56, 0)]: day.data.energy = v; day.data.keyframe_insert('energy', frame=f)
    bpy.ops.object.light_add(type='AREA', location=(0, PH / 2 + 1.6, 1.45), rotation=(math.radians(90), 0, math.radians(180))); back = bpy.context.object; back.name = 'Back'
    back.data.size = 1.4; back.data.color = (0.85, 0.93, 1.0)
    for f, v in [(1, 0), (196 + S, 0), (END, 12000)]: back.data.energy = v; back.data.keyframe_insert('energy', frame=f)
    wall_m, wall_e = emissive('Wall', 0.0, (0.88, 0.94, 1.0))
    value_keys(wall_e.inputs['Strength'], [(1, 0.0), (196 + S, 0.0), (204 + S, 2.0), (210 + S, 10.0), (END, 60.0)])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, PH / 2 + 2.2, 1.5), rotation=(math.radians(90), 0, 0)); wl = bpy.context.object
    wl.scale = (30, 16, 1); wl.data.materials.append(wall_m)
    hot_m, hot_e = emissive('Hot', 0.0, (0.9, 0.95, 1.0))
    value_keys(hot_e.inputs['Strength'], [(1, 0.0), (158 + S, 0.0), (170 + S, 30.0), (200 + S, 60.0), (END, 200.0)])
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, PH / 2 - 0.08 + 0.5, 2.1 - PH / 2), rotation=(math.radians(90), 0, 0)); hp = bpy.context.object
    hp.scale = (0.9 * PW, 0.88 * PH, 1); hp.data.materials.append(hot_m)
    bpy.ops.mesh.primitive_cube_add(location=(0, 0.2, 1.4)); hz = bpy.context.object; hz.name = 'Haze'; hz.scale = (2.2, 2.4, 1.5)
    hm = bpy.data.materials.new('Haze'); hm.use_nodes = True; hn = hm.node_tree
    hn.nodes.remove(hn.nodes['Principled BSDF']); pv = hn.nodes.new('ShaderNodeVolumePrincipled'); pv.inputs['Density'].default_value = 0.0
    for f, v in [(1, 0.0), (138 + S, 0.0), (160 + S, 0.012), (END, 0.04)]: pv.inputs['Density'].default_value = v; pv.inputs['Density'].keyframe_insert('default_value', frame=f)
    hn.links.new(pv.outputs[0], hn.nodes['Material Output'].inputs['Volume']); hz.data.materials.append(hm)
    wd = bpy.data.worlds.new('W'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs['Color'].default_value = (0.001, 0.0012, 0.0015, 1)
    # ---- camera: grazing over the tray, rising with the sheet, square to the door, then into the light
    bpy.ops.object.camera_add(); cam = bpy.context.object; sc.camera = cam; cam.data.lens = 35; cam.data.clip_start = 0.01
    bpy.ops.object.empty_add(); aim = bpy.context.object; aim.name = 'Aim'
    tc = cam.constraints.new('TRACK_TO'); tc.target = aim; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
    ic = (0, PH / 2 - 0.08 - 0.02, 2.1 - 0.36 * PH)                      # the insignia when the sheet hangs
    pc = (0, 0.21, 0.004)                                               # the insignia's centre while the sheet lies flat
    keys(cam, 'location', [(1, (0, 0.06, 0.6)), (14, (0, 0.06, 0.61)), (46, (0, -0.1, 1.0)), (84, (0.28, -0.85, 1.4)), (112, (0, -1.5, 1.25)), (150 + S, (0, -2.9, 1.35)), (180 + S, (0, -2.6, 1.5)), (END, (ic[0], ic[1] - 0.12, ic[2]))])
    keys(aim, 'location', [(1, pc), (14, pc), (46, (0, 0.2, 0.0)), (84, (0, 0.2, 0.0)), (112, (0, 0.35, 0.3)), (150 + S, (0, 0.6, 1.35)), (180 + S, ic), (END, (ic[0], ic[1] + 1.0, ic[2]))])
    cam.data.dof.use_dof = True; cam.data.dof.focus_object = aim; cam.data.dof.aperture_fstop = 2.8
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(A.out, 'page.blend'))
    if A.nobake: return
    # ---- bake: the cloth first (the liquid needs the sheet's motion), then the liquid
    with bpy.context.temp_override(scene=sc):
        print('cloth', bpy.ops.ptcache.bake_all(bake=True))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(A.out, 'page.blend'))
    bpy.context.view_layer.objects.active = dom
    with bpy.context.temp_override(object=dom, active_object=dom, scene=sc):
        print('fluid', bpy.ops.fluid.bake_all())
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(A.out, 'page.blend'))

def render(f0, f1):
    sc = bpy.context.scene; r = sc.render
    r.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples; sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.03; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 8; sc.cycles.transmission_bounces = 8; sc.cycles.volume_bounces = 0; sc.cycles.volume_step_rate = 4
    sc.cycles.transparent_max_bounces = 8
    r.resolution_x, r.resolution_y = A.size; r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 90
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'
    for f in range(f0, f1 + 1):
        pth = os.path.join(A.out, 'frames', f'f{f:03d}.jpg')
        if os.path.exists(pth): continue
        sc.frame_set(f); r.filepath = pth; bpy.ops.render.render(write_still=True)

if A.build: build()
if A.render: render(*A.render)
