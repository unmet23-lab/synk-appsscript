"""가게 한 장 화면의 종이에 찍힌 글씨(명조)를 예시 글에 쓰는 글자만 담아 다시 뽑는다.

    python -X utf8 docs/디자인/가게한장_무대_20261225/글꼴.py

예시 글(index.html의 .ob-s와 .ob-tent 안 <p>)을 고친 뒤 한 번 돌리고, style.css를 부르는 ?v= 값을 올린다.
원본은 Windows에 있는 Noto Serif KR(SIL Open Font License 1.1)이고 저작권과 라이선스 이름표를 글꼴 안에 남긴다.
빠진 글자가 있으면 experiences/synk-home-v2/owner-sheet.test.mjs가 알려 준다.
"""
import os
import re
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

뿌리 = Path(__file__).resolve().parents[3]
화면 = 뿌리 / 'experiences/synk-home-v2/public/ai/owners/sheet'
원본 = Path(os.environ.get('NOTO_SERIF_KR', 'C:/Windows/Fonts/NotoSerifKR-VF.ttf'))

글 = ''.join(
    re.sub(r'<[^>]+>', '', p)
    for 종이 in re.findall(r'<div class="ob ob-(?:s |tent).*?</div>', (화면 / 'index.html').read_text('utf-8'), re.S)
    for p in re.findall(r'<p>.*?</p>', 종이, re.S)
)
글자 = ''.join(sorted(set(글) - set('\r\n')))
assert len(글자) > 20, '예시 글을 찾지 못했다. index.html의 .ob-s, .ob-tent를 확인한다'

글꼴 = TTFont(원본)
고르기 = subset.Options()
고르기.layout_features = ['kern', 'palt']
고르기.name_IDs = [0, 1, 2, 13, 14]
고르기.notdef_outline = True
고르기.hinting = False
일 = subset.Subsetter(고르기)
일.populate(text=글자)
일.subset(글꼴)
글꼴 = instancer.instantiateVariableFont(글꼴, {'wght': (500, 900)})
글꼴.flavor = 'woff2'
나갈곳 = 화면 / 'print.woff2'
글꼴.save(나갈곳)
print(f'{len(글자)}자, {나갈곳.stat().st_size:,}바이트: {글자.strip()}')
