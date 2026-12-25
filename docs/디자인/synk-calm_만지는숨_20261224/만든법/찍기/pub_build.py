# 눌러 보는 시안을 비공개 링크에 올릴 폴더로 짓는다: python -X utf8 pub_build.py <시안 폴더> <W 저장소 뿌리> <나갈 폴더>
import sys, os, re, shutil, json
src, repo, out = sys.argv[1:4]
if os.path.isdir(out): shutil.rmtree(out)
os.makedirs(out)
SKIP = {'noya/try.html', 'noya/purr.mjs'}
TEXT = {'.html', '.css', '.js', '.mjs', '.json'}
brand = os.path.join(repo, 'experiences/synk-calm/assets/brand'); fonts = os.path.join(repo, 'experiences/synk-calm/assets/fonts')
dark = os.path.join(repo, 'docs/디자인/synk.im_두줄기_리디자인_20261208/시안/img/synk-master-dark.svg')
for d, _, names in os.walk(src):
    rel = os.path.relpath(d, src).replace('\\', '/')
    if rel.split('/')[0] in ('velvet',): continue
    for n in names:
        r = n if rel == '.' else rel + '/' + n
        if r in SKIP: continue
        ext = os.path.splitext(n)[1].lower(); to = os.path.join(out, r)
        if ext == '.mjs': to = to[:-4] + '.js'
        os.makedirs(os.path.dirname(to), exist_ok=True)
        if ext not in TEXT: shutil.copyfile(os.path.join(d, n), to); continue
        t = open(os.path.join(d, n), encoding='utf-8').read(); up = '' if '/' not in r else '../'
        t = t.replace('../../../../../experiences/synk-calm/assets/fonts/', 'fonts/')
        t = re.sub(r'(?:\.\./)+experiences/synk-calm/assets/brand/', up + 'lib/brand/', t)
        t = re.sub(r'(?:\.\./)+synk\.im_두줄기_리디자인_20261208/시안/img/', up + 'lib/brand/', t)
        if ext in ('.html', '.js', '.mjs'): t = re.sub(r'\.mjs\b', '.js', t)
        open(to, 'w', encoding='utf-8', newline='\n').write(t)
os.makedirs(out + '/lib/fonts', exist_ok=True); os.makedirs(out + '/lib/brand', exist_ok=True)
for f in ('SUIT-Variable.woff2', 'InterTight-Variable.woff2'): shutil.copyfile(os.path.join(fonts, f), f'{out}/lib/fonts/{f}')
for f in ('favicon.svg', 'synk-master-white.svg'): shutil.copyfile(os.path.join(brand, f), f'{out}/lib/brand/{f}')
shutil.copyfile(dark, f'{out}/lib/brand/synk-master-dark.svg')
files = []; total = 0
for d, _, names in os.walk(out):
    for n in names:
        p = os.path.join(d, n); r = os.path.relpath(p, out).replace('\\', '/'); s = os.path.getsize(p); total += s; files.append((r, s, p))
# 남은 바깥 길, 끊긴 길이 없는지 본다
bad = []
have = {r for r, _, _ in files}
for r, _, p in files:
    if os.path.splitext(r)[1] not in TEXT: continue
    t = open(p, encoding='utf-8').read()
    if 'experiences/' in t or '.mjs' in t or '127.0.0.1' in t or '두줄기' in t: bad.append(('바깥 길', r))
    base = os.path.dirname(r)
    for m in re.finditer(r"""(?:src|href)="([^"#:]+)"|from '(\.[^']+)'|url\('?([^)'$]+)'?\)""", t):
        q = next(x for x in m.groups() if x)
        if q.startswith('data:') or '${' in q: continue
        k = os.path.normpath(os.path.join(base, q)).replace('\\', '/')
        if k not in have: bad.append(('없는 파일', r, q))
files.sort(); json.dump([{'as': r, 'path': p.replace('\\', '/')} for r, _, p in files], open(out + '.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('파일', len(files), '모두 %.2f MB' % (total / 1e6)); print('큰 것', [(r, round(s / 1e3)) for r, s, _ in sorted(files, key=lambda x: -x[1])[:10]]); print('흠', bad or '없음')
