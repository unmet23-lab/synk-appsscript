'use strict';
// 「내 가게」의 요금제와 크레딧 구역, 오늘 목록의 돈 줄이 실제 Chromium에서 서고 눌리는 모습(2026-12-18, 요금제 2단계 설계 10장).
// orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=plan). 화면 다리는 --orb-qa-plan으로 연 창의 orb-face-fixture.cjs가 이리로 보낸다.
// 여기서는 실제 preload.cjs를 격리 문맥에 실어 그 solioPlan 거름을 거친 값만 실제 본체(src/solio-plan.cjs)에 넘긴다.
// 화면이 보낸 칸이 거름에 걸리면 실제 앱처럼 VALUE로 돌아오므로, 누른 일이 서버까지 닿는지가 곧 화면과 다리와 본체가 맞는지다.
// 회사 서버만 이 파일이 지어낸 답을 주고(서버와 본체의 칸은 회사 쪽 solio-plan-contract.test.mjs가 본다), 브라우저 열기(카드 등록 창, 약관)는 적기만 한다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { C, look, settle } = require('./solio-today-browser-check.cjs').kit;
const { createSolioPlan, PLAN_URL } = require('../src/solio-plan.cjs');

const SHOP = '#portal-entry [data-room="solio-shop"]', SEC = SHOP + ' [data-sec="plan"]', SH = arg => `${SEC} [data-sh="${arg}"]`;
const pad = n => String(n).padStart(2, '0');
// 날짜는 점검을 시작할 때 한 번 정한 시각에서 센다(점검 도중 자정을 넘어도 서버 상태의 날과 기대 글이 어긋나지 않게). 화면처럼 한국 날짜로 센다
const T0 = Date.now(), at = days => new Date(T0 + days * 864e5 + 9 * 3600e3);
const ymd = days => { const d = at(days); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
// 화면의 날짜 글(solio-plan-model.mjs dayWords와 같은 꼴, 반년 안의 날이라 해를 붙이지 않는다)
const md = days => { const d = at(days); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
const MONTH = 'so-' + 'd'.repeat(32) + '-1-1', CARD = 'e'.repeat(16), LOT = 'sc-' + 'b'.repeat(32) + '-1';
const TERMS = 'https://synk.im/shift/solio/plan/terms/', LINK = 'https://synk.im/shift/solio/plan/#' + 'a'.repeat(64);
const PLANS = [{ id: 'basic', won: 19900, credits: 100, seats: null }, { id: 'ultra', won: 99000, credits: 600, seats: 3 }];
const PACKS = [100, 300, 1000, 3000].map(n => ({ n, won: n * 100 }));

// 서버가 주는 상태 넷: 판매가 닫힌 무료(지금 모든 계정), 판매가 닫힌 채 독자 특전, 기본으로 결제 중(시험 결제), 결제가 밀린 기본
const closedFree = () => ({ sell: false, bought: false, plan: 'free', from: 'none', readerUntil: '' });
const reader = () => ({ sell: false, bought: false, plan: 'basic', from: 'reader', readerUntil: ymd(2) });
function basic(more = {}) {
  return {
    sell: true, bought: true, plan: 'basic', from: 'paid', readerUntil: '', test: true, won: 19900, until: ymd(30), pay: MONTH, nextTag: '0'.repeat(15) + '1', overdue: '',
    next: null, late: null, busy: null, closing: false, notice: null, card: { name: '신한카드', last4: '1234', tag: CARD }, forget: true, refunding: 0, checking: 0,
    credits: { left: 130, held: 0, frozen: 0, soon: { n: 100, until: ymd(30) }, soonBought: null,
      bought: [{ pay: LOT, n: 300, left: 30, held: 0, frozen: false, until: ymd(340), back: 3000, refund: '' }] },
    quote: { up: { won: 99000, seats: 3 }, down: null, quit: { pay: MONTH, back: 12300, check: false, held: false } },
    plans: PLANS, packs: PACKS, terms: 'plan-v1', termsUrl: TERMS, ...more,
  };
}
// 결제일(이틀 전)에 카드 결제가 되지 않았다. 서버는 지난 기간의 끝날을 그대로 주고, 이레 동안 지금처럼 쓰게 한다
// 밀린 결제 장면에는 확인한 뒤 돌려드릴 돈도 함께 세워, 돈의 형편이 머리 옆 작은 글이 아니라 줄로 서는지 본다
const late = () => basic({ until: ymd(-2), checking: 3000, late: { until: ymd(5), again: ymd(1), won: 19900 }, quote: { up: null, down: null, quit: { pay: MONTH, back: 0, check: false, held: false } } });

/* 지어낸 회사 서버. 화면이 본 기간의 결제 번호와 예약 표식이 지금 것과 다르면 받지 않는다(실제 서버처럼) */
function makeServer() {
  const srv = { state: closedFree(), asked: [], opened: [], decline: false, tag: 1, auth: new Set() };
  const bump = () => { srv.tag++; srv.state = { ...srv.state, nextTag: srv.tag.toString(16).padStart(16, '0') }; };
  const reply = (ok, code) => ({ version: 1, ok, ...(ok ? {} : { code }), state: srv.state });
  srv.answer = body => {
    srv.asked.push(body);
    const s = srv.state;
    switch (body.op) {
      case 'state': return reply(true);
      case 'up': case 'down': case 'stop':
        if (body.pay !== s.pay || body.was !== s.nextTag) return reply(false, 'CHANGED');
        srv.state = { ...s, next: body.op === 'stop' ? { do: 'stop', at: s.until, won: 0 } : { do: body.op, at: s.until, won: body.won } };
        bump();
        return reply(true);
      case 'keep':
        if (body.pay !== s.pay || body.was !== s.nextTag || body.do !== s.next?.do) return reply(false, 'CHANGED');
        srv.state = { ...s, next: null };
        bump();
        return reply(true);
      case 'buy': return srv.decline ? reply(false, 'DECLINED') : reply(false, 'CHANGED');
      case 'ticket': return { ...reply(true), link: LINK };
      default: return reply(false, 'CHANGED');
    }
  };
  srv.fetcher = async (url, init) => {
    if (url !== PLAN_URL || init?.method !== 'POST') throw new Error('QA_OUTSIDE ' + url);
    srv.auth.add(String(init.headers?.Authorization || ''));
    return new Response(JSON.stringify(srv.answer(JSON.parse(init.body))), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return srv;
}

/* 실제 preload.cjs를 격리 문맥에 싣고 그 다리를 돌려준다(solio-deal-browser-qa.cjs의 preloadBridge와 같은 방식).
   다리가 부르는 ipcRenderer.invoke는 routes로 간다. 화면에서 온 값은 JSON으로 preload 문맥의 객체로 옮긴다 */
function preloadBridge(routes) {
  const file = path.join(__dirname, '..', 'src', 'preload.cjs'), exposed = {};
  const toMain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const ipcRenderer = {
    invoke: async (channel, ...args) => { const r = routes[channel]; return r ? r(...args.map(toMain)) : { ok: false, code: 'QA_UNROUTED' }; },
    on() {}, removeListener() {}, send() {}, sendSync() { return null; },
  };
  const electron = { contextBridge: { exposeInMainWorld: (k, v) => { exposed[k] = v; } }, ipcRenderer, webUtils: { getPathForFile: () => '' } };
  const ctx = vm.createContext({
    require: n => { if (n === 'electron') return electron; throw new Error('QA_PRELOAD_REQUIRE ' + n); },
    process: { argv: [], platform: process.platform, env: {}, versions: { ...process.versions } },
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask, URL, TextEncoder, TextDecoder, structuredClone, AbortController, AbortSignal,
  });
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  const parse = vm.runInContext('(s=>s===undefined?undefined:JSON.parse(s))', ctx);
  const bridge = exposed.synkDesktop;
  if (!bridge || typeof bridge.solioPlan?.act !== 'function' || typeof bridge.solioPlan?.snapshot !== 'function') throw new Error('QA_PRELOAD_BRIDGE');
  return { plan: bridge.solioPlan, inside: v => parse(v === undefined ? undefined : JSON.stringify(v)) };
}

module.exports = async function checkSolioPlan({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const { ipcMain, BrowserWindow } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const srv = makeServer();
  const tell = () => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('orb-qa-plan-changed'); };
  const auth = Object.freeze({ signedIn: true, sessionGeneration: 11, account: Object.freeze({ synk_user_id: ACCOUNT }) });
  const make = () => createSolioPlan({ getAuthState: () => auth, getAccessToken: async () => 'qa-plan-token', fetcher: srv.fetcher,
    openExternal: async url => { srv.opened.push(String(url)); }, changed: tell });
  let service = make();
  // main.cjs의 세 처리기와 같은 길(synk:solio-plan-snapshot, -act, -terms)
  const pre = preloadBridge({
    'synk:solio-plan-snapshot': fresh => service.snapshot({ fresh: fresh === true }),
    'synk:solio-plan-act': input => service.act(input),
    'synk:solio-plan-terms': () => service.terms(),
  });
  // 화면이 건넨 값을 가공하지 않고 실제 preload의 거름에 그대로 넘긴다
  ipcMain.handle('orb-qa-plan', (_e, what, input) => (what === 'act' ? pre.plan.act(pre.inside(input)) : what === 'terms' ? pre.plan.terms() : pre.plan.snapshot(pre.inside(input))));
  const fresh = state => { service.dispose(); srv.state = state; srv.decline = false; service = make(); };

  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return');
    await wait(pause);
    return true;
  };
  // 띄우지 않은 점검 창은 그림을 그릴 때만 굴림이 움직이고 굴림 알림(scroll, scrollend)이 온다. 실제 창처럼 그림 한 장을 그리게 한다
  const frame = async w => { w.win.webContents.invalidate(); await w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => {}); };
  // 방이 멈출 때까지 0.1초마다 그림을 그리게 하며 방의 자리를 적는다. 같은 자리가 0.3초 이어지고 1초가 지난 뒤(옛 0.7초 보호 시간보다 늦게) 멈춘다
  // 누르기 전의 자리(from)를 받으면 그 자리부터 적는다. 한 번에 옮겨 첫 잼보다 먼저 멈춘 굴림도 움직인 것으로 센다(화면 GPT 판 3 GA2)
  const glide = async (w, from) => {
    const t0 = Date.now(), ys = Number.isFinite(from) ? [from] : [];
    let same = 0;
    while (Date.now() - t0 < 6000) {
      await wait(100);
      await frame(w);
      const y = await w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;return p?Math.round(p.scrollTop):-1;})()`);
      if (y !== ys.at(-1)) { ys.push(y); same = 0; } else if (++same >= 3 && Date.now() - t0 >= 1000) break;
    }
    return ys;
  };
  const btn = (v, text) => v.detail?.btns.find(b => b.text === text)?.id || '';
  const rowOf = (v, at) => v.rows.find(r => r.id.startsWith(at));
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  // 요금제 구역을 읽는다: 위의 줄, 말, 작은 글(시험 결제 따위), 세 칸, 작은 줄, 묻는 글, 실패 글, 지금 초점, 보이는 자리,
  // 묻는 글과 실패 글이 방 안에 다 보이는지, 왼쪽 차례에서 굵은 줄
  const sec = w => w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});if(!s)return null;const t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim(),a=document.activeElement;
    let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;const box=(p||document.documentElement).getBoundingClientRect(),r=s.getBoundingClientRect();
    const vis=n=>{if(!n)return false;const q=n.getBoundingClientRect();return q.height>0&&q.top>=box.top-1&&q.bottom<=box.bottom+1;};
    return {top:[...s.querySelectorAll(':scope>.sh-dl>div')].map(d=>t(d.querySelector('dt'))+': '+t(d.querySelector('dd'))),say:t(s.querySelector(':scope>.sh-none')),note:t(s.querySelector('.sh-h small')),
      toggle:t(s.querySelector('.sh-top [data-sh]')),
      cols:[...s.querySelectorAll('.sh-plan-col')].map(c=>({id:c.dataset.plan,now:c.getAttribute('aria-current')==='true',mark:t(c.querySelector('.sh-plan-mark')),act:t(c.querySelector('button'))})),
      rows:[...s.querySelectorAll('.sh-plan-rows>div')].map(d=>({k:d.dataset.row,dim:d.classList.contains('dim'),text:t(d.querySelector('.sh-plan-text')),acts:[...d.querySelectorAll('button')].map(t)})),
      ask:t(s.querySelector('.sh-plan-q')),busy:!!s.querySelector('.sh-plan-ask[aria-busy="true"]'),fail:t(s.querySelector('.sh-said.fail')),terms:t(s.querySelector('.sh-plan-terms')),
      focus:a&&s.contains(a)?{sh:a.dataset.sh||'',id:a.id||'',fail:a.classList.contains('fail')}:null,inView:r.top>=box.top-2&&r.top<box.bottom-40,
      seen:{ask:vis(s.querySelector('.sh-plan-q')),fail:vis(s.querySelector('.sh-said.fail'))},nav:document.querySelector('#portal-entry [data-sh-nav][aria-current="true"]')?.dataset.shNav||'',
      shifted:(()=>{let n=document.scrollingElement?.scrollTop||0,q=p?.parentElement;while(q){n+=q.scrollTop;q=q.parentElement;}return Math.round(n);})()};})()`);
  // show: 머리를 올린 뒤 방 안에 보이게 내릴 칸(실패 장면의 실패 글)
  async function shots(w, name, show = '') {
    const was = await w.js('document.documentElement.dataset.theme??null');
    const room = 'let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;';
    for (const [W, H] of [[1440, 940], [960, 800], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      // 구역의 머리를 방의 위쪽에 올린다. 왼쪽 차례가 보이는 폭에서는 사람이 하듯 그 차례를 눌러 올리고(누른 차례가 굵게 남는다),
      // 차례가 없는 좁은 폭에서는 방만 내린다(scrollIntoView는 바깥 창까지 민다)
      const byNav = await w.js(`(()=>{const b=document.querySelector('#portal-entry [data-sh-nav="plan"]');if(!b||!b.getClientRects().length)return false;b.click();return true;})()`);
      if (!byNav) await w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});${room}if(p&&s)p.scrollTop+=s.getBoundingClientRect().top-p.getBoundingClientRect().top-24;return true;})()`);
      // 차례를 눌렀으면 그림을 그리게 하며 부드러운 굴림이 끝나기를 기다린다(띄우지 않은 창은 그림을 그릴 때만 구른다)
      if (byNav) await glide(w); else await wait(300);
      if (show) {
        await w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)}),f=s&&s.querySelector(${JSON.stringify(show)});${room}if(!p||!f)return false;const d=f.getBoundingClientRect().bottom-p.getBoundingClientRect().bottom+16;if(d>0)p.scrollTop+=d;return true;})()`);
        await wait(300);
      }
      await capture(w, `plan-${name}-${W}`);
      await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `plan-${name}-${W}-light`); await theme(w, was); await wait(200);
    }
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const idle = w => poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 500 });
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: ymd(0), month: ymd(0).slice(0, 7), source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, message: '' } };
  const wins = [];
  async function enter() {
    const w = await open({ width: 1440, height: 940, plan: true });
    wins.push(w);
    const later = new Date(Date.now() + 3 * 3600e3), t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: pad(later.getHours()) + ':00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5 }, book: {} }))});return true;})()`);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    return { w, ok: a.ok };
  }
  const toShop = async (w, timeout = 5000) => { await w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="setup"]').click()`); return poll(() => sec(w), v => !!v, { timeout }); };
  const openWeek = async w => { let v = await look(w); if (v.week && !v.week.open) { await press(w, C('week')); v = await look(w); } return v; };
  const asked = op => srv.asked.filter(b => b.op === op);
  const keys = b => Object.keys(b || {}).sort().join(',');

  try {
    /* ── 0. 판매가 닫히고 산 적도 없으면(지금 모든 계정) 오늘 목록에도, 내 가게에도 아무것도 서지 않는다. 그래도 서버에는 물었다 ── */
    fresh(closedFree());
    const z = await enter(), z0 = await idle(z.w), zs = await toShop(z.w, 2500);
    check('plan nothing stands while sales are closed and nothing was bought', z.ok && !z0.rows.some(r => /plan-/.test(r.id)) && zs === null && asked('state').length >= 1,
      { ok: z.ok, rows: z0.rows.map(r => r.id), shop: zs, asked: srv.asked.map(b => b.op) });
    z.w.win.destroy();

    /* ── 1. 판매가 닫힌 채 독자 특전이 모레 끝난다: 이번 주에 한 줄, 내 가게에는 특전 줄만(단추 없음) ── */
    fresh(reader());
    const r = await enter(); await idle(r.w);
    const r0 = await openWeek(r.w), rr = rowOf(r0, 'ops:plan-reader');
    check('plan the reader perk ending in two days is one row this week', !!rr && rr.title === '독자 특전이 모레 끝납니다' && rr.line === '그 뒤에는 무료로 이어집니다.', { rows: r0.rows.map(x => [x.id, x.title, x.line]) });
    await press(r.w, C('row:' + (rr?.id || '')));
    const r1 = await look(r.w);
    check('plan the reader row opens the shop or waits for later', !!btn(r1, '내 가게에서 보기') && !!btn(r1, '나중에 하기'), r1.detail);
    await press(r.w, C(btn(r1, '내 가게에서 보기')), 700);
    const r2 = await poll(() => sec(r.w), v => !!v && v.inView, { timeout: 5000 });
    check('plan 내 가게에서 보기 shows the perk line in view with nothing to buy', (await look(r.w)).prog === 'shop' && !!r2 && r2.inView && r2.top[0] === `요금제: 독자 특전으로 기본을 쓰고 있습니다. ${md(2)}까지입니다.` && !r2.toggle && !r2.cols.length,
      r2);
    // 방 하나만 구른다. 방을 감싼 틀이 밀리면 제목줄과 자리 탭이 위로 사라진다
    check('plan 내 가게에서 보기 moves only the shop room, never the frame around it', r2?.shifted === 0, r2 && { shifted: r2.shifted });
    // 접기 단추가 없는 구역이라 초점은 그 구역의 제목이 받는다(방의 머리로 떨어지지 않는다)
    const rf = await poll(() => sec(r.w), v => v?.focus?.id === 'orb-shop-plan', { timeout: 3000 });
    check('plan 내 가게에서 보기 puts the focus on the section title when there is no 접기', rf?.focus?.id === 'orb-shop-plan', rf && { focus: rf.focus });
    // 짧은 구역이라 방이 끝에 닿아도 왼쪽 차례는 올린 구역에 남는다
    await wait(400);
    const rn = await sec(r.w);
    check('plan 내 가게에서 보기 keeps the side list on the section it brought up', rn?.nav === 'plan', rn && { nav: rn.nav, inView: rn.inView });
    await shots(r.w, 'reader');
    // 왼쪽 차례를 눌러 올려도 같다. 방을 맨 위로 돌린 뒤 「요금제」를 누르고 움직임이 끝나기를 기다린다
    const roomOf = `const s=document.querySelector(${JSON.stringify(SEC)});let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;`;
    await r.w.js(`(()=>{${roomOf}if(p)p.scrollTop=0;return true;})()`);
    // 맨 위로 돌린 굴림의 알림은 누르기 전에 받게 한다(실제 창은 그다음 그림에서 받는다)
    await frame(r.w); await wait(300); await frame(r.w);
    // 방의 자리(y), 끝(most), 구역이 서 있는 자리(to), 굵은 차례(nav), 굴림 끝 알림(se), 줄인 움직임(rm)을 읽는다
    const spot = () => r.w.js(`(()=>{${roomOf}const n=document.querySelector('#portal-entry [data-sh-nav][aria-current="true"]');return p?{y:Math.round(p.scrollTop),most:p.scrollHeight-p.clientHeight,to:s?Math.round(s.getBoundingClientRect().top-p.getBoundingClientRect().top+p.scrollTop):-1,nav:n?.dataset.shNav||'',se:'onscrollend' in p,rm:matchMedia('(prefers-reduced-motion: reduce)').matches,a:document.activeElement?.dataset?.shNav||document.activeElement?.tagName||''}:null;})()`);
    const follow = from => glide(r.w, from);
    const before = await spot(), at1 = Date.now();
    const pressed = await press(r.w, '#portal-entry [data-sh-nav="plan"]', 0);
    const right = await spot(), ys = await follow(before?.y);
    // 끝 알림이 오지 않을 때 다시 세는 정해 둔 시간(3초)도 지난 뒤에 본다(화면 GPT 판 3 GA3)
    while (Date.now() - at1 < 3300) { await wait(100); await frame(r.w); }
    const rk = await sec(r.w), end = await r.w.js(`(()=>{${roomOf}return !!p&&p.scrollTop+p.clientHeight>=p.scrollHeight-4;})()`);
    // 방이 실제로 굴러(ys가 둘 이상) 끝에서 멈췄고, 그래도 굵은 차례가 요금제인지 본다
    check('plan the side list keeps 요금제 after a click even when the room stops at its end', pressed && ys.length > 1 && !!end && rk?.nav === 'plan' && !!rk.inView && rk.shifted === 0,
      rk && { pressed, before, right, ys, nav: rk.nav, inView: rk.inView, shifted: rk.shifted, end });
    r.w.win.destroy();

    /* ── 2. 기본으로 결제 중(시험 결제): 접힌 구역, 펼친 세 칸, 묻는 판, 예약과 되돌리기, 충전 거절, 약관, 접기 ── */
    fresh(basic());
    const { w } = await enter(); await idle(w);
    const s0 = await toShop(w);
    check('plan the folded section says the plan, the credits and that payments are tests', !!s0 && s0.top.join(' | ') === `요금제: 기본, 다음 결제는 ${md(30)} | 크레딧: 130개 남았습니다. 가장 먼저 없어지는 날은 ${md(30)}입니다.`
      && s0.note === '시험 결제입니다. 실제 돈은 나가지 않습니다.' && s0.toggle === '요금제 보기' && !s0.cols.length, s0);
    await shots(w, 'folded');
    const states0 = asked('state').length;
    await press(w, SH('plan:open'));
    const s1 = await poll(() => sec(w), v => v?.cols.length === 3, { timeout: 5000 });
    // 펼칠 때는 본체가 들고 있는 상태 말고 서버에 새로 묻는다
    check('plan 요금제 보기 asks the server again for the plan', asked('state').length > states0, { before: states0, after: asked('state').length });
    const col = id => s1?.cols.find(c => c.id === id) || {};
    check('plan 요금제 보기 opens three plans with one thing to do in each', col('basic').now && col('basic').mark === '지금 요금제' && col('free').act === '다음 결제일에 끊기' && col('ultra').act === '다음 결제일부터 울트라로'
      && s1.rows.map(x => x.k).join(',') === `card,next,charge,quit,refund:${LOT}` && s1.terms === '약관 보기' && s1.toggle === '접기' && s1.focus?.sh === 'plan:fold', s1);
    await shots(w, 'open');
    // 왼쪽 차례로 옮겨도 방 하나만 구른다. 방을 맨 아래로 내린 뒤 차례의 「요금제와 크레딧」을 누른다
    await w.js(`(()=>{const s=document.querySelector(${JSON.stringify(SEC)});let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;if(p)p.scrollTop=p.scrollHeight;return true;})()`);
    await frame(w); await wait(300); await frame(w);
    const fromY = await w.js(`(()=>{${roomOf}return p?Math.round(p.scrollTop):-1;})()`), at2 = Date.now();
    await press(w, '#portal-entry [data-sh-nav="plan"]', 0);
    // 구역 머리가 방에 처음 들어온 순간이 아니라 굴림이 다 끝난 뒤를 본다. 그림을 그리게 하며 방이 멈출 때까지 따라가고,
    // 끝 알림이 오지 않을 때 다시 세는 정해 둔 시간(3초)도 지난 뒤에 굵은 차례가 요금제로 남는지 본다(화면 GPT 판 3 GA3)
    const yn = await glide(w, fromY);
    while (Date.now() - at2 < 3300) { await wait(100); await frame(w); }
    const sn = await sec(w);
    check('plan the side list brings the section up without moving the frame', yn.length > 1 && !!sn && sn.inView && sn.nav === 'plan' && sn.shifted === 0, sn && { ys: yn, inView: sn.inView, nav: sn.nav, shifted: sn.shifted });
    await press(w, SH('plan:up'));
    const s2 = await poll(() => sec(w), v => !!v?.ask, { timeout: 4000 });
    check('plan a money button first asks, and the question takes the focus', s2?.ask === `${md(30)}부터 울트라 월 99,000원으로 바뀝니다. 그때 자리가 남아 있어야 바뀝니다.` && s2.focus?.id === 'orb-shop-plan-ask' && !s2.cols.length && asked('up').length === 0, s2);
    await shots(w, 'ask');
    await press(w, SH('plan:cancel'));
    const s3 = await poll(() => sec(w), v => !v?.ask && v?.focus?.sh === 'plan:up', { timeout: 4000 });
    check('plan 취소 sends nothing and puts the focus back on the button', !s3?.ask && s3?.focus?.sh === 'plan:up' && asked('up').length === 0, s3);
    await press(w, SH('plan:up'));
    await press(w, SH('plan:confirm'), 700);
    const s4 = await poll(() => sec(w), v => !!v?.rows.find(x => x.k === 'reserve'), { timeout: 6000 });
    const reserve = s4?.rows.find(x => x.k === 'reserve');
    check('plan 확인 reaches the server through the real bridge and the reservation shows', keys(asked('up')[0]) === 'op,pay,terms,version,was,won' && asked('up')[0]?.won === 99000
      && reserve?.text === `${md(30)}부터 울트라, 월 99,000원` && reserve?.acts.join() === '예약 취소' && s4.cols.find(c => c.id === 'ultra')?.mark === '예약했습니다'
      && s4.top[0] === `요금제: 기본, ${md(30)}부터 울트라로 바뀝니다` && srv.auth.has('Bearer qa-plan-token') && srv.auth.size === 1, { s4, sent: asked('up') });
    await shots(w, 'reserved');
    await press(w, SH('plan:keep'), 700);
    const s5 = await poll(() => sec(w), v => !!v && !v.rows.find(x => x.k === 'reserve'), { timeout: 6000 });
    check('plan 예약 취소 goes without asking and the reservation is gone', keys(asked('keep')[0]) === 'do,op,pay,version,was' && !!s5 && !s5.rows.find(x => x.k === 'reserve') && !s5.ask, { s5, sent: asked('keep') });
    // 충전과 거절은 앱의 가장 작은 창(960×680)에서 본다. 낮은 창에서도 묻는 글과 거절된 글이 방 안에 보여야 한다
    w.win.setContentSize(960, 680); await wait(450); await settle(w);
    srv.decline = true;
    await press(w, SH('plan:buy:300'));
    const s6 = await poll(() => sec(w), v => !!v?.ask, { timeout: 4000 });
    check('plan buying credits asks with the card and the amount and sends nothing yet', s6?.ask === '신한카드 1234로 30,000원을 결제합니다.' && asked('buy').length === 0, { s6, sent: asked('buy') });
    check('plan the question stands inside the room even in the smallest window', s6?.seen?.ask === true && s6.shifted === 0, s6 && { seen: s6.seen, shifted: s6.shifted });
    await press(w, SH('plan:confirm'), 700);
    const s7 = await poll(() => sec(w), v => !!v?.fail, { timeout: 6000 });
    check('plan a declined card says no money left, and the focus goes to that line', s7?.fail === '카드사가 결제를 받지 않았습니다. 돈은 나가지 않았습니다. 카드를 바꾸거나 잠시 뒤 다시 눌러 주세요.' && s7.focus?.fail === true
      && keys(asked('buy')[0]) === 'ask,card,op,pack,terms,version,won' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(asked('buy')[0]?.ask || ''), { s7, sent: asked('buy') });
    check('plan the declined line stands inside the room even in the smallest window', s7?.seen?.fail === true && s7.shifted === 0, s7 && { seen: s7.seen, shifted: s7.shifted });
    // 확인 한 번에 부탁 하나가 가고, 그 부탁은 묻는 글의 묶음과 금액과 카드다
    const sentBuy = asked('buy');
    check('plan one 확인 sends exactly one charge with the pack, amount and card that were asked', sentBuy.length === 1 && sentBuy[0].pack === 300 && sentBuy[0].won === 30000
      && sentBuy[0].card === CARD && sentBuy[0].terms === 'plan-v1', { sent: sentBuy });
    await shots(w, 'fail', '.sh-said.fail');
    await press(w, SH('plan:terms'), 600);
    check('plan 약관 opens only the address the server gave', srv.opened.length === 1 && srv.opened[0] === TERMS, srv.opened);
    await press(w, SH('plan:fold'));
    const s8 = await poll(() => sec(w), v => !!v && !v.cols.length && v.focus?.sh === 'plan:open', { timeout: 4000 });
    check('plan 접기 folds the card and keeps the focus on the toggle', !!s8 && !s8.cols.length && s8.toggle === '요금제 보기' && s8.focus?.sh === 'plan:open', s8);
    w.win.destroy();

    /* ── 3. 결제가 밀렸다: 오늘 할 일에 한 줄(나중에 하기 없음), 내 가게에서 보기는 펼친 카드의 접기에 초점, 카드 바꾸기는 등록 창을 연다 ── */
    fresh(late());
    const l = await enter(), l0 = await idle(l.w), lr = rowOf(l0, 'ops:plan-late');
    check('plan a failed payment is one row to do now', !!lr && lr.title === '카드 결제가 되지 않았습니다' && lr.line === `${md(5)}까지는 지금처럼 쓰실 수 있습니다. 카드를 바꾸면 바로 이어집니다.`, { rows: l0.rows.map(x => [x.id, x.title, x.line]) });
    await press(l.w, C('row:' + (lr?.id || '')));
    const l1 = await look(l.w);
    check('plan the late row cannot be put off', !!btn(l1, '내 가게에서 보기') && !btn(l1, '나중에 하기'), l1.detail);
    await press(l.w, C(btn(l1, '내 가게에서 보기')), 800);
    const l2 = await poll(() => sec(l.w), v => v?.cols.length === 3 && v.focus?.sh === 'plan:fold' && v.inView, { timeout: 6000 });
    check('plan 내 가게에서 보기 opens the card in view with the focus on 접기', (await look(l.w)).prog === 'shop' && l2?.cols.length === 3 && l2.focus?.sh === 'plan:fold' && l2.inView, l2);
    check('plan the late card says until when, blocks changes and keeps the card button', /^카드 결제가 되지 않았습니다\. /.test(l2?.say || '') && l2.top[0] === '요금제: 기본'
      && !!l2.rows.find(x => x.k === 'late' && x.dim) && !l2.cols.some(c => c.act) && !l2.rows.find(x => x.k === 'next') && (l2.rows.find(x => x.k === 'card')?.acts || []).includes('카드 바꾸기'), l2);
    check('plan the late card comes up without moving the frame', l2?.shifted === 0, l2 && { shifted: l2.shifted });
    // 밀린 동안에는 충전 줄도 충전 단추도 서지 않는다
    const buys = await l.w.js(`document.querySelectorAll(${JSON.stringify(SEC + ' [data-sh^="plan:buy:"]')}).length`);
    check('plan the late card has no charge row and no charge button', !!l2 && !l2.rows.find(x => x.k === 'charge') && buys === 0, { rows: l2?.rows.map(x => x.k), buys });
    check('plan money waiting for a check is its own row, and the note beside the title stays the test line', l2?.top.includes('돌려드리는 돈: 3,000원, 확인한 뒤 돌려드립니다.')
      && l2.note === '시험 결제입니다. 실제 돈은 나가지 않습니다.' && l2.rows.find(x => x.k === 'late')?.text === '결제가 밀린 동안에는 요금제를 바꾸거나 충전할 수 없습니다.', l2 && { top: l2.top, note: l2.note });
    await shots(l.w, 'late');
    await press(l.w, SH('plan:card'));
    const l3 = await poll(() => sec(l.w), v => !!v?.ask, { timeout: 4000 });
    check('plan 카드 바꾸기 says the late amount is paid on registering', l3?.ask === '브라우저에 카드 등록 창이 열립니다. 새 카드를 등록하면 밀린 19,900원이 바로 결제됩니다.', l3);
    await press(l.w, SH('plan:confirm'), 800);
    const opened = await poll(async () => srv.opened.slice(), v => v.includes(LINK), { timeout: 6000 });
    check('plan 확인 opens the card window the server gave', opened.includes(LINK) && keys(asked('ticket')[0]) === 'for,op,version' && asked('ticket')[0]?.for === 'card', { opened, sent: asked('ticket') });
    l.w.win.destroy();
    check('plan no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const x of wins) { try { if (!x.win.isDestroyed()) x.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
    ipcMain.removeHandler('orb-qa-plan');
    service.dispose();
  }
};
// 맡기기 점검(solio-hand-browser-qa.cjs)이 같은 창의 요금제 구역을 세울 때 이 서버와 상태를 빌려 쓴다
module.exports.kit = { makeServer, basic, closedFree };
