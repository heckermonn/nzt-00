# PR6 · Threshold, direction B "The Pour": one simulated take.
# Eight drops fall into still black liquid (the eight characters of the code); the insignia rises out of it flat,
# shedding liquid, stands upright and turns under a sweeping strip light; then it slams back down flat and the light
# comes up through the ring while the camera dives into it. Mantaflow FLIP liquid, Cycles.
#
#   blender -b --factory-startup --python pour.py -- --build --res 128 --out /tmp/pour            (scene + bake)
#   blender -b /tmp/pour/pour.blend --python pour.py -- --render 1 48 --out /tmp/pour              (frames)
import bpy, sys, math, os, argparse
from mathutils import Vector

a = argparse.ArgumentParser()
a.add_argument('--build', action='store_true'); a.add_argument('--res', type=int, default=128)
a.add_argument('--render', type=int, nargs=2); a.add_argument('--out', default='/tmp/pour')
a.add_argument('--svg', default='/tmp/sim/ouroboros.svg'); a.add_argument('--samples', type=int, default=48)
a.add_argument('--size', type=int, nargs=2, default=[1280, 720]); a.add_argument('--frames', type=int, default=192)
A = a.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
os.makedirs(A.out, exist_ok=True)

FPS, END = 24, A.frames
CHALK, INK, STEEL, DEEP, SKY = (0.887, 0.896, 0.862), (0.0085, 0.012, 0.014), (0.17, 0.25, 0.30), (0.05, 0.13, 0.27), (0.38, 0.56, 0.70)

def key(obj, path, frames, interp='BEZIER'):
    for f, v in frames:
        setattr(obj, path, v) if not isinstance(v, tuple) else setattr(obj, path, v)
        obj.keyframe_insert(path, frame=f)
    if obj.animation_data and obj.animation_data.action:
        for fc in obj.animation_data.action.fcurves:
            for k in fc.keyframe_points: k.interpolation = interp

def mat(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    for k, v in kw.items(): b.inputs[k].default_value = v
    return m

def insignia():
    bpy.ops.import_curve.svg(filepath=A.svg)
    cs = [o for o in bpy.context.scene.objects if o.type == 'CURVE']
    for o in cs: o.select_set(True)
    bpy.context.view_layer.objects.active = cs[0]
    if len(cs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.data.extrude = 0.0006; o.data.bevel_depth = 0.00018; o.data.bevel_resolution = 2; o.data.resolution_u = 24
    bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
    bpy.ops.object.convert(target='MESH')
    s = 1.6 / max(o.dimensions.x, o.dimensions.y); o.scale = (s, s, s); o.location = (0, 0, 0)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=True)
    o.name = 'Insignia'
    return o

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene; sc.frame_start, sc.frame_end = 1, END; sc.render.fps = FPS
    # ---- the pool: a black liquid, 0.5 m deep, in a domain tall enough for the insignia to stand in
    bpy.ops.mesh.primitive_cube_add(location=(0, 0, 0.75)); dom = bpy.context.object; dom.name = 'Domain'
    dom.scale = (1.8, 1.5, 1.25)
    bpy.ops.object.transform_apply(scale=True)
    m = dom.modifiers.new('Fluid', 'FLUID'); m.fluid_type = 'DOMAIN'; d = m.domain_settings
    d.domain_type = 'LIQUID'; d.resolution_max = A.res; d.use_mesh = True; d.mesh_scale = 2; d.mesh_particle_radius = 1.2
    d.mesh_smoothen_pos = 2; d.mesh_smoothen_neg = 2; d.particle_radius = 1.2; d.use_adaptive_timesteps = True
    d.cfl_condition = 3.0; d.timesteps_max = 6; d.cache_type = 'ALL'; d.cache_directory = os.path.join(A.out, 'cache')
    d.cache_frame_start = 1; d.cache_frame_end = END; d.use_collision_border_bottom = True
    d.surface_tension = 0.05
    bpy.ops.mesh.primitive_cube_add(location=(0, 0, -0.25)); pool = bpy.context.object; pool.name = 'Pool'
    pool.scale = (1.78, 1.48, 0.24); bpy.ops.object.transform_apply(scale=True)
    f = pool.modifiers.new('Fluid', 'FLUID'); f.fluid_type = 'FLOW'; f.flow_settings.flow_type = 'LIQUID'; f.flow_settings.flow_behavior = 'GEOMETRY'
    pool.hide_render = True; pool.display_type = 'WIRE'
    # ---- eight drops in a row, one per character, a beat apart
    for i in range(8):
        x = -0.62 + i * 0.177; f0 = 1 + i * 4
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, location=(x, 0.55, 1.25)); dr = bpy.context.object; dr.name = f'Drop{i}'
        fm = dr.modifiers.new('Fluid', 'FLUID'); fm.fluid_type = 'FLOW'; fs = fm.flow_settings
        fs.flow_type = 'LIQUID'; fs.flow_behavior = 'INFLOW'; fs.use_initial_velocity = True; fs.velocity_coord = (0, 0, -3.2)
        fs.use_inflow = False; fs.keyframe_insert('use_inflow', frame=f0 - 1); fs.use_inflow = True; fs.keyframe_insert('use_inflow', frame=f0)
        fs.keyframe_insert('use_inflow', frame=f0 + 1); fs.use_inflow = False; fs.keyframe_insert('use_inflow', frame=f0 + 2)
        dr.hide_render = True; dr.display_type = 'WIRE'
    # ---- the insignia: flat under the surface, rises shedding liquid, stands, turns, slams back down
    ins = insignia(); ins.data.materials.clear(); ins.data.materials.append(mat('Metal', **{'Base Color': (0.55, 0.6, 0.63, 1), 'Metallic': 1.0, 'Roughness': 0.24}))
    ins.rotation_mode = 'XYZ'
    key(ins, 'location', [(1, (0, 0, -0.32)), (36, (0, 0, -0.32)), (70, (0, 0, 0.32)), (108, (0, 0, 0.98)), (150, (0, 0, 1.0)), (161, (0, 0, -0.02)), (END, (0, 0, -0.02))])
    key(ins, 'rotation_euler', [(1, (0, 0, 0)), (70, (0, 0, 0)), (108, (math.radians(90), 0, 0)), (150, (math.radians(90), 0, math.radians(28))), (161, (0, 0, math.radians(28))), (END, (0, 0, math.radians(28)))])
    # the slam is fast: ease in hard, no overshoot
    for fc in ins.animation_data.action.fcurves:
        for k in fc.keyframe_points:
            if int(k.co[0]) == 161: k.interpolation = 'LINEAR'
            if int(k.co[0]) == 150: k.interpolation = 'QUAD'; k.easing = 'EASE_IN'
    em = ins.modifiers.new('Fluid', 'FLUID'); em.fluid_type = 'EFFECTOR'; em.effector_settings.effector_type = 'COLLISION'; em.effector_settings.subframes = 3
    # ---- liquid look: black ink, a mirror on top; the same ink runs on past the tank's walls to the horizon
    liq = mat('Ink', **{'Base Color': (*INK, 1), 'Roughness': 0.025, 'IOR': 1.45, 'Specular IOR Level': 0.6})
    dom.data.materials.append(liq)
    # the solver's mesh comes out flat-shaded: smooth it after the fluid modifier
    ng = bpy.data.node_groups.new('Smooth', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry'); ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    gi = ng.nodes.new('NodeGroupInput'); go = ng.nodes.new('NodeGroupOutput'); ss = ng.nodes.new('GeometryNodeSetShadeSmooth')
    ng.links.new(gi.outputs[0], ss.inputs['Geometry']); ng.links.new(ss.outputs[0], go.inputs[0])
    gm = dom.modifiers.new('Smooth', 'NODES'); gm.node_group = ng
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, -0.012)); sea = bpy.context.object; sea.name = 'Surround'; sea.data.materials.append(liq)
    # ---- light: real softboxes as glowing panels, so the metal and the ink have something to reflect
    def panel(name, loc, rot, sx, sy, strength, color=(1, 1, 1)):
        bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot); o = bpy.context.object; o.name = name; o.scale = (sx, sy, 1)
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
        for n in list(nt.nodes):
            if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
        e = nt.nodes.new('ShaderNodeEmission'); e.inputs['Color'].default_value = (*color, 1); e.inputs['Strength'].default_value = strength
        nt.links.new(e.outputs[0], nt.nodes['Material Output'].inputs['Surface']); o.data.materials.append(m)
        return o, e
    strip, se = panel('Strip', (0, 0.6, 3.4), (0, 0, 0), 7.0, 0.32, 20, (0.92, 0.96, 1.0))
    key(strip, 'location', [(1, (0, 0.8, 3.4)), (100, (0, 0.6, 3.4)), (150, (0, -1.4, 3.4)), (161, (0, -0.6, 3.4)), (END, (0, 0, 3.4))])
    box, be = panel('Box', (0, -6.5, 1.3), (math.radians(-80), 0, 0), 10.0, 3.2, 1.7, (0.86, 0.92, 1.0))
    sideL, _ = panel('SideL', (-3.8, -0.6, 1.2), (0, math.radians(90), 0), 2.6, 0.22, 14, SKY)
    sideR, _ = panel('SideR', (3.8, 0.2, 1.4), (0, math.radians(-90), 0), 2.6, 0.18, 12, (0.9, 0.95, 1.0))
    # at the end the overhead light swells until the ring's mirror is all light
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 4.0)); top = bpy.context.object; top.name = 'Top'; top.scale = (9, 9, 1)
    tm = bpy.data.materials.new('Top'); tm.use_nodes = True; tn = tm.node_tree
    for n in list(tn.nodes):
        if n.type != 'OUTPUT_MATERIAL': tn.nodes.remove(n)
    te = tn.nodes.new('ShaderNodeEmission'); te.inputs['Color'].default_value = (0.9, 0.95, 1.0, 1)
    tn.links.new(te.outputs[0], tn.nodes['Material Output'].inputs['Surface']); top.data.materials.append(tm)
    for f, v in [(1, 0.0), (162, 0.0), (178, 3.0), (END, 40.0)]:
        te.inputs['Strength'].default_value = v; te.inputs['Strength'].keyframe_insert('default_value', frame=f)
    top.visible_camera = False
    # the world: dark below, a steel-blue haze high up, so metal and ink always have something to reflect
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True; wn = w.node_tree
    tc = wn.nodes.new('ShaderNodeTexCoord'); sep = wn.nodes.new('ShaderNodeSeparateXYZ'); ramp = wn.nodes.new('ShaderNodeValToRGB')
    wn.links.new(tc.outputs['Generated'], sep.inputs[0]); wn.links.new(sep.outputs['Z'], ramp.inputs[0])
    ramp.color_ramp.elements[0].position = 0.45; ramp.color_ramp.elements[0].color = (0.003, 0.004, 0.005, 1)
    ramp.color_ramp.elements[1].position = 0.85; ramp.color_ramp.elements[1].color = (0.09, 0.12, 0.15, 1)
    wn.links.new(ramp.outputs[0], wn.nodes['Background'].inputs['Color'])
    # ---- camera: down at the surface for the drops, eye level as it rises, overhead for the slam, then into the ring
    bpy.ops.object.camera_add(); cam = bpy.context.object; sc.camera = cam; cam.data.lens = 40; cam.data.clip_start = 0.02
    bpy.ops.object.empty_add(location=(0, 0, 0)); tgt = bpy.context.object; tgt.name = 'Aim'
    tc = cam.constraints.new('TRACK_TO'); tc.target = tgt; tc.track_axis = 'TRACK_NEGATIVE_Z'; tc.up_axis = 'UP_Y'
    key(cam, 'location', [(1, (0.2, -2.0, 2.6)), (36, (0.3, -2.5, 1.6)), (100, (0.6, -3.4, 1.15)), (150, (-0.9, -3.3, 1.3)), (160, (-0.4, -1.6, 3.0)), (172, (0, -0.25, 2.4)), (END, (0, -0.05, 0.45))])
    key(tgt, 'location', [(1, (0, 0.5, 0)), (36, (0, 0.2, 0.05)), (100, (0, 0, 0.8)), (150, (0, 0, 0.95)), (160, (0, 0, 0.1)), (172, (0, 0, 0)), (END, (0, 0, -0.1))])
    cam.data.dof.use_dof = True; cam.data.dof.focus_object = tgt; cam.data.dof.aperture_fstop = 4.0
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(A.out, 'pour.blend'))
    # ---- bake
    bpy.context.view_layer.objects.active = dom
    with bpy.context.temp_override(object=dom, active_object=dom, scene=sc):
        print('bake', bpy.ops.fluid.bake_all())
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(A.out, 'pour.blend'))

def render(f0, f1):
    sc = bpy.context.scene; r = sc.render
    r.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = A.samples; sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.03; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 8; sc.cycles.glossy_bounces = 4; sc.cycles.transmission_bounces = 8; sc.cycles.volume_bounces = 0
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    r.resolution_x, r.resolution_y = A.size; r.resolution_percentage = 100
    r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 90
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = 0.6
    for f in range(f0, f1 + 1):
        p = os.path.join(A.out, 'frames', f'f{f:03d}.jpg')
        if os.path.exists(p): continue
        sc.frame_set(f); r.filepath = p; bpy.ops.render.render(write_still=True)

if A.build: build()
if A.render: render(*A.render)
