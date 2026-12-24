'use strict';
// 솔리오 오늘에서 하루 일을 끝까지 끝내는 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=todo).
// 2026-12-15 한 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md)으로 고쳐 썼다. 옛 「일감 확인」 카드 더미에서 하던 일은 오늘의 줄에서 그대로 한다. 여기서 보는 것:
//   가. 견적 답장을 메일로 넘기고 「보냈어요」로 끝내기, 멈춘 일을 그 자리에서 다시 시작하기, 다시 로그인한 계정이 줄에서 빠지기, 다 끝난 말
//   나. 그렇게 끝낸 일이 더 보기의 「알림」에 그날 바로 서기
//   다. AI 심사 판(tests/fixtures/solio-bizplan-result-v1.json, 본체를 가짜 서버로 돌려 만든 그래놀라 예시)을 얹으면 사람이 정할 곳이 줄로 서고, 그 줄에서 연 방이 그 문장을 밝혀 보이기
//   라. PDF 계획서로 끝까지 간 결과
// 목록과 자세히의 모양, 자판, 좁은 창, 자리 셋과 펼침은 solio-today-browser-check.cjs가 본다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const { C, look, settle: still } = require('./solio-today-browser-check.cjs').kit;

module.exports = async function checkSolioTodo({ open, boot, signedIn, until, wait, key, capture, check, calls, visits = null, goRoom, pressReachable }) {
  const now = Date.now(), H = 3600e3, D = 864e5, iso = ms => new Date(now - ms).toISOString();
  // 오늘 안의 시각만 쓴다(자정 가까이 돌려도 오늘 끝낸 일이 비지 않게, 지난 시각은 오늘 0시 뒤로 자른다)
  const midnight = new Date(now); midnight.setHours(0, 0, 30, 0);
  const today = ms => new Date(Math.max(now - ms, midnight.getTime())).toISOString();
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', plan: 'max_20x', email: 'work@example.com', live: { readAt: now - 5 * 60e3, weekly: { usedPercent: 30, resetsAt: now + 3 * D } }, ...extra });
  const relog = row('r-relog', { plan: 'pro', email: 'home@example.com', state: 'needs-login', live: { readAt: now - 9 * H } });
  const subsOf = rows => ({ ok: true, seq: 1, checking: false, check: { at: Math.max(now - 5 * 60e3, midnight.getTime()) }, usage: { accounts: {} }, prices: null, rows });
  const subs = subsOf([row('r-open', { email: 'work@example.com' }), row('r-gpt', { service: 'gpt', label: 'Codex', email: 'lab@example.com', live: { readAt: now - 5 * 60e3, weekly: { usedPercent: 60, resetsAt: now + 7 * H } } }), relog]);
  const task = extra => ({ provider: 'codex', status: 'completed', reason: null, answer: '', canOpenTerminal: false, prompt: '일', departmentName: '견적부', createdAt: iso(3 * H), updatedAt: today(H), ...extra });
  const QUOTE = task({ id: 'qa-quote', quoteSource: { parentId: 'qa-mail', subject: '12월 행사 촬영 견적', from: '한가람 <gaeram@example.com>', date: iso(26 * H) }, quoteOutcome: 'draft', answer: '안녕하세요. 문의하신 촬영 견적을 보내 드립니다.', updatedAt: today(47 * 60e3) });
  const PAUSED = task({ id: 'qa-paused', status: 'paused', prompt: '주간 보고 쓰기', updatedAt: iso(2 * H) });
  const REST = [
    task({ id: 'qa-run', status: 'running', prompt: '랜딩 페이지 고치기' }),
    // 오늘 AI 직원이 끝낸 일. 오늘의 줄로 서지 않고 알림에 선다
    task({ id: 'qa-done-1', provider: 'claude', departmentName: '개발부', prompt: '랜딩 페이지 버튼 색 고치기', answer: '버튼 색을 브랜드 노랑으로 바꿨습니다.', updatedAt: today(18 * 60e3) }),
    task({ id: 'qa-done-2', provider: 'claude', departmentName: '개발부', prompt: '가격표 쪽 오타 찾기', answer: '오타 세 곳을 고쳤습니다.', updatedAt: today(31 * 60e3) }),
  ];
  const officeOf = tasks => ({
    available: true, departments: [{ id: 'qd-quote', name: '견적부', folder: 'C:\\qa\\견적' }, { id: 'qd-plan', name: '기획부', folder: 'C:\\qa\\기획' }, { id: 'qd-dev', name: '개발부', folder: 'C:\\qa\\개발' }], assignments: {},
    sessions: [{ id: 'sess-qa-work-01', cwd: 'C:\\qa\\견적', kind: 'work', ago: 20e3 }],
    // 이름에 「개발」이 든 부서에는 오픈소스 조사관 기능 판이 붙는다(office-oss-model attachesOss). 판이 없으면 앱이 「한 곳을 읽지 못했습니다」를 정확히 말하므로 조용한 판(우리 일을 적었고, 조사한 적 없음)을 둔다
    features: { oss: { 'qd-dev': { broken: false, notice: null, unseen: false, read: null, last: null, plan: { state: 'none' }, list: { about: { work: '꽃집 홈페이지를 만듭니다', make: '', tools: '' }, own: { work: true, make: false, tools: false }, level: 2, hidden: [], noticed: true } } } },
    tasking: { tasks },
  });
  const backup = { ok: true, available: true, view: 'status', now: iso(0), engine: { installed: true, version: '0.8.1', host: true }, feed: { state: 'available', version: '0.8.1' }, oneclick: null, space: null, app: null,
    status: { state: 'safe', lastBackupAt: today(96 * 60e3), nextRunAt: iso(-30 * 60e3), folders: 3, bytes: 13314398618, proof: { at: today(110 * 60e3), result: 'passed' }, writtenAt: today(96 * 60e3), attention: [] }, update: { available: null, phase: 'idle' }, install: { phase: 'idle' } };
  const REPLY = '문의 1건에 답하기', RESUME = '「주간 보고 쓰기」 다시 시작하기';
  const TEAM = '사업계획서 「팀 구성」 항목 보태기', GROW = '사업계획서 「성장 전략」 항목 보태기', WHY = '사업계획서 「성장 전략」 문장 근거 확인하기';

  const w = await open();
  const titles = s => s.rows.map(r => r.title);
  const idOf = (s, title) => s.rows.find(r => r.title === title)?.id || '';
  const btnOf = (s, text) => s.detail?.btns.find(b => b.text === text) || null;
  const see = async (ok, tries = 70, ms = 90) => { let s = await look(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await look(w); } await still(w); return s; };
  const press = async id => { await still(w); return !!id && pressReachable(w, C(id)); };
  // 그 제목의 줄을 고르고 자세히의 단추를 누른다. 목록과 자세히에 실제로 보이는 것만 누른다
  const choose = async title => { const id = idOf(await look(w), title); return !!id && press('row:' + id); };
  const pushBtn = async text => press(btnOf(await look(w), text)?.id);
  const place = async k => pressReachable(w, `#portal-entry [data-places-nav] .place[data-orb-arg="${k}"]`);
  const sizeTo = async (W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  // AI 심사 방
  const biz = () => w.js(`(()=>{const $=s=>document.querySelector('#portal-entry '+s),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const box=el=>{const b=el?.getBoundingClientRect();return b&&b.width?{l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom)}:null;};
    const r=$('[data-room="solio-bizplan"]'),sc=r?.querySelector('.sbz'),li=r?.querySelector('.sbz-human li.on'),c=sc?.getBoundingClientRect(),l=li?.getBoundingClientRect(),sn=$('[data-office-subnav]');
    return {open:vis(r),kind:r?.querySelector('.sbz-col')?.dataset.kind||'',back:vis(r?.querySelector('.sbz-back')),on:li&&c?{say:li.querySelector('.sbz-line')?.textContent||'',inView:l.top>=c.top-1&&l.bottom<=c.bottom+1}:null,
      box:box(r),head:box(vis(sn)?sn:$('[data-places-nav]')),rooms:[...document.querySelectorAll('#portal-entry .room')].filter(vis).map(x=>x.dataset.room),heading:$('[data-orb-heading]').textContent,W:innerWidth,H:innerHeight,doc:document.documentElement.scrollWidth};})()`);
  const bizSee = async (ok, tries = 80, ms = 100) => { let v = await biz(); for (let i = 0; i < tries && !ok(v); i++) { await wait(ms); v = await biz(); } await still(w); return v; };
  // 알림의 줄: 맨 위부터 글만
  const inboxSays = () => w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=\"solio-inbox\"]');if(!r||r.closest('[hidden]')||!r.getClientRects().length)return null;return [...r.querySelectorAll('.ib-row .ib-say')].map(x=>x.textContent);})()");

  try {
    await boot(w, { subs, office: officeOf([QUOTE, PAUSED, ...REST]), backup, inspect: 'clean', site: 'ok', ...(visits ? { visits } : {}) }, { restore: signedIn('none'), fold: true });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    // 복사는 숨은 시험 창에서 권한이 막혀 실패한다. 그 길은 조정기 시험이 보고, 여기서는 쓰인 글만 받아 둔다
    await w.js("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__qaCopied=t;}}});true");

    // 1. 기다리는 손님이 맨 앞이고, 멈춘 일과 다시 로그인할 계정이 뒤에 선다. 돌고 있는 일과 끝난 일은 줄로 서지 않는다
    let s = await see(x => x.today && x.rows.length >= 3 && !/모으는 중/.test(x.head.join(' ')));
    check('todo 1 the waiting customer stands first, then the stopped job and the login; running and finished jobs never stand as rows',
      s.rows[0]?.title === REPLY && s.rows[0].line === '한가람님 견적 문의' && titles(s).includes(RESUME) && titles(s).some(t => /다시 로그인하기$/.test(t)) && !s.rows.some(r => /랜딩|가격표/.test(r.title + r.line)) && s.count === s.rows.length, { head: s.head, rows: s.rows });
    // 2. 받는 사람과 첨부를 누르기 전에 말한다. 노란 단추는 「메일에 넣어 열기」 하나다
    const p2 = await choose(REPLY);
    s = await see(x => x.detail?.h === REPLY);
    check('todo 2 the reply says who it goes to and what is attached before anything is pressed, with 메일에 넣어 열기 as the one yellow button',
      p2 && s.detail?.note === 'gaeram@example.com 앞으로 답장 한 통이 나갑니다. 첨부는 없고, 보내기는 메일 프로그램에서 누릅니다.' && s.detail.btns.map(b => (b.go ? '*' : '') + b.text).join('|') === '*메일에 넣어 열기|초안 복사|보냈어요|AI 직원에서 보기|오늘은 넘기기' && s.yellow.length === 1, s.detail);
    // 3. 메일에 넣어 열기: 본체에는 맡긴 일 번호만 간다. 잠깐 뒤 노란 단추가 저절로 「보냈어요」로 옮겨 간다(다시 누르지 않아도)
    const p3 = await pushBtn('메일에 넣어 열기');
    s = await see(x => btnOf(x, '보냈어요')?.go === true, 40, 80);
    const c3 = await calls(w);
    check('todo 3 메일에 넣어 열기 sends the task id only, and the yellow button moves to 보냈어요 by itself',
      p3 && c3.filter(c => c === 'office-task-action:qa-quote:mailDraft').length === 1 && btnOf(s, '보냈어요')?.go === true && !btnOf(s, '보냈어요').off && s.yellow.length === 1 && s.detail.note === '메일 프로그램에 답장을 넣었습니다. 보낸 뒤 「보냈어요」를 눌러 주세요.', { detail: s.detail, yellow: s.yellow, calls: c3.filter(c => c.startsWith('office-task')) });
    await capture(w, 'todo-mailed-1440');
    const p3b = await pushBtn('보냈어요');
    s = await see(x => x.rows.length > 0 && !titles(x).includes(REPLY));
    check('todo 3b 보냈어요 takes the row away, opens the next one and says what was finished with 되돌리기', p3b && !titles(s).includes(REPLY) && s.sel === idOf(s, RESUME) && s.toast.startsWith('한가람님께 견적 답장을 보냈습니다.') && /되돌리기/.test(s.toast), { rows: titles(s), sel: s.sel, toast: s.toast });
    // 4. 멈춘 일: 그 자리에서 다시 시작하면 본체의 맡긴 일 동작을 부른다. 일이 돌기 시작하면 줄에서 빠진다
    const p4 = (s.detail?.h === RESUME || await choose(RESUME)) && await pushBtn('다시 시작');
    await wait(300);
    await w.js('window.__orbFixture.setOffice(' + JSON.stringify(officeOf([QUOTE, { ...PAUSED, status: 'queued' }, ...REST])) + ');true');
    s = await see(x => x.rows.length > 0 && !titles(x).includes(RESUME));
    check('todo 4 다시 시작 runs the office task action in place and the row leaves once the job is moving', p4 && (await calls(w)).filter(c => c === 'office-task-action:qa-paused:resume').length === 1 && !titles(s).includes(RESUME), { rows: titles(s), toast: s.toast });
    // 5. 다시 로그인: 구독 방에서 로그인하고 오면 줄이 저절로 빠지고 오늘이 끝난다
    const loginRow = s.rows.find(r => /다시 로그인하기$/.test(r.title));
    const p5 = !!loginRow && await press('row:' + loginRow.id);
    s = await see(x => x.detail?.h === loginRow?.title);
    check('todo 5 the login row names the account to log in again', p5 && JSON.stringify(s.detail).includes('home') && s.detail.btns[0]?.go === true, s.detail);
    await w.js(`window.__orbFixture.setSubs(${JSON.stringify(subsOf([row('r-open', { email: 'work@example.com' }), row('r-relog', { plan: 'pro', email: 'home@example.com' })]))})`);
    s = await see(x => x.today && x.rows.length === 0, 90, 100);
    // 이 계정은 전체 점검을 한 번도 하지 않았다. 「다 끝났습니다」가 아니라 첫 점검이 언제인지 말한다(시각 낱말은 밤 11시를 넘기면 바뀐다)
    check('todo 6 with nothing left 오늘 says when the first check runs and shows the checks', s.rows.length === 0 && /^준비를 마쳤습니다\. .*첫 점검을 합니다\.$/.test(s.head.join(' ')) && s.detail?.kind === 'fine' && s.sel === 'fine', { head: s.head, sub: s.sub, rows: s.rows, kind: s.detail?.kind, foot: s.foot });
    await capture(w, 'todo-clear-1440');

    // 7. 그렇게 끝낸 일이 더 보기의 「알림」에 그날 바로 선다
    const p7 = await place('more') && await pressReachable(w, '#portal-entry [data-room=solio-more] .mo-row[data-orb-arg="inbox"]');
    let says = null;
    for (let i = 0; i < 40 && !says?.length; i++) { says = await inboxSays(); await wait(80); }
    check('todo 7 the work finished on 오늘 stands in 알림 the same day, next to what the AI staff finished',
      p7 && ['한가람님께 견적 답장을 보냈습니다.', '「주간 보고 쓰기」 일을 다시 시작했습니다.', '「랜딩 페이지 버튼 색 고치기」 일을 끝냈습니다.', '「가격표 쪽 오타 찾기」 일을 끝냈습니다.'].every(x => says?.includes(x)), { says });
    await capture(w, 'todo-finished-inbox-1440');
    await key(w, 'Escape'); await wait(300);
    const p7b = await place('oneclick');
    s = await see(x => x.today);
    check('todo 7b Esc and the 오늘 tab come back to the finished day', p7b && s.today && s.rows.length === 0, { today: s.today, rows: s.rows });

    // 8. AI 심사 판이 오면 사람이 정할 곳이 줄로 선다
    const plan = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'fixtures', 'solio-bizplan-result-v1.json'), 'utf8'));
    plan.view.read.at = now - 40 * 60e3;
    await w.js(`window.__orbFixture.setBizplan(${JSON.stringify(plan)})`);
    s = await see(x => x.rows.length >= 3, 80, 100);
    check('todo 8 what a person has to settle in the plan stands as rows named as things to do', titles(s).join('|') === [GROW, TEAM, WHY].join('|') && s.count === 3, { rows: s.rows });
    const p8 = await choose(GROW);
    s = await see(x => x.detail?.h === GROW);
    check('todo 8b its detail offers AI 심사에서 보기 first and 채웠어요 to finish it', p8 && s.detail?.btns.map(b => (b.go ? '*' : '') + b.text).join('|') === '*AI 심사에서 보기|채웠어요|오늘은 넘기기', s.detail);
    await capture(w, 'bizplan-row-1440');
    // 9. 줄에서 연 AI 심사 방은 그 문장을 밝혀 보인다. 판 2부터 작은 탭 대신 머리 아래 「‹ 내 가게 | AI 심사」 줄 아래에 선다
    const p9 = await pushBtn('AI 심사에서 보기');
    let b = await bizSee(x => x.open && x.on?.inView);
    s = await look(w);
    check('todo 9 AI 심사에서 보기 opens AI 심사 on that line, lit and in view, under 「‹ 내 가게 | AI 심사」',
      p9 && b.open && b.kind === 'result' && b.on?.say === '사업계획서의 「성장 전략」 항목이 빈약합니다.' && b.on.inView && !b.back && b.heading === 'AI 심사' && b.rooms.join('|') === 'solio-bizplan' && s.places[2] === 'setup*' && s.subnav?.back === '내 가게' && s.subnav.here === 'AI 심사' && b.box.t >= b.head.b - 1, { b, subnav: s.subnav, places: s.places });
    await capture(w, 'bizplan-from-row-1440');
    await sizeTo(390, 844);
    // 창을 줄이면 그 줄이 방 아래로 밀린다. 사람이 내리듯 그 줄이 보이게 내린 뒤 찍는다
    await w.js("(()=>{const li=document.querySelector('#portal-entry .room-bizplan .sbz-human li.on'),sc=document.querySelector('#portal-entry .room-bizplan .sbz');if(li&&sc){const t=li.getBoundingClientRect().top-sc.getBoundingClientRect().top;sc.scrollTop+=t-Math.round(sc.clientHeight/3);}return true;})()");
    b = await biz();
    check('todo 9b at 390 the lit line fits in the room and the room ends inside the window', b.open && b.on?.inView && b.box.b <= b.H && b.box.t >= b.head.b - 1 && b.doc <= b.W, b);
    await capture(w, 'bizplan-from-row-390');
    await sizeTo(1440, 900);
    // 10. 오늘로 돌아오면 고르던 줄 그대로다. 채웠어요를 누르면 빠지고 다음 줄이 열린다
    const p10 = await place('oneclick');
    s = await see(x => x.today && x.rows.length === 3);
    check('todo 10 back on 오늘 the same row is still chosen', p10 && s.sel === idOf(s, GROW) && s.detail?.h === GROW, { sel: s.sel, h: s.detail?.h });
    const p10b = await pushBtn('채웠어요');
    s = await see(x => x.rows.length === 2);
    check('todo 10b 채웠어요 takes the row away, opens the next one and offers 되돌리기', p10b && titles(s).join('|') === TEAM + '|' + WHY && s.sel === idOf(s, TEAM) && /되돌리기/.test(s.toast), { rows: titles(s), sel: s.sel, toast: s.toast });

    // 11. Ctrl K의 AI 심사: 결과 한 장이 선다. 방은 작은 탭 아래에서 창 끝까지 찬다
    const g11 = await goRoom(w, 'bizplan', 'todo 11');
    b = await bizSee(x => x.open && x.kind === 'result');
    check('todo 11 Ctrl K AI 심사 opens the result sheet and the room fills from the small tabs to the bottom', JSON.stringify(g11.path) === '["palette:bizplan"]' && b.open && b.kind === 'result' && !b.back && b.box.t >= b.head.b - 1 && b.box.b === b.H && b.box.l === 0 && b.box.r === b.W, { g11, b });
    await capture(w, 'bizplan-result-1440');
    await sizeTo(390, 844);
    b = await biz();
    check('todo 11b at 390 the room sits under the small tabs and ends inside the window', b.open && b.box.t >= b.head.b - 1 && b.box.b <= b.H && b.doc <= b.W, b);
    await capture(w, 'bizplan-result-390');
    await sizeTo(1440, 900);
    const c11 = await calls(w);
    check('todo 12 opening and leaving the room never acted on the plan', !c11.some(c => c.startsWith('bizplan-act:') || c === 'bizplan-drop') && c11.filter(c => c === 'bizplan-snapshot').length >= 3, { n: c11.filter(c => c.startsWith('bizplan')).length });

    // 13. PDF 계획서로 끝까지 간 결과(tests/fixtures/solio-bizplan-result-pdf-v1.json, 본체를 가짜 서버로 돌려 만든 판):
    //     고친 문장을 PDF에 넣지 못하므로 받기 단추 대신 직접 옮길 곳을 말하고, 「직접 정할 것」은 PDF를 만든 원본 파일을 가리킨다
    const pdfPlan = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'fixtures', 'solio-bizplan-result-pdf-v1.json'), 'utf8'));
    await w.js(`window.__orbFixture.setBizplan(${JSON.stringify(pdfPlan)})`);
    await wait(1800);
    await goRoom(w, 'bizplan', 'todo 13');
    b = await bizSee(x => x.open && x.kind === 'result');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=\"solio-bizplan\"]');if(!r.querySelector('.sbz-human'))r.querySelector('[data-act=\"human\"]')?.click();return true;})()");
    await wait(400);
    // 방 안(.sbz)만 내린다. scrollIntoView는 가린 바깥 층까지 밀어 올려 머리 줄이 사라진 채 찍혔다
    const downToHuman = "(()=>{const r=document.querySelector('#portal-entry [data-room=\"solio-bizplan\"]'),sc=r&&r.querySelector('.sbz'),h=r&&r.querySelector('.sbz-human');if(sc&&h)sc.scrollTop+=h.getBoundingClientRect().top-sc.getBoundingClientRect().top-24;return true;})()";
    const pdfRead = () => w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room="solio-bizplan"]'),sc=r?.querySelector('.sbz');if(!r||!sc)return null;
      return {save:!!r.querySelector('[data-act="save"]'),none:[...r.querySelectorAll('.sbz-card > .sbz-line')].map(x=>x.textContent)[0]||'',
        human:[...r.querySelectorAll('.sbz-human li .sbz-line')].map(x=>x.textContent),tags:[...new Set([...r.querySelectorAll('.sbz-human .sbz-tag')].map(x=>x.textContent))],word:/Word에서/.test(r.textContent),preview:/미리 보기/.test(r.textContent),
        wide:document.documentElement.scrollWidth>innerWidth+1||sc.scrollWidth>sc.clientWidth+1};})()`);
    let pr = await pdfRead();
    check('todo 13 a PDF plan result offers no 받기 button, says where to copy the fixes, and points 직접 정할 것 at the file that made the PDF',
      b.open && pr && !pr.save && pr.none === 'PDF에는 고친 문장을 바로 넣지 못해 새 파일을 만들지 않습니다. 고칠 문장은 아래 「직접 정할 것」에 모았습니다.'
        && pr.human.some(x => /PDF를 만든 원본 파일에서 직접 고쳐야 합니다\.$/.test(x)) && pr.tags.join('|') === '지금 문장|고친 문장' && !pr.word && !pr.preview && !pr.wide, pr);
    await capture(w, 'bizplan-pdf-result-1440');
    await w.js(downToHuman);
    await wait(300);
    await capture(w, 'bizplan-pdf-human-1440');
    await sizeTo(390, 844);
    await wait(300);
    pr = await pdfRead();
    check('todo 13b at 390 the PDF result fits the width', pr && !pr.wide, pr);
    await w.js("document.querySelector('#portal-entry [data-room=\"solio-bizplan\"] .sbz').scrollTop=0;true");
    await wait(300);
    await capture(w, 'bizplan-pdf-result-390');
    await w.js(downToHuman);
    await wait(300);
    await capture(w, 'bizplan-pdf-human-390');
    await sizeTo(1440, 900);
    await place('oneclick');
    s = await see(x => x.today);
    const c13 = await calls(w);
    check('todo 14 looking at the PDF result never acted on the plan', s.today && !c13.some(c => c.startsWith('bizplan-act:') || c === 'bizplan-drop'), { n: c13.filter(c => c.startsWith('bizplan')).length });
  } finally {
    w.win.destroy();
  }
};
