# 화면에 나오는 글자만 추려 작은 글꼴을 만든다. 말이 늘면 다시 돌린다. 옷마다 제 글꼴을 갖는다(assets/fonts, level/assets/fonts).
#   python experiences/synk-rally/build/fonts.py
import glob, io, os, re
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..'); FROM = os.path.join(ROOT, '../mongle-app/assets/fonts')
basic = ''.join(map(chr, range(0x20, 0x7f))) + '’‘“”…–' + '계속 이어서 하기 다음 공부로 돌아가기 배우러 오늘 하루 마치기'          # 뒤쪽은 앱이 끝 장면의 단추에 실어 보낼 만한 말(onward)
def code(f): return re.sub(r'/\*.*?\*/|//[^\n]*', '', open(f, encoding='utf8').read(), flags=re.S)          # 풀이 글의 글자까지 담지 않는다
def hangul(*where): return ''.join(sorted(set(re.findall(r'[가-힣ㄱ-ㅣ]', ''.join(code(f) for w in where for f in glob.glob(os.path.join(ROOT, w)))))))
latin = re.sub('[가-힣]', '', basic) + ''.join(map(chr, range(0xA0, 0x180))) + ''.join(map(chr, range(0x400, 0x500))) + '₮₩'


def cut(src, folder, out, text, lo, hi):
    OUT = os.path.join(ROOT, folder, 'fonts'); os.makedirs(OUT, exist_ok=True)
    f = TTFont(os.path.join(FROM, src)); o = subset.Options(); o.layout_features = ['kern', 'liga', 'calt', 'tnum', 'locl', 'ccmp', 'mark']; o.notdef_outline = True; s = subset.Subsetter(o); s.populate(text=text); s.subset(f)
    b = io.BytesIO(); f.flavor = None; f.save(b); b.seek(0); f = instancer.instantiateVariableFont(TTFont(b), {'wght': (lo, hi)}); f.flavor = 'woff2'; f.save(os.path.join(OUT, out)); print(out, os.path.getsize(os.path.join(OUT, out)), '바이트', len(set(text)), '자')


if __name__ == '__main__':
    cut('SUIT-Variable.woff2', 'assets', 'suit-rally.woff2', hangul('*.mjs', 'decks/*.json', '*.html', 'view/*.mjs') + basic, 500, 800); cut('InterTight-Variable.woff2', 'assets', 'inter-rally.woff2', latin, 400, 700)
    cut('SUIT-Variable.woff2', 'level/assets', 'suit-level.woff2', hangul('level/*.mjs', 'level/view/*.mjs', 'words.mjs') + basic, 300, 800); cut('InterTight-Variable.woff2', 'level/assets', 'inter-level.woff2', latin, 300, 800)
