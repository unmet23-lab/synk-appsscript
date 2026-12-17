"""고른 시작 그림을 같은 비율로 당겨 잡는다(감정 컷 얼굴 폭 25% · M15는 M12와 같은 자리에서 조금 가깝게).
사용: python -X utf8 당겨잡기.py <편 폴더>  — 정지/후보의 고른 판에서 정지/<컷>.png를 다시 만든다
"""
import os, sys
from PIL import Image
편 = os.path.abspath(sys.argv[1])
# 컷: (원본, 배율, 얼굴 중심 x, y(원본 화소), 얼굴이 놓일 자리 x, y(0~1))
표 = {'M6': ('정지/후보/M6_2.png', 1.75, 900, 460, 0.40, 0.36), 'M10': ('정지/후보/M10_2.png', 1.95, 1360, 380, 0.56, 0.38),
     'M13': ('정지/후보/M13_2.png', 2.3, 1328, 300, 0.50, 0.38), 'M20': ('정지/후보/M20_1.png', 2.35, 1420, 380, 0.62, 0.40), 'M15': ('정지/M12.png', 1.15, None, None, None, None)}
for 컷, (원, z, fx, fy, px, py) in 표.items():
    a = Image.open(os.path.join(편, 원)); W, H = a.size; w, h = round(W / z), round(H / z)
    if fx is None: x0, y0 = W - w - round(W * 0.02), round((H - h) * 0.35)
    else: x0, y0 = round(fx - px * w), round(fy - py * h)
    x0, y0 = max(0, min(W - w, x0)), max(0, min(H - h, y0))
    a.crop((x0, y0, x0 + w, y0 + h)).resize((W, H), Image.LANCZOS).save(os.path.join(편, '정지', f'{컷}.png')); print(컷, z, x0, y0, w, h)
