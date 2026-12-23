"""투명한 카드를 든 손 사진(M_손사진.jpg, 카드는 비어 있다)에 M의 흰 잉크를 얹는다. 카드는 파는 규격대로 86x54mm, 모서리 3mm다.
python 투명판_얹기.py <인쇄파일.py에 준 판 폴더> <card 자막만 | bar 검은 띠> <저장할 그림>"""
import os, sys
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

SRC, KIND, DST = sys.argv[1:4]
K = 2                                                                    # 사진을 두 배로 키워 얹는다
CARD = [(307.5, 93), (1231.5, 89.5), (1231.5, 668.5), (310, 675.5)]      # 사진 속 카드 재단선의 네 모서리(왼쪽 위부터 시계 방향)
FINGER = [(1169, 692), (1165.5, 670), (1166, 650), (1172, 638), (1182, 629), (1197, 622.5), (1212, 620.5), (1225, 621), (1240, 624), (1300, 650), (1300, 720), (1180, 720)]   # 카드 앞에 오는 엄지. 검지는 카드 뒤라 검은 띠에 가린다
BLEED, W, H = 2, 90, 58                                                  # mm

photo = Image.open('M_손사진.jpg').convert('RGB'); photo = photo.resize((photo.width * K, photo.height * K), Image.LANCZOS)
white = ImageOps.invert(Image.open(f'{SRC}/M-{KIND}-white.png').convert('L'))
black = ImageOps.invert(Image.open(f'{SRC}/M-{KIND}-ink.png').convert('L')) if os.path.exists(f'{SRC}/M-{KIND}-ink.png') else Image.new('L', white.size, 0)
sx, sy = white.width / W, white.height / H
shape = Image.new('L', white.size, 0); ImageDraw.Draw(shape).rounded_rectangle([BLEED * sx, BLEED * sy, (W - BLEED) * sx, (H - BLEED) * sy], 3 * sx, fill=255)   # 재단하고 남는 카드 모양
src = [(x * sx, y * sy) for x, y in ((BLEED, BLEED), (W - BLEED, BLEED), (W - BLEED, H - BLEED), (BLEED, H - BLEED))]
A, B = [], []
for (x, y), (u, v) in zip([(a * K, b * K) for a, b in CARD], src):
    A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; B += [u, v]
co = np.linalg.solve(np.array(A), np.array(B))
hand = Image.new('L', (photo.width // K, photo.height // K), 0); ImageDraw.Draw(hand).polygon(FINGER, fill=255); hand = np.asarray(hand.resize(photo.size, Image.BICUBIC).filter(ImageFilter.GaussianBlur(1.4)), float)[..., None] / 255
def lay(im): return np.asarray(ImageChops.multiply(im, shape).transform(photo.size, Image.PERSPECTIVE, co, Image.BICUBIC).filter(ImageFilter.GaussianBlur(.7)), float)[..., None] / 255 * (1 - hand)
out = np.asarray(photo, float)
for im, color, k in ((white, (240, 240, 236), .97), (black, (15, 15, 17), .985)): a = lay(im) * k; out = out * (1 - a) + np.array(color) * a   # 저녁 빛이라 흰 잉크도 조금 가라앉는다
out += np.random.default_rng(1).normal(0, 1.6, out.shape[:2])[..., None]                      # 사진의 거친 결을 글자에도 준다
Image.fromarray(np.clip(out, 0, 255).astype('uint8')).save(DST, quality=93)
