"""검정 무대 묻기 창에 젤리 오브제 사업 고르기를 얹은 시안을 짓는다(11-30 유호님 「오브제로 유학,강의,광고,회사를
만지고싶은 젤리 느낌으로」).

쓰임: python -I 시안.py <홈 출력 폴더> <다듬은 폴더> <시안 폴더>
  홈 출력 폴더: 공개빌드/짓기.py가 지은 out(index.html · en/index.html · assets/v12/…)
  다듬은 폴더: 다듬기.py가 낸 base.webp · <사업>.mp4 · <사업>.webp · 판.json
  시안 폴더에 홈 사본을 쓴다.

영상은 그 오브제가 움직이는 자리만큼이고 바탕 그림 위 같은 자리에 겹친다(새로 켜지는 것이 위, 꺼지며 사라지는 것이 아래).
움직임은 누를 때만 있다. 오브제를 누르면 그 사업의 질문으로 바뀌고, 그 오브제가 출렁이며 속에서 빛이 차오르고 제 일을 한다(2.8초, 끝 모습에서 멈춤).
나머지 셋은 어둡게 물러난다. 고른 오브제를 다시 누르면 처음부터 한 번 더 한다. 「전체」를 누르면 넷이 모두 원래대로 돌아온다.
움직임 줄이기를 켠 화면에서는 움직임 없이 끝 모습만 보인다.
"""
import json, shutil, sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
OUT, ART, DEST = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
P = json.loads((ART / '판.json').read_text('utf8'))
KS = ['study', 'ai', 'ads', 'company']
NAME = {'ko': ['한국 유학', 'AI 강의', '광고', '회사'], 'en': ['Study', 'AI training', 'Advertising', 'Company']}
ALL = {'ko': '전체', 'en': 'All'}
W, H = P['w'], P['h']

CSS = """
/* 젤리 오브제 사업 고르기 시안 */
.st-pick{grid-template-columns:minmax(0,1fr) min(38vw,540px);grid-template-areas:"t t" "m b" "m s"}
.st-side>.st-k,.st-scopes{display:none}
.st-jl{grid-area:b;position:relative;width:100%;margin:3vh 0 0;padding:30px 0 34px}
.st-jl-stage{position:relative;-webkit-mask:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);mask:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)}
.st-jl-base{display:block;width:100%;height:auto}
.st-jl-col{position:absolute;top:0;bottom:0;z-index:1;pointer-events:none;opacity:0;transition:opacity .3s}
.st-jl-col.on{z-index:2;opacity:1;transition:none}
.st-jl-col video,.st-jl-col img{position:absolute;inset:0;width:100%;height:100%}
.st-jl-col img{display:none}
.st-jl-dim{position:absolute;z-index:3;pointer-events:none;border-radius:40px;background:#000;filter:blur(14px);opacity:0;transition:opacity .45s}
.st-jl-dim.on{opacity:.58}
.st-jl-obj{z-index:4}
.st-jl-obj{position:absolute;border-radius:24px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.st-jl-obj:focus-visible{outline:2px solid #fff;outline-offset:4px}
.st-bn{position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap;font:500 14px/1 var(--sans);color:var(--g3);transition:color .2s}
.st-jl-obj:hover .st-bn,.st-jl-obj[aria-pressed="true"] .st-bn{color:#fff}
.st-jl-obj[aria-pressed="true"] .st-bn::before{content:"";position:absolute;left:-10px;top:50%;width:2px;height:12px;margin-top:-6px;border-radius:2px;background:#f96859}
.st-ball{position:absolute;right:0;top:0;font:500 13px/1 var(--sans);color:var(--g3);padding:6px 0}
.st-ball[aria-pressed="true"]{color:#fff}
@media (prefers-reduced-motion:reduce){.st-jl-col video{display:none}.st-jl-col img{display:block}}
@media (max-width:820px){
  .st-pick{grid-template-columns:minmax(0,1fr);grid-template-areas:"t" "b" "m" "x"}
  .st-jl{width:calc(100% + 44px);margin:4px -22px 0;padding:26px 0 30px}
  .st-bn{font-size:12px}
  .st-ball{right:22px}
  .st-jl-obj[aria-pressed="true"] .st-bn::before{left:-8px}
}
"""
JS = """
(() => {
  const objs = [...document.querySelectorAll('.st-jl-obj')], all = document.querySelector('.st-ball');
  const cols = Object.fromEntries([...document.querySelectorAll('.st-jl-col')].map(c => [c.dataset.k, c]));
  const dims = Object.fromEntries([...document.querySelectorAll('.st-jl-dim')].map(c => [c.dataset.k, c]));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = 'all';
  const wobble = k => { const v = cols[k].querySelector('video'); if (still.matches) return; v.currentTime = 0; v.play().catch(() => {}); };
  const sync = () => {
    const k = document.querySelector('.st-sc[aria-pressed="true"]')?.dataset.k || 'all';
    objs.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
    all.setAttribute('aria-pressed', String(k === 'all'));
    if (k === shown) return;
    for (const c of Object.keys(cols)) { cols[c].classList.toggle('on', c === k); dims[c].classList.toggle('on', k !== 'all' && c !== k); }
    if (k !== 'all') wobble(k);
    shown = k;
  };
  const pick = k => { document.querySelector(`.st-sc[data-k="${k}"]`)?.click(); sync(); };
  objs.forEach(b => b.addEventListener('click', () => b.dataset.k === shown ? wobble(b.dataset.k) : pick(b.dataset.k)));
  all.addEventListener('click', () => pick('all'));
  new MutationObserver(sync).observe(document.querySelector('.st-scopes'), { attributes: true, childList: true, subtree: true });
  sync();
})();
"""

# 이 시안은 젤리 띠를 넣기 전 홈(글 목록 사업 고르기 .st-scopes가 있는 판)에만 얹는다. 11-30부터 짓기.py가 젤리 띠를 직접 넣으므로
# 그 뒤에 지은 홈을 주면 띠가 두 번 들어가고 .st-scopes가 없어 멈춘다 — 그런 홈은 받지 않는다
for rel in ('index.html', 'en/index.html'):
    if 'class="st-jl"' in (OUT / rel).read_text('utf8') or 'class="st-scopes"' not in (OUT / rel).read_text('utf8'):
        sys.exit(f'{OUT / rel}: 이미 젤리 띠가 든 홈이다. 시안.py는 젤리 띠를 넣기 전 판에만 쓴다(지금 홈은 공개빌드/짓기.py가 직접 짓는다).')
if DEST.exists():
    shutil.rmtree(DEST)
shutil.copytree(OUT, DEST)
J = DEST / 'assets/v12/jelly'
J.mkdir(parents=True, exist_ok=True)
for p in ART.iterdir():
    if p.suffix in ('.webp', '.mp4'):
        shutil.copyfile(p, J / p.name)

pct = lambda v, t: f'{v / t * 100:.3f}%'
label_y = max(r[3] for r in P['obj'].values()) + 0.035 * H   # 이름은 한 줄에 맞춘다(오브제 아래끝 가운데 가장 낮은 곳 밑)
for lang, page in (('ko', DEST / 'index.html'), ('en', DEST / 'en/index.html')):
    h = page.read_text('utf8')
    parts = [f'<img class="st-jl-base" src="/assets/v12/jelly/base.webp" alt="" width="{W}" height="{H}">']
    for k in KS:
        ox0, oy0, ox1, oy1 = P['obj'][k]
        r0, r1 = P['clip'][k]; rw = r1 - r0; a, b, c, d = P['mask'][k]
        mk = f'linear-gradient(90deg,transparent {pct(a, rw)},#000 {pct(b, rw)},#000 {pct(c, rw)},transparent {pct(d, rw)})'
        parts.append(f'<div class="st-jl-col" data-k="{k}" style="left:{pct(r0, W)};width:{pct(rw, W)};-webkit-mask:{mk};mask:{mk}"><video src="/assets/v12/jelly/{k}.mp4" muted playsinline preload="auto"></video>'
                     f'<img src="/assets/v12/jelly/{k}.webp" alt=""></div>')
        g = 6
        parts.append(f'<i class="st-jl-dim" data-k="{k}" style="left:{pct(ox0 - g, W)};top:{pct(oy0 - g, H)};width:{pct(ox1 - ox0 + 2 * g, W)};height:{pct(oy1 - oy0 + 2 * g, H)}"></i>')
    for k, n in zip(KS, NAME[lang]):
        ox0, oy0, ox1, oy1 = P['obj'][k]
        pad = 0.012 * W
        bx0, by0, bx1, by1 = ox0 - pad, oy0 - pad, ox1 + pad, oy1 + pad
        lt = (label_y - by0) / (by1 - by0) * 100
        parts.append(f'<button type="button" class="st-jl-obj" data-k="{k}" aria-pressed="false" style="left:{pct(bx0, W)};top:{pct(by0, H)};'
                     f'width:{pct(bx1 - bx0, W)};height:{pct(by1 - by0, H)}"><span class="st-bn" style="top:{lt:.2f}%">{n}</span></button>')
    shelf = (f'<div class="st-jl"><div class="st-jl-stage">' + ''.join(parts) + '</div>'
             f'<button type="button" class="st-ball" aria-pressed="true">{ALL[lang]}</button></div>')
    a = '</p></div>\n        <div class="st-main">'
    assert h.count(a) == 1, (page, h.count(a))
    h = h.replace(a, '</p></div>\n        ' + shelf + '\n        <div class="st-main">')
    h = h.replace('</body>', f'<style>{CSS}</style><script>{JS}</script></body>')
    page.write_text(h, 'utf8')
print('지음', DEST)
