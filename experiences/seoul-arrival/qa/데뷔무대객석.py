# 내 길의 목표 사진 「데뷔 무대」에서 무대 너머에 세우는 실사 객석 판을 만든다. 원천은 커튼콜 객석 그림 하나다.
# 이 사진을 구운 때(커밋 OLD)의 객석 그림과 자리표를 git에서 꺼내 쓴다. 객석 친구를 바꾼 뒤(객석친구바꾸기.py)에도 같은 사진이 다시 나오게 묶어 둔다.
#   python 데뷔무대객석.py <나갈 npy>      이어서 데뷔무대짓기.py가 이 판을 무대 너머에 세워 굽는다
# 나오는 판은 선형 빛이고 앞이 위 줄이다. 판의 한 칸은 나가는 사진(941 너비)의 한 칸이며, 무대에 선 눈높이가 HZ줄에 온다.
import io, json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

APP = Path(__file__).resolve().parent.parent
IMG = APP / 'assets' / 'img'
OUT, BLUR, GAIN, BOW = sys.argv[1], 3.6, 3.2, .42
lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def resize(a, w, h):
    return np.stack([np.asarray(Image.fromarray(a[..., c]).resize((w, h), Image.LANCZOS)) for c in range(a.shape[2])], 2)


# 객석을 사람으로 가득 채운다. 마스코트가 앉은 자리(friends)는 비우고 다른 관객을 뒤집어 앉힌다
OLD = '143ef6b4a6'
blob = lambda rel: subprocess.run(['git', 'cat-file', 'blob', f'{OLD}:experiences/seoul-arrival/{rel}'], cwd=APP, check=True, capture_output=True).stdout
line = next(q for q in blob('data.mjs').decode('utf-8').splitlines() if q.startswith('export const ARENA='))
J = json.loads(line[len('export const ARENA='):].rstrip().rstrip(';'))
base = Image.open(io.BytesIO(blob('assets/img/arena-base.webp'))).convert('RGB')
at = Image.open(io.BytesIO(blob('assets/img/arena-seats.webp'))).convert('RGBA')
for s in sorted([s for i, s in enumerate(J['seats'] + [J['rest']]) if i not in J['friends']], key=lambda s: s[1] + s[3]):
    X, Y, w, h, ax, ay = s[:6]
    p = at.crop((ax, ay, ax + w, ay + h)); base.paste(p, (X, Y), p)
full = base.copy()


def seat(sx0, sy0, sx1, sy1, dx, dy, scale=1., f=18):
    """다른 자리의 관객을 뒤집어 빈 자리에 앉힌다"""
    q = full.crop((sx0, sy0, sx1, sy1)); q = q.resize((round(q.width * scale), round(q.height * scale)), Image.LANCZOS).transpose(Image.FLIP_LEFT_RIGHT)
    m = np.ones((q.height, q.width), np.float32); r = np.linspace(0, 1, f)
    m[:, :f] *= r; m[:, -f:] *= r[::-1]; m[:f] *= r[:, None]
    base.paste(q, (dx, dy), Image.fromarray((m * 255).astype(np.uint8)))


seat(352, 640, 462, 830, 462, 640, 1.04)
seat(686, 648, 800, 762, 552, 650, 1.0)
seat(512, 776, 668, 960, 182, 730, 1.22)
A = np.asarray(base, np.float32) / 255

W, H, HZ, sa = 1260, 1300, 800, 1.27


def lay(P, a, x0, y0):
    Y0, Y1 = max(0, y0), min(H, y0 + a.shape[0]); X0, X1 = max(0, x0), min(W, x0 + a.shape[1])
    P[Y0:Y1, X0:X1] = np.maximum(P[Y0:Y1, X0:X1], a[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0])
P = np.zeros((H, W, 3), np.float32)
low = lin(A[:1010]); L0 = low.max(2, keepdims=True)
lamp = sm(.10, .34, L0) * sm(-.03, .03, low[..., 2:3] - low[..., 0:1])      # 불빛인 몫(살빛은 붉은 쪽이라 빠진다)
COOL = np.array([.60, .58, .82], np.float32)


def cool(x):                                           # 불빛이 아닌 몫은 공연장 빛(연보라 그늘)에 맞춰 식힌다
    k = sm(.06, .22, x.max(2, keepdims=True)); return x * COOL * (1 - k) + x * np.array([.86, .78, 1.12], np.float32) * k
face = (low * .34 + low.mean(2, keepdims=True) * np.array([.60, .54, .88], np.float32) * .66) * .46
face *= (1 - .80 * sm(738, 800, np.arange(1010)))[:, None, None]      # 맨 앞줄은 무대 그늘에 든다
low = face * (1 - lamp) + low * lamp
low = np.clip(resize(low.astype(np.float32), round(941 * sa), round(1010 * sa)), 0, None)
x0 = (W - low.shape[1]) // 2
# 좌우로 모자라는 몫은 뒤집은 조각으로 잇는다(바닥 반사와 화면 끝에서만 보인다)
pad = max(0, x0) + 2
low = np.concatenate([low[:, :pad][:, ::-1], low, low[:, -pad:][:, ::-1]], 1)
lay(P, low, x0 - pad, HZ - round(612 * sa))
# 맨 위층: 같은 그림의 위층을 뒤집어 조금 크게, 한 칸 위에 하나 더 올린다
up = cool(lin(A[446:540]))[:, ::-1]; su = sa * 1.16
up = np.clip(resize(up.astype(np.float32), round(941 * su), round(94 * su)), 0, None)
e = sm(0, .22, np.linspace(0, 1, up.shape[0])) * sm(0, .18, np.linspace(1, 0, up.shape[0]))
lay(P, up * e[:, None, None] * .85, (W - up.shape[1]) // 2 + 34, HZ - 345)
# 그보다 더 먼 층은 옅게 한 줄 더
up2 = cool(lin(A[540:612])); s2 = sa * 1.10
up2 = np.clip(resize(up2.astype(np.float32), round(941 * s2), round(72 * s2)), 0, None)
e = sm(0, .22, np.linspace(0, 1, up2.shape[0])) * sm(0, .18, np.linspace(1, 0, up2.shape[0]))
lay(P, up2 * e[:, None, None] * .5, (W - up2.shape[1]) // 2 - 58, HZ - 462)

# 눈높이 위의 층은 가운데가 가장 멀고 양옆이 가깝다. 그래서 옆으로 갈수록 높고 크게 보이게 휜다(곧은 띠로 두면 오려 세운 판처럼 보인다)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
bow = 1 + BOW * ((xx - W * .47) / (W / 2)) ** 2
row = np.where(yy < HZ, HZ - (HZ - yy) / bow, yy)
r0 = np.clip(np.floor(row).astype(int), 0, H - 2); f_ = np.clip(row - r0, 0, 1)[..., None]
cols = np.arange(W)[None].repeat(H, 0)
P = P[r0, cols] * (1 - f_) + P[r0 + 1, cols] * f_

# 사진에서 흰색으로 잘린 불빛의 세기를 되살린다. 세진 몫은 연보라로
L = P.max(2, keepdims=True); g = GAIN
hot = sm(.24, .92, L)
P = P * (1 - .55 * hot) + P.mean(2, keepdims=True) * g * hot * np.array([.74, .50, 1.30], np.float32)
small = sm(HZ + 40, HZ - 20, np.arange(H).astype(np.float32))[:, None, None]      # 먼 층의 작은 불빛은 번지면 흐려지니 조금 더 세게
P *= 1 + 1.1 * small


def disc(r):
    n = int(np.ceil(r)) + 2; y, x = np.mgrid[-n:n + 1, -n:n + 1]; d = np.hypot(x, y)
    k = np.clip(r + .5 - d, 0, 1) * (.86 + .14 * np.clip(d / max(r, 1e-3), 0, 1) ** 3); return k / k.sum()


def conv(p, k):
    n = k.shape[0] // 2; q = np.pad(p, ((n, n), (n, n), (0, 0)), mode='edge'); h, w = q.shape[:2]
    K = np.fft.rfft2(np.roll(np.pad(k, ((0, h - k.shape[0]), (0, w - k.shape[1]))), (-n, -n), (0, 1)))
    return np.stack([np.fft.irfft2(np.fft.rfft2(q[..., c]) * K, s=(h, w)) for c in range(3)], 2)[n:-n, n:-n]
lampP = P * sm(.5, 2.2, P.max(2, keepdims=True))
P = np.clip(conv(P, disc(BLUR)), 0, None)      # 초점이 앞 마이크에 맞은 만큼의 번짐


def gauss(p, s_):
    n = int(s_ * 4) + 2; q = np.pad(p, ((n, n), (n, n), (0, 0)), mode='edge'); h, w = q.shape[:2]
    k = np.exp(-2 * (np.pi * s_) ** 2 * (np.fft.fftfreq(h)[:, None] ** 2 + np.fft.rfftfreq(w)[None] ** 2))
    return np.clip(np.stack([np.fft.irfft2(np.fft.rfft2(q[..., c]) * k, s=(h, w)) for c in range(3)], 2)[n:-n, n:-n], 0, None)
hal = gauss(lampP, 11).mean(2, keepdims=True) * .30 + gauss(lampP, 34).mean(2, keepdims=True) * .34 + gauss(lampP, 120).mean(2, keepdims=True) * .42      # 안개에 번진 응원봉 빛
P = P + hal * np.array([.62, .36, 1.5], np.float32)
np.save(OUT, P.astype(np.float32))
print('객석 판', P.shape, round(float(P.max()), 2))
