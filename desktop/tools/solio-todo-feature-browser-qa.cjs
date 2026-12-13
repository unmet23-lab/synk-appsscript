'use strict';
// 새 방의 일감 잇기(12-03): 사무실 기능 줄(개발부 「오픈소스」 조사관)에서 사람 손이 남은 일이 솔리오 첫 화면 「한 번에 처리」에 서는 실제 Chromium 흐름.
//   ORB_QA_ONLY=todo-feat node desktop/tools/orb-face-browser-qa.cjs <결과 폴더>
// 첫 화면은 원클릭 콕핏이고(12-06 2축), 사무실의 하위 탭 「일감 확인」을 누르면 조사관이 고른 것이 카드로 서며(1440 · 390), 꽉 찬 단추 「오픈소스에서 보기」가 사무실 안의 조사관 화면을 연다.
// 일 맡기기가 없는 판(손님 판)에서는 기능 판을 읽지 않는다. 자료는 모두 지어낸 것이다(공개 저장소).
// 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
module.exports = async function checkSolioTodoFeature({ open, boot, signedIn, subsNone, until, wait, capture, check, calls, goRoom }) {
  const DEV = 'qd-dev', READ_ID = '20261203T010000Z-0f8e2b44-1c5d-4c5e-9d7b-1a2b3c4d0003';
  const now = Date.now();
  const card = (id, extra = {}) => ({ id, name: id.replace(/^gh:/, ''), url: 'https://github.com/' + id.slice(3), source: 'github', where: '저녁 묶음 사진을 올리기 전에', how: '사진 배경을 한 번에 지운다.', gain: '사진 손질이 빨라진다',
    effort: '하', risks: ['설치'], quote: 'Remove photo backgrounds in one command', license: { name: 'MIT', label: '상업 이용 됨', says: 'MIT · GitHub에 적힌 코드 라이선스' },
    numbers: { stars: 4210, weekStars: 380, pushed: '2026-11-29', ageDays: 410 }, heavyGb: null, owner: 'ok', plan: 'ok', planWhy: '', ...extra });
  const oss = { broken: false, notice: null, unseen: true, last: null, plan: null,
    list: { about: { work: '동네 꽃집에서 남은 꽃을 묶음으로 배달합니다.', make: '', tools: '' }, own: { work: true, make: false, tools: false }, level: 2, hidden: [], noticed: true },
    read: { id: READ_ID, at: now - 50 * 60e3, level: 2, providers: ['claude'], summary: '', collected: {}, filteredLine: '', filtered: [], hot: [],
      fit: [card('gh:qa/bg-cut'), card('gh:qa/flower-tags', { name: 'qa/flower-tags', where: '꽃 이름표를 뽑을 때' })], dropped: [] } };
  const board = (tasking = true) => ({ available: true, departments: [{ id: DEV, name: '개발부', folder: 'C:\\qa\\코드\\꽃마중' }, { id: 'qd-plan', name: '기획부', folder: 'C:\\qa\\문서\\기획' }],
    sessions: [], assignments: {}, settings: { view: 'tilted', manualCap: null }, roots: { claude: [], codex: [], added: [] }, ...(tasking ? { tasking: { tasks: [] } } : {}), features: { oss: { [DEV]: oss } } });

  const read = w => w.js(`(()=>{const $=s=>document.querySelector('#portal-entry '+s),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const card=$('[data-room="solio-todo"]'),oss=$('[data-off-oss]');
    const cut=[...document.querySelectorAll('#portal-entry [data-room="solio-todo"] *')].filter(x=>vis(x)&&x.children.length===0&&x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).overflow!=='visible').map(x=>x.textContent.slice(0,30));
    return {card:vis(card),where:$('[data-todo-where]')?.textContent||'',say:$('[data-todo-say]')?.textContent||'',then:$('[data-todo-then]')?.textContent||'',
      acts:card?[...$('[data-todo-acts]').children].map(b=>(b.className==='todo-main'?'*':'')+b.textContent):[],left:$('[data-todo-left]')?.textContent||'',
      oss:vis(oss),ossSay:oss?.querySelector('.oss-say')?.firstChild?.textContent||'',focusInOss:!!oss&&oss.contains(document.activeElement),
      cut,wide:document.documentElement.scrollWidth>innerWidth+1};})()`);
  const settle = async (w, ok, tries = 60, ms = 80) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  const sizeTo = async (w, W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const featureReads = async w => (await calls(w)).filter(c => c.startsWith('office-feature-snapshot:'));
  // 12-13 메뉴 정리 1단계: 첫 화면은 오늘이다(원클릭 콕핏과 머리 축 탭은 빠졌다). 일감 확인은 Ctrl K로 연다
  const todayFirst = w => w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]');return !!r&&!r.closest('[hidden]')&&r.getClientRects().length>0&&!!r.querySelector('[data-td]')&&document.querySelector('#portal-entry .orb-stage').dataset.prog==='oneclick';})()");

  // 1. 개발판(일 맡기기가 켜진 판): 첫 화면은 오늘이고, Ctrl K로 연 「일감 확인」에 조사관이 고른 것이 카드로 선다
  let w = await open();
  try {
    await boot(w, { subs: subsNone, office: board(true) }, { restore: signedIn('none') });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    let ck = false;
    for (let i = 0; i < 60 && !ck; i++) { ck = await todayFirst(w); if (!ck) await wait(80); }
    const g = await goRoom(w, 'todo', 'todo-feat 1');
    let s = await settle(w, x => x.card && x.where === '오픈소스');
    check('todo-feat 1 Solio opens on 오늘, and Ctrl K 일감 확인 shows the 오픈소스 card with what to do next and two buttons',
      ck && g.ok && s.card && s.where === '오픈소스' && /계획 맡기기를 기다립니다/.test(s.say) && /맨 위 것부터 읽고/.test(s.then) && s.acts.join('|') === '*오픈소스에서 보기|봤어요' && !s.cut.length && !s.wide, s);
    // 2026-12-07: 사무실 칸은 먼저 사무실 원클릭을 열고, 그 04 줄이 기획부의 공모전 조사관 판도 읽는다. 그래도 줄이 서지 않는 부서 · 기능의 판은 읽지 않는다
    check('todo-feat 1b the first screens read only the boards whose lines stand (개발부 오픈소스, and 기획부 공모전 for the 사무실 원클릭 04 line)', (await featureReads(w)).every(c => c === 'office-feature-snapshot:oss:' + DEV || /^office-feature-snapshot:contests:/.test(c)) && (await featureReads(w)).some(c => c === 'office-feature-snapshot:oss:' + DEV), await featureReads(w));
    await sizeTo(w, 1440, 900);
    await capture(w, 'todo-feat-card-1440');
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('todo-feat 2 at 390 the card text is not cut and the page does not scroll sideways', s.card && !s.cut.length && !s.wide, s);
    await capture(w, 'todo-feat-card-390');
    await sizeTo(w, 1440, 900);
    // 2. 꽉 찬 단추가 사무실 안의 조사관 화면을 연다. 초점은 그 화면에 있다
    await w.js(`(()=>{const b=document.querySelector('#portal-entry [data-todo-acts] .todo-main');if(!b)return false;b.focus();b.click();return true;})()`);
    s = await settle(w, x => x.oss && x.ossSay);
    check('todo-feat 3 「오픈소스에서 보기」 opens the 조사관 screen inside 사무실 with focus in it', s.oss && !!s.ossSay && s.focusInOss, s);
    await capture(w, 'todo-feat-opened-1440');
  } finally { w.win.destroy(); }

  // 3. 손님 판(일 맡기기가 없는 판): 기능 판을 읽지 않고 카드도 없다
  w = await open();
  try {
    await boot(w, { subs: subsNone, office: board(false) }, { restore: signedIn('none') });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    await wait(1500);
    const g = await goRoom(w, 'todo', 'todo-feat 4');
    const s = await settle(w, x => x.card);
    check('todo-feat 4 a board without tasking reads no feature board and 일감 확인 shows no 오픈소스 card', g.ok && s.card && (await featureReads(w)).length === 0 && s.where !== '오픈소스', { s, g, reads: await featureReads(w) });
  } finally { w.win.destroy(); }
};
