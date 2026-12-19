"""층 노래 편 전체 그림층 조립 — 글 없는 1080×1920 24fps 한 벌을 remotion/public/vid/film.mp4로 낸다(글 · 소리는 Remotion이 얹는다).

앞 9.5초는 한 장면 시험(장면조립.py)에서 통과한 짜임 그대로이고, 손 시각만 손질했다(「팔」 · 「십」에서 앞 단추에 더 머물다 박에 닿는다).
뒤 칸:
- 복도 칸(h · x · c): 닫힌 문 그림(h0)을 반으로 갈라 박마다 열고 닫는다. 표시창 층 숫자는 주황 점글로 그리고, 층마다 벽 펠트 색을 바꿔 다른 층임을 보인다.
- 꼬리 칸(t): 꼬리 끝이 단추를 지나는 프레임을 이어 부르는 음절에 맞추고, 불은 p 칸과 같은 방법(그림 판 차이)으로 더한다.
인자: [--원본720](4K를 받기 전 미리 보기), [--구간 a b], [--출력 mp4], [--소리 wav]
"""
import argparse, json, pathlib, subprocess
import cv2
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
FPS, W, H = 24, 1080, 1920
K15 = W / 720.0
ap = argparse.ArgumentParser()
ap.add_argument('--원본720', action='store_true')
ap.add_argument('--구간', nargs=2, type=float)
ap.add_argument('--출력', default=str(ROOT / 'remotion/public/vid/film.mp4'))
ap.add_argument('--소리')
ap.add_argument('--자리만', action='store_true', help='단추 · 층 자리와 시각을 자리.json에 적기만 한다')
args = ap.parse_args()

# ---------- 시각(곡 A 목소리 갈래에서 잰 값, 둘째 바퀴는 높은 띠로 다시 잼) ----------
끊어1 = [0.35, 0.94, 1.55, 2.15, 2.73, 3.30, 3.88, 4.37, 5.10, 5.55]
띵1 = [6.28, 6.76]
이어1 = [7.49, 7.64, 7.76, 7.92, 8.08, 8.19, 8.36, 8.51, 8.66, 8.80]
끊어2 = [9.84, 10.43, 11.04, 11.64, 12.22, 12.79, 13.37, 13.86, 14.59, 15.04]
띵2 = [15.76, 16.22]
이어2 = [16.94, 17.10, 17.23, 17.39, 17.53, 17.68, 17.83, 17.96, 18.12, 18.29]
물음 = [19.22, 20.86]  # 「몇 층에 살아요?」
END = 22.25  # 노래는 22.76초까지 울린다 — 끝 물음을 3초 동안 읽게 둔다
F1 = 1 / FPS
CUT = 4 / FPS
컷 = {
    'p_wide1': 0.0, 'p_close': 끊어1[4] - CUT, 'p_wide2': 끊어1[6] - CUT, 'm': 띵1[0] - CUT, 'b': 이어1[0] - CUT,
    'h1': 끊어2[0] - 0.30, 'n': 끊어2[4] - CUT, 'h2': 끊어2[6] - 0.25, 'x': 끊어2[9] - 0.21, 't': 띵2[1], 'c': 물음[0] - 0.60, '끝': END,
}
컷순 = list(컷.items())


def rd(p, size=(W, H)):
    im = cv2.imdecode(np.fromfile(str(p), np.uint8), cv2.IMREAD_COLOR)
    return cv2.resize(im, size, interpolation=cv2.INTER_LANCZOS4 if im.shape[1] < size[0] else cv2.INTER_AREA).astype(np.float32)


쓴판 = json.loads((ROOT / '영상칸/합성/쓴판.json').read_text(encoding='utf-8'))


def clip(name):
    """4K 판이 있으면 4K, 없으면 720p — 1080×1920 uint8로 읽는다"""
    v = 쓴판[name]
    p4, p7 = ROOT / f'영상칸/받음/{name}_{v}_4k.mp4', ROOT / f'영상칸/받음/{name}_{v}.mp4'
    키움 = ROOT / f'영상칸/받음/{name}_{v}_키움.mp4'
    src = next((q for q in ((키움,) if args.원본720 else (p4, 키움)) if q.exists()), p7)
    flag = 'area' if src == p4 else 'lanczos'
    또렷 = '' if src == p4 or args.원본720 else ',unsharp=7:7:0.8:7:7:0'  # 4K 판이 없는 칸은 4K 판과 선명도를 맞춘다(h 칸으로 견준 값)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src), '-vf', f'scale={W}:{H}:flags={flag}{또렷}', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'],
                         capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
    이득 = np.ones(3)
    if src != p7:  # Flow 4K는 초록을 1.5% 빼고 붉은 기를 얹는다(여섯 칸 모두) — 원래 720p 평균색으로 되돌려 4K가 없는 칸과 맞춘다
        작 = lambda q: np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(q), '-vf', "select='not(mod(n,16))',scale=90:160:flags=area", '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'],
                                                  capture_output=True, check=True).stdout, np.uint8).reshape(-1, 160, 90, 3)
        u, v_ = 작(p7), 작(src)
        k_ = min(len(u), len(v_))
        이득 = u[:k_].mean((0, 1, 2)) / v_[:k_].mean((0, 1, 2))
        a = a.copy()
        for i in range(3):
            a[..., i] = np.clip(np.arange(256) * 이득[i] + 0.5, 0, 255).astype(np.uint8)[a[..., i]]
    print(name, src.name, len(a), '프레임', np.round(이득, 3))
    return a


DIS = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
GX, GY = np.meshgrid(np.arange(W, dtype=np.float32), np.arange(H, dtype=np.float32))
GRAY = lambda x: cv2.cvtColor(x, cv2.COLOR_BGR2GRAY)


def at(c, sf):
    """프레임 사이 자리는 광학 흐름으로 잇는다(느린 구간이 끊기지 않게). 흐름은 반 크기로 잰다"""
    sf = float(np.clip(sf, 0, len(c) - 1))
    k, r = int(sf), sf - int(sf)
    if r < 0.08 or k + 1 >= len(c):
        return c[k].astype(np.float32)
    if r > 0.92:
        return c[k + 1].astype(np.float32)
    A, C = c[k], c[k + 1]
    a, b = (cv2.resize(GRAY(x), None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA) for x in (A, C))
    up = lambda f: cv2.resize(f, (W, H), interpolation=cv2.INTER_LINEAR) * 2
    fw, bw = up(DIS.calc(a, b, None)), up(DIS.calc(b, a, None))
    wa = cv2.remap(A, GX - fw[..., 0] * r, GY - fw[..., 1] * r, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    wc = cv2.remap(C, GX - bw[..., 0] * (1 - r), GY - bw[..., 1] * (1 - r), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return wa.astype(np.float32) * (1 - r) + wc.astype(np.float32) * r


def remap(a, t):
    if t <= a[0][0]:
        return a[0][1] - (a[0][0] - t) * FPS
    for (t1, f1), (t2, f2) in zip(a, a[1:]):
        if t <= t2:
            return f1 + (f2 - f1) * (t - t1) / max(t2 - t1, 1e-6)
    return a[-1][1] + (t - a[-1][0]) * FPS


def zoom(f, z, cx, cy, tx=None, ty=None):
    tx, ty = cx if tx is None else tx, cy if ty is None else ty
    M = np.array([[z, 0, tx - z * cx], [0, z, ty - z * cy]], np.float32)
    return cv2.warpAffine(f, M, (W, H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REFLECT)


def 필요(*names):
    if args.자리만:
        return bool({'p_wide1', 'b'} & set(names))
    if not args.구간:
        return True
    a, b = args.구간
    for i, (n, s) in enumerate(컷순[:-1]):
        if n in names and s < b and 컷순[i + 1][1] > a:
            return True
    return False


# ---------- 단추판(p · t) ----------
단추영상 = [(424.0, 0)]


def circles_in(img, xr, rr):
    g = cv2.GaussianBlur(GRAY(np.clip(img, 0, 255).astype(np.uint8)), (5, 5), 1.5)
    c = cv2.HoughCircles(g, cv2.HOUGH_GRADIENT, dp=1.2, minDist=int(rr[0] * 1.8), param1=90, param2=28, minRadius=rr[0], maxRadius=rr[1])
    c = [x for x in ([] if c is None else c[0]) if xr[0] < x[0] < xr[1]]
    xm = np.median([x[0] for x in c])
    return sorted([x for x in c if abs(x[0] - xm) < rr[1] * 0.6], key=lambda x: -x[1])


def 원들(img):
    s = cv2.resize(img, (720, 1280), interpolation=cv2.INTER_AREA)
    return [tuple(float(v) * K15 for v in c) for c in circles_in(s, (720 * 0.55, 720 * 0.8), (16, 40))][:10]


P = clip('p') if 필요('p_wide1', 'p_close', 'p_wide2', 't') else None
if P is not None:
    cleanP = np.median(P[::3], axis=0).astype(np.float32)
    cv_ = 원들(cleanP)
    assert len(cv_) == 10, f'단추 {len(cv_)}개'
    Rv = float(np.median([c[2] for c in cv_]))
    st_off, st_on = rd(ROOT / '판/p1_041216.png'), rd(ROOT / '판/p_lit_041806.png')
    cs = 원들(st_on)
    Rs = float(np.median([c[2] for c in cs]))
    K = int(Rv * 2.3)
    yy, xx = np.mgrid[-K:K + 1, -K:K + 1]
    rr_ = np.sqrt(xx ** 2 + yy ** 2)
    ann = np.clip((rr_ - Rv * 0.72) / (Rv * 0.12), 0, 1) * np.clip((Rv * 2.1 - rr_) / (Rv * 0.6), 0, 1)

    def patch(img, c, k=K):
        x, y = int(round(c[0])), int(round(c[1]))
        return img[y - k:y + k + 1, x - k:x + k + 1]
    ks = int(round(K * Rs / Rv))
    D = np.mean([cv2.resize(patch(st_on, c, ks) - patch(st_off, c, ks), (2 * K + 1, 2 * K + 1)) for c in cs[1:]], axis=0)
    # 위아래 이웃 단추의 켜진 테두리가 조각에 딸려 와 1층 단추 밑에 빛줄이 떠 보였다 — 테두리 바깥은 이웃이 없는 양옆 빛의 거리별 평균으로 채운다
    옆 = np.abs(yy) < np.abs(xx) * 0.75
    거리 = np.arange(0, K * 2)
    결 = np.stack([np.array([D[..., ch][옆 & (np.abs(rr_ - r) < 1.5)].mean() if (옆 & (np.abs(rr_ - r) < 1.5)).any() else 0.0 for r in 거리]) for ch in range(3)], 1)
    둥근 = np.stack([np.interp(rr_, 거리, 결[:, ch]) for ch in range(3)], 2)
    밖 = np.clip((rr_ - Rv * 1.14) / (Rv * 0.10), 0, 1)[..., None]
    D = ((D * (1 - 밖) + 둥근 * 밖) * ann[..., None]).astype(np.float32)

    def light(frame, on, cvs, clean):
        out = frame.copy()
        for i, age in on:
            c = cvs[i]
            diff = np.abs(patch(frame, c) - patch(clean, c)).sum(axis=2)
            vis = cv2.GaussianBlur(np.clip(1.0 - (diff - 30) / 36.0, 0, 1).astype(np.float32), (9, 9), 3)
            x, y = int(round(c[0])), int(round(c[1]))
            out[y - K:y + K + 1, x - K:x + K + 1] += D * (vis * min(1.0, (age + 1) / 2.0))[..., None]
        return out

b = 끊어1
anchors1 = [(b[0], 4), (b[0] + 0.2, 8), (b[1] - 5 * F1, 15.5), (b[1], 20), (b[1] + 3 * F1, 20.4), (b[2] - 3 * F1, 20.8), (b[2], 24), (b[2] + F1, 25)]
anchors3 = [(b[2] + F1, 53), (b[2] + 4 * F1, 61), (b[3], 74), (b[4] - 4 * F1, 74.5), (b[4], 77), (b[5] - 3 * F1, 77.5), (b[5], 79),
            (b[6] - 4 * F1, 79.5), (b[6], 82), (b[6] + 2 * F1, 82.6), (b[7] - 5 * F1, 84.5), (b[7], 98), (b[7] + 2 * F1, 99.5), (b[8] - 8 * F1, 101.5), (b[8], 116),
            (b[8] + 2 * F1, 116.8), (b[9] - 4 * F1, 118), (b[9], 130), (띵1[0] - CUT, 134)]

# ---------- 반응(m) ----------
M = clip('m') if 필요('m') else None
m_anchors = [(띵1[0], 24), (띵1[1], 39)]  # 「띵 · 띵」에 한 번씩 내려앉는다(장면조립.py가 잰 착지 프레임)
# 구운 판은 노야가 옆으로 돌며 코와 입이 생긴다(정본은 눈만). 몽글이 뛰는 동작은 그대로 두고, 노야 머리만 코도 입도 없는 앞머리 0~19프레임에서 쓴다.
# 첫 「띵」에는 빤히 보다가 둘째 「띵」에 눈을 반쯤 감고, 다시 뜬다. 몸은 내내 멈춰 있어 가슴에서 이으면 이음매가 없다
m노야 = [(띵1[0] - 0.2, 1), (띵1[1] - 0.04, 14), (띵1[1] + 0.14, 19.4), (띵1[1] + 0.32, 19.4), (띵1[1] + 0.56, 15)]
노야막 = (np.clip((np.arange(W, dtype=np.float32) - 540) / 36, 0, 1)[None] * np.clip((1230 - np.arange(H, dtype=np.float32)) / 180, 0, 1)[:, None])[..., None]

# ---------- 건물(b) — 그림 판이 720p 영상보다 또렷해 그림 판에 창문 불만 켠다 ----------
if 필요('b'):
    b_off, b_on = rd(ROOT / '판/b0b_041353.png'), rd(ROOT / '판/b_lit_041806.png')
    bd = b_on - b_off
    mk = cv2.morphologyEx((cv2.GaussianBlur(bd, (0, 0), 1.5).sum(axis=2) > 70).astype(np.uint8), cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, stt, cen = cv2.connectedComponentsWithStats(mk)
    wins = [(i, cen[i]) for i in range(1, n) if stt[i][4] > 1200 and W * .25 < cen[i][0] < W * .78]
    rows = []
    for y in sorted(c[1] for _, c in wins):
        if not rows or y - rows[-1][-1] > 30:
            rows.append([y])
        else:
            rows[-1].append(y)
    rows = [np.mean(r) for r in rows if len(r) >= 2]
    print('창문', len(wins), '줄', len(rows))
    assert len(rows) == 10
    rows = sorted(rows, reverse=True)  # 1층부터
    row_mask = []
    for y in rows:
        m = np.zeros((H, W), np.uint8)
        for i, c in wins:
            if abs(c[1] - y) < 30:
                m[lab == i] = 1
        row_mask.append(np.clip(cv2.GaussianBlur(cv2.dilate(m, np.ones((21, 21), np.uint8)).astype(np.float32), (0, 0), 9) * 1.6, 0, 1))
당긴x = W / 2 - 90  # 가까운 칸에서 이름표 오른쪽 끝이 앱 단추 줄에 닿지 않게 왼쪽으로
건물옮김 = 44  # 왼쪽 층 이름표 자리

# ---------- 복도(h · x · c) ----------
문 = dict(x0=136, x1=940, y0=583, y1=1641)
if 필요('h1', 'h2', 'x', 'c'):
    닫힘 = rd(ROOT / '판/h0_121817.png')
    열림 = rd(ROOT / '영상칸/시작/h1.jpg')
    # 두 그림의 자리를 벽과 문틀로 맞춘다
    g1, g0 = (cv2.resize(GRAY(x.astype(np.uint8)), None, fx=.5, fy=.5).astype(np.float32) for x in (열림, 닫힘))
    mask = np.zeros(g1.shape, np.uint8)
    mask[:int(960 * .30)] = 255
    mask[int(960 * .2):int(960 * .86), :int(540 * .12)] = 255
    mask[int(960 * .2):int(960 * .86), int(540 * .885):] = 255
    wp = np.eye(2, 3, dtype=np.float32)
    _, wp = cv2.findTransformECC(g1, g0, wp, cv2.MOTION_AFFINE, (3, 200, 1e-6), mask, 5)
    wp[:, 2] *= 2
    닫힘 = cv2.warpAffine(닫힘, wp, (W, H), flags=cv2.INTER_CUBIC + cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
    벽 = np.zeros((H, W), np.float32)
    벽[:1590] = 1
    벽[510:1660, 72:1004] = 0   # 문틀
    벽[405:505, 412:668] = 0    # 표시창
    벽 = cv2.GaussianBlur(벽, (0, 0), 2.2)[..., None]
h = clip('h') if 필요('h1', 'h2') else None
x = clip('x') if 필요('x') else None
c = clip('c') if 필요('c') else None
벽색 = {1: (0.80, 0.97, 0.80), 2: (1.52, 1.05, 0.62), 3: (1.06, 0.82, 1.0), 4: (0.72, 1.02, 1.04), 7: (1.20, 1.08, 0.66), 8: (1.50, 0.92, 0.84), 9: (0.74, 0.82, 1.0)}  # BGR 곱

점글 = {'0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
      '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
      '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'], '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
      '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'], '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100']}


def 표시창(f, 층, cx=540, cy=455):
    s = str(층)
    step, r = 9.4, 3.9
    gw = len(s) * 5 * step + (len(s) - 1) * step
    ov = np.zeros((H, W), np.float32)
    for gi, ch in enumerate(s):
        for j, row in enumerate(점글[ch]):
            for i, v in enumerate(row):
                if v == '1':
                    px = cx - gw / 2 + step / 2 + (gi * 6 + i) * step
                    py = cy - 3 * step + j * step
                    cv2.circle(ov, (int(round(px * 8)), int(round(py * 8))), int(r * 8), 1.0, -1, cv2.LINE_AA, 3)
    glow = cv2.GaussianBlur(ov, (0, 0), 7) * 0.8
    col = np.array([20, 130, 255], np.float32)
    return f + glow[..., None] * col * 0.55 + (ov[..., None] * (np.array([60, 168, 255], np.float32) - f) * 0.95)


def 문얹기(f, o):
    """o=0 닫힘 · 1 다 열림. 두 짝을 양옆 문틀 속으로 민다"""
    if o >= 0.999:
        return f
    x0, x1, y0, y1 = 문['x0'], 문['x1'], 문['y0'], 문['y1']
    xm = (x0 + x1) // 2
    d = int(round(o * (xm - x0)))
    out = f.copy()
    out[y0:y1, x0:xm - d] = 닫힘[y0:y1, x0 + d:xm]
    out[y0:y1, xm + d:x1] = 닫힘[y0:y1, xm:x1 - d]
    if d > 2:  # 열리는 틈의 모서리 그늘
        for e, s in ((xm - d, 1), (xm + d - 1, -1)):
            for i in range(14):
                xx_ = e + s * i
                if x0 <= xx_ < x1:
                    out[y0:y1, xx_] *= 0.55 + 0.45 * i / 14
            out[y0:y1, max(x0, e - (2 if s > 0 else 0)):e + (0 if s > 0 else 3)] *= 0.45
    return out


def ease(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


def 열림정도(t, 여닫):
    """여닫: [(다 열리는 시각, 닫히기 시작하는 시각 또는 None)] — 여는 데 0.17초, 닫는 데 0.13초"""
    o = 0.0
    for a, z in 여닫:
        if t >= a - 0.17 and (z is None or t < z + 0.13):
            o = max(o, min(ease((t - (a - 0.17)) / 0.17), 1.0 if z is None or t < z else 1 - ease((t - z) / 0.13)))
    return o


# 박마다 문이 다 열리고 다음 박 앞에서 닫힌다. h 칸은 문이 닫힌 사이에 자리를 건너뛰어도 보이지 않는다
여닫h1 = [(끊어2[i] + 0.04, 끊어2[i + 1] - 0.30) for i in range(3)] + [(끊어2[3] + 0.04, None)]
여닫h2 = [(끊어2[i] + 0.04, 끊어2[i + 1] - 0.30) for i in range(6, 9)]
여닫x = [(끊어2[9] - 0.02, 띵2[0] + 0.10)]  # 첫 「띵」에 닫히고, 둘째 「띵」에 혼자 남은 노야로 넘어간다
여닫c = [(물음[0] + 0.12, None)]  # 두 친구가 돌아와 선 다음 열린다
h자리 = 쓴판.get('h자리', {'1': 0.1, '2': 0.75, '3': 1.5, '4': 2.2, '7': 2.7, '8': 3.1, '9': 3.4})


def 앞사람(f):
    """끝 칸에서 문 앞에 선 비토 머리(거의 움직이지 않는 공)와 몽글 정수리 — 닫힌 문이 이 둘을 덮지 않게 한다"""
    m = np.zeros((H, W), np.uint8)
    cv2.ellipse(m, (373, 1600), (124, 118), 0, 0, 360, 1, -1, cv2.LINE_AA)
    반 = np.interp(np.arange(H), [1573, 1576, 1580, 1590, 1600, 1610, 1620, 1630, 1640, 1700], [0, 18, 32, 52, 70, 84, 94, 100, 105, 125])  # 정수리 곡선(첫 프레임에서 잰 왼쪽 윤곽을 705 기준으로 접음)
    mong = (np.abs(np.arange(W)[None] - 705) < 반[:, None]).astype(np.uint8)
    return cv2.GaussianBlur(np.maximum(m, mong).astype(np.float32), (0, 0), 1.6)[..., None]


물러섬 = 0.90  # 복도를 바닥에 붙여 한 걸음 물러서 본다 — 표시창 위 벽이 넓어져 층 이름 글이 앱 위쪽 단추에 가리지 않는다


def 복도(t, src, 층, o, z, cy=1920, 앞=False, dy=0):
    # 그림 위 끝이 살짝 어두워 벽을 위로 이어 붙이면 가로 띠가 보인다 — 윗줄 밝기를 벽 가운데와 맞춘다
    줄 = cv2.GaussianBlur(src[:300, 100:980].mean(axis=1, keepdims=True).astype(np.float32), (1, 0), 0.1, None, 14)
    이득 = np.clip(줄[170:230].mean(axis=0, keepdims=True) / np.maximum(줄[:200], 1), 0.8, 1.6)
    ramp = np.clip((200 - np.arange(200, dtype=np.float32)) / 60, 0, 1)[:, None, None]
    f = src.copy()
    f[:200] *= 1 + (이득 - 1) * ramp
    if 층 in 벽색:
        f = f * (1 + 벽 * (np.array(벽색[층], np.float32) - 1))
    f = 표시창(f, 층)
    if 앞 and o < 0.999:
        a = 앞사람(src)
        f = 문얹기(f, o) * (1 - a) + f * a
    else:
        f = 문얹기(f, o)
    return zoom(f, z, 540, cy, 540, cy + dy)


# ---------- 두 친구가 돌아온다(c 앞머리) ----------
# 구운 판은 첫 프레임부터 둘이 문 앞에 서 있다. 10층에서 양옆으로 나간 둘이 3초 뒤 갑자기 서 있으면 순간이동으로 보여(첫 컷 검사 세 번),
# 닫힌 문 앞으로 카메라 쪽에서 걸어 들어와 서는 동작을 첫 프레임에서 오려 만든다. 둘이 비운 바닥은 같은 자리에서 찍은 내리는 칸 끝(x 56프레임, 아무도 없다)으로 메운다.
def 친구준비(ref, 빈):
    ref, 빈 = ref.astype(np.float32), 빈.astype(np.float32)
    f = cv2.GaussianBlur(ref, (0, 0), 1.4)
    B, G, R = f[..., 0], f[..., 1], f[..., 2]
    밝 = f.mean(2)
    바닥 = np.arange(H)[:, None] > 1640
    yy, xx = np.mgrid[0:H, 0:W]
    비토 = ((B > R - 22) | (R - G > 92) | (밝 < 78)) & (xx > 225) & (xx < 520) & 바닥
    몽글 = (R - G > 74) & (xx > 520) & (xx < 885) & 바닥
    낱 = []
    for m, 닫 in ((비토, 11), (몽글, 25)):
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (닫, 닫)))
        n_, lab, st, _ = cv2.connectedComponentsWithStats(m)
        m = (lab == 1 + st[1:, 4].argmax()).astype(np.uint8)
        선, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        m = np.zeros_like(m)
        cv2.drawContours(m, 선, -1, 1, -1)
        낱.append(m)
    머리 = np.zeros((H, W), np.uint8)
    cv2.ellipse(머리, (373, 1601), (120, 114), 0, 0, 360, 1, -1, cv2.LINE_AA)
    낱[0] = np.maximum(낱[0], 머리)
    정수리 = np.interp(np.arange(H), [1573, 1576, 1580, 1590, 1600, 1610, 1620, 1630, 1640, 1700], [0, 18, 32, 52, 70, 84, 94, 100, 105, 125])
    낱[1] = np.maximum(낱[1], ((np.abs(xx - 705) < 정수리[:, None] - 5) & (yy < 1700)).astype(np.uint8))
    둘 = np.maximum(*낱)
    # 빈 바닥 — 둘과 그 그림자 자리를 메우고 밝기를 둘레에 맞춘다
    큰 = cv2.dilate(둘, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (61, 61)))
    무게 = (1 - 큰).astype(np.float32) * 바닥 * ((yy > 1655) & (yy < 1915))
    번 = lambda z: cv2.GaussianBlur(z, (0, 0), 45)
    비 = 번(ref * 무게[..., None]) / np.maximum(번(빈 * 무게[..., None]), 1e-3)
    세기 = np.clip(번(무게) / 0.04, 0, 1)[..., None]
    통 = (ref * 무게[..., None]).sum((0, 1)) / (빈 * 무게[..., None]).sum((0, 1))
    메움 = np.clip(빈 * (비 * 세기 + 통 * (1 - 세기)), 0, 255)
    a = cv2.GaussianBlur(큰.astype(np.float32), (0, 0), 7)[..., None]
    밑 = ref * (1 - a) + 메움 * a
    막 = [cv2.GaussianBlur(cv2.erode(m, np.ones((3, 3), np.uint8)).astype(np.float32), (0, 0), 1.3) for m in 낱]
    return dict(밑=밑, 막=막, ref=ref)


def 친구들어옴(f, t, q, z):
    """이미 줄여 놓은(zoom z) 닫힌 문 앞 빈 복도 f 위에, 시각 t의 두 친구를 얹는다.
    둘 다 등을 보이니 카메라 쪽에서 문 쪽으로 걸어 들어와 선다(옆에서 들어오면 발이 미끄러져 보인다, 12-19 첫 컷 검사).
    바닥 소실선을 1250으로 두고 거리 d(1 = 문 앞 제자리)로 크기와 발 자리를 함께 정한다. 카메라 노출 3분의 1 프레임만큼 흐린다.
    줄이기 전에 얹으면 화면 밖을 거울로 잇는 zoom이 친구를 가장자리에 한 벌 더 비춘다"""
    Z = np.array([[z, 0, 540 * (1 - z)], [0, z, 1920 * (1 - z)], [0, 0, 1]], np.float64)
    N, 소실 = 10, 1250.0
    for m, 발x, 발y, 쪽, 시작 in ((q['막'][0], 373, 1900, -1, 컷['c'] - 0.02), (q['막'][1], 705, 1902, 1, 컷['c'] - 0.01)):
        합, 막 = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32)
        그늘 = np.zeros((H, W), np.float32)
        덮 = q['ref'] * m[..., None]
        for k in range(N):
            tt = t + k / (N * 3 * FPS)
            u = min(1.0, max(0.0, (tt - 시작) / 0.50))
            d = 0.36 + 0.64 * (1 - (1 - u) ** 1.5)
            배 = 1 / d
            x = 540 + (발x - 540) * 배 + 쪽 * 190 * (1 - u) ** 1.2
            y = 소실 + (발y - 소실) * 배
            if 쪽 < 0:  # 비토는 두 발로 종종걸음 — 걸음마다 몸이 좌우로 기운다
                기움, 뜀, 납 = 5.5 * np.sin(np.pi * 4 * u) * (1 - 0.5 * u), -(16 + 22 * u) * abs(np.sin(np.pi * 4 * u)), 1.0  # 마지막 걸음도 발을 떼고 옮겨 디딘다(붙인 채 밀리면 미끄러져 보인다, 12-19 직시청)
            else:  # 몽글은 발이 없어 두 번 통통 뛴다
                기움, 뜀 = 2.5 * np.sin(np.pi * 2 * u) * (1 - u), -52 * abs(np.sin(np.pi * 2 * u)) * (1 - 0.4 * u)
                납 = 1 - 0.07 * np.exp(-((u - 0.5) / 0.07) ** 2) - 0.06 * np.exp(-((tt - 시작 - 0.53) / 0.035) ** 2)
            c_, s_ = np.cos(np.radians(기움)), np.sin(np.radians(기움))
            A = np.array([[c_, -s_, x], [s_, c_, y + 뜀 * 배], [0, 0, 1]]) @ np.diag([배 * (2 - 납), 배 * 납, 1.0]) @ np.array([[1, 0, -발x], [0, 1, -발y], [0, 0, 1.0]])
            M = (Z @ A)[:2].astype(np.float32)
            합 += cv2.warpAffine(덮, M, (W, H), flags=cv2.INTER_LINEAR) / N
            막 += cv2.warpAffine(m, M, (W, H), flags=cv2.INTER_LINEAR) / N
            ox, oy = z * (x - 540) + 540, z * (y - 2 - 1920) + 1920
            g = np.zeros((H, W), np.float32)
            if oy < H + 200:
                cv2.ellipse(g, (int(round(ox)), int(round(oy))), (int((118 if 쪽 < 0 else 165) * z * 배), int(20 * z * 배)), 0, 0, 360, 1, -1, cv2.LINE_AA)
            그늘 += g * (1 + 0.45 * 뜀 / 52) / N
        f = f * (1 - 0.5 * cv2.GaussianBlur(그늘, (0, 0), 12)[..., None])
        f = f * (1 - 막[..., None]) + 합
    return f


# ---------- 꼬리(t) ----------
Tc = clip('t') if 필요('t') else None
if Tc is not None:
    cleanT = np.median(Tc[::3], axis=0).astype(np.float32)
    ta = np.array([[q[0], q[1]] for q in 원들(cleanT)]) if len(원들(cleanT)) == 10 else None
    cvT = [(float(a[0]), float(a[1]), Rv) for a in ta] if ta is not None else cv_
    print('꼬리 칸 단추 자리 차이', np.round(np.abs(np.array([q[:2] for q in cvT]) - np.array([q[:2] for q in cv_])).max(), 1))


# 꼬리가 나오는 동작 — 구운 판은 첫 프레임부터 꼬리 끝이 1번에 닿아 있어, 앞 칸(몸 앞에 감은 꼬리)에서 순간이동한 것처럼 보였다.
# 꼬리를 제 길(바닥 → 단추)을 따라 뒤로 당겨 두었다가 내보낸다. 꼬리가 비운 자리는 같은 자리에서 찍은 단추 칸(p 170프레임, 비토가 위로 떠 있다)으로 메운다.
꼬리길 = np.array([[190, 1842], [260, 1849], [330, 1849], [400, 1841], [460, 1826], [520, 1798], [566, 1762], [597, 1720], [613, 1680], [622, 1645], [640, 1612], [690, 1590]], np.float32)
꼬리숨김 = 225.0  # 흰 꼬리 끝만 몸 옆으로 나와 있는 만큼


def 꼬리준비(ref):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(ROOT / f"영상칸/받음/p_{쓴판['p']}_4k.mp4"), '-vf', f"select='eq(n,170)',scale={W}:{H}:flags=area", '-frames:v', '1',
                          '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-'], capture_output=True, check=True).stdout
    빈 = np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32)
    # 길을 2px마다 촘촘히 놓고, 둘레 화소마다 길 위 자리와 옆으로 벗어난 만큼을 잰다
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(꼬리길, axis=0).T))]
    a = np.arange(0, d[-1], 2.0)
    길 = np.stack([np.interp(a, d, 꼬리길[:, i]) for i in (0, 1)], 1)
    길 = np.stack([cv2.GaussianBlur(np.pad(길[:, i], 30, mode='reflect', reflect_type='odd').reshape(-1, 1).astype(np.float32), (1, 31), 8)[30:-30, 0] for i in (0, 1)], 1)
    방향 = np.gradient(길, axis=0)
    방향 /= np.linalg.norm(방향, axis=1, keepdims=True)
    y0, y1, x0, x1 = 1540, 1915, 150, 760
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    거 = np.stack([(xx - g[0]) ** 2 + (yy - g[1]) ** 2 for g in 길[::2]], 0).argmin(0) * 2
    옆 = (xx - 길[거, 0]) * -방향[거, 1] + (yy - 길[거, 1]) * 방향[거, 0]
    앞 = (xx - 길[거, 0]) * 방향[거, 0] + (yy - 길[거, 1]) * 방향[거, 1]
    # 꼬리 · 그림자 마스크 — 몸 밖은 빈 배경과의 차이, 몸 앞은 길에서 벗어난 폭
    칸 = (slice(y0, y1), slice(x0, x1))
    둘레 = np.zeros((H, W), bool)
    둘레[1560:1780, 690:800] = True
    둘레[1840:1900, 600:800] = True
    빈 *= ref[둘레].mean(0) / 빈[둘레].mean(0)
    차 = cv2.GaussianBlur(np.abs(ref - 빈).max(2), (0, 0), 1.5)[칸]
    차막 = np.clip((차 - 14) / 16, 0, 1)
    폭 = np.clip((44 - np.abs(옆)) / 8, 0, 1)
    오른 = np.clip((xx - 436) / 10, 0, 1)
    # 꼬리만 — 남색(파랑이 붉은색보다 셈)과 크림색(아주 밝음)으로 가르고, 단추 테두리와 문틈 같은 가는 줄은 열기로 지운다
    색 = cv2.GaussianBlur(ref, (0, 0), 1.2)[칸]
    몸통 = ((색[..., 0] > 색[..., 2] - 8) | (색[..., 0] > 102) | (색[..., 2] > 172)) & (np.abs(옆) < 46)
    몸통 = cv2.morphologyEx(몸통.astype(np.uint8), cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (13, 13)))
    몸통 = cv2.morphologyEx(몸통, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    몸통 = cv2.GaussianBlur(몸통.astype(np.float32), (0, 0), 1.6)
    막 = 폭 * (1 - 오른) + 몸통 * 오른
    지움 = cv2.GaussianBlur(cv2.dilate((차막 * 오른 * (np.abs(옆) < 90)).astype(np.float32), np.ones((15, 15))), (0, 0), 4) * 오른
    # 몸이 문에 드리운 옅은 그늘까지 맞춘다 — 꼬리와 몸을 뺀 둘레의 밝기 비를 부드럽게 번지게 해 빈 배경에 곱한다
    무게 = np.zeros((H, W), np.float32)
    무게[칸] = (1 - np.clip(cv2.dilate(차막.astype(np.float32), np.ones((9, 9))), 0, 1)) * (xx > 470)
    번 = lambda z: cv2.GaussianBlur(z, (0, 0), 22)
    비 = 번(ref * 무게[..., None]) / np.maximum(번(빈 * 무게[..., None]), 1e-3)
    세기 = np.clip(번(무게) / 0.05, 0, 1)[..., None]
    빈 = 빈 * (1 - 세기 + 비 * 세기)
    return dict(빈=빈, 길=길, 방향=방향, 거=거, 옆=옆, 앞=앞, 막=막.astype(np.float32), 지움=지움, 칸=칸, x0=x0, y0=y0)


def 꼬리내기(f, 숨김):
    """꼬리를 제 길을 따라 숨김 px만큼 뒤로 당긴 프레임"""
    if 숨김 < 0.5:
        return f
    q = 꼬리판
    칸 = q['칸']
    원 = f[칸]
    바탕 = 원 * (1 - q['지움'][..., None]) + q['빈'][칸] * q['지움'][..., None]
    n_ = len(q['길'])
    자 = q['거'] + 숨김 / 2.0
    안 = np.clip((n_ - 1 - 자) / 3, 0, 1).astype(np.float32)
    k = np.clip(자, 0, n_ - 1)
    k0 = np.floor(k).astype(int)
    k1 = np.minimum(k0 + 1, n_ - 1)
    u = (k - k0)[..., None]
    점 = q['길'][k0] * (1 - u) + q['길'][k1] * u
    방 = q['방향'][k0] * (1 - u) + q['방향'][k1] * u
    sx = (점[..., 0] - 방[..., 1] * q['옆'] + 방[..., 0] * q['앞'] - q['x0']).astype(np.float32)
    sy = (점[..., 1] + 방[..., 0] * q['옆'] + 방[..., 1] * q['앞'] - q['y0']).astype(np.float32)
    꼬 = cv2.remap(원, sx, sy, cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    m = cv2.remap(q['막'], sx, sy, cv2.INTER_LINEAR, borderValue=0) * 안 * np.clip(q['거'] / 12, 0, 1)
    # 바닥에 닿는 그림자는 새로 깐다(가져오면 카펫 무늬가 함께 미끄러진다)
    m4 = np.zeros_like(m)
    m4[16:] = m[:-16]
    그늘 = cv2.GaussianBlur(m4, (0, 0), 9) * np.clip((np.arange(m.shape[0])[:, None] + q['y0'] - 1812) / 16, 0, 1) * np.clip((np.arange(m.shape[1])[None] + q['x0'] - 440) / 12, 0, 1)
    바탕 = 바탕 * (1 - 0.5 * 그늘.astype(np.float32)[..., None])
    out = f.copy()
    out[칸] = 바탕 * (1 - m[..., None]) + np.clip(꼬, 0, 255) * m[..., None]
    return out


꼬리판 = 꼬리준비(Tc[0].astype(np.float32)) if Tc is not None else None
꼬리닿음 = 쓴판.get('꼬리닿음')  # 단추 1~10에 꼬리 끝이 닿는 프레임(눈으로 잼)
n = clip('n') if 필요('n') else None


def 그리기(t):
    name = [k for k, s in 컷순 if t >= s - 1e-6][-1]
    if name.startswith('p_'):
        f = at(P, remap(anchors1 if t < anchors3[0][0] else anchors3, t))
        f = light(f, [(i, int((t - 끊어1[i]) * FPS)) for i in range(10) if t >= 끊어1[i]], cv_, cleanP)
        if name == 'p_close':
            z = 1.62 + 0.05 * (t - 컷['p_close'])
            f = zoom(f, z, 424.0 * K15, cv_[4][1] - 30, 당긴x, H * 0.47)
        return f
    if name == 'm':
        f = at(M, remap(m_anchors, t))
        f = f * (1 - 노야막) + at(M, remap(m노야, t)) * 노야막
        for dt in 띵1:
            if 0 <= t - dt < 0.4:  # 「띵」에 벽이 아주 살짝 데워진다 — 세게 주면 조명이 튀는 실수로 읽힌다(12-19 직시청)
                f = f * (1 + np.sin(np.pi * ((t - dt) / 0.4) ** 0.6) * np.array([0.0, 0.025, 0.05], np.float32))
        return f
    if name == 'b':
        add = np.zeros((H, W), np.float32)
        for j, s in enumerate(이어1):
            if t >= s:
                add = np.maximum(add, row_mask[j] * min(1.0, (t - s) * FPS / 2 + 0.5))
        f = b_off + bd * add[..., None]
        return zoom(f, 1.0 + 0.05 * (t - 컷['b']) / (컷['h1'] - 컷['b']), W / 2, 300, W / 2 + 건물옮김, 300)
    if name in ('h1', 'h2'):
        idx = range(0, 4) if name == 'h1' else range(6, 9)
        j = max([i for i in idx if t >= 끊어2[i] - 0.22] or [idx[0]])
        층 = j + 1
        src = at(h, (h자리[str(층)] + (t - (끊어2[j] - 0.15))) * FPS)
        return 복도(t, src, 층, 열림정도(t, 여닫h1 if name == 'h1' else 여닫h2), 물러섬 if name == 'h1' else 1.34, 1920 if name == 'h1' else 1290)
    if name == 'n':
        f = at(n, remap([tuple(a) for a in 쓴판['n박']], t))
        return zoom(f, 1.0 + 0.06 * (t - 컷['n']) / (컷['h2'] - 컷['n']), W / 2, H * 0.62)
    if name == 'x':
        src = at(x, remap([tuple(a) for a in 쓴판['x박']], t))
        return 복도(t, src, 10, 열림정도(t, 여닫x), 1.0, dy=105)  # 두 친구가 화면 양옆으로 나가는 칸이라 물러서지 않고 아래로만 옮긴다
    if name == 't':
        a = [(컷['t'], 꼬리닿음[0] - (이어2[0] - 컷['t']) * FPS * 1.15)] + [(s, f_) for s, f_ in zip(이어2, 꼬리닿음)] + [(컷['c'], min(len(Tc) - 1, 꼬리닿음[9] + 12))]
        f = at(Tc, max(0, remap(a, t)))
        나감 = 컷['t'] + 0.20  # 둘레를 살피며 눈을 깜빡인 뒤 꼬리가 나와 「일」 박에 1번에 닿는다
        f = 꼬리내기(f, 꼬리숨김 * (1 - ease((t - 나감) / (이어2[0] - 0.03 - 나감))))
        f = light(f, [(i, int((t - 이어2[i]) * FPS)) for i in range(10) if t >= 이어2[i]], cvT, cleanT)
        return f
    z = 물러섬 * (1 + 0.03 * ease((t - 컷['c'] - 0.4) / 1.6))
    if t < 컷['c'] + 0.55:  # 문이 닫힌 동안 두 친구가 양옆에서 돌아와 선다
        return 친구들어옴(복도(t, 친구['밑'], 10, 0.0, z, 1920), t, 친구, z)
    src = at(c, remap([tuple(a) for a in 쓴판['c박']], t))
    return 복도(t, src, 10, 열림정도(t, 여닫c), z, 1920, 앞=True)


친구 = 친구준비(c[0], clip('x')[-1]) if 필요('c') else None


def 자리적기():
    자리 = {'컷': 컷, '끊어1': 끊어1, '띵1': 띵1, '이어1': 이어1, '끊어2': 끊어2, '띵2': 띵2, '이어2': 이어2, '물음': 물음, 'END': END,
          '단추': [[round(q[0], 1), round(q[1], 1)] for q in cv_], '단추반지름': round(Rv, 1),
          '층': [round(float(y), 1) for y in rows], '건물옮김': 건물옮김, 'p_close': {'cx': 424.0 * K15, 'cy': cv_[4][1] - 30, 'tx': 당긴x, 'ty': H * 0.47}}
    (ROOT / 'remotion/src/m116').mkdir(parents=True, exist_ok=True)
    (ROOT / 'remotion/src/m116/자리.json').write_text(json.dumps(자리, ensure_ascii=False, indent=1), encoding='utf-8', newline='\n')


if __name__ == '__main__':
    if args.자리만:
        자리적기()
        print('ok 자리.json')
        raise SystemExit
    k0, k1 = (int(round(v * FPS)) for v in (args.구간 or (0, END)))
    out = pathlib.Path(args.출력)
    out.parent.mkdir(parents=True, exist_ok=True)
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-']
    if args.소리:
        cmd += ['-ss', f'{k0 / FPS:.4f}', '-i', args.소리, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-shortest']
    cmd += ['-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
            '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', '-g', '12', '-pix_fmt', 'yuv420p', str(out)]
    pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for k in range(k0, k1):
        pr.stdin.write(np.clip(그리기(k / FPS), 0, 255).astype(np.uint8).tobytes())
    pr.stdin.close()
    assert pr.wait() == 0
    if not args.구간:
        자리적기()
    print('ok', out, (k1 - k0) / FPS)
