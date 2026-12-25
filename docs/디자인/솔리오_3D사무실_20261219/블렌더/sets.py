# 솔리오 사무실의 갈아입는 한 벌(시안): 방
# 카메라, 빛의 방향, 가구의 자리는 기본 방과 같다. 바꾸는 것은 다섯 가지뿐이다: 나무, 벽, 바닥, 러그, 벽감과 장 위의 물건
import math
import numpy as np
import bpy
from mathutils import Vector, Matrix, noise
import lib3d as L
import friends as FR

WALL, Z0, STEP = 2.42, 0.24, -0.36
CAB = (4.55, WALL - 0.30, 1.30, 0.80)          # 오른쪽 장: 가운데 x, y, 너비, 높이
NICHE = (-1.52, 1.50, Z0 + 0.92, 0.54)          # 벽감: 가운데 x, 너비, 가운데 z, 높이
MINI = dict(x0=-4.62, x1=5.10, cab=(4.38, WALL - 0.30, 1.16, 0.80))      # 멀리서 보는 사무실 모형(office.py의 --mini): 벽의 왼쪽과 오른쪽 끝, 장

SET = {
    'walnut': dict(
        oak=('#66493A', '#3A281F', '#826250'),
        paint=dict(wall='#7E7B68', frame='#4E3A2F', cream='#E4D8C2', sage='#5F6B57', clay='#8C4B36', opal='#2F5B49', ledger='#6B2F2B', linen='#EDE4D3'),
        rug=('#BDB19B', '#CBBFA9', '#D8CDB8')),
    'bakery': dict(
        oak=('#D6B587', '#B18A5A', '#E3C79E'),
        paint=dict(wall='#B4A28E', frame='#EFE8DB', cream='#F1E9DC', sage='#9FAE9B', clay='#B9714C', opal='#F5ECDC', ledger='#8A5A3E'),
        rug=('#DCCFB8', '#E8DDC9', '#F1E9DA')),
}
NOW = None
FLOOR = ('#5C4335', '#38271E', '#75594A')      # 호두나무 마루: 가운데, 짙은 결, 밝은 결
TILE = ('#E4D7C0', '#B7A081')                  # 모형 빵집의 판돌 바닥과 이음
MINI_PAINT = dict(walnut={}, bakery=dict(wall='#B69E80'))
MINI_RUG = dict(bakery=('#C6AC8B', '#D2BB9B', '#DDCAAE'))
FELT = dict(walnut=dict(infelt=('#8F8A76', '#A39E8A', '#777361')), bakery=dict(infelt=('#D3BF9E', '#E2D1B4', '#BDA782')))      # 건네는 바구니의 펠트


def wood(axis, tones, name='oak'):
    tone, dark, light = tones
    m, n = L.new_mat(f'{name}_{axis}', tone, rough=0.44, spec=0.42, coat=0.20, coat_rough=0.30)
    if n is None:
        return m
    long, cross = 0.55, 8.0
    sc = {'X': (long, cross, cross), 'Y': (cross, long, cross), 'Z': (cross, cross, long)}[axis]
    ring = n.noise(n.coord('Object', scale=sc), 1.4, 5, 0.58, 1.7)
    fine = n.noise(n.coord('Object', scale=tuple(s * (1 if s == long else 5) for s in sc)), 2.5, 7, 0.62)
    col = n.ramp(ring, [(0.30, dark), (0.50, tone), (0.73, light)])
    col = n.mix(0.38, col, n.ramp(fine, [(0.34, dark), (0.62, tone)]))
    n.to('Base Color', col)
    n.to('Normal', n.bump(fine, 0.12, 0.01))
    return m


def planks(name, tones, wide=0.34, long=2.9, rough=0.36):
    """넓은 마루널. 널마다 색과 결이 조금씩 다르고 이음은 가늘다."""
    tone, dark, light = tones
    m, n = L.new_mat(name, tone, rough=rough, spec=0.45, coat=0.22, coat_rough=0.26)
    if n is None:
        return m
    v = n.coord('Object')
    br = n.node('ShaderNodeTexBrick', offset=0.37, offset_frequency=2, squash=1.0)
    L.setv(br, Scale=1.0, Mortar_Size=0.0035, Mortar_Smooth=0.25, Bias=0.0, Brick_Width=long, Row_Height=wide,
           Color1=(0, 0, 0, 1), Color2=(1, 1, 1, 1), Mortar=(0, 0, 0, 1))
    n.link(v, L.sock(br, 'Vector'))
    pick, gap = L.sock(br, 'Color', True), L.sock(br, 'Fac', True)
    # 널마다 결을 다른 자리에서 뜬다
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(v, L.sock(sep, 'Vector'))
    cmb = n.node('ShaderNodeCombineXYZ')
    n.link(n.math('MULTIPLY', L.sock(sep, 'X', True), 0.42), cmb.inputs[0])
    n.link(n.math('MULTIPLY', L.sock(sep, 'Y', True), 6.0), cmb.inputs[1])
    n.link(n.math('MULTIPLY', pick, 37.0), cmb.inputs[2])
    p = cmb.outputs[0]
    ring = n.noise(p, 1.5, 5, 0.58, 1.6)
    c2 = n.node('ShaderNodeMapping')
    L.sock(c2, 'Scale').default_value = (1.0, 5.0, 1.0)
    n.link(p, L.sock(c2, 'Vector'))
    fine = n.noise(L.sock(c2, 'Vector', True), 2.6, 7, 0.62)
    col = n.ramp(ring, [(0.30, dark), (0.52, tone), (0.76, light)])
    col = n.mix(0.34, col, n.ramp(fine, [(0.34, dark), (0.62, tone)]))
    col = n.mix(n.math('MULTIPLY_ADD', pick, 0.34, 0.0), col, dark)          # 널마다 짙고 옅음
    col = n.mix(gap, col, tuple(x * 0.35 for x in L.lin(dark)[:3]))
    n.to('Base Color', col)
    n.to('Normal', n.bump(n.math('SUBTRACT', n.math('MULTIPLY', fine, 0.25), n.math('MULTIPLY', gap, 1.0)), 0.30, 0.006))
    return m


def slabs(name, color, joint, size=0.74, gap=0.006):
    """넓은 판돌 바닥. 이음은 가늘고 색 차이는 옅다."""
    m, n = L.new_mat(name, color, rough=0.46, spec=0.45)
    if n is None:
        return m
    c = L.lin(color)
    v = n.coord('Object')
    br = n.node('ShaderNodeTexBrick', offset=0.5, offset_frequency=2, squash=1.0)
    L.setv(br, Scale=1.0, Mortar_Size=gap, Mortar_Smooth=0.35, Bias=0.0, Brick_Width=size * 1.5, Row_Height=size,
           Color1=tuple(x * 0.94 for x in c[:3]) + (1,), Color2=tuple(min(1, x * 1.05) for x in c[:3]) + (1,), Mortar=L.lin(joint))
    n.link(v, L.sock(br, 'Vector'))
    big = n.noise(v, 1.3, 6, 0.62, 0.8)
    col = n.mix(0.28, L.sock(br, 'Color', True), n.ramp(big, [(0.3, tuple(x * 0.84 for x in c[:3])), (0.72, tuple(min(1, x * 1.08) for x in c[:3]))]))
    n.to('Base Color', col)
    n.to('Normal', n.bump(n.math('SUBTRACT', n.math('MULTIPLY', n.noise(v, 24, 5, 0.6), 0.10), L.sock(br, 'Fac', True)), 0.25, 0.006))
    return m


def install(name, mini=False):
    """방을 짓기 전에 색과 재질을 갈아 끼운다."""
    global NOW, TILE
    NOW = C = SET[name]
    if mini:
        C['paint'].update(MINI_PAINT[name])
        C['rug'] = MINI_RUG.get(name, C['rug'])
    mat0, new0, plaster0 = L.mat, L.new_mat, L.plaster
    P = C['paint']
    L.mat = lambda nm, color, *a, **kw: mat0(nm, P.get(nm, color), *a, **kw)
    L.new_mat = lambda nm, color, *a, **kw: new0(nm, P.get(nm, color), *a, **kw)
    L.oak = lambda axis='X', tone=None, name='oak': wood(axis, C['oak'])

    def plaster(nm, color, **kw):
        if name == 'walnut' and nm in ('floor', 'stone'):
            return lay('planks', FLOOR)
        if name == 'bakery' and nm in ('floor', 'stone'):
            return slabs('slabs_' + nm, '#C6AD8F' if nm == 'floor' else '#D6C3A8', '#A78D70')
        return plaster0(nm, P.get(nm, color), **kw)
    L.plaster = plaster
    wool0 = L.wool
    L.wool = lambda nm, color, light=None, dark=None, scale=9.0: wool0(nm, *(FELT[name].get(nm) or (color, light, dark)), scale)
    lay = planks
    globals()['planks'] = lambda nm, tones, **kw: (lay(nm, FLOOR, **kw) if name == 'walnut' else slabs('slabs_floor', *TILE, gap=0.011)) if nm == 'planks' else lay(nm, tones, **kw)


def drop(*heads):
    for o in [o for o in bpy.data.objects if o.name.startswith(heads)]:
        bpy.data.objects.remove(o)


def awning(cx, w, z1, z0, deep, cloths, n=9, hem=0.115):
    """빵 칸 위의 천 차양. 넓은 줄 몇 개뿐인 천이 벽에서 앞으로 완만하게 내려오고, 끝자락은 곧게 떨어진다."""
    nx, U = n * 8, 14
    path = [(WALL - 0.012 - deep * u, z1 + (z0 - z1) * u + 0.030 * math.sin(math.pi * u)) for u in np.linspace(0, 1, U)]
    path += [(WALL - 0.012 - deep - 0.006 * k, z0 - hem * k) for k in (0.12, 0.5, 1.0)]
    V, F, M = [], [], []
    for j, (y, z) in enumerate(path):
        for i in range(nx + 1):
            t = (i / 8) % 1.0
            sag = math.sin(math.pi * t) * (0.012 if j < U else 0.012 * (1 - (j - U + 1) * 0.2))      # 살대 사이로 살짝 처진다
            V.append((cx - w / 2 + w * i / nx, y - (sag * 0.7 if j >= U else 0), z - (sag if 0 < j < U else 0)))
    for j in range(len(path) - 1):
        for i in range(nx):
            a = j * (nx + 1) + i
            F.append((a, a + 1, a + nx + 2, a + nx + 1))
            M.append((i // 8) % 2)
    ob = L.mesh('awning', V, F, cloths[0], None)
    ob.data.materials.append(cloths[1])
    for q, k in zip(ob.data.polygons, M):
        q.material_index = k
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = 0.010, 0
    for s in (-1, 1):                         # 옆을 막는 세모 천
        x = cx + s * (w / 2 - 0.004)
        side = [(x, y, z) for y, z in path[:U]]
        L.mesh(f'awn_side{s}', side + [(x, WALL - 0.012, z0)], [tuple(range(U + 1)) if s > 0 else tuple(reversed(range(U + 1)))], cloths[0], None, smooth=False)
    L.rbox('awn_bar', (w + 0.05, 0.034, 0.050), 0.010, L.oak('X'), None, (cx, WALL - 0.014, z1 + 0.012))
    L.tube('awn_rod', [(cx - w / 2 + 0.01, WALL - 0.02 - deep, z0 + 0.004), (cx + w / 2 - 0.01, WALL - 0.02 - deep, z0 + 0.004)], 0.012, L.mat('brass', '#D2AC62', rough=0.28, metal=1.0), None, res=4)


def peel(at, turn=0.0):
    """벽에 건 나무 빵 삽. 손잡이 끝의 가죽 끈으로 놋쇠 못에 걸린다."""
    g = L.empty('peel', at, None, rot=(0, math.radians(turn), 0))
    oak = L.oak('Z')
    flat = lambda x, z: (Vector((x, 0, z)), Vector((0, -1, 0)))
    out = [(x * (1 - 0.16 * smooth01((z + 0.02) / 0.20)), z) for x, z in L.rrect(0.30, 0.38, 0.085)]
    b = L.patch('peel_b', L.shift(out, 0, -0.745), flat, oak, g, lift=0.0)
    so = b.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = 0.016, 1
    bv = b.modifiers.new('b', 'BEVEL')
    bv.width, bv.segments, bv.limit_method = 0.004, 3, 'ANGLE'
    L.rbox('peel_h', (0.034, 0.020, 0.52), 0.009, oak, g, (0, -0.010, -0.335))
    L.tube('peel_s', [(-0.008, -0.010, -0.085), (-0.013, -0.012, -0.03), (0.0, -0.012, 0.004), (0.013, -0.012, -0.03), (0.008, -0.010, -0.085)], 0.0042, L.mat('strap', '#6B4A33', rough=0.7), g, res=4)
    L.ball('peel_n', 0.013, L.mat('brass', '#D2AC62', rough=0.28, metal=1.0), g, (0, -0.014, 0.004))
    return g


def smooth01(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def loaf(name, at, turn=0.0, k=1.0):
    """봉우리가 셋인 식빵. 윗면은 짙게 구워지고 옆은 틀에 닿아 옅다."""
    g = L.empty(name, at, None, rot=(0, 0, math.radians(turn)))
    g.scale = (k,) * 3
    L.rbox(name + '_b', (0.158, 0.330, 0.125), 0.026, crust('crust_side', '#B87B41', '#D7A266', '#E9C18A', 0.0), g, (0, 0, 0.0625))
    L.clay(name + '_t', [('ball', (0, -0.104 + 0.104 * i, 0.128), (0.092, 0.068, 0.062)) for i in range(3)], 0.0075, 4, crust('crust_top', '#7E431D', '#A9642C', '#CF9150', 0.05), g, lump=0.006, lump_scale=9)
    return g


def row_of_books(x0, x1, y, z, hues, seed, high=(0.28, 0.42), deep=0.21, band=True):
    """세워 꽂은 책 한 줄. 두어 권은 옆 책에 기댄다."""
    rng = np.random.default_rng(seed)
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    x, i = x0, 0
    while x < x1 - 0.03:
        w = 0.034 + 0.034 * rng.random()
        h = high[0] + (high[1] - high[0]) * rng.random()
        c = hues[int(rng.random() * len(hues))]
        lean = math.radians(7) if rng.random() > 0.88 and i else 0.0
        if x + w > x1:
            break
        m = L.mat('bk' + c, c, rough=0.62, spec=0.32)
        g = L.empty(f'bkg{seed}_{i}', (x + w / 2 + h * math.sin(lean) / 2, y + 0.014 * rng.normal(), z + h / 2 * math.cos(lean)), None, rot=(0, lean, 0))
        L.rbox(f'bk{seed}_{i}', (w * 0.965, deep, h), 0.006, m, g)
        if band and rng.random() > 0.35:
            for q in ((0.36, 0.30) if rng.random() > 0.5 else (0.34,)):
                L.rbox(f'bkb{seed}_{i}{q}', (w * 0.975, 0.004, 0.007), 0.001, brass, g, (0, -deep / 2 - 0.0002, h * q))
        x += w + 0.002 + (h * math.sin(lean) if lean else 0)
        i += 1


def frame_mould(x0, x1, z0, z1, m, half=0.013):
    """벽에 얇게 두른 몰딩 네모."""
    y = WALL - 0.004
    for a, b in (((x0, z0), (x1, z0)), ((x0, z1), (x1, z1))):
        L.rbox('mould', (b[0] - a[0] + 2 * half, 0.018, 2 * half), 0.007, m, None, ((a[0] + b[0]) / 2, y, a[1]))
    for x in (x0, x1):
        L.rbox('mould', (2 * half, 0.018, z1 - z0), 0.007, m, None, (x, y, (z0 + z1) / 2))


def crust(name='crust', dark='#8A4F26', mid='#B9773C', light='#DDA763', flour=0.55):
    """구운 빵 껍질: 윗면에 밀가루가 앉고 옆은 짙다."""
    m, n = L.new_mat(name, mid, rough=0.62, spec=0.30, sss=0.08, sss_radius=(1.0, 0.5, 0.2), sss_scale=0.02)
    if n is None:
        return m
    v = n.coord('Object')
    big, fine = n.noise(v, 7, 5, 0.6, 0.6), n.noise(v, 44, 6, 0.68)
    col = n.ramp(big, [(0.30, dark), (0.52, mid), (0.74, light)])
    geo = n.node('ShaderNodeNewGeometry')
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(L.sock(geo, 'Normal', True), L.sock(sep, 'Vector'))
    up = n.math('MULTIPLY', n.math('SUBTRACT', L.sock(sep, 'Z', True), 0.45, clamp=True), 1.8, clamp=True)
    dust = n.math('MULTIPLY', n.math('MULTIPLY', up, flour), n.math('MULTIPLY_ADD', fine, 2.4, -0.75, clamp=True), clamp=True)
    n.to('Base Color', n.mix(dust, col, '#F1E4CB'))
    n.to('Normal', n.bump(n.math('ADD', n.math('MULTIPLY', big, 0.7), n.math('MULTIPLY', fine, 0.5)), 0.45, 0.014))
    return m


def boule(name, at, r, turn=0.0, seed=0, cuts=((-0.30, 0), (0.0, 0), (0.30, 0))):
    """둥근 시골빵. 윗면에 칼집 몇 줄이 벌어져 속살이 보인다."""
    g = L.empty(name, at, None, rot=(0, 0, math.radians(turn)))
    body = L.clay(name + '_m', [('ball', (0, 0, r * 0.52), (r, r * 0.92, r * 0.62)), ('ball', (0, 0, r * 0.30), (r * 0.94, r * 0.86, r * 0.34))], r * 0.05, 6, crust(), g, lump=r * 0.10, lump_scale=1.2 / r)
    for v in body.data.vertices:
        v.co.z = max(0.0, v.co.z)
    _score(name, g, body, [[(q[0] * r + 0.05 * r * math.sin(3 * u), r * 0.62 * u) for u in np.linspace(-1, 1, 15)] for q in cuts], r * 0.062)
    return g


def _score(name, g, body, lines, half):
    """칼집: 위에서 내려다본 길을 빵 겉에 얹어 도톰하게 벌어진 속살을 만든다."""
    from mathutils.bvhtree import BVHTree
    co, _, tri = L.surface(body)
    bvh = BVHTree.FromPolygons([tuple(v) for v in co], [tuple(int(i) for i in t) for t in tri])

    def down(x, y):
        p, nn, _, _ = bvh.ray_cast(Vector((x, y, 5)), Vector((0, 0, -1)))
        if p is None:
            p, nn, _, _ = bvh.find_nearest(Vector((x, y, 0.1)))
        return p, (nn if nn.z > 0 else -nn)
    crumb = L.mat('crumb', '#EBCF9C', rough=0.85, spec=0.2)
    for i, ln in enumerate(lines):
        L.strip(f'{name}_cut{i}', ln, half, down, crumb, g, lift=half * 0.34, taper=0.55)


def baguette(name, parent, loc, rot, ln=0.62, r=0.045, seed=0):
    g = L.empty(name, loc, parent, rot=rot)
    pts = [(0.010 * math.sin(3 * u + seed), 0, ln * u) for u in np.linspace(0, 1, 9)]
    rad = [r * (0.50 + 0.50 * math.sin(math.pi * (0.10 + 0.80 * u)) ** 0.55) for u in np.linspace(0, 1, 9)]
    body = L.clay(name + '_m', [('chain', pts, rad)], 0.0085, 4, crust('crust_b', '#94562A', '#C08343', '#E0AE6C', 0.40), g, lump=0.006, lump_scale=11)
    hit = L.on_mesh(body)
    crumb = L.mat('crumb', '#EBCF9C', rough=0.85, spec=0.2)
    for i in range(5):
        z = ln * (0.20 + 0.155 * i)
        L.strip(f'{name}_c{i}', [(-r * 0.62 + r * 1.24 * u, z + 0.052 * (u - 0.5)) for u in np.linspace(0, 1, 9)], 0.0085, hit, crumb, g, lift=0.004, taper=0.5)
    return g


def basket(at, r=0.17, h=0.26, parent=None):
    """버들 바구니: 굵은 살 사이로 가로살이 번갈아 넘나든다."""
    g = L.empty('basket', at, parent)
    m = L.mat('wicker', '#B98B57', rough=0.72, spec=0.3)
    N, rows = 26, 15
    L.lathe('basket_in', [(r * 0.95, h - 0.01), (r * 0.90, h * 0.5), (r * 0.82, 0.01), (0.02, 0.006)], L.mat('wickerin', '#7E5B37', rough=0.9), g, seg=64, sub=0, cap=True)
    for k in range(rows):
        z = 0.012 + (h - 0.03) * k / (rows - 1)
        rr = r * (0.84 + 0.15 * z / h)
        pts = [((rr + 0.0075 * (1 if (i + k) % 2 else -1)) * math.cos(tau * i / (N * 2)), (rr + 0.0075 * (1 if (i + k) % 2 else -1)) * math.sin(tau * i / (N * 2)), z) for i in range(N * 2)]
        L.tube(f'basket_w{k}', pts, 0.0092, m, g, cyclic=True, res=3)
    for i in range(N):
        a = tau * i / N
        L.tube(f'basket_s{i}', [(r * k * math.cos(a), r * k * math.sin(a), z) for k, z in ((0.84, 0.0), (0.92, h * 0.5), (0.99, h))], 0.006, m, g, res=3)
    for s in (0.0, 0.5):        # 테두리는 두 가닥을 꼬아 두른다
        pts = [((r + 0.010 * math.cos(tau * (8 * u + s))) * math.cos(tau * u), (r + 0.010 * math.cos(tau * (8 * u + s))) * math.sin(tau * u), h + 0.010 * math.sin(tau * (8 * u + s))) for u in np.linspace(0, 1, 97)[:-1]]
        L.tube(f'basket_r{s}', pts, 0.0105, m, g, cyclic=True, res=4)
    return g


tau = 2 * math.pi


def tiles(z0, z1, x0=-4.55, x1=6.6, size=0.172):
    """손으로 빚은 크림 타일 띠. 한 장마다 색과 기울기가 조금씩 달라 창빛이 다르게 맺힌다."""
    rng = np.random.default_rng(12)
    m, n = L.new_mat('tile', '#EAE0CE', rough=0.16, spec=0.5, coat=0.55, coat_rough=0.10)
    if n:
        a = n.node('ShaderNodeAttribute', attribute_name='rnd')
        n.to('Base Color', n.ramp(L.sock(a, 'Fac', True), [(0.0, '#D9CBB3'), (0.5, '#E9DFCC'), (1.0, '#F2EADB')]))
        n.to('Normal', n.bump(n.noise(n.coord('Object'), 13, 3, 0.5), 0.16, 0.02))
    rows = int(round((z1 - z0) / size))
    s = (z1 - z0) / rows
    cols = int((x1 - x0) / s)
    V, F, R = [], [], []
    g, e = 0.0035, 0.010           # 줄눈의 반, 모서리의 둥글기
    for r in range(rows):
        for c in range(cols):
            cx, cz = x0 + (c + 0.5) * s, z0 + (r + 0.5) * s
            tx, tz, dy = rng.normal() * 0.011, rng.normal() * 0.011, rng.normal() * 0.0012
            o, h = len(V), s / 2 - g
            for k, y in ((h, 0.0), (h, -0.008), (h - e * 0.35, -0.0125), (h - e, -0.014)):
                for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    V.append((cx + sx * k, WALL + y + dy + (sx * k * tx + sz * k * tz) * (1 if y else 0), cz + sz * k))
            for q in range(3):
                for j in range(4):
                    a, b = o + q * 4 + j, o + q * 4 + (j + 1) % 4
                    F.append((a, b, b + 4, a + 4))
            F.append(tuple(o + 12 + j for j in range(4)))
            R += [min(1, max(0, 0.5 + 0.24 * rng.normal()))] * 16
    L.mesh('tiles', V, F, m, None, smooth=False, attr=R)
    L.rbox('grout', (x1 - x0, 0.010, z1 - z0), 0.001, L.mat('grout', '#D6CAB4', rough=0.95), None, ((x0 + x1) / 2, WALL + 0.002, (z0 + z1) / 2))
    L.rbox('tilecap', (x1 - x0, 0.036, 0.036), 0.010, L.oak('X'), None, ((x0 + x1) / 2, WALL - 0.014, z1 + 0.018))


def room(name, mini=False):
    """방을 지은 뒤에 물건을 갈아 놓는다. mini는 멀리서 보는 사무실 모형"""
    nx, nw, nz, nh = NICHE
    nb, ny = nz - nh / 2, WALL + 0.17
    cx, cy, cw, ch = MINI['cab'] if mini else CAB
    top = Z0 + 0.06 + ch
    if name == 'walnut':
        drop('vase2', 'vase3', 'nbook')
        old = ('#5E3530', '#3D5145', '#454B57', '#8C6B45', '#D5C5A5', '#463630', '#6E4335')
        row_of_books(nx - 0.34, nx + nw / 2 - 0.05, ny, nb, old, 7)
        m = L.mat('mouldpaint', '#86836F', rough=0.72, spec=0.3)
        zt = 2.62
        # 벽감, 선반, 알림판을 저마다 한 칸씩 감싸는 몰딩. 옛 방에서는 왼쪽 한 칸만 화면에 든다
        for x0, x1 in ((-4.36, -2.50), (-2.40, -0.62), (-0.52, 2.06), (2.16, 3.44), (3.54, 4.94)) if mini else ((-4.30, -2.48),):
            frame_mould(x0, x1, Z0 + 0.34, zt, m)
        a, b = (MINI['x0'], MINI['x1']) if mini else (-4.5, 7.7)
        L.rbox('skirt', (b - a, 0.034, 0.17), 0.009, L.oak('X'), None, ((a + b) / 2, WALL - 0.015, Z0 + 0.085))
        if mini:
            drop('sbook')
            row_of_books(cx + 0.00, cx + 0.40, cy, top, old, 11, high=(0.27, 0.37))
        # 장 위: 책과 화분 사이에 놋쇠 북엔드
        L.lathe('globe_b', FR.smooth_prof([(0.012, 0.085), (0.016, 0.05), (0.060, 0.018), (0.082, 0.0)], 18), L.mat('brass', '#D2AC62', rough=0.28, metal=1.0), None, (cx + 0.50, cy - 0.02, top), seg=48)
        return
    if name == 'bakery':
        drop('vase', 'nbook', 'sbook', 'spot', 'ivy')
        tiles(Z0, nb - 0.040, *((MINI['x0'] + 0.02, MINI['x1'] - 0.02, 0.203) if mini else ()))
        # 벽감은 빵 칸: 안쪽 위에 따뜻한 등, 나무 판 위에 갓 구운 빵
        L.rbox('nboard', (nw - 0.05, 0.36, 0.022), 0.006, L.oak('X'), None, (nx, ny, nb + 0.012))
        L.lamp('nglow', 'AREA', 3.0, (1.0, 0.72, 0.42), loc=(nx, WALL + 0.10, nz + 0.262), aim=(nx, WALL + 0.16, nz - 0.27), size=1.36, size_y=0.05)
        z = nb + 0.023
        boule('br1', (nx - 0.50, ny - 0.02, z), 0.170, 14, 1)
        boule('br2', (nx - 0.13, ny + 0.03, z), 0.148, -24, 2)
        boule('br3', (nx + 0.19, ny - 0.03, z), 0.160, 38, 3)
        boule('br4', (nx + 0.52, ny + 0.02, z), 0.150, -8, 4)
        # 장 위: 바게트 바구니와 낮은 빵 받침
        b = basket((cx - 0.32, cy - 0.02, top), 0.165, 0.25)
        for i, (x, y, ax, ay, ln) in enumerate(((-0.06, 0.03, -9, -13, 0.60), (0.03, 0.05, -5, 5, 0.66), (0.08, -0.03, 6, 15, 0.57), (-0.02, -0.06, 9, -3, 0.61), (-0.09, -0.04, 8, -19, 0.54))):
            baguette(f'bg{i}', b, (x, y, 0.03), (math.radians(ax), math.radians(ay), math.radians(40 * i)), ln, 0.043, i)
        L.lathe('stand', FR.smooth_prof([(0.170, 0.150), (0.178, 0.142), (0.120, 0.128), (0.030, 0.118), (0.022, 0.060), (0.040, 0.020), (0.092, 0.008), (0.090, 0.0)], 34), L.mat('cream', '#F1E9DC', rough=0.35, coat=0.3), None, (cx + 0.24, cy - 0.02, top), seg=80)
        boule('br5', (cx + 0.24, cy - 0.02, top + 0.148), 0.145, 20, 5)
        if mini:
            # 멀리서도 빵집으로 읽히게: 장 대신 불 켜진 오븐, 빵 칸 위의 차양, 볕이 드는 창턱에서 식히는 식빵
            drop('cab')
            oven(cx, cy, cw, ch)
            import wear as WR
            awning(nx, nw + 0.42, 1.985, 1.690, 0.40, (WR.CREAM(), WR.SAGE()))
            sx = MINI['x0'] + 0.045
            L.rbox('sillwood', (0.21, 1.02, 0.020), 0.007, L.oak('Y'), None, (sx, -0.30, 0.680))
            for i, (dy, t) in enumerate(((-0.27, 3), (0.23, -4))):
                loaf(f'loaf{i}', (sx, -0.30 + dy, 0.690), t)
            peel((cx + 0.20, WALL - 0.006, 2.46), 3)
        return


def oven(cx, cy, cw, ch):
    """크림색 에나멜 오븐. 둥근 창 안에 따뜻한 등이 켜지고 선반 위에서 빵 셋이 부푼다."""
    zb, body = Z0 + 0.06, ch - 0.030
    shell = L.mat('enamel', '#EFE7D8', rough=0.24, spec=0.5, coat=0.55, coat_rough=0.08)
    soot = L.mat('oveninside', '#3A2415', rough=0.75, spec=0.2)
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    W, H, zc, yf = 0.74, 0.36, zb + 0.315, cy - 0.26          # 창의 너비와 높이, 가운데 높이, 오븐 앞면

    def hole(ob, w, h, r):
        c = L.rbox(ob.name + '_cut', (w, 0.46, h), r, soot, None, (cx, yf + 0.13, zc))
        c.hide_render = c.hide_viewport = True
        b = ob.modifiers.new('hole', 'BOOLEAN')
        b.object, b.operation, b.solver = c, 'DIFFERENCE', 'EXACT'
        return b
    box = L.rbox('oven', (cw, 0.52, body), 0.022, shell, None, (cx, cy, zb + body / 2))
    hole(box, W, H, 0.050).material_mode = 'TRANSFER'         # 구멍의 안쪽 벽은 속과 같은 짙은 색
    door = L.rbox('oven_door', (W + 0.17, 0.030, H + 0.15), 0.014, shell, None, (cx, yf - 0.012, zc + 0.006))
    hole(door, W - 0.02, H - 0.02, 0.046)
    # 안: 앞이 트인 짙은 상자, 선반, 등
    x, y0, y1, z0, z1 = W / 2 - 0.004, yf + 0.012, yf + 0.355, zc - H / 2 + 0.004, zc + H / 2 - 0.004
    V = [(cx + a * x, y, z) for y in (y0, y1) for a, z in ((-1, z0), (1, z0), (1, z1), (-1, z1))]
    L.mesh('oven_in', V, [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)], soot, None, smooth=False)
    L.lamp('ovenglow', 'AREA', 5.5, (1.0, 0.60, 0.26), loc=(cx, yf + 0.17, z1 - 0.012), aim=(cx, yf + 0.16, z0), size=0.56, size_y=0.18)
    zr = zc - 0.092
    for k in range(4):
        L.cyl(f'oven_rack{k}', 0.0055, W - 0.02, brass, None, (cx, yf + 0.07 + 0.075 * k, zr), rot=(0, math.pi / 2, 0), seg=12)
    for k, (dx, r, t) in enumerate(((-0.225, 0.098, 12), (0.005, 0.106, -20), (0.232, 0.096, 30))):
        boule(f'ovb{k}', (cx + dx, yf + 0.165 + 0.012 * (k % 2), zr + 0.004), r, t, 21 + k)
    # 손잡이와 다이얼, 위의 나무 판, 짧은 다리
    zh = zc + H / 2 + 0.052
    L.cyl('oven_bar', 0.0155, W * 0.80, L.oak('X'), None, (cx, yf - 0.062, zh), rot=(0, math.pi / 2, 0), bevel=0.004, seg=28)
    for s in (-1, 1):
        L.cyl(f'oven_post{s}', 0.009, 0.050, brass, None, (cx + s * W * 0.33, yf - 0.042, zh), rot=(math.pi / 2, 0, 0), seg=16)
    zk = zb + body - 0.078
    for k, dx in enumerate((-0.40, -0.27)):
        L.cyl(f'oven_dial{k}', 0.036, 0.030, L.oak('Y'), None, (cx + dx, yf - 0.014, zk), rot=(math.pi / 2, 0, 0), bevel=0.006, seg=36)
        L.rbox(f'oven_mark{k}', (0.006, 0.004, 0.026), 0.0015, shell, None, (cx + dx, yf - 0.0305, zk + 0.004), rot=(0, math.radians((-30, 25)[k]), 0))
    L.rbox('oven_top', (cw + 0.030, 0.545, 0.030), 0.008, L.oak('X'), None, (cx, cy - 0.004, zb + ch - 0.015))
    for sx in (-1, 1):
        for sy in (-1, 1):
            L.cyl(f'oven_leg{sx}{sy}', 0.026, 0.066, L.oak('Z'), None, (cx + sx * (cw / 2 - 0.085), cy + sy * 0.185, Z0 + 0.033), bevel=0.004, seg=24)


def rug_band(m, n, name):
    """러그 가장자리의 가는 줄 하나(타원을 따라)."""
    if name != 'bakery':
        return None
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(n.coord('Object'), L.sock(sep, 'Vector'))
    x, y = L.sock(sep, 'X', True), L.sock(sep, 'Y', True)
    r = n.math('SQRT', n.math('ADD', n.math('POWER', n.math('DIVIDE', x, 3.05), 2.0), n.math('POWER', n.math('DIVIDE', y, 1.20), 2.0)))
    on = lambda a, b: n.math('MULTIPLY', n.math('GREATER_THAN', r, a), n.math('LESS_THAN', r, b))
    return None
