# 솔리오 사무실 — 창가 스튜디오에 여섯 친구의 자리를 짓고, 바탕 한 장과 상태별 고리를 굽는다 (Blender 5.3.1, Cycles)
# blender -b --factory-startup -P office.py -- <일> [값…]
#   still <png> [--poses mongle=work@0.3,...] [--res 1280x800] [--samples 64] [--only a,b]
#   plate <png>                                 친구 없는 바탕
#   clip  <폴더> --char c --list work:72,alert:48,idle:72,joy:48,sleep:48   그 친구의 자리만 잘라 굽는다. 장마다 친구만 오린 실루엣(<자세>_a)도 함께 굽는다
#         이미 있는 장은 건너뛰므로, 한 친구의 목록을 나눠 여러 갈래로 동시에 돌려도 된다
#   tray  <폴더> --meta <json>                  오늘 목록 쟁반 0~6장, 맨 위 카드의 임자마다
#   cards <폴더>                                날아가는 카드(투명)
#   meta  <json>                                이름표, 누를 칸, 자른 칸 좌표
import sys, os, math, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view
import lib3d as L
import friends as FR

A = sys.argv[sys.argv.index('--') + 1:]


def opt(k, d=None):
    return A[A.index(k) + 1] if k in A else d


DO, OUT = A[0], A[1]
RES = tuple(int(v) for v in opt('--res', '2560x1600').split('x'))
SAMPLES = int(opt('--samples', '96'))
T0 = time.time()
Z0 = 0.24          # 뒤 단의 높이
tau = 2 * math.pi

# 친구 자리 (x, y, z, 바라보는 쪽)
SPOT = {
    'mongle': (-2.42, 0.95, Z0, 14),
    'yuzu': (-0.12, 0.98, Z0 + 0.16, 6),       # 낮은 의자 위
    'moru': (1.04, 1.52, Z0, -4),
    'noya': (2.58, 1.00, Z0, -10),
    'bito': (-1.74, -1.40, 0.0, -9),
    'solio': (1.70, -1.52, 0.0, 4),
}
SIZE = dict(bito=1.06, solio=0.86)
UP = 9      # 카메라가 위에 있으니 다들 조금 올려다본다
# 자리마다 잘라 구울 공간(친구, 소품, 그림자): x0, x1, y0, y1, z0, z1
BOX = {
    'mongle': (-3.25, -0.98, 0.35, 1.85, Z0, Z0 + 1.28),
    'yuzu': (-0.92, 0.90, 0.05, 1.80, Z0, Z0 + 1.56),
    'moru': (0.10, 2.20, 0.45, 2.25, Z0, Z0 + 1.62),
    'noya': (1.76, 3.75, 0.40, 2.36, Z0, Z0 + 1.46),
    'bito': (-2.60, -0.36, -2.40, -0.80, 0.0, 1.36),
    'solio': (0.80, 2.98, -2.26, -0.85, 0.0, 1.50),
}


# ───────────── 방
def build_room():
    wall = L.plaster('wall', '#D6CDBF', var=0.06)
    floor = L.plaster('floor', '#CFC5B5', var=0.06, scale=0.8)
    stone = L.plaster('stone', '#D9D2C5', scale=1.4)
    L.rbox('floor', (16, 14, 0.4), 0.02, floor, None, (0, -2.0, -0.2))
    L.rbox('step', (16, 3.2, Z0 + 0.2), 0.022, stone, None, (0, 1.55, (Z0 - 0.2) / 2))
    back = L.rbox('back', (16, 0.8, 6.0), 0.02, wall, None, (0, 2.75, 2.6))
    back.modifiers.clear()
    nx, nw, nz, nh = -1.28, 1.42, Z0 + 1.02, 0.66       # 벽감
    cut = L.rbox('cut', (nw, 0.72, nh), 0.03, None, None, (nx, 2.36, nz))
    cut.hide_render = True
    bo = back.modifiers.new('n', 'BOOLEAN')
    bo.object, bo.operation, bo.solver = cut, 'DIFFERENCE', 'EXACT'
    bv = back.modifiers.new('b', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.016, 4, 'ANGLE'
    # 왼쪽은 바닥까지 내려오는 큰 창. 창살 그림자가 방을 가로지른다
    frame = L.mat('frame', '#3A3733', rough=0.5, spec=0.4)
    X = -4.05
    L.rbox('sill', (0.5, 16, 0.34), 0.02, stone, None, (X, -3.0, 0.17))
    for k in range(9):
        y = 2.25 - 1.28 * k
        L.rbox(f'mul{k}', (0.09, 0.085, 7), 0.012, frame, None, (X, y, 3.6))
    for k, z in enumerate((1.75, 3.35, 4.95)):
        L.rbox(f'tran{k}', (0.07, 16, 0.07), 0.012, frame, None, (X, -3.0, z))
    # 벽감의 도자기
    cream = L.mat('cream', '#EFE7DA', rough=0.42, spec=0.45, coat=0.18, coat_rough=0.25)
    sage = L.mat('sage', '#A9B39B', rough=0.55, spec=0.4, coat=0.08)
    clay = L.mat('clay', '#B98468', rough=0.75, spec=0.3)
    by, bz = 2.18, nz - nh / 2
    sp = FR.smooth_prof
    L.lathe('vase1', sp([(0.052, 0.44), (0.044, 0.40), (0.040, 0.34), (0.072, 0.27), (0.118, 0.18), (0.122, 0.09), (0.086, 0.01), (0.07, 0.0)], 30), cream, None, (nx - 0.42, by, bz), seg=72)
    L.lathe('vase2', sp([(0.085, 0.215), (0.078, 0.205), (0.112, 0.16), (0.135, 0.10), (0.118, 0.03), (0.075, 0.0)], 24), clay, None, (nx - 0.10, by + 0.03, bz), seg=72)
    L.lathe('vase3', sp([(0.032, 0.30), (0.026, 0.27), (0.026, 0.20), (0.056, 0.14), (0.070, 0.07), (0.050, 0.0)], 24), sage, None, (nx + 0.16, by - 0.02, bz), seg=72)
    for i, (w, c, r) in enumerate(((0.30, '#D8CDBB', 3), (0.27, '#8F9A86', -5), (0.25, '#C9A98B', 2))):
        L.rbox(f'book{i}', (w, 0.21, 0.045), 0.006, L.mat(f'book{i}', c, rough=0.7), None, (nx + 0.46, by, bz + 0.023 + 0.047 * i), rot=(0, 0, math.radians(r)))
    # 창가 올리브나무
    pot = L.lathe('pot', sp([(0.200, 0.40), (0.188, 0.395), (0.205, 0.33), (0.205, 0.18), (0.170, 0.03), (0.150, 0.0)], 24), cream, None, (-3.42, 1.88, Z0), seg=80)
    L.cyl('soil', 0.185, 0.02, L.mat('soil', '#4A3A2E', rough=1), None, (-3.42, 1.88, Z0 + 0.36))
    tree((-3.42, 1.88, Z0 + 0.36))
    return dict(cream=cream, sage=sage, clay=clay, stone=stone)


def tree(base):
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
                    leaf(p, (d * 0.6 + side * 0.9), Vector((0, 0, 1)) + side * 0.3, 0.105 * (0.8 + 0.5 * rng.random()))
        L.tube('twig', pts, r, bark, None, radii=[1 - 0.55 * i / n_ for i in range(n_ + 1)], res=3)
    branch(B, Vector((0.05, -0.04, 1)), 0.95, 0.020, 2)
    branch(B + Vector((0.03, 0, 0)), Vector((0.36, -0.22, 0.9)), 0.78, 0.014, 2)
    L.mesh('leaves', V, F, leafm, None, attr=R, subsurf=1)


def lights():
    w = bpy.data.worlds.new('W')
    L.scene().world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']
    bg.inputs[0].default_value = L.lin('#D3D7DC')
    bg.inputs[1].default_value = 0.42
    L.lamp('sun', 'SUN', 5.2, (1.0, 0.875, 0.725), aim=(0.60, 0.26, -0.76), angle=math.radians(1.6))
    L.lamp('win', 'AREA', 420, (0.92, 0.96, 1.0), loc=(-6.4, -1.6, 3.4), aim=(0.3, -0.2, 0.3), size=5.5, size_y=4.5)
    L.lamp('soft', 'AREA', 90, (1.0, 0.95, 0.88), loc=(4.2, -6.5, 5.2), aim=(0, -0.2, 0.4), size=4.0)


AZ, EL, LENS, DIST, AIM = math.radians(9), math.radians(27), 58, 11.2, (0.02, 0.06, 0.52)


def make_camera():
    d = Vector((math.sin(AZ) * math.cos(EL), -math.cos(AZ) * math.cos(EL), math.sin(EL)))
    return L.camera(Vector(AIM) + d * DIST, AIM, LENS, fstop=1.25, focus=(0.1, -0.35, 0.5))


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
        c, h = (-1.50, 0.98), 0.40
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
        c, h = (-0.12, 0.45), 0.40
        z = Z0 + h
        table('ytable', 1.28, 0.56, h, c, Z0)
        L.lathe('ystool', FR.smooth_prof([(0.235, 0.158), (0.262, 0.150), (0.270, 0.130), (0.262, 0.100), (0.205, 0.050), (0.215, 0.006), (0.200, 0.0)], 24), L.oak('Z'), None, (c[0], 0.98, Z0), seg=72)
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
        # 연필꽂이
        L.lathe('cup', [(0.050, 0.125), (0.045, 0.122), (0.047, 0.06), (0.044, 0.004), (0.036, 0.0)], L.mat('clay', '#B98468', rough=0.75, spec=0.3), None, (c[0] - 0.47, c[1] + 0.02, z), seg=48)
        for i, (dx, dy, col) in enumerate(((0.16, 0.08, '#3F5A70'), (-0.14, 0.10, '#D9B04C'), (0.02, -0.16, '#E9E0D0'))):
            L.cyl(f'pen{i}', 0.0085, 0.22, L.mat('pen' + col, col, rough=0.5), None, (c[0] - 0.47 + dx * 0.10, c[1] + 0.02 + dy * 0.10, z + 0.135), rot=(-dy, dx, 0), seg=20)
    if 'moru' in which:
        oak, oakz = L.oak('X'), L.oak('Z')
        g = L.empty('easel', (1.69, 0.71, Z0), None, rot=(0, 0, math.radians(-24)))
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
        b = L.empty('board', (2.36, 2.335, Z0 + 1.10), None)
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
        c, h = (-1.72, -2.03), 0.33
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
        c, h = (1.74, -2.00), 0.20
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


TR = (0.02, -1.98)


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


class Tail:
    """노야 꼬리: 몸을 감은 고리를 따라 끝으로 갈수록 크게 휜다(털도 함께). 좌우를 뒤집어 끝이 오른쪽에 오고, 끝에 작은 홍보 팻말을 쥔다."""
    GRIP = np.array([[-0.418, 0.012, 0.150]], np.float32)

    def __init__(self, f):
        self.items = []
        for ob in f.parts['tail'] + f.parts['tip']:
            d = ob.data
            if ob.type == 'MESH':
                co = np.empty(len(d.vertices) * 3, np.float32)
                d.vertices.foreach_get('co', co)
                d.flip_normals()
                self.items.append((d, co.reshape(-1, 3).copy(), 'M'))
            else:
                co = np.empty(len(d.points) * 3, np.float32)
                d.position_data.foreach_get('vector', co)
                self.items.append((d, co.reshape(-1, 3).copy(), 'H'))
        g = self.sign = L.empty('sign', (0, 0, 0), f.body)
        cream = L.mat('cardcream', '#FBF6EC', rough=0.85)
        L.cyl('sign_stick', 0.0115, 0.50, L.oak('Z'), g, (0, 0, 0.185), bevel=0.003, seg=24)
        L.rbox('sign_card', (0.300, 0.020, 0.230), 0.012, L.mat('signcoral', '#E58B74', rough=0.7, spec=0.3), g, (0, -0.014, 0.500))
        face = lambda x, z_: (Vector((x, -0.0245, z_)), Vector((0, -1, 0)))
        L.patch('sign_dot', L.shift(L.oval(0.104, 0.104), -0.062, 0.512), face, cream, g, lift=0.001)
        for k, (w, z) in enumerate(((0.098, 0.538), (0.098, 0.506), (0.062, 0.474))):
            L.rbox(f'sign_l{k}', (w, 0.002, 0.015), 0.001, cream, g, (0.022 + w / 2, -0.0248, z))

    @staticmethod
    def bend(r, swing, lift):
        a = np.degrees(np.arctan2(r[:, 1], r[:, 0]))
        a = np.where(a > 140, a - 360, a)
        w = np.clip((-75 - a) / 95, 0, 1)
        w = w * w * (3 - 2 * w)
        th = np.radians(swing) * w
        q = r.copy()
        q[:, 0] = -(r[:, 0] * np.cos(th) - r[:, 1] * np.sin(th))
        q[:, 1] = r[:, 0] * np.sin(th) + r[:, 1] * np.cos(th)
        q[:, 2] = r[:, 2] + lift * w
        return q.astype(np.float32)

    def set(self, swing, lift, roll=0.0, sign=True):
        """swing: 꼬리 끝이 앞뒤로 도는 각, lift: 들리는 높이, roll: 팻말이 좌우로 기우는 각"""
        for o in self.sign.children_recursive:
            o.hide_render = not sign
        self.sign.location = self.bend(self.GRIP, swing, lift)[0]
        self.sign.rotation_euler = (math.radians(-4), math.radians(3 + roll), math.radians(4))
        for d, r, kind in self.items:
            q = self.bend(r, swing, lift)
            if kind == 'M':
                d.vertices.foreach_set('co', q.ravel())
                d.update()
            else:
                d.position_data.foreach_set('vector', q.ravel())
                d.update_tag()


def pose(f, P, name, t):
    c = f.id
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
        hands = {s: Vector((s * 0.140, -0.565, 0.735)) for s in (-1, 1)}     # 두 손으로 입가를 가린다
        poles = {}
        B, tipl = P['mbrush'], P['mbrush_len']
        cv = P['canvas']
        size = [0.0] * 3
        stick = None
        if name == 'work':        # 작은 붓으로 톡톡 찍고, 물러나 손 뒤에서 사장님을 곁눈질한다
            yaw = -12
            d = 1 - seg(t, 0.52, 0.64) * (1 - seg(t, 0.88, 0.99))
            f.look(36 * d + 4 * (1 - d), -13 * d + 5 * (1 - d))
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
            hands[-1] = Vector((-0.125, -0.565, 0.715))
        elif name == 'alert':     # 두 손으로 눈을 가렸다가 손 하나를 내려 빼꼼 본다
            yaw = 2
            k = seg(t, 0.0, 0.17) * (1 - seg(t, 0.84, 1.0))
            q = seg(t, 0.36, 0.48) * (1 - seg(t, 0.80, 0.92))
            f.look(-34 + 38 * k, 4 * k)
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
            f.look(-35 + 41 * k, 5 * k)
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
        for e, k in zip(P['dabs'], size):
            e.scale = (max(k, 1e-4),) * 3
    elif c == 'noya':
        eye = dict(work='chic', alert='alert', idle='chic', joy='chic', sleep='sleep')[name]
        hx, hy, hz = f.head_rest
        head = lambda nod=0, roll=0, turn=0: setattr(f.head, 'rotation_euler', (hx + math.radians(nod - UP - 5), hy + math.radians(roll), math.radians(turn)))
        T = P['tail']
        curl = name == 'sleep'
        for ob in f.parts['sit']:
            ob.hide_render = curl
        for ob in f.parts['curl']:
            ob.hide_render = not curl
        f.head.location = f.head_loc
        for pin, r in P['cards']:
            pin.rotation_euler = (0, r, 0)
        if name == 'work':        # 고개는 그대로 두고 꼬리로 팻말만 건성으로 흔든다. 뒤 알림판의 카드가 살랑인다
            yaw = -6
            T.set(3 * math.sin(tau * t), 0.035 + 0.020 * math.sin(tau * 2 * t), 11 * math.sin(tau * 2 * t))
            head(0.6 * math.sin(tau * t), 1.0, -3)
            set_body(f, 0, 1 + 0.006 * br)
            if 0.40 < t < 0.47:
                eye = 'sleep'
            for i, (pin, r) in enumerate(P['cards']):
                k = (t - i * 0.25) % 1.0
                pin.rotation_euler = (math.radians(-7) * bell(k, 0, 0.30), r + math.radians(7) * math.sin(tau * 3 * k) * max(0, 1 - k * 2.2), 0)
        elif name == 'alert':
            yaw = 4
            T.set(3 * math.sin(tau * 2 * t), 0.085 + 0.02 * math.sin(tau * 2 * t), 13 * math.sin(tau * 3 * t))
            z, sq = hop(t, 0, 0.5, 0.03)
            head(-5, 8 - 4 * math.sin(tau * t), 4)
            set_body(f, z, sq)
        elif name == 'joy':
            yaw = 2
            T.set(4 * math.sin(tau * 2 * t), 0.11 + 0.04 * math.sin(tau * 2 * t + 1), 15 * math.sin(tau * 2 * t))
            z, sq = hop(t, 0.02, 0.5, 0.07)
            head(-7 + 3 * math.sin(tau * 2 * t), 7 * math.sin(tau * t), 5)
            set_body(f, z, sq)
        elif name == 'sleep':
            yaw = 2
            T.set(0, 0.0, 0, False)
            f.head.location = (-0.235, -0.165, 0.222 + 0.004 * br)
            head(-5 + 0.8 * br, -9, -2)
            set_body(f, 0, 1.0)
            f.parts['curl_g'].scale = (1 + 0.004 * br, 1 + 0.004 * br, 1 + 0.020 * br)
        else:
            T.set(2 * math.sin(tau * t), 0.010 + 0.010 * math.sin(tau * t + 1), 4 * math.sin(tau * t))
            head(0, 2.5 * math.sin(tau * t), 4 * math.sin(tau * t - 0.8))
            set_body(f, 0, 1 + 0.008 * br)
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
            xs = [-0.30, -0.10, 0.13, 0.36]      # 왼쪽은 모루의 이름표에 닿지 않을 만큼만 간다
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
    # 깜빡임: 빛나는 눈과 고양이 눈만, 고리마다 한 번
    if name in ('idle', 'alert') and c in ('noya', 'bito', 'solio') and 0.56 < t < 0.605:
        eye = 'sleep'
    f.show(eye)
    f.root.rotation_euler = (0, 0, math.radians(yaw))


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


def make(c, P):
    x, y, z, yaw = SPOT[c]
    f = FR.MAKE[c](None, (x, y, z), SIZE.get(c, 1.0))
    f.base_z = f.body.location.z
    if c == 'noya':
        P['tail'] = Tail(f)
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
HEAD = dict(mongle=1.03, yuzu=1.30, moru=1.50, noya=1.42, bito=1.17, solio=1.38)

L.reset()
L.setup_render(RES, SAMPLES, look='AgX - Medium High Contrast', exposure=0.02)
if DO == 'cards':
    L.setup_render((480, 480), SAMPLES, transparent=True, exposure=0.10)
    lights()
    cam = make_camera()
    for c in ALL:
        for o in [o for o in bpy.data.objects if o.name.startswith(('dc', 'CARD'))]:
            bpy.data.objects.remove(o)
        g = L.empty('CARD', AIM, None, rot=(0, 0, math.radians(-5)))
        done_card(g, 0, TINT[c])
        cam.data.lens = 58 * 8.4
        cam.data.dof.use_dof = False
        render(os.path.join(OUT, f'card_{c}.png'))
    print('DONE cards', round(time.time() - T0, 1))
    sys.exit(0)

build_room()
lights()
cam = make_camera()
P = props(ALL)
tray(int(opt('--tray', '0')))
bpy.context.view_layer.update()

if DO == 'meta':
    m = dict(size=RES, friends={}, tray=dict(zip('xy', px(cam, (*TR, 0.16)))))
    for c in ALL:
        x, y, z, _ = SPOT[c]
        b = crop(cam, c)
        top, foot = px(cam, (x, y, z + HEAD[c])), px(cam, (x, y, z))
        hw = dict(mongle=0.56, yuzu=0.46, moru=0.66, noya=0.48, bito=0.40, solio=0.50)[c]
        l, r = px(cam, (x - hw, y, z + 0.4)), px(cam, (x + hw, y, z + 0.4))
        label = px(cam, dict(mongle=(-1.52, 0.30, Z0), yuzu=(-0.12, 0.02, Z0), moru=(1.04, 0.42, Z0), noya=(2.60, 0.36, Z0), bito=(-1.72, -2.46, 0), solio=(1.74, -2.30, 0))[c])
        m['friends'][c] = dict(crop=b, top=top, foot=foot, left=l[0], right=r[0], label=label)
    tb = [px(cam, (TR[0] + sx * 0.60, TR[1] + sy * 0.44, z)) for sx in (-1, 1) for sy in (-1, 1) for z in (0, 0.42)]
    W, H = RES
    m['tray']['label'] = px(cam, (TR[0], TR[1] - 0.42, 0))
    m['tray']['crop'] = [math.floor(min(u for u, _ in tb) * W / 8) * 8, math.floor(min(v for _, v in tb) * H / 8) * 8,
                         math.ceil(max(u for u, _ in tb) * W / 8) * 8, math.ceil(max(v for _, v in tb) * H / 8) * 8]
    json.dump(m, open(OUT, 'w', encoding='utf-8'), indent=1)
    print('META', OUT)
elif DO == 'plate':
    rest_props(P)
    render(OUT)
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
    only = only.split(',') if only else ALL
    rest_props(P)
    for c in only:
        f = make(c, P)
        own_props(c, P)
        nme, _, t = want[c].partition('@')
        pose(f, P, nme, float(t or 0.3))
    print('BUILT', round(time.time() - T0, 1))
    if opt('--crop'):
        set_border(crop(cam, opt('--crop')))
    render(OUT)
elif DO == 'clip':
    # --list work:72,alert:48 …  첫 칸 none은 친구 없는 대조본(가림막을 뽑는 데 쓴다)
    c, only = opt('--char'), opt('--at')
    rest_props(P)
    set_border(crop(cam, c))
    base = os.path.join(OUT, c)
    os.makedirs(base, exist_ok=True)
    if not os.path.exists(base + '/none.png') and not only:
        render(base + '/none.png')
    f = make(c, P)
    extra = own_props(c, P)
    print('BUILT', round(time.time() - T0, 1), flush=True)
    for item in opt('--list').split(','):
        nme, N = item.split(':')
        N = int(N)
        d = os.path.join(base, nme)
        os.makedirs(d, exist_ok=True)
        cut = c not in ('mongle', 'solio')      # 둘은 벽, 바닥과 색이 멀어 바탕과의 차이만으로 깨끗이 오려진다
        idx = range(N) if not only else [int(float(x) * N) for x in only.split('+')]
        for i in idx:
            p, a = os.path.join(d, f'{i:03d}.png'), os.path.join(d + '_a', f'{i:03d}.png')
            if os.path.exists(p) and (not cut or os.path.exists(a)):
                continue
            pose(f, P, nme, i / N)
            render(p)
            if cut:
                silhouette(f, extra, a)
        print('POSE', c, nme, round(time.time() - T0, 1), flush=True)
print('DONE', DO, OUT, round(time.time() - T0, 1))
