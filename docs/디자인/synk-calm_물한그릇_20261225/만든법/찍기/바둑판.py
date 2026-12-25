# 이어진 장면을 바둑판으로 놓는다:  python 바둑판.py <폴더> <앞이름> <나갈 파일> [한 줄에 몇 장] [한 장의 너비]
import sys, glob
from PIL import Image
d, kind, out = sys.argv[1:4]
n, w = int(sys.argv[4]) if len(sys.argv) > 4 else 7, int(sys.argv[5]) if len(sys.argv) > 5 else 260
ims = [Image.open(f).convert('RGB') for f in sorted(glob.glob(f'{d}/{kind}_*.png'))]
h = round(ims[0].height * w / ims[0].width)
s = Image.new('RGB', (n * (w + 6) - 6, -(-len(ims) // n) * (h + 6) - 6), (128, 0, 60))
for i, m in enumerate(ims): s.paste(m.resize((w, h), Image.LANCZOS), (i % n * (w + 6), i // n * (h + 6)))
s.save(out); print(out, s.size)
