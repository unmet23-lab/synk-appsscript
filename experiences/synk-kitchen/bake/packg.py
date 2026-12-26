# 손님의 부분들을 그림 세 장(빛깔, 가림, 불빛)과 자리표로 묶는다: python bake/packg.py <구운 폴더> <나갈 폴더> <손님> [--floor 0.60] [--q 84]
import json, os, subprocess, sys
import cv2
import numpy as np
from PIL import Image
A = sys.argv[1:]
src, out, who = A[:3]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
FLOOR, Q = float(opt('--floor', '0.60')), int(opt('--q', '84'))
os.makedirs(out, exist_ok=True)
subprocess.run(['D:/SYNK_tools/blender-5.3.1-windows-x64/5.3/python/bin/python.exe', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'exr.py'), src], check=True)
M = json.load(open(f'{src}/{who}.json', encoding='utf-8'))
load = lambda n: np.nan_to_num(np.load(f'{src}/{who}_{n}.npy').astype(np.float32), nan=0, posinf=40, neginf=0)
parts = {}
for name, p in M['parts'].items():
    if name == 'body_open':
        continue
    a = load(f'{name}_base')
    if name == 'body' and 'body_open' in M['parts']:          # 머리의 그늘은 반만 남긴다
        k = M.get('open', 0.55)
        a = a * (1 - k) + load('body_open_base') * k
        if M.get('mend'):          # 고개에 가려지던 목 속은 까맣다. 고개를 기울이면 한 점 드러나니 둘레의 털빛으로 메운다
            from scipy.ndimage import binary_dilation, distance_transform_edt
            al = np.maximum(a[..., 3:], 1e-4)
            c, lum = a[..., :3] / al, cv2.GaussianBlur(a[..., :3].max(-1) / al[..., 0], (0, 0), 1.2)
            solid = a[..., 3] > 0.02
            top = np.arange(a.shape[0])[:, None] < a.shape[0] * 0.5
            hole = binary_dilation(solid & top & (lum < M['mend'] * np.median(lum[solid])), iterations=3) & solid
            at = distance_transform_edt(hole | (a[..., 3] < 0.9), return_distances=False, return_indices=True)
            fill = cv2.GaussianBlur(c[at[0], at[1]], (0, 0), 2.0)
            a = np.where(hole[..., None], np.concatenate([fill * al, a[..., 3:]], -1), a)
            print('메운 자리', int(hole.sum()))
    b = list(p['box'])
    f = load(f'{name}_fire') if 'fire' in p['groups'] else None
    h, w = a.shape[:2]
    if b[1] < FLOOR and (name in ('body', 'tail') or (name == 'head' and M.get('behind'))):          # 조리대에 늘 가려지는 아랫도리는 버린다
        cut = int((FLOOR - b[1]) / (b[3] - b[1]) * h)
        a, b[1] = a[:h - cut], b[1] + (b[3] - b[1]) * cut / h
        f = f[:h - cut] if f is not None else None
        h = a.shape[0]
    # 빈 가장자리를 잘라 낸다
    ys, xs = np.where(a[..., 3] > 0.004)
    y0, y1, x0, x1 = max(0, ys.min() - 2), min(h, ys.max() + 3), max(0, xs.min() - 2), min(w, xs.max() + 3)
    bw, bh = b[2] - b[0], b[3] - b[1]
    b = [b[0] + bw * x0 / w, b[1] + bh * (h - y1) / h, b[0] + bw * x1 / w, b[1] + bh * (h - y0) / h]
    parts[name] = dict(a=a[y0:y1, x0:x1], f=None if f is None else f[y0:y1, x0:x1], box=b, meta={k: v for k, v in p.items() if k not in ('box', 'groups')})
# 선반처럼 높은 것부터 채운다
PAD, W = 4, 1536
order = sorted(parts, key=lambda n: -parts[n]['a'].shape[0])
x = y = row = 0
for n in order:
    h, w = parts[n]['a'].shape[:2]
    if x + w + PAD > W:
        x, y, row = 0, y + row + PAD, 0
    parts[n]['at'] = (x, y)
    x += w + PAD
    row = max(row, h)
H = (y + row + 3) // 4 * 4
C, Al, F = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W, 3), np.float32)
for n in order:
    p = parts[n]
    (x, y), (h, w) = p['at'], p['a'].shape[:2]
    C[y:y + h, x:x + w] = p['a'][..., :3]
    Al[y:y + h, x:x + w] = p['a'][..., 3]
    if p['f'] is not None:
        F[y:y + h, x:x + w] = p['f'][..., :3]
mc, mf = min(3.0, float(np.percentile(C.max(-1)[Al > 0.5], 99.95))), max(0.02, min(3.0, float(np.percentile(F.max(-1)[Al > 0.5], 99.9))))
enc = lambda v, m: np.clip(np.round(np.clip(v / m, 0, 1) ** (1 / 2.4) * 255), 0, 255).astype(np.uint8)
tot = 0
for tag, im, q in (('', Image.fromarray(enc(C, mc)), Q), ('_a', Image.fromarray(np.clip(np.round(Al * 255), 0, 255).astype(np.uint8)), 88), ('_f', Image.fromarray(enc(cv2.resize(F, (W // 2, H // 2), interpolation=cv2.INTER_AREA), mf)), 74)):
    p = os.path.join(out, f'{who}{tag}.webp')
    im.save(p, quality=q, method=6)
    tot += os.path.getsize(p)
R = lambda v: [R(x) if isinstance(x, (list, tuple)) else round(float(x), 6) for x in v]
js = dict(who=who, cam=M.get('cam') or dict(cam=[0, -3.35, 3.05], aim=[0, 0.07, 0.265], fov=46.0, res=[1560, 2532]), w=W, h=H, max=round(mc, 4), fire=round(mf, 4), light=M['light'], faces=M['faces'], **{k: M[k] for k in ('map', 'behind', 'tuck', 'ruddy', 'seat', 'blink', 'float', 'hold', 'still') if k in M},
          parts={n: dict(rect=[p['at'][0], p['at'][1], p['a'].shape[1], p['a'].shape[0]], box=R(p['box']), fire=p['f'] is not None, **{k: (R(v) if isinstance(v, list) else v) for k, v in p['meta'].items()}) for n, p in parts.items()})
json.dump(js, open(os.path.join(out, f'{who}.json'), 'w'))
print(who, (H, W), '최대', round(mc, 2), round(mf, 2), round(tot / 1024), 'KB')
