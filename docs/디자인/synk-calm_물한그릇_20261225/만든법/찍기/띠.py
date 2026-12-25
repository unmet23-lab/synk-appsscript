# 찍은 그림을 한 줄로 잇는다:  python 띠.py <폴더> <앞이름> <나갈 파일> [한 장의 높이] [골라낼 번호,…]
import sys, glob, os
from PIL import Image
d, kind, out = sys.argv[1:4]
H = int(sys.argv[4]) if len(sys.argv) > 4 else 760
pick = sys.argv[5].split(',') if len(sys.argv) > 5 else None
fs = [f for f in sorted(glob.glob(f'{d}/{kind}_*.png')) if not pick or os.path.basename(f)[len(kind) + 1:-4].split('_')[0] in pick]
ims = [Image.open(f).convert('RGB') for f in fs]
ims = [i.resize((round(i.width * H / i.height), H), Image.LANCZOS) for i in ims]
s = Image.new('RGB', (sum(i.width + 10 for i in ims) - 10, H), (128, 0, 60))
x = 0
for i in ims: s.paste(i, (x, 0)); x += i.width + 10
s.save(out); print(out, s.size)
