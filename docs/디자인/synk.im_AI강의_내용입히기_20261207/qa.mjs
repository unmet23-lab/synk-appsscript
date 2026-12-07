#!/usr/bin/env node
// 짓기.mjs 결과물을 로컬 서버로 띄워 실제 Chrome 에서 /ai/ (와 있으면 /en/ai/) 를 확인한다.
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
// 출력폴더/en/ai/index.html 이 있으면 영문판 /en/ai/ 도 같은 항목으로 본다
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
// SYNK_SMOKE_BROWSER_PATH → chrome 채널 → Playwright 기본 → 표준 Chrome, Chromium 경로 순서로 띄운다(리눅스 워커에는 Playwright 브라우저가 없을 수 있다).
// 리눅스, 맥은 임시 폴더 경로가 길면 Chromium 이 소켓 경로 길이로 죽으므로 브라우저 쪽 TMPDIR 만 /tmp 로 준다.
{
  const env = process.platform !== 'win32' && fs.existsSync('/tmp') ? { ...process.env, TMPDIR: '/tmp' } : undefined;
  const tries = [
    ...(process.env.SYNK_SMOKE_BROWSER_PATH ? [{ executablePath: process.env.SYNK_SMOKE_BROWSER_PATH }] : []),
    { channel: 'chrome' }, {},
    ...['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable'].filter(p => fs.existsSync(p)).map(p => ({ executablePath: p })),
  ];
  const why = [];
  for (const opt of tries) {
    try { browser = await chromium.launch({ ...opt, ...(env ? { env } : {}) }); break; } catch (e) { why.push(String(e.message).split('\n')[0]); }
  }
  if (!browser) { console.error('브라우저를 띄우지 못했습니다(SYNK_SMOKE_BROWSER_PATH 로 경로를 줄 수 있습니다)\n  ' + why.join('\n  ')); server.close(); process.exit(2); }
}

const BRANDS = '\\b(ChatGPT|GPT-?\\d*|OpenAI|Claude|Anthropic|Gemini|Bard|Midjourney|Copilot|Perplexity|Sora|Runway|Kling|Veo|Suno|Grok|Codex|Cursor|Gamma|Lovable|Replit|Pika|Luma|Higgsfield|Firefly|DALL-?E|Genspark|Notion AI|Wrtn)\\b|챗GPT|챗지피티|클로드|제미나이|미드저니|코파일럿|퍼플렉시티|런웨이|그록|뤼튼';
const STUB = /clarity\.ms|\/visit-count\.js|\/social-conversion\.js/;
const PDF_PATH = '/ai/files/shift-instructor-intro.pdf';

// 언어판마다 다른 기대값. 검사 항목과 순서는 두 판이 같다.
const PAGES = {
  ko: {
    path: '/ai/', vp: '',
    fmtCtx: '선택한 출강 과정: 실무 집중 워크숍', fmtSubj: 'AI 출강 문의: 실무 집중 워크숍', fmtFirstCtx: '선택한 출강 과정: 단일 특별강의',
    badQuery: '?askKind=' + encodeURIComponent('출강 과정') + '&askLabel=' + encodeURIComponent('없는 과정') + '#ask',
    tab: { all: '전체', public: '기관', shop: '소상공인', school: '학교' },
    literacy: 'AI 리터러시와 진로', promo: '소상공인 AI 마케팅 콘텐츠 제작',
    courseCtx: '선택한 과정: 소상공인 AI 마케팅 콘텐츠 제작', courseSubj: 'AI 출강 문의: 소상공인 AI 마케팅 콘텐츠 제작',
    talks: ['인천외고', '분당대진고', '수성고등학교', '한국보육원'], talkDate: /(19|20)\d{2}|\d+\s*월|\d+\.\d+|\d+년/,
    scope: ['문의 대상', '가능한 강의 시간', '출강 일정과 견적'], scopeTime: '90분~2시간 특강, 4시간 워크숍, 하루 7시간, 2차시~4주 맞춤',
    copied: '복사했습니다', copyIdle: '메일 주소 복사', copyFail: '직접 복사: hello@synk.im',
    pdfName: 'SYNK_SHIFT_양유호_AI강사소개서.pdf',
    bannedText: ['가게', '수업 후 남는 것', '실제 가동 중인 자동화', '요청문 한 장', '한 벌', '2027년 1월'],
  },
  en: {
    path: '/en/ai/', vp: 'en ',
    fmtCtx: 'Selected format: Hands-On Intensive Workshop', fmtSubj: 'AI Lecture Inquiry: Hands-On Intensive Workshop', fmtFirstCtx: 'Selected format: Single Special Lecture',
    badQuery: '?askKind=format&askLabel=' + encodeURIComponent('Unknown Format') + '#ask',
    tab: { all: 'All', public: 'Public sector', shop: 'Small business', school: 'Schools' },
    literacy: 'AI Literacy and Career Paths', promo: 'Small Business AI Marketing Content',
    courseCtx: 'Selected course: Small Business AI Marketing Content', courseSubj: 'AI Lecture Inquiry: Small Business AI Marketing Content',
    talks: ['Incheon Foreign Language High School', 'Bundang Daejin High School', 'Suseong High School', 'Korea Childcare Center'], talkDate: /(19|20)\d{2}|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/,
    scope: ['Who can inquire', 'Available durations', 'Schedule & quote'], scopeTime: '90 min to 2 hr lecture, 4 hr workshop, 7 hr full day, 2 sessions to 4 weeks custom',
    copied: 'Copied', copyIdle: 'Copy email address', copyFail: 'Copy manually: hello@synk.im',
    pdfName: 'SYNK_SHIFT_Yuho_Yang_AI_Instructor_Profile_KR.pdf',
    bannedText: ['Finding an instructor', '2027년 1월'],
  },
};
// 화면 글이 아니라 HTML 안 어디에도 남으면 안 되는 것(옛 Google Forms 문의 링크)
const BANNED_HTML = ['docs.google.com/forms'];

const LANGS = [PAGES.ko].concat(fs.existsSync(path.join(OUT, 'en', 'ai', 'index.html')) ? [PAGES.en] : []);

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
// 탭 글이 다른 탭 글의 일부일 수 있어(All ⊂ Small) 정확히 같은 글의 탭만 고른다
const tabBtn = (page, text) => page.locator('#curriculum [role=tab]', { hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });

async function run(vp, width, L) {
  const label = L.vp + width;
  const { ctx, page, errors, stubbed } = await open(vp, L.path);
  await scrollAll(page);

  // 1. 넘침, 깨진 이미지
  let o = await overflow(page);
  check(label, '가로 넘침 0', o.sw <= o.iw, `scrollWidth ${o.sw} / innerWidth ${o.iw}`);
  const broken = await page.evaluate(() => [...document.images].filter(i => i.getClientRects().length && !i.closest('[hidden]') && !(i.complete && i.naturalWidth > 0)).map(i => i.currentSrc || i.src));
  check(label, '깨진 이미지 0', broken.length === 0, broken.join(', '));
  const heroSrc = await page.$eval('header.hero img.hero-bg', i => [i.getAttribute('src'), i.naturalWidth]);
  check(label, '첫 화면 hall-front.webp', heroSrc[0] === '/assets/v11/hall-front.webp' && heroSrc[1] > 0, heroSrc.join(' '));
  // 과정 번호 칸(영문 Pilot 포함)이 한 줄에 들어가고 옆 제목과 겹치지 않는다
  const noFit = await page.$$eval('#curList .cur-row', rows => rows.filter(r => !r.parentNode.hidden).map(r => {
    const n = r.querySelector('.no'), b = r.querySelector('b'), nr = n.getBoundingClientRect(), br = b.getBoundingClientRect();
    const lines = Math.round(nr.height / parseFloat(getComputedStyle(n).lineHeight || nr.height));
    return (n.scrollWidth > n.clientWidth + 1 || nr.right > br.left + 0.5 || lines > 1) ? `${n.textContent}(${Math.round(nr.right)}>${Math.round(br.left)}, ${lines}줄)` : null;
  }).filter(Boolean));
  check(label, '과정 번호 칸 겹침, 줄바꿈 0', noFit.length === 0, noFit.join(', '));

  // 2. 진행 형태
  const nFmt = await page.$$eval('#formats .lines > li', l => l.length);
  check(label, '#formats 4개 항목', nFmt === 4, `항목 ${nFmt}`);
  // WCAG 2.5.3 Label in Name: 보이는 링크 텍스트가 aria-label 안에 그대로 포함되어야 한다
  const labelMismatch = await page.$$eval('#formats .fmt-go', ls => ls.map(a => {
    const visText = a.textContent.replace(/[→↓↗]/g, '').trim().toLowerCase();
    const aria = (a.getAttribute('aria-label') || '').toLowerCase();
    return aria.includes(visText) ? null : `${visText} !⊂ ${aria}`;
  }).filter(Boolean));
  check(label, '출강 과정 링크 Label in Name 일치', labelMismatch.length === 0, labelMismatch.join(', '));
  await page.locator('#formats .fmt-go').nth(1).click();
  await page.waitForTimeout(150);
  // 클릭/Enter 직후 초점이 #ask로 이동하고, 다음 Tab이 #ask 안쪽(#mailCtxClear)으로 들어가야 한다
  const askFocused = await page.evaluate(() => document.activeElement?.id === 'ask');
  await page.keyboard.press('Tab');
  const tabInsideAsk = await page.evaluate(() => !!document.activeElement?.closest('#ask'));
  check(label, '문의 이동 시 키보드 초점 #ask 진입', askFocused && tabInsideAsk, `focus=${askFocused}, tabInAsk=${tabInsideAsk}`);
  let ctxText = await page.$eval('#mailCtx', e => e.hidden ? '' : e.textContent);
  check(label, '출강 과정 문의하기 → #mailCtx 표시', ctxText.includes(L.fmtCtx), ctxText);
  let subj = await mailSubject(page, '#mailHero');
  check(label, '진행 형태 → mailto subject 반영', subj === L.fmtSubj && (await mailSubject(page, '#mailBtn')) === subj, subj);
  const rawMail = await page.$eval('#mailHero', a => a.getAttribute('href'));
  check(label, 'mailto 줄바꿈 RFC 6068 (%0D%0A)', rawMail.includes('%0D%0A') && !/(?<!%0D)%0A/i.test(rawMail), rawMail);
  const body = decodeURIComponent(rawMail.split('body=')[1] || '');
  check(label, 'mailto 본문 첫 줄 = 선택 배너', body.split('\r\n')[0] === L.fmtCtx, body.split('\r\n')[0]);
  // 브라우저 뒤로 가기 시 페이지를 벗어나지 않고 선택 배너가 원복되어야 한다
  await page.goBack();
  await page.waitForTimeout(100);
  const backOk = await page.evaluate(p => location.pathname === p && document.querySelector('#mailCtx')?.hidden === true, L.path);
  check(label, '뒤로 가기 시 페이지 유지 및 선택 해제', backOk, await page.evaluate(() => location.href));
  // 다시 선택해서 선택 해제 버튼 동작도 확인
  await page.locator('#formats .fmt-go').nth(1).click();
  await page.waitForTimeout(100);
  await page.click('#mailCtxClear');
  check(label, '선택 해제 → 배너 숨김', await page.$eval('#mailCtx', e => e.hidden));
  // 새 탭(쿼리) 진입 시 선택 컨텍스트 복원 + 미등록 값 차단
  const fmtHref = await page.$eval('#formats .fmt-go', a => a.getAttribute('href'));
  const pNew = await ctx.newPage();
  await pNew.goto(ORIGIN + L.path + fmtHref, { waitUntil: 'load' });
  const newCtx = await pNew.$eval('#mailCtx', e => e.hidden ? '' : e.textContent);
  check(label, '새 탭(쿼리) 문의 진입 시 선택 복원', newCtx.includes(L.fmtFirstCtx), newCtx);
  await pNew.goto(ORIGIN + L.path + L.badQuery, { waitUntil: 'load' });
  const bad = await pNew.evaluate(() => [document.querySelector('#mailCtx').hidden, document.querySelector('#mailHero').getAttribute('href').includes('%3A%20')]);
  check(label, '미등록 쿼리 값 차단', bad[0] === true && bad[1] === false, bad.join(','));
  await pNew.close();

  // 3. 커리큘럼
  const vis = () => page.$$eval('#curList li', l => l.filter(x => !x.hidden).map(x => x.querySelector('.cur-row').dataset.id));
  const nTabs = await page.$$eval('#curriculum [role=tab]', l => l.length);
  check(label, '커리큘럼 대상 탭 5개', nTabs === 5, `${nTabs}개`);
  check(label, '#curPanel role=tabpanel, 처음 cur-t-all', await page.$eval('#curPanel', e => e.getAttribute('role') === 'tabpanel' && e.getAttribute('aria-labelledby') === 'cur-t-all'));
  check(label, '커리큘럼 전체 8건', (await vis()).length === 8, (await vis()).join(','));
  await tabBtn(page, L.tab.public).click();
  await page.waitForTimeout(350);
  let v = await vis();
  check(label, `${L.tab.public} 필터(06 포함)`, v.join(',') === 'talk,report,promo,literacy', v.join(','));
  check(label, '탭패널 aria-labelledby 연동', (await page.getAttribute('#curPanel', 'aria-labelledby')) === 'cur-t-public');
  await tabBtn(page, L.tab.shop).click();
  await page.waitForTimeout(550);
  v = await vis();
  check(label, `${L.tab.shop} 필터`, v.join(',') === 'automation,maker,video,promo', v.join(','));
  check(label, '탭 전환 → aria-labelledby 갱신', (await page.getAttribute('#curPanel', 'aria-labelledby')) === 'cur-t-shop');
  await tabBtn(page, L.tab.school).click();
  await page.waitForTimeout(550);
  v = await vis();
  check(label, `${L.tab.school} 필터`, v.join(',') === 'literacy,pilot', v.join(','));
  const t1 = await page.textContent('#curStageTitle');
  check(label, '필터로 숨은 과정 → 첫 보이는 과정으로 무대 전환', t1 === L.literacy, t1);
  const jel = await page.evaluate(() => { const b = document.querySelector('#curriculum [role=tab][aria-selected=true]'), j = document.querySelector('#curriculum .jelly'); return [b.offsetWidth, parseFloat(j.style.width)]; });
  check(label, '젤리 알약이 고른 탭 폭에 맞음', Math.abs(jel[0] - jel[1]) < 1, jel.join(' / '));
  await tabBtn(page, L.tab.all).click();
  await page.waitForTimeout(400);
  const seen = [];
  for (const id of await vis()) {
    await page.click(`#curList .cur-row[data-id=${id}]`);
    seen.push([id, await page.textContent('#curStageTitle'), await page.$eval(`.cur-row[data-id=${id}]`, b => b.getAttribute('aria-pressed'))]);
  }
  const titles = await page.$$eval('#curList .cur-row b', l => l.map(b => b.textContent));
  check(label, '8개 과정 전환 → 무대 제목, aria-pressed', seen.length === 8 && seen.every(([, t, p], i) => t === titles[i] && p === 'true'), seen.map(x => x.join(':')).join(', '));
  await tabBtn(page, L.tab.shop).click();
  await page.waitForTimeout(550);
  await page.click('#curList .cur-row[data-id=promo]');
  const t2 = await page.textContent('#curStageTitle');
  check(label, '과정 전환 → 무대 제목 변경', t2 === L.promo, t2);
  check(label, '선택 행 aria-pressed', await page.$eval('.cur-row[data-id=promo]', b => b.getAttribute('aria-pressed') === 'true'));
  await page.click('#curStage details summary');
  const det = await page.$eval('#curStage details', d => [d.open, d.querySelectorAll('.cur-steps li').length]);
  check(label, '<details> 열림', det[0] && det[1] === 7, `open ${det[0]}, 단계 ${det[1]}`);
  o = await overflow(page);
  check(label, '세부 진행 펼친 뒤 가로 넘침 0', o.sw <= o.iw, `${o.sw} / ${o.iw}`);
  await page.click('#curStage .cur-go');
  await page.waitForTimeout(150);
  ctxText = await page.$eval('#mailCtx', e => e.hidden ? '' : e.textContent);
  check(label, '이 과정으로 문의하기 → #mailCtx 갱신', ctxText.includes(L.courseCtx), ctxText);
  subj = await mailSubject(page, '#mailHero');
  check(label, '과정 → mailto subject 반영', subj === L.courseSubj, subj);
  await tabBtn(page, L.tab.all).click();
  await page.waitForTimeout(300);
  check(label, '전체 복귀 8건', (await vis()).length === 8);

  // 4. 강사, 수상
  const talk = await page.textContent('#teachers [data-qa=talk-history]');
  check(label, '특강 경력 4곳', L.talks.every(s => talk.includes(s)), talk);
  check(label, '특강 경력 날짜 미표기', !L.talkDate.test(talk), talk);
  const nAw = await page.$$eval('#teachers .awards-list > li', l => l.length);
  check(label, '수상 5건', nAw === 5, `${nAw}건`);

  // 5. 솔리오 탭
  const nSol = await page.$$eval('#solio [role=tab]', l => l.length);
  check(label, '#solio 탭 6개', nSol === 6, `${nSol}개`);
  await page.click('#tour-t-office');
  await page.waitForTimeout(550);
  const sol = await page.evaluate(() => [document.getElementById('tour-p-office').hidden, document.getElementById('tour-p-todo').hidden, document.getElementById('tour-t-office').getAttribute('aria-selected')]);
  check(label, '#solio 탭 패널 전환', sol[0] === false && sol[1] === true && sol[2] === 'true', sol.join(','));
  await page.waitForFunction(() => { const i = document.querySelector('#tour-p-office img'); return i.complete; }, null, { timeout: 5000 }).catch(() => {});
  const solImg = await page.$eval('#tour-p-office img', i => i.naturalWidth);
  check(label, '#solio 전환 패널 이미지 로드', solImg > 0, `naturalWidth ${solImg}`);
  await page.click('#tour-t-todo');

  // 6. 문의: 시간 범위, 복사, 복사 실패 폴백, PDF
  const scope = await page.$$eval('#ask .ask-arms li', l => l.map(li => [li.querySelector('b').textContent, li.querySelector('span').textContent]));
  check(label, '#ask 가능 범위 3칸, 강의 시간 범위', scope.map(x => x[0]).join('|') === L.scope.join('|') && scope[1][1] === L.scopeTime, scope.map(x => x.join(': ')).join(' / '));
  await page.click('#copyBtn');
  await page.waitForTimeout(200);
  const cp = await page.textContent('#copyBtn');
  check(label, `#copyBtn → ${L.copied}`, cp.trim() === L.copied, cp);
  await page.waitForTimeout(2300);
  check(label, '2.2초 뒤 원래 문구', (await page.textContent('#copyBtn')).trim() === L.copyIdle);
  // 클립보드와 대체 복사가 모두 막힌 브라우저: 직접 복사 안내가 3.2초 뜬 뒤 돌아온다
  await page.evaluate(() => {
    window.__qaCopy = [navigator.clipboard && navigator.clipboard.writeText, document.execCommand];
    if (navigator.clipboard) navigator.clipboard.writeText = () => Promise.reject(new Error('qa: 막힘'));
    document.execCommand = () => false;
  });
  await page.click('#copyBtn');
  await page.waitForTimeout(200);
  const cf = (await page.textContent('#copyBtn')).trim();
  check(label, `복사 실패 → ${L.copyFail}`, cf === L.copyFail, cf);
  await page.waitForTimeout(2300);
  check(label, '복사 실패 안내는 2.2초에 아직 유지', (await page.textContent('#copyBtn')).trim() === L.copyFail);
  await page.waitForTimeout(1100);
  check(label, '3.2초 뒤 원래 문구', (await page.textContent('#copyBtn')).trim() === L.copyIdle);
  await page.evaluate(() => { const [w, e] = window.__qaCopy; if (navigator.clipboard && w) navigator.clipboard.writeText = w; document.execCommand = e; });
  const pdf = await page.$$eval('a[href$=".pdf"]', l => l.map(a => [a.getAttribute('href'), a.getAttribute('download')]));
  check(label, `PDF 경로 ${PDF_PATH}`, pdf.length === 2 && pdf.every(([h, d]) => h === PDF_PATH && d === L.pdfName), pdf.map(x => x.join(' ')).join(' / '));
  const pdfRes = await page.evaluate(async p => { const r = await fetch(p); return [r.status, r.headers.get('content-type')]; }, PDF_PATH);
  check(label, 'PDF 파일 응답 200', pdfRes[0] === 200, pdfRes.join(' '));

  // 7. 금지어, 새 문구 기호
  const txt = await page.evaluate(() => [document.title, document.querySelector('meta[name=description]').content, document.body.innerText].join('\n'));
  const hits = L.bannedText.filter(w => txt.includes(w));
  const br = new RegExp(BRANDS).exec(txt);
  check(label, '금지어, AI 브랜드명 0건', hits.length === 0 && !br, [...hits, br && br[0]].filter(Boolean).join(', '));
  const htmlNow = await page.content();
  const htmlHits = BANNED_HTML.filter(w => htmlNow.includes(w));
  check(label, '옛 Google Forms 링크 0건', htmlHits.length === 0, htmlHits.join(', '));
  const dots = await page.evaluate(() => {
    const meta = ['meta[name=description]', 'meta[property="og:title"]', 'meta[property="og:description"]'].map(s => document.querySelector(s)?.content || '').join('\n');
    return ['header.hero', '.edge .arms', '#formats', '#curriculum', '#teachers', '#ask'].filter(s => /[·—]/.test(document.querySelector(s).innerText))
      .concat(/[·—]/.test(document.title + meta) ? ['title/meta'] : [])
      .concat(/[·—]/.test(document.getElementById('live-prev').textContent + document.getElementById('live-next').textContent) ? ['라이브 시계'] : []);
  });
  check(label, '새 구역, title/meta, 시계에 가운뎃점, 줄표 0', dots.length === 0, dots.join(', '));

  // 1(끝). 오류
  await page.waitForTimeout(200);
  check(label, '콘솔, 페이지, 네트워크 오류 0', errors.length === 0, errors.join(' | '));
  await ctx.close();
  return stubbed;
}

async function capture(vp, label, sels, L) {
  const { ctx, page } = await open(vp, L.path + '?still');
  await scrollAll(page);
  for (const [name, sel] of sels) {
    const el = page.locator(sel).first();
    // 고정 메뉴가 긴 구역 캡처 중간에 겹쳐 찍히지 않게, 첫 화면 외에는 잠시 숨긴다
    await page.evaluate(hide => { document.querySelector('.nav').style.visibility = hide ? 'hidden' : ''; }, name !== 'hero');
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const file = path.join(SHOTS, `${L.vp.trim() ? L.vp.trim() + '-' : ''}${label}-${name}.png`);
    await el.screenshot({ path: file });
  }
  await ctx.close();
}

let stubbed = [];
try {
  for (const L of LANGS) {
    stubbed = stubbed.concat(await run({ width: 1440, height: 900 }, '1440', L));
    stubbed = stubbed.concat(await run({ width: 390, height: 844 }, '390', L));
    if (SHOTS) {
      await capture({ width: 1440, height: 900 }, '1440', [['hero', 'header.hero'], ['formats', '#formats'], ['curriculum', '#curriculum'], ['teachers', '#teachers'], ['ask', '#ask']], L);
      await capture({ width: 390, height: 844 }, '390', [['hero', 'header.hero'], ['curriculum', '#curriculum'], ['ask', '#ask']], L);
    }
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
