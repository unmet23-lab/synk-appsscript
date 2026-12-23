# 단체방이 켜진 휴대폰이 놓인 책상을 위에서 찍는다. 공부 화면의 room-chat 원본이다.
#   node experiences/synk-level/tools/phone/screen.mjs <작업 폴더>            휴대폰 화면 한 장(글자 없음)
#   blender -b --factory-startup -P experiences/synk-level/tools/phone/desk.py -- <작업 폴더> <결과 폴더> 2048 256 [화면 밝기,창빛 밝기]
# 결과(desk-chat.png)를 tools/photo/room-chat.webp로 바꿔 넣고 photo.py를 돌린다. 작업 폴더와 결과 폴더는 절대 경로다.
# 창빛(SHEEN)이 1.6이면 유리로 안 보이고, 4를 넘으면 화면의 그림이 묻힌다.
# 글이 서는 위 절반에는 물건을 두지 않는다. 물건의 자리를 옮기면 lib/stage.mjs의 LOOK과 TIP도 고친다.
import bpy, math, sys, random, glob, os
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
UI, OUT, W, SPP = a[0], a[1], int(a[2]), int(a[3])
GLOW, SHEEN = (float(v) for v in a[4].split(',')) if len(a) > 4 else (.8, 2.9)   # 화면의 밝기, 유리에 비치는 창의 밝기
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; C = .01                                  # 1cm
def at(px, py): return ((px - 1024) / 52, -(py - 768) / 52)      # 2048x1536 사진의 자리 → 책상 위의 cm

# ---------- 재질
def node(m, kind, **kw):
    n = m.node_tree.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n
def mat(name, color=(.8, .8, .8), rough=.5, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough
    for k, v in kw.items(): b.inputs[k.replace('_', ' ')].default_value = v
    return m, b, m.node_tree.links
def ramp(m, stops):
    n = node(m, 'ShaderNodeValToRGB'); e = n.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for x, (p, c) in zip(e, stops): x.position = p; x.color = (*c, 1)
    return n
def noise(m, vec, scale, detail=4, rough=.55, warp=0):
    n = node(m, 'ShaderNodeTexNoise'); L = m.node_tree.links; L.new(vec, n.inputs['Vector'])
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = warp
    return n.outputs[0]
def coords(m, sx=1, sy=1, sz=1, turn=0):
    t = node(m, 'ShaderNodeTexCoord'); p = node(m, 'ShaderNodeMapping'); m.node_tree.links.new(t.outputs['Object'], p.inputs['Vector'])
    p.inputs['Scale'].default_value = (sx, sy, sz); p.inputs['Rotation'].default_value = (0, 0, math.radians(turn)); return p.outputs['Vector']
def mix(m, f, x, y, kind='MIX'):
    n = node(m, 'ShaderNodeMix', data_type='RGBA', blend_type=kind); L = m.node_tree.links
    if hasattr(f, 'node'): L.new(f, n.inputs[0])
    else: n.inputs[0].default_value = f
    for s, v in ((6, x), (7, y)):
        if hasattr(v, 'node'): L.new(v, n.inputs[s])
        else: n.inputs[s].default_value = (*v, 1)
    return n.outputs[2]
def bump(m, b, h, strength, dist):
    n = node(m, 'ShaderNodeBump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist
    m.node_tree.links.new(h, n.inputs['Height']); m.node_tree.links.new(n.outputs[0], b.inputs['Normal'])

def calc(m, kind, x, y=None, z=None):
    n = node(m, 'ShaderNodeMath', operation=kind)
    for i, v in enumerate((x, y, z)):
        if v is None: continue
        if hasattr(v, 'node'): m.node_tree.links.new(v, n.inputs[i])
        else: n.inputs[i].default_value = v
    return n.outputs[0]
def vec(m, x, y):
    n = node(m, 'ShaderNodeCombineXYZ'); m.node_tree.links.new(x, n.inputs[0]); m.node_tree.links.new(y, n.inputs[1]); return n.outputs[0]
wood, b, L = mat('wood', rough=.40)                               # 밝은 참나무 책상. 널의 이음매는 글 밑의 줄처럼 보이지 않게 아래쪽에 하나만 둔다
t = node(wood, 'ShaderNodeTexCoord'); s = node(wood, 'ShaderNodeSeparateXYZ'); L.new(t.outputs['Object'], s.inputs[0])
M = lambda *q: calc(wood, *q)
X, Y = M('MULTIPLY', s.outputs[0], 100.0), M('MULTIPLY', s.outputs[1], 100.0)
board = M('DIVIDE', M('ADD', Y, 9.0), 60.0); num = M('FLOOR', board); part = M('FRACT', board)
rnd = node(wood, 'ShaderNodeTexWhiteNoise', noise_dimensions='1D'); L.new(num, rnd.inputs['W']); R1 = rnd.outputs['Value']
drift = noise(wood, vec(wood, M('MULTIPLY_ADD', X, .030, M('MULTIPLY', R1, 60.0)), M('MULTIPLY_ADD', Y, .13, M('MULTIPLY', R1, 31.0))), 1, 2.4, .5)
ring = M('SINE', M('MULTIPLY', M('ADD', M('MULTIPLY', Y, .85), M('MULTIPLY', drift, 8.0)), 6.283))
ring = M('MULTIPLY_ADD', ring, .5, .5)
fiber = noise(wood, vec(wood, M('MULTIPLY_ADD', X, .34, M('MULTIPLY', num, 7.3)), M('MULTIPLY', Y, 21.0)), 1, 5, .65)
pore = noise(wood, vec(wood, M('MULTIPLY_ADD', X, .95, M('MULTIPLY', num, 3.1)), M('MULTIPLY', Y, 26.0)), 1, 2, .5)
tone = ramp(wood, [(.0, (.575, .415, .262)), (.42, (.635, .476, .312)), (1.0, (.672, .518, .352))]); L.new(ring, tone.inputs[0])
f1 = ramp(wood, [(.30, (.86, .82, .78)), (.62, (1.04, 1.04, 1.03))]); L.new(fiber, f1.inputs[0])
f2 = ramp(wood, [(.30, (.60, .50, .41)), (.385, (1, 1, 1))]); L.new(pore, f2.inputs[0])
c = mix(wood, 1.0, tone.outputs[0], f1.outputs[0], 'MULTIPLY'); c = mix(wood, .62, c, f2.outputs[0], 'MULTIPLY')
f3 = ramp(wood, [(.0, (.90, .885, .87)), (1.0, (1.05, 1.05, 1.05))]); L.new(R1, f3.inputs[0]); c = mix(wood, 1.0, c, f3.outputs[0], 'MULTIPLY')
seam = M('LESS_THAN', M('MINIMUM', part, M('SUBTRACT', 1.0, part)), .0007); c = mix(wood, M('MULTIPLY', seam, .55), c, (.20, .12, .065))
L.new(c, b.inputs['Base Color']); bump(wood, b, pore, .10, .0003)

def paper(name, tint, line):
    m, b, L = mat(name, tint, .82)
    t = node(m, 'ShaderNodeTexCoord'); s = node(m, 'ShaderNodeSeparateXYZ'); L.new(t.outputs['Object'], s.inputs[0])
    if line:                                                      # 옅은 줄 노트
        d = node(m, 'ShaderNodeMath', operation='PINGPONG'); d.inputs[1].default_value = .35 * C; L.new(s.outputs[1], d.inputs[0])
        k = node(m, 'ShaderNodeMath', operation='LESS_THAN'); k.inputs[1].default_value = .0115 * C; L.new(d.outputs[0], k.inputs[0])
        r = node(m, 'ShaderNodeMath', operation='MULTIPLY'); r.inputs[1].default_value = .5; L.new(k.outputs[0], r.inputs[0])
        L.new(mix(m, r.outputs[0], tint, (.42, .55, .66)), b.inputs['Base Color'])
    bump(m, b, noise(m, coords(m, 1, 1), 900, 3), .05, .0002); return m
page, side = paper('page', (.93, .915, .87), True), paper('side', (.72, .68, .60), False)
cover, b, L = mat('cover', (.055, .075, .085), .7); bump(cover, b, noise(cover, coords(cover), 1500, 2), .2, .0002)
clay, b, L = mat('clay', (.80, .765, .70), .28, Coat_Weight=.5, Coat_Roughness=.12)
dots = ramp(clay, [(.635, (.80, .765, .70)), (.665, (.30, .21, .14))]); L.new(noise(clay, coords(clay), 330, 1.5, .4), dots.inputs[0]); L.new(dots.outputs[0], b.inputs['Base Color'])
milk, b, L = mat('milk', (.52, .31, .16), .22, Subsurface_Weight=.12)
t = node(milk, 'ShaderNodeTexCoord'); v = node(milk, 'ShaderNodeVectorMath', operation='LENGTH'); L.new(t.outputs['Object'], v.inputs[0])
rad = node(milk, 'ShaderNodeMath', operation='DIVIDE'); L.new(v.outputs['Value'], rad.inputs[0]); rad.inputs[1].default_value = 3.75 * C
wob = node(milk, 'ShaderNodeMath', operation='MULTIPLY_ADD'); L.new(noise(milk, coords(milk), 42, 5, .55, 2.6), wob.inputs[0]); wob.inputs[1].default_value = .55; L.new(rad.outputs[0], wob.inputs[2])
foam = ramp(milk, [(.17, (.72, .575, .42)), (.36, (.52, .345, .20)), (.78, (.40, .24, .125)), (1.0, (.22, .108, .048))]); L.new(wob.outputs[0], foam.inputs[0]); L.new(foam.outputs[0], b.inputs['Base Color'])
tint, _, _ = mat('pencil', (.055, .16, .125), .3, Coat_Weight=.4); bare, _, _ = mat('bare', (.72, .52, .33), .6); lead, _, _ = mat('lead', (.04, .04, .045), .35)
body, _, _ = mat('body', (.045, .047, .052), .3, Metallic=.9); glass, _, _ = mat('glass', (.004, .004, .005), .06)
screen, b, L = mat('screen', (0, 0, 0), .095); shot = node(screen, 'ShaderNodeTexImage'); L.new(mix(screen, 1.0, shot.outputs[0], (.93, .975, 1), 'MULTIPLY'), b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = GLOW   # 해가 드는 책상 위의 화면은 방보다 어둡고 조금 차갑다

# ---------- 물건
def put(name, verts, faces, m, uv=None, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(c * C for c in v) for v in verts], [], faces); me.update()
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob)
    for x in (m if isinstance(m, (list, tuple)) else [m]): me.materials.append(x)
    if uv:
        l = me.uv_layers.new()
        for p in me.polygons:
            for i in p.loop_indices: l.data[i].uv = uv(me.vertices[me.loops[i].vertex_index].co / C)
    if smooth:
        for p in me.polygons: p.use_smooth = True
    return ob
def slab(name, w, h, r, z0, z1, m, bevel=0, uv=None):
    pts = []
    for cx, cy, s in ((w / 2 - r, h / 2 - r, 0), (r - w / 2, h / 2 - r, 90), (r - w / 2, r - h / 2, 180), (w / 2 - r, r - h / 2, 270)):
        pts += [(cx + r * math.cos(math.radians(s + 90 * i / 16)), cy + r * math.sin(math.radians(s + 90 * i / 16))) for i in range(17)]
    k = len(pts)
    ob = put(name, [(x, y, z0) for x, y in pts] + [(x, y, z1) for x, y in pts], [tuple(range(k, 2 * k)), tuple(reversed(range(k)))] + [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)], m, uv)
    if bevel:
        q = ob.modifiers.new('b', 'BEVEL'); q.width = bevel * C; q.segments = 5; q.limit_method = 'ANGLE'; q.angle_limit = math.radians(50)
        for p in ob.data.polygons: p.use_smooth = True
    return ob
def lathe(name, line, m, n=128):
    v = [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n), z) for r, z in line for i in range(n)]
    return put(name, v, [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(line) - 1) for i in range(n)], m, smooth=True)
def group(name, parts, px, py, turn):
    r = bpy.data.objects.new(name, None); sc.collection.objects.link(r)
    for p in parts: p.parent = r
    x, y = at(px, py); r.location = (x * C, y * C, 0); r.rotation_euler = (0, 0, math.radians(turn)); return r

put('desk', [(-60, -45, 0), (60, -45, 0), (60, 45, 0), (-60, 45, 0)], [(0, 1, 2, 3)], wood)
phone = [slab('body', 7.2, 14.8, 1.15, 0, .8, body, .17), slab('glass', 6.94, 14.54, 1.02, .78, .812, glass), slab('screen', 6.70, 14.30, .92, .80, .82, screen, uv=lambda v: (v.x / 6.7 + .5, v.y / 14.3 + .5)), slab('eye', .3, .3, .149, .80, .826, glass)]
phone[3].location = (0, 6.62 * C, 0); group('phone', phone, 1066, 1158, -9)

def leaf(sign, thick, wave):                                      # 펼친 공책의 한쪽
    X, Y, w, h, n = [], 20.4, 14.1, 20.4, 60
    z = lambda x: .16 + thick * (1 - math.exp(-x * 1.9)) * (1 - .26 * (x / w) ** 1.6) + wave * math.sin(x / w * math.pi) * .16
    top = [(sign * w * i / n, s * h / 2, z(w * i / n)) for i in range(n + 1) for s in (-1, 1)]
    low = [(sign * w * i / n, s * h / 2, .14) for i in range(n + 1) for s in (-1, 1)]; k = len(top)
    f = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)] + [(2 * i, 2 * i + 2, 2 * i + 2 + k, 2 * i + k) for i in range(n)] + [(2 * i + 1, 2 * i + 3, 2 * i + 3 + k, 2 * i + 1 + k) for i in range(n)] + [(2 * n, 2 * n + 1, 2 * n + 1 + k, 2 * n + k)]
    ob = put('leaf', top + low, f, [page, side], smooth=False)
    for i, p in enumerate(ob.data.polygons): p.material_index = 0 if i < n else 1; p.use_smooth = i < n
    return ob
book = [slab('cover', 29.0, 21.0, .5, 0, .14, cover, .05), leaf(1, .62, .5), leaf(-1, .95, .2)]
group('book', book, 52, 1402, 7)

def pencil(length, r):
    ring = lambda q, y: [(q * math.cos(math.radians(60 * i + 30)), y, q * math.sin(math.radians(60 * i + 30)) + r) for i in range(6)]
    v = ring(r, 0) + ring(r, length) + ring(.09, length + 1.75) + ring(.012, length + 2.12) + ring(r * .97, -.02)
    f = [(j * 6 + i, j * 6 + (i + 1) % 6, (j + 1) * 6 + (i + 1) % 6, (j + 1) * 6 + i) for j in range(3) for i in range(6)] + [tuple(range(5, -1, -1))]
    ob = put('pencil', v[:24], f, [tint, bare, lead])
    for i, p in enumerate(ob.data.polygons): p.material_index = 0 if i < 6 else 1 if i < 12 else 2 if i < 18 else 1
    return ob
p = pencil(12.4, .36); p.location = (0, 0, .92 * C); group('pencil', [p], 452, 1486, -24)

R = 4.25; wall = [(0, .25), (3.0, .25), (3.35, .05), (3.7, .3), (4.05, 1.0), (4.2, 2.4), (R, 5), (R, 8.6), (4.22, 8.95), (4.1, 9.08), (3.98, 9.0), (3.9, 8.7), (3.88, 5), (3.7, 1.2), (3.0, .75), (0, .7)]
cup = [lathe('cup', wall, clay), lathe('milk', [(0, 7.9), (2.5, 7.9), (3.6, 7.91), (3.86, 7.97), (3.9, 8.03)], milk)]
hn, hm, hv = 40, 16, []
for i in range(hn + 1):                                          # 손잡이
    s = math.radians(-78 + 156 * i / hn); cx, cz = R - .25 + 2.9 * math.cos(s) - .35, 5.0 + 2.75 * math.sin(s)
    for j in range(hm):
        u = 2 * math.pi * j / hm; q = .42 * math.cos(u); hv.append((cx + q * math.cos(s), .78 * math.sin(u), cz + q * math.sin(s)))
cup.append(put('ear', hv, [(i * hm + j, i * hm + (j + 1) % hm, (i + 1) * hm + (j + 1) % hm, (i + 1) * hm + j) for i in range(hn) for j in range(hm)], clay, smooth=True))
group('cup', cup, 1560, 1040, 38)

# ---------- 빛: 오른쪽 창에서 낮은 아침 해. 창살과 나뭇잎의 그림자가 부드럽게 걸린다
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sc.collection.objects.link(sun)
e, f = math.radians(34), math.radians(24); way = Vector((math.cos(e) * math.cos(f), math.cos(e) * math.sin(f), math.sin(e)))
sun.rotation_euler = (-way).to_track_quat('-Z', 'Y').to_euler(); sun.data.energy = 5.2; sun.data.angle = math.radians(1.5); sun.data.color = (1, .86, .68)
dark, _, _ = mat('shade', (.1, .1, .1), 1)
def shade(px, py, high, pts):                                     # 책상의 (px, py)에 그림자가 지도록 해 쪽으로 물려 띄운다
    x, y = at(px, py); d = high / way.z; o = Vector((x, y, 0)) + way * d
    ob = put('shade', [(o.x + u, o.y + v, o.z) for u, v in pts], [tuple(range(len(pts)))], dark); ob.visible_camera = False; ob.visible_glossy = False; ob.visible_diffuse = False
random.seed(11)
for stem in ((2330, -60, 1690, 330), (2300, 240, 1800, 540), (2080, -90, 1580, 60)):   # 오른쪽 위 구석에 걸린 가지 셋
    x0, y0, x1, y1 = stem; n = 9
    for i in range(n):
        q = i / (n - 1); px, py = x0 + (x1 - x0) * q, y0 + (y1 - y0) * q; way2 = math.atan2(-(y1 - y0), x1 - x0); high = random.uniform(20, 30)
        for side_ in (-1, 1):
            t_ = way2 + side_ * random.uniform(.55, .95); big = random.uniform(2.3, 3.3) * (1 - .35 * q)
            pts = []
            for k in range(20):
                u = 6.283 * k / 20; lx = big * (1 + math.cos(u)); ly = big * .42 * math.sin(u) * (1 - .32 * math.cos(u)); pts.append((lx * math.cos(t_) - ly * math.sin(t_), lx * math.sin(t_) + ly * math.cos(t_)))
            shade(px, py, high, pts)
pane, b, L = mat('pane', (0, 0, 0), 1, Specular_IOR_Level=0); b.inputs['Emission Color'].default_value = (1, .97, .92, 1); b.inputs['Emission Strength'].default_value = SHEEN
def mirrored(pts, high=150):                                      # 책상의 pts(cm)에 비쳐 보이는 자리: 머리 위의 창 한 칸. 유리와 컵에만 비치고 그림자는 만들지 않는다
    k = 1 + high / (2048 / 52 * 62 / 36); ob = put('pane', [(x * k, y * k, high) for x, y in pts], [(0, 1, 2, 3)], pane)
    ob.visible_camera = ob.visible_diffuse = ob.visible_shadow = ob.visible_transmission = False
slant, side_way = Vector((3.1, -10)), Vector((.955, .296))
for a0, a1 in ((0, 1.5), (1.95, 6.5)):                            # 휴대폰 오른쪽 위를 비스듬히 가로지르는 창 두 칸
    mirrored([tuple(Vector((.7, 0)) + slant * t + side_way * s) for t, s in ((-.5, a0), (1.5, a0), (1.5, a1), (-.5, a1))])
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; N = w.node_tree; sky = N.nodes['Background']; sky.inputs[0].default_value = (1, .955, .90, 1); sky.inputs[1].default_value = .44
room = N.nodes.new('ShaderNodeBackground'); room.inputs[1].default_value = .55; env = N.nodes.new('ShaderNodeTexEnvironment')   # 유리와 컵에 비치는 방. 그림자는 해 하나만 만든다
env.image = bpy.data.images.load(glob.glob(os.path.join(bpy.utils.resource_path('LOCAL'), 'datafiles', 'studiolights', 'world', 'interior.exr'))[0]); N.links.new(env.outputs[0], room.inputs[0])
ray = N.nodes.new('ShaderNodeLightPath'); both = N.nodes.new('ShaderNodeMixShader'); N.links.new(ray.outputs['Is Glossy Ray'], both.inputs[0]); N.links.new(sky.outputs[0], both.inputs[1]); N.links.new(room.outputs[0], both.inputs[2]); N.links.new(both.outputs[0], N.nodes['World Output'].inputs[0])

# ---------- 사진기
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 62; cam.data.sensor_width = 36; cam.location = (0, 0, (2048 / 52) * 62 / 36 * C); cam.data.dof.use_dof = True; cam.data.dof.focus_distance = cam.location.z - .012; cam.data.dof.aperture_fstop = 9
sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices()
for d in pr.devices: d.use = d.type == 'OPTIX'
sc.cycles.device = 'GPU'; sc.cycles.samples = SPP; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 8
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = .46
sc.render.resolution_x, sc.render.resolution_y = W, W * 3 // 4; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGB'
shot.image = bpy.data.images.load(f'{UI}/ui-chat.png'); sc.render.filepath = f'{OUT}/desk-chat.png'; bpy.ops.render.render(write_still=True)
