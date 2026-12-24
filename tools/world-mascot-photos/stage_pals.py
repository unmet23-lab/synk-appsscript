"""synk.im 엔터테인먼트 첫 무대에 서는 친구 여섯의 그림(ent-pal-<이름>-<날짜>.webp)을 정본 누끼로 만든다.

python -X utf8 tools/world-mascot-photos/stage_pals.py <나갈 폴더> [날짜 꼬리표]

무대는 흰 바탕에 부드러운 정면 빛이다. 몽글, 노야, 솔리오는 밝은 방에서 다시 찍은 누끼(<이름>-cutout-bright.webp)를 쓴다.
1400x788 화보의 누끼는 옆빛이 세서 뒤에 선 사람들과 빛이 어긋나 보였다(2026-12-24 견줌).
누끼는 흰 바탕과 색이 닮은 털 끝에 배경색이 묻어 있어, 가장자리만 살짝 깎고 안쪽 색으로 되칠한다. 그림자는 발에 붙는 짙은 것과 넓고 옅은 것 두 겹이다.
BOX는 앞서 쓰던 그림에서 잰 몸의 자리(780x520 칸)라 페이지의 짜임과 크기 값을 고치지 않아도 된다.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'docs', '캐릭터', '오리지널5종_화보_20261208', '누끼')
OUT, TAG = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else '20261224'
S = 2
W, H = 780 * S, 520 * S
BOX = {'mongle': (244, 136, 336, 344), 'noya': (242, 23, 328, 453), 'solio': (260, 27, 303, 303),
       'yuzu': (268, 25, 298, 446), 'bito': (275, 110, 272, 358), 'moru': (222, 23, 381, 424)}
BRIGHT = ('mongle', 'noya', 'solio')
GAMMA = {'mongle': 1.04, 'noya': .96, 'solio': .97}


def clean_edge(im, cut, reach):
    """가장자리에 묻은 배경색을 걷는다. 테두리를 cut만큼 깎고, 남은 가장자리의 색을 안쪽 색으로 바꾼다"""
    a = im.getchannel('A')
    inner = a.point(lambda v: 255 if v > 250 else 0).filter(ImageFilter.MinFilter(2 * reach + 1))
    arr = np.asarray(im.convert('RGB')).astype(np.float32)
    m = (np.asarray(inner) > 0).astype(np.float32)
    num, den = arr * m[..., None], m.copy()
    out, got = arr.copy(), m > 0
    for r in (reach, reach * 2, reach * 4):     # 가까운 안쪽 색부터 채운다
        k = ImageFilter.GaussianBlur(r)
        d = np.asarray(Image.fromarray((den * 255).astype(np.uint8)).filter(k)).astype(np.float32) / 255
        c = np.stack([np.asarray(Image.fromarray(num[..., i].clip(0, 255).astype(np.uint8)).filter(k)).astype(np.float32) for i in range(3)], -1)
        ok = (~got) & (d > .02)
        out[ok] = (c[ok] / d[ok][:, None]).clip(0, 255)
        got |= ok
    lum = arr.mean(-1, keepdims=True) - out.mean(-1, keepdims=True)      # 털의 결이 남도록 원래 밝기 차이를 절반만 되돌린다
    out = np.where((m == 0)[..., None], (out + lum.clip(-26, 26) * .5).clip(0, 255), arr)
    na = ImageChops.darker(a, a.filter(ImageFilter.MinFilter(2 * cut + 1)).filter(ImageFilter.GaussianBlur(.8)))
    res = Image.fromarray(out.astype(np.uint8)).convert('RGBA')
    res.putalpha(na)
    return res


def tone(im, gamma=1.0, sat=1.0):
    x = (np.asarray(im.convert('RGB')).astype(np.float32) / 255) ** gamma
    g = (x * np.array([.299, .587, .114], np.float32)).sum(-1, keepdims=True)
    r = Image.fromarray(((g + (x - g) * sat).clip(0, 1) * 255).astype(np.uint8)).convert('RGBA')
    r.putalpha(im.getchannel('A'))
    return r


def shadow(layer, cx, cy, rx, ry, dark, blur):
    m = Image.new('L', layer.size, 0)
    ImageDraw.Draw(m).ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=dark)
    layer.putalpha(ImageChops.lighter(layer.getchannel('A'), m.filter(ImageFilter.GaussianBlur(blur))))


os.makedirs(OUT, exist_ok=True)
for n, (left, up, pw, ph) in BOX.items():
    im = Image.open(os.path.join(BASE, f'{n}-cutout{"-bright" if n in BRIGHT else ""}.webp')).convert('RGBA')
    if n in BRIGHT:
        im = tone(clean_edge(im, 1, 3), GAMMA[n], 1.06 if n == 'mongle' else 1.0)
    im = im.crop(im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox())
    h = ph * S
    w = round(im.width * h / im.height)
    im = im.resize((w, h), Image.LANCZOS)
    cx, foot = (left + pw / 2) * S, (up + ph) * S
    cv = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    if n == 'solio':                                  # 떠 있는 공은 그림자만 바닥에 둔다
        shadow(cv, cx + 10 * S, 438 * S, w * .46, 9 * S, 84, 17 * S)
        shadow(cv, cx + 6 * S, 438 * S, w * .27, 5 * S, 88, 9 * S)
    else:
        shadow(cv, cx + 14 * S, foot - 8 * S, w * .56, 11 * S, 66, 16 * S)
        shadow(cv, cx + 3 * S, foot - 7 * S, w * .43, 6 * S, 150, 7 * S)
    cv.alpha_composite(im, (round(cx - w / 2), round(foot - h)))
    p = os.path.join(OUT, f'ent-pal-{n}-{TAG}.webp')
    cv.save(p, quality=90, method=5)
    print(n, im.size, os.path.getsize(p) // 1024, 'KB')
