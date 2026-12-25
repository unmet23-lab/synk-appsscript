# 자동차 경주 장면을 굽는다: 동네 사진이 젖은 길에 비치는 넓은 판, 젤리 차 두 벌(흰 것, 꿀이 찬 것), 신호등.
#   blender -b --factory-startup -P 굽기/경주.py -- <차.npz> <띠 폴더> <나갈 폴더> <무엇,…> [표본]
# 차의 모양은 짓고 있는 자동차 경주(experiences/synk-rally/level/build/car.py)와 같은 식으로 빚은 것이다.
# 카메라는 먼 데서 열두 도 내려다보는 나란한 눈이다. 그래서 판과 차와 신호등을 따로 구워도 화면에서 자리가 맞는다.
import math, os, sys
import bpy, numpy as np
from mathutils import Euler

npz, strips, out, what, *rest = sys.argv[sys.argv.index('--') + 1:]
SAMPLES = int(rest[0]) if rest else 256
TILT = math.radians(12); S, C = math.sin(TILT), math.cos(TILT)
PX = 124.4  # 1미터가 그림에서 차지하는 점

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cy = sc.cycles
prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'OPTIX'; prefs.get_devices()
for d in prefs.devices: d.use = d.type == 'OPTIX'
cy.device = 'GPU'; cy.samples = SAMPLES; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 10; cy.transparent_max_bounces = 12; cy.sample_clamp_indirect = 6
sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'; sc.render.image_settings.file_format = 'PNG'


def mat(name, base=(.8, .8, .8), rough=.5, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*base, 1); b.inputs['Roughness'].default_value = rough
    for key, v in k.items(): b.inputs[key.replace('_', ' ')].default_value = v
    return m


def glow(name, color, power):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*color, 1); e.inputs[1].default_value = power; t.links.new(e.outputs[0], t.nodes.new('ShaderNodeOutputMaterial').inputs[0]); return m


def lit(name, core, edge):
    """켜진 등. 가운데가 밝고 가장자리로 갈수록 짙다"""
    m = glow(name, edge, 1.); t = m.node_tree; e = next(n for n in t.nodes if n.type == 'EMISSION'); w = t.nodes.new('ShaderNodeLayerWeight'); w.inputs[0].default_value = .36; r = t.nodes.new('ShaderNodeMix'); r.data_type = 'RGBA'; r.inputs[6].default_value, r.inputs[7].default_value = (*core, 1), (*edge, 1); t.links.new(w.outputs['Facing'], r.inputs[0]); t.links.new(r.outputs[2], e.inputs[0]); return m


def mesh(name, P, T, m, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata(np.asarray(P).tolist(), [], np.asarray(T).tolist()); me.update(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); me.materials.append(m)
    if smooth: me.shade_smooth()
    return o


def box(name, x0, x1, y0, y1, z0, z1, m, bevel=0., seg=6):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); o = bpy.context.object; o.name = name; o.scale = (x1 - x0, y1 - y0, z1 - z0); bpy.ops.object.transform_apply(scale=True); o.data.materials.append(m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'NONE'; o.data.shade_smooth()
    return o


def lamp(name, at, look, size, power, color=(1, 1, 1), spec=1.):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = power; l.color = color; l.specular_factor = spec; o = bpy.data.objects.new(name, l); sc.collection.objects.link(o); o.location = at
    d = np.array(look, float) - np.array(at, float); from mathutils import Vector; o.rotation_euler = Vector(d).to_track_quat('-Z', 'Y').to_euler(); return o


def eye(cx, cv, w, h, under=False):
    """가운데가 (cx, cv)이고 폭 w, 높이 h미터를 담는 눈. under면 길에 비친 모습을 보려고 거울 자리에서 올려다본다"""
    t = -TILT if under else TILT; s, c = math.sin(t), math.cos(t); v = -cv if under else cv
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = w; cam.clip_end = 400; o = bpy.data.objects.new('c', cam); sc.collection.objects.link(o)
    o.location = (cx, s * v - c * 90, c * v + s * 90); o.rotation_euler = Euler((math.pi / 2 - t, 0, 0)); sc.camera = o
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = round(w * PX * K), round(h * PX * K), 100


def shoot(name, clear=True):
    sc.render.film_transparent = clear; sc.render.image_settings.color_mode = 'RGBA' if clear else 'RGB'; sc.render.filepath = os.path.join(out, name + '.png'); bpy.ops.render.render(write_still=True); print('구움', name, sc.render.resolution_x, sc.render.resolution_y, flush=True)


def world(color, power):
    w = bpy.data.worlds.new('w'); w.use_nodes = True; sc.world = w; b = w.node_tree.nodes['Background']; b.inputs[0].default_value = (*color, 1); b.inputs[1].default_value = power


def board(name, power):
    """길 건너에 선 사진 판. 제 빛으로 보이고 길에 비친다"""
    m = bpy.data.materials.new('사진'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); i = t.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(os.path.join(strips, name + '.png')); i.extension = 'EXTEND'
    g = t.nodes.new('ShaderNodeGamma'); g.inputs[1].default_value = 1.22; e = t.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value = power; t.links.new(i.outputs[0], g.inputs[0]); t.links.new(g.outputs[0], e.inputs[0]); t.links.new(e.outputs[0], t.nodes.new('ShaderNodeOutputMaterial').inputs[0])
    y, z0, z1 = 4.5, .12, 6.12; me = bpy.data.meshes.new('판'); me.from_pydata([(-5.85, y, z0), (5.85, y, z0), (5.85, y, z1), (-5.85, y, z1)], [], [(0, 1, 2, 3)]); uv = me.uv_layers.new(); [uv.data[k].__setattr__('uv', q) for k, q in enumerate(((0, 0), (1, 0), (1, 1), (0, 1)))]; o = bpy.data.objects.new('판', me); sc.collection.objects.link(o); me.materials.append(m); return o


def road():
    m = mat('젖은 길', (.012, .012, .013), .2); m.node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.38; t = m.node_tree; n, l = t.nodes, t.links; b = n['Principled BSDF']; co = n.new('ShaderNodeTexCoord')
    def noise(scale, detail=6, stretch=(1, 1, 1)): p = n.new('ShaderNodeMapping'); p.inputs[3].default_value = stretch; q = n.new('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; l.new(co.outputs['Object'], p.inputs[0]); l.new(p.outputs[0], q.inputs['Vector']); return q.outputs[0]
    def ramp(src, a, z, lo, hi): r = n.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs[1].default_value, r.inputs[2].default_value, r.inputs[3].default_value, r.inputs[4].default_value = a, z, lo, hi; l.new(src, r.inputs[0]); return r.outputs[0]
    wet = noise(.55, 4, (1, .42, 1)); l.new(ramp(wet, .40, .62, .30, .07), b.inputs['Roughness'])   # 고인 데는 매끈하고 마른 데는 거칠다
    k = n.new('ShaderNodeBump'); k.inputs['Distance'].default_value = .012; l.new(noise(30, 5, (1, .5, 1)), k.inputs['Height']); l.new(ramp(wet, .42, .64, .55, .16), k.inputs['Strength']); l.new(k.outputs[0], b.inputs['Normal'])
    return mesh('길', [(-9, -30, 0), (9, -30, 0), (9, 3.2, 0), (-9, 3.2, 0)], [(0, 1, 2, 3)], m, False)


def car(honey):
    d = np.load(npz); turn = lambda P: np.stack([-P[:, 2], -P[:, 0], P[:, 1]], -1)  # 게임의 앞(-z)이 화면의 오른쪽으로
    body = mat('젤리', (1., .46, .015) if honey else (.94, .94, .945), .14, Subsurface_Weight=.82, Subsurface_Scale=.30, Coat_Weight=1., Coat_Roughness=.03, IOR=1.42)
    body.node_tree.nodes['Principled BSDF'].inputs['Subsurface Radius'].default_value = (1., .42, .06) if honey else (1., .96, .94)
    t = body.node_tree; n, l = t.nodes, t.links; g = mat('창', (.006, .006, .007), .05, Coat_Weight=1., Coat_Roughness=.02); co = n.new('ShaderNodeTexCoord'); sp = n.new('ShaderNodeSeparateXYZ'); l.new(co.outputs['Object'], sp.inputs[0]); X, Y, Z = sp.outputs
    def f(op, a, b=0.):
        q = n.new('ShaderNodeMath'); q.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: l.new(v, q.inputs[i])
        return q.outputs[0]
    def step(v, a, z): r = n.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs[1].default_value, r.inputs[2].default_value = a, z; l.new(v, r.inputs[0]); return r.outputs[0]
    lo = f('ADD', f('MULTIPLY', f('MULTIPLY', X, X), .016), .925); q = f('ADD', X, .12); hi = f('SUBTRACT', 1.118, f('MULTIPLY', f('MULTIPLY', q, q), .034)); far = f('SQRT', f('ADD', f('MULTIPLY', f('MULTIPLY', Y, Y), 2.25), f('MULTIPLY', X, X)))
    band = f('MULTIPLY', f('MULTIPLY', step(f('SUBTRACT', Z, lo), -.004, .004), step(f('SUBTRACT', hi, Z), -.004, .004)), step(far, .55, .62))
    b2 = n.new('ShaderNodeBsdfPrincipled'); b2.inputs['Base Color'].default_value = (.006, .006, .007, 1); b2.inputs['Roughness'].default_value = .06; b2.inputs['Coat Weight'].default_value = 1.; mix = n.new('ShaderNodeMixShader'); l.new(band, mix.inputs[0]); l.new(n['Principled BSDF'].outputs[0], mix.inputs[1]); l.new(b2.outputs[0], mix.inputs[2]); l.new(mix.outputs[0], n['Material Output'].inputs[0])
    black, white = mat('고무', (.010, .010, .011), .42), mat('뚜껑', (.86, .87, .89), .2, Coat_Weight=1.); parts = [mesh('몸', turn(d['bP']), d['bT'], body)]
    for i in range(8): k = 'rubber' if i % 2 == 0 else 'hub'; parts.append(mesh(k, turn(d[f'w{i}_{k}_P']), d[f'w{i}_{k}_T'], black if k == 'rubber' else white))
    for y in (-.50, .50): bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=.105, location=(1.655, y, .52)); o = bpy.context.object; o.scale = (.42, 1, .86); o.data.shade_smooth(); o.data.materials.append(glow('등', (1., .93, .80), 5.)); parts.append(o)
    return parts


def signal(on):
    dark, post = mat('머리', (.018, .018, .019), .38, Coat_Weight=.4), mat('기둥', (.05, .05, .052), .3, Metallic=1.); x, y = 0, 3.0; box('기둥', x - .065, x + .065, y - .03, y + .10, 0, 2.2, post, .05); box('머리', x - .47, x + .47, y - .20, y + .20, 2.06, 4.62, dark, .17, 10)
    for z, c, core, k in ((4.18, (.80, .012, .006), (1., .16, .07), 'red'), (3.34, (.9, .4, .03), (1., .7, .3), 'amber'), (2.50, (.004, .42, .10), (.10, .95, .36), 'green')):
        lens = lit(k, core, c) if on == k else mat(k + '0', tuple(v * .03 + .012 for v in c), .16, Coat_Weight=1.); bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=.315, location=(x, y - .17, z)); o = bpy.context.object; o.scale = (1, .36, 1); o.data.shade_smooth(); o.data.materials.append(lens)
        a = np.linspace(math.radians(8), math.radians(172), 40); R = .365; ring = [(x + R * math.cos(t), yy, z + R * math.sin(t)) for yy in (y - .18, y - .50) for t in a]; F = [(j, j + 1, 41 + j, 40 + j) for j in range(39)]; v = mesh('챙', ring, F, dark); s = v.modifiers.new('s', 'SOLIDIFY'); s.thickness = .028


def soft():  # 차 위에 뜬 넓은 등 하나와 뒤에서 넘어오는 하늘빛
    lamp('위', (.4, -2.2, 6.2), (0, 0, .7), (7.5, 2.4), 430); lamp('앞', (-3.6, -9, 2.6), (0, 0, .6), (4, 2.2), 330, (1., .985, .96)); lamp('뒤', (1.5, 5.6, 3.0), (0, 0, .8), (8, 2.6), 210, (.78, .87, 1.))


def clean():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)


K = 1.0
for w in what.split(','):
    clean()
    if w.startswith('길:'):
        world((.55, .66, .9), .05); board(w[2:], .52); road(); box('연석', -9, 9, 3.2, 3.42, -.2, .13, mat('돌', (.62, .62, .63), .45), .02); box('인도', -9, 9, 3.42, 4.6, -.2, .12, mat('인도', (.16, .16, .165), .4))
        lamp('위', (0, -2, 9), (0, 2, 0), (16, 3), 190, (.86, .92, 1.)); eye(0, .95, 11.5, 11.9); shoot(w[2:], False)
    elif w.startswith('차:'):
        K = 1.6; world((.92, .95, 1.), .30); board('bukchon', .5).visible_camera = False; soft(); car(w[2:] == '꿀'); n = '꿀' if w[2:] == '꿀' else '흰'
        eye(0, .52, 4.3, 1.75); shoot(f'차-{n}'); eye(0, -.40, 4.3, 1.75, True); shoot(f'차-{n}-비침'); K = 1.0
    elif w.startswith('등:'):
        K = 1.6; world((.6, .7, .9), .16); lamp('위', (0, -3, 8), (0, 3, 3), (4, 2), 160); lamp('옆', (-5, -3, 3.4), (0, 3, 3.2), (2, 4), 90, (.8, .9, 1.)); signal(w[2:])
        eye(0, 2.75, 1.6, 4.9); shoot(f'등-{w[2:]}'); eye(0, -1.55, 1.6, 4.9, True); shoot(f'등-{w[2:]}-비침'); K = 1.0
