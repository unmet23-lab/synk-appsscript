# 글자굽기.py가 구운 층을 학교 앱이 읽는 가벼운 파일로 묶는다(2026-12-05, 둘째 판: 저녁만, 문장 카드마다).
#   python -X utf8 묶기.py <phone|pc> <구운 폴더> <카드.json> <2배로 키운 저녁 거리 사진> <packs 뿌리>
# 구운 폴더는 문장굽기.sh가 한 번에 구운 것이다(겉 amb_dusk · 소리 겉 ambv_dusk · 칸마다 켠 빛 l·f · 비친 글자 · 그림자).
# 나가는 것: <뿌리>/<장치>/plate.webp(장치마다 하나, 모든 문장이 함께 쓴다)와 <뿌리>/<장치>/<id>/의
#   scene.json(자리 · 카메라 · 칸) · mesh.bin(입체 모양, 점마다 12바이트) · amb.webp(글자 겉) · ambv.webp(소리 글자로 바꾼 겉, 소리 칸이 있을 때만)
#   light.webp(칸마다 켠 빛 + 글자 자리) · wet.webp(젖은 길에 번지는 빛) · shade.webp(비친 자리와 그림자, scene.json의 칸 크기 이름은 aux) · refl.webp(길에 비친 글자)
#   파일 이름에 aux · con · nul · prn · com1 같은 Windows 장치 이름을 쓰지 않는다(git이 올리지 못한다)
# 그리고 <뿌리>/index.json에 이 문장을 적는다(학교 앱이 오늘 문장이 구워졌는지 이것으로 본다).
# 첫 판(시간대 넷, 「다음 정류장에서 내려요」 하나)은 커밋 6801de13b의 이 파일에 있다.
import json, os, sys
import numpy as np, cv2
from PIL import Image

view, D, CARDP, PLATE, ROOTP = sys.argv[1:6]
card = json.load(open(CARDP, encoding='utf-8'))
OUT = os.path.join(ROOTP, view, card['id']); os.makedirs(OUT, exist_ok=True)
J = json.load(open(os.path.join(D, 'letters.json'), encoding='utf-8')); CFG = json.load(open(os.path.join(D, 'config.json'), encoding='utf-8'))
PW, PH = J['plate']; CELLS = J['letters']; n = J['n']; V = len(CELLS) - n
assert ''.join(l['ch'] for l in CELLS[:n]) == ''.join(card['syl']), '구운 글자와 카드 음절이 다르다'
VC = [x for g in card['groups'] for x in g['cells']]
assert [(l['of'], l['ch']) for l in CELLS[n:]] == [(x['i'], x['to']) for x in VC], '구운 소리 글자와 카드 칸이 다르다'
half = 2 if J['width'] > 1400 else 1
W, H = J['width'] // half, J['height'] // half      # 빛과 그림자를 쓰는 크기. 글자 겉은 그 두 배로 쓴다


def rd(name):
    im = cv2.imdecode(np.fromfile(os.path.join(D, name + '.png'), np.uint8), cv2.IMREAD_UNCHANGED)
    f = im.astype(np.float32) / (65535.0 if im.dtype == np.uint16 else 255.0)
    return f[..., [2, 1, 0, 3]] if f.shape[2] == 4 else f[..., ::-1].copy()


def rg(name): a = rd(name); return a if a.shape[1] == W else cv2.resize(a, (W, H), interpolation=cv2.INTER_AREA)
def lin(v): return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
def srgb(v): v = np.clip(v, 0, 1); return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)
def small(v, w, h): return v if v.shape[1] == w and v.shape[0] == h else cv2.resize(v, (w, h), interpolation=cv2.INTER_AREA)


def save(name, arr, q, out=OUT):
    a = (np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8)
    im = Image.fromarray(a, 'RGB' if a.ndim == 3 else 'L').convert('RGB'); p = os.path.join(out, name + '.webp'); im.save(p, 'WEBP', quality=q, method=6)
    print(f'{name:10s} {im.width}x{im.height}  {os.path.getsize(p) / 1024:.0f}KB'); return os.path.getsize(p)


def fill(inside):
    """안쪽 화소만 믿고, 바깥은 가장 가까운 안쪽 화소를 쓴다(입체 글자의 가장자리가 검게 물들지 않게)."""
    _, lab = cv2.distanceTransformWithLabels((~inside).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(inside); pos = np.zeros((lab.max() + 1, 2), np.int32); pos[lab[ys, xs]] = np.stack([ys, xs], 1)
    p = pos[lab]; return p[..., 0], p[..., 1]


def solid(a, e=2):
    m = (a > 0.985).astype(np.uint8)
    return (cv2.erode(m, np.ones((3, 3), np.uint8), iterations=e) if e > 0 else m).astype(bool)


AMB_ERODE = int(os.environ.get('AMB_ERODE', '0'))   # 글자 겉을 채울 때 가장자리에서 깎는 칸 수. 7판은 2칸을 깎아 얼굴 둘레의 테(블렌더가 구운 얇은 짙은 선)가
# 비스듬한 획에서 칸마다 남고 지워져 「다」 안쪽 모서리에 잔톱니가 생겼다. 깎지 않으면 테가 구운 그대로 고르게 남는다(12-05 한 번 시험해 전후 캡처로 대 보고 0으로 둠)


# ── 글자가 든 네모(R, 소리 글자까지)와 길이 든 네모(F) ──
b = np.array([l['box'] for l in CELLS]); m = 0.022
R = [max(0, b[:, 0].min() - m), max(0, b[:, 1].min() - m * 2.2), min(1, b[:, 2].max() + m), min(1, b[:, 3].max() + m * 0.6)]
px = [int(R[0] * W) // 4 * 4, int(R[1] * H) // 4 * 4, int(np.ceil(R[2] * W / 4)) * 4, int(np.ceil(R[3] * H / 4)) * 4]
cut = (slice(px[1], px[3]), slice(px[0], px[2])); lw, lh = px[2] - px[0], px[3] - px[1]; rw, rh = lw * 2, lh * 2
R = [px[0] / W, px[1] / H, px[2] / W, px[3] / H]
fy = int(J['cam']['horizon'] * H) // 4 * 4; fcut = (slice(fy, H), slice(0, W)); fw, fh = W, H - fy
total = 0

# ── 글자 겉(하늘빛만 받은 모습). 저녁 색 거르기는 첫 판 여덟째 회차 값 그대로 ──
ENVLIT = 'env' in CFG
GRADE = (0.9, (1.0, 1.0, 1.02), 0.42)
if os.environ.get('GRADE_SET'): g_ = json.loads(os.environ['GRADE_SET']); GRADE = (g_[0], tuple(g_[1]), g_[2])   # 시험용: GRADE_SET='[0.75,[1,1,1.06],0.8]'
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def grade(c):
    if not ENVLIT: return c
    s, T, k = GRADE; T = np.array(T, np.float32); T = T / (T @ LUM)
    x = -np.log(np.maximum(1 - lin(c), 1e-4)); L = (x @ LUM)[..., None]
    return srgb(1 - np.exp(-np.maximum((L * T + (x - L) * s) * k, 0))).astype(np.float32)


def big(name):
    a = rd(name); hh, ww = a.shape[:2]; y0, x0 = round(R[1] * hh), round(R[0] * ww)
    return cv2.resize(a[y0:round(R[3] * hh), x0:round(R[2] * ww)], (rw, rh), interpolation=cv2.INTER_AREA if ww >= W * 2 else cv2.INTER_CUBIC)


alphas = {}
for name in ['amb'] + (['ambv'] if V else []):
    a = big(name + '_dusk'); c = grade(a[..., :3]); alphas[name] = a[..., 3]
    iy, ix = fill(solid(a[..., 3], AMB_ERODE)); total += save(name, c[iy, ix], 90)

# ── 칸마다 켠 빛: 간판 얼굴은 고르게 켜진다. 소리 글자 칸은 소리판에서 구운 빛을 그 글자 자리로 채운다 ──
A2 = small(alphas['amb'], lw, lh); iy, ix = fill(solid(A2, 1))
raw = [(lin(rg(f'l{i:02d}')) * 4).mean(2)[cut] for i in range(n)]
own = np.stack(raw).argmax(0); own[A2 < 0.5] = -1
tiles = [r[iy, ix].astype(np.float32) for r in raw]


def face_level(L_, m_):
    """간판 얼굴은 고르게 켜지므로 칸마다 얼굴 빛의 가운데 값 하나를 따로 둔다. 앱은 제 얼굴에 이 값을 써서
    빛 그림의 낮은 해상도 때문에 얼굴 가장자리가 계단처럼 거칠어지지 않게 한다(첫 판 맹검 여섯째)."""
    v = L_[m_]
    if not v.size: return 0.0
    v = v[v > 0.5 * np.percentile(v, 99)]; return round(float(np.sqrt(np.median(v) / 4)), 4)


FACE = [face_level(raw[i], own == i) for i in range(n)]
if V:
    AV = small(alphas['ambv'], lw, lh); ay, ax = fill(solid(AV, 1)); gy, gx = np.mgrid[0:lh, 0:lw]
    for c in range(n, n + V):
        L_ = (lin(rg(f'l{c:02d}')) * 4).mean(2)[cut]; box = CELLS[c]['box']
        inb = (gx >= box[0] * W - px[0] - 2) & (gx <= box[2] * W - px[0] + 2) & (gy >= box[1] * H - px[1] - 2) & (gy <= box[3] * H - px[1] + 2)
        tiles.append(L_[ay, ax].astype(np.float32)); FACE.append(face_level(L_, (L_ > 0.28 * L_.max()) & (AV > 0.5) & inb))
tiles.append(A2.astype(np.float32) ** 2 * 4)      # 마지막 칸: 글자가 있는 자리
total += save('light', np.sqrt(np.vstack(tiles) / 4), 88)
print('얼굴 빛', FACE)

# ── 젖은 길에 번지는 빛(제자리 글자만) ──
wet = [small((lin(rg(f'f{i:02d}')) * 4).mean(2)[fcut].astype(np.float32), fw, fh) for i in range(n)]
total += save('wet', np.sqrt(np.vstack(wet) / 4), 84)


# ── 길에 비친 글자 · 비친 자리 · 그림자 ──
def unband(rf, cov):
    """길에 비친 글자는 반사가 시작되는 가장자리부터 몇 줄이 글자 밑의 깎은 테(어두운 젖은 길을 비춘 청동)를 비춘 것이라,
    화면에서 글자와 그 반사 사이가 검은 띠로 끊겨 보였다(첫 판 맹검 여섯째, 일곱째 「요 밑동의 얇은 검은 선」).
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
rf = rg('refl_dusk')
if ENVLIT: rf = grade(srgb(lin(rf) * COV[..., None]))        # 글자가 비친 자리만 남기고 길에 비친 하늘은 덜어 낸다. 글자 겉과 같은 색 거르기
rf, nb = unband(rf.astype(np.float32), COV); print('비친 밑동 띠 메움', nb, '열')
total += save('refl', small(rf[fcut], fw, fh), 84)
A_, B_ = lin(rg('shadA_dusk')).mean(2)[fcut], lin(rg('shadB_dusk')).mean(2)[fcut]
total += save('shade', np.vstack([small(COV[fcut].astype(np.float32), fw, fh), small(np.clip(A_ / np.maximum(B_, 1e-4), 0, 1).astype(np.float32), fw, fh)]), 84)

# ── 거리 사진: 장치마다 하나를 모든 문장이 함께 쓴다 ──
tw, th = (1400, 2100) if view == 'phone' else (2160, 1440)
pp = os.path.join(ROOTP, view, 'plate.webp')
if not os.path.exists(pp) or os.environ.get('PLATE_AGAIN'):
    Image.open(PLATE).convert('RGB').resize((tw, th), Image.LANCZOS).save(pp, 'WEBP', quality=80, method=6); print(f'plate      {tw}x{th}  {os.path.getsize(pp) / 1024:.0f}KB')

# ── 입체 모양: 소리 글자까지 모든 칸을 한 줄로 잇고, 점마다 제 칸 번호를 적는다(점마다 12바이트: 자리 int16 · 겉 방향과 재질 int8) ──
mj = J['mesh']; v_, k_, st = mj['verts'], mj['index'], mj['stride']; raw_ = open(os.path.join(D, 'letters.bin'), 'rb').read()
q = np.frombuffer(raw_, '<i2', v_ * 4).reshape(-1, 4).copy(); nn = np.frombuffer(raw_, np.int8, v_ * 4, v_ * 8)
idx = np.frombuffer(raw_, '<u2', k_, v_ * st).astype(np.int32)
I = np.concatenate([idx[l['i'][0]:l['i'][0] + l['i'][1]] + l['v'][0] for l in CELLS])
for i, l in enumerate(CELLS): q[l['v'][0]:l['v'][0] + l['v'][1], 3] = i
assert v_ < 65536 and I.max() < v_
with open(os.path.join(OUT, 'mesh.bin'), 'wb') as f: f.write(q.tobytes()); f.write(nn.tobytes()); f.write(I.astype('<u2').tobytes())
total += os.path.getsize(os.path.join(OUT, 'mesh.bin'))

# 세로 판 세 줄은 맨 윗줄을 조금 올려 둘째 줄과 맞닿지 않게 한다(첫 판 「다음」과 같은 값). 소리 글자는 제자리 글자를 따른다
rows = len(card['rows'][view])
lift = [0.04 if view == 'phone' and rows >= 3 and l['row'] == 0 else 0.0 for l in CELLS]
cells = [{k: v for k, v in l.items() if k != 'front'} for l in CELLS]
json.dump({'v': 2, 'id': card['id'], 'text': card['text'], 'n': n, 'syl': card['syl'], 'groups': card['groups'], 'lift': lift,
           'plate': [PW, PH], 'plateSrc': '../plate.webp', 'cam': J['cam'], 'letters': cells,
           'mesh': {'lo': mj['lo'], 'hi': mj['hi'], 'verts': v_, 'index': len(I), 'stride': 12},
           'R': [round(float(v), 5) for v in R], 'F': round(fy / H, 5), 'face': FACE,
           'tiles': {'light': [lw, lh, n + V + 1], 'wet': [fw, fh, n], 'aux': [fw, fh, 2], 'refl': [fw, fh], 'amb': [rw, rh, 2 if V else 1], 'plate': [tw, th]}},
          open(os.path.join(OUT, 'scene.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

# ── 학교 앱의 문장 목록 ──
ip = os.path.join(ROOTP, 'index.json')
ix_ = json.load(open(ip, encoding='utf-8')) if os.path.exists(ip) else {'v': 2, 'packs': {}}
e = ix_['packs'].setdefault(card['text'], {}); e.update(id=card['id'], syl=card['syl'], groups=card['groups']); e['views'] = sorted(set(e.get('views', [])) | {view})
ix_['packs'] = dict(sorted(ix_['packs'].items(), key=lambda kv: kv[1]['id']))
json.dump(ix_, open(ip, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'{view} {card["id"]} 모두 {total / 1048576:.2f}MB · 글자 {n} · 소리 칸 {V} · 입체 {v_}점 {len(I) // 3}면')
