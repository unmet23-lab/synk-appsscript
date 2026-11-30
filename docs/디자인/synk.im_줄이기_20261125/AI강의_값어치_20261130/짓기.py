"""AI 강의 쪽(/ai/ · /en/ai/) 첫 화면 글과 솔리오 단락 위 출시 표 — 2026-11-30.

  python -X utf8 짓기.py <공개본 사본 폴더> <출력 폴더> [가|나|다]

<공개본 사본 폴더>에는 지금 공개본의 ai/index.html · en/ai/index.html이 있어야 한다. 공개본 위에 얹는 짓기다.
출력: ai/index.html · en/ai/index.html · assets/v11/solio-launch-orb-20261130.webp
안은 README의 세 안이다. 영어는 가에만 있고, 나 · 다는 영어 쪽 첫 화면을 그대로 둔다.
"""
import hashlib
import io
import os
import re
import sys

from PIL import Image

LIVE, OUT = sys.argv[1:3]
PICK = sys.argv[3] if len(sys.argv) > 3 else '가'
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))


def rd(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def wr(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with io.open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)


def one(s, a, b):
    assert s.count(a) == 1, (a[:60], s.count(a))
    return s.replace(a, b)


# 지금 공개본의 첫 화면(11-27 판). 큰 제목 · 쪽 제목 · 이끄는 글(설명 · 공유 설명에도 같은 글)
OLD = {
    'ko': ('AI를 어렵게 익힌 강사진이<br>쉽게 가르칩니다', 'AI를 어렵게 익힌 강사진이 쉽게 가르칩니다',
           '2026년 6월, AI가 처음으로 누구나 쓸 만해졌습니다. 저희는 그때부터 먹고 자는 시간 빼고 AI만 썼습니다.'),
    'en': ('We learned AI the&nbsp;hard&nbsp;way<br>so you can learn it the&nbsp;easy&nbsp;way', 'We learned AI the hard way so you can learn it the easy way',
           'In June 2026, AI first became good enough for anyone to use. Since then, we have done little but eat, sleep and use it.'),
}
NEW = {
    '가': {'ko': ('AI로 회사를 운영하는 강사진이<br>직접 가르칩니다', 'AI로 회사를 운영하는 강사진이 직접 가르칩니다',
                 '2026년 6월부터 회사 일을 AI로 돌리며 검증한 방법만 가르칩니다. 수업이 끝나면 바로 일에 씁니다.'),
          'en': ('Taught by people who run<br>a company on&nbsp;AI', 'Taught by people who run a company on AI',
                 'Since June 2026 we have run our company on AI, and we teach only the methods that held up. You put them to work as soon as class ends.')},
    '나': {'ko': ('AI를 어렵게 익힌 강사진이<br>쉽게 가르칩니다', 'AI를 어렵게 익힌 강사진이 쉽게 가르칩니다',
                 '2026년 6월부터 회사 일을 AI로 돌려 왔습니다. 그 현장에서 검증한 방법만 가르칩니다.'), 'en': None},
    '다': {'ko': ('현장에서 검증한 AI만<br>가르칩니다', '현장에서 검증한 AI만 가르칩니다',
                 'SYNK는 유학 서류부터 광고 영상까지 AI로 만드는 회사입니다. 그 방법을 그대로 수업에 옮겼습니다.'), 'en': None},
}

# 출시 표 그림: 창업자 쪽과 같은 솔리오 구(노랑 바탕)를 구 가운데로 잘라 176px(표 칸 88px의 2배). 눈은 CSS로 얹는다
src = Image.open(os.path.join(REPO, 'docs/디자인/PULSE고객앱_다시짓기_20261124/그림/솔리오_hello_노랑.webp')).convert('RGB')
s = src.size[0]
x0, y0 = .28 - .28 / 1.55, .62 - .62 / 1.55
orb = src.crop((round(x0 * s), round(y0 * s), round((x0 + 1 / 1.55) * s), round((y0 + 1 / 1.55) * s))).resize((500, 500), Image.LANCZOS)
orb = orb.crop((22, 102, 402, 482)).resize((176, 176), Image.LANCZOS)
ORB = os.path.join(OUT, 'assets', 'v11', 'solio-launch-orb-20261130.webp')
os.makedirs(os.path.dirname(ORB), exist_ok=True)
orb.save(ORB, 'WEBP', quality=86, method=6)
with open(ORB, 'rb') as f:
    OV = hashlib.sha256(f.read()).hexdigest()[:12]

# 표는 솔리오 사전예약 쪽(/reserve/solio/ — 11-30 유호님 「솔리오도 사전예약 신청 받는 페이지」)으로 간다. 들어온 곳은 from=ai-solio(-en)로 남는다.
# 표는 <a>라서 .sec-head p 문단 규칙(위 여백 · 글자 크기)에 걸리지 않는다(검수 synkim-1130b FA1)
CSS = ('.launch{display:inline-flex;align-items:center;gap:16px;margin:0 0 30px;padding:10px 22px 10px 10px;border-radius:22px;background:#FED027;color:#1D1D1F;text-decoration:none;'
       'box-shadow:0 18px 34px -24px rgba(120,90,0,.55);transition:transform .3s var(--ease)}'
       '.launch:hover{transform:translateY(-2px)}.launch:focus-visible{outline:2px solid #1D1D1F;outline-offset:4px}'
       '.launch-orb{position:relative;flex:none;width:88px;height:88px;border-radius:14px;overflow:hidden}'
       '.launch-orb img{display:block;width:100%;height:100%}'
       '.launch-orb .eyes{position:absolute;left:45.5%;top:35%;width:19.7%;height:7.9%;display:flex;justify-content:space-between}'
       '.launch-orb .eyes i{width:34%;border-radius:50%;background:#FFF6DD;box-shadow:0 0 6px rgba(255,232,170,.6)}'
       '.launch-txt{display:grid;gap:4px}.launch-txt small{font:700 13px/1.2 var(--sans);letter-spacing:.02em;opacity:.72}'
       '.launch-txt b{font:800 clamp(19px,1.7vw,23px)/1.15 var(--sans);letter-spacing:-.02em}'
       '.launch-go{display:inline-grid;place-items:center;flex:none;width:34px;height:34px;margin-left:6px;border-radius:50%;background:#1D1D1F;color:#FED027;font:600 15px/1 var(--sans);transition:transform .25s var(--ease)}'
       '.launch:hover .launch-go,.launch:focus-visible .launch-go{transform:translateX(3px)}'
       '@media (max-width:600px){.launch{gap:12px;padding-right:16px}.launch-orb{width:72px;height:72px}.launch-txt b{font-size:18px}}'
       '@media (prefers-reduced-motion:reduce){.launch,.launch-go{transition:none}}')
TAG = {
    # 끝 칸은 링크 이름이다. 구 그림은 숨겨져 있어 보이는 글만으로는 「솔리오」가 빠진다(검수 synkim-1130s A1) — 보이는 글을 그대로 담고 앞에 솔리오를 붙인다
    'ko': ('<p class="tag">솔리오 앱</p>', '/reserve/solio/?lang=ko&amp;from=ai-solio', '2027년 2월 출시', '사전예약하기', '솔리오 2027년 2월 출시 사전예약하기'),
    'en': ('<p class="tag">SOLIO app</p>', '/reserve/solio/?lang=en&amp;from=ai-solio-en', 'Launching February 2027', 'Pre-register', 'SOLIO Launching February 2027 Pre-register'),
}

for lang, rel in (('ko', 'ai/index.html'), ('en', 'en/ai/index.html')):
    s = rd(os.path.join(LIVE, rel))
    new = NEW[PICK][lang]
    # 공개본이 이미 이 안의 첫 화면이면(11-30 공개 c80e3f62 뒤) 글은 그대로 두고 표만 바꿔 끼운다
    if new and f'<h1>{new[0]}</h1>' not in s:
        oh, ot, ol = OLD[lang]
        nh, nt, nl = new
        s = one(s, f'<h1>{oh}</h1>', f'<h1>{nh}</h1>')
        s = one(s, f'<p class="hero-lead">{ol}</p>', f'<p class="hero-lead">{nl}</p>')
        assert s.count(ol) == 2, (lang, s.count(ol))  # 설명 · 공유 설명
        s = s.replace(ol, nl)
        if ot:
            s = s.replace(ot, nt)  # 쪽 제목 · 공유 제목
    tag, href, when, act, name = TAG[lang]
    badge = (f'<a class="launch" href="{href}" aria-label="{name}"><span class="launch-orb" aria-hidden="true">'
             f'<img src="/assets/v11/solio-launch-orb-20261130.webp?v={OV}" alt="" width="176" height="176" loading="lazy" decoding="async">'
             f'<span class="eyes"><i></i><i></i></span></span><span class="launch-txt"><small>{when}</small><b>{act}</b></span>'
             f'<span class="launch-go" aria-hidden="true">→</span></a>')
    # 앞 판의 표(<a> 또는 <p>)와 그 CSS 한 줄이 있으면 걷어 낸 뒤 다시 얹는다
    s, n = re.subn(r'<(a|p) class="launch"[^>]*>.*?</\1>\n      (?=' + re.escape(tag) + ')', '', s, flags=re.S)
    assert n <= 1, (lang, n)
    s, n = re.subn(r'(\.app-sec\{scroll-margin-top:80px\})\n\.launch\{[^\n]*', r'\1', s)
    assert n <= 1, (lang, n)
    s = one(s, tag, f'{badge}\n      {tag}')
    s = one(s, '.app-sec{scroll-margin-top:80px}', '.app-sec{scroll-margin-top:80px}\n' + CSS)
    wr(os.path.join(OUT, rel), s)
print('ok', PICK, OV)
