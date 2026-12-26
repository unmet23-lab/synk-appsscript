# 공사 가림판. 밤의 서울의 다른 물건과 같은 결로 굽는다: 먹빛 판에 흰 빗금을 덧대어 꿰매고, 위에 작은 경고등을 하나 얹는다.
#   node experiences/synk-games/bake.mjs experiences/synk-rally/level/blender/board.py -- <나갈 폴더> <letters.npz> [--빨리]
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../blender'))
import cards as C, felt as F, lib3d as L
from things import CREAM, bake, iron, paper

INK, WOOD = '#24242A', '#8A5A34'


def board(M):
    W, H, D = 2.74, 1.30, .30; lo, hi, half = .24, H - .12, W / 2 - .15; tall = hi - lo
    body = F.box('bd', (W - .16, .17, tall + .06), (0, 0, (lo + hi) / 2), INK, .05, dens=2400, length=.05, lump=0)
    clip = lambda x: max(-half, min(half, x)); face = []; step = .62
    for i in range(-3, 6):          # 45도로 기운 흰 빗금. 테 밖으로 나가는 몫은 테에서 자른다
        a = -half + i * step - tall / 2; v0, v1 = max(0, (-half + .05 - a - step * .5) / tall), min(1, (half - .05 - a) / tall)
        if v1 - v0 > .3: face.append(F.sheet(f'st{i}', lambda u, v, a=a, v0=v0, k=v1 - v0: (lambda t, l, r: (l + (r - l) * u, -.115, lo + t * tall))(v0 + v * k, clip(a + (v0 + v * k) * tall), clip(a + step * .5 + (v0 + v * k) * tall)), 10, 10, CREAM, .045, hair=False)); F.fuzz(face[-1], CREAM, dens=3000, length=.036)
    wood = [F.bar('tp', (W, .25, .15), (0, 0, hi + .03), 'X', WOOD, r=.045), F.bar('bt', (W, .22, .13), (0, 0, lo), 'X', WOOD, r=.04), *[F.bar(f'p{s}', (.15, .23, H - .10), (s * (W / 2 - .085), 0, H / 2 - .05), 'Z', WOOD, r=.04) for s in (-1, 1)]]
    bags = [q for s in (-1, 1) for q in (F.box(f'bg{s}', (.62, .46, .24), (s * (W / 2 - .42), 0, .12), '#6E6A62', .11, dens=2000, length=.05, rot=(0, 0, s * .10)),)]
    bulb = L.ball('lp', .125, paper('bulb2', '#FFBE74', 2.1, 5), None, (0, 0, H + .20), (1, 1, 1.12), 28, 18); bulb.lightgroup = 'lamp'; cap = [L.cyl('lc', .115, .10, iron(), None, (0, 0, H + .06), bevel=.02), L.cyl('lt', .07, .05, iron(), None, (0, 0, H + .35), bevel=.015)]
    M.tag('all', body, *face, *wood, *bags); M.tag('wood', *wood); M.tag('lamp', bulb, *cap); C.light('POINT', (0, -.42, H + .30), 11, size=.16, group='lamp'); C.light('AREA', (0, -2.6, 3.0), 60, size=2.4, group='lamp', aim=(0, 0, .6))
    M.card('front', (0, -D / 2, (H + .02) / 2), (1, 0, 0), (0, 0, 1), W + .02, H + .04, 118, 'all', depth=2, twin=D); M.card('lamp', (0, 0, H + .20), (1, 0, 0), (0, 0, 1), .36, .46, 150, 'lamp', depth=2, turn=True);          # 등은 한가운데에 하나만 서서 늘 눈 쪽을 본다
    M.card('side', (W / 2, 0, (H + .06) / 2), (0, 1, 0), (0, 0, 1), .50, H + .08, 118, 'all', depth=.5, lift=.4, mirror=0); M.card('top', (0, 0, H - .015), (1, 0, 0), (0, 1, 0), W, .27, 90, 'wood', depth=.5, lift=.6)


if __name__ == '__main__': bake({'board': board})
