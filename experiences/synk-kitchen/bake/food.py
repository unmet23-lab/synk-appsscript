# 재료: 떡, 어묵, 파, 고추장, 계란, 라면. 통에 담긴 모습과, 실시간으로 그릴 모형의 정본
import math, json, os
import numpy as np
import bpy
from mathutils import Vector, Matrix, noise
import shop as S
L = S.L
R = math.radians
HERE = os.path.dirname(os.path.abspath(__file__))


# ───────────── 떡: 가래떡을 짧게 자른 것. 양 끝은 비스듬히 잘린 면이다
TT = dict(len=0.318, r=0.0490)


def tteok_verts(seg=44, ends=5, body=20, seed=0, edge=0.0105):
    """(꼭짓점, 면). 길이는 x. 틀에서 뽑아 칼로 뚝뚝 자른 가래떡: 저마다 조금 휘고, 눌리고, 칼이 지나간 끝은 납작하다"""
    rng = np.random.default_rng(900 + seed * 7)
    u = lambda a, b: a + (b - a) * rng.random()
    ln, r = TT['len'] * u(0.95, 1.05), TT['r'] * u(0.97, 1.04)
    cut = [u(0.10, 0.30) * (1 if rng.random() < 0.5 else -1) for _ in range(2)]
    tw = [u(-0.7, 0.7) for _ in range(2)]                       # 자른 면이 기운 쪽
    bend, sway, flat = u(0.008, 0.019), u(-0.007, 0.007), u(0.90, 0.955)
    dents = [(u(-0.42, 0.42) * ln, u(0, 6.28), u(0.05, 0.10), u(0.030, 0.055), u(0.45, 0.8)) for _ in range(4)]
    prof = [(-0.0016, 0.40), (-0.0012, 0.74)]                   # 자른 면은 가운데가 아주 조금 도드라진다
    for k in range(ends + 1):
        a = math.pi / 2 * k / ends
        prof.append((edge * (1 - math.cos(a)), 1 - (edge / r) * (1 - math.sin(a))))
    xs = [(-ln / 2 + p, q) for p, q in prof] + [(-ln / 2 + edge + (ln - 2 * edge) * k / body, 1.0) for k in range(1, body)] + [(ln / 2 - p, q) for p, q in reversed(prof)]

    def at(x, q, th):
        t = x / (ln / 2)
        c, s = math.cos(th), math.sin(th)
        k = 1 + 0.030 * noise.noise(Vector((x * 9 + seed * 5, c * 0.9, s * 0.9))) + 0.012 * noise.noise(Vector((x * 34, c * 2.6 + seed, s * 2.6)))
        for dx, dth, dp, wx, wt in dents:
            w = (th - dth + math.pi) % (2 * math.pi) - math.pi
            k -= dp * math.exp(-((x - dx) / wx) ** 2 - (w / wt) ** 2)
        e = math.exp(-((ln / 2 - abs(x)) / 0.030) ** 2)         # 칼에 눌린 끝
        y, z = r * q * k * c * (1 + 0.055 * e), r * q * k * s * (flat if s > 0 else flat * 0.95) * (1 - 0.085 * e)
        i = 0 if t < 0 else 1
        sh = cut[i] * abs(t) ** 1.6 * (z * math.cos(tw[i]) + y * math.sin(tw[i]))
        return (x + sh, y + sway * math.sin(t * 2.4), z + bend * (1 - t * t) - bend * 0.45)
    V, F = [], []
    V.append(at(-ln / 2 - 0.0018, 0.0, 0.0))
    for x, q in xs:
        V += [at(x, q, 2 * math.pi * j / seg) for j in range(seg)]
    V.append(at(ln / 2 + 0.0018, 0.0, 0.0))
    F += [(0, 1 + (j + 1) % seg, 1 + j) for j in range(seg)]
    n = len(xs)
    for i in range(n - 1):
        a, c = 1 + i * seg, 1 + (i + 1) * seg
        F += [(a + j, a + (j + 1) % seg, c + (j + 1) % seg, c + j) for j in range(seg)]
    last, a = len(V) - 1, 1 + (n - 1) * seg
    F += [(last, a + j, a + (j + 1) % seg) for j in range(seg)]
    return V, F


def tteok_mat():
    """날떡은 반질하지 않다. 보송하고 뽀얗고, 속으로 빛이 조금 스민다"""
    m, n = L.new_mat('tteok', '#F4EBD9', rough=0.47, spec=0.42, sss=0.62, sss_radius=(1.0, 0.66, 0.40), sss_scale=0.028, coat=0.05, coat_rough=0.34)
    if n is None:
        return m
    v = n.coord('Object')
    n.to('Base Color', n.ramp(n.noise(v, 11, 5, 0.6, 0.4), [(0.3, '#EBDDC5'), (0.55, '#F4EAD8'), (0.8, '#FBF5E9')]))
    n.to('Normal', n.bump(n.math('ADD', n.math('MULTIPLY', n.noise(v, 30, 4, 0.6), 0.75), n.math('MULTIPLY', n.noise(v, 120, 3, 0.6), 0.25)), 0.30, 0.0045))
    return m


def tteok(name, loc=(0, 0, 0), rot=(0, 0, 0), seed=0, parent=None):
    V, F = tteok_verts(seed=seed)
    ob = L.mesh(name, V, F, tteok_mat(), parent, loc)
    ob.rotation_euler = rot
    return ob


# ───────────── 어묵: 얇게 부친 네모 어묵을 삼각으로 자른 것. 넓은 면은 노릇하고 자른 옆면은 뽀얗다
EO = dict(a=0.300, b=0.235, t=0.0225)


def eomuk_verts(seed=0, nu=22, nv=16, curl=None):
    """삼각 어묵. (꼭짓점, 면, 면마다 재질 번호 0 넓은 면 1 자른 면, 꼭짓점마다 uv)"""
    rng = np.random.default_rng(700 + seed)
    a, b, t = EO['a'], EO['b'], EO['t']
    cu = curl if curl is not None else 0.034 + 0.018 * rng.random()
    ph = rng.random() * 6.28
    P = [Vector((-a * 0.5, -b * 0.42, 0)), Vector((a * 0.5, -b * 0.42, 0)), Vector((a * 0.04 * (rng.random() - 0.5), b * 0.58, 0))]
    rad = 0.034
    # 둥근 삼각의 테두리
    edge = []
    for i in range(3):
        p, q, s = P[i], P[(i + 1) % 3], P[(i - 1) % 3]
        d0, d1 = (s - p).normalized(), (q - p).normalized()
        A, B = p + d0 * rad * 1.6, p + d1 * rad * 1.6
        for k in range(7):
            u = k / 6
            edge.append((A * (1 - u) ** 2 + p * 2 * u * (1 - u) + B * u * u))
        for k in range(1, 9):
            u = k / 9
            nx = q + (p - q).normalized() * rad * 1.6
            edge.append(B.lerp(nx, u))
    c = (P[0] + P[1] + P[2]) / 3
    ne = len(edge)
    rings = 9

    def z(x, y):
        # 부친 어묵은 물결지듯 휘고 가장자리가 들린다
        return cu * 0.72 * math.sin(x * 13.5 + y * 5.0 + ph) + cu * 1.15 * (x / a) ** 2 + 0.30 * cu * math.sin(y * 17 + ph * 2) + 0.012 * noise.noise(Vector((x * 11, y * 11, seed * 3.1)))
    V, F, M, UV = [], [], [], []

    def puff(rho):        # 가장자리로 갈수록 얇아진다
        return 0.80 + 0.20 * math.sqrt(max(0, 1 - rho ** 6))
    for side in (1, -1):
        base = len(V)
        V.append((c.x, c.y, z(c.x, c.y) + side * t / 2))
        UV.append((c.x / a + 0.5, c.y / a + 0.5))
        for k in range(1, rings + 1):
            rho = k / rings
            for e in edge:
                p = c.lerp(e, rho * (0.985 if k == rings else 1))
                V.append((p.x, p.y, z(p.x, p.y) + side * t / 2 * puff(rho)))
                UV.append((p.x / a + 0.5, p.y / a + 0.5))
        for j in range(ne):
            f = (base, base + 1 + j, base + 1 + (j + 1) % ne)
            F.append(f if side > 0 else f[::-1])
            M.append(0)
        for k in range(rings - 1):
            for j in range(ne):
                p, q = base + 1 + k * ne + j, base + 1 + k * ne + (j + 1) % ne
                f = (p, p + ne, q + ne, q)
                F.append(f if side > 0 else f[::-1])
                M.append(0)
    top, bot = 1 + (rings - 1) * ne, 1 + rings * ne + 1 + (rings - 1) * ne
    mid = len(V)
    for lv in (0.55, -0.55):
        for e in edge:
            V.append((e.x, e.y, z(e.x, e.y) + lv * t / 2))
            UV.append((e.x / a + 0.5, e.y / a + 0.5))
    for j in range(ne):
        k = (j + 1) % ne
        for p, q in ((top, mid), (mid, mid + ne), (mid + ne, bot)):
            F.append((p + j, q + j, q + k, p + k))
            M.append(1)
    return V, F, M, UV


def eomuk_mats():
    m, n = L.new_mat('eomuk', '#D3A066', rough=0.42, spec=0.45, sss=0.50, sss_radius=(1.0, 0.62, 0.34), sss_scale=0.026, coat=0.30, coat_rough=0.24)
    if n:
        v = n.coord('Object')
        big = n.noise(v, 9.0, 5, 0.58, 0.5)
        fine = n.noise(v, 58, 5, 0.70)
        c = n.ramp(n.math('ADD', n.math('MULTIPLY', big, 0.62), n.math('MULTIPLY', fine, 0.38)), [(0.30, '#A9672F'), (0.41, '#C98B4A'), (0.52, '#DDAA68'), (0.66, '#ECCB95')])
        n.to('Base Color', c)
        n.to('Normal', n.bump(n.math('ADD', n.math('MULTIPLY', fine, 0.7), n.math('MULTIPLY', n.noise(v, 24, 4, 0.6), 0.8)), 0.55, 0.008))
    e, n = L.new_mat('eomuk_cut', '#EDE1CB', rough=0.6, spec=0.35, sss=0.5, sss_radius=(1.0, 0.7, 0.45), sss_scale=0.03)
    if n:
        v = n.coord('Object')
        n.to('Base Color', n.ramp(n.noise(v, 60, 4, 0.6), [(0.3, '#E8D9BC'), (0.6, '#F7EFDF')]))
        n.to('Normal', n.bump(n.noise(v, 90, 4, 0.6), 0.35, 0.004))
    return [m, e]


def eomuk(name, loc=(0, 0, 0), rot=(0, 0, 0), seed=0, parent=None, curl=None):
    V, F, M, UV = eomuk_verts(seed, curl=curl)
    a, b = eomuk_mats()
    ob = L.mesh(name, V, F, a, parent, loc)
    ob.data.materials.append(b)
    ob.data.polygons.foreach_set('material_index', M)
    ob.rotation_euler = rot
    return ob


# ───────────── 파: 흰 대에서 진한 초록 잎까지
def pa_mat():
    m, n = L.new_mat('pa', '#7FB24A', rough=0.34, spec=0.5, sss=0.30, sss_radius=(0.7, 1.0, 0.35), sss_scale=0.02, coat=0.15, coat_rough=0.2)
    if n is None:
        return m
    a = n.node('ShaderNodeAttribute', attribute_name='rnd')
    t = L.sock(a, 'Fac', True)
    c = n.ramp(t, [(0.0, '#EDE7D2'), (0.20, '#F4F2E2'), (0.40, '#DCE8B4'), (0.56, '#8FBC57'), (0.74, '#4B8A2E'), (1.0, '#2E6B25')])
    st = n.noise(n.coord('Object', scale=(120, 2.0, 120)), 1.0, 4, 0.6)
    n.to('Base Color', n.mix(n.math('MULTIPLY', n.math('SUBTRACT', st, 0.4), 0.55, clamp=True), c, n.mix(0.5, c, '#F2F4DC')))
    n.to('Normal', n.bump(st, 0.12, 0.003))
    return m


def stalk(name, pts, seed=0, parent=None, r0=0.030):
    """파 한 대. pts는 뿌리에서 잎 끝까지의 길. 흰 대는 둥글고 위로 갈수록 두 갈래 잎으로 갈라진다"""
    rng = np.random.default_rng(seed)
    P = [Vector(p) for p in pts]

    def path(t):
        u = min(max(t, 0), 0.9999) * (len(P) - 1)
        i = int(u)
        f = u - i
        a, b, c, d = P[max(0, i - 1)], P[i], P[min(len(P) - 1, i + 1)], P[min(len(P) - 1, i + 2)]
        return 0.5 * ((2 * b) + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
    V, F, T = [], [], []
    seg = 22

    def sweep(f_of, r_of, t0, t1, n, squash, close):
        base = len(V)
        up = Vector((0, 0, 1))
        for i in range(n + 1):
            t = t0 + (t1 - t0) * i / n
            p, q = f_of(t), f_of(min(1, t + 0.01))
            d = (q - f_of(max(0, t - 0.01))).normalized()
            s = d.cross(up).normalized()
            w = s.cross(d).normalized()
            r = r_of(t)
            for j in range(seg):
                th = 2 * math.pi * j / seg
                V.append(p + s * math.cos(th) * r + w * math.sin(th) * r * squash(t))
                T.append(min(1, max(0, t + 0.03 * noise.noise(Vector((t * 9, j * 0.6, seed))))))
        for i in range(n):
            for j in range(seg):
                a, b = base + i * seg + j, base + i * seg + (j + 1) % seg
                F.append((a, b, b + seg, a + seg))
        if close:
            F.append(tuple(base + j for j in reversed(range(seg))))
            F.append(tuple(base + n * seg + j for j in range(seg)))
    sweep(path, lambda t: r0 * (1.0 + 0.22 * math.exp(-((t - 0.03) / 0.05) ** 2) - 0.10 * t), 0.0, 0.62, 30, lambda t: 1 - 0.18 * max(0, (t - 0.35) / 0.27), True)
    for k, s in enumerate((-1, 1)):
        off = 0.045 + 0.03 * rng.random()
        lift = 0.03 * rng.random()

        def leaf(t, s=s, off=off, lift=lift):
            q = max(0, (t - 0.50) / 0.5)
            return path(t) + Vector((s * off * q ** 1.3, 0, lift * q + 0.012 * s * q))
        sweep(leaf, lambda t: r0 * 0.86 * (1 - 0.72 * max(0, (t - 0.52) / 0.48) ** 2.2), 0.50, 1.0, 26, lambda t: 0.72 - 0.38 * max(0, (t - 0.55) / 0.45), True)
    ob = L.mesh(name, V, F, pa_mat(), parent, attr=T)
    root = L.mat('paroot', '#C9B78E', rough=0.8)
    for k in range(9):
        a = rng.random() * 6.28
        d = (path(0.0) - path(0.02)).normalized()
        b = path(0.0) + Vector((math.cos(a) * 0.012, 0, math.sin(a) * 0.012))
        L.tube('rt', [b, b + d * 0.02 + Vector((math.cos(a) * 0.010, 0, math.sin(a) * 0.010)), b + d * (0.03 + 0.02 * rng.random()) + Vector((math.cos(a) * 0.022, 0, math.sin(a) * 0.018 - 0.006))], 0.0022, root, parent, res=2)
    return ob


# ───────────── 고추장: 되직하고 윤기 나는 붉은 장
def gochu_mat():
    m, n = L.new_mat('gochu', '#8A1405', rough=0.31, spec=0.45, sss=0.36, sss_radius=(1.0, 0.14, 0.04), sss_scale=0.024, coat=0.34, coat_rough=0.15)
    if n is None:
        return m
    v = n.coord('Object')
    n.to('Base Color', n.ramp(n.noise(v, 5, 4, 0.55, 0.5), [(0.3, '#6C0B02'), (0.55, '#8F1706'), (0.8, '#AB260B')]))
    n.to('Normal', n.bump(n.noise(v, 24, 4, 0.55), 0.18, 0.0045))
    return m


def paste(name, w, d, z, material, parent=None, loc=(0, 0, 0), seed=0, amp=0.025, grain=0.08, ring=(40, 5.2)):
    """숟갈이 훑고 간 골이 남은 장의 면. grain(잔주름)이 크면 되직한 장이 아니라 다진 고기로 보인다"""
    n = 84
    V, F = [], []
    for i in range(n + 1):
        for j in range(n + 1):
            u, v = i / n * 2 - 1, j / n * 2 - 1
            x, y = u * w / 2, v * d / 2
            q = math.hypot(x + 0.03, y - 0.02)
            a = math.atan2(y - 0.02, x + 0.03)
            sw = math.sin(q * ring[0] - a * 1.0 + 0.8 * noise.noise(Vector((x * 6, y * 6, seed))))
            h = amp * (0.62 * math.copysign(abs(sw) ** 0.72, sw) * math.exp(-q * ring[1]) + 1.05 * noise.noise(Vector((x * 8 + 3, y * 8, seed + 2))) + grain * noise.noise(Vector((x * 23, y * 23, seed + 5))) + 1.25 * math.exp(-(q / 0.075) ** 2))
            e = max(abs(u), abs(v))
            V.append((x, y, z + h * (1 - e ** 8) + 0.010 * e ** 10))
    for i in range(n):
        for j in range(n):
            a = i * (n + 1) + j
            F.append((a, a + n + 1, a + n + 2, a + 1))
    return L.mesh(name, V, F, material, parent, loc)


# ───────────── 계란과 라면
def egg_mat():
    m, n = L.new_mat('egg', '#E3B58A', rough=0.42, spec=0.45, sss=0.35, sss_radius=(1.0, 0.6, 0.4), sss_scale=0.03)
    if n is None:
        return m
    v = n.coord('Object')
    n.to('Base Color', n.ramp(n.noise(v, 5, 6, 0.65), [(0.3, '#D79F6E'), (0.55, '#E6B98E'), (0.8, '#F0CDA8')]))
    n.to('Normal', n.bump(n.noise(v, 120, 4, 0.6), 0.10, 0.002))
    return m


def egg(name, loc, rot, parent=None, r=0.092):
    P = []
    for k in range(25):
        a = math.pi * k / 24
        z = math.cos(a)
        P.append((r * 0.80 * math.sin(a) * (1 - 0.13 * z), r * 1.02 * z))
    P[0] = (0, P[0][1])
    P[-1] = (0.0005, P[-1][1])
    ob = L.lathe(name, P, egg_mat(), parent, loc, seg=48, sub=1)
    ob.rotation_euler = rot
    return ob


def noodle_brick(name, loc, rot, seed=0, w=0.30, d=0.30, h=0.085, parent=None):
    """꼬불꼬불한 라면 사리"""
    m, n = L.new_mat('ramyeon', '#EBCB7C', rough=0.46, spec=0.45, sss=0.3, sss_radius=(1, 0.7, 0.3), sss_scale=0.02)
    if n:
        v = n.coord('Object')
        n.to('Base Color', n.ramp(n.noise(v, 11, 4, 0.6), [(0.3, '#D9AE58'), (0.6, '#EFD28A'), (0.85, '#F7E2AC')]))
    g = L.empty(name, loc, parent, rot)
    rng = np.random.default_rng(400 + seed)
    rows, lay = 13, 5
    for q in range(lay):
        for i in range(rows):
            y = (i + 0.5) / rows * 2 - 1
            z = (q + 0.5) / lay * h
            pts = []
            ph = rng.random() * 6.28
            for k in range(46):
                x = k / 45 * 2 - 1
                e = 1 - 0.10 * (abs(y) ** 6)
                wob = 0.021 * math.sin(k * 1.62 + ph)
                pts.append((x * w / 2 * e, y * d / 2 * (1 - 0.06 * abs(x) ** 6) + wob, z + 0.012 * math.sin(k * 1.62 + ph + 1.4) + 0.006 * (rng.random() - 0.5)))
            L.tube('nd', pts, 0.0072, m, g, res=3)
    return g


# ───────────── 통에 담기
def drop(n, box, make, seed, steps=150, lift=0.16, hull=True):
    """물리로 떨어뜨려 쌓는다. 결과 자세를 돌려준다."""
    sc = L.scene()
    rng = np.random.default_rng(seed)
    w, d, h = box
    if sc.rigidbody_world is None:
        bpy.ops.rigidbody.world_add()
    sc.rigidbody_world.point_cache.frame_end = steps + 5
    sc.rigidbody_world.substeps_per_frame = 12

    def body(ob, kind, shape, **kw):
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.rigidbody.object_add()
        ob.rigid_body.type = kind
        ob.rigid_body.collision_shape = shape
        ob.rigid_body.use_margin = True
        ob.rigid_body.collision_margin = 0.002
        for k, v in kw.items():
            setattr(ob.rigid_body, k, v)
        ob.select_set(False)
    walls = []
    for (sx, sy, sz), loc in (((w + 1, d + 1, 0.4), (0, 0, -h - 0.2)), ((0.4, d + 1, 2.4), (-w / 2 - 0.2, 0, 1.0 - h)), ((0.4, d + 1, 2.4), (w / 2 + 0.2, 0, 1.0 - h)),
                             ((w + 1, 0.4, 2.4), (0, -d / 2 - 0.2, 1.0 - h)), ((w + 1, 0.4, 2.4), (0, d / 2 + 0.2, 1.0 - h))):
        b = L.rbox('wall', (sx, sy, sz), 0.001, None, None, loc, segments=1)
        b.modifiers.clear()
        walls.append(b)
        body(b, 'PASSIVE', 'BOX', friction=0.4)
    obs = []
    for i in range(n):
        p = ((rng.random() - 0.5) * w * 0.55, (rng.random() - 0.5) * d * 0.55, 0.02 + lift * (i / 3))
        ob = make(i, p, (rng.random() * 0.7, rng.random() * 0.7, rng.random() * 6.28))
        obs.append(ob)
        body(ob, 'ACTIVE', 'CONVEX_HULL', friction=0.45, mass=0.1, linear_damping=0.12, angular_damping=0.25)
    for f in range(1, steps + 1):
        sc.frame_set(f)
    out = [[list(r) for r in ob.matrix_world] for ob in obs]
    for ob in walls + obs:
        bpy.data.objects.remove(ob)
    bpy.ops.rigidbody.world_remove()
    sc.frame_set(1)
    return out


CACHE = os.path.join(HERE, '..', '.work', 'heaps.json')


def heap(key, n, box, make, seed):
    data = {}
    if os.path.exists(CACHE):
        data = json.load(open(CACHE, encoding='utf-8'))
    k = f'{key}-{n}-{box[0]:.3f}-{box[1]:.3f}-{box[2]:.3f}-{seed}'
    if k not in data:
        data[k] = drop(n, box, make, seed)
        os.makedirs(os.path.dirname(CACHE), exist_ok=True)
        json.dump(data, open(CACHE, 'w', encoding='utf-8'))
    return data[k]


def fill(t, h=0.24):
    """통 하나를 채운다"""
    x, y, w, d, nm = t['x'], t['y'], t['w'] - 0.09, t['d'] - 0.09, t['name']
    g = L.empty('fill_' + nm, (x, y, 0), None)
    if nm == 'tteok':
        rng = np.random.default_rng(21)
        r = TT['r']
        for lv, cnt in enumerate((4, 3, 4, 3, 2)):      # 나란히 눕혀 층층이. 위로 갈수록 조금씩 흐트러진다
            for i in range(cnt):
                yy = (i - (cnt - 1) / 2) * r * 1.93 + 0.004 * rng.normal() + (0.012 if lv == 4 else 0)
                tteok(f'tteok{lv}{i}', (0.009 * rng.normal(), yy, -h + 0.056 + lv * r * 1.62 + 0.003 * rng.normal()),
                      (rng.random() * 6.28, R(1.4 * rng.normal()), R((1.6 + 2.4 * lv) * rng.normal())), (lv * 4 + i) % 9, g)
    elif nm == 'eomuk':
        rng = np.random.default_rng(3)
        for r_ in range(2):
            for i in range(7):
                q = (i + 0.5) / 7
                eomuk(f'eo{r_}{i}', ((r_ - 0.5) * w * 0.50 + 0.010 * rng.normal(), -d / 2 + 0.075 + q * (d - 0.13), -0.082 + 0.052 * q * 0 + 0.006 * rng.normal()),
                      (R((25 if (i + r_) % 2 else -25) + 4 * rng.normal()), R(4 * rng.normal()), R((0 if (i + r_) % 2 else 180) + 10 * rng.normal())), i + r_ * 7, g)
    elif nm == 'pa':
        rng = np.random.default_rng(8)
        for i in range(6):
            u = (i % 4 - 1.5) * 0.082 + 0.008 * rng.normal()
            z = -0.10 + 0.060 * (i // 4) + 0.006 * rng.normal()
            s = 0.02 * rng.normal()
            stalk(f'pa{i}', [(u, -d / 2 + 0.015, z - 0.045), (u + s, -d / 6, z + 0.012), (u + s * 1.2, d / 5, z + 0.082), (u + s * 1.5, d / 2 + 0.045, z + 0.128), (u + s * 2.2 + 0.018 * rng.normal(), d / 2 + 0.150, z + 0.112)], 20 + i, g, r0=0.0335)
    elif nm == 'gochu':
        paste('gochu', w + 0.06, d + 0.06, -0.050, gochu_mat(), g)
    elif nm == 'egg':
        rng = np.random.default_rng(12)
        for i, (a, b, c) in enumerate([(-0.115, -0.12, -0.10), (0.075, -0.13, -0.105), (-0.10, 0.075, -0.10), (0.105, 0.065, -0.10), (0.0, -0.025, 0.020)]):
            egg(f'egg{i}', (a, b, c), (R(74 + 14 * rng.normal()), R(20 * rng.normal()), R(rng.random() * 360)), g)
    elif nm == 'ramyeon':
        noodle_brick('rm0', (0.0, 0.0, -0.155), (0, 0, R(4)), 0, w * 0.88, d * 0.80, parent=g)
        noodle_brick('rm1', (0.012, -0.01, -0.062), (R(2), R(-2), R(-7)), 1, w * 0.88, d * 0.80, parent=g)
    return g
