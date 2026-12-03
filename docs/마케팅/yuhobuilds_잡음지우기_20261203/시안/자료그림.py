# 자료 PDF 그림 — 쓰는 단계 넉 장(녹화 w1의 실제 화면 장)과 전후 파형 두 장(넣은 녹음 · 도구가 낸 소리를 잰 값 그대로)을 만든다(12-03 Y103).
#   python -I -X utf8 시안/자료그림.py   (편 폴더에서)
import os, shutil, subprocess
import numpy as np
from PIL import Image, ImageDraw
EP = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(EP, '시안', '녹화'); os.makedirs(OUT, exist_ok=True)
FR = os.path.join(EP, 'remotion', 'out', 'rec', 'w1', 'frames')
for name, f in [('단계1_올리기', '00000'), ('단계2_누르기', '00030'), ('단계3_결과', '00068'), ('단계4_받기', '00100')]:
    Image.open(os.path.join(FR, f + '.jpg')).convert('RGB').save(os.path.join(OUT, name + '.jpg'), quality=90)
SR, BIN = 48000, 0.04
def peaks(p):
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32); n = int(BIN * SR)
    pk = np.array([np.max(np.abs(x[i * n:(i + 1) * n])) for i in range(len(x) // n)])
    return np.clip((20 * np.log10(pk + 1e-9) + 60) / 54, 0, 1)
def draw(vals, color, path, span=None):
    W, H = 1080, 760
    im = Image.new('RGB', (W, H), (255, 255, 255)); d = ImageDraw.Draw(im)
    pad, mid, half = 50, H // 2, 300
    if span:
        a, b = [pad + (W - 2 * pad) * s / 6.4 for s in span]
        d.rounded_rectangle([a - 6, mid - half - 14, b + 6, mid + half + 14], radius=18, fill=(250, 226, 160))
    n = len(vals); step = (W - 2 * pad) / n; bw = max(3, step * 0.62)
    for i, v in enumerate(vals):
        h = max(0.02, v) * half
        x = pad + i * step + (step - bw) / 2
        d.rounded_rectangle([x, mid - h, x + bw, mid + h], radius=bw / 2, fill=color)
    im.save(path)
A = os.path.join(EP, 'remotion', 'public', 'aud')
draw(peaks(os.path.join(A, 'before.wav')), (139, 132, 120), os.path.join(OUT, '전_파형.png'))
draw(peaks(os.path.join(A, 'voice.wav')), (10, 10, 10), os.path.join(OUT, '후_파형.png'), span=(2.0, 5.86))
print('ok')
