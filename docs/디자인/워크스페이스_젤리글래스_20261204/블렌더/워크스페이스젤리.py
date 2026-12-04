# 워크스페이스 첫 화면 아래의 방 여섯 칸을 말랑한 젤리 오브제로 굽는다(12-04). 노란 바탕(#FED027) 위에 얹는다.
#
# 원천은 11-30 유호님이 승인하신 synk.im 홈 젤리 오브제 넷이다
# (docs/디자인/synk.im_줄이기_20261125/질문창_20261126/젤리오브제/블렌더/젤리오브제.py, 원천은 고치지 않는다).
# 그 넷의 모양과 움직임은 그대로 옮기고 속 색만 방에 맞춘다. 새로 둘을 같은 재질 · 굵기 · 크기감으로 더한다.
#   lab    LAB 한국어 교실   코랄 젤리 말풍선(아래 왼쪽에 짧은 꼬리), 앞면에 우윳빛 입체 「가」(새로 만듦)
#                            누르면 말풍선이 한 번 출렁이고 「가」가 톡 튀어 올랐다 제자리에 앉는다.
#   shift  SHIFT AI 강의실   청금석 젤리 노트북(원천의 AI 강의). 화면이 켜지고 AI 글자가 왼쪽 위로 물러나 앉는다.
#   pulse  PULSE 영상 스튜디오 베리 젤리 슬레이트(원천의 광고). 딱 닫히면 분홍 젤리 캐릭터가 병을 들어 보인다.
#   path   PATH 유학 상담실  세이지 젤리 비행기(원천의 한국 유학). 구름 위를 날다 태극기 앞에 내려앉는다.
#   lounge 라운지 · 메신저   우윳빛 방석 위의 솔리오(원천의 회사)와 오른쪽 위의 우윳빛 말풍선. 쉬는 모습부터 말풍선에 입력 점 셋이 멈춰 있다.
#                            누르면 방석이 통 튀고 점 셋이 차례로 한 번 오르내리다 체크로 바뀐다(끝 모습은 원천과 같다).
#   desk   제작 책상         라일락 젤리 사진 타일(앞면에 둥근 산)과 타일 오른쪽 앞에 비스듬히 기대 선 젤리 연필(새로 만듦).
#                            연필은 한 단 진한 라일락 몸통, 우윳빛으로 깎은 끝, 둥근 보라 심이다. 쉬는 모습에는 해가 없다.
#                            누르면 타일이 한 번 출렁이고 연필이 들려 타일 오른쪽 위에 짧은 호를 그으면, 그 자리에서 해가 톡 솟아
#                            출렁이다 앉는다. 연필은 제자리로 돌아가 다시 기댄다.
# 누르면 2.8초(84프레임) 동안 한 번 하고 끝 모습에서 멈춘다. 평소에는 움직이지 않는다. 그동안 속에서 빛이 차오른다.
#
# 오브제마다 따로 굽는다(한 장에 하나, 가운데). 카메라는 원천과 같은 고도 19° · 85mm · 거리 2.32m로 그 오브제를 본다.
# 판은 가로 520 × 세로 600px, 크기감은 원천 판(가로 1600px)과 같다. 바탕은 투명이고 바닥은 그림자만 남긴다.
# 세계 빛은 노란 방처럼 약한 #FED027이라 굴절 가장자리에 노랑이 비친다. 젤리 너머로 비치는 바닥은 따뜻한 흰색이다(아래 바닥 절).
# 12-04 밤에 빛과 재질을 새로 했다. 노란 바탕에서 색이 회색빛으로 죽고 앞면이 종이처럼 납작해 보여, 보기 변환을 제품 사진용으로 바꾸고
# 앞면이 위에서 아래로 빛을 비추게 했다. 모양과 움직임은 승인받은 그대로다.
#
#   blender -b --factory-startup -P 워크스페이스젤리.py -- <나갈 폴더> <measure|still|clip> <SUIT-ExtraBold.otf> [샘플=256] [id,id…]
#   measure: 오브제마다 쉬는 모습과 84프레임 전체가 판에서 차지하는 자리(px)를 measure.json에 적는다(굽지 않는다).
#            desk는 연필이 타일 앞면과 바닥까지 남긴 가장 짧은 거리(mm)도 적는다(0 아래면 파고든다)
#   still  : <id>-rest.png(0프레임 · 쉬는 모습) · <id>-end.png(83프레임 · 끝 모습)
#   clip   : <id>/f_000.png … f_083.png
#   JELLY_ART: 원천 장면그림.py가 만든 폴더(태극기 · AI 화면 프레임), JELLY_N: 프레임 수(기본 84 = 2.8초),
#   JELLY_FRAMES: clip에서 굽을 프레임만(쉼표), JELLY_SIZE: 판 크기(기본 520x600), JELLY_WORLD: 세계 빛 세기(기본 0.3),
#   JELLY_FLOOR: 젤리 너머로 비치는 바닥 색(기본 #FFF6E3), JELLY_EXPOSURE: 노출(기본 0.1), JELLY_BASE_ROW: 받침 줄(기본 470px)
# 굽은 PNG는 같은 폴더의 젤리다듬기.py가 그림자 색을 고쳐 webp · webm으로 묶는다.
import bpy, math, os, sys, json
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(argv[0]); MODE = argv[1]; FONT = argv[2]
SPP = int(argv[3]) if len(argv) > 3 else 256
KEYS = ['lab', 'shift', 'pulse', 'path', 'lounge', 'desk']
ONLY = [k for k in argv[4].split(',') if k] if len(argv) > 4 and argv[4] else KEYS
VIEW = os.environ.get('JELLY_VIEW', 'Khronos PBR Neutral')
N, FPS = int(os.environ.get('JELLY_N', '84')), 30
ART = os.environ.get('JELLY_ART', '')   # 장면그림.py가 만든 폴더(taegukgi.png · screen/)
W, H = [int(v) for v in os.environ.get('JELLY_SIZE', '520x600').lower().split('x')]
PXMM = 1600 / 36.0                      # 원천 판(가로 1600px에 감지기 36mm)과 같은 크기감
BASE_ROW = float(os.environ.get('JELLY_BASE_ROW', '470'))   # 오브제 받침 가운데(바닥의 원점)가 놓일 줄(위에서 px)
WORLD = float(os.environ.get('JELLY_WORLD', '0.3'))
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


GLOW = {}   # 방 → [(입력, 꺼진 값, 켜진 값)]


def flow(nt, low, high):
    """오브제의 아래에서 위로 흐르는 두 색."""
    tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); rp = nt.nodes.new('ShaderNodeValToRGB')
    rp.color_ramp.interpolation = 'EASE'
    rp.color_ramp.elements[0].position = 0.05; rp.color_ramp.elements[0].color = lin(low)
    rp.color_ramp.elements[1].position = 0.95; rp.color_ramp.elements[1].color = lin(high)
    nt.links.new(tc.outputs['Generated'], sx.inputs['Vector']); nt.links.new(sx.outputs['Z'], rp.inputs['Fac'])
    return rp.outputs['Color']


PUFF = 0.05   # 납작한 앞면이 살짝 부푼 듯 빛을 받는 정도(m). 모양은 그대로고 빛을 받는 방향만 굽는다


def puffed(nt, b):
    """가운데가 볼록한 결. 판판한 앞면은 한 색으로 죽어 플라스틱처럼 보였다(12-04 카본)."""
    tc = nt.nodes.new('ShaderNodeTexCoord'); sx = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs['Vector'])
    sq = []
    for ax in 'XZ':
        a = nt.nodes.new('ShaderNodeMath'); a.operation = 'SUBTRACT'; a.inputs[1].default_value = 0.5; nt.links.new(sx.outputs[ax], a.inputs[0])
        q = nt.nodes.new('ShaderNodeMath'); q.operation = 'MULTIPLY'; nt.links.new(a.outputs[0], q.inputs[0]); nt.links.new(a.outputs[0], q.inputs[1]); sq.append(q)
    h = nt.nodes.new('ShaderNodeMath'); h.operation = 'ADD'; nt.links.new(sq[0].outputs[0], h.inputs[0]); nt.links.new(sq[1].outputs[0], h.inputs[1])
    bp = nt.nodes.new('ShaderNodeBump'); bp.invert = True; bp.inputs['Strength'].default_value = 1.0; bp.inputs['Distance'].default_value = PUFF
    nt.links.new(h.outputs[0], bp.inputs['Height'])
    for k in ('Normal', 'Coat Normal'):
        if b.inputs.get(k) is not None: nt.links.new(bp.outputs['Normal'], b.inputs[k])


def jelly(key, name, tint, absorb, scatter, da, ds, glow, stripe=None, rest=0.0, emit=None, see=None, inner=None, skin=None, puff=True):
    """젤리: 겉은 매끈한 투과 막, 속은 색을 머금는 부피(흡수 + 약한 산란 + 켜질 때 빛).
    see=(비친 색, 두께 m): 그 두께를 지나온 빛이 그 색이 되도록 흡수를 맞춘다. inner=(위, 아래): 속 빛의 두 색. skin=(위, 아래): 겉 막의 두 색.
    puff=False: 이미 둥근 몸(비행기, 방석, 연필). 결을 굽히면 굴절이 거칠게 깨졌다(12-04 시험)."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = principled(m)
    put(b, 'Base Color', lin(tint)); put(b, 'Roughness', 0.04); put(b, 'IOR', 1.36)
    put(b, 'Transmission Weight', 1.0); put(b, 'Coat Weight', 0.5); put(b, 'Coat Roughness', 0.03)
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
    ac = lin(absorb)
    if see:
        ab = [-math.log(max(0.004, min(0.998, c))) / see[1] for c in lin(see[0])[:3]]
        da = max(ab) * 1.02; ac = tuple(1 - x / da for x in ab) + (1.0,)
    va = nt.nodes.new('ShaderNodeVolumeAbsorption'); put(va, 'Color', ac); put(va, 'Density', da)
    vs = nt.nodes.new('ShaderNodeVolumeScatter'); put(vs, 'Color', lin(scatter)); put(vs, 'Density', ds); put(vs, 'Anisotropy', 0.3)
    ve = nt.nodes.new('ShaderNodeEmission'); put(ve, 'Color', lin(emit or scatter)); put(ve, 'Strength', rest)
    a1 = nt.nodes.new('ShaderNodeAddShader'); a2 = nt.nodes.new('ShaderNodeAddShader')
    nt.links.new(va.outputs[0], a1.inputs[0]); nt.links.new(vs.outputs[0], a1.inputs[1])
    nt.links.new(a1.outputs[0], a2.inputs[0]); nt.links.new(ve.outputs[0], a2.inputs[1])
    nt.links.new(a2.outputs[0], out.inputs['Volume'])
    GLOW.setdefault(key, []).append((ve.inputs['Strength'], rest, glow))
    if inner: nt.links.new(flow(nt, inner[1], inner[0]), ve.inputs['Color'])
    if skin and not stripe: nt.links.new(flow(nt, skin[1], skin[0]), b.inputs['Base Color'])
    if puff: puffed(nt, b)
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


def slab(outline, depth, r, name, voxel=0.0019, smooth=(0.6, 8)):
    """(x, z) 닫힌 윤곽을 앞뒤(y)로 depth 두께의 둥근 판으로 짓는다. 앞에서 본 테두리가 곧 윤곽이고, 앞뒤 가장자리는 반지름 r로 둥글다."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = max(0.0, depth / 2 - r); cu.bevel_depth = r; cu.bevel_resolution = 8; cu.offset = -r
    sp = cu.splines.new('POLY'); sp.points.add(len(outline) - 1)
    for i, (x, z) in enumerate(outline): sp.points[i].co = (x, z, 0, 1)
    sp.use_cyclic_u = True
    t = bpy.data.objects.new(name + '.c', cu); col.objects.link(t)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(t.evaluated_get(dg)); bpy.data.objects.remove(t)
    me.transform(Matrix.Rotation(math.radians(90), 4, 'X'))   # 곡선의 (x, y) 면을 (x, z) 면으로 세운다(앞면은 -y)
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return fuse([o], name, voxel=voxel, smooth=smooth)


def arcs(corners, n=14):
    """[(가운데 x, 가운데 z, 반지름, 시작 각, 끝 각)] 모서리 호를 차례로 잇는 점들."""
    pts = []
    for cx, cz, rc, a0, a1 in corners:
        for i in range(n + 1):
            a = math.radians(a0 + (a1 - a0) * i / n); pts.append((cx + rc * math.cos(a), cz + rc * math.sin(a)))
    return pts


def place(objs, root):
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = root; o.matrix_world = mw


FONTOBJ = None
if FONT and os.path.exists(FONT):
    try: FONTOBJ = bpy.data.fonts.load(FONT)
    except Exception as e: print('글꼴 못 읽음', e)

# ── 재질: 젤리 속 색조는 회사 색을 맑고 깊게 ──
# see는 두께를 지나온 빛의 색이다. 회사 색을 그대로 두면 여러 번 튕기며 탁해지므로 조금 맑게 둔다.
# 속 빛과 겉 막은 위가 밝고 아래가 깊게 흐른다. 한 색으로 채우면 앞면이 종이처럼 납작했다(12-04 카본 뒤).
M = {
    'lab': jelly('lab', 'coral', '#FFE6E0', '#FFFFFF', '#FFBBA8', 0, 12, 5.0, rest=1.2, see=('#FF7058', 0.05), inner=('#FFA27E', '#F2564A'), skin=('#FFEFE6', '#FFD3C6')),
    'shift': jelly('shift', 'lapis', '#E6EEFF', '#FFFFFF', '#AFC8FF', 0, 12, 14.0, rest=1.1, see=('#4674DA', 0.05), inner=('#86BCFF', '#3C66DC'), skin=('#EEF6FF', '#D0E0FF')),
    'pulse': jelly('pulse', 'berry', '#FFE4F2', '#FFFFFF', '#E391C8', 0, 10, 14.0, rest=0.9, see=('#9A2C6C', 0.05), inner=('#DE5F9E', '#7E1F52'), skin=('#FFECF5', '#F2C0DA')),
    'pulse_bar': jelly('pulse', 'berry-bar', '#FFFFFF', '#FFFFFF', '#FFF0F7', 0, 22, 9.0, stripe=('#FFFFFF', '#B8337A', 0.032), rest=0.6, emit='#F06AA8', see=('#FAD2E6', 0.045), puff=False),
    'path': jelly('path', 'sage', '#E6F0EA', '#FFFFFF', '#B2D4BA', 0, 10, 14.0, rest=2.4, see=('#55906C', 0.06), inner=('#86BE96', '#356B48'), skin=('#F0F8F2', '#CFE4D5'), puff=False),
    'lounge': jelly('lounge', 'milk', '#FFF6E8', '#FFFFFF', '#FFFDF9', 0, 45, 60.0, rest=20.0, see=('#FFF4E6', 0.06), inner=('#FFF8EE', '#FFE7CB'), skin=('#FFFFFF', '#FFF4E4'), puff=False),
    'desk': jelly('desk', 'lilac', '#F2EDFF', '#FFFFFF', '#DCCEFF', 0, 14, 13.0, rest=1.1, see=('#957CE8', 0.05), inner=('#C9B6FF', '#8468E2'), skin=('#F7F3FF', '#DFD4FF')),
    # 연필 몸통은 타일 두께의 절반쯤이라 얇은 두께에서도 한 단 진하게
    'desk_pen': jelly('desk', 'lilac-pen', '#F4E8FF', '#FFFFFF', '#CDB4FF', 0, 20, 13.0, rest=1.0, see=('#7F58D8', 0.022), inner=('#C2A4FF', '#8A5CE6'), puff=False),
}
# 우윳빛 글자와 무늬는 쉬는 동안에도 흰빛을 조금 낸다(0.25에서는 노란 방에서 회백색이었다, 12-04 카본 뒤)
MILK_ON = 0.5
MILK = solid('milk-solid', '#FFFFFF', rough=0.32, sss=0.25, coat=0.2, emit=('#FFFFFF', MILK_ON))
MILK2 = solid('milk-solid2', '#FFFFFF', rough=0.32, sss=0.25, coat=0.2, emit=('#FFFFFF', MILK_ON))
MILK3 = solid('milk-solid3', '#FFFFFF', rough=0.32, sss=0.25, coat=0.2, emit=('#FFFFFF', MILK_ON))   # 「가」
MILK4 = solid('milk-solid4', '#FFFFFF', rough=0.32, sss=0.25, coat=0.2, emit=('#FFFFFF', MILK_ON))   # 산
SUNM = solid('sun', '#FFFAF0', rough=0.3, sss=0.25, coat=0.25, emit=('#FFF2D6', 0.3))             # 해 · 연필이 긋는 획
LEAD = solid('lead', '#5D45C4', rough=0.3, coat=0.35, emit=('#7A60E6', 0.25))                     # 연필 심
SOLIO = solid('solio', '#17120F', rough=0.55, sheen=0.12); put(principled(SOLIO), 'Specular IOR Level', 0.06)   # 새틴 검정이 정본이라 밝아진 방이 윗면을 회색으로 띄우지 않게
EYE = solid('eye', '#FFFFFF', rough=0.3, emit=('#FFF6EA', 5.0))
GLOW.setdefault('shift', []).append((principled(MILK).inputs['Emission Strength'], MILK_ON, 2.2))
GLOW.setdefault('pulse', []).append((principled(MILK2).inputs['Emission Strength'], MILK_ON, 1.2))
GLOW.setdefault('lounge', []).append((principled(EYE).inputs['Emission Strength'], 5.0, 9.0))
GLOW.setdefault('lab', []).append((principled(MILK3).inputs['Emission Strength'], MILK_ON, 1.2))
GLOW.setdefault('desk', []).append((principled(MILK4).inputs['Emission Strength'], MILK_ON, 0.9))
SUN_EM = principled(SUNM).inputs['Emission Strength']; SUN_OFF, SUN_ON = 0.3, 1.8

YAW = {'lab': 10, 'shift': 14, 'pulse': -12, 'path': 243, 'lounge': 0, 'desk': -10}
ROOT, LAT_PARTS, EXTRA = {}, {}, {}

# ── PATH 유학 상담실: 장난감처럼 통통한 비행기(창문 없음) — 원천 그대로 ──
SW = math.radians(14)   # 날개를 뒤로 젖힌 각
p = [prim('sphere', (0.2, 0.078, 0.082), (0, 0, 0.044)),
     prim('sphere', (0.12, 0.05, 0.058), (-0.072, 0, 0.056)),
     prim('cube', (0.074, 0.13, 0.024), (-0.004, 0.062, 0.04), (0, 0, SW), bevel=0.011),
     prim('cube', (0.074, 0.13, 0.024), (-0.004, -0.062, 0.04), (0, 0, -SW), bevel=0.011),
     prim('cube', (0.05, 0.02, 0.062), (-0.1, 0, 0.096), (0, math.radians(-24), 0), bevel=0.009),
     prim('cube', (0.04, 0.1, 0.016), (-0.104, 0, 0.066), bevel=0.007)]
plane = fuse(p, 'plane', voxel=0.0018, smooth=(0.6, 9)); plane.data.materials.append(M['path'])
plane.data.transform(Matrix.Rotation(math.radians(7), 4, 'Y'))   # 코를 조금 든다
LAT_PARTS['path'] = [plane]

# ── SHIFT AI 강의실: 두툼한 노트북, 화면에 AI — 원천 그대로 ──
TILT = math.radians(-16); HINGE = Vector((0, 0.006, 0.026))
mt = Matrix.Translation(HINGE) @ Matrix.Rotation(TILT, 4, 'X') @ Matrix.Translation(-HINGE)
base = prim('cube', (0.156, 0.104, 0.026), (0, -0.046, 0.013), bevel=0.009)
scr = prim('cube', (0.156, 0.024, 0.116), (0, 0.0, 0.026 + 0.056), bevel=0.0095)
scr.data.transform(mt)
lap = fuse([base, scr], 'laptop'); lap.data.materials.append(M['shift'])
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
LAT_PARTS['shift'] = [lap, ai, disp]

# ── PULSE 영상 스튜디오: 슬레이트(빗금 막대가 왼쪽 끝을 축으로 열려 있다), 몸에 재생 삼각형 — 원천 그대로 ──
body = prim('cube', (0.152, 0.044, 0.104), (0, 0, 0.052), bevel=0.012)
body = fuse([body], 'slate'); body.data.materials.append(M['pulse'])
tri = prism(0.027, 0.009, Matrix.Translation((0.006, -0.0245, 0.05)), 0.0055, 'play'); tri.data.materials.append(MILK2)
bar = prim('cube', (0.152, 0.044, 0.027), (0.076, 0, 0.0135), bevel=0.009)   # 메시는 경첩(왼쪽 아래 모서리) 기준
bar = fuse([bar], 'bar', voxel=0.0018, smooth=(0.6, 6)); bar.data.materials.append(M['pulse_bar'])
bar.location = (-0.076, 0, 0.1055); OPEN = math.radians(-17); bar.rotation_euler = (0, OPEN, 0)
bar.visible_glossy = False   # 열린 막대가 몸 윗면에 거친 띠로 비쳤다
LAT_PARTS['pulse'] = [body, tri, bar]; EXTRA['bar'] = bar

# ── 라운지 · 메신저: 우윳빛 젤리 방석 위의 솔리오(새틴 검정, 작은 점 눈 둘) — 원천 그대로 ──
cush = prim('cyl', (0.164, 0.164, 0.044), (0, 0, 0.022), bevel=0.019)
cush = fuse([cush], 'cushion'); cush.data.materials.append(M['lounge'])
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
LAT_PARTS['lounge'] = [cush]; EXTRA['solio'] = solio; EXTRA['eyes'] = eyes

# ── LAB 한국어 교실(새로): 둥근 네모 말풍선, 아래 왼쪽에 짧은 꼬리. 앞면에 우윳빛 입체 「가」 ──
# 크기 · 굵기는 슬레이트(가로 0.152 · 두께 0.044 · 높이 0.104 + 막대)와 같은 크기감, 가장자리 둥글기도 같다.
LW, LH, LRC, LD, LR = 0.150, 0.120, 0.032, 0.046, 0.0125
lx0, lx1 = -LW / 2, LW / 2
# 꼬리: 왼쪽 변(높이 TAIL_ROOT)에서 몸에 붙어 내려오다 왼쪽 아래로 휘어 나가고, 끝은 둥글게(반지름 TRT ≥ 가장자리 둥글기) 돌아 바닥 줄로 이어진다.
# 끝을 뾰족하게 두면 가장자리 둥글기(LR)를 안쪽으로 줄일 때 윤곽이 뒤집혀 조각이 생긴다(12-04 첫 굽기).
TAIL_ROOT, TAIL_X, TRT = 0.044, lx0 - 0.022, 0.0132
lout = arcs([(lx1 - LRC, LRC, LRC, -90, 0), (lx1 - LRC, LH - LRC, LRC, 0, 90), (lx0 + LRC, LH - LRC, LRC, 90, 180)])
TC = (TAIL_X + TRT, TRT)                                   # 꼬리 끝 둥근 호의 가운데
TA = (TC[0] + TRT * math.cos(math.radians(120)), TC[1] + TRT * math.sin(math.radians(120)))   # 호가 시작하는 곳(여기서 왼쪽 아래 210°로 나간다)
P0_ = (lx0, TAIL_ROOT); ch = math.dist(P0_, TA) * 0.4
C1_, C2_ = (lx0, TAIL_ROOT - ch), (TA[0] + ch * math.cos(math.radians(30)), TA[1] + ch * math.sin(math.radians(30)))
lout.append(P0_)
for i in range(1, 17):   # 몸에서 꼬리 끝 호까지 3차 베지어(오목하게만 휜다)
    u = i / 16; b0, b1, b2, b3 = (1 - u) ** 3, 3 * (1 - u) ** 2 * u, 3 * (1 - u) * u * u, u ** 3
    lout.append((b0 * P0_[0] + b1 * C1_[0] + b2 * C2_[0] + b3 * TA[0], b0 * P0_[1] + b1 * C1_[1] + b2 * C2_[1] + b3 * TA[1]))
lout += arcs([(TC[0], TC[1], TRT, 120, 270)], n=14)[1:]    # 둥근 꼬리 끝, 바닥 줄로 닫힌다
bubble = slab(lout, LD, LR, 'lab-bubble'); bubble.data.materials.append(M['lab'])
LFACE = min(v.co.y for v in bubble.data.vertices if abs(v.co.x) < 0.03 and abs(v.co.z - LH / 2) < 0.03)   # 앞면 자리
ga = text_mesh('가', 0.1, Matrix.Rotation(math.radians(90), 4, 'X'), 0.0028, 0.0012, 'ga')
gv = [v.co for v in ga.data.vertices]
gmin = Vector((min(c.x for c in gv), min(c.y for c in gv), min(c.z for c in gv))); gmax = Vector((max(c.x for c in gv), max(c.y for c in gv), max(c.z for c in gv)))
GA_H = 0.058; gsc = GA_H / (gmax.z - gmin.z)
GA_C = Vector((0.0, LFACE - 0.0006, LH / 2 + 0.002))      # 몸 가운데(꼬리는 빼고), 앞면에서 조금 나온 자리
ga.data.transform(Matrix.Translation(GA_C) @ Matrix.Scale(gsc, 4) @ Matrix.Translation(-(gmin + gmax) / 2))
ga.data.materials.append(MILK3)
GA_P = Vector((GA_C.x, GA_C.y, GA_C.z - GA_H / 2))          # 「가」가 눌리고 늘어나는 받침점(글자 바닥 가운데)
print('「가」 너비', round((gmax.x - gmin.x) * gsc, 4), '높이', GA_H, '앞면', round(LFACE, 4))
LAT_PARTS['lab'] = [bubble, ga]

# ── 제작 책상(새로): 둥근 네모 사진 타일(앞면 아래에 둥근 산, 끝 모습에는 오른쪽 위에 볼록한 해)과
#    타일 오른쪽 앞에 비스듬히 기대 선 젤리 연필. 사진 타일만 두면 사진첩으로 읽혀 연필로 「그림을 만드는 책상」을 보탠다(12-04 맹검 3차) ──
DW, DH, DRC, DD, DR = 0.142, 0.128, 0.026, 0.044, 0.0125
dx0, dx1 = -DW / 2, DW / 2
tile = slab(arcs([(dx1 - DRC, DRC, DRC, -90, 0), (dx1 - DRC, DH - DRC, DRC, 0, 90), (dx0 + DRC, DH - DRC, DRC, 90, 180), (dx0 + DRC, DRC, DRC, 180, 270)]),
            DD, DR, 'desk-tile')
tile.data.materials.append(M['desk'])
DFACE = min(v.co.y for v in tile.data.vertices if abs(v.co.x) < 0.03 and abs(v.co.z - DH / 2) < 0.03)
MB, MX0, MX1, MPX, MPH = 0.026, -0.053, 0.047, -0.008, 0.056   # 산: 바닥 줄 높이 · 왼쪽 끝 · 오른쪽 끝 · 봉우리 x · 높이
ME = float(os.environ.get('JELLY_PEAK', '0.45'))                # 봉우리의 둥글기(클수록 둥글다)


def ridge(x):
    """산 윤곽의 높이(바닥 줄 위). 봉우리가 둥근 삼각형."""
    hw = (MX1 - MPX) if x >= MPX else (MPX - MX0)
    u = min(1.0, abs(x - MPX) / hw)
    return MPH * (1 - (math.sqrt(u * u + ME * ME) - ME) / (math.sqrt(1 + ME * ME) - ME))


mo = [(MX0 + (MX1 - MX0) * i / 60, MB + ridge(MX0 + (MX1 - MX0) * i / 60)) for i in range(61)]
mo = [(MX1, MB)] + mo[::-1][1:-1] + [(MX0, MB)]               # 오른쪽 끝 → 봉우리 → 왼쪽 끝, 바닥 줄로 닫힌다
mtn = slab(mo, 0.0135, 0.0042, 'mountain', voxel=0.0007, smooth=(0.5, 4))
mtn.data.transform(Matrix.Translation((0, DFACE - 0.0022, 0)))
mtn.data.materials.append(MILK4)
SUN_R = 0.0168; SUN_C = Vector((0.030, DFACE + 0.0018, 0.091))
bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, segments=64, ring_count=32)
sun = bpy.context.active_object; sun.name = 'sun'
sun.scale = (SUN_R, 0.0084, SUN_R); sun.location = SUN_C
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); smooth_shade(sun); sun.data.materials.append(SUNM)
print('타일 앞면', round(DFACE, 4))


def lathe(prof, name, segs=64):
    """(반지름, 높이) 옆선을 z축으로 돌려 닫힌 둥근 몸을 짓는다. 옆선은 뒤(낮은 z)에서 앞으로, 처음과 끝 점은 축 위(반지름 0)."""
    vs, fs, rings = [], [], []
    for r_, z_ in prof:
        if r_ < 1e-7:
            rings.append([len(vs)]); vs.append((0.0, 0.0, z_))
        else:
            rings.append(list(range(len(vs), len(vs) + segs)))
            vs += [(r_ * math.cos(2 * math.pi * j / segs), r_ * math.sin(2 * math.pi * j / segs), z_) for j in range(segs)]
    for A, B in zip(rings, rings[1:]):
        for j in range(segs):
            j1 = (j + 1) % segs
            if len(A) == 1: fs.append((A[0], B[j1], B[j]))
            elif len(B) == 1: fs.append((A[j], A[j1], B[0]))
            else: fs.append((A[j], A[j1], B[j1], B[j]))
    me = bpy.data.meshes.new(name); me.from_pydata(vs, [], fs); me.update()
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    return smooth_shade(o)


# 연필: 몸통은 한 단 진한 라일락 젤리, 깎은 나무는 우윳빛, 끝은 둥근 보라 심. 쇠테와 지우개 띠(고리)는 두지 않고 뒤끝은 둥글게 닫는다.
# 굵기는 슬레이트 막대 · 노트북 받침과 같은 2.7cm, 길이는 타일 높이보다 조금 짧다. 메시는 뒤끝 가운데를 원점으로 +z 쪽으로 짓는다.
PR, PB, PK, PBV = 0.0135, 0.080, 0.319, 0.0062     # 몸통 반지름 · 몸통 길이 · 깎은 기울기(반지름 / 길이) · 뒤끝 둥글기
LEAD_R, LEAD_W = 0.0040, 0.0068                     # 심 끝 둥근 알 반지름 · 나무가 끝나고 심이 드러나는 반지름
cone_r = lambda z: PR - 0.0009 - (z - PB) * PK      # 깎은 면(나무가 몸통 둥근 앞 가장자리를 덮도록 0.9mm 안쪽)
body_prof = ([(0.0, 0.0), (0.4 * (PR - PBV), 0.0), (0.8 * (PR - PBV), 0.0)]
             + [(PR - PBV + PBV * math.sin(math.radians(a)), PBV - PBV * math.cos(math.radians(a))) for a in range(0, 91, 6)]
             + [(PR, PBV + (PB - 0.0015 - PBV) * i / 14) for i in range(1, 15)]
             + [(PR - 0.0015 + 0.0015 * math.cos(math.radians(a)), PB - 0.0015 + 0.0015 * math.sin(math.radians(a))) for a in range(15, 91, 15)]
             + [(0.0, PB)])
pbody = lathe(body_prof, 'pencil-body'); pbody.data.materials.append(M['desk_pen'])
ZW0, ZW1 = PB - 0.0015, PB + (PR - 0.0009 - LEAD_W) / PK
wood_prof = [(0.0, ZW0), (cone_r(ZW0), ZW0), (cone_r(ZW0 + 0.00015), ZW0 + 0.00015)] \
    + [(cone_r(ZW0 + (ZW1 - ZW0) * i / 8), ZW0 + (ZW1 - ZW0) * i / 8) for i in range(1, 8)] \
    + [(cone_r(ZW1 - 0.00015), ZW1 - 0.00015), (cone_r(ZW1), ZW1), (0.0, ZW1)]
pwood = lathe(wood_prof, 'pencil-wood'); pwood.data.materials.append(MILK4)
# 심: 깎은 면을 그대로 이어 가다(0.2mm 안쪽) 끝에서 반지름 LEAD_R 둥근 알에 맞닿아 닫힌다
lr = lambda z: cone_r(z) - 0.0002
SQ = math.sqrt(1 + PK * PK)
LEAD_Z = PB + ((PR - 0.0011) - LEAD_R * SQ) / PK                  # 둥근 알 가운데(연필 자세의 기준점)
ZL0, ZLT = ZW1 - 0.0012, LEAD_Z + LEAD_R * PK / SQ                 # 심이 시작하는 곳(나무 속 1.2mm) · 둥근 알에 맞닿는 곳
A_T = math.degrees(math.atan2(1.0, PK))
lead_prof = [(0.0, ZL0), (lr(ZL0), ZL0), (lr(ZL0 + 0.00015), ZL0 + 0.00015)] \
    + [(lr(ZL0 + (ZLT - ZL0) * i / 6), ZL0 + (ZLT - ZL0) * i / 6) for i in range(1, 6)] \
    + [(LEAD_R * math.sin(math.radians(a)), LEAD_Z + LEAD_R * math.cos(math.radians(a))) for a in [A_T * (1 - i / 12) for i in range(13)]]
plead = lathe(lead_prof, 'pencil-lead'); plead.data.materials.append(LEAD)
pen = bpy.data.objects.new('pencil', None); col.objects.link(pen)
adopt_ = [pbody, pwood, plead]
for o in adopt_: o.parent = pen
PEN_PARTS = adopt_
print('연필 길이', round(LEAD_Z + LEAD_R, 4), '굵기', 2 * PR, '심 드러난 길이', round(LEAD_Z + LEAD_R - ZW1, 4))
# 연필이 긋는 짧은 호: 해 자리 위쪽을 왼쪽에서 오른쪽으로 넘는 160° 활(반지름은 해보다 작아 해가 솟으면 덮인다)
ARC0, ARC1, ARC_R, STROKE_W = 170.0, 10.0, 0.0105, 0.0021
scu = bpy.data.curves.new('stroke', 'CURVE'); scu.dimensions = '3D'; scu.bevel_depth = STROKE_W; scu.bevel_resolution = 4
scu.use_fill_caps = True; scu.bevel_factor_mapping_end = 'SPLINE'
ssp = scu.splines.new('POLY'); ssp.points.add(40)
for i in range(41):
    a = math.radians(ARC0 + (ARC1 - ARC0) * i / 40)
    ssp.points[i].co = (SUN_C.x + ARC_R * math.cos(a), DFACE - 0.0011, SUN_C.z + ARC_R * math.sin(a), 1)
stroke = bpy.data.objects.new('stroke', scu); col.objects.link(stroke); stroke.data.materials.append(SUNM)
LAT_PARTS['desk'] = [tile, mtn, sun]

# ── 자리 잡기: 방마다 받침 빈 물체에 묶어 돌린다. 오브제마다 따로 굽으므로 모두 원점에 둔다 ──
groups = {'lab': [bubble, ga], 'shift': [lap, ai, disp], 'pulse': [body, tri, bar], 'path': [plane], 'lounge': [cush, solio], 'desk': [tile, mtn, sun, pen, stroke]}
for k in KEYS:
    r = bpy.data.objects.new('root-' + k, None); col.objects.link(r)
    place(groups[k], r)
    r.rotation_euler = (0, 0, math.radians(YAW[k])); r.location = (0, 0, 0)
    ROOT[k] = r
bpy.context.view_layer.update()
for k in KEYS:
    r = ROOT[k]; z = min((o.matrix_world @ v.co).z for o in LAT_PARTS[k] for v in o.data.vertices)
    if abs(z) > 1e-5:
        r.location.z -= z
bpy.context.view_layer.update()

# ── 출렁임 틀: 방마다 3×3×3 격자로 조각을 함께 누른다(바닥 줄은 바닥에 붙어 있다) — 원천 그대로 ──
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
md = stroke.modifiers.new('lat', 'LATTICE'); md.object = LAT['desk'][0]   # 획은 타일 앞면에 붙어 함께 출렁인다(틀 크기에는 넣지 않는다)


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


def ease_in(x):
    x = max(0.0, min(1.0, x)); return x * x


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

# PATH: 비행기를 띄울 빈 물체(받침 자리, 돌림 없음), 태극기, 구름 — 원천 그대로
P0 = ROOT['path'].location.copy()
fly = empty('fly'); fly.location = P0
bpy.context.view_layer.update()
for o in (plane, LAT['path'][0]):
    mw = o.matrix_world.copy(); o.parent = fly; o.matrix_world = mw
NOSE = Vector((math.cos(math.radians(YAW['path'])), math.sin(math.radians(YAW['path'])), 0)); SIDE = Vector((-NOSE.y, NOSE.x, 0))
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
else: print('태극기 그림 없음: JELLY_ART를 주세요')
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

# PULSE: 분홍 젤리 캐릭터(점 눈 · 웃는 입 · 짧은 팔), 작은 병, 반짝임 하나 — 원천 그대로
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
ADS_TOP = ROOT['pulse'].matrix_world @ Vector((0.032, 0.0, 0.1323))   # 닫힌 슬레이트 막대 위

# 라운지: 솔리오 오른쪽 위 말풍선(꼬리 끝이 받침점), 입력 중 점 셋, 체크 — 모양과 자리는 원천 그대로.
# 대화하는 방이라는 단서가 쉬는 모습에도 보이도록 말풍선과 멈춘 점 셋을 0프레임부터 띄운다(12-04 맹검 3차)
BUBM =jelly('bubble', 'bubble', '#FFFFFF', '#F4F1EC', '#FFFFFF', 3, 70, 0.0, rest=1.1)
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
bub.location = ROOT['lounge'].matrix_world @ Vector((0.006, -0.004, 0.163))
BUB_PARTS = [bm] + dots; CHECK = [ck, ck2]
CK_PIV = Vector((0.012, -0.0142, 0.0365))

# 제작 책상: 연필 자세. 심 끝 둥근 알의 가운데(c)와 축의 돌림(q)으로 주고, 좌표는 받침(타일) 기준이다
FLOOR_L = -ROOT['desk'].location.z                   # 받침 기준 바닥 높이
PEN_OUT, UP = Vector((0, -1, 0)), Vector((0, 0, 1))  # 앞면에서 멀어지는 쪽(카메라 쪽) · 위
TOUCH_Y = DFACE - LEAD_R - 0.0005                    # 심이 앞면에 닿을 때 둥근 알 가운데의 y


def pen_q(lean, back):
    """축(뒤끝 → 심)이 위로 갈수록 왼쪽으로 lean°, 타일 쪽으로 back° 기운 돌림."""
    a, b = math.radians(lean), math.radians(back)
    return Vector((-math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b))).to_track_quat('Z', 'Y')


def pen_mat(c, q):
    return Matrix.Translation(c) @ q.to_matrix().to_4x4() @ Matrix.Translation((0, 0, -LEAD_Z))


def pen_pts(Mx):
    return [Mx @ v.co for o in PEN_PARTS for v in o.data.vertices]


Q_REST, Q_DRAW = pen_q(36, 27), pen_q(52, 30)        # 기대 선 자세 · 긋는 자세(같은 쪽으로 더 눕혀 쥔 연필처럼)
_low = min(p.z for p in pen_pts(pen_mat(Vector((0, 0, 0)), Q_REST)))
C_REST = Vector((0.0565, TOUCH_Y - 0.001, FLOOR_L - _low))   # 뒤끝은 바닥에, 심은 앞면 오른쪽(해 자리 오른쪽 아래)에 기댄다
M_REST = pen_mat(C_REST, Q_REST)
FOOT = min(pen_pts(M_REST), key=lambda p: p.z)       # 바닥에 닿은 곳(제자리에서 흔들릴 때의 축)
print('연필 기댄 자리: 심', [round(v, 4) for v in C_REST], '바닥', [round(v, 4) for v in FOOT],
      '앞면까지', round(DFACE - max(p.y for p in pen_pts(M_REST)), 4))


def arc_pt(a_deg):
    a = math.radians(a_deg)
    return Vector((SUN_C.x + ARC_R * math.cos(a), TOUCH_Y, SUN_C.z + ARC_R * math.sin(a)))


def bez(p0, p1, p2, p3, u):
    a = 1 - u
    return p0 * a ** 3 + p1 * (3 * a * a * u) + p2 * (3 * a * u * u) + p3 * u ** 3


T_DRAW, T_DONE, T_POP, T_GATHER, T_HOME = 0.5, 0.84, 0.93, 0.94, 1.5
ARC_C = Vector((SUN_C.x, DFACE - 0.0011, SUN_C.z))   # 활의 가운데(획이 모여드는 곳, 해가 솟는 곳)


def pen_pose(t):
    """연필의 t초 자세: 톡 들려(0~0.5) 호를 긋고(0.5~0.84) 잠깐 머물다, 해가 솟으면 제자리로 돌아가(0.93~1.5) 한 번 살짝 흔들리다 선다."""
    if t <= 0: return M_REST
    if t < T_DRAW:   # 위치는 빠르게 떠나 사뿐히 닿고, 돌림은 천천히 따라간다(뒤끝이 바닥을 파고들지 않게)
        x = t / T_DRAW; a0 = arc_pt(ARC0)
        c = bez(C_REST, C_REST + PEN_OUT * 0.03 + UP * 0.012, a0 + PEN_OUT * 0.022 + UP * 0.012, a0, ease(x))
        return pen_mat(c, Q_REST.slerp(Q_DRAW, ease_io(x)))
    if t < T_DONE:
        return pen_mat(arc_pt(ARC0 + (ARC1 - ARC0) * ease_io((t - T_DRAW) / (T_DONE - T_DRAW))), Q_DRAW)
    if t < T_POP:
        return pen_mat(arc_pt(ARC1), Q_DRAW)
    if t < T_HOME:
        x = (t - T_POP) / (T_HOME - T_POP); a1 = arc_pt(ARC1)
        c = bez(a1, a1 + PEN_OUT * 0.03 + UP * 0.01, C_REST + PEN_OUT * 0.02 + UP * 0.02, C_REST, ease(x))
        return pen_mat(c, Q_DRAW.slerp(Q_REST, ease_io(x)))
    tau = t - T_HOME; ang = math.radians(2.2) * math.exp(-5.0 * tau) * math.sin(2 * math.pi * 2.0 * tau)
    return Matrix.Translation(FOOT) @ Matrix.Rotation(ang, 4, 'Y') @ Matrix.Translation(-FOOT) @ M_REST


PROPS = FLAG_PARTS + [cloud] + CHAR_PARTS + [pm, star] + BUB_PARTS + CHECK + [stroke]
EYE_REST = (1, 1, 0.6)
AI_RGB = principled(MILK).inputs['Base Color']; AI_EM = principled(MILK).inputs['Emission Strength']
AI_END = '#2C4D98'   # 화면이 켜진 뒤 AI 글자 색(원천은 연두 노트북에 맞춘 진초록, 여기서는 청금석 노트북에 맞춘 짙은 파랑)
# 방마다 늘 보이는 조각(그 방을 굽지 않을 때는 숨긴다)
BASE = {'lab': [bubble, ga], 'shift': [lap, ai, disp], 'pulse': [body, tri, bar], 'path': [plane], 'lounge': [cush, sb] + eyes,
        'desk': [tile, mtn, sun] + PEN_PARTS}
SOLID_REST = {'lab': [bubble, ga], 'shift': [lap, ai], 'pulse': [body, tri, bar], 'path': [plane], 'lounge': [cush, sb, bm],
              'desk': [tile, mtn] + PEN_PARTS}
ALL = {'lab': BASE['lab'], 'shift': BASE['shift'], 'pulse': BASE['pulse'] + CHAR_PARTS + [pm, star],
       'path': BASE['path'] + FLAG_PARTS + [cloud], 'lounge': BASE['lounge'] + BUB_PARTS + CHECK, 'desk': BASE['desk'] + [stroke]}


def hide(objs, h):
    for o in objs: o.hide_render = h


def pose(k, f):
    """k 방의 f번째 프레임(0 = 가만히 · 꺼짐, 끝 = 제 일을 마치고 켜진 채 멈춤). 다른 방은 숨긴다."""
    for kk in KEYS:
        deform(kk, 1.0, 0.0)
        for inp, off, on in GLOW[kk]: inp.default_value = off
        hide(BASE[kk], kk != k)
    EXTRA['bar'].rotation_euler = (0, OPEN, 0); solio.location.z = SOLIO_Z; solio.rotation_euler = (0, 0, 0)
    for e in EXTRA['eyes']: e.scale = EYE_REST
    fly.matrix_basis = Matrix.Translation(P0); hide(PROPS, True)
    DON.outputs[0].default_value = 0.0; ai.matrix_basis = Matrix.Identity(4); AI_RGB.default_value = lin('#FFFBF4')
    ga.matrix_basis = Matrix.Identity(4); sun.matrix_basis = Matrix.Identity(4); SUN_EM.default_value = SUN_OFF
    pen.matrix_basis = M_REST; stroke.data.bevel_factor_end = 1.0; stroke.matrix_basis = Matrix.Identity(4); bub.scale = (1, 1, 1)
    if k is None: return
    t = f / FPS
    g = smooth01(f / 7)
    for inp, off, on in GLOW[k]: inp.default_value = off + (on - off) * g
    s = squash(t) if t < 2.2 else 1.0; ln = leaning(t) if t < 2.2 else 0.0

    if k == 'path':
        # 웅크렸다 떠오르고(0.25~0.85), 구름 위를 날다(0.85~1.9), 태극기 앞에 내려앉는다(1.9~2.4)
        cruise = lambda tt: 0.056 + 0.005 * math.sin(2 * math.pi * 1.1 * (tt - 0.85))
        if t < 0.25: z, pitch = 0.0, 0.0
        elif t < 0.85: u = (t - 0.25) / 0.6; z, pitch = 0.056 * ease(u), math.radians(13) * math.sin(math.pi * u)
        elif t < 1.9: z, pitch = cruise(t), 0.0
        else: u = min(1.0, (t - 1.9) / 0.5); z, pitch = cruise(1.9) * (1 - ease_io(u)), math.radians(7) * math.sin(math.pi * u)
        bank = math.radians(5) * math.sin(2 * math.pi * 0.9 * (t - 0.85)) * (1 - ease_io((t - 1.6) / 0.6)) if t > 0.85 else 0.0
        fly.matrix_basis = Matrix.Translation(P0 + Vector((0, 0, z))) @ Matrix.Rotation(pitch, 4, -SIDE) @ Matrix.Rotation(bank, 4, NOSE)
        deform('path', (s if t < 0.85 else 1.0) * bounce(t - 2.4), ln if t < 0.85 else 0.0)
        if 0.75 < t < 2.1:
            u = (t - 0.75) / 1.35; sc = max(0.0, min(1.0, (t - 0.75) / 0.25, (2.1 - t) / 0.25))
            cloudr.location = P0 + Vector((0.1 - 0.2 * u, -0.004, 0.012)); cloudr.scale = (sc, sc, sc); hide([cloud], sc <= 0.01)
        fs = pop(t - 1.6, 6.5, 1.3)
        if fs > 0.005:
            hide(FLAG_PARTS, False); fs *= 1.18; flag.scale = (fs, fs, fs * bounce(t - 1.6, 0.1, 5, 2.2))
            w = max(0.0, t - 1.9)
            flag.rotation_euler = (0, math.radians(4) * math.exp(-4 * w) * math.sin(2 * math.pi * 1.6 * w), 0)
    elif k in ('shift', 'pulse'):
        deform(k, s, ln)

    if k == 'shift':
        # 화면이 켜지고(0.2~0.5) AI 글자는 왼쪽 위로 물러나 앉는다(0.15~0.5). 화면 속 강의는 장면그림.py의 프레임
        DON.outputs[0].default_value = ease((t - 0.2) / 0.3)
        e_ = ease_io((t - 0.15) / 0.35); sc = 1 - 0.7 * e_
        c = AI_C0.lerp(AI_C1, e_)
        ai.matrix_basis = mt @ Matrix.Translation(c) @ Matrix.Scale(sc, 4) @ Matrix.Translation(-AI_C0) @ mt.inverted()
        AI_RGB.default_value = tuple(a * (1 - e_) + b * e_ for a, b in zip(lin('#FFFBF4'), lin(AI_END)))
        AI_EM.default_value *= (1 - e_)
        if ART:
            DIMG.image = bpy.data.images.load(os.path.join(ART, 'screen', 'f_%03d.png' % min(f, N - 1)), check_existing=True)

    if k == 'pulse':
        # 딱 닫히고(0~0.1) 닫힌 채 작게 튄다. 캐릭터가 위에 뿅(0.42~), 팔을 들어 병을 보이고(0.85~1.2), 좌우로 흔들며 자랑(1.25~2.45)
        if t < 0.1: c = (t / 0.1) ** 2
        else: c = 1 - 0.12 * math.exp(-8 * (t - 0.1)) * abs(math.sin(2 * math.pi * 3 * (t - 0.1)))
        EXTRA['bar'].rotation_euler = (0, OPEN * (1 - c), 0)
        cs = pop(t - 0.42, 7.0, 1.6)
        if cs > 0.005:
            hide(CHAR_PARTS, False)
            sway = math.radians(8) * math.sin(2 * math.pi * 1.0 * (t - 1.25)) * (1 - ease_io((t - 2.05) / 0.4)) if t > 1.25 else 0.0
            char.location = ADS_TOP; char.rotation_euler = (0, sway, math.radians(YAW['pulse']))
            char.scale = (cs, cs, cs * bounce(t - 0.42, 0.16, 6, 2.4))
            up = ease((t - 0.85) / 0.32) if t > 0.85 else 0.0
            arms[1][0].rotation_euler = (0, math.radians(-30 - 125 * up), 0)
            arms[0][0].rotation_euler = (0, math.radians(30 + 8 * math.sin(2 * math.pi * 1.0 * max(0.0, t - 1.25))), 0)
            bpy.context.view_layer.update()
            tip = arms[1][1].matrix_world @ Vector((0, 0, -0.03))
            ps = pop(t - 0.95, 7.5, 1.6)
            if ps > 0.005:
                hide([pm], False); prod.location = tip + Vector((0, 0, 0.002)); prod.scale = (ps, ps, ps); prod.rotation_euler = (0, sway * 0.6, math.radians(YAW['pulse']))
            if 1.55 < t < 2.15:
                u = (t - 1.55) / 0.6; ss_ = math.sin(math.pi * u)
                hide([star], False); star.location = tip + Vector((0.02, -0.012, 0.026)); star.scale = (ss_, ss_, ss_); star.rotation_euler = (0, math.radians(25 * u), 0)

    if k == 'lounge':
        # 쉬는 모습부터 말풍선에 점 셋이 멈춰 있다. 누르면 방석이 통 튀고(0~0.6) 점 셋이 차례로 한 번 오르내리다(0.45~1.07)
        # 작아지며 체크로 바뀌고(1.08~1.4), 말풍선이 살짝 톡 하고 방석이 한 번 더 뛴다(1.5~)
        TK = 1.2
        cs_ = s * bounce(t - 1.5, 0.12, 6, 2.6)
        deform('lounge', cs_, ln)
        solio.location.z = SOLIO_Z + (cs_ - 1) * CUSH_TOP
        nod = math.radians(5) * abs(math.sin(2 * math.pi * 1.6 * (t - 0.45))) if 0.45 < t < 1.075 else 0.0
        solio.rotation_euler = (-nod, 0, 0)
        for (a_, b_) in ((0.04, 0.22), (2.2, 2.36)):
            if a_ < t < b_:
                bb = math.sin(math.pi * (t - a_) / (b_ - a_))
                for e in EXTRA['eyes']: e.scale = (1, max(0.12, 1 - 0.9 * bb), 0.6)
        hide([bm], False)
        bt = t - TK; bs = 1 + 0.04 * math.exp(-7.0 * bt) * math.sin(2 * math.pi * 2.4 * bt) if bt > 0 else 1.0
        bub.scale = (bs, bs, bs)
        ds = 1.0 - ease((t - 1.08) / 0.14) if t > 1.08 else 1.0
        for i, d_ in enumerate(dots):
            if ds > 0.01:
                hide([d_], False); d_.scale = (ds, ds, ds)
                u = (t - 0.45 - 0.11 * i) / 0.34
                hop = 0.0048 * math.sin(math.pi * u) if 0 < u < 1 else 0.0
                d_.location = DOT_AT[i] + Vector((0, 0, hop))
        ks = pop(t - TK, 8.0, 1.6)
        if ks > 0.005:
            hide(CHECK, False)
            for c_ in CHECK:
                c_.scale = (ks, ks, ks); c_.location = CK_PIV * (1 - ks)

    if k == 'lab':
        # 말풍선이 한 번 출렁이고(0~0.6), 「가」가 웅크렸다(0.32~0.46) 톡 튀어 올라(0.46~0.77) 내려앉고(~1.08),
        # 닿을 때 글자와 말풍선이 함께 한 번 눌렸다 선다(1.08~1.6)
        TU, TL, HOP = 0.46, 1.08, 0.034
        deform('lab', s * bounce(t - TL, 0.07, 6, 2.6), ln)
        lift = fwd = 0.0; sx = sz = 1.0
        if 0.32 < t < TU:
            c = math.sin(math.pi * (t - 0.32) / (TU - 0.32))
            sz = 1 - 0.12 * c; sx = 1 + 0.06 * c
        elif TU <= t < TL:
            u = (t - TU) / (TL - TU)
            lift = HOP * 4 * u * (1 - u); fwd = 0.006 * math.sin(math.pi * u)
            st = 0.09 * (1 - 2 * u) if u < 0.5 else 0.05 * (2 * u - 1)   # 오를 땐 늘고 꼭대기에서 제 모양, 내려올 때 조금 늘어난다
            sz = 1 + st; sx = 1 - 0.5 * st
        elif t >= TL:
            b = math.exp(-7.0 * (t - TL)) * math.sin(2 * math.pi * 2.4 * (t - TL))
            sz = 1 - 0.16 * b; sx = 1 + 0.08 * b
        ga.matrix_basis = Matrix.Translation(GA_P + Vector((0, -fwd, lift))) @ Matrix.Diagonal(Vector((sx, sx, sz, 1.0))) @ Matrix.Translation(-GA_P)

    if k == 'desk':
        # 타일이 한 번 출렁이면(0~0.55, 연필이 긋기 전에 잦아든다) 기대 있던 연필이 톡 들려(0~0.5) 타일 오른쪽 위에 짧은 호를 긋고(0.5~0.84),
        # 그 자리에서 해가 톡 솟아 출렁이다 앉는다(0.93~1.8, 솟으며 밝아진다). 연필은 제자리로 돌아가 기대고(0.93~1.5) 살짝 흔들리다 선다
        calm = 1 - smooth01((t - 0.35) / 0.2)
        deform('desk', 1 + (s - 1) * calm, ln * calm)
        pen.matrix_basis = pen_pose(t)
        # 획은 연필 끝을 따라 자라고(0.5~0.84), 다 그으면 활 가운데로 오므라들어 점이 된 자리에서 해가 솟는다(0.84~0.94)
        # 활이 다 그려진 채 해가 그 안에서 자라면 고리처럼 겹쳐 보여서, 해가 보이기 전에 획을 모은다
        tau = t - T_POP; ss = pop(tau, 6.5, 1.3)
        fs = 0.0 if t < T_DRAW else (ease_io((t - T_DRAW) / (T_DONE - T_DRAW)) if t < T_DONE else 1.0)
        gk = 1.0 - 0.85 * ease_in((t - T_DONE) / (T_GATHER - T_DONE)) if t > T_DONE else 1.0
        stroke.matrix_basis = Matrix.Translation(ARC_C) @ Matrix.Scale(gk, 4) @ Matrix.Translation(-ARC_C)
        if fs > 0.02 and gk > 0.2 and tau < 0.02:
            hide([stroke], False); stroke.data.bevel_factor_end = fs
        if ss <= 0.005:
            hide([sun], True)
        else:
            w = math.exp(-5.0 * tau) * math.sin(2 * math.pi * 2.2 * tau)
            sx, sz = ss * (1 - 0.05 * w), ss * (1 + 0.10 * w)
            lift = -0.004 * (1 - ease(tau / 0.3))
            sun.matrix_basis = Matrix.Translation(SUN_C + Vector((0, 0, lift))) @ Matrix.Diagonal(Vector((sx, sx, sz, 1.0))) @ Matrix.Translation(-SUN_C)
        SUN_EM.default_value = SUN_OFF + (SUN_ON - SUN_OFF) * ease_io(tau / 0.5)


# ── 바닥: 카메라에는 그림자만 남긴다. 굴절 · 반사 속에서는 따뜻한 흰 면으로 보인다 ──
# 그림자 받이는 카메라에만 투명하고 젤리 너머로는 제 색대로 비친다. 바닥을 #FED027로 두면 노랑에 파랑 성분이 거의 없어
# 청금석이 회갈색, 베리가 살구빛, 라일락이 회보라로 바랬다(12-04 시험). 그래서 비치는 바닥은 따뜻한 흰색으로 두고,
# 노란 기운은 약한 노란 세계 빛으로만 굴절 가장자리와 윗면에 남긴다.
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
floor = bpy.context.active_object; floor.name = 'floor'
fm = solid('floor', os.environ.get('JELLY_FLOOR', '#FFF6E3'), rough=0.9); put(principled(fm), 'Specular IOR Level', 0.0)
floor.data.materials.append(fm)
floor.is_shadow_catcher = True
floor.visible_glossy = False   # 앞면이 크림색 바닥을 고르게 비춰 뿌옇던 것. 비치는 빛은 아래 「비치는 방」이 맡는다


# ── 빛: 왼쪽 위 큰 주광, 뒤에서 젤리를 비추는 역광, 위의 작은 윗빛, 오른쪽 앞의 약한 보조광(원천 그대로, 그림자 켬 · 끔도 원천대로) ──
# 이 넷은 오브제만 비추고 바닥은 비추지 않는다(빛 연결). 그래서 이 빛들의 그림자는 바닥에 생기지 않는다.
# 역광의 그림자는 끄지 않는다: 굴절 젤리 속 부피는 그림자를 끈 빛만 막 없이 곧장 받으므로, 70W 역광의 그림자를 끄면
# 젤리 속이 우윳빛으로 하얗게 바랜다(12-04 첫 굽기에서 청금석 노트북이 회백색이 됐다).
# 바닥 그림자는 바닥만 비추는 그림자 빛 하나가 만든다: 왼쪽 앞 높은 곳의 면광이라 오브제 발치에 짧고 부드럽게 하나로 깔린다
# (주광이 바닥까지 비추면 그림자가 오른쪽으로 길게 늘어 판 밖으로 잘렸다).
FLOOR_ONLY = bpy.data.collections.new('floor-only'); FLOOR_ONLY.objects.link(floor)
NO_FLOOR = bpy.data.collections.new('no-floor'); NO_FLOOR.objects.link(floor)
for co_ in NO_FLOOR.collection_objects: co_.light_linking.link_state = 'EXCLUDE'


def area(name, loc, size, power, color=(1, 1, 1), aim=(0, 0, 0.06), shape='DISK', size_y=None, glossy=True, shadow=True, recv=NO_FLOOR):
    d = bpy.data.lights.new(name, 'AREA'); d.shape = shape; d.size = size; d.energy = power; d.color = color
    if size_y is not None: d.size_y = size_y
    if not shadow:
        try: d.use_shadow = False
        except Exception: pass
    o = bpy.data.objects.new(name, d); col.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    if not glossy: o.visible_glossy = False
    o.light_linking.receiver_collection = recv
    return o


area('key', (-0.95, -1.05, 1.25), 0.9, 34, (1.0, 0.98, 0.955))
area('back', (0.0, 0.85, 0.62), 1.6, 70, (1.0, 0.98, 0.95), shape='RECTANGLE', size_y=0.35, glossy=False)
area('top', (0.1, -0.15, 1.3), 0.5, 9, (1.0, 1.0, 1.0))
area('fill', (0.95, -1.15, 0.35), 1.2, 5, (0.92, 0.95, 1.0), shadow=False)
SHADOW_LIGHT = area('floor-shadow', (-0.22, -0.3, 1.45), float(os.environ.get('JELLY_SHADOW_SIZE', '1.0')),
                    float(os.environ.get('JELLY_SHADOW_W', '14')), (1.0, 0.97, 0.9), aim=(0, 0, 0), recv=FLOOR_ONLY)
FLOOR_FILL = area('floor-fill', (0.0, -0.1, 1.6), 2.4, float(os.environ.get('JELLY_FLOOR_FILL', '10')), aim=(0, 0, 0),
                  shadow=False, recv=FLOOR_ONLY)   # 그림자 없이 바닥만 고르게 밝혀 그림자 짙기를 누그러뜨린다
world = bpy.data.worlds.new('w'); scene.world = world; world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = lin('#FED027'); bg.inputs['Strength'].default_value = WORLD   # 노란 방의 약한 빛

# ── 비치는 방: 매끈한 겉에만 비친다. 위는 흰 빛, 아래는 노란 방바닥이라 볼록한 앞면에 위에서 아래로 빛이 흐르고, 아랫변에 노란 기운이 돈다 ──
for _o in bpy.data.objects:   # 태극기, 구름, 캐릭터는 젤리 겉에 비치지 않게 한다(거꾸로 비친 태극기가 날개에 얼룩졌다)
    if _o.type == 'MESH' and any(_q and _q.name in ('flag', 'satin-white', 'cloud', 'pink', 'mint', 'star') for _q in _o.data.materials): _o.visible_glossy = False
for _m in bpy.data.meshes: _m.use_auto_texspace = True   # 곡선으로 지은 판(말풍선, 사진 타일)은 결 좌표가 돌아가 있어 빛이 흐르지 않았다
wt = world.node_tree; wout = next(n for n in wt.nodes if n.type == 'OUTPUT_WORLD')
wc = wt.nodes.new('ShaderNodeTexCoord'); wz = wt.nodes.new('ShaderNodeSeparateXYZ'); wt.links.new(wc.outputs['Generated'], wz.inputs['Vector'])
wr = wt.nodes.new('ShaderNodeMapRange'); wr.interpolation_type = 'SMOOTHSTEP'
wr.inputs['From Min'].default_value = 0.1; wr.inputs['From Max'].default_value = 0.8; wr.inputs['To Min'].default_value = 0.0; wr.inputs['To Max'].default_value = 1.0
wt.links.new(wz.outputs['Z'], wr.inputs['Value'])
up = wt.nodes.new('ShaderNodeBackground'); up.inputs['Color'].default_value = (1.0, 0.985, 0.96, 1.0); up.inputs['Strength'].default_value = 8.0
dn = wt.nodes.new('ShaderNodeBackground'); dn.inputs['Color'].default_value = lin('#FED027'); dn.inputs['Strength'].default_value = 0.7
wm = wt.nodes.new('ShaderNodeMixShader'); wt.links.new(wr.outputs['Result'], wm.inputs['Fac']); wt.links.new(dn.outputs[0], wm.inputs[1]); wt.links.new(up.outputs[0], wm.inputs[2])
lp = wt.nodes.new('ShaderNodeLightPath'); wm2 = wt.nodes.new('ShaderNodeMixShader')
wt.links.new(lp.outputs['Is Glossy Ray'], wm2.inputs['Fac']); wt.links.new(bg.outputs[0], wm2.inputs[1]); wt.links.new(wm.outputs[0], wm2.inputs[2])
wt.links.new(wm2.outputs[0], wout.inputs['Surface'])

# ── 카메라: 멀리서 긴 초점으로 조금 내려다본다(원천과 같은 고도 · 렌즈 · 거리). 판 크기만 오브제 하나에 맞춘다 ──
DIST = 2.32; ELEV = math.radians(19)
cd = bpy.data.cameras.new('cam'); cd.lens = 85; cd.sensor_fit = 'HORIZONTAL'; cd.sensor_width = W / PXMM
cam = bpy.data.objects.new('cam', cd); col.objects.link(cam); scene.camera = cam
cd.dof.use_dof = True; cd.dof.focus_distance = DIST; cd.dof.aperture_fstop = 14.0


def rest_box(k):
    """쉬는 모습의 화면 범위(px, 위에서부터): x0, y0, x1, y1."""
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in SOLID_REST[k] for v in o.data.vertices]
    uv = [world_to_camera_view(scene, cam, q) for q in pts]
    return [min(q.x for q in uv) * W, (1 - max(q.y for q in uv)) * H, max(q.x for q in uv) * W, (1 - min(q.y for q in uv)) * H]


def aim(k):
    """그 오브제 쪽으로 카메라를 옮긴다: 쉬는 모습의 가로 가운데를 판 가운데에, 바닥의 원점을 BASE_ROW 줄에 둔다."""
    pose(k, 0); bpy.context.view_layer.update()
    pts = [o.matrix_world @ v.co for o in SOLID_REST[k] for v in o.data.vertices]
    cx = (min(q.x for q in pts) + max(q.x for q in pts)) / 2
    AIM = Vector((cx, 0.0, 0.062))
    cam.location = AIM + Vector((0.0, -DIST * math.cos(ELEV), DIST * math.sin(ELEV)))
    cam.rotation_euler = (AIM - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cd.shift_x = 0.0; cd.shift_y = 0.0; bpy.context.view_layer.update()
    o0 = world_to_camera_view(scene, cam, Vector((cx, 0.0, 0.0)))
    cd.shift_y = (BASE_ROW - (1 - o0.y) * H) / W
    bx = rest_box(k); cd.shift_x = ((bx[0] + bx[2]) / 2 - W / 2) / W
    bpy.context.view_layer.update()
    return rest_box(k)


# ── 굽기 설정 ──
r = scene.render; r.engine = 'CYCLES'
r.resolution_x = W; r.resolution_y = H; r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGBA'; r.image_settings.color_depth = '8'; r.film_transparent = True
r.use_persistent_data = True
scene.display_settings.display_device = 'sRGB'
try: scene.view_settings.view_transform = VIEW
except Exception as e: print('보기 변환 실패', e)
scene.view_settings.exposure = float(os.environ.get('JELLY_EXPOSURE', '0.1'))
c = scene.cycles; c.samples = SPP; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.01
c.max_bounces = 24; c.transmission_bounces = 16; c.volume_bounces = 2; c.glossy_bounces = 6; c.diffuse_bounces = 3; c.transparent_max_bounces = 8
c.caustics_reflective = False; c.caustics_refractive = False; c.blur_glossy = 0.0; c.use_denoising = True; c.seed = 7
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
print('장치', dev, '· 샘플', SPP, '·', W, 'x', H, '· 보기', VIEW, '· 세계', WORLD)


def frame_box(k, f):
    """f번째 프레임에서 보이는 조각들의 화면 범위(px, 출렁임까지 든 꼭짓점 그대로)."""
    import numpy as np
    pose(k, f); dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    Mi = cam.matrix_world.normalized().inverted(); R = np.array(Mi.to_3x3()); tr = np.array(Mi.translation)
    fr = cam.data.view_frame(scene=scene); fz = abs(fr[0].z)
    box = [1e9, 1e9, -1e9, -1e9]
    for o in ALL[k]:
        if o.hide_render: continue
        oe = o.evaluated_get(dg); me = oe.to_mesh()
        P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3)
        Mw = np.array(oe.matrix_world); P = P @ Mw[:3, :3].T + Mw[:3, 3]
        oe.to_mesh_clear()
        L = P @ R.T + tr; z = -L[:, 2]
        x = (L[:, 0] * fz / z - fr[2].x) / (fr[1].x - fr[2].x) * W
        y = (1 - (L[:, 1] * fz / z - fr[1].y) / (fr[0].y - fr[1].y)) * H
        box = [min(box[0], x.min()), min(box[1], y.min()), max(box[2], x.max()), max(box[3], y.max())]
    return [float(v) for v in box]


import time
if MODE == 'measure':
    rep = {}
    for k in ONLY:
        rb = aim(k)
        boxes = [frame_box(k, f) for f in range(N)]
        un = [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)]
        at = [min(range(N), key=lambda f: boxes[f][0]), min(range(N), key=lambda f: boxes[f][1]),
              max(range(N), key=lambda f: boxes[f][2]), max(range(N), key=lambda f: boxes[f][3])]
        rep[k] = {'rest': [round(v, 1) for v in rb], 'rest_v': [round(v, 1) for v in boxes[0]], 'end': [round(v, 1) for v in boxes[-1]],
                  'all': [round(v, 1) for v in un], 'all_at_frame': at, 'shift': [round(cd.shift_x, 4), round(cd.shift_y, 4)]}
        if k == 'desk':   # 연필이 타일 앞면(출렁임 전)과 바닥을 파고들지 않는지: 프레임마다 앞면까지 · 바닥까지 남은 거리(mm)
            gaps = []
            for f in range(N):
                P = pen_pts(pen_pose(f / FPS))
                gaps.append((round((DFACE - max(p.y for p in P)) * 1000, 2), round((min(p.z for p in P) - FLOOR_L) * 1000, 2)))
            rep[k]['pen_face_mm_min'] = min(g[0] for g in gaps); rep[k]['pen_floor_mm_min'] = min(g[1] for g in gaps)
            rep[k]['pen_gaps_first8'] = gaps[:8]
        print(k, rep[k])
    json.dump({'w': W, 'h': H, 'base_row': BASE_ROW, 'obj': rep}, open(os.path.join(OUT, 'measure.json'), 'w'), indent=1)
elif MODE == 'still':
    for k in ONLY:
        aim(k)
        for tag, f in (('rest', 0), ('end', N - 1)):
            pose(k, f); t0 = time.time()
            r.filepath = os.path.join(OUT, '%s-%s.png' % (k, tag)); bpy.ops.render.render(write_still=True)
            print('굽기', k, tag, '%.1f초' % (time.time() - t0))
elif MODE == 'clip':
    only = [int(a) for a in os.environ.get('JELLY_FRAMES', '').split(',') if a] or range(N)
    for k in ONLY:
        aim(k); os.makedirs(os.path.join(OUT, k), exist_ok=True)
        for f in only:
            pose(k, f); t0 = time.time()
            r.filepath = os.path.join(OUT, k, 'f_%03d.png' % f); bpy.ops.render.render(write_still=True)
            print('굽기', k, f, '%.1f초' % (time.time() - t0))
print('끝', MODE)
