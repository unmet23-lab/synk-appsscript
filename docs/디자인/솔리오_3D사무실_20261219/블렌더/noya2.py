# 노야(12-25 새 모습): 편 가슴, 긴 목, 가는 앞다리, 치켜 올라간 아몬드 눈의 매끈한 벨벳 고양이
# 과녁은 정본 그림 E1. 몸은 왼쪽을 보고 앉고 얼굴만 우리를 돌아본다.
import math
import numpy as np
import bpy
from mathutils import Vector, Matrix
import lib3d as L
from sculpt import Form, spline

YAW = 48.0          # 몸이 왼쪽으로 돌아앉은 각
HAIR = 1.0
COATED = 'near'        # 짧은 털의 굵기. 멀리서 보는 작은 모형 사무실은 'far'(office.py --mini): 가까이서 쓰는 가는 털은 점보다 작아 얼룩만 남는다


def bez(p0, p1, p2, p3, n):
    t = np.linspace(0, 1, n)[:, None]
    a, b, c, d = (np.array(p, float) for p in (p0, p1, p2, p3))
    return (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d


# ── 눈의 윤곽(머리 좌표의 앞에서 본 x, z. 오른쪽 눈 기준)
def almond(I, O, up, lo, wing):
    """안쪽 끝 I와 바깥 끝 O를 잇는 축에서 up은 위로, lo는 아래로. 저마다 (축을 따라 간 비율, 축에서 벗어난 높이) 둘."""
    a = np.array(O) - np.array(I)
    n = np.array((-a[1], a[0])) / np.hypot(*a)
    at = lambda t, h: tuple(np.array(I) + a * t + n * h)
    return dict(I=I, O=O, up=tuple(at(*q) for q in up), lo=tuple(at(t, -h) for t, h in lo), wing=wing)


EYE = {
    # 위 눈꺼풀을 내리깔아 동공 위가 살짝 가려진다. 살을 도톰하게 얹어 덮으면 부은 눈이 된다
    'chic': almond((0.036, 0.006), (0.178, 0.094), ((0.20, 0.027), (0.78, 0.033)), ((0.26, 0.051), (0.80, 0.056)), (0.226, 0.122)),
    'alert': almond((0.034, 0.004), (0.178, 0.100), ((0.16, 0.066), (0.80, 0.074)), ((0.26, 0.060), (0.82, 0.062)), (0.223, 0.131)),
}
PUPIL = (0.099, 0.055)          # 동공의 자리: 두 눈이 우리를 본다


def outline(key, n=40):
    e = EYE[key]
    up = bez(e['I'], *e['up'], e['O'], n)
    lo = bez(e['I'], *e['lo'], e['O'], n)
    return up, lo


def body_form(h):
    """몸 좌표: 앞이 -y. 돌려 앉히는 것은 다 빚은 뒤에 한다."""
    F = Form((-0.32, -0.34, -0.03), (0.32, 0.62, 1.06), h)
    P = lambda u, z, r, l=0.0: (l, -u, z, r)
    # 엉덩이에서 등, 어깨, 목까지 한 줄
    F.limb([P(-0.335, 0.150, 0.140), P(-0.336, 0.250, 0.160), P(-0.282, 0.385, 0.160), P(-0.184, 0.510, 0.147), P(-0.066, 0.610, 0.136),
            P(-0.004, 0.690, 0.106), P(-0.008, 0.752, 0.081), P(-0.012, 0.812, 0.0725), P(-0.010, 0.880, 0.071), P(0.000, 0.970, 0.073)], n=80, squash=(0.88, 1, 1))
    # 내민 가슴: 목 아래에서 부풀었다가 앞다리 사이로 스민다
    F.limb([P(0.024, 0.742, 0.058), P(0.060, 0.668, 0.090), P(0.074, 0.590, 0.094), P(0.056, 0.496, 0.076), P(0.032, 0.405, 0.046)], k=0.085, n=40, squash=(1.06, 1, 1))
    legs = []
    for s in (-1, 1):
        g = F.fork()
        # 어깨에서 앞발까지: 위는 넉넉하고 아래로 곧고 가늘게
        g.limb([P(-0.006, 0.612, 0.088, s * 0.062), P(0.024, 0.500, 0.068, s * 0.058), P(0.034, 0.385, 0.049, s * 0.050), P(0.030, 0.262, 0.0380, s * 0.044),
                P(0.024, 0.150, 0.0330, s * 0.041), P(0.022, 0.050, 0.0325, s * 0.0405)], k=0.070, n=60)
        g.limb([P(0.022, 0.037, 0.0325, s * 0.0405), P(0.052, 0.032, 0.0360, s * 0.0415), P(0.080, 0.028, 0.0315, s * 0.0425)], k=0.022, n=14)      # 앞발
        legs.append(g)
    for s in (-1, 1):
        g = F.fork()
        # 허벅지: 등에서 무릎까지 한 덩어리로 또렷하게. 뒷발은 그 밑에서 앞으로 나온다
        g.ball((s * 0.102, 0.246, 0.202), (0.092, 0.182, 0.203), rot=Matrix.Rotation(math.radians(-14), 4, 'X'), k=0.022)
        g.limb([P(-0.250, 0.052, 0.054, s * 0.112), P(-0.125, 0.043, 0.047, s * 0.116), P(-0.020, 0.034, 0.0365, s * 0.114)], k=0.030, n=20)
        legs.append(g)
    F.join(*legs, k=0.010)
    F.soften(1)
    return F


# 꼬리(돌려 앉힌 뒤의 좌표). 엉덩이 뒤에서 나와 오른쪽을 돌아 앞발 앞을 지난다
SWEEP = [(0.270, 0.345, 0.064, 0.040), (0.380, 0.306, 0.044, 0.0400), (0.455, 0.206, 0.037, 0.0370), (0.462, 0.078, 0.035, 0.0350), (0.402, -0.040, 0.035, 0.0340),
         (0.292, -0.124, 0.034, 0.0335), (0.160, -0.174, 0.034, 0.0330), (0.020, -0.196, 0.034, 0.0325), (-0.108, -0.196, 0.036, 0.0315)]
REST = SWEEP + [(-0.204, -0.180, 0.054, 0.0305), (-0.262, -0.162, 0.104, 0.0295), (-0.280, -0.154, 0.172, 0.0290), (-0.258, -0.156, 0.236, 0.0285),
                (-0.206, -0.166, 0.272, 0.0265), (-0.152, -0.176, 0.272, 0.0210), (-0.116, -0.184, 0.250, 0.0110)]          # 왼쪽에서 붓끝처럼 말려 올라간다
STICK = (-0.374, -0.158, 0.132)          # 팻말 막대가 꼬리에 잡힌 자리


def coil(turns=1.30, rise=0.172, z0=0.072, a0=-80, end=0.0125, n=44):
    """막대를 덩굴처럼 비스듬히 타고 오르며 가늘어진다. 촘촘히 감으면 휘핑크림처럼 뭉쳐 보인다. 꼬리가 온 쪽으로 이어 감아야(a0) 마디가 꺾이지 않는다."""
    out = []
    for i in range(n):
        t = i / (n - 1)
        w = (end + (0.0262 - end) * (1 - t) ** 0.80) * min(1.0, (1.04 - t) / 0.16) ** 0.55          # 꼬리의 굵기. 끝까지 도톰하다가 마지막에만 둥글게 모인다. 가늘면 실밥이 풀린 듯하다
        a = math.radians(a0 - 360 * turns * t)
        q = 0.0100 + w                                       # 끝까지 막대에 붙는다
        out.append((STICK[0] + q * math.cos(a), STICK[1] + q * math.sin(a), z0 + rise * turns * (0.72 * t + 0.28 * t * t), w))
    return out


GRIP = SWEEP + [(-0.205, -0.202, 0.042, 0.0305), (-0.290, -0.203, 0.058, 0.0288)] + coil()
NAP = [(0.330, 0.020, 0.080, 0.044), (0.440, -0.030, 0.050, 0.0420), (0.455, -0.140, 0.040, 0.0390), (0.375, -0.238, 0.038, 0.0370), (0.250, -0.296, 0.037, 0.0355), (0.110, -0.328, 0.037, 0.0345),
       (-0.030, -0.348, 0.037, 0.0335), (-0.165, -0.352, 0.038, 0.0325), (-0.285, -0.334, 0.040, 0.0315), (-0.375, -0.285, 0.043, 0.0300), (-0.425, -0.215, 0.047, 0.0250), (-0.436, -0.150, 0.050, 0.0130)]
CREAM = 0.300          # 끝에서 이만큼이 크림색
TIP = 1.0 - CREAM


def along_tail(pts, n=240):
    """꼬리의 가운데 선과, 줄마다 1에서 끝까지 남은 길이를 뺀 값."""
    q = spline(pts, n)
    step = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(q[:, :3], axis=0), axis=1))]
    return q, 1.0 - (step[-1] - step)


WOUND = float(1.0 - along_tail(GRIP)[1][np.linalg.norm(along_tail(GRIP)[0][:, :3] - np.array(coil()[0][:3]), axis=1).argmin()])          # 막대를 감은 길이
HELD = WOUND + 0.050          # 팻말을 쥘 때는 막대를 감은 자리까지 크림색이다. 경계가 막대 뒤에 숨으면 끝이 따로 떨어진 콩처럼 보인다


def nearest(p, q):
    return np.concatenate([np.linalg.norm(c[:, None] - q[None, :, :3], axis=2).argmin(1) for c in np.array_split(p, 40)])


def reach(p, q, k):
    """꼬리를 따라 잰 자리를 끊김 없이. 가까운 마디의 값만 쓰면 휠 때 마디마다 계단 같은 잔주름이 진다."""
    i, t = nearest(p, q), np.gradient(q[:, :3], axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-9
    h = np.abs(np.gradient(k))[i]
    return k[i] + np.clip(((p - q[i, :3]) * t[i]).sum(1), -h, h)


def tail_mesh(name, pts, parent, fine=1.0, seed=25, pale=CREAM):
    """꼬리 한 줄과 크림 끝의 짧은 털. 자리마다 'tip'(끝에 가까울수록 1)을 적어 색과 휘기에 함께 쓴다. pale: 끝에서 이만큼이 크림색"""
    q, k = along_tail(pts)
    k = k + pale - CREAM
    F = Form((q[:, :3] - 0.07).min(0), (q[:, :3] + 0.07).max(0), 0.0055 / fine)
    F.limb(pts, n=150)
    ob = F.mesh(name, cream(), parent, smooth=2, floor=0.0)
    co = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get('co', co)
    ob.data.attributes.new('tip', 'FLOAT', 'POINT').data.foreach_set('value', reach(co.reshape(-1, 3), q, k).astype(np.float32))
    if HAIR <= 0:
        return [ob]
    line = q[:, :3]

    def flow(p, n):
        i = nearest(p, q)
        return (line[np.minimum(i + 3, len(q) - 1)] - line[np.maximum(i - 3, 0)]) * 60
    if COATED:
        long, thick, many, lift = COAT[COATED]
        h = L.fur(ob, int(420000 * many * HAIR), long, thick, coat_hair('noya_coat_tail', True), lift=lift, curl=0.05, flow=flow, seed=seed, name='lay', steps=3, jitter=0.35)
        w = reach(L.ROOT[h.name][0], q, k)
        co = np.empty(len(h.data.points) * 3, np.float32)
        h.data.position_data.foreach_get('vector', co)
        co = co.reshape(-1, 3, 3)
        t = np.clip((w - (TIP - 0.10)) / 0.22, 0, 1)
        co = co[:, :1] + (co - co[:, :1]) * (1 + (-0.35 if far() else 0.45) * t * t * (3 - 2 * t))[:, None, None]          # 멀리서는 굵은 털이라 끝에서 짧아야 도톰해 보인다
        h.data.position_data.foreach_set('vector', co.ravel().astype(np.float32))
        facing(h)
        r = np.random.default_rng(5).normal(size=len(w)) * 0.012
        h.data.attributes.new('tip', 'FLOAT', 'CURVE').data.foreach_set('value', (w + r).astype(np.float32))
        return [ob, h]
    h = L.fur(ob, int(190000 * HAIR), 0.0125, 0.00020, tail_hair(), lift=0.30, curl=0.18, flow=flow, seed=seed, name='lay', steps=4, keep=lambda p: k[nearest(p, q)] > TIP - 0.14)
    w = reach(L.ROOT[h.name][0], q, k)
    co = np.empty(len(h.data.points) * 3, np.float32)
    h.data.position_data.foreach_get('vector', co)
    co = co.reshape(-1, 4, 3)
    t = np.clip((w - (TIP - 0.14)) / 0.20, 0, 1)
    grow = 0.12 + 0.88 * t * t * (3 - 2 * t)          # 남색 쪽에서는 거의 없다가 크림 끝으로 갈수록 보송하다
    co = co[:, :1] + (co - co[:, :1]) * grow[:, None, None]
    h.data.position_data.foreach_set('vector', co.ravel().astype(np.float32))
    r = np.random.default_rng(5).normal(size=len(w)) * 0.014          # 경계의 털은 남색과 크림이 섞인다
    h.data.attributes.new('tip', 'FLOAT', 'CURVE').data.foreach_set('value', (w + r).astype(np.float32))
    return [ob, h]


def curl_form(h):
    """웅크린 잠(몸 좌표). 엉덩이에서 등, 어깨, 목이 뒤로 둥글게 돌아 왼쪽 앞의 머리로 온다. 뒷발과 앞발은 가운데로 모은다."""
    F = Form((-0.48, -0.40, -0.03), (0.54, 0.46, 0.40), h)
    F.limb([(0.262, -0.070, 0.118, 0.112), (0.318, 0.030, 0.138, 0.136), (0.272, 0.150, 0.150, 0.150), (0.130, 0.226, 0.152, 0.150), (-0.030, 0.236, 0.146, 0.142),
            (-0.172, 0.180, 0.136, 0.126), (-0.258, 0.080, 0.126, 0.100), (-0.282, -0.030, 0.122, 0.078), (-0.262, -0.120, 0.124, 0.070)], n=80, squash=(1, 1, 0.96))
    F.ball((0.030, 0.050, 0.080), (0.250, 0.200, 0.090), k=0.060)          # 배
    a = F.fork()
    a.ball((0.196, -0.098, 0.118), (0.142, 0.112, 0.112), rot=Matrix.Rotation(math.radians(-14), 4, 'Z'), k=0.026)          # 앞에 보이는 허벅지
    a.limb([(0.250, -0.180, 0.044, 0.046), (0.140, -0.222, 0.036, 0.040), (0.030, -0.232, 0.031, 0.0335)], k=0.030, n=24)          # 뒷발
    b = F.fork()
    b.limb([(-0.190, 0.060, 0.090, 0.076), (-0.130, -0.060, 0.058, 0.050), (-0.150, -0.190, 0.040, 0.0375), (-0.225, -0.268, 0.035, 0.0350), (-0.310, -0.282, 0.032, 0.0320)], k=0.040, n=40)          # 턱을 괸 앞다리
    F.join(a, b, k=0.010)
    F.soften(1)
    return F


NAP_HEAD, NAP_TURN = (-0.252, -0.190, 0.146), (-20, -12, 4)          # 자는 머리의 자리와 기울기(도)


def slices(prof, exp=2.1):
    """높이마다 반폭, 앞깊이, 뒤깊이를 주어 빚는 머리. prof: (z, 반폭, 앞, 뒤)"""
    q = spline([(p[0], p[1], p[2], p[3]) for p in prof], 160)
    z = q[:, 0]

    def fn(X, Y, Z):
        a = np.interp(Z, z, np.maximum(q[:, 1], 0.002))
        f = np.interp(Z, z, np.maximum(q[:, 2], 0.002))
        b = np.interp(Z, z, np.maximum(q[:, 3], 0.002))
        dep = np.where(Y < 0, f, b)
        rho = np.sqrt(X * X + Y * Y)
        mid = rho < 1e-5          # 한가운데 축에는 방향이 없다
        q1 = np.where(mid, 1.0, rho)
        cx, cy = np.where(mid, 0.7071, np.abs(X) / q1), np.where(mid, 0.7071, np.abs(Y) / q1)
        R = ((cx / a) ** exp + (cy / dep) ** exp) ** (-1 / exp)
        d = rho - R
        over = np.maximum(z[0] - Z, Z - z[-1])          # 꼭대기와 턱 아래
        return np.where(over > 0, np.sqrt(np.maximum(d, 0) ** 2 + over ** 2), d * 0.72).astype(np.float32)
    return fn


# (높이, 반폭, 앞, 뒤). 턱은 작고 둥글게, 볼은 눈 높이까지 매끈하게 차오른다
HEADP = [(-0.092, 0.006, 0.014, 0.006), (-0.089, 0.036, 0.056, 0.014), (-0.081, 0.068, 0.096, 0.030), (-0.066, 0.096, 0.126, 0.050), (-0.044, 0.125, 0.147, 0.074), (-0.018, 0.153, 0.161, 0.098),
         (0.016, 0.181, 0.171, 0.122), (0.052, 0.201, 0.174, 0.142), (0.088, 0.214, 0.171, 0.157), (0.124, 0.220, 0.161, 0.164), (0.160, 0.215, 0.145, 0.162),
         (0.192, 0.196, 0.123, 0.151), (0.216, 0.169, 0.099, 0.131), (0.230, 0.139, 0.079, 0.108), (0.239, 0.108, 0.060, 0.084), (0.2445, 0.075, 0.042, 0.059), (0.2470, 0.040, 0.022, 0.031), (0.2478, 0.012, 0.007, 0.010)]


def ear_field(s):
    """넓은 밑동에서 뾰족한 끝으로 모이는 잎. 안쪽 앞은 이마에서 이어진 넓은 주름이고, 바깥쪽 절반이 오목하다."""
    base = Vector((s * 0.121, -0.006, 0.146))
    M = Matrix.Rotation(math.radians(s * 19), 3, 'Y') @ Matrix.Rotation(math.radians(s * 20), 3, 'Z') @ Matrix.Rotation(math.radians(-2), 3, 'X')
    MI = np.array(M.transposed())
    Hh, W, root, R = 0.274, 0.103, 0.115, 0.0085          # R: 가장자리를 둥글리는 두께
    st = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))

    def smax(a, b, k):
        q = np.maximum(k - np.abs(a - b), 0) / k
        return np.maximum(a, b) + q ** 3 * k / 6

    def fn(X, Y, Z):
        px, py, pz = X - base.x, Y - base.y, Z - base.z
        x = (MI[0][0] * px + MI[0][1] * py + MI[0][2] * pz) * s          # 바깥이 +
        y = MI[1][0] * px + MI[1][1] * py + MI[1][2] * pz
        z = MI[2][0] * px + MI[2][1] * py + MI[2][2] * pz
        u = np.clip(z / Hh, 0.0, 1.0)
        w = W * (1 - u ** 1.60) ** 0.95 * np.sqrt(np.clip(1 - (np.minimum(z, 0) / root) ** 2, 0.0, 1.0)) + 1e-4
        cx = 0.006 * u + 0.015 * np.sin(math.pi * u)          # 바깥 선은 불룩하고 안쪽 선은 살짝 휜다
        e = np.clip((x - cx) / w, -1, 1)
        arc = np.sqrt(np.clip(1 - e * e, 0, 1))
        back = (0.062 * (1 - u) ** 0.75 + 0.002) * arc
        e0 = np.clip(np.abs(e - 0.26) / 0.70, 0, 1)
        bowl = 0.088 * st((z - 0.006) / 0.110) * (1 - u) ** 0.66 * (1 - e0 * e0) ** 1.25          # 밑에서는 얕고 바깥쪽 가운데가 깊다
        front = -(0.052 * (1 - u) ** 0.9 + 0.002) * arc + bowl
        front = np.minimum(front, back - 0.004)
        d = smax((front - y) * 0.80, (y - back) * 0.80, 0.010)
        d = smax(d, (np.abs(x - cx) - w) * 0.85, 0.008)
        over = np.maximum(z - Hh, 0) + np.maximum(-root - z, 0)
        return (np.where(over > 0, np.sqrt(np.maximum(d, 0) ** 2 + over * over), d) - R).astype(np.float32)
    lo = (min(0, s) * 0.42 - 0.10, -0.24, -0.13)
    hi = (max(0, s) * 0.42 + 0.10, 0.24, 0.48)
    return fn, lo, hi


def head_form(h):
    F = Form((-0.36, -0.26, -0.13), (0.36, 0.24, 0.48), h)
    F.field(slices(HEADP), (-0.36, -0.26, -0.13), (0.36, 0.24, 0.48))
    F.ball((0, -0.112, -0.036), (0.064, 0.060, 0.040), k=0.050)          # 주둥이: 살짝만 도톰하게
    for s in (-1, 1):
        F.field(*ear_field(s), k=0.082)
    F.soften(1)
    return F


def iron(ob, at, r0, r1, times):
    """at 둘레의 잔굴곡을 다려 편다. r0 안은 온전히 펴고 r1에서 사라진다. 거리장은 축의 꼭대기에서 눌려 작은 혹이 남는다."""
    me = ob.data
    co, e = np.empty(len(me.vertices) * 3, np.float32), np.empty(len(me.edges) * 2, np.int32)
    me.vertices.foreach_get('co', co)
    me.edges.foreach_get('vertices', e)
    co, e = co.reshape(-1, 3), e.reshape(-1, 2)
    q = np.clip((np.linalg.norm(co - np.array(at, np.float32), axis=1) - r0) / (r1 - r0), 0, 1)
    w = 1 - q * q * (3 - 2 * q)
    ids, inv = np.unique(e[(w[e] > 0).any(1)], return_inverse=True)
    inv = inv.reshape(-1, 2)
    P, W, n = co[ids].astype(np.float64), w[ids][:, None], len(ids)
    deg = np.bincount(inv.ravel(), minlength=n)[:, None]
    for _ in range(times):
        S = np.stack([np.bincount(inv[:, 0], P[inv[:, 1], k], n) + np.bincount(inv[:, 1], P[inv[:, 0], k], n) for k in range(3)], 1)
        P += 0.6 * W * (S / deg - P)
    co[ids] = P
    me.vertices.foreach_set('co', co.ravel())
    me.update()


NAVY, RIM = '#1D1F3C', '#5B5E88'          # 옆선이 더 푸르고 밝으면 나무와 털 사이에서 혼자 형광등을 받은 듯 뜬다


def rimmed(n, base, rim=RIM, amount=0.42, power=2.6):
    """빛이 스치는 옆선으로 갈수록 rim 색으로 넘어간다(벨벳의 솜털이 옆에서 빛을 받는 모습)."""
    lw = n.node('ShaderNodeLayerWeight')
    L.sock(lw, 'Blend').default_value = 0.5
    k = n.math('MULTIPLY', n.math('POWER', L.sock(lw, 'Facing', True), power), amount, clamp=True)
    return n.mix(k, base, rim)


SOFT = dict(sheen=0.38, sheen_tint='#A9A6BE', sheen_rough=0.36)


def velvet():
    """결 고운 벨벳: 정면은 깊은 남색, 빛이 스치는 옆선에만 라벤더빛이 돈다."""
    m, n = L.new_mat('noya_velvet', NAVY, rough=0.62, spec=0.22, **SOFT)
    if n is None:
        return m
    f = n.noise(n.coord('Object'), 7, 4, 0.55, 0.4)
    n.to('Base Color', rimmed(n, n.ramp(f, [(0.30, '#191B36'), (0.5, NAVY), (0.72, '#222546')])))
    n.to('Normal', n.bump(n.noise(n.coord('Object'), 210, 7, 0.72, 0.6), 0.20, 0.004))
    return m


def cream():
    """꼬리: 남색 벨벳에서 크림빛으로, 붓에 물감을 찍은 듯 들쭉날쭉하게 넘어간다. 'tip'은 꼬리를 따라 잰 자리(0에서 1)."""
    m, n = L.new_mat('noya_tail', NAVY, rough=0.66, spec=0.20, **SOFT)
    if n is None:
        return m
    t = n.node('ShaderNodeAttribute')
    t.attribute_name = 'tip'
    f = t.outputs['Fac']
    r = n.noise(n.coord('Object'), 46, 3, 0.6)
    k = n.math('MULTIPLY', n.math('ADD', n.math('SUBTRACT', f, TIP), n.math('MULTIPLY', n.math('SUBTRACT', r, 0.5), 0.050)), 60.0, clamp=True)
    c = n.ramp(n.noise(n.coord('Object'), 9, 4, 0.6), [(0.30, '#DDD1BB'), (0.5, '#EBE2D0'), (0.72, '#F7F1E4')])
    n.to('Base Color', n.mix(k, rimmed(n, NAVY), c))
    n.to('Normal', n.bump(n.noise(n.coord('Object'), 210, 7, 0.72, 0.6), 0.20, 0.004))
    return m


COAT = dict(near=(0.0088, 0.00013, 1.0, 0.09), far=(0.0140, 0.00046, 0.42, 0.10))          # 몸털의 길이, 굵기, 촘촘함, 들린 정도


def far():
    return COATED == 'far'


def coat(ob, count, flow, keep=None, seed=61, parent=None, name='coat'):
    """살결을 따라 눕는 아주 짧은 털. 빛이 결을 따라 길게 미끄러진다."""
    if not COATED or HAIR <= 0:
        return []
    long, thick, many, lift = COAT[COATED]
    h = L.fur(ob, int(count * many * HAIR), long, thick, coat_hair(), lift=lift, curl=0.04, flow=flow, seed=seed, name=name, steps=3, jitter=0.35, keep=keep)
    facing(h)
    if parent is not None:
        h.parent = parent
    return [h]


def facing(h):
    """털 한 올마다 뿌리의 겉면 방향('skin')을 적는다. 털 재질이 이것으로 몸의 옆선을 안다."""
    h.data.attributes.new('skin', 'FLOAT_VECTOR', 'CURVE').data.foreach_set('vector', L.ROOT[h.name][1].astype(np.float32).ravel())


FUR, GLOW = '#1C1F42', '#6E73AC'


def coat_hair(name='noya_coat', tip=False):
    """윤기 도는 짧은 털. tip이면 꼬리를 따라 잰 자리에 따라 남색에서 크림색으로 바뀐다."""
    m, n = L.new_mat(name, NAVY, rough=0.5)
    if n is None:
        return m
    n.nt.nodes.remove(n.b)
    h = n.node('ShaderNodeBsdfHairPrincipled')
    h.parametrization = 'COLOR'
    sk = n.node('ShaderNodeAttribute')
    sk.attribute_name = 'skin'
    vt = n.node('ShaderNodeVectorTransform', vector_type='NORMAL', convert_from='OBJECT', convert_to='WORLD')
    n.link(sk.outputs['Vector'], vt.inputs[0])
    dot = n.node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    n.link(vt.outputs[0], dot.inputs[0])
    n.link(n.node('ShaderNodeNewGeometry').outputs['Incoming'], dot.inputs[1])
    side = n.math('SUBTRACT', 1.0, n.math('ABSOLUTE', dot.outputs['Value']), clamp=True)
    k = n.math('MULTIPLY', n.math('POWER', side, 2.6), 0.22 if far() else 0.34, clamp=True)
    base = n.mix(n.node('ShaderNodeHairInfo').outputs['Random'], '#14173A', '#21254E') if far() else FUR          # 멀리서는 올마다 밝기가 달라야 결이 보인다
    n.link(n.mix(k, base, GLOW), L.sock(h, 'Color'))
    if tip:
        t = n.node('ShaderNodeAttribute')
        t.attribute_name = 'tip'
        n.link(n.mix(n.math('MULTIPLY', n.math('SUBTRACT', t.outputs['Fac'], TIP), 45.0, clamp=True), n.mix(k, base, GLOW), '#F3EADB'), L.sock(h, 'Color'))
    for k, v in (('Roughness', 0.36 if far() else 0.26), ('Radial Roughness', 0.50 if far() else 0.42), ('IOR', 1.50), ('Coat', 0.12 if far() else 0.30), ('Random Color', 0.0), ('Random Roughness', 0.0)):
        L.sock(h, k).default_value = v
    n.link(L.sock(h, 'BSDF', True), L.sock(n.out, 'Surface'))
    return m


def down_back(p, n):
    """앉은 몸의 결: 목에서 발과 꼬리 쪽으로."""
    a = math.radians(-YAW)
    d = np.array((-math.sin(a) * 0.45, math.cos(a) * 0.45, -1.0))
    return np.tile(d * 3.2, (len(p), 1))


def from_nose(p, n):
    """얼굴의 결: 코에서 귀와 뒤통수로."""
    d = p - np.array((0, -0.215, -0.030))
    return 3.4 * d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6)


def round_curl(p, n):
    """웅크린 몸의 결: 등을 따라 목에서 꼬리로."""
    d = np.c_[p[:, 1] - 0.02, -(p[:, 0] - 0.02), np.full(len(p), -0.06)]
    return 3.2 * d / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-6)


def in_eye(key, pad):
    """앞에서 본 눈 자리(눈매선까지) 안인가. pad만큼 넓혀 본다."""
    up, lw = outline(key, 24)
    ring = np.vstack([up, lw[::-1][1:-1]])
    c = ring.mean(0)
    v = ring - c
    ring = c + v * (1 + pad / np.linalg.norm(v, axis=1, keepdims=True))

    def fn(p):
        x, z, hit = np.abs(p[:, 0]), p[:, 2], np.zeros(len(p), bool)
        for i in range(len(ring)):
            (x0, z0), (x1, z1) = ring[i], ring[i - 1]
            on = (z0 > z) != (z1 > z)
            hit ^= on & (x < (x1 - x0) * (z - z0) / (z1 - z0 + 1e-12) + x0)
        return hit & (p[:, 1] < 0)
    return fn


def noya(parent=None, loc=(0, 0, 0), scale=1.0, fine=1.0, only=None, tail=None, nap=True):
    from friends import Friend
    f = Friend('noya', 1.36, parent, loc, scale)
    skin = velvet()
    torso = body_form(0.0075 / fine).mesh('noya_torso', skin, f.body, smooth=3, floor=0.0)
    torso.data.transform(Matrix.Rotation(math.radians(-YAW), 4, 'Z'))          # 몸은 왼쪽을 보고 앉는다(좌표에 구워 두어 옷이 그대로 두른다)
    torso.data.update()
    f.head = L.empty('noya_head', (0.004, -0.026, 0.922), f.body)
    f.head_rest = (0.0, math.radians(-7), 0.0)
    f.head.rotation_euler = f.head_rest
    f.head.scale = (1.05,) * 3
    f.head_loc = f.head.location.copy()
    skull = head_form(0.0042 / fine).mesh('noya_skull', skin, f.head, smooth=5)
    iron(skull, (0, -0.006, 0.250), 0.030, 0.092, int(220 * fine ** 2))
    face = L.on_mesh(skull)
    for key in (only,) if only else ('chic', 'alert', 'sleep'):
        eyes(key, f.eye(key, f.head), face)
    pad = 0.015 if far() else 0.010
    a, b = in_eye('chic', pad), in_eye('alert', pad)
    coat(skull, 950000, from_nose, lambda p: ~(a(p) | b(p)), 62)
    coat(skull, 950000, from_nose, lambda p: b(p) & ~a(p), 63, f.eyes.get('chic'), 'coat_chic') if 'chic' in f.eyes else None
    coat(skull, 950000, from_nose, lambda p: a(p) | b(p), 64, f.eyes.get('sleep'), 'coat_sleep') if 'sleep' in f.eyes else None
    t = tail_mesh('noya_tail', tail or GRIP, f.body, fine, pale=CREAM if tail else HELD)
    f.parts.update(tail=t, tip=[], skull=skull, torso=torso, sit=[torso, *t, *coat(torso, 1400000, down_back, seed=65)])
    if nap:
        g = L.empty('noya_curl', (0, 0, 0), f.body)
        c = [curl_form(0.0075 / fine).mesh('noya_curlbody', skin, g, smooth=3, floor=0.0), *tail_mesh('noya_curltail', NAP, g, fine, seed=45)]
        c += coat(c[0], 1400000, round_curl, seed=66)
        for ob in c:
            ob.hide_render = True
        f.parts.update(curl=c, curl_g=g)
    return f


def sleep(f, on=True):
    """앉은 몸과 웅크린 몸을 바꿔 보인다(머리는 하나를 함께 쓴다)."""
    for ob in f.parts['sit']:
        ob.hide_render = on
    for ob in f.parts['curl']:
        ob.hide_render = not on
    f.head.location = NAP_HEAD if on else f.head_loc
    f.head.rotation_euler = [math.radians(v) for v in NAP_TURN] if on else f.head_rest


def bubble(w, h, r, n=10):
    """SNS의 좋아요 알림처럼 모서리가 둥글고 아래로 작은 꼭지가 난 말풍선의 테두리."""
    out = []
    for cx, cz, a in ((w / 2 - r, h / 2 - r, 0), (r - w / 2, h / 2 - r, 90), (r - w / 2, r - h / 2, 180)):
        out += [(cx + r * math.cos(math.radians(a + 90 * k / n)), cz + r * math.sin(math.radians(a + 90 * k / n))) for k in range(n + 1)]
    out += [(-0.030, -h / 2), (-0.006, -h / 2 - 0.022), (0.006, -h / 2 - 0.022), (0.030, -h / 2)]
    return out + [(w / 2 - r + r * math.cos(math.radians(270 + 90 * k / n)), r - h / 2 + r * math.sin(math.radians(270 + 90 * k / n))) for k in range(n + 1)]


def heart(w, n=56):
    t = [-2 * math.pi * (k + 0.5) / n for k in range(n)]
    return [(w / 32 * 16 * math.sin(a) ** 3, w / 32 * (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a) + 2.4)) for a in t]


def slab(name, ring, thick, round_, material, parent, loc):
    """앞에서 본 테두리(x, z)를 두께 있는 판으로. 모서리를 둥글린다."""
    V = [(x, -thick / 2, z) for x, z in ring] + [(x, thick / 2, z) for x, z in ring]
    n = len(ring)
    F = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, i + n, (i + 1) % n + n, (i + 1) % n) for i in range(n)]
    ob = L.mesh(name, [Vector(v) for v in V], F, material, parent)
    ob.location = loc
    b = ob.modifiers.new('round', 'BEVEL')
    b.width, b.segments, b.limit_method, b.angle_limit, b.harden_normals = round_, 4, 'ANGLE', math.radians(50), True
    return ob


class Tail:
    """꼬리의 끝 절반이 바닥에서 들려 살랑인다. 감아쥔 팻말이 함께 움직인다."""

    def __init__(self, f):
        self.items = []
        for ob in f.parts['tail']:
            d = ob.data
            mesh = ob.type == 'MESH'
            co = np.empty((len(d.vertices) if mesh else len(d.points)) * 3, np.float32)
            (d.vertices.foreach_get('co', co) if mesh else d.position_data.foreach_get('vector', co))
            a = d.attributes['tip'].data
            k = np.empty(len(a), np.float32)
            a.foreach_get('value', k)
            co = co.reshape(-1, 3)
            self.items.append((d, co, self.weight(k if mesh else np.repeat(k, len(co) // len(k))), mesh))
        g = self.sign = L.empty('sign', STICK, f.body)
        pale = L.mat('cardcream', '#FBF6EC', rough=0.85)
        L.cyl('sign_stick', 0.0115, 0.50, L.oak('Z'), g, (0, 0, 0.185), bevel=0.003, seg=24)
        slab('sign_card', bubble(0.300, 0.224, 0.062), 0.022, 0.006, L.mat('signcoral', '#E58B74', rough=0.7, spec=0.3), g, (0, -0.012, 0.505))
        slab('sign_heart', heart(0.142), 0.012, 0.005, pale, g, (0, -0.0255, 0.503))
        for o in g.children_recursive:                       # 카드 그림자는 가슴 옆선을 파먹은 듯 걸리고, 바닥에서는 어차피 몸의 그림자에 묻힌다
            o.visible_shadow = o.name.startswith('sign_stick')

    @staticmethod
    def weight(k):
        t = np.clip((k - (HELD - CREAM) - (0.62 - WOUND)) / 0.36, 0, 1)          # 막대를 감은 자리는 막대와 한 몸으로 움직인다
        return t * t * (3 - 2 * t)

    @staticmethod
    def move(p, w, swing, lift):
        th = np.radians(swing) * w
        q = p.copy()
        q[:, 0] = p[:, 0] * np.cos(th) - p[:, 1] * np.sin(th)
        q[:, 1] = p[:, 0] * np.sin(th) + p[:, 1] * np.cos(th)
        q[:, 2] = p[:, 2] + lift * w
        return q.astype(np.float32)

    def set(self, swing, lift, roll=0.0, sign=True):
        """swing: 꼬리 끝이 앞뒤로 도는 각, lift: 들리는 높이, roll: 팻말이 좌우로 기우는 각"""
        for o in self.sign.children_recursive:
            o.hide_render = not sign
        self.sign.location = self.move(np.array([STICK], np.float32), np.ones(1), swing, lift)[0]
        self.sign.rotation_euler = (math.radians(-4), math.radians(-3 + roll), math.radians(4))
        for d, p, w, mesh in self.items:
            q = self.move(p, w, swing, lift).ravel()
            if mesh:
                d.vertices.foreach_set('co', q)
                d.update()
            else:
                d.position_data.foreach_set('vector', q)
                d.update_tag()


def tail_hair():
    """꼬리 털: 뿌리 자리(꼬리를 따라 잰 값)에 따라 남색에서 크림색으로 바뀐다."""
    m, n = L.new_mat('noya_tail_hair', '#24264A', rough=0.9, spec=0.15, sheen=0.3)
    if n is None:
        return m
    t = n.node('ShaderNodeAttribute')
    t.attribute_name = 'tip'
    k = n.math('MULTIPLY', n.math('SUBTRACT', t.outputs['Fac'], TIP), 45.0, clamp=True)
    n.to('Base Color', n.mix(k, '#24264A', '#FBF3E3'))
    return m


def eyes(key, g, face):
    ink = L.mat('noya_ink', '#07060D', rough=0.34, spec=0.45, coat=0.30, coat_rough=0.25)
    if key == 'sleep':
        for s in (-1, 1):
            q = bez((0.043, 0.040), (0.076, -0.018), (0.166, 0.000), (0.217, 0.092), 40)
            line(f'noya_{key}_line{s}', q, s, face, ink, g, 0.0074 if far() else 0.0066, lambda t: max(0.05, math.sin(math.pi * min(1.0, 0.10 + 0.90 * t) ** 0.85) ** 0.75), 0.0042 if far() else 0.0010)          # 감은 눈의 선이 굵은 털에 묻히지 않게 띄운다
        return
    up, lw = outline(key)
    e = EYE[key]
    ring = np.vstack([up, lw[::-1][1:-1]])
    c = ring.mean(0)
    m = glass(key)
    for s in (-1, 1):
        lens(f'noya_{key}_eye{s}', ring, c, s, face, m, g, 0.0150)
        # 위 눈매선: 안쪽은 가늘게, 바깥으로 갈수록 굵어졌다가 치켜 올라간 끝으로 빠진다
        w = bez(e['O'], (e['O'][0] + 0.012, e['O'][1] + 0.006), (e['wing'][0] - 0.010, e['wing'][1] - 0.012), e['wing'], 10)[1:]
        q = np.vstack([up, w])
        cut = len(up) / len(q)
        line(f'noya_{key}_lid{s}', q, s, face, ink, g, 0.0076, lambda t: (0.42 + 0.58 * (t / cut) ** 0.8) if t < cut else max(0.05, 1 - ((t - cut) / (1 - cut)) ** 1.25))
        line(f'noya_{key}_low{s}', lw, s, face, ink, g, 0.0036, lambda t: 0.60 + 0.40 * math.sin(math.pi * t))


def lens(name, ring, c, s, face, material, parent, bulge, rings=22):
    """얼굴의 곡면을 따라 놓은 아몬드꼴 유리. 가운데가 봉긋하고 가장자리는 살갗 밑으로 묻힌다."""
    _, n0 = face(s * c[0], c[1])
    n0 = Vector(n0)
    V, F, E = [], [], []
    N = len(ring)

    def put(q, r):
        p, _ = face(s * q[0], q[1])
        V.append(Vector(p) + n0 * (bulge * (1 - r ** 2.4) - 0.0016))
        E.append((q[0] - PUPIL[0], q[1] - PUPIL[1], r))
    put(c, 0.0)
    for k in range(1, rings + 1):
        r = k / rings
        for o in ring:
            put(c + (o - c) * r, r)
    F += [(0, 1 + (j + 1) % N, 1 + j) for j in range(N)]
    for k in range(rings - 1):
        a, b = 1 + k * N, 1 + (k + 1) * N
        F += [(a + j, a + (j + 1) % N, b + (j + 1) % N, b + j) for j in range(N)]
    if s < 0:
        F = [tuple(reversed(x)) for x in F]
    ob = L.mesh(name, V, F, material, parent)
    at = ob.data.attributes.new('eye', 'FLOAT_VECTOR', 'POINT')
    at.data.foreach_set('vector', np.array(E, np.float32).ravel())
    me = ob.data
    if me.polygons[0].normal.dot(n0) < 0:
        me.flip_normals()
    return ob


def line(name, q, s, face, material, g, r, k, up=0.0010):
    pts, rad = [], []
    for i, (x, z) in enumerate(q):
        p, n = face(s * x, z)
        pts.append(Vector(p) + Vector(n) * up)
        rad.append(max(0.04, k(i / (len(q) - 1))))
    return L.tube(name, pts, r, material, g, radii=rad)


def glass(key):
    """호박 유리: 위는 눈꺼풀 그늘, 아래로 금빛이 고이고 동공에서 결이 뻗는다. 자리는 lens가 적어 둔 'eye'(동공에서 잰 x, z와 가장자리까지의 비율)로 읽는다."""
    pw, ph = (0.0098, 0.0330) if key == 'chic' else (0.0230, 0.0440)
    m, n = L.new_mat('noya_glass_' + key, '#E09A22', rough=0.30, spec=0.35, coat=0.50, coat_rough=0.035, ior=1.5)
    if n is None:
        return m
    at = n.node('ShaderNodeAttribute')
    at.attribute_name = 'eye'
    sep = n.node('ShaderNodeSeparateXYZ')
    n.link(at.outputs['Vector'], L.sock(sep, 'Vector'))
    x, z, r = (L.sock(sep, a, True) for a in 'XYZ')
    col = n.ramp(n.math('MULTIPLY_ADD', z, 10.0, 0.58, clamp=True), [(0.0, '#FFD348'), (0.26, '#FFBB1C'), (0.55, '#F39A08'), (0.82, '#B96204'), (1.0, '#6B3402')])
    # 동공에서 뻗는 결
    ang = n.math('ARCTAN2', z, x)
    rad = n.math('SQRT', n.math('ADD', n.math('MULTIPLY', x, x), n.math('MULTIPLY', z, z)))
    cmb = n.node('ShaderNodeCombineXYZ')
    n.link(n.math('MULTIPLY', ang, 5.5), L.sock(cmb, 'X'))
    n.link(n.math('MULTIPLY', rad, 26.0), L.sock(cmb, 'Y'))
    fib = n.noise(L.sock(cmb, 'Vector', True), 3.2, 4, 0.62)
    col = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', fib, 0.50, clamp=True), 2.0, clamp=True), col, '#FFE07A')
    col = n.mix(n.math('MULTIPLY', n.math('SUBTRACT', 0.47, fib, clamp=True), 1.8, clamp=True), col, '#A85604')
    col = n.mix(n.math('POWER', n.math('MULTIPLY', n.math('SUBTRACT', r, 0.70, clamp=True), 3.33, clamp=True), 1.6), col, '#3A1703')      # 가장자리는 깊어진다
    ez = n.math('SUBTRACT', 1.0, n.math('POWER', n.math('DIVIDE', n.math('ABSOLUTE', z), ph), 1.6), clamp=True)
    pup = n.math('MULTIPLY', n.math('SUBTRACT', n.math('MULTIPLY', ez, pw), n.math('ABSOLUTE', x)), 600.0, clamp=True)
    col = n.mix(pup, col, '#080405')
    q = None                                                    # 창빛: 동공 곁의 부드러운 네모 하나
    for v, p0, half in ((x, 0.0270, 0.0085), (z, 0.0120, 0.0105)):
        e = n.math('ABSOLUTE', n.math('SUBTRACT', v, p0))
        a = n.math('MULTIPLY', n.math('SUBTRACT', half, e), 420.0, clamp=True)
        if v is x:
            a = n.math('MULTIPLY', a, n.math('MULTIPLY_ADD', n.math('SUBTRACT', e, 0.0008), 500.0, 0.25, clamp=True))
        q = a if q is None else n.math('MULTIPLY', q, a)
    q = n.math('MULTIPLY', q, 0.72)
    n.to('Base Color', n.mix(0.52, col, '#1A0A02'))
    n.to('Emission Color', n.mix(q, col, '#FFF4DC'))
    n.to('Emission Strength', n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', 1.0, pup), n.math('MULTIPLY_ADD', z, -7.0, 0.44, clamp=True)), n.math('MULTIPLY', q, 1.2)))
    return m
