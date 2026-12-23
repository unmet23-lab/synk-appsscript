# 2쪽 「잠깐」: 제목을 스쿨존 노면 글씨처럼 길바닥에 칠한다.
# 길의 소실점으로 바닥 평면을 세우고, 글씨에 길의 그늘과 결을 그대로 입힌다.
# 사용: python 노면글씨.py <나갈 파일> <장면 폭px> <위 자리> <소실점x> <글씨 가운데x> <글씨 가운데y> <글자 폭> <세로 늘림> <장면 높이px> [바탕 장면]
# 자리는 모두 그림을 1280 폭으로 놓았을 때의 좌표다.
import os
import sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

나갈 = sys.argv[1]
판폭, 위, 소실x, 가운데, 기준y, 글폭, 늘림, 판높 = [float(v) for v in sys.argv[2:10]]
배 = 1.6 * 판폭 / 1280                                   # 1280 폭 좌표 1 = 그림 배px (쪽 1px = 1.6px)

src = cv2.imdecode(np.fromfile(sys.argv[10] if len(sys.argv) > 10 else '그림/j-16.1.webp', np.uint8), cv2.IMREAD_COLOR)
k = 1280 / src.shape[1]
M = np.float32([[k * 배, 0, 0], [0, k * 배, -위 * 배]])
W, H = round(1280 * 배), round(판높 * 1.6)
바탕 = cv2.warpAffine(src, M, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE).astype(np.float32) / 255

# 바닥 평면: 지평선 y=672, 길 방향 소실점 (소실x, 672), 그림 가운데 (640, 1138), 초점 1760 (1280 폭 좌표)
f, cx, cy, 지평 = 1760.0, 640.0, 1138.0, 672.0
K = np.array([[f, 0, cx], [0, f, cy], [0, 0, 1]])
Ki = np.linalg.inv(K)
v1 = np.array([소실x, 지평, 1.0])
a, b = 소실x - cx, 지평 - cy
v2 = np.array([cx - (f * f + b * b) / a, 지평, 1.0]) if abs(a) > 1 else np.array([-1e7, 지평, 1.0])
d1 = Ki @ v1; d1 /= np.linalg.norm(d1)            # 길을 따라 멀어지는 쪽
d2 = Ki @ v2; d2 /= np.linalg.norm(d2); d2 = -d2  # 오른쪽
if d2[0] < 0:
    d2 = -d2
o = Ki @ np.array([가운데, 기준y, 1.0])

# 평평한 글씨 판
크기 = 900
if not os.path.exists('글꼴/_suit.ttf'):                 # Pillow는 woff2를 못 읽어 한 번 풀어 둔다(저장소에는 넣지 않는다)
    from fontTools.ttLib import TTFont
    t = TTFont('글꼴/SUIT.woff2'); t.flavor = None; t.save('글꼴/_suit.ttf')
글꼴 = ImageFont.truetype('글꼴/_suit.ttf', 크기)
try:
    글꼴.set_variation_by_axes([800])
except Exception:
    pass
판 = Image.new('L', (2600, 1400), 0)
d = ImageDraw.Draw(판)
x = 200
for ch in '잠깐':
    d.text((x, 150), ch, font=글꼴, fill=255)
    x += d.textlength(ch, font=글꼴) - 크기 * .03
글 = np.array(판)
ys, xs = np.where(글 > 40)
글 = 글[ys.min() - 60:ys.max() + 60, xs.min() - 60:xs.max() + 60]
gh, gw = 글.shape
u = 글폭 / f / (gw - 120)                         # 판 1px이 바닥에서 갖는 길이

A = np.array([[u, 0, -u * gw / 2], [0, -u * 늘림, u * 늘림 * gh / 2], [0, 0, 1]])
B = np.column_stack([d2, d1, o])
P = np.array([[배, 0, 0], [0, 배, -위 * 배], [0, 0, 1]])
HM = P @ K @ B @ A

# 가장자리를 털실처럼 조금 흐트러뜨린다
rng = np.random.default_rng(7)


def 잡음(h, w, s):
    n = cv2.GaussianBlur(rng.standard_normal((h, w)).astype(np.float32), (0, 0), s)
    return n / n.std()


S2 = np.diag([2.0, 2.0, 1.0])
마스크 = cv2.warpPerspective(글, S2 @ HM, (W * 2, H * 2), flags=cv2.INTER_LINEAR).astype(np.float32) / 255
dx = 잡음(H * 2, W * 2, 2.6) * .7 + 잡음(H * 2, W * 2, 12) * .9
dy = 잡음(H * 2, W * 2, 2.6) * .5 + 잡음(H * 2, W * 2, 12) * .6
gx, gy = np.meshgrid(np.arange(W * 2, dtype=np.float32), np.arange(H * 2, dtype=np.float32))
마스크 = cv2.remap(마스크, gx + dx, gy + dy, cv2.INTER_LINEAR)
마스크 = cv2.GaussianBlur(마스크, (0, 0), 1.5)
마스크 = cv2.resize(마스크, (W, H), interpolation=cv2.INTER_AREA)

# 길의 그늘과 결
L = cv2.cvtColor(바탕, cv2.COLOR_BGR2GRAY)
큰결 = cv2.GaussianBlur(L, (0, 0), 16)
결 = np.clip(L / np.maximum(cv2.GaussianBlur(L, (0, 0), 5), 1e-3), .55, 1.35)
기준 = np.percentile(큰결[마스크 > .5], 70)
그늘 = np.clip(큰결 / 기준, .3, 1.05) ** .62
페인트 = np.array([226, 242, 253], np.float32) / 255     # BGR, 해 질 녘의 흰 페인트
칠 = 페인트[None, None] * (그늘 * 결 ** .9 * (1 + 잡음(H, W, 1.1) * .018))[..., None]

# 닳은 자리: 길의 파인 점에서만 붉은 바닥이 조금 비친다
닳음 = np.clip((1.0 - 결) * 3.2, 0, .55) + np.clip(잡음(H, W, 2.2) - 1.75, 0, 1) * .35
α = 마스크 * (1 - np.clip(닳음, 0, .7)) * .955

# 얇은 두께: 오른쪽 아래로 짧은 그림자
그림자 = cv2.GaussianBlur(np.roll(np.roll(마스크, 2, 0), 2, 1), (0, 0), 1.6) * (1 - 마스크)
out = 바탕 * (1 - .34 * 그림자[..., None])
out = out * (1 - α[..., None]) + 칠 * α[..., None]
Image.fromarray((np.clip(out[..., ::-1], 0, 1) * 255 + .5).astype(np.uint8)).save(나갈, quality=93)
ys, xs = np.where(마스크 > .5)
q = 1.6
print(나갈, out.shape[1::-1], '글씨 자리(장면 px)', round(xs.min() / q), round(ys.min() / q), round(xs.max() / q), round(ys.max() / q))
