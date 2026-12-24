'use strict';
// 새 방의 일감 잇기(12-03): 사무실 기능 줄(개발부 「오픈소스」 조사관)에서 사람 손이 남은 일이 솔리오 오늘의 줄로 서는 실제 Chromium 흐름.
//   ORB_QA_ONLY=todo-feat node desktop/tools/orb-face-browser-qa.cjs <결과 폴더>
// 2026-12-15 한 목록부터 첫 화면은 오늘이다. 조사관이 고른 것이 오늘의 줄로 서고(1440 · 390), 자세히의 노란 단추 「오픈소스에서 보기」가 AI 직원 방 안의 조사관 화면을 연다.
// 일 맡기기가 없는 판(손님 판)에서는 기능 판을 읽지 않는다. 자료는 모두 지어낸 것이다(공개 저장소).
// 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const { C, look, settle: still } = require('./solio-today-browser-check.cjs').kit;

module.exports = async function checkSolioTodoFeature({ open, boot, signedIn, subsNone, until, wait, capture, check, calls, pressReachable }) {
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

  // 조사관 화면(AI 직원 방 안)과 잘린 글
  const read = async w => ({ ...(await look(w)), ...(await w.js(`(()=>{const vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const oss=document.querySelector('#portal-entry [data-off-oss]');
    const cut=[...document.querySelectorAll('#portal-entry [data-room="solio-oneclick"] [data-tl] *')].filter(x=>vis(x)&&x.children.length===0&&x.scrollWidth>x.clientWidth+1&&!['visible','hidden'].includes(getComputedStyle(x).overflow)).map(x=>x.textContent.slice(0,30));
    return {oss:vis(oss),ossSay:oss?.querySelector('.oss-say')?.firstChild?.textContent||'',focusInOss:!!oss&&oss.contains(document.activeElement),cut,wide:document.documentElement.scrollWidth>innerWidth+1};})()`)) });
  const settle = async (w, ok, tries = 60, ms = 80) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } await still(w); return s; };
  const sizeTo = async (w, W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const featureReads = async w => (await calls(w)).filter(c => c.startsWith('office-feature-snapshot:'));
  const TITLE = '쓸 만한 오픈소스 읽어 보기', rowOf = s => s.rows.find(r => r.title === TITLE) || null;

  // 1. 개발판(일 맡기기가 켜진 판): 들어오자마자 조사관이 고른 것이 오늘의 줄로 선다
  let w = await open();
  try {
    await boot(w, { subs: subsNone, office: board(true) }, { restore: signedIn('none') });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    let s = await settle(w, x => x.today && !!rowOf(x));
    const picked = !!rowOf(s) && await pressReachable(w, C('row:' + rowOf(s).id));
    s = await settle(w, x => x.detail?.h === TITLE);
    check('todo-feat 1 the 오픈소스 result stands as a row on 오늘, and its detail says what to do with two buttons and a way to leave it for tomorrow',
      picked && s.today && s.prog === 'oneclick' && s.detail?.btns.map(b => (b.go ? '*' : '') + b.text).join('|') === '*오픈소스에서 보기|봤어요|오늘은 넘기기' && !s.cut.length && !s.wide, { row: rowOf(s), detail: s.detail, cut: s.cut });
    // 줄이 서지 않는 부서 · 기능의 판은 읽지 않는다
    check('todo-feat 1b 오늘 reads only the boards whose rows can stand (개발부 오픈소스, 기획부 공모전)', (await featureReads(w)).every(c => c === 'office-feature-snapshot:oss:' + DEV || /^office-feature-snapshot:contests:/.test(c)) && (await featureReads(w)).some(c => c === 'office-feature-snapshot:oss:' + DEV), await featureReads(w));
    await sizeTo(w, 1440, 900);
    await capture(w, 'todo-feat-row-1440');
    await sizeTo(w, 390, 844);
    // 좁은 창은 목록부터 선다(한 목록 3-1). 줄을 누르면 자세히가 한 장으로 열린다
    s = await settle(w, x => !x.open && !!rowOf(x));
    const listFirst = !s.open && !!rowOf(s), tapped = listFirst && await pressReachable(w, C('row:' + rowOf(s).id));
    s = await settle(w, x => x.open && x.detail?.h === TITLE);
    check('todo-feat 2 at 390 the list comes first, the row opens its detail, the text is not cut and the page does not scroll sideways', tapped && s.open && s.detail?.h === TITLE && !s.cut.length && !s.wide, { open: s.open, detail: s.detail, cut: s.cut, wide: s.wide });
    await capture(w, 'todo-feat-row-390');
    await sizeTo(w, 1440, 900);
    // 2. 노란 단추가 AI 직원 방 안의 조사관 화면을 연다. 초점은 그 화면에 있다
    const go = (await read(w)).detail?.btns.find(b => b.go);
    if (go) await pressReachable(w, C(go.id));
    s = await settle(w, x => x.oss && x.ossSay);
    check('todo-feat 3 「오픈소스에서 보기」 opens the 조사관 screen inside AI 직원 with focus in it', !!go && s.oss && !!s.ossSay && s.focusInOss, { go, oss: s.oss, ossSay: s.ossSay, focus: s.focus });
    await capture(w, 'todo-feat-opened-1440');
  } finally { w.win.destroy(); }

  // 3. 손님 판(일 맡기기가 없는 판): 기능 판을 읽지 않고 카드도 없다
  w = await open();
  try {
    await boot(w, { subs: subsNone, office: board(false) }, { restore: signedIn('none') });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    await wait(1500);
    const s = await settle(w, x => x.today && !/모으는 중/.test(x.head.join(' ')));
    check('todo-feat 4 a board without tasking reads no feature board and 오늘 shows no 오픈소스 row', s.today && (await featureReads(w)).length === 0 && !rowOf(s), { rows: s.rows, head: s.head, reads: await featureReads(w) });
  } finally { w.win.destroy(); }
};
