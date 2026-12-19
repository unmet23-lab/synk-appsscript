# 오리지널 다섯 친구 — 정본 턴어라운드에서 잰 비율 그대로 빚는다 (앞은 -y, 발바닥 z=0, 몽글 키 = 1)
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
    skin = L.wool('mongle_wool', '#E88A72', light='#EF9F88', dark='#DE755C', scale=7)
    hair = L.wool('mongle_hair', '#F0A189', light='#F9C2AE', dark='#E78C74', scale=12)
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
    skin = L.wool('noya_velvet', '#474463', light='#545174', dark='#393653', scale=6)
    hair = L.wool('noya_hair', '#605D7E', light='#7A769C', dark='#4D4A6A', scale=9)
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


# ───────────── 유주: 골지 니트 망토
def yuzu(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('yuzu', 1.18, parent, loc, scale)
    rng = np.random.default_rng(4)
    y1 = L.yarn('yuzu_yarn', '#E1C06A', '#F0D796', '#CB9F4E')
    under = L.wool('yuzu_under', '#BE9A55', light='#CCAA68', dark='#9E7C3B')
    fuzz = L.wool('yuzu_fuzz', '#ECD38F', light='#F8EABC', dark='#DAB664')
    # 망토 몸
    cape_p = smooth_prof([(0.190, 0.655), (0.212, 0.60), (0.248, 0.52), (0.284, 0.41), (0.314, 0.29), (0.340, 0.17), (0.358, 0.06), (0.361, 0.015)], 40)
    FOLD = 11

    def cape_r(th, t):
        return 1 + 0.030 * t * math.sin(FOLD * th + 0.8) + 0.018 * t * math.sin(5 * th + 2.0)

    def at(prof, rf, th, t):
        u = t * (len(prof) - 1)
        i = min(int(u), len(prof) - 2)
        q = u - i
        r = (prof[i][0] * (1 - q) + prof[i + 1][0] * q) * rf(th, t)
        return Vector((r * math.cos(th), r * math.sin(th), prof[i][1] * (1 - q) + prof[i + 1][1] * q))

    # 후드: 뒤로 살짝 넘어간 뾰족한 봉우리, 앞은 얼굴 구멍 쪽으로 부푼다
    hood_p = smooth_prof([(0.0, 1.185), (0.048, 1.168), (0.082, 1.118), (0.120, 1.055), (0.160, 0.985), (0.215, 0.905), (0.248, 0.82), (0.252, 0.745),
                          (0.232, 0.685), (0.198, 0.645)], 48)
    hood_p[0] = (0.0, 1.185)

    def hood_r(th, t):
        fr = max(0.0, -math.sin(th))
        bump_ = math.exp(-((t - 0.72) / 0.22) ** 2)
        return 1 + 0.30 * fr ** 1.5 * bump_

    def lean(p):
        k = max(0.0, (p.z - 0.80) / 0.385)
        return Vector((p.x, p.y + 0.085 * k ** 1.5, p.z))

    def tear(t, g=1.0):   # 얼굴 구멍: 위는 둥글고 아래는 여밈으로 모이는 물방울
        c = math.cos(t)
        w = 1 - 0.62 * ((1 - c) / 2) ** 1.7
        return (0.196 * g * math.sin(t) * w, 0.800 + (0.170 if c > 0 else 0.178) * g * c)

    def inside(x, z, g=1.0):
        a = [tear(2 * math.pi * k / 64, g) for k in range(64)]
        c = False
        j = 63
        for i in range(64):
            if (a[i][1] > z) != (a[j][1] > z) and x < (a[j][0] - a[i][0]) * (z - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]:
                c = not c
            j = i
        return c

    # 속감(코 사이로 비치는 어두운 바탕)
    cape = L.lathe('yuzu_cape_under', [(r - 0.017, z) for r, z in cape_p], under, f.body, seg=96, rfun=cape_r, sub=1, cap=False)
    SEG = 120
    V, F = [], []
    for i, (r, z) in enumerate(hood_p):
        for j in range(SEG):
            th = 2 * math.pi * j / SEG
            p = lean(at(hood_p, hood_r, th, i / (len(hood_p) - 1)))
            q = Vector((p.x, p.y, 0)).normalized() if i else Vector((0, 0, 0))
            V.append(p - q * 0.017)
    for i in range(len(hood_p) - 1):
        for j in range(SEG):
            a, b = i * SEG + j, i * SEG + (j + 1) % SEG
            c = (V[a] + V[b] + V[a + SEG] + V[b + SEG]) / 4
            if c.y < 0 and inside(c.x, c.z, 1.02):
                continue
            F.append((a, a + SEG, b + SEG, b))
    hood = L.mesh('yuzu_hood_under', V, F, under, f.body)
    so = hood.modifiers.new('so', 'SOLIDIFY')
    so.thickness = 0.02
    so.offset = -1
    # 뜨기: 세로 골마다 코를 내려간다
    K = L.Knit()

    def column(fn, length, w_of, row, t0=0.0, skip=None, fade=None):
        n = max(2, int(length / row))
        for i in range(n):
            t = t0 + (1 - t0) * (i + 0.5) / n
            p = fn(t)
            if skip and skip(p):
                continue
            d = fn(min(1, t + 0.01)) - fn(max(0, t - 0.01))
            yield p, d, w_of(t)

    NC = 92
    for j in range(NC):
        th = FRONT + 2 * math.pi * (j + 0.5) / NC
        fn = lambda t: at(cape_p, cape_r, th, t)
        for p, d, w in column(fn, 0.68, lambda t: at(cape_p, cape_r, th, t).xy.length * 2 * math.pi / NC, 0.0238):
            o = Vector((p.x, p.y, 0.12)).normalized()
            if j % 2 == 0:
                K.stitch(p + o * 0.012, d, o, w * 1.42, 0.0238, rng, thick=0.60, slant=0.34)
            else:
                K.stitch(p - o * 0.012, d, o, w * 0.9, 0.0238, rng, thick=0.5, slant=0.34)
    # 밑단 마감: 옆으로 누운 코
    for j in range(NC * 2):
        th = 2 * math.pi * j / (NC * 2)
        p = at(cape_p, cape_r, th, 0.985)
        o = Vector((math.cos(th), math.sin(th), 0))
        K.stitch(p + o * 0.010, Vector((-math.sin(th), math.cos(th), 0)), o, 0.048, 0.030, rng, thick=0.8)
    # 여밈: 앞 한 줄이 덮인다
    for side, off, big in ((1, 0.020, 1.0), (-1, -0.030, 0.8)):
        for i in range(2, 29):
            t = (i + 0.7) / 29
            th = FRONT + off / at(cape_p, cape_r, FRONT, t).xy.length
            p = at(cape_p, cape_r, th, t)
            d = at(cape_p, cape_r, th, min(1, t + 0.02)) - at(cape_p, cape_r, th, max(0, t - 0.02))
            o = Vector((p.x, p.y, 0.1)).normalized()
            K.stitch(p + o * (0.026 if side > 0 else 0.010), d, o, 0.037 * big, 0.0238, rng, thick=0.8)
    # 후드
    NH = 76
    for j in range(NH):
        th = FRONT + 2 * math.pi * (j + 0.5) / NH
        fn = lambda t: lean(at(hood_p, hood_r, th, t))

        def w_of(t):
            return max(0.012, at(hood_p, hood_r, th, t).xy.length) * 2 * math.pi / NH
        for p, d, w in column(fn, 0.66, w_of, 0.0238, skip=lambda p: p.y < 0 and inside(p.x, p.z, 1.0)):
            if w < 0.0062:
                if j % 6:
                    continue
                w *= 6
            elif w < 0.0105:
                if j % 4:
                    continue
                w *= 3.2
            elif w < 0.0165:
                if j % 2:
                    continue
                w *= 2
            o = Vector((p.x, p.y, 0.35 * (p.z - 0.8))).normalized()
            if j % 2 == 0:
                K.stitch(p + o * 0.010, d, o, min(w * 1.40, 0.037), 0.0238, rng, thick=0.62, slant=0.34)
            else:
                K.stitch(p - o * 0.010, d, o, w * 0.9, 0.0238, rng, thick=0.5, slant=0.34)
    # 봉우리 매듭
    for a in range(5):
        th = a * 1.2566
        K.stitch(Vector((0.018 * math.cos(th), 0.085 + 0.018 * math.sin(th), 1.178)), (math.cos(th), math.sin(th), -0.9), (math.cos(th), math.sin(th), 0.8), 0.045, 0.035, rng)
    # 얼굴 테: 도톰하게 접힌 두 줄 땋은 코
    T = 720
    rim = []
    front = L.lathe('yuzu_tmp', [(max(r, 0.001), z) for r, z in hood_p], None, None, seg=SEG, rfun=hood_r, sub=0, cap=False)
    for v in front.data.vertices:
        v.co = lean(v.co)
    ray = L.on_mesh(front)
    for i in range(T):
        x, z = tear(2 * math.pi * i / T, 1.0)
        p, nn = ray(x, z)
        rim.append((Vector((x, p.y, z)), Vector(nn)))      # 광선이 빗나가도 자리는 지킨다
    ys = np.array([min(p.y, -0.262 - 0.06 * (0.80 - p.z) / 0.16) if p.z < 0.80 else p.y for p, _ in rim])   # 턱 밑에서 안으로 말려들지 않게
    ker = np.hanning(81) / np.hanning(81).sum()
    ys = np.convolve(np.concatenate([ys[-40:], ys, ys[:40]]), ker, 'valid')
    for i in range(T):
        rim[i][0].y = ys[i]
    import bpy
    bpy.data.objects.remove(front)
    C = Vector((0, 0.05, 0.785))
    base_pts = [p + Vector((0, -0.016, 0)) for p, _ in rim[::12]]
    L.tube('yuzu_rim_core', base_pts, 0.026, under, f.body, cyclic=True)
    dist = [0.0]
    for i in range(1, T):
        dist.append(dist[-1] + (rim[i][0] - rim[i - 1][0]).length)
    tot = dist[-1]
    for ringk, (ax, nrm, wd) in enumerate(((0.0, 1.0, 0.040), (0.95, 0.45, 0.038), (-0.80, 0.70, 0.034))):
        cnt = int(tot / 0.0255)
        i = 0
        for k in range(cnt):
            s = tot * (k + 0.5 * (ringk % 2)) / cnt
            while i < T - 2 and dist[i + 1] < s:
                i += 1
            p, _ = rim[i]
            if ringk == 2 and p.z < 0.650:      # 턱 안쪽 코는 뜨지 않는다(얼굴에 매듭처럼 보인다)
                continue
            tan = (rim[(i + 4) % T][0] - rim[(i - 4) % T][0]).normalized()
            fwd = Vector((0, -1, 0))
            radial = Vector((p.x - C.x, 0, p.z - C.z)).normalized()
            o = (fwd * nrm + radial * ax).normalized()
            K.stitch(p + Vector((0, -0.016, 0)) + o * 0.025, tan, o, wd, 0.0255, rng, thick=0.7, slant=0.36)
    knit = K.build('yuzu_knit', y1, f.body)
    h = L.fur(knit, int(60000 * HAIR), 0.024, 0.00045, fuzz, lift=0.8, curl=1.0, seed=41, name='halo')
    # 얼굴 속 어둠과 꿀빛 눈
    void = L.mat('yuzu_void', '#120C07', rough=1.0, spec=0.05)
    vc, vs = (0, -0.03, 0.790), (0.205, 0.185, 0.185)
    L.ball('yuzu_void', 1.0, void, f.body, vc, vs)
    P = L.on_ball(1.0, vc, vs)
    honey, honey_dim = L.glow('yuzu_honey', '#FFA320', 2.6), L.glow('yuzu_honey_dim', '#FF8E10', 0.8)
    for key, sgn, mt, wd in (('warm', 1, honey, 0.0085), ('sleep', -1, honey_dim, 0.0072)):
        g = f.eye(key, f.body)
        for s in (-1, 1):
            arc = [(s * 0.067 + u * 0.034, 0.795 - 0.006 * sgn + sgn * 0.021 * (1 - u * u)) for u in np.linspace(-1, 1, 21)]
            L.strip(f'yuzu_{key}{s}', arc, wd, P, mt, g, lift=0.006, taper=0.55)
    g = f.eye('alert', f.body)
    for s in (-1, 1):
        L.patch(f'yuzu_alert{s}', L.shift(L.oval(0.032, 0.056), s * 0.067, 0.80), P, honey, g, lift=0.006)
    # 소매: 손이 보이지 않는 닫힌 니트 소매, 어깨에서 돈다
    for s in (-1, 1):
        sh = L.empty(f'yuzu_arm{s}', (s * 0.205, -0.045, 0.555), f.body)
        S = L.Knit()
        prof = smooth_prof([(0.030, 0.02), (0.066, -0.03), (0.083, -0.12), (0.094, -0.21), (0.099, -0.285), (0.088, -0.320), (0.058, -0.345), (0.024, -0.356), (0.004, -0.358)], 30)
        one = lambda th, t: 1.0
        nc = 20
        for j in range(nc):
            th = 2 * math.pi * (j + 0.5) / nc
            fn = lambda t: at(prof, one, th, t)
            for p, d, w in column(fn, 0.44, lambda t: at(prof, one, th, t).xy.length * 2 * math.pi / nc, 0.0238):
                o = Vector((p.x, p.y, 0.1 * p.xy.length / 0.09 if p.z > -0.30 else -0.10)).normalized()
                S.stitch(p + o * 0.004, d, o, max(0.022, w * 1.05), 0.0238, rng, thick=0.6, slant=0.36)
        for j in range(24):
            th = 2 * math.pi * j / 24
            o = Vector((math.cos(th), math.sin(th), 0))
            S.stitch(Vector((0.099 * math.cos(th), 0.099 * math.sin(th), -0.285)) + o * 0.008, (-math.sin(th), math.cos(th), 0), o, 0.042, 0.028, rng, thick=0.8)
        ob = S.build(f'yuzu_sleeve{s}', y1, sh)
        ob.scale = (0.86, 1.0, 1.0)
        L.lathe(f'yuzu_sleeve_under{s}', [(max(0.001, r - 0.008), z) for r, z in prof], under, sh, seg=32, sub=1).scale = (0.86, 1, 1)
        L.fur(ob, int(7000 * HAIR), 0.024, 0.00045, fuzz, lift=0.8, curl=1.0, seed=43 + s, name='halo')
        f.parts[f'arm{s}'] = sh
        sh.rotation_euler = (math.radians(-4), math.radians(-s * 17), 0)
    f.parts['knit'] = knit
    return f


# ───────────── 비토: 스틸 블루 우주복
def bito(parent=None, loc=(0, 0, 0), scale=1.0):
    f = Friend('bito', 1.08, parent, loc, scale)
    m, n = L.new_mat('bito_suit', '#3A5468', rough=0.30, metal=0.20, spec=0.6, coat=0.50, coat_rough=0.18)
    if n:
        lw = n.node('ShaderNodeLayerWeight')
        L.setv(lw, Blend=0.32)
        col = n.ramp(L.sock(lw, 'Facing', True), [(0.0, '#64859D'), (0.55, '#4F6F87'), (1.0, '#86A7BF')])
        n.to('Base Color', col)
        n.to('Normal', n.bump(n.noise(n.coord('Object'), 380, 3, 0.6), 0.03, 0.004))
    suit = m
    dark = L.mat('bito_rubber', '#1D1E21', rough=0.48, spec=0.45)
    pack = L.mat('bito_pack', '#DB5740', rough=0.42, spec=0.5, coat=0.2, coat_rough=0.3)
    visor = L.mat('bito_visor', '#050506', rough=0.16, spec=0.5, coat=0.5, coat_rough=0.08)
    torso = L.clay('bito_torso', [
        ('ball', (0, -0.005, 0.315), (0.178, 0.155, 0.165)),
        ('ball', (0, 0, 0.43), (0.152, 0.125, 0.11)),
        ('chain', [(-0.085, 0, 0.26), (-0.092, 0.008, 0.15)], [0.092, 0.074]),
        ('chain', [(0.085, 0, 0.26), (0.092, 0.008, 0.15)], [0.092, 0.074]),
    ], 0.0095, 9, suit, f.body)
    for s in (-1, 1):
        L.clay(f'bito_boot{s}', [
            ('ball', (s * 0.092, 0.012, 0.075), (0.084, 0.084, 0.075)),
            ('ball', (s * 0.096, -0.062, 0.062), (0.086, 0.098, 0.062)),
        ], 0.0085, 6, dark, f.body)
        L.cyl(f'bito_shaft{s}', 0.0865, 0.135, dark, f.body, (s * 0.092, 0.012, 0.0985), bevel=0.012)
        so = []
        for k in range(48):
            a = 2 * math.pi * k / 48
            x, y = math.cos(a), math.sin(a)
            so.append((s * 0.094 + 0.089 * x, (-0.062 + 0.108 * y) if y < 0 else (-0.062 + 0.162 * y), 0.014))
        L.tube(f'bito_sole{s}', so, 0.0135, dark, f.body, cyclic=True)
    # 목 고리
    for z, r, w in ((0.515, 0.170, 0.021), (0.540, 0.178, 0.019)):
        pts = [(r * math.cos(a), r * 0.92 * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, 24, endpoint=False)]
        L.tube(f'bito_collar{z}', pts, w, suit, f.body, cyclic=True)
    # 팔: 어깨에서 돈다
    for s in (-1, 1):
        sh = L.empty(f'bito_arm{s}', (s * 0.158, 0.0, 0.468), f.body)
        L.clay(f'bito_sleeve{s}', [('chain', [(0, 0, 0), (s * 0.028, 0, -0.07), (s * 0.048, 0, -0.145)], [0.050, 0.055, 0.056])], 0.008, 6, suit, sh)
        cuff = L.empty(f'bito_cuff{s}', (s * 0.052, 0, -0.152), sh, rot=(0, math.radians(-s * 14), 0))
        pts = [(0.056 * math.cos(a), 0.056 * math.sin(a), 0) for a in np.linspace(0, 2 * math.pi, 16, endpoint=False)]
        L.tube(f'bito_cuffring{s}', pts, 0.0125, suit, cuff, cyclic=True)
        L.clay(f'bito_glove{s}', [
            ('ball', (0, -0.004, -0.030), (0.050, 0.052, 0.045)),
            ('ball', (0, -0.008, -0.078), (0.052, 0.062, 0.055)),
            ('chain', [(-s * 0.018, -0.045, -0.050), (-s * 0.026, -0.070, -0.082)], [0.024, 0.021]),
        ], 0.0065, 5, dark, cuff)
        sh.rotation_euler = (0, 0, 0)
        f.parts[f'arm{s}'] = sh
    # 배낭: 산호 캡슐
    L.rbox('bito_pack', (0.272, 0.125, 0.315), 0.060, pack, f.body, (0, 0.188, 0.395), segments=10)
    for z in (0.335, 0.465):
        L.tube(f'bito_packband{z}', [(x, y + 0.188, z) for x, y in L.rrect(0.272, 0.125, 0.058, n=5)], 0.0085, pack, f.body, cyclic=True)
    L.rbox('bito_packcap', (0.10, 0.06, 0.05), 0.02, pack, f.body, (0, 0.185, 0.560))
    for s in (-1, 1):
        L.tube(f'bito_strap{s}', [(s * 0.115, 0.13, 0.50), (s * 0.128, 0.06, 0.532), (s * 0.140, 0.02, 0.500)], 0.0125, dark, f.body)
    # 헬멧: 앞이 열린 둥근 껍데기와 도톰한 입술
    f.head = L.empty('bito_head', (0, 0, 0.775), f.body)
    f.head_rest = (math.radians(3), math.radians(5), 0)
    f.head.rotation_euler = f.head_rest
    R = 0.315
    ow, oh = 0.246, 0.188      # 얼굴 구멍 반폭, 반높이
    K = 128
    prof = [(-0.020, 0.855), (-0.012, 0.915), (-0.002, 0.965), (0.010, 1.000), (0.030, 1.020), (0.055, 1.018), (0.078, 1.004), (0.094, 0.996), (0.110, 0.997)]
    V, F = [], []
    rest = 34
    for j in range(len(prof) + rest):
        for i in range(K):
            a = 2 * math.pi * i / K
            ca, sa = math.cos(a), math.sin(a)
            e = 2.25                # 살짝 네모난 타원
            rho = 1 / ((abs(ca) / ow) ** e + (abs(sa) / oh) ** e) ** (1 / e)
            a0 = math.asin(min(0.99, rho / R))
            if j < len(prof):
                al, rr = a0 + prof[j][0], prof[j][1]
            else:
                q = (j - len(prof) + 1) / rest
                al, rr = a0 + 0.110 + (math.pi - a0 - 0.110) * q, 0.997 + 0.003 * min(1, q * 4)
            d = Vector((math.sin(al) * ca, -math.cos(al), math.sin(al) * sa))
            V.append(Vector((d.x * R * rr, d.y * R * rr * 0.985, d.z * R * rr * 0.965 - 0.0)))
    J = len(prof) + rest
    for j in range(J - 1):
        for i in range(K):
            a, b = j * K + i, j * K + (i + 1) % K
            F.append((a, a + K, b + K, b))
    L.mesh('bito_helmet', V, F, suit, f.head, (0, 0, -0.004))
    rv = 0.292
    L.ball('bito_visor', rv, visor, f.head, (0, 0, 0), (1, 1, 0.96), seg=128, rings=80)
    P = L.on_ball(rv + 0.0012, (0, 0, 0), (1, 1, 0.96))
    SCAN = 560
    lcd, lcd_dim = L.glow('bito_lcd', '#2FA6F0', 2.3, SCAN), L.glow('bito_lcd_dim', '#2E8CC4', 0.7, SCAN)
    EX, EZ = 0.104, -0.002

    def eyes(key, shape, mt):
        g = f.eye(key, f.head)
        for s in (-1, 1):
            L.patch(f'bito_{key}{s}', L.shift(shape(s), s * EX, EZ), P, mt, g, rings=5, lift=0.0015)
    eyes('ready', lambda s: L.rrect(0.078, 0.108, 0.026), lcd)
    eyes('alert', lambda s: L.rrect(0.080, 0.140, 0.038), lcd)
    eyes('focus', lambda s: L.rrect(0.090, 0.074, 0.022, skew=-s * -0.32), lcd)
    for key, sgn, mt in (('joy', 1, lcd), ('sleep', -1, lcd_dim)):
        g = f.eye(key, f.head)
        for s in (-1, 1):
            arc = [(s * EX + u * 0.047, EZ - 0.016 * sgn + sgn * 0.040 * (1 - u * u)) for u in np.linspace(-1, 1, 21)]
            L.strip(f'bito_{key}{s}', arc, 0.0135, P, mt, g, lift=0.0015, taper=0.2)
    return f


MAKE = dict(mongle=mongle, solio=solio, noya=noya, yuzu=yuzu, bito=bito)
