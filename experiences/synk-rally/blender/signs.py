# 길 위에 거는 것들: 알아들은 말이 펼쳐지는 현수막, 갈림길의 표지판, 건널목과 전차, 빨래 골목의 이불, 노야의 방석.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/blender/signs.py -- <나갈 폴더> <letters.npz> [--빨리] [이름…]
import math, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cards as C, felt as F, lib3d as L
from things import CREAM, PI, bake, iron, paper

NAVY, CORAL = '#263458', '#C8574A'
wide = lambda text, size: (F.LETTERS[text].shape[1] - 80) / 220 * size


def flag(M, text, c=NAVY, size=1.24, trim=CORAL, pad=.92):
    """말 한마디를 수놓은 천. 원점은 매달린 막대다. 화면에서는 말려 있다가 불이 켜질 때 또르르 풀린다"""
    w, h = max(1.7, wide(text, size) + pad), 1.96; n = max(3, round(w / .72)); wave = lambda u, v: -.055 * math.sin(u * PI * 3 + .7) * v - .04 * math.sin(v * PI)
    low = lambda u: h - .16 + .16 * abs(math.sin(n * PI * u)) ** .7
    M.tag('all', F.sheet('cloth', lambda u, v: ((u - .5) * w, wave(u, v), -low(u) * v), n * 8, 12, c, .085, dens=2600))
    edge = [((u - .5) * w, wave(u, 1) - .035, -low(u)) for u in np.linspace(0, 1, n * 10 + 1)]; M.tag('all', L.tube('trim', [(-w / 2, -.035, 0), *[(-w / 2, wave(0, v) - .035, -low(0) * v) for v in (.3, .6, .9)], *edge, *[(w / 2, wave(1, v) - .035, -low(1) * v) for v in (.9, .6, .3)], (w / 2, -.035, 0)], .050, F.wool(trim), res=4))
    M.tag('all', F.rods('st', F.running(F.frame_path(w - .36, h - .58, .16, -.125, -h * .5 + .09), (0, -1, 0), .16, .11), .021, CREAM), F.word('t', text, size, (0, -.135, -h * .5 + .09), CREAM, .13))
    M.tag('all', F.bar('rod', (w + .42, .15, .15), (0, 0, .05), 'X', '#8A5A34'), *[L.ball(f'k{s}', .13, F.wool(trim), None, (s * (w / 2 + .24), 0, .05), (1, 1, 1), 24, 16) for s in (-1, 1)], *[L.tube(f'h{s}', [(s * w * .36, 0, .1), (s * w * .355, 0, .52)], .022, iron()) for s in (-1, 1)])
    C.light('AREA', (0, -2.4, .9), 62, size=1.8, aim=(0, 0, -h * .55)); C.light('AREA', (0, -2.0, -3.2), 22, size=1.6, aim=(0, 0, -h * .5), group='lamp')
    M.card('all', (0, -.06, -h / 2 + .20), (1, 0, 0), (0, 0, 1), w + .74, h + .80, 108, 'all', depth=2.4)


def wire(M):
    """길을 가로지르는 줄. 전구 아홉이 드문드문 달렸다"""
    W, sag = 12.8, .55; z = lambda x: -sag * (1 - (2 * x / W) ** 2); M.tag('all', L.tube('w', [(x, 0, z(x)) for x in np.linspace(-W / 2, W / 2, 25)], .026, iron()))
    for i in range(9): x = -W / 2 + W * (i + .5) / 9; b = L.ball(f'b{i}', .135, paper('bulb3', '#FFBE74', 2.0, 5), None, (x, 0, z(x) - .27), (1, 1, 1.2), 24, 16); b.lightgroup = 'lamp'; M.tag('all', b, L.cyl(f'c{i}', .062, .12, iron(), None, (x, 0, z(x) - .09), bevel=.01))
    M.card('all', (0, 0, -.42), (1, 0, 0), (0, 0, 1), W + .1, 1.10, 58, 'all', depth=2)


def sign(M, text, c='#2C6650'):
    """갈림길의 표지판. 서울 길에서 보는 초록 판이다"""
    w, h = 3.95, 1.56; M.tag('all', F.box('bd', (w, .24, h), (0, 0, 0), c, .16, dens=2600), L.tube('ln', F.frame_path(w - .26, h - .26, .14, -.135, 0)[:-1], .034, F.wool(CREAM), cyclic=True), F.word('t', text, 1.06, (0, -.17, 0), CREAM, .12))
    for s in (-1, 1):
        M.tag('all', L.tube(f'n{s}', [(s * 1.15, .02, h / 2), (s * 1.15, -.05, h / 2 + .30), (s * 1.15, -.52, h / 2 + .36)], .030, iron()), L.cyl(f'cp{s}', .16, .13, iron(), None, (s * 1.15, -.56, h / 2 + .32), (math.radians(-28), 0, 0), .02, 28, .08)); C.light('AREA', (s * 1.15, -1.15, h / 2 + .50), 30, size=.7, aim=(s * .7, 0, -.15))
    M.card('all', (0, -.14, .16), (1, 0, 0), (0, 0, 1), w + .2, h + .74, 108, 'all', depth=1.6)


def gantry(M):
    """표지판이 걸리는 나무 문"""
    H, X = 6.95, 6.35
    for s in (-1, 1): M.tag('post', F.bar(f'p{s}', (.36, .36, H), (s * X, 0, H / 2), 'Z', '#8A5A34', r=.06), *F.stones(f'st{s}', .95, .62, (s * X, 0, 0), depth=.8, row=.30), F.rods(f'wr{s}', [((s * X + .23 * math.cos(a), .23 * math.sin(a), 1.3 + a * .012), (s * X + .23 * math.cos(a + .5), .23 * math.sin(a + .5), 1.3 + (a + .5) * .012)) for a in np.arange(0, 44, .5)], .030, CORAL))
    M.tag('beam', F.bar('b1', (X * 2 + .9, .30, .30), (0, 0, H - .1), 'X', '#8A5A34', r=.05), F.bar('b2', (X * 2 - .3, .20, .17), (0, 0, H - .56), 'X', '#7A4E2C', r=.04), *[F.bar(f'v{x}', (.16, .16, .36), (x, 0, H - .33), 'Z', '#7A4E2C') for x in (-4.6, -2.2, 0, 2.2, 4.6)])
    C.light('POINT', (-4.9, -1.6, 4.6), 170, size=.4, group='lamp'); C.light('POINT', (4.9, -1.6, 4.6), 170, size=.4, group='lamp')
    M.card('post', (X, -.42, H / 2 + .06), (1, 0, 0), (0, 0, 1), 1.15, H + .2, 62, 'post', depth=2, mirror=0); M.card('beam', (0, -.17, H - .32), (1, 0, 0), (0, 0, 1), X * 2 + 1.0, .82, 58, 'beam', depth=1)


def tram(M):
    """옛 서울의 전차. 옆모습으로 길을 가로질러 간다"""
    W, g, cr = 10.0, '#2F6B57', '#EFE0C6'; M.tag('all', F.box('lo', (W, 2.1, 1.16), (0, 0, 1.18), g, .20, dens=1500, length=.05), F.box('band', (W + .04, 2.14, .14), (0, 0, 1.80), CORAL, .05, dens=1500, length=.04), F.box('top', (W, 2.1, .42), (0, 0, 3.02), cr, .10, dens=1500, length=.05), F.box('rf', (W + .30, 2.4, .36), (0, 0, 3.36), F.shade(g, .82), .17, dens=1500, length=.05), F.box('rf2', (W * .70, 1.3, .30), (0, 0, 3.62), F.shade(g, .95), .12, dens=1500, length=.05))
    n = 8; xs = np.linspace(-W / 2 + .13, W / 2 - .13, n + 1)
    for i, x in enumerate(xs): M.tag('all', F.box(f'q{i}', (.27, .22, 1.0), (float(x), -.94, 2.36), cr, .06, dens=1500, length=.04))
    for i in range(n):
        a, b = float(xs[i]), float(xs[i + 1]); m = (a + b) / 2; door = i in (1, n - 2); M.tag('all', F.warm(f'w{i}', b - a, 1.04, (m, -.80, 2.36), 1.45), F.bar(f's{i}', (b - a - .2, .12, .07), (m, -.92, 2.05 if not door else 2.36), 'X', '#7A4E2C'))
        if not door: M.tag('all', F.box(f'cu{i}', ((b - a) * .26, .05, .72), (a + (b - a) * .28, -.84, 2.50), ['#C8574A', '#D9A05B'][i % 2], .02, hair=False), F.box(f'cv{i}', ((b - a) * .26, .05, .72), (b - (b - a) * .28, -.84, 2.50), ['#C8574A', '#D9A05B'][i % 2], .02, hair=False))
        else: M.tag('all', F.bar(f'dr{i}', (b - a - .24, .16, 1.16), (m, -1.02, 1.26), 'Z', '#8A5A34'), F.bar(f'dk{i}', (.09, .10, .30), (m + .28, -1.12, 1.40), 'Z', '#C89B4B'))
    M.tag('all', F.rods('st', F.running([(-W / 2 + .3, -1.075, .92), (W / 2 - .3, -1.075, .92)], (0, -1, 0), .20, .14), .028, CREAM), F.box('ds', (2.5, .16, .74), (0, -1.16, 3.52), NAVY, .10, dens=2600), F.word('dt', '서울', .60, (0, -1.27, 3.52), CREAM, .08))
    for x in (-3.4, -2.2, 2.2, 3.4): M.tag('all', L.cyl(f'wh{x}', .44, .22, L.mat('rub', '#23222B', rough=.6), None, (x, -.95, .44), (PI / 2, 0, 0), .05, 36), L.cyl(f'hb{x}', .19, .26, L.mat('brass', '#C89B4B', rough=.3, metal=1), None, (x, -.97, .44), (PI / 2, 0, 0), .04, 28))
    M.tag('all', F.box('un', (8.2, 1.6, .26), (0, 0, .62), '#2C2B33', .06, hair=False), *[F.bar(f'stp{x:.0f}', (1.1, .34, .08), (float(x), -1.16, .56), 'X', '#7A4E2C') for x in ((xs[1] + xs[2]) / 2, (xs[-2] + xs[-3]) / 2)], L.tube('pole', [(.4, .2, 3.76), (1.9, .2, 4.62)], .035, iron()))
    for s in (-1, 1): b = L.ball(f'hl{s}', .17, paper('hl', '#FFE0A8', 3.2, 5), None, (s * (W / 2 + .04), -.55, 1.42), (.6, 1, 1), 28, 18); b.lightgroup = 'shop'; M.tag('all', b)
    C.light('AREA', (0, -2.4, 5.0), 60, size=2.4, aim=(0, -1, 3.4)); C.light('AREA', (0, -5, 5.2), 420, size=4, aim=(0, 0, 1.4), group='lamp')
    M.card('all', (0, -1.05, 2.36), (1, 0, 0), (0, 0, 1), W + .7, 4.74, 78, 'all', depth=3.4)


def cross(M):
    """건널목 기둥: 열십자로 엇갈린 판과 붉은 등 둘, 작은 종"""
    M.tag('all', F.bar('p', (.17, .17, 3.3), (0, 0, 1.65), 'Z', '#8A5A34', r=.04), *F.stones('ft', .60, .40, (0, 0, 0), depth=.6, row=.2), F.bar('arm', (1.10, .12, .12), (0, -.05, 2.10), 'X', '#7A4E2C'))
    for s in (-1, 1):
        q = F.box(f'x{s}', (1.62, .10, .27), (0, -.14 - .05 * (s > 0), 2.92), CREAM, .06, dens=2400, rot=(0, s * math.radians(38), 0)); M.tag('all', q); r = F.rods(f'xr{s}', F.running([(-.70, -.075, 0), (.70, -.075, 0)], (0, -1, 0), .20, .12), .030, CORAL); r.location = (0, -.14 - .05 * (s > 0), 2.92); r.rotation_euler = (0, s * math.radians(38), 0); M.tag('all', r)
        b = L.ball(f'l{s}', .19, paper('red', '#FF5A3C', 2.4, 5), None, (s * .42, -.18, 2.10), (1, .7, 1), 30, 20); b.lightgroup = 'shop'; M.tag('all', b, L.tube(f'rim{s}', [(s * .42 + math.cos(a) * .24, -.14, 2.10 + math.sin(a) * .24) for a in [k / 20 * 2 * PI for k in range(20)]], .042, iron(), cyclic=True))
    M.tag('all', L.lathe('bell', [(.17, 0), (.165, .02), (.12, .10), (.07, .15), (0, .165)], L.mat('brass', '#C89B4B', rough=.28, metal=1), None, (0, 0, 3.30), 32)); M.card('all', (0, -.10, 1.80), (1, 0, 0), (0, 0, 1), 1.75, 3.75, 84, 'all', depth=2, turn=True)


def arm(M):
    """건널목 차단봉. 원점은 기둥에 꿴 축이고 봉은 왼쪽으로 뻗는다. 내리고 올리는 것은 화면이 한다"""
    W, n = 6.3, 9; M.tag('all', *[F.box(f's{i}', (W / n + .01, .17, .22), (-(i + .5) * W / n, 0, 0), [CORAL, CREAM][i % 2], .07, dens=1900, length=.045, lump=0) for i in range(n)])
    for i in range(8): x = -(i + .75) * W / 8.2; b = L.ball(f'pm{i}', .088, F.wool([CREAM, CORAL][i % 2]), None, (x + .01, -.03, -.33), (1, 1, 1), 24, 16); F.fuzz(b, [CREAM, CORAL][i % 2], 9000, .026, lift=.45); M.tag('all', b, L.tube(f'pt{i}', [(x, -.02, -.10), (x + .012, -.03, -.28)], .016, F.wool(CREAM)))
    for x in (-W + .12, -W * .52): b = L.ball(f'rl{x:.1f}', .115, paper('red', '#FF5A3C', 2.4, 5), None, (x, -.10, .19), (1, .8, 1), 28, 18); b.lightgroup = 'shop'; M.tag('all', b, L.cyl(f'rb{x:.1f}', .07, .08, iron(), None, (x, -.05, .10), bevel=.015))
    M.tag('all', F.box('cw', (.62, .28, .44), (.42, 0, 0), NAVY, .10, dens=2200)); C.light('AREA', (-W * .5, -2.4, 2.4), 120, size=3.0, group='lamp', aim=(-W * .5, 0, 0)); M.card('all', (-W / 2 + .34, -.10, -.05), (1, 0, 0), (0, 0, 1), W + 1.2, .86, 90, 'all', depth=1.6)


def quilt(M):
    """빨랫줄에 널린 조각보 이불"""
    W, H = 4.3, 2.35; cs = ['#33466B', '#C8574A', '#F0E2CB', '#7E9A62', '#D9A05B', '#8FB0C0']; sag = lambda u: -.16 * (1 - (2 * u - 1) ** 2); wave = lambda u, v: .09 * math.sin(u * 9 + 1) * v - .05 * math.sin(v * 3)
    for i in range(5):
        for j in range(3):
            a, b = i / 5, j / 3; M.tag('all', F.sheet(f'q{i}{j}', lambda u, v, a=a, b=b: ((a + u / 5 - .5) * W, wave(a + u / 5, b + v / 3) - .03 * math.sin(PI * u) * math.sin(PI * v), sag(a + u / 5) - (b + v / 3) * H), 6, 6, cs[(i * 2 + j * 3 + (i * j) % 2) % 6], .11, dens=2000))
    M.tag('all', F.rods('st', [s for i in range(1, 5) for s in F.running([((i / 5 - .5) * W, wave(i / 5, v) - .07, sag(i / 5) - v * H) for v in np.linspace(.02, .98, 8)], (0, -1, 0), .13, .09)] + [s for j in range(1, 3) for s in F.running([((u - .5) * W, wave(u, j / 3) - .07, sag(u) - j / 3 * H) for u in np.linspace(.01, .99, 16)], (0, -1, 0), .13, .09)], .018, CREAM), L.tube('ln', [((u - .5) * (W + 1.4), 0, sag(u) + .03) for u in np.linspace(-.12, 1.12, 20)], .024, iron()), *[F.bar(f'pg{k}', (.10, .15, .32), ((k / 4 - .5) * (W - .3), -.04, sag(k / 4) + .02), 'Z', '#C99A62', r=.02) for k in range(5)])
    M.card('all', (0, -.05, -H / 2 + .05), (1, 0, 0), (0, 0, 1), W + .5, H + .75, 74, 'all', depth=2)


def mat(M):
    """길 한복판에 펴 놓은 노야의 잠자리: 누비 요와 베개, 걷어찬 조각 이불, 머리맡의 종이등"""
    W, D, H = 2.7, 1.7, .36; cs = ['#C8574A', '#F0E2CB', '#D9A05B', '#7E9A62', '#8FB0C0', '#B9503F']
    M.tag('all', F.box('yo', (W, D, H), (0, 0, H / 2), '#E9D6B8', .17, dens=1700, length=.05), F.box('pipe', (W + .05, D + .05, .10), (0, 0, H * .52), CORAL, .05, dens=1700, length=.045), F.rods('yq', [s for k in range(-3, 4) for s in F.running([(k * W / 7.4, -D / 2 - .012, .07), (k * W / 7.4, -D / 2 - .012, H - .07)], (0, -1, 0), .07, .05)] + F.running([(-W / 2 + .2, -D / 2 + .16, H + .005), (W / 2 - .2, -D / 2 + .16, H + .005)], (0, 0, 1), .13, .09), .022, CREAM))
    M.tag('all', F.box('pil', (.92, .52, .30), (-W / 2 + .62, .30, H + .13), '#8FB0C0', .14, dens=1900, length=.045, rot=(0, .06, .10)), F.box('pe', (.10, .54, .31), (-W / 2 + .20, .27, H + .12), CREAM, .05, dens=1900, length=.04, rot=(0, .06, .10)))
    fold = lambda u, v: (W / 2 - .98 + u * 1.14 + .06 * math.sin(v * 5), -D / 2 - .10 + v * (D + .1), H + .04 + .13 * math.sin(PI * min(1, u * 1.1)) + .06 * math.sin(u * 7 + v * 4) - (.30 * max(0, .16 - v) / .16) - max(0, u - .82) * 1.4)
    for i in range(4):
        for j in range(4): M.tag('all', F.sheet(f'b{i}{j}', lambda u, v, i=i, j=j: fold((i + u) / 4, (j + v) / 4), 5, 5, cs[(i * 2 + j * 3) % 6], .10, dens=1900))
    x, y = W / 2 + .52, -.10; ln = L.ball('ll', .30, paper('hanji', '#FFC58A', 1.55), None, (x, y, .62), (1, 1, 1.12), 40, 26); ln.lightgroup = 'lamp'
    M.tag('all', ln, *[L.tube(f'lr{i}', [(x + math.cos(a) * q, y + math.sin(a) * q, .62 + h) for a in [k / 24 * 2 * PI for k in range(24)]], .009, L.mat('rib', '#C98B4E', rough=.8), cyclic=True) for i in range(-3, 4) for h, q in [(i / 4 * .336, .30 * math.sqrt(max(0, 1 - (i / 4) ** 2)))]], L.cyl('lb', .16, .07, F.wood('Z', '#6E4527'), None, (x, y, .27), bevel=.02), L.cyl('lt', .12, .07, F.wood('Z', '#6E4527'), None, (x, y, .95), bevel=.02))
    M.tag('all', *[F.bar(f'lg{k}', (.045, .045, .30), (x + math.cos(a) * .17, y + math.sin(a) * .17, .14), 'Z', '#7A4E2C', r=.015) for k, a in enumerate((.6, 2.7, 4.8))], L.tube('lh', [(x - .11, y, .97), (x - .07, y, 1.12), (x + .07, y, 1.12), (x + .11, y, .97)], .016, iron()))
    C.light('POINT', (x - .10, y - .42, .72), 34, size=.26, group='lamp'); C.light('AREA', (0, -2.6, 3.0), 60, size=2.6, group='lamp', aim=(0, 0, .3))
    M.card('all', (.28, -.10, .66), (1, 0, 0), (0, .21, .978), 3.9, 1.62, 110, 'all', lift=3, depth=7, turn=True)


SIGNS = {
    **{f'flag-{k}': (lambda M, t=t: flag(M, t)) for k, t in (('L', '왼쪽'), ('R', '오른쪽'), ('slow', '천천히'), ('fast', '빨리'), ('go', '출발'), ('goal', '도착'))},
    **{f'num-{k}': (lambda M, t=t: flag(M, t, '#B9503F', 1.24, CREAM, .80)) for k, t in ((1, '하나'), (2, '둘'), (3, '셋'))},
    **{f'sign-{k}': (lambda M, t=t: sign(M, t)) for k, t in (('station', '서울역'), ('hall', '시청'), ('market', '시장'), ('museum', '박물관'))},
    'wire': wire, 'gantry': gantry, 'tram': tram, 'cross': cross, 'arm': arm, 'quilt': quilt, 'mat': mat,
}
if __name__ == '__main__': bake(SIGNS)
