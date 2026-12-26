# plates.cjs가 찍은 온 그림 여섯 장을 앱에 담는다: python plates.py <찍은 폴더> <앱의 assets/home>
# 가야금은 글과 단추가 놓이는 자리에 방과 같은 그늘을 입힌다. 휴대폰은 390x844, 넓은 화면은 1440x900 창의 그늘이다(rooms/strings.mjs의 quiet, strings-gl.mjs의 top과 low)
import os, sys
import numpy as np
from PIL import Image
T, A = sys.argv[1], sys.argv[2]
SIZE = {'curtain-ph': (852, 1846), 'curtain-pc': (1586, 992), 'strings-ph': (852, 2406), 'strings-pc': (1912, 1552), 'noya-ph': (852, 1846), 'noya-pc': (1586, 992)}
SHADE = {'strings-ph': (844, (-7.8, -80.14, .47606), (172, 140, 9999, .46)), 'strings-pc': (900, (0, -46.67, .90794), (200, 110, 662.4, .52))}
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
for name, (w, h) in SIZE.items():
    if not os.path.exists(f'{T}/{name}.png'): continue
    im = Image.open(f'{T}/{name}.png').convert('RGB'); got = im.size; im = im.crop((0, 0, w, h))
    if name in SHADE:
        high, (x0, y0, s), q = SHADE[name]; a = np.asarray(im).astype(np.float64) / 255; lin = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
        x = np.arange(w)[None, :] * s + x0; y = (np.arange(h)[:, None] - 300) * s + y0
        top = (1 - step(q[0] * .80, q[0] * 1.55, y)) * (1 - step(q[2] * .82, q[2] * 1.35, x)); low = step(high - q[1] * 1.7, high - q[1] * .7, y)
        lin *= (1 + (q[3] - 1) * np.maximum(top, low))[..., None]; a = np.where(lin <= .0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - .055); im = Image.fromarray(np.uint8(np.clip(a * 255 + .5, 0, 255)))
    out = f"{A}/{name.replace('-ph', '')}.webp"; im.save(out, quality=84, method=6); print(name, got, '→', im.size, os.path.getsize(out) // 1024, 'KB')
