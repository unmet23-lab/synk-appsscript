'use strict';
/* 「가게 업무」 방을 실제 브라우저에서 확인한다(2026-12-22). 화면은 renderer/solio-work-*.mjs 그대로이고, 뒤에는 진짜 본체(src/solio-ops-host.cjs)를 임시 폴더에 붙인다.
     node desktop/tools/solio-work-browser-qa.cjs <결과 폴더> [walk,looks,light,narrow,ask,askLight,askNarrow,change,changeLow,changeNarrow,piece,pieceLight,pieceLow,pieceNarrow,hours,hoursLight,hoursLow,hoursNarrow,week,weekLow,weekNarrow,rule,ruleLow,ruleNarrow,cycle,cycleNarrow,repeat,repeatNarrow]
   walk는 빈 가게에서 문의를 붙여 넣어 견적을 만들고, 보내고, 확정하고, 돈을 받고, 건네고, 되돌리는 한 바퀴를 눌러 본다. 나머지는 여러 처지의 주문을 심어 화면마다 넘침과 잘림을 재고 그림을 남긴다.
   change는 조건 바꾸기, 나눠 받기, 수정 횟수, 늦어질 때, 거래 명세, 살 재료, 가격 제안을 차례로 눌러 본다(Low는 가장 작은 창 960x680).
   piece는 일부만 건네기, 남은 것 하지 않기, 환불, 취소하기 전의 셈, 더 받은 돈, 한 번에 받은 돈 나눠 적기, 재료 주문, 장부 사본, 월말 정산, 깎아 주기와 남는 돈을 눌러 본다.
   week는 요일마다 값이 다른 가게에서 받는 날을 고칠 때와 되는 시간을 고를 때 그날의 값이 들어오는 것을 눌러 본다.
   rule은 준비시간이 모자란 때와 한도가 찬 날을 이미 약속했다고 하고 그대로 만들고 확정하는 것과, 가격표의 더하는 돈을 품목 더하기에서 고르는 것을 눌러 본다.
   hours는 영업시간을 적지 않은 가게가 새 견적에서 바로 적고 되는 시간을 받는 것과, 글로 적어 둔 옛 줄이 자료 탭의 칸으로 옮겨 오는 것을 눌러 본다.
   그림에는 화면 전체가 보이므로 결과 폴더는 .tmp나 git이 무시하는 자리에 둔다. playwright는 저장소 뿌리의 것을 쓴다(작업 사본이면 SYNK_ROOT로 공용 작업본을 가리킨다) */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const main = process.env.SYNK_ROOT || path.resolve(__dirname, '../..');
const { 화면시험, 닫기 } = require(path.join(main, 'tools/lib/화면시험.cjs'));
const { chromium } = require(path.join(main, 'node_modules/playwright'));
const { CANON, FOLDER, shop, seed, mail, phone, replyText } = require('../tests/fixtures/solio-work-shop.cjs');
const renderer = path.resolve(__dirname, '../renderer'), assets = path.resolve(__dirname, '../assets');
const out = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'solio-work-qa')), parts = (process.argv[3] || 'walk,looks,light,narrow,ask,askLight,askNarrow,change,changeLow,changeNarrow,piece,pieceLight,pieceLow,pieceNarrow,hours,hoursLight,hoursLow,hoursNarrow,week,weekLow,weekNarrow,rule,ruleLow,ruleNarrow').split(',');
const CSS = ['launcher.css', 'orb-face.css', 'solio-lobby.css', 'solio-oneclick-hub.css', 'solio-today-list.css', 'solio-places.css', 'solio-work.css'];

/* 휴대폰 연결의 기한은 본체가 진짜 시계로 센다. 시험 가게의 시계(2026-12-22 09:00)에 맞춰 둔다 */
const real = Date.now, gap = real() - new Date(2026, 11, 22, 9).getTime();
Date.now = () => real() - gap;
/* 휴대폰 한 대를 여러 화면이 함께 쓰므로 한 번에 하나씩 연결한다 */
let turn = Promise.resolve();
const alone = fn => (turn = turn.then(fn, fn));

const errors = [];
async function open(browser, s, { width = 1440, height = 900, light = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, permissions: ['clipboard-read', 'clipboard-write'], hasTouch: width < 500 });
  // 다른 일이 많은 PC에서는 첫 화면이 10초를 넘기기도 한다
  context.setDefaultTimeout(20000);
  context.setDefaultNavigationTimeout(60000);
  await context.route('**/*', route => {
    const u = new URL(route.request().url()), name = decodeURIComponent(u.pathname);
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `<!doctype html><html lang="ko" data-theme="${light ? 'day' : 'night'}"><meta charset="utf-8">${CSS.map(f => `<link rel="stylesheet" href="/renderer/${f}">`).join('')}<style>html,body{margin:0;height:100%}#portal-entry{position:fixed;inset:0}</style><body><div id="portal-entry"><div class="orb-stage" data-places data-lobby="oneclick" data-lobby-theme="${light ? 'light' : 'dark'}"><section class="room room-work" data-room="solio-work" aria-label="가게 업무"></section></div></div></body></html>` });
    const file = name.startsWith('/renderer/') ? path.join(renderer, name.slice(10)) : name.startsWith('/assets/') ? path.join(assets, name.slice(8)) : '';
    if (file && fs.existsSync(file)) return route.fulfill({ path: file, contentType: file.endsWith('.mjs') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'font/woff2' });
    if (!name.endsWith('favicon.ico')) errors.push(`없는 파일: ${name}`);
    return route.fulfill({ status: 404, body: '' });
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(s.clock.at);
  page.on('pageerror', e => errors.push(`페이지 오류: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(`콘솔 오류: ${m.text()}`); });
  await page.exposeFunction('opsSnapshot', () => s.api.snapshot());
  await page.exposeFunction('opsRun', a => s.api.run(a));
  await page.goto('https://solio.test/');
  await page.evaluate(async () => {
    const { createWorkRoom } = await import('/renderer/solio-work-room.mjs');
    window.said = [];
    window.room = createWorkRoom(document.querySelector('.room-work'), { api: () => ({ snapshot: window.opsSnapshot, run: window.opsRun }), onAction: (n, a) => window.said.push(a.act), now: () => Date.now() });
    window.room.show({ account: 'qa', target: null });
  });
  await page.locator('.wk .wk-top').waitFor();
  await page.waitForFunction(() => document.querySelector('.wk .wk-hd,.wk .wk-row'));
  await page.evaluate(() => document.fonts.ready.then(() => 0));
  const btn = (name, box = '.wk') => page.locator(box).getByRole('button', { name, exact: true }).first();
  const settle = () => page.waitForFunction(() => !document.querySelector('.wk[aria-busy]'));
  /* 넘침, 겹침, 숫자 말고 남은 영문이나 빈 값을 재고 그림을 남긴다 */
  async function look(name) {
    await settle();
    await page.evaluate(() => Promise.race([Promise.allSettled(document.getAnimations().map(a => a.finished)), new Promise(ok => setTimeout(ok, 1500))]).then(() => 0));
    const bad = await page.evaluate(() => {
      const root = document.querySelector('.wk'), seen = [], r = root.getBoundingClientRect();
      for (const el of root.querySelectorAll('*')) {
        if (!el.checkVisibility?.() || el.closest('svg')) continue;
        const b = el.getBoundingClientRect(), css = getComputedStyle(el);
        if (b.width && (b.right > r.right + 1 || b.left < r.left - 1) && !el.closest('.wk-tabs')) seen.push(`밖으로 나감: ${el.tagName}.${el.className} ${Math.round(b.left)}~${Math.round(b.right)}`);
        if (el.matches('.wk-detail,.wk-in,.wk-pan,.wk-do,.wk-fs,.wk-tab,.wk-top,.wk-foot') && el.scrollWidth > el.clientWidth + 2) seen.push(`가로 넘침: .${el.className} ${el.clientWidth} < ${el.scrollWidth}`);
        if (el.matches('select') && css.boxShadow !== 'none') seen.push(`고르는 칸의 테두리가 두 겹: ${el.dataset.f}`);
        if (el.matches('.wk-b') && el.scrollWidth > el.clientWidth + 1 && css.whiteSpace !== 'nowrap') seen.push(`단추 글 잘림: ${el.textContent}`);
      }
      const toast = root.querySelector('.wk-toast')?.getBoundingClientRect(), detail = root.querySelector('.wk-detail')?.getBoundingClientRect();
      if (toast && detail?.height && detail.bottom > toast.top + 1 && detail.right > toast.left && detail.left < toast.right) seen.push(`알림이 자세히를 덮음: ${Math.round(toast.top)} < ${Math.round(detail.bottom)}`);
      for (const el of root.querySelectorAll('.wk-menu,.wk-toast')) { const b = el.getBoundingClientRect(); if (b.top < r.top || b.bottom > r.bottom + 1) seen.push(`위아래로 잘림: .${el.className} ${Math.round(b.top)}~${Math.round(b.bottom)} (창 ${Math.round(r.height)})`); }
      // 만들기 전에 여쭙는 칸은 한눈에 들어올 크기면 단추까지 합계 줄 위로 올라와 있어야 한다
      const ask = root.querySelector('.wk-detail [data-pan="ask"]'), sum = root.querySelector('.wk-detail .wk-do.wk-sum')?.getBoundingClientRect();
      if (ask && sum && ask.getBoundingClientRect().height < sum.top - detail.top - 24) for (const el of ask.querySelectorAll('button')) if (el.getBoundingClientRect().bottom > sum.top + 1) seen.push(`여쭙는 단추가 합계 줄에 가림: ${el.textContent}`);
      const text = root.innerText;
      for (const w of ['undefined', 'null', 'NaN', '[object', '·', '—']) if (text.includes(w)) seen.push(`글에 ${w}: ${text.slice(Math.max(0, text.indexOf(w) - 24), text.indexOf(w) + 24)}`);
      if (root.querySelectorAll('.wk-detail .wk-go').length > 1) seen.push(`노란 단추 ${root.querySelectorAll('.wk-detail .wk-go').length}개: ${[...root.querySelectorAll('.wk-detail .wk-go')].map(x => x.textContent).join(' / ')}`);
      return [...new Set(seen)];
    });
    for (const x of bad) errors.push(`${name} ${width}${light ? ' 밝게' : ''}: ${x}`);
    await page.screenshot({ path: path.join(out, `${name}-${width}${light ? '-light' : ''}.png`) });
  }
  const tab = async name => { await page.locator('.wk .wk-tabs').getByRole('tab', { name: new RegExp(`^${name}`) }).click(); await settle(); };
  const pick = async (text, nth = 0) => { await page.locator('.wk .wk-row').filter({ hasText: text }).nth(nth).click(); await settle(); };
  const more = async name => { await btn('더 하기').click(); await page.locator('.wk .wk-menu').getByRole('menuitem', { name, exact: true }).click(); await settle(); };
  return { page, context, btn, look, tab, pick, more, settle, click: async (name, box) => { await btn(name, box).click(); await settle(); }, at: f => page.locator(`.wk [data-f="${f}"]`), field: (label, box = '.wk .wk-detail') => page.locator(box).getByLabel(label).first(), head: () => page.locator('.wk .wk-hd h2').innerText(), toast: () => page.locator('.wk .wk-toast').innerText() };
}

/* 빈 가게에서 주문 하나를 끝까지: 글을 붙여 넣기부터 건네기, 되돌리기까지 */
async function walk(browser) {
  const s = shop('walk'), v = await open(browser, s), { page } = v;
  try {
    assert.equal(await v.head(), '받은 문의를 붙여 넣어 주세요', '주문이 없으면 새 견적부터 연다');
    await v.look('w1-empty');
    await page.evaluate(() => navigator.clipboard.writeText('안녕하세요 딸기 케이크 1호 1개 12월 24일 오후 3시에 가능할까요?'));
    await v.at('q:new|text').click();
    await page.keyboard.press('Control+v');
    await page.waitForFunction(() => document.querySelector('[data-f="q:new|price"]').value === '42,000');
    assert.deepEqual([await v.at('q:new|date').inputValue(), await v.at('q:new|time').inputValue(), await v.at('q:new|count').inputValue()], ['2026-12-24', '15:00', '1']);
    await v.look('w2-read');
    await page.keyboard.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('.wk-kk')?.textContent !== '새 견적');
    await v.look('w3-made');
    const go = () => page.locator('.wk .wk-detail .wk-go').first();
    assert.equal(await go().innerText(), '견적 글 복사');
    await go().click();
    await v.settle();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(text, /딸기 케이크 1호/);
    assert.match(text, /https:\/\/synk\.im\/shift\/solio\/confirm\/#/);
    await page.waitForFunction(() => document.querySelector('.wk-detail .wk-go')?.textContent === '보냈어요');
    await go().click();
    await v.settle();
    await v.look('w4-sent');
    await v.click('이대로 하겠대요');
    assert.match(await v.toast(), /예약을 확정했습니다/);
    await v.look('w5-booked');
    await go().click();
    await v.settle();
    assert.match(await v.toast(), /42,000원 받았다고 적었습니다/);
    // 되돌리기는 알림의 단추로도, Ctrl Z로도 된다
    await page.locator('.wk .wk-toast button').click();
    await v.settle();
    await page.waitForFunction(() => /받았어요/.test(document.querySelector('.wk-detail .wk-go')?.textContent || ''));
    await v.click('일부만 받았어요');
    await v.field('이번에 받은 돈').fill('20000');
    await v.look('w6-part');
    await page.keyboard.press('Control+Enter');
    await v.settle();
    assert.match(await v.toast(), /20,000원/);
    s.to(24, 14);
    await page.clock.setFixedTime(s.clock.at);
    await page.evaluate(() => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id: '', seq: 1 } }); });
    await page.waitForFunction(() => document.querySelector('.wk-kk')?.textContent.includes('오늘') || document.querySelector('.wk-hd h2')?.textContent.includes('오늘') || /건넸어요/.test(document.querySelector('.wk-detail .wk-go')?.textContent || ''));
    await v.look('w7-day');
    await go().click();
    await v.settle();
    assert.match(await v.toast(), /22,000원 받고 건넸다고/);
    await v.look('w8-done');
    const rows = await s.studio('open').then(r => r.model.daily.ledger.rows);
    assert.deepEqual([rows[0].paid, rows[0].step, rows[0].delivered], [42000, 'done', true]);
    console.log('한 바퀴 통과');
  } catch (e) {
    await page.screenshot({ path: path.join(out, 'w-error.png') }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
async function looks(browser, o, mobile) {
  const s = shop('looks', FOLDER);
  await seed(s);
  const v = await open(browser, s, o), n = o.width < 900, { page } = v;
  const back = async () => { if (n && await page.locator('.wk button.wk-back').isVisible()) await page.locator('.wk button.wk-back').click(); };
  const see = async (name, text, nth) => { await back(); await v.pick(text, nth); await v.look(name); };
  try {
    await v.look('a0-first');
    if (n) { await back(); await v.look('a1-list'); }
    for (const [name, text] of [['a2-late', '건넸는지'], ['a3-today', '15:00 건네기'], ['a4-change', '조건 바꿔'], ['a5-quiet', '다시 연락'], ['a6-unsent', '견적 보내기'], ['a7-booked', '내일 11:00'], ['a8-wait', '어제 보냄'], ['b3-heard', '답 확인하기'], ['b4-due', '남은 돈 확인하기'], ['b5-owing', '받기로 함'], ['b6-done', '11월 24일 건넴']]) if (await page.locator('.wk .wk-row').filter({ hasText: text }).count()) await see(name, text); else errors.push(`${name}: 「${text}」 줄이 없다`);
    await see('a9-prep', '내일 준비');
    await see('b1-off', '취소');
    await back();
    await v.pick('12월 19일 건넴, 회사 간식');
    await v.click('든 비용 적기');
    await v.field('재료비').fill('26000');
    await v.field('만드는 데 걸린 시간').fill('90');
    await v.look('b7-cost');
    await back();
    await v.pick('내일 11:00');
    await v.more('손님 고치기');
    await v.look('b8-memo');
    await alone(async () => {
      await back();
      await v.pick('견적 보내기');
      await v.more('휴대폰에서 다시 보기');
      await v.look('p1-phone');
      await v.click('우리 가게 Wi-Fi에서 QR 열기');
      await page.locator('.wk svg.wk-qr').waitFor();
      await v.look('p2-qr');
      const { key, pin } = await mobile.join();
      await v.field('여섯 자리 번호').fill(pin);
      await v.look('p3-pin');
      await v.click('이 휴대폰이 맞아요');
      await page.getByText('휴대폰에 견적이 열렸습니다').waitFor();
      const sent = await mobile.ask('/answer', key, { decision: 'approve', amount: 32000, image: '' });
      assert.equal(sent.code, 200);
      await v.btn('이대로 넣기').waitFor();
      await v.look('p4-got');
      await v.click('넣지 않기');
      await v.click('파일로 옮기기');
      await v.look('p5-file');
    });
    await back();
    await v.click('새 견적');
    await v.at('q:new|text').fill('치즈 케이크 1호 12월 27일 오후 2시 2개 급하게 부탁드려요');
    await v.at('q:new|text').blur();
    await page.waitForTimeout(900);
    await v.look('b2-quote');
    await v.click('되는 시간 보기');
    await v.look('b9-slots');
    await v.tab('돈');
    await v.look('c1-cash');
    if (!n) { await v.click('나갈 돈 적기'); await v.look('c2-event'); await v.click('닫기'); }
    for (const [name, text] of [['c3-profit', '손익'], ['c4-trend', '매출 변화'], ['c5-price', '가격 바꿔'], ['c6-trial', '바꾸기 전'], ['c7-rush', '급행료'], ['c8-goal', '이번 달 목표'], ['c9-week', '지난주'], ['d8-rate', '견적 성사율'], ['d9-fixed', '다달이 나가는 돈']]) await see(name, text);
    await back();
    await v.pick('이번 달 목표');
    await v.click('목표 고치기');
    await v.look('c0-target');
    await back();
    await v.tab('자주 하는 일');
    await v.look('d1-routine');
    await see('d2-later', '작업대');
    await see('d3-lesson', '주문');
    await back();
    await v.click('새로 만들기');
    await v.look('d4-new');
    for (const [name, text] of [['d5-job', '되풀이하는 할 일'], ['d6-lesson', '매주 만드는 보고서'], ['d7-recipe', '한 번에 저장하는 버튼']]) { await page.locator('.wk .wk-big').filter({ hasText: text }).click(); await v.settle(); await v.look(name); await back(); await v.click('새로 만들기'); }
    await back();
    await v.tab('자료');
    await v.look('e1-data');
    for (const [name, text] of [['e2-folder', '업무 폴더'], ['e3-prices', '가격표'], ['e4-bookings', '예약'], ['e5-stock', '재고'], ['e6-people', '손님']]) await see(name, text);
    await page.locator('.wk .wk-ev').filter({ hasText: '단골 01' }).getByRole('button', { name: '고치기' }).click();
    await v.look('e8-person');
    const cards = page.locator('.wk .wk-list .wk-grp').nth(1).locator('.wk-row');
    for (let i = 0; i < Math.min(3, await cards.count()); i++) { await back(); await cards.nth(i).click(); await v.look(`e7-card${i}`); }
    console.log(`${o.width}${o.light ? ' 밝게' : ''} 화면 통과`);
  } catch (e) {
    await page.screenshot({ path: path.join(out, `look-error-${o.width}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
/* 조건에 돈 이야기가 있는 견적: 확정하기 전에 들어왔는지 나중에 받는지 고른다. 확인 주소에서 온 답을 붙여 넣을 때도 같다 */
async function asks(browser, o) {
  const s = shop('asks', FOLDER);
  await s.run({ action: 'connect' });
  const v = await open(browser, s, o), { page } = v;
  const back = async () => { if (o.width < 900 && await page.locator('.wk button.wk-back').isVisible()) await page.locator('.wk button.wk-back').click(); };
  try {
    let seq = 0;
    const asked = async date => {
      const { model } = await s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 1, date, time: '10:00', terms: '예약금 10,000원 입금 뒤 제작, 잔금은 받는 날 계산', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' }), one = model.orders.at(-1);
      await s.daily('ledger', { id: one.id, version: one.version, approved: true, op: 'sent' });
      await page.evaluate(([id, n]) => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id, seq: `m${n}` } }); }, [one.id, seq++]);
      await page.waitForFunction(() => document.querySelector('.wk-kk')?.textContent === '답 기다리는 중');
      await v.settle();
      return one;
    };
    await asked('2026-12-30');
    await v.click('이대로 하겠대요');
    await v.look('g1-money');
    await v.click('돈이 들어왔어요, 예약 확정');
    assert.match(await v.toast(), /예약을 확정했습니다/);
    const typed = await asked('2026-12-31');
    await v.click('확인 주소에서 온 답 붙여 넣기');
    await v.at(`reply:${typed.id}|text`).fill(replyText(typed, (await s.studio('link', { id: typed.id, version: typed.version })).response.link));
    await v.click('답 확인하기');
    await v.btn('나중에 받기로 했어요, 예약 확정').waitFor();
    await v.look('g2-reply');
    // 업무 폴더를 바꾸면 앞에서 보던 주문이 어디 있는지 주문 탭이 알린다
    s.move('둘째 가게 자료');
    await back();
    await v.tab('자료');
    await v.pick('업무 폴더');
    await v.click('다른 폴더로 바꾸기');
    await back();
    await v.tab('주문');
    await v.look('g3-away');
    await v.click('그 주문 보기');
    await v.look('g4-elsewhere');
    console.log(`${o.width}${o.light ? ' 밝게' : ''} 돈 조건과 폴더 통과`);
  } catch (e) {
    await page.screenshot({ path: path.join(out, `ask-error-${o.width}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
/* 본체에 주문을 심고, 심은 주문이나 돈, 자료의 줄을 바로 여는 손 */
function hands(s) {
  const rows = async () => (await s.studio('open')).model.daily.ledger.rows, one = async f => (await rows()).find(f), key = r => ({ id: r.id, version: r.version, approved: true });
  const booked = async (over = {}, paid = null) => {
    const { model } = await s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-30', time: '11:00', terms: '초는 두 개', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '', ...over }), x = model.orders.at(-1);
    await s.studio('accept', { ...key(x), manual: true, paymentChecked: true });
    if (paid !== null) await s.daily('ledger', { ...key(x), op: 'payment', paid, due: '' });
    return x;
  };
  const on = v => {
    const { page } = v;
    let seq = 0;
    const go = async (tab, id) => { await page.evaluate(([tab, id, n]) => { window.room.hide(); window.room.show({ account: 'qa', target: { tab, id, seq: `t${n}` } }); }, [tab, id, seq++]); if (tab === 'orders' && id !== 'new') await page.waitForFunction(id => document.querySelector('.wk [data-row][aria-current]')?.dataset.row === id, id); await v.settle(); };
    const yellow = async () => { await page.locator('.wk .wk-detail .wk-go').first().click(); await v.settle(); };
    const fill = async (at, value) => { await v.at(at).fill(value); await v.at(at).blur(); await v.settle(); };
    return { go, yellow, fill };
  };
  return { rows, one, key, booked, on };
}
/* 견적과 달라진 뒤의 일들. 처지마다 그림을 남기고, 끝에 적힌 값이 맞는지 본다 */
async function pieces(browser, o) {
  const many = { ...CANON, essence: { products: '쿠키 상자, 딸기 케이크', pricing: '쿠키 상자 3,000원;딸기 케이크 1호 42,000원;영업시간: 09:00~18:00;최소 준비시간: 1시간;시간당 제작 한도: 60개;휴무일: 일요일' } };
  const s = shop('pieces', { 원가: '메뉴,재료,사용수량,매입수량,매입금액,단위\n딸기 케이크 1호,생크림,300,500,6000,g\n딸기 케이크 1호,딸기,200,1000,18000,g\n딸기 케이크 1호,제과용 고급 무염 버터,120,450,9800,g\n', 재고: '재료,현재고,단위\n생크림,0.5,kg\n딸기,0.1,kg\n제과용 고급 무염 버터,60,g\n' }, many), { rows, key, booked, on } = hands(s);
  await s.run({ action: 'connect' });
  for (const [code, memo] of [['회사 간식 담당', '매달 마지막 주에 주문'], ['단골 01', '']]) await s.daily('ledger', { op: 'customer', code, memo, edit: false });
  const link = (x, code) => s.daily('ledger', { ...key(x), op: 'link', code }), one = async x => (await rows()).find(r => r.id === x.id);
  const box = await booked({ item: '쿠키 상자', price: 3000, count: 24, date: '2026-12-22', time: '15:00', terms: '' }, 72000), cakes = await booked({ count: 2, date: '2026-12-22', time: '14:00' }), late = await booked({ date: '2026-12-26' }), cut = await booked({ count: 2, date: '2026-12-29' }, 84000), stop = await booked({ date: '2026-12-31' }, 20000);
  await s.daily('ledger', { ...key(cakes), op: 'deliver', date: '2026-12-22', rest: true });
  for (const x of [late, cakes]) await link(x, '회사 간식 담당');
  const more = await booked({ item: '회사 송년회에서 나눠 드릴 쿠키 상자 묶음', price: 3000, count: 30, date: '2026-12-28', time: '10:00', terms: '' });
  await link(more, '회사 간식 담당');
  const v = await open(browser, s, o), { page } = v, { go, yellow, fill } = on(v), n = o.width < 900;
  try {
    // 일부만 건네기, 남은 것 하지 않기
    await go('orders', box.id);
    await v.more('일부만 건넸어요');
    await v.look('k1-partly');
    await fill(`partly:${box.id}|q0`, '10');
    await v.look('k2-partly');
    await v.click('일부만 건넸다고 적기');
    await v.look('k3-left');
    await v.more('남은 것은 안 하기로 했어요');
    await v.look('k4-rest');
    await v.at(`restOff:${box.id}|back`).check();
    await v.click('남은 것 없이 끝내기');
    await v.look('k5-closed');
    assert.equal((await one(box)).amount, 30000);
    // 일부 환불, 거래 명세와 월말 정산
    await go('orders', cakes.id);
    await v.more('일부 환불했어요');
    await v.look('k6-back');
    await v.click('환불했다고 적기');
    await v.look('k7-returned');
    assert.equal((await one(cakes)).amount, 42000);
    await v.more('거래 명세와 월말 정산');
    await page.waitForFunction(() => /모두 1건/.test(document.querySelector('.wk-pan')?.textContent || ''));
    await v.at('bill:회사 간식 담당|kind').selectOption('monthEnd');
    await page.waitForFunction(() => /정산/.test(document.querySelector('.wk-pan .wk-dr, .wk-pan pre, .wk-pan')?.textContent || ''));
    await v.look('k8-close');
    // 취소하기 전의 셈
    await go('orders', stop.id);
    await v.more('주문 취소');
    await v.click('이미 쓴 돈이 있으면 얼마가 남는지 보기');
    await fill(`cancel:${stop.id}|back`, '10000');
    await fill(`cancel:${stop.id}|spent`, '30000');
    await v.look('l1-cancel');
    // 바꾼 금액보다 더 받은 돈
    await go('orders', cut.id);
    await v.more('조건 바꾸기');
    await fill(`q:edit:${cut.id}|count`, '1');
    await v.look('l2-less');
    await v.click('바뀐 견적 만들기');
    await yellow();
    await v.click('이대로 하겠대요');
    await v.look('l3-excess');
    await yellow();
    await v.look('l4-agreed');
    assert.deepEqual([(await one(cut)).amount, (await one(cut)).paid], [42000, 42000]);
    // 한 번에 받은 돈 나눠 적기
    await go('orders', late.id);
    await v.more('여러 주문 돈을 한 번에 받았어요');
    await v.look('m1-share');
    await fill('m:collect|amount', '100000');
    await v.look('m2-share');
    await v.at('m:collect|sure').check();
    await v.click('이렇게 나눠 적기');
    await v.look('m3-shared');
    assert.deepEqual([(await one(late)).paid, (await one(more)).paid], [42000, 58000]);
    // 재료 주문
    await go('data', 'stock');
    await v.look('n1-buy');
    await v.click('주문했어요');
    await v.look('n2-order');
    await v.click('주문했다고 적기');
    await v.look('n3-ordered');
    await v.click('받았어요');
    await v.look('n4-got');
    await v.click('아직이요');
    await v.look('n5-added');
    // 장부 사본
    await go('data', 'backup');
    await page.waitForFunction(() => /남겨 둔 사본/.test(document.querySelector('.wk-detail')?.textContent || ''));
    await v.click('지금 사본 만들기');
    await page.waitForFunction(() => /직접 만든 사본/.test(document.querySelector('.wk-detail')?.textContent || ''));
    await v.look('p1-backup');
    await page.locator('.wk .wk-ev').filter({ hasText: '직접 만든 사본' }).getByRole('button', { name: '되돌리기', exact: true }).click();
    await v.look('p2-restore');
    // 깎아 주기와 얼마 남는지 보기
    await go('orders', 'new');
    for (const [k, x] of [['item', '딸기 케이크 1호'], ['count', '3'], ['date', '2026-12-30'], ['time', '15:00']]) await fill(`q:new|${k}`, x);
    await v.click('할인, 조건, 시안 더 적기');
    await v.at('q:new|cut').check();
    await fill('q:new|cutMin', '3');
    await fill('q:new|cutPrice', '39000');
    await v.click('얼마 남는지 보기');
    for (const [k, x] of [['cost', '60000'], ['minutes', '150'], ['hour', '15000']]) await fill(`q:new|${k}`, x);
    await v.look('q1-keep');
    await v.click('견적 만들기');
    await v.look('q2-tier');
    if (n) await page.locator('.wk button.wk-back').click();
    await v.look('q3-list');
    console.log(`${o.width}x${o.height || 900}${o.light ? ' 밝게' : ''} 견적과 달라진 뒤 통과`);
  } catch (e) {
    await page.screenshot({ path: path.join(out, `piece-error-${o.width}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
/* 확정한 뒤에 벌어지는 일들. 본체에 심은 주문 하나씩을 골라 더 하기에서 연다 */
async function changes(browser, o) {
  const s = shop('change', { ...FOLDER, 원가: '메뉴,재료,사용수량,매입수량,매입금액,단위\n딸기 케이크 1호,생크림,300,500,6000,g\n딸기 케이크 1호,딸기,200,1000,18000,g\n치즈 케이크 1호,생크림,150,500,6000,g\n', 재고: '재료,현재고,단위\n생크림,0.5,kg\n딸기,1,kg\n' });
  await seed(s);
  const { rows, one, key, booked, on } = hands(s);
  for (const r of (await rows()).filter(r => r.item === '치즈 케이크 1호' && r.step === 'done' && !r.expense)) await s.daily('growth', { ...key(r), op: 'cost', material: 30000, minutes: 60, revision: 0, hour: 12000, extra: 0 });
  const v = await open(browser, s, o), n = o.width < 900, { page } = v;
  const { go, yellow } = on(v);
  try {
    // 조건 바꾸기: 메뉴, 채워진 칸, 바뀌는 것, 더한 줄, 답 기다림, 확정
    const a = await booked({}, 20000);
    await go('orders', a.id);
    await v.btn('더 하기').click();
    await v.look('h1-menu');
    await page.keyboard.press('Escape');
    // 화면을 크게 보거나 창이 낮으면 메뉴가 방보다 길다. 그래도 맨 아래 줄까지 밀어서 누를 수 있어야 한다
    await page.setViewportSize({ width: o.width, height: 420 });
    await v.btn('더 하기').click();
    await page.keyboard.press('ArrowUp');
    await v.look('h1-menu-low');
    const last = page.locator('.wk .wk-menu button').last();
    assert.equal(await last.innerText(), '주문 취소');
    assert.equal(await last.evaluate(el => { const x = el.getBoundingClientRect(); return document.elementFromPoint(x.left + 30, x.top + x.height / 2) === el; }), true, '낮은 창에서도 맨 아래 줄을 누를 수 있다');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: o.width, height: o.height });
    await v.more('조건 바꾸기');
    await v.look('h2-edit');
    const q = k => v.at(`q:edit:${a.id}|${k}`);
    await q('count').fill('2');
    await q('time').fill('14:00');
    await v.click('품목 더하기');
    await q('x0.item').fill('치즈 케이크 1호');
    await v.click('비용 더하기');
    await q('x1.item').fill('배송비');
    await q('x1.price').fill('4000');
    await q('x1.price').blur();
    await v.look('h3-lines');
    await v.click('바뀐 견적 만들기');
    await v.look('h4-limit');
    await q('count').fill('1');
    await q('count').blur();
    await v.click('바뀐 견적 만들기');
    await v.look('h4-hold');
    await yellow();
    await v.look('h5-copied');
    await v.click('이대로 하겠대요');
    await v.look('h6-agreed');
    // 메일로 보낸 바꾼 조건에 답이 온 주문
    const b = await booked({ date: '2026-12-31', source: '메일' }, 0);
    await s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 2, date: '2026-12-31', time: '11:00', terms: '초는 두 개', image: '', rush: false, rate: 0, leadMinutes: null, source: '메일', checkedDifference: '', ...key(b), amend: true, replace: true });
    const { link } = (await s.studio('link', { id: b.id, version: 2 })).response;
    mail(s, 'T9', '발신', new Date(2026, 11, 22, 9, 10), link);
    mail(s, 'T9', '수신', new Date(2026, 11, 22, 9, 40), '네, 두 개로 부탁드립니다. 주차 되나요?');
    s.to(22, 10);
    await page.clock.setFixedTime(s.clock.at);
    await go('orders', b.id);
    await v.look('h7-heard');
    // 나눠 받기
    const c = await booked({ item: '웨딩 케이크', price: 480000, date: '2027-01-16', time: '10:00', terms: '' });
    await go('orders', c.id);
    await v.more('나눠 받기');
    await v.look('i1-plan');
    await v.field('중도금도 받기').check();
    await v.at(`plan:${c.id}|midOn`).fill('2027-01-05');
    await v.at(`plan:${c.id}|midOn`).blur();
    await v.look('i2-three');
    await v.click('이렇게 나눠 받기');
    await v.look('i3-split');
    // 고쳐 달라는 말을 세기
    await v.more('수정 요청 적기');
    await v.look('i4-base');
    await v.at(`revision:${c.id}|free`).fill('1');
    await v.at(`revision:${c.id}|price`).fill('10000');
    await v.click('이렇게 정하기');
    await v.click('한 번 고쳤어요');
    await v.more('수정 요청 적기');
    await v.look('i5-over');
    await v.click('한 번 더 고쳤어요');
    await v.look('i6-extra');
    await v.more('수정 요청 적기');
    await v.click('횟수 바로잡기');
    await v.look('i7-fix');
    // 늦어질 때
    await go('orders', a.id);
    await v.more('늦어질 것 같아요');
    await page.waitForFunction(() => /12월 30일 수요일 15:00/.test(document.querySelector('.wk-pan')?.textContent || ''));
    await v.look('j1-delay');
    // 거래 명세, 같은 조건으로 새 견적
    const d = await one(r => r.code === '동네 꽃집' && r.done === '2026-12-08');
    await go('orders', d.id);
    await v.more('거래 명세와 월말 정산');
    await page.waitForFunction(() => /모두 1건/.test(document.querySelector('.wk-pan')?.textContent || ''));
    await v.look('j2-bill');
    await v.click('같은 조건으로 새 견적');
    await v.look('j3-again');
    await v.click('만들지 않기');
    await go('data', 'people');
    await page.locator('.wk .wk-ev').filter({ hasText: '동네 꽃집' }).getByRole('button', { name: '거래 명세', exact: true }).click();
    await page.waitForFunction(() => /모두 1건/.test(document.querySelector('.wk-pan')?.textContent || ''));
    await v.look('j4-person');
    // 살 재료, 가격 제안
    await go('data', '');
    if (n) await page.locator('.wk button.wk-back').click().catch(() => {});
    await v.look('j5-list');
    await v.pick('재고');
    await v.look('j6-buy');
    await go('money', '');
    if (n) await page.locator('.wk button.wk-back').click().catch(() => {});
    await v.pick('가격 바꿔');
    await v.look('j7-raise');
    if (await v.btn('셈해 보기').count()) { await v.click('셈해 보기'); await v.look('j8-try'); }
    console.log(`${o.width}x${o.height} 바꾸기 화면 통과`);
  } catch (e) {
    await page.screenshot({ path: path.join(out, `change-error-${o.width}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
/* 영업시간을 한 번만 적는 칸: 새 견적에서 바로 적기, 자료 탭에서 고치기 */
async function hours(browser, o) {
  const bare = shop('hours-bare', FOLDER, { ...CANON, essence: { ...CANON.essence, pricing: '' } }), old = shop('hours-old', FOLDER), v = await open(browser, bare, o), w = await open(browser, old, o), n = o.width < 500;
  try {
    // 좁은 창에서는 목록이 먼저 선다
    await v.page.evaluate(() => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id: 'new', seq: 'h1' } }); });
    await v.at('q:new|text').fill('이번 주 토요일 4시에 쿠키 상자 세 개 받을 수 있을까요?');
    await v.page.waitForFunction(() => document.querySelector('[data-f="q:new|count"]').value === '3');
    assert.deepEqual([await v.at('q:new|date').inputValue(), await v.at('q:new|time').inputValue()], ['2026-12-26', '16:00']);
    await v.look('m1-read');
    // 손으로 고친 칸은 새로 붙인 글보다 앞세우되 지켰다고 말한다. 손대지 않은 칸은 새 글을 따른다
    await v.at('q:new|time').fill('17:30');
    // 글이 때를 말했어도 하나로 정하지 못했으면(7시는 아침인지 저녁인지 모른다) 지킨 값을 말없이 두지 않는다
    await v.at('q:new|text').fill('죄송해요, 이번 주 토요일 7시로 쿠키 상자 두 개 부탁드려요');
    await v.page.waitForFunction(() => document.querySelector('[data-f="q:new|count"]').value === '2');
    assert.deepEqual([await v.at('q:new|date').inputValue(), await v.at('q:new|time').inputValue()], ['2026-12-26', '17:30']);
    assert.match(await v.page.locator('.wk').innerText(), /시각은 직접 적으신 값을 그대로 두었습니다/);
    await v.look('m1-unsure');
    await v.at('q:new|text').fill('죄송해요, 이번 주 금요일 2시에 쿠키 상자 네 개로 부탁드려요');
    await v.page.waitForFunction(() => document.querySelector('[data-f="q:new|count"]').value === '4');
    assert.deepEqual([await v.at('q:new|date').inputValue(), await v.at('q:new|time').inputValue()], ['2026-12-25', '17:30']);
    assert.match(await v.page.locator('.wk').innerText(), /시각은 직접 적으신 값을 그대로 두었습니다/);
    await v.look('m1-kept');
    await v.click('되는 시간 보기');
    await v.look('m2-empty');
    await v.at('d:hours|open').fill('10:00');
    await v.at('d:hours|close').fill('19:00');
    await v.at('d:hours|w0').click();
    await v.at('d:hours|w1').click();
    await v.at('d:hours|lead').selectOption('24');
    await v.click('영업시간 저장');
    await v.look('m3-miss');
    assert.equal(await v.page.evaluate(() => document.activeElement.dataset.f), 'd:hours|max', '빠진 칸으로 옮겨 간다');
    await v.at('d:hours|max').fill('8');
    await v.page.keyboard.press('Control+Enter');
    await v.page.waitForFunction(() => /받을 수 있는 시간/.test(document.querySelector('.wk-pan')?.textContent || ''));
    await v.look('m4-found');
    await v.click('영업시간 고치기');
    assert.equal(await v.head(), '영업시간');
    await v.at('d:hours|day').fill('2026-12-31');
    await v.click('더하기');
    await v.at('d:hours|day').fill('2027-01-01');
    await v.click('더하기');
    await v.look('m5-edit');
    await v.click('영업시간 저장');
    assert.match(await v.toast(), /영업시간을 저장했습니다/);
    await v.look('m6-saved');
    // 글로 적어 둔 옛 줄이 있던 가게
    await w.tab('자료');
    if (n) await w.page.locator('.wk button.wk-back').click().catch(() => {});
    await w.look('n1-list');
    await w.pick('영업시간');
    await w.look('n2-old');
    await w.at('d:hours|max').fill('12');
    await w.click('영업시간 저장');
    await w.look('n3-old-saved');
    console.log(`${o.width}x${o.height || 900} 영업시간 통과`);
  } catch (e) {
    for (const [i, x] of [v, w].entries()) await x.page.screenshot({ path: path.join(out, `hours-error-${o.width}-${i}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); await w.context.close(); bare.done(); old.done(); }
}
/* 요일마다 값이 다른 가게: 받는 날을 고치면 그날의 값이 들어오고 커서는 그 칸에 남는다. 까닭은 가격 칸 바로 아래에서 가려지지 않고 보인다.
   되는 시간을 고르다 값이 바뀌면 보시고 나서 만들고, 손으로만 적은 견적도 그날의 값을 여쭙는다 */
async function week(browser, o) {
  const s = shop('week', FOLDER, { identity: { industry: '사진관' }, essence: { products: '가족사진, 프로필', pricing: '가족사진 250,000원;주말 가족사진 300,000원;프로필 100,000원;영업시간: 09:00~18:00;최소 준비시간: 4시간;휴무일: 일요일' } });
  const v = await open(browser, s, o), see = () => Promise.all(['item', 'price', 'date'].map(k => v.at(`q:new|${k}`).inputValue())), price = x => v.page.waitForFunction(p => document.querySelector('[data-f="q:new|price"]').value === p, x), at = () => v.page.evaluate(() => document.activeElement.dataset.f);
  try {
    await v.page.evaluate(() => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id: 'new', seq: 'w1' } }); });
    await v.at('q:new|text').fill('안녕하세요, 가족사진 예약하고 싶어요');
    await price('250,000');
    await v.at('q:new|date').focus();
    await v.at('q:new|date').fill('2026-12-26');
    await price('300,000');
    assert.deepEqual([...await see(), await at()], ['주말 가족사진', '300,000', '2026-12-26', 'q:new|date']);
    assert.match(await v.page.locator('[id="n-q:new|price"]').innerText(), /가격은 가격표의 「주말 가족사진」 것을 넣었습니다/);
    // 날짜를 고치는 그 자리에서 까닭이 보인다. 화면 밖에 있거나 머리나 아래 단추에 가려지지 않는다
    assert.ok(await v.page.evaluate(() => { const n = document.getElementById('n-q:new|price'), r = n.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 4, r.top + r.height / 2); return r.top >= 0 && r.bottom <= innerHeight && (hit === n || n.contains(hit)); }), '까닭이 가려졌다');
    await v.look('w1-weekend');
    await v.at('q:new|date').fill('2026-12-28');
    await price('250,000');
    assert.deepEqual(await see(), ['가족사진', '250,000', '2026-12-28']);
    await v.click('모두 비우기');
    await v.at('q:new|text').fill('27일 일요일 오후 2시에 가족사진 예약할게요');
    await price('300,000');
    await v.click('견적 만들기');
    await v.page.waitForFunction(() => /이때는 됩니다/.test(document.querySelector('.wk').innerText));
    await v.look('w2-slots');
    await v.page.locator('.wk button').filter({ hasText: /^12월 28일/ }).first().click();
    await price('250,000');
    await v.settle();
    assert.deepEqual([...await see(), await at()], ['가족사진', '250,000', '2026-12-28', 'q:new|price'], '바뀐 값을 먼저 보신다');
    await v.look('w3-moved');
    await v.click('견적 만들기');
    await v.page.waitForFunction(() => /아직 안 보낸 견적/.test(document.querySelector('.wk').innerText));
    await v.look('w4-made');
    await v.page.evaluate(() => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id: 'new', seq: 'w5' } }); });
    for (const [k, x] of [['item', '가족사진'], ['date', '2026-12-26'], ['time', '14:00']]) await v.at(`q:new|${k}`).fill(x);
    assert.deepEqual(await see(), ['가족사진', '250,000', '2026-12-26']);
    await v.click('견적 만들기');
    await v.page.waitForFunction(() => /받는 날의 가격은 가격표의 「주말 가족사진」 300,000원입니다/.test(document.querySelector('.wk').innerText));
    await v.look('w5-ask');
    await v.click('가격표대로 고치기');
    await v.page.waitForFunction(() => /300,000원/.test(document.querySelector('.wk-detail').innerText) && !document.querySelector('[data-f="q:new|price"]'));
    console.log(`${o.width}x${o.height || 900} 요일마다 다른 값 통과`);
  } catch (e) {
    await v.page.screenshot({ path: path.join(out, `week-error-${o.width}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
// 같은 가게에서 진행해도 예치금 사용은 새 입금이 아니며 정기 주문과 일반 재주문은 별개다.
async function creditAndRepeat({a,b,go,fill,apply,row,rows,v,size}){
  const {page}=v;
  const detail=()=>page.locator('.wk-detail').innerText();
  const money=async(o,op,amount,ref)=>{
    const prefix='care:'+o.id+':'+op+'|';
    await fill(prefix+'ref',ref);await fill(prefix+'amount',String(amount));
    assert.ok(await page.locator('.wk [data-pan="care"] .wk-go').isDisabled());
    await apply();
  };
  await go('orders',b.id);
  await v.click('예치금 받기');
  await money(b,'creditIn',20000,'TEST-1');
  assert.equal((await row(b)).credit,20000);
  await go('orders',a.id);
  assert.match(await detail(),/있는 예치금은 지금 이 주문에 쓸 수 있습니다/);
  await v.click('예치금 쓰기');
  await money(a,'creditUse',15000,'TEST-2');
  assert.equal((await row(a)).credit,5000);
  assert.equal((await row(a)).paid,57000);
  assert.match(await detail(),/57,000원, 예치금에서 쓴 15,000원 포함/);
  await v.click('예치금 반환');
  await money(a,'creditBack',5000,'TEST-3');
  assert.equal((await row(a)).credit,0);
  assert.equal((await row(b)).credit,0);
  console.log(size.width+' 예치금 동의, 다른 주문 사용, 차액 반환 통과');
  await go('orders',b.id);await v.click('정기 주문 설정');await apply();
  const monthly=async()=> (await row(b)).monthly;
  assert.equal((await monthly()).date,'2027-01-24');
  const again='q:again:'+b.id+'|',regular=page.getByRole('button',{name:'같은 조건으로 새 견적',exact:true});
  const openNext=page.getByRole('button',{name:/1월 24일.*견적 열기/}),recurring='q:monthly:2027-01:'+b.id+'|';
  await openNext.click();await v.settle();
  assert.equal(await v.at(recurring+'date').inputValue(),'2027-01-24');
  await fill(recurring+'date','2027-01-25');
  await fill('s|q','딸기');
  assert.equal(await page.locator('.wk [data-row][aria-current]').getAttribute('data-row'),b.id);
  assert.equal(await v.at(recurring+'date').inputValue(),'2027-01-25');
  await v.click('모든 주문 보기');
  assert.equal(await v.at(recurring+'date').inputValue(),'2027-01-25');
  await go('orders',b.id);
  if(await regular.count())await v.click('같은 조건으로 새 견적');else await v.more('같은 조건으로 새 견적');
  assert.equal(await v.at(again+'date').inputValue(),'');
  await fill(again+'date','2027-01-19');await fill(again+'time','10:00');
  await v.click('견적 만들기');
  assert.equal((await monthly()).used,false);
  const first=(await rows()).find(x=>x.date==='2027-01-19');
  assert.ok(first&&!first.confirmed);
  await go('orders',b.id);
  await openNext.click();await v.settle();
  assert.equal(await v.at(recurring+'date').inputValue(),'2027-01-25');
  assert.match(await detail(),/1월 정기 견적/);
  await v.click('견적 만들기');assert.ok((await monthly()).used);
  const issued=(await rows()).find(x=>x.date==='2027-01-25');assert.ok(issued&&!issued.confirmed);
  await go('orders',b.id);
  assert.equal(await openNext.count(),0);
  assert.match(await detail(),/회차의 견적을 만들었습니다/);
  console.log(size.width+' 일반 재주문과 정기 견적 분리, 날짜 변경과 중복 차단 통과');
}

// cycle,cycleNarrow는 주문 변경과 환불, repeat,repeatNarrow는 예치금과 다음 달 견적을 확인한다.
async function cycle(browser, size, follow=false) {
  const s = shop('cycle', { 원가: '메뉴,재료,사용수량,매입수량,매입금액,단위\n딸기 케이크 1호,딸기,100,100,3000,g\n', 재고: '재료,현재고,단위\n딸기,0,g\n' });
  const { key, booked, rows, on } = hands(s);
  await s.run({action:'connect'});
  const code='간식 담당', a=await booked({count:2,date:'2026-12-26'},42000), b=await booked({date:'2026-12-24'},42000);
  const save=input=>s.daily('ledger',{...input,approved:true});
  await save({op:'customer',code,memo:'',edit:false});
  for(const o of [a,b])await save({...key(o),op:'link',code});
  await save({...key(a),op:'part',date:'2026-12-22',qty:[1],nextDate:a.date,nextTime:a.time});
  await save({...key(b),op:'deliver',date:'2026-12-22'});
  await save({op:'buy',item:'딸기',unit:'g',qty:'100',ref:'B1',eta:'2026-12-30'});
  const v=await open(browser,s,size),{go,fill}=on(v),{page}=v;
  const row=async o=>(await rows()).find(x=>x.id===o.id);
  const apply=async()=>{await page.locator('.wk [data-pan="care"] .wk-ck').last().click();await page.locator('.wk [data-pan="care"] .wk-go').click();await v.settle();};
  try{
    if(follow)return await creditAndRepeat({a,b,go,fill,apply,row,rows,v,size});
    await go('orders',a.id);
    await v.click('남은 약속 바꾸기');
    assert.match(await page.locator('.wk-detail').innerText(),/예치금으로 적을 수 있습니다/);
    await fill('care:'+a.id+':visit|date','2026-12-28');
    await fill('care:'+a.id+':visit|reason','손님 요청');
    await v.look('cycle-1-visit');
    await apply();assert.equal((await row(a)).date,'2026-12-28');
    await v.click('남은 수량 변경 견적');
    await fill('care:'+a.id+':offerRest|price','45000');
    await fill('care:'+a.id+':offerRest|spec','장식 추가');
    const sure=page.locator('.wk [data-pan="care"] .wk-ck').last();
    await sure.click();
    await fill('care:'+a.id+':offerRest|spec','장식 추가 확인');
    assert.equal(await page.locator('.wk [data-pan="care"] input[type=checkbox]').last().isChecked(),false);
    await v.look('cycle-2-offer');await apply();
    assert.equal((await row(a)).proposal.total,87000);
    await go('data','stock');await v.click('문의와 안내 글 보기');await v.look('cycle-3-risk');
    await v.click('나눠 받거나 불량이 있어요');
    await fill('lot:B1:0|qty','60');await fill('lot:B1:0|bad','5');
    await page.locator('.wk [data-f="lot:B1:0|sure"]').locator('..').click();
    await fill('lot:B1:0|bad','4');
    assert.equal(await v.at('lot:B1:0|sure').isChecked(),false);
    await fill('lot:B1:0|bad','5');
    await v.at('lot:B1:0|sure').locator('..').click();
    await v.look('cycle-4-receive');await v.click('이번에 받은 양 저장');
    assert.equal((await s.studio('open')).model.daily.growth.stock.purchases[0].usable,'55');
    await v.click('해당 주문 보기');
    await page.getByText('변경 답 확인',{exact:true}).first().waitFor({state:'visible',timeout:7000});
    await go('orders',b.id);await v.click('예치금 받기');
    await fill('care:'+b.id+':creditIn|ref','CRED-1');await fill('care:'+b.id+':creditIn|amount','20000');
    await apply();assert.equal((await row(b)).credit,20000);
    await v.click('수령 확인');await v.look('cycle-5-ack');await apply();
    assert.equal((await row(b)).ack.status,'received');
    const history=page.locator('.wk-detail summary').filter({hasText:'최근 답장 기록 1건 보기'});
    await history.click();
    assert.match(await history.locator('..').innerText(),/오늘/);
    await history.click();
    await v.click('교환과 재제작');
    for(const [k,value] of Object.entries({hour:'12000',minutes:'20',material:'3000',reason:'교환'}))await fill('care:'+b.id+':remake|'+k,value);
    await v.look('cycle-6-remake');await apply();
    assert.equal((await row(b)).remakes[0].cost,7000);
    await v.click('정기 주문 설정');await apply();
    assert.equal((await row(b)).monthly.day,24);
    await v.more('거래 명세와 월말 정산');
    await v.at('bill:'+code+'|kind').selectOption('monthEnd');
    await page.locator('.wk [data-f^="close:"]').last().locator('..').click();
    await v.click('이번 달 정산 확정');await page.getByText('확정한 내용과 같습니다',{exact:true}).first().waitFor();
    await v.look('cycle-7-close');
    await go('data','backup');await v.click('주문 찾기');
    const search=page.getByRole('button',{name:'주문 찾기',exact:true});
    await search.press('Enter');await v.settle();
    assert.ok(await search.evaluate(button=>document.activeElement===button));
    assert.match(await page.locator('.wk-detail').innerText(),/약속일 12월 28일/);
    await fill('d:library|query','12월 28일');await v.click('주문 찾기');
    assert.match(await page.locator('.wk-detail').innerText(),/검색 결과 1건/);
    assert.match(await page.locator('.wk-detail').innerText(),/약속일 12월 28일/);
    await fill('d:library|query','');await v.click('주문 찾기');
    await v.click('장기 보관하기');
    await page.getByText('장기 보관함에 저장됨',{exact:true}).first().waitFor();await v.look('cycle-8-library');
    await v.click('새 견적으로 열기');assert.ok(await v.at('q:new|item').inputValue());
    assert.equal(await v.at('q:new|date').inputValue(),'');
    assert.equal(await v.at('q:new|time').inputValue(),'');
    assert.match(await page.locator('.wk-detail').innerText(),/지난 거래의 가격과 조건/);
    await go('orders',a.id);
    const proposal=(await row(a)).proposal;
    await v.click('변경 답 확인');
    await fill('care:'+a.id+':acceptRest|reply',replyText(proposal,proposal.link));
    await apply();
    assert.equal((await row(a)).amount,87000);
    // 같은 화면에서 남은 돈과 전달을 기록한다. 저장소를 따로 바꾼 뒤 이전 화면을 클릭하지 않는다.
    await v.more('미리 건넸어요');
    const rest=v.at('hand:'+a.id+'|rest');
    await rest.locator('..').click();
    assert.equal(await rest.isChecked(),true);
    await v.click('건넸다고 적기');
    const delivered=await row(a);
    assert.equal(delivered.paid,87000);
    assert.equal(delivered.delivered,true);
    assert.equal(delivered.returnable.length,2);
    await v.more('일부 환불했어요');
    const band=page.locator('.wk select[data-f^="giveBack:"][data-f$="|item"]');
    const amounts=page.locator('.wk input[data-f^="giveBack:"][data-f$="|amount"]');
    assert.deepEqual(await band.locator('option').allTextContents(),['한 개 42,000원, 오늘 건넨 1번째 (1개)','한 개 45,000원, 오늘 건넨 2번째 (1개)']);
    await amounts.fill('10000');await amounts.blur();await v.settle();
    assert.equal((await amounts.inputValue()).replaceAll(',',''),'10000');
    await band.selectOption({index:1});await v.settle();
    assert.equal((await page.locator('.wk input[data-f^="giveBack:"][data-f$="|amount"]').inputValue()).replaceAll(',',''),'45000');
    await v.look('cycle-9-refund');await v.click('환불했다고 적기');
    assert.equal((await row(a)).amount,42000);
    assert.equal((await row(a)).returns[0].from,1);
    await go('orders',a.id);await v.more('일부 환불했어요');
    assert.equal(await band.count(),0);
    assert.match(await page.locator('.wk-detail').innerText(),/한 개 42,000원, 오늘 건넨 1번째/);
    assert.equal((await amounts.inputValue()).replaceAll(',',''),'42000');
    console.log(size.width+' 주문, 재료, 예치금, 보관함과 변경 후 환불 통과');
  }catch(e){
    console.error((await page.locator('.wk-detail').innerText()).slice(-400));
    await page.screenshot({path:path.join(out,(follow?'repeat-error-':'cycle-error-')+size.width+'.png')});
    throw e;
  }finally{await v.context.close();s.done();}
}
/* 가게 규칙에 걸리는 때라도 이미 약속했으면 지나가는 길, 가격표의 더하는 돈 */
async function rule(browser, o) {
  const s = shop('rule', FOLDER, { identity: { industry: '케이크 공방' }, essence: { products: '딸기 케이크, 치즈 케이크', pricing: '딸기 케이크 1호 42,000원;치즈 케이크 1호 39,000원;토퍼 추가금 3,000원;배송비 3,500원;영업시간: 09:00~18:00;최소 준비시간: 48시간;하루 제작 한도: 2개' } });
  const v = await open(browser, s, o), sees = re => v.page.waitForFunction(([src]) => new RegExp(src).test(document.querySelector('.wk').innerText), [re.source]), fresh = seq => v.page.evaluate(x => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id: 'new', seq: x } }); }, seq), fill = async f => { for (const [k, x] of Object.entries(f)) await v.at(`q:new|${k}`).fill(x); };
  try {
    await fresh('r1');
    await fill({ item: '딸기 케이크 1호', date: '2026-12-23', time: '14:00' });
    await v.click('견적 만들기');
    await sees(/준비시간이 부족합니다\. 가게의 준비시간은 48시간인데 29시간 남았습니다/);
    await v.look('r1-lead');
    await v.click('이대로 만들기');
    await sees(/아직 안 보낸 견적/);
    await fresh('r2');
    await fill({ item: '딸기 케이크 1호', count: '2', date: '2026-12-26', time: '14:00' });
    await v.click('품목 더하기');
    await v.at('q:new|x0.item').fill('토퍼 추가금');
    await sees(/더하는 돈이라 만드는 수량에는 세지 않습니다/);
    assert.deepEqual(await Promise.all(['x0.price', 'x0.count'].map(k => v.at(`q:new|${k}`).inputValue())), ['3,000', '1']);
    await v.look('r2-charge');
    await v.click('견적 만들기');
    await sees(/아직 안 보낸 견적/);
    await v.click('견적 글 복사');
    await v.click('보냈어요');
    await v.click('이대로 하겠대요');
    await fresh('r3');
    await fill({ item: '치즈 케이크 1호', date: '2026-12-26', time: '16:00' });
    await v.click('견적 만들기');
    await sees(/같은 날 2개가 잡혀 있습니다\. 하루 2개 한도를 넘습니다/);
    await v.look('r3-limit');
    await v.click('이대로 만들기');
    await sees(/아직 안 보낸 견적/);
    // 견적을 보낸 뒤에 그날이 찬 주문은 확정할 때 여쭌다
    s.to(22, 10);
    const { model } = await s.studio('issue', { item: '딸기 케이크 1호', price: 42000, count: 1, date: '2026-12-30', time: '11:00', terms: '', image: '', rush: false, rate: 0, leadMinutes: null, source: '대화 입력', approved: true, checkedDifference: '' }), late = model.orders.at(-1);
    await s.studio('hours', { open: '09:00', close: '18:00', closed: [3], holidays: [], leadHours: 48, dayLimit: 2, approved: true });
    await v.page.evaluate(id => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id, seq: 'r4' } }); }, late.id);
    await sees(/12월 30일/);
    await s.daily('ledger', { id: late.id, version: late.version, approved: true, op: 'sent' });
    await v.page.evaluate(id => { window.room.hide(); window.room.show({ account: 'qa', target: { tab: 'orders', id, seq: 'r5' } }); }, late.id);
    await v.click('이대로 하겠대요');
    await sees(/휴무일입니다/);
    await v.look('r4-anyway');
    await v.click('그래도 예약 확정');
    await sees(/예약을 확정했습니다/);
    console.log(`${o.width}x${o.height || 900} 약속한 때와 더하는 돈 통과`);
  } catch (e) {
    await v.page.screenshot({ path: path.join(out, `rule-error-${o.width}.png`) }).catch(() => {});
    throw e;
  } finally { await v.context.close(); s.done(); }
}
화면시험({ 분: 4 }, async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true }), mobile = phone();
  try {
    const todo = { repeat: () => cycle(browser,{width:1440,height:900},true), repeatNarrow: () => cycle(browser,{width:390,height:844},true),
      cycle: () => cycle(browser,{width:1440,height:900}), cycleNarrow: () => cycle(browser,{width:390,height:844}), walk: () => walk(browser), looks: () => looks(browser, { width: 1440 }, mobile), light: () => looks(browser, { width: 1440, light: true }, mobile), narrow: () => looks(browser, { width: 390, height: 844 }, mobile),
      ask: () => asks(browser, { width: 1440 }), askLight: () => asks(browser, { width: 1440, light: true }), askNarrow: () => asks(browser, { width: 390, height: 844 }),
      change: () => changes(browser, { width: 1440, height: 900 }), changeLow: () => changes(browser, { width: 960, height: 680 }), changeNarrow: () => changes(browser, { width: 390, height: 844 }),
      piece: () => pieces(browser, { width: 1440, height: 900 }), pieceLight: () => pieces(browser, { width: 1440, height: 900, light: true }), pieceLow: () => pieces(browser, { width: 960, height: 680 }), pieceNarrow: () => pieces(browser, { width: 390, height: 844 }),
      hours: () => hours(browser, { width: 1440 }), hoursLight: () => hours(browser, { width: 1440, light: true }), hoursLow: () => hours(browser, { width: 960, height: 680 }), hoursNarrow: () => hours(browser, { width: 390, height: 844 }),
      week: () => week(browser, { width: 1440, light: true }), weekLow: () => week(browser, { width: 960, height: 680 }), weekNarrow: () => week(browser, { width: 390, height: 844 }),
      rule: () => rule(browser, { width: 1440 }), ruleLow: () => rule(browser, { width: 960, height: 680, light: true }), ruleNarrow: () => rule(browser, { width: 390, height: 844 }) };
    const done = await Promise.allSettled(parts.filter(p => todo[p]).map(p => todo[p]()));
    for (const r of done) if (r.status === 'rejected') errors.push(r.reason?.stack?.split('\n').slice(0, 6).join('\n') || String(r.reason));
    if (errors.length) { console.error([...new Set(errors)].join('\n')); process.exitCode = 1; } else console.log('걸린 것 없음');
  } finally { mobile.done(); await 닫기(browser); }
});
