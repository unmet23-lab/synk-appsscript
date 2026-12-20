# 흰 바탕에서 오린 그림의 흰 테두리를 걷는다: 가장자리 띠에서 파란 채널로 덮임을 다시 재고 흰색을 빼낸다(노란 털, 초록 잎용).
# 사용: python white_matte.py <흰 바탕 원본.png> <누끼.png> <출력.png>
import sys, numpy as np, cv2
from PIL import Image
src, cut, dst = sys.argv[1:4]
C = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
a0 = np.asarray(Image.open(cut).convert('RGBA'))[..., 3].astype(np.float32) / 255
solid = (a0 > .5).astype(np.uint8)
k = lambda n: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (n, n))
inner = cv2.erode(solid, k(31)).astype(np.float32)
w = cv2.GaussianBlur(inner, (0, 0), 14) + 1e-4
F = np.dstack([cv2.GaussianBlur(C[..., c] * inner, (0, 0), 14) / w for c in range(3)])
bg = np.percentile(C[a0 < .02], 50, axis=0)
a = np.clip((bg[2] - C[..., 2]) / np.maximum(bg[2] - F[..., 2], 20), 0, 1)
a = np.clip((a - .12) / .68, 0, 1)
reach = cv2.dilate(solid, k(9)).astype(np.float32)
band = (cv2.erode(solid, k(17)) == 0)
alpha = np.where(band, a * reach, 1.0)
alpha = np.maximum(alpha, cv2.morphologyEx(alpha.astype(np.float32), cv2.MORPH_CLOSE, k(9)))  # 털 틈에 난 구멍을 메운다
un = (C - (1 - alpha[..., None]) * bg) / np.maximum(alpha[..., None], .25)
mix = np.clip((alpha[..., None] - .5) / .45, 0, 1)
rgb = np.where(band[..., None], np.clip(un * mix + F * (1 - mix), 0, 255), C)
n, lab, st, _ = cv2.connectedComponentsWithStats((alpha > .1).astype(np.uint8))
alpha[lab != 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))] = 0
Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), 'RGBA').save(dst)
print(dst, 'bg', bg.tolist(), '덮임 %.1f%%' % (alpha.mean() * 100))
