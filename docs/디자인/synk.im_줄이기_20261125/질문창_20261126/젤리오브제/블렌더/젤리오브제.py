# 홈 묻기 창의 사업 고르기: 네 사업을 말랑한 젤리 오브제로 굽는다(11-30 유호님 「아예 책 느낌이 아니라 오브제로
# 유학,강의,광고,회사를 만지고싶은 젤리 느낌으로」 · 「블렌더나 정말 말랑말랑하게 살아 움직이는 젤리 느낌」).
#
# 왼쪽부터 한국 유학(호박색 젤리 비행기) · AI 강의(연두 젤리 노트북, 화면에 AI) · 광고(하늘색 젤리 슬레이트, 재생 삼각형)
# · 회사(우윳빛 젤리 방석 위의 솔리오). 바탕은 묻기 창과 같은 검정이다.
# 움직임은 누를 때만 있다(2.8초 한 번, 끝 모습에서 멈춘다). 누른 오브제가 출렁이며 속에서 빛이 차오르고, 제 일을 한다
# (11-30 유호님 「불 켜진 느낌을 그냥 불만 켜지말고 오브제가 작동하는 모션 에니메이션을 넣자」).
#   한국 유학: 비행기가 떠올라 구름 위를 날고, 뒤에 태극기가 솟으면 그 앞에 내려앉는다.
#   AI 강의: 화면이 켜지고 AI 글자는 왼쪽 위로 물러나 앉는다. 화면 속 납작한 솔리오가 강의하고 막대가 서고 진행 막대가 찬다.
#   광고: 슬레이트가 딱 닫히면 분홍 젤리 캐릭터가 그 위에 뿅 나타나 작은 병을 들어 보이고 흔들며 자랑한다.
#   회사: 솔리오가 통 튀고, 머리 위 말풍선에 입력 중 점 셋이 오르내리다 체크로 바뀐다. 솔리오는 그동안 끄덕이고 끝에 한 번 더 뛴다.
# 평소에는 움직이지 않는다.
#
#   blender -b --factory-startup -P 젤리오브제.py -- <나갈 폴더> <base|lit|clip> <SUIT-ExtraBold.otf> [가로=1600] [샘플=384] [사업]
#   base: base.png(누르지 않은 모습)와 layout.json(오브제 자리 · 칸 경계, 그림 너비 · 높이에 대한 비율)
#   lit : lit.png(네 오브제가 모두 켜진 모습, 확인용)
#   clip: <사업>_000.png … (사업 = study|ai|ads|company, 전체 크기 그림에 그 오브제가 움직이는 자리(layout.json의 clip)만 굽는다)
#   JELLY_ART: 장면그림.py가 만든 폴더(태극기 · AI 화면 프레임), JELLY_N: 프레임 수(기본 84 = 2.8초)
import bpy, math, os, sys, json
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]); MODE = argv[1]; FONT = argv[2]
W = int(argv[3]) if len(argv) > 3 else 1600
SPP = int(argv[4]) if len(argv) > 4 else 384
KEY = argv[5] if len(argv) > 5 else ''
VIEW = os.environ.get('JELLY_VIEW', 'AgX')
N, FPS = int(os.environ.get('JELLY_N', '84')), 30
ART = os.environ.get('JELLY_ART', '')   # 장면그림.py가 만든 폴더(taegukgi.png · screen/)
H = int(W * 0.42 / 2) * 2
KEYS = ['study', 'ai', 'ads', 'company']
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection


def lin(hexs):
    h = hexs.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v) + (1.0,)


def put(node, key, val):
    if key in node.inputs: node.inputs[key].default_value = val
    else: print('입력 없음', node.name, key)


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


GLOW = {}   # 사업 → [(입력, 꺼진 값, 켜진 값)]


def jelly(key, name, tint, absorb, scatter, da, ds, glow, stripe=None, rest=0.0, emit=None):
    """젤리: 겉은 매끈한 투과 막, 속은 색을 머금는 부피(흡수 + 약한 산란 + 켜질 때 빛)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = principled(m)
    put(b, 'Base Color', lin(tint)); put(b, 'Roughness', 0.06); put(b, 'IOR', 1.36)
    put(b, 'Transmission Weight', 1.0); put(b, 'Coat Weight', 0.3); put(b, 'Coat Roughness', 0.03)
    if stripe:   # 슬레이트 막대의 빗금: 겉 색을 두 색으로 번갈아
        co = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Rotation'].default_value = (0, math.radians(-38), 0)
        wv = nt.nodes.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'X'
        wv.inputs['Scale'].default_value = 2 * math.pi / (20 * stripe[2]); wv.inputs['Distortion'].default_value = 0.0
        rp = nt.nodes.new('ShaderNodeValToRGB'); rp.color_ramp.interpolation = 'CONSTANT'
        rp.color_ramp.elements[0].position = 0.0; rp.color_ramp.elements[0].color = lin(stripe[0])
        rp.color_ramp.elements[1].position = 0.5; rp.color_ramp.elements[1].color = lin(stripe[1])
        nt.links.new(co.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], wv.inputs['Vector'])
        nt.links.new(wv.outputs['Fac'], rp.inputs['Fac']); nt.links.new(rp.outputs['Color'], b.inputs['Base Color'])
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    va = nt.nodes.new('ShaderNodeVolumeAbsorption'); put(va, 'Color', lin(absorb)); put(va, 'Density', da)
    vs = nt.nodes.new('ShaderNodeVolumeScatter'); put(vs, 'Color', lin(scatter)); put(vs, 'Density', ds); put(vs, 'Anisotropy', 0.3)
    ve = nt.nodes.new('ShaderNodeEmission'); put(ve, 'Color', lin(emit or scatter)); put(ve, 'Strength', rest)
    a1 = nt.nodes.new('ShaderNodeAddShader'); a2 = nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(va.outputs[0], a1.inputs[0]); nt.links.new(vs.outputs[0], a1.inputs[1])
    nt.links.new(a1.outputs[0], a2.inputs[0]); nt.links.new(ve.outputs[0], a2.inputs[1])
    nt.links.new(a2.outputs[0], out.inputs['Volume'])
    GLOW.setdefault(key, []).append((ve.inputs['Strength'], rest, glow))
    return m


def solid(name, color, rough=0.45, sheen=0.0, coat=0.0, sss=0.0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = principled(m)
    put(b, 'Base Color', lin(color)); put(b, 'Roughness', rough); put(b, 'Sheen Weight', sheen)
    put(b, 'Coat Weight', coat); put(b, 'Coat Roughness', 0.25); put(b, 'Subsurface Weight', sss)
    if emit:
        put(b, 'Emission Color', lin(emit[0])); put(b, 'Emission Strength', emit[1])
    return m


def prim(kind, size=(1, 1, 1), loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0, **kw):
    """빈 장면에 기본 도형 하나를 만들어 크기 · 돌림 · 자리를 메시에 굳힌다."""
    if kind == 'cube': bpy.ops.mesh.primitive_cube_add(size=1)
    elif kind == 'sphere': bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, segments=64, ring_count=32)
    elif kind == 'cyl': bpy.ops.mesh.primitive_cylinder_add(radius=0.5, depth=1, vertices=kw.get('verts', 64))
    o = bpy.context.active_object
    o.scale = size; o.rotation_euler = rot; o.location = loc
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if bevel:
        md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = 8; md.limit_method = 'ANGLE'
        bake(o)
    return o


def bake(o):
    """모디파이어를 메시에 굳힌다."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    old = o.data; o.modifiers.clear(); o.data = me
    if old.users == 0: bpy.data.meshes.remove(old)
    return o


def fuse(parts, name, voxel=0.0021, smooth=(0.7, 10)):
    """겹친 도형들을 하나의 덩어리로 녹인다(젤리 한 덩어리: 안에 겹친 면이 없어야 굴절이 깨끗하다)."""
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1: bpy.ops.object.join()
    o = parts[0]; o.name = name
    r = o.modifiers.new('remesh', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.adaptivity = 0.0
    s = o.modifiers.new('smooth', 'SMOOTH'); s.factor = smooth[0]; s.iterations = smooth[1]
    bake(o)
    for p in o.data.polygons: p.use_smooth = True
    return o


def smooth_shade(o):
    for p in o.data.polygons: p.use_smooth = True
    return o


def text_mesh(body, size, mat4, extrude, bevel, name):
    """글자를 메시로 만들어 mat4로 옮긴다(물체는 원점에 둔다)."""
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = body; cu.size = size
    cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = extrude; cu.bevel_depth = bevel; cu.bevel_resolution = 6; cu.resolution_u = 24
    if FONTOBJ: cu.font = FONTOBJ
    t = bpy.data.objects.new(name + '.c', cu); col.objects.link(t)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(dg))
    bpy.data.objects.remove(t)
    me.transform(mat4)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return smooth_shade(o)


def prism(r, depth, mat4, bevel, name):
    """오른쪽(+x)을 가리키는 둥근 삼각형 기둥. 앞뒤(y)로 depth 두께."""
    tri = [(r, 0.0), (-r / 2, r * math.sqrt(3) / 2), (-r / 2, -r * math.sqrt(3) / 2)]
    vs = [(x, -depth / 2, z) for x, z in tri] + [(x, depth / 2, z) for x, z in tri]
    fs = [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.update(); me.transform(mat4)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = 8; md.limit_method = 'NONE'
    bake(o)
    return smooth_shade(o)


def place(objs, root):
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = root; o.matrix_world = mw


FONTOBJ = None
if FONT and os.path.exists(FONT):
    try: FONTOBJ = bpy.data.fonts.load(FONT)
    except Exception as e: print('글꼴 못 읽음', e)

# ── 재질 ──
M = {
    'study': jelly('study', 'amber', '#FFEBD2', '#F5A852', '#FFD3A0', 17, 17, 14.0, emit='#FF9A3A'),
    'ai': jelly('ai', 'sage', '#EDF7E2', '#98CE7C', '#D2EDBE', 16, 16, 14.0, emit='#7ED257'),
    'ads': jelly('ads', 'sky', '#E8F2FF', '#7DB0EC', '#C8DFFF', 16, 16, 14.0, emit='#5A9FF5'),
    'ads_bar': jelly('ads', 'sky-bar', '#FFFFFF', '#9CC3F0', '#E8F2FF', 10, 26, 9.0, stripe=('#FFFFFF', '#6FA2E6', 0.032), emit='#8CBDF8'),
    'company': jelly('company', 'milk', '#FFF6E8', '#F8E6CC', '#FFF3E0', 5, 45, 10.0, rest=2.0, emit='#FFD9A6'),
}
MILK = solid('milk-solid', '#FFFBF4', rough=0.32, sss=0.25, coat=0.2, emit=('#FFFFFF', 0.25))
MILK2 = solid('milk-solid2', '#FFFBF4', rough=0.32, sss=0.25, coat=0.2, emit=('#FFFFFF', 0.25))
SOLIO = solid('solio', '#17120F', rough=0.55, sheen=0.12); put(principled(SOLIO), 'Specular IOR Level', 0.22)
EYE = solid('eye', '#FFFFFF', rough=0.3, emit=('#FFF6EA', 5.0))
GLOW.setdefault('ai', []).append((principled(MILK).inputs['Emission Strength'], 0.25, 2.2))
GLOW.setdefault('ads', []).append((principled(MILK2).inputs['Emission Strength'], 0.25, 1.2))
GLOW.setdefault('company', []).append((principled(EYE).inputs['Emission Strength'], 5.0, 9.0))

XS = [-0.339, -0.113, 0.113, 0.339]
YAW = {'study': 243, 'ai': 14, 'ads': -12, 'company': 0}
ROOT, LAT_PARTS, EXTRA = {}, {}, {}

# ── 한국 유학: 장난감처럼 통통한 비행기(창문 없음) ──
SW = math.radians(14)   # 날개를 뒤로 젖힌 각
p = [prim('sphere', (0.2, 0.078, 0.082), (0, 0, 0.044)),
     prim('sphere', (0.12, 0.05, 0.058), (-0.072, 0, 0.056)),
     prim('cube', (0.074, 0.13, 0.024), (-0.004, 0.062, 0.04), (0, 0, SW), bevel=0.011),
     prim('cube', (0.074, 0.13, 0.024), (-0.004, -0.062, 0.04), (0, 0, -SW), bevel=0.011),
     prim('cube', (0.05, 0.02, 0.062), (-0.1, 0, 0.096), (0, math.radians(-24), 0), bevel=0.009),
     prim('cube', (0.04, 0.1, 0.016), (-0.104, 0, 0.066), bevel=0.007)]
plane = fuse(p, 'plane', voxel=0.0018, smooth=(0.6, 9)); plane.data.materials.append(M['study'])
plane.data.transform(Matrix.Rotation(math.radians(7), 4, 'Y'))   # 코를 조금 든다
LAT_PARTS['study'] = [plane]

# ── AI 강의: 두툼한 노트북, 화면에 AI ──
TILT = math.radians(-16); HINGE = Vector((0, 0.006, 0.026))
mt = Matrix.Translation(HINGE) @ Matrix.Rotation(TILT, 4, 'X') @ Matrix.Translation(-HINGE)
base = prim('cube', (0.156, 0.104, 0.026), (0, -0.046, 0.013), bevel=0.009)
scr = prim('cube', (0.156, 0.024, 0.116), (0, 0.0, 0.026 + 0.056), bevel=0.0095)
scr.data.transform(mt)
lap = fuse([base, scr], 'laptop'); lap.data.materials.append(M['ai'])
ai = text_mesh('AI', 0.056, mt @ Matrix.Translation((0, -0.0128, 0.026 + 0.062)) @ Matrix.Rotation(math.radians(90), 4, 'X'), 0.0022, 0.0011, 'ai-text')
ai.data.materials.append(MILK)
# 화면 판: 노트북 화면 앞 1.7mm에 붙은 빛 나는 판. 가만히 있을 때는 보이지 않는다(투명)
dm = bpy.data.meshes.new('disp'); W2, H2, ZC, YV = 0.064, 0.044, 0.026 + 0.0575, -0.0137
dm.from_pydata([(-W2, YV, ZC - H2), (W2, YV, ZC - H2), (W2, YV, ZC + H2), (-W2, YV, ZC + H2)], [], [(0, 1, 2, 3)])
uvl = dm.uv_layers.new()
for li, uv in zip(range(4), ((0, 0), (1, 0), (1, 1), (0, 1))): uvl.data[li].uv = uv
dm.transform(mt)
disp = bpy.data.objects.new('disp', dm); col.objects.link(disp)
dmat = bpy.data.materials.new('disp'); dmat.use_nodes = True; dnt = dmat.node_tree
for n in list(dnt.nodes):
    if n.type != 'OUTPUT_MATERIAL': dnt.nodes.remove(n)
dout = next(n for n in dnt.nodes if n.type == 'OUTPUT_MATERIAL')
DIMG = dnt.nodes.new('ShaderNodeTexImage'); DON = dnt.nodes.new('ShaderNodeValue'); DON.outputs[0].default_value = 0.0
dmul = dnt.nodes.new('ShaderNodeMath'); dmul.operation = 'MULTIPLY'
dem = dnt.nodes.new('ShaderNodeEmission'); put(dem, 'Strength', 1.35)
dtr = dnt.nodes.new('ShaderNodeBsdfTransparent'); dmx = dnt.nodes.new('ShaderNodeMixShader')
dnt.links.new(DIMG.outputs['Color'], dem.inputs['Color']); dnt.links.new(DIMG.outputs['Alpha'], dmul.inputs[0]); dnt.links.new(DON.outputs[0], dmul.inputs[1])
dnt.links.new(dmul.outputs[0], dmx.inputs['Fac']); dnt.links.new(dtr.outputs[0], dmx.inputs[1]); dnt.links.new(dem.outputs[0], dmx.inputs[2])
dnt.links.new(dmx.outputs[0], dout.inputs['Surface'])
disp.data.materials.append(dmat)
AI_C0 = Vector((0, -0.0128, 0.026 + 0.062)); AI_C1 = Vector((-0.0475, -0.0128, ZC + H2 - 0.0118))   # AI 글자가 물러나 앉을 왼쪽 위
LAT_PARTS['ai'] = [lap, ai, disp]

# ── 광고: 슬레이트(빗금 막대가 왼쪽 끝을 축으로 열려 있다), 몸에 재생 삼각형 ──
body = prim('cube', (0.152, 0.044, 0.104), (0, 0, 0.052), bevel=0.012)
body = fuse([body], 'slate'); body.data.materials.append(M['ads'])
tri = prism(0.027, 0.009, Matrix.Translation((0.006, -0.0245, 0.05)), 0.0055, 'play'); tri.data.materials.append(MILK2)
bar = prim('cube', (0.152, 0.044, 0.027), (0.076, 0, 0.0135), bevel=0.009)   # 메시는 경첩(왼쪽 아래 모서리) 기준
bar = fuse([bar], 'bar', voxel=0.0018, smooth=(0.6, 6)); bar.data.materials.append(M['ads_bar'])
bar.location = (-0.076, 0, 0.1055); OPEN = math.radians(-17); bar.rotation_euler = (0, OPEN, 0)
LAT_PARTS['ads'] = [body, tri, bar]; EXTRA['bar'] = bar

# ── 회사: 우윳빛 젤리 방석 위의 솔리오(새틴 검정, 작은 점 눈 둘) ──
cush = prim('cyl', (0.164, 0.164, 0.044), (0, 0, 0.022), bevel=0.019)
cush = fuse([cush], 'cushion'); cush.data.materials.append(M['company'])
SR = 0.055; SC = Vector((0, 0, 0.044 + SR - 0.007))
solio = bpy.data.objects.new('solio', None); col.objects.link(solio); solio.location = SC
bpy.ops.mesh.primitive_uv_sphere_add(radius=SR, segments=96, ring_count=48, location=SC)
sb = smooth_shade(bpy.context.active_object); sb.name = 'solio-body'; sb.data.materials.append(SOLIO)
eyes = []
for sx in (-1, 1):
    d = Vector((0.19 * sx, -1.0, -0.13)).normalized()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0062, segments=32, ring_count=16, location=SC + d * (SR - 0.0022))
    e = smooth_shade(bpy.context.active_object); e.data.materials.append(EYE)
    e.rotation_euler = d.to_track_quat('Z', 'Y').to_euler(); e.scale = (1, 1, 0.6); eyes.append(e)
place([sb] + eyes, solio)
LAT_PARTS['company'] = [cush]; EXTRA['solio'] = solio; EXTRA['eyes'] = eyes

# ── 자리 잡기: 사업마다 받침 빈 물체에 묶어 돌리고 옮긴다 ──
groups = {'study': [plane], 'ai': [lap, ai, disp], 'ads': [body, tri, bar], 'company': [cush, solio]}
for k, x in zip(KEYS, XS):
    r = bpy.data.objects.new('root-' + k, None); col.objects.link(r)
    place(groups[k], r)
    r.rotation_euler = (0, 0, math.radians(YAW[k])); r.location = (x, 0, 0)
    ROOT[k] = r
bpy.context.view_layer.update()
for k in KEYS:
    r = ROOT[k]; z = min((o.matrix_world @ v.co).z for o in LAT_PARTS[k] for v in o.data.vertices)
    if abs(z) > 1e-5:
        r.location.z -= z
bpy.context.view_layer.update()

# ── 출렁임 틀: 사업마다 3×3×3 격자로 조각을 함께 누른다(바닥 줄은 바닥에 붙어 있다) ──
LAT = {}
for k in KEYS:
    pts = [o.matrix_world @ v.co for o in LAT_PARTS[k] for v in o.data.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), 0.0)); hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    pad = 0.012; size = hi - lo + Vector((2 * pad, 2 * pad, pad))
    ld = bpy.data.lattices.new('lat-' + k); ld.points_u = ld.points_v = ld.points_w = 3
    ld.interpolation_type_u = ld.interpolation_type_v = ld.interpolation_type_w = 'KEY_BSPLINE'
    lo_ = bpy.data.objects.new('lat-' + k, ld); col.objects.link(lo_)
    lo_.location = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, size.z / 2)); lo_.scale = size
    for o in LAT_PARTS[k]:
        md = o.modifiers.new('lat', 'LATTICE'); md.object = lo_
    LAT[k] = (lo_, size)


def deform(k, s, lean):
    """s: 높이 비(1 = 가만히). 옆으로는 부피를 지키려 퍼지고, 가운데가 더 불룩하다. lean: 위쪽이 옆으로 밀린 정도(폭에 대한 비)."""
    ld = LAT[k][0].data
    for p in ld.points:
        u, v, w = p.co
        h = w + 0.5
        kk = 0.45 if h < 0.25 else (1.35 if h < 0.75 else 0.85)
        f = 1 + (1 / math.sqrt(s) - 1) * kk
        p.co_deform = (u * f + lean * h * h, v * f, -0.5 + h * s)


def squash(t):
    return 1 - 0.30 * math.exp(-5.2 * t) * math.sin(2 * math.pi * 2.3 * t)


def leaning(t):
    return 0.05 * math.exp(-4.0 * t) * math.sin(2 * math.pi * 1.7 * t)


def smooth01(x):
    x = max(0.0, min(1.0, x)); return x * x * (3 - 2 * x)


SOLIO_Z = solio.location.z
CUSH_TOP = max((cush.matrix_world @ v.co).z for v in cush.data.vertices)   # 방석 윗면 높이: 눌린 비율만큼 솔리오가 따라 내려앉는다


def empty(name, parent=None):
    e = bpy.data.objects.new(name, None); col.objects.link(e)
    if parent: e.parent = parent
    return e


def adopt(objs, parent):
    """부모 빈 물체가 원점에 있을 때 조각을 묶는다(조각의 좌표가 곧 부모 기준 좌표가 된다)."""
    for o in objs: o.parent = parent


def ease(x):
    x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3


def ease_io(x):
    x = max(0.0, min(1.0, x)); return x * x * (3 - 2 * x)


def pop(tau, k=7.0, hz=1.5):
    """0에서 1로 튀어 오르며 한 번 넘쳤다 자리 잡는 크기."""
    if tau <= 0: return 0.0
    return max(0.0, 1 - math.exp(-k * tau) * math.cos(2 * math.pi * hz * tau))


def bounce(tau, a=0.14, k=6.0, hz=2.6):
    """닿는 순간의 눌림(1 = 가만히)."""
    if tau <= 0: return 1.0
    return 1 - a * math.exp(-k * tau) * math.sin(2 * math.pi * hz * tau)


def capsule(a, b, r, name):
    """두 점을 잇는 둥근 막대."""
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=32, location=(a + b) / 2)
    c = bpy.context.active_object; c.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    parts = [c]
    for q in (a, b):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=32, ring_count=16, location=q)
        o = bpy.context.active_object; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); parts.append(o)
    return fuse(parts, name, voxel=r / 4, smooth=(0.5, 3))


SATIN_W = solid('satin-white', '#F4F1EC', rough=0.38, sheen=0.3, coat=0.15)
DARK = solid('dark-dot', '#14110F', rough=0.3, coat=0.4)

# 한국 유학: 비행기를 띄울 빈 물체(받침 자리, 돌림 없음), 태극기, 구름
P0 = ROOT['study'].location.copy()
fly = empty('fly'); fly.location = P0
bpy.context.view_layer.update()
for o in (plane, LAT['study'][0]):
    mw = o.matrix_world.copy(); o.parent = fly; o.matrix_world = mw
NOSE = Vector((math.cos(math.radians(YAW['study'])), math.sin(math.radians(YAW['study'])), 0)); SIDE = Vector((-NOSE.y, NOSE.x, 0))
flag = empty('flag')
pole = fuse([prim('cyl', (0.009, 0.009, 0.176), (0, 0, 0.088)), prim('sphere', (0.017, 0.017, 0.017), (0, 0, 0.179))], 'pole', voxel=0.0011, smooth=(0.5, 4))
pole.data.materials.append(SATIN_W)
cloth = prim('cube', (0.08, 0.005, 0.0533), (0.0445, 0, 0.143), bevel=0.0022); cloth.data.materials.append(SATIN_W)
fm_ = bpy.data.meshes.new('flagface'); X0, X1, Z0, Z1, YF = 0.0062, 0.0828, 0.1173, 0.1687, -0.0027
fm_.from_pydata([(X0, YF, Z0), (X1, YF, Z0), (X1, YF, Z1), (X0, YF, Z1)], [], [(0, 1, 2, 3)])
fuv = fm_.uv_layers.new()
for li, uv in zip(range(4), ((0, 0), (1, 0), (1, 1), (0, 1))): fuv.data[li].uv = uv
face = bpy.data.objects.new('flagface', fm_); col.objects.link(face)
fmat = solid('flag', '#FFFFFF', rough=0.45, emit=('#FFFFFF', 0.0))
if ART and os.path.exists(os.path.join(ART, 'taegukgi.png')):
    tx = fmat.node_tree.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(os.path.join(ART, 'taegukgi.png'))
    fmat.node_tree.links.new(tx.outputs['Color'], principled(fmat).inputs['Base Color'])
    fmat.node_tree.links.new(tx.outputs['Color'], principled(fmat).inputs['Emission Color']); put(principled(fmat), 'Emission Strength', 0.18)
face.data.materials.append(fmat)
adopt([pole, cloth, face], flag)
flag.location = P0 + Vector((0.03, 0.115, 0.0))
FLAG_PARTS = [pole, cloth, face]
CLOUDM = jelly('cloud', 'cloud', '#FFFFFF', '#EEF1F6', '#FFFFFF', 3, 60, 0.0, rest=0.7)
cloud = fuse([prim('sphere', (0.042, 0.032, 0.032), (0, 0, 0.016)), prim('sphere', (0.034, 0.028, 0.03), (-0.022, 0, 0.012)),
              prim('sphere', (0.03, 0.026, 0.026), (0.024, 0, 0.011)), prim('cube', (0.07, 0.026, 0.012), (0, 0, 0.006), bevel=0.005)],
             'cloud', voxel=0.0013, smooth=(0.6, 6))
cloud.data.materials.append(CLOUDM)
cloudr = empty('cloudr'); adopt([cloud], cloudr)

# 광고: 분홍 젤리 캐릭터(점 눈 · 웃는 입 · 짧은 팔), 작은 병, 반짝임 하나
PINK = jelly('char', 'pink', '#FFE5EC', '#FF92AE', '#FFCBD8', 16, 20, 0.0, rest=0.5)
MINT = jelly('prod', 'mint', '#E6FFF6', '#62CFA7', '#C4F2E1', 16, 18, 0.0, rest=0.6)
char = empty('char')
cb = fuse([prim('sphere', (0.066, 0.056, 0.064), (0, 0, 0.032)), prim('sphere', (0.044, 0.04, 0.04), (0, 0, 0.058)),
           prim('cube', (0.05, 0.044, 0.01), (0, 0, 0.005), bevel=0.004)], 'charbody', voxel=0.0012, smooth=(0.6, 8))
cb.data.materials.append(PINK)
ceyes = []
for sx in (-1, 1):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0043, segments=24, ring_count=12, location=(0.0108 * sx, -0.0262, 0.043))
    e = smooth_shade(bpy.context.active_object); e.data.materials.append(DARK); ceyes.append(e)
sm = bpy.data.curves.new('smile', 'CURVE'); sm.dimensions = '3D'; sm.bevel_depth = 0.0011; sm.bevel_resolution = 4
sp = sm.splines.new('POLY'); sp.points.add(4)
for i in range(5):
    th = math.radians(-60 + 30 * i); sp.points[i].co = (0.0062 * math.sin(th), -0.0272, 0.034 - 0.0042 * math.cos(th) + 0.0042, 1)
smo = bpy.data.objects.new('smile', sm); col.objects.link(smo)
dg_ = bpy.context.evaluated_depsgraph_get(); sme = bpy.data.meshes.new_from_object(smo.evaluated_get(dg_)); bpy.data.objects.remove(smo)
smile = bpy.data.objects.new('smile', sme); col.objects.link(smile); smooth_shade(smile); smile.data.materials.append(DARK)
arms = []
for sx in (-1, 1):
    arm = empty('arm%d' % sx); arm.parent = char; arm.location = (0.029 * sx, 0, 0.043)
    am = fuse([prim('sphere', (0.015, 0.014, 0.03), (0, 0, -0.012))], 'armm%d' % sx, voxel=0.001, smooth=(0.5, 3)); am.data.materials.append(PINK)
    am.parent = arm; arm.rotation_euler = (0, math.radians(-30 * sx), 0); arms.append((arm, am))
adopt([cb, smile] + ceyes, char)
CHAR_PARTS = [cb, smile] + ceyes + [am for _, am in arms]
prod = empty('prod')
pm = fuse([prim('cyl', (0.024, 0.024, 0.03), (0, 0, 0.015), bevel=0.007), prim('cyl', (0.013, 0.013, 0.012), (0, 0, 0.034), bevel=0.003)], 'bottle', voxel=0.0009, smooth=(0.5, 4))
pm.data.materials.append(MINT); adopt([pm], prod)
STAR = solid('star', '#FFF6DD', rough=0.3, emit=('#FFF1CC', 6.0))
sv = []
for i in range(8):
    r_ = 0.012 if i % 2 == 0 else 0.0034; th = math.pi / 2 + i * math.pi / 4
    sv.append((r_ * math.cos(th), r_ * math.sin(th)))
smesh = bpy.data.meshes.new('star'); vv = [(x, -0.0012, z) for x, z in sv] + [(x, 0.0012, z) for x, z in sv]
ff = [tuple(range(8))[::-1], tuple(range(8, 16))] + [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)]
smesh.from_pydata(vv, [], ff); smesh.update()
star = bpy.data.objects.new('star', smesh); col.objects.link(star); star.data.materials.append(STAR)
ADS_TOP = ROOT['ads'].matrix_world @ Vector((0.032, 0.0, 0.1323))   # 닫힌 슬레이트 막대 위

# 회사: 머리 위 말풍선(꼬리 끝이 받침점), 입력 중 점 셋, 체크
BUBM = jelly('bubble', 'bubble', '#FFFFFF', '#F4F1EC', '#FFFFFF', 3, 70, 0.0, rest=1.1)
bub = empty('bubble')
bm = fuse([prim('cube', (0.088, 0.028, 0.054), (0.015, 0, 0.046), bevel=0.0145),
           prim('cube', (0.016, 0.02, 0.016), (0.003, 0, 0.014), (0, math.radians(45), 0), bevel=0.004)], 'bubm', voxel=0.0012, smooth=(0.6, 6))
bm.data.materials.append(BUBM)
dots, DOT_AT = [], []
for i in range(3):
    at = Vector((0.015 + 0.016 * (i - 1), -0.0145, 0.045))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.0052, segments=24, ring_count=12, location=at)
    d_ = smooth_shade(bpy.context.active_object); d_.data.materials.append(DARK); dots.append(d_); DOT_AT.append(at)
GREEN = solid('check', '#3FAE62', rough=0.3, coat=0.3, emit=('#3FAE62', 0.35))
ck = capsule((0.015 - 0.012, -0.0142, 0.046), (0.015 - 0.003, -0.0142, 0.0365), 0.0036, 'ck1')
ck2 = capsule((0.015 - 0.003, -0.0142, 0.0365), (0.015 + 0.0155, -0.0142, 0.0575), 0.0036, 'ck2')
for c_ in (ck, ck2): c_.data.materials.append(GREEN)
adopt([bm, ck, ck2] + dots, bub)
bub.location = ROOT['company'].matrix_world @ Vector((0.006, -0.004, 0.163))
BUB_PARTS = [bm] + dots; CHECK = [ck, ck2]
CK_PIV = Vector((0.012, -0.0142, 0.0365))

PROPS = FLAG_PARTS + [cloud] + CHAR_PARTS + [pm, star] + BUB_PARTS + CHECK
EYE_REST = (1, 1, 0.6)
AI_RGB = principled(MILK).inputs['Base Color']; AI_EM = principled(MILK).inputs['Emission Strength']


def hide(objs, h):
    for o in objs: o.hide_render = h


def pose(k, f):
    """k 사업의 f번째 프레임(0 = 가만히 · 꺼짐, 끝 = 제 일을 마치고 켜진 채 멈춤). 다른 사업은 가만히 · 꺼짐."""
    for kk in KEYS:
        deform(kk, 1.0, 0.0)
        for inp, off, on in GLOW[kk]: inp.default_value = off
    EXTRA['bar'].rotation_euler = (0, OPEN, 0); solio.location.z = SOLIO_Z; solio.rotation_euler = (0, 0, 0)
    for e in EXTRA['eyes']: e.scale = EYE_REST
    fly.matrix_basis = Matrix.Translation(P0); hide(PROPS, True)
    DON.outputs[0].default_value = 0.0; ai.matrix_basis = Matrix.Identity(4); AI_RGB.default_value = lin('#FFFBF4')
    if k is None: return
    t = f / FPS
    g = smooth01(f / 7)
    for inp, off, on in GLOW[k]: inp.default_value = off + (on - off) * g
    s = squash(t) if t < 2.2 else 1.0; ln = leaning(t) if t < 2.2 else 0.0

    if k == 'study':
        # 웅크렸다 떠오르고(0.25~0.85), 구름 위를 날다(0.85~1.9), 태극기 앞에 내려앉는다(1.9~2.4)
        cruise = lambda tt: 0.056 + 0.005 * math.sin(2 * math.pi * 1.1 * (tt - 0.85))
        if t < 0.25: z, pitch = 0.0, 0.0
        elif t < 0.85: u = (t - 0.25) / 0.6; z, pitch = 0.056 * ease(u), math.radians(13) * math.sin(math.pi * u)
        elif t < 1.9: z, pitch = cruise(t), 0.0
        else: u = min(1.0, (t - 1.9) / 0.5); z, pitch = cruise(1.9) * (1 - ease_io(u)), math.radians(7) * math.sin(math.pi * u)
        bank = math.radians(5) * math.sin(2 * math.pi * 0.9 * (t - 0.85)) * (1 - ease_io((t - 1.6) / 0.6)) if t > 0.85 else 0.0
        fly.matrix_basis = Matrix.Translation(P0 + Vector((0, 0, z))) @ Matrix.Rotation(pitch, 4, -SIDE) @ Matrix.Rotation(bank, 4, NOSE)
        deform('study', (s if t < 0.85 else 1.0) * bounce(t - 2.4), ln if t < 0.85 else 0.0)
        if 0.75 < t < 2.1:
            u = (t - 0.75) / 1.35; sc = max(0.0, min(1.0, (t - 0.75) / 0.25, (2.1 - t) / 0.25))
            cloudr.location = P0 + Vector((0.1 - 0.2 * u, -0.004, 0.012)); cloudr.scale = (sc, sc, sc); hide([cloud], sc <= 0.01)
        fs = pop(t - 1.6, 6.5, 1.3)
        if fs > 0.005:
            hide(FLAG_PARTS, False); fs *= 1.18; flag.scale = (fs, fs, fs * bounce(t - 1.6, 0.1, 5, 2.2))
            w = max(0.0, t - 1.9)
            flag.rotation_euler = (0, math.radians(4) * math.exp(-4 * w) * math.sin(2 * math.pi * 1.6 * w), 0)
    else:
        deform(k, s, ln)

    if k == 'ai':
        # 화면이 켜지고(0.2~0.5) AI 글자는 왼쪽 위로 물러나 앉는다(0.15~0.5). 화면 속 강의는 장면그림.py의 프레임
        DON.outputs[0].default_value = ease((t - 0.2) / 0.3)
        e_ = ease_io((t - 0.15) / 0.35); sc = 1 - 0.7 * e_
        c = AI_C0.lerp(AI_C1, e_)
        ai.matrix_basis = mt @ Matrix.Translation(c) @ Matrix.Scale(sc, 4) @ Matrix.Translation(-AI_C0) @ mt.inverted()
        AI_RGB.default_value = tuple(a * (1 - e_) + b * e_ for a, b in zip(lin('#FFFBF4'), lin('#3E6B33')))
        AI_EM.default_value *= (1 - e_)
        if ART:
            DIMG.image = bpy.data.images.load(os.path.join(ART, 'screen', 'f_%03d.png' % min(f, N - 1)), check_existing=True)

    if k == 'ads':
        # 딱 닫히고(0~0.1) 닫힌 채 작게 튄다. 캐릭터가 위에 뿅(0.42~), 팔을 들어 병을 보이고(0.85~1.2), 좌우로 흔들며 자랑(1.25~2.45)
        if t < 0.1: c = (t / 0.1) ** 2
        else: c = 1 - 0.12 * math.exp(-8 * (t - 0.1)) * abs(math.sin(2 * math.pi * 3 * (t - 0.1)))
        EXTRA['bar'].rotation_euler = (0, OPEN * (1 - c), 0)
        cs = pop(t - 0.42, 7.0, 1.6)
        if cs > 0.005:
            hide(CHAR_PARTS, False)
            sway = math.radians(8) * math.sin(2 * math.pi * 1.0 * (t - 1.25)) * (1 - ease_io((t - 2.05) / 0.4)) if t > 1.25 else 0.0
            char.location = ADS_TOP; char.rotation_euler = (0, sway, math.radians(YAW['ads']))
            char.scale = (cs, cs, cs * bounce(t - 0.42, 0.16, 6, 2.4))
            up = ease((t - 0.85) / 0.32) if t > 0.85 else 0.0
            arms[1][0].rotation_euler = (0, math.radians(-30 - 125 * up), 0)
            arms[0][0].rotation_euler = (0, math.radians(30 + 8 * math.sin(2 * math.pi * 1.0 * max(0.0, t - 1.25))), 0)
            bpy.context.view_layer.update()
            tip = arms[1][1].matrix_world @ Vector((0, 0, -0.03))
            ps = pop(t - 0.95, 7.5, 1.6)
            if ps > 0.005:
                hide([pm], False); prod.location = tip + Vector((0, 0, 0.002)); prod.scale = (ps, ps, ps); prod.rotation_euler = (0, sway * 0.6, math.radians(YAW['ads']))
            if 1.55 < t < 2.15:
                u = (t - 1.55) / 0.6; ss_ = math.sin(math.pi * u)
                hide([star], False); star.location = tip + Vector((0.02, -0.012, 0.026)); star.scale = (ss_, ss_, ss_); star.rotation_euler = (0, math.radians(25 * u), 0)

    if k == 'company':
        # 통 튀고(0~0.6), 말풍선이 뜨고(0.5~), 점 셋이 차례로 오르내리다(0.85~1.7) 체크로(1.85~), 끝에 한 번 더 뛴다(2.15~)
        cs_ = s * bounce(t - 2.15, 0.12, 6, 2.6)
        deform('company', cs_, ln)
        solio.location.z = SOLIO_Z + (cs_ - 1) * CUSH_TOP
        nod = math.radians(5) * abs(math.sin(2 * math.pi * 2.2 * (t - 0.85))) if 0.85 < t < 1.75 else 0.0
        solio.rotation_euler = (-nod, 0, 0)
        for (a_, b_) in ((0.04, 0.22), (2.2, 2.36)):
            if a_ < t < b_:
                bb = math.sin(math.pi * (t - a_) / (b_ - a_))
                for e in EXTRA['eyes']: e.scale = (1, max(0.12, 1 - 0.9 * bb), 0.6)
        bs = pop(t - 0.5, 7.0, 1.5)
        if bs > 0.005:
            hide([bm], False); bub.scale = (bs, bs, bs)
            ds = (1.0 - ease((t - 1.7) / 0.15)) if t > 1.7 else (min(1.0, (t - 0.7) / 0.12) if t > 0.7 else 0.0)
            for i, d_ in enumerate(dots):
                if ds > 0.01:
                    hide([d_], False); d_.scale = (ds, ds, ds)
                    hop = 0.0042 * max(0.0, math.sin(2 * math.pi * 2.4 * (t - 0.85 - 0.11 * i))) if 0.85 < t < 1.7 else 0.0
                    d_.location = DOT_AT[i] + Vector((0, 0, hop))
            ks = pop(t - 1.85, 8.0, 1.6)
            if ks > 0.005:
                hide(CHECK, False)
                for c_ in CHECK:
                    c_.scale = (ks, ks, ks); c_.location = CK_PIV * (1 - ks)


# ── 바닥: 묻기 창의 검정에 녹는 어두운 윤 나는 면 ──
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
floor = bpy.context.active_object; floor.name = 'floor'
fm = solid('floor', '#0B0B0D', rough=0.5); fnt = fm.node_tree
fb = principled(fm); put(fb, 'Specular IOR Level', 0.35)
fo = next(n for n in fnt.nodes if n.type == 'OUTPUT_MATERIAL')
fco = fnt.nodes.new('ShaderNodeTexCoord'); fmp = fnt.nodes.new('ShaderNodeMapping')
fmp.inputs['Scale'].default_value = (1 / 0.62, 1 / 0.34, 1)   # 오브제 줄을 둘러싼 둥근 판 밖에서는 검정으로 녹는다
fgr = fnt.nodes.new('ShaderNodeTexGradient'); fgr.gradient_type = 'SPHERICAL'
fbk = fnt.nodes.new('ShaderNodeEmission'); put(fbk, 'Strength', 0.0)
fmx = fnt.nodes.new('ShaderNodeMixShader')
fnt.links.new(fco.outputs['Object'], fmp.inputs['Vector']); fnt.links.new(fmp.outputs['Vector'], fgr.inputs['Vector'])
fnt.links.new(fgr.outputs['Fac'], fmx.inputs['Fac']); fnt.links.new(fbk.outputs[0], fmx.inputs[1]); fnt.links.new(fb.outputs[0], fmx.inputs[2])
fnt.links.new(fmx.outputs[0], fo.inputs['Surface'])
floor.data.materials.append(fm)

# ── 빛: 왼쪽 위 큰 주광, 뒤에서 젤리를 비추는 역광, 위의 작은 윗빛, 오른쪽 앞의 약한 보조광 ──
def area(name, loc, size, power, color=(1, 1, 1), aim=(0, 0, 0.06), shape='DISK', size_y=None, glossy=True, shadow=True):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = shape; d.size = size; d.energy = power; d.color = color
    if size_y is not None: d.size_y = size_y
    if not shadow:
        try: d.use_shadow = False
        except Exception: pass
    o = bpy.data.objects.new(name, d); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if not glossy: o.visible_glossy = False
    return o


area('key', (-0.95, -1.05, 1.25), 0.9, 34, (1.0, 0.965, 0.92))
area('back', (0.0, 0.85, 0.62), 1.6, 70, (1.0, 0.98, 0.95), shape='RECTANGLE', size_y=0.35, glossy=False)
area('top', (0.1, -0.15, 1.3), 0.5, 9, (1.0, 1.0, 1.0))
area('fill', (0.95, -1.15, 0.35), 1.2, 5, (0.92, 0.95, 1.0), shadow=False)
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (1, 1, 1, 1); bg.inputs['Strength'].default_value = 0.0

# ── 카메라: 멀리서 긴 초점으로 조금 내려다본다 ──
AIM = Vector((0.0, 0.0, 0.062)); DIST = 2.32; ELEV = math.radians(19)
cd = bpy.data.cameras.new('cam'); cd.lens = 85; cd.sensor_width = 36
cam = bpy.data.objects.new('cam', cd); col.objects.link(cam); scene.camera = cam
cam.location = AIM + Vector((0.0, -DIST * math.cos(ELEV), DIST * math.sin(ELEV)))
cam.rotation_euler = (AIM - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.dof.use_dof = True; cd.dof.focus_distance = DIST; cd.dof.aperture_fstop = 14.0

# ── 굽기 설정 ──
r = scene.render; r.engine = 'CYCLES'
r.resolution_x = W; r.resolution_y = H; r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.film_transparent = False
r.use_persistent_data = True
scene.display_settings.display_device = 'sRGB'
try: scene.view_settings.view_transform = VIEW
except Exception as e: print('보기 변환 실패', e)
scene.view_settings.exposure = float(os.environ.get('JELLY_EXPOSURE', '0.45'))
c = scene.cycles; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.01
c.max_bounces = 24; c.transmission_bounces = 16; c.volume_bounces = 2; c.glossy_bounces = 6; c.diffuse_bounces = 3; c.transparent_max_bounces = 8
c.caustics_reflective = False; c.caustics_refractive = False; c.blur_glossy = 1.0; c.use_denoising = True; c.seed = 7
dev = 'CPU'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
        try:
            prefs.compute_device_type = backend
            (prefs.refresh_devices if hasattr(prefs, 'refresh_devices') else prefs.get_devices)()
            found = False
            for d in prefs.devices:
                d.use = d.type == backend; found = found or d.use
            if found: dev = backend; break
        except Exception: pass
except Exception as e: print('장치 고르기 실패', e)
c.device = 'CPU' if dev == 'CPU' else 'GPU'
try: c.denoiser = 'OPTIX' if dev == 'OPTIX' else 'OPENIMAGEDENOISE'
except Exception: pass
print('장치', dev, '· 샘플', SPP, '·', W, 'x', H, '· 보기', VIEW)


def layout():
    """오브제 자리(누르는 칸)와 칸 경계를 그림 비율로 적는다. y는 위에서부터."""
    bpy.context.view_layer.update()
    objs = {}
    for k in KEYS:
        pts = [o.matrix_world @ v.co for o in LAT_PARTS[k] for v in o.data.vertices]
        if k == 'company': pts += [sb.matrix_world @ v.co for v in sb.data.vertices]
        uv = [world_to_camera_view(scene, cam, p) for p in pts]
        objs[k] = [min(q.x for q in uv), 1 - max(q.y for q in uv), max(q.x for q in uv), 1 - min(q.y for q in uv)]
    cx = [(objs[k][0] + objs[k][2]) / 2 for k in KEYS]
    cuts = [0.0] + [(objs[KEYS[i]][2] + objs[KEYS[i + 1]][0]) / 2 for i in range(3)] + [1.0]
    cols = [[cuts[i], cuts[i + 1]] for i in range(4)]
    clip = {}
    for i, k in enumerate(KEYS):
        x0, y0, x1, y1 = objs[k]; m = 0.07 * (x1 - x0)
        clip[k] = [max(0.0, min(cols[i][0], x0 - m) - 0.02), min(1.0, max(cols[i][1], x1 + m) + 0.02)]
    return {'w': W, 'h': H, 'obj': objs, 'cx': cx, 'cols': cols, 'clip': clip}


if MODE == 'base':
    pose(None, 0)
    json.dump(layout(), open(os.path.join(OUT, 'layout.json'), 'w'), indent=1)
    r.filepath = os.path.join(OUT, 'base.png'); bpy.ops.render.render(write_still=True)
elif MODE == 'lit':
    pose(None, 0)
    for k in KEYS:
        deform(k, 1.0, 0.0)
        for inp, off, on in GLOW[k]: inp.default_value = on
    r.filepath = os.path.join(OUT, 'lit.png'); bpy.ops.render.render(write_still=True)
elif MODE == 'clip':
    L = layout(); x0, x1 = L['clip'][KEY]
    r.use_border = True; r.use_crop_to_border = False
    r.border_min_x = x0; r.border_max_x = x1; r.border_min_y = 0.0; r.border_max_y = 1.0
    only = [int(a) for a in os.environ.get('JELLY_FRAMES', '').split(',') if a] or range(N)
    for f in only:
        pose(KEY, f)
        r.filepath = os.path.join(OUT, '%s_%03d.png' % (KEY, f)); bpy.ops.render.render(write_still=True)
print('끝', MODE)
