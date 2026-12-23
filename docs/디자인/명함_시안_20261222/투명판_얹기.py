"""투명한 카드를 든 손 사진(M_손사진.jpg, 카드는 비어 있다)에 M 인쇄 층을 얹는다.
python 투명판_얹기.py <render.cjs가 낸 폴더> <저장할 그림>"""
import sys
import numpy as np
from PIL import Image, ImageFilter

SRC, DST = sys.argv[1:3]
K = 2                                                                    # 사진을 두 배로 키워 얹는다
CARD = [(307.5, 167), (1231.5, 163.5), (1231.5, 668.5), (310, 675.5)]    # 사진 속 카드 재단선의 네 모서리(왼쪽 위부터 시계 방향)
BLEED, W, H = 2, 94, 54                                                  # mm

photo = Image.open('M_손사진.jpg').convert('RGB'); photo = photo.resize((photo.width * K, photo.height * K), Image.LANCZOS)
mask, white = (Image.open(f'{SRC}/M-front-{n}.png').convert('L') for n in ('mask', 'white'))
mask.paste(0, (0, 0, mask.width, 6)); mask.paste(0, (0, mask.height - 6, mask.width, mask.height)); mask.paste(0, (0, 0, 6, mask.height)); mask.paste(0, (mask.width - 6, 0, mask.width, mask.height))   # 층 가장자리의 번진 점을 지운다
sx, sy = mask.width / W, mask.height / H
src = [(x * sx, y * sy) for x, y in ((BLEED, BLEED), (W - BLEED, BLEED), (W - BLEED, H - BLEED), (BLEED, H - BLEED))]
A, B = [], []
for (x, y), (u, v) in zip([(a * K, b * K) for a, b in CARD], src):
    A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; B += [u, v]
co = np.linalg.solve(np.array(A), np.array(B))
def lay(im): return np.asarray(im.transform(photo.size, Image.PERSPECTIVE, co, Image.BICUBIC).filter(ImageFilter.GaussianBlur(.7)), float)[..., None] / 255
a, w = lay(mask) * .97, lay(white)
ink = 14 + (np.array([240, 240, 236]) - 14) * np.clip(w / np.maximum(lay(mask), 1e-3), 0, 1)   # 저녁 빛이라 흰 잉크도 조금 가라앉는다
out = np.asarray(photo, float) * (1 - a) + ink * a
out += np.random.default_rng(1).normal(0, 1.6, out.shape[:2])[..., None]                      # 사진의 거친 결을 글자에도 준다
Image.fromarray(np.clip(out, 0, 255).astype('uint8')).save(DST, quality=93)
