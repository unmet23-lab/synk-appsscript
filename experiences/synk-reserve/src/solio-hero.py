"""솔리오 사전예약 쪽(/reserve/solio/)의 첫 화면 그림을 굽는다 — 2026-11-30.

  python -X utf8 experiences/synk-reserve/src/solio-hero.py

원본은 창업자 쪽 · AI 강의 쪽 출시 표와 같은 솔리오 구(docs/디자인/PULSE고객앱_다시짓기_20261124/그림/솔리오_hello_노랑.webp, 1200×1200, 바탕 노랑 #FED027 한 색)다.
1536×1024 노랑 바탕의 오른쪽(가로 70%)에 구를 두고, 창업자 쪽과 같은 자리 · 색으로 점 눈 둘을 그린다(솔리오 구의 결 — 새틴 검정, 점 눈).
출력: src/img/solio-hero.webp (첫 화면 · 링크 미리보기가 함께 쓴다)
"""
import os

from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SRC = os.path.join(REPO, 'docs/디자인/PULSE고객앱_다시짓기_20261124/그림/솔리오_hello_노랑.webp')
OUT = os.path.join(HERE, 'img', 'solio-hero.webp')
W, H = 1536, 1024
YELLOW = (254, 208, 39)

orb = Image.open(SRC).convert('RGB')
assert orb.size == (1200, 1200), orb.size
assert orb.getpixel((5, 5)) == YELLOW, orb.getpixel((5, 5))

# 원본에서 구의 가운데는 (448, 720)쯤이다. 그 점을 그림의 (70%, 55%)에 놓는다.
ox, oy = round(W * .70 - 448), round(H * .55 - 720)
canvas = Image.new('RGB', (W, H), YELLOW)
canvas.paste(orb, (ox, oy))

# 점 눈: 창업자 쪽 .eyes(구 그림 500칸의 left 39% · top 47% · 폭 15% · 높이 6%, 눈 하나는 폭의 34%)를 원본 좌표로 옮긴다.
s = 1200
cx0, cy0, cw = (.28 - .28 / 1.55) * s, (.62 - .62 / 1.55) * s, s / 1.55
ex, ey, ew, eh = cx0 + .39 * cw, cy0 + .47 * cw, .15 * cw, .06 * cw
eye_w = .34 * ew
glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
dot = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for x in (ex, ex + ew - eye_w):
    box = (ox + x, oy + ey, ox + x + eye_w, oy + ey + eh)
    ImageDraw.Draw(glow).ellipse((box[0] - 8, box[1] - 8, box[2] + 8, box[3] + 8), fill=(255, 232, 170, 150))
    ImageDraw.Draw(dot).ellipse(box, fill=(255, 246, 221, 255))
canvas = Image.alpha_composite(canvas.convert('RGBA'), glow.filter(ImageFilter.GaussianBlur(10)))
canvas = Image.alpha_composite(canvas, dot).convert('RGB')
canvas.save(OUT, 'WEBP', quality=84, method=6)
print(OUT, os.path.getsize(OUT))
