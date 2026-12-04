# 그림 한 곳을 잘라 눈금(원본 좌표)을 그어 크게 본다. 자리 재기용.
#   python grid.py <그림> <출력.jpg> x0 y0 x1 y1 [눈금 간격=20] [배율=3]
import sys
from PIL import Image, ImageDraw

src, out = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = map(int, sys.argv[3:7])
step = int(sys.argv[7]) if len(sys.argv) > 7 else 20
k = int(sys.argv[8]) if len(sys.argv) > 8 else 3
im = Image.open(src).convert('RGB').crop((x0, y0, x1, y1))
im = im.resize((im.width * k, im.height * k), Image.NEAREST)
d = ImageDraw.Draw(im)
for x in range((x0 // step + 1) * step, x1, step):
    X = (x - x0) * k
    d.line((X, 0, X, im.height), fill=(0, 255, 255) if x % (step * 5) == 0 else (0, 140, 140), width=1)
    if x % (step * 5) == 0:
        d.text((X + 2, 2), str(x), fill=(255, 255, 0))
for y in range((y0 // step + 1) * step, y1, step):
    Y = (y - y0) * k
    d.line((0, Y, im.width, Y), fill=(0, 255, 255) if y % (step * 5) == 0 else (0, 140, 140), width=1)
    if y % (step * 5) == 0:
        d.text((2, Y + 2), str(y), fill=(255, 255, 0))
im.save(out, quality=90)
print(out, im.size)
