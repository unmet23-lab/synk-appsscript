"""구운 젤리를 회색 한 장으로 묶는다: python -X utf8 build/pack_jelly.py <구운 폴더> <나갈 폴더>
가로 네 칸은 위의 빛, 뒤의 빛, 가리는 자리, 밑에서 켜진 빛이고 세로 여섯 칸은 기울기 넷(눌리지 않은 것)과 눌림 둘이다. 빛은 제곱근으로 적고 가장 밝은 값은 stage.json에 둔다.
"""
import json, os, sys
import numpy as np
from PIL import Image
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pack_stage.py'), encoding='utf-8').read().replace('\nmain()\n', '\n'); exec(compile(src, 'pack_stage.py', 'exec'))
SRC, OUT = sys.argv[1], sys.argv[2]; rows = [('36', '0'), ('31', '0'), ('27', '0'), ('23', '0'), ('36', '1'), ('36', '2')]; W, H = 360, 386
size = lambda g: np.asarray(Image.fromarray(g.astype(np.float32), 'F').resize((W, H), Image.LANCZOS))
raw = {}
for e, p in rows:
    for k in ('top', 'back', 'mask', 'glow'):
        f = os.path.join(SRC, f'{e}-{p}-{k}.exr'); g = read(f if os.path.exists(f) else os.path.join(SRC, f'36-0-{k}.exr')); raw[e, p, k] = np.maximum(size(g), 0) * (0 if k == 'glow' and not os.path.exists(f) and e != '36' else 1)
floor = min(float(np.median(raw[e, '0', 'top'][-30:])) for e, _ in rows[:4])                             # 빈 바닥이 먼저 받은 빛은 뺀다. 바닥의 빛은 무대 그림이 가지고 있다
for e, p in rows: raw[e, p, 'top'] = np.where(raw[e, p, 'mask'] > .5, raw[e, p, 'top'], np.maximum(raw[e, p, 'top'] - floor * 1.02, 0))
peak = {k: max(float(np.percentile(raw[e, p, k][raw[e, p, 'mask'] > .5], 99.9)) for e, p in rows) for k in ('top', 'back', 'glow')}
sheet = np.zeros((H * len(rows), W * 4), np.float32)
for r, (e, p) in enumerate(rows):
    for c, k in enumerate(('top', 'back', 'mask', 'glow')): sheet[r * H:(r + 1) * H, c * W:(c + 1) * W] = np.clip(raw[e, p, k], 0, 1) if k == 'mask' else np.sqrt(np.clip(raw[e, p, k] / peak[k], 0, 1))
os.makedirs(OUT, exist_ok=True); f = os.path.join(OUT, 'jelly.webp'); Image.fromarray((sheet * 255 + .5).astype(np.uint8)).convert('RGB').save(f, quality=90, method=6)
path = os.path.join(OUT, 'stage.json'); info = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}; mid = [round((.445 * (1 - .52 * q) - .040 * q) * float(np.cos(np.radians(int(e)))), 4) for (e, _), q in zip(rows, (0, 0, 0, 0, .5, 1))]   # 윗면 한가운데의 높이. 긴 젤리는 여기를 늘인다
info['jelly'] = {'w': W, 'h': H, 'rows': len(rows), 'peak': [round(peak[k], 4) for k in ('top', 'back', 'glow')], 'mid': mid}; json.dump(info, open(path, 'w', encoding='utf-8'), indent=1); print(info['jelly'], os.path.getsize(f))
