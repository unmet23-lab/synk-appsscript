# 화면 글자 곁의 펠트 조각과 끝 장면의 지도. 구운 빛 셋(달, 따뜻한 등, 창)을 여기서 미리 섞어 납작한 그림으로 낸다.
#   python experiences/synk-rally/build/hud.py <굽기 폴더>
import os, sys
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '../assets')
MOON, LAMP, SHOP = np.array([.46, .62, 1.0]) * .62, np.array([1.0, .76, .50]) * 1.35, np.array([1.0, .74, .46]) * 1.2


def grade(c): c = np.maximum(c, 0); return np.clip(c * (1 + c * .11) / (1 + c * .62), 0, 1) ** (1 / 2.2)


def lit(name, moon, lamp, shop):
    z = np.load(f'{SRC}/{name}.npz'); b, l = z['0_base'].astype(np.float32), z['0_light'].astype(np.float32); a = np.clip(b[..., 3:4], 0, 1); rgb = b[..., :3] / np.maximum(a, 1e-3)
    return np.concatenate([grade(rgb * (l[..., :1] * MOON * moon + l[..., 1:2] * LAMP * lamp + l[..., 2:3] * SHOP * shop)), np.clip((a - .04) * 1.08, 0, 1)], -1)


def save(img, out, width, q=84):
    im = Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype('u1'), 'RGBA'); bb = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox() if out.startswith('hud') or out in ('map-stitch.webp',) else None; im = im.crop(bb) if bb else im
    h = round(im.height * width / im.width); p = im.convert('RGBa').resize((width, h), Image.LANCZOS).convert('RGBA'); path = os.path.join(OUT, out); p.save(path, quality=q, method=6, alpha_quality=90); print(out, p.size, os.path.getsize(path))


if __name__ == '__main__':
    for k in ('L', 'R', 'slow', 'fast'): save(lit(f'arrow-{k}', .55, 1.0, 0), f'hud-{k}.webp', 190 if k in 'LR' else 168)
    save(lit('arrow-dot', .55, 1.0, 0), 'hud-dot.webp', 160)
    save(lit('map-board', 1.0, 0, 0), 'map-night.webp', 860, 76); save(lit('map-board', .55, .92, 1.0), 'map-lit.webp', 860, 78)
    save(lit('map-bulb', .5, .5, 1.25), 'map-on.webp', 110); save(lit('map-bulb', .85, .0, 0), 'map-off.webp', 110); save(lit('map-stitch', .6, 1.0, 0), 'map-stitch.webp', 90); save(lit('map-car', .55, 1.0, 0), 'map-car.webp', 170)
