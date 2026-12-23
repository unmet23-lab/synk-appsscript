# python 소개서묶기.py <안> <나갈 원고.html>
# 시안 쪽들을 파일 하나로 열리는 소개서 원고(_src_)로 묶는다. 이 폴더에서 node <안>.cjs 로 쪽을 지은 다음에 부른다.
#   그림: 보이는 자리만 잘라 화면의 두 배 밀도로 줄여 심는다. 가려진 부분은 파일에 남기지 않는다.
#   글꼴: 굵기마다 실제로 쓰인 글자만 담은 TrueType 정적 글꼴을 문서 끝에 심는다. PDF에 글자가 글자로 실린다.
import sys, os, io, re, json, base64, subprocess
from PIL import Image
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

안, 나갈 = sys.argv[1], sys.argv[2]
나갈 = os.path.abspath(나갈); os.chdir(os.path.dirname(os.path.abspath(__file__)))
subprocess.run(['node', '소개서자리.cjs', 안], check=True)  # 그림마다 보이는 자리와 굵기마다 쓰인 글자를 잰다
h = io.open(f'{안}.html', encoding='utf-8').read()
with io.open('_자리.json', encoding='utf-8') as j: J = json.load(j)
os.remove('_자리.json')
b64 = lambda b: base64.b64encode(b).decode()

def 그림글(g):
    if g['src'].endswith('.svg'):
        return None
    C, V = g['C'], g['V']; ex = 1  # 칸 밖으로 1px 여유를 두어 이음새가 비치지 않게 한다
    l, t, r, b = max(C['x'], V['l'] - ex), max(C['y'], V['t'] - ex), min(C['x'] + C['w'], V['r'] + ex), min(C['y'] + C['h'], V['b'] + ex)
    kx, ky = g['nw'] / C['w'], g['nh'] / C['h']
    im = Image.open(g['src']).convert('RGB').crop((round((l - C['x']) * kx), round((t - C['y']) * ky), round((r - C['x']) * kx), round((b - C['y']) * ky)))
    배 = min(1, 2 * (r - l) / im.width)
    if 배 < 1: im = im.resize((round(im.width * 배), round(im.height * 배)), Image.LANCZOS)
    화면 = 'app-' in g['src']; o = io.BytesIO(); im.save(o, 'JPEG', quality=95 if 화면 else 89, optimize=True, progressive=False, subsampling=0)
    자리 = f"left:{l - g['바탕'][0]:.2f}px;top:{t - g['바탕'][1]:.2f}px;width:{r - l:.2f}px;height:{b - t:.2f}px" + (f";z-index:{g['z']}" if g['z'] != 'auto' else '')
    print(f"  {g['src'][3:]:26} {g['nw']}x{g['nh']} → {im.width}x{im.height} {len(o.getvalue()) // 1024}KB")
    return f'<img class="ab" src="data:image/jpeg;base64,{b64(o.getvalue())}" style="{자리}" alt="{g["alt"]}">'

n = 0
def 갈기(m):
    global n
    g = J['그림'][n]; n += 1
    assert g['src'] in m.group(0), (g['src'], m.group(0)[:120])
    새 = 그림글(g)
    if 새: return 새
    s = io.open(g['src'], encoding='utf-8').read()
    return m.group(0).replace(g['src'], 'data:image/svg+xml;base64,' + b64(s.encode()))
h = re.sub(r'<img\b[^>]*>', 갈기, h); assert n == len(J['그림']) and '그림/' not in h, (n, len(J['그림']))

# 글꼴
def 굽기(f, w, 글):
    t = TTFont(f, recalcTimestamp=False); t = instancer.instantiateVariableFont(t, {'wght': w}); 글자 = [ord(c) for c in 글 if ord(c) in t.getBestCmap()]
    if not 글자: return None
    o = subset.Options(); o.layout_features = ['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark', 'mkmk']; o.flavor = 'woff2'; o.hinting = False; o.notdef_outline = True; o.name_IDs = [1, 2, 4, 6]
    s = subset.Subsetter(o); s.populate(unicodes=글자); s.subset(t); t.flavor = 'woff2'; b = io.BytesIO(); t.save(b); return b.getvalue()
얼굴 = []; 합 = 0
for w, 글 in sorted(J['글'].items(), key=lambda v: int(v[0])):
    for 이름, f in (('Inter Tight', '글꼴/InterTight-Variable.woff2'), ('SUIT', '글꼴/SUIT.woff2')):
        b = 굽기(f, int(w), 글 + ' \u00a0')
        if b: 얼굴.append(f"@font-face{{font-family:'{이름}';font-weight:{w};font-display:block;src:url(data:font/woff2;base64,{b64(b)}) format('woff2')}}"); 합 += len(b)
print('글꼴', len(얼굴), '벌', 합 // 1024, 'KB')

css = re.search(r'<style>(.*?)</style>', h, re.S).group(1); css = re.sub(r'@font-face\{[^}]*\}\s*', '', css).replace('html,body{background:#8a8a8a}', 'html,body{background:#fff}').strip()
몸 = re.search(r'<body>(.*)</body>', h, re.S).group(1)
# 발표물 도구의 글꼴 점검은 숫자로 적은 굵기를 도구가 심는 SUIT 범위로 잰다. 300은 우리가 직접 심으니 이름으로 부른다
몸 = 몸.replace('font-weight:300', 'font-weight:var(--light)'); css = ':root{--light:300}\n' + css.replace('font-weight:300', 'font-weight:var(--light)')
머리 = '''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1280">
<title>SYNK PULSE 앱 소개서</title>
<!--
  SYNK PULSE 앱 소개서 원고(16:9, 10쪽). 2026-12-23 유호님이 고르신 「고친 A」다. 굽기: node tools/발표물빌드.js --pdf
  이 파일은 손으로 고치지 않는다. 문구와 짜임은 docs/디자인/PULSE_소개서_시안_20261222/시안/ 에서 고치고, 그 폴더 설명서의 「지금 소개서 짓는 법」으로 다시 묶는다.
  글은 카본이 쓰고 네온이 다듬은 문구 묶음(문구.json)에서만 온다. 향수 브랜드 ONDO는 가상 예시이고 실제 의뢰나 결제는 넣지 않았다.
  그림과 글꼴은 data 주소로 이 파일 안에 심었다(발표물은 파일 하나로 열린다). 글꼴은 SUIT와 Inter Tight 가변 글꼴에서 굵기마다 뜬 TrueType이라 PDF에 글자로 실린다.
-->
<style>
/*@FONTS@*/
'''
글 = 머리 + css + '\n</style>\n</head>\n<body>\n' + 몸.strip() + '\n<!-- 굵기마다 실제로 쓰인 글자만 담은 SUIT와 Inter Tight 정적 글꼴(TrueType) -->\n<link rel="stylesheet" href="data:text/css;base64,' + b64(''.join(얼굴).encode()) + '">\n</body>\n</html>\n'
io.open(나갈, 'w', encoding='utf-8', newline='\n').write(글); print(나갈, round(len(글.encode()) / 1e6, 2), 'MB')
