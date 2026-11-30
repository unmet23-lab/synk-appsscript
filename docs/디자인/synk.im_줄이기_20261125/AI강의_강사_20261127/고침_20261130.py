"""synk.im AI 강의 쪽 강사 구역 셋째 판 — 2026-11-30.

  python -X utf8 고침_20261130.py <공개본 사본 폴더> <후보 폴더>

지금 공개본(또는 그 위에 지은 후보)의 ai/index.html · en/ai/index.html에 얹는다. 후보 폴더에 같은 파일이 있으면 그것을 고친다.
이미 얹힌 고침은 건너뛴다(첫 공개 synk-policy 992ac31b에는 양유호 줄만 실렸다).
- 양유호 카드의 채널 줄을 대표 채널 하나로 줄이고 인스타그램 synk.mn에 링크를 건다.
  유호님 11-30: 「여기는 대표채널에 synk.mn (인스타) 링크만 걸어줘」.
- 김재헌 카드의 채널 줄을 대표 채널 페이스북 Korea with Zeo로 바꾸고 링크를 건다.
  유호님 11-30: 「여기 채널에 대표채널 - korea with zeo (facebook) 링크를 걸어줘」, 주소는 그 뒤에 주셨다.
  주소를 열면 쪽 이름이 「Korea with Zeo」다.
- 양유호 카드 아래 링크 글 「창업자 소개 전체 보기」를 「회사 소개 전체 보기」로 바꾼다(영어 「See the full company profile」).
  유호님 11-30: 그 링크 캡처와 함께 「ai 강의에있는 단락인데 회사 소개 전체 보기로 바꿔줘」. 링크는 그대로 회사 쪽(/founder/)으로 간다.
- 쪽 끝의 SNS 줄(synkbrief 인스타그램 링크)을 뺀다. 그 줄을 쓰는 스크립트는 없고, 공용 detail.css의 .sns 꼴만 쓰이지 않고 남는다.
  유호님 11-30: 그 줄 캡처와 함께 「그리고 이거 링크 없애줘. synkbrief 링크인데 팔로워 0명이라 있을 필요가 없다」.
"""
import os
import sys

sys.stdout.reconfigure(encoding='utf-8')
LIVE, OUT = sys.argv[1:3]

LINK = '<a href="{}" target="_blank" rel="noopener">{}</a>'
IG = 'https://www.instagram.com/synk.mn/'
FB = 'https://www.facebook.com/profile.php?id=61596436391833'
STYLE_A = '.ask-note a{text-decoration:underline;text-underline-offset:3px}</style>'
STYLE_B = '.ask-note a,.cv dd a{text-decoration:underline;text-underline-offset:3px}</style>'
SNS = ('  <p class="sns" data-sns{}><span>SNS</span><a href="https://www.instagram.com/synkbrief/" target="_blank" '
       'rel="noopener" aria-label="SYNK SHIFT Instagram">Instagram</a></p>\n\n')

SWAP = {
    'ai/index.html': [
        ('<dt>채널</dt><dd>인스타그램 synk.mn · yuhobuilds</dd>',
         '<dt>대표 채널</dt><dd>' + LINK.format(IG, '인스타그램 synk.mn') + '</dd>'),
        (STYLE_A, STYLE_B),
        ('<dt>채널</dt><dd>유튜브 jeo 808</dd>',
         '<dt>대표 채널</dt><dd>' + LINK.format(FB, '페이스북 Korea with Zeo') + '</dd>'),
        ('<a class="text-link" href="/founder/">창업자 소개 전체 보기 <span',
         '<a class="text-link" href="/founder/">회사 소개 전체 보기 <span'),
        (SNS.format(''), ''),
    ],
    'en/ai/index.html': [
        ('<dt>Channels</dt><dd>Instagram synk.mn · yuhobuilds</dd>',
         '<dt>Main channel</dt><dd>' + LINK.format(IG, 'Instagram synk.mn') + '</dd>'),
        (STYLE_A, STYLE_B),
        ('<dt>Channel</dt><dd>YouTube jeo 808</dd>',
         '<dt>Main channel</dt><dd>' + LINK.format(FB, 'Facebook Korea with Zeo') + '</dd>'),
        ('<a class="text-link" href="/en/founder/">See the full founder profile <span',
         '<a class="text-link" href="/en/founder/">See the full company profile <span'),
        (SNS.format('=""'), ''),
    ],
}

for rel, pairs in SWAP.items():
    src = os.path.join(OUT, rel) if os.path.exists(os.path.join(OUT, rel)) else os.path.join(LIVE, rel)
    with open(src, encoding='utf-8', newline='') as f:
        s = f.read()
    done = 0
    for a, b in pairs:
        if a not in s and b == '':
            # 지우는 쌍: 지울 줄을 못 찾았으면 이미 지운 것인지 본다. 줄 꼴만 달라 못 찾은 것이면 멈춘다(검수 synkim-1130link-b FA1)
            assert 'instagram.com/synkbrief/' not in s and 'data-sns' not in s, f'{rel}: 지울 SNS 줄의 꼴이 달라 못 찾았다'
            continue
        if a not in s and s.count(b) == 1:
            continue
        n = s.count(a)
        assert n == 1, f'{rel}: {a} {n}번'
        s = s.replace(a, b)
        done += 1
    p = os.path.join(OUT, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)
    print(rel, '고침', done, '· 이미 됨', len(pairs) - done)
