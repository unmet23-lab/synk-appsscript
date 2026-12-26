# 끝 장면의 지도: 남색 펠트 판에 남산과 한강과 시내를 오려 붙였다. 달린 길은 게임이 이 위에 실땀과 작은 등으로 놓는다.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/map.py -- <나갈 폴더> <letters.npz> [--빨리] [이름…]
# 판은 벽에 건 것처럼 세워 짓는다. 가로 x -5..5, 세로 z -6.5..6.5, 앞이 -y. 길이 지나는 자리는 end.mjs의 WAY와 짝이다.
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards as C, felt as F, lib3d as L
from things import CREAM, PI, bake, iron, paper
import shape as S

W, H, NAVY, CORAL = 10.0, 13.0, '#223158', '#C8574A'


# ───────────── 오려 내는 본(2차원 거리)
def disc(cx, cz, r): return lambda x, z: np.hypot(x - cx, z - cz) - r


def rect(cx, cz, w, h, r=.08):
    def f(x, z): a, b = np.abs(x - cx) - w / 2 + r, np.abs(z - cz) - h / 2 + r; return np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
    return f


def poly(pts, r=.0):
    P = np.array(pts, float); Q = np.roll(P, -1, 0)
    def f(x, z):
        d, s = np.full(x.shape, 1e9), np.ones(x.shape)
        for (ax, az), (bx, bz) in zip(P, Q):
            ex, ez, wx, wz = bx - ax, bz - az, x - ax, z - az; t = np.clip((wx * ex + wz * ez) / (ex * ex + ez * ez + 1e-12), 0, 1); d = np.minimum(d, np.hypot(wx - ex * t, wz - ez * t))
            c = np.stack([z >= az, z < bz, ex * wz > ez * wx]); s = np.where(c.all(0) | (~c).all(0), -s, s)
        return s * d - r
    return f


def any_(*fs): return lambda x, z: np.minimum.reduce([f(x, z) for f in fs])
def less(a, b): return lambda x, z: np.maximum(a(x, z), -b(x, z))


def soft(k, *fs):
    def f(x, z):
        d = fs[0](x, z)
        for g in fs[1:]: e = g(x, z); h = np.maximum(k - np.abs(d - e), 0) / k; d = np.minimum(d, e) - h * h * h * k / 6
        return d
    return f


def cut(M, key, sdf, box, front, depth, c, r=.07, step=.05, dens=1500, hair=.066, tag='all'):
    """본대로 오려 낸 도톰한 펠트 한 장. front는 겉이 판의 가운데에서 앞으로 나온 만큼"""
    x0, z0, x1, z1 = box; half = depth / 2; y = -(front - half)
    def f(p): q = np.stack([sdf(p[..., 0], p[..., 2]) + r, np.abs(p[..., 1] - y) - (half - r)], -1); return np.sqrt((np.maximum(q, 0) ** 2).sum(-1)) + np.minimum(q.max(-1), 0) - r
    P, _, T = S.nets(f, (x0 - .1, y - half - .06, z0 - .1), (x1 + .1, y + half + .06, z1 + .1), step); ob = L.mesh(key, P.tolist(), T.tolist(), F.wool(c)); y1 = y - half + .06
    if dens: F.fuzz(ob, c, dens=dens, length=hair, radius=min(.0050, hair * .075), lift=.42, curl=1.3, keep=lambda q: q[:, 1] < y1 + depth * .7)
    M.tag(tag, ob); return ob


def sew(M, key, path, y, c=CREAM, on=.26, off=.17, r=.036, tag='all'):
    M.tag(tag, F.rods(key, F.running([(x, -y - .030, z) for x, z in path], (0, -1, 0), on, off, r=r), r, c))


def text(M, key, s, size, x, z, y, c=CREAM, tag='all'): M.tag(tag, F.word(key, s, size, (x, -y, z), c, .11, thick=.052))


def pom(M, key, x, z, r, c, y, rng):
    """실뭉치 나무"""
    M.tag('all', L.tube(key + 't', [(x, -y, z - r * 1.5), (x, -y, z)], r * .16, F.wood('Z', '#7C5338')))
    for i in range(7):
        a = i / 6 * 2 * PI; q = 0 if i == 6 else r * .52; o = L.ball(f'{key}{i}', r * (.62 if i == 6 else .50), F.wool(F.shade(c, .86 + .26 * rng.random())), None, (x + math.cos(a) * q, -y - .06 - (.10 if i == 6 else 0), z + math.sin(a) * q), (1, .72, 1), 26, 18); F.fuzz(o, c, dens=3200, length=.085, radius=.005, lift=.6, curl=1.5); M.tag('all', o)


def pane(M, key, x, z, w, h, y, c='#FFC98A', p=1.5):
    y += .034
    o = L.mesh(key, [(x - w / 2, -y, z - h / 2), (x + w / 2, -y, z - h / 2), (x + w / 2, -y, z + h / 2), (x - w / 2, -y, z + h / 2)], [(0, 1, 2, 3)], L.glow('pane' + c, c, p), smooth=False); o.lightgroup = 'shop'; M.tag('all', o)
    M.tag('all', L.tube(key + 'f', [(q[0] + x, -y - .012, q[1] + z) for q in L.rrect(w + .05, h + .05, .03, 3)], .024, F.wood('X', '#6E4527'), cyclic=True)); C.light('POINT', (x, -y - .30, z), 1.1, size=.12, group='shop')


def house(M, key, x, z, w, h, wall, roof, cols=2, rows=2, flat=False, y=.30):
    """작은 집 한 채. x는 가운데, z는 땅"""
    cut(M, key, rect(x, z + h / 2, w, h, .10), (x - w / 2, z, x + w / 2, z + h), y, .20, wall)
    if flat: cut(M, key + 'r', rect(x, z + h + .02, w + .16, .20, .09), (x - w / 2 - .1, z + h - .1, x + w / 2 + .1, z + h + .14), y + .09, .20, roof)
    else: cut(M, key + 'r', poly([(x - w / 2 - .20, z + h - .05), (x + w / 2 + .20, z + h - .05), (x + w * .20, z + h + w * .40), (x - w * .20, z + h + w * .40)], .05), (x - w / 2 - .3, z + h - .12, x + w / 2 + .3, z + h + w * .40 + .08), y + .10, .20, roof)
    for i in range(cols):
        for j in range(rows): pane(M, f'{key}w{i}{j}', x + (i - (cols - 1) / 2) * w / cols * .92, z + h * (j + .62) / rows - .02, w / cols * .50, h / rows * .46, y + .012)


def eaves(x, z, w, h, up=.16):
    """처마 끝이 들린 기와지붕의 본"""
    n = 14; low = [(x + (i / n - .5) * w, z + up * abs(2 * i / n - 1) ** 2.2) for i in range(n + 1)]; return poly([*low, (x + w * .40, z + h), (x - w * .40, z + h)], .03)


def giwa_line(M, key, x, z, w, h, y, up=.16, n=7):
    M.tag('all', F.rods(key, [((x + (i / (n - 1) - .5) * w * .80, -y, z + h - .06), (x + (i / (n - 1) - .5) * w * .92, -y, z + up * abs(2 * i / (n - 1) - 1) ** 2.2 + .09)) for i in range(n)], .034, '#6F7C8C'))


river = lambda x: .35 - .10 * x + .35 * math.sin(x * .6 + .4)


def board(M):
    rng = np.random.default_rng(5); ground = .15
    cut(M, 'bed', rect(0, 0, W, H, .95), (-W / 2, -H / 2, W / 2, H / 2), ground, .30, NAVY, r=.13, step=.075, dens=1500, hair=.080)
    sew(M, 'edge', [*L.rrect(W - .66, H - .66, .70, 14), L.rrect(W - .66, H - .66, .70, 14)[0]], ground, on=.30, off=.20, r=.042)
    # 하늘: 달과 실땀 별과 구름
    cut(M, 'moon', disc(3.35, 5.05, .66), (2.6, 4.3, 4.1, 5.8), .30, .16, '#F2E2BE'); sew(M, 'mo', [(3.35 + math.cos(a) * .52, 5.05 + math.sin(a) * .52) for a in np.linspace(0, 2 * PI, 40)], .30, '#D9B877', .13, .10, .022)
    for i, (x, z, r) in enumerate(((3.12, 5.22, .13), (3.58, 4.92, .10), (3.42, 5.35, .07))): cut(M, f'cr{i}', disc(x, z, r), (x - r, z - r, x + r, z + r), .325, .06, '#DCC48F', r=.025, step=.03, dens=0)
    for i, (x, z) in enumerate(((-.3, 5.72), (1.3, 5.35), (2.15, 4.25), (4.25, 3.95), (.85, 4.55), (4.3, 2.3))): M.tag('all', F.rods(f'star{i}', [((x - .11, -ground - .01, z), (x + .11, -ground - .01, z)), ((x, -ground - .02, z - .11), (x, -ground - .02, z + .11))], .024, '#E9E2D2'))
    cut(M, 'cloud', soft(.18, disc(1.35, 5.75, .20), disc(1.68, 5.83, .27), disc(2.05, 5.76, .21), rect(1.70, 5.66, 1.0, .20, .10)), (1.0, 5.4, 2.4, 6.2), .25, .10, '#5A6C9E', r=.045)
    # 남산: 겹겹의 능선과 성곽, 꼭대기의 탑
    ridge = lambda a, s, b: (lambda x: b + sum(k * math.exp(-((x - m) / w) ** 2) for k, m, w in a) + s * math.sin(x * 2.3))
    hills = [('h1', '#2F5648', ridge([(2.65, -2.35, 1.75), (.95, .75, 1.5)], .05, 1.95), -4.55, 2.30, 1.30, .27), ('h2', '#44735A', ridge([(1.75, -3.55, 1.35), (1.15, -.35, 1.35)], .05, 1.75), -4.58, 1.85, 1.24, .37), ('h3', '#628F64', ridge([(.75, -3.6, 1.1), (.55, -1.0, 1.0), (.45, 1.0, .9)], .04, 1.62), -4.60, 2.05, 1.18, .47)]
    for key, c, top, a, b, low, y in hills:
        xs = np.linspace(a, b, 40); f = poly([*[(x, top(x) - .55 * max(0, (x - b + .8) / .8) ** 2 * (top(x) - low)) for x in xs], (b, low + .1), *[(x, low + .05 * math.sin(x * 3)) for x in np.linspace(b, a, 14)]], .06); cut(M, key, f, (a - .1, low - .2, b + .1, 5.2), y, .14, c, step=.055)
        sew(M, key + 's', [(x, top(x) - .20 - .55 * max(0, (x - b + .8) / .8) ** 2 * (top(x) - low)) for x in xs[2:-5]], y, F.shade(c, 1.55), .16, .14, .022)
    t1 = hills[0][2]
    for x in [*np.arange(-4.25, -2.9, .30), *np.arange(-1.55, .75, .30)]: M.tag('all', F.box(f'wall{x:.2f}', (.255, .14, .20 + .07 * (round(x * 10) % 2)), (float(x), -.30, t1(x) + .06), F.shade('#B4ABA2', .86 + .24 * rng.random()), .05, dens=1500, length=.05))
    x, z = -2.35, t1(-2.35) - .06
    cut(M, 'tw1', poly([(x - .13, z), (x + .13, z), (x + .075, z + .92), (x - .075, z + .92)], .02), (x - .2, z - .05, x + .2, z + 1), .36, .15, '#EFE4D0', step=.035); cut(M, 'tw2', rect(x, z + .98, .62, .17, .07), (x - .4, z + .85, x + .4, z + 1.1), .42, .19, CORAL, step=.035); cut(M, 'tw3', rect(x, z + 1.15, .46, .15, .06), (x - .3, z + 1.05, x + .3, z + 1.25), .40, .17, '#EFE4D0', step=.035); M.tag('all', L.tube('tw4', [(x, -.30, z + 1.2), (x, -.30, z + 1.66)], .030, iron()))
    pane(M, 'twl', x, z + .985, .46, .06, .425, '#FFD49A', 2.0); b = L.ball('twb', .055, paper('red', '#FF5A3C', 2.4, 5), None, (x, -.30, z + 1.70), (1, 1, 1), 18, 12); b.lightgroup = 'shop'; M.tag('all', b)
    for i, (px, pz, k) in enumerate(((-4.15, 2.75, 1.0), (-3.72, 1.95, .85), (-1.72, 2.35, .9), (.62, 2.18, .85), (1.42, 1.75, .8), (-2.75, 1.72, .8), (-.12, 1.66, .75))): c = F.shade('#2C5A45', .88 + .3 * rng.random()); cut(M, f'pn{i}', any_(poly([(px - .28 * k, pz), (px + .28 * k, pz), (px, pz + .52 * k)], .03), poly([(px - .21 * k, pz + .28 * k), (px + .21 * k, pz + .28 * k), (px, pz + .74 * k)], .03)), (px - .4, pz - .1, px + .4, pz + .9), .60, .13, c, r=.045, step=.035); M.tag('all', F.bar(f'pt{i}', (.07, .07, .20), (px, -.54, pz - .08), 'Z', '#6E4527'))
    text(M, 'l1', '남산', .60, -3.62, 3.42, .52)
    # 터널: 둥근 돌 어귀
    hx, hz = 3.02, 2.72; cut(M, 'tb', soft(.25, disc(hx, hz + .10, .98), rect(hx, hz - .34, 2.1, .60, .20)), (hx - 1.15, hz - .75, hx + 1.15, hz + 1.2), .27, .14, '#3E6B55')
    cut(M, 'td', any_(disc(hx, hz, .46), rect(hx, hz - .30, .92, .62, .05)), (hx - .5, hz - .65, hx + .5, hz + .5), .30, .08, '#141B30', r=.03, dens=700)
    for i in range(9): a = PI * (i + .5) / 9; o = F.box(f'ts{i}', (.215, .16, .27), (hx + math.cos(a) * .60, -.32, hz + math.sin(a) * .60), F.shade('#B4ABA2', .84 + .26 * rng.random()), .06, dens=1500, length=.05, rot=(0, -a + PI / 2, 0)); M.tag('all', o)
    for s in (-1, 1):
        for j in range(2): M.tag('all', F.box(f'tp{s}{j}', (.26, .16, .28), (hx + s * .60, -.32, hz - .16 - j * .30), F.shade('#B4ABA2', .84 + .26 * rng.random()), .06, dens=1500, length=.05))
    # 한강: 물빛 천과 물결 실땀, 작은 배
    n = 44; xs = np.linspace(-5.0, 5.0, n); band = lambda k: [(x, river(x) + k + .05 * math.sin(x * 4.1 + k * 5)) for x in xs]
    inside = rect(0, 0, W - .06, H - .06, .92); rv = poly([*band(.80), *band(-.80)[::-1]], .04); cut(M, 'river', lambda x, z: np.maximum(rv(x, z), inside(x, z)), (-5, -1.4, 5, 2.0), .25, .12, '#3A6BA5', r=.045, step=.06)
    for i, k in enumerate((.50, .18, -.16, -.50)): p = [(x, river(x) + k + .055 * math.sin(x * 5.2 + i * 1.9)) for x in np.linspace(-4.65, 4.65, 90)]; sew(M, f'wv{i}', p, .25, ['#8FBCE0', '#6E9FD0', '#9CC6E6', '#6E9FD0'][i], .22, .30 + .06 * i, .024)
    text(M, 'l2', '한강', .62, -1.35, river(-1.35) + .02, .30)
    bx, bz = .72, river(.72) - .10; cut(M, 'boat', poly([(bx - .36, bz + .12), (bx + .36, bz + .12), (bx + .22, bz - .12), (bx - .22, bz - .12)], .04), (bx - .5, bz - .25, bx + .5, bz + .3), .38, .15, CORAL, step=.035); cut(M, 'sail', poly([(bx - .02, bz + .20), (bx + .30, bz + .22), (bx - .02, bz + .68)], .02), (bx - .1, bz + .1, bx + .4, bz + .8), .34, .08, '#F3E6CF', r=.03, step=.03); M.tag('all', F.bar('mast', (.045, .045, .72), (bx - .05, -.31, bz + .42), 'Z', '#7A4E2C')); pane(M, 'bl', bx - .20, bz + .02, .09, .07, .39)
    # 다리: 물을 건너는 푸른 철교
    a, b = np.array([3.52, 1.62]), np.array([3.02, -1.18]); d = (b - a) / np.linalg.norm(b - a); q = np.array([-d[1], d[0]]); at = lambda t, s: tuple(a + (b - a) * t + q * s)
    cut(M, 'deck', poly([at(0, -.30), at(1, -.30), at(1, .30), at(0, .30)], .03), (2.5, -1.4, 4.1, 1.9), .33, .12, '#39456B', r=.04)
    for s in (-1, 1): cut(M, f'rl{s}', poly([at(-.01, s * .42), at(1.01, s * .42), at(1.01, s * .34), at(-.01, s * .34)], .03), (2.4, -1.5, 4.2, 1.95), .42, .18, '#6C97CF', r=.04, step=.04)
    for i in range(10): t = (i + .5) / 10; p, r_ = at(t, -.38), at(t, .38); M.tag('all', F.rods(f'tie{i}', [((p[0], -.355, p[1]), (p[0] + (r_[0] - p[0]) * .22, -.355, p[1] + (r_[1] - p[1]) * .22)), ((r_[0], -.355, r_[1]), (r_[0] + (p[0] - r_[0]) * .22, -.355, r_[1] + (p[1] - r_[1]) * .22))], .040, '#A9C4E6'))
    # 시내: 불 켜진 작은 집들, 숭례문, 시장 천막, 실뭉치 나무
    house(M, 'c1', -2.02, -3.28, .92, .78, '#D9A05B', '#8E4A3C', 2, 1); house(M, 'c2', .34, -3.10, .72, 1.12, '#C97B6B', '#5B6B86', 2, 3, True); house(M, 'c3', 1.22, -3.42, .86, .86, '#EBDDC4', '#3F6B5C', 2, 2); house(M, 'c4', 2.12, -3.38, .66, 1.36, '#7FA0B8', '#46587A', 2, 3, True); house(M, 'c5', -4.05, -5.62, .84, 1.06, '#C97B6B', '#46587A', 2, 2, True); house(M, 'c6', 3.98, -3.72, .74, .74, '#E3C27E', '#8E4A3C', 1, 1); house(M, 'c7', 1.42, -6.02, .90, .72, '#7FA0B8', '#8E4A3C', 2, 1); house(M, 'c8', 2.62, -6.05, .72, .92, '#EBDDC4', '#5B6B86', 2, 2, True)
    gx, gz = -1.55, -5.75; cut(M, 'gb', less(rect(gx, gz + .36, 2.05, .74, .06), any_(disc(gx, gz + .28, .27), rect(gx, gz + .05, .54, .50, .02))), (gx - 1.1, gz - .1, gx + 1.1, gz + .8), .32, .22, '#A79F97', step=.04); cut(M, 'gd', any_(disc(gx, gz + .28, .30), rect(gx, gz + .08, .60, .40, .02)), (gx - .35, gz - .15, gx + .35, gz + .6), .16, .05, '#141B30', r=.02, dens=0); sew(M, 'gs', [(gx - .95, gz + .52), (gx + .95, gz + .52)], .32, '#D8CFC4', .13, .09, .020)
    for k, (z0, w, h) in enumerate(((.92, 2.15, .40), (1.62, 1.55, .42))): cut(M, f'gw{k}', rect(gx, gz + z0 - .08, w * .72, .28, .03), (gx - w / 2, gz + z0 - .3, gx + w / 2, gz + z0 + .1), .32, .16, CORAL, step=.04); [pane(M, f'gp{k}{i}', gx + (i - 1.5) * w * .165, gz + z0 - .10, w * .10, .13, .328) for i in range(4)]; cut(M, f'gr{k}', eaves(gx, gz + z0, w, h), (gx - w / 2 - .1, gz + z0 - .1, gx + w / 2 + .1, gz + z0 + h + .1), .46, .22, '#4A5667', step=.04); giwa_line(M, f'gl{k}', gx, gz + z0, w, h, .47)
    mx, mz = .28, -5.92; cut(M, 'mk', rect(mx, mz + .22, .92, .46, .05), (mx - .5, mz - .05, mx + .5, mz + .5), .28, .16, '#7A4E2C', dens=0); pane(M, 'mkp', mx, mz + .30, .74, .22, .29)
    for i in range(5): cut(M, f'ma{i}', any_(rect(mx + (i - 2) * .21, mz + .62, .21, .28, .02), disc(mx + (i - 2) * .21, mz + .48, .105)), (mx + (i - 2) * .21 - .12, mz + .34, mx + (i - 2) * .21 + .12, mz + .80), .44, .16, CORAL if i % 2 == 0 else '#F3E6CF', r=.035, step=.03)
    for i, (px, pz, r, c) in enumerate(((-4.32, -3.10, .30, '#E8A3B4'), (-2.98, -2.98, .24, '#6F9C62'), (-.92, -2.88, .27, '#E8A3B4'), (3.02, -3.12, .24, '#6F9C62'), (4.42, -5.35, .28, '#E8A3B4'), (-3.02, -5.62, .27, '#7FA968'), (3.55, -5.98, .24, '#6F9C62'), (-.42, -5.92, .20, '#7FA968'), (-4.42, .0 - 1.35, .24, '#6F9C62'), (1.60, -.98 - .45, .22, '#7FA968'))): pom(M, f'pm{i}', px, pz, r, c, .22, rng)
    text(M, 'l3', '시내', .56, 3.72, -2.42, .27)
    C.light('AREA', (0, -9.0, 8.5), 1750, size=5.0, aim=(0, 0, -.4), group='lamp'); C.light('AREA', (-4, -10, -5), 260, size=6.0, aim=(0, 0, 0), group='lamp')
    M.card('all', (0, -.30, 0), (1, 0, 0), (0, 0, 1), W + .30, H + .30, 104, 'all', lift=3, depth=6)


def key_light(): C.light('AREA', (-.8, -3.2, 3.0), 190, size=1.6, aim=(0, 0, 0), group='lamp')


def stitch(M):
    """길에 놓는 한 땀"""
    key_light(); M.tag('all', F.rods('s', [((-.150, 0, 0), (.150, 0, 0))], .052, CREAM, sides=14)); M.card('all', (0, 0, 0), (1, 0, 0), (0, 0, 1), .40, .16, 420, 'all', depth=2)


def bulb(M):
    """말 하나마다 달리는 작은 종이등"""
    r = .20; key_light(); m = paper('hanji2', '#FFC58A', 1.55, 26); b = L.ball('b', r, m, None, (0, 0, 0), (1, 1, 1.06), 48, 32); b.lightgroup = 'shop'; M.tag('all', b)
    for i in range(-2, 3): h = i / 3 * r * 1.06; q = r * math.sqrt(1 - (i / 3) ** 2); M.tag('all', L.tube(f'r{i}', [(math.cos(a) * q, math.sin(a) * q, h) for a in np.linspace(0, 2 * PI, 40)[:-1]], .0065, L.mat('rib', '#B9793F', rough=.8), cyclic=True))
    for s in (-1, 1): M.tag('all', L.cyl(f'c{s}', r * .42, .045, F.wood('Z', '#6E4527'), None, (0, 0, s * r * 1.03), bevel=.012, seg=32))
    M.tag('all', L.tube('h', [(0, 0, r), (.02, 0, r + .10), (0, 0, r + .16)], .012, iron())); M.card('all', (0, 0, .03), (1, 0, 0), (0, 0, 1), .54, .60, 330, 'all', depth=2)


def token(M):
    """길을 따라가며 불을 켜는 작은 펠트 차"""
    key_light(); cut(M, 'bd', soft(.16, rect(0, -.02, 1.02, .30, .14), rect(.02, .12, .52, .28, .12)), (-.6, -.25, .6, .35), .10, .20, '#1E8C80', r=.08, step=.025, dens=11000, hair=.022); sew(M, 'st', [(-.42, .015), (.42, .015)], .085, CREAM, .085, .055, .015)
    for s in (-1, 1): cut(M, f'w{s}', disc(s * .28, -.17, .135), (s * .28 - .15, -.33, s * .28 + .15, 0), .14, .12, '#2B2A33', r=.04, step=.022, dens=0); cut(M, f'h{s}', disc(s * .28, -.17, .058), (s * .28 - .08, -.25, s * .28 + .08, -.08), .16, .05, '#E3A94E', r=.02, step=.015, dens=0)
    for x, c, r in ((-.14, '#E66E56', .135), (.15, '#F0CF55', .125)): o = L.ball(f'p{x}', r, F.wool(c), None, (x, -.02, .30), (1, .9, 1.10), 28, 20); F.fuzz(o, c, dens=11000, length=.020, radius=.0016, lift=.5); M.tag('all', o)
    M.card('all', (0, 0, .06), (1, 0, 0), (0, 0, 1), 1.24, .92, 250, 'all', depth=2)


def arrow(M, turn=0, bars=0):
    """처음 만나는 말 곁에 함께 보이는 화살표. 크림빛 펠트에 산호빛 실땀을 놓았다"""
    c, s = math.cos(turn), math.sin(turn); R = lambda p: (p[0] * c - p[1] * s, p[0] * s + p[1] * c); body = [(-1.02, 0), (-.10, .86), (-.10, .36), (.98, .36), (.98, -.36), (-.10, -.36), (-.10, -.86)]; C.light('AREA', (-1.2, -3.4, 3.2), 300, size=1.8, aim=(0, 0, 0), group='lamp')
    cut(M, 'a', poly([R(p) for p in body], .10), (-1.2, -1.2, 1.2, 1.2), .15, .30, CREAM, r=.13, step=.035, dens=7000, hair=.034)
    inner = [(-.80, 0), (-.20, .56), (-.20, .20), (.82, .20), (.82, -.20), (-.20, -.20), (-.20, -.56), (-.80, 0)]; path = []
    for p, q in zip(inner, inner[1:]): path += [tuple(np.array(p) + (np.array(q) - np.array(p)) * t) for t in np.linspace(0, 1, 9)[:-1]]
    sew(M, 'as', [R(p) for p in [*path, inner[0]]], .140, CORAL, .16, .10, .034); M.card('all', (0, 0, 0), (1, 0, 0), (0, 0, 1), 2.6, 2.6, 130, 'all', depth=2)


def dot(M):
    """손가락 자리를 보여 주는 단추"""
    key_light(); cut(M, 'd', disc(0, 0, .50), (-.5, -.5, .5, .5), .10, .20, CREAM, r=.095, step=.03, dens=9000, hair=.026); sew(M, 'ds', [(math.cos(a) * .34, math.sin(a) * .34) for a in np.linspace(0, 2 * PI, 40)], .09, CORAL, .12, .08, .024); M.card('all', (0, 0, 0), (1, 0, 0), (0, 0, 1), 1.16, 1.16, 200, 'all', depth=2)


MAP = {'map-board': board, 'map-stitch': stitch, 'map-bulb': bulb, 'map-car': token, 'arrow-L': arrow, 'arrow-R': lambda M: arrow(M, PI), 'arrow-slow': lambda M: arrow(M, PI / 2), 'arrow-fast': lambda M: arrow(M, -PI / 2), 'arrow-dot': dot}
if __name__ == '__main__': bake(MAP)
