# 밤 포장마차의 물건들: 스테인리스 조리대, 냄비와 화구, 재료 통, 알전구, 펠트 골목 (Blender 5.3.1, Cycles)
# 좌표: x 오른쪽, y 손님 쪽, z 위. 조리대 윗면이 z=0이고 길이 1은 몽글의 키다.
import math, os, sys
import numpy as np
import bpy
from mathutils import Vector, Matrix, noise

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'docs', '디자인', '솔리오_3D사무실_20261219', '블렌더'))
import lib3d as L          # 재질, 털, 니트 (3D 사무실에서 쓰던 것)

R = math.radians

# 냄비의 자리와 크기. 앱의 view/geom.mjs가 같은 값을 쓴다
PAN = dict(x=0.0, y=0.10, floor=0.245, base=0.590, top=0.672, h=0.135, wall=0.012)
LEDGE = dict(y0=0.98, y1=1.40, z=0.10)
WARM = (1.0, 0.845, 0.615)
BLUE = (0.36, 0.52, 1.0)


def loft(name, loops, material, parent=None, loc=(0, 0, 0), close=True, cap=None, sub=0):
    """같은 점 수의 고리들을 차례로 잇는다. cap: 'last'면 마지막 고리를 막는다."""
    n = len(loops[0])
    V = [p for lp in loops for p in lp]
    F = []
    for i in range(len(loops) - 1):
        for j in range(n if close else n - 1):
            a, b = i * n + j, i * n + (j + 1) % n
            F.append((a, b, b + n, a + n))
    if cap == 'last':
        F.append(tuple((len(loops) - 1) * n + j for j in range(n)))
    return L.mesh(name, V, F, material, parent, loc, subsurf=sub)


def rr(w, d, r, z, n=10):
    """둥근 네모 고리"""
    r = min(r, w / 2 - 1e-4, d / 2 - 1e-4)
    out = []
    for cx, cy, a0 in ((w / 2 - r, d / 2 - r, 0), (-w / 2 + r, d / 2 - r, 90), (-w / 2 + r, -d / 2 + r, 180), (w / 2 - r, -d / 2 + r, 270)):
        for k in range(n + 1):
            a = R(a0 + 90 * k / n)
            out.append((cx + r * math.cos(a), cy + r * math.sin(a), z))
    return out


# ───────────── 재질
def steel(name, tone='#C6C9CC', rough=0.24, axis='X', brush=0.18, smudge=0.10, aniso=0.55, tint=None):
    """결이 난 스테인리스. 결은 axis로 흐르고 손때처럼 거칠기가 얼룩진다. axis='R'이면 둥글게 돈 결."""
    m, n = L.new_mat(name, tone, rough=rough, metal=1.0)
    if n is None:
        return m
    v = n.coord('Object')
    if axis == 'R':
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(v, L.sock(sep, 'Vector'))
        x, y, z = (L.sock(sep, k, True) for k in 'XYZ')
        rad = n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', y, y)))
        com = n.node('ShaderNodeCombineXYZ')
        n.link(n.math('MULTIPLY', rad, 118.0), L.sock(com, 'X'))
        # 각도를 그대로 쓰면 한 바퀴 돌아 만나는 자리에 이음매가 보인다. 둥근 자리(cos, sin)로 넣는다
        far = n.math('MAXIMUM', rad, 1e-4)
        n.link(n.math('ADD', n.math('MULTIPLY', z, 150.0), n.math('MULTIPLY', n.math('DIVIDE', y, far), 1.3)), L.sock(com, 'Y'))
        n.link(n.math('MULTIPLY', n.math('DIVIDE', x, far), 1.3), L.sock(com, 'Z'))
        g = n.noise(L.sock(com, 'Vector', True), 1.0, 5, 0.7)
    else:
        sc = {'X': (2.2, 190, 190), 'Y': (190, 2.2, 190), 'Z': (190, 190, 2.2)}[axis]
        g = n.noise(n.coord('Object', scale=sc), 1.0, 5, 0.72)
    big = n.noise(v, 3.4, 5, 0.62, 0.6)
    fine = n.noise(v, 21.0, 4, 0.6)
    ro = n.math('ADD', rough, n.math('MULTIPLY', n.math('SUBTRACT', big, 0.5), smudge * 1.6))
    ro = n.math('ADD', ro, n.math('MULTIPLY', n.math('SUBTRACT', fine, 0.5), smudge * 0.5))
    n.to('Roughness', n.math('ADD', ro, n.math('MULTIPLY', n.math('SUBTRACT', g, 0.5), brush * 0.55), clamp=True))
    c = L.lin(tone)
    n.to('Base Color', n.mix(n.math('MULTIPLY', n.math('SUBTRACT', big, 0.35), 0.55, clamp=True), c, L.lin(tint) if tint else tuple(x * 0.86 for x in c[:3])))
    n.to('Normal', n.bump(n.math('ADD', g, n.math('MULTIPLY', big, 0.35)), brush, 0.0012))
    if aniso and axis != 'R':
        L.setv(n.b, Anisotropic=aniso)
        if axis == 'Y':
            L.setv(n.b, Anisotropic_Rotation=0.25)
    return m


def iron(name='iron', tone='#1B1C1F'):
    m, n = L.new_mat(name, tone, rough=0.62, spec=0.45)
    if n is None:
        return m
    v = n.coord('Object')
    n.to('Normal', n.bump(n.noise(v, 90, 6, 0.7), 0.5, 0.004))
    n.to('Base Color', n.ramp(n.noise(v, 7, 5, 0.6), [(0.3, '#121316'), (0.62, tone), (0.8, '#2B2724')]))
    return m


def birch(name='birch', tone='#D9BC93'):
    return L.oak('X', tone, name)


def flame_mat():
    """가스 불꽃: 얇은 껍질이라 옆에서 볼수록 밝고, 뿌리는 파랗고 끝은 옅다"""
    m = bpy.data.materials.new('MAT-gasflame')
    m.use_nodes = True
    n = L.NT(m)
    n.nt.nodes.remove(n.b)
    lw = n.node('ShaderNodeLayerWeight')
    lw.inputs[0].default_value = 0.42
    at = n.node('ShaderNodeAttribute', attribute_name='rnd')
    t = L.sock(at, 'Fac', True)
    col = n.ramp(t, [(0.0, '#1238FF'), (0.30, '#2F6BFF'), (0.62, '#74A6FF'), (1.0, '#B9CCFF')])
    e = n.node('ShaderNodeEmission')
    n.link(col, L.sock(e, 'Color'))
    face = L.sock(lw, 'Facing', True)
    k = n.math('MULTIPLY', n.math('POWER', face, 1.5), n.math('SUBTRACT', 1.12, t))
    st = n.math('MULTIPLY', k, 9.0)
    n.link(st, L.sock(e, 'Strength'))
    tr = n.node('ShaderNodeBsdfTransparent')
    ad = n.node('ShaderNodeAddShader')
    n.link(L.sock(e, 'Emission', True), ad.inputs[0])
    n.link(L.sock(tr, 'BSDF', True), ad.inputs[1])
    n.link(ad.outputs[0], L.sock(n.out, 'Surface'))
    return m


# ───────────── 조리대
def counter(lay):
    st = steel('counter', '#BFC3C7', rough=0.25, axis='X', brush=0.20, smudge=0.13)
    X = lay['half']
    y1 = LEDGE['y0'] + 0.02
    top = L.rbox('counter', (2 * X, 3.9 + y1, 0.10), 0.012, st, None, (0, (y1 - 3.9) / 2, -0.05), segments=4)
    for t in lay['trays']:
        c = L.rbox('cut', (t['w'] - 0.035, t['d'] - 0.035, 0.6), 0.045, None, None, (t['x'], t['y'], 0.0), segments=5)
        for md in list(c.modifiers):
            if md.type == 'WEIGHTED_NORMAL':
                c.modifiers.remove(md)
        c.hide_render = c.hide_viewport = True
        b = top.modifiers.new('hole', 'BOOLEAN')
        b.operation, b.object, b.solver = 'DIFFERENCE', c, 'EXACT'
    # 불 자리: 조리대에 얕게 앉은 무쇠 받침
    well = L.cyl('well', 0.665, 0.4, None, None, (PAN['x'], PAN['y'], 0.0), seg=96)
    well.hide_render = well.hide_viewport = True
    b = top.modifiers.new('well', 'BOOLEAN')
    b.operation, b.object, b.solver = 'DIFFERENCE', well, 'EXACT'
    wn = top.modifiers.new('wn2', 'WEIGHTED_NORMAL')
    wn.keep_sharp = True
    # 손님 쪽 나무 선반: 그릇이 놓이고 손이 얹힌다
    wood = birch()
    w = LEDGE['y1'] - LEDGE['y0']
    L.rbox('ledge', (2 * X, w, 0.075), 0.030, wood, None, (0, LEDGE['y0'] + w / 2, LEDGE['z'] - 0.0375), segments=8)
    riser = steel('riser', '#B9BDC2', rough=0.30, axis='X', brush=0.2)
    L.rbox('riser', (2 * X, 0.03, 0.14), 0.008, riser, None, (0, LEDGE['y0'] + 0.03, 0.0))
    # 조리대 뒤 벽(손님 쪽 치마)
    L.rbox('skirt', (2 * X, 0.05, 1.4), 0.01, L.wool('skirt', '#7E2A22', light='#93362B', dark='#5E1D18'), None, (0, LEDGE['y1'] - 0.05, -0.72))


def burner():
    ir = iron()
    x, y = PAN['x'], PAN['y']
    dish = steel('dish', '#8F9296', rough=0.34, axis='R', brush=0.3, smudge=0.16, tint='#6A5A4C')
    r = 0.660
    L.lathe('well_dish', [(r + 0.022, 0.006), (r + 0.010, 0.010), (r - 0.004, 0.004), (r - 0.02, -0.045), (r - 0.06, -0.072), (0.10, -0.080), (0.001, -0.080)], dish, None, (x, y, 0), seg=96, sub=1)
    L.lathe('head', [(0, 0.066), (0.14, 0.064), (0.300, 0.054), (0.338, 0.040), (0.346, 0.020), (0.330, -0.004), (0.26, -0.03), (0.16, -0.09)], ir, None, (x, y, 0), seg=72, sub=1)
    cap = steel('cap', '#A88B55', rough=0.36, axis='R', brush=0.3, smudge=0.2)
    L.lathe('capring', [(0.354, 0.026), (0.361, 0.018), (0.361, -0.002), (0.350, -0.012)], cap, None, (x, y, 0), seg=72, sub=1)
    for k in range(5):      # 삼발이
        a = R(90 + 72 * k)
        c, s = math.cos(a), math.sin(a)
        rr_ = 0.612
        P = [(rr_, -0.06), (rr_, 0.08), (rr_ - 0.03, 0.170), (rr_ - 0.12, 0.206), (0.30, 0.208)]
        L.tube(f'trivet{k}', [(x + c * p, y + s * p, z) for p, z in P], 0.019, ir, res=6)


def flames(seed=0, n=26):
    """화구를 두른 파란 불꽃. seed마다 흔들린 모양이 다르다"""
    rng = np.random.default_rng(100 + seed)
    m = flame_mat() if 'MAT-gasflame' not in bpy.data.materials else bpy.data.materials['MAT-gasflame']
    V, F, T = [], [], []
    seg, rings = 14, 16
    for k in range(n):
        a = 2 * math.pi * k / n
        h = 0.176 * (0.84 + 0.30 * rng.random())
        lean = 0.050 + 0.030 * rng.random()
        sway = 0.012 * (rng.random() - 0.5)
        r0 = 0.0215
        base = len(V)
        for i in range(rings):
            t = i / (rings - 1)
            w = r0 * (math.sin(math.pi * min(1, 0.22 + t * 0.78)) ** 0.75) * (1 - 0.35 * t) + 0.0004
            z = 0.008 + h * t
            out = 0.366 + lean * t ** 0.7
            for j in range(seg):
                th = 2 * math.pi * j / seg
                dx, dy = w * math.cos(th), w * math.sin(th) + sway * t * t * 3
                V.append((PAN['x'] + math.cos(a) * (out + dx) - math.sin(a) * dy, PAN['y'] + math.sin(a) * (out + dx) + math.cos(a) * dy, z))
                T.append(t)
        for i in range(rings - 1):
            for j in range(seg):
                p, q = base + i * seg + j, base + i * seg + (j + 1) % seg
                F.append((p, q, q + seg, p + seg))
    ob = L.mesh('flames', V, F, m, attr=T)
    ob.visible_shadow = False
    return ob


def pan():
    """얕고 넓은 떡볶이 냄비. 안은 둥글게 닦인 스테인리스, 바닥과 바깥은 불에 그을렸다"""
    x, y, zf = PAN['x'], PAN['y'], PAN['floor']
    b, t, h = PAN['base'], PAN['top'], PAN['h']
    inside = steel('pan_in', '#B4B2AE', rough=0.21, axis='R', brush=0.26, smudge=0.15, tint='#8E8378')
    outside = steel('pan_out', '#8E8C8A', rough=0.33, axis='R', brush=0.3, smudge=0.22, tint='#4B3B31')
    f = 0.050        # 바닥과 벽이 만나는 둥근 자리
    ang = math.atan2(t - b, h)
    P = [(0.001, zf)]
    P += [((b - f) * k / 8, zf) for k in range(1, 9)]
    for k in range(1, 9):       # 둥근 모서리
        a = (math.pi / 2 - ang) * k / 8
        P.append((b - f + f * math.sin(a), zf + f * (1 - math.cos(a))))
    r0, z0 = P[-1]
    for k in range(1, 7):
        q = k / 6
        P.append((r0 + (t - r0) * q, z0 + (zf + h - z0) * q))
    L.lathe('pan_in', list(reversed(P)), inside, None, (x, y, 0), seg=160, sub=1, cap=False)
    w = PAN['wall']
    z1 = zf + h
    rim = [(t, z1), (t + 0.004, z1 + 0.007), (t + 0.013, z1 + 0.010), (t + 0.022, z1 + 0.006), (t + 0.025, z1 - 0.003), (t + 0.021, z1 - 0.012), (t + 0.012, z1 - 0.016)]
    L.lathe('pan_rim', rim, inside, None, (x, y, 0), seg=160, sub=1, cap=False)
    O = [(t + 0.012, z1 - 0.016), (r0 + w + (t - r0) * 0.5, z0 + (z1 - z0) * 0.5), (r0 + w, z0), (b - f * 0.3 + w, zf - 0.006), (b - f, zf - 0.013), (0.2, zf - 0.013), (0.001, zf - 0.013)]
    L.lathe('pan_out', O, outside, None, (x, y, 0), seg=160, sub=1, cap=False)
    grip = steel('grip', '#B9BBBE', rough=0.22, axis='Y', brush=0.12, smudge=0.12)
    for s in (-1, 1):
        q = [(t - 0.028, -0.105, z1 - 0.062), (t + 0.055, -0.100, z1 - 0.040), (t + 0.112, -0.062, z1 - 0.022), (t + 0.124, 0.0, z1 - 0.018),
             (t + 0.112, 0.062, z1 - 0.022), (t + 0.055, 0.100, z1 - 0.040), (t - 0.028, 0.105, z1 - 0.062)]
        L.tube(f'grip{s}', [(x + s * a, y + c, d) for a, c, d in q], 0.0165, grip, res=8)
        for c in (-0.105, 0.105):
            L.ball(f'rivet{s}{c}', 0.021, grip, None, (x + s * (t - 0.018), y + c, z1 - 0.062), (0.55, 1, 1), seg=24, rings=14)


def bat(name, w, d, h, x, y, material, r=0.055):
    """재료 통(바트): 테가 조리대에 걸치고 속은 아래로 앉는다"""
    lip = 0.030
    P = [rr(w, d, r, 0.002), rr(w, d, r, 0.010), rr(w - 0.010, d - 0.010, r - 0.004, 0.0135), rr(w - lip, d - lip, r - 0.012, 0.0125), rr(w - lip - 0.012, d - lip - 0.012, r - 0.014, 0.004)]
    g = 0.030
    P += [rr(w - lip - 0.022 - g * q, d - lip - 0.022 - g * q, r - 0.014, -h * q) for q in (0.06, 0.3, 0.6, 0.86)]
    P += [rr(w - lip - 0.10, d - lip - 0.10, r + 0.012, -h * 0.985), rr(w - lip - 0.16, d - lip - 0.16, r, -h), rr(0.02, 0.02, 0.005, -h)]
    return loft(name, P, material, None, (x, y, 0), cap='last')


def lid(t):
    """재료 통 뚜껑: 가운데가 봉긋한 스테인리스, 까만 꼭지"""
    m = steel('lid', '#C9CCD0', rough=0.17, axis='X', brush=0.12, smudge=0.10)
    w, d, x, y = t['w'] - 0.012, t['d'] - 0.012, t['x'], t['y']
    P = [rr(w, d, 0.050, 0.014), rr(w, d, 0.050, 0.024), rr(w - 0.012, d - 0.012, 0.046, 0.029), rr(w - 0.050, d - 0.050, 0.040, 0.030), rr(w - 0.066, d - 0.066, 0.036, 0.036)]
    for q in (0.12, 0.3, 0.5, 0.72, 0.9):
        P.append(rr((w - 0.07) * (1 - q), (d - 0.07) * (1 - q), 0.036 * (1 - q) + 0.002, 0.038 + 0.022 * math.sin(math.pi / 2 * q)))
    loft('lid_' + t['name'], P, m, None, (x, y, 0), cap='last')
    bk = L.mat('bakelite', '#17171A', rough=0.30, spec=0.55, coat=0.35, coat_rough=0.12)
    L.lathe('lid_' + t['name'] + '_k', [(0, 0.118), (0.020, 0.117), (0.036, 0.110), (0.042, 0.098), (0.038, 0.086), (0.024, 0.076), (0.020, 0.062), (0.026, 0.056)], bk, None, (x, y, 0), seg=40, sub=1, cap=False)


def knob(lay, turn=0.0, only=False):
    """가스 손잡이: 기울어 앉은 판 위의 붉은 에나멜 손잡이와 크림빛 눈금. 쇠 상판에서 이것 하나만 빛깔이 있다. turn 0은 꺼짐, 90은 켜짐"""
    kx, ky = lay['knob']
    g = L.empty('knob_g', (kx, ky, 0.012), None, rot=(R(12), 0, 0))
    if not only:
        base = steel('knobplate', '#AEB2B6', rough=0.3, axis='X', brush=0.2)
        L.lathe('knob_plate', [(0.001, 0.012), (0.116, 0.012), (0.127, 0.008), (0.132, 0.0), (0.132, -0.03)], base, g, seg=64, sub=1)
    t = L.empty('knob_t', (0, 0, 0), g, rot=(0, 0, R(-turn)))
    bk = L.mat('enamel', '#B01E12', rough=0.24, spec=0.5, coat=0.6, coat_rough=0.05)
    L.lathe('knob_body', [(0, 0.066), (0.064, 0.065), (0.080, 0.059), (0.087, 0.048), (0.090, 0.020), (0.097, 0.012), (0.097, 0.010)], bk, t, seg=72, sub=1, cap=False)
    L.rbox('knob_bar', (0.043, 0.172, 0.054), 0.015, bk, t, (0, 0, 0.080), segments=6)
    L.rbox('knob_mark', (0.0135, 0.074, 0.004), 0.002, L.mat('mark', '#F6EFDF', rough=0.4), t, (0, 0.040, 0.1078), segments=3)
    return t


# ───────────── 알전구와 천막
def bulb(x, y, z, glow, k=0):
    glass = bpy.data.materials.get('MAT-bulbglass')
    if not glass:
        glass = bpy.data.materials.new('MAT-bulbglass')
        glass.use_nodes = True
        n = L.NT(glass)
        n.nt.nodes.remove(n.b)
        gl = n.node('ShaderNodeBsdfGlossy')
        L.setv(gl, Roughness=0.02)
        tr = n.node('ShaderNodeBsdfTransparent')
        L.sock(tr, 'Color').default_value = (1.0, 0.97, 0.92, 1)
        fr = n.node('ShaderNodeFresnel')
        fr.inputs[0].default_value = 1.45
        mx = n.node('ShaderNodeMixShader')
        n.link(fr.outputs[0], mx.inputs[0])
        n.link(L.sock(tr, 'BSDF', True), mx.inputs[1])
        n.link(L.sock(gl, 'BSDF', True), mx.inputs[2])
        n.link(mx.outputs[0], L.sock(n.out, 'Surface'))
    r = 0.082
    P = [(0, -r), (r * 0.36, -r * 0.93), (r * 0.72, -r * 0.70), (r * 0.95, -r * 0.31), (r, 0.0), (r * 0.94, r * 0.38), (r * 0.76, r * 0.78), (r * 0.53, r * 1.16), (r * 0.41, r * 1.5)]
    b = L.lathe(f'bulb{k}', P, glass, None, (x, y, z), seg=48, sub=1, cap=False)
    b.visible_shadow = False
    brass = steel('socket', '#8D7B52', rough=0.34, axis='R', brush=0.2)
    L.lathe(f'sock{k}', [(0.034, r * 1.42), (0.037, r * 1.5), (0.037, r * 2.05), (0.030, r * 2.12)], brass, None, (x, y, z), seg=32, sub=1, cap=False)
    blk = L.mat('cordcap', '#141416', rough=0.42, spec=0.4)
    L.lathe(f'sockcap{k}', [(0.040, r * 1.98), (0.044, r * 2.05), (0.044, r * 2.75), (0.030, r * 3.05), (0.012, r * 3.3)], blk, None, (x, y, z), seg=32, sub=1, cap=False)
    # 필라멘트 네 가닥과 그 둘레의 빛 덩이
    for q in range(4):
        a = math.pi / 2 * q + 0.4
        p = [(x + math.cos(a) * 0.013, y + math.sin(a) * 0.013, z + 0.050), (x + math.cos(a) * 0.030, y + math.sin(a) * 0.030, z + 0.010), (x + math.cos(a) * 0.013, y + math.sin(a) * 0.013, z - 0.036)]
        f = L.tube(f'fil{k}{q}', p, 0.0028, glow, res=3)
        f.visible_shadow = False
    return b


# ───────────── 손님 그릇, 물컵, 도마(따로 구워 움직이는 조각)
def melamine():
    if bpy.data.materials.get('MAT-melamine'):
        return bpy.data.materials['MAT-melamine']
    m = L.mat('melamine', '#8FBFAE', rough=0.16, spec=0.5, coat=0.25, coat_rough=0.08)
    n = L.NT(m)
    # 안쪽은 우윳빛, 바깥은 옥빛
    geo = n.node('ShaderNodeNewGeometry')
    sep = n.node('ShaderNodeSeparateXYZ')
    tc = n.node('ShaderNodeTexCoord')
    n.link(L.sock(tc, 'Object', True), L.sock(sep, 'Vector'))
    return m


BOWL = dict(x=0.50, y=1.18, z=0.10, k=1.06, top=0.279 * 1.06, base=0.155 * 1.06, floor=0.018 * 1.06, h=0.129 * 1.06)


def bowl(at=None, k=None, tag='bowl'):
    prof = [(0.001, 0.016), (0.10, 0.0165), (0.150, 0.021), (0.192, 0.036), (0.226, 0.064), (0.252, 0.103), (0.268, 0.138), (0.276, 0.1475), (0.285, 0.150), (0.2865, 0.1455), (0.280, 0.137), (0.265, 0.100), (0.240, 0.058), (0.206, 0.026), (0.160, 0.008), (0.128, 0.004), (0.122, -0.004), (0.112, -0.006), (0.106, 0.000), (0.001, 0.002)]
    k, n = k or BOWL['k'], 9
    out_ = L.mat('jade', '#7FB5A2', rough=0.17, spec=0.5, coat=0.3, coat_rough=0.06)
    in_ = L.mat('ivory', '#F1EFE4', rough=0.15, spec=0.5, coat=0.3, coat_rough=0.06)
    g = L.empty(tag, at or (BOWL['x'], BOWL['y'], BOWL['z'] + 0.006))
    L.lathe(tag + '_in', [(r * k, z * k) for r, z in prof[:n]][::-1], in_, g, seg=96, sub=2, cap=False)
    L.lathe(tag + '_out', [(r * k, z * k) for r, z in prof[n - 1:]][::-1], out_, g, seg=96, sub=2, cap=False)
    return g


CUP = dict(x=-0.70, y=1.20, z=0.10)


def cup():
    """스테인리스 물컵"""
    g = L.empty('cup', (CUP['x'], CUP['y'], CUP['z']))
    m = steel('cup', '#C9CCD0', rough=0.17, axis='Z', brush=0.05, smudge=0.12)
    prof = [(0.001, 0.010), (0.074, 0.010), (0.080, 0.016), (0.090, 0.090), (0.098, 0.168), (0.1015, 0.171), (0.104, 0.167), (0.096, 0.090), (0.086, 0.010), (0.080, 0.001), (0.001, 0.001)]
    L.lathe('cup_body', prof[::-1], m, g, seg=80, sub=2, cap=False)
    w = L.mat('cupwater', '#DCE8F0', rough=0.02, spec=0.6)
    L.sock(L.NT(w).b, 'Transmission Weight').default_value = 0.9
    L.cyl('cup_water', 0.0915, 0.002, w, g, (0, 0, 0.128), seg=64)
    return g


def board(lay):
    """도마: 은행나무 통판. 모서리가 둥글고 칼자국이 옅게 있다"""
    x, y = lay['board']
    g = L.empty('board', (x, y, 0.075))
    m = birch('boardwood', '#E2C79C')
    b = L.rbox('board_top', (1.34, 0.80, 0.070), 0.028, m, g, (0, 0, 0), segments=6)
    return g


def cord(x, y, z, top, k):
    L.tube(f'cord{k}', [(x, y, z + 0.082 * 3.2), (x + 0.004, y, (z + top) / 2 + 0.1), (x, y, top)], 0.0085, L.mat('cordcap', '#141416', rough=0.42, spec=0.4), res=4)


def valance(lay):
    """천막 끝자락: 주홍 펠트가 물결로 내려오고 흰 실땀이 지난다(몽글의 치맛단과 같은 손)"""
    red = L.wool('tarp', '#C9402B', light='#DB563D', dark='#A22F20')
    white = L.wool('tarpw', '#EFE3CF', light='#FBF3E4', dark='#D9C9AE')
    y, z = lay['val']
    X = lay['half']
    w = 0.46
    n = int(2 * X / w) + 1
    for k in range(n):
        cx = (k - (n - 1) / 2) * w
        V, F = [], []
        a, b = 26, 22
        for i in range(b + 1):
            for j in range(a + 1):
                u = j / a * 2 - 1
                t = i / b
                drop = 0.17 + 0.17 * math.sqrt(max(0, 1 - abs(u) ** 2.3))
                V.append((cx + u * (w / 2 - 0.004), y + 0.020 * math.sin(u * 2.4 + k) * t + 0.012 * math.sin(k * 1.7), z + 0.42 - (0.42 + drop) * t))
        for i in range(b):
            for j in range(a):
                p = i * (a + 1) + j
                F.append((p, p + 1, p + a + 2, p + a + 1))
        ob = L.mesh(f'val{k}', V, F, red if k % 2 == 0 else white, None)
        so = ob.modifiers.new('so', 'SOLIDIFY')
        so.thickness = 0.030
        bv = ob.modifiers.new('bv', 'BEVEL')
        bv.width, bv.segments = 0.012, 4
        L.fur(ob, 5200, 0.020, 0.0008, red if k % 2 == 0 else white, lift=0.6, curl=1.0, seed=300 + k, name='fz')


# ───────────── 골목: 카메라가 내려다보니 집들을 뒤로 눕혀 정면이 보이게 세운다
def alley(lay):
    lean = R(-lay.get('lean', 20))
    g = L.empty('alley', (0, lay['alley'][0], lay['alley'][1]), None, rot=(lean, 0, 0))
    felt = lambda nm, c, l, d: L.wool(nm, c, light=l, dark=d)
    walls = [felt('hA', '#3E4F7A', '#4C5E8C', '#2E3C61'), felt('hB', '#56608A', '#67719C', '#434C72'), felt('hC', '#2F3F68', '#3C4D7B', '#243252'), felt('hD', '#4A5682', '#596694', '#384369')]
    roofs = [felt('rA', '#7A3230', '#8E403C', '#5C2422'), felt('rB', '#26345A', '#31416C', '#1B2745'), felt('rC', '#5E3A4E', '#6F475D', '#472A3A')]
    frame = felt('frame', '#2A2A3A', '#36364A', '#1E1E2B')
    glass = L.glow('window', '#FFB45C', 1.0)
    dim = L.glow('window2', '#FF9A48', 1.0)
    door = felt('door', '#33463F', '#40564D', '#26352F')
    for k, h in enumerate(lay['houses']):
        x, w, ht, wall, roof, ws = h['x'], h['w'], h['h'], walls[h['wall']], roofs[h['roof']], h['win']
        y = h.get('y', 0.0)
        b = L.rbox(f'house{k}', (w, 0.9, ht), 0.07, wall, g, (x, y + 0.45, ht / 2))
        L.fur(b, 9000, 0.030, 0.0016, wall, lift=0.7, curl=1.0, seed=500 + k, name='fz', keep=lambda p: p[:, 1] < -0.2)
        L.rbox(f'roof{k}', (w + 0.26, 1.2, 0.30), 0.13, roof, g, (x, y + 0.40, ht + 0.10))
        L.rbox(f'eave{k}', (w + 0.20, 0.34, 0.12), 0.055, roof, g, (x, y - 0.10, ht - 0.05))
        for wx, wz, ww, wh, on in ws:
            L.rbox('wf', (ww + 0.10, 0.08, wh + 0.10), 0.03, frame, g, (x + wx, y - 0.005, wz))
            if on:
                L.rbox('wg', (ww, 0.05, wh), 0.02, glass if on > 1 else dim, g, (x + wx, y - 0.040, wz))
            L.rbox('wm', (0.028, 0.03, wh), 0.01, frame, g, (x + wx, y - 0.075, wz))
            L.rbox('wm', (ww, 0.03, 0.028), 0.01, frame, g, (x + wx, y - 0.075, wz + wh * 0.08))
        if h.get('door') is not None:
            L.rbox('door', (0.44, 0.08, 0.92), 0.05, door, g, (x + h['door'], y - 0.02, 0.46))
    ground = L.plaster('ground', '#39466B', var=0.10, scale=1.4, rough=0.7, pores=False)
    L.rbox('road', (16, 6.0, 0.1), 0.02, ground, g, (0, -1.6, -0.05))
    post = felt('post', '#23283B', '#2E344A', '#191D2C')
    for px, py, ph in lay.get('lamps', []):
        L.tube('post', [(px, py, 0), (px, py, ph * 0.6), (px, py, ph)], 0.035, post, g)
        L.ball('lampball', 0.13, L.glow('lampglow', '#FFC987', 1.0), g, (px, py, ph + 0.10))
    return g


def alley_dress(lay):
    """골목만 구울 때 더하는 것: 지붕의 눈, 밤안개, 늘어진 줄전구, 집마다 받는 푸른 달빛. 조리대에는 영향을 주지 않는다"""
    g = bpy.data.objects['alley']
    snow = L.mat('snow', '#DCE6F6', rough=0.85, spec=0.2, sheen=0.3)
    rng = np.random.default_rng(4)
    for k, h in enumerate(lay['houses']):
        x, w, ht, y = h['x'], h['w'], h['h'], h.get('y', 0.0)
        cap = L.rbox(f'snow{k}', (w + 0.24, 1.16, 0.17), 0.08, snow, g, (x, y + 0.40, ht + 0.275), segments=5)
        for v in cap.data.vertices:
            v.co.z += 0.030 * math.sin(v.co.x * 3.1 + k) + 0.018 * math.sin(v.co.x * 7.3 + v.co.y * 4)
        for wx, wz, ww, wh, on in h['win']:          # 창턱의 눈
            L.rbox('sill', (ww + 0.16, 0.12, 0.055), 0.026, snow, g, (x + wx, y - 0.050, wz - wh / 2 - 0.040))
    # 길가에 쌓인 눈
    for k in range(7):
        L.ball(f'bank{k}', 1.0, snow, g, (-3.6 + 1.2 * k + 0.2 * rng.normal(), -0.30 + 0.12 * rng.normal(), -0.02), (0.72, 0.30, 0.13 + 0.05 * rng.random()), seg=28, rings=14)
    # 집과 집 사이에 매단 줄전구. 크고 드물게
    glow = L.glow('stringglow', '#FFBE78', 5.2)
    wire = L.mat('wire', '#10131C', rough=0.8)
    for a, b, sag, n in lay.get('strings', []):
        pts = []
        for i in range(25):
            t = i / 24
            p = [a[j] + (b[j] - a[j]) * t for j in range(3)]
            p[2] -= sag * 4 * t * (1 - t)
            pts.append(tuple(p))
        L.tube('string', pts, 0.008, wire, g)
        for i in range(n):
            t = (i + 0.6) / (n + 0.2)
            p = pts[int(round(t * 24))]
            L.ball('stringbulb', 0.036, glow, g, (p[0], p[1], p[2] - 0.045), seg=16, rings=10)
    # 켜로 낀 밤안개
    m = bpy.data.materials.new('MAT-mist')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    mix, tr, em = nt.nodes.new('ShaderNodeMixShader'), nt.nodes.new('ShaderNodeBsdfTransparent'), nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (0.075, 0.125, 0.30, 1)
    em.inputs['Strength'].default_value = 0.62
    tc, sep, mp = nt.nodes.new('ShaderNodeTexCoord'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeMapRange')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mp.inputs[0])
    mp.inputs[1].default_value, mp.inputs[2].default_value, mp.inputs[3].default_value, mp.inputs[4].default_value = 0.0, 1.0, 0.34, 0.06
    nt.links.new(mp.outputs[0], mix.inputs[0])
    nt.links.new(tr.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    for y in (-0.55, 1.75, 3.6):
        q = L.mesh('mist', [(-9, y, -0.3), (9, y, -0.3), (9, y, 4.6), (-9, y, 4.6)], [(0, 1, 2, 3)], m, parent=g)
        q.visible_shadow = q.visible_diffuse = q.visible_glossy = False
    # 하늘에 닿는 달빛
    L.lamp('alleymoon', 'SUN', 1.25, (0.50, 0.64, 1.0), loc=(-5, -5, 9), aim=(0.6, 5, 0)).data.angle = 0.12
    for x, y, z, p in lay.get('pools', []):           # 가로등 아래 고인 따뜻한 빛
        o = L.lamp('pool', 'POINT', p, (1.0, 0.70, 0.40), loc=(0, 0, 0))
        o.parent = g
        o.location = (x, y, z)
        o.data.shadow_soft_size = 0.12


# ───────────── 빛: 무리마다 켜고 끈다
class Lights:
    """무리 이름 -> 켤 때의 값. only('bulbs')면 그 무리만 남는다."""

    def __init__(self):
        self.g = {}

    def add(self, group, kind, target, value):
        self.g.setdefault(group, []).append((kind, target, value))

    def _set(self, kind, t, v):
        if kind == 'lamp':
            t.data.energy = v
            t.hide_render = v <= 0
        elif kind == 'glow':
            for n in t.node_tree.nodes:
                if n.type == 'EMISSION':
                    s = L.sock(n, 'Strength')
                    if not s.is_linked:
                        s.default_value = v
        elif kind == 'show':
            t.hide_render = v <= 0
        elif kind == 'world':
            t.node_tree.nodes['Background'].inputs[1].default_value = v

    def only(self, *groups):
        for g, items in self.g.items():
            for kind, t, v in items:
                self._set(kind, t, v if (not groups or g in groups) else 0.0)


def lights(lay, k=None):
    """k: 무리마다 곱할 세기"""
    k = dict(night=1.0, bulbs=1.0, flame=1.0, fire=1.0, **(k or {})) if not k else {**dict(night=1.0, bulbs=1.0, flame=1.0, fire=1.0), **k}
    S = Lights()
    w = bpy.data.worlds.new('W')
    L.scene().world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = L.lin('#33466F')
    S.add('night', 'world', w, 0.20 * k['night'])
    # 달빛은 왼쪽 뒤 위에서, 골목 하늘의 푸른 기운은 넓게
    moon = L.lamp('moon', 'AREA', 1, BLUE, loc=(-3.4, 4.2, 4.6), aim=(0, 0.6, 0.2), size=1.7)
    S.add('night', 'lamp', moon, 210 * k['night'])
    sky = L.lamp('sky', 'AREA', 1, (0.42, 0.56, 1.0), loc=(2.6, 3.4, 4.2), aim=(0, 0.2, 0.0), size=3.2)
    S.add('night', 'lamp', sky, 44 * k['night'])
    S.add('night', 'glow', L.glow('window', '#FFB45C', 1.0), 2.6 * k['night'])
    S.add('night', 'glow', L.glow('window2', '#FF9A48', 1.0), 1.0 * k['night'])
    S.add('night', 'glow', L.glow('lampglow', '#FFC987', 1.0), 9.0 * k['night'])
    # 알전구: 필라멘트는 눈에 보이는 빛, 밝히는 것은 구 광원
    fil = L.glow('filament', '#FFC27A', 1.0)
    S.add('bulbs', 'glow', fil, 420 * k['bulbs'])
    for i, (x, y, z, pw) in enumerate(lay['bulbs']):
        bulb(x, y, z, fil, i)
        cord(x, y, z, lay['val'][1] + 0.6, i)
        p = L.lamp(f'bulbL{i}', 'POINT', 1, WARM, loc=(x, y, z - 0.005))
        p.data.shadow_soft_size = 0.050
        S.add('bulbs', 'lamp', p, pw * k['bulbs'])
    # 천막 안쪽에 튄 빛: 넓고 부드럽게 앞에서
    fill = L.lamp('tent', 'AREA', 1, (1.0, 0.88, 0.70), loc=(0, -1.6, 3.1), aim=(0, 0.5, 0.1), size=3.0, size_y=1.6)
    fill.visible_camera = fill.visible_glossy = False
    S.add('bulbs', 'lamp', fill, 20 * k['bulbs'])
    # 통 위의 작은 등: 날재료가 푸른 그늘에 묻히지 않게, 왼쪽 뒤에서 따뜻하게 스친다
    for i, (x, y, z, aim, pw) in enumerate(lay.get('shelf', [])):
        t = L.lamp(f'shelfL{i}', 'AREA', 1, (1.0, 0.80, 0.56), loc=(x, y, z), aim=aim, size=0.34)
        t.visible_camera = False
        S.add('bulbs', 'lamp', t, pw * k['bulbs'])
    # 가스 불
    f = flames()
    S.add('flame', 'show', f, 1)
    for i in range(10):
        a = 2 * math.pi * i / 10
        p = L.lamp(f'gasL{i}', 'POINT', 1, (0.22, 0.42, 1.0), loc=(PAN['x'] + 0.40 * math.cos(a), PAN['y'] + 0.40 * math.sin(a), 0.085))
        p.data.shadow_soft_size = 0.03
        S.add('flame', 'lamp', p, 1.5 * k['flame'])
    # 손님 머리에서 솟는 불(매운 날)
    fr = L.lamp('fireL', 'POINT', 1, (1.0, 0.36, 0.08), loc=(0.06, 1.30, 1.42))
    fr.data.shadow_soft_size = 0.16
    S.add('fire', 'lamp', fr, 45 * k['fire'])
    return S


# ───────────── 화면 비율마다의 자리
def trays(cols, x0, y0, w, d, gx, gy, names):
    out = []
    for i, nm in enumerate(names):
        c, r = i % cols, i // cols
        out.append(dict(name=nm, x=round(x0 + c * (w + gx), 4), y=round(y0 - r * (d + gy), 4), w=w, d=d))
    return out


GUEST = dict(loc=(0.0, 1.60, -0.215), scale=1.06)      # 손님이 앉는 자리와 크기
NAMES = ['tteok', 'eomuk', 'pa', 'gochu', 'egg', 'ramyeon']
LAY = {
    'p': dict(
        res=(1560, 2532), cam=(0, -3.35, 3.05), aim=(0, 0.07, 0.265), fov=46.0, half=2.6,
        trays=trays(3, -0.440, -0.905, 0.420, 0.445, 0.020, 0.024, NAMES), knob=(0.672, -0.510), board=(0.0, -1.150), val=(0.80, 2.30),
        bulbs=[(-0.655, 0.90, 1.470, 15), (0.690, 0.98, 1.560, 15), (0.12, -1.05, 2.66, 30)], shelf=[(-0.62, -0.60, 0.98, (0.02, -1.16, 0.0), 4.2)], alley=(2.7, -1.75), lean=20,
        houses=[dict(x=-1.42, w=1.75, h=2.5, wall=0, roof=0, win=[(0.42, 1.52, 0.40, 0.46, 2), (-0.35, 1.5, 0.40, 0.46, 0)], door=0.36),
                dict(x=1.50, w=1.80, h=2.2, wall=1, roof=1, win=[(-0.44, 1.36, 0.44, 0.44, 1)], door=0.3),
                dict(x=0.15, w=1.6, h=1.9, y=2.3, wall=2, roof=2, win=[(-0.36, 1.26, 0.34, 0.38, 1), (0.40, 1.26, 0.34, 0.38, 2)])],
        lamps=[(0.60, 0.5, 1.95)], pools=[(0.60, 0.3, 1.80, 26)], strings=[((-0.62, -0.05, 2.30), (0.75, 0.10, 2.05), 0.20, 6)]),
    'l': dict(
        res=(2880, 1440), cam=(0, -3.7, 3.05), aim=(0, 0.385, 0.335), fov=31.0, half=3.6,
        trays=[dict(name=nm, x=(-1.125 if i < 3 else 1.125), y=round(0.405 - 0.535 * (i % 3), 4), w=0.66, d=0.50) for i, nm in enumerate(NAMES)], knob=(0.36, -0.800), board=(-1.400, -0.330), val=(0.80, 1.815),
        dress=dict(odeng=(1.985, 0.215), kettle=(-1.90, 0.545), spoons=(-2.02, 1.205), bowls=(-1.46, 1.195), cups=(1.62, 1.235)),
        bulbs=[(-1.16, 0.95, 1.235, 15), (1.17, 0.95, 1.205, 15), (0.10, -1.25, 2.72, 32)], shelf=[(-1.62, 0.42, 1.02, (-1.12, -0.16, 0.0), 4.2), (1.62, 0.42, 1.02, (1.12, -0.16, 0.0), 4.2)], alley=(2.9, -1.80), lean=20,
        houses=[dict(x=-1.75, w=2.0, h=2.45, wall=0, roof=0, win=[(0.50, 1.50, 0.42, 0.46, 2), (-0.42, 1.5, 0.42, 0.46, 1)], door=0.0),
                dict(x=1.80, w=2.0, h=2.15, wall=1, roof=1, win=[(-0.50, 1.32, 0.46, 0.44, 1), (0.42, 1.32, 0.46, 0.44, 0)], door=0.1),
                dict(x=-3.95, w=2.1, h=2.0, wall=3, roof=2, win=[(0.42, 1.2, 0.42, 0.42, 1)], door=-0.3),
                dict(x=4.05, w=2.2, h=2.55, wall=2, roof=0, win=[(-0.45, 1.6, 0.46, 0.48, 2), (0.4, 0.7, 0.4, 0.4, 1)]),
                dict(x=0.15, w=1.7, h=1.9, y=2.3, wall=2, roof=2, win=[(-0.36, 1.26, 0.34, 0.38, 1), (0.40, 1.26, 0.34, 0.38, 2)])],
        lamps=[(0.62, 0.5, 1.95), (-2.95, 0.2, 2.0)], pools=[(0.62, 0.3, 1.80, 26), (-2.95, 0.0, 1.85, 22)], strings=[((-0.80, -0.05, 2.25), (0.85, 0.10, 2.00), 0.20, 6), ((2.75, 0.0, 2.05), (3.35, 0.1, 2.3), 0.10, 3)]),
}


def make_camera(lay):
    w, h = lay['res']
    cam = L.camera(lay['cam'], lay['aim'], 35)
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle_y = R(lay['fov'])
    return cam
