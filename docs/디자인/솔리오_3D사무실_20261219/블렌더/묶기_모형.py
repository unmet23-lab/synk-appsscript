"""작은 모형 사무실의 친구 그림을 투명 영상으로 묶는다.

python 묶기_모형.py <구운 폴더> <나갈 폴더> --그늘 <표.npz> [--옷 walnut] [--배 1.0] [--일꾼 5] [친구 또는 친구/몸짓 …]

구운 폴더에는 office.py의 loop가 낸 <친구>/crop.json과 <친구>/<몸짓>/NNN.png가 있다.
나가는 것은 <친구>_<몸짓>.webm과 첫 장 .webp이고, --옷을 주면 <친구>_<몸짓>.<옷>.webm이 된다.
--그늘에는 그 옷과 짝이 되는 방의 표를 준다. 굽기.sh shade로 만든다.

장마다 하는 일 다섯:
0. 방의 무늬 지우기: 그림자만 있는 자리에는 구운 방의 몰딩, 책, 타일 선이 옅게 찍힌다. 다른 방 위에 얹으면 화병 위에 책의 줄이 비친다.
   얇고 옅은 무늬만 펴고, 또렷한 그림자의 끝과 발밑의 진한 그늘과 몸은 그대로 둔다.
1. 칸 끝 잇기: 친구가 가린 옅은 그늘은 방 멀리까지 번진다. 칸에서 잘리면 네모가 보이므로, 칸 끝에 남은 그늘을 안쪽까지 매끈하게 이은
   면(막)을 투과율로 나눠 없앤다. 몸의 색과 진한 그림자는 그대로고 칸 끝은 0이 된다. 끝의 값은 앞뒤 장과 섞어 깜빡이지 않게 한다.
2. 그림자를 화면의 밝기로 바꾸기: 블렌더의 투명도는 빛이 준 만큼이다. 밝은 방에서는 빛이 반으로 줄어도 화면은 두 할이 채 안 되게 어두워질 뿐이라,
   그대로 얹으면 친구의 그림자만 방의 다른 그림자보다 몇 배 진하고 잿빛으로 뜬다. 표를 보고 그늘과 반쯤 비치는 털끝의 값을 다시 셈한다(settle).
3. 잔 떨림 가라앉히기: 앞뒤 두 장씩, 비슷한 점끼리만 섞는다. 움직이는 점은 그대로 둔다.
4. 빈 자리에 몸의 색 번지기: 영상은 색을 두 점씩 묶어 담는다. 투명한 자리가 검으면 몸의 가장자리가 거뭇해지므로 가까운 색을 채운다.
"""
import glob, json, os, subprocess, sys, time
from concurrent.futures import ProcessPoolExecutor
import cv2
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

FPS = 24
val_crf = lambda: os.environ.get('CRF', '24')      # 30이면 솔리오의 검은 면에 옅은 얼룩이 보인다
BOX = {'solio': (1784, 984, 2600, 1616)}      # 옷마다 칸이 다르면 갈아입힐 때 자리가 어긋난다. 모자의 그림자까지 담는 가장 넓은 칸에 맞추고, 좁게 구운 것은 투명한 자리로 채운다


def guided(v, r, e):
    """값의 차이가 e보다 작은 자리만 고르게 편다(또렷한 끝은 남는다)"""
    m = lambda u: cv2.blur(u, (2 * r + 1, 2 * r + 1), borderType=cv2.BORDER_REPLICATE)
    mv = m(v)
    s = np.maximum(m(v * v) - mv * mv, 0)
    a = s / (s + e * e)
    return m(a) * v + m(mv * (1 - a))


def wipe(a, thin=21, lo=0.05, hi=0.12, grow=3):
    """a: 곧은 알파의 RGBA(0~1). 그림자만 있는 자리에서 방의 옅은 무늬를 지운 알파를 돌려준다"""
    T, body = 1 - a[..., 3], (((a[..., :3] * a[..., 3:]).max(2) > 0.012) | (a[..., 3] > 0.985)).astype(np.float32)      # 저녁의 솔리오는 그림자만큼 까맣다. 완전히 가린 자리는 몸이다
    big = cv2.dilate(body, np.ones((2 * grow + 1, 2 * grow + 1), np.uint8))
    keep, v, on = cv2.GaussianBlur(big, (0, 0), 1.5), T, big > 0
    if on.any() and not on.all():                            # 몸의 자리는 가장 가까운 그늘의 값으로 채워 둔다. 발밑의 진한 그늘이 옅어지지 않는다
        iy, ix = ndimage.distance_transform_edt(on, return_distances=False, return_indices=True)
        v = np.where(on, cv2.GaussianBlur(T[iy, ix], (0, 0), 4), T).astype(np.float32)
    med = cv2.medianBlur((v * 255).round().clip(0, 255).astype(np.uint8), thin).astype(np.float32) / 255
    k = np.clip((np.abs(v - med) - lo) / (hi - lo), 0, 1)    # 얇아도 진한 것(펜, 끈의 그림자)은 남긴다
    k = k * k * (3 - 2 * k)
    S = guided(guided(med * (1 - k) + v * k, 11, 0.03), 11, 0.03)
    return 1 - (T * keep + S * (1 - keep))


def smooth1(v, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2)
    return np.convolve(np.pad(v, 3 * r, mode='edge'), k / k.sum(), mode='valid')


def edges(A, band=6, r=14):
    """칸의 네 끝에 남은 그늘(위, 아래, 왼, 오른)"""
    return [smooth1(v, r) for v in (A[:band].mean(0), A[-band:].mean(0), A[:, :band].mean(1), A[:, -band:].mean(1))]


def membrane(top, bottom, left, right):
    """네 끝의 값을 안쪽까지 가장 매끈하게 이은 면(라플라스 방정식의 해). 작은 격자에서 풀고 키운다"""
    h, w = len(left), len(top)
    gy, gx = max(8, round(h / 12)), max(8, round(w / 12))
    f = lambda v, m: np.interp(np.linspace(0, len(v) - 1, m), np.arange(len(v)), v)
    t, b, l, r = f(top, gx), f(bottom, gx), f(left, gy), f(right, gy)
    y, x = np.linspace(0, 1, gy)[:, None], np.linspace(0, 1, gx)[None, :]
    u = ((1 - y) * t[None] + y * b[None] + (1 - x) * l[:, None] + x * r[:, None]
         - (1 - y) * ((1 - x) * t[0] + x * t[-1]) - y * ((1 - x) * b[0] + x * b[-1]))
    u[0], u[-1], u[:, 0], u[:, -1] = t, b, l, r
    for _ in range(600):
        u[1:-1, 1:-1] = 0.25 * (u[:-2, 1:-1] + u[2:, 1:-1] + u[1:-1, :-2] + u[1:-1, 2:])
    return np.asarray(Image.fromarray(u.astype(np.float32), 'F').resize((w, h), Image.BICUBIC))


def clean(a, H, feather=14):
    """a: 곧은 알파의 RGBA(0~1). 곱해 둔 색(premultiplied)과 알파를 돌려준다"""
    A = a[..., 3]
    N = np.clip(1 - (1 - A) / np.maximum(0.2, 1 - H), 0, 1)
    h, w = N.shape
    y, x = np.minimum(np.arange(h), np.arange(h)[::-1]), np.minimum(np.arange(w), np.arange(w)[::-1])
    f = np.clip(np.minimum(y[:, None], x[None, :]) / feather, 0, 1)
    f = f * f * (3 - 2 * f)
    return np.dstack([np.minimum(a[..., :3] * A[..., None], N[..., None]) * f[..., None], N * f])


class Shade:
    """그늘표.py가 낸 표에서 이 칸의 값. 블렌더의 투명도는 빛이 준 만큼이라, 그대로 얹으면 그림자만 방의 다른 그림자보다 몇 배 진하다.
    방에 함께 세워 구웠을 때의 화면 밝기가 나오도록 그림자의 투명도와 털끝처럼 반쯤 비치는 점의 색을 다시 셈한다"""

    def __init__(self, path, box):
        z = np.load(path)
        k = 3840 // z['base'].shape[1]
        x0, y0, x1, y1 = box
        y, x = (np.mgrid[y0:y1, x0:x1].astype(np.float32) + 0.5) / k - 0.5
        pull = lambda v: cv2.remap(v.astype(np.float32), x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        self.up = z['curve']
        self.down = np.interp(np.minimum(np.arange(256), 254.5) / 255, self.up, 2 ** (np.arange(4096) * 22 / 4096 - 14) - 2.0 ** -14).astype(np.float32)
        base = z['base'].astype(np.float32) / 255
        w = (base + 0.02) * np.array([0.2126, 0.7152, 0.0722], np.float32)      # 그림자에 색을 섞으면 다른 방에 얹었을 때 마루보다 밝게 뜬다. 눈에 보이는 밝기만 맞춘다
        r = [(r.astype(np.float32) / 255 * w).sum(2) / w.sum(2) for r in z['ratio']]
        soft = lambda v: cv2.GaussianBlur(cv2.medianBlur((v * 255).round().astype(np.uint8), 11).astype(np.float32) / 255, (0, 0), 1)
        self.ratio = np.stack([pull(soft(v)) for v in r])        # 몰딩과 책, 마루 틈의 잔무늬는 편다. 남겨 두면 다른 방에 얹을 때 그림자에 비친다

    def show(self, x):
        """밝기를 화면의 값으로"""
        return self.up[((np.log2(np.maximum(x, 0) + 2.0 ** -14) + 14) * (4096 / 22)).astype(np.int32).clip(0, 4095)]

    def dim(self, s):
        """빛이 s만큼 줄면 방이 화면에서 몇 배가 되는지"""
        n = len(self.ratio) - 1
        t = np.clip(s, 0, 1) * n
        lo = np.minimum(t.astype(np.int32), n - 1)
        at = lambda i: np.take_along_axis(self.ratio, i[None], 0)[0]
        return at(lo) * (1 - (t - lo)) + at(lo + 1) * (t - lo)


def settle(raw, A, H, S, feather=14):
    """clean과 같은 일을 화면의 밝기로 한다. raw: 구운 그대로의 RGBA(0~255), A: 무늬를 지운 알파, S: Shade"""
    bright = lambda v: v @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    A = np.clip(A, 0, 1)
    X = S.down[raw[..., :3]] * A[..., None]                  # 몸이 보탠 밝기(가린 만큼 곱해져 있다)
    N = np.clip(1 - (1 - A) / np.maximum(0.2, 1 - H), 0, 1)
    on = cv2.dilate((((raw[..., :3].max(2) / 255) * A > 0.012) | (A > 0.985)).astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    near = lambda m, v: v[tuple(ndimage.distance_transform_edt(m, return_distances=False, return_indices=True))]
    s, c = N, np.zeros_like(N)                               # 이 점의 그늘, 몸이 가린 몫
    if on.any() and not on.all():
        s = np.where(on, np.minimum(cv2.GaussianBlur(near(on, N), (0, 0), 4), N), N)
        c = np.where(on, 1 - (1 - N) / np.maximum(1 - s, 1e-3), 0)
        core = cv2.erode(((A > 0.985) & (raw[..., :3].max(2) > 3)).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        if core.any():                                       # 그늘의 끝이 몸 곁을 지나면 그늘을 몸으로 잘못 본다. 몸의 색이 비친 만큼만 몸으로 친다
            x, f = bright(X), cv2.GaussianBlur(near(~core, bright(X)), (0, 0), 3) + 1e-4
            k = np.minimum(1, 4 * f * A / np.maximum(x, 1e-6))      # 거의 투명한 점의 색은 믿지 않는다. 몸보다 훨씬 밝으면 튄 점이다
            X, x = X * k[..., None], x * k
            c = np.where(on, np.clip(c, x / (2.5 * f), x / (0.4 * f)), 0)
        c = np.clip(c, 0, 1)
        s = np.where(on, np.clip(1 - (1 - N) / np.maximum(1 - c, 1e-3), 0, 1), s)
    # 털끝은 제 색을 가린 만큼만 얹는다. 비치는 방의 밝기까지 셈해 맞추면 그 방에서는 똑같지만, 다른 방에 얹을 때 몸 둘레에 밝은 실선이 뜬다
    P = np.where(on[..., None], c[..., None] * S.show(X / np.maximum(c, 1e-3)[..., None]), 0)
    P = np.where((A > 0.995)[..., None], raw[..., :3] / 255, P)      # 몸의 안쪽은 구운 색 그대로
    a = np.where(A > 0.995, 1, 1 - (1 - c) * S.dim(s))
    h, w = a.shape
    y, x = np.minimum(np.arange(h), np.arange(h)[::-1]), np.minimum(np.arange(w), np.arange(w)[::-1])
    e = np.clip(np.minimum(y[:, None], x[None, :]) / feather, 0, 1)
    e = e * e * (3 - 2 * e)
    return (np.dstack([np.clip(P, 0, a[..., None]), a]) * e[..., None]).astype(np.float32)


def calm(fr, i, q=2.6 / 255):
    n, now = len(fr), fr[i]
    acc, w = now.copy(), np.ones(now.shape[:2] + (1,), np.float32)
    for k in (-2, -1, 1, 2):
        o = fr[(i + k) % n]
        d = ((o - now) ** 2).mean(2, keepdims=True)
        g = np.exp(-d / (2 * q * q)) * (1 - abs(k) * 0.2)
        acc += o * g
        w += g
    return acc / w


def bleed(p):
    """곱해 둔 색을 곧은 색으로 풀고, 투명한 자리에는 가까운 색을 번지게 한다"""
    A = p[..., 3:]
    rgb = np.where(A > 1 / 255, p[..., :3] / np.maximum(A, 1e-4), 0)
    small = Image.fromarray((np.dstack([p[..., :3], p[..., 3]]) * 255).clip(0, 255).astype(np.uint8), 'RGBA').filter(ImageFilter.GaussianBlur(5))
    s = np.asarray(small, np.float32) / 255
    near = s[..., :3] / np.maximum(s[..., 3:], 1e-3)
    k = np.clip(A * 255 / 6, 0, 1)                           # 거의 투명한 점의 색은 믿지 않는다
    return np.dstack([np.clip(rgb * k + near * (1 - k), 0, 1), A])


def one(job):
    src, out, c, pose, wear, scale, tab = job
    t0 = time.time()
    fs = sorted(glob.glob(f'{src}/{c}/{pose}/*.png'))
    x0, y0, x1, y1 = json.load(open(f'{src}/{c}/crop.json'))['crop']
    raw = []
    for f in fs:
        a = np.asarray(Image.open(f).convert('RGBA'))
        miss = (y1 - y0) - a.shape[0]                        # 블렌더가 칸을 자를 때 끝 자리 반올림으로 맨 윗줄이 하나 빠지는 친구가 있다
        assert miss in (0, 1) and a.shape[1] == x1 - x0, (c, pose, a.shape, (x1 - x0, y1 - y0))
        raw.append(np.concatenate([a[:1], a]) if miss else a)
    n = len(raw)
    A = [wipe(a.astype(np.float32) / 255) for a in raw]
    E = [edges(a) for a in A]
    k = np.exp(-0.5 * (np.arange(-4, 5) / 2.0) ** 2)
    k /= k.sum()
    S = Shade(tab, (x0, y0, x1, y1))
    fr = []
    for i in range(n):
        e = [sum(k[j + 4] * E[(i + j) % n][s] for j in range(-4, 5)) for s in range(4)]
        H = membrane(*e)
        fr.append(settle(raw[i], A[i], H, S))
    rim = max(float(np.abs(f[r, :, 3]).max()) for f in fr for r in (0, -1))      # 구운 칸의 끝에서 잰다. 칸을 넓힌 뒤에는 늘 0이다
    if c in BOX:
        X0, Y0, X1, Y1 = BOX[c]
        assert X0 <= x0 and Y0 <= y0 and X1 >= x1 and Y1 >= y1, (c, x0, y0, x1, y1)
        fr = [np.pad(f, ((y0 - Y0, Y1 - y1), (x0 - X0, X1 - x1), (0, 0))) for f in fr]
        x0, y0, x1, y1 = BOX[c]
    W, H = round((x1 - x0) * scale / 2) * 2, round((y1 - y0) * scale / 2) * 2
    name = f"{out}/{c}_{pose}{'.' + wear if wear else ''}"
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                          '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuva420p', '-c:v', 'libvpx-vp9', '-crf', val_crf(), '-b:v', '0', '-g', '240',
                          '-auto-alt-ref', '0', '-row-mt', '1', '-threads', '4', '-deadline', 'good', '-cpu-used', '1',
                          '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-f', 'webm', name + '.webm.part'], stdin=subprocess.PIPE)
    for i in range(n):
        im = Image.fromarray((bleed(calm(fr, i)) * 255).round().clip(0, 255).astype(np.uint8), 'RGBA')
        if (W, H) != im.size:
            im = im.resize((W, H), Image.LANCZOS)
        p.stdin.write(im.tobytes())
        if i == 0:
            im.save(name + '.webp', quality=90, method=6)
    p.stdin.close()
    if p.wait():
        raise OSError(f'영상 묶기 실패 {name}')
    os.replace(name + '.webm.part', name + '.webm')           # 끝까지 묶은 것만 제 이름을 갖는다
    return f'{c}_{pose} {n}장 {W}x{H} {os.path.getsize(name + ".webm") // 1024}KB 끝의 알파 {rim * 255:.1f} {time.time() - t0:.0f}초'


if __name__ == '__main__':
    A = sys.argv[1:]
    val = lambda k, d: A[A.index(k) + 1] if k in A else d
    wear, scale, n = val('--옷', ''), float(val('--배', '1')), int(val('--일꾼', '5'))
    skip = {i + 1 for i, a in enumerate(A) if a.startswith('--')}
    rest = [a for i, a in enumerate(A) if not a.startswith('--') and i not in skip]
    if not val('--그늘', ''):
        sys.exit('--그늘 <표.npz>가 없다. 표 없이 묶으면 친구의 그림자만 방의 그림자보다 몇 배 진해진다. 표는 굽기.sh shade로 만든다')
    src, out, who = rest[0], rest[1], rest[2:]
    os.makedirs(out, exist_ok=True)
    jobs = []
    for d in sorted(glob.glob(src + '/*/*/')):
        c, pose = d.replace('\\', '/').rstrip('/').split('/')[-2:]
        if glob.glob(d + '*.png') and (not who or c in who or f'{c}/{pose}' in who):
            jobs.append((src, out, c, pose, wear, scale, val('--그늘', None)))
    with ProcessPoolExecutor(n) as ex:
        for r in ex.map(one, jobs):
            print(r, flush=True)
