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
# 사진 빛으로 구운 판(12-05 일곱째)은 노을과 젖은 길의 불빛을 함께 받아 저녁은 연보라, 밤은 구릿빛으로 쏠린다.
# 빛의 결(밝기의 오르내림)은 두고 색 쏠림만 덜어 시간대 색조를 입힌다: (남길 색의 몫, 목표 색조 r/g/b, 밝기 배수). 길에 비친 글자에도 같게 건다.
# 저녁은 해가 글자 뒤에 지니 카메라 쪽 얼굴은 그늘이라, 뒤 하늘을 앞 노을로 메운 만큼 밝아진 것을 2할 덜어 낸다
# 여덟째(12-05): 저녁은 뒤 하늘을 줄이고 앞 왼쪽에 따뜻한 가로등을 켜서 구우니 얼굴의 색이 곧 빛의 방향이다. 색은 9할 남기고,
# 꺼진 글자가 그늘에 서 있게 밝기를 더 눌러 듣는 동안의 흰빛과 다 말한 뒤의 금빛이 또렷이 갈리게 한다(휴대폰 색 보정 여덟 갈래 시험)
ENVLIT = 'env' in json.load(open(os.path.join(D, 'config.json'), encoding='utf-8'))
GRADE = {'dusk': (0.9, (1.0, 1.0, 1.02), 0.42), 'night': (0.45, (0.95, 1.0, 1.12), 0.9), 'morning': (0.85, (1.0, 1.0, 1.0), 1.0), 'snow': (0.8, (1.0, 1.0, 1.04), 1.0)}
GRADE.update({k: (v[0], tuple(v[1]), v[2]) for k, v in json.loads(os.environ.get('GRADE_SET') or '{}').items()})   # 시험용: GRADE_SET='{"dusk":[0.75,[1,1,1.06],0.8]}'
GRADE['nyu'] = GRADE['dusk']; LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def grade(c, t):
    if not ENVLIT: return c
    s, T, k = GRADE[t]; T = np.array(T, np.float32); T = T / (T @ LUM)
    x = -np.log(np.maximum(1 - lin(c), 1e-4)); L = (x @ LUM)[..., None]
    return srgb(1 - np.exp(-np.maximum((L * T + (x - L) * s) * k, 0))).astype(np.float32)


for t in amb:
    amb[t] = grade(amb[t], t)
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


def face_level(L_, m_):
    """간판 얼굴은 고르게 켜지므로 글자마다 얼굴 빛의 가운데 값 하나를 따로 둔다. 앱은 제 얼굴에 이 값을 써서
    빛 그림의 낮은 해상도 때문에 얼굴 가장자리가 계단처럼 거칠어지지 않게 한다(12-05 맹검 여섯째 「장의 흰빛이 거친 외곽선에서 끊긴다」)."""
    v = L_[m_]
    if not v.size: return 0.0
    v = v[v > 0.5 * np.percentile(v, 99)]; return round(float(np.sqrt(np.median(v) / 4)), 4)


FACE = [face_level(raw[i], own == i) for i in range(n)] + [face_level(L, (L > 0.28 * L.max()) & (AN > 0.5) & inb)]
print('얼굴 빛', FACE)

# ── 길에 번지는 빛 ──
wet = [small((lin(rg(f'f{i:02d}')) * 4).mean(2)[fcut].astype(np.float32), fw, fh) for i in range(n)]
total += save('wet', np.sqrt(np.vstack(wet) / 4), 84)
sn = [small((lin(rg(f's{i:02d}')) * 4).mean(2)[fcut].astype(np.float32), fw // 2, fh // 2) for i in range(n)]
total += save('snowl', np.sqrt(np.vstack(sn) / 4), 84)

# ── 길에 비친 글자 · 비친 자리 · 그림자 ──
def unband(rf, cov):
    """길에 비친 글자는 반사가 시작되는 가장자리부터 몇 줄이 글자 밑의 깎은 테(어두운 젖은 길을 비춘 청동)를 비춘 것이라,
    화면에서 글자와 그 반사 사이가 검은 띠로 끊겨 보였다(맹검 여섯째, 일곱째 「요 밑동의 얇은 검은 선」).
    열마다 반사 가장자리에서 밝기가 비친 얼굴만큼 돌아오는 줄을 찾아 그 위의 띠를 그 줄의 빛으로 메운다. 맞닿는 자리는 조금 어둡게 남긴다"""
    H_, W_ = cov.shape; M = max(12, int(H_ * 0.02)); lum = rf @ LUM; inside = cov > 0.5
    edge = inside.copy(); edge[1:] &= ~inside[:-1]; out = rf.copy(); fixed = 0
    for y0, x in zip(*np.nonzero(edge)):
        run = inside[y0:y0 + M, x]; k = len(run) if run.all() else int(np.argmin(run))
        if k < M // 2: continue
        seg = lum[y0:y0 + k, x]; deep = np.median(seg[k // 2:]); i = int(np.argmin(seg[:k // 2]))
        if seg[i] > 0.6 * deep: continue
        back = np.nonzero(seg[i:] >= 0.85 * deep)[0]
        if not back.size: continue
        r = i + int(back[0]); out[y0:y0 + r, x] = rf[y0 + r, x] * np.linspace(0.75, 1.0, r, endpoint=False)[:, None]; fixed += 1
    return out, fixed


COV = lin(rg('cov')).mean(2)
ENVLIT = 'env' in json.load(open(os.path.join(G, 'config.json'), encoding='utf-8'))      # 사진 빛으로 구운 판(12-05)은 하늘까지 비친 길을 구웠다
for t in TIMES[:3]:
    rf = rg('refl_' + t)
    if ENVLIT: rf = grade(srgb(lin(rf) * COV[..., None]), t)        # 글자가 비친 자리만 남기고 길에 비친 하늘은 덜어 낸다. 글자 겉과 같은 색 거르기
    rf, nb = unband(rf.astype(np.float32), COV); print('비친 밑동 띠 메움', t, nb, '열')
    total += save('refl_' + t, small(rf[fcut], fw, fh), 84)
aux = [small(COV[fcut].astype(np.float32), fw, fh)]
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
           'R': r5(R), 'F': round(fy / H, 5), 'face': FACE, 'tiles': {'light': [lw, lh, n + 2], 'wet': [fw, fh, n], 'snowl': [fw // 2, fh // 2, n], 'aux': [fw, fh, 5], 'refl': [fw, fh], 'amb': [rw, rh], 'plate': [tw, th]}},
          open(os.path.join(OUT, 'scene.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(f'{view} 모두 {total / 1048576:.2f}MB · 글자 {n} · 입체 {len(P)}점 {len(I) // 3}면')
