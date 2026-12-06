"""synk.im AI 강의 쪽(/ai/) 본문 아래에 「함께 보면 좋은 곳」 연결 세 줄을 더한다 — 2026-12-07.

  python -X utf8 연결문_더하기.py <공개본 사본 폴더> <후보 폴더>

<공개본 사본 폴더>에는 지금 공개본의 ai/index.html이 있어야 한다. <후보 폴더>/ai/index.html로 쓴다.
더하는 곳은 「하는 일」 구역(의뢰 단추가 있는 따뜻한 칸) 아래, 맨 끝 「다음 광고」 문 위다. 솔리오 단락보다 아래이고 바닥보다 위다.
첫 화면(.hero-go: 제목 · 이끄는 글 · 「강의 의뢰하기」 · /shift/ai-one-task/ 링크)은 한 글자도 건드리지 않는다. 짓고 나서 첫 화면 앞부분이 바이트까지 같은지 확인한다.
멱등: 이미 더한 판을 넣으면 앞서 더한 칸과 꾸밈을 걷고 다시 더해, 몇 번 돌려도 같은 결과가 나온다.
"""
import html
import os
import re
import sys
from html.parser import HTMLParser

sys.stdout.reconfigure(encoding='utf-8')

# 연결 세 줄(유호님 12-07 BM 다리 지시). 화면 글은 읽는 사람이 얻는 것으로 쓴다.
DOORS = [
    ('/ai/manual/', '주간 실측 판결 매뉴얼', '책이 나온 뒤 매주 월요일 새로 열리는 실전 AI 매뉴얼을 지금 사전예약할 수 있어요.'),
    ('/shift/lectures/', 'AI 강의 과정 둘러보기', '학교, 기업, 개인처럼 듣는 분에 맞는 커리큘럼을 한눈에 볼 수 있어요.'),
    ('/studio/fit/', 'SYNK PULSE 광고 영상 무료 진단', '직접 만들기 벅찬 신제품 광고를 60초 무료 진단으로 먼저 가늠해 볼 수 있어요.'),
]
SECTION_ID = 'more-doors'
STYLE_ID = 'more-doors-style'
ANCHOR = '\n  <a class="next" href="/studio/">'

STYLE = (f'<style id="{STYLE_ID}">'
         '.more-doors .sec-head{margin-bottom:var(--g3)}'
         '.door-list{border-top:1px solid var(--hair)}'
         '.door-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 24px;padding:clamp(20px,2.2vw,30px) 0;border-bottom:1px solid var(--hair);color:var(--ink);text-decoration:none}'
         '.door-row b{font:var(--t-h4);letter-spacing:-.02em}'
         '.door-row span:not(.go){grid-column:1;font:var(--t-body);color:var(--cap)}'
         '.door-row .go{grid-column:2;grid-row:1/span 2;font:600 22px/1 var(--sans);transition:transform .2s var(--ease)}'
         '.door-row:hover .go{transform:translateX(4px)}'
         '.door-row:focus-visible{outline:2px solid var(--ink);outline-offset:4px;border-radius:4px}'
         '@media (prefers-reduced-motion:reduce){.door-row .go{transition:none}}'
         '</style>')


def section():
    rows = ''.join(
        f'<a class="door-row" href="{html.escape(href)}"><b>{html.escape(title)}</b><span>{html.escape(sub)}</span>'
        f'<span class="go" aria-hidden="true">→</span></a>'
        for href, title, sub in DOORS)
    return (f'\n  <section class="sec more-doors" id="{SECTION_ID}" aria-labelledby="{SECTION_ID}-title">\n'
            f'    <div class="sec-head"><p class="tag">함께 보면 좋은 곳</p><h2 id="{SECTION_ID}-title">강의와 함께<br>살펴보실 곳</h2></div>\n'
            f'    <nav class="door-list" aria-label="함께 보면 좋은 곳">{rows}</nav>\n'
            f'  </section>\n')


def rd(p):
    with open(p, encoding='utf-8', newline='') as f:
        return f.read()


def strip_old(s):
    """앞서 더한 칸과 꾸밈을 걷는다(멱등)."""
    s, n1 = re.subn(r'\n  <section class="sec more-doors" id="more-doors"[\s\S]*?</section>\n', '', s)
    s, n2 = re.subn(rf'<style id="{STYLE_ID}">[\s\S]*?</style>\n?', '', s)
    assert n1 == n2, f'앞서 더한 칸({n1})과 꾸밈({n2}) 수가 다릅니다'
    return s


def hero_part(s):
    """첫 화면의 .hero-go 줄(제목 · 이끄는 글 · 의뢰 단추 · ai-one-task 링크가 든 앞부분)."""
    m = re.search(r'<div class="hero-go">[\s\S]*?</div>', s)
    assert m, '.hero-go가 없습니다'
    return m.group(0)


class Check(HTMLParser):
    """여닫는 짝이 맞는지와 링크 목록."""
    VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack, self.errors, self.links, self.ids = [], [], [], []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'a' and a.get('href'):
            self.links.append(a['href'])
        if a.get('id'):
            self.ids.append(a['id'])
        if tag not in self.VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in self.VOID:
            return
        if not self.stack or self.stack[-1] != tag:
            # p는 닫는 태그를 빼도 되는 HTML 규칙이 있어 앞선 p가 남아 있으면 걷는다
            while self.stack and self.stack[-1] == 'p' and tag != 'p':
                self.stack.pop()
            if not self.stack or self.stack[-1] != tag:
                self.errors.append(f'</{tag}> 짝이 안 맞음(열린 것: {self.stack[-3:]})')
                return
        self.stack.pop()


def check(before, after):
    assert hero_part(before) == hero_part(after), '첫 화면(.hero-go)이 바뀌었습니다'
    # <head>에는 꾸밈 한 덩이만 더하고, <body>부터 첫 화면 구역 끝(.edge 앞)까지는 바이트까지 같다
    first = lambda t: t.split('</head>', 1)[1].split('<section class="edge"', 1)[0]
    assert first(after) == first(before), '첫 화면 구역이 바뀌었습니다'
    assert after.split('</head>', 1)[0] == before.split('</head>', 1)[0] + STYLE + '\n', '<head>에 꾸밈 말고 다른 것이 바뀌었습니다'
    assert after.count(f'id="{SECTION_ID}"') == 1 and after.count(f'id="{STYLE_ID}"') == 1
    assert after.index(f'id="{SECTION_ID}"') > after.index('id="solio"'), '솔리오 단락 아래여야 합니다'
    assert after.index(f'id="{SECTION_ID}"') < after.index('<footer'), '바닥 위여야 합니다'
    p = Check()
    p.feed(after)
    p.close()
    assert not p.errors, p.errors[:5]
    assert not p.stack, f'닫히지 않은 태그: {p.stack[-5:]}'
    for href, _, _ in DOORS:
        assert href in p.links, href
    assert '/shift/ai-one-task/' in p.links
    dup = {i for i in p.ids if p.ids.count(i) > 1}
    assert not dup, f'겹치는 id: {dup}'


def build(src):
    s = strip_old(src)
    assert s.count(ANCHOR) == 1, f'「다음 광고」 문 자리: {s.count(ANCHOR)}번'
    assert s.count('</head>') == 1
    out = s.replace(ANCHOR, section() + ANCHOR, 1)
    out = out.replace('</head>', STYLE + '\n</head>', 1)
    check(s, out)
    return out


def main():
    live, cand = sys.argv[1:3]
    src = rd(os.path.join(live, 'ai', 'index.html'))
    out = build(src)
    again = build(out)
    assert again == out, '두 번 돌린 결과가 다릅니다(멱등 아님)'
    dst = os.path.join(cand, 'ai', 'index.html')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, 'w', encoding='utf-8', newline='') as f:
        f.write(out)
    print(f'지음: {dst} — 연결 {len(DOORS)}줄, 첫 화면 그대로, 두 번 돌려도 같음')


if __name__ == '__main__':
    main()
