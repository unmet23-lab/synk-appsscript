# 구운 층(EXR)을 앱이 읽는 그림으로 묶는다. python pack.py <구운 폴더> <나갈 폴더> --lay p [--what fg,bg,env,knob,lids,flames]
# 빛은 더해야 하므로 화면색이 아니라 선형 값을 적는다: 적힌 값 = (빛 / 최대)^(1/2.4). 최대는 stage.json에 함께 적는다.
import os, sys, json, math
import subprocess
import cv2
import numpy as np
from PIL import Image
A = sys.argv[1:]
src, out = A[0], A[1]
opt = lambda k, d=None: A[A.index(k) + 1] if k in A else d
key = opt('--lay', 'p')
what = opt('--what', 'fg,bg,env,knob,lids,bowl,cup,board,flames').split(',')
Q = int(opt('--q', '86'))
os.makedirs(out, exist_ok=True)
G = 2.4
GROUPS = ['night', 'bulbs', 'flame', 'fire']


BPY = 'D:/SYNK_tools/blender-5.3.1-windows-x64/5.3/python/bin/python.exe'
subprocess.run([BPY, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'exr.py'), src], check=True)


def load(p):
    im = np.load(p[:-4] + '.npy').astype(np.float32)
    return np.nan_to_num(im, nan=0, posinf=60, neginf=0)


def enc(rgb, m):
    return np.clip(rgb / m, 0, 1) ** (1 / G)


def save(a, name, q=Q, dither=True):
    a = np.asarray(a, np.float32)
    if dither:
        rng = np.random.default_rng(1)
        a = a + (rng.random(a.shape[:2] + (1,) * (a.ndim - 2)) - 0.5) / 255
    im = Image.fromarray(np.clip(np.round(a * 255), 0, 255).astype(np.uint8))
    p = os.path.join(out, name)
    try:
        im.save(p, quality=q, method=6, use_sharp_yuv=True)
    except TypeError:
        im.save(p, quality=q, method=6)
    return os.path.getsize(p)


S = {}
sp = os.path.join(out, f'{key}.json')
if os.path.exists(sp):
    S = json.load(open(sp, encoding='utf-8'))
if os.path.exists(f'{src}/{key}_meta.json'):
    S.update(json.load(open(f'{src}/{key}_meta.json', encoding='utf-8')))
S.setdefault('max', {})
tot = 0


def peak(rgb, cap, pc=99.93):
    """거의 모든 화소가 담기는 최대. 필라멘트처럼 아주 밝은 점은 앱이 따로 빛낸다"""
    v = float(np.percentile(rgb.max(-1), pc))
    return round(min(cap, max(0.02, v)), 4)


if 'fg' in what:
    alpha = None
    for g in GROUPS:
        p = f'{src}/{key}_fg_{g}.exr'
        if not os.path.exists(p):
            continue
        im = load(p)
        m = peak(im[..., :3], 3.2)
        rgb = im[..., :3]
        if g in ('flame', 'fire'):       # 은은한 빛은 반으로 줄여도 티가 안 난다
            rgb = cv2.resize(rgb, (rgb.shape[1] // 2, rgb.shape[0] // 2), interpolation=cv2.INTER_AREA)
        S['max']['fg_' + g] = m
        n = save(enc(rgb, m), f'{key}_fg_{g}.webp', Q if g != 'fire' else Q - 8)
        tot += n
        print('fg', g, rgb.shape[:2], '최대', m, n)
        if alpha is None:
            alpha = im[..., 3]
    ys = np.where((alpha < 0.996).any(1))[0]
    cut = int(ys.max()) + 3 if len(ys) else 1          # 이 줄 아래는 모두 불투명
    S['alphaTo'] = round(cut / alpha.shape[0], 5)
    n = save(alpha[:cut], f'{key}_fg_alpha.webp', 92, False)
    tot += n
    print('alpha', cut, n)
if 'bg' in what:
    im = load(f'{src}/{key}_bg_night.exr')[..., :3]
    m = peak(im, 2.5, 99.9)
    S['max']['bg_night'] = m
    n = save(enc(im, m), f'{key}_bg_night.webp', 97)          # 흐린 밤 골목은 용량이 작은 대신 뭉개진 네모가 잘 보인다
    tot += n
    print('bg', im.shape[:2], '최대', m, n)

if 'env' in what:
    # 둘레: 블렌더의 등장방형(가운데가 +y, 오른쪽이 +x, 위가 하늘). 거칠기 다섯 단으로 미리 뭉갠다
    W, H = 128, 64
    ROUGH = [0.06, 0.18, 0.36, 0.62, 1.0]

    def dirs(w, h):
        u, v = (np.arange(w) + .5) / w, (np.arange(h) + .5) / h
        ph, el = (u - .5) * 2 * np.pi, (v - .5) * np.pi        # v=0 아래, 1 위
        ph, el = np.meshgrid(ph, el)
        return np.stack([np.sin(ph) * np.cos(el), np.cos(ph) * np.cos(el), np.sin(el)], -1).astype(np.float32), np.cos(el).astype(np.float32)
    Dout, _ = dirs(W, H)
    sh, mx, small, gs = {}, {}, [], []
    for g in GROUPS:
        p = f'{src}/{key}_env_{g}.exr'
        if not os.path.exists(p):
            continue
        im = np.minimum(load(p)[::-1, :, :3], 40).copy()       # 아래가 먼저
        D, w = dirs(im.shape[1], im.shape[0])
        dA = w * (2 * np.pi / im.shape[1]) * (np.pi / im.shape[0])
        x, y, z = D[..., 0], D[..., 1], D[..., 2]
        Y = [0.282095 * np.ones_like(x), 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)]
        sh[g] = [round(float((im[..., c] * b * dA).sum()), 6) for b in Y for c in range(3)]
        small.append(cv2.resize(im, (W, H), interpolation=cv2.INTER_AREA))
        gs.append(g)
    # 거칠기마다의 뭉개기는 무리와 상관없이 같으니 한꺼번에 한다
    all_ = np.concatenate(small, -1)
    Df, wf = Dout.reshape(-1, 3), dirs(W, H)[1].reshape(-1)
    Lw = all_.reshape(-1, all_.shape[-1]) * wf[:, None]
    rows = [all_]
    for r in ROUGH[1:]:
        a2 = (r * r) ** 2
        res = np.zeros_like(Lw)
        for s in range(0, len(Df), 1024):
            c = Df[s:s + 1024] @ Df.T
            nh2 = np.clip((1 + c) / 2, 0, 1)                    # n=v=r로 보면 h는 가운데
            Dg = np.clip(c, 0, 1) / (nh2 * (a2 - 1) + 1) ** 2
            res[s:s + 1024] = (Dg @ Lw) / np.maximum((Dg @ wf)[:, None], 1e-9)
        rows.append(res.reshape(all_.shape))
    for i, g in enumerate(gs):
        atlas = np.concatenate([x[..., i * 3:i * 3 + 3] for x in rows], 0)       # 단 0이 아래
        m = round(float(max(0.05, atlas.max())), 4)
        mx[g] = m
        v = np.log2(1 + atlas * 64) / math.log2(1 + m * 64)
        im8 = Image.fromarray(np.clip(np.round(v[::-1] * 255), 0, 255).astype(np.uint8))      # 그림은 위가 먼저
        im8.save(os.path.join(out, f'{key}_env_{g}.webp'), lossless=True, quality=100, method=6)
        n = os.path.getsize(os.path.join(out, f'{key}_env_{g}.webp'))
        tot += n
        print('env', g, '최대', m, n)
    S['sh'], S['envMax'] = sh, mx


def sprites(names, tag, q=88, soft=0):
    """작은 조각들을 한 장에: 왼쪽은 색, 오른쪽은 가림"""
    global tot
    ims = [load(f'{src}/{n}.exr') for n in names]
    if soft:          # 판 위에 덮는 조각은 가장자리를 녹여 이음매를 지운다
        h, w = ims[0].shape[:2]
        e = lambda k: np.clip(np.minimum(np.arange(k) + 0.5, k - np.arange(k) - 0.5) / soft, 0, 1)
        f = np.outer(e(h), e(w))[..., None]
        f = f * f * (3 - 2 * f)
        ims = [i * f for i in ims]
    m = max(peak(i[..., :3], 3.2, 99.98) for i in ims)
    rows = [np.concatenate([enc(i[..., :3], m), np.repeat(i[..., 3:4], 3, 2)], 1) for i in ims]
    a = np.concatenate(rows, 0)
    n = save(a, f'{key}_{tag}.webp', q, False)
    tot += n
    print(tag, a.shape[:2], '최대', m, n)
    return dict(max=m, w=ims[0].shape[1], h=ims[0].shape[0], n=len(names))


if 'knob' in what and os.path.exists(f'{src}/{key}_knob.json'):
    S['knobBox'] = json.load(open(f'{src}/{key}_knob.json'))
    S['knobS'] = {g: sprites([f'{key}_knob_{i}_{g}' for i in range(7)], f'knob_{g}') for g in ('night', 'bulbs', 'flame')}
if 'lids' in what and os.path.exists(f'{src}/{key}_lids.json'):
    S['lidBox'] = json.load(open(f'{src}/{key}_lids.json'))
    S['lidS'] = {t: {g: sprites([f'{key}_lid_{t}_{g}'], f'lid_{t}_{g}') for g in ('night', 'bulbs')} for t in S['lidBox']}
for name in ('bowl', 'cup', 'board', 'spot'):
    if name in what and os.path.exists(f'{src}/{key}_{name}.json'):
        S[name + 'Box'] = json.load(open(f'{src}/{key}_{name}.json'))
        S[name + 'S'] = {g: sprites([f'{key}_{name}_{g}'], f'{name}_{g}', soft=14 if name == 'spot' else 0) for g in ('night', 'bulbs', 'flame')}
if 'flames' in what and os.path.exists(f'{src}/{key}_flames.json'):
    S['flameBox'] = json.load(open(f'{src}/{key}_flames.json'))
    ims = [load(f'{src}/{key}_flames_{i}.exr')[..., :3] for i in range(8)]
    m = max(peak(i, 6.0, 99.95) for i in ims)
    a = np.concatenate([enc(i, m) for i in ims], 0)
    n = save(a, f'{key}_flames.webp', 82, False)
    tot += n
    S['flameS'] = dict(max=m, w=ims[0].shape[1], h=ims[0].shape[0], n=8)
    print('flames', a.shape[:2], m, n)
json.dump(S, open(sp, 'w', encoding='utf-8'), ensure_ascii=False)
print('모두', round(tot / 1024), 'KB')
