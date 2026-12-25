# 구운 달과 매화 가지를 화면이 쓸 재료로 다듬는다
#   python -X utf8 재료.py <달 그림> <가지 그림> <나갈 폴더>
# 달: 잔 점과 작은 분화구를 지우고 바다(큰 얼룩)만 남긴다. 물에 비친 달은 본디 그만큼만 보이고, 빽빽한 점이 남으면 눈에 거슬린다
# 가지: 흰 데는 빛이 지나가고 검은 데는 막는 그림 한 장(그늘과 비침이 함께 쓴다)
import sys, os
import numpy as np
import cv2
from PIL import Image
from scipy import ndimage as nd

MOON, TWIG, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)

# ------------------------------------------------------------------ 달
a = np.asarray(Image.open(MOON).convert('RGB')).astype(np.float32) / 255
g = a.mean(-1)
on = nd.binary_fill_holes(g > 0.16)
ys, xs = np.where(on)
cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
r = (xs.max() - xs.min() + ys.max() - ys.min()) / 4
N = 1024
R = N * 0.47                                  # 둘레에 조금 여유를 둔다
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
sx, sy = (xx + 0.5 - N / 2) / R * r + cx, (yy + 0.5 - N / 2) / R * r + cy
m = nd.map_coordinates(g, [sy, sx], order=1, mode='nearest')
d = np.hypot(xx + 0.5 - N / 2, yy + 0.5 - N / 2) / R
# 둥근 끝의 어두운 데가 안으로 번지지 않게 판 바깥은 가까운 안쪽 값으로 채우고 다듬는다
idx = nd.distance_transform_edt(d > 0.975, return_distances=False, return_indices=True)
m = m[idx[0], idx[1]]
m8 = (np.clip(m, 0, 1) * 255).astype(np.uint8)
soft = cv2.medianBlur(m8, 13).astype(np.float32) / 255   # 점과 작은 분화구를 지운다
soft = cv2.GaussianBlur(soft, (0, 0), 1.5)
fine = cv2.GaussianBlur(m, (0, 0), 1.0) - cv2.GaussianBlur(m, (0, 0), 9)
m = soft + np.clip(fine, -0.05, 0.030) * 0.42   # 결은 옅게만 되돌린다
lo, hi = np.percentile(m[d < 0.9], [2, 98])
m = np.clip((m - lo) / (hi - lo), 0, 1)
m = 0.50 + 0.50 * m ** 0.9                     # 바다는 달의 절반 밝기. 더 어두우면 구멍처럼 읽힌다
m *= 1 - 0.10 * np.clip(d, 0, 1) ** 6          # 가장자리가 아주 조금 가라앉는다
edge = np.clip((1 - d) * R / 1.6 + 0.5, 0, 1)
col = np.stack([m * 1.0, m * 0.975, m * 0.925], -1)
Image.fromarray((np.clip(col * edge[..., None], 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/달.png')
Image.fromarray((np.clip(np.dstack([col, edge]), 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA').save(f'{OUT}/달_투명.png')

# ------------------------------------------------------------------ 가지
t = np.asarray(Image.open(TWIG).convert('L')).astype(np.float32) / 255
bg = np.percentile(t, 90)
t = np.clip(t / bg, 0, 1)
t = np.clip((t - 0.06) / (0.965 - 0.06), 0, 1)
h, w = t.shape                                 # 끝에 곧게 선 잔가지는 뺀다. 화면에서는 뜬금없는 막대로 보인다
yy, xx = np.mgrid[0:h, 0:w]
gone = np.clip((xx / w - 0.812) / 0.012, 0, 1) * np.clip((0.872 - yy / h) / 0.008, 0, 1)
t = t + (1 - t) * gone
Image.fromarray((t * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/가지.png')
print('달', r, '가지', t.shape, '막는 넓이', round(float((t < 0.5).mean()), 3))
