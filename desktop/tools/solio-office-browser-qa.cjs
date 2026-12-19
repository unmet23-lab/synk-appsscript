'use strict';
// 솔리오 「사무실」(봇 여섯과 업무 강도)의 실제 Chromium 흐름(2026-12-17). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=office).
// 설계: docs/SHIFT/솔리오_봇여섯_사무실_구현설계_20261217.md 4절, 6절, 7절. 장면 renderer/solio-office-model.mjs, 그리기 renderer/solio-office-view.mjs.
// 지원사업 찾기 본체는 흉내가 아니라 실제 모듈(src/solio-bots.cjs)을 임시 폴더에 두고 잇는다. 회사 서버와 공고 사이트만 지어낸 답을 준다.
// 봇 기능 목록은 공개 저장소에 두지 않는다. 이 흐름은 목록 대신 표지 낱말만 든 가짜 목록을 개발판 다리로 넘기고(본체와 같은 cleanDevCaps를 거친다),
// 「출시판으로 보기」와 다리가 없는 출시판 창에서 그 표지가 화면 글과 속성 어디에도 없는지 본다. 캡처는 git 밖 결과 폴더에만 쓴다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { settle } = require('./solio-today-browser-check.cjs').kit;
const { createSolioBots } = require('../src/solio-bots.cjs');
const { cleanDevCaps, DEV_BOTS } = require('../src/solio-bots-dev.cjs');

const ROOM = '#portal-entry [data-room="solio-more"]', OF = ROOM + ' .of';
const TAB = k => `#portal-entry [data-places-nav] .place[data-orb-arg="${k}"]`;
const B = id => `${OF} [data-c="${id}"]`;
const ORDER = ['guest', 'money', 'mkt', 'design', 'grant', 'guard'];
const NICK = { guest: '몽글', money: '유주', mkt: '노야', design: '노야', grant: '비토', guard: '솔리오' };
const pad = n => String(n).padStart(2, '0');
const ymd = days => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const kstSlot = t => new Date(t + 9 * 36e5).toISOString().slice(0, 13);
// 가짜 기능 목록: 모든 글(소개, 보는 곳, 읽는 칸, 강도별 일, 기능의 이름과 자리와 때)에 표지 낱말을 넣어 어느 칸이 새든 찾는다. 실제 목록의 글은 하나도 없다
const MARK = '시험표지';
const FAKE = cleanDevCaps({ bots: Object.fromEntries(DEV_BOTS.map((b, i) => [b, {
  job: `${MARK} 봇 소개 문장 ${i + 1}. 이 봇이 맡는 일을 한두 문장으로 말합니다.`, sees: `${MARK} 보는 곳`, reads: [`${MARK} 칸 하나`, `${MARK} 칸 둘`],
  lv: [`${MARK} 하 칸의 일`, `${MARK} 중 칸의 일`, `${MARK} 상 칸의 일`],
  caps: Array.from({ length: 3 + i }, (_, k) => ({ name: `${MARK} 기능 ${k + 1}`, where: k % 2 ? `${MARK} 자리` : '', when: k % 3 === 2 ? [`${MARK} 한 주에 한 번`, `${MARK} 사흘에 한 번`, `${MARK} 매일`] : `${MARK} 매일 아침` })),
}])) });

module.exports = async function checkSolioOffice({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests, paletteRun }) {
  const { ipcMain, BrowserWindow } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-office-qa-'));
  const CANON = { v: 1, version: 3, identity: { brandName: '달빛 공방', oneLiner: '손으로 빚은 생활 도자기를 정기 구독으로 보냅니다', industry: '생활 도자기', stage: 'early' }, essence: { products: '머그, 접시, 계절 한정 세트' } };
  // 회사 서버: 열려 있고 이 계정은 중 칸까지 고를 수 있다(상 칸은 막혀 까닭을 말한다). 실제 서버처럼 청한 세기와 요금제 끝 가운데 작은 쪽으로 돈다(solio-work.mjs)
  const srv = { slot: kstSlot(Date.now()) };
  const server = {
    status: async want => ({ open: true, plan: 'free', top: 2, level: Math.min([1, 2, 3].includes(want) ? want : 3, 2), slot: srv.slot, next: new Date(Date.now() + 4 * 864e5).toISOString(), run: { per: 'week', limit: 45, used: 3 }, now: new Date().toISOString() }),
    ask: async q => (q.rows ? { ok: true, answer: { picks: q.rows.map((r, i) => ({ n: i + 1, sure: 'yes' })) } } : { ok: true, answer: { verdict: 'no', name: '', gain: '', why: '', check: '', ready: '' } }),
    done: async () => ({ ok: true }),
  };
  const reader = { fresh: async () => ({ ok: true, rows: [], more: false }), body: async () => ({ ok: true, text: '지어낸 공고 원문입니다.' }) };
  const tell = () => { for (const x of BrowserWindow.getAllWindows()) if (!x.isDestroyed()) x.webContents.send('orb-qa-bots-changed'); };
  const auth = () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT, sessionGeneration: 1 } });
  let clock = null;
  const bots = createSolioBots({ userData, getAuthState: auth, server, reader, canon: async () => ({ ok: true, canon: CANON }), openSource: async () => ({ ok: true }), changed: tell, available: () => true,
    makeClock: o => (clock = { poll: () => o.tick(o.account()), close() {} }) });
  ipcMain.handle('orb-qa-bots', (_e, what, input) => (what === 'act' ? bots.act(input) : bots.snapshot()));
  ipcMain.handle('orb-qa-office-dev', () => FAKE);

  const combo = async (w, keyCode, modifiers) => { w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers }); await wait(260); };
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});b.click();return true;})()`);
    await wait(pause);
    return true;
  };
  const focus = (w, sel) => w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});if(!b)return false;b.focus({preventScroll:true});return document.activeElement===b;})()`);
  // 사무실의 지금 모습. 글은 화면에 보이는 것만 읽는다
  const read = w => w.js(`(()=>{const q=s=>document.querySelector(s),R=q(${JSON.stringify(ROOM)}),of=q(${JSON.stringify(OF)}),t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();
    const vis=e=>!!e&&!e.closest('[hidden]')&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
    const places=[...document.querySelectorAll('#portal-entry .places .place')].map(b=>b.dataset.orbArg+(b.getAttribute('aria-current')==='page'?'*':''));
    if(!vis(of))return {shown:false,places};
    const a=document.activeElement,det=of.querySelector('.of-detail'),lv=det?.querySelector('.lv');
    const rows=[...of.querySelectorAll('.o-item')].filter(vis).map(li=>{const b=li.querySelector('.o-row'),im=b.querySelector('.fc img');return {bot:li.dataset.bot,sel:li.classList.contains('sel'),label:b.getAttribute('aria-label')||'',face:!!im&&im.complete&&im.naturalWidth>0};});
    const cut=[...of.querySelectorAll('.o-n,.o-l,.o-s,.d-h,.j-job,.d-k,.lv b,.lv small,.of-rel,.mo-row b,.mo-row small,.j-meta dd,.j-cap b,.of-toast span')].filter(vis).filter(x=>{const s=getComputedStyle(x);return x.scrollWidth>x.clientWidth+1&&s.overflow!=='visible'&&s.display!=='inline';}).map(x=>t(x).slice(0,24))
      // 칸 이름처럼 넘쳐도 보이는 글은 옆 칸과 겹친다
      .concat([...of.querySelectorAll('.j-meta dt,.mo-row b')].filter(vis).filter(x=>x.scrollWidth>x.clientWidth+1).map(x=>'겹침:'+t(x).slice(0,24)));
    const pic=det?.querySelector('.j-head .pt img');
    return {shown:true,places,narrow:!vis(of.querySelector('.of-list'))||!vis(det),list:vis(of.querySelector('.of-list')),detail:vis(det),
      head:t(of.querySelector('.of-head')),dev:vis(of.querySelector('.of-dev'))?t(of.querySelector('.of-dev')):null,rows,
      d:vis(det)?{top:Math.round(det.scrollTop),name:t(det.querySelector('.d-h')),job:t(det.querySelector('.j-job')),state:t(det.querySelector('.d-k')),caps:[...det.querySelectorAll('.j-cap li')].length,meta:[...det.querySelectorAll('.j-meta dt')].map(t),
        pic:!!pic&&pic.complete&&pic.naturalWidth>0,back:vis(det.querySelector('.sheet-top .back'))?t(det.querySelector('.sheet-top .back')):null,
        backIn:(()=>{const b=det.querySelector('.sheet-top .back'),h=det.querySelector('.sheet-top');if(!b||!h)return null;const r=b.getBoundingClientRect(),q=h.getBoundingClientRect();return r.top>=q.top-0.5&&r.bottom<=q.bottom+0.5&&r.left>=q.left-0.5&&r.right<=q.right+0.5;})(),
        cells:lv?[...lv.querySelectorAll('[role=radio]')].map(c=>({c:c.dataset.c,on:c.getAttribute('aria-checked')==='true',can:!c.classList.contains('locked')&&c.getAttribute('aria-disabled')!=='true',tab:c.tabIndex})):[],
        locked:!!lv?.classList.contains('off'),lock:t(det.querySelector('.lv-lock')),note:t(det.querySelector('.lv-note')),journal:[...det.querySelectorAll('.j-log li')].map(t)}:null,
      toast:vis(of.querySelector('.of-toast'))?t(of.querySelector('.of-toast')):null,undo:vis(of.querySelector('.of-undo')),
      menu:vis(of.querySelector('.of-menu'))?[...of.querySelectorAll('.of-menu [role^=menuitem]')].map(x=>({t:t(x),c:x.dataset.c||'',off:x.getAttribute('aria-disabled')==='true'})):null,
      menuIn:(()=>{const m=of.querySelector('.of-menu');if(!vis(m))return null;const r=m.getBoundingClientRect(),q=of.getBoundingClientRect();return r.left>=q.left-0.5&&r.top>=q.top-0.5&&r.right<=q.right+0.5&&r.bottom<=q.bottom+0.5;})(),menuFocus:!!a&&!!of.querySelector('.of-menu')?.contains(a),
      foot:[...of.querySelectorAll('.of-more .mo-row')].filter(vis).map(b=>b.dataset.orbArg),inbox:of.querySelector('.of-more .mo-row[data-orb-arg="inbox"]')?.getAttribute('aria-label')||'',
      footFit:[...of.querySelectorAll('.of-more li')].filter(vis).map(li=>{const b=li.querySelector('.mo-row'),c=li.querySelector('.mo-chev');return {pad:parseFloat(getComputedStyle(b).paddingTop),over:c?Math.round(c.getBoundingClientRect().right-li.getBoundingClientRect().right):0};}),
      keys:vis(of.querySelector('.of-keys'))?t(of.querySelector('.of-keys')):null,ring:a&&of.contains(a)?{fv:a.matches(':focus-visible'),o:getComputedStyle(a).outlineStyle+' '+getComputedStyle(a).outlineWidth}:null,focus:a&&of.contains(a)?(a.dataset.c||a.dataset.orbArg||a.className):a?.matches?.('.place')?'place:'+a.dataset.orbArg:null,
      wide:document.documentElement.scrollWidth>innerWidth+1||of.scrollWidth>of.clientWidth+1||[...of.querySelectorAll('.of-list,.of-detail')].filter(vis).some(x=>x.scrollWidth>x.clientWidth+1),cut,
      over:[...of.querySelectorAll('.of-list,.of-detail')].filter(vis).flatMap(x=>{const edge=x.getBoundingClientRect().left+x.clientLeft+x.clientWidth;return [...x.querySelectorAll('*')].filter(vis).filter(e=>e.getBoundingClientRect().right>edge+1).slice(0,3).map(e=>String(e.getAttribute('class')||e.tagName)+':'+Math.round(e.getBoundingClientRect().right-edge));}),yellow:[...of.querySelectorAll('button')].filter(vis).filter(b=>getComputedStyle(b).backgroundColor==='rgb(254, 208, 39)').length};})()`);
  // 표지 낱말이 글이나 속성 어디에든 남아 있는지. 숨은 마디(hidden, display:none)에 남은 글도 새는 것이니 문서 전체를 textContent로 본다
  const marked = w => w.js(`(()=>{const M=${JSON.stringify(MARK)},root=document.body;if(root.textContent.includes(M))return 'text';for(const e of root.querySelectorAll('*'))for(const a of e.attributes)if(a.value.includes(M))return 'attr:'+e.tagName+'.'+a.name;return '';})()`);
  const see = (w, ok, timeout = 5000) => poll(() => read(w), ok, { timeout, every: 90, hold: 260 });
  const sizeTo = async (w, W, H) => { w.win.setContentSize(W, H); for (let i = 0; i < 40 && (await w.js("innerWidth+'x'+innerHeight")) !== W + 'x' + H; i++) await wait(50); await wait(420); await settle(w); };
  async function shots(w, name, sizes = [[1440, 940], [960, 680], [390, 844]]) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    for (const [W, H] of sizes) {
      await sizeTo(w, W, H);
      await capture(w, `office-${name}-${W}`);
      await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `office-${name}-${W}-light`); await theme(w, was); await wait(200);
    }
    await sizeTo(w, 1440, 940);
  }
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: ymd(0), month: ymd(0).slice(0, 7), source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, message: '' } };
  const wins = [];
  async function enter({ dev }) {
    const w = await open({ width: 1440, height: 940, bots: true, officeDev: dev });
    wins.push(w);
    const t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    // 이 흐름은 간략히 보기(봇 여섯 줄)를 본다. 3D 보기는 solio-office-room-browser-qa.cjs가 본다
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.officeview.' + ACCOUNT)},'brief');localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: '23:00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5 }, book: {} }))});return true;})()`);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    return { w, ok: a.ok };
  }
  const toOffice = async w => { const p = await press(w, TAB('more')); return { p, s: await see(w, v => v.shown && v.rows.length === 6 && v.rows.every(r => r.face)) }; };
  const sched = w => w.js(`JSON.parse(localStorage.getItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)})||'null')`);

  try {
    // 지원사업 찾기를 켜 둔 계정이다(켜기 자체는 solio-bots-browser-qa.cjs가 본다). 본체가 서버의 열림을 먼저 읽어야 켜진다
    await clock?.poll();
    const on = await bots.act({ type: 'on', sido: '경기', sigungu: '수원시', consent: 1, key: (await bots.snapshot()).key });
    check('office 0 the grant bot is on for this account before the window opens', on?.ok === true, { on });

    /* ── 1. 개발판: 머리의 둘째 탭이 사무실이고, 봇 여섯이 얼굴과 함께 선다. 고른 봇의 자세히에는 기능 목록이 있다 ── */
    const { w, ok } = await enter({ dev: true });
    const { p, s: s1 } = await toOffice(w);
    const s1d = await see(w, v => v.shown && v.dev !== null && !!v.d && v.d.caps > 0);
    check('office 1 the second tab opens 사무실 with the six bots and their faces in the fixed order, and the rows under them keep their old keys',
      ok && p && s1.shown && JSON.stringify(s1.places) === JSON.stringify(['oneclick', 'more*', 'setup']) && JSON.stringify(s1.rows.map(r => r.bot)) === JSON.stringify(ORDER)
      && s1.rows.every(r => r.label.startsWith(NICK[r.bot] + ' ')) && s1.rows.filter(r => r.sel).length === 1 && s1.foot.includes('inbox') && s1.foot.includes('settings') && /^알림 모두 보기, /.test(s1.inbox) && s1.yellow === 0
      // 발치 줄은 옛 더 보기 줄의 여백을 그대로 쓰고, 오른쪽 화살표가 목록 끝선을 넘지 않는다
      && s1.footFit.length >= 2 && s1.footFit.every(f => f.pad >= 12 && f.over <= 0),
      { ok, p, s1 });
    // 움직임을 켠 창(점검 캡처가 효과를 끄기 전)에서도 사무실 판이 방을 꽉 채운다. 들어설 때 떠오르는 효과가 그릇을 판의 기준 상자로 만들어 판이 높이 0으로 접혔었다(12-18)
    const rise = await w.js(`(()=>{const room=document.querySelector('#portal-entry [data-room="solio-more"]'),host=room.querySelector('[data-office-host]'),of=room.querySelector('.of');return {an:getComputedStyle(host).animationName,room:[room.clientWidth,room.clientHeight],of:[of.offsetWidth,of.offsetHeight]};})()`);
    // 떠오르는 효과의 이동과 크기(translate, scale)에 흔들리지 않게 화면 위 자리가 아니라 배치 크기를 견준다
    check('office 1b with the rise effect on, the office still fills its room', rise.an === 'orb-room-up' && rise.room[1] > 0 && Math.abs(rise.of[0] - rise.room[0]) <= 1 && Math.abs(rise.of[1] - rise.room[1]) <= 1, rise);
    check('office 2 the dev build shows the dev line, the switch to the release view and the list of what the selected bot can do',
      !!s1d.dev && s1d.dev.includes('개발판') && s1d.dev.includes('출시판으로 보기') && s1d.d.caps >= 3 && s1d.d.job.includes(MARK) && s1d.d.pic && s1d.d.cells.length === 3, { dev: s1d.dev, d: s1d.d });
    check('office 3 no text is cut and nothing runs over the width at 1440', !s1d.wide && s1d.cut.length === 0, { wide: s1d.wide, cut: s1d.cut });
    await shots(w, 'dev');

    /* ── 2. 출시판으로 보기: 기능 목록과 소개가 걷히고 표지가 화면 어디에도 없다. 다시 누르면 돌아온다 ── */
    const rp = await press(w, B('release'));
    const s2 = await see(w, v => v.shown && !!v.d && v.d.caps === 0);
    const m2 = await marked(w);
    check('office 4 the release view hides the list and every word of it, keeps the public line, offers the way back, and cuts nothing at 1440', rp && s2.d.caps === 0 && !m2 && s2.dev?.includes('개발판으로 보기') && s2.d.job.length > 0 && !s2.d.job.includes(MARK) && !s2.wide && s2.cut.length === 0, { m2, dev: s2.dev, d: s2.d, wide: s2.wide, cut: s2.cut });
    await capture(w, 'office-release-view-1440');
    await press(w, B('release'));
    const s2b = await see(w, v => v.shown && !!v.d && v.d.caps > 0);
    check('office 5 pressing it again brings the dev view back', s2b.d.caps > 0 && s2b.dev?.includes('출시판으로 보기'), { dev: s2b.dev });

    /* ── 3. 점검 봇의 업무 강도: 칸을 누르면 손잡이가 옮겨 가고, 이 PC의 매일 점검 일정에 적히며, 되돌리기 알림이 선다. Ctrl Z가 되돌린다 ── */
    await press(w, B('bot:guard'));
    const g0 = await see(w, v => v.shown && v.rows.find(r => r.sel)?.bot === 'guard' && v.d?.cells.length === 3);
    const before = await sched(w);
    const gp = await press(w, B('lv:guard:1'));
    const g1 = await see(w, v => v.d?.cells[1]?.on && !!v.toast);
    const after = await sched(w);
    check('office 6 the guard bot moves to 중 on this PC: the knob moves, the schedule keeps it, the line says what changed and offers to undo',
      gp && !g0.d.locked && g0.d.cells.every(c => c.can) && g0.d.cells[0].on && g1.d.cells[1].on && !g1.d.cells[0].on && g1.d.cells[1].tab === 0 && after?.lv === 1 && !before?.lv && g1.undo && /업무 강도/.test(g1.toast),
      { g0: g0.d?.cells, g1: g1.d?.cells, toast: g1.toast, before: before?.lv ?? null, after: after?.lv ?? null });
    await capture(w, 'office-guard-mid-1440');
    await focus(w, B('lv:guard:1'));
    await combo(w, 'Z', ['control']);
    const g2 = await see(w, v => v.d?.cells[0]?.on && !v.toast);
    check('office 7 Ctrl Z puts it back and the schedule is as it was', g2.d.cells[0].on && !(await sched(w))?.lv && !g2.toast, { cells: g2.d?.cells, toast: g2.toast });
    // 자판: 강도 칸 안에서 오른쪽 화살표가 한 칸 올린다
    await focus(w, B('lv:guard:0'));
    await key(w, 'Right');
    const g3 = await see(w, v => v.d?.cells[1]?.on);
    check('office 8 the right arrow inside the switch moves one step up, and the focus follows the chosen cell', g3.d.cells[1].on && g3.focus === 'lv:guard:1' && (await sched(w))?.lv === 1, { cells: g3.d?.cells, focus: g3.focus });
    await press(w, B('undo'));
    await see(w, v => v.d?.cells[0]?.on);

    /* ── 4. 기획 봇: 켤 때 본 끝(중)에서 시작한다. 하로 내리면 본체에 적히고 서버가 하로 돌며, 이 계정이 고를 수 없는 상 칸은 손잡이가 튕기며 까닭을 말한다 ── */
    await press(w, B('bot:grant'));
    const r0 = await see(w, v => v.rows.find(r => r.sel)?.bot === 'grant' && v.d?.cells.length === 3 && !v.d.locked && v.d.cells[1].on);
    const rp1 = await press(w, B('lv:grant:0'));
    const r1 = await see(w, v => v.d?.cells[0]?.on && !v.d.locked && !!v.toast, 8000);
    const snap1 = await bots.snapshot();
    check('office 9 the grant bot moves from 중 to 하 through the main process and the main process keeps it', rp1 && r0.d.cells[1].on && r0.d.cells[0].can && r0.d.cells[1].can && !r0.d.cells[2].can
      && r1.d.cells[0].on && /중에서 하로/.test(r1.toast || '') && snap1.want === 1 && snap1.level === 1,
      { r0: r0.d?.cells, r1: r1.d?.cells, toast: r1.toast, want: snap1.want, level: snap1.level });
    const rp2 = await press(w, B('lv:grant:2'));
    const r2 = await see(w, v => !!v.d?.lock);
    const snap2 = await bots.snapshot();
    check('office 10 a cell this plan cannot use bounces back and says why, and nothing is saved', rp2 && r2.d.cells[0].on && !r2.d.cells[2].on && r2.d.lock.length > 4 && snap2.want === 1, { lock: r2.d?.lock, cells: r2.d?.cells, want: snap2.want });
    await capture(w, 'office-grant-bump-1440', { moving: false });
    // 되돌리기는 본체에도 앞 칸(중)을 다시 적는다
    const rp3 = await press(w, B('undo'));
    const r3 = await see(w, v => v.d?.cells[1]?.on && !v.d.locked, 8000);
    const snap3 = await bots.snapshot();
    check('office 10b undo puts the grant bot back on 중 in the main process too', rp3 && r3.d.cells[1].on && snap3.want === 2, { cells: r3.d?.cells, want: snap3.want });

    /* ── 5. 아직 고를 수 없는 봇은 칸이 흐리고 까닭을 말한다. 줄 고르기는 J와 K, 메뉴는 Shift F10 ── */
    await press(w, B('bot:guest'));
    const l0 = await see(w, v => v.rows.find(r => r.sel)?.bot === 'guest' && !!v.d);
    check('office 11 a bot whose switch is not open yet shows a locked switch with a plain reason', l0.d.locked && l0.d.cells.every(c => !c.can) && l0.d.lock.length > 4, { d: l0.d });
    await focus(w, B('bot:guest'));
    await key(w, 'J');
    const k1 = await see(w, v => v.rows.find(r => r.sel)?.bot === 'money');
    await key(w, 'K');
    const k2 = await see(w, v => v.rows.find(r => r.sel)?.bot === 'guest');
    check('office 12 J and K move the selection down and up the list', k1.rows.find(r => r.sel)?.bot === 'money' && k2.rows.find(r => r.sel)?.bot === 'guest', { k1: k1.rows.find(r => r.sel)?.bot, k2: k2.rows.find(r => r.sel)?.bot });
    // 줄에서 Enter는 그 봇을 고르고 초점을 자세히의 지금 업무 강도 칸으로 보낸다(설계 4-1)
    await focus(w, B('bot:money'));
    await key(w, 'Enter');
    const k3 = await see(w, v => v.rows.find(r => r.sel)?.bot === 'money' && /^lv:money:\d$/.test(v.focus || ''));
    check('office 12b Enter on a row selects that bot and sends the focus to its current work level cell', k3.rows.find(r => r.sel)?.bot === 'money' && /^lv:money:\d$/.test(k3.focus || ''), { sel: k3.rows.find(r => r.sel)?.bot, focus: k3.focus });
    await press(w, B('bot:guard'));
    await focus(w, B('bot:guard'));
    await combo(w, 'F10', ['shift']);
    const mu = await see(w, v => Array.isArray(v.menu) && v.menu.length > 0);
    // 고른 봇의 메뉴도 초점이 자세히의 같은 칸이 아니라 메뉴 안으로 간다(카본 검수 E1)
    check('office 13 Shift F10 on the selected row opens its menu with the three cells, the focus inside the menu and the whole menu inside the office', Array.isArray(mu.menu) && mu.menu.filter(x => /^lv:guard:/.test(x.c)).length === 3 && mu.menuFocus === true && mu.menuIn === true, { menu: mu.menu, menuFocus: mu.menuFocus, menuIn: mu.menuIn, focus: mu.focus });
    await capture(w, 'office-menu-1440');
    await key(w, 'Escape');
    const mu2 = await see(w, v => v.menu === null);
    check('office 14 Esc closes the menu', mu2.menu === null, { menu: mu2.menu });
    // 잠긴 봇의 메뉴: 세 칸은 모두 막히고, 까닭은 칸마다 되풀이하지 않고 아래에 한 번만 보인다
    await press(w, B('bot:guest'));
    await focus(w, B('bot:guest'));
    await combo(w, 'F10', ['shift']);
    await see(w, v => Array.isArray(v.menu) && v.menu.length > 0);
    const ml = await w.js(`(()=>{const m=document.querySelector(${JSON.stringify(OF + ' .of-menu')}),it=[...m.querySelectorAll('[role=menuitemradio]')],n=m.querySelector('.of-mn');return {n:it.length,shut:it.filter(b=>b.disabled).length,small:it.filter(b=>b.querySelector('small')).length,notes:m.querySelectorAll('.of-mn').length,note:(n?.textContent||'').trim(),noteIn:!!n&&n.getBoundingClientRect().bottom<=m.getBoundingClientRect().bottom+0.5};})()`);
    check('office 14b a locked bot shows its three cells shut and the reason once under them', ml.n === 3 && ml.shut === 3 && ml.small === 0 && ml.notes === 1 && ml.note.length > 0 && ml.noteIn, ml);
    await capture(w, 'office-menu-locked-1440');
    await key(w, 'Escape');
    await see(w, v => v.menu === null);

    /* ── 6. 찾기: 봇 이름으로 찾으면 사무실이 서고 그 봇이 골라져 있다 ── */
    await press(w, TAB('oneclick'));
    const pr = await paletteRun(w, '기획 봇 비토');
    const f1 = await see(w, v => v.shown && v.rows.find(r => r.sel)?.bot === 'grant');
    check('office 15 the palette finds a bot by its name and opens 사무실 with that bot selected', pr && f1.shown && f1.rows.find(r => r.sel)?.bot === 'grant' && f1.places[1] === 'more*', { pr, sel: f1.rows?.find(r => r.sel)?.bot, places: f1.places });

    /* ── 7. 좁은 창: 목록만 서고, 줄을 누르면 자세히가 덮이며 「‹ 사무실」로 돌아온다 ── */
    await sizeTo(w, 390, 844);
    const n0 = await see(w, v => v.shown && v.list && !v.detail);
    await capture(w, 'office-narrow-list-390');
    const np = await press(w, B('bot:mkt'));
    const n1 = await see(w, v => v.detail && v.d?.back);
    check('office 16 at 390 the list stands alone, a row opens the detail over it with a way back, and nothing is cut', n0.list && !n0.detail && !n0.wide && n0.cut.length === 0 && np && n1.d.back === '사무실' && n1.d.backIn === true && n1.d.top === 0 && !n1.wide && n1.cut.length === 0, { n0: { list: n0.list, detail: n0.detail, wide: n0.wide, cut: n0.cut, over: n0.over }, back: n1.d?.back, backIn: n1.d?.backIn, top: n1.d?.top, cut: n1.cut, wide: n1.wide });
    // 좁은 판은 J와 K가 꺼지므로 단축키 안내 줄도 서지 않는다. 넓은 판에서는 선다
    check('office 16c the key hint stands at 1440 and is gone at 390, where J and K are off', !!s1d.keys && /J와 K/.test(s1d.keys) && n0.keys === null, { wide: s1d.keys, narrow: n0.keys });
    await capture(w, 'office-narrow-detail-390');
    await press(w, B('back'));
    const n2 = await see(w, v => v.list && !v.detail);
    check('office 17 the way back returns to the list with the focus on the row that opened it', n2.list && !n2.detail && n2.focus === 'bot:mkt', { focus: n2.focus });
    // 좁은 판의 맨 아래 줄에서 키로 연 메뉴도 사무실 안에 다 들고, 초점은 메뉴 안에 있다(카본 검수 E1, E3)
    // 숨은 시험 창은 페이지에 초점이 없어 :focus-visible이 서지 않는다. 이 확인 동안만 초점이 있는 창처럼 흉내 낸다(구 단추 확인 17과 같은 길)
    const dbg = w.win.webContents.debugger;
    dbg.attach('1.3');
    await dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
    await focus(w, B('bot:guard'));
    await combo(w, 'F10', ['shift']);
    const nm = await see(w, v => Array.isArray(v.menu) && v.menu.length > 0);
    check('office 17b at 390 the menu of the bottom row opens inside the office with the focus inside it', nm.menuIn === true && nm.menuFocus === true, { menuIn: nm.menuIn, menuFocus: nm.menuFocus, focus: nm.focus });
    // 키로 연 메뉴의 초점 칸은 보이는 테두리를 그린다(카본 검수 F4: 옅은 바탕만으로는 보이지 않았다)
    check('office 17c the focused menu cell opened by keys draws a visible ring', nm.ring?.fv === true && nm.ring?.o === 'solid 2px', { ring: nm.ring, focus: nm.focus });
    await capture(w, 'office-narrow-menu-390');
    await key(w, 'Escape');
    await dbg.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: false });
    dbg.detach();
    await see(w, v => v.menu === null);
    for (const [W, H] of [[960, 680], [640, 453]]) { await sizeTo(w, W, H); const z = await read(w); check(`office 18 at ${W} nothing is cut and nothing runs over`, z.shown && !z.wide && z.cut.length === 0, { cut: z.cut, wide: z.wide, over: z.over }); }
    await sizeTo(w, 1440, 940);
    await shots(w, 'narrow', [[390, 844]]);
    w.win.destroy();

    /* ── 8. 출시판(개발판 다리가 없다): 개발판 줄도, 바꾸는 단추도, 표지도 없다 ── */
    const r = await enter({ dev: false });
    const { s: z0 } = await toOffice(r.w);
    const z1 = await see(r.w, v => v.shown && !!v.d);
    const zm = await marked(r.w);
    check('office 19 the release build has no dev line, no switch and no word of the list anywhere', r.ok && z0.shown && z1.dev === null && z1.d.caps === 0 && !zm && !(await r.w.js(`!!document.querySelector(${JSON.stringify(B('release'))})`)), { dev: z1.dev, caps: z1.d?.caps, zm });
    // 출시판의 공개 소개 글은 봇마다 길이가 다르다. 넓은 창과 좁은 창에서 여섯 봇을 모두 열어 잘린 글과 넘침이 없는지 본다
    const relFit = [];
    for (const [W, H] of [[1440, 940], [390, 844]]) {
      const narrow = W < 700;
      await sizeTo(r.w, W, H);
      const l0 = await see(r.w, v => v.shown && v.list);
      relFit.push({ W, at: 'list', wide: l0.wide, cut: l0.cut, over: l0.over, job: true });
      for (const b of ORDER) {
        await press(r.w, B('bot:' + b));
        const v = await see(r.w, x => narrow ? !!x.d?.back : x.rows.find(y => y.sel)?.bot === b && !!x.d);
        relFit.push({ W, at: b, wide: v.wide, cut: v.cut, over: v.over, job: !!v.d?.job });
        if (narrow) { await press(r.w, B('back')); await see(r.w, x => x.list && !x.detail); }
      }
    }
    await sizeTo(r.w, 1440, 940);
    check('office 19b the release build cuts no text and runs over nothing for any of the six bots at 1440 and 390', relFit.length === 14 && relFit.every(f => !f.wide && f.cut.length === 0 && f.job), { bad: relFit.filter(f => f.wide || f.cut.length || !f.job) });
    await shots(r.w, 'release', [[1440, 940], [390, 844]]);
    r.w.win.destroy();
    check('office no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const x of wins) { try { if (!x.win.isDestroyed()) x.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
    ipcMain.removeHandler('orb-qa-bots');
    ipcMain.removeHandler('orb-qa-office-dev');
    bots.close?.();
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
};
