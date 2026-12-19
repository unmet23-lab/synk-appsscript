"""층 노래 한 장면 시험 조립 — Flow 세 칸(단추판 p · 반응 m · 건물 b)을 노래 음절 시각에 맞춰 잇는다.

- 단추판: 깨끗한 판(모든 프레임 중앙값)에서 단추 원 10개를 찾고(아래가 1), 단추마다 손끝이 가장 많이 덮는 프레임을
  눌린 프레임으로 잰다. 그 프레임이 노래의 그 숫자 음절 시각에 오도록 시간을 고르게 늘이고 줄인다(구간마다 선형).
  불은 영상 모델에 맡기지 않고, 그림 판(p1 꺼짐 · p_lit 켜짐)의 차이를 손이 가리지 않은 곳에만 더한다.
- 반응: 몽글 몸 꼭대기의 높이로 착지 프레임을 찾아 「오」 · 「육」 박에 맞춘다.
- 건물: 그림 판(b0b 꺼짐 · b_lit 켜짐)의 차이를 창문 줄마다 나눠, 이어 부르는 음절마다 아래 줄부터 켠다.
- 글: 머리 물음(몽골어 초안), 단추 옆 숫자 사다리(한글 + 읽기), 건물 위 배우는 말 한 줄.
인자: --곡 A|B, --출력 <mp4>, [--소리 <wav|mp3>](고르신 곡을 받은 뒤), [--확인 <jpg 접두>]
"""
import argparse, json, subprocess, pathlib, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parents[2]  # 편 폴더
REPO = ROOT.parents[2]
FPS = 24
W, H = 720, 1280

ap = argparse.ArgumentParser()
ap.add_argument('--곡', default='A')
ap.add_argument('--출력', required=True)
ap.add_argument('--소리')
ap.add_argument('--확인')
ap.add_argument('--p', default=str(ROOT / '영상칸/받음/p_a.mp4'))
ap.add_argument('--m', default=str(ROOT / '영상칸/받음/m_a.mp4'))
ap.add_argument('--b', default=str(ROOT / '영상칸/받음/b_a.mp4'))
args = ap.parse_args()

# 곡마다 음절 시각(초) — Suno 가사 정렬(aligned_lyrics/v2) 어림. 받은 뒤 소리 덩어리로 다시 잰다.
# 정렬 시각은 음절마다 들쭉날쭉해서, 첫 「일」과 「십」 사이를 고른 박(A 0.62초 · B 0.56초)으로 나눈다.
SONGS = {
    'A': {'첫': 0.44, '박간': 0.62, '띵': [6.38, 6.70],
          '이어': [(7.10, 8.06, 4), (8.14, 8.85, 4), (8.85, 9.50, 2)], '끝': 10.40, '시작': 0.0},
    'B': {'첫': 1.41, '박간': 0.56, '띵': [6.87, 7.15],
          '이어': [(7.51, 8.68, 4), (8.76, 9.76, 4), (9.91, 10.50, 2)], '끝': 11.40, '시작': 1.10},
}
# 고르신 곡 A(12-19 「곡 A로 가자」)는 받은 WAV의 목소리 갈래에서 음절 첫머리를 쟀다(음량이 비었다가 차오르는 곳 · 스펙트럼 흐름,
# 가사 음절 수와 맞대 봄). 끊어 부르는 열 음절, 띵 둘, 이어 부르는 열 음절이다. 받아쓰기 두 귀(Scribe · 위스퍼)가 일~십을 차례로 들었다.
# 이어 부르기는 높은 띠(5~12kHz)로 쟀다 — 삼 · 사 · 칠 · 십은 앞소리가 마찰음이라 그 덩어리 자리(7.75 · 7.91 · 8.35 · 8.78초)가 또렷하다.
MEASURED = {
    'A': {'끊어': [0.35, 0.94, 1.55, 2.15, 2.73, 3.30, 3.88, 4.37, 5.10, 5.55], '띵': [6.28, 6.76],
          '이어': [7.49, 7.64, 7.76, 7.92, 8.08, 8.19, 8.36, 8.51, 8.66, 8.80], '끝': 9.50, '시작': 0.0},
}
S = SONGS[args.곡]
T0 = S['시작']  # 장면 0초 = 곡의 이 시각
beats = [S['첫'] - T0 + i * S['박간'] for i in range(10)]
dings = [t - T0 for t in S['띵']]
runs = []
for a, b, n in S['이어']:
    step = (b - a) / n
    runs += [a - T0 + i * step for i in range(n)]
END = S['끝'] - T0
if args.곡 in MEASURED and args.소리:
    S = MEASURED[args.곡]
    T0 = S['시작']
    beats, dings, runs, END = S['끊어'], S['띵'], S['이어'], S['끝']
CUT = 4 / FPS  # 박보다 4프레임 앞에서 컷


def read(path):
    cap = cv2.VideoCapture(str(path))
    fr = []
    while True:
        ok, f = cap.read()
        if not ok:
            break
        if f.shape[1] != W:
            f = cv2.resize(f, (W, H), interpolation=cv2.INTER_AREA)
        fr.append(f)
    return np.stack(fr).astype(np.float32)


def rd(p):
    return cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_COLOR).astype(np.float32)


def circles_in(img, xr, rr):
    g = cv2.GaussianBlur(cv2.cvtColor(img.astype(np.uint8), cv2.COLOR_BGR2GRAY), (5, 5), 1.5)
    c = cv2.HoughCircles(g, cv2.HOUGH_GRADIENT, dp=1.2, minDist=int(rr[0] * 1.8), param1=90, param2=28,
                         minRadius=rr[0], maxRadius=rr[1])
    c = [] if c is None else c[0]
    c = [x for x in c if xr[0] < x[0] < xr[1]]
    xm = np.median([x[0] for x in c])
    c = [x for x in c if abs(x[0] - xm) < rr[1] * 0.6]
    c = sorted(c, key=lambda x: -x[1])  # 아래부터 1
    return c


# ---------- 단추판 ----------
P = read(args.p)
cleanP = np.median(P, axis=0)
cv = circles_in(cleanP, (W * 0.55, W * 0.8), (16, 40))
print('영상 단추 원', len(cv), [(round(x), round(y), round(r, 1)) for x, y, r in cv])
assert len(cv) >= 10, '단추 10개를 못 찾음'
cv = cv[:10]
Rv = float(np.median([c[2] for c in cv]))

# 손끝이 단추에 닿는 프레임 — 받은 판(p_a)을 단추마다 크게 잘라 눈으로 쟀다(12-19). 덮인 넓이로 재면 2를 네 프레임 일찍 잡아
# 손이 1에 있는데 2가 켜졌다(첫 컷 검사 지적). 3을 누른 채 서 있는 25와 53은 차이가
# 이웃 프레임만큼(1.78)뿐이라, 그 사이를 건너뛰고 떠오르는 53~74로 잇는다.
touch = [4, 20, 24, 74, 77, 79, 82, 99, 116, 130]

# 불빛 차이 — 그림 판(꺼짐 p1 · 켜짐 p_lit)을 영상 크기로
st_off = cv2.resize(rd(ROOT / '판/p1_041216.png'), (W, H), interpolation=cv2.INTER_AREA)
st_on = cv2.resize(rd(ROOT / '판/p_lit_041806.png'), (W, H), interpolation=cv2.INTER_AREA)
cs = circles_in(st_on, (W * 0.55, W * 0.8), (16, 40))[:10]
Rs = float(np.median([c[2] for c in cs]))
K = int(Rv * 2.3)
yy, xx = np.mgrid[-K:K + 1, -K:K + 1]
rr = np.sqrt(xx ** 2 + yy ** 2)
ann = np.clip((rr - Rv * 0.72) / (Rv * 0.12), 0, 1) * np.clip((Rv * 2.1 - rr) / (Rv * 0.6), 0, 1)


def patch(img, c, k=K):
    x, y = int(round(c[0])), int(round(c[1]))
    return img[y - k:y + k + 1, x - k:x + k + 1]


ks = int(round(K * Rs / Rv))
deltas = []
for c in cs[1:]:  # 1은 그림 판에서 비토 손이 덮고 있다
    d = patch(st_on, c, ks) - patch(st_off, c, ks)
    deltas.append(cv2.resize(d, (2 * K + 1, 2 * K + 1), interpolation=cv2.INTER_LINEAR))
D = np.mean(deltas, axis=0) * ann[..., None]


def light(frame, idx_on, gain=1.0, src_t=None):
    out = frame.copy()
    for i, age in idx_on:
        c = cv[i]
        cur = patch(frame, c)
        base = patch(cleanP, c)
        diff = np.abs(cur - base).sum(axis=2)
        vis = np.clip(1.0 - (diff - 30) / 36.0, 0, 1)
        vis = cv2.GaussianBlur(vis.astype(np.float32), (7, 7), 2)
        ramp = min(1.0, (age + 1) / 2.0)
        x, y = int(round(c[0])), int(round(c[1]))
        out[y - K:y + K + 1, x - K:x + K + 1] += D * (vis * ramp * gain)[..., None]
    return out


def remap(anchors, t_out):
    """anchors: [(출력초, 원본프레임)] 증가 순 — 구간 선형, 바깥은 마지막 구간 빠르기로 잇되 1배속 근처로"""
    a = anchors
    if t_out <= a[0][0]:
        return a[0][1] - (a[0][0] - t_out) * FPS
    for (t1, f1), (t2, f2) in zip(a, a[1:]):
        if t_out <= t2:
            return f1 + (f2 - f1) * (t_out - t1) / (t2 - t1)
    return a[-1][1] + (t_out - a[-1][0]) * FPS


F1 = 1 / FPS
b = beats
# 누르는 순간마다 잠깐 머물고 다음 단추로 빠르게 옮긴다(두드리는 맛)
anchors1 = [(b[0], 4), (b[0] + 0.2, 8), (b[1] - 5 * F1, 15.5), (b[1], 20), (b[1] + 3 * F1, 20.4), (b[2] - 3 * F1, 20.8), (b[2], 24), (b[2] + F1, 25)]
# 3을 누른 채 떠오르며 4로, 이어 5 · 6 · 7까지 끊지 않고 오른다
anchors3 = [(b[2] + F1, 53), (b[2] + 4 * F1, 61), (b[3], 74), (b[4] - 4 * F1, 74.5), (b[4], 77), (b[5] - 3 * F1, 77.5), (b[5], 79),
            (b[6] - 4 * F1, 79.5), (b[6], 82), (b[6] + 2 * F1, 82.6), (b[7], 99), (b[7] + 3 * F1, 102), (b[8], 116), (b[8] + 2 * F1, 116.8),
            (b[9], 130), (dings[0] - CUT, 134)]
DIS = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
GX, GY = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))


def at(clip, sf):
    """프레임 사이 자리는 광학 흐름으로 이어 만든다(느린 구간이 뚝뚝 끊기지 않게)"""
    sf = float(np.clip(sf, 0, len(clip) - 1))
    k, r = int(sf), sf - int(sf)
    if r < 0.08 or k + 1 >= len(clip):
        return clip[k].copy()
    if r > 0.92:
        return clip[k + 1].copy()
    A, C = clip[k], clip[k + 1]
    ga_, gc_ = (cv2.cvtColor(x.astype(np.uint8), cv2.COLOR_BGR2GRAY) for x in (A, C))
    fw, bw = DIS.calc(ga_, gc_, None), DIS.calc(gc_, ga_, None)
    wa = cv2.remap(A, GX - fw[..., 0] * r, GY - fw[..., 1] * r, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    wc = cv2.remap(C, GX - bw[..., 0] * (1 - r), GY - bw[..., 1] * (1 - r), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return wa * (1 - r) + wc * r


# ---------- 반응 ----------
M = read(args.m)
cy = []
for f in M:
    h = cv2.cvtColor(f.astype(np.uint8), cv2.COLOR_BGR2HSV)
    m = cv2.inRange(h, (0, 110, 140), (14, 255, 255))  # 몽글 산호색(바닥 · 벽은 채도가 낮다)
    m[: H // 4] = 0
    m[:, int(W * 0.55):] = 0
    ys = np.where(m > 0)[0]
    cy.append(float(ys.mean()) if len(ys) else np.nan)
cy = np.array(cy)
lo = np.nanmax(cy) - 5  # 몸 가운데가 가장 낮은 곳 = 바닥에 닿음
lands = [t for t in range(1, len(cy)) if cy[t] >= lo and cy[t - 1] < lo]
print('몽글 착지 프레임', lands)
lands = [l for l in lands if l >= 12]
assert len(lands) >= 2, '몽글 착지를 못 찾음'
m_anchors = [(dings[0], lands[0]), (dings[1], lands[1])]  # 「띵 · 띵」에 한 번씩 내려앉는다

# ---------- 건물 ----------
B = read(args.b)
cleanB = np.median(B, axis=0)
b_off = cv2.resize(rd(ROOT / '판/b0b_041353.png'), (W, H), interpolation=cv2.INTER_AREA)
b_on = cv2.resize(rd(ROOT / '판/b_lit_041806.png'), (W, H), interpolation=cv2.INTER_AREA)
# 그림 판을 영상의 깨끗한 판에 맞춘다(위치만)
ga = cv2.cvtColor(b_off, cv2.COLOR_BGR2GRAY)
gb = cv2.cvtColor(cleanB.astype(np.float32), cv2.COLOR_BGR2GRAY)
warp = np.eye(2, 3, dtype=np.float32)
try:
    _, warp = cv2.findTransformECC(gb, ga, warp, cv2.MOTION_AFFINE, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), None, 5)
except cv2.error as e:
    print('ECC 실패 — 그대로', e)
print('건물 맞춤', np.round(warp, 3).tolist())
bd = b_on - b_off
bd = cv2.warpAffine(bd, warp, (W, H), flags=cv2.INTER_LINEAR + cv2.WARP_INVERSE_MAP)
mag = bd.sum(axis=2)
mk = (mag > 70).astype(np.uint8)
mk = cv2.morphologyEx(mk, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
n, lab, stt, cen = cv2.connectedComponentsWithStats(mk)
wins = [(i, cen[i]) for i in range(1, n) if stt[i][4] > 300]
ys = sorted(c[1] for _, c in wins)
rows_y = []
for y in ys:
    if not rows_y or y - rows_y[-1][-1] > 20:
        rows_y.append([y])
    else:
        rows_y[-1].append(y)
rows_y = [r for r in rows_y if len(r) >= 2]
rows_y = sorted(rows_y, key=len, reverse=True)[:10]
rows_y = sorted(rows_y, key=lambda r: np.mean(r))
row_c = [np.mean(r) for r in rows_y]
print('창문', len(wins), '줄', len(row_c))
row_mask = np.zeros((len(row_c), H, W), np.float32)
for i, c in wins:
    r = int(np.argmin([abs(c[1] - y) for y in row_c]))
    if abs(c[1] - row_c[r]) > 20:
        continue
    row_mask[r][lab == i] = 1
# 창 둘레 번짐까지
for r in range(len(row_c)):
    row_mask[r] = np.clip(cv2.GaussianBlur(cv2.dilate(row_mask[r], np.ones((15, 15), np.uint8)), (0, 0), 6) * 1.6, 0, 1)
order = sorted(range(len(row_c)), key=lambda r: -row_c[r])  # 아래 줄부터

# ---------- 글 ----------
KO = str(REPO / 'docs/브랜드_폰트/SUIT/SUIT-ExtraBold.otf')
CY = str(REPO / 'docs/브랜드_폰트/InterTight/InterTight-Bold.ttf')
CYM = str(REPO / 'docs/브랜드_폰트/InterTight/InterTight-Medium.ttf')
NUM_KO = '일 이 삼 사 오 육 칠 팔 구 십'.split()
NUM_CY = 'ил и сам са о юг чил пал гү шиб'.split()


def text_layer(draw_fn):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    draw_fn(ImageDraw.Draw(im))
    a = np.asarray(im).astype(np.float32)
    sh = cv2.GaussianBlur(a[..., 3], (0, 0), 5) * 0.55
    return a, sh


def over(frame, layer, alpha=1.0):
    a, sh = layer
    f = frame * (1 - (sh / 255.0 * alpha)[..., None])
    al = a[..., 3:4] / 255.0 * alpha
    return f * (1 - al) + a[..., 2::-1] * al


def ladder_layer(k):
    def fn(d):
        fk, fc = ImageFont.truetype(KO, 46), ImageFont.truetype(CYM, 32)
        for i in range(k):
            x, y = cv[i][0] + Rv * 1.55, cv[i][1]
            d.text((x, y), NUM_KO[i], font=fk, fill=(255, 255, 255, 255), anchor='lm')
            d.text((x + 54, y + 2), NUM_CY[i], font=fc, fill=(255, 255, 255, 245), anchor='lm')
    return text_layer(fn)


ladders = {k: ladder_layer(k) for k in range(11)}


def head_layer():
    def fn(d):
        f = ImageFont.truetype(CY, 40)
        d.text((W / 2, H * 0.115), 'Энэ лифт яагаад', font=f, fill=(255, 255, 255, 255), anchor='mm')
        d.text((W / 2, H * 0.115 + 52), 'дуулдаг юм бэ?', font=f, fill=(255, 255, 255, 255), anchor='mm')
    return text_layer(fn)


def learn_layer():
    def fn(d):
        d.text((W / 2, 62), '일이삼사 오육칠팔 구십', font=ImageFont.truetype(KO, 58), fill=(255, 255, 255, 255), anchor='mm')
        d.text((W / 2, 118), 'ил и сам са о юг чил пал гү шиб', font=ImageFont.truetype(CYM, 36), fill=(255, 255, 255, 240), anchor='mm')
        d.text((W / 2, 160), '1   2   3   4   5   6   7   8   9   10', font=ImageFont.truetype(CYM, 28), fill=(255, 255, 255, 215), anchor='mm')
    return text_layer(fn)


HEAD, LEARN = head_layer(), learn_layer()

# ---------- 조립 ----------
c1_end = beats[4] - CUT  # 「일이삼사」 넓게
c2_end = beats[6] - CUT  # 「오육」 손과 얼굴을 당겨서(같은 움직임이 그대로 이어진다)
c3a_end = dings[0] - CUT  # 「칠팔구십」 넓게
c3_end = runs[0] - CUT  # 「띵띵」 몽글과 노야
frames = []
nF = int(round(END * FPS))
for k in range(nF):
    t = k / FPS
    if t < c3a_end:
        src = at(P, remap(anchors1 if t < anchors3[0][0] else anchors3, t))
        on = [(i, int((t - beats[i]) * FPS)) for i in range(10) if t >= beats[i]]
        f = light(src, on)
        f = over(f, ladders[len(on)])
        if c1_end <= t < c2_end:
            z = 1.62 + 0.05 * (t - c1_end)
            cxy = (424.0, float(cv[4][1]) - 20)
            Mz = cv2.getRotationMatrix2D(cxy, 0, z)
            Mz[0, 2] += W / 2 - cxy[0]
            Mz[1, 2] += H * 0.47 - cxy[1]
            f = cv2.warpAffine(f, Mz, (W, H), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REFLECT)
        if t < 2.4:
            f = over(f, HEAD, min(1.0, (2.4 - t) / 0.2))
    elif t < c3_end:
        f = at(M, remap(m_anchors, t))
        for dt in dings:  # 다 켜진 단추가 「띵」마다 번쩍 — 엘리베이터 안이 잠깐 따뜻하게 밝아진다
            if 0 <= t - dt < 0.25:
                e = 1 - (t - dt) / 0.25
                f = f * (1 + e * np.array([0.02, 0.10, 0.20], np.float32))
    else:
        tb = t - c3_end
        sf = int(round(np.clip(tb * FPS, 0, len(B) - 1)))
        f = B[sf].copy()
        add = np.zeros((H, W), np.float32)
        for j, r in enumerate(order):
            if j < len(runs) and t >= runs[j]:
                add = np.maximum(add, row_mask[r] * min(1.0, (t - runs[j]) * FPS / 2 + 0.5))
        f = f + bd * add[..., None]
        z = 1.0 + 0.05 * min(1.0, tb / (END - c3_end))
        Mz = cv2.getRotationMatrix2D((W / 2, 205), 0, z)  # 지붕선을 고정점으로 — 위 글과 겹치지 않게
        f = cv2.warpAffine(f, Mz, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        f = over(f, LEARN, min(1.0, tb / 0.15))
    frames.append(np.clip(f, 0, 255).astype(np.uint8))

out = pathlib.Path(args.출력)
cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-']
if args.소리:
    cmd += ['-ss', str(T0), '-i', args.소리, '-map', '0:v', '-map', '1:a', '-af', f'afade=t=out:st={END - 0.08:.3f}:d=0.08', '-c:a', 'aac', '-b:a', '192k', '-shortest']
cmd += ['-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', str(out)]
p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
for f in frames:
    p.stdin.write(f.tobytes())
p.stdin.close()
p.wait()
json.dump({'곡': args.곡, '박': beats, '띵': dings, '이어': runs, '눌린프레임': touch, '몽글착지': lands,
           '컷': [c1_end, c2_end, c3_end, END]}, open(out.with_suffix('.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
if args.확인:
    pick = [beats[0] + 0.1, beats[3] + 0.1, (c1_end + c2_end) / 2, beats[9] + 0.1, runs[3] + 0.05, END - 0.1]
    tiles = [cv2.resize(frames[min(nF - 1, int(t * FPS))], (360, 640)) for t in pick]
    sheet = np.hstack(tiles)
    open(args.확인 + '.jpg', 'wb').write(cv2.imencode('.jpg', sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tobytes())
    d = cleanP.astype(np.uint8).copy()
    for i, (x, y, r) in enumerate(cv):
        cv2.circle(d, (int(x), int(y)), int(r), (0, 0, 255), 2)
        cv2.putText(d, str(i + 1), (int(x) + int(r) + 4, int(y) + 6), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)
    open(args.확인 + '_단추.jpg', 'wb').write(cv2.imencode('.jpg', d)[1].tobytes())
print('ok', out, f'{END:.2f}초')
