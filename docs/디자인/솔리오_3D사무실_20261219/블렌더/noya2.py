# 노야(12-25 유호님이 고르신 홈페이지의 모습): 갸우뚱한 고개, 긴 목에서 조롱박 몸으로 끊김 없이 흐르는 선, 크고 투명한 호박 유리 눈, 고운 남색 펠트
# 과녁: synk.im 엔터테인먼트의 스튜디오 사진과 정본의 돌려 본 그림. 치수는 그 그림에서 잰 점(px)에 S를 곱한 것이다.
import math
import numpy as np
import bpy
from mathutils import Vector, Matrix
import lib3d as L
import friends as FR
from sculpt import Form, spline

S = 0.00285          # 돌려 본 그림 한 점의 길이
HAIR = 1.0
COATED = 'near'        # 털의 굵기를 어느 거리에 맞추나. 멀리서 보는 작은 모형 사무실은 'far'(office.py --mini)
LEAN = dict(roll=-18.0, turn=-16.0, nod=0.0)          # 고개의 기본: 왼쪽으로 갸우뚱, 왼쪽을 보고, 조금 숙인다
SIDE = 1          # 크림색 꼬리 끝이 오는 쪽. 1은 (보는 사람의) 오른쪽, -1은 왼쪽
GAZE = (0.10, -1.0, 0.06)          # 눈동자가 보는 쪽(몸 좌표)


BEND = 0.0          # 몸이 옆으로 기댄 정도(높이에 곱한다)
TOWARD = Matrix.Identity(3)          # 고개와 눈길을 통째로 카메라 쪽으로 돌리는 값(앱에서만)
IRIS = (1.0, 1.0, 1.0)          # 홍채에 곱하는 색
GLINT = 0.46          # 유리알에 비친 창의 세기


def tint(h, k):
    """색을 빛의 세기로 풀어 곱한 뒤 다시 적는다."""
    v = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    v = [(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) * q for c, q in zip(v, k)]
    v = [12.92 * c if c <= 0.0031308 else 1.055 * min(c, 1.0) ** (1 / 2.4) - 0.055 for c in v]
    return '#%02X%02X%02X' % tuple(round(max(0, min(1, c)) * 255) for c in v)


def for_app(up=16.5, to=13.0, tall=1.01, back=0.026, side=5.0):
    """앱은 위에서 22도쯤 내려다보고 햇빛이 노랗다. 홈페이지 사진의 얼굴이 같은 각으로 보이게 고개를 들고, 눌려 보이는 만큼 키를 늘이고, 햇빛에 보랏빛으로 뜨지 않게 남색을 더 푸르고 깊게 한다."""
    global TOWARD, TALL, SIDE, SUNK, WELL, IRIS, GLINT, SHEEN, BEND
    TOWARD = Matrix.Rotation(math.radians(to), 3, 'Z') @ Matrix.Rotation(math.radians(-up), 3, 'X') @ Matrix.Rotation(math.radians(-side), 3, 'Y')
    BEND = -math.tan(math.radians(side))
    TALL, SIDE, SUNK, WELL, IRIS, GLINT = tall, 1, 1.45, 0.92, (0.54, 0.400, 0.165), 0.26
    HEAD.z *= TALL
    HEAD.y += back
    PIVOT.z *= TALL
    HEAD.x += BEND * HEAD.z
    PIVOT.x += BEND * PIVOT.z
    k = (0.73, 0.81, 0.96)
    for a in FELT:
        FELT[a] = tint(FELT[a], k)
    SHEEN = (SHEEN[0], '#A6AEE8', SHEEN[2])
    LAYERS.update(lay=(0.0078, 0.00047, 0.095, 0.05, 720000), lint=(0.0095, 0.00035, 0.095, 0.06, 22000), fly=(0.0039, 0.00030, 0.60, 0.08, 320000))


def smax(a, b, k):
    q = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + q ** 3 * k / 6


LIDK = (1.06, 1.0, 1.13)          # 눈꺼풀이 옆과 위로 눌린 정도(크면 납작하다)


def st(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# ── 몸통: 높이마다 (높이, 가운데 x, 반폭, 가운데 깊이, 반깊이). 높이만 길이이고 나머지는 점(px)이다. 스튜디오 사진과 돌려 본 옆모습에서 쟀다
ROWS = [(-0.040, 0, 56, 0, 56), (0.0, 0, 78, 0, 78), (0.025, 0, 89, 0, 89), (0.050, 0, 96, 0, 96.5), (0.080, 0, 101, 0, 102), (0.110, 0, 104, 0, 105.5), (0.140, 0, 106, 0, 108), (0.1709, 0, 107.4, 0, 109.6), (0.1966, 0, 108.7, 0, 111),
        (0.2222, 0, 109.6, 0, 112), (0.2479, 0, 109.9, 0, 112.3), (0.2736, 0.3, 109.3, 0.2, 111.7), (0.2993, 0.9, 108.2, 0.4, 110.3), (0.3249, 1.8, 106.4, 0.7, 108.2), (0.3506, 2.6, 103.8, 1.0, 105.3), (0.3763, 3.6, 100.6, 1.5, 101.7),
        (0.4020, 4.6, 96.8, 2.1, 97.4), (0.4276, 5.6, 92.5, 2.8, 92.6), (0.4533, 6.7, 87.8, 3.5, 87.4), (0.4790, 7.8, 82.9, 4.3, 82.0), (0.5047, 8.8, 78.1, 5.0, 76.8), (0.5303, 9.7, 73.6, 5.7, 72.0), (0.5560, 10.4, 69.4, 6.3, 67.6),
        (0.5817, 10.9, 65.8, 6.8, 63.8), (0.6074, 11.1, 62.7, 7.1, 60.6), (0.6330, 11.1, 60.1, 7.1, 58.0), (0.6587, 10.8, 58.0, 6.9, 56.0), (0.6844, 10.0, 56.6, 6.5, 54.8), (0.7100, 8.5, 55.5, 6.0, 54.0), (0.7358, 6.9, 55.0, 5.5, 53.5),
        (0.7615, 6.0, 54.0, 5.0, 53.0), (0.7872, 6.0, 53.0, 4.0, 52.0), (0.8130, 7.0, 51.5, 3.0, 50.0), (0.8386, 8.0, 49.0, 1.0, 47.0), (0.8640, 8.0, 44.0, -2.0, 42.0), (0.8900, 6.0, 36.0, -5.0, 34.0), (0.9150, 4.0, 24.0, -8.0, 22.0)]
TALL = 1.0          # 위에서 내려다보는 앱에서는 키가 눌려 보이니 그만큼 늘인다
HEAD = Vector((-0.044, -0.050, 0.8935))          # 머리 가운데
PIVOT = Vector((0.012, 0.012, 0.715))          # 고개가 도는 자리(목 위)
AX, FRONT, BACK, UPZ, DNZ = 0.2253, 0.2209, 0.2170, 0.1900, 0.1950          # 머리의 반폭, 앞, 뒤, 위, 아래
EYE, BALL, OPEN = (0.0980, -0.1360, 0.0010), 0.0715, 0.0668          # 눈알의 자리(머리 좌표), 반지름, 드러나는 반지름
LID = 0.0230          # 눈꺼풀의 두께
SHUT = dict(chic=(5.0, 13.0, 0.0090), alert=None, sleep=(-40.0, 4.0, -0.036))          # 눈꺼풀이 자르는 면: 앞으로 들린 각, 콧등 쪽으로 기운 각, 눈 가운데에서 잰 높이


def lean():
    r = [math.radians(LEAN[k]) for k in ('roll', 'turn', 'nod')]
    return TOWARD @ Matrix.Rotation(r[0], 3, 'Y') @ Matrix.Rotation(r[1], 3, 'Z') @ Matrix.Rotation(r[2], 3, 'X')


def torso_field():
    q = np.array(ROWS, float)
    q = np.c_[q[:, 0] * TALL, q[:, 1] * S + BEND * np.maximum(q[:, 0] * TALL, 0), q[:, 3] * S, q[:, 2] * S, q[:, 4] * S]
    p = spline(q, 400)
    z = np.maximum.accumulate(p[:, 0]) + np.arange(len(p)) * 1e-7
    slope = np.gradient((p[:, 3] + p[:, 4]) / 2, z)

    def fn(X, Y, Z):
        at = lambda k: np.interp(Z, z, p[:, k])
        a, b = at(3), at(4)
        r = np.sqrt(((X - at(1)) / a) ** 2 + ((Y - at(2)) / b) ** 2)
        d = (r - 1) * (a + b) / 2 / np.sqrt(1 + np.interp(Z, z, slope) ** 2)
        over = np.maximum(z[0] - Z, Z - z[-1])
        return np.where(over > 0, np.sqrt(np.maximum(d, 0) ** 2 + over ** 2), d).astype(np.float32)
    return fn


def in_head(M, c=None):
    I, c = np.array(M.transposed()), HEAD if c is None else c

    def at(X, Y, Z):
        p = (X - c.x, Y - c.y, Z - c.z)
        return tuple(I[i][0] * p[0] + I[i][1] * p[1] + I[i][2] * p[2] for i in range(3))
    return at


def skull(x, y, z, e=2.10):
    q = (np.abs(x / AX) ** e + np.abs(np.where(y < 0, y / FRONT, y / BACK)) ** e + np.abs(np.where(z > 0, z / UPZ, z / DNZ)) ** e) ** (1 / e) + 1e-6
    r = np.sqrt(x * x + y * y + z * z)
    return ((q - 1) / q * r * 0.95).astype(np.float32)


EAR = dict(base=(0.128, 0.004, 0.090), out=13.0, turn=16.0, tip=4.0, high=0.212, root=0.090, round=0.0165)
EARW = ((0.0, 0.0), (0.006, 0.0165), (0.0256, 0.0345), (0.051, 0.0510), (0.077, 0.0645), (0.102, 0.0755), (0.128, 0.0848), (0.153, 0.0930), (0.180, 0.0990), (0.212, 0.1030))          # 끝에서 내려온 길이, 반폭


def ear(s):
    """끝이 둥근 큰 세모꼴. 앞이 우묵하고 가장자리는 도톰하게 말려 있다."""
    b = Vector((s * EAR['base'][0], *EAR['base'][1:]))
    M = Matrix.Rotation(math.radians(s * EAR['out']), 3, 'Y') @ Matrix.Rotation(math.radians(s * EAR['turn']), 3, 'Z') @ Matrix.Rotation(math.radians(EAR['tip']), 3, 'X')
    I = np.array(M.transposed())
    Hh, root, R = EAR['high'] - EAR['round'], EAR['root'], EAR['round']
    ww = np.array(EARW)

    def fn(X, Y, Z):
        px, py, pz = X - b.x, Y - b.y, Z - b.z
        x = (I[0][0] * px + I[0][1] * py + I[0][2] * pz) * s          # 바깥이 +
        y = I[1][0] * px + I[1][1] * py + I[1][2] * pz
        z = I[2][0] * px + I[2][1] * py + I[2][2] * pz
        u = np.clip(z / Hh, 0.0, 1.0)
        w = np.maximum(np.interp(Hh - z + R * 0.55, ww[:, 0], ww[:, 1]) - R, 0) * np.sqrt(np.clip(1 - (np.minimum(z, 0) / root) ** 2, 0.0, 1.0)) + 1e-4          # 옆선이 조금 불룩한 세모
        cx = 0.012 * u
        e = np.clip((x - cx) / w, -1, 1)
        arc = np.sqrt(np.clip(1 - e * e, 0, 1))
        back = (0.050 * (1 - u) ** 0.8 + 0.001) * arc
        bowl = 0.056 * st((z + 0.010) / 0.095) * (1 - u) ** 0.60 * np.clip(1 - (e / 0.90) ** 2, 0, 1) ** 1.4          # 우묵한 안쪽
        front = -(0.034 * (1 - u) ** 0.8 + 0.001) * arc + bowl
        front = np.minimum(front, back - 0.003)
        d = smax((front - y) * 0.82, (y - back) * 0.82, 0.010)
        d = smax(d, (np.abs(x - cx) - w) * 0.88, 0.008)
        over = np.maximum(z - Hh, 0) + np.maximum(-root - z, 0)
        return (np.where(over > 0, np.sqrt(np.maximum(d, 0) ** 2 + over * over), d) - R).astype(np.float32)
    return fn


class Socket:
    """눈 하나의 자리: 눈알, 눈꺼풀이 자르는 면, 드러나는 둥근 구멍. 모두 머리 좌표."""

    def __init__(self, s, key):
        self.s, self.E = s, Vector((s * EYE[0], EYE[1], EYE[2]))
        self.A = Vector((s * 0.26, -0.95, -0.03)).normalized()
        self.n, self.up = None, 0.0
        if SHUT[key]:
            self.up = SHUT[key][2]
            f, k = (math.radians(v) for v in SHUT[key][:2])
            u, v = Vector((math.cos(k), 0, s * math.sin(k))), Vector((0, -math.cos(f), math.sin(f)))
            self.n = v.cross(u).normalized()

    def part(self, x, y, z):
        q = (x - self.E.x, y - self.E.y, z - self.E.z)
        t = q[0] * self.A.x + q[1] * self.A.y + q[2] * self.A.z
        r = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2)
        side = np.sqrt(np.maximum(r * r - t * t, 0))
        above = None if self.n is None else q[0] * self.n.x + q[1] * self.n.y + q[2] * self.n.z - self.up
        return r, t, side, above

    def dome(self, x, y, z):
        """눈꺼풀 겉면까지의 거리(납작한 알 모양)."""
        q = np.sqrt(((x - self.E.x) * LIDK[0]) ** 2 + ((y - self.E.y) * LIDK[1]) ** 2 + ((z - self.E.z) * LIDK[2]) ** 2)
        return (q - (BALL + LID)) * 0.86

    def lid(self, x, y, z):
        r, _, _, above = self.part(x, y, z)
        return smax(np.minimum(self.dome(x, y, z), r - (BALL + 0.0085)), -above, 0.010).astype(np.float32)          # 아무리 눌려도 눈알은 덮는다

    def hole(self, x, y, z):
        r, t, side, above = self.part(x, y, z)
        d = smax(side - OPEN, -t, 0.004)
        if above is not None:
            d = smax(d, above, 0.004)
        return np.minimum(d, r - (BALL + 0.0014)).astype(np.float32)

    def bare(self, p, pad=0.0008):
        """털이 나면 안 되는 자리인가."""
        r, t, side, above = self.part(p[:, 0], p[:, 1], p[:, 2])
        hit = (side < OPEN + pad) & (t > 0)
        if above is not None:
            hit &= above < pad
        return hit | (r < BALL + 0.0018)

    def rim(self, p):
        """드러난 구멍의 가장자리까지의 거리."""
        r, t, side, above = self.part(p[:, 0], p[:, 1], p[:, 2])
        d = side - OPEN
        if above is not None:
            d = np.maximum(d, above)
        return np.where(t > 0, d, 9.0)


COVER = (0.0010, 0.050)          # 눈알을 덮은 살의 두께와 얼굴로 번지는 폭
CHEEK = ((0.112, -0.108, -0.050), (0.066, 0.068, 0.046), 0.050)          # 눈 아래 바깥쪽 볼(자리, 크기, 번지는 폭). 눈 밑에 골이 져 부어 보이지 않게 메운다


def head_on(F, M, c, k=0.020):
    """머리통, 주둥이, 귀, 눈두덩을 한 덩어리로 얹는다."""
    at = in_head(M, c)

    def put(fn, q, r, k):
        w = c + M @ Vector(q)
        F.field(lambda X, Y, Z: fn(*at(X, Y, Z)), w - Vector((r, r, r)), w + Vector((r, r, r)), k=k)
    put(skull, (0, 0, 0), 0.30, k)
    put(lambda x, y, z: (np.sqrt((x / 0.072) ** 2 + ((y + 0.150) / 0.062) ** 2 + ((z + 0.070) / 0.046) ** 2) - 1) * 0.050, (0, -0.150, -0.070), 0.17, 0.070)          # 주둥이: 살짝만 도톰하다
    for s in (-1, 1):
        put(ear(s), (s * 0.19, 0, 0.17), 0.24, 0.034)
        put(lambda x, y, z, s=s: np.sqrt((x - s * EYE[0]) ** 2 + (y - EYE[1]) ** 2 + (z - EYE[2]) ** 2) - (BALL + COVER[0]), (s * EYE[0], EYE[1], EYE[2]), 0.13, COVER[1])
        if CHEEK:
            (cx, cy, cz), (rx, ry, rz), ck = CHEEK
            put(lambda x, y, z, s=s: (np.sqrt(((x - s * cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2) - 1) * min(rx, ry, rz), (s * cx, cy, cz), 0.17, ck)
    return F


def base_form(h):
    F = Form((-0.42, -0.42, -0.03), (0.42, 0.42, 1.42), h)
    F.field(torso_field(), (-0.42, -0.42, -0.03), (0.42, 0.42, 1.10))
    return head_on(F, lean(), HEAD)


FOLD = (0.0040, 0.0080)          # 눈꺼풀 위로 접힌 금의 반폭과 깊이


def crease(F, B, o, at, c):
    """도톰한 눈꺼풀과 이마 사이에 접힌 금. 눈두덩이 얼굴에서 또렷이 갈라져 졸린 듯 시크한 눈이 된다."""
    m = 0.125
    s, X, Y, Z = F.box(c - Vector((m, m, m)), c + Vector((m, m, m)))
    q = at(X, Y, Z)
    r, t, side, above = o.part(*q)
    w, deep = FOLD
    ring = np.abs(o.dome(*q) - w * 0.72) - w
    ends = 0.030 - above          # 눈초리 쪽 끝은 옅게 사라진다
    d = np.maximum(np.maximum(ring, -(B.d[s] + deep * np.clip(1 - np.maximum(ends, 0) / 0.030, 0.0, 1.0))), -above)
    d = np.maximum(d, BALL + 0.0070 - r)          # 눈알까지는 파이지 않는다
    F._put(s, d.astype(np.float32), 0.006, True)


def cat_form(B, key):
    F = B.fork()
    if key == 'sleep':          # 감은 눈: 눈두덩은 매끈하게 두고 금 하나만 긋는다(slit)
        F.soften(1)
        return F
    M, at = lean(), in_head(lean())

    def put(fn, c, r, k=0.0, cut=False):
        w = HEAD + M @ Vector(c)
        F.field(lambda X, Y, Z: fn(*at(X, Y, Z)), w - Vector((r, r, r)), w + Vector((r, r, r)), k=k, cut=cut)
    for s in (-1, 1):
        o = Socket(s, key)
        if o.n is not None:
            put(o.lid, tuple(o.E), 0.125, k=0.007)
            crease(F, B, o, at, HEAD + M @ o.E)
        put(o.hole, tuple(o.E), 0.125, k=0.006, cut=True)
    F.soften(1)
    return F


# ── 꼬리: 뒤에서 나와 몸을 감고 앞을 지나, 크림색 끝이 옆에서 말려 올라간다(SIDE가 1이면 오른쪽 끝)
LOOP = [(0.10, 0.205, 0.075, 0.050), (0.02, 0.292, 0.064, 0.0600), (-0.13, 0.290, 0.062, 0.0625), (-0.262, 0.212, 0.062, 0.0630), (-0.338, 0.085, 0.062, 0.0630), (-0.345, -0.065, 0.062, 0.0630), (-0.285, -0.215, 0.062, 0.0630),
        (-0.170, -0.320, 0.062, 0.0630), (-0.020, -0.366, 0.062, 0.0630), (0.130, -0.356, 0.062, 0.0635)]
CURL = [(0.262, -0.316, 0.064, 0.0650), (0.385, -0.272, 0.068, 0.0680), (0.488, -0.222, 0.098, 0.0695), (0.544, -0.182, 0.158, 0.0665), (0.534, -0.157, 0.224, 0.0585), (0.478, -0.143, 0.257, 0.0480), (0.428, -0.140, 0.240, 0.0350)]
STICK = (0.500, -0.146, 0.185)          # 팻말 막대가 꽂힌 자리(SIDE가 1일 때)
CREAM = 0.400          # 끝에서 이만큼이 크림색
TIP = 1.0 - CREAM


def rest():
    return [(SIDE * x, y, z, r) for x, y, z, r in LOOP + CURL]


def along_tail(pts, n=260):
    """꼬리의 가운데 선과, 줄마다 1에서 끝까지 남은 길이를 뺀 값."""
    q = spline(pts, n)
    step = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(q[:, :3], axis=0), axis=1))]
    return q, 1.0 - (step[-1] - step)


def nearest(p, q):
    return np.concatenate([np.linalg.norm(c[:, None] - q[None, :, :3], axis=2).argmin(1) for c in np.array_split(p, 40)])


def reach(p, q, k):
    """꼬리를 따라 잰 자리를 끊김 없이. 가까운 마디의 값만 쓰면 휠 때 마디마다 계단 같은 잔주름이 진다."""
    i, t = nearest(p, q), np.gradient(q[:, :3], axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    h = np.abs(np.gradient(k))[i]
    return k[i] + np.clip(((p - q[i, :3]) * t[i]).sum(1), -h, h)


# ── 펠트: 고운 속결 위에 짧고 곱슬한 양모 올
FELT = dict(base='#2F2745', dark='#1B162C', light='#453B64', hair='#433960', hair_dark='#2A2340', hair_light='#5F5583', lint='#7F759F')


SHEEN = (1.0, '#B5A9E0', 0.36)          # 옆에서 드는 빛에 솜털이 라벤더빛으로 뜬다


def far():
    return COATED == 'far'


def seen():
    """점 하나가 덮는 크기. 큰 사무실을 1로 보고, 멀리서 보는 작은 사무실에서는 그만큼 털을 키운다."""
    return 1.7 if far() else 1.0


LIP = 0.45          # 눈구멍 가장자리를 어둡게 누르는 정도


def felt():
    m, n = L.new_mat('noya_felt', FELT['base'], rough=0.95, spec=0.12, sheen=SHEEN[0], sheen_tint=SHEEN[1], sheen_rough=SHEEN[2])
    if n is not None:
        at = n.node('ShaderNodeAttribute')
        at.attribute_name = 'lip'
        lip = L.sock(at, 'Fac', True)          # 눈구멍의 가장자리. 비스듬한 모서리에 솜털빛이 떠 눈에 흰 테가 둘리지 않게 한다
        n.to('Base Color', n.mix(n.math('MULTIPLY', lip, LIP), feltcolor(n), '#07060C'))
        n.to('Sheen Weight', n.math('MULTIPLY', n.math('SUBTRACT', 1.0, lip), SHEEN[0]))
        n.to('Normal', n.bump(n.noise(n.coord('Object'), 150 / seen(), 8, 0.75, 0.5), 0.55, 0.008 * seen()))
    return m


def feltcolor(n):
    a = n.noise(n.coord('Object'), 11, 5, 0.65, 0.6)
    b = n.noise(n.coord('Object'), 120 / seen(), 4, 0.7, 1.2)
    k = n.math('ADD', n.math('MULTIPLY', a, 0.45), n.math('MULTIPLY', b, 0.55))
    return n.ramp(k, [(0.34, FELT['dark']), (0.50, FELT['base']), (0.68, FELT['light'])])


def tail_felt():
    """남색에서 크림색으로, 물감을 찍은 듯 들쭉날쭉하게 넘어간다. 'tip'은 꼬리를 따라 잰 자리."""
    m, n = L.new_mat('noya_tail', FELT['base'], rough=0.95, spec=0.12, sheen=SHEEN[0], sheen_tint=SHEEN[1], sheen_rough=SHEEN[2])
    if n is None:
        return m
    t = n.node('ShaderNodeAttribute')
    t.attribute_name = 'tip'
    r = n.noise(n.coord('Object'), 40, 3, 0.6)
    k = n.math('MULTIPLY', n.math('ADD', n.math('SUBTRACT', t.outputs['Fac'], TIP), n.math('MULTIPLY', n.math('SUBTRACT', r, 0.5), 0.060)), 50.0, clamp=True)
    c = n.ramp(n.noise(n.coord('Object'), 9, 4, 0.6), [(0.30, '#E9DCC4'), (0.5, '#F4EADA'), (0.72, '#FFF9EE')])
    n.to('Base Color', n.mix(k, feltcolor(n), c))
    n.to('Normal', n.bump(n.noise(n.coord('Object'), 150 / seen(), 8, 0.75, 0.5), 0.5, 0.008 * seen()))
    return m


def yarn():
    """양모 올: 뭉친 결마다 밝기가 갈리고, 올마다도 조금씩 다르다."""
    m, n = L.new_mat('noya_yarn', FELT['hair'], rough=0.80, spec=0.20, sheen=0.35, sheen_tint='#A7A3DE', sheen_rough=0.40)
    if n is None:
        return m
    hi = n.node('ShaderNodeHairInfo')
    k = n.math('ADD', n.math('MULTIPLY', n.noise(n.coord('Object'), 14, 4, 0.6, 0.4), 0.45), n.math('MULTIPLY', L.sock(hi, 'Random', True), 0.55))
    n.to('Base Color', n.ramp(k, [(0.25, FELT['hair_dark']), (0.55, FELT['hair']), (0.86, FELT['hair_light'])]))
    return m


def lint():
    return L.fleecy('noya_lint', FELT['lint'], '#9A90BE', '#675D88', scale=22, through=0.25, lift=0.0)


def wisp():
    return L.fleecy('noya_wisp', '#FFF8EB', '#FFFFFF', '#F3E7D2', scale=16, through=0.34, lift=0.10)


def shorten(h, k):
    """올마다 뿌리에서 k만큼으로 줄인다."""
    d = h.data
    n = L.ROOT[h.name][2]
    co = np.empty(len(d.points) * 3, np.float32)
    d.position_data.foreach_get('vector', co)
    co = co.reshape(-1, n, 3)
    d.position_data.foreach_set('vector', (co[:, :1] + (co - co[:, :1]) * k[:, None, None]).ravel().astype(np.float32))


def wool_hair(ob, count, size, material, flow, seed, name, keep=None, steps=6, jitter=0.45, scatter=0.55, scale=None):
    """잘게 굽이치는 짧은 올. size: 길이, 굵기, 들린 정도, 굽이의 크기(길이에 대한 비율)"""
    ln, rad, lift, wave = size
    rng = np.random.default_rng(seed)
    p, n = L.sample(ob, count, rng, keep)
    N = len(p)
    r = rng.normal(size=(N, 3))
    if flow is not None:
        r = r * scatter + flow(p, n)
    t = r - (r * n).sum(1, keepdims=True) * n
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    b = np.cross(n, t)
    LL = ln * (1 - jitter + 2 * jitter * rng.random(N) ** 1.6)
    if scale is not None:
        LL = LL * scale(p)
    li = lift * (0.3 + 1.4 * rng.random(N))
    bend = rng.normal(size=N) * 0.55          # 올마다 살짝 휜 정도
    a1, a2, p1, p2 = rng.normal(size=N) * wave, rng.normal(size=N) * wave * 0.6, rng.random(N) * 6.28, rng.random(N) * 6.28
    s = np.linspace(0, 1, steps)
    pts = np.empty((N, steps, 3), np.float32)
    for k, q in enumerate(s):
        side = bend * q * q * 0.5 + a1 * (np.sin(p1 + q * 5.2) - np.sin(p1)) + a2 * (np.sin(p2 + q * 10.5) - np.sin(p2))
        up = li * (q if lift > 0.4 else math.sin(q * math.pi * 0.85)) + np.abs(a2) * 0.35 * math.sin(q * math.pi)
        pts[:, k] = p - n * (0.0010 if lift < 0.4 else 0.0014) + (t * q + b * side[:, None] + n * up[:, None]) * LL[:, None]
    cu = bpy.data.hair_curves.new(f'{ob.name}_{name}')
    cu.add_curves([steps] * N)
    cu.position_data.foreach_set('vector', pts.ravel())
    w = np.tile(rad * (1 - 0.70 * s ** 2.5), N) * np.repeat(0.65 + 0.7 * rng.random(N), steps)
    at = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT')
    at.data.foreach_set('value', w.astype(np.float32))
    cu.materials.append(material)
    h = bpy.data.objects.new(f'{ob.name}_{name}', cu)
    L.link(h, ob)
    L.ROOT[h.name] = (p, n, steps)
    return h


#        길이, 굵기, 들린 정도, 굽이, 촘촘함(겉면 전체의 올 수)
LAYERS = dict(lay=(0.0130, 0.00030, 0.030, 0.10, 1000000), lint=(0.0155, 0.00034, 0.050, 0.12, 45000), fly=(0.0052, 0.00026, 0.65, 0.10, 280000))


def coat(ob, share, flow, keep=None, size=None, seed=61, name='coat'):
    """겉면을 덮는 양모 올. share는 LAYERS의 올 수에 곱하는 값, size(뿌리 자리)는 올마다의 길이 배율."""
    if HAIR <= 0:
        return []
    z, out = seen(), []
    for i, (nm, (ln, r, lift, wave, cnt)) in enumerate(LAYERS.items()):
        out.append(wool_hair(ob, int(cnt * share * HAIR / z ** 1.3), (ln * z ** 0.25, r * z ** 0.75, lift, wave), lint() if nm == 'lint' else yarn(), None if nm == 'fly' else flow, seed + i, f'{name}_{nm}', keep=keep, scale=size, scatter=0.40))
    return out


def tail_mesh(name, pts, parent, fine=1.0, seed=25):
    q, k = along_tail(pts)
    F = Form((q[:, :3] - 0.10).min(0), (q[:, :3] + 0.10).max(0), 0.0062 / fine)
    F.limb(pts, n=150)
    ob = F.mesh(name, tail_felt(), parent, smooth=2, floor=0.0)
    co = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('co', co)
    ob.data.attributes.new('tip', 'FLOAT', 'POINT').data.foreach_set('value', reach(co.reshape(-1, 3), q, k).astype(np.float32))
    if HAIR <= 0:
        return [ob]
    line = q[:, :3]

    def flow(p, n):
        i = nearest(p, q)
        d = line[np.minimum(i + 3, len(q) - 1)] - line[np.maximum(i - 3, 0)]
        return d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-9) * 1.1
    rng = np.random.default_rng(seed)
    edge = lambda p: reach(p, q, k) + rng.normal(size=len(p)) * 0.016
    out = [ob, *coat(ob, 0.34, flow, keep=lambda p: edge(p) < TIP, seed=seed)]
    z = seen()
    for nm, cnt, size in (('puff', 170000, (0.0300, 0.00036, 0.11, 0.055)), ('wisp', 16000, (0.0330, 0.00026, 0.48, 0.085))):
        h = wool_hair(ob, int(cnt * HAIR / z ** 1.3), (size[0], size[1] * z ** 0.75, *size[2:]), wisp(), flow, seed + 7, nm, keep=lambda p: edge(p) > TIP - 0.004, steps=7, scatter=0.34)
        w = reach(L.ROOT[h.name][0], q, k)
        shorten(h, 0.50 + 0.50 * np.clip((w - TIP) / 0.10, 0, 1))
        out.append(h)
    for h in out[1:]:
        h.data.attributes.new('tip', 'FLOAT', 'CURVE').data.foreach_set('value', reach(L.ROOT[h.name][0], q, k).astype(np.float32))
    return out


# ── 눈: 투명한 유리알 속의 호박색 홍채
def glass():
    """그림자 빛은 그냥 지나게 해 속의 홍채가 어둡게 죽지 않는다. 가장자리로 갈수록 호박빛이 짙다."""
    m, n = L.new_mat('noya_glass', '#FFFFFF')
    if n is None:
        return m
    n.nt.nodes.remove(n.b)
    g = n.node('ShaderNodeBsdfGlass')
    lw = n.node('ShaderNodeLayerWeight')
    L.sock(lw, 'Blend').default_value = 0.5
    n.link(n.mix(n.math('MULTIPLY', n.math('POWER', L.sock(lw, 'Facing', True), 3.0), 1.15, clamp=True), '#FFFAF0', '#A9641C'), L.sock(g, 'Color'))
    for k, v in (('Roughness', 0.0), ('IOR', 1.40)):
        L.sock(g, k).default_value = v
    t = n.node('ShaderNodeBsdfTransparent')
    lp = n.node('ShaderNodeLightPath')
    pas = n.math('MAXIMUM', L.sock(lp, 'Is Shadow Ray', True), L.sock(lp, 'Is Diffuse Ray', True))
    mx = n.node('ShaderNodeMixShader')
    n.link(pas, mx.inputs[0])
    n.link(L.sock(g, 'BSDF', True), mx.inputs[1])
    n.link(L.sock(t, 'BSDF', True), mx.inputs[2])
    n.link(mx.outputs[0], L.sock(n.out, 'Surface'))
    return m


WIDE = (0.470, 0.66, 0.02)          # 놀랐을 때의 눈동자
PUPIL = (0.345, 0.66, 0.16)          # 눈동자의 반폭, 반높이, 가운데 높이(홍채 반지름을 1로)
SUNK = 1.55          # 아래로 고이는 빛의 세기
WELL = 0.0          # 햇빛을 바로 받는 앱에서 눈알 위쪽을 이만큼 깊게 가라앉힌다


def iris(wide=False):
    """유리알 속. 빛이 왼쪽 위에서 들어 오른쪽 아래에 금빛으로 고이고, 눈동자는 짙은 갈색이며 아래가 비친다. 바깥은 상아색 흰자."""
    PUPIL_ = WIDE if wide else PUPIL
    m, n = L.new_mat('noya_iris_wide' if wide else 'noya_iris', '#E0A03A', rough=0.55, spec=0.2)
    if n is None:
        return m
    at = n.node('ShaderNodeAttribute')
    at.attribute_name = 'eye'
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(at.outputs['Vector'], L.sock(sep, 'Vector'))
    x, z, r = (L.sock(sep, a, True) for a in 'XYZ')
    zz = n.math('SUBTRACT', z, PUPIL_[2])
    ang, rad = n.math('ARCTAN2', zz, x), n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', zz, zz)))
    sunk = n.math('ADD', n.math('MULTIPLY_ADD', x, 0.20, 0.50), n.math('MULTIPLY', z, -0.46), clamp=True)          # 오른쪽 아래가 1
    base = n.ramp(sunk, [(0.0, '#3E2009'), (0.22, '#6E4116'), (0.42, '#AE772C'), (0.58, '#E2A942'), (0.76, '#FBD36C'), (1.0, '#FFEFB0')])
    cmb = n.node('ShaderNodeCombineXYZ')
    n.link(n.math('MULTIPLY', ang, 7.0), L.sock(cmb, 'X'))
    n.link(n.math('MULTIPLY', rad, 2.0), L.sock(cmb, 'Y'))
    f = n.noise(L.sock(cmb, 'Vector', True), 2.6, 5, 0.62, 0.4)
    col = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', f, 0.52, clamp=True), 2.4, clamp=True), base, '#FFEDB8')
    col = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 0.48, f, clamp=True), 2.2, clamp=True), col, '#8F5414')
    rim = n.math('MULTIPLY', n.math('SUBTRACT', r, 0.84, clamp=True), 6.5, clamp=True)
    rim = n.math('MULTIPLY', rim, n.math('SUBTRACT', 1.15, sunk, clamp=True))
    col = n.mix(n.math('MULTIPLY', rim, 0.80), col, '#6E3A10')          # 홍채 테두리는 짙다
    pw, ph, _ = PUPIL_
    ez = n.math('POWER', n.math('SUBTRACT', 1.0, n.math('POWER', n.math('DIVIDE', n.math('ABSOLUTE', zz), ph), 2.0 if wide else 2.3), clamp=True), 0.50 if wide else 0.60)
    inn = n.math('SUBTRACT', n.math('MULTIPLY', ez, pw), n.math('ABSOLUTE', x))
    pup = n.math('MULTIPLY', inn, 34.0, clamp=True)
    low = n.math('MULTIPLY_ADD', zz, -1.35, 0.10, clamp=True)          # 눈동자의 아래쪽은 갈색으로 비친다
    pcol = n.mix(low, '#1A0A05', '#4A2410') if wide else n.mix(low, '#2E1208', '#8A4E26')
    pcol = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 0.10, inn, clamp=True), 5.0, clamp=True), pcol, '#6E3A1A')
    col = n.mix(pup, col, pcol)
    white = n.math('MULTIPLY', n.math('SUBTRACT', r, 1.0), 40.0, clamp=True)
    col = n.mix(white, col, n.mix(n.math('MULTIPLY_ADD', sunk, 1.6, -0.55, clamp=True), '#A08A74', '#F0B548'))          # 흰자도 아래쪽 가장자리는 금빛이 감돈다
    if IRIS != (1.0, 1.0, 1.0):
        col = n.mix(1.0, col, (*IRIS, 1.0), 'MULTIPLY')
    if WELL:
        k = n.ramp(sunk, [(p, (v, v, v, 1.0)) for p, v in ((0.0, 0.16), (0.30, 0.30), (0.50, 0.62), (0.72, 1.0), (1.0, 1.0))])
        col = n.mix(WELL, col, n.mix(1.0, col, k, 'MULTIPLY'))
    n.to('Base Color', col)
    n.to('Emission Color', col)
    lit = n.math('POWER', sunk, 1.7)
    lit = n.math('MULTIPLY', lit, n.math('SUBTRACT', 1.0, n.math('MULTIPLY', pup, 0.62)))
    lit = n.math('MULTIPLY', lit, n.math('SUBTRACT', 1.0, n.math('MULTIPLY', rim, 0.60)))
    n.to('Emission Strength', n.math('MULTIPLY', n.math('MULTIPLY', lit, n.math('SUBTRACT', 1.0, n.math('MULTIPLY', white, 0.45))), SUNK))
    return m


def shine():
    """유리알에 비친 창. 반쯤 비친다."""
    m, n = L.new_mat('noya_shine', '#FFFFFF')
    if n is None:
        return m
    n.nt.nodes.remove(n.b)
    e, t, mx = n.node('ShaderNodeEmission'), n.node('ShaderNodeBsdfTransparent'), n.node('ShaderNodeMixShader')
    L.setv(e, Color=L.lin('#FFF7EA'), Strength=1.1)
    lp = n.node('ShaderNodeLightPath')
    n.link(n.math('MULTIPLY', L.sock(lp, 'Is Camera Ray', True), GLINT), mx.inputs[0])
    n.link(L.sock(t, 'BSDF', True), mx.inputs[1])
    n.link(L.sock(e, 'Emission', True), mx.inputs[2])
    n.link(mx.outputs[0], L.sock(n.out, 'Surface'))
    return m


def window(name, parent, cx, cz, w, h, gap, lean=0.0):
    """알의 앞면에 네 칸짜리 창을 비춘다. 자리와 크기는 알의 반지름을 1로."""
    V, F, R = [], [], BALL * 1.004
    for i in (0, 1):
        for j in (0, 1):
            x0, z0 = cx - w / 2 + i * (w + gap) / 2, cz - h / 2 + j * (h + gap) / 2
            k, n = len(V), 5
            for a in range(n + 1):
                for b in range(n + 1):
                    z = z0 + (h - gap) / 2 * b / n
                    x = x0 + (w - gap) / 2 * a / n + lean * (z - cz)
                    q = max(1e-4, 1 - x * x - z * z)
                    V.append((x * R, -math.sqrt(q) * R, z * R))
            F += [(k + a * (n + 1) + b, k + (a + 1) * (n + 1) + b, k + (a + 1) * (n + 1) + b + 1, k + a * (n + 1) + b + 1) for a in range(n) for b in range(n)]
    o = L.mesh(name, V, F, shine(), parent)
    o.visible_shadow = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False
    return o


def eyeball(name, E, look, parent, s=1, wide=False):
    """유리알 하나와 그 속. look은 눈동자가 보는 쪽, s는 오른쪽 눈이면 1."""
    turn = (-Vector(look)).to_track_quat('Y', 'Z').to_matrix().to_4x4()          # 알의 -y가 look을 본다
    g = L.empty(name, E, parent)
    g.matrix_local = Matrix.Translation(Vector(E) - PIVOT) @ turn          # parent는 목 위에 놓인 고개의 빈 물체다
    L.ball(name + '_glass', BALL, glass(), g, seg=112, rings=72)
    if wide:          # 크게 뜬 눈에는 창이 왼쪽 위에 하나씩
        window(name + '_win', g, -0.32, 0.36, 0.26, 0.34, 0.040, lean=0.10)
    else:
        window(name + '_win', g, s * 0.60, 0.20, 0.27, 0.44, 0.045, lean=-s * 0.16)
        window(name + '_win2', g, -s * 0.50, 0.12, 0.12, 0.20, 0.03, lean=s * 0.10)
    Ri, d0 = BALL * 0.965, BALL * 0.46
    rd = math.sqrt(Ri * Ri - d0 * d0)
    prof = [(rd * t, -(d0 - 0.07 * BALL * (1 - t * t)), t) for t in np.linspace(0, 1, 22)]          # 살짝 우묵한 홍채 접시
    a0 = math.acos(d0 / Ri)
    prof += [(Ri * math.sin(a), -Ri * math.cos(a), 1.0 + (a - a0)) for a in np.linspace(a0, math.pi, 26)[1:-1]]
    N, V, Fc, At = 96, [], [], []
    for r, y, t in prof[1:]:
        for j in range(N):
            c, s = math.cos(2 * math.pi * j / N), math.sin(2 * math.pi * j / N)
            V.append((r * c, y, r * s))
            At.append((c * t, s * t, t))
    a, b = len(V), len(V) + 1
    V += [(0, prof[0][1], 0), (0, Ri, 0)]
    At += [(0, 0, 0), (0, 0, 3.0)]
    m = len(prof) - 1
    for i in range(m - 1):
        for j in range(N):
            Fc.append((i * N + j, i * N + (j + 1) % N, (i + 1) * N + (j + 1) % N, (i + 1) * N + j))
    Fc += [(a, (j + 1) % N, j) for j in range(N)] + [(b, (m - 1) * N + j, (m - 1) * N + (j + 1) % N) for j in range(N)]
    ob = L.mesh(name + '_iris', V, Fc, iris(wide), g)
    ob.data.attributes.new('eye', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', np.array(At, np.float32).ravel())
    bpy.context.view_layer.update()
    me = ob.data
    if me.polygons[len(Fc) - 2 * N].normal.y > 0:          # 앞(-y)을 보아야 한다
        me.flip_normals()
    return g


def slit(name, ob, M, c, parent, shift=None):
    """감은 눈: 매끈한 눈두덩에 얇은 금 하나. 가운데가 처지고 양 끝이 살짝 올라간다. 겉면에 대고 그은 선과 그 자리를 돌려준다."""
    tree, m, line = L.on_mesh(ob).bvh, L.mat('noya_crease', '#0A0814', rough=0.95), []
    for s in (-1, 1):
        E, pts = c + M @ Vector((s * EYE[0], EYE[1], EYE[2])), []
        for t in np.linspace(-1, 1, 15):
            az, el = math.radians(s * 14 + 50 * t), math.radians(-29 + 17 * t * t)
            d = M @ Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
            hit = tree.ray_cast(E + d * 0.22, -d)[0] or E + d * (BALL + 0.004)
            pts.append(hit + d * 0.0006)
        line += pts
        L.tube(f'{name}{s}', [q - (shift or Vector((0, 0, 0))) for q in pts], 0.0046, m, parent, radii=[0.30 + 0.70 * math.sin(math.pi * (0.06 + 0.88 * i / 14)) for i in range(15)])
    return np.array([a.lerp(b, k / 4) for a, b in zip(line, line[1:]) if (a - b).length < 0.05 for k in range(4)], np.float32)


def off_line(p, line, r=0.0042):
    """금이 지나는 자리에는 털이 없다."""
    return np.concatenate([np.linalg.norm(c[:, None] - line[None], axis=2).min(1) for c in np.array_split(p.astype(np.float32), 24)]) > r


def noya(parent=None, loc=(0, 0, 0), scale=1.0, fine=1.0, only=None, nap=False):
    from friends import Friend
    f = Friend('noya', 1.345, parent, loc, scale)
    M, at = lean(), in_head(lean())
    f.head = L.empty('noya_head', PIVOT, f.body)
    f.head_rest, f.head_loc = (0.0, 0.0, 0.0), f.head.location.copy()
    B = base_form(0.0044 / fine)
    skin = felt()
    keys = (only,) if only else ('chic', 'alert', 'sleep')
    nose = HEAD + M @ Vector((0, -0.236, -0.075))
    tips = [HEAD + M @ Vector((s * 0.205, 0.0, 0.290)) for s in (-1, 1)]

    def flow(p, n):
        """몸은 위에서 아래로, 얼굴은 코에서 귀와 뒤통수로."""
        w = st((p[:, 2] - (HEAD.z - 0.20)) / 0.10)[:, None]
        d = p - np.array(nose)
        d = d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6)
        dn = np.tile(np.array((0, 0, -1.0)), (len(p), 1))
        return (d * w + dn * (1 - w)) * 0.95
    first, flex = None, []
    for key in keys:
        g = f.eye(key, f.body)
        balls = L.empty(f'noya_{key}_balls', (0, 0, 0), f.head)
        ob = cat_form(B, key).mesh('noya_cat_' + key, skin, g, smooth=2, floor=0.0)
        socks = [Socket(s, key) for s in (-1, 1)]
        line = slit(f'noya_{key}_line', ob, M, HEAD, balls, PIVOT) if key == 'sleep' else None

        def loc_(p):
            return np.stack(at(p[:, 0], p[:, 1], p[:, 2]), 1)

        def around(q):
            return np.min([np.linalg.norm(q - np.array(o.E), axis=1) for o in socks], axis=0) < BALL + 0.045

        def bare(q):
            return np.any([o.bare(q) for o in socks], axis=0)

        def size(p):
            q = loc_(p)
            d = np.min([o.rim(q) for o in socks], axis=0)
            return 0.30 + 0.70 * st(d / 0.040)
        if line is None:
            v = np.empty(len(ob.data.vertices) * 3, np.float32)
            ob.data.vertices.foreach_get('co', v)
            d = np.min([o.rim(loc_(v.reshape(-1, 3))) for o in socks], axis=0)
            ob.data.attributes.new('lip', 'FLOAT', 'POINT').data.foreach_set('value', (1 - st(d / 0.011)).astype(np.float32))
        if first is None:
            first = ob
            f.parts['fur'] = coat(ob, 1.0, flow, keep=lambda p: ~around(loc_(p)), seed=62)
            for h in f.parts['fur']:
                h.parent = f.body
            flex += f.parts['fur']
        near = (lambda p: around(loc_(p)) & ~bare(loc_(p))) if line is None else (lambda p: around(loc_(p)) & off_line(p, line))
        flex += [ob, *coat(ob, 1.0, flow, keep=near, size=None if line is not None else size, seed=66, name='lash')]
        if key != 'sleep':
            for s in (-1, 1):
                eyeball(f'noya_{key}_ball{s}', HEAD + M @ Vector((s * EYE[0], EYE[1], EYE[2])), TOWARD @ Vector(GAZE).normalized(), balls, s, key == 'alert')
        f.parts.setdefault('balls', {})[key] = balls
    f.parts.update(torso=first, skull=first, tail=tail_mesh('noya_tail', rest(), f.body, fine), flex=flex, curl=[], curl_g=L.empty('noya_curl', (0, 0, 0), f.body))
    if not only and 'sleep' in keys:
        f.parts['curl'] = napping(f.parts['curl_g'], skin, fine)
    f.parts['neck'] = Neck(f)
    f.parts['sit'] = [*f.parts['fur'], *f.parts['tail']]
    show = f.show

    def both(key):
        """눈알은 고개에, 눈꺼풀은 겉면에 달려 있어 함께 켜고 끈다."""
        show(key)
        for k, g in f.parts['balls'].items():
            for o in g.children_recursive:
                FR.hide(o, k != key, True)
    f.show = both
    return f


NAP = dict(head=(-0.235, -0.160, 0.252), to=8.0, up=8.0, roll=-17.0, turn=6.0)          # 자는 머리의 자리와 각
NAPTAIL = [(0.160, 0.400, 0.058, 0.0500), (-0.080, 0.405, 0.060, 0.0600), (-0.300, 0.310, 0.062, 0.0630), (-0.455, 0.130, 0.062, 0.0640), (-0.500, -0.070, 0.062, 0.0640), (-0.455, -0.265, 0.063, 0.0640),
           (-0.335, -0.398, 0.066, 0.0660), (-0.180, -0.450, 0.076, 0.0690), (-0.020, -0.446, 0.102, 0.0705), (0.115, -0.402, 0.142, 0.0670), (0.190, -0.352, 0.170, 0.0540)]


def nap_form(M, c, h):
    F = Form((-0.62, -0.62, -0.03), (0.66, 0.56, 0.66), h)
    F.ball((0.060, 0.110, 0.215), (0.395, 0.300, 0.262))          # 둥근 등
    F.ball((-0.150, 0.000, 0.170), (0.230, 0.220, 0.175), k=0.080)          # 어깨
    F.ball((0.265, -0.095, 0.165), (0.195, 0.165, 0.172), k=0.024)          # 허벅지
    F.limb([(0.400, -0.120, 0.058, 0.050), (0.305, -0.262, 0.054, 0.053), (0.160, -0.318, 0.050, 0.049), (0.050, -0.322, 0.046, 0.043)], k=0.016, n=30)          # 뒷발
    F.ball((-0.262, -0.170, 0.060), (0.215, 0.215, 0.098), k=0.040)          # 턱 밑에 접어 넣은 가슴과 앞발. 머리와 꼬리 사이로 바닥이 비치지 않는다
    head_on(F, M, c, k=0.016)
    F.soften(1)
    return F


def napping(g, skin, fine=1.0):
    """웅크려 자는 한 벌. 머리까지 한 덩어리다."""
    r = {k: math.radians(NAP[k]) for k in ('to', 'up', 'roll', 'turn')}
    M = Matrix.Rotation(r['to'], 3, 'Z') @ Matrix.Rotation(-r['up'], 3, 'X') @ Matrix.Rotation(r['roll'], 3, 'Y') @ Matrix.Rotation(r['turn'], 3, 'Z')
    c = Vector(NAP['head'])
    ob = nap_form(M, c, 0.0046 / fine).mesh('noya_curlbody', skin, g, smooth=2, floor=0.0)
    line = slit('noya_nap_line', ob, M, c, g)
    nose = np.array(c + M @ Vector((0, -0.236, -0.075)))

    def flow(p, n):
        """얼굴은 코에서 바깥으로, 몸은 어깨에서 엉덩이로."""
        w = st((0.31 - np.linalg.norm(p - np.array(c), axis=1)) / 0.08)[:, None]
        d = p - nose
        d = d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6)
        return (d * w + np.tile(np.array((0.86, 0.22, -0.46)), (len(p), 1)) * (1 - w)) * 0.95
    fur = coat(ob, 0.95, flow, keep=lambda p: (p[:, 2] > 0.004) & off_line(p, line), seed=71)
    return [ob, *fur, *tail_mesh('noya_naptail', NAPTAIL, g, fine, seed=29), *[bpy.data.objects[f'noya_nap_line{s}'] for s in (-1, 1)]]


def torso(f):
    """옷을 두를 때만 대는 몸통. 머리와 한 덩어리인 겉면에 바로 대면 천이 턱에 걸린다. 그림에는 나오지 않는다."""
    F = Form((-0.42, -0.42, -0.03), (0.42, 0.42, 1.10), 0.008)
    F.field(torso_field(), (-0.42, -0.42, -0.03), (0.42, 0.42, 1.10))
    ob = F.mesh('noya_torso', felt(), f.body, smooth=2, floor=0.0)
    ob.hide_render = True
    return ob


class Tail:
    """꼬리의 끝 절반이 바닥에서 들려 살랑인다. 말린 끝에 꽂힌 작은 홍보 팻말이 함께 움직인다."""

    def __init__(self, f):
        self.items = []
        for ob in f.parts['tail']:
            d, mesh = ob.data, ob.type == 'MESH'
            co = np.empty((len(d.vertices) if mesh else len(d.points)) * 3, np.float32)
            (d.vertices.foreach_get('co', co) if mesh else d.position_data.foreach_get('vector', co))
            a = d.attributes['tip'].data
            k = np.empty(len(a), np.float32)
            a.foreach_get('value', k)
            co = co.reshape(-1, 3)
            self.items.append((d, co, self.weight(k if mesh else np.repeat(k, len(co) // len(k))), mesh))
        g = self.sign = L.empty('sign', STICK, f.body)
        cream = L.mat('cardcream', '#FBF6EC', rough=0.85)
        L.cyl('sign_stick', 0.0115, 0.44, L.oak('Z'), g, (0, 0, 0.170), bevel=0.003, seg=24)
        L.rbox('sign_card', (0.300, 0.020, 0.230), 0.012, L.mat('signcoral', '#E58B74', rough=0.7, spec=0.3), g, (0, -0.014, 0.455))
        face = lambda x, z_: (Vector((x, -0.0245, z_)), Vector((0, -1, 0)))
        L.patch('sign_dot', L.shift(L.oval(0.104, 0.104), -0.062, 0.467), face, cream, g, lift=0.001)
        for k, (w, z) in enumerate(((0.098, 0.493), (0.098, 0.461), (0.062, 0.429))):
            L.rbox(f'sign_l{k}', (w, 0.002, 0.015), 0.001, cream, g, (0.022 + w / 2, -0.0248, z))

    @staticmethod
    def weight(k):
        return st((k - 0.20) / 0.62)

    @staticmethod
    def move(p, w, swing, lift):
        th = np.radians(swing * SIDE) * w
        q = p.copy()
        q[:, 0] = p[:, 0] * np.cos(th) - p[:, 1] * np.sin(th)
        q[:, 1] = p[:, 0] * np.sin(th) + p[:, 1] * np.cos(th)
        q[:, 2] = p[:, 2] + lift * w
        return q.astype(np.float32)

    def set(self, swing, lift, roll=0.0, sign=True):
        """swing: 꼬리 끝이 앞뒤로 도는 각, lift: 들리는 높이, roll: 팻말이 좌우로 기우는 각"""
        for o in self.sign.children_recursive:
            FR.hide(o, not sign)
        self.sign.location = self.move(np.array([STICK], np.float32), np.ones(1), swing, lift)[0]
        self.sign.rotation_euler = (math.radians(-4), math.radians(SIDE * 6 + roll), math.radians(4))
        for d, p, w, mesh in self.items:
            q = self.move(p, w, swing, lift).ravel()
            if mesh:
                d.vertices.foreach_set('co', q)
                d.update()
            else:
                d.position_data.foreach_set('vector', q)
                d.update_tag()


class Neck:
    """고개를 돌리면 목이 따라 휜다. 머리는 통째로, 목은 위로 갈수록 많이 돈다. 몸과 머리가 한 겉면이라 이음매가 없다."""

    def __init__(self, f):
        self.f, self.items, self.last = f, [], None
        for ob in f.parts['flex']:
            d, mesh = ob.data, ob.type == 'MESH'
            co = np.empty((len(d.vertices) if mesh else len(d.points)) * 3, np.float32)
            (d.vertices.foreach_get('co', co) if mesh else d.position_data.foreach_get('vector', co))
            co = co.reshape(-1, 3)
            if mesh:
                w = self.weight(co)
            else:
                p, _, n = L.ROOT[ob.name]
                w = np.repeat(self.weight(p), n)
            hit = np.where(w > 0)[0]
            self.items.append((ob, d, co, hit, w[hit], mesh))

    @staticmethod
    def weight(p):
        return st((p[:, 2] - PIVOT.z * 0.74) / (HEAD.z - 0.175 - PIVOT.z * 0.74)).astype(np.float32)

    def set(self):
        e = np.array(self.f.head.rotation_euler, np.float32)
        c, s = np.array(PIVOT, np.float32), np.array(self.f.head.location, np.float32) - np.array(PIVOT, np.float32)
        key = (*np.round(e, 6), *np.round(s, 6))
        for ob, d, co, hit, w, mesh in self.items:
            if ob.hide_render or ob.get('at') == str(key):
                continue
            q = co[hit] - c
            for ax, (i, j) in enumerate(((1, 2), (2, 0), (0, 1))):          # x, y, z 차례로 돈다(블렌더의 XYZ)
                a = e[ax] * w
                u, v = q[:, i] * np.cos(a) - q[:, j] * np.sin(a), q[:, i] * np.sin(a) + q[:, j] * np.cos(a)
                q[:, i], q[:, j] = u, v
            out = co.copy()
            out[hit] = q + c + s * w[:, None]
            if mesh:
                d.vertices.foreach_set('co', out.ravel())
                d.update()
            else:
                d.position_data.foreach_set('vector', out.ravel())
                d.update_tag()
            ob['at'] = str(key)


def follow(f):
    f.parts['neck'].set()


def nap_shadow(f, on=True):
    """앞판과 이름을 맞춘다. 자는 몸은 머리까지 한 덩어리라 따로 할 일이 없다."""
