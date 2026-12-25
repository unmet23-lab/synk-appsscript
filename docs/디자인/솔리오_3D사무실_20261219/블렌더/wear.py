# 솔리오 사무실의 갈아입는 한 벌(시안): 친구의 옷
# 옷은 친구의 몸이나 머리에 매달린다. 몸짓은 그대로 두고 옷만 따라 움직인다
import sets as ST
import math
import numpy as np
import bpy
from mathutils import Vector, Matrix, noise
import lib3d as L
import friends as FR
from lib3d import FRONT

tau = 2 * math.pi
smooth = lambda x: (lambda q: q * q * (3 - 2 * q))(min(1.0, max(0.0, x)))


# ───────────── 천
def cloth(name, color, light, dark, weave=130, rough=0.94, sheen=0.34):
    """결이 보이는 아마천: 씨실과 날실의 잔 요철, 빨아 입은 옅은 얼룩."""
    m, n = L.new_mat(name, color, rough=rough, spec=0.22, sheen=sheen, sheen_tint=light, sheen_rough=0.45)
    if n is None:
        return m
    v = n.coord('Object')
    big = n.noise(v, 5.5, 4, 0.6, 0.5)
    a = n.noise(n.coord('Object', scale=(1, 1, 7)), weave * 0.5, 2, 0.6)
    b = n.noise(n.coord('Object', scale=(7, 7, 1)), weave * 0.5, 2, 0.6)
    col = n.ramp(big, [(0.28, dark), (0.52, color), (0.76, light)])
    col = n.mix(0.22, col, n.ramp(n.math('MULTIPLY', n.math('ADD', a, b), 0.5), [(0.36, dark), (0.64, light)]))
    n.to('Base Color', col)
    n.to('Normal', n.bump(n.math('ADD', a, b), 0.55, 0.006))
    return m


SAGE = lambda: cloth('linen_sage', '#8B967C', '#A2AC92', '#737F66')
CREAM = lambda: cloth('cotton_cream', '#F1E8D8', '#FBF5EA', '#E0D3BC', rough=0.8)
THREAD = lambda: L.mat('sew', '#F0E2C8', rough=0.75, sheen=0.4)
GREEN = lambda: L.yarn('yarn_green', '#4F6650', '#6A8168', '#3B4E3E')
OAT = lambda: L.yarn('yarn_oat', '#DCCBAA', '#EFE2C8', '#C4B08C')
WINE = lambda: L.yarn('yarn_wine', '#8E4240', '#AB5C56', '#6E2F30')


def around(ob, c=(0.0, 0.0)):
    """세로축 둘레에서 몸 겉으로 쏜 자리: (방위각, 높이) -> 점, 바깥쪽"""
    bvh = L.on_mesh(ob).bvh

    def g(th, z):
        d = Vector((math.cos(th), math.sin(th), 0))
        p, n, _, _ = bvh.ray_cast(Vector((c[0], c[1], z)) + d * 3, -d)
        if p is None:
            p, n, _, _ = bvh.find_nearest(Vector((c[0], c[1], z)) + d * 0.3)
        return p, (n if n.dot(d) > 0 else -n)
    return g


def sheet(name, S, nu, nv, m, parent, thick=0.009, sub=1):
    V = [S(2 * i / (nu - 1) - 1, j / (nv - 1)) for j in range(nv) for i in range(nu)]
    F = [(j * nu + i, (j + 1) * nu + i, (j + 1) * nu + i + 1, j * nu + i + 1) for j in range(nv - 1) for i in range(nu - 1)]
    ob = L.mesh(name, V, F, m, parent)
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = thick, 1
    if sub:
        sb = ob.modifiers.new('u', 'SUBSURF')
        sb.levels = sb.render_levels = sub
    return ob


def sew(name, fn, m, parent, step=0.027, on=0.58, r=0.0026, N=300):
    """길을 따라 한 땀씩. 길이 길면 N을 늘린다(땀 하나에 점이 셋은 있어야 한다)."""
    P = [fn(i / N) for i in range(N + 1)]
    d = [0.0]
    for i in range(N):
        d.append(d[-1] + (P[i + 1] - P[i]).length)
    n = max(1, int(d[-1] / step))
    for k in range(n):
        a, b = d[-1] * k / n, d[-1] * (k + on) / n
        q = [P[i] for i in range(N + 1) if a <= d[i] <= b]
        if len(q) >= 3:
            s = L.tube(f'{name}{k}', q[::max(1, len(q) // 4)] + [q[-1]], r, m, parent, res=3)
            s.data.resolution_u = 3


def ribbon(name, C, O, half, m, parent, thick=0.007):
    """점 C와 바깥쪽 O를 따라가는 납작한 끈."""
    n = len(C)
    V, F = [], []
    for i in range(n):
        t = (C[min(i + 1, n - 1)] - C[max(i - 1, 0)]).normalized()
        w = t.cross(O[i]).normalized()
        V += [C[i] - w * half, C[i] + O[i] * 0.002, C[i] + w * half]
    for i in range(n - 1):
        a = 3 * i
        F += [(a, a + 3, a + 4, a + 1), (a + 1, a + 4, a + 5, a + 2)]
    ob = L.mesh(name, V, F, m, parent)
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = thick, 0
    sb = ob.modifiers.new('u', 'SUBSURF')
    sb.levels = sb.render_levels = 1
    return ob


def mow(f, hairs, test, keep=0.2):
    """천 아래 눌린 털. 뿌리는 두고 가닥만 눕힌다."""
    for h in hairs:
        p, _, steps = L.ROOT[h.name]
        cu = h.data
        co = np.empty(len(cu.points) * 3, np.float32)
        cu.position_data.foreach_get('vector', co)
        co = co.reshape(-1, steps, 3)
        m = test(np.asarray(p))
        co[m] = co[m][:, :1] + (co[m] - co[m][:, :1]) * keep
        cu.position_data.foreach_set('vector', co.ravel())
        cu.update_tag()
        for i, (d, rest, kind) in enumerate(f.soft):
            if d.name == cu.name:
                f.soft[i] = (d, co.reshape(-1, 3).copy(), kind)


def apron(f, g, top, waist, bottom, ang, off, flare=0.035, fold=0.012, seed=1, corner=0.11, m=None, pocket=(0.44, 0.52, 0.86), hairs=(), neck=0.10, soft=False, strap=0.021, front=0.0, hang=None):
    """가슴받이와 앞자락이 한 장인 앞치마. ang: 가슴, 허리, 밑단의 반쪽 각(도)."""
    m, th_ = m or SAGE(), THREAD()
    F0, g0 = FRONT + front, g          # front: 몸이 돌아앉은 만큼 앞을 옮긴다. hang: 이 높이부터는 몸을 따라가지 않고 곧게 늘어진다
    if hang is not None:
        def g(th, z):
            p, n = g0(th, max(z, hang))
            return Vector((p.x, p.y, z)), n
    A = [math.radians(a) for a in ang]
    H, vw = top - bottom, (top - waist) / (top - bottom)
    rng = np.random.default_rng(seed)
    ph = rng.random(4) * tau

    def half(v):
        if v < vw:
            return A[0] + (A[1] - A[0]) * smooth((v / vw - 0.66) / 0.34)
        a = A[1] + (A[2] - A[1]) * (v - vw) / (1 - vw)
        r = corner / H
        if v > 1 - r:
            t = (v - (1 - r)) / r
            a *= 1 - 0.26 * (1 - math.sqrt(max(0.0, 1 - t * t)))
        return a

    def S(u, v, lift=0.0):
        z = top + (bottom - top) * v
        th = F0 + u * half(v)
        k = max(0.0, (v - vw) / (1 - vw))
        fo = fold * k ** 1.2 * (math.sin(u * 7.5 + ph[0]) + 0.55 * math.sin(u * 13 + ph[1])) / 1.4
        o = off + flare * k ** 1.6 + fo + 0.007 * noise.noise(Vector((u * 2.4, v * 3.4, seed * 3.1)))
        o -= 0.012 * math.exp(-((v - vw) / 0.040) ** 2) * (0.35 + 0.65 * abs(u))         # 허리끈이 조인 자리
        p, n = g(th, z)
        d = Vector((math.cos(th), math.sin(th), 0))
        q = (n * 0.45 + d * 0.55).normalized()
        return p + q * (o + lift)
    obs = [sheet(f.id + '_apron', S, 84, 60, m, f.body)]
    e = 0.055
    up = 0.0100
    sew(f.id + '_hemL', lambda t: S(-1 + e, 0.03 + 0.94 * t, up), th_, f.body)
    sew(f.id + '_hemR', lambda t: S(1 - e, 0.03 + 0.94 * t, up), th_, f.body)
    sew(f.id + '_hemB', lambda t: S(-0.93 + 1.86 * t, 0.965, up), th_, f.body)
    sew(f.id + '_hemT', lambda t: S(-0.90 + 1.80 * t, 0.030, up), th_, f.body)
    if pocket:
        pw, p0, p1 = pocket
        Q = lambda u, v: S(u * pw * (1 - 0.05 * v), p0 + (p1 - p0) * v, 0.010 + 0.016 * (1 - v) ** 3 * (1 - u * u))
        obs.append(sheet(f.id + '_pocket', Q, 36, 22, m, f.body, 0.008))
        sew(f.id + '_pk', lambda t: S(*(lambda x, y: (x * pw * 0.90 * (1 - 0.05 * y), p0 + (p1 - p0) * y))(*((-1, 3 * t) if t < 1 / 3 else (-1 + 2 * (3 * t - 1), 1.0) if t < 2 / 3 else (1, 3 - 3 * t))), 0.021), th_, f.body, step=0.025)
        sew(f.id + '_pt', lambda t: S((-0.88 + 1.76 * t) * pw, p0 + 0.018, 0.021 + 0.013 * (1 - (2 * t - 1) ** 2)), th_, f.body, step=0.025)
    # 목끈과 허리끈
    for s in (-1, 1):
        C, O = [], []
        for t in np.linspace(0, 1, 40) if neck else ():
            th = F0 + s * (A[0] * 0.84 + t * (math.pi - A[0] * 0.84))
            p, n = g(th, top - 0.012 + neck * math.sin(t * math.pi / 2) ** 0.8)
            C.append(p + n * (off * (0.95 - 0.35 * t) + 0.004))
            O.append(n)
        if neck:
            ribbon(f'{f.id}_neck{s}', C, O, strap, m, f.body)
        C, O = [], []
        for t in np.linspace(0, 1, 40):
            th = F0 + s * (A[1] * 0.96 + t * (math.pi - A[1] * 0.96))
            p, n = g(th, waist - 0.004)
            C.append(p + n * (off * (0.80 - 0.45 * t) + 0.002))
            O.append(n)
        ribbon(f'{f.id}_tie{s}', C, O, strap * 0.95, m, f.body)
    if hairs:
        def under(p):
            v = (top - p[:, 2]) / H
            a = np.abs(np.arctan2(np.sin(np.arctan2(p[:, 1], p[:, 0]) - F0), np.cos(np.arctan2(p[:, 1], p[:, 0]) - F0)))
            hv = np.array([half(min(1.0, max(0.0, q))) for q in v])
            return (v > -0.02) & (v < 0.985) & (a < hv * 0.97)
        mow(f, hairs, under)
    if soft:
        f.add_soft(*obs)
    return S


# ───────────── 뜨개
def sweep(name, C, O, a, b, m, parent, seg=20):
    """납작한 타원 단면을 길을 따라 민다."""
    n = len(C)
    V, F = [], []
    for i in range(n):
        t = (C[min(i + 1, n - 1)] - C[max(i - 1, 0)]).normalized()
        w = t.cross(O[i]).normalized()
        for k in range(seg):
            q = tau * k / seg
            V.append(C[i] + O[i] * b * math.cos(q) + w * a * math.sin(q))
    for i in range(n - 1):
        for k in range(seg):
            p, q = i * seg + k, i * seg + (k + 1) % seg
            F.append((p, q, q + seg, p + seg))
    F += [tuple(reversed(range(seg))), tuple((n - 1) * seg + k for k in range(seg))]
    return L.mesh(name, V, F, m, parent)


def resample(C, O, step):
    d = [0.0]
    for i in range(len(C) - 1):
        d.append(d[-1] + (C[i + 1] - C[i]).length)
    n = max(4, int(d[-1] / step))
    c, o, j = [], [], 0
    for i in range(n + 1):
        x = d[-1] * i / n
        while j < len(d) - 2 and d[j + 1] < x:
            j += 1
        k = (x - d[j]) / max(1e-9, d[j + 1] - d[j])
        c.append(C[j].lerp(C[j + 1], k))
        o.append(O[j].lerp(O[j + 1], k).normalized())
    return c, o


def knit_band(name, C, O, a, b, m, core, parent, seed=1, w=0.030, row=0.024, end=False):
    """길이로 결이 흐르는 목도리. a: 폭의 반, b: 두께의 반"""
    rng = np.random.default_rng(seed)
    C, O = resample(C, O, row)
    n = len(C)
    peri = math.pi * (3 * (a + b) - math.sqrt((3 * a + b) * (a + 3 * b)))
    cols = max(8, int(round(peri / w)))
    ts = [0.0]
    for k in range(400):                       # 단면 둘레를 같은 길이로 나눈다
        q0, q1 = tau * k / 400, tau * (k + 1) / 400
        ts.append(ts[-1] + math.hypot(b * (math.cos(q1) - math.cos(q0)), a * (math.sin(q1) - math.sin(q0))))
    ang = [tau * np.searchsorted(ts, ts[-1] * j / cols) / 400 for j in range(cols)]
    K = L.Knit()
    for i in range(n):
        t = (C[min(i + 1, n - 1)] - C[max(i - 1, 0)]).normalized()
        s = t.cross(O[i]).normalized()
        for q in ang:
            c, sn = math.cos(q), math.sin(q)
            out = (O[i] * (c / b) + s * (sn / a)).normalized()
            K.stitch(C[i] + O[i] * b * c + s * a * sn, t, out, w * 1.22, row, rng, thick=0.62, slant=0.36)
    sweep(name + '_core', C, O, a * 0.93, b * 0.88, core, parent)
    ob = K.build(name, m, parent)
    if end:                                    # 끝의 술
        t = (C[-1] - C[-2]).normalized()
        s = t.cross(O[-1]).normalized()
        for k in range(9):
            u = -0.86 + 1.72 * k / 8
            p = C[-1] + s * a * u
            j = rng.normal(size=3) * 0.007
            L.tube(f'{name}_fr{k}', [p - t * 0.01, p + t * 0.030 + Vector(j) * 0.4 + O[-1] * 0.006, p + t * 0.064 + Vector(j)], 0.0082, m, parent, res=4)
    return ob


def muffler(f, g, z0, a, b, m, core, off=0.010, dip=0.03, tail=None, seed=3, w=0.030, parent=None, twist=0.0):
    """몸을 한 바퀴 두르고 앞으로 한 자락 늘어뜨린다."""
    parent = parent or f.body

    def at(th, z, o):
        p, n = g(th, z)
        d = Vector((math.cos(th), math.sin(th), 0))
        return p + d * o, d
    C, O = [], []
    for t in np.linspace(0, 1, 121):
        th = FRONT + tau * t
        p, d = at(th, z0 - dip * math.cos(th - FRONT) + twist * math.sin(th - FRONT) + 0.010 * math.sin(2 * th + seed), off + b)
        C.append(p)
        O.append(d)
    knit_band(f'{f.id}_muf{seed}', C, O, a, b, m, core, parent, seed, w)
    if tail:
        th0, ln, drift = tail
        C, O = [], []
        for t in np.linspace(0, 1, 24):
            th = FRONT + th0 + drift * t
            z = z0 - dip * math.cos(th0) + a * 0.35 - ln * t
            p, n = g(th, max(0.03, z))
            d = Vector((math.cos(th), math.sin(th), 0))
            o = off + b * (2.35 - 1.2 * smooth(t / 0.45)) + 0.012 * math.sin(math.pi * t)
            C.append(Vector((p.x, p.y, max(0.03, z))) + d * o)
            O.append((n * 0.6 + d * 0.4).normalized())
        knit_band(f.id + '_tail', C, O, a * 0.92, b * 0.80, m, core, parent, seed + 1, w, end=True)


def beanie(f, parent, R, z1, m, core, brim=0.125, N=92, row=0.0255, tilt=(0, 0, 0), pom=None, seed=5, rise=0.41):
    """골지 비니. 접어 올린 단은 곧게 서고, 위는 둥글게 모이며 코를 줄인다."""
    g = L.empty(f.id + '_beanie', (0, 0, 0), parent, rot=tuple(math.radians(v) for v in tilt))
    rng = np.random.default_rng(seed)
    r0 = math.sqrt(R * R - z1 * z1)
    zb = z1 + brim * 0.55                       # 여기서부터 위로 둥글다

    def crown(u, th, o):                        # u 0: 꼭대기, 1: 단 속
        a = u * math.pi / 2
        r = (r0 + 0.004) * math.sin(a) ** 0.86
        return Vector(((r + o * math.sin(a)) * math.cos(th), (r + o * math.sin(a)) * math.sin(th), zb + rise * math.cos(a) + o * math.cos(a)))

    def cuff(u, th, o):                         # u 0: 단 위, 1: 단 아래. 가운데가 살짝 도톰하다
        r = r0 + 0.030 + 0.012 * math.sin(math.pi * u) + o
        return Vector((r * math.cos(th), r * math.sin(th), z1 + brim * (1 - u)))
    K = L.Knit()

    def fill(S, ln, base, rib, k2=True):
        n = max(2, int(ln / row))
        for j in range(N):
            th = tau * (j + 0.5) / N
            for i in range(n):
                u = (i + 0.5) / n
                p0 = S(u, th, base)
                w = tau * max(0.004, p0.xy.length) / N
                k = 1
                while w * k < 0.0170 and k < 32:
                    k *= 2
                if j % k:
                    continue
                q = (j // k) % 4 < 2            # 겉코 둘, 안코 둘
                d = S(min(1, u + 0.01), th, base) - S(max(0, u - 0.01), th, base)
                o = (S(u, th, base + 0.05) - p0).normalized()
                K.stitch(S(u, th, base + (rib if q else -rib)), d, o, min(w * k * (1.34 if q else 1.0), 0.046), row, rng, thick=0.62, slant=0.34)
    fill(crown, 0.66, 0.012, 0.0055)
    fill(cuff, brim, 0.010, 0.0065)
    K.build(f.id + '_beanie_k', m, g)
    prof = [(crown(u, 0, 0).x, crown(u, 0, 0).z) for u in np.linspace(0, 1, 40)]
    prof[0] = (0, prof[0][1])
    L.lathe(f.id + '_beanie_u', prof, core, g, seg=96, sub=0, cap=False)
    L.lathe(f.id + '_beanie_b', [(r0 - 0.004, z1 + brim)] + [(cuff(u, 0, 0).x, cuff(u, 0, 0).z) for u in np.linspace(0, 1, 9)] + [(r0 + 0.002, z1 - 0.004)], core, g, seg=96, sub=0, cap=False)
    if pom:
        b = L.ball(f.id + '_pom', pom * 0.55, core, g, (0, 0, zb + rise + pom * 0.55))
        L.fur(b, int(34000 * max(0.35, FR.HAIR)), pom * 0.60, 0.0015, L.wool('pom_oat', '#E9DBBF', light='#F6EDD9', dark='#D8C6A2', scale=9), lift=1.6, curl=0.9, seed=9, jitter=0.18, name='pom')
    return g


def beret(f, parent, at, r, m, tilt, hair=None, seed=2):
    g = L.empty(f.id + '_beret', at, parent, rot=tuple(math.radians(v) for v in tilt))
    ph = seed * 1.7
    prof = FR.smooth_prof([(0.0, 0.400), (0.16, 0.396), (0.42, 0.372), (0.72, 0.300), (0.94, 0.165), (1.0, 0.030), (0.955, -0.080), (0.84, -0.140), (0.735, -0.155)], 60)
    prof = [(p * r, z * r) for p, z in prof]
    prof[0] = (0, prof[0][1])
    ob = L.lathe(f.id + '_beret_m', prof, m, g, seg=160, rfun=lambda th, t: 1 + (0.022 * math.sin(3 * th + ph) + 0.014 * math.sin(5 * th + 2 * ph)) * t, zfun=lambda th, t: r * (0.020 * math.sin(2 * th + ph) * t - 0.030 * math.exp(-((t - 0.30) / 0.16) ** 2) * (0.5 + 0.5 * math.sin(th + ph))), sub=1, cap=True)
    L.lathe(f.id + '_beret_b', [(0.745 * r, -0.128 * r), (0.765 * r, -0.150 * r), (0.765 * r, -0.225 * r), (0.735 * r, -0.232 * r), (0.70 * r, -0.200 * r)], m, g, seg=120, sub=1, cap=True)
    L.fur(ob, int(30000 * max(0.3, FR.HAIR)), 0.013, 0.00055, m, lift=0.35, curl=0.9, seed=31, name='nap')
    L.tube(f.id + '_beret_s', [(0, 0, 0.39 * r), (0.004, 0.0, 0.47 * r), (0.016, 0.004, 0.525 * r)], 0.0135, m, g, res=5)
    return g


def bow(name, at, parent, m, size=1.0, tilt=0.0, tails=True):
    """맞맨 리본: 고리 둘, 매듭 하나, 짧은 자락 둘."""
    g = L.empty(name, at, parent, rot=(math.radians(tilt), 0, 0))
    k = size
    for s in (-1, 1):
        V, F = [], []
        nu, nv = 26, 12
        for i in range(nu):                    # 고리 하나를 통통한 물방울로 감는다
            u = i / (nu - 1)
            w = math.sin(math.pi * u) ** 0.62
            for j in range(nv):
                q = tau * j / nv
                x = s * (0.018 + 0.118 * u)
                y = 0.030 * w * math.cos(q) - 0.010 * math.sin(math.pi * u)
                z = (0.018 + 0.052 * smooth(u * 1.25)) * math.sin(q) * (1 if u < 0.94 else 0.93) + 0.012 * u + 0.004 * math.sin(3 * q + 5 * u) * w
                V.append((x * k, y * k, z * k))
        for i in range(nu - 1):
            for j in range(nv):
                a, b = i * nv + j, i * nv + (j + 1) % nv
                F.append((a, b, b + nv, a + nv))
        F += [tuple(reversed(range(nv))), tuple((nu - 1) * nv + j for j in range(nv))]
        L.mesh(f'{name}_l{s}', V, F, m, g, subsurf=1)
        if tails:
            C = [Vector((s * (0.010 + 0.052 * t) * k, (-0.012 - 0.006 * math.sin(math.pi * t)) * k, (-0.012 - 0.120 * t) * k)) for t in np.linspace(0, 1, 12)]
            ribbon(f'{name}_t{s}', C, [Vector((0, -1, 0.10)).normalized()] * 12, 0.021 * k, m, g, 0.006 * k)
    L.clay(name + '_k', [('ball', (0, -0.012 * k, 0), (0.025 * k, 0.024 * k, 0.029 * k))], 0.004 * k, 3, m, g)
    return g


def toque(f, parent, at, r, m, tilt=(0, 0, 0), band=0.15, puff=0.26, seed=3):
    """제빵 모자: 반듯한 띠 위로 주름 잡힌 봉긋한 윗부분."""
    g = L.empty(f.id + '_toque', at, parent, rot=tuple(math.radians(v) for v in tilt))
    N = 22
    pl = lambda th: math.cos(N * th)
    L.lathe(f.id + '_toque_b', FR.smooth_prof([(r * 0.985, band + 0.01), (r * 1.010, band), (r * 1.0, band * 0.5), (r * 1.0, 0.012), (r * 0.985, 0.0), (r * 0.94, 0.006)], 24), m, g, seg=176, sub=1, cap=False, rfun=lambda th, t: 1 + 0.0030 * noise.noise(Vector((2 * math.cos(th), 2 * math.sin(th), 4 * t))))
    prof = FR.smooth_prof([(0.0, band + puff), (r * 0.42, band + puff * 0.985), (r * 0.86, band + puff * 0.86), (r * 1.16, band + puff * 0.60), (r * 1.20, band + puff * 0.36), (r * 1.08, band + puff * 0.13), (r * 0.97, band + 0.0), (r * 0.93, band - 0.012)], 64)
    prof[0] = (0, prof[0][1])

    def rf(th, t):
        fold = 0.052 * smooth((t - 0.34) / 0.45)
        return 1 + fold * pl(th + 0.05 * math.sin(3 * th + seed)) + 0.050 * noise.noise(Vector((1.5 * math.cos(th), 1.5 * math.sin(th), 2.2 * t + seed)))
    zf = lambda th, t: 0.050 * noise.noise(Vector((1.9 * math.cos(th) * min(1, 3 * t), 1.9 * math.sin(th) * min(1, 3 * t), seed * 2.0))) * (1 - t)
    L.lathe(f.id + '_toque_p', prof, m, g, seg=264, rfun=rf, zfun=zf, sub=1, cap=False)
    sew(f.id + '_toque_s', lambda t: Vector((r * 1.013 * math.cos(FRONT + tau * (t - 0.5)), r * 1.013 * math.sin(FRONT + tau * (t - 0.5)), 0.022)), L.mat('sew_b', '#B98A63', rough=0.75, sheen=0.4), g, step=0.027, r=0.0026)
    return g


def cap(f, parent, at, r, m, tilt=(0, 0, 0), band=0.075, puff=0.13, seed=8):
    """낮고 납작한 빵집 모자."""
    return toque(f, parent, at, r, m, tilt, band, puff, seed)


def phones(f, parent, c, rx, rz, wood, pad, metal):
    """나무 귀덮개 헤드폰. 헬멧 위로 가죽 띠가 지난다."""
    g = L.empty(f.id + '_phones', c, parent, rot=(math.radians(-6), 0, 0))
    C, O = [], []
    for a in np.linspace(math.radians(6), math.radians(174), 60):
        n = Vector((math.cos(a) / rx, 0, math.sin(a) / rz)).normalized()
        C.append(Vector((rx * math.cos(a), 0, rz * math.sin(a))) + n * 0.022)
        O.append(n)
    sweep(f.id + '_ph_band', C[6:-6], O[6:-6], 0.033, 0.013, pad, g)
    L.tube(f.id + '_ph_wire', [p + n * 0.013 for p, n in zip(C, O)], 0.0072, metal, g, res=5)
    for s in (-1, 1):
        e = L.empty(f'{f.id}_ph{s}', (s * (rx + 0.006), 0, 0.004), g, rot=(0, math.radians(90 * s), 0))
        L.lathe(f'{f.id}_ph_pad{s}', FR.smooth_prof([(0.0, 0.046), (0.060, 0.050), (0.098, 0.044), (0.108, 0.022), (0.098, 0.0), (0.06, -0.006)], 30), pad, e, seg=72, sub=0)
        L.lathe(f'{f.id}_ph_cup{s}', FR.smooth_prof([(0.0, 0.098), (0.050, 0.096), (0.078, 0.082), (0.088, 0.058), (0.086, 0.040), (0.05, 0.036)], 30), wood, e, seg=72, sub=0)
        L.cyl(f'{f.id}_ph_dot{s}', 0.020, 0.006, metal, e, (0, 0, 0.099), bevel=0.002, seg=40)
    return g


def kerchief(f, parent, c, R, m, front=0.60, back=0.10, seed=4):
    """헬멧에 두른 두건. 이마 쪽은 높고 뒤로 갈수록 내려온다."""
    g = L.empty(f.id + '_kerchief', c, parent)
    N, M = 144, 26

    def P(a, th, o):
        d = Vector((math.sin(a) * math.cos(th), math.sin(a) * math.sin(th), math.cos(a)))
        return Vector((d.x * (R[0] + o), d.y * (R[1] + o), d.z * (R[2] + o)))

    def edge(th):
        k = 0.5 + 0.5 * math.cos(th - FRONT)
        z = back + (front - back) * smooth(k * 1.15) + 0.018 * math.sin(3 * th + seed)
        return math.acos(max(-0.9, min(0.98, z)))
    off = lambda u, th: 0.013 + 0.005 * noise.noise(Vector((3 * math.cos(th) * u, 3 * math.sin(th) * u, seed))) + 0.004 * smooth((u - 0.85) / 0.15)
    V, F = [Vector((0, 0, R[2] + 0.014))], []
    for i in range(1, M + 1):
        for j in range(N):
            th = tau * j / N
            V.append(P(edge(th) * i / M, th, off(i / M, th)))
    F += [(0, 1 + j, 1 + (j + 1) % N) for j in range(N)]
    for i in range(M - 1):
        for j in range(N):
            a, b = 1 + i * N + j, 1 + i * N + (j + 1) % N
            F.append((a, a + N, b + N, b))
    ob = L.mesh(f.id + '_kerchief_m', V, F, m, g)
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness, so.offset = 0.008, 1
    sb = ob.modifiers.new('u', 'SUBSURF')
    sb.levels = sb.render_levels = 1
    def hem(t):                                              # 천의 잔주름을 따라가야 땀이 묻히지 않는다
        th = FRONT + tau * (t - 0.5)
        a = edge(th) - 0.066
        return P(a, th, off(a / edge(th), th) + 0.0098)
    sew(f.id + '_ks', hem, THREAD(), g, step=0.027, r=0.0026, N=1200)
    # 도톰하게 말아 접은 단
    L.tube(f.id + '_kroll', [P(edge(FRONT + tau * k / 96) + 0.004, FRONT + tau * k / 96, 0.017) for k in range(96)], 0.0125, m, g, cyclic=True)
    return g


# ───────────── 한 벌
def stem_bow(f, m, size=1.2):
    """유주의 잎자루 밑동에 맨 리본"""
    b = bow('yuzu_bow', (0.0, -0.178, 0.732), f.head, m, size, 0)
    b.rotation_euler = (math.radians(-54), 0, 0)


class Only:
    """이 안에서 지은 것은 그 몸(sit 앉은 몸, curl 웅크린 몸)이 보일 때만 보인다."""
    def __init__(self, f, part):
        self.f, self.part = f, part

    def __enter__(self):
        self.had = set(bpy.data.objects)

    def __exit__(self, *_):
        new = [o for o in bpy.data.objects if o not in self.had]
        self.f.parts[self.part] = [*self.f.parts[self.part], *new]
        for o in new:
            o.hide_render = self.part == 'curl'


def nap_ground(f):
    """웅크린 몸의 겉. down(x, y): 위에서 내려 쏜 자리, ring(점, 축, 각도): 축을 둘러싼 자리"""
    body, head = bpy.data.objects['noya_curlbody'], f.parts['skull']
    B1 = L.on_mesh(body).bvh
    H = Vector((-0.235, -0.165, 0.222))                     # 자는 머리의 자리(office.py의 sleep과 같다)

    def down(x, y, tilt=0.0):
        d = Vector((0, tilt, -1)).normalized()               # tilt가 크면 앞쪽 옆구리를 본다
        o = Vector((x, y, 0.20)) - d * 1.2
        p, n, _, _ = B1.ray_cast(o, d)
        if p is None:
            p, n, _, _ = B1.find_nearest(Vector((x, y, 0.12)))
        return p, (n if n.dot(-d) > 0 else -n)

    def ring(at, axis, q, R0=0.17):
        a = axis.normalized()
        u = a.cross(Vector((0, 0, 1))).normalized()          # 앞
        w = u.cross(a).normalized()                          # 위
        d = (u * math.cos(q) + w * math.sin(q)).normalized()
        p, n, _, _ = B1.ray_cast(at + d * 1.2, -d)
        r = max(R0, (p - at).dot(d) if p is not None else 0)
        return at + d * r, d
    return down, ring, H


def taut(P, soft=14):
    """등에서 앞으로 흘러내리는 천 한 줄. 등과 허벅지 사이의 움푹한 자리는 빠지지 않고 팽팽히 건너간다."""
    hull = []
    for k, p in enumerate(P):
        while len(hull) > 1:
            a, b = P[hull[-2]], P[hull[-1]]
            if (b.y - a.y) * (p.z - a.z) - (b.z - a.z) * (p.y - a.y) < 0:      # y가 줄어드는 쪽으로 간다
                hull.pop()
            else:
                break
        hull.append(k)
    C = [P[0]]
    for a, b in zip(hull, hull[1:]):
        C += [P[a].lerp(P[b], (k - a) / (b - a)) for k in range(a + 1, b + 1)]
    for _ in range(soft):
        C = [C[0]] + [(C[k - 1] + C[k] * 2 + C[k + 1]) / 4 for k in range(1, len(C) - 1)] + [C[-1]]
    return C


def nap_scarf(f, m, core):
    """풀어 놓은 목도리를 등에 걸쳐 덮고 잔다. 앞쪽 끝의 술이 허벅지 위로 늘어진다."""
    down, ring, H = nap_ground(f)
    g = f.parts['curl_g']
    P = []
    for t in np.linspace(0, 1, 90):
        p, n = down(0.150 + 0.050 * t + 0.012 * math.sin(2.6 * t), 0.225 - 0.470 * t, 0.62 * smooth((t - 0.45) / 0.55))
        P.append(p + n * 0.017)
    C, O = taut(P), []
    for k in range(len(C)):
        t = C[min(k + 1, len(C) - 1)] - C[max(k - 1, 0)]
        O.append(Vector((1, 0, 0)).cross(t).normalized())
        if O[-1].z < 0:
            O[-1].negate()
    knit_band('noya_nap', C, O, 0.082, 0.017, m, core, g, 3, 0.025, end=True)


def nap_blanket(f, m):
    """벗은 앞치마를 이불처럼 덮고 잔다. 결과 주머니는 앞치마와 같다. 몸 위에 떨어뜨린 천처럼, 움푹한 자리는 건너가고 몸 밖에서는 가파르게 흘러내린다."""
    g = f.parts['curl_g']
    B1 = L.on_mesh(bpy.data.objects['noya_curlbody']).bvh
    xs, ys = np.linspace(-0.08, 0.64, 91), np.linspace(0.36, -0.44, 101)
    Z = np.full((len(xs), len(ys)), -1.0)
    for i, x in enumerate(xs):
        q = []
        for j, y in enumerate(ys):
            p = B1.ray_cast(Vector((x, y, 1.0)), Vector((0, 0, -1)))[0]
            if p is not None:
                q.append((j, p.z))
        hull = []                                            # 등과 허벅지 사이를 팽팽히 건너간다
        for c in q:
            while len(hull) > 1 and (hull[-1][1] - hull[-2][1]) * (c[0] - hull[-2][0]) <= (c[1] - hull[-2][1]) * (hull[-1][0] - hull[-2][0]):
                hull.pop()
            hull.append(c)
        if hull:
            j = np.arange(q[0][0], q[-1][0] + 1)
            Z[i, j] = np.interp(j, [c[0] for c in hull], [c[1] for c in hull])
    X, Y = np.meshgrid(xs, ys, indexing='ij')
    at = np.c_[X.ravel(), Y.ravel()].astype(np.float32)
    on = Z.ravel() > 0
    src, top = at[on], Z.ravel()[on].astype(np.float32)
    fall = np.concatenate([(top - 2.4 * np.hypot(c[:, None, 0] - src[:, 0], c[:, None, 1] - src[:, 1])).max(1) for c in np.array_split(at, 60)]).reshape(Z.shape)
    for _ in range(9):
        k = np.pad(fall, 1, mode='edge')
        fall = (k[1:-1, 1:-1] * 4 + k[:-2, 1:-1] + k[2:, 1:-1] + k[1:-1, :-2] + k[1:-1, 2:]) / 8
    gx, gy = np.gradient(fall, xs, ys)

    def pick(A, x, y):
        i, j = (x - xs[0]) / (xs[1] - xs[0]), (y - ys[0]) / (ys[1] - ys[0])
        a, b = min(max(int(i), 0), len(xs) - 2), min(max(int(j), 0), len(ys) - 2)
        i, j = i - a, j - b
        return A[a, b] * (1 - i) * (1 - j) + A[a + 1, b] * i * (1 - j) + A[a, b + 1] * (1 - i) * j + A[a + 1, b + 1] * i * j

    def S(u, v, lift=0.0):
        x = 0.216 + 0.182 * u * (0.92 + 0.08 * v) + 0.018 * (v - 0.5)      # 오른쪽은 몸을 돌아 나오는 꼬리에 닿지 않게 그 안에서 끝난다
        y = 0.214 - 0.405 * v - 0.020 * u * u
        n = Vector((-pick(gx, x, y), -pick(gy, x, y), 1.0)).normalized()
        steep = smooth((1 - n.z) / 0.5)                      # 흘러내리는 자리에서만 주름이 깊다
        fold = 0.004 * math.sin(7.0 * u + 1.6 * v) + 0.013 * steep * math.sin(11.0 * u + 0.8)
        p = Vector((x, y, max(0.016, pick(fall, x, y)))) + n * (0.012 + max(-0.005, fold) + lift)
        return p
    sheet('noya_napapron', S, 56, 52, m, g)
    e = 0.93
    th = THREAD()
    sew('noya_naps1', lambda t: S(-e, 0.05 + 0.90 * t, 0.012), th, g)
    sew('noya_naps2', lambda t: S(e, 0.05 + 0.90 * t, 0.012), th, g)
    sew('noya_naps3', lambda t: S(-e + 2 * e * t, 0.95, 0.012), th, g)
    pk = lambda u, v, lift=0.0: S(-0.40 + 0.72 * u, 0.40 + 0.34 * v, 0.010 + lift)      # 주머니
    sheet('noya_nappocket', lambda u, v: pk((u + 1) / 2, v), 22, 18, m, g, thick=0.007)
    sew('noya_naps4', lambda t: pk(0.07 + 0.86 * t, 0.12, 0.010), th, g)
    sew('noya_naps5', lambda t: pk(0.06, 0.20 + 0.72 * t * 3, 0.010) if t < 1 / 3 else pk(0.06 + 0.88 * (t * 3 - 1), 0.92, 0.010) if t < 2 / 3 else pk(0.94, 0.92 - 0.72 * (t * 3 - 2), 0.010), th, g, N=600)


def wear(name, f):
    c = f.id
    hs = lambda head: [h for h in f.root.children_recursive if h.type == 'CURVES' and h.name.startswith(head)]
    if name == 'bakery':
        if c == 'mongle':
            apron(f, around(f.parts['skin']), 0.440, 0.436, 0.135, (66, 66, 72), 0.026, flare=0.034, fold=0.013, seed=2, corner=0.09, pocket=(0.38, 0.30, 0.68), hairs=hs('mongle_skin'), neck=0, soft=True, strap=0.024)
            cap(f, f.body, (0.035, -0.010, 0.918), 0.236, CREAM(), (-7, 9, 0), 0.080, 0.135)
        elif c == 'yuzu':
            apron(f, around(bpy.data.objects['yuzu_dress_under']), 0.372, 0.285, 0.050, (36, 58, 64), 0.046, flare=0.020, fold=0.006, seed=5, corner=0.06, pocket=None, neck=0.012, strap=0.015)
            stem_bow(f, SAGE())
        elif c == 'moru':
            apron(f, around(bpy.data.objects['moru_torso'], (0.0, 0.03)), 0.800, 0.585, 0.245, (24, 58, 60), 0.080, flare=0.030, fold=0.016, seed=3, corner=0.12, pocket=(0.36, 0.52, 0.84), hairs=hs('moru_torso'), neck=0.060, strap=0.028)
        elif c == 'noya':
            lin = SAGE()
            with Only(f, 'curl'):
                nap_blanket(f, lin)
            with Only(f, 'sit'):
              apron(f, around(bpy.data.objects['noya_torso'], (-0.030, -0.020)), 0.712, 0.560, 0.300, (52, 74, 70), 0.014, flare=0.030, fold=0.012, seed=4, corner=0.09, pocket=(0.36, 0.46, 0.78), neck=0.042, strap=0.014, front=math.radians(-22), hang=0.480)
        elif c == 'bito':
            kerchief(f, f.head, (0, 0, 0.258), (0.356, 0.318, 0.272), SAGE(), 0.53, -0.18)
        elif c == 'solio':
            toque(f, f.body, (0.030, -0.020, 0.340), 0.330, CREAM(), (-8, 7, 0), 0.115, 0.200)
    if name == 'walnut':
        oat, core = OAT(), L.wool('core_oat', '#C2AE8A', scale=9)
        if c == 'mongle':
            mow(f, hs('mongle_skin'), lambda p: np.abs(p[:, 2] - 0.43) < 0.10, 0.4)
            g = around(f.parts['skin'])
            muffler(f, g, 0.392, 0.072, 0.036, oat, core, off=0.000, dip=0.030, seed=4, w=0.031, twist=0.020)
            muffler(f, g, 0.478, 0.074, 0.037, oat, core, off=0.002, dip=0.016, tail=(-0.42, 0.40, -0.10), seed=6, w=0.031, twist=-0.024)
        elif c == 'yuzu':
            stem_bow(f, L.wool('felt_wine', '#8A4442', light='#A2605A', dark='#6E3432', scale=14))
        elif c == 'moru':
            beret(f, f.head, (0.085, -0.045, 0.520), 0.390, L.wool('felt_green', '#5B6751', light='#717D66', dark='#485340', scale=14), (-10, 15, 0))
        elif c == 'noya':
            with Only(f, 'curl'):
                nap_scarf(f, WINE(), L.wool('core_wine', '#743634', scale=9))
            with Only(f, 'sit'):
              muffler(f, around(bpy.data.objects['noya_torso'], (0.006, 0.005)), 0.764, 0.046, 0.028, WINE(), L.wool('core_wine', '#743634', scale=9), off=0.002, dip=0.022, tail=(0.62, 0.27, 0.04), w=0.025)
        elif c == 'bito':
            phones(f, f.head, (0, 0.010, 0.258), 0.356, 0.272, ST.wood('Z', ST.SET['walnut']['oak'], 'cup'), L.mat('leather', '#D9C6A4', rough=0.5, spec=0.4, coat=0.1), L.mat('brass', '#D2AC62', rough=0.28, metal=1.0))
        elif c == 'solio':
            beanie(f, f.body, 0.475, 0.150, oat, core, tilt=(-4, 5, 0), pom=0.082)
