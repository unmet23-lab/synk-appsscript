"""구운 그림을 앱이 읽는 꼴로 바꾼다. python -X utf8 mkweb.py [walnut] [bakery]
옆방(edge)과 벽(wall)은 저장소 묶기.py의 side_wall과 같은 셈이다. 바탕과 겹치게 구운 띠를 잘라 내고, 그보다 넓은 창은 맨 끝 줄을 늘여 채운다"""
import os, sys
import numpy as np
from PIL import Image
D = 'D:/SYNK_tmp/solio-roomset-20261224/'
load = lambda p: np.asarray(Image.open(p).convert('RGB'), np.float32)


def side(s, h=800, w=640):
    more, by = load(D + f'out/edge_{s}.png'), load(D + f'out/plate_{s}.png')
    lap = more.shape[1] - by.shape[1] // 4
    print(s, '옆방', more.shape, '겹친 띠', lap, '차이', round(float(np.abs(more[:, :lap] - by[:, -lap:]).mean()), 2))
    Image.fromarray(more[:, lap:].astype(np.uint8)).save(D + f'web/edge_{s}.webp', quality=88, method=4)
    col = more[:, -6:].mean(1, keepdims=True).astype(np.uint8)
    col = np.asarray(Image.fromarray(col).resize((1, h), Image.LANCZOS), np.float32).reshape(h, 3)
    out = np.zeros((h, w, 3), np.float32)
    for x in range(w):
        t = x / (w - 1); sg = 46 * min(1, t * 2.2) ** 1.3; c = col
        if sg >= .3:
            r = int(sg * 3) + 1; k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * sg * sg)); k /= k.sum()
            p = np.pad(col, ((r, r), (0, 0)), mode='edge')
            c = np.stack([np.convolve(p[:, i], k, 'valid') for i in range(3)], 1)
        out[:, x] = c * (1 - .10 * t)
    out += np.random.default_rng(7).normal(0, .5, (h, w))[..., None]
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(D + f'web/wall_{s}.webp', quality=92, method=4)


for s in sys.argv[1:] or ('walnut', 'bakery'):
    side(s)
    for k in ('final', 'plate'):
        Image.open(D + f'out/{k}_{s}.png').convert('RGB').save(D + f'web/{k}_{s}.webp', quality=90, method=4)
