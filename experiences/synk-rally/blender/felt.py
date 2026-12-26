# 펠트 거리의 재료: 도톰한 양모 상자, 실땀, 글자, 차양, 기와, 나무 틀. 앞은 -y, 바닥은 z=0, 1은 1미터다.
import bpy, math, os, sys
import numpy as np
from mathutils import Vector, Matrix, noise
import lib3d as L
sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'build'))
import shape as S

FUZZ = 1.0          # 털 수의 배율. 시험할 때 줄인다
_seed = [1]


def seed():
    _seed[0] += 1; return _seed[0]


def shade(c, k):
    r = [int(c[i:i + 2], 16) for i in (1, 3, 5)]; return '#' + ''.join(f'{max(0, min(255, round(v * k))):02x}' for v in r)


def wool(c):
    return L.wool('felt' + c, c, shade(c, 1.16), shade(c, .80), scale=6.5)


def area(ob):
    co, _, tri = L.surface(ob); M = np.array(ob.matrix_world)[:3, :3]; co = co @ M.T
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]; return float(np.linalg.norm(np.cross(b - a, c - a), axis=1).sum() / 2)


def fuzz(ob, c, dens=2300, length=.062, radius=.0026, lift=.34, curl=1.0, keep=None):
    n = int(area(ob) * dens * FUZZ)
    if n > 20: L.fur(ob, n, length, radius, wool(c), lift=lift, curl=curl, seed=seed(), keep=keep, steps=5)
    return ob


def box(name, size, at, c, r=.09, hair=True, parent=None, rot=(0, 0, 0), dens=2300, lump=.016, **kw):
    """모서리가 둥글고 겉이 조금 울퉁불퉁한 양모 덩어리"""
    ob = L.rbox(name, size, r, wool(c), parent, at, rot, segments=4)
    if lump and min(size) > .1:
        cut = max(1, int(max(size) / .3)); sm = ob.modifiers.new('cut', 'SUBSURF'); sm.subdivision_type = 'SIMPLE'; sm.levels = sm.render_levels = min(5, max(1, int(math.log2(cut)) + 1))
        t = bpy.data.textures.get('lump') or bpy.data.textures.new('lump', 'CLOUDS'); t.noise_scale = .55
        d = ob.modifiers.new('lump', 'DISPLACE'); d.texture = t; d.strength = lump * 2; d.mid_level = .5; d.texture_coords = 'GLOBAL'
    if hair: fuzz(ob, c, dens=dens, **kw)
    return ob


def rods(name, segs, r, c, parent=None, at=(0, 0, 0), sides=7, thread=True):
    """짧은 실 토막을 한꺼번에: segs는 (시작, 끝) 목록"""
    V, F = [], []; k = sides
    for a, b in segs:
        a, b = Vector(a), Vector(b); d = (b - a); ln = d.length or 1e-6; d /= ln; x = d.orthogonal().normalized(); y = d.cross(x); base = len(V)
        prof = [(0, .0), (.10, .72), (.24, 1), (.76, 1), (.90, .72), (1, .0)]
        for t, w in prof:
            for j in range(k): q = 2 * math.pi * j / k; V.append(a + d * ln * t + (x * math.cos(q) + y * math.sin(q)) * r * max(w, .12))
        for i in range(len(prof) - 1):
            for j in range(k): p, q = base + i * k + j, base + i * k + (j + 1) % k; F.append((p, q, q + k, p + k))
    m = L.wool('thread' + c, c, shade(c, 1.1), shade(c, .74), scale=40) if thread else wool(c)
    return L.mesh(name, V, F, m, parent, at)


def running(path, out, on=.15, off=.10, sink=.35, r=.021):
    """길을 따라 한 땀씩. out은 겉이 향하는 쪽"""
    P = [Vector(p) for p in path]; o = Vector(out).normalized(); got, acc = [], [0]
    for a, b in zip(P, P[1:]): acc.append(acc[-1] + (b - a).length)
    def at(s):
        for i in range(len(P) - 1):
            if s <= acc[i + 1]: return P[i].lerp(P[i + 1], (s - acc[i]) / max(1e-6, acc[i + 1] - acc[i]))
        return P[-1]
    n = max(1, round(acc[-1] / (on + off))); step = acc[-1] / n
    for i in range(n): a = i * step; got.append((at(a) - o * r * sink, at(a + step * on / (on + off)) - o * r * sink))
    return got


def frame_path(w, h, r, y, z0, x0=0, n=6):
    pts = [(x + x0, y, z + z0) for x, z in L.rrect(w, h, r, n)]; return pts + [pts[0]]


LETTERS = {}


def letters(path):
    LETTERS.update(np.load(path)); return LETTERS


def word(name, text, size, at, c, depth=.10, parent=None, rot=(0, 0, 0), hair=True, thick=.055):
    """손으로 만 양털 가닥처럼 도톰한 글자. at은 글자 한가운데이고 글자는 -y 쪽을 본다. 본은 build/letters.py가 뜬다"""
    g = LETTERS[text] * size; k = float(LETTERS['em']) / size; H, W = g.shape; r = thick * size; x0, z0 = W / k / 2, H / k / 2; half = max(depth / 2, r * .98)
    def flat(x, z):
        u, v = np.clip((x + x0) * k - .5, 0, W - 1.001), np.clip((z + z0) * k - .5, 0, H - 1.001); i, j = u.astype(int), v.astype(int); a, b = u - i, v - j
        return (g[j, i] * (1 - a) + g[j, i + 1] * a) * (1 - b) + (g[j + 1, i] * (1 - a) + g[j + 1, i + 1] * a) * b
    def f(p): q = np.stack([flat(p[..., 0], p[..., 2]) + r, np.abs(p[..., 1]) - (half - r)], -1); return np.sqrt((np.maximum(q, 0) ** 2).sum(-1)) + np.minimum(q.max(-1), 0) - r
    P, _, T = S.nets(f, (-x0, -half - .03, -z0), (x0, half + .03, z0), size * .021); ob = L.mesh(name, P.tolist(), T.tolist(), wool(c), parent, at); ob.rotation_euler = rot
    if hair: fuzz(ob, c, dens=5200, length=.040, radius=.0024, lift=.4)
    return ob


def sheet(name, fn, nu, nv, c, thick=.07, parent=None, hair=True, mat=None, dens=2300, sub=1):
    """fn(u, v) -> 자리. 도톰한 천 한 장"""
    V = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]; F = [(j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i) for j in range(nv) for i in range(nu)]
    ob = L.mesh(name, V, F, mat or wool(c), parent); so = ob.modifiers.new('so', 'SOLIDIFY'); so.thickness = thick; so.offset = 0; bv = ob.modifiers.new('bv', 'BEVEL'); bv.width = thick * .42; bv.segments = 3; bv.limit_method = 'ANGLE'
    if hair: fuzz(ob, c, dens=dens)
    return ob


def awning(key, w, out, drop, at, c1, c2, n=8, parent=None, lip=.42):
    """줄무늬 차양과 물결 치마. at은 벽에 붙는 윗변의 가운데"""
    x0, y0, z0 = at; p = w / n; obs = []
    for i in range(n):
        c = c1 if i % 2 == 0 else c2; a = x0 - w / 2 + p * i
        top = lambda u, v, a=a: (a + p * u, y0 - out * v, z0 - drop * v - .10 * math.sin(math.pi * v) * -1 + .025 * math.sin(math.pi * u))
        obs.append(sheet(f'{key}-top{i}', top, 4, 7, c, .075, parent))
        def lipf(u, v, a=a):
            r = p / 2; x = (u * 2 - 1); end = lip - r * .62 * (1 - math.sqrt(max(0, 1 - x * x * .98))); return (a + p * u, y0 - out - .02 - .05 * math.sin(math.pi * u) * v, z0 - drop - end * v)
        obs.append(sheet(f'{key}-lip{i}', lipf, 8, 4, c, .07, parent))
    return obs


def roof(key, w, rise, run, at, c, rows=11, parent=None):
    """앞으로 기운 지붕에 둥근 펠트 기와를 줄지어 얹는다. at은 처마의 가운데"""
    x0, y0, z0 = at; obs = []; ln = math.hypot(rise, run); ang = math.atan2(rise, run)
    base = box(f'{key}-slab', (w, ln, .22), (x0, y0 + run / 2, z0 + rise / 2), shade(c, .72), .08, rot=(ang, 0, 0), dens=900, parent=parent); obs.append(base)
    p = w / rows; tiles = 4
    for i in range(rows):
        for j in range(tiles):
            t = (j + .5) / tiles; q = ln / tiles; x = x0 - w / 2 + p * (i + .5); k = 1 + .07 * noise.noise(Vector((i * 1.7, j * 2.3, 5)))
            o = L.ball(f'{key}-t{i}-{j}', .5, wool(shade(c, .92 + .16 * ((i * 7 + j * 5) % 4) / 3)), parent, (x, y0 + run * t, z0 + rise * t + .17), (p * .98 * k, q * 1.26, .30), 20, 12); o.rotation_euler = (ang - .10, 0, 0); fuzz(o, c, dens=2100, length=.05); obs.append(o)
    return obs


def wood(axis='X', tone='#8A5A34'):
    return L.oak(axis, tone, 'wood' + tone)


def bar(name, size, at, axis='X', tone='#8A5A34', parent=None, r=.03, rot=(0, 0, 0)):
    return L.rbox(name, size, r, wood(axis, tone), parent, at, rot, segments=3)


def window(key, w, h, at, tone='#8A5A34', nx=2, nz=2, parent=None, t=.13, glass=True):
    """나무 틀과 살. at은 창 한가운데"""
    x, y, z = at; o = [bar(f'{key}-t', (w + t * 2, .22, t), (x, y, z + h / 2 + t / 2), 'X', tone, parent), bar(f'{key}-b', (w + t * 2.8, .30, t * 1.1), (x, y - .03, z - h / 2 - t / 2), 'X', tone, parent), bar(f'{key}-l', (t, .22, h), (x - w / 2 - t / 2, y, z), 'Z', tone, parent), bar(f'{key}-r', (t, .22, h), (x + w / 2 + t / 2, y, z), 'Z', tone, parent)]
    for i in range(1, nx): o.append(bar(f'{key}-v{i}', (.06, .10, h), (x - w / 2 + w * i / nx, y + .02, z), 'Z', tone, parent, .015))
    for i in range(1, nz): o.append(bar(f'{key}-h{i}', (w, .10, .06), (x, y + .02, z - h / 2 + h * i / nz), 'X', tone, parent, .015))
    return o


def warm(key, w, h, at, power=2.2, color='#FFC98A', parent=None):
    """안에 불이 든 창호. 뒤에서 비치는 따뜻한 한지"""
    m = L.glow('pane' + key, color, power); o = L.mesh('pane-' + key, [(at[0] - w / 2, at[1], at[2] - h / 2), (at[0] + w / 2, at[1], at[2] - h / 2), (at[0] + w / 2, at[1], at[2] + h / 2), (at[0] - w / 2, at[1], at[2] + h / 2)], [(0, 1, 2, 3)], m, parent, smooth=False)
    o.lightgroup = 'shop'; return o


def bush(key, at, size, c, n=9, parent=None, flat=.8):
    """뭉친 양모 덩이로 만든 덤불"""
    rng = np.random.default_rng(abs(hash(key)) % 9999); obs = []
    for i in range(n):
        a = rng.random() * 6.28; d = rng.random() ** .6 * size * .62; r = size * (.34 + .22 * rng.random()); o = L.ball(f'{key}-{i}', r, wool(shade(c, .84 + .34 * rng.random())), parent, (at[0] + math.cos(a) * d, at[1] + math.sin(a) * d * .7, at[2] + r * .7 + rng.random() * size * flat * .55), (1, 1, .92), 24, 16)
        fuzz(o, c, dens=3000, length=.075, lift=.55, curl=1.4); obs.append(o)
    return obs


def stones(key, w, h, at, parent=None, c='#8d8a92', depth=.35, row=.34):
    """펠트 돌을 쌓은 낮은 담"""
    rng = np.random.default_rng(abs(hash(key)) % 9999); obs = []; rows = max(1, round(h / row)); q = h / rows
    for j in range(rows):
        x = -w / 2 - (0.2 if j % 2 else 0)
        while x < w / 2 - .02:
            s = min(.42 + rng.random() * .36, w / 2 - x + .06); a = max(x, -w / 2); s2 = x + s - a
            if s2 > .12: o = box(f'{key}-{j}-{x:.2f}', (s2 * .96, depth, q * .95), (at[0] + a + s2 / 2, at[1], at[2] + q * (j + .5)), shade(c, .80 + .36 * rng.random()), min(.12, q * .4), dens=2000, length=.045, parent=parent, lump=.02); obs.append(o)
            x += s
    return obs
