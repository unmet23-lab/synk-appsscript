"""synk.im 유학 쪽 · TOPIK 4급 관리 쪽(한 · 영)의 공개 판을 짓는다 — 2026-11-28.

  python -X utf8 짓기.py <출력 폴더> <공개본 스냅샷 폴더>

<공개본 스냅샷 폴더>에는 지금 공개본의 네 쪽이 있어야 한다.
  study-abroad/index.html · en/study-abroad/index.html · korean/index.html · en/korean/index.html
스냅샷은 bare 사본에서 읽기만 해서 만든다.
  git --git-dir=<bare 사본> archive origin/main study-abroad korean en/study-abroad en/korean | tar -x -C <스냅샷 폴더>
출력: 위 네 쪽과 assets/yuhak-v1/…(fx.css, 사진, 공유 그림)
글과 CSS는 ../짓기.py(시안)와 같은 것을 쓴다. 스냅샷에서 바꾸는 곳은 첫 화면 글, 본문, 작은 글, 머리의 제목 · 설명 · 공유 그림,
윗줄 「한국어와 유학」 링크, 바닥 방문 집계 안내 줄뿐이다. 다섯 칸 메뉴와 방문 · 전환 집계 스크립트는 스냅샷 그대로다.
메뉴가 먼저 공개되면 새 스냅샷으로 다시 돌린다.
공유 그림은 `node 재기.mjs <출력 폴더> --og`로 찍어 이 폴더 og/에 두고 짓기를 한 번 더 돌리면 싣는다(없으면 스냅샷의 그림을 그대로 둔다).
"""
import hashlib
import html
import importlib.util
import os
import re
import shutil
import sys

sys.stdout.reconfigure(encoding='utf-8')
OUT, LIVE = sys.argv[1:3]
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.dirname(HERE)
A = os.path.join(OUT, 'assets', 'yuhak-v1')
WEB = '/assets/yuhak-v1/'

spec = importlib.util.spec_from_file_location('sian', os.path.join(SRC, '짓기.py'))
sian = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sian)


def rd(p):
    with open(p, encoding='utf-8', newline='') as f:
        return f.read()


def wr(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(s.replace('\r\n', '\n'))


def sha(p):
    with open(p, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()[:12]


def sub1(pat, rep, s):
    out, n = re.subn(pat, lambda m: rep, s, count=1, flags=re.S)
    assert n == 1, (pat, n)
    return out


os.makedirs(os.path.join(A, 'og'), exist_ok=True)
wr(os.path.join(A, 'fx.css'), sian.CSS.strip() + '\n')
used = set()


def asset(name):
    src = os.path.join(SRC, '시안', 'img', name) if not name.startswith('og/') else os.path.join(HERE, name)
    dst = os.path.join(A, name)
    if name != 'fx.css' and name not in used:
        shutil.copyfile(src, dst)
    used.add(name)
    return f'{WEB}{name}?v={sha(dst)}'


def frame(pg, d, kind):
    e = html.escape
    lead = d['lead']
    name = d.get('name')
    pg = sub1(r'<p class="hero-lead">.*?</p>', f'<p class="hero-lead">{lead}</p>', pg)
    rows = f'<section class="fx" data-tone="light">\n    {d["arms"]}\n    <ol>\n      ' + '\n      '.join(d['rows']) + '\n    </ol>\n  </section>\n\n  '
    if kind == 'study':
        pg = sub1(r'<div class="hero-go">.*?</div>', f'<div class="hero-go">{d["go"]}</div>', pg)
        pg = sub1(r'<section class="edge".*?(?=<div class="study-end">)', rows, pg)
        pg = sub1(r'<p class="fine">.*?</p>', f'<p class="fine">{d["fine"]}</p>', pg)
    else:
        # 큰 이름은 메뉴 판이 먼저 바꿨으면(줄바꿈 묶음 포함) 그대로 둔다
        if re.sub(r'<[^>]+>', '', re.search(r'<h1>(.*?)</h1>', pg, flags=re.S).group(1)).strip() != name:
            pg = sub1(r'<h1>.*?</h1>', f'<h1>{name}</h1>', pg)
        pg = sub1(r'data-title="[^"]*"', f'data-title="{name}"', pg)
        pg = sub1(r'<section class="edge".*?</section>\s*', rows, pg)
        m = re.search(r'<p class="fine">(.*?)</p>', pg, flags=re.S)
        pg = pg.replace(m.group(0), f'<p class="fine">{m.group(1)}{d["fine_add"]}</p>', 1)
    # 새 사진은 사이트 안 경로로
    pg = re.sub(r'(src|srcset)="img/([^"]+)"', lambda m: f'{m.group(1)}="{asset(m.group(2))}"', pg)
    # 머리: 제목 · 설명 · 공유 글
    pg = sub1(r'<title>.*?</title>', f'<title>{e(d["title"], False)}</title>', pg)
    pg = sub1(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{e(lead)}">', pg)
    pg = sub1(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{e(d["title"])}">', pg)
    pg = sub1(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{e(lead)}">', pg)
    if name:
        alt = re.search(r'<meta property="og:image:alt" content="([^"]*)">', pg)
        if name not in alt.group(1):
            assert d['old'] in alt.group(1), alt
            pg = pg.replace(alt.group(0), alt.group(0).replace(d['old'], name, 1), 1)
    og = f'og/{d["og"]}.jpg'
    if os.path.exists(os.path.join(HERE, og)):
        pg = sub1(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="https://synk.im{asset(og)}">', pg)
    else:
        print(f'[알림] 공유 그림 {og}가 없다 — 스냅샷의 그림을 그대로 둔다(재기.mjs --og로 찍고 다시 짓는다)')
    # 윗줄 「한국어와 유학」은 유학 쪽으로. 이미 바뀐 스냅샷이면 그대로다
    pg, n = re.subn(r'(<a data-g="road" href=")[^"]*"', lambda m: m.group(1) + d['navhref'] + '"', pg)
    assert n == 1, n
    # 바닥의 방문 집계 안내 줄은 뺀다. 집계 스크립트와 개인정보처리방침의 설명은 그대로다
    pg, n = re.subn(r'<span class="foot-note">.*?</a></span>', '', pg)
    assert n in (0, 1) and 'foot-note' not in pg, n
    assert len(re.findall(r'<script type="module" src="(?:/assets/v10/visit-count\.js|/social-conversion\.js)\?v=[0-9a-f]+"></script>', pg)) == 2
    assert '<base' not in pg
    css = f'<link rel="stylesheet" href="{WEB}fx.css?v={sha(os.path.join(A, "fx.css"))}">'
    pg = sub1(r'(?=<style id="synk-launch-offset">)', css + '\n', pg)
    return pg


for kind, pages in (('study', sian.STUDY), ('korean', sian.KOREAN)):
    for d in pages.values():
        wr(os.path.join(OUT, *d['src'].split('/')), frame(rd(os.path.join(LIVE, *d['src'].split('/'))), d, kind))
        print('지음', d['src'])
print('자산', ', '.join(sorted(used | {'fx.css'})))
