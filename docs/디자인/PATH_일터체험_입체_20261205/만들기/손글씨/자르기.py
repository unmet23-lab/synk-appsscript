# Seedream이 그린 손글씨 판을 칸마다 잘라, 검은 잉크만 남긴 투명 PNG로 만든다.
#   python -I -X utf8 자르기.py <손글씨 판 png> <나갈 폴더> [칸.json] [모음 이름]
# 칸.json은 원고만들기.py와 같다(없으면 첫 묶음 3×3). 판의 크기와 상관없이 원고와 같은 칸으로 나눈다.
# 잉크는 검정(0,0,0)이고 투명도가 곧 잉크의 진하기다. 블렌더에서는 투명도를 가림으로 쓰고 색은 재질에서 정한다.
import sys, os, importlib.util
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('원고', os.path.join(HERE, '원고만들기.py'))
원고 = importlib.util.module_from_spec(spec); spec.loader.exec_module(원고)

src, out = sys.argv[1], sys.argv[2]
(cols, rows), cells = 원고.load(sys.argv[3] if len(sys.argv) > 3 else None)
SHEET = sys.argv[4] if len(sys.argv) > 4 else '_모음.png'
os.makedirs(out, exist_ok=True)
BG, INK = 200, 70   # 이보다 밝으면 종이(투명), 이보다 어두우면 잉크(불투명)

im = Image.open(src).convert('L')
W, H = im.size
cw, ch = W / cols, H / rows
lut = [0 if v >= BG else 255 if v <= INK else round(255 * (BG - v) / (BG - INK)) for v in range(256)]
alpha_all = im.point(lut)
made = []
for i, (key, text) in enumerate(cells):
    cx0, cy0 = int((i % cols) * cw), int((i // cols) * ch)
    cell = alpha_all.crop((cx0, cy0, int(cx0 + cw), int(cy0 + ch)))
    box = cell.point(lambda a: 255 if a > 40 else 0).getbbox()
    if not box:
        raise SystemExit(f'{key}: 잉크를 못 찾음')
    pad = int(max(box[2] - box[0], box[3] - box[1]) * 0.04)
    box = (max(0, box[0] - pad), max(0, box[1] - pad), min(cell.width, box[2] + pad), min(cell.height, box[3] + pad))
    a = cell.crop(box)
    rgba = Image.new('RGBA', a.size, (0, 0, 0, 0))
    rgba.putalpha(a)
    rgba.save(os.path.join(out, key + '.png'))
    made.append(rgba)
    print(f'{key:24s} {text.replace(chr(10), "/"):12s} {rgba.size[0]}×{rgba.size[1]}')

# 확인용 모음: 밝은 종이와 어두운 판 위에 한 줄씩
rows_img = []
for rgba in made:
    h = 120
    s = rgba.resize((max(1, round(rgba.width * h / rgba.height)), h), Image.LANCZOS)
    light = Image.new('RGBA', (s.width + 40, h + 20), (247, 243, 236, 255)); light.alpha_composite(s, (20, 10))
    inv = Image.new('RGBA', s.size, (236, 235, 230, 0)); inv.putalpha(s.getchannel('A'))
    dark = Image.new('RGBA', (s.width + 40, h + 20), (52, 56, 64, 255)); dark.alpha_composite(inv, (20, 10))
    row = Image.new('RGBA', (light.width + dark.width + 10, h + 20), (255, 255, 255, 255))
    row.alpha_composite(light, (0, 0)); row.alpha_composite(dark, (light.width + 10, 0))
    rows_img.append(row)
sheet = Image.new('RGBA', (max(r.width for r in rows_img), sum(r.height + 8 for r in rows_img)), (255, 255, 255, 255))
y = 0
for r in rows_img:
    sheet.alpha_composite(r, (0, y)); y += r.height + 8
sheet.convert('RGB').save(os.path.join(out, SHEET))
print('모음', SHEET, sheet.size)
