# 솔리오 사무실 — 창가 스튜디오에 여섯 친구의 자리를 짓고, 바탕 한 장과 상태별 고리를 굽는다 (Blender 5.3.1, Cycles)
# blender -b --factory-startup -P office.py -- <일> [값…]
#   still <png> [--poses mongle=work@0.3,...] [--res 1280x800] [--samples 64] [--only a,b]
#   plate <png>                                 친구 없는 바탕
#   edge  <png>                                 바탕의 오른쪽 바로 옆을 이어 구운 방(EDGE점). 넓고 낮은 창을 채운다. 이음매를 보려고 바탕과 LAP점만큼 겹쳐 굽는다
#   clip  <폴더> --char c --list work:72,alert:48,idle:72,joy:48,sleep:48   그 친구의 자리만 잘라 굽는다. 장마다 친구만 오린 실루엣(<자세>_a)도 함께 굽는다
#         이미 있는 장은 건너뛰므로, 한 친구의 목록을 나눠 여러 갈래로 동시에 돌려도 된다
#   tray  <폴더> --meta <json>                  오늘 목록 쟁반 0~6장, 맨 위 카드의 임자마다
#   cards <폴더>                                날아가는 카드(투명)
#   keep  <폴더>                                벽 선반(shelf.py)과 물건 여덟. 가까이 볼 수 있게 선반 자리만 두 배 반 촘촘히 굽고, 자리를 keep.json에 적는다
#   night <폴더> [--frames 48]                  여섯이 함께 잠든 방 전체를 되풀이 한 벌로(--eve와 함께). 저녁에는 아무도 움직이지 않으니 친구마다 오리지 않는다
#         한두 친구만 바뀌었으면 --cutpx 왼쪽,위,오른쪽,아래(점)로 그 둘레만 굽고 옛 장면에 얹는다
#   meta  <json>                                이름표, 누를 칸, 자른 칸 좌표
#   loop  <폴더> --char c --list work:72,idle:72   친구와 제 소품만, 그림자까지 투명한 그림으로. 방이나 옷이 늘어도 그대로 얹힌다
#   ground <png>                                모형이 흰 화면에 떨구는 그림자만
# --mini는 멀리서 보는 작은 모형 사무실(12-25)로 짓는다. 시점과 빛처럼 함께 쓰는 값은 굽기.sh에 있다
# --eve를 붙이면 저녁 빛으로 굽는다. 오늘 할 일을 다 끝낸 뒤의 방이다(night, edge, keep)
# --set walnut|bakery는 방을(sets.py), --wear walnut|bakery는 친구의 옷을(wear.py) 갈아입힌다. 없으면 기본 방과 평소 모습이다
import sys, os, math, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
from types import SimpleNamespace
import lib3d as L
import friends as FR
import shelf as SH
import sets as ST
import wear as WR
import noya2 as NY
NY.COATED = 'far' if '--mini' in sys.argv else 'near'
NY.for_app(**(dict(up=25.5, to=13.0, tall=1.06) if '--mini' in sys.argv else {}))          # 작은 모형은 더 위에서 본다. 고개를 그만큼 더 들어 큰 사무실과 같은 얼굴로 보이게 한다
FR.HAIR = float(os.environ.get('HAIR', '1'))     # 구도와 빛을 볼 때만 털을 줄인다

A = sys.argv[sys.argv.index('--') + 1:]


def opt(k, d=None):
    return A[A.index(k) + 1] if k in A else d


DO, OUT = A[0], A[1]
RES = tuple(int(v) for v in opt('--res', '3200x1720').split('x'))
SAMPLES = int(opt('--samples', '96'))
EDGE, LAP = 800, 160
EVE = '--eve' in A
ROOM, WEAR = opt('--set'), opt('--wear')       # 갈아입을 방과 옷
if ROOM:
    ST.install(ROOM, '--mini' in A)
T0 = time.time()
Z0 = 0.24          # 뒤 단의 높이
tau = 2 * math.pi

# 친구 자리 (x, y, z, 바라보는 쪽). 앞줄은 뒷줄의 사이에 앉힌다: 여섯이 저마다 제 세로줄을 가져 이름표가 바로 아래에 놓인다
SPOT = {
    'mongle': (-2.66, 0.98, Z0, 14),
    'yuzu': (-0.46, 1.02, Z0 + 0.16, 6),       # 낮은 의자 위
    'moru': (0.94, 1.52, Z0, -4),
    'noya': (2.84, 1.04, Z0, -12),
    'bito': (-1.62, -1.46, 0.0, -7),
    'solio': (1.74, -1.52, 0.0, 3),
}
SIZE = dict(noya=1.08, bito=1.10, solio=0.90)
DIP = float(opt('--dip', '0'))       # 위에서 내려다볼수록 모루의 앞머리가 눈 위를 더 덮는다. 눈에 맺힌 창빛을 그만큼(도) 내린다
TURN = dict(zip(('mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio'), (float(v) for v in opt('--turn', '0,0,0,0,0,0').split(','))))      # 시점이 돌아간 만큼 친구도 돌아본다
UP = 9      # 카메라가 위에 있으니 다들 조금 올려다본다
WALL = 2.42        # 뒷벽 앞면의 y
STEP = -0.36       # 뒤 단의 앞 모서리 y
# 자리마다 잘라 구울 공간(친구, 소품, 그림자). 친구 자리에서 잰다: x0, x1, y0, y1, z0, z1
BOX_ = {
    'mongle': (-0.86, 1.46, -0.62, 0.95, 0.0, 1.30),
    'yuzu': (-0.82, 2.16 if '--mini' in A else 1.06, -0.95, 0.85, -0.16, 1.42),      # 모형에서는 긴 그림자까지 한 장에 담는다
    'moru': (-0.95, 2.06, -1.10, 0.78, 0.0, 1.64),
    'noya': (-0.84, 1.56, -0.62, 1.40, 0.0, 1.48),
    'bito': (-0.90, 1.81, -1.04, 0.66, 0.0, 1.40),
    'solio': (-0.95, 1.77, -0.80, 0.72, 0.0, 1.54),
}
BOX = {c: (SPOT[c][0] + b[0], SPOT[c][0] + b[1], SPOT[c][1] + b[2], SPOT[c][1] + b[3], SPOT[c][2] + b[4], SPOT[c][2] + b[5]) for c, b in BOX_.items()}


def by(c, dx, dy):
    """친구 자리에서 잰 소품의 자리"""
    return SPOT[c][0] + dx, SPOT[c][1] + dy


# ───────────── 방: 늦은 오후의 창가 사무실
def build_room():
    wall = L.plaster('wall', '#A49D92', var=0.05, scale=0.55, rough=0.86, spec=0.25, pores=False)
    floor = L.plaster('floor', '#A9A196', var=0.06, scale=0.8, rough=0.50, spec=0.45)
    stone = L.plaster('stone', '#D3CCC1', scale=1.4)
    paint = L.mat('frame', '#EDE5D8', rough=0.5, spec=0.4)
    L.rbox('floor', (17, 16, 0.4), 0.02, floor, None, (3.6, -3.0, -0.2))     # 왼쪽은 창까지만. 그 너머로는 뜰이 보인다
    depth = 4.2 - STEP
    L.rbox('step', (17, depth, Z0 + 0.2), 0.026, stone, None, (3.6, STEP + depth / 2, (Z0 - 0.2) / 2))
    back = L.rbox('back', (17, 0.9, 7.0), 0.02, wall, None, (3.6, WALL + 0.45, 3.1))
    back.modifiers.clear()
    nx, nw, nz, nh = -1.52, 1.50, Z0 + 0.92, 0.54       # 벽감
    cut = L.rbox('cut', (nw, 0.76, nh), 0.03, None, None, (nx, WALL, nz))
    cut.hide_render = True
    bo = back.modifiers.new('n', 'BOOLEAN')
    bo.object, bo.operation, bo.solver = cut, 'DIFFERENCE', 'EXACT'
    bv = back.modifiers.new('b', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.018, 4, 'ANGLE'
    window(paint, stone)
    SH.board(WALL)
    # 벽감의 도자기와 책
    cream = L.mat('cream', '#EFE7DA', rough=0.42, spec=0.45, coat=0.18, coat_rough=0.25)
    sage = L.mat('sage', '#93A287', rough=0.5, spec=0.4, coat=0.12)
    clay = L.mat('clay', '#B5714F', rough=0.72, spec=0.3)
    by_, bz = WALL + 0.20, nz - nh / 2
    sp = FR.smooth_prof
    V1 = [(0.052, 0.44), (0.044, 0.40), (0.040, 0.34), (0.072, 0.27), (0.118, 0.18), (0.122, 0.09), (0.086, 0.01), (0.07, 0.0)]
    V2 = [(0.085, 0.215), (0.078, 0.205), (0.112, 0.16), (0.135, 0.10), (0.118, 0.03), (0.075, 0.0)]
    V3 = [(0.032, 0.30), (0.026, 0.27), (0.026, 0.20), (0.056, 0.14), (0.070, 0.07), (0.050, 0.0)]
    L.lathe('vase1', sp(V1, 30), cream, None, (nx - 0.50, by_, bz), seg=72).scale = (1.15,) * 3
    L.lathe('vase2', sp(V2, 24), clay, None, (nx - 0.13, by_ + 0.03, bz), seg=72).scale = (1.15,) * 3
    L.lathe('vase3', sp(V3, 24), sage, None, (nx + 0.18, by_ - 0.02, bz), seg=72).scale = (1.15,) * 3
    books('nbook', (nx + 0.54, by_, bz), ((0.32, '#D9CDB9', 3), (0.29, '#6E7F6C', -5), (0.27, '#C08457', 2)))
    # 오른쪽 끝의 낮은 참나무 장: 책, 화분, 종이 등
    cx, cy, cw, ch = 4.55, WALL - 0.30, 1.30, 0.80
    L.rbox('cab', (cw, 0.52, ch), 0.016, L.oak('X'), None, (cx, cy, Z0 + ch / 2 + 0.06))
    for k in range(3):
        L.rbox(f'cab_d{k}', (cw - 0.08, 0.02, ch / 3 - 0.035), 0.008, L.oak('X'), None, (cx, cy - 0.262, Z0 + 0.06 + ch / 3 * (k + 0.5)))
        L.ball(f'cab_k{k}', 0.020, L.mat('brass', '#D2AC62', rough=0.28, metal=1.0), None, (cx, cy - 0.285, Z0 + 0.06 + ch / 3 * (k + 0.5)))
    top = Z0 + 0.06 + ch
    for i, (w, h, c) in enumerate(((0.050, 0.31, '#7C8B78'), (0.062, 0.34, '#E6DAC6'), (0.044, 0.29, '#B5714F'), (0.056, 0.33, '#D9B25A'), (0.050, 0.30, '#44506B'))):
        L.rbox(f'sbook{i}', (w, 0.21, h), 0.006, L.mat('sbook' + c, c, rough=0.75), None, (cx + 0.10 + 0.062 * i, cy, top + h / 2))
    L.lathe('spot', sp([(0.118, 0.20), (0.108, 0.196), (0.116, 0.15), (0.104, 0.05), (0.088, 0.0)], 20), clay, None, (cx - 0.40, cy - 0.06, top), seg=72)
    trailing((cx - 0.40, cy - 0.07, top + 0.18))
    # 앞줄 아래의 둥근 러그. 결이 고운 털실이라 무늬 없이 짜임만 보인다
    rug()
    # 창가 올리브나무
    L.lathe('pot', sp([(0.300, 0.52), (0.284, 0.512), (0.306, 0.43), (0.300, 0.22), (0.246, 0.03), (0.220, 0.0)], 28), cream, None, (-3.92, 1.92, Z0), seg=96)
    L.cyl('soil', 0.28, 0.02, L.mat('soil', '#4A3A2E', rough=1), None, (-3.92, 1.92, Z0 + 0.47))
    tree((-3.92, 1.92, Z0 + 0.47), 1.55)
    return dict(cream=cream, sage=sage, clay=clay, stone=stone)


def books(name, at, items):
    x, y, z = at
    for i, (w, c, r) in enumerate(items):
        L.rbox(f'{name}{i}', (w, 0.23, 0.050), 0.007, L.mat(f'{name}{i}', c, rough=0.72), None, (x, y, z + 0.026 + 0.052 * i), rot=(0, 0, math.radians(r)))


def window(paint, stone):
    """왼쪽은 낮은 턱 위로 트인 큰 창. 창살과 바깥 나무의 그림자가 방을 가로지른다"""
    X = -4.62
    L.rbox('sill', (0.62, 18, 0.62), 0.025, stone, None, (X, -3.6, 0.31))
    L.rbox('sill_t', (0.74, 18, 0.05), 0.012, paint, None, (X + 0.02, -3.6, 0.645))
    for k in range(9):
        w = 0.17 if k % 2 == 0 else 0.075
        L.rbox(f'mul{k}', (0.12, w, 7), 0.014, paint, None, (X, 2.72 - 0.92 * k, 3.9))
    for k, z in enumerate((1.86, 3.05, 4.24)):
        L.rbox(f'tran{k}', (0.09, 18, 0.075), 0.012, paint, None, (X, -3.6, z))
    # 바깥: 햇빛 든 뜰이 흐리게 보인다
    m = bpy.data.materials.new('MAT-garden')
    m.use_nodes = True
    n = L.NT(m)
    n.nt.nodes.remove(n.b)
    v = n.coord('Object')
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(v, L.sock(sep, 'Vector'))
    big = n.noise(v, 0.55, 5, 0.62, 0.4)
    fine = n.noise(v, 2.6, 6, 0.65, 0.3)
    leaf = n.ramp(n.math('ADD', n.math('MULTIPLY', big, 0.55), n.math('MULTIPLY', fine, 0.45)), [(0.36, '#1A2436'), (0.50, '#26344F'), (0.60, '#35476A'), (0.70, '#4A5F88')] if EVE else [(0.36, '#3E5233'), (0.50, '#7E9A5C'), (0.60, '#C6D393'), (0.70, '#FBF7E2')])
    up = n.math('MULTIPLY_ADD', L.sock(sep, 'Z', True), 0.11, n.math('MULTIPLY_ADD', big, 1.4, -0.10), clamp=True)
    e = n.node('ShaderNodeEmission')
    n.link(n.mix(up, leaf, '#7C8CB4' if EVE else '#F4F3EC'), L.sock(e, 'Color'))
    L.setv(e, Strength=0.62 if EVE else 2.3)
    n.link(L.sock(e, 'Emission', True), L.sock(n.out, 'Surface'))
    g = L.mesh('garden', [(0, -30, -26), (0, 30, -26), (0, 30, 9), (0, -30, 9)], [(0, 1, 2, 3)], m, None, (-10.5, 2.0, 0), smooth=False)
    g.visible_shadow = g.visible_diffuse = False
    # 창밖 가지: 그림자만 방 안으로 든다
    rng = np.random.default_rng(5)
    V, F = [], []
    for cy, cz, r, cnt in ((-3.6, 5.3, 1.05, 420), (-1.2, 6.2, 0.95, 330), (1.3, 5.2, 0.85, 260)):
        for _ in range(cnt):
            q = rng.normal(size=3) * r * np.array((0.5, 0.62, 0.62))
            p = Vector((X - 1.7, cy, cz)) + Vector(q)
            d, u = Vector(rng.normal(size=3)).normalized(), Vector(rng.normal(size=3)).normalized()
            w = d.cross(u).normalized()
            L_ = 0.11 + 0.09 * rng.random()
            o = len(V)
            V += [p - d * L_, p + w * L_ * 0.36, p + d * L_, p - w * L_ * 0.36]
            F.append((o, o + 1, o + 2, o + 3))
    b = L.mesh('gobo', V, F, L.mat('gobo', '#4F6238', rough=0.9), None, smooth=False)
    b.visible_camera = b.visible_glossy = False


def rug():
    m, n = L.new_mat('rug', '#EFE7DA', rough=0.96, spec=0.12, sheen=0.3, sheen_tint='#FFF8EC', sheen_rough=0.5)
    v = n.coord('Object')
    f = n.noise(v, 2.2, 4, 0.55, 0.4)
    tone = ST.SET[ROOM]['rug'] if ROOM else ('#E6DCCB', '#EFE7DA', '#F7F1E7')
    col = n.ramp(f, [(0.3, tone[0]), (0.5, tone[1]), (0.72, tone[2])])
    band = ST.rug_band(m, n, ROOM) if ROOM else None
    n.to('Base Color', n.mix(band, col, '#B07A58') if band is not None else col)
    n.to('Normal', n.bump(n.noise(v, 70, 5, 0.75), 0.7, 0.02))
    R, H = tuple(float(v) for v in opt('--rugsize', '3.05,1.20').split(',')), 0.045
    V, F, N = [], [], 220
    P = [(0.0, H), (0.90, H), (0.965, H), (0.992, H * 0.72), (1.0, H * 0.30), (0.996, 0.0)]
    for r, z in P[1:]:
        for i in range(N):
            a = 2 * math.pi * i / N
            V.append((R[0] * r * math.cos(a), R[1] * r * math.sin(a), z))
    for k in range(len(P) - 2):
        for i in range(N):
            a, b = k * N + i, k * N + (i + 1) % N
            F.append((a, a + N, b + N, b))
    F.append(tuple(range(N)))
    ob = L.mesh('rug', V, F, m, None, (*(float(v) for v in opt('--rugat', '0.08,-1.86').split(',')), 0.0))
    L.fur(ob, int(420000 * FR.HAIR), 0.030, 0.0011, m, lift=0.55, curl=0.9, flow=lambda p, n: np.tile(np.array([[0.7, -0.5, 0.0]]), (len(p), 1)), seed=91, keep=lambda p: p[:, 2] > 0.004, name='loop')


def trailing(at):
    """선반에서 늘어지는 작은 화초"""
    rng = np.random.default_rng(31)
    leafm = L.mat('ivy', '#6E8A56', rough=0.5, spec=0.35, sss=0.10, sss_radius=(0.6, 1.0, 0.3), sss_scale=0.02)
    stem = L.mat('ivystem', '#7C8A58', rough=0.8)
    V, F = [], []
    for k in range(13):
        a = math.pi * (1.02 + 0.96 * k / 12)
        d = Vector((math.cos(a), math.sin(a) * 0.7, 0.55))
        p, pts = Vector(at), []
        n_ = 9 + int(rng.random() * 5)
        for i in range(n_):
            pts.append(p.copy())
            d = (d + Vector((0, 0, -0.42)) + Vector(rng.normal(size=3)) * 0.12).normalized()
            p = p + d * 0.062
            p.y = min(p.y, WALL - 0.03)
            if i > 1 or k % 2:
                o, s = len(V), 0.036 + 0.020 * rng.random()
                u = (d + Vector(rng.normal(size=3)) * 0.8).normalized()
                w = u.cross(Vector((0.1, -1, 0.3))).normalized()
                V += [p, p + (u * 0.5 + w * 0.52) * s, p + u * 1.25 * s, p + (u * 0.5 - w * 0.52) * s]
                F.append((o, o + 1, o + 2, o + 3))
        L.tube('ivys', pts, 0.0045, stem, None, res=2)
    L.mesh('ivy', V, F, leafm, None, subsurf=1)


def tree(base, size=1.0):
    rng = np.random.default_rng(8)
    bark = L.mat('bark', '#7A6753', rough=0.9)
    leafm, n = L.new_mat('leaf', '#7F8F6C', rough=0.55, spec=0.35, sss=0.10, sss_radius=(0.6, 1.0, 0.3), sss_scale=0.02)
    if n:
        at = n.node('ShaderNodeAttribute', attribute_name='rnd')
        n.to('Base Color', n.ramp(L.sock(at, 'Fac', True), [(0.0, '#5F7050'), (0.5, '#7F8F6C'), (1.0, '#A8B596')]))
    B = Vector(base)
    V, F, R = [], [], []

    def leaf(p, d, up, s):
        d, up = d.normalized(), up.normalized()
        x = d.cross(up).normalized()
        u = x.cross(d)
        o = len(V)
        for i, (a, w, h) in enumerate(((0, 0.02, 0), (0.25, 0.75, 0.05), (0.55, 1.0, 0.07), (0.82, 0.62, 0.04), (1.0, 0.03, -0.02))):
            for k in (-1, 0, 1):
                V.append(p + d * a * s + x * k * w * s * 0.14 + u * (h * s + (0.03 * s if k else 0)))
        for i in range(4):
            for k in range(2):
                a = o + i * 3 + k
                F.append((a, a + 3, a + 4, a + 1))
        R.extend([rng.random()] * 15)

    def branch(p, d, length, r, depth):
        pts = [p.copy()]
        n_ = 7
        for i in range(n_):
            d = (d + Vector(rng.normal(size=3)) * 0.13 + Vector((0, 0, 0.05))).normalized()
            p = p + d * length / n_
            pts.append(p.copy())
            if depth and i >= 2 and rng.random() < 0.80:
                side = Vector(rng.normal(size=3))
                side = (side - d * side.dot(d)).normalized()
                branch(p, (d * 0.7 + side * 0.9).normalized(), length * 0.52, r * 0.5, depth - 1)
            if depth <= 1:
                for s in (-1, 1):
                    side = Vector(rng.normal(size=3))
                    side = (side - d * side.dot(d)).normalized()
                    leaf(p, (d * 0.6 + side * 0.9), Vector((0, 0, 1)) + side * 0.3, 0.115 * size ** 0.4 * (0.8 + 0.5 * rng.random()))
        L.tube('twig', pts, r, bark, None, radii=[1 - 0.55 * i / n_ for i in range(n_ + 1)], res=3)
    branch(B, Vector((0.05, -0.04, 1)), 0.95 * size, 0.022 * size, 2)
    branch(B + Vector((0.03, 0, 0)), Vector((0.36, -0.22, 0.9)), 0.78 * size, 0.016 * size, 2)
    if size > 1.2:
        branch(B + Vector((0, 0.02, 0)), Vector((-0.20, 0.05, 1)), 0.88 * size, 0.017 * size, 2)
    L.mesh('leaves', V, F, leafm, None, attr=R, subsurf=1)


def evening():
    """해가 진 뒤: 창밖은 푸르고, 선반과 벽감, 유주 책상의 등이 켜진다.
    작은 모형(--mini)은 천장과 앞이 트여 있어, 달빛과 창빛과 앞빛이 낮(lights_mini)과 같은 자리에서 온다. 창밖은 비워 두어 앱의 어두운 바탕이 비친다"""
    far = '--mini' in A
    w = bpy.data.worlds.new('W')
    L.scene().world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = L.lin(opt('--sky', '#3A4A6E'))
    bg.inputs[1].default_value = float(opt('--fill', '0.19'))
    warm = (1.0, 0.70, 0.40)
    L.lamp('moon', 'SUN', float(opt('--sun', '0.55')), (0.46, 0.60, 1.0), aim=(0.72, 0.30, -0.66) if far else (0.72, 0.17, -0.60), angle=math.radians(float(opt('--sunsoft', '2.6'))))
    L.lamp('win', 'AREA', float(opt('--win', '88')), (0.42, 0.58, 1.0), loc=(-8.2, -3.4, 4.6) if far else (-7.2, -1.4, 3.2), aim=(0.3, 0.2, 0.4), size=6.5, size_y=4.5).visible_glossy = not far
    L.lamp('soft', 'AREA', float(opt('--soft', '118')), (1.0, 0.76, 0.52), loc=(5.4, -9.6, 7.4) if far else (3.0, -7.6, 5.6), aim=(0.2, 0, 0.4), size=6.0 if far else 4.2).visible_glossy = False
    wash = float(opt('--wash', '46'))
    for k in range(3):                       # 선반 위로 떨어지는 등 셋. 벽에 둥근 빛 자락이 남는다
        x = SH.X0 + SH.W * (k + 0.5) / 3
        s = L.lamp(f'wash{k}', 'SPOT', wash, warm, loc=(x, WALL - 0.80, 3.20), aim=(x, WALL - 0.05, 1.42))
        s.data.spot_size, s.data.spot_blend, s.data.shadow_soft_size = math.radians(58), 0.85, 0.06
    nx, nz = -1.52, Z0 + 0.92
    L.lamp('nook', 'AREA', float(opt('--nook', '5.5')), warm, loc=(nx, WALL + 0.10, nz + 0.262), aim=(nx, WALL + 0.16, nz - 0.27), size=1.36, size_y=0.05)
    c = by('yuzu', 0.0, -0.53)
    b = L.lamp('desk', 'POINT', float(opt('--desk', '3.2')), (1.0, 0.68, 0.38), loc=(c[0] - 0.56, c[1] + 0.16, Z0 + 0.40 + 0.165))
    b.data.shadow_soft_size = 0.03


def lights():
    if EVE:
        return evening()
    w = bpy.data.worlds.new('W')
    L.scene().world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = L.lin(opt('--sky', '#C9D3E0'))
    bg.inputs[1].default_value = float(opt('--fill', '0.30'))
    L.lamp('sun', 'SUN', float(opt('--sun', '7.2')), (1.0, 0.83, 0.63), aim=(0.72, 0.17, -0.60), angle=math.radians(1.3))
    L.lamp('win', 'AREA', float(opt('--win', '420')), (0.86, 0.93, 1.0), loc=(-7.2, -1.4, 3.2), aim=(0.3, 0.2, 0.4), size=6.5, size_y=4.5)
    L.lamp('soft', 'AREA', float(opt('--soft', '260')), (1.0, 0.92, 0.82), loc=(3.4, -8.2, 5.6), aim=(0, 0, 0.5), size=5.0).visible_glossy = False     # 솔리오에 빛이 두 점 맺히지 않게 창빛만 비친다


AZ, EL, LENS, DIST, AIM = math.radians(8), math.radians(25), 58.4, 14.6, (0.04, 0.30, 0.66)
# 시점 시험: 값을 주면 그 카메라로 굽는다
if opt('--az'): AZ = math.radians(float(opt('--az')))
if opt('--el'): EL = math.radians(float(opt('--el')))
if opt('--lens'): LENS = float(opt('--lens'))
if opt('--dist'): DIST = float(opt('--dist'))
if opt('--aim'): AIM = tuple(float(v) for v in opt('--aim').split(','))


LENS0 = 58      # 카드 그림을 당겨 굽는 렌즈의 바탕


def make_camera():
    d = Vector((math.sin(AZ) * math.cos(EL), -math.cos(AZ) * math.cos(EL), math.sin(EL)))
    cam = L.camera(Vector(AIM) + d * DIST, AIM, LENS, fstop=float(opt('--fstop', '0.95')), focus=(0.1, -0.30, 0.55))
    cam.data.shift_y = 0.0006      # 위로는 제목이 얹힐 벽, 아래로는 이름표가 놓일 바닥을 남긴다
    return cam



# ───────────── 작은 사무실 모형: 창을 꽉 채우는 방 대신, 조용한 바탕 위에 놓인 한 덩어리
MX0, MX1, MY0 = -4.62, 5.10, -3.02         # 왼쪽 창 벽의 안쪽, 오른쪽 끝, 앞쪽 끝
MH = 2.86                                    # 벽의 높이(바닥에서)
MT = 0.20                                    # 벽의 두께
BASE = -0.34                                 # 받침 밑면


def build_mini():
    wall = L.plaster('wall', opt('--wall', '#CFC7BA'), var=0.035, scale=0.55, rough=0.86, spec=0.22, pores=False)
    if opt('--wood'):
        tones = tuple(opt('--wood').split(','))
        floor = ST.planks('planks', tones, wide=0.30, long=2.6, rough=0.42)
        stone = floor
    else:
        floor = L.plaster('floor', opt('--floor', '#C9C1B4'), var=0.045, scale=0.8, rough=0.52, spec=0.42)
        stone = L.plaster('stone', opt('--stone', '#DDD6CB'), scale=1.4)
    paint = L.mat('frame', '#F1EAE0', rough=0.5, spec=0.4)
    cutm = L.mat('cutface', opt('--cutface', '#F4EFE7'), rough=0.62, spec=0.35)        # 잘린 면과 받침
    X0, X1, Y0, Y1 = MX0 - MT, MX1, MY0, WALL + MT
    cx, cy = (X0 + X1) / 2, (Y0 + Y1) / 2
    L.rbox('base', (X1 - X0, Y1 - Y0, -BASE - 0.02), 0.07, cutm, None, (cx, cy, (BASE - 0.02) / 2), segments=8)
    L.rbox('floor', (MX1 - MX0 - 0.05, WALL - Y0 - 0.05, 0.04), 0.012, floor, None, ((MX0 + MX1 - 0.05) / 2, (Y0 + 0.05 + WALL) / 2, -0.02))
    depth = WALL - STEP + 0.02
    L.rbox('step', (MX1 - MX0 - 0.05, depth, Z0 + 0.1), 0.022, stone, None, ((MX0 + MX1 - 0.05) / 2, STEP + depth / 2, (Z0 - 0.1) / 2))
    back = L.rbox('back', (X1 - X0, MT, MH + 0.2), 0.02, wall, None, (cx, WALL + MT / 2, (MH - 0.2) / 2))
    back.modifiers.clear()
    nx, nw, nz, nh = -1.52, 1.50, Z0 + 0.92, 0.54       # 벽감. 벽이 얇으니 뒤에 얕은 상자를 덧댄다
    cut = L.rbox('cut', (nw, 0.90, nh), 0.03, None, None, (nx, WALL, nz))
    cut.hide_render = True
    bo = back.modifiers.new('n', 'BOOLEAN')
    bo.object, bo.operation, bo.solver = cut, 'DIFFERENCE', 'EXACT'
    bv = back.modifiers.new('b', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.026, 5, 'ANGLE'
    in_ = WALL + 0.25                                    # 앞면이 벽과 한 면에 놓이면 겹친 자리가 귀퉁이마다 금처럼 어둡게 보인다
    for nme, size, loc in (('nb', (nw + 0.2, 0.05, nh + 0.2), (nx, WALL + 0.42, nz)), ('nt', (nw + 0.2, 0.44, 0.05), (nx, in_, nz + nh / 2 + 0.028)),
                           ('nu', (nw + 0.2, 0.44, 0.05), (nx, in_, nz - nh / 2 - 0.028)), ('nl', (0.05, 0.44, nh + 0.1), (nx - nw / 2 - 0.028, in_, nz)),
                           ('nr', (0.05, 0.44, nh + 0.1), (nx + nw / 2 + 0.028, in_, nz))):
        L.rbox(nme, size, 0.004, wall, None, loc)
    # 벽 윗면의 잘린 자리: 밝은 테 한 줄
    L.rbox('cap_b', (X1 - X0, MT + 0.004, 0.035), 0.012, cutm, None, (cx, WALL + MT / 2, MH + 0.012))
    L.rbox('cap_l', (MT + 0.004, WALL - Y0 + 0.032, 0.033), 0.012, cutm, None, (MX0 - MT / 2, (WALL + Y0) / 2 + 0.014, MH + 0.012))      # 모서리에서는 뒷벽의 테 속으로 들어간다. 두 윗면이 한 면에 겹치면 그 자리만 어둡다
    # 왼쪽 창 벽: 낮은 턱과 창살. 앞쪽 끝까지 이어지고 끝에는 기둥이 선다
    wy0, wy1 = Y0, WALL
    X = MX0 - MT / 2
    post = 0.20
    L.rbox('sillw', (MT, wy1 - wy0, 0.62), 0.012, wall, None, (X, (wy0 + wy1) / 2, 0.31))
    L.rbox('sill_t', (MT + 0.13, wy1 - wy0 - post - 0.02, 0.05), 0.012, paint, None, (X + 0.065, (wy0 + post + wy1) / 2, 0.645))
    L.rbox('lint', (MT, wy1 - wy0, 0.20), 0.012, wall, None, (X, (wy0 + wy1) / 2, MH - 0.10))
    n = 6
    for k in range(n + 1):
        y = wy0 + 0.10 + (wy1 - wy0 - 0.20) * k / n
        w = 0.20 if k in (0, n) else 0.13 if k % 2 == 0 else 0.055
        if k in (0, n):
            L.rbox(f'mul{k}', (MT + 0.001, post + 0.001, MH + 0.001), 0.012, wall, None, (X, wy0 + post / 2 if k == 0 else wy1 - post / 2, MH / 2))
        else:
            L.rbox(f'mul{k}', (0.11, w, MH - 0.62), 0.012, paint, None, (X, y, (0.62 + MH) / 2 - 0.02))
    for k, z in enumerate((1.36, 2.02)):
        L.rbox(f'tran{k}', (0.075, wy1 - wy0, 0.050), 0.010, paint, None, (X, (wy0 + wy1) / 2, z))
    SH.board(WALL)
    cream = L.mat('cream', '#EFE7DA', rough=0.42, spec=0.45, coat=0.18, coat_rough=0.25)
    sage = L.mat('sage', '#93A287', rough=0.5, spec=0.4, coat=0.12)
    clay = L.mat('clay', '#B5714F', rough=0.72, spec=0.3)
    by_, bz = WALL + 0.20, nz - nh / 2
    sp = FR.smooth_prof
    V1 = [(0.052, 0.44), (0.044, 0.40), (0.040, 0.34), (0.072, 0.27), (0.118, 0.18), (0.122, 0.09), (0.086, 0.01), (0.07, 0.0)]
    V2 = [(0.085, 0.215), (0.078, 0.205), (0.112, 0.16), (0.135, 0.10), (0.118, 0.03), (0.075, 0.0)]
    V3 = [(0.032, 0.30), (0.026, 0.27), (0.026, 0.20), (0.056, 0.14), (0.070, 0.07), (0.050, 0.0)]
    L.lathe('vase1', sp(V1, 30), cream, None, (nx - 0.50, by_, bz), seg=72).scale = (1.15,) * 3
    L.lathe('vase2', sp(V2, 24), clay, None, (nx - 0.13, by_ + 0.03, bz), seg=72).scale = (1.15,) * 3
    L.lathe('vase3', sp(V3, 24), sage, None, (nx + 0.18, by_ - 0.02, bz), seg=72).scale = (1.15,) * 3
    books('nbook', (nx + 0.54, by_, bz), ((0.32, '#D9CDB9', 3), (0.29, '#6E7F6C', -5), (0.27, '#C08457', 2)))
    cx, cy, cw, ch = 4.38, WALL - 0.30, 1.16, 0.80
    L.rbox('cab', (cw, 0.52, ch), 0.016, L.oak('X'), None, (cx, cy, Z0 + ch / 2 + 0.06))
    for k in range(3):
        L.rbox(f'cab_d{k}', (cw - 0.08, 0.02, ch / 3 - 0.035), 0.008, L.oak('X'), None, (cx, cy - 0.262, Z0 + 0.06 + ch / 3 * (k + 0.5)))
        L.ball(f'cab_k{k}', 0.020, L.mat('brass', '#D2AC62', rough=0.28, metal=1.0), None, (cx, cy - 0.285, Z0 + 0.06 + ch / 3 * (k + 0.5)))
    top = Z0 + 0.06 + ch
    for i, (w, h, c) in enumerate(((0.050, 0.31, '#7C8B78'), (0.062, 0.34, '#E6DAC6'), (0.044, 0.29, '#B5714F'), (0.056, 0.33, '#D9B25A'), (0.050, 0.30, '#44506B'))):
        L.rbox(f'sbook{i}', (w, 0.21, h), 0.006, L.mat('sbook' + c, c, rough=0.75), None, (cx + 0.06 + 0.062 * i, cy, top + h / 2))
    L.lathe('spot', sp([(0.118, 0.20), (0.108, 0.196), (0.116, 0.15), (0.104, 0.05), (0.088, 0.0)], 20), clay, None, (cx - 0.36, cy - 0.06, top), seg=72)
    trailing((cx - 0.36, cy - 0.07, top + 0.18))
    rug()
    L.lathe('pot', sp([(0.300, 0.52), (0.284, 0.512), (0.306, 0.43), (0.300, 0.22), (0.246, 0.03), (0.220, 0.0)], 28), cream, None, (-3.98, 1.86, Z0), seg=96)
    L.cyl('soil', 0.28, 0.02, L.mat('soil', '#4A3A2E', rough=1), None, (-3.98, 1.86, Z0 + 0.47))
    tree((-3.98, 1.86, Z0 + 0.47), 1.30)
    # 그림자만 받는 바탕
    g = L.mesh('ground', [(-40, -40, BASE - 0.03), (40, -40, BASE - 0.03), (40, 40, BASE - 0.03), (-40, 40, BASE - 0.03)], [(0, 1, 2, 3)], L.mat('ground', '#FFFFFF', rough=0.9), None, smooth=False)
    g.is_shadow_catcher = True
    g.hide_render = '--noground' in A


def lights_mini():
    if EVE:
        return evening()
    w = bpy.data.worlds.new('W')
    L.scene().world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = L.lin(opt('--sky', '#DDE3EA'))
    bg.inputs[1].default_value = float(opt('--fill', '0.62'))
    L.lamp('sun', 'SUN', float(opt('--sun', '4.6')), (1.0, 0.86, 0.68), aim=(0.72, 0.30, -0.66), angle=math.radians(float(opt('--sunsoft', '2.4'))))
    L.lamp('win', 'AREA', float(opt('--win', '300')), (0.90, 0.95, 1.0), loc=(-8.2, -3.4, 4.6), aim=(0.3, 0.2, 0.4), size=6.5, size_y=4.5).visible_glossy = False
    L.lamp('soft', 'AREA', float(opt('--soft', '420')), (1.0, 0.95, 0.88), loc=(5.4, -9.6, 7.4), aim=(0, 0, 0.5), size=6.0).visible_glossy = False

# ───────────── 가구
def legs(name, w, d, h, r, m, c, z):
    for sx in (-1, 1):
        for sy in (-1, 1):
            L.cyl(f'{name}_leg{sx}{sy}', r, h, m, None, (c[0] + sx * (w / 2 - 0.07), c[1] + sy * (d / 2 - 0.07), z + h / 2), bevel=0.006, r2=r * 1.15)


def table(name, w, d, h, c, z, th=0.045):
    oak = L.oak('X')
    L.rbox(name + '_top', (w, d, th), 0.016, oak, None, (c[0], c[1], z + h - th / 2))
    legs(name, w, d, h - th, 0.024, L.oak('Z'), c, z)
    L.rbox(name + '_rail', (w - 0.16, d - 0.14, 0.05), 0.008, oak, None, (c[0], c[1], z + h - th - 0.025))


def envelope(name, parent=None, loc=(0, 0, 0), rot=0.0, seal='#DD6B58'):
    g = L.empty(name, loc, parent, rot=(0, 0, rot))
    paper = L.mat('envelope', '#F6F0E4', rough=0.8, spec=0.25)
    fold = L.mat('envelope_fold', '#E6DCCA', rough=0.85, spec=0.2)
    L.rbox(name + '_b', (0.25, 0.172, 0.012), 0.004, paper, g)
    L.mesh(name + '_f', [(-0.119, 0.080, 0.0065), (0.119, 0.080, 0.0065), (0, -0.012, 0.0085)], [(0, 2, 1)], fold, g, smooth=False)
    L.cyl(name + '_s', 0.017, 0.006, L.mat('seal' + seal, seal, rough=0.45, coat=0.3), g, (0, -0.004, 0.010), bevel=0.002, seg=32)
    return g


def props(which):
    """자리마다 가구와 소품. 움직일 것은 P[이름]에 담는다."""
    P = {}
    cream = L.mat('cream', '#EFE7DA', rough=0.42, spec=0.45, coat=0.18, coat_rough=0.25)
    sage = L.mat('sage', '#A9B39B', rough=0.55, spec=0.4, coat=0.08)
    ink = L.mat('ink', '#24262B', rough=0.45, spec=0.45)
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    paper = L.mat('paper', '#F7F1E5', rough=0.85, spec=0.25)
    if 'mongle' in which:
        c, h = by('mongle', 0.92, 0.03), 0.40
        z = Z0 + h
        table('mtable', 0.92, 0.64, h, c, Z0)
        for i in range(4):
            envelope(f'pile{i}', None, (c[0] - 0.27 + 0.006 * (i % 2), c[1] - 0.14, z + 0.007 + 0.0135 * i), math.radians((4, -5, 2, -2)[i]))
        P['letter'] = envelope('letter', None, (c[0] - 0.27, c[1] - 0.14, z + 0.06), math.radians(-2))
        P['letter_from'] = Vector((c[0] - 0.27, c[1] - 0.14, z + 0.06))
        # 우편함: 둥근 지붕, 앞의 넣는 틈, 산호색 깃발
        bx = Vector((c[0] + 0.26, c[1] + 0.06, z))
        sec = [(0.150, 0.0), (0.150, 0.185)] + [(0.150 * math.cos(a), 0.185 + 0.135 * math.sin(a)) for a in np.linspace(0.12, math.pi - 0.12, 22)] + [(-0.150, 0.185), (-0.150, 0.0)]
        n_ = len(sec)
        V = [(x, y, zz) for y in (-0.15, 0.15) for x, zz in sec]
        F = [tuple(range(n_)), tuple(reversed(range(n_, 2 * n_)))] + [(i, i + n_, (i + 1) % n_ + n_, (i + 1) % n_) for i in range(n_)]
        mb = L.mesh('mailbox', V, F, cream, None, bx)
        bv = mb.modifiers.new('b', 'BEVEL')
        bv.width, bv.segments, bv.limit_method, bv.angle_limit = 0.016, 5, 'ANGLE', math.radians(50)
        mb.modifiers.new('wn', 'WEIGHTED_NORMAL')
        L.rbox('mailslot', (0.215, 0.02, 0.030), 0.009, ink, None, bx + Vector((0, -0.146, 0.185)))
        L.rbox('maillip', (0.245, 0.022, 0.012), 0.005, brass, None, bx + Vector((0, -0.155, 0.164)))
        flag = L.mat('flag', '#DD6B58', rough=0.45, coat=0.2)
        L.cyl('flagpole', 0.0075, 0.20, brass, None, bx + Vector((0.162, 0.02, 0.215)), bevel=0.002, seg=20)
        L.rbox('flag', (0.010, 0.095, 0.062), 0.004, flag, None, bx + Vector((0.163, 0.062, 0.285)))
        P['letter_to'] = bx + Vector((0, -0.31, 0.188))
        # 전화
        ph = L.empty('phone', (c[0] - 0.06, c[1] + 0.15, z), None, rot=(0, 0, math.radians(-10)))
        L.clay('phone_b', [('ball', (0, 0, 0.035), (0.125, 0.105, 0.040)), ('ball', (0, 0.015, 0.075), (0.075, 0.062, 0.042))], 0.006, 6, sage, ph)
        L.cyl('phone_d', 0.045, 0.010, cream, ph, (0, -0.052, 0.079), rot=(math.radians(38), 0, 0), bevel=0.003)
        hs = P['handset'] = L.empty('handset', (0, 0.018, 0.128), ph)
        L.clay('handset_m', [('chain', [(-0.098, 0, -0.012), (-0.06, 0, 0.010), (0, 0, 0.018), (0.06, 0, 0.010), (0.098, 0, -0.012)], [0.027, 0.019, 0.017, 0.019, 0.027]),
                             ('ball', (-0.104, 0, -0.016), (0.034, 0.034, 0.022)), ('ball', (0.104, 0, -0.016), (0.034, 0.034, 0.022))], 0.005, 4, sage, hs)
    if 'yuzu' in which:
        c, h = by('yuzu', 0.0, -0.53), 0.40
        z = Z0 + h
        table('ytable', 1.28, 0.56, h, c, Z0)
        L.lathe('ystool', FR.smooth_prof([(0.235, 0.158), (0.262, 0.150), (0.270, 0.130), (0.262, 0.100), (0.205, 0.050), (0.215, 0.006), (0.200, 0.0)], 24), L.oak('Z'), None, (c[0], c[1] + 0.53, Z0), seg=72)
        lc = Vector((c[0], c[1] + 0.06, z))
        L.rbox('ledger_c', (0.60, 0.40, 0.016), 0.006, L.mat('ledger', '#5E6B58', rough=0.6), None, lc + Vector((0, 0, 0.008)))
        lines = L.mat('rule', '#B9AE9B', rough=0.9)
        for s in (-1, 1):
            V, F = [], []
            for i in range(13):
                u = i / 12
                x = s * 0.272 * u
                zz = 0.016 + 0.034 * math.sin(math.pi * min(1, u * 1.02 + 0.02)) ** 0.8 * (1 - 0.55 * u)
                for y in (-0.178, 0.178):
                    V.append((x, y, zz))
            for i in range(12):
                a = 2 * i
                F.append((a, a + 2, a + 3, a + 1) if s < 0 else (a, a + 1, a + 3, a + 2))
            pg = L.mesh(f'page{s}', V, F, paper, None, lc, subsurf=1)
            so = pg.modifiers.new('s', 'SOLIDIFY')
            so.thickness = 0.010
            so.offset = -1
            for k in range(7):
                y = 0.128 - 0.040 * k
                zz = lambda u: 0.016 + 0.034 * math.sin(math.pi * min(1, u * 1.02 + 0.02)) ** 0.8 * (1 - 0.55 * u) + 0.0012
                w1 = (0.86, 0.80, 0.88, 0.62, 0.84, 0.74, 0.5)[k if s > 0 else 6 - k]
                us = np.linspace(0.16, w1, 12)
                VV = [(s * 0.272 * u, y + e, zz(u)) for u in us for e in (-0.0026, 0.0026)]
                L.mesh(f'rule{s}{k}', VV, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) if s < 0 else (2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(11)], lines, None, lc)
        # 넘어가는 종이 한 장
        N = 17
        V = [(0.262 * i / (N - 1), y, 0.05) for i in range(N) for y in (-0.172, 0.172)]
        F = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(N - 1)]
        leaf = P['leaf'] = L.mesh('leafpage', V, F, paper, None, lc)
        so = leaf.modifiers.new('s', 'SOLIDIFY')
        so.thickness = 0.0022
        P['leaf_n'] = N
        # 동전 탑
        for i, (x, y, n) in enumerate(((0.43, -0.11, 7), (0.52, 0.01, 4), (0.42, 0.08, 2))):
            for k in range(n):
                a = k * 2.4 + i
                L.cyl(f'coin{i}_{k}', 0.047, 0.0135, brass, None, (c[0] + x + 0.002 * math.cos(a), c[1] + y + 0.002 * math.sin(a), z + 0.007 + 0.0142 * k), bevel=0.003, seg=48)
        # 작은 등: 낮에는 크림색 갓이고 저녁에는 켜진다. 서재의 갓은 초록 유리라 초록으로 비친다
        g = L.empty('dlamp', (c[0] - 0.56, c[1] + 0.16, z))
        L.cyl('dlamp_b', 0.050, 0.013, brass, g, (0, 0, 0.0065), bevel=0.004, seg=56)
        L.cyl('dlamp_p', 0.0068, 0.17, brass, g, (0, 0, 0.09), seg=28)
        L.lathe('dlamp_s', FR.smooth_prof([(0.012, 0.252), (0.046, 0.246), (0.078, 0.226), (0.096, 0.196), (0.100, 0.172), (0.095, 0.170)], 26),
                L.mat('opal', '#F5ECDC', rough=0.38, spec=0.45, coat=0.15, emit='#3FA86C' if ROOM == 'walnut' else '#FFC27C', estr=(1.4 if ROOM == 'walnut' else 2.6) if EVE else 0.0), g, seg=80, cap=False).modifiers.new('s', 'SOLIDIFY').thickness = 0.004
        # 연필꽂이
        L.lathe('cup', [(0.050, 0.125), (0.045, 0.122), (0.047, 0.06), (0.044, 0.004), (0.036, 0.0)], L.mat('clay', '#B98468', rough=0.75, spec=0.3), None, (c[0] - 0.40, c[1] - 0.05, z), seg=48)
        for i, (dx, dy, col) in enumerate(((0.16, 0.08, '#3F5A70'), (-0.14, 0.10, '#D9B04C'), (0.02, -0.16, '#E9E0D0'))):
            L.cyl(f'pen{i}', 0.0085, 0.22, L.mat('pen' + col, col, rough=0.5), None, (c[0] - 0.40 + dx * 0.10, c[1] - 0.05 + dy * 0.10, z + 0.135), rot=(-dy, dx, 0), seg=20)
    if 'moru' in which:
        oak, oakz = L.oak('X'), L.oak('Z')
        g = L.empty('easel', (*by('moru', 0.65, -0.81), Z0), None, rot=(0, 0, math.radians(-24)))
        lean = math.radians(-13)
        for s in (-1, 1):
            L.rbox(f'easel_l{s}', (0.040, 0.030, 0.98), 0.009, oakz, g, (s * 0.20, 0.045, 0.485), rot=(lean, math.radians(-s * 5), 0))
        L.rbox('easel_b', (0.036, 0.028, 0.92), 0.009, oakz, g, (0, 0.27, 0.44), rot=(math.radians(17), 0, 0))
        L.rbox('easel_s', (0.74, 0.085, 0.032), 0.010, oak, g, (0, -0.035, 0.20))
        cv = L.empty('canvas', (0, -0.028, 0.222), g, rot=(lean, 0, 0))
        L.rbox('canvas_b', (0.70, 0.030, 0.62), 0.006, L.mat('linen', '#F3ECDF', rough=0.9, spec=0.2), cv, (0, 0, 0.31))
        paint = lambda nme, col: L.mat('paint_' + nme, col, rough=0.5, spec=0.45, coat=0.2, coat_rough=0.3)
        plane = lambda x, z_: (Vector((x, -0.0165, z_)), Vector((0, -1, 0)))
        L.patch('art_sun', L.shift(L.oval(0.235, 0.235, 48), -0.130, 0.420), plane, paint('sun', '#E27C62'), cv, lift=0.003)
        hill = [(0.30 - 0.6 * k / 24, 0.075 + 0.11 * math.sin(math.pi * k / 24) ** 1.2 + 0.03 * math.sin(k * 0.4)) for k in range(25)]
        L.patch('art_hill', [(-0.30, 0.045), (0.30, 0.045)] + hill, lambda x, z_: (Vector((x, -0.0168, z_)), Vector((0, -1, 0))), paint('hill', '#4A4A78'), cv, lift=0.002)
        for i, (x0, x1, zz, col) in enumerate(((0.045, 0.285, 0.50, '#DDB555'), (0.085, 0.285, 0.425, '#8FA98E'), (0.055, 0.285, 0.35, '#E8A98F'))):
            arc = [(x0 + (x1 - x0) * u, zz + 0.006 * math.sin(6 * u + i)) for u in np.linspace(0, 1, 15)]
            L.strip(f'art_stroke{i}', arc, 0.024, plane, paint('s%d' % i, col), cv, lift=0.005, taper=0.1)
        # 일하는 동안 톡톡 찍히는 점 셋과 작은 붓
        P['canvas'], P['dabs'], P['dabm'] = cv, [], []
        flat = lambda x, z_: (Vector((x, 0, z_)), Vector((0, -1, 0)))
        for i, (x, zz, col) in enumerate(((-0.265, 0.262, '#DDB555'), (-0.195, 0.232, '#E27C62'), (-0.120, 0.258, '#DDB555'))):
            e = L.empty(f'dab{i}', (x, -0.0165, zz), cv)
            L.patch(f'dab{i}p', L.oval(0.050, 0.050, 32), flat, paint('dab' + col, col), e, lift=0.003)
            P['dabs'].append(e)
        br = P['mbrush'] = L.empty('mbrush', (0, 0, 0), None)      # 손이 쥔 자리가 원점, 붓끝이 +z
        L.cyl('mbrush_w', 0.0125, 0.46, L.mat('brushwood', '#B9784A', rough=0.4, coat=0.3), br, (0, 0, 0.130), seg=24, r2=0.0165)
        L.cyl('mbrush_m', 0.0180, 0.060, brass, br, (0, 0, 0.385), seg=24, r2=0.0190)
        L.cyl('mbrush_t', 0.0225, 0.075, L.mat('brushtip', '#E27C62', rough=0.6), br, (0, 0, 0.450), seg=24, r2=0.005)
        P['mbrush_len'] = 0.486
    if 'noya' in which:
        oak = L.oak('X')
        # 벽의 알림판: 카드마다 핀 하나, 핀을 축으로 살랑인다
        b = L.empty('board', (SPOT['noya'][0] - 0.10, WALL - 0.02, Z0 + 1.22), None)
        L.rbox('board_f', (1.10, 0.045, 0.66), 0.012, oak, b)
        L.rbox('board_c', (1.03, 0.030, 0.59), 0.006, L.wool('boardfelt', '#B9B2A5', light='#C9C2B6', dark='#A79F92', scale=30), b, (0, -0.014, 0))
        P['cards'] = []
        for i, (x, zz, w, hh, col, r) in enumerate(((-0.35, 0.20, 0.25, 0.32, '#E58B74', -3), (-0.04, 0.22, 0.28, 0.22, '#F4ECDD', 2), (-0.03, -0.06, 0.24, 0.18, '#8FA3B5', -2), (0.31, 0.21, 0.27, 0.36, '#DDB968', 3))):
            pin = L.empty(f'pin{i}', (x, -0.036, zz), b, rot=(0, math.radians(r), 0))
            L.rbox(f'card{i}', (w, 0.006, hh), 0.002, L.mat('card' + col, col, rough=0.8, spec=0.25), pin, (0, -0.004, -hh / 2 + 0.03))
            lite = L.mat('cardink', '#FBF6EC', rough=0.85) if i != 1 else L.mat('cardink2', '#C9BBA4', rough=0.85)
            if i in (0, 3):
                L.patch(f'card{i}d', L.shift(L.oval(0.105, 0.105), 0, -hh / 2 + 0.065), lambda x_, z_: (Vector((x_, -0.0078, z_)), Vector((0, -1, 0))), lite, pin)
            for k in range(2):
                L.rbox(f'card{i}t{k}', (w * (0.62, 0.42)[k], 0.002, 0.016), 0.001, lite, pin, (-w * (0.08, 0.18)[k], -0.0078, -hh + (0.095, 0.062)[k]))
            L.ball(f'pin{i}b', 0.014, brass, pin, (0, -0.014, 0.0))
            P['cards'].append((pin, math.radians(r)))
    if 'bito' in which:
        c, h = by('bito', 0.02, -0.65), 0.33
        oak = L.oak('X')
        L.rbox('plan_top', (1.36, 0.66, 0.055), 0.020, oak, None, (c[0], c[1], h - 0.0275))
        legs('plan', 1.36, 0.66, h - 0.055, 0.026, L.oak('Z'), c, 0)
        L.rbox('plan_glass', (1.18, 0.50, 0.012), 0.030, L.mat('planglass', '#0D1013', rough=0.16, spec=0.5, coat=0.4, coat_rough=0.06), None, (c[0], c[1], h + 0.003))
        P['bars'], P['barm'] = [], []
        cols = ('#2FA6F0', '#F2805A', '#5CC3A6', '#EDB23C')
        for i, (x0, wd) in enumerate(((-0.50, 0.46), (-0.24, 0.50), (0.02, 0.36), (0.14, 0.38))):
            m = L.mat(f'bar{i}', '#20262B', rough=0.4, emit=cols[i], estr=0.0)
            e = L.empty(f'bar{i}', (c[0] + x0, c[1] + 0.165 - 0.108 * i, h + 0.0105), None)
            L.rbox(f'bar{i}m', (wd, 0.052, 0.005), 0.020, m, e, (wd / 2, 0, 0))
            P['bars'].append(e)
            P['barm'].append(m)
        g = L.glow('plangrid', '#4A6A80', 0.0)
        P['gridm'] = g
        for k in range(5):
            L.rbox(f'grid{k}', (0.0022, 0.42, 0.002), 0.0008, g, None, (c[0] - 0.46 + 0.23 * k, c[1], h + 0.0098))
    if 'solio' in which:
        c, h = by('solio', 0.04, -0.50), 0.20
        L.rbox('bench', (1.50, 0.40, 0.055), 0.020, L.oak('X'), None, (c[0], c[1], h - 0.0275))
        for s in (-1, 1):
            L.rbox(f'bench_l{s}', (0.06, 0.32, h - 0.055), 0.014, L.oak('Z'), None, (c[0] + s * 0.60, c[1], (h - 0.055) / 2))
        P['led'] = []
        for i in range(4):
            x = c[0] - 0.525 + 0.35 * i
            L.rbox(f'tile{i}', (0.275, 0.285, 0.040), 0.016, cream, None, (x, c[1], h + 0.020))
            m = L.mat(f'tileled{i}', '#D8CDBA', rough=0.35, coat=0.3, emit='#FF8418', estr=0.0)
            L.cyl(f'tileled{i}', 0.036, 0.006, m, None, (x, c[1] + 0.065, h + 0.0425), bevel=0.002, seg=40)
            for k in range(2):
                L.rbox(f'tiler{i}{k}', ((0.165, 0.11)[k], 0.013, 0.003), 0.001, L.mat('tileink', '#C3B8A6', rough=0.9), None, (x - (0.0, 0.0275)[k], c[1] - 0.035 - 0.042 * k, h + 0.0410))
            P['led'].append(m)
    return P


TR = tuple(float(v) for v in opt('--trayat', '0.10,-2.00').split(','))


def tray(n):
    """오늘 목록: 돌 받침 위 참나무 쟁반, 끝난 일이 카드로 쌓인다."""
    L.rbox('tray_p', (1.06, 0.74, 0.10), 0.018, L.plaster('stone', '#D9D2C5', scale=1.4), None, (*TR, 0.05))
    L.rbox('tray_b', (0.88, 0.58, 0.026), 0.012, L.oak('X'), None, (*TR, 0.113))
    for s in (-1, 1):
        L.rbox(f'tray_x{s}', (0.88, 0.030, 0.062), 0.011, L.oak('X'), None, (TR[0], TR[1] + s * 0.275, 0.131))
        L.rbox(f'tray_y{s}', (0.030, 0.58, 0.062), 0.011, L.oak('Y'), None, (TR[0] + s * 0.425, TR[1], 0.131))
    stack(n)


def stack(n, top=None):
    for i in range(n):
        g = L.empty(f'done{i}', (TR[0] + (0.012, -0.016, 0.010, -0.006, 0.018, -0.010)[i % 6], TR[1] + (0.004, 0.010, -0.008, 0.006, -0.004, 0.008)[i % 6], 0.134 + 0.0165 * i), None,
                    rot=(0, 0, math.radians((-4, 5, -2, 7, -6, 3)[i % 6])))
        done_card(g, i, top if i == n - 1 else None)


TINT = dict(mongle='#DD6B58', yuzu='#E0B94A', moru='#A78FDB', noya='#4A4674', bito='#74B4D4', solio='#1B1B1E')


def done_card(g, i, col=None):
    col = col or list(TINT.values())[(i * 5) % 6]
    L.rbox(f'dc{i}', (0.56, 0.36, 0.014), 0.005, L.mat('paper', '#F7F1E5', rough=0.85, spec=0.25), g)
    L.cyl(f'dcd{i}', 0.044, 0.004, L.mat('tint' + col, col, rough=0.6), g, (-0.195, 0.09, 0.008), bevel=0.001, seg=40)
    for k, (w, y) in enumerate(((0.30, 0.105), (0.20, 0.065), (0.46, -0.03), (0.38, -0.085))):
        L.rbox(f'dct{i}{k}', (w, 0.018, 0.003), 0.001, L.mat('cardline', '#D3C7B3' if k > 1 else '#A99C87', rough=0.9) if k > 1 else L.mat('cardline1', '#A99C87', rough=0.9), g,
               ((-0.12 + w / 2) if k < 2 else (-0.235 + w / 2), y, 0.0078))



# ───────────── 가게 책(사업계획서): 여섯 친구가 함께 읽는다
BK = tuple(float(v) for v in opt('--bookat', '0.06,-1.36').split(','))
BOOK_H = 0.27


def shop_book(full=6):
    """full: 채워진 장의 수(0~6). 채워진 장만 색 꼬리표가 나온다"""
    x, y = BK
    oak = L.oak('X')
    k = float(opt('--bookbig', '1.42'))
    turn, tilt = math.radians(float(opt('--bookturn', '18'))), math.radians(float(opt('--booktilt', '17')))
    st = L.empty('bookstand', (x, y, 0), None, rot=(0, 0, turn))
    L.cyl('bk_top', 0.60, 0.044, oak, st, (0, 0, BOOK_H - 0.022), bevel=0.015, seg=160)
    L.cyl('bk_leg', 0.105, BOOK_H - 0.044, L.oak('Z'), st, (0, 0, (BOOK_H - 0.044) / 2), bevel=0.004, seg=64, r2=0.085)
    L.cyl('bk_foot', 0.310, 0.024, L.oak('X'), st, (0, 0, 0.012), bevel=0.009, seg=96)
    # 독서대: 뒤가 들린 얇은 판과 앞턱
    rise = 0.33 * k * math.sin(tilt)
    sl = L.empty('bookslope', (0, 0, BOOK_H + 0.012 + rise * 0.72), st, rot=(tilt, 0, 0))
    L.rbox('bk_rest', (0.62 * k, 0.40 * k, 0.018), 0.006, oak, sl, (0, 0, -0.010))
    L.rbox('bk_lip', (0.62 * k, 0.020, 0.034), 0.006, oak, sl, (0, -0.262 * k, 0.004))
    L.rbox('bk_prop', (0.30 * k, 0.018, rise * 1.25), 0.005, oak, st, (0, 0.150 * k, BOOK_H + rise * 0.55), rot=(math.radians(-10), 0, 0))
    g = L.empty('shopbook', (0, 0.004, 0.0), sl)
    g.scale = (k, k, k)
    L.rbox('bk_cover', (0.700, 0.470, 0.016), 0.006, L.mat('bkcover', '#1B1B1E', rough=0.55, spec=0.4), g, (0, 0, 0.008))
    page = L.mat('bkpage', '#FBF7EE', rough=0.86, spec=0.22)
    edge = L.mat('bkedge', '#E9E1D2', rough=0.9)
    lines = L.mat('bkline', '#BDB3A2', rough=0.9)
    head = L.mat('bkhead', '#3A3833', rough=0.85)
    prof = lambda u: 0.018 + 0.052 * math.sin(math.pi * min(1, u * 0.98 + 0.03)) ** 0.75 * (1 - 0.42 * u)
    for s in (-1, 1):
        N = 21
        V, F = [], []
        for i in range(N):
            u = i / (N - 1)
            for yy in (-0.212, 0.212):
                V.append((s * 0.328 * u, yy, prof(u)))
        for i in range(N - 1):
            a = 2 * i
            F.append((a, a + 2, a + 3, a + 1) if s < 0 else (a, a + 1, a + 3, a + 2))
        pg = L.mesh(f'bk_page{s}', V, F, page, g, subsurf=1)
        so = pg.modifiers.new('s', 'SOLIDIFY')
        so.thickness, so.offset = 0.034, -1
        for k, (w1, m, hh) in enumerate((((0.52, head, 0.0062), (0.86, lines, 0.0026), (0.80, lines, 0.0026), (0.88, lines, 0.0026), (0.62, lines, 0.0026), (0.84, lines, 0.0026), (0.70, lines, 0.0026)) if s < 0 else
                                         ((0.90, lines, 0.0026), (0.84, lines, 0.0026), (0.66, lines, 0.0026), (0.0, lines, 0.0026), (0.0, lines, 0.0026), (0.88, lines, 0.0026), (0.58, lines, 0.0026)))):
            if not w1:
                continue
            yy = 0.150 - 0.048 * k
            a, b = (0.14, w1) if s > 0 else (1.04 - w1, 0.90)
            us = np.linspace(a, b, 14)
            VV = [(s * 0.328 * u, yy + e, prof(u) + 0.0016) for u in us for e in (-hh, hh)]
            L.mesh(f'bk_rule{s}{k}', VV, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) if s < 0 else (2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(13)], m, g)
        if s > 0:        # 오른쪽 쪽의 작은 그림 하나: 가게
            us = lambda x_: x_ / 0.328
            quad = lambda nme, x0, x1, y0, y1, m: L.mesh(nme, [(x0, y0, prof(us(x0)) + 0.0018), (x1, y0, prof(us(x1)) + 0.0018), (x1, y1, prof(us(x1)) + 0.0018), (x0, y1, prof(us(x0)) + 0.0018)], [(0, 1, 2, 3)], m, g, smooth=False)
            quad('bk_shop', 0.085, 0.215, -0.052, 0.012, L.mat('bkshop', '#F0C24A', rough=0.7))
            quad('bk_roof', 0.075, 0.225, 0.012, 0.032, L.mat('bkroof', '#DD6B58', rough=0.7))
            quad('bk_door', 0.137, 0.163, -0.052, -0.010, L.mat('bkdoor', '#3A3833', rough=0.7))
    # 색 꼬리표 여섯: 오른쪽 가장자리에 차례로
    for i, c in enumerate(('mongle', 'yuzu', 'noya', 'moru', 'bito', 'solio')):
        if i >= full:
            break
        L.rbox(f'bk_tab{i}', (0.078, 0.056, 0.0050), 0.002, L.mat('tint' + TINT[c], TINT[c], rough=0.6), g, (0.352, 0.172 - 0.069 * i, 0.024 + 0.0012 * (5 - i)))
    # 읽던 자리 끈
    L.tube('bk_ribbon', [(0.004, 0.215, 0.052), (0.006, 0.10, 0.046), (0.010, -0.10, 0.044), (0.016, -0.225, 0.040), (0.026, -0.262, 0.010), (0.034, -0.300, 0.004)], 0.0052, L.mat('bkribbon', '#FED027', rough=0.6), g, res=4)


# ───────────── 건네는 바구니: 사장님이 무엇이든 놓으면 맡을 친구가 가져간다
IN = tuple(float(v) for v in opt('--inat', '3.55,-1.92').split(','))


def in_basket():
    """얇은 펠트로 접은 낮은 상자. 안에 종이 두 장과 사진 한 장이 비스듬히 놓인다"""
    g = L.empty('inbox', (*IN, 0), None, rot=(0, 0, math.radians(float(opt('--inturn', '20')))))
    felt = L.wool('infelt', '#C9C5BE', light='#D9D5CE', dark='#B3AEA6', scale=26)
    w, d, h, t = 0.98, 0.72, 0.17, 0.030
    L.rbox('in_b', (w, d, 0.026), 0.010, felt, g, (0, 0, 0.013))
    for s in (-1, 1):
        L.rbox(f'in_x{s}', (w, t, h), 0.012, felt, g, (0, s * (d - t) / 2, h / 2), rot=(math.radians(-s * 5), 0, 0))
        L.rbox(f'in_y{s}', (t, d, h), 0.012, felt, g, (s * (w - t) / 2, 0, h / 2), rot=(0, math.radians(s * 5), 0))
        strap = L.mat('instrap', '#1B1B1E', rough=0.55, spec=0.4)
        L.rbox(f'in_h{s}', (0.012, 0.20, 0.034), 0.005, strap, g, (s * (w / 2 + 0.008), 0, h * 0.70), rot=(0, math.radians(s * 5), 0))
    if '--inempty' not in A:
        paper = L.mat('inpaper', '#F6F3EC', rough=0.85, spec=0.2)
        ink = L.mat('inink', '#B9B4AA', rough=0.9)
        tone = L.mat('inphoto', '#DD8F6E', rough=0.55, spec=0.4)
        for i, (px_, py_, pz, yaw, tip) in enumerate(((-0.10, 0.04, 0.060, 10, 13), (0.06, -0.02, 0.095, -8, 17))):
            e = L.empty(f'inp{i}', (px_, py_, pz), g, rot=(math.radians(tip), 0, math.radians(yaw)))
            L.rbox(f'inp_b{i}', (0.46, 0.60, 0.006), 0.002, paper, e, (0, 0, 0))
            for k, ww in enumerate((0.20, 0.30, 0.26)):
                L.rbox(f'inp_l{i}{k}', (ww, 0.014, 0.0015), 0.0005, ink, e, (-0.17 + ww / 2, 0.20 - 0.055 * k, 0.0042))
        e = L.empty('inph', (0.19, -0.05, 0.125), g, rot=(math.radians(19), 0, math.radians(14)))
        L.rbox('inph_b', (0.30, 0.34, 0.007), 0.002, L.mat('inph_w', '#FFFFFF', rough=0.5), e, (0, 0, 0))
        L.rbox('inph_i', (0.25, 0.23, 0.0020), 0.0005, tone, e, (0, 0.030, 0.0046))
    return g


# ───────────── 움직임
def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def seg(t, a, b):
    return ease((t - a) / (b - a))


def bell(t, a, b):
    """a~b 사이에서 0에서 1로 갔다가 0으로."""
    if t <= a or t >= b:
        return 0.0
    return math.sin(math.pi * (t - a) / (b - a)) ** 2


def hop(t, a, b, h):
    """살짝 웅크렸다 뛰고 내려앉는다 → (높이, 세로 배율)."""
    u = (t - a) / (b - a)
    if u <= 0 or u >= 1:
        return 0.0, 1.0
    if u < 0.2:
        return 0.0, 1 - 0.085 * math.sin(math.pi * u / 0.4)
    if u < 0.7:
        v = (u - 0.2) / 0.5
        return h * 4 * v * (1 - v), 1 - 0.085 * max(0, 1 - v * 5) + 0.05 * math.sin(math.pi * v)
    v = (u - 0.7) / 0.3
    return 0.0, 1 - 0.075 * math.sin(math.pi * min(1, v * 1.15)) * (1 - 0.3 * v)


def set_body(f, z=0.0, sq=1.0, rx=0.0, ry=0.0, rz=0.0, x=0.0, y=0.0):
    base = getattr(f, 'base_z', 0.0)
    f.body.location = (x, y, base + z)
    f.body.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
    w = 1 / math.sqrt(sq)
    f.body.scale = (w, w, sq)


def strength(m, v):
    for n in m.node_tree.nodes:
        if n.type == 'EMISSION':
            L.sock(n, 'Strength').default_value = v
        elif n.type == 'BSDF_PRINCIPLED':
            L.sock(n, 'Emission Strength').default_value = v


READ_TURN = dict(mongle=26, yuzu=-10, moru=-34, noya=-6, bito=46, solio=-58)      # 저마다의 자리에서 가운데 책이 있는 쪽


def pose(f, P, name, t):
    c = f.id
    READ = name == 'read'
    if READ:
        name = 'idle'
    yaw = SPOT[c][3]
    br = math.sin(tau * t)
    if c == 'mongle':
        P['letter'].location = P['letter_from']
        P['letter'].rotation_euler = (0, 0, math.radians(-2))
        P['handset'].rotation_euler = (0, 0, 0)
        P['handset'].location = (0, 0.018, 0.128)
        eye = 'sleep' if name == 'sleep' else 'open'      # 눈은 그대로 두고 몸이 늘었다 준다. 웃는 반달눈은 유주만 쓴다
        if name != 'sleep':
            P['melt'].set(0)
        if name == 'work':        # 편지를 톡 밀면 봉투가 포물선으로 우편함에 들어간다
            yaw = 30
            push = bell(t, 0.02, 0.34)
            z, sq = hop(t, 0.02, 0.36, 0.05)
            nod = bell(t, 0.62, 0.92)
            set_body(f, z, sq * (1 - 0.018 * nod), ry=9 * push + 3 * nod)
            if t > 0.14:
                u = seg(t, 0.14, 0.58)
                a, b = P['letter_from'], P['letter_to']
                p = a.lerp(b, u) + Vector((0, 0, 0.25 * 4 * u * (1 - u)))
                P['letter'].location = p + Vector((0, 0.36 * seg(t, 0.60, 0.80), 0))
                P['letter'].rotation_euler = (math.radians(16) * bell(t, 0.14, 0.58), math.radians(-16) * bell(t, 0.14, 0.58), math.radians(-2) * (1 - u))
        elif name == 'alert':     # 전화가 울린다
            yaw = 8
            z, sq = hop(t, 0.0, 0.42, 0.10)
            z2, sq2 = hop(t, 0.44, 0.86, 0.06)
            set_body(f, z + z2, sq * sq2)
            on = 1.0 if t < 0.36 or 0.5 < t < 0.86 else 0.0
            j = math.sin(tau * 16 * t) * on
            P['handset'].rotation_euler = (0, math.radians(5.0 * j), math.radians(3 * j))
            P['handset'].location = (0, 0.018, 0.128 + 0.010 * abs(j))
        elif name == 'joy':
            z, sq = hop(t, 0.02, 0.48, 0.17)
            z2, sq2 = hop(t, 0.50, 0.96, 0.17)
            set_body(f, z + z2, 1 + 2.3 * (sq * sq2 - 1), ry=5 * math.sin(tau * t))     # 반죽처럼 길게 늘었다가 납작해진다
        elif name == 'sleep':
            set_body(f, 0, 1.0, x=-0.09, y=0.02)
            P['melt'].set(1, br)
        else:
            k = seg(t, 0.22, 0.46) * (1 - seg(t, 0.62, 0.88))     # 옆자리가 궁금해 반죽처럼 길어진다
            set_body(f, 0, 1 + 0.010 * br + 0.085 * k, ry=1.6 * math.sin(tau * t + 0.6) + 7.5 * k, rz=10 * k)
    elif c == 'yuzu':
        eye = 'warm'              # 늘 같은 웃음이다. 표정은 머리 위 잎이 대신한다
        hx, hy, hz = f.head_rest
        head = lambda nod=0, roll=0, turn=0: setattr(f.head, 'rotation_euler', (hx + math.radians(nod - UP - 8), hy + math.radians(roll), hz + math.radians(turn)))

        def leaf(up, sway=0.0):
            a, b, c_ = f.leaf_rest
            f.parts['leaf'].rotation_euler = (a, b - math.radians(up), c_ + math.radians(sway))
            f.parts['stem'].rotation_euler = (0, math.radians(7 - 0.12 * up), 0)
        arm = lambda s, fwd, inn=10, out=0: setattr(f.parts[f'arm{s}'], 'rotation_euler', (math.radians(-fwd), math.radians(-s * out), math.radians(-s * inn)))
        for s in (-1, 1):
            arm(s, 66, 6)
        head()
        leaf(2 * br)
        u = 0.0
        if name == 'work':        # 장부를 한 장씩 넘긴다
            yaw = 4
            u = seg(t, 0.16, 0.62)
            reach = bell(t, 0.04, 0.66)
            tap = bell(t, 0.70, 0.96)
            set_body(f, 0, 1 - 0.010 * reach, rx=5 + 1.5 * math.sin(tau * t), rz=5 * math.sin(tau * (t - 0.12)))
            arm(1, 68 + 16 * reach, 4 + 22 * reach)
            arm(-1, 66 + 10 * tap, 6 + 8 * tap)
            head(5 + 2 * math.sin(tau * t), 2.5 * math.sin(tau * (t - 0.2)))
            leaf(5 * math.sin(tau * 2 * t) - 4, 4 * math.sin(tau * t))
        elif name == 'alert':     # 잎이 쫑긋 서고 한 팔을 든다
            yaw = 8
            z, sq = hop(t, 0.0, 0.46, 0.05)
            set_body(f, z, sq)
            arm(1, 116 + 14 * math.sin(tau * 2 * t), -58)
            k = seg(t, 0.0, 0.12) * (1 - seg(t, 0.86, 1.0))
            leaf(34 * k + 9 * math.sin(tau * 3 * t) * k)
            head(-3, 5 * math.sin(tau * t))
        elif name == 'joy':
            z, sq = hop(t, 0.02, 0.48, 0.075)          # 더 뛰면 잎 끝이 잘린 칸 밖으로 나간다
            z2, sq2 = hop(t, 0.50, 0.96, 0.075)
            set_body(f, z + z2, sq * sq2)
            for s in (-1, 1):
                arm(s, 118 + 14 * math.sin(tau * 2 * t), -52)
            head(-4, 5 * math.sin(tau * t))
            leaf(12 + 16 * math.sin(tau * 2 * t - 0.9), 8 * math.sin(tau * t))
        elif name == 'sleep':     # 잎이 축 처지고 장부 앞에서 존다
            set_body(f, 0, 0.965 + 0.012 * br, rx=5 + 0.8 * br, ry=2)
            head(15 + 1.4 * br, 8)
            leaf(-58 + 2.5 * br)
        else:
            set_body(f, 0, 1 + 0.008 * br, ry=1.4 * math.sin(tau * t))
            head(0, 3 * math.sin(tau * t - 0.6), 5 * math.sin(tau * t))
            leaf(6 * math.sin(tau * t - 1.2), 5 * math.sin(tau * t - 0.8))
        # 종이 한 장: 책등을 축으로 휘며 넘어간다
        N, d = P['leaf_n'], P['leaf'].data
        th0 = math.pi * u
        curl = 1.15 * math.sin(math.pi * u)
        x, z, co = 0.0, 0.030, []
        seg_l = 0.262 / (N - 1)
        rest = lambda q: 0.028 * math.sin(math.pi * min(1, q * 1.02 + 0.02)) ** 0.8 * (1 - 0.55 * q)
        for i in range(N):
            q = i / (N - 1)
            flat = 1 - math.sin(math.pi * u) ** 0.5
            zz = max(z, 0.0) * (1 - flat) + (0.0195 + 0.034 / 0.028 * rest(q)) * flat
            co += [x, -0.172, zz, x, 0.172, zz]
            a = th0 - curl * (q - 0.35)
            x += seg_l * math.cos(a)
            z += seg_l * math.sin(a)
        d.vertices.foreach_set('co', co)
        d.update()
    elif c == 'moru':
        eye = 'sleep' if name == 'sleep' else 'open'
        hx, hy, hz = f.head_rest
        head = lambda nod=0, roll=0, turn=0: setattr(f.head, 'rotation_euler', (hx + math.radians(nod - UP - 3), hy + math.radians(roll), hz + math.radians(turn)))
        hands = {s: Vector((s * 0.152, -0.560, 0.755)) for s in (-1, 1)}     # 두 손으로 입가를 가린다
        poles = {}
        B, tipl = P['mbrush'], P['mbrush_len']
        cv = P['canvas']
        size = [0.0] * 3
        stick = None
        f.dip(DIP)
        if name == 'work':        # 작은 붓으로 톡톡 찍고, 물러나 손 뒤에서 사장님을 곁눈질한다
            yaw = -12
            d = 1 - seg(t, 0.52, 0.64) * (1 - seg(t, 0.88, 0.99))
            f.look(36 * d + 4 * (1 - d), -13 * d + 5 * (1 - d))
            f.dip(DIP + 20 * d + 6 * (1 - d))
            set_body(f, 0, 1 + 0.006 * br - 0.012 * d, rx=5 * d - 1.5, y=-0.05 * d + 0.03)
            head(5 * d - 1, -5 * d + 5 * (1 - d), 12 * d - 4 * (1 - d))
            at = [0.09, 0.25, 0.41]
            hit = max(bell(t, a - 0.06, a + 0.06) for a in at)
            for i, a in enumerate(at):
                size[i] = seg(t, a - 0.015, a + 0.035) * (1 - seg(t, 0.90, 0.985))
            u = seg(t, 0.14, 0.20) + seg(t, 0.30, 0.36) if t < 0.6 else 2 * (1 - seg(t, 0.70, 0.86))
            bpy.context.view_layer.update()
            pts = [cv.matrix_world @ Vector((e.location.x, -0.020, e.location.z)) for e in P['dabs']]
            tip = pts[0].lerp(pts[1], min(1, u)) if u <= 1 else pts[1].lerp(pts[2], u - 1)
            R = cv.matrix_world.to_3x3()
            nn, left = (R @ Vector((0, -1, 0))).normalized(), (R @ Vector((-1, 0, 0))).normalized()
            tip = tip + nn * 0.075 * (1 - hit)
            back = (nn * 0.40 + left * 0.88 + Vector((0, 0, 0.10))).normalized()
            stick = (tip + back * tipl, -back, d)
            hands[-1] = Vector((-0.135, -0.560, 0.735))
        elif name == 'alert':     # 두 손으로 눈을 가렸다가 손 하나를 내려 빼꼼 본다
            yaw = 2
            k = seg(t, 0.0, 0.17) * (1 - seg(t, 0.84, 1.0))
            q = seg(t, 0.36, 0.48) * (1 - seg(t, 0.80, 0.92))
            f.look(-32 + 36 * k, 4 * k)
            for s in (-1, 1):
                hands[s] = hands[s].lerp(Vector((s * 0.150, -0.545, 0.985)), k)
            hands[-1] = hands[-1].lerp(Vector((-0.235, -0.560, 0.745)), q)
            set_body(f, 0, 1 - 0.022 * k + 0.030 * q, ry=1.1 * math.sin(tau * 6 * t) * k * (1 - q) - 2.5 * q)
            head(-2 * q, -5 * q)
        elif name == 'joy':       # 두 손을 볼에 대고 들썩인다
            yaw = 2
            z, sq = hop(t, 0.02, 0.48, 0.055)
            z2, sq2 = hop(t, 0.50, 0.96, 0.055)
            set_body(f, z + z2, sq * sq2, ry=3.5 * math.sin(tau * t))
            f.look(6 * math.sin(tau * t), 8)
            for s in (-1, 1):
                hands[s] = Vector((s * 0.285, -0.500, 0.775 + 0.012 * math.sin(tau * 2 * t)))
            head(-3, 6 * math.sin(tau * t))
        elif name == 'sleep':     # 앞머리와 손 뒤로 얼굴이 사라진다
            yaw = 2
            set_body(f, 0, 0.955 + 0.014 * br, rx=2)
            head(17 + 1.2 * br, 4)
            for s in (-1, 1):
                hands[s] = Vector((s * 0.145, -0.575, 0.640))
        else:                     # 손 뒤에서 이쪽저쪽을 슬쩍 본다
            k = seg(t, 0.28, 0.38) * (1 - seg(t, 0.64, 0.76))
            f.look(-32 + 38 * k, 5 * k)
            set_body(f, 0, 1 + 0.010 * br, ry=1.0 * math.sin(tau * t))
            head(0.8 * br, -2 + 4 * k, -3 + 5 * k)
        f.root.rotation_euler = (0, 0, math.radians(yaw))
        bpy.context.view_layer.update()
        inv = f.body.matrix_world.inverted()
        if stick:                 # 붓끝이 먼저고 손이 그 자리로 간다. 물러날 때는 붓을 세워 쥔 채 입가로
            H, dr, d = stick
            W = f.body.matrix_world @ hands[1]
            H = W.lerp(H, d) + Vector((0, -0.05, 0.04)) * 4 * d * (1 - d)
            up = Vector((0.30, -0.42, 1.0)).normalized()
            dr = up.lerp(dr, d).normalized()
            hands[1] = inv @ H
            poles[1] = (0.75 - 0.65 * d, -0.10, -1.0)
            B.location = H
            B.rotation_mode = 'QUATERNION'
            B.rotation_quaternion = dr.to_track_quat('Z', 'Y')
        else:                     # 쉴 때는 이젤 받침 위에 놓여 있다
            g = bpy.data.objects['easel'].matrix_world
            B.location = g @ Vector((0.12, -0.062, 0.228))
            B.rotation_mode = 'QUATERNION'
            B.rotation_quaternion = (g.to_3x3() @ Vector((-1, 0, 0.0))).to_track_quat('Z', 'Y')
        for s in (-1, 1):
            f.reach(s, hands[s], poles.get(s))
        f.crease()                # 팔과 앞발이 맞닿은 자리의 그늘을 이 자세에 맞춰 칠한다
        for e, k in zip(P['dabs'], size):
            e.scale = (max(k, 1e-4),) * 3
    elif c == 'noya':
        eye = dict(work='chic', alert='alert', idle='chic', joy='chic', sleep='nap')[name]
        head = lambda nod=0, roll=0, turn=0: setattr(f.head, 'rotation_euler', (math.radians(nod), math.radians(roll), math.radians(turn)))          # 기본 자세는 겉면에 빚어 넣었다
        T = P['tail']
        curl = name == 'sleep'
        for ob in f.parts['sit']:
            FR.hide(ob, curl)
        for ob in f.parts['curl']:
            FR.hide(ob, not curl)
        NY.nap_shadow(f, curl)
        f.head.location = f.head_loc
        for pin, r in P['cards']:
            pin.rotation_euler = (0, r, 0)
        yaw = SPOT[c][3]          # 어느 몸짓에서나 홈페이지 사진의 그 각으로 앉아 있다
        if name == 'work':        # 고개는 그대로 두고 꼬리로 팻말만 건성으로 흔든다. 뒤 알림판의 카드가 살랑인다
            T.set(3 * math.sin(tau * t), 0.030 + 0.018 * math.sin(tau * 2 * t), 9 * math.sin(tau * 2 * t))
            head(0.8 * math.sin(tau * t), 1.0 * math.sin(tau * t), -2)
            set_body(f, 0, 1 + 0.004 * br)
            if 0.40 < t < 0.47:
                eye = 'sleep'
            for i, (pin, r) in enumerate(P['cards']):
                k = (t - i * 0.25) % 1.0
                pin.rotation_euler = (math.radians(-7) * bell(k, 0, 0.30), r + math.radians(7) * math.sin(tau * 3 * k) * max(0, 1 - k * 2.2), 0)
        elif name == 'alert':
            T.set(3 * math.sin(tau * 2 * t), 0.070 + 0.02 * math.sin(tau * 2 * t), 11 * math.sin(tau * 3 * t))
            z, sq = hop(t, 0, 0.5, 0.022)
            head(-4, 3 - 4 * math.sin(tau * t), 2)
            set_body(f, z, sq)
        elif name == 'joy':       # 껑충 뛰지 않는다. 턱을 들고 목을 늘이며 꼬리로만 크게 흔든다
            T.set(5 * math.sin(tau * 2 * t), 0.085 + 0.030 * math.sin(tau * 2 * t + 1), 13 * math.sin(tau * 2 * t))
            z, sq = hop(t, 0.02, 0.5, 0.030)
            head(-5 + 3 * math.sin(tau * 2 * t), 6 * math.sin(tau * t), 1)
            set_body(f, z, sq)
        elif name == 'sleep':
            yaw = 2
            T.set(0, 0.0, 0, False)
            head()
            set_body(f, 0, 1.0)
            f.parts['curl_g'].scale = (1 + 0.004 * br, 1 + 0.004 * br, 1 + 0.020 * br)
        else:
            T.set(2 * math.sin(tau * t), 0.010 + 0.010 * math.sin(tau * t + 1), 4 * math.sin(tau * t))
            head(0, 2.5 * math.sin(tau * t), 3 * math.sin(tau * t - 0.8))
            set_body(f, 0, 1 + 0.006 * br)
    elif c == 'bito':
        eye = dict(work='focus', alert='alert', idle='ready', joy='wink' if t < 0.5 else 'alert', sleep='sleep')[name]      # 기쁠 때는 윙크했다가 눈이 커진다
        hx, hy, hz = f.head_rest
        head = lambda nod=0, roll=0, turn=0: setattr(f.head, 'rotation_euler', (hx + math.radians(nod - UP - 19), hy + math.radians(roll), math.radians(turn)))
        arm = lambda s, fwd, out=0, inn=0: setattr(f.parts[f'arm{s}'], 'rotation_euler', (math.radians(-fwd), math.radians(-s * out), math.radians(-inn * s)))
        on = 0.0 if name == 'sleep' else 1.0
        strength(P['gridm'], 0.55 * on)
        grow = [1.0] * 4
        glowv = [1.5 * on] * 4
        if name == 'work':        # 빛나는 계획 탁자에서 막대를 하나씩 맞춘다
            for i in range(4):
                a = 0.04 + 0.20 * i
                grow[i] = 0.30 + 0.70 * seg(t, a, a + 0.17)
                out = seg(t, 0.93, 1.0)
                glowv[i] = (0.35 + 1.15 * seg(t, a, a + 0.08)) * (1 - out) + 0.35 * out
                if t > 0.93:
                    grow[i] = 1 - 0.70 * out
            k = math.sin(tau * 6 * t)
            arm(1, 66 + 7 * k, 2, 12 - 10 * math.sin(tau * t))
            arm(-1, 66 - 7 * k, 2, 12 + 10 * math.sin(tau * t))
            show = seg(t, 0.72, 0.78) * (1 - seg(t, 0.94, 1.0))        # 다 맞추면 이쪽을 보며 윙크
            eye = 'focus' if t < 0.14 else 'left' if t < 0.30 else 'right' if t < 0.46 else 'left' if t < 0.60 else 'focus' if t < 0.75 else 'wink' if t < 0.95 else 'focus'
            head(7 - 9 * show + 1.5 * math.sin(tau * 2 * t), 3 * math.sin(tau * t) + 5 * show, 6 * math.sin(tau * (t - 0.25)) * (1 - show))
            set_body(f, 0.004 * abs(k), 1.0, rx=6 - 4 * show)
            if show:
                arm(1, 64 + 60 * show, 2 + 26 * show, 14 * (1 - show))
        elif name == 'alert':
            z, sq = hop(t, 0.0, 0.46, 0.07)
            arm(1, 8, 128 + 14 * math.sin(tau * 2 * t))
            arm(-1, 10, 26)
            head(-4, 7 * math.sin(tau * t), 4)
            set_body(f, z, sq)
        elif name == 'joy':
            z, sq = hop(t, 0.02, 0.48, 0.13)
            z2, sq2 = hop(t, 0.50, 0.96, 0.13)
            arm(1, 0, 122 + 16 * math.sin(tau * 2 * t))
            arm(-1, 0, 122 - 16 * math.sin(tau * 2 * t))
            head(-6, 6 * math.sin(tau * t))
            set_body(f, 0.75 * (z + z2), sq * sq2)
        elif name == 'sleep':
            arm(1, 8, 20)
            arm(-1, 8, 20)
            head(13 + 1.2 * br, 9)
            set_body(f, 0, 1 + 0.004 * br, rx=2)
        else:
            arm(1, 8 + 3 * br, 26)
            arm(-1, 8 - 3 * br, 26)
            head(0, 4 * math.sin(tau * t), 7 * math.sin(tau * t - 0.7))
            set_body(f, 0, 1 + 0.006 * br)
            eye = 'left' if 0.20 < t < 0.34 else 'right' if 0.70 < t < 0.86 else 'ready'
        for i in range(4):
            P['bars'][i].scale = (grow[i], 1, 1)
            strength(P['barm'][i], glowv[i])
    else:
        eye = dict(work='focus', alert='alert', idle='calm', joy='calm', sleep='sleep')[name]       # 기뻐도 눈은 그대로다. 높이와 기울기로만 안다
        led = [0.0] * 4
        if name == 'work':        # 타일 위를 미끄러지며 하나씩 살펴 등을 켠다
            xs = [-0.24, -0.06, 0.13, 0.33]      # 양옆 모루와 노야의 이름표에 닿지 않을 만큼만 간다
            x = xs[0]
            for i in range(1, 4):
                x += (xs[i] - xs[i - 1]) * seg(t, 0.20 * i - 0.06, 0.20 * i + 0.06)
            x += (xs[0] - xs[3]) * seg(t, 0.80, 0.985)
            out = 1 - seg(t, 0.84, 0.97)
            for i in range(4):
                led[i] = 2.0 * seg(t, 0.20 * i + 0.085, 0.20 * i + 0.125) * out
            set_body(f, 0.016 * math.sin(tau * 4 * t), 1, rx=1 + 2.5 * math.sin(tau * 4 * t), ry=0, rz=0, x=x / 1.0)
        elif name == 'alert':
            led = [0.0, 2.0 * (0.5 - 0.5 * math.cos(tau * 2 * t)), 0.0, 0.0]
            z, sq = hop(t, 0.0, 0.5, 0.09)
            z2, sq2 = hop(t, 0.5, 1.0, 0.05)
            set_body(f, z + z2, 1.0, ry=4 * math.sin(tau * t), rx=-UP - 3)
        elif name == 'joy':
            led = [2.0] * 4
            set_body(f, 0.11 * (0.5 - 0.5 * math.cos(tau * 2 * t)), 1, ry=13 * math.sin(tau * t), rx=-UP - 5)
        elif name == 'sleep':
            set_body(f, -0.24 + 0.018 * br, 1, rx=-6, ry=3)
        else:
            set_body(f, 0.028 * br, 1, rx=-UP - 2, rz=6 * math.sin(tau * t - 0.8))
        for m, v in zip(P['led'], led):
            k = min(1.0, v / 2.0)         # 햇빛 아래서도 켜진 줄 알게 재질 색까지 바꾼다
            strength(m, 0.55 * k)
            b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
            off, on = L.lin('#CFC6B6'), L.lin('#F07A10')
            L.sock(b, 'Base Color').default_value = tuple(p + (q - p) * k for p, q in zip(off, on))
    if READ:
        at = seg(t, 0.06, 0.26) * (1 - seg(t, 0.78, 0.97))
        yaw += READ_TURN.get(c, 0) * at
        nod = bell(t, 0.30, 0.52) + bell(t, 0.52, 0.76)
        if c == 'noya':          # 고양이는 몸을 두고 고개만 돌려 내려다본다
            r = f.head.rotation_euler
            f.head.rotation_euler = (r[0] + math.radians(12 * at + 5 * nod), r[1], r[2] - math.radians(16 * at))
        else:
            f.body.rotation_euler[0] += math.radians(4.5 * nod)
    # 깜빡임: 빛나는 눈과 고양이 눈만, 고리마다 한 번
    if name in ('idle', 'alert') and c in ('noya', 'bito', 'solio') and 0.56 < t < 0.605:
        eye = 'sleep'
    f.show(eye)
    if c == 'noya':
        NY.follow(f)
    f.root.rotation_euler = (0, 0, math.radians(yaw + TURN.get(c, 0)))


class Melt:
    """몽글의 잠: 봉긋한 반죽처럼 녹아 퍼진다. 몸과 털, 실땀, 감은 눈이 같은 함수로 함께 변한다(정본 졸림 표정)."""
    ZS = np.array([0.0, 0.20, 0.40, 0.65, 0.77, 0.90, 1.0])
    KS = np.array([1.21, 1.13, 1.075, 0.985, 0.94, 0.92, 0.90])

    def __init__(self, f):
        bpy.context.view_layer.update()
        self.items, self.on = [], False
        inv = f.body.matrix_world.inverted()
        eye = set(f.eyes['sleep'].children_recursive)
        for ob in f.body.children_recursive:
            if ob.type not in ('MESH', 'CURVE', 'CURVES') or any(ob in g.children_recursive for k, g in f.eyes.items() if k != 'sleep'):
                continue
            M = inv @ ob.matrix_world
            R, t = np.array(M.to_3x3(), np.float32), np.array(M.translation, np.float32)
            d = ob.data
            if ob.type == 'MESH':
                r = np.empty(len(d.vertices) * 3, np.float32)
                d.vertices.foreach_get('co', r)
                r = r.reshape(-1, 3)
            elif ob.type == 'CURVES':
                r = np.empty(len(d.points) * 3, np.float32)
                d.position_data.foreach_get('vector', r)
                r = r.reshape(-1, 3)
            else:
                r = np.array([p.co[:3] for sp in d.splines for p in sp.points], np.float32)
            self.items.append((ob, d, r @ R.T + t, np.linalg.inv(R), t, r.copy()))

    def set(self, k, br=0.0):
        if not k and not self.on:
            return
        self.on = bool(k)
        for ob, d, w, Ri, t, r in self.items:
            if k:
                q = w.copy()
                kk = np.interp(w[:, 2], self.ZS, self.KS).astype(np.float32) * (1 - 0.004 * br)
                q[:, 0] *= kk
                q[:, 1] *= kk
                q[:, 2] *= 0.715 + 0.014 * br
                q = ((q - t) @ Ri.T).astype(np.float32)
            else:
                q = r
            if ob.type == 'MESH':
                d.vertices.foreach_set('co', q.ravel())
                d.update()
            elif ob.type == 'CURVES':
                d.position_data.foreach_set('vector', q.ravel())
                d.update_tag()
            else:
                i = 0
                for sp in d.splines:
                    for p in sp.points:
                        p.co = (*q[i], 1)
                        i += 1
                d.update_tag()


def clear_sun(f):
    """옆에 선 이젤의 가는 그림자가 노야의 옆구리에 져 몸이 접힌 듯 보인다. 노야의 몸에서 빛을 찾아 나간 그림자 빛만 이젤을 지나가게 한다. 바닥에 지는 그림자와 방의 빛은 그대로다.
    빛마다 막는 물건을 따로 고르는 방법(light_linking)은 창빛까지 밝아져 벽이 빈 방과 달라지니 쓰지 않는다."""
    easel = bpy.data.objects.get('easel')
    if easel is None:
        return
    bpy.context.view_layer.update()
    c, done = f.root.matrix_world.translation.copy(), {}

    def let(m):
        nt = m.node_tree
        new, link = nt.nodes.new, nt.links.new
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
        surf = out.inputs['Surface'].links[0].from_socket
        lp, ge, far, at, sep = (new('ShaderNode' + n) for n in ('LightPath', 'NewGeometry', 'VectorMath', 'VectorMath', 'SeparateXYZ'))
        far.operation, at.operation = 'SCALE', 'ADD'          # 맞은 자리에서 빛이 온 길을 되짚으면 그 빛이 떠난 자리다
        link(ge.outputs['Incoming'], far.inputs[0])
        link(lp.outputs['Ray Length'], far.inputs['Scale'])
        link(far.outputs[0], at.inputs[0])
        link(ge.outputs['Position'], at.inputs[1])
        link(at.outputs[0], sep.inputs[0])
        fac = lp.outputs['Is Shadow Ray']
        for axis, lo, hi in (('X', c.x - 0.85, c.x + 0.85), ('Y', c.y - 0.75, c.y + 0.60), ('Z', c.z + 0.003, c.z + 2.0)):
            for op, v in (('GREATER_THAN', lo), ('LESS_THAN', hi)):
                q, w = new('ShaderNodeMath'), new('ShaderNodeMath')
                q.operation, w.operation = op, 'MULTIPLY'
                link(sep.outputs[axis], q.inputs[0])
                q.inputs[1].default_value = v
                link(fac, w.inputs[0])
                link(q.outputs[0], w.inputs[1])
                fac = w.outputs[0]
        clear, mix = new('ShaderNodeBsdfTransparent'), new('ShaderNodeMixShader')
        link(fac, mix.inputs[0])
        link(surf, mix.inputs[1])
        link(clear.outputs[0], mix.inputs[2])
        link(mix.outputs[0], out.inputs['Surface'])
        return m
    for o in easel.children_recursive:
        for s in getattr(o, 'material_slots', ()):
            if s.material:
                k = s.material.name
                if k not in done:
                    done[k] = let(s.material.copy())
                s.link = 'OBJECT'
                s.material = done[k]


def nap_light(f):
    """저녁의 노야에게만 닿는 빛. 윤기 도는 짧은 털은 어두운 방에서 검은 덩어리로 묻힌다: 책상 등의 따뜻한 빛이 얼굴에, 창의 푸른 빛이 등선에 닿는다.
    꼬리 끝의 흰 자리는 뺀다. 같은 빛을 받으면 등처럼 환해지고 앞바닥까지 밝힌다. 바탕은 한 덩어리라 흰 끝만 갈라 두고, 털이 스스로 밝히던 값도 낮춘다"""
    tail = bpy.data.objects['noya_naptail']
    tip = tail.copy()
    tip.data = tail.data.copy()
    tip.name = 'noya_naptail_tip'
    L.link(tip, tail.parent)
    f.parts['curl'].append(tip)
    for ob, keep in ((tail, False), (tip, True)):
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        k = bm.verts.layers.float['tip']
        bmesh.ops.delete(bm, geom=[q for q in bm.faces if (sum(v[k] for v in q.verts) / len(q.verts) > NY.TIP - 0.035) != keep], context='FACES')
        bm.to_mesh(ob.data)
        bm.free()
    for m in bpy.data.materials:
        if m.name.startswith('MAT-noya_wisp'):
            L.setv(next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), Emission_Strength=0.015)
    only = bpy.data.collections.new('noya_only')
    for o in f.root.children_recursive:
        if o.type not in ('EMPTY', 'LIGHT', 'CAMERA') and not o.name.endswith(('_puff', '_wisp', '_tip')):
            only.objects.link(o)
    x, y = SPOT['noya'][:2]
    for name, power, color, loc, aim, size in (
            ('noyakey', 60, (1.0, 0.72, 0.46), (x - 1.35, y - 1.9, Z0 + 0.95), (x - 0.20, y - 0.12, Z0 + 0.22), 0.8),
            ('noyarim', 13, (0.62, 0.74, 1.0), (x - 0.4, y + 0.75, Z0 + 1.5), (x + 0.05, y, Z0 + 0.25), 0.7)):
        L.lamp(name, 'AREA', power, color, loc=loc, aim=aim, size=size).light_linking.receiver_collection = only


def make(c, P):
    x, y, z, yaw = SPOT[c]
    f = FR.MAKE[c](None, (x, y, z), SIZE.get(c, 1.0))
    f.base_z = f.body.location.z
    if WEAR:
        WR.wear(WEAR, f)
    if c == 'noya':
        P['tail'] = NY.Tail(f)
        if not MINI:
            clear_sun(f)
        if EVE:
            nap_light(f)
    if c == 'mongle':
        P['melt'] = Melt(f)
    return f


def rest_props(P):
    """친구가 없을 때(바탕)의 소품 모습."""
    if 'leaf' in P:
        P['leaf'].hide_render = True
    if 'mbrush' in P:
        for o in P['mbrush'].children_recursive:
            o.hide_render = True
        for e in P['dabs']:
            e.scale = (1e-4,) * 3


def own_props(c, P):
    """친구와 함께 움직이는 소품을 켜고, 실루엣에 넣을 물체를 모은다."""
    obs = []
    if c == 'yuzu':
        obs = [P['leaf']]
    if c == 'moru':
        obs = list(P['mbrush'].children_recursive)
    for o in obs:
        o.hide_render = False
    if c == 'mongle':
        obs = list(P['letter'].children_recursive) + list(P['handset'].children_recursive)
    return obs


def silhouette(f, extra, path):
    """친구만 오린 알파 한 장. 벽과 색이 닮은 흰 털도 구멍 없이 오려 낸다."""
    sc = L.scene()
    mine = set(f.root.children_recursive) | set(extra)
    cy, r = sc.cycles, sc.render
    keep = (cy.samples, cy.use_denoising, cy.max_bounces, r.film_transparent, cy.use_adaptive_sampling)
    for o in bpy.data.objects:
        if o.type not in ('EMPTY', 'LIGHT', 'CAMERA'):
            o.is_holdout = o not in mine
    cy.samples, cy.use_denoising, cy.max_bounces, r.film_transparent, cy.use_adaptive_sampling = 12, False, 0, True, False
    r.image_settings.color_mode = 'RGBA'
    render(path)
    r.image_settings.color_mode = 'RGB'
    for o in bpy.data.objects:
        if o.type not in ('EMPTY', 'LIGHT', 'CAMERA'):
            o.is_holdout = False
    cy.samples, cy.use_denoising, cy.max_bounces, r.film_transparent, cy.use_adaptive_sampling = keep


# ───────────── 좌표
def px(cam, p):
    v = world_to_camera_view(L.scene(), cam, Vector(p))
    return v.x, 1 - v.y


def crop(cam, c):
    x0, x1, y0, y1, z0, z1 = BOX[c]
    q = [px(cam, (x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    a = [max(0.0, min(u for u, _ in q)), max(0.0, min(v for _, v in q)), min(1.0, max(u for u, _ in q)), min(1.0, max(v for _, v in q))]
    W, H = RES
    return [math.floor(a[0] * W / 8) * 8, math.floor(a[1] * H / 8) * 8, min(W, math.ceil(a[2] * W / 8) * 8), min(H, math.ceil(a[3] * H / 8) * 8)]


def posed(f, P, name, t):
    """자세를 잡는다. 이어 굽기는 여럿을 한꺼번에 숨기면 가끔 하나를 놓쳐 앞 자세의 목도리가 허공에 남는다. 숨김이 바뀐 장은 껐다 켜서 새로 올린다"""
    n0, r = FR.FLIPS[0], L.scene().render
    pose(f, P, name, t)
    if FR.FLIPS[0] != n0:
        r.use_persistent_data = False
        r.use_persistent_data = True


def set_border(box):
    r = L.scene().render
    W, H = RES
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = box[0] / W, box[2] / W
    r.border_min_y, r.border_max_y = 1 - box[3] / H, 1 - box[1] / H


def render(path):
    L.scene().render.filepath = path
    bpy.ops.render.render(write_still=True)


ALL = ['mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio']
LATE = dict(mongle=0, yuzu=0.38, moru=0.71, noya=0.19, bito=0.55, solio=0.86)      # 여섯이 함께 자는 저녁에 숨은 저마다 다른 때에 쉰다
HEAD = dict(mongle=1.03, yuzu=1.30, moru=1.52, noya=1.46, bito=1.17, solio=1.38)

if '--low' in A:                                    # 오래 구울 때는 다른 일에 자리를 내준다
    import ctypes
    ctypes.windll.kernel32.SetPriorityClass(ctypes.windll.kernel32.GetCurrentProcess(), 0x4000)
L.reset()
L.setup_render(RES, SAMPLES, look='AgX - ' + opt('--look', 'Medium High Contrast'), exposure=float(opt('--ev', '0.28')))
if opt('--view'):
    L.scene().view_settings.view_transform = opt('--view')
if '--linear' in A:                                 # 화면 색으로 바꾸기 전의 밝기를 EXR로. 그림자가 화면에서 얼마나 어두워야 하는지 셈하는 데 쓴다(굽기.sh의 shade)
    L.scene().render.image_settings.file_format, L.scene().render.image_settings.color_depth = 'OPEN_EXR', '16'
if DO == 'cards':
    L.setup_render((480, 480), SAMPLES, transparent=True, exposure=0.10)
    lights()
    cam = make_camera()
    for c in ALL:
        for o in [o for o in bpy.data.objects if o.name.startswith(('dc', 'CARD'))]:
            bpy.data.objects.remove(o)
        g = L.empty('CARD', AIM, None, rot=(0, 0, math.radians(-5)))
        done_card(g, 0, TINT[c])
        cam.data.lens = LENS0 * 8.4
        cam.data.dof.use_dof = False
        render(os.path.join(OUT, f'card_{c}.png'))
    print('DONE cards', round(time.time() - T0, 1))
    sys.exit(0)

MINI = '--mini' in A
if MINI:
    L.scene().render.film_transparent = True
    L.scene().render.image_settings.color_mode = 'RGBA'
    build_mini()
    if ROOM:
        ST.room(ROOM, True)
    lights_mini()
else:
    build_room()
    if ROOM:
        ST.room(ROOM)
    lights()
cam = make_camera()
if opt('--cam'):
    v = [float(q) for q in opt('--cam').split(',')]
    az, el, aim = math.radians(v[0]), math.radians(v[1]), Vector(v[4:7])
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = aim + d * v[3]
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens, cam.data.shift_y, cam.data.dof.use_dof = v[2], 0, False
P = props(ALL)
tray(int(opt('--tray', '0')))
if '--book' in A:
    shop_book(int(opt('--book')))
if '--inbox' in A:
    in_basket()
bpy.context.view_layer.update()

if DO == 'meta':
    m = dict(size=RES, friends={}, tray=dict(zip('xy', px(cam, (*TR, 0.16)))))
    for c in ALL:
        x, y, z, _ = SPOT[c]
        b = crop(cam, c)
        top, foot = px(cam, (x, y, z + HEAD[c])), px(cam, (x, y, z))
        hw = dict(mongle=0.56, yuzu=0.46, moru=0.66, noya=0.48, bito=0.40, solio=0.50)[c]
        l, r = px(cam, (x - hw, y, z + 0.4)), px(cam, (x + hw, y, z + 0.4))
        label = px(cam, (*by(c, *dict(mongle=(-0.40, -0.66), yuzu=(0, -0.90), moru=(-0.12, -0.86), noya=(0, -0.62), bito=(0.02, -1.08), solio=(0.04, -0.82))[c]), Z0 if y > STEP else 0))
        m['friends'][c] = dict(crop=b, top=top, foot=foot, left=l[0], right=r[0], label=label)
    tb = [px(cam, (TR[0] + sx * 0.60, TR[1] + sy * 0.44, z)) for sx in (-1, 1) for sy in (-1, 1) for z in (0, 0.42)]
    W, H = RES
    m['tray']['label'] = px(cam, (TR[0], TR[1] - 0.42, 0))
    m['tray']['crop'] = [math.floor(min(u for u, _ in tb) * W / 8) * 8, math.floor(min(v for _, v in tb) * H / 8) * 8,
                         math.ceil(max(u for u, _ in tb) * W / 8) * 8, math.ceil(max(v for _, v in tb) * H / 8) * 8]
    # 날아가는 카드(cards)의 크기와 쌓이는 자리. 카드 그림은 같은 카메라로 렌즈만 당겨 구운 정사각형이다
    q = [px(cam, (*TR, 0.134 + 0.0165 * i)) for i in (0, 5)]
    wide = px(cam, (TR[0] + 0.5, TR[1], 0.134))[0] - px(cam, (TR[0] - 0.5, TR[1], 0.134))[0]       # 쟁반 자리에서 폭 1이 화면에서 차지하는 몫
    m['card'] = dict(w=wide / math.cos(AZ) * 36 / (LENS0 * 8.4) * DIST, x=q[0][0], y=q[0][1], step=(q[0][1] - q[1][1]) / 5)
    json.dump(m, open(OUT, 'w', encoding='utf-8'), indent=1)
    print('META', OUT)
elif DO == 'depth':
    # 다가갔을 때 흐릴 자리를 고르는 데 쓴다. 화면을 5점마다 하나씩 쏘아 방 안쪽으로 얼마나 들어간 자리인지(y) 잰다
    for o in bpy.data.objects:
        if o.name.startswith(('gobo', 'garden', 'cut')):
            o.hide_viewport = True
    bpy.context.view_layer.update()
    dg, sc, inv = bpy.context.evaluated_depsgraph_get(), L.scene(), cam.matrix_world
    fr = [inv @ v for v in cam.data.view_frame(scene=sc)]       # 오른쪽 위, 오른쪽 아래, 왼쪽 아래, 왼쪽 위
    W, H, eye = RES[0] // 5, RES[1] // 5, inv.translation
    deep = np.full((H, W), 9.0, np.float32)
    for j in range(H):
        for i in range(W):
            u, v = (i + 0.5) / W, (j + 0.5) / H
            p = fr[3].lerp(fr[0], u).lerp(fr[2].lerp(fr[1], u), v)
            hit = sc.ray_cast(dg, eye, (p - eye).normalized())
            if hit[0]:
                deep[j, i] = hit[1].y
    np.savez_compressed(OUT, y=deep, **{c: SPOT[c][1] - 0.15 for c in ALL})
elif DO == 'plate':
    rest_props(P)
    render(OUT)
elif DO == 'edge':
    rest_props(P)
    # 렌즈와 자리는 그대로 두고 화면만 오른쪽으로 넓힌다. 바탕과 같은 점에 같은 것이 맺힌다
    W, H = RES
    RES = (W + EDGE, H)
    L.scene().render.resolution_x = RES[0]
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.data.sensor_width *= RES[0] / W
    cam.data.shift_x, cam.data.shift_y = EDGE / 2 / RES[0], cam.data.shift_y * W / RES[0]
    set_border((W - LAP, 0, RES[0], H))
    render(OUT)
elif DO == 'keep':
    # 선반 자리만 두 배 반 촘촘히. 가까이 볼 때도 또렷하게 초점 흐림은 끈다
    rest_props(P)
    os.makedirs(OUT, exist_ok=True)
    K = 2.5
    W, H = RES = tuple(round(v * K) for v in RES)
    L.scene().render.resolution_x, L.scene().render.resolution_y = RES
    cam.data.dof.use_dof = False
    q = [px(cam, (x, y, z)) for x in (SH.X0 - 0.10, SH.X0 + SH.W + 0.16) for y in (WALL, WALL - SH.DEPTH - 0.05) for z in (SH.TOP - 0.30, SH.TOP + 0.36)]
    box = [math.floor(min(u for u, _ in q) * W / 40) * 40, math.floor(min(v for _, v in q) * H / 40) * 40, math.ceil(max(u for u, _ in q) * W / 40) * 40, math.ceil(max(v for _, v in q) * H / 40) * 40]
    json.dump(dict(size=RES, box=box, spot={k: px(cam, SH.spot(k, WALL)) for k in SH.ORDER}), open(OUT + '/keep.json', 'w', encoding='utf-8'), indent=1)
    set_border(box)
    only = '--shape' in A                    # 실루엣만 다시 굽는다. 자리와 모양이 같으니 낮과 저녁이 한 벌을 함께 쓴다
    if not only:
        render(OUT + '/none.png')
    for k in SH.ORDER:
        g = SH.put(k, WALL)
        bpy.context.view_layer.update()
        if not only:
            render(f'{OUT}/{k}.png')
        if not EVE:
            silhouette(SimpleNamespace(root=g), [], f'{OUT}/{k}_a.png')
        for o in list(g.children_recursive) + [g]:
            bpy.data.objects.remove(o)
elif DO == 'tray':
    rest_props(P)
    # 쌓인 장수마다, 맨 위 카드의 점 색(누가 올렸나)마다 한 장씩
    tb = json.load(open(opt('--meta'), encoding='utf-8'))['tray']['crop']
    set_border(tb)
    render(os.path.join(OUT, 'tray_0.png'))
    for n in range(1, 7):
        for c in ALL:
            for o in [o for o in bpy.data.objects if o.name.startswith(('dc', 'done'))]:
                bpy.data.objects.remove(o)
            stack(n, TINT[c])
            render(os.path.join(OUT, f'tray_{n}_{c}.png'))
elif DO == 'still':
    want = {c: 'work@0.3' for c in ALL}
    if opt('--poses'):
        want.update(kv.split('=') for kv in opt('--poses').split(','))
    only = opt('--only')
    only = [c for c in only.split(',') if c in ALL] if only else ALL       # none이면 친구 없이
    rest_props(P)
    for c in only:
        f = make(c, P)
        own_props(c, P)
        nme, _, t = want[c].partition('@')
        pose(f, P, nme, float(t or 0.3))
    print('BUILT', round(time.time() - T0, 1))
    for k in (opt('--keep') or '').split(','):
        if k:
            SH.put(k, WALL)
    if opt('--zoom'):                        # 살펴볼 때만: 화면의 한 자리를 크게(왼쪽,위,오른쪽,아래 비율)
        z_ = [float(v) for v in opt('--zoom').split(',')]
        k = 1 / (z_[2] - z_[0])
        W, H = RES = tuple(round(v * k) for v in RES)
        L.scene().render.resolution_x, L.scene().render.resolution_y = RES
        set_border([round(z_[0] * W), round(z_[1] * H), round(z_[2] * W), round(z_[3] * H)])
    if opt('--crop'):
        set_border(crop(cam, opt('--crop')))
    if opt('--cams'):                        # 이름:방위,높이,렌즈,거리,x,y,z[,흐림] 을 ;로 이어 한 번에 여러 시점
        for one in opt('--cams').split(';'):
            nme, _, v = one.partition(':')
            v = [float(q) for q in v.split(',')]
            az, el = math.radians(v[0]), math.radians(v[1])
            aim = Vector(v[4:7])
            d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
            cam.location = aim + d * v[3]
            cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
            cam.data.lens = v[2]
            cam.data.shift_y = 0
            cam.data.dof.use_dof = len(v) > 7 and v[7] > 0
            if cam.data.dof.use_dof:
                cam.data.dof.aperture_fstop = v[7]
                cam.data.dof.focus_distance = v[3]
            bpy.context.view_layer.update()
            render(os.path.join(OUT, nme + '.png'))
            print('CAM', nme, {c: [round(q, 3) for q in px(cam, (SPOT[c][0], SPOT[c][1], SPOT[c][2] + HEAD[c]))] for c in ALL}, flush=True)
    else:
        render(OUT)
elif DO == 'layer':
    # 방에서 떼어 굽는다: bare(친구 없는 방), shade(친구는 안 보이고 그림자만 드리운 방), rgba(친구만, 투명). 그림자는 shade / bare의 비율로 뽑는다
    want = {c: 'work@0.3' for c in ALL}
    if opt('--poses'):
        want.update(kv.split('=') for kv in opt('--poses').split(','))
    os.makedirs(OUT, exist_ok=True)
    rest_props(P)
    if '--bare' in A:
        render(OUT + '/bare.png')
    mine = set()
    for c in ALL:
        f = make(c, P)
        ex = own_props(c, P)
        nme, _, t = want[c].partition('@')
        pose(f, P, nme, float(t or 0.3))
        mine |= set(f.root.children_recursive) | set(ex)
    # 친구가 일하며 바꾸는 것(비토 책상의 막대, 모루 캔버스의 물감, 쟁반에 쌓인 카드)도 방이 아니라 친구 쪽에 둔다
    mine |= {o for e in P['bars'] + P['dabs'] for o in [e, *e.children_recursive]} | {o for o in bpy.data.objects if o.name.startswith(('dc', 'done'))}
    mine = {o for o in mine if o.type not in ('EMPTY', 'LIGHT', 'CAMERA')}
    print('BUILT', round(time.time() - T0, 1), flush=True)
    r = L.scene().render
    if '--noshade' not in A:
        for o in mine:
            o.visible_camera = False
        render(OUT + '/shade.png')
        for o in mine:
            o.visible_camera = True
    for o in bpy.data.objects:
        if o.type not in ('EMPTY', 'LIGHT', 'CAMERA'):
            o.is_holdout = o not in mine
    r.film_transparent, r.image_settings.color_mode = True, 'RGBA'
    render(OUT + '/rgba.png')
elif DO == 'night':
    rest_props(P)
    who = []
    for c in ALL:
        who.append((make(c, P), LATE[c]))
        own_props(c, P)
    if opt('--cutpx'):
        set_border(tuple(int(v) for v in opt('--cutpx').split(',')))
    os.makedirs(OUT, exist_ok=True)
    N = int(opt('--frames', '48'))
    print('BUILT', round(time.time() - T0, 1), flush=True)
    for i in range(N):
        p = os.path.join(OUT, f'{i:03d}.png')
        if os.path.exists(p):
            continue
        for f, k in who:
            posed(f, P, 'sleep', (i / N + k) % 1)
        render(p)
        print('FRAME', i, round(time.time() - T0, 1), flush=True)
elif DO == 'ground':
    # ground <나갈 그림>   모형이 바탕(흰 화면) 위에 떨구는 그림자만. 모형은 보이지 않고 빛만 가린다
    rest_props(P)
    for o in bpy.data.objects:
        if o.type not in ('EMPTY', 'LIGHT', 'CAMERA') and o.name != 'ground':
            o.visible_camera = False
    bpy.data.objects['ground'].hide_render = False
    sun = bpy.data.objects['sun']                        # 바탕의 그림자는 짧고 부드럽게: 해를 높이 올리고 넓게 편다
    sun.data.angle = math.radians(float(opt('--gsoft', '46')))
    sun.rotation_euler = Vector((0.34, 0.10, -0.93)).to_track_quat('-Z', 'Y').to_euler()
    r = L.scene().render
    r.film_transparent, r.image_settings.color_mode = True, 'RGBA'
    render(OUT)
elif DO == 'loop':
    # loop <폴더> --char c --list work:72,idle:72 [--cam ...]   친구와 제 소품만, 바닥에 진 그림자까지 투명 그림 한 장으로
    c = opt('--char')
    rest_props(P)
    base = os.path.join(OUT, c)
    os.makedirs(base, exist_ok=True)
    f = make(c, P)
    extra = own_props(c, P)
    mine = set(f.root.children_recursive) | set(extra)
    if c == 'bito':
        mine |= {o for e in P['bars'] for o in [e, *e.children_recursive]} | {o for o in bpy.data.objects if o.name.startswith('grid')}
    if c == 'moru':
        mine |= {o for e in P['dabs'] for o in [e, *e.children_recursive]}
    if c == 'solio':
        mine |= {o for o in bpy.data.objects if o.name.startswith('tileled')}
    mine = {o for o in mine if o.type not in ('EMPTY', 'LIGHT', 'CAMERA')}
    for o in bpy.data.objects:
        if o.type not in ('EMPTY', 'LIGHT', 'CAMERA') and o not in mine:
            o.is_shadow_catcher = True
    r = L.scene().render
    r.film_transparent, r.image_settings.color_mode = True, 'RGBA'
    b = [int(v) for v in opt('--box').split(',')] if opt('--box') else crop(cam, c)      # --box: 다른 옷과 똑같은 칸으로 굽는다
    set_border(b)
    json.dump(dict(size=RES, crop=b), open(base + '/crop.json', 'w'))
    print('BUILT', round(time.time() - T0, 1), flush=True)
    for item in opt('--list').split(','):
        nme, N = item.split(':')
        N = int(N)
        d = os.path.join(base, 'night' if EVE and nme == 'sleep' else nme)          # 낮에 자는 몸짓과 섞이지 않게 저녁의 잠은 제 이름을 갖는다
        os.makedirs(d, exist_ok=True)
        for i in (range(0, N, int(opt('--step', '1'))) if not opt('--at') else [int(float(x) * N) for x in opt('--at').split('+')]):
            p = os.path.join(d, f'{i:03d}.png')
            if os.path.exists(p):
                continue
            posed(f, P, nme, (i / N + (LATE[c] if EVE and nme == 'sleep' else 0)) % 1)
            render(p)
        print('POSE', c, nme, round(time.time() - T0, 1), flush=True)
elif DO == 'clip':
    # --list work:72,alert:48 …  첫 칸 none은 친구 없는 대조본(가림막을 뽑는 데 쓴다)
    c, only = opt('--char'), opt('--at')
    box = [int(v) for v in opt('--box').split(',')] if opt('--box') else None        # --box: 이 네모만 다시 굽는다(가림막과 대조본은 옛것을 쓴다)
    rest_props(P)
    set_border(box or crop(cam, c))
    base = os.path.join(OUT, c)
    os.makedirs(base, exist_ok=True)
    if not os.path.exists(base + '/none.png') and not only and not box:
        render(base + '/none.png')
    f = make(c, P)
    extra = own_props(c, P)
    print('BUILT', round(time.time() - T0, 1), flush=True)
    for item in opt('--list').split(','):
        nme, N = item.split(':')
        N = int(N)
        d = os.path.join(base, nme)
        os.makedirs(d, exist_ok=True)
        cut = c != 'mongle' and not box      # 몽글은 벽, 바닥과 색이 멀고 맨 뒤에 앉아 바탕과의 차이만으로 깨끗이 오려진다
        idx = range(N) if not only else [int(float(x) * N) for x in only.split('+')]
        for i in idx:
            p, a = os.path.join(d, f'{i:03d}.png'), os.path.join(d + '_a', f'{i:03d}.png')
            if os.path.exists(p) and (not cut or os.path.exists(a)):
                continue
            posed(f, P, nme, i / N)
            if not os.path.exists(p):
                render(p)
            if cut and not os.path.exists(a):
                silhouette(f, extra, a)
        print('POSE', c, nme, round(time.time() - T0, 1), flush=True)
print('DONE', DO, OUT, round(time.time() - T0, 1))
