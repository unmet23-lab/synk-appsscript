"""홈 맨 아래 묻는 자리 시안 네 판(11-30 유호님 「지금의 "무엇이든 물어보세요"는 사람들이 정말 잘 안누를것같아. 그냥 텍스트로 보이거든」 ·
「hello@synk.im 누르면 바뀌게하던지」).

쓰임: python -I 시안.py <라이브 폴더> <시안 폴더>
  라이브 폴더: index.html · en/index.html (지금 synk.im 홈을 받은 것)
  시안 폴더에 가/ · 나/ · 다/ · 라/를 쓴다. 그림 · 글꼴 · 스크립트는 라이브 주소를 그대로 부른다(미리 보기 서버가 synk.im에서 받아 준다).

가 「입력창」: 글자 한 줄이던 「무엇이든 물어보세요」를 AI 입력창(ChatGPT · Perplexity · apple.com 검색의 열린 모습)처럼 테두리 있는 큰 알약으로.
   안쪽에 무엇을 물을 수 있는지 한 줄과 보내기 단추. 누르면 묻기 창이 열리고 입력칸에 선다.
   hello@synk.im은 누르면 주소를 복사하고 그 자리 글이 「주소를 복사했어요」로 바뀐다(2.4초 뒤 돌아옴).
나 「입력창 + 젤리 오브제」: 가 위에, 묻기 창 안에만 있던 젤리 오브제 넷을 검은 카드로 꺼낸다. 하나를 누르면 그 사업 질문으로 묻기 창이 열리고 그 오브제가 제 일을 한다.
다 「가볍게」(유호님 「뭔가 깔끔한 느낌을 깨는것같기도하고」): 그림자 · 안내 글 · 복사 알약을 뺀다. 지금 글씨 그대로 얇은 테두리 알약에 보내기 단추만 붙이고,
   메일 주소 옆에는 회색 복사 표시만 둔다. 누르는 일은 가와 같다.
라 「가볍게 + 메일은 오른쪽」(유호님 「hello@synk.im 을 밑에 내소식,내홈 옆에 놓는게 더 미감상 좋지않을까?」): 다에서 메일 주소를
   오른쪽 바로 가기 줄 끝으로 옮긴다. 왼쪽에는 묻는 입력창 하나만 남는다. 누르면 「✓ 복사했어요」로 바뀌고, 단추 폭을 잡아 둬 옆 글이 밀리지 않는다.
"""
import re, shutil, sys
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8')
LIVE, DEST = Path(sys.argv[1]), Path(sys.argv[2])
T = {
    'ko': dict(ask='무엇이든 물어보세요', hint='유학 비용, AI 강의, 광고 제작…', copied='주소를 복사했어요', short='복사했어요', copy='복사',
               pick='어느 사업이 궁금하세요?', jl=('한국 유학', 'AI 강의', '광고', '회사'), mail='메일 주소 hello@synk.im, 누르면 복사'),
    'en': dict(ask='Ask us anything', hint='Studying in Korea, AI training, ad production…', copied='Address copied', short='Copied', copy='Copy',
               pick='Which part are you curious about?', jl=('Study in Korea', 'AI training', 'Advertising', 'Company'), mail='Email address hello@synk.im, press to copy'),
}
ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
COPY = '<svg class="ask-cp" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>'
CHECK = '<svg class="ask-ok" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

CSS = """
/* 홈 아래 묻는 자리 시안 */
.end{align-items:center}
.ask2{display:flex;flex-wrap:wrap;align-items:center;gap:14px 22px}
.ask-in{position:relative;display:flex;align-items:center;gap:14px;width:min(640px,100%);height:64px;padding:0 10px 0 26px;border:1px solid #d6d6da;border-radius:999px;background:#fff;color:#16161a;text-align:left;box-shadow:0 1px 2px rgba(0,0,0,.04),0 14px 34px rgba(0,0,0,.07);transition:border-color .2s,box-shadow .25s,transform .25s var(--ease)}
.ask-in:hover{border-color:#a8a8ae;box-shadow:0 1px 2px rgba(0,0,0,.05),0 18px 40px rgba(0,0,0,.11);transform:translateY(-1px)}
.ask-in:focus-visible{outline:2px solid #16161a;outline-offset:4px}
.ask-t{flex:none;font:700 18px/1 var(--sans);letter-spacing:-.02em}
.ask-h{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:400 16px/1 var(--sans);color:#8b8b91}
.ask-go{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;background:#16161a;color:#fff;transition:transform .2s var(--ease)}
.ask-in:hover .ask-go{transform:scale(1.06)}
.ask-mail{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;font:600 17px/1 var(--sans);color:#16161a;letter-spacing:-.01em}
.ask-mail .ask-mc{font:600 12px/1 var(--sans);color:#6f6f75;border:1px solid #d6d6da;border-radius:999px;padding:5px 9px;transition:background .2s,color .2s,border-color .2s}
.ask-mail:hover .ask-mc{background:#16161a;border-color:#16161a;color:#fff}
.ask-mail.done{color:#1f7a45}
.ask-mail.done .ask-mc{display:none}
.ask-mail .ask-ok{display:none}
.ask-mail.done .ask-ok{display:block}
.ask-mail.done .ask-cp{display:none}
.ask-mail:focus-visible{outline:2px solid #16161a;outline-offset:4px;border-radius:8px}
/* 다: 가볍게 */
.lite .ask2{gap:10px 30px}
.lite .ask-in{width:auto;max-width:100%;height:56px;gap:24px;padding:0 7px 0 26px;border:1px solid #dcdce0;background:none;box-shadow:none}
.lite .ask-in:hover{border-color:#16161a;box-shadow:none;transform:none}
.lite .ask-t{font:800 clamp(19px,1.7vw,25px)/1 var(--sans);letter-spacing:-.02em}
.lite .ask-h{display:none}
.lite .ask-go{width:42px;height:42px}
.lite .ask-in:hover .ask-go{transform:translateY(-2px)}
.lite .ask-mail{gap:8px;font:600 clamp(17px,1.4vw,21px)/1 var(--sans)}
.lite .ask-cp{color:#a1a1a6;transition:color .2s}
.lite .ask-mail:hover .ask-cp{color:#16161a}
@media (max-width:520px){.lite .ask-in{width:100%;justify-content:space-between;padding-left:22px}}
/* 라: 메일은 바로 가기 줄 끝 */
.end nav .ask-mail{font:inherit;letter-spacing:inherit;min-height:0;padding:8px 0;gap:7px;justify-content:center}
.end nav .ask-mail:hover{text-decoration:none}
.end nav .ask-cp{color:#a1a1a6;transition:color .2s}
.end nav .ask-mail:hover .ask-cp{color:#16161a}
/* 나: 젤리 오브제 카드 */
.jlh{width:min(720px,100%);margin-bottom:22px;padding:22px 0 10px;border-radius:18px;background:#000;color:#fff}
.jlh-k{padding:0 26px;font:500 13px/1.3 var(--sans);color:#9a9aa0}
.jlh-st{position:relative;margin-top:6px}
.jlh-o{position:absolute;z-index:4;border-radius:24px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.jlh-o:focus-visible{outline:2px solid #fff;outline-offset:4px}
.jlh-o .st-bn{position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap;font:500 14px/1 var(--sans);color:#b8b8be;transition:color .2s}
.jlh-o:hover .st-bn{color:#fff}
@media (max-width:900px){.ask-in{height:58px;padding-left:20px}.ask-t{font-size:17px}.ask-h{font-size:15px}.jlh{width:calc(100% + 0px)}}
@media (max-width:520px){.ask-h{display:none}.ask-in{justify-content:space-between}.jlh-o .st-bn{font-size:12px}}
"""
JS = """
(() => {
  const m = document.querySelector('.ask-mail'), live = document.querySelector('#ask2-live');
  if (m) m.addEventListener('click', async () => {
    const t = m.querySelector('.ask-mt');
    try { await navigator.clipboard.writeText('hello@synk.im'); if (!m.classList.contains('done')) m.style.minWidth = m.getBoundingClientRect().width + 'px'; t.textContent = m.dataset.ok; m.classList.add('done'); live.textContent = m.dataset.live || m.dataset.ok; }
    catch { location.href = 'mailto:hello@synk.im'; return; }
    clearTimeout(m._t); m._t = setTimeout(() => { t.textContent = m.dataset.mail; m.classList.remove('done'); m.style.minWidth = ''; }, 2400);
  });
  // 나: 오브제를 누르면 묻기 창을 열고 그 사업을 고른다(창 안 오브제가 제 일을 한다)
  const card = document.querySelector('.jlh');
  if (card) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const show = k => {
      card.querySelectorAll('.st-jl-col').forEach(c => c.classList.toggle('on', c.dataset.k === k));
      card.querySelectorAll('.st-jl-dim').forEach(d => d.classList.toggle('on', !!k && d.dataset.k !== k));
      const v = k && card.querySelector(`.st-jl-col[data-k="${k}"] video`);
      if (v && !calm) { if (v.preload === 'none') { v.preload = 'auto'; } v.currentTime = 0; v.play().catch(() => {}); }
    };
    card.querySelectorAll('.jlh-o').forEach(b => {
      if (fine) { b.addEventListener('pointerenter', () => show(b.dataset.k)); b.addEventListener('focus', () => show(b.dataset.k)); }
      b.addEventListener('click', () => {
        document.querySelector('.ask-in').click();
        const st = document.querySelector('[data-stage]');
        st.load().then(() => document.querySelector(`[data-stage] .st-jl-obj[data-k="${b.dataset.k}"]`)?.click());
      });
    });
    if (fine) card.querySelector('.jlh-st').addEventListener('pointerleave', () => show(null));
  }
})();
"""


def build(variant):
    d = DEST / variant
    if d.exists(): shutil.rmtree(d)
    (d / 'en').mkdir(parents=True)
    for lang, src, dst in (('ko', LIVE / 'index.html', d / 'index.html'), ('en', LIVE / 'en/index.html', d / 'en/index.html')):
        t, h = T[lang], src.read_text('utf8')
        old = re.search(r'<p class="ask"><button type="button" data-sheet="ask" aria-haspopup="dialog">[^<]*</button> <a href="mailto:hello@synk\.im">hello@synk\.im</a></p>', h)
        assert old, (variant, lang, '아래 묻는 줄')
        mail = (f'<button type="button" class="ask-mail" data-mail="hello@synk.im" data-ok="{t["short"] if variant == "라" else t["copied"]}" data-live="{t["copied"]}" aria-label="{t["mail"]}">'
                f'{CHECK}<span class="ask-mt">hello@synk.im</span>{COPY if variant in ("다", "라") else f'<span class="ask-mc" aria-hidden="true">{t["copy"]}</span>'}</button>')
        bar = (f'<div class="ask2"><button type="button" class="ask-in" data-sheet="ask" aria-haspopup="dialog"><span class="ask-t">{t["ask"]}</span>'
               f'<span class="ask-h" aria-hidden="true">{t["hint"]}</span><span class="ask-go" aria-hidden="true">{ARROW}</span></button>'
               f'{"" if variant == "라" else mail}<span id="ask2-live" class="vh" aria-live="polite"></span></div>')
        card = ''
        if variant == '나':
            art = re.search(r'(<div class="st-jl-art">.*?</div>)<button type="button" class="st-jl-obj"', h, re.S)
            assert art, '그림'
            objs = re.findall(r'<button type="button" class="st-jl-obj" data-k="(\w+)" aria-pressed="false" style="([^"]+)"><span class="st-bn" style="([^"]+)">', h)
            assert len(objs) == 4, '오브제 넷'
            btns = ''.join(f'<button type="button" class="jlh-o" data-k="{k}" style="{st}"><span class="st-bn" style="{lt}">{n}</span></button>'
                           for (k, st, lt), n in zip(objs, t['jl']))
            card = (f'<div class="jlh" role="group" aria-label="{t["pick"]}"><p class="jlh-k">{t["pick"]}</p><div class="jlh-st st-jl-stage">'
                    f'{art.group(1)}{btns}</div></div>')
        h = h.replace(old.group(0), f'<div class="ask-wrap{" lite" if variant in ("다", "라") else ""}">{card}{bar}</div>')
        if variant == '라':
            nav = re.search(r'(<section class="end">.*?<nav aria-label="[^"]*">.*?)(</nav>)', h, re.S)
            assert nav, '바로 가기 줄'
            h = h[:nav.start(2)] + mail + h[nav.start(2):]
        h = h.replace('</body>', f'<style>{CSS}</style><script>{JS}</script></body>')
        dst.write_text(h, 'utf8')
    print('지음', d)


for v in ('가', '나', '다', '라'):
    build(v)
