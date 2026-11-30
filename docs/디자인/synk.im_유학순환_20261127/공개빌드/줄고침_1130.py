"""한국어와 유학 다섯 장면 메뉴의 아래 한 줄을 「확실한 장점」으로 바꾼다 — 2026-11-30.

유호님 11-30: 「취업 : 오늘 할 일이 한줄로 보입니다. 이런식으로 각 항목마다 한줄씩 써주고있잖아. 그런데 내용이 너무 부실해. 확실한 장점을 알려줬으면 좋겠어.」

  python -X utf8 docs/디자인/synk.im_유학순환_20261127/공개빌드/줄고침_1130.py <공개본 사본> <후보 폴더>

메뉴는 다섯 쪽(한 · 영 열 쪽)에 같은 꼴로 들어 있다. 쪽마다 다섯 칸의 data-line과, 다음 칸을 미는 아래 줄(lp-say)의 글만 바꾼다.
후보 폴더에 같은 쪽이 이미 있으면(옛 쪽 지움 짓기.py가 먼저 고친 쪽) 그 위에 고친다. 새 줄의 근거 조각이 그 쪽 글에 있는지 본다.
짓기.mjs의 STOPS 표도 같은 글로 맞춰 두었다(그 짓기는 옛 메뉴를 처음 바꿀 때 쓴 것이라 지금 공개본에는 다시 돌리지 않는다).
"""
import html
import io
import os
import sys

SRC, OUT = sys.argv[1], sys.argv[2]
PAGES = ['korean', 'classroom', 'study-abroad', 'job', 'community']
# (옛 줄, 새 줄, 새 줄의 근거가 그 쪽 글에 있는 조각)
LINES = {
    'ko': [
        ('쓰기 51~54번 첨삭, 말하기 시험 형식까지 연습합니다', '틀린 곳은 모국어로 짚고, 3일 뒤 다른 장면에서 다시 물어 굳힙니다', '3일 뒤 다른 장면에서 다시 묻습니다'),
        ('90분 가운데 30분은 함께 말합니다', '과정 뒤 첫 TOPIK에서 4급에 못 미치면, 앱 계정을 6개월 연장해 드립니다', '4급에 못 미치면 앱 계정을 6개월 연장합니다'),
        ('면접관 셋 앞에, 집에서 먼저 앉아 봅니다', '등록금 · 한국어 조건 · 원서 일정까지, 내 조건에 맞는 대학을 한눈에 봅니다', '등록금, 한국어 조건, 원서 일정을 대학 모집 요강에서 옮겼습니다'),
        ('오늘 할 일이 한 줄로 보입니다', '막막한 취업 준비가 오늘 할 일 한 줄로 줄어듭니다', '오늘 할 일이 한 줄로 보이'),
        ('한국인 전담 멘토가 곁에 있습니다', '첫 30일, 집 계약부터 외국인등록까지 한국인 멘토가 같이 끝냅니다', '전담 멘토가 같이 끝냅니다'),
    ],
    'en': [
        ('Feedback on writing questions 51 to 54 and the speaking test format', 'Mistakes are explained in your own language, then asked again in a new scene three days later', 'comes back three days later in another scene'),
        ('Of every 90 minutes, 30 are spent speaking together', 'Fall short of Level 4 on your first TOPIK after the course, and you get six more months of the app', 'we extend your app account by 6 months'),
        ('Sit down in front of three interviewers at home first', 'Tuition, Korean requirements and deadlines: see the universities that fit you at a glance', 'Tuition, Korean requirements and application dates'),
        ('Today’s task shows in one line', 'Overwhelming job preparation shrinks to one line: today’s task', 'Today’s task shows in one line'),
        ('A dedicated Korean mentor is at your side', 'In your first 30 days, a Korean mentor gets housing, registration and banking done with you', 'gets them done with you'),
    ],
}


def text_of(h):
    import re
    t = re.sub(r'<script.*?</script>|<style.*?</style>|<nav class="loop".*?</nav>', ' ', h, flags=re.S)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t)))


for lang in ('ko', 'en'):
    for cur, k in enumerate(PAGES):
        rel = (lang + '/' if lang == 'en' else '') + k + '/index.html'
        src = os.path.join(OUT, rel) if os.path.exists(os.path.join(OUT, rel)) else os.path.join(SRC, rel)
        h = io.open(src, encoding='utf-8', newline='').read()
        # 이 쪽이 맡은 칸의 새 줄은 이 쪽 글에서 왔는지 본다(메뉴 밖의 글에서)
        old, new, proof = LINES[lang][cur]
        assert proof in text_of(h), f'{rel}: 근거 「{proof}」가 쪽 글에 없다'
        for i, (o, n, _) in enumerate(LINES[lang]):
            a, b = f'data-line="{html.escape(o, quote=True)}"', f'data-line="{html.escape(n, quote=True)}"'
            assert h.count(a) == 1, (rel, i, h.count(a))
            h = h.replace(a, b)
        # 아래 줄: 다음 칸(마지막 쪽은 「다시 처음」으로 첫 칸을 민다)
        o, n, _ = LINES[lang][(cur + 1) % len(PAGES)]
        a, b = f'<span class="t">{html.escape(o, quote=False)}</span>', f'<span class="t">{html.escape(n, quote=False)}</span>'
        assert h.count(a) == 1, (rel, 'lp-say', h.count(a))
        h = h.replace(a, b)
        for o, _, _ in LINES[lang]:
            assert html.escape(o, quote=True) not in h.split('<nav class="loop"')[1].split('</nav>')[0], (rel, '옛 줄이 메뉴에 남았다', o)
        os.makedirs(os.path.dirname(os.path.join(OUT, rel)), exist_ok=True)
        io.open(os.path.join(OUT, rel), 'w', encoding='utf-8', newline='').write(h)
        print('고침', rel)


# 메뉴 스크립트: 가장 긴 아래 줄의 높이를 미리 잡는다(11-30 검수 synkim-1130old). 원천 loop.js를 공개본의 줄끝 그대로 옮긴다
HERE = os.path.dirname(os.path.abspath(__file__))
rel = 'assets/v11/loop-20261127/loop.js'
live = io.open(os.path.join(SRC, rel), encoding='utf-8', newline='').read()
js = io.open(os.path.join(HERE, 'loop.js'), encoding='utf-8', newline='').read().replace('\r\n', '\n')
assert 'roomFor' in js
if '\r\n' in live:
    js = js.replace('\n', '\r\n')
os.makedirs(os.path.dirname(os.path.join(OUT, rel)), exist_ok=True)
io.open(os.path.join(OUT, rel), 'w', encoding='utf-8', newline='').write(js)
print('고침', rel)
