"""따로 구운 겹을 고르는 화면이 읽는 그림으로 바꾼다. python -X utf8 mkdress.py [none|walnut|bakery|rooms|thumbs …]"""
import os, shutil, sys
import numpy as np
from PIL import Image, ImageFilter
D = 'D:/SYNK_tmp/solio-roomset-20261224/'
O, APP = D + 'app/desktop/assets/dress/', D + 'app/desktop/assets/office3d/'
os.makedirs(O, exist_ok=True)
rd = lambda p, m='RGB': np.asarray(Image.open(p).convert(m), np.float32) / 255
png = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


def wear(n):
    """rgba는 그대로, 그림자는 비율로. 달라지지 않은 자리는 꼭 흰색이어야 방이 어두워지지 않는다"""
    s, b = rd(D + f'out/L_{n}.png/shade.png'), rd(D + 'out/L_none.png/bare.png')
    q = np.clip((s + .004) / (b + .004), 0, 1)
    q = np.asarray(png(q).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255
    g = q.mean(2, keepdims=True)
    q = g + (q - g) * .5                                   # 기본 방에서 튕긴 빛의 색은 반만 남긴다
    q = np.where(g > .97, 1, q + (1 - q) * np.clip((g - .90) / .07, 0, 1))
    w = q.shape[1]; edge = np.clip((w - 1 - np.arange(w)) / 190, 0, 1)[None, :, None]; edge = edge * edge * (3 - 2 * edge)   # 방 끝을 넘는 긴 그림자는 옅어지며 끝난다
    q = 1 - (1 - q) * edge
    png(q).save(O + f'shade_{n}.webp', quality=88, method=4)
    Image.open(D + f'out/L_{n}.png/rgba.png').save(O + f'who_{n}.webp', quality=91, alpha_quality=95, method=4, exact=False)
    print(n, '그림자 자리', round(float((q.mean(2) < .97).mean()) * 100, 1), '%', os.path.getsize(O + f'who_{n}.webp') // 1024, 'KB')


def rooms():
    for a, b in (('plate', 'room'), ('edge', 'edge'), ('wall', 'wall')):
        shutil.copy(APP + f'{a}.webp', O + f'{b}_base.webp')
        for s in ('walnut', 'bakery'):
            shutil.copy(D + f'web/{a}_{s}.webp', O + f'{b}_{s}.webp')


def flat(room, n):
    r = rd(O + f'who_{n}.webp', 'RGBA')
    return rd(O + f'room_{room}.webp') * rd(O + f'shade_{n}.webp') * (1 - r[..., 3:]) + r[..., :3] * r[..., 3:]


def thumbs():
    k = 3200 / 1920
    cut = lambda a, x, y, w: png(a).crop((round(x * k), round(y * k), round((x + w) * k), round((y + w / 1.56) * k))).resize((444, round(444 / 1.56)), Image.LANCZOS)
    for r in ('base', 'walnut', 'bakery'):
        cut(rd(O + f'room_{r}.webp'), 528, 96, 1390).save(O + f'pick_room_{r}.webp', quality=90)
    for n in ('none', 'walnut', 'bakery'):
        cut(flat('base', n), 1010, 180, 700).save(O + f'pick_wear_{n}.webp', quality=90)


for a in sys.argv[1:]:
    {'rooms': rooms, 'thumbs': thumbs}.get(a, lambda: wear(a))()
