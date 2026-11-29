#!/usr/bin/env python3
"""/study-abroad/ · /korean/ (한 · 영) 시안을 짓는다(2026-11-27).

  python docs/디자인/synk.im_유학쪽_20261127/짓기.py

지금 공개본(synk-policy-publish origin/main)을 읽기만 해서 뼈대(머리, 윗줄 메뉴, 다섯 칸 메뉴, 바닥)로 쓰고,
본문만 이 파일의 글로 바꿔 시안/에 쓴다. 공개 사본에는 쓰지 않는다.
시안은 파일로 열어 보도록 그림 · 글꼴 · CSS 주소를 https://synk.im 으로 바꿔 둔다. 새 사진만 시안/img/에 있다.
"""
import re, subprocess, pathlib

HERE = pathlib.Path(__file__).resolve().parent
GIT = ['git', '--git-dir=C:/Users/q1212/Documents/synk-vendor/synk-policy-publish.git', 'show']
SITE = 'https://synk.im'

CSS = """
.fx{padding:0 var(--wide)}
.fx-row{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:var(--g4) var(--split-gap);align-items:center;padding-top:var(--S)}
.fx-row.flip .fx-say{order:2}
.fx-row.wide{grid-template-columns:1fr}
.fx-row.wide .fx-say{grid-template-columns:minmax(0,7fr) minmax(0,5fr);align-items:end;gap:var(--g3) var(--split-gap)}
.fx-row.wide .fx-say .tag{grid-column:1/-1}
.fx-say{display:grid;gap:var(--g3);justify-items:start}
.fx-say .tag{margin-bottom:calc(var(--g2) - var(--g3))}
.fx-say h2{font:400 clamp(32px,4.3vw,62px)/1.14 var(--sans);letter-spacing:-.045em}
.fx-say p:not(.tag){font:var(--t-lead);max-width:24em}
.fx-fig{margin:0;background:var(--mist);border-radius:var(--r-lg);padding:var(--pad-s);display:grid;gap:var(--g3);justify-items:center}
.fx-fig.shot-w{padding:clamp(10px,1.4vw,20px)}
.fx-fig.shot-w img{width:100%;height:auto;border-radius:var(--r-md)}
.fx-fig.phones{grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);align-items:start;gap:clamp(14px,2.4vw,36px)}
.fx-fig.phones figure{margin:0;display:grid;gap:14px;justify-items:center}
.fx-fig.phones img{width:min(100%,280px);height:auto;border-radius:clamp(20px,2.4vw,34px);outline:clamp(4px,.5vw,7px) solid #111;box-shadow:0 30px 56px -36px rgba(40,30,20,.42)}
.fx-fig.phones figcaption{font:var(--t-cap);color:var(--cap);text-align:center}
.fx-fig.photo{padding:0;overflow:hidden}
.fx-fig.photo img{width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;object-position:50% 34%}
@media (max-width:860px){
  .fx-row,.fx-row.wide .fx-say{grid-template-columns:1fr}
  .fx-row.flip .fx-say{order:0}
  .fx-fig.shot-w{overflow-x:auto;justify-items:start;scrollbar-width:none}
  .fx-fig.shot-w picture{display:block}
  .fx-fig.shot-w.end{direction:rtl}
  .fx-fig.shot-w img{width:auto;max-width:none;height:clamp(300px,82vw,380px)}
}
"""


def phones(*items):
    return '<figure class="fx-fig phones">' + ''.join(
        f'<figure><img src="img/{s}.webp" alt="{a}" loading="lazy"><figcaption>{c}</figcaption></figure>' for s, a, c in items) + '</figure>'


def wide(src, alt, end=''):
    m = f'<source media="(max-width:860px)" srcset="img/{src}_m.webp">' if (HERE / '시안' / 'img' / f'{src}_m.webp').exists() else ''
    return f'<figure class="fx-fig shot-w{end}" tabindex="0"><picture>{m}<img src="img/{src}.webp" alt="{alt}" loading="lazy"></picture></figure>'


def row(tag, h2, p, fig, cls=''):
    return f'<li class="fx-row {cls}"><div class="fx-say"><p class="tag">{tag}</p><h2>{h2}</h2><p>{p}</p></div>{fig}</li>'


def arms(label, items):
    return f'<ul class="arms" aria-label="{label}">' + ''.join(f'<li><b>{b}</b><span>{s}</span></li>' for b, s in items) + '</ul>'


STUDY = {
    'ko': dict(
        src='study-abroad/index.html', out='study-abroad.html', og='study-abroad-ko', navhref='/study-abroad/',
        title='유학 — 대학 고르기부터 입국 뒤 관리까지 챙깁니다 · SYNK',
        lead='대학 고르기부터 입국 뒤 관리까지 챙깁니다.',
        go='<a class="pill" href="/path/app/">PATH 앱 열기 <span class="arr" aria-hidden="true">→</span></a>',
        arms=arms('핵심 세 가지', [('PATH 앱', '대학과 서류를 봅니다'), ('VR 연습', '면접과 일터를 먼저 겪습니다'), ('학생 관리', '출결, 체류, TOPIK을 챙깁니다')]),
        rows=[
            row('대학 정보', '내 조건에 맞는<br>대학을 봅니다.', '등록금, 한국어 조건, 원서 일정을 대학 모집 요강에서 옮겼습니다.',
                phones(('path_univ', 'PATH 앱의 대학 화면. 한국어 급수를 넣으면 맞는 과정을 세어 준다.', '내 조건에 맞는 대학'),
                       ('path_docs', 'PATH 앱의 내 길 화면. 서류마다 점검과 번역 초안이 있다.', '낼 서류와 번역 초안'))),
            row('VR 연습', '면접관 셋 앞에<br>집에서 먼저 앉습니다.', '여섯 질문에 한국어로 답합니다.',
                phones(('path_interview', '대학 입학 면접 연습 화면. 면접관 셋이 앉아 있고 질문은 여섯 개다.', '대학 입학 면접 연습')), 'flip'),
            row('학생 밀착 관리', '한국에 온 뒤에도<br>끝까지 챙깁니다.', '출결, 체류 만료, 멘토 면담을 한 화면에서 봅니다.',
                wide('mgmt', '학생 관리 화면. 오늘 출결과 한국 재학생의 체류, TOPIK 만료 알림이 한 화면에 있다. 일부 숫자는 가렸다.'), 'wide'),
            row('TOPIK 추적', 'TOPIK 성적이<br>끊기지 않게 합니다.', '만료 90일 전에 알리고 다시 볼 시험을 준비합니다.',
                wide('roster', '반 화면. 학생마다 지난 6회 출결과 TOPIK 급수, 만료일이 한 줄에 있다.', ' end'), 'wide'),
            row('일자리 정보', '일터의 하루를<br>먼저 보냅니다.', '요양보호사를 비롯한 세 일터가 열려 있습니다.',
                phones(('path_workday', '일터 체험 화면. 요양보호사의 하루를 고른다.', '일터 체험'))),
        ],
        fine='학생 관리와 TOPIK 추적은 2027년 2월에 엽니다. 화면 속 학생과 숫자는 예시입니다. 채용 공고 연결은 준비 중입니다. SYNK와 협약한 대학은 아직 없습니다. PATH는 입학과 비자 결과를 보장하지 않습니다.',
    ),
    'en': dict(
        src='en/study-abroad/index.html', out='en-study-abroad.html', og='study-abroad-en', navhref='/en/study-abroad/',
        title='Study in Korea — From choosing a university to life after arrival · SYNK',
        lead='From choosing a university to life after you arrive.',
        go='<a class="pill" href="/path/app/">Open the PATH app <span class="arr" aria-hidden="true">→</span></a>',
        arms=arms('This page’s three strengths', [('PATH app', 'See universities and documents'), ('VR practice', 'Try the interview and the workplace first'), ('Student care', 'Attendance, visa and TOPIK, looked after')]),
        rows=[
            row('Universities', 'See the universities<br>that fit you.', 'Tuition, Korean requirements and application dates come from each university’s public guidelines.',
                phones(('path_univ', 'The universities screen of the PATH app. Enter your Korean level and it counts the courses that fit.', 'Universities that fit you'),
                       ('path_docs', 'The My Path screen of the PATH app. Each document has a check and a translation draft.', 'Documents and translation drafts'))),
            row('VR practice', 'Sit down with<br>three interviewers<br>at home first.', 'Answer six questions in Korean.',
                phones(('path_interview', 'The university admission interview practice screen. Three interviewers are seated and there are six questions.', 'University admission interview')), 'flip'),
            row('Student care', 'We stay with you<br>after you arrive.', 'Attendance, visa expiry and mentor meetings on one screen.',
                wide('mgmt', 'The student management screen. Today’s attendance, and visa and TOPIK expiry alerts for students in Korea. Some numbers are blurred.'), 'wide'),
            row('TOPIK tracking', 'Your TOPIK score<br>never lapses.', 'We alert you 90 days before it expires and prepare the retake.',
                wide('roster', 'A class screen. Each row shows a student’s last six attendances, TOPIK level and expiry date.', ' end'), 'wide'),
            row('Jobs', 'Spend a day<br>at a workplace first.', 'Three workplaces are open, starting with a care worker’s day.',
                phones(('path_workday', 'The workplace experience screen. You pick a care worker’s day.', 'Workplace experience'))),
        ],
        fine='Student care and TOPIK tracking open in February 2027. The students and numbers on screen are examples. Job posting links are in preparation. SYNK has no partner universities yet. PATH does not guarantee admission or visa outcomes.',
    ),
}

KOREAN = {
    'ko': dict(
        src='korean/index.html', out='korean.html', og='korean-ko', old='한국어', navhref='/study-abroad/',
        name='TOPIK 4급 관리', title='TOPIK 4급 관리 — 4급을 따고, 한국에 간 뒤에도 지킵니다 · SYNK',
        lead='4급을 따고, 한국에 간 뒤에도 지킵니다.',
        arms=arms('핵심 세 가지', [('4급 문형', '드라마 장면에서 말합니다'), ('하나만', '틀린 곳을 모국어로 짚습니다'), ('2년', '성적이 사라지기 전에 알립니다')]),
        rows=[
            row('K-드라마 4급 앱', '말하고, 고치고,<br>다시 만납니다.', '놓친 문형은 3일 뒤 다른 장면에서 다시 묻습니다.',
                phones(('world_say', '드라마 옥상 장면. 친구가 묻고 내가 4급 문형 「-는 바람에」로 답할 차례다.', '장면에서 말합니다'),
                       ('world_note', '코치 노트. 「탄 바람에」를 「타는 바람에」로 고치고 몽골어로 설명한다.', '하나만 고칩니다'),
                       ('world_again', '놓친 곳 화면. 놓친 문형을 3일 뒤에 다시 만난다고 달력에 보인다.', '3일 뒤 다시')), 'wide'),
            row('TOPIK 만료 추적', '4급이 끊기지 않게<br>만료 전에 알립니다.', 'TOPIK 성적은 2년 뒤 사라집니다. 90일 전부터 다시 볼 시험을 준비합니다.',
                wide('roster', '반 화면. 학생마다 TOPIK 급수와 만료일이 보이고 만료가 가까운 학생은 남은 날이 붉게 뜬다.', ' end'), 'wide'),
        ],
        fine_add=' 4급 문형 장면은 시험판 화면입니다. 만료 추적은 2027년 2월에 열고, 화면 속 학생은 예시입니다.',
    ),
    'en': dict(
        src='en/korean/index.html', out='en-korean.html', og='korean-en', old='Korean', navhref='/en/study-abroad/',
        name='TOPIK Level 4', title='TOPIK Level 4 — Reach Level 4, and keep it after you arrive · SYNK',
        lead='Reach Level 4, and keep it after you arrive.',
        arms=arms('This page’s three strengths', [('Level 4 patterns', 'spoken inside drama scenes'), ('Just one', 'mistake, explained in your language'), ('2 years', 'we alert you before your score expires')]),
        rows=[
            row('K-drama Level 4 app', 'Speak, fix,<br>meet it again.', 'A pattern you missed comes back three days later in another scene.',
                phones(('world_say', 'A drama rooftop scene. A friend asks and it is your turn to answer with a Level 4 pattern.', 'Speak in the scene'),
                       ('world_note', 'A coach note. It fixes one phrase and explains it in Mongolian.', 'One fix only'),
                       ('world_again', 'The missed-patterns screen. A calendar shows you will meet the pattern again in three days.', 'Again in 3 days')), 'wide'),
            row('TOPIK expiry tracking', 'We alert you before<br>Level 4 lapses.', 'A TOPIK score expires after two years. We start preparing the retake 90 days ahead.',
                wide('roster', 'A class screen. Each student’s TOPIK level and expiry date are shown, with days left in red when expiry is near.', ' end'), 'wide'),
        ],
        fine_add=' The Level 4 scenes are from a test build. Expiry tracking opens in February 2027, and the students on screen are examples.',
    ),
}


def load(path):
    return subprocess.run(GIT + [f'origin/main:{path}'], capture_output=True, check=True).stdout.decode('utf-8')


def common(h, d):
    # 방문 집계는 싣지 않는다. 윗줄 메뉴 「한국어와 유학」은 유학 쪽으로 건다.
    h = re.sub(r'<script type="module" src="/assets/v10/visit-count\.js[^>]*></script>\s*', '', h)
    h = re.sub(r'(<a data-g="road" href=")[^"]*"', rf'\g<1>{d["navhref"]}"', h)
    h = re.sub(r'<title>.*?</title>', f'<title>{d["title"]}</title>', h, count=1, flags=re.S)
    h = h.replace('</head>', f'<style id="synk-fx">{CSS}</style>\n</head>', 1)
    # 파일로 열어 보는 시안이라 사이트 주소를 붙인다(새 사진 img/ 는 그대로).
    h = re.sub(r'((?:src|href)=")/(?!/)', rf'\g<1>{SITE}/', h)
    h = h.replace('url(/assets/', f'url({SITE}/assets/')
    return h


def sub1(pat, rep, h, flags=re.S):
    out, n = re.subn(pat, lambda m: rep, h, count=1, flags=flags)
    assert n == 1, pat
    return out


def build_study(d):
    h = load(d['src'])
    h = sub1(r'<p class="hero-lead">.*?</p>', f'<p class="hero-lead">{d["lead"]}</p>', h)
    h = sub1(r'<div class="hero-go">.*?</div>', f'<div class="hero-go">{d["go"]}</div>', h)
    body = f'<section class="fx" data-tone="light">\n    {d["arms"]}\n    <ol>\n      ' + '\n      '.join(d['rows']) + '\n    </ol>\n  </section>\n\n  '
    h = sub1(r'<section class="edge".*?(?=<div class="study-end">)', body, h)
    h = sub1(r'<p class="fine">.*?</p>', f'<p class="fine">{d["fine"]}</p>', h)
    return common(h, d)


def build_korean(d):
    h = load(d['src'])
    if re.sub(r'<[^>]+>', '', re.search(r'<h1>(.*?)</h1>', h, flags=re.S).group(1)).strip() != d['name']:
        h = sub1(r'<h1>.*?</h1>', f'<h1>{d["name"]}</h1>', h)
    h = sub1(r'data-title="[^"]*"', f'data-title="{d["name"]}"', h)
    h = sub1(r'<p class="hero-lead">.*?</p>', f'<p class="hero-lead">{d["lead"]}</p>', h)
    body = f'<section class="fx" data-tone="light">\n    {d["arms"]}\n    <ol>\n      ' + '\n      '.join(d['rows']) + '\n    </ol>\n  </section>\n\n  '
    h = sub1(r'<section class="edge".*?</section>\s*', body, h)
    m = re.search(r'<p class="fine">(.*?)</p>', h, flags=re.S)
    h = h.replace(m.group(0), f'<p class="fine">{m.group(1)}{d["fine_add"]}</p>', 1)
    return common(h, d)


if __name__ == '__main__':
    out = HERE / '시안'
    out.mkdir(exist_ok=True)
    for d in STUDY.values():
        (out / d['out']).write_text(build_study(d), encoding='utf-8', newline='\n')
    for d in KOREAN.values():
        (out / d['out']).write_text(build_korean(d), encoding='utf-8', newline='\n')
    print('지음:', ', '.join(sorted(p.name for p in out.glob('*.html'))))
