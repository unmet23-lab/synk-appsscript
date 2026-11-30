"""synk.im AI 강의 쪽 강사 구역 셋째 판 — 2026-11-30.

  python -X utf8 고침_20261130.py <공개본 사본 폴더> <후보 폴더>

지금 공개본(또는 그 위에 지은 후보)의 ai/index.html · en/ai/index.html에 얹는다. 후보 폴더에 같은 파일이 있으면 그것을 고친다.
- 양유호 카드의 채널 줄을 대표 채널 하나로 줄이고 인스타그램 synk.mn에 링크를 건다.
  유호님 11-30: 「여기는 대표채널에 synk.mn (인스타) 링크만 걸어줘」.
- 김재헌 카드는 아직 그대로다. 유호님 11-30 「대표채널 - korea with zeo (facebook) 링크를 걸어줘」는
  페이스북 주소를 받으면 이 파일에 더한다(로그인 없이는 그 쪽 주소를 확인할 수 없다).
"""
import os
import sys

sys.stdout.reconfigure(encoding='utf-8')
LIVE, OUT = sys.argv[1:3]

IG = '<a href="https://www.instagram.com/synk.mn/" target="_blank" rel="noopener">{}</a>'
STYLE_A = '.ask-note a{text-decoration:underline;text-underline-offset:3px}</style>'
STYLE_B = '.ask-note a,.cv dd a{text-decoration:underline;text-underline-offset:3px}</style>'

SWAP = {
    'ai/index.html': [
        ('<dt>채널</dt><dd>인스타그램 synk.mn · yuhobuilds</dd>',
         '<dt>대표 채널</dt><dd>' + IG.format('인스타그램 synk.mn') + '</dd>'),
        (STYLE_A, STYLE_B),
    ],
    'en/ai/index.html': [
        ('<dt>Channels</dt><dd>Instagram synk.mn · yuhobuilds</dd>',
         '<dt>Main channel</dt><dd>' + IG.format('Instagram synk.mn') + '</dd>'),
        (STYLE_A, STYLE_B),
    ],
}

for rel, pairs in SWAP.items():
    src = os.path.join(OUT, rel) if os.path.exists(os.path.join(OUT, rel)) else os.path.join(LIVE, rel)
    with open(src, encoding='utf-8', newline='') as f:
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
