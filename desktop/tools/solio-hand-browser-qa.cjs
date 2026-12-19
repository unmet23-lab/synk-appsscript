'use strict';
// 「내 가게」의 맡기기 구역과 오늘 목록의 맡기기 줄이 실제 Chromium에서 서고 눌리는 모습(2026-12-19, 3단계 설계 10장).
// orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=hand). 화면 다리는 --orb-qa-hand로 연 창의 orb-face-fixture.cjs가 이리로 보낸다.
// 여기서는 실제 preload.cjs를 격리 문맥에 실어 그 solioHand 거름을 거친 값만 실제 본체(src/solio-hand.cjs)에 넘긴다.
// 화면이 보낸 칸이 거름에 걸리면 실제 앱처럼 VALUE로 돌아오므로, 누른 일이 서버까지 닿는지가 곧 화면과 다리와 본체가 맞는지다.
// 회사 서버만 이 파일이 지어낸 답을 주고(서버와 본체의 칸은 회사 쪽 solio-orders-contract.test.mjs가 본다), 결과물 열기는 적기만 한다.
// 「충전하기」가 같은 화면의 요금제 구역으로 잇는지, 맡기거나 거둔 뒤 두 구역의 크레딧이 같은지도 보려고 요금제 다리(--orb-qa-plan)를 함께 켜고
// 요금제 점검의 지어낸 서버를 빌려 쓴다. 실제로는 한 지갑이라, 맡기기 서버에서 크레딧이 움직이면 요금제 서버의 수도 함께 옮긴다.
// 그래픽을 쓰지 못하는 두 판(nowebgl, nocanvas)에서는 short로 불려 펼치고 묻고 보내는 짧은 길만 본다.
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), crypto = require('node:crypto');
const { C, look, settle } = require('./solio-today-browser-check.cjs').kit;
const planKit = require('./solio-plan-browser-qa.cjs').kit;
const { createSolioHand, ORDERS_URL } = require('../src/solio-hand.cjs');
const { createSolioPlan } = require('../src/solio-plan.cjs');

const SHOP = '#portal-entry [data-room="solio-shop"]', SEC = k => `${SHOP} [data-sec="${k}"]`, SH = (arg, k = 'hand') => `${SEC(k)} [data-sh="${arg}"]`;
const pad = n => String(n).padStart(2, '0');
// 날짜는 점검을 시작할 때 한 번 정한 시각에서 센다(점검 도중 자정을 넘어도 서버 상태의 날과 기대 글이 어긋나지 않게). 화면처럼 한국 날짜로 센다
const T0 = Date.now(), at = days => new Date(T0 + days * 864e5 + 9 * 3600e3);
const ymd = days => { const d = at(days); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
// 화면의 날짜 글(solio-plan-model.mjs dayWords와 같은 꼴, 반년 안의 날이라 해를 붙이지 않는다)
const md = days => { const d = at(days); return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`; };
const plus = (day, n) => { const [y, m, d] = day.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };

const ID = { quote: '1'.repeat(32), made: '2'.repeat(32), late: '3'.repeat(32), closed: '4'.repeat(32) };
const LINK = 'https://drive.google.com/file/d/qa-hand-made/view';
const KINDS = [{ kind: 's15', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' }, { kind: 'photo', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }];
// 화면 다리의 내 가게 정보(orb-face-fixture.cjs canonDoc)에서 옮긴 요청서. 쓸 곳과 피할 것은 비어 있다
const BRIEF = { name: '달빛 공방', line: '손으로 빚은 생활 도자기를 정기 구독으로 보냅니다', field: '생활 도자기', goods: '머그, 접시, 계절 한정 세트', guests: '30대 1인 가구', where: '', mood: '따뜻하고 차분한', avoid: '' };
const quote = (n = 2900, round = 1, until = ymd(6)) => ({ n, days: 10, gets: '15초 세로 영상 한 편', fixes: 2, say: '세로 영상에 맞춰 표지 그림도 함께 드립니다', until, round });
// 회사 서버가 주는 주문 하나의 손님 보기(solio-orders.mjs view와 같은 칸)와 계정의 맡기기 상태
const order = (id, state, more = {}) => ({ id, kind: 's15', state, rev: 1, brief: { ...BRIEF }, asked: ymd(-2), quote: null, offer: null, hold: null, made: null, trouble: null, fixesLeft: 0, end: null, ...more });
const status = (more = {}) => ({ open: true, today: ymd(0), bought: 0, asksLeft: 5, ever: !!more.orders?.length, kinds: KINDS.map(k => ({ ...k })), orders: [], ...more });

/* 지어낸 회사 서버. 실제 서버처럼 그 상태에서 받지 않는 동작은 STATE로, 화면이 본 차례(rev)나 견적 값이 지금 것과 다르면 CHANGED로 돌려보내고,
   받지 않은 답에도 지금 상태를 싣는다. 상태를 물었는데 길이 없는 서버(none)는 404로 답한다.
   gate: 약속을 두면 상태의 답을 그 약속이 풀릴 때까지 미룬다(느린 서버). moved: 충전 크레딧이 움직였을 때 부른다(같은 지갑을 보는 요금제 서버) */
function makeServer() {
  const srv = { state: status(), asked: [], opened: [], auth: new Set(), none: false, gate: null, moved: null };
  const copy = v => JSON.parse(JSON.stringify(v));
  const find = id => srv.state.orders.find(o => o.id === id) || null;
  // 바뀐 주문을 넣고 차례(rev)를 하나 올린다
  const put = (o, more) => { const next = { ...o, ...more, rev: o.rev + 1 }; srv.state = { ...srv.state, orders: srv.state.orders.map(x => (x.id === o.id ? next : x)) }; return next; };
  const ok = o => [200, { version: 1, status: copy(srv.state), ...(o ? { order: copy(o) } : {}) }];
  const no = (code, o, more = {}) => [409, { error: { code, retryable: false }, status: copy(srv.state), ...(o ? { order: copy(o) } : {}), ...more }];
  const gone = () => [404, { error: { code: 'NOT_FOUND', retryable: false } }];
  const end = (how, used, back) => ({ how, used, back, gone: 0, frozen: 0, say: '', at: ymd(0) });
  const purse = n => { srv.state = { ...srv.state, bought: n }; srv.moved?.(n); };
  const CAN = { withdraw: ['asked', 'quoted'], refuse: ['quoted'], take: ['quoted'], confirm: ['made', 'trouble'], trouble: ['made'], reclaim: ['held'] };
  srv.answer = body => {
    srv.asked.push(body);
    if (body.op === 'status') return srv.none ? gone() : ok();
    if (body.op === 'ask') {
      // 같은 요청 번호는 같은 주문이다(답을 잃고 다시 눌러도 한 번만 선다)
      const id = crypto.createHash('sha256').update('qa/' + body.rid).digest('hex').slice(0, 32), had = find(id);
      if (had) return ok(had);
      if (!srv.state.open) return no('CLOSED');
      if (srv.state.orders.some(o => o.kind === body.kind && !o.end)) return no('LIMIT_OPEN');
      const o = order(id, 'asked', { kind: body.kind, brief: { ...body.brief }, asked: ymd(0) });
      srv.state = { ...srv.state, asksLeft: srv.state.asksLeft - 1, ever: true, orders: [o, ...srv.state.orders] };
      return ok(o);
    }
    const o = find(body.id);
    if (!o) return gone();
    if (!(CAN[body.op] || []).includes(o.state)) return no(['done', 'check', 'stopped'].includes(o.state) ? o.state.toUpperCase() : 'STATE', o);
    if (o.rev !== body.rev) return no('CHANGED', o);
    switch (body.op) {
      case 'take':
        if (body.n !== o.offer.n || body.due !== o.offer.due) return no('CHANGED', o);
        if (srv.state.bought < body.n) return no('SHORT', o, { short: body.n - srv.state.bought });
        purse(srv.state.bought - body.n);
        return ok(put(o, { state: 'held', offer: null, hold: { n: body.n, d: 0, due: body.due, reclaim: plus(body.due, 4) } }));
      case 'trouble': return ok(put(o, { state: 'trouble', trouble: { why: body.why, at: ymd(0) }, fixesLeft: o.fixesLeft - (body.why === 'fix' ? 1 : 0) }));
      case 'confirm': return ok(put(o, { state: 'done', end: end('owner', o.hold.n, 0) }));
      case 'reclaim':
        if (o.hold.reclaim > ymd(0)) return no('TOO_EARLY', o);
        purse(srv.state.bought + o.hold.n);
        return ok(put(o, { state: 'stopped', end: end('late', 0, o.hold.n) }));
      case 'withdraw': case 'refuse': return ok(put(o, { state: 'stopped', offer: null, end: end(body.op, 0, 0) }));
      default: return [400, { error: { code: 'INVALID_INPUT', retryable: false } }];
    }
  };
  // SYNK가 그사이 견적을 다시 보냈다. 화면에는 알리지 않는다(사장님이 묻는 글을 보는 사이에 일어난 일)
  srv.requote = (id, n) => { const o = find(id); put(o, { quote: { ...o.quote, n, round: o.quote.round + 1 }, offer: { ...o.offer, n } }); };
  srv.fetcher = async (url, init) => {
    if (url !== ORDERS_URL || init?.method !== 'POST') throw new Error('QA_OUTSIDE ' + url);
    srv.auth.add(String(init.headers?.Authorization || ''));
    const body = JSON.parse(init.body);
    if (srv.gate && body.op === 'status') await srv.gate;
    const [code, data] = srv.answer(body);
    return new Response(JSON.stringify(data), { status: code, headers: { 'content-type': 'application/json' } });
  };
  return srv;
}

/* 실제 preload.cjs를 격리 문맥에 싣고 그 맡기기 다리와 요금제 다리를 돌려준다(solio-plan-browser-qa.cjs의 preloadBridge와 같은 방식).
   다리가 부르는 ipcRenderer.invoke는 routes로 간다. 화면에서 온 값은 JSON으로 preload 문맥의 객체로 옮긴다 */
function preloadBridges(routes) {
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
  const bridge = exposed.synkDesktop, hand = bridge?.solioHand, plan = bridge?.solioPlan;
  if (!hand || ['snapshot', 'act', 'open', 'onChanged'].some(k => typeof hand[k] !== 'function') || typeof plan?.act !== 'function' || typeof plan?.snapshot !== 'function') throw new Error('QA_PRELOAD_BRIDGE');
  return { hand, plan, inside: v => parse(v === undefined ? undefined : JSON.stringify(v)) };
}

// 화면 글(solio-hand-model.mjs HAND_TEXT를 채운 꼴). 점검은 사람이 읽는 글 그대로를 본다
const INTRO = 'SYNK에 일을 맡길 수 있습니다. 요청서는 내 가게 정보로 써 두었습니다.';
const OFFER15 = '15초 세로 영상 한 편, 수정 2번. 보통 2,900크레딧이고 맡긴 날부터 10일 안에 드립니다.';
const OFFERPH = '제품을 든 사진 5장, 수정 2번. 보통 1,000크레딧이고 맡긴 날부터 3일 안에 드립니다.';
const CHANGED = '그사이 내용이 바뀌었습니다. 바뀐 내용을 확인하고 다시 눌러 주세요.';
const READING = '맡긴 일을 읽고 있습니다.';
const QUOTED = `견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 세로 영상에 맞춰 표지 그림도 함께 드립니다. 결과물은 맡긴 날부터 10일 안에 드리고, 오늘 맡기면 ${md(10)}까지입니다.`;
const askTake = n => `충전한 크레딧 ${n}개를 맡아 둡니다. SYNK가 ${md(10)}까지 만들어 드리고, 수정은 2번까지 받습니다. 받으실 것은 15초 세로 영상 한 편입니다. `
  + '맡긴 뒤 거두고 싶으면 문의로 SYNK에 알려 주세요. 받을 날이 사흘 지나도 결과물이 없으면 여기서 바로 거둘 수 있습니다.';
const BRIEF_ROWS = ['brief', 'brief:name', 'brief:line', 'brief:field', 'brief:goods', 'brief:guests', 'brief:where', 'brief:mood', 'brief:avoid'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

module.exports = async function checkSolioHand({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests, short = false }) {
  const { ipcMain, BrowserWindow } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const srv = makeServer(), psrv = planKit.makeServer();
  const tell = channel => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send(channel); };
  const auth = Object.freeze({ signedIn: true, sessionGeneration: 11, account: Object.freeze({ synk_user_id: ACCOUNT }) });
  const makeHand = () => createSolioHand({ getAuthState: () => auth, getAccessToken: async () => 'qa-hand-token', fetcher: srv.fetcher,
    openExternal: async url => { srv.opened.push(String(url)); }, changed: () => tell('orb-qa-hand-changed') });
  const makePlan = () => createSolioPlan({ getAuthState: () => auth, getAccessToken: async () => 'qa-plan-token', fetcher: psrv.fetcher,
    openExternal: async url => { psrv.opened.push(String(url)); }, changed: () => tell('orb-qa-plan-changed') });
  let hand = makeHand(), plan = makePlan();
  // main.cjs의 처리기와 같은 길(synk:solio-hand-snapshot, -act, -open과 요금제의 셋)
  const pre = preloadBridges({
    'synk:solio-hand-snapshot': fresh => hand.snapshot({ fresh: fresh === true }),
    'synk:solio-hand-act': input => hand.act(input),
    'synk:solio-hand-open': input => hand.open(input),
    'synk:solio-plan-snapshot': fresh => plan.snapshot({ fresh: fresh === true }),
    'synk:solio-plan-act': input => plan.act(input),
    'synk:solio-plan-terms': () => plan.terms(),
  });
  // 화면이 건넨 값을 가공하지 않고 실제 preload의 거름에 그대로 넘긴다
  ipcMain.handle('orb-qa-hand', (_e, what, input) => (what === 'act' ? pre.hand.act(pre.inside(input)) : what === 'open' ? pre.hand.open(pre.inside(input)) : pre.hand.snapshot(pre.inside(input))));
  ipcMain.handle('orb-qa-plan', (_e, what, input) => (what === 'act' ? pre.plan.act(pre.inside(input)) : what === 'terms' ? pre.plan.terms() : pre.plan.snapshot(pre.inside(input))));
  // 장면마다 본체를 새로 세운다(앞 장면의 상태와 요청 번호를 잇지 않는다). 요금제는 따로 주지 않으면 기본으로 결제 중이고 충전 크레딧이 맡기기와 같은 판이다
  const fresh = (state, { none = false, planState = planWith(state.bought) } = {}) => {
    hand.dispose(); plan.dispose();
    srv.state = state; srv.none = none; srv.gate = null; srv.asked = []; srv.opened = []; psrv.state = planState;
    hand = makeHand(); plan = makePlan();
  };
  // 요금제 구역의 크레딧도 맡기기의 충전 크레딧과 같은 수로 맞춘다(이번 달 크레딧 100개에 충전 n개)
  const planWith = n => { const b = planKit.basic(); return planKit.basic({ credits: { ...b.credits, left: 100 + n, bought: n ? [{ ...b.credits.bought[0], n, left: n, back: n * 100 }] : [] } }); };
  srv.moved = n => { psrv.state = planWith(n); };
  // 요금제 구역의 크레딧 줄에 적힌 남은 수
  const leftOf = v => (v?.top.find(x => x.startsWith('크레딧: ')) || '').match(/^크레딧: ([\d,]+)개 남았습니다\./)?.[1] || '';

  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return');
    await wait(pause);
    return true;
  };
  // 띄우지 않은 점검 창은 그림을 그릴 때만 굴림이 움직인다. 실제 창처럼 그림 한 장을 그리게 한다
  const frame = async w => { w.win.webContents.invalidate(); await w.win.webContents.capturePage(undefined, { stayHidden: true, stayAwake: true }).catch(() => {}); };
  const roomOf = k => `const s=document.querySelector(${JSON.stringify(SEC(k))});let p=s;while(p&&!(p.scrollHeight>p.clientHeight+2&&/auto|scroll/.test(getComputedStyle(p).overflowY)))p=p.parentElement;`;
  // 방이 멈출 때까지 0.1초마다 그림을 그리게 하며 방의 자리를 적는다(solio-plan-browser-qa.cjs의 glide와 같다)
  const glide = async (w, k) => {
    const t0 = Date.now(), ys = [];
    let same = 0;
    while (Date.now() - t0 < 6000) {
      await wait(100);
      await frame(w);
      const y = await w.js(`(()=>{${roomOf(k)}return p?Math.round(p.scrollTop):-1;})()`);
      if (y !== ys.at(-1)) { ys.push(y); same = 0; } else if (++same >= 3 && Date.now() - t0 >= 1000) break;
    }
    return ys;
  };
  const btn = (v, text) => v.detail?.btns.find(b => b.text === text)?.id || '';
  const rowOf = (v, id) => v.rows.find(r => r.id === id);
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  // 구역 하나를 읽는다: 접힌 줄, 말, 여닫는 단추, 요금제의 세 칸 수, 펼친 카드의 작은 줄(단추의 글, 누름 길, 글 단추인지, 테두리, 바탕),
  // 묻는 글과 그 단추, 실패 글, 지금 초점, 보이는 자리, 묻는 글과 실패 글이 방 안에 다 보이는지, 왼쪽 차례에서 굵은 줄, 방을 감싼 틀이 밀린 만큼
  const sec = (w, k = 'hand') => w.js(`(()=>{${roomOf(k)}if(!s)return null;const t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim(),a=document.activeElement;
    const box=(p||document.documentElement).getBoundingClientRect(),r=s.getBoundingClientRect();
    const vis=n=>{if(!n)return false;const q=n.getBoundingClientRect();return q.height>0&&q.top>=box.top-1&&q.bottom<=box.bottom+1;};
    const b=n=>{const c=getComputedStyle(n);return {text:t(n),sh:n.dataset.sh||'',lnk:n.classList.contains('sh-lnk'),bw:c.borderTopWidth,bg:c.backgroundColor,off:n.disabled||n.getAttribute('aria-disabled')==='true'};};
    return {top:[...s.querySelectorAll(':scope>.sh-dl>div')].map(d=>t(d.querySelector('dt'))+': '+t(d.querySelector('dd'))),say:t(s.querySelector(':scope>.sh-none')),note:t(s.querySelector('.sh-h small')),
      toggle:t(s.querySelector('.sh-top [data-sh]')),cols:s.querySelectorAll('.sh-plan-col').length,
      rows:[...s.querySelectorAll('.sh-plan-rows>div')].map(d=>({k:d.dataset.row,label:t(d.querySelector('dt')),dim:d.classList.contains('dim'),text:t(d.querySelector('.sh-plan-text')),acts:[...d.querySelectorAll('button')].map(b)})),
      ask:t(s.querySelector('.sh-plan-q')),askActs:[...s.querySelectorAll('.sh-plan-ask button')].map(b),busy:!!s.querySelector('[aria-busy="true"]'),fail:t(s.querySelector('.sh-said.fail')),
      focus:a&&s.contains(a)?{sh:a.dataset.sh||'',id:a.id||'',fail:a.classList.contains('fail')}:null,inView:r.top>=box.top-2&&r.top<box.bottom-40,
      seen:{ask:vis(s.querySelector('.sh-plan-q')),fail:vis(s.querySelector('.sh-said.fail')),end:vis(s.querySelector('.sh-plan-rows>[data-row^="end:"]'))},nav:document.querySelector('#portal-entry [data-sh-nav][aria-current="true"]')?.dataset.shNav||'',
      shifted:(()=>{let n=document.scrollingElement?.scrollTop||0,q=p?.parentElement;while(q){n+=q.scrollTop;q=q.parentElement;}return Math.round(n);})()};})()`);
  const row = (v, k) => v?.rows?.find(x => x.k === k) || null;
  const acts = (v, k) => (row(v, k)?.acts || []).map(x => x.text).join(',');
  // 세 크기와 밝은 판으로 찍는다. 구역의 머리를 방의 위쪽에 올린다. 왼쪽 차례가 보이는 폭에서는 사람이 하듯 그 차례를 누르고,
  // 차례가 없는 좁은 폭에서는 방만 내린다(scrollIntoView는 바깥 창까지 민다). show: 머리를 올린 뒤 방 안에 보이게 내릴 칸
  async function shots(w, name, { k = 'hand', show = '' } = {}) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    for (const [W, H] of [[1440, 940], [960, 800], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      const byNav = await w.js(`(()=>{const b=document.querySelector('#portal-entry [data-sh-nav="${k}"]');if(!b||!b.getClientRects().length)return false;b.click();return true;})()`);
      if (!byNav) await w.js(`(()=>{${roomOf(k)}if(p&&s)p.scrollTop+=s.getBoundingClientRect().top-p.getBoundingClientRect().top-24;return true;})()`);
      if (byNav) await glide(w, k); else await wait(300);
      if (show) {
        await w.js(`(()=>{${roomOf(k)}const f=s&&s.querySelector(${JSON.stringify(show)});if(!p||!f)return false;const d=f.getBoundingClientRect().bottom-p.getBoundingClientRect().bottom+16;if(d>0)p.scrollTop+=d;return true;})()`);
        await wait(300);
      }
      await capture(w, `hand-${name}-${W}`);
      await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `hand-${name}-${W}-light`); await theme(w, was); await wait(200);
    }
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const idle = w => poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 500 });
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: ymd(0), month: ymd(0).slice(0, 7), source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, message: '' } };
  const wins = [];
  // partition: 같은 이름으로 다시 열면 앞 창의 저장 자료를 잇는다(keep이면 오늘 목록의 장부를 새로 쓰지 않는다)
  async function enter({ partition = undefined, keep = false } = {}) {
    const w = await open({ width: 1440, height: 940, plan: true, hand: true, partition });
    wins.push(w);
    const later = new Date(Date.now() + 3 * 3600e3), t = Date.now();
    if (!keep) await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    if (!keep) await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: pad(later.getHours()) + ':00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5 }, book: {} }))});return true;})()`);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    return { w, ok: a.ok };
  }
  // 「내 가게」로 옮겨 맡기기 구역이 ready를 채울 때까지 기다린다(본체가 서버에 묻고 내 가게 정보를 읽은 뒤에 선다)
  const toShop = async (w, ready = v => !!v, timeout = 6000) => { await w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="setup"]').click()`); return poll(() => sec(w), ready, { timeout }); };
  // 오늘 할 일의 맡기기 줄. 본체가 서버에 물은 뒤에 선다
  const nowRow = (w, id) => poll(() => look(w), v => !!rowOf(v, id), { timeout: 8000, every: 150 });
  // 이번 주 칸을 펼치고 그 줄이 설 때까지 기다린다
  const weekRow = (w, id) => poll(async () => { const v = await look(w); if (v.week && !v.week.open) { await press(w, C('week')); return look(w); } return v; }, v => !!rowOf(v, id), { timeout: 8000, every: 200 });
  // 오늘 목록의 줄에서 「내 가게에서 보기」를 눌러 맡기기 카드가 펼쳐질 때까지(ready) 기다린다
  async function fromRow(w, id, ready) {
    await press(w, C('row:' + id));
    const v = await look(w);
    const pair = !!btn(v, '내 가게에서 보기') && !!btn(v, '나중에 하기');
    await press(w, C(btn(v, '내 가게에서 보기')), 800);
    return { pair, detail: v.detail, card: await poll(() => sec(w), x => !!x && x.focus?.sh === 'hand:fold' && x.inView && ready(x), { timeout: 6000 }) };
  }
  const asked = op => srv.asked.filter(b => b.op === op);
  const keys = b => Object.keys(b || {}).sort().join(',');

  try {
    if (short) {
      // 맡기기 구역은 구의 그림 방식과 상관없이 같은 화면이다. 그래픽이 없는 판에서도 서고 펼쳐지고, 묻고 취소하고 보낸다
      fresh(status({ bought: 1200 }));
      const s = await enter(); await idle(s.w);
      const s0 = await toShop(s.w, v => v?.top.length === 2 && v.say === INTRO);
      await press(s.w, SH('hand:open'));
      const s1 = await poll(() => sec(s.w), v => v?.rows.length === 11 && !v.busy && acts(v, 's15') === '견적 받기', { timeout: 6000 });
      await press(s.w, SH('hand:ask:s15'));
      const s2 = await poll(() => sec(s.w), v => !!v?.ask, { timeout: 4000 });
      await press(s.w, SH('hand:cancel'));
      const s3 = await poll(() => sec(s.w), v => !!v && !v.ask, { timeout: 4000 }), none = asked('ask').length;
      await press(s.w, SH('hand:ask:s15'));
      await poll(() => sec(s.w), v => !!v?.ask, { timeout: 4000 });
      await press(s.w, SH('hand:confirm'), 700);
      const s4 = await poll(() => sec(s.w), v => acts(v, 's15') === '의뢰 거두기', { timeout: 6000 });
      check('hand the section stands, opens, asks, cancels and sends without the drawn orb', s.ok && s0?.toggle === '맡기기 보기' && s1?.rows.length === 11 && s2?.focus?.id === 'orb-shop-hand-ask'
        && !s3?.ask && none === 0 && asked('ask').length === 1 && acts(s4, 's15') === '의뢰 거두기' && !s4.fail, { ok: s.ok, s0, s1: s1?.rows.length, ask: s2?.ask, none, sent: asked('ask').length, s4 });
      await capture(s.w, 'hand-short-1440');
      s.w.win.destroy();
      check('hand no console error and no outside request during the short flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
      return;
    }
    /* ── 1. 맡긴 일이 없고 판매가 열려 있다: 이번 주에 권하는 줄 하나, 접힌 구역, 펼친 구역, 묻기와 취소, 확인하면 의뢰 하나 ── */
    const SAME = 'orb-qa-hand-offer-' + Date.now();
    fresh(status({ bought: 1200 }));
    const e = await enter({ partition: SAME }); await idle(e.w);
    const e0 = await weekRow(e.w, 'ops:hand-offer'), er = rowOf(e0, 'ops:hand-offer');
    check('hand one row this week offers 맡기기 when there are bought credits and nothing was handed', e.ok && !!er && er.title === '충전한 크레딧으로 SYNK에 일을 맡길 수 있습니다' && er.line === '요청서는 써 두었습니다.'
      && e0.rows.filter(r => r.id.startsWith('ops:hand-')).length === 1, { ok: e.ok, rows: e0.rows.map(r => [r.id, r.title, r.line]) });
    // 권하는 줄은 한 번뿐이다. 「나중에 하기」로 넘기면 본체가 상태를 다시 읽어도 서지 않는다(창을 새로 열었을 때는 이 장면의 끝에서 본다)
    await press(e.w, C('row:ops:hand-offer'));
    const o0 = await look(e.w);
    await press(e.w, C(btn(o0, '나중에 하기')), 900);
    const o1 = await poll(() => look(e.w), v => !rowOf(v, 'ops:hand-offer'), { timeout: 5000 }), st1 = asked('status').length;
    tell('orb-qa-hand-changed');
    await wait(1500);
    const o2 = await look(e.w);
    check('hand 나중에 하기 puts the offer away and it does not stand again after the next read', !!btn(o0, '내 가게에서 보기') && !!btn(o0, '나중에 하기') && !rowOf(o1, 'ops:hand-offer') && !rowOf(o2, 'ops:hand-offer')
      && asked('ask').length === 0, { detail: o0.detail?.btns, after: o1.rows.map(r => r.id), again: o2.rows.map(r => r.id), read: [st1, asked('status').length] });
    const f0 = await toShop(e.w, v => v?.top.length === 2 && v.say === INTRO);
    check('hand the folded section says the two kinds with the usual credits and days', f0?.top.join(' | ') === `15초 광고: ${OFFER15} | 제품 사진: ${OFFERPH}` && f0.say === INTRO && f0.toggle === '맡기기 보기' && !f0.rows.length, f0);
    await shots(e.w, 'empty-folded');
    // 펼치는 동안 서버의 답이 늦으면 앞서 받은 내용과 단추를 그 자리에 두되 단추가 쉬고, 그때 눌러도 묻거나 보내지 않는다
    const st0 = asked('status').length;
    let letGo = () => {};
    srv.gate = new Promise(r => { letGo = r; });
    await press(e.w, SH('hand:open'));
    const g0 = await poll(() => sec(e.w), v => v?.rows.length === 11 && v.busy, { timeout: 3000, hold: 100 });
    await press(e.w, SH('hand:ask:s15'), 300);
    const g1 = await sec(e.w);
    for (const [W, H] of [[1440, 940], [390, 844]]) { e.w.win.setContentSize(W, H); await wait(350); await settle(e.w); await capture(e.w, `hand-empty-opening-${W}`); }
    e.w.win.setContentSize(1440, 940); await wait(350); await settle(e.w);
    srv.gate = null; letGo();
    check('hand while the server is slow the opened buttons rest in place, say it is reading, and a press does nothing', g0?.busy === true && g0.note === READING && row(g0, 's15')?.acts.length === 1 && row(g0, 's15').acts[0].off
      && g0.rows.flatMap(x => x.acts).every(x => x.off) && !g1?.ask && !g1?.fail && asked('ask').length === 0, { busy: g0?.busy, note: g0?.note, s15: row(g0, 's15'), after: g1 && { ask: g1.ask, fail: g1.fail } });
    const f1 = await poll(() => sec(e.w), v => v?.rows.length === 11 && !v.busy && acts(v, 's15') === '견적 받기', { timeout: 6000 });
    check('hand the buttons wake and the reading line leaves when the answer comes', !!f1 && !f1.busy && !f1.note && f1.rows.flatMap(x => x.acts).every(x => !x.off), f1 && { busy: f1.busy, note: f1.note });
    await press(e.w, SH('hand:fold')); await press(e.w, SH('hand:open'));
    await poll(() => sec(e.w), v => v?.rows.length === 11 && !v.busy && v.focus?.sh === 'hand:fold', { timeout: 6000 });
    // 펼칠 때는 본체가 들고 있는 상태 말고 서버에 새로 묻는다
    check('hand 맡기기 보기 asks the server again', asked('status').length > st0, { before: st0, after: asked('status').length });
    const fixes = (f1?.rows || []).filter(x => x.k.startsWith('brief:'));
    check('hand 맡기기 보기 opens the two kinds and the brief copied from the shop info', f1?.rows.map(x => x.k).join(',') === ['s15', 'photo', ...BRIEF_ROWS].join(',')
      && row(f1, 's15').text === `PULSE 모델이 나오는 15초 광고. ${OFFER15}` && acts(f1, 'photo') === '견적 받기' && row(f1, 'photo').text === `PULSE 모델이 ${OFFERPH}`
      && row(f1, 'brief').text === '내 가게 정보에서 옮겼습니다. 고칠 것이 있으면 그 칸을 고쳐 주세요.' && !row(f1, 'brief').acts.length
      && row(f1, 'brief:name').label === '가게 이름' && row(f1, 'brief:name').text === '달빛 공방' && row(f1, 'brief:goods').text === '머그, 접시, 계절 한정 세트'
      && row(f1, 'brief:where').text === '아직 적지 않았습니다.' && row(f1, 'brief:where').dim && f1.toggle === '접기', f1);
    // 요청서의 칸마다 「고치기」는 테두리도 바탕도 없는 글 단추이고, 견적 받기는 1px 테두리의 단추다
    const ask15 = row(f1, 's15')?.acts[0];
    check('hand every brief line has a small 고치기 text button, and 견적 받기 is a hairline button', fixes.length === 8
      && fixes.every(x => x.acts.length === 1 && x.acts[0].text === '고치기' && x.acts[0].lnk && x.acts[0].bw === '0px' && x.acts[0].bg === 'rgba(0, 0, 0, 0)')
      && row(f1, 'brief:name').acts[0].sh === 'hand:field:identity.brandName' && row(f1, 'brief:avoid').acts[0].sh === 'hand:field:taste.avoidStyle'
      && !!ask15 && !ask15.lnk && ask15.bw === '1px' && ask15.sh === 'hand:ask:s15', { fixes: fixes.map(x => [x.k, x.acts]), ask15 });
    await shots(e.w, 'empty-open');
    await press(e.w, SH('hand:ask:s15'));
    const f2 = await poll(() => sec(e.w), v => !!v?.ask, { timeout: 4000 });
    check('hand 견적 받기 first asks, and the question takes the focus', f2?.ask === '내 가게 정보로 쓴 요청서를 SYNK에 보내고 PULSE 모델이 나오는 15초 광고 견적을 받습니다. 크레딧은 맡길 때만 씁니다.'
      && f2.focus?.id === 'orb-shop-hand-ask' && f2.askActs.map(x => x.text).join(',') === '확인,취소' && !f2.rows.length && asked('ask').length === 0, f2);
    check('hand the question stands inside the room without moving the frame', f2?.seen?.ask === true && f2.shifted === 0, f2 && { seen: f2.seen, shifted: f2.shifted });
    await shots(e.w, 'empty-ask');
    await press(e.w, SH('hand:cancel'));
    const f3 = await poll(() => sec(e.w), v => !!v && !v.ask && v.focus?.sh === 'hand:ask:s15', { timeout: 4000 });
    check('hand 취소 sends nothing and puts the focus back on 견적 받기', !!f3 && !f3.ask && f3.focus?.sh === 'hand:ask:s15' && asked('ask').length === 0, f3);
    await press(e.w, SH('hand:ask:s15'));
    await poll(() => sec(e.w), v => !!v?.ask, { timeout: 4000 });
    await press(e.w, SH('hand:confirm'), 700);
    const f4 = await poll(() => sec(e.w), v => acts(v, 's15') === '의뢰 거두기', { timeout: 6000 });
    const sentAsk = asked('ask');
    check('hand 확인 sends one ask through the real bridge with the eight brief lines', sentAsk.length === 1 && keys(sentAsk[0]) === 'brief,kind,op,rid' && sentAsk[0].kind === 's15'
      && Object.keys(sentAsk[0].brief || {}).join(',') === 'name,line,field,goods,guests,where,mood,avoid' && Object.entries(BRIEF).every(([k, v]) => sentAsk[0].brief[k] === v)
      && UUID.test(sentAsk[0].rid || '') && srv.auth.has('Bearer qa-hand-token') && srv.auth.size === 1, { sent: sentAsk, auth: [...srv.auth].map(a => a.slice(0, 12)) });
    check('hand the sent ask stands with 의뢰 거두기 and the other kind can still be asked', row(f4, 's15')?.text === 'SYNK에 보냈습니다. 보통 하루 안에 견적이 옵니다.' && acts(f4, 's15') === '의뢰 거두기'
      && acts(f4, 'photo') === '견적 받기' && !f4.ask && !f4.fail, f4);
    await shots(e.w, 'empty-asked');
    e.w.win.destroy();
    // 앱을 껐다 켰다: 서버가 아직 맡긴 적이 없다고 해도, 넘겨 둔 권유는 다시 서지 않는다
    fresh(status({ bought: 1200 }));
    const a = await enter({ partition: SAME, keep: true }); await idle(a.w);
    await poll(async () => asked('status').length, n => n > 0, { timeout: 8000, hold: 1200 });
    let a0 = await look(a.w);
    if (a0.week && !a0.week.open) { await press(a.w, C('week')); a0 = await look(a.w); }
    check('hand the put away offer stays away after the app is opened again', a.ok && asked('status').length > 0 && !rowOf(a0, 'ops:hand-offer'), { ok: a.ok, rows: a0.rows.map(r => r.id), read: asked('status').length });
    a.w.win.destroy();

    /* ── 2. 견적이 왔다: 오늘 할 일에 한 줄, 내 가게에서 보기로 펼친 카드, 모자라면 충전으로 잇고, 넉넉하면 맡기기, 묻는 사이 바뀐 견적은 새 값으로 다시 묻기 ── */
    const Q = ID.quote;
    fresh(status({ bought: 500, orders: [order(Q, 'quoted', { quote: quote(), offer: { n: 2900, d: 0, due: ymd(10) }, fixesLeft: 2 })] }), { planState: planWith(500) });
    const q = await enter(); await idle(q.w);
    const q0 = await nowRow(q.w, 'ops:hand-quote-' + Q), qr = rowOf(q0, 'ops:hand-quote-' + Q);
    check('hand a quote is one row to do now', !!qr && qr.title === 'SYNK 견적이 왔습니다' && qr.line === `PULSE 모델이 나오는 15초 광고, 2,900크레딧. ${md(6)}까지 맡길 수 있습니다.`, { rows: q0.rows.map(x => [x.id, x.title, x.line]) });
    const q1 = await fromRow(q.w, 'ops:hand-quote-' + Q, v => !!acts(v, 's15'));
    check('hand the quote row opens the shop or waits for later', q1.pair, q1.detail);
    const q2 = q1.card;
    check('hand 내 가게에서 보기 opens the card in view with the focus on 접기 and the frame does not move', (await look(q.w)).prog === 'shop' && !!q2 && q2.focus?.sh === 'hand:fold' && q2.inView && q2.shifted === 0, q2);
    check('hand a short quote says what it takes, how many are short and until when, and offers to charge', row(q2, 's15')?.text
      === `${QUOTED} 맡기려면 충전한 크레딧 2,900개가 필요합니다. 지금 충전한 크레딧은 500개라 2,400개 모자랍니다. ${md(6)}까지 맡길 수 있습니다.` && acts(q2, 's15') === '충전하기,견적 거절', q2);
    await shots(q.w, 'quote-short');
    await press(q.w, SH('hand:charge'), 700);
    const p0 = await poll(() => sec(q.w, 'plan'), v => v?.cols === 3 && v.focus?.sh === 'plan:fold' && v.inView, { timeout: 6000 });
    check('hand 충전하기 opens the plan card in view with the focus on its 접기 and sends nothing', !!p0 && p0.cols === 3 && p0.focus?.sh === 'plan:fold' && p0.inView && p0.shifted === 0 && leftOf(p0) === '600' && !asked('take').length, p0);
    await shots(q.w, 'charge', { k: 'plan' });
    // 충전을 마쳤다: 요금제 본체가 바뀌었다고 알리면 맡기기 구역도 서버에 새로 묻고 「N크레딧으로 맡기기」가 선다
    srv.state = { ...srv.state, bought: 5000 }; psrv.state = planWith(5000);
    tell('orb-qa-plan-changed');
    const q3 = await poll(() => sec(q.w), v => acts(v, 's15') === '2,900크레딧으로 맡기기,견적 거절', { timeout: 6000 });
    check('hand after a charge the card reads again and offers to hand it over with the credits', row(q3, 's15')?.text
      === `${QUOTED} 맡기면 충전한 크레딧 5,000개 가운데 2,900개를 맡아 둡니다. ${md(6)}까지 맡길 수 있습니다.` && acts(q3, 's15') === '2,900크레딧으로 맡기기,견적 거절', q3);
    await shots(q.w, 'quote');
    await press(q.w, SH('hand:take:' + Q));
    const q4 = await poll(() => sec(q.w), v => !!v?.ask, { timeout: 4000 });
    check('hand N크레딧으로 맡기기 first asks with the credits, the day and the fixes, and sends nothing yet', q4?.ask === askTake('2,900') && q4.focus?.id === 'orb-shop-hand-ask'
      && q4.askActs.map(x => x.text).join(',') === '확인,취소' && !asked('take').length, q4);
    await shots(q.w, 'take-ask');
    // 묻는 사이 SYNK가 견적을 다시 보냈다(화면은 아직 모른다). 확인은 본 값 그대로 가고, 서버가 바뀌었다며 새 견적을 주면 새 값으로 다시 묻는다
    srv.requote(Q, 3200);
    await press(q.w, SH('hand:confirm'), 700);
    const q5 = await poll(() => sec(q.w), v => v?.ask === askTake('3,200') && !v.busy, { timeout: 6000 });
    const t1 = asked('take');
    check('hand 확인 sends one take with the credits and the day the server showed', t1.length === 1 && keys(t1[0]) === 'due,id,n,op,rev,rid' && t1[0].id === Q && t1[0].n === 2900
      && t1[0].due === ymd(10) && t1[0].rev === 1 && UUID.test(t1[0].rid || ''), { sent: t1 });
    check('hand when the server says the quote changed the card asks again with the new credits', q5?.ask === askTake('3,200') && q5.fail === CHANGED && q5.focus?.id === 'orb-shop-hand-ask'
      && asked('take').length === 1, q5);
    await shots(q.w, 'take-changed');
    await press(q.w, SH('hand:confirm'), 700);
    const q6 = await poll(() => sec(q.w), v => row(v, 's15')?.text === `SYNK가 만드는 중입니다. ${md(10)}까지 드립니다.`, { timeout: 6000 });
    const t2 = asked('take');
    check('hand the second 확인 hands it over at the new quote and it is being made', t2.length === 2 && t2[1].n === 3200 && t2[1].due === ymd(10) && t2[1].rev === 2
      && !!q6 && !acts(q6, 's15') && !q6.ask && !q6.fail, { q6, sent: t2 });
    // 같은 지갑이라 맡긴 뒤에는 바로 위 요금제 구역의 크레딧도 줄어든 수로 선다(5,000에서 3,200을 맡기고 이번 달 100개가 남는다)
    const p1 = await poll(() => sec(q.w, 'plan'), v => leftOf(v) === '1,900', { timeout: 6000 });
    check('hand after handing it over the plan section above shows the same wallet', leftOf(p1) === '1,900', { top: p1?.top });
    await shots(q.w, 'held');
    q.w.win.destroy();

    /* ── 3. 결과물이 왔다: 오늘 할 일에 한 줄, 결과물 열기는 서버가 준 주소만, 문제 알리기의 세 고르기, 확인했습니다, 끝난 일 ── */
    const M = ID.made;
    fresh(status({ bought: 2100, orders: [order(M, 'made', { asked: ymd(-8), quote: quote(2900, 1, ymd(-2)), hold: { n: 2900, d: 0, due: ymd(2), reclaim: ymd(6) },
      made: { link: LINK, say: '세로 영상 한 편과 표지 그림 한 장입니다', at: ymd(0), auto: ymd(7), round: 1 }, fixesLeft: 2 })] }));
    const m = await enter(); await idle(m.w);
    const m0 = await nowRow(m.w, 'ops:hand-made-' + M), mr = rowOf(m0, 'ops:hand-made-' + M);
    check('hand a delivered result is one row to do now', !!mr && mr.title === '맡긴 일의 결과물이 왔습니다' && mr.line === `PULSE 모델이 나오는 15초 광고. 따로 누르지 않으면 ${md(7)}에 확인한 것으로 봅니다.`,
      { rows: m0.rows.map(x => [x.id, x.title, x.line]) });
    const m1 = await fromRow(m.w, 'ops:hand-made-' + M, v => !!acts(v, 's15'));
    const m2 = m1.card;
    check('hand the result card says when it counts as checked and offers open, check and trouble', m1.pair && row(m2, 's15')?.text
      === `결과물이 왔습니다. 따로 누르지 않으면 ${md(7)}에 확인한 것으로 봅니다. 세로 영상 한 편과 표지 그림 한 장입니다.` && acts(m2, 's15') === '결과물 열기,확인했습니다,문제 알리기' && m2.shifted === 0, { m2, detail: m1.detail });
    await shots(m.w, 'made');
    const before = srv.asked.length;
    await press(m.w, SH('hand:link:' + M), 600);
    const opened = await poll(async () => srv.opened.slice(), v => v.length > 0, { timeout: 4000 });
    check('hand 결과물 열기 opens only the address the server gave and changes nothing', opened.length === 1 && opened[0] === LINK && srv.asked.slice(before).every(b => b.op === 'status'),
      { opened, sent: srv.asked.slice(before).map(b => b.op) });
    await press(m.w, SH('hand:trouble:' + M));
    const m3 = await poll(() => sec(m.w), v => !!v?.ask, { timeout: 4000 });
    check('hand 문제 알리기 asks which problem with three picks and 취소, and sends nothing yet', m3?.ask === '15초 광고에 어떤 문제가 있는지 골라 주세요. 알리면 자동 확인이 멈추고, SYNK가 다시 넘기거나 크레딧을 돌려드립니다.'
      && m3.askActs.map(x => x.text).join(',') === '약속과 달라요,파일이 열리지 않아요,고칠 곳이 있어요,취소' && m3.focus?.id === 'orb-shop-hand-ask' && !asked('trouble').length, m3);
    await shots(m.w, 'trouble-ask');
    await press(m.w, SH('hand:pick:open'), 700);
    const m4 = await poll(() => sec(m.w), v => row(v, 's15')?.text === '파일이 열리지 않는다고 알렸습니다. SYNK가 살펴보고 다시 넘기거나 크레딧을 돌려드립니다.', { timeout: 6000 });
    const tr = asked('trouble');
    check('hand a pick sends one trouble with that reason and the card says it was told', tr.length === 1 && keys(tr[0]) === 'id,op,rev,rid,why' && tr[0].id === M && tr[0].why === 'open' && tr[0].rev === 1
      && !!m4 && acts(m4, 's15') === '결과물 열기,확인했습니다' && !m4.ask, { m4, sent: tr });
    await press(m.w, SH('hand:done:' + M));
    const m5 = await poll(() => sec(m.w), v => !!v?.ask, { timeout: 4000 });
    check('hand 확인했습니다 first asks that the held credits go to SYNK', m5?.ask === '15초 광고의 결과물을 확인했다고 SYNK에 알립니다. 맡아 둔 크레딧 2,900개가 SYNK로 넘어가고 이 일은 끝납니다.'
      && m5.focus?.id === 'orb-shop-hand-ask' && m5.askActs.map(x => x.text).join(',') === '확인,취소' && !asked('confirm').length, m5);
    await shots(m.w, 'done-ask');
    await press(m.w, SH('hand:confirm'), 700);
    const m6 = await poll(() => sec(m.w), v => !!row(v, 'end:' + M), { timeout: 6000 });
    const cf = asked('confirm'), ended = row(m6, 'end:' + M);
    // 끝난 일은 다시 보낼 수 있게 된 종류 바로 아래, 요청서 칸들 위에 서서 누른 자리에서 바로 보인다
    const ks = (m6?.rows || []).map(x => x.k);
    check('hand 확인 sends one confirm and the card shows the finished work right under the kinds', cf.length === 1 && keys(cf[0]) === 'id,op,rev,rid' && cf[0].id === M && cf[0].rev === 2
      && ended?.text === '15초 광고, 확인하고 마쳤습니다.' && ended.label === md(0) && ended.dim && acts(m6, 's15') === '견적 받기'
      && ks.indexOf('end:' + M) > ks.indexOf('photo') && ks.indexOf('end:' + M) < ks.indexOf('brief') && m6.seen.end === true, { m6, sent: cf });
    await shots(m.w, 'done');
    m.w.win.destroy();

    /* ── 4. 받을 날이 지나 사흘이 넘었다: 오늘 할 일에 한 줄, 맡긴 크레딧 거두기와 묻는 글, 확인하면 모두 돌아온다 ── */
    const L = ID.late;
    fresh(status({ orders: [order(L, 'held', { asked: ymd(-16), quote: quote(2900, 1, ymd(-10)), hold: { n: 2900, d: 0, due: ymd(-4), reclaim: ymd(0) }, fixesLeft: 2 })] }));
    const l = await enter(); await idle(l.w);
    const l0 = await nowRow(l.w, 'ops:hand-late-' + L), lr = rowOf(l0, 'ops:hand-late-' + L);
    check('hand a late order is one row to do now that says the credits can be taken back', !!lr && lr.title === '받을 날이 지났습니다' && lr.line === 'PULSE 모델이 나오는 15초 광고. 맡긴 크레딧 2,900개를 거둘 수 있습니다.',
      { rows: l0.rows.map(x => [x.id, x.title, x.line]) });
    const l1 = await fromRow(l.w, 'ops:hand-late-' + L, v => !!acts(v, 's15'));
    check('hand the late card says the day passed and offers to take the credits back', l1.pair && row(l1.card, 's15')?.text === '받을 날이 지났습니다. 맡긴 크레딧 2,900개를 거둘 수 있습니다.'
      && acts(l1.card, 's15') === '맡긴 크레딧 거두기' && l1.card.shifted === 0, { card: l1.card, detail: l1.detail });
    await shots(l.w, 'late');
    await press(l.w, SH('hand:reclaim:' + L));
    const l2 = await poll(() => sec(l.w), v => !!v?.ask, { timeout: 4000 });
    check('hand 맡긴 크레딧 거두기 first asks, and sends nothing yet', l2?.ask === '15초 광고에 맡긴 크레딧 2,900개를 거둡니다. 크레딧은 돌아오고 이 일은 닫힙니다.' && l2.focus?.id === 'orb-shop-hand-ask'
      && !asked('reclaim').length, l2);
    await shots(l.w, 'reclaim-ask');
    await press(l.w, SH('hand:confirm'), 700);
    const l3 = await poll(() => sec(l.w), v => !!row(v, 'end:' + L), { timeout: 6000 });
    const rc = asked('reclaim');
    check('hand 확인 sends one reclaim and the card says every credit came back', rc.length === 1 && keys(rc[0]) === 'id,op,rev,rid' && rc[0].id === L && rc[0].rev === 1
      && row(l3, 'end:' + L)?.text === '15초 광고, 맡긴 크레딧 2,900개를 모두 돌려드렸습니다.' && !row(l3, 's15')?.acts.some(x => x.sh.startsWith('hand:reclaim:')) && l3.seen.end === true, { l3, sent: rc });
    const p2 = await poll(() => sec(l.w, 'plan'), v => leftOf(v) === '3,000', { timeout: 6000 });
    check('hand the taken back credits stand in the plan section too', leftOf(p2) === '3,000', { top: p2?.top });
    await shots(l.w, 'reclaimed');
    l.w.win.destroy();

    /* ── 5. 서버에 맡기기 길이 아직 없거나(NONE) 판매가 닫혔다: 구역도 줄도 서지 않는다. 닫힌 채 열린 일이 있으면 그 일만 보이고 새 의뢰는 없다 ── */
    for (const [what, state, none] of [['the server has no 맡기기 yet', status({ bought: 1200 }), true], ['sales are closed and nothing was handed', status({ open: false, bought: 1200 }), false]]) {
      fresh(state, { none, planState: planKit.closedFree() });
      const n = await enter(), n0 = await idle(n.w);
      await toShop(n.w, v => !!v, 2500);
      const n1 = await poll(() => look(n.w), v => !!v.shop?.secs.length, { timeout: 4000 });
      check(`hand nothing stands when ${what}`, n.ok && !n0.rows.some(r => r.id.startsWith('ops:hand-')) && !!n1.shop && !n1.shop.secs.includes('hand') && !n1.shop.nav.includes('hand')
        && asked('status').length >= 1 && srv.asked.every(b => b.op === 'status'), { ok: n.ok, rows: n0.rows.map(r => r.id), shop: n1.shop, sent: srv.asked.map(b => b.op) });
      n.w.win.destroy();
    }
    fresh(status({ open: false, asksLeft: 0, orders: [order(ID.closed, 'held', { asked: ymd(-3), quote: quote(2900, 1, ymd(3)), hold: { n: 2900, d: 0, due: ymd(5), reclaim: ymd(9) }, fixesLeft: 2 })] }),
      { planState: planKit.closedFree() });
    const c = await enter(); await idle(c.w);
    const c0 = await toShop(c.w, v => v?.top.length === 1);
    check('hand while sales are closed the open order still shows folded, with no offer', c0?.top.join(' | ') === `15초 광고: SYNK가 만드는 중입니다. ${md(5)}까지 드립니다.` && !c0.say && c0.toggle === '맡기기 보기', c0);
    await press(c.w, SH('hand:open'));
    const c1 = await poll(() => sec(c.w), v => v?.rows.length >= 1 && v.focus?.sh === 'hand:fold', { timeout: 6000 });
    const asks = await c.w.js(`document.querySelectorAll(${JSON.stringify(SEC('hand') + ' [data-sh^="hand:ask:"]')}).length`);
    check('hand the closed card has only the open order, no kind to ask and no brief', c1?.rows.map(x => x.k).join(',') === 's15' && asks === 0 && !acts(c1, 's15')
      && row(c1, 's15').text === `SYNK가 만드는 중입니다. ${md(5)}까지 드립니다.`, { c1, asks });
    await shots(c.w, 'closed');
    c.w.win.destroy();
    // 닫힌 동안의 견적: 맡길 수 없다고 하고, 맡길 수 있는 기한이나 받을 날은 말하지 않는다. 견적 거절만 된다
    const K = ID.closed;
    fresh(status({ open: false, asksLeft: 0, bought: 5000, orders: [order(K, 'quoted', { quote: quote(), offer: { n: 2900, d: 0, due: ymd(10) }, fixesLeft: 2 })] }), { planState: planKit.closedFree() });
    const k = await enter(); await idle(k.w);
    const k0 = rowOf(await nowRow(k.w, 'ops:hand-quote-' + K), 'ops:hand-quote-' + K);
    const k1 = (await fromRow(k.w, 'ops:hand-quote-' + K, v => !!acts(v, 's15'))).card;
    check('hand a quote that stands while sales are closed never says it can be handed over', k0?.line === 'PULSE 모델이 나오는 15초 광고, 2,900크레딧. 지금은 새로 맡길 수 없습니다.'
      && row(k1, 's15')?.text === '견적이 왔습니다. 2,900크레딧에 15초 세로 영상 한 편, 수정 2번입니다. 세로 영상에 맞춰 표지 그림도 함께 드립니다. 지금은 새로 맡길 수 없습니다.' && acts(k1, 's15') === '견적 거절', { row: k0, card: k1 });
    await shots(k.w, 'closed-quote');
    k.w.win.destroy();
    check('hand no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const x of wins) { try { if (!x.win.isDestroyed()) x.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
    ipcMain.removeHandler('orb-qa-hand');
    ipcMain.removeHandler('orb-qa-plan');
    hand.dispose();
    plan.dispose();
  }
};
