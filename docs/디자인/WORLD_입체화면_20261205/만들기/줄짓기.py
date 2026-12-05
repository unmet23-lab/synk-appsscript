# 문장 카드의 줄을 짓는다(2026-12-05, 학교 「오늘의 하루」로 옮기며 24문장 굽기).
#   node 문장카드.mjs가 줄 없는 카드 목록을 표준 입력으로 넘기면 rows(phone, pc)를 채워 표준 출력으로 돌려준다.
#   python -X utf8 줄짓기.py --미리보기 <카드 폴더> <나갈 그림>   줄 모양을 저녁 거리 사진 위에 대 본다(굽기 전 확인)
# 글자굽기.py가 글자를 쌓는 방식(줄마다 가장 큰 글자 키에 맞추고, 글자 사이를 고르게 띄운 뒤 정한 폭에 맞춰 늘이고 줄이기)을
# 그대로 흉내 내어, 줄을 어절 경계에서 나누는 모든 경우를 견주고 가장 작은 글자가 가장 큰 것을 고른다.
import json, os, sys
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../../../..'))
FONT = os.path.join(ROOT, 'docs/브랜드_폰트/SUIT/SUIT-ExtraBold.otf')
_f = TTFont(FONT); _gs = _f.getGlyphSet(); _cmap = _f.getBestCmap(); UPM = _f['head'].unitsPerEm
EM = 1.0          # 블렌더 글자 크기 1이 글꼴 한 칸(em)이다. 7판 「내려요」 굽기의 실제 키 · 폭과 대 본 값(아래 맞춤 시험)
BEVEL, LGAP, SPACE, ZMAX = 0.009, 0.075, 0.30, 1.22   # 글자굽기.py의 테 · 글자 사이 · 띄어쓰기 · 키 맞춤 한도
_ink = {}


def ink(ch):
    """글자의 잉크 네모(em): 폭과 키. 블렌더 글자에는 테(bevel)가 둘레에 붙는다."""
    if ch not in _ink:
        pen = BoundsPen(_gs); _gs[_cmap[ord(ch)]].draw(pen); x0, y0, x1, y1 = pen.bounds
        _ink[ch] = ((x1 - x0) / UPM * EM + 2 * BEVEL, (y1 - y0) / UPM * EM + 2 * BEVEL)
    return _ink[ch]


# 장치마다: 첫 글자 자리, 줄 폭 한도, 글자 크기 한도(짧은 줄이 거대해지지 않게), 줄 사이, 쌓은 키 한도, 줄 수 한도
DEV = {
    'phone': dict(x=-0.92, wmax=2.20, cap=0.825, gap=0.06, hmax=2.25, rows=3),
    'pc': dict(x=-2.75, wmax=3.75, cap=1.12, gap=0.07, hmax=1.75, rows=2),   # 가로 화면은 두 줄까지(아래 덩어리와 머리 자리)
}
# 7판 「다음 정류장에서 내려요」는 맹검 여덟 회차를 거친 손 배치다. 같은 모습인지 대 보려고 그대로 둔다
KEEP = {'다음 정류장에서 내려요.': {
    'phone': [dict(text='다음', size=0.80, x=-0.92, width=1.36), dict(text='정류장에서', size=0.495, x=-0.92, width=2.20), dict(text='내려요', size=0.825, x=-0.92, width=2.20)],
    'pc': [dict(text='다음 정류장에서', size=0.66, x=-2.75, width=3.75), dict(text='내려요', size=1.12, x=-2.75, width=2.75)]}}
# 한 어절 인사말은 휴대폰에서 한 줄이면 글자가 작아진다. 거리 현수막처럼 「안녕 / 하세요」「감사 / 합니다」로 나눈다
SPLIT = {'phone': {'안녕하세요': ['안녕', '하세요'], '감사합니다': ['감사', '합니다']}}
# 뒤 말에 붙어 읽히는 말(꾸미는 말, 수, 가리키는 말) 뒤에서는 줄을 바꾸지 않는다: 따뜻한 / 차, 세 / 시에, 한 / 잔, 이 / 버스는
BIND = {'이', '그', '저', '한', '두', '세', '네', '따뜻한', '늦을'}


def natural(text):
    """크기 1에서 줄의 폭과 가장 큰 글자 키(글자굽기.py의 쌓기와 같은 셈)."""
    g = [c for c in text if c != ' ']; ws = [ink(c)[0] for c in g]; tall = max(ink(c)[1] for c in g)
    spaces = sum(1 for c in text if c == ' ')
    return sum(ws) + LGAP * (len(g) - 1) + SPACE * spaces, tall


def place(rows, dev):
    """줄마다 (글자 키, 줄 폭)을 정한다: 한도 크기에서 폭 안에 들면 그 크기, 넘치면 폭에 맞춰 줄인다.
    쌓은 키가 한도를 넘으면 모든 줄을 같은 비율로 줄인다."""
    D = DEV[dev]; out = []
    for t in rows:
        w1, h1 = natural(t); s = min(D['cap'], D['wmax'] / w1); out.append([t, s, w1, h1])
    H = sum(s * h1 for _, s, _, h1 in out) + D['gap'] * (len(out) - 1)
    k = min(1.0, (D['hmax'] - D['gap'] * (len(out) - 1)) / (H - D['gap'] * (len(out) - 1)))
    return [dict(text=t, size=round(s * k, 4), x=D['x'], width=round(s * k * w1, 4), tall=round(s * k * h1, 4)) for t, s, w1, h1 in out]


def splits(words, n):
    """어절 차례를 지키며 n줄 이하로 나누는 모든 경우."""
    if n == 1 or len(words) == 1:
        yield [' '.join(words)]; return
    yield [' '.join(words)]
    for i in range(1, len(words)):
        for rest in splits(words[i:], n - 1):
            yield [' '.join(words[:i])] + rest


def fine(rows, words):
    """붙어 읽히는 말 뒤에서 끊지 않고, 한 음절만 남은 줄을 만들지 않는다."""
    if len(rows) > 1 and any(len(r.replace(' ', '')) < 2 for r in rows): return False
    return all(r.split(' ')[-1] not in BIND for r in rows[:-1])


def choose(words, dev):
    """가장 작은 글자 키가 가장 큰 나눔. 3% 안으로 비기면 줄이 적은 쪽, 그다음 줄 키가 고른 쪽."""
    best = None
    split = SPLIT.get(dev, {}).get(' '.join(words))
    for rows in [tuple(split)] if split else {tuple(r) for r in splits(words, DEV[dev]['rows']) if fine(r, words)}:
        p = place(list(rows), dev); low = min(r['tall'] for r in p); spread = max(r['tall'] for r in p) - low
        key = (low, -len(p), -spread)
        if best is None or key[0] > best[0][0] * 1.03 or (key[0] >= best[0][0] * 0.97 and key[1:] > best[0][1:]):
            best = (key, p)
    return [{k: v for k, v in r.items() if k != 'tall'} for r in best[1]]


def rows_for(card):
    keep = KEEP.get(card['text'])
    return {dev: keep[dev] if keep else choose(card['words'], dev) for dev in DEV}


def preview(folder, out):
    """카드마다 휴대폰 · PC 줄 모양을 저녁 거리 사진 위에 앞에서 본 그대로 그린다(입체 · 빛 없이 글꼴만)."""
    from PIL import Image, ImageDraw, ImageFont
    cams = {'phone': dict(h=0.7, d=4.2, f=1195, horizon=0.445, vpx=0.497, plate='기준_세로.png'),
            'pc': dict(h=0.8, d=5.4, f=1195, horizon=(0.588 * 960 + 32) / 1024, vpx=0.526, plate='기준_가로.png')}
    cards = [json.load(open(os.path.join(folder, n), encoding='utf-8')) for n in sorted(os.listdir(folder)) if n.endswith('.json')]
    tiles = {}
    for dev, c in cams.items():
        base = Image.open(os.path.join(ROOT, '.tmp/world-3d-1205/판', c['plate'])).convert('RGB'); PW, PH = base.size; ppu = c['f'] / c['d']
        font = ImageFont.truetype(FONT, 400)
        for card in cards:
            im = base.copy(); dr = ImageDraw.Draw(im); z = 0.0
            for row in reversed(card['rows'][dev]):
                g = [ch for ch in row['text'] if ch != ' ']; sz = row['size']; tall = max(ink(ch)[1] for ch in g) * sz
                ws = [ink(ch)[0] * sz for ch in g]; spaces = [i for i, ch in enumerate(row['text']) if ch == ' ']
                after = {p - k - 1 for k, p in enumerate(spaces)}; total = sum(ws) + LGAP * sz * (len(g) - 1) + SPACE * sz * len(after)
                k = row['width'] / total; x = row['x']
                for i, ch in enumerate(g):
                    w_, h_ = ws[i] * k, tall * k
                    X0 = c['vpx'] * PW + ppu * x; Y1 = c['horizon'] * PH - ppu * (z - c['h']); Y0 = Y1 - ppu * h_
                    gi = Image.new('L', (520, 520), 0); ImageDraw.Draw(gi).text((40, 20), ch, font=font, fill=255); bb = gi.getbbox()
                    if bb:
                        gl = gi.crop(bb).resize((max(1, round(ppu * w_)), max(1, round(Y1 - Y0))), Image.LANCZOS)
                        im.paste(Image.new('RGB', gl.size, (236, 226, 210)), (round(X0), round(Y0)), gl)
                    x += w_ + LGAP * sz * k + (SPACE * sz * k if i in after else 0)
                z += tall * k + DEV[dev]['gap']
            dr.text((16, 12), card['text'], font=ImageFont.truetype(FONT, 34), fill=(255, 255, 255))
            tiles.setdefault(dev, []).append(im.resize((PW * 300 // PH, 300) if dev == 'phone' else (450, 300), Image.LANCZOS))
    cols = 8; ph, pc = tiles['phone'], tiles['pc']; rows_ = (len(ph) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * 450, rows_ * 300 * 2), (20, 20, 24))
    for i, (a, b) in enumerate(zip(ph, pc)):
        r, cI = divmod(i, cols); sheet.paste(a, (cI * 450 + (450 - a.width) // 2, r * 600)); sheet.paste(b, (cI * 450, r * 600 + 300))
    sheet.save(out, quality=88); print(out)


if __name__ == '__main__':
    if len(sys.argv) > 1 and sys.argv[1] == '--미리보기':
        preview(sys.argv[2], sys.argv[3])
    elif len(sys.argv) > 1 and sys.argv[1] == '--맞춤':
        # 7판 굽기의 실제 크기와 견준다: 「내려요」(휴대폰 크기 0.825, 폭 2.20) → 키 0.8119, 폭 0.6649 0.6561 0.7344
        w1, h1 = natural('내려요'); k = 2.20 / (w1 * 0.825); print('키', round(h1 * 0.825 * k, 4), '폭', [round(ink(c)[0] * 0.825 * k, 4) for c in '내려요'])
        w1, h1 = natural('내려요'); print('PC 내려요 크기 1.12 폭', round(w1 * 1.12, 4), '(7판 2.75)', '| 휴대폰 0.825 폭', round(w1 * 0.825, 4), '(2.20)')
    else:
        cards = json.load(sys.stdin)
        for c in cards: c['rows'] = rows_for(c)
        json.dump(cards, sys.stdout, ensure_ascii=False)
