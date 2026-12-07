#!/usr/bin/env node
// 짓기.mjs 결과물을 로컬 서버로 띄워 실제 Chrome 에서 /ai/ 를 확인한다.
// 사용: node qa.mjs <출력폴더> [--캡처 <폴더>]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const argv = process.argv.slice(2);
let SHOTS = null;
const pos = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--캡처') SHOTS = argv[++i];
  else if (!argv[i].startsWith('--')) pos.push(argv[i]);
}
const OUT = pos[0];
if (!OUT || !fs.existsSync(path.join(OUT, 'ai', 'index.html'))) {
  console.error('사용: node qa.mjs <출력폴더> [--캡처 <폴더>]  (출력폴더/ai/index.html 필요)');
  process.exit(2);
}
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.json': 'application/json' };
const ROOT = path.resolve(OUT);
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

let browser;
try { browser = await chromium.launch({ channel: 'chrome' }); }
catch { browser = await chromium.launch(); }

const BANNED = ['가게', '수업 후 남는 것', '실제 가동 중인 자동화', '요청문 한 장', '한 벌', '2027년 1월'];
const BRANDS = '\\b(ChatGPT|GPT-?\\d*|OpenAI|Claude|Anthropic|Gemini|Bard|Midjourney|Copilot|Perplexity|Sora|Runway|Kling|Veo|Suno|Grok|Codex|Cursor|Gamma|Lovable|Replit|Pika|Luma|Higgsfield|Firefly|DALL-?E|Genspark|Notion AI|Wrtn)\\b|챗GPT|챗지피티|클로드|제미나이|미드저니|코파일럿|퍼플렉시티|런웨이|그록|뤼튼';
const STUB = /clarity\.ms|\/visit-count\.js|\/social-conversion\.js/;

const results = [];
const check = (vp, name, ok, detail = '') => { results.push({ vp, name, ok: !!ok, detail }); };

async function open(vp, url) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN }).catch(() => {});
  const errors = [], stubbed = [];
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (STUB.test(u) || !u.startsWith(ORIGIN)) {
      stubbed.push(u);
      return route.fulfill({ status: 204, headers: { 'content-type': /\.m?js(\?|$)/.test(u) || /clarity/.test(u) ? 'text/javascript' : 'text/plain' }, body: '' });
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`));
  page.on('requestfailed', r => errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText || ''}`));
  page.on('response', r => { if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`); });
  await page.goto(ORIGIN + url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  return { ctx, page, errors, stubbed };
}

async function scrollAll(page) {
  await page.evaluate(async () => {
    const h = () => document.documentElement.scrollHeight;
    for (let y = 0; y < h(); y += Math.round(innerHeight * .6)) { scrollTo(0, y); await new Promise(r => setTimeout(r, 70)); }
    scrollTo(0, h()); await new Promise(r => setTimeout(r, 200));
    const imgs = [...document.images].filter(i => i.getClientRects().length && !i.closest('[hidden]'));
    await Promise.all(imgs.map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 5000); })));
    scrollTo(0, 0);
  });
}

const overflow = page => page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
const mailSubject = (page, sel) => page.$eval(sel, a => decodeURIComponent((a.getAttribute('href').split('subject=')[1] || '').split('&')[0]));

async function run(vp, label) {
  const { ctx, page, errors, stubbed } = await open(vp, '/ai/');
  await scrollAll(page);

  // 1. 넘침, 깨진 이미지
  let o = await overflow(page);
  check(label, '가로 넘침 0', o.sw <= o.iw, `scrollWidth ${o.sw} / innerWidth ${o.iw}`);
  const broken = await page.evaluate(() => [...document.images].filter(i => i.getClientRects().length && !i.closest('[hidden]') && !(i.complete && i.naturalWidth > 0)).map(i => i.currentSrc || i.src));
  check(label, '깨진 이미지 0', broken.length === 0, broken.join(', '));
  const heroSrc = await page.$eval('header.hero img.hero-bg', i => [i.getAttribute('src'), i.naturalWidth]);
  check(label, '첫 화면 hall-front.webp', heroSrc[0] === '/assets/v11/hall-front.webp' && heroSrc[1] > 0, heroSrc.join(' '));

  // 2. 진행 형태
  const nFmt = await page.$$eval('#formats .lines > li', l => l.length);
  check(label, '#formats 4개 항목', nFmt === 4, `항목 ${nFmt}`);
  await page.locator('#formats .fmt-go').nth(1).click();
  await page.waitForTimeout(150);
  let ctxText = await page.$eval('#mailCtx', e => e.hidden ? '' : e.textContent);
  check(label, '출강 과정 문의하기 → #mailCtx 표시', ctxText.includes('선택한 출강 과정: 실무 집중 워크숍'), ctxText);
  let subj = await mailSubject(page, '#mailHero');
  check(label, '진행 형태 → mailto subject 반영', subj.includes('실무 집중 워크숍') && (await mailSubject(page, '#mailBtn')) === subj, subj);
  const rawMail = await page.$eval('#mailHero', a => a.getAttribute('href'));
  check(label, 'mailto 줄바꿈 RFC 6068 (%0D%0A)', rawMail.includes('%0D%0A') && !/(?<!%0D)%0A/i.test(rawMail), rawMail);
  await page.click('#mailCtxClear');
  check(label, '선택 해제 → 배너 숨김', await page.$eval('#mailCtx', e => e.hidden));
  // 새 탭(쿼리) 진입 시 선택 컨텍스트 복원 + 미등록 값 차단
  const fmtHref = await page.$eval('#formats .fmt-go', a => a.getAttribute('href'));
  const pNew = await ctx.newPage();
  await pNew.goto(ORIGIN + '/ai/' + fmtHref, { waitUntil: 'load' });
  const newCtx = await pNew.$eval('#mailCtx', e => e.hidden ? '' : e.textContent);
  check(label, '새 탭(쿼리) 문의 진입 시 선택 복원', newCtx.includes('선택한 출강 과정: 단일 특별강의'), newCtx);
  await pNew.close();

  // 3. 커리큘럼
  const vis = () => page.$$eval('#curList li', l => l.filter(x => !x.hidden).map(x => x.querySelector('.cur-row').dataset.id));
  check(label, '커리큘럼 전체 8건', (await vis()).length === 8, (await vis()).join(','));
  await page.locator('#curriculum [role=tab]', { hasText: '기관' }).click();
  await page.waitForTimeout(350);
  let v = await vis();
  check(label, '기관 필터(06 포함)', v.join(',') === 'talk,report,promo,literacy', v.join(','));
  check(label, '탭패널 aria-labelledby 연동', (await page.getAttribute('#curPanel', 'aria-labelledby')) === 'cur-t-public');
  await page.locator('#curriculum [role=tab]', { hasText: '소상공인' }).click();
  await page.waitForTimeout(550);
  v = await vis();
  check(label, '소상공인 필터', v.join(',') === 'automation,maker,video,promo', v.join(','));
  await page.locator('#curriculum [role=tab]', { hasText: '학교' }).click();
  await page.waitForTimeout(550);
  v = await vis();
  check(label, '학교 필터', v.join(',') === 'literacy,pilot', v.join(','));
  const t1 = await page.textContent('#curStageTitle');
  check(label, '필터로 숨은 과정 → 첫 보이는 과정으로 무대 전환', t1 === 'AI 리터러시와 진로', t1);
  const jel = await page.evaluate(() => { const b = document.querySelector('#curriculum [role=tab][aria-selected=true]'), j = document.querySelector('#curriculum .jelly'); return [b.offsetWidth, parseFloat(j.style.width)]; });
  check(label, '젤리 알약이 고른 탭 폭에 맞음', Math.abs(jel[0] - jel[1]) < 1, jel.join(' / '));
  await page.locator('#curriculum [role=tab]', { hasText: '소상공인' }).click();
  await page.waitForTimeout(550);
  await page.click('#curList .cur-row[data-id=promo]');
  const t2 = await page.textContent('#curStageTitle');
  check(label, '과정 전환 → 무대 제목 변경', t2 === '소상공인 AI 마케팅 콘텐츠 제작', t2);
  check(label, '선택 행 aria-pressed', await page.$eval('.cur-row[data-id=promo]', b => b.getAttribute('aria-pressed') === 'true'));
  await page.click('#curStage details summary');
  const det = await page.$eval('#curStage details', d => [d.open, d.querySelectorAll('.cur-steps li').length]);
  check(label, '<details> 열림', det[0] && det[1] === 7, `open ${det[0]}, 단계 ${det[1]}`);
  o = await overflow(page);
  check(label, '세부 진행 펼친 뒤 가로 넘침 0', o.sw <= o.iw, `${o.sw} / ${o.iw}`);
  await page.click('#curStage .cur-go');
  await page.waitForTimeout(150);
  ctxText = await page.$eval('#mailCtx', e => e.hidden ? '' : e.textContent);
  check(label, '이 과정으로 문의하기 → #mailCtx 갱신', ctxText.includes('선택한 과정: 소상공인 AI 마케팅 콘텐츠 제작'), ctxText);
  subj = await mailSubject(page, '#mailHero');
  check(label, '과정 → mailto subject 반영', subj.includes('소상공인 AI 마케팅 콘텐츠 제작'), subj);
  await page.locator('#curriculum [role=tab]', { hasText: '전체' }).click();
  await page.waitForTimeout(300);
  check(label, '전체 복귀 8건', (await vis()).length === 8);

  // 4. 강사, 수상
  const talk = await page.textContent('#teachers [data-qa=talk-history]');
  const schools = ['인천외고', '분당대진고', '수성고등학교', '한국보육원'];
  check(label, '특강 경력 4곳', schools.every(s => talk.includes(s)), talk);
  check(label, '특강 경력 날짜 미표기', !/(19|20)\d{2}|\d+\s*월|\d+\.\d+|\d+년/.test(talk), talk);
  const nAw = await page.$$eval('#teachers .awards-list > li', l => l.length);
  check(label, '수상 5건', nAw === 5, `${nAw}건`);

  // 5. 솔리오 탭
  await page.click('#tour-t-office');
  await page.waitForTimeout(550);
  const sol = await page.evaluate(() => [document.getElementById('tour-p-office').hidden, document.getElementById('tour-p-todo').hidden, document.getElementById('tour-t-office').getAttribute('aria-selected')]);
  check(label, '#solio 탭 패널 전환', sol[0] === false && sol[1] === true && sol[2] === 'true', sol.join(','));
  await page.waitForFunction(() => { const i = document.querySelector('#tour-p-office img'); return i.complete; }, null, { timeout: 5000 }).catch(() => {});
  const solImg = await page.$eval('#tour-p-office img', i => i.naturalWidth);
  check(label, '#solio 전환 패널 이미지 로드', solImg > 0, `naturalWidth ${solImg}`);
  await page.click('#tour-t-todo');

  // 6. 복사
  await page.click('#copyBtn');
  await page.waitForTimeout(200);
  const cp = await page.textContent('#copyBtn');
  check(label, '#copyBtn → 복사했습니다', cp.trim() === '복사했습니다', cp);
  await page.waitForTimeout(2300);
  check(label, '2.2초 뒤 원래 문구', (await page.textContent('#copyBtn')).trim() === '메일 주소 복사');

  // 7. 금지어, 새 문구 기호
  const txt = await page.evaluate(() => [document.title, document.querySelector('meta[name=description]').content, document.body.innerText].join('\n'));
  const hits = BANNED.filter(w => txt.includes(w));
  const br = new RegExp(BRANDS).exec(txt);
  check(label, '금지어 0건', hits.length === 0 && !br, [...hits, br && br[0]].filter(Boolean).join(', '));
  const dots = await page.evaluate(() => ['header.hero', '#formats', '#curriculum', '#teachers', '#ask'].filter(s => /[·—]/.test(document.querySelector(s).innerText)).concat(/[·—]/.test(document.title + document.querySelector('meta[name=description]').content) ? ['title/meta'] : []));
  check(label, '새 구역에 가운뎃점, 줄표 0', dots.length === 0, dots.join(', '));

  // 1(끝). 오류
  await page.waitForTimeout(200);
  check(label, '콘솔, 페이지, 네트워크 오류 0', errors.length === 0, errors.join(' | '));
  await ctx.close();
  return stubbed;
}

async function capture(vp, label, sels) {
  const { ctx, page } = await open(vp, '/ai/?still');
  await scrollAll(page);
  for (const [name, sel] of sels) {
    const el = page.locator(sel).first();
    // 고정 메뉴가 긴 구역 캡처 중간에 겹쳐 찍히지 않게, 첫 화면 외에는 잠시 숨긴다
    await page.evaluate(hide => { document.querySelector('.nav').style.visibility = hide ? 'hidden' : ''; }, name !== 'hero');
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const file = path.join(SHOTS, `${label}-${name}.png`);
    await el.screenshot({ path: file });
  }
  await ctx.close();
}

let stubbed = [];
try {
  stubbed = stubbed.concat(await run({ width: 1440, height: 900 }, '1440'));
  stubbed = stubbed.concat(await run({ width: 390, height: 844 }, '390'));
  if (SHOTS) {
    await capture({ width: 1440, height: 900 }, '1440', [['hero', 'header.hero'], ['formats', '#formats'], ['curriculum', '#curriculum'], ['teachers', '#teachers'], ['ask', '#ask']]);
    await capture({ width: 390, height: 844 }, '390', [['hero', 'header.hero'], ['curriculum', '#curriculum'], ['ask', '#ask']]);
  }
} catch (e) {
  results.push({ vp: '-', name: '실행 중 예외', ok: false, detail: e.stack || String(e) });
} finally {
  await browser.close();
  server.close();
}

const fail = results.filter(r => !r.ok);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'} [${r.vp}] ${r.name}${r.detail && !r.ok ? `  (${r.detail})` : ''}`);
console.log(`\n가로챈 외부/계측 요청(204): ${[...new Set(stubbed.map(u => u.replace(/\?.*$/, '')))].join(', ') || '없음'}`);
if (SHOTS) console.log(`캡처: ${path.resolve(SHOTS)}`);
console.log(`\n${fail.length ? 'FAIL' : 'PASS'}: ${results.length - fail.length}/${results.length}`);
process.exit(fail.length ? 1 : 0);
