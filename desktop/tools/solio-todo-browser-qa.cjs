'use strict';
// 솔리오 첫 화면(「한 번에 처리」 카드 더미)의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=todo).
// 설계: docs/디자인/솔리오_첫화면_20261201/README.md 「앱에 옮길 때」(유호님 12-01 「추천대로 가」), 카드 규칙은 docs/디자인/솔리오_한번에처리_20261124/README.md.
// 들어오자마자 1순위 카드가 서고, 오른쪽(좁은 창은 아래)에 오늘 솔리오가 끝낸 일이 늦은 시각부터 선다. 「메일에 넣어 열기」로 견적 답장을 넘기고,
// 「SOLIO ⌄」 펼침의 방 목록과 머리의 「일감 · 사무실」 젤리 홈으로 오가며, 다 끝내면 「오늘 손이 갈 일은 다 끝냈습니다.」까지 간다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
module.exports = async function checkSolioTodo({ open, boot, signedIn, until, wait, click, key, capture, check, calls, visits = null, health = null }) {
  const now = Date.now(), H = 3600e3, D = 864e5, iso = ms => new Date(now - ms).toISOString();
  // 오늘 안의 시각만 쓴다(자정 가까이 돌려도 「오늘 끝낸 일」이 비지 않게, 지난 시각은 오늘 0시 뒤로 자른다)
  const midnight = new Date(now); midnight.setHours(0, 0, 30, 0);
  const today = ms => new Date(Math.max(now - ms, midnight.getTime())).toISOString();
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', plan: 'max_20x', email: 'work@example.com', live: { readAt: now - 5 * 60e3, weekly: { usedPercent: 30, resetsAt: now + 3 * D } }, ...extra });
  const relog = row('r-relog', { plan: 'pro', email: 'home@example.com', state: 'needs-login', live: { readAt: now - 9 * H } });
  const subsOf = rows => ({ ok: true, seq: 1, checking: false, check: { at: Math.max(now - 5 * 60e3, midnight.getTime()) }, usage: { accounts: {} }, prices: null, rows });
  const subs = subsOf([row('r-open', { email: 'work@example.com' }), row('r-gpt', { service: 'gpt', label: 'Codex', email: 'lab@example.com', live: { readAt: now - 5 * 60e3, weekly: { usedPercent: 60, resetsAt: now + 7 * H } } }), relog]);
  const task = extra => ({ provider: 'codex', status: 'completed', reason: null, answer: '', canOpenTerminal: false, prompt: '일', departmentName: '견적부', createdAt: iso(3 * H), updatedAt: today(H), ...extra });
  const office = {
    available: true, departments: [{ id: 'qd-quote', name: '견적부', folder: 'C:\\qa\\견적' }, { id: 'qd-plan', name: '기획부', folder: 'C:\\qa\\기획' }, { id: 'qd-dev', name: '개발부', folder: 'C:\\qa\\개발' }], assignments: {},
    sessions: [{ id: 'sess-qa-work-01', cwd: 'C:\\qa\\견적', kind: 'work', ago: 20e3 }],
    tasking: { tasks: [
      task({ id: 'qa-quote', quoteSource: { parentId: 'qa-mail', subject: '12월 행사 촬영 견적', from: '한가람 <gaeram@example.com>', date: iso(26 * H) }, quoteOutcome: 'draft', answer: '안녕하세요. 문의하신 촬영 견적을 보내 드립니다.', updatedAt: today(47 * 60e3) }),
      task({ id: 'qa-paused', status: 'paused', prompt: '주간 보고 쓰기', updatedAt: iso(2 * H) }),
      task({ id: 'qa-run', status: 'running', prompt: '랜딩 페이지 고치기' }),
      // 오늘 AI 직원이 끝낸 일(「오늘 솔리오가 끝낸 일」에 선다)
      task({ id: 'qa-done-1', provider: 'claude', departmentName: '개발부', prompt: '랜딩 페이지 버튼 색 고치기', answer: '버튼 색을 브랜드 노랑으로 바꿨습니다.', updatedAt: today(18 * 60e3) }),
      task({ id: 'qa-done-2', provider: 'claude', departmentName: '개발부', prompt: '가격표 쪽 오타 찾기', answer: '오타 세 곳을 고쳤습니다.', updatedAt: today(31 * 60e3) }),
      task({ id: 'qa-done-3', departmentName: '견적부', prompt: '지난달 견적 문의 정리', answer: '문의 12통을 표로 정리했습니다.', updatedAt: today(64 * 60e3) }),
      task({ id: 'qa-oss', provider: 'claude', departmentId: 'qd-dev', departmentName: '개발부', feature: 'oss', answer: '이번 주 쓸 만한 오픈소스 3개를 골랐습니다. 후보 99개를 읽었습니다.', updatedAt: today(82 * 60e3) }),
    ] },
  };
  const backup = { ok: true, available: true, view: 'status', status: { state: 'safe', lastBackupAt: today(96 * 60e3), folders: 3, bytes: 13314398618, proof: { at: today(110 * 60e3), result: 'passed' }, writtenAt: today(96 * 60e3) } };
  const w = await open();
  const q = sel => '#portal-entry ' + sel;
  const read = () => w.js(`(()=>{const $=s=>document.querySelector('#portal-entry '+s),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const card=$('[data-room="solio-todo"]'),a=document.activeElement,done=$('[data-todo-done]'),seg=$('[data-orb-seg]'),stage=$('.orb-stage');
    const box=el=>{const b=el?.getBoundingClientRect();return b&&b.width?{l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom)}:null;};
    return {bar:vis($('[data-todo-bar]')),go:vis($('[data-todo-go]'))?$('[data-todo-go]').textContent:null,lobby:stage.dataset.lobby||'',
      card:vis(card),clear:card.classList.contains('clear'),rank:$('[data-todo-rank]').textContent,why:$('[data-todo-why]').textContent,where:$('[data-todo-where]').textContent,
      say:$('[data-todo-say]').textContent,then:$('[data-todo-then]').textContent,out:vis($('[data-todo-out]'))?$('[data-todo-out]').textContent:'',
      acts:[...$('[data-todo-acts]').children].map(b=>(b.className==='todo-main'?'*':'')+b.textContent),note:$('[data-todo-note]').textContent,left:$('[data-todo-left]').textContent,
      foot:vis($('[data-todo-foot]')),stop:document.body.textContent.includes('그만하기'),backs:[...document.querySelectorAll('#portal-entry .todo-back')].filter(vis).length,
      done:vis(done),doneN:$('[data-done-n]').textContent,doneRows:[...document.querySelectorAll('#portal-entry [data-done-list] li')].map(li=>li.textContent.replace(/\\s+/g,' ').trim()),
      doneAll:vis($('[data-done-all]'))?$('[data-done-all]').textContent:'',doneAi:vis($('[data-done-ai]'))?$('[data-done-ai]').textContent:'',
      seg:vis(seg)?[...seg.querySelectorAll('[role="tab"]')].map(b=>(b.getAttribute('aria-selected')==='true'?'*':'')+b.textContent):null,
      jelly:vis(seg)?(()=>{const j=seg.querySelector('.jelly').getBoundingClientRect(),b=seg.querySelector('[aria-selected="true"]').getBoundingClientRect();return Math.abs(j.left-b.left)<2&&Math.abs(j.width-b.width)<2;})():null,
      cardBox:box(card),doneBox:box(done),nameBox:box($('.here-name')),segBox:box(seg),
      focus:a&&card.contains(a)?a.textContent:a?.matches?.('[data-todo-go]')?'bar':a?.tagName||null,
      rooms:[...document.querySelectorAll('#portal-entry .room')].filter(vis).map(r=>r.dataset.room),feature:vis($('[data-off-feature]')),
      fanRooms:[...document.querySelectorAll('#portal-entry .fan-room')].map(b=>(b.getAttribute('aria-current')==='page'?'*':'')+b.querySelector('.fan-rn').textContent)};})()`);
  const sizeTo = async (W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const settle = async (ok, tries = 60, ms = 80) => { let s = await read(); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(); } return s; };
  try {
    await boot(w, { subs, office, backup, ...(visits ? { visits } : {}), ...(health ? { health } : {}) }, { restore: signedIn('none'), fold: true });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    // 복사는 숨은 시험 창에서 권한이 막혀 실패한다. 그 길은 컨트롤러 시험이 보고, 여기서는 쓰인 글만 받아 둔다
    await w.js("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__qaCopied=t;}}});true");

    // 1. 누르지 않아도 1순위 카드가 첫 화면이다. 오른쪽에 오늘 끝낸 일, 머리에 일감 · 사무실 젤리 홈. 「그만하기」는 없다
    let s = await settle(x => x.card && x.say.startsWith('한가람') && x.done && x.seg);
    check('first 1 the first-screen card stands without a press, with what goes out, the finished list beside it and the 일감 · 사무실 groove',
      s.card && s.lobby === 'todo' && !s.bar && s.rank === '1순위' && s.why === '고객이 기다립니다' && s.say === '한가람님의 견적 문의에 보낼 답장 초안이 있습니다.'
      && s.out === '나가는 것gaeram@example.com 앞으로 답장 한 통이 나갑니다. 첨부는 없고, 보내기는 메일 프로그램에서 누릅니다.'
      && s.acts.join('|') === '*메일에 넣어 열기|초안 복사|사무실에서 보기' && s.backs === 2 && !s.stop
      && s.done && s.doneN === '8' && s.doneRows.length === 6 && s.doneAll === '끝낸 일 모두 보기8' && s.doneAi === 'AI 직원 둘이 일하고 있습니다.'
      && s.seg?.join('|') === '*일감|사무실', s);
    check('first 1b the finished list runs latest first and the card sits left of it at 1440', s.doneBox && s.cardBox && s.doneBox.l >= s.cardBox.r + 40 && s.doneBox.t <= s.cardBox.t + 4
      && s.doneRows.map(r => r.slice(0, 5)).every((t, i, a) => i === 0 || a[i - 1] >= t) && s.doneRows.some(r => r.includes('구독 계정 3개의 남은 양을 읽었습니다.')), s);
    await capture(w, 'first-card-1440');
    // 2. 좁은 창(390): 끝낸 일은 카드 아래에 선다. 앱 최소 창(960×680)과 그 150%(640×453)에서도 뒤 카드가 「SOLIO」에 닿지 않는다
    const deckClear = () => w.js("(()=>{const n=document.querySelector('#portal-entry .here-name').getBoundingClientRect(),g=document.querySelector('#portal-entry [data-orb-seg]');const sb=g&&!g.hidden?g.getBoundingClientRect():null;return [...document.querySelectorAll('#portal-entry .todo-back')].filter(b=>getComputedStyle(b).display!=='none'&&b.getClientRects().length).every(b=>{const r=b.getBoundingClientRect();return (r.top>=n.bottom+4||r.left>=n.right+4)&&(!sb||r.top>=sb.bottom+4||r.left>=sb.right+4);});})()");
    await sizeTo(390, 844);
    s = await read();
    check('first 2 at 390 the finished list stands under the card, and the stacked cards clear the SOLIO name and the groove', s.doneBox && s.cardBox && s.doneBox.t >= s.cardBox.b && (await deckClear()), s);
    await capture(w, 'first-card-390');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-todo-wrap]');r.scrollTop=r.scrollHeight;return true;})()");
    await capture(w, 'first-card-390-down');
    await w.js("document.querySelector('#portal-entry [data-todo-wrap]').scrollTop=0;true");
    for (const [W, Hh] of [[1180, 820], [960, 680], [640, 453]]) { await sizeTo(W, Hh); const clear = await deckClear(); check('first 2b the stacked cards clear the SOLIO name and the groove at ' + W, clear, { W }); await capture(w, 'first-card-' + W); }
    await sizeTo(1440, 900);

    // 3. 끝낸 일 모두 보기 · 줄을 누르면 자세히
    await click(w, q('[data-done-all]'));
    s = await settle(x => x.doneRows.length === 8);
    await w.js("document.querySelector('#portal-entry [data-done-row]')?.click();true");
    await wait(120);
    const more = await w.js("(()=>{const b=document.querySelector('#portal-entry [data-done-row]');return b?{open:b.getAttribute('aria-expanded'),more:b.querySelector('.done-more')?.hidden===false?b.querySelector('.done-more').textContent:''}:null;})()");
    check('first 3 모두 보기 shows all eight and a row with more opens in place', s.doneRows.length === 8 && s.doneRows.some(r => r.includes('업무 폴더 3개의 백업을 확인했습니다.')) && s.doneAll === '접기' && more?.open === 'true' && !!more.more, { s, more });
    await capture(w, 'first-done-all-1440');
    await click(w, q('[data-done-all]'));
    await w.js("document.querySelector('#portal-entry [data-done-row][aria-expanded=\"true\"]')?.click();true");

    // 4. 「메일에 넣어 열기」: 본체에 맡긴 일 번호만 보내고, 꽉 찬 단추가 「보냈어요」가 된다. 보냈어요로 끝내면 끝낸 일 맨 위에 선다
    await w.js("document.querySelector('#portal-entry .todo-main')?.focus();true");
    await key(w, 'Return');
    s = await settle(x => x.acts[0] === '*보냈어요');
    const c4 = await calls(w);
    check('first 4 메일에 넣어 열기 asks the main side with the task id only and 보냈어요 becomes the filled button',
      c4.includes('office-task-action:qa-quote:mailDraft') && s.acts.join('|') === '*보냈어요|메일에 넣어 열기|초안 복사|사무실에서 보기' && s.note === '메일 프로그램에 답장을 넣었습니다. 보낸 뒤 「보냈어요」를 눌러 주세요.', { s, calls: c4.filter(c => c.startsWith('office-task')) });
    await capture(w, 'first-mailed-1440');
    await key(w, 'Return');
    s = await settle(x => x.say.startsWith('「주간 보고'));
    check('first 5 보냈어요 moves on to the next card and the finished list gains that line on top', s.card && s.say === '「주간 보고 쓰기」 일이 멈춰 있습니다.' && s.doneN === '9' && s.doneRows[0].includes('한가람님께 견적 답장을 보냈습니다.'), s);

    // 6. 「SOLIO ⌄」 펼침: 공간 아래에 솔리오의 방 목록. 펼친 동안 노란 로비는 꺼지고 카드는 숨는다
    await click(w, q('.here-name'));
    s = await settle(x => x.fanRooms.length > 0 && x.lobby === '');
    await wait(500);
    const want = ['*일감', '구독', '원클릭', ...(visits ? ['방문자 분석'] : []), ...(health ? ['계정 건강'] : []), '사업계획서'];
    check('first 6 the fan lists Solio’s rooms with 일감 marked, 사업계획서 included and no 사무실, and the lobby steps aside', s.fanRooms.join('|') === want.join('|') && s.lobby === '' && !s.card, s);
    await capture(w, 'first-fan-1440');
    // 사업계획서: 사무실 기획부의 작업 화면이 열리고 젤리 홈이 「사무실」이다
    await w.js("[...document.querySelectorAll('#portal-entry .fan-room')].find(b=>b.textContent.startsWith('사업계획서'))?.click();true");
    s = await settle(x => x.rooms.includes('solio-office') && x.feature);
    check('first 7 사업계획서 opens the 기획부 plan screen in the office room', s.rooms.includes('solio-office') && s.feature && s.seg?.join('|') === '일감|*사무실' && s.lobby === '', s);
    await capture(w, 'first-bizplan-1440');
    // 8. 젤리 홈: 일감 → 카드, 사무실 → 지금 사무실 방 그대로
    await w.js("document.querySelector('#portal-entry [data-orb-seg] [data-orb-arg=\"work\"]').click();true");
    s = await settle(x => x.card && x.lobby === 'todo');
    check('first 8 일감 in the groove comes back to the card', s.card && s.lobby === 'todo' && s.seg?.join('|') === '*일감|사무실' && s.say === '「주간 보고 쓰기」 일이 멈춰 있습니다.', s);
    await w.js("document.querySelector('#portal-entry [data-orb-seg] [data-orb-arg=\"office\"]').click();true");
    s = await settle(x => x.rooms.includes('solio-office') && !x.feature);
    s = await settle(x => x.jelly === true, 30, 60);
    check('first 8b 사무실 opens today’s office room as it is, and the jelly pill sits under the chosen tab', s.rooms.includes('solio-office') && !s.card && s.seg?.join('|') === '일감|*사무실' && s.jelly === true && s.lobby === '' && s.bar && s.go === '다음 일', s);
    await capture(w, 'first-office-1440');
    await w.js("document.querySelector('#portal-entry [data-orb-seg] [data-orb-arg=\"work\"]').click();true");
    s = await settle(x => x.card && x.lobby === 'todo');

    // 9. 다시 시작은 그 자리에서 맡긴 일 동작을 부른다. 다시 로그인한 계정이 줄에서 빠지면 다 끝냈다
    await w.js("document.querySelector('#portal-entry .todo-main')?.click();true");
    s = await settle(x => x.say.startsWith('Claude home'), 80, 80);
    check('first 9 다시 시작 runs the office task action in place and the line moves on', (await calls(w)).includes('office-task-action:qa-paused:resume') && s.say === 'Claude home 계정에 다시 로그인해야 합니다.' && s.acts.join('|') === '*계정 관리 열기', s);
    await w.js(`window.__orbFixture.setSubs(${JSON.stringify(subsOf([row('r-open', { email: 'work@example.com' }), row('r-relog', { plan: 'pro', email: 'home@example.com' })]))})`);
    s = await settle(x => x.clear && x.jelly === true, 80, 100);
    check('first 10 with nothing left the card gives way to one sentence and a second line, and the finished list keeps today’s work',
      s.clear && s.jelly === true && s.say === '오늘 손이 갈 일은 다 끝냈습니다.' && /새 일이 생기면 여기에 섭니다\.$/.test(s.then) && s.acts.length === 0 && !s.foot && s.done && s.doneRows.some(r => r.includes('Claude home 계정에 다시 로그인했습니다.')) && !s.doneAi, s);
    await capture(w, 'first-clear-1440');
    await sizeTo(390, 844);
    await capture(w, 'first-clear-390');
    await sizeTo(1440, 900);
    check('first 11 Esc does not fold the first screen', await (async () => { await key(w, 'Escape'); const x = await read(); return x.card && x.lobby === 'todo'; })());
  } finally {
    w.win.destroy();
  }
};
