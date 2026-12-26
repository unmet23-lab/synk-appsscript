"""이 앱에 뜨는 글자만 남겨 글꼴 두 벌을 줄인다: python -X utf8 experiences/synk-hangul/fonts/make.py

앱의 글을 바꿔 tests/글꼴.test.mjs가 빠진 글자를 알려 주면 다시 돌린다.
SUIT는 「SUIT」라는 이름을 지키는 조건으로 나눠 주는 글꼴이라, 줄인 것은 안에 적힌 이름을 Alley Sans로 바꾼다.
노래 놀이는 앱의 온전한 글꼴에 기대므로 줄이지 않은 한 벌(suit-full)도 함께 둔다. 노래를 열 때만 받는다.
"""
import io, json, pathlib, shutil, subprocess
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = pathlib.Path(__file__).resolve().parent
FULL = HERE.parents[1] / 'mongle-app/assets/fonts'
text = subprocess.run(['node', str(HERE / 'chars.mjs')], capture_output=True, check=True).stdout.decode('utf-8')
basic = {chr(c) for c in range(0x20, 0x7F)} | set('·×–—‘’“”…₮₩')
kept = {}
for source, out, more in (('SUIT-Variable', 'alley-ko', ''), ('InterTight-Variable', 'alley-la', ''.join(map(chr, [*range(0xA1, 0x100), *range(0x410, 0x450)])) + 'ЁёӨөҮү')):
    font = TTFont(FULL / f'{source}.woff2', recalcTimestamp=False)      # 같은 글이면 같은 파일이 나온다
    want = sorted((set(text) | basic | set(more)) & {chr(c) for c in font.getBestCmap()})
    options = subset.Options(flavor='woff2', hinting=False, name_IDs=['*'], notdef_outline=True)
    cut = subset.Subsetter(options); cut.populate(text=''.join(want)); cut.subset(font)
    for r in list(font['name'].names):
        old = r.toUnicode()
        if 'SUIT' in old and r.nameID not in (0, 13, 14):
            new = old.replace('SUITVariable', 'AlleySans').replace('SUIT Variable', 'Alley Sans').replace('SUIT', 'Alley Sans')
            font['name'].setName(new.replace(' ', '') if r.nameID == 6 else new, r.nameID, r.platformID, r.platEncID, r.langID)
    font.flavor = 'woff2'; page = io.BytesIO(); font.save(page); (HERE / f'{out}.woff2').write_bytes(page.getvalue())
    kept[out] = ''.join(want); print(f'{out}: {len(want)}자, {len(page.getvalue()):,}바이트')
(HERE / 'chars.json').write_text(json.dumps(kept, ensure_ascii=False, indent=1) + '\n', encoding='utf-8', newline='\n')
for name in ('SUIT-OFL.txt', 'InterTight-OFL.txt'): shutil.copyfile(FULL / name, HERE / name)
shutil.copyfile(FULL / 'SUIT-Variable.woff2', HERE / 'suit-full.woff2')
print('두 글꼴 어디에도 없는 글자:', ''.join(sorted(set(text) - set(kept['alley-ko']) - set(kept['alley-la']))) or '없음')
