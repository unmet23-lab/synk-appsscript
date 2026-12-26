# 벽의 종이와 집게와 끈을 앱에 넣을 그림으로 줄인다: python bake/packw.py <구운 폴더> assets [이름=wall] [벽 바탕.npy]
import json, os, sys
import numpy as np
from PIL import Image
src, out = sys.argv[1:3]
name = sys.argv[3] if len(sys.argv) > 3 else 'wall'
tot = 0
for n, q in (('card', 90), ('note', 90), ('gloss', 82), ('cord', 90), ('peg', 90)):
    a = Image.open(f'{src}/{n}.png').convert('RGBA')
    if n == 'gloss':          # 윤기는 더하는 빛이다. 바탕의 까망을 빼고 남은 것만 쓴다
        v = np.asarray(a).astype(np.float32)
        k = v[..., 3:4] / 255
        c = v[..., :3] * k
        lo = np.percentile(c[k[..., 0] > 0.9].min(-1), 20) if (k > 0.9).any() else 0
        c = np.clip(c - lo, 0, 255)
        a = Image.fromarray(np.dstack([c, np.full(c.shape[:2], 255)]).astype(np.uint8)).convert('RGB')
    p = f'{out}/{name}_{n}.webp'
    a.save(p, quality=q, method=6)
    tot += os.path.getsize(p)
    print(n, a.size, os.path.getsize(p) // 1024, 'KB')
json.dump(json.load(open(f'{src}/wall.json')), open(f'{out}/{name}.json', 'w'))
if len(sys.argv) > 4:          # 낮의 흰 벽: 게임 화면과 같은 색 표(lut.bin)로 눌러 흰 종이가 떠 보일 만큼만 어둡다
    a = np.load(sys.argv[4])[..., :3].astype(np.float32) * float(sys.argv[5] if len(sys.argv) > 5 else 1)
    t = np.fromfile(f'{out}/lut.bin', np.uint8)
    n = round((len(t) / 3) ** (1 / 3))
    t = t.reshape(n, n, n, 3).astype(np.float32)          # [b][g][r]
    u = np.clip((np.log2(np.maximum(a, 1e-6)) + 11) / 15.5, 0, 1) * (n - 1)
    i = np.minimum(u.astype(int), n - 2)
    f = u - i
    c = np.zeros_like(a)
    for dr in (0, 1):
        for dg in (0, 1):
            for db in (0, 1):
                w = (f[..., 0] if dr else 1 - f[..., 0]) * (f[..., 1] if dg else 1 - f[..., 1]) * (f[..., 2] if db else 1 - f[..., 2])
                c += w[..., None] * t[i[..., 2] + db, i[..., 1] + dg, i[..., 0] + dr]
    p = f'{out}/{name}_day.webp'
    Image.fromarray(np.clip(np.round(c), 0, 255).astype(np.uint8)).resize((760, 760), Image.LANCZOS).save(p, quality=97, method=6)
    tot += os.path.getsize(p)
    print('day', c.shape, np.round(np.percentile(c, [1, 50, 99])).tolist(), os.path.getsize(p) // 1024, 'KB')
print('모두', tot // 1024, 'KB')
