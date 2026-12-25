# 달빛이 창을 지나 벽에 드는 방. blender -b --factory-startup -P 달빛.py -- <출력.png> <샘플> [커튼 흔들림]
import bpy, math, sys
from mathutils import Vector
out, samples, sway = sys.argv[sys.argv.index('--') + 1], int(sys.argv[sys.argv.index('--') + 2]), float((sys.argv[sys.argv.index('--') + 3:] or ['0'])[0])
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'
pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for d in pr.devices: d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'; sc.cycles.transparent_max_bounces = 24
sc.render.resolution_x, sc.render.resolution_y = 1000, 1700
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = 0.0
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.22, 0.38, 0.8, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.006

def mat(name, col, rough=.9, bump=0.0, scale=60.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    if bump:
        t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = scale; t.inputs['Detail'].default_value = 8; u = n.new('ShaderNodeBump'); u.inputs['Strength'].default_value = bump; u.inputs['Distance'].default_value = .004; l.new(t.outputs[0], u.inputs['Height']); l.new(u.outputs[0], b.inputs['Normal'])
    return m
def box(name, loc, size, m, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.name = name; o.scale = size; bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = 4
    return o
wall, dark, wood = mat('wall', (.62, .60, .57), .92, .5, 45), mat('dark', (.02, .02, .02)), mat('wood', (.22, .15, .10), .5, .15, 12)
box('wall', (0, -.05, 1.6), (9, .1, 5), wall); box('floor', (0, 2.5, -.05), (9, 6, .1), wood); box('skirting', (0, .012, .05), (9, .024, .1), mat('skirt', (.55, .53, .5), .6), .004)
# 창틀: 빛이 지나는 구멍. 카메라 뒤에 있어 화면에는 그림자로만 보인다
Y, W, H, Z = 4.4, 1.36, 2.0, 2.15; T = .05
box('left', (-W/2 - 3, Y, Z), (6, .06, 9), dark); box('right', (W/2 + 3, Y, Z), (6, .06, 9), dark); box('top', (0, Y, Z + H/2 + 3), (W, .06, 6), dark); box('bottom', (0, Y, Z - H/2 - 3), (W, .06, 6), dark)
box('mull', (0, Y, Z), (T, .05, H), dark); box('bar1', (0, Y, Z + .22), (W, .05, T * .8), dark)
# 얇은 커튼 한 폭. 주름이 빛을 결로 나눈다
n, m, vs, fs = 260, 60, [], []
for j in range(m + 1):
    for i in range(n + 1):
        u, v = i / n, j / m; x = -W/2 - .12 + u * W * .66 + sway * .16 * (1 - v) ** 1.5; d = .085 * math.sin(u * math.pi * 2 * 6 + 1.1 * math.sin(v * 2.4 + u * 5)) * (.6 + .6 * (1 - v)) + .03 * math.sin(u * 41 + v * 2) + sway * .10 * (1 - v)
        vs.append((x, Y - .22 + d, Z - H/2 - .15 + v * (H + .3)))
for j in range(m):
    for i in range(n): a = j * (n + 1) + i; fs.append((a, a + 1, a + n + 2, a + n + 1))
me = bpy.data.meshes.new('curtain'); me.from_pydata(vs, [], fs); me.update(); c = bpy.data.objects.new('curtain', me); sc.collection.objects.link(c)
for p in me.polygons: p.use_smooth = True
cm = bpy.data.materials.new('sheer'); cm.use_nodes = True; N, L = cm.node_tree.nodes, cm.node_tree.links; N.clear(); o = N.new('ShaderNodeOutputMaterial'); mix = N.new('ShaderNodeMixShader'); tr = N.new('ShaderNodeBsdfTransparent'); tl = N.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (.8, .8, .8, 1); lw = N.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .42; mp = N.new('ShaderNodeMapRange'); mp.inputs['To Min'].default_value = .28; mp.inputs['To Max'].default_value = .99
L.new(lw.outputs['Facing'], mp.inputs['Value']); L.new(mp.outputs[0], mix.inputs[0]); L.new(tr.outputs[0], mix.inputs[1]); L.new(tl.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], o.inputs[0]); me.materials.append(cm)
# 달빛
s = bpy.data.lights.new('moon', 'SUN'); s.energy = 4.2; s.angle = math.radians(.85); s.color = (.50, .69, 1.0); so = bpy.data.objects.new('moon', s); sc.collection.objects.link(so)
so.rotation_euler = (Vector((-.02, 0, 1.30)) - Vector((.30, Y, Z + .62))).to_track_quat('-Z', 'Y').to_euler()
# 침대 머리맡: 베개와 이불 한 자락만
bed = mat('linen', (.74, .73, .71), .95, .6, 22)
def soft(name, loc, size, seed, amp):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); b = bpy.context.object; b.name = name; b.scale = size; bpy.ops.object.transform_apply(scale=True); b.modifiers.new('s', 'SUBSURF').levels = 5; b.modifiers['s'].render_levels = 6
    t = bpy.data.textures.new(name, 'CLOUDS'); t.noise_scale = .32; t.noise_depth = 3; d = b.modifiers.new('d', 'DISPLACE'); d.texture = t; d.strength = amp; d.texture_coords = 'GLOBAL'; b.data.materials.append(bed)
    for p in b.data.polygons: p.use_smooth = True
    return b
q = soft('quilt', (-.1, 1.00, .22), (3.4, 1.9, .60), 1, .20)
cam = bpy.data.cameras.new('c'); cam.lens = 40; cam.dof.use_dof = True; cam.dof.focus_distance = 3.7; cam.dof.aperture_fstop = 2.8; co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); co.location = (.10, 3.95, 1.42); co.rotation_euler = (Vector((-.22, 0, 1.28)) - co.location).to_track_quat('-Z', 'Y').to_euler(); sc.camera = co
sc.render.image_settings.file_format = 'PNG'; sc.render.filepath = out; bpy.ops.render.render(write_still=True)
