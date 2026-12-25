# 길가에 설 사진 띠. 폭 11.5m, 높이 5.9m 판에 맞춰 자르고, 모자란 하늘은 맨 위 줄을 이어 채운다
#   python 굽기/띠자르기.py <나갈 폴더>
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
HERE = Path(__file__).resolve(); P = f'{HERE.parents[4]}/experiences/path-travel/assets/places/'; H = f'{HERE.parents[1]}/그림/한강.webp'
CUT = {'bukchon': (P + 'bukchon-hanok.jpg', 0, 960, -24, 468), 'palace': (P + 'gyeongbokgung.jpg', 0, 960, -52, 440), 'garden': (P + 'changgyeonggung.jpg', 0, 960, 560, 1052), 'mmca': (P + 'mmca-seoul.jpg', 0, 960, -14, 478), 'hangang': (H, 304, 1250, 0, 485)}
for k, (f, x0, x1, y0, y1) in CUT.items():
    im = np.asarray(Image.open(f).convert('RGB')); h = im.shape[0]
    top = np.repeat(im[:1, x0:x1], max(0, -y0), 0); a = np.concatenate([top, im[max(0, y0):min(h, y1), x0:x1]]) if len(top) else im[y0:y1, x0:x1]
    o = Image.fromarray(a).resize((1920, 985), Image.LANCZOS)
    if len(top): n = int(len(top) / (y1 - y0) * 985) + 30; s = o.crop((0, 0, 1920, n * 2)).filter(ImageFilter.GaussianBlur(70)); m = Image.linear_gradient('L').rotate(180).resize((1920, n * 2)); o.paste(s, (0, 0), m.point(lambda v: max(0, min(255, (v - 128) * 3))))
    o.save(f'{sys.argv[1]}/{k}.png'); print(k, a.shape)
