"""작은 모형 사무실의 화면이 쓰는 멈춘 그림을 만든다.

python 화면그림.py <나갈 폴더> <벌> <방.png> [친구 폴더 --그늘 <표.npz>]    room_<벌>.webp. 친구 폴더를 주면 고를 때 보이는 작은 그림 set_<벌>.webp도(저녁 방은 고르는 그림이 없으니 <벌>_eve만 주고 비워 둔다)
python 화면그림.py <나갈 폴더> --자리 <친구 폴더>            layout.json(친구마다 그림의 자리와 누르는 자리)

작은 그림은 방에 친구들의 첫 장을 뒤에서 앞 차례로 얹고 모형만 남겨 자른 것이다. 영상을 묶을 때와 같은 표를 줘야 그림자의 진하기가 앱과 같다.
"""
import glob, json, os, sys
import cv2
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from 묶기_모형 import BOX, Shade, clean, edges, membrane, settle, wipe

ORDER = ('mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio')      # 뒤에서 앞. 유주의 긴 그림자가 모루의 몸 위로 오지 않게 유주가 먼저다
MODEL = (520, 110, 3340, 1930)                                  # 3840 그림에서 모형이 차지하는 자리


def first(d, c, pose='work', at=0, tab=''):
    x0, y0, x1, y1 = json.load(open(f'{d}/{c}/crop.json'))['crop']
    raw = np.asarray(Image.open(sorted(glob.glob(f'{d}/{c}/{pose}/*.png'))[at]).convert('RGBA'))
    if (y1 - y0) - raw.shape[0] == 1:
        raw = np.concatenate([raw[:1], raw])
    a = raw.astype(np.float32) / 255
    A = wipe(a) if tab else a[..., 3]
    H = membrane(*edges(A))
    return (x0, y0, x1, y1), settle(raw, A, H, Shade(tab, (x0, y0, x1, y1))) if tab else clean(a, H)      # 곱해 둔 색과 알파


def stack(room, d, tab):
    im = np.asarray(Image.open(room).convert('RGBA'), np.float32) / 255
    out = np.dstack([im[..., :3] * im[..., 3:], im[..., 3]])
    for c in ORDER:
        (x0, y0, x1, y1), p = first(d, c, tab=tab)
        s = out[y0:y1, x0:x1]
        out[y0:y1, x0:x1] = p + s * (1 - p[..., 3:])
    return out


def calm(im):
    """어두운 방의 러그에서 홀로 하얗게 반짝이는 털끝을 둘레의 털로 덮는다. 둘레가 고른 자리의 아주 작은 점만 고치니 종이와 물건의 모서리는 그대로다"""
    a = np.asarray(im).copy()
    L = (a[..., :3] @ np.array([0.2126, 0.7152, 0.0722])).astype(np.float32)
    up = L - cv2.medianBlur(L.round().astype(np.uint8), 21)
    y, x = np.mgrid[:L.shape[0], :L.shape[1]]
    c, s = np.cos(np.deg2rad(13.5)), np.sin(np.deg2rad(13.5))
    rug = (((x - 1715) * c + (y - 1360) * s) / 680) ** 2 + ((-(x - 1715) * s + (y - 1360) * c) / 215) ** 2 < 1
    n, lab, st, _ = cv2.connectedComponentsWithStats(((up > 38) & rug).astype(np.uint8))
    bad = np.zeros(L.shape, np.uint8)
    for i in range(1, n):
        X, Y, w, h, size = st[i]
        if size > 12:
            continue
        box, ring = np.s_[Y:Y + h, X:X + w], L[max(0, Y - 9):Y + h + 9, max(0, X - 9):X + w + 9]
        if up[box].max() > 80 and np.percentile(ring, 90) - np.percentile(ring, 10) < 40:
            bad[box] |= lab[box] == i
    m = cv2.dilate(bad, np.ones((5, 5), np.uint8))
    a[..., :3] = np.where(m[..., None] > 0, cv2.inpaint(a[..., :3], m, 4, cv2.INPAINT_TELEA), a[..., :3])
    print('덮은 점', int(cv2.connectedComponents(bad)[0]) - 1)
    return Image.fromarray(a)


def straight(p):
    a = p[..., 3:]
    return Image.fromarray((np.dstack([np.where(a > 0, p[..., :3] / np.maximum(a, 1e-4), 0), a]) * 255).round().clip(0, 255).astype(np.uint8), 'RGBA')


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    if sys.argv[2] == '--자리':
        d, box, body = sys.argv[3], {}, {}
        for c in ORDER:
            b, p = first(d, c, 'idle')
            y, x = np.where(p[..., 3] > 0.93)
            box[c] = list(BOX.get(c, b))
            body[c] = [int(b[0] + x.min()), int(b[1] + y.min()), int(b[0] + x.max()) + 1, int(b[1] + y.max()) + 1]
        json.dump(dict(size=[3840, 2160], model=list(MODEL), box=box, body=body), open(out + '/layout.json', 'w'), indent=1)
        print('자리', box, body)
    else:
        name, room, *d = sys.argv[2:5]
        if d and sys.argv[5:6] != ['--그늘']:
            sys.exit('친구 폴더를 주면 --그늘 <표.npz>도 준다. 표는 굽기.sh shade로 만든다')
        im, eve = Image.open(room).convert('RGBA'), name.endswith('_eve')          # 어두운 방은 뭉개진 결과 띠가 더 잘 보여 품질을 올려 담는다
        (calm(im) if eve else im).save(f'{out}/room_{name}.webp', quality=94 if eve else 88, alpha_quality=95, method=6)
        if d:
            t = straight(stack(room, d[0], sys.argv[6])).crop(MODEL)
            t.resize((640, round(640 * t.height / t.width)), Image.LANCZOS).save(f'{out}/set_{name}.webp', quality=86, method=6)
        print(*[f'{k}_{name} {os.path.getsize(f"{out}/{k}_{name}.webp") // 1024}KB' for k in ('room', 'set')[:1 + len(d)]])
