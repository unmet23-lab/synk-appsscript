"""구운 장면을 시안 화면이 쓰는 모양으로 묶는다.

python 묶기.py <구운 폴더> <나갈 폴더> [친구 …]      친구마다 영상과 가림막(친구끼리 나눠 동시에 돌려도 된다)
python 묶기.py <구운 폴더> <나갈 폴더> --얼굴         옆 칸 얼굴 그림만 다시 만든다
python 묶기.py <구운 폴더> <나갈 폴더> --마무리       친구끼리 겹친 가림막을 가르고 바탕, 쟁반, 카드, 얼굴 그림을 만든다

친구마다 「없는 판(none.png)」과 모든 자세의 차이로 가림막을 하나 만들고, 자세마다 되풀이 영상 하나와 첫 장 그림 하나를 만든다.
친구가 닿지 않는 자리는 바탕 그림으로 되돌려, 바탕과 영상의 이음새와 배경의 잔 떨림을 없앤다.
흰 모루처럼 벽과 색이 닮은 친구는 차이만으로 오리면 몸에 구멍이 나므로, 장마다 따로 구운 실루엣(<자세>_a)을 함께 쓴다.
앞에 앉은 친구가 뒤 친구의 몸이나 그림자와 겹치는 자리(OVER)에서는 영상에 투명도를 함께 넣어 제 몸만 남긴다. 가림막 하나로만 가르면
비토가 뛰어오를 자리가 늘 비어 있어, 가만히 있을 때 몽글의 치맛단이나 옆 친구의 그림자가 둥글게 파여 보인다.
"""
import json, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
META = json.load(open(SRC + '/meta.json'))
WHO = [a for a in sys.argv[3:] if a[0] != '-'] or list(META['friends'])
LAST = '--마무리' in sys.argv
FPS = 24
HALF = ('sleep',)                      # 12장으로 구운 자세는 사이 장을 섞어 24장으로 편다
FIRST = {('solio', 'work'): 28}         # 되풀이의 첫 장으로 삼을 장. 굴러다니는 솔리오는 다른 자세와 자리가 맞는 장에서 시작해야 바뀔 때 공이 둘로 겹쳐 보이지 않는다
# 앞 친구: {뒤 친구: 어느 만큼 바꾼 자리(255 가운데)부터 비켜 줄지}. 비토는 뛸 때 몽글의 몸을, 솔리오는 모루의 이젤을 가리고, 모루와 노야는 옆 친구의 긴 그림자 위에 앉는다
# 뒤 친구를 먼저 묶어 두어야 한다: 몽글, 유주 → 비토, 모루 → 노야 → 솔리오
OVER = {'bito': {'mongle': 46}, 'moru': {'yuzu': 20}, 'noya': {'moru': 10}, 'solio': {'moru': 10, 'noya': 10}}
DARK = ('noya', 'solio')                       # 짙은 친구는 오린 선에 밝은 바닥이 묻으면 실선처럼 보이니 넓히지 않고 오리고, 제 그림자는 검은 막으로 겹친다
os.makedirs(OUT, exist_ok=True)
load = lambda p: np.asarray(Image.open(p).convert('RGB'), np.float32)
plate = load(SRC + '/plate.png')


def snug(a, c):
    """블렌더가 칸을 자를 때 끝 자리 반올림으로 맨 윗줄이 하나 빠지는 친구가 있다. 그 줄을 되채워 칸의 크기를 맞춘다"""
    x0, y0, x1, y1 = META['friends'][c]['crop']
    miss = (y1 - y0) - a.shape[0]
    assert miss in (0, 1) and a.shape[1] == x1 - x0, (c, a.shape)
    return np.concatenate([a[:1], a]) if miss else a


def blur(a, r):
    return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def side_wall(h=800, w=640):
    """바탕의 오른쪽을 잇는다. edge.webp는 같은 카메라로 이어 구운 방(office.py edge, 바탕 폭의 4분의 1), wall.webp는 그보다도 넓은 창을 채울 벽과 바닥이다.
    wall은 이어 구운 방의 맨 끝 줄을 옆으로 늘이고, 멀수록 세로로 풀어 초점이 흐려진 벽처럼 보인다"""
    more = load(SRC + '/edge.png')
    lap = more.shape[1] - plate.shape[1] // 4
    print('이어 구운 방과 바탕이 겹친 자리의 차이', round(float(np.abs(more[:, :lap] - plate[:, -lap:]).mean()), 2))
    Image.fromarray(more[:, lap:].astype(np.uint8)).save(OUT + '/edge.webp', quality=88, method=6)
    col = more[:, -6:].mean(1, keepdims=True).astype(np.uint8)
    col = np.asarray(Image.fromarray(col).resize((1, h), Image.LANCZOS), np.float32).reshape(h, 3)
    out = np.zeros((h, w, 3), np.float32)
    for x in range(w):
        t = x / (w - 1); s = 46 * min(1, t * 2.2) ** 1.3; c = col
        if s >= .3:
            r = int(s * 3) + 1; k = np.exp(-np.arange(-r, r + 1) ** 2 / (2 * s * s)); k /= k.sum()
            p = np.pad(col, ((r, r), (0, 0)), mode='edge')
            c = np.stack([np.convolve(p[:, i], k, 'valid') for i in range(3)], 1)
        out[:, x] = c * (1 - .10 * t)
    out += np.random.default_rng(7).normal(0, .5, (h, w))[..., None]
    Image.fromarray(out.clip(0, 255).astype(np.uint8)).save(OUT + '/wall.webp', quality=96, method=6)


# 칸은 오른쪽으로 긴 그림자까지 담아 넓다. 다가갔을 때 또렷하게 둘 자리는 제 책상과 소품이 끝나는 곳(점)까지다
OWN = {'moru': 2392, 'noya': 3120, 'solio': 2848}
# 뒤 친구의 몸이나 소품 바로 앞에 있어, 다가갔을 때 앱이 흐림 위로 올리는 친구(solio-office-room3d.mjs의 LIFT). 제 자리를 비우지 않고 뒤를 고르게 흐린다.
# 비워 두면 뛰어오를 자리만큼 뒤 친구의 치맛단이나 이젤 다리 한 조각이 또렷하게 남는다
LIFT = ('bito', 'solio')
BARE = {'bito': (1090, 1170), 'solio': (1150, 1230)}          # 방 그림에서 이 높이 위로는 제 몸만 남긴다(아래 값까지 서서히). 그림자는 그 아래 러그에만 진다. 위에 바닥이 함께 담기면 흐린 뒤쪽에 또렷한 바닥 조각이 남는다


def near(c, body, others, w=800):
    """다가갔을 때 흐릴 자리(near_친구.webp의 투명도). 구울 때 잰 깊이(depth.npz)에서 그 친구와 앞뒤로 먼 자리일수록 짙다.
    같은 깊이에 나란히 앉은 옆 자리도 물러나게 제 칸 밖을 함께 더한다. 깊이는 친구 없는 방에서 재므로 다른 친구들의 몸은 따로 받아
    통째로 고르게 흐리고(한쪽 눈만 흐려지지 않게), 그 친구가 움직이는 자리는 늘 또렷하게 비운다.
    오른쪽에 이어 구운 방(바탕 폭의 4분의 1)까지 한 장에 담아, 노야에게 다가갔을 때 서랍장이 이음매에서 갈라져 보이지 않는다"""
    D = np.load(SRC + '/depth.npz')
    y, at = D['y'], float(D[c])
    h = round(w * plate.shape[0] / plate.shape[1])
    fit = lambda a: np.pad(np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).resize((w, h), Image.BILINEAR), np.float32) / 255, ((0, 0), (0, w // 4)), mode='edge')
    step = lambda a, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((a - lo) / (hi - lo), 0, 1))
    far = fit(np.maximum(step(y - at, 0.45, 1.45), step(at - y, 0.85, 1.75)))      # 앞쪽에는 그 친구의 책상이 있어 더 멀리까지 또렷하다
    x0, x1 = META['friends'][c]['crop'][0] / plate.shape[1], OWN.get(c, META['friends'][c]['crop'][2]) / plate.shape[1]
    W = w + w // 4
    xx = (np.mgrid[0:h, 0:W][1] + 0.5) / w
    a = np.maximum(far, step(np.maximum(x0 - xx, xx - x1), -0.03, 0.07))
    grow = lambda m, r: np.asarray(Image.fromarray((fit(m) > 0.4).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(r)), np.float32) / 255
    a = np.maximum(a, grow(others, 9))
    a = blur(a * (1 - grow(body, 13)), 4)
    out = np.zeros((h, W, 4), np.uint8)
    out[..., 3] = np.clip(a * 255, 0, 255).astype(np.uint8)
    Image.fromarray(out).save(f'{OUT}/near_{c}.webp', quality=80, alpha_quality=80, method=6)


# 옆 칸 얼굴은 방 안의 친구를 그대로 잘라 쓴다. 번호는 정본 표정(1 기본, 2 기쁨, 3 놀람, 4 졸림, 5 몰두): (자세, 장, 왼쪽, 위, 한 변)
FACE = {
    'mongle': {1: ('idle', 0, 178, 185, 400), 2: ('joy', 11, 180, 100, 400), 3: ('alert', 0, 172, 185, 400), 4: ('sleep', 24, 156, 246, 400), 5: ('work', 36, 178, 185, 400)},
    'yuzu': {1: ('idle', 0, 165, 115, 400), 2: ('joy', 13, 160, 52, 430), 3: ('alert', 24, 158, 66, 415), 4: ('sleep', 24, 190, 140, 400), 5: ('work', 24, 165, 130, 400)},
    'moru': {1: ('idle', 0, 170, 118, 400), 2: ('joy', 11, 195, 78, 400), 3: ('alert', 24, 170, 112, 400), 4: ('sleep', 24, 175, 128, 400), 5: ('work', 24, 160, 125, 400)},
    'noya': {1: ('idle', 0, 146, 165, 360), 2: ('joy', 24, 142, 155, 360), 3: ('alert', 24, 148, 160, 360), 4: ('sleep', 24, 40, 420, 340), 5: ('work', 18, 144, 165, 360)},
    'bito': {1: ('idle', 0, 320, 165, 400), 2: ('joy', 6, 310, 140, 410), 3: ('alert', 24, 318, 162, 400), 4: ('sleep', 24, 318, 180, 400), 5: ('work', 6, 302, 180, 400)},
    'solio': {1: ('idle', 0, 208, 199, 450), 2: ('joy', 12, 208, 163, 450), 3: ('alert', 24, 208, 199, 450), 4: ('sleep', 24, 208, 270, 450), 5: ('work', 66, 188, 195, 450)},
}


def faces():
    """옆 칸 얼굴. 방 안의 친구를 그대로 자르고, 뒤에 낀 화분과 책상은 초점을 멀리 흐려 친구만 남긴다"""
    for c, F in FACE.items():
        cx, cy, _, _ = META['friends'][c]['crop']
        for n, (pose, at, x, y, s) in F.items():
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'{OUT}/{c}_{pose}.webm',
                            '-vf', f"select='eq(n,{at})',scale=in_color_matrix=bt709:in_range=tv,format=rgb24",
                            '-frames:v', '1', '-fps_mode', 'passthrough', '-c:v', 'png', f'{OUT}/_face.png'], check=True)
            f = Image.open(f'{OUT}/_face.png').convert('RGB')
            base = Image.fromarray(plate[cy:cy + f.height, cx:cx + f.width].astype(np.uint8))
            d = np.abs(np.asarray(f.filter(ImageFilter.GaussianBlur(1.5)), np.float32) - np.asarray(base.filter(ImageFilter.GaussianBlur(1.5)), np.float32)).max(2)
            m = Image.fromarray((np.clip((d - 16) / 12, 0, 1) * 255).astype(np.uint8))
            m = m.filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.MaxFilter(21)).filter(ImageFilter.MinFilter(21)).filter(ImageFilter.GaussianBlur(1.6))
            s_ = shape_of(f'{SRC}/{c}/{pose}_a/{at // 2 if pose in HALF else at:03d}.png', c)
            if s_ is not None:                             # 따로 구운 실루엣이 있으면 그것만 쓴다. 차이로 오리면 흰 털과 유리에 얼룩이 지고 잎 사이에 뒤 책이 낀다
                m = Image.fromarray((np.clip(s_, 0, 1) * 255).astype(np.uint8))
            far = base.filter(ImageFilter.GaussianBlur(34))
            Image.composite(f, far, m).crop((x, y, x + s, y + s)).resize((224, 224), Image.LANCZOS).save(f'{OUT}/face_{c}_{n}.webp', quality=88, method=6)
    os.remove(f'{OUT}/_face.png')


def alpha_of(fr, none):
    """친구와 그림자가 바꾼 자리(0~1). 멀리 번진 옅은 반사빛(255 가운데 5 안팎)은 서서히 바탕으로 넘긴다"""
    d = np.abs(fr - none).max(2)
    d = np.asarray(Image.fromarray(np.clip(d * 8, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4)), np.float32) / 8
    a = Image.fromarray((np.clip((d - 4.5) / 9, 0, 1) * 255).astype(np.uint8))
    # 크림색 꼬리처럼 바닥과 색이 닮은 자리에 구멍이 나지 않게 메운다(넓힌 뒤 되좁힌다)
    small = a.resize((a.width // 4, a.height // 4), Image.BILINEAR)
    small = small.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.MinFilter(11))
    a = np.maximum(np.asarray(a, np.float32), np.asarray(small.resize(a.size, Image.BICUBIC), np.float32)) / 255
    return blur(np.clip(a * 1.15, 0, 1), 3)


def shade(f, none):
    """친구가 빈 방을 어둡게 한 만큼(0~1). 뒤 친구의 그림자 위에 겹쳐도 곱한 듯 자연스럽다"""
    lum = lambda a: np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert('L').filter(ImageFilter.GaussianBlur(3)), np.float32)
    return np.clip(1.05 - 1.05 * lum(f) / np.maximum(lum(none), 1) - .04, 0, .7)


def shape_of(path, c, wide=3):
    """따로 구운 실루엣(0~1). 없는 친구는 None. 가장자리 털까지 담게 한 점 넓힌다"""
    if not os.path.exists(path):
        return None
    s = Image.fromarray(snug(np.asarray(Image.open(path).getchannel('A')), c))
    return blur(np.asarray(s.filter(ImageFilter.MaxFilter(wide)), np.float32) / 255, 1) if wide > 1 else np.asarray(s, np.float32) / 255


# 창가 빛에 옅게 뜬 어두운 친구를 정본 화보의 깊이로 되돌린다: (어두운 곳 배율, 밝은 곳 배율, 채도)
DEEP = {}


def deepen(c, f, none):
    if c not in DEEP:
        return f
    lo, hi, sat = DEEP[c]
    lum = f @ np.array([.299, .587, .114], np.float32)
    w = np.clip((f[..., 2] - f[..., 0] - 3) / 16, 0, 1) * np.clip((np.abs(f - none).max(2) - 22) / 30, 0, 1)
    w = blur(w, 1.2)[..., None]
    k = (lo + (hi - lo) * np.clip((lum - 40) / 170, 0, 1))[..., None]
    g = lum[..., None] + (f - lum[..., None]) * sat
    return f * (1 - w) + np.clip(g * k, 0, 255) * w


def calm(fr, i):
    """앞뒤 두 장씩 비슷한 점끼리만 섞어 털과 벽의 잔 떨림을 가라앉힌다(움직이는 점은 그대로 둔다)"""
    n, acc, w = len(fr), fr[i].copy(), np.ones(fr[i].shape[:2] + (1,), np.float32)
    for k in (-2, -1, 1, 2):
        o = fr[(i + k) % n]
        d = ((o - fr[i]) ** 2).mean(2, keepdims=True)
        q = np.exp(-d / (2 * 2.6 ** 2)) * (1 - abs(k) * 0.2)
        acc += o * q
        w += q
    return acc / w


def bare(c):
    lo, hi = BARE.get(c, (-2, -1))
    return np.repeat(np.clip((hi - np.arange(plate.shape[0], dtype=np.float32)) / (hi - lo), 0, 1)[:, None], plate.shape[1], 1)


def behind(c):
    """뒤 친구의 몸이나 그림자가 오는 자리(방 전체, 0~1). 앞 친구는 여기서 제 몸만 남긴다"""
    z = np.zeros(plate.shape[:2], np.float32)
    for o, least in OVER.get(c, {}).items():
        x0, y0, x1, y1 = META['friends'][o]['crop']
        p = (np.load(f'{OUT}/_{o}.npz')['p'] > least).astype(np.uint8) * 255
        z[y0:y1, x0:x1] = np.maximum(z[y0:y1, x0:x1], np.asarray(Image.fromarray(p).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(21)), np.float32) / 255)
    return np.maximum(blur(z, 5), bare(c))


def encode(path, frames, w, h):
    see = frames[0].shape[2] == 4                          # 투명도가 있는 영상은 미리 보는 장(alt-ref)을 쓰지 못한다
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba' if see else 'rgb24', '-s', f'{w}x{h}', '-r', str(FPS), '-i', '-',
           '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=' + ('yuva420p' if see else 'yuv420p'),
           '-c:v', 'libvpx-vp9', '-crf', '21', '-b:v', '0', '-g', '240', '-row-mt', '1', '-tile-columns', '1', '-deadline', 'good', '-cpu-used', '2', '-auto-alt-ref', '0' if see else '1', '-lag-in-frames', '25',
           '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', '-an', path]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for f in frames:
        p.stdin.write(f.tobytes())
    p.stdin.close()
    if p.wait():
        raise SystemExit('영상 묶기 실패 ' + path)


def save_mask(c, m):
    rgba = np.zeros((*m.shape, 4), np.uint8)
    rgba[..., 3] = np.clip(m * 255, 0, 255).astype(np.uint8)
    Image.fromarray(rgba).save(f'{OUT}/{c}_mask.webp', lossless=True, method=6)


if '--얼굴' in sys.argv:                  # 얼굴 자르는 자리만 고쳤을 때
    faces()
    sys.exit(0)

if LAST:
    import glob
    import itertools
    M, P = {}, {}
    for c, f in META['friends'].items():
        x0, y0, x1, y1 = f['crop']
        z = np.load(f'{OUT}/_{c}.npz')
        M[c], P[c] = np.zeros(plate.shape[:2], np.float32), np.zeros(plate.shape[:2], np.float32)
        M[c][y0:y1, x0:x1] = z['m']
        P[c][y0:y1, x0:x1] = blur(np.clip(z['p'] / 255, 0, 1), 6)
    for a, b in itertools.combinations(M, 2):
        if not (np.minimum(M[a], M[b]) > 0.04).any():
            continue
        if b in OVER.get(a, ()) or a in OVER.get(b, ()):   # 앞 친구는 투명도로 비켜 주니 뒤 친구를 자르지 않는다. 그림자끼리 겹친 자리만 더 짙은 쪽에 준다
            top, low = (a, b) if b in OVER.get(a, ()) else (b, a)
            w = P[top] ** 3 / (P[top] ** 3 + P[low] ** 3 + 1e-9)
            w = np.clip((blur(w, 3) - 0.35) / 0.30, 0, 1)
            both = blur(np.clip(np.minimum(M[a], M[b]) * 12, 0, 1), 4)
            M[top] = M[top] * (1 - both * (1 - w) * (1 - behind(top)))
            print(top, '뒤로', low, '비침')
            continue
        w = P[a] ** 3 / (P[a] ** 3 + P[b] ** 3 + 1e-9)
        w = np.clip((blur(w, 3) - 0.35) / 0.30, 0, 1)
        both = np.clip(np.minimum(M[a], M[b]) * 12, 0, 1)
        both = blur(both, 4)
        M[a], M[b] = M[a] * (1 - both * (1 - w)), M[b] * (1 - both * w)
        q = np.minimum(M[a], M[b])
        print(a, b, '가른 뒤 겹침', int((q > 0.5).sum()), '점')
    for c, f in META['friends'].items():
        x0, y0, x1, y1 = f['crop']
        save_mask(c, M[c][y0:y1, x0:x1])
    Image.fromarray(plate.astype(np.uint8)).save(OUT + '/plate.webp', quality=88, method=6)
    for c in META['friends']:
        rest = np.max([P[o] for o in P if o != c], 0)
        own = np.where(rest > P[c] + .2, 0, P[c]) * (c not in LIFT)          # 제 긴 그림자 위에 앉은 옆 친구는 제 몸이 아니다. 함께 흐린다
        near(c, *(np.clip(a / 0.40, 0, 1) for a in (own, rest)))      # P는 바탕과 달라진 정도다. 옅은 그림자는 담지 않는다
    side_wall()
    faces()
    x0, y0, x1, y1 = META['tray']['crop']
    bare = load(SRC + '/tray/tray_0.png')

    def save(p):
        to = f'{OUT}/{os.path.basename(p)[:-4]}.webp'
        if 'card_' in p:
            return Image.open(p).save(to, quality=92, method=4)
        t = load(p)                                        # 쟁반은 카드와 그 그림자만 남긴다
        Image.fromarray(np.dstack([np.clip(t + 0.5, 0, 255), alpha_of(t, bare) * 255]).astype(np.uint8)).save(to, quality=90, method=4)

    with ThreadPoolExecutor(6) as ex:
        list(ex.map(save, glob.glob(SRC + '/tray/tray_[1-9]_*.png') + glob.glob(SRC + '/cards/card_*.png')))
    sys.exit(0)

for c in WHO:
    x0, y0, x1, y1 = META['friends'][c]['crop']
    base = plate[y0:y1, x0:x1]
    none = snug(load(f'{SRC}/{c}/none.png'), c)
    h, w = none.shape[:2]
    assert base.shape == none.shape, (c, base.shape, none.shape)
    union = np.zeros((h, w), np.float32)
    power = np.zeros((h, w), np.float32)      # 이 친구가 그 점을 가장 크게 바꾼 정도. 겹친 자리의 임자를 가를 때 쓴다
    info = {}
    back = behind(c)[y0:y1, x0:x1] if c in OVER else None
    body = np.zeros((h, w), np.float32)
    poses = sorted(d for d in os.listdir(f'{SRC}/{c}') if os.path.isdir(f'{SRC}/{c}/{d}') and not d.endswith('_a'))
    for name in poses:
        d = f'{SRC}/{c}/{name}'
        files = sorted(os.listdir(d))
        with ThreadPoolExecutor(8) as ex:
            fr = list(ex.map(lambda q: snug(load(f'{d}/{q}'), c), files))

            def one(i):
                a, s = alpha_of(fr[i], none), shape_of(f'{d}_a/{files[i]}', c)
                if s is not None:
                    a = np.maximum(a, s)
                soft = calm(fr, i)
                g = base * (1 - a[..., None]) + deepen(c, soft, none) * a[..., None]
                if back is not None:
                    own, dim = s, 0
                    if c in DARK:
                        own = np.clip((shape_of(f'{d}_a/{files[i]}', c, 1) - .25) / .75, 0, 1)
                        dim = shade(soft, none) * (1 - own)
                        ink = back * np.maximum(dim, .02 * (1 - own))
                        g = g + (np.array([24, 21, 25], np.float32) - g) * (ink / (1 - back + back * own + ink))[..., None]
                    g = np.dstack([g, 255 * (1 - back * (1 - own - dim))])
                return g, a, s
            got = list(ex.map(one, range(len(fr))))
        fs = [g for g, _, _ in got]
        for _, a, s in got:
            union = np.maximum(union, a)
            if s is not None:                 # 몸이 있는 자리는 색 차이가 작아도 이 친구가 임자다
                power = np.maximum(power, s * 255)
                body = np.maximum(body, s)
        for f in fr[::3]:
            power = np.maximum(power, np.abs(f - none).max(2))
        if name in HALF:
            fs = [x for i in range(len(fs)) for x in (fs[i], (fs[i] + fs[(i + 1) % len(fs)]) / 2)]
        u8 = [np.clip(f + 0.5, 0, 255).astype(np.uint8) for f in fs]
        k = FIRST.get((c, name), 0)
        u8 = u8[k:] + u8[:k]
        encode(f'{OUT}/{c}_{name}.webm', u8, w, h)
        Image.fromarray(u8[0]).save(f'{OUT}/{c}_{name}.webp', quality=90, method=6)
        info[name] = len(u8)
        print(c, name, len(u8), round(os.path.getsize(f'{OUT}/{c}_{name}.webm') / 1024), 'KB', flush=True)
    # 가림막: 한 친구의 모든 자세를 담고, 가장자리는 잘린 칸 밖으로 새지 않게 여민다
    wide = lambda a: np.asarray(Image.fromarray((np.clip(a * 1.6, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(4)), np.float32) / 255
    m = wide(union)
    m *= 1 - bare(c)[y0:y1, x0:x1] * (1 - wide(body))
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.full((h, w), 1e9, np.float32)
    if x0 > 0: edge = np.minimum(edge, xx)
    if y0 > 0: edge = np.minimum(edge, yy)
    if x1 < META['size'][0]: edge = np.minimum(edge, w - 1 - xx)
    if y1 < META['size'][1]: edge = np.minimum(edge, h - 1 - yy)
    cut = float(np.percentile(np.abs(union)[edge < 4], 99)) if (edge < 4).any() else 0.0
    q = np.clip(edge / 36, 0, 1)
    m *= q * q * (3 - 2 * q)
    # 방 그림의 오른쪽 끝에 닿는 그림자(노야)는 그 앞에서 스르르 거둔다. 벽을 이어 붙인 자리에서 칼로 자른 듯 끊기지 않는다
    # 몸과 든 팻말은 그림자가 아니니 그대로 둔다
    if x1 >= META['size'][0]: r = np.clip((w - 1 - xx) / 110, 0, 1); m *= np.maximum(r * r * (3 - 2 * r), body)
    np.savez_compressed(f'{OUT}/_{c}.npz', m=m, p=power)
    save_mask(c, m)
    ys, xs = np.where(m > 0.02)
    info['_cut'] = round(cut, 3)
    info['_box'] = [int(xs.min() + x0), int(ys.min() + y0), int(xs.max() + x0), int(ys.max() + y0)]
    print(c, '가림막', info['_box'], '잘린 칸에 닿은 정도', info['_cut'], flush=True)
