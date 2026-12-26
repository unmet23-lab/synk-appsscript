# 구운 그림(npz)을 브라우저가 쓰는 꼴로 묶는다: 색 한 장, 빛 석 장씩 담은 장, 그리고 자리표.
# python -X utf8 experiences/synk-hangul/blender/pack.py <구운 폴더> <art 폴더> <이름[=모둠]…> [q=62]
# 이름에 @픽셀을 붙이면 작은 그림이 된다: 불@260, bito:wobble@220 → i_fire, i_bito(한 장만, 긴 변이 그 픽셀). 구운 폴더 여럿은 ;로 잇는다.
# 바탕 판:  이름이 street-로 시작하면 빛 아홉을 석 장에 나눠 담는다.
import sys, os, json, math, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import cv2
from PIL import Image

G = 2.4          # 빛은 어두운 데를 촘촘히 담는다(브라우저에서 pow 2.4)
PLATE = [['moon', 'sky', 'lamp'], ['fireA', 'fireB', 'door'], ['win', 'hill1', 'hill2']]


SPEED = 6        # 시험은 6(빠름), 마지막 묶음은 speed=4(조금 더 작게)


def blur(a, s):
    if a.ndim == 3 and a.shape[2] > 4:                     # 그림 도구는 한 번에 네 칸까지만 다룬다
        return np.concatenate([blur(a[..., i:i + 3], s).reshape(*a.shape[:2], -1) for i in range(0, a.shape[2], 3)], -1)
    if s > 6 and min(a.shape[:2]) > 48:                    # 넓게 번질 때는 작게 줄여서 한다
        k = 4
        small = cv2.resize(a, (max(8, a.shape[1] // k), max(8, a.shape[0] // k)), interpolation=cv2.INTER_AREA)
        return cv2.resize(cv2.GaussianBlur(small, (0, 0), s / k, borderType=cv2.BORDER_REPLICATE), (a.shape[1], a.shape[0]), interpolation=cv2.INTER_LINEAR)
    return cv2.GaussianBlur(a, (0, 0), s, borderType=cv2.BORDER_REPLICATE)


def bleed(x, al, floor=0.0):
    """가장자리 바깥으로 색을 번지게 해 줄이거나 눌러 담아도 검은 테가 생기지 않는다."""
    if x.ndim == 2:
        x = x[..., None]
    w = np.clip((al - 0.25) / 0.5, 0, 1).astype(np.float32)[..., None]
    out, acc = x * w, w.copy()
    fill, fw = np.zeros_like(x), np.zeros_like(w)
    for s in (1.5, 4, 12, 40):
        b, bw = blur((x * w).astype(np.float32), s), blur(w, s)
        b, bw = b.reshape(x.shape), bw.reshape(w.shape)
        k = np.clip(bw * 60, 0, 1) * (1 - fw)
        fill += b / np.maximum(bw, 1e-5) * k
        fw += k
    m = (x * w).sum((0, 1), keepdims=True) / np.maximum(w.sum((0, 1), keepdims=True), 1e-5)
    fill = fill + m * (1 - fw)
    return x * w + fill * (1 - w)


def chroma(groups, al=None):
    """흰빛으로 구운 빛들의 합에서 양모의 색만 뽑는다. 가장 밝은 칸이 1이다."""
    s = sum(groups)
    m = s.max(-1, keepdims=True)
    c = s / np.maximum(m, 1e-5)
    dark = np.clip(m / 0.004, 0, 1)                       # 빛이 거의 닿지 않은 데는 색을 믿지 않는다
    mean = (s.reshape(-1, 3).sum(0) / max(1e-6, s.max(-1).sum()))
    return np.clip(c * dark + mean * (1 - dark), 0, 1)


def lum(g):
    return g.max(-1)


def enc(e, k):
    return np.clip(e / k, 0, 1) ** (1 / G)


def save(path, a, q, sub='4:4:4'):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB')
    im.save(path, 'AVIF', quality=q, subsampling=sub, speed=SPEED)
    return os.path.getsize(path)


def plate(src, art, name, q):
    z = np.load(os.path.join(src, name + '.npz'))
    a, names = z['a'][0].astype(np.float32), list(z['names'])
    g = {n: np.maximum(a[..., i * 3:i * 3 + 3], 0) for i, n in enumerate(names)}
    h, w = a.shape[:2]
    # 빛마다 크기를 맞춰 더해야 색이 한 빛에 치우치지 않는다
    c = chroma([g[n] / max(1e-4, np.percentile(lum(g[n]), 97)) for row in PLATE for n in row])
    jobs, scale = [(os.path.join(art, name + '-c.avif'), np.sqrt(c), q)], []
    for i, row in enumerate(PLATE):
        ks, ch = [], []
        for n in row:
            e = lum(g[n])
            k = float(max(1e-3, np.percentile(e, 99.93)))
            ks.append(round(k, 5))
            ch.append(enc(e, k))
        scale.append(ks)
        jobs.append((os.path.join(art, f'{name}-{"abd"[i]}.avif'), np.stack(ch, -1), q + 4))
    with ThreadPoolExecutor(4) as pool:
        size = sum(pool.map(lambda j: save(*j), jobs))
    print(name, (w, h), round(size / 1024), 'KB', scale)
    return {'box': [round(float(v), 4) for v in z['box']], 'w': w, 'h': h, 'scale': scale}


def where(src, name):
    for d in src.split(';'):
        if os.path.exists(os.path.join(d, name + '.npz')):
            return os.path.join(d, name + '.npz')
    raise SystemExit(f'구운 것이 없다: {name}')


def load(src, name):
    z = np.load(where(src, name))
    a, names = z['a'].astype(np.float32), list(z['names'])
    al = np.clip(a[..., -1], 0, 1)
    g = {n: np.maximum(a[..., i * 3:i * 3 + 3], 0) for i, n in enumerate(names)}
    un = 1 / np.maximum(al, 0.02)[..., None]
    g = {n: v * un for n, v in g.items()}
    return al, g, [float(v) for v in z['box']], float(z['ppu']), z


def sheet(src, art, names, out, q, maxw=2048, pad=6, shrink=1.0):
    """여러 벌을 한 장에 담는다. 벌마다 { box, k, cells: [x, y, w, h] }"""
    def crop(spec):
        name, px, alias = (spec.split('@') + ['', ''])[:3]
        name, pose = (name.split(':') + [''])[:2]
        al, g, box, ppu, z = load(src, name)
        if px:                                             # 작은 그림은 한 장만. 달에 매단 실은 잘라 낸다
            i = (int(pose) if pose.isdigit() else [str(p) for p in z['poses']].index(pose)) if pose else 0
            top = int((box[3] - 0.98) * ppu) if name == 'dal' else 0
            al, g = al[i:i + 1, top:], {k: v[i:i + 1, top:] for k, v in g.items()}
            box = [*box[:3], box[3] - top / ppu]
        n, H, W = al.shape
        keys = ['front', 'left', 'top', 'right']
        last = 'self' if 'self' in g else 'bot'
        E = {k: lum(g[k]) for k in keys + [last] if k in g}
        cover = al > 0.5
        K = float(max(1e-3, max(np.percentile(E[k][cover], 99.9) for k in E)))
        fr = []
        for i in range(n):
            on = al[i] > 0.012
            cut = [d for d, e in (('왼쪽', al[i][:, 0]), ('오른쪽', al[i][:, -1]), ('위', al[i][0]), ('아래', al[i][-1])) if (e > 0.35).sum() > 4]
            if cut and not px:                             # 굽는 틀이 좁으면 물건이 곧게 잘린다. 틀을 넓혀 다시 굽는다
                print('틀에 잘림:', name, i, ' '.join(cut))
            ys, xs = np.where(on.any(1))[0], np.where(on.any(0))[0]
            y0, y1, x0, x1 = max(0, ys[0] - 3), min(H, ys[-1] + 4), max(0, xs[0] - 3), min(W, xs[-1] + 4)
            s = np.s_[y0:y1, x0:x1]
            a = al[i][s]
            c = bleed(chroma([g[k][i][s] for k in E]), a)
            e = bleed(np.stack([E[k][i][s] if k in E else np.zeros_like(a) for k in keys + [last]], -1), a)
            fr.append({'im': (np.sqrt(np.clip(c, 0, 1)), enc(e[..., :3], K), np.stack([enc(e[..., 3], K), a, enc(e[..., 4], K)], -1)), 'w': x1 - x0, 'h': y1 - y0,
                       'box': [box[0] + x0 / ppu, box[0] + x1 / ppu, box[3] - y1 / ppu, box[3] - y0 / ppu]})
        if px:
            k = min(1.0, float(px) / max(fr[0]['w'], fr[0]['h']))
            w, h = max(1, round(fr[0]['w'] * k)), max(1, round(fr[0]['h'] * k))
            fr[0].update(im=tuple(cv2.resize(np.asarray(f, np.float32), (w, h), interpolation=cv2.INTER_AREA) for f in fr[0]['im']), w=w, h=h)
        return {'name': alias or (f'i_{name}' if px else name), 'k': K, 'fr': fr, 'z': {'poses': z['poses']} if 'poses' in z and not px else {}, 'self': last == 'self'}

    with ThreadPoolExecutor(6) as pool:
        items = list(pool.map(crop, names))
    # 키가 큰 것부터 줄을 채운다
    cells = sorted(((it, i) for it in items for i in range(len(it['fr']))), key=lambda c: -c[0]['fr'][c[1]]['h'])
    sz = lambda v: int(math.ceil(v * shrink))
    x = y = row = 0
    pos, wide = {}, 0
    for it, i in cells:
        f = it['fr'][i]
        w, h = sz(f['w']) + pad * 2, sz(f['h']) + pad * 2
        if x + w > maxw:
            x, y, row = 0, y + row, 0
        pos[(it['name'], i)] = (x + pad, y + pad, sz(f['w']), sz(f['h']))
        x += w
        row = max(row, h)
        wide = max(wide, x)
    W, H = (wide + 7) // 8 * 8, (y + row + 7) // 8 * 8
    S = [np.zeros((H, W, 3), np.float32) for _ in range(3)]
    S[0][:] = 0.7
    for it, i in cells:
        x, y, w, h = pos[(it['name'], i)]
        for s, f in zip(S, it['fr'][i]['im']):
            f = np.asarray(f, np.float32)
            if shrink != 1:
                f = cv2.resize(f, (w, h), interpolation=cv2.INTER_AREA)
            s[y - pad:y + h + pad, x - pad:x + w + pad] = cv2.copyMakeBorder(f, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
        for q_ in (np.s_[y - pad:y, x - pad:x + w + pad], np.s_[y + h:y + h + pad, x - pad:x + w + pad], np.s_[y - pad:y + h + pad, x - pad:x], np.s_[y - pad:y + h + pad, x + w:x + w + pad]):
            S[2][q_][..., 1] = 0
    # 색은 천천히 바뀌니 반으로 줄여 담는다
    small = cv2.resize(S[0], (W // 2, H // 2), interpolation=cv2.INTER_AREA)
    with ThreadPoolExecutor(3) as pool:
        size = sum(pool.map(lambda c: save(os.path.join(art, f'{out}-{c[0]}.avif'), c[1], q + c[2]), (('c', small, 2), ('s', S[1], 0), ('t', S[2], 2))))
    print(out, (W, H), len(cells), '장', round(size / 1024), 'KB')
    sets = {}
    for it in items:
        e = {'k': round(it['k'], 4), 'f': [[*pos[(it['name'], i)], *[round(v, 4) for v in f['box']]] for i, f in enumerate(it['fr'])]}
        if it['self']:
            e['self'] = 1
        if 'poses' in it['z']:
            e['poses'] = [str(p) for p in it['z']['poses']]
        sets[it['name']] = e
    return {'w': W, 'h': H, 'sets': sets}


def shades(src, art, names, base, q):
    """그늘: 무엇을 세웠을 때와 비웠을 때의 빛의 비율. 한 장에 [달, 등, 불]과 [문, 하늘, 1]을 나란히 담는다."""
    def get(n):
        z = np.load(os.path.join(src, n + '.npz'))
        a, nm = z['a'][0].astype(np.float32), list(z['names'])
        g = {k: lum(a[..., i * 3:i * 3 + 3]) for i, k in enumerate(nm)}
        g['fire'] = g['fireA'] + g['fireB']
        return g, [round(float(v), 4) for v in z['box']]
    g0, box = get(base)
    out = {}
    for n in names:
        g, _ = get(n)
        ch = []
        for k in ('moon', 'lamp', 'fire', 'door', 'sky'):
            lo = max(1e-4, np.percentile(g0[k], 90) * 0.02)
            r = np.clip((g[k] + lo) / (g0[k] + lo), 0, 1)
            ch.append(np.clip(blur(r, 1.6) * 1.02, 0, 1))
        im = np.concatenate([np.stack(ch[:3], -1), np.stack([ch[3], ch[4], np.ones_like(ch[0])], -1)], 1)
        kb = save(os.path.join(art, n + '.avif'), im, q)
        out[n] = {'box': box, 'w': im.shape[1], 'h': im.shape[0]}
        print(n, im.shape, round(kb / 1024), 'KB', '가장 짙은 그늘', [round(float(c.min()), 2) for c in ch])
    return out


def job(words, J):
    global SPEED
    keys = ('q', 'shrink', 'out', 'speed')
    a = [x for x in words if x.split('=')[0] not in keys or '=' not in x]
    opt = dict(x.split('=') for x in words if x.split('=')[0] in keys and '=' in x)
    src, art, names = a[0], a[1], a[2:]
    q, SPEED = int(opt.get('q', 60)), int(opt.get('speed', 6))
    if names[0].startswith('shade-'):
        J.setdefault('shades', {}).update(shades(src, art, names, 'shade0', q))
    elif names[0].startswith('street-'):
        for n in names:
            J['plates'][n] = plate(src, art, n, q)
    else:
        J['sheets'][opt['out']] = sheet(src, art, names, opt['out'], q, shrink=float(opt.get('shrink', 1)))


if __name__ == '__main__':
    # 여러 묶음을 +로 이어 한 번에 짓는다
    jobs, now = [], []
    for w in sys.argv[1:] + ['+']:
        if w == '+':
            jobs.append(now)
            now = []
        else:
            now.append(w)
    t, art = time.time(), jobs[0][1]
    os.makedirs(art, exist_ok=True)
    jp = os.path.join(art, 'art.json')
    J = json.load(open(jp, encoding='utf-8')) if os.path.exists(jp) else {'plates': {}, 'sheets': {}}
    for w in jobs:
        if w:
            job(w, J)
    json.dump(J, open(jp, 'w', encoding='utf-8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    print('걸린 때', round(time.time() - t), '초')
