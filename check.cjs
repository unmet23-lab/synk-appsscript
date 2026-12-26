// 옛 사파리 엔진(플레이라이트의 옛 판 상자)에서 SYNK 유학 앱을 연다. 지금 공개된 앱에서 흠을 재현하고, 고친 앱은 같은 상자의 크롬과 화면 글과 찾기의 답을 견준다.
//   node check.cjs <playwright-core 폴더> <고친 앱 폴더> <나갈 폴더>
const fs = require('fs'), path = require('path'), [, , core, site, out] = process.argv; const { webkit, chromium } = require(path.resolve(core));
fs.mkdirSync(out, { recursive: true }); const lines = [], say = (...a) => { const t = a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '); lines.push(t); console.log(t); };
const URL_APP = 'https://synk.im/path/app/', LB = '(?<!a)b', FIXED = fs.readFileSync(path.join(site, 'app.mjs'), 'utf8'), FIXED_CSS = fs.readFileSync(path.join(site, 'styles.css'), 'utf8'), ENGINE = fs.readFileSync(path.join(site, 'engine.js'), 'utf8');
const UA = { webkit: 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1' };
const QUESTIONS = ['전북대 어학당 등록금이 얼마예요?', '비자 서류는 뭐가 필요해요?', '토픽 없어도 지원할 수 있어요?'];
const nav = (p) => `.tabbar [data-action="nav"][data-page="${p}"]`;
async function open(browser, name, { fixed, width = 375, height = 667 }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', isMobile: true, ...(name.startsWith('webkit') ? { userAgent: UA.webkit } : {}) });
  const page = await context.newPage(), bad = [], asked = [];
  await page.route('**/*', async (route) => { const r = route.request(), u = new URL(r.url()); // 손님 주소를 읽기만 한다: 다른 곳으로 가는 것과 보내는 것은 모두 끊는다
    if (r.method() !== 'GET' || u.origin !== 'https://synk.im') { asked.push(`${r.method()} ${u.origin}${u.pathname}`); return route.abort(); }
    if (fixed && u.pathname === '/path/app/app.mjs') return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: FIXED });
    if (fixed && u.pathname === '/path/app/styles.css') return route.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: FIXED_CSS });
    return route.continue(); });
  page.on('pageerror', (e) => bad.push(`${e.name}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') bad.push('콘솔 ' + m.text().slice(0, 200)); });
  await page.goto(URL_APP, { waitUntil: 'load' }); await page.waitForTimeout(2500);
  return { context, page, bad, asked, shot: async (n) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(out, `${name}_${width}_${n}.png`) }); }, text: () => page.evaluate(() => ['app', 'layer'].map((id) => document.getElementById(id)?.textContent || '').join(' ').replace(/\s+/g, ' ').trim()) }; // innerText는 엔진마다 뽑는 법이 달라 문서의 글자를 그대로 견준다
}
const visible = async (page, sel) => { const all = page.locator(sel); for (let i = 0; i < await all.count(); i++) if (await all.nth(i).isVisible()) return all.nth(i); return null; };
const press = async (page, sel) => { const el = await visible(page, sel); if (!el) return false; await el.click({ timeout: 8000 }); await page.waitForTimeout(500); return true; };
async function live(browser, name) { // 1. 지금 공개된 앱: 첫 화면이 보이는지, 단추가 듣는지
  const { context, page, bad, shot, text } = await open(browser, name, { fixed: false }); const before = await text(); await shot('지금공개_1열기');
  const knows = await page.evaluate((src) => { try { return String(new RegExp(src).test('cb')); } catch (e) { return `${e.name}: ${e.message}`; } }, LB);
  const pressed = []; for (const [label, sel] of [['둘러보기', '[data-action="skip"]'], ['대학', nav('univ')], ['서류', nav('path')]]) { const had = await text(); let ok; try { ok = await press(page, sel); } catch (e) { ok = String(e.message).split('\n')[0]; } pressed.push([label, ok === true ? '눌림' : ok, (await text()) === had ? '화면 그대로' : '화면 바뀜']); }
  await shot('지금공개_2누른뒤'); say(`[${name}] 지금 공개된 앱 · 뒤돌아보기: ${knows} · 첫 화면 글자 ${before.length} · 누르기 ${JSON.stringify(pressed)} · 오류 ${JSON.stringify(bad)}`); await context.close();
}
async function walk(browser, name, size) { // 2. 고친 앱: 첫 화면, 대학, 서류, 물어보기, 위험해요 카드
  const { context, page, bad, asked, shot, text } = await open(browser, name, { fixed: true, ...size }), said = {}; const keep = async (n) => { await shot(n); said[n] = await text(); };
  const go = async (sel) => { if (!(await press(page, sel))) say(`[${name}] 안 보임 ${sel}`); };
  await keep('1첫화면'); await go('[data-action="skip"]'); await keep('2둘러보기'); await go(nav('univ')); await keep('3대학'); await go('.pane [data-action="rowOpen"][data-id^="prog:"]'); await keep('4대학하나'); await go('[data-action="pathPick"]'); await keep('5과정고름'); await go(nav('path')); await keep('6서류'); await go('.pane [data-action="rowOpen"][data-id^="doc:"]'); await keep('7서류하나');
  if (!(await press(page, '[data-action="askOpen"]'))) { await press(page, '[data-action="more"]'); await go('[data-action="askOpen"]'); } await keep('8물어보기');
  for (const [i, q] of QUESTIONS.entries()) { await page.fill('#ev-q', q); await page.press('#ev-q', 'Enter'); await page.waitForTimeout(900); await page.evaluate(() => { const y = document.querySelector('#ev-q').getBoundingClientRect().top; window.scrollBy(0, y - 80); document.querySelector('.pane-body')?.scrollBy?.(0, 0); }); await keep(`9답${i + 1}`); }
  if (await press(page, '[data-action="askUrgent"]')) { await keep('A위험해요'); const EN = '[data-action="setLang"][data-id="en"]'; if (!(await visible(page, EN))) { await press(page, '.tabbar [data-action="more"]'); await page.waitForTimeout(600); } await go(EN); // 앱은 메뉴를 연 뒤 0.6초 동안의 누름을 받지 않는다
    await page.keyboard.press('Escape'); await page.waitForTimeout(400); await keep('B위험해요_영어로'); }
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); await context.close();
  say(`[${name} ${size?.width || 375}] 고친 앱 · 화면마다 글자 수 ${JSON.stringify(Object.fromEntries(Object.entries(said).map(([k, v]) => [k, v.length])))} · 옆으로 넘침 ${wide} · 오류 ${JSON.stringify(bad)} · 끊은 요청 ${JSON.stringify([...new Set(asked)])}`); return said;
}
async function engine(browser, name) { // 3. 앱 안의 찾기, 가림, 날짜 읽기를 그 엔진 안에서 돌린 답
  const page = await browser.newPage(); page.on('pageerror', (e) => say(`[${name}] 엔진 쪽 오류 ${e.message}`)); await page.goto('about:blank'); await page.addScriptTag({ content: ENGINE });
  const n = await page.evaluate(() => App.count), answers = [], t = Date.now(); for (let i = 0; i < n; i += 12) answers.push(...await page.evaluate((i) => App.find(i, i + 12), i)); const ms = Date.now() - t;
  const read = await page.evaluate(() => App.read()); await page.close(); say(`[${name}] 물음 ${answers.length}개 ${(ms / answers.length).toFixed(1)}ms씩, 읽기 ${read.length}줄`); return { answers, read };
}
const DEEP = { study: ['ladder', 'channels', 'cond', 'help', 'studyConsent', 'ask', 'univ', 'path'], student: ['settle', 'arrival'], work: ['practice'] };
async function deep(browser, name, width) { // 4. iOS 15는 @container를 모른다. 좁은 판의 규칙이 창 너비로 먹는지: 화면마다 높이와 그림
  const { context, page, bad } = await open(browser, name, { fixed: true, width, height: 740 }), tall = {}, act = (d) => page.evaluate((d) => { const e = document.createElement('button'); e.type = 'button'; for (const k of Object.keys(d)) e.dataset[k] = d[k]; e.hidden = true; document.querySelector('#app').append(e); e.click(); e.remove(); }, d);
  const knows = await page.evaluate(() => CSS.supports('container-type', 'inline-size'));
  for (const [goal, pages] of Object.entries(DEEP)) { await page.goto(URL_APP, { waitUntil: 'load' }); await page.waitForTimeout(1200); await act({ action: 'pickGoal', id: goal }); await page.waitForTimeout(300);
    for (const p of pages) { await act({ action: 'nav', page: p }); await page.waitForTimeout(700); const [h, over] = await page.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth - innerWidth]); tall[`${goal}_${p}`] = over > 0 ? `${h} 넘침 ${over}` : h; await page.screenshot({ path: path.join(out, `${name}_${width}_깊은_${goal}_${p}.png`), fullPage: true }); } }
  await context.close(); say(`[${name} ${width}] 깊은 화면 · @container를 아나 ${knows} · 높이 ${JSON.stringify(tall)} · 오류 ${JSON.stringify(bad)}`);
}
const LIMIT = setTimeout(() => { say('시간 넘김'); fs.writeFileSync(path.join(out, 'log.txt'), lines.join('\n')); process.exit(3); }, 9 * 60000);
(async () => {
  const wk = await webkit.launch(), cr = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}), wn = `webkit${wk.version()}`, cn = `chromium${cr.version().split('.')[0]}`; say('엔진', wn, cn); let fail = 0; const STEPS = (process.env.STEPS || 'live 375 320 deep engine').split(' ');
  try { if (STEPS.includes('live')) { await live(wk, wn); await live(cr, cn); }
    for (const size of [{ width: 375, height: 667 }, { width: 320, height: 568 }].filter((x) => STEPS.includes(String(x.width)))) { const a = await walk(wk, wn, size), b = await walk(cr, cn, size); fs.writeFileSync(path.join(out, `글_${size.width}.json`), JSON.stringify({ [wn]: a, [cn]: b }, null, 1));
      const off = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]); fail += off.length; say(`견줌 ${size.width}: 화면 ${Object.keys(b).length}개 가운데 글이 다른 것 ${off.length} ${JSON.stringify(off)}`); }
    if (STEPS.includes('deep')) for (const w of [375, 320]) await deep(wk, wn, w);
    if (STEPS.includes('engine')) { const a = await engine(wk, wn), b = await engine(cr, cn); for (const k of ['answers', 'read']) { const off = b[k].map((v, i) => [i, v, a[k][i]]).filter(([, v, w]) => v !== w); fail += off.length; say(`견줌 ${k === 'answers' ? '찾기의 답' : '가림과 날짜 읽기'}: ${b[k].length - off.length}/${b[k].length} 같음`); if (off.length) fs.writeFileSync(path.join(out, `다름_${k}.json`), JSON.stringify(off.slice(0, 40), null, 1)); } }
  } catch (e) { fail++; say('멈춤', String(e.stack || e).slice(0, 1500)); }
  finally { clearTimeout(LIMIT); say(fail ? `다른 것 ${fail}` : '모두 같음'); fs.writeFileSync(path.join(out, 'log.txt'), lines.join('\n') + '\n'); process.exit(fail ? 1 : 0); }
})();
