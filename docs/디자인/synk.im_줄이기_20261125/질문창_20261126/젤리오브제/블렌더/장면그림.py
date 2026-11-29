"""젤리 오브제의 작동 장면에 붙일 평면 그림을 만든다(블렌더가 읽는다).

쓰임: python -I 장면그림.py <나갈 폴더> [프레임 수=84]
  taegukgi.png: 태극기(위키미디어 공용 Flag_of_South_Korea.svg의 기하 그대로: 3:2, 태극 지름은 세로의 절반,
                빨강 #CD2E3A 위 · 파랑 #0047A0 아래, 33.69° 기울기, 건 · 곤 · 감 · 리)
  screen/f_000.png …: AI 강의 노트북 화면. 납작한 솔리오가 강의하고, 옆 슬라이드에 제목 줄 · 글 줄 · 막대 셋이 차례로 서고,
                      아래 진행 막대가 찬다. 글자는 넣지 않는다(한국어 · 영어 쪽이 같은 영상을 쓴다). 왼쪽 위는 AI 글자가 옮겨 앉을 자리라 비운다.
"""
import math, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
N = int(sys.argv[2]) if len(sys.argv) > 2 else 84
FPS = 30


def taegukgi(path, w=900, ss=3):
    W, H = w * ss, w * 2 // 3 * ss
    s = W / 144.0
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float64)
    x = (xs + 0.5) / s - 72; y = (ys + 0.5) / s - 48           # 깃발 단위(가로 144 · 세로 96, 아래가 +y)
    img = np.ones((H, W, 3)) * 255
    th = math.radians(33.69006752598)
    u = x * math.cos(th) + y * math.sin(th); v = -x * math.sin(th) + y * math.cos(th)
    inside = u * u + v * v <= 24 * 24
    blue = inside & (((v < 0) & ((u - 12) ** 2 + v * v <= 144)) | ((v >= 0) & ~((u + 12) ** 2 + v * v <= 144)))
    red = inside & ~blue
    img[red] = (0xCD, 0x2E, 0x3A); img[blue] = (0x00, 0x47, 0xA0)
    corners = {(-1, -1): 'sss', (1, 1): 'bbb', (1, -1): 'bsb', (-1, 1): 'sbs'}   # 왼위 건 · 오아 곤 · 오위 감 · 왼아 리(s 이음 · b 끊김)
    black = np.zeros_like(inside)
    for (cx, cy), bars in corners.items():
        d = np.array([72.0 * cx, 48.0 * cy]); d /= np.linalg.norm(d); p = np.array([-d[1], d[0]])
        a = x * d[0] + y * d[1]; b = x * p[0] + y * p[1]
        for i, kind in enumerate(bars):
            m = (np.abs(a - (38 + 6 * i)) <= 2) & (np.abs(b) <= 12)
            if kind == 'b': m &= np.abs(b) >= 1
            black |= m
    img[black] = (0, 0, 0)
    Image.fromarray(img.astype(np.uint8)).resize((w, w * 2 // 3), Image.LANCZOS).save(path)


def ease(x):
    x = max(0.0, min(1.0, x)); return 1 - (1 - x) ** 3


def back(x):
    """끝에서 살짝 넘쳤다 돌아오는 차오름."""
    x = max(0.0, min(1.0, x)); c = 1.70158; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2


def screen(f, w=480, h=330, ss=2):
    t = f / FPS
    W, H = w * ss, h * ss; k = ss
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, W - 1, H - 1), 22 * k, fill=(247, 244, 238, 255))
    # 슬라이드 카드
    cx0, cy0, cx1, cy1 = 196 * k, 62 * k, 452 * k, 268 * k
    d.rounded_rectangle((cx0, cy0, cx1, cy1), 14 * k, fill=(255, 255, 255, 255), outline=(226, 221, 212, 255), width=2 * k)
    tw = 150 * ease((t - 0.6) / 0.3)
    if tw > 2: d.rounded_rectangle((216 * k, 84 * k, (216 + tw) * k, 98 * k), 7 * k, fill=(60, 56, 52, 255))
    for i, (ww, t0) in enumerate(((196, 0.9), (138, 1.05))):
        lw = ww * ease((t - t0) / 0.3)
        if lw > 2: d.rounded_rectangle((216 * k, (114 + i * 18) * k, (216 + lw) * k, (122 + i * 18) * k), 4 * k, fill=(196, 190, 181, 255))
    base_y = 248
    d.line((214 * k, (base_y + 1) * k, 434 * k, (base_y + 1) * k), fill=(226, 221, 212, 255), width=2 * k)
    for i, (hh, col, t0) in enumerate(((58, (249, 104, 89), 1.25), (86, (130, 196, 104), 1.45), (112, (111, 162, 230), 1.65))):
        bh = hh * back((t - t0) / 0.35)
        if bh > 1:
            x0 = 240 + i * 64
            d.rounded_rectangle((x0 * k, (base_y - bh) * k, (x0 + 40) * k, base_y * k), 8 * k, fill=col + (255,))
    # 납작한 솔리오(앱 안의 작은 솔리오: 검정 동그라미에 점 눈), 말하는 동안 살짝 들썩이고 한 번 깜빡인다
    talk = 0.6 < t < 2.5
    by = 3.0 * math.sin(2 * math.pi * 2.2 * t) if talk else 0.0
    sx, sy, sr = 104, 176 + by, 52
    d.ellipse(((sx - sr) * k, (sy - sr) * k, (sx + sr) * k, (sy + sr) * k), fill=(24, 20, 17, 255))
    blink = 1.32 < t < 1.44
    for ex in (-15, 15):
        if blink: d.rounded_rectangle(((sx + ex - 6) * k, (sy + 6) * k, (sx + ex + 6) * k, (sy + 9) * k), 2 * k, fill=(255, 250, 240, 255))
        else: d.ellipse(((sx + ex - 5.5) * k, (sy + 2) * k, (sx + ex + 5.5) * k, (sy + 13) * k), fill=(255, 250, 240, 255))
    # 받침(작은 단상)
    d.rounded_rectangle((60 * k, 236 * k, 148 * k, 252 * k), 8 * k, fill=(220, 214, 204, 255))
    # 진행 막대와 재생 삼각형
    d.polygon([(28 * k, 288 * k), (28 * k, 304 * k), (42 * k, 296 * k)], fill=(60, 56, 52, 255))
    d.rounded_rectangle((56 * k, 293 * k, 452 * k, 299 * k), 3 * k, fill=(226, 221, 212, 255))
    pw = 396 * max(0.0, min(1.0, (t - 0.55) / 2.25)) * 0.92
    if pw > 2: d.rounded_rectangle((56 * k, 293 * k, (56 + pw) * k, 299 * k), 3 * k, fill=(249, 104, 89, 255))
    return im.resize((w, h), Image.LANCZOS)


taegukgi(OUT / 'taegukgi.png')
(OUT / 'screen').mkdir(exist_ok=True)
for f in range(N):
    screen(f).save(OUT / 'screen' / f'f_{f:03d}.png')
print('끝', OUT)
