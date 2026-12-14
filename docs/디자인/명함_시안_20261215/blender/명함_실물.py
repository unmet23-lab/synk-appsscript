# 명함 세 시안의 실물 사진. 실제 크기(90×50mm, 미터 단위)의 종이 판에 render.cjs가 구운 면 그림을 입히고 같은 바닥과 노출에서 찍는다.
#
#   blender -b --factory-startup -P 명함_실물.py -- <면 그림 폴더> <나갈 폴더> <A|B|C|A-edge|B-edge> [가로=2400] [샘플=256] [미리보기=0]
#
#   A: 검정 앞면(형압) 여덟 장 묶음과 흰 뒷면 한 장. 검정 판지와 흰 판지를 붙인 합지이고 옆면은 검정으로 칠한다.
#   B: 두꺼운 흰 종이(0.6mm) 열여섯 장 묶음과 뒷면 한 장. 옆면은 노란 엣지 칠(#fed027).
#   C: 세로 앞면 셋과 뒷면 하나를 나란히. 코팅지 사진 인쇄.
#   A-edge, B-edge: 옆면이 보이게 낮게 다가간 사진.
# 면 그림은 도련 2mm를 포함한 94×54mm(세로 54×94mm) 그림이고 재단 안쪽만 판 위에 놓는다.
# 노출은 모든 장면이 같다(+0.45). 바닥과 빛의 세기가 같아 세 시안의 밝기를 그대로 견줄 수 있다. 빛의 방향만 A가 다르다(아래 「빛」).
#
# 12-15 교차 검수(카본 높음) 기각을 받아 고친 것:
#   바닥이 결 없는 CG 회색 판 같다 → 큰 얼룩과 고운 종이 올이 있는 바닥, 카드 종이에도 올과 아주 옅은 얼룩.
#   작은 글이 심도로 뭉개져 AI 글 깨짐처럼 보인다 → 조리개 f/22(옆면 접사는 f/16), 초점은 작은 글이 있는 카드에.
#   검정 카드가 흰 카드 모서리 위에 수평으로 떠 있다 → 카드끼리 겹치지 않게 놓는다.
#   검정 카드 옆면의 흰 속살이 싸 보인다 → A 옆면은 검정 엣지 칠.
#   묶음이 코스터 대여섯 장 같다 → 카드를 얇게(B 0.6mm) 하고 장수를 늘린다.
#   맨 아랫단 이음새가 점선처럼 끊긴다 → 바닥과 카드 밑면, 카드와 카드가 같은 높이에서 겹쳐 생긴 깜빡임이라 바닥을 20㎛ 내리고 장마다 4㎛ 띄운다.
#   형압이 고무처럼 부풀어 보인다 → 흐린 가장자리 대신 0.25mm 폭으로 곧게 내려가는 벽과 평평한 바닥(끌로 판 듯한 홈).
# 두 번째 검수(같은 약점이 두 판 이어짐: 「무지 회색 바닥과 평평한 빛의 3D 목업 티」, 「매끈한 플라스틱 블록 같은 옆면」)를 받아 고친 것:
#   빛 → 크고 무른 면광 대신 낮게 드는 햇빛(각도 2.5도)과 하늘빛. 바닥과 종이의 결, 형압의 벽이 그늘로 선다.
#   바닥 → 따뜻한 밝은 회색의 두꺼운 종이. 몇 mm 너울과 1mm 안쪽 알갱이가 낮은 빛에 보인다.
#   종이 → 1~3mm 너울(코클)과 올. 흰 판지는 손으로 만지면 느껴질 만큼.
#   묶음 → 장마다 0.1mm 안팎으로 어긋나고 맨 윗장은 조금 돌아가 있다. 모서리는 0.08mm 둥글고 칠은 장마다 조금씩 다르다.
#   옆면 접사 → 둘 다 뒤쪽 구석에 창틀 그늘을 걸친다.
# 세 번째 검수(「종이 한 장이 우드락처럼 두껍고 장 사이 흰 줄이 들쭉날쭉하다」, 「맨 윗장만 들떠 삐져나온다」, 「바닥에 노란 기운이 번진다」,
#   「검정 종이가 매끈하고 형압이 묻힌다」, 「앞쪽에 잘린 흰 종이 모서리가 끼어든다」)를 받아 고친 것:
#   모서리 → 0.08mm로 둥글린 모서리가 햇빛을 받아 장마다 흰 줄로 번쩍였다. 0.03mm로 줄이고, 장 사이는 칠이 얇아지고 틈에 그늘이 지는
#            가는 어두운 선으로 읽히게 한다(칠 색은 위아래 끝에서 조금 어둡고, 윤은 조금 죽는다).
#   묶음 → 엣지 칠은 묶은 채 칠하므로 장마다 어긋남을 줄인다(A 0.04mm, 흰 면이 드러나는 B는 0.012mm). 0.1mm면 아랫장의 흰 윗면이 장마다
#          햇빛에 띠로 드러난다. 맨 윗장도 아주 조금만 돌고, B의 칠은 앞뒷면 둘레로 0.04mm 묻어 넘어온다.
#   노랑 → 옆면에서 바닥으로 튀는 빛만 채도를 낮춘다(사진에 찍히는 옆면 색은 그대로).
#   검정 종이 → 조금 덜 꺼진 검정(#121212)에 옅은 윤, 눌린 자리는 더 매끈하게. 올과 펠트 자국을 키운다. 흰 판지에도 펠트 자국을 더한다.
#   A 옆면 접사 → 앞쪽 흰 카드를 뺀다.
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
TEX, OUT, SHOT = argv[0], argv[1], argv[2]
W = int(argv[3]) if len(argv) > 3 else 2400
SPP = int(argv[4]) if len(argv) > 4 else 256
PREVIEW = len(argv) > 5 and argv[5] == '1'
H = W * 2 // 3
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection
rng = random.Random(15)


def lin(hexs):
    h = hexs.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v) + (1.0,)


def principled(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def put(b, key, val):
    if key in b.inputs: b.inputs[key].default_value = val


def new_mat(name, color='#ffffff', rough=0.8, sheen=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = principled(m)
    put(b, 'Base Color', lin(color)); put(b, 'Roughness', rough); put(b, 'Sheen Weight', sheen); put(b, 'Sheen Roughness', 0.6)
    put(b, 'Specular IOR Level', 0.35)
    return m


def noise(nt, scale, detail=4.0, rough=0.55):
    co = nt.nodes.new('ShaderNodeTexCoord')
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    nt.links.new(co.outputs['Object'], n.inputs['Vector'])
    return n


def remap(nt, sock, lo, hi, a=0.3, b=0.7):
    r = nt.nodes.new('ShaderNodeMapRange'); r.clamp = True
    r.inputs['From Min'].default_value = a; r.inputs['From Max'].default_value = b
    r.inputs['To Min'].default_value = lo; r.inputs['To Max'].default_value = hi
    nt.links.new(sock, r.inputs['Value'])
    return r.outputs['Result']


def multiply_color(nt, color_sock_or_value, factor_sock):
    """바탕색에 회색 값(얼룩)을 곱한다. Mix 노드는 같은 이름 소켓이 종류별로 있어 번호로 고른다: 0 비율, 6 색 A, 7 색 B, 출력 2."""
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
    mx.inputs[0].default_value = 1.0
    if isinstance(color_sock_or_value, tuple): mx.inputs[6].default_value = color_sock_or_value
    else: nt.links.new(color_sock_or_value, mx.inputs[6])
    nt.links.new(factor_sock, mx.inputs[7])
    return mx.outputs[2]


def fibre(m, strength=0.06, scale=2600.0, normal_in=None):
    """종이 올: 아주 고운 잡음을 범프로. normal_in이 있으면 그 노멀 위에 얹는다."""
    nt = m.node_tree; b = principled(m)
    tx = noise(nt, scale, 6.0, 0.62)
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = strength; bp.inputs['Distance'].default_value = 0.00004
    nt.links.new(tx.outputs['Fac'], bp.inputs['Height'])
    if normal_in is not None: nt.links.new(normal_in, bp.inputs['Normal'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return bp


def paper_bump(m, fine=0.10, cockle=0.0, normal_in=None, fine_scale=2600.0, felt=0.0):
    """종이 결: cockle은 1~3mm 너울(판지가 고르게 마르지 않아 생기는 낮은 기복), felt는 1mm 안팎의 펠트 자국(판지를 뜰 때 담요가 남긴 무른 결),
    fine은 올. normal_in이 있으면 그 위에 얹는다."""
    nt = m.node_tree; b = principled(m); nrm = normal_in
    if cockle:
        tx = noise(nt, 240.0, 3.0, 0.5)
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = cockle; bp.inputs['Distance'].default_value = 0.00012
        nt.links.new(tx.outputs['Fac'], bp.inputs['Height'])
        if nrm is not None: nt.links.new(nrm, bp.inputs['Normal'])
        nrm = bp.outputs['Normal']
    if felt:
        tx = noise(nt, 900.0, 4.0, 0.6)
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = felt; bp.inputs['Distance'].default_value = 0.00006
        nt.links.new(tx.outputs['Fac'], bp.inputs['Height'])
        if nrm is not None: nt.links.new(nrm, bp.inputs['Normal'])
        nrm = bp.outputs['Normal']
    tx = noise(nt, fine_scale, 6.0, 0.62)
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = fine; bp.inputs['Distance'].default_value = 0.00004
    nt.links.new(tx.outputs['Fac'], bp.inputs['Height'])
    if nrm is not None: nt.links.new(nrm, bp.inputs['Normal'])
    nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return bp


def image(path, non_color=False):
    im = bpy.data.images.load(path, check_existing=True)
    if non_color: im.colorspace_settings.name = 'Non-Color'
    return im


def printed(name, img_path, rough=0.78, coat=0.0, strength=0.10, mottle=0.018, cockle=0.0, felt=0.0, wrap=None):
    """인쇄된 면: 면 그림을 바탕색으로, 종이 결(너울과 올)과 아주 옅은 얼룩(mottle)을 얹는다.
    wrap=(칠 색, 판 가로, 판 세로, 폭)이면 면 둘레의 그 폭에 엣지 칠이 묻어 있다(묶어 칠할 때 칠이 모서리를 살짝 넘어온다)."""
    m = new_mat(name, rough=rough); nt = m.node_tree; b = principled(m)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(img_path); t.interpolation = 'Cubic'
    col_out = t.outputs['Color']
    if mottle:
        col_out = multiply_color(nt, col_out, remap(nt, noise(nt, 260.0, 3.0).outputs['Fac'], 1.0 - mottle, 1.0))
    if wrap:
        hexw, w, h, d = wrap
        tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        over = []
        for axis, half in (('X', w / 2), ('Y', h / 2)):
            ab = nt.nodes.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'; nt.links.new(sep.outputs[axis], ab.inputs[0])
            sb = nt.nodes.new('ShaderNodeMath'); sb.operation = 'SUBTRACT'; nt.links.new(ab.outputs['Value'], sb.inputs[0]); sb.inputs[1].default_value = half - d
            over.append(sb.outputs['Value'])
        mxn = nt.nodes.new('ShaderNodeMath'); mxn.operation = 'MAXIMUM'; nt.links.new(over[0], mxn.inputs[0]); nt.links.new(over[1], mxn.inputs[1])
        gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; nt.links.new(mxn.outputs['Value'], gt.inputs[0]); gt.inputs[1].default_value = 0.0
        mw = nt.nodes.new('ShaderNodeMix'); mw.data_type = 'RGBA'; mw.blend_type = 'MIX'
        nt.links.new(gt.outputs['Value'], mw.inputs[0]); nt.links.new(col_out, mw.inputs[6]); mw.inputs[7].default_value = lin(hexw)
        col_out = mw.outputs[2]
    nt.links.new(col_out, b.inputs['Base Color'])
    if coat: put(b, 'Coat Weight', coat); put(b, 'Coat Roughness', 0.35)
    paper_bump(m, fine=strength, cockle=cockle, felt=felt)
    return m


def chisel_mask(path, width_px=6):
    """형압 높이 지도: 심볼 가장자리에서 안쪽으로 width_px(600dpi에서 6px ≈ 0.25mm) 동안 곧게 내려가고 그 안은 평평하다.
    흐린 가장자리(가우스)는 어깨가 둥글어 고무처럼 부풀어 보였다. 깎기를 거듭해 벽을 세우고 한 번만 가볍게 흐린다."""
    im = image(path, non_color=True)
    w, h = im.size
    buf = np.empty(w * h * 4, dtype=np.float32); im.pixels.foreach_get(buf)
    cur = (buf.reshape(h, w, 4)[..., 0] > 0.5).astype(np.float32)
    acc = np.zeros_like(cur)
    for i in range(width_px):
        acc += cur
        p = np.pad(cur, 1, mode='edge')
        near = [p[1:-1, 1:-1], p[:-2, 1:-1], p[2:, 1:-1], p[1:-1, :-2], p[1:-1, 2:]]
        if i % 2: near += [p[:-2, :-2], p[:-2, 2:], p[2:, :-2], p[2:, 2:]]   # 십자와 네모를 번갈아 깎아 모서리를 팔각에 가깝게
        cur = np.minimum.reduce(near)
    a = acc / width_px
    for axis in (0, 1):
        pad = np.pad(a, [(1, 1) if i == axis else (0, 0) for i in range(2)], mode='edge')
        a = (np.take(pad, range(0, pad.shape[axis] - 2), axis=axis) + np.take(pad, range(1, pad.shape[axis] - 1), axis=axis) + np.take(pad, range(2, pad.shape[axis]), axis=axis)) / 3.0
    out = bpy.data.images.new('deboss_height', w, h, alpha=False, float_buffer=True)
    out.colorspace_settings.name = 'Non-Color'
    out.pixels.foreach_set(np.stack([a, a, a, np.ones_like(a)], -1).astype(np.float32).ravel())
    return out


_mask_cache = {}


def black_deboss(name, mask_path):
    """검정 종이 앞면: 잉크 없이 심볼만 0.2mm 눌러 찍는다. 눌린 바닥은 종이가 다져져 살짝 매끈해진다."""
    m = new_mat(name, '#121212', rough=0.74, sheen=0.06); nt = m.node_tree; b = principled(m)
    put(b, 'Specular IOR Level', 0.28)   # 옅은 윤: 결과 눌린 벽이 낮은 햇빛에 선다. 더 세면 낮은 각도에서 밝은 바닥이 비쳐 회색으로 뜬다
    if mask_path not in _mask_cache: _mask_cache[mask_path] = chisel_mask(mask_path)
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = _mask_cache[mask_path]; t.interpolation = 'Cubic'; t.extension = 'EXTEND'
    bp = nt.nodes.new('ShaderNodeBump'); bp.invert = True; bp.inputs['Strength'].default_value = 1.0; bp.inputs['Distance'].default_value = 0.0002
    nt.links.new(t.outputs['Color'], bp.inputs['Height'])
    rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.74; rr.inputs['To Max'].default_value = 0.46
    nt.links.new(t.outputs['Color'], rr.inputs['Value']); nt.links.new(rr.outputs['Result'], b.inputs['Roughness'])
    paper_bump(m, fine=0.42, cockle=0.2, felt=0.16, normal_in=bp.outputs['Normal'])
    return m


def edge_paint(name, hexs, rough, vary=0.05, t=None, bounce_sat=1.0):
    """엣지 칠: 옆면을 한 색으로 칠한다. 칠이 종이 올을 반쯤 덮고, 묶어 칠해도 종이마다 먹는 양이 달라 장마다 밝기와 윤이 조금씩 다르다.
    t(판 두께)를 주면 옆면의 위아래 끝(이음매 쪽 각 11%)에서 칠 색이 조금 어둡고 윤이 죽어, 장 사이가 가는 어두운 선으로 읽힌다
    (모서리에서 칠이 얇아지고 장 사이 틈에 그늘이 진다). bounce_sat < 1이면 다른 면으로 튀는 빛(확산 광선)에서만 채도를 낮춘다:
    카메라에 찍히는 칠 색은 그대로 두고 바닥에 번지는 색만 누른다."""
    m = new_mat(name, hexs, rough=rough); nt = m.node_tree; b = principled(m)
    oi = nt.nodes.new('ShaderNodeObjectInfo')
    col = multiply_color(nt, lin(hexs), remap(nt, oi.outputs['Random'], 1.0 - vary, 1.0 + vary * 0.4, 0.0, 1.0))
    rgh = remap(nt, oi.outputs['Random'], rough - 0.07, rough + 0.07, 0.0, 1.0)
    if t:
        tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
        ab = nt.nodes.new('ShaderNodeMath'); ab.operation = 'ABSOLUTE'
        nt.links.new(sep.outputs['Z'], ab.inputs[0])
        col = multiply_color(nt, col, remap(nt, ab.outputs['Value'], 1.0, 0.62, t / 2 * 0.78, t / 2))
        mx = nt.nodes.new('ShaderNodeMath'); mx.operation = 'MAXIMUM'
        nt.links.new(rgh, mx.inputs[0]); nt.links.new(remap(nt, ab.outputs['Value'], 0.0, 0.95, t / 2 * 0.78, t / 2), mx.inputs[1])
        rgh = mx.outputs['Value']
    nt.links.new(col, b.inputs['Base Color'])
    nt.links.new(rgh, b.inputs['Roughness'])
    fibre(m, strength=0.08, scale=3400.0)
    if bounce_sat < 1.0:
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        hs = nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = bounce_sat; hs.inputs['Value'].default_value = 0.85
        nt.links.new(col, hs.inputs['Color'])
        dif = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(hs.outputs['Color'], dif.inputs['Color'])
        lp = nt.nodes.new('ShaderNodeLightPath'); mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(lp.outputs['Is Diffuse Ray'], mix.inputs['Fac'])
        nt.links.new(b.outputs['BSDF'], mix.inputs[1]); nt.links.new(dif.outputs['BSDF'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


def slab(name, w, h, t, mats, uv):
    """판 하나. 재질 0 = 윗면(앞면), 1 = 아랫면(뒷면), 2 = 옆면. 뒷면은 X축으로 뒤집었을 때 바로 읽히게 위아래를 뒤집어 붙인다."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, h, t), verts=bm.verts)
    bm.normal_update()
    uvl = bm.loops.layers.uv.new('UVMap')
    u0, v0, u1, v1 = uv
    for f in bm.faces:
        n = f.normal
        f.material_index = 0 if n.z > 0.9 else 1 if n.z < -0.9 else 2
        for l in f.loops:
            x, y = l.vert.co.x / w + 0.5, l.vert.co.y / h + 0.5
            if f.material_index == 1: y = 1 - y
            l[uvl].uv = (u0 + x * (u1 - u0), v0 + y * (v1 - v0)) if f.material_index < 2 else (0.5, 0.5)
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    for m in mats: me.materials.append(m)
    bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = 0.00003; bv.segments = 2; bv.limit_method = 'ANGLE'
    bv.material = 2   # 모서리 둥근 면은 옆면 재질(엣지 칠이 모서리를 살짝 감싼다)
    for p in me.polygons: p.use_smooth = False
    return o


LAND, PORT = (0.090, 0.050), (0.050, 0.090)
UV_L = (2 / 94, 2 / 54, 92 / 94, 52 / 54)
UV_P = (2 / 54, 2 / 94, 52 / 54, 92 / 94)
GAP = 0.000004   # 쌓인 카드 사이 4㎛: 같은 높이의 면이 겹쳐 이음새가 점선처럼 깜빡이지 않게


def card(name, size, t, mats, uv, x, y, z, rot, flip=False):
    o = slab(name, size[0], size[1], t, mats, uv)
    o.rotation_euler = (math.pi if flip else 0.0, 0.0, math.radians(rot))
    o.location = (x, y, z + t / 2)
    return o


def stack(prefix, n, size, t, mats, uv, x, y, rot, jitter_mm=0.04, jitter_deg=0.06, top=None, top_off=(0.0, 0.0, 0.0)):
    """묶음. 장마다 jitter만큼 어긋나고, 맨 윗장은 top_off(mm, mm, 도)만큼 밀리고 돈다(한 장 집었다 놓은 자리).
    엣지 칠은 묶은 채 칠하므로 어긋남이 아주 작다. 0.1mm만 어긋나도 아랫장의 흰 윗면이 장마다 띠로 드러났다(세 번째 검수)."""
    z = 0.0
    for i in range(n):
        last = i == n - 1
        if last: dx, dy, dr = top_off[0] / 1000, top_off[1] / 1000, top_off[2]
        else: dx, dy, dr = rng.uniform(-jitter_mm, jitter_mm) / 1000, rng.uniform(-jitter_mm, jitter_mm) / 1000, rng.uniform(-jitter_deg, jitter_deg)
        card(f'{prefix}{i}', size, t, top if (last and top) else mats, uv, x + dx, y + dy, z, rot + dr)
        z += t + GAP
    return z


def tex(f):
    p = os.path.join(TEX, f + '.png')
    if not os.path.exists(p): raise SystemExit('면 그림이 없다: ' + p)
    return p


# ── 바닥: 따뜻한 밝은 회색의 두꺼운 종이. 큰 얼룩(몇 cm), 몇 mm 너울, 1mm 안쪽 알갱이와 올이 있고 낮은 햇빛에 결이 선다.
#    카드 밑면과 겹치지 않게 20㎛ 내린다. 점이 촘촘히 박힌 무늬(구멍, 기공)는 만들지 않는다: 잡음은 모두 부드러운 너울이다. ──
bpy.ops.mesh.primitive_plane_add(size=1.6, location=(0, 0, -0.00002))
floor = bpy.context.active_object; floor.name = 'floor'
FLOOR = '#d3d0cb'
fm = new_mat('floor', FLOOR, rough=0.92); floor.data.materials.append(fm)
fnt = fm.node_tree; fb = principled(fm)
big, mid = noise(fnt, 3.0, 2.0, 0.5), noise(fnt, 26.0, 5.0, 0.55)
mm_ = fnt.nodes.new('ShaderNodeMath'); mm_.operation = 'MULTIPLY'
fnt.links.new(remap(fnt, big.outputs['Fac'], 0.93, 1.05), mm_.inputs[0]); fnt.links.new(remap(fnt, mid.outputs['Fac'], 0.975, 1.02), mm_.inputs[1])
fnt.links.new(multiply_color(fnt, lin(FLOOR), mm_.outputs['Value']), fb.inputs['Base Color'])
fnt.links.new(remap(fnt, mid.outputs['Fac'], 0.88, 0.95), fb.inputs['Roughness'])
relief = noise(fnt, 180.0, 4.0, 0.55)
rb = fnt.nodes.new('ShaderNodeBump'); rb.inputs['Strength'].default_value = 0.16; rb.inputs['Distance'].default_value = 0.0004
fnt.links.new(relief.outputs['Fac'], rb.inputs['Height'])
grain = fibre(fm, strength=0.32, scale=1100.0, normal_in=rb.outputs['Normal'])
fibre(fm, strength=0.10, scale=4200.0, normal_in=grain.outputs['Normal'])

# ── 카드 ──
FOCUS = None
if SHOT in ('A', 'A-edge'):
    T = 0.0007
    side = edge_paint('A_side', '#0c0c0c', 0.62, t=T)   # 옅은 윤이 있는 검정 칠. 이음매 쪽은 윤이 죽어 장마다 가는 선이 선다
    front = [black_deboss('A_front', tex('A-front-mask')), printed('A_back_hidden', tex('A-back'), cockle=0.22, strength=0.40, felt=0.14), side]
    back_up = [black_deboss('A_front2', tex('A-front-mask')), printed('A_back', tex('A-back'), rough=0.82, cockle=0.22, strength=0.40, felt=0.14), side]
    if SHOT == 'A':
        card('A_back_card', LAND, T, back_up, UV_L, -0.034, -0.030, 0.0, 7.0, flip=True)
        stack('A_s', 8, LAND, T, front, UV_L, 0.040, 0.030, -8.0, top_off=(0.4, -0.3, 0.9))
        AIM, DIST, ELEV, AZ = Vector((0.003, 0.0, 0.0)), 0.47, 44.0, -12.0
        FOCUS = Vector((-0.034, -0.030, 0.0))
    else:
        z = stack('A_s', 14, LAND, T, front, UV_L, 0.0, 0.0, -4.0, top_off=(0.25, 0.15, 0.35))
        AIM, DIST, ELEV, AZ = Vector((-0.010, -0.016, z * 0.6)), 0.30, 27.0, -24.0
elif SHOT in ('B', 'B-edge'):
    T = 0.0006
    yellow = edge_paint('B_edge', '#fed027', 0.62, t=T, bounce_sat=0.35)
    put(principled(yellow), 'Specular IOR Level', 0.22)   # 칠은 무광에 가깝다. 윤이 세면 햇빛 아래 노랑이 허옇게 뜬다
    wrap = ('#fed027', LAND[0], LAND[1], 0.00004)   # 칠이 앞뒷면 둘레로 0.04mm 묻어 넘어온다
    front = [printed('B_front', tex('B-front'), rough=0.84, cockle=0.32, strength=0.40, felt=0.12, wrap=wrap), printed('B_back_h', tex('B-back'), rough=0.84, cockle=0.32, strength=0.40, felt=0.12, wrap=wrap), yellow]
    if SHOT == 'B':
        stack('B_s', 16, LAND, T, front, UV_L, -0.024, 0.014, -6.0, jitter_mm=0.012, jitter_deg=0.01, top_off=(0.15, 0.1, 0.25))
        card('B_back_card', LAND, T, front, UV_L, 0.048, -0.040, 0.0, 8.0, flip=True)
        AIM, DIST, ELEV, AZ = Vector((0.010, -0.010, 0.002)), 0.52, 38.0, -12.0
        FOCUS = Vector((0.040, -0.048, 0.0))
    else:
        z = stack('B_s', 20, LAND, T, front, UV_L, 0.0, 0.0, -4.0, jitter_mm=0.012, jitter_deg=0.01, top_off=(0.08, 0.05, 0.08))
        AIM, DIST, ELEV, AZ = Vector((-0.010, -0.016, z * 0.6)), 0.30, 30.0, -24.0
elif SHOT == 'C':
    T = 0.0004
    side = new_mat('C_side', '#f4f4f2', rough=0.9)
    xs = [-0.0915, -0.0305, 0.0305, 0.0915]
    rots = [3.0, -1.5, 2.0, -2.5]
    names = ['C-front-korean', 'C-front-ai', 'C-front-studio']
    for i, nm in enumerate(names):
        mats = [printed('C_' + nm, tex(nm), rough=0.42, strength=0.03, mottle=0.008), printed('C_back_' + nm, tex('C-back'), rough=0.42, strength=0.03, mottle=0.008), side]
        card(nm, PORT, T, mats, UV_P, xs[i], 0.0, 0.0, rots[i])
    mats = [printed('C_front_hidden', tex('C-front-korean'), rough=0.42, strength=0.03, mottle=0.008), printed('C_back', tex('C-back'), rough=0.42, strength=0.03, mottle=0.008), side]
    card('C-back', PORT, T, mats, UV_P, xs[3], 0.0, 0.0, rots[3], flip=True)
    AIM, DIST, ELEV, AZ = Vector((0.0, -0.004, 0.0)), 0.61, 62.0, 0.0
else:
    raise SystemExit('모르는 장면: ' + SHOT)

# ── 빛: 창으로 낮게 드는 햇빛(해 각도 2.5도라 그림자 끝이 살짝 무르다)과 하늘빛(사방에서 오는 약한 빛).
#    B와 C는 왼쪽 앞에서 들어 노란 옆면과 사진이 밝게 선다. A는 왼쪽(조금 뒤)에서 들인다. 빛이 사진 아래(앞)에서 오면
#    눌린 홈이 볼록하게 읽히는 착시가 있고(12-15 「형압이 고무처럼 부풀어 보인다」), 뒤에서 오면 흰 카드 앞 모서리 아래로
#    그림자가 떨어져 검은 테처럼 보였다(두 번째 검수). 왼쪽에서 들면 홈의 왼 벽이 그늘, 오른 벽이 밝아 눌린 자국으로 읽히고
#    그림자는 오른쪽으로 빠진다. 방위각은 +x에서 반시계로 잰 「빛이 오는 쪽」이다. ──
SUN = {'A': (165.0, 30.0), 'A-edge': (160.0, 28.0), 'B': (215.0, 32.0), 'B-edge': (212.0, 30.0), 'C': (215.0, 34.0)}
SUN_POWER, SKY = 2.6, 0.20


def sun(az_deg, el_deg, power, angle_deg=2.5):
    d = bpy.data.lights.new('sun', 'SUN'); d.energy = power; d.angle = math.radians(angle_deg); d.color = (1.0, 0.972, 0.935)
    o = bpy.data.objects.new('sun', d); col.objects.link(o)
    az, el = math.radians(az_deg), math.radians(el_deg)
    to_sun = Vector((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
    o.rotation_euler = (-to_sun).to_track_quat('-Z', 'Y').to_euler()
    return to_sun


if os.environ.get('CARD_SUN'):   # 견줄 때만: 햇빛 방위각,고도를 바꿔 본다(예: CARD_SUN=165,22)
    SUN[SHOT] = tuple(float(v) for v in os.environ['CARD_SUN'].split(','))
TO_SUN = sun(*SUN[SHOT], SUN_POWER)


def flag(px, py, angle_deg, t=0.35, keep_lit=(0.0, 0.0)):
    """창틀 그늘: 해와 바닥 사이에 큰 판을 세워, 그늘 가장자리가 바닥의 (px, py)를 angle_deg 방향으로 지나게 한다.
    판은 카메라에 보이지 않고 그늘만 드리운다. keep_lit 쪽(카드 자리)은 빛이 드는 쪽으로 남긴다."""
    d = TO_SUN.normalized()
    u = Vector((math.cos(math.radians(angle_deg)), math.sin(math.radians(angle_deg)), 0.0))
    u1 = (u - d * u.dot(d)).normalized(); v = d.cross(u1).normalized()
    P = Vector((px, py, 0.0)); Q = P + d * t
    C = Vector((keep_lit[0], keep_lit[1], 0.0)); H = C + d * (Q - C).dot(d)
    side = -1.0 if (H - Q).dot(v) > 0 else 1.0
    me = bpy.data.meshes.new('flag'); bm = bmesh.new()
    L = 3.0
    vs = [bm.verts.new(Q + u1 * a + v * side * b) for a, b in ((-L, 0.0), (L, 0.0), (L, L), (-L, L))]
    bm.faces.new(vs); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('flag', me); col.objects.link(o)
    o.visible_camera = False; o.visible_glossy = False
    m = new_mat('flag_m', '#202020', rough=1.0); me.materials.append(m)
    return o


# 그늘 자리: 카드에는 해가 들고, 비어 있는 구석 하나에 창틀 그늘이 비스듬히 걸친다.
FLAGS = {'A': (-0.070, 0.075, 40.0, (0.0, 0.0)), 'B': (0.090, 0.080, -40.0, (0.0, 0.0)), 'C': (-0.150, 0.075, 25.0, (0.0, 0.0)),
         'A-edge': (0.060, 0.060, -50.0, (0.0, 0.0)), 'B-edge': (0.060, 0.060, -50.0, (0.0, 0.0))}
if SHOT in FLAGS and os.environ.get('CARD_FLAG', '1') != '0':
    fx, fy, fa, keep = FLAGS[SHOT]; flag(fx, fy, fa, keep_lit=keep)
world = bpy.data.worlds.new('w'); scene.world = world
try: world.use_nodes = True
except Exception: pass
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.95, 0.97, 1.0, 1); bg.inputs['Strength'].default_value = SKY

# ── 카메라: 긴 초점(85mm)으로 조금 떨어져 내려다본다. 작은 글이 뭉개지지 않게 조이고, 초점은 작은 글이 있는 카드에 ──
cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 85 if SHOT in ('A', 'B', 'C') else 100; cam_d.sensor_width = 36
cam = bpy.data.objects.new('cam', cam_d); col.objects.link(cam); scene.camera = cam
el, az = math.radians(ELEV), math.radians(AZ)
cam.location = AIM + Vector((DIST * math.cos(el) * math.sin(az), -DIST * math.cos(el) * math.cos(az), DIST * math.sin(el)))
cam.rotation_euler = (AIM - cam.location).to_track_quat('-Z', 'Y').to_euler()
cam_d.dof.use_dof = True
cam_d.dof.focus_distance = ((FOCUS or AIM) - cam.location).length
cam_d.dof.aperture_fstop = 22.0 if SHOT in ('A', 'B', 'C') else 16.0

# ── 굽기 설정 ──
r = scene.render; r.engine = 'CYCLES'
r.resolution_x = W; r.resolution_y = H; r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'
r.use_persistent_data = True
scene.display_settings.display_device = 'sRGB'; scene.view_settings.view_transform = 'Standard'; scene.view_settings.look = 'None'
c = scene.cycles; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.01
c.max_bounces = 8; c.use_denoising = True
dev = 'CPU'
# 그래픽카드 초기화가 멈출 때는 환경 변수 CARD_DEVICE=CPU로 CPU에서 굽는다(12-15 노트북 GPU가 잠든 채 OptiX 준비에서 멈춤).
want = os.environ.get('CARD_DEVICE', '').upper()
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for backend in (() if want == 'CPU' else ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL')):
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

scene.view_settings.exposure = 0.45
print(f'장치 {dev} · 장면 {SHOT} · 노출 +0.45')

r.resolution_percentage = 50 if PREVIEW else 100; c.samples = 48 if PREVIEW else SPP
crop = os.environ.get('CARD_BORDER')   # 예: 0.1,0.5,0.4,0.8 (왼, 아래, 오른, 위 비율) — 결을 실제 크기로 볼 때만
if crop:
    r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = map(float, crop.split(','))
    r.use_border = True; r.use_crop_to_border = True
r.filepath = os.path.join(OUT, f'{SHOT}{"_preview" if PREVIEW else ""}{"_crop" if crop else ""}.png')
bpy.ops.render.render(write_still=True)
print('끝', r.filepath)
