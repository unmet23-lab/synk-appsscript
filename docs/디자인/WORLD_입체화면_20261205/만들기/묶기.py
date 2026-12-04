# 글자굽기.py가 구운 층을 앱이 읽는 가벼운 파일로 묶는다(2026-12-05).
#   python -X utf8 묶기.py <phone|pc> <글자 겉을 크게 구운 폴더> <빛과 그림자를 구운 폴더> <뉴를 구운 폴더> <시간대 사진.json> <나갈 폴더>
#   시간대 사진.json = {"dusk": 경로, "morning": 경로, "night": 경로, "snow": 경로}  (2배로 키운 거리 사진)
# 나가는 것: scene.json(자리와 카메라) · mesh.bin(글자 입체 모양) · plate_<시간대> · amb_<시간대>(글자 겉) · refl_<시간대>(길에 비친 글자)
#            light(글자마다 켠 빛) · wet(젖은 길에 번지는 빛) · snowl(눈길에 퍼지는 빛) · aux(비친 자리와 그림자)
import json, os, sys
import numpy as np, cv2
from PIL import Image

view, D, G, N, plates, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], json.load(open(sys.argv[5], encoding='utf-8')), sys.argv[6]
os.makedirs(OUT, exist_ok=True)
J = json.load(open(os.path.join(G, 'letters.json'), encoding='utf-8')); JN = json.load(open(os.path.join(N, 'letters.json'), encoding='utf-8'))
PW, PH = J['plate']; n = len(J['letters']); NYU = 3; half = 2 if J['width'] > 1400 else 1
W, H = J['width'] // half, J['height'] // half      # 빛과 그림자를 쓰는 크기. 글자 겉은 그 두 배로 쓴다
TIMES = ['dusk', 'morning', 'night', 'snow']


def rd(d, name):
    im = cv2.imdecode(np.fromfile(os.path.join(d, name + '.png'), np.uint8), cv2.IMREAD_UNCHANGED)
    f = im.astype(np.float32) / (65535.0 if im.dtype == np.uint16 else 255.0)
    return f[..., [2, 1, 0, 3]] if f.shape[2] == 4 else f[..., ::-1].copy()


def rg(name): a = rd(G, name); return a if a.shape[1] == W else cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA)
def lin(v): return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def srgb(v): v = np.clip(v, 0, 1); return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)
def small(v, w, h): return v if v.shape[1] == w and v.shape[0] == h else cv2.resize(v, (w, h), interpolation=cv2.INTER_AREA)


def save(name, arr, q):
    a = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(a, 'RGB' if a.ndim == 3 else 'L').convert('RGB'); p = os.path.join(OUT, name + '.webp'); im.save(p, 'WEBP', quality=q, method=6)
    print(f'{name:14s} {im.width}x{im.height}  {os.path.getsize(p) / 1024:.0f}KB'); return os.path.getsize(p)


def fill(inside):
    """안쪽 화소만 믿고, 바깥은 가장 가까운 안쪽 화소를 쓴다(입체 글자의 가장자리가 검게 물들지 않게)."""
    _, lab = cv2.distanceTransformWithLabels((~inside).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(inside); pos = np.zeros((lab.max() + 1, 2), np.int32); pos[lab[ys, xs]] = np.stack([ys, xs], 1)
    p = pos[lab]; return p[..., 0], p[..., 1]


def solid(a, e=2): return cv2.erode((a > 0.985).astype(np.uint8), np.ones((3, 3), np.uint8), iterations=e).astype(bool)


# ── 글자가 든 네모(R)와 길이 든 네모(F) ──
b = np.array([l['box'] for l in J['letters']]); m = 0.022
R = [max(0, b[:, 0].min() - m), max(0, b[:, 1].min() - m * 2.2), min(1, b[:, 2].max() + m), min(1, b[:, 3].max() + m * 0.6)]
px = [int(R[0] * W) // 4 * 4, int(R[1] * H) // 4 * 4, int(np.ceil(R[2] * W / 4)) * 4, int(np.ceil(R[3] * H / 4)) * 4]
cut = (slice(px[1], px[3]), slice(px[0], px[2])); lw, lh = px[2] - px[0], px[3] - px[1]; rw, rh = lw * 2, lh * 2
R = [px[0] / W, px[1] / H, px[2] / W, px[3] / H]
fy = int(J['cam']['horizon'] * H) // 4 * 4; fcut = (slice(fy, H), slice(0, W)); fw, fh = W, H - fy
total = 0

# ── 글자 겉(하늘빛만 받은 모습) ──
amb, alphas = {}, {}


def big(d, name):
    a = rd(d, name); hh, ww = a.shape[:2]; y0, x0 = round(R[1] * hh), round(R[0] * ww)
    return cv2.resize(a[y0:round(R[3] * hh), x0:round(R[2] * ww)], (rw, rh), interpolation=cv2.INTER_AREA if ww >= W * 2 else cv2.INTER_CUBIC)


for t in TIMES: a = big(D, 'amb_' + t); amb[t] = a[..., :3]; alphas[t] = a[..., 3]
a = big(N, 'amb_dusk'); amb['nyu'] = a[..., :3]; alphas['nyu'] = a[..., 3]
for t in amb:
    iy, ix = fill(solid(alphas[t])); amb[t] = amb[t][iy, ix]
    total += save('amb_' + t, amb[t], 90)

# ── 글자마다 켠 빛: 획 한가운데가 가장 환하고 가장자리는 짙은 호박빛이 되게(실리콘 등) ──
A2 = small(alphas['dusk'], lw, lh); AN = small(alphas['nyu'], lw, lh)
iy, ix = fill(solid(A2, 1))
raw = [(lin(rg(f'l{i:02d}')) * 4).mean(2)[cut] for i in range(n)]
own = np.stack(raw).argmax(0); own[A2 < 0.5] = -1


def core(L, mask):
    d = cv2.distanceTransform(cv2.morphologyEx(mask.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)), cv2.DIST_L2, 5)
    if not mask.any(): return L
    r = np.percentile(d[mask], 95); t = np.clip(d / r, 0, 1) ** 1.35; k = cv2.GaussianBlur((0.17 + 1.75 * t).astype(np.float32), (0, 0), W / PW * 1.2)
    return np.where(mask, L * k, L)


SIGN = json.load(open(os.path.join(G, 'config.json'), encoding='utf-8')).get('mat') == 'sign'      # 간판 글자(12-05)는 얼굴 전체가 고르게 켜진다. 획 가운데만 환하게 하는 등 처리를 건너뛴다
tiles = []
for i in range(n): tiles.append((raw[i] if SIGN else core(raw[i], own == i))[iy, ix].astype(np.float32))
L = small((lin(rd(N, f'l{NYU:02d}')) * 4).mean(2), W, H)[cut]; ay, ax = fill(solid(AN, 1)); box = JN['letters'][NYU]['box']; gy, gx = np.mgrid[0:lh, 0:lw]
inb = (gx >= box[0] * W - px[0] - 2) & (gx <= box[2] * W - px[0] + 2) & (gy >= box[1] * H - px[1] - 2) & (gy <= box[3] * H - px[1] + 2)
tiles.append((L if SIGN else core(L, (L > 0.28 * L.max()) & (AN > 0.5) & inb))[ay, ax].astype(np.float32))
tiles.append(A2.astype(np.float32) ** 2 * 4)      # 마지막 칸: 글자가 있는 자리
total += save('light', np.sqrt(np.vstack(tiles) / 4), 88)

# ── 길에 번지는 빛 ──
wet = [small((lin(rg(f'f{i:02d}')) * 4).mean(2)[fcut].astype(np.float32), fw, fh) for i in range(n)]
total += save('wet', np.sqrt(np.vstack(wet) / 4), 84)
sn = [small((lin(rg(f's{i:02d}')) * 4).mean(2)[fcut].astype(np.float32), fw // 2, fh // 2) for i in range(n)]
total += save('snowl', np.sqrt(np.vstack(sn) / 4), 84)

# ── 길에 비친 글자 · 비친 자리 · 그림자 ──
for t in TIMES[:3]: total += save('refl_' + t, small(rg('refl_' + t)[fcut], fw, fh), 84)
aux = [small(lin(rg('cov')).mean(2)[fcut].astype(np.float32), fw, fh)]
for t in TIMES:
    A, B = lin(rg('shadA_' + t)).mean(2)[fcut], lin(rg('shadB_' + t)).mean(2)[fcut]
    aux.append(small(np.clip(A / np.maximum(B, 1e-4), 0, 1).astype(np.float32), fw, fh))
total += save('aux', np.vstack(aux), 84)

# ── 거리 사진 ──
tw, th = (1400, 2100) if view == 'phone' else (2160, 1440)
for t in TIMES:
    im = Image.open(plates[t]).convert('RGB').resize((tw, th), Image.LANCZOS); p = os.path.join(OUT, f'plate_{t}.webp'); im.save(p, 'WEBP', quality=80, method=6)
    total += os.path.getsize(p); print(f'plate_{t:8s} {tw}x{th}  {os.path.getsize(p) / 1024:.0f}KB')

# ── 입체 모양: 류 대신 잠깐 서는 「뉴」를 한 글자 더 붙인다 ──


def mesh(d, j):
    """점마다 16바이트(간판 글자, 12-05)면 겉 방향 뒤에 눈 덮개용 고른 방향이 하나 더 있다. 12바이트(옛 부푼 글자)는 겉 방향을 그대로 쓴다."""
    v, k, st = j['mesh']['verts'], j['mesh']['index'], j['mesh'].get('stride', 12); raw_ = open(os.path.join(d, 'letters.bin'), 'rb').read()
    q = np.frombuffer(raw_, '<i2', v * 4).reshape(-1, 4)[:, :3].astype(np.float32); nn = np.frombuffer(raw_, np.int8, v * 4, v * 8).reshape(-1, 4)
    ns = np.frombuffer(raw_, np.int8, v * 4, v * 12).reshape(-1, 4) if st == 16 else nn
    idx = np.frombuffer(raw_, '<u2', k, v * st); lo, hi = np.array(j['mesh']['lo'], np.float32), np.array(j['mesh']['hi'], np.float32)
    return (q + 32768) / 65535 * (hi - lo) + lo, nn, ns, idx


P, Nn, Ns, I = mesh(G, J); P2, N2, S2, I2 = mesh(N, JN); c = JN['letters'][NYU]; cut = slice(c['v'][0], c['v'][0] + c['v'][1])
I = np.concatenate([I[l['i'][0]:l['i'][0] + l['i'][1]].astype(np.int32) + l['v'][0] for l in J['letters']])      # 글자마다 0부터 센 점 번호를 한 줄로 잇는다
P = np.vstack([P, P2[cut]]); Nn = np.vstack([Nn, N2[cut]]); Ns = np.vstack([Ns, S2[cut]]); I = np.concatenate([I, I2[c['i'][0]:c['i'][0] + c['i'][1]].astype(np.int32) + J['mesh']['verts']])
assert len(P) < 65536, f'점이 {len(P)}개라 uint16 차례에 안 들어간다'
cells = [dict(l) for l in J['letters']] + [dict(c, v=[J['mesh']['verts'], c['v'][1]], i=[J['mesh']['index'], c['i'][1]])]
lo, hi = P.min(0), P.max(0); q = np.zeros((len(P), 4), '<i2'); q[:, :3] = np.round((P - lo) / (hi - lo) * 65535 - 32768)
for i, l in enumerate(cells): q[l['v'][0]:l['v'][0] + l['v'][1], 3] = i
with open(os.path.join(OUT, 'mesh.bin'), 'wb') as f: f.write(q.tobytes()); f.write(Nn.tobytes()); f.write(Ns.tobytes()); f.write(I.astype('<u2').tobytes())
total += os.path.getsize(os.path.join(OUT, 'mesh.bin')); r5 = lambda a: [round(float(v), 5) for v in a]
for l in cells: l.pop('front', None)
json.dump({'plate': [PW, PH], 'cam': J['cam'], 'letters': cells, 'mesh': {'lo': r5(lo), 'hi': r5(hi), 'verts': len(P), 'index': len(I), 'stride': 16},
           'R': r5(R), 'F': round(fy / H, 5), 'tiles': {'light': [lw, lh, n + 2], 'wet': [fw, fh, n], 'snowl': [fw // 2, fh // 2, n], 'aux': [fw, fh, 5], 'refl': [fw, fh], 'amb': [rw, rh], 'plate': [tw, th]}},
          open(os.path.join(OUT, 'scene.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{view} 모두 {total / 1048576:.2f}MB · 글자 {n} · 입체 {len(P)}점 {len(I) // 3}면')
