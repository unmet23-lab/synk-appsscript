# 꼬리 끝(크림색) 너머의 뒷다리가 꼬리처럼 이어져 보이던 것을, 어둠에 잠기게 눌러 준다. 꼬리는 크림색 끝에서 끝나 보인다
# python tail.py <고치기 전 art 폴더> <나갈 art 폴더>
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1:3]; LIFT = .6
dec = lambda v: np.where((s := (v / 255.) ** (1 / LIFT)) <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)
enc = lambda l: np.where(l <= .0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - .055) ** LIFT * 255
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
# 이름: (크림색 그림자가 시작되는 x 둘, 뒷다리 윗선의 점들, 어두워지는 높이 둘, 오른쪽 끝에서 남기는 밝기)
SPEC = {'ph': ((352, 440), [(0, 1518), (640, 1517), (680, 1514), (720, 1511), (760, 1506), (800, 1501), (852, 1493)], (-16, 22), .10, (640, 852)),
        'pc': ((690, 780), [(0, 860), (925, 859), (1100, 847), (1250, 835), (1400, 815), (1536, 795)], (-14, 20), .30, (1050, 1500))}
for name, (xs, line, ys, keep, far) in SPEC.items():
    im = Image.open(f'{src}/{name}.webp').convert('RGB'); a = np.asarray(im, float); h, w = a.shape[:2]; who = np.asarray(Image.open(f'{src}/{name}-who.webp').convert('RGB').resize((w, h), Image.LANCZOS), float)[..., 1] / 255
    y, x = np.mgrid[0:h, 0:w]; top = np.interp(np.arange(w), *zip(*line))[None]
    dark = step(*ys, y - top) * step(*xs, x) * (1 - step(.12, .6, who)); left = .06 + (keep - .06) * step(*far, x); m = 1 - dark * (1 - left)
    b = np.clip(enc(dec(a) * m[..., None]), 0, 255).round().astype('uint8'); b[m > .999] = a[m > .999].astype('uint8'); Image.fromarray(b).save(f'{out}/{name}.webp', quality=93, method=6); print(name, im.size, round(float(m.min()), 3))
