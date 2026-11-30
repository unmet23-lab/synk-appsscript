"""synk.im 상세 쪽에서 회사 쪽(/founder/)으로 가는 링크 이름을 「회사」로 맞춘다 — 2026-11-30 ~ 12-01.

  python -X utf8 짓기.py <공개본 사본 폴더> <후보 폴더>

공개본 위에 얹는 꼴이다. 이 쪽들의 원천 짓기도 공개본 위에 얹으므로 다음 짓기에도 남는다.
이미 얹힌 고침은 건너뛴다. 바꿀 꼴도 바뀐 꼴도 없으면 멈춘다.

첫째 판(synk-policy 361ac39a) · 바닥 메뉴
  유호님 11-30: AI 강의 쪽 카드 링크를 「회사 소개 전체 보기」로 바꾼 뒤, 같은 쪽 바닥 메뉴가 같은 /founder/를
  아직 「창업자」로 부른다고 여쭈었더니 「회사로 맞춰」.
  머리 메뉴와 홈 바닥 메뉴는 이미 「회사」 · 「Company」다. 상세 쪽 여덟(AI 강의 · 교실 · 모임 · 취업 · TOPIK 4급 관리 ·
  광고 · 유학 · 회사 쪽)과 그 영어 쪽의 바닥 메뉴 「창업자」 · 「Founder」를 「회사」 · 「Company」로 바꿨다.
  회사 쪽(founder/)은 창업자 짓기가 AI 강의 쪽의 바닥을 옮겨 오므로, 다시 지어도 「회사」가 된다.

둘째 판 · 교실 쪽 대표 강사 카드 링크
  첫째 판 검수(synkim-1130foot F1)가 교실 쪽 대표 강사 카드 링크 「창업자 소개 보기」 · 「Founder profile」을 짚었다.
  그 링크도 바꿀지 여쭈었더니 유호님 11-30: 「회사로 바꿔」. 「회사 소개 보기」 · 「Company profile」로 바꾼다.
  링크 주소는 그대로 /founder/ · /en/founder/다.

끝에서 쪽마다 /founder/로 가는 모든 링크의 글을 읽어, 「창업자」나 「Founder」가 든 링크가 남았으면 멈춘다.
"""
import os
import re
import sys

sys.stdout.reconfigure(encoding='utf-8')
LIVE, OUT = sys.argv[1:3]
PAGES = ['ai', 'classroom', 'community', 'job', 'korean', 'studio', 'study-abroad', 'founder']


def swaps(name, lang):
    href = '/founder/' if lang == 'ko' else '/en/founder/'
    old, new = ('창업자', '회사') if lang == 'ko' else ('Founder', 'Company')
    cur = ' aria-current="page"' if name == 'founder' else ''
    out = [(f'<a href="{href}"{cur}>{old}</a><a href="/privacy/">', f'<a href="{href}"{cur}>{new}</a><a href="/privacy/">')]
    if name == 'classroom':
        card_old, card_new = ('창업자 소개 보기', '회사 소개 보기') if lang == 'ko' else ('Founder profile', 'Company profile')
        out.append((f'<a class="hc-bot" href="{href}"><span>{card_old}</span>', f'<a class="hc-bot" href="{href}"><span>{card_new}</span>'))
    return out


for name in PAGES:
    for lang in ('ko', 'en'):
        rel = f'{name}/index.html' if lang == 'ko' else f'en/{name}/index.html'
        src = os.path.join(OUT, rel) if os.path.exists(os.path.join(OUT, rel)) else os.path.join(LIVE, rel)
        with open(src, encoding='utf-8', newline='') as f:
            s = f.read()
        done = 0
        for a, b in swaps(name, lang):
            if a not in s and s.count(b) == 1:
                continue
            assert s.count(a) == 1, f'{rel}: {a[:60]} {s.count(a)}번'
            s = s.replace(a, b)
            done += 1
        # 회사 쪽으로 가는 링크를 넓게 잡는다: /founder/ · /en/founder/ · 그 뒤 # 조각 · https://synk.im 앞붙임까지.
        # 영어는 대소문자를 가리지 않는다(검수 synkim-1201card 카본 A1 · Opus 대체 F1)
        word = '창업자' if lang == 'ko' else 'founder'
        for m in re.finditer(r'<a\b[^>]*href="(?:https://synk\.im)?/(?:en/)?founder/[^"]*"[^>]*>(.*?)</a>', s, re.S):
            text = re.sub(r'<[^>]+>', '', m.group(1))
            assert word not in text.lower(), f'{rel}: 회사 쪽 링크 「{text.strip()}」에 「{word}」가 남았다'
        p = os.path.join(OUT, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8', newline='') as f:
            f.write(s)
        print(rel, '고침', done)
