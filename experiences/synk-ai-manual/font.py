"""AI 매뉴얼 웹북 — 글꼴 줄이기. build.mjs가 부른다.

  python font.py sans <SUIT-Variable.woff2> <글자.txt> <나갈 woff2>
  python font.py extra <SUIT-Variable.woff2> <글자.txt> <나갈 woff2>
  python font.py mono <DMMono-Medium.ttf> <나갈 woff2>

sans: 글자.txt의 글자 + 기본 문장 부호 범위 가운데 SUIT에 있는 것만 남긴다. 굵기 축은 그대로 둔다. synk.im 공용 v11 글꼴은 다른 쪽에
쓰인 1,052자뿐이라 매주 새 글이 들어오는 이 쪽에는 모자라 따로 굽는다. SUIT는 OFL이고 예약 이름이 「SUIT」라 이름 표의 이름 칸을
「SYNK Manual Sans」로 새로 쓴다(저작권 · 디자이너 · 주소 · 라이선스 칸은 그대로 — synk.im 새로 짓기의 글꼴줄이기.py와 같은 방법).
extra: 책판의 실습 칸처럼 독자가 아무 글자나 적는 곳을 위한 보충 글꼴(설계 「글꼴」 E1). 상용 한글 2,350자(KS X 1001, EUC-KR 두 바이트로
적히는 음절)와 한글 낱자(ㄱ~ㅣ) 가운데 sans에 넣은 글자(글자.txt + 기본 범위)에 없는 것만 담는다. 쪽은 이 글자들을 unicode-range로 적어
두 번째 @font-face로 싣고, 브라우저는 그 글자가 그려질 때만 받는다. JSON에 unicode-range 글(range)을 함께 낸다.
mono: 날짜 · 숫자 · 파일 이름에 쓰는 라틴 글자만 남긴다. DM Mono는 OFL이고 예약 이름이 없다.
끝에 JSON 한 줄: 남은 글자 수, 바이트, 글자.txt 가운데 SUIT에는 있는데 빠진 글자, 이름 표에 SUIT가 남은 칸.
굽기 시각(head.modified)은 원본 그대로 둔다(recalcTimestamp=False). 같은 글자면 같은 바이트라 ?v= 토큰이 빌드마다 바뀌지 않는다.
"""
import json
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

sys.stdout.reconfigure(encoding='utf-8')

RANGES = [(0x20, 0x7E), (0xA0, 0xFF), (0x2000, 0x206F), (0x2190, 0x21FF), (0x2460, 0x24FF), (0x25A0, 0x25FF), (0x3000, 0x303F), (0xFF01, 0xFF5E)]


def options():
    o = subset.Options()
    o.flavor = 'woff2'
    o.layout_features = ['*']
    o.name_IDs = ['*']
    o.name_languages = ['*']
    o.name_legacy = True
    o.notdef_outline = True
    o.hinting = False
    return o


KEEP_IDS = {0, 7, 8, 9, 10, 11, 12, 13, 14}


def page_chars(chars_path):
    with open(chars_path, encoding='utf-8', newline='') as f:
        text = f.read()
    want = {ord(c) for c in text}
    for a, b in RANGES:
        want |= set(range(a, b + 1))
    return text, want


def cut(src, keep, out):
    font = TTFont(src, recalcTimestamp=False)
    sub = subset.Subsetter(options())
    sub.populate(unicodes=keep)
    sub.subset(font)
    for rec in font['name'].names:
        if rec.nameID in KEEP_IDS:
            continue
        s = rec.toUnicode()
        if 'SUIT' in s:
            rec.string = s.replace('SUIT Variable', 'SYNK Manual Sans').replace('SUITVariable', 'SYNKManualSans').replace('SUIT', 'SYNK Manual Sans')
    font.flavor = 'woff2'
    font.save(out)
    back = TTFont(out)
    left = [r.toUnicode() for r in back['name'].names if r.nameID not in KEEP_IDS and 'SUIT' in r.toUnicode()]
    wght = [[a.minValue, a.maxValue] for a in back['fvar'].axes if a.axisTag == 'wght'] if 'fvar' in back else []
    return back.getBestCmap(), left, wght


def sans(src, chars_path, out):
    text, want = page_chars(chars_path)
    cmap = TTFont(src).getBestCmap()
    keep = sorted(u for u in want if u in cmap)
    got, left, wght = cut(src, keep, out)
    missing = sorted(chr(u) for u in {ord(c) for c in text} if u in cmap and u not in got)
    print(json.dumps({'glyphs': len(got), 'bytes': os.path.getsize(out), 'missing': missing, 'leftNames': left, 'wght': wght}, ensure_ascii=False))


def common_hangul():
    out = set()
    for u in range(0xAC00, 0xD7A4):
        try:
            if len(chr(u).encode('euc-kr')) == 2:
                out.add(u)
        except UnicodeEncodeError:
            pass
    return out | set(range(0x3131, 0x3164))


def unicode_range(codes):
    runs = []
    for u in sorted(codes):
        if runs and u == runs[-1][1] + 1:
            runs[-1][1] = u
        else:
            runs.append([u, u])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in runs)


def extra(src, chars_path, out):
    _, have = page_chars(chars_path)
    cmap = TTFont(src).getBestCmap()
    keep = sorted(u for u in common_hangul() - have if u in cmap)
    got, left, wght = cut(src, keep, out)
    lost = [chr(u) for u in keep if u not in got]
    print(json.dumps({'glyphs': len(got), 'bytes': os.path.getsize(out), 'range': unicode_range(u for u in keep if u in got), 'lost': lost, 'leftNames': left, 'wght': wght}, ensure_ascii=False))


def mono(src, out):
    font = TTFont(src, recalcTimestamp=False)
    cmap = font.getBestCmap()
    # 띄어쓰기는 빼서 한글 섞인 줄의 빈칸이 SYNK Sans 너비로 보이게 한다(고정폭 빈칸은 한글 사이에서 넓다)
    want = set(range(0x21, 0x7F)) | {0x2013, 0x2014, 0x2192, 0x2193}
    keep = sorted(u for u in want if u in cmap)
    sub = subset.Subsetter(options())
    sub.populate(unicodes=keep)
    sub.subset(font)
    font.flavor = 'woff2'
    font.save(out)
    print(json.dumps({'glyphs': len(keep), 'bytes': os.path.getsize(out)}))


if __name__ == '__main__':
    if sys.argv[1] == 'sans':
        sans(*sys.argv[2:5])
    elif sys.argv[1] == 'extra':
        extra(*sys.argv[2:5])
    elif sys.argv[1] == 'mono':
        mono(*sys.argv[2:4])
    else:
        raise SystemExit('sans <src> <chars> <out> | extra <src> <chars> <out> | mono <src> <out>')
