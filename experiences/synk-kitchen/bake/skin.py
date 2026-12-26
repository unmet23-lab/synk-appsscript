# 어묵의 겉: 기름에 부친 노릇한 빛과 짙게 익은 자리(위 절반), 결을 따라 잡힌 무른 주름의 높낮이(아래 절반). python skin.py <나갈 그림.webp>
import sys
import numpy as np
import cv2
from PIL import Image
N = 512
rng = np.random.default_rng(11)


def noise(f, seed, ax=1.0, ay=1.0):
    """이어지는 무늬: 성긴 난수판을 부드럽게 늘린다"""
    r = np.random.default_rng(seed)
    w, h = max(3, int(round(f * ax))), max(3, int(round(f * ay)))
    g = r.random((h, w)).astype(np.float32)
    g = np.pad(g, 3, mode='wrap')
    k = cv2.resize(g, ((w + 6) * N // w, (h + 6) * N // h), interpolation=cv2.INTER_CUBIC)
    oy, ox = 3 * N // h, 3 * N // w
    return k[oy:oy + N, ox:ox + N]


def fbm(f, seed, n=5, gain=0.55, **k):
    a, s, t = 1.0, 0, 0
    for i in range(n):
        s = s + a * noise(f * 2 ** i, seed + i, **k)
        t += a
        a *= gain
    return s / t


def warp(im, dx, dy):
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    return cv2.remap(im.astype(np.float32), (x + dx) % N, (y + dy) % N, cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
wx, wy = (fbm(3, 50, 3) - .5) * 150, (fbm(3, 60, 3) - .5) * 150
toast = sm(.44, .74, warp(fbm(2.6, 10, 4, .5), wx, wy))                  # 짙게 익은 자리
cloud = warp(fbm(6, 20, 4, .55), wx, wy)
blur = lambda im, r: cv2.GaussianBlur(im.astype(np.float32), (0, 0), r, borderType=cv2.BORDER_WRAP if False else cv2.BORDER_REFLECT)
ridge = lambda f, seed, ax, ay, k: blur(1 - np.abs(2 * warp(fbm(f, seed, 2, .45, ax=ax, ay=ay), wx * k, wy * k) - 1), 3.0)
wr = sm(.55, 1.0, ridge(5.5, 30, .6, 1.5, .8)) ** 1.6                     # 넓고 무른 주름
wr2 = sm(.60, 1.0, ridge(11, 40, .8, 1.3, .5)) ** 1.8
fine = fbm(60, 70, 3, .6)
lin = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
A, B, C = lin('#DDB075'), lin('#CB9654'), lin('#A86A32')
c = A + (B - A) * sm(.30, .70, cloud)[..., None]
c = c + (C - c) * (toast * .72)[..., None]
c = c * (1 + .07 * wr + .04 * wr2 - .03)[..., None] * (1 + .10 * (fine - .5))[..., None]
h = np.clip(.18 + .42 * wr + .24 * wr2 + .16 * cloud + .10 * (fine - .5), 0, 1)
im = np.concatenate([np.clip(c, 0, 1), np.repeat(h[..., None], 3, 2)], 0)          # 위 절반은 빛깔, 아래 절반은 높낮이
Image.fromarray((im * 255 + .5).astype(np.uint8)).save(sys.argv[1], quality=88, method=6)
print('DONE', c.mean((0, 1)), h.min(), h.max())
