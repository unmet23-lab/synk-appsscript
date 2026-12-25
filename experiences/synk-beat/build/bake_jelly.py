# 길을 따라오는 우윳빛 젤리를 굽는다. 젖은 잉크 바닥에 비친 모습까지 한 장에 담고, 다가오며 내려다보는 기울기가 달라지는 만큼 네 번 나눠 굽는다.
#   node experiences/synk-games/bake.mjs experiences/synk-beat/build/bake_jelly.py -- <나갈 폴더> <이름,…|전부> [샘플=128] [배율=1]
# 이름: <기울기>-<눌림>-<빛>  기울기 = 36, 31, 27, 23(도)  눌림 = 0, 1, 2  빛 = top(위와 앞의 무대빛), back(뒤에 걸린 종이의 빛), glow(누를 때 밑에서 켜지는 빛), mask(젤리가 가리는 자리)
# 단위는 줄 하나의 너비다. 옆으로는 빛이 달라지지 않아 화면이 가운데를 늘려 넓은 젤리로 쓰고, 윗면을 깊이로 늘려 긴 젤리로 쓴다. 덩이의 뼈대는 synk-level/press/blender/bake_press.py에서 가져왔다.
# 재질은 겉이 살짝 거친 유리 안에 우유처럼 뿌연 속을 채운 것이다. 겉에만 우윳빛을 칠하면 사기 단추로 보인다(2026-12-25에 넷을 구워 견줬다).
import bpy, bmesh, sys, math, os, time
from mathutils import Vector

ARG = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(ARG[0]); SPP = int(ARG[2]) if len(ARG) > 2 else 128; SCALE = float(ARG[3]) if len(ARG) > 3 else 1.0
os.makedirs(OUT, exist_ok=True)
A, B, H, C, R, PW, DOME = .455, .345, .40, .31, .235, 2.35, .045     # 반 너비, 반 깊이, 높이, 모서리 둥글기, 어깨 둥글기, 모서리의 각진 정도, 부른 배
MILK = dict(density=9.0, forward=.35, rough=.07)        # 속의 진하기, 앞으로 흩는 정도, 겉의 거칠기
FRAME = (-.70, .70, -.80, .70); UNIT = 300              # 화면에 담는 자리(바닥 한가운데가 0,0)와 한 단위의 점
PRESS = {'0': 0.0, '1': .5, '2': 1.0}
ALL = [f'{e}-0-{k}' for e in (36, 31, 27, 23) for k in ('top', 'back', 'mask')] + ['36-0-glow'] + [f'36-{p}-{k}' for p in (1, 2) for k in ('top', 'back', 'glow', 'mask')]


def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in v) + (1.0,)


def put(n, k, v):
    if k in n.inputs: n.inputs[k].default_value = v


def outline(d, n=30, p=PW):
    a, b, c = A - d, B - d, max(C - d, .012); pts = []
    for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(n + 1):
            t = math.pi / 2 * i / n; t = t if q % 2 == 0 else math.pi / 2 - t; u, v = math.cos(t) ** (2 / p), math.sin(t) ** (2 / p); pts.append((sx * (a - c + c * u), sy * (b - c + c * v)))
    return pts


def pad(press):
    rings = [(.045, 0.0), (.014, .006), (0.0, .022)]
    rings += [(-.006 * math.sin(math.pi * i / 6), .022 + (H - R - .022) * i / 6) for i in range(1, 7)]
    rings += [(R * (1 - math.cos(math.pi / 2 * i / 14)), H - R + R * math.sin(math.pi / 2 * i / 14)) for i in range(1, 15)]
    bm = bmesh.new(); loops = []
    for d, z in rings: loops.append([bm.verts.new((x, y, z)) for x, y in outline(d)])
    m = len(loops[0])
    for lo, hi in zip(loops, loops[1:]):
        for i in range(m): bm.faces.new((lo[i], lo[(i + 1) % m], hi[(i + 1) % m], hi[i]))
    bm.faces.new(tuple(reversed(loops[0]))); bm.faces.new(tuple(loops[-1])); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('pad'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('pad', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o
    r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = .0075; s = o.modifiers.new('s', 'SMOOTH'); s.factor = .5; s.iterations = 12
    dg = bpy.context.evaluated_depsgraph_get(); fine = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = fine
    for v in fine.vertices:
        x, y, z = v.co; k = max(0.0, min(1.0, z / H)); ex = max(0.0, 1 - (max(abs(x) - (A - C), 0) / C) ** 2.6); ey = max(0.0, 1 - abs(y / B) ** 2.6)
        z += k * k * (.030 - .034 * press) * ex * ey; z *= 1 - .52 * press                              # 쉬면 배가 조금 부르고, 눌리면 판판해진다
        belly = (.012 + .060 * press) * math.sin(math.pi * min(1, k * 1.04)) ** 1.2 + .030 * press       # 눌린 만큼 옆으로 밀려난다
        gx = max(abs(x) - (A - C), 0) / C; gy = max(abs(y) - (B - C), 0) / C; g = math.hypot(gx, gy) or 1; w = min(1.0, (gx ** PW + gy ** PW) ** (1 / PW)) ** 2
        q = max(0.0, 1 - z / .07); foot = 1 - .055 * q * q; ox, oy = max(0.0, 1 - (abs(x) / A) ** 2.4), max(0.0, 1 - (abs(y) / B) ** 2.4)      # 바닥에 닿는 데는 살짝 말려 들어가고 한가운데는 봉긋하다
        v.co = ((x + math.copysign(belly * gx / g * w, x)) * foot, (y + math.copysign(belly * gy / g * w, y)) * foot, max(z + DOME * k * k * ox * oy * (1 - .9 * press), 0) + .0015)
    for f in fine.polygons: f.use_smooth = True
    return o


def scene(el, press, kind):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
    o = pad(press); m = bpy.data.materials.new('jelly'); m.use_nodes = True; nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); o.data.materials.append(m); out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    if kind == 'mask':
        e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs[0], out.inputs[0])
    else:
        g = nt.nodes.new('ShaderNodeBsdfGlass'); g.inputs['Color'].default_value = (.99, .99, .985, 1); g.inputs['Roughness'].default_value = MILK['rough']; g.inputs['IOR'].default_value = 1.36; nt.links.new(g.outputs[0], out.inputs['Surface'])
        v = nt.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Color'].default_value = (.995, .995, .992, 1); v.inputs['Density'].default_value = MILK['density']; v.inputs['Anisotropy'].default_value = MILK['forward']; nt.links.new(v.outputs[0], out.inputs['Volume'])
        fl = bpy.data.meshes.new('floor'); W = 60; fl.from_pydata([(-W, -W, 0), (W, -W, 0), (W, W, 0), (-W, W, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('floor', fl); col.objects.link(fo); fm = bpy.data.materials.new('floor'); fm.use_nodes = True; fb = next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); fl.materials.append(fm)
        put(fb, 'Base Color', (.0045, .0045, .0048, 1)); put(fb, 'Roughness', .13); put(fb, 'Specular IOR Level', .62)

    def window(y, z, size, watt, at):
        l = bpy.data.lights.new('w', 'AREA'); l.shape = 'RECTANGLE'; l.size = 70; l.size_y = size; l.energy = watt; w = bpy.data.objects.new('w', l); col.objects.link(w); w.location = (0, y, z); w.visible_camera = False
        w.rotation_euler = (Vector(at) - w.location).to_track_quat('-Z', 'Y').to_euler(); return w
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[1].default_value = 0
    if kind == 'top':                                            # 위에서 내려오는 넓은 빛과 앞에서 받치는 약한 빛. 어깨에 긴 창이 하나 비친다
        a = window(.6, 5.2, 2.6, 1700, (0, 0, .2)); c = window(-5.5, 2.6, 1.6, 420, (0, 0, .2)); a.visible_glossy = True; c.visible_glossy = False
        for at, size, watt in (((-3.7, 2.3, 4.6), (2.6, 1.7), 520), ((3.6, 3.2, 3.0), (.6, 1.3), 60)):                  # 왼쪽 어깨에 창 하나가 또렷이 비친다. 겉에만 비치고 속은 밝히지 않는다. 화면이 늘이지 않는 왼쪽과 오른쪽 끝에만 앉는다
            l = bpy.data.lights.new('g', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = size; l.energy = watt; w = bpy.data.objects.new('g', l); col.objects.link(w); w.location = at; w.rotation_euler = (Vector((0, 0, .2)) - w.location).to_track_quat('-Z', 'Y').to_euler(); w.visible_camera = w.visible_diffuse = w.visible_transmission = w.visible_volume_scatter = False
    elif kind == 'back':                                         # 뒤에 걸린 흰 종이 한 장
        window(8.0, 3.6, 6.4, 3000, (0, 0, .5))
    elif kind == 'glow':
        put(fb, 'Emission Color', (1, 1, 1, 1)); tc = fm.node_tree.nodes.new('ShaderNodeTexCoord'); sp = fm.node_tree.nodes.new('ShaderNodeSeparateXYZ'); fm.node_tree.links.new(tc.outputs['Object'], sp.inputs[0])
        mt = fm.node_tree.nodes.new('ShaderNodeMath'); mt.operation = 'ABSOLUTE'; fm.node_tree.links.new(sp.outputs['Y'], mt.inputs[0]); mr = fm.node_tree.nodes.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'; fm.node_tree.links.new(mt.outputs[0], mr.inputs['Value'])
        for k, x_ in {'From Min': B * .97, 'From Max': B * .60, 'To Min': 0, 'To Max': 1}.items(): mr.inputs[k].default_value = x_
        mx = fm.node_tree.nodes.new('ShaderNodeMath'); mx.operation = 'ABSOLUTE'; fm.node_tree.links.new(sp.outputs['X'], mx.inputs[0]); mq = fm.node_tree.nodes.new('ShaderNodeMapRange'); mq.interpolation_type = 'SMOOTHSTEP'; fm.node_tree.links.new(mx.outputs[0], mq.inputs['Value'])
        for k, x_ in {'From Min': A * .97, 'From Max': A * .70, 'To Min': 0, 'To Max': 1.9}.items(): mq.inputs[k].default_value = x_
        mm_ = fm.node_tree.nodes.new('ShaderNodeMath'); mm_.operation = 'MULTIPLY'; fm.node_tree.links.new(mr.outputs[0], mm_.inputs[0]); fm.node_tree.links.new(mq.outputs[0], mm_.inputs[1])
        fm.node_tree.links.new(mm_.outputs[0], fb.inputs['Emission Strength'])   # 젤리가 딛은 자리만 켜진다
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for q in pr.devices: q.use = q.type == 'OPTIX'
    cy = sc.cycles; cy.device = 'GPU'; cy.samples = 32 if kind == 'mask' else SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .008; cy.use_denoising = kind != 'mask'; cy.denoiser = 'OPENIMAGEDENOISE'
    cy.max_bounces = 72; cy.volume_bounces = 64; cy.transmission_bounces = 24; cy.diffuse_bounces = 5; cy.glossy_bounces = 4; cy.sample_clamp_indirect = 8
    sc.view_settings.view_transform = 'Raw'; sc.view_settings.look = 'None'; sc.render.film_transparent = False
    x0, x1, y0, y1 = FRAME; cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.sensor_fit = 'HORIZONTAL'; cam.ortho_scale = x1 - x0; cam.clip_end = 100; c = bpy.data.objects.new('c', cam); col.objects.link(c)
    e = math.radians(el); mid = (y0 + y1) / 2; at = Vector((0, mid * math.sin(e), mid * math.cos(e))); c.location = at + Vector((0, -math.cos(e) * 20, math.sin(e) * 20)); c.rotation_euler = (math.radians(90 - el), 0, 0); sc.camera = c
    sc.render.resolution_percentage = 100; sc.render.resolution_x = round(UNIT * SCALE * (x1 - x0)); sc.render.resolution_y = round(UNIT * SCALE * (y1 - y0))
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGB'; return sc


for n in (ALL if ARG[1] == '전부' else ARG[1].split(',')):
    t = time.time(); el, p, kind = n.split('-'); sc = scene(float(el), PRESS[p], kind); sc.render.filepath = os.path.join(OUT, n + '.exr'); bpy.ops.render.render(write_still=True); print('구움', n, round(time.time() - t, 1), flush=True)
