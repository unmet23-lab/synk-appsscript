"""블렌더가 구운 젤리 오브제를 묻기 창에 얹을 그림과 영상으로 다듬는다.

쓰임: python -I 다듬기.py <굽기 폴더> <나갈 폴더>
  굽기 폴더: 블렌더/젤리오브제.py의 base.png · layout.json · <사업>_000~(N-1).png
  나갈 폴더: base.webp(누르기 전 한 줄) · <사업>.mp4(그 오브제를 누른 2.8초) · <사업>.webp(제 일을 마치고 멈춘 끝 모습) · 판.json
위아래 빈 검정은 잘라 내되 작동 장면(뜬 비행기 · 태극기 · 캐릭터 · 말풍선)이 다 들어가게 둔다. 위 · 아래 가장자리는 검정으로 스민다.
영상은 그 오브제가 움직이는 자리(layout.json의 clip)만 잘라 낸다. 판.json의 mask는 그 자리 안에서 영상을 그대로 보일 곳과
바탕으로 스밀 곳(가로 px)이다. 영상의 첫 장면은 바탕 그림의 그 자리와 같다.
"""
import json, shutil, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

SRC, DEST = Path(sys.argv[1]), Path(sys.argv[2])
DEST.mkdir(parents=True, exist_ok=True)
L = json.loads((SRC / 'layout.json').read_text())
KEYS = ['study', 'ai', 'ads', 'company']
W, H = L['w'], L['h']
N = len(list(SRC.glob('study_*.png')))
px = lambda v: int(round(v * W))
REG = {k: [px(L['clip'][k][0]), px(L['clip'][k][1])] for k in KEYS}
for k in KEYS:
    a, b = REG[k]
    if (b - a) % 2: REG[k][1] = b + 1 if b < W else b - 1

# 세로 자르기: 위는 작동 장면의 가장 높은 곳에서 18px 더, 아래는 바닥 반사와 빛 웅덩이까지
top = min(r[1] for r in L['obj'].values()); bot = max(r[3] for r in L['obj'].values())
hi = round((top - 0.075) * H)
for k in KEYS:
    a, b = REG[k]
    for f in range(0, N, 4):
        im = np.asarray(Image.open(SRC / f'{k}_{f:03d}.png').convert('L'))[:, a:b]
        rows = np.where(im.max(axis=1) > 20)[0]
        if len(rows): hi = min(hi, int(rows[0]) - 18)
y0 = max(0, hi); y1 = min(H, round((bot + 0.16) * H))
y1 -= (y1 - y0) % 2
CH = y1 - y0

ys = np.arange(CH) / (CH - 1)
def ramp(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
fade = (ramp(ys, 0.0, 0.05) * (1 - ramp(ys, 0.80, 1.0)))[:, None, None]


def fix(im):
    a = np.asarray(im.convert('RGB'), dtype=np.float32)[y0:y1]
    return Image.fromarray(np.clip(a * fade + 0.5, 0, 255).astype(np.uint8))


fix(Image.open(SRC / 'base.png')).save(DEST / 'base.webp', quality=90, method=6)

mask = {}
for i, k in enumerate(KEYS):
    a, b = REG[k]
    tmp = Path(tempfile.mkdtemp())
    for f in range(N):
        fix(Image.open(SRC / f'{k}_{f:03d}.png')).crop((a, 0, b, CH)).save(tmp / f'{f:03d}.png')
    Image.open(tmp / f'{N - 1:03d}.png').save(DEST / f'{k}.webp', quality=90, method=6)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', '30', '-i', str(tmp / '%03d.png'), '-c:v', 'libx264', '-profile:v', 'high',
                    '-pix_fmt', 'yuv420p', '-crf', '19', '-preset', 'slow', '-movflags', '+faststart', '-an', str(DEST / f'{k}.mp4')], check=True)
    shutil.rmtree(tmp)
    ox0, _, ox1, _ = L['obj'][k]; m = 0.07 * (ox1 - ox0)
    s0, s1 = px(min(L['cols'][i][0], ox0 - m)), px(max(L['cols'][i][1], ox1 + m))
    mask[k] = [max(a, s0 - 24) - a, max(a, s0) - a, min(b, s1) - a, min(b, s1 + 24) - a]

obj = {k: [L['obj'][k][0] * W, L['obj'][k][1] * H - y0, L['obj'][k][2] * W, L['obj'][k][3] * H - y0] for k in KEYS}
(DEST / '판.json').write_text(json.dumps({'w': W, 'h': CH, 'frames': N, 'obj': obj, 'clip': REG, 'mask': mask}, indent=1), 'utf8')
for p in sorted(DEST.iterdir()):
    print(p.name, p.stat().st_size)
