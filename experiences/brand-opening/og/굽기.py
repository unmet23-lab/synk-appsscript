# synk.im/world 링크 미리보기(og.html → synk-home-v2/public/assets/v13/og/world.jpg)를 굽고, home.html에 걸 ?v= 꼬리표를 찍는다.
# 쓰는 법: python -X utf8 experiences/brand-opening/og/굽기.py
# 이름과 한 줄은 world-strings.mjs(app.name, opening.concert.line의 한국어)에서 읽는다. 첫 화면 글이 바뀌면 다시 굽는다.
import hashlib, html, pathlib, re, shutil, subprocess, sys, tempfile

HERE = pathlib.Path(__file__).resolve().parent
REPO = HERE.parents[2]
OPENING = REPO / 'experiences/brand-opening'
OUT = REPO / 'experiences/synk-home-v2/public/assets/v13/og/world.jpg'
CHROME = next((p for p in [r'C:/Program Files/Google/Chrome/Application/chrome.exe', r'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'] if pathlib.Path(p).exists()), None)
if not CHROME:
    sys.exit('Chrome을 찾지 못해 미리보기를 굽지 못했다')

strings = (OPENING / 'world-strings.mjs').read_text(encoding='utf-8')
def ko(key):
    m = re.search(r"'" + re.escape(key) + r"':\{ko:'([^']+)'", strings)
    if not m:
        sys.exit(f'world-strings.mjs에서 {key}의 한국어를 찾지 못했다')
    return m.group(1)

page = (HERE / 'og.html').read_text(encoding='utf-8')
page = page.replace('{name}', html.escape(ko('app.name'))).replace('{line}', html.escape(ko('opening.concert.line')))

with tempfile.TemporaryDirectory(prefix='synk-world-og-') as tmp:
    tmp = pathlib.Path(tmp)
    for name in ['world-title-rivet-still.webp', 'world-title-noctin-still.webp', 'SUIT.woff2', 'InterTight.woff2']:
        shutil.copyfile(OPENING / 'assets' / name, tmp / name)
    shutil.copyfile(REPO / 'docs/디자인/브랜드로고_정본_20261209/svg/synk-master-white.svg', tmp / 'synk-master-white.svg')
    (tmp / 'og.html').write_text(page, encoding='utf-8')
    png = tmp / 'og.png'
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', f'--user-data-dir={tmp / "profile"}',
                    '--hide-scrollbars', '--virtual-time-budget=4000', '--window-size=1200,630', f'--screenshot={png}', (tmp / 'og.html').as_uri()],
                   check=True, capture_output=True)
    from PIL import Image
    im = Image.open(png).convert('RGB')
    assert im.size == (1200, 630), im.size
    im.save(OUT, 'JPEG', quality=86, optimize=True, progressive=True)

token = hashlib.sha256(OUT.read_bytes()).hexdigest()[:10]
print(f'구움: {OUT.relative_to(REPO).as_posix()} ({OUT.stat().st_size} bytes), 꼬리표 ?v={token}')
