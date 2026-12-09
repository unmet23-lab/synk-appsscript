"""synk.im 광고(/studio/ · /en/studio/) 하늘 판 짓기 — 2026-11-27.

  python -X utf8 짓기.py <후보 폴더> <공개본 사본 폴더> <그림 폴더>

<공개본 사본 폴더>에는 공개본의 studio/index.html과 en/studio/index.html이 있어야 한다.
두 쪽의 머리(메타 · 글꼴 · 방문 집계) · 메뉴 · 바닥은 그대로 두고 <article>만 이 폴더의 본문으로 바꾼다.
겉은 하늘 판(유호님 11-27 「하늘로 가기」)이다. 앞 시안(노랑 · 솔리오)은 11-27 밤에 짓는 길을 걷었다.
작품은 도담중공업 · OPALIN 「시스루」 · 「다리가 기억하는 것」 · 깨노니 「깨노니로 깨어나라」 넷이다(유호님 11-27 「예시프로젝트는 다리가 기억하는것, 도담중공업 이것만 남겨줘」 뒤 「여기에 오팔린 씨스루 추가해줘」, 12-02 「꺠노니 영상 우리 홈페이지랑 synkpulse에 업로드해」).
앱 단락은 최신 PULSE 고객 앱 화면 여섯 장(입장 · 의뢰서 세 막 · 방 둘)을 젤리 탭으로 넘긴다(같은 날 「pulse 앱 프론트가 다 예전버전이야」).
쪽 전용 파일: /assets/v11/pulse-y.css(바탕 짜임) · pulse-s.css(하늘 겉) · pulse-y.js · pulse-y-serif.woff2 · pulse-y-sans.woff2 · 그림.
SYNK Sans v11은 줄인 글꼴이라 빠진 글자는 SUIT에서 덧 글꼴로 뽑고, 그래도 없으면 멈춘다(그림 폴더에 공개본 synk-sans-v11.woff2를 둔다).
"""
import hashlib
import html
import os
import re
import shutil
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from PIL import Image

sys.stdout.reconfigure(encoding='utf-8')
EN_ONLY = '--en-only' in sys.argv[1:]
ARGS = [a for a in sys.argv[1:] if a != '--en-only']
OUT, LIVE, IMG = ARGS[:3]
DAY = '20261127'
TOUR = ('entry', 'pick', 'files', 'date', 'model', 'scenes')
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
FONTS = os.path.join(REPO, 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets')
V11 = os.path.join(OUT, 'assets', 'v11')


def rd(p):
    with open(p, encoding='utf-8', newline='') as f:
        return f.read().replace('\r\n', '\n').replace('\r', '\n')


def once(s, a, b, name):
    n = s.count(a)
    assert n == 1, f'{name}: {n}번'
    return s.replace(a, b)


# 윗줄 메뉴 「한국어와 유학」이 홈(/#road)으로 가던 것을 유학 쪽으로 고친다(유호님 11-28 「한국어와 유학 누르면 메인화면으로 가지거든? 이거 버그야 고쳐줘야해」)
NAV = (('<a data-g="road" href="/#road">', '<a data-g="road" href="/study-abroad/">'), ('<a data-g="road" href="/en/#road">', '<a data-g="road" href="/en/study-abroad/">'))


def nav(s):
    # 11-29 공개본(synk-policy e86173c4)부터 이미 고쳐져 있으면 그대로 둔다
    for a, b in NAV:
        s = s.replace(a, b)
    n = sum(s.count(b) for _, b in NAV)
    assert n == 1, f'메뉴 주소 {n}번'
    return s


META = {
    'ko': ('광고 — 브랜드를 드라마로 만드는 광고 · SYNK', '이야기가 끝나면 제품 이름이 남습니다. 한국 엔터테인먼트 산업 현장에서 10년 일한 사람이 AI 모델을 연출합니다.'),
    'en': ('Ads — Turning brands into drama · SYNK', 'When the story ends, the product name stays. Someone with ten years in Korea’s entertainment industry directs the AI models.'),
}
# 공유 그림(og/studio-ko.jpg · studio-en.jpg)은 하늘 첫 화면을 찍은 것이다. 카드가 넷이 된 12-02부터는 1333×700으로 찍어
# 1200×630으로 줄인다(넷째 카드까지 들어가게). 그림 폴더에 og-studio-ko.jpg · og-studio-en.jpg가 있으면 함께 담는다
OG_ALT = {
    'ko': 'SYNK 「광고」 쪽 첫 화면 — 하늘 아래 「브랜드를 드라마로 만드는 광고」 제목과 작품 네 편 카드',
    'en': 'First screen of the SYNK “Ads” page — the title “Turning brands into drama” under a blue sky, with cards for four films',
}


def build(lang):
    page = rd(os.path.join(LIVE, 'studio' if lang == 'ko' else 'en/studio', 'index.html'))
    body = rd(os.path.join(HERE, f'본문_{lang}.html'))
    # 하늘 판은 솔리오 구를 두지 않는다
    body = re.sub(r'\n    <div class="y-orb".*?</div>', '', body, count=1, flags=re.S)
    title, desc = META[lang]
    page = re.sub(r'<title>[^<]*</title>', f'<title>{title}</title>', page, count=1)
    for pat, val in ((r'(<meta name="description" content=")[^"]*(")', desc), (r'(<meta property="og:title" content=")[^"]*(")', title), (r'(<meta property="og:description" content=")[^"]*(")', desc)):
        page = re.sub(pat, lambda m: m.group(1) + val + m.group(2), page, count=1)
    page, n = re.subn(r'(<meta property="og:image:alt" content=")[^"]*(")', lambda m: m.group(1) + OG_ALT[lang] + m.group(2), page)
    assert n == 1, f'og:image:alt {n}번'
    a = page.index('<article id="ad"')
    b = page.index('</article>', a) + len('</article>')
    page = page[:a] + body.strip() + page[b:]
    # 하늘 판이 이미 올라간 공개본(12-01 synk-policy 604dd6af부터)에서 다시 지을 때는 이미 바뀐 자리를 그대로 둔다
    if '<body class="y s" data-tone="light">' not in page:
        page = once(page, '<body data-tone="light">', '<body class="y s" data-tone="light">', 'body')
    # 바닥의 방문 집계 한 줄은 뺀다(유호님 11-27 밤 「이 내용도 삭제해」). 집계 스크립트와 개인정보처리방침 설명은 그대로다
    # 11-29 공개본(synk-policy e86173c4)부터 이미 빠져 있다
    page, n = re.subn(r'<span class="foot-note">[^<]*<a href="/privacy/#visitor-stats(?:-en)?">[^<]*</a></span>', '', page)
    assert n <= 1 and 'visitor-stats"' not in page and 'visitor-stats-en"' not in page, f'foot-note {n}번'
    page = nav(page)
    if '/assets/v11/pulse-y.css?v=' in page:
        # 이미 하늘 판이면 세 파일의 토큰만 비우고 아래에서 새 값으로 채운다
        page, n = re.subn(r'(/assets/v11/pulse-(?:y\.css|s\.css|y\.js)\?v=)[0-9a-f]{12}', r'\g<1>000000000000', page)
        assert n == 3, f'쪽 파일 토큰 {n}번'
    else:
        css = re.search(r'<link rel="stylesheet" href="/assets/v11/detail\.css\?v=[0-9a-f]+">', page).group(0)
        page = once(page, css, css + '\n<link rel="stylesheet" href="/assets/v11/pulse-y.css?v=000000000000">'
                    + '\n<link rel="stylesheet" href="/assets/v11/pulse-s.css?v=000000000000">', 'css')
        # 공개본의 쪽 스크립트(여러 상세 쪽 공용)는 이 쪽의 부품이 없어 걷고, 이 쪽 스크립트를 둔다
        s0 = page.index('<script>(() => {', page.index('</footer>'))
        s1 = page.index('</script>', s0) + len('</script>')
        page = page[:s0] + '<script src="/assets/v11/pulse-y.js?v=000000000000" defer></script>' + page[s1:]
    out = os.path.join(OUT, 'studio' if lang == 'ko' else 'en/studio', 'index.html')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8', newline='') as f:
        f.write(page)
    return html.unescape(re.sub(r'<[^>]+>', ' ', re.sub(r'<script.*?</script>|<style.*?</style>', ' ', page[page.index('<body'):], flags=re.S)))


os.makedirs(V11, exist_ok=True)
if EN_ONLY:
    ko_body = rd(os.path.join(HERE, '본문_ko.html'))
    text = html.unescape(re.sub(r'<[^>]+>', ' ', ko_body)) + build('en')
else:
    text = build('ko') + build('en')
for src, dst in (('광고.css', 'pulse-y.css'), ('광고.js', 'pulse-y.js'), ('광고_하늘.css', 'pulse-s.css')):
    shutil.copyfile(os.path.join(HERE, src), os.path.join(V11, dst))
for n in ('pulse-sky.webp', 'pulse-night.webp', 'pulse-card-dodam-y.webp', 'pulse-card-opalin-y.webp', 'pulse-card-bridge-y.webp', 'pulse-card-kkenoni-y.webp'):
    shutil.copyfile(os.path.join(IMG, n), os.path.join(V11, n))
# 12-02에 더한 작품의 영상과 표지(영상은 R2 CDN으로 옮겨 IMG에 없으면 건너뛰되, 표지 webp는 필수다)
os.makedirs(os.path.join(OUT, 'assets', 'v10'), exist_ok=True)
shutil.copyfile(os.path.join(IMG, 'pulse-film-kkenoni-20261202.webp'), os.path.join(OUT, 'assets', 'v10', 'pulse-film-kkenoni-20261202.webp'))
mp4_src = os.path.join(IMG, 'pulse-film-kkenoni-20261202.mp4')
if os.path.exists(mp4_src):
    shutil.copyfile(mp4_src, os.path.join(OUT, 'assets', 'v10', 'pulse-film-kkenoni-20261202.mp4'))
else:
    assert '/assets/v10/pulse-film-kkenoni-20261202.mp4' not in rd(os.path.join(HERE, '광고.js')), '로컬 mp4 참조가 남아 있는데 파일이 없다'
for lang in ('ko', 'en'):
    src = os.path.join(IMG, f'og-studio-{lang}.jpg')
    if os.path.exists(src):
        os.makedirs(os.path.join(V11, 'og'), exist_ok=True)
        shutil.copyfile(src, os.path.join(V11, 'og', f'studio-{lang}.jpg'))
# 앱 화면은 날짜를 붙여 둔다(바뀌면 이름이 바뀌어 옛 그림이 캐시에 남지 않는다)
for k in TOUR:
    for m in ('', '-m'):
        shutil.copyfile(os.path.join(IMG, f'pulse-tour-{k}{m}.webp'), os.path.join(V11, f'pulse-tour-{k}{m}-{DAY}.webp'))
# 연출 구역의 로스터 무대 그림(12-08 시안)은 그림 폴더가 아니라 저장소 정본에서 바로 담는다
CAST = 'docs/마케팅/PULSE_AI모델_캐스팅_20260930'
CHAR = 'docs/캐릭터/오리지널5종_화보_20261208'
ROSTER = {
    'yuho-context.webp': 'docs/디자인/synk.im_PULSE로스터개편_시안_20261208/img/yuho-context.webp',
    'roster-solo.webp': 'docs/디자인/synk.im_PULSE로스터개편_시안_20261208/img/roster-solo.webp',
    **{f'roster-{k.lower()}.webp': f'{CAST}/site/img/groups/{k}/1.webp' for k in ('RIVET', 'NOCTIN')},
    **{f'logo-{k.lower()}.webp': f'docs/디자인/아이돌로고_정본_20261209/webp/{k.lower()}-lockup-h-white.webp' for k in ('RIVET', 'NOCTIN')},
    **{f'char-{k}.webp': f'{CHAR}/{k}-studio-169.webp' for k in ('mongle', 'solio', 'noya', 'yuzu', 'bito')},
}
ROSTER_DIR = os.path.join(V11, 'roster')
os.makedirs(ROSTER_DIR, exist_ok=True)
for n, src in ROSTER.items():
    p = os.path.join(REPO, *src.split('/'))
    assert os.path.exists(p), f'로스터 그림 정본이 없다: {src}'
    dst = os.path.join(ROSTER_DIR, n)
    if n.startswith('logo-'):
        # 화면에서 높이 26~54px로 쓰는 로고는 3배(높이 160px) 웹 크기로 줄여 순수 픽셀(메타 0)로 저장한다
        with Image.open(p) as im:
            im = im.convert('RGBA')
            th = 160
            tw = max(1, round(im.width * th / im.height))
            im = im.resize((tw, th), Image.Resampling.LANCZOS)
            clean = Image.new('RGBA', im.size)
            clean.putdata(list(im.getdata()))
            clean.save(dst, 'WEBP', quality=88, method=6)
    else:
        shutil.copyfile(p, dst)

# 글자: 화면 글(두 쪽)과 스크립트 속 작품 글(주석 밖의 따옴표 글)
js = re.sub(r'/\*.*?\*/|//[^\n]*', ' ', rd(os.path.join(HERE, '광고.js')), flags=re.S)
text += ' '.join(re.findall(r"'([^'\n]*)'", js))
sans = TTFont(os.path.join(IMG, 'synk-sans-v11.woff2')).getBestCmap()
miss = sorted({c for c in text if ord(c) > 0x7E and ord(c) not in sans and not c.isspace()})
print('SYNK Sans v11에 없는 글자:', ''.join(miss) or '없음')

# 빠진 글자만 SUIT에서 골라 덧 글꼴로 둔다(SUIT는 OFL · 예약 이름 「SUIT」라 이름 칸을 SYNK Sans Y로 바꾼다 — 새로짓기 글꼴줄이기.py와 같은 규칙)
suit = TTFont(os.path.join(FONTS, 'SUIT.woff2'))
keep = sorted(ord(c) for c in miss if ord(c) in suit.getBestCmap())
o2 = subset.Options(); o2.flavor = 'woff2'; o2.layout_features = ['*']; o2.name_IDs = ['*']; o2.name_languages = ['*']; o2.name_legacy = True; o2.notdef_outline = True; o2.hinting = False
s2 = subset.Subsetter(o2); s2.populate(unicodes=keep or [0x20]); s2.subset(suit)
for rec in suit['name'].names:
    if rec.nameID in {0, 7, 8, 9, 10, 11, 12, 13, 14}:
        continue
    t = rec.toUnicode()
    if 'SUIT' in t:
        rec.string = t.replace('SUIT Variable', 'SYNK Sans Y').replace('SUITVariable', 'SYNKSansY').replace('SUIT', 'SYNK Sans Y')
suit.flavor = 'woff2'
sans_out = os.path.join(V11, 'pulse-y-sans.woff2')
suit.save(sans_out)
left = [c for c in miss if ord(c) not in TTFont(sans_out).getBestCmap()]
print('덧 글꼴', os.path.getsize(sans_out), '바이트, 그래도 없는 글자:', ''.join(left) or '없음')

# 명조: 두 쪽의 모든 글자로 줄인다(작품 고르기 글이 스크립트에서 바뀌므로)
chars = ''.join(sorted(set(text) | set(' 0123456789PULSE.,!?「」·—')))
opt = subset.Options(); opt.flavor = 'woff2'; opt.layout_features = ['*']; opt.name_IDs = ['*']; opt.notdef_outline = True
font = TTFont(os.path.join(FONTS, 'NotoSerifKR-300.woff2'))
sub = subset.Subsetter(opt); sub.populate(text=chars); sub.subset(font)
out_font = os.path.join(V11, 'pulse-y-serif.woff2')
font.flavor = 'woff2'
font.save(out_font)
serif = TTFont(out_font).getBestCmap()
miss_s = sorted({c for c in chars if ord(c) > 0x2FF and ord(c) not in serif and not c.isspace()})
print('명조 줄인 판', os.path.getsize(out_font), '바이트, 빠진 글자:', ''.join(miss_s) or '없음')
assert not left, '새 글자가 SYNK Sans v11에도 SUIT에도 없다'

# ?v= 토큰: 이 쪽이 새로 부르는 파일은 공개본에 앞 토큰이 없어 tools/공개.js가 채우지 않는다(카본 studio-sky-20261201 B7 · B8).
# 내용 해시 앞 12자로 채운다. 글꼴 · 그림 → CSS → 쪽 차례로 채워야 CSS 해시가 글꼴 토큰까지 담는다.
def h12(name):
    with open(os.path.join(V11, name), 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()[:12]


for css in ('pulse-y.css', 'pulse-s.css'):
    p = os.path.join(V11, css)
    s = rd(p)
    s, n = re.subn(r'/assets/v11/(pulse-y-sans\.woff2|pulse-y-serif\.woff2|pulse-sky\.webp|pulse-night\.webp)(?!\?)', lambda m: f'/assets/v11/{m.group(1)}?v={h12(m.group(1))}', s)
    assert n >= 2, (css, n)
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)
for path in (('en/studio/index.html',) if EN_ONLY else ('studio/index.html', 'en/studio/index.html')):
    p = os.path.join(OUT, path)
    s = rd(p)
    for name in ('pulse-y.css', 'pulse-s.css', 'pulse-y.js'):
        s = once(s, f'/assets/v11/{name}?v=000000000000', f'/assets/v11/{name}?v={h12(name)}', f'{path} {name}')
    assert '000000000000' not in s, path
    # 로스터 그림: 본문에는 토큰 없이 적혀 있다. 다시 지어도 겹치지 않게 이미 붙은 토큰은 걷고 새 값으로 채운다
    s = re.sub(r'(/assets/v11/roster/[\w.-]+\.webp)\?v=[0-9a-f]{12}', r'\1', s)
    used = set(re.findall(r'/assets/v11/roster/([\w.-]+\.webp)', s))
    assert used and used <= set(ROSTER), (path, sorted(used - set(ROSTER)))
    s, n = re.subn(r'/assets/v11/roster/([\w.-]+\.webp)', lambda m: f'/assets/v11/roster/{m.group(1)}?v={h12("roster/" + m.group(1))}', s)
    assert n >= len(ROSTER), (path, '로스터 그림 토큰', n)
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)
print('ok', OUT)
