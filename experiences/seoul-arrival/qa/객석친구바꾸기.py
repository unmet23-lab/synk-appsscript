# 커튼콜 객석의 친구 둘을 바꾼다: 마린 자리에 노야, 까몽 자리에 유주(두 친구는 2026-12-15 퇴역). 몽글은 그대로다.
#   python 객석친구바꾸기.py [--보기 <폴더>]      numpy · opencv-python · Pillow
# 들어가는 것
#   바꾸기 전 조각판과 자리표: 커밋 OLD의 arena-base · arena-seats · theater-base · theater-seats · data.mjs (git에서 꺼낸다)
#   ../art-source/객석친구/극장.webp · 공연장.webp: 그 객석 조각(아래 BOX)에 두 친구를 앉혀 새로 그린 판. 원래 그림과 반 픽셀 안쪽으로 맞추고 밝기를 맞춰 두었다
#   ../art-source/객석친구/극장_윤곽.webp · 공연장_윤곽.webp: 두 친구의 윤곽(빨강 = 노야, 초록 = 유주). 극장 판의 파랑은 노야가 의자에 드리운 그림자다
# 나오는 것
#   ../assets/img/arena-base-<해시> · arena-seats-<해시> · theater-seats-<해시>.webp, ../data.mjs의 두 자리표
#   그림 이름 끝의 해시는 그림 내용에서 나오고 자리표에 함께 적힌다. 그래서 좌표와 그림이 늘 짝이 맞고, 그림이 바뀌면 이름도 바뀐다
#   겹치는 조각끼리 그리는 차례가 바뀌면 아무것도 쓰지 않고 멈춘다
# 자리 번호(사람 차례, friends)는 바뀌지 않는다. fans.mjs의 얼굴 자리도 그대로 맞는다.
import hashlib, io, json, re, subprocess, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

OLD = '143ef6b4a6'
APP = Path(__file__).resolve().parent.parent; IMG = APP / 'assets' / 'img'; SRC = APP / 'art-source' / '객석친구'
SHOW = Path(sys.argv[sys.argv.index('--보기') + 1]) if '--보기' in sys.argv else None
BOX = {'THEATER': (40, 800, 600), 'ARENA': (100, 620, 660)}      # 다시 그린 조각의 왼쪽 위와 너비(객석 그림 좌표)
blob = lambda rel: subprocess.run(['git', 'cat-file', 'blob', f'{OLD}:experiences/seoul-arrival/{rel}'], cwd=APP, check=True, capture_output=True).stdout
pic = lambda rel, mode: np.asarray(Image.open(io.BytesIO(blob(rel))).convert(mode)).astype(np.float32)
el = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
blur = lambda a, s: cv2.GaussianBlur(a, (0, 0), s)


def tone(rgb, mask, hue, sat=1., val=1.):                       # 유주의 니트 색만 정본 쪽으로 돌린다(정본 화보는 색상 35도 안팎의 유자빛). 후드 속 어두운 얼굴과 눈은 그대로다
    hsv = cv2.cvtColor(np.clip(rgb, 0, 255).astype(np.float32) / 255, cv2.COLOR_RGB2HSV); h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]; on = mask > .5
    n, lab, st, _ = cv2.connectedComponentsWithStats(((v < .16) & on).astype(np.uint8)); face = np.zeros(on.shape, np.uint8)
    if n > 1:
        c, _ = cv2.findContours((lab == 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE); cv2.fillPoly(face, [cv2.convexHull(np.vstack(c))], 1)
    knit = on & (cv2.dilate(face, el(3)) == 0); turn = hue - float(np.median(h[knit & (s > .12) & (v > .22) & (h > 5) & (h < 75)]))
    w = blur(knit.astype(np.float32), 1.2) * np.interp(h, [0, 6, 60, 80, 360], [0, 1, 1, 0, 0])      # 응원봉의 보랏빛이 든 자리는 돌리지 않는다
    hsv = np.dstack([(h + turn * w) % 360, np.clip(s * (1 + (sat - 1) * w), 0, 1), np.clip(v * (1 + (val - 1) * w), 0, 1)]).astype(np.float32)
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2RGB) * 255
TABLE = {}
for q in blob('data.mjs').decode('utf-8').splitlines():
    for k in BOX:
        if q.startswith(f'export const {k}='): TABLE[k] = json.loads(q.split('=', 1)[1].rstrip().rstrip(';'))


OUT = {}


def keep(stem, im, **kw):                                         # 쓸 그림을 모은다. 이름 끝에 내용 해시를 붙여, 그림이 바뀌면 이름도 바뀐다
    b = io.BytesIO(); im.save(b, 'WEBP', **kw); name = f'{stem}-{hashlib.sha256(b.getvalue()).hexdigest()[:8]}'; OUT[name] = b.getvalue(); return name


def over(dst, src):                                              # 곧은 알파 두 장 겹치기(src가 위)
    sa, da = src[..., 3:] / 255, dst[..., 3:] / 255; oa = sa + da * (1 - sa)
    return np.dstack([(src[..., :3] * sa + dst[..., :3] * da * (1 - sa)) / np.maximum(oa, 1e-4), oa * 255])


class Hall:
    def __init__(h, key, base, seats):
        h.D = TABLE[key]; h.W, h.H = h.D['w'], h.D['h']; h.base = pic(base, 'RGB'); at = pic(seats, 'RGBA')
        h.items = h.D['seats'] + [h.D['rest']]; h.bottom = [s[1] + s[3] for s in h.items]; h.REST = len(h.items) - 1; h.L = []
        for x, y, w, hh, ax, ay in h.items:
            o = np.zeros((h.H, h.W, 4), np.float32); o[y:y + hh, x:x + w] = at[ay:ay + hh, ax:ax + w]; h.L.append(o)
        h.Y, h.X = np.mgrid[:h.H, :h.W].astype(np.float32); h.box = BOX[key]

    def read(h, name):                                           # 다시 그린 조각과 윤곽
        rgb = np.asarray(Image.open(SRC / f'{name}.webp').convert('RGB')).astype(np.float32); m = np.asarray(Image.open(SRC / f'{name}_윤곽.webp').convert('RGB')).astype(np.float32) / 255
        return rgb, m, rgb.shape[1] / h.box[2]

    def place(h, rgb, a, k, s=1., about=(0, 0), move=(0, 0)):    # 조각 좌표 → 객석 좌표. about을 붙박이로 s배 키우고 move만큼 옮긴다
        pre = blur(np.dstack([rgb * a[..., None], a * 255]), .42 * k / s); q = s / k; px, py = h.box[0] + about[0] / k, h.box[1] + about[1] / k
        M = np.float32([[q, 0, px + move[0] - about[0] * q + .5 * q - .5], [0, q, py + move[1] - about[1] * q + .5 * q - .5]])
        o = cv2.warpAffine(pre, M, (h.W, h.H), flags=cv2.INTER_LINEAR); al = o[..., 3:] / 255
        return np.dstack([np.where(al > 1e-3, o[..., :3] / np.maximum(al, 1e-3), 0), np.clip(o[..., 3], 0, 255)])

    def comp(h, base, on=None):                                  # 앱이 그리는 차례(자리표에서 아래 끝이 낮은 조각부터) 그대로
        o = np.dstack([base, np.full((h.H, h.W), 255, np.float32)]); rect = h.D['seats'] + [h.D['rest']]
        for j in sorted(range(len(rect)) if on is None else on, key=lambda j: rect[j][1] + rect[j][3]): o = over(o, h.L[j])
        return np.clip(o[..., :3], 0, 255)

    def box_of(h, j):
        ys, xs = np.nonzero(h.L[j][..., 3] > 5); return [int(xs.min()), int(ys.min()), int(xs.max() + 1 - xs.min()), int(ys.max() + 1 - ys.min())]

    def pack(h, stem, changed):                                  # 조각판: 바뀌지 않은 조각은 제 네모 그대로, 바뀐 조각만 새로 잰다
        rect = [h.box_of(j) if j in changed else list(h.items[j][:4]) for j in range(len(h.items))]; AW, pad = 1024, 2; x = y = sh = 0; at = {}
        for j in h.D['friends']: rect[j][3] = max(rect[j][3], h.bottom[j] - rect[j][1])                 # 앱은 아래 끝이 낮은 조각부터 그린다. 친구의 아래 끝을 지켜야 뒷사람이 친구 위로 올라오지 않는다
        for j in sorted(range(len(rect)), key=lambda j: -rect[j][3]):
            w, hh = rect[j][2:]
            if x + w > AW: x, y, sh = 0, y + sh + pad, 0
            at[j] = (x, y); x += w + pad; sh = max(sh, hh)
        out = np.zeros((y + sh, AW, 4), np.uint8)
        for j, (ax, ay) in at.items():
            X, Y, w, hh = rect[j]; out[ay:ay + hh, ax:ax + w] = np.clip(np.round(h.L[j][Y:Y + hh, X:X + w]), 0, 255)
        out[out[..., 3] == 0] = 0
        name = keep(stem, Image.fromarray(out, 'RGBA'), quality=92, alpha_quality=92, method=6)
        full = [[*rect[j], *at[j]] for j in range(len(rect))]; h.D['seats'], h.D['rest'] = full[:-1], full[-1]
        return name


# ══ 극장 ══
T = Hall('THEATER', 'assets/img/theater-base.webp', 'assets/img/theater-seats.webp'); rgb, m, k = T.read('극장')
NOYA, YUZU = 2, 8
T.L[NOYA] = over(T.place(np.zeros_like(rgb), m[..., 2], k), T.place(rgb, m[..., 0], k))
# 유주: 앞줄 여성의 머리 위로 눈이 보이게 1.3배로 키워 6픽셀 올린다. 앞 의자 등받이의 윗선(빈 극장 그림에서 잰 자리) 아래는 의자에 가린다
y = T.place(tone(rgb, m[..., 1], 34, .95, .93), m[..., 1], k, 1.3, (826, 458), (-3, -6))
line = np.interp(T.X[0], [370, 384, 387, 390, 395, 410, 436, 462, 478, 483, 486, 489, 505], [1004, 1004, 1006, 1002, 998.6, 997.2, 996.6, 997.2, 999, 1003, 1006, 1004, 1004])
y[..., 3] *= np.clip(line[None] + .6 - T.Y, 0, 1); T.L[YUZU] = y
T.L[T.REST][1000:1037, 385:434, 3] = 0                            # 옛 친구 앞 의자에 남아 있던 검은 얼룩


def mend(j, x0, x1, r, top=911, arm=None, skin=None, rim=0):    # 뒷사람 옷이 옛 친구의 귀 모양으로 파인 것을 둘레 옷감으로 메운다. top은 앞 의자의 윗선
    L = T.L[j]; a = L[..., 3] / 255; y0, y1 = 876, top + 8; pad = cv2.copyMakeBorder((a > .5).astype(np.uint8), 0, 60, 60, 60, cv2.BORDER_CONSTANT)
    body = pad[:, 60:60 + T.W]; body[top - 2:top + 50] = np.maximum(body[top - 2:top + 50], (body[top - 30:top - 8].max(0) > 0)[None])
    hole = cv2.morphologyEx(pad, cv2.MORPH_CLOSE, el(r))[:T.H, 60:60 + T.W] > 0
    if arm is not None: hole |= cv2.fillPoly(np.zeros((T.H, T.W), np.uint8), [np.int32(arm)], 1) > 0      # 파이면서 사라진 팔의 바깥선(반대쪽 어깨를 뒤집은 선)
    keep = (T.X >= x0) & (T.X < x1) & (T.Y >= y0) & (T.Y < top); hole &= (a < .97) & keep; no = (a < .97) | hole
    if rim:                                                      # 구멍 둘레에 남은 옛 귀의 어두운 테도 걷는다. 걷은 자리 밑에는 옷감을 두어 픽셀 더 깔아 의자가 비치지 않게 한다
        ring = (cv2.dilate(hole.astype(np.uint8), el(rim)) > 0) & keep & (a > .5) & (T.Y >= 885); no |= cv2.dilate(ring.astype(np.uint8), el(1)) > 0
        L[..., 3] *= 1 - blur(ring.astype(np.float32), .6) * ring; hole |= ring | ((cv2.dilate(ring.astype(np.uint8), el(3)) > 0) & (a > .5))
    if skin: no |= (T.X >= skin[0]) & (T.X < skin[1]) & (T.Y >= skin[2]) & (T.Y < skin[3])                  # 목의 살색이 옷으로 흘러내리지 않게 본보기에서 뺀다
    c = (slice(y0 - 30, y1 + 10), slice(x0 - 30, x1 + 30)); src = np.clip(L[c][..., :3], 0, 255).astype(np.uint8)
    f = cv2.inpaint(src, no[c].astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32); n = blur(np.random.default_rng(7).normal(0, 1, f.shape[:2]).astype(np.float32), .8)
    if arm is not None: f *= np.interp(T.X[c], [x1 - 14, x1], [1, .72])[..., None]                           # 팔 바깥쪽은 빛이 빠진다
    full = L[..., :3].copy(); full[c] = f + (n / n.std() * 1.6)[..., None]; ha = blur(hole.astype(np.float32), .7) * ((T.X >= x0) & (T.X < x1)); ha[top:] = 0; ha[top - 1] *= .5
    T.L[j] = over(np.dstack([full, ha * 255]), L)


mend(23, 334, 378, 20, skin=(340, 368, 840, 889), rim=4); mend(19, 430, 469, 16, arm=[(430, 880), (461, 880), (464, 884), (466, 890), (467, 898), (468, 911), (430, 911)])
T.D.update(base='theater-base', atlas=T.pack('theater-seats', {NOYA, YUZU, 19, 23}))

# ══ 콘서트장 ══
A = Hall('ARENA', 'assets/img/arena-base.webp', 'assets/img/arena-seats.webp'); rgb, m, k = A.read('공연장'); W, H, X, Y = A.W, A.H, A.X, A.Y
NOYA, YUZU = 5, 9; FR = (NOYA, YUZU)
bake = A.place(rgb, np.ones(rgb.shape[:2], np.float32), k)[..., :3]; inside = (X >= 102) & (X < 758) & (Y >= 622) & (Y < 1058)
shape = {NOYA: A.place(rgb, m[..., 0], k)[..., 3] / 255, YUZU: A.place(rgb, m[..., 1], k)[..., 3] / 255}
STICK = {NOYA: (215.3, 837., 24.3, 22.6), YUZU: (620.2, 720.2, 16.3, 15.4)}      # 응원봉 공의 가운데, 반지름, 꺼진 그림에서의 반지름(검은 테는 빼고)
CLEAR = {NOYA: np.hypot(X - 322, Y - 731) < 27, YUZU: np.zeros((H, W), bool)}      # 노야의 귀 끝에 걸리던 뒷사람의 응원봉. 다시 그린 판처럼 비운다
new, add, oldA = {}, {}, {j: A.L[j][..., 3] / 255 for j in FR}
near = lambda mask, r: cv2.dilate(mask.astype(np.uint8), el(r)) > 0
ball = {j: np.hypot(X - STICK[j][0], Y - STICK[j][1]) / STICK[j][2] for j in FR}                        # 공의 가운데에서 잰 거리(반지름 = 1)
glow = lambda r: np.interp(r, [0, .97, 1.06, 1.2, 1.35, 1.6, 2., 2.4], [0, .9, .5, .26, .17, .12, .05, 0])
for j in FR:                                                     # 친구 조각: 몸과 응원봉, 응원봉 둘레로 번지는 빛(세기는 옛 조각에서 쟀다). 둘레 사람은 담지 않는다
    g = glow(ball[j])
    new[j] = over(np.dstack([np.broadcast_to(np.float32([66, 56, 118]), (H, W, 3)), g * 255]), np.dstack([bake, shape[j] * 255])).astype(np.float32)
# 두 친구와 응원봉 빛을 걷은 판. 이웃 조각은 이 판에서만 가져온다. 친구의 테두리 빛이 이웃에 묻으면 친구가 아직 안 앉은 자리에 윤곽선이 남는다
# 공에서 먼 곳은 번진 빛만 빼서 뒷사람의 얼굴과 옷 결을 살리고, 친구와 공에 바짝 붙은 곳만 둘레 색으로 메운다
mark = near((shape[NOYA] > .02) | (shape[YUZU] > .02), 3) | (ball[NOYA] < 1.28) | (ball[YUZU] < 1.28); grain = blur(np.random.default_rng(11).normal(0, 1, (H, W)).astype(np.float32), .8)
plate = bake.copy()
for j in FR:                                                     # 실제로 푸르게 물든 만큼만 뺀다(더 빼면 검은 옷이 누렇게 뜬다)
    tint = blur(np.clip((plate[..., 2] - plate[..., :2].max(2) - 2) / 52, 0, 1), 2); g = (np.minimum(glow(ball[j]), tint) * (ball[j] > 1.06))[..., None]
    plate = np.clip((plate - np.float32([66, 56, 118]) * g) / (1 - g), 0, 255)
plate = cv2.inpaint(np.clip(plate, 0, 255).astype(np.uint8), mark.astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32) + (grain / grain.std() * 1.2 * mark)[..., None]
order = sorted(range(len(A.items)), key=lambda j: A.bottom[j]); plain = [j for j in order if j not in FR]
now = np.dstack([A.base, np.full((H, W), 255, np.float32)])
for j in plain: now = over(now, A.L[j])
for i, band in ((NOYA, 11), (YUZU, 15)):                          # 새로 드러난 자리: 걷은 판의 관객을 가장 가까운 뒷사람 조각에 이어 붙인다
    front, back, owner = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32), np.full((H, W), -1, np.int32)
    behind = [j for j in plain if j == A.REST or A.bottom[j] < A.bottom[i]]
    for j in plain:
        a = A.L[j][..., 3] / 255
        if j in behind: back = np.maximum(back, a); owner[a > .5] = j
        else: front = np.maximum(front, a)
    want = near(oldA[i] > .3, band) | CLEAR[i]                   # 옛 친구의 테두리 빛과 날개 끝이 이웃 조각에 묻어 있어 둘레까지 새로 덮는다
    body = shape[i] > .5; din = cv2.distanceTransform((body | (front > .5)).astype(np.uint8), cv2.DIST_L2, 5)
    under = np.where(body, np.clip((3.2 - din) / 1.5, 0, 1), np.clip((4.5 - din) / 2, 0, 1))             # 친구와 앞사람의 가장자리 밑으로 두어 픽셀만 들어간다
    region = want & (under > 0) & inside & (Y < A.bottom[i] - 1)
    known = (back > .985) & ~want & ~mark & (front < .02) & inside & near(region, 14); kf = known.astype(np.float32); d = (now[..., :3] - plate) * kf[..., None]
    num, den = sum(blur(d, s) / s for s in (4, 10, 22)), sum(blur(kf, s) / s for s in (4, 10, 22))      # 둘레에서 잰 색 차이를 안으로 번지게 해 맞춘다
    dist = cv2.distanceTransform((~known).astype(np.uint8), cv2.DIST_L2, 5)
    fill = np.clip(plate + np.clip(num / np.maximum(den, 1e-4)[..., None], -14, 14) * np.exp(-dist / 18)[..., None], 0, 255)
    lab = np.where(front > .5, -1, owner); who = np.full((H, W), -1, np.int32)
    for seed, part in (((lab >= 0) & ~near(oldA[i] > .3, 3), Y < A.bottom[A.REST] - 6), ((lab >= 0) & (lab != A.REST) & ~near(oldA[i] > .3, 3), Y >= A.bottom[A.REST] - 6)):
        _, idx = cv2.distanceTransformWithLabels((~seed).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)      # 먼 줄 조각은 아래로 늘이지 않는다
        t = np.full(idx.max() + 1, -1, np.int32); t[idx[seed]] = lab[seed]; who = np.where(part, t[idx], who)
    edge = np.clip(cv2.distanceTransform(want.astype(np.uint8), cv2.DIST_L2, 5) / 4, 0, 1)
    for j in behind: A.L[j][..., 3] *= np.where(body, under, 1)  # 친구가 앉을 자리는 비워 둔다. 친구가 안 앉았으면 꺼진 윤곽이 그대로 보인다
    put = {}
    for j in np.unique(who[region]):
        if j >= 0: put[j] = (region & (who == j)) * under * np.where((A.L[j][..., 3] > 250) & (oldA[i] < .02), edge, 1)
    for j, a in put.items():
        for q in behind:
            if q != j: A.L[q][..., 3] *= 1 - a                    # 옛 친구의 빛이 묻은 조각이 새 조각 위에 남지 않게
        f = np.dstack([fill, a * 255]).astype(np.float32); add[j] = over(add[j], f) if j in add else f

# 꺼진 객석: 옛 윤곽을 지우고 새 윤곽을 어둡게 그린다(켜짐과 꺼짐의 밝기 관계, 위쪽 가장자리에 앉는 빛은 원래 그림에서 쟀다)
dark = A.base.copy(); rng = np.random.default_rng(5); soft = blur(bake, .8)
for i in FR:
    a = shape[i]; R = cv2.dilate(((oldA[i] > .02) | (a > .02) | CLEAR[i]).astype(np.uint8), el(4)).astype(np.float32); cx, cy, r0, rb = STICK[i]
    front = np.max([A.L[j][..., 3] / 255 for j in plain if j != A.REST and A.bottom[j] > A.bottom[i]], 0)
    stay = np.maximum(np.clip(front * 1.6, 0, 1), np.clip((rb - np.hypot(X - cx, Y - cy)) / 1.2 + .5, 0, 1))
    din = cv2.distanceTransform((a > .5).astype(np.uint8), cv2.DIST_L2, 5); g = blur(a, 3.2); gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1); up = gy / np.maximum(np.hypot(gx, gy), 1e-4)
    tex = bake.mean(2); tex = np.clip(1 + (tex - blur(tex, 3)) / 16, .35, 1.8); rim = np.interp(din, [0, .8, 2.5, 4, 6, 8, 11], [0, .55, 1, .62, .3, .12, 0]) * np.clip(.12 + 1.05 * up, 0, 1) * tex * np.clip((np.hypot(X - cx, Y - cy) - r0) / 3, 0, 1)      # 공에는 원래 그림의 빛이 있다
    body = np.float32([5.4, 6.4, 8.8]) + soft * .024 + rim[..., None] * (np.float32([27, 31, 41]) if i == NOYA else np.float32([27, 25, 29])) * .95
    img = (np.float32([5.8, 6.7, 8.6]) + soft * np.float32([.020, .022, .020])) * (1 - a[..., None]) + body * a[..., None] + blur(rng.normal(0, 1, (H, W, 1)).astype(np.float32), .7)[..., None] * .7
    w = (blur(R, 1.6) * (1 - stay))[..., None]; dark = dark * (1 - w) + img * w
for j, f in add.items(): A.L[j] = over(A.L[j], f)
for j in FR: A.L[j] = new[j]; A.L[j][A.L[j][..., 3] < 2] = 0
dark = np.clip(np.round(dark), 0, 255).astype(np.uint8)
A.D.update(base=keep('arena-base', Image.fromarray(dark), quality=94, method=6), atlas=A.pack('arena-seats', {*FR, *[j for j in add if j != A.REST]}))

# ══ 점검: 겹치는 조각끼리 그리는 차례가 바뀌었으면 아무것도 쓰지 않고 멈춘다 ══
bad = {}
for hall, key in ((T, 'THEATER'), (A, 'ARENA')):
    b = [s[1] + s[3] for s in hall.D['seats'] + [hall.D['rest']]]; on = [q[..., 3] > 20 for q in hall.L]; n = len(b)
    turned = [(i, j) for i in range(n) for j in range(n) if hall.bottom[i] < hall.bottom[j] and b[i] >= b[j] and (on[i] & on[j]).any()]
    print(key, '조각', n, '겹치는데 차례가 바뀐 짝', turned, {f: hall.D[f2] + (f' {round(len(OUT[hall.D[f2]]) / 1024)}KB' if hall.D[f2] in OUT else ' 그대로') for f, f2 in (('바탕', 'base'), ('조각', 'atlas'))})
    if turned: bad[key] = turned
if bad: sys.exit(f'그리는 차례가 바뀐 짝이 있어 그림과 자리표를 쓰지 않았다: {bad}')

# ══ 쓰기: 그림, 이 원고가 전에 낸 판 정리, 자리표 ══
for name, data in OUT.items(): (IMG / f'{name}.webp').write_bytes(data)
for q in IMG.glob('*.webp'):                                      # 이 원고가 전에 낸 판(이름 끝이 번호나 해시)만 지운다. 원래 그림(theater-base 등)은 건드리지 않는다
    if re.fullmatch(r'(arena-base|arena-seats|theater-seats)-([0-9a-f]{8}|\d+)', q.stem) and q.stem not in OUT: q.unlink(); print('지움', q.name)
p = APP / 'data.mjs'; raw = p.read_bytes().decode('utf-8'); nl = '\r\n' if '\r\n' in raw else '\n'; rows = raw.replace('\r\n', '\n').split('\n')
for key, hall in (('THEATER', T), ('ARENA', A)):
    n = next(i for i, q in enumerate(rows) if q.startswith(f'export const {key}=')); rows[n] = f'export const {key}=' + json.dumps(hall.D, separators=(',', ':')) + ';'
p.write_bytes(nl.join(rows).encode('utf-8'))
if SHOW:                                                          # 다 앉은 판, 친구만 안 앉은 판(둘레에 친구의 빛이 묻었으면 여기서 윤곽선이 보인다), 친구만 앉은 판
    SHOW.mkdir(parents=True, exist_ok=True)
    for name, hall, base in (('극장', T, T.base), ('공연장', A, dark.astype(np.float32))):
        every = range(len(hall.items))
        for tail, on in (('다앉음', None), ('친구만빔', [j for j in every if j not in hall.D['friends']]), ('친구만앉음', hall.D['friends'])): Image.fromarray(hall.comp(base, on).astype(np.uint8)).save(SHOW / f'{name}_{tail}.png')
