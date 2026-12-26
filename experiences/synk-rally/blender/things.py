# 가게가 아닌 것들: 가로등, 소나무, 벚나무, 덤불, 서울 성곽, 한옥 담과 대문, 포장마차, 터널 어귀, 다리 문, 난간.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/things.py -- <나갈 폴더> <letters.npz> [--빨리] [이름…]
import bpy, math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards as C, felt as F, lib3d as L
from mathutils import Vector

A = sys.argv[sys.argv.index('--') + 1:]; OUT = A[0]; F.letters(A[1]); QUICK = '--빨리' in A; WANT = [a for a in A[2:] if not a.startswith('--')]
CREAM = '#F3E6CF'
if QUICK: F.FUZZ = .45
PI = math.pi
iron = lambda: L.mat('iron', '#2C2B33', rough=.45, metal=.6)


def rough(o, c, dens=900, length=.13, radius=.006, lift=.6, curl=1.5):
    """멀리서 보이는 굵은 털. 나무와 덤불에 쓴다"""
    return F.fuzz(o, c, dens=dens, length=length, radius=radius, lift=lift, curl=curl)


def clump(key, at, r, c, rng, squash=.8, hair=.13):
    o = L.ball(key, r, F.wool(F.shade(c, .84 + .34 * rng.random())), None, at, (1, 1, squash), 26, 18); rough(o, c, length=hair); return o


def paper(key, c, power, scale=9):
    """불이 든 한지. 얼룩덜룩한 결이 비치고 가장자리는 조금 어둡다"""
    m = bpy.data.materials.get(key)
    if m: return m
    m = bpy.data.materials.new(key); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = nt.nodes.new; k = nt.links.new
    out, em, tc, no, no2, mr, lw, mu, mu2 = (N('ShaderNode' + q) for q in ('OutputMaterial', 'Emission', 'TexCoord', 'TexNoise', 'TexNoise', 'MapRange', 'LayerWeight', 'Math', 'Math'))
    no.inputs['Scale'].default_value = scale; no.inputs['Detail'].default_value = 6; no.inputs['Roughness'].default_value = .7; mr.inputs[1].default_value = .32; mr.inputs[2].default_value = .72; mr.inputs[3].default_value = .72; mr.inputs[4].default_value = 1.18
    r, g, b = (((int(c[i:i + 2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (1, 3, 5)); em.inputs[0].default_value = (r, g, b, 1); lw.inputs[0].default_value = .35
    k(tc.outputs['Object'], no.inputs['Vector']); k(no.outputs[0], mr.inputs[0]); mu.operation = 'MULTIPLY_ADD'; k(lw.outputs['Facing'], mu.inputs[0]); mu.inputs[1].default_value = -.55; mu.inputs[2].default_value = 1.12
    mu2.operation = 'MULTIPLY'; k(mr.outputs[0], mu2.inputs[0]); k(mu.outputs[0], mu2.inputs[1]); st = N('ShaderNodeMath'); st.operation = 'MULTIPLY'; k(mu2.outputs[0], st.inputs[0]); st.inputs[1].default_value = power; k(st.outputs[0], em.inputs[1]); k(em.outputs[0], out.inputs[0]); nt.nodes.remove(no2); return m


def lantern(key, at, r=.42, tall=1.12):
    """한지를 바른 둥근 등. 대나무 살이 비친다"""
    x, y, z = at; m = paper('hanji', '#FFC58A', 1.55); o = [L.ball(key, r, m, None, at, (1, 1, tall), 40, 26)]; o[0].lightgroup = 'lamp'
    for i in range(-3, 4):
        h = i / 4 * r * tall; q = r * math.sqrt(max(0, 1 - (i / 4) ** 2)); t = L.tube(f'{key}-r{i}', [(x + math.cos(a) * q, y + math.sin(a) * q, z + h) for a in [k / 16 * 2 * PI for k in range(16)]], .010, L.mat('rib', '#C98B4E', rough=.8), cyclic=True); o.append(t)
    for s in (-1, 1): o.append(L.cyl(f'{key}-c{s}', r * .40, .07, F.wood('Z', '#6E4527'), None, (x, y, z + s * r * tall * .98), bevel=.02))
    o.append(F.rods(f'{key}-ts', [((x + dx, y + dy, z - r * tall - .02), (x + dx * 1.6, y + dy * 1.6, z - r * tall - .34)) for dx, dy in [(math.cos(a) * .035, math.sin(a) * .035) for a in [k / 7 * 2 * PI for k in range(7)]]], .018, '#C8433A')); return o


def cheongsa(key, at, s=1.0):
    """청사초롱: 붉은 천과 푸른 천을 이어 붙인 등"""
    x, y, z = at; o = []
    for c, dz in (('#E2503F', .19), ('#3D6FA8', -.19)):
        m = paper('cs' + c, c, 1.7, 14); q = L.cyl(f'{key}{c}', .25 * s, .37 * s, m, None, (x, y, z + dz * s), bevel=.015, seg=40); q.lightgroup = 'lamp'; o.append(q)
    for h in (.40, 0, -.40): o.append(L.cyl(f'{key}b{h}', .268 * s, .045 * s, F.wood('Z', '#5E3A22'), None, (x, y, z + h * s), bevel=.012, seg=40))
    o.append(F.rods(f'{key}t', [((x, y, z - .42 * s), (x, y, z - .86 * s)), ((x + .03, y, z - .42 * s), (x + .05, y, z - .80 * s)), ((x - .03, y, z - .42 * s), (x - .05, y, z - .80 * s))], .022, '#D9A441')); return o


def giwa(key, w, run, rise, at, lift=.35, c='#46505E', step=.30, caps=True):
    """검은 기와지붕. 양 끝이 들린 처마 곡선. at은 처마의 가운데, 뒤로 올라간다"""
    x0, y0, z0 = at; o = []; n = max(2, round(w / step)); hi = lambda x: lift * abs(2 * (x - x0) / w) ** 2.4
    o.append(F.sheet(f'{key}-bed', lambda u, v: (x0 - w / 2 + w * u, y0 + run * v, z0 + rise * v ** .86 + hi(x0 - w / 2 + w * u) * (1 - v * .7) - .05), 24, 6, F.shade(c, .72), .12, dens=1200))
    for i in range(n + 1):
        x = x0 - w / 2 + w * i / n; p = [(x, y0 + run * v, z0 + rise * v ** .86 + hi(x) * (1 - v * .7) + .045) for v in (0, .2, .4, .6, .8, 1)]; t = L.tube(f'{key}-t{i}', p, .088, F.wool(F.shade(c, .90 + .22 * ((i * 5) % 3) / 2)), res=5); o.append(t)
        if caps: e = L.cyl(f'{key}-e{i}', .115, .07, F.wool(F.shade(c, 1.12)), None, (x, y0 - .02, p[0][2]), (PI / 2, 0, 0), .025, 24); F.fuzz(e, c, dens=2600, length=.03); o.append(e)
    top = z0 + rise; o.append(F.box(f'{key}-ridge', (w * .98, .26, .26), (x0, y0 + run, top + .12), F.shade(c, .9), .07, dens=1600)); o.append(F.bar(f'{key}-line', (w * .96, .28, .045), (x0, y0 + run, top + .06), 'X', '#D8CFBC')); return o


# ───────────── 물건들
def lamp(M):
    C.light('POINT', (0, -1.6, 4.86), 60, size=.34, group='lamp')
    M.tag('all', L.tube('post', [(0, 0, 0), (.02, .01, 1.6), (-.02, 0, 3.4), (0, 0, 5.0), (0, -.02, 5.75)], .105, F.wood('Z', '#8A5A34'), radii=[1.35, 1.1, .95, .85, .7]), L.tube('arm', [(0, .22, 5.62), (0, -.3, 5.84), (0, -1.0, 5.98), (0, -1.6, 5.92), (0, -1.86, 5.78)], .07, F.wood('Y', '#8A5A34'), radii=[.8, 1, .9, .8, .5]), L.tube('brace', [(0, -.02, 4.9), (0, -.42, 5.42), (0, -.95, 5.90)], .045, F.wood('Z', '#7A4E2C')))
    M.tag('all', *F.stones('ft', .62, .46, (0, 0, 0), depth=.62, row=.24), F.rods('wrap', [((.115 * math.cos(a), .115 * math.sin(a), 1.12 + a * .010), (.115 * math.cos(a + .5), .115 * math.sin(a + .5), 1.12 + (a + .5) * .010)) for a in np.arange(0, 40, .5)], .022, '#C8574A'), L.tube('cord', [(0, -1.6, 5.92), (0, -1.6, 5.70), (0, -1.6, 5.62)], .014, iron()))
    M.tag('all', *lantern('ln', (0, -1.6, 5.16), .44, 1.10))
    M.card('all', (0, -.75, 3.12), (0, -1, 0), (0, 0, 1), 3.0, 6.3, 84, 'all', lift=2.5, depth=5)


def pine(M, seed=1):
    rng = np.random.default_rng(seed * 11); s = 1 if seed % 2 else -1; bark = L.wool('bark', '#8E5B44', '#A97157', '#5E3A2C', scale=5)
    trunk = [(0, 0, 0), (.10 * s, 0, 1.0), (.46 * s, 0, 2.1), (.30 * s, 0, 3.1), (-.16 * s, 0, 4.1), (.02 * s, 0, 5.1)]; M.tag('all', L.tube('trunk', trunk, .20, bark, radii=[1.5, 1.05, .9, .78, .6, .4]))
    pads = [(-1.35 * s, 0, 3.05, 1.05), (1.75 * s, -.2, 3.3, 1.15), (-1.55 * s, .2, 4.35, 1.10), (1.15 * s, .1, 4.75, 1.05), (-.35 * s, -.3, 5.55, 1.20), (.35 * s, -.5, 3.95, .85)]
    for i, (x, y, z, r) in enumerate(pads):
        near = min(trunk, key=lambda t: abs(t[2] - z + .55)); M.tag('all', L.tube(f'br{i}', [near, ((near[0] + x) / 2, y / 2, z - .42), (x, y, z - .12)], .085, bark, radii=[1, .8, .5]))
        for k in range(7):
            a = k / 7 * 2 * PI; q = r * .55 * (k > 0); c = '#4E7A58' if (i + k) % 3 else '#5F8C62'; M.tag('all', clump(f'p{i}{k}', (x + math.cos(a) * q, y + math.sin(a) * q * .7, z + .10 * math.sin(a * 2) + (.16 if k == 0 else 0)), r * (.52 if k == 0 else .40), c, rng, .52, .17))
    M.card('all', (0, 0, 3.32), (1, 0, 0), (0, 0, 1), 6.2, 6.7, 60, 'all', lift=4, depth=9, turn=True)


def tree(M, seed=1, cs=('#7D8F4C', '#6B8147', '#8E9C57')):
    rng = np.random.default_rng(seed * 7 + 2); M.tag('all', L.tube('trunk', [(0, 0, 0), (.06, 0, .8), (-.05, 0, 1.7), (.04, 0, 2.7)], .20, L.wool('bark2', '#7C5338', '#93674A', '#4E3322', scale=5), radii=[1.45, 1, .85, .6]))
    for i in range(3): a = i / 3 * 2 * PI + .5; M.tag('all', L.tube(f'b{i}', [(0, 0, 1.7 + i * .2), (math.cos(a) * .5, math.sin(a) * .4, 2.4 + i * .2), (math.cos(a) * 1.0, math.sin(a) * .7, 3.0 + i * .1)], .09, L.wool('bark2', '#7C5338', '#93674A', '#4E3322', scale=5), radii=[1, .8, .5]))
    for i in range(46):
        u = rng.random() * 2 - 1; a = rng.random() * 2 * PI; q = math.sqrt(1 - u * u); d = .75 + .25 * rng.random(); c = cs[i % len(cs)]
        M.tag('all', clump(f'c{i}', (math.cos(a) * q * 1.45 * d, math.sin(a) * q * 1.2 * d, 3.65 + u * 1.25 * d), .52 + .20 * rng.random(), c, rng, .88, .12))
    core = L.ball('core', 1.18, F.wool(F.shade(cs[0], .80)), None, (0, 0, 3.65), (1.05, .9, .9), 24, 16); rough(core, F.shade(cs[0], .84), length=.20); M.tag('all', core)
    M.card('all', (0, 0, 2.78), (1, 0, 0), (0, 0, 1), 4.7, 5.75, 62, 'all', lift=4, depth=8, turn=True)


def bush(M, seed=1, flower=None, c='#6E8648'):
    rng = np.random.default_rng(seed * 5 + 1)
    for i in range(15):
        x = (i / 14 - .5) * 2.1; h = .34 + .52 * math.cos(x * 1.25) * rng.random() ** .5; r = .30 + .14 * rng.random(); M.tag('all', clump(f'b{i}', (x, (rng.random() - .5) * .8, max(r * .7, h)), r, c, rng, .9, .085))
    if flower:
        for i in range(24): x = (rng.random() - .5) * 2.2; z = .30 + (.70 * math.cos(x * 1.2)) * rng.random(); q = flower[i % len(flower)]; o = L.ball(f'f{i}', .085 + .03 * rng.random(), F.wool(q), None, (x, -.48 - .2 * rng.random(), z + .1), (1, 1, .85), 16, 10); F.fuzz(o, q, 3000, .04, lift=.7); M.tag('all', o)
    M.card('all', (0, 0, .66), (1, 0, 0), (0, 0, 1), 2.9, 1.5, 78, 'all', lift=3, depth=6, turn=True)


def fort(M):
    """서울 성곽 여덟 미터. 밑에서 불을 비춘다"""
    rng = np.random.default_rng(4); W = 8.0; z = 0; rows = [.62, .58, .50, .46, .40]
    for j, h in enumerate(rows):
        x = -W / 2 - (.35 if j % 2 else 0); lo, hi = (.75, 1.25) if j < 2 else (.45, .85)
        while x < W / 2 - .02:
            s = lo + rng.random() * (hi - lo); a = max(x, -W / 2); b = min(x + s, W / 2); x += s
            if b - a < .16: continue
            M.tag('front', F.box(f's{j}{a:.2f}', ((b - a) * .97, .55, h * .96), ((a + b) / 2, .06 * j, z + h / 2), F.shade('#A79F97', .80 + .36 * rng.random()), .13, dens=1700, length=.055, lump=.03))
        z += h
    # 여장: 총 쏘는 구멍이 난 낮은 담 셋과 얹은 지붕돌
    for i in range(3):
        x = -W / 2 + W / 3 * (i + .5); w = W / 3 - .30
        for k, (dx, ww) in enumerate(((-w * .36, w * .25), (0, w * .25), (w * .36, w * .25))): M.tag('front', F.box(f'y{i}{k}', (ww, .42, .62), (x + dx, .34, z + .31), F.shade('#B7AEA4', .86 + .24 * rng.random()), .09, dens=1700, length=.05))
        M.tag('front', F.box(f'yb{i}', (w, .42, .30), (x, .34, z + .12), F.shade('#B7AEA4', .95), .08, dens=1700, length=.05), F.box(f'yt{i}', (w + .06, .42, .26), (x, .34, z + .62), F.shade('#B7AEA4', 1.0), .08, dens=1700, length=.05), F.box(f'yc{i}', (w + .24, .66, .17), (x, .34, z + .80), F.shade('#8C857F', 1.0), .07, dens=1700, length=.05))
        M.tag('front', L.mesh(f'yh{i}', [(x - .2, .60, z), (x + .2, .60, z), (x + .2, .60, z + .6), (x - .2, .60, z + .6)], [(0, 1, 2, 3)], F.wool('#2B2A33')))
    for x in np.linspace(-W / 2 + .8, W / 2 - .8, 5): C.light('SPOT', (float(x), -1.15, .10), 240, size=.12, group='lamp', aim=(float(x), .2, 2.6))
    M.card('front', (0, -.24, 1.86), (1, 0, 0), (0, 0, 1), W, 3.78, 70, 'front', depth=1.6)
    M.card('top', (0, .34, z + .885), (1, 0, 0), (0, 1, 0), W, .70, 40, 'front', lift=1, depth=.4)


def hanok(M):
    """한옥 담 여섯 미터: 돌, 회벽, 기와"""
    W = 6.0; M.tag('front', *F.stones('st', W, .92, (0, 0, 0), depth=.46, row=.31, c='#9A948F'), F.box('pl', (W, .36, .74), (0, 0, 1.26), '#EBE0CB', .05), F.bar('bm', (W, .42, .10), (0, 0, 1.66), 'X', '#7A4E2C'))
    M.tag('front', *giwa('gw', W + .02, .46, .30, (0, -.46, 1.74), lift=0, step=.30)); C.light('POINT', (-2.2, -1.5, 2.1), 40, size=.3, group='lamp'); C.light('POINT', (2.2, -1.5, 2.1), 40, size=.3, group='lamp')
    M.card('front', (0, -.50, 1.14), (1, 0, 0), (0, 0, 1), W, 2.36, 84, 'front', lift=1.2, depth=2)


def gate(M):
    """한옥 대문과 청사초롱 둘"""
    W = 4.6; o = []
    for x in (-1.75, 1.75): o += [F.bar(f'p{x}', (.30, .30, 2.95), (x, 0, 1.48), 'Z', '#7A4E2C'), F.box(f'pb{x}', (.52, .52, .24), (x, 0, .12), '#A39C95', .07)]
    o += [F.bar('lt', (W, .30, .30), (0, 0, 2.86), 'X', '#7A4E2C'), F.bar('lt2', (W - .8, .22, .16), (0, 0, 2.42), 'X', '#6E4527'), F.bar('sill', (3.3, .34, .16), (0, 0, .20), 'X', '#6E4527')]
    for s in (-1, 1):
        for k in range(3): o.append(F.bar(f'd{s}{k}', (.50, .10, 2.08), (s * (.27 + k * .51), .04, 1.32), 'Z', F.shade('#8A5A34', .92 + .09 * (k % 2))))
        o.append(F.bar(f'dx{s}', (1.5, .08, .13), (s * .78, -.05, 1.95), 'X', '#5E3A22')); o.append(F.bar(f'dy{s}', (1.5, .08, .13), (s * .78, -.05, .72), 'X', '#5E3A22')); q = L.tube(f'rg{s}', [(s * .30 + math.cos(a) * .12, -.12, 1.32 + math.sin(a) * .12) for a in [i / 12 * 2 * PI for i in range(12)]], .022, L.mat('brass', '#C89B4B', rough=.28, metal=1), cyclic=True); o.append(q)
    for s in (-1, 1): o.append(F.box(f'wl{s}', (.95, .30, 2.5), (s * 2.42, .02, 1.45), '#EBE0CB', .05)); o += F.stones(f'ws{s}', .98, .62, (s * 2.42, 0, 0), depth=.42, row=.30, c='#9A948F')
    o.append(F.box('bd', (1.75, .16, .62), (0, -.24, 3.22), '#2A2F3A', .06, dens=2600)); M.tag('front', *o, *cheongsa('c1', (-1.75, -.62, 2.30)), *cheongsa('c2', (1.75, -.62, 2.30)), L.tube('h1', [(-1.75, -.1, 2.95), (-1.75, -.62, 2.96), (-1.75, -.62, 2.72)], .02, iron()), L.tube('h2', [(1.75, -.1, 2.95), (1.75, -.62, 2.96), (1.75, -.62, 2.72)], .02, iron()))
    M.tag('roof', *giwa('gw', 6.6, 1.35, .95, (0, -1.15, 3.05), lift=.62, step=.31))
    for x in np.linspace(-2.9, 2.9, 13): M.tag('roof', L.cyl(f'raf{x:.1f}', .075, 1.5, F.wood('Y', '#8A5A34'), None, (float(x), -.50, 3.02 + .62 * abs(x / 3.3) ** 2.4 * .8), (PI / 2 - .10, 0, 0), .02, 16))
    for s in (-1, 1): C.light('POINT', (s * 1.75, -1.05, 2.3), 44, size=.3, group='lamp')
    M.card('front', (0, -.62, 1.62), (1, 0, 0), (0, 0, 1), 5.9, 3.40, 84, 'front', lift=1.2, depth=2)
    n = math.hypot(1.35, .95); M.card('eave', (0, -1.20, 3.36), (1, 0, 0), (0, 0, 1), 7.0, 1.15, 74, 'roof', lift=1, depth=1.8); M.card('roof', (0, -1.15 + .675, 3.05 + .60), (1, 0, 0), (0, 1.35 / n, .95 / n), 7.0, n + .55, 54, 'roof', lift=2, depth=2.2)


def tent(M):
    """포장마차: 주황 천막에 든 노란 불"""
    W, D, H = 4.4, 2.6, 2.35; c1, c2 = '#D9572F', '#E9763F'
    for i in range(8): a = -W / 2 + W / 8 * i; M.tag('top', F.sheet(f't{i}', lambda u, v, a=a: (a + W / 8 * u, -D / 2 - .25 + (D + .5) * v, H + .62 * math.sin(PI * v) ** .8 + .03 * math.sin(PI * u)), 4, 10, c1 if i % 2 else c2, .06))
    for i in range(8): a = -W / 2 + W / 8 * i; M.tag('lip', F.sheet(f'l{i}', lambda u, v, a=a: (a + W / 8 * u, -D / 2 - .27 - .03 * math.sin(PI * u), H + .02 - (.46 - .14 * (1 - math.sqrt(max(0, 1 - (2 * u - 1) ** 2 * .98)))) * v), 8, 3, c1 if i % 2 else c2, .05))
    for x in (-W / 2 + .06, W / 2 - .06): M.tag('front', F.bar(f'po{x:.1f}', (.09, .09, H), (x, -D / 2, H / 2), 'Z', '#7A4E2C'))
    M.tag('front', F.box('ct', (W - .1, .5, .82), (0, -D / 2 + .30, .47), '#B9402A', .06), F.bar('cb', (W + .05, .72, .09), (0, -D / 2 + .26, .93), 'X', '#9A6A3E'), F.rods('cs', F.running(F.frame_path(W - .4, .56, .1, -D / 2 + .035, .46), (0, -1, 0)), .018, CREAM))
    M.tag('in', F.box('bk', (W, .08, H), (0, D / 2, H / 2), c1, .03, hair=False, lump=0))
    # 끓는 냄비 둘과 꼬치, 김 오르는 떡볶이 판
    for i, x in enumerate((-1.25, .35)): M.tag('front', L.cyl(f'pot{i}', .42, .26, L.mat('steel', '#B9BEC4', rough=.32, metal=.9), None, (x, -D / 2 + .30, 1.10), bevel=.03), L.cyl(f'sp{i}', .385, .03, L.mat(f'soup{i}', '#C2401F' if i == 0 else '#C98B45', rough=.22, coat=.6), None, (x, -D / 2 + .30, 1.215)))
    rng = np.random.default_rng(2); S = []
    for k in range(20): a = rng.random() * 6.28; d = rng.random() * .27; q = rng.random() * 3.14; S.append(((-1.25 + math.cos(a) * d - math.cos(q) * .1, -D / 2 + .30 + math.sin(a) * d, 1.25), (-1.25 + math.cos(a) * d + math.cos(q) * .1, -D / 2 + .30 + math.sin(a) * d + .02, 1.26)))
    M.tag('front', F.rods('tteok', S, .042, '#F0C9A4'), F.rods('eomuk', [((.35 + (i - 2) * .13, -D / 2 + .30, 1.2), (.35 + (i - 2) * .15, -D / 2 + .14, 1.66)) for i in range(5)], .020, '#E3C48E'))
    for i in range(3): M.tag('front', L.cyl(f'cup{i}', .07, .15, F.wool('#F4EDE0'), None, (1.35 + i * .2, -D / 2 + .12, 1.05), bevel=.02, r2=.09, seg=24))
    for x in (-1.0, .9): b = L.ball(f'bulb{x}', .10, L.glow('bulb', '#FFD9A0', 14), None, (x, -.55, H - .12)); b.lightgroup = 'shop'; M.tag('front', b); C.light('POINT', (x, -.65, H - .32), 70, size=.2)
    M.tag('sign', F.box('sg', (2.5, .16, .74), (0, -D / 2 - .34, H + .52), '#2B3A63', .10, dens=3000), F.word('sgt', '떡볶이', .62, (0, -D / 2 - .455, H + .52), CREAM, .07)); C.light('AREA', (0, -D / 2 - 1.1, H + 1.2), 16, size=.6, aim=(0, -D / 2 - .3, H + .5))
    # 옆을 막은 천막: 세로로 이어 붙인 주황 천에 비닐 창이 나고, 물결 치마 위로 둥근 지붕까지 막힌다. 길에서는 비스듬히 보이니 옆이 있어야 집이 된다
    X, w_, z_ = -W / 2 - .02, D / 5, 1.34
    for i in range(5): b = D / 2 - w_ * i; M.tag('side', F.sheet(f's{i}', lambda u, v, b=b: (X - .035 * math.sin(PI * u), b - w_ * u, .05 + (H - .05) * v), 4, 6, c2 if i % 2 else c1, .05))
    M.tag('side', F.sheet('gable', lambda u, v: (X, -D / 2 - .22 + (D + .44) * u, H - .04 + v * max(.03, .60 * math.sin(PI * min(max(u, .001), .999)) ** .8)), 14, 4, c1, .05), F.bar('ps', (.09, .09, H), (X - .04, -D / 2 - .03, H / 2), 'Z', '#7A4E2C'))
    for i in range(6): p = (D + .30) / 6; b = D / 2 + .10 - p * i; M.tag('side', F.sheet(f'sl{i}', lambda u, v, b=b: (X - .09 - .02 * math.sin(PI * u), b - p * u, H + .05 - (.40 - .13 * (1 - math.sqrt(max(0, 1 - (2 * u - 1) ** 2 * .98)))) * v), 8, 3, c1 if i % 2 else c2, .05))
    pane = L.mesh('pane-side', [(X - .07, .78, z_ - .40), (X - .07, -.72, z_ - .40), (X - .07, -.72, z_ + .40), (X - .07, .78, z_ + .40)], [(0, 1, 2, 3)], L.glow('paneside', '#FFC27A', 2.0), smooth=False); pane.lightgroup = 'shop'; M.tag('side', pane)
    for k, (y, z, a, b) in enumerate(((.03, z_ - .45, 1.70, .12), (.03, z_ + .45, 1.70, .12), (.83, z_, .12, .92), (-.77, z_, .12, .92), (.03, z_, .06, .80))): M.tag('side', F.box(f'sf{k}', (.07, a, b), (X - .09, y, z), '#F1E3C8', .03, dens=1500))
    for k, (y, r, h, c) in enumerate(((.52, .15, .10, '#8FA7C4'), (.52, .15, .10, '#A9BCD2'), (.20, .06, .30, '#7E3B24'), (-.30, .10, .17, '#F4EDE0'), (-.52, .10, .17, '#E7DCC8'))): M.tag('side', L.cyl(f'sc{k}', r, h, F.wool(c), None, (X - .10, y, z_ - .39 + h / 2 + (.10 if k == 1 else 0)), bevel=.02, seg=24))
    M.card('side', (X - .12, -.02, (H + .70) / 2), (0, -1, 0), (0, 0, 1), D + .80, H + .74, 70, 'side', lift=1, depth=1.2, mirror=0)
    M.card('in', (0, D / 2 - .4, 1.35), (1, 0, 0), (0, 0, 1), W, 2.3, 60, 'in', lift=.6, depth=2)
    M.card('front', (0, -D / 2 - .06, 1.24), (1, 0, 0), (0, 0, 1), W + .3, 2.55, 90, 'front', lift=1, depth=2.6); M.card('lip', (0, -D / 2 - .31, H - .20), (1, 0, 0), (0, 0, 1), W + .15, .60, 80, 'lip', lift=1, depth=1.1)
    n = 1.75; M.card('top', (0, -D / 4 - .12, H + .33), (1, 0, 0), (0, .90, .42), W + .15, n, 56, 'top', lift=2, depth=2.6); M.card('sign', (0, -D / 2 - .43, H + .52), (1, 0, 0), (0, 0, 1), 2.7, .92, 100, 'sign', depth=1.6)


def portal(M):
    """남산 터널 어귀. 돌로 두른 아치와 간판"""
    R, cz, W, H = 7.35, 1.05, 21.0, 10.6; rng = np.random.default_rng(8); q = .92; z = 0; j = 0
    while z < H - .1:
        h = q * (.86 + .24 * rng.random()); x = -W / 2 - (.6 if j % 2 else 0)
        while x < W / 2:
            s = 1.0 + rng.random() * .9; a, b = max(x, -W / 2), min(x + s, W / 2); x += s; m = ((a + b) / 2, z + h / 2)
            if b - a < .2 or math.hypot(max(0, abs(m[0]) - (b - a) * .32), m[1] - cz) < R + .62 and m[1] > cz or m[1] <= cz and abs(m[0]) - (b - a) / 2 < R + .25: continue
            M.tag('front', F.box(f's{j}{a:.1f}', ((b - a) * .97, .6, h * .96), (m[0], .15 * rng.random(), m[1]), F.shade('#8E8A90', .78 + .34 * rng.random()), .15, dens=900, length=.07, radius=.004, lump=.03))
        z += h; j += 1
    V, FF, edge = [], [], math.atan2(H - cz, W / 2)
    for i, a in enumerate(sorted([PI * i / 40 for i in range(41)] + [edge, PI - edge])):
        dx, dz = math.cos(a), math.sin(a); far = min((W / 2) / max(abs(dx), 1e-6), (H - cz) / max(dz, 1e-6)); V += [(dx * (R + .30), .34, cz + dz * (R + .30)), (dx * far, .34, cz + dz * far)]
        if i: q = 2 * i; FF.append((q - 2, q, q + 1, q - 1))
    for s in (-1, 1): q = len(V); V += [(s * (R + .30), .34, -.2), (s * W / 2, .34, -.2), (s * W / 2, .34, cz), (s * (R + .30), .34, cz)]; FF.append((q, q + 1, q + 2, q + 3))
    bk = L.mesh('behind', V, FF, F.wool('#57545C'), smooth=False); F.fuzz(bk, '#57545C', dens=420, length=.10, radius=.005); M.tag('front', bk)
    n = 23
    for i in range(n):
        a = PI * (i + .5) / n; o = F.box(f'v{i}', (1.10, .85, PI * (R + .5) / n * .97), (math.cos(a) * (R + .52), -.12, cz + math.sin(a) * (R + .52)), F.shade('#C9BFAE', .90 + .16 * (i % 2)), .13, dens=1000, length=.07, radius=.004, rot=(0, PI - a, 0)); M.tag('front', o)
    for s in (-1, 1): M.tag('front', F.box(f'f{s}', (1.10, .85, cz), (s * (R + .52), -.12, cz / 2), '#C9BFAE', .13, dens=1000, length=.07, radius=.004))
    M.tag('front', F.box('cap', (W, 1.0, .5), (0, 0, H + .18), '#77737A', .15, dens=900, length=.07, radius=.004)); sz = cz + R + 1.86
    M.tag('front', F.box('sg', (8.2, .40, 1.84), (0, -.62, sz), '#263458', .20, dens=1600, length=.07), F.rods('st', F.running(F.frame_path(7.82, 1.50, .18, -.84, sz), (0, -1, 0), .22, .14), .032, CREAM), F.word('t', '남산 터널', 1.10, (0, -.90, sz), CREAM, .16))
    for x in (-3, -1, 1, 3): C.light('AREA', (x, -2.1, sz + 1.25), 42, size=.7, aim=(x, -.6, sz - .1))
    for s in (-1, 1): C.light('POINT', (s * 6.9, -4, 5.2), 900, size=.4, group='lamp')
    C.light('AREA', (0, -.5, 6.4), 160, size=5, aim=(0, -.4, 9), group='lamp')
    M.card('front', (0, -.60, (H + .8) / 2), (1, 0, 0), (0, 0, 1), W, H + .8, 58, 'front', depth=3)


def bridge(M):
    """다리의 문: 쪽빛 펠트를 감은 틀과 줄등"""
    W, H, c = 15.2, 8.2, '#3F6C86'
    for s in (-1, 1): M.tag('front', F.box(f'p{s}', (.72, .72, H), (s * W / 2, 0, H / 2), c, .14, dens=1200, length=.06), F.box(f'b{s}', (1.15, 1.15, .9), (s * W / 2, 0, .45), '#B9AFA2', .14, dens=1200, length=.06), F.rods(f'w{s}', [((s * W / 2 + .37 * math.cos(a), .37 * math.sin(a), 2.1 + a * .02), (s * W / 2 + .37 * math.cos(a + .35), .37 * math.sin(a + .35), 2.1 + (a + .35) * .02)) for a in np.arange(0, 25, .35)], .05, '#E9DCC6'))
    arch = [(-W / 2 + W * i / 24, 0, H - .1 + 1.5 * math.sin(PI * i / 24)) for i in range(25)]; low = [(x, 0, z - 1.05 - .15 * math.sin(PI * i / 24)) for i, (x, _, z) in enumerate(arch)]
    for k, p in enumerate((arch, low)): t = L.tube(f'a{k}', p, .23 if k == 0 else .17, F.wool(c), res=6); F.fuzz(t, c, dens=1200, length=.06); M.tag('front', t)
    for i in range(1, 24, 1): M.tag('front', L.tube(f'x{i}', [low[i], arch[i + (1 if i % 2 else -1)]], .075, F.wool(F.shade(c, .9)), res=5))
    for i in range(1, 24): x, _, z = low[i]; b = L.ball(f'l{i}', .19, paper('bulb2', '#FFBE74', 2.1, 5), None, (x, -.10, z - .42), (1, 1, 1.15), 24, 16); b.lightgroup = 'lamp'; M.tag('front', b, L.tube(f'c{i}', [(x, 0, z - .1), (x, -.10, z - .27)], .018, iron()))
    for x in (-5, 0, 5): C.light('POINT', (x, -.8, H - .7), 120, size=.5, group='lamp')
    M.card('front', (0, -.40, 4.95), (1, 0, 0), (0, 0, 1), W + 1.4, 9.95, 56, 'front', depth=2)


def rail(M):
    """다리 난간 여섯 미터: 나무 살과 작은 등"""
    W = 6.0; M.tag('front', F.box('t', (W + .02, .22, .20), (0, 0, 1.12), '#3F6C86', .08), F.box('b', (W + .02, .20, .16), (0, 0, .22), '#3F6C86', .07))
    for i in range(20): M.tag('front', F.bar(f'v{i}', (.075, .09, .82), (-W / 2 + W * (i + .5) / 20, 0, .67), 'Z', '#B98A58', r=.02))
    for x in (-W / 4, W / 4):
        b = L.ball(f'l{x}', .14, paper('bulb2', '#FFBE74', 2.1, 5), None, (x, -.02, 1.40), (1, 1, 1.1), 24, 16); b.lightgroup = 'lamp'; M.tag('front', b, F.box(f'k{x}', (.20, .24, .13), (x, 0, 1.25), '#E9DCC6', .04)); C.light('POINT', (x, -.45, 1.5), 9, size=.15, group='lamp')
    M.card('front', (0, -.14, .80), (1, 0, 0), (0, 0, 1), W, 1.62, 84, 'front', depth=1)


def felt(M):
    """길바닥과 보도에 깔 펠트 결. 위에서 내려다보고, 겉의 방향까지 담는다"""
    S = 2.5; base = L.mesh('bed', [(x / 40 * (S + .6) - (S + .6) / 2, y / 40 * (S + .6) - (S + .6) / 2, .022 * math.sin(x * 1.7 + 2 * math.sin(y * .9)) * math.cos(y * 1.3)) for y in range(41) for x in range(41)], [(j * 41 + i, j * 41 + i + 1, (j + 1) * 41 + i + 1, (j + 1) * 41 + i) for j in range(40) for i in range(40)], F.wool('#9A9A9A'))
    F.fuzz(base, '#A8A8A8', dens=26000 / F.FUZZ, length=.085, radius=.0021, lift=.16, curl=2.6); F.fuzz(base, '#8E8E8E', dens=9000 / F.FUZZ, length=.14, radius=.0026, lift=.22, curl=3.2); F.fuzz(base, '#BDBDBD', dens=1600 / F.FUZZ, length=.20, radius=.0022, lift=.34, curl=3.6); M.tag('all', base)
    M.card('tile', (0, 0, 0), (1, 0, 0), (0, 1, 0), S, S, 256 * (2 if QUICK else 1), 'all', lift=1.5, depth=2)


def city(M):
    """먼 서울 한 폭. 왼끝과 오른끝이 이어진다. 70미터 폭이 하늘의 120도다"""
    rng = np.random.default_rng(21); W = 70.0
    def wrap(x, r, make):
        for k in (-1, 0, 1):
            if abs(x + k * W) < W / 2 + r + 1: make(x + k * W, k)
    hills = [(9, '#33456B', [(0, 5.4, 9), (17, 4.0, 11), (-21, 4.6, 10), (31, 3.6, 12)]), (6, '#3B5570', [(9, 3.5, 8), (-10, 3.0, 9), (24, 3.1, 8), (-29, 2.8, 9)]), (3.2, '#3F6263', [(-16, 6.0, 6.4)])]
    for y, c, bumps in hills:
        def z(x): return .9 + sum(h * math.exp(-(((x - x0 + W / 2) % W - W / 2) / w) ** 2 * 1.6) for x0, h, w in bumps) + .22 * math.sin(x * 2 * PI / W * 9) + .12 * math.sin(x * 2 * PI / W * 23)
        n = 260; ob = L.mesh(f'h{y}', [(-W / 2 - 3 + (W + 6) * i / n, y + (.0 if j else -.9) , (z(-W / 2 - 3 + (W + 6) * i / n) if j else -1)) for i in range(n + 1) for j in (0, 1)], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], F.wool(c)); F.fuzz(ob, c, dens=170, length=.34, radius=.020, lift=.6, curl=1.4); M.tag('all', ob)
    # 남산 탑
    tx, tz = -16.0, 6.7; m = L.wool('tw', '#D9D3C6', '#EDE8DC', '#B9B2A4', scale=6)
    M.tag('all', L.cyl('t1', .34, 2.0, m, None, (tx, 2.8, tz + .8), bevel=.05, r2=.24), L.cyl('t2', .78, .34, m, None, (tx, 2.8, tz + 1.86), bevel=.08, r2=.92), L.cyl('t3', .92, .30, m, None, (tx, 2.8, tz + 2.24), bevel=.08), L.cyl('t4', .60, .30, m, None, (tx, 2.8, tz + 2.56), bevel=.08), L.cyl('t5', .15, 2.1, F.wool('#C8574A'), None, (tx, 2.8, tz + 3.6), bevel=.03, r2=.05))
    for zz, r in ((1.98, .90), (2.40, .82)): q = L.cyl(f'tg{zz}', r, .10, L.glow('tower', '#8FD0FF', 3.0), None, (tx, 2.8, tz + zz)); q.lightgroup = 'shop'; M.tag('all', q)
    cs = ['#5D6C8C', '#74809A', '#8A8494', '#A48F86', '#6D7F86', '#9A7F78', '#7C8AA6', '#B3A491']; panes = []
    for row, (y, n, lo, hi, w0, w1) in enumerate(((1.6, 44, 1.5, 4.3, 1.1, 2.3), (.4, 52, 1.0, 2.9, .9, 1.9), (-.8, 60, .6, 1.5, .8, 1.5))):
        for i in range(n):
            x = -W / 2 + W * (i + .5 * rng.random()) / n; h = lo + (hi - lo) * rng.random() ** 1.8; w = w0 + (w1 - w0) * rng.random(); c = cs[int(rng.random() * len(cs))]
            if abs(x - tx) < 2.6 and row == 0: h = min(h, 2.0)
            def make(px, k, w=w, h=h, c=c, i=i, row=row, y=y):
                b = F.box(f'b{row}{i}{k}', (w, .8, h + 1), (px, y, (h - 1) / 2), c, .10, hair=False, lump=0); F.fuzz(b, c, dens=150, length=.16, radius=.012); M.tag('all', b)
                if row == 2 and i % 3: r = F.box(f'r{row}{i}{k}', (w * 1.12, 1.0, .24), (px, y, h + .08), ['#A2523C', '#3F4A5C', '#8C5A44'][i % 3], .08, hair=False, lump=0); M.tag('all', r)
            wrap(x, w, make); nx, nz = max(1, int(w / .36)), max(1, int(h / .40)); st = rng.random((nx, nz)) < .62
            for a in range(nx):
                for bb in range(nz):
                    if st[a, bb]: panes.append((x - w / 2 + w * (a + .5) / nx, y - .43, .28 + (h - .34) * (bb + .5) / nz, .12 + .03 * rng.random(), .15 + .04 * rng.random(), int(rng.random() * 3)))
    for t, (c, p) in enumerate((('#FFC27A', 2.2), ('#FFE1B0', 2.6), ('#FFAA5C', 1.8))):
        V, FF = [], []
        for x, y, zz, a, b, k in panes:
            if k != t: continue
            for q in (-1, 0, 1):
                if abs(x + q * W) < W / 2 + .3: n = len(V); V += [(x + q * W - a / 2, y, zz - b / 2), (x + q * W + a / 2, y, zz - b / 2), (x + q * W + a / 2, y, zz + b / 2), (x + q * W - a / 2, y, zz + b / 2)]; FF.append((n, n + 1, n + 2, n + 3))
        o = L.mesh(f'pane{t}', V, FF, L.glow(f'pane{t}', c, p), smooth=False); o.lightgroup = 'shop'; M.tag('all', o)
    M.card('strip', (0, -2, W * .36 / (2 * PI / 3) / 2 - .02), (1, 0, 0), (0, 0, 1), W, W * .36 / (2 * PI / 3), 2048 / W * (2 if QUICK else 1), 'all', lift=4, depth=22)


THINGS = {
    'lamp': lamp, 'pine1': lambda M: pine(M, 1), 'pine2': lambda M: pine(M, 2), 'tree1': tree, 'cherry': lambda M: tree(M, 3, ('#F0AFBB', '#F7CFD2', '#E890A3')), 'bush1': bush, 'bush2': lambda M: bush(M, 2, ('#E9869B', '#F7EFE2', '#B79AD6'), '#5E8250'), 'bush3': lambda M: bush(M, 3, None, '#4F7A58'),
    'fort': fort, 'hanok': hanok, 'gate': gate, 'tent': tent, 'portal': portal, 'bridge': bridge, 'rail': rail, 'felt': felt, 'city': city,
}
def bake(all_):
    for k in (WANT or all_):
        C.stage(110)
        if k not in ('lamp', 'portal', 'bridge', 'rail', 'felt', 'city') and not k.startswith(('flag', 'num', 'sign', 'tram', 'cross', 'map', 'arrow')): C.street_lamps(9.0, -3.2, 5.2, 620)
        M = C.Cards(k, 110); all_[k](M); M.render(OUT, QUICK)


if __name__ == '__main__': bake(THINGS)
