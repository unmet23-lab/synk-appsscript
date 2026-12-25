# 화면 글꼴을 쓰는 글자만 남겨 줄인다: python -X utf8 bake/font.py  -> assets/font/suit.woff2, inter.woff2, pen.woff2(모루의 팻말과 벽 사진의 손글씨, 나눔손글씨 펜 OFL)
import glob, io, os, re
from fontTools import subset
HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, '../../../docs/브랜드_폰트')
OUT = os.path.join(HERE, '../assets/font')
os.makedirs(OUT, exist_ok=True)
text = ''.join(io.open(f, encoding='utf-8').read() for f in glob.glob(os.path.join(HERE, '../core/*.mjs')) + glob.glob(os.path.join(HERE, '../view/hud.mjs')) + [os.path.join(HERE, '../game.mjs'), os.path.join(HERE, '../index.html')])
ko = set(re.findall(r'[가-힣]', text))
base = set(map(chr, range(0x20, 0x7F))) | set('…·“”‘’「」×–—')
cyr = set(map(chr, range(0x410, 0x450))) | set('ЁёӨөҮү')


def cut(src, dst, chars, **o):
    a = subset.Options(flavor='woff2', layout_features=['kern', 'liga', 'calt', 'tnum', 'ccmp', 'locl', 'mark'], **o)
    f = subset.load_font(src, a)
    s = subset.Subsetter(a)
    s.populate(unicodes=[ord(c) for c in chars])
    s.subset(f)
    subset.save_font(f, dst, a)
    print(os.path.basename(dst), len(chars), '글자', os.path.getsize(dst) // 1024, 'KB')


cut(os.path.join(FONT, 'SUIT/SUIT-Variable.woff2'), os.path.join(OUT, 'suit.woff2'), ko | base)
cut(os.path.join(FONT, 'InterTight/InterTight-Variable.woff2'), os.path.join(OUT, 'inter.woff2'), base | cyr)
pen = io.open(os.path.join(HERE, '../core/orders.mjs'), encoding='utf-8').read()          # 벽의 사진마다 한마디와 요리 이름이 적히니 모든 대사를 담는다
cut(os.path.join(HERE, '../../../docs/마케팅/LAB_냉장고메모_20261118/remotion/public/fonts/NanumPenScript-Regular.ttf'), os.path.join(OUT, 'pen.woff2'), set(re.findall(r'[가-힣]', pen)) | set(' ,.!?…0123456789'))
