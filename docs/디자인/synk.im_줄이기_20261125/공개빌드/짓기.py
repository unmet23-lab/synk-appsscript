"""synk.im 홈(한국어 · 영어)을 공개 꼴로 짓는다.

쓰임: python 짓기.py <공개본 폴더> <시안 폴더> <출력 폴더>
  공개본 폴더: index.html · en.html (지금 공개본. 질문창 · 소식 · PC 앱 받기 조각을 여기서 옮긴다)
    옛 홈(11-27 전)과 이 스크립트가 지은 새 홈 모두 받는다. 새 홈이면 아래 고침(창 안 스크롤 · 화성 줄 · 솔리오 안내 줄 · 방문 집계 줄)이
    이미 되어 있으니 건너뛴다. 다른 세션이 라이브에서 바꾼 조각(PC 앱 판번호, 기준일)은 그대로 옮긴다.
  시안 폴더: a/town-port.webp · a/hall-front-port.webp · a/opalin-port.mp4 · a/opalin-port.webp · f/mono.woff2
  광고 칸 영상과 포스터는 이 폴더의 광고칸_오팔린.py가 시안 폴더에 만든다(OPALIN 「시스루」 2분 16.67초~2분 24.43초).
  묻기 창의 사업 고르기(젤리 오브제)는 시안 폴더의 a/jelly/(base.webp · <사업>.mp4 · <사업>.webp · 판.json)다.
  ../질문창_20261126/젤리오브제/의 블렌더/젤리오브제.py가 굽고 다듬기.py가 만든다.
  묻기 창 자료는 이 폴더의 묻기_ko.json · 묻기_en.json, 명조는 PULSE 고객 앱의 NotoSerifKR-300과 브랜드 폰트의 Noto Serif Display Light다.
  출력 폴더: index.html · en/index.html · assets/v12/…  (og 그림은 og.mjs가 뒤에 넣고 다시 짓는다)
"""
import hashlib, json, re, shutil, sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
LIVE, DRAFT, OUT = map(Path, sys.argv[1:4])
HERE = Path(__file__).parent
V = OUT / 'assets/v12'
(V / 'home').mkdir(parents=True, exist_ok=True)
(V / 'og').mkdir(exist_ok=True)
(V / 'jelly').mkdir(exist_ok=True)
(OUT / 'en').mkdir(exist_ok=True)


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()[:12]


def put(src, rel):
    shutil.copyfile(src, V / rel)
    return f'/assets/v12/{rel}?v={sha(V / rel)}'


TOWN = put(DRAFT / 'a/town-port.webp', 'home/town.webp')
HALL = put(DRAFT / 'a/hall-front-port.webp', 'home/hall.webp')
FILM = put(DRAFT / 'a/opalin-port.mp4', 'home/opalin.mp4')
POSTER = put(DRAFT / 'a/opalin-port.webp', 'home/opalin.webp')
MONO = put(DRAFT / 'f/mono.woff2', 'dm-mono-500.woff2')
# 묻기 창 사업 고르기: 젤리 오브제 넷(바탕 한 장 + 누르면 그 오브제가 제 일을 하는 2.8초 영상과 끝 모습)
JK = ['study', 'ai', 'ads', 'company']
JP = json.loads((DRAFT / 'a/jelly/판.json').read_text('utf8'))
JBASE = put(DRAFT / 'a/jelly/base.webp', 'jelly/base.webp')
JVID = {k: put(DRAFT / f'a/jelly/{k}.mp4', f'jelly/{k}.mp4') for k in JK}
JEND = {k: put(DRAFT / f'a/jelly/{k}.webp', f'jelly/{k}.webp') for k in JK}
REPO = HERE.parents[3]
SERIF = put(REPO / 'docs/마케팅/온라인마케팅지도/engagement/company/public/pulse-app/assets/NotoSerifKR-300.woff2', 'serif-ko.woff2')
SERIFL = put(REPO / 'docs/브랜드_폰트/NotoSerifDisplay/NotoSerifDisplay-Light-latin.woff2', 'serif-latin.woff2')
css = (HERE / 'home.css').read_text('utf8').replace('url(/assets/v12/dm-mono-500.woff2)', f'url({MONO})')
for a, b in (('url(/assets/v12/serif-ko.woff2)', f'url({SERIF})'), ('url(/assets/v12/serif-latin.woff2)', f'url({SERIFL})')):
    assert css.count(a) == 1, a
    css = css.replace(a, b)
(V / 'home.css').write_text(css, 'utf8', newline='\n')
(V / 'home.js').write_text((HERE / 'home.js').read_text('utf8'), 'utf8', newline='\n')
CSS, JS = f'/assets/v12/home.css?v={sha(V / "home.css")}', f'/assets/v12/home.js?v={sha(V / "home.js")}'
# 11-30에 지운 옛 쪽의 주소. 남은 앱(/path/app/ · /pulse/casting/ · /atlas/0.1.0/ 같은)과 /world/invite/mn/은 잡지 않는다
OLD = re.compile(r'(?:(?:https://)?synk\.im|(?<![A-Za-z0-9_.-]))/(?:en/)?(?:atlas|lab|path|pulse|shift|mn|practice)/(?:ai/)?(?![A-Za-z0-9_-])')
# 묻기 창 자료: 메모 칸을 빼고 한 줄로 싣는다
ASK = {}
for k in ('ko', 'en'):
    j = json.loads((HERE / f'묻기_{k}.json').read_text('utf8'))
    j.pop('note', None)
    j = json.dumps(j, ensure_ascii=False, separators=(',', ':'))
    assert not OLD.search(j), (f'묻기_{k}.json에 지운 옛 쪽 주소', OLD.findall(j)[:5])
    (V / f'ask-{k}.json').write_text(j, 'utf8', newline='\n')
    ASK[k] = f'/assets/v12/ask-{k}.json?v={sha(V / f"ask-{k}.json")}'


def one(t, pat):
    m = re.findall(pat, t, re.S)
    assert len(m) == 1, (pat, len(m))
    return m[0]


L = {
    'ko': dict(
        src='index.html', url='https://synk.im/', base='', html='<html lang="ko">', home='SYNK 홈', langs='언어',
        lang='<b aria-current="true">한글</b><a href="/en/" hreflang="en" lang="en">ENG</a><a href="/ub/?lang=mn" hreflang="mn" lang="mn">MN</a>',
        title='SYNK — 한국 유학, AI 강의, 광고',
        desc='끝까지 책임지는 한국 유학, 실전 AI 활용 강의, 브랜드를 드라마로 만드는 광고. SYNK가 하는 세 가지 일입니다.',
        og='세 칸으로 나뉜 첫 화면. 「끝까지 책임지는 한국 유학」 마을, 「실전 AI 활용 강의」 강의장, 「브랜드를 드라마로 만드는 광고」 장면 — SYNK 홈페이지 첫 화면',
        h1='SYNK — 끝까지 책임지는 한국 유학, 실전 AI 활용 강의, 브랜드를 드라마로 만드는 광고',
        a=('끝까지 책임지는', '한국 유학'), b=('실전', 'AI 활용 강의'), c=('브랜드를 드라마로 만드는', '광고'),
        town='집, 교실, 대학 정문, 회사, 카페가 한 길로 이어진 마을', hall='강사가 청중을 보며 큰 화면을 가리키는 강의장. 화면 글은 「synk는 지금도 일합니다. 이렇게 30여 가지가 사람 없이 돕니다」',
        film='OPALIN 「시스루」 뮤직비디오의 장면', pins='한국 유학의 다섯 가지 일',
        pin=('한국어', '교실', '유학', '취업', '모임'),
        scr=('synk는 지금도 일합니다', '서울 지금', '이렇게 30여 가지가 사람 없이 돕니다'),
        quick='바로 가기', askgo='무엇이든 물어보세요', news='새 소식', me='내 홈',
        foot='바닥 메뉴', founder='회사', privacy='개인정보처리방침', terms='이용약관', delete='데이터 삭제',
        biz=('사업자등록번호를 알려주세요.', '사업자 정보'), close='닫기',
        pf=('한국어 연습과 솔리오를 계정 하나로 씁니다.', '혼자 일하는 사람의 AI 업무 앱 솔리오와 한국어 연습이 이 앱에 들어 있습니다.'),
        ask=('묻기', '무엇이든<br>물어보세요'), now=('소식', '최근에<br>새로 연 것'),
        st=('자주 묻는 질문', '어느 사업이 궁금하세요'), ph='질문을 적거나 위에서 고르세요', qlabel='질문', sendl='묻기',
        jl=('한국 유학', 'AI 강의', '광고', '회사'), jall='전체',
    ),
    'en': dict(
        src='en.html', url='https://synk.im/en/', base='/en', html='<html lang="en">', home='SYNK home', langs='Language',
        lang='<a href="/" hreflang="ko" lang="ko">한글</a><b aria-current="true">ENG</b><a href="/ub/?lang=mn" hreflang="mn" lang="mn">MN</a>',
        title='SYNK — Study in Korea, AI training, advertising',
        desc='Study in Korea with us all the way, hands-on AI training, and advertising that turns brands into drama. These are the three things SYNK does.',
        og='A first screen in three panels: a town for “Study in Korea”, a lecture hall for “AI training”, and a film scene for “Advertising” — the first screen of the SYNK homepage',
        h1='SYNK — With you all the way: study in Korea. Hands-on AI training. Advertising that turns brands into drama.',
        a=('With you all the way', 'Study in Korea'), b=('Hands-on', 'AI training'), c=('Turning brands into drama', 'Advertising'),
        town='A town where a home, a classroom, a university gate, an office and a café stand along one road', hall='A lecture hall where the speaker faces the audience and points to a large screen that reads “synk is working right now. 30-plus jobs run like this on their own”',
        film='A scene from the OPALIN “See-Through” music video', pins='Five parts of studying in Korea',
        pin=('Korean', 'Class', 'University', 'Job', 'Community'),
        scr=('synk is working right now', 'Seoul time', '30-plus jobs run like this on their own'),
        quick='Quick links', askgo='Ask us anything', news='What’s new', me='My home (Korean)',
        foot='Footer menu', founder='Company', privacy='Privacy policy', terms='Terms', delete='Data deletion',
        biz=('What is your business registration number?', 'Business information'), close='Close',
        pf=('Korean practice and SOLIO on one account.', 'SOLIO, the AI work app for people who work alone, and Korean practice are both in this app.'),
        ask=('Ask', 'Ask us<br>anything'), now=('News', 'What’s<br>new'),
        st=('Common questions', 'Which part are you curious about?'), ph='Type a question or pick one above', qlabel='Question', sendl='Ask',
        jl=('Study in Korea', 'AI training', 'Advertising', 'Company'), jall='All',
    ),
}
PINS = [(19.5, 59.4, 'korean'), (32.1, 44.7, 'classroom'), (63.5, 41.2, 'study-abroad'), (86, 51.4, 'job'), (75.6, 62.9, 'community')]
anchors = lambda ids: ''.join(f'<span id="{i}" class="anchor" aria-hidden="true"></span>' for i in ids.split())


def jelly(s):
    """묻기 창의 사업 고르기. 바탕 그림 위에, 오브제마다 그 오브제가 움직이는 자리만 한 영상(누르면 home.js가 한 번 튼다)과
    나머지를 어둡게 덮는 막과 누르는 단추를 겹친다. 자리 · 가림 값은 다듬기.py의 판.json(px)이다."""
    W, H = JP['w'], JP['h']
    pct = lambda v, t: f'{v / t * 100:.3f}%'
    label_y = max(r[3] for r in JP['obj'].values()) + 0.035 * H   # 이름은 오브제 아래 한 줄에 맞춘다
    art = [f'<img class="st-jl-base" src="{JBASE}" width="{W}" height="{H}" alt="" loading="lazy" decoding="async">']   # 양옆을 스미게 하는 가림은 그림 겹에만 건다
    parts = []
    for k in JK:
        r0, r1 = JP['clip'][k]; rw = r1 - r0; a, b, c, d = JP['mask'][k]
        mk = f'linear-gradient(90deg,transparent {pct(a, rw)},#000 {pct(b, rw)},#000 {pct(c, rw)},transparent {pct(d, rw)})'
        art.append(f'<div class="st-jl-col" data-k="{k}" style="left:{pct(r0, W)};width:{pct(rw, W)};-webkit-mask:{mk};mask:{mk}">'
                     f'<video src="{JVID[k]}" muted playsinline preload="none"></video><img src="{JEND[k]}" alt="" loading="lazy" decoding="async"></div>')
        ox0, oy0, ox1, oy1 = JP['obj'][k]; g = 6
        art.append(f'<i class="st-jl-dim" data-k="{k}" style="left:{pct(ox0 - g, W)};top:{pct(oy0 - g, H)};width:{pct(ox1 - ox0 + 2 * g, W)};height:{pct(oy1 - oy0 + 2 * g, H)}"></i>')
    for k, n in zip(JK, s['jl']):
        ox0, oy0, ox1, oy1 = JP['obj'][k]; pad = 0.012 * W
        bx0, by0, bx1, by1 = ox0 - pad, oy0 - pad, ox1 + pad, oy1 + pad
        parts.append(f'<button type="button" class="st-jl-obj" data-k="{k}" aria-pressed="false" style="left:{pct(bx0, W)};top:{pct(by0, H)};'
                     f'width:{pct(bx1 - bx0, W)};height:{pct(by1 - by0, H)}"><span class="st-bn" style="top:{(label_y - by0) / (by1 - by0) * 100:.2f}%">{n}</span></button>')
    return (f'<div class="st-jl" role="group" aria-label="{s["st"][1]}"><div class="st-jl-stage"><div class="st-jl-art">' + ''.join(art) + '</div>' + ''.join(parts) + '</div>'
            f'<button type="button" class="st-ball" data-k="all" aria-pressed="true">{s["jall"]}</button></div>')


def page(k):
    s = L[k]
    t = (LIVE / s['src']).read_text('utf8')
    u = s['base']
    head = t[:t.index('</head>')]
    verify = re.findall(r'<meta name="google-site-verification"[^>]*>', head)
    if k == "ko":
        verify += [
            '<meta name="msvalidate.01" content="B5727CE80B8FBF3097822DE56E930BEB" />',
            '<meta name="naver-site-verification" content="38e5ac6390392115cfbb04aa9860a59f798a5294" />',
        ]
    icons = one(head, r'<link rel="icon" type="image/png" sizes="16x16".*?sizes="48x48"[^>]*>')
    alt = one(head, r'<link rel="alternate" hreflang="ko".*?hreflang="x-default"[^>]*>')
    face = one(head, r"<style>@font-face\{font-family:'SYNK Sans'.*?</style>")
    count = one(head, r'<script type="module" src="/assets/v10/visit-count\.js\?v=[0-9a-f]+"></script>')
    social = one(head, r'<script type="module" src="/social-conversion\.js\?v=[0-9a-f]+"></script>')
    # 11-30 유호님 「모든 홈페이지에 적용해야지 . . .이걸 뺴면 안돼」 — 소개 쪽의 Microsoft Clarity 줄을 그대로 옮긴다. 공개본에 없으면 멈춘다
    clarity = one(head, r'<script>\(function\(c,l,a,r,i,t,y\)\{if\(c\.location\.hostname!=="synk\.im".*?"z67ez8kfp3"\);</script>')
    moved = one(head, r"<script>\(\(\)=>\{const a=document\.documentElement\.lang.*?</script>")
    # 열린 창 안은 home.js가 맨 위에 맞춘다. 주소 자리 맞추기가 창 안을 다시 끌어올리지 않게 한다
    if "if(el&&!el.closest('dialog'))el.scrollIntoView" not in moved:
        assert moved.count('if(el)el.scrollIntoView') == 1
        moved = moved.replace('if(el)el.scrollIntoView', "if(el&&!el.closest('dialog'))el.scrollIntoView")
    site = one(head, r'<script type="module" src="/assets/v10/site\.js\?v=[0-9a-f]+"></script>')
    links = one(t, r'<div class="ask-links">.*?</div>')
    lead = one(t, r'<h2 id="ask-t">.*?</h2>\s*<p>(.*?)</p>')
    if '<p class="ask-note">' in t:
        main = one(t, r'<div class="ask-main" id="questions".*?\n    </div>')
        note = one(main, r'<p class="ask-note">(.*?)</p>')
    else:
        note = one(t, r'<p class="st-note">(.*?)</p>')
    news = one(t, r'<div class="news" id="now">.*?</details>\s*</div>')
    # 10월 22일 공모전 출품 줄은 홈 작품에서 내린 작품이라 뺀다
    news, n = re.subn(r'<li><a href="[^"]*"><time datetime="2026-10-22">2026\.10\.22</time><span class="who">[^<]*</span><b>[^<]*(?:1억 년의 빛|100 Million Years|Hwaseong)[^<]*</b><span class="arr" aria-hidden="true">→</span></a></li>', '', news)
    assert n == 1 or (n == 0 and not re.search('1억 년의 빛|100 Million Years|Hwaseong', news)), ('화성 줄', n)
    past = news[news.index('<details>'):].count('<li>')
    news, n = re.subn(r'(<summary>[^<]*<span>)\d+(</span></summary>)', rf'\g<1>{past}\g<2>', news)
    assert n == 1, ('지난 소식 수', n)
    pf = one(t, r'<section class="pf" id="platform".*?</section>')
    # 창의 이름은 dialog가 말한다. 안쪽 구역에 같은 이름을 또 붙이지 않는다
    pf = pf.replace(' aria-labelledby="pf-t"', '', 1)
    if pf.count(s['pf'][1]) != 1:
        assert pf.count(s['pf'][0]) == 1, '솔리오 안내 줄'
        pf = pf.replace(*s['pf'])
    doc = one(t, r'<dialog class="doc-dialog" id="doc-dialog".*?</dialog>')
    toast = one(t, r'<div class="toast" id="toast"[^>]*></div>')
    client = one(t, r'<script defer src="/desktop/releases/client\.js\?v=[0-9a-f]+"></script>')
    bottom = one(t, r'<div class="foot-bottom">.*?</div>')
    # 바닥의 방문 집계 안내 한 줄은 뺀다(유호님 11-27 「이 내용도 삭제해」). 집계 스크립트와 개인정보처리방침의 설명은 그대로다
    bottom, n = re.subn(r'<span>[^<]*<a href="/privacy/#visitor-stats(?:-en)?">[^<]*</a></span>', '', bottom)
    assert n == 1 or (n == 0 and 'visitor-stats' not in bottom), '방문 집계 안내 줄'
    og = V / f'og/home-{k}.jpg'
    ogurl = f'https://synk.im/assets/v12/og/home-{k}.jpg' + (f'?v={sha(og)}' if og.exists() else '')
    x = f'<p class="sheet-x"><button type="button" data-close aria-label="{s["close"]}"></button></p>'
    pins = ''.join(f'<a class="pin" style="left:{l}%;top:{p}%" href="{u}/{d}/">{n}</a>' for (l, p, d), n in zip(PINS, s['pin']))
    title = lambda x2: f'<small>{x2[0]}</small> <b>{x2[1]}</b>'
    nl = '\n'
    return f'''<!doctype html>
{s['html']}
<head>
{''.join(v + nl for v in verify)}<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{s['title']}</title>
<meta name="description" content="{s['desc']}">
<link rel="canonical" href="{s['url']}">
{alt}
<meta property="og:type" content="website"><meta property="og:url" content="{s['url']}"><meta property="og:title" content="{s['title']}"><meta property="og:description" content="{s['desc']}">
<meta property="og:image" content="{ogurl}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="{s['og']}"><meta name="twitter:card" content="summary_large_image">
{icons}
<link rel="preload" href="/assets/v11/synk-sans-v11.woff2" as="font" type="font/woff2" crossorigin>
{face}
<link rel="stylesheet" href="{CSS}">
{count}
{social}
{moved}
{site}
<script type="module" src="{JS}"></script>
{clarity}
</head>
<body>
<header class="nav"><a class="logo" href="#top" aria-label="{s['home']}">synk</a><nav class="lang" aria-label="{s['langs']}">{s['lang']}</nav></header>

<main id="main">{anchors('top gate glance why business products')}
<h1 class="vh">{s['h1']}</h1>
<div class="tri">
  <article class="pn k1" id="road">{anchors('lab path worlds world learner try')}
    <div class="sc"><div class="m town"><img src="{TOWN}" width="1040" height="1604" alt="{s['town']}" fetchpriority="high"></div></div>
    <h2><a href="{u}/study-abroad/">{title(s['a'])}</a></h2>
    <nav class="pins" aria-label="{s['pins']}"><div class="town">{pins}</div></nav>
  </article>
  <article class="pn k2" id="shift">
    <div class="sc"><div class="m hall"><img src="{HALL}" width="1024" height="1536" alt="{s['hall']}"><div class="scr" aria-hidden="true"><p class="hd">{s['scr'][0]}</p><div class="ck"><b><span class="now">00:00</span><i class="sec">00</i></b><span class="wh">{s['scr'][1]}</span></div><div class="pg"><i></i></div><ol class="jb"></ol><p class="ft">{s['scr'][2]}</p></div></div></div>
    <h2><a href="{u}/ai/">{title(s['b'])}</a></h2>
  </article>
  <article class="pn k3" id="pulse">{anchors('showroom')}
    <div class="sc"><video src="{FILM}" poster="{POSTER}" width="720" height="900" muted loop playsinline preload="none" aria-label="{s['film']}"></video></div>
    <h2><a href="{u}/studio/">{title(s['c'])}</a></h2>
  </article>
</div>

<section class="end">
  <p class="ask"><button type="button" data-sheet="ask" aria-haspopup="dialog">{s['askgo']}</button> <a href="mailto:hello@synk.im">hello@synk.im</a></p>
  <nav aria-label="{s['quick']}"><button type="button" data-sheet="now" aria-haspopup="dialog">{s['news']}</button><a href="/account/platform.html#home">{s['me']}</a></nav>
</section>
</main>

<footer class="foot">
  <nav aria-label="{s['foot']}"><a href="{u}/founder/">{s['founder']}</a><a href="/privacy/">{s['privacy']}</a><a href="/terms/">{s['terms']}</a><a href="/data-deletion/">{s['delete']}</a><button type="button" data-ask-record="company-biz" data-ask-q="{s['biz'][0]}" aria-haspopup="dialog">{s['biz'][1]}</button><span>© 2026 SYNK</span></nav>
  {bottom}
</footer>
<div class="wm" aria-hidden="true"><span>synk</span></div>

<dialog class="sheet sheet-stage" id="sheet-ask" data-clarity-mask="True" aria-labelledby="ask-t">
  <div class="st" id="questions" data-stage data-src="{ASK[k]}">
    <header class="st-top"><span class="st-mark" aria-hidden="true">synk</span><button type="button" class="st-x" data-close>{s['close']} <kbd>esc</kbd></button></header>
    <div class="st-stage">
      <div class="st-pick">
        <div class="st-t"><h2 id="ask-t">{s['askgo']}</h2> <p>{lead}</p></div>
        <div class="st-main"><p class="st-k" id="st-k" aria-live="polite">{s['st'][0]}</p><ul class="st-qs" id="st-qs" role="listbox" aria-labelledby="st-k"></ul></div>
        <aside class="st-side"><p class="st-k">{s['st'][1]}</p>{jelly(s)}<div class="st-mail">{links}<p class="st-note">{note}</p></div></aside>
      </div>
      <article class="st-art" hidden aria-live="polite"></article>
    </div>
    <form class="st-dock" autocomplete="off"><label class="vh" for="st-in">{s['qlabel']}</label><input id="st-in" type="text" maxlength="200" enterkeyhint="send" placeholder="{s['ph']}" role="combobox" aria-controls="st-qs" aria-expanded="true" aria-autocomplete="list"><button type="submit" class="st-send" aria-label="{s['sendl']}" disabled><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></form>
  </div>
  {toast}
</dialog>

<dialog class="sheet" id="sheet-now" aria-labelledby="news-t">{x}
  <section class="sheet-in" id="news">
    <div class="head">
      <p class="tag">{s['now'][0]}</p>
      <h2 id="news-t">{s['now'][1]}</h2>
    </div>
    {news}
  </section>
</dialog>

<dialog class="sheet" id="sheet-platform" aria-labelledby="pf-t">{x}
  {pf}
</dialog>

{doc}
{client}
</body>
</html>
'''


for k, rel in (('ko', 'index.html'), ('en', 'en/index.html')):
    h = page(k)
    # 공개본에서 옮긴 조각(새 소식 같은)에 지운 옛 쪽 주소가 남았으면 짓지 않는다. 옛 쪽 지움이 공개된 뒤의 공개본으로 다시 짓는다
    assert not OLD.search(h), (rel, '지운 옛 쪽 주소', OLD.findall(h)[:5])
    (OUT / rel).write_text(h, 'utf8', newline='\n')
    print(rel, len(h.encode()), 'id 겹침', [i for i in set(re.findall(r'\sid="([^"]+)"', h)) if len(re.findall(rf'\sid="{i}"', h)) > 1])
for p in sorted(V.rglob('*')):
    if p.is_file():
        print(p.relative_to(OUT).as_posix(), p.stat().st_size)
