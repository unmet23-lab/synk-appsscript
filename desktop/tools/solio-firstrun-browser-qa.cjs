'use strict';
// 솔리오 「처음 안내」의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=firstrun).
// 설계: docs/디자인/솔리오_12월_20261201/README.md 원클릭 기준 3, 장면 renderer/solio-firstrun.mjs, 그리기 renderer/solio-firstrun-view.mjs.
// 합성 다리는 회원을 「이미 마친 회원」으로 두므로(orb-face-fixture.cjs) 들어오기 전에 그 값을 지워 처음 들어온 회원으로 본다.
//   가. 손님 판의 회원: 계획서와 이 PC 두 단계, 「이대로 시작」 뒤 넘긴 계획서가 앞 카드로 서고 끝낸 일 칸에 한 줄이 남는다. 설정에서 다시 연다
//   나. 개발판의 유호님 계정: AI 팀(장면 포함) · 이 PC · 켤 기능까지 네 단계, 「바꾸기」의 젤리 알약, 고른 대로 마친다
//   다. 계획서를 카드에 끌어 놓으면 원클릭 방으로 이어지고, 처음 안내는 「이대로 시작」 전까지 마치지 않는다
// 12-06 최종(92b9cb56ef): 첫 화면은 원클릭 콕핏이다. 처음 안내를 마치지 않은 회원에게는 콕핏 아래 고리 맨 앞에 「처음 안내 시작하기」가 서고,
// 그것을 누르면 사무실 하위 탭 「일감 확인」의 카드 더미 맨 앞에 처음 안내 카드가 선다(solio-oneclick-hub.mjs links, Fable 최종 F1)
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
module.exports = async function checkSolioFirstrun({ open, boot, signedIn, until, wait, click, key, capture, check, calls, goRoom, pressReachable }) {
  const ACCOUNT = '20000000-0000-4000-8000-000000000002', KEY = 'synk.solio.firstrun.' + ACCOUNT;
  const now = Date.now(), H = 3600e3, D = 864e5;
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', plan: 'max_20x', email: 'work@example.com', live: { readAt: now - 5 * 60e3, weekly: { usedPercent: 30, resetsAt: now + 3 * D } }, ...extra });
  const subs = { ok: true, seq: 1, checking: false, check: { at: now - 5 * 60e3 }, usage: { accounts: {} }, prices: null, rows: [row('r-open'), row('r-relog', { plan: 'pro', email: 'home@example.com', state: 'needs-login', live: { readAt: now - 9 * H } })] };
  const office = { available: true, departments: [{ id: 'qd-plan', name: '기획부', folder: 'C:\\qa\\기획' }], assignments: {}, sessions: [], tasking: { tasks: [] } };
  const backup = { ok: true, available: true, view: 'no-engine', now: new Date().toISOString(), engine: { installed: false, version: null }, status: null, feed: { state: 'available', version: '0.7.0' }, install: { phase: 'idle', progress: 0, code: null, mode: null }, oneclick: null, space: null, app: null };
  const q = sel => '#portal-entry ' + sel;
  const read = w => w.js(`(()=>{const $=s=>document.querySelector('#portal-entry '+s),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const fr=$('[data-firstrun]'),card=$('[data-room="solio-todo"]'),a=document.activeElement;
    const box=el=>{const b=el?.getBoundingClientRect();return b&&b.width?{l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom)}:null;};
    const steps=vis(fr)?[...fr.querySelectorAll('.fr-step')].map(li=>({id:li.dataset.step,no:li.querySelector('.fr-no')?.textContent||'',name:li.querySelector('.fr-name')?.textContent||'',value:li.querySelector('.fr-value')?.textContent||'',note:li.querySelector('.fr-note')?.textContent||'',
      act:li.querySelector('.fr-link')?.textContent||'',img:li.querySelector('.fr-img')?{src:li.querySelector('.fr-img').getAttribute('src'),loaded:li.querySelector('.fr-img').naturalWidth>0}:null,
      pick:li.querySelector('[role=radiogroup]')?[...li.querySelectorAll('[role=radio]')].map(b=>(b.getAttribute('aria-checked')==='true'?'*':'')+b.textContent):null,
      jelly:(()=>{const g=li.querySelector('[role=radiogroup]');if(!g)return null;const j=g.querySelector('.fr-jelly').getBoundingClientRect(),b=g.querySelector('[aria-checked=true]').getBoundingClientRect();return Math.abs(j.left-b.left)<2&&Math.abs(j.width-b.width)<2;})()})):[];
    return {fr:vis(fr),dragging:fr.classList.contains('dragging'),steps,say:vis(fr)?fr.querySelector('.fr-say')?.textContent||'':'',main:vis(fr)?fr.querySelector('[data-fr-main]')?.textContent||'':'',
      change:vis(fr)&&fr.querySelector('.fr-change')?{label:fr.querySelector('.fr-change').textContent,open:fr.querySelector('.fr-change').getAttribute('aria-expanded')}:null,fine:vis(fr)?fr.querySelector('.fr-fine')?.textContent||'':'',close:vis(fr)?fr.querySelector('.fr-close')?.textContent||'':'',tag:vis(fr)?fr.querySelector('.fr-meta span')?.textContent||'':'',text:vis(fr)?fr.innerText:'',
      card:vis(card),cardSay:$('[data-todo-say]').textContent,acts:[...$('[data-todo-acts]').children].map(b=>(b.className==='todo-main'?'*':'')+b.textContent),
      backs:[...document.querySelectorAll('#portal-entry .todo-back')].filter(vis).map(b=>b.querySelector('span').textContent),lobby:$('.orb-stage').dataset.lobby||'',
      doneRows:[...document.querySelectorAll('#portal-entry [data-done-list] li')].map(li=>li.textContent.replace(/\\s+/g,' ').trim()),
      biz:vis($('[data-room="solio-bizplan"]')),aside:[...document.querySelectorAll('#portal-entry .room-aside')].filter(vis).map(r=>r.dataset.room)[0]||null,
      focus:a?.dataset?.orbArg?'arg:'+a.dataset.orbArg:a?.hasAttribute?.('data-fr-head')?'fr-head':a?.matches?.('[data-todo-head]')?'todo-head':a?.tagName||null,
      frBox:box(fr),nameBox:box($('.here-name')),subBox:vis($('[data-office-subnav]'))?box($('[data-office-subnav]')):null,
      sub:vis($('[data-office-subnav]'))?[...document.querySelectorAll('#portal-entry [data-office-subnav] [data-orb-arg]')].filter(vis).map(b=>(b.getAttribute('aria-current')==='page'?'*':'')+b.dataset.orbArg):null,
      seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).map(b=>(b.getAttribute('aria-selected')==='true'?'*':'')+b.dataset.orbArg),heading:document.querySelector('#portal-entry [data-orb-heading]').textContent};})()`);
  const settle = async (w, ok, tries = 60, ms = 80) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  const sizeTo = async (w, W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const deckClear = w => w.js("(()=>{const n=document.querySelector('#portal-entry .here-name').getBoundingClientRect();return [...document.querySelectorAll('#portal-entry .todo-back')].filter(b=>getComputedStyle(b).display!=='none'&&b.getClientRects().length).every(b=>{const r=b.getBoundingClientRect();return r.top>=n.bottom+4||r.left>=n.right+4;})&&(()=>{const u=document.querySelector('#portal-entry [data-office-subnav]');if(!u||u.hidden||!u.getClientRects().length)return true;const ub=u.getBoundingClientRect().bottom;return [...document.querySelectorAll('#portal-entry .todo-back,#portal-entry [data-firstrun]')].filter(b=>getComputedStyle(b).display!=='none'&&b.getClientRects().length).every(b=>b.getBoundingClientRect().top>=ub);})();})()");
  // 처음 들어온 회원: 다리를 차리고, 「이미 마친 회원」 값을 지운 뒤에 로그인을 되살린다
  async function fresh(config, label) {
    const w = await open();
    await boot(w, { subs, ...config }, { fold: true });
    await w.js(`localStorage.removeItem(${JSON.stringify(KEY)});true`);
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    // 첫 화면은 콕핏이고, 아래 고리의 맨 앞이 「처음 안내 시작하기」다. 사람이 누르듯 손 밑에 있는 그 고리를 눌러 카드 더미로 간다
    const LINK = '#portal-entry [data-room=solio-oneclick] [data-ck-link="firstrun"]';
    let ck = null;
    for (let i = 0; i < 60; i++) { ck = await w.js(`(()=>{const r=document.querySelector('#portal-entry [data-room=solio-oneclick]'),l=[...(r?.querySelectorAll('[data-ck-link]')||[])];return {cockpit:!!r&&!r.closest('[hidden]')&&r.getClientRects().length>0,links:l.map(b=>b.dataset.ckLink),label:(l[0]?.textContent||'').trim(),fr:!!document.querySelector('#portal-entry [data-firstrun]')?.getClientRects().length};})()`); if (ck.cockpit && ck.links[0] === 'firstrun') break; await wait(80); }
    // 콕핏의 01(내 PC) 줄도 같은 진단을 읽는다. 처음 안내 카드가 더 읽는 횟수를 따로 세게 누르기 전의 수를 둔다
    w.pcBefore = (await calls(w)).filter(c => c === 'pc-snapshot').length;
    const pressed = await pressReachable(w, LINK);
    check('firstrun 0 ' + label + ': Solio opens on the cockpit with 「처음 안내 시작하기」 first among its links, and pressing it stands the first-run card under 사무실 › 일감 확인',
      ck.cockpit && !ck.fr && ck.links[0] === 'firstrun' && ck.label.startsWith('처음 안내 시작하기') && pressed, { ck, pressed });
    return w;
  }
  const plainText = s => !/[·—]/.test(s.text) && !s.text.includes('Claude Code');

  // 가. 손님 판의 회원(사무실 · 원클릭이 열리지 않은 계정, 일 맡기기가 돌지 않는 판)
  let w = await fresh({}, '가');
  try {
    let s = await settle(w, x => x.fr && x.steps.length === 2 && !x.steps[1].value.includes('읽고'));
    check('firstrun 1 a first-time member sees the card in front of the stack with two steps, one filled button and no 바꾸기',
      s.fr && !s.card && s.lobby === 'todo' && s.steps.map(x => x.no + x.id).join('|') === '01plan|02pc' && s.say.startsWith('처음 한 번만 맞춰 두면 다음부터 묻지 않습니다.')
      && s.steps[0].value === '계획서를 이 카드에 놓으면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.' && s.steps[0].act === '파일 고르기'
      && s.steps[1].value === '논리 코어 16개, 메모리 32GB 노트북입니다.' && s.steps[1].note === '드라이브 둘(C: 953GB, D: 1.9TB)을 씁니다.' && s.fine.startsWith('이 PC의 값은 밖으로 보내지 않습니다.') && !s.close && s.steps[1].act === '자세히'
      && s.main === '이대로 시작' && !s.change && s.backs.length === 1 && s.backs[0] === 'Claude home 계정에 다시 로그인해야 합니다.' && plainText(s)
      && s.seg.join('|') === 'oneclick|*office' && s.sub?.includes('*todo') && s.subBox && s.frBox && s.frBox.t >= s.subBox.b, s);
    const c1 = await calls(w);
    check('firstrun 1b the PC values come from the presence-only diagnosis, read once by the card (the cockpit’s own read aside)', w.pcBefore <= 1 && c1.filter(c => c === 'pc-snapshot').length - w.pcBefore === 1, { before: w.pcBefore, pc: c1.filter(c => c.startsWith('pc-')) });
    await capture(w, 'firstrun-member-1440');
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('firstrun 2 at 390 the card stands under the SOLIO name and the sub tabs, and the stacked card clears them', s.fr && s.frBox && s.nameBox && s.frBox.t >= s.nameBox.b && s.subBox && s.frBox.t >= s.subBox.b && (await deckClear(w)), s);
    await capture(w, 'firstrun-member-390');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-todo-wrap]');r.scrollTop=r.scrollHeight;return true;})()");
    await capture(w, 'firstrun-member-390-down');
    await w.js("document.querySelector('#portal-entry [data-todo-wrap]').scrollTop=0;true");
    for (const [W, Hh] of [[1180, 820], [960, 680], [640, 453]]) { await sizeTo(w, W, Hh); check('firstrun 2b the stacked card clears the SOLIO name and the sub tabs at ' + W, await deckClear(w), { W }); await capture(w, 'firstrun-member-' + W); }
    await sizeTo(w, 1440, 900);

    // 3. 계획서를 끌어 올리면 계획서 단계가 놓을 자리로 밝아지고, 떠나면 돌아온다
    await w.js("(()=>{const fr=document.querySelector('#portal-entry [data-firstrun]'),dt=new DataTransfer();dt.items.add(new File(['x'],'plan.md',{type:'text/markdown'}));fr.dispatchEvent(new DragEvent('dragenter',{dataTransfer:dt,bubbles:true,cancelable:true}));return true;})()");
    s = await read(w);
    check('firstrun 3 dragging a file over the card lights the plan step', s.dragging, { dragging: s.dragging });
    await capture(w, 'firstrun-drag-1440');
    await w.js("(()=>{const fr=document.querySelector('#portal-entry [data-firstrun]'),dt=new DataTransfer();dt.items.add(new File(['x'],'plan.md'));fr.dispatchEvent(new DragEvent('dragleave',{dataTransfer:dt,bubbles:true}));return true;})()");
    check('firstrun 3b leaving puts it back', !(await read(w)).dragging);

    // 4. 「이대로 시작」(자판 Enter): 처음 안내가 걷히고, 넘긴 계획서가 앞 카드로, 끝낸 일 칸에 한 줄. 초점은 앞 카드 문장
    await w.js("document.querySelector('#portal-entry [data-fr-main]').focus();true");
    await key(w, 'Return');
    s = await settle(w, x => !x.fr && x.card);
    check('firstrun 4 이대로 시작 takes the card away; the queue’s first card stands with the skipped plan lined up behind it, the done list keeps one line and the focus is on the card sentence',
      !s.fr && s.card && s.cardSay === 'Claude home 계정에 다시 로그인해야 합니다.' && s.backs.join('|') === '사업계획서를 아직 넣지 않았습니다.'
      && s.doneRows.some(r => r.includes('처음 안내') && r.includes('솔리오를 이 PC에 맞춰 두었습니다.')) && s.focus === 'todo-head', s);
    const memo = JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`) || 'null');
    check('firstrun 4b it is remembered on this PC for this account (and nothing reached the plan or backup)', memo?.v === 1 && memo.plan === 'skip' && !(await calls(w)).some(c => c.startsWith('bizplan-act') || c === 'bizplan-drop' || c.startsWith('backup-start')), { memo });
    await capture(w, 'firstrun-after-1440');
    await sizeTo(w, 390, 844);
    await capture(w, 'firstrun-after-390');
    await sizeTo(w, 1440, 900);

    // 5. 설정의 「처음 안내」 줄에서 다시 열면 맨 앞에 다시 서고, 초점은 맨 위 문장이다
    await click(w, q('.here-orb')); await until(w, x => x.fan); await wait(500);
    await click(w, q('.fan [data-foot="settings"]')); await wait(900);
    const SR = '#portal-entry [data-room=settings] ';
    const frRow = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(SR + 'button.row[data-key="firstrun"]')});if(!b)return null;const prev=b.previousElementSibling?.previousElementSibling;return {mid:b.querySelector('.mid')?.textContent||'',after:prev?.dataset?.key||''};})()`);
    check('firstrun 5 the settings room has a 처음 안내 row right after 이 PC', !!frRow && /에 마쳤습니다$/.test(frRow.mid) && frRow.after === 'pc', frRow);
    await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(SR + 'button.row[data-key="firstrun"]')});if(!b.classList.contains('opened'))b.click();return true;})()`); await wait(400);
    await capture(w, 'firstrun-settings-row');
    await w.js(`(()=>{const b=[...document.querySelector(${JSON.stringify(SR + 'button.row[data-key="firstrun"]')}).nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='firstrun-open');b.focus();b.click();return true;})()`);
    s = await settle(w, x => x.fr && !x.aside);
    check('firstrun 5b 처음 안내 다시 열기 closes settings and stands the card again with the focus on its sentence, saying it was reopened, with 닫기', s.fr && !s.aside && s.focus === 'fr-head' && s.heading === '솔리오' && s.tag === '설정에서 다시 열었습니다' && s.say.startsWith('맞춰 둔 값을 다시 봅니다.') && s.close === '닫기', s);
    await capture(w, 'firstrun-reopen-1440');
    const at1 = await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`);
    await key(w, 'Escape');
    s = await settle(w, x => !x.fr && x.card);
    check('firstrun 5c Esc lays the reopened card down without writing anything, and the stack is back', !s.fr && s.card && s.focus === 'todo-head' && (await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`)) === at1, s);
    check('firstrun 6 Esc does not fold the first screen', await (async () => { await key(w, 'Escape'); const x = await read(w); return x.card && x.lobby === 'todo'; })());
  } finally { w.win.destroy(); }

  // 나. 개발판의 유호님 계정: 사무실 일 맡기기가 돌고(tasking) 원클릭이 열린 계정
  w = await fresh({ office, backup }, '나');
  try {
    let s = await settle(w, x => x.fr && x.steps.length === 4 && x.steps[1].img?.loaded);
    const team = s.steps[1], turn = s.steps[3];
    check('firstrun 7 the dev build adds the AI team with its approved scene and the one feature this account can turn on',
      s.steps.map(x => x.id).join('|') === 'plan|team|pc|turn' && team.value === '팀장 Claude, 함께 일하는 GPT' && team.note === '이 PC에 Claude와 GPT(Codex)가 모두 로그인되어 있어 둘 다 직원으로 씁니다.' && s.fine === '업무 폴더 보호도 함께 시작합니다. Windows가 한 번 물으면 「예」를 눌러 주세요. 이 PC의 값은 밖으로 보내지 않습니다.'
      && team.img?.src === '/assets/solio/team-claude.jpg' && team.img.loaded && /그래서 사무실에서는 여덟까지 함께 일합니다\./.test(s.steps[2].note)
      && turn.value === '업무 폴더 보호를 시작합니다.' && s.change?.label === '바꾸기' && s.change.open === 'false' && plainText(s), s);
    await capture(w, 'firstrun-dev-1440');
    await sizeTo(w, 390, 844);
    await capture(w, 'firstrun-dev-390');
    await sizeTo(w, 1440, 900);
    await w.js("(()=>{const b=document.querySelector('#portal-entry .fr-change');b.focus();b.click();return true;})()");
    s = await settle(w, x => x.change?.open === 'true' && x.steps[1].pick && x.steps[1].jelly === true, 60, 60);
    check('firstrun 8 바꾸기 opens a jelly groove per choice with the recommendation marked, and the pill sits under the chosen one',
      s.change.label === '접기' && s.steps[1].pick.join('|') === '*팀장 Claude 추천|팀장 GPT' && s.steps[3].pick.join('|') === '*지금 시작 추천|나중에' && s.steps[1].jelly && s.steps[3].jelly && s.focus === 'arg:change', s);
    await capture(w, 'firstrun-change-1440');
    await w.js("(()=>{const b=document.querySelector('#portal-entry [data-orb-arg=\"team:gpt\"]');b.focus();b.click();return true;})()");
    await wait(650);
    s = await settle(w, x => x.steps[1]?.value.startsWith('팀장 GPT') && x.steps[1].jelly === true && x.steps[1].img?.loaded);
    check('firstrun 9 choosing 팀장 GPT swaps the value and the scene, and the pill follows', s.steps[1].value === '팀장 GPT, 함께 일하는 Claude' && s.steps[1].img.src === '/assets/solio/team-gpt.jpg' && s.steps[1].pick[1] === '*팀장 GPT' && s.steps[1].jelly && s.focus === 'arg:team:gpt', s);
    // 젤리 알약 줄은 방향키로 옮기며 고른다
    await key(w, 'Left'); await wait(650);
    s = await settle(w, x => x.steps[1]?.value.startsWith('팀장 Claude'));
    check('firstrun 9b the arrow keys move the choice', s.steps[1].pick[0] === '*팀장 Claude 추천' && s.focus === 'arg:team:claude', s);
    await w.js("document.querySelector('#portal-entry [data-orb-arg=\"backup:later\"]').click();true");
    s = await settle(w, x => x.steps[3]?.value === '업무 폴더 보호는 나중에 시작합니다.');
    check('firstrun 10 나중에 for the backup says it stays as a start card', s.steps[3].note === '첫 화면 할 일 카드로 남겨 둡니다.', s);
    await capture(w, 'firstrun-change-1440-picked');
    await sizeTo(w, 390, 844);
    await capture(w, 'firstrun-change-390');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-todo-wrap]');r.scrollTop=r.scrollHeight;return true;})()");
    await capture(w, 'firstrun-change-390-down');
    await w.js("document.querySelector('#portal-entry [data-todo-wrap]').scrollTop=0;true");
    await sizeTo(w, 1440, 900);
    await click(w, q('[data-fr-main]'));
    s = await settle(w, x => !x.fr && x.card);
    const memo = JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`) || 'null');
    check('firstrun 11 start keeps what was chosen; with 나중에 the backup is not started and its card stands in the line', memo?.team === 'claude' && memo.backup === 'later' && !(await calls(w)).some(c => c.startsWith('backup-start')) && s.card, { memo, s });
    await capture(w, 'firstrun-dev-after-1440');
  } finally { w.win.destroy(); }

  // 나-2. 같은 계정이 추천대로 마치면 원클릭 카드의 「보호 시작」과 같은 부름으로 보호를 시작한다
  w = await fresh({ office, backup }, '나-2');
  try {
    await settle(w, x => x.fr && x.steps.length === 4);
    await click(w, q('[data-fr-main]'));
    await settle(w, x => !x.fr);
    await wait(300);
    check('firstrun 12 the default start begins protection through the same call as the card', (await calls(w)).includes('backup-start:protect'));
  } finally { w.win.destroy(); }

  // 다. 계획서를 카드에 끌어 놓으면 본체가 읽은 뒤 원클릭 방으로 잇는다(못 받은 까닭도 그 방이 보인다). 처음 안내는 마치지 않아 돌아오면 카드가 그대로 선다(검수 A1).
  //    합성 본체는 놓은 파일을 거절한다(PLAN_FORMAT)
  w = await fresh({}, '다');
  try {
    await settle(w, x => x.fr && x.steps.length === 2);
    await w.js("(()=>{const fr=document.querySelector('#portal-entry [data-firstrun]'),dt=new DataTransfer();dt.items.add(new File(['# 계획'],'plan.md',{type:'text/markdown'}));fr.dispatchEvent(new DragEvent('dragenter',{dataTransfer:dt,bubbles:true,cancelable:true}));fr.dispatchEvent(new DragEvent('dragover',{dataTransfer:dt,bubbles:true,cancelable:true}));fr.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));return true;})()");
    let s = await settle(w, x => x.biz && !x.fr);
    const memo = await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`);
    check('firstrun 13 dropping a plan on the card opens the one-click plan room and hands it the file, without finishing the card', s.biz && !s.fr && s.heading === '사업계획서' && (await calls(w)).includes('bizplan-drop') && memo === null, { s, memo });
    // 사업계획서 방은 사무실 하위 탭 줄 아래에 서므로 돌아가는 길은 하위 탭 「일감 확인」이다(방 안의 「‹ 솔리오」는 숨는다)
    const subOn = await w.js("[...document.querySelectorAll('#portal-entry [data-office-subnav] [aria-current=page]')].map(b=>b.dataset.orbArg).join('|')");
    const back = await pressReachable(w, '#portal-entry [data-office-subnav] [data-orb-arg="todo"]');
    s = await settle(w, x => x.fr && !x.biz);
    check('firstrun 13b the plan room stands under 사무실 › 사업계획서, and 일감 확인 brings the card back with the plan step ready for another file', subOn === 'bizplan' && back && s.fr && s.steps[0].id === 'plan' && s.steps[0].act === '파일 고르기' && s.main === '이대로 시작', { subOn, back, s });
  } finally { w.win.destroy(); }
};
