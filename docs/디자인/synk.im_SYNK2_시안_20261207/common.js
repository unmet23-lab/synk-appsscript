/* SYNK 2.0 시안 공통(2026-12-07): 창 셋(묻기 · 새 소식 · 솔리오 받기), 서울 시계, 젤리 전환 줄, 영상 쉬기, 큰 synk.
   창 안 문구는 공개 정본 사실(SYNK 2.0 두 사업 줄기)과 v12 홈 문구만 쓴다. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  /* ---------- 창 ---------- */
  const PLATFORM = '0.5.39';
  const REL = `https://github.com/unmet23-lab/synk-policy/releases/download/platform-preview-${PLATFORM}/SYNK-Platform-Preview-${PLATFORM}-Signal-`;
  const FAQ = [
    { k: ['회사', 'synk', '법인', '구조'], q: 'SYNK는 어떤 회사입니까?',
      a: 'SYNK 엔터테인먼트 5개 부서와 기술 조직 SYNK SHIFT가 하나의 법인 아래 움직입니다.',
      l: [['회사', '/founder/']] },
    { k: ['엔터', '아티스트', '콘텐츠', '아카데미', '라이프', '마케팅', '부서'], q: 'SYNK 엔터테인먼트는 무엇을 합니까?',
      a: '사람 마음을 움직이는 콘텐츠·교육·유학·마케팅을 만듭니다. 아티스트 · 콘텐츠 · 아카데미 · 라이프 · 마케팅, 5개 부서입니다.',
      l: [['광고·콘텐츠 작업', '/studio/'], ['AI 강의', '/ai/'], ['유학', '/study-abroad/']] },
    { k: ['shift', '시프트', '솔리오', '모티프', '숏폼', '도구'], q: 'SYNK SHIFT는 무엇을 합니까?',
      a: '혼자서도 회사를 돌리는 AI 업무 도구를 설계합니다. 솔리오 · 솔리오 치프, SYNK 모티프, 가게 마스코트 숏폼 자동 제작이 3개 핵심 축입니다.',
      l: [['솔리오 받기', '#platform'], ['실전 AI 매뉴얼 웹북', '/ai/manual/']] },
    { k: ['진단', '도입', '사업', '시작', '사장'], q: '사업에 AI를 들이려면 어디서 시작합니까?',
      a: '60초 통합 진단에서 시작합니다. 네 가지 질문에 답하면 배울지, 직접 돌릴지, 맡길지 기준과 실물 준비서 1장이 나옵니다.',
      l: [['60초 통합 진단', '/diagnosis/']] },
    { k: ['유학', '한국어', '비용', '자격', '비자', '취업'], q: '한국 유학은 무엇부터 확인합니까?',
      a: '60초 유학 자격·비용 확인에서 첫해 비용과 지원 자격을 먼저 봅니다. 실사 VR 일터 체험으로 한국의 하루도 미리 볼 수 있습니다.',
      l: [['60초 유학 자격·비용 확인', '/study-abroad/check/'], ['실사 VR 체험', '/path/workday/'], ['한국어', '/korean/']] },
  ];
  const NEWS = [
    ['2026.12.07', 'SYNK 2.0 — SYNK 엔터테인먼트 5개 부서와 SYNK SHIFT', '/founder/'],
    ['2026.12.07', '60초 통합 진단', '/diagnosis/'],
    ['2026.12.07', '내 가게 60초 광고 진단', '/studio/fit/'],
  ];
  const x = '<p class="x"><button type="button" data-close aria-label="닫기"></button></p>';
  const HTML = `
<dialog class="sheet" id="sheet-ask" aria-labelledby="ask-t">${x}<div class="in">
  <p class="kick">synk</p><h2 id="ask-t">무엇이든 물어보세요</h2>
  <p class="lead">공개된 내용은 여기서 바로 답합니다. 상담과 제안은 메일로 받습니다.</p>
  <ul class="rows" id="ask-qs">${FAQ.map((f, i) => `<li><button type="button" data-q="${i}"><span>${esc(f.q)}</span><span class="arr" aria-hidden="true"></span></button></li>`).join('')}</ul>
  <div class="ask-a" id="ask-a" aria-live="polite" hidden></div>
  <form class="ask-f" id="ask-f" autocomplete="off"><label class="vh" for="ask-in">질문</label><input id="ask-in" type="text" maxlength="200" enterkeyhint="send" placeholder="예: 솔리오는 어떻게 받습니까?"><button type="submit" disabled>묻기</button></form>
  <p class="more"><a href="mailto:hello@synk.im">hello@synk.im <span class="arr" aria-hidden="true"></span></a><a href="/privacy/">문의할 때의 개인정보 처리 <span class="arr" aria-hidden="true"></span></a></p>
  <p class="note">대화는 저장하지 않습니다. 개인정보는 적지 마십시오.</p>
</div></dialog>
<dialog class="sheet" id="sheet-now" aria-labelledby="now-t">${x}<div class="in">
  <p class="kick">synk</p><h2 id="now-t">새 소식</h2>
  <ul class="rows">${NEWS.map((n) => `<li><a href="${n[2]}"><span>${esc(n[1])}</span><small>${n[0]}</small></a></li>`).join('')}</ul>
</div></dialog>
<dialog class="sheet" id="sheet-solio" aria-labelledby="pf-t">${x}<div class="in" id="platform-get">
  <p class="kick">SYNK SHIFT · 솔리오</p><h2 id="pf-t">SYNK ID 하나로 전부 씁니다</h2>
  <p class="lead">혼자 일하는 사람의 AI 업무 앱 솔리오와 한국어 연습이 이 앱에 들어 있습니다. 미리보기판입니다(Windows 64비트 · macOS 13 이상).</p>
  <ul class="rows">
    <li><a href="${REL}win-x64.exe"><span>Windows용 다운로드</span><small>Preview ${PLATFORM} ↓</small></a></li>
    <li><a href="${REL}mac-arm64.dmg"><span>Mac용 · Apple Silicon</span><small>Preview ${PLATFORM} ↓</small></a></li>
    <li><a href="${REL}mac-x64.dmg"><span>Mac용 · Intel</span><small>Preview ${PLATFORM} ↓</small></a></li>
  </ul>
  <p class="more"><a href="/account/platform.html#home">웹에서 열기 <span class="arr" aria-hidden="true"></span></a><a href="/ai/manual/">SYNK 모티프 <span class="arr" aria-hidden="true"></span></a></p>
</div></dialog>`;
  document.body.insertAdjacentHTML('beforeend', HTML);

  const SHEET = { ask: ['ask', 'contact', 'questions'], now: ['now', 'news'], solio: ['platform', 'platform-get', 'solio'] };
  const sheetOf = (id) => Object.keys(SHEET).find((k) => SHEET[k].includes(id));
  let back = null;
  function open(k, from) {
    const d = $('#sheet-' + k);
    if (!d || d.open) return;
    $$('dialog.sheet[open]').forEach((o) => o.close());
    back = from || document.activeElement;
    d.showModal();
  }
  $$('dialog.sheet').forEach((d) => {
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
    d.addEventListener('close', () => {
      if (sheetOf(location.hash.slice(1))) history.replaceState(null, '', location.pathname + location.search);
      back?.focus?.({ preventScroll: true });
    });
  });
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-open]');
    if (t) { e.preventDefault(); open(t.dataset.open, t); return; }
    const a = e.target.closest('a[href^="#"]');
    const k = a && sheetOf(a.getAttribute('href').slice(1));
    if (k) { e.preventDefault(); open(k, a); }
  });
  const fromHash = () => { const k = sheetOf(location.hash.slice(1)); if (k) open(k); };
  addEventListener('hashchange', fromHash);
  fromHash();

  /* 묻기: 고르거나 적으면 공개된 답을 바로 보인다. 맞는 답이 없으면 메일로 받는다 */
  const askA = $('#ask-a'), askIn = $('#ask-in'), askBtn = $('#ask-f button');
  function answer(f, asked) {
    askA.hidden = false;
    askA.innerHTML = f
      ? `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p><p class="more">${f.l.map(([t, h]) => `<a href="${h}">${esc(t)} <span class="arr" aria-hidden="true"></span></a>`).join('')}</p>`
      : `<h3>${esc(asked)}</h3><p>이 질문은 메일로 받습니다. 담당자가 확인한 뒤 답합니다.</p><p class="more"><a href="mailto:hello@synk.im?subject=${encodeURIComponent(asked)}">hello@synk.im <span class="arr" aria-hidden="true"></span></a></p>`;
  }
  $('#ask-qs').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) answer(FAQ[+b.dataset.q]); });
  askIn.addEventListener('input', () => { askBtn.disabled = !askIn.value.trim(); });
  $('#ask-f').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = askIn.value.trim(); if (!q) return;
    const low = q.toLowerCase();
    let best = null, score = 0;
    FAQ.forEach((f) => { const s = f.k.filter((w) => low.includes(w)).length; if (s > score) { score = s; best = f; } });
    answer(best, q);
    askIn.value = ''; askBtn.disabled = true;
  });

  /* ---------- 서울 시계(v12 강의장 화면과 같은 예약표) ---------- */
  const J = [
    ['03:30', '회사 자료 백업'], ['04:00', '복원본 만들기'], ['05:00', '잘된 콘텐츠 조사'], ['05:10', '지원사업 공고 읽기'], ['05:30', '서버 암호화 백업'],
    ['06:00', '앱 새 판 올리기'], ['07:00', '오늘 영상 만들기'], ['08:30', '공모전 찾기'], ['09:00', '게시물 성과 모으기'], ['09:10', '나라별 말로 옮기기'],
    ['10:30', '여행 자료 다시 확인'], ['10:40', '유학 접수 마감 확인'], ['12:30', '영상 원본 백업'], ['13:10', '지원사업 공고 읽기'], ['14:00', 'SNS 검수와 게시'],
    ['15:00', '오늘 영상 만들기'], ['17:00', '앱 새 판 올리기'], ['18:30', '메일 훑어보기'], ['19:30', '내일 주제 찾기'], ['20:00', '인기 영상 조사'],
    ['21:00', '스레드 글 올리기'], ['22:10', '나라별 말로 옮기기'], ['23:00', '브랜드 광고 조사'],
  ].map((j) => [+j[0].slice(0, 2) * 60 + +j[0].slice(3), j[0], j[1]]);
  const p2 = (n) => String(n).padStart(2, '0');
  const later = (m) => { const h = Math.floor(m / 60), r = m % 60; return (h ? h + '시간' + (r ? ' ' + r + '분' : '') : r + '분') + ' 뒤'; };
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const SCR = '<p class="hd">synk는 지금도 일합니다</p><div class="ck"><b><span class="now">00:00</span><i class="sec">00</i></b><span class="wh">서울 지금</span></div><div class="pg"><i></i></div><ol class="jb"></ol>';
  const screens = $$('.scr');
  screens.forEach((s) => { s.innerHTML = SCR; });
  let shown = '';
  function tick() {
    const [h, m, s] = fmt.format(new Date()).split(':'), k = h + ':' + m;
    screens.forEach((el) => { $('.sec', el).textContent = s; });
    if (k === shown) return;
    shown = k;
    const n = +h * 60 + +m, gap = (v) => (v - n + 1440) % 1440, past = (v) => (n - v + 1440) % 1440;
    let i = J.findIndex((v) => v[0] > n); if (i < 0) i = 0;
    const a = J[(i + J.length - 1) % J.length], b = J[i], c = J[(i + 1) % J.length];
    const q = (Math.floor((n - 5) / 10) * 10 + 5 + 1440) % 1440;
    const first = past(a[0]) <= past(q) ? [a[1], a[2], '방금'] : [p2(Math.floor(q / 60)) + ':' + p2(q % 60), '새 광고 의뢰 확인', '10분마다'];
    const rows = [first, [b[1], b[2], later(gap(b[0]))], [c[1], c[2], later(gap(c[0]))]];
    screens.forEach((el) => {
      $('.now', el).textContent = k;
      $('.jb', el).replaceChildren(...rows.map((r) => {
        const li = document.createElement('li');
        ['time', 'span', 'em'].forEach((t, j) => { li.appendChild(document.createElement(t)).textContent = r[j]; });
        return li;
      }));
      $('.pg i', el).style.width = past(a[0]) / (past(a[0]) + gap(b[0])) * 100 + '%';
      el.classList.add('on');
      fit(el);
    });
  }
  function fit(el) { el.classList.remove('tight'); el.classList.toggle('tight', $$('.jb span', el).some((sp) => sp.scrollWidth > sp.clientWidth + 1)); }
  if (screens.length) {
    tick(); setInterval(tick, 1000);
    if ('ResizeObserver' in window) { const ro = new ResizeObserver((es) => es.forEach((e) => fit(e.target))); screens.forEach((s) => ro.observe(s)); }
    document.fonts?.ready.then(() => screens.forEach(fit));
  }

  /* ---------- 젤리 전환 줄 ---------- */
  function jelly(root, onPick) {
    const tabs = $$('[role=tab]', root);
    const dot = root.insertBefore(document.createElement('i'), root.firstChild);
    dot.className = 'dot'; dot.setAttribute('aria-hidden', 'true');
    const place = (t) => { dot.style.width = t.offsetWidth + 'px'; dot.style.translate = t.offsetLeft + 'px 0'; };
    function pick(t, focus) {
      if (!t) return;
      tabs.forEach((b) => { const on = b === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
      root.classList.add('moving'); setTimeout(() => root.classList.remove('moving'), 260);
      place(t);
      // 줄 안에서만 가로로 옮긴다(페이지는 움직이지 않는다)
      if (root.scrollWidth > root.clientWidth) root.scrollTo({ left: t.offsetLeft - (root.clientWidth - t.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
      if (focus) t.focus();
      onPick(t.dataset.k, t);
    }
    root.addEventListener('click', (e) => { const t = e.target.closest('[role=tab]'); if (t) pick(t); });
    root.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(document.activeElement); if (i < 0) return;
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault(); pick(tabs[(to + tabs.length) % tabs.length], true);
    });
    const first = tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0];
    pick(first);
    const replace = () => place(tabs.find((t) => t.getAttribute('aria-selected') === 'true'));
    if ('ResizeObserver' in window) new ResizeObserver(replace).observe(root);
    document.fonts?.ready.then(replace);
    return { pick: (k) => pick(tabs.find((t) => t.dataset.k === k)) };
  }

  /* ---------- 영상: 움직임 줄이기면 멈춘 그림, 화면 밖이거나 숨은 장면이면 쉰다 ---------- */
  function playable(v) {
    const on = !calm && v.dataset.vis === '1' && !v.closest('[data-off]');
    if (on) v.play().catch(() => {}); else v.pause();
  }
  const films = $$('video[data-film]');
  if (calm) films.forEach((v) => v.removeAttribute('autoplay'));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { e.target.dataset.vis = e.isIntersecting ? '1' : '0'; playable(e.target); }), { threshold: 0.05 });
    films.forEach((v) => io.observe(v));
  } else films.forEach((v) => { v.dataset.vis = '1'; playable(v); });
  const refreshFilms = () => films.forEach(playable);

  /* ---------- 맨 아래 큰 synk ---------- */
  const wm = $('.wm');
  if (wm && 'IntersectionObserver' in window) {
    wm.classList.add('io');
    new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { wm.classList.add('on'); o.disconnect(); } }, { threshold: 0.2 }).observe(wm);
  }

  window.SYNK = { jelly, open, refreshFilms, calm };
})();
