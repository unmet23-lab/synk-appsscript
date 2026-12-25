# 구운 젤리를 화면이 읽는 한 장으로 묶는다: python -X utf8 pack_press.py <구운 폴더> <나갈 폴더>
# 가운데는 옆으로 달라지지 않으니 잘라 내고 양 끝만 남긴다. 회색 그림 일곱 갈래를 눌림 세 단계로 세워 한 장(jelly.webp)에 담고, 화면이 읽으며 여섯 장으로 다시 모은다.
import json, os, sys
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
UNIT = 240                                        # 한 단위를 몇 점으로 담는지
FRAME = (-1.98, 1.98, -.96, 1.14); CAP = 1.36     # 굽는 스크립트와 같은 자리. CAP = 왼쪽 끝에서 남기는 폭
KEEP = 8


def load(name):
    im = Image.open(os.path.join(SRC, name + '.png')); a = np.asarray(im)
    if a.dtype != np.uint8: a = a.astype(np.float32) / 65535
    else: a = a.astype(np.float32) / 255
    return a


def fit(gray):
    w, h = round((FRAME[1] - FRAME[0]) * UNIT), round((FRAME[3] - FRAME[2]) * UNIT); im = Image.fromarray(gray.astype(np.float32), mode='F').resize((w, h), Image.LANCZOS); a = np.asarray(im)
    c = round(CAP * UNIT); mid = a[:, c:w - c]; col = np.repeat(np.median(mid, axis=1, keepdims=True), KEEP, axis=1)
    edge = lambda side: side                                                                          # 이음매가 튀지 않게 끝 60점은 가운데 색으로 옮겨 간다
    left, right = a[:, :c].copy(), a[:, w - c:].copy(); k = 60; t = np.linspace(0, 1, k)[None]; t = t * t * (3 - 2 * t)
    left[:, -k:] = left[:, -k:] * (1 - t) + col[:, :1] * t; right[:, :k] = right[:, :k] * t + col[:, :1] * (1 - t)
    return np.clip(np.concatenate([edge(left), col, edge(right)], axis=1), 0, 1)


def spread(gray, alpha):
    """투명한 바깥으로 가장자리 색을 번지게 해, 줄여 그릴 때 검은 테가 생기지 않게 한다"""
    g, a = gray.copy(), alpha.copy()
    for _ in range(26):
        n = sum(np.roll(np.roll(g * a, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)); w = sum(np.roll(np.roll(a, dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
        fill = np.where(w > 1e-3, n / np.maximum(w, 1e-3), g); solid = alpha > .98; g = np.where(solid, gray, fill); a = np.where(solid, 1, np.minimum(1, w))
    return g


rows = []
for p in '012':
    ink = load(f'ink-{p}'); cover = fit(ink[..., 3]); lum = lambda a: a[..., :3] @ np.array([.2126, .7152, .0722], np.float32)
    keep = lambda n: spread(fit(lum(load(f'{n}-{p}'))), cover)
    norm = load(f'norm-{p}'); solid = np.maximum(norm[..., 3:4], 1e-3)
    nx, ny = (spread(fit(np.where(norm[..., 3] > .5, norm[..., i], .5)), cover) for i in (0, 1))
    rows += [keep('ink'), keep('paper'), keep('glow'), cover, fit(lum(load(f'gloss-{p}'))), nx, ny]
h, w = rows[0].shape; sheet = np.zeros((h * 7, w * 3), np.float32)
for i, r in enumerate(rows): sheet[(i % 7) * h:(i % 7 + 1) * h, (i // 7) * w:(i // 7 + 1) * w] = r
os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, 'jelly.webp')
Image.fromarray((sheet * 255 + .5).astype(np.uint8), 'L').convert('RGB').save(path, quality=88, method=6)
print('묶음', sheet.shape, w, h, os.path.getsize(path), json.dumps({'w': w, 'h': h, 'unit': UNIT, 'cap': round(CAP * UNIT)}))
