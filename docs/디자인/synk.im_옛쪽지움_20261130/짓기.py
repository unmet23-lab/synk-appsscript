"""synk.im 옛 쪽 지움 — 2026-11-30.

유호님 11-30 「지금 이 페이지가 남아있는데 예전에 쓰던 페이지 전부 삭제해줘.」(synk.im/path/ 캡처) · 넘김을 남길지 여쭌 데 「완전히 지워」.

  python -X utf8 docs/디자인/synk.im_옛쪽지움_20261130/짓기.py <공개본 사본> <후보 폴더>

공개본 사본은 synk-policy 공개본을 줄끝 그대로 푼 폴더다(git -c core.autocrlf=false archive).
후보 폴더에는 고친 파일만 공개 경로 그대로 쓴다. 지울 공개 경로는 후보 폴더의 `_지움.txt`에 한 줄씩 쓴다(폴더는 끝에 /).
공개는 `node tools/공개.js 올리기 --원본 <후보 폴더> … --지움 <경로>`로 한다. 자세한 것은 같은 폴더 README.
"""
import html
import io
import os
import re
import sys
import urllib.parse

SRC, OUT = sys.argv[1], sys.argv[2]

# 지우는 쪽: v10 옛 쪽 열두 개, 옛 SHIFT 넘김 쪽, 철수한 TOPIK 4급 온라인 반 쪽, 그 쪽들만 부르던 v10 파일.
DELETE = [
    'atlas/index.html', 'en/atlas/index.html',
    'lab/index.html', 'en/lab/index.html', 'lab/topik4/',
    'path/index.html', 'en/path/index.html',
    'pulse/index.html', 'en/pulse/index.html', 'en/pulse/ai/index.html',
    'shift/index.html', 'en/shift/index.html',
    'mn/index.html', 'practice/index.html',
    # 옛 질문창: 지운 쪽들만 부르던 엔진 · 앱과 그 자료. 자료에 사라진 K드라마 체험 · /lab/ 안내가 「지금 이용」으로 남아 있어 함께 지운다(검수 synkim-1130old 카본 B2 · B3)
    'app.js', 'en/app.js', 'knowledge-engine.js', 'knowledge.json', 'en/knowledge.json',
    'assets/v10/drama.css', 'assets/v10/drama.js', 'assets/v10/lab-stage.css', 'assets/v10/lab-stage.js',
    'assets/v10/learner.css', 'assets/v10/learner.js', 'assets/v10/path-v12.css', 'assets/v10/path-v12.js',
    'assets/v10/pulse-v12.css', 'assets/v10/pulse-v12.js', 'assets/v10/shift-lectures.css',
    'assets/v10/shift-v12.css', 'assets/v10/shift-v12.js', 'assets/v10/skeleton.css', 'assets/v10/skeleton.js',
]

# 옛 주소 → 새 주소. 쪽 안의 # 자리는 새 쪽에 없으니 버리고, 뜻이 같은 자리만 옮긴다.
MAP = {
    '/lab/': '/korean/', '/en/lab/': '/en/korean/',
    '/shift/': '/ai/', '/en/shift/': '/en/ai/', '/practice/': '/ai/',
    '/pulse/': '/studio/', '/en/pulse/': '/en/studio/', '/en/pulse/ai/': '/en/studio/',
    '/path/': '/study-abroad/', '/en/path/': '/en/study-abroad/',
    '/atlas/': '/founder/', '/en/atlas/': '/en/founder/',
    '/mn/': '/ub/',
}
HASH = {
    ('/lab/', '#world'): '/world/', ('/en/lab/', '#world'): '/world/?lang=en',
    ('/lab/', '#drama'): '/classroom/', ('/en/lab/', '#drama'): '/en/classroom/',
    ('/shift/', '#ask'): '/ai/#ask', ('/en/shift/', '#ask'): '/en/ai/#ask',
}
# 주소의 뿌리에서 시작하는 옛 쪽만 잡는다(/world/invite/mn/ · /pulse/casting/ · …/synk-path-media/path/는 안 잡는다).
# 주소는 https://synk.im/… 와 글 속의 synk.im/… 둘 다 잡는다(workspace.synk.im 같은 다른 이름은 앞 글자로 거른다).
OLD = re.compile(r'(?:(?P<host>(?:https://|(?<![A-Za-z0-9.-]))synk\.im)|(?<![A-Za-z0-9_.-]))(?P<path>/(?:en/)?(?:atlas|lab|path|pulse|shift|mn|practice)/(?:ai/)?)'
                 r'(?P<hash>#[A-Za-z0-9_-]+)?(?![A-Za-z0-9_%-])')  # 뒤에 주소 글자가 이어지면(/path/app/ 등) 남는 앱이다

CR = chr(13) + chr(10)
done = {}


crlf = set()  # 공개본에 CRLF로 올라가 있는 파일(rl 같은)은 CRLF 그대로 돌려 쓴다


def read(p):
    s = io.open(os.path.join(SRC, p), encoding='utf-8', newline='').read()
    if CR in s:
        assert s.count(CR) == s.count(chr(10)), f'{p}: 줄끝이 섞였다'
        crlf.add(p)
    return s.replace(CR, chr(10))


def write(p, s):
    q = os.path.join(OUT, p)
    os.makedirs(os.path.dirname(q), exist_ok=True)
    io.open(q, 'w', encoding='utf-8', newline='').write(s.replace(chr(10), CR) if p in crlf else s)
    done[p] = True


def one(s, a, b, n=1, where=''):
    c = s.count(a)
    assert c == n, f'{where}: {a[:90]!r} {c}번(기대 {n})'
    return s.replace(a, b)


def sub(s, pat, b, n=1, where=''):
    r, c = re.subn(pat, b, s)
    assert c == n, f'{where}: /{pat[:90]}/ {c}번(기대 {n})'
    return r


def remap(m):
    path, h = m.group('path'), m.group('hash') or ''
    new = HASH.get((path, h)) or MAP[path]
    return (m.group('host') or '') + new


def remap_all(s, where):
    r, c = OLD.subn(remap, s)
    assert c, f'{where}: 옛 주소가 없다'
    return r


# ── 1. 홈(한 · 영) ──────────────────────────────────────────────
ROUTER_OLD = "'#atlas':a+'/atlas/','#principles':a+'/atlas/','#philosophy':a+'/atlas/','#drama':a+'/lab/#drama'"
ROUTER_NEW = "'#atlas':a+'/founder/','#principles':a+'/founder/','#philosophy':a+'/founder/','#drama':a+'/classroom/'"
for p, ko in (('index.html', True), ('en/index.html', False)):
    s = read(p)
    s = one(s, '<link rel="alternate" hreflang="mn" href="https://synk.im/mn/">', '', where=p)
    s = one(s, ROUTER_OLD, ROUTER_NEW, where=p)
    # /ub/는 한국어 브라우저면 한국어로 연다. MN 단추는 몽골어로 열리게 ?lang=mn을 붙인다(검수 synkim-1130old Opus 대체 F)
    s = one(s, '<a href="/mn/" hreflang="mn" lang="mn">MN</a>', '<a href="/ub/?lang=mn" hreflang="mn" lang="mn">MN</a>', where=p)
    s = one(s, '<a href="/atlas/">아틀라스</a>' if ko else '<a href="/en/atlas/">Atlas</a>', '', where=p)
    # 새 소식: 지운 쪽이 주인공인 두 줄(몽골어 회사 소개 · K드라마 1화 장면 미리 공개)은 뺀다. WORLD 소식은 WORLD로 보낸다.
    s = sub(s, r'<li><a href="/mn/" hreflang="mn">(?:(?!</li>).)*</a></li>', '', where=p)
    s = sub(s, r'<li><a href="%s">(?:(?!</li>).)*</a></li>' % re.escape('/lab/#drama' if ko else '/en/lab/#drama'), '', where=p)
    s = one(s, 'href="/lab/#world"' if ko else 'href="/en/lab/#world"', 'href="/world/"' if ko else 'href="/world/?lang=en"', n=3, where=p)
    # 지난 소식 상자의 숫자도 두 줄 뺀 만큼 줄인다
    s = one(s, '<summary>지난 소식 <span>5</span></summary>' if ko else '<summary>Earlier news <span>5</span></summary>',
            '<summary>지난 소식 <span>3</span></summary>' if ko else '<summary>Earlier news <span>3</span></summary>', where=p)
    write(p, s)


# ── 2. AI 강의(한 · 영): 지운 /shift/의 의뢰 칸을 「하는 일」 구역으로 옮긴다 ─────
def ask_links(shift_html):
    """옛 /shift/ 의뢰 칸의 구글 폼 단추 넷을 [(href, 글)]로. 미리 채운 인사말의 「SHIFT」만 고친다(분류 값은 그대로)."""
    sec = re.search(r'<section class="sv-ask[^>]*id="ask".*?</section>', shift_html, re.S).group(0)
    out = []
    for m in re.finditer(r'<a [^>]*href="(https://docs\.google\.com/forms/[^"]+)"[^>]*><span>([^<]+)</span>', sec):
        u = html.unescape(m.group(1))
        sp = urllib.parse.urlsplit(u)
        q = urllib.parse.parse_qsl(sp.query, keep_blank_values=True)
        q2 = []
        for k, v in q:
            if k == 'entry.1372278933':
                v = v.replace('안녕하세요. SYNK SHIFT 홈페이지에서 강의와 강사를 보고 문의드려요.', '안녕하세요. SYNK 홈페이지에서 AI 강의와 강사를 보고 문의드려요.')
                v = v.replace('Hello. I saw the lectures and instructors on the SYNK SHIFT website and would like to ask about them.',
                              'Hello. I saw the AI lectures and instructors on the SYNK website and would like to ask about them.')
                assert 'SHIFT' not in v, v[:80]
            q2.append((k, v))
        u2 = urllib.parse.urlunsplit(sp._replace(query=urllib.parse.urlencode(q2, quote_via=urllib.parse.quote)))
        out.append((html.escape(u2, quote=True), m.group(2).strip()))
    assert len(out) == 4, out
    return out


ARR = '<span class="arr" aria-hidden="true">↗</span>'
for p, src, ko in (('ai/index.html', 'shift/index.html', True), ('en/ai/index.html', 'en/shift/index.html', False)):
    s = read(p)
    links = ask_links(read(src))[:3]  # 넷째 「자동화 · 그 밖의 문의」는 AI 강의 쪽이 맡지 않는다
    s = one(s, 'href="/shift/#ask"' if ko else 'href="/en/shift/#ask"', 'href="#ask"', where=p)
    label = ['AI 특강 의뢰', '학교 AI 진로 강의 의뢰', '강사 추천 문의'] if ko else \
            ['Ask about the hands-on AI lecture', 'Ask about the school AI career lecture', 'Ask us to recommend an instructor']
    btn = ''.join(f'<a class="{"pill" if i == 0 else "text-link"}" href="{h}" target="_blank" rel="noopener">{label[i]} {ARR}</a>'
                  for i, (h, _) in enumerate(links))
    if ko:
        say = ('의뢰는 문의 양식 하나로 받고, 진행 여부와 일정 · 견적을 이메일로 답드립니다. 학생이나 직원의 개인 자료는 적지 말아 주세요. '
               '<a href="https://synk.im/privacy/#website-questions">문의할 때의 개인정보 처리</a>')
        note = '<p class="note">값은 듣는 사람과 시간에 따라 의뢰마다 견적을 드립니다. 솔리오의 백업과 복구는 준비 중입니다.</p>'
    else:
        say = ('One form takes every request. It is in Korean, and email in English is fine. We reply with whether we can do it, dates and a quote. '
               'No student or staff personal details, please. <a href="https://synk.im/privacy/#website-questions">Privacy when you contact us</a>')
        note = '<p class="note">Prices are quoted per request, depending on the audience and the length. SOLIO’s backup and restore is in preparation.</p>'
    s = one(s, note, note + f'\n    <div class="hero-go ask-go" id="ask">{btn}</div>\n    <p class="note ask-note">{say}</p>', where=p)
    s = one(s, '</head>', '<style>.ask-go{margin-top:clamp(28px,3vw,44px);scroll-margin-top:clamp(120px,42vh,440px)}.ask-note a{text-decoration:underline;text-underline-offset:3px}</style>\n</head>', where=p)
    write(p, s)

# ── 3. 지금 쪽들의 옛 링크 ──────────────────────────────────────
for p, a in (('korean/index.html', '<a class="text-link" href="/atlas/">연습을 고르는 엔진, 아틀라스 보기 <span class="arr" aria-hidden="true">→</span></a>'),
             ('en/korean/index.html', '<a class="text-link" href="/en/atlas/">See Atlas, the engine that picks your practice <span class="arr" aria-hidden="true">→</span></a>')):
    write(p, one(read(p), a, '', where=p))

# 가는 곳이 유학 쪽이라 이름도 메뉴와 같은 「유학」으로(검수 synkim-1130old 카본 B1)
write('community/index.html', one(read('community/index.html'), 'href="/path/">PATH 자세히', 'href="/study-abroad/">유학 자세히', where='community'))
write('en/community/index.html', one(read('en/community/index.html'), 'href="/en/path/">More about PATH', 'href="/en/study-abroad/">More on studying in Korea', where='en/community'))

s = read('listen/index.html')
for a, n in (('href="/pulse/#work"', 2), ('href="/pulse/#works"', 1), ('href="/pulse/#contact-pulse"', 1)):
    s = one(s, a, 'href="/studio/"', n=n, where='listen')
write('listen/index.html', s)

for p in ('rl/index.html', 'nombre/index.html'):
    s = read(p)
    s = one(s, 'href="https://synk.im/lab/"', 'href="https://synk.im/en/korean/"', n=2, where=p)
    if p.startswith('nombre'):
        s = one(s, '>synk.im/lab</a>', '>synk.im</a>', where=p)
    write(p, s)

write('path/interview/film/rehearsal.html', one(read('path/interview/film/rehearsal.html'), 'href="/path/"', 'href="/study-abroad/"', n=2, where='rehearsal'))
# PATH 하루 일정 쪽의 로고는 「../」로 지운 /path/에 닿는다
write('path/workday/index.html', one(read('path/workday/index.html'), '<a class="brand" href="../" aria-label="SYNK PATH 소개">', '<a class="brand" href="/study-abroad/" aria-label="SYNK PATH 소개">', where='workday'))
# 플랫폼 입구의 「AI 강의」 목적(shift)이 새 탭으로 여는 주소. 원천은 desktop/renderer/portal-entry-state.mjs(같은 커밋에서 /ai/로).
# 공개 묶음은 저장소 dist와 다른 판이라 다시 짓지 않고 이 한 줄만 바꾼다.
write('account/dist/platform.js', one(read('account/dist/platform.js'), 'var PORTAL_SHIFT_URL="https://synk.im/shift/";', 'var PORTAL_SHIFT_URL="https://synk.im/ai/";', where='platform.js'))
write('builds/index.html', one(read('builds/index.html'), 'href="https://synk.im/shift/" aria-label="SYNK SHIFT 홈"', 'href="https://synk.im/ai/" aria-label="SYNK AI 강의"', where='builds'))
for b in ('computer', 'katana', 'meeting', 'profile-photo', 'skills'):
    p = f'brief/{b}/index.html'
    write(p, sub(read(p), r'href="https://synk\.im/shift/" aria-label="SYNK SHIFT 홈 · ', 'href="https://synk.im/ai/" aria-label="SYNK AI 강의 · ', where=p))
s = read('brief/skills/view.js')
s = one(s, 'href="https://synk.im/shift/#services" target="_blank" rel="noopener">SHIFT 강의 문의', 'href="https://synk.im/ai/#ask" target="_blank" rel="noopener">AI 강의 문의', where='view.js')
write('brief/skills/view.js', s)

# 홈 질문창 답: 주소만 새 쪽으로
for p in ('assets/v12/ask-ko.json', 'assets/v12/ask-en.json'):
    s = read(p)
    # 요양보호사 면접 연습으로 바로 가는 곳은 남는 리허설 쪽이다(유학 쪽에는 그 링크가 없다 — 검수 synkim-1130old Opus 대체 F)
    s = one(s, '면접 연습은 synk.im/path/에서' if p.endswith('ko.json') else 'interview at synk.im/en/path/.',
            '면접 연습은 synk.im/path/interview/film/rehearsal.html에서' if p.endswith('ko.json') else 'interview at synk.im/path/interview/film/rehearsal.html (in Korean).', where=p)
    write(p, remap_all(s, p))

# ── 4. 검색 · LLM 안내 ─────────────────────────────────────────
s = read('sitemap.xml')
s = sub(s, r'  <url><loc>https://synk\.im/(?:en/)?(?:lab|shift|pulse|path|atlas)/</loc></url>\n', '', n=10, where='sitemap')
s = one(s, '<url><loc>https://synk.im/mn/</loc></url>', '<url><loc>https://synk.im/ub/</loc></url>', where='sitemap')
write('sitemap.xml', s)

s = read('llms.txt')
s = one(s, 'K드라마 상황극의 1화 장면 체험과 SYNK WORLD의 연습·게임은 지금 이용할 수 있습니다. 전체 말하기 시범판과 교재 「시냅스」는 준비 중입니다.',
        'SYNK WORLD의 연습·게임은 지금 이용할 수 있습니다. K드라마 상황극 말하기 시범판과 교재 「시냅스」는 준비 중입니다.', where='llms')
s = one(s, '- K드라마 상황극 — 1화 장면 체험은 지금 이용, 전체 시범판은 준비 중', '- K드라마 상황극 — 말하기 시범판 준비 중', where='llms')
s = one(s, '[SYNK LAB 보기](https://synk.im/lab/)', '[한국어 쪽 보기](https://synk.im/korean/)', where='llms')
s = one(s, '[SYNK SHIFT 보기](https://synk.im/shift/)', '[AI 강의 쪽 보기](https://synk.im/ai/)', where='llms')
s = one(s, '[SYNK PULSE 보기](https://synk.im/pulse/)', '[광고 쪽 보기](https://synk.im/studio/)', where='llms')
s = one(s, '[SYNK PATH 보기](https://synk.im/path/)', '[유학 쪽 보기](https://synk.im/study-abroad/)', where='llms')
# 서울 하루 앱(/try/travel/)으로 가는 링크는 지운 /path/에만 있었다. 안내에서라도 찾게 주소를 붙인다
s = one(s, '- 서울 하루 일정 · 무료, 가입 없이\n', '- 서울 하루 일정 · 무료, 가입 없이(https://synk.im/try/travel/)\n', where='llms')
s = one(s, '\n[아틀라스 보기](https://synk.im/atlas/)\n', '\n', where='llms')
s = sub(s, r'- \[(?:SYNK LAB|SYNK SHIFT|SYNK PULSE|SYNK PATH|Atlas)\]\(https://synk\.im/[a-z]+/\) · \[English\]\(https://synk\.im/en/[a-z]+/\)\n', '', n=5, where='llms')
ub = re.search(r'<title>([^<]+)</title>', read('ub/index.html')).group(1).replace(' · SYNK', '')
s = one(s, '- [Public company notes (Korean)](https://synk.im/knowledge.json) · [English](https://synk.im/en/knowledge.json)\n', '', where='llms')
s = sub(s, r'- \[SYNK in Mongolian — [^\]]+\]\(https://synk\.im/mn/\)', f'- [SYNK in Mongolian — {ub}](https://synk.im/ub/)', where='llms')
s = one(s, 'The Episode 1 scene demo and SYNK WORLD practice and games are available now. The full speaking pilot and Synapse textbooks are in preparation.',
        'SYNK WORLD practice and games are available now. The K-drama speaking pilot and Synapse textbooks are in preparation.', where='llms')
write('llms.txt', s)

# ── 4-2. 개인정보 처리방침: 지운 /pulse/의 Clarity 수집이 끝났고, 방문 통계를 보내는 쪽이 바뀌었다 ─────
# (검수 synkim-1130old Opus 대체 검수 P1 — 공개본에서 Clarity 태그를 싣던 쪽은 pulse/index.html 하나였다)
# 방문 통계 쪽 목록은 지움 뒤 공개본에서 /assets/v10/visit-count.js를 싣는 쪽 18곳이다(한 · 영 아홉 쪽씩).
p = 'privacy/index.html'
s = read(p)
s = one(s, '· PULSE 페이지 이용 기록 추가: 2026년 10월 31일 · 사이트 방문 통계 추가: 2026년 11월 17일 ·',
        '· PULSE 페이지 이용 기록: 2026년 10월 31일 ~ 11월 30일(페이지를 지워 끝남) · 사이트 방문 통계 추가: 2026년 11월 17일(쪽 목록을 지금 쪽에 맞춤: 2026년 11월 30일) ·', where=p)
s = one(s, '외부 방문자 분석 서비스 Microsoft Clarity는 PULSE 소개 페이지(synk.im/pulse) 한 곳에서만 사용합니다(아래 설명). 그 밖의 기업 소개 홈페이지에는 광고 회사의 추적 스크립트나 외부 방문자 분석 서비스를 설치하지 않았습니다.',
        '외부 방문자 분석 서비스 Microsoft Clarity는 2026년 10월 31일부터 11월 30일까지 PULSE 소개 페이지(synk.im/pulse) 한 곳에서만 썼습니다. 11월 30일에 그 페이지를 지워 지금은 어느 페이지에서도 쓰지 않습니다(아래 설명). 기업 소개 홈페이지에는 광고 회사의 추적 스크립트나 외부 방문자 분석 서비스를 설치하지 않았습니다.', where=p)
s = one(s, '기업 소개 홈페이지의 소개 쪽 15곳(한국어 홈과 LAB · SHIFT · PULSE · PATH · 아틀라스 · 창업자 쪽, 그 영어 쪽, 몽골어 홈)에서',
        '기업 소개 홈페이지의 소개 쪽 18곳(한국어 홈과 TOPIK 4급 관리 · 교실 · 유학 · 취업 · 모임 · AI 강의 · 광고 · 창업자 쪽, 그 영어 쪽)에서', where=p)
s = one(s, '쪽의 경로(예: /pulse/, 주소 뒤의 질의 값과 # 뒤는 빼고)', '쪽의 경로(예: /studio/, 주소 뒤의 질의 값과 # 뒤는 빼고)', where=p)
s = one(s, '<strong>PULSE 소개 페이지 이용 기록(Microsoft Clarity, 2026년 10월 31일부터):</strong> PULSE 소개 페이지(synk.im/pulse) 한 곳에서만, 안내와 광고를 개선하기 위해 Microsoft의 방문자 분석 서비스 Clarity를 사용합니다. 이 페이지를 보는 동안 브라우저가 다음 정보를 Microsoft 서버로 바로 보냅니다 —',
        '<strong>PULSE 소개 페이지 이용 기록(Microsoft Clarity, 2026년 10월 31일 ~ 11월 30일):</strong> 2026년 11월 30일에 PULSE 소개 페이지를 지워 이 수집은 끝났습니다. 아래는 그 기간의 설명이고, 이미 모인 기록의 보관 기간은 그대로 적용됩니다. PULSE 소개 페이지(synk.im/pulse) 한 곳에서만, 안내와 광고를 개선하기 위해 Microsoft의 방문자 분석 서비스 Clarity를 사용했습니다. 이 페이지를 보는 동안 브라우저가 다음 정보를 Microsoft 서버로 바로 보냈습니다 —', where=p)
s = one(s, '<p>The third-party visitor analytics service Microsoft Clarity is used on the PULSE page (synk.im/pulse) only, as described below. The rest of the company website has no advertising trackers or third-party visitor analytics.',
        '<p>The third-party visitor analytics service Microsoft Clarity was used on the PULSE page (synk.im/pulse) only, from 31 October to 30 November 2026. That page was deleted on 30 November 2026, and Clarity is no longer used on any page (see below). The company website has no advertising trackers or third-party visitor analytics.', where=p)
s = one(s, 'on the 15 introduction pages of the company website (the Korean home and the LAB, SHIFT, PULSE, PATH, Atlas and founder pages, their English versions, and the Mongolian home),',
        'on the 18 introduction pages of the company website (the Korean home and the TOPIK Level 4, classroom, study in Korea, work in Korea, community, AI lectures, ads and founder pages, and their English versions),', where=p)
s = one(s, 'the page path (such as /pulse/, without the query or anything after #)', 'the page path (such as /studio/, without the query or anything after #)', where=p)
s = one(s, "<strong>PULSE page usage records (Microsoft Clarity, from 31 October 2026):</strong> on the PULSE page (synk.im/pulse) only, SYNK uses Microsoft's visitor analytics service Clarity to improve the page and its advertising. While you view that page your browser sends the following straight to Microsoft's servers:",
        "<strong>PULSE page usage records (Microsoft Clarity, 31 October to 30 November 2026):</strong> The PULSE page was deleted on 30 November 2026, so this collection has ended. The description below covers that period, and the retention periods for records already collected still apply. On the PULSE page (synk.im/pulse) only, SYNK used Microsoft's visitor analytics service Clarity to improve the page and its advertising. While you viewed that page your browser sent the following straight to Microsoft's servers:", where=p)
s = one(s, 'PULSE page usage records added: 31 October 2026. Site visit statistics added: 17 November 2026.',
        'PULSE page usage records: 31 October to 30 November 2026 (ended when the page was deleted). Site visit statistics added: 17 November 2026 (page list updated to the current pages: 30 November 2026).', where=p)
s = one(s, '    <p>2026년 11월 5일 변경:',
        '    <p>2026년 11월 30일 변경: PULSE 소개 페이지(synk.im/pulse)를 지워 Microsoft Clarity 이용 기록을 끝냈고, 사이트 방문 통계를 보내는 쪽 목록을 지금 쪽에 맞췄습니다(<a href="#pulse-clarity">기업 홈페이지 안내</a>).</p>\n    <p>2026년 11월 5일 변경:', where=p)
s = one(s, 'A notice update does not replace any additional consent needed for a new purpose, data category or recipient. The 5 November 2026 revision',
        'A notice update does not replace any additional consent needed for a new purpose, data category or recipient. The 30 November 2026 revision ends the Microsoft Clarity records with the deletion of the PULSE page (synk.im/pulse) and updates the list of pages that send site visit statistics; see the <a href="#pulse-clarity-en">company website notice</a>. The 5 November 2026 revision', where=p)
s = one(s, '<dt>이번 개정 / Revised</dt><dd>2026. 11. 24.</dd>', '<dt>이번 개정 / Revised</dt><dd>2026. 11. 30.</dd>', where=p)
s = one(s, '<td>이번 개정 시행일</td><td>2026-11-05', '<td>이번 개정 시행일</td><td>2026-11-30', where=p)
s = one(s, '<td>This revision effective</td><td>5 November 2026', '<td>This revision effective</td><td>30 November 2026', where=p)
s = one(s, '최초 시행일: 2026년 8월 4일 · 이번 개정 시행일: 2026년 11월 5일', '최초 시행일: 2026년 8월 4일 · 이번 개정 시행일: 2026년 11월 30일', where=p)
assert 'synk.im/pulse) 한 곳에서만 사용합니다' not in s and 'is used on the PULSE page' not in s
write(p, s)

# ── 5. 사이트 점검: 지운 /lab/에만 있던 상황극 재생기와 옛 질문창 점검을 거둔다 ───────────
p = '.github/site-check/check.mjs'
s = read(p)
s = sub(s, r"(?s)\n\{\n  let s;\n  try \{\n    s = await open\(devices\[0\], '/lab/'\);\n    const scene = .*?\n  await s\?\.context\.close\(\);\n\}\nfor \(const device of devices\) \{\n  await checkScenario\('상황극', device, '/lab/'.*?\n  \}\);\n\}\n",
        "\n// 11-30: K드라마 상황극 재생기가 있던 /lab/을 지웠다(옛 쪽 지움). 상황극 점검은 거두고 게임 점검만 둔다.\n", where=p)
s = sub(s, r"(?s)// 5\. 질문창\nconsole\.log\('5\. 질문창'\);\n\{\n  let s;\n  try \{\n    s = await open\(devices\[0\], '/lab/'\);.*?\n  await s\?\.context\.close\(\);\n\}\n",
        "// 5. 질문창 — 11-30: 옛 질문창(#question-form)이 있던 옛 쪽을 모두 지웠다. 새 홈의 묻기 창은 따로 본다.\n", where=p)
s = one(s, "console.log('4. LAB 상황극 · 게임');", "console.log('4. 게임');", where=p)
write(p, s)

# ── 6. 남은 옛 주소가 없는지 ───────────────────────────────────
ALLOW = {'reserve/copy.js'}  # 사전예약 원고의 주석
for p in done:
    left = [m.group(0) for m in OLD.finditer(io.open(os.path.join(OUT, p), encoding='utf-8').read())]
    if p.startswith('.github/'):
        continue
    assert not left, f'{p}: 옛 주소가 남았다 {left[:5]}'
io.open(os.path.join(OUT, '_지움.txt'), 'w', encoding='utf-8', newline='').write('\n'.join(DELETE) + '\n')
print('고친 파일', len(done), '· 지울 경로', len(DELETE))
