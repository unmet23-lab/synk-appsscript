"""사진 위 글과 로고의 대비를 잰다. render.cjs가 남긴 check.json과 글을 숨긴 바탕 그림(<면>-notext.png)을 쓴다.

python docs/디자인/명함_시안_20261215/contrast.py <render 출력 폴더>

글은 14pt 이상 굵은 글이면 3:1, 그 밖은 4.5:1, 로고는 3:1을 넘어야 한다. 글 상자 안 바탕 화소마다 대비를 재서
가장 나쁜 5%(5번째 백분위)를 판정에 쓴다.
"""
import json, os, re, sys
import numpy as np
from PIL import Image

out = sys.argv[1]
rep = json.load(open(os.path.join(out, 'check.json'), encoding='utf-8'))
LOGO = {'synk-master-dark.svg': (13, 14, 18, 1.0), 'synk-master-white.svg': (255, 255, 255, 1.0),
        'synk-symbol-dark.svg': (13, 14, 18, 1.0), 'synk-symbol-white.svg': (255, 255, 255, 1.0)}


def lin(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lum(rgb):
    r, g, b = lin(rgb[..., 0]), lin(rgb[..., 1]), lin(rgb[..., 2])
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def parse(c):
    n = [float(x) for x in re.findall(r'[\d.]+', c)]
    return (n[0], n[1], n[2], n[3] if len(n) > 3 else 1.0)


def ratio(bg, fg):
    r, g, b, a = fg
    fgc = np.stack([np.full(bg.shape[:2], v) for v in (r, g, b)], -1) * a + bg * (1 - a)
    l1, l2 = lum(fgc), lum(bg)
    hi, lo = np.maximum(l1, l2), np.minimum(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


bad = 0
for face, r in rep['faces'].items():
    p = os.path.join(out, face + '-notext.png')
    if not os.path.exists(p):
        continue
    im = np.asarray(Image.open(p).convert('RGB')).astype(np.float64)
    k = im.shape[1] / r['W']
    items = [(t['text'], t['b'], parse(t['color']), 3.0 if (t['pt'] >= 14 and int(t['weight']) >= 700) else 4.5) for t in r['texts']]
    items += [('로고 ' + l['src'], l['drawn'], LOGO[l['src']], 3.0) for l in r['logos'] if l['src'] in LOGO]
    print(face)
    for name, b, fg, need in items:
        x0, y0, x1, y1 = (int(round(v * k)) for v in (b['x0'], b['y0'], b['x1'], b['y1']))
        cr = ratio(im[y0:y1, x0:x1], fg)
        p5, med = float(np.percentile(cr, 5)), float(np.median(cr))
        ok = p5 >= need
        bad += not ok
        print(f"  {'통과' if ok else '부족'}  {name[:24]:<24}  최저5% {p5:5.2f}  가운데 {med:5.2f}  기준 {need}")
print('부족', bad)
sys.exit(1 if bad else 0)
