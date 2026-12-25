import bpy, sys, math, random, os, time
import numpy as np

def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

def fresh(w, h, samples=128, exposure=0.0, look='AgX - Medium High Contrast', transparent=False):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'
    p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    s.cycles.device = 'GPU'
    s.cycles.samples = samples
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.012
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.denoising_use_gpu = True
    s.cycles.max_bounces = 12
    s.cycles.transparent_max_bounces = 48
    s.cycles.transmission_bounces = 8
    s.cycles.diffuse_bounces = 6
    s.cycles.sample_clamp_indirect = 6
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.resolution_percentage = 100
    s.render.film_transparent = transparent
    s.view_settings.view_transform = 'AgX'
    try: s.view_settings.look = look
    except Exception as e: print('look', e)
    s.view_settings.exposure = exposure
    s.render.image_settings.file_format = 'PNG'
    s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True
    return s

def world(color, strength):
    n = bpy.context.scene.world.node_tree.nodes
    bg = n.get('Background') or n.new('ShaderNodeBackground')
    out = n.get('World Output') or n.new('ShaderNodeOutputWorld')
    bpy.context.scene.world.node_tree.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = (*color, 1); bg.inputs[1].default_value = strength

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    m.node_tree.nodes.clear()
    return m, m.node_tree.nodes, m.node_tree.links

def grid(name, nu, nv, f):
    """f(u,v) -> (x,y,z) 배열. u는 가로, v는 위에서 아래"""
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    x, y, z = f(u, v)
    co = np.stack([x, y, z], -1).reshape(-1, 3).astype(np.float32)
    i = np.arange(nu * nv).reshape(nv, nu)
    q = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.from_pydata(co.tolist(), [], q.tolist())
    uv = me.uv_layers.new(name='UVMap')
    li = np.empty(len(me.loops), dtype=np.int32); me.loops.foreach_get('vertex_index', li)
    uvs = np.stack([u, 1 - v], -1).reshape(-1, 2)[li].astype(np.float32)
    uv.data.foreach_set('uv', uvs.ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    return o

def camera(loc, target, lens, fstop=None, focus=None, shift=(0, 0)):
    c = bpy.data.cameras.new('cam'); o = bpy.data.objects.new('cam', c)
    bpy.context.scene.collection.objects.link(o); bpy.context.scene.camera = o
    o.location = loc
    from mathutils import Vector
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    c.lens = lens; c.shift_x, c.shift_y = shift; c.clip_end = 200
    if fstop:
        c.dof.use_dof = True; c.dof.aperture_fstop = fstop
        c.dof.focus_distance = focus or (Vector(target) - Vector(loc)).length
    return o

def light(kind, loc, target, energy, size=1.0, color=(1, 1, 1), size_y=None, angle=None, name='l'):
    l = bpy.data.lights.new(name, kind); o = bpy.data.objects.new(name, l)
    bpy.context.scene.collection.objects.link(o); o.location = loc
    from mathutils import Vector
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    l.energy = energy; l.color = color
    if kind == 'AREA':
        l.size = size
        if size_y: l.shape = 'RECTANGLE'; l.size_y = size_y
    if kind == 'SUN' and angle is not None: l.angle = angle
    return o

def render(path):
    s = bpy.context.scene; s.render.filepath = path
    t = time.time(); bpy.ops.render.render(write_still=True); print('구움', os.path.basename(path), round(time.time() - t, 1), '초', flush=True)
