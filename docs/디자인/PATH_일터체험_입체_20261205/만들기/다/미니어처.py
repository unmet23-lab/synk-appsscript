# -*- coding: utf-8 -*-
"""PATH 일터 체험 입체 시안 「다 · 일터 미니어처」 장면을 짓고 굽는다(2026-12-05).

굽기는 공용 그래픽카드 줄 안에서만 부른다(굽기_규격.md).
  blender -b --factory-startup -P 미니어처.py -- --out <결과 폴더> [--scale 100] [--spp 80] --do <샷>:<클립>:<프레임>[:이름=값,…] [--do ...]
    샷    s1-pc · s1-phone · s2 · s3 · s4
    클립  s1: rest · care-home · hotel-front · duty-free / s2: record · keep / s3: records / s4: check
    프레임 0,35,69 · 0-69 · all
    넷째 칸은 그 굽기에만 쓰는 시험 값(fstop=2.8, pct=40, spp=32, cropX0…cropY1)이고 결과 폴더 이름에 붙는다.
  --rects  : 굽지 않고 s1 두 구도의 상자(manifest의 rect · endRect · coming · 물체 전체)를 <out>/rects.json으로 쓴다.
  --dry    : 굽지 않고 장면만 짓는다(s2는 종이가 가구에 닿는 프레임을 찾아 알린다).
  --plan   : 굽지 않고 어느 프레임을 굽고 어느 프레임을 멈춘 앞 프레임에서 복사할지 알린다.
  --resume : 이미 있는 프레임 PNG는 다시 굽지 않는다(상한에 끊긴 굽기를 이어 갈 때).
  --set 이름=값 : 시험 때 값 하나를 바꾼다(fstop, exposure, pcDist, pcShiftX 같은 것).
  --hw <폴더> : 손글씨 PNG 폴더. 없으면 <결과 폴더>/../손글씨/이름표 를 쓴다(시안/다 옆의 시안/손글씨/이름표).
프레임 PNG는 <out>/frames/<샷>-<클립>/####.png 로, 프레임마다 굽는 시간은 같은 폴더 frames.jsonl로 나온다.
"""
import bpy, bmesh, math, os, sys, json, time, shutil
import numpy as np
from mathutils import Vector, Matrix, Euler


class _Quiet:
    """줄을 띄운 셸이 사라져 출력 파이프가 끊겨도 print 때문에 굽기가 멈추지 않게 쓰기 오류를 삼킨다."""
    def __init__(self, s): self.s = s
    def write(self, x):
        try: return self.s.write(x)
        except Exception: return len(x)
    def flush(self):
        try: self.s.flush()
        except Exception: pass
    def __getattr__(self, k): return getattr(self.s, k)


sys.stdout = _Quiet(sys.stdout); sys.stderr = _Quiet(sys.stderr)

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..', '..'))

# ───────────────────────── 인자 ─────────────────────────
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
A = {'out': None, 'scale': 100, 'spp': 80, 'do': [], 'rects': False, 'dry': False, 'plan': False, 'resume': False, 'set': {}, 'hw': None}
_i = 0
while _i < len(argv):
    k = argv[_i]
    if k == '--out': A['out'] = argv[_i + 1]; _i += 2
    elif k == '--hw': A['hw'] = argv[_i + 1]; _i += 2
    elif k == '--scale': A['scale'] = int(argv[_i + 1]); _i += 2
    elif k == '--spp': A['spp'] = int(argv[_i + 1]); _i += 2
    elif k == '--do': A['do'].append(argv[_i + 1]); _i += 2
    elif k == '--rects': A['rects'] = True; _i += 1
    elif k == '--dry': A['dry'] = True; _i += 1
    elif k == '--plan': A['plan'] = True; _i += 1
    elif k == '--resume': A['resume'] = True; _i += 1
    elif k == '--set':
        kk, vv = argv[_i + 1].split('='); A['set'][kk] = float(vv); _i += 2
    else: raise SystemExit('모르는 인자: ' + k)
SET = A['set']
def P_(name, default):
    return SET.get(name, default)

# ───────────────────────── 치수와 이름 ─────────────────────────
ZF = 0.030            # 방 바닥 윗면(탁자 윗면에서)
BASE_H = 0.026        # 점토 받침
WALL_TOP = 0.096      # 벽 윗면(방 전체 높이 9.6 cm)
WALL_T = 0.008
SOF_D = 0.012         # 천장 턱(뒷벽에서 앞으로) 깊이(얕게: 빠져나오는 기록 종이 윗변이 닿지 않게)
SOF_Z0 = 0.0885       # 천장 턱 아랫면
MINE_Z = 0.0095       # 서랍 앞판의 「내 계정」 이름표 카드 가운데 높이(서랍 원점에서). 손잡이는 위쪽 1.70~1.88cm로 떨어져 있다
CUR = {'shot': ''}    # 지금 짓는 샷(_run이 적는다). s1에서는 서랍 이름표 카드를 비워 둔다
FRONT = {'care-home': (-0.17, 0.0, 'L'), 'hotel-front': (0.0, 0.0, 'L'), 'duty-free': (0.17, 0.0, 'R')}
_BY = P_('backY', 0.30)
BACK = {'medical-coordinator': (-0.15, _BY, 'L'), 'customer-care': (0.02, _BY, 'L'), 'trade-office': (0.19, _BY, 'R')}


def s1v3():
    """지금 짓는 장면이 첫 화면(s1) 셋째 판인지. 아니면(s2~s4) 둘째 판 장면을 그대로 짓는다."""
    return CUR['shot'].startswith('s1')


def s1_row_dy():
    """s1 줄 간격(방 가운데끼리, m). 아랫줄 뒷벽 윗변(9.6cm) 너머로 윗줄 이름판 앞 탁자와 그 접지 그림자가 다 보이고,
    그 사이에 탁자가 rowGap(바닥판 깊이 10cm의 30%) 넘게 비치는 거리다. 직교 카메라라 화면에서의 길이가 그대로 m다.
    = 바닥판 깊이 + 이름판이 받침 앞으로 나온 길이 + 접지 그림자 + 뒷벽이 가리는 탁자 길이(9.6cm/tan 높이각) + 보일 탁자/sin 높이각.
    (12-05 둘째 판 맹검: 휴대폰 윗줄 바닥판이 아랫줄 뒷벽에 바로 닿아 탁자가 안 보이고 그림자가 수평 직선으로 잘렸다.)"""
    e = math.radians(P_('s1Elev', 40.0)); G = P_('nameG', 0.014)
    fwd = name_plate_hg() * G * math.sin(math.radians(P_('plTilt', 25.0)))
    return 0.10 + fwd + P_('rowShadow', 0.012) + WALL_TOP / math.tan(e) + P_('rowGap', 0.030) / math.sin(e)


def layout(kind):
    """방 자리. s2~s4(둘째 판 장면)는 앞줄 셋 · 뒷줄 셋(FRONT/BACK).
    s1(셋째 판)은 고른 격자다. PC는 3열 2줄로 열린 셋(요양보호사, 호텔 프런트, 면세점 판매)이 윗줄(먼 줄), 곧 열릴 셋이 아랫줄이다
    (12-05 둘째 판 맹검: 시선이 먼저 닿는 윗줄에 흰 곧 열려요 방이 있었다). 휴대폰은 2열 3줄이고 읽는 차례(왼쪽에서 오른쪽,
    위에서 아래)대로 열린 셋이 먼저, 곧 열릴 셋이 뒤에 온다. 칸 사이는 colGap, 줄 사이는 s1_row_dy."""
    if not s1v3():
        return FRONT, BACK
    dy = s1_row_dy(); px = 0.14 + P_('colGap', 0.040)
    if kind == 'phone':
        hx = px / 2
        return ({'care-home': (-hx, 2 * dy, 'L'), 'hotel-front': (hx, 2 * dy, 'L'), 'duty-free': (-hx, dy, 'L')},
                {'medical-coordinator': (hx, dy, 'L'), 'customer-care': (-hx, 0.0, 'L'), 'trade-office': (hx, 0.0, 'L')})
    return ({'care-home': (-px, dy, 'L'), 'hotel-front': (0.0, dy, 'L'), 'duty-free': (px, dy, 'R')},
            {'medical-coordinator': (-px, 0.0, 'L'), 'customer-care': (0.0, 0.0, 'L'), 'trade-office': (px, 0.0, 'R')})
NAMES = {'care-home': '요양보호사', 'hotel-front': '호텔 프런트', 'duty-free': '면세점 판매',
         'medical-coordinator': '의료 코디네이터', 'customer-care': '고객상담', 'trade-office': '해외영업과 무역'}
OPEN = ['care-home', 'hotel-front', 'duty-free']
COMING = ['medical-coordinator', 'customer-care', 'trade-office']
CLIP_N = {'select': 70, 'record': 82, 'keep': 58, 'check': 70}
CREAM = '#f2ede4'      # 시안 페이지 바탕색. 탁자와 그림 가장자리가 이 색과 같다(12-05 미학 맹검: 둘레의 노란 빛 번짐이 겉돌았다)
SUN_DIR = Vector((-0.70, -0.47, 1.70)).normalized()   # 탁자만 비추는 해의 방향(키 빛과 같은 쪽: 앞 왼쪽 위)
TCAL = (1.0, 1.0, 1.0)  # 탁자 색 보정(미리보기에서 잰 탁자 색과 페이지 바탕의 비)

# ── 첫 화면(s1) 셋째 판(12-05 둘째 판 맹검 PC 3점 · 휴대폰 4점 기각 뒤) ──
# 직교 카메라라 여섯 방이 같은 각도와 크기로 보이고, 줄과 칸 사이에 탁자가 보이며, 빛은 앞 위쪽에서 와서 그림자가 짧다.
# PC는 열린 셋이 윗줄, 곧 열릴 셋이 아랫줄이다. 이름 여섯의 음절 높이가 같다(hw_metrics).
# s2~s4는 s1 카메라를 쓰지 않아 다시 굽지 않았고, 둘째 판 장면(FRONT/BACK 자리, 옛 빛, 옛 이름판)을 그대로 짓는다.
S1_SUN = Vector((-0.25, -0.55, 1.70)).normalized()   # s1의 키 빛 방향(앞 위쪽, 조금 왼쪽. 높이 70도)
S1_TSUN = Vector((0.0, -0.55, 1.70)).normalized()    # s1의 탁자 해 방향(바로 앞 위쪽. 높이 72도): 그림자가 방 뒤로 짧게 떨어져 방에 가린다

# 장면 속 글은 모두 그림 엔진이 조판 원고를 보고 그린 손글씨 PNG다(12-05 미학 맹검: 화면 기본 고딕을 평평하게 얹은 글은
# 합성 티가 난다. 브랜드 폰트 정본 §10-4, 유호님 12-02 「그림판에서 텍스트 그냥 아무거나 입힌 느낌」). 블렌더 FONT 글자는 쓰지 않는다.
# PNG는 RGB가 검정이고 알파가 잉크의 진하기다. 글이 놓일 면의 재질에서 알파로 바탕색과 잉크색을 섞는다(add_ink).
HW_DIR = None          # 손글씨 폴더(맨 아래에서 --hw 또는 결과 폴더 옆으로 정한다)
INK = '#1F2328'        # 밝은 판과 종이 위의 짙은 잉크(대비 4.5:1 이상)
# 기록 종이에는 제목, 이름, 날짜 셋만 쓴다(머리글 「일터 체험 기록」, 장면 수와 걸린 시간, 기록 번호는 뺐다).
REC_HW = {'care-home': ('record-care-home', 'date-1201'), 'hotel-front': ('record-hotel-front', 'date-1128'),
          'duty-free': ('record-duty-free', 'date-1124')}
PW, PL, PT = 0.020, 0.023, 0.00022      # 기록 종이 폭 · 길이 · 두께
DESK_Z = 2.60          # 요양보호사 방 책상 윗면(방 좌표 cm)
PRN_H, LID_H = 0.82, 0.12                # 인쇄기 몸과 뚜껑 높이(cm)


def lin(h):
    h = h.lstrip('#'); v = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


# ───────────────────────── 장면 바탕 ─────────────────────────
S = None; COL = None
MATS = {}; ROOMS = {}; OBJ = {}


def reset():
    global S, COL, MATS, ROOMS, OBJ
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = bpy.context.scene; COL = S.collection
    MATS = {}; ROOMS = {}; OBJ = {}


def link(o, parent=None):
    COL.objects.link(o)
    if parent is not None: o.parent = parent
    return o


def new_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; return m, nt, nt.nodes['Principled BSDF'], nt.nodes['Material Output']


# ───────────────────────── 재질 ─────────────────────────
def clay(name, hexc, rough=0.62, sss=0.22, bump=0.035, spec=0.30, sheen=0.0):
    """무광 점토: 살짝 속 비침, 아주 낮은 주파수의 손맛(점처럼 보이는 잔 무늬는 두지 않는다)."""
    if name in MATS: return MATS[name]
    m, nt, b, out = new_mat(name); N = nt.nodes; L = nt.links
    b.inputs['Base Color'].default_value = (*lin(hexc), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = spec
    b.inputs['Subsurface Weight'].default_value = sss
    b.inputs['Subsurface Radius'].default_value = (1.0, 0.72, 0.5)
    b.inputs['Subsurface Scale'].default_value = 0.0012
    if sheen > 0:
        b.inputs['Sheen Weight'].default_value = sheen; b.inputs['Sheen Roughness'].default_value = 0.6
    if bump > 0:
        tc = N.new('ShaderNodeTexCoord'); nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 120.0; nz.inputs['Detail'].default_value = 1.5; nz.inputs['Roughness'].default_value = 0.4
        bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = 0.0004
        L.new(tc.outputs['Object'], nz.inputs['Vector']); L.new(nz.outputs['Fac'], bp.inputs['Height']); L.new(bp.outputs['Normal'], b.inputs['Normal'])
    MATS[name] = m; return m


def plain(name, hexc, rough=0.5, metal=0.0, spec=0.5, coat=0.0, trans=0.0, ior=1.5, alpha=1.0):
    if name in MATS: return MATS[name]
    m, nt, b, out = new_mat(name)
    b.inputs['Base Color'].default_value = (*lin(hexc), 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec; b.inputs['Coat Weight'].default_value = coat
    b.inputs['Transmission Weight'].default_value = trans; b.inputs['IOR'].default_value = ior
    MATS[name] = m; return m


def hw_image(key_):
    img = bpy.data.images.load(os.path.join(HW_DIR, key_ + '.png'), check_existing=True)
    img.alpha_mode = 'STRAIGHT'
    return img


def hw_aspect(key_):
    w, h = hw_image(key_).size
    return w / h


INK_LEFT = {}


def hw_ink_left(key_):
    """그림 왼쪽 가장자리에서 잉크가 시작하는 자리(그림 폭에 대한 비율). 줄마다 그림 여백이 달라 그림 왼쪽을 맞추면 글 첫머리가 어긋난다."""
    if key_ not in INK_LEFT:
        img = hw_image(key_); w, h = img.size
        a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., 3]
        cols = np.where(a.max(0) > 0.16)[0]
        INK_LEFT[key_] = float(cols.min()) / w if len(cols) else 0.0
    return INK_LEFT[key_]


# 이름판 · 입간판 손글씨의 단어별 글자 수(음절 높이를 잴 때 단어 안을 이만큼 나눈다)
HW_WORDS = {'care-home': [5], 'hotel-front': [2, 3], 'duty-free': [3, 2], 'medical-coordinator': [2, 5],
            'customer-care': [4], 'trade-office': [5, 2], 'coming-soon': [1, 3]}
HWM = {}


def hw_metrics(key_):
    """손글씨 PNG의 잉크 상자와 음절 높이(그림 크기에 대한 비율, 위 · 왼쪽이 0).
    음절 높이: 빈 열이 그림 높이의 12% 넘게 이어지는 틈으로 단어를 나누고, 단어마다 글자 수만큼 고른 폭 자리 둘레(±28%)에서
    잉크가 가장 적은 열을 잘라, 음절마다 잰 잉크 높이의 가운데값이다(알파 0.3 넘는 화소).
    (12-05 둘째 판 맹검: 그림 높이를 같게 두니 그림마다 글자가 차지하는 몫이 달라 고객상담이 다른 이름보다 1.3배쯤 크고
    해외영업과 무역, 의료 코디네이터가 작았다. 이제 이 음절 높이가 여섯 이름 모두 같은 G가 되게 그림을 키운다.)"""
    if key_ in HWM: return HWM[key_]
    img = hw_image(key_); w, h = img.size
    a = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1, :, 3]
    m = a > 0.3; col = m.sum(0); xs = np.where(col > 0)[0]; rows = np.where(m.any(1))[0]
    gaps = []; x = int(xs.min())
    while x <= xs.max():
        if col[x] == 0:
            g0 = x
            while x <= xs.max() and col[x] == 0: x += 1
            if x - g0 > 0.12 * h: gaps.append((g0, x))
        else: x += 1
    bounds = []; s = int(xs.min())
    for g0, g1 in gaps: bounds.append((s, g0)); s = g1
    bounds.append((s, int(xs.max()) + 1))
    words = HW_WORDS[key_]
    if len(bounds) != len(words): raise SystemExit(f'{key_}: 단어 수가 다르다 {len(bounds)} {words}')
    hs = []; cuts = []
    for (w0, w1), n in zip(bounds, words):
        cs = [w0]
        for i in range(1, n):
            c = w0 + (w1 - w0) * i / n; r = 0.28 * (w1 - w0) / n
            lo, hi = int(c - r), int(c + r)
            cs.append(lo + int(np.argmin(col[lo:hi])))
        cs.append(w1)
        for c0, c1 in zip(cs[:-1], cs[1:]):
            rr = np.where(m[:, c0:c1].any(1))[0]
            hs.append(int(rr.max()) + 1 - int(rr.min())); cuts.append((c0 / w, c1 / w))
    HWM[key_] = {'syll': float(np.median(hs)) / h, 'x0': float(xs.min()) / w, 'x1': float(xs.max() + 1) / w,
                 'top': float(rows.min()) / h, 'bot': float(rows.max() + 1) / h, 'cuts': cuts}
    return HWM[key_]


def name_plate_hg():
    """이름판 높이(음절 높이 G의 배수). 여섯 판이 같은 높이이고, 잉크 상자가 가장 높은 이름에도 위아래 plPadY·G 여백이 남는다."""
    return max((hw_metrics(k)['bot'] - hw_metrics(k)['top']) / hw_metrics(k)['syll'] for k in OPEN + COMING) + 2 * P_('plPadY', 0.20)


def plate_layout(key_, G, padx_g, h_g):
    """판 한 장의 크기와 손글씨 자리(셋째 판). 음절 높이가 G가 되게 그림을 가로세로 같은 비율로 키우고, 판 너비는 잉크 폭에
    양옆 같은 여백(padx_g·G), 판 높이는 h_g·G이며, 잉크 상자 가운데가 판 가운데에 온다.
    돌려주는 값: 판 폭, 판 높이, add_ink 층(키, 그림 왼쪽 아래 x0 · z0, 그림 폭, 그림 높이)."""
    m = hw_metrics(key_); ih = G / m['syll']; iw = ih * hw_aspect(key_)
    w = (m['x1'] - m['x0']) * iw + 2 * padx_g * G
    x0 = -(m['x0'] + m['x1']) / 2 * iw
    z0 = -(1.0 - (m['top'] + m['bot']) / 2) * ih
    return w, h_g * G, (key_, x0, z0, iw, ih)


def add_ink(mat, layers, ink_hex=INK, ink_rough=0.9, ink_spec=0.12):
    """재질의 바탕색에 손글씨 잉크를 섞는다(글자 메시를 세우지 않는다).
    layers = [(키, x0, z0, 폭, 높이)]: 물체 좌표(m)에서 그림의 왼쪽 아래 (x0, z0)와 크기. 그림 비율은 부르는 쪽이 지킨다.
    잉크는 앞면(물체 좌표 법선이 -y)에만 묻고, 종이에 쓴 마커처럼 바탕보다 살짝 매트하며 빛을 내지 않는다. 보간은 Cubic."""
    nt = mat.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']
    tc = N.new('ShaderNodeTexCoord')
    pos = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], pos.inputs[0])
    nrm = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Normal'], nrm.inputs[0])

    def mth(op, a, bb):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: L.new(v, n.inputs[k_])
        return n.outputs[0]
    acc = None
    for key_, x0, z0, w, h in layers:
        u = mth('DIVIDE', mth('SUBTRACT', pos.outputs['X'], x0), w)
        v = mth('DIVIDE', mth('SUBTRACT', pos.outputs['Z'], z0), h)
        cb = N.new('ShaderNodeCombineXYZ'); L.new(u, cb.inputs['X']); L.new(v, cb.inputs['Y'])
        im = N.new('ShaderNodeTexImage'); im.image = hw_image(key_); im.interpolation = 'Cubic'; im.extension = 'CLIP'
        L.new(cb.outputs[0], im.inputs['Vector'])
        acc = im.outputs['Alpha'] if acc is None else mth('MAXIMUM', acc, im.outputs['Alpha'])
    fac = mth('MULTIPLY', acc, mth('LESS_THAN', nrm.outputs['Y'], -0.5))
    mix = N.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MIX'
    L.new(fac, mix.inputs[0])
    mix.inputs[6].default_value = tuple(b.inputs['Base Color'].default_value)
    mix.inputs[7].default_value = (*lin(ink_hex), 1)
    L.new(mix.outputs[2], b.inputs['Base Color'])
    for sock, to in (('Roughness', ink_rough), ('Specular IOR Level', ink_spec)):
        mr = N.new('ShaderNodeMapRange'); L.new(fac, mr.inputs['Value'])
        mr.inputs['To Min'].default_value = b.inputs[sock].default_value; mr.inputs['To Max'].default_value = to
        L.new(mr.outputs['Result'], b.inputs[sock])
    return mat


def wood_nodes(nt, c1, c2, cdark, plank=None, axis='Y', grain=0.0011, rough=0.42, coat=0.18, var=0.10):
    """결이 있는 나무의 Principled BSDF를 만든다. 좌표는 세계 위치라, 같은 재질 조각끼리 결이 이어진다.
    plank=(폭, 길이, 이음)이면 마루판(axis 방향으로 길다)."""
    N = nt.nodes; L = nt.links; b = N['Principled BSDF']
    geo = N.new('ShaderNodeNewGeometry'); sep = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], sep.inputs[0])
    comb = N.new('ShaderNodeCombineXYZ')
    a, c = ('Y', 'X') if axis == 'Y' else ('X', 'Y')
    L.new(sep.outputs[a], comb.inputs['X']); L.new(sep.outputs[c], comb.inputs['Y']); L.new(sep.outputs['Z'], comb.inputs['Z'])
    # 결: x(나무 길이 방향)를 따라 흐르는 가는 띠
    wv = N.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.bands_direction = 'Y'; wv.wave_profile = 'SIN'
    wv.inputs['Scale'].default_value = 2 * math.pi / (20 * grain)
    wv.inputs['Distortion'].default_value = 1.6; wv.inputs['Detail'].default_value = 2.0; wv.inputs['Detail Scale'].default_value = 0.6
    stretch = N.new('ShaderNodeMapping'); stretch.inputs['Scale'].default_value = (0.08, 1.0, 1.0)
    L.new(comb.outputs[0], stretch.inputs['Vector']); L.new(stretch.outputs[0], wv.inputs['Vector'])
    # 판마다 조금 다른 빛깔(이음은 가는 선)
    if plank:
        br = N.new('ShaderNodeTexBrick'); br.offset = 0.5; br.offset_frequency = 1; br.squash = 1.0; br.squash_frequency = 1
        br.inputs['Scale'].default_value = 1.0; br.inputs['Brick Width'].default_value = plank[1]; br.inputs['Row Height'].default_value = plank[0]
        br.inputs['Mortar Size'].default_value = plank[2]; br.inputs['Mortar Smooth'].default_value = 0.3; br.inputs['Bias'].default_value = 0.0
        br.inputs['Color1'].default_value = (*lin(c1), 1); br.inputs['Color2'].default_value = (*lin(c2), 1)
        br.inputs['Mortar'].default_value = (*lin(cdark), 1)
        L.new(comb.outputs[0], br.inputs['Vector'])
        base = br.outputs['Color']
    else:
        nz = N.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9.0; nz.inputs['Detail'].default_value = 1.0
        L.new(comb.outputs[0], nz.inputs['Vector'])
        mx0 = N.new('ShaderNodeMix'); mx0.data_type = 'RGBA'
        mx0.inputs['A'].default_value = (*lin(c1), 1); mx0.inputs['B'].default_value = (*lin(c2), 1)
        L.new(nz.outputs['Fac'], mx0.inputs['Factor'])
        base = mx0.outputs['Result']
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    L.new(base, mx.inputs['A']); mx.inputs['B'].default_value = (*lin(cdark), 1)
    gm = N.new('ShaderNodeMath'); gm.operation = 'MULTIPLY'; gm.inputs[1].default_value = var
    L.new(wv.outputs['Fac'], gm.inputs[0]); L.new(gm.outputs[0], mx.inputs['Factor'])
    L.new(mx.outputs['Result'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = 0.38
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.25
    # 결 따라 아주 얕은 굴곡
    bp = N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = 0.04; bp.inputs['Distance'].default_value = 0.0001
    L.new(wv.outputs['Fac'], bp.inputs['Height']); L.new(bp.outputs['Normal'], b.inputs['Normal'])
    return b


def wood(name, c1, c2, cdark, **kw):
    if name in MATS: return MATS[name]
    m, nt, b, out = new_mat(name); wood_nodes(nt, c1, c2, cdark, **kw); MATS[name] = m; return m


def attr_glow(nt, name='glow'):
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_type = 'OBJECT'; a.attribute_name = name
    return a.outputs['Fac']


def floor_mat(white=False):
    """방 바닥. 마루판(열린 방) 또는 흰 점토(곧 열릴 방)."""
    if white: return clay('floor_white', '#ECE9E3', sss=0.15)
    return wood('floor_oak', '#DDBF97', '#E6CDA8', '#B8946B', plank=(0.0085, 0.055, 0.00012), axis='Y', grain=0.0009, var=0.14)


def tile_mat():
    """오늘 걸을 자리: 쉴 때는 마루와 똑같고(보이지 않음), glow가 오르면 둥근 네모 빛 판이 된다."""
    if 'tile' in MATS: return MATS['tile']
    m, nt, b, out = new_mat('tile'); N = nt.nodes; L = nt.links
    wood_nodes(nt, '#DDBF97', '#E6CDA8', '#B8946B', plank=(0.0085, 0.055, 0.00012), axis='Y', grain=0.0009, var=0.14)
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs[0])
    def mth(op, a, bb=None, v=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        if isinstance(a, (int, float)): n.inputs[0].default_value = a
        else: L.new(a, n.inputs[0])
        if bb is not None:
            if isinstance(bb, (int, float)): n.inputs[1].default_value = bb
            else: L.new(bb, n.inputs[1])
        return n.outputs[0]
    half = 0.0075
    nx = mth('POWER', mth('DIVIDE', mth('ABSOLUTE', sp.outputs['X']), half), 5.0)
    ny = mth('POWER', mth('DIVIDE', mth('ABSOLUTE', sp.outputs['Y']), half), 5.0)
    n = mth('POWER', mth('ADD', nx, ny), 0.2)
    mr = N.new('ShaderNodeMapRange'); mr.interpolation_type = 'SMOOTHSTEP'
    L.new(n, mr.inputs['Value']); mr.inputs['From Min'].default_value = 0.55; mr.inputs['From Max'].default_value = 1.0
    mr.inputs['To Min'].default_value = 1.0; mr.inputs['To Max'].default_value = 0.0
    fac = mth('MULTIPLY', mr.outputs['Result'], attr_glow(nt))
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin('#FFF1D9'), 1)
    em.inputs['Strength'].default_value = P_('tileStrength', 1.35)
    mix = N.new('ShaderNodeMixShader'); L.new(mth('MULTIPLY', fac, 0.92), mix.inputs['Fac'])
    L.new(b.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs['Surface'])
    MATS['tile'] = m; return m


def strip_mat():
    """천장 턱 밑의 가는 등 줄. 꺼져 있으면 우윳빛 띠, glow가 오르면 따뜻하게 빛난다."""
    if 'strip' in MATS: return MATS['strip']
    m, nt, b, out = new_mat('strip'); N = nt.nodes; L = nt.links
    b.inputs['Base Color'].default_value = (*lin('#F3EEE4'), 1); b.inputs['Roughness'].default_value = 0.5
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin('#FFD9A6'), 1)
    mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = P_('stripStrength', 6.0)
    L.new(attr_glow(nt), mu.inputs[0]); L.new(mu.outputs[0], em.inputs['Strength'])
    ad = N.new('ShaderNodeAddShader'); L.new(b.outputs[0], ad.inputs[0]); L.new(em.outputs[0], ad.inputs[1]); L.new(ad.outputs[0], out.inputs['Surface'])
    MATS['strip'] = m; return m


def glow_mat(name, base_hex, glow_hex, strength):
    """작은 상태 불(꽉 찬 점 하나)."""
    if name in MATS: return MATS[name]
    m, nt, b, out = new_mat(name); N = nt.nodes; L = nt.links
    b.inputs['Base Color'].default_value = (*lin(base_hex), 1); b.inputs['Roughness'].default_value = 0.3
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin(glow_hex), 1)
    mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = strength
    L.new(attr_glow(nt), mu.inputs[0]); L.new(mu.outputs[0], em.inputs['Strength'])
    ad = N.new('ShaderNodeAddShader'); L.new(b.outputs[0], ad.inputs[0]); L.new(em.outputs[0], ad.inputs[1]); L.new(ad.outputs[0], out.inputs['Surface'])
    MATS[name] = m; return m


def window_mat():
    if 'window' in MATS: return MATS['window']
    m, nt, b, out = new_mat('window'); N = nt.nodes; L = nt.links
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs[0])
    mr = N.new('ShaderNodeMapRange'); L.new(sp.outputs['Z'], mr.inputs['Value'])
    mr.inputs['From Min'].default_value = -0.010; mr.inputs['From Max'].default_value = 0.010
    mr.inputs['To Min'].default_value = 0.85; mr.inputs['To Max'].default_value = 1.15
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin('#EEF4FB'), 1)
    mu = N.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = P_('windowStrength', 1.05)
    L.new(mr.outputs['Result'], mu.inputs[0]); L.new(mu.outputs[0], em.inputs['Strength'])
    L.new(em.outputs[0], out.inputs['Surface'])
    MATS['window'] = m; return m


def sun_dir():
    """탁자 해의 방향: s1 셋째 판은 바로 앞 위쪽(S1_TSUN), s2~s4는 둘째 판 그대로(SUN_DIR)."""
    if not s1v3(): return SUN_DIR
    return Vector((P_('s1SunX', S1_TSUN.x), P_('s1SunY', S1_TSUN.y), P_('s1SunZ', S1_TSUN.z))).normalized()


def t_sun():
    """탁자 해 세기. s1 셋째 판은 해를 키우고 하늘빛을 줄였다(t_sky): 넓은 하늘빛은 방 사이 4cm 골목에서 양쪽 벽(9.6cm)에 많이
    가려 골목 탁자가 회색으로 가라앉았다(미리보기에서 페이지 바탕보다 18~27단계 어둠). 해 1.3 · 하늘 1.2에서 5~15단계로 밝아지고,
    받침 둘레의 부드러운 접지 그림자는 남는다."""
    return P_('tSun', 1.3 if s1v3() else 0.95)


def t_sky():
    return P_('tSky', 1.2 if s1v3() else 1.55)


def table_albedo():
    """탁자 색. 탁자는 키 · 채움 · 테두리 빛을 받지 않고(빛 연결) 탁자만 비추는 해 둘과 하늘빛만 받는다. 해는 거리에 따라
    약해지지 않아서 탁자 어디서나 밝기가 같고, 그래서 카메라에 보이는 탁자 색이 페이지 바탕과 같아지는 반사율을 거꾸로 셈할 수 있다.
    (12-05 미학 맹검: 따뜻한 키 빛이 탁자 가운데를 노랗게 데워 바깥 페이지 바탕과 겉도는 후광이 됐다.)"""
    e = t_sun() * sun_dir().z + t_sky()
    w = P_('world', 0.30); wc = lin('#D9E6F5'); pg = lin(CREAM)
    cal = (P_('tCalR', TCAL[0]), P_('tCalG', TCAL[1]), P_('tCalB', TCAL[2]))
    return tuple(min(0.98, pg[i] / (w * wc[i] + e / math.pi) * cal[i]) for i in range(3))


def table_mat():
    """탁자: 무광 확산면(반사 없음). 색은 table_albedo가 정한다. 카메라 광선에만, 장면 둘레 타원 밖과 화면 가장자리에서
    페이지 바탕색 빛으로 바뀐다(탁자 색이 이미 같아서 경계가 보이지 않고, 가장자리는 화소 하나까지 바탕색과 같다)."""
    if 'table' in MATS: return MATS['table']
    m, nt, b, out = new_mat('table'); N = nt.nodes; L = nt.links
    N.remove(b)
    b = N.new('ShaderNodeBsdfDiffuse'); b.inputs['Color'].default_value = (*table_albedo(), 1); b.inputs['Roughness'].default_value = 0.0
    tc = N.new('ShaderNodeTexCoord'); sw = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Window'], sw.inputs[0])
    def mth(op, a, bb=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: L.new(v, n.inputs[k_])
        return n.outputs[0]
    def val(name, v0):
        n = N.new('ShaderNodeValue'); n.name = name; n.outputs[0].default_value = v0; return n.outputs[0]
    u, v = sw.outputs['X'], sw.outputs['Y']
    # 반지름은 가운데의 왼쪽 · 오른쪽 · 아래 · 위가 따로다(먼 탁자 쪽은 일찍, 조용한 자리 쪽은 늦게 지운다)
    ux = mth('SUBTRACT', u, val('vcx', 0.5)); vy = mth('SUBTRACT', v, val('vcy', 0.5))
    rxL, rxR, ryB, ryT = val('vrxL', 1.0), val('vrxR', 1.0), val('vryB', 1.0), val('vryT', 1.0)
    rx = mth('ADD', rxL, mth('MULTIPLY', mth('SUBTRACT', rxR, rxL), mth('GREATER_THAN', ux, 0.0)))
    ry = mth('ADD', ryB, mth('MULTIPLY', mth('SUBTRACT', ryT, ryB), mth('GREATER_THAN', vy, 0.0)))
    du = mth('DIVIDE', ux, rx); dv = mth('DIVIDE', vy, ry)
    r = mth('SQRT', mth('ADD', mth('MULTIPLY', du, du), mth('MULTIPLY', dv, dv)))
    ring = N.new('ShaderNodeMapRange'); ring.interpolation_type = 'SMOOTHSTEP'; ring.name = 'vring'
    L.new(r, ring.inputs['Value']); ring.inputs['To Min'].default_value = 0.0; ring.inputs['To Max'].default_value = 1.0
    d = mth('MINIMUM', mth('MINIMUM', u, mth('SUBTRACT', 1.0, u)), mth('MINIMUM', v, mth('SUBTRACT', 1.0, v)))
    edge = N.new('ShaderNodeMapRange'); edge.interpolation_type = 'SMOOTHSTEP'; edge.name = 'vedge'
    L.new(d, edge.inputs['Value']); edge.inputs['To Min'].default_value = 1.0; edge.inputs['To Max'].default_value = 0.0
    fade = mth('MAXIMUM', ring.outputs['Result'], edge.outputs['Result'])
    lp = N.new('ShaderNodeLightPath')
    mu = mth('MULTIPLY', fade, lp.outputs['Is Camera Ray'])
    em = N.new('ShaderNodeEmission'); em.name = 'cream'; em.inputs['Color'].default_value = (*lin(CREAM), 1)
    mix = N.new('ShaderNodeMixShader'); L.new(mu, mix.inputs['Fac'])
    L.new(b.outputs[0], mix.inputs[1]); L.new(em.outputs[0], mix.inputs[2]); L.new(mix.outputs[0], out.inputs['Surface'])
    MATS['table'] = m; return m


def set_vignette(cx, cy, rx, ry, r0, r1, edge):
    """화면 좌표(왼쪽 아래가 0,0) 타원에서 r0→r1 사이로 크림이 되고, 가장자리 edge 폭에서도 크림이 된다.
    rx=(왼쪽, 오른쪽) · ry=(아래, 위) 반지름(숫자 하나면 양쪽 같다). r0를 크게 주면 타원을, edge를 0으로 주면 가장자리를 끈다."""
    N = MATS['table'].node_tree.nodes
    rxl, rxr = rx if isinstance(rx, (tuple, list)) else (rx, rx)
    ryb, ryt = ry if isinstance(ry, (tuple, list)) else (ry, ry)
    for nm, x in (('vcx', cx), ('vcy', cy), ('vrxL', rxl), ('vrxR', rxr), ('vryB', ryb), ('vryT', ryt)): N[nm].outputs[0].default_value = x
    N['vring'].inputs['From Min'].default_value = r0; N['vring'].inputs['From Max'].default_value = r1
    N['vedge'].inputs['From Min'].default_value = 0.0; N['vedge'].inputs['From Max'].default_value = max(edge, 1e-4)
    N['vedge'].inputs['To Min'].default_value = 1.0 if edge > 0 else 0.0


def paper_mats(key):
    """기록 종이와 그 위 글자 재질. 인쇄기 틈 아래(cut)는 투명해 몸체 밖으로 삐져나오지 않는다."""
    out = []
    for kind, hexc, rough in (('paper', '#F6F0E2', 0.82), ('ink', '#17171a', 0.7), ('gray', '#63636a', 0.7)):
        m, nt, b, o = new_mat(f'{kind}-{key}'); N = nt.nodes; L = nt.links
        b.inputs['Base Color'].default_value = (*lin(hexc), 1); b.inputs['Roughness'].default_value = rough
        b.inputs['Specular IOR Level'].default_value = 0.25 if kind == 'paper' else 0.15
        if kind == 'paper':
            b.inputs['Subsurface Weight'].default_value = 0.12; b.inputs['Subsurface Scale'].default_value = 0.0004
        geo = N.new('ShaderNodeNewGeometry'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(geo.outputs['Position'], sp.inputs[0])
        v = N.new('ShaderNodeValue'); v.name = 'cut'; v.outputs[0].default_value = -1.0
        lt = N.new('ShaderNodeMath'); lt.operation = 'LESS_THAN'; L.new(sp.outputs['Z'], lt.inputs[0]); L.new(v.outputs[0], lt.inputs[1])
        tr = N.new('ShaderNodeBsdfTransparent'); mix = N.new('ShaderNodeMixShader'); mix.name = 'cutmix'
        L.new(lt.outputs[0], mix.inputs['Fac']); L.new(b.outputs[0], mix.inputs[1]); L.new(tr.outputs[0], mix.inputs[2])
        L.new(mix.outputs[0], o.inputs['Surface'])
        out.append(m)
    return out


# ───────────────────────── 형상 도우미 ─────────────────────────
def mesh_obj(name, me, mats, loc=(0, 0, 0), parent=None, smooth=True, sharp=35):
    o = bpy.data.objects.new(name, me); link(o, parent); o.location = loc
    for m in (mats if isinstance(mats, (list, tuple)) else [mats]): me.materials.append(m)
    if smooth:
        me.shade_smooth()
        if sharp: me.set_sharp_from_angle(angle=math.radians(sharp))
    return o


def add_bevel(o, w, seg=3):
    if w <= 0: return o
    bv = o.modifiers.new('bv', 'BEVEL'); bv.width = w; bv.segments = seg; bv.limit_method = 'ANGLE'
    bv.angle_limit = math.radians(40); bv.harden_normals = True
    return o


def box(name, x0, x1, y0, y1, z0, z1, mats, bevel=0.0005, seg=3, parent=None, origin=None, face=None):
    """좌표로 주는 상자. origin(세계)이 없으면 상자 가운데. face(normal)->재질 번호."""
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) if origin is None else Vector(origin)
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((x0 if v.co.x < 0 else x1, y0 if v.co.y < 0 else y1, z0 if v.co.z < 0 else z1)) - c
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = mesh_obj(name, me, mats, loc=c, parent=parent, smooth=bevel > 0, sharp=0)
    if face:
        for p in me.polygons: p.material_index = face(p.normal)
    add_bevel(o, bevel, seg)
    return o


def quad(name, w, h, mats, loc=(0, 0, 0), plane='XY', zc=0.0):
    """평면 네모 하나(가운데 원점). plane='XY'는 눕고, 'XZ'는 서서 z 가운데가 zc."""
    bm = bmesh.new()
    if plane == 'XY': pts = [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)]
    else: pts = [(-w / 2, 0, zc - h / 2), (w / 2, 0, zc - h / 2), (w / 2, 0, zc + h / 2), (-w / 2, 0, zc + h / 2)]
    bm.faces.new([bm.verts.new(p) for p in pts])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return mesh_obj(name, me, mats, loc=loc, smooth=False)


def lathe(name, prof, mats, loc=(0, 0, 0), seg=48, parent=None, face=None, bevel=0.0):
    """(반지름, 높이) 줄을 z축으로 돌린 몸. 첫 점과 끝 점은 축 위(반지름 0)에 둔다."""
    bm = bmesh.new(); rings = []
    for r, z in prof:
        if r < 1e-9: rings.append([bm.verts.new((0, 0, z))])
        else: rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for a, c in zip(rings[:-1], rings[1:]):
        if len(a) == 1 and len(c) == 1: continue
        if len(a) == 1:
            for i in range(seg): bm.faces.new((a[0], c[i], c[(i + 1) % seg]))
        elif len(c) == 1:
            for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], c[0]))
        else:
            for i in range(seg): bm.faces.new((a[i], a[(i + 1) % seg], c[(i + 1) % seg], c[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = mesh_obj(name, me, mats, loc=loc, parent=parent, smooth=True, sharp=50)
    if face:
        for p in me.polygons: p.material_index = face(p)
    if bevel: add_bevel(o, bevel, 2)
    return o


def rrect(name, w, h, r, depth, mats, loc=(0, 0, 0), seg=6, parent=None, bevel=0.0, axis='Y'):
    """둥근 네모 판. axis='Y'면 xz 평면에 서서 -y를 보고(뒷면 y=0, 앞면 y=-depth), 'Z'면 xy 평면에 눕는다(밑 z=0)."""
    bm = bmesh.new(); pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg); pts.append((cx + r * math.cos(a), cy + r * math.sin(a), 0.0))
    vs = [bm.verts.new(p) for p in pts]; f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, depth), verts=nv)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if axis == 'Y': me.transform(Matrix.Rotation(math.radians(90), 4, 'X'))   # z(두께) → -y, y(높이) → z
    o = mesh_obj(name, me, mats, loc=loc, parent=parent, smooth=True, sharp=40)
    if bevel: add_bevel(o, bevel, 2)
    return o


def mesh_bounds(me):
    xs = [v.co.x for v in me.vertices]; ys = [v.co.y for v in me.vertices]; zs = [v.co.z for v in me.vertices]
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def key(owner, path, pts):
    """pts = [(프레임, 값), ...]. 값을 넣고 열쇠를 박는다(기본 베지어 · 자동 고정 손잡이 = 부드러운 들고남)."""
    for f, v in pts:
        if path.startswith('['): owner[path[2:-2]] = v
        else: setattr(owner, path, v)
        owner.keyframe_insert(path, frame=f)


def key_node(sock, pts):
    for f, v in pts:
        sock.default_value = v; sock.keyframe_insert('default_value', frame=f)


# ───────────────────────── 방 ─────────────────────────
class Room:
    def __init__(self, job, cx, cy, side, kind):
        self.job, self.cx, self.cy, self.side, self.kind = job, cx, cy, side, kind
        self.objs = []; self.tiles = []; self.light = None; self.strip = None

    def P(self, x, y, z=0.0):
        """방 좌표(cm, z는 바닥 윗면에서) → 세계(m)."""
        return Vector((self.cx + x * 0.01, self.cy + y * 0.01, ZF + z * 0.01))

    def box(self, name, x0, x1, y0, y1, z0, z1, mats, bevel=0.5, seg=3, face=None):
        """방 좌표 cm 상자. bevel은 mm."""
        o = box(f'{self.job}:{name}', self.cx + x0 * 0.01, self.cx + x1 * 0.01, self.cy + y0 * 0.01, self.cy + y1 * 0.01,
                ZF + z0 * 0.01, ZF + z1 * 0.01, mats, bevel=bevel * 0.001, seg=seg, face=face)
        self.objs.append(o); return o

    def add(self, o):
        self.objs.append(o); return o


SIDE_FRONT_H = 0.014   # 옆벽 앞 끝 높이(바닥 윗면에서). 옆벽은 뒤에서 앞으로 비스듬히 낮아진다(단면 모형처럼)


def side_wall(name, x0, x1, y0, y1, mats, inner_sign):
    """옆벽 한 장: 뒤 끝은 벽 윗면 높이, 앞 끝은 바닥에서 SIDE_FRONT_H로 비스듬히 잘린 판. inner_sign=+1이면 안쪽 면이 +x를 본다."""
    zb, zf, zt = BASE_H, ZF + SIDE_FRONT_H, WALL_TOP - 0.0001
    bm = bmesh.new()
    v = {}
    for xi, x in ((0, x0), (1, x1)):
        v[xi, 'fb'] = bm.verts.new((x, y0, zb)); v[xi, 'bb'] = bm.verts.new((x, y1, zb))
        v[xi, 'bt'] = bm.verts.new((x, y1, zt)); v[xi, 'ft'] = bm.verts.new((x, y0, zf))
    for xi in (0, 1): bm.faces.new([v[xi, k] for k in ('fb', 'bb', 'bt', 'ft')])
    for a, b_ in (('fb', 'bb'), ('bb', 'bt'), ('bt', 'ft'), ('ft', 'fb')):
        bm.faces.new([v[0, a], v[0, b_], v[1, b_], v[1, a]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (zb + zt) / 2))
    for vv in bm.verts: vv.co -= c
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = mesh_obj(name, me, mats, loc=c, smooth=True, sharp=0)
    for p in me.polygons:
        n = p.normal
        p.material_index = 0 if n.x * inner_sign > 0.9 else (1 if (n.z > 0.3 or n.y < -0.9) else 2)
    add_bevel(o, 0.0008, 3)
    return o


def build_shell(R, paint_hex, cut_hex, outer_hex, white=False):
    """받침 · 뒷벽 · 양옆 벽 · 바닥 · 천장 턱. 여섯 방이 모두 같은 꼴이다: 벽은 뒷벽과 양옆 벽 셋, 두께 8mm, 뒷벽은 9.6cm,
    옆벽은 뒤 끝 9.6cm에서 앞 끝 바닥 위 1.4cm로 비스듬히 잘렸고, 바닥은 받침 앞면까지 와서 테두리가 모두 같다.
    (12-05 미학 맹검: 방마다 옆벽이 왼쪽이나 오른쪽 한쪽에만 있어 벽이 제각각 뚫린 듯 대충 만든 인상이었다.
    옆벽을 비스듬히 자른 것은 PC처럼 옆에서 비껴 보는 방에서도 벽 쪽 바닥과 가구가 가려지지 않게 하려는 것이다.)
    잘린 면(윗면 · 앞면)은 점토 속살 색으로."""
    paint = clay(f'paint-{R.job}', paint_hex, sss=0.18); cut = clay(f'cut-{"w" if white else "o"}', cut_hex, sss=0.25)
    outer = clay(f'outer-{"w" if white else "o"}', outer_hex, sss=0.25)
    hx, hy = 0.07, 0.05
    cx, cy = R.cx, R.cy
    base = box(f'{R.job}:base', cx - hx, cx + hx, cy - hy, cy + hy, 0.0, BASE_H, [outer], bevel=0.0012); R.objs.append(base)
    # 뒷벽
    def back_face(n):
        if n.y < -0.9: return 0
        if n.z > 0.9: return 1
        return 2
    bw = box(f'{R.job}:backwall', cx - hx, cx + hx, cy + hy - WALL_T, cy + hy, BASE_H, WALL_TOP, [paint, cut, outer], bevel=0.0008, face=back_face)
    R.objs.append(bw)
    # 양옆 벽(뒷벽 앞까지)
    R.objs.append(side_wall(f'{R.job}:sidewallL', cx - hx, cx - hx + WALL_T, cy - hy, cy + hy - WALL_T - 0.0001, [paint, cut, outer], +1))
    R.objs.append(side_wall(f'{R.job}:sidewallR', cx + hx - WALL_T, cx + hx, cy - hy, cy + hy - WALL_T - 0.0001, [paint, cut, outer], -1))
    # 바닥(벽 사이에 끼운 판)
    fx0, fx1 = cx - hx + WALL_T, cx + hx - WALL_T
    fl = box(f'{R.job}:floor', fx0, fx1, cy - hy, cy + hy - WALL_T, BASE_H - 0.0001, ZF, [floor_mat(white)], bevel=0.0003)
    R.objs.append(fl); R.floor = fl
    # 천장 턱: 뒷벽 위쪽에서 앞으로 SOF_D, 양옆 벽 사이
    def sof_face(n):
        if n.z < -0.9: return 0
        if n.z > 0.9 or n.y < -0.9: return 1
        return 2
    sf = box(f'{R.job}:soffit', fx0, fx1, cy + hy - WALL_T - SOF_D, cy + hy - WALL_T + 0.002, SOF_Z0, WALL_TOP - 0.0006,
             [paint, cut, outer], bevel=0.0006, face=sof_face)
    R.objs.append(sf)
    R.inner = (fx0, fx1, cy - hy, cy + hy - WALL_T)


SIGN_WHITE = '#F7F6F2'   # 이름판과 입간판의 흰 점토


def build_sign(R, ih, tilt=0.0, G=None, h_g=None):
    """받침 앞면의 이름판: 흰 점토 판에 그림 엔진 손글씨 이름(<방>.png)을 짙은 잉크로 쓴다. 글자 메시는 세우지 않고 판 재질에서
    그림의 알파로 바탕색과 잉크색을 섞는다(add_ink).
    판은 윗변을 받침 윗면 1.2mm 아래에 매단 채 아랫변을 tilt도 앞으로 내어 비스듬히 위를 본다(명패처럼). 판 뒤 세모 틈은 흰 점토 쐐기로 채운다.
    G를 주면(s1 셋째 판) 음절 높이가 G, 판 너비는 글에 맞춘 같은 양옆 여백, 판 높이는 여섯이 같은 h_g·G다(plate_layout).
    G가 없으면(s2~s4, 둘째 판) ih가 그림 높이이고 판은 그림 크기에 여백을 더한다.
    (SUIT 글자 메시 판은 12-05 미학 맹검에서 화면 고딕을 얹은 합성 티로 읽혀 손글씨로 바꿨다.)"""
    if G is None:
        asp = hw_aspect(R.job); iw = ih * asp
        padx, pady = P_('signPadX', 0.0045), P_('signPadY', 0.0010)
        w = iw + 2 * padx; h = ih + 2 * pady; layer = (R.job, -iw / 2, -ih / 2, iw, ih)
    else:
        w, h, layer = plate_layout(R.job, G, P_('plPadX', 0.42), h_g)
    rr = min(0.0030, h / 2 - 0.0005)
    pm = add_ink(clay(f'plaque-{R.job}', SIGN_WHITE, rough=0.55, sss=0.15, bump=0.0), [layer])
    pl = rrect(f'{R.job}:plaque', w, h, rr, 0.0016, [pm], loc=(R.cx, R.cy - 0.05, BASE_H / 2), bevel=0.0004)
    pl['hw'] = R.job; pl['ih'] = layer[4]; pl['layer'] = json.dumps(list(layer[1:])); pl['G'] = G or 0.0; R.objs.append(pl)
    a = math.radians(tilt); y0, zt = R.cy - 0.05, BASE_H - 0.0012
    pv = bpy.data.objects.new(f'{R.job}:sign-pivot', None); link(pv)
    pv.location = (R.cx, y0, zt); pv.rotation_euler = (-a, 0.0, 0.0)
    pl.parent = pv; pl.location = (0.0, 0.0, -h / 2)
    if tilt > 0.5:
        wm = clay('plaque-wedge', SIGN_WHITE, rough=0.55, sss=0.15, bump=0.0)
        bm = bmesh.new(); hw = w / 2 - rr - 0.0005
        tri = [(0.0, 0.0), (0.0, -h * math.cos(a) + 0.0004), (-(h - 0.0004) * math.sin(a), -(h - 0.0004) * math.cos(a))]
        vs = [bm.verts.new((x, y0 + dy, zt + dz)) for x in (-hw, hw) for dy, dz in tri]
        for f_ in ((0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)): bm.faces.new([vs[i] for i in f_])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f'{R.job}:sign-wedge'); bm.to_mesh(me); bm.free()
        wd = mesh_obj(f'{R.job}:sign-wedge', me, [wm], loc=(R.cx, 0, 0), smooth=False)
        R.objs.append(wd)
    return pl


def build_soon(R, ih, at=(-2.9, -3.3), G=None):
    """곧 열릴 방 바닥 앞쪽의 작은 입간판(A자로 선 두 판). 앞판에 손글씨 「곧 열려요」(coming-soon.png)를 이름보다 조금 작게 쓴다.
    방 이름판(받침 앞)에는 이름만 둔다: 판에 함께 쓰면 PC 뒷줄에서 둘 다 18화소를 넘기려면 판이 받침보다 높아진다.
    G를 주면(s1 셋째 판) 음절 높이가 G이고 판은 글에 맞춘 같은 양옆 여백, 세 방의 입간판이 모두 같다."""
    if G is None:
        asp = hw_aspect('coming-soon'); iw = ih * asp
        padx, pady = P_('soonPadX', 0.0030), P_('soonPadY', 0.0012)
        w = iw + 2 * padx; h = ih + 2 * pady; layer = ('coming-soon', -iw / 2, -ih / 2, iw, ih)
        a = math.radians(P_('soonLean', 16.0))
    else:
        m = hw_metrics('coming-soon')
        w, h, layer = plate_layout('coming-soon', G, P_('soonPadXg', 0.30), (m['bot'] - m['top']) / m['syll'] + 2 * P_('soonPadYg', 0.20))
        a = math.radians(P_('soonLean3', 20.0))
    rr = min(0.0022, h / 2 - 0.0005)
    root = bpy.data.objects.new(f'{R.job}:soon-root', None); link(root); root.location = R.P(at[0], at[1], 0.0)
    fm = add_ink(clay(f'soon-{R.job}', SIGN_WHITE, rough=0.55, sss=0.15, bump=0.0), [layer])
    bmat = clay('soon-back', SIGN_WHITE, rough=0.55, sss=0.15, bump=0.0)
    out = []
    for nm, mat, s_ in (('soon', fm, -1), ('soon-back', bmat, +1)):
        p = rrect(f'{R.job}:{nm}', w, h, rr, 0.0012, [mat], bevel=0.0003)
        p.parent = root; p.rotation_euler = (s_ * a, 0.0, 0.0)
        p.location = (0.0, s_ * (h / 2) * math.sin(a), (h / 2) * math.cos(a))
        if nm == 'soon': p['hw'] = 'coming-soon'; p['ih'] = layer[4]; p['layer'] = json.dumps(list(layer[1:])); p['G'] = G or 0.0
        out.append(p); R.objs.append(p)
    return out


def arch(name, r, th, wd, mats, loc, seg=24):
    """반원 띠(헤드셋 머리띠): xz 평면의 반지름 r 반원을 따라 두께 th · 폭 wd(y)의 네모 단면을 쓸었다. 양 끝은 막혀 있다."""
    bm = bmesh.new(); rings = []
    for i in range(seg + 1):
        t = math.pi * i / seg; c, s = math.cos(t), math.sin(t)
        rings.append([bm.verts.new(((r + dr) * c, yy, (r + dr) * s)) for dr, yy in ((-th / 2, -wd / 2), (th / 2, -wd / 2), (th / 2, wd / 2), (-th / 2, wd / 2))])
    for a_, b_ in zip(rings[:-1], rings[1:]):
        for k in range(4): bm.faces.new((a_[k], a_[(k + 1) % 4], b_[(k + 1) % 4], b_[k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    return mesh_obj(name, me, mats, loc=loc, smooth=True, sharp=60)


def ceiling_light(R):
    """천장 턱 밑 면광(따뜻한 2700K 빛)과 그 앞 가장자리의 가는 등 줄."""
    fx0, fx1, y0, y1 = R.inner
    L = bpy.data.lights.new(f'{R.job}:light', 'AREA'); L.shape = 'RECTANGLE'; L.size = (fx1 - fx0) * 0.92; L.size_y = SOF_D * 0.7
    L.energy = 0.0; L.color = lin('#FFD7A8'); L.spread = math.radians(P_('roomSpread', 100.0))   # 벽을 하얗게 태우지 않게 아래로 모은다
    # 빛은 천장 턱 앞 가장자리보다 조금 앞에 둔다(뒷벽 윗부분만 하얗게 타지 않게)
    o = bpy.data.objects.new(f'{R.job}:light', L); link(o); o.location = ((fx0 + fx1) / 2, y1 - SOF_D - 0.003, SOF_Z0 - 0.0004)
    o.visible_camera = False; o.visible_glossy = False; o.visible_transmission = False
    R.light = o
    st = box(f'{R.job}:strip', fx0 + 0.003, fx1 - 0.003, y1 - SOF_D + 0.0008, y1 - SOF_D + 0.0026, SOF_Z0 - 0.0007, SOF_Z0 + 0.0002, [strip_mat()], bevel=0.0002, seg=2)
    st['glow'] = 0.0; R.strip = st; R.objs.append(st)


def tiles(R, pts):
    for i, (x, y) in enumerate(pts):
        o = quad(f'{R.job}:tile{i}', 0.015, 0.015, [tile_mat()], loc=R.P(x, y, 0.025))
        o['glow'] = 0.0; o.visible_shadow = False
        R.tiles.append(o)


# ── 열린 방 살림 ──
def furnish_care(R):
    oak = wood('oak_light', '#D6B68D', '#E0C49E', '#B48E64', axis='X', grain=0.0008, var=0.15)
    sage = clay('sage', '#CFDCC2', sss=0.18)
    # 낮은 벽 띠(연한 세이지)와 가는 손잡이 줄
    fx0, fx1, y0, y1 = R.inner
    R.add(box('care:wainscot-b', fx0, fx1, y1 - 0.0006, y1 + 0.0001, ZF, ZF + 0.019, [sage], bevel=0.0002, seg=2))
    # 옆벽 띠는 비스듬한 옆벽이 띠보다 높아지는 자리(앞에서 1.4cm 뒤)부터
    R.add(box('care:wainscot-s', fx0 - 0.0001, fx0 + 0.0006, R.cy - 0.036, y1, ZF, ZF + 0.019, [sage], bevel=0.0002, seg=2))
    R.add(box('care:wainscot-r', fx1 - 0.0006, fx1 + 0.0001, R.cy - 0.036, y1, ZF, ZF + 0.019, [sage], bevel=0.0002, seg=2))
    R.add(box('care:rail', fx0 + 0.003, fx1 - 0.001, y1 - 0.0022, y1 - 0.0004, ZF + 0.0185, ZF + 0.0203, [oak], bevel=0.0005, seg=2))
    # 책상(뒷벽 가운데)과 「내 계정」 서랍장(왼쪽)
    # 책상은 서랍장보다 조금 낮다: 종이가 다 나와도 천장 턱 아래에 넉넉히 남게
    R.box('desk-top', -3.15, -0.25, 1.25, 4.15, DESK_Z - 0.30, DESK_Z, [oak], bevel=0.6)
    R.box('desk-legL', -3.05, -2.80, 1.40, 4.05, 0.0, DESK_Z - 0.30, [oak], bevel=0.3)
    R.box('desk-legR', -0.60, -0.35, 1.40, 4.05, 0.0, DESK_Z - 0.30, [oak], bevel=0.3)
    R.box('desk-back', -2.80, -0.60, 3.80, 4.05, 1.0, DESK_Z - 0.30, [oak], bevel=0.2)
    build_pedestal(R)
    build_printer(R)
    # 창(뒷벽 오른쪽, 침대 위)과 민무늬 커튼
    frame = clay('frame_white', '#F4F1EA', sss=0.15)
    R.box('win-frame', 0.55, 4.45, 3.95, 4.18, 3.45, 5.65, [frame], bevel=0.4)
    pane = R.box('win-pane', 0.80, 4.20, 3.92, 3.97, 3.70, 5.40, [window_mat()], bevel=0.0)
    R.box('win-mull', 2.44, 2.56, 3.88, 3.95, 3.70, 5.40, [frame], bevel=0.2)
    cur = clay('curtain', '#ECE7DA', sss=0.3, sheen=0.4)
    for nm, x0 in (('curL', -0.15), ('curR', 4.35)):
        o = curtain(f'care:{nm}', R.P(x0 + 0.40, 3.78, 5.72), 0.0080, 0.0272, cur); R.add(o)
    R.box('cur-box', -0.30, 5.30, 3.55, 4.18, 5.60, 5.80, [frame], bevel=0.4)
    # 돌봄 침대(오른쪽 벽이 생겨 폭을 줄였다: 침대 오른쪽에 빛 판 하나가 들어갈 자리를 남긴다)
    white = clay('sheet', '#F7F5F0', sss=0.3)
    meadow = clay('blanket', '#7DB45A', rough=0.78, sss=0.12, sheen=0.5)
    R.box('bed-frame', 0.45, 4.05, -2.55, 4.05, 0.55, 1.05, [oak], bevel=0.6)
    R.box('bed-legs', 0.65, 3.85, -2.35, 3.85, 0.0, 0.55, [clay('bedleg', '#BFB8AD')], bevel=0.3)
    R.box('mattress', 0.55, 3.95, -2.45, 3.95, 1.05, 1.85, [white], bevel=1.6, seg=4)
    R.box('headboard', 0.40, 4.10, 3.70, 4.08, 0.4, 3.05, [oak], bevel=0.9)
    R.box('footboard', 0.40, 4.10, -2.70, -2.42, 0.4, 2.15, [oak], bevel=0.9)
    R.box('rail', 3.98, 4.14, -1.20, 2.40, 1.75, 2.35, [clay('bedrail', '#E9E5DD')], bevel=0.5)
    R.box('pillow', 1.00, 3.50, 2.55, 3.65, 1.75, 2.35, [white], bevel=2.6, seg=4)
    R.box('blanket', 0.42, 4.08, -2.40, 1.75, 1.72, 2.18, [meadow], bevel=1.8, seg=4)
    R.box('blanket-fold', 0.44, 4.06, 1.20, 2.05, 2.00, 2.34, [white], bevel=1.4, seg=4)
    # 침대 옆 탁자와 손잡이 없는 컵(차가 담겨 있다)
    R.box('side-table', 4.45, 6.05, 2.30, 4.10, 0.0, 2.05, [oak], bevel=0.6)
    R.box('side-groove', 4.55, 5.95, 2.27, 2.31, 1.35, 1.40, [clay('groove', '#A88560')], bevel=0.0)
    cupm = clay('cup', '#F6F3EC', rough=0.35, sss=0.2, bump=0.0); tea = plain('tea', '#8A5A35', rough=0.12, spec=0.6)
    r1, r2, h = 0.0030, 0.0035, 0.0052
    cup = lathe('care:cup', [(0, 0), (r1, 0), (r2, h), (r2 - 0.00035, h), (r2 - 0.00045, h - 0.0009), (0, h - 0.0009)],
                [cupm, tea], loc=R.P(5.25, 3.20, 2.05),
                face=lambda p: 1 if (p.normal.z > 0.9 and h - 0.0012 < p.center.z < h - 0.0005) else 0)
    R.add(cup)
    # 작은 안락의자: 앞 오른쪽 구석, 등받이를 오른쪽 벽에 대고 방 안을 본다. 등받이를 낮춰 뒤의 빛 판을 가리지 않는다
    # (12-05 시안 쪽 지적: 셋째 빛 판이 안락의자 등받이에 걸렸다).
    chair = clay('armchair', '#D9AE90', rough=0.7, sss=0.2, sheen=0.3)
    R.box('chair-seat', 4.35, 6.10, -4.85, -3.05, 0.0, 1.05, [chair], bevel=2.0, seg=4)
    R.box('chair-back', 5.50, 6.12, -4.85, -3.05, 0.9, 2.20, [chair], bevel=2.2, seg=4)
    R.box('chair-armF', 4.35, 6.10, -4.90, -4.40, 0.9, 1.65, [chair], bevel=1.8, seg=4)
    R.box('chair-armB', 4.35, 6.10, -3.50, -3.00, 0.9, 1.65, [chair], bevel=1.8, seg=4)
    tiles(R, [(-4.55, -3.75), (-1.70, -0.25), (P_('cT3x', 4.95), P_('cT3y', 1.10)), (2.55, -3.85), (-4.65, -0.85)])


def curtain(name, p, w, h, mat):
    """민무늬 커튼: 위에서 아래로 늘어진 부드러운 주름 판(점 · 고리 없음)."""
    nx, nz = 24, 6
    bm = bmesh.new(); grid = []
    for j in range(nz + 1):
        row = []
        for i in range(nx + 1):
            u = i / nx; z = -h * j / nz
            y = 0.0012 * math.sin(u * math.pi * 6.0) * (0.7 + 0.3 * j / nz)
            row.append(bm.verts.new((w * (u - 0.5), y, z)))
        grid.append(row)
    for j in range(nz):
        for i in range(nx):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = mesh_obj(name, me, [mat], loc=p, smooth=True, sharp=0)
    so = o.modifiers.new('so', 'SOLIDIFY'); so.thickness = 0.0007
    return o


def build_pedestal(R):
    """책상 왼쪽의 「내 계정」 서랍장(떡갈나무). 서랍은 앞판(글자 · 버터색 막대 손잡이) + 낮은 상자. 위에는 고정 띠."""
    oak = wood('oak_cab', '#D2B08A', '#DABB98', '#A98760', axis='X', grain=0.0007, var=0.28)
    x0, x1, y0, y1 = -6.10, -3.25, 1.25, 4.15
    t = 0.15
    R.box('ped-top', x0, x1, y0, y1, 2.70, 2.85, [oak], bevel=0.4)
    R.box('ped-bot', x0, x1, y0, y1, 0.0, 0.20, [oak], bevel=0.3)
    R.box('ped-sideL', x0, x0 + t, y0, y1, 0.20, 2.70, [oak], bevel=0.25)
    R.box('ped-sideR', x1 - t, x1, y0, y1, 0.20, 2.70, [oak], bevel=0.25)
    R.box('ped-backp', x0 + t, x1 - t, y1 - t, y1, 0.20, 2.70, [oak], bevel=0.1)
    R.box('ped-rail', x0 + t, x1 - t, y0, y0 + 0.18, 2.47, 2.70, [oak], bevel=0.25)
    # 서랍(움직이는 묶음): 원점은 닫힌 서랍 앞판의 앞면 가운데 아래. 앞판이 높아 세운 기록 종이가 닫힐 때 띠 아래로 들어간다.
    dr = bpy.data.objects.new('care:drawer', None); link(dr); dr.location = R.P((x0 + x1) / 2, y0, 0.22)
    OBJ['drawer'] = dr; OBJ['drawer_closed'] = dr.location.copy()
    W = (x1 - x0) - 2 * t - 0.04     # cm
    def dbox(name, a0, a1, b0, b1, c0, c1, mats, bev=0.25):
        o = box(f'care:{name}', a0 * 0.01, a1 * 0.01, b0 * 0.01, b1 * 0.01, c0 * 0.01, c1 * 0.01, mats, bevel=bev * 0.001, seg=2)
        o.parent = dr; R.objs.append(o); return o
    dbox('dr-front', -(x1 - x0) / 2 + 0.06, (x1 - x0) / 2 - 0.06, 0.0, 0.20, 0.0, 2.21, [oak], 0.35)
    dbox('dr-bottom', -W / 2, W / 2, 0.20, 2.62, 0.0, 0.15, [oak], 0.1)
    dbox('dr-sideL', -W / 2, -W / 2 + 0.12, 0.20, 2.62, 0.0, 1.05, [oak], 0.15)
    dbox('dr-sideR', W / 2 - 0.12, W / 2, 0.20, 2.62, 0.0, 1.05, [oak], 0.15)
    dbox('dr-back', -W / 2, W / 2, 2.50, 2.62, 0.0, 1.05, [oak], 0.15)
    # 「내 계정」 이름표: 앞판에 얇은 놋쇠빛 틀을 붙이고 종이 카드를 꽂았다. 카드에는 손글씨 my-account를 짙은 잉크로 쓴다.
    # 첫 화면(s1)에서는 서랍이 손톱만 해서 글이 어느 크기에서도 읽히지 않아(12-05 시안 쪽 지적) 카드를 비워 둔다.
    # 버터색 막대 손잡이(고리 없이 앞판에 붙은 막대)는 카드 위쪽으로 3mm 떨어뜨렸다. 글 바로 아래에 붙어 있을 때는
    # 작게 보면 밑줄이나 형광펜처럼 읽혔다(12-05 시안 쪽 지적).
    cw, ch, cz = P_('cardW', 0.0170), P_('cardH', 0.0078), MINE_Z
    card_m = clay('mine_card', '#F7F3EA', rough=0.8, sss=0.1, bump=0.0)
    if not CUR['shot'].startswith('s1'):
        ih = P_('mineIh', 0.0056); iw = ih * hw_aspect('my-account')
        add_ink(card_m, [('my-account', -iw / 2, -ih / 2, iw, ih)])
    card = box('care:card', -cw / 2, cw / 2, -0.00035, 0.0, cz - ch / 2, cz + ch / 2, [card_m], bevel=0.0001, seg=1, origin=(0, 0, cz))
    card.parent = dr; R.objs.append(card)
    if not CUR['shot'].startswith('s1'): card['hw'] = 'my-account'; card['ih'] = ih
    brass = plain('holder', '#C8B07C', rough=0.42, metal=1.0)
    fw, fd = 0.0006, 0.0007
    for nm, a0, a1, c0, c1 in (('L', -cw / 2 - fw, -cw / 2, cz - ch / 2 - fw, cz + ch / 2 + fw), ('R', cw / 2, cw / 2 + fw, cz - ch / 2 - fw, cz + ch / 2 + fw),
                               ('B', -cw / 2, cw / 2, cz - ch / 2 - fw, cz - ch / 2), ('T', -cw / 2, cw / 2, cz + ch / 2, cz + ch / 2 + fw)):
        fo = box(f'care:holder{nm}', a0, a1, -fd, 0.0, c0, c1, [brass], bevel=0.00015, seg=2); fo.parent = dr; R.objs.append(fo)
    butter = clay('butter', '#f6c744', rough=0.38, sss=0.1, bump=0.0)
    hz0 = P_('handleZ', 0.0170)
    hb = box('care:handle', -0.0064, 0.0064, -0.0013, 0.0, hz0, hz0 + 0.0018, [butter], bevel=0.0005, seg=3)
    hb.parent = dr; R.objs.append(hb)


def build_printer(R):
    """작은 기록 인쇄기(먹빛 무광). 위 틈에서 종이가 뒤로 살짝 기운 채 밀려 나온다."""
    body = clay('printer', '#34353A', rough=0.55, sss=0.0, bump=0.0, spec=0.35)
    top = clay('printer_top', '#3E4045', rough=0.45, sss=0.0, bump=0.0, spec=0.4)
    slot = plain('slot', '#0c0c0e', rough=0.8, spec=0.1)
    x0, x1, y0, y1 = -2.85, -0.55, 1.70, 3.55
    zb, zt = DESK_Z, DESK_Z + PRN_H; zl = zt + LID_H
    R.box('printer', x0, x1, y0, y1, zb, zt, [body], bevel=1.6, seg=4)
    R.box('printer-lid', x0 + 0.12, x1 - 0.12, y0 + 0.55, y1 - 0.12, zt, zl, [top], bevel=0.9, seg=3)
    sy = y0 + 0.36
    R.box('printer-slot', (x0 + x1) / 2 - 1.08, (x0 + x1) / 2 + 1.08, sy - 0.05, sy + 0.05, zt + 0.06, zt + 0.135, [slot], bevel=0.0)
    led = lathe('care:led', [(0, 0), (0.0006, 0), (0.00058, 0.00025), (0.0003, 0.0005), (0, 0.00055)], [glow_mat('led', '#2f3a2c', '#8EE07A', 4.0)],
                loc=R.P(x1 - 0.45, y0 + 0.02, zt - 0.22), seg=24)
    led.rotation_euler = (math.radians(90), 0, 0); led['glow'] = 0.0; R.objs.append(led); OBJ['led'] = led
    OBJ['slot'] = R.P((x0 + x1) / 2, sy, zt + 0.135)


def furnish_hotel(R):
    oak = wood('oak_desk', '#CDA57A', '#D8B489', '#A9805A', axis='X', grain=0.0008, var=0.15)
    lapis = clay('lapis', '#3D6BC9', rough=0.5, sss=0.08, bump=0.0)
    fx0, fx1, y0, y1 = R.inner
    R.add(box('hotel:band', fx0, fx1, y1 - 0.0007, y1 + 0.0001, ZF + 0.031, ZF + 0.040, [lapis], bevel=0.0002, seg=2))
    # 프런트 데스크: 나무 몸 + 앞면 라피스 판 + 나무 상판
    R.box('desk-body', -4.00, 3.20, -1.45, 0.50, 0.0, 2.55, [oak], bevel=0.6)
    R.box('desk-panel', -3.80, 3.00, -1.53, -1.44, 0.25, 2.35, [lapis], bevel=0.35)
    R.box('desk-top', -4.15, 3.35, -1.65, 0.60, 2.55, 2.80, [oak], bevel=0.6)
    # 작은 둥근 종
    brass = plain('brass', '#D7B36C', rough=0.28, metal=1.0)
    R.add(lathe('hotel:bell-base', [(0, 0), (0.0042, 0), (0.0042, 0.0006), (0.0036, 0.0009), (0, 0.0009)], [plain('bellbase', '#2B2B30', rough=0.4)], loc=R.P(2.15, -0.75, 2.80)))
    dome = [(0, 0.0009)] + [(0.0034 * math.cos(a), 0.0009 + 0.0031 * math.sin(a)) for a in [math.radians(d) for d in range(0, 91, 10)]][:-1] + [(0, 0.0040)]
    R.add(lathe('hotel:bell', dome, [brass], loc=R.P(2.15, -0.75, 2.80)))
    R.add(lathe('hotel:bell-knob', [(0, 0.0038), (0.0007, 0.0040), (0.0007, 0.0049), (0, 0.0051)], [brass], loc=R.P(2.15, -0.75, 2.80)))
    # 모니터(뒷면이 우리 쪽, 조금 돌려 화면 끝이 보인다)
    char = clay('monitor', '#2E2F34', rough=0.45, sss=0.0, bump=0.0, spec=0.4)
    mon = bpy.data.objects.new('hotel:monitor', None); link(mon); mon.location = R.P(-2.30, -0.10, 2.80); mon.rotation_euler = (0, 0, math.radians(200))
    def mb(name, a0, a1, b0, b1, c0, c1, mats, bev):
        o = box(f'hotel:{name}', a0, a1, b0, b1, c0, c1, mats, bevel=bev, seg=3); o.parent = mon; R.objs.append(o); return o
    mb('mon-foot', -0.0045, 0.0045, -0.0030, 0.0030, 0.0, 0.0006, [char], 0.0003)
    mb('mon-neck', -0.0008, 0.0008, 0.0002, 0.0012, 0.0, 0.0062, [char], 0.0003)
    mb('mon-screen', -0.0085, 0.0085, -0.0004, 0.0004, 0.0042, 0.0150, [char], 0.0004)
    mb('mon-glass', -0.0080, 0.0080, -0.00055, -0.0004, 0.0047, 0.0145, [plain('screen', '#1A2235', rough=0.15, spec=0.6)], 0.0)
    # 화분: 뒤 오른쪽 구석. 앞 오른쪽에 두면 잎이 그 뒤의 빛 판을 가려 다섯 자리 중 넷만 보였다.
    # 잎 방향을 180도 돌려 가장 많이 누운 잎이 뒷벽 대신 앞을 향하게 한다.
    px, py, aoff = P_('hPotX', 4.55), P_('hPotY', 2.2), P_('hLeafAz', 180.0)   # 오른쪽 벽이 생겨 1cm 안쪽으로
    pot = clay('pot', '#EFEBE3', sss=0.2)
    R.add(lathe('hotel:pot', [(0, 0), (0.0062, 0), (0.0080, 0.0150), (0.0072, 0.0150), (0.0070, 0.0138), (0, 0.0138)],
                [pot, clay('soil', '#5B4636', rough=0.9, sss=0.0)], loc=R.P(px, py, 0.0),
                face=lambda p: 1 if (p.normal.z > 0.9 and p.center.z > 0.013 and p.center.z < 0.0145) else 0))
    leaf = clay('leaf', '#5D8F4F', rough=0.55, sss=0.25, bump=0.0)
    for i, (az, tilt, ln) in enumerate([(10, 22, 3.4), (70, 30, 3.0), (130, 18, 3.6), (190, 34, 2.8), (250, 24, 3.3), (310, 30, 3.0), (40, 8, 3.8)]):
        R.add(leaf_obj(f'hotel:leaf{i}', R.P(px, py, 1.30), math.radians(az + aoff), math.radians(tilt), ln * 0.01, leaf))
    # 다섯 자리(하루 차례): 출근과 인계(뒤 왼쪽) → 아침 체크아웃 → 이른 체크인(데스크 앞) → 로비의 부탁과 전화(앞 오른쪽) → 교대 인계(데스크 오른쪽 끝)
    tiles(R, [(-5.20, 2.20), (-2.00, -3.30), (1.45, -3.30), (5.00, -3.55), (5.05, -0.80)])


def leaf_obj(name, p, az, tilt, ln, mat):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.5)
    for v in bm.verts:
        z = v.co.z + 0.5                         # 0..1 (아래에서 위로)
        wdt = math.sin(math.pi * min(1, z)) ** 0.8
        v.co = Vector((v.co.x * 0.0055 * (0.3 + wdt), v.co.y * 0.0009, z * ln))
        v.co.y += 0.0025 * (z ** 2)             # 끝으로 갈수록 살짝 휜다
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = mesh_obj(name, me, [mat], loc=p, smooth=True, sharp=0)
    o.rotation_euler = (tilt, 0, az)       # XYZ 차례: 잎 축으로 기울인 뒤 세계 z로 돌린다
    return o


def bottle(R, name, x, y, z, kind, mats):
    """진열장 병 하나(방 좌표 cm, z는 놓인 판 윗면). kind: 'sq' 네모 향수 · 'tall' 가는 원통 · 'flacon' 둥근 어깨 · 'jar' 낮은 단지
    · 'pump' 펌프 병 · 'lip' 립스틱. mats = (몸, 뚜껑)."""
    body, cap = mats; c = R.P(x, y, z); cm = 0.01
    if kind == 'sq':
        w_, d_, h_ = 0.62, 0.36, 0.82
        R.box(name, x - w_ / 2, x + w_ / 2, y - d_ / 2, y + d_ / 2, z, z + h_, [body], bevel=0.45)
        R.box(name + '-cap', x - 0.16, x + 0.16, y - 0.11, y + 0.11, z + h_, z + h_ + 0.30, [cap], bevel=0.25)
    elif kind == 'tall':
        R.add(lathe(f'duty:{name}', [(0, 0), (0.23 * cm, 0), (0.23 * cm, 0.95 * cm), (0.15 * cm, 1.03 * cm), (0, 1.03 * cm)], [body], loc=c))
        R.add(lathe(f'duty:{name}-cap', [(0, 1.02 * cm), (0.16 * cm, 1.02 * cm), (0.16 * cm, 1.32 * cm), (0, 1.33 * cm)], [cap], loc=c))
    elif kind == 'flacon':
        prof = [(0, 0), (0.30 * cm, 0)] + [(0.30 * cm + 0.08 * cm * math.sin(math.pi * t / 6), (0.05 + 0.55 * t / 6) * cm) for t in range(1, 6)] \
               + [(0.28 * cm, 0.66 * cm), (0.10 * cm, 0.74 * cm), (0, 0.74 * cm)]
        R.add(lathe(f'duty:{name}', prof, [body], loc=c))
        R.add(lathe(f'duty:{name}-cap', [(0, 0.73 * cm), (0.13 * cm, 0.73 * cm), (0.13 * cm, 0.98 * cm), (0, 0.99 * cm)], [cap], loc=c))
    elif kind == 'jar':
        R.add(lathe(f'duty:{name}', [(0, 0), (0.38 * cm, 0), (0.40 * cm, 0.36 * cm), (0, 0.36 * cm)], [body], loc=c))
        R.add(lathe(f'duty:{name}-lid', [(0, 0.35 * cm), (0.41 * cm, 0.35 * cm), (0.41 * cm, 0.52 * cm), (0, 0.53 * cm)], [cap], loc=c))
    elif kind == 'pump':
        R.add(lathe(f'duty:{name}', [(0, 0), (0.24 * cm, 0), (0.24 * cm, 0.80 * cm), (0.12 * cm, 0.88 * cm), (0, 0.88 * cm)], [body], loc=c))
        R.add(lathe(f'duty:{name}-cap', [(0, 0.87 * cm), (0.07 * cm, 0.87 * cm), (0.07 * cm, 1.08 * cm), (0, 1.08 * cm)], [cap], loc=c))
        R.box(name + '-spout', x - 0.05, x + 0.05, y - 0.30, y + 0.02, z + 1.02, z + 1.10, [cap], bevel=0.03, seg=2)
    elif kind == 'lip':
        R.add(lathe(f'duty:{name}', [(0, 0), (0.11 * cm, 0), (0.11 * cm, 0.40 * cm), (0, 0.40 * cm)], [cap], loc=c))
        R.add(lathe(f'duty:{name}-tip', [(0, 0.39 * cm), (0.085 * cm, 0.39 * cm), (0.085 * cm, 0.56 * cm), (0.03 * cm, 0.62 * cm), (0, 0.62 * cm)], [body], loc=c))


def furnish_duty(R):
    """면세점 판매: 뒷벽 진열장(또렷한 흰 선반 셋에 향수와 화장품 병 줄), 앞 왼쪽 유리 진열대, 카드 단말기가 놓인 계산대와 쇼핑백.
    (12-05 미학 맹검: 흐릿한 유리 선반 둘과 빨간 네모 토막뿐이라 싸 보였다. 선반은 유리 대신 흰 판에 샴페인빛 앞 테를 둘러 또렷하게 하고,
    병은 비치는 재질 대신 윤이 나는 불투명 재질로 색이 또렷하게 했다.)"""
    white = clay('fixture', '#F3F1EC', sss=0.18)
    oak = wood('oak_counter', '#D3AD82', '#DDB990', '#AE885F', axis='X', grain=0.0008, var=0.15)
    champ = plain('champagne', '#D9C49C', rough=0.3, metal=1.0)
    blush = clay('case_back', '#EBCFC6', sss=0.15, bump=0.0)
    glass = plain('glass', '#F4FAF7', rough=0.02, spec=0.5, trans=1.0, ior=1.45)
    gold = plain('gold', '#CFA960', rough=0.3, metal=1.0)
    blk = plain('cap_black', '#1d1d20', rough=0.25, spec=0.5)
    capw = clay('cap_white', '#F7F5F1', rough=0.35, sss=0.1, bump=0.0)
    def gloss(nm, hx): return plain(nm, hx, rough=0.16, spec=0.55, coat=0.5)
    pink, amber, frost, aqua = gloss('btl_pink', '#F0B3AA'), gloss('btl_amber', '#D4934A'), gloss('btl_frost', '#F3F0EA'), gloss('btl_aqua', '#9FD3CB')
    coral = clay('coral', '#F96859', rough=0.6, sss=0.1, bump=0.0); lilac = gloss('btl_lilac', '#C9B6E4')
    # 뒷벽 진열장: 흰 몸, 연분홍 뒤판, 흰 선반 둘(샴페인빛 앞 테)
    x0, x1, y0, y1 = -5.90, 0.90, 2.75, 4.15
    R.box('case-base', x0, x1, y0, y1, 0.0, 1.30, [white], bevel=0.5)
    R.box('case-back', x0 + 0.15, x1 - 0.15, y1 - 0.15, y1, 1.30, 5.40, [blush], bevel=0.2)
    R.box('case-sideL', x0, x0 + 0.20, y0, y1, 1.30, 5.40, [white], bevel=0.3)
    R.box('case-sideR', x1 - 0.20, x1, y0, y1, 1.30, 5.40, [white], bevel=0.3)
    R.box('case-top', x0, x1, y0, y1, 5.40, 5.62, [white], bevel=0.4)
    R.box('case-lip0', x0 + 0.20, x1 - 0.20, y0 - 0.04, y0 + 0.04, 1.22, 1.34, [champ], bevel=0.04, seg=2)
    for z in (2.70, 4.05):
        R.box(f'shelf{z}', x0 + 0.20, x1 - 0.20, y0 + 0.08, y1 - 0.15, z - 0.12, z, [white], bevel=0.2)
        R.box(f'shelf-lip{z}', x0 + 0.20, x1 - 0.20, y0 + 0.02, y0 + 0.10, z - 0.16, z + 0.04, [champ], bevel=0.04, seg=2)
    yb = 3.40
    rows = [(1.30, [('sq', pink, gold), ('tall', amber, capw), ('flacon', frost, gold), ('sq', aqua, blk), ('jar', coral, capw)]),
            (2.70, [('pump', frost, gold), ('tall', pink, gold), ('jar', capw, gold), ('flacon', lilac, gold), ('pump', aqua, capw)]),
            (4.05, [('lip', coral, gold), ('lip', pink, gold), ('lip', coral, blk), ('sq', amber, gold), ('flacon', pink, gold)])]
    for ri, (z, items) in enumerate(rows):
        xs = [-5.05, -3.90, -2.75, -1.60, -0.45] if ri < 2 else [-5.15, -4.75, -4.35, -2.75, -1.00]
        for ci, (kind, bmat, cmat) in enumerate(items):
            bottle(R, f'btl{ri}{ci}', xs[ci], yb, z, kind, (bmat, cmat))
    # 앞 왼쪽 유리 진열대: 흰 받침 위 맑은 유리 상자 안에 작은 병 셋. 모서리는 샴페인빛 기둥으로 또렷하게
    vx0, vx1, vy0, vy1, vz = -5.60, -3.05, -2.65, -1.15, 1.45
    R.box('vit-base', vx0, vx1, vy0, vy1, 0.0, vz, [white], bevel=0.5)
    R.box('vit-pad', vx0 + 0.20, vx1 - 0.20, vy0 + 0.20, vy1 - 0.20, vz, vz + 0.06, [blush], bevel=0.1)
    gt = 0.05; gz1 = vz + 1.35
    for nm, a0, a1, b0, b1 in (('F', vx0, vx1, vy0, vy0 + gt), ('B', vx0, vx1, vy1 - gt, vy1), ('L', vx0, vx0 + gt, vy0, vy1), ('R', vx1 - gt, vx1, vy0, vy1)):
        R.box(f'vit-glass{nm}', a0, a1, b0, b1, vz, gz1, [glass], bevel=0.0)
    R.box('vit-glassT', vx0, vx1, vy0, vy1, gz1, gz1 + gt, [glass], bevel=0.0)
    for nm, a, b_ in (('a', vx0, vy0), ('b', vx1, vy0), ('c', vx0, vy1), ('d', vx1, vy1)):
        R.box(f'vit-post{nm}', a - 0.06, a + 0.06, b_ - 0.06, b_ + 0.06, vz, gz1 + gt, [champ], bevel=0.03, seg=2)
    for ci, (kind, bmat, cmat, xx) in enumerate([('sq', lilac, gold, -4.95), ('flacon', pink, gold, -4.32), ('jar', aqua, capw, -3.70)]):
        bottle(R, f'vit{ci}', xx, (vy0 + vy1) / 2, vz + 0.06, kind, (bmat, cmat))
    # 계산대(흰 몸 + 나무 상판), 손님 쪽을 보는 카드 단말기, 산호색 종이 쇼핑백(손잡이 없이 위로 얇은 포장지가 나온다)
    R.box('counter', 1.55, 5.95, -1.00, 1.20, 0.0, 2.35, [white], bevel=0.6)
    R.box('counter-band', 1.50, 6.00, -1.06, -0.98, 1.85, 1.95, [champ], bevel=0.03, seg=2)
    R.box('counter-top', 1.45, 6.05, -1.10, 1.30, 2.35, 2.60, [oak], bevel=0.6)
    dark = plain('terminal', '#2E3036', rough=0.4, spec=0.4)
    screen = plain('term_screen', '#2B3A57', rough=0.12, spec=0.6)
    R.box('term-base', 2.20, 2.95, -0.05, 0.55, 2.60, 2.70, [dark], bevel=0.25)
    tp = bpy.data.objects.new('duty:term-pivot', None); link(tp); tp.location = R.P(2.575, 0.25, 2.70); tp.rotation_euler = (math.radians(-22), 0, 0)
    for nm, a0, a1, b0, b1, c0, c1, mt in (('term-body', -0.0034, 0.0034, -0.0009, 0.0009, 0.0, 0.0105, dark),
                                           ('term-screen', -0.0027, 0.0027, -0.00105, -0.0008, 0.0050, 0.0095, screen)):
        o = box(f'duty:{nm}', a0, a1, b0, b1, c0, c1, [mt], bevel=0.0004 if nm == 'term-body' else 0.0001, seg=3); o.parent = tp; R.objs.append(o)
    bag = clay('bag', '#F96859', rough=0.72, sss=0.08, bump=0.0); bagd = clay('bagshade', '#E35A4C', sss=0.0, bump=0.0)
    R.box('bag', 4.15, 5.55, -0.55, 0.25, 2.60, 4.15, [bag], bevel=0.25, seg=2)
    R.box('bag-cuff', 4.14, 5.56, -0.56, 0.26, 3.88, 4.16, [bagd], bevel=0.15, seg=2)
    R.box('bag-crease', 4.13, 4.16, -0.40, 0.10, 2.70, 3.85, [bagd], bevel=0.0)
    tissue = clay('tissue', '#FCE9E6', rough=0.85, sss=0.3, bump=0.0)
    for i, (dx, ang, hh) in enumerate([(-0.25, 20.0, 0.62), (0.22, -16.0, 0.72), (0.02, 4.0, 0.50)]):
        tq = bpy.data.objects.new(f'duty:tissue-p{i}', None); link(tq); tq.location = R.P(4.85 + dx, -0.15 + 0.12 * i, 3.85)
        tq.rotation_euler = (math.radians(6.0 * (i - 1)), math.radians(ang), 0)
        o = box(f'duty:tissue{i}', -0.0030, 0.0030, -0.00012, 0.00012, 0.0, hh * 0.01 + 0.003, [tissue], bevel=0.0004, seg=2)
        o.parent = tq; R.objs.append(o)
    tiles(R, [(P_('dT0x', -1.45), 1.70), (-4.35, -3.85), (-1.00, -1.90), (3.40, -2.55), (0.55, 1.95)])


def furnish_coming(R):
    """곧 열릴 방: 칠하기 전 흰 점토 모형처럼 가구 두세 개를 모두 같은 흰색으로 둔다(사람 없음).
    의료 코디네이터는 접수대와 기다리는 의자 둘, 고객상담은 헤드셋이 놓인 책상과 의자, 해외영업과 무역은 책상과 수출 상자 더미."""
    wh = clay('block_white', '#EFEDE8', sss=0.2)
    if R.job == 'medical-coordinator':
        R.box('counter', -5.0, 1.6, 1.10, 3.00, 0.0, 2.30, [wh], bevel=0.8)
        R.box('counter-ledge', -5.0, 1.6, 0.80, 1.40, 0.0, 2.95, [wh], bevel=0.6)
        R.box('counter-screen', -3.6, -1.6, 2.20, 2.45, 2.30, 3.55, [wh], bevel=0.4)
        for i, y in enumerate((-1.75, 0.15)):
            R.box(f'chair{i}-seat', 3.30, 5.10, y, y + 1.55, 0.0, 1.10, [wh], bevel=0.8)
            R.box(f'chair{i}-back', 4.55, 5.10, y, y + 1.55, 1.10, 2.55, [wh], bevel=0.6)
    elif R.job == 'customer-care':
        R.box('desk-top', -3.8, 3.8, 1.30, 3.70, 2.20, 2.45, [wh], bevel=0.6)
        R.box('desk-legL', -3.7, -3.35, 1.40, 3.60, 0.0, 2.20, [wh], bevel=0.4)
        R.box('desk-legR', 3.35, 3.7, 1.40, 3.60, 0.0, 2.20, [wh], bevel=0.4)
        R.box('monitor', -2.9, -0.3, 3.00, 3.25, 2.95, 4.45, [wh], bevel=0.4)
        R.box('monitor-neck', -1.75, -1.45, 3.20, 3.40, 2.45, 3.00, [wh], bevel=0.2)
        R.box('monitor-foot', -2.2, -1.0, 2.90, 3.60, 2.45, 2.55, [wh], bevel=0.2)
        # 헤드셋: 귀 덮개 둘을 책상에 세우고 머리띠가 그 위로 반원을 그린다(닫힌 고리가 아니다)
        hx_, hy_, hz_ = 1.55, 2.30, 2.45
        for s_ in (-1, 1):
            R.box(f'ear{s_}', hx_ + s_ * 0.72 - 0.17, hx_ + s_ * 0.72 + 0.17, hy_ - 0.32, hy_ + 0.32, hz_, hz_ + 0.62, [wh], bevel=1.2, seg=4)
        R.add(arch('customer-care:band', 0.0072, 0.0012, 0.0032, [wh], R.P(hx_, hy_, 2.45 + 0.55)))
        R.box('chair-back', -0.85, 0.85, -0.55, -0.25, 1.15, 2.05, [wh], bevel=0.5)
        R.box('chair-seat', -0.90, 0.90, -0.55, 1.05, 0.80, 1.15, [wh], bevel=0.6)
        R.box('chair-post', -0.14, 0.14, 0.11, 0.39, 0.15, 0.80, [wh], bevel=0.1)
        R.box('chair-foot', -0.70, 0.70, -0.45, 0.95, 0.0, 0.15, [wh], bevel=0.3)
    else:
        R.box('desk-top', 0.3, 5.7, 1.30, 3.70, 2.20, 2.45, [wh], bevel=0.6)
        R.box('desk-legL', 0.4, 0.75, 1.40, 3.60, 0.0, 2.20, [wh], bevel=0.4)
        R.box('desk-legR', 5.25, 5.6, 1.40, 3.60, 0.0, 2.20, [wh], bevel=0.4)
        R.box('monitor', 1.7, 4.3, 3.00, 3.25, 2.95, 4.45, [wh], bevel=0.4)
        R.box('monitor-neck', 2.85, 3.15, 3.20, 3.40, 2.45, 3.00, [wh], bevel=0.2)
        R.box('monitor-foot', 2.4, 3.6, 2.90, 3.60, 2.45, 2.55, [wh], bevel=0.2)
        R.box('box1', -5.8, -3.0, 1.30, 3.90, 0.0, 2.10, [wh], bevel=0.5)
        R.box('box2', -5.4, -3.4, 1.70, 3.50, 2.10, 3.50, [wh], bevel=0.5)
        R.box('box3', -2.7, -1.1, 2.10, 3.70, 0.0, 1.40, [wh], bevel=0.5)
        R.box('box4', -5.5, -3.9, -0.45, 0.95, 0.0, 1.05, [wh], bevel=0.4)


# ───────────────────────── 기록 종이 ─────────────────────────
def make_record(key, name):
    """기록 종이 한 장. root(빈 물체)의 원점은 종이 아래 가장자리 가운데, 종이는 xz 평면에 서서 -y를 본다."""
    pm, im, gm = paper_mats(key)
    root = bpy.data.objects.new(name, None); link(root)
    paper = box(f'{name}:paper', -PW / 2, PW / 2, -PT / 2, PT / 2, 0.0, PL, [pm], bevel=0.0, origin=(0, 0, 0))
    paper.parent = root
    # 종이에는 손글씨 셋(제목, 이름, 날짜)만 짙은 잉크로 쓴다(종이 재질에 섞는다). 머리글, 장면 수와 걸린 시간, 기록 번호는 뺐다.
    # 그림 높이(mm): 제목 3.6, 이름 4.2, 날짜 3.2. 제목 그림은 가로가 길어(843~907px) 폭 17mm 안에 드는지 보고 넘치면 줄인다.
    t_k, d_k = REC_HW[key]
    mg = P_('recMargin', 0.0015); x0 = -PW / 2 + mg; wmax = PW - 2 * mg
    z = PL - P_('recTop', 0.0020); layers = []
    # 세 줄은 그림 왼쪽이 아니라 잉크 첫머리를 x0에 맞춘다(그림마다 왼쪽 여백이 폭의 3.5% 남짓이라 짧은 날짜 줄만 0.3mm 왼쪽으로 나왔다).
    for k_, ih in ((t_k, P_('recTitleH', 0.0036)), ('learner-name', P_('recNameH', 0.0042)), (d_k, P_('recDateH', 0.0032))):
        asp = hw_aspect(k_); ih = min(ih, wmax / asp); w_ = ih * asp
        z -= ih; layers.append((k_, x0 - hw_ink_left(k_) * w_, z, w_, ih)); z -= P_('recGap', 0.0009)
    add_ink(pm, layers)
    paper['ink'] = json.dumps(layers)
    return root, paper, (pm, im, gm)


def set_cut(mats, pts):
    for m in mats:
        key_node(m.node_tree.nodes['cut'].outputs[0], pts)


# ───────────────────────── 빛과 세계 ─────────────────────────
def lights(cen=None):
    def area(name, loc, target, sx, sy, energy, hexc, glossy=True):
        L = bpy.data.lights.new(name, 'AREA'); L.shape = 'RECTANGLE'; L.size = sx; L.size_y = sy
        L.energy = energy; L.color = lin(hexc)
        o = bpy.data.objects.new(name, L); link(o); o.location = loc
        o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        o.visible_camera = False; o.visible_glossy = glossy
        return o
    if cen is None:
        # (s2~s4, 둘째 판) 키 빛은 높고 멀리: 탁자 앞쪽이 타고 먼 쪽이 어두워지는 차를 줄인다
        OBJ['key'] = area('key', (-0.70, -0.35, 1.70), (0.0, 0.12, 0.0), 1.4, 1.2, P_('key', 40.0), '#FFF1E0')
        OBJ['fill'] = area('fill', (0.95, -0.55, 0.45), (0.05, 0.10, 0.04), 1.2, 0.8, P_('fill', 5.5), '#C6DBF7')
        OBJ['rim'] = area('rim', (0.25, 1.35, 0.85), (0.0, 0.12, 0.05), 1.4, 0.6, P_('rim', 8.0), '#FFF3E4', glossy=False)
    else:
        # (s1 셋째 판) 키 빛도 앞 위쪽(높이 70도, 조금 왼쪽)에서 와서 방 안 그림자가 짧다. 세기 30은 흰 판과 흰 점토 바닥이
        # 255에 닿지 않는 값이다(46에서는 그림의 10~12%가 한 채널 254 이상이었고, 30에서 0.05%). 채움 · 테두리 빛은 둘째 판과 같은
        # 자리를 묶음 가운데(cen) 기준으로 옮긴다(묶음이 커져 둘째 판 자리 그대로면 먼 줄과 가까운 줄의 빛이 달라진다).
        c = Vector(cen)
        OBJ['key'] = area('key', c + S1_SUN * P_('keyDist', 2.05), c, 1.4, 1.2, P_('key3', 30.0), '#FFF1E0')
        OBJ['fill'] = area('fill', c + Vector((0.90, -0.65, 0.41)), c + Vector((0.0, 0.0, 0.04)), 1.2, 0.8, P_('fill', 5.5), '#C6DBF7')
        OBJ['rim'] = area('rim', c + Vector((0.25, 1.23, 0.80)), c + Vector((0.0, 0.0, 0.05)), 1.4, 0.6, P_('rim', 8.0), '#FFF3E4', glossy=False)
    # 탁자만 비추는 해 둘(빛 연결): 키 빛 쪽에서 오는 부드러운 해(그림자의 방향)와 바로 위에서 넓게 퍼지는 해(하늘처럼 고른 빛).
    # 키 · 채움 · 테두리 빛은 탁자를 비추지 않는다. 그래서 탁자 밝기가 어디서나 같고 그림자만 진다(table_albedo).
    s1 = bpy.data.lights.new('sun_table', 'SUN'); s1.energy = t_sun(); s1.angle = math.radians(P_('tSunAngle', 28.0))
    o1 = bpy.data.objects.new('sun_table', s1); link(o1); o1.rotation_euler = sun_dir().to_track_quat('Z', 'Y').to_euler()
    s2 = bpy.data.lights.new('sky_table', 'SUN'); s2.energy = t_sky(); s2.angle = math.radians(P_('tSkyAngle', 150.0))
    o2 = bpy.data.objects.new('sky_table', s2); link(o2)
    tb = bpy.data.objects['table']
    only = bpy.data.collections.new('ll-table-only'); only.objects.link(tb); only.collection_objects[0].light_linking.link_state = 'INCLUDE'
    skip = bpy.data.collections.new('ll-no-table'); skip.objects.link(tb); skip.collection_objects[0].light_linking.link_state = 'EXCLUDE'
    for o in (OBJ['key'], OBJ['fill'], OBJ['rim']): o.light_linking.receiver_collection = skip
    for o in (o1, o2): o.light_linking.receiver_collection = only
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True
    nt = w.node_tree; N = nt.nodes; L = nt.links
    bg = N['Background']; bg.inputs['Color'].default_value = (*lin('#D9E6F5'), 1); bg.inputs['Strength'].default_value = P_('world', 0.30)
    cam_bg = N.new('ShaderNodeBackground'); cam_bg.name = 'camcream'; cam_bg.inputs['Color'].default_value = (*lin(CREAM), 1)
    lp = N.new('ShaderNodeLightPath'); mix = N.new('ShaderNodeMixShader')
    L.new(lp.outputs['Is Camera Ray'], mix.inputs['Fac']); L.new(bg.outputs[0], mix.inputs[1]); L.new(cam_bg.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], N['World Output'].inputs['Surface'])


def set_exposure(ev):
    S.view_settings.exposure = ev
    k = 2 ** (-ev)
    MATS['table'].node_tree.nodes['cream'].inputs['Strength'].default_value = k
    S.world.node_tree.nodes['camcream'].inputs['Strength'].default_value = k


# ───────────────────────── 장면 짓기 ─────────────────────────
def build_scene(kind='pc'):
    reset()
    tb = box('table', -1.6, 1.6, -1.4, 1.8, -0.03, 0.0, [table_mat()], bevel=0.0)
    front, back = layout(kind)
    v3 = s1v3()
    ps = list(front.values()) + list(back.values())
    lights(Vector((sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps), 0.0)) if v3 else None)
    if v3:
        # (s1 셋째 판) 여섯 이름의 음절 높이를 모두 G로(hw_metrics), 판은 여섯이 같은 높이에 너비만 글에 맞춘다.
        # 직교 카메라라 PC와 휴대폰 모두 이름판 여섯과 입간판 셋이 화면에서 같은 크기다. 판은 25도 기울여 비스듬히 위를 본다
        # (높이각 40도 카메라와 15도 차이라 세로가 cos 15도 = 0.97로 거의 줄지 않는다).
        # 글자 높이 하한: PC 1600 그림 18화소, 휴대폰 1290 그림 30화소. G 14mm면 PC 27화소, 휴대폰 36화소 남짓이다.
        # 곧 열려요는 이름보다 조금 작게(soonG = 0.92) 두어 이름이 먼저 읽힌다.
        G = P_('nameG', 0.014); tilt = P_('plTilt', 25.0); hg = name_plate_hg(); sG = P_('soonG', 0.92) * G
        ih = sih = None
    else:
        # (s2~s4, 둘째 판) 이름판 손글씨 그림 높이 21mm, 12도 기울기, 입간판 그림 높이 16mm
        G = hg = sG = None
        ih, tilt, sih = P_('signIhPc', 0.0210), P_('signTiltPc', 12.0), P_('soonIhPc', 0.0160)
    for job, (cx, cy, side) in front.items():
        R = Room(job, cx, cy, side, 'open'); ROOMS[job] = R
        paint = {'care-home': '#E6ECDD', 'hotel-front': '#F1ECE3', 'duty-free': '#F6EEEA'}[job]
        build_shell(R, paint, '#E3D8C7', '#E8DFD1')
        build_sign(R, ih, tilt, G, hg)
        ceiling_light(R)
        {'care-home': furnish_care, 'hotel-front': furnish_hotel, 'duty-free': furnish_duty}[job](R)
    for job, (cx, cy, side) in back.items():
        R = Room(job, cx, cy, side, 'coming'); ROOMS[job] = R
        build_shell(R, '#F2F0EB', '#E7E4DE', '#ECE9E3', white=True)
        # 곧 열릴 방도 이름판은 열린 방과 같은 흰 판, 같은 짙은 잉크, 같은 글자 높이다. 「곧 열려요」는 방 바닥 앞쪽 입간판에.
        build_sign(R, ih, tilt, G, hg)
        furnish_coming(R)
        build_soon(R, sih, G=sG)
    # 렌더 설정
    r = S.render; r.engine = 'CYCLES'
    cy = S.cycles; cy.samples = A['spp']; cy.use_adaptive_sampling = True; cy.adaptive_threshold = 0.01
    cy.use_denoising = True; cy.denoiser = 'OPENIMAGEDENOISE'
    # 노이즈 제거는 색에 albedo와 normal 패스를 함께 넣고 정밀 앞거름 · 높은 품질로(블렌더 5.2 기본값과 같지만 적어 둔다).
    # (12-05 둘째 판 맹검: 휴대폰 그림이 화면 글보다 뿌옇다. 결이 뭉개지지 않게 휴대폰은 spp도 늘려 굽는다.)
    cy.denoising_input_passes = 'RGB_ALBEDO_NORMAL'; cy.denoising_prefilter = 'ACCURATE'
    try: cy.denoising_quality = 'HIGH'
    except Exception: pass
    try: cy.denoising_use_gpu = True
    except Exception: pass
    cy.max_bounces = 12; cy.diffuse_bounces = 4; cy.glossy_bounces = 4; cy.transmission_bounces = 8; cy.transparent_max_bounces = 8
    cy.volume_bounces = 0; cy.sample_clamp_indirect = 8.0; cy.blur_glossy = 1.0; cy.seed = 7; cy.use_animated_seed = False
    r.image_settings.file_format = 'PNG'; r.image_settings.color_mode = 'RGB'; r.image_settings.color_depth = '8'
    r.use_persistent_data = True; r.film_transparent = False
    S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'
    S.render.fps = 30
    set_exposure(P_('exposure', 0.0))


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    S.cycles.device = 'GPU'


# ───────────────────────── 카메라 ─────────────────────────
def camera(target, elev, azim, dist, lens, shift=(0.0, 0.0), fit='HORIZONTAL', fstop=4.0, focus=None, res=(1600, 900)):
    cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); link(co); S.camera = co
    cam.lens = lens; cam.sensor_fit = fit; cam.sensor_width = 36.0; cam.sensor_height = 36.0
    cam.shift_x, cam.shift_y = shift
    t = Vector(target); e = math.radians(elev); a = math.radians(azim)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    co.location = t + d * dist
    co.rotation_euler = (t - co.location).to_track_quat('-Z', 'Y').to_euler()
    cam.clip_start = 0.005; cam.clip_end = 20
    cam.dof.use_dof = fstop > 0; cam.dof.aperture_fstop = max(fstop, 0.5)
    cam.dof.focus_distance = depth_of(co, Vector(focus if focus else target))
    S.render.resolution_x, S.render.resolution_y = res; S.render.resolution_percentage = A['scale']
    OBJ['cam'] = co
    return co


def depth_of(co, p):
    fwd = co.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
    return max(0.01, (Vector(p) - co.location).dot(fwd))


SHOTS = {}


def s1_axes():
    """s1 카메라의 오른쪽 · 위 · 뒤(물체에서 카메라 쪽) 단위 벡터와 회전."""
    e = math.radians(P_('s1Elev', 40.0)); az = math.radians(P_('s1Azim', 0.0))
    d = Vector((math.sin(az) * math.cos(e), -math.cos(az) * math.cos(e), math.sin(e)))
    rot = (-d).to_track_quat('-Z', 'Y')
    return rot @ Vector((1, 0, 0)), rot @ Vector((0, 1, 0)), d, rot


def shot_s1(kind):
    """kind = 'pc' | 'phone'. 쉬는 모습의 카메라(셋째 판: 직교 카메라, 높이각 40도, 정면).
    직교 카메라라 여섯 방이 같은 각도와 같은 크기로 보인다(12-05 둘째 판 맹검: 가까운 시점에서 면세점 판매와 의료 코디네이터의
    투시가 서로 반대로 벌어지고, 앞줄이 뒷줄보다 PC에서 1.2배, 휴대폰에서 1.1배 컸다). 심도 흐림이 없어 이름판이 모두 또렷하다.
    묶음(방 여섯 물체의 경계 상자)의 화면 자리:
      PC 1600×900   가로 pcLeft~1-pcRight(왼쪽은 머리글 자리 manifest quiet), 세로 가운데가 화면 높이 가운데
      휴대폰 1290×1720  가로 가운데, 세로 phH만큼 차지하고 가운데가 phCy(쪽이 아래 9%를 바탕색으로 덮으니 조금 위로)"""
    r_, u_, d, rot = s1_axes()
    if kind == 'pc': W, H, fit = 1600, 900, 'HORIZONTAL'
    else: W, H, fit = 1290, 1720, 'VERTICAL'
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for R in ROOMS.values() for o in R.objs if o.type == 'MESH' for c in o.bound_box]
    xs = [p.dot(r_) for p in pts]; ys = [p.dot(u_) for p in pts]
    bw, bh = max(xs) - min(xs), max(ys) - min(ys)
    if kind == 'pc':
        # 고름 끝에서 바깥 방 쪽 묶음이 3.4% 남짓 넓어진다(왼쪽 끝 방을 고르면 오른쪽 끝이, 오른쪽 끝 방을 고르면 왼쪽 끝이).
        # 그만큼 양옆을 비워 끝 모습에서도 머리글 자리와 화면 가장자리에 닿지 않게 한다.
        x0n, x1n = P_('pcLeft', 0.337), 1.0 - P_('pcRight', 0.055)
        pxm = (x1n - x0n) * W / bw; Xc, Yc = (x0n + x1n) / 2, P_('pcCy', 0.50)
    else:
        pxm = P_('phH', 0.79) * H / bh; Xc, Yc = 0.5, P_('phCy', 0.45)
    Wm, Hm = W / pxm, H / pxm
    ax = (min(xs) + max(xs)) / 2 - (Xc - 0.5) * Wm
    ay = (min(ys) + max(ys)) / 2 + (Yc - 0.5) * Hm
    cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); link(co); S.camera = co
    cam.type = 'ORTHO'; cam.sensor_fit = fit; cam.ortho_scale = Wm if fit == 'HORIZONTAL' else Hm
    cam.clip_start = 0.01; cam.clip_end = 20.0; cam.dof.use_dof = False
    co.rotation_euler = rot.to_euler(); co.location = r_ * ax + u_ * ay + d * P_('s1CamDist', 3.0)
    S.render.resolution_x, S.render.resolution_y = W, H; S.render.resolution_percentage = A['scale']
    OBJ['cam'] = co; OBJ['pxm'] = pxm
    # 탁자는 페이지 바탕색과 같아(table_albedo) 둘레 타원은 끄고, 화면 가장자리 띠만 바탕색으로 바꾼다(후광 없음)
    set_vignette(0.5, 0.5, 1.0, 1.0, 50.0, 60.0, P_('pcVe', 0.03) if kind == 'pc' else P_('phVe', 0.03))
    return co


def anim_select(job, co, n=CLIP_N['select']):
    R = ROOMS[job]
    on = P_('roomLight', 0.06)
    key(R.light.data, 'energy', [(3, 0.0), (20, on)])
    key(R.strip, '["glow"]', [(3, 0.0), (20, 1.0)])
    for i, t in enumerate(R.tiles):
        s = 18 + 8 * i
        key(t, '["glow"]', [(s, 0.0), (s + 10, 1.0)])
    # 다가가기(직교 카메라): 고른 방 바닥 가운데(바닥 위 2cm)를 화면의 제자리에 둔 채 보는 폭을 dolly(6%)만큼 줄인다.
    # 보는 폭과 함께 카메라를 화면 면 안에서 그 점 쪽으로 같은 비율만큼 옮기면, 두 값이 같은 곡선으로 움직여 그 점이 화면에서 멈춰 있다
    # (둘째 판의 원근 카메라가 그 점 쪽으로 6% 다가가던 것과 같은 크기 변화다. 시점 이동 8% 안).
    k = 1.0 - P_('dolly', 0.06); cam = co.data
    q = co.rotation_euler.to_quaternion(); r_, u_ = q @ Vector((1, 0, 0)), q @ Vector((0, 1, 0))
    rest = co.location.copy(); dv = R.P(0.0, 0.0, 2.0) - rest
    end = rest + (r_ * dv.dot(r_) + u_ * dv.dot(u_)) * (1.0 - k)
    key(co, 'location', [(4, rest), (46, end)])
    key(cam, 'ortho_scale', [(4, cam.ortho_scale), (46, cam.ortho_scale * k)])
    return n


def light_on(job, tiles_on=True, energy=None):
    R = ROOMS[job]; R.light.data.energy = P_('roomLight', 0.06) if energy is None else energy; R.strip['glow'] = 1.0
    if tiles_on:
        for t in R.tiles: t['glow'] = 1.0


def drawer_open(dist):
    OBJ['drawer'].location = OBJ['drawer_closed'] + Vector((0, -dist, 0))


def place_old_records(n_old, gap=None):
    """서랍 안 뒤쪽에 이미 남긴 기록(호텔 프런트 · 면세점 판매)을 세워 둔다(서랍에 매단다)."""
    out = []
    dr = OBJ['drawer']
    for j, k in enumerate(['hotel-front', 'duty-free'][:n_old]):
        root, paper, mats = make_record(k, f'rec-{k}')
        root.parent = dr
        root.location = (0.0, 0.0020 + FRONT_SLOT_Y + (P_('recGap', 0.006) if gap is None else gap) * (j + 1), 0.0016)
        root.rotation_euler = (math.radians(-P_('drawerLean', 26.0)), 0, 0)
        out.append(root)
    return out


FRONT_SLOT_Y = 0.0040   # 서랍 앞판 뒷면에서 앞 종이 아래 가장자리까지(m)


def lean_axis(lean_deg):
    """뒤로 lean_deg 기운 종이의 위쪽 방향(세계)."""
    a = math.radians(lean_deg); return Vector((0.0, math.sin(a), math.cos(a)))


def shot_s2(clip):
    """맺음: 기록이 인쇄기에서 나오고(record), 열린 「내 계정」 서랍으로 들어가 서랍이 닫힌다(keep).
    record 끝 = keep 처음: 서랍은 닫혀 있고 종이는 인쇄기 위로 emerge만큼 나와 있다."""
    Rm = ROOMS['care-home']
    light_on('care-home', tiles_on=False, energy=P_('roomLightClose', 0.035))
    OBJ['led']['glow'] = 1.0 if clip == 'keep' else 0.0
    drawer_open(0.0)
    place_old_records(2)
    root, paper, mats = make_record('care-home', 'rec-care-home')
    l0, l1 = P_('printLean', 15.0), P_('drawerLean', 26.0)
    root.location = OBJ['slot']; root.rotation_euler = (math.radians(-l0), 0, 0)
    cutz = OBJ['slot'].z - 0.0003
    emerge = P_('emerge', 0.0175); out_end = -(PL - emerge)
    focus_paper = OBJ['slot'] + lean_axis(l0) * (emerge * 0.55)
    if clip == 'record':
        set_cut(mats, [(0, cutz)])
        key(paper, 'location', [(6, Vector((0, 0, -PL - 0.0004))), (74, Vector((0, 0, out_end)))])
        key(OBJ['led'], '["glow"]', [(4, 0.0), (10, 1.0)])
        n = CLIP_N['record']
    else:
        paper.location = (0, 0, out_end)
        set_cut(mats, [(0, cutz), (11, cutz), (12, -1.0)])
        S.render.use_motion_blur = True; S.render.motion_blur_shutter = 0.5
        dr = OBJ['drawer']; d0 = OBJ['drawer_closed'].copy(); pull = P_('pull2', 0.019)
        d1 = d0 + Vector((0, -pull, 0))
        # 종이 아래 가장자리(가운데)가 지날 자리. root = 아래 가장자리 - (기운 축 × out_end)
        def root_at(bottom, lean):
            return bottom - lean_axis(lean) * out_end
        slot = OBJ['slot']
        B0 = slot + lean_axis(l0) * out_end                                  # 인쇄기에 물린 채(record 끝)
        B1 = slot + lean_axis(l0) * 0.0022                                   # 다 빠져나와 틈 위 2 mm
        land = d1 + Vector((0, 0.0020 + FRONT_SLOT_Y, 0.0016))                # 열린 서랍 바닥, 앞판 뒤
        B3 = Vector((land.x, land.y, Rm.P(0, 0, 3.05).z))                    # 서랍장 윗면(2.85) 위에서 서랍 앞 하늘로
        B2 = Vector((Rm.P(-3.30, 0, 0).x, Rm.P(0, 1.75, 0).y, Rm.P(0, 0, 3.98).z))   # 인쇄기와 서랍장 위를 지나는 길
        lean_mid = l0 + (l1 - l0) * 0.4
        pts = [(2, root_at(B0, l0)), (10, root_at(B1, l0)), (17, root_at(B2, lean_mid)),
               (24, root_at(B3, l1 - 2.0)), (33, root_at(land, l1)), (36, root_at(land, l1)),
               (49, root_at(land + (d0 - d1), l1))]
        for f, p in pts:
            root.location = p; root.keyframe_insert('location', frame=f)
        root.rotation_euler = (math.radians(-l0), 0, 0); root.keyframe_insert('rotation_euler', frame=10)
        root.rotation_euler = (math.radians(-l1), 0, 0); root.keyframe_insert('rotation_euler', frame=30)
        dr.location = d0; dr.keyframe_insert('location', frame=2)
        dr.location = d1; dr.keyframe_insert('location', frame=15)
        dr.keyframe_insert('location', frame=36)
        dr.location = d0; dr.keyframe_insert('location', frame=49)
        n = CLIP_N['keep']
    tgt = Rm.P(P_('s2Tx', -2.95), P_('s2Ty', 1.60), P_('s2Tz', 2.95))
    co = camera(tgt, P_('s2Elev', 16.0), P_('s2Azim', 6.0), P_('s2Dist', 0.205), P_('s2Lens', 100.0), fit='HORIZONTAL',
                fstop=P_('s2Fstop', 16.0), focus=focus_paper, res=(1080, 1080))
    if clip == 'keep':
        # 초점이 종이를 따라 열린 서랍으로, 서랍이 닫히면 앞판으로 옮겨 간다(끝 모습은 「내 계정」이 또렷하다)
        fd0 = co.data.dof.focus_distance
        fd1 = depth_of(co, land + lean_axis(l1) * 0.012)
        fd2 = depth_of(co, d0 + Vector((0, 0, MINE_Z)))
        key(co.data.dof, 'focus_distance', [(12, fd0), (31, fd1), (36, fd1), (49, fd2)])
    set_vignette(0.5, 0.5, 1.0, 1.0, 50.0, 60.0, 0.0)
    return n


def shot_s3():
    light_on('care-home', tiles_on=False, energy=P_('roomLightClose', 0.035))
    OBJ['led']['glow'] = 1.0
    drawer_open(P_('pull3', 0.025))
    place_old_records(2, gap=P_('recGap3', 0.0055))   # 셋의 제목이 다 보이게 조금 촘촘히
    root, paper, mats = make_record('care-home', 'rec-care-home')
    root.parent = OBJ['drawer']; root.location = (0.0, 0.0020 + FRONT_SLOT_Y, 0.0016)
    root.rotation_euler = (math.radians(-P_('drawerLean', 26.0)), 0, 0)
    dr = OBJ['drawer'].location
    tgt = Vector((dr.x, dr.y + 0.011, dr.z + 0.012)) + Vector((P_('s3Tx', 0.0), P_('s3Ty', 0.0), P_('s3Tz', 0.0)))
    camera(tgt, P_('s3Elev', 62.0), P_('s3Azim', 12.0), P_('s3Dist', 0.135), P_('s3Lens', 100.0), fit='HORIZONTAL',
           fstop=P_('s3Fstop', 16.0), focus=tgt + Vector((0, -0.002, 0.004)), res=(1080, 1080))
    set_vignette(0.5, 0.5, 1.0, 1.0, 50.0, 60.0, 0.0)
    return 1


def smooth(N, L, v, a, b, c, d):
    """SMOOTHSTEP 범위 바꾸기: v가 a→b로 갈 때 c→d, 밖은 끝값으로 잡는다."""
    n = N.new('ShaderNodeMapRange'); n.interpolation_type = 'SMOOTHSTEP'; n.clamp = True
    L.new(v, n.inputs['Value'])
    n.inputs['From Min'].default_value = a; n.inputs['From Max'].default_value = b
    n.inputs['To Min'].default_value = c; n.inputs['To Max'].default_value = d
    return n.outputs['Result']


def ring(mth, sm, sweep, ang, w):
    """한 바퀴 도는 빛의 머리와 꼬리. ang은 꼭대기에서 0이고 시계 방향으로 1까지 가서 꼭대기에서 0으로 돌아온다.
    그 이음매에서 밝기가 끊기지 않게, 머리는 이음매 양쪽 그림(±1)을 함께 더하고 꼭대기 앞뒤에서만 켜지고 꺼지며,
    꼬리는 시작점에서 부드럽게 켜지고 한 바퀴를 마치면 이음매 양쪽이 같은 값으로 닫힌다."""
    dl = mth('SUBTRACT', sweep, ang)
    def G(x): return mth('EXPONENT', mth('MULTIPLY', mth('POWER', mth('DIVIDE', x, w), 2.0), -1.0))
    heads = mth('ADD', mth('ADD', G(dl), G(mth('ADD', dl, 1.0))), G(mth('SUBTRACT', dl, 1.0)))
    gate = mth('MULTIPLY', sm(sweep, -0.08, 0.0, 0.0, 1.0), sm(sweep, 1.0, 1.08, 1.0, 0.0))
    head = mth('MULTIPLY', heads, gate)
    trail = mth('MULTIPLY', sm(dl, 0.0, 0.12, 0.0, 1.0), mth('MAXIMUM', sm(ang, 0.0, 0.10, 0.0, 1.0), sm(sweep, 1.0, 1.12, 0.0, 1.0)))
    return head, trail


def sweep_paper(mats, paper):
    """확인: 종이 둘레를 맑은 빛이 한 번 돌고, 은은한 테두리 빛으로 남는다. sweep(머리 위치 0→1) · resid(남는 빛)."""
    pm = mats[0]; nt = pm.node_tree; N = nt.nodes; L = nt.links
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs[0])
    def mth(op, a, bb=None):
        n = N.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: L.new(v, n.inputs[k_])
        return n.outputs[0]
    x = sp.outputs['X']; zc = mth('SUBTRACT', sp.outputs['Z'], PL / 2)
    dx = mth('SUBTRACT', PW / 2, mth('ABSOLUTE', x)); dz = mth('SUBTRACT', PL / 2, mth('ABSOLUTE', zc))
    d = mth('MAXIMUM', mth('MINIMUM', dx, dz), 0.0)
    rim = mth('EXPONENT', mth('MULTIPLY', d, -1.0 / 0.00055))
    ang = mth('FRACT', mth('ADD', mth('DIVIDE', mth('ARCTAN2', x, zc), 2 * math.pi), 1.0))
    sw = N.new('ShaderNodeValue'); sw.name = 'sweep'; sw.outputs[0].default_value = -0.2
    rs = N.new('ShaderNodeValue'); rs.name = 'resid'; rs.outputs[0].default_value = 0.0
    head, trail = ring(mth, lambda v, a, b, c, d_: smooth(N, L, v, a, b, c, d_), sw.outputs[0], ang, 0.045)
    glow = mth('MULTIPLY', rim, mth('ADD', mth('MULTIPLY', head, P_('headGain', 7.0)), mth('MULTIPLY', trail, rs.outputs[0])))
    em = N.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (*lin('#E4EEFF'), 1); L.new(glow, em.inputs['Strength'])
    mix = N['cutmix']; ad = N.new('ShaderNodeAddShader')
    src = mix.outputs[0]; outn = N['Material Output']
    L.new(src, ad.inputs[0]); L.new(em.outputs[0], ad.inputs[1]); L.new(ad.outputs[0], outn.inputs['Surface'])
    # 종이 뒤 둘레 빛(바깥으로 부드럽게 번지는 막)
    hm, hnt, hb, hout = new_mat('halo'); HN = hnt.nodes; HL = hnt.links
    htc = HN.new('ShaderNodeTexCoord'); hsp = HN.new('ShaderNodeSeparateXYZ'); HL.new(htc.outputs['Object'], hsp.inputs[0])
    def hm_(op, a, bb=None):
        n = HN.new('ShaderNodeMath'); n.operation = op
        for k_, v in enumerate((a, bb)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[k_].default_value = v
            else: HL.new(v, n.inputs[k_])
        return n.outputs[0]
    hx = hsp.outputs['X']; hz = hm_('SUBTRACT', hsp.outputs['Z'], PL / 2)
    ox = hm_('MAXIMUM', hm_('SUBTRACT', hm_('ABSOLUTE', hx), PW / 2), 0.0); oz = hm_('MAXIMUM', hm_('SUBTRACT', hm_('ABSOLUTE', hz), PL / 2), 0.0)
    od = hm_('POWER', hm_('ADD', hm_('POWER', ox, 2.0), hm_('POWER', oz, 2.0)), 0.5)
    # 막의 가장자리(종이에서 20mm)에 닿기 전에 빛이 0이 되게 한다. 가장자리에 빛이 남으면 옅은 네모 판 테두리가 보인다.
    win = HN.new('ShaderNodeMapRange'); win.interpolation_type = 'SMOOTHSTEP'; HL.new(od, win.inputs['Value'])
    win.inputs['From Min'].default_value = 0.012; win.inputs['From Max'].default_value = 0.018
    win.inputs['To Min'].default_value = 1.0; win.inputs['To Max'].default_value = 0.0
    hal = hm_('MULTIPLY', hm_('EXPONENT', hm_('MULTIPLY', od, -1.0 / 0.0016)), win.outputs['Result'])
    hang = hm_('FRACT', hm_('ADD', hm_('DIVIDE', hm_('ARCTAN2', hx, hz), 2 * math.pi), 1.0))
    hsw = HN.new('ShaderNodeValue'); hsw.name = 'sweep'; hrs = HN.new('ShaderNodeValue'); hrs.name = 'resid'
    hhead, htrail = ring(hm_, lambda v, a, b, c, d_: smooth(HN, HL, v, a, b, c, d_), hsw.outputs[0], hang, 0.06)
    hg = hm_('MULTIPLY', hal, hm_('ADD', hm_('MULTIPLY', hhead, P_('haloHead', 1.6)), hm_('MULTIPLY', htrail, hm_('MULTIPLY', hrs.outputs[0], 0.5))))
    hem = HN.new('ShaderNodeEmission'); hem.inputs['Color'].default_value = (*lin('#E4EEFF'), 1); HL.new(hg, hem.inputs['Strength'])
    htrn = HN.new('ShaderNodeBsdfTransparent'); had = HN.new('ShaderNodeAddShader')
    HL.new(htrn.outputs[0], had.inputs[0]); HL.new(hem.outputs[0], had.inputs[1]); HL.new(had.outputs[0], hout.inputs['Surface'])
    ho = quad('halo', PW + 0.040, PL + 0.040, [hm], plane='XZ', zc=PL / 2)
    ho.parent = paper; ho.location = (0, PT / 2 + 0.0003, 0)
    ho.visible_shadow = False; ho.visible_diffuse = True
    return [nt.nodes['sweep'].outputs[0], hnt.nodes['sweep'].outputs[0]], [nt.nodes['resid'].outputs[0], hnt.nodes['resid'].outputs[0]]


def shot_s4():
    base = Vector((P_('s4X', -0.42), P_('s4Y', -0.14), 0.0))
    oak = MATS['oak_cab']
    # 미니어처 방들은 이 가까운 그림의 먼 뒤(오른쪽 위)에 흐릿한 회색 덩이로 비쳐 페이지 바탕과 어긋난다. 이 샷에서는 굽지 않는다.
    for R in ROOMS.values():
        for o in R.objs: o.hide_render = True
    stand = box('stand', base.x - 0.016, base.x + 0.016, base.y - 0.007, base.y + 0.007, 0.0, 0.0070, [oak], bevel=0.0012, seg=4)
    groove = box('stand-groove', base.x - 0.0108, base.x + 0.0108, base.y - 0.0006, base.y + 0.0006, 0.0067, 0.00705,
                 [plain('groove_dark', '#3a2a1c', rough=0.8)], bevel=0.0)
    root, paper, mats = make_record('care-home', 'rec-check')
    root.location = Vector((base.x, base.y, 0.0040)); root.rotation_euler = (math.radians(-4.0), 0, 0)
    sweeps, resids = sweep_paper(mats, paper)
    # 머리는 sweep -0.08부터 꼭대기 왼쪽에서 켜지고 1.08을 지나 꺼진다. 앞뒤 여유를 줄여 처음 10프레임 안에 빛이 보이게 한다.
    for s in sweeps: key_node(s, [(4, P_('swA', -0.10)), (46, P_('swB', 1.15))])
    for s in resids: key_node(s, [(4, 0.0), (52, P_('resid', 0.9))])
    tgt = Vector((base.x, base.y, 0.0040 + 0.0108))
    camera(tgt, P_('s4Elev', 9.0), P_('s4Azim', -10.0), P_('s4Dist', 0.125), P_('s4Lens', 100.0), fit='HORIZONTAL',
           fstop=P_('s4Fstop', 16.0), focus=tgt + Vector((0, -0.001, 0.0)), res=(1080, 1080))
    set_vignette(P_('s4Vx', 0.50), P_('s4Vy', 0.40), P_('s4Vrx', 0.60), (P_('s4VryB', 0.55), P_('s4VryT', 0.40)), P_('s4Vr0', 0.75), P_('s4Vr1', 1.30), P_('s4Ve', 0.03))
    return CLIP_N['check']


# ───────────────────────── 상자(manifest) ─────────────────────────
def proj_rect(objs, co):
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    xs, ys = [], []
    for o in objs:
        if o.type not in ('MESH',): continue
        mw = o.matrix_world
        for c in o.bound_box:
            p = world_to_camera_view(S, co, mw @ Vector(c)); xs.append(p.x); ys.append(1 - p.y)
    x0, x1, y0, y1 = max(0, min(xs)), min(1, max(xs)), max(0, min(ys)), min(1, max(ys))
    return [round(x0, 4), round(y0, 4), round(x1 - x0, 4), round(y1 - y0, 4)]


def s1_report(kind, co, quiet=False):
    """s1 스스로 보기(굽지 않고 셈): 이름판 · 입간판마다 잉크 상자의 화면 자리(비율 [x, y, w, h], 왼쪽 위 0,0)와 음절 자르는 자리,
    음절 높이 G가 화면에서 몇 화소인지, 줄 사이 · 칸 사이에 보이는 탁자 길이. 묶기.py가 이 잉크 상자에서 구운 그림의 글자 높이를 잰다."""
    from bpy_extras.object_utils import world_to_camera_view
    bpy.context.view_layer.update()
    W = S.render.resolution_x; H = S.render.resolution_y
    def scr(p):
        v = world_to_camera_view(S, co, p); return v.x, 1.0 - v.y
    glyphs = []
    for R in ROOMS.values():
        for o in R.objs:
            if 'layer' not in o.keys(): continue
            k_ = o['hw']; m = hw_metrics(k_); x0, z0, iw, ih = json.loads(o['layer'])
            yf = -0.0016 if o.name.endswith(':plaque') else -0.0012
            lx0, lx1 = x0 + m['x0'] * iw, x0 + m['x1'] * iw
            lz0, lz1 = z0 + (1 - m['bot']) * ih, z0 + (1 - m['top']) * ih
            cs = [scr(o.matrix_world @ Vector((x, yf, z))) for x in (lx0, lx1) for z in (lz0, lz1)]
            bx0, bx1 = min(c[0] for c in cs), max(c[0] for c in cs); by0, by1 = min(c[1] for c in cs), max(c[1] for c in cs)
            G = float(o['G']); zc = (lz0 + lz1) / 2; xc = (lx0 + lx1) / 2
            a_, b_ = scr(o.matrix_world @ Vector((xc, yf, zc - G / 2))), scr(o.matrix_world @ Vector((xc, yf, zc + G / 2)))
            gpx = math.hypot((a_[0] - b_[0]) * W, (a_[1] - b_[1]) * H)
            cuts = [[round((c0 - m['x0']) / (m['x1'] - m['x0']), 5), round((c1 - m['x0']) / (m['x1'] - m['x0']), 5)] for c0, c1 in m['cuts']]
            glyphs.append({'room': R.job, 'key': k_, 'box': [round(bx0, 5), round(by0, 5), round(bx1 - bx0, 5), round(by1 - by0, 5)],
                           'cuts': cuts, 'G_mm': round(G * 1000, 2), 'expectPx': round(gpx, 2)})
    # 방마다 화면 범위(경계 상자 꼭짓점)
    ext = {}
    for j, R in ROOMS.items():
        ps = [scr(o.matrix_world @ Vector(c)) for o in R.objs if o.type == 'MESH' for c in o.bound_box]
        ext[j] = (min(p[0] for p in ps), max(p[0] for p in ps), min(p[1] for p in ps), max(p[1] for p in ps))
    pxm = OBJ.get('pxm', 0.0)
    if kind == 'pc':
        rows = [('care-home', 'medical-coordinator'), ('hotel-front', 'customer-care'), ('duty-free', 'trade-office')]
        cols = [('care-home', 'hotel-front'), ('hotel-front', 'duty-free'), ('medical-coordinator', 'customer-care'), ('customer-care', 'trade-office')]
    else:
        rows = [('care-home', 'duty-free'), ('duty-free', 'customer-care'), ('hotel-front', 'medical-coordinator'), ('medical-coordinator', 'trade-office')]
        cols = [('care-home', 'hotel-front'), ('duty-free', 'medical-coordinator'), ('customer-care', 'trade-office')]
    e = math.radians(P_('s1Elev', 40.0))
    gaps = {'rows': [], 'cols': [], 'baseDepthPx': round(0.10 * math.sin(e) * pxm, 1), 'pxPerM': round(pxm, 1)}
    for up, lo in rows:   # 윗방 물체의 가장 아래(이름판 아랫변)와 아랫방 물체의 가장 위(뒷벽 윗변) 사이
        g = (ext[lo][2] - ext[up][3]) * H
        gaps['rows'].append({'pair': [up, lo], 'px': round(g, 1), 'm': round(g / pxm, 4) if pxm else None})
    for le, ri in cols:
        g = (ext[ri][0] - ext[le][1]) * W
        gaps['cols'].append({'pair': [le, ri], 'px': round(g, 1), 'm': round(g / pxm, 4) if pxm else None})
    if not quiet:
        print(f'[s1-{kind}] 화소/m {pxm:.0f} · 바닥판 깊이(화면) {gaps["baseDepthPx"]}px', flush=True)
        for gl in glyphs:
            print(f'  {gl["room"]:20s} {gl["key"]:20s} 음절 높이 {gl["G_mm"]:.1f}mm → {gl["expectPx"]:.1f}px  잉크 상자 {gl["box"]}', flush=True)
        for r in gaps['rows']: print(f'  줄 사이 {r["pair"]}: {r["px"]}px ({r["m"]} m)', flush=True)
        for c in gaps['cols']: print(f'  칸 사이 {c["pair"]}: {c["px"]}px ({c["m"]} m)', flush=True)
    return {'glyphs': glyphs, 'gaps': gaps}


def rects_for(kind):
    CUR['shot'] = 's1-' + kind
    build_scene(kind); co = shot_s1(kind)
    out = {'jobs': {}, 'coming': {}}
    out.update(s1_report(kind, co))
    for j in OPEN: out['jobs'][j] = {'rect': proj_rect(ROOMS[j].objs, co)}
    for j in COMING: out['coming'][j] = {'rect': proj_rect(ROOMS[j].objs, co)}
    allo = [o for R in ROOMS.values() for o in R.objs]
    out['all'] = proj_rect(allo, co)
    for j in OPEN:
        build_scene(kind); co = shot_s1(kind); n = anim_select(j, co)
        S.frame_set(n - 1); out['jobs'][j]['endRect'] = proj_rect(ROOMS[j].objs, co)
        out['jobs'][j]['endAll'] = proj_rect([o for R in ROOMS.values() for o in R.objs], co)   # 끝 모습에서 장면 전체(가장자리 확인용)
        S.frame_set(0)
    return out


def check_paper_path(n):
    """짓기만 할 때: 프레임마다 기록 종이(보이는 부분)의 격자 점이 방 가구 상자 안에 들어가는지 본다."""
    paper = bpy.data.objects['rec-care-home:paper']
    mats = [s.material for s in paper.material_slots]
    skip = ('rec-', 'care:tile', 'care:light', 'care:strip')
    obst = [o for o in ROOMS['care-home'].objs if o.type == 'MESH' and not o.name.startswith(skip) and not o.name.endswith('printer-slot')]
    from bpy_extras.object_utils import world_to_camera_view
    worst = []; off = []
    for f in range(n):
        S.frame_set(f); bpy.context.view_layer.update()
        cut = mats[0].node_tree.nodes['cut'].outputs[0].default_value
        mw = paper.matrix_world
        pts = [mw @ Vector((-PW / 2 + PW * i / 6, 0, PL * j / 8)) for i in range(7) for j in range(9)]
        pts = [p for p in pts if p.z >= cut]
        if pts:   # 화면 안에 다 들어오는지(왼쪽 위 0,0 비율)
            vs = [world_to_camera_view(S, S.camera, p) for p in pts]
            vx0, vx1 = min(v.x for v in vs), max(v.x for v in vs); vy0, vy1 = 1 - max(v.y for v in vs), 1 - min(v.y for v in vs)
            print(f'  f{f:02d} 화면 x {vx0:.3f}~{vx1:.3f} y {vy0:.3f}~{vy1:.3f}', flush=True)
            if vx0 < 0 or vx1 > 1 or vy0 < 0 or vy1 > 1: off.append(f)
        hits = set()
        for o in obst:
            ow = o.matrix_world; bb = [ow @ Vector(c) for c in o.bound_box]
            lo = Vector((min(b.x for b in bb), min(b.y for b in bb), min(b.z for b in bb)))
            hi = Vector((max(b.x for b in bb), max(b.y for b in bb), max(b.z for b in bb)))
            for p in pts:
                if lo.x < p.x < hi.x and lo.y < p.y < hi.y and lo.z < p.z < hi.z: hits.add(o.name); break
        bot = mw @ Vector((0, 0, 0))
        print(f'  f{f:02d} 아래 가장자리 ({(bot.x - ROOMS["care-home"].cx) * 100:6.2f}, {bot.y * 100:6.2f}, {(bot.z - ZF) * 100:5.2f}) cm'
              + (f'  닿음: {sorted(hits)}' if hits else ''), flush=True)
        if hits: worst.append(f)
    print('종이 길 닿는 프레임:', worst if worst else '없음', flush=True)
    print('종이가 화면 밖으로 나가는 프레임:', off if off else '없음', flush=True)


# ───────────────────────── 굽기 ─────────────────────────
def frames_of(spec, n):
    if spec == 'all': return list(range(n))
    if '-' in spec and ',' not in spec:
        a, b = spec.split('-'); return list(range(int(a), int(b) + 1))
    return [int(x) for x in spec.split(',')]


def run(do):
    """do = 샷:클립:프레임[:이름=값,이름=값]. 넷째 칸은 이 굽기에만 쓰는 시험 값이고 결과 폴더 이름에 붙는다.
    cropX0 · cropY0 · cropX1 · cropY1(왼쪽 아래 0,0)을 주면 그 네모만 굽는다(심도 비교 같은 확대 시험)."""
    parts = do.split(':'); shot, clip, fr = parts[:3]
    extra = {}
    if len(parts) > 3 and parts[3]:
        for kv in parts[3].split(','):
            k_, v_ = kv.split('='); extra[k_] = float(v_)
    saved = dict(SET); SET.update(extra)
    try:
        _run(shot, clip, fr, do, extra)
    finally:
        SET.clear(); SET.update(saved)


def _run(shot, clip, fr, do, extra):
    CUR['shot'] = shot
    build_scene('phone' if shot == 's1-phone' else 'pc')
    if shot in ('s1-pc', 's1-phone'):
        co = shot_s1('pc' if shot == 's1-pc' else 'phone')
        n = 1 if clip == 'rest' else anim_select(clip, co)
    elif shot == 's2': n = shot_s2(clip)
    elif shot == 's3': n = shot_s3()
    elif shot == 's4': n = shot_s4()
    else: raise SystemExit('모르는 샷 ' + shot)
    S.frame_start = 0; S.frame_end = max(0, n - 1)
    if 'cropX0' in SET:
        r = S.render; r.use_border = True; r.use_crop_to_border = True
        r.border_min_x, r.border_min_y = SET['cropX0'], SET['cropY0']; r.border_max_x, r.border_max_y = SET['cropX1'], SET['cropY1']
    if 'pct' in SET: S.render.resolution_percentage = int(SET['pct'])
    if A['dry']:
        print('짓기만', do, '프레임', n, flush=True)
        if shot.startswith('s1'): s1_report('pc' if shot == 's1-pc' else 'phone', S.camera)
        if shot == 's2': check_paper_path(n)
        return
    if 'spp' in SET: S.cycles.samples = int(SET['spp'])
    if not A['plan']: gpu()
    tag = '' if not extra else '-' + '-'.join(f'{k_}{v_:g}' for k_, v_ in extra.items() if not k_.startswith('crop') and k_ not in ('pct', 'spp'))
    od = os.path.join(A['out'], 'frames', f'{shot}-{clip}{tag}'.rstrip('-')); os.makedirs(od, exist_ok=True)
    times = []; copied = []
    # 멈춘 구간은 한 번 굽고 복사한다(같은 장면 · 같은 씨앗이라 그림이 같고, 끝 모습이 한 화소도 흔들리지 않는다).
    # 모션 블러 샷은 앞뒤 프레임까지 멈췄을 때만 복사한다. keep의 처음 멈춘 프레임은 record 끝 그림을 그대로 쓴다.
    sigs = {}
    def sig(f):
        if f not in sigs: S.frame_set(f); sigs[f] = state_sig()
        return sigs[f]
    mb = S.render.use_motion_blur
    lead = None
    if shot == 's2' and clip == 'keep':
        cand = os.path.join(A['out'], 'frames', 's2-record' + tag, f'{CLIP_N["record"] - 1:04d}.png')
        if os.path.exists(cand): lead = cand
    prev = None   # (프레임, 그 그림 파일)
    def log(f, sec, how):
        if A['plan']: return
        with open(os.path.join(od, 'frames.jsonl'), 'a', encoding='utf-8') as fp:
            fp.write(json.dumps({'do': do, 'scale': A['scale'], 'spp': S.cycles.samples, 'f': f, 'sec': round(sec, 2), 'how': how}, ensure_ascii=False) + '\n')
    for f in frames_of(fr, n):
        path = os.path.join(od, f'{f:04d}.png')
        if A['resume'] and os.path.exists(path):          # 상한에 끊긴 굽기를 이어 갈 때: 이미 있는 프레임은 둔다
            prev = (f, path); print(f'굽기 {shot}-{clip} {f:04d} 있음', flush=True); continue
        still = (not mb) or f + 1 >= n or sig(f + 1) == sig(f)
        src = None
        if lead and still and sig(f) == sig(0) and (f == 0 or prev == (f - 1, lead)):
            src = lead
        elif prev and prev[0] == f - 1 and still and sig(f) == sig(f - 1) and (not mb or (f >= 2 and sig(f - 2) == sig(f - 1))):
            src = prev[1]
        if src:
            if not A['plan']: shutil.copyfile(src, path)
            times.append(0.0); copied.append(f); log(f, 0.0, '복사')
            prev = (f, lead if src == lead else path)
            print(f'굽기 {shot}-{clip} {f:04d} 복사', flush=True); continue
        S.frame_set(f); S.render.filepath = path
        t = time.time()
        if not A['plan']: bpy.ops.render.render(write_still=True)
        times.append(time.time() - t); log(f, times[-1], '굽기')
        prev = (f, path)
        print(f'굽기 {shot}-{clip} {f:04d} {times[-1]:.1f}초', flush=True)
    if A['plan']:
        print('계획', do, '굽기', n - len(copied), '복사', copied, flush=True); return
    with open(os.path.join(od, 'times.json'), 'a', encoding='utf-8') as fp:
        fp.write(json.dumps({'do': do, 'scale': A['scale'], 'spp': A['spp'], 'n': len(times), 'sec': [round(x, 2) for x in times],
                             'copied': copied}, ensure_ascii=False) + '\n')


def state_sig():
    """이 프레임에서 그림을 바꾸는 값(물체 자리, 빛 세기, 초점, 빛 판 glow, 종이 재질 값)을 모은다."""
    dg = bpy.context.evaluated_depsgraph_get(); vals = []
    for o in S.objects:
        oe = o.evaluated_get(dg)
        vals += [round(x, 7) for row in oe.matrix_world for x in row]
        if 'glow' in o.keys(): vals.append(round(float(o['glow']), 6))
        if o.type == 'LIGHT': vals.append(round(o.data.energy, 7))
        if o.type == 'CAMERA': vals += [round(oe.data.dof.focus_distance, 7), round(oe.data.ortho_scale, 7)]
    for m in bpy.data.materials:
        if not m.node_tree: continue
        for nd in m.node_tree.nodes:
            if nd.type == 'VALUE' and nd.name in ('cut', 'sweep', 'resid'): vals.append(round(nd.outputs[0].default_value, 7))
    return tuple(vals)


if __name__ == '__main__':
    os.makedirs(A['out'], exist_ok=True)
    HW_DIR = A['hw'] or os.path.join(os.path.dirname(os.path.normpath(A['out'])), '손글씨', '이름표')
    if not os.path.isdir(HW_DIR): raise SystemExit('손글씨 폴더가 없다: ' + HW_DIR)
    if A['rects']:
        res = {'pc': rects_for('pc'), 'phone': rects_for('phone')}
        with open(os.path.join(A['out'], 'rects.json'), 'w', encoding='utf-8') as fp: json.dump(res, fp, ensure_ascii=False, indent=1)
        print('상자', json.dumps(res, ensure_ascii=False))
    T0 = time.time()
    for d in A['do']: run(d)
    print('모두', round(time.time() - T0, 1), '초', flush=True)
