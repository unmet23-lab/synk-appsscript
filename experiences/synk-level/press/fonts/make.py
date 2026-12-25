# 앱과 게임이 쓰는 글자만 추려 작은 글꼴 둘을 만든다. 839KB가 283KB로 줄어, 느린 휴대폰에서 첫 화면이 몇 초 먼저 선다.
#   먼저 node experiences/synk-level/press/build.mjs 로 묶고, 그 묶음(press/dist)의 글자를 세어 만든다: python -X utf8 experiences/synk-level/press/fonts/make.py
# 자판으로 답을 치는 동안 잠깐 나타나는 글자(회의를 칠 때의 「호」)까지 담는다. 그래도 없는 글자는 온전한 글꼴이 그때 와서 맡는다(face.css의 unicode-range).
import json, os, re
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '../../../..')); DIST = os.path.join(HERE, '../dist')
SUIT, INTER = (os.path.join(ROOT, 'docs/브랜드_폰트', f) for f in ('SUIT/SUIT-Variable.woff2', 'InterTight/InterTight-Variable.woff2'))
FIRST = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'; LAST = ['', *'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
HALF = {9: 8, 10: 8, 11: 8, 14: 13, 15: 13, 16: 13, 19: 18}                                                    # ㅘ를 치는 동안의 ㅗ
PART = {3: 1, 5: 4, 6: 4, 9: 8, 10: 8, 11: 8, 12: 8, 13: 8, 14: 8, 15: 8, 18: 17}                              # ㄺ을 치는 동안의 ㄹ
JOIN = {(1, 'ㅅ'): 3, (4, 'ㅈ'): 5, (4, 'ㅎ'): 6, (8, 'ㄱ'): 9, (8, 'ㅁ'): 10, (8, 'ㅂ'): 11, (8, 'ㅅ'): 12, (8, 'ㅌ'): 13, (8, 'ㅍ'): 14, (8, 'ㅎ'): 15, (17, 'ㅅ'): 18}
part = lambda c: ((ord(c) - 0xAC00) // 588, (ord(c) - 0xAC00) % 588 // 28, (ord(c) - 0xAC00) % 28)
made = lambda first, mid, last=0: chr(0xAC00 + first * 588 + mid * 28 + last)


def passing(word):
    """이 말을 두벌식으로 칠 때 화면에 잠깐 나타나는 글자"""
    out = set()
    for i, c in enumerate(word):
        a, b, z = part(c); out |= {c, made(a, b)}
        if b in HALF: out.add(made(a, HALF[b]))
        if z in PART: out.add(made(a, b, PART[z]))
        if i + 1 < len(word):                                                                                  # 다음 글자의 첫소리가 받침으로 붙었다가 넘어간다
            j = FIRST[part(word[i + 1])[0]]; t = LAST.index(j) if z == 0 and j in LAST else JOIN.get((z, j))
            if t: out.add(made(a, b, t))
    return out


def answers(o):
    if isinstance(o, dict): return [s for k, v in o.items() for s in ([json.dumps(v, ensure_ascii=False)] if k in ('answer', 'accept', 'models', 'model') else []) + answers(v)]
    return [s for v in o for s in answers(v)] if isinstance(o, list) else []


def cut(src, chars, out, name):
    font = TTFont(src); o = subset.Options(); o.layout_features = ['kern', 'liga', 'calt', 'tnum', 'locl', 'ccmp', 'mark', 'mkmk', 'case']; o.notdef_outline = True; s = subset.Subsetter(o); s.populate(unicodes=chars); s.subset(font)
    for n in font['name'].names:
        if n.nameID in (1, 4, 16): n.string = name
        elif n.nameID in (6, 25): n.string = name.replace(' ', '')
    font.flavor = 'woff2'; font.save(os.path.join(HERE, out)); print(out, os.path.getsize(os.path.join(HERE, out)), '바이트', len(chars), '자')


def ranges(codes):
    out, codes = [], sorted(codes)
    for c in codes:
        if out and out[-1][1] == c - 1: out[-1][1] = c
        else: out.append([c, c])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in out)


if __name__ == '__main__':
    files = [os.path.join(r, f) for r, _, fs in os.walk(DIST) for f in fs if f.endswith(('.js', '.mjs', '.json', '.css', '.html'))]; text = '\n'.join(open(f, encoding='utf-8').read() for f in files)
    units = [json.load(open(f, encoding='utf-8')) for f in files if os.path.basename(os.path.dirname(f)) == 'units']
    chars = {*map(ord, text)}.union(*({*map(ord, passing(w))} for u in units for s in answers(u) for w in re.findall('[가-힣]+', s)))
    suit, inter = (set(TTFont(f).getBestCmap()) for f in (SUIT, INTER))
    latin = sorted(c for c in {*chars, *range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x400, 0x500)} if c in inter); hangul = sorted(c for c in chars if c in suit and c not in inter)
    cut(INTER, latin, 'inter-level.woff2', 'Level Inter'); cut(SUIT, hangul, 'suit-level.woff2', 'Level SUIT')
    face = lambda name, url, show='block', only=None: f"@font-face {{ font-family: '{name}'; src: url({url}) format('woff2'); font-weight: 100 900; font-display: {show}{f'; unicode-range: {only}' if only else ''} }}\n"
    css = '/* fonts/make.py가 지은 것이다. 온전한 SUIT는 작은 글꼴에 없는 글자만 맡아, 학생이 드문 글자를 칠 때만 온다. 범위가 한 글자라도 겹치면 브라우저가 둘 다 받는다 */\n'
    css += face('Level Inter', '/fonts/inter-level.woff2', only=ranges(latin)) + face('Level SUIT', '/assets/v13/fonts/SUIT.woff2', 'swap', ranges({c for c in suit - inter if c >= 32}.difference(hangul))) + face('Level SUIT', '/fonts/suit-level.woff2', only=ranges(hangul))
    css += '/* 게임들이 부르는 이름. 같은 파일이라 다시 받지 않는다 */\n' + ''.join(face(name, f'/fonts/{file}-level.woff2') for file, names in (('inter', ('Inter Tight', 'Inter Tight Variable')), ('suit', ('SUIT', 'SUIT Variable'))) for name in names)
    open(os.path.join(HERE, 'face.css'), 'w', encoding='utf-8', newline='').write(css); print('face.css', len(css), '바이트')
