# 공연장을 굽는다. 젖은 잉크 바닥 위에 큰 종이 한 장이 걸려 있고, 조명마다 따로 구워 화면에서 더한다.
#   node experiences/synk-games/bake.mjs experiences/synk-beat/build/bake_stage.py -- <나갈 폴더> <tall|wide> <조명,…|전부> [샘플=160] [배율=1]
# 조명: amb(객석의 어둠), key(왼쪽 위에서 종이를 비추는 빛), slit(종이 밑 틈으로 새는 빛), up1~up4(줄마다 종이를 훑어 올리는 빛), box(종이 뒤에서 통째로 켜지는 빛), sky1·sky2(후렴에 종이 밑 틈에서 앞으로 부채처럼 퍼지는 빛줄기, 두 벌이 번갈아 선다)
#       fog1·fog2(바닥에 낮게 깔린 안개. 종이 밑 틈의 빛과 양옆의 낮은 등이 비춘다. 같은 안개가 조금 흘러간 두 때라 화면이 번갈아 섞는다)
# mask: 종이가 화면을 가리는 자리. 자리는 camera.mjs와 같은 숫자다.
import bpy, sys, math, os, time
from mathutils import Vector, noise

ARG = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(ARG[0]); VIEW = ARG[1]; SPP = int(ARG[3]) if len(ARG) > 3 else 160; SCALE = float(ARG[4]) if len(ARG) > 4 else 1.0
ALL = ['amb', 'key', 'slit', 'up1', 'up2', 'up3', 'up4', 'box', 'sky1', 'sky2', 'fog1', 'fog2', 'mask']; WANT = ALL if ARG[2] == '전부' else ARG[2].split(',')
os.makedirs(OUT, exist_ok=True)
CAM = {'tall': dict(h=10, near=36, pitch=26.1, f=1537, far=10.14, paper=(5.9, 7.2), frame=(-300, 300, -470, 440), size=(1080, 1638)),
       'wide': dict(h=9.2, near=33, pitch=25.47, f=2345, far=6.26, paper=(11.6, 5.2), frame=(-930, 930, -460, 450), size=(1860, 910))}[VIEW]
GAP, ROAD = .52, 4
L = CAM['far']; PW, PH = CAM['paper']; BACK = CAM['h'] / math.tan(math.radians(CAM['near']))
LANES = [-1.5, -.5, .5, 1.5]; SPREAD = 1.0 if VIEW == 'tall' else 1.0


def put(n, k, v):
    if k in n.inputs: n.inputs[k].default_value = v


def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); out = nt.nodes.new('ShaderNodeOutputMaterial'); return m, nt, out


def paper_mesh():
    """걸려 있는 종이. 아주 크고 느린 물결과, 아래 끝이 앞으로 살짝 들린 말림"""
    nx, nz = 150, 110; vs, fs = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / nz; x = (u - .5) * PW; z = GAP + v * PH
            lift = math.exp(-v * PH / .34); wave = noise.noise(Vector((x * .30 + 3.1, z * .15, 1.7))) * .34 + noise.noise(Vector((x * .85, z * .20 + 9, 4.2))) * .085 + noise.noise(Vector((x * 2.1, z * .5 + 5, 8.8))) * .014
            edge = max(0, abs(u - .5) * 2 - .86) / .14; y = L + wave * (1 - .5 * lift) - .07 * lift ** 1.4 + .16 * edge ** 2
            z += .05 * lift * noise.noise(Vector((x * .5, 2.2, 7)))
            vs.append((x, y, z))
    for j in range(nz):
        for i in range(nx): a = j * (nx + 1) + i; fs.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new('paper'); me.from_pydata(vs, [], fs); [setattr(p, 'use_smooth', True) for p in me.polygons]
    o = bpy.data.objects.new('paper', me); bpy.context.scene.collection.objects.link(o); return o


def build(kind):
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; col = sc.collection
    # 종이: 앞에서 비추면 희고, 뒤에서 비추면 빛이 배어난다
    p = paper_mesh(); m, nt, out = mat('paper'); p.data.materials.append(m)
    if kind == 'mask':
        e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs[0], out.inputs[0])
    else:
        d = nt.nodes.new('ShaderNodeBsdfDiffuse'); t = nt.nodes.new('ShaderNodeBsdfTranslucent'); x = nt.nodes.new('ShaderNodeMixShader'); d.inputs[0].default_value = t.inputs[0].default_value = (0, 0, 0, 1) if kind.startswith('fog') else (.86, .86, .855, 1); x.inputs[0].default_value = .30
        co = nt.nodes.new('ShaderNodeTexCoord'); n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 26; n1.inputs['Detail'].default_value = 8; n1.inputs['Roughness'].default_value = .62
        b = nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .16; b.inputs['Distance'].default_value = .02; nt.links.new(co.outputs['Object'], n1.inputs['Vector']); nt.links.new(n1.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], d.inputs['Normal'])
        nt.links.new(d.outputs[0], x.inputs[1]); nt.links.new(t.outputs[0], x.inputs[2]); nt.links.new(x.outputs[0], out.inputs[0])
    if kind == 'mask': return sc, col
    # 젖은 잉크 바닥: 아주 검고, 얇은 물기가 곳에 따라 다르게 번들거린다
    fl = bpy.data.meshes.new('floor'); fl.from_pydata([(-60, -40, 0), (60, -40, 0), (60, 60, 0), (-60, 60, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('floor', fl); col.objects.link(fo)
    m, nt, out = mat('ink'); fl.materials.append(m); b = nt.nodes.new('ShaderNodeBsdfPrincipled'); nt.links.new(b.outputs[0], out.inputs[0]); put(b, 'Base Color', (.0045, .0045, .0048, 1)); put(b, 'Specular IOR Level', .62)
    co = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.55, .22, 1); nt.links.new(co.outputs['Object'], mp.inputs[0])
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.0; n.inputs['Detail'].default_value = 5; n.inputs['Roughness'].default_value = .55; nt.links.new(mp.outputs[0], n.inputs['Vector'])
    r = nt.nodes.new('ShaderNodeMapRange'); r.inputs['From Min'].default_value = .36; r.inputs['From Max'].default_value = .68; r.inputs['To Min'].default_value = .075; r.inputs['To Max'].default_value = .21; nt.links.new(n.outputs[0], r.inputs['Value']); nt.links.new(r.outputs[0], b.inputs['Roughness'])
    w = nt.nodes.new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = .62; w.inputs['Detail'].default_value = 1.0; nt.links.new(co.outputs['Object'], w.inputs['Vector']); bu = nt.nodes.new('ShaderNodeBump'); bu.inputs['Strength'].default_value = .07; bu.inputs['Distance'].default_value = .05; nt.links.new(w.outputs[0], bu.inputs['Height']); nt.links.new(bu.outputs[0], b.inputs['Normal'])
    # 옅은 연무
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 6, 7.9)); hz = bpy.context.object; hz.scale = (46, 52, 15.6)
    m, nt, out = mat('haze'); hz.data.materials.append(m); v = nt.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Density'].default_value = {'amb': .003, 'key': .0035, 'slit': .012, 'box': .009, 'sky1': .05, 'sky2': .05, 'fog1': .002, 'fog2': .002}.get(kind, .016); v.inputs['Anisotropy'].default_value = .5 if kind.startswith('sky') else .35; nt.links.new(v.outputs[0], out.inputs['Volume'])

    def lamp(kind_, at, to, watt, **k):
        l = bpy.data.lights.new('l', kind_); l.energy = watt
        for a, q in k.items(): setattr(l, a, q)
        o = bpy.data.objects.new('l', l); col.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = False; return o
    tall = VIEW == 'tall'
    if kind == 'amb':
        lamp('AREA', (-9, L - 4, 11), (0, L, 2.6), 300, shape='RECTANGLE', size=4, size_y=4, spread=math.radians(70)); lamp('AREA', (7, L + 5, 9), (0, L - 1, 0), 200, shape='RECTANGLE', size=5, size_y=2).visible_glossy = False
    elif kind == 'key':                                          # 비스듬히 스쳐야 종이의 물결과 결이 산다
        o = lamp('AREA', (-PW * .95 - 2.2, L - 7.2, 10.5), (PW * .06, L, 3.1), 430 if tall else 760, shape='RECTANGLE', size=2.6, size_y=2.6, spread=math.radians(74)); o.visible_glossy = False
    elif kind == 'slit':                                         # 종이 뒤 바닥에 놓인 긴 등. 틈으로 가는 띠와 그 비침만 보인다
        me = bpy.data.meshes.new('s'); s = PW * .485; y = L + .95; me.from_pydata([(-s, y, 0.0), (s, y, 0.0), (s, y + .05, .40), (-s, y + .05, .40)], [], [(0, 1, 2, 3)]); so = bpy.data.objects.new('s', me); col.objects.link(so); mm, nt, out = mat('s'); me.materials.append(mm); e = nt.nodes.new('ShaderNodeEmission'); nt.links.new(e.outputs[0], out.inputs[0])
        # 바닥에 닿은 데가 가장 밝고 위로 갈수록 사그라든다. 고른 밝기로 두면 빛이 아니라 흰 판자로 보인다
        g = nt.nodes.new('ShaderNodeTexCoord'); z = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(g.outputs['Generated'], z.inputs[0]); a = nt.nodes.new('ShaderNodeMath'); a.operation = 'SUBTRACT'; a.inputs[0].default_value = 1; nt.links.new(z.outputs[2], a.inputs[1])
        w_ = nt.nodes.new('ShaderNodeMath'); w_.operation = 'POWER'; w_.inputs[1].default_value = 4.2; nt.links.new(a.outputs[0], w_.inputs[0]); m_ = nt.nodes.new('ShaderNodeMath'); m_.operation = 'MULTIPLY'; m_.inputs[1].default_value = 2.6; nt.links.new(w_.outputs[0], m_.inputs[0]); nt.links.new(m_.outputs[0], e.inputs[1])
    elif kind.startswith('up'):                                  # 바닥 밑에서 올려 쏜다. 멀리서 쏠수록 기둥이 고르게 길다
        x = LANES[int(kind[2]) - 1] * PW / 4.75; fo.visible_shadow = False
        lamp('SPOT', (x * .985, L - 1.35, -1.55), (x * 1.03, L + .16, 4.4), 1500 if tall else 850, spot_size=math.radians(33 if tall else 56), spot_blend=.9, shadow_soft_size=.05)
    elif kind == 'box':
        o = lamp('AREA', (0, L + 3.4, 3.4), (0, L, 3.0), 760 if tall else 1050, shape='RECTANGLE', size=PW * 1.02, size_y=7.0); o.visible_glossy = False
    elif kind.startswith('sky'):                                 # 종이 뒤 바닥에서 밑 틈으로 새어 나와 앞으로 퍼지는 줄기. 길(±2) 위는 비워 글자가 읽히게 하고, 굵기와 세기를 섞어 자로 그은 줄로 보이지 않게 한다
        rays = {'tall': {'sky1': [(2.7, 3.3, 1), (3.6, 1.7, .7), (5.0, 3.0, 1), (6.9, 2.1, .8)], 'sky2': [(3.1, 2.0, .75), (4.2, 3.4, 1), (5.9, 2.3, .85)]},
                'wide': {'sky1': [(2.7, 3.2, 1), (3.6, 1.7, .7), (5.2, 3.5, 1), (7.4, 2.1, .8), (10.4, 3.8, 1)], 'sky2': [(3.1, 1.9, .75), (4.4, 3.4, 1), (6.2, 2.0, .8), (8.8, 3.8, 1), (11.6, 2.4, .8)]}}[VIEW][kind]
        for m_ in (-1, 1):
            for x, deg, w_ in rays:
                o = lamp('SPOT', (m_ * (x * .22 + .2), L + 2.4, .34), (m_ * x, 0 if tall else 1.0, .10), 27000 * w_ * (deg / 3.4) ** 2, spot_size=math.radians(deg), spot_blend=.45, shadow_soft_size=.02); o.visible_glossy = o.visible_diffuse = False
    elif kind.startswith('fog'):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, L / 2 - 3, 1.5)); fg = bpy.context.object; fg.scale = (44, L + 22, 2.98); m, nt, out = mat('fog'); fg.data.materials.append(m)
        ge = nt.nodes.new('ShaderNodeNewGeometry'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.46, .80, 1.1); nt.links.new(ge.outputs['Position'], mp.inputs[0]); n = nt.nodes.new('ShaderNodeTexNoise'); n.noise_dimensions = '4D'; n.inputs['W'].default_value = 2.0 + .42 * (kind == 'fog2'); n.inputs['Scale'].default_value = 1; n.inputs['Detail'].default_value = 7; n.inputs['Roughness'].default_value = .56; n.inputs['Distortion'].default_value = .5; nt.links.new(mp.outputs[0], n.inputs['Vector'])
        r = nt.nodes.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs['From Min'].default_value = .43; r.inputs['From Max'].default_value = .72; r.inputs['To Min'].default_value = .03; nt.links.new(n.outputs[0], r.inputs['Value'])
        z = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(ge.outputs['Position'], z.inputs[0]); a = nt.nodes.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; a.inputs[1].default_value = -1 / .62; nt.links.new(z.outputs[2], a.inputs[0]); e = nt.nodes.new('ShaderNodeMath'); e.operation = 'EXPONENT'; nt.links.new(a.outputs[0], e.inputs[0])
        q = nt.nodes.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; nt.links.new(r.outputs[0], q.inputs[0]); nt.links.new(e.outputs[0], q.inputs[1]); d = nt.nodes.new('ShaderNodeMath'); d.operation = 'MULTIPLY'; d.inputs[1].default_value = .60; nt.links.new(q.outputs[0], d.inputs[0])
        v = nt.nodes.new('ShaderNodeVolumeScatter'); v.inputs['Anisotropy'].default_value = .45; nt.links.new(d.outputs[0], v.inputs['Density']); nt.links.new(v.outputs[0], out.inputs['Volume'])
        o = lamp('AREA', (0, L + 1.7, .30), (0, L - 6, .22), 170 if tall else 230, shape='RECTANGLE', size=PW * .96, size_y=.42, spread=math.radians(110)); o.visible_glossy = False
        for m_ in (-1, 1): o = lamp('AREA', (m_ * (9.5 if tall else 13), L * .42, .55), (0, L * .30, .35), 330 if tall else 620, shape='RECTANGLE', size=.5, size_y=.5, spread=math.radians(80)); o.visible_glossy = False
    return sc, col


def shoot(sc, col, kind, path):
    x0, x1, y0, y1 = CAM['frame']; W, H = CAM['size']; cam = bpy.data.cameras.new('c'); cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36; cam.lens = 36 * CAM['f'] / (x1 - x0); cam.clip_end = 300
    cam.shift_x = (x0 + x1) / 2 / (x1 - x0); cam.shift_y = -(y0 + y1) / 2 / (x1 - x0)
    c = bpy.data.objects.new('c', cam); col.objects.link(c); c.location = (0, -BACK, CAM['h']); c.rotation_euler = (math.radians(90 - CAM['pitch']), 0, 0); sc.camera = c
    wd = bpy.data.worlds.new('w'); sc.world = wd; wd.use_nodes = True; bg = next(n for n in wd.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[1].default_value = 0
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
    for q in pr.devices: q.use = q.type == 'OPTIX'
    cy = sc.cycles; cy.device = 'GPU'; cy.samples = 32 if kind == 'mask' else SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .01; cy.use_denoising = kind != 'mask'; cy.denoiser = 'OPENIMAGEDENOISE'; cy.volume_bounces = 1; cy.max_bounces = 8; cy.diffuse_bounces = 4; cy.glossy_bounces = 3; cy.transmission_bounces = 4; cy.sample_clamp_indirect = 6
    sc.view_settings.view_transform = 'Raw'; sc.view_settings.look = 'None'; sc.render.film_transparent = False
    sc.render.resolution_percentage = 100; sc.render.resolution_x = round(W * SCALE); sc.render.resolution_y = round(H * SCALE)
    sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'; sc.render.image_settings.color_mode = 'RGB'; sc.render.filepath = path; bpy.ops.render.render(write_still=True)


for k in WANT:
    t = time.time(); sc, col = build(k); shoot(sc, col, k, os.path.join(OUT, f'{VIEW}-{k}.exr')); print('구움', VIEW, k, round(time.time() - t, 1), flush=True)
