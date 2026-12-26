# 화면 글꼴을 쓰는 글자와 굵기만 남겨 줄인다: python -X utf8 bake/font.py
#   assets/font/suit.woff2, inter.woff2  화면 글씨(굵기 600에서 800, 560에서 800만)
#   assets/font/pen.woff2                모루의 팻말과 벽의 손글씨(나눔손글씨 펜, OFL). 대사에 나오는 한글과 로마자, 몽골 글자
#   assets/font/name.woff2               벽의 편지에 적을 이름에만 쓰이는 글자. 그런 이름을 받은 판에서만 부른다
#     한글은 여러 나라 이름에 나오는 소리를 모은 것이고(names.txt), 원래 글꼴에 없는 몽골, 베트남, 유럽 글자는 같은 펜으로 지어 넣는다(hand.py)
#   core/pen.mjs                         두 손글씨에 어떤 글자가 있는지 코드가 미리 아는 표
import base64, glob, io, os, re
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.varLib.models import supportScalar
import hand
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '../../../docs/브랜드_폰트')
PEN = os.path.join(HERE, '../../../docs/마케팅/LAB_냉장고메모_20261118/remotion/public/fonts/NanumPenScript-Regular.ttf')
OUT = os.path.join(HERE, '../assets/font')
os.makedirs(OUT, exist_ok=True)
read = lambda f: re.sub(r'/\*[\s\S]*?\*/|(?m:(?:^|(?<=\s))//.*$)', '', io.open(f, encoding='utf-8').read())          # 주석의 글자는 화면에 나오지 않는다
hangul = lambda s: set(re.findall(r'[가-힣]', s))
base = set(map(chr, range(0x20, 0x7F))) | set('…·“”‘’「」×–—')
cyr = set(map(chr, range(0x410, 0x450))) | set('ЁёӨөҮү')


def line(f, lo, hi):
    """굵기를 lo에서 hi까지만 남기고, 그 사이를 곧은 선 하나로 잇는다. 두 끝의 모양은 그대로다"""
    f = instancer.instantiateVariableFont(f, {'wght': (lo, hi)}); g = f['gvar'].variations; glyf = f['glyf']; hmtx = f['hmtx'].metrics
    for name in list(g):
        ends = [v for v in g[name] if supportScalar({'wght': 1.0}, v.axes) == 1.0]
        if not ends: g[name] = []; continue
        coords, ctrl = glyf._getCoordinatesAndControls(name, hmtx); one = ends[0]
        for v in ends: v.calcInferredDeltas(coords, ctrl.endPts)
        for v in ends[1:]: one.coordinates = [(a[0] + b[0], a[1] + b[1]) for a, b in zip(one.coordinates, v.coordinates)]
        one.axes = {'wght': (0.0, 1.0, 1.0)}; one.roundDeltas(); one.optimize(coords, ctrl.endPts); g[name] = [one]
    return f


def cut(src, dst, chars, weight=None, name=None):
    a = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'calt', 'tnum', 'ccmp', 'locl', 'mark'], hinting=not name)
    if name: a.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]          # 저작권과 사용권 줄을 함께 싣는다
    f = subset.load_font(src, a)
    s = subset.Subsetter(a)
    s.populate(unicodes=[ord(c) for c in chars])
    s.subset(f)
    if weight: f = line(f, *weight)
    for n in f['name'].names if name else []:          # 줄인 것은 원래 이름을 쓰지 않는다
        if n.nameID in (1, 3, 4, 6): n.string = name.replace(' ', '') if n.nameID == 6 else name
    subset.save_font(f, dst, a)
    print(os.path.basename(dst), len(chars), '글자', os.path.getsize(dst), '바이트')


def spans(chars):
    """글자들을 정규식의 묶음으로 적는다"""
    run = []
    for n in sorted(map(ord, chars)): run[-1].__setitem__(1, n) if run and run[-1][1] == n - 1 else run.append([n, n])
    return ''.join(f'\\u{a:04x}' + (f'-\\u{b:04x}' if b > a else '') for a, b in run)


if __name__ == '__main__':
    text = ''.join(read(f) for f in glob.glob(os.path.join(HERE, '../core/*.mjs')) + [os.path.join(HERE, p) for p in ('../view/hud.mjs', '../game.mjs', '../index.html')])
    cut(os.path.join(FONT, 'SUIT/SUIT-Variable.woff2'), os.path.join(OUT, 'suit.woff2'), hangul(text) | base, weight=(600, 800))
    cut(os.path.join(FONT, 'InterTight/InterTight-Variable.woff2'), os.path.join(OUT, 'inter.woff2'), base | cyr, weight=(560, 800))
    wide = TTFont(PEN, recalcTimestamp=False); made = hand.add(wide); full = io.BytesIO(); wide.save(full); pen = lambda: io.BytesIO(full.getvalue())
    said = hangul(read(os.path.join(HERE, '../core/orders.mjs')) + read(os.path.join(HERE, '../core/note.mjs'))); names = hangul(read(os.path.join(HERE, 'names.txt'))); few = set(" ,.!?…'-0123456789") | set(map(chr, [*range(65, 91), *range(97, 123)])) | cyr          # 벽의 사진마다 한마디와 요리 이름이 적히고, 노란 쪽지에는 앱이 건넨 말이 적힌다
    more = (set(made) | set('’')) - few
    cut(pen(), os.path.join(OUT, 'pen.woff2'), said | few, name='KT Pen'); cut(pen(), os.path.join(OUT, 'name.woff2'), (names - said) | more, name='KT Name')
    bits = bytearray(11172 // 8 + 1)
    for c in names | said: n = ord(c) - 0xAC00; bits[n >> 3] |= 1 << (n & 7)
    io.open(os.path.join(HERE, '../core/pen.mjs'), 'w', encoding='utf-8', newline='\n').write(f"// 손글씨 글꼴(pen, name)에 든 한글을 '가'부터 한 칸에 한 글자씩 적은 표. bake/font.py가 짓는다. 글자를 그대로 적으면 앱이 화면 글꼴에 이 글자를 모두 담으려 든다.\nconst HAS = Uint8Array.from(atob('{base64.b64encode(bits).decode()}'), (c) => c.charCodeAt(0));\n/** 이 글자를 손글씨로 적을 수 있는가 */\nexport const penned = (c) => {{ const n = c.codePointAt(0) - 0xAC00; return n >= 0 && n < 11172 ? !!(HAS[n >> 3] >> (n & 7) & 1) : /^[{spans(few | more)}]$/.test(c); }};\n/** 늘 받는 글꼴(pen)에 있는 글자인가. 여기 없고 손글씨로 적을 수 있는 글자는 이름 글꼴(name)에 있다 */\nexport const common = (c) => /^[{spans(said | few)}]$/.test(c);\n")
    print('손글씨 한글', len(names | said), '그 밖', len(few | more))
