'use strict';
// 솔리오 첫 화면(「한 번에 처리」 카드 더미)의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=todo).
// 설계: docs/디자인/솔리오_첫화면_20261201/README.md 「앱에 옮길 때」(유호님 12-01 「추천대로 가」), 카드 규칙은 docs/디자인/솔리오_한번에처리_20261124/README.md.
// 12-13 메뉴 정리 1단계(docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md): 솔리오의 첫 화면은 오늘이고 머리에는 축 탭도 하위 탭 줄도 없다.
// 일감 확인은 Ctrl K(또는 오늘의 「손님과 일」 묶음)로 열고, 거기에 1순위 카드가 서고 오른쪽(좁은 창은 아래)에 오늘 솔리오가 끝낸 일이 늦은 시각부터 선다.
// 카드 위에는 「‹ 오늘」 줄(지금 자리 「일감 확인」)이 선다. 「메일에 넣어 열기」로 견적 답장을 넘기고, 「SOLIO ⌄」 펼침과 Ctrl K, 「‹ 오늘」로 오가며,
// 다 끝내면 「오늘 손이 갈 일은 다 끝냈습니다.」까지 간다. 끝에는 사업계획서 원클릭 판(tests/fixtures/solio-bizplan-result-v1.json, 본체를 가짜 서버로 돌려 만든 그래놀라 예시)을 얹어
// 사람이 정할 곳이 카드에 서고, Ctrl K와 카드에서 사업계획서 방이 열리며, 카드 위에서 연 방은 「‹ 오늘」이 카드로 돌려보내는지 본다(bizplanBack, 설계 3-3절).
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
module.exports = async function checkSolioTodo({ open, boot, signedIn, until, wait, click, key, capture, check, calls, visits = null, health = null, goRoom, pressReachable }) {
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
    // 이름에 「개발」이 든 부서에는 오픈소스 조사관 기능 판이 붙는다(office-oss-model attachesOss). 판이 없으면 앱이 「사무실 일을 불러오지 못했습니다」를 정확히 말하므로,
    // 카드가 서지 않는 조용한 판(우리 일을 적었고, 조사한 적 없음)을 둔다. 없으면 끝 카드(first 10)가 「다 끝냈습니다」에 가지 못한다(12-06 QA 현행화)
    features: { oss: { 'qd-dev': { broken: false, notice: null, unseen: false, read: null, last: null, plan: { state: 'none' }, list: { about: { work: '꽃집 홈페이지를 만듭니다', make: '', tools: '' }, own: { work: true, make: false, tools: false }, level: 2, hidden: [], noticed: true } } } },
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
      doneAll:vis($('[data-done-all]'))?$('[data-done-all]').textContent:'',doneAi:vis($('[data-done-ai]'))?$('[data-done-ai]').textContent:'',team:vis($('[data-rail-team]'))?($('[data-rail-team] .team-say')?.textContent||''):'',
      seg:vis(seg)?[...seg.querySelectorAll('[role="tab"]')].filter(b=>!b.hidden).map(b=>(b.getAttribute('aria-selected')==='true'?'*':'')+b.textContent):null,
      place:vis($('[data-office-subnav]'))?{back:($('[data-office-subnav] .subnav-back')?.textContent||'').trim(),here:$('[data-office-subnav] .subnav-here')?.textContent||''}:null,
      subBox:vis($('[data-office-subnav]'))?box($('[data-office-subnav]')):null,todoHead:!!a?.matches?.('[data-todo-head]'),today:vis($('[data-room="solio-oneclick"]'))&&!!$('[data-room="solio-oneclick"] [data-td]'),
      jelly:vis(seg)?(()=>{const j=seg.querySelector('.jelly').getBoundingClientRect(),b=seg.querySelector('[aria-selected="true"]').getBoundingClientRect();return Math.abs(j.left-b.left)<2&&Math.abs(j.width-b.width)<2;})():null,
      cardBox:box(card),doneBox:box(done),nameBox:box($('.here-name')),segBox:box(seg),
      focus:a&&card.contains(a)?a.textContent:a?.matches?.('[data-todo-go]')?'bar':a?.tagName||null,
      rooms:[...document.querySelectorAll('#portal-entry .room')].filter(vis).map(r=>r.dataset.room),feature:vis($('[data-off-feature]')),
      biz:vis($('[data-room="solio-bizplan"]')),bizKind:$('[data-room="solio-bizplan"] .sbz-col')?.dataset.kind||'',bizHead:($('[data-room="solio-bizplan"] .sbz-h')?.textContent||''),
      bizBack:vis($('[data-room="solio-bizplan"] .sbz-back')),bizOn:(()=>{const li=$('[data-room="solio-bizplan"] .sbz-human li.on'),sc=$('[data-room="solio-bizplan"] .sbz');if(!li||!sc)return null;const r=li.getBoundingClientRect(),c=sc.getBoundingClientRect();return {say:li.querySelector('.sbz-line')?.textContent||'',inView:r.top>=c.top-1&&r.bottom<=c.bottom+1};})(),
      bizFade:(()=>{const r=$('[data-room="solio-bizplan"]');return r?getComputedStyle(r,'::before').opacity:'';})(),bizBox:box($('[data-room="solio-bizplan"]')),barBox:vis($('[data-todo-bar]'))?box($('[data-todo-bar]')):null,heading:document.querySelector('#portal-entry [data-orb-heading]').textContent,
      fanRooms:[...document.querySelectorAll('#portal-entry .fan-room')].map(b=>(b.getAttribute('aria-current')==='page'?'*':'')+b.querySelector('.fan-rn').textContent)};})()`);
  // 「‹ 오늘」: 오늘로 돌아간다. 카드 위에서 연 사업계획서 방이면 그 카드로 돌아간다
  const BACK = '#portal-entry [data-office-subnav] .subnav-back';
  const sizeTo = async (W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const settle = async (ok, tries = 60, ms = 80) => { let s = await read(); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(); } return s; };
  try {
    await boot(w, { subs, office, backup, ...(visits ? { visits } : {}), ...(health ? { health } : {}) }, { restore: signedIn('none'), fold: true });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    // 복사는 숨은 시험 창에서 권한이 막혀 실패한다. 그 길은 컨트롤러 시험이 보고, 여기서는 쓰인 글만 받아 둔다
    await w.js("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__qaCopied=t;}}});true");

    // 0. 첫 화면은 오늘이다(다크 기본이라 로비 덮개 없이 순흑 무대 위). 카드는 아직 서지 않고, 머리에는 축 탭도 「‹ 오늘」 줄도 없다
    let s = await settle(x => x.today);
    check('first 0 Solio opens on 오늘 with no head axis tabs, no 「‹ 오늘」 bar and no card yet', s.today && !s.card && !s.bar && s.lobby === '' && s.seg === null && s.place === null && s.rooms.join('|') === 'solio-oneclick', s);
    // 1. Ctrl K 「일감 확인」이면 1순위 카드가 선다. 오른쪽에 오늘 끝낸 일, 카드 위에 「‹ 오늘」 줄. 「그만하기」는 없다
    const g1 = await goRoom(w, 'todo', 'first 1');
    s = await settle(x => x.card && x.say.startsWith('한가람') && x.done && x.place);
    check('first 1 Ctrl K 일감 확인 opens the card with what goes out and the finished list beside it, with only the 「‹ 오늘」 bar above it',
      JSON.stringify(g1.path) === '["palette:todo"]' && s.card && s.lobby === 'todo' && !s.bar && s.rank === '1순위' && s.why === '고객이 기다립니다' && s.say === '한가람님의 견적 문의에 보낼 답장 초안이 있습니다.'
      && s.out === '나가는 것gaeram@example.com 앞으로 답장 한 통이 나갑니다. 첨부는 없고, 보내기는 메일 프로그램에서 누릅니다.'
      && s.acts.join('|') === '*메일에 넣어 열기|초안 복사|사무실에서 보기' && s.backs === 1 && !s.stop
      // 뒤 카드는 한 장만 선다(solio-lobby.css, 시안 A · B). 일하는 AI 직원 수는 오른쪽 「지금 돌아가는 내 팀」 카드가 말하고 끝낸 일 칸의 같은 줄은 접는다(카본 맹검 V1)
      && s.done && s.doneN === '8' && s.doneRows.length === 6 && s.doneAll === '끝낸 일 모두 보기8' && s.doneAi === '' && /^AI 직원 .+ 일하고 있습니다/.test(s.team)
      && s.seg === null && s.place?.back === '오늘' && s.place.here === '일감 확인'
      && s.subBox && s.cardBox && s.cardBox.t >= s.subBox.b, { g1, s });
    check('first 1b the finished list runs latest first and the card sits left of it at 1440', s.doneBox && s.cardBox && s.doneBox.l >= s.cardBox.r + 40 && s.doneBox.t <= s.cardBox.t + 4
      && s.doneRows.map(r => r.slice(0, 5)).every((t, i, a) => i === 0 || a[i - 1] >= t) && s.doneRows.some(r => r.includes('구독 계정 3개의 남은 양을 읽었습니다.')), s);
    await capture(w, 'first-card-1440');
    // 2. 좁은 창(390): 끝낸 일은 카드 아래에 선다. 앱 최소 창(960×680)과 그 150%(640×453)에서도 뒤 카드가 「SOLIO」에 닿지 않는다
    // 뒤 카드와 앞 카드가 「SOLIO」 이름과 「‹ 오늘」 줄 어느 것에도 닿지 않는다(그 줄은 창 폭 전체를 가로지르므로 그 아래에서 시작해야 한다). 젤리 탭은 12-13에 빠졌고 서면 그것도 본다
    const deckClear = () => w.js("(()=>{const n=document.querySelector('#portal-entry .here-name').getBoundingClientRect(),g=document.querySelector('#portal-entry [data-orb-seg]'),u=document.querySelector('#portal-entry [data-office-subnav]');const sb=g&&!g.hidden?g.getBoundingClientRect():null,ub=u&&!u.hidden&&u.getClientRects().length?u.getBoundingClientRect():null;return [...document.querySelectorAll('#portal-entry .todo-back'),document.querySelector('#portal-entry [data-room=solio-todo]')].filter(b=>b&&getComputedStyle(b).display!=='none'&&b.getClientRects().length).every(b=>{const r=b.getBoundingClientRect();return (r.top>=n.bottom+4||r.left>=n.right+4)&&(!sb||r.top>=sb.bottom+4||r.left>=sb.right+4)&&(!ub||r.top>=ub.bottom);});})()");
    const deckGeo = () => w.js("(()=>{const b=e=>{if(!e||!e.getClientRects().length)return null;const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)];};return {name:b(document.querySelector('#portal-entry .here-name')),seg:b(document.querySelector('#portal-entry [data-orb-seg]')),sub:b(document.querySelector('#portal-entry [data-office-subnav]')),backs:[...document.querySelectorAll('#portal-entry .todo-back')].filter(x=>getComputedStyle(x).display!=='none').map(b),card:b(document.querySelector('#portal-entry [data-room=solio-todo]')),W:innerWidth,H:innerHeight};})()");
    await sizeTo(390, 844);
    s = await read();
    check('first 2 at 390 the finished list stands under the card, and the stacked cards clear the SOLIO name and the 「‹ 오늘」 bar', s.doneBox && s.cardBox && s.doneBox.t >= s.cardBox.b && (await deckClear()), { s, geo: await deckGeo() });
    await capture(w, 'first-card-390');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-todo-wrap]');r.scrollTop=r.scrollHeight;return true;})()");
    await capture(w, 'first-card-390-down');
    await w.js("document.querySelector('#portal-entry [data-todo-wrap]').scrollTop=0;true");
    for (const [W, Hh] of [[1180, 820], [960, 680], [640, 453]]) { await sizeTo(W, Hh); const clear = await deckClear(); check('first 2b the stacked cards clear the SOLIO name and the 「‹ 오늘」 bar at ' + W, clear, { W, geo: await deckGeo() }); await capture(w, 'first-card-' + W); }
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

    // 6. 「SOLIO ⌄」 펼침: 공간 아래에 솔리오의 자리 목록(오늘 · 내 AI 세팅 · 사업계획서, fanPlaces). 일감 카드는 오늘의 자세히라 「오늘」이 지금 자리다. 펼친 동안 로비는 꺼지고 카드는 숨는다
    await click(w, q('.here-name'));
    s = await settle(x => x.fanRooms.length > 0 && x.lobby === '');
    await wait(500);
    const want = ['*오늘', '내 AI 세팅', '사업계획서'];
    check('first 6 the fan lists Solio’s places with 오늘 marked (the card is a detail of 오늘), and the lobby steps aside', s.fanRooms.join('|') === want.join('|') && s.lobby === '' && !s.card, s);
    await capture(w, 'first-fan-1440');
    // 7. 사업계획서: 모든 회원의 원클릭 방이 열린다(12-02). 12-13부터 입구는 펼침의 「사업계획서」와 Ctrl K다. 사무실 계정이어도 기획부 작업 화면이 아니고,
    //    방 위에는 「‹ 오늘」 줄(지금 자리 「사업계획서」)이 선다. 그 줄이 돌아가는 길이라 방 안의 「‹ 솔리오」는 숨는다
    const g7 = await goRoom(w, 'bizplan', 'todo 7');
    s = await settle(x => x.biz && x.bizKind === 'empty');
    check('first 7 Ctrl K 사업계획서 opens the one-click plan room, not the office plan screen, under the 「‹ 오늘」 bar',
      JSON.stringify(g7.path) === '["palette:bizplan"]' && s.biz && s.bizKind === 'empty' && s.rooms.join('|') === 'solio-bizplan' && !s.feature && !s.card && s.seg === null
      && s.place?.back === '오늘' && s.place.here === '사업계획서' && s.lobby === '' && s.heading === '사업계획서' && !s.bizBack && s.bizBox && s.subBox && s.bizBox.t >= s.subBox.b, { g7, s });
    await capture(w, 'first-bizplan-1440');
    // 8. 카드 위에서 연 사업계획서 방의 「‹ 오늘」은 그 카드로 돌아간다(초점은 카드 문장). Ctrl K 「AI 직원」은 지금 사무실 방 그대로이고, 거기서 「‹ 오늘」이면 오늘이다
    const p8 = await pressReachable(w, BACK);
    s = await settle(x => x.card && x.lobby === 'todo');
    check('first 8 「‹ 오늘」 from the plan room opened over the card comes back to the card, with the focus on its sentence', p8 && s.card && s.lobby === 'todo' && s.seg === null && s.place?.here === '일감 확인' && s.todoHead && s.say === '「주간 보고 쓰기」 일이 멈춰 있습니다.', s);
    const g8 = await goRoom(w, 'office', 'first 8b');
    s = await settle(x => x.rooms.includes('solio-office') && !x.feature);
    // 12-13 메뉴 정리 1단계(설계 3-1절)부터 머리의 「다음 일」 줄은 서지 않는다. 카드로 돌아가는 길은 「‹ 오늘」과 Ctrl K다
    check('first 8b Ctrl K AI 직원 opens today’s office room as it is, under the 「‹ 오늘」 bar (no 다음 일 bar in the header)', g8.ok && s.rooms.includes('solio-office') && !s.card && s.seg === null && s.place?.here === 'AI 직원' && s.lobby === '' && !s.bar, s);
    await capture(w, 'first-office-1440');
    const p8c = await pressReachable(w, BACK);
    s = await settle(x => x.today && !x.place);
    check('first 8c 「‹ 오늘」 from AI 직원 shows 오늘 with no bar above it and no card', p8c && s.today && !s.card && s.place === null && s.seg === null, s);
    const g8d = await goRoom(w, 'todo', 'first 8d');
    s = await settle(x => x.card && x.lobby === 'todo');

    // 9. 다시 시작은 그 자리에서 맡긴 일 동작을 부른다. 다시 로그인한 계정이 줄에서 빠지면 다 끝냈다
    await w.js("document.querySelector('#portal-entry .todo-main')?.click();true");
    s = await settle(x => x.say.startsWith('Claude home'), 80, 80);
    check('first 9 다시 시작 runs the office task action in place and the line moves on', (await calls(w)).includes('office-task-action:qa-paused:resume') && s.say === 'Claude home 계정에 다시 로그인해야 합니다.' && s.acts.join('|') === '*계정 관리 열기', s);
    await w.js(`window.__orbFixture.setSubs(${JSON.stringify(subsOf([row('r-open', { email: 'work@example.com' }), row('r-relog', { plan: 'pro', email: 'home@example.com' })]))})`);
    s = await settle(x => x.clear, 80, 100);
    check('first 10 with nothing left the card gives way to one sentence and a second line, and the finished list keeps today’s work',
      s.clear && s.say === '오늘 손이 갈 일은 다 끝냈습니다.' && /새 일이 생기면 여기에 섭니다\.$/.test(s.then) && s.acts.length === 0 && !s.foot && s.done && s.doneRows.some(r => r.includes('Claude home 계정에 다시 로그인했습니다.')) && !s.doneAi, s);
    await capture(w, 'first-clear-1440');
    await sizeTo(390, 844);
    await capture(w, 'first-clear-390');
    await sizeTo(1440, 900);
    check('first 11 Esc does not fold the first screen', await (async () => { await key(w, 'Escape'); const x = await read(); return x.card && x.lobby === 'todo'; })());

    // 12. 사업계획서 원클릭 판이 오면 사람이 정할 곳이 카드에 선다(a)
    const plan = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'fixtures', 'solio-bizplan-result-v1.json'), 'utf8'));
    plan.view.read.at = now - 40 * 60e3;
    await w.js(`window.__orbFixture.setBizplan(${JSON.stringify(plan)})`);
    s = await settle(x => x.card && x.where === '사업계획서', 80, 100);
    check('bizplan 12 the plan lines stand as cards with 사업계획서에서 보기 as the one filled button and 채웠어요 to finish it', s.card && s.where === '사업계획서' && s.say === '사업계획서의 「성장 전략」 항목이 빈약합니다.' && s.acts.join('|') === '*사업계획서에서 보기|채웠어요' && s.left === '남은 일 2개' && s.backs === 1 && s.lobby === 'todo', s);
    await capture(w, 'bizplan-card-1440');
    await sizeTo(390, 844);
    s = await read();
    check('bizplan 12b at 390 the plan card stands under the SOLIO name', s.card && s.where === '사업계획서' && s.cardBox && s.nameBox && s.cardBox.t >= s.nameBox.b && (await deckClear()), s);
    await capture(w, 'bizplan-card-390');
    await sizeTo(1440, 900);

    // 13. Ctrl K의 사업계획서: 결과 한 장이 서고, 펼침에서는 「사업계획서」가 지금 자리로 표시된다(b). 돌아가는 길은 「‹ 오늘」 줄이라 방 안의 「‹ 솔리오」는 숨는다
    const g13 = await goRoom(w, 'bizplan', 'bizplan 13');
    s = await settle(x => x.biz && x.bizKind === 'result');
    check('bizplan 13 Ctrl K 사업계획서 opens the result sheet, the room fills below the 「‹ 오늘」 bar and nothing else stands', JSON.stringify(g13.path) === '["palette:bizplan"]' && s.biz && s.bizKind === 'result' && !s.bizBack && s.bizFade === '0' && s.rooms.join('|') === 'solio-bizplan' && !s.card && s.lobby === '' && s.heading === '사업계획서'
      && s.place?.here === '사업계획서' && s.bizBox && s.nameBox && s.subBox && s.bizBox.t >= s.nameBox.b && s.bizBox.t >= s.subBox.b && s.bizBox.b === 900 && s.bizBox.l === 0 && s.bizBox.r === 1440 && !s.bar, s);
    await capture(w, 'bizplan-from-fan-1440');
    await click(w, q('.here-name'));
    const fanNow = (await settle(x => x.fanRooms.length > 0)).fanRooms;
    await click(w, q('.here-name'));
    await wait(500);
    check('bizplan 13b the fan marks 사업계획서 as here', fanNow.includes('*사업계획서') && fanNow.filter(r => r.startsWith('*')).length === 1, { fanNow });
    await sizeTo(390, 844);
    s = await read();
    check('bizplan 13c at 390 the room sits under the 「‹ 오늘」 bar and ends inside the window (no 다음 일 bar in the header)', s.biz && s.bizBox && s.nameBox && s.subBox && s.bizBox.t >= s.nameBox.b && s.bizBox.t >= s.subBox.b && s.bizBox.b <= 844 && !s.bar, s);
    await capture(w, 'bizplan-from-fan-390');
    await sizeTo(1440, 900);

    // 14. 카드가 선 채 Ctrl K로 연 방이므로 「‹ 오늘」은 카드 더미로 돌아오고 방은 닫힌다. 초점은 카드 문장이다(꽉 찬 단추로 보내면 다음 Enter가 그 일을 해 버린다)
    const p14 = await pressReachable(w, BACK);
    s = await settle(x => x.card && !x.biz);
    check('bizplan 14 「‹ 오늘」 comes back to the card stack (the room was opened over the card) with the focus on the card sentence', p14 && s.card && !s.biz && s.lobby === 'todo' && s.where === '사업계획서' && s.heading === '솔리오' && s.todoHead && s.place?.here === '일감 확인', s);

    // 15. 카드의 「사업계획서에서 보기」: 방이 열리고 그 줄이 「직접 정할 것」 목록에서 밝혀져 보인다(c)
    await click(w, q('.todo-main'));
    s = await settle(x => x.biz && x.bizOn && x.bizOn.inView, 80, 100);
    check('bizplan 15 사업계획서에서 보기 opens the room on that line, lit and in view', s.biz && s.bizKind === 'result' && s.bizOn?.say === '사업계획서의 「성장 전략」 항목이 빈약합니다.' && s.bizOn.inView && !s.bar && s.bizFade === '1', s);
    await capture(w, 'bizplan-from-card-1440');
    await sizeTo(390, 844);
    s = await settle(x => x.biz && x.bizOn);
    // 창을 줄이면 그 줄이 방 아래로 밀린다. 사람이 내리듯 그 줄이 보이게 내린 뒤 찍는다
    await w.js("(()=>{const li=document.querySelector('#portal-entry .room-bizplan .sbz-human li.on'),sc=document.querySelector('#portal-entry .room-bizplan .sbz');if(li&&sc){const t=li.getBoundingClientRect().top-sc.getBoundingClientRect().top;sc.scrollTop+=t-Math.round(sc.clientHeight/3);}return true;})()");
    s = await read();
    check('bizplan 15b at 390 the lit line fits in the room', s.biz && s.bizOn?.inView, s);
    await capture(w, 'bizplan-from-card-390');
    await sizeTo(1440, 900);

    // 16. 「‹ 오늘」로 카드에 돌아오면 다녀온 일은 줄 끝으로 가고 다음 일이 선다(d)
    check('bizplan 15c the room opened from the card stands under the 「‹ 오늘」 bar on 사업계획서', s.place?.here === '사업계획서' && !s.bizBack, s);
    await pressReachable(w, BACK);
    s = await settle(x => x.card && !x.biz);
    check('bizplan 16 back from the line through 「‹ 오늘」, the next plan line stands and the visited one goes to the end of this round', s.card && !s.biz && s.lobby === 'todo' && s.say === '사업계획서의 「팀 구성」 항목이 빈약합니다.' && s.left === '남은 일 2개', s);
    await capture(w, 'bizplan-back-1440');
    await sizeTo(390, 844);
    await capture(w, 'bizplan-back-390');
    await sizeTo(1440, 900);
    const c16 = await calls(w);
    check('bizplan 17 opening and leaving the room never acted on the plan', !c16.some(c => c.startsWith('bizplan-act:') || c === 'bizplan-drop') && c16.filter(c => c === 'bizplan-snapshot').length >= 3, { n: c16.filter(c => c.startsWith('bizplan')).length });

    // 18. PDF 계획서로 끝까지 간 결과(tests/fixtures/solio-bizplan-result-pdf-v1.json, 본체를 가짜 서버로 돌려 만든 판):
    //     고친 문장을 PDF에 넣지 못하므로 받기 단추 대신 직접 옮길 곳을 말하고, 「직접 정할 것」은 PDF를 만든 원본 파일을 가리킨다
    const pdfPlan = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'tests', 'fixtures', 'solio-bizplan-result-pdf-v1.json'), 'utf8'));
    await w.js(`window.__orbFixture.setBizplan(${JSON.stringify(pdfPlan)})`);
    await wait(1800);
    await goRoom(w, 'bizplan', 'bizplan 18');
    s = await settle(x => x.biz && x.bizKind === 'result');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-room=\"solio-bizplan\"]');if(!r.querySelector('.sbz-human'))r.querySelector('[data-act=\"human\"]')?.click();return true;})()");
    await wait(400);
    // 방 안(.sbz)만 내린다. scrollIntoView는 가린 바깥 층까지 밀어 올려 머리 줄이 사라진 채 찍혔다
    const downToHuman = "(()=>{const r=document.querySelector('#portal-entry [data-room=\"solio-bizplan\"]'),sc=r&&r.querySelector('.sbz'),h=r&&r.querySelector('.sbz-human');if(sc&&h)sc.scrollTop+=h.getBoundingClientRect().top-sc.getBoundingClientRect().top-24;return true;})()";
    const pdfRead = () => w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room="solio-bizplan"]'),sc=r?.querySelector('.sbz');if(!r||!sc)return null;
      return {save:!!r.querySelector('[data-act="save"]'),none:[...r.querySelectorAll('.sbz-card > .sbz-line')].map(x=>x.textContent)[0]||'',
        human:[...r.querySelectorAll('.sbz-human li .sbz-line')].map(x=>x.textContent),tags:[...new Set([...r.querySelectorAll('.sbz-human .sbz-tag')].map(x=>x.textContent))],word:/Word에서/.test(r.textContent),preview:/미리 보기/.test(r.textContent),
        wide:document.documentElement.scrollWidth>innerWidth+1||sc.scrollWidth>sc.clientWidth+1};})()`);
    let pr = await pdfRead();
    check('bizplan 18 a PDF plan result offers no 받기 button, says where to copy the fixes, and points 직접 정할 것 at the file that made the PDF',
      s.biz && pr && !pr.save && pr.none === 'PDF에는 고친 문장을 바로 넣지 못해 새 파일을 만들지 않습니다. 고칠 문장은 아래 「직접 정할 것」에 모았습니다.'
        && pr.human.some(x => /PDF를 만든 원본 파일에서 직접 고쳐야 합니다\.$/.test(x)) && pr.tags.join('|') === '지금 문장|고친 문장' && !pr.word && !pr.preview && !pr.wide, pr);
    await capture(w, 'bizplan-pdf-result-1440');
    await w.js(downToHuman);
    await wait(300);
    await capture(w, 'bizplan-pdf-human-1440');
    await sizeTo(390, 844);
    await wait(300);
    pr = await pdfRead();
    check('bizplan 18b at 390 the PDF result fits the width', pr && !pr.wide, pr);
    await w.js("document.querySelector('#portal-entry [data-room=\"solio-bizplan\"] .sbz').scrollTop=0;true");
    await wait(300);
    await capture(w, 'bizplan-pdf-result-390');
    await w.js(downToHuman);
    await wait(300);
    await capture(w, 'bizplan-pdf-human-390');
    await sizeTo(1440, 900);
    await pressReachable(w, BACK);
    s = await settle(x => !x.biz);
    const c18 = await calls(w);
    check('bizplan 19 looking at the PDF result never acted on the plan', !s.biz && !c18.some(c => c.startsWith('bizplan-act:') || c === 'bizplan-drop'), { n: c18.filter(c => c.startsWith('bizplan')).length });
  } finally {
    w.win.destroy();
  }
};
