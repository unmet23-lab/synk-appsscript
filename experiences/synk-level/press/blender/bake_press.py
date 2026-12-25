# 우윳빛 말랑한 젤리 한 덩이를 위에서 조금 기울여 굽는다. 브라우저는 이 그림을 왼쪽 끝, 가운데, 오른쪽 끝으로 나눠 폭을 늘리고 모양만 휜다.
# 카메라에 원근이 없고 빛이 옆으로 달라지지 않아 가운데를 늘려도 이음새가 없다. 짧은 윤기는 왼쪽 어깨에만 맺힌다.
#   blender -b --factory-startup -P bake_press.py -- <나갈 폴더> <이름,이름|전부> [샘플] [배율]
# 이름: <바탕>-<눌림>  바탕 = ink(젖은 잉크판 위), paper(흰 종이 위), glow(밑에서 켜진 빛만), gloss(겉에 맺힌 윤기만), norm(겉의 기울기)
#                    눌림 = 0(쉼), 1(반쯤), 2(꾹)
import bpy, bmesh, sys, math, os, time
from mathutils import Vector

ARG = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(ARG[0]); SPP = int(ARG[2]) if len(ARG) > 2 else 96; SCALE = float(ARG[3]) if len(ARG) > 3 else 1.0
os.makedirs(OUT, exist_ok=True)
EL = math.radians(56); CE, SE = math.cos(EL), math.sin(EL)
A, B, H, C, R = 1.62, .76, .62, .52, .25          # 반 너비, 반 깊이, 높이, 모서리 둥글기, 어깨 둥글기
PW = 2.5                                           # 모서리의 각진 정도(2면 둥근 원)
FRAME = (-1.98, 1.98, -.96, 1.14)                 # 화면에 담는 자리(바닥 한가운데가 0,0)
PIX = 1280
PRESS = {'0': 0.0, '1': .5, '2': 1.0}


def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v) + (1.0,)


def put(n, k, v):
    if k in n.inputs: n.inputs[k].default_value = v


def outline(d, n=34, p=PW):
    """모서리를 둥근 네모로 깎은 바닥 윤곽을 안으로 d만큼 들인 줄"""
    a, b, c = A - d, B - d, max(C - d, .02); pts = []
    for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(n + 1):
            t = math.pi / 2 * i / n; t = t if q % 2 == 0 else math.pi / 2 - t
            u, v = math.cos(t) ** (2 / p), math.sin(t) ** (2 / p)
            pts.append((sx * (a - c + c * u), sy * (b - c + c * v)))
    return pts


def pad(press):
    rings = [(.10, 0.0), (.035, .012), (0.0, .05)]
    rings += [(-.012 * math.sin(math.pi * i / 6), .05 + (H - R - .05) * i / 6) for i in range(1, 7)]
    rings += [(R * (1 - math.cos(math.pi / 2 * i / 14)), H - R + R * math.sin(math.pi / 2 * i / 14)) for i in range(1, 15)]
    bm = bmesh.new(); loops = []
    for d, z in rings: loops.append([bm.verts.new((x, y, z)) for x, y in outline(d)])
    m = len(loops[0])
    for lo, hi in zip(loops, loops[1:]):
        for i in range(m): bm.faces.new((lo[i], lo[(i + 1) % m], hi[(i + 1) % m], hi[i]))
    bm.faces.new(tuple(reversed(loops[0]))); bm.faces.new(tuple(loops[-1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('pad'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('pad', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .016
    s = o.modifiers.new('s', 'SMOOTH'); s.factor = .5; s.iterations = 14
    dg = bpy.context.evaluated_depsgraph_get(); fine = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = fine
    for v in fine.vertices:
        x, y, z = v.co; k = max(0.0, min(1.0, z / H))
        ex = max(0.0, 1 - (max(abs(x) - (A - C), 0) / C) ** 2.6); ey = max(0.0, 1 - abs(y / B) ** 2.6)
        z += k * k * (.045 - .05 * press) * ex * ey                                                    # 쉬면 배가 조금 부르고, 눌리면 판판해진다
        z *= 1 - .47 * press
        belly = (.03 + .115 * press) * math.sin(math.pi * min(1, k * 1.04)) ** 1.2 + .055 * press       # 눌린 만큼 옆으로 밀려난다
        gx = max(abs(x) - (A - C), 0) / C; gy = max(abs(y) - (B - C), 0) / C; g = math.hypot(gx, gy) or 1; w = min(1.0, (gx ** PW + gy ** PW) ** (1 / PW)) ** 2
        x += math.copysign(belly * gx / g * w, x); y += math.copysign(belly * gy / g * w, y)
        v.co = (x, y, max(z, 0) + .003)
    for f in fine.polygons: f.use_smooth = True
    return o


def pane(world, at, half, power, soft):
    """아주 먼 창 하나. 겉에 비칠 때만 보인다"""
    nt = world.node_tree; N = nt.nodes; L = nt.links

    def mth(op, *v):
        n = N.new('ShaderNodeMath'); n.operation = op
        for i, x in enumerate(v):
            if isinstance(x, (int, float)): n.inputs[i].default_value = x
            else: L.new(x, n.inputs[i])
        return n.outputs[0]
    d = Vector(at).normalized(); right = d.cross(Vector((0, 0, 1))).normalized(); up = right.cross(d); way = N.new('ShaderNodeTexCoord').outputs['Generated']

    def dot(v):
        n = N.new('ShaderNodeVectorMath'); n.operation = 'DOT_PRODUCT'; L.new(way, n.inputs[0]); n.inputs[1].default_value = v; return n.outputs['Value']
    f = dot(d); f = mth('MAXIMUM', f, .001); out = None
    for v, h in ((right, half[0]), (up, half[1])):
        t = mth('DIVIDE', mth('ABSOLUTE', mth('DIVIDE', dot(v), f)), h); r = N.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; L.new(t, r.inputs['Value'])
        for k, x in {'From Min': 1 + soft, 'From Max': 1 - soft, 'To Min': 0, 'To Max': 1}.items(): r.inputs[k].default_value = x
        out = r.outputs['Result'] if out is None else mth('MULTIPLY', out, r.outputs['Result'])
    path = N.new('ShaderNodeLightPath')
    return mth('MULTIPLY', mth('MULTIPLY', out, power), mth('MULTIPLY', path.outputs['Is Glossy Ray'], mth('LESS_THAN', path.outputs['Transmission Depth'], .5)))


def scene(kind, press):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
    o = pad(press); m = bpy.data.materials.new('jelly'); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); o.data.materials.append(m)
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    for k, v in {'Base Color': lin('#F7F7F6'), 'Roughness': .3, 'Subsurface Weight': 1.0, 'Subsurface Radius': (1.0, .97, .94), 'Subsurface Scale': .2 if kind == 'glow' else .5, 'Subsurface Anisotropy': .25, 'IOR': 1.38, 'Coat Weight': .9, 'Coat Roughness': .06, 'Specular IOR Level': 0.0}.items(): put(b, k, v)
    b.subsurface_method = 'RANDOM_WALK'
    g = nt.nodes.new('ShaderNodeBsdfRefraction'); g.inputs['Color'].default_value = lin('#F4F5F6'); g.inputs['Roughness'].default_value = .34; g.inputs['IOR'].default_value = 1.33
    x = nt.nodes.new('ShaderNodeMixShader'); x.inputs[0].default_value = .16 if kind == 'glow' else .36; nt.links.new(b.outputs[0], x.inputs[1]); nt.links.new(g.outputs[0], x.inputs[2]); nt.links.new(x.outputs[0], out.inputs['Surface'])
    fl = bpy.data.meshes.new('floor'); W = 120; fl.from_pydata([(-W, -W, 0), (W, -W, 0), (W, W, 0), (-W, W, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('floor', fl); col.objects.link(fo)
    fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fb = next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); fl.materials.append(fm)
    paper = kind == 'paper'
    put(fb, 'Base Color', lin('#EDEDEC' if paper else '#050505')); put(fb, 'Roughness', .9 if paper else .12); put(fb, 'Specular IOR Level', .1 if paper else .5)

    def window(name, y, z, size, watt, at=(0, 0, .2), color='#FFFFFF'):
        l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size = 150; l.size_y = size; l.energy = watt; l.color = lin(color)[:3]
        w = bpy.data.objects.new(name, l); col.objects.link(w); w.location = (0, y, z); w.visible_camera = False; w.visible_glossy = False
        w.rotation_euler = (Vector(at) - w.location).to_track_quat('-Z', 'Y').to_euler(); return w
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = lin('#FFFFFF'); bg.inputs[1].default_value = 0
    ev = 0.0
    if kind in ('ink', 'paper'):
        window('sky', 1.2, 10, 7, 13000); window('back', 10, 5.0, 2.4, 9000); window('front', -9, 4.0, 3, 9000)
        ev = -.62 if paper else -.55
    elif kind == 'glow':
        put(fb, 'Emission Color', (1, 1, 1, 1)); put(fb, 'Emission Strength', 5.2); ev = -2.0
    elif kind == 'gloss':
        for k, v in {'Subsurface Weight': 0.0, 'Base Color': (0, 0, 0, 1)}.items(): put(b, k, v)
        x.inputs[0].default_value = 0.0
        a = pane(wd, (-.50, .80, .34), (.26, .12), 20, .45); c = pane(wd, (0, -.331, .931), (60, .035), 1.5, .95)
        s = wd.node_tree.nodes.new('ShaderNodeMath'); s.operation = 'ADD'; wd.node_tree.links.new(a, s.inputs[0]); wd.node_tree.links.new(c, s.inputs[1]); wd.node_tree.links.new(s.outputs[0], bg.inputs[1])
    elif kind == 'norm':
        geo = nt.nodes.new('ShaderNodeNewGeometry'); e = nt.nodes.new('ShaderNodeEmission'); mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY_ADD'
        nt.links.new(geo.outputs['Normal'], mul.inputs[0]); mul.inputs[1].default_value = (.5, .5, .5); mul.inputs[2].default_value = (.5, .5, .5); nt.links.new(mul.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], out.inputs['Surface'])
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for q in pr.devices: q.use = q.type == 'OPTIX'
    cy = sc.cycles; cy.device = 'GPU'; cy.samples = 16 if kind == 'norm' else SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .008; cy.use_denoising = kind != 'norm'; cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 20; cy.transmission_bounces = 12; cy.diffuse_bounces = 5; cy.glossy_bounces = 4; cy.sample_clamp_indirect = 8
    sc.view_settings.view_transform = 'Raw' if kind == 'norm' else 'Khronos PBR Neutral'; sc.view_settings.look = 'None'; sc.view_settings.exposure = ev
    sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGBA'
    return sc, col, o, fo


def shoot(sc, col, path):
    x0, x1, y0, y1 = FRAME; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = x1 - x0; cam.clip_end = 200
    c = bpy.data.objects.new('c', cam); col.objects.link(c)
    # 화면의 세로 v는 바닥에서 y*SE + z*CE다. 바닥 한가운데가 화면의 0
    mid = (y0 + y1) / 2; at = Vector(((x0 + x1) / 2, mid / SE, 0)); c.location = at + Vector((0, -CE * 40, SE * 40)); c.rotation_euler = (math.radians(90) - EL, 0, 0); sc.camera = c
    sc.render.resolution_percentage = 100; sc.render.resolution_x = round(PIX * SCALE); sc.render.resolution_y = round(PIX * SCALE * (y1 - y0) / (x1 - x0)); sc.render.filepath = path; bpy.ops.render.render(write_still=True)


names = [f'{k}-{p}' for k in ('ink', 'paper', 'glow', 'gloss', 'norm') for p in PRESS] if ARG[1] == '전부' else ARG[1].split(',')
for n in names:
    t = time.time(); kind, p = n.split('-'); sc, col, o, fo = scene(kind, PRESS[p]); fo.visible_camera = False
    shoot(sc, col, os.path.join(OUT, f'{n}.png')); print('구움', n, round(time.time() - t, 1), flush=True)
