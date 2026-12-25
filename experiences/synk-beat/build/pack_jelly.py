"""구운 젤리를 회색 한 장으로 묶는다: python -X utf8 build/pack_jelly.py <구운 폴더> <나갈 폴더>
가로 네 칸은 위의 빛, 뒤의 빛, 가리는 자리, 밑에서 켜진 빛이다. 세로 열두 칸은 줄 하나 너비의 여섯(기울기 넷과 눌림 둘)과 줄 둘 너비의 여섯이고, 좁은 것은 칸 한가운데에 둔다. 빛은 제곱근으로 적고 가장 밝은 값은 stage.json에 둔다.
"""
import json, os, sys
import numpy as np
from PIL import Image
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack_stage.py'), encoding='utf-8').read().replace('\nmain()\n', '\n'); exec(compile(src, 'pack_stage.py', 'exec'))
SRC, OUT = sys.argv[1], sys.argv[2]; UNIT, W, H = 250, 600, 375; WIDE = {'one': 1.40, 'two': 2.40}      # 한 단위의 점, 칸의 크기, 구운 그림에 담긴 너비(단위)
rows = [(w, e, p) for w in WIDE for e, p in (('36', 0), ('31', 0), ('27', 0), ('23', 0), ('36', 1), ('36', 2))]; path = lambda w, e, p, k: os.path.join(SRC, f'{w}-{e}-{p}-{k}.exr')
def cell(w, g):
    n = round(WIDE[w] * UNIT); o = np.zeros((H, W), np.float32); at = (W - n) // 2; o[:, at:at + n] = np.asarray(Image.fromarray(g.astype(np.float32), 'F').resize((n, H), Image.LANCZOS)); return np.maximum(o, 0)
raw = {(r, k): cell(r[0], read(path(*r, k))) if os.path.exists(path(*r, k)) else np.zeros((H, W), np.float32) for r in rows for k in ('top', 'back', 'mask', 'glow')}
floor = min(float(np.median(raw[r, 'top'][-24:, W // 2 - 120:W // 2 + 120])) for r in rows if r[2] == 0)                 # 빈 바닥이 먼저 받은 빛은 뺀다. 바닥의 빛은 무대 그림이 가지고 있다
for r in rows: raw[r, 'top'] = np.where(raw[r, 'mask'] > .5, raw[r, 'top'], np.maximum(raw[r, 'top'] - floor * 1.02, 0))
peak = {k: max(float(np.percentile(raw[r, k][raw[r, 'mask'] > .5], 99.9)) for r in rows) for k in ('top', 'back', 'glow')}
sheet = np.zeros((H * len(rows), W * 4), np.float32)
for i, r in enumerate(rows):
    for c, k in enumerate(('top', 'back', 'mask', 'glow')): sheet[i * H:(i + 1) * H, c * W:(c + 1) * W] = np.clip(raw[r, k], 0, 1) if k == 'mask' else np.sqrt(np.clip(raw[r, k] / peak[k], 0, 1))
os.makedirs(OUT, exist_ok=True); f = os.path.join(OUT, 'jelly.webp'); Image.fromarray((sheet * 255 + .5).astype(np.uint8)).convert('RGB').save(f, quality=90, method=6)
def edge(r):                                             # 몸의 테두리: 왼쪽 여백, 아래, 위(단위). 눌림이 다른 두 장을 섞을 때 화면이 이 테두리를 맞춰 읽는다. 맞추지 않으면 가장자리가 두 겹으로 비친다
    m = raw[r, 'mask'] > .5; ys = np.where(m[:, W // 2 - 20:W // 2 + 20].mean(1) > .5)[0]; xs = np.where(m.any(0))[0]; return [round((xs[0] - (W - WIDE[r[0]] * UNIT) / 2) / UNIT, 4), round(.70 - (ys[-1] + 1) / UNIT, 4), round(.70 - ys[0] / UNIT, 4)]
path = os.path.join(OUT, 'stage.json'); info = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
info['jelly'] = {'w': W, 'h': H, 'rows': len(rows), 'peak': [round(peak[k], 4) for k in ('top', 'back', 'glow')], 'edge': [edge(r) for r in rows]}; json.dump(info, open(path, 'w', encoding='utf-8'), indent=1); print(info['jelly'], 'floor', round(floor, 4), os.path.getsize(f))
