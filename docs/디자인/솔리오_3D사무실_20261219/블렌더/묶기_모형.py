"""작은 모형 사무실의 친구 그림을 투명 영상으로 묶는다.

python 묶기_모형.py <구운 폴더> <나갈 폴더> [--옷 walnut] [--배 1.0] [--일꾼 5] [친구 또는 친구/몸짓 …]

구운 폴더에는 office.py의 loop가 낸 <친구>/crop.json과 <친구>/<몸짓>/NNN.png가 있다.
나가는 것은 <친구>_<몸짓>.webm과 첫 장 .webp이고, --옷을 주면 <친구>_<몸짓>.<옷>.webm이 된다.

장마다 하는 일 넷:
0. 방의 무늬 지우기: 그림자만 있는 자리에는 구운 방의 몰딩, 책, 타일 선이 옅게 찍힌다. 다른 방 위에 얹으면 화병 위에 책의 줄이 비친다.
   얇고 옅은 무늬만 펴고, 또렷한 그림자의 끝과 발밑의 진한 그늘과 몸은 그대로 둔다.
1. 칸 끝 잇기: 친구가 가린 옅은 그늘은 방 멀리까지 번진다. 칸에서 잘리면 네모가 보이므로, 칸 끝에 남은 그늘을 안쪽까지 매끈하게 이은
   면(막)을 투과율로 나눠 없앤다. 몸의 색과 진한 그림자는 그대로고 칸 끝은 0이 된다. 끝의 값은 앞뒤 장과 섞어 깜빡이지 않게 한다.
2. 잔 떨림 가라앉히기: 앞뒤 두 장씩, 비슷한 점끼리만 섞는다. 움직이는 점은 그대로 둔다.
3. 빈 자리에 몸의 색 번지기: 영상은 색을 두 점씩 묶어 담는다. 투명한 자리가 검으면 몸의 가장자리가 거뭇해지므로 가까운 색을 채운다.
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
    src, out, c, pose, wear, scale = job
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
    fr = []
    for i in range(n):
        e = [sum(k[j + 4] * E[(i + j) % n][s] for j in range(-4, 5)) for s in range(4)]
        fr.append(clean(np.dstack([raw[i][..., :3].astype(np.float32) / 255, A[i]]), membrane(*e)).astype(np.float32))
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
    src, out, who = rest[0], rest[1], rest[2:]
    os.makedirs(out, exist_ok=True)
    jobs = []
    for d in sorted(glob.glob(src + '/*/*/')):
        c, pose = d.replace('\\', '/').rstrip('/').split('/')[-2:]
        if glob.glob(d + '*.png') and (not who or c in who or f'{c}/{pose}' in who):
            jobs.append((src, out, c, pose, wear, scale))
    with ProcessPoolExecutor(n) as ex:
        for r in ex.map(one, jobs):
            print(r, flush=True)
