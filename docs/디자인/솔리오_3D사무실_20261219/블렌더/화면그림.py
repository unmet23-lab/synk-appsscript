"""작은 모형 사무실의 화면이 쓰는 멈춘 그림을 만든다.

python 화면그림.py <나갈 폴더> <벌> <방.png> <친구 폴더>    room_<벌>.webp와 고를 때 보이는 작은 그림 set_<벌>.webp
python 화면그림.py <나갈 폴더> --자리 <친구 폴더>            layout.json(친구마다 그림의 자리와 누르는 자리)

작은 그림은 방에 친구들의 첫 장을 뒤에서 앞 차례로 얹고 모형만 남겨 자른 것이다.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from 묶기_모형 import BOX, clean, edges, membrane

ORDER = ('mongle', 'yuzu', 'moru', 'noya', 'bito', 'solio')      # 뒤에서 앞. 유주의 긴 그림자가 모루의 몸 위로 오지 않게 유주가 먼저다
MODEL = (520, 110, 3340, 1930)                                  # 3840 그림에서 모형이 차지하는 자리


def first(d, c, pose='work', at=0):
    x0, y0, x1, y1 = json.load(open(f'{d}/{c}/crop.json'))['crop']
    a = np.asarray(Image.open(sorted(glob.glob(f'{d}/{c}/{pose}/*.png'))[at]).convert('RGBA'), np.float32) / 255
    if (y1 - y0) - a.shape[0] == 1:
        a = np.concatenate([a[:1], a])
    return (x0, y0, x1, y1), clean(a, membrane(*edges(a[..., 3])))      # 곱해 둔 색과 알파


def stack(room, d):
    im = np.asarray(Image.open(room).convert('RGBA'), np.float32) / 255
    out = np.dstack([im[..., :3] * im[..., 3:], im[..., 3]])
    for c in ORDER:
        (x0, y0, x1, y1), p = first(d, c)
        s = out[y0:y1, x0:x1]
        out[y0:y1, x0:x1] = p + s * (1 - p[..., 3:])
    return out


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
        name, room, d = sys.argv[2:5]
        Image.open(room).convert('RGBA').save(f'{out}/room_{name}.webp', quality=88, alpha_quality=95, method=6)
        t = straight(stack(room, d)).crop(MODEL)
        t.resize((640, round(640 * t.height / t.width)), Image.LANCZOS).save(f'{out}/set_{name}.webp', quality=86, method=6)
        print(name, os.path.getsize(f'{out}/room_{name}.webp') // 1024, 'KB', os.path.getsize(f'{out}/set_{name}.webp') // 1024, 'KB')
