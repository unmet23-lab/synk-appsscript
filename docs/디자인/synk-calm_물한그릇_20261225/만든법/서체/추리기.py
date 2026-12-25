"""화면에 나오는 글자만 담은 SUIT를 다시 만든다. 글을 고친 뒤에 돌린다.
   python -X utf8 추리기.py      빠진 글자가 있으면 다른 서체로 그려지므로 끝에 확인한다."""
import re, sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parents[2]
SOURCE = Path('C:/Users/q1212/Documents/SYNK-appsscript/experiences/synk-calm/assets/fonts/SUIT-Variable.woff2')
OUT = HERE / '시안/art/suit.woff2'
text = ''.join((HERE / '시안' / f).read_text('utf-8') for f in ('water-room.mjs', 'index.html'))
text = re.sub(r'(?<!:)//[^\n]*', '', re.sub(r'/\*.*?\*/|<!--.*?-->', '', text, flags=re.S))      # 설명 글은 화면에 나오지 않는다
want = set(text) | set(map(chr, range(0x20, 0x7F))) | set('·…’‘”“')
o = subset.Options(); o.flavor = 'woff2'; o.notdef_outline = True
f = subset.load_font(str(SOURCE), o)
s = subset.Subsetter(o); s.populate(unicodes=[ord(c) for c in want if ord(c) >= 0x20]); s.subset(f)
subset.save_font(f, str(OUT), o)
have = {chr(c) for c in TTFont(OUT).getBestCmap()}
print(OUT.stat().st_size, '바이트, 글자', len(have), '빠짐', ''.join(sorted(c for c in set(re.findall('[가-힣]', text)) if c not in have)) or '없음')
