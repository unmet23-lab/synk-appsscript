# 내 길 맨 위 목표 칸 「데뷔 무대: 객석이 전부 내 불빛으로 차는 날」의 사진.
# 무대에 선 자리에서 본 마이크 다섯 대와 객석이다. 넷은 멤버 자리이고, 흰 빛을 받는 가장 가까운 하나가 다섯 번째 멤버가 될 학생의 자리다.
#   python 데뷔무대객석.py 객석.npy
#   blender -b -P 데뷔무대짓기.py -- <나갈 png> 객석.npy [샘플 수] [가로 폭]      실은 판은 5000 · 941(RTX 5090에서 3분). 앞에 STAGE_RAW=<구운 exr>을 주면 마감만 다시 한다
#   python -c "from PIL import Image; Image.open('<나온 png>').convert('RGB').save('../assets/img/debut-stage.webp', quality=90, method=6)"
# 무대, 마이크, 조명은 여기서 짓고, 객석은 커튼콜에 쓰는 실사 객석 그림이다. 로고와 글자는 없다.
# 「함께 쓰는 자리」 표시 넷은 대기석사진짓기.py가 같은 마이크를 세우려고 이 원고를 잘라 쓰는 곳이다. 표시를 지우거나 옮기면 그쪽이 멈춘다.
# [함께 쓰는 자리 1 시작]
import bpy, math, random, sys, os
import numpy as np
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:]
OUT, CROWD, SAMPLES, WIDTH = args[0], args[1], int(args[2]) if len(args) > 2 else 64, int(args[3]) if len(args) > 3 else 470
R = random.Random(11)
N = np.random.default_rng(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def lin(r, g, b):
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return (f(r / 255), f(g / 255), f(b / 255), 1)


def put(node, name, value):
    for i in node.inputs:
        if i.name == name:
            i.default_value = value
            return
    raise KeyError(name)


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    return m, t, next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')


def plain(name, rgb, rough, metallic=0, coat=0):
    m, t, b = material(name)
    b.inputs['Base Color'].default_value = lin(*rgb)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metallic
    if coat:
        put(b, 'Coat Weight', coat)
    return m


def mesh(name, verts, faces, mat, bevel=0, seg=3, smooth=False):
    d = bpy.data.meshes.new(name)
    d.from_pydata(verts, [], faces)
    d.update()
    o = bpy.data.objects.new(name, d)
    col.objects.link(o)
    d.materials.append(mat)
    if bevel:
        k = o.modifiers.new('b', 'BEVEL')
        k.width, k.segments, k.limit_method = bevel, seg, 'ANGLE'
    if smooth or bevel:
        for p in d.polygons:
            p.use_smooth = True
    if bevel:
        w = o.modifiers.new('n', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
    return o


def box(name, x0, x1, y0, y1, z0, z1, mat, bevel=0, seg=3):
    v = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return mesh(name, v, f, mat, bevel, seg)


def lathe(name, a, b, prof, mat, n=48):
    """a에서 b로 가는 축을 따라 (축 위 자리, 반지름) 줄을 돌린 모양"""
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat('Z', 'Y')
    v, f = [], []
    for z, r in prof:
        for i in range(n):
            t = 2 * math.pi * i / n
            v.append(tuple(a + q @ Vector((r * math.cos(t), r * math.sin(t), z))))
    for k in range(len(prof) - 1):
        for i in range(n):
            j = (i + 1) % n
            f.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    f.append(tuple(range(n - 1, -1, -1)))
    f.append(tuple(range((len(prof) - 1) * n, len(prof) * n)))
    return mesh(name, v, f, mat, 0, 3, True)


def tube(name, a, b, r, mat, n=32):
    L = (Vector(b) - Vector(a)).length
    c = min(r * .25, .002)
    return lathe(name, a, b, [(0, r - c), (c, r), (L - c, r), (L, r - c)], mat, n)


def ico(sub):
    import bmesh
    b = bmesh.new()
    bmesh.ops.create_icosphere(b, subdivisions=sub, radius=1)
    v = np.array([x.co[:] for x in b.verts], dtype=np.float32)
    f = np.array([[q.index for q in x.verts] for x in b.faces], dtype=np.int32)
    b.free()
    return v, f


def ball(name, sub, pos, r, mat):
    v, f = ico(sub)
    d = bpy.data.meshes.new(name); d.from_pydata((v * r + np.asarray(pos, np.float32)).tolist(), [], f.tolist())
    d.polygons.foreach_set('use_smooth', np.ones(len(f), dtype=bool)); d.update(); d.materials.append(mat)
    o = bpy.data.objects.new(name, d); col.objects.link(o)
    return o


def aim(o, to):
    o.rotation_euler = (Vector(to) - o.location).to_track_quat('-Z', 'Y').to_euler()


# ── 재질 ──
def floor_mat():
    """검은 광택 무대 바닥: 1m 판 이음매, 닳은 자국, 신발 자국처럼 얼룩진 거칠기"""
    m, t, b = material('무대 바닥')
    nn, k = t.nodes, t.links
    tc = nn.new('ShaderNodeTexCoord')
    n1 = nn.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 1; n1.inputs['Detail'].default_value = 8; n1.inputs['Roughness'].default_value = .58
    m1 = nn.new('ShaderNodeMapping'); m1.inputs['Scale'].default_value = (7.5, .9, 1); m1.inputs['Rotation'].default_value = (0, 0, -.35)
    k.new(tc.outputs['Object'], m1.inputs['Vector']); k.new(m1.outputs[0], n1.inputs['Vector'])
    r1 = nn.new('ShaderNodeMapRange'); r1.inputs['From Min'].default_value = .34; r1.inputs['From Max'].default_value = .70
    r1.inputs['To Min'].default_value = .230; r1.inputs['To Max'].default_value = .276
    k.new(n1.outputs[0], r1.inputs['Value']); k.new(r1.outputs[0], b.inputs['Roughness'])
    br = nn.new('ShaderNodeTexBrick'); br.offset = 0
    for nm, v in (('Scale', 1.0), ('Mortar Size', .0035), ('Mortar Smooth', .2), ('Brick Width', 1.0), ('Row Height', 1.0)):
        put(br, nm, v)
    put(br, 'Color1', (1, 1, 1, 1)); put(br, 'Color2', (1, 1, 1, 1)); put(br, 'Mortar', (0, 0, 0, 1))
    k.new(tc.outputs['Object'], br.inputs['Vector'])
    mp = nn.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (90, 3.2, 1); mp.inputs['Rotation'].default_value = (0, 0, .5)
    k.new(tc.outputs['Object'], mp.inputs['Vector'])
    n2 = nn.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 1; n2.inputs['Detail'].default_value = 4
    k.new(mp.outputs[0], n2.inputs['Vector'])
    b1 = nn.new('ShaderNodeBump'); b1.inputs['Strength'].default_value = .04; b1.inputs['Distance'].default_value = .002
    k.new(n2.outputs[0], b1.inputs['Height'])
    b2 = nn.new('ShaderNodeBump'); b2.inputs['Strength'].default_value = .6; b2.inputs['Distance'].default_value = .003
    k.new(br.outputs[0], b2.inputs['Height']); k.new(b1.outputs[0], b2.inputs['Normal']); k.new(b2.outputs[0], b.inputs['Normal'])
    mx = nn.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    mx.inputs[6].default_value = (.0016, .0016, .0018, 1); mx.inputs[7].default_value = (.0062, .0062, .0074, 1)
    k.new(br.outputs[0], mx.inputs[0]); k.new(mx.outputs[2], b.inputs['Base Color'])
    return m


def glow(name, rgb, s):
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; t.nodes.clear()
    e = t.nodes.new('ShaderNodeEmission'); o = t.nodes.new('ShaderNodeOutputMaterial')
    e.inputs[0].default_value = (*rgb, 1); e.inputs[1].default_value = s
    t.links.new(e.outputs[0], o.inputs['Surface'])
    m.cycles.emission_sampling = 'NONE'
    return m


FLOOR = floor_mat()
BLACK = plain('무광 검정', (13, 13, 14), .62)
IRON = plain('주물 받침', (15, 15, 16), .5)
CHROME = plain('크롬 막대', (214, 214, 218), .16, 1)
MICBODY = plain('마이크 몸통', (16, 16, 17), .34, 0, .25)
GRILLE = plain('마이크 그물', (214, 216, 222), .36, 1)
FOAM = plain('그물 안', (10, 10, 10), .95)

# [함께 쓰는 자리 1 끝]

# ── 무대 ── 윗면 z=0, 앞 끝 y=EDGE, 객석은 +y 쪽
EDGE = 5.2
box('무대', -14, 14, -9, EDGE, -.25, 0, FLOOR, .012)
box('무대 앞막', -14, 14, EDGE - .06, EDGE - .02, -1.7, -.25, BLACK)
box('무대 앞 얇은 빛', -14, 14, EDGE - .018, EDGE - .006, -.07, -.045, glow('앞 빛', (.62, .5, 1), 1.6))


def wedge(x, y, turn):
    """무대 앞 모니터 스피커(뒤에서 본 검은 쐐기)"""
    w, d, h = .29, .22, .27
    v = [(-w, -d, 0), (w, -d, 0), (w, d, 0), (-w, d, 0), (-w, d - .05, h), (w, d - .05, h), (w, -d, .10), (-w, -d, .10)]
    f = [(0, 3, 2, 1), (0, 1, 6, 7), (7, 6, 5, 4), (4, 5, 2, 3), (0, 7, 4, 3), (1, 2, 5, 6)]
    o = mesh('모니터', v, f, BLACK, .008)
    o.location = (x, y, 0); o.rotation_euler = (0, 0, turn)


wedge(-.86, EDGE - .40, .10)


# ── 마이크 다섯 대 ── 맨 앞(가장 가까운) 하나가 내 자리. 나머지는 왼쪽 안으로 비껴 물러난다
# [함께 쓰는 자리 2 시작]
def mic(x, y, h=1.42, turn=0.):
    c, s = math.cos(turn), math.sin(turn)
    P = lambda dx, dy, z: (x + dx * c - dy * s, y + dx * s + dy * c, z)
    lathe('받침', P(0, 0, 0), P(0, 0, .03), [(0, .128), (.004, .131), (.011, .131), (.017, .122), (.021, .05), (.028, .019)], IRON, 72)
    tube('아래 막대', P(0, 0, .02), P(0, 0, .90), .0118, CHROME)
    lathe('조임쇠', P(0, 0, .875), P(0, 0, .955), [(0, .0135), (.004, .0185), (.05, .0185), (.056, .0155), (.078, .0105)], BLACK, 40)
    tube('위 막대', P(0, 0, .95), P(0, 0, h - .035), .0072, CHROME)
    # 그물 머리가 노래하는 사람(-y) 쪽으로 들려 있다
    a = math.radians(38)
    d = Vector((s * math.cos(a), -c * math.cos(a), math.sin(a)))
    m0 = Vector(P(0, 0, h)); tail = m0 - d * .115
    lathe('몸통', tail, tail + d, [(0, .0105), (.004, .0128), (.035, .0135), (.12, .0168), (.168, .0205), (.174, .0215)], MICBODY, 48)
    lathe('고리', tail + d * .174, tail + d * 1.2, [(0, .0222), (.003, .0236), (.009, .0236), (.012, .0222)], CHROME, 56)
    tube('집게', m0 - Vector((0, 0, .034)), m0 + Vector((0, 0, .001)), .0125, BLACK)
    lathe('집게 고리', m0 - d * .022, m0 + d * .2, [(0, .0175), (.003, .0190), (.037, .0205), (.04, .0185)], BLACK, 40)
    g = tail + d * .205
    ball('그물 안', 3, g[:], .0236, FOAM)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=56, ring_count=40, radius=.0262, location=g)
    o = bpy.context.object; o.name = '그물'; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    o.data.materials.clear(); o.data.materials.append(GRILLE)
    w = o.modifiers.new('w', 'WIREFRAME'); w.thickness = .0016; w.use_replace = True
    lathe('그물 띠', g - d * .0025, g + d, [(0, .0268), (.0012, .0274), (.0038, .0274), (.005, .0268)], GRILLE, 56)
    return g
# [함께 쓰는 자리 2 끝]


ME = (.27, 0.)
mic(*ME)
for i in range(1, 5):
    mic(ME[0] - .50 * i, ME[1] + 1.0 * i, 1.42 + R.uniform(-.05, .05), R.uniform(-.12, .12))

# ── 객석 ── 실사 객석 판을 무대 너머 먼 자리에 세운다. 판의 한 칸은 나가는 사진(941 너비)의 한 칸과 같고, 눈높이 줄이 카메라 높이에 온다
PLATE = np.load(CROWD).astype(np.float32)
PH, PW = PLATE.shape[:2]
PY_, HZ, FOCAL = 84.0, 800, 1672 * 27 / 36
CAMY, CAMZ = -1.34, 1.30
u_ = (PY_ - CAMY) / FOCAL
pi_ = bpy.data.images.new('객석 판', PW, PH, alpha=False, float_buffer=True)
pi_.colorspace_settings.name = 'Linear Rec.709'
buf = np.ones((PH, PW, 4), np.float32); buf[..., :3] = PLATE[::-1]
pi_.pixels.foreach_set(buf.ravel()); pi_.update()
pm = bpy.data.materials.new('객석 판'); pm.use_nodes = True; pt = pm.node_tree; pt.nodes.clear()
ti = pt.nodes.new('ShaderNodeTexImage'); ti.image = pi_; ti.extension = 'CLIP'; ti.interpolation = 'Cubic'
pe = pt.nodes.new('ShaderNodeEmission'); pe.inputs[1].default_value = 2.8
po = pt.nodes.new('ShaderNodeOutputMaterial')
pt.links.new(ti.outputs[0], pe.inputs[0]); pt.links.new(pe.outputs[0], po.inputs['Surface'])
pm.cycles.emission_sampling = 'NONE'
hw = PW / 2 * u_; ztop, zbot = CAMZ + HZ * u_, CAMZ - (PH - HZ) * u_
po_ = mesh('객석 판', [(-hw, PY_, zbot), (hw, PY_, zbot), (hw, PY_, ztop), (-hw, PY_, ztop)], [(0, 1, 2, 3)], pm)
uv = po_.data.uv_layers.new(name='UV')
for li, c_ in zip(po_.data.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
    uv.data[li].uv = c_
po_.visible_shadow = po_.visible_diffuse = po_.visible_volume_scatter = False

# ── 빛줄기 ── 흰빛과 연보라 두 가지만 쓴다
def spot(name, at, to, watt, size, color, blend=.25, radius=.06, lamp=0):
    l = bpy.data.lights.new(name, 'SPOT')
    l.energy, l.spot_size, l.spot_blend, l.color, l.shadow_soft_size = watt, math.radians(size), blend, color, radius
    o = bpy.data.objects.new(name, l); col.objects.link(o); o.location = at; aim(o, to)
    if lamp:      # 객석 쪽 핀 조명의 눈부신 렌즈
        e = ball(name + ' 렌즈', 2, (Vector(at) - (Vector(to) - Vector(at)).normalized() * .3)[:], .17, glow(name + ' 빛', color, lamp))
        e.visible_volume_scatter = e.visible_diffuse = e.visible_glossy = False      # 안개와 바닥은 빛줄기만 비춘다(렌즈 빛까지 셈하면 얼룩이 남는다)
    return o


V, W_ = (.60, .46, 1.0), (1.0, .945, .975)
spot('내 자리 핀', (11, 76, 27.4), (ME[0], ME[1] - .40, 0), 3.9e5, .92, W_, .55, .05, 300)
# 멤버 넷의 자리에는 연보라가 옅게, 나머지는 객석 위를 엇갈려 지나간다
for x, y, z, tx, ty, p, a_ in ((-31, 68, 27.6, -2.1, 4.9, .24, 1.5), (-17, 75, 27.2, -.8, 2.3, .22, 1.3), (-6, 78, 27.0, -7.5, 5.5, .20, 1.0), (27, 70, 27.5, 5.2, 4.6, .26, 1.3), (38, 60, 27.8, 8.5, 3.0, .18, 1.1)):
    spot('먼 핀', (x, y, z), (tx, ty, 0), 3.2e5 * p, a_, V, .7, .05, 150)
# 무대 위 철골에서 객석으로 나가는 빛
for x, tx, ty, tz, p in ((-7.5, -24, 46, 9, 1), (-4.2, -9, 60, 17, .9), (4.4, 12, 60, 16, .9), (7.6, 27, 44, 8, 1)):
    spot('나가는 빛', (x, 5.2, 9.6), (tx, ty, tz), 5.5e5 * p, 3.2, V, .5, .08)
# 무대 앞 바닥에서 비껴 오르는 빛
for x, tx, p in ((-6.4, -15, 1), (-5.2, -8.4, .7), (5.4, 9.2, .7), (6.6, 16, 1)):
    spot('오르는 빛', (x, EDGE - .35, .25), (tx, 30, 22), 2.6e5 * p, 2.6, V, .5, .05)

# 객석의 불빛이 사람과 무대 앞에 되비치는 몫
def area(name, at, to, sx, sy, watt, color):
    l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y, l.energy, l.color = sx, sy, watt, color
    o = bpy.data.objects.new(name, l); col.objects.link(o); o.location = at; aim(o, to)
    o.visible_camera = o.visible_glossy = o.visible_volume_scatter = False


area('객석 되비침', (0, 34, 10), (0, 10, 0), 46, 12, 15000, V)
area('객석 위', (0, 17, 12), (0, 17, 0), 40, 12, 11000, V)
area('무대 위 은은한 빛', (-3.5, -4, 6), (0, 2, .6), 5, 3, 70, (.80, .78, 1))
area('막대 옆빛', (-1.5, -1.5, 2.0), (ME[0], 0, 1.35), .35, 1.5, 30, (.86, .82, 1)); bpy.data.objects['막대 옆빛'].visible_glossy = True

# ── 옅은 연기 ──
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 36, 14.5)); o = bpy.context.object; o.name = '연기'; o.scale = (130, 92, 36)
m = bpy.data.materials.new('연기'); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
vs = t.nodes.new('ShaderNodeVolumeScatter'); out = t.nodes.new('ShaderNodeOutputMaterial')
put(vs, 'Anisotropy', .62); put(vs, 'Color', (.95, .95, 1, 1))
tc = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.10, .045, .17)
nz = t.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1; nz.inputs['Detail'].default_value = 4; nz.inputs['Distortion'].default_value = .8
mr = t.nodes.new('ShaderNodeMapRange'); mr.inputs['From Min'].default_value = .30; mr.inputs['From Max'].default_value = .72; mr.inputs['To Min'].default_value = .0046; mr.inputs['To Max'].default_value = .0180
geo = t.nodes.new('ShaderNodeNewGeometry')
t.links.new(geo.outputs['Position'], mp.inputs['Vector']); t.links.new(mp.outputs[0], nz.inputs['Vector']); t.links.new(nz.outputs[0], mr.inputs['Value']); t.links.new(mr.outputs[0], vs.inputs['Density'])
t.links.new(vs.outputs[0], out.inputs['Volume']); o.data.materials.clear(); o.data.materials.append(m)
world = bpy.data.worlds.new('밤'); scene.world = world; world.use_nodes = True
bg = next(q for q in world.node_tree.nodes if q.type == 'BACKGROUND'); bg.inputs[0].default_value = (.10, .10, .2, 1); bg.inputs[1].default_value = .004

# ── 카메라 ── 다섯 번째 멤버의 눈높이에서, 자기 마이크 뒤로 세 걸음
cam = bpy.data.cameras.new('카메라'); co = bpy.data.objects.new('카메라', cam); col.objects.link(co); scene.camera = co
cam.sensor_fit, cam.sensor_height = 'VERTICAL', 36
cam.lens = 27
cam.clip_end = 600
co.location = (.02, -1.34, 1.30)
aim(co, (.06, 6, .93))
co.rotation_euler.rotate_axis('Z', math.radians(.6))
cam.dof.use_dof = True
cam.dof.focus_distance = (Vector((ME[0], ME[1] - .08, 1.45)) - co.location).length
cam.dof.aperture_fstop = 2.8
cam.dof.aperture_blades = 9

# ── 굽기 ──
scene.render.engine = 'CYCLES'
pref = bpy.context.preferences.addons['cycles'].preferences
pref.compute_device_type = 'OPTIX'; pref.get_devices()
for d in pref.devices:
    d.use = d.type == 'OPTIX'
C = scene.cycles
C.device = 'GPU'
C.samples, C.use_adaptive_sampling, C.adaptive_threshold = SAMPLES, True, .003
C.use_denoising, C.denoiser = True, 'OPENIMAGEDENOISE'
C.max_bounces, C.diffuse_bounces, C.glossy_bounces, C.volume_bounces, C.sample_clamp_indirect = 8, 3, 4, 0, 8
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = WIDTH, round(WIDTH * 1672 / 941), 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
I = scene.render.image_settings
I.file_format, I.color_depth = 'OPEN_EXR', '32'
raw = os.environ.get('STAGE_RAW') or OUT[:-4] + '.exr'      # 이미 구운 빛이 있으면 마감만 다시 한다
if not os.environ.get('STAGE_RAW'):
    scene.render.filepath = raw
    bpy.ops.render.render(write_still=True)

# 렌즈에서 번지는 빛: 밝은 점 둘레로 세 겹, 장면 빛 그대로(톤 입히기 전)에 얹는다
im = bpy.data.images.load(raw)
w, hh = im.size
px_ = np.empty(w * hh * 4, dtype=np.float32); im.pixels.foreach_get(px_)
A = px_.reshape(hh, w, 4)
rgb = np.clip(A[..., :3], 0, 60)


def blur(x, s):
    p = int(s * 4) + 2
    y = np.pad(x, ((p, p), (p, p), (0, 0)), mode='edge')
    H_, W2 = y.shape[:2]
    fy, fx = np.fft.fftfreq(H_)[:, None], np.fft.rfftfreq(W2)[None]
    k = np.exp(-2 * (math.pi * s) ** 2 * (fy ** 2 + fx ** 2))
    z = np.stack([np.fft.irfft2(np.fft.rfft2(y[..., c]) * k, s=(H_, W2)) for c in range(3)], 2)
    return z[p:-p, p:-p]


u = w / 941
rgb = rgb * .88 + blur(rgb, 3.2 * u) * .06 + blur(rgb, 15 * u) * .04 + blur(rgb, 62 * u) * .022
gr = N.normal(0, 1, (hh, w, 1)).astype(np.float32) * .75 + N.normal(0, 1, (hh, w, 3)).astype(np.float32) * .25
rgb = np.clip(rgb * (1 + gr * .035) + gr * .00035, 0, None)
A[..., :3] = rgb; A[..., 3] = 1
g_ = bpy.data.images.new('마감', w, hh, alpha=False, float_buffer=True)
g_.pixels.foreach_set(A.ravel())
I.file_format, I.color_mode, I.color_depth = 'PNG', 'RGB', '16'
g_.save_render(OUT, scene=scene)
print('구웠다', OUT)
