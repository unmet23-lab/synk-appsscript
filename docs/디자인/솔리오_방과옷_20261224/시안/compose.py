"""따로 구운 친구와 그림자를 다른 방에 얹어, 그 방에서 처음부터 구운 것과 견준다.
python -X utf8 compose.py <친구를 구운 폴더> <얹을 방에서 구운 폴더> <나갈 그림>"""
import sys
import numpy as np
from PIL import Image, ImageFilter
D = 'D:/SYNK_tmp/solio-roomset-20261224/'
a, b, out = sys.argv[1:4]
rd = lambda p, m='RGB': np.asarray(Image.open(p).convert(m), np.float32) / 255
L = lambda n: D + f'out/{n}.png/'


def shade(d):
    """그림자만 남긴 곱하기 그림. 굽기 잡티를 누르려고 살짝 고르고, 1을 넘는 것(튕긴 빛)은 버린다"""
    s, n = rd(L(d) + 'shade.png'), rd(L(d) + 'bare.png')
    q = np.clip((s + .004) / (n + .004), 0, 1)
    g = Image.fromarray((q * 255 + .5).astype(np.uint8)).filter(ImageFilter.MedianFilter(3))
    return np.asarray(g, np.float32) / 255


def over(bg, d):
    r = rd(L(d) + 'rgba.png', 'RGBA')
    return bg * (1 - r[..., 3:]) + r[..., :3] * r[..., 3:]


mine = over(rd(L(b) + 'bare.png') * shade(a), a)
true = over(rd(L(b) + 'shade.png'), b)
df = np.abs(mine - true).mean(2) * 255
who = rd(L(b) + 'rgba.png', 'RGBA')[..., 3] > .5
sh = (shade(b).mean(2) < .93) & ~who
print('전체 차이 %.2f, 친구 몸 %.2f, 그림자 자리 %.2f, 나머지 %.2f (255 가운데)' % (df.mean(), df[who].mean(), df[sh].mean(), df[~who & ~sh].mean()))
print('몸의 밝기 비율(제 방에서 구운 것 / 얹은 것)', [round(float(true[who][:, i].mean() / mine[who][:, i].mean()), 3) for i in range(3)])
h = [Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype(np.uint8)) for x in (true, mine)]
w, hh = h[0].size; o = Image.new('RGB', (w, hh * 2 + 8), 'white'); o.paste(h[0], (0, 0)); o.paste(h[1], (0, hh + 8)); o.save(D + 'out/' + out, quality=90)
