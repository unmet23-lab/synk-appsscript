"""찍은 그림의 맨 위와 맨 아래 띠의 색을 적고(edges.json), 앱이 정한 색과 나란히 놓고(tones.txt), 그림을 JPEG로 줄인다: python3 shrink.py <결과 폴더>. 색은 줄이기 전의 그림에서 잰다"""
import json, os, pathlib, re, subprocess, sys, unicodedata

try:
    from PIL import Image
except ImportError:  # 깃허브의 기계에는 없을 때가 있다. 막 넣은 것은 같은 실행에서 못 찾으니 처음부터 다시 부른다
    if os.environ.get('SHRINK_AGAIN'):
        sys.exit('그림 도구가 없어 그림을 그대로 둔다. 받은 뒤 이 PC에서 줄인다')
    subprocess.run([sys.executable, '-m', 'pip', 'install', '--quiet', '--break-system-packages', 'pillow'], check=False)
    os.environ['SHRINK_AGAIN'] = '1'
    os.execv(sys.executable, [sys.executable, *sys.argv])

out, edges = pathlib.Path(sys.argv[1]), {}
for f in sorted(out.glob('*.png')):
    try:
        im = Image.open(f).convert('RGB')
    except OSError:
        continue
    w, h = im.size
    pick = lambda y: '#%02x%02x%02x' % im.getpixel((round(w * .04), min(h - 1, y)))
    name = unicodedata.normalize('NFC', f.stem)  # iOS 27을 돌리는 맥은 한글 이름을 풀어쓴 꼴로 돌려준다
    edges[name] = {'size': [w, h], 'left': {str(p): pick(round(h * p / 1000)) for p in (1, 8, 20, 35, 50, 70, 90, 110, 500, 900, 930, 950, 970, 985, 999)}}
    im.thumbnail((1300, 1300)); im.save(out / f'{name}.jpg', quality=84); f.unlink()
(out / 'edges.json').write_text(json.dumps(edges, ensure_ascii=False, indent=1), encoding='utf-8')
# 앱이 정한 띠의 색(steps.mjs의 tone)과 찍힌 색. 위는 상태 줄과 그 아래(천분의 8, 50), 아래는 도구 줄(970, 999)
rows, hexed = [], lambda c: c if c.startswith('#') else '#%02x%02x%02x' % tuple(int(float(v)) for v in re.findall(r'[\d.]+', c)[:3])
for line in ((out / 'log.txt').read_text(encoding='utf-8').splitlines() if (out / 'log.txt').exists() else []):
    m = re.search(r'기록 띠 — (\{.*\})\s*$', line)
    if not m:
        continue
    b = json.loads(m[1]); left = edges.get(b['그림'], {}).get('left'); ends = {side: hexed(color) for _, side, _, color in b['띠']}
    if left:
        rows.append(f"{b['그림']}\t정한 색 위 {ends.get('위', '-')} 아래 {ends.get('아래', '-')} theme {b['막대색']}\t찍힌 색 위 {left['8']} {left['50']} 아래 {left['970']} {left['999']}")
(out / 'tones.txt').write_text('\n'.join(rows) + '\n', encoding='utf-8')
