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


def glint(n, marks, sharp=26.0):
    """유리 눈에 맺히는 작은 창빛. 방의 빛이 어디에 있든, 카메라에서 본 눈의 같은 자리에 창 하나만 맺힌다.
    marks: (눈 가운데에서 잰 자리 x, y(-1~1), 반폭, 반높이, 세기). 더한 밝기(0~)를 돌려준다."""
    vt = n.node('ShaderNodeVectorTransform', vector_type='VECTOR', convert_from='WORLD', convert_to='CAMERA')
    n.link(n.coord('Reflection'), L.sock(vt, 'Vector'))
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(L.sock(vt, 'Vector', True), L.sock(sep, 'Vector'))
    x, y, z = (L.sock(sep, k, True) for k in 'XYZ')
    dot = lambda q: n.math('ADD', n.math('ADD', n.math('MULTIPLY', x, q[0]), n.math('MULTIPLY', y, q[1])), n.math('MULTIPLY', z, -q[2]))     # 카메라 자리의 z는 화면 안쪽이 +다
    out = None
    for px, py, hw, hh, k in marks:
        pz = math.sqrt(1 - px * px - py * py)
        d = Vector((2 * pz * px, 2 * pz * py, 2 * pz * pz - 1)).normalized()
        u = Vector((0, 1, 0)).cross(d).normalized()
        v = d.cross(u)
        f = dot(d)
        safe = n.math('MAXIMUM', f, 0.05)
        a, b = (n.math('ABSOLUTE', n.math('DIVIDE', dot(q), safe)) for q in (u, v))
        m = n.math('GREATER_THAN', f, 0.05)
        for w, half in ((a, hw), (b, hh)):
            m = n.math('MULTIPLY', m, n.math('MULTIPLY', n.math('SUBTRACT', half, w), sharp, clamp=True))
            m = n.math('MULTIPLY', m, n.math('MULTIPLY_ADD', n.math('SUBTRACT', w, 0.10 * half), sharp, 0.30, clamp=True))      # 창살
        m = n.math('MULTIPLY', m, k)
        out = m if out is None else n.math('ADD', out, m)
    return out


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
    skin = L.wool('noya_velvet', '#36335A', light='#403D68', dark='#2E2B4E', scale=13)
    hair = L.wool('noya_hair', '#4D4A78', light='#625F92', dark='#3F3C68', scale=17)
    cream = L.wool('noya_cream', '#E9DFCC', light='#FBF5E9', dark='#D3C5AC', scale=9)
    body = L.clay('noya_torso', [
        ('chain', [(0, 0.02, 0.25), (0, 0.018, 0.33), (0, 0.018, 0.45), (0, 0.022, 0.58), (0, 0.03, 0.72), (0, 0.035, 0.86), (0, 0.035, 0.98)],
         [0.338, 0.345, 0.318, 0.270, 0.222, 0.190, 0.178]),
    ], 0.011, 30, skin, f.body, lump=0.004, lump_scale=4)
    for v in body.data.vertices:
        v.co.z = max(0.0, v.co.z + 0.02 * min(1.0, max(0.0, (0.34 - v.co.z) / 0.24)))

    def down(p, n):
        return np.stack([p[:, 0] * 0.4, p[:, 1] * 0.4, np.full(len(p), -1.0)], 1) * 1.6
    fb = [L.fur(body, int(120000 * HAIR), 0.020, 0.00062, hair, lift=0.16, curl=0.35, flow=down, seed=21, name='lay'),
          L.fur(body, int(9000 * HAIR), 0.011, 0.00042, hair, lift=0.8, curl=0.5, flow=down, seed=22, name='fly')]
    f.head = L.empty('noya_head', (0, -0.030, 0.972), f.body)
    f.head_rest = (math.radians(4), math.radians(-13), 0)
    f.head.rotation_euler = f.head_rest

    def ear(s):
        """넓은 밑동이 머리에 묻히고 볼록한 옆선이 둥근 끝으로 모이는 귀. 앞은 오목하다."""
        V, F = [], []
        H, K = 16, 24
        w, d, h = 0.118, 0.076, 0.240
        for i in range(H):
            u = i / (H - 1)
            k = ((1 - u) ** 0.74 + 0.130 * u) * (0.72 + 0.28 * min(1.0, u / 0.20))
            for j in range(K):
                a = 2 * math.pi * j / K
                sn = math.sin(a)
                y = d * k * (sn if sn > 0 else 0.10 * sn + 0.62 * sn ** 2 * (1 - u) * math.sin(math.pi * min(1, 0.12 + u)))
                V.append(Vector((w * k * math.cos(a), y, h * u)))
        for i in range(H - 1):
            for j in range(K):
                a, b = i * K + j, i * K + (j + 1) % K
                F.append((a, b, b + K, a + K))
        F.append(tuple(reversed(range(K))))
        F.append(tuple((H - 1) * K + j for j in range(K)))
        M = Matrix.Translation((s * 0.140, 0.016, 0.190)) @ Matrix.Rotation(math.radians(s * 20), 4, 'Y') @ Matrix.Rotation(math.radians(-s * 16), 4, 'Z')
        return ('mesh', [M @ v for v in V], F)
    dome = [
        ('ball', (0, 0.018, 0.100), (0.246, 0.224, 0.214)),        # 이마와 정수리
        ('ball', (-0.088, -0.040, 0.012), (0.156, 0.152, 0.128)),    # 볼
        ('ball', (0.088, -0.040, 0.012), (0.156, 0.152, 0.128)),
        ('ball', (0, -0.118, -0.036), (0.128, 0.084, 0.070)),       # 눈 아래 봉긋한 볼살(코처럼 보이지 않게 넓고 낮게)
        ('ball', (0, -0.050, -0.055), (0.150, 0.138, 0.082)),       # 턱
        ('ball', (0, 0.045, -0.050), (0.188, 0.168, 0.150)),
        ('ball', (-0.170, 0.022, 0.176), (0.070, 0.074, 0.086)),     # 귀 밑동
        ('ball', (0.170, 0.022, 0.176), (0.070, 0.074, 0.086)),
    ]
    head = L.clay('noya_skull', dome + [ear(-1), ear(1)], 0.0085, 8, skin, f.head)
    # 눈: 큰 알을 머리 속에 묻어 앞만 렌즈처럼 봉긋하게 내놓는다
    EX, EZ, ER, OUT = 0.120, 0.060, 0.104, 0.034
    RV = math.sqrt(ER ** 2 - (ER - OUT) ** 2)       # 밖에서 보이는 눈의 반지름
    face = L.on_mesh(head)
    Ec, En = [], []
    for s in (-1, 1):
        hit = [face(s * EX + dx, EZ + dz) for dx, dz in ((0, 0), (0.045, 0), (-0.045, 0), (0, 0.045), (0, -0.045))]
        nn = sum((h[1] for h in hit), Vector()).normalized()
        Ec.append(np.array(hit[0][0] - nn * (ER - OUT)))
        En.append(nn)
    near = lambda p: np.min([np.linalg.norm(p - e, axis=1) for e in Ec], axis=0)
    IN, RIM = 0.150, 0.176           # 얼굴 조각의 반지름(눈알 가운데에서). 밖으로 갈수록 머리 속으로 가라앉는다
    front = lambda p: (near(p) < IN) & (p[:, 1] < -0.02)

    def back(p, n):
        return np.stack([p[:, 0] * 2.2, np.full(len(p), 0.5), (p[:, 2] - 0.02) * 2.2], 1) * 1.6
    L.fur(head, int(78000 * HAIR), 0.013, 0.00055, hair, lift=0.18, curl=0.3, flow=back, seed=23, keep=lambda p: ~front(p), name='lay')
    L.fur(head, int(4000 * HAIR), 0.011, 0.0005, hair, lift=0.8, curl=0.4, flow=back, seed=24, keep=lambda p: ~front(p), name='fly')

    def lid(i, high, tilt, thick):
        """알을 덮는 두툼한 반구. 눈 가운데에서 high(보이는 반지름의 배수)만큼 위에서 반듯하게 잘린다."""
        s, c, n = (-1, 1)[i], Vector(Ec[i]), En[i]
        up = (Vector((0, 0, 1)) - n * n.z).normalized()
        side = up.cross(n) if up.cross(n).x * s > 0 else n.cross(up)
        cut = up * math.cos(math.radians(tilt)) - side * math.sin(math.radians(tilt))
        r, H, K = ER + thick, 28, 48
        V, F = [n * r], []
        for a in range(1, H):
            for b in range(K):
                t, q = math.pi * a / H, 2 * math.pi * b / K
                V.append((n * math.cos(t) + (up * math.sin(q) + side * math.cos(q)) * math.sin(t)) * r)
        V.append(n * -r)
        for b in range(K):
            F.append((0, 1 + b, 1 + (b + 1) % K))
            F.append((len(V) - 1, 1 + (H - 2) * K + (b + 1) % K, 1 + (H - 2) * K + b))
            for a in range(H - 2):
                p, q = 1 + a * K + b, 1 + a * K + (b + 1) % K
                F.append((p, p + K, q + K, q))
        lim = high * RV
        return ('mesh', [c + v + cut * max(0.0, lim - v.dot(cut)) * (1.0 if v.dot(n) > 0 else 0.0) for v in V], F), cut, lim

    def visage(key, high, tilt, thick):
        """머리와 눈꺼풀을 한 덩어리로 빚고 눈 둘레만 도려낸다. 눈꺼풀이 이마에서 이어져 내려온다."""
        g = f.eye(key, f.head)
        lids = [lid(i, high, tilt, thick) for i in (0, 1)]
        ob = L.clay(f'noya_{key}_face', dome + [x[0] for x in lids], 0.0062, 11, skin, g)
        me = ob.data
        co, no = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', co)
        me.vertices.foreach_get('normal', no)
        co, no = co.reshape(-1, 3), no.reshape(-1, 3)
        d = near(co)
        t = np.clip((d - IN) / (RIM - IN), 0, 1)
        co = co + no * (0.0018 - 0.016 * t ** 1.5)[:, None]
        ok = (d < RIM) & (co[:, 1] < 0.0)
        idx = np.full(len(co), -1)
        idx[ok] = np.arange(ok.sum())
        F = [[idx[v] for v in p.vertices] for p in me.polygons if all(ok[v] for v in p.vertices)]
        L.bpy.data.objects.remove(ob)
        ob = L.mesh(f'noya_{key}_face', co[ok], F, skin, g)

        def keep(p):
            q = front(p)
            for i, (_, cut, lim) in enumerate(lids):
                v = p - Ec[i]
                q &= ~((np.linalg.norm(v, axis=1) < ER * 1.012) | ((np.linalg.norm(v, axis=1) < ER + thick + 0.004) & (v @ np.array(cut) < lim + 0.003) & (v @ np.array(En[i]) > ER - OUT)))
            return q
        L.fur(ob, int(26000 * HAIR), 0.013, 0.00055, hair, lift=0.18, curl=0.3, flow=back, seed=27, keep=keep, name='lay')
        L.fur(ob, int(900 * HAIR), 0.011, 0.0005, hair, lift=0.8, curl=0.4, flow=back, seed=28, keep=keep, name='fly')
        return g

    def iris(name, pw, ph):
        m, n = L.new_mat(name, '#D29A2C', rough=0.18, spec=0.40, coat=0.40, coat_rough=0.17, ior=1.5)
        if n is None:
            return m
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), L.sock(sep, 'Vector'))
        x, z = L.sock(sep, 'X', True), L.sock(sep, 'Z', True)
        r2 = lambda a, b, dz=0.0: n.math('SQRT', n.math('ADD', n.math('POWER', n.math('DIVIDE', x, a), 2.0), n.math('POWER', n.math('DIVIDE', n.math('SUBTRACT', z, dz), b), 2.0)))
        d = r2(RV, RV)
        col = n.ramp(d, [(0.0, '#DDA63A'), (0.55, '#D59A2E'), (0.84, '#B3761A'), (1.0, '#54300A')])
        low = n.math('MULTIPLY_ADD', z, -19.0, -0.70, clamp=True)                     # 빛이 알 아래쪽에 고인다
        col = n.mix(low, col, '#FBCB6C')
        pup = n.math('SUBTRACT', 1.0, n.math('MULTIPLY', n.math('SUBTRACT', r2(pw, ph), 0.80), 4.6, clamp=True), clamp=True)
        dark = n.mix(n.math('MULTIPLY_ADD', z, -13.0, 0.25, clamp=True), '#2B1405', '#7A4614')
        col = n.mix(pup, col, dark)
        win = None        # 유리에 맺힌 작은 창빛: 눈동자 왼쪽 위에 하나, 오른쪽 아래에 점 하나
        for px, pz, hw, hh, k in ((-0.022, 0.004, 0.0120, 0.0105, 1.0), (0.030, -0.030, 0.0048, 0.0048, 0.55)):
            q = None
            for v, p0, half in ((x, px, hw), (z, pz, hh)):
                e = n.math('ABSOLUTE', n.math('SUBTRACT', v, p0))
                e1 = n.math('MULTIPLY', n.math('SUBTRACT', half, e), 420.0, clamp=True)
                if half > 0.006:
                    e1 = n.math('MULTIPLY', e1, n.math('MULTIPLY_ADD', n.math('SUBTRACT', e, 0.0010), 420.0, 0.25, clamp=True))
                q = e1 if q is None else n.math('MULTIPLY', q, e1)
            q = n.math('MULTIPLY', q, k)
            win = q if win is None else n.math('ADD', win, q)
        n.to('Base Color', col)
        n.to('Emission Color', n.mix(n.math('MULTIPLY', win, 1.0, clamp=True), col, '#FFF6E4'))
        n.to('Emission Strength', n.math('ADD', n.math('MULTIPLY_ADD', low, 0.22, 0.16), n.math('MULTIPLY', win, 1.5)))
        return m
    slit, wide = iris('noya_iris', 0.031, 0.056), iris('noya_iris_wide', 0.046, 0.056)

    def eyes(key, high, tilt, im, thick=0.013):
        g = visage(key, high, tilt, thick)
        for i, s in enumerate((-1, 1)):
            n = En[i]
            e = L.ball(f'noya_{key}_eye{s}', ER, im, g, tuple(Ec[i]), seg=96, rings=64)
            e.rotation_euler = (-math.asin(n.z) * 0.75 - math.radians(3), 0, math.atan2(n.x, -n.y) * 0.72)
    eyes('chic', 0.22, 3, slit)
    eyes('alert', 0.68, 1, wide)
    # 감은 눈: 이마에서 이어진 둥근 눈두덩 위에 아래로 굽은 금 하나(정본 졸림 표정)
    g = visage('sleep', -3.0, 0, 0.006)
    crease = L.mat('noya_crease', '#0D0B18', rough=0.9)
    for i, s in enumerate((-1, 1)):
        c, n = Vector(Ec[i]), En[i]
        up = (Vector((0, 0, 1)) - n * n.z).normalized()
        side = up.cross(n)
        pts = []
        for t in np.linspace(-1, 1, 15):
            a, b = 0.62 * RV * 1.25 * t, (-0.42 + 0.34 * t * t) * RV
            q = n * math.sqrt(max(1e-6, (ER + 0.012) ** 2 - a * a - b * b)) + side * a + up * b
            pts.append(c + q)
        L.tube(f'noya_sleep_line{s}', pts, 0.0080, crease, g, radii=[0.35 + 0.65 * math.sin(math.pi * (0.08 + 0.84 * k / 14)) for k in range(15)])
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
    skin = L.fleecy('moru_wool', '#DCD5E2', '#E6E0EA', '#CFC7D8', 6, through=0.0, lift=0.05)
    hair = L.fleecy('moru_hair', '#F3EFF2', '#FBF9FA', '#E8E2EB', 9, through=0.24, lift=0.055, deep='#988CAE')
    long = L.fleecy('moru_long', '#F6F3F5', '#FCFBFC', '#ECE6EE', 9, through=0.22, lift=0.065, deep='#988CAE')
    lock = L.fleecy('moru_lock', '#F8F5F6', '#FDFCFC', '#EFEAF1', 9, through=0.20, lift=0.070, deep='#A599B9')
    paw = L.fleecy('moru_paw', '#F4F0F4', '#FBF9FB', '#EAE4ED', 12, through=0.20, lift=0.062, deep='#8E82A4')
    body = L.clay('moru_torso', [
        ('ball', (0, 0.04, 0.27), (0.680, 0.575, 0.40)),
        ('ball', (0, 0.03, 0.52), (0.610, 0.520, 0.44)),
        ('ball', (0, 0.02, 0.84), (0.490, 0.430, 0.40)),
    ], 0.018, 14, skin, f.body, lump=0.012, lump_scale=3)
    for v in body.data.vertices:
        v.co.z = max(0.0, v.co.z)

    def down(p, n):
        return np.stack([p[:, 0] * 0.35, p[:, 1] * 0.35, np.full(len(p), -1.0)], 1) * 1.5
    b1 = L.clumps(body, int(120000 * HAIR), 0.108, 0.00080, long, down, guides=3300, pull=0.42, lift=0.22, wave=0.13, turns=2.0, seed=61, steps=12, name='fleece')
    b2 = L.fur(body, int(42000 * HAIR), 0.045, 0.0006, hair, lift=0.5, curl=1.2, flow=down, seed=62, name='under')
    b3 = L.fur(body, int(8000 * HAIR), 0.080, 0.00040, hair, lift=0.8, curl=2.2, flow=down, seed=63, steps=10, name='fly')
    f.add_soft(body, b1, b2, b3)
    # 발: 털이 짧은 둥근 덩어리 둘
    for s in (-1, 1):
        ft = L.clay(f'moru_foot{s}', [('ball', (s * 0.285, -0.455, 0.135), (0.232, 0.250, 0.137))], 0.014, 4, skin, f.body)

        def over(p, n):
            return np.stack([p[:, 0] * 0.4 - s * 0.1, np.full(len(p), -0.6), -p[:, 2] * 0.6 - 0.2], 1) * 1.3
        L.fur(ft, int(78000 * HAIR), 0.038, 0.00064, paw, lift=0.26, curl=0.8, flow=over, seed=64 + s, name='lay')
        L.fur(ft, int(5200 * HAIR), 0.036, 0.00040, paw, lift=0.8, curl=1.6, flow=over, seed=66 + s, steps=9, name='fly')
    # 머리: 몸통과 이어지는 큰 덩어리. 앞머리, 눈과 함께 숙이고 기운다
    f.head = L.empty('moru_head', (0, -0.02, 0.93), f.body)
    f.head_rest = (math.radians(2), math.radians(-6), 0)
    f.head.rotation_euler = f.head_rest
    hc, hr = np.array((0.0, 0.0, 0.045)), np.array((0.400, 0.385, 0.445))
    skull = L.clay('moru_skull', [('ball', tuple(hc), tuple(hr)), ('ball', (0, 0.0, -0.10), (0.440, 0.395, 0.33))], 0.016, 8, skin, f.head)
    EX, EZ, ER = 0.150, 0.050, 0.122
    EY = -0.372
    Ec = [np.array((s * EX, EY, EZ)) for s in (-1, 1)]

    def keep(p):
        far = np.min([np.linalg.norm(p - e, axis=1) for e in Ec], axis=0) > ER * 1.17
        above = np.max([(np.abs(p[:, 0] - e[0]) < ER * 1.12) & (p[:, 2] > e[2]) & (p[:, 1] < -0.15) for e in Ec], axis=0)
        return far & ~above

    def face(p, n):
        return np.stack([p[:, 0] * 1.4, np.full(len(p), 0.0), np.full(len(p), -0.8)], 1) * 1.3
    L.fur(skull, int(96000 * HAIR), 0.044, 0.00058, paw, lift=0.26, curl=0.9, flow=face, seed=68, keep=lambda p: keep(p) & (p[:, 2] < 0.30), name='lay')
    f.parts['bangs'] = bangs(skull, hc, hr, lock, Ec, ER)
    # 유리 눈: 연보라 알에 보라색 눈동자. 알을 굴려 곁눈질한다
    m, n = L.new_mat('moru_eye', '#D9CDF4', rough=0.20, spec=0.35, coat=0.35, coat_rough=0.20, ior=1.5)
    if n:
        sep = n.node('ShaderNodeSeparateXYZ')
        n.link(n.coord('Object'), L.sock(sep, 'Vector'))
        x, y, z = (L.sock(sep, k, True) for k in 'XYZ')
        d = n.math('SQRT', n.math('ADD', n.math('POWER', n.math('DIVIDE', x, 0.088), 2.0), n.math('POWER', n.math('DIVIDE', z, 0.098), 2.0)))
        frt = n.math('LESS_THAN', y, 0.0)
        pup = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, n.math('MULTIPLY', n.math('SUBTRACT', d, 0.88), 6.5, clamp=True), clamp=True), frt)
        low = n.math('MULTIPLY_ADD', z, 4.6, 0.46, clamp=True)
        base = n.mix(low, '#EBE2FC', '#BBA8E4')              # 알은 위가 짙고 아래로 빛이 고인다
        dark = n.mix(n.math('MULTIPLY_ADD', z, -7.0, 0.42, clamp=True), '#250C42', '#6A3C9C')
        col = n.mix(pup, base, dark)
        g = glint(n, [(0.02, 0.12, 0.25, 0.27, 1.0), (0.27, 0.03, 0.10, 0.11, 0.45)])
        n.to('Base Color', col)
        n.to('Emission Color', n.mix(n.math('MULTIPLY', g, 1.0, clamp=True), col, '#FFFFFF'))
        n.to('Emission Strength', n.math('MULTIPLY_ADD', g, 1.7, 0.10))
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
        for key, ln, r0, r1, sd in (('up', f.L1, 0.150, 0.130, 72), ('lo', f.L2, 0.130, 0.118, 74)):
            piv = L.empty(f'moru_{key}{s}', (0, 0, 0), f.body)
            toe = [('ball', (0, 0, -ln + 0.004), (0.156, 0.148, 0.160))] if key == 'lo' else []      # 손목은 가늘고 앞발은 둥글다
            a = L.clay(f'moru_{key}{s}_m', [('chain', [(0, 0, 0), (0, 0, -ln * 0.5), (0, 0, -ln)], [r0, (r0 + r1) / 2 * 0.985, r1])] + toe, 0.013, 4, skin, piv)

            def run(p, n):
                return np.stack([np.zeros(len(p)), np.zeros(len(p)), np.full(len(p), -1.0)], 1) * 1.2
            L.fur(a, int(78000 * HAIR), 0.040, 0.00064, paw, lift=0.26, curl=0.8, flow=run, seed=sd + s, name='lay')
            L.fur(a, int(5200 * HAIR), 0.040, 0.00040, paw, lift=0.8, curl=1.6, flow=run, seed=sd + 8 + s, steps=9, name='fly')
            f.parts[f'{key}{s}'] = piv
    f.sh = {s: Vector((s * 0.405, -0.090, 0.885)) for s in (-1, 1)}

    def reach(s, to, pole=None):
        """두 마디 팔을 접어 손 한가운데를 to(몸 좌표)에 놓는다."""
        S, T = f.sh[s], Vector(to)
        d = T - S
        ln = min(d.length, (f.L1 + f.L2) * 0.985)
        d = d.normalized()
        pole = Vector(pole or (s * 1.0, -0.22, -0.95))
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
        reach(s, (s * 0.152, -0.560, 0.755))

    # 접힌 자리의 그늘: 흰 털은 빛이 속까지 돌아 팔과 앞발이 맞닿아도 저절로 어두워지지 않는다. 자세를 잡을 때마다 털에 칠한다
    fuzz = []
    for h in f.root.children_recursive:
        if h.type != 'CURVES' or h.name not in L.ROOT:
            continue
        p, nn, steps = L.ROOT[h.name]
        at = h.data.attributes.get('shade')
        if at:
            base = np.empty(len(p) * steps, np.float32)
            at.data.foreach_get('value', base)
            base = base.reshape(-1, steps)
        else:
            base = np.repeat((0.74 + 0.26 * np.linspace(0, 1, steps) ** 0.7)[None, :], len(p), 0).astype(np.float32)
            at = h.data.attributes.new('shade', 'FLOAT', 'POINT')
            at.data.foreach_set('value', base.ravel())
        part = next((f'{k}{s}' for s in (-1, 1) for k in ('up', 'lo') if h.name.startswith(f'moru_{k}{s}_')), 'foot' if 'foot' in h.name else 'body')
        fuzz.append((h, part, p.astype(np.float64), nn.astype(np.float64), base))

    def crease(k=0.80, reachd=0.17):
        L.bpy.context.view_layer.update()
        inv = f.body.matrix_world.inverted()
        caps = []
        for s in (-1, 1):
            for key, ln, r in (('up', f.L1, 0.142), ('lo', f.L2, 0.140)):
                M = inv @ f.parts[f'{key}{s}'].matrix_world
                caps.append((f'{key}{s}', np.array(M @ Vector((0, 0, 0))), np.array(M @ Vector((0, 0, -ln))), r))
            c = np.array((s * 0.285, -0.455, 0.135))
            caps.append(('foot', c - (0.08, 0, 0), c + (0.08, 0, 0), 0.150))
        H = inv @ f.head.matrix_world
        lumps = [((0, 0.03, 0.52), (0.610, 0.520, 0.44)), ((0, 0.02, 0.84), (0.490, 0.430, 0.40)), (tuple(H @ Vector((0, 0, -0.03))), (0.425, 0.390, 0.40))]
        for h, part, p, nn, base in fuzz:
            M = np.array(inv @ h.matrix_world)
            q, d = p @ M[:3, :3].T + M[:3, 3], nn @ M[:3, :3].T
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            lit = np.ones(len(q))
            for name, a, b, r in caps:
                if name == part:
                    continue
                ab = b - a
                t = np.clip(((q - a) @ ab) / (ab @ ab), 0, 1)
                v = a + t[:, None] * ab - q
                dist = np.linalg.norm(v, axis=1) + 1e-9
                face = np.clip((v * d).sum(1) / dist, 0, 1)
                lit *= 1 - k * np.clip(1 - (dist - r) / reachd, 0, 1) ** 1.6 * face ** 0.8
            if part[:2] in ('up', 'lo', 'fo'):
                for c, r in lumps:
                    v = (q - np.array(c)) / np.array(r)
                    m = np.linalg.norm(v, axis=1)
                    g = v / np.array(r)
                    g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9
                    face = np.clip(0.25 - (g * d).sum(1), 0, 1)
                    lit *= 1 - k * np.clip(1 - (m - 1) * min(r) / reachd, 0, 1) ** 1.6 * np.minimum(1, face)
            h.data.attributes['shade'].data.foreach_set('value', (base * lit[:, None]).astype(np.float32).ravel())
            h.data.update_tag()
    f.crease = crease
    crease()
    return f


def bangs(skull, c, r, material, eyes=(), er=0.12):
    """정수리에서 사방으로 흘러내리는 물결 머리채. 머리채마다 따로 물결치고 속은 어두워 결이 갈린다. 앞은 눈을 조금 덮는 자리에서 가는 끝으로 흩어진다."""
    rng = np.random.default_rng(77)
    STEP = 44
    WL = 0.262        # 물결 하나의 길이(각)
    out, tone = [], []

    def end(th):        # 앞은 눈 위, 옆과 뒤는 더 내려와 몸의 털과 섞인다
        fr = 0.5 + 0.5 * math.cos(th - FRONT)
        return math.radians(122 - 43 * fr ** 2.2)

    def trim(pts, sh):      # 눈앞까지 내려온 가닥은 눈 위에서 끝나게 줄인다(잘린 자국 없이 끝이 그대로 가늘어진다)
        N = len(pts)
        cut = np.full(N, STEP - 1.0)
        for e in eyes:
            lim = e[2] + er * (0.52 + 0.09 * rng.normal(size=N) + 0.16 * noise.noise(Vector((float(pts[:, -1, 0].mean()) * 9, 1.7, 0.3))))
            hit = (np.abs(pts[:, :, 0] - e[0]) < er * 1.02) & (pts[:, :, 1] < e[1] + 0.05) & (pts[:, :, 2] < lim[:, None])
            cut = np.minimum(cut, np.where(hit.any(1), hit.argmax(1), STEP - 1))
        if (cut > STEP - 2).all():
            return pts, sh
        t = np.linspace(0, 1, STEP)[None, :] * cut[:, None]
        i0 = np.minimum(t.astype(int), STEP - 2)
        fr = t - i0
        row = np.arange(N)[:, None]
        return (pts[row, i0] * (1 - fr[:, :, None]) + pts[row, i0 + 1] * fr[:, :, None]).astype(np.float32), sh[row, i0] * (1 - fr) + sh[row, i0 + 1] * fr
    # 채 수, 시작하는 자리 둘, 들림 둘, 가닥, 폭, 두께, 밝기. 마지막 줄은 골을 메우는 속머리
    sets = ((34, -0.07, 0.20, 0.054, 0.088, 700, 0.0285, 0.020, 1.0), (56, 0.12, 0.52, 0.048, 0.088, 600, 0.0280, 0.019, 0.97), (80, 0.42, 0.95, 0.040, 0.082, 500, 0.0270, 0.018, 0.94),
            (130, 0.04, 1.05, 0.006, 0.044, 330, 0.054, 0.014, 0.52))
    for cnt, a0, a1, lift0, lift1, per, wu, wv_, lum in sets:
        per = int(per * HAIR)
        for k in range(cnt):
            th0 = 2 * math.pi * (k + 0.5 + (rng.random() - 0.5) * 0.8) / cnt
            side_ = 0.5 - 0.5 * math.cos(th0 - FRONT)
            s0 = a0 + (a1 - a0) * rng.random()
            s1 = end(th0) + rng.normal() * (0.055 + 0.075 * side_)
            lf = lift0 + (lift1 - lift0) * rng.random()
            amp = 0.0142 * (0.88 + 0.26 * rng.random())
            wl = WL * 1.10 * (0.95 + 0.10 * rng.random())
            ph0 = 3.6 * noise.noise(Vector((math.cos(th0) * 1.1, math.sin(th0) * 1.1, 3.1))) + rng.normal() * 0.30
            drift = 0.08 * noise.noise(Vector((math.cos(th0) * 2.5, math.sin(th0) * 2.5, 9.4)))
            lumk = lum + 0.09 * (rng.random() - 0.5)
            rr, aa = np.sqrt(rng.random(per)), rng.random(per) * 6.28      # 채의 둥근 단면
            u0, v0 = wu * rr * np.cos(aa), wv_ * rr * np.sin(aa)
            stray = np.where(rng.random(per) < 0.13, 1.1 + 1.2 * rng.random(per), 1.0)
            ln = 0.80 + 0.24 * rng.random(per)
            jp, js, ja = rng.normal(size=per) * 0.32, rng.random(per) * 6.28, 0.82 + 0.40 * rng.random(per)
            fz = 0.0018 + 0.0038 * rng.random(per) ** 2                    # 가닥마다 제멋대로 이는 잔곱슬
            deep = np.clip(0.72 + 0.48 * v0 / wv_, 0, 1) * (1 - 0.40 * np.abs(u0 / wu) ** 2.4)      # 채의 겉은 밝고 속과 옆은 어둡다
            pts, sh = np.empty((per, STEP, 3), np.float32), np.empty((per, STEP), np.float32)
            for i in range(STEP):
                q = i / (STEP - 1)
                a = s0 + (s1 - s0) * q * ln
                grow = min(1.0, q * 4.0)
                psi = ph0 + 2 * math.pi * a / wl + jp + 0.30 * math.sin(2.0 * q * math.pi + ph0 * 1.7)
                wide = 0.35 + 0.75 * min(1.0, q / 0.62)            # 정수리는 잔잔하고 끝으로 갈수록 크게 굽이친다
                side = amp * grow * wide * ja * np.sin(psi)
                rad = lf * (0.40 + 0.60 * grow) * (1 - 0.22 * q ** 4) + 0.100 * np.sin(np.minimum(a, 1.75)) ** 3 + amp * 0.26 * grow * wide * ja * np.cos(psi)
                tight = (0.55 + 0.45 * grow) * (1 - 0.66 * q ** 3) * stray
                tw = 0.7 * q
                u = (u0 * math.cos(tw) - v0 * math.sin(tw)) * tight + fz * np.sin(js + 31 * q) * grow
                v = (v0 * math.cos(tw) + u0 * math.sin(tw) * 0.6) * tight + fz * np.cos(js * 1.7 + 27 * q) * grow
                R = np.sin(a)
                lat = u + side
                th = th0 + drift * q + lat / np.maximum(0.16, R * r[0])
                x, y, z = R * np.cos(th), R * np.sin(th), np.cos(a)
                P = np.stack([c[0] + r[0] * x, c[1] + r[1] * y, c[2] + r[2] * z], 1)
                nn = np.stack([x / r[0], y / r[1], z / r[2]], 1)
                nn /= np.linalg.norm(nn, axis=1, keepdims=True)
                pts[:, i] = P + nn * (rad + v)[:, None]
                sh[:, i] = lumk * deep * (0.66 + 0.34 * min(1.0, q * 5)) * (0.90 + 0.10 * np.cos(psi - 0.5))
            if eyes and math.cos(th0 - FRONT) > 0.35:
                pts, sh = trim(pts, sh)
            out.append(pts)
            tone.append(sh)
    # 머리 둘레로 이는 보풀: 짧고 구불거리는 잔머리. 눈앞에는 두지 않는다
    fly, FS = int(6500 * HAIR), 14
    th = rng.random(fly) * 6.28
    a = np.arccos(1 - rng.random(fly) * 1.42)
    ok = ~((np.cos(th - FRONT) > 0.45) & (a > 0.92))
    th, a = th[ok], a[ok]
    fly = len(th)
    cv, wv = rng.normal(size=(fly, 3)), rng.random(fly) * 6.28
    ln = 0.035 + 0.085 * rng.random(fly) ** 2
    tn = 7 + 9 * rng.random(fly)
    pts = np.empty((fly, FS, 3), np.float32)
    x, y, z = np.sin(a) * np.cos(th), np.sin(a) * np.sin(th), np.cos(a)
    base = np.stack([c[0] + r[0] * x, c[1] + r[1] * y, c[2] + r[2] * z], 1)
    nn = np.stack([x, y, z], 1)
    tan = np.cross(nn, cv)
    tan /= np.linalg.norm(tan, axis=1, keepdims=True)
    bt = np.cross(nn, tan)
    puff = 0.050 + 0.100 * np.sin(np.minimum(a, 1.75)) ** 3      # 머리채가 부푼 만큼 바깥에서 시작한다
    for i in range(FS):
        q = i / (FS - 1)
        pts[:, i] = base + nn * (puff + ln * np.sin(q * 2.0) * 0.85)[:, None] + tan * (ln * q * 0.9)[:, None] \
            + bt * (np.sin(wv + q * tn) * ln * 0.20 * q)[:, None] + nn * (np.cos(wv + q * tn) * ln * 0.12 * q)[:, None]
    big = L.strands(skull, np.concatenate(out), 0.00092, material, rng, 'bangs', shade=np.concatenate(tone))
    L.strands(skull, pts, 0.00038, material, rng, 'stray', shade=np.full(pts.shape[:2], 0.95))
    return big


MAKE = dict(mongle=mongle, solio=solio, noya=noya, yuzu=yuzu, bito=bito, moru=moru)
