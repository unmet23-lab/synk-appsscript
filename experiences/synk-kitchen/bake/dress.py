# 포장마차의 살림: 김 나는 어묵꼬치 통, 양은 주전자, 수저통, 포갠 그릇, 종이컵. 넓은 화면에서 조리대 양옆을 채운다
import math
import numpy as np
from mathutils import Vector
import shop as S
import food as FD
L = S.L
R = math.radians


def kettle(x, y, yaw=-10, k=1.0, fine=True):
    """양은 주전자. 둥근 배와 봉긋한 뚜껑, 배에서 휘어 오르는 주둥이, 위로 넘어가는 손잡이. fine이 거짓이면 앱에서 움직일 가벼운 모형"""
    g = L.empty('kettle', (x, y, 0.0), None, rot=(0, 0, R(yaw)))
    g.scale = (k,) * 3
    m = S.steel('yangeun', '#DDB463', rough=0.25, axis='R', brush=0.20, smudge=0.16, tint='#A87F3A')
    L.lathe('kettle_body', [(0.001, 0.351), (0.070, 0.350), (0.122, 0.343), (0.146, 0.335), (0.152, 0.326), (0.163, 0.317), (0.206, 0.289), (0.240, 0.233), (0.250, 0.165), (0.240, 0.090), (0.216, 0.030), (0.197, 0.006), (0.182, 0.0), (0.001, 0.0)], m, g, seg=120 if fine else 64, sub=int(fine), cap=False)
    L.lathe('kettle_lid', [(0, 0.399), (0.036, 0.397), (0.084, 0.385), (0.124, 0.364), (0.141, 0.352), (0.147, 0.344), (0.142, 0.338), (0.120, 0.336)], m, g, seg=96 if fine else 44, sub=int(fine), cap=False)
    bk = L.mat('bakelite', '#17171A', rough=0.30, spec=0.55, coat=0.35, coat_rough=0.12)
    L.lathe('kettle_knob', [(0, 0.452), (0.016, 0.451), (0.027, 0.443), (0.030, 0.431), (0.024, 0.418), (0.014, 0.408), (0.013, 0.394)], bk, g, seg=40 if fine else 18, sub=int(fine), cap=False)
    sp = L.tube('kettle_spout', [(0.170, 0, 0.085), (0.262, 0, 0.128), (0.322, 0, 0.215), (0.362, 0, 0.312), (0.398, 0, 0.345), (0.420, 0, 0.350)], 0.034, m, g, radii=[1.75, 1.45, 1.05, 0.82, 0.74, 0.80])
    ho = L.cyl('kettle_hole', 0.0205, 0.004, L.mat('soot', '#050404', rough=0.9, spec=0.1), g, (0.4215, 0, 0.3503), seg=32)          # 주둥이의 까만 구멍
    ho.rotation_euler = (0, R(77), 0)
    H = [(-0.172, 0, 0.268), (-0.218, 0, 0.372), (-0.176, 0, 0.516), (0.0, 0, 0.590), (0.176, 0, 0.516), (0.218, 0, 0.372), (0.172, 0, 0.268)]
    ba = L.tube('kettle_bail', H, 0.0110, m, g)
    gr = L.tube('kettle_grip', [(-0.105, 0, 0.528), (-0.050, 0, 0.548), (0.050, 0, 0.548), (0.105, 0, 0.528)], 0.0200, bk, g)
    for s in (-1, 1):
        L.ball(f'kettle_rivet{s}', 0.020, m, g, (s * 0.186, 0, 0.276), (0.5, 1, 1), seg=24 if fine else 10, rings=14 if fine else 6)
    if not fine:
        for o, res, u in ((sp, 4, 5), (ba, 2, 5), (gr, 3, 3)):
            o.data.bevel_resolution, o.data.splines[0].resolution_u = res, u
    return g


def dashi():
    m, n = L.new_mat('dashi', '#B0742E', rough=0.05, spec=0.5, coat=0.5, coat_rough=0.02)
    if n is None:
        return m
    v = n.coord('Object')
    n.to('Base Color', n.ramp(n.noise(v, 5.5, 4, 0.55), [(0.32, '#7C4A17'), (0.55, '#B0742E'), (0.75, '#C99047')]))
    n.to('Normal', n.bump(n.noise(v, 8.0, 3, 0.5, 0.4), 0.30, 0.012))
    return m


def skewer(k, base, lean, yaw, wide=0.108, folds=3.3, run=0.36, up=0.09):
    """접어 꿴 어묵 하나. 넓은 띠가 앞뒤로 물결치며 나무 꼬치를 감는다"""
    rng = np.random.default_rng(700 + k)
    a = Vector((math.sin(lean) * math.cos(yaw), math.sin(lean) * math.sin(yaw), math.cos(lean)))
    w = a.cross(Vector((0.28 * rng.normal(), -1, 0))).normalized()          # 띠의 너비 쪽
    d = w.cross(a).normalized()                                             # 물결치는 쪽(카메라 쪽)
    b = Vector(base)
    L.tube(f'stick{k}', [b, b + a * 0.3, b + a * (up + run + 0.150)], 0.0074, S.birch('stick', '#DDBE8E'), None, res=5)
    N, C, V, F = 150, 12, [], []
    ph = rng.random() * 6.28
    for i in range(N + 1):
        t = i / N
        q = 2 * math.pi * folds * t + ph
        s = math.sin(q)
        amp = 0.034 * (0.86 + 0.18 * math.sin(t * 5 + k))
        c = b + a * (up + run * t + 0.010 * math.cos(q) * 0.6) + d * (math.copysign(abs(s) ** 0.82, s) * amp)
        half = wide / 2 * (1 + 0.05 * math.sin(q * 0.5 + 1) + 0.03 * math.sin(t * 17 + k))
        for j in range(C + 1):
            u = j / C * 2 - 1
            V.append(c + w * (u * half) + d * (0.0050 * u * u * math.sin(t * 9 + k)) + a * (0.006 * u * math.sin(t * 6 + k * 2)))
    for i in range(N):
        for j in range(C):
            p = i * (C + 1) + j
            F.append((p, p + 1, p + C + 2, p + C + 1))
    ob = L.mesh(f'fold{k}', V, F, FD.eomuk_mats()[0])
    so = ob.modifiers.new('so', 'SOLIDIFY')
    so.thickness, so.offset = 0.0125, 0
    bv = ob.modifiers.new('bv', 'BEVEL')
    bv.width, bv.segments = 0.0045, 3
    return ob


def odeng(x, y, w=0.86, d=0.86, h=0.20):
    """네모난 어묵 국물 통. 가운데에 칸막이가 있고 꼬치가 비스듬히 서 있다"""
    st = S.steel('tank', '#C6C9CD', rough=0.22, axis='X', brush=0.16, smudge=0.12)
    P = [S.rr(w - 0.024, d - 0.024, 0.050, 0.0), S.rr(w - 0.024, d - 0.024, 0.050, h - 0.030), S.rr(w - 0.004, d - 0.004, 0.055, h - 0.014), S.rr(w + 0.010, d + 0.010, 0.058, h - 0.004), S.rr(w + 0.006, d + 0.006, 0.056, h + 0.004),
         S.rr(w - 0.030, d - 0.030, 0.045, h + 0.003), S.rr(w - 0.044, d - 0.044, 0.042, h - 0.006), S.rr(w - 0.050, d - 0.050, 0.040, 0.030), S.rr(0.02, 0.02, 0.005, 0.030)]
    S.loft('tank', P, st, None, (x, y, 0), cap='last')
    L.rbox('tank_div', (0.012, d - 0.052, h - 0.040), 0.005, st, None, (x, y, (h - 0.010) / 2 + 0.016), segments=4)
    z = h - 0.046
    q = S.rr(w - 0.049, d - 0.049, 0.040, z)
    L.mesh('dashi', q, [tuple(range(len(q)))], dashi(), None, (x, y, 0))
    # 무 토막과 다시마
    mu = L.mat('radish', '#EADFC4', rough=0.35, spec=0.45, sss=0.6)
    for i, (dx, dy, a) in enumerate([(-0.24, -0.24, 0.3), (0.13, -0.27, -0.2), (0.27, -0.20, 0.5)]):
        c = L.cyl(f'radish{i}', 0.066, 0.040, mu, None, (x + dx, y + dy, z - 0.002), bevel=0.010, seg=48)
        c.rotation_euler = (0.16, -0.12, a)
    ke = L.mat('kelp', '#23361F', rough=0.22, spec=0.55, coat=0.5, coat_rough=0.08)
    k = L.rbox('kelp', (0.120, 0.090, 0.007), 0.003, ke, None, (x - 0.09, y - 0.23, z + 0.003), rot=(0.05, 0.06, 0.6), segments=3)
    del k
    for i, (dx, dy, ln, yw, up) in enumerate([(-0.300, 0.05, 0.34, 1.9, 0.10), (-0.205, 0.11, 0.30, 1.6, 0.13), (-0.110, 0.04, 0.36, 1.2, 0.09), (0.095, 0.08, 0.33, 1.9, 0.12), (0.200, 0.12, 0.29, 1.5, 0.10), (0.300, 0.05, 0.36, 1.2, 0.13), (-0.250, -0.10, 0.44, 1.8, 0.04), (0.245, -0.08, 0.46, 1.3, 0.05)]):
        skewer(i, (x + dx, y + dy, 0.034), ln, yw, up=up)
    # 국자 하나가 걸쳐 있다
    return z


def spoons(x, y):
    """수저통: 스테인리스 통에 숟가락과 젓가락"""
    st = S.steel('spoonjar', '#C4C7CB', rough=0.20, axis='Z', brush=0.10, smudge=0.12)
    z0 = S.LEDGE['z']
    L.lathe('spoonjar', [(0.001, 0.012), (0.074, 0.012), (0.080, 0.020), (0.083, 0.196), (0.086, 0.203), (0.090, 0.200), (0.089, 0.190), (0.085, 0.010), (0.078, 0.0), (0.001, 0.0)][::-1], st, None, (x, y, z0), seg=72, sub=1, cap=False)
    sp = S.steel('spoonmetal', '#D2D4D7', rough=0.14, axis='Z', brush=0.04, smudge=0.10)
    rng = np.random.default_rng(5)
    for i in range(6):
        a = 2.4 * i + 0.4
        bx, by = 0.030 * math.cos(a), 0.030 * math.sin(a)
        tx, ty = 0.076 * math.cos(a), 0.066 * math.sin(a)
        ln = 0.360 + 0.035 * rng.random()
        L.tube(f'sp{i}', [(x + bx, y + by, z0 + 0.03), (x + (bx + tx) / 2, y + (by + ty) / 2, z0 + ln * 0.5), (x + tx, y + ty, z0 + ln)], 0.0062, sp, None, res=5)
        h = L.ball(f'spb{i}', 1.0, sp, None, (x + tx * 1.10, y + ty * 1.10, z0 + ln + 0.040), (0.034, 0.010, 0.050), seg=36, rings=22)
        h.rotation_euler = (0.15 * math.sin(a), 0.20 * math.cos(a), rng.normal() * 0.5)
    for i in range(5):
        a = 1.7 * i + 1.1
        L.tube(f'cs{i}', [(x - 0.02 * math.cos(a), y - 0.02 * math.sin(a), z0 + 0.03), (x + 0.062 * math.cos(a), y + 0.052 * math.sin(a), z0 + 0.375 + 0.03 * rng.random())], 0.0052, sp, None, res=4)


def bowls(x, y, n=4):
    """씻어 포개 놓은 그릇"""
    for i in range(n):
        g = S.bowl((x + 0.004 * math.sin(i * 2.1), y + 0.004 * math.cos(i * 1.7), S.LEDGE['z'] + 0.006 + i * 0.036), 0.92, f'pile{i}')
        g.rotation_euler = (0.010 * math.sin(i * 3), 0.012 * math.cos(i * 2), i)


def cups(x, y, n=6):
    """엎어 쌓은 종이컵"""
    m = L.mat('papercup', '#F4EFE5', rough=0.72, spec=0.3)
    for i in range(n):
        z = S.LEDGE['z'] + i * 0.019
        L.lathe(f'papercup{i}', [(0, z + 0.141), (0.046, z + 0.141), (0.049, z + 0.146), (0.052, z + 0.143), (0.0665, z + 0.012), (0.071, z + 0.010), (0.072, z + 0.004), (0.068, z + 0.001), (0.064, z + 0.004)], m, None, (x + 0.002 * math.sin(i * 2), y, 0), seg=56, sub=1, cap=False)


def dress(lay):
    """이 구도에 놓을 살림을 모두 놓는다. 김이 오를 자리를 돌려준다"""
    steam = []
    d = lay.get('dress') or {}
    if 'kettle' in d:
        kettle(*d['kettle'])
    if 'odeng' in d:
        x, y = d['odeng'][:2]
        z = odeng(x, y)
        steam.append([x, y - 0.05, z + 0.03, 0.30])
    if 'spoons' in d:
        spoons(*d['spoons'])
    if 'bowls' in d:
        bowls(*d['bowls'])
    if 'cups' in d:
        cups(*d['cups'])
    return steam
