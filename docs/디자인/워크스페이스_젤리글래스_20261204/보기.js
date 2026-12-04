'use strict';
// 시안 보기 막대(2026-12-04). 앱.html?demo=1이나 짓기.cjs 배포본(window.WS_DEMO)에서만 켜진다.
// 앱.js의 window.WS로 화면을 바꾸고, 앱이 내는 ws:screen, ws:opt 알림을 받아 막대를 맞춘다.
// 참고 띠 그림은 다른 사람의 작품이라 저장소에 두지 않는다. 이 PC에서는 보관함을 바로 읽고, 배포본에는 짓기.cjs가 ref/로 넣는다.
{
  const on = new URLSearchParams(location.search).has('demo') || window.WS_DEMO;
  const P = window.WS_DEMO_A || { was: './캡처/지금/', ref: '../../../../SYNK-보관함/조사/디자인참고_20261106/워크스페이스_젤리글래스_20261204/strip/' };
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    again: svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/>'),
    pc: svg('<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>'),
    phone: svg('<rect x="7" y="2.8" width="10" height="18.4" rx="2.6"/><path d="M11 18.2h2"/>'),
    was: svg('<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M12 5v14"/>'),
    ref: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M4 10h16M10 10v10"/>'),
    x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  };
  // 참고한 시안 열셋: 가져온 것과 이 시안에서 그 움직임이 들어간 자리. show는 그 자리를 바로 보여 준다
  const REFS = [
    { s: 'liquid-glass-design-system', t: 'Liquid Glass Design System', by: 'Chan Karunamuni', u: 'https://x.com/chan_k/status/1932185261162766459',
      took: '누르는 것은 맑은 유리로, 읽는 것은 불투명한 판으로 나눠 겹을 세우는 법', where: '왼쪽 독, 고르는 줄, 선반 판은 맑은 유리예요. 카드와 창은 우윳빛 종이 유리예요.', show: () => WS.go('home') },
    { s: 'bending-nav-indicator', t: 'Bending Nav Indicator', by: 'Kevin', u: 'https://x.com/keviduk/status/2125963533821067730',
      took: '고른 칸으로 옮길 때 표시가 늘어나며 따라오는 움직임', where: '독과 휴대폰 아래 탭의 젤리 알약이에요. 앞쪽 끝이 먼저 닿고 뒤쪽 끝이 따라와요.', show: () => { WS.go('people'); setTimeout(() => WS.go('home'), 900); } },
    { s: 'toggle-switch-stretch-animation', t: 'Switch Stretch Animation', by: 'Florian', u: 'https://x.com/flornkm/status/2089749302960615875',
      took: '늘어나는 동안 두께가 살짝 줄어드는 탄력', where: '사람 화면의 회사 고르는 줄과 사원증 창의 권한 고르는 줄이에요.', show: () => WS.person('u5') },
    { s: 'glossy-toggle', t: 'Glossy Toggle', by: 'Zayden', u: 'https://x.com/ZaydenSaaSgtfs/status/2070070246577422705',
      took: '우유처럼 뿌연 젤리 표면과 위쪽에 고인 빛', where: '흰 젤리 단추와 알약, 그리고 바탕 설정의 「우윳빛 젤리」 결이에요.', show: () => WS.set({ mat: 'milk' }) },
    { s: 'glass-ai-button-study', t: 'Glass AI Button', by: 'James Labi', u: 'https://x.com/JameslabiQ/status/2098020522596708428',
      took: '어두운 단추 아래에서 올라오는 빛과 유리 하이라이트', where: '카드마다 하나뿐인 먹 젤리 단추예요. 밤 바탕에서는 노란 젤리로 바뀌어요.', show: () => WS.go('home') },
    { s: 'morphing-tooltip-components', t: 'Morphing Tooltips', by: 'Kevin', u: 'https://x.com/keviduk/status/2127773371941478877',
      took: '누른 자리에서 창이 피어나는 모양 바꾸기', where: '내 사원증, 찾기, 관리 창이에요. 일을 끝냈다는 알림 섬도 가운데에서 피었다가 접혀요.', show: () => WS.pop('me') },
    { s: 'carousel-to-top-nav-transition', t: 'Carousel to Top Nav Transition', by: 'Raksha T', u: 'https://x.com/rakshaa_t/status/2124462420618076223',
      took: '보던 것이 끊기지 않고 메뉴 자리로 옮겨 가는 전환', where: '로그인 판이 사원증이 되고, 출근 도장이 찍힌 뒤 독 맨 위로 날아가 붙어요.', show: () => { WS.restart(true); setTimeout(() => WS.enter(), 700); } },
    { s: 'liquid-bubble-buttons', t: 'Liquid Bubble Buttons', by: 'Cristian Javier', u: 'https://x.com/_crisjav/status/2117479742719017227',
      took: '방울끼리 닿으면 녹아 붙는 액체 표현', where: '카드를 끝내면 회사 색 구슬이 「끝낸 카드」 줄로 날아와 녹아 붙어요.', show: () => WS.doFront() },
    { s: 'liquid-stepper-interaction', t: 'Liquid Stepper Interaction', by: 'Zsolt Kacso', u: 'https://x.com/kaolti/status/2119797138276471067',
      took: '단계가 하나씩 이어지며 차오르는 느낌', where: '끝낸 카드 줄이 회사 색 구간으로 이어 붙으며 차올라요.', show: () => WS.doFront() },
    { s: 'credits-stepper-microinteraction', t: 'Credits Stepper Microinteraction', by: 'Brett', u: 'https://x.com/BrettFromDJ/status/2074924933918892124',
      took: '바뀐 숫자만 굴러서 바뀌는 숫자 움직임', where: '왼쪽의 큰 카드 장수와 그 밑 끝낸 카드 수예요.', show: () => WS.doFront() },
    { s: 'team-profile-card-component', t: 'Team Profile Cards', by: 'Hayriye', u: 'https://x.com/hayriyeakguller/status/2109612639231856876',
      took: '색 바탕 앞에 선 인물과 한눈에 정리된 사람 카드', where: '사람 화면의 사원증이에요. 회사 색 창 앞에 동료가 서고 이름은 앞쪽 유리판에 놓여요. 누르면 젤리처럼 눌렸다가 창이 열려요.', show: () => WS.go('people') },
    { s: 'family-inspired-trash-interaction', t: 'Family-Inspired Trash Interaction', by: 'Emil Kowalski', u: 'https://x.com/emilkowalski/status/2066569521603740127',
      took: '입체 오브제가 누른 일에 반응해 제 일을 한 번 하는 장면', where: '방 선반의 젤리 오브제예요. 누르면 그 방 카드만 앞에 모이고 오브제가 한 번 제 일을 해요.', show: () => WS.room('lab') },
    { s: 'stock-gift-capsule', t: 'Stock Gift Capsule', by: 'Sasha', u: 'https://x.com/builtbysasha/status/2126045409982177657',
      took: '광택이 돌고 말랑해 보이는 입체 재질', where: '블렌더로 구운 여섯 방 오브제의 재질이에요.', show: () => WS.room('pulse') },
  ];
  // 지금 라이브 화면 캡처(시험용 계정으로 찍은 우리 앱). 휴대폰은 로비와 사무실만 있다
  const WAS = {
    pc: { lobby: '00-lobby-1440', home: '01-home-1440', messenger: '02-messenger-1440', sns: '02-social-1440', make: '02-content-1440', people: '02-members-1440', admin: '02-admin-1440', collected: '02-collected-1440', settings: '02-settings-1440' },
    phone: { lobby: '00-lobby-390', home: '01-home-390' },
  };
  const S = { framed: false, was: false, refs: false, screen: 'lobby' };

  function start() {
    if (!on || !window.WS) return;
    const body = document.body, root = document.documentElement;
    root.style.setProperty('--demo-h', '52px');
    const bar = document.createElement('nav');
    bar.className = 'demo'; bar.id = 'demo'; bar.setAttribute('aria-label', '시안 보기');
    bar.innerHTML = `<span class="brand"><b>SYNK Workspace</b><span>젤리 유리 시안</span></span>
      <span class="dseg" role="group" aria-label="화면 크기"><button class="dbtn" type="button" data-frame="0">${I.pc}PC</button><button class="dbtn" type="button" data-frame="1">${I.phone}휴대폰</button></span>
      <button class="dbtn" type="button" data-again>${I.again}처음부터</button>
      <button class="dbtn" type="button" data-was aria-pressed="false">${I.was}<span>지금 화면과 비교</span></button>
      <button class="dbtn" type="button" data-refs aria-pressed="false">${I.ref}참고한 시안<b>${REFS.length}</b></button>
      <span class="gap"></span>
      <span class="lbl">바탕</span><span class="dseg" role="group" aria-label="바탕"><button class="dbtn" type="button" data-bg="yellow">노랑</button><button class="dbtn" type="button" data-bg="paper">종이</button><button class="dbtn" type="button" data-bg="night">밤</button></span>
      <span class="lbl">질감</span><span class="dseg" role="group" aria-label="질감"><button class="dbtn" type="button" data-mat="clear">맑은 유리</button><button class="dbtn" type="button" data-mat="milk">우윳빛 젤리</button></span>
      <span class="rule" aria-hidden="true"></span>
      <button class="dbtn" type="button" data-motion aria-pressed="false">움직임 줄이기</button>
      <button class="dbtn" type="button" data-sound aria-pressed="false">소리</button>`;
    body.appendChild(bar);
    // 막대가 넘치는 좁은 창에서는 마우스 휠로도 옆으로 민다
    bar.addEventListener('wheel', e => { if (!e.deltaX) bar.scrollLeft += e.deltaY; }, { passive: true });

    const was = document.createElement('div');
    was.className = 'was'; was.id = 'was'; was.hidden = true;
    $('#device').appendChild(was);

    const refs = document.createElement('aside');
    refs.className = 'refs'; refs.id = 'refs'; refs.hidden = true; refs.setAttribute('aria-label', '참고한 시안');
    refs.innerHTML = `<header><div><h2>참고한 시안 ${REFS.length}편</h2><p class="intro">디자인 사이트 Recent에서 젤리, 유리, 움직임으로 고른 작품이에요. 원본 영상을 열 장면으로 잘라 붙였고, 「시안에서 보기」를 누르면 그 움직임이 이 시안의 어디에 들어갔는지 바로 보여 줘요.</p></div><button class="x" type="button" data-refs aria-label="닫기">${I.x}</button></header>
      ${REFS.map((r, i) => `<article class="ref"><img src="${P.ref}${r.s}.jpg" alt="${esc(r.t)} 움직임 열 장면" loading="lazy" onerror="this.remove()">
        <h3>${esc(r.t)}<span>${esc(r.by)}</span></h3>
        <dl><dt>가져온 것</dt><dd>${esc(r.took)}</dd><dt>시안에서</dt><dd>${esc(r.where)}</dd></dl>
        <div class="row"><button class="dbtn hi" type="button" data-show="${i}">시안에서 보기</button><a class="dbtn" href="${esc(r.u)}" target="_blank" rel="noopener">원본 보기</a></div></article>`).join('')}`;
    body.appendChild(refs);

    bar.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.frame != null) setFrame(b.dataset.frame === '1');
      else if (b.hasAttribute('data-again')) again();
      else if (b.hasAttribute('data-was')) setWas(!S.was);
      else if (b.hasAttribute('data-refs')) setRefs(!S.refs);
      else if (b.dataset.bg) WS.set({ bg: b.dataset.bg });
      else if (b.dataset.mat) WS.set({ mat: b.dataset.mat });
      else if (b.hasAttribute('data-motion')) WS.set({ motion: WS.state.opt.motion === 'reduce' ? 'full' : 'reduce' });
      else if (b.hasAttribute('data-sound')) WS.set({ sound: !WS.state.opt.sound });
      sync();
    });
    refs.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-refs')) { setRefs(false); return; }
      if (b.dataset.show != null) {
        const r = REFS[+b.dataset.show];
        setWas(false);
        if (innerWidth < 900) setRefs(false);
        if (WS.state.screen === 'lobby' && !/carousel/.test(r.s)) { WS.enter(); setTimeout(() => r.show(), 1900); } else r.show();
        sync();
      }
    });
    document.addEventListener('ws:screen', e => { S.screen = e.detail.screen; if (S.was) paintWas(); });
    document.addEventListener('ws:opt', sync);
    addEventListener('resize', fit);
    addEventListener('keydown', e => { if (e.key === 'Escape' && S.refs) setRefs(false); });
    S.screen = WS.state.screen;
    setFrame(new URLSearchParams(location.search).has('phone'), true);
    sync();
  }
  function setFrame(phone, first) {
    S.framed = phone;
    document.body.classList.toggle('ws-framed', phone);
    document.body.toggleAttribute('data-phone', phone);
    fit(); sync();
    if (S.was) paintWas();
    if (!first) $('#scroller').scrollTo({ top: 0 });
  }
  function fit() {
    const H = innerHeight - 52, fs = Math.min(1, (H - 48) / 868), st = document.body.style;
    st.setProperty('--fs', fs.toFixed(4)); st.setProperty('--fy', Math.max(16, (H - 844 * fs) / 2) + 'px');
  }
  function again() { setWas(false); setRefs(false); WS.restart(true); $('#scroller').scrollTo({ top: 0 }); }
  function setWas(v) { S.was = v; paintWas(); sync(); }
  function paintWas() {
    const w = $('#was'); w.hidden = !S.was; if (!S.was) return;
    const name = (S.framed ? WAS.phone : WAS.pc)[S.screen];
    w.innerHTML = name
      ? `<img src="${P.was}${name}.webp" alt="지금 라이브 앱의 같은 화면" onerror="this.replaceWith(Object.assign(document.createElement('p'),{textContent:'이 PC에 지금 화면 캡처가 없어요.'}))"><span class="was-tag">지금 라이브 화면</span>`
      : `<span class="was-tag">지금 라이브 화면</span><p>${S.framed ? '휴대폰은 로비와 사무실만 찍어 뒀어요. PC로 바꾸면 이 화면도 비교할 수 있어요.' : '이 화면은 지금 앱과 짝이 맞는 캡처가 없어요.'}</p>`;
  }
  function setRefs(v) { S.refs = v; $('#refs').hidden = !v; sync(); }
  function sync() {
    const o = WS.state.opt, bar = $('#demo'); if (!bar) return;
    bar.querySelectorAll('[data-frame]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.frame === '1') === S.framed)));
    bar.querySelectorAll('[data-bg]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.bg === o.bg)));
    bar.querySelectorAll('[data-mat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mat === o.mat)));
    bar.querySelector('[data-motion]').setAttribute('aria-pressed', String(o.motion === 'reduce'));
    bar.querySelector('[data-sound]').setAttribute('aria-pressed', String(!!o.sound));
    const wb = bar.querySelector('[data-was]'); wb.setAttribute('aria-pressed', String(S.was)); wb.querySelector('span').textContent = S.was ? '새 시안으로 돌아가기' : '지금 화면과 비교';
    bar.querySelector('[data-refs]').setAttribute('aria-pressed', String(S.refs));
  }
  start();
}
