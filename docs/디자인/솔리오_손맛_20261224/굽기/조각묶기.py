# 구운 장들을 화면이 읽는 그림으로 묶는다
#   python -X utf8 조각묶기.py <구운 폴더> <그림 폴더>
#   near.webp   다가간 방(오른쪽은 옆 친구까지 흐린 장을 섞는다)      bare.webp   몽글의 그늘이 없는 자리
#   bito.webp   앞에 선 흐린 비토        desk.webp  책상 묶음        box.webp  덮개가 열리는 우편함 여덟 칸      flag.webp  펠트 깃발
#   foot.webp   몽글이 도는 방향마다 밑단 아래의 바닥(6x3)
#   turn.webp   도는 몽글 열여덟 칸(6x3) eye.webp   눈 조각(가로 열여덟 방향, 세로 높이 넷 x 왼눈과 오른눈)
#   drift.png   몸이 도는 만큼 겉면이 옮겨 가는 지도                  letter.webp 봉투                         자리.json
import sys, os, json
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
M = json.load(open(SRC + '/meta.json', encoding='utf-8'))
K, CUT = M['k'], M['cuts']
load = lambda n, m='RGBA': Image.open(f'{SRC}/{n}.png').convert(m)
size = {}


def save(im, name, q=88, **kw):
    p = f'{OUT}/{name}.webp'
    im.save(p, 'WEBP', quality=q, method=6, alpha_quality=96, exact=False, **kw)
    size[name] = [im.width, im.height, os.path.getsize(p)]


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ── 방: 유주와 모루는 몽글과 같은 깊이에 앉아 렌즈만으로는 흐려지지 않는다. 초점을 당겨 구운 장을 오른쪽 위에만 섞는다
near, far = np.asarray(load('near', 'RGB'), np.float32), np.asarray(load('far', 'RGB'), np.float32)
x0, y0, x1, y1 = [round(v * K) for v in CUT.get('far', [1040, 0, 2304, 1160])]
h, w = far.shape[:2]
X, Y = np.meshgrid((np.arange(w) + x0) / K, (np.arange(h) + y0) / K)
mask = smooth(1176, 1330, X + np.maximum(0, 640 - Y) * 0.22) * (1 - smooth(960, 1140, Y))
near[y0:y0 + h, x0:x0 + w] = near[y0:y0 + h, x0:x0 + w] * (1 - mask[..., None]) + far * mask[..., None]
save(Image.fromarray(near.round().clip(0, 255).astype(np.uint8)), 'near', 90)
save(load('bare', 'RGB'), 'bare', 90)

# ── 앞에 선 비토: 많이 흐려져 있어 작게 담아도 같다
b = load('bito')
save(b.resize((b.width // 3, b.height // 3), Image.LANCZOS), 'bito', 88)
save(load('desk'), 'desk', 90)
save(load('flag'), 'flag', 92)

n = len(M['flaps'])
f0 = load('box_0')
box = Image.new('RGBA', (f0.width * n, f0.height))
for i in range(n):
    box.paste(load(f'box_{i}'), (i * f0.width, 0))
save(box, 'box', 90)

# ── 도는 몽글
Y_, Z_ = M['yaws'], M['eyez']
COLS = 6
t0 = load('turn_00')
tw, th = t0.size
sheet = Image.new('RGBA', (tw * COLS, th * -(-len(Y_) // COLS)))
turn = []
for i in range(len(Y_)):
    im = load(f'turn_{i:02d}')
    turn.append(np.asarray(im, np.int16))
    sheet.paste(im, ((i % COLS) * tw, (i // COLS) * th))
save(sheet, 'turn', 88)

# ── 밑단 아래의 바닥 그늘
g0 = load('foot_00', 'RGB')
foot = Image.new('RGB', (g0.width * COLS, g0.height * -(-len(Y_) // COLS)))
for i in range(len(Y_)):
    foot.paste(load(f'foot_{i:02d}', 'RGB'), ((i % COLS) * g0.width, (i // COLS) * g0.height))
save(foot, 'foot', 90)

# ── 눈: 눈 둘레 말고는 한 올도 다르지 않으니 그 둘레만 오린다
P = 128
eye = Image.new('RGBA', (P * len(Y_), P * len(Z_) * 2))
ox, oy = CUT['turn'][0], CUT['turn'][1]
far_diff = []
for i in range(len(Y_)):
    for j in range(len(Z_)):
        im = load(f'eye_{i:02d}_{j}')
        a = np.asarray(im, np.int16)
        d = np.abs(a - turn[i])[..., :3].max(-1) * (a[..., 3] > 8)
        yy, xx = np.mgrid[0:th, 0:tw]
        away = np.ones((th, tw), bool)
        for e in range(2):
            cx, cy = (M['eyes'][i][j][e][0] - ox) * K, (M['eyes'][i][j][e][1] - oy) * K
            away &= np.hypot(xx - cx, yy - cy) > P * 0.46
            l, t = round(cx - P / 2), round(cy - P / 2)
            M['eyes'][i][j][e] += [(l + P / 2 - cx) / K, (t + P / 2 - cy) / K]      # 조각의 한가운데가 눈의 자리에서 벗어난 만큼
            eye.paste(im.crop((l, t, l + P, t + P)), (i * P, (j * 2 + e) * P))
        far_diff.append(float((d[away] > 14).mean() * 100))
save(eye, 'eye', 92)

# ── 겉면이 옮겨 가는 지도: 1도에 -5~+5점을 0~255로
dr = np.load(SRC + '/drift.npy')
rgb = np.zeros((*dr.shape[:2], 3), np.uint8)
rgb[..., :2] = np.clip(dr / 5 * 127.5 + 127.5, 0, 255).round().astype(np.uint8)
Image.fromarray(rgb).save(OUT + '/drift.png')

# ── 봉투: 종이가 흰 카드와 이어지게 밝기를 맞춘다
L_ = np.asarray(load('letter'), np.float32)
rgb, al = L_[..., :3], L_[..., 3:]
paper = np.median(rgb[80:200, 420:540].reshape(-1, 3), axis=0)
rgb = np.clip(rgb * (np.array([252, 248, 240]) / paper), 0, 255)
bb = Image.fromarray(L_.astype(np.uint8)).getbbox()
im = Image.fromarray(np.concatenate([rgb, al], -1).round().astype(np.uint8)).crop(bb)
save(im, 'letter', 92)

M['sheet'] = dict(turn=[COLS, tw, th], foot=[COLS, g0.width, g0.height], eye=[P, len(Y_), len(Z_)], box=[n, f0.width, f0.height])
M['size'] = M['size'] if isinstance(M['size'], list) else list(M['size'])
json.dump(M, open(OUT + '/자리.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
for k, v in size.items():
    print(f'{k:7s} {v[0]}x{v[1]}  {v[2] / 1024:.0f}KB')
print('모두', round(sum(v[2] for v in size.values()) / 1024), 'KB. 눈 둘레 밖에서 달라진 점의 몫(%)', round(max(far_diff), 3))
