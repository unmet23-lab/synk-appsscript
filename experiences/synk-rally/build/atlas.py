# 구운 판을 큰 그림 한 장에 자리 잡는 일. 펠트 옷(pack.py)과 종이 옷(level/build/pack.py)이 함께 쓴다.
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt


def game(v): return [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]          # 블렌더(앞 -y, 위 z)를 화면(앞 +z, 위 y)으로


def spread(rgb, a):
    """투명한 자리에 가장 가까운 겉의 색을 번지게 한다. 그래야 작게 줄여도 가장자리가 검어지지 않는다."""
    m = a > .35
    if m.all() or not m.any(): return rgb
    i = distance_transform_edt(~m, return_distances=False, return_indices=True); return rgb[tuple(i)]


# 자리 잡기: 큰 것부터 하늘선(skyline)에 얹는다
def pack(sizes, W, H):
    sky = [(0, 0, W)]; at = {}
    for i in sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0])):
        w, h = sizes[i]; best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > W: continue
            y, j, left = 0, k, w
            while left > 0 and j < len(sky): y = max(y, sky[j][1]); left -= sky[j][2]; j += 1
            if left > 0 or y + h > H: continue
            if best is None or (y + h, x) < best[:2]: best = (y + h, x, y, k)
        if best is None: return None
        _, x, y, k = best; at[i] = (x, y); new, end = [(x, y + h, w)], x + w; rest = []
        for s in sky[k:]:
            if s[0] + s[2] <= end: continue
            if s[0] < end: rest.append((end, s[1], s[0] + s[2] - end))
            else: rest.append(s)
        sky = sky[:k] + new + rest; merged = [sky[0]]
        for s in sky[1:]:
            if s[1] == merged[-1][1]: merged[-1] = (merged[-1][0], s[1], merged[-1][2] + s[2])
            else: merged.append(s)
        sky = merged
    return at


def solve(sized, W, H, lo=.2, hi=1.15):
    """모두 들어가는 가장 큰 배율을 찾는다. sized(배율)은 판마다의 (폭, 높이)다"""
    at = None
    for _ in range(18):
        mid = (lo + hi) / 2; q = pack(sized(mid), W, H)
        if q: lo, at, scale = mid, q, mid
        else: hi = mid
    return scale, at


def fit(a, w, h):
    f = Image.LANCZOS if a.shape[0] > h else Image.BICUBIC; ch = [a] if a.ndim == 2 else [a[..., i] for i in range(a.shape[2])]
    o = [np.asarray(Image.fromarray(x.astype(np.float32), 'F').resize((w, h), f)) for x in ch]; return np.maximum(o[0] if a.ndim == 2 else np.stack(o, -1), 0)
