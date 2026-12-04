/* 세 시안(가 · 나 · 다)이 함께 쓰는 것.
   화면: ?s=1(일터 고르기) 2(맺음의 기록 한 장) 2a(유학 앱의 처음 동의) 2b(이미 남긴 기록) 3(유학 앱의 일터 체험 기록) 3a(확인 주소 켜기 판) 4(고용주 확인 쪽) 4x(닫힌 주소)
   &폰=1이면 맨 위에 휴대폰 상태 막대를 놓고, 유학 앱 화면(3 · 3a)에는 앱의 아래 탭을 붙인다.
   자료는 data.js(자료만들기.mjs가 저장소의 실제 일터 표와 기록 엔진으로 만든 것)만 쓴다. */
(() => {
  const WD = window.WD;
  const q = new URLSearchParams(location.search);
  const SCREENS = ['1', '2', '2a', '2b', '3', '3a', '4', '4x'];
  const s = SCREENS.includes(q.get('s')) ? q.get('s') : '1';
  const phone = q.get('폰') === '1';
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** 2026-12-01 → 「2026년 12월 1일」 또는 「12월 1일」 */
  const day = (ymd, year = true) => { const [y, m, d] = String(ymd).split('-').map(Number); return year ? `${y}년 ${m}월 ${d}일` : `${m}월 ${d}일`; };
  const job = (id) => WD.jobs.find((entry) => entry.id === id);
  const img = (rel) => `../../../../experiences/path-vr/workday/jobs/${rel}`;
  const asset = (rel) => `../../../../experiences/path-vr/assets/${rel}`;
  const go = (screen) => { const next = new URLSearchParams(location.search); next.set('s', screen); return `?${next}`; };
  const A = WD.records.A, B = WD.records.B;
  const checkUrl = `synk.im/path/workday/check.html#${A.share.code}`;
  /* 화면에 쓰는 확인 주소: 좁으면 「#」 뒤에서만 줄을 바꾼다(코드 열두 글자가 쪼개지지 않게). */
  const checkUrlHtml = `synk.im/path/workday/check.html#<wbr><span style="white-space:nowrap">${A.share.code}</span>`;

  /* 휴대폰 상태 막대: 9:41, 신호, 와이파이, 전지. 색은 currentColor라 겉마다 글자색을 따른다. */
  const statusBar = () => `<div class="phone-status" aria-hidden="true"><span class="phone-time">9:41</span><span class="phone-icons">
<svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>
<svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor"><path d="M8 11.6 .6 4.1a10.6 10.6 0 0 1 14.8 0Z"/></svg>
<svg width="27" height="13" viewBox="0 0 27 13" fill="currentColor"><rect x=".5" y=".5" width="23" height="12" rx="3.6" fill="none" stroke="currentColor" opacity=".4"/><rect x="2" y="2" width="20" height="9" rx="2.2"/><path d="M25 4.6v3.8c.8-.3 1.4-1 1.4-1.9s-.6-1.6-1.4-1.9Z" opacity=".45"/></svg></span></div>`;

  /* 유학 앱의 탭: 앱(experiences/path-app/app.mjs)의 이름과 그림을 그대로 옮겼다. 공개판에는 대학 탭이 없다. */
  const ICON = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const TABS = [
    ['today', '오늘', '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10.2h16M8.5 3.5v4M15.5 3.5v4"/><path d="M11.9 14.9h.2" stroke-width="2.6"/>'],
    ['explore', '찾기', '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>'],
    ['prepare', '준비', '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'],
    ['help', '도움', '<path d="M4.5 5.5h15v10h-8l-4 3.5v-3.5h-3z"/><path d="M10.4 8.9a1.7 1.7 0 1 1 2.3 1.6c-.5.2-.7.6-.7 1.1M12 13.4v.1"/>'],
    ['profile', '나', '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c1.2-3.6 4-5.4 7-5.4s5.8 1.8 7 5.4"/>'],
  ];
  const tabbar = (current = 'profile') => `<nav class="app-tabbar" aria-label="유학 앱 탭">${TABS.map(([id, label, icon]) => `<a${id === current ? ' aria-current="page"' : ''}>${ICON(icon)}<span>${label}</span></a>`).join('')}</nav>`;
  const appTabs = (current = 'profile') => TABS.map(([id, label]) => `<a${id === current ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  /* 유학 앱 머리 막대: 로그인한 뒤의 모습(「내 계정」). 휴대폰에서는 탭이 아래로 내려가고 「English」만 남는다. */
  const appBar = (tabs = true) => `<header class="appbar"><a class="logo" aria-label="PATH 유학 앱"><span class="logo-mark" aria-hidden="true"></span>PATH</a>${tabs ? `<nav class="tabs" aria-label="유학 앱">${appTabs('profile')}</nav>` : ''}<div class="right"><a class="ask">물어보기</a><span class="lang"><b>한국어</b><i></i><span>English</span></span><a class="account">내 계정</a></div></header>`;

  /* 고용주가 보는 쪽과 켜기 판이 쓰는 말 */
  const CHECKS = {
    does: ['계정에 남긴 뒤로 기록이 바뀌지 않았는지', '계정에 남긴 날', '일터와 장면, 고른 문장이 SYNK 체험에 실제로 있는 것인지'],
    doesNot: ['실제로 한 말의 내용', '한국어 실력과 일하는 기술', '채용에 맞는지', '이름과 본인이 적은 값이 사실인지'],
  };

  /* 눌러 보는 판: data-go="2a"가 붙은 것을 누르면 그 화면으로 간다. */
  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-go]');
    if (!target) return;
    event.preventDefault();
    location.search = go(target.dataset.go);
  });

  window.K = { WD, s, phone, esc, day, job, img, asset, go, A, B, checkUrl, checkUrlHtml, statusBar, tabbar, appTabs, appBar, CHECKS };
  document.documentElement.dataset.s = s;
  if (phone) document.documentElement.classList.add('is-phone');
  try { if (parent !== window) parent.postMessage({ 시안화면: s }, '*'); } catch { /* 따로 열었을 때 */ }
})();
