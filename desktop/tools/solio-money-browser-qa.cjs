'use strict';
// 솔리오 「오늘」의 돈 줄(2026-12-16, docs/디자인/솔리오_돈줄_20261216/README.md)의 실제 Chromium 흐름. orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=money).
// 매출 장부와 결제 원장은 흉내가 아니라 실제 본체(src/revenue-desktop.cjs)를 임시 폴더에 두고 잇는다. 장부의 날만 정해 둔다(12월 16일 아침, 1월 4일 아침).
// 자료는 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { ROOT, C, look, settle } = require('./solio-today-browser-check.cjs').kit;
const { createRevenue } = require('../src/revenue-desktop.cjs');
const { openBillingStore } = require('../src/billing-assistant-store.cjs');
const { normalizeParsedEvent } = require('../src/billing-assistant-schema.cjs');

module.exports = async function checkSolioMoney({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests }) {
  const { ipcMain } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-money-qa-'));
  const book = { now: new Date(2026, 11, 1, 9), opened: [], asked: [] };
  const api = createRevenue({ userData, clock: () => book.now, getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: ACCOUNT } }), openPath: async f => { book.opened.push(f); return ''; }, readQuotes: async () => null });
  const call = async (action, input = {}) => { const r = await api.request(action, ACCOUNT, input, () => true); if (r.ok !== true) throw Error(action + ' ' + (r.message || r.code)); return r; };
  const add = (id, ref, type, amount, date, due) => call('add', { entry: { id, ref, type, amount, date, dept: '도자기', currency: 'KRW', ...(due ? { due } : {}) } });
  ipcMain.handle('orb-qa-revenue', (_e, action, owner, input) => { if (action === 'today') book.asked.push(input || {}); return api.request(action, owner, input, () => true); });
  const press = async (w, sel, pause = 420) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return');
    await wait(pause);
    return true;
  };
  const btn = (v, text) => v.detail?.btns.find(b => b.text === text)?.id || '';
  const rowOf = (v, at) => v.rows.find(r => r.id.startsWith('ops:money-' + at));
  async function shots(w, name, row) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    const theme = t => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
    for (const [W, H] of [[1440, 940], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      // 좁은 창에서는 목록에서 줄을 눌러야 자세히가 덮는다
      if (W === 390) { await capture(w, `money-${name}-${W}-list`); await press(w, C('row:' + row)); await settle(w); }
      await capture(w, `money-${name}-${W}`);
      await theme('day'); await wait(260); await settle(w); await capture(w, `money-${name}-${W}-light`); await theme(was); await wait(200);
    }
    await press(w, C('back'));
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const idle = w => poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 500 });
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: '2026-12-16', month: '2026-12', source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, message: '' } };
  async function enter() {
    const w = await open({ width: 1440, height: 940, revenue: true });
    const later = new Date(Date.now() + 3 * 3600e3), t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: String(later.getHours()).padStart(2, '0') + ':00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, doneAt: t - 718e4, auto: true } }))});return true;})()`);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 12000 });
    return { w, ok: a.ok };
  }

  try {
    /* ── 0. 매출 관리를 써 본 적 없는 회원: 줄이 없고 장부 폴더도 생기지 않는다 ── */
    const z = await enter(), z0 = await idle(z.w);
    check('money a member who never used 매출 관리 sees no money row and no ledger folder is made', z.ok && book.asked.length > 0 && !z0.rows.some(r => /money/.test(r.id)) && fs.readdirSync(userData).length === 0, { rows: z0.rows, files: fs.readdirSync(userData) });
    z.w.win.destroy();

    /* ── 자료: 11월과 12월의 매출과 쓴 돈, 기한이 지난 잔금, 다음 달 월세, 가르지 않은 영수증 넷 ── */
    book.now = new Date(2026, 11, 16, 9);
    await add('S11', '11월-세트', '매출', '4700000', '2026-11-10', '2026-11-10'); await add('P11', '11월-세트', '입금', '4700000', '2026-11-10'); await add('C11', '흙값', '비용', '2140000', '2026-11-12');
    await add('S12', '12월-구독', '매출', '3800000', '2026-12-10', '2026-12-10'); await add('P12', '12월-구독', '입금', '3800000', '2026-12-10'); await add('C12', '유약', '비용', '1980000', '2026-12-12');
    await add('S13', '돌잔치-접시', '매출', '600000', '2026-12-02', '2026-12-13'); await add('P13', '돌잔치-접시', '입금', '300000', '2026-12-02');
    await add('S14', '머그-단체', '매출', '350000', '2026-12-14', '2027-01-12');
    await call('plan', { id: '작업실-월세', date: '2027-01-05', currency: 'KRW', amount: '750000' });
    await call('folder');
    const s = openBillingStore(path.resolve(book.opened.pop(), '..', '..', 'billing.sqlite'));
    try {
      s.append([['m1', 'Notion', 'notion.so', 13500, '2026-12-03'], ['m2', 'Google Play', 'google.com', 14000, '2026-12-06'], ['m3', 'OpenAI', 'openai.com', 29000, '2026-12-09'], ['m4', 'OpenAI', 'openai.com', 31000, '2026-12-12']]
        .map(([mailId, service, senderDomain, amountMinor, occurredOn]) => normalizeParsedEvent({ mailId, service, senderDomain, amountMinor, occurredOn, kind: 'receipt', invoiceId: mailId, currency: 'KRW', accountKey: 'acc-' + service })));
    } finally { s.close(); }

    /* ── 1. 12월 16일 아침: 잔금과 영수증은 오늘, 다음 달 챙길 돈은 이번 주 ── */
    const { w } = await enter(), v0 = await idle(w);
    const due = rowOf(v0, 'due'), rc = rowOf(v0, 'receipts');
    check('money the overdue balance and the receipts to sort stand in 오늘 직접 하실 일, with one yellow button on the screen', due?.title === '돌잔치-접시 잔금 300,000원 받기' && due.line === '입금 기한이 3일 지났습니다.' && rc?.title === '영수증 4건, 가게 일인지 정하기' && v0.yellow.length === 1, { rows: v0.rows, yellow: v0.yellow });
    await press(w, C('row:' + due.id));
    const d0 = await look(w);
    check('money the balance detail shows the amount, the due date and a note to send that never carries our own number', d0.detail?.h === due.title && JSON.stringify(d0.detail.table) === JSON.stringify(['받을 돈', '입금 기한', '맡은 곳']) && /^안녕하세요, 달빛 공방입니다\. 남은 잔금 300,000원/.test(d0.detail.draft) && !/돌잔치-접시/.test(d0.detail.draft)
      && JSON.stringify(d0.detail.btns.map(b => b.text)) === JSON.stringify(['안내문 복사', '보냈어요', '받았어요', '매출 관리에서 자세히', '오늘은 넘기기']), d0.detail);
    await shots(w, 'due', due.id);
    const rp = await press(w, C(btn(d0, '받았어요')));
    const d1 = await poll(() => look(w), v => !rowOf(v, 'due'), { timeout: 5000 });
    const paid = (await call('snapshot', { whole: true })).entries.filter(e => e.ref === '돌잔치-접시' && e.type === '입금');
    check('money 받았어요 writes the payment into the real ledger once, the row leaves and 되돌리기 stands', rp && !rowOf(d1, 'due') && paid.length === 2 && paid.some(e => e.amount === '300000' && e.date === '2026-12-16') && /300,000원을 오늘 받은 돈으로 적었습니다\..*되돌리기/.test(d1.toast), { toast: d1.toast, paid });
    await capture(w, 'money-toast-1440');
    const up = await press(w, C('undo'));
    const d2 = await poll(() => look(w), v => !!rowOf(v, 'due'), { timeout: 5000 });
    check('money 되돌리기 takes the payment out of the ledger and the row comes back chosen', up && d2.sel === due.id && (await call('snapshot', { whole: true })).entries.filter(e => e.ref === '돌잔치-접시' && e.type === '입금').length === 1, { sel: d2.sel, rows: d2.rows });

    await press(w, C('row:' + rc.id));
    const r0 = await look(w);
    check('money a receipt is shown one at a time with what comes next', JSON.stringify(r0.detail?.values) === JSON.stringify(['Notion', '12월 3일', '13,500원']) && r0.detail.boxes.includes('다음에 나올 영수증')
      && JSON.stringify(r0.detail.btns.map(b => b.text)) === JSON.stringify(['가게 일이에요', '개인 결제예요', '이곳은 늘 가게 일이에요', '매출 관리에서 자세히', '오늘은 넘기기']), r0.detail);
    await shots(w, 'receipt', rc.id);
    // 다음 장이 나오는 그 순간 같은 자리를 한 번 더 누른다(잇달아 누른 손). 아직 보지 못한 영수증은 갈리지 않아야 한다
    await w.js(`(()=>{window.__rush=0;const at=setInterval(()=>{const p=document.querySelector(${JSON.stringify(ROOT + ' .tl-detail')});if(!p||!p.textContent.includes('영수증 3건'))return;clearInterval(at);const b=[...p.querySelectorAll('button')].find(x=>x.textContent.trim()==='개인 결제예요');if(b){window.__rush=1;b.click();}},5);return true;})()`);
    const op = await press(w, C(btn(r0, '개인 결제예요')));
    const r1 = await poll(() => look(w), v => v.detail?.values[0] === 'Google Play', { timeout: 5000 });
    check('money choosing one brings the next receipt in the same row and can be undone', op && r1.sel === rc.id && /^영수증 3건/.test(r1.detail.h) && /Notion 13,500원을 개인 결제로 정했습니다\..*되돌리기/.test(r1.toast), { h: r1.detail?.h, values: r1.detail?.values, toast: r1.toast });
    check('money a hurried second press does not sort the receipt that just came up', (await w.js('window.__rush')) === 1 && r1.detail?.values[0] === 'Google Play' && /^영수증 3건/.test(r1.detail.h), { h: r1.detail?.h, values: r1.detail?.values });
    await wait(700);
    await press(w, C(btn(r1, '가게 일이에요')));
    const r2 = await poll(() => look(w), v => v.detail?.values[0] === 'OpenAI', { timeout: 5000 });
    await wait(700);
    const al = await press(w, C(btn(r2, '이곳은 늘 가게 일이에요')));
    const r3 = await poll(() => look(w), v => !rowOf(v, 'receipts'), { timeout: 5000 });
    const uses = (await call('snapshot')).flow.rows[0].checks.map(c => c.service + ':' + c.use).sort();
    check('money 이곳은 늘 가게 일 sorts both receipts of that place, and the row leaves when nothing is left', al && !rowOf(r3, 'receipts') && JSON.stringify(uses) === JSON.stringify(['Google Play:사업', 'Notion:개인', 'OpenAI:사업', 'OpenAI:사업']), { uses, rows: r3.rows, toast: r3.toast });

    await press(w, C('week'));
    const k0 = await look(w), ah = rowOf(k0, 'ahead');
    if (ah) await press(w, C('row:' + ah.id));
    const k1 = await look(w);
    check('money next month stands under this week only as a check: what comes in, what goes out and the gap', ah?.line === '나갈 돈이 받기로 한 돈보다 400,000원 많습니다.' && JSON.stringify(k1.detail?.values) === JSON.stringify(['350,000원 (1건)', '750,000원 (1건)', '400,000원']), { ah, detail: k1.detail });
    await shots(w, 'ahead', ah.id);
    // 매출 관리에서 자세히: 방을 옮기지 않고 오늘 위에 매출 관리 창이 열리고, 닫으면 누른 단추로 돌아온다
    const bp = await press(w, C(btn(k1, '매출 관리에서 자세히')), 900);
    const panel = await poll(() => w.js(`(()=>{const d=document.querySelector('[data-revenue-panel]');return {open:!!d&&d.open===true&&d.getClientRects().length>0,text:(d?.textContent||'').replace(/\\s+/g,' ').slice(0,200)};})()`), v => v.open, { timeout: 5000 });
    check('money 매출 관리에서 자세히 opens the ledger window itself', bp && panel.open && /매출/.test(panel.text), panel);
    await capture(w, 'money-ledger-1440');
    const seat = () => w.js(`(()=>{const d=document.querySelector('[data-revenue-panel]'),a=document.activeElement;return {open:!!d&&d.open===true,prog:document.querySelector('#portal-entry .orb-stage')?.dataset.prog||null,focus:(a?.textContent||'').replace(/\\s+/g,' ').trim().slice(0,40),name:a?.getAttribute?.('aria-label')||'',side:d&&d.open?d.scrollWidth-d.clientWidth:0};})()`);
    // 창에서 새로 적은 매출은 닫자마자 오늘 목록에 비친다
    await add('S15', '찻잔-추가', '매출', '120000', '2026-12-10', '2026-12-14');
    await key(w, 'Escape'); await wait(300);
    const back = await seat(), fresh = await poll(() => look(w), v => v.rows.some(r => /찻잔-추가/.test(r.title)), { timeout: 5000 });
    check('money closing the ledger window lands on the button that opened it, still in today, and what was written there shows up', !back.open && back.prog === 'oneclick' && back.focus === '매출 관리에서 자세히' && fresh.rows.some(r => /찻잔-추가/.test(r.title)), { back, rows: fresh.rows.map(r => r.title) });
    await call('void', { id: 'S15' });
    // 내 가게의 「가게 돈」과 Ctrl K에서도 같은 창이 그 자리에서 열린다
    await press(w, '#portal-entry [data-places-nav] .place[data-orb-arg="setup"]', 700);
    const sp1 = await press(w, '#portal-entry [data-room="solio-shop"] [data-sh="revenue"]', 900), s0 = await seat();
    check('money my shop opens the same window without leaving the room', sp1 && s0.open && s0.prog === 'shop' && s0.side <= 0, s0);
    w.win.setContentSize(390, 844); await wait(500); await capture(w, 'money-ledger-390');
    check('money the ledger window does not run sideways at 390', (await seat()).side <= 0, await seat());
    w.win.setContentSize(1440, 940); await wait(400);
    await key(w, 'Escape'); await wait(300);
    const s3 = await seat();
    check('money closing it puts the focus back on the button in my shop', !s3.open && s3.prog === 'shop' && s3.name === '매출 관리 열기', s3);
    await capture(w, 'money-shop-1440');
    w.win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'K', modifiers: ['control'] }); w.win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'K', modifiers: ['control'] });
    await poll(() => w.js(`document.activeElement?.dataset?.cmdkInput!==undefined`), v => v, { timeout: 6000, hold: 100 });
    w.win.webContents.insertText('매출 관리'); await wait(400);
    await key(w, 'Return'); await wait(700);
    const s4 = await seat();
    await key(w, 'Escape'); await wait(300);
    const s5 = await seat();
    check('money Ctrl K opens the same window and closing it goes back to where the finder was opened', s4.open && !s5.open && s5.prog === 'shop' && s5.name === '매출 관리 열기', { s4, s5 });
    w.win.destroy();

    /* ── 2. 1월 4일 아침: 지난달 정리와 부가세 신고 자료 ── */
    book.now = new Date(2027, 0, 4, 9);
    const j = await enter(), j0 = await idle(j.w), cl = rowOf(j0, 'close'), vt = rowOf(j0, 'vat');
    check('money in January last month and the VAT papers stand in 오늘', cl?.title === '12월 정리 확인하기' && vt?.title === '부가세 신고 자료 보내기' && /1월 25일까지/.test(vt.line + vt.meta), { rows: j0.rows });
    await press(j.w, C('row:' + cl.id));
    const c0 = await look(j.w);
    check('money the month detail compares with the month before', JSON.stringify(c0.detail?.table) === JSON.stringify(['매출', '받은 돈', '가게에 쓴 돈', '남은 돈']) && /11월보다/.test(c0.detail.values[0]) && c0.yellow.length === 1, c0.detail);
    await shots(j.w, 'close', cl.id);
    await press(j.w, C('row:' + vt.id));
    const t0 = await look(j.w);
    await shots(j.w, 'vat', vt.id);
    // 간이과세자로 바꾸면 같은 줄이 지난해 열두 달이 되고, 되돌리면 여섯 달로 돌아온다
    const sm = await press(j.w, C(btn(t0, '간이과세자예요')));
    const s1 = await poll(() => look(j.w), v => /2026년 1월부터 12월까지/.test(v.detail?.values[0] || ''), { timeout: 6000 });
    await capture(j.w, 'money-vat-year-1440');
    const sb = await press(j.w, C('undo'));
    const s2 = await poll(() => look(j.w), v => /2026년 7월부터 12월까지/.test(v.detail?.values[0] || ''), { timeout: 6000 });
    check('money 간이과세자예요 turns the VAT row into last year as a whole and 되돌리기 brings the half back', sm && sb && s1.sel === vt.id && s2.sel === vt.id && /되돌리기/.test(s1.toast) && /7월부터/.test(s2.detail?.values[0] || ''), { one: s1.detail?.values, toast: s1.toast, two: s2.detail?.values });
    book.opened = [];
    const pk = await press(j.w, C(btn(t0, '파일 만들기')), 900);
    const t1 = await poll(() => look(j.w), v => /폴더를 열었습니다/.test(v.detail?.note || ''), { timeout: 6000 });
    const files = book.opened[0] ? fs.readdirSync(book.opened[0]).sort() : [];
    check('money 파일 만들기 writes two files, opens the folder once, says so and moves the yellow to 글 복사', pk && t1.yellow.length === 1 && /:copy$/.test(t1.yellow[0]) && /파일 둘을 만들고 폴더를 열었습니다/.test(t1.detail?.note || '') && book.opened.length === 1 && files.length === 2 && files.every(f => /2026_하반기\.csv$/.test(f)), { note: t1.detail?.note, files });
    const sp = await press(j.w, C(btn(t1, '보냈어요')));
    const t2 = await poll(() => look(j.w), v => !rowOf(v, 'vat'), { timeout: 5000 });
    check('money 보냈어요 ends the VAT row and 되돌리기 brings it back', sp && /되돌리기/.test(t2.toast) && await press(j.w, C('undo')) && !!rowOf(await poll(() => look(j.w), v => !!rowOf(v, 'vat'), { timeout: 5000 }), 'vat'), { toast: t2.toast });
    const geo = await j.w.js(`(()=>{const l=document.querySelector(${JSON.stringify(ROOT + ' .tl-list')}),p=document.querySelector(${JSON.stringify(ROOT + ' .tl-detail')});return {list:l.scrollWidth-l.clientWidth,pane:p.scrollWidth-p.clientWidth,doc:document.documentElement.scrollWidth-innerWidth};})()`);
    check('money nothing runs sideways', geo.list <= 0 && geo.pane <= 0 && geo.doc <= 0, geo);
    j.w.win.destroy();

    /* ── 3. 먼저 확인할 것: 겹쳐 적힌 입금, 읽지 못한 매출 파일 ── */
    for (const id of ['P14', 'P15']) await add(id, '돌잔치-접시', '입금', '50000', '2026-12-20');
    const q = await enter(), q0 = await idle(q.w), dq = rowOf(q0, 'due');
    await press(q.w, C('row:' + dq.id));
    const q1 = await look(q.w);
    check('money a balance with a doubled payment asks to check first and offers no note to send', dq.title === '돌잔치-접시 잔금 확인하기' && !q1.detail.draft && JSON.stringify(q1.detail.btns.map(b => b.text)) === JSON.stringify(['매출 관리에서 자세히', '오늘은 넘기기']) && q1.yellow.length === 1, { row: dq, detail: q1.detail });
    await capture(q.w, 'money-doubt-1440');
    q.w.win.destroy();
    await call('folder');
    fs.writeFileSync(path.join(book.opened.pop(), '1월 입금.csv'), '날짜,금액\r\n1월 3일,삼만원\r\n');
    await call('scan');
    const u = await enter(), u0 = await idle(u.w), fl = rowOf(u0, 'files');
    await press(u.w, C('row:' + (fl?.id || '')));
    const u1 = await look(u.w);
    check('money an unreadable file in the ledger folder stands alone and names the file', fl?.title === '읽지 못한 매출 파일 1개 확인하기' && u0.rows.filter(r => /money/.test(r.id)).length === 1 && u1.detail.facts.some(s => s.includes('1월 입금.csv')), { rows: u0.rows, detail: u1.detail });
    await capture(u.w, 'money-files-1440');
    u.w.win.destroy();
    check('money no console error and no outside request during the money flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    ipcMain.removeHandler('orb-qa-revenue');
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
};
