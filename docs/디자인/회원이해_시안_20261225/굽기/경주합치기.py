# 경주.py가 구운 조각을 화면에 놓을 그림으로 합친다. 젖은 길에 비친 모습은 깊을수록 세로로 번지고 옅어진다.
#   python -X utf8 굽기/경주합치기.py <구운 폴더> <나갈 폴더> [차,등,길,표지]
# 화면.css의 1미터(--m)와 맞춘 자리다. 차: 폭 4.3, 위 1.42 아래 1.60. 신호등: 폭 2.4, 위 5.2 아래 5.6. 길: 폭 11.5, 위 6.9 아래 5.0
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d

SRC, OUT = sys.argv[1:3]; WHAT = (sys.argv[3] if len(sys.argv) > 3 else '차,등,길,표지').split(','); PX = 124.4 * 1.6


def load(name, flip=False):
    a = np.asarray(Image.open(f'{SRC}/{name}.png').convert('RGBA')).astype(np.float32) / 255; a = a[::-1] if flip else a; return np.dstack([a[..., :3] * a[..., 3:], a[..., 3]])  # 알파를 곱한 채로 다룬다


def place(size, a, top, up):
    """세로 위치 top미터(그림의 윗변)가 판의 위 up미터 자리에 오게 얹는다"""
    o = np.zeros((*size, 4), np.float32); y = round((up - top) * PX); x = (size[1] - a.shape[1]) // 2; y0, y1 = max(0, y), min(size[0], y + a.shape[0]); o[y0:y1, x:x + a.shape[1]] = a[y0 - y:y1 - y]; return o


def wet(a, up, near, far, fade, strong):
    """바닥(up미터 아래)에서 멀어질수록 세로로 더 번지고 옅어지는 비침"""
    h = a.shape[0]; d = np.clip(np.arange(h) / PX - up, 0, None); steps = np.linspace(0, 1, 7); want = np.clip(d / 2.4, 0, 1); layers = [gaussian_filter1d(gaussian_filter1d(a, near + (far - near) * s, axis=0), 1.2 + (near + (far - near) * s) * .28, axis=1) for s in steps]
    o = np.zeros_like(a)
    for i in range(6): t = np.clip(want * 6 - i, 0, 1); m = ((want * 6 >= i) & (want * 6 < i + 1)) if i < 5 else (want * 6 >= 5); o[m] = (layers[i] * (1 - t)[:, None, None] + layers[i + 1] * t[:, None, None])[m]
    return o * (strong * np.exp(-d / fade))[:, None, None]


def over(top, under): return top + under * (1 - top[..., 3:])
def save(name, a, q=86): c = np.where(a[..., 3:] > 1e-4, a[..., :3] / np.maximum(a[..., 3:], 1e-4), 0); im = Image.fromarray((np.clip(np.dstack([c, a[..., 3]]), 0, 1) * 255 + .5).astype(np.uint8)); im.save(f'{OUT}/{name}.webp', quality=q, method=6, alpha_quality=88); print(name, im.size)


H, W, UP = round(3.02 * PX), round(4.3 * PX), 1.42
yy, xx = np.mgrid[0:H, 0:W]; X, V = (xx / PX - 2.15), (UP - yy / PX)
shade = .74 * np.exp(-((X / 1.62) ** 6)) * np.exp(-(((V + .0) / .16) ** 2)) + .5 * np.exp(-((X / 1.9) ** 4)) * np.exp(-(((V + .05) / .42) ** 2)); under = np.dstack([np.zeros((H, W, 3)), np.clip(shade, 0, .92)]).astype(np.float32)  # 차 밑의 그늘
for n, to in (('흰', '차-흰'), ('꿀', '차-꿀')) if '차' in WHAT else ():
    body = place((H, W), load(f'차-{n}'), .52 + .875, UP); back = wet(place((H, W), load(f'차-{n}-비침', True), -.40 + .875, UP), UP, 2.2, 26, .95, .62); save(to, over(body, over(under, back)))

H, W, UP = round(10.8 * PX), round(2.4 * PX), 5.2
yy, xx = np.mgrid[0:H, 0:W]; soft = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1)); room = soft((1 - np.abs(xx / PX - 1.2) / 1.2) * 2.4) * soft(yy / PX / .62)  # 빛 번짐이 그림 가장자리에서 네모나게 잘리지 않게 푼다
for n, to, hue in (('red', '등-빨강', (1., .10, .05)), ('green', '등-초록', (.05, .95, .34))) if '등' in WHAT else ():
    body = place((H, W), load(f'등-{n}'), 2.75 + 2.45, UP); raw = place((H, W), load(f'등-{n}-비침', True), -1.55 + 2.45, UP); back = wet(raw, UP - .6, 5, 54, 2.3, .55)
    if hue is not None:
        def bloom(a, sy, sx, k): m = np.clip(a[..., :3].max(-1) - .62, 0, 1) * (np.abs(a[..., :3] - np.array(hue)).sum(-1) < 1.1); g = gaussian_filter(m, (sy, sx)); return np.clip(g * k, 0, 1)
        halo = bloom(body, 34, 34, 1.7) * .72 + bloom(body, 88, 88, 3.4) * .72; streak = bloom(raw, 130, 17, 3.2) * .85 + bloom(raw, 60, 60, 1.6) * .3; c = np.array(hue, np.float32)
        halo, streak = halo * room, streak * room; glow = np.clip(halo + streak, 0, .92)[..., None]; light = np.dstack([c * glow, glow]).astype(np.float32); front = np.clip(halo * .34, 0, .5)[..., None]; back = over(light, back); body = over(np.dstack([c * front, front]).astype(np.float32) * (1 - body[..., 3:] * .4), body)
    save(to, over(body, back), 84)

for n, to in (('bukchon', '길-북촌'), ('mmca', '길-현대미술관'), ('palace', '길-경복궁'), ('garden', '길-창경궁'), ('hangang', '길-한강')) if '길' in WHAT else ():
    im = Image.open(f'{SRC}/{n}.png').convert('RGB'); im.save(f'{OUT}/{to}.webp', quality=80, method=6); print(to, im.size)
    a = np.pad(np.asarray(im).astype(np.float32), ((0, 0), (160, 160), (0, 0)), 'reflect'); a = gaussian_filter1d(a, 34, axis=1)[:, 160:-160]; Image.fromarray(a.astype(np.uint8)).resize((954, 987), Image.LANCZOS).save(f'{OUT}/{to}-흐름.webp', quality=62, method=6)  # 달릴 때 옆으로 흐르는 모습

# 홈 칸의 표지. 접혀 있어도 차가 보이게 차를 그림 한가운데 높이에 둔다
if '표지' in WHAT:
    m = 124.4; o = Image.open(f'{OUT}/길-한강.webp').convert('RGBA').crop((round(2.6 * m), round(3.75 * m), round(8.2 * m), round(9.35 * m))); c = Image.open(f'{OUT}/차-꿀.webp').convert('RGBA').resize((round(4.3 * m), round(3.02 * m)), Image.LANCZOS); o.alpha_composite(c, (round(1.5 * m), round((6.9 - 3.75 - 1.42) * m))); o.convert('RGB').save(f'{OUT}/경주.webp', quality=84, method=6); print('경주', o.size)
