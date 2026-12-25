# 말이 되는 골목 — 가방 속 천과 귀퉁이 단추. 화면을 똑바로 보고 굽는다.
# node <bake.mjs> …/ui.py -- <cloth,disc,card|all> <곱기 px/u> <표본> <나갈 폴더>
import sys, os, math, traceback
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy                                            # noqa: E402
import felt as Q                                      # noqa: E402
from felt import L, say                               # noqa: E402
import props as P                                     # noqa: E402
from things import solid                              # noqa: E402
from tiles import slab                                # noqa: E402

NAVY, CREAM = '#22315F', '#F1E5CF'
CLOTHS = {'cloth_t': (1.84, 1.84, 0.62), 'cloth_w': (4.26, 1.16, 0.60)}      # 너비, 키, 집게 사이의 간격


def cloth(name, W, H, gap, ppu, sm, out):
    """줄에 걸린 넓은 천. 집게 사이가 처지고, 아래로 갈수록 주름이 너울진다."""
    f, h = Q.pair('cl', NAVY, 0.16, 3.2)
    nx, nz = int(W / 0.012), int(H / 0.012)
    r = 0.075
    pegs = max(2, round(W / gap))

    def at(u, v):
        """u 0~1 왼쪽에서 오른쪽, v 0~1 위에서 아래. 돌려주는 것은 앞이 -y인 자리"""
        x, z = (u - 0.5) * W, (0.5 - v) * H
        k = u * pegs
        sag = 0.011 * math.sin(math.pi * (k % 1)) ** 2 * (1 - v) ** 3
        w = u * pegs * math.pi * 2 + 0.7 + 0.5 * math.sin(v * 2.6 + u * 4)
        fold = (math.sin(w) + 0.35 * math.sin(2 * w + 1.1)) * (0.012 + 0.040 * v) + 0.022 * math.sin(u * 7.3 + v * 3.1) * v + 0.006 * math.sin(u * 23 + v * 9)
        hem = 0.007 * math.sin(u * 9.4 + 0.6) * v
        return x + 0.006 * math.sin(v * 5 + u * 3), -fold, z - sag + hem
    V, F, on = [], [], {}
    for j in range(nz + 1):
        for i in range(nx + 1):
            u, v = i / nx, j / nz
            x, z = (u - 0.5) * W, (0.5 - v) * H
            ax, az = max(0, abs(x) - (W / 2 - r)), max(0, abs(z) - (H / 2 - r))
            if math.hypot(ax, az) > r + 0.004:                       # 모서리를 둥글게 도린다
                continue
            on[(i, j)] = len(V)
            V.append(at(u, v))
    for j in range(nz):
        for i in range(nx):
            q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
            if all(c in on for c in q):
                F.append([on[c] for c in q])
    ob = L.mesh('cloth', V, F, f)
    so = ob.modifiers.new('t', 'SOLIDIFY')
    so.thickness, so.offset = 0.020, 1
    sm_ = ob.modifiers.new('s', 'SMOOTH')
    sm_.factor, sm_.iterations = 0.5, 3
    ob = solid(ob)
    Q.fuzz(ob, 52000, 0.015, 0.00046, h, None, front=True, far=False, lift=0.12, seed=3)
    Q.fuzz(ob, 1500, 0.034, 0.0007, h, None, front=True, far=False, lift=0.16, curl=1.5, seed=8, name='b')
    # 바깥 두 줄 박음질: 천의 너울을 따라간다
    for k, inset in enumerate((0.036, 0.058)):
        path = [(x, z) for x, _, z in Q.rr_path(0, 0, W - inset * 2, H - inset * 2, r - inset * 0.7, 0, m=10)]
        full = []
        for a, b in zip(path, path[1:] + path[:1]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02))
            full += [(a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n) for t in range(n)]
        pts = []
        for x, z in full:
            p = at(x / W + 0.5, 0.5 - z / H)
            pts.append((p[0], p[1] - 0.0235, p[2]))
        Q.dashes(f'd{k}', pts, L.mat(f'th{k}', CREAM if k == 0 else '#8C9BCB', rough=0.8, sheen=0.4), on=0.034, off=0.022, r=0.0036, lift=0.003, closed=True, seed=3 + k)
    m = 0.06
    P.shoot(name, W + m, H + m, 0, 0, ppu, sm, out)


R = 0.128
ICONS = {
    # 소리: 나팔과 물결 둘 / 소리 끔: 나팔과 가위표 / 장면: 조각 넷 / 닫기: 가위표
    'u_snd': [('horn',), ('arc', 0.012, 0.030), ('arc', 0.012, 0.056)],
    'u_off': [('horn',), ('line', (0.020, 0.024), (0.062, -0.024)), ('line', (0.020, -0.024), (0.062, 0.024))],
    'u_map': [('four',)],
    'u_shut': [('line', (-0.040, 0.040), (0.040, -0.040)), ('line', (-0.040, -0.040), (0.040, 0.040))],
}


def tube(pts, r, material, name='ln'):
    parts = []
    for a, b in zip(pts, pts[1:]):
        n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / (r * 0.3)))
        parts += [('ball', (a[0] + (b[0] - a[0]) * t / n, 0, a[1] + (b[1] - a[1]) * t / n), (r, r * 0.8, r)) for t in range(n + 1)]
    return L.clay(name, parts, r * 0.16, 6, material, None, (0, 0, 0), lump=r * 0.1, lump_scale=0.9 / r)


def disc(name, ppu, sm, out):
    f, h = Q.pair('di', NAVY, 0.14, 6.0)
    g, gh = Q.pair('dc', CREAM, 0.06, 9.0)
    b = slab('b', R * 2, R * 2, R * 0.999, 0.026, f)
    Q.fuzz(b, 90000, 0.012, 0.0004, h, None, front=False, far=False, lift=0.12, seed=5)
    Q.fuzz(b, 3000, 0.026, 0.0006, h, None, front=False, far=False, lift=0.14, curl=1.4, seed=9, name='b')
    Q.dashes('d', [((R - 0.019) * math.cos(a), -0.0138, (R - 0.019) * math.sin(a)) for a in np.linspace(0, math.tau, 72, endpoint=False)], L.mat('dt', '#8C9BCB', rough=0.8, sheen=0.4), on=0.017, off=0.013, r=0.0026, lift=0.002, closed=True, seed=3)
    made = []
    for part in ICONS[name]:
        if part[0] == 'horn':
            pts = [(-0.066, 0.017), (-0.044, 0.017), (-0.012, 0.042), (-0.012, -0.042), (-0.044, -0.017), (-0.066, -0.017)]
            V = [(x, y, z) for y in (-0.010, 0.006) for x, z in pts]
            n = len(pts)
            F = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))] + [(j, n + j, n + (j + 1) % n, (j + 1) % n) for j in range(n)]
            o = L.mesh('horn', V, F, g)
            rm = o.modifiers.new('r', 'REMESH')
            rm.mode, rm.voxel_size = 'VOXEL', 0.0014
            s = o.modifiers.new('s', 'SMOOTH')
            s.factor, s.iterations = 0.5, 6
            made.append(solid(o))
        if part[0] == 'arc':
            _, cx, r = part
            made.append(tube([(cx - 0.012 + r * math.cos(a), r * math.sin(a)) for a in np.linspace(-0.86, 0.86, 14)], 0.0072, g))
        if part[0] == 'line':
            made.append(tube([part[1], part[2]], 0.0105, g))
        if part[0] == 'four':
            for i, c in enumerate(('#D9604C', '#F1E5CF', '#DDA63C', '#2F7F92')):
                cf, ch = Q.pair(f'fo{i}', c, 0.10, 8.0)
                o = slab('q', 0.058, 0.058, 0.014, 0.014, cf)
                o.location = ((-0.036, 0.036)[i % 2], -0.018, (0.036, -0.036)[i // 2])
                Q.fuzz(o, 180000, 0.006, 0.0003, ch, None, front=False, far=False, lift=0.16, seed=i + 2)
    for i, o in enumerate(made):
        o.location = (0, -0.018, 0)
        Q.fuzz(o, 240000, 0.005, 0.00028, gh, None, front=False, far=False, lift=0.22, seed=i + 4)
    m = 0.04
    P.shoot(name, R * 2 + m, R * 2 + m, 0, 0, ppu, sm, out)


def card(ppu, sm, out):
    """장면 하나를 담는 헝겊. 그림은 브라우저가 이미 구운 것들로 얹는다."""
    W, H = 0.78, 0.60
    f, h = Q.pair('ca', '#31457F', 0.12, 4.0)
    b = slab('b', W, H, 0.070, 0.024, f)
    Q.fuzz(b, 80000, 0.013, 0.0004, h, None, front=False, far=False, lift=0.12, seed=6)
    Q.fuzz(b, 2400, 0.028, 0.0006, h, None, front=False, far=False, lift=0.14, curl=1.4, seed=9, name='b')
    Q.dashes('d', Q.rr_path(0, 0, W - 0.046, H - 0.046, 0.050, -0.0128, m=10), L.mat('ct', '#A9B6DF', rough=0.8, sheen=0.4), on=0.026, off=0.017, r=0.0030, lift=0.0025, closed=True, seed=3)
    P.shoot('card', W + 0.04, H + 0.04, 0, 0, ppu, sm, out)


if __name__ == '__main__':
    a = sys.argv[sys.argv.index('--') + 1:]
    what, ppu, sm, out = a[0].split(','), float(a[1]), int(a[2]), a[3]
    L.reset()
    P.lights()
    jobs = []
    if 'disc' in what or 'all' in what:
        jobs += [lambda n=n: disc(n, ppu, sm, out) for n in ICONS]
    if 'card' in what or 'all' in what:
        jobs.append(lambda: card(ppu, sm, out))
    if 'cloth' in what or 'all' in what:
        jobs += [lambda n=n, q=q: cloth(n, *q, ppu, sm, out) for n, q in CLOTHS.items()]
    for j in jobs:
        try:
            j()
        except Exception:
            traceback.print_exc()
    say('끝')
