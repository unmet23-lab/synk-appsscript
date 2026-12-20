# 12-17 노야 · 유주 참고 그림: 오리지널 5종 정본(2026-12-08)에서 본체 사진과 3×2 표정표를 만든다(생김새 · 표정 참고로만).
# 사용: python make_refs.py  → ref/본체_<id>.jpg, ref/표정표_<id>.jpg
# 표정표 칸 순서는 정본 표정컷 순서(01~06)와 같다.
import os
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
CANON = 'D:/SYNK-worktrees/SYNK-appsscript/relaxed-brattain-0af587/docs/캐릭터/오리지널5종_화보_20261208'
if not os.path.isdir(CANON):
    CANON = 'C:/Users/q1212/Documents/SYNK-appsscript/docs/캐릭터/오리지널5종_화보_20261208'
CUTS = {
    'noya': ['01_chic', '02_joy', '03_surprised', '04_sleepy', '05_sassy', '06_flustered'],
    'yuzu': ['01_warm', '02_joy', '03_surprised', '04_sleepy', '05_boss11pm', '06_firm'],
}
os.makedirs(os.path.join(ROOT, 'ref'), exist_ok=True)


def on_white(path, size):
    im = Image.open(path).convert('RGBA')
    im = im.crop(im.getbbox())
    im.thumbnail((int(size * .86), int(size * .86)), Image.LANCZOS)
    bg = Image.new('RGBA', (size, size), (255, 255, 255, 255))
    bg.alpha_composite(im, ((size - im.width) // 2, (size - im.height) // 2))
    return bg.convert('RGB')


for tid, cuts in CUTS.items():
    on_white(os.path.join(CANON, '누끼', f'{tid}-cutout.webp'), 1024).save(os.path.join(ROOT, 'ref', f'본체_{tid}.jpg'), quality=92)
    cw, ch = 640, 540
    sheet = Image.new('RGB', (cw * 3 + 24, ch * 2 + 12), (255, 255, 255))
    for i, c in enumerate(cuts):
        im = Image.open(os.path.join(CANON, '기준시트', '표정컷', f'{tid}_{c}.webp')).convert('RGB').resize((cw, ch), Image.LANCZOS)
        sheet.paste(im, ((i % 3) * (cw + 12), (i // 3) * (ch + 12)))
    sheet.save(os.path.join(ROOT, 'ref', f'표정표_{tid}.jpg'), quality=90)
    print(tid, cuts)
