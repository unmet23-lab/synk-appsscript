'use strict';
// 솔리오 「알림함」의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=inbox).
// 설계: docs/디자인/솔리오_알림함_20261202/README.md, 장면 renderer/solio-inbox.mjs, 그리기 renderer/solio-inbox-view.mjs.
//   가. 유호님 계정(사무실 · 원클릭 · 사업계획서): 사무실 발치의 「알림 모두 보기」 줄이 드는 새 알림 수, 자판으로 여닫기, 초점, 줄에서 오늘의 줄과 방으로 가기, 설정에 다녀오기, 검정 방 위에서 열기, 창 크기마다 겹침과 넘침
//   나. 손님 판의 회원: 알림이 하나도 없을 때, 읽는 중, 못 불러왔을 때 / 다. 많을 때(접힘과 더 보기)
// 2026-12-15 한 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-7절, 4-3절): 알림은 더 보기의 줄에서 열고, 다른 방 위에서는 Ctrl K로 연다. 새 알림 수는 그 줄의 설명(「새 알림 N건」)이 든다.
// 2026-12-17 사무실(docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 3-2절): 더 보기는 머리의 둘째 탭 「사무실」이 되었고, 그 줄은 사무실 발치의 「알림 모두 보기」다. 찾기에서도 같은 이름으로 찾는다.
// 2026-12-18부터 사무실은 3D 보기가 기본이고, 그때 발치 줄은 상태줄의 「다른 메뉴」 안에 있다. 거기서 열었다 닫으면 초점은 그 단추로 돌아온다.
//   닫으면 초점은 더 보기에서는 그 줄로, 다른 방 위에서는 머리의 지금 탭으로 간다. 할 일이 걸린 알림은 오늘의 그 줄로 간다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const { C, look, settle: still } = require('./solio-today-browser-check.cjs').kit;

module.exports = async function checkSolioInbox({ open, boot, signedIn, until, wait, click, key, capture, check, calls, goRoom, pressReachable, openTools, paletteRun }) {
  const ACCOUNT = '20000000-0000-4000-8000-000000000002', KEY = 'synk.solio.inbox.' + ACCOUNT;
  const now = Date.now(), MIN = 60e3, H = 3600e3, D = 864e5, iso = ms => new Date(now - ms).toISOString();
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', plan: 'max_20x', email: 'work@example.com', live: { readAt: now - 5 * MIN, weekly: { usedPercent: 30, resetsAt: now + 3 * D } }, ...extra });
  const subsOf = rows => ({ ok: true, seq: 1, checking: false, check: { at: now - 5 * MIN }, usage: { accounts: {} }, prices: null, rows });
  const subs = subsOf([
    row('r-work', { live: { readAt: now - 5 * MIN, weekly: { usedPercent: 100, resetsAt: now + 2 * D + 3 * H } } }),
    row('r-studio', { email: 'studio@example.com', live: { readAt: now - 5 * MIN, weekly: { usedPercent: 92, resetsAt: now + 4 * D } } }),
    row('r-relog', { plan: 'pro', email: 'home@example.com', state: 'needs-login', live: { readAt: now - 9 * H } }),
    row('r-old', { service: 'gpt', label: 'Codex', plan: 'plus', email: 'lab@example.com' }),
  ]);
  const task = extra => ({ provider: 'codex', status: 'completed', reason: null, answer: '', canOpenTerminal: false, prompt: '일', departmentName: '견적부', createdAt: iso(40 * H), updatedAt: iso(H), ...extra });
  const office = {
    available: true, departments: [{ id: 'qd-quote', name: '견적부', folder: 'C:\\qa\\견적' }, { id: 'qd-dev', name: '개발부', folder: 'C:\\qa\\개발' }], assignments: {}, sessions: [],
    tasking: { tasks: [
      task({ id: 'qa-paused', status: 'paused', prompt: '지난달 매출 정리하기', updatedAt: iso(2 * H) }),
      task({ id: 'qa-failed', status: 'failed', reason: 'PROVIDER', prompt: '주간 보고 쓰기', updatedAt: iso(25 * MIN) }),
      task({ id: 'qa-done-y1', provider: 'claude', departmentName: '개발부', prompt: '가격표 쪽 오타 찾기', answer: '오타 세 곳을 고쳤습니다.', updatedAt: iso(26 * H) }),
      task({ id: 'qa-done-y2', departmentName: '견적부', quoteSource: { parentId: 'm', subject: '12월 행사 촬영 견적', from: '한가람 <gaeram@example.com>', date: iso(29 * H) }, quoteOutcome: 'draft', answer: '안녕하세요.', updatedAt: iso(28 * H) }),
      task({ id: 'qa-done-o', provider: 'claude', departmentName: '개발부', prompt: '랜딩 페이지 버튼 색 고치기', answer: '버튼 색을 브랜드 노랑으로 바꿨습니다.', updatedAt: iso(75 * H) }),
    ] },
  };
  const backup = { ok: true, available: true, view: 'status', engine: { installed: true, version: '0.8.1', host: true }, status: { state: 'safe', lastBackupAt: iso(96 * MIN), nextRunAt: iso(-30 * MIN), folders: 3, bytes: 13314398618, proof: { at: iso(50 * H), result: 'passed' }, writtenAt: iso(96 * MIN), attention: [] }, update: { available: '0.8.2', phase: 'idle' }, install: { phase: 'idle' } };
  const planView = () => { const v = JSON.parse(JSON.stringify(require('../tests/fixtures/solio-bizplan-result-v1.json'))); const s = v.view ? v : { view: v }; s.view.read.at = now - 70 * MIN; if (s.view.scores) s.view.scores.at = now - 68 * MIN; return { ok: true, consent: { at: now - D }, free: { limit: 3, used: 1, left: 2 }, ready: true, freeError: null, maxChars: 50000, busy: null, pending: null, notice: null, saved: null, view: s.view }; };
  const q = sel => '#portal-entry ' + sel, MORE_TAB = '#portal-entry [data-places-nav] .place[data-orb-arg="more"]', ROW = '#portal-entry [data-room=solio-more] .mo-row[data-orb-arg="inbox"]';
  const read = w => w.js(`(()=>{const $=s=>document.querySelector('#portal-entry '+s),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const box=el=>{const b=el?.getBoundingClientRect();return b&&b.width?{l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom)}:null;};
    const tabs=$('[data-places-nav]'),line=$('[data-room="solio-more"] .mo-row[data-orb-arg="inbox"]'),ib=$('[data-room="solio-inbox"]'),a=document.activeElement,open=vis(ib);
    const acts=document.querySelector('#portal-entry .portal-window-actions');
    const touch=(x,y)=>{const p=box(x),q=box(y);return !!p&&!!q&&p.l<q.r&&q.l<p.r&&p.t<q.b&&q.t<p.b;};
    return {line:vis(line)?line.querySelector('small')?.textContent||'':null,label:vis(line)?line.getAttribute('aria-label'):'',lit:vis(line)&&line.classList.contains('new'),places:vis(tabs)?[...tabs.querySelectorAll('.place')].map(b=>b.dataset.orbArg+(b.getAttribute('aria-current')==='page'?'*':'')).join('|'):null,open,lobby:$('.orb-stage').dataset.lobby||'',
      more:vis($('[data-room="solio-more"]')),oldBtn:vis($('[data-inbox-btn]'))||vis($('[data-more-btn]')),back:vis($('[data-office-subnav]'))?($('[data-office-subnav] .subnav-back')?.textContent||'').trim():null,
      head:open?ib.querySelector('[data-inbox-head] > span')?.textContent||'':'',then:open?ib.querySelector('[data-inbox-head] .then')?.textContent||'':'',
      days:open?[...ib.querySelectorAll('.ib-day h2')].map(x=>x.textContent):[],rows:open?[...ib.querySelectorAll('.ib-row')].map(r=>({key:r.dataset.orbArg||'',fresh:r.classList.contains('fresh'),time:r.querySelector('time').textContent,where:r.querySelector('.ib-where').firstChild.textContent,say:r.querySelector('.ib-say').textContent,more:r.querySelector('.ib-more')?.textContent||'',go:r.querySelector('.ib-go')?.textContent||'',tag:r.tagName,label:r.getAttribute('aria-label')||''})):[],
      foot:open?[...ib.querySelectorAll('.ib-foot button')].map(b=>b.textContent):[],fail:open?ib.querySelector('.ib-fail')?.textContent||'':'',busy:open?ib.querySelector('.ib-busy')?.textContent||'':'',
      focus:a?.hasAttribute?.('data-inbox-head')?'head':a===line?'line':a?.matches?.('.of-tools')?'tools':a?.matches?.('.place')?'place:'+a.dataset.orbArg:a?.dataset?.orbArg?'arg:'+a.dataset.orbArg:a?.dataset?.key?'key:'+a.dataset.key:a?.tagName||null,
      card:!!$('[data-room="solio-todo"]'),today:vis($('[data-room="solio-oneclick"]'))&&!!$('[data-room="solio-oneclick"] [data-tl]'),office:vis($('[data-room="solio-office"]')),solio:vis($('[data-room="solio"]')),settings:vis($('[data-room="settings"]')),biz:vis($('[data-room="solio-bizplan"]')),
      heading:document.querySelector('#portal-entry [data-orb-heading]').textContent,
      hits:{name:touch(tabs,$('.here-name')),win:touch(tabs,acts),room:open&&touch(tabs,ib.querySelector('.ib-back'))},
      wide:document.documentElement.scrollWidth>innerWidth+1||ib.scrollWidth>ib.clientWidth+1,
      cut:open?[...ib.querySelectorAll('button,span,p,h2,time')].filter(x=>x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).display!=='inline'&&getComputedStyle(x).overflow!=='visible').map(x=>x.textContent.slice(0,30)):[],
      fg:open?getComputedStyle(ib.querySelector('.ib-head')).color:'',bg:document.querySelector('#portal-entry .orb-stage').dataset.lobby?'lobby':'black',mute:open&&ib.querySelector('.ib-row time')?getComputedStyle(ib.querySelector('.ib-row time')).color:''};})()`);
  const settle = async (w, ok, tries = 60, ms = 80) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  const sizeTo = async (w, W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const noHit = s => !s.hits.name && !s.hits.win && !s.hits.room;
  /* 알림함은 사무실 발치의 「알림 모두 보기」 줄에서 연다. toMore는 그 줄이 보이는 사무실로, overHere는 지금 방 위에서 Ctrl K로 연다 */
  const toMore = async w => { await still(w); await pressReachable(w, MORE_TAB); await settle(w, x => x.more); await openTools(w); return settle(w, x => x.more && x.line !== null); };
  const openInbox = async w => {
    if ((await read(w)).open) return true;
    await toMore(w);
    await pressReachable(w, ROW);
    return (await settle(w, x => x.open)).open;
  };
  const overHere = async w => { await paletteRun(w, '알림 모두 보기'); return (await settle(w, x => x.open)).open; };
  const top = (w, v) => w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room="solio-inbox"]');r.scrollTop=${v};return true;})()`);
  /* 이미 쓰던 회원: 나흘 전에 알림함을 켠 기록을 두고 들어온다. 로그인한 구독의 어제 일도 한 줄 있다 */
  async function enter(config, memo) {
    const w = await open();
    await boot(w, config, { fold: true });
    await w.js(`localStorage.setItem(${JSON.stringify(KEY)},${JSON.stringify(JSON.stringify(memo))});true`);
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    return w;
  }
  const memo = { v: 1, base: now - 4 * D, ver: '0.4.94', on: {}, read: { 'task:qa-done-o': now - 2 * D, 'read:r-old@1': now - D }, log: [{ id: 'read:r-old@1', key: 'read:r-old', src: 'subs', at: now - 27 * H, where: '구독', say: 'Codex lab 계정의 남은 양을 읽지 못했습니다.', more: '', until: null, untilSay: '', end: now - 25 * H, go: { room: 'subs' }, todo: 'read:r-old' }] };

  // 가. 유호님 계정
  let w = await enter({ subs, office, backup }, memo);
  try {
    await w.js('window.__orbFixture.setBizplan(' + JSON.stringify(planView()) + ');true');
    const t0 = await (async () => { let t = await look(w); for (let i = 0; i < 80 && !(t.today && t.rows.length >= 3 && t.rows.some(r => /^사업계획서/.test(r.title))); i++) { await wait(90); t = await look(w); } return t; })();
    let s = await toMore(w);
    s = await settle(w, x => /^새 알림 \d+건$/.test(x.line || ''));
    const fresh = Number((s.line || '').replace(/\D/g, ''));
    check('inbox 1 the 알림 row of 더 보기 carries the number of new lines (the old head buttons are gone) and the head touches nothing around it',
      t0.today && s.more && fresh > 0 && s.label === `알림 모두 보기, 새 알림 ${fresh}건` && s.lit && !s.oldBtn && s.places === 'oneclick|more*|setup' && !s.card && !s.open && noHit(s), { s, rows: t0.rows });
    await capture(w, 'inbox-row-1440');
    // 2. 자판: 그 줄에서 Enter로 열면 초점은 맨 위 문장, 낭독기 제목은 「알림」
    await w.js(`document.querySelector(${JSON.stringify(ROW)}).focus();true`);
    await key(w, 'Return');
    s = await settle(w, x => x.open && x.rows.length > 0);
    check('inbox 2 Enter on 알림 opens it on the same Solio black, says how many are new and that the to-dos are on 오늘 with the same count, and the focus is on that sentence',
      s.open && !s.more && s.focus === 'head' && s.heading === '알림' && s.lobby === '' && s.bg === 'black' && !s.card && s.head === `새 알림이 ${fresh}개 있습니다.` && s.then === `할 일 ${t0.count}개는 오늘에 있습니다.` && s.rows.filter(r => r.fresh).length === fresh, { s, fresh, count: t0.count });
    const says = s.rows.map(r => r.say);
    check('inbox 3 the lines are what really happened: limits, login, the plan review, a failed job, a backup part, yesterday’s finished work and the new version',
      ['Claude work 계정의 이번 주 한도를 다 썼습니다.', 'Claude studio 계정의 이번 주 한도가 8% 남았습니다.', 'Claude home 계정의 로그인이 풀렸습니다.', '「주간 보고 쓰기」 일을 끝내지 못했습니다.', '솔리오 자동 백업 새 판(0.8.2)이 나왔습니다.', '「가격표 쪽 오타 찾기」 일을 끝냈습니다.', '한가람님의 견적 문의에 보낼 답장 초안을 썼습니다.', 'SYNK가 새 판 0.4.95로 바뀌었습니다.', 'Codex lab 계정의 남은 양을 읽지 못했습니다.', '「랜딩 페이지 버튼 색 고치기」 일을 끝냈습니다.'].every(x => says.includes(x))
      && says.some(x => /심사가 끝났습니다\.$/.test(x)) && s.days[0] === '오늘' && s.rows.every(r => /^\d\d:\d\d$/.test(r.time)), s);
    const by = t => s.rows.find(r => r.say.includes(t)) || {};
    check('inbox 4 a line whose card is up says 할 일 보기 and is not new; a settled one says so; a room line says where it goes; read lines are plain',
      by('로그인이 풀렸습니다').go === '할 일 보기' && !by('로그인이 풀렸습니다').fresh && by('주간 보고').go === '할 일 보기' && !by('주간 보고').fresh && by('이번 주 한도를 다').fresh && by('이번 주 한도를 다').go === '구독 보기' && /에 다시 열립니다\.$/.test(by('이번 주 한도를 다').more)
      && by('Codex lab').more === '지금은 해결됐습니다.' && !by('Codex lab').fresh && by('심사가 끝났습니다').go === 'AI 심사 보기' && !by('랜딩 페이지').fresh && by('가격표').label.startsWith('새 알림, ')
      && by('솔리오 자동 백업 새 판').fresh && by('솔리오 자동 백업 새 판').go === '업데이트 보기', s.rows);
    check('inbox 5 no text is cut and nothing runs over the width; no inner name is on the screen', !s.wide && s.cut.length === 0 && !JSON.stringify(s.rows).match(/[—]|한 번에 처리|Claude Code|섭니다/), { cut: s.cut, wide: s.wide });
    await capture(w, 'inbox-open-1440');
    await top(w, 99999);
    await capture(w, 'inbox-open-1440-down');
    await top(w, 0);
    for (const [W, Hh] of [[1180, 820], [960, 680], [640, 453], [390, 600], [390, 844]]) { await sizeTo(w, W, Hh); s = await read(w); check('inbox 6 at ' + W + ' nothing overlaps the head and nothing overflows', noHit(s) && !s.wide && s.cut.length === 0 && s.focus === 'head', { hits: s.hits, cut: s.cut, focus: s.focus }); await capture(w, 'inbox-open-' + W + (Hh === 600 ? '-low' : '')); }
    await top(w, 99999);
    await capture(w, 'inbox-open-390-down');
    await top(w, 0);
    // 7. Esc로 닫으면 더 보기의 그 줄로 돌아오고, 새 알림 수는 사라진다
    await key(w, 'Escape');
    s = await settle(w, x => !x.open);
    check('inbox 7 Esc closes it, 더 보기 is as it was, the number is gone and the focus is on the 알림 row', !s.open && s.more && !s.card && s.focus === 'line' && s.line === '지난 7일 동안 일어난 일' && !s.lit && noHit(s), s);
    await capture(w, 'inbox-read-390');
    await sizeTo(w, 1440, 900);
    const saved = JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`));
    check('inbox 7b what was shown is kept as read on this PC for this account, and nothing was asked of the main process', Object.keys(saved.read).length >= 8 && saved.ver === '0.4.95' && !(await calls(w)).some(c => /inbox/.test(c)), { n: Object.keys(saved.read).length });
    // 7c. 3D 사무실에서는 그 줄이 메뉴 안에 접혀 있으니 연 단추로 돌아온다
    await openInbox(w);
    await key(w, 'Escape');
    s = await settle(w, x => !x.open && x.focus === 'tools');
    check('inbox 7c closed over the 3D office, the focus goes back to the 다른 메뉴 button that holds the row', !s.open && s.more && s.line === null && s.focus === 'tools', s);
    // 8. 다시 열면 새 알림이 없다. 할 일이 걸린 줄을 누르면 오늘이 서고 그 줄이 골라져 있다(맨 위가 아니어도)
    await openInbox(w);
    s = await settle(w, x => x.open);
    check('inbox 8 opened again it says there is nothing new', s.head === '새 알림은 없습니다.' && s.rows.every(r => !r.fresh), s);
    await capture(w, 'inbox-read-1440');
    await w.js("(()=>{const b=[...document.querySelectorAll('#portal-entry .ib-row')].find(x=>x.textContent.includes('로그인이 풀렸습니다'));b.focus();return true;})()");
    await key(w, 'Return');
    s = await settle(w, x => !x.open && x.today);
    const t9 = await look(w);
    check('inbox 9 the login line goes to its own row on 오늘, already chosen with its detail open', s.today && t9.sel === 'queue:accounts' && t9.detail?.h === t9.rows.find(r => r.sel)?.title && /다시 로그인/.test(t9.detail?.groups.join() || '') && !t9.detail.asks.some(k => /login/.test(k)), { sel: t9.sel, h: t9.detail?.h, groups: t9.detail?.groups, asks: t9.detail?.asks, btns: t9.detail?.btns });
    // 10. 방으로 가는 줄. 더 보기에서 열었으니 돌아가기도 더 보기다. 그 방 위에서는 Ctrl K로 연다
    await openInbox(w);
    await w.js("(()=>{[...document.querySelectorAll('#portal-entry .ib-row')].find(x=>x.textContent.includes('이번 주 한도를 다 썼습니다')).click();return true;})()");
    s = await settle(w, x => !x.open && x.solio);
    check('inbox 10 the limit line goes to the 구독 room, and its back button leads to 더 보기', s.solio && !s.card && s.back === '사무실' && s.places === 'oneclick|more*|setup', s);
    await overHere(w);
    s = await settle(w, x => x.open);
    check('inbox 11 Ctrl K 알림 opens it over a black room with light text, and the room behind is out of reach', s.open && s.bg === 'black' && /243, ?241, ?236/.test(s.fg) && !s.solio, s);
    await capture(w, 'inbox-dark-1440');
    for (const [W, Hh] of [[1180, 820], [960, 680], [800, 700], [640, 453], [390, 844]]) { await sizeTo(w, W, Hh); s = await read(w); check('inbox 12 over a room at ' + W + ' the head does not overlap', noHit(s) && !s.wide, { hits: s.hits }); await capture(w, 'inbox-dark-' + W); }
    await sizeTo(w, 1440, 900);
    // 13. Tab은 알림함과 머리 줄(그 아래 「‹ 더 보기 | 알림」 줄 포함)만 돈다(가려진 방의 단추를 밟지 않는다)
    const tabbed = [];
    for (let i = 0; i < 40; i++) { await key(w, 'Tab'); tabbed.push(await w.js("(()=>{const a=document.activeElement;return a.closest('[data-room=\"solio-inbox\"]')?'in':a.closest('.here')||a.closest('[data-places-nav]')||a.closest('.portal-window-bar')||a.closest('[data-office-subnav]')?'head':a.className||a.tagName;})()")); }
    check('inbox 13 Tab walks only the inbox and the head (the three places stay reachable)', tabbed.every(x => x === 'in' || x === 'head') && tabbed.includes('in') && tabbed.includes('head'), { odd: tabbed.filter(x => x !== 'in' && x !== 'head').slice(0, 5) });
    // 14. 펼침을 열면 알림함은 가려지고, 닫으면 다시 선다
    await w.js("document.querySelector('#portal-entry .here-orb').focus();true");
    await click(w, q('.here-orb')); await until(w, x => x.fan); await wait(400);
    s = await read(w);
    const fanHide = !s.open;
    await key(w, 'Escape'); await wait(500);
    s = await settle(w, x => x.open);
    check('inbox 14 the SOLIO list hides it while open, and it is back after Esc', fanHide && s.open, { fanHide, s });
    // 15. 배너와 조용한 시간 설정: 설정 방의 「알림」 줄이 펴진 채 열리고, 닫으면 알림함으로 돌아온다
    await w.js("(()=>{const b=[...document.querySelectorAll('#portal-entry .ib-foot button')].find(x=>x.textContent==='배너와 조용한 시간 설정');b.focus();b.click();return true;})()");
    s = await settle(w, x => x.settings && !x.open);
    await wait(1100);
    const note = await w.js("(()=>{const b=document.querySelector('#portal-entry [data-room=settings] button.row[data-key=notice]');const a=document.activeElement;const r=b?.getBoundingClientRect(),c=b?.closest('.room')?.getBoundingClientRect();return {opened:b?.classList.contains('opened'),focus:a===b,inView:!!r&&!!c&&r.top>=c.top-1&&r.bottom<=c.bottom-30};})()");
    check('inbox 15 배너와 조용한 시간 설정 opens the settings room at its 알림 row', s.settings && note.opened && note.focus && note.inView, { s, note });
    await capture(w, 'inbox-settings-1440');
    await click(w, q('[data-office-subnav] .subnav-back'));
    s = await settle(w, x => x.open);
    check('inbox 15b 돌아가기 comes back to the inbox', s.open && s.focus === 'head', s);
    // 15c. 줄을 펴 둔 설정 방 위에서 열어도 Esc 한 번에 닫히고, 그 줄은 펴진 채 남는다
    await w.js("(()=>{const b=[...document.querySelectorAll('#portal-entry .ib-foot button')].find(x=>x.textContent==='배너와 조용한 시간 설정');b.focus();b.click();return true;})()");
    await settle(w, x => x.settings && !x.open); await wait(700);
    await overHere(w); await settle(w, x => x.open && !x.settings); await wait(300);
    await key(w, 'Escape');
    s = await settle(w, x => !x.open && x.settings, 12);
    const kept = await w.js("document.querySelector('#portal-entry [data-room=settings] button.row[data-key=notice]').classList.contains('opened')");
    check('inbox 15c over a room with an open line one Esc closes the inbox and that line stays open', !s.open && s.settings && kept && s.focus === 'place:more', { open: s.open, settings: s.settings, kept, focus: s.focus });
    await click(w, q('[data-office-subnav] .subnav-back'));
    await settle(w, x => !x.settings && !x.open);
    await openInbox(w);
    // 16. 사업계획서 결과로
    await w.js("(()=>{[...document.querySelectorAll('#portal-entry .ib-row')].find(x=>x.textContent.includes('심사가 끝났습니다')).click();return true;})()");
    s = await settle(w, x => x.biz && !x.open);
    check('inbox 16 the review line opens AI 심사 in 내 가게', s.biz && !s.open && s.places === 'oneclick|more|setup*', s);
    // 17. 사무실(AI 직원) 위에서 열었다 닫아도 사무실은 그대로다(펼친 줄과 쓰던 글이 남는다). AI 직원은 Ctrl K로 연다
    const g17 = await goRoom(w, 'office', 'inbox 17');
    s = await settle(w, x => x.office);
    const watch1 = (await calls(w)).filter(c => /office-watch/.test(c)).length;
    await overHere(w);
    await click(w, q('[data-office-subnav] .subnav-back')); s = await settle(w, x => !x.open);
    check('inbox 17 the office stays as it was behind it', g17.ok && s.office && /^place:/.test(s.focus) && (await calls(w)).filter(c => /office-watch/.test(c)).length === watch1, s);
  } finally { w.win.destroy(); }

  // 나. 손님 판의 회원: 빈 때, 못 불러온 때
  w = await enter({ subs: subsOf([row('r-open', {})]) }, { v: 1, base: now - D, log: [], on: {}, read: {}, ver: '0.4.95' });
  try {
    let s = await toMore(w);
    check('inbox 20 with nothing new the 알림 row only says what it keeps', s.line === '지난 7일 동안 일어난 일' && !s.lit && noHit(s), s);
    await openInbox(w);
    s = await settle(w, x => x.open && x.head === '아직 알림이 없습니다.');
    check('inbox 21 the empty inbox says what will come here', s.rows.length === 0 && s.then.startsWith('구독 한도나 사업계획서 심사처럼 알려 드릴 일이 생기면 여기에 남깁니다.') && s.foot.join('|') === '배너와 조용한 시간 설정', s);
    await capture(w, 'inbox-empty-1440');
    await sizeTo(w, 390, 844);
    s = await read(w); check('inbox 21b empty at 390', noHit(s) && !s.wide, s.hits);
    await capture(w, 'inbox-empty-390');
    await sizeTo(w, 1440, 900);
    await w.js("window.__orbFixture.setBizplan({ok:false,code:'STORAGE'});true");
    s = await settle(w, x => x.fail.includes('다시 불러오기'));
    check('inbox 22 when a room cannot be read it says so and offers to read it again', s.head === 'AI 심사 소식을 불러오지 못했습니다.' && s.fail === '다시 불러오기' && s.then === '다시 불러오면 알림을 이어서 보여 드립니다.', s);
    await capture(w, 'inbox-failed-1440');
    const before = (await calls(w)).filter(c => c === 'bizplan-snapshot').length;
    await w.js("(()=>{const b=document.querySelector('#portal-entry .ib-fail .ib-btn');b.focus();return true;})()");
    await key(w, 'Return'); await wait(300);
    check('inbox 22b 다시 불러오기 reads again and the focus stays in the inbox', (await calls(w)).filter(c => c === 'bizplan-snapshot').length > before && /^(arg:|head)/.test((await read(w)).focus || ''), {});
  } finally { w.win.destroy(); }

  // 다. 많을 때: 스무 줄까지 보이고 나머지는 접는다
  const many = { available: true, departments: office.departments, assignments: {}, sessions: [], tasking: { tasks: Array.from({ length: 34 }, (_, i) => task({ id: 'qa-m' + i, status: i % 3 ? 'completed' : 'failed', reason: i % 3 ? null : 'PROVIDER', prompt: `${i + 1}번째 문의에 답장 쓰고 견적표 붙이기`, answer: '초안을 썼습니다.', updatedAt: iso(i % 3 ? 25 * H + i * 3 * H : 76 * H + i * H) })) } };
  w = await enter({ subs: subsOf([row('r-open', {})]), office: many }, { v: 1, base: now - 70 * H, log: [], on: {}, read: {}, ver: '0.4.95' });
  try {
    await toMore(w);
    let s = await settle(w, x => /^새 알림 \d\d건$/.test(x.line || ''));
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('inbox 30 a two-digit number fits its row at 390', /^새 알림 \d\d건$/.test(s.line || '') && noHit(s) && !s.wide, { line: s.line, hits: s.hits });
    await capture(w, 'inbox-many-button-390');
    await sizeTo(w, 1440, 900);
    await openInbox(w);
    s = await settle(w, x => x.open && x.rows.length === 20);
    check('inbox 31 twenty lines stand grouped by day and the rest is folded', s.rows.length === 20 && /^지난 알림 \d+개 더 보기$/.test(s.foot[0]) && s.days.length > 1, { days: s.days, foot: s.foot });
    await capture(w, 'inbox-many-1440');
    await w.js("document.querySelector('#portal-entry [data-room=\"solio-inbox\"] [data-orb-arg=\"more\"]').focus();true");
    await key(w, 'Return');
    s = await settle(w, x => x.rows.length > 20);
    check('inbox 32 더 보기 opens the rest and the focus goes to the first new line', s.rows.length === 34 && s.foot.join('|') === '배너와 조용한 시간 설정' && s.focus === 'arg:' + s.rows[20].key, { n: s.rows.length, focus: s.focus });
    await capture(w, 'inbox-many-1440-all');
  } finally { w.win.destroy(); }
};
