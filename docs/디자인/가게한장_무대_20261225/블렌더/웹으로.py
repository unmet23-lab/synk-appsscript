# 무대.py가 구운 그림 넷(셋이 함께 있는 것 하나, 하나씩 비춘 것 셋)을 화면 자산으로 옮기고 글 자리를 셈한다
# 부르기: python -X utf8 웹으로.py <구운 폴더> <sheet 폴더>   자산은 sheet 폴더에, 글 자리는 구운 폴더의 글자리.css에 적는다
import json, sys, os, numpy as np, cv2
from PIL import Image
SRC, OUT = sys.argv[1:3]
def ramp(n, a0, a1, b0, b1):
    t = np.linspace(0, 1, n); s = lambda v: np.clip(v, 0, 1) ** 2 * (3 - 2 * np.clip(v, 0, 1))
    return (s((t - a0) / (a1 - a0)) * s((b1 - t) / (b1 - b0))).astype(np.float32)
for src, dst in (('무대', 'stage'), ('무대-talk', 'stage-talk'), ('무대-strip', 'stage-strip'), ('무대-tent', 'stage-tent')):
    a = cv2.imdecode(np.fromfile(os.path.join(SRC, src + '.png'), np.uint8), cv2.IMREAD_UNCHANGED).astype(np.float32) / 257.0; a = a[..., :3]
    H, W = a.shape[:2]
    # 가장자리를 화면 바탕색(10)으로 녹여 둔다
    m = ramp(H, 0, .035, .925, .995)[:, None] * ramp(W, .01, .14, .88, .99)[None, :]
    a = 10 + (a - 10) * m[..., None]
    for name, w, q in ((f'{dst}.webp', 2000, 86), (f'{dst}-1200.webp', 1200, 84)):
        h = round(w * H / W); b = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
        n = np.random.default_rng(7).triangular(-1, 0, 1, (h, w, 1)).astype(np.float32); amp = np.where(b.max(axis=2, keepdims=True) < 90, 1.9, 1.0)
        c = np.clip(np.round(b + n * amp), 0, 255).astype(np.uint8); p = os.path.join(OUT, name)
        Image.fromarray(c[..., ::-1]).save(p, quality=q, method=6); print(name, os.path.getsize(p))
q = json.load(open(os.path.join(SRC, '무대.json'))); size = {'ask': (464, 120), 'reply': (664, 300), 's1': (198, 352), 's2': (198, 352), 's3': (198, 352), 's4': (198, 352), 'tent': (528, 180)}
def mat(w, h, p):
    src = [(0, 0), (w, 0), (w, h), (0, h)]; A = []; b = []
    for (x, y), (u, v) in zip(src, [(s * 800, t * 1000) for s, t in p]):
        A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u); A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
    a, b_, c, d, e, f, g, h_ = np.linalg.solve(np.array(A, float), np.array(b, float)); return [a, d, 0, g, b_, e, 0, h_, 0, 0, 1, 0, c, f, 0, 1]
css = ['.ob-%s{width:%dpx;height:%dpx;transform:matrix3d(%s)}' % (k, w, h, ','.join(('%.8f' % v).rstrip('0').rstrip('.') if v else '0' for v in mat(w, h, q[k]))) for k, (w, h) in size.items()]
open(os.path.join(SRC, '글자리.css'), 'w').write('\n'.join(css) + '\n')
