# 말이 되는 골목 — 밤 골목 세트. 빛마다 한 장씩 굽는다.
# node <bake.mjs> experiences/synk-hangul/blender/street.py -- <portrait|wide|x0,x1,y0,y1> <곱기 px/u> <표본> <나갈 자리> [털 배율] [friends]
import sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import felt as Q                       # noqa: E402
from felt import L, say                # noqa: E402
from mathutils import Vector, noise    # noqa: E402

BOX = {'portrait': (-1.12, 1.12, -2.32, 2.16), 'wide': (-3.08, 3.08, -2.32, 2.16)}
STAGE = Vector((0.22, 0.0, 0.0))
WALL = 0.62                 # 가게 벽이 선 자리(y)
BAG = (-0.235, -0.10)                # 몽글의 가방이 놓이는 자리
DOOR = (0.22, 0.56, 0.08, 1.02)      # 문 자리: 가운데 x, 너비, 아래, 위
MOON = (-2.10, 20.0, 2.42)      # 화면의 (-0.67, 1.80) 언저리
GROUPS = ['moon', 'sky', 'lamp', 'fireA', 'fireB', 'door', 'win', 'hill1', 'hill2']


def bumpy(name, x0, x1, z0, z1, y, material, amp=0.006, sc=3.0, step=0.03, parent=None):
    """손으로 눌러 붙인 벽."""
    nx, nz = max(2, int((x1 - x0) / step)), max(2, int((z1 - z0) / step))
    V, F = [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            x, z = x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz
            V.append((x, y + amp * (noise.noise(Vector((x * sc, z * sc, y))) + 0.5 * noise.noise(Vector((x * sc * 3, z * sc * 3, y + 9)))), z))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            F.append((a, a + 1, a + nx + 2, a + nx + 1))
    return L.mesh(name, V, F, material, parent)


def pavers(rng):
    cells = []
    w, h = 0.300, 0.150
    y = -7.4
    row = 0
    while y < 1.05:
        half = 3.1 * max(0.22, (Q.D + y) / Q.D) + 0.3
        x = -half + (row % 2) * w / 2 - (half % w)
        while x < half:
            cx, cy = x + w / 2, y + h / 2
            if not (cx > -0.40 and cy > WALL - 0.12):
                cells.append((cx, cy, w - 0.012, h - 0.012, rng.normal() * 0.004, rng.normal() * 0.018, rng.normal() * 0.03, rng.random()))
            x += w
        y += h
        row += 1
    return cells


def kiwa(name, x0, x1, eave, ridge, mats, lift=0.05, w=0.125):
    """기와지붕: 수키와 골과 막새. eave, ridge: (y, z)."""
    f, h = mats
    e, r = Vector((0, *eave)), Vector((0, *ridge))
    n = max(2, round((x1 - x0) / w))
    w = (x1 - x0) / n
    mid = (x0 + x1) / 2
    half = (x1 - x0) / 2
    parts = []

    def up(x):
        return lift * abs((x - mid) / half) ** 2.6
    base = L.mesh(name + '_base', [(x0, e.y, e.z - 0.02), (x1, e.y, e.z - 0.02), (x1, r.y, r.z - 0.02), (x0, r.y, r.z - 0.02)], [(0, 1, 2, 3)], f)
    base.location.z = 0
    for i in range(n + 1):
        x = x0 + w * i
        k = up(x)
        pts = []
        for j in range(9):
            t = j / 8
            sag = -0.045 * math.sin(math.pi * t)
            p = e.lerp(r, t)
            pts.append((x, p.y, p.z + sag + k * (1 - t)))
        parts.append(L.tube(f'{name}_r{i}', pts, w * 0.30, f, res=5))
        # 막새(둥근 마구리)
        parts.append(L.cyl(f'{name}_c{i}', w * 0.33, 0.03, f, None, (x, e.y - 0.006, e.z + k), (math.radians(82), 0, 0), bevel=0.010, seg=28))
        if i < n:      # 암키와: 처마 끝이 웃는 입처럼 처진다
            xm = x + w / 2
            km = up(xm)
            pts = [(xm - w * 0.46 + w * 0.92 * q / 8, e.y + 0.012, e.z + km - 0.026 - 0.020 * math.sin(math.pi * q / 8)) for q in range(9)]
            parts.append(L.tube(f'{name}_v{i}', pts, 0.013, f, res=4))
    return parts


def lattice(name, x0, x1, z0, z1, y, wood, nx=3, nz=4, t=0.016):
    out = []
    for i in range(1, nx):
        x = x0 + (x1 - x0) * i / nx
        out.append(L.rbox(f'{name}_v{i}', (t, t, z1 - z0), 0.006, wood, None, (x, y, (z0 + z1) / 2)))
    for j in range(1, nz):
        z = z0 + (z1 - z0) * j / nz
        out.append(L.rbox(f'{name}_h{j}', (x1 - x0, t, t), 0.006, wood, None, ((x0 + x1) / 2, y, z)))
    return out


def pane(name, x0, x1, z0, z1, y, group, strength=1.0, seed=0, curtain=True):
    """불 켜진 창호지: 가운데가 밝고 가장자리로 갈수록 어둡다. 안쪽에 천이 비친다."""
    import bpy
    m = bpy.data.materials.new('MAT-' + name)
    m.use_nodes = True
    n = L.NT(m)
    n.nt.nodes.remove(n.b)
    uv = n.coord('Object')
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(uv, L.sock(sep, 'Vector'))
    cx, cz, hw, hh = (x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2
    u = n.math('DIVIDE', n.math('SUBTRACT', L.sock(sep, 'X', True), cx), hw)
    v = n.math('DIVIDE', n.math('SUBTRACT', L.sock(sep, 'Z', True), cz), hh)
    d = n.math('ADD', n.math('POWER', n.math('ABSOLUTE', u), 2.0), n.math('POWER', n.math('ABSOLUTE', n.math('ADD', v, 0.15)), 2.0))
    g = n.math('MAXIMUM', n.math('SUBTRACT', 1.0, n.math('MULTIPLY', d, 0.42)), 0.12)
    fib = n.noise(uv, 40, 6, 0.7)
    g = n.math('MULTIPLY', g, n.math('MULTIPLY_ADD', fib, 0.5, 0.75))
    if curtain:
        fold = n.math('SINE', n.math('MULTIPLY', L.sock(sep, 'X', True), 95.0))
        side = n.math('GREATER_THAN', n.math('ABSOLUTE', u), 0.50)
        g = n.math('MULTIPLY', g, n.math('SUBTRACT', 1.0, n.math('MULTIPLY', side, n.math('MULTIPLY_ADD', fold, 0.12, 0.42))))
    e = n.node('ShaderNodeEmission')
    L.setv(e, Color=(1, 1, 1, 1))
    n.link(n.math('MULTIPLY', g, strength), L.sock(e, 'Strength'))
    df = n.node('ShaderNodeBsdfDiffuse')
    L.setv(df, Color=L.lin('#3B3630'))
    ad = n.node('ShaderNodeAddShader')
    n.link(L.sock(e, 'Emission', True), ad.inputs[0])
    n.link(L.sock(df, 'BSDF', True), ad.inputs[1])
    n.link(ad.outputs[0], L.sock(n.out, 'Surface'))
    ob = L.mesh(name, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], [(0, 1, 2, 3)], m)
    ob.lightgroup = group
    return ob


def sign(name, text, cx, cz, w, h, y, navy, cream, hair, box, size, seed=0):
    """남색 펠트 간판에 크림색 양모 글자. 획은 ㅂ과 ㅁ의 가운데가 트일 만큼 가늘게 둔다(굵으면 「밥」이 「받」으로 읽힌다)."""
    import jamo
    nf, nh = navy
    board = L.rbox(name + '_b', (w, 0.055, h), 0.045, nf, None, (cx, y, cz), segments=5)
    Q.fuzz(board, 15000 * HAIR, 0.030, 0.00075, nh, box, lift=0.10, seed=seed + 3)
    Q.dashes(name + '_st', Q.rr_path(cx, cz, w - 0.055, h - 0.055, 0.035, y - 0.0285), cream, on=0.030, off=0.020, r=0.0036, closed=True, seed=seed)
    gap = size * 1.12
    for i, ch in enumerate(text):
        x = cx + (i - (len(text) - 1) / 2) * gap
        for k, (g, (gx, gz)) in enumerate(jamo.syllable(ch, size, 0.0250 * size / 0.30, name=f'{name}_{i}', material=cream, seed=seed + i, sign=True)):
            g.location = (x + gx, y - 0.036, cz + gz)
            Q.fuzz(g, 26000 * HAIR, 0.022, 0.00062, hair, box, lift=0.22, seed=seed + i * 5 + k)


def build(box, hair=1.0):
    global HAIR
    HAIR = hair
    rng = np.random.default_rng(7)
    L.reset()
    Q.groups(GROUPS)
    P = Q.pair
    ground = Q.felt('gap', '#4A443F', '#5A524B', '#38332F', 5)
    pave = P('pave', '#A89C90', 0.16, 3.2, rnd=0.13, bump=0.75)
    stone = P('stone', '#8E8B88', 0.16, 4.0, rnd=0.16, bump=0.75)
    cream = P('wall', '#D8C2A4', 0.13, 2.4, bump=0.65)
    wood = P('wood', '#7B5138', 0.20, 5.0)
    dark = P('kiwa', '#4B4F59', 0.20, 6.0)
    navy = P('navy', '#24335F', 0.20, 7.0)
    brick = P('brick', '#A4584A', 0.16, 4.0, rnd=0.16)
    blue = P('tank', '#3F73B0', 0.16, 4.0)
    thread = L.mat('thread', '#EFE3CC', rough=0.8, sheen=0.4)
    creamhair = Q.hairmat('cream_h', '#F5ECDA', '#FFF8EA', '#E3D5BB')
    creamf = Q.felt('cream', '#EFE3CC', '#FBF2E0', '#D9CBB0', 9, bump=0.5)

    def fz(ob, m, per=9000, ln=0.036, r=0.0008, lift=0.10, big=1.0, **k):
        """몽글처럼 가늘고 빽빽한 잔털 한 겹, 그 위로 드문드문 긴 가닥."""
        Q.fuzz(ob, per * 6.5 * hair, ln * 0.74, r * 0.60, m[1], box, lift, **k)
        if big:
            k2 = {**k, 'seed': k.get('seed', 1) + 1000, 'steps': 7}
            Q.fuzz(ob, 1500 * hair * big, max(0.04, ln * 1.7), 0.00085, m[1], box, lift * 0.5 + 0.02, curl=1.3, name='fb', **k2)

    # 바닥
    L.mesh('ground', [(-6, -8, -0.03), (6, -8, -0.03), (6, 1.4, -0.03), (-6, 1.4, -0.03)], [(0, 1, 2, 3)], ground)
    pv = Q.pads('pavers', pavers(rng), pave[0], corner=0.030, round_=0.018, dome=0.010, wob=0.0008)
    fz(pv, pave, 11000, 0.040, 0.0009, 0.08, seed=1)
    say('바닥')
    # 벽 아래 돌 디딤
    slab = []
    x = -0.43
    while x < 3.0:
        w = 0.34 + rng.random() * 0.2
        slab.append((x + w / 2, WALL - 0.055, w - 0.012, 0.125, 0.030 + rng.normal() * 0.004, rng.normal() * 0.01, 0, rng.random()))
        x += w
    s1 = Q.pads('slab', slab, stone[0], corner=0.02, round_=0.018, dome=0.006, thick=0.08)
    fz(s1, stone, 12000, 0.032, seed=2)

    # 국밥집
    X0, X1 = -0.42, 1.34
    wl = bumpy('wall', X0, X1, 0.0, 1.76, WALL, cream[0])
    hole = lambda p: ~((p[:, 0] > 0.645) & (p[:, 0] < 1.065) & (p[:, 2] > 0.44) & (p[:, 2] < 1.04))
    fz(wl, cream, 12000, 0.044, 0.0009, 0.08, seed=3, keep=hole)
    blk, z = [], 0.03
    for r, hh in enumerate((0.105, 0.095)):
        x = X0 + 0.02 - (r % 2) * 0.09
        while x < X1:
            w = 0.15 + rng.random() * 0.12
            a, b = max(x, X0 + 0.03), min(x + w, X1)
            for lo, hi in ((a, min(b, DOOR[0] - DOOR[1] / 2 - 0.055)), (max(a, DOOR[0] + DOOR[1] / 2 + 0.055), b)):
                if hi - lo > 0.05:
                    blk.append(((lo + hi) / 2, z + hh / 2, hi - lo - 0.008, hh - 0.008, 0.028 + rng.normal() * 0.004, 0, 0, rng.random()))
            x += w
        z += hh
    b1 = Q.pads('base', [(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7]) for c in blk], stone[0], plane='wall', corner=0.022, round_=0.020, dome=0.008)
    b1.location.y = WALL
    fz(b1, stone, 12000, 0.032, seed=4)
    for i, x in enumerate((X0, X1)):
        p = L.rbox(f'post{i}', (0.085, 0.085, 1.78), 0.022, wood[0], None, (x, WALL - 0.018, 0.89))
        fz(p, wood, 14000, 0.045, 0.0007, 0.05, flow=lambda q, n: np.tile(np.array([0, 0, -1.6], np.float32), (len(q), 1)), seed=5 + i)
    bm = L.rbox('beam', (X1 - X0, 0.075, 0.080), 0.022, wood[0], None, ((X0 + X1) / 2, WALL - 0.020, 1.215))
    fz(bm, wood, 14000, 0.045, 0.0007, 0.05, flow=lambda q, n: np.tile(np.array([1.6, 0, 0], np.float32), (len(q), 1)), seed=8)
    # 서까래와 기와
    for i in range(16):
        x = X0 + 0.06 + i * (X1 - X0 - 0.12) / 15
        c = L.cyl(f'raft{i}', 0.030, 0.42, wood[0], None, (x, WALL - 0.17, 1.765), (math.radians(84), 0, 0), bevel=0.008, seg=24)
        fz(c, wood, 9000, 0.030, 0.0007, 0.08, seed=20 + i)
    for ob in kiwa('roof', X0 - 0.10, X1 + 0.10, (WALL - 0.40, 1.845), (WALL + 1.2, 2.50), dark):
        fz(ob, dark, 9000, 0.034, 0.0008, 0.10, seed=hash(ob.name) % 999)
    say('가게')
    # 간판
    sign('sg', '국밥', 0.40, 1.478, 1.00, 0.40, WALL - 0.055, navy, creamf, creamhair, box, 0.305, seed=11)
    # 문이 있어야 할 자리: 실땀으로 그린 문
    stitches(thread)
    # 창
    wx0, wx1, wz0, wz1 = 0.665, 1.045, 0.46, 1.02
    pane('win', wx0, wx1, wz0, wz1, WALL - 0.004, 'win', 1.4)
    for k, (sx, sz, px, pz) in enumerate((((wx1 - wx0) + 0.10, 0.05, (wx0 + wx1) / 2, wz1 + 0.02), ((wx1 - wx0) + 0.14, 0.055, (wx0 + wx1) / 2, wz0 - 0.022),
                                          (0.05, wz1 - wz0, wx0 - 0.02, (wz0 + wz1) / 2), (0.05, wz1 - wz0, wx1 + 0.02, (wz0 + wz1) / 2))):
        o = L.rbox(f'wf{k}', (sx, 0.06 if k != 1 else 0.10, sz), 0.016, wood[0], None, (px, WALL - 0.022, pz))
        fz(o, wood, 14000, 0.036, 0.0007, 0.06, seed=60 + k)
    for i, o in enumerate(lattice('wl', wx0, wx1, wz0, wz1, WALL - 0.016, wood[0], 3, 4)):
        fz(o, wood, 14000, 0.020, 0.0006, 0.08, seed=70 + i)
    # 장독 둘
    jar = P('jar', '#6B4634', 0.24, 5.0)
    for i, (jx, jy, js) in enumerate(((0.80, 0.34, 1.0), (1.10, 0.40, 0.80))):
        prof = [(0, 0.330), (0.055, 0.330), (0.062, 0.312), (0.090, 0.306), (0.094, 0.288), (0.082, 0.272), (0.105, 0.250), (0.138, 0.200), (0.146, 0.145), (0.130, 0.080), (0.102, 0.030), (0.092, 0.006)]
        j = L.lathe(f'jar{i}', [(r * js, z * js) for r, z in prof], jar[0], None, (jx, jy, 0), seg=72, sub=1)
        fz(j, jar, 15000, 0.030, 0.0007, 0.08, seed=80 + i)

    # 전봇대와 가로등
    pole = P('pole', '#8C8A88', 0.14, 5.0)
    px, py = -0.515, 0.98
    pl = L.cyl('pole', 0.036, 3.0, pole[0], None, (px, py, 1.5), r2=0.028)
    fz(pl, pole, 12000, 0.04, 0.0007, 0.05, flow=lambda q, n: np.tile(np.array([0, 0, -1.4], np.float32), (len(q), 1)), seed=90)
    for i, (z, w) in enumerate(((2.02, 0.40), (1.90, 0.30))):
        o = L.rbox(f'arm{i}', (w, 0.03, 0.03), 0.008, wood[0], None, (px, py - 0.035, z))
        fz(o, wood, 12000, 0.03, 0.0007, 0.06, seed=92 + i)
    wire = L.mat('wire', '#15161A', rough=0.7)
    for i, (a, b, sag) in enumerate((((px - 0.17, py, 2.04), (-3.4, 5.5, 2.35), 0.22), ((px + 0.17, py, 2.04), (1.6, 0.9, 2.42), 0.16), ((px - 0.10, py, 1.92), (-2.8, 1.2, 2.10), 0.20), ((px + 0.12, py, 1.92), (-0.30, 7.5, 2.75), 0.18))):
        a, b = Vector(a), Vector(b)
        L.tube(f'wire{i}', [a.lerp(b, t / 14) - Vector((0, 0, sag * math.sin(math.pi * t / 14))) for t in range(15)], 0.0042, wire, res=3)
    lx, ly, lz = -0.70, 0.52, 1.36
    L.tube('larm', [(px, py - 0.02, 1.38), (px - 0.03, py - 0.12, 1.50), (-0.66, 0.66, 1.55), (lx, ly, 1.50), (lx, ly, 1.44)], 0.012, wire, res=5)
    shade = P('shade', '#2F4A45', 0.18, 6.0)
    sh = L.lathe('lshade', [(0.0, 0.075), (0.030, 0.072), (0.045, 0.050), (0.100, 0.010), (0.112, -0.012), (0.104, -0.012), (0.090, 0.004)], shade[0], None, (lx, ly, lz + 0.02), seg=64, cap=False)
    fz(sh, shade, 16000, 0.024, 0.0006, 0.10, seed=97)
    bulb = L.ball('bulb', 0.043, L.glow('bulb', '#FFFFFF', 22.0), None, (lx, ly, lz - 0.012))
    bulb.lightgroup = 'lamp'
    say('전봇대')

    # 계단 골목
    st, rise, run = [], 0.085, 0.34
    for k in range(13):
        yy = 1.12 + run * k
        x = -1.40
        while x < -0.50:
            w = 0.24 + rng.random() * 0.12
            w = min(w, -0.46 - x)
            st.append((x + w / 2, yy + run / 2, w - 0.010, run - 0.004, rise * (k + 1) + rng.normal() * 0.003, 0, 0, rng.random()))
            x += w
    s2 = Q.pads('steps', st, stone[0], corner=0.02, round_=0.022, dome=0.006, thick=0.10)
    fz(s2, stone, 12000, 0.034, seed=31)
    # 난간
    rail = L.mat('rail', '#3E6E66', rough=0.45)
    pts = [(-0.60, 1.2 + run * k, 0.40 + rise * k) for k in range(0, 13, 2)]
    L.tube('rail', pts, 0.012, rail, res=5)
    for i, p in enumerate(pts):
        L.cyl(f'railp{i}', 0.010, 0.42, rail, None, (p[0], p[1], p[2] - 0.21), seg=16)

    # 왼쪽 집(가로 화면에서 보인다): 붉은 벽돌 공방
    LX0, LX1, LY = -3.6, -1.42, 0.86
    bk, z, r = [], 0.0, 0
    while z < 1.70:
        x = LX0 - (r % 2) * 0.075
        while x < LX1:
            a, b = max(LX0, x), min(LX1, x + 0.15)
            if b - a > 0.03:
                bk.append(((a + b) / 2, z + 0.033, b - a - 0.008, 0.066 - 0.008, rng.normal() * 0.003, 0, 0, rng.random()))
            x += 0.15
        z += 0.066
        r += 1
    b2 = Q.pads('brickL', bk, brick[0], plane='wall', corner=0.012, round_=0.012, dome=0.004, thick=0.03)
    b2.location.y = LY
    fz(b2, brick, 9000, 0.034, seed=41, keep=lambda p: ~((p[:, 0] > -2.52) & (p[:, 0] < -1.66) & (p[:, 2] > 0.40) & (p[:, 2] < 1.06)))
    bs, z, r = [], 0.0, 0
    while z < 1.70:
        x = -(r % 2) * 0.075
        while x < 3.0:
            a = max(0, x)
            if x + 0.15 - a > 0.03:
                bs.append(((a + x + 0.15) / 2, z + 0.033, x + 0.15 - a - 0.008, 0.058, rng.normal() * 0.003, 0, 0, rng.random()))
            x += 0.15
        z += 0.066
        r += 1
    side = Q.pads('sideL', bs, brick[0], plane='wall', corner=0.012, round_=0.012, dome=0.004, thick=0.03)
    side.rotation_euler.z = math.radians(90)
    side.location = (LX1, LY, 0)
    import bpy
    bpy.context.view_layer.update()
    fz(side, brick, 9000, 0.04, seed=42)
    for ob in kiwa('roofL', LX0, LX1 + 0.12, (LY - 0.34, 1.78), (LY + 1.2, 2.36), dark):
        fz(ob, dark, 8000, 0.034, 0.0008, 0.10, seed=hash(ob.name) % 999)
    sign('sgL', '공방', -2.09, 1.40, 0.96, 0.38, LY - 0.05, P('green', '#22493F', 0.2, 7), creamf, creamhair, box, 0.288, seed=31)
    ax0, ax1, az0, az1 = -2.50, -1.68, 0.42, 1.04
    pane('winL', ax0, ax1, az0, az1, LY - 0.012, 'win', 1.1)
    for k, (sx, sz, qx, qz) in enumerate(((ax1 - ax0 + 0.10, 0.05, (ax0 + ax1) / 2, az1 + 0.02), (ax1 - ax0 + 0.14, 0.055, (ax0 + ax1) / 2, az0 - 0.022), (0.05, az1 - az0, ax0 - 0.02, (az0 + az1) / 2), (0.05, az1 - az0, ax1 + 0.02, (az0 + az1) / 2))):
        o = L.rbox(f'wfL{k}', (sx, 0.07, sz), 0.016, wood[0], None, (qx, LY - 0.03, qz))
        fz(o, wood, 12000, 0.036, 0.0007, 0.06, seed=160 + k)
    for i, o in enumerate(lattice('wlL', ax0, ax1, az0, az1, LY - 0.024, wood[0], 5, 3)):
        fz(o, wood, 12000, 0.020, 0.0006, 0.08, seed=170 + i)

    # 오른쪽 집: 옷 가게
    RX0, RX1, RY = 1.46, 3.7, 0.74
    wr = bumpy('wallR', RX0, RX1, 0.0, 1.62, RY, P('wallR', '#B9C3B4', 0.12, 2.4)[0])
    fz(wr, P('wallR', '#B9C3B4', 0.12, 2.4), 12000, 0.044, seed=51, keep=lambda p: ~((p[:, 0] > 1.68) & (p[:, 0] < 2.42) & (p[:, 2] > 0.32) & (p[:, 2] < 1.04)))
    o = L.rbox('postR', (0.08, 0.08, 1.64), 0.02, wood[0], None, (RX0, RY - 0.016, 0.82))
    fz(o, wood, 13000, 0.045, 0.0007, 0.05, seed=52)
    sign('sgR', '옷', 2.02, 1.36, 0.50, 0.42, RY - 0.05, P('plum', '#5A2A44', 0.2, 7), creamf, creamhair, box, 0.30, seed=51)
    pane('winR', 1.70, 2.40, 0.34, 1.02, RY - 0.006, 'win', 1.1, curtain=False)
    for k, (sx, sz, qx, qz) in enumerate(((0.80, 0.05, 2.05, 1.04), (0.84, 0.055, 2.05, 0.318), (0.05, 0.68, 1.68, 0.68), (0.05, 0.68, 2.42, 0.68), (0.025, 0.68, 2.05, 0.68))):
        o = L.rbox(f'wfR{k}', (sx, 0.07, sz), 0.014, wood[0], None, (qx, RY - 0.024, qz))
        fz(o, wood, 12000, 0.036, 0.0007, 0.06, seed=180 + k)
    for ob in kiwa('roofR', RX0 - 0.10, RX1, (RY - 0.34, 1.70), (RY + 1.2, 2.30), dark):
        fz(ob, dark, 8000, 0.034, 0.0008, 0.10, seed=hash(ob.name) % 999)
    say('이웃집')

    # 언덕의 집들과 남산
    houses = [(-1.62, 5.7, 0.98, 0.84, 0.44, '#D9C3A0', 0), (-1.02, 5.9, 0.98, 0.62, 0.50, '#B8685A', 1), (-0.46, 5.7, 0.98, 0.66, 0.40, '#C9CDBF', 0), (-2.55, 5.4, 0.92, 0.90, 0.54, '#A7B4BE', 1),
              (-1.36, 7.3, 1.12, 0.66, 0.42, '#CFA287', 1), (-0.70, 7.6, 1.14, 0.60, 0.34, '#DCCFB4', 0), (-2.15, 7.2, 1.08, 0.80, 0.46, '#BFA9A0', 0), (-3.05, 7.0, 1.04, 0.80, 0.46, '#D6C7A4', 1), (-3.8, 5.8, 0.92, 0.9, 0.56, '#B8685A', 0),
              (0.10, 7.2, 1.08, 0.8, 0.44, '#A7B4BE', 1), (-4.2, 7.6, 1.08, 0.9, 0.5, '#CFA287', 0)]
    for i, (hx, hy, hz, hw, hh, col, g) in enumerate(houses):
        c = P(f'hs{i}', col, 0.14, 3.0)
        o = L.rbox(f'hs{i}', (hw, 0.8, hh + 0.6), 0.03, c[0], None, (hx, hy, hz + hh / 2 - 0.3))
        fz(o, c, 5000, 0.05, 0.0010, 0.10, seed=200 + i)
        o = L.rbox(f'hr{i}', (hw + 0.10, 0.92, 0.07), 0.025, (dark if i % 3 else brick)[0], None, (hx, hy, hz + hh + 0.02))
        fz(o, dark if i % 3 else brick, 5000, 0.05, 0.0010, 0.10, seed=230 + i)
        for k in range(2 if hw > 0.75 else 1):
            wx = hx + (k - (0.5 if hw > 0.75 else 0)) * 0.34 + rng.normal() * 0.02
            pane(f'hw{i}_{k}', wx - 0.075, wx + 0.075, hz + hh * 0.42, hz + hh * 0.42 + 0.17, hy - 0.41, 'hill1' if (i + k) % 2 else 'hill2', 1.5, curtain=False)
        if i in (1, 3, 5):
            t = L.cyl(f'tank{i}', 0.085, 0.17, blue[0], None, (hx + hw * 0.22, hy - 0.15, hz + hh + 0.15), bevel=0.02)
            fz(t, blue, 5000, 0.04, 0.001, 0.1, seed=250 + i)
    tree = P('tree', '#4E6B52', 0.24, 3.0)
    parts = []
    for i in range(150):
        a = rng.random()
        x = -5.2 + 8.6 * a
        ridge = 0.98 + 0.50 * math.exp(-((x + 1.75) / 1.3) ** 2) + 0.07 * math.sin(x * 3.1)
        y0 = 10.2 + rng.random() * 1.8
        parts.append((x, y0, ridge - 0.30 - rng.random() ** 2 * 1.3 + (y0 - 10) * 0.05, 0.22 + rng.random() * 0.20))
    for i, (x, y0, z, r) in enumerate(parts):
        o = L.ball(f'tr{i}', r, tree[0], None, (x, y0, z), (1.15, 1, 0.92), seg=20, rings=14)
        fz(o, tree, 900, 0.09, 0.0022, 0.35, seed=300 + i, far=False)
    tw = L.mat('tower', '#C9CCD2', rough=0.6, emit='#FFFFFF', estr=0.16)
    tx, ty, tz = -1.98, 11.0, 1.38
    twr = L.lathe('tower', [(0.0, 1.06), (0.008, 1.05), (0.011, 0.86), (0.022, 0.85), (0.026, 0.72), (0.052, 0.70), (0.058, 0.67), (0.088, 0.64), (0.092, 0.55), (0.062, 0.50), (0.042, 0.47), (0.036, 0.28), (0.048, 0.0)], tw, None, (tx, ty, tz), seg=32)
    twr.lightgroup = 'hill1'
    o = L.lathe('towerw', [(0.0925, 0.62), (0.0945, 0.575)], L.glow('towerw', '#FFFFFF', 2.2), None, (tx, ty, tz), seg=32, cap=False)
    o.lightgroup = 'hill1'
    say('언덕')

    # 하늘: 별이 박힌 남색 천
    import bpy
    m = bpy.data.materials.new('MAT-sky')
    m.use_nodes = True
    n = L.NT(m)
    n.nt.nodes.remove(n.b)
    v = n.coord('Object')
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(v, L.sock(sep, 'Vector'))
    zz = n.math('MULTIPLY', n.math('SUBTRACT', L.sock(sep, 'Z', True), 2.0), 1 / 14.0, clamp=True)
    g = n.math('MULTIPLY_ADD', n.math('SUBTRACT', 1.0, zz), 0.55, 0.10)
    cloud = n.noise(n.coord('Object', scale=(0.25, 1, 0.8)), 0.9, 6, 0.62, 0.8)
    g = n.math('MULTIPLY', g, n.math('MULTIPLY_ADD', cloud, 0.9, 0.55))
    fib = n.noise(v, 14, 6, 0.7)
    g = n.math('MULTIPLY', g, n.math('MULTIPLY_ADD', fib, 0.6, 0.7))
    e = n.node('ShaderNodeEmission')
    L.setv(e, Color=(1, 1, 1, 1))
    n.link(n.math('MULTIPLY', g, 0.30), L.sock(e, 'Strength'))
    n.link(L.sock(e, 'Emission', True), L.sock(n.out, 'Surface'))
    s = L.mesh('sky', [(-40, 26, -10), (40, 26, -10), (40, 26, 40), (-40, 26, 40)], [(0, 1, 2, 3)], m)
    s.lightgroup = 'sky'
    for a in ('visible_diffuse', 'visible_glossy', 'visible_shadow', 'visible_transmission'):
        setattr(s, a, False)
    # 달: 화면 (-0.66, 1.70) 근처에 걸린다
    mo = L.ball('moon', 0.40, Q.felt('moonf', '#FFFFFF', '#FFFFFF', '#CFCFCF', 2.0), None, MOON, seg=64, rings=40)
    mm = mo.data.materials[0]
    nm = L.NT(mm)
    f = nm.noise(nm.coord('Object'), 3.0, 5, 0.62, 0.5)
    nm.to('Emission Color', nm.ramp(f, [(0.36, '#9A9A9A'), (0.62, '#FFFFFF')]))
    L.setv(nm.b, Emission_Strength=2.6)
    mo.lightgroup = 'moon'

    # 빛
    Q.sky('sky', 0.22)
    Q.light('moon', 'SUN', 1.55, (-3, -2.4, 4), Vector((0.62, 0.55, -0.78)), angle=math.radians(4))
    Q.light('moon', 'AREA', 120, (-2.6, 3.2, 3.6), (0, 0, 0.4), size=0.9)
    o = Q.light('lamp', 'POINT', 30, (lx, ly - 0.01, lz - 0.055))
    o.data.shadow_soft_size = 0.045
    for g, loc, r in (('fireA', (0.15, -0.06, 0.24), 0.11), ('fireB', (0.29, 0.05, 0.44), 0.13)):
        o = Q.light(g, 'POINT', 32, loc)
        o.data.shadow_soft_size = r
    o = Q.light('door', 'AREA', 90, (DOOR[0], WALL - 0.24, 0.62), (DOOR[0], WALL - 1.6, 0.06), size=DOOR[1] * 0.8, size_y=0.62)
    o.data.spread = math.radians(130)
    Q.light('win', 'AREA', 5, (0.855, WALL - 0.03, 0.74), (0.855, WALL - 1.5, 0.1), size=0.36, size_y=0.54)
    Q.light('win', 'AREA', 9, (-2.09, LY - 0.04, 0.73), (-2.09, LY - 1.5, 0.1), size=0.8, size_y=0.6)
    Q.light('win', 'AREA', 8, (2.05, RY - 0.03, 0.68), (2.05, RY - 1.5, 0.1), size=0.7, size_y=0.66)
    say('빛')


def stitches(thread):
    """문이 있어야 할 자리: 실땀으로 그린 두 짝 문. 손잡이 둘은 곰의 눈, 발 둘은 귀가 된다."""
    cx, dw, z0, z1 = DOOR
    y = WALL - 0.010
    Q.dashes('dr_o', Q.rr_path(cx, (z0 + z1) / 2, dw, z1 - z0, 0.09, y), thread, on=0.050, off=0.034, r=0.0062, closed=True, seed=1)
    Q.dashes('dr_c', [(cx, y, z0 + 0.03 + (z1 - z0 - 0.06) * k / 10) for k in range(11)], thread, on=0.040, off=0.030, r=0.0050, seed=2)
    for s in (-1, 1):
        ring = [(cx + s * 0.085 + 0.034 * math.cos(a), y, z0 + 0.36 + 0.034 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)[:-1]]
        Q.dashes(f'dr_k{s}', ring, thread, on=0.026, off=0.017, r=0.0046, closed=True, seed=3)
        foot = [(cx + s * (dw / 2 - 0.085) + 0.072 * math.cos(a), y, z0 + 0.012 + 0.072 * math.sin(a)) for a in np.linspace(math.pi * 1.04, math.pi * 1.96, 12)]
        Q.dashes(f'dr_f{s}', foot, thread, on=0.034, off=0.024, r=0.0050, seed=4)


def cast(hair):
    """어울림을 보려고 몽글과 가방을 함께 세운다."""
    import friends as F
    F.HAIR = hair
    m = F.mongle(None, (-0.62, 0.06, 0.0), 0.56)
    m.show('open')
    m.root.rotation_euler.z = math.radians(16)
    return m


if __name__ == '__main__':
    import traceback
    import peek
    a = sys.argv[sys.argv.index('--') + 1:]
    # 한 차례에 여러 창을 굽는다: 창@곱기@표본@이름 …
    jobs = [j.split('@') for j in a if '@' in j]
    opt = dict(o.split('=') for o in a if '=' in o)
    hair = float(opt.get('hair', 1))
    boxes = [BOX.get(j[0]) or tuple(float(v) for v in j[0].split(',')) for j in jobs]
    allbox = (min(b[0] for b in boxes), max(b[1] for b in boxes), min(b[2] for b in boxes), max(b[3] for b in boxes))
    build(allbox, hair)
    if 'friends' in opt:
        cast(hair)
        say('친구')

    def ghosts():
        """그늘만 드리우는 것: 몽글, 덩이, 가방."""
        import bpy
        old = set(bpy.data.objects)
        import friends as F
        F.HAIR = 0.01                                    # 털은 그늘에 거의 보태지 않는다(0가닥이면 블렌더가 죽는다)
        F.mongle(None, (-0.62, 0.06, 0.0), 0.56)
        G = {'mongle': [o for o in bpy.data.objects if o not in old]}
        G['thing'] = [L.ball('gt', 0.25, None, None, (STAGE[0], 0, 0.27), (1.0, 0.85, 1.08))]
        G['bag'] = [L.rbox('gb', (0.27, 0.15, 0.23), 0.05, L.mat('gbm', '#D9A23A'), None, (BAG[0], BAG[1], 0.115))]
        for v in G.values():
            for o in v:
                o.visible_camera = False
                o.hide_render = True
        return G
    G = ghosts() if any(len(j) > 4 for j in jobs) else {}
    for b, j in zip(boxes, jobs):
        ppu, sm, out = j[1:4]
        for k, v in G.items():
            for o in v:
                o.hide_render = k != (j[4] if len(j) > 4 else '')
        try:
            Q.view(b, float(ppu), blur=0.055, samples=int(sm))
            Q.bake(out, GROUPS)
            if 'peek' in opt:
                peek.show(out, os.path.dirname(out), opt['peek'].split(','))
            if 'pack' in opt:
                import numpy as np_
                g = [peek.read(f'{out}_{n}.exr') for n in GROUPS]
                np_.savez(out + '.npz', a=np_.concatenate(g, 2).astype(np_.float16)[None], box=np_.array(b, np_.float32), ppu=float(ppu), names=np_.array(GROUPS))
                for n in GROUPS:
                    os.remove(f'{out}_{n}.exr')
        except Exception:
            traceback.print_exc()
    say('끝')
