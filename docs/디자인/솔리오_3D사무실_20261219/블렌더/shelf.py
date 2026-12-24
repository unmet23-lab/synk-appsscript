"""친구들 머리 위의 벽 선반과, 사장님이 실제로 해낸 일마다 하나씩 놓이는 물건 여덟(2026-12-23). office.py가 부른다.
물건은 저마다 제 자리가 있다. 아직 해내지 못한 일의 자리는 비어 있고, 해낸 날 그 물건이 놓인다."""
import math
import numpy as np
from mathutils import Vector
import lib3d as L
import friends as FR

X0, W, TOP, DEPTH = -0.19, 2.16, 1.66, 0.25      # 왼쪽 끝, 너비, 윗면의 높이, 깊이
SIZES = dict(reply=.31, back=.19, quote=.21, hand=.23, paid=.28, post=.24, ten=.19, safe=.17)      # 왼쪽부터의 차례와 차지하는 너비
ORDER = tuple(SIZES)
GAP = (W - 0.10 - sum(SIZES.values())) / (len(SIZES) - 1)


def spot(name, wall):
    x = X0 + 0.05
    for k, w in SIZES.items():
        if k == name:
            return Vector((x + w / 2, wall - 0.125, TOP))
        x += w + GAP


def board(wall):
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    L.rbox('shelf', (W, DEPTH, 0.038), 0.012, L.oak('X'), None, (X0 + W / 2, wall - DEPTH / 2, TOP - 0.019))
    for x in (X0 + 0.30, X0 + W - 0.30):
        L.rbox('shelf_v', (0.026, 0.009, 0.150), 0.003, brass, None, (x, wall - 0.0045, TOP - 0.038 - 0.075))
        L.rbox('shelf_h', (0.026, DEPTH - 0.05, 0.009), 0.003, brass, None, (x, wall - (DEPTH - 0.05) / 2, TOP - 0.038 - 0.0045))


def loop(name, pts, half, m, parent, loc=(0, 0, 0), rot=(0, 0, 0)):
    """폭이 있는 리본 한 가닥. pts는 (x, z)의 길이고 폭은 앞뒤(y)다"""
    V = [(x, s * half * k, z) for x, z, k in pts for s in (-1, 1)]
    F = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(pts) - 1)]
    ob = L.mesh(name, V, F, m, parent, loc, subsurf=2)
    ob.rotation_euler = rot
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness = 0.004
    return ob


def leaf(name, m, parent, at, yaw, up, size, fold=0.30):
    """가운데가 접힌 둥근 잎 한 장. yaw는 바라보는 쪽, up은 들린 각"""
    N, V, F = 13, [], []
    for i in range(N):
        u = i / (N - 1)
        w = 0.36 * math.sin(math.pi * u ** 0.78) ** 0.85 + 0.004
        z = 0.16 * math.sin(math.pi * u * 0.9)
        for k in (-1, -0.5, 0, 0.5, 1):
            V.append((u * size, k * w * size, (z + fold * abs(k) * w) * size))
    for i in range(N - 1):
        for k in range(4):
            a = 5 * i + k
            F.append((a, a + 5, a + 6, a + 1))
    ob = L.mesh(name, V, F, m, parent, at, subsurf=2)
    ob.rotation_euler = (0, -math.radians(up), math.radians(yaw))
    so = ob.modifiers.new('s', 'SOLIDIFY')
    so.thickness = 0.0035
    return ob


# ───────────── 물건 여덟
def reply(g):
    """첫 답장: 산호색 봉인을 찍은 편지"""
    e = L.empty('k_reply', (0, 0.052, 0.110), g, rot=(math.radians(76), 0, math.radians(-4)))
    e.scale = (1.24,) * 3
    paper = L.mat('envelope', '#F6F0E4', rough=0.8, spec=0.25)
    L.rbox('k_reply_b', (0.25, 0.172, 0.012), 0.004, paper, e)
    fold = L.mat('envelope_fold', '#E6DCCA', rough=0.85, spec=0.2)
    f = L.mesh('k_reply_f', [(-0.120, 0.082, 0.0062), (0.120, 0.082, 0.0062), (0.016, -0.014, 0.0100), (-0.016, -0.014, 0.0100)], [(0, 3, 2, 1)], fold, e, smooth=False)
    f.modifiers.new('s', 'SOLIDIFY').thickness = 0.0016
    L.cyl('k_reply_s', 0.024, 0.008, L.mat('seal_big', '#DD6B58', rough=0.42, coat=0.35, coat_rough=0.2), e, (0, -0.010, 0.0125), bevel=0.003, seg=48)
    L.cyl('k_reply_t', 0.015, 0.002, L.mat('seal_in', '#C95A48', rough=0.5), e, (0, -0.010, 0.0168), bevel=0.0008, seg=48)


def back(g):
    """다시 온 손님: 막 돋은 새싹 화분"""
    cream = L.mat('cream', '#EFE7DA', rough=0.42, spec=0.45, coat=0.18, coat_rough=0.25)
    L.lathe('k_back_p', FR.smooth_prof([(0.076, 0.118), (0.070, 0.1165), (0.073, 0.095), (0.068, 0.045), (0.056, 0.004), (0.048, 0.0)], 22), cream, g, seg=72)
    L.cyl('k_back_so', 0.069, 0.012, L.mat('soil', '#4A3A2E', rough=1), g, (0, 0, 0.102))
    green = L.mat('sproutleaf', '#8CB55E', rough=0.45, spec=0.4, coat=0.1, sss=0.15, sss_radius=(0.5, 1.0, 0.25), sss_scale=0.02)
    L.tube('k_back_st', [(0, 0, 0.10), (0.004, -0.002, 0.13), (-0.002, 0, 0.165), (0.002, 0, 0.190)], 0.0052, green, g, res=4)
    leaf('k_back_l', green, g, (0, 0, 0.184), 196, 26, 0.112)
    leaf('k_back_r', green, g, (0.001, 0, 0.188), -14, 34, 0.100)


def quote(g):
    """첫 견적: 도장을 찍은 견적서 한 장"""
    L.rbox('k_quote_b', (0.150, 0.080, 0.030), 0.009, L.oak('X'), g, (0, 0, 0.015))
    c = L.empty('k_quote', (0, 0.004, 0.022), g, rot=(math.radians(-9), 0, math.radians(3)))
    L.rbox('k_quote_p', (0.196, 0.008, 0.264), 0.003, L.mat('paper', '#F7F1E5', rough=0.85, spec=0.25), c, (0, 0, 0.132))
    dark, soft = L.mat('k_ink', '#4B463F', rough=0.8), L.mat('k_line', '#CDBFA8', rough=0.9)
    for w, z, m, h in ((0.092, 0.228, dark, 0.016), (0.150, 0.186, soft, 0.009), (0.150, 0.160, soft, 0.009), (0.118, 0.134, soft, 0.009), (0.066, 0.062, dark, 0.013)):
        L.rbox('k_quote_l', (w, 0.002, h), 0.001, m, c, (-0.076 + w / 2, -0.0046, z))
    s = L.cyl('k_quote_s', 0.031, 0.005, L.mat('k_stamp', '#F2B92E', rough=0.45, coat=0.25), c, (0.052, -0.0060, 0.070), rot=(math.radians(90), 0, 0), bevel=0.0015, seg=48)
    return s


def hand(g):
    """첫 건넴: 리본을 맨 상자"""
    b = L.empty('k_hand', (0, -0.004, 0), g, rot=(0, 0, math.radians(17)))
    kraft = L.mat('k_box', '#EBDCC2', rough=0.72, spec=0.3)
    red = L.mat('k_ribbon', '#DD6B58', rough=0.38, spec=0.45, sheen=0.35, sheen_tint='#FFD9CF')
    L.rbox('k_hand_b', (0.180, 0.180, 0.130), 0.006, kraft, b, (0, 0, 0.065))
    L.rbox('k_hand_t', (0.200, 0.200, 0.044), 0.007, kraft, b, (0, 0, 0.146))
    for sx, sy in ((0.034, 0.1834), (0.1834, 0.034)):
        L.rbox('k_hand_r', (sx, sy, 0.131), 0.0015, red, b, (0, 0, 0.0657))
    for sx, sy in ((0.034, 0.2036), (0.2036, 0.034)):
        L.rbox('k_hand_q', (sx, sy, 0.0472), 0.0015, red, b, (0, 0, 0.1462))
    lp = [(0.004, 0.006, .55), (0.022, 0.026, .8), (0.050, 0.050, 1), (0.078, 0.052, 1.1), (0.090, 0.030, 1.1), (0.074, 0.010, 1), (0.040, 0.004, .8), (0.006, 0.002, .55)]
    for s, r in ((1, -8), (-1, 8)):
        loop('k_hand_l', [(s * x, z, k) for x, z, k in lp], 0.021, red, b, (0, -0.002, 0.168), (0, 0, math.radians(r)))
        loop('k_hand_e', [(s * x, z, k) for x, z, k in ((0.004, 0.006, .6), (0.026, 0.012, .9), (0.052, 0.005, 1), (0.074, 0.003, 1.05))], 0.016, red, b, (0, -0.010, 0.168), (0, 0, math.radians(-s * 42)))
    L.ball('k_hand_k', 0.0165, red, b, (0, -0.004, 0.178), scale=(1.05, 1.1, 0.8), seg=32, rings=20)


def paid(g):
    """첫 입금: 동전을 문 돼지 저금통"""
    p = L.empty('k_paid', (0.012, 0, 0), g, rot=(0, 0, math.radians(27)))
    pink = L.mat('k_pig', '#E8A396', rough=0.30, spec=0.5, coat=0.55, coat_rough=0.12, sss=0.06, sss_radius=(1.0, 0.35, 0.25), sss_scale=0.02)
    ears = [('chain', [(-0.086, s * 0.050, 0.186), (-0.098, s * 0.062, 0.214)], [0.022, 0.011]) for s in (-1, 1)]
    legs = [('chain', [(x, y, 0.070), (x, y, 0.020)], [0.030, 0.026]) for x in (-0.062, 0.066) for y in (-0.048, 0.048)]
    L.clay('k_pig_b', [('ball', (0.006, 0, 0.122), (0.124, 0.096, 0.090)), ('ball', (-0.078, 0, 0.138), (0.074, 0.074, 0.070)),
                       ('chain', [(-0.128, 0, 0.128), (-0.160, 0, 0.126)], [0.040, 0.034])] + ears + legs, 0.0045, 7, pink, p)
    dark = L.mat('k_pigink', '#3A2622', rough=0.35, coat=0.4)
    for s in (-1, 1):
        L.ball('k_pig_n', 0.0066, dark, p, (-0.1915, s * 0.013, 0.129), scale=(0.45, 1, 1.25), seg=24, rings=16)
        L.ball('k_pig_e', 0.0088, dark, p, (-0.133, s * 0.049, 0.168), seg=24, rings=16)
    L.tube('k_pig_t', [(0.124, 0, 0.140), (0.142, 0.004, 0.150), (0.150, 0.014, 0.164), (0.140, 0.012, 0.174), (0.134, 0, 0.166), (0.144, -0.008, 0.156), (0.158, -0.006, 0.160)], 0.0062, pink, p, res=5)
    L.rbox('k_pig_s', (0.066, 0.011, 0.010), 0.004, dark, p, (0.010, 0, 0.2095))
    L.cyl('k_pig_c', 0.043, 0.0085, L.mat('brass', '#D2AC62', rough=0.28, metal=1.0), p, (0.010, 0, 0.231), rot=(math.radians(90), 0, 0), bevel=0.002, seg=64)


def post(g):
    """첫 홍보글: 남색 확성기"""
    navy = L.mat('k_navy', '#4A4674', rough=0.36, spec=0.5, coat=0.35, coat_rough=0.15)
    cream = L.mat('cream', '#EFE7DA', rough=0.42, spec=0.45, coat=0.18, coat_rough=0.25)
    tilt = math.radians(17.5)
    d = Vector((-0.90 * math.cos(tilt), -0.44 * math.cos(tilt), math.sin(tilt))).normalized()       # 나팔이 옆에서 보이게 왼쪽 앞을 본다
    h = L.empty('k_post', Vector((0.088, 0.036, 0.040)), g)
    h.rotation_mode = 'QUATERNION'
    h.rotation_quaternion = d.to_track_quat('Z', 'Y')
    L.lathe('k_post_o', FR.smooth_prof([(0.0985, 0.200), (0.094, 0.190), (0.071, 0.140), (0.052, 0.088), (0.041, 0.040), (0.038, 0.0), (0.034, -0.014), (0.026, -0.018)], 34), navy, h, seg=80)
    L.lathe('k_post_i', FR.smooth_prof([(0.0935, 0.2012), (0.082, 0.180), (0.058, 0.130), (0.038, 0.090), (0.014, 0.078)], 22), cream, h, seg=80, cap=True)
    ring = [(0.0965 * math.cos(a), 0.0965 * math.sin(a), 0.2015) for a in np.linspace(0, 2 * math.pi, 40, endpoint=False)]
    L.tube('k_post_r', ring, 0.0062, cream, h, cyclic=True, res=6)
    brass = L.mat('brass', '#D2AC62', rough=0.28, metal=1.0)
    L.cyl('k_post_c', 0.0415, 0.012, brass, h, (0, 0, 0.004), bevel=0.003, seg=64)
    up = (h.rotation_quaternion.inverted() @ Vector((0.0, 0.0, 1.0)))
    up = Vector((up.x, up.y, 0)).normalized()
    pts = [up * r + Vector((0, 0, z)) for r, z in ((0.040, 0.030), (0.064, 0.030), (0.080, 0.048), (0.084, 0.080), (0.076, 0.104), (0.058, 0.110))]
    L.tube('k_post_h', pts, 0.0082, navy, h, res=6)


def ten(g):
    """열 번째 주문: 가게 종"""
    brass = L.mat('k_gold', '#DDB25A', rough=0.17, metal=1.0)
    L.cyl('k_ten_b', 0.090, 0.020, L.mat('k_base', '#24262B', rough=0.4, coat=0.3), g, (0, 0, 0.010), bevel=0.005, seg=80)
    L.lathe('k_ten_d', FR.smooth_prof([(0.010, 0.110), (0.034, 0.1065), (0.060, 0.090), (0.0755, 0.062), (0.080, 0.036), (0.085, 0.0275), (0.0835, 0.0235)], 30), brass, g, seg=96)
    L.cyl('k_ten_s', 0.0066, 0.030, brass, g, (0, 0, 0.120), bevel=0.001, seg=32)
    L.ball('k_ten_k', 0.0150, brass, g, (0, 0, 0.138), scale=(1, 1, 0.72), seg=40, rings=24)


def safe(g):
    """첫 점검: 검은 자물쇠"""
    p = L.empty('k_safe', (0, 0.004, 0), g, rot=(0, 0, math.radians(-14)))
    black = L.mat('k_black', '#1B1B1E', rough=0.34, spec=0.5, coat=0.35, coat_rough=0.18)
    brass = L.mat('k_gold', '#DDB25A', rough=0.17, metal=1.0)
    L.rbox('k_safe_b', (0.150, 0.066, 0.124), 0.024, black, p, (0, 0, 0.062), segments=8)
    L.tube('k_safe_u', [(-0.044, 0, 0.112), (-0.044, 0, 0.140), (-0.044, 0, 0.164), (-0.036, 0, 0.194), (0, 0, 0.212), (0.036, 0, 0.194), (0.044, 0, 0.164), (0.044, 0, 0.140), (0.044, 0, 0.112)], 0.0118, brass, p, res=8)
    L.cyl('k_safe_k', 0.0215, 0.006, brass, p, (0, -0.0335, 0.066), rot=(math.radians(90), 0, 0), bevel=0.0018, seg=48)
    ink = L.mat('k_hole', '#0C0C0D', rough=0.7)
    L.cyl('k_safe_h', 0.0070, 0.003, ink, p, (0, -0.0362, 0.071), rot=(math.radians(90), 0, 0), seg=32)
    L.rbox('k_safe_i', (0.0062, 0.003, 0.018), 0.001, ink, p, (0, -0.0362, 0.060))


MAKE = dict(reply=reply, back=back, quote=quote, hand=hand, paid=paid, post=post, ten=ten, safe=safe)


def put(name, wall):
    g = L.empty('KEEP_' + name, spot(name, wall))
    MAKE[name](g)
    return g
