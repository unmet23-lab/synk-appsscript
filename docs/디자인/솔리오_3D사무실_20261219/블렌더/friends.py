# 오리지널 여섯 친구 — 정본 턴어라운드에서 잰 비율 그대로 빚는다 (앞은 -y, 발바닥 z=0, 몽글 키 = 1)
import math
import numpy as np
from mathutils import Vector, Matrix, noise
import lib3d as L
from lib3d import FRONT

HAIR = 1.0   # 털 수 배율(시험 때 줄인다)


def smooth_prof(pts, n):
    """Catmull-Rom으로 매끈한 윤곽."""
    P = [np.array(p, float) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    m = len(P) - 3
    for i in range(n):
        u = i / (n - 1) * m
        k = min(int(u), m - 1)
        t = u - k
        a, b, c, d = P[k:k + 4]
        q = 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (-a + 3 * b - 3 * c + d) * t ** 3)
        out.append((max(0.0, q[0]), q[1]))
    return out


class Friend:
    def __init__(self, cid, height, parent=None, loc=(0, 0, 0), scale=1.0):
        self.id, self.height = cid, height
        self.root = L.empty('CHR-' + cid, loc, parent)
        self.root.scale = (scale,) * 3
        self.body = L.empty(cid + '_body', (0, 0, 0), self.root)
        self.head = None
        self.eyes = {}
        self.parts = {}
        self.soft = []     # 함께 휘는 것: (data, 쉼 좌표, 종류)

    def eye(self, key, parent):
        g = L.empty(f'{self.id}_eye_{key}', (0, 0, 0), parent)
        self.eyes[key] = g
        return g

    def show(self, key):
        for k, g in self.eyes.items():
            for ob in [g] + list(g.children_recursive):
                ob.hide_render = ob.hide_viewport = (k != key)

    def add_soft(self, *obs):
        """몸과 털이 같은 함수로 휘도록 쉼 좌표를 챙긴다(물체가 body 바로 아래, 변환 없음일 때)."""
        for ob in obs:
            d = ob.data
            if ob.type == 'MESH':
                co = np.empty(len(d.vertices) * 3, np.float32)
                d.vertices.foreach_get('co', co)
                self.soft.append((d, co.reshape(-1, 3).copy(), 'M'))
            elif ob.type == 'CURVES':
                co = np.empty(len(d.points) * 3, np.float32)
                d.position_data.foreach_get('vector', co)
                self.soft.append((d, co.reshape(-1, 3).copy(), 'H'))

    def bend(self, fn):
        for d, rest, kind in self.soft:
            q = fn(rest).astype(np.float32)
            if kind == 'M':
                d.vertices.foreach_set('co', q.ravel())
                d.update()
            else:
                d.position_data.foreach_set('vector', q.ravel())
                d.update_tag()


# ───────────── 몽글: 산호 양모 펠트
def mongle(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('mongle', 1.0, parent, loc, scale)
    skin = L.wool('mongle_wool', '#E5725C', light='#EE8B74', dark='#D65D49', scale=7)
    hair = L.wool('mongle_hair', '#EF8E77', light='#F9B39D', dark='#E27661', scale=12)
    prof = smooth_prof([(0.0, 1.0), (0.12, 0.99), (0.235, 0.95), (0.335, 0.875), (0.405, 0.77), (0.437, 0.65), (0.445, 0.52),
                        (0.448, 0.40), (0.456, 0.29), (0.474, 0.19), (0.498, 0.10), (0.508, 0.045), (0.49, 0.008), (0.44, 0.0), (0.34, 0.03)], 96)
    prof[0] = (0, 1.0)
    LOBES = 9

    def lobe(th):
        return 0.5 + 0.5 * math.cos(LOBES * (th - FRONT))

    def rfun(th, t):
        k = max(0.0, (t - 0.62) / 0.38) ** 1.4
        return 1 + (lobe(th) - 0.40) * 0.15 * k

    def zfun(th, t):
        k = max(0.0, (t - 0.60) / 0.40) ** 1.5
        return 0.105 * (1 - lobe(th)) ** 1.15 * k

    body = L.lathe('mongle_skin', prof, skin, f.body, seg=288, rfun=rfun, zfun=zfun, sub=0)
    # 손으로 뭉친 울퉁불퉁함
    for v in body.data.vertices:
        p = v.co
        d = noise.noise(p * 3.2) * 0.009 + noise.noise(p * 9.0) * 0.005
        r = Vector((p.x, p.y, 0.25 * p.z))
        if r.length > 1e-4:
            v.co = p + r.normalized() * d
    hit = L.on_mesh(body)
    eyes = [(-0.172, 0.645), (0.172, 0.645)]
    E = [np.array(hit(x, z)[0]) for x, z in eyes]

    def keep(p):
        return np.min([np.linalg.norm(p - e, axis=1) for e in E], axis=0) > 0.054

    def swirl(p, n):   # 뭉친 방향이 빙글 돈다
        a = np.arctan2(p[:, 1], p[:, 0]) + 2.2 * np.sin(p[:, 2] * 7)
        return np.stack([-np.sin(a), np.cos(a), np.sin(p[:, 0] * 9 + p[:, 2] * 5)], 1) * 0.8

    h1 = L.fur(body, int(150000 * HAIR), 0.056, 0.00062, hair, lift=0.06, curl=0.8, flow=swirl, seed=11, keep=keep, name='lay')
    h2 = L.fur(body, int(12000 * HAIR), 0.032, 0.00042, hair, lift=0.6, curl=1.2, seed=12, keep=keep, name='fly')
    # 크림 실땀: 물결 밑단 위를 따라 한 땀씩
    thread = L.mat('mongle_thread', '#F3E6CF', rough=0.75, sheen=0.4)
    N = 1440
    path = []
    for i in range(N):
        th = 2 * math.pi * i / N
        z = 0.088 * (1 - lobe(th)) ** 1.15 + 0.058
        o = Vector((2 * math.cos(th), 2 * math.sin(th), z))
        loc_, nn, _, _ = hit.bvh.ray_cast(o, -Vector((math.cos(th), math.sin(th), 0)))
        path.append((loc_, nn))
    dist = [0.0]
    for i in range(1, N):
        dist.append(dist[-1] + (path[i][0] - path[i - 1][0]).length)
    total = dist[-1]
    cnt = int(total / 0.064)
    for k in range(cnt):
        a, b = total * k / cnt, total * (k + 0.70) / cnt
        ids = [i for i in range(N) if a <= dist[i] <= b]
        if len(ids) < 4:
            continue
        m = len(ids)
        pts = [path[i][0] + path[i][1] * (0.0075 * math.sin(math.pi * q / (m - 1)) + 0.004) for q, i in enumerate(ids)]
        st = L.tube(f'mongle_stitch{k}', pts[::max(1, m // 6)] + [pts[-1]], 0.0056, thread, f.body, res=4)
        st.data.resolution_u = 4
    # 눈
    bead = L.mat('bead', '#0B0B0C', rough=0.09, spec=0.6, coat=0.6, coat_rough=0.03)
    g = f.eye('open', f.body)
    for (x, z) in eyes:
        p, nn = hit(x, z)
        L.ball(f'mongle_bead{x}', 0.055, bead, g, p + nn * 0.002, seg=48, rings=32)
    char = L.wool('mongle_charcoal', '#2B2422', light='#4A403C', dark='#191514')
    for key, sgn in (('joy', 1), ('sleep', -1)):
        g = f.eye(key, f.body)
        for (x, z) in eyes:
            arc = [(x + u * 0.066, z - 0.02 * sgn + sgn * 0.052 * (1 - u * u)) for u in np.linspace(-1, 1, 17)]
            s = L.strip(f'mongle_{key}{x}', arc, 0.0165, hit, char, g, lift=0.02, taper=0.25)
            L.fur(s, int(260 * HAIR), 0.02, 0.0009, char, lift=0.5, seed=5, name='f')
    f.add_soft(body, h1, h2)
    f.parts['skin'] = body
    return f


# ───────────── 솔리오: 새틴 검정 구, 11도트 LED
def solio(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('solio', 1.35, parent, loc, scale)
    R = 0.475
    f.hover = 0.40
    f.body.location = (0, 0, R + f.hover)
    m, n = L.new_mat('solio_satin', '#111113', rough=0.30, spec=0.5, coat=0.16, coat_rough=0.4)
    if n:
        n.to('Roughness', n.math('MULTIPLY_ADD', n.noise(n.coord('Object'), 9, 5, 0.6), 0.10, 0.28))
        n.to('Normal', n.bump(n.noise(n.coord('Object'), 420, 3, 0.6), 0.035, 0.004))
    L.ball('solio_ball', R, m, f.body, seg=160, rings=100)
    on = L.glow('solio_led', '#FFE3BC', 3.4)
    dim = L.glow('solio_led_dim', '#FFD09A', 1.0)
    P = L.on_ball(R + 0.0012)
    EX, EZ, SP = 0.135, 0.035, 0.0238

    def eye(key, dots, material, r=0.0088, lz=0.0):
        g = f.eye(key, f.body)
        for s in (-1, 1):
            for i, (a, b) in enumerate(dots):
                L.patch(f'solio_{key}{s}{i}', L.shift(L.oval(r * 2, r * 2, 16), s * EX + a * SP, EZ + lz + b * SP), P, material, g, rings=2, lift=0.0015)
    eye('calm', [(0, 2)] + [(x, z) for z in (1, 0, -1) for x in (-1, 0, 1)] + [(0, -2)], on)
    eye('alert', [(0, 3)] + [(x, z) for z in (2, 1, 0, -1, -2) for x in (-1, 0, 1)] + [(0, -3)], on)
    eye('focus', [(x, z) for z in (0.5, -0.5) for x in (-2, -1, 0, 1, 2)], on)
    arch = [(-2, -0.9), (-1.15, 0.15), (0, 0.6), (1.15, 0.15), (2, -0.9)]
    eye('joy', arch, on, r=0.0108)
    eye('sleep', [(a, -b) for a, b in arch], dim, r=0.0100, lz=-0.02)
    return f


# ───────────── 노야: 미드나이트 인디고 벨벳 고양이
def noya(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('noya', 1.38, parent, loc, scale)
    skin = L.wool('noya_velvet', '#363357', light='#44416E', dark='#2A2846', scale=6)
    hair = L.wool('noya_hair', '#4C4A78', light='#6A6799', dark='#3B395F', scale=9)
    cream = L.wool('noya_cream', '#E9DFCC', light='#FBF5E9', dark='#D3C5AC', scale=9)
    body = L.clay('noya_torso', [
        ('chain', [(0, 0.02, 0.25), (0, 0.018, 0.33), (0, 0.018, 0.45), (0, 0.022, 0.58), (0, 0.03, 0.72), (0, 0.035, 0.86), (0, 0.035, 0.98)],
         [0.338, 0.345, 0.318, 0.270, 0.222, 0.190, 0.178]),
    ], 0.011, 30, skin, f.body, lump=0.004, lump_scale=4)
    for v in body.data.vertices:
        v.co.z = max(0.0, v.co.z + 0.02) if v.co.z < 0.2 else v.co.z

    def down(p, n):
        return np.stack([p[:, 0] * 0.4, p[:, 1] * 0.4, np.full(len(p), -1.0)], 1) * 1.6
    fb = [L.fur(body, int(80000 * HAIR), 0.021, 0.0007, hair, lift=0.14, curl=0.35, flow=down, seed=21, name='lay'),
          L.fur(body, int(9000 * HAIR), 0.011, 0.00042, hair, lift=0.8, curl=0.5, flow=down, seed=22, name='fly')]
    f.head = L.empty('noya_head', (0, -0.005, 0.965), f.body)
    f.head_rest = (math.radians(4), math.radians(-9), 0)
    f.head.rotation_euler = f.head_rest

    def ear(s):
        V, F = [], []
        H, K = 12, 20
        w, d, h = 0.112, 0.075, 0.198
        for i in range(H):
            u = i / (H - 1)
            k = (1 - u) ** 0.82 * (1 - 0.10 * math.sin(math.pi * u)) + 0.06
            for j in range(K):
                a = 2 * math.pi * j / K
                y = d * k * (math.sin(a) if math.sin(a) > 0 else 0.10 * math.sin(a) + 0.55 * math.sin(a) ** 2 * (1 - u) * math.sin(math.pi * min(1, 0.15 + u)))
                V.append(Vector((w * k * math.cos(a), y, h * u)))
        for i in range(H - 1):
            for j in range(K):
                a, b = i * K + j, i * K + (j + 1) % K
                F.append((a, b, b + K, a + K))
        F.append(tuple(reversed(range(K))))
        F.append(tuple((H - 1) * K + j for j in range(K)))
        M = Matrix.Translation((s * 0.152, 0.015, 0.190)) @ Matrix.Rotation(math.radians(s * 21), 4, 'Y') @ Matrix.Rotation(math.radians(-s * 14), 4, 'Z')
        return ('mesh', [M @ v for v in V], F)
    EX, EZ, ER = 0.112, 0.062, 0.073
    EY = -0.142
    head = L.clay('noya_skull', [
        ('ball', (0, 0.01, 0.10), (0.256, 0.218, 0.200)),
        ('ball', (0, -0.05, 0.03), (0.175, 0.15, 0.135)),
        ('ball', (0, 0.045, -0.03), (0.195, 0.175, 0.17)),
        ('ball', (0, -0.178, 0.005), (0.052, 0.050, 0.040)),
        ('ball', (0, -0.150, 0.045), (0.060, 0.055, 0.075)),
        ear(-1), ear(1),
    ], 0.0085, 7, skin, f.head)
    Ec = [np.array((s * EX, EY, EZ)) for s in (-1, 1)]

    def keep(p):
        return np.min([np.linalg.norm(p - e, axis=1) for e in Ec], axis=0) > ER * 1.03

    def back(p, n):
        return np.stack([p[:, 0] * 2.2, np.full(len(p), 0.5), (p[:, 2] - 0.02) * 2.2], 1) * 1.6
    L.fur(head, int(52000 * HAIR), 0.013, 0.0006, hair, lift=0.18, curl=0.3, flow=back, seed=23, keep=keep, name='lay')
    L.fur(head, int(4000 * HAIR), 0.011, 0.0005, hair, lift=0.8, curl=0.4, flow=back, seed=24, keep=keep, name='fly')

    def iris(name, pw, ph):
        m, n = L.new_mat(name, '#E29A1E', rough=0.06, spec=0.6, coat=1.0, coat_rough=0.015, ior=1.5)
        if n is None:
            return m
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), L.sock(sep, 'Vector'))
        x, z = L.sock(sep, 'X', True), L.sock(sep, 'Z', True)
        r2 = lambda a, b: n.math('SQRT', n.math('ADD', n.math('POWER', n.math('DIVIDE', x, a), 2.0), n.math('POWER', n.math('DIVIDE', z, b), 2.0)))
        d = r2(ER, ER)
        col = n.ramp(d, [(0.0, '#F0B32E'), (0.45, '#E39A14'), (0.80, '#B0660A'), (0.97, '#4A2203')])
        low = n.math('MULTIPLY_ADD', z, -5.0, 0.35, clamp=True)
        col = n.mix(low, col, '#FFC23C')
        pup = n.math('SUBTRACT', 1.0, n.math('MULTIPLY', n.math('SUBTRACT', r2(pw, ph), 0.86), 9.0, clamp=True), clamp=True)
        col = n.mix(pup, col, '#3A1B05')
        n.to('Base Color', col)
        n.to('Emission Color', col)
        L.setv(n.b, Emission_Strength=0.30)
        return m
    slit, wide = iris('noya_iris', 0.021, 0.044), iris('noya_iris_wide', 0.041, 0.047)

    def eyes(key, cover, tilt, im):
        g = f.eye(key, f.head)
        for s in (-1, 1):
            c = (s * EX, EY, EZ)
            e = L.ball(f'noya_{key}_eye{s}', ER, im, g, c, seg=64, rings=40)
            e.rotation_euler = (math.radians(-3), 0, math.radians(s * 16))
            V, F = [], []
            A, K = 16, 48
            rl = ER * 1.10
            for i in range(A + 4):
                if i <= A:
                    ph, rr = cover * i / A, rl
                else:
                    ph, rr = cover + math.radians(2.5) * (1 - abs(i - A - 1.5) / 1.5), rl * (1 - 0.045 * (i - A))
                for j in range(K):
                    a = 2 * math.pi * j / K
                    V.append((rr * math.sin(ph) * math.cos(a), rr * math.sin(ph) * math.sin(a), rr * math.cos(ph)))
            for i in range(A + 3):
                for j in range(K):
                    a, b = i * K + j, i * K + (j + 1) % K
                    F.append((a, a + K, b + K, b))
            lid = L.mesh(f'noya_{key}_lid{s}', V, F, skin, g, c)
            lid.rotation_euler = (math.radians(6), math.radians(-s * tilt), 0)
            L.fur(lid, int(3600 * HAIR), 0.013, 0.0007, hair, lift=0.2, curl=0.3, flow=back, seed=30 + s, name='f',
                  keep=lambda p: p[:, 1] < 0.03)
    eyes('chic', math.radians(71), 15, slit)
    eyes('alert', math.radians(48), 6, wide)
    # 감은 눈: 둥근 눈두덩 위에 아래로 굽은 금 하나(정본 졸림 표정)
    g = f.eye('sleep', f.head)
    crease = L.mat('noya_crease', '#0D0B18', rough=0.9)
    for s in (-1, 1):
        c, r = Vector((s * EX, EY + 0.012, EZ - 0.004)), ER * 0.94
        e = L.ball(f'noya_sleep_lid{s}', r, skin, g, c, seg=48, rings=32)
        L.fur(e, int(3600 * HAIR), 0.011, 0.0007, hair, lift=0.16, curl=0.3, flow=back, seed=30 + s, name='f', keep=lambda p: p[:, 1] < 0.03)
        pts = []
        for t in np.linspace(-1, 1, 13):
            az, el = math.radians(s * 14 + 47 * t), math.radians(-30 + 22 * t * t)
            pts.append(c + (r + 0.010) * Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))))
        L.tube(f'noya_sleep_line{s}', pts, 0.0085, crease, g, radii=[0.35 + 0.65 * math.sin(math.pi * (0.08 + 0.84 * i / 12)) for i in range(13)])
    # 꼬리: 몸을 감고 앞 왼쪽에서 크림 끝이 말려 올라간다
    def ring(a, z=0.068, k=1.0):
        a = math.radians(a)
        return (0.432 * k * math.cos(a), 0.392 * k * math.sin(a) - 0.01, z)
    ts = [ring(a) for a in range(118, -146, -12)]
    tail = L.clay('noya_tail', [('chain', ts, [0.055] + [0.066] * (len(ts) - 1))], 0.011, 8, skin, f.body)
    tip_pts = [ring(-140), ring(-152), ring(-165, 0.075), ring(-177, 0.10, 1.03), ring(-186, 0.15, 1.06), ring(-187, 0.205, 1.0), ring(-181, 0.235, 0.90)]
    tip = L.clay('noya_tip', [('chain', tip_pts, [0.067, 0.071, 0.076, 0.079, 0.074, 0.062, 0.046])], 0.011, 8, cream, f.body)

    def along(p, n):
        a = np.arctan2(p[:, 1], p[:, 0])
        return np.stack([np.sin(a), -np.cos(a), np.zeros(len(p))], 1) * 1.6
    g1 = L.fur(tail, int(22000 * HAIR), 0.028, 0.0008, hair, lift=0.25, curl=0.3, flow=along, seed=25, name='lay')
    g2 = L.fur(tip, int(24000 * HAIR), 0.034, 0.0006, cream, lift=0.35, curl=0.25, flow=along, seed=26, name='lay')
    f.add_soft(body, *fb)
    f.parts.update(tail=[tail, g1], tip=[tip, g2], skull=head)
    f.head_loc = f.head.location.copy()
    # 웅크린 잠: 몸을 동그랗게 말고 제 꼬리를 베고 잔다(정본 졸림 표정)
    cg = L.empty('noya_curl', (0, 0, 0), f.body)
    cb = L.clay('noya_curlbody', [
        ('ball', (0.07, 0.06, 0.205), (0.455, 0.325, 0.235)),
        ('ball', (-0.15, 0.03, 0.19), (0.31, 0.28, 0.205)),
        ('ball', (0.27, -0.11, 0.165), (0.225, 0.215, 0.185)),
        ('ball', (0.13, -0.17, 0.075), (0.31, 0.17, 0.085)),
    ], 0.011, 9, skin, cg, lump=0.004, lump_scale=4)
    for v in cb.data.vertices:
        v.co.z = max(0.0, v.co.z)

    def lie(p, n):
        return np.stack([np.full(len(p), 0.8), p[:, 1] * 0.8, -0.35 - p[:, 2] * 0.5], 1) * 1.6

    def along2(p, n):
        return -along(p, n)
    c1 = [L.fur(cb, int(70000 * HAIR), 0.021, 0.0007, hair, lift=0.14, curl=0.35, flow=lie, seed=41, name='lay'),
          L.fur(cb, int(8000 * HAIR), 0.011, 0.00042, hair, lift=0.8, curl=0.5, flow=lie, seed=42, name='fly')]
    t2 = L.clay('noya_curltail', [('chain', [(-0.40, 0.06, 0.070), (-0.465, -0.08, 0.070), (-0.455, -0.22, 0.070), (-0.385, -0.345, 0.070), (-0.275, -0.425, 0.071), (-0.14, -0.465, 0.074), (-0.06, -0.472, 0.078)],
                                   [0.060, 0.066, 0.068, 0.068, 0.068, 0.068, 0.068])], 0.011, 8, skin, cg)
    t3 = L.clay('noya_curltip', [('chain', [(-0.075, -0.471, 0.077), (0.01, -0.468, 0.084), (0.10, -0.452, 0.098), (0.18, -0.425, 0.116), (0.245, -0.39, 0.132)],
                                  [0.068, 0.073, 0.077, 0.072, 0.054])], 0.011, 8, cream, cg)
    c2 = [L.fur(t2, int(15000 * HAIR), 0.028, 0.0008, hair, lift=0.25, curl=0.3, flow=along2, seed=45, name='lay'),
          L.fur(t3, int(20000 * HAIR), 0.034, 0.0006, cream, lift=0.35, curl=0.25, flow=along2, seed=46, name='lay')]
    f.parts.update(curl=[cb, *c1, t2, t3, *c2], sit=[body, *fb, tail, g1, tip, g2], curl_g=cg)
    for ob in f.parts['curl']:
        ob.hide_render = True
    return f


# ───────────── 유주: 잎이 달린 유자 니트
def yuzu(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('yuzu', 1.30, parent, loc, scale)
    rng = np.random.default_rng(4)
    lemon = L.yarn('yuzu_yarn', '#FFDF78', '#FFEBA6', '#F9CE58')
    cream = L.yarn('yuzu_cream', '#FBE6C6', '#FFF3DE', '#EDD6B0')
    under = L.wool('yuzu_under', '#EDC24E', light='#F5D064', dark='#D9A93A')
    skin = L.wool('yuzu_skin', '#E6D3AF', light='#EFDFC1', dark='#D3BD95')
    fuzz = L.wool('yuzu_fuzz', '#F8E9A8', light='#FFF8D6', dark='#EBD27C')
    one = lambda th, t: 1.0

    def at(prof, rf, th, t):
        u = min(max(t, 0.0), 1.0) * (len(prof) - 1)
        i = min(int(u), len(prof) - 2)
        q = u - i
        r = (prof[i][0] * (1 - q) + prof[i + 1][0] * q) * rf(th, t)
        return Vector((r * math.cos(th), r * math.sin(th), prof[i][1] * (1 - q) + prof[i + 1][1] * q))

    def length(fn, n=60):
        q = [fn(i / n) for i in range(n + 1)]
        return sum((q[i + 1] - q[i]).length for i in range(n))

    def column(fn, w_of, row, skip=None):
        ln = length(fn)
        n = max(2, int(ln / row))
        for i in range(n):
            t = (i + 0.5) / n
            p = fn(t)
            if skip and skip(p):
                continue
            yield p, fn(min(1, t + 0.01)) - fn(max(0, t - 0.01)), w_of(t)

    def ribs(K, fn_of, w_of, N, row, skip=None, up=0.011, dn=0.012, fat=1.42):
        """골지: 도드라진 코 줄과 들어간 코 줄을 번갈아 뜬다. 꼭지로 모이면 줄을 솎는다."""
        for j in range(N):
            th = FRONT + 2 * math.pi * (j + 0.5) / N
            for p, d, w in column(lambda t: fn_of(th, t), lambda t: w_of(th, t), row, skip):
                k = 1
                while w * k < 0.0150 and k < 16:
                    k *= 2
                if j % (2 * k) not in (0, k):
                    continue
                hi = (j // k) % 2 == 0
                o = Vector((p.x, p.y, 0.0))
                o = (o.normalized() if o.length > 1e-5 else Vector((0, 0, 0)))
                c = Vector((0, 0, HC))
                o = (o + (p - c).normalized() * 0.8).normalized() if p.z > 0.36 else (o + Vector((0, 0, 0.15))).normalized()
                w2 = w * k
                if hi:
                    K.stitch(p + o * up, d, o, min(w2 * fat, 0.040), row, rng, thick=0.62, slant=0.34)
                else:
                    K.stitch(p - o * dn, d, o, w2 * 0.92, row, rng, thick=0.5, slant=0.34)
    # 몸: 아래로 벌어지는 짧은 치마
    dress_p = smooth_prof([(0.205, 0.395), (0.212, 0.35), (0.236, 0.27), (0.270, 0.18), (0.302, 0.095), (0.316, 0.045), (0.300, 0.010), (0.262, 0.004)], 36)
    L.lathe('yuzu_dress_under', [(max(0.001, r - 0.017), z) for r, z in dress_p], under, f.body, seg=96, sub=1)
    HC = 0.715
    K = L.Knit()
    ND = 84
    ribs(K, lambda th, t: at(dress_p, one, th, t), lambda th, t: at(dress_p, one, th, t).xy.length * 2 * math.pi / ND, ND, 0.0245)
    dress = K.build('yuzu_dress', lemon, f.body)
    # 머리: 꼭지가 옴폭한 동그란 유자. 앞에 얼굴 구멍
    f.head = L.empty('yuzu_head', (0, 0, 0.40), f.body)
    f.head_rest = (math.radians(1), math.radians(3), 0)
    HB = 0.40                      # 머리 좌표의 바닥(몸 좌표)
    head_p = smooth_prof([(0.012, 1.062), (0.050, 1.078), (0.110, 1.088), (0.200, 1.074), (0.300, 1.020), (0.385, 0.925), (0.432, 0.810), (0.440, 0.715),
                          (0.425, 0.610), (0.375, 0.500), (0.290, 0.412), (0.215, 0.372)], 64)
    RX, RZ, FZ = 0.300, 0.246, 0.640    # 얼굴 구멍 반폭, 반높이, 가운데 높이

    def inside(x, z, g=1.0):
        return (abs(x) / (RX * g)) ** 2.15 + (abs(z - FZ) / (RZ * g)) ** 2.15 < 1
    H = L.Knit()
    NH = 132
    up_ = lambda v: v - Vector((0, 0, HB))
    SEG = 128
    V, F = [], []
    for i, (r, z) in enumerate(head_p):
        for j in range(SEG):
            th = 2 * math.pi * j / SEG
            V.append(Vector((max(0.0, r - 0.018) * math.cos(th), max(0.0, r - 0.018) * math.sin(th), z - (0.016 if z > 1.0 else 0))))
    for i in range(len(head_p) - 1):
        for j in range(SEG):
            a, b = i * SEG + j, i * SEG + (j + 1) % SEG
            c = (V[a] + V[b] + V[a + SEG] + V[b + SEG]) / 4
            if c.y < 0 and inside(c.x, c.z, 1.03):
                continue
            F.append((a, a + SEG, b + SEG, b))
    hood = L.mesh('yuzu_head_under', V, F, under, f.head, (0, 0, -HB))
    so = hood.modifiers.new('so', 'SOLIDIFY')
    so.thickness, so.offset = 0.02, -1
    ribs(H, lambda th, t: at(head_p, one, th, t), lambda th, t: max(0.004, at(head_p, one, th, t).xy.length) * 2 * math.pi / NH, NH, 0.0245,
         skip=lambda p: p.y < 0 and (inside(p.x, p.z, 1.0) or (p.z < 0.45 and inside(p.x, p.z, 1.09))))
    knit = H.build('yuzu_knit', lemon, f.head)
    knit.location = (0, 0, -HB)
    L.fur(knit, int(88000 * HAIR), 0.026, 0.00042, fuzz, lift=0.8, curl=1.0, seed=41, name='halo')
    L.fur(dress, int(34000 * HAIR), 0.024, 0.00042, fuzz, lift=0.8, curl=1.0, seed=42, name='halo')
    # 얼굴: 머리보다 조금 들어간 크림색 메리야스 면
    def face_y(x, z):
        u, w = x / 0.452, (z - 0.70) / 0.405
        return -0.442 * math.sqrt(max(0.02, 1 - u * u - w * w)) + 0.040
    C = L.Knit()
    cw, rw = 0.0168, 0.0150
    nx, nz = int(RX * 2 / cw) + 2, int(RZ * 2 / rw) + 2
    for a in range(nx):
        for b in range(nz):
            x, z = -RX + cw * (a + 0.5) - cw, FZ + RZ - rw * (b + 0.5) + rw
            if not inside(x, z, 1.06):
                continue
            y = face_y(x, z)
            nn = Vector((-(face_y(x + 0.01, z) - face_y(x - 0.01, z)) / 0.02, 1, -(face_y(x, z + 0.01) - face_y(x, z - 0.01)) / 0.02)).normalized() * -1
            C.stitch(Vector((x, y, z)), Vector((0, (face_y(x, z - 0.01) - face_y(x, z + 0.01)) / 0.02, -1)), nn, cw * 1.24, rw, rng, thick=0.55, slant=0.36)
    cf = C.build('yuzu_face', cream, f.head)
    cf.location = (0, 0, -HB)
    V, F = [], []
    for a in range(33):
        for b in range(33):
            u, w = (a / 16 - 1), (b / 16 - 1)
            x, z = u * math.sqrt(1 - w * w / 2) * RX * 1.07, FZ + w * math.sqrt(1 - u * u / 2) * RZ * 1.07
            V.append((x, face_y(x, z) + 0.010, z))
    for a in range(32):
        for b in range(32):
            q = a * 33 + b
            F.append((q, q + 33, q + 34, q + 1))
    L.mesh('yuzu_face_under', V, F, skin, f.head, (0, 0, -HB))
    # 얼굴 테: 크림색으로 도톰하게 땋은 코 세 줄
    E = L.Knit()
    T = 600
    rim = []
    for i in range(T):
        t = 2 * math.pi * i / T
        c, s = math.cos(t), math.sin(t)
        rho = 1 / ((abs(s) / RX) ** 2.15 + (abs(c) / RZ) ** 2.15) ** (1 / 2.15)
        x, z = rho * s, FZ + rho * c
        u, w = x / 0.452, (z - 0.712) / 0.375
        y = -0.446 * math.sqrt(max(0.03, 1 - u * u - w * w))
        rim.append(Vector((x, y, z)))
    ys = np.array([p.y for p in rim])
    ker = np.hanning(41) / np.hanning(41).sum()
    ys = np.convolve(np.concatenate([ys[-20:], ys, ys[:20]]), ker, 'valid')
    for p, y in zip(rim, ys):
        p.y = y
    core = L.tube('yuzu_rim_core', [p + Vector((0, 0.004, -HB)) for p in rim[::12]], 0.026, skin, f.head, cyclic=True)
    dist = [0.0]
    for i in range(1, T):
        dist.append(dist[-1] + (rim[i] - rim[i - 1]).length)
    tot = dist[-1]
    for ringk, (ax, nrm, wd) in enumerate(((0.0, 1.0, 0.043), (0.95, 0.40, 0.041), (-0.90, 0.55, 0.037))):
        cnt = int(tot / 0.0265)
        i = 0
        for k in range(cnt):
            q = tot * (k + 0.5 * (ringk % 2)) / cnt
            while i < T - 2 and dist[i + 1] < q:
                i += 1
            p = rim[i]
            tan = (rim[(i + 4) % T] - rim[(i - 4) % T]).normalized()
            out = Vector((p.x * 0.5, -1, (p.z - 0.71) * 0.8)).normalized()
            rad = Vector((p.x, 0, p.z - FZ)).normalized()
            o = (out * nrm + rad * ax).normalized()
            E.stitch(p + o * 0.026, tan, o, wd, 0.0265, rng, thick=0.72, slant=0.36)
    rk = E.build('yuzu_rim', cream, f.head)
    rk.location = (0, 0, -HB)
    L.fur(rk, int(9000 * HAIR), 0.018, 0.0004, L.wool('yuzu_creamfuzz', '#FBF4E6', light='#FFFDF6', dark='#EADFCB'), lift=0.8, curl=1.0, seed=44, name='halo')
    # 웃는 반달눈: 갈색 실을 꼬아 붙였다. 유주는 언제나 이 웃음이다
    brown = L.yarn('yuzu_brown', '#6E3D1F', '#8A5230', '#532B13')
    g = f.eye('warm', f.head)
    for s in (-1, 1):
        arc = []
        for u in np.linspace(-1, 1, 15):
            x, z = s * 0.138 + u * 0.068, 0.628 + 0.042 * (1 - u * u) - 0.014
            arc.append(Vector((x, face_y(x, z) - 0.008, z - HB)))
        L.tube(f'yuzu_eye_core{s}', arc, 0.0085, brown, g, res=5)
        G = L.Knit()
        ln = [0.0]
        for i in range(1, len(arc)):
            ln.append(ln[-1] + (arc[i] - arc[i - 1]).length)
        n = int(ln[-1] / 0.0125)
        for k in range(n + 1):
            q = ln[-1] * k / n
            i = min(len(arc) - 2, max(0, int(np.searchsorted(ln, q)) - 1))
            w = (q - ln[i]) / (ln[i + 1] - ln[i])
            p = arc[i].lerp(arc[i + 1], w)
            d = (arc[i + 1] - arc[i]).normalized()
            G.stitch(p + Vector((0, -0.006, 0)), d, (0, -1, 0.05), 0.0235, 0.0130, rng, thick=0.85, slant=0.42)
        G.build(f'yuzu_eye{s}', brown, g)
    # 꼭지와 잎: 초록 실. 잎이 곧 유주의 표정이다(쫑긋, 축)
    green = L.yarn('yuzu_green', '#5E8A3C', '#7FA858', '#456A2A')
    gund = L.wool('yuzu_greenunder', '#4F7C2B', light='#5C8B35', dark='#3C6220')
    stem = L.empty('yuzu_stem', (0.0, 0.0, 1.045 - HB), f.head, rot=(0, math.radians(7), 0))
    S = L.Knit()
    for j in range(8):
        th = 2 * math.pi * j / 8
        for k in range(9):
            z = 0.012 + 0.0215 * (k + 0.5 * (j % 2))
            o = Vector((math.cos(th), math.sin(th), 0))
            S.stitch(o * 0.031 + Vector((0, 0, z)), (0, 0, -1), o, 0.0285, 0.0225, rng, thick=0.75, slant=0.36)
    for j in range(5):
        th = 1.2566 * j
        S.stitch(Vector((0.013 * math.cos(th), 0.013 * math.sin(th), 0.207)), (math.cos(th), math.sin(th), -0.3), (0.2 * math.cos(th), 0.2 * math.sin(th), 1), 0.026, 0.022, rng, thick=0.7)
    L.cyl('yuzu_stem_core', 0.029, 0.20, gund, stem, (0, 0, 0.10), bevel=0.010, seg=24)
    S.build('yuzu_stem_knit', green, stem)
    leaf = L.empty('yuzu_leaf', (0.026, -0.004, 0.178), stem)
    Q = L.Knit()
    LL, LW = 0.290, 0.100
    half = lambda u: LW * math.sin(math.pi * min(1, u * 0.96 + 0.02)) ** 0.78 * (1 - 0.22 * u)
    sag = lambda u, v: Vector((u * LL, v, 0.030 * math.sin(math.pi * u) - 0.35 * v * v / LW))
    rows = 17
    for i in range(rows):
        u = (i + 0.5) / rows
        for s in (-1, 1):
            w = half(u)
            n = max(1, int(w / 0.0235 + 0.5))
            for k in range(n):
                v = s * w * (k + 0.55) / n
                p = sag(u, v)
                d = Vector((-0.62, s * 1.0, -0.25 * abs(v) / LW)).normalized()
                for side in (1, -1):
                    Q.leg(p + Vector((0, 0, side * 0.007)), d, (0, 0, side), w / n * 1.45, 0.0205, 0.016, 0.5 + 0.17 * rng.normal())
    for i in range(16):
        u = (i + 0.5) / 16
        Q.stitch(sag(u, 0) + Vector((0, 0, 0.016)), (1, 0, 0), (0, 0, 1), 0.026, 0.019, rng, thick=0.8, slant=0.30)
    for s in (-1, 1):
        for i in range(26):
            u = (i + 0.5) / 26
            a, b = sag(max(0, u - 0.03), s * half(max(0, u - 0.03))), sag(min(1, u + 0.03), s * half(min(1, u + 0.03)))
            p = sag(u, s * half(u))
            Q.stitch(p, b - a, Vector((0, s, 0.9)), 0.024, 0.0165, rng, thick=0.85, slant=0.34)
    Q.stitch(sag(0.99, 0), (1, 0, 0), (0, 0, 1), 0.032, 0.022, rng, thick=0.9)
    Q.build('yuzu_leaf_knit', green, leaf)
    f.leaf_rest = (math.radians(62), math.radians(-27), math.radians(4))
    leaf.rotation_euler = f.leaf_rest
    f.parts['leaf'], f.parts['stem'] = leaf, stem
    # 소매: 손이 없는 짧고 통통한 니트 팔, 목 아래에서 돈다
    for s in (-1, 1):
        sh = L.empty(f'yuzu_arm{s}', (s * 0.206, -0.085, 0.352), f.body)
        S = L.Knit()
        prof = smooth_prof([(0.036, 0.020), (0.066, -0.015), (0.077, -0.075), (0.082, -0.140), (0.081, -0.195), (0.064, -0.232), (0.034, -0.250), (0.004, -0.253)], 26)
        nc = 18
        for j in range(nc):
            th = 2 * math.pi * (j + 0.5) / nc
            for p, d, w in column(lambda t: at(prof, one, th, t), lambda t: at(prof, one, th, t).xy.length * 2 * math.pi / nc, 0.0232):
                o = Vector((p.x, p.y, 0.1 * p.xy.length / 0.09 if p.z > -0.19 else -0.06)).normalized()
                S.stitch(p + o * (0.006 if j % 2 == 0 else 0.0), d, o, max(0.020, w * 1.10), 0.0232, rng, thick=0.62, slant=0.36)
        ob = S.build(f'yuzu_sleeve{s}', lemon, sh)
        L.lathe(f'yuzu_sleeve_under{s}', [(max(0.001, r - 0.008), z) for r, z in prof], under, sh, seg=32, sub=1)
        L.fur(ob, int(5200 * HAIR), 0.022, 0.00042, fuzz, lift=0.8, curl=1.0, seed=45 + s, name='halo')
        f.parts[f'arm{s}'] = sh
        sh.rotation_euler = (math.radians(-16), math.radians(-s * 36), 0)
    f.parts['knit'] = knit
    f.head.rotation_euler = f.head_rest
    return f


# ───────────── 비토: 하늘색 패딩 우주복
EYE = {      # 네모 점 눈: X 남색, o 흰 반짝임
    'ready': ['.XXXX.', 'XoXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX', '.XXXX.'],
    'alert': ['..XXXX..', '.XooXXX.', 'XXooXXXX', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', 'XXXXXXXX', '.XXXXXX.', '..XXXX..'],
    'focus': ['XX....', 'XXXX..', 'XoXXXX', 'XXXXXX', 'XXXXXX', '.XXXX.'],
    'joy': ['..XXXX..', '.XX..XX.', 'XX....XX'],
    'sleep': ['X......X', '.XXXXXX.'],
}


def bito(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('bito', 1.09, parent, loc, scale)
    suit = L.nylon('bito_suit', '#97C9E2', '#B6DCEE', '#80B5D2')
    white = L.mat('bito_shell', '#F1EDE8', rough=0.46, spec=0.42, coat=0.10, coat_rough=0.4)
    sole = L.mat('bito_sole', '#EFEAE4', rough=0.58, spec=0.4)
    groove = L.mat('bito_groove', '#CFC8BF', rough=0.7)
    coral = L.mat('bito_coral', '#F0503A', rough=0.44, spec=0.45, coat=0.12, coat_rough=0.35)
    deep = L.mat('bito_coraldeep', '#C93A28', rough=0.5)
    # 신발과 통통한 바지 밑단
    for s in (-1, 1):
        cx, cy = s * 0.193, -0.045
        out = [(0.184 * math.copysign(abs(math.cos(a)) ** 0.88, math.cos(a)), 0.222 * math.copysign(abs(math.sin(a)) ** 0.88, math.sin(a))) for a in np.linspace(0, 2 * math.pi, 96, endpoint=False)]
        V, F = [], []
        rows = [(0.90, 0.0), (0.965, 0.006), (1.0, 0.022), (1.0, 0.046), (0.975, 0.050), (1.0, 0.054), (1.0, 0.078), (0.965, 0.094), (0.90, 0.100)]
        for k, z in rows:
            V += [(x * k, y * k, z) for x, y in out]
        n = len(out)
        for i in range(len(rows) - 1):
            F += [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for j in range(n)]
        F += [tuple(reversed(range(n))), tuple((len(rows) - 1) * n + j for j in range(n))]
        L.mesh(f'bito_shoe{s}', V, F, sole, f.body, (cx, cy, 0))
        L.puff(f'bito_boot{s}', (cx, cy + 0.018, 0.154), 0.186, 0.208, 0.150, suit, f.body, pinch=0.76, pleat=0.015, freq=22, seam=(FRONT,), seed=3 + s)
    # 몸통: 패딩 두 단과 목 칼라
    t2 = L.puff('bito_tier2', (0, 0, 0.268), 0.362, 0.285, 0.176, suit, f.body, pinch=0.80, pleat=0.021, freq=34, seam=(FRONT,), seed=1)
    t1 = L.puff('bito_tier1', (0, 0, 0.408), 0.292, 0.240, 0.140, suit, f.body, pinch=0.86, pleat=0.018, freq=30, seam=(FRONT,), seed=2)
    L.puff('bito_belly', (0, 0, 0.180), 0.300, 0.235, 0.10, suit, f.body, pinch=0.80, pleat=0.010, seed=6)
    f.parts['collar'] = L.puff('bito_collar', (0, 0, 0.525), 0.322, 0.290, 0.132, suit, f.body, pinch=0.78, pleat=0.021, freq=40, seam=(FRONT,), seed=4)
    # 산호 멜빵과 가슴 단추
    for s in (-1, 1):
        path = [(s * (0.040 + 0.200 * u), 0.366 + 0.142 * u) for u in np.linspace(0, 1, 21)]

        def lay(x, z):
            y = -0.2515 * math.sqrt(max(0.05, 1 - (x / 0.318) ** 2)) - 0.005 * math.sin(math.pi * min(1, max(0, (z - 0.35) / 0.12)))
            return Vector((x, y, z)), Vector((x * 2.2, -1, 0)).normalized()
        st = L.strip(f'bito_strap{s}', path, 0.0285, lay, coral, f.body, lift=0.002)
        so = st.modifiers.new('s', 'SOLIDIFY')
        so.thickness, so.offset = 0.009, 0
    btn = L.empty('bito_btn', (0, -0.272, 0.348), f.body, rot=(math.radians(84), 0, 0))
    L.cyl('bito_btn_a', 0.071, 0.034, coral, btn, (0, 0, -0.004), bevel=0.012, seg=72)
    L.cyl('bito_btn_g', 0.0555, 0.004, deep, btn, (0, 0, 0.0125), seg=72)
    L.ball('bito_btn_b', 0.052, coral, btn, (0, 0, 0.010), (1, 1, 0.34), seg=64, rings=40)
    # 팔: 패딩 두 마디와 벙어리장갑. 어깨에서 돈다
    for s in (-1, 1):
        sh = L.empty(f'bito_arm{s}', (s * 0.272, -0.010, 0.432), f.body)
        L.puff(f'bito_up{s}', (0, 0, -0.020), 0.074, 0.078, 0.092, suit, sh, pinch=0.82, pleat=0.008, freq=12, lump=0.004, seg=128, rings=24, seed=11 + s)
        L.puff(f'bito_mid{s}', (0, 0, -0.092), 0.085, 0.088, 0.082, suit, sh, pinch=0.80, pleat=0.009, freq=13, lump=0.004, seg=128, rings=24, seed=14 + s)
        L.clay(f'bito_mitt{s}', [
            ('ball', (0, -0.004, -0.178), (0.078, 0.082, 0.074)),
            ('chain', [(-s * 0.040, -0.050, -0.150), (-s * 0.052, -0.072, -0.176)], [0.032, 0.029]),
        ], 0.0075, 4, suit, sh, lump=0.005, lump_scale=14)
        sh.rotation_euler = (math.radians(-6), math.radians(-s * 28), 0)
        f.parts[f'arm{s}'] = sh
    # 배낭: 산호 캡슐
    L.rbox('bito_pack', (0.450, 0.205, 0.470), 0.098, coral, f.body, (0, 0.335, 0.462), segments=14)
    for z in (0.290, 0.600):
        L.tube(f'bito_packband{z}', [(x, y + 0.335, z) for x, y in L.rrect(0.452, 0.207, 0.097, n=6)], 0.0075, coral, f.body, cyclic=True)
    # 헬멧: 앞이 열린 흰 달걀, 화면은 하늘색 유리
    f.head = L.empty('bito_head', (0, 0, 0.560), f.body)
    f.head_rest = (math.radians(1), math.radians(-7), 0)
    hz = 0.258
    Rx, Ry, Rz = 0.356, 0.318, 0.272
    ow, oh, e = 0.815, 0.715, 2.15
    tilt = math.radians(3)
    ct, sn = math.cos(tilt), math.sin(tilt)
    KN = 160
    lip = [(-0.030, 0.930), (-0.016, 0.958), (0.0, 0.985), (0.016, 1.000), (0.036, 1.004), (0.060, 1.002), (0.090, 1.0)]
    V, F, rest = [], [], 40
    for j in range(len(lip) + rest):
        for i in range(KN):
            a = 2 * math.pi * i / KN
            ca, sa = math.cos(a), math.sin(a)
            rho = 1 / ((abs(ca) / ow) ** e + (abs(sa) / oh) ** e) ** (1 / e)
            a0 = math.asin(min(0.985, rho))
            if j < len(lip):
                al, rr = a0 + lip[j][0], lip[j][1]
            else:
                al, rr = a0 + 0.090 + (math.pi - a0 - 0.090) * (j - len(lip) + 1) / rest, 1.0
            d = Vector((math.sin(al) * ca, -math.cos(al), math.sin(al) * sa))
            d = Vector((d.x, d.y * ct - d.z * sn, d.y * sn + d.z * ct))      # 구멍을 조금 아래로
            V.append((d.x * Rx * rr, d.y * Ry * rr, d.z * Rz * rr))
    J = len(lip) + rest
    for j in range(J - 1):
        for i in range(KN):
            a, b = j * KN + i, j * KN + (i + 1) % KN
            F.append((a, a + KN, b + KN, b))
    L.mesh('bito_helmet', V, F, white, f.head, (0, 0, hz))
    vm, n = L.new_mat('bito_glass', '#A9D6EA', rough=0.07, spec=0.5, coat=0.9, coat_rough=0.02)
    if n:
        lw = n.node('ShaderNodeLayerWeight')
        L.setv(lw, Blend=0.40)
        col = n.ramp(L.sock(lw, 'Facing', True), [(0.0, '#B2DCEC'), (0.6, '#A0D0E6'), (1.0, '#86BCD8')])
        n.to('Base Color', col)
        n.to('Emission Color', col)
        L.setv(n.b, Emission_Strength=0.16)
    sv = 0.958
    L.ball('bito_visor', 1.0, vm, f.head, (0, 0, hz), (Rx * sv, Ry * sv, Rz * sv), seg=160, rings=100)
    P = L.on_ball(1.0, (0, 0, hz), (Rx * sv + 0.0010, Ry * sv + 0.0010, Rz * sv + 0.0010))
    navy = L.mat('bito_px', '#14212E', rough=0.22, spec=0.5, coat=0.4, coat_rough=0.08)
    lit = L.glow('bito_pxlit', '#FFFFFF', 1.25)
    EX, EZ, PX = 0.113, hz - 0.092, 0.0182

    def draw(key, left, right=None, dx=0, dz=0):
        """왼눈, 오른눈 그림. 오른눈을 비우면 왼눈을 거울로 뒤집되 반짝임은 같은 쪽에 둔다."""
        g = f.eye(key, f.head)
        for s in (-1, 1):
            rows = left if s < 0 else (right if right is not None else [q[::-1] for q in left])
            if s > 0 and right is None and any('o' in q for q in left):
                rows = [q.replace('o', 'X') for q in rows]
                rows = [''.join('o' if c == 'o' else (d if d != 'o' else 'X') for c, d in zip(p0, q)) if 'o' in p0 and len(p0) == len(q) else q for p0, q in zip(left, rows)]
            H, W = len(rows), len(rows[0])
            base = -(8 * PX) / 2                       # 눈 밑줄은 어느 표정이나 같은 자리
            hgt = H * PX
            z0 = base + hgt if H >= 8 else (hgt / 2 - 0.004)
            for i, row in enumerate(rows):
                for j, ch in enumerate(row):
                    if ch == '.':
                        continue
                    x = s * EX + (j - (W - 1) / 2 + dx) * PX
                    z = EZ + z0 - (i + 0.5 - dz) * PX
                    L.patch(f'bito_{key}{s}_{i}_{j}', L.shift(L.rrect(PX * 0.925, PX * 0.925, 0.0016, n=1), x, z), P, lit if ch == 'o' else navy, g, rings=1, lift=0.0016)
    draw('ready', EYE['ready'])
    draw('alert', EYE['alert'])
    draw('focus', EYE['focus'])
    draw('joy', EYE['joy'])
    draw('sleep', EYE['sleep'])
    draw('left', EYE['ready'], dx=-2)
    draw('right', EYE['ready'], dx=2)
    draw('wink', EYE['ready'], EYE['joy'])
    f.head.rotation_euler = f.head_rest
    return f


# ───────────── 모루: 물결 앞머리 뒤로 숨는 흰 털북숭이
def moru(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('moru', 1.52, parent, loc, scale)
    skin = L.fleecy('moru_wool', '#E6E2E7', '#F2EFF2', '#D2CAD8', 5, through=0.0, lift=0.07)
    hair = L.fleecy('moru_hair', '#ECE7E9', '#F8F5F5', '#DCD4DE', 7, through=0.26, lift=0.045)
    lock = L.fleecy('moru_lock', '#F1EDEE', '#FCFAF9', '#E1DAE4', 7, through=0.24, lift=0.05, root='#E2DCE8')
    paw = L.fleecy('moru_paw', '#EAE5E8', '#F7F4F4', '#D9D1DC', 9, through=0.26, lift=0.045)
    body = L.clay('moru_torso', [
        ('ball', (0, 0.04, 0.27), (0.680, 0.575, 0.40)),
        ('ball', (0, 0.03, 0.52), (0.610, 0.520, 0.44)),
        ('ball', (0, 0.02, 0.84), (0.490, 0.430, 0.40)),
    ], 0.018, 14, skin, f.body, lump=0.012, lump_scale=3)
    for v in body.data.vertices:
        v.co.z = max(0.0, v.co.z)

    def down(p, n):
        return np.stack([p[:, 0] * 0.35, p[:, 1] * 0.35, np.full(len(p), -1.0)], 1) * 1.5
    b1 = L.clumps(body, int(120000 * HAIR), 0.105, 0.00085, hair, down, guides=2600, pull=0.55, lift=0.20, wave=0.12, turns=1.4, seed=61, name='fleece')
    b2 = L.fur(body, int(42000 * HAIR), 0.045, 0.0006, hair, lift=0.5, curl=1.2, flow=down, seed=62, name='under')
    b3 = L.fur(body, int(3200 * HAIR), 0.085, 0.00045, hair, lift=0.8, curl=1.5, flow=down, seed=63, name='fly')
    f.add_soft(body, b1, b2, b3)
    # 발: 털이 짧은 둥근 덩어리 둘
    for s in (-1, 1):
        ft = L.clay(f'moru_foot{s}', [('ball', (s * 0.285, -0.455, 0.135), (0.232, 0.250, 0.137))], 0.014, 4, skin, f.body)

        def over(p, n):
            return np.stack([p[:, 0] * 0.4 - s * 0.1, np.full(len(p), -0.6), -p[:, 2] * 0.6 - 0.2], 1) * 1.3
        L.fur(ft, int(46000 * HAIR), 0.042, 0.0007, paw, lift=0.22, curl=0.7, flow=over, seed=64 + s, name='lay')
        L.fur(ft, int(2600 * HAIR), 0.036, 0.00045, paw, lift=0.8, curl=1.2, flow=over, seed=66 + s, name='fly')
    # 머리: 몸통과 이어지는 큰 덩어리. 앞머리, 눈과 함께 숙이고 기운다
    f.head = L.empty('moru_head', (0, -0.02, 0.93), f.body)
    f.head_rest = (math.radians(2), math.radians(-6), 0)
    f.head.rotation_euler = f.head_rest
    hc, hr = np.array((0.0, 0.0, 0.045)), np.array((0.400, 0.385, 0.445))
    skull = L.clay('moru_skull', [('ball', tuple(hc), tuple(hr)), ('ball', (0, 0.0, -0.10), (0.440, 0.395, 0.33))], 0.016, 8, skin, f.head)
    EX, EZ, ER = 0.150, 0.040, 0.124
    EY = -0.372
    Ec = [np.array((s * EX, EY, EZ)) for s in (-1, 1)]

    def keep(p):
        return np.min([np.linalg.norm(p - e, axis=1) for e in Ec], axis=0) > ER * 1.17

    def face(p, n):
        return np.stack([p[:, 0] * 1.4, np.full(len(p), 0.0), np.full(len(p), -0.8)], 1) * 1.3
    L.fur(skull, int(62000 * HAIR), 0.046, 0.0006, paw, lift=0.24, curl=0.8, flow=face, seed=68, keep=lambda p: keep(p) & (p[:, 2] < 0.30), name='lay')
    f.parts['bangs'] = bangs(skull, hc, hr, lock)
    # 유리 눈: 연보라 알에 보라색 눈동자. 알을 굴려 곁눈질한다
    m, n = L.new_mat('moru_eye', '#CFC4F2', rough=0.05, spec=0.6, coat=1.0, coat_rough=0.01, ior=1.5)
    if n:
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), L.sock(sep, 'Vector'))
        x, y, z = (L.sock(sep, k, True) for k in 'XYZ')
        d = n.math('SQRT', n.math('ADD', n.math('POWER', n.math('DIVIDE', x, 0.082), 2.0), n.math('POWER', n.math('DIVIDE', z, 0.092), 2.0)))
        frt = n.math('LESS_THAN', y, 0.0)
        pup = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, n.math('MULTIPLY', n.math('SUBTRACT', d, 0.90), 9.0, clamp=True), clamp=True), frt)
        low = n.math('MULTIPLY_ADD', z, 4.4, 0.50, clamp=True)
        base = n.mix(low, '#D9CBF8', '#8468D2')              # 알은 위가 짙고 아래로 빛이 고인다
        dark = n.mix(n.math('MULTIPLY_ADD', z, -7.0, 0.38, clamp=True), '#0E0436', '#3A1F96')
        col = n.mix(pup, base, dark)
        n.to('Base Color', col)
        n.to('Emission Color', col)
        L.setv(n.b, Emission_Strength=0.05)
    f.parts['ball'] = []
    g = f.eye('open', f.head)
    for s, c in zip((-1, 1), Ec):
        e = L.ball(f'moru_eye{s}', ER, m, g, tuple(c), seg=96, rings=64)
        e.rotation_euler = (math.radians(-2), 0, math.radians(-36))
        f.parts['ball'].append(e)
    g = f.eye('sleep', f.head)      # 잘 때는 알이 털 속으로 들어가고 눈두덩만 남는다
    for s, c in zip((-1, 1), Ec):
        e = L.ball(f'moru_lid{s}', ER * 0.86, skin, g, tuple(c + np.array((0, 0.035, 0))), seg=48, rings=32)
        L.fur(e, int(5200 * HAIR), 0.040, 0.0006, paw, lift=0.22, curl=0.8, flow=face, seed=70 + s, name='f', keep=lambda p: p[:, 1] < 0.03)
    # 팔: 어깨와 팔꿈치 두 마디. reach(쪽, 자리)가 손을 그 자리에 놓는다
    f.L1, f.L2 = 0.385, 0.395
    for s in (-1, 1):
        for key, ln, r0, r1, sd in (('up', f.L1, 0.150, 0.142, 72), ('lo', f.L2, 0.142, 0.150, 74)):
            piv = L.empty(f'moru_{key}{s}', (0, 0, 0), f.body)
            a = L.clay(f'moru_{key}{s}_m', [('chain', [(0, 0, 0), (0, 0, -ln * 0.5), (0, 0, -ln)], [r0, (r0 + r1) / 2 * 0.985, r1])], 0.013, 5, skin, piv)

            def run(p, n):
                return np.stack([np.zeros(len(p)), np.zeros(len(p)), np.full(len(p), -1.0)], 1) * 1.2
            L.fur(a, int(44000 * HAIR), 0.046, 0.0007, paw, lift=0.22, curl=0.75, flow=run, seed=sd + s, name='lay')
            L.fur(a, int(2600 * HAIR), 0.042, 0.00045, paw, lift=0.8, curl=1.2, flow=run, seed=sd + 8 + s, name='fly')
            f.parts[f'{key}{s}'] = piv
    f.sh = {s: Vector((s * 0.405, -0.090, 0.885)) for s in (-1, 1)}

    def reach(s, to, pole=None):
        """두 마디 팔을 접어 손 한가운데를 to(몸 좌표)에 놓는다."""
        S, T = f.sh[s], Vector(to)
        d = T - S
        ln = min(d.length, (f.L1 + f.L2) * 0.985)
        d = d.normalized()
        pole = Vector(pole or (s * 0.75, -0.10, -1.0))
        pole = (pole - d * pole.dot(d)).normalized()
        a = (f.L1 ** 2 - f.L2 ** 2 + ln ** 2) / (2 * ln)
        h = math.sqrt(max(0.0, f.L1 ** 2 - a ** 2))
        E = S + d * a + pole * h
        W = S + d * ln
        for key, p0, p1 in (('up', S, E), ('lo', E, W)):
            piv = f.parts[f'{key}{s}']
            piv.location = p0
            piv.rotation_mode = 'QUATERNION'
            piv.rotation_quaternion = Vector((0, 0, -1)).rotation_difference((p1 - p0).normalized())
        return W
    f.reach = reach
    f.look = lambda yaw, up=0: [setattr(e, 'rotation_euler', (math.radians(-2 - up), 0, math.radians(yaw))) for e in f.parts['ball']]
    for s in (-1, 1):
        reach(s, (s * 0.140, -0.560, 0.745))
    return f


def bangs(skull, c, r, material):
    """정수리에서 사방으로 흘러내리는 물결 머리채. 앞은 눈을 반쯤 덮는 자리에서 끝난다."""
    rng = np.random.default_rng(77)
    STEP = 26
    out = []

    def end(th):        # 앞은 눈 위, 옆과 뒤는 더 내려온다
        fr = 0.5 + 0.5 * math.cos(th - FRONT)
        return math.radians(112 - 38 * fr ** 2.6)
    def flow(th, a, jit):     # 이웃한 머리채가 나란히 물결치되, 둘레를 따라 물결이 천천히 어긋난다
        return 2 * math.pi * a / 0.335 + 6.0 * noise.noise(Vector((math.cos(th) * 1.25, math.sin(th) * 1.25, 3.1))) + 1.6 * noise.noise(Vector((math.cos(th) * 4.2, math.sin(th) * 4.2, 6.6))) + jit
    sets = ((20, 0.03, 0.22, 0.060, 0.085, 1100, 0.040, 0.026), (38, 0.20, 0.56, 0.046, 0.092, 900, 0.040, 0.026), (54, 0.48, 0.95, 0.040, 0.090, 760, 0.038, 0.024),
            (90, 0.05, 1.00, 0.012, 0.050, 420, 0.060, 0.016))        # 마지막 줄은 골을 메우는 속머리
    for cnt, a0, a1, lift0, lift1, per, wu, wv_ in sets:
        per = int(per * HAIR)
        for k in range(cnt):
            th0 = 2 * math.pi * (k + 0.5 + (rng.random() - 0.5) * 0.7) / cnt
            s0 = a0 + (a1 - a0) * rng.random()
            s1 = end(th0) + rng.normal() * 0.070
            lf = lift0 + (lift1 - lift0) * rng.random()
            amp = 0.0235 * (0.80 + 0.45 * rng.random())
            jit = rng.normal() * 0.42
            drift = 0.12 * noise.noise(Vector((math.cos(th0) * 2.5, math.sin(th0) * 2.5, 9.4)))
            rr, aa = np.sqrt(rng.random(per)), rng.random(per) * 6.28      # 채의 둥근 단면
            u0, v0 = wu * rr * np.cos(aa), wv_ * rr * np.sin(aa)
            stray = np.where(rng.random(per) < 0.035, 1.7, 1.0)
            ln = 0.88 + 0.15 * rng.random(per)
            jp, js = rng.normal(size=per) * 0.10, rng.random(per) * 6.28
            pts = np.empty((per, STEP, 3), np.float32)
            for i in range(STEP):
                q = i / (STEP - 1)
                a = s0 + (s1 - s0) * q * ln
                grow = min(1.0, q * 4.0)
                psi = flow(th0, 0.0, jit) + 2 * math.pi * a / 0.335 + jp
                side = amp * grow * np.sin(psi)
                rad = lf * (0.40 + 0.60 * grow) * (1 - 0.25 * q ** 4) + 0.100 * np.sin(np.minimum(a, 1.75)) ** 3 + amp * 0.50 * grow * np.cos(psi)
                tight = (0.60 + 0.40 * grow - 0.42 * q ** 4) * stray
                tw = 0.9 * q
                u = (u0 * math.cos(tw) - v0 * math.sin(tw)) * tight + 0.0030 * np.sin(js + 14 * q) * q
                v = (v0 * math.cos(tw) + u0 * math.sin(tw) * 0.6) * tight
                R = np.sin(a)
                lat = u + side
                th = th0 + drift * q + lat / np.maximum(0.16, R * r[0])
                x, y, z = R * np.cos(th), R * np.sin(th), np.cos(a)
                P = np.stack([c[0] + r[0] * x, c[1] + r[1] * y, c[2] + r[2] * z], 1)
                nn = np.stack([x / r[0], y / r[1], z / r[2]], 1)
                nn /= np.linalg.norm(nn, axis=1, keepdims=True)
                pts[:, i] = P + nn * (rad + v)[:, None]
            out.append(pts)
    # 머리 둘레로 삐져나온 잔머리
    fly = int(900 * HAIR)
    th = rng.random(fly) * 6.28
    a = np.arccos(1 - rng.random(fly) * 1.25)
    cv, wv = rng.normal(size=(fly, 3)), rng.random(fly) * 6.28
    ln = 0.05 + 0.09 * rng.random(fly) ** 2
    pts = np.empty((fly, STEP, 3), np.float32)
    x, y, z = np.sin(a) * np.cos(th), np.sin(a) * np.sin(th), np.cos(a)
    base = np.stack([c[0] + r[0] * x, c[1] + r[1] * y, c[2] + r[2] * z], 1)
    nn = np.stack([x, y, z], 1)
    tan = np.cross(nn, cv)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    bt = np.cross(nn, tan)
    for i in range(STEP):
        q = i / (STEP - 1)
        pts[:, i] = base + nn * (0.045 + ln * np.sin(q * 2.2) * 0.75)[:, None] + tan * (ln * q * 1.1)[:, None] + bt * (np.sin(wv + q * 8) * ln * 0.16 * q)[:, None]
    big = L.strands(skull, np.concatenate(out), 0.00110, material, rng, 'bangs')
    L.strands(skull, pts, 0.00045, material, rng, 'stray')
    return big


MAKE = dict(mongle=mongle, solio=solio, noya=noya, yuzu=yuzu, bito=bito, moru=moru)
