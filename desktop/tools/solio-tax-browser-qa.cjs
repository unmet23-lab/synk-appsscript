'use strict';
// 가게 장부와 부가세가 「오늘」과 「장부」와 「내 가게」에 서는 모습의 실제 Chromium 흐름(2026-12-19). orb-face-browser-qa.cjs가 부른다(ORB_QA_ONLY=tax).
// 본체는 흉내가 아니라 실제 모듈(src/solio-tax-desktop.cjs)을 임시 폴더에 두고 잇는다. 파일 고르기, 폴더와 브라우저와 카카오톡 열기만 적어 두고 아무것도 열지 않는다.
// 가게와 사람 이름, 번호, 금액은 모두 지어낸 것이다(공개 저장소). 넘침, 콘솔 오류, 막힌 요청은 부르는 쪽의 capture와 끝 집계가 본다.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { C, ROOT, look, settle } = require('./solio-today-browser-check.cjs').kit;
const { createSolioTax } = require('../src/solio-tax-desktop.cjs');
const { PARTS } = require('../src/solio-tax-part.cjs');
const F = require('../tests/helpers/solio-tax-files.cjs'), { demoPart } = require('../tests/helpers/solio-tax-demo.cjs');

const BOOK = '#portal-entry [data-room="solio-ledger"]', SHOP = '#portal-entry [data-room="solio-shop"]';
const pad = n => String(n).padStart(2, '0');

/* 사진관의 반년. 카드로 팔고 이틀 뒤 수수료를 뺀 돈이 들어오며, 달마다 임대료와 앨범값이 나간다 */
function half(dir) {
  const names = ['한강뷰스냅', '가온돌잔치', '늘봄웨딩', '라온가족사진', '다솜프로필', '새론증명사진', '이든바디프로필', '하람제품촬영'], suppliers = [['만든커피', '111-11-11111'], ['들꽃식당', '121-21-21212'], ['바른주유소', '222-22-22222'], ['빛나인화지', '333-33-33333'], ['모두문구', '444-44-44444'], ['알록배경지', '345-45-67890']];
  const card = [], bank = [], cash = [], biz = [], io = [], ii = [];
  let left = 4200000, ap = 10000000;
  for (let m = 7; m <= 12; m++) {
    for (let k = 0; k < 13; k++) {
      const d = 1 + k * 2 + (m % 2); if (m === 12 && d > 17) break;
      const g = 110000 + ((k * 7 + m * 3) % 9) * 55000, at = `2026-${pad(m)}-${pad(d)}`;
      card.push([at, `1${k % 8}:20:00`, ['만든카드', '가상카드'][k % 2], String(ap++), g]);
      if (d + 2 <= (m === 12 ? 18 : 30)) { const got = Math.round(g * .985); left += got; bank.push([`2026-${pad(m)}-${pad(d + 2)} 09:00`, ['만든카드', '가상카드'][k % 2], 0, got, left]); }
    }
    for (let k = 0; k < 4; k++) { const d = 3 + k * 4, g = 88000 + k * 22000; cash.push([`2026-${pad(m)}-${pad(d)} 14:10:00`, g, 'C' + m + pad(k)]); }
    for (let k = 0; k < 9; k++) { const [n, no] = suppliers[(k + m) % suppliers.length], s = 9000 + ((k * 5 + m) % 7) * 8000; biz.push([`2026-${pad(m)}-${pad(2 + k * 2)}`, n, no, s, Math.round(s / 10)]); }
    ii.push([`2026-${pad(m)}-05`, 'R' + m, '555-55-55555', '온누리빌딩', 900000, 90000, '임대료']); left -= 990000; bank.push([`2026-${pad(m)}-06 10:00`, '온누리빌딩', 990000, 0, left]);
    ii.push([`2026-${pad(m)}-11`, 'A' + m, '666-66-66666', '소담앨범공방', 380000 + m * 12000, 38000 + m * 1200, '앨범 제작']);
    if (m % 2) { io.push([`2026-${pad(m)}-15`, 'S' + m, '777-77-77777', names[m % 8] + ' 주식회사', 1500000, 150000, '제품 촬영']); left += 1650000; bank.push([`2026-${pad(m)}-17 11:00`, names[m % 8] + ' 주식회사', 0, 1650000, left]); }
  }
  // 금액만 같은 입금 하나와, 금액을 읽을 수 없는 현금영수증 한 줄
  io.push(['2026-11-19', 'S-D', '787-78-78787', '가온누리 주식회사', 300000, 30000, '행사 촬영']); bank.push(['2026-11-25 16:40', '윤슬기', 0, 330000, left += 330000]);
  // 현금영수증을 끊은 날에 같은 금액이 하나만 들어왔다. 혼자 같은 매출로 세되 알린다
  cash.push(['2026-12-08 14:10:00', 145000, 'C-S']); bank.push(['2026-12-08 15:20', '한여름', 0, 145000, left += 145000]);
  const slips = F.cashes(cash); slips.push(slips.at(-1).map((v, i) => (i > 0 && i < 5 ? '확인 중' : v)));
  bank.push(['2026-10-24 10:00', '국세', 412000, 0, left -= 412000], ['2026-11-21 19:30', '박하람', 0, 300000, left += 300000], ['2026-12-03 12:00', '정다온', 0, 180000, left += 180000], ['2026-12-09 12:00', '이든장비대여', 264000, 0, left -= 264000]);
  bank.sort((a, b) => a[0].localeCompare(b[0]));
  const put = (name, data) => { const f = path.join(dir, name); fs.writeFileSync(f, data); return f; };
  return { io: put('매출전자세금계산서목록.xls', F.xls([F.invoices('io', io)])), ii: put('매입전자세금계산서목록.xls', F.xls([F.invoices('ii', ii)])), card: put('카드매출승인내역.csv', '\uFEFF' + F.csv(F.cardSales(card))), cash: put('현금영수증매출내역.csv', '\uFEFF' + F.csv(slips)),
    biz: put('사업용신용카드사용내역.csv', '\uFEFF' + F.csv(F.bizCards(biz))), bank: put('입출금거래내역.csv', '\uFEFF' + F.csv(F.bank(bank))), odd: put('내가만든표.csv', '\uFEFF' + F.csv([['언제', '무엇', '얼마'], ['2026-12-05', '소품', '32000'], ['2026-12-06', '조명 전구', '54000']])),
    mine: put('단말기매출모음.csv', '\uFEFF' + F.csv([['단말기 매출 모음'], ['매출일', '카드종류', '승인번호', '결제금액', '실제금액'], ['2026-12-03', '만든카드', '71', '11000', '110000'], ['2026-12-04', '만든카드', '72', '22000', '220000']])) };
}

/* 앱이 읽는 갈래의 목록에만 본보기 갈래(tests/helpers/solio-tax-demo)를 하나 더한다. 나머지는 앱 파일 그대로다 */
async function withDemo(req, content) {
  const name = new URL(req.url).pathname, list = '/solio-tax-part.mjs', demo = '/solio-tax-demo.mjs';
  if (name !== list && name !== demo) return content(req);
  const r = await content(name === list ? req : new Request(req.url.replace(demo, list))), headers = new Headers(r.headers); headers.delete('content-length'); headers.delete('etag');
  const text = name === demo ? fs.readFileSync(path.join(__dirname, '..', 'tests', 'helpers', 'solio-tax-demo.mjs'), 'utf8') : "import { demoPart } from './solio-tax-demo.mjs';\n" + (await r.text()).replace('export const PARTS = Object.freeze([', 'export const PARTS = Object.freeze([demoPart(), ');
  return new Response(text, { status: r.status, headers });
}

module.exports = async function checkSolioTax({ open, boot, until, wait, capture, check, key, signedIn, subsReady, reachable, poll, consoleErrors, blockedRequests, part = '' }) {
  const { ipcMain, BrowserWindow } = require('electron');
  const errs0 = consoleErrors.length, blocked0 = blockedRequests.length, ACCOUNT = signedIn('none').account.synk_user_id;
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'synk-tax-qa-')), inbox = path.join(base, 'in'), down = path.join(base, 'down');
  fs.mkdirSync(inbox); fs.mkdirSync(down);
  const files = half(inbox), x = { at: new Date(2026, 11, 19, 15, 0, 0), picked: [], opened: [], urls: [], copied: [], talk: 0 };
  const tell = () => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('orb-qa-tax-changed'); };
  const open1 = (dir, id = ACCOUNT) => createSolioTax({ userData: path.join(base, dir), getAuthState: () => ({ signedIn: true, sessionGeneration: 1, account: { synk_user_id: id } }), clock: () => x.at, chooseFiles: async () => x.picked, openPath: async d => { x.opened.push(d); return ''; }, showFile: async f => { x.opened.push(f); },
    openExternal: async u => { x.urls.push(u); }, copy: s => x.copied.push(s), downloads: () => down, readProducts: async () => ['가족사진', '제품 촬영', '프로필'], talkReady: () => true, openTalk: async () => { x.talk++; }, onChanged: tell, ...(part === 'part' ? { parts: [demoPart(), ...PARTS] } : {}) });
  let tax = open1('userData');
  // 놓은 파일은 창이 이름만 준다. 이름으로 임시 폴더의 진짜 파일을 찾는다
  ipcMain.handle('orb-qa-tax', (_e, what, input) => (what === 'act' ? tax.act(input) : what === 'ledger' ? tax.ledger(input) : what === 'drop' ? tax.act({ do: 'drop', paths: input.map(n => path.join(inbox, n)) }) : tax.snapshot()));

  const press = async (w, sel, pause = 380) => {
    await settle(w);
    if (!(await reachable(w, sel))) return false;
    if (!(await w.js(`(()=>{const b=document.querySelector(${JSON.stringify(sel)});b.focus({preventScroll:true});return document.activeElement===b;})()`))) return false;
    await key(w, 'Return'); await wait(pause); return true;
  };
  const theme = (w, t) => w.js(`(()=>{const t=${JSON.stringify(t)};if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;document.dispatchEvent(new CustomEvent('synk:theme-change',{detail:{theme:t}}));return true;})()`);
  async function shots(w, name, { row = '', scroll = 0, light = false } = {}) {
    const was = await w.js('document.documentElement.dataset.theme??null');
    const down2 = n => w.js(`(()=>{const p=document.querySelector('${ROOT} .tl-detail');if(p)p.scrollTop=${n};return true;})()`);
    for (const [W, H] of [[1440, 940], [390, 844]]) {
      w.win.setContentSize(W, H); await wait(450); await settle(w);
      if (row && W === 390) { await press(w, C('row:' + row)); await settle(w); }
      await capture(w, `tax-${name}-${W}`);
      if (scroll) { await down2(scroll); await wait(150); await capture(w, `tax-${name}-${W}-b`); if (W === 390) { await down2(9999); await wait(150); await capture(w, `tax-${name}-${W}-c`); } await down2(0); }
      if (light) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `tax-${name}-${W}-light`); await theme(w, was); await wait(200); }
      if (row && W === 390) await press(w, C('back'));
    }
    w.win.setContentSize(1440, 940); await wait(400); await settle(w);
  }
  const idle = w => poll(() => look(w), v => v.today && v.rows.length > 0 && !/모으는 중|지금까지/.test(v.head[1]), { timeout: 15000, every: 120, hold: 400 });
  const rowOf = (v, id) => v.rows.find(r => r.id === id);
  const month = new Date().toISOString().slice(0, 7);
  const config = { subs: subsReady, ops: { revision: '0'.repeat(23) + '1', asOf: new Date().toISOString().slice(0, 10), month, source: '솔리오 사업 자료', cards: [], notices: [], recipes: [], suggestion: null, messages: 0 } };
  const wins = [];
  async function enter(face = '') {
    const w = await open({ width: 1440, height: 940, tax: true, swap: part === 'part' ? withDemo : null }); wins.push(w);
    const later = new Date(Date.now() + 3 * 3600e3), t = Date.now();
    await w.win.loadURL('synk-desktop://platform/index.html').catch(() => null);
    await w.js(`(()=>{localStorage.setItem(${JSON.stringify('synk.solio.today.' + ACCOUNT)},${JSON.stringify(JSON.stringify({ v: 2, on: true, time: pad(later.getHours()) + ':00', since: t - 1728e5, picked: true, last: { startedAt: t - 72e5, finishedAt: t - 71e5, how: 'auto', result: 'done' } }))});${face ? `localStorage.setItem(${JSON.stringify('synk.solio.today.look.' + ACCOUNT)},${JSON.stringify(face)});` : ''}return true;})()`).catch(() => null);
    await boot(w, config, { fold: true });
    await w.js('window.__orbFixture.restore(' + JSON.stringify(signedIn('none')) + ')');
    const a = await until(w, s => s.mode === 'app' && s.ui === 'app', { timeout: 40000 });
    return { w, ok: a.ok };
  }
  const tab = (w, k) => w.js(`document.querySelector('#portal-entry [data-places-nav] .place[data-orb-arg="${k}"]').click()`);
  const big = w => w.js(`Number((document.querySelector('${ROOT} [data-due] , ${ROOT} .w-due .v, ${ROOT} .w-big .v')?.textContent||'').replace(/\\D/g,''))`);
  const bookNow = w => w.js(`(()=>{const r=document.querySelector(${JSON.stringify(BOOK)});if(!r||r.hidden)return null;const t=s=>(r.querySelector(s)?.textContent||'').replace(/\\s+/g,' ').trim();return {n:Number(r.querySelector('.tr')?.getAttribute('aria-setsize')||0),drawn:r.querySelectorAll('.tr').length,h:t('.tb-d h2'),foot:t('.tb-foot'),side:t('.tb-d'),filter:t('.tb-f [aria-pressed="true"]'),toast:r.querySelector('.tb-toast').hidden?'':t('.tb-toast'),form:!!r.querySelector('.tb-form'),fail:t('.tb-form .fail'),focus:document.activeElement?.className||'',bar:(document.querySelector('#portal-entry [data-office-subnav]')?.textContent||'').replace(/\\s+/g,' ').trim(),
    cut:[...r.querySelectorAll('.tb-m,.tb-d,.tb-top,.tb-foot')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.className)}; })()`);

  const names = ['매출전자세금계산서목록.xls', '매입전자세금계산서목록.xls', '카드매출승인내역.csv', '현금영수증매출내역.csv', '사업용신용카드사용내역.csv', '입출금거래내역.csv'];
  // 세 흐름은 서로 기대지 않는다. ORB_QA_ONLY=tax-day, tax-rest, tax-card로 하나씩 따로 켜 동시에 돌릴 수 있고, tax면 차례로 모두 돈다
  async function day({ w, ok }) {
    /* ── 1. 처음: 한 줄, 여섯 파일, 창 어디에 놓아도 받는다 ── */
    const v0 = await idle(w), first = rowOf(v0, 'ops:tax-files');
    check('tax the first visit gets one row asking for the files and no amount yet', ok && /홈택스와 통장 파일 넣기/.test(first?.title || '') && !v0.rows.some(r => /tax-vat|tax-asks/.test(r.id)), v0.rows.map(r => [r.id, r.title]));
    await press(w, C('row:ops:tax-files')); await shots(w, 'first', { row: 'ops:tax-files', light: true });
    const veil = await w.js(`(()=>{const tl=document.querySelector('${ROOT} .tl')||document.querySelector('${ROOT}');const dt=new DataTransfer();dt.items.add(new File(['x'],'a.csv'));tl.dispatchEvent(new DragEvent('dragenter',{bubbles:true,cancelable:true,dataTransfer:dt}));return getComputedStyle(document.querySelector('${ROOT} .tl-veil')).visibility;})()`);
    await wait(300); await capture(w, 'tax-veil-1440');
    await w.js(`(()=>{const tl=document.querySelector('${ROOT} .tl')||document.querySelector('${ROOT}');const dt=new DataTransfer();for(const n of ${JSON.stringify(names)})dt.items.add(new File(['x'],n));tl.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true;})()`);
    const v1 = await poll(() => look(w), v => /장부가 채워졌습니다/.test(v.detail?.h || ''), { timeout: 20000 });
    check('tax dropping six files reads them, merges the same sale and lands on the result', veil === 'visible' && /개월치 장부가 채워졌습니다/.test(v1.detail?.h || ''), { veil, d: v1.detail });
    check('tax a line that could not be read is said out loud', await w.js(`/넣지 않은 줄/.test(document.querySelector('${ROOT} .tl-detail')?.textContent||'')`), v1.detail);
    await shots(w, 'read', { row: 'ops:tax-files', scroll: 320, light: true });

    /* ── 2. 모르는 거래 정하기: 고를 때마다 위의 금액이 바뀐다 ── */
    const go = v1.detail.btns.find(b => /정하기/.test(b.text)); await press(w, C(go?.id || ''), 600);
    const v2 = await look(w), n0 = await big(w), picks = await w.js(`[...document.querySelectorAll('${ROOT} .w-picks li')].map(li=>({t:li.querySelector('b').textContent,ids:[...li.querySelectorAll('.w-p')].map(b=>b.dataset.c),gain:li.querySelector('.ef')?.textContent||''}))`);
    check('tax a deposit that only shares the amount with an invoice is asked, not merged', picks.some(p => /윤슬기/.test(p.t)), picks.map(p => p.t));
    // 현금영수증을 끊은 날 같은 금액이 들어온 것은 혼자 정하지 않고 한 물음으로 여쭙는다
    check('tax a deposit on the day of a cash receipt is asked in one question, not decided', picks.filter(p => /현금영수증과 금액이 같은 입금/.test(p.t)).length === 1 && !/현금영수증을 끊은 날/.test(await w.js(`[...document.querySelectorAll('${ROOT} .w-alerts li')].map(l=>l.textContent).join(' ')`)), picks.map(p => p.t));
    check('tax the questions open with the amount on top', /모르는 거래 정하기/.test(v2.detail?.h || '') && picks.length > 0 && n0 > 0, { h: v2.detail?.h, n0, picks });
    await shots(w, 'asks', { row: 'ops:tax-asks', scroll: 260, light: true });
    // 나중으로 넘긴 뒤에도 낼 부가세의 「정하러 가기」로 다시 찾는다
    await press(w, C(v2.detail.btns.find(b => b.text === '나중에 정하기')?.id || ''), 700); const gone = !rowOf(await idle(w), 'ops:tax-asks'); await press(w, C('row:ops:tax-vat'), 500);
    const goId = await w.js(`[...document.querySelectorAll('${ROOT} .tl-detail button')].find(b=>b.textContent.trim()==='정하러 가기')?.dataset.c||''`); await press(w, C(goId), 700); const backTo = await look(w);
    check('tax a row put off for later comes back when the amount sends people to it', gone && !!rowOf(backTo, 'ops:tax-asks') && /모르는 거래 정하기/.test(backTo.detail?.h || ''), { gone, goId, h: backTo.detail?.h, rows: backTo.rows.map(r => r.id) });
    const gain = picks.find(p => p.gain); let n1 = n0;
    if (gain) { const side = await w.js(`(()=>{const li=[...document.querySelectorAll('${ROOT} .w-picks li')].find(l=>l.querySelector('b').textContent===${JSON.stringify(gain.t)}),g=li.querySelector('.ef').textContent;return [...li.querySelectorAll('.w-p')].find(b=>g.startsWith(b.textContent.trim()))?.dataset.c||'';})()`); await press(w, C(side), 300); n1 = await poll(() => big(w), n => n < n0, { timeout: 6000 }) || await big(w); }
    check('tax choosing the cheaper answer lowers the amount at once and keeps the place', !!gain && n1 < n0, { gain, n0, n1 });
    // 「따로 판 것」이라고 하면 그 계산서는 다음 것에 견주므로 물음이 하나 더 나올 수 있다. 남은 것이 없을 때까지 고른다
    for (let n = 0; n < 24; n++) {
      const next = await w.js(`[...document.querySelectorAll('${ROOT} .w-picks li')].filter(li=>![...li.querySelectorAll('.w-p')].some(b=>b.getAttribute('aria-pressed')==='true'))[0]?.querySelector('.w-p')?.dataset.c||''`);
      if (!next) break;
      await press(w, C(next), 500);
    }
    const v3 = await poll(() => look(w), v => v.detail?.btns.some(b => b.text === '다 골랐어요'), { timeout: 5000 });
    await shots(w, 'asked', { row: 'ops:tax-asks' });
    await press(w, C(v3.detail.btns.find(b => b.text === '다 골랐어요')?.id || ''), 900);
    const v4 = await idle(w);
    check('tax finishing the questions takes the row off the list', !rowOf(v4, 'ops:tax-asks'), v4.rows.map(r => r.id));

    /* ── 3. 낼 부가세: 막대의 한 줄을 누르면 장부에 그 거래만 선다 ── */
    if (rowOf(v4, 'ops:tax-files')) { await press(w, C('row:ops:tax-files')); const d = await look(w); await press(w, C(d.detail.btns.find(b => b.text === '확인했어요')?.id || ''), 700); }
    await press(w, C('row:ops:tax-vat')); await shots(w, 'vat', { row: 'ops:tax-vat', scroll: 300, light: true });
    await press(w, `${ROOT} button.w-bar:nth-child(2)`, 900);
    const b1 = await poll(() => bookNow(w), v => v?.n > 0, { timeout: 6000 });
    check('tax pressing a step opens the ledger with only those rows', b1?.filter === '부가세 빼 주는 것' && b1.n > 10 && /‹?\s*오늘/.test(b1.bar), b1);
    check('tax the ledger says which half it is showing', await w.js(`/7월부터 12월/.test(document.querySelector('${BOOK} .mo.half[aria-pressed="true"]')?.textContent||'')`), b1);
    await w.js(`document.querySelector('${BOOK} .tb-f button').click()`); await wait(300);
    const b2 = await bookNow(w);
    check('tax the ledger draws only the rows in sight and nothing spills sideways', b2.n > 150 && b2.drawn < 70 && !b2.cut.length, b2);
    for (const [W, H] of [[1440, 940], [1120, 760], [960, 760], [390, 844]]) { w.win.setContentSize(W, H); await wait(500); await settle(w); await capture(w, 'tax-book-' + W); if (W === 1440 || W === 390) { await theme(w, 'day'); await wait(300); await settle(w); await capture(w, `tax-book-${W}-light`); await theme(w, null); await wait(200); } }
    const ex3 = await w.js(`[...document.querySelectorAll('${BOOK} .ex-btns button')].map(b=>{const r=b.getBoundingClientRect();return [b.textContent,Math.round(r.left),Math.round(r.right),b.scrollWidth<=b.clientWidth+1];})`);
    check('tax on a narrow window the three ledger buttons stand in sight', ex3.length === 3 && ex3.every(([, l, r, fits]) => l >= 0 && r <= 390 && fits), ex3);
    await w.js(`document.querySelector('${BOOK} .tr:nth-child(3)').click()`); await wait(400); await settle(w); await capture(w, 'tax-book-390-one');
    check('tax on a narrow window the chosen deal covers the list and goes back', await press(w, BOOK + ' .tb-back') && !(await w.js(`document.querySelector('${BOOK} .tb-d').hidden===false`)), await bookNow(w));
    w.win.setContentSize(1440, 940); await wait(500); await settle(w);
    // 글쇠: 「/」 찾기, Esc 지우기, 방향키, 오른쪽 클릭
    await w.js(`document.querySelector('${BOOK} .tb-rows').focus()`); await key(w, 'Down'); await key(w, 'Down'); await wait(200);
    const k1 = await bookNow(w); await w.js(`document.querySelector('${BOOK} .tb-rows').dispatchEvent(new KeyboardEvent('keydown',{key:'/',bubbles:true,cancelable:true}))`); const k2 = await bookNow(w);
    await w.js(`(()=>{const q=document.querySelector('${BOOK} .tb-q input');q.value='온누리';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`); await wait(250); const k3 = await bookNow(w); await capture(w, 'tax-book-find-1440');
    await key(w, 'Escape'); await wait(250); const k4 = await bookNow(w);
    check('tax the ledger answers arrows, / and Esc', k1.h && k2.focus === '' && k3.n > 0 && k3.n < 20 && k4.n === b2.n && await w.js(`document.activeElement===document.querySelector('${BOOK} .tb-q input')`), { k1: k1.h, k3: k3.n, k4: k4.n, all: b2.n });
    await w.js(`(()=>{const r=document.querySelector('${BOOK} .tr:nth-child(5)'),b=r.getBoundingClientRect();r.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:b.left+200,clientY:b.top+20}));return true;})()`); await wait(250); await capture(w, 'tax-book-menu-1440');
    const menu = await w.js(`[...document.querySelectorAll('${BOOK} .tb-menu button')].map(b=>b.textContent)`); await w.js(`document.querySelector('${BOOK} .tb-menu button').click()`);
    const m1 = await poll(() => bookNow(w), v => !!v?.toast, { timeout: 5000 }); await capture(w, 'tax-book-toast-1440');
    check('tax the right-click menu takes a deal out of the shop and offers to undo it', menu.length === 2 && /개인 돈으로 뺐습니다/.test(m1?.toast || '') && /되돌리기/.test(m1.toast), { menu, m1 });
    await w.js(`document.querySelector('${BOOK} .tb-toast button').click()`); const m2 = await poll(() => bookNow(w), v => /되돌렸습니다/.test(v?.toast || ''), { timeout: 5000 }); check('tax undo puts it back', !!m2, m2);
    // 적기와 내보내기
    await w.js(`[...document.querySelectorAll('${BOOK} .ex-btns button')].find(b=>b.textContent==='프리랜서 보수 적기').click()`); await wait(400); await settle(w);
    await w.js(`(()=>{for(const [k,v] of [['name','김보조'],['work','보조 촬영비'],['pay','300,000']]){const e=document.querySelector('${BOOK} .tb-form [data-k="'+k+'"]');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}return true;})()`); await wait(150); await capture(w, 'tax-book-pay-1440');
    w.win.setContentSize(390, 844); await wait(500); await settle(w); await capture(w, 'tax-book-pay-390'); w.win.setContentSize(1440, 940); await wait(500); await settle(w);
    await w.js(`(()=>{for(const [k,v] of [['name','김보조'],['work','보조 촬영비'],['pay','300,000']]){const e=document.querySelector('${BOOK} .tb-form [data-k="'+k+'"]');if(e)e.value=v;}document.querySelector('${BOOK} .tb-form .btn.go').click();return true;})()`);
    const p1 = await poll(() => bookNow(w), v => v && !v.form && /오늘 목록에 올렸습니다/.test(v.toast), { timeout: 5000 });
    check('tax writing a freelancer fee puts it on the today list', !!p1, p1 || await bookNow(w));
    await w.js(`[...document.querySelectorAll('${BOOK} .ex-btns button')].find(b=>b.textContent==='간편장부로 내보내기').click()`); const ex = await poll(() => bookNow(w), v => /간편장부.*만들/.test(v?.toast || ''), { timeout: 8000 });
    check('tax exporting the simple ledger makes a real file and shows its folder', !!ex && x.opened.some(f => /\.xlsx$/.test(f) && fs.existsSync(f)), { ex: ex?.toast, opened: x.opened.map(f => path.basename(f)) });

    /* ── 4. 보수 보내기 ── */
    await tab(w, 'oneclick'); const v5 = await idle(w), payId = v5.rows.find(r => /^ops:tax-pay-/.test(r.id))?.id || '';
    await press(w, C('row:' + payId)); await shots(w, 'pay', { row: payId, scroll: 300, light: true });
    const d5 = await look(w); await press(w, C(d5.detail.btns.find(b => /카카오톡/.test(b.text))?.id || ''), 700);
    check('tax the pay row copies the words and opens the messenger once', x.talk === 1 && /290,100원을 보내 드립니다/.test(x.copied.at(-1) || ''), { talk: x.talk, copied: x.copied.at(-1) });
    await press(w, C((await look(w)).detail.btns.find(b => b.text === '보냈어요')?.id || ''), 900);
    check('tax saying it was sent takes the row off', !(await idle(w)).rows.some(r => r.id === payId), payId);
  }
  // 앞 흐름이 끝난 자리(여섯 파일을 넣고 여쭌 것을 모두 고르심)를 본체에 바로 만든다
  async function settled() {
    let s = (await tax.act({ do: 'drop', paths: names.map(n => path.join(inbox, n)) })).snap;
    for (let n = 0; n < 24 && s.now.asks.some(q => !q.pick); n++) { const q = s.now.asks.find(a => !a.pick); s = (await tax.act({ do: 'pick', group: q.key, ans: q.a[0], mark: q.mark, key: s.now.key })).snap; }
    await tax.act({ do: 'asked' });
  }
  async function rest(w) {
    /* ── 5. 처음 보는 표 ── */
    await w.js(`(()=>{const tl=document.querySelector('${ROOT} .tl')||document.querySelector('${ROOT}');const dt=new DataTransfer();dt.items.add(new File(['x'],'내가만든표.csv'));tl.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true;})()`);
    const v6 = await poll(() => look(w), v => /칸을 알려 주세요/.test(v.detail?.h || ''), { timeout: 10000 });
    check('tax an unknown table asks which column is which', !!v6?.detail, v6?.detail); await shots(w, 'map', { row: 'ops:tax-files', scroll: 260 });
    await press(w, C(v6.detail?.btns.find(b => b.text === '이 표는 빼기')?.id || ''), 700);

    /* ── 5-0. 처음 보는 모양의 매출 파일: 달마다 얼마로 읽었는지 보이고, 맞는지 한 번 여쭌다. 다르다고 하시면 칸을 다시 고른다 ── */
    const btn = async (label, pause = 800) => press(w, C(await w.js(`[...document.querySelectorAll('${ROOT} .tl-detail button')].find(b=>b.textContent.trim()===${JSON.stringify(label)})?.dataset.c||''`)), pause), due0 = (await tax.snapshot()).now.vat.due;
    await w.js(`(()=>{const tl=document.querySelector('${ROOT} .tl')||document.querySelector('${ROOT}');const dt=new DataTransfer();dt.items.add(new File(['x'],'단말기매출모음.csv'));tl.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true;})()`);
    await poll(() => w.js(`/달마다 읽은 금액/.test(document.querySelector('${ROOT} .tl-detail')?.textContent||'')`), v => v, { timeout: 10000 });
    check('tax the result says how much was read for each month', await w.js(`/12월 33,000원/.test(document.querySelector('${ROOT} .tl-detail')?.textContent||'')`), (await look(w)).detail); await shots(w, 'months', { row: 'ops:tax-files', scroll: 260 });
    await btn('확인했어요'); const q0 = await poll(() => look(w), v => /읽은 금액이 맞나요/.test(v.detail?.h || ''), { timeout: 8000 }); check('tax a file in an unknown shape asks once if the amounts are right', !!q0?.detail?.btns.some(b => b.text === '네, 맞습니다'), q0?.detail); await shots(w, 'sure', { row: 'ops:tax-files', scroll: 200, light: true });
    await press(w, C('row:ops:tax-vat'), 500); check('tax the amount says a file is still waiting to be looked at', await w.js(`/아직 확인하지 않으신 파일 1개/.test(document.querySelector('${ROOT} .tl-detail')?.textContent||'')`), (await look(w)).detail); await capture(w, 'tax-vat-unsure-1440'); await btn('확인하러 가기');
    await btn('금액이 다릅니다'); const q1 = await poll(() => look(w), v => /금액이 든 칸을 다시 골라 주세요/.test(v.detail?.h || ''), { timeout: 8000 }); check('tax saying it is wrong asks for the columns again with the read one chosen', /다시 골라 주세요/.test(q1?.detail?.h || '') && await w.js(`[...document.querySelectorAll('${ROOT} .tl-detail select')].some(s=>/결제금액/.test(s.selectedOptions[0]?.textContent||''))`), q1?.detail); await shots(w, 'again', { row: 'ops:tax-files', scroll: 260 });
    const picked = await w.js(`(()=>{const l=[...document.querySelectorAll('${ROOT} .tl-detail select')].find(s=>/결제금액/.test(s.selectedOptions[0]?.textContent||''));if(!l)return '';l.value=[...l.options].find(o=>/실제금액/.test(o.textContent)).value;l.dispatchEvent(new Event('input',{bubbles:true}));l.dispatchEvent(new Event('change',{bubbles:true}));return l.value;})()`); await wait(300); await btn('이 칸으로 읽기');
    for (let n = 0; n < 4 && !/읽은 금액이 맞나요/.test((await look(w)).detail?.h || ''); n++) { await btn('확인했어요', 500); await press(w, C('row:ops:tax-files'), 400); }
    const q2 = await w.js(`document.querySelector('${ROOT} .tl-detail')?.textContent||''`); check('tax the new column is read and asked once more', !!picked && /330,000원/.test(q2), { picked, q2: q2.slice(0, 300) }); await btn('네, 맞습니다');
    const s9 = await tax.snapshot(); check('tax once they say yes nothing is left to look at and the sales are counted', !s9.doubts.length && !s9.unknown.length && s9.now.vat.due > due0, { doubts: s9.doubts, due0, due: s9.now.vat.due });
    if (rowOf(await idle(w), 'ops:tax-files')) { await press(w, C('row:ops:tax-files'), 400); await btn('확인했어요'); }

    /* ── 5-1. 저절로 읽은 파일도 보셨다고 하실 때까지 알린다 ── */
    const was = x.at, t0 = Date.now(), auto = path.join(down, '사업용신용카드사용내역_새로 받음.csv'); x.at = new Date(t0); await tax.act({ do: 'watch', on: true });
    fs.writeFileSync(auto, '\uFEFF' + F.csv(F.bizCards([['2026-12-18', '모두문구', '444-44-44444', 12000, 1200]]))); const alien = path.join(down, '국민은행_거래내역.csv'); fs.writeFileSync(alien, '\uFEFF' + F.csv(F.bank([['2026-12-17 10:00', '박손님', 0, 700000, 1]])).replace('김가상', '남가상')); for (const f of [auto, alien]) fs.utimesSync(f, new Date(t0 + 60000), new Date(t0 + 60000)); x.at = new Date(t0 + 120000); const read = await tax.tick(); x.at = was; tell();
    const v6b = await poll(() => look(w), v => /알아서 읽은 파일 1개/.test(rowOf(v, 'ops:tax-files')?.title || ''), { timeout: 8000 }); check('tax a file read on its own is told on the list', read === 2 && !!rowOf(v6b, 'ops:tax-files'), v6b?.rows.map(r => [r.id, r.title]));
    await press(w, C('row:ops:tax-files')); check('tax a bank file in another name is not put in but told', await w.js(`/우리 가게 것인지 알 수 없어/.test(document.querySelector('${ROOT} .tl-detail')?.textContent||'')`)); await shots(w, 'auto', { row: 'ops:tax-files', scroll: 260 }); await press(w, C((await look(w)).detail.btns.find(b => b.text === '확인했어요')?.id || ''), 800);
    check('tax saying it was seen takes that row off', !rowOf(await idle(w), 'ops:tax-files')); await tax.act({ do: 'watch', on: false });
    // 넣은 파일은 장부의 거래에서 통째로 빼고 되돌린다
    await press(w, C('row:ops:tax-vat'), 500); await press(w, C((await look(w)).detail.btns.find(b => b.text === '장부 보기')?.id || ''), 900); await poll(() => bookNow(w), v => v?.n > 100, { timeout: 6000 });
    await w.js(`(()=>{const q=document.querySelector('${BOOK} .tb-q input');q.value='모두문구';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`); await wait(300); await w.js(`document.querySelector('${BOOK} .tr')?.click()`); await wait(300);
    const f0 = await bookNow(w); await capture(w, 'tax-book-file-1440'); await w.js(`document.querySelector('${BOOK} .raw button.lnk')?.click()`); const f1 = await poll(() => bookNow(w), v => /장부에서 모두 뺐습니다/.test(v?.toast || ''), { timeout: 6000 }); await capture(w, 'tax-book-file-out-1440');
    await w.js(`document.querySelector('${BOOK} .tb-toast button')?.click()`); const f2 = await poll(() => bookNow(w), v => /되돌렸습니다/.test(v?.toast || '') && v.n === f0.n, { timeout: 6000 });
    check('tax a whole file can be taken out of the ledger and put back', f0.n > 0 && !!f1 && f1.n < f0.n && !!f2, { f0, f1, f2 }); await key(w, 'Escape'); await tab(w, 'oneclick'); await idle(w);

    /* ── 6. 내 가게의 두 구역 ── */
    await tab(w, 'setup'); await poll(() => w.js(`!!document.querySelector('${SHOP} [data-sec="biz"]')`), v => v, { timeout: 6000 });
    const bring = k => w.js(`(()=>{const s=document.querySelector('${SHOP} [data-sec="${k}"]');let a=s.parentElement;while(a&&!(/auto|scroll/.test(getComputedStyle(a).overflowY)&&a.scrollHeight>a.clientHeight+1))a=a.parentElement;if(a)a.scrollTop+=s.getBoundingClientRect().top-a.getBoundingClientRect().top-24;return s.textContent;})()`), moneyText = await bring('money');
    await wait(300); await capture(w, 'tax-shop-1440'); check('tax My Store shows the half year and who the business is', /남은 돈/.test(moneyText) && /\(예상\)/.test(moneyText), moneyText);
    await press(w, `${SHOP} [data-sh="tax:open"]`, 600); await bring('biz'); await wait(200); await capture(w, 'tax-shop-form-1440');
    w.win.setContentSize(390, 844); await wait(500); await bring('biz'); await wait(200); await capture(w, 'tax-shop-form-390'); w.win.setContentSize(1440, 940); await wait(400);
    await w.js(`(()=>{const s=document.querySelector('${SHOP} [data-sec="biz"]'),f=[...s.querySelectorAll('input,select')];const to=f.find(n=>(n.name||n.id||n.dataset.key||'').includes('to'))||f.at(-1);to.value='tax@example.com';return f.length;})()`);
    await press(w, `${SHOP} [data-sh="tax:save"]`, 900); const biz = await bring('biz'); check('tax saving the accountant address folds the form', /tax@example\.com/.test(biz), biz);

    /* ── 7. 신고하는 달 ── */
    x.at = new Date(2027, 0, 12, 10, 0, 0); tell(); await tab(w, 'oneclick');
    const v7 = await poll(() => look(w), v => v.rows.some(r => r.id === 'ops:tax-file'), { timeout: 10000 });
    check('tax in January the filing row stands near the top', !!v7 && v7.rows.findIndex(r => r.id === 'ops:tax-file') < 3, v7?.rows.map(r => r.id));
    await press(w, C('row:ops:tax-file')); await shots(w, 'file', { row: 'ops:tax-file', scroll: 320, light: true });
    const d7 = await look(w), go7 = d7.detail?.btns.find(b => /메일 쓰기/.test(b.text))?.id || '', hit7 = await press(w, C(go7), 300); await poll(() => look(w), () => x.urls.some(u => u.startsWith('mailto:')), { timeout: 6000 }); const d8 = await look(w);
    const made = x.opened.at(-1), list = made && fs.existsSync(made) && fs.statSync(made).isDirectory() ? fs.readdirSync(made) : [];
    check('tax making the filing pack writes three files and opens a letter to the accountant', list.length === 3 && x.urls.some(u => /^mailto:tax@example\.com/.test(u)), { list, urls: x.urls.map(u => u.slice(0, 60)), go7, hit7, detail: d8.detail, focus: await w.js(`document.activeElement?.dataset?.c||document.activeElement?.tagName||''`) });
    await capture(w, 'tax-file-sent-1440');
    const self = await w.js(`[...document.querySelectorAll('${ROOT} .w-choice .w-p')].find(b=>b.textContent==='직접 신고하기')?.dataset.c||''`); await press(w, C(self), 600); await shots(w, 'self', { row: 'ops:tax-file', scroll: 380 });
    const copyId = await w.js(`document.querySelector('${ROOT} .w-copy')?.dataset.c||''`); await press(w, C(copyId), 400);
    check('tax pressing a cell marks it as copied', await w.js(`!!document.querySelector('${ROOT} .w-copy .ck')`), copyId);
    /* ── 8. 문을 연 달을 몰라 세금이 더 나온 간이과세자 ── */
    await tax.act({ do: 'kind', kind: 'simple', all: true }); await tax.act({ do: 'rate', rate: 15 }); tell(); await wait(600); await idle(w);
    if (!(await look(w)).detail) await press(w, C('row:ops:tax-file'));
    const ask8 = await poll(() => w.js(`(()=>{const s=document.querySelector('${ROOT} [data-field="tax:born"]');return s&&{n:s.options.length,last:s.options[s.options.length-1].text,wide:s.scrollWidth<=s.clientWidth+1,say:/7월에 처음 파셔서/.test(document.querySelector('${ROOT}').textContent)};})()`), v => !!v, { timeout: 6000 });
    check('tax asks the opening month only when guessing it made the tax larger', !!ask8 && ask8.n === 9 && ask8.last === '2025년이나 그 전' && ask8.say, ask8); await shots(w, 'born', { row: 'ops:tax-file', scroll: 420, light: true });
    await w.js(`(()=>{const s=document.querySelector('${ROOT} [data-field="tax:born"]');if(!s)return false;s.value='2026-01';for(const t of ['input','change'])s.dispatchEvent(new Event(t,{bubbles:true}));return true;})()`);
    const done8 = await poll(async () => ({ gone: await w.js(`!document.querySelector('${ROOT} [data-field="tax:born"]')`), due: await big(w) }), v => v.gone && v.due === 0, { timeout: 6000 }); check('tax choosing the opening month recounts at once and stops asking', !!done8?.gone && done8.due === 0, done8);
  }
  async function deck() {
    /* ── 9. 한 장씩 보기: 처음 켠 사장님의 장부 줄이 유주의 카드로 서고, 이어서 할 줄로 카드가 넘어간다 ── */
    for (const y of wins.splice(0)) y.win.destroy();
    tax.close(); x.at = new Date(2026, 11, 19, 15, 0, 0); tax = open1('userData2');
    const { w: k } = await enter('deck'), dk = v => `${ROOT} [data-dk="${v}"]`;
    const card = () => k.js(`(()=>{const at0=document.querySelector('${ROOT}'),r=at0?.closest('[data-tl]')||at0?.querySelector('[data-tl]'),p=r?.querySelector('.tl-detail');if(!r)return null;const vis=n=>!!n&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden';const t=n=>(n?.textContent||'').replace(/\\s+/g,' ').trim();return {row:(p?.querySelector('.dk-bar .btn')?.dataset.c||'').split(':').slice(1,3).join(':'),phase:r.dataset.deck||'',look:r.dataset.look||'',who:t(p?.querySelector('.dk-who')),at:t(p?.querySelector('.dk-at')),h:t(p?.querySelector('.d-h')),big:[...(p?.querySelectorAll('.btn.big')||[])].filter(vis).map(t),btns:[...(p?.querySelectorAll('.dk-bar .btn')||[])].filter(vis).map(b=>({id:b.dataset.c,text:t(b)})),more:vis(p?.querySelector('.dk-more')),open:r.hasAttribute('data-more'),picks:[...(p?.querySelectorAll('.w-picks li')||[])].length,did:t(r.querySelector('.td-slip.on .td-did')),say:t(r.querySelector('.or-say, .or-bub')),wide:p?p.scrollWidth>p.clientWidth+1:false,thin:[...(p?.querySelectorAll('.w-picks li>:first-child,.w-bar>:first-child')||[])].filter(n=>vis(n)&&n.clientWidth<110).length,dim:(()=>{const b=p?.querySelector('.w-due');if(!b)return false;const l=c=>(c.match(/[\\d.]+/g)||[]).slice(0,3).reduce((s,v,i)=>s+v*[.299,.587,.114][i],0);return Math.abs(l(getComputedStyle(b).backgroundColor)-l(getComputedStyle(b.querySelector('.v')).color))<110;})(),cut:p?[...p.querySelectorAll('.d-wrap *')].filter(n=>vis(n)&&n.scrollWidth>n.clientWidth+1&&getComputedStyle(n).overflowX!=='visible'&&!n.matches('.w-sheet,select,input,textarea')).map(n=>n.className||n.tagName):[]};})()`);
    const dropOn = names => k.js(`(()=>{const tl=document.querySelector('${ROOT} .tl')||document.querySelector('${ROOT}');const dt=new DataTransfer();for(const n of ${JSON.stringify(names)})dt.items.add(new File(['x'],n));tl.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));return true;})()`);
    const cards = async (name, scroll = 0) => { for (const [W, H] of [[1440, 940], [390, 844]]) { k.win.setContentSize(W, H); await wait(900); await settle(k); await capture(k, `tax-card-${name}-${W}`); if (scroll) { await k.js(`(()=>{const p=document.querySelector('${ROOT} .tl-detail');p.scrollTop=${scroll};return true;})()`); await wait(200); await capture(k, `tax-card-${name}-${W}-b`); await k.js(`(()=>{document.querySelector('${ROOT} .tl-detail').scrollTop=0;return true;})()`); } } k.win.setContentSize(1440, 940); await wait(700); await settle(k); };
    const hit = async (sel, pause = 700) => { await wait(520); return press(k, sel, pause); };
    const go9 = await poll(card, v => v?.phase === 'hello', { timeout: 20000 }); await wait(1800); await capture(k, 'tax-card-hello-1440');
    await k.js(`document.querySelector('${dk('start')}').click()`); await wait(900);
    let c0 = await card(); for (let n = 0; n < 8 && !/홈택스|통장 파일/.test(c0?.h || ''); n++) { await k.js(`document.querySelector('${dk('next')}')?.click()`); await wait(700); c0 = await card(); }
    check('tax card one at a time shows the files row as a card with one big button', go9?.phase === 'hello' && c0.phase === 'card' && c0.who === '유주' && c0.big.join() === '파일 고르기' && c0.btns.length === 1 && c0.more && !c0.wide && !c0.thin && !c0.dim && !c0.cut.length, c0);
    await cards('first', 260);
    await k.js(`document.querySelector('${dk('more')}').click()`); await wait(300); const c1 = await card();
    check('tax card the rest unfolds with one pass for today and one for the month', c1.open && c1.btns.filter(b => /넘기기/.test(b.text)).map(b => b.text).sort().join() === '오늘은 넘기기,이번 달은 넘기기' && new Set(c1.btns.map(b => b.id)).size === c1.btns.length, c1.btns); await capture(k, 'tax-card-first-more-1440');
    await dropOn(names); const c2 = await poll(card, v => /장부가 채워졌습니다/.test(v?.h || ''), { timeout: 20000 });
    check('tax card dropping files keeps the same card and says what was read', c2?.phase === 'card' && c2.who === '유주' && /모르는 거래/.test(c2.big[0] || '') && !c2.wide && !c2.thin && !c2.dim && !c2.cut.length, c2); await cards('read', 320);
    // 「더 하기」를 펴 단추 줄이 높아져도 자판으로 간 자리가 그 뒤에 가리지 않는다
    const under = await k.js(`(()=>{const p=document.querySelector('${ROOT} .tl-detail'),bar=p.querySelector('.dk-bar'),l=[...p.querySelectorAll('.d-wrap button,.d-wrap input,.d-wrap select')].filter(n=>!n.closest('.dk-bar')&&n.getClientRects().length).at(-1);if(!l)return null;p.scrollTop=0;l.focus();const a=l.getBoundingClientRect(),b=bar.getBoundingClientRect();const r={gap:Math.round(b.top-a.bottom),bar:Math.round(b.height),t:l.textContent.trim()};p.scrollTop=0;return r;})()`);
    check('tax card a control reached by keyboard stays above the unfolded buttons', !!under && under.gap >= 0, under);
    await hit(C(c2.btns.find(b => /정하기/.test(b.text))?.id || ''), 900); const c3 = await card();
    check('tax card the next thing to do comes up as its own card and no other button is made big before the answers', /모르는 거래 정하기/.test(c3?.h || '') && c3.picks > 2 && !c3.big.length && c3.more && !c3.wide && !c3.thin && !c3.dim && !c3.cut.length, c3); await cards('asks', 300);
    // 아주 낮은 창에서는 카드 머리가 낮아진다. 금액 띠도 따라 올라가 그 사이로 글이 비치지 않는다
    k.win.setContentSize(800, 453); await wait(900); await settle(k); const low = await k.js(`(()=>{const p=document.querySelector('${ROOT} .tl-detail');p.scrollTop=300;const a=p.querySelector('.dk-top').getBoundingClientRect(),b=p.querySelector('.w-due').getBoundingClientRect();return {head:Math.round(a.height),gap:Math.round(b.top-a.bottom)};})()`);
    await capture(k, 'tax-card-asks-low'); check('tax card on a very low window the amount stays right under the head', low.head === 46 && low.gap <= 0, low); k.win.setContentSize(1440, 940); await wait(900); await settle(k);
    for (let n = 0; n < 24; n++) { const next = await k.js(`[...document.querySelectorAll('${ROOT} .w-picks li')].filter(li=>![...li.querySelectorAll('.w-p')].some(b=>b.getAttribute('aria-pressed')==='true'))[0]?.querySelector('.w-p')?.dataset.c||''`); if (!next) break; await press(k, C(next), 450); }
    const c4 = await poll(card, v => v?.big.includes('다 골랐어요'), { timeout: 5000 }); check('tax card after the last answer the big button finishes it', c4?.big.join() === '다 골랐어요', c4); await capture(k, 'tax-card-asked-1440');
    await wait(520); await press(k, C(c4.btns.find(b => b.text === '다 골랐어요')?.id || ''), 250); const c5 = await poll(card, v => v?.phase === 'cheer', { timeout: 4000, every: 60 }); await capture(k, 'tax-card-cheer-1440');
    check('tax card finishing the answers is told as one thing done', c5?.phase === 'cheer' && /모르는 거래/.test(c5.did), c5);
    let c6 = await poll(card, v => v?.phase === 'card', { timeout: 8000 }); for (let n = 0; n < 8 && !/부가세/.test(c6?.h || ''); n++) { await k.js(`document.querySelector('${dk('next')}')?.click()`); await wait(700); c6 = await card(); }
    check('tax card the tax to pay stands as a card', /부가세/.test(c6?.h || '') && c6.big.join() === '확인했어요' && !c6.wide && !c6.thin && !c6.dim && !c6.cut.length, c6); await cards('vat', 320);
    await dropOn(['내가만든표.csv']); const c7 = await poll(card, v => /칸을 알려 주세요/.test(v?.h || ''), { timeout: 10000 }); check('tax card a file dropped on another card brings the files card forward', !!c7 && c7.who === '유주' && !c7.wide, c7); await cards('map', 260);
    x.at = new Date(2027, 0, 12, 10, 0, 0); tell(); await wait(1500);
    let c8 = await card(); for (let n = 0; n < 16 && c8?.row !== 'ops:tax-file'; n++) { await k.js(`(()=>{const p=document.querySelector('${dk('prev')}'),n=document.querySelector('${dk('next')}');(${n}<8&&p&&!p.disabled?p:n)?.click();return true;})()`); await wait(700); c8 = await card(); }
    check('tax card in January the filing stands as a card', c8?.row === 'ops:tax-file' && c8.who === '유주' && c8.big.length === 1 && !c8.wide && !c8.thin && !c8.dim && !c8.cut.length, c8); await cards('file', 320);
    const own = await k.js(`[...document.querySelectorAll('${ROOT} .w-choice .w-p')].find(b=>b.textContent==='직접 신고하기')?.dataset.c||''`); await press(k, C(own), 600); const c9 = await card();
    check('tax card filing by oneself lists the numbers to copy inside the card', c9?.row === 'ops:tax-file' && !c9.wide && !c9.thin && !c9.cut.length && await k.js(`document.querySelectorAll('${ROOT} .w-cells .w-copy').length>2`), c9); await cards('self', 380);
  }

  /* 장부에 붙는 갈래의 자리: 오늘의 줄, 볼 것과 판, 「적기」, 적는 칸, 거래에 서는 말. 본보기 갈래로 넓은 창과 좁은 창, 낮과 밤을 본다 */
  async function seam(w) {
    const say = r => { if (r.ok !== true) throw Error('SEAM ' + r.message); return r; };
    for (const [i, [name, g, date]] of [['조명 스탠드와 우산형 확산판', 252000, '2026-12-11'], ['촬영용 접이식 테이블', 1240000, '2026-11-27'], ['무선 리모컨', 38000, '2026-11-02'], ['배경지 거치대', 96000, '2026-09-18']].entries()) say(await tax.act({ do: 'demo.add', id: 'q' + i, way: 'buy', name, g, date }));
    fs.writeFileSync(path.join(inbox, 'a.png'), 'png'); tell();
    const fits = () => w.js(`(()=>{const r=document.querySelector(${JSON.stringify(BOOK)}),W=innerWidth,H=innerHeight,on=n=>n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden',box=n=>n.getBoundingClientRect();if(!r||!on(r))return null;
      const small=!!r.querySelector('.tb')?.dataset.narrow,zones=[...r.querySelectorAll('.tb-m,.tb-v,.tb-top,.tb-l,.tb-p,.tb-d,.tb-foot')].filter(on),press=[...r.querySelectorAll('button,input,select')].filter(n=>on(n)&&!n.closest('.lane'));
      return {zones:zones.map(n=>n.className.split(' ')[0]),wide:zones.filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.className),out:press.filter(n=>box(n).left<-1||box(n).right>W+1).map(n=>n.textContent||n.dataset.k),
        cut:press.filter(n=>n.tagName==='BUTTON'&&n.scrollWidth>n.clientWidth+1).map(n=>n.textContent),low:press.filter(n=>n.tagName==='BUTTON'&&!n.classList.contains('lnk')&&box(n).height<30).map(n=>n.textContent+box(n).height),
        over:zones.filter(a=>zones.some(b=>{if(a===b||a.contains(b)||b.contains(a)||small&&(a.matches('.tb-d')||b.matches('.tb-d')))return false;const p=box(a),q=box(b);return Math.min(p.right,q.right)-Math.max(p.left,q.left)>1&&Math.min(p.bottom,q.bottom)-Math.max(p.top,q.top)>1;})).map(n=>n.className)};})()`);
    const good = v => !!v && !v.wide.length && !v.out.length && !v.cut.length && !v.over.length;
    const sizes = async (name, list = [[1440, 940], [1120, 760], [960, 760], [390, 844]]) => { const seen = []; for (const [W, H] of list) { w.win.setContentSize(W, H); await wait(450); await settle(w); await capture(w, `tax-part-${name}-${W}`); const v = await fits(); if (!good(v)) seen.push([W, v]); if (W === 1440 || W === 390) { await theme(w, 'day'); await wait(260); await settle(w); await capture(w, `tax-part-${name}-${W}-light`); await theme(w, null); await wait(160); } } w.win.setContentSize(1440, 940); await wait(450); await settle(w); check(`tax part ${name} fits at every width`, !seen.length, seen); };
    const labels = q => w.js(`[...document.querySelectorAll('${BOOK} ${q}')].filter(n=>n.getClientRects().length).map(n=>n.textContent.trim())`), hit = async (label, q = 'button', pause = 450) => { const ok = await w.js(`(()=>{const l=[...document.querySelectorAll('${BOOK} ${q}')].filter(n=>n.getClientRects().length&&!n.disabled&&(n.getAttribute('aria-label')||n.textContent).trim()===${JSON.stringify(label)});if(!l.length)return false;l[0].click();return true;})()`); await wait(pause); await settle(w); return ok; };
    const v0 = await poll(() => look(w), v => v.rows.some(r => r.id === 'ops:tax-demo-list'), { timeout: 15000 }); check('tax part the row of a part stands on the today list', !!v0, v0?.rows.map(r => r.id));
    await press(w, C('row:ops:tax-demo-list')); await shots(w, 'part-row', { row: 'ops:tax-demo-list', light: true });
    const lines = await w.js(`(()=>{const l=[...document.querySelectorAll('${ROOT} .w-list li')].map(li=>({k:li.children[0]?.getBoundingClientRect(),m:li.querySelector('.m,.t,b')?.getBoundingClientRect(),go:li.querySelector('.go')?.getBoundingClientRect(),h:li.getBoundingClientRect().height}));const mid=n=>{const g=document.createRange();g.selectNodeContents(n);return g.getClientRects()[0].bottom;},off=Math.max(...[...document.querySelectorAll('${ROOT} .w-list li')].map(li=>Math.abs(mid(li.querySelector('.k'))-mid(li.querySelector('b')))));return {off,n:l.length,left:new Set(l.map(x=>Math.round(x.k?.left||0))).size,go:new Set(l.map(x=>Math.round(x.go?.right||0))).size};})()`);
    check('tax part the lines of a list keep one left edge and one button edge', lines.n === 4 && lines.left === 1 && lines.go === 1 && lines.off <= 1, lines);
    await press(w, C((await look(w)).detail.btns.find(b => b.text === '모두 보기')?.id || ''), 900);
    check('tax part the row opens its page in the ledger', (await labels('.tb-v [aria-pressed="true"]')).join() === '비품' && /올해 산 비품 1,626,000원/.test(await w.js(`document.querySelector('${BOOK} .tb-p')?.textContent||''`)), await labels('.tb-v button')); await sizes('page');
    await hit('사진 보기'); check('tax part pressing a line shows its picture beside the cells', await w.js(`(()=>{const n=document.querySelector('${BOOK} .w-photo img');return !!n&&n.complete&&n.naturalWidth>0&&n.getBoundingClientRect().height>120;})()`), await labels('.tb-p button')); await sizes('photo');
    await hit('적기'); const menu = await labels('.tb-menu button'); await capture(w, 'tax-part-tools-1440'); check('tax part three or more things to write fold into one button', menu.join() === '거래 적기,프리랜서 보수 적기,비품 적기,비품 사진 붙이기', menu);
    const inView = await w.js(`(()=>{const b=document.querySelector('${BOOK} .tb-menu').getBoundingClientRect();return b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight;})()`); check('tax part that menu opens inside the window', inView);
    await hit('비품 적기'); await w.js(`(()=>{for(const [k,v] of [['name','삼각대'],['g','89000']]){const e=document.querySelector('${BOOK} .tb-form [data-k="'+k+'"]');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}return true;})()`); await sizes('form');
    await w.js(`document.querySelector('${BOOK} .tb-form .btn.go').click()`); const t1 = await poll(() => bookNow(w), v => /「삼각대」를 적었습니다/.test(v?.toast || ''), { timeout: 6000 }); await capture(w, 'tax-part-saved-1440'); check('tax part writing one lands on its page and says so', !!t1 && /1,715,000원/.test(await w.js(`document.querySelector('${BOOK} .tb-p')?.textContent||''`)), t1);
    await hit('거래'); await w.js(`(()=>{const q=document.querySelector('${BOOK} .tb-q input');q.value='삼각대';q.dispatchEvent(new Event('input',{bubbles:true}));return true;})()`); await wait(300); await w.js(`document.querySelector('${BOOK} .tr')?.click()`); await wait(350); await sizes('deal'); check('tax part a deal says which part it came from and offers its button', (await labels('.tb-d .told')).join() === '비품 기록에서 지우기', await labels('.tb-d button'));
    w.win.setContentSize(390, 844); await wait(500); await settle(w); await hit('적기'); await capture(w, 'tax-part-tools-390'); const small = await w.js(`(()=>{const b=document.querySelector('${BOOK} .tb-menu').getBoundingClientRect();return {ok:b.width>0&&b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight,b:[b.left,b.top,b.right,b.bottom]};})()`); check('tax part on a narrow window the menu opens inside the window', small.ok, small); await key(w, 'Escape'); w.win.setContentSize(1440, 940); await wait(400);
  }

  try {
    if (part === 'rest' || part === 'part') await settled();
    if (part === 'part') await seam((await enter()).w);
    else if (part !== 'card') { const e = await enter(); if (part !== 'rest') await day(e); if (part !== 'day') await rest(e.w); }
    if (!part || part === 'card') await deck();
    check('tax no console error and no outside request during the flow', consoleErrors.length === errs0 && blockedRequests.length === blocked0, { consoleErrors: consoleErrors.slice(errs0), blocked: blockedRequests.slice(blocked0) });
  } finally {
    for (const y of wins) { try { if (!y.win.isDestroyed()) y.win.destroy(); } catch { /* 이미 닫힌 창 */ } }
    ipcMain.removeHandler('orb-qa-tax'); tax.close();
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }
};
