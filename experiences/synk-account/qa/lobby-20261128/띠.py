# 움직임 낱장(캡처/움직임/<이름>_<ms>.png)을 이름마다 가로 띠 한 장(캡처/움직임_<이름>.png)으로 잇는다
import glob, os, collections
from PIL import Image, ImageDraw, ImageFont
here = os.path.dirname(os.path.abspath(__file__))
groups = collections.defaultdict(list)
for f in sorted(glob.glob(os.path.join(here, 'out', '움직임', '*.png'))):
    name, ms = os.path.basename(f)[:-4].rsplit('_', 1)
    groups[name].append((int(ms), f))
try: font = ImageFont.truetype('arial.ttf', 20)
except OSError: font = ImageFont.load_default()
for name, items in groups.items():
    W = 480; ims = []
    for ms, f in items:
        im = Image.open(f).convert('RGB'); im = im.resize((W, round(im.size[1] * W / im.size[0])), Image.LANCZOS)
        d = ImageDraw.Draw(im); h = im.size[1]; d.rectangle((0, h - 30, 92, h), fill=(20, 20, 20)); d.text((8, h - 26), f'{ms}ms', fill=(254, 208, 39), font=font); ims.append(im)
    strip = Image.new('RGB', (W * len(ims) + 4 * (len(ims) - 1), ims[0].size[1]), (128, 128, 128))
    for i, im in enumerate(ims): strip.paste(im, (i * (W + 4), 0))
    strip.save(os.path.join(here, 'out', f'움직임_{name}.png')); print(name, len(ims))
