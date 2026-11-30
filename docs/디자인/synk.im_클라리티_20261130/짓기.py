"""synk.im 소개 쪽 18곳에 Microsoft Clarity를 붙인다 — 2026-11-30.

유호님 11-30: 옛 PULSE 쪽(/pulse/)을 지우면 그 쪽에만 있던 Clarity가 멈춘다고 여쭌 데
「모든 홈페이지에 적용해야지 . . .이걸 뺴면 안돼」.

  python -X utf8 docs/디자인/synk.im_클라리티_20261130/짓기.py <공개본 사본> <옛 쪽 지움 후보> <후보 폴더>

옛 쪽 지움(docs/디자인/synk.im_옛쪽지움_20261130) 바로 뒤에 올리는 공개다. 그래서 쪽은 옛 쪽 지움 후보에 있으면 그것을, 없으면 공개본을 읽는다.
- 붙이는 곳: 사이트 방문 통계를 세는 소개 쪽 18곳(한국어 홈과 TOPIK 4급 관리 · 교실 · 유학 · 취업 · 모임 · AI 강의 · 광고 · 창업자 쪽, 그 영어 쪽).
- 빼는 곳: 회원 화면 · 학습 앱 · PATH 앱 · 신청서 쪽(사전예약 · 울란바토르 상담). 세션 재생에 학생 기록 · 서류 · 적은 이메일이 화면 글로 찍힐 수 있다.
- 태그: 옛 /pulse/와 같은 프로젝트(z67ez8kfp3)와 같은 꼴(synk.im에서만 실림). 홈의 묻기 창(dialog#sheet-ask)은 data-clarity-mask로 가린다.
- 개인정보 처리방침(한 · 영)의 Clarity 문단 · 머리 줄 · 변경 이력을 「소개 쪽 18곳에서 사용」으로 고친다.
"""
import io
import os
import sys

SRC, BASE, OUT = sys.argv[1:4]
CR = chr(13) + chr(10)
PAGES = ['index.html', 'korean/index.html', 'classroom/index.html', 'study-abroad/index.html', 'job/index.html',
         'community/index.html', 'ai/index.html', 'studio/index.html', 'founder/index.html']
PAGES = PAGES + ['en/' + p for p in PAGES]
# 배포 점검 · 미리보기 같은 자동화 브라우저(navigator.webdriver)에서는 싣지 않는다 — 점검 탭의 세션이 기록에 섞이지 않고,
# 점검의 다시 재기(POST가 있으면 다시 재지 않음)도 막지 않게(검수 synkim-1130clarity Opus 대체 F2)
TAG = ('<script>(function(c,l,a,r,i,t,y){if(c.location.hostname!=="synk.im"||c.navigator.webdriver)return;c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};'
       't=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})'
       '(window,document,"clarity","script","z67ez8kfp3");</script>')
crlf = set()


def read(p):
    q = os.path.join(BASE, p) if os.path.exists(os.path.join(BASE, p)) else os.path.join(SRC, p)
    s = io.open(q, encoding='utf-8', newline='').read()
    if CR in s:
        crlf.add(p)
    return s.replace(CR, chr(10))


def write(p, s):
    q = os.path.join(OUT, p)
    os.makedirs(os.path.dirname(q), exist_ok=True)
    io.open(q, 'w', encoding='utf-8', newline='').write(s.replace(chr(10), CR) if p in crlf else s)


def one(s, a, b, where=''):
    assert s.count(a) == 1, f'{where}: {a[:90]!r} {s.count(a)}번'
    return s.replace(a, b)


for p in PAGES:
    s = read(p)
    assert 'clarity' not in s.lower(), f'{p}: 이미 Clarity가 있다'
    assert '/assets/v10/visit-count.js' in s, f'{p}: 방문 통계를 세는 쪽이 아니다'
    s = one(s, '</head>', TAG + '\n</head>', where=p)
    if p in ('index.html', 'en/index.html'):
        # 묻기 창에 적은 질문과 그 답은 세션 재생에 보내지 않는다(옛 /pulse/ 질문창과 같다)
        s = one(s, '<dialog class="sheet sheet-stage" id="sheet-ask"', '<dialog class="sheet sheet-stage" id="sheet-ask" data-clarity-mask="True"', where=p)
    write(p, s)

# ── 개인정보 처리방침: 옛 쪽 지움 후보의 「11-30에 끝남」 글을 「소개 쪽 18곳에서 사용」으로 ──────────────
p = 'privacy/index.html'
s = read(p)
assert 'Clarity는 2026년 10월 31일부터 11월 30일까지' in s, '옛 쪽 지움 후보의 처리방침이 아니다'
KO_PAGES = '기업 소개 홈페이지의 소개 쪽 18곳(한국어 홈과 TOPIK 4급 관리 · 교실 · 유학 · 취업 · 모임 · AI 강의 · 광고 · 창업자 쪽, 그 영어 쪽)'
EN_PAGES = 'the 18 introduction pages of the company website (the Korean home and the TOPIK Level 4, classroom, study in Korea, work in Korea, community, AI lectures, ads and founder pages, and their English versions)'
s = one(s, '· PULSE 페이지 이용 기록: 2026년 10월 31일 ~ 11월 30일(페이지를 지워 끝남) ·',
        '· 홈페이지 이용 기록(Microsoft Clarity) 추가: 2026년 10월 31일(소개 쪽 전체로 넓힘: 2026년 11월 30일) ·', where=p)
s = one(s, '외부 방문자 분석 서비스 Microsoft Clarity는 2026년 10월 31일부터 11월 30일까지 PULSE 소개 페이지(synk.im/pulse) 한 곳에서만 썼습니다. 11월 30일에 그 페이지를 지워 지금은 어느 페이지에서도 쓰지 않습니다(아래 설명). 기업 소개 홈페이지에는 광고 회사의 추적 스크립트나 외부 방문자 분석 서비스를 설치하지 않았습니다.',
        f'외부 방문자 분석 서비스 Microsoft Clarity는 {KO_PAGES}에서 사용합니다(아래 설명). 회원 화면, 학습 앱, 신청서 쪽에는 설치하지 않았습니다. 기업 소개 홈페이지에는 광고 회사의 전환 추적 스크립트(광고 픽셀)를 설치하지 않았습니다.', where=p)
s = one(s, '<strong>PULSE 소개 페이지 이용 기록(Microsoft Clarity, 2026년 10월 31일 ~ 11월 30일):</strong> 2026년 11월 30일에 PULSE 소개 페이지를 지워 이 수집은 끝났습니다. 아래는 그 기간의 설명이고, 이미 모인 기록의 보관 기간은 그대로 적용됩니다. PULSE 소개 페이지(synk.im/pulse) 한 곳에서만, 안내와 광고를 개선하기 위해 Microsoft의 방문자 분석 서비스 Clarity를 사용했습니다. 이 페이지를 보는 동안 브라우저가 다음 정보를 Microsoft 서버로 바로 보냈습니다 —',
        f'<strong>홈페이지 이용 기록(Microsoft Clarity, 2026년 10월 31일부터):</strong> {KO_PAGES}에서, 안내와 광고를 개선하기 위해 Microsoft의 방문자 분석 서비스 Clarity를 사용합니다. 2026년 10월 31일부터 11월 30일까지는 PULSE 소개 페이지(synk.im/pulse) 한 곳에서만 썼고, 11월 30일에 그 페이지를 지우면서 소개 쪽 전체로 넓혔습니다. 이 쪽들을 보는 동안 브라우저가 다음 정보를 Microsoft 서버로 바로 보냅니다 —', where=p)
s = one(s, '입력칸의 내용은 보내지 않고, 안내 질문창에 적은 질문과 화면의 대화도 가려서 보내지 않습니다.',
        '입력칸의 내용은 보내지 않고, 공개 안내 질문창(홈의 묻기 창)에 적은 질문과 화면의 답도 가려서 보내지 않습니다.', where=p)
s = one(s, 'SYNK는 이 기록을 이 페이지를 고치고 광고 성과를 확인하는 데만 쓰며,', 'SYNK는 이 기록을 이 쪽들을 고치고 광고 성과를 확인하는 데만 쓰며,', where=p)
s = one(s, '2026년 11월 30일 변경: PULSE 소개 페이지(synk.im/pulse)를 지워 Microsoft Clarity 이용 기록을 끝냈고, 사이트 방문 통계를 보내는 쪽 목록을 지금 쪽에 맞췄습니다',
        '2026년 11월 30일 변경: PULSE 소개 페이지(synk.im/pulse)를 지우면서 Microsoft Clarity 이용 기록을 기업 소개 홈페이지의 소개 쪽 18곳으로 넓혔고, 사이트 방문 통계를 보내는 쪽 목록을 지금 쪽에 맞췄습니다', where=p)
s = one(s, 'The third-party visitor analytics service Microsoft Clarity was used on the PULSE page (synk.im/pulse) only, from 31 October to 30 November 2026. That page was deleted on 30 November 2026, and Clarity is no longer used on any page (see below). The company website has no advertising trackers or third-party visitor analytics.',
        f'The third-party visitor analytics service Microsoft Clarity is used on {EN_PAGES}, as described below. It is not installed on member screens, learning apps or application forms. The company website has no advertising pixels (conversion tracking scripts from advertising companies).', where=p)
s = one(s, "<strong>PULSE page usage records (Microsoft Clarity, 31 October to 30 November 2026):</strong> The PULSE page was deleted on 30 November 2026, so this collection has ended. The description below covers that period, and the retention periods for records already collected still apply. On the PULSE page (synk.im/pulse) only, SYNK used Microsoft's visitor analytics service Clarity to improve the page and its advertising. While you viewed that page your browser sent the following straight to Microsoft's servers:",
        f"<strong>Website usage records (Microsoft Clarity, from 31 October 2026):</strong> on {EN_PAGES}, SYNK uses Microsoft's visitor analytics service Clarity to improve the pages and its advertising. From 31 October to 30 November 2026 it was used on the PULSE page (synk.im/pulse) only; when that page was deleted on 30 November 2026, it was extended to all introduction pages. While you view these pages your browser sends the following straight to Microsoft's servers:", where=p)
s = one(s, 'and questions typed into the public guide and the on-screen conversation are masked and not sent.',
        'and questions typed into the public guide (the question box on the home page) and the answers on screen are masked and not sent.', where=p)
s = one(s, 'SYNK uses these records only to improve this page and check advertising results,', 'SYNK uses these records only to improve these pages and check advertising results,', where=p)
s = one(s, 'PULSE page usage records: 31 October to 30 November 2026 (ended when the page was deleted).',
        'Website usage records (Microsoft Clarity) added: 31 October 2026 (extended to all introduction pages: 30 November 2026).', where=p)
s = one(s, 'The 30 November 2026 revision ends the Microsoft Clarity records with the deletion of the PULSE page (synk.im/pulse) and updates the list of pages that send site visit statistics;',
        'The 30 November 2026 revision extends the Microsoft Clarity records from the deleted PULSE page (synk.im/pulse) to the 18 introduction pages of the company website and updates the list of pages that send site visit statistics;', where=p)
# 방문 통계 차단(?nocount=1) 안내의 쪽 수도 목록과 같게(검수 synkim-1130clarity 카본 B1 · B2 — 옛 쪽 지움 후보가 놓친 것)
s = one(s, '위 15곳 가운데 어느 쪽 주소에든', '위 18곳 가운데 어느 쪽 주소에든', where=p)
s = one(s, 'Open any of these 15 pages once with ?nocount=1', 'Open any of these 18 pages once with ?nocount=1', where=p)
for bad in ('15곳', '15 pages', '어느 페이지에서도 쓰지 않습니다',
            'Clarity는 2026년 10월 31일부터 11월 30일까지 PULSE 소개 페이지(synk.im/pulse) 한 곳에서만 썼습니다', 'no longer used on any page', 'this collection has ended', '이 수집은 끝났습니다'):
    assert bad not in s, bad
write(p, s)

# ── 옛 쪽 지움 검수(synkim-1130old2)의 P2 후속: 검수한 판은 그대로 올리고 다음 판인 이 공개에서 고친다 ──────────
# A3 · B1 몽골어 안내 링크도 홈 MN 단추처럼 몽골어로 열리게
p = 'llms.txt'
s = read(p)
s = one(s, '(https://synk.im/ub/)', '(https://synk.im/ub/?lang=mn)', where=p)
# old2 Opus 대체 F3: 요양보호사 면접 연습에도 바로 가는 주소를 붙인다(지운 /path/에만 링크가 있었다)
s = one(s, '- 요양보호사 면접 연습(60~90초)\n', '- 요양보호사 면접 연습 · 영상 속 면접관 앞에서 말이나 글로 답하는 60~90초 면접(https://synk.im/path/interview/film/rehearsal.html)\n', where=p)
write(p, s)
# B2 「견적을 … 답드립니다」 → 「견적은 … 알려 드립니다」(AI 강의 의뢰 안내 한 줄). 이 쪽은 위에서 태그를 붙였다
p = 'ai/index.html'
s = io.open(os.path.join(OUT, p), encoding='utf-8', newline='').read()
s = one(s, '진행 여부와 일정 · 견적을 이메일로 답드립니다.', '진행 여부와 일정 · 견적은 이메일로 알려 드립니다.', where=p)
io.open(os.path.join(OUT, p), 'w', encoding='utf-8', newline='').write(s)
# A1 nombre 바닥의 「synk.im」 글은 홈으로 간다(머리의 SYNK LAB 링크는 /en/korean/ 그대로)
p = 'nombre/index.html'
s = read(p)
s = one(s, '<p class="fine">SYNK LAB · <a href="https://synk.im/en/korean/">synk.im</a>', '<p class="fine">SYNK LAB · <a href="https://synk.im/">synk.im</a>', where=p)
write(p, s)
# A4 지운 SHIFT 이름 대신 지금 이름으로(같은 구역 단추는 「AI 강의 문의」)
p = 'brief/skills/view.js'
s = read(p)
s = one(s, 'synkbrief를 만드는 SYNK SHIFT의 AI 특강으로', 'synkbrief를 만드는 SYNK의 AI 특강으로', where=p)
write(p, s)
print('고친 파일', len(PAGES) + 5)
