# 짓고 있는 자동차 경주(LEVEL 옷)의 차를 같은 식으로 곱게 빚어 넘긴다. 원본: experiences/synk-rally/level/build/car.py
#   python 굽기/차모형.py <나갈 폴더>   → 차.npz
import os, sys, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import shape as S
from shape import V
AX, RR = 1.07, .345
def pebble(p, c, r, k):
    r, k = V(*r), V(*k); q = np.abs((p - V(*c)) / r) + 1e-9; z = (q ** k).sum(-1); n = z ** (1 / 2.6); g = np.sqrt(((k * q ** (k - 1) / r) ** 2).sum(-1)) * z ** (1 / 2.6 - 1) / 2.6; return (n - 1) / np.maximum(g, .55 / r.min())
def solid(p):
    m = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); low = pebble(m, (0, .47, .02), (.91, .40, 1.80), (3.0, 2.5, 2.9))
    return S.join(low, pebble(m, (0, .78, .14), (.71, .48, 1.12), (2.6, 2.3, 2.5)), .22)
def body(p):
    m = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); b = solid(p)
    for z in (-AX, AX): b = S.cut(b, S.drum(m, (.90, RR - .02, z), 'x', RR + .075, .27, .10), .12)
    return S.cut(b, m[..., 1] - .165, .12)
P, N, T = S.nets(body, (-1.05, .06, -2.0), (1.05, 1.40, 2.0), .026)
wheels = []
for x, z in ((-.79, -AX), (.79, -AX), (-.79, AX), (.79, AX)):
    o, w = 1 if x > 0 else -1, .125; tr = [(.10, -w), (.24, -w), (.315, -w * .92), (.340, -w * .62), (RR, -w * .2), (RR, w * .2), (.340, w * .62), (.315, w * .92), (.24, w), (.10, w)]
    wheels.append(('rubber', S.lathe(tr, 96, 'x', (x, RR, z)))); wheels.append(('hub', S.lathe([(.0, .040), (.10, .037), (.158, .022), (.180, -.012)], 64, 'x', (x + o * w, RR, z))))
out = {'bP': P, 'bN': N, 'bT': T}
for i, (k, (p, n, t)) in enumerate(wheels): out[f'w{i}_{k}_P'], out[f'w{i}_{k}_T'] = p, t
np.savez_compressed(os.path.join(sys.argv[1], '차.npz'), **out); print(P.shape, T.shape, P.min(0), P.max(0))
