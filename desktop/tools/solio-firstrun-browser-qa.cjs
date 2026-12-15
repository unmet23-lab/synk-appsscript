'use strict';
// 솔리오 「처음 안내」의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 합성 다리로 부른다(ORB_QA_ONLY=firstrun).
// 설계: docs/디자인/솔리오_12월_20261201/README.md 원클릭 기준 3, 장면 renderer/solio-firstrun.mjs, 그리기 renderer/solio-firstrun-view.mjs.
// 합성 다리는 회원을 「이미 마친 회원」으로 두므로(orb-face-fixture.cjs) 들어오기 전에 그 값을 지워 처음 들어온 회원으로 본다.
//   가. 손님 판의 회원: 계획서와 이 PC 두 단계, 「이대로 시작」 뒤 오늘로 돌아와 넘긴 계획서가 줄로 서고 알림에 한 줄이 남는다. 설정에서 다시 연다
//   나. 개발판의 유호님 계정: AI 팀(장면 포함) · 이 PC · 켤 기능까지 네 단계, 「바꾸기」의 젤리 알약, 고른 대로 마친다
//   다. 계획서를 카드에 끌어 놓으면 AI 심사로 이어지고, 처음 안내는 「이대로 시작」 전까지 마치지 않는다
// 2026-12-15 한 목록(docs/SHIFT/솔리오_오늘_한목록_구현설계_20261215.md 3-7절): 첫 화면은 오늘이고, 안내를 마치지 않은 회원에게는 「처음 안내 시작하기」 줄이 선다.
// 그 줄의 단추가 안내를 오늘 위에 연다. 뒤에 겹친 카드는 없고 위에는 「‹ 오늘」 줄(지금 자리 「처음 안내」)이 선다. 마치면 오늘로 돌아온다
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const { C, look, settle: still } = require('./solio-today-browser-check.cjs').kit;

module.exports = async function checkSolioFirstrun({ open, boot, signedIn, until, wait, click, key, capture, check, calls, goRoom, pressReachable }) {
  const ACCOUNT = '20000000-0000-4000-8000-000000000002', KEY = 'synk.solio.firstrun.' + ACCOUNT;
  const now = Date.now(), H = 3600e3, D = 864e5;
  const row = (id, extra) => ({ id, service: 'claude', source: 'auto', label: 'Claude', kind: 'weekly', state: 'ok', plan: 'max_20x', email: 'work@example.com', live: { readAt: now - 5 * 60e3, weekly: { usedPercent: 30, resetsAt: now + 3 * D } }, ...extra });
  const subs = { ok: true, seq: 1, checking: false, check: { at: now - 5 * 60e3 }, usage: { accounts: {} }, prices: null, rows: [row('r-open'), row('r-relog', { plan: 'pro', email: 'home@example.com', state: 'needs-login', live: { readAt: now - 9 * H } })] };
  const office = { available: true, departments: [{ id: 'qd-plan', name: '기획부', folder: 'C:\\qa\\기획' }], assignments: {}, sessions: [], tasking: { tasks: [] } };
  const backup = { ok: true, available: true, view: 'no-engine', now: new Date().toISOString(), engine: { installed: false, version: null }, status: null, feed: { state: 'available', version: '0.7.0' }, install: { phase: 'idle', progress: 0, code: null, mode: null }, oneclick: null, space: null, app: null };
  const q = sel => '#portal-entry ' + sel;
  const read = w => w.js(`(()=>{const $=s=>document.querySelector('#portal-entry '+s),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
    const fr=$('[data-firstrun]'),a=document.activeElement;
    const box=el=>{const b=el?.getBoundingClientRect();return b&&b.width?{l:Math.round(b.left),t:Math.round(b.top),r:Math.round(b.right),b:Math.round(b.bottom)}:null;};
    const steps=vis(fr)?[...fr.querySelectorAll('.fr-step')].map(li=>({id:li.dataset.step,no:li.querySelector('.fr-no')?.textContent||'',name:li.querySelector('.fr-name')?.textContent||'',value:li.querySelector('.fr-value')?.textContent||'',note:li.querySelector('.fr-note')?.textContent||'',
      act:li.querySelector('.fr-link')?.textContent||'',img:li.querySelector('.fr-img')?{src:li.querySelector('.fr-img').getAttribute('src'),loaded:li.querySelector('.fr-img').naturalWidth>0}:null,
      pick:li.querySelector('[role=radiogroup]')?[...li.querySelectorAll('[role=radio]')].map(b=>(b.getAttribute('aria-checked')==='true'?'*':'')+b.textContent):null,
      jelly:(()=>{const g=li.querySelector('[role=radiogroup]');if(!g)return null;const j=g.querySelector('.fr-jelly').getBoundingClientRect(),b=g.querySelector('[aria-checked=true]').getBoundingClientRect();return Math.abs(j.left-b.left)<2&&Math.abs(j.width-b.width)<2;})()})):[];
    return {fr:vis(fr),dragging:fr.classList.contains('dragging'),steps,say:vis(fr)?fr.querySelector('.fr-say')?.textContent||'':'',main:vis(fr)?fr.querySelector('[data-fr-main]')?.textContent||'':'',
      change:vis(fr)&&fr.querySelector('.fr-change')?{label:fr.querySelector('.fr-change').textContent,open:fr.querySelector('.fr-change').getAttribute('aria-expanded')}:null,fine:vis(fr)?fr.querySelector('.fr-fine')?.textContent||'':'',close:vis(fr)?fr.querySelector('.fr-close')?.textContent||'':'',tag:vis(fr)?fr.querySelector('.fr-meta span')?.textContent||'':'',text:vis(fr)?fr.innerText:'',
      backs:[...document.querySelectorAll('#portal-entry .todo-back')].filter(vis).map(b=>b.querySelector('span').textContent),lobby:$('.orb-stage').dataset.lobby||'',
      biz:vis($('[data-room="solio-bizplan"]')),aside:[...document.querySelectorAll('#portal-entry .room-aside')].filter(vis).map(r=>r.dataset.room)[0]||null,
      focus:a?.dataset?.orbArg?'arg:'+a.dataset.orbArg:a?.hasAttribute?.('data-fr-head')?'fr-head':a?.tagName||null,
      frBox:box(fr),nameBox:box($('.here-name')),subBox:vis($('[data-office-subnav]'))?box($('[data-office-subnav]')):null,
      bar:vis($('[data-office-subnav]'))?{back:($('[data-office-subnav] .subnav-back')?.textContent||'').trim(),here:$('[data-office-subnav] .subnav-here')?.textContent||''}:null,
      seg:[...document.querySelectorAll('#portal-entry [data-orb-seg] [role=tab]')].filter(vis).map(b=>(b.getAttribute('aria-selected')==='true'?'*':'')+b.dataset.orbArg),heading:document.querySelector('#portal-entry [data-orb-heading]').textContent};})()`);
  const settle = async (w, ok, tries = 60, ms = 80) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  // 안내가 닫히고 오늘이 앞에 섰을 때의 목록
  const seeToday = async (w, ok = () => true, tries = 70, ms = 90) => { let t = await look(w); for (let i = 0; i < tries && !(t.today && ok(t)); i++) { await wait(ms); t = await look(w); } await still(w); return t; };
  const titles = t => t.rows.map(r => r.title);
  const sizeTo = async (w, W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const deckClear = w => w.js("(()=>{const n=document.querySelector('#portal-entry .here-name').getBoundingClientRect();return [...document.querySelectorAll('#portal-entry .todo-back')].filter(b=>getComputedStyle(b).display!=='none'&&b.getClientRects().length).every(b=>{const r=b.getBoundingClientRect();return r.top>=n.bottom+4||r.left>=n.right+4;})&&(()=>{const u=document.querySelector('#portal-entry [data-office-subnav]');if(!u||u.hidden||!u.getClientRects().length)return true;const ub=u.getBoundingClientRect().bottom;return [...document.querySelectorAll('#portal-entry .todo-back,#portal-entry [data-firstrun]')].filter(b=>getComputedStyle(b).display!=='none'&&b.getClientRects().length).every(b=>b.getBoundingClientRect().top>=ub);})();})()");
  // 처음 들어온 회원: 다리를 차리고, 「이미 마친 회원」 값을 지운 뒤에 로그인을 되살린다
  async function fresh(config, label) {
    const w = await open();
    await boot(w, { subs, ...config }, { fold: true });
    await w.js(`localStorage.removeItem(${JSON.stringify(KEY)});true`);
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    // 첫 화면은 오늘이고 「처음 안내 시작하기」 줄이 선다. 사람이 누르듯 그 줄을 고르고 자세히의 단추를 눌러 안내를 연다
    const ROW = 'setup:firstrun', NAME = '처음 안내 시작하기';
    const t0 = await seeToday(w, x => x.rows.some(r => r.id === ROW)), frBefore = (await read(w)).fr;
    // 오늘의 「보안과 저장 공간」도 같은 진단을 읽는다. 처음 안내 카드가 더 읽는 횟수를 따로 세게 누르기 전의 수를 둔다
    w.pcBefore = (await calls(w)).filter(c => c === 'pc-snapshot').length;
    const picked = await pressReachable(w, C('row:' + ROW));
    const t1 = await seeToday(w, x => x.detail?.h === NAME), go = t1.detail?.btns.find(b => b.text === NAME);
    const pressed = !!go && await pressReachable(w, C(go.id));
    check('firstrun 0 ' + label + ': Solio opens on 오늘 with the 처음 안내 row, and its button opens the guide over 오늘',
      t0.today && !frBefore && t0.rows.find(r => r.id === ROW)?.title === NAME && picked && go?.go === true && pressed, { rows: t0.rows, detail: t1.detail, picked, pressed });
    return w;
  }
  const plainText = s => !/[·—]/.test(s.text) && !s.text.includes('Claude Code');

  // 가. 손님 판의 회원(사무실 · 원클릭이 열리지 않은 계정, 일 맡기기가 돌지 않는 판)
  let w = await fresh({}, '가');
  try {
    let s = await settle(w, x => x.fr && x.steps.length === 2 && !x.steps[1].value.includes('읽고'));
    check('firstrun 1 a first-time member sees the guide alone under the 「‹ 오늘」 bar (no cards behind it), with two steps, one filled button and no 바꾸기',
      s.fr && !(await look(w)).today && s.lobby === 'todo' && s.steps.map(x => x.no + x.id).join('|') === '01plan|02pc' && s.say.startsWith('처음 한 번만 맞춰 두면 다음부터 묻지 않습니다.')
      && s.steps[0].value === '계획서를 이 카드에 놓으면 심사위원 둘이 읽고 고칠 곳을 짚어 줍니다.' && s.steps[0].act === '파일 고르기'
      && s.steps[1].value === '논리 코어 16개, 메모리 32GB 노트북입니다.' && s.steps[1].note === '드라이브 둘(C: 953GB, D: 1.9TB)을 씁니다.' && s.fine.startsWith('이 PC의 값은 밖으로 보내지 않습니다.') && !s.close && s.steps[1].act === '자세히'
      && s.main === '이대로 시작' && !s.change && s.backs.length === 0 && plainText(s)
      && s.seg.length === 0 && s.bar?.back === '오늘' && s.bar.here === '처음 안내' && s.subBox && s.frBox && s.frBox.t >= s.subBox.b, s);
    const c1 = await calls(w);
    check('firstrun 1b the PC values come from the presence-only diagnosis, read once by the card (오늘’s own read aside)', w.pcBefore <= 1 && c1.filter(c => c === 'pc-snapshot').length - w.pcBefore === 1, { before: w.pcBefore, pc: c1.filter(c => c.startsWith('pc-')) });
    await capture(w, 'firstrun-member-1440');
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('firstrun 2 at 390 the card stands under the SOLIO name and the 「‹ 오늘」 bar', s.fr && s.frBox && s.nameBox && s.frBox.t >= s.nameBox.b && s.subBox && s.frBox.t >= s.subBox.b && (await deckClear(w)), s);
    await capture(w, 'firstrun-member-390');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-todo-wrap]');r.scrollTop=r.scrollHeight;return true;})()");
    await capture(w, 'firstrun-member-390-down');
    await w.js("document.querySelector('#portal-entry [data-todo-wrap]').scrollTop=0;true");
    for (const [W, Hh] of [[1180, 820], [960, 680], [640, 453]]) { await sizeTo(w, W, Hh); check('firstrun 2b the card clears the SOLIO name and the 「‹ 오늘」 bar at ' + W, await deckClear(w), { W }); await capture(w, 'firstrun-member-' + W); }
    await sizeTo(w, 1440, 900);

    // 3. 계획서를 끌어 올리면 계획서 단계가 놓을 자리로 밝아지고, 떠나면 돌아온다
    await w.js("(()=>{const fr=document.querySelector('#portal-entry [data-firstrun]'),dt=new DataTransfer();dt.items.add(new File(['x'],'plan.md',{type:'text/markdown'}));fr.dispatchEvent(new DragEvent('dragenter',{dataTransfer:dt,bubbles:true,cancelable:true}));return true;})()");
    s = await read(w);
    check('firstrun 3 dragging a file over the card lights the plan step', s.dragging, { dragging: s.dragging });
    await capture(w, 'firstrun-drag-1440');
    await w.js("(()=>{const fr=document.querySelector('#portal-entry [data-firstrun]'),dt=new DataTransfer();dt.items.add(new File(['x'],'plan.md'));fr.dispatchEvent(new DragEvent('dragleave',{dataTransfer:dt,bubbles:true}));return true;})()");
    check('firstrun 3b leaving puts it back', !(await read(w)).dragging);

    // 4. 「이대로 시작」(자판 Enter): 처음 안내가 걷히고 오늘로 돌아온다. 넘긴 계획서가 줄로 서고 초점은 오늘의 머리 글이다
    await w.js("document.querySelector('#portal-entry [data-fr-main]').focus();true");
    await key(w, 'Return');
    let t = await seeToday(w, x => !x.rows.some(r => r.id === 'setup:firstrun'));
    s = await read(w);
    check('firstrun 4 이대로 시작 takes the guide away and comes back to 오늘: its row is gone, the skipped plan and the login stand as rows with the first one chosen, and the focus is on the head of 오늘',
      !s.fr && t.today && t.prog === 'oneclick' && !t.rows.some(r => r.id === 'setup:firstrun') && titles(t).includes('사업계획서 심사받기') && titles(t).some(x => /다시 로그인하기$/.test(x)) && t.sel === t.rows[0]?.id && t.subnav === null && t.focus?.tag === 'H1', { rows: t.rows, sel: t.sel, head: t.head, focus: t.focus, subnav: t.subnav });
    const memo = JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`) || 'null');
    check('firstrun 4b it is remembered on this PC for this account (and nothing reached the plan or backup)', memo?.v === 1 && memo.plan === 'skip' && !(await calls(w)).some(c => c.startsWith('bizplan-act') || c === 'bizplan-drop' || c.startsWith('backup-start')), { memo });
    await capture(w, 'firstrun-after-1440');
    await sizeTo(w, 390, 844);
    await capture(w, 'firstrun-after-390');
    await sizeTo(w, 1440, 900);
    // 4c. 마친 일은 그날 알림에 한 줄로 남는다
    const p4 = await pressReachable(w, '#portal-entry [data-places-nav] .place[data-orb-arg="more"]') && await pressReachable(w, '#portal-entry [data-room=solio-more] .mo-row[data-orb-arg="inbox"]');
    const said = await w.js("[...document.querySelectorAll('#portal-entry [data-room=\"solio-inbox\"] .ib-row')].filter(r=>r.getClientRects().length).map(r=>r.textContent)");
    check('firstrun 4c 알림 keeps one line that Solio was set up on this PC', p4 && said.some(x => x.includes('처음 안내') && x.includes('솔리오를 이 PC에 맞춰 두었습니다.')), { said });
    await key(w, 'Escape'); await wait(300);
    await pressReachable(w, '#portal-entry [data-places-nav] .place[data-orb-arg="oneclick"]');
    await seeToday(w);

    // 5. 설정의 「처음 안내」 줄에서 다시 열면 오늘 위에 다시 서고, 초점은 맨 위 문장이다
    await click(w, q('.here-orb')); await until(w, x => x.fan); await wait(500);
    await click(w, q('.fan [data-foot="settings"]')); await wait(900);
    const SR = '#portal-entry [data-room=settings] ';
    const frRow = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(SR + 'button.row[data-key="firstrun"]')});if(!b)return null;const prev=b.previousElementSibling?.previousElementSibling;return {mid:b.querySelector('.mid')?.textContent||'',after:prev?.dataset?.key||''};})()`);
    check('firstrun 5 the settings room has a 처음 안내 row right after 이 PC', !!frRow && /에 마쳤습니다$/.test(frRow.mid) && frRow.after === 'pc', frRow);
    await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(SR + 'button.row[data-key="firstrun"]')});if(!b.classList.contains('opened'))b.click();return true;})()`); await wait(400);
    await capture(w, 'firstrun-settings-row');
    await w.js(`(()=>{const b=[...document.querySelector(${JSON.stringify(SR + 'button.row[data-key="firstrun"]')}).nextElementSibling.querySelectorAll('[data-room-act]')].find(x=>x.dataset.roomAct==='firstrun-open');b.focus();b.click();return true;})()`);
    s = await settle(w, x => x.fr && !x.aside);
    check('firstrun 5b 처음 안내 다시 열기 closes settings and stands the card again with the focus on its sentence, saying it was reopened, with 닫기', s.fr && !s.aside && s.focus === 'fr-head' && s.bar?.back === '오늘' && s.bar.here === '처음 안내' && s.tag === '설정에서 다시 열었습니다' && s.say.startsWith('맞춰 둔 값을 다시 봅니다.') && s.close === '닫기', s);
    await capture(w, 'firstrun-reopen-1440');
    const at1 = await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`);
    await key(w, 'Escape');
    t = await seeToday(w);
    s = await read(w);
    check('firstrun 5c Esc lays the reopened guide down without writing anything and 오늘 is back', !s.fr && t.today && (await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`)) === at1, { fr: s.fr, today: t.today, focus: t.focus });
    await key(w, 'Escape'); await wait(300);
    t = await look(w);
    check('firstrun 6 Esc on 오늘 leaves it as it is', t.today && t.prog === 'oneclick', { today: t.today, prog: t.prog });
  } finally { w.win.destroy(); }

  // 나. 개발판의 유호님 계정: 사무실 일 맡기기가 돌고(tasking) 원클릭이 열린 계정
  w = await fresh({ office, backup }, '나');
  try {
    let s = await settle(w, x => x.fr && x.steps.length === 4 && x.steps[1].img?.loaded);
    const team = s.steps[1], turn = s.steps[3];
    check('firstrun 7 the dev build adds the AI team with its approved scene and the one feature this account can turn on',
      s.steps.map(x => x.id).join('|') === 'plan|team|pc|turn' && team.value === '팀장 Claude, 함께 일하는 GPT' && team.note === '이 PC에 Claude와 GPT(Codex)가 모두 로그인되어 있어 둘 다 직원으로 씁니다.' && s.fine === '업무 폴더 보호도 함께 시작합니다. Windows가 한 번 물으면 「예」를 눌러 주세요. 이 PC의 값은 밖으로 보내지 않습니다.'
      && team.img?.src === '/assets/solio/team-claude.jpg' && team.img.loaded && /그래서 AI 직원은 여덟까지 함께 일합니다\./.test(s.steps[2].note)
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
    check('firstrun 10 나중에 for the backup says it stays in the things to do', s.steps[3].note === '오늘 할 일에 남겨 둡니다.', s);
    await capture(w, 'firstrun-change-1440-picked');
    await sizeTo(w, 390, 844);
    await capture(w, 'firstrun-change-390');
    await w.js("(()=>{const r=document.querySelector('#portal-entry [data-todo-wrap]');r.scrollTop=r.scrollHeight;return true;})()");
    await capture(w, 'firstrun-change-390-down');
    await w.js("document.querySelector('#portal-entry [data-todo-wrap]').scrollTop=0;true");
    await sizeTo(w, 1440, 900);
    await click(w, q('[data-fr-main]'));
    const t = await seeToday(w, x => !x.rows.some(r => r.id === 'setup:firstrun'));
    const memo = JSON.parse(await w.js(`localStorage.getItem(${JSON.stringify(KEY)})`) || 'null');
    check('firstrun 11 start keeps what was chosen; with 나중에 the backup is not started and stands as a row on 오늘', memo?.team === 'claude' && memo.backup === 'later' && !(await calls(w)).some(c => c.startsWith('backup-start')) && t.today && titles(t).includes('업무 파일 백업 시작하기') && t.sel === t.rows[0]?.id, { memo, rows: t.rows, sel: t.sel });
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
    check('firstrun 13 dropping a plan on the card opens the one-click plan room and hands it the file, without finishing the card', s.biz && !s.fr && s.heading === 'AI 심사' && (await calls(w)).includes('bizplan-drop') && memo === null, { s, memo });
    // AI 심사는 내 가게의 작은 탭 아래에 서고, 안내에서 왔으므로 돌아가기가 「처음 안내」다(bizplanBack). 고르던 값은 그대로다
    const bar13 = (await read(w)).bar;
    const back = await pressReachable(w, '#portal-entry [data-office-subnav] .subnav-back');
    s = await settle(w, x => x.fr && !x.biz);
    check('firstrun 13b AI 심사 stands under a 「‹ 처음 안내」 button, and it brings the guide back with the plan step ready for another file', bar13?.back === '처음 안내' && back && s.fr && s.steps[0].id === 'plan' && s.steps[0].act === '파일 고르기' && s.main === '이대로 시작', { bar13, back, s });
  } finally { w.win.destroy(); }
};
