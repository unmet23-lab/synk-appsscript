# -*- coding: utf-8 -*-
"""SUIT 글꼴의 한글 음절을 낱자마다 나눈 윤곽선으로 뽑는다(2026-12-15).

    python -X utf8 experiences/mongle-app/build/glyph_paths.py

SUIT의 음절은 획마다 윤곽선이 따로 있다(겹쳐도 합쳐져 있지 않다). 그 윤곽선을 첫소리 · 가운뎃소리 · 받침으로
묶으면, 화면에서 낱자마다 다른 색을 입히거나 하나씩 움직일 수 있다. 화소로 덩이를 가르던 옛 길(glyphs.mjs chunks)은
획이 닿는 음절마다 따로 손을 봐야 했다.
나온 파일 둘. 좌표는 글꼴 단위(1000), y는 아래로 는다. 꼴은 {"음절": ["첫소리 d", "가운뎃소리 d", "받침 d"], "낱자": ["d"]}.
    assets/glyph/paths.json      한글 한 주의 화면에 나오는 음절과 낱자만. 앱을 열 때 받는다
    assets/glyph/paths-all.json  SUIT의 모든 음절. 이름을 적는 화면처럼 무엇이 올지 모르는 자리에서, 첫 화면이 선 뒤에 받는다
"""
import json, re, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.recordingPen import DecomposingRecordingPen

APP = Path(__file__).resolve().parents[1]
WGHT = 760
ASC = 880  # 글자틀 위끝. y를 아래로 뒤집을 때 쓴다

CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'
JONG = ['', *'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ']
VERT = set('ㅏㅐㅑㅒㅓㅔㅕㅖㅣ')
HORI = set('ㅗㅛㅜㅠㅡ')


def contours(font, name):
    """글리프의 윤곽선마다 (그리기 명령, 상자)."""
    gs = font.getGlyphSet()
    pen = DecomposingRecordingPen(gs)
    gs[name].draw(pen)
    out, cur = [], []
    for op, args in pen.value:
        cur.append((op, args))
        if op in ('closePath', 'endPath'):
            pts = [p for o, a in cur for p in a if p is not None]
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            box = (min(xs), min(ys), max(xs), max(ys))
            # 글꼴에 같은 획이 두 번 든 음절이 몇 있다(껴 · 덧 · 쉔). 하나만 둔다
            if all(b != box for _, b in out):
                out.append((cur, box))
            cur = []
    return out


def split(ch, cs):
    """윤곽선을 낱자마다 묶는다 → [첫소리, 가운뎃소리, (받침)] 각각 윤곽선 번호의 목록."""
    k = ord(ch) - 0xAC00
    jung, jong = JUNG[k % 588 // 28], k % 28
    box = [b for _, b in cs]
    W = lambda b: b[2] - b[0]
    H = lambda b: b[3] - b[1]
    left = set(range(len(cs)))
    jn, ju = set(), set()
    mixed = jung not in VERT and jung not in HORI
    bar = None
    if jung not in VERT:
        # 가로 모음의 긴 획: 홀로 선 가로 모음은 글자 너비를 거의 채우고, 겹모음(ㅘ ㅝ ㅢ …)은 왼쪽 자음 아래에 놓인다
        cand = [i for i in left if H(box[i]) < 175 and W(box[i]) > (430 if mixed else 760)]
        # 받침 ㅡ 꼴 획(ㄹ · ㅌ의 바닥)보다 위, 첫소리의 가로획보다 아래. 첫소리 획은 너비가 모자라거나 더 위에 있다
        lo = 225 if jong else -140
        hi = 560 if jong else 420
        cand = [i for i in cand if lo <= (box[i][1] + box[i][3]) / 2 <= hi]
        if not cand:
            raise ValueError('가로 모음의 긴 획이 없다')
        bar = min(cand, key=lambda i: box[i][1]) if not jong else min(cand, key=lambda i: (box[i][1] + box[i][3]) / 2)
        ju.add(bar)
    if jung not in HORI:
        # 세로 기둥: 오른쪽에 선 키 큰 획
        tall = [i for i in left - ju if H(box[i]) > 390 and W(box[i]) < 165 and box[i][0] > 380]
        if not tall:
            raise ValueError('세로 기둥이 없다')
        right = max(box[i][0] for i in tall)
        stems = [i for i in tall if right - box[i][0] < 230]
        if jung not in 'ㅐㅒㅔㅖㅙㅞ':
            stems = [max(stems, key=lambda i: box[i][0])]
        ju |= set(stems)
        base = min(box[i][1] for i in stems)
        # 기둥에 붙은 짧은 가로획
        for i in left - ju:
            b = box[i]
            if H(b) < 150 and W(b) < 330 and b[1] > base - 20 and any(b[0] < box[s][2] - 8 and b[2] > box[s][0] + 2 for s in stems):
                ju.add(i)
    if bar is not None:
        bb = box[bar]
        # 긴 획에 붙은 짧은 세로획(ㅗ ㅛ는 위로, ㅜ ㅠ는 아래로, ㅢ ㅡ는 없다)
        if jung not in 'ㅡㅢ':
            up = jung in 'ㅗㅛㅘㅙㅚ'
            for i in left - ju - jn:
                b = box[i]
                thin = W(b) < 160 and H(b) < 440
                touch = b[1] < bb[3] + 2 and b[3] > bb[1] - 2
                side = (b[3] > bb[3] + 15) if up else (b[1] < bb[1] - 15)
                if thin and touch and side and bb[0] < (b[0] + b[2]) / 2 < bb[2] + 20:
                    ju.add(i)
    if jong and jung in HORI:
        jn = {i for i in left - ju if (box[i][1] + box[i][3]) / 2 < (bb[1] + bb[3]) / 2}
    elif jong:
        jn = {i for i in left - ju if (box[i][1] + box[i][3]) / 2 < base and box[i][3] < base + 90}
    cho = left - ju - jn
    parts = [sorted(cho), sorted(ju)]
    if jong:
        parts.append(sorted(jn))
    if not all(parts):
        raise ValueError(f'빈 낱자가 있다 {parts}')
    return parts


# 낱자마다 SUIT가 쓰는 획(윤곽선) 수의 범위. 나눈 것이 맞는지 가려내는 데 쓴다
STROKES = {
    'ㅏ': (1, 2), 'ㅐ': (2, 3), 'ㅑ': (2, 3), 'ㅒ': (3, 4), 'ㅓ': (1, 2), 'ㅔ': (2, 3), 'ㅕ': (2, 3), 'ㅖ': (3, 4), 'ㅗ': (1, 2), 'ㅘ': (2, 4), 'ㅙ': (3, 5), 'ㅚ': (2, 3),
    'ㅛ': (2, 3), 'ㅜ': (1, 2), 'ㅝ': (3, 4), 'ㅞ': (4, 5), 'ㅟ': (2, 3), 'ㅠ': (2, 3), 'ㅡ': (1, 1), 'ㅢ': (2, 2), 'ㅣ': (1, 1),
}


def used():
    """한 주의 화면에 나올 수 있는 음절: 코드와 자료에 적힌 한글 낱말 전부, 그리고 글쇠를 하나씩 누를 때 지나가는 꼴."""
    text = ''
    for f in ('week-days.mjs', 'week-copy.mjs', 'week-steps.mjs', 'week.mjs', 'lib/course.mjs'):
        src = (APP / f).read_text(encoding='utf-8')
        src = re.sub(r'/\*.*?\*/', '', src, flags=re.S)
        text += '\n'.join(re.sub(r'(^|\s)//.*$', '', line) for line in src.split('\n'))
    out = set(CHO) | set(JUNG) | {j for j in JONG if j}
    FIRST = {'ㅘ': 'ㅗ', 'ㅙ': 'ㅗ', 'ㅚ': 'ㅗ', 'ㅝ': 'ㅜ', 'ㅞ': 'ㅜ', 'ㅟ': 'ㅜ', 'ㅢ': 'ㅡ'}
    for word in re.findall('[가-힣]+', text):
        for i, ch in enumerate(word):
            k = ord(ch) - 0xAC00
            cho, jung, jong = k // 588, k % 588 // 28, k % 28
            make = lambda j, b=0: chr(0xAC00 + cho * 588 + j * 28 + b)
            out |= {ch, make(jung)}
            if JUNG[jung] in FIRST:
                out.add(make(JUNG.index(FIRST[JUNG[jung]])))
            # 뒤 글자의 첫소리가 잠깐 받침으로 붙는 꼴(김바 → 깁…)
            if i + 1 < len(word) and not jong:
                nxt = CHO[(ord(word[i + 1]) - 0xAC00) // 588]
                if nxt in JONG:
                    out.add(make(jung, JONG.index(nxt)))
    return out


def main():
    font = TTFont(APP / 'assets/fonts/SUIT-Variable.woff2')
    font = instantiateVariableFont(font, {'wght': WGHT}, inplace=False)
    cmap = font.getBestCmap()
    gs = font.getGlyphSet()
    out, bad = {}, []

    def d_of(items):
        svg = SVGPathPen(gs, ntos=lambda v: str(int(round(v))))
        pen = TransformPen(svg, (1, 0, 0, -1, 0, ASC))
        for rec in items:
            for op, args in rec:
                getattr(pen, op)(*args)
        return svg.getCommands()

    for code in sorted(cmap):
        ch = chr(code)
        if 0xAC00 <= code <= 0xD7A3:
            cs = contours(font, cmap[code])
            try:
                parts = split(ch, cs)
                lo, hi = STROKES[JUNG[(code - 0xAC00) % 588 // 28]]
                if not lo <= len(parts[1]) <= hi:
                    raise ValueError(f'가운뎃소리 획 수 {len(parts[1])}')
            except ValueError as e:
                bad.append((ch, str(e)))
                continue
            out[ch] = [d_of([cs[i][0] for i in p]) for p in parts]
        elif 0x3131 <= code <= 0x3163:
            out[ch] = [d_of([c for c, _ in contours(font, cmap[code])])]
    adv = {ch: gs[cmap[ord(ch)]].width for ch in ('가', 'ㄱ')}
    if '--목록' in sys.argv:
        print('못 나눈 음절', len(bad), bad[:60])
        return
    want = used()
    miss = sorted(c for c in want if 0xAC00 <= ord(c) <= 0xD7A3 and c not in out)
    for name, data in (('paths.json', {k: v for k, v in out.items() if k in want}), ('paths-all.json', out)):
        dst = APP / 'assets/glyph' / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8', newline='\n')
        print(name, '음절과 낱자', len(data), '크기', round(dst.stat().st_size / 1024), 'KB')
    print('글자 너비', adv, '없는 것', miss, '못 나눈 것', len(bad))


if __name__ == '__main__':
    main()
