# -*- coding: utf-8 -*-
# PATH 일터 체험 · 입체 시안 「나 · 출근 명찰」 장면을 짓고 굽는다(2026-12-05).
# 짙은 남색 분체 도장 직원 게시판 위에 맑은 아크릴 명찰(얇은 새틴 은색 테, 일터 색 띠, 사진 창, 종이 속지에 짙은 잉크로 쓴
# 손글씨 직무 이름)이 자석으로 4 mm 떠 있다. 고르면 명찰이 앞으로 떠 주광 쪽으로 기울고, 맺음에는 빈 이름 칸에 흰 마커 손글씨
# 이름이 남고, 남기면 투명한 계정 지갑에 들어가며, 고용주 확인에는 홀로그램 결이 한 번 흐른다.
# 장면 속 글은 모두 그림 엔진이 그린 손글씨 PNG를 그 글이 놓인 면의 재질에 알파로 섞어 쓴다(글꼴 글자 물체는 없다).
#
#   blender -b --factory-startup -P 나_장면.py -- --shot <s1-pc|s1-phone|s2|s3|s4> --clip <still|care-home|hotel-front|duty-free|record|keep|check>
#           --out <폴더> [--pct 100] [--spp 80] [--frames 1-60 | 1,30,60] [--name 파일이름]
#
#   still → <out>/<이름>.png, 클립 → <out>/frames/<이름>/0001.png …, 화면 상자 → <out>/rects/<이름>.json
#   길이는 미터(명찰 90 × 32 × 5 mm를 실제 크기로 짓는다). 굽기는 공용 그래픽카드 줄(차례.py gpu 돌리기)로만 한다.
import bpy, bmesh, math, os, sys, json, time
import numpy as np
from mathutils import Vector, Matrix, Euler
from bpy_extras.object_utils import world_to_camera_view

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(k, d=None):
    return ARGS[ARGS.index(k) + 1] if k in ARGS else d


SHOT = arg('--shot', 's1-pc'); CLIP = arg('--clip', 'still'); OUT = arg('--out')
# 「still+care-home+…」처럼 이으면 한 블렌더 안에서 차례로 굽는다. 블렌더를 새로 띄울 때마다 GPU 렌더가 두 가지 결 가운데
# 하나로 갈려(같은 장면인데 글자 가장자리가 최대 45~52 차이) 클립 첫 장이 스틸과 어긋났다. 한 블렌더 안에서는 장마다 같은 결이다.
CLIPS = CLIP.split('+'); CLIP = CLIPS[0]
PCT = int(arg('--pct', '100')); SPP = int(arg('--spp', '80')); FRAMES = arg('--frames')
VIEW = arg('--view', 'AgX'); EXPO = float(arg('--expo', '0'))
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..', '..'))
JOBS_DIR = os.path.join(REPO, 'experiences', 'path-vr', 'workday', 'jobs')
# 손글씨 재료(그림 엔진이 조판 원고를 보고 그린 이름표): RGB는 검정, 알파가 잉크의 진하기. 장면 속 글은 모두 이것으로만 쓴다
HAND_DIR = arg('--hand', 'C:/Users/q1212/Documents/SYNK-보관함/조사/디자인참고_20261106/PATH일터체험_입체_20261205/시안/손글씨/이름표')
MM = 0.001
BOARD_HEX = arg('--board', '#1b2a45')   # 렌더에서 #1c2738 안팎으로 읽히게(따뜻한 주광이 파랑을 깎는 만큼 미리 더함)
EDGE_ROUGH = float(arg('--edge-rough', '0.5'))   # 열린 명찰 옆면의 젖빛 거칠기

OPEN = {   # 사진 창: 사람이 없는 자리 사진, 자를 자리(가운데 x · y 비율, 높이에 대한 정사각 변의 비율), 사진 톤(밝기 배수, 채도 배수, 대비)
    'care-home':   dict(name='요양보호사', color='#7DB45A', photo='room.jpg',  crop=(0.50, 0.55, 0.78), tone=(1.0, 1.0, 0.20)),
    'hotel-front': dict(name='호텔 프런트', color='#3D6BC9', photo='front.jpg', crop=(0.42, 0.52, 0.90), tone=(1.0, 1.0, 0.20)),
    'duty-free':   dict(name='면세점 판매', color='#F96859', photo='shelf.jpg', crop=(0.42, 0.40, 0.62), tone=(0.66, 1.30, 0.32)),
}
COMING = {'medical-coordinator': '의료 코디네이터', 'customer-care': '고객상담', 'trade-office': '해외영업과 무역'}
INK_DARK = '#1F2328'        # 밝은 종이 속지 위 짙은 잉크
INK_WHITE = '#F3F0E8'       # 짙은 판 위 흰 페인트 마커
COMING_BOOST = float(arg('--coming-boost', '2.0'))   # 곧 열릴 판의 속지만 받는 주광 복제의 세기(주광 배수)
SHEEN = float(arg('--sheen', '0.8'))                 # 열린 명찰 앞면에 비치는 옅은 반사 띠의 세기(반사 전용 넓은 빛)

# 명찰 치수(mm). 뒷면 가운데가 원점, 앞(카메라 쪽)이 -y, 위가 +z
BW, BH, BT, BR, BEV = 90.0, 32.0, 5.0, 3.0, 0.6
FR_IN, FR_W, FR_T = 0.6, 0.9, 0.25         # 새틴 은색 테: 가장자리에서 0.6 mm 안, 폭 0.9 mm, 두께 0.25 mm(요즘 사원증 케이스처럼 얇게)
GAP = 4.0                                   # 판에서 뜬 거리(자석)
PAINT_Y = 0.03                              # 뒷면 인쇄(띠 · 종이 속지 · 사진 · 가는 선)는 뒷면 바로 뒤
IX, IZ = BW / 2 - FR_IN - FR_W, BH / 2 - FR_IN - FR_W   # 테 안쪽 반폭 · 반높이 = 43.5, 14.5

# 계정 지갑(mm): 뒷면 아래 가운데가 원점. 맑고 살짝 연기빛 도는 딱딱한 상자, 위가 열린 주머니
WW, WH, WD, WR = 108.0, 38.0, 21.0, 4.0
W_Z2 = -41.0                                  # s2에서 지갑 바닥 높이(mm)
W_FLOOR, W_WALL, W_SIDE = 9.0, 1.8, 45.8     # 바닥 높이, 앞뒤 벽 두께, 주머니 반폭
W_OFF = 2.0                                  # 판에서 뜬 거리


def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
LIT = bpy.data.collections.new('lit'); sc.collection.children.link(LIT)     # 핀 조명을 받는 물체(열린 셋 · 지갑)
RIM = bpy.data.collections.new('rim'); sc.collection.children.link(RIM)     # 테두리 빛을 받는 물체(명찰 모두 · 지갑, 판은 빼고)
COMING_LIT = bpy.data.collections.new('coming-lit'); sc.collection.children.link(COMING_LIT)   # 곧 열릴 셋의 짙은 속지(흰 마커 손글씨)만
SHEEN_RX = bpy.data.collections.new('sheen-rx'); sc.collection.children.link(SHEEN_RX)       # 옅은 반사 띠가 비치는 열린 명찰 아크릴


# ── 손글씨 ──
HAND = {}
# 작은 화면의 획 굵기 보정(PNG 픽셀 반지름): PC 첫 화면에서 23px 직무 이름의 획이 1.6px로 가늘어 종이 위 대비가 3.3~4.1 : 1에
# 그쳤다. 작게 보이는 자리만 잉크를 바깥으로 조금 불려 획을 2.4~3px로 맞춘다(흰 페인트 마커는 원래 굵은 펜이라 조금 더)
BOLD = {'s1-pc': dict(open=2, coming=3), 's1-phone': dict(open=0, coming=2)}.get(SHOT, {})


def hand(key):
    """손글씨 PNG를 읽고 잉크 상자(픽셀, 블렌더 픽셀은 아래 줄부터)를 잰다. 없으면 None."""
    if key in HAND: return HAND[key]
    p = os.path.join(HAND_DIR, key + '.png')
    if not os.path.exists(p):
        HAND[key] = None; return None
    img = bpy.data.images.load(p, check_existing=True); img.alpha_mode = 'STRAIGHT'
    w, h = img.size; px = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(px)
    al = px.reshape(h, w, 4)[..., 3]
    rb = BOLD.get('coming' if (key in COMING or key == 'coming-soon') else 'open', 0)
    if rb > 0:      # 둥근 붓으로 잉크를 rb만큼 불린다(가장자리의 부드러운 결은 그대로 바깥으로 옮겨 간다)
        pad = np.pad(al, rb); big = np.zeros_like(al)
        for dy in range(-rb, rb + 1):
            for dx in range(-rb, rb + 1):
                if dx * dx + dy * dy <= rb * rb + rb:
                    big = np.maximum(big, pad[rb + dy:rb + dy + h, rb + dx:rb + dx + w])
        out = np.zeros((h, w, 4), np.float32); out[..., 3] = big
        img = bpy.data.images.new(f'{key}-bold{rb}', w, h, alpha=True); img.alpha_mode = 'STRAIGHT'
        img.pixels.foreach_set(out.ravel()); img.pack(); al = big     # 묶어 두어야 다시 읽혀도 불린 잉크가 남는다
    rows = np.where((al > 0.16).any(1))[0]; cols = np.where((al > 0.16).any(0))[0]
    HAND[key] = dict(img=img, w=w, h=h, r0=int(rows.min()), r1=int(rows.max()) + 1, c0=int(cols.min()), c1=int(cols.max()) + 1)
    return HAND[key]


def hand_place(key, ink_h, x, zc, align='left', max_w=None):
    """잉크 높이 ink_h(mm)로 PNG를 비율 그대로 놓는다. x는 잉크 왼쪽 끝(center면 가운데), zc는 잉크 세로 가운데.
    max_w를 넘으면 비율 그대로 줄인다. 돌려주는 값: PNG 네모 (x0, x1, z0, z1)와 실제 잉크 상자 (x0, x1, z0, z1)."""
    H = hand(key)
    s = ink_h / (H['r1'] - H['r0']); iw = (H['c1'] - H['c0']) * s
    if max_w and iw > max_w:
        s *= max_w / iw; iw = max_w; ink_h = (H['r1'] - H['r0']) * s
    ix0 = x if align == 'left' else x - iw / 2
    x0 = ix0 - H['c0'] * s; z0 = zc - ink_h / 2 - H['r0'] * s
    return (x0, x0 + H['w'] * s, z0, z0 + H['h'] * s), (ix0, ix0 + iw, zc - ink_h / 2, zc + ink_h / 2)


def ink_alpha(g, P, items):
    """물체 좌표 P(m) 위에 놓인 손글씨들의 알파(겹치면 큰 쪽). items = [(키, PNG 네모 mm)]. 보간은 Cubic, 네모 밖은 0."""
    out = None
    for key, (x0, x1, z0, z1) in items:
        H = hand(key)
        u = g.op('DIVIDE', g.op('SUBTRACT', P[0], x0 * MM), (x1 - x0) * MM)
        v = g.op('DIVIDE', g.op('SUBTRACT', P[2], z0 * MM), (z1 - z0) * MM)
        cv = g.n('ShaderNodeCombineXYZ'); g.link(u, cv.inputs[0]); g.link(v, cv.inputs[1])
        tx = g.n('ShaderNodeTexImage'); tx.image = H['img']; tx.interpolation = 'Cubic'; tx.extension = 'CLIP'
        g.link(cv.outputs[0], tx.inputs['Vector'])
        out = tx.outputs['Alpha'] if out is None else g.op('MAXIMUM', out, tx.outputs['Alpha'])
    return out


# ── 노드 도우미 ──
class G:
    def __init__(s, m):
        s.m = m; s.nt = m.node_tree; s.N = s.nt.nodes; s.L = s.nt.links

    def n(s, t, **kw):
        x = s.N.new(t)
        for k, v in kw.items(): setattr(x, k, v)
        return x

    def link(s, a, b): s.L.new(a, b)

    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.L.new(v, sock)
        else: sock.default_value = v

    def op(s, o, a, b=None, clamp=False):
        x = s.N.new('ShaderNodeMath'); x.operation = o; x.use_clamp = clamp
        s.put(x.inputs[0], a)
        if b is not None: s.put(x.inputs[1], b)
        return x.outputs[0]

    def val(s, name, v):
        x = s.N.new('ShaderNodeValue'); x.name = name; x.label = name; x.outputs[0].default_value = v
        return x.outputs[0]

    def sep(s, vec):
        x = s.N.new('ShaderNodeSeparateXYZ'); s.L.new(vec, x.inputs[0]); return x.outputs

    def mrange(s, v, a, b, c=0.0, d=1.0, smooth=False):
        x = s.N.new('ShaderNodeMapRange'); x.clamp = True
        if smooth: x.interpolation_type = 'SMOOTHSTEP'
        s.put(x.inputs[0], v)
        x.inputs[1].default_value = a; x.inputs[2].default_value = b; x.inputs[3].default_value = c; x.inputs[4].default_value = d
        return x.outputs[0]

    def gauss(s, v, center, width):
        d = s.op('DIVIDE', s.op('SUBTRACT', v, center), width)
        return s.op('EXPONENT', s.op('MULTIPLY', s.op('MULTIPLY', d, d), -1.0))

    def add_shader(s, a, b):
        x = s.N.new('ShaderNodeAddShader'); s.L.new(a, x.inputs[0]); s.L.new(b, x.inputs[1]); return x.outputs[0]

    def emission(s, color, strength):
        e = s.N.new('ShaderNodeEmission')
        s.put(e.inputs['Color'], color if isinstance(color, bpy.types.NodeSocket) else (*color, 1.0))
        s.put(e.inputs['Strength'], strength)
        return e.outputs[0]


def new_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    return m, G(m)


def quiet_emission(m):
    """움직이는 빛(옆면 빛, 홀로그램, 새김 빛과 온기)은 조명 샘플링에 넣지 않는다.
    세기가 0에서 0보다 커지는 장에 발광 면이 조명 목록에 드나들면 화면 전체의 노이즈 결이 한 장만 바뀌어 잔떨림이 생겼다."""
    m.cycles.emission_sampling = 'NONE'
    return m


# ── 재질 ──
def mat_board():
    """분체 도장 강철: 아주 고운 무광 결(오렌지 껍질보다 고운 0.6 mm 결을 아주 약하게)."""
    m, g = new_mat('board'); b = g.N['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(BOARD_HEX), 1)
    b.inputs['Roughness'].default_value = 0.66; b.inputs['Specular IOR Level'].default_value = 0.30
    tc = g.n('ShaderNodeTexCoord')
    nz = g.n('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 1600.0; nz.inputs['Detail'].default_value = 2.0
    g.link(tc.outputs['Object'], nz.inputs['Vector'])
    bp = g.n('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.035; bp.inputs['Distance'].default_value = 0.00008
    g.link(nz.outputs['Fac'], bp.inputs['Height']); g.link(bp.outputs['Normal'], b.inputs['Normal'])
    # 넓은 결: 도장 두께가 아주 조금씩 달라 반사가 고르게만 보이지 않게
    nz2 = g.n('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 9.0; nz2.inputs['Detail'].default_value = 1.0
    g.link(tc.outputs['Object'], nz2.inputs['Vector'])
    g.link(g.mrange(nz2.outputs['Fac'], 0.3, 0.7, 0.63, 0.69), b.inputs['Roughness'])
    return m


def mat_acrylic(name, rough=0.0, tint=(1.0, 1.0, 1.0), shadow=0.90, milky=0.0, edge=True, holo=False, side_rough=None,
                ink=None, front_y=None, reveal=None):
    """맑은 아크릴(IOR 1.49). 그림자 광선만 투명으로 지나가게 해 뒤의 인쇄와 판이 빛을 받는다.
    edge: 옆면 · 둥근 모서리를 따라 흐르는 빛(EDGE_POS · EDGE_GAIN), holo: 앞면을 한 번 지나는 홀로그램 결(HOLO_*).
    side_rough: 옆면과 둥근 모서리만 젖빛으로 간다. 맑은 옆면은 안쪽 인쇄와 글자를 굴절로 되비쳐 테 바깥에 흐린 얼룩을 만들었다.
    ink: 앞면(지역 y = front_y mm)에 흰 페인트 마커로 쓴 손글씨 [(키, PNG 네모 mm)]. 잉크는 빛을 내지 않는 무광 페인트이고
    그림자는 만들지 않는다(판에 글자 그림자가 한 겹 더 찍히지 않게). reveal이 있으면 x < REVEAL인 자리만 쓰여 있다."""
    m, g = new_mat(name); b = g.N['Principled BSDF']; out = g.N['Material Output']
    b.inputs['Base Color'].default_value = (*tint, 1)
    b.inputs['Transmission Weight'].default_value = 1.0 - milky
    b.inputs['Roughness'].default_value = rough; b.inputs['IOR'].default_value = 1.49
    lp = g.n('ShaderNodeLightPath')
    tr = g.n('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (shadow * tint[0], shadow * tint[1], shadow * tint[2], 1)
    mx = g.n('ShaderNodeMixShader'); g.link(lp.outputs['Is Shadow Ray'], mx.inputs[0]); g.link(b.outputs[0], mx.inputs[1]); g.link(tr.outputs[0], mx.inputs[2])
    last = mx.outputs[0]
    tc = g.n('ShaderNodeTexCoord'); P = g.sep(tc.outputs['Object']); Nn = g.sep(tc.outputs['Normal'])
    side = g.mrange(g.op('ABSOLUTE', Nn[1]), 0.97, 0.45)            # 옆면과 둥근 모서리 = 1, 앞뒤 평면 = 0
    if side_rough is not None:
        g.link(g.op('ADD', rough, g.op('MULTIPLY', side, side_rough - rough)), b.inputs['Roughness'])
    if edge:
        band = g.gauss(P[0], g.val('EDGE_POS', -1.0), 0.007)          # 옆면을 지나는 짧은 빛(테두리 전체가 빛나 보이지 않게 좁게)
        k = g.op('MULTIPLY', g.op('MULTIPLY', band, side), g.val('EDGE_GAIN', 0.0))
        last = g.add_shader(last, g.emission((1.0, 0.84, 0.64), k))
    if holo:
        # 폭이 분명한 무지개 띠 하나(얇은 막 반사는 주광을 비춰 뿌연 눈부심이 되므로 쓰지 않는다)
        front = g.mrange(Nn[1], -0.90, -0.985)                       # 앞면(-y)만
        u = g.op('ADD', P[0], g.op('MULTIPLY', P[2], 0.45))          # 비스듬한 띠 좌표
        v = g.op('SUBTRACT', P[2], g.op('MULTIPLY', P[0], 0.45))
        d = g.op('SUBTRACT', u, g.val('HOLO_POS', -1.0))
        band = g.op('MULTIPLY', g.mrange(g.op('ABSOLUTE', d), 0.0022, 0.0055, 1.0, 0.0, smooth=True), front)
        lw = g.n('ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value = 0.5
        hue = g.op('FRACT', g.op('ADD', g.op('ADD', g.op('DIVIDE', d, 0.011), 0.5),
                                 g.op('ADD', g.op('MULTIPLY', v, 8.0), g.op('MULTIPLY', lw.outputs['Facing'], 0.3))))
        hg = g.val('HOLO_GAIN', 0.0)                                 # 노드 이름은 하나뿐이어야 set_val이 닿는다
        core = g.op('MULTIPLY', g.gauss(d, 0.0, 0.0008), g.op('MULTIPLY', front, 0.5))
        last = g.add_shader(last, g.emission((1.0, 0.97, 0.92), g.op('MULTIPLY', core, hg)))
        ramp = g.n('ShaderNodeValToRGB'); el = ramp.color_ramp.elements
        cols = [(0.0, (1.00, 0.72, 0.26)), (0.2, (1.00, 0.36, 0.56)), (0.4, (0.50, 0.42, 1.00)),
                (0.6, (0.20, 0.80, 1.00)), (0.8, (0.36, 1.00, 0.50)), (1.0, (1.00, 0.72, 0.26))]
        el[0].position = cols[0][0]; el[0].color = (*cols[0][1], 1); el[1].position = cols[-1][0]; el[1].color = (*cols[-1][1], 1)
        for p_, c_ in cols[1:-1]:
            e_ = el.new(p_); e_.color = (*c_, 1)
        g.link(hue, ramp.inputs['Fac'])
        k = g.op('MULTIPLY', band, hg)
        last = g.add_shader(last, g.emission(ramp.outputs['Color'], k))
    if ink:
        a = ink_alpha(g, P, ink)
        onfront = g.op('MULTIPLY', g.mrange(Nn[1], -0.85, -0.95), g.mrange(P[1], (front_y + 0.4) * MM, (front_y + 0.2) * MM))
        fac = g.op('MULTIPLY', a, onfront)
        if reveal is not None:
            fac = g.op('MULTIPLY', fac, g.mrange(g.op('SUBTRACT', g.val('REVEAL', reveal), P[0]), -0.00035, 0.00035))
        fac = g.op('MULTIPLY', fac, g.op('SUBTRACT', 1.0, lp.outputs['Is Shadow Ray']))
        pb = g.n('ShaderNodeBsdfPrincipled'); pb.inputs['Base Color'].default_value = (*lin(INK_WHITE), 1)
        pb.inputs['Roughness'].default_value = 0.72; pb.inputs['Specular IOR Level'].default_value = 0.30
        mi = g.n('ShaderNodeMixShader'); g.link(fac, mi.inputs[0]); g.link(last, mi.inputs[1]); g.link(pb.outputs[0], mi.inputs[2])
        last = mi.outputs[0]
    g.link(last, out.inputs['Surface'])
    if edge or holo: quiet_emission(m)
    return m


def mat_paint(name, col, rough=0.5, spec=0.35):
    m, g = new_mat(name); b = g.N['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    return m


def mat_photo(name, path, tone=(1.0, 1.0, 0.20), glow=0.04):
    """사진 창(뒷면 인쇄). tone = (밝기 배수, 채도 배수, 대비). 핀 조명에서 하얗게 날아가는 사진은 밝기를 낮추고 채도를 올린다."""
    m, g = new_mat(name); b = g.N['Principled BSDF']
    img = bpy.data.images.load(path, check_existing=True)
    tx = g.n('ShaderNodeTexImage'); tx.image = img; tx.interpolation = 'Cubic'
    bc = g.n('ShaderNodeBrightContrast'); bc.inputs['Contrast'].default_value = tone[2]; g.link(tx.outputs['Color'], bc.inputs['Color'])
    hs = g.n('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = tone[1]; hs.inputs['Value'].default_value = tone[0]
    g.link(bc.outputs['Color'], hs.inputs['Color'])
    g.link(hs.outputs['Color'], b.inputs['Base Color']); g.link(hs.outputs['Color'], b.inputs['Emission Color'])
    b.inputs['Emission Strength'].default_value = glow * tone[0]
    b.inputs['Roughness'].default_value = 0.5; b.inputs['Specular IOR Level'].default_value = 0.3
    return m


def mat_insert(name, base, ink_col, items, base_rough=0.50, ink_rough=0.78, base_spec=0.35, ink_spec=0.35):
    """아크릴 아래 속지(종이 · 짙은 판). items = [(키, PNG 네모 mm)]의 손글씨 알파로 바탕색과 잉크색을 섞는다.
    잉크는 종이에 쓴 마커처럼 바탕보다 조금 더 무광이고 빛을 내지 않는다. 밝은 종이 위 짙은 잉크는 반사(ink_spec)를 0으로 둔다:
    주광의 넓은 반사가 잉크 위에 종이 밝기의 2~3%를 얹고, AgX가 그 어두운 값을 중간 회색으로 끌어올려 대비가 4 : 1 안팎으로 떨어졌다."""
    m, g = new_mat(name); b = g.N['Principled BSDF']
    tc = g.n('ShaderNodeTexCoord'); P = g.sep(tc.outputs['Object'])
    a = ink_alpha(g, P, items)
    g.link(g.mrange(a, 0.0, 1.0, base_spec, ink_spec), b.inputs['Specular IOR Level'])
    mx = g.n('ShaderNodeMix'); mx.data_type = 'RGBA'
    sock = lambda xs, ident: next(s for s in xs if s.identifier == ident)     # 섞기 노드는 같은 이름 소켓이 여럿이다
    g.link(a, sock(mx.inputs, 'Factor_Float'))
    sock(mx.inputs, 'A_Color').default_value = (*base, 1); sock(mx.inputs, 'B_Color').default_value = (*lin(ink_col), 1)
    g.link(sock(mx.outputs, 'Result_Color'), b.inputs['Base Color'])
    g.link(g.mrange(a, 0.0, 1.0, base_rough, ink_rough), b.inputs['Roughness'])
    return m


def mat_metal(name, col='#C9CCD1', rough=0.36):
    """새틴 은색: 결 없이 고르게 퍼지는 무광 반사(요즘 사원증 케이스의 얇은 테). 낡은 금빛 테로 읽힌 솔질 금속을 바꿨다."""
    m, g = new_mat(name); b = g.N['Principled BSDF']
    b.inputs['Base Color'].default_value = (*lin(col), 1); b.inputs['Metallic'].default_value = 1.0
    b.inputs['Roughness'].default_value = rough
    return m


def mat_line(name, reveal=-1.0):
    """비어 있는 이름 칸의 옅은 가는 선. 새김 빛이 지나가면 이름에 자리를 내주고 사라진다."""
    m, g = new_mat(name); b = g.N['Principled BSDF']; out = g.N['Material Output']
    b.inputs['Base Color'].default_value = (0.50, 0.52, 0.55, 1); b.inputs['Roughness'].default_value = 0.6
    tc = g.n('ShaderNodeTexCoord'); P = g.sep(tc.outputs['Object'])
    behind = g.op('SUBTRACT', g.val('REVEAL', reveal), P[0])
    keep = g.op('MULTIPLY', g.mrange(behind, -0.0012, 0.0004, 1.0, 0.0), 0.72)
    tr = g.n('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (1, 1, 1, 1)
    mx = g.n('ShaderNodeMixShader'); g.link(keep, mx.inputs[0]); g.link(tr.outputs[0], mx.inputs[1]); g.link(b.outputs[0], mx.inputs[2])
    g.link(mx.outputs[0], out.inputs['Surface'])
    return m


def mat_beam(name, core=True):
    """새김 빛: 가는 따뜻한 빛줄(core)과 그 둘레의 옅은 번짐(halo)."""
    m, g = new_mat(name); out = g.N['Material Output']; g.N.remove(g.N['Principled BSDF'])
    s = g.val('BEAM', 0.0)
    if core:
        g.link(g.emission((1.0, 0.80, 0.56), g.op('MULTIPLY', s, 70.0)), out.inputs['Surface'])
    else:
        tc = g.n('ShaderNodeTexCoord'); P = g.sep(tc.outputs['Object'])
        fx = g.gauss(P[0], 0.0, 0.0017)
        fz = g.mrange(g.op('ABSOLUTE', P[2]), 0.0045, 0.0062, 1.0, 0.0, smooth=True)
        k = g.op('MULTIPLY', g.op('MULTIPLY', fx, fz), g.op('MULTIPLY', s, 2.2))
        tr = g.n('ShaderNodeBsdfTransparent'); tr.inputs['Color'].default_value = (1, 1, 1, 1)
        g.link(g.add_shader(tr.outputs[0], g.emission((1.0, 0.70, 0.42), k)), out.inputs['Surface'])
    return quiet_emission(m)


# ── 모양 ──
def rr_pts(w, h, r, cx=0.0, cz=0.0, seg=8):
    r = max(1e-4, min(r, w / 2 - 1e-4, h / 2 - 1e-4)); pts = []
    for ox, oz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + ox + r * math.cos(a), cz + oz + r * math.sin(a)))
    return pts


def finish(bm, name, sharp=35):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(sharp))
    return me


def slab_mesh(name, w, h, t, r, bev, cx=0.0, cz=0.0, y0=0.0, seg=10, bev_seg=3):
    """둥근 모서리 판(mm): 뒷면 y0, 앞면 y0 - t. 앞뒤 둘레 모서리를 반지름 bev로 굴린다(광낸 옆면).

    굴림은 같은 모서리 중심을 쓰는 둥근 사각 고리를 안으로 줄여 가며 겹겹이 잇는다. bmesh 모서리 깎기는
    모서리 호의 한 마디(반지름 3mm를 10마디로 나누면 0.47mm)가 깎는 폭 0.6mm보다 짧으면 호가 시작하는
    점을 바깥으로 0.6mm 밀어냈고, 그 조각이 주광을 받아 명찰 윗변 위에 가는 흰 줄로 떴다."""
    bm = bmesh.new()
    b = min(bev, r - 0.05, t / 2 - 0.01) if bev > 0 else 0.0
    if b > 0:
        rings = []                                   # (안으로 줄인 폭, 깊이)
        for k in range(bev_seg + 1):                 # 뒷면 가장자리 → 옆면
            th = math.pi / 2 * k / bev_seg
            rings.append((b - b * math.sin(th), y0 - b + b * math.cos(th)))
        for k in range(bev_seg, -1, -1):             # 옆면 → 앞면 가장자리
            th = math.pi / 2 * k / bev_seg
            rings.append((b - b * math.sin(th), y0 - t + b - b * math.cos(th)))
    else:
        rings = [(0.0, y0), (0.0, y0 - t)]
    loops = [[bm.verts.new((x * MM, y * MM, z * MM)) for x, z in rr_pts(w - 2 * d, h - 2 * d, r - d, cx, cz, seg)] for d, y in rings]
    n = len(loops[0])
    bm.faces.new(loops[0]); bm.faces.new(list(reversed(loops[-1])))
    for a, c in zip(loops, loops[1:]):
        for i in range(n):
            j = (i + 1) % n; bm.faces.new((a[i], a[j], c[j], c[i]))
    bm.normal_update()
    return flat_caps(finish(bm, name))


def flat_caps(me):
    """앞뒤 넓은 면(법선이 ±y)은 평평하게 칠한다. 굴림 첫 마디가 30도라 35도 기준으로는 매끈하게 이어져, 앞면 다각형의 꼭짓점
    법선이 모두 바깥으로 기울었고 그 기울기가 면 전체로 번졌다. 그래서 고른 명찰이 기울면 주광 원판이 앞면에 타원으로 비쳤다."""
    for pg in me.polygons:
        if abs(pg.normal.y) > 0.999: pg.use_smooth = False
    return me


def ring_mesh(name, w, h, r, width, t, y0, bev=0.1, seg=10):
    """둥근 사각 테(mm): 바깥 w × h, 폭 width, 뒷면 y0에서 앞으로 t."""
    bm = bmesh.new()
    o = rr_pts(w, h, r, seg=seg); i_ = rr_pts(w - 2 * width, h - 2 * width, max(r - width, 0.35), seg=seg); n = len(o)
    ob = [bm.verts.new((x * MM, y0 * MM, z * MM)) for x, z in o]; of = [bm.verts.new((x * MM, (y0 - t) * MM, z * MM)) for x, z in o]
    ib = [bm.verts.new((x * MM, y0 * MM, z * MM)) for x, z in i_]; if_ = [bm.verts.new((x * MM, (y0 - t) * MM, z * MM)) for x, z in i_]
    for k in range(n):
        j = (k + 1) % n
        bm.faces.new((of[k], of[j], if_[j], if_[k])); bm.faces.new((ob[k], ib[k], ib[j], ob[j]))
        bm.faces.new((ob[k], ob[j], of[j], of[k])); bm.faces.new((ib[k], if_[k], if_[j], ib[j]))
    bm.normal_update()
    if bev > 0:
        rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(60)]
        bmesh.ops.bevel(bm, geom=rim, offset=bev * MM, offset_type='OFFSET', segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
    return finish(bm, name)


def face_mesh(name, pts, y, uv_box=None):
    """y 평면 위의 다각형(mm), 앞(-y)을 본다. uv_box=(x0, x1, z0, z1, u0, u1, v0, v1)이면 사진 좌표를 단다."""
    bm = bmesh.new(); vs = [bm.verts.new((x * MM, y * MM, z * MM)) for x, z in pts]; f = bm.faces.new(vs)
    bm.normal_update()
    if f.normal.y > 0: f.normal_flip()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if uv_box:
        x0, x1, z0, z1, u0, u1, v0, v1 = uv_box; uvl = me.uv_layers.new()
        for lp in me.loops:
            co = me.vertices[lp.vertex_index].co
            uvl.data[lp.index].uv = (u0 + (co.x / MM - x0) / (x1 - x0) * (u1 - u0), v0 + (co.z / MM - z0) / (z1 - z0) * (v1 - v0))
    return me


def rect_pts(x0, x1, z0, z1):
    return [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]


# ── 명찰 ──
METAL = None
# 곧 열릴 판의 손글씨 잉크 높이(mm): (이름, 「곧 열려요」). 그림에서 이름은 PC 18px · 휴대폰 30px을 넘고, 「곧 열려요」는 이름보다 작되 같은 기준을 지킨다
COMING_TXT = {'s1-pc': (9.0, 7.8), 's1-phone': (11.4, 9.8)}.get(SHOT, (9.0, 7.8))
JOB_INK_H = 7.8          # 종이 속지의 직무 이름 잉크 높이(mm)
NAME_INK_H = 7.0         # 이름 칸의 학습자 이름(흰 마커) 잉크 높이(mm)
NAME_X0, NAME_ZC = -13.3, -6.9


def badge(tag, job, kind='open', named=False, ink_name=True):
    """명찰 하나: 빈 물체(뒷면 가운데) 아래 아크릴 · 얇은 새틴 은색 테 · 띠 · 사진 · 종이 속지(짙은 잉크 손글씨 직무 이름) · 이름 칸.
    이름 칸의 학습자 이름은 아크릴 앞면에 흰 마커 손글씨로 쓰고(named, 맺음 클립), s1에서는 빈 이름 줄만 둔다.
    ink_name=False: 이름이 있는 명찰이지만 이름 칸이 앞 명찰에 가려 보이지 않는 자리(s3 지갑 뒷칸). 앞 명찰의 띠와 속지 사이
    맑은 틈으로 이름 글씨의 윗부분만 흰 부스러기처럼 비쳐서 쓰지 않는다.
    곧 열릴 셋은 짙은 속지 위에 흰 마커 손글씨로 직무 이름과 작은 「곧 열려요」를 쓴다. 장면에 글꼴 글자 물체는 없다."""
    global METAL
    if METAL is None: METAL = mat_metal('metal')
    root = bpy.data.objects.new(f'badge-{tag}', None); sc.collection.objects.link(root)
    parts, mats, inks = [], {}, []          # inks: (키, 잉크 상자 mm, 그 면의 y mm) — 그림 위 글자 높이를 재는 데 쓴다

    def add(me, mat, nm, shadow=True, lit=True):
        me.materials.append(mat); o = bpy.data.objects.new(nm, me); RIM.objects.link(o); o.parent = root
        if kind == 'open' and lit: LIT.objects.link(o)
        o.visible_shadow = shadow; parts.append(o); return o

    if kind == 'open':
        writes = (named or CLIP == 'record') and ink_name
        name_items = []
        if writes:
            rect, ib = hand_place('learner-name', NAME_INK_H, NAME_X0, NAME_ZC, max_w=53.0); name_items = [('learner-name', rect)]
            inks.append(('learner-name', ib, -BT))
        mats['acr'] = mat_acrylic(f'acr-{tag}', edge=True, holo=True, side_rough=EDGE_ROUGH, ink=name_items or None, front_y=-BT,
                                  reveal=(1.0 if named else -1.0) if writes else None)
    else:   # 곧 열릴 셋: 살짝 연기빛 도는 맑은 아크릴(속지의 손글씨가 흐려지지 않게 앞뒤 면은 맑게, 옆면만 젖빛)
        mats['acr'] = mat_acrylic(f'acr-{tag}', rough=0.0, tint=(0.80, 0.82, 0.86), shadow=0.6, edge=False, side_rough=EDGE_ROUGH)
    slab = add(slab_mesh(f'slab-{tag}', BW, BH, BT, BR, BEV), mats['acr'], f'slab-{tag}')
    if kind == 'open': SHEEN_RX.objects.link(slab)
    add(ring_mesh(f'ring-{tag}', BW - 2 * FR_IN, BH - 2 * FR_IN, BR - FR_IN, FR_W, FR_T, -BT, bev=0.05), METAL, f'ring-{tag}')
    stripe_col = lin(OPEN[job]['color']) if kind == 'open' else lin('#cfcfc9')
    add(face_mesh(f'stripe-{tag}', rect_pts(-IX - 0.4, IX + 0.4, IZ - 2.0, IZ + 0.4), PAINT_Y), mat_paint(f'stripe-{tag}', stripe_col, 0.42), f'stripe-{tag}')
    if kind == 'open':
        info = OPEN[job]; path = os.path.join(JOBS_DIR, job, 'places', info['photo'])
        img = bpy.data.images.load(path, check_existing=True); iw, ih = img.size
        cx, cy, hf = info['crop']; hu = hf * ih / iw / 2; hv = hf / 2
        px0, px1, pz0, pz1 = -IX + 1.0, -IX + 25.0, -13.0, 11.0
        add(face_mesh(f'photo-{tag}', rect_pts(px0, px1, pz0, pz1), PAINT_Y, (px0, px1, pz0, pz1, cx - hu, cx + hu, 1 - cy - hv, 1 - cy + hv)),
            mat_photo(f'photo-{tag}', path, info['tone']), f'photo-{tag}')
        # 종이 속지: 흰 이름 칸을 아크릴 아래 종이로 보고 짙은 잉크 손글씨 직무 이름을 쓴다(왼쪽 맞춤)
        pcx, pw, ph, pzc = (-15.6 + IX - 1.0) / 2, 57.5, 11.2, 5.4
        jr, ib = hand_place(job, JOB_INK_H, pcx - pw / 2 + 2.0, pzc, max_w=pw - 4.0); inks.append((job, ib, PAINT_Y))
        mats['paper'] = mat_insert(f'paper-{tag}', (0.86, 0.86, 0.85), INK_DARK, [(job, jr)], base_rough=0.50, ink_rough=0.80, ink_spec=0.0)
        add(face_mesh(f'panel-{tag}', rr_pts(pw, ph, 0.8, pcx, pzc), PAINT_Y), mats['paper'], f'panel-{tag}')
        mats['line'] = mat_line(f'line-{tag}', reveal=(1.0 if named else -1.0))
        ol = add(face_mesh(f'line-{tag}', rect_pts(-13.4, 40.4, -11.45, -11.15), PAINT_Y), mats['line'], f'line-{tag}', shadow=False)
        ol.hide_render = named          # 다 투명한 물체도 노이즈 제거에 흔적을 남기므로, 이름이 있는 명찰에서는 선을 아예 숨긴다
        mats['line_obj'] = ol
    else:
        gn, gc = COMING_TXT; gap = 2.0; zmid = -0.9; top = zmid + (gn + gap + gc) / 2
        nr, ib = hand_place(job, gn, 0.0, top - gn / 2, align='center', max_w=2 * IX - 6.0); inks.append((job, ib, PAINT_Y + 0.02))
        cr, ib = hand_place('coming-soon', gc, 0.0, top - gn - gap - gc / 2, align='center', max_w=2 * IX - 6.0); inks.append(('coming-soon', ib, PAINT_Y + 0.02))
        mi = mat_insert(f'card-{tag}', lin('#22262C'), INK_WHITE, [(job, nr), ('coming-soon', cr)], base_rough=0.55, ink_rough=0.80)
        oc = add(face_mesh(f'card-{tag}', rr_pts(2 * IX + 0.6, 2 * IZ + 0.6, BR - FR_IN - FR_W + 0.3), PAINT_Y + 0.02), mi, f'card-{tag}')
        COMING_LIT.objects.link(oc)
    return dict(root=root, parts=parts, mats=mats, tag=tag, job=job, inks=inks)


def beam_for(b):
    """맺음의 새김 빛: 이름 칸 높이의 가는 빛줄과 번짐. 명찰 공간에서 x로 움직이며 지나간 자리에 흰 마커 이름이 남는다."""
    root = bpy.data.objects.new('beam', None); sc.collection.objects.link(root); root.parent = b['root']
    core = slab_mesh('beam-core', 0.16, 11.2, 0.05, 0.05, 0.0, cz=0.0, y0=0.0)
    core.materials.append(mat_beam('beam-core', True)); oc = bpy.data.objects.new('beam-core', core); sc.collection.objects.link(oc)
    oc.parent = root; oc.location = (0, (-BT - 0.04) * MM, 0)
    halo = face_mesh('beam-halo', rect_pts(-4.0, 4.0, -6.4, 6.4), 0.0)
    halo.materials.append(mat_beam('beam-halo', False)); oh = bpy.data.objects.new('beam-halo', halo); sc.collection.objects.link(oh)
    oh.parent = root; oh.location = (0, (-BT - 0.02) * MM, 0)
    for o in (oc, oh): o.visible_shadow = False; o.hide_render = True
    root.location = (-0.05, 0, NAME_ZC * MM)
    return dict(root=root, objs=[oc, oh], mats=[oc.data.materials[0], oh.data.materials[0]])


# ── 계정 지갑 ──
def wallet():
    """맑고 살짝 연기빛 도는 딱딱한 계정 지갑(위가 열린 주머니). 앞 아래에 「내 계정」을 흰 마커 손글씨로 쓴다. 구멍 · 고리 없음."""
    root = bpy.data.objects.new('wallet', None); sc.collection.objects.link(root)
    body = bpy.data.objects.new('wallet-body', slab_mesh('wallet-body', WW, WH, WD, WR, 0.7, cz=WH / 2)); sc.collection.objects.link(body)
    cav = bpy.data.objects.new('cav', slab_mesh('cav', W_SIDE * 2, 80.0, WD - 2 * W_WALL, 1.2, 0.0, cz=W_FLOOR + 40.0, y0=-W_WALL))
    sc.collection.objects.link(cav)
    md = body.modifiers.new('cut', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.solver = 'EXACT'; md.object = cav
    bv = body.modifiers.new('bev', 'BEVEL'); bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(50); bv.width = 0.35 * MM; bv.segments = 2
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(body.evaluated_get(dg))
    bpy.data.objects.remove(body); bpy.data.objects.remove(cav)
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(35)); flat_caps(me); me.materials.clear()
    for pg in me.polygons: pg.material_index = 0
    wr, wib = hand_place('my-account', 5.4, 0.0, 4.4, align='center')
    me.materials.append(mat_acrylic('wallet', rough=0.0, tint=(0.88, 0.89, 0.92), shadow=0.97, edge=False,
                                    ink=[('my-account', wr)], front_y=-WD))
    me.materials.append(mat_acrylic('wallet-floor', rough=0.38, tint=(0.88, 0.89, 0.92), shadow=0.97, milky=0.05, edge=False))
    for pg in me.polygons:
        if pg.normal.z > 0.9 and abs(pg.center.z - W_FLOOR * MM) < 0.3 * MM: pg.material_index = 1
    # 벽 윗면과 그 둥근 모서리만 젖빛(명찰 옆면과 같은 거칠기). 맑은 윗면이 렌즈처럼 안에 든 명찰의 속지와 글자 윗부분을
    # 띠 바로 아래에 가는 줄로 한 번 더 비췄다(남기기 끝 장, 기록 화면)
    me.materials.append(mat_acrylic('wallet-rim', rough=EDGE_ROUGH, tint=(0.88, 0.89, 0.92), shadow=0.97, edge=False))
    for pg in me.polygons:
        if pg.normal.z > 0.2 and pg.center.z > (WH - 1.0) * MM: pg.material_index = 2
    ob = bpy.data.objects.new('wallet-body', me); LIT.objects.link(ob); RIM.objects.link(ob); ob.parent = root
    return dict(root=root, parts=[ob], inks=[('my-account', wib, -WD)])


# ── 판 · 빛 · 카메라 ──
def board(center, size=(2.4, 1.6)):
    me = bpy.data.meshes.new('board')
    w, h = size; cx, cz = center
    me.from_pydata([(cx - w / 2, 0, cz - h / 2), (cx + w / 2, 0, cz - h / 2), (cx + w / 2, 0, cz + h / 2), (cx - w / 2, 0, cz + h / 2)], [], [(0, 1, 2, 3)])
    me.update()
    if me.polygons[0].normal.y > 0: me.flip_normals()
    me.materials.append(mat_board()); o = bpy.data.objects.new('board', me); sc.collection.objects.link(o)
    return o


def aim(o, target):
    o.rotation_euler = (Vector(target) - o.location).to_track_quat('-Z', 'Y').to_euler()


def lights(hero, key_off=(-380, -700, 430), key_w=42.0, key_cone=46.0, rim_off=(430, -110, 20), rim_w=6.0, fill_w=5.0, boost=2.2):
    """갤러리 벽: 왼쪽 위 앞에서 따뜻한 주광 하나(스팟), 오른쪽에서 판을 스치는 차가운 테두리 빛(명찰과 지갑만), 앞 위 넓은 채움."""
    hx, hz = hero
    k = bpy.data.lights.new('key', 'SPOT'); k.energy = key_w; k.color = (1.0, 0.83, 0.64); k.spot_size = math.radians(key_cone)
    k.spot_blend = 0.85; k.shadow_soft_size = 0.14
    ko = bpy.data.objects.new('key', k); sc.collection.objects.link(ko)
    ko.location = Vector(((hx + key_off[0]) * MM, key_off[1] * MM, (hz + key_off[2]) * MM)); aim(ko, (hx * MM, 0, hz * MM))
    # 작품 핀 조명: 주광과 같은 자리 · 색으로 명찰과 지갑만 더 밝힌다(흰 바탕이 회색으로 죽지 않고 판은 남색 그대로)
    kb = bpy.data.lights.new('key-boost', 'SPOT'); kb.energy = key_w * boost; kb.color = k.color; kb.spot_size = k.spot_size
    kb.spot_blend = k.spot_blend; kb.shadow_soft_size = k.shadow_soft_size
    kbo = bpy.data.objects.new('key-boost', kb); sc.collection.objects.link(kbo); kbo.location = ko.location.copy(); kbo.rotation_euler = ko.rotation_euler.copy()
    kbo.light_linking.receiver_collection = LIT
    if COMING_BOOST > 0 and len(COMING_LIT.objects):   # 곧 열릴 셋의 밝은 글자만 조금 더 밝힌다(판은 어둡게 남는다)
        cb = bpy.data.lights.new('coming-boost', 'SPOT'); cb.energy = key_w * COMING_BOOST; cb.color = k.color; cb.spot_size = k.spot_size
        cb.spot_blend = k.spot_blend; cb.shadow_soft_size = k.shadow_soft_size
        cbo = bpy.data.objects.new('coming-boost', cb); sc.collection.objects.link(cbo); cbo.location = ko.location.copy(); cbo.rotation_euler = ko.rotation_euler.copy()
        cbo.light_linking.receiver_collection = COMING_LIT
    r = bpy.data.lights.new('rim', 'AREA'); r.shape = 'RECTANGLE'; r.size = 0.05; r.size_y = 0.22; r.energy = rim_w; r.color = (0.70, 0.82, 1.0)
    ro = bpy.data.objects.new('rim', r); sc.collection.objects.link(ro)
    ro.location = Vector(((hx + rim_off[0]) * MM, rim_off[1] * MM, (hz + rim_off[2]) * MM)); aim(ro, (hx * MM, -8 * MM, hz * MM))
    ro.light_linking.receiver_collection = RIM
    ro.visible_camera = False
    f = bpy.data.lights.new('fill', 'AREA'); f.shape = 'RECTANGLE'; f.size = 1.4; f.size_y = 0.9; f.energy = fill_w; f.color = (0.92, 0.95, 1.0)
    fo = bpy.data.objects.new('fill', f); sc.collection.objects.link(fo)
    fo.location = Vector((hx * MM - 0.15, -1.3, hz * MM + 0.55)); aim(fo, (hx * MM, 0, hz * MM))
    fo.visible_camera = False; fo.visible_glossy = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.010, 0.012, 0.017, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    return dict(key=ko, rim=ro, fill=fo)


def camera(T, yaw, pitch, f, fw, res):
    """T(mm)를 화면 가운데에, 판을 yaw(오른쪽에서) · pitch(위에서) 도 기울여 본다. fw는 T 자리의 화면 너비(mm)."""
    cam = bpy.data.cameras.new('cam'); cam.lens = f; cam.sensor_fit = 'HORIZONTAL'; cam.sensor_width = 36.0
    cam.clip_start = 0.01; cam.clip_end = 20.0
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    d = f * fw / 36.0 * MM; y, p = math.radians(yaw), math.radians(pitch)
    t = Vector(T) * MM
    co.location = t + d * Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    aim(co, t)
    sc.render.resolution_x, sc.render.resolution_y = res
    return co


def sheen(T, angle, width, strength=SHEEN):
    """열린 명찰 아크릴 앞면에 옅게 비치는 반사 띠 하나. 카메라 뒤의 넓은 판이 내는 빛을 반사로만 본다(빛 연결로 열린 명찰 아크릴만 받고,
    판 · 종이 · 사진은 이 빛을 받지 않는다). T(mm)는 띠가 지나는 판 위 자리, angle은 띠 방향(가로에서 도), width는 판 위에서 본 띠 폭(mm)."""
    if strength <= 0 or not len(SHEEN_RX.objects): return None
    C = sc.camera.location; yf = -(GAP + BT) * MM; ye = C.y - 0.04
    t = (yf - ye) / (yf - C.y)                                  # 앞면에서 반사된 빛이 판까지 가는 거리 배수
    Q = Vector((T[0] * MM, 0, T[1] * MM)); E = Vector((Q.x + t * (Q.x - C.x), 0, Q.z + t * (Q.z - C.z)))
    side = 3.0 * max(abs(C.y), 0.3)
    me = bpy.data.meshes.new('sheen')
    me.from_pydata([(E.x - side, ye, E.z - side), (E.x + side, ye, E.z - side), (E.x + side, ye, E.z + side), (E.x - side, ye, E.z + side)], [], [(0, 1, 2, 3)])
    me.update()
    if me.polygons[0].normal.y < 0: me.flip_normals()          # 판 쪽(+y)을 본다
    m, g = new_mat('sheen'); out = g.N['Material Output']; g.N.remove(g.N['Principled BSDF'])
    tc = g.n('ShaderNodeTexCoord'); P = g.sep(tc.outputs['Object'])
    a = math.radians(angle); nx, nz = -math.sin(a), math.cos(a)
    d = g.op('ADD', g.op('MULTIPLY', g.op('SUBTRACT', P[0], E.x), nx), g.op('MULTIPLY', g.op('SUBTRACT', P[2], E.z), nz))
    hw = (1 + t) * width * MM / 2
    band = g.mrange(g.op('ABSOLUTE', d), hw * 0.35, hw, 1.0, 0.0, smooth=True)
    g.link(g.emission((1.0, 0.98, 0.95), g.op('MULTIPLY', band, strength)), out.inputs['Surface'])
    m.cycles.emission_sampling = 'NONE'
    me.materials.append(m); o = bpy.data.objects.new('sheen', me); sc.collection.objects.link(o)
    o.visible_camera = False; o.visible_diffuse = False; o.visible_transmission = False; o.visible_volume_scatter = False; o.visible_shadow = False
    o.light_linking.receiver_collection = SHEEN_RX
    return o


# ── 장면 차림 ──
B = {}          # tag → 명찰
W = None; BEAMS = None
REST = {}       # tag → (위치, 회전)


def place(b, x, z, scale=1.0, lift=0.0, rot=(0.0, 0.0, 0.0)):
    b['root'].location = (x * MM, -(GAP + lift) * MM, z * MM)
    b['root'].rotation_euler = Euler([math.radians(a) for a in rot], 'XYZ')
    b['root'].scale = (scale, scale, scale)
    REST[b['tag']] = (b['root'].location.copy(), b['root'].rotation_euler.copy())


def set_val(mat, name, v):
    n = mat.node_tree.nodes.get(name)
    if n: n.outputs[0].default_value = v


# s1은 판을 정면으로 본다(옆으로 돌리면 아래 줄의 곧 열릴 판이 기울어 보였다)
if SHOT == 's1-pc':
    CAM = camera((9, -9, -3), 0.0, 3.5, 50.0, 530.0, (1600, 900)); HERO = (84, 27)
    xs = [-23.9, 84.1, 192.1]
    for x, job in zip(xs, OPEN):
        B[job] = badge(job, job); place(B[job], x, 27.0)
    for x, job in zip(xs, COMING):
        B[job] = badge(job, job, 'coming'); place(B[job], x, -37.0, 0.82)
    board((0.05, 0.0)); LG = lights(HERO, key_w=42.0, boost=2.2); SH = sheen((84, 27), 14.0, 16.0)
elif SHOT == 's1-phone':
    CAM = camera((0, -9, -5.5), 0.0, 3.0, 85.0, 135.0, (1080, 1440)); HERO = (0, 6)
    for z, job in zip([52.0, 6.0, -40.0], OPEN):
        B[job] = badge(job, job); place(B[job], 0.0, z)
    for x, job in zip([-40.8, 0.0, 40.8], COMING):      # 세 판이 한 줄에 드는 만큼(0.42배): 손글씨 이름 30px, 「곧 열려요」도 30px을 넘게
        B[job] = badge(job, job, 'coming'); place(B[job], x, -73.0, 0.42)
    board((0.0, 0.0)); LG = lights(HERO, key_off=(-330, -700, 470), key_cone=50.0, key_w=26.0, boost=4.0, fill_w=4.0)
    SH = sheen((24, 6), 65.0, 18.0)
elif SHOT in ('s2', 's3'):
    if SHOT == 's2':
        CAM = camera((0, -12, 1.0), 5.0, 5.0, 85.0, 134.0, (1080, 1080)); HERO = (0, 8)
        B['care-home'] = badge('care-home', 'care-home', named=(CLIP == 'keep')); place(B['care-home'], 0.0, 27.0)
        W = wallet(); W['root'].location = (0, -W_OFF * MM, W_Z2 * MM)
        BEAMS = beam_for(B['care-home'])
    else:
        CAM = camera((0, -12, 6.0), 5.0, 5.0, 85.0, 136.0, (1080, 1080)); HERO = (0, 6)
        W = wallet(); W['root'].location = (0, -W_OFF * MM, -30.0 * MM)
        y_front = -(W_OFF + WD - W_WALL - 0.9)       # 앞칸 명찰의 앞면
        for k, (job, up, dx, rz) in enumerate([('duty-free', 30.0, 0.5, -0.6), ('hotel-front', 15.0, -0.4, 0.5), ('care-home', 0.0, 0.0, 0.0)]):
            slot = 2 - k                                       # 0 = 앞칸
            b = badge(job, job, named=True, ink_name=(slot == 0)); B[job] = b
            back_y = y_front + BT + slot * (BT + 0.7)
            b['root'].location = (dx * MM, back_y * MM, (-30.0 + W_FLOOR + up + BH / 2) * MM)
            b['root'].rotation_euler = (0, math.radians(rz), 0)
    board((0.0, 0.0), (1.0, 0.8)); LG = lights(HERO, key_w=26.0, boost=4.0, fill_w=4.0)
    SH = sheen((14, 27), 30.0, 16.0) if SHOT == 's2' else sheen((14, 4), 30.0, 18.0)
elif SHOT == 's4':
    CAM = camera((0, -14, 0), 5.0, 3.0, 85.0, 112.0, (1080, 1080)); HERO = (0, 0)
    B['care-home'] = badge('care-home', 'care-home', named=True); place(B['care-home'], 0.0, 0.0, lift=10.0, rot=(-3.0, 0.0, -4.0))
    board((0.0, 0.0), (1.0, 0.8)); LG = lights(HERO, key_w=26.0, boost=4.0, fill_w=4.0); SH = sheen((14, 0), 35.0, 14.0)

# ── 렌더 설정(스틸과 클립이 같은 값) ──
r = sc.render; r.engine = 'CYCLES'; r.resolution_percentage = PCT
p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
for d in p.devices: d.use = d.type == 'OPTIX'
cy = sc.cycles; cy.device = 'GPU'; cy.samples = SPP; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.01
cy.filter_width = 1.2           # 테와 사진이 흐리다는 지적: 화소 거르개를 기본 1.5에서 좁혀 가는 선과 사진 결을 또렷하게
cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
try: cy.denoising_use_gpu = True
except Exception: pass
cy.seed = 7; cy.use_animated_seed = False
cy.max_bounces = 16; cy.diffuse_bounces = 3; cy.glossy_bounces = 6; cy.transmission_bounces = 16; cy.transparent_max_bounces = 24
cy.volume_bounces = 0; cy.caustics_reflective = False; cy.caustics_refractive = False
cy.blur_glossy = 0.5; cy.sample_clamp_indirect = 4.0
r.use_persistent_data = True; r.film_transparent = False
r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'
sc.view_settings.view_transform = VIEW; sc.view_settings.look = 'None'; sc.view_settings.exposure = EXPO
sc.display_settings.display_device = 'sRGB'


# ── 움직임 ──
def ease(t):
    t = max(0.0, min(1.0, t)); return t * t * t * (t * (t * 6 - 15) + 10)


def seg(f, a, b): return ease((f - a) / (b - a))


def bell(f, a, b):
    t = (f - a) / (b - a)
    return math.sin(math.pi * t) ** 2 if 0 < t < 1 else 0.0


LENS = {'still': 1, 'care-home': 60, 'hotel-front': 60, 'duty-free': 60, 'record': 78, 'keep': 60, 'check': 72}
LEN = LENS[CLIP]
LIFT, TILT_X, TILT_Z = 30.0, -5.0, -6.0          # 고름: 3 cm 앞으로, 주광(왼쪽 위) 쪽으로 약 7.8도


def apply(f):
    """f번째 장(1부터)의 모습. 1장은 쉬는 모습과 같다."""
    if CLIP in OPEN:
        b = B[CLIP]; loc, rot = REST[CLIP]; t = seg(f, 2, 46)
        b['root'].location = loc + Vector((0, -LIFT * MM * t, 0))
        b['root'].rotation_euler = Euler((rot.x + math.radians(TILT_X) * t, rot.y, rot.z + math.radians(TILT_Z) * t), 'XYZ')
        e = (f - 14) / (46 - 14)
        set_val(b['mats']['acr'], 'EDGE_POS', (-0.058 + 0.116 * ease(e)))
        set_val(b['mats']['acr'], 'EDGE_GAIN', 7.0 * bell(f, 14, 46))
    elif CLIP == 'record':
        b = B['care-home']; x0, x1 = -14.6, 42.0
        rv = (x0 + (x1 - x0) * seg(f, 6, 60)) * MM if f > 1 else -0.05
        if f >= 62: rv = 0.06
        on = seg(f, 3, 9) * (1 - seg(f, 57, 63))
        for m in BEAMS['mats']: set_val(m, 'BEAM', on)
        for o in BEAMS['objs']: o.hide_render = on <= 1e-4
        BEAMS['root'].location.x = min(rv, x1 * MM)                  # 사라지는 동안은 이름 칸 끝에 머문다(62장에 명찰 밖으로 튀어 나가 떠 보였다)
        set_val(b['mats']['acr'], 'REVEAL', rv); set_val(b['mats']['line'], 'REVEAL', rv)   # 빛줄이 지나간 자리에 흰 마커 이름이 남는다
        b['mats']['line_obj'].hide_render = rv > 41.2 * MM          # 선이 다 사라진 뒤는 남기기 첫 장과 같게 숨긴다
    elif CLIP == 'keep':
        b = B['care-home']; loc, rot = REST['care-home']
        for o in BEAMS['objs']: o.hide_render = True
        back_y = -(W_OFF + WD - W_WALL - 0.9) + BT       # 앞칸
        z_end = (W_Z2 + W_FLOOR + BH / 2) * MM
        ty, tz = seg(f, 2, 17), seg(f, 7, 50)
        b['root'].location = Vector((loc.x, loc.y + (back_y * MM - loc.y) * ty, loc.z + (z_end - loc.z) * tz))
    elif CLIP == 'check':
        b = B['care-home']; e = (f - 4) / (58 - 4)
        set_val(b['mats']['acr'], 'HOLO_POS', -0.066 + 0.132 * ease(e))
        set_val(b['mats']['acr'], 'HOLO_GAIN', 1.0 * bell(f, 4, 58))


def rect_of(objs):
    xs, ys = [], []
    for o in objs:
        if o.type != 'MESH': continue
        mw = o.matrix_world
        for v in o.data.vertices:
            q = world_to_camera_view(sc, CAM, mw @ v.co); xs.append(q.x); ys.append(1 - q.y)
    return [round(min(xs), 4), round(min(ys), 4), round(max(xs) - min(xs), 4), round(max(ys) - min(ys), 4)]


def frame_list():
    if not FRAMES: return list(range(1, LEN + 1))
    if '-' in FRAMES:
        a, b = FRAMES.split('-'); return list(range(int(a), int(b) + 1))
    return [int(x) for x in FRAMES.split(',')]


def name_of(c):
    if len(CLIPS) == 1 and arg('--name'): return arg('--name')
    return SHOT if c == 'still' else (f'{SHOT}-{c}' if SHOT.startswith('s1') else {'record': 's2-record', 'keep': 's2-keep', 'check': 's4-check'}.get(c, f'{SHOT}-{c}'))


def reset_rest():
    """앞 클립이 옮긴 명찰과 옆면 빛 값을 쉬는 모습으로 되돌린다(한 블렌더에서 클립을 이어 구울 때)."""
    for tag, (loc, rot) in REST.items():
        B[tag]['root'].location = loc.copy(); B[tag]['root'].rotation_euler = rot.copy()
        acr = B[tag]['mats'].get('acr')
        if acr: set_val(acr, 'EDGE_POS', -1.0); set_val(acr, 'EDGE_GAIN', 0.0)


NAME_OUT = name_of(CLIP)
os.makedirs(os.path.join(OUT, 'rects'), exist_ok=True)
t_all = time.time(); times = []
if '--dry' in ARGS:      # 짓기만 확인(굽지 않는다): 물체 수와 화면 상자
    apply(1); bpy.context.view_layer.update()
    print('물체', len(bpy.data.objects), '손글씨', sorted(k for k, v in HAND.items() if v))
    RX, RY = sc.render.resolution_x, sc.render.resolution_y
    for tag, b in list(B.items()) + ([('wallet', W)] if W else []):
        if tag != 'wallet': print('상자', tag, rect_of(b['parts']))
        for key, (x0, x1, z0, z1), y in b.get('inks', []):
            qs = [world_to_camera_view(sc, CAM, b['root'].matrix_world @ Vector((x * MM, y * MM, z * MM))) for x in (x0, x1) for z in (z0, z1)]
            ys = [(1 - q.y) * RY for q in qs]; xs_ = [q.x * RX for q in qs]
            print(f'  잉크 {tag} {key}: 글자 높이 {max(ys) - min(ys):.1f}px 너비 {max(xs_) - min(xs_):.1f}px (x {min(xs_):.0f}~{max(xs_):.0f}, y {min(ys):.0f}~{max(ys):.0f})')
    sys.exit(0)
for ci, CLIP in enumerate(CLIPS):
    LEN = LENS[CLIP]; NAME_OUT = name_of(CLIP)
    if ci: reset_rest(); t_all = time.time(); times = []
    if CLIP == 'still':
        apply(1); bpy.context.view_layer.update()
        r.filepath = os.path.join(OUT, NAME_OUT + '.png'); t0 = time.time(); bpy.ops.render.render(write_still=True); times.append(time.time() - t0)
        rects = {tag: rect_of(b['parts']) for tag, b in B.items()}
        if W: rects['wallet'] = rect_of(W['parts'])
        json.dump(dict(shot=SHOT, rects=rects), open(os.path.join(OUT, 'rects', NAME_OUT + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('굽기', NAME_OUT, round(times[0], 1), '초', flush=True)
    else:
        fd = os.path.join(OUT, 'frames', NAME_OUT); os.makedirs(fd, exist_ok=True)
        fl = frame_list()
        for f in fl:
            apply(f); bpy.context.view_layer.update()
            r.filepath = os.path.join(fd, f'{f:04d}.png'); t0 = time.time(); bpy.ops.render.render(write_still=True); times.append(time.time() - t0)
            print('굽기', NAME_OUT, f, round(times[-1], 1), '초', flush=True)
        if CLIP in OPEN and LEN in fl:
            apply(LEN); bpy.context.view_layer.update()
            json.dump(dict(shot=SHOT, clip=CLIP, endRect=rect_of(B[CLIP]['parts'])), open(os.path.join(OUT, 'rects', NAME_OUT + '.json'), 'w', encoding='utf-8'), indent=1)
    json.dump(dict(name=NAME_OUT, frames=len(times), frameSeconds=round(sum(times) / max(1, len(times)), 2), total=round(time.time() - t_all, 1),
                   pct=PCT, spp=SPP), open(os.path.join(OUT, 'rects', NAME_OUT + '.time.json'), 'w', encoding='utf-8'), indent=1)
    print('끝', NAME_OUT, '장', len(times), '평균', round(sum(times) / max(1, len(times)), 2), '초, 모두', round(time.time() - t_all, 1), '초', flush=True)
