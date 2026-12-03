'use strict';
// 개발부 「오픈소스」 조사관 둘째 판: 사업계획서에서 「우리 일」 가져오기의 실제 Chromium 흐름(조사관_오픈소스_설계.md 18절).
//   ORB_QA_ONLY=oss node desktop/tools/orb-face-browser-qa.cjs <결과 폴더>
// 사무실 → 개발부 → 오픈소스를 열고, 계획서 상태(가져옴 · 고침 · 없음 · 실패 · 못 찾음)마다 세 칸 위의 한 줄과 칸 아래 한 줄, 저장과 조사에 간 값,
// 「사업계획서 넣기」가 사업계획서 방을 여는지 본다. 캡처는 1440 × 900과 390 × 844다. 자료는 모두 지어낸 것이다(공개 저장소).
// 넘침 · 콘솔 오류 · 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
module.exports = async function checkOfficeOss({ open, boot, signedIn, subsNone, until, wait, capture, check, calls }) {
  const DEV = 'qd-dev', PLAN_ID = '20261202T010000Z-7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d0001';
  const planAt = new Date(2026, 11, 2, 10, 20).getTime();
  const PLAN = { work: '꽃마중은 동네 꽃집에서 그날 남은 꽃을 모아 저녁에 묶음으로 배달합니다.', make: '저녁 7시에 남은 꽃을 세 가지 크기의 묶음으로 나눠 앱에서 팝니다.', tools: '' };
  const empty = { work: '', make: '', tools: '' };
  const plan = (state, over = {}) => state === 'ok'
    ? { state, readId: PLAN_ID, at: planAt, name: '꽃마중_사업계획서.hwpx', place: 'oneclick', about: { ...PLAN }, from: { work: { kind: 'label', label: '아이템 개요' }, make: { kind: 'label', label: '제품 및 서비스 소개' }, tools: null }, ...over }
    : { state, readId: state === 'empty' ? PLAN_ID : null, at: state === 'empty' ? planAt : null, name: state === 'empty' ? '메모_초안.docx' : '', place: state === 'empty' ? 'office' : null, about: { ...empty }, from: { work: null, make: null, tools: null } };
  const snapOf = (p, about = p.state === 'ok' ? p.about : empty) => ({ broken: false, notice: null, unseen: false, read: null, last: null, plan: p,
    list: { about: { ...about }, own: { work: false, make: false, tools: false }, level: 2, hidden: [], noticed: false } });
  const board = oss => ({ available: true, departments: [{ id: DEV, name: '개발부', folder: 'C:\\qa\\코드\\꽃마중' }, { id: 'qd-plan', name: '기획부', folder: 'C:\\qa\\문서\\기획' }],
    sessions: [], assignments: {}, settings: { view: 'tilted', manualCap: null }, roots: { claude: [], codex: [], added: [] }, tasking: { tasks: [] }, features: { oss: { [DEV]: oss } } });

  const HOST = '#portal-entry [data-off-oss]';
  const press = (w, sel) => w.js(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;el.focus({preventScroll:true});el.click();return true;})()`);
  const read = w => w.js(`(()=>{const h=document.querySelector(${JSON.stringify(HOST)}),vis=el=>!!el&&!el.closest('[hidden]')&&el.getClientRects().length>0;
    if(!vis(h))return {open:false};
    const note=k=>{const n=h.querySelector('[data-oss-note="'+k+'"]');return vis(n)?{text:n.firstChild?.textContent||'',revert:!!n.querySelector('[data-oss-act="oss-from-plan"]')}:null;};
    const line=h.querySelector('[data-oss-plan-line]'),go=line?.querySelector('[data-orb-act="room-go"]');
    const cut=[...h.querySelectorAll('.oss-about p,.oss-about label,.oss-about button,.oss-say,.oss-then')].filter(x=>vis(x)&&x.scrollWidth>x.clientWidth+1&&getComputedStyle(x).overflow!=='visible'&&getComputedStyle(x).display!=='inline').map(x=>x.textContent.slice(0,30));
    const r=h.getBoundingClientRect(),out=[...h.querySelectorAll('.oss-about *')].filter(x=>vis(x)&&(x.getBoundingClientRect().right>innerWidth+1||x.getBoundingClientRect().left<-1)).map(x=>x.className||x.tagName);
    return {open:true,say:h.querySelector('.oss-say')?.firstChild?.textContent||'',then:h.querySelector('.oss-then')?.textContent||'',
      line:line?.firstChild?.textContent||'',go:go?{text:go.textContent,arg:go.dataset.orbArg,act:go.dataset.ossAct}:null,
      fields:Object.fromEntries(['work','make','tools'].map(k=>[k,h.querySelector('[data-oss-f="about-'+k+'"]')?.value??null])),
      notes:{work:note('work'),make:note('make'),tools:note('tools')},
      described:h.querySelector('#oss-f-work')?.getAttribute('aria-describedby')||'',live:h.querySelector('[data-oss-live]')?.textContent||'',
      cut,out,wide:document.documentElement.scrollWidth>innerWidth+1};})()`);
  const settle = async (w, ok, tries = 50, ms = 80) => { let s = await read(w); for (let i = 0; i < tries && !ok(s); i++) { await wait(ms); s = await read(w); } return s; };
  const sizeTo = async (w, W, Hh) => { w.win.setContentSize(W, Hh); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + Hh; i++) await wait(50); await wait(420); };
  const type = (w, k, text) => w.js(`(()=>{const t=document.querySelector(${JSON.stringify(HOST + ' [data-oss-f="about-')}+${JSON.stringify(k)}+'"]');t.focus();t.value=${JSON.stringify(text)};t.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`);
  const featureCalls = async w => (await calls(w)).filter(c => c.startsWith('office-feature-action:oss:'));
  const ossOf = w => w.js(`window.__orbFixture.office()?.features?.oss?.[${JSON.stringify(DEV)}]||null`);
  /* 사무실 → 개발부 → 오픈소스 */
  async function openOss(w) {
    await press(w, '#portal-entry [data-off-chats] > [data-chat="d:' + DEV + '"]'); await wait(700);
    await press(w, '#portal-entry [data-room-act="feature-open"][data-room-arg="oss"]');
    return settle(w, s => s.open && s.fields.work !== null);
  }
  /* 판을 바꾸고 화면을 닫았다 다시 연다(새로 읽는다) */
  async function reopen(w, oss) {
    await press(w, HOST + ' [data-oss-act="oss-close"]'); await wait(500);
    await w.js('window.__orbFixture.setOffice(' + JSON.stringify(board(oss)) + ');true'); await wait(500);
    return openOss(w);
  }

  const w = await open();
  try {
    await boot(w, { subs: subsNone, office: board(snapOf(plan('ok'))) }, { restore: signedIn('none') });
    await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    await wait(1200);
    await press(w, '#portal-entry [data-orb-prog="office"]'); await wait(1400);

    // 1. 가져옴: 원클릭에서 읽은 계획서로 두 칸이 차고, 도구 칸은 계획서에 없다고 말한다
    let s = await openOss(w);
    check('oss 1 the plan fills the fields, says which plan it came from, and each field says where in the plan (or that the plan had none)',
      s.open && s.say === '사업계획서에서 우리 일을 채웠습니다.' && s.then === '맞는지 보고 「지금 조사」를 누르면 쓸 만한 오픈소스를 골라 드립니다.'
      && s.line === '12월 2일에 읽은 사업계획서 「꽃마중_사업계획서.hwpx」에서 우리 일을 가져옵니다. 고친 칸은 계획서가 바뀌어도 그대로 둡니다.' && !s.go
      && s.fields.work === PLAN.work && s.fields.make === PLAN.make && s.fields.tools === ''
      && s.notes.work?.text === '계획서의 「아이템 개요」에서 가져왔습니다.' && !s.notes.work.revert && s.notes.make?.text === '계획서의 「제품 및 서비스 소개」에서 가져왔습니다.'
      && s.notes.tools?.text === '계획서에서 찾지 못했습니다.' && s.described === 'oss-n-work' && !s.cut.length && !s.out.length, s);
    await capture(w, 'oss-about-plan-1440');

    // 2. 고침: 칸을 고치면 그 칸 아래 한 줄만 그 자리에서 바뀌고 되돌리는 길이 선다. 화면을 다시 짓지 않아 초점이 칸에 남는다
    await type(w, 'work', '동네 꽃집 세 곳과 저녁 꽃 배달을 합니다');
    await type(w, 'tools', 'Figma, 엑셀');
    s = await read(w);
    const focusKept = await w.js(`document.activeElement?.dataset?.ossF||''`);
    check('oss 2 editing a field turns its note into 「직접 고친 글」 with a way back, typing into an empty field says it is your own, and the focus stays',
      s.notes.work?.text === '직접 고친 글입니다. 계획서가 바뀌어도 그대로 둡니다.' && s.notes.work.revert && s.notes.tools?.text === '직접 적은 글입니다.' && !s.notes.tools.revert
      && s.notes.make?.text === '계획서의 「제품 및 서비스 소개」에서 가져왔습니다.' && focusKept === 'about-tools' && !s.cut.length, { s, focusKept });
    await capture(w, 'oss-about-edited-1440');
    // 되돌리기는 그 칸만 계획서 글로 바꾸고 본체에는 아무것도 보내지 않는다. 다른 칸의 쓰던 글은 남는다
    const before = (await featureCalls(w)).length;
    await press(w, HOST + ' [data-oss-note="work"] [data-oss-act="oss-from-plan"]');
    s = await settle(w, x => x.fields.work === PLAN.work);
    check('oss 3 「계획서 글로 되돌리기」 puts the plan text back in that field only, keeps what was typed elsewhere, and sends nothing',
      s.fields.work === PLAN.work && s.notes.work?.text === '계획서의 「아이템 개요」에서 가져왔습니다.' && s.fields.tools === 'Figma, 엑셀' && (await featureCalls(w)).length === before, s);
    // 마지막 그림 뒤 한 칸만 쳤다가 바로 되돌려도 칸이 계획서 글로 돌아온다(카본 A2: 장면이 마지막 그림과 같아도 다시 그린다)
    await type(w, 'work', '꽃 배달');
    await press(w, HOST + ' [data-oss-note="work"] [data-oss-act="oss-from-plan"]');
    s = await settle(w, x => x.fields.work === PLAN.work);
    const backFocus = await w.js(`document.activeElement?.dataset?.ossF||''`);
    check('oss 3b reverting the only field typed since the last drawing still puts the plan text back, and the focus lands in that field (Fable F4)',
      s.fields.work === PLAN.work && s.notes.work?.text === '계획서의 「아이템 개요」에서 가져왔습니다.' && s.fields.tools === 'Figma, 엑셀' && backFocus === 'about-work', { s, backFocus });

    // 3. 조사: 고친 칸만 손님의 글로 저장하고(본 계획서 id와 함께), 첫 조사는 보내기 안내를 본 것으로 동의한다
    await type(w, 'make', '꽃 정기 구독 상자를 팝니다');
    await press(w, HOST + ' [data-oss-act="oss-scan"]');
    s = await settle(w, x => x.live === '조사를 맡겼습니다.');
    const fc = await featureCalls(w), saved = await ossOf(w);
    const save = fc.find(c => c.startsWith('office-feature-action:oss:about-save:')), scan = fc.find(c => c.startsWith('office-feature-action:oss:scan:'));
    check('oss 4 「지금 조사」 saves the fields with the plan it showed, keeps only the edited fields as your own, then asks for the scan with the notice agreed',
      !!save && JSON.parse(save.slice('office-feature-action:oss:about-save:'.length)).id === PLAN_ID && !!scan && JSON.parse(scan.slice('office-feature-action:oss:scan:'.length)).confirm === true
      && JSON.stringify(saved?.list?.own) === JSON.stringify({ work: false, make: true, tools: true }) && fc.indexOf(save) < fc.indexOf(scan), { fc, own: saved?.list?.own, live: s.live });

    // 4. 좁은 창(390): 줄과 칸 아래 한 줄이 잘리지 않고 창 밖으로 나가지 않는다
    s = await reopen(w, snapOf(plan('ok')));
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('oss 5 at 390 the plan line and field notes wrap inside the window with nothing cut', s.open && !s.cut.length && !s.out.length && !s.wide && s.notes.tools?.text === '계획서에서 찾지 못했습니다.', s);
    await capture(w, 'oss-about-plan-390');
    await sizeTo(w, 1440, 900);

    // 5. 없음: 계획서가 없으면 칸은 비고, 「사업계획서 넣기」가 선다
    s = await reopen(w, snapOf(plan('none')));
    check('oss 6 with no plan the fields are empty, the start says as before, and one line offers 「사업계획서 넣기」 with no field notes',
      s.say === '우리 일을 적으면 쓸 만한 오픈소스를 골라 드립니다.' && s.line === '사업계획서를 넣으면 세 칸을 채워 드립니다. 직접 적어도 됩니다.'
      && s.go?.text === '사업계획서 넣기›' && s.go.arg === 'bizplan' && s.go.act === 'oss-plan-go' && !s.notes.work && !s.notes.make && !s.notes.tools
      && s.fields.work === '' && !s.cut.length, s);
    await capture(w, 'oss-about-none-1440');
    await sizeTo(w, 390, 844);
    s = await read(w);
    check('oss 7 at 390 the no-plan line and its button fit', !s.cut.length && !s.out.length && !s.wide, s);
    await capture(w, 'oss-about-none-390');
    await sizeTo(w, 1440, 900);
    // 「사업계획서 넣기」: 적던 칸을 먼저 저장하고 사업계획서 방으로 간다
    await type(w, 'work', '꽃집을 합니다');
    const n0 = (await featureCalls(w)).length;
    await press(w, HOST + ' [data-oss-act="oss-plan-go"]');
    let went = false;
    for (let i = 0; i < 40 && !went; i++) { await wait(80); went = await w.js(`(()=>{const b=document.querySelector('#portal-entry [data-room="solio-bizplan"]');return !!b&&!b.closest('[hidden]')&&b.getClientRects().length>0;})()`); }
    const after = (await featureCalls(w)).slice(n0);
    check('oss 8 「사업계획서 넣기」 saves what was typed (no plan id) and opens the business plan room',
      went && after.length === 1 && after[0] === 'office-feature-action:oss:about-save:' + JSON.stringify({ work: '꽃집을 합니다', make: '', tools: '' }), { went, after });
    // 사무실로 돌아온다(사업계획서 방에 다녀오면 오픈소스 화면은 닫혀 있다)
    await press(w, '#portal-entry [data-orb-prog="office"]'); await wait(1400);

    // 6. 실패 · 못 찾음: 읽은 결과를 열지 못했거나 세 칸을 못 찾으면 그 사실을 말하고 직접 적게 한다
    await w.js('window.__orbFixture.setOffice(' + JSON.stringify(board(snapOf(plan('failed')))) + ');true'); await wait(500);
    s = await openOss(w);
    check('oss 9 when the read result cannot be opened the line says so and asks to type, with no button and no notes',
      s.line === '사업계획서 읽은 결과를 열지 못했습니다. 세 칸을 직접 적어 주세요.' && !s.go && !s.notes.work && s.fields.work === '', s);
    await capture(w, 'oss-about-failed-1440');
    s = await reopen(w, snapOf(plan('empty')));
    check('oss 10 when the plan had none of the three the line names the plan and asks to type',
      s.line === '12월 2일에 읽은 사업계획서 「메모_초안.docx」에서 우리 일을 찾지 못했습니다. 세 칸을 직접 적어 주세요.' && !s.go && !s.notes.work, s);
  } finally {
    w.win.destroy();
  }
};
