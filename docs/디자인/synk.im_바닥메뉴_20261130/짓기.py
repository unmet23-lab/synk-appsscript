"""synk.im 상세 쪽 바닥 메뉴의 회사 쪽 이름을 「회사」로 맞춘다 — 2026-11-30.

  python -X utf8 짓기.py <공개본 사본 폴더> <후보 폴더>

유호님 11-30: AI 강의 쪽 카드 링크를 「회사 소개 전체 보기」로 바꾼 뒤, 같은 쪽 바닥 메뉴가 같은 /founder/를
아직 「창업자」로 부른다고 여쭈었더니 「회사로 맞춰」.
머리 메뉴와 홈 바닥 메뉴는 이미 「회사」 · 「Company」다. 상세 쪽 여덟(AI 강의 · 교실 · 모임 · 취업 · TOPIK 4급 관리 ·
광고 · 유학 · 회사 쪽)과 그 영어 쪽의 바닥 메뉴만 「창업자」 · 「Founder」였다.
- 공개본 위에 얹는 꼴이다. 이 쪽들의 원천 짓기도 공개본 위에 얹으므로 다음 짓기에도 남는다.
- 바꾼 뒤 남은 링크 검사는 글 전체가 「창업자」 · 「Founder」인 링크만 본다. 글을 <span>으로 감싼 카드 링크
  (교실 쪽 대표 강사 카드 「창업자 소개 보기」 · 「Founder profile」)는 바닥 메뉴 밖이라 바꾸지 않고 잡지도 않는다(검수 synkim-1130foot F1).
- 회사 쪽(founder/)은 창업자 짓기가 AI 강의 쪽의 바닥을 옮겨 오므로, 다시 지어도 「회사」가 된다.
"""
import os
import sys

sys.stdout.reconfigure(encoding='utf-8')
LIVE, OUT = sys.argv[1:3]
PAGES = ['ai', 'classroom', 'community', 'job', 'korean', 'studio', 'study-abroad', 'founder']

for name in PAGES:
    for lang in ('ko', 'en'):
        rel = (f'{name}/index.html' if lang == 'ko' else f'en/{name}/index.html')
        href = '/founder/' if lang == 'ko' else '/en/founder/'
        old, new = ('창업자', '회사') if lang == 'ko' else ('Founder', 'Company')
        src = os.path.join(OUT, rel) if os.path.exists(os.path.join(OUT, rel)) else os.path.join(LIVE, rel)
        with open(src, encoding='utf-8', newline='') as f:
            s = f.read()
        cur = ' aria-current="page"' if name == 'founder' else ''
        a = f'<a href="{href}"{cur}>{old}</a><a href="/privacy/">'
        b = f'<a href="{href}"{cur}>{new}</a><a href="/privacy/">'
        assert s.count(a) == 1, f'{rel}: 바닥 메뉴 「{old}」 {s.count(a)}번'
        s = s.replace(a, b)
        assert f'>{old}</a>' not in s, f'{rel}: 「{old}」 링크가 더 남았다'
        p = os.path.join(OUT, rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'w', encoding='utf-8', newline='') as f:
            f.write(s)
        print(rel, old, '→', new)
