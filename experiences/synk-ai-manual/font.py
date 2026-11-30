"""AI 매뉴얼 웹북 — 글꼴 줄이기. build.mjs가 부른다.

  python font.py sans <SUIT-Variable.woff2> <글자.txt> <나갈 woff2>
  python font.py mono <DMMono-Medium.ttf> <나갈 woff2>

sans: 글자.txt의 글자 + 기본 문장 부호 범위 가운데 SUIT에 있는 것만 남긴다. 굵기 축은 그대로 둔다. synk.im 공용 v11 글꼴은 다른 쪽에
쓰인 1,052자뿐이라 매주 새 글이 들어오는 이 쪽에는 모자라 따로 굽는다. SUIT는 OFL이고 예약 이름이 「SUIT」라 이름 표의 이름 칸을
「SYNK Manual Sans」로 새로 쓴다(저작권 · 디자이너 · 주소 · 라이선스 칸은 그대로 — synk.im 새로 짓기의 글꼴줄이기.py와 같은 방법).
mono: 날짜 · 숫자 · 파일 이름에 쓰는 라틴 글자만 남긴다. DM Mono는 OFL이고 예약 이름이 없다.
끝에 JSON 한 줄: 남은 글자 수, 바이트, 글자.txt 가운데 SUIT에는 있는데 빠진 글자, 이름 표에 SUIT가 남은 칸.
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


def sans(src, chars_path, out):
    with open(chars_path, encoding='utf-8', newline='') as f:
        text = f.read()
    want = {ord(c) for c in text}
    for a, b in RANGES:
        want |= set(range(a, b + 1))
    font = TTFont(src)
    cmap = font.getBestCmap()
    keep = sorted(u for u in want if u in cmap)
    sub = subset.Subsetter(options())
    sub.populate(unicodes=keep)
    sub.subset(font)
    keep_ids = {0, 7, 8, 9, 10, 11, 12, 13, 14}
    for rec in font['name'].names:
        if rec.nameID in keep_ids:
            continue
        s = rec.toUnicode()
        if 'SUIT' in s:
            rec.string = s.replace('SUIT Variable', 'SYNK Manual Sans').replace('SUITVariable', 'SYNKManualSans').replace('SUIT', 'SYNK Manual Sans')
    font.flavor = 'woff2'
    font.save(out)
    back = TTFont(out)
    got = back.getBestCmap()
    missing = sorted(chr(u) for u in {ord(c) for c in text} if u in cmap and u not in got)
    left = [r.toUnicode() for r in back['name'].names if r.nameID not in keep_ids and 'SUIT' in r.toUnicode()]
    wght = [[a.minValue, a.maxValue] for a in back['fvar'].axes if a.axisTag == 'wght'] if 'fvar' in back else []
    print(json.dumps({'glyphs': len(got), 'bytes': os.path.getsize(out), 'missing': missing, 'leftNames': left, 'wght': wght}, ensure_ascii=False))


def mono(src, out):
    font = TTFont(src)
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
    elif sys.argv[1] == 'mono':
        mono(*sys.argv[2:4])
    else:
        raise SystemExit('sans <src> <chars> <out> | mono <src> <out>')
