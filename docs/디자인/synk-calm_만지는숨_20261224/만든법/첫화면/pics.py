# 새로 찍은 정지 그림을 들어갈 때 쓰는 큰 그림과 비교해 보기의 작은 그림으로 담는다: python pics.py <찍은 그림 폴더> <시안 폴더> [방…]
import sys, os
from PIL import Image
T, B = sys.argv[1] + '/', sys.argv[2]
for r in sys.argv[3:] or ('curtain', 'hyeon', 'noya'):
    for suf, wide in (('', 780), ('-pc', 1600), ('-pc20', 1600), ('-pc43', 1440)):
        a = Image.open(f'{T}{r}{suf}.png').convert('RGB'); old = Image.open(f'{B}/loops/{r}{suf}.webp').size if os.path.exists(f'{B}/loops/{r}{suf}.webp') else None
        a = a.resize((wide, round(a.height * wide / a.width)), Image.LANCZOS) if a.width != wide else a; a.save(f'{B}/loops/{r}{suf}.webp', quality=84, method=6); print(r + suf, a.size, '전', old, os.path.getsize(f'{B}/loops/{r}{suf}.webp') // 1024, 'KB', '밝기', round(sum(a.convert('L').resize((40, 40)).getdata()) / 1600, 1))
R = 216 / 312; box = {'dawn': ('dawn', 60, 372, 720), 'hyeon': ('hyeon', 60, 440, 720), 'dusk': ('dusk', 60, 340, 720), 'noya': ('noya-night', 0, 648, 780)}
for k, (f, x, y, w) in box.items():
    if not os.path.exists(f'{T}{f}.png'): continue
    a = Image.open(f'{T}{f}.png').convert('RGB').crop((x, y, x + w, int(y + w * R))).resize((624, 432), Image.LANCZOS); a.save(f'{B}/img/four-{k}.webp', quality=84, method=6); print('작은 그림', k)
