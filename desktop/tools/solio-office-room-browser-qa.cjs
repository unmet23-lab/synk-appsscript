'use strict';
// 솔리오 「사무실」의 3D 보기를 실제 Chromium에서 누르는 흐름(2026-12-19). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=office3d, office에도 함께 돈다).
// 그리기 renderer/solio-office-room3d.mjs, 그림과 영상 assets/office3d. 간략히 보기와 자세히, 업무 강도, 메뉴의 깊은 확인은 solio-office-browser-qa.cjs가 한다.
// 앞쪽(a: 방 안의 동작)과 뒤쪽(b: 보기 바꾸기, 창 크기, 움직임 줄이기)은 서로 기대지 않는다. ORB_QA_ROOM_PART=a 또는 b로 나눠 나란히 돌린다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const { settle } = require('./solio-today-browser-check.cjs').kit;

const ROOM = '#portal-entry [data-room="solio-more"]', OF = ROOM + ' .of', STAGE = OF + ' .or-stage';
const TAB = k => `#portal-entry [data-places-nav] .place[data-orb-arg="${k}"]`;
const B = id => `${OF} [data-c="${id}"]`;
const TAG = b => `${STAGE} [data-c="bot:${b}"]`;
const ORDER = ['guest', 'money', 'mkt', 'design', 'grant', 'guard'];
const CHAR = { guest: 'mongle', money: 'yuzu', mkt: 'noya', design: 'moru', grant: 'bito', guard: 'solio' };
const pad = n => String(n).padStart(2, '0');
const ymd = days => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

module.exports = async function checkOfficeRoom({ open, boot, until, wait, capture: shoot, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const PART = String(process.env.ORB_QA_ROOM_PART || ''), part = id => !PART || PART === id;
  // 숨은 창은 화면을 청할 때만 장을 그린다. 스며들기와 다가가기가 끝난 모습을 찍으려고 먼저 몇 장을 돌린다
  const roll = async (w, ms = 900) => { const end = Date.now() + ms; while (Date.now() < end) { w.win.webContents.invalidate(); await w.win.webContents.capturePage({ x: 0, y: 0, width: 8, height: 8 }, { stayHidden: true, stayAwake: true }).catch(() => {}); await wait(16); } };
  const capture = async (w, name, opt = { moving: true }) => { await roll(w); return shoot(w, name, opt); };
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id, VIEW = 'synk.solio.officeview.' + ACCOUNT;
  const LEAD = (id, who, q) => ({ id: 'sales-lead-' + id, kind: 'lead', title: `${who}님 문의에 답변이 필요합니다`, detail: `건번호 A01\n마지막 문의에 답한 기록이 없습니다.\n${ymd(-1)} 수신 기록을 확인했습니다.`, blocked: false,
    draft: `${who}님, 안녕하세요. 달빛 공방입니다. ‘${q}’ 관련 답변입니다.`, choices: [{ id: 'handled', label: '이 연락은 처리했어요' }], canExport: true, label: '연락문 저장' });
  const BALANCE = { id: 'sales-balance-qa-park', kind: 'balance', title: '박지훈님 잔금 안내', detail: '건번호 A03\n확정 합계 600,000원\n잔금 450,000원', blocked: false, draft: '박지훈님, 안녕하세요.\n남은 금액 450,000원을 확인해 주세요.', choices: [], canExport: true, label: '견적과 정산 자료 저장' };
  const WAIT = { id: 'sales-wait-qa-yoon', kind: 'wait', title: '윤하늘님에게 빈자리 안내', detail: `자리번호 S1\n${ymd(1)} 14:00~16:00\n대기 1번 윤하늘님\n직접 보낸 뒤 연락을 기록하세요.`, blocked: false,
    draft: `윤하늘님, 안녕하세요. 대기하신 ${ymd(1)} 14:00~16:00에 자리가 생겼습니다.`, choices: [{ id: 'contacted', label: '직접 연락했어요' }, { id: 'pass', label: '이번 순서 넘기기' }], canExport: false, label: '' };
  let rev = 1;
  const opsOf = cards => ({ revision: String(rev++).padStart(24, '0'), asOf: ymd(0), month: ymd(0).slice(0, 7), source: '솔리오 사업 자료', cards, notices: [], recipes: [], suggestion: null, message: '' });
  const config = { subs: subsReady, ops: opsOf([LEAD('kim', '김서연', '머그 네 개 포장이 되나요?'), LEAD('lee', '이도윤', '주말에도 여시나요?'), BALANCE]) };
  const press = async (w, sel, pause = 420) => {
    if (!(await reachable(w, sel))) return false;
    await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});b.click();return true;})()`);
    await wait(pause);
    return true;
  };
  const focus = (w, sel) => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.focus({preventScroll:true});return document.activeElement===b;})()`);
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  const sizeTo = async (w, W, H) => { w.win.setContentSize(W, H); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + H; i++) await wait(50); w.win.webContents.invalidate(); await w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => {}); await wait(520); };
  // 방 그림의 비율 자리(0~1)를 진짜 마우스로 누른다
  const mouse = async (w, x, y, { button = 'left', move = false } = {}) => {
    await roll(w, 800);   // 다가가기가 끝난 방에서 자리를 잰다
    const p = await w.js(`(()=>{const r=document.querySelector(${JSON.stringify(STAGE + ' .or-world')}).getBoundingClientRect();return {x:Math.round(r.left+r.width*${x}),y:Math.round(r.top+r.height*${y})};})()`);
    w.win.webContents.sendInputEvent({ type: 'mouseMove', ...p });
    if (move) { await wait(160); return p; }
    w.win.webContents.sendInputEvent({ type: 'mouseDown', ...p, button, clickCount: 1 });
    w.win.webContents.sendInputEvent({ type: 'mouseUp', ...p, button, clickCount: 1 });
    await wait(900);
    return p;
  };
  const read = w => w.js(`(()=>{const q=s=>document.querySelector(s),of=q(${JSON.stringify(OF)}),t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();
    const vis=e=>!!e&&!e.closest('[hidden]')&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
    const place=q('#portal-entry .places .place[aria-current="page"]')?.dataset.orbArg||null;
    if(!vis(of))return {shown:false,place,playing:[...document.querySelectorAll(${JSON.stringify(STAGE + ' video')})].filter(v=>!v.paused).length};
    const st=of.querySelector('.or-stage'),a=document.activeElement,box=e=>{const r=e.getBoundingClientRect();return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)];};
    const vids=[...of.querySelectorAll('.or-who')].map(b=>{const v=b.lastElementChild;return v?{c:b.dataset.c,clip:v.dataset.clip,ready:v.readyState,t:+v.currentTime.toFixed(2),paused:v.paused,err:!!v.error,n:b.childElementCount}:{c:b.dataset.c,clip:null};});
    const tags=[...of.querySelectorAll('.or-plate')].map(p=>({bot:p.dataset.c.slice(4),sel:p.classList.contains('sel'),word:t(p.querySelector('.t2')),label:p.getAttribute('aria-label')||'',dot:p.querySelector('.or-st').className.replace('or-st','').trim(),dim:p.closest('.or-seat').classList.contains('dim'),box:vis(p)?box(p):null,tab:p.tabIndex}));
    const pic=of.querySelector('.j-head .pt img'),sb=vis(st)?box(st):null;
    return {shown:true,place,view:of.dataset.view,flat:of.hasAttribute('data-flat'),narrow:of.hasAttribute('data-narrow'),stage:sb,vids,tags,
      seg:[...of.querySelectorAll('.of-seg [role=radio]')].map(b=>({c:b.dataset.c,on:b.getAttribute('aria-checked')==='true',box:box(b)})),
      tray:(()=>{const b=of.querySelector('.or-tray'),im=of.querySelector('.or-tray-pic img');return {n:t(b?.querySelector('.of-nm')),dim:!!b?.classList.contains('dim'),pic:im?im.src.split('/').pop():'',label:b?.getAttribute('aria-label')||''};})(),
      bubble:[...of.querySelectorAll('.or-bubble.on')].map(b=>({text:t(b),box:box(b)})),title:(()=>{const g=document.createRange(),h=of.querySelector('.of-head');if(!vis(h))return null;g.selectNodeContents(h);return box(g);})(),dof:of.querySelector('.or-dof')?.classList.contains('on')||false,
      rows:[...of.querySelectorAll('.o-row')].filter(vis).length,foot:[...of.querySelectorAll('.of-more .mo-row')].filter(vis).map(b=>b.dataset.orbArg),more:of.hasAttribute('data-more'),
      detail:vis(of.querySelector('.of-detail')),pane:vis(of.querySelector('.of-detail'))?box(of.querySelector('.of-detail')):null,name:t(of.querySelector('.d-h')),cells:[...of.querySelectorAll('.of-detail .lv [role=radio]')].map(c=>c.getAttribute('aria-checked')==='true'),
      pic:pic?{src:pic.getAttribute('src'),ok:pic.complete&&pic.naturalWidth>0}:null,toast:vis(of.querySelector('.of-toast'))?t(of.querySelector('.of-toast')):null,toastBox:vis(of.querySelector('.of-toast'))?box(of.querySelector('.of-toast')):null,
      menu:vis(of.querySelector('.of-menu'))?[...of.querySelectorAll('.of-menu [role^=menuitem]')].map(x=>x.dataset.c||''):null,
      keys:vis(of.querySelector('.of-keys'))?t(of.querySelector('.of-keys')):null,focus:a&&of.contains(a)?(a.dataset.c||a.dataset.orbArg||a.className):null,
      wide:document.documentElement.scrollWidth>innerWidth+1||of.scrollWidth>of.clientWidth+1||[...of.querySelectorAll('.of-list,.of-detail')].filter(vis).some(x=>x.scrollWidth>x.clientWidth+1)};})()`);
  const see = (w, ok, timeout = 6000) => poll(() => read(w), ok, { timeout, every: 90, hold: 200 });
  const asked = w => w.js(`performance.getEntriesByType('resource').filter(r=>r.name.includes('/assets/office3d/')).length`);
  const wins = [];
  async function enter({ view = null, reduced = false } = {}) {
    const w = await open({ width: 1440, height: 940 });
    wins.push(w);
    const t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: '23:00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5 }, book: {} }))});${view ? `localStorage.setItem(${JSON.stringify(VIEW)},${JSON.stringify(view)});` : ''}return true;})()`);
    if (reduced) { w.win.webContents.debugger.attach('1.3'); await w.win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); }
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    await settle(w);
    return { w, ok: a.ok };
  }
  const inside = (b, s, gap = 0) => !!b && !!s && b[0] >= s[0] - gap && b[1] >= s[1] - gap && b[2] <= s[2] + gap && b[3] <= s[3] + gap;
  // 말풍선이 제 친구의 얼굴(몸의 가운데)을 덮지 않는다
  const face = async (w, bot) => {
    const { ROOM: R } = await import('../renderer/solio-office-room3d.mjs'), f = R.friends[CHAR[bot]];
    const r = await w.js(`(()=>{const r=document.querySelector(${JSON.stringify(STAGE + ' .or-world')}).getBoundingClientRect();return [r.left,r.top,r.width,r.height];})()`);
    const x = v => r[0] + v * r[2], y = v => r[1] + v * r[3], dx = (f.right - f.left) * 0.12, dy = (f.foot[1] - f.top[1]) * 0.12;
    return [x(f.left + dx), y(f.top[1] + dy), x(f.right - dx), y(f.foot[1] - dy)];
  };
  const cross = (a, b) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;

  try {
    if (part('a')) {
    /* ── 1. 처음 여는 사무실은 3D 보기다. 열기 전에는 방의 그림을 하나도 읽지 않는다 ── */
    const { w, ok } = await enter();
    const before = await asked(w);
    const p = await press(w, TAB('more'));
    const s1 = await see(w, v => v.shown && v.view === 'room' && v.vids.every(x => x.clip && x.ready >= 2 && !x.paused), 12000);
    check('office3d 1 the office opens as the 3D room with six friends moving, and nothing of it is read before that', ok && before === 0 && p && s1.view === 'room' && s1.vids.length === 6 && s1.vids.every(x => x.ready >= 2 && !x.paused && !x.err), { ok, p, before, vids: s1.vids });
    check('office3d 2 every bot has a name tag inside the room with its state in words, the list rows stay away, and one bot is selected', s1.tags.length === 6 && ORDER.every(b => { const g = s1.tags.find(x => x.bot === b); return g && g.word && g.label.includes(g.word) && inside(g.box, s1.stage, 1); }) && s1.rows === 0 && s1.tags.filter(x => x.sel).length === 1 && !s1.wide, { tags: s1.tags, stage: s1.stage });
    // 친구마다 맨 위의 영상만 적는다. 앞 영상은 다 덮일 때까지 아래에 남는데, 숨은 창은 장을 청할 때만 그려서 오래 남는다
    // 여는 장면: 오늘 올린 일이 있는 친구들이 일하던 모습을 한 번 보이고 카드를 쟁반에 올린다
    await w.js(`(()=>{window.__clips=[];const f=()=>{for(const b of document.querySelectorAll(${JSON.stringify(STAGE + ' .or-who')}))if(b.lastElementChild)window.__clips.push(b.dataset.c+':'+b.lastElementChild.dataset.clip);if(document.querySelector(${JSON.stringify(STAGE + ' .or-fly')}))window.__clips.push('fly');if(window.__clips.length<400000)setTimeout(f,60);};f();return true;})()`);
    await roll(w, 1700);
    await shoot(w, 'office3d-opening-1440', { moving: true });
    await roll(w, 3800);
    const s3 = await see(w, v => Number(v.tray.n) > 0 && v.tray.pic.startsWith(`tray_${Math.min(6, Number(v.tray.n))}_`), 9000), acted = [...new Set(await w.js('window.__clips'))];
    check('office3d 3 on opening, the friends who put something up show the work once and their cards land on the tray, which says the same number', Number(s3.tray.n) >= 3 && s3.tray.label.includes(s3.tray.n + '가지') && ['mongle:work', 'yuzu:work', 'fly'].every(x => acted.includes(x)) && !acted.includes('mongle:alert') && s3.tray.pic.startsWith('tray_'), { tray: s3.tray, acted });
    await capture(w, 'office3d-1440', { moving: true });
    await theme(w, 'day'); await capture(w, 'office3d-1440-light', { moving: true }); await theme(w, null); await wait(200);
    // 되풀이: 3초짜리 영상이 끝까지 가서 처음으로 돌아온다
    const beat = await w.js(`(async()=>{const box=[...document.querySelectorAll(${JSON.stringify(STAGE + ' .or-who')})],seen=box.map(()=>({c:'',n:0,log:[]})),last=box.map(()=>[null,0]);box.forEach((b,i)=>{seen[i].c=b.dataset.c;});
      const end=Date.now()+9000;let k=0;while(Date.now()<end&&!seen.every(x=>x.n)){box.forEach((b,i)=>{const v=b.lastElementChild;if(last[i][0]===v&&v.currentTime<last[i][1]-0.5)seen[i].n++;last[i]=[v,v.currentTime];if(k%10===0)seen[i].log.push(v.dataset.clip+' '+v.currentTime.toFixed(2)+(v.paused?' paused':'')+(v.ended?' ended':'')+(v.loop?'':' once')+' r'+v.readyState+' s'+v.seeking);});k++;await new Promise(r=>setTimeout(r,40));}return seen;})()`);
    check('office3d 4 each friend keeps looping', beat.length === 6 && beat.every(x => x.n >= 1), beat.every(x => x.n >= 1) ? { loops: beat.map(x => x.n) } : { beat });
    // 틈틈이 일하기: 13초 안에 한 친구가 자기 일을 만지고, 이름표의 상태는 그대로다
    const t0 = (await read(w)).tags.map(x => x.word).join();
    await roll(w);
    await w.js('window.__clips.length=0');
    const busy = await poll(() => w.js('[...new Set(window.__clips)].filter(x=>/:work/.test(x))'), v => v.length > 0, { timeout: 15000, every: 200, hold: 0 });
    check('office3d 4b between things, a friend tinkers with its own work and no state word changes', busy.length === 1 && (await read(w)).tags.map(x => x.word).join() === t0, { busy, t0 });

    /* ── 2. 친구를 누르면 다가가고, 자세히가 그 봇이 된다. Esc와 빈 자리가 물러난다 ── */
    await w.js('window.__clips.length=0');
    await mouse(w, 0.27, 0.66);
    await roll(w, 1000);   // 다가가고 판이 나오는 움직임이 끝난 뒤에 자리를 잰다
    const n1 = await see(w, v => v.tags?.find(x => x.sel)?.bot === 'grant' && v.dof);
    const clear = n1.pane && [n1.stage[0], n1.stage[1], n1.pane[0], n1.stage[3]];   // 자세히 판이 가리지 않는 자리
    check('office3d 5 a click on a friend selects that bot, comes closer, lets it speak and brings its panel over the room', !s3.detail && n1.detail && inside(n1.pane, n1.stage) && inside(n1.tags.find(x => x.sel)?.box, clear) && n1.tags.find(x => x.sel)?.bot === 'grant' && n1.name.includes('비토') && n1.bubble.length === 1 && inside(n1.bubble[0].box, clear) && n1.tags.filter(x => !x.dim).every(x => CHAR[x.bot] === 'bito') && n1.tray.dim && /face_bito_/.test(n1.pic?.src || '') && n1.pic.ok && /Esc/.test(n1.keys || ''), n1);
    const hi = await poll(() => w.js('[...new Set(window.__clips)].filter(x=>/:joy/.test(x))'), v => v.length > 0, { timeout: 4000, every: 100, hold: 0 });
    check('office3d 5b the friend that was clicked greets once', hi.join() === 'bito:joy', { hi });
    await capture(w, 'office3d-near-bito-1440', { moving: true });
    await key(w, 'J'); await wait(900);
    const n2 = await see(w, v => v.tags.find(x => x.sel)?.bot === 'guard');
    check('office3d 6 J walks to the next friend while staying close', n2.tags.find(x => x.sel)?.bot === 'guard' && n2.dof && n2.tags.filter(x => !x.dim).every(x => CHAR[x.bot] === 'solio'), { tags: n2.tags });
    await capture(w, 'office3d-near-solio-1440', { moving: true });
    await key(w, 'Escape'); await roll(w, 900);   // 판이 접히고 방이 물러날 때까지 장을 돌린다
    const n3 = await see(w, v => !v.dof && v.tags.every(x => !x.dim));
    check('office3d 7 Esc steps back to the whole room, folds the panel and keeps the selection', !n3.dof && !n3.detail && n3.tags.every(x => !x.dim && x.tab === 0) && n3.tags.find(x => x.sel)?.bot === 'guard' && /J와 K/.test(n3.keys || ''), { tags: n3.tags, keys: n3.keys });
    // 이름표로도 고른다: 디자인 봇은 모루다
    await press(w, TAG('design'), 900);
    const n4 = await see(w, v => v.tags.find(x => x.sel)?.bot === 'design' && v.dof);
    check('office3d 8 the name tag picks its friend and comes closer', n4.tags.find(x => x.sel)?.bot === 'design' && n4.name.includes('모루') && n4.tags.filter(x => !x.dim).every(x => CHAR[x.bot] === 'moru'), { name: n4.name, tags: n4.tags });
    await capture(w, 'office3d-near-moru-1440', { moving: true });
    // 나머지 셋도 다가간 모습이 판에 가리지 않는다. 노야는 방의 오른쪽 끝에 앉아 있어 벽을 이어 붙인 자리까지 보인다
    for (const b of ['guest', 'money', 'mkt']) {
      await key(w, 'Escape'); await roll(w, 700);   // 다가간 동안 다른 이름표는 누를 수 없다
      const went = await press(w, TAG(b), 300);
      await roll(w, 1000);
      const v = await see(w, x => x.tags.find(y => y.sel)?.bot === b && x.dof && x.bubble.length === 1), free = v.pane && [v.stage[0], v.stage[1], v.pane[0], v.stage[3]];
      check(`office3d 8a close to ${CHAR[b]}, its tag and its words stay clear of the panel`, went && v.dof && v.tags.find(x => x.sel)?.bot === b && !!free && inside(v.tags.find(x => x.sel)?.box, free) && v.bubble.length === 1 && inside(v.bubble[0].box, free) && !cross(v.bubble[0].box, await face(w, b)), { went, pane: v.pane, tag: v.tags.find(x => x.sel), bubble: v.bubble });
      await capture(w, `office3d-near-${CHAR[b]}-1440`, { moving: true });
    }
    await key(w, 'Escape'); await roll(w, 700);
    await press(w, TAG('design'), 900);
    await see(w, v => v.dof);
    const fb = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(B('far'))});return !!b&&!b.hidden&&b.textContent.trim();})()`);
    await press(w, B('far'), 800);
    const n6 = await see(w, v => !v.dof);
    check('office3d 8b a button in the room steps back too, and the focus goes to the chosen tag', fb === '전체 보기' && !n6.dof && n6.focus === 'bot:design', { fb, focus: n6.focus });
    await press(w, TAG('design'), 900);
    const again = await see(w, v => v.dof && v.detail);
    check('office3d 8c the tag of the bot that is already chosen comes closer again and brings its panel', again.dof && again.detail && again.name.includes('모루'), { dof: again.dof, detail: again.detail, name: again.name });
    await mouse(w, 0.5, 0.07);
    const n5 = await see(w, v => !v.dof);
    check('office3d 9 a click on the empty wall steps back', !n5.dof && n5.tags.find(x => x.sel)?.bot === 'design' && !/Esc/.test(n5.keys || ''), { dof: n5.dof, keys: n5.keys });

    /* ── 3. 오른쪽 클릭은 그 친구의 메뉴다 ── */
    await mouse(w, 0.68, 0.7, { button: 'right' });
    const m1 = await see(w, v => Array.isArray(v.menu) && v.menu.length > 0);
    check('office3d 10 a right click on a friend opens the menu of its bot', Array.isArray(m1.menu) && m1.menu.filter(x => /^lv:guard:/.test(x)).length === 3, { menu: m1.menu });
    await key(w, 'Escape');
    await see(w, v => v.menu === null);

    /* ── 4. 업무 강도를 바꾸면 그 친구가 바뀐 강도로 말하고, 되돌리기 알림은 떠 있는 판 위에 선다 ── */
    // 자판만으로: 이름표에서 Enter를 누르면 다가가고, 초점은 떠오른 판의 업무 강도 칸으로 간다
    await focus(w, TAG('guard')); await key(w, 'Enter'); await roll(w, 1000);
    const e1 = await see(w, v => v.dof && /^lv:guard:/.test(v.focus || ''));
    check('office3d 10b Enter on a name tag comes closer and puts the focus on the work level in the panel', e1.dof && e1.detail && e1.tags.find(x => x.sel)?.bot === 'guard' && /^lv:guard:/.test(e1.focus || ''), { focus: e1.focus, dof: e1.dof, detail: e1.detail });
    await press(w, B('lv:guard:1'), 500);
    const g1 = await see(w, v => v.cells?.[1] && v.bubble.length === 1 && !!v.toast);
    await roll(w, 700);
    const overlap = await w.js(`(()=>{const b=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom];},t=document.querySelector(${JSON.stringify(OF + ' .of-toast')}),s=document.querySelector(${JSON.stringify(OF + ' .of-detail')});return {toast:b(t),pane:b(s)};})()`);
    check('office3d 11 changing the work level makes that friend answer, and the undo line stays off the friend', g1.cells[1] && g1.bubble.length === 1 && g1.tags.find(x => x.sel)?.bot === 'guard' && /업무 강도/.test(g1.toast) && overlap.toast[0] >= overlap.pane[0] - 1, { cells: g1.cells, bubble: g1.bubble, toast: g1.toast, overlap });
    await capture(w, 'office3d-level-1440', { moving: true });
    await press(w, B('undo'));
    await see(w, v => v.cells?.[0]);
    await key(w, 'Escape'); await wait(700);

    /* ── 5. 일이 새로 올라오면 친구가 손을 들고 카드가 날아가 쌓인다. 끝내면 걷힌다 ── */
    const was = Number((await read(w)).tray.n);
    // 다른 자리(내 가게)에 다녀오는 사이 빈자리 안내가 하나 새로 생겼다
    await w.js(`window.__orbFixture.configure(${JSON.stringify({ ops: opsOf([...config.ops.cards, WAIT]) })})`);
    await press(w, TAB('setup'), 900);
    await w.js('window.__clips.length=0');
    await press(w, TAB('more'), 100);
    const t1 = await see(w, v => Number(v.tray?.n) === was + 1, 9000);
    await roll(w, 1800);
    const clips = [...new Set(await w.js('window.__clips'))];
    const t2 = await read(w);
    check('office3d 12 when a bot puts up something new, its friend raises a hand and a card flies to the tray', Number(t1.tray?.n) === was + 1 && clips.includes('mongle:alert') && clips.includes('fly') && t2.bubble.length === 1, { was, tray: t2.tray, clips, bubble: t2.bubble });

    /* ── 6. 쟁반은 오늘 목록으로 간다. 방을 떠나면 영상이 멈추고, 돌아오면 이어서 돈다 ── */
    await press(w, B('today'), 900);
    const o1 = await see(w, v => v.place === 'oneclick');
    check('office3d 13 the tray opens the today list, and the room stops moving while it is away', o1.place === 'oneclick' && o1.playing === 0, o1);
    await press(w, TAB('more'), 600);
    const o2 = await see(w, v => v.shown && v.vids.every(x => !x.paused));
    check('office3d 14 coming back, everyone moves again', o2.shown && o2.vids.every(x => !x.paused && x.ready >= 2), { vids: o2.vids });

    w.win.destroy();
    }

    if (part('b')) {
    const { w } = await enter();
    await press(w, TAB('more'));
    await roll(w, 7000);   // 여는 장면이 끝난 뒤부터 본다
    const o2 = await see(w, v => v.shown && v.vids.every(x => x.clip && x.ready >= 2 && !x.paused), 12000);
    /* ── 7. 보기 바꾸기: V와 단추. 고른 보기는 남고, 단추는 두 보기에서 같은 자리에 있다 ── */
    await focus(w, TAG('money'));
    await key(w, 'V');
    const v1 = await see(w, v => v.view === 'brief' && v.rows === 6);
    const kept = await w.js(`localStorage.getItem(${JSON.stringify(VIEW)})`);
    check('office3d 15 V turns to the short list, the switch stays in place and the choice is kept', v1.view === 'brief' && v1.rows === 6 && !v1.stage && kept === 'brief' && JSON.stringify(v1.seg.map(x => x.box)) === JSON.stringify(o2.seg.map(x => x.box)) && v1.seg[0].on && v1.foot.includes('settings'), { kept, a: o2.seg, b: v1.seg });
    await roll(w, 400);
    const quiet = await w.js(`[...document.querySelectorAll(${JSON.stringify(STAGE + ' video')})].filter(v=>!v.paused).length`);
    check('office3d 16 the hidden room does not keep playing', quiet === 0, { quiet });
    await capture(w, 'office3d-brief-1440', { moving: true });
    await press(w, B('view:room'), 700);
    const v2 = await see(w, v => v.view === 'room' && v.vids.every(x => !x.paused));
    check('office3d 17 the switch brings the room back', v2.view === 'room' && v2.rows === 0 && v2.focus === 'view:room' && v2.vids.every(x => !x.paused), { view: v2.view, focus: v2.focus, vids: v2.vids });
    await key(w, 'Left');
    const v3 = await see(w, v => v.view === 'brief');
    check('office3d 18 the arrow keys move the switch and the focus follows', v3.view === 'brief' && v3.focus === 'view:brief', { view: v3.view, focus: v3.focus });
    await key(w, 'Right');
    await see(w, v => v.view === 'room');

    /* ── 8. 다른 메뉴: 발치 줄이 펴지고, 바깥을 누르거나 Esc로 접힌다 ── */
    await press(w, B('more'), 400);
    const x1 = await see(w, v => v.more && v.foot.length > 1);
    check('office3d 19 the other menu opens the rows that live under the office', x1.more && x1.foot.includes('inbox') && x1.foot.includes('settings') && !!x1.focus, { foot: x1.foot, focus: x1.focus });
    await capture(w, 'office3d-more-1440', { moving: true });
    await key(w, 'Escape');
    const x2 = await see(w, v => !v.more);
    check('office3d 20 Esc folds it and the focus goes back to its button', !x2.more && x2.focus === 'more', { focus: x2.focus });

    /* ── 9. 창 크기: 가장 작은 창까지 방이나 목록이 잘리지 않는다 ── */
    for (const [W, H] of [[1920, 1040], [1280, 800], [1100, 760], [960, 680], [861, 700], [768, 544], [640, 453], [390, 844]]) {
      await sizeTo(w, W, H);
      const z = await see(w, v => v.shown && (v.flat ? v.rows === 6 : v.rows === 0));
      const tags = z.tags.filter(x => x.box), hit = tags.flatMap((a, i) => tags.slice(i + 1).filter(b => cross(a.box, b.box)).map(b => `${a.bot}/${b.bot}`));
      check(`office3d 21 at ${W}x${H} nothing runs over: the room shows its tags apart, or the six rows stand under it`, z.shown && !z.wide && (z.flat ? z.rows === 6 && z.foot.includes('settings') && !(await w.js(`!!document.querySelector(${JSON.stringify(B('more'))})`)) : tags.length === 6 && hit.length === 0 && tags.every(x => inside(x.box, z.stage, 1))), { flat: z.flat, narrow: z.narrow, hit, stage: z.stage, tags: tags.map(x => [x.bot, x.box]), wide: z.wide });
      await capture(w, `office3d-size-${W}x${H}`, { moving: true });
      if (z.flat || ![1920, 1280, 960].includes(W)) continue;
      // 전체 보기에서 봇을 하나씩 골라 말하게 한다. 말풍선이 벽 위의 제목이나 방 밖으로 나가지 않는다
      await focus(w, TAG(ORDER[0]));
      const over = [], said = new Set();
      let was = z.tags.find(x => x.sel)?.bot;
      for (const k of 'KJJJJJKKKKK') {   // 어디서 시작하든 여섯이 한 번씩은 새로 골라져 말한다
        await key(w, k);
        await roll(w, 450);
        const now = (await read(w)).tags.find(x => x.sel)?.bot;
        if (now === was) continue;
        was = now;
        if (said.has(now)) continue;
        const v = await see(w, x => x.bubble.length === 1 && !x.dof, 3000), say = v.bubble[0]?.box;
        if (say) said.add(now);
        if (!say || !v.title || cross(say, v.title) || !inside(say, v.stage, 1)) over.push([now, say, v.title]);
        if (W !== 1280 && ['money', 'design'].includes(now)) await shoot(w, `office3d-say-${now}-${W}`, { moving: true });
      }
      check(`office3d 21b at ${W}x${H} what each friend says stays clear of the headline and inside the room`, said.size === ORDER.length && over.length === 0, { over, said: [...said] });
    }
    // 넓고 낮은 창에서도 벽 위의 제목이 친구의 얼굴에 얹히지 않는다
    for (const [W, H] of [[1920, 1040], [1536, 816], [1440, 700], [1366, 700], [1280, 640], [900, 480]]) {
      await sizeTo(w, W, H);
      const z = await see(w, v => v.shown && !v.flat && !!v.title), on = [];
      for (const b of ORDER) { const f = await face(w, b); if (z.title && cross(z.title, f)) on.push([b, f.map(Math.round)]); }
      check(`office3d 21c at ${W}x${H} the headline on the wall stays off every face`, !!z.title && on.length === 0, { title: z.title, on });
      await shoot(w, `office3d-low-${W}x${H}`, { moving: true });
    }
    // 전체 보기에서 오른쪽 클릭 메뉴로 업무 강도를 바꿔도 되돌리기 알림이 이름표를 덮지 않는다
    for (const [W, H] of [[1440, 940], [960, 680]]) {
      await sizeTo(w, W, H);
      await see(w, v => v.shown && !v.flat);
      await mouse(w, 0.68, 0.7, { button: 'right' });
      const m = await see(w, v => Array.isArray(v.menu) && v.menu.length > 0), to = (m.menu || []).filter(x => /^lv:guard:/.test(x));
      const cur = await w.js(`[...document.querySelectorAll(${JSON.stringify(OF + ' .of-menu [aria-checked]')})].findIndex(x=>x.getAttribute('aria-checked')==='true')`);
      await press(w, `${OF} .of-menu [data-c="${to[cur === 1 ? 2 : 1]}"]`, 300);
      const v = await see(w, x => !!x.toastBox), under = v.tags.filter(x => x.box && v.toastBox && cross(x.box, v.toastBox)).map(x => x.bot);
      check(`office3d 21d at ${W}x${H} the undo line in the whole room stays off the name tags`, !!v.toastBox && !v.dof && under.length === 0, { toast: v.toastBox, under, tags: v.tags.map(x => [x.bot, x.box]) });
      await roll(w, 500);
      await shoot(w, `office3d-toast-${W}`, { moving: true });
      await see(w, x => !x.toastBox, 12000);
    }
    // 방이 보이는 가장 좁은 창에서 다가가도 친구와 말풍선이 판에 가리지 않는다
    await sizeTo(w, 960, 680);
    await see(w, v => v.shown && !v.flat);
    for (const b of ['mkt', 'guard']) {
      const went = await press(w, TAG(b), 300);
      await roll(w, 1000);
      const v = await see(w, x => x.dof && x.tags.find(y => y.sel)?.bot === b && x.bubble.length === 1), free = v.pane && [v.stage[0], v.stage[1], v.pane[0], v.stage[3]];
      check(`office3d 21a at 960x680 close to ${CHAR[b]}, its tag and its words stay clear of the panel`, went && v.dof && !v.wide && !!free && inside(v.tags.find(x => x.sel)?.box, free) && v.bubble.length === 1 && inside(v.bubble[0].box, free) && !cross(v.bubble[0].box, await face(w, b)), { went, pane: v.pane, tag: v.tags.find(x => x.sel), bubble: v.bubble, wide: v.wide });
      await capture(w, `office3d-near-${CHAR[b]}-960`, { moving: true });
      await key(w, 'Escape'); await roll(w, 700);
    }
    // 이름표는 유주의 상태 글이 가장 길 때도 서로 겹치지 않는다
    await sizeTo(w, 1280, 800);
    await see(w, v => v.shown && !v.flat);
    const word = JSON.stringify(`${B('bot:money')} .t2 span`), wordWas = await w.js(`(()=>{const e=document.querySelector(${word});const k=e.textContent;e.textContent='12월 28일 오전 10시 30분';return k})()`);
    await sizeTo(w, 1272, 796);
    const lw = await see(w, v => v.shown && !v.flat), lt = lw.tags.filter(x => x.box), ly = lt.find(x => x.bot === 'money');
    const lh = lt.flatMap((a, i) => lt.slice(i + 1).filter(b => cross(a.box, b.box)).map(b => `${a.bot}/${b.bot}`));
    check('office3d 21b the longest word on the accounting tag still leaves room for the design tag', lt.length === 6 && lh.length === 0 && !!ly && await w.js(`document.querySelector(${word}).textContent`) === '12월 28일 오전 10시 30분', { hit: lh, wordWas, tags: lt.map(x => [x.bot, x.box]) });
    await capture(w, 'office3d-long-word-1272', { moving: true });
    await w.js(`document.querySelector(${word}).textContent=${JSON.stringify(wordWas)}`);
    await sizeTo(w, 390, 844);
    await see(w, v => v.shown && v.flat && v.rows === 6);
    // 좁은 판: 방을 눌러도 다가가지 않고 그 봇의 자세히가 덮인다
    await w.js(`document.querySelector(${JSON.stringify(OF + ' .of-list')}).scrollTop=0`);
    await mouse(w, 0.68, 0.7);
    const q1 = await see(w, v => v.detail);
    check('office3d 22 at 390 a tap on a friend opens its detail over the list', q1.detail && q1.name.includes('솔리오'), { detail: q1.detail, name: q1.name });
    await capture(w, 'office3d-narrow-detail-390', { moving: true });
    await press(w, B('back'));
    await sizeTo(w, 1440, 940);

    /* ── 10. 다시 켜도 고른 보기가 남고, 계정을 나가면 방이 비워진다 ── */
    await w.js("window.__orbFixture.restore({configured:true,status:'signed-out',signedIn:false,sessionGeneration:99,accountGeneration:'90000000-0000-4000-8000-000000000009'})");
    await wait(900);
    const gone = await w.js(`(()=>{const s=document.querySelector(${JSON.stringify(STAGE)});return s?{vids:s.querySelectorAll('video').length,words:[...s.querySelectorAll('.t2 span')].map(x=>x.textContent).join(''),bub:[...s.querySelectorAll('.or-bubble')].map(x=>x.textContent).join(''),n:s.querySelector('.or-tray .of-nm').textContent,pic:s.querySelectorAll('.or-tray-pic img').length}:null;})()`);
    check('office3d 23 signing out empties the room: no state, no words, no cards', !gone || (gone.vids === 0 && !gone.words && !gone.bub && !gone.n && gone.pic === 0), gone || {});
    w.win.destroy();

    /* ── 11. 움직임을 줄인 설정: 영상은 멈춘 첫 장으로 서고, 다가가기는 바로 바뀐다 ── */
    const r = await enter({ reduced: true });
    await press(r.w, TAB('more'));
    const r1 = await see(r.w, v => v.shown && v.vids.every(x => x.clip));
    await wait(700);
    const r2 = await read(r.w);
    check('office3d 24 with reduced motion nobody moves and the room is still whole', r.ok && r1.vids.length === 6 && r2.vids.every(x => x.paused && !x.err) && r2.tags.length === 6, { vids: r2.vids });
    await capture(r.w, 'office3d-still-1440', { moving: true });
    r.w.win.destroy();

    /* ── 12. 간략히를 골라 둔 계정은 간략히로 열리고, 방의 그림을 읽지 않는다 ── */
    const b = await enter({ view: 'brief' });
    await press(b.w, TAB('more'));
    const b1 = await see(b.w, v => v.shown && v.view === 'brief');
    check('office3d 25 a kept short view opens as the short list without reading the room', b.ok && b1.view === 'brief' && b1.rows === 6 && (await asked(b.w)) === 0, { view: b1.view, rows: b1.rows });
    b.w.win.destroy();
    }
    check('office3d no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const x of wins) { try { if (!x.win.isDestroyed()) x.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
  }
};
// 혼자 돌리면 확인은 하나도 하지 않고 성공으로 끝나므로 막는다.
if (require.main === module) {
  console.error('혼자 돌지 않는 파일이다. ORB_QA_ONLY=office3d node desktop/tools/orb-face-browser-qa.cjs <결과 폴더>');
  process.exitCode = 2;
}
