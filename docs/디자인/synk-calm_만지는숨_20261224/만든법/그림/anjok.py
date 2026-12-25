# 사진 속 옛 안족을 걷어 내고 새로 깎은 안족을 앉힌다: python -X utf8 anjok.py <바탕 폴더> <줄의 자리 json> <안족 npy 폴더> <나갈 폴더> <이름: ph|pc> [안족 밝기]
# 사진 생성기가 그린 안족은 두 발이 줄과 나란히 벌어져 있었다. 진짜 악기는 두 발이 줄을 가로질러 벌어진다.
# 바탕 폴더에는 strings.py가 낸 <이름>.png(줄을 지운 바탕)와 <이름>-s.png(줄마다 편 띠)가 있다. 안족은 anjok_blender.py의 exr을 exr2npy.py로 바꾼 것이다
import sys, json, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, binary_dilation

src, js, aj, out, name = sys.argv[1:6]; KEY = float(sys.argv[6]) if len(sys.argv) > 6 else 1.0
d = json.load(open(js, encoding='utf-8')); d = d.get(name, d); W, H = d['size']; bx = d['bridge']; ph = name == 'ph'; rng = np.random.default_rng(7)
lin = lambda a: np.where(a <= .04045, a / 12.92, ((np.clip(a, 0, 1) + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-7) ** (1 / 2.4) - .055)
save = lambda a, p, q: Image.fromarray(np.clip(255 * np.clip(srgb(a), 0, 1) ** .6 + .5, 0, 255).astype(np.uint8)).save(p, quality=q, method=6)  # 어두운 쪽이 뭉개지지 않게 0.6제곱으로 밝혀 담는다(엔진이 되돌린다)
im = lin(np.asarray(Image.open(f'{src}/{name}.png').convert('RGB')).astype(np.float64) / 255); assert im.shape == (H, W, 3)
X = np.arange(W) / W; Y = np.array([np.polyval(c, X) for c in d['lines']]); yb = np.array([Y[i, int(bx[i])] for i in range(12)]); gap = np.gradient(yb)

# 1) 옛 안족과 그 그림자가 있던 자리
hole = np.zeros((H, W), bool); side = W * (.062 if ph else .036); long = W * (.20 if ph else .115)
for i in range(12):
    y0, y1 = int(yb[i] - gap[i] * .34), int(min(H, yb[i] + gap[i] * 1.62))
    for y in range(max(0, y0), y1):
        t = np.clip((y - yb[i]) / gap[i], 0, 1); hole[y, int(max(0, bx[i] - side)):int(min(W, bx[i] + side + long * t))] = True
hole = binary_dilation(hole, iterations=3); ok = (~hole).astype(np.float64)

# 2) 나무: 넓은 밝기는 둘레에서 이어 셈하고, 잔결은 같은 높이의 다른 나무에서 옮겨 온다. 결이 가로로 흐르므로 높이만 맞으면 이어진다
def wide(a, w, s):
    den = gaussian_filter(w, s); return np.stack([gaussian_filter(a[..., c] * w, s) for c in range(3)], -1) / np.maximum(den, 1e-6)[..., None], den
near, n1 = wide(im, ok, (5, 26)); mid, n2 = wide(im, ok, (12, 70)); far, _ = wide(im, ok, (40, 220))
k1, k2 = np.clip(n1 / .30, 0, 1)[..., None], np.clip(n2 / .12, 0, 1)[..., None]; level = near * k1 + (mid * k2 + far * (1 - k2)) * (1 - k1)
grain = im / np.maximum(level, 1e-5); cols = np.arange(W)
def gone(mask, lo, hi, ramp):
    # 줄마다 이어 붙이는 자리를 어긋나게 해서, 세로로 곧은 이음매가 생기지 않게 한다
    r = gaussian_filter1d(rng.uniform(lo, hi, H), .8); far = np.full((H, W), 1e4); run = np.full(H, 1e4)
    for x in range(W): run = np.where(mask[:, x], 0, run + 1); far[:, x] = run
    run = np.full(H, 1e4)
    for x in range(W - 1, -1, -1): run = np.where(mask[:, x], 0, run + 1); far[:, x] = np.minimum(far[:, x], run)
    k = np.clip((r[:, None] + ramp - far) / ramp, 0, 1); return k * k * (3 - 2 * k)
shift = int(W * (.36 if ph else .22)); num, den = np.zeros_like(im), np.zeros((H, W, 1))
for o, s in enumerate((shift, int(shift * 1.31), -shift, -int(shift * 1.31), int(shift * 1.7), -int(shift * 1.7))):
    c = cols - s; good = (c >= 0) & (c < W); m = np.ones((H, W), bool); m[:, good] = hole[:, c[good]]; w = ((1 - gone(m, 3, 60 if ph else 80, 26)) * .02 ** o + 1e-12 * ~m)[..., None]
    g = np.ones_like(im); g[:, good] = grain[:, c[good]]; num += g * w; den += w
soft = gone(hole, 2, 44 if ph else 60, 22)[..., None]
clean = im * (1 - soft) + level * np.clip(num / np.maximum(den, 1e-14), .35, 2.4) * soft

# 3) 나무에 떨어진 빛. 안족도 그림자도 없는 나무에서 뜬다
light = np.stack([gaussian_filter(clean[..., c], (8, 9)) for c in range(3)], -1); small = np.stack([np.asarray(Image.fromarray(light[..., c].astype(np.float32)).resize((W // 3, H // 3), Image.BOX)) for c in range(3)], -1); save(small, f'{out}/{name}-l.webp', 95)

# 4) 새 안족을 앉힌다. 창빛이 드는 자리의 안족은 밝고 그늘의 안족은 어둡다
a = np.load(f'{aj}/{name}-anjok.npy').astype(np.float64); z = a.shape[0] // H; a = a.reshape(H, z, W, z, 4).mean((1, 3)) if z > 1 else a; rgb, al = np.maximum(a[..., :3], 0), np.clip(a[..., 3:], 0, 1)
lum = gaussian_filter(light @ np.array([.2126, .7152, .0722]), (30, 40)); ref = np.percentile(np.array([lum[int(yb[i] + gap[i] * .6), int(bx[i])] for i in range(12)]), 70); fit = np.clip((lum / ref) ** .55, .55, 1.25)[..., None]
TONE = np.array([.98, .885, .735])  # 앱의 빛은 살짝 차서 나무가 분홍빛으로 뜬다. 앉힐 때 미리 누른다
bg = clean * (1 - al) + rgb * fit * KEY * TONE
save(bg, f'{out}/{name}.webp', 90); Image.fromarray(np.clip(255 * srgb(bg) + .5, 0, 255).astype(np.uint8)).save(f'{out}/{name}.png'); Image.fromarray(np.clip(255 * srgb(clean) + .5, 0, 255).astype(np.uint8)).save(f'{out}/{name}-clean.png')

# 5) 옛 안족의 머리 위에서 희미해졌던 줄을 양옆의 줄로 잇는다
st = np.asarray(Image.open(f'{src}/{name}-s.png').convert('RGB')).astype(np.float64); BH = d['band']; r = int(W * (.045 if ph else .026)); ramp = int(r * .6)
for i in range(12):
    b = int(bx[i]); band = st[i * BH:(i + 1) * BH]; new = band.copy(); D = 2 * (r + ramp) + 6
    for x in range(max(0, b - r - ramp), min(W, b + r + ramp + 1)):
        k = np.clip((r + ramp - abs(x - b)) / ramp, 0, 1); t = np.clip((x - (b - r)) / (2 * r), 0, 1); L, R = band[:, max(0, x - D)], band[:, min(W - 1, x + D)]; f = (L * (1 - t) + R * t) / max(.5, ((1 - t) ** 2 + t ** 2) ** .25); new[:, x] = band[:, x] * (1 - k) + f * k
    st[i * BH:(i + 1) * BH] = new
    if not i: continue
    # 바로 위 줄을 받치던 옛 안족의 발끝이 이 줄 위에 조각으로 남아 있다. 줄은 두고 그 위쪽만 옆자리에서 옮겨 온다
    b = int(bx[i - 1]); q = int(W * (.066 if ph else .040)); D2 = 2 * q + 24; band = st[i * BH:(i + 1) * BH]; new = band.copy(); rows = np.clip(BH / 2 - d['half'][i] - 1.5 - np.arange(BH), 0, 1)[:, None]
    for x in range(max(0, b - q - 12), min(W, b + q + 13)):
        k = np.clip((q + 12 - abs(x - b)) / 12, 0, 1) * rows; o = x - D2 if x - D2 >= 0 else x + D2; new[:, x] = band[:, x] * (1 - k) + np.minimum(band[:, o], band[:, min(W - 1, o + 7)]) * k
    st[i * BH:(i + 1) * BH] = new
Image.fromarray(np.clip(255 * (np.clip(st, 0, 255) / 255) ** .6 + .5, 0, 255).astype(np.uint8)).save(f'{out}/{name}-s.webp', quality=92, method=6)
for f in (f'{name}.webp', f'{name}-s.webp', f'{name}-l.webp'): print(f, os.path.getsize(f'{out}/{f}') // 1024, 'KB')
print('간격', gap.round(1), '빛', fit[(yb + gap * .6).astype(int), np.array(bx).astype(int), 0].round(2))
