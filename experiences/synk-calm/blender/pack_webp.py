# 구운 젤리(bake_jelly.py)를 웹에 싣는 그림으로 묶는다: python pack_webp.py <구운 폴더> ../assets/jelly [이 글로 시작하는 것만]
#   <이름>.webp : 가로 1536(젤리 막대는 640) x 세로 512
#                 위 448줄은 몸이고 몸 밖은 가장자리 색을 번져 채운다(윤곽은 브라우저가 식으로 또렷하게 그린다). 아래 56줄은 바닥에 고인 빛이다
#   ball.webp   : 흰 구슬 네 칸(reset, focus, recover, sleep)
import sys, os, re, json
import numpy as np, cv2
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], sys.argv[2]; ONLY = sys.argv[3] if len(sys.argv) > 3 else ''
HERE = os.path.dirname(os.path.abspath(__file__))
S = json.loads(re.search(r'/\*표\*/(.*?)/\*끝\*/', open(os.path.join(HERE, '../stage/shape.mjs'), encoding='utf-8').read(), re.S).group(1))
F = S['frame']; SCENES = ['reset', 'focus', 'recover', 'sleep']
os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(7)


def read(name):
    a = cv2.imdecode(np.fromfile(os.path.join(SRC, name + '.png'), np.uint8), cv2.IMREAD_UNCHANGED).astype(np.float32) / 65535
    return a


def write(name, img, q):
    """8비트로 줄일 때 층이 지지 않게 아주 고운 잡음을 섞는다"""
    a = np.clip(img * 255 + (rng.random(img.shape) - .5) * .9, 0, 255).round().astype(np.uint8)
    ok, b = cv2.imencode('.webp', a, [cv2.IMWRITE_WEBP_QUALITY, q]); b.tofile(os.path.join(OUT, name + '.webp')); return len(b)


def spread(rgb, inside):
    """몸 밖을 가장 가까운 몸 안의 색으로 채우고, 멀어질수록 부드럽게 흐린다"""
    at = nd.distance_transform_edt(~inside, return_distances=False, return_indices=True); full = rgb[at[0], at[1]]
    soft = cv2.GaussianBlur(full, (0, 0), 6); far = np.clip(nd.distance_transform_edt(~inside) / 14, 0, 1)[..., None]
    return full * (1 - far) + soft * far


def heal(img, n=70):
    """되풀이되는 그림의 왼쪽 끝과 오른쪽 끝이 다르면 그 차이를 양쪽에 나눠 이음매를 없앤다"""
    gap = cv2.GaussianBlur(img[:, :3].mean(1, keepdims=True) - img[:, -3:].mean(1, keepdims=True), (1, 0), 0, sigmaY=3).reshape(img.shape[0], 1, 3) / 2
    k = (np.cos(np.linspace(0, np.pi, n)) * .5 + .5).astype(np.float32)[None, :, None]; out = img.copy()
    out[:, :n] -= gap * k; out[:, -n:] += gap * k[:, ::-1]; return out


def lab(c):
    c = np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)
    k = np.cbrt(c @ np.array([[.4122214708, .2119034982, .0883024619], [.5363325363, .6806995451, .2817188376], [.0514459929, .1073969566, .6299787005]]))
    return k @ np.array([[.2104542553, 1.9779984951, .0259040371], [.793617785, -2.428592205, .7827717662], [-.0040720468, .4505937099, -.808675766]])


def rgb(c):
    k = (c @ np.array([[1, 1, 1], [.3963377774, -.1055613458, -.0894841775], [.2158037573, -.0638541728, -1.291485548]])) ** 3
    c = np.clip(k @ np.array([[4.0767416621, -1.2684380046, -.0041960863], [-3.3077115913, 2.6097574011, -.7034186147], [.2309699292, -.3413193965, 1.707614701]]), 0, 1)
    return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055).astype(np.float32)


def ramp(scene):
    """그 장면의 젤리 속살이 밝기마다 띠는 빛깔. 얇은 위쪽과 옆쪽 가장자리는 빼고, 빛이 고인 밑동은 넣는다"""
    a = read('b-one-' + scene); m = a[..., 3] > .996; deep = m.copy()
    for dy, dx in ((-90, 0), (-64, 64), (-64, -64), (0, 90), (0, -90), (6, 0)): deep &= nd.shift(m, (-dy, -dx), order=0, cval=False)
    c = lab(a[..., :3][deep]); at = np.linspace(0, 1, 101)
    k = np.exp(-.5 * ((at[:, None] - np.linspace(0, 1, 201)) / .035) ** 2); i = np.clip((c[:, 0] * 200).round().astype(int), 0, 200)
    n = np.bincount(i, minlength=201); return at, np.stack([(k @ np.bincount(i, c[:, j], 201)) / np.maximum(k @ n, 1e-9) for j in (1, 2)], 1)


def pure(img, table):
    """얇은 가장자리는 빛이 얕게 지나 잿빛이 돈다. 밝기는 그대로 두고 빛깔만 같은 밝기의 속살에 맞춘다. 흰 윤기는 건드리지 않는다"""
    c = lab(img); at, tone = table; w = .8 * (1 - np.clip((c[..., :1] - .84) / .1, 0, 1))
    c[..., 1:] += (np.stack([np.interp(c[..., 0], at, tone[:, j]) for j in (0, 1)], -1) - c[..., 1:]) * w; return rgb(c)


RAMP = {s: ramp(s) for s in SCENES}
total = 0
for f in sorted(os.listdir(SRC)):
    if not f.startswith('b-' + ONLY) or f.startswith('b-ball'): continue
    n = f[2:-4]; W = (S['bar'] if n.startswith('bar') else S)['pixels']
    a = read('b-' + n); a[..., :3] = pure(a[..., :3], RAMP[n.split('-')[1]]); inside = nd.binary_erosion(a[..., 3] > .996, iterations=2, border_value=1)
    if n.startswith('run-'): inside = nd.binary_erosion(np.pad(a[..., 3] > .996, ((0, 0), (4, 4)), 'wrap'), iterations=2, border_value=1)[:, 4:-4]
    around = 'wrap' if n.startswith('run-') else 'edge'; pad = lambda m: np.pad(m, ((0, 0), (32, 32)) + ((0, 0),) * (m.ndim - 2), around)
    fit = lambda m, rows: cv2.resize(m[:, 32:-32], (W, rows), interpolation=cv2.INTER_AREA)
    body = fit(spread(pad(a[..., :3]), pad(inside)), F['rows']); glow = fit(cv2.GaussianBlur(pad(read('f-' + n)[..., :3]), (0, 0), 3), F['floorRows'])
    if n.startswith('run-'): print('이음매', abs(body[:, 0] - body[:, -1]).max().round(4), abs(glow[:, 0] - glow[:, -1]).max().round(4)); body, glow = heal(body), heal(glow)
    sheet = np.concatenate([body, np.repeat(body[-1:], F['gap'] // 2, 0), np.repeat(glow[:1], F['gap'] - F['gap'] // 2, 0), glow], 0)
    size = write(n, sheet, 97); total += size; print(f'{n:24s} {sheet.shape[1]}x{sheet.shape[0]}  {size / 1024:.0f}KB')
if ONLY: print('모두', round(total / 1024), 'KB'); sys.exit()
cells = []
for s in SCENES:
    a = read('b-ball-' + s); c = cv2.resize(spread(a[..., :3], nd.binary_erosion(a[..., 3] > .996, iterations=2)), (256, 256), interpolation=cv2.INTER_AREA)
    cells.append(1 - (1 - c) * .84)                                      # 만지는 것은 이 화면에서 가장 희다
total += write('ball', np.concatenate(cells, 1), 97)
print('모두', round(total / 1024), 'KB')
