"""개인정보 처리방침의 광고 추적 문장을 좁힌다 — 2026-11-30.

  python -X utf8 처리방침고침_20261130.py <공개본 사본 폴더> <후보 폴더>

Clarity 공개(synk-policy 992ac31b)의 검수 synkim-1130clarity2에서 Opus 대체 검수가 P3로 짚었다.
같은 문단이 소개 쪽 18곳에 Clarity를 단다고 하고, 아래 Clarity 문단은 MUID 쿠키를 쓴다고 적는다.
Microsoft는 MUID를 광고에도 쓰는 식별값이라고 안내한다. 그래서 「광고 회사의 추적 스크립트는 설치하지 않았습니다」가
Clarity 설명과 엇갈려 읽힐 수 있다. 실제로 없는 것, 곧 광고 회사의 전환 추적 스크립트(광고 픽셀)로 뜻을 좁힌다.
같은 글은 짓기.py에도 맞춰 두었다.
"""
import os
import sys

sys.stdout.reconfigure(encoding='utf-8')
LIVE, OUT = sys.argv[1:3]
REL = 'privacy/index.html'

PAIRS = [
    ('회원 화면, 학습 앱, 신청서 쪽에는 설치하지 않았습니다. 광고 회사의 추적 스크립트는 설치하지 않았습니다.',
     '회원 화면, 학습 앱, 신청서 쪽에는 설치하지 않았습니다. 기업 소개 홈페이지에는 광고 회사의 전환 추적 스크립트(광고 픽셀)를 설치하지 않았습니다.'),
    ('It is not installed on member screens, learning apps or application forms. The company website has no advertising trackers.',
     'It is not installed on member screens, learning apps or application forms. The company website has no advertising pixels (conversion tracking scripts from advertising companies).'),
]

src = os.path.join(OUT, REL) if os.path.exists(os.path.join(OUT, REL)) else os.path.join(LIVE, REL)
with open(src, encoding='utf-8', newline='') as f:
    s = f.read()
for a, b in PAIRS:
    n = s.count(a)
    assert n == 1, f'{REL}: {a[:40]} {n}번'
    s = s.replace(a, b)
p = os.path.join(OUT, REL)
os.makedirs(os.path.dirname(p), exist_ok=True)
with open(p, 'w', encoding='utf-8', newline='') as f:
    f.write(s)
print(REL, len(PAIRS))
