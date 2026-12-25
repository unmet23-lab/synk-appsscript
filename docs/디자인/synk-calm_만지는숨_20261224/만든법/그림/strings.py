# 가야금 사진에서 줄 열두 개를 떼어 낸다: python strings.py <사진> <나갈 폴더> <이름>
# 나오는 것: <이름>.webp(줄을 지운 바탕), <이름>-s.webp(줄마다 한 띠씩 편 그림), <이름>.json(줄의 자리와 안족의 자리)
import sys, json
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, uniform_filter1d

src, out, name = sys.argv[1:4]
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32); H, W, _ = im.shape
lum = im @ np.array([.3, .59, .11], np.float32)
# 세로로 가느다란 밝은 것만 남긴다
top = lum - np.minimum(gaussian_filter1d(np.roll(lum, 9, 0), 2, axis=0), gaussian_filter1d(np.roll(lum, -9, 0), 2, axis=0))
top = np.clip(top, 0, None)

def peaks(x0, x1, want=12):
    p = gaussian_filter1d(top[:, x0:x1].mean(1), 1.4); c = [(p[y], y) for y in range(8, H - 8) if p[y] == p[y - 6:y + 7].max() and p[y] > 6]
    c.sort(reverse=True); return sorted(y for _, y in c[:want])

L, R = peaks(4, 90), peaks(W - 90, W - 4)
print('왼쪽', L, '오른쪽', R)
assert len(L) == 12 and len(R) == 12
lines = []
for a, b in zip(L, R):
    xs, ys, ws = [], [], []
    y = float(a)
    for x in range(8, W - 8, 8):
        guess = a + (b - a) * (x - 45) / (W - 90)
        lo = int(max(0, min(y, guess) - 5)); hi = int(min(H, max(y, guess) + 6))
        col = top[lo:hi, x - 4:x + 5].mean(1); k = int(col.argmax())
        w = col - col.max() * .45; w = np.clip(w, 0, None); c = lo + (w * np.arange(len(col))).sum() / max(1e-6, w.sum())
        if col[k] > 5 and abs(c - guess) < 6: y = .6 * y + .4 * c; xs.append(x); ys.append(c); ws.append(col[k])
    xs, ys = np.array(xs, float), np.array(ys, float); keep = np.ones(len(xs), bool)
    for _ in range(6):
        co = np.polyfit(xs[keep] / W, ys[keep], 3); r = ys - np.polyval(co, xs / W); keep = np.abs(r) < max(.8, 2.2 * r[keep].std())
    lines.append(co); print('줄', len(lines), '점', keep.sum(), '/', len(xs), '어긋남', round(float(r[keep].std()), 2))
X = np.arange(W) / W; Y = np.array([np.polyval(c, X) for c in lines])  # 12 x W
gap = np.diff(Y, axis=0).mean(1); gap = np.concatenate([[gap[0]], gap])
# 줄의 굵기: 가운데에서 밝기가 반으로 떨어지는 자리
thick = []
for i in range(12):
    prof = np.zeros(25)
    for x in range(20, W - 20, 6):
        yy = Y[i, x] + np.arange(-12, 13); y0 = np.floor(yy).astype(int); f = yy - y0; prof += lum[y0, x] * (1 - f) + lum[y0 + 1, x] * f
    prof /= prof.max(); base = np.percentile(prof, 15); half = (prof - base) / (1 - base) > .28; k = 12
    while k < 24 and half[k]: k += 1
    j = 12
    while j > 0 and half[j]: j -= 1
    thick.append((k - j - 1) / 2)
print('반굵기', [round(t, 1) for t in thick])

# 안족: 줄 바로 위아래에 밝고 두툼한 것이 있는 자리
bridge = []
for i in range(12):
    t = thick[i]; ys_ = np.round(Y[i]).astype(int); down = np.array([lum[ys_[x] + int(t + 5):ys_[x] + int(t + 13), x].mean() for x in range(W)]); s = gaussian_filter1d(down, 5); bridge.append(s)
B = np.array(bridge)
# 안족은 한 줄로 비스듬히 서 있다: 가장 밝은 자리를 고르고 직선에 맞춘다
bx = np.array([int(b[int(W * .1):int(W * .95)].argmax()) + int(W * .1) for b in B], float); idx = np.arange(12.)
yb = np.array([Y[i, int(bx[i])] for i in range(12)]); co = np.polyfit(yb, bx, 1)
for _ in range(5):
    r = np.abs(bx - np.polyval(co, yb)); k = r < max(10, 1.5 * np.median(r) + 4); co = np.polyfit(yb[k], bx[k], 1)
fx = np.polyval(co, yb); bx = np.where(np.abs(bx - fx) < W * .02, bx, fx)
print('안족', [int(b) for b in bx])

# 바탕: 줄이 지나간 띠를 바로 위나 아래의 나뭇결로 메운다. 넓은 밝기는 띠의 위아래를 이어 셈하고, 잔결은 옆 띠의 것을 그대로 옮겨 와서 메운 자국이 보이지 않는다
bg = im.copy(); BH = 32; strip = np.zeros((12 * BH, W, 3), np.float32)
hole = np.zeros((H, W), bool)
for i in range(12):
    t = thick[i] + 3.2
    for x in range(W): hole[max(2, int(np.floor(Y[i, x] - t))):min(H - 3, int(np.ceil(Y[i, x] + t))) + 1, x] = True
wood = np.stack([np.median(lum[max(0, y - 14):y + 15], 0) for y in range(H)]); pale = lum > gaussian_filter1d(wood, 40, axis=1) * 1.75 + 14
ok = (~hole & ~pale).astype(np.float32); wide = np.stack([gaussian_filter(im[..., c] * ok, (7, 5)) for c in range(3)], -1) / np.maximum(gaussian_filter(ok, (7, 5)), 1e-3)[..., None]  # 줄을 뺀 넓은 밝기
grain = np.clip(im / np.maximum(wide, 1.5), .3, 2.2)
for i in range(12):
    t = thick[i] + 3.2; g = gap[i] if i else gap[1]; far = max(2 * t + 2, g * .5)
    # 띠의 바로 위나 아래에 안족의 밝은 나무가 닿은 자리만 가린다
    lo_ = np.array([lum[max(0, int(Y[i, x] - t) - 3):int(Y[i, x] - t), x].mean() for x in range(W)]); hi_ = np.array([lum[int(Y[i, x] + t) + 1:int(Y[i, x] + t) + 5, x].mean() for x in range(W)])
    side = np.maximum(lo_, hi_); calm = np.array([np.median(side[max(0, x - 130):x + 130]) for x in range(W)]); leg = ((side > calm * 1.75 + 8) & (np.abs(np.arange(W) - bx[i]) < W * .055)).astype(np.float32); leg = np.clip(gaussian_filter1d(uniform_filter1d(leg, 7) * 1.6, 1.6), 0, 1)
    for x in range(W):
        c = Y[i, x]; a, b = max(2, int(np.floor(c - t))), min(H - 3, int(np.ceil(c + t))); ys = np.arange(a, b + 1)
        # 줄 사이 한가운데의 결을 위에서 반, 아래에서 반 빌린다. 이음매는 줄의 가운데에서 부드럽게 섞는다
        up = np.clip(np.round(ys - far).astype(int), 0, H - 1); dn = np.clip(np.round(ys + far).astype(int), 0, H - 1); k = np.clip((ys - c) / (t * .9) * .5 + .5, 0, 1)[:, None]
        gr = grain[up, x] * (1 - k) + grain[dn, x] * k; m = (1 - k) ** 2 + k ** 2; gr = 1 + (gr - 1) / np.sqrt(m)
        fill = wide[a:b + 1, x] * gr
        if leg[x] > 0:  # 안족 위에서는 위아래를 그대로 이어 메워 줄만 남긴다
            u = im[a - 2:a + 1, x].mean(0); d = im[b:b + 3, x].mean(0); kk = np.linspace(0, 1, b - a + 1)[:, None]; fill = fill * (1 - leg[x]) + np.minimum(u * (1 - kk) + d * kk, im[a:b + 1, x]) * leg[x]
        bg[a:b + 1, x] = np.minimum(fill, np.maximum(im[a:b + 1, x], wide[a:b + 1, x] * 1.15))
dif = np.clip(im - bg, 0, None)
for i in range(12):
    for r in range(BH):
        yy = Y[i] + (r - BH / 2 + .5); y0 = np.clip(np.floor(yy).astype(int), 0, H - 2); f = (yy - y0)[:, None]; xs = np.arange(W); v = dif[y0, xs] * (1 - f) + dif[y0 + 1, xs] * f
        edge = np.clip((thick[i] + 4.2 - abs(r - BH / 2 + .5)) / 1.2, 0, 1); strip[i * BH + r] = v * edge
Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8)).save(f'{out}/{name}.png'); Image.fromarray(np.clip(strip, 0, 255).astype(np.uint8)).save(f'{out}/{name}-s.png')
# 바탕은 어두운 쪽이 뭉개지지 않게 0.6제곱으로 밝혀 담는다(엔진이 되돌린다)
g = lambda a: Image.fromarray(np.clip(255 * (np.clip(a, 0, 255) / 255) ** .6 + .5, 0, 255).astype(np.uint8))
g(bg).save(f'{out}/{name}.webp', quality=90, method=6); g(strip).save(f'{out}/{name}-s.webp', quality=92, method=6)
# bare: 마지막 안족의 발이 끝나는 높이와 그림 맨 위 빈 나무의 높이. 창이 사진보다 길면 이 빈 나무로 아래를 잇는다
json.dump({'size': [W, H], 'band': BH, 'lines': [[round(float(v), 3) for v in c] for c in lines], 'half': [round(float(t), 2) for t in thick], 'bridge': [round(float(b), 1) for b in bx], 'bare': {'ph': [1800, 330], 'pc': [962, 140]}.get(name)}, open(f'{out}/{name}.json', 'w'))
o = np.clip(bg, 0, 255).astype(np.uint8); Image.fromarray(o).crop((0, int(Y[0].min()) - 30, W, int(Y[-1].max()) + 110)).save(f'{out}/{name}_look.png'); print('끝', W, H)

# 나무에 떨어진 빛만 따로 담는다. 결은 두고 이 빛만 살짝 옮기면 가지 그림자가 바람에 흔들린다
lin = lambda a: np.where(a / 255 <= .04045, a / 255 / 12.92, ((np.clip(a, 0, 255) / 255 + .055) / 1.055) ** 2.4)
srgb = lambda a: 255 * np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - .055)
B_ = lin(bg); keep = (~pale).astype(np.float32)
# 안족과 그 둘레는 빼고 고른다
for i in range(12):
    x0, x1 = int(max(0, bx[i] - W * .05)), int(min(W, bx[i] + W * .05)); y0 = int(Y[i, int(bx[i])] - 14); keep[max(0, y0):int(y0 + gap[i] * 1.75 + 14), x0:x1] *= (lum[max(0, y0):int(y0 + gap[i] * 1.75 + 14), x0:x1] < 60)
sy, sx = (8, 9); den = gaussian_filter(keep, (sy, sx)); L_ = np.stack([gaussian_filter(B_[..., c] * keep, (sy, sx)) for c in range(3)], -1) / np.maximum(den, 1e-3)[..., None]
far_ = np.stack([gaussian_filter(L_[..., c], 30) for c in range(3)], -1); w_ = np.clip(den / .12, 0, 1)[..., None]; L_ = L_ * w_ + far_ * (1 - w_)
small = Image.fromarray(np.clip(srgb(L_), 0, 255).astype(np.uint8)).resize((W // 3, H // 3), Image.BOX); g(np.asarray(small).astype(np.float32)).save(f'{out}/{name}-l.webp', quality=95, method=6); small.save(f'{out}/{name}-l.png'); print('빛', small.size)
