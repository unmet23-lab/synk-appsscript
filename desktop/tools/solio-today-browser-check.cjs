'use strict';
// 솔리오 「오늘」 첫 화면과 다섯 자리의 실제 Chromium 흐름(2026-12-13 메뉴 정리 1단계).
// orb-face-browser-qa.cjs가 ORB_QA_ONLY=today(비우면 모두)일 때 main 판에서 부른다. 설계: docs/SHIFT/솔리오_메뉴정리_구현설계_20261213.md 6절 「화면」.
// 1440×940과 960×680(창의 가장 작은 크기), 다크(기본)와 라이트에서 누르기 전, 도는 중, 끝난 뒤(챙길 것 0, 1, 넷 이상), 묶음 시트, 더 보기,
// 내 AI 세팅, 가게 숏폼과 사업계획서 다녀오기, 펼침, 찾기를 사람처럼 누르고(손 밑에 있는지 본 뒤 초점을 두고 Enter, Esc) 찍는다.
// 캡처마다 capture가 가로 넘침과 창 밖 글을 재고, 흐름이 끝나면 이 흐름의 콘솔 오류와 바깥 요청이 0인지 본다.
// ORB_QA_TODAY_PROBE=1이면 계정마다 끝난 뒤 줄의 판정만 적고 찍지 않는다(합성 자료를 고를 때).

module.exports = async ({ open, boot, until, wait, capture, check, key, signedIn, subsReady, subsRich, subsNone, reachable, poll, consoleErrors, blockedRequests }) => {
  const PROBE = process.env.ORB_QA_TODAY_PROBE === '1';
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length;
  // 앱의 가장 작은 창 960×680과 좁게 줄인 창 390×844까지 찍는다(390에서 두 단이 무너진 것을 12-13 실화면 점검 inbox 30이 찾았다)
  const SIZES = [[1440, 940], [960, 680], [390, 844]];
  const G = 1024 ** 3, now = Date.now();
  const TD = '#portal-entry [data-room=solio-oneclick] [data-td]';
  const GO = TD + ' [data-td-go]', AGAIN = TD + ' [data-td-again]';
  const MORE_BTN = '#portal-entry [data-more-btn]';

  /* ── 합성 자료 ── */
  // PC 진단: 메모리와 드라이브 둘. low면 C 드라이브가 거의 찼다
  const pc = low => {
    const t = new Date(now - 60e3).toISOString();
    return { ok: true, available: true, reading: false, changed: [], profile: { readAt: t, slowAt: t, cpu: { cores: 8 }, mem: { totalGb: 15.7, freeGb: 6.1 }, gpu: { adapters: 1, memMb: 6144 },
      drives: { shown: [{ letter: 'C', size: 256 * G, free: (low ? 6 : 140) * G }, { letter: 'D', size: 1000 * G, free: 640 * G }], hidden: [] } } };
  };
  // 업무 백업: 엔진을 아직 깔지 않은 판(경고)
  const noEngine = { ok: true, available: true, view: 'no-engine', now: new Date(now).toISOString(), engine: { installed: false, version: null }, status: null,
    feed: { state: 'available', version: '0.7.0' }, install: { phase: 'idle', progress: 0, code: null, mode: null }, oneclick: null, space: null, app: null };
  const office = { available: true, departments: [], sessions: [], settings: { view: 'tilted', manualCap: 6 } };

  /* ── 돕는 것 ── */
  const resize = async (w, W, H) => {
    w.win.setContentSize(W, H);
    for (let i = 0; i < 40 && (await w.js('innerWidth+"x"+innerHeight')) !== W + 'x' + H; i++) await wait(50);
    await wait(260);
  };
  const themeOf = w => w.js('document.documentElement.dataset.theme??null');
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  // 숨은 창은 1초에 한 번만 그려서 여닫는 움직임이 늦게 끝난다(시트가 반쯤 투명하게 찍혔다). 찍거나 누르기 전에 끝이 있는 움직임이 모두 끝나기를 3초까지 기다린다
  const settle = w => w.js(`Promise.race([Promise.all(document.getAnimations().filter(a=>a.playState==='running'&&Number.isFinite(a.effect?.getComputedTiming?.().endTime)).map(a=>a.finished.catch(()=>null))),new Promise(r=>setTimeout(r,3000))]).then(()=>true)`);
  // 그 요소를 품은 가장 가까운 스크롤 칸(overflow auto · scroll)만 내려 요소의 위끝을 칸 위에서 gap만큼 아래에 둔다.
  // scrollIntoView는 overflow hidden인 문서까지 움직여 머리를 화면 밖으로 민다(사람의 휠로는 생기지 않는 화면이다)
  const scrollTo = (w, sel, gap) => w.js(`(()=>{const el=document.querySelector(${JSON.stringify(sel)});if(!el)return false;let r=el.parentElement;
    while(r&&!(r.scrollHeight>r.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(r).overflowY)))r=r.parentElement;if(!r)return false;
    r.scrollTop+=el.getBoundingClientRect().top-r.getBoundingClientRect().top-${Number(gap) || 0};return true;})()`);
  // 두 크기에서 다크와 라이트를 찍는다. 찍은 뒤 1440×940과 처음 테마로 돌린다
  async function shots(w, name, { light = true } = {}) {
    if (PROBE) return;
    const was = await themeOf(w);
    for (const [W, H] of SIZES) {
      await resize(w, W, H);
      await settle(w);
      await capture(w, `today-${name}-${W}`);
      if (light) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `today-${name}-${W}-light`); await theme(w, was); await wait(200); await settle(w); }
    }
    await resize(w, 1440, 940);
    await settle(w);
  }
  // 손 밑에 있는 단추만 사람처럼 누른다: 움직임이 멎은 뒤 초점을 두고 Enter(글자 사건까지)
  async function press(w, sel) {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    const on = await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`);
    if (!on) return false;
    await key(w, 'Return');
    await wait(380);
    return true;
  }
  const look = w => w.js(`(()=>{
    const vis=b=>!!b&&!b.hidden&&!b.closest('[hidden],[inert]')&&b.getClientRects().length>0&&getComputedStyle(b).visibility!=='hidden';
    const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
    const td=q(${JSON.stringify(TD)}),go=td?.querySelector('[data-td-go]'),sheet=q('#orb-td-sheet'),more=q('#orb-more'),st=q('#portal-entry .orb-stage'),sn=q('#portal-entry [data-office-subnav]');
    const fa=document.activeElement;
    return {
      today:vis(td),phase:td?.dataset.phase||null,
      say:td?[...td.querySelectorAll('.td-say span')].map(s=>s.textContent):[],
      go:vis(go)?{text:go.textContent.replace('→','').trim(),disabled:go.getAttribute('aria-disabled')==='true'}:null,
      again:vis(td?.querySelector('[data-td-again]'))?td.querySelector('[data-td-again]').textContent:null,
      bar:vis(td?.querySelector('.td-bar'))?parseFloat(td.querySelector('.td-bar i').style.width)||0:null,
      groups:td?[...td.querySelectorAll('[data-td-group]')].map(b=>({key:b.dataset.tdGroup,state:b.dataset.state||'',st:b.querySelector('.g-st')?.textContent.trim()||'',line:b.querySelector('.g-line')?.textContent||'',expanded:b.getAttribute('aria-expanded')})):[],
      picks:td?[...td.querySelectorAll('[data-td-pick]')].filter(vis).map(b=>b.dataset.tdPick):[],
      setups:td?[...td.querySelectorAll('.p-item.setup [data-td-pick]')].filter(vis).map(b=>b.dataset.tdPick):[],
      fixes:td?[...td.querySelectorAll('[data-td-fix]')].filter(vis).map(b=>b.dataset.tdFix+':'+b.textContent+(b.getAttribute('aria-busy')==='true'?':busy':'')):[],
      fixNotes:td?[...td.querySelectorAll('.td-fix-note')].filter(vis).map(n=>n.textContent):[],
      consent:vis(td?.querySelector('.td-consent'))?{items:[...td.querySelectorAll('.td-consent .c-list li')].map(li=>li.textContent),again:td.querySelector('.td-consent .c-again')?.textContent||'',ok:td.querySelector('.td-consent .c-ok')?.textContent||''}:null,
      sub:td?.querySelector('.td-sub')?.textContent||'',
      sched:vis(td?.querySelector('.td-sched'))?td.querySelector('.td-sched-t')?.textContent||'':'',
      pickMore:vis(td?.querySelector('.td-pick-more'))?td.querySelector('.td-pick-more').textContent:'',
      chief:td?.querySelector('.td-chief')?.textContent||'',
      chiefShown:vis(td?.querySelector('.td-chief')),rheadLine:td?.querySelector('.td-rhead')?getComputedStyle(td.querySelector('.td-rhead')).borderBottomWidth:'',
      note:vis(td?.querySelector('.td-note'))?td.querySelector('.td-note').textContent:'',
      spots:td?[...td.querySelectorAll('[data-td-spot]')].filter(vis).map(b=>b.dataset.tdSpot):[],
      sheet:vis(sheet)?{head:sheet.querySelector('#orb-td-sheet-h')?.textContent||'',rows:[...sheet.querySelectorAll('.s-row')].map(r=>r.querySelector('b')?.textContent+':'+(r.dataset.tone||'')+':'+(r.querySelector('.s-word')?.textContent||'')),open:[...sheet.querySelectorAll('[data-td-row]')].filter(vis).map(b=>b.dataset.tdRow)}:null,
      more:vis(more)?[...more.querySelectorAll('.ms-item')].filter(vis).map(b=>b.dataset.orbArg):null,
      moreBtn:vis(q(${JSON.stringify(MORE_BTN)}))?q(${JSON.stringify(MORE_BTN)}).getAttribute('aria-label'):null,
      seg:qa('#portal-entry [data-orb-seg] [role=tab]').filter(vis).length,
      subnav:vis(sn)?{back:sn.querySelector('.subnav-back')?.textContent.trim()||'',here:sn.querySelector('.subnav-here')?.textContent||'',tabs:[...sn.querySelectorAll('.subnav-tab')].filter(vis).map(b=>b.textContent.trim())}:null,
      fan:vis(q('#portal-entry .fan')),fanRooms:qa('#portal-entry .fan-room').filter(vis).map(b=>b.dataset.orbArg+':'+(b.querySelector('.fan-rn')?.textContent||'')+(b.getAttribute('aria-current')==='page'?'*':'')),fanNow:qa('#portal-entry .fan .fan-now,#portal-entry .fan .fan-rd').filter(vis).filter(e=>e.textContent==='지금 여기').length,
      palette:vis(q('#portal-entry [data-command-palette]')),
      prog:st?.dataset.prog||null,heading:q('#portal-entry [data-orb-heading]')?.textContent||'',
      focus:fa?{tag:fa.tagName,act:fa.dataset?.orbAct||'',arg:fa.dataset?.orbArg||'',group:fa.dataset?.tdGroup||'',go:fa.dataset?.tdGo!==undefined,inSheet:!!sheet&&sheet.contains(fa),inMore:!!more&&more.contains(fa),title:fa.id==='orb-td-say',cls:String(fa.className||'').slice(0,40)}:null,
    };
  })()`);
  // 오늘 회차가 끝날 때까지 기다린다(묶음 다섯 줄과 사무실 줄, 걸음마다 0.55초)
  const doneLook = w => poll(() => look(w), v => v.phase === 'done' && v.again, { timeout: 30000, every: 150, hold: 300 });
  // 끝난 뒤 묶음마다 시트를 열어 줄의 판정을 모은다(합성 자료 고르기와 결과 확인)
  async function verdicts(w) {
    const out = {};
    for (const g of (await look(w)).groups) {
      await w.js(`document.querySelector('${TD} [data-td-group="${g.key}"]').click()`);
      await wait(250);
      out[g.key] = (await look(w)).sheet?.rows || [];
      await w.js(`document.querySelector('#orb-td-sheet [data-td-sheet-close]').click()`);
      await wait(200);
    }
    return out;
  }
  // 매일 점검(메뉴 정리 2단계 2절)은 정한 시각이 지났고 오늘 몫이 아직이면 들어오자마자 저절로 돈다. 그래서 창마다 그 값을 넣어 둔다.
  // later: 사람이 누르는 흐름. 오늘 몫이 아직 오지 않은 시각(세 시간 뒤의 정각)이고, 세 시간 뒤가 내일이면 오늘 이미 점검한 것으로 적는다.
  // due: 저절로 흐름. 오늘 0시가 정한 시각이고 이 PC에서 처음 본 날이 아니다
  const TODAY_KEY = 'synk.solio.today.' + signedIn('none').account.synk_user_id;
  function schedSeed(kind) {
    const t = Date.now(), since = t - 2 * 86400e3;
    if (kind === 'due') return { v: 1, on: true, time: '00:00', since };
    const later = new Date(t + 3 * 3600e3);
    if (later.getDate() !== new Date(t).getDate()) return { v: 1, on: true, time: '09:00', since, last: { startedAt: t - 60e3, doneAt: t - 30e3, auto: false } };
    return { v: 1, on: true, time: String(later.getHours()).padStart(2, '0') + ':00', since };
  }
  async function enter(config, { shortform = false, community = false, sched = 'later' } = {}) {
    const w = await open({ width: 1440, height: 940, shortform, community });
    // 창마다 새 저장소다. 한 번 불러와 그 자리의 저장소에 넣고, boot가 다시 불러온다
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify(TODAY_KEY)},${JSON.stringify(JSON.stringify(schedSeed(sched)))});return true;})()`);
    await boot(w, config, { restore: signedIn('none'), fold: true });
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    let ready = false;
    for (let i = 0; i < 80 && !ready; i++) { ready = await reachable(w, GO); if (!ready) await wait(100); }
    return { w, ok: a.ok && ready, entered: a.ok, state: a.state };
  }
  async function sweep(w) {
    const pressed = await press(w, GO);
    const d = await doneLook(w);
    return { pressed, d };
  }

  /* ── 계정 셋: 챙길 것이 넷 이상, 하나, 없음 ── */
  const ACCOUNTS = {
    many: { config: { subs: subsRich, backup: noEngine, office }, pc: pc(true) },
    // 챙길 것 하나: AI 도구 연결, PC 보안, 사이트가 모두 양호이고 구독 하나만 곧 소진이다
    one: { config: { subs: subsReady, office, inspect: 'clean', site: 'ok' }, pc: pc(false) },
    // 챙길 것 없음: 구독을 아직 잇지 않아(확인 전) 경고가 하나도 없다
    zero: { config: { subs: subsNone, inspect: 'clean', site: 'ok' }, pc: pc(false) },
  };

  if (PROBE) {
    for (const [name, a] of Object.entries(ACCOUNTS)) {
      const { w, ok } = await enter(a.config);
      await w.js('window.__orbFixture.setPc(' + JSON.stringify(a.pc) + ')');
      const before = await look(w);
      const { d } = await sweep(w);
      check('today probe ' + name, true, { entered: ok, before: { groups: before.groups, go: before.go }, after: { phase: d.phase, say: d.say, picks: d.picks, pickMore: d.pickMore, groups: d.groups }, verdicts: await verdicts(w) });
      w.win.destroy();
    }
    return;
  }

  /* ── 1. 챙길 것 넷 이상: 누르기 전, 도는 중, 끝난 뒤, 묶음 시트, 더 보기, 다섯 자리 ── */
  {
    const { w, ok, state } = await enter(ACCOUNTS.many.config, { shortform: true });
    check('today the signed-in member lands on 오늘 with the main button under the hand', ok, state);
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(ACCOUNTS.many.pc) + ')');
    await wait(400);
    const b0 = await look(w);
    check('today before the press: 오늘 shows the date, two-line sentence, the yellow button, four groups and the three spots; no axis tabs; 더 보기 stands in the head',
      b0.today && b0.prog === 'oneclick' && b0.seg === 0 && b0.say.length === 2 && /^오늘 챙길/.test(b0.say[0]) && !!b0.go && !b0.go.disabled && b0.groups.length === 4 && b0.groups.every(g => g.state === '')
      && JSON.stringify(b0.spots) === JSON.stringify(['setup', 'shortform', 'bizplan']) && !!b0.moreBtn && b0.chief === '이 PC와 계정에서 쓰는 것만 골라 점검합니다.', b0);
    await shots(w, 'before');

    // 도는 중: 사람처럼 주 단추에 초점을 두고 Enter. 첫 걸음이 서면 바로 찍는다
    const pressed = await press(w, GO);
    const r1 = await poll(() => look(w), v => v.phase === 'running' && v.groups.some(g => g.state === 'run'), { timeout: 6000, every: 60, hold: 0 });
    check('today pressing the main button with Enter starts the sweep: the button says 점검 중 n/m and is dimmed, the 2px bar shows, one group runs and the rest wait',
      pressed && r1.phase === 'running' && /^점검 중 \d+\/\d+$/.test(r1.go?.text || '') && r1.go?.disabled === true && r1.bar !== null && r1.groups.filter(g => g.state === 'run').length === 1
      && r1.groups.some(g => g.state === 'wait' && g.st === '대기') && r1.say[1] === '다른 일을 하셔도 됩니다.', r1);
    if (!PROBE) { await capture(w, 'today-running-1440', { moving: true }); }
    // 도는 동안 다시 눌러도 겹치지 않는다
    await w.js(`document.querySelector(${JSON.stringify(GO)}).click()`);
    const d = await doneLook(w);
    // 매일 점검이 켜져 있으면 마지막 점검 시각은 왼쪽 한 줄이 말하고 오른쪽 머리 아래 줄은 되풀이하지 않는다(메뉴 정리 2단계 2절 화면)
    check('today after the sweep: 끝난 뒤 문장, 1순위부터 셋까지의 챙길 것과 「그 밖에 n건」, 오른쪽 머리의 다시 점검, 왼쪽 한 줄의 마지막 점검(머리 아래 줄은 되풀이하지 않고 빈 띠로 남지 않으며 머리 선이 겹치지 않음)',
      d.phase === 'done' && d.picks.length === 3 && /^그 밖에 \d+건은 오른쪽 묶음에 있습니다\.$/.test(d.pickMore) && !!d.again && /마지막 점검(은)? 오늘/.test(d.sched) && !/^마지막 점검/.test(d.chief)
        && d.chiefShown === false && d.rheadLine === '0px' && d.go === null, d);
    await shots(w, 'done-many');
    // 끝난 뒤 방이 길어 스크롤해도 글이 머리줄 밑으로 지나가지 않는다: 스크롤 칸의 위끝이 「더 보기」 단추보다 아래다
    const sc = await w.js(`(()=>{const room=document.querySelector(${JSON.stringify(TD)}).closest('.room'),mb=document.querySelector(${JSON.stringify(MORE_BTN)}).getBoundingClientRect();const r={scrollable:room.scrollHeight>room.clientHeight,roomTop:Math.round(room.getBoundingClientRect().top),headBottom:Math.round(mb.bottom)};return r;})()`);
    check('today a long 오늘 scrolls under the head, not behind it: the scroll area starts below 「더 보기」', sc.roomTop >= sc.headBottom, sc);
    // 좁은 창 390×844: 두 단이 한 단으로 접히고(왼쪽 단이 한 글자 폭으로 무너지지 않는다), 「더 보기」는 「SOLIO ⌄」와 창 조절 단추에 닿지 않으며, 가로로 넘치지 않는다
    await resize(w, 390, 844); await settle(w);
    const nw = await w.js(`(()=>{const q=s=>document.querySelector(s),box=e=>{if(!e)return null;const r=e.getBoundingClientRect();return r.width?{l:r.left,r:r.right,t:r.top,b:r.bottom,w:r.width}:null;},touch=(a,b)=>!!a&&!!b&&a.l<b.r&&b.l<a.r&&a.t<b.b&&b.t<a.b;
      const td=q(${JSON.stringify(TD)}),room=td.closest('.room'),mb=box(q(${JSON.stringify(MORE_BTN)})),nm=box(q('#portal-entry .here-name')),wa=box(q('#portal-entry .portal-window-actions')),l=box(td.querySelector('.td-left')),r=box(td.querySelector('.td-right'));
      return {more:mb,name:touch(mb,nm),win:touch(mb,wa),left:l?Math.round(l.w):0,stacked:!!l&&!!r&&r.t>=l.b-1,wide:document.documentElement.scrollWidth>innerWidth+1||room.scrollWidth>room.clientWidth+1};})()`);
    check('today at 390×844 the two columns fold into one, 더 보기 clears 「SOLIO ⌄」 and the window buttons, and nothing runs sideways',
      !!nw.more && !nw.name && !nw.win && nw.left >= 280 && nw.stacked && !nw.wide, nw);
    await resize(w, 1440, 940); await settle(w);

    // 묶음 시트:사람처럼 묶음 줄에 초점을 두고 Enter. 시트의 제목으로 초점이 가고, Esc로 닫으면 그 묶음 줄로 돌아온다
    const gkey = d.groups.find(g => g.state === 'done' && /챙길 일/.test(g.st))?.key || d.groups[0]?.key;
    const sp = await press(w, `${TD} [data-td-group="${gkey}"]`);
    const s1 = await poll(() => look(w), v => !!v.sheet, { timeout: 3000 });
    check('today a group opens its side sheet with Enter, the focus moves into the sheet and the group says it is expanded',
      sp && !!s1.sheet && s1.sheet.rows.length > 0 && s1.focus?.inSheet === true && s1.groups.find(g => g.key === gkey)?.expanded === 'true', { gkey, sheet: s1.sheet, focus: s1.focus });
    await shots(w, 'sheet');
    await key(w, 'Escape'); await wait(300);
    const s2 = await look(w);
    check('today Esc closes the sheet and the focus comes back to the same group', !s2.sheet && s2.focus?.group === gkey && s2.today, { focus: s2.focus });

    // 더 보기: 머리의 단추로 열고, 여섯까지의 줄이 서며, Esc로 닫으면 초점이 단추로 돌아온다
    const mp = await press(w, MORE_BTN);
    const m1 = await poll(() => look(w), v => Array.isArray(v.more), { timeout: 3000 });
    check('today 더 보기 opens its sheet from the head with the rows this PC has (알림 first, 설정 always) and the focus inside it',
      mp && Array.isArray(m1.more) && m1.more[0] === 'inbox' && m1.more.includes('settings') && m1.focus?.inMore === true, { more: m1.more, focus: m1.focus });
    await shots(w, 'more');
    await key(w, 'Escape'); await wait(300);
    const m2 = await look(w);
    check('today Esc closes 더 보기 and the focus returns to its button', m2.more === null && m2.focus?.arg === 'toggle' && m2.focus?.act === 'more', { focus: m2.focus });

    // 찾기는 열린 시트를 대신한다: 더 보기나 묶음 시트를 연 채 Ctrl K를 누르거나 더 보기의 「모든 곳 찾기」를 누르면 시트가 닫히고 찾기가 열리며,
    // 찾기를 Esc로 닫으면 초점이 그 시트를 연 단추(더 보기, 그 묶음 줄)로 돌아온다(카본 검수 A1 · A6)
    const ctrlK = () => { w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] }); };
    const paletteShut = async () => { await key(w, 'Escape'); const v = await poll(() => look(w), x => !x.palette, { timeout: 3000 }); await settle(w); return look(w); };
    const seen = v => ({ palette: v.palette, more: v.more, sheet: !!v.sheet, focus: v.focus });
    const km = await press(w, MORE_BTN);
    const km1 = await poll(() => look(w), v => Array.isArray(v.more), { timeout: 3000 });
    ctrlK();
    const km2 = await poll(() => look(w), v => v.palette, { timeout: 3000 });
    const km3 = await paletteShut();
    check('today Ctrl K with 더 보기 open closes the sheet and opens 찾기, and Esc brings the focus back to 더 보기',
      km && Array.isArray(km1.more) && km2.palette && km2.more === null && !km3.palette && km3.more === null && km3.focus?.act === 'more' && km3.focus?.arg === 'toggle',
      { open: km1.more, during: seen(km2), after: seen(km3) });
    const kf = await press(w, MORE_BTN);
    await poll(() => look(w), v => Array.isArray(v.more), { timeout: 3000 });
    const kf1 = await press(w, '#orb-more .ms-find');
    const kf2 = await poll(() => look(w), v => v.palette, { timeout: 3000 });
    const kf3 = await paletteShut();
    check('today 「모든 곳 찾기」 in 더 보기 hides the sheet and opens 찾기, and Esc brings the focus back to 더 보기',
      kf && kf1 && kf2.palette && kf2.more === null && !kf3.palette && kf3.more === null && kf3.focus?.act === 'more' && kf3.focus?.arg === 'toggle',
      { pressed: { more: kf, find: kf1 }, during: seen(kf2), after: seen(kf3) });
    const kg = await press(w, `${TD} [data-td-group="${gkey}"]`);
    const kg1 = await poll(() => look(w), v => !!v.sheet, { timeout: 3000 });
    ctrlK();
    const kg2 = await poll(() => look(w), v => v.palette, { timeout: 3000 });
    const kg3 = await paletteShut();
    check('today Ctrl K with a group sheet open closes the sheet and opens 찾기, and Esc brings the focus back to that group',
      kg && !!kg1.sheet && kg2.palette && !kg2.sheet && !kg3.palette && !kg3.sheet && kg3.focus?.group === gkey,
      { gkey, during: seen(kg2), after: seen(kg3) });

    // 내 AI 세팅: 아래 자리로 가면 「‹ 오늘」 줄과 작은 탭이 서고, 그 줄의 「‹ 오늘」로 돌아온다
    const up = await press(w, `${TD} [data-td-spot="setup"]`);
    const u1 = await poll(() => look(w), v => !!v.subnav && v.prog !== 'oneclick', { timeout: 4000 });
    check('today 내 AI 세팅 opens from its spot with the 「‹ 오늘」 bar and four to six small tabs',
      up && !!u1.subnav && u1.subnav.back === '오늘' && u1.subnav.tabs.length >= 4 && u1.subnav.tabs.length <= 6 && !u1.today, { prog: u1.prog, subnav: u1.subnav });
    await shots(w, 'setup');
    const ub = await press(w, '#portal-entry [data-office-subnav] .subnav-back');
    const u2 = await poll(() => look(w), v => v.today && v.prog === 'oneclick', { timeout: 4000 });
    check('today the 「‹ 오늘」 bar brings 내 AI 세팅 back to 오늘 with the finished result still there', ub && u2.today && u2.phase === 'done' && u2.picks.length === 3, { prog: u2.prog, phase: u2.phase, focus: u2.focus });

    // 사업계획서: 아래 오른쪽 자리로 가고 「‹ 오늘」로 돌아온다
    const bp = await press(w, `${TD} [data-td-spot="bizplan"]`);
    const p1 = await poll(() => look(w), v => v.prog === 'bizplan' && !!v.subnav, { timeout: 4000 });
    check('today 사업계획서 opens from its spot with the 「‹ 오늘」 bar', bp && p1.prog === 'bizplan' && p1.subnav?.back === '오늘' && !p1.today, { prog: p1.prog, subnav: p1.subnav });
    await shots(w, 'bizplan', { light: false });
    await press(w, '#portal-entry [data-office-subnav] .subnav-back');
    const p2 = await poll(() => look(w), v => v.today && v.prog === 'oneclick', { timeout: 4000 });
    check('today the 「‹ 오늘」 bar brings 사업계획서 back to 오늘', p2.today && p2.phase === 'done', { prog: p2.prog });

    // 가게 숏폼: 창으로 열리고, Esc로 닫으면 오늘의 그 자리로 초점이 돌아온다
    const fp = await press(w, `${TD} [data-td-spot="shortform"]`);
    const shortOpen = () => w.js("(()=>{const d=[...document.querySelectorAll('dialog')].find(x=>x.open&&/숏폼/.test(x.getAttribute('aria-label')||x.textContent||''));return !!d;})()");
    let f1 = false; for (let i = 0; i < 40 && !f1; i++) { f1 = await shortOpen(); if (!f1) await wait(100); }
    check('today 가게 숏폼 opens its window from the spot', fp && f1, { calls: (await w.js('window.__orbFixture.calls()')).filter(c => /^shortform/.test(c)) });
    if (f1) await shots(w, 'shortform', { light: false });
    await key(w, 'Escape'); await wait(500);
    const f2 = await look(w);
    check('today Esc closes 가게 숏폼 and 오늘 stands again', !(await shortOpen()) && f2.today && f2.prog === 'oneclick', { focus: f2.focus, prog: f2.prog });

    // 펼침: 「SOLIO ⌄」 이름을 누르면 자리 목록(오늘이 지금 자리, 내 AI 세팅, 가게 숏폼, 사업계획서)이 선다
    await press(w, '#portal-entry .here-name');
    const n1 = await poll(() => look(w), v => v.fan && v.fanRooms.length > 0, { timeout: 3000 });
    check('today the 「SOLIO ⌄」 fan lists the places with 오늘 as the current one',
      n1.fan && JSON.stringify(n1.fanRooms.map(r => r.split(':')[0])) === JSON.stringify(['oneclick', 'design', 'shortform', 'bizplan']) && n1.fanRooms[0].endsWith('*'), n1.fanRooms);
    check('today the 「SOLIO ⌄」 fan says 「지금 여기」 once, on 오늘, and not again on the SOLIO line',
      n1.fanNow === 1, { fanNow: n1.fanNow });
    await shots(w, 'fan', { light: false });
    await key(w, 'Escape'); await wait(300);

    // 찾기: Ctrl K에 옛 낱말을 치면 오늘이 나온다
    w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] });
    await wait(250);
    w.win.webContents.insertText('점검실'); await wait(300);
    const k1 = await w.js("(()=>{const h=document.querySelector('#portal-entry [data-command-palette]'),opts=[...h.querySelectorAll('[role=option]')];return {open:!h.hidden,labels:opts.map(o=>(o.querySelector('.cmdk-l')||{}).textContent||''),sections:[...new Set(opts.map(o=>(o.querySelector('.cmdk-s')||{}).textContent||''))]};})()");
    check('today Ctrl K finds 오늘 under its old name 점검실', k1.open && k1.labels[0] === '오늘', k1);
    if (!PROBE) await capture(w, 'today-palette-1440');
    await key(w, 'Escape'); await wait(300); await settle(w);

    // 다시 점검: 오른쪽 머리의 작은 단추로 다시 돌고 끝난다
    const a0 = await look(w);
    const ap = await press(w, AGAIN);
    const a1 = await poll(() => look(w), v => v.phase === 'running', { timeout: 4000, every: 60, hold: 0 });
    const a2 = await doneLook(w);
    check('today 다시 점검 in the right head runs again and finishes', ap && a1.phase === 'running' && a2.phase === 'done',
      { ap, before: { palette: a0.palette, again: a0.again, focus: a0.focus }, a1: a1.phase, a2: a2.phase });

    // 길어진 오늘을 내려도 위끝이 가려지지 않는다: 옛 콕핏의 위끝 가림(투명 76px)을 걸지 않는다(Fable 최종 검수 F1).
    // 960×680에서 내리고, 그 크기에서 넘치지 않으면 한 단으로 접히는 390×844에서 내린다
    const ROOM_JS = `document.querySelector(${JSON.stringify(TD)}).closest('.room')`;
    let smW = 960;
    await resize(w, 960, 680); await settle(w);
    if (!(await w.js(`(()=>{const r=${ROOM_JS};return r.scrollHeight-r.clientHeight>40;})()`))) { smW = 390; await resize(w, 390, 844); await settle(w); }
    await w.js(`(()=>{const r=${ROOM_JS};r.scrollTop=Math.min(120,r.scrollHeight-r.clientHeight);return true;})()`);
    // 숨은 창은 1초에 한 번만 그려 스크롤 사건이 늦게 온다. 방에 「scrolled」 표시가 붙기를 기다린 뒤 가림을 잰다
    const sm = await poll(() => w.js(`(()=>{const room=${ROOM_JS},cs=getComputedStyle(room),none=v=>!v||v==='none';
      return {size:${JSON.stringify(String(smW))},scrollTop:Math.round(room.scrollTop),scrolled:room.classList.contains('scrolled'),mask:cs.maskImage||'',webkit:cs.webkitMaskImage||'',clear:none(cs.maskImage)&&none(cs.webkitMaskImage)};})()`),
      v => v.scrolled, { timeout: 4000, every: 100, hold: 0 });
    await settle(w);
    check('today scrolling a long 오늘 keeps its top lines in full view (no old cockpit fade over them)', sm.scrollTop > 4 && sm.scrolled && sm.clear, sm);
    if (!PROBE) await capture(w, `today-done-many-scrolled-${smW}`);
    await w.js(`(()=>{document.querySelector(${JSON.stringify(TD)}).closest('.room').scrollTop=0;return true;})()`);
    await resize(w, 1440, 940); await settle(w);

    // 라이트 테마에서 1순위 「일감 보기」로 일감 카드(로비 todo)를 열어도 「더 보기」 테두리가 밝은 바탕 위에 어둡게 선다(Fable 최종 검수 F4)
    const was = await themeOf(w);
    await theme(w, 'day'); await wait(300); await settle(w);
    const tp = await press(w, `${TD} [data-td-pick]`);
    const lobbyOf = () => w.js(`(()=>{const st=document.querySelector('#portal-entry .orb-stage'),b=document.querySelector(${JSON.stringify(MORE_BTN)});
      return {lobby:st.dataset.lobby||'',theme:st.dataset.lobbyTheme||'',shadow:b?getComputedStyle(b).boxShadow:'',shown:!!b&&b.getClientRects().length>0&&getComputedStyle(b).visibility!=='hidden'};})()`);
    const tl = await poll(lobbyOf, v => v.lobby === 'todo', { timeout: 4000 });
    await settle(w);
    check('today in the light theme the 일감 card (todo lobby) keeps a dark 더 보기 outline on its light ground',
      tp && tl.lobby === 'todo' && tl.theme !== 'dark' && tl.shown && /rgba\(10, 10, 10, 0\.3\)/.test(tl.shadow), tl);
    if (!PROBE) await capture(w, 'today-todo-card-light-1440');
    await theme(w, was); await wait(200);
    w.win.destroy();
  }

  /* ── 2. 챙길 것 하나 ── */
  {
    const { w, ok, state } = await enter(ACCOUNTS.one.config);
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(ACCOUNTS.one.pc) + ')');
    await wait(300);
    const { pressed, d } = await sweep(w);
    // 처음 한 번 카드(메뉴 정리 2단계 4-2절)는 경고 뒤에 따로 선다. 경고 카드만 센다
    check('today an account with one thing to look after gets one 1순위 item and no 「그 밖에」 line', ok && pressed && d.phase === 'done' && d.picks.filter(k => !d.setups.includes(k)).length === 1 && !d.pickMore, { state, d });
    await shots(w, 'done-one');
    w.win.destroy();
  }

  /* ── 3. 챙길 것 없음 ── */
  {
    const { w, ok, state } = await enter(ACCOUNTS.zero.config);
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(ACCOUNTS.zero.pc) + ')');
    await wait(300);
    const { pressed, d } = await sweep(w);
    check('today an account with nothing to look after says so and shows no 직접 챙길 것 (처음 한 번 카드만 그 아래 한 줄과 함께 설 수 있다)',
      ok && pressed && d.phase === 'done' && d.picks.filter(k => !d.setups.includes(k)).length === 0 && /챙길 것(이|은) 없습니다\.$/.test(d.say[1] || '')
      && (!d.setups.length || d.sub.startsWith('처음 한 번 해 두면 되는 것이 있습니다.')), { state, d });
    await shots(w, 'done-zero');
    w.win.destroy();
  }

  /* ── 4. 커뮤니티: 더 보기에서 열고, Esc로 닫으면 초점이 문서 몸통으로 빠지지 않고 「더 보기」로 돌아온다(Fable 최종 검수 F3) ── */
  {
    const { w, ok, state } = await enter(ACCOUNTS.zero.config, { community: true });
    const cOpen = () => w.js("(()=>'community' in document.querySelector('#portal-entry .orb-stage').dataset)()");
    const mp = await press(w, MORE_BTN);
    const m1 = await poll(() => look(w), v => Array.isArray(v.more), { timeout: 3000 });
    const cp = Array.isArray(m1.more) && m1.more.includes('community') ? await press(w, '#orb-more [data-orb-arg="community"]') : false;
    let c1 = false; for (let i = 0; i < 40 && !c1; i++) { c1 = await cOpen(); if (!c1) await wait(100); }
    await settle(w);
    await key(w, 'Escape'); await wait(400); await settle(w);
    const c2 = await look(w);
    check('today 커뮤니티 opens from 더 보기, and Esc closes it with the focus back on 더 보기 instead of the page',
      ok && mp && cp && c1 && !(await cOpen()) && c2.today && c2.focus?.act === 'more' && c2.focus?.arg === 'toggle', { more: m1.more, cp, c1, today: c2.today, focus: c2.focus, state });
    w.win.destroy();
  }

  /* ── 5. 처음 한 번과 그 자리 단추(메뉴 정리 2단계 4-1절, 4-2절): 자료 모으기가 꺼진 계정에서 「켜기」를 누르면 보내는 내용을 그 자리에 펼치고,
        「이대로 켜기」로 켠 뒤 결과 한 줄을 남긴다. 정본이 빈 계정은 「정본 채우기」로 내 AI 세팅을 연다 ── */
  {
    const offEngines = ['contests', 'market-demand', 'competitors', 'oss'].map(feature => ({ feature, state: 'off', reason: 'OFF', lastDoneAt: null, nextAt: null, note: null }));
    const SENT = ['한 줄 소개', '업종', '핵심 고객', '상품', '차별점', '하는 일과 쓰는 도구', '경쟁사 이름과 주소'];
    const collectOff = { ok: true, on: false, consent: { needed: true, fields: SENT }, provider: { last: null, reason: null }, engines: offEngines };
    const { w, ok, state } = await enter({ ...ACCOUNTS.zero.config, collect: collectOff });
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(ACCOUNTS.zero.pc) + ')');
    await wait(300);
    const { pressed, d } = await sweep(w);
    check('today a collector that is off stands as a 처음 한 번 card on 사업 with 켜기 in place and the open button second',
      ok && pressed && d.phase === 'done' && d.setups.includes('biz') && d.fixes.includes('biz:켜기') && /챙길 것(이|은) 없습니다\.$/.test(d.say[1] || ''), { state, d });
    await shots(w, 'setup-collect');
    // 켜기를 누르기 전부터 센다. 안내를 펼치기만 해서는 켜지 않는다(GPT 화면 검수 GI2)
    const before = (await w.js('window.__orbFixture.calls()')).filter(c => c === 'collect-act:on').length;
    const fp = await press(w, `${TD} [data-td-fix="biz"]`);
    const c1 = await poll(() => look(w), v => !!v.consent, { timeout: 4000, every: 80, hold: 0 });
    const confirmFocus = await w.js(`document.activeElement?.dataset?.tdFixConfirm||''`);
    check('today pressing 켜기 opens what will be sent in place (all seven items, first time is not 「다시」) and puts the focus on 이대로 켜기',
      fp && JSON.stringify(c1.consent?.items) === JSON.stringify(SENT) && c1.consent?.again === '' && c1.consent?.ok === '이대로 켜기' && confirmFocus === 'biz', { fp, consent: c1.consent, confirmFocus });
    await shots(w, 'setup-consent');
    const mid = (await w.js('window.__orbFixture.calls()')).filter(c => c === 'collect-act:on').length;
    const cp = await press(w, `${TD} [data-td-fix-confirm="biz"]`);
    const ON_NOTE = '자료 모으기를 켰습니다.';
    const c2 = await poll(() => look(w), v => v.fixNotes.includes(ON_NOTE), { timeout: 5000, every: 80, hold: 0 });
    const after = (await w.js('window.__orbFixture.calls()')).filter(c => c === 'collect-act:on').length;
    check('today 이대로 켜기 turns the collector on once, folds the notice and leaves one result line',
      cp && mid === before && after - before === 1 && !c2.consent && c2.fixNotes.includes(ON_NOTE) && !c2.fixes.includes('biz:켜기'), { cp, calls: after - before, beforeConfirm: mid - before, c2: { consent: c2.consent, fixes: c2.fixes, notes: c2.fixNotes, setups: c2.setups } });
    await shots(w, 'setup-collect-on', { light: false });
    // 모은 자료 구역(설계 3-8절)은 내 AI 세팅의 정본 방 아래에 선다. 켠 뒤에는 네 엔진 줄과 「끄기」가 선다
    const sp = await press(w, `${TD} [data-td-spot="setup"]`);
    // 앱 문서는 넘치지 않게 막혀 있고 구역은 안쪽 스크롤 칸에 들어 있어, 문서 너비만으로는 구역 안의 가로 넘침이 보이지 않는다.
    // 구역 자신과 그 스크롤 칸의 넘침, 칸의 내용 오른쪽 끝을 넘는 하위 요소 수를 함께 잰다(카본 화면 검수 I1)
    const SPILL = `const spill=s=>{if(!s)return {selfOver:0,boxOver:0,out:0};let b=s.parentElement;
      while(b&&b!==document.body){const cs=getComputedStyle(b);if(/(auto|scroll|hidden)/.test(cs.overflowX+' '+cs.overflowY))break;b=b.parentElement;}
      b=b&&b!==document.body?b:document.documentElement;const r=b.getBoundingClientRect(),edge=r.left+b.clientLeft+b.clientWidth;
      const out=[...s.querySelectorAll('*')].filter(e=>e.getClientRects().length>0&&e.getBoundingClientRect().right>edge+1).length;
      return {selfOver:s.scrollWidth-s.clientWidth,boxOver:b.scrollWidth-b.clientWidth,out};};`;
    const COL = () => w.js(`(()=>{${SPILL}const s=document.querySelector('#portal-entry [data-collect]'),vis=n=>!!n&&!n.hidden&&!n.closest('[hidden]')&&n.getClientRects().length>0;
      return {shown:vis(s),on:s?.querySelector('.sdz-col-line')?.dataset.on||'',line:s?.querySelector('.sdz-col-line')?.textContent||'',rows:s?[...s.querySelectorAll('.sdz-col-row')].map(r=>r.dataset.feature):[],
        toggle:s?.querySelector('.sdz-col-top button')?.textContent||'',bad:/[·—]|Claude\\s*Code/.test(s?.textContent||''),scrollW:document.documentElement.scrollWidth,innerW:innerWidth,...spill(s)};})()`);
    const k1 = await poll(COL, v => v.shown && v.rows.length === 4, { timeout: 5000, every: 100, hold: 0 });
    check('today after 켜기 the 모은 자료 section under 정본 shows the four collectors as on with 끄기 and no banned characters',
      sp && k1.shown && k1.on === 'true' && JSON.stringify([...k1.rows].sort()) === JSON.stringify(['competitors', 'contests', 'market-demand', 'oss']) && k1.toggle === '끄기' && !k1.bad, { sp, k1 });
    // 구역의 끄기, 다시 켜기, 나라 넣기를 실제로 누른다. 모형 본체는 계정 열쇠가 로그인한 계정과 다르면 거절하므로,
    // 화면이 계정 열쇠 없이 보내면 여기서 「하지 못했습니다」나 「계정이 바뀌어」로 걸린다(Fable 화면 검수 F1, F5)
    const SEC = '#portal-entry [data-collect]';
    const SECV = () => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});return {note:s?.querySelector('.sdz-note')?.textContent||'',toggle:s?.querySelector('.sdz-col-top button')?.textContent||'',
      on:s?.querySelector('.sdz-col-line')?.dataset.on||'',consent:!!s?.querySelector('.sdz-col-consent'),picker:!!s?.querySelector('[data-field="collect-country"]')};})()`);
    const actsNow = async () => (await w.js('window.__orbFixture.calls()')).filter(c => /^collect-act:/.test(c));
    const NO_GOOD = /하지 못했습니다|계정이 바뀌어/;
    let n0 = (await actsNow()).length;
    const offP = await press(w, `${SEC} [data-act="collect-off"]`);
    const s1 = await poll(SECV, v => v.toggle === '켜기' && v.note.startsWith('껐습니다.'), { timeout: 5000, every: 80, hold: 0 });
    const a1 = (await actsNow()).slice(n0);
    check('today the 모은 자료 section 끄기 sends the signed-in account key, turns the four collectors off and says so in one line',
      offP && s1.toggle === '켜기' && s1.on === 'false' && JSON.stringify(a1) === JSON.stringify(['collect-act:off']) && !NO_GOOD.test(s1.note), { offP, s1, a1 });
    n0 = (await actsNow()).length;
    const onP = await press(w, `${SEC} [data-act="collect-on"]`);
    const s2 = await poll(SECV, v => v.consent, { timeout: 4000, every: 80, hold: 0 });
    const okP = s2.consent && await press(w, `${SEC} [data-act="collect-confirm"]`);
    const s3 = await poll(SECV, v => v.toggle === '끄기' && v.note.startsWith('켰습니다.'), { timeout: 5000, every: 80, hold: 0 });
    const a2 = (await actsNow()).slice(n0);
    check('today the 모은 자료 section 켜기 opens what will be sent and 이대로 켜기 turns it back on with the same account key',
      onP && s2.consent && okP && s3.toggle === '끄기' && s3.on === 'true' && !s3.consent && JSON.stringify(a2) === JSON.stringify(['collect-act:on']) && !NO_GOOD.test(s3.note), { onP, s2, okP, s3, a2 });
    // 시장 수요가 나라를 기다리는 판을 세우고 나라를 넣는다. 고르기만으로는 넣지 않는다(GPT 화면 검수 GD2)
    await w.js(`(()=>{const c=window.__orbFixture.collect();window.__orbFixture.setCollect({...c,country:null,engines:c.engines.map(e=>e.feature==='market-demand'?{...e,state:'blocked',reason:'NO_COUNTRY'}:e)});})()`);
    const s4 = await poll(SECV, v => v.picker, { timeout: 5000, every: 80, hold: 0 });
    n0 = (await actsNow()).length;
    await w.js(`(()=>{const sel=document.querySelector(${JSON.stringify(SEC + ' [data-field="collect-country"]')});sel.value='KR';sel.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await wait(200);
    const pickOnly = (await actsNow()).slice(n0);
    const saveP = await press(w, `${SEC} [data-act="collect-country-save"]`);
    const s5 = await poll(SECV, v => !v.picker && v.note.startsWith('나라를 넣었습니다.'), { timeout: 5000, every: 80, hold: 0 });
    const a3 = (await actsNow()).slice(n0);
    check('today the 모은 자료 section puts the picked country in only on 넣기, with the account key, and the market row stops waiting for a country',
      s4.picker && pickOnly.length === 0 && saveP && !s5.picker && JSON.stringify(a3) === JSON.stringify(['collect-act:country']) && !NO_GOOD.test(s5.note), { s4, pickOnly, saveP, s5, a3 });
    const wide = [];
    for (const [W, H] of SIZES) {
      await resize(w, W, H); await settle(w);
      await scrollTo(w, '#portal-entry [data-collect]', 24); await wait(250);
      const k = await COL(); wide.push([W, k.scrollW, k.innerW, k.selfOver, k.boxOver, k.out]);
      if (!PROBE) await capture(w, `today-collect-section-${W}`);
    }
    check('today the 모은 자료 section has no sideways overflow at 1440, 960 and 390 (page, section, its scroll box and no child past the box edge)',
      wide.every(([, s, i, self, box, out]) => s <= i && self <= 0 && box <= 0 && out === 0), { wide });
    await resize(w, 1440, 940); await settle(w);
    w.win.destroy();
  }
  {
    const { w, ok, state } = await enter({ ...ACCOUNTS.zero.config, canonEmpty: true });
    await w.js('window.__orbFixture.setPc(' + JSON.stringify(ACCOUNTS.zero.pc) + ')');
    await wait(300);
    const { pressed, d } = await sweep(w);
    const label = await w.js(`document.querySelector(${JSON.stringify(TD)}+' [data-td-pick="biz"]')?.textContent||''`);
    check('today an empty 정본 stands as a 처음 한 번 card with 정본 채우기', ok && pressed && d.setups.includes('biz') && label === '정본 채우기', { state, d, label });
    await shots(w, 'setup-canon', { light: false });
    const gp = await press(w, `${TD} [data-td-pick="biz"]`);
    const g1 = await poll(() => look(w), v => v.prog === 'design-canon', { timeout: 4000 });
    check('today 정본 채우기 opens 내 AI 세팅 on the 정본 room', gp && g1.prog === 'design-canon', { gp, prog: g1.prog, heading: g1.heading });
    w.win.destroy();
  }

  /* ── 6. 매일 점검(메뉴 정리 2단계 2절): 정한 시각이 지났고 오늘 몫이 아직이면 누르지 않아도 첫 읽기가 답한 뒤 저절로 돌고 읽기만 한다.
        끝나면 왼쪽 한 줄이 저절로 점검한 시각을 말하고, 오른쪽 머리 아래 줄은 마지막 점검을 되풀이하지 않는다 ── */
  {
    const { w, entered, state } = await enter(ACCOUNTS.one.config, { sched: 'due' });
    const s1 = await poll(() => look(w), v => v.phase === 'running' || v.phase === 'done', { timeout: 20000, every: 100, hold: 0 });
    const d = await doneLook(w);
    const line = await w.js(`document.querySelector(${JSON.stringify(TD + ' .td-sched-t')})?.textContent||''`);
    const saved = await w.js(`(()=>{try{return JSON.parse(localStorage.getItem(${JSON.stringify(TODAY_KEY)}));}catch{return null;}})()`);
    const calls = await w.js('window.__orbFixture.calls()');
    check('today the daily check runs by itself after the set time without a press, reads only, and says when it ran (the head line does not repeat it)',
      entered && (s1.phase === 'running' || s1.phase === 'done') && d.phase === 'done' && /^오늘 (오전|오후) \d{1,2}:\d{2}에 저절로 점검했습니다\.$/.test(line)
      && !/^마지막 점검/.test(d.chief) && saved?.last?.auto === true && !calls.includes('backup-oneclick') && !calls.includes('collect-act:nudge'),
      { state, s1: s1.phase, d: { phase: d.phase, say: d.say, chief: d.chief, picks: d.picks }, line, last: saved?.last || null, backup: calls.filter(c => c.startsWith('backup')), nudge: calls.filter(c => c === 'collect-act:nudge').length });
    await shots(w, 'done-auto');
    // 설정 곁방의 「오늘 점검」 줄(설계 2절 화면): 더 보기 › 설정에서 펼치면 시각과 마지막 점검을 말하고, 안에 「매일 저절로 점검」과 「시각 바꾸기」가 있다
    const ROW = '#portal-entry [data-room=settings] button.row[data-key="today"]';
    const mp = await press(w, MORE_BTN);
    await poll(() => look(w), v => Array.isArray(v.more), { timeout: 3000 });
    const sp = await press(w, '#orb-more .ms-item[data-orb-arg="settings"]');
    const r0 = await poll(() => w.js(`!!document.querySelector(${JSON.stringify(ROW)})`), v => v, { timeout: 4000 });
    if (r0 && await w.js(`document.querySelector(${JSON.stringify(ROW)}).getAttribute('aria-expanded')!=='true'`)) await press(w, ROW);
    // 이 줄과 펼친 내용(다음 줄 단추 앞까지의 형제)만 읽는다. 곁방의 다른 줄(구독, 토큰)은 이번 변경이 아니다
    const row = await poll(() => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(ROW)});let own='';
      for(let n=b?.nextElementSibling;n&&!n.matches('button.row');n=n.nextElementSibling)own+=' '+n.textContent;
      const all=(b?.textContent||'')+own;
      return {text:b?.textContent||'',expanded:b?.getAttribute('aria-expanded')||'',room:own,bad:/[·—]|Claude\\s*Code/.test(all)};})()`), v => v.expanded === 'true', { timeout: 3000 });
    check('today the settings side room has a 오늘 점검 row naming the time and the last automatic check, with 매일 저절로 점검 and 시각 바꾸기 inside',
      mp && sp && r0 && /오늘 점검/.test(row.text) && /매일 오전 12시/.test(row.text) && /마지막 점검 오늘/.test(row.text) && /매일 저절로 점검/.test(row.room) && /시각 바꾸기/.test(row.room) && !row.bad,
      { mp, sp, r0, text: row.text, expanded: row.expanded, bad: row.bad });
    if (!PROBE) for (const [W, H] of [[1440, 940], [390, 844]]) {
      await resize(w, W, H); await settle(w);
      await scrollTo(w, ROW, 120); await wait(250);
      await capture(w, `today-settings-row-${W}`);
    }
    await resize(w, 1440, 940); await settle(w);
    w.win.destroy();
  }

  check('today no console error and no outside request during the 오늘 flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0,
    { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
};
