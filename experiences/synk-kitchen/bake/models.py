# 실시간으로 움직이는 물건의 모형을 앱이 읽는 묶음(assets/food.bin, food.json)으로 내보낸다. 모양은 구운 판에 담긴 것과 같다.
#   node experiences/synk-games/bake.mjs <이 파일> -- <나갈 폴더>
import os, sys, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Vector, noise
import shop as S
import food as FD
import dress as DR
import friends as FR
L = S.L
R = math.radians
A = sys.argv[sys.argv.index('--') + 1:]
out = A[0]
os.makedirs(out, exist_ok=True)
L.reset()
MODELS = []


def srgb(h):
    return [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def grab(name, ob, color=None, uv=None, alpha=1.0):
    """color: 꼭짓점 자리 -> sRGB 0~1. alpha는 양념이 붙는 정도"""
    bpy.context.view_layer.update()
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    me.calc_loop_triangles()
    nc = [tuple(x.vector) for x in me.corner_normals]
    co = [tuple(v.co) for v in me.vertices]
    key, P, N, T, C, I = {}, [], [], [], [], []
    for tr in me.loop_triangles:
        for li, vi in zip(tr.loops, tr.vertices):
            n, p = nc[li], co[vi]
            k = (vi, tuple(round(x * 24) for x in n))
            if k not in key:
                key[k] = len(P)
                P.append(p)
                N.append(n)
                T.append(uv(p) if uv else (0, 0))
                c = color(p, n) if color else (1, 1, 1)
                C.append(tuple(c[:3]) + ((c[3] if len(c) > 3 else alpha),))
            I.append(key[k])
    ev.to_mesh_clear()
    P = np.array(P, np.float32)
    MODELS.append((name, P, np.array(N, np.float32), np.array(T, np.float32), np.clip(np.array(C, np.float32), 0, 1), np.array(I, np.uint16), None))
    print('MODEL', name, len(P), len(I) // 3, flush=True)
    bpy.data.objects.remove(ob)


def nz(p, f, s=0.0):
    return noise.noise(Vector((p[0] * f + s, p[1] * f, p[2] * f)))


# 떡 셋: 실시간은 꼭짓점을 줄인다
for i in range(3):
    V, F = FD.tteok_verts(seg=30, ends=4, body=13, seed=(1, 4, 6)[i])

    # 네 번째 값은 양념이 붙는 정도: 자른 면은 덜 붙어 뽀얀 속살이 비친다. 겉은 조금 누렇고 자른 면은 희다
    def white(p, n, i=i):
        k = min(1, max(0, (abs(n[0]) - 0.50) / 0.36))
        m = 0.5 + 0.9 * nz(p, 13, i * 3.1)
        return [(a + (b - a) * min(1, max(0, m))) * (1 - k) + c * k for a, b, c in zip(srgb('#EDE0CA'), srgb('#F8F0E2'), srgb('#FCF8EE'))] + [1 - 0.84 * k]
    grab(f'tteok{i}', L.mesh('m', V, F), white)

# 어묵 셋
A_, T_ = FD.EO['a'], FD.EO['t']
for i in range(3):
    V, F, M, UV = FD.eomuk_verts(seed=i * 3 + 1, nu=0, nv=0)
    side = srgb('#F6ECD8')
    ob = L.mesh('m', V, F)

    def col(p, n, i=i):
        k = max(0.0, 1 - abs(n[2]) * 1.35)         # 자른 옆면은 뽀얗다
        return [1 * (1 - k) + s * k * 1.0 for s in side] + [0.92]
    grab(f'eomuk{i}', ob, col, lambda p: (p[0] / A_ + 0.5, p[1] / A_ + 0.5))


# 파 조각: 어슷썰기. 구멍이 없는 길쭉한 잎 모양이고, 겹은 동그란 고리가 아니라 한쪽 끝으로 모이는 조개껍데기 결로 옅게만 보인다
def pa_slice(a, b, t=0.0215, conv=0.55, lines=(0.46, 0.76), bend=0.0055, twist=0.0, shear=0.55, seed=0.0):
    """꼭짓점, 면, 꼭짓점마다의 껍질 값(1 겉껍질의 빛깔, 0 뽀얀 속)"""
    seg = 44
    ring = [(0.0, 0.5, 0.10)]
    for lo, hi, c0, c1, z in ((0.0, lines[0], 0.10, 0.17, 0.40), (lines[0], lines[1], 0.21, 0.31, 0.45), (lines[1], 0.955, 0.36, 0.58, 0.5)):
        for k in (0.10, 0.45, 0.82, 0.96):
            ring.append((lo + (hi - lo) * k, z, c0 + (c1 - c0) * k + (0.13 if k > 0.9 and hi < 0.9 else 0)))
    ring += [(0.982, 0.44, 0.92), (1.0, 0.26, 1.0), (1.0, -0.26, 1.0), (0.982, -0.44, 0.92), (0.94, -0.5, 0.50), (0.0, -0.5, 0.16)]
    V, C, F = [], [], []
    for r, z, c in ring:
        for j in range(seg):
            th = 2 * math.pi * j / seg
            x = a * (r * math.cos(th) + conv * (1 - r))
            y = b * r * math.sin(th) * (1 - 0.13 * math.cos(th) ** 2) * (1 + 0.05 * math.sin(2 * th + seed) + 0.03 * math.sin(3 * th + seed * 2))
            zz = z * t
            V.append((x + zz * shear, y, zz + bend * (x / a) ** 2 + twist * (x / a) * (y / b)))
            C.append(c)
    n = len(ring)
    for i_ in range(n - 1):
        for j in range(seg):
            p, q = i_ * seg + j, i_ * seg + (j + 1) % seg
            F.append((p, p + seg, q + seg, q))
    return V, F, C


def pa_strip(a, b, w=0.0135, t=0.0175, half=1.45, seed=0.0):
    """겉 겹 하나가 벗겨진 조각: 양 끝이 가늘어지는 초승달"""
    V, C, F = [], [], []
    m, prof = 34, [(-0.5, 0.30, 0.42), (-0.38, 0.5, 0.40), (0.30, 0.5, 0.62), (0.46, 0.34, 1.0), (0.5, 0.0, 1.0), (0.46, -0.34, 1.0), (0.30, -0.5, 0.7), (-0.38, -0.5, 0.30), (-0.5, -0.30, 0.36)]
    for i_ in range(m + 1):
        u = i_ / m * 2 - 1
        th, k = u * half, (1 - abs(u) ** 2.6) * 0.86 + 0.14
        for d, z, c in prof:
            r = 1 + (d * w * k) / b
            x, y = a * r * math.sin(th), b * r * math.cos(th) - b * 0.62
            V.append((x, y, z * t * (0.55 + 0.45 * k) + 0.006 * u * u + 0.0012 * math.sin(u * 5 + seed)))
            C.append(c)
    n = len(prof)
    for i_ in range(m):
        for j in range(n):
            p, q = i_ * n + j, i_ * n + (j + 1) % n
            F.append((p, p + n, q + n, q))
    F.append(tuple(range(n)))
    F.append(tuple(m * n + j for j in range(n))[::-1])
    return V, F, C


for i, (V, F, C) in enumerate([pa_slice(0.0590, 0.0290, seed=0.4), pa_slice(0.0535, 0.0300, conv=-0.50, lines=(0.40, 0.70), bend=-0.0040, twist=0.0030, seed=1.9), pa_strip(0.0540, 0.0330), pa_slice(0.0640, 0.0262, conv=0.60, lines=(0.52, 0.80), bend=0.0075, twist=-0.0035, seed=3.1)]):
    key = {}
    for v, c in zip(V, C):
        key[tuple(round(x, 5) for x in v)] = max(c, key.get(tuple(round(x, 5) for x in v), 0))
    grab(f'pa{i}', L.mesh('m', V, F), lambda p, n, key=key: [key.get(tuple(round(x, 5) for x in p), 0.4), 1, 1, 0.42])


# 도마 위에 누운 파 한 대: x를 따라 0에서 1.05까지. 빛깔은 길이로 정한다
def leek(ln=1.02, r0=0.036):
    V, F = [], []
    seg, n = 26, 66
    for i in range(n + 1):
        t = i / n
        x = t * ln
        r = r0 * (1 + 0.16 * math.exp(-((t - 0.02) / 0.035) ** 2) - 0.10 * t) * (0.55 + 0.45 * min(1, t / 0.012))
        sq = 1 - 0.30 * max(0, (t - 0.45) / 0.55)
        w = 1 + 0.55 * max(0, (t - 0.50) / 0.5)
        for j in range(seg):
            th = 2 * math.pi * j / seg
            y = r * w * math.cos(th)
            z = r * sq * math.sin(th)
            if t > 0.55:          # 잎이 두 갈래로 갈라지는 골
                z -= 0.016 * (t - 0.55) / 0.45 * math.exp(-(y / 0.012) ** 2) * (1 if math.sin(th) > 0 else 0)
            V.append((x, y + 0.012 * math.sin(t * 5.0), z + r0 * sq + 0.004 * math.sin(t * 7)))
    for i in range(n):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            F.append((a, a + seg, b + seg, b))
    F.append(tuple(reversed(range(seg)))[::-1])
    F.append(tuple(n * seg + j for j in range(seg))[::-1])
    return V, F


STOPS = [(0.0, '#EDE7D2'), (0.16, '#F6F4E8'), (0.36, '#DFEABB'), (0.52, '#93BF5C'), (0.70, '#4E8D31'), (1.0, '#2F6D27')]


def ramp(t):
    for (a, ca), (b, cb) in zip(STOPS, STOPS[1:]):
        if t <= b:
            k = (t - a) / (b - a)
            return [x + (y - x) * k for x, y in zip(srgb(ca), srgb(cb))]
    return srgb(STOPS[-1][1])


V, F = leek()
grab('leek', L.mesh('m', V, F), lambda p, n: [min(1, c * (1 + 0.10 * math.sin(math.atan2(n[2], n[1]) * 21))) for c in ramp(p[0] / 1.02)] + [0.4])


# 숟갈(스테인리스 밥숟갈)과 그 위의 고추장 한 덩이. 손잡이는 +x로 뻗는다
def spoon():
    V, F = [], []
    nu, nv = 40, 14
    top = []

    def half(x):                 # x에서의 반폭
        if x < 0.0:
            return 0.066 * math.sqrt(max(0.0, 1 - (x / 0.098) ** 2)) if x > -0.098 else 0
        a = 0.066 * math.sqrt(max(0.0, 1 - (x / 0.115) ** 2)) if x < 0.115 else 0
        return max(a, 0.0155 + 0.010 * max(0, (x - 0.30) / 0.32) ** 1.5)

    def mid(x):                  # 가운데 줄의 높이
        bowl = -0.030 * max(0.0, 1 - (x / 0.105) ** 2) ** 0.9 if abs(x) < 0.105 else 0
        return bowl + 0.055 * math.sin(math.pi * min(1, max(0, (x - 0.08) / 0.55))) * 0.55 + 0.02 * max(0, x - 0.4)
    xs = [-0.098 * math.cos(math.pi / 2 * k / 14) for k in range(15)] + [0.62 * (k / 34) ** 1.25 for k in range(1, 35)]
    for side in (0, 1):
        for x in xs:
            h, m = half(x), mid(x)
            for j in range(nv + 1):
                v = j / nv * 2 - 1
                edge = 0.0 if abs(x) < 0.105 else 0.004 * (1 - v * v)
                dish = (0 - m) * (v * v) if abs(x) < 0.105 else 0
                V.append((x, v * h, m + dish + edge - side * 0.0065 * (1 - 0.5 * abs(v) ** 4)))
    w = nv + 1
    n = len(xs)
    for side in (0, 1):
        o = side * n * w
        for i in range(n - 1):
            for j in range(nv):
                a = o + i * w + j
                f = (a, a + w, a + w + 1, a + 1)
                F.append(f if side == 0 else f[::-1])
    for i in range(n - 1):
        for j in (0, nv):
            a, b = i * w + j, i * w + j + w
            c, d = a + n * w, b + n * w
            F.append((a, c, d, b) if j == 0 else (a, b, d, c))
    F.append(tuple((n - 1) * w + j for j in range(w)) + tuple(n * w + (n - 1) * w + j for j in reversed(range(w))))
    return V, F


V, F = spoon()
ob = L.mesh('m', V, F)
grab('spoon', ob, lambda p, n: srgb('#D4D6D9'))
b = L.ball('m', 1.0, None, seg=34, rings=22)
for v in b.data.vertices:
    x, y, z = v.co
    k = 1 + 0.16 * noise.noise(Vector((x * 2.1, y * 2.1, z * 2.1 + 4))) + 0.05 * noise.noise(Vector((x * 6, y * 6, z * 6)))
    v.co = (x * 0.074 * k, y * 0.052 * k, (z * 0.036 * k if z > 0 else z * 0.018) + 0.0 + (0.016 * max(0, 1 - math.hypot(x, y) * 2.4)))
grab('blob', b, lambda p, n: srgb('#8A1207'))


# 국자
def ladle():
    # 테는 가는 날이 아니라 동그랗게 말린 입술이다. 날카로우면 화면에서 흰 점선으로 부서진다
    lip = [(0.1124 + 0.0036 * math.cos(a), 0.0062 + 0.0036 * math.sin(a)) for a in np.linspace(math.pi, -0.35 * math.pi, 9)]
    prof = [(0.001, -0.070), (0.040, -0.066), (0.078, -0.050), (0.100, -0.022), (0.107, -0.002)] + lip + [(0.106, -0.026), (0.081, -0.054), (0.042, -0.0705), (0.001, -0.0755)]
    ob = L.lathe('m', prof, None, seg=64, sub=0, cap=False)
    return ob


ob = ladle()
grab('ladle', ob, lambda p, n: srgb('#D0D2D5') + [0.0 if math.hypot(p[0], p[1]) > 0.1075 and p[2] > 0.0015 else 1.0])


# 국자에 담긴 국물: 판판하고, 쇠에 닿은 가장자리만 살짝 기어오른다
ob = L.lathe('m', [(0.0004, 0.0), (0.050, 0.0), (0.080, 0.0002), (0.0930, 0.0014), (0.0990, 0.0040), (0.1030, 0.0085)], None, seg=56, sub=0, cap=False)
grab('pool', ob)


# 손잡이: 아래는 납작한 스테인리스 띠, 위는 손에 쥐는 검은 손잡이. 띠는 한가운데가 길게 눌려 있어 빛이 두 줄로 흐른다
WAY = np.array(FR.smooth_prof([(0.094, -0.030), (0.1125, 0.002), (0.121, 0.060), (0.146, 0.200), (0.196, 0.450), (0.254, 0.720), (0.316, 0.985), (0.338, 1.080)], 96))


def along(z0, z1, n):
    i = [k for k in range(len(WAY)) if z0 <= WAY[k][1] <= z1]
    P = WAY[i]
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    P = np.c_[np.interp(np.linspace(0, s[-1], n), s, P[:, 0]), np.interp(np.linspace(0, s[-1], n), s, P[:, 1])]
    tg = np.gradient(P, axis=0)
    return P, tg / np.linalg.norm(tg, axis=1)[:, None], np.linspace(0, 1, n)


def sweep(z0, z1, n, sect):
    """sect(t) -> 자른 면의 점들 [(옆, 바깥)]. 길을 따라 이어 붙인다"""
    P, tg, s = along(z0, z1, n)
    V, F = [], []
    for (x, z), (dx, dz), t in zip(P, tg, s):
        q = sect(t)
        V += [(x + dz * o, y, z - dx * o) for y, o in q]
    m = len(q)
    for i in range(n - 1):
        for j in range(m):
            a, b = i * m + j, i * m + (j + 1) % m
            F.append((a, b, b + m, a + m))
    F += [tuple(range(m))[::-1], tuple((n - 1) * m + j for j in range(m))]
    return V, F


def strap(t):
    w = 0.0225 - 0.0050 * math.sin(math.pi * min(1, t / 0.9)) + (0.0060 * (1 - t / 0.10) if t < 0.10 else 0)
    dip = 0.0046 * min(1, max(0, (t - 0.10) / 0.10))
    up = [(u * w, 0.0062 * (1 - abs(u) ** 5) - dip * math.exp(-(u / 0.48) ** 4)) for u in np.linspace(-1, 1, 15)]
    return up + [(u * w, -0.0022 * (1 - abs(u) ** 5)) for u in np.linspace(1, -1, 9)[1:-1]]


def grip(t):
    e = min(1, math.sqrt(max(0.0, 1 - (1 - min(1, t / 0.055)) ** 2)) * 0.62 + 0.38, math.sqrt(max(0.0, 1 - (1 - min(1, (1 - t) / 0.085)) ** 2)) + 0.02)
    w, h = (0.0265 + 0.0050 * t - 0.0032 * math.sin(math.pi * t)) * e, 0.0165 * e
    return [(w * math.copysign(abs(math.cos(a)) ** 0.72, math.cos(a)), h * math.copysign(abs(math.sin(a)) ** 0.80, math.sin(a)) + 0.002) for a in np.linspace(0, 2 * math.pi, 27)[:-1]]


V, F = sweep(-0.031, 0.600, 46, strap)
grab('ladleh', L.mesh('m', V, F), lambda p, n: srgb('#D4D6D9'))
V, F = sweep(0.560, 1.085, 40, grip)
grab('ladleg', L.mesh('m', V, F), lambda p, n: srgb('#1D1E21'))


# 그릇: 비취빛 멜라민. 가장자리가 바깥으로 살짝 말린다
def bowl(R0=0.285, H=0.150):
    prof = [(0.001, 0.016), (0.10, 0.0165), (0.150, 0.021), (0.192, 0.036), (0.226, 0.064), (0.252, 0.103), (0.268, 0.138), (0.276, 0.1475), (0.285, 0.150), (0.2865, 0.1455), (0.280, 0.137), (0.265, 0.100), (0.240, 0.058), (0.206, 0.026), (0.160, 0.008), (0.128, 0.004), (0.122, -0.004), (0.112, -0.006), (0.106, 0.000), (0.001, 0.002)]
    return L.lathe('m', prof[::-1], None, seg=56, sub=0, cap=False)


grab('bowl', bowl(), lambda p, n: srgb('#EFF1E9') if (n[2] > 0.05 and math.hypot(p[0], p[1]) < 0.279) else srgb('#5FA08B'))


# 양은 주전자: 넓은 화면의 상판에 구워 둔 것과 같은 모양이다. 쇠와 까만 데(꼭지, 손잡이, 주둥이 속)를 나눈다. 부리는 +x
def kettle():
    a = set(bpy.data.objects)
    DR.kettle(0, 0, 0, fine=False)
    bpy.context.view_layer.update()
    dg, two = bpy.context.evaluated_depsgraph_get(), {True: ([], []), False: ([], [])}
    mine = [o for o in bpy.data.objects if o not in a]
    for o in mine:
        if o.type not in ('MESH', 'CURVE'):
            continue
        V, F = two[o.data.materials[0].name.startswith('MAT-yangeun') or 'yangeun' in o.data.materials[0].name]
        ev = o.evaluated_get(dg)
        me, n = ev.to_mesh(), len(V)
        V += [tuple(o.matrix_world @ v.co) for v in me.vertices]
        F += [tuple(n + k for k in p.vertices) for p in me.polygons]
        ev.to_mesh_clear()
    for o in mine:
        bpy.data.objects.remove(o)
    return L.mesh('m', *two[True]), L.mesh('n', *two[False])


body, black = kettle()
grab('kettle', body, lambda p, n: srgb('#DDB463'))
grab('kettlek', black, lambda p, n: srgb('#17171A'))


# 칼: 넓적한 부엌칼. 날은 -z를 보고 끝은 -x
def knife():
    V, F = [], []
    ln, ht = 0.86, 0.185
    n = 30
    for i in range(n + 1):
        t = i / n
        x = -ln + ln * t
        lo = -ht + 0.020 * (1 - t) ** 3 + 0.095 * max(0, 1 - t / 0.17) ** 2.0
        hi = -0.012 - 0.060 * max(0, 1 - t / 0.30) ** 2.2
        if lo > hi - 0.001:
            lo = hi - 0.001
        for z, w in ((lo, 0.0004), (lo + 0.020 * min(1, t * 6 + 0.15), 0.0052), (lo + (hi - lo) * 0.6, 0.0064), (hi, 0.0072)):
            V.append((x, w, z))
        for z, w in ((hi, 0.0072), (lo + (hi - lo) * 0.6, 0.0064), (lo + 0.020 * min(1, t * 6 + 0.15), 0.0052), (lo, 0.0004)):
            V.append((x, -w, z))
    for i in range(n):
        for j in range(8):
            a, b = i * 8 + j, i * 8 + (j + 1) % 8
            F.append((a, b, b + 8, a + 8))
    F.append(tuple(range(8))[::-1])
    F.append(tuple(n * 8 + j for j in range(8)))
    return V, F


V, F = knife()
ob = L.mesh('m', V, F, smooth=False)
grab('knife', ob, lambda p, n: srgb('#D9DBDE'))
ob = L.rbox('m', (0.40, 0.044, 0.078), 0.020, None, None, (0, 0, 0), segments=5)
me = ob.data
for v in me.vertices:
    v.co.x += 0.205
    v.co.z -= 0.058
grab('knifeh', ob, lambda p, n: srgb('#2A2321'))

# 냄비에 깨 넣은 계란: 물결진 흰자 위에 노른자가 볼록하다
def poached():
    V, F, seg = [], [], 44
    prof = [(0.0, 0.050), (0.018, 0.049), (0.033, 0.043), (0.043, 0.033), (0.049, 0.0235), (0.056, 0.0215), (0.072, 0.0205), (0.092, 0.0165), (0.106, 0.0105), (0.114, 0.003), (0.110, -0.004), (0.088, -0.008), (0.040, -0.010), (0.0, -0.010)]
    for k, (r, z) in enumerate(prof):
        for j in range(seg):
            th = 2 * math.pi * j / seg
            w = min(1, max(0, (r - 0.050) / 0.05))
            q = 1 + w * (0.10 * math.sin(3 * th + 0.6) + 0.07 * math.sin(5 * th + 2.0) + 0.035 * math.sin(9 * th))
            x, y = r * q * math.cos(th), r * q * math.sin(th)
            V.append((x, y, z + w * 0.007 * nz((x, y, 0), 26) + w * 0.004 * math.sin(7 * th + r * 60)))
    for i in range(len(prof) - 1):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            F.append((a, a + seg, b + seg, b))
    return V, F


V, F = poached()
YOLK, WHITE = srgb('#F6A11A'), srgb('#FCFAF2')
grab('egg', L.mesh('m', V, F), lambda p, n: (YOLK if math.hypot(p[0], p[1]) < 0.0475 and p[2] > 0.02 else WHITE) + [0.35])


# 껍데기 두 쪽: 들쭉날쭉하게 갈라진다. 겉은 갈색, 속은 희다
def shell(top):
    V, F, seg, n = [], [], 40, 12
    R0 = 0.092
    crack = lambda th: 0.012 * math.sin(5 * th) + 0.010 * math.sin(11 * th + 1.0) + 0.006 * math.sin(17 * th + 2.0)
    for side in (0, 1):
        for i in range(n + 1):
            for j in range(seg):
                th = 2 * math.pi * j / seg
                c0 = math.acos(max(-0.99, min(0.99, crack(th) / R0)))
                ph = (c0 * i / n) if top else (math.pi - (math.pi - c0) * i / n)
                r = (R0 - 0.004 * side) * math.sin(ph) * (1 - 0.09 * math.cos(ph))
                V.append((r * math.cos(th), r * math.sin(th), (R0 * 1.24 - 0.004 * side) * math.cos(ph)))
    for side in (0, 1):
        o = side * (n + 1) * seg
        for i in range(n):
            for j in range(seg):
                a, b = o + i * seg + j, o + i * seg + (j + 1) % seg
                f = (a, a + seg, b + seg, b) if top else (a, b, b + seg, a + seg)
                F.append(f if side == 0 else f[::-1])
    for j in range(seg):
        a, b = n * seg + j, n * seg + (j + 1) % seg
        o = (n + 1) * seg
        F.append((a, a + o, b + o, b) if top else (a, b, b + o, a + o))
    return V, F


for i in (0, 1):
    V, F = shell(i == 0)
    grab(f'shell{i}', L.mesh('m', V, F), lambda p, n: srgb('#D9A071') if (n[0] * p[0] + n[1] * p[1] + n[2] * p[2]) > 0 else srgb('#FBF6EC'))


# 라면 사리: 네모난 덩이가 끓으면서 풀린다. 같은 가닥의 두 모양을 함께 적는다
def noodles(strands=36, pts=44, seg=5, r=0.0074):
    rng = np.random.default_rng(12)
    A_, B_, layers = [], [], 4
    per = strands // layers + 1
    k = 0
    for s in range(strands):
        ly, li = s % layers, s // layers
        y0 = -0.130 + 0.260 * (li + 0.5 * (ly % 2)) / (per - 0.5)
        ph = rng.uniform(0, 6.28)
        cx, cy, rad, a0 = rng.normal(0, 0.078), rng.normal(0, 0.078), rng.uniform(0.035, 0.170), rng.uniform(0, 6.28)
        turn = rng.choice([-1, 1]) * rng.uniform(2.6, 4.6)
        zz = 0.012 + 0.050 * rng.uniform(0, 1)
        far = rng.uniform(0.205, 0.310)
        a, b = [], []
        for i in range(pts):
            t = i / (pts - 1)
            w = t * 6.5 * 2 * math.pi
            a.append((-0.140 + 0.280 * t + 0.006 * math.sin(w * 2 + ph), y0 + 0.0175 * math.sin(w + (ly % 2) * 1.4), 0.010 + 0.0205 * ly + 0.0070 * math.cos(w + ph)))
            q = a0 + turn * (t - 0.5)
            rr = rad * (1 + 0.25 * math.sin(t * 5 + ph)) + 0.0125 * math.sin(w)
            x, y = cx + rr * math.cos(q), cy + rr * math.sin(q)
            # 바깥으로 갈수록 부드럽게 되돌린다. 한 원에 맞춰 자르면 가닥들이 겹쳐 둥근 테처럼 보인다
            d, q = math.hypot(x, y), math.atan2(y, x)
            top = far + 0.016 * math.sin(3 * q + ph)
            e = d if d < 0.13 else 0.13 + (top - 0.13) * (1 - math.exp(-(d - 0.13) / (top - 0.13)))
            x, y = x * e / max(d, 1e-6), y * e / max(d, 1e-6)
            b.append((x, y, zz * (1 - 0.55 * (min(e, 0.27) / 0.27) ** 2) + 0.010 * math.cos(w * 0.5 + ph)))
        A_.append(a)
        B_.append(b)
    def skin(paths):
        V, N = [], []
        for p in paths:
            p = np.array(p)
            tg = np.gradient(p, axis=0)
            tg /= np.linalg.norm(tg, axis=1)[:, None] + 1e-9
            up = np.array([0.0, 0.0, 1.0])
            for i in range(len(p)):
                e = np.cross(tg[i], up)
                e /= np.linalg.norm(e) + 1e-9
                u = np.cross(e, tg[i])
                for j in range(seg):
                    q = 2 * math.pi * j / seg
                    o = e * math.cos(q) + u * math.sin(q)
                    V.append(p[i] + o * r)
                    N.append(o)
        return np.array(V, np.float32), np.array(N, np.float32)
    P, N = skin(A_)
    Q, M = skin(B_)
    I = []
    for s in range(strands):
        for i in range(pts - 1):
            for j in range(seg):
                a = (s * pts + i) * seg + j
                b = (s * pts + i) * seg + (j + 1) % seg
                I += [a, a + seg, b + seg, a, b + seg, b]
    C = np.tile(np.array(srgb('#F7DC93') + [0.75], np.float32), (len(P), 1))
    C[:, :3] *= (0.94 + 0.10 * rng.random(strands)).repeat(pts * seg)[:, None]
    MODELS.append(('ramyeon', P, N, np.zeros((len(P), 2), np.float32), np.clip(C, 0, 1), np.array(I, np.uint16), (Q, M)))
    print('MODEL ramyeon', len(P), len(I) // 3, flush=True)


noodles()

head, blob = [], bytearray()
for name, P, N, T, C, I, Q in MODELS:
    s = float(max(np.abs(P).max(), np.abs(Q[0]).max() if Q else 0))
    rad = float(max(np.linalg.norm(P, axis=1).max(), np.linalg.norm(Q[0], axis=1).max() if Q else 0))
    h = dict(name=name, v=len(P), i=len(I), s=round(s, 6), r=round(rad, 5), lo=[round(float(x), 5) for x in P.min(0)], hi=[round(float(x), 5) for x in P.max(0)], at=len(blob))
    blob += np.round(P / s * 32767).astype('<i2').tobytes()
    blob += np.zeros((-len(blob)) % 4, np.uint8).tobytes()
    blob += np.round(np.concatenate([N, np.zeros((len(N), 1), np.float32)], 1) * 127).astype('i1').tobytes()
    blob += np.round(np.clip(T, 0, 1) * 65535).astype('<u2').tobytes()
    blob += np.round(C * 255).astype('u1').tobytes()
    blob += I.astype('<u2').tobytes()
    blob += np.zeros((-len(blob)) % 4, np.uint8).tobytes()
    if Q:
        h['q'] = len(blob)
        blob += np.round(Q[0] / s * 32767).astype('<i2').tobytes()
        blob += np.zeros((-len(blob)) % 4, np.uint8).tobytes()
        blob += np.round(np.concatenate([Q[1], np.zeros((len(Q[1]), 1), np.float32)], 1) * 127).astype('i1').tobytes()
    head.append(h)
open(os.path.join(out, 'food.bin'), 'wb').write(blob)
json.dump(head, open(os.path.join(out, 'food.json'), 'w'))
print('DONE', len(blob), 'bytes', len(head), 'models')
