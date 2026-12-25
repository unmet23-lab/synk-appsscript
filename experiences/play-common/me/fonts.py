"""「여기서도 쓸까요?」 카드에 나오는 글자만 남긴 글꼴 둘을 fonts/에 굽는다.
실행: python -X utf8 experiences/play-common/me/fonts.py
글자 모양과 굵기 축은 원본 그대로다. SUIT은 예약 이름이라 줄인 글꼴의 이름을 SYNK Me로 바꾼다."""
import pathlib, shutil, subprocess
from fontTools import subset
from fontTools.ttLib import TTFont

HERE = pathlib.Path(__file__).resolve().parent
SOURCE = HERE.parents[2] / 'docs/브랜드_폰트'
probe = "const m = await import(process.argv[1]); process.stdout.write(JSON.stringify([m.FROM, m.WHAT, m.SAY]))"
text = subprocess.run(['node', '--input-type=module', '-e', probe, (HERE / 'ask.mjs').as_uri()], capture_output=True, check=True).stdout.decode('utf-8')
(HERE / 'fonts').mkdir(exist_ok=True)
for out, source, license, wanted in [
    ('me-ko', 'SUIT/SUIT-Variable.woff2', 'SUIT/LICENSE_OFL.txt', lambda c: 0xAC00 <= c <= 0xD7A3),
    ('me-la', 'InterTight/InterTight-Variable.woff2', 'InterTight/OFL.txt', lambda c: 0x20 <= c <= 0x2FF or 0x400 <= c <= 0x4FF or 0x2000 <= c <= 0x206F),
]:
    font = TTFont(SOURCE / source, recalcTimestamp=False)
    options = subset.Options(layout_features=['kern', 'mark', 'mkmk', 'ccmp', 'calt'], name_IDs=['*'], notdef_outline=True)
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=sorted({ord(c) for c in text if wanted(ord(c))}))
    cutter.subset(font)
    for record in font['name'].names:
        if record.nameID in (1, 3, 4, 16): record.string = 'SYNK Me'
        if record.nameID in (6, 25): record.string = 'SYNKMe'
    font.flavor = 'woff2'
    font.save(HERE / f'fonts/{out}.woff2')
    shutil.copyfile(SOURCE / license, HERE / f'fonts/{out}-OFL.txt')
    print(out, len(font.getBestCmap()), '자', (HERE / f'fonts/{out}.woff2').stat().st_size, '바이트')
