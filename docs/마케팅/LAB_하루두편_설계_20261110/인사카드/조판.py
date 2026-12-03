"""인사 카드 조판 원고 — 흰 바탕 1400x1000에 세 줄(인사말 · 한글 나라 이름 · 읽는 법)을 SUIT로 찍는다(2026-11-14).

    python -X utf8 조판.py <낼 파일.jpg> "<첫 줄>" "<둘째 줄>" "<셋째 줄>" [--둘째크기 330]

굽기의 첫 참고 그림이다(README 「새 나라를 더할 때」 1). 색은 「미안」 편 조판에서 잰 값이다: 첫 줄과 셋째 줄 (41,27,18), 둘째 줄 (248,105,88).
기본 크기는 첫 줄 190 · 둘째 줄 330 · 셋째 줄 120이다. 줄이 한 줄 폭(W - 100 = 1300px)을 넘으면 그 줄만 저절로 줄여 한 줄에 둔다
(12-03 — 「우즈베키스탄!」 · 「u-jeu-be-ki-seu-tan」처럼 긴 나라 이름과 로마자도 --둘째크기를 손으로 넘기지 않아도 된다. 줄이 꺾이면 구운 글자도 꺾인다).
--둘째크기를 주면 그 크기에서 시작하고, 그래도 폭을 넘으면 안전하게 줄인다. 「호주!」 · 「멕시코!」 같은 짧은 이름은 기본 크기 그대로다.
SUIT에는 「¡」가 없어서 첫 줄이 「¡」로 시작하면 같은 글꼴의 「!」를 뒤집어 그린다.
SUIT에는 「à」 · 「á」 같은 라틴 확장 글자도 없다(12-03 — 「Xin chào」 · 「Olá」). 첫 줄이나 셋째 줄에 그런 글자가 있으면 그 줄 전체를
InterTight Bold로 찍는다(글자마다 섞으면 굵기와 기준선이 어긋난다). 크기는 SUIT와 대문자 높이가 같아지게 맞춘다.
SUIT에 있는지는 fontTools가 있으면 글꼴의 cmap으로, 없으면 SUIT가 가진 범위(ASCII · 한글 — 맨 앞 「¡」만 뒤집은 「!」) 밖의 글자인지로 가린다.
fontTools가 없을 때 InterTight도 허용 라틴 범위(ASCII · Latin-1 · 라틴 확장 A/B · 베트남어 확장 · 일반 문장부호) 밖의 글자가 있으면 멈춘다.
"""
import os
import re
import sys
import unicodedata

from PIL import Image, ImageDraw, ImageFont

글꼴뿌리 = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '브랜드_폰트')
ROOT = os.path.join(글꼴뿌리, 'SUIT') + os.sep
LATIN = os.path.join(글꼴뿌리, 'InterTight', 'InterTight-Bold.ttf')  # SUIT에 없는 라틴 확장 글자를 찍는 글꼴
# fontTools가 없을 때 쓰는 SUIT 범위 밖 글자. 「¡」도 SUIT에 없다 — 맨 앞 「¡」 하나만 뒤집은 「!」로 그리니 글리프없나()가 그것만 빼고 본다
SUIT밖 = re.compile(r'[^\x00-\x7F가-힣ㄱ-ㅎㅏ-ㅣ]')
# fontTools가 없을 때 쓰는 InterTight Bold 범위 밖 글자(12-03 교차 검수 CA9) — ASCII · Latin-1 · 라틴 확장 A/B · 베트남어 라틴 확장 추가 · 일반 문장부호만 받는다.
# 데바나가리(नमस्ते) · 태국어 · 키릴 · 한글이 들어오면 두부로 찍지 않고 멈춘다
# 12-04 r2: 우즈베크어 오키나 「ʻ」(U+02BB) · 「ʼ」(U+02BC)도 받는다 — InterTight Bold cmap에 두 글리프가 있다(Oʻzbekiston)
LATIN밖 = re.compile(r'[^ -~ -ÿĀ-ɏ\u02bb\u02bcḀ-ỿ‐-‧]')
opt, args, i = {}, [], 1
while i < len(sys.argv):
    if sys.argv[i].startswith('--'):
        opt[sys.argv[i]] = sys.argv[i + 1]
        i += 2
    else:
        args.append(sys.argv[i])
        i += 1
out, l1, l2, l3 = args
# 12-04 r2: 받자마자 NFC로 — 「Xin chào」(a + 결합 억음)처럼 풀어 쓴 글은 SUIT · InterTight cmap에 없는 결합 부호로 보여 두부나 멈춤이 된다
l1, l2, l3 = (unicodedata.normalize('NFC', t) for t in (l1, l2, l3))
s2 = int(opt.get('--둘째크기', 330))
W, H = 1400, 1000
LIMIT = W - 100  # 한 줄에 둘 폭(1300px)
DARK, CORAL = (41, 27, 18), (248, 105, 88)
im = Image.new('RGB', (W, H), (255, 255, 255))
d = ImageDraw.Draw(im)


def 줄넓이(t, f):
    # 「¡」로 시작하는 줄은 뒤집은 「!」(테두리 4px) + 틈 10px + 나머지 글의 폭이다(아래 그리기와 같은 셈)
    if t.startswith('¡'):
        bb = d.textbbox((0, 0), '!', font=f)
        rb = d.textbbox((0, 0), t[1:], font=f)
        return (bb[2] - bb[0] + 4) + 10 + (rb[2] - rb[0])
    b = d.textbbox((0, 0), t, font=f)
    return b[2] - b[0]


def 글리프없나(t, 경로):
    # 맨 앞 「¡」 하나만 「!」를 뒤집어 그리니 그것만 빼고 본다(12-03 교차 검수 GA17 — 줄 가운데 「¡」(Hola, ¡amigo!)는 SUIT에 없는 글자로 본다).
    # fontTools가 있으면 그 글꼴의 cmap으로, 없으면 글꼴마다 가진 범위 밖 글자인지로 가린다
    남은 = t[1:] if t.startswith('¡') else t
    try:
        from fontTools.ttLib import TTFont
    except ImportError:
        # InterTight는 허용 라틴 범위만 — 한글 · 데바나가리 · 태국어 · 키릴 줄이 InterTight로 넘어가 두부가 되지 않게(CA9)
        return bool(LATIN밖.search(남은)) if 경로 == LATIN else bool(SUIT밖.search(남은))
    cmap = TTFont(경로, lazy=True).getBestCmap()
    return any(ord(c) not in cmap for c in 남은)


def 대문자높이(경로, 크기):
    b = d.textbbox((0, 0), 'H', font=ImageFont.truetype(경로, 크기))
    return b[3] - b[1]


def 줄글꼴(t, 파일, 크기, 최소):
    # SUIT에 없는 글자가 있으면 그 줄 전체를 InterTight Bold로 — 크기는 SUIT와 대문자 높이가 같게(두부 대신 선명한 글자)
    suit = ROOT + 파일
    if not 글리프없나(t, suit):
        return suit, 크기, 최소
    if 글리프없나(t, LATIN):
        raise SystemExit(f'글꼴에 없는 글자가 있다: {t}(SUIT · InterTight Bold 모두 없다 — 두부로 찍히지 않게 멈춘다)')
    비율 = 대문자높이(suit, 크기) / 대문자높이(LATIN, 크기)
    return LATIN, round(크기 * 비율), round(최소 * 비율)


def 맞춘글꼴(t, 파일, 크기, 최소):
    # 폭을 넘으면 비율로 줄이고(한 번에 2px 넘게), 최소 크기 아래로는 줄이지 않는다
    경로, 크기, 최소 = 줄글꼴(t, 파일, 크기, 최소)
    f = ImageFont.truetype(경로, 크기)
    while 줄넓이(t, f) > LIMIT and 크기 > 최소:
        크기 = max(최소, min(크기 - 2, int(크기 * LIMIT / 줄넓이(t, f))))
        f = ImageFont.truetype(경로, 크기)
    if 줄넓이(t, f) > LIMIT:
        raise SystemExit(f'줄이 너무 넓다: {t} {줄넓이(t, f)}px(크기 {크기}에서도 {LIMIT}px를 넘는다 — 줄을 줄인다)')
    return f, 크기


f1, s1 = 맞춘글꼴(l1, 'SUIT-ExtraBold.otf', 190, 90)
f2, s2 = 맞춘글꼴(l2, 'SUIT-Heavy.otf', s2, 120)
f3, s3 = 맞춘글꼴(l3, 'SUIT-ExtraBold.otf', 120, 60)
lines = [(l1, f1, DARK), (l2, f2, CORAL), (l3, f3, DARK)]
boxes = [d.textbbox((0, 0), t, font=f) for t, f, _ in lines]
heights = [b[3] - b[1] for b in boxes]
gap = 40
total = sum(heights) + gap * 2
y = (H - total) // 2


def 뒤집은느낌표(f, c):
    # SUIT에는 ¡가 없다 — 같은 글꼴의 !를 뒤집어 쓴다(「미안」 · 정본 조판과 같은 방법)
    bb = d.textbbox((0, 0), '!', font=f)
    g = Image.new('RGBA', (bb[2] - bb[0] + 4, bb[3] - bb[1] + 4), (0, 0, 0, 0))
    ImageDraw.Draw(g).text((2 - bb[0], 2 - bb[1]), '!', font=f, fill=c)
    return g.rotate(180)


for (t, f, c), b, h in zip(lines, boxes, heights):
    if t.startswith('¡'):
        g = 뒤집은느낌표(f, c)
        rest = t[1:]
        rb = d.textbbox((0, 0), rest, font=f)
        w = g.width + 10 + (rb[2] - rb[0])
        x = (W - w) // 2
        cap = d.textbbox((0, 0), 'O', font=f)
        im.paste(g, (x, y - b[1] + cap[1] - 2 + round((cap[3] - cap[1]) * 0.18)), g)
        d.text((x + g.width + 10 - rb[0], y - b[1]), rest, font=f, fill=c)
    else:
        w = b[2] - b[0]
        d.text(((W - w) // 2 - b[0], y - b[1]), t, font=f, fill=c)
    y += h + gap
im.save(out, quality=95)
print(out, [줄넓이(t, f) for t, f, _ in lines], '크기', [s1, s2, s3], '글꼴', [os.path.basename(f.path) for _, f, _ in lines])
