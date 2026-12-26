# 구운 판을 한 장의 큰 그림으로 모은다. 바탕(색과 투명)과 빛(달, 가로등, 가게) 두 장이 같은 자리를 쓴다.
#   python experiences/synk-rally/build/pack.py <굽기 폴더[,없을 때 볼 폴더]> [폭 높이] [--품질 80] [--이름 hill|shops|cast|road|works] [--빛 2] [--곳 level/assets]
import json, os, re, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); from atlas import fit, game, solve, spread

OUT = os.path.join(HERE, '..', sys.argv[sys.argv.index('--곳') + 1] if '--곳' in sys.argv else 'assets'); A = [a for i, a in enumerate(sys.argv[1:], 1) if not a.startswith('--') and not sys.argv[i - 1].startswith('--')]
SRC = A[0].split(','); W, H = (int(A[1]), int(A[2])) if len(A) > 2 else (4096, 2048); Q = int(sys.argv[sys.argv.index('--품질') + 1]) if '--품질' in sys.argv else 82; PAD = 4; NAME = sys.argv[sys.argv.index('--이름') + 1] if '--이름' in sys.argv else 'hill'
ORDER = {
    'cast': ['mongle', 'yuzu'],
    'road': ['flag-L', 'flag-R', 'flag-slow', 'flag-fast', 'flag-go', 'flag-goal', 'num-1', 'num-2', 'num-3', 'sign-station', 'sign-hall', 'sign-market', 'sign-museum', 'wire', 'gantry', 'tram', 'cross', 'arm', 'quilt', 'mat', 'noya', 'bito', 'solio', 'moru'],          # 길 위에 걸리고 지나가는 것과 길에서 만나는 친구들
    'hill': ['lamp', 'fort', 'hanok', 'gate', 'pine1', 'pine2', 'tree1', 'cherry', 'bush1', 'bush2', 'bush3', 'portal', 'bridge', 'rail', 'coffee', 'flower'],          # 첫 구역에 서 있는 것. 첫 화면 앞에 받는다
    'works': ['board', 'gantry', 'tram', 'cross', 'arm'],          # SYNK LEVEL이 길 위에 세우는 것. 공사 가림판(level/blender/board.py)과, road에서 LEVEL도 쓰는 넷만 옮겨 담아 첫 화면에 받는 양을 줄인다
    'shops': ['bread', 'pharm', 'book', 'rice', 'clinic', 'noodle', 'fruit', 'gimbap', 'clothes', 'chicken', 'tent'],          # 강변과 시내의 가게. 달리는 동안 받는다
}[NAME]
# 화면에서 가장 가까이 보이는 거리에 맞춘 1미터의 화소 수. 이보다 곱게 구웠으면 여기까지 줄여 담는다
DENSE = {'mongle': 186, 'yuzu': 186, 'lamp': 84, 'fort': 72, 'hanok': 72, 'gate': 78, 'portal': 52, 'bridge': 56, 'rail': 72, 'gantry': 80, 'wire': 60, 'tram': 64, 'cross': 64, 'arm': 72, 'board': 104, 'noya': 130, 'bito': 130, 'solio': 130, 'moru': 130}
def want(name, key):
    d = DENSE.get(name, 100 if name.startswith(('flag', 'num', 'sign')) else 76); m = re.match(r'^[a-z]+([\d.]+)$', key) if name in ('mongle', 'yuzu') else None
    if m: t = float(m[1]) % 360; d *= 1 if 146 <= t <= 214 or t <= 46 or t >= 314 else .62          # 옆모습은 눈이 돌아갈 때 잠깐만 스친다
    return d


SOFT = .22          # 등불의 속은 바깥 빛보다 조금 희다
TINT = {'mongle': (1.05, .98, 1.04)}          # 주황 등불 아래에서도 몽글의 양모가 정본의 산호색으로 보이게 바탕을 미리 옮긴다
srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)


cards = []
for name in ORDER:
    src = next((d for d in SRC if os.path.exists(os.path.join(d, name + '.json')) and os.path.exists(os.path.join(d, name + '.npz'))), None)
    if not src: print('없다', name); continue
    if src != SRC[0]: print('옛 판', name)
    meta, z = json.load(open(os.path.join(src, name + '.json'), encoding='utf8')), np.load(os.path.join(src, name + '.npz'))
    for i, m in enumerate(meta):
        b, l = z[f'{i}_base'].astype(np.float32), z[f'{i}_light'].astype(np.float32); a = b[..., 3]
        if name in TINT: wool = (b[..., :3].max(-1) > .16)[..., None]; b[..., :3] = np.where(wool, np.clip(b[..., :3] * np.array(TINT[name], np.float32), 0, 1), b[..., :3])          # 까만 구슬 눈은 그대로 둔다
        # 스스로 빛나는 겉(등불, 창)은 화면이 곱할 불의 색을 미리 나눠 둔다. 그래야 한지와 창이 제 빛깔로 보인다
        lit = (b[..., :3].max(-1) > .985) & (l.max(-1) > .25)
        if lit.any() and name == 'solio': b[..., :3] = np.where(lit[..., None], np.array([1, .62, .27], np.float32), b[..., :3]); l = np.where(lit[..., None], np.array([4, 0, 0], np.float32), l)          # LED 눈은 거리에 불이 없어도 따뜻하게 희다. 화면의 하늘빛이 푸르러 미리 따뜻하게 담는다
        elif lit.any() and NAME != 'cast':
            g = l[..., 1] >= l[..., 2]; w = np.where(g[..., None], np.array([1, .56, .24], np.float32), np.array([1, .74, .46], np.float32)); hue = b[..., :3] * (1 - SOFT) + SOFT * (b[..., :3] @ np.array([.2126, .7152, .0722], np.float32))[..., None]; q = hue / w; k = q.max(-1, keepdims=True)
            b[..., :3] = np.where(lit[..., None], q / k, b[..., :3]); l = np.where(lit[..., None], l * k, l); l[..., 0] = np.where(lit & (l[..., 1] >= l[..., 2]), np.maximum(l[..., 0], .26), l[..., 0])          # 꺼진 종이등도 달빛에는 희끄무레하다
        # 투명한 가장자리는 잘라 낸다
        solid = m['key'] == 'inside'; ys, xs = np.nonzero(a > .03) if not solid else ([0, a.shape[0] - 1], [0, a.shape[1] - 1]); h0, w0 = a.shape
        if len(ys) == 0: continue
        y0, y1, x0, x1 = min(ys), max(ys) + 1, min(xs), max(xs) + 1; cut = (slice(y0, y1), slice(x0, x1)); b, l, a = b[cut], l[cut], a[cut]
        cx, cy = ((x0 + x1) / 2 / w0 - .5) * m['w'], (.5 - (y0 + y1) / 2 / h0) * m['h']; c = np.array(m['c'])
        if m['turn']: off = [round(cx, 4), round(cy, 4)]
        else: c = c + np.array(m['r']) * cx + np.array(m['u']) * cy; off = None
        cards.append(dict(name=name, key=m['key'], c=c, r=m['r'], u=m['u'], w=m['w'] * (x1 - x0) / w0, h=m['h'] * (y1 - y0) / h0, turn=m['turn'], off=off, rgb=spread(b[..., :3], a), a=a, light=spread(l, a), box=m.get('box'), mirror=m.get('mirror'), twin=m.get('twin'), k=min(1.6, want(name, m['key']) * m['w'] / w0)))


def sized(k): return [(max(6, round(c['a'].shape[1] * k * c['k'])) + PAD * 2, max(6, round(c['a'].shape[0] * k * c['k'])) + PAD * 2) for c in cards]


scale, at = solve(sized, W, H)
print('판', len(cards), '배율', round(scale, 3), '크기', W, H)
base, alpha, light = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W, 3), np.float32); mods = {}


for i, c in enumerate(cards):
    w, h = sized(scale)[i]; w, h = w - PAD * 2, h - PAD * 2; x, y = at[i][0] + PAD, at[i][1] + PAD; s = (slice(y - PAD, y + h + PAD), slice(x - PAD, x + w + PAD)); p = lambda a: np.pad(a, [(PAD, PAD), (PAD, PAD)] + [(0, 0)] * (a.ndim - 2), 'edge')
    base[s] = p(fit(c['rgb'], w, h)); light[s] = p(fit(c['light'], w, h)); alpha[s] = p(fit(c['a'], w, h)) if c['key'] in ('inside', 'side', 'top') else np.pad(fit(c['a'], w, h), PAD)
    uv = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H]; q = dict(key=c['key'], c=game(c['c']), r=game(c['r']), u=game(c['u']), w=round(c['w'], 4), h=round(c['h'], 4), uv=[round(v, 6) for v in uv])
    if c['turn']: q['turn'] = 1; q['off'] = c['off']
    m = mods.setdefault(c['name'], []); m.append(q)
    if c['mirror'] is not None: g = json.loads(json.dumps(q)); g['c'][0] = round(2 * c['mirror'] - g['c'][0], 4); g['r'][0] *= -1; g['u'][0] *= -1; g['flip'] = 1; m.append(g)
    if c['twin']: g = json.loads(json.dumps(q)); n = np.cross(g['r'], g['u']); g['c'] = [round(float(a - b * c['twin']), 4) for a, b in zip(g['c'], n)]; g['r'] = [-v for v in g['r']]; m.append(g)
    if c['box']:
        # 창 안쪽 벽: 안 그림의 가장자리 색으로 창틀에서 안쪽 판까지 잇는다
        d, e = c['box'], 3 / W; cx, cy, cz = q['c']; w2, h2, zz = q['w'] / 2, q['h'] / 2, cz + d / 2
        for r_, u_, cc, ww, hh, t in (([0, 0, 1], [0, 1, 0], [cx - w2, cy, zz], d, q['h'], [uv[0], uv[1], uv[0] + e, uv[3]]), ([0, 0, 1], [0, 1, 0], [cx + w2, cy, zz], d, q['h'], [uv[2] - e, uv[1], uv[2], uv[3]]), ([1, 0, 0], [0, 0, 1], [cx, cy - h2, zz], q['w'], d, [uv[0], uv[1], uv[2], uv[1] + 3 / H]), ([1, 0, 0], [0, 0, 1], [cx, cy + h2, zz], q['w'], d, [uv[0], uv[3] - 3 / H, uv[2], uv[3]])):
            m.append(dict(key='box', c=[round(v, 4) for v in cc], r=r_, u=u_, w=round(ww, 4), h=round(hh, 4), uv=[round(v, 6) for v in t]))
os.makedirs(OUT, exist_ok=True)
im = np.concatenate([np.clip(srgb(np.clip(base, 0, 1)), 0, 1), np.clip(alpha, 0, 1)[..., None]], -1); Image.fromarray((im * 255 + .5).astype('u1'), 'RGBA').save(os.path.join(OUT, f'{NAME}-base.webp'), quality=Q, method=5, exact=True, alpha_quality=88)
HALF = int(sys.argv[sys.argv.index('--빛') + 1]) if '--빛' in sys.argv else 1          # --빛 2면 빛 그림을 절반 크기로 줄여 그림 기억을 아낀다
lt = Image.fromarray((np.sqrt(np.clip(light / 4, 0, 1)) * 255 + .5).astype('u1'), 'RGB'); lt = lt.resize((W // HALF, H // HALF), Image.BOX) if HALF > 1 else lt; lt.save(os.path.join(OUT, f'{NAME}-light.webp'), quality=Q, method=5)
json.dump({'size': [W, H], 'modules': mods}, open(os.path.join(OUT, f'{NAME}.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
for f in (f'{NAME}-base.webp', f'{NAME}-light.webp', f'{NAME}.json'): print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')
