"""고른 시작 그림을 같은 비율로 당겨 잡는다(감정 컷 얼굴 폭 25% 아래선).
여덟째 장면: M3은 얼굴 폭이 24.8%로 나와 1.18배 당겨, 노트북 뚜껑 모서리가 왼쪽 아래에 남게 잡는다.
사용: python -X utf8 당겨잡기.py <편 폴더>  — 정지/후보의 고른 판에서 정지/<컷>.png를 다시 만든다
"""
import os, sys
from PIL import Image
편 = os.path.abspath(sys.argv[1])
# 컷: (원본, 배율, 잘라 낼 왼쪽 몫, 위쪽 몫(남는 폭과 높이에서 몇 몫을 왼쪽 · 위에서 버리나))
표 = {'M3': ('정지/후보/M3_1.png', 1.18, 0.45, 0.30)}
for 컷, (원, z, ax, ay) in 표.items():
    a = Image.open(os.path.join(편, 원)); W, H = a.size; w, h = round(W / z), round(H / z)
    x0, y0 = round((W - w) * ax), round((H - h) * ay)
    a.crop((x0, y0, x0 + w, y0 + h)).resize((W, H), Image.LANCZOS).save(os.path.join(편, '정지', f'{컷}.png'))
    print(컷, z, (x0, y0, w, h))
