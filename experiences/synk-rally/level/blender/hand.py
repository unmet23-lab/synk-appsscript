# 손놀림을 보여 주는 젤리 한 알. SYNK LEVEL의 젤리(experiences/synk-level/press/blender/bake_press.py)와 같은 재질이고,
# 엄지에 꾹 눌려 가운데가 움푹 들어갔다. 손에 쥔 젤리라 속에서 노랑이 켜져 있다. 처음 온 사람의 첫 판에만 나온다.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/level/blender/hand.py -- [나갈 그림(.webp)] [샘플]
import bpy, bmesh, sys, math, os
from mathutils import Vector

ARG = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARG[0]) if ARG else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'hand.webp'); SPP = int(ARG[1]) if len(ARG) > 1 else 768
EL = math.radians(52); CE, SE = math.cos(EL), math.sin(EL); A, B, H, C, R, PW = .98, .98, .78, .98, .46, 2.25; DENT, WIDE = .24, .62          # 반 너비, 반 깊이, 높이, 모서리, 어깨, 각진 정도, 엄지에 파인 깊이와 넓이


def lin(h): v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]; return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v) + (1.0,)
def put(n, k, v):
    if k in n.inputs: n.inputs[k].default_value = v


def outline(d, n=34):
    a, b, c = A - d, B - d, max(C - d, .02); pts = []
    for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(n + 1):
            t = math.pi / 2 * i / n; t = t if q % 2 == 0 else math.pi / 2 - t; pts.append((sx * (a - c + c * math.cos(t) ** (2 / PW)), sy * (b - c + c * math.sin(t) ** (2 / PW))))
    return pts


def pad():
    rings = [(.14, 0.0), (.05, .02), (0.0, .08)] + [(-.02 * math.sin(math.pi * i / 6), .08 + (H - R - .08) * i / 6) for i in range(1, 7)] + [(R * (1 - math.cos(math.pi / 2 * i / 14)), H - R + R * math.sin(math.pi / 2 * i / 14)) for i in range(1, 15)]
    bm = bmesh.new(); loops = [[bm.verts.new((x, y, z)) for x, y in outline(d)] for d, z in rings]; m = len(loops[0])
    for lo, hi in zip(loops, loops[1:]):
        for i in range(m): bm.faces.new((lo[i], lo[(i + 1) % m], hi[(i + 1) % m], hi[i]))
    bm.faces.new(tuple(reversed(loops[0]))); bm.faces.new(tuple(loops[-1])); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('pad'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('pad', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .014; s = o.modifiers.new('s', 'SMOOTH'); s.factor = .5; s.iterations = 18
    fine = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = fine
    for v in fine.vertices:          # 엄지가 누른 만큼 가운데가 꺼지고, 그만큼 옆구리와 테두리가 부푼다
        x, y, z = v.co; k = max(0.0, min(1.0, z / H)); d = math.hypot(x, y); z += k * k * (.07 * math.exp(-((d - WIDE * 1.12) / .24) ** 2) - DENT * math.exp(-(d / WIDE) ** 2 * 1.9)); w = min(1.0, d / A) ** 2; swell = (.05 + DENT * .28) * math.sin(math.pi * min(1, k * 1.06)) ** 1.2 * w / (d or 1)
        v.co = (x * (1 + swell), y * (1 + swell), max(z, 0) + .003)
    for f in fine.polygons: f.use_smooth = True
    return o


bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
o = pad(); m = bpy.data.materials.new('jelly'); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); o.data.materials.append(m)
for k, v in {'Base Color': lin('#FFCB1C'), 'Roughness': .32, 'Subsurface Weight': 1.0, 'Subsurface Radius': (1.0, .62, .10), 'Subsurface Scale': .30, 'Subsurface Anisotropy': .25, 'IOR': 1.40, 'Coat Weight': 1.0, 'Coat Roughness': .05, 'Specular IOR Level': 0.0}.items(): put(b, k, v)
b.subsurface_method = 'RANDOM_WALK'
g = nt.nodes.new('ShaderNodeBsdfRefraction'); g.inputs['Color'].default_value = lin('#FFD544'); g.inputs['Roughness'].default_value = .30; g.inputs['IOR'].default_value = 1.33
x = nt.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value = .20; nt.links.new(b.outputs[0], x.inputs[1]); nt.links.new(g.outputs[0], x.inputs[2]); nt.links.new(x.outputs[0], out.inputs['Surface'])
# 바닥은 화면에 안 보이고, 밑동에서 노란빛만 올려 준다
W = 60; fl = bpy.data.meshes.new('floor'); fl.from_pydata([(-W, -W, 0), (W, -W, 0), (W, W, 0), (-W, W, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('floor', fl); col.objects.link(fo); fo.visible_camera = False
fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fb = next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); fl.materials.append(fm); put(fb, 'Base Color', lin('#3A2E08')); put(fb, 'Roughness', .8); put(fb, 'Specular IOR Level', .1); put(fb, 'Emission Color', lin('#FFC414')); put(fb, 'Emission Strength', 0.9)


def window(at, size, watt, shine=True):
    l = bpy.data.lights.new('w', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = watt; w = bpy.data.objects.new('w', l); col.objects.link(w); w.location = at; w.visible_camera = False; w.visible_glossy = shine; w.rotation_euler = (Vector((0, 0, .3)) - w.location).to_track_quat('-Z', 'Y').to_euler()


window((-3.4, 4.6, 6.4), (3.6, 2.2), 1500)          # 왼쪽 뒤 위의 창 하나. 어깨와 파인 자리 앞벽에 윤기가 맺힌다
window((4.5, -3.5, 5.0), (5, 5), 90, False)
wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 0.08

sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for q in pr.devices: q.use = q.type == 'OPTIX'
cy = sc.cycles; cy.device = 'GPU'; cy.samples = SPP; cy.use_adaptive_sampling = False; cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'; cy.max_bounces = 20; cy.transmission_bounces = 12; cy.sample_clamp_indirect = 8
sc.view_settings.view_transform = 'Khronos PBR Neutral'; sc.view_settings.look = 'None'; sc.view_settings.exposure = 0; sc.render.film_transparent = True
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 2.62; cam.clip_end = 200; c = bpy.data.objects.new('c', cam); col.objects.link(c); at = Vector((0, 0, H * .40)); c.location = at + Vector((0, -CE * 40, SE * 40)); c.rotation_euler = (math.radians(90) - EL, 0, 0); sc.camera = c
sc.render.resolution_x = sc.render.resolution_y = 192; sc.render.resolution_percentage = 100; f = sc.render.image_settings; f.file_format = 'WEBP'; f.color_mode = 'RGBA'; f.quality = 88; sc.render.filepath = OUT; bpy.ops.render.render(write_still=True); print('구움', OUT, os.path.getsize(OUT), '바이트', flush=True)
