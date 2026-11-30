# 책 렌더에 입힐 인쇄면을 PNG로 만든다(2026-11-30, 가 「띠지」 2판).
#   python -X utf8 인쇄면.py <나갈 폴더>
# 표지 앞면 · 책등의 박(금박) 글자 가림판, 띠지 셋(지켜보세요 · 바꾸세요 · 그대로 두세요)의 인쇄면.
# 글자는 그림으로 찍어 3D에 입힌다(한글 글자를 3D 글꼴로 뽑지 않는다). 1mm = 10px.
# 표지 글은 실제 책 표지를 받기 전의 자리 그림이다. 받으면 이 파일의 표지 그림만 바꾼다.
import os
import sys

from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
SERIF = 'C:/Windows/Fonts/NotoSerifKR-VF.ttf'
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '../../../../..'))
SUIT_SB = os.path.join(REPO, 'docs/브랜드_폰트/SUIT/SUIT-SemiBold.otf')
SUIT_XB = os.path.join(REPO, 'docs/브랜드_폰트/SUIT/SUIT-ExtraBold.otf')
MM = 10


def serif(px, weight):
    f = ImageFont.truetype(SERIF, px)
    f.set_variation_by_axes([weight])
    return f


def tracked(d, xy, text, font, fill, track=0.0):
    """자간(track: 글자 크기에 대한 비율)을 주어 한 줄을 찍는다."""
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill)
        x += d.textlength(ch, font=font) + track * font.size
    return x


# ── 표지 앞면(150 × 210mm): 박 글자만 흰색, 나머지는 투명. 블렌더가 흰 자리를 금박으로 바꾼다 ──
W, H = 150 * MM, 210 * MM
cover = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(cover)
t = serif(118, 560)
y = 22 * MM
for line in ['실전 AI &', '바이브 코딩', '매뉴얼']:
    tracked(d, (16 * MM, y), line, t, 255, -0.035)
    y += 146
d.rectangle((16 * MM, y + 46, 16 * MM + 260, y + 50), fill=255)
mark = ImageFont.truetype(SUIT_XB, 44)
tracked(d, (16 * MM, H - 22 * MM), 'SYNK', mark, 255, 0.12)
cover.save(os.path.join(OUT, 'cover_foil.png'))

# ── 책등(28 × 210mm): 위에서 아래로 읽는 세로 글 ──
SW = 28 * MM
spine = Image.new('L', (H, SW), 0)   # 가로로 찍은 뒤 돌린다
d = ImageDraw.Draw(spine)
st = serif(96, 560)
tracked(d, (18 * MM, (SW - 120) // 2), '실전 AI & 바이브 코딩 매뉴얼', st, 255, -0.03)
tracked(d, (H - 30 * MM, (SW - 50) // 2), 'SYNK', ImageFont.truetype(SUIT_XB, 46), 255, 0.12)
spine.rotate(-90, expand=True).save(os.path.join(OUT, 'spine_foil.png'))

# ── 띠지 앞면(152 × 70mm): 판결 한 마디를 크게, 위에 작은 머리글. 검은 잉크로 찍는다 ──
BANDS = {
    'watch': ('#F3C443', '지켜보세요'),
    'change': ('#EE5A40', '바꾸세요'),
    'keep': ('#5FA640', '그대로 두세요'),
}
BW, BH = 152 * MM, 70 * MM
for key, (color, word) in BANDS.items():
    im = Image.new('RGB', (BW, BH), color)
    d = ImageDraw.Draw(im)
    tracked(d, (16 * MM, 12 * MM), '이번 주 안내', ImageFont.truetype(SUIT_SB, 50), '#1C1B16', -0.01)
    big = serif(214 if len(word) <= 5 else 186, 620)
    tracked(d, (15 * MM, 25 * MM), word, big, '#1C1B16', -0.045)   # 띠 아래 잔글씨 줄은 두지 않는다(작게 찍히면 뭉개진다)
    im.save(os.path.join(OUT, f'band_{key}.png'))
    # 띠지 책등 면(28 × 70mm): 판결 낱말만 세로로
    sp = Image.new('RGB', (BH, 28 * MM), color)
    d = ImageDraw.Draw(sp)
    tracked(d, (8 * MM, 7 * MM), word, serif(110, 620), '#1C1B16', -0.04)
    sp.rotate(-90, expand=True).save(os.path.join(OUT, f'band_{key}_spine.png'))
print('인쇄면', OUT)
