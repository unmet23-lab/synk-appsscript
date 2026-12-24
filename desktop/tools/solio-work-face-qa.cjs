'use strict';
// 「가게 업무」 방이 앱의 진짜 얼굴에 선 모습의 실제 Chromium 흐름(2026-12-22). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=work).
// 방 안에서 일하는 흐름은 solio-work-browser-qa.cjs가 본다. 여기서는 오늘, 내 가게, 찾기에서 여는 길과 돌아오는 길, 앱의 단축키와 부딪히지 않는지, 방에서 한 일이 오늘에 비치는지를 본다.
// 본체는 흉내가 아니라 실제 모듈(src/solio-ops-host.cjs)을 임시 폴더에 두고 잇는다(tests/fixtures/solio-work-shop.cjs). 가게와 손님, 금액은 모두 지어낸 것이다(공개 저장소).
// ORB_QA_WORK_PART=today,shop,purse,sizes 처럼 주면 그 흐름만 돈다.
const fs = require('node:fs'), path = require('node:path');
const { C, ROOT, look, settle } = require('./solio-today-browser-check.cjs').kit;
const { FOLDER, shop, seed } = require('../tests/fixtures/solio-work-shop.cjs');
const { createRevenue } = require('../src/revenue-desktop.cjs'), { createSolioTax } = require('../src/solio-tax-desktop.cjs'), F = require('../tests/helpers/solio-tax-files.cjs');

const WORK = '#portal-entry [data-room="solio-work"]', SHOP = '#portal-entry [data-room="solio-shop"]', PALETTE = '#portal-entry [data-command-palette]';
const BACK = '#portal-entry [data-office-subnav] .subnav-back', TAB = k => `#portal-entry [data-places-nav] .place[data-orb-arg="${k}"]`;
const pad = n => String(n).padStart(2, '0');

module.exports = async function checkSolioWork({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const { ipcMain } = require('electron');
  const PART = String(process.env.ORB_QA_WORK_PART || '').split(',').map(s => s.trim()).filter(Boolean), part = id => !PART.length || PART.includes(id);
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  let host = null, tax = null;
  ipcMain.handle('orb-qa-work', (_e, what, input) => (what === 'run' ? host.api.run(input) : host.api.snapshot()));

  /* 화면의 시계를 가게의 시계(12월 22일 아침 9시)에 맞춘다. 흐르는 속도는 그대로다 */
  async function clockTo(w, at) {
    // 아무 쪽도 열지 않은 창에는 명령이 닿지 않아 끝나지 않는다. 빈 쪽을 먼저 연다
    await w.win.loadURL('about:blank');
    const d = w.win.webContents.debugger;
    d.attach('1.3');
    await d.sendCommand('Page.enable');
    await d.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const R=Date,by=${at}-R.now();globalThis.Date=class extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+by);}static now(){return R.now()+by;}};})()` });
  }
  async function enter(s, more = {}) {
    host = s;
    const w = await open({ width: 1440, height: 940, work: true, ...more }), at = Number(s.clock.at);
    await clockTo(w, at);
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: '12:00', since: at - 1728e5, picked: true, last: { startedAt: at - 72e5, finishedAt: at - 71e5, how: 'auto', result: 'done' } }))});return true;})()`).catch(() => null);
    await boot(w, { subs: subsReady }, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, x => x.mode === 'app' && x.ui === 'app', { timeout: 40000 });
    check('work the app opens with the real shop host', a.ok, a.state);
    await poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 400 });
    return w;
  }
  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return'); await wait(pause); return true;
  };
  /* 이름으로 단추를 찾아 손 밑에 있을 때만 누른다 */
  const pressText = async (w, box, name, pause) => {
    const found = await w.js(`(()=>{document.querySelectorAll('[data-qa-hit]').forEach(n=>n.removeAttribute('data-qa-hit'));const b=[...document.querySelectorAll(${JSON.stringify(box)}+' button')].find(n=>n.textContent.replace(/\\s+/g,' ').trim()===${JSON.stringify(name)}&&n.getClientRects().length&&!n.disabled);if(!b)return false;b.dataset.qaHit='1';return true;})()`);
    return found && press(w, '[data-qa-hit]', pause);
  };
  /* 방에 지금 무엇이 서 있는가 */
  const room = w => w.js(`(()=>{const q=s=>document.querySelector(s),t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim(),r=q(${JSON.stringify(WORK)}),st=q('#portal-entry .orb-stage'),a=document.activeElement,vis=n=>!!n&&!n.closest('[hidden],[inert]')&&n.getClientRects().length>0;
    const on=vis(r);return {on,prog:st?.dataset.prog||null,back:t(q(${JSON.stringify(BACK)})),here:t(q('#portal-entry [data-office-subnav] .subnav-here')),busy:!!r?.querySelector('.wk[aria-busy]'),
      tab:on?t(r.querySelector('.wk-tabs [aria-selected="true"]')):'',head:on?t(r.querySelector('.wk-detail .wk-hd h2')):'',row:on?t(r.querySelector('.wk-row[aria-current="true"]')):'',rows:on?r.querySelectorAll('.wk-row').length:0,
      focus:a?{in:!!r?.contains(a),tag:a.tagName,text:t(a).slice(0,40),id:a.id||'',f:a.dataset?.f||''}:null,modal:[...document.querySelectorAll('[aria-modal="true"]')].filter(n=>!n.hidden).map(n=>n.className||n.id),
      yellow:[...document.querySelectorAll('#portal-entry .orb-stage button')].filter(vis).filter(b=>getComputedStyle(b).backgroundColor==='rgb(254, 208, 39)').map(t)};})()`);
  /* 오늘에서 고른 줄의 주문을 연다. 단추 이름표에는 그 주문의 열쇠가 붙으니 화면의 글자로 찾는다 */
  const openOrder = async w => { const b = (await look(w)).detail?.btns.find(x => /주문 보기|가게 업무에서 보기/.test(x.text)); return !!b && press(w, C(b.id)); };
  const purseOf = w => w.js(`[...document.querySelectorAll(${JSON.stringify(SHOP)}+' [data-sec="money"] .sh-dl>div')].map(n=>n.textContent.replace(/\\s+/g,' ').trim())`);
  const ready = w => poll(() => room(w), v => v.on && !v.busy && (v.rows > 0 || v.head), { timeout: 9000 });
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  async function shots(w, name, sizes = [[1440, 940], [390, 844]], light = false) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    for (const [W, H] of sizes) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      await capture(w, `work-${name}-${W}`);
      if (light) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `work-${name}-${W}-light`); await theme(w, was); await wait(200); }
    }
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const wins = [];
  try {
    if (part('today')) {
      const s = shop('face', FOLDER); await seed(s);
      const w = await enter(s); wins.push(w);
      const v0 = await look(w);
      check('work today carries the shop jobs as rows', v0.rows.some(r => /^ops:day-/.test(r.id)), { head: v0.head, rows: v0.rows.map(r => [r.id, r.title, r.who]) });
      await shots(w, 'today', [[1440, 940], [390, 844]], true);
      const quiet = v0.rows.find(r => /^ops:day-quiet-/.test(r.id))?.id;
      check('work a quiet quote has its own row', !!quiet, v0.rows.map(r => r.id));
      await press(w, C('row:' + quiet));
      const d = (await look(w)).detail;
      check('work the row explains itself before it opens the room', !!d && d.btns.some(b => /주문 보기|가게 업무에서 보기/.test(b.text)), d);
      await capture(w, 'work-today-row-1440');
      check('work the row opens the room', await openOrder(w), quiet);
      const r1 = await ready(w);
      check('work the room lands on that order with a way back to today', r1.on && r1.prog === 'work' && /오늘/.test(r1.back) && r1.here === '가게 업무' && /^주문/.test(r1.tab) && !!r1.row && r1.focus.in, r1);
      await capture(w, 'work-from-today-1440');
      // 앱의 찾기와 방의 단축키가 부딪히지 않는다
      await key(w, 'N'); await wait(350);
      const r2 = await room(w);
      check('work the N key starts a new quote inside the app', /문의/.test(r2.head), r2);
      w.win.webContents.insertText('토요일 2시에 딸기 케이크 1호 하나 부탁드려요');
      await wait(200);
      const typed = await w.js(`document.activeElement?.value||''`);
      w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] });
      const pal = await poll(() => w.js(`(()=>{const h=document.querySelector(${JSON.stringify(PALETTE)});return !!h&&!h.hidden;})()`), v => v, { timeout: 5000 });
      await key(w, 'Escape'); await wait(400);
      const r3 = await room(w);
      check('work Ctrl K opens the finder over the room and Escape comes back to the text', pal && r3.on && /문의/.test(r3.head) && (await w.js(`document.querySelector(${JSON.stringify(WORK)}+' textarea')?.value||''`)) === typed && typed.length > 10, { pal, typed, r3 });
      // 다른 자리에 다녀와도 적던 글이 남는다
      await press(w, BACK);
      const v1 = await poll(() => look(w), v => v.today, { timeout: 5000 });
      check('work going back lands on the same row', v1.today && v1.sel === quiet, { sel: v1.sel, focus: v1.focus });
      await openOrder(w); await ready(w);
      await key(w, 'N'); await wait(350);
      const kept = await w.js(`document.querySelector(${JSON.stringify(WORK)}+' textarea')?.value||''`);
      check('work the half written quote is still there after a visit to today', kept === typed, { kept, typed });
    }
    if (part('shop')) {
      const s = shop('face2', FOLDER); await seed(s);
      const w = await enter(s); wins.push(w);
      await press(w, TAB('setup'));
      const sh = await poll(() => look(w), v => !!v.shop, { timeout: 5000 });
      check('work my shop starts with the shop jobs', sh.shop?.secs[0] === 'order', sh.shop);
      // 가게 돈의 두 줄은 본체가 낸 값이고, 누르면 돈 탭이 바로 열린다
      const purse = await poll(() => purseOf(w), v => v.length > 1, { timeout: 5000 });
      check('work my shop shows what to collect and the balance ahead', /^지금 받을 돈(?:주문 \d+건 [\d,]+원|받은 돈을 적지 않은 주문)/.test(purse[0] || '') && /^예상 잔액/.test(purse[1] || ''), purse);
      await shots(w, 'shop', [[1440, 940], [390, 844]], true);
      check('work my shop opens a new quote', await pressText(w, SHOP, '새 견적'));
      const r1 = await ready(w);
      check('work the new quote has a way back to my shop', r1.on && /내 가게/.test(r1.back) && /문의/.test(r1.head) && r1.focus.in, r1);
      check('work the new quote opens with the cursor in the inquiry box', r1.focus.f === 'q:new|text', r1.focus);
      await capture(w, 'work-new-1440');
      await press(w, BACK);
      const f = await w.js(`(()=>{const a=document.activeElement;return {text:(a?.textContent||'').trim(),shop:!!a?.closest(${JSON.stringify(SHOP)})};})()`);
      check('work coming back puts the focus on the button that was pressed', f.shop && f.text === '새 견적', f);
      // 가게 돈의 예상 잔액은 돈 탭의 그 자리를 바로 열고, 돌아오면 누른 단추로 간다
      const cash = await press(w, `${SHOP} [data-sh="work:cash"]`), rc = await ready(w);
      check('work the balance row opens the money tab', cash && rc.on && /^돈/.test(rc.tab) && /내 가게/.test(rc.back), rc);
      await capture(w, 'work-cash-1440');
      await press(w, BACK);
      const fc = await w.js(`document.activeElement?.dataset?.sh||''`);
      check('work coming back from the money tab lands on the balance row', fc === 'work:cash', fc);
      // 찾기
      const find = async words => {
        w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] });
        await poll(() => w.js(`document.activeElement?.dataset?.cmdkInput!==undefined`), v => v, { timeout: 6000, hold: 100 });
        if (words) w.win.webContents.insertText(words);
        await wait(500);
        return w.js(`[...document.querySelectorAll(${JSON.stringify(PALETTE)}+' [role=option]')].map(o=>(o.querySelector('.cmdk-l')||{}).textContent||'')`);
      };
      const all = await find('');
      await capture(w, 'work-find-1440');
      await key(w, 'Escape'); await wait(300);
      const near = await find('견적');
      await capture(w, 'work-find-quote-1440');
      check('work the finder knows the new quote and the room', near.includes('새 견적') && all.includes('가게 업무'), { all, near });
      await key(w, 'Escape'); await wait(300);
      const hit = await find('새 견적');
      await key(w, 'Return');
      const r2 = await ready(w);
      check('work the finder opens a new quote', hit[0] === '새 견적' && r2.on && /문의/.test(r2.head), { hit, r2 });
      check('work the finder also puts the cursor in the inquiry box', r2.focus.f === 'q:new|text', r2.focus);
      // 앱의 뒤로 가기와 자리 탭으로도 나간다
      await press(w, TAB('oneclick'));
      const v2 = await poll(() => look(w), v => v.today, { timeout: 5000 });
      check('work a place tab leaves the room', v2.today && !(await room(w)).on, v2.prog);
    }
    if (part('purse')) {
      // 가게 업무와 장부와 매출 관리를 모두 켠 가게. 셋의 돈이 「가게 돈」 한 구역에 서고, 두 곳에 적은 받을 돈은 더하지 않는다
      const s = shop('face4', FOLDER); await seed(s);
      const more = path.join(s.home, '함께'), clock = () => new Date(Number(s.clock.at)), getAuthState = () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT } });
      fs.mkdirSync(more);
      const revenue = createRevenue({ userData: more, clock, getAuthState, openPath: async () => '', readQuotes: async () => null });
      tax = createSolioTax({ userData: more, clock, getAuthState, chooseFiles: async () => [], openPath: async () => '', openExternal: async () => {} });
      for (const [id, type, amount, due] of [['S1', '매출', '450000', '2026-12-20'], ['P1', '입금', '150000', '']])
        await revenue.request('add', ACCOUNT, { entry: { id, ref: '송년회-간식', type, amount, date: '2026-12-10', dept: '케이크', currency: 'KRW', ...(due ? { due } : {}) } }, () => true);
      const file = path.join(more, '입출금거래내역.csv');
      fs.writeFileSync(file, '\uFEFF' + F.csv(F.bank([['2026-12-03 10:00', '온누리빌딩', 550000, 0, 2450000], ['2026-12-10 11:00', '가온누리 주식회사', 0, 150000, 2600000]])));
      ipcMain.handle('orb-qa-revenue', (_e, action, owner, input) => revenue.request(action, owner, input, () => true));
      ipcMain.handle('orb-qa-tax', (_e, what, input) => (what === 'act' ? tax.act(input) : what === 'ledger' ? tax.ledger(input) : tax.snapshot()));
      await tax.act({ do: 'drop', paths: [file] });
      const w = await enter(s, { tax: true, revenue: true }); wins.push(w);
      await press(w, TAB('setup'));
      const rows = await poll(() => purseOf(w), v => /매출 관리/.test(v[0] || '') && v.some(r => /^장부/.test(r)), { timeout: 8000 });
      const acts = await w.js(`[...document.querySelectorAll(${JSON.stringify(SHOP)}+' [data-sec="money"] button')].map(b=>b.dataset.sh)`);
      check('work all the money of the shop stands in one section and nothing is added twice', /^지금 받을 돈주문 \d+건 [\d,]+원, 매출 관리 1건 300,000원/.test(rows[0] || '') && /^예상 잔액/.test(rows[1] || '') && rows.length > 2, rows);
      check('work every place that keeps the money opens from that section', ['work:owed', 'work:cash', 'revenue', 'room:ledger'].every(a => acts.includes(a)), acts);
      await shots(w, 'purse', [[1440, 940], [390, 844]], true);
      const owed = await press(w, `${SHOP} [data-sh="work:owed"]`), r = await ready(w);
      check('work the money to collect opens that very order', owed && r.on && /^주문/.test(r.tab) && !!r.row && /내 가게/.test(r.back), r);
      await capture(w, 'work-owed-1440');
      await press(w, BACK);
      const back = await w.js(`document.activeElement?.dataset?.sh||''`);
      check('work coming back from that order lands on the button that was pressed', back === 'work:owed', back);
      // 매출 폴더에 읽지 못한 파일이 생기면 다시 들어온 내 가게가 매출 관리 쪽을 빼놓지 않고 그렇게 말한다
      const sheet = fs.readdirSync(more, { recursive: true }).find(n => /매출양식\.csv$/.test(n));
      fs.writeFileSync(path.join(more, path.dirname(sheet), '입금.csv'), '머리글이 없는 파일\r\n');
      await revenue.request('scan', ACCOUNT, {}, () => true);
      await press(w, TAB('more')); await press(w, TAB('setup'));
      const lost = await poll(() => purseOf(w), v => /읽지 못한/.test(v[0] || ''), { timeout: 5000 });
      check('work a sales file that could not be read is told in the same line', /^지금 받을 돈주문 \d+건 [\d,]+원\. 매출 관리에 읽지 못한 파일이 1개 있습니다\./.test(lost[0] || ''), lost);
      await shots(w, 'purse-lost');
    }
    if (part('sizes')) {
      const s = shop('face3', FOLDER); await seed(s);
      const w = await enter(s); wins.push(w);
      await press(w, TAB('setup')); await pressText(w, SHOP, '열기');
      const r0 = await ready(w);
      check('work my shop opens the list of orders', r0.on && r0.rows >= 8, r0);
      for (const [name, label] of [['orders', '주문'], ['money', '돈'], ['routine', '자주 하는 일'], ['data', '자료']]) {
        const sel = await w.js(`(()=>{document.querySelectorAll('[data-qa-hit]').forEach(n=>n.removeAttribute('data-qa-hit'));const b=[...document.querySelectorAll(${JSON.stringify(WORK)}+' .wk-tabs [role=tab]')].find(n=>n.textContent.trim().startsWith(${JSON.stringify(label)}));if(!b)return false;b.dataset.qaHit='1';return true;})()`);
        check(`work the ${name} tab opens`, sel && await press(w, '[data-qa-hit]'), await room(w));
        await ready(w);
        await shots(w, name, [[1440, 940], [960, 680], [390, 844]], name === 'orders');
      }
    }
    check('work nothing failed in the console and nothing went outside', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { errors: consoleErrors.slice(errs0, errs0 + 5), blocked: blockedRequests.slice(blocked0, blocked0 + 5) });
  } finally {
    for (const name of ['work', 'tax', 'revenue']) ipcMain.removeHandler('orb-qa-' + name);
    tax?.close();
    for (const w of wins) if (!w.win.isDestroyed()) w.win.destroy();
  }
};
