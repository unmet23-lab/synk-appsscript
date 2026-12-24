# python 겹치기.py <구운 폴더> <이름|이름+이름+…> <나갈 파일> [바닥 빛] [빛이 차오른 높이] [깊어지는 정도] [높이의 잣대]
# 바닥에 고인 빛 위에 몸과 구슬을 겹친다. 몸은 앱의 셰이더(stage/shader.mjs)와 같은 셈으로 봉우리를 깊게 하고, 겉에 맺힌 윤기는 그대로 둔다.
# 이름을 +로 이으면 한 바닥에 나란히 선 장면으로 겹친다(바닥의 빛은 더한다)
import sys, os
import numpy as np
from PIL import Image
import cv2
D, names, OUT = sys.argv[1], sys.argv[2].split('+'), sys.argv[3]
num = lambda i, d: float(sys.argv[i]) if len(sys.argv) > i else d
gain, well, much, tall = num(4, .62), num(5, 1.2), num(6, 1.0), num(7, 1.0); TOP = 6.0
rd = lambda p: cv2.imdecode(np.fromfile(p, np.uint8), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def grade(c, a, z):
    """앱의 셰이더(stage/shader.mjs)와 같은 셈. 봉우리는 깊고 밑동은 맑다"""
    H = c.shape[0]; k = max(3, int(H * .055) | 1); solid = a > .5
    full = np.where(solid[..., None], c, 0); wide = cv2.dilate(full, np.ones((k, k), np.uint8)); full = np.where(solid[..., None], c, wide)
    calm = cv2.morphologyEx(full, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))); calm = np.minimum(cv2.GaussianBlur(calm, (0, 0), k * .16), full)
    more = full - calm; gloss = np.clip(2.2 * more.max(-1, keepdims=True), 0, 1)
    up = z * TOP * np.cos(np.radians(20)) / tall; deep = (much * sm(well - 1.7, well + 1.7, up))[..., None]
    out = np.power(np.maximum(calm, 0), 1 + 1.1 * deep) * (1 - .5 * deep)
    return out * (1 - gloss) + full * gloss


base = None
for n in names:
    f = rd(f'{D}/f-{n}.png')[..., :3]; add = np.clip(f - np.percentile(f, 1, axis=(0, 1)), 0, 1) * gain
    base = add if base is None else base + add
out = np.array([10, 10, 10], np.float32) / 255 + base
for n in names:
    b = rd(f'{D}/b-{n}.png'); c, a = b[..., :3], b[..., 3]; z = rd(f'{D}/z-{n}.png'); z = np.where(z[..., 3] > .02, z[..., 0], 0); c = grade(c, a, z)
    out = out * (1 - a[..., None]) + c * a[..., None]; op = f'{D}/o-{n}.png'
    if os.path.exists(op): o = rd(op); k = o[..., 3:4]; out = out * (1 - k) + (1 - (1 - o[..., :3]) * .84) * k
g = (np.random.default_rng(3).random(out.shape[:2] + (1,)) - .5) / 255
im = Image.fromarray((np.clip(out[..., ::-1] + g, 0, 1) * 255 + .5).astype(np.uint8)); im.save(OUT, **({'quality': 95, 'method': 6} if OUT.endswith('.webp') else {})); print(OUT, im.size)
