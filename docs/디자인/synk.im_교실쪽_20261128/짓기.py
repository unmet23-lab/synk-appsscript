#!/usr/bin/env python3
"""synk.im 교실 쪽(/classroom/ · /en/classroom/)에 오프라인 교실의 장점 구역을 끼운다 — 2026-11-28.

  python -X utf8 짓기.py <출력 폴더> <공개본 스냅샷 폴더>            공개 판
  python -X utf8 짓기.py <출력 폴더> <공개본 스냅샷 폴더> --시안     시안 판(자산은 synk.im에서 받고 집계 스크립트를 뺀다)

<공개본 스냅샷 폴더>에는 classroom/index.html · en/classroom/index.html이 있어야 한다.
출력: classroom/index.html · en/classroom/index.html (시안 판은 classroom.html · en-classroom.html)
스냅샷의 다섯 칸 메뉴 · 바닥 · 집계 스크립트는 그대로 둔다. 메뉴가 먼저 공개되면 새 스냅샷으로 다시 돌린다.
"""
import re, sys
from pathlib import Path

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
MOCK = "--시안" in sys.argv
OUT, LIVE = Path(ARGS[0]), Path(ARGS[1])


def show(path):
    return (LIVE / path).read_text(encoding="utf-8")


CSS = """<style id="classroom-year">
.say3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(12px,1.8vw,26px);width:100%;counter-reset:s}
.say3 li{counter-increment:s;display:grid;gap:8px;align-content:start;padding-top:18px;border-top:1.5px solid var(--ink)}
.say3 li::before{content:counter(s,decimal-leading-zero);font:700 clamp(14px,1.11vw,16px)/1 var(--sans);font-variant-numeric:tabular-nums}
.e-fig.viz .say3 li>b{font:var(--t-h4);font-size:clamp(19px,1.8vw,26px);letter-spacing:-.025em;white-space:normal}
.say3 span{font:var(--t-body)}
.js .say3 li{transition:opacity .6s,transform .7s var(--ease);transition-delay:calc(.9s + var(--i,0) * .16s)}
.js .e-fig:not(.in) .say3 li{opacity:0;transform:translateY(14px)}
.years li small{display:block;margin-top:6px;font:var(--t-body);letter-spacing:-.012em}
.sec .e-fig.years{max-width:none}
.refs{margin:var(--g3) var(--wide) 0;font:var(--t-cap);color:var(--cap)}
.refs summary{display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;color:var(--ink);list-style:none}
.refs summary::-webkit-details-marker{display:none}
.refs summary::after{content:"+";font-weight:500}
.refs[open] summary::after{content:"−"}
.refs p{margin-top:12px;max-width:60em}
.refs a{border-bottom:1px solid currentColor;white-space:nowrap}
@media (max-width:900px){.say3{grid-template-columns:1fr}.bar90 i{white-space:normal}.bar90 .hot i{font-size:19px;font-weight:700}}
</style>"""

REF_URLS = [
    "https://www.health.harvard.edu/mind-and-mood/get-your-heart-pumping-in-the-fight-against-forgetfulness",
    "https://iphionline.org/wp-content/uploads/2020/01/P.E._Case_Study_Naperville.pdf",
    "https://liikkuvakoulu.fi/en/home/",
    "https://www.mpg.de/8934791/learning-senses-vocabulary",
]

T = {
    "ko": dict(
        src="classroom/index.html", out="classroom.html", road=('href="/#road"', 'href="/study-abroad/"'),
        say3=[("내 생각 정하기", "친구의 답을 듣기 전에 먼저 고릅니다."), ("함께 의논하기", "이유를 묻고, 모두가 참여할 방법을 정합니다."), ("내 판단 설명하기", "무엇을 그대로 두고 무엇을 바꿀지 스스로 말합니다.")],
        say3_label="함께 말하는 30분의 세 단계",
        year_tag="1년 과정", year_h2="한국에서 공부하고 살 준비, 1년", year_p="1년 동안 네 가지를 갖춥니다.",
        pillars=[("한국어", "교재로 익힌 문법과 표현을 <b>대화와 게임에서 써 봅니다.</b>"), ("판단과 협업", "팀 프로젝트에서 내 선택의 이유를 <b>한국어로 말합니다.</b>"), ("포트폴리오", "쓰고 고친 글과 맡은 역할을 <b>모아 둡니다.</b>"), ("면접과 생활", "비자 면접과 낯선 생활 상황을 <b>미리 연습합니다.</b>")],
        crew_tag="8주마다", crew_h2="AI를 써도, 판단은 내가 합니다", crew_p="8주마다 도전할 목표를 고릅니다. 크루와 만든 결과물은 고친 이유까지 포트폴리오에 남깁니다.",
        crew_label="8주마다 도는 네 단계", crew_unit="주",
        crew=[("목표 정하기", "입학할 때와 8주마다 도전할 일을 고릅니다."), ("함께 만들기", "크루가 역할을 나눠 끝까지 완성합니다."), ("고쳐 보기", "선생님의 피드백을 보고 다시 해 봅니다."), ("과정 남기기", "고친 이유까지 포트폴리오에 담습니다.")],
        eng_h3="영어 수업", eng_p="자기소개부터 발표까지 <b>수준에 맞춰 따로 배웁니다.</b>",
        eng_top="영어 수업",
        eng_list=["자기소개", "자료 읽기", "이메일", "발표"], eng_foot="일정은 모집 안내에서 알려 드립니다.",
        refs_sum="몸을 쓰는 수업에 참고한 연구와 학교 사례",
        refs_p="운동과 기억의 관계는 하버드 의대 존 레이티의 연구와 네이퍼빌 중앙고 사례를 참고했습니다. 핀란드의 「움직이는 학교」와 막스플랑크 연구소의 몸짓과 어휘 기억 연구도 참고했습니다. 수업 설계에 참고한 자료이며 교실 수업의 효과를 검증한 결과는 아닙니다.",
        refs_names=["Harvard Health · 존 레이티", "IPHI · 네이퍼빌 사례", "핀란드 · 움직이는 학교", "막스플랑크 · 몸짓과 어휘"],
    ),
    "en": dict(
        src="en/classroom/index.html", out="en-classroom.html", road=('href="/en/#road"', 'href="/en/study-abroad/"'),
        say3=[("Decide what you think", "Choose before you hear anyone else’s answer."), ("Discuss together", "Ask for reasons and agree how everyone takes part."), ("Explain your decision", "Say what you kept and what you changed.")],
        say3_label="The three steps of the 30 minutes spoken together",
        year_tag="One-year course", year_h2="One year to get ready to study and live in Korea", year_p="You build four things over the year.",
        pillars=[("Korean", "Use the grammar and expressions from the textbooks <b>in conversation and games.</b>"), ("Teamwork", "Explain the reasons behind your choices in team projects, <b>in Korean.</b>"), ("Portfolio", "Collect the writing you revised and <b>the roles you took on.</b>"), ("Interviews", "Practise visa interviews and unfamiliar everyday situations <b>before they happen.</b>")],
        crew_tag="Every eight weeks", crew_h2="Even with AI, you make the call", crew_p="Every eight weeks you choose what to take on next. What you make with your crew goes into your portfolio with the reasons you revised it.",
        crew_label="Four steps that repeat every eight weeks", crew_unit="weeks",
        crew=[("Set a goal", "Pick a challenge when you start and every eight weeks."), ("Make it together", "Your crew splits the roles and finishes the work."), ("Revise", "Use the teacher’s feedback and try again."), ("Record the process", "Keep the reasons for each revision in your portfolio.")],
        eng_h3="English classes", eng_p="From introductions to presentations, <b>taught separately at your level.</b>",
        eng_top="English classes",
        eng_list=["Introductions", "Reading sources", "Email", "Presentations"], eng_foot="Dates will be in the enrolment notice.",
        refs_sum="Research and school examples behind the movement classes",
        refs_p="On exercise and memory we drew on John Ratey of Harvard Medical School and the Naperville Central High School case. We also drew on Finland’s Schools on the Move and the Max Planck Institute’s research on gesture and vocabulary memory. These informed the class design. They are not measurements of our classes.",
        refs_names=["Harvard Health · John Ratey", "IPHI · Naperville case", "Finland · Schools on the Move", "Max Planck · gesture and vocabulary"],
    ),
}


def once(t, old, new):
    assert t.count(old) == 1, (old, t.count(old))
    return t.replace(old, new)


def build(L):
    t = show(L["src"])
    assert '방문' not in t[t.index('<footer'):] and 'visit' not in t[t.index('<footer'):t.index('<script', t.index('<footer'))].lower(), '바닥에 방문 집계 줄이 남아 있다'
    if MOCK:
        t = once(t, '<meta charset="utf-8">', '<meta charset="utf-8">\n<base href="https://synk.im/">\n<meta name="robots" content="noindex">')
        t = re.sub(r'<script type="module" src="/assets/v10/visit-count\.js[^"]*"></script>\n?', '', t)
        t = re.sub(r'<script type="module" src="/social-conversion\.js[^"]*"></script>\n?', '', t)
    t = once(t, '</head>', CSS + '\n</head>')
    # 윗줄 「한국어와 유학」은 유학 쪽으로.
    if L["road"][0] in t:
        t = once(t, L["road"][0], L["road"][1])
    assert '<a data-g="road" ' + L["road"][1] + '>' in t, '윗줄 첫 링크가 유학 쪽이 아니다'
    # 1. 말하기 그림 아래에 30분의 세 단계.
    i = t.index('class="e first"')
    j = t.index('</figure>', i)
    say3 = f'<ol class="say3" aria-label="{L["say3_label"]}">' + ''.join(f'<li style="--i:{k}"><b>{b}</b><span>{s}</span></li>' for k, (b, s) in enumerate(L["say3"])) + '</ol>'
    t = t[:j] + say3 + t[j:]
    # 2. 「1년 과정」 구역: 네 가지와 8주마다 도는 크루 프로젝트.
    pillars = ''.join(f'<li><span class="no">{k + 1:02d}</span><h3>{h}</h3><p>{p}</p></li>' for k, (h, p) in enumerate(L["pillars"]))
    crew = ''.join(f'<li>{b}<small>{s}</small></li>' for b, s in L["crew"])
    year = f'''<section class="sec" id="year">
    <div class="sec-head"><p class="tag">{L["year_tag"]}</p><h2>{L["year_h2"]}</h2><p>{L["year_p"]}</p></div>
    <ol class="lines five">{pillars}</ol>
    <div class="sec-head"><p class="tag">{L["crew_tag"]}</p><h2>{L["crew_h2"]}</h2><p>{L["crew_p"]}</p></div>
    <figure class="e-fig viz years" aria-label="{L["crew_label"]}"><b class="vnum"><span data-count="8">8</span><small>{L["crew_unit"]}</small></b><ul>{crew}</ul></figure>
  </section>

  '''
    t = once(t, '<section class="sec">', year + '<section class="sec">')
    # 3. 걸린 카드 줄에 넷째 「영어 수업」.
    m = re.search(r'</ol>\s*<div class="hang-stage">', t)
    t = t[:m.start()] + f'  <li tabindex="0"><span class="no">04</span><h3>{L["eng_h3"]}</h3><p>{L["eng_p"]}</p></li>\n      ' + t[m.start():]
    rows = ''.join(f'<li><div><b>{b}</b></div><span>{k + 1:02d}</span></li>' for k, b in enumerate(L["eng_list"]))
    pane = f'''<div class="hang-pane">
          <div class="hang-scroll"><div class="hang-line"><svg class="cord" aria-hidden="true"><path class="cord-sh"/><path class="cord-ln"/></svg>
            <div class="hc" data-rest="-.022"><span class="pin" aria-hidden="true"><i></i><i></i></span><div class="hc-box"><div class="hc-face rec"><p class="hc-top">{L["eng_top"]}</p><ol class="hc-list">{rows}</ol></div></div></div>
          </div></div>
          <p class="hang-foot"><span>{L["eng_foot"]}</span></p>
        </div>
        '''
    t = once(t, '<div class="hang-no"', pane + '<div class="hang-no"')
    t = once(t, '<i>3</i></span></div>', '<i>3</i><i>4</i></span></div>')
    # 4. 몸을 쓰는 수업의 참고 연구(접힘).
    links = ' · '.join(f'<a href="{u}" target="_blank" rel="noopener">{n} ↗</a>' for n, u in zip(L["refs_names"], REF_URLS))
    refs = f'<details class="refs"><summary>{L["refs_sum"]}</summary><p>{L["refs_p"]}</p><p>{links}</p></details>\n\n  '
    t = once(t, '<p class="sns"', refs + '<p class="sns"')
    dest = OUT / (L["out"] if MOCK else L["src"])
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(t, encoding="utf-8", newline="\n")
    print(dest.as_posix(), len(t))


for L in T.values():
    build(L)
