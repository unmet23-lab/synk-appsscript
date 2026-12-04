# 애니 밤 창의 색과 밝기 분포를 실사 밤 창(화면에 보이는 자리)에 띠별로 맞춘다.
#   python tone.py <애니 원본> <실사(정렬본, 화면 그대로)> <출력.png>
# 화면 높이로 하늘 · 지평선 · 풍경 · 아래 네 띠로 나눠 띠마다 빨강 · 초록 · 파랑 각각의 분포를 실사에 맞추고,
# 띠 사이는 사진의 그러데이션 필터처럼 부드럽게 잇는다. 그림의 생김새(선 · 면 · 붓 결)는 그대로이고 색 곡선만 바뀐다.
# 12-04 실측: 밝기 곡선 하나로 풍경을 맞추면 하늘이 지나치게 까매지고(8.6 대 20.8), 밝기만 띠별로 맞추면
# 하늘 채도(0.78 대 0.58)와 지평선 노을(빨강 28 대 47)이 남았다(Fable 재검수).
import sys
import numpy as np
from PIL import Image

anim_p, photo_p, out = sys.argv[1:4]
A = Image.open(anim_p).convert('RGB')
P = Image.open(photo_p).convert('RGB')

BW, BH = 390.0, 390.0 * 1846 / 852
def vis(im):
    s = max(BW / im.width, BH / im.height)
    vw, vh = BW / s, BH / s
    x0, y0 = (im.width - vw) / 2, (im.height - vh) / 2
    return x0, y0, vw, vh

def band_px(im, t, b):
    x0, y0, vw, vh = vis(im)
    a = np.asarray(im, dtype=np.float64)
    return a[round(y0 + vh * t):round(y0 + vh * b), round(x0):round(x0 + vw)].reshape(-1, 3)

BANDS = [(0.00, 0.28), (0.28, 0.40), (0.40, 0.68), (0.68, 1.00)]
NAMES = ['하늘', '지평선', '풍경', '아래']
qs = np.linspace(0.5, 99.5, 100)

def lut(src, dst):
    xs = np.concatenate([[0], np.percentile(src, qs), [255]])
    ys = np.concatenate([[0], np.percentile(dst, qs), [255]])
    xs, idx = np.unique(xs, return_index=True)
    ys = np.maximum.accumulate(ys[idx])
    return np.interp(np.arange(256), xs, ys)

luts = []
for t, b in BANDS:
    sa, sp = band_px(A, t, b), band_px(P, t, b)
    luts.append([lut(sa[:, c], sp[:, c]) for c in range(3)])

# 띠 무게: 띠 가운데에서 1, 이웃 띠 가운데로 가며 부드럽게 넘어간다
centers = np.array([(t + b) / 2 for t, b in BANDS])
x0, y0, vw, vh = vis(A)
fy = np.clip((np.arange(A.height) - y0) / vh, 0, 1)
W = np.zeros((A.height, len(BANDS)))
for i in range(A.height):
    f = fy[i]
    if f <= centers[0]:
        W[i, 0] = 1
    elif f >= centers[-1]:
        W[i, -1] = 1
    else:
        j = np.searchsorted(centers, f) - 1
        t = (f - centers[j]) / (centers[j + 1] - centers[j])
        t = t * t * (3 - 2 * t)
        W[i, j], W[i, j + 1] = 1 - t, t

a = np.asarray(A, dtype=np.uint8)
o = np.zeros(a.shape, dtype=np.float64)
for k in range(len(BANDS)):
    m = np.stack([luts[k][c][a[..., c]] for c in range(3)], axis=-1)
    o += m * W[:, k][:, None, None]
O = Image.fromarray(np.clip(o + 0.5, 0, 255).astype(np.uint8))
O.save(out)

def stats(px):
    mx, mn = px.max(1), px.min(1)
    sat = np.where(mx > 1, (mx - mn) / np.maximum(mx, 1), 0)
    L = 0.2126 * px[:, 0] + 0.7152 * px[:, 1] + 0.0722 * px[:, 2]
    return px.mean(0).round(0).astype(int).tolist(), round(float(sat.mean()), 2), round(float(L.mean()), 1)

for nm, (t, b) in zip(NAMES + ['하늘 맨 위', '하늘 중간', '앞 건물 · 광장'], BANDS + [(0, .12), (.12, .24), (.45, .68)]):
    print(f'{nm} {t:.2f}~{b:.2f}  실사 {stats(band_px(P, t, b))}  애니 전 {stats(band_px(A, t, b))}  애니 후 {stats(band_px(O, t, b))}')
print(out)
