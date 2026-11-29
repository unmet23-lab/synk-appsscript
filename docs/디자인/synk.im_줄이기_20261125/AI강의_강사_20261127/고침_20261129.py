"""synk.im AI 강의 쪽 강사 구역 둘째 판 — 2026-11-29.

  python -X utf8 고침_20261129.py <공개본 사본 폴더> <후보 폴더>

첫 판(짓기.py, synk-policy 3f438fa9)이 올라간 지금 공개본의 ai/index.html · en/ai/index.html에 얹는다.
- 김재헌 채널 줄에 곳 이름을 붙인다. 유호님 11-29: jeo 808은 어느 곳 계정이냐는 물음에 「유튜브」.
- 영어 구역 꼬리표를 강사 둘에 맞춰 Instructors로(첫 판 검수 ai-teachers-20261128의 카본 A1 · Fable F1, 다음 판으로 넘긴 것).
"""
import os
import sys

sys.stdout.reconfigure(encoding='utf-8')
LIVE, OUT = sys.argv[1:3]

SWAP = {
    'ai/index.html': [
        ('<dt>채널</dt><dd>jeo 808</dd>', '<dt>채널</dt><dd>유튜브 jeo 808</dd>'),
    ],
    'en/ai/index.html': [
        ('<dt>Channel</dt><dd>jeo 808</dd>', '<dt>Channel</dt><dd>YouTube jeo 808</dd>'),
        ('<p class="tag">Teacher</p>', '<p class="tag">Instructors</p>'),
    ],
}

for rel, pairs in SWAP.items():
    with open(os.path.join(LIVE, rel), encoding='utf-8', newline='') as f:
        s = f.read()
    for a, b in pairs:
        n = s.count(a)
        assert n == 1, f'{rel}: {a} {n}번'
        s = s.replace(a, b)
    p = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)
    print(rel, len(pairs))
