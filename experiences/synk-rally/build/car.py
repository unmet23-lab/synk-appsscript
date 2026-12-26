# 몽글의 차. 어느 회사의 차도 닮지 않게, 어린이 페달차와 조약돌에서 시작해 새로 빚었다.
#   python experiences/synk-rally/build/car.py          가까이에서 볼 차(car.bin)
#   python experiences/synk-rally/build/car.py --먼     멀리 있는 친구들의 차(car-far.bin). 같은 모양을 성기게 짓는다
#   python experiences/synk-rally/build/car.py --점     아주 멀거나 한꺼번에 많이 보일 때의 차(car-dot.bin). 더 성기게 짓는다
import os, sys
import numpy as np
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shape as S
from shape import V

DOT = '--점' in sys.argv; FAR = DOT or '--먼' in sys.argv; K = 3.3 if DOT else 2.0 if FAR else 1.0; HOP = 3 if DOT else 2
if FAR:          # 칸은 넓게, 둘레는 성기게, 줄은 한 점씩 건너
    _nets, _lathe, _tube = S.nets, S.lathe, S.tube; thin = lambda a: np.asarray(a)[np.unique(np.r_[0:len(a):HOP, len(a) - 1])] if np.ndim(a) and len(a) > 6 else a
    S.nets = lambda f, lo, hi, step: _nets(f, lo, hi, step * (K if step > .04 else 2.2 if DOT else 1.45)); S.lathe = lambda prof, seg, *a, **k: _lathe(prof[::2] + prof[-1:] if DOT and len(prof) > 5 and len(prof) % 2 == 0 else prof, max(7 if DOT else 9, int(seg / K)), *a, **k)
    S.tube = lambda path, r, sides=8, closed=False: _tube(np.asarray(path)[::HOP] if closed else thin(path), r if closed or not np.ndim(r) else thin(r), max(3 if DOT else 4, int(sides / K)), closed=closed)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets')
PAINT, CHROME, RUBBER, FELT, WOOD, LAMP, TAIL, GLASS, PLATE, CREAM = range(10)
AX, RR = 1.10, .36          # 앞뒤 바퀴 자리, 바퀴 반지름
EYE = (.645, .615, -1.715)    # 앞등의 가운데
BUD = (.660, .600, 1.700)     # 뒷등이 앉는 둥근 꼭지


def shell(p):
    q = p * V(1, 1, 1); ax = np.abs(q[..., 0]); m = np.stack([ax, q[..., 1], q[..., 2]], -1)
    # 몸통: 코는 낮고 둥글고, 꼬리는 배처럼 모인다
    b = S.ellipsoid(m, (0, .50, .02), (.80, .345, 1.80)); b = S.join(b, S.rbox(m, (0, .46, .10), (.70, .235, 1.18), .22), .22)
    b = S.join(b, S.ellipsoid(m, (.70, .50, -AX - .02), (.29, .405, .62)), .16)       # 앞바퀴 덮개
    b = S.join(b, S.ellipsoid(m, (.70, .53, AX + .02), (.30, .40, .68)), .18)         # 뒷바퀴 덮개
    b = S.join(b, S.ellipsoid(m, (0, .74, -.52), (.56, .17, .50)), .16)               # 계기판 앞 둔덕
    b = S.join(b, S.ellipsoid(m, (0, .62, 1.02), (.66, .235, .74)), .14)              # 뒤로 매끈하게 흘러내리는 꼬리
    b = S.cut(b, S.ellipsoid(m, (0, 1.00, .16), (.66, .50, .70)), .07)                # 타는 자리
    b = S.join(b, S.pill(m, (BUD[0], BUD[1], 1.40), BUD, .128), .10)
    return m, S.join(b, S.pill(m, (EYE[0], EYE[1], -1.30), (EYE[0], EYE[1], -1.60), .160), .15)            # 앞등이 앉는 둥근 통


WELL = {-AX: RR + .048, AX: RR + .055}          # 바퀴집의 반지름
def hull(p):
    m, b = shell(p)
    b = S.cut(b, S.drum(m, (EYE[0], EYE[1], -1.84), 'z', .30, .125, .02), .030)
    b = S.cut(b, S.drum(m, (.88, RR - .012, -AX), 'x', WELL[-AX], .25, .02), .016); b = S.cut(b, S.drum(m, (.88, RR - .012, AX), 'x', WELL[AX], .25, .02), .016)
    b = S.cut(b, S.ellipsoid(m, (0, .47, -1.84), (.30, .085, .13)), .03)              # 코의 숨구멍
    b = S.cut(b, m[..., 1] - .17, .10)                                              # 바닥
    return b


def whole(p):
    m = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); return np.minimum(hull(p), np.minimum(S.drum(m, (.80, RR, -AX), 'x', RR, .13, .05), S.drum(m, (.82, RR, AX), 'x', RR, .15, .05)))


B = S.Bag()
def lip(z0, R, n):
    """겉과 바퀴집이 만나는 금"""
    a = np.linspace(-.42, np.pi + .42, n); y, z = RR - .012 + np.sin(a) * R, z0 + np.cos(a) * R; lo, hi = np.full(n, .62), np.full(n, 1.10)
    for _ in range(26): x = (lo + hi) / 2; inside = shell(np.stack([x, y, z], -1))[1] < 0; lo, hi = np.where(inside, x, lo), np.where(inside, hi, x)
    return np.stack([lo, y, z], -1)[(hi > .66) & (y > .185)]


P, N, T = S.nets(hull, (-1.12, .06, -1.95), (1.12, 1.24, 1.95), .054); ao = S.dome(P, N, whole)
# 금 가까이의 점은 금에 붙인다. 성긴 모형에서도 바퀴집 테두리가 매끈하다
edge = np.concatenate([lip(z, R, 400) for z, R in WELL.items()]); edge = np.concatenate([edge, edge * V(-1, 1, 1)]); d, i = cKDTree(edge).query(P); near = d < .030; P[near] = edge[i[near]]; N[near] = S.grad(lambda q: shell(q)[1], P[near]); ao[near] = 1; T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2])]; B.add((P, N, T), PAINT, ao)
# 바퀴: 도톰한 고무, 크림빛 옆줄, 나무 바퀴통과 크롬 뚜껑. 뼈 1,2는 앞바퀴 3,4는 뒷바퀴
for i, (x, z, w) in enumerate(((-.80, -AX, .125), (.80, -AX, .125), (-.82, AX, .145), (.82, AX, .145))):
    o = 1 if x > 0 else -1; tr = [(.20, -w * .9), (.25, -w), (.31, -w * .96), (.345, -w * .74), (RR, -w * .4), (RR, w * .4), (.345, w * .74), (.31, w * .96), (.25, w), (.20, w * .9)]
    B.add(S.lathe(tr, 28, 'x', (x, RR, z)), RUBBER, .8, 0, i + 1); B.add(S.lathe([(.225, 0), (.25, .016), (.285, .012), (.30, 0)][::o], 28, 'x', (x - o * -w * 1.0, RR, z)), CREAM, .9, 0, i + 1)
    B.add(S.lathe([(.0, .045), (.10, .042), (.17, .026), (.205, -.02)][::1 if o < 0 else 1], 24, 'x', (x + o * w * .84, RR, z)), WOOD, .85, 0, i + 1); B.add(S.lathe([(.0, .05), (.045, .044), (.072, .018), (.078, 0)], 16, 'x', (x + o * w * 1.12, RR, z)), CHROME, 1, 0, i + 1)
arc = lambda a, b, n: [a + (b - a) * i / (n - 1) for i in range(n)]
# 바퀴집 테: 겉과 바퀴집이 만나는 금을 따라 가는 크롬 줄을 두른다
for z0, R in WELL.items():
    for s in (-1, 1): B.add(S.tube(lip(z0, R, 46) * V(s, 1, 1), .017, 8), CHROME, .95)
# 앞뒤 범퍼: 둥근 크롬 막대 하나
for z0, y, w, deep in ((-1.865, .345, .80, .30), (1.93, .40, .84, .36)):
    s = np.sign(z0); path = [(w * np.sin(t), y, z0 - s * deep * (1 - np.cos(t * 1.0)) * 1.5) for t in arc(-1.25, 1.25, 25)]; r = np.full(25, .047); r[[0, -1]] = .012; r[[1, -2]] = .036; B.add(S.tube(path, r, 10), CHROME, .9)
    if s > 0:
        for x in (-.34, .34): B.add(S.tube([(x, y, z0 + s * .0), (x, y, z0 - s * .30)], .026, 6), CHROME, .5)
# 앞등과 뒷등. 뒷등은 꼭지의 겉을 재서 그 위에 얹는다
def skin(x, y, lo=1.4, hi=2.2):
    for _ in range(30): m = (lo + hi) / 2; lo, hi = (m, hi) if hull(V(x, y, m)[None])[0] < 0 else (lo, m)
    return lo
TOP = skin(BUD[0], BUD[1]); SIDE = min(skin(BUD[0] + .112 * np.cos(q), BUD[1] + .112 * np.sin(q)) for q in np.linspace(0, 2 * np.pi, 16)); print('뒷등 꼭지', round(TOP, 3), '둘레', round(SIDE, 3))
for x in (-.60, .60):
    e = V(np.sign(x) * EYE[0], EYE[1], EYE[2]); B.add(S.lathe([(.0, -.074), (.05, -.068), (.095, -.050), (.130, -.018), (.140, .012)], 32, 'z', e), LAMP); a = np.arange(40) / 40 * 2 * np.pi
    B.add(S.tube(np.stack([e[0] + .150 * np.cos(a), e[1] + .150 * np.sin(a), np.full(40, e[2] + .002)], -1), .023, 10, closed=True), CHROME)
    t = V(np.sign(x) * BUD[0], BUD[1], SIDE + .012); h = TOP - t[2] + .020; B.add(S.lathe([(.0, h), (.040, h * .95), (.075, h * .76), (.100, h * .42), (.110, .0)], 28, 'z', t), TAIL); m = B.P[-1]; m[:, 2] = t[2] * 2 - m[:, 2]; B.N[-1][:, 2] *= -1; B.T[-1] = B.T[-1][:, [0, 2, 1]]
    B.add(S.tube(np.stack([t[0] + .117 * np.cos(a), t[1] + .117 * np.sin(a), np.full(40, t[2] - .002)], -1), .019, 9, closed=True), CHROME)
# 이름판: 뒤 한가운데. 글자는 화면에서 새긴다
def plate(p): return S.rbox(p, (0, .56, 1.800), (.255, .098, .020), .018)
P, N, T = S.nets(plate, (-.32, .42, 1.74), (.32, .70, 1.86), .034); B.add((P, N, T), PLATE)
# 자리: 도톰한 펠트 의자 둘과 뒤판, 운전대
def seats(p): m = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1); return S.join(S.rbox(m, (.30, .50, .22), (.27, .10, .32), .09), S.rbox(m, (.30, .66, .60), (.27, .16, .085), .08), .06)
P, N, T = S.nets(seats, (-.60, .36, -.16), (.60, 1.06, .72), .058); B.add((P, N, T), FELT, S.dome(P, N, lambda q: np.minimum(seats(q), hull(q))))
tilt = lambda p: p @ np.array([[1, 0, 0], [0, .80, .60], [0, -.60, .80]])
# 운전대는 앞에서 보아 앞창 아래에 숨는다. 눈 밑에 걸리면 입처럼 읽힌다(친구들은 입이 없다)
P, N, T = S.nets(lambda p: S.ring(tilt(p - V(-.285, .70, -.20)), (0, 0, 0), 'z', .145, .019), (-.48, .52, -.38), (-.09, .88, 0), .026); B.add((P, N, T), RUBBER, .7)
B.add(S.tube([(-.285, .70, -.20), (-.285, .56, -.42)], .018, 6), CHROME, .5)
# 앞유리: 낮고 둥근 크롬 테와 유리
wind = lambda t: (np.sin(t) * .62, .80 + .215 * np.cos(t) ** .62, -.36 - .20 * np.cos(t) + .0); rim = [wind(t) for t in arc(-1.52, 1.52, 33)]; B.add(S.tube(rim, .019, 7), CHROME)
base = [(np.sin(t) * .62, .80, -.36 - .20 * np.cos(t)) for t in arc(-1.52, 1.52, 33)]; G = np.array([[r, b] for r, b in zip(rim, base)]).reshape(-1, 3); g = np.array([[(np.sin(t), .25, -np.cos(t))] * 2 for t in arc(-1.52, 1.52, 33)]).reshape(-1, 3); g /= np.linalg.norm(g, axis=1, keepdims=True); B.add((G, g, np.array([q for i in range(32) for q in ((2 * i, 2 * i + 1, 2 * i + 2), (2 * i + 1, 2 * i + 3, 2 * i + 2))])), GLASS)
# 짐받이와 배기통, 안테나
for x in (-.27, .27):          # 배기통: 짧고 굵게, 끝은 도르르 말리고 속은 까맣다
    B.add(S.lathe([(.044, -.34), (.046, -.03), (.056, .006), (.060, .024), (.055, .038), (.046, .032), (.043, .004)], 18, 'z', (x, .238, 1.745)), CHROME, .85); B.add(S.lathe([(.043, .004), (.022, -.004), (.0, -.006)], 14, 'z', (x, .238, 1.745)), RUBBER, .25)
B.add(S.tube([(.70, .80, 1.18), (.74, 1.20, 1.26), (.76, 1.66, 1.30)], [.011, .008, .006], 5), CHROME, 1, 0, 5)
os.makedirs(OUT, exist_ok=True); to = os.path.join(OUT, 'car-dot.bin' if DOT else 'car-far.bin' if FAR else 'car.bin'); B.save(to); S.squeeze(to)
