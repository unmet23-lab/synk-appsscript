// 1호 도서 자체결제 시안 셋(a, b, c)과 비교 허브를 실제 크롬으로 열어 기계 검사하고 캡처를 남긴다.
//   node docs/디자인/자체결제_시안_20261207/qa/shoot.mjs
// 저장소 루트를 Node 내장 http로 띄우고(포트 자동) Playwright를 설치된 Chrome(channel: 'chrome')으로 돌린다.
// 캡처 15장(시안마다 웹 첫 화면, 결제 진행, 결제 완료, 솔리오 앱 결제, 모바일 390)은
// 저장소 밖 .tmp/checkout-mockups-shots/에 남는다(공개 저장소에 PNG를 넣지 않는다).
//
// 화면마다 보는 것: console.error 0, pageerror 0, 가로 넘침 0, SUIT Variable 실제 적재, 모든 <img> 적재,
// 금지어 0(웹북 코드, 웹북 입장 코드, 원클릭, 하네스는 스타터 킷 파일명 .zip만 예외, 지휘 스위치, 띠지, 영문 대문자 꼬리표, PC 경로).
// 구성 선택은 제목 아래 「공통 포함」 한 줄이 있고 두 칸에는 84쪽, 11종을 되풀이하지 않는지.
// 클릭 시험: 구성 바꾸면 금액 갱신, 동의 없이 결제하면 막힘, 결제하면 영수증과 데모 코드, 복사 피드백,
// 처음으로 돌아가기, 앱 결제 뒤 서재 잠금 해제, 시안 전환 도크의 표시와 숨김, 비교 허브 전환.
// clean=1 화면에 내부 시안 문구(체험, 예시 가격, 출시 예정, 판결 등) 0, 「개정 1.3판 정식 출시」와 즉시 수령 문장(「결제」와 「직후」는 붙여 씀) 표기.
// c-2에서 받을 이메일 입력칸과 증빙 줄이 고정 푸터 위로 잘리지 않는지, 모바일 제목과 소개의 마지막 줄 고아 여부.
// 첫 화면 좌표: a-1, b-2, c-1, c-2, c-5(모바일 포함)와 세 앱 결제(a-4, b-4, c-4)에서 주 결제 버튼의 getBoundingClientRect().bottom이 뷰포트 높이 안,
// c는 구매 바가 첫 화면과 시트 열림에서 숨고 히어로 아래로 내렸을 때만 보이는지.
// 하나라도 걸리면 종료 코드 1.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const folder = path.relative(root, path.resolve(here, '..')).split(path.sep).join('/');
const outDir = path.join(root, '.tmp', 'checkout-mockups-shots');
const require = createRequire(import.meta.url);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

function serve() {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    const file = path.resolve(root, '.' + p);
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

async function launch(chromium) {
  const tries = [{ channel: 'chrome' }, { channel: 'msedge' }, {}];
  let last;
  for (const t of tries) {
    try { return { browser: await chromium.launch({ headless: true, ...t }), how: t.channel || 'playwright chromium' }; } catch (e) { last = e; }
  }
  throw last;
}

const BANNED = ['웹북 코드', '웹북 입장 코드', '원클릭', '하네스', '지휘 스위치', '띠지', 'BEST SELLER', 'PREMIUM', 'INSTANT ACCESS', 'RECOMMENDED', 'BESTSELLER', 'C:\\Users', '—', '4.9점', '★'];
const KIT_FILE_RE = /하네스_스타터킷_v[\d.]+\.zip/g;
// 고객이 보는 화면(clean=1) 본문에 남으면 안 되는 내부 작업 문구와 출시 날짜 충돌
const INTERNAL = ['출시 예정', '2027년 2월', '(체험)', '체험', '시안', '예시 가격', '출시 전', '판결', '스타터 킷', '열람 코드', '실측'];
// clean=1 첫 화면이 한 목소리로 말해야 하는 두 문장
const LAUNCH = '개정 1.3판 정식 출시';
// 즉시 수령 문장(시안 B는 버튼 아래 짧은 판). 「결제 직후」는 줄 끝에서 갈라지지 않게 붙여 쓴다
const INSTANT_LONG = '결제 직후 전자책 PDF, 바로 쓰는 작업 폴더 11종, 매주 갱신되는 웹북 비밀번호를 바로 받습니다';
const INSTANT = { a: INSTANT_LONG, b: '결제 직후 PDF, 작업 폴더, 전용 웹북 비밀번호를 바로 받습니다', c: INSTANT_LONG };

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = require(path.join(root, 'node_modules', 'playwright'))); }

fs.mkdirSync(outDir, { recursive: true });
const server = await serve();
const base = `http://127.0.0.1:${server.address().port}/${encodeURI(folder)}/`;
const { browser, how } = await launch(chromium);
console.log(`브라우저: ${how}\n캡처 위치: ${outDir}\n`);

const fails = [];
const passes = [];
let shots = 0;
const ok = (label, cond, detail = '') => {
  if (cond) passes.push(label); else fails.push(`${label}${detail ? ` (${detail})` : ''}`);
  return cond;
};

async function open(url, viewport) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.replace(/\/[^/]*\/[^/]*\/$/, '') }).catch(() => {});
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(base + url, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1100);
  return { page, context, errors };
}

async function inspect(label, page, errors) {
  const r = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    fonts: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')),
    badImgs: [...document.images].filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => i.getAttribute('src')),
    imgs: document.images.length,
    text: document.body.innerText,
  }));
  ok(`${label}: console.error와 pageerror 0`, errors.length === 0, errors.slice(0, 3).join(' | '));
  ok(`${label}: 가로 넘침 0`, r.overflow <= 0, `${r.overflow}px`);
  ok(`${label}: SUIT Variable 적재`, r.fonts.includes('SUIT Variable'), r.fonts.join(','));
  ok(`${label}: 이미지 ${r.imgs}장 모두 적재`, r.badImgs.length === 0, r.badImgs.join(','));
  const text = r.text.replace(KIT_FILE_RE, '');
  const hits = BANNED.filter((w) => text.includes(w));
  ok(`${label}: 금지어 0`, hits.length === 0, hits.join(','));
  return r;
}

function clean(label, text) {
  const hits = INTERNAL.filter((w) => text.includes(w));
  ok(`${label}: 내부 시안 문구와 날짜 충돌 0`, hits.length === 0, hits.join(','));
}

// 글 덩이의 마지막 줄이 한두 낱말만 남은 고아 줄이 아닌지 잰다(마지막 줄 너비가 가장 긴 줄의 40% 이상).
async function noOrphan(label, page, sel) {
  const r = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const range = document.createRange();
    range.selectNodeContents(el);
    const lines = new Map();
    for (const b of range.getClientRects()) {
      if (b.width < 1) continue;
      const k = Math.round(b.top / 4);
      const l = lines.get(k) || { left: Infinity, right: -Infinity };
      l.left = Math.min(l.left, b.left); l.right = Math.max(l.right, b.right);
      lines.set(k, l);
    }
    const w = [...lines.entries()].sort((a, b) => a[0] - b[0]).map(([, l]) => Math.round(l.right - l.left));
    return w;
  }, sel);
  const ratio = r && r.length > 1 ? r[r.length - 1] / Math.max(...r) : 1;
  ok(`${label}: ${sel} 마지막 줄 고아 없음`, !!r && ratio >= 0.4, r ? `줄 너비 ${r.join('/')}` : '없음');
}

async function shot(page, name) {
  await page.screenshot({ path: path.join(outDir, name) });
  shots += 1;
}

const txt = (page, sel) => page.locator(sel).first().innerText();

// 주 결제 버튼이 스크롤 없이 지금 화면 안에 통째로 보이는지 좌표로 잰다(시트가 미끄러져 들어오는 시간을 기다린 뒤).
async function fits(label, page, sel) {
  const r = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), h: innerHeight, w: innerWidth };
  }, sel);
  ok(`${label}: ${sel} 버튼이 첫 화면 안(bottom <= ${r?.h})`, !!r && r.top >= 0 && r.bottom <= r.h && r.left >= 0 && r.right <= r.w, r ? `top ${r.top}, bottom ${r.bottom}, 화면 ${r.w}×${r.h}` : '없음');
}
const barShown = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-qa=buy-bar]');
  const cs = getComputedStyle(b);
  return Number(cs.opacity) > 0.5 && cs.pointerEvents !== 'none' && cs.visibility === 'visible';
});

for (const v of ['a', 'b', 'c']) {
  const W = { width: 1440, height: 900 };
  const M = { width: 390, height: 844 };

  // 1. 홈페이지 첫 화면
  {
    const { page, context, errors } = await open(`${v}.html?mode=web&clean=1`, W);
    const r = await inspect(`${v} 웹 첫 화면`, page, errors);
    clean(`${v} 웹 첫 화면`, r.text);
    ok(`${v} 웹: 「${LAUNCH}」 표기`, r.text.includes(LAUNCH));
    const html = await page.evaluate(() => document.body.textContent);
    ok(`${v} 웹: 즉시 수령 문장 표기(결제와 직후 붙여 씀)`, html.includes('결제 직후') && html.replace(/ /g, ' ').includes(INSTANT[v].replace(/ /g, ' ')), INSTANT[v]);
    ok(`${v} 웹: 구성 선택 공통 포함 한 줄`, (await page.locator('[data-qa=common]').count()) >= 1 && (await page.locator('[data-qa=common]').first().textContent()).startsWith('공통 포함: 84쪽 전자책 PDF'));
    const subs = await page.locator('[data-qa=opt] .ck-opt-sub').allTextContents();
    ok(`${v} 웹: 구성 두 칸에 공통 문구 되풀이 없음`, subs.length === 2 && subs.every((t) => !t.includes('84쪽') && !t.includes('11종')), subs.join(' / '));
    ok(`${v} 웹: clean=1에서 도크 숨김`, (await page.locator('[data-qa=dock]').count()) === 0);
    ok(`${v} 웹: 첫 화면에 실제 책 그림`, await page.locator('[data-qa=hero] img').first().isVisible());
    if (v === 'a') await fits('a 웹 첫 화면', page, '[data-qa=pay]');
    if (v === 'a') await fits('a 웹 첫 화면 동의', page, '[data-qa=agree]');
    if (v === 'c') {
      await fits('c 웹 첫 화면 히어로 구매', page, '[data-qa=hero] [data-qa=buy-open]');
      ok('c 웹 첫 화면: 구매 바 숨김', !(await barShown(page)));
      await page.evaluate(() => scrollTo(0, document.querySelector('[data-qa=hero]').getBoundingClientRect().bottom + scrollY + 40));
      await page.waitForTimeout(700);
      ok('c 웹: 히어로 아래로 내리면 구매 바가 나타남', await barShown(page));
      await page.evaluate(() => scrollTo(0, 0));
      await page.waitForTimeout(700);
      ok('c 웹: 다시 올리면 구매 바가 숨음', !(await barShown(page)));
    }
    await shot(page, `${v}-1-web.png`);
    await context.close();
  }
  // 2. 결제 진행(시트 열림 또는 결제 칸까지 스크롤)
  {
    const { page, context, errors } = await open(`${v}.html?mode=web&clean=1&step=checkout`, W);
    const r2 = await inspect(`${v} 결제 진행`, page, errors);
    clean(`${v} 결제 진행`, r2.text);
    ok(`${v} 결제 진행: 결제 버튼 문구에 (체험) 없음`, !(await txt(page, '[data-qa=pay-label]')).includes('체험'));
    ok(`${v} 결제 진행: 결제 버튼 보임`, await page.locator('[data-qa=pay]').isVisible());
    if (v === 'c') ok('c 결제 진행: step=checkout에서 시트 열림', (await page.locator('[data-qa=sheet]').getAttribute('data-open')) === '1');
    if (v !== 'a') { await page.waitForTimeout(v === 'c' ? 300 : 0); await fits(`${v} 결제 진행`, page, '[data-qa=pay]'); await fits(`${v} 결제 진행 동의`, page, '[data-qa=agree]'); }
    if (v === 'c') ok('c 결제 진행: 시트가 열리면 구매 바 숨김', !(await barShown(page)));
    if (v === 'c') {
      // 받을 이메일 입력칸과 증빙 선택 줄이 고정 푸터 위로 잘리지 않고 통째로 보이는지
      const g = await page.evaluate(() => {
        const foot = document.querySelector('.c-sfoot').getBoundingClientRect();
        const box = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom) }; };
        return { foot: Math.round(foot.top), email: box('[data-qa=email]'), proof: box('.ck-proof-row'), scrollTop: document.querySelector('.c-sscroll').scrollTop };
      });
      ok('c 결제 진행: 이메일 입력칸 bottom이 고정 푸터 top 위', g.email.top >= 64 && g.email.bottom <= g.foot && g.scrollTop === 0, `이메일 ${g.email.top}~${g.email.bottom}, 푸터 top ${g.foot}`);
      ok('c 결제 진행: 증빙 선택 줄 bottom이 고정 푸터 top 위', g.proof.bottom <= g.foot, `증빙 ${g.proof.top}~${g.proof.bottom}, 푸터 top ${g.foot}`);
    }
    await shot(page, `${v}-2-checkout.png`);
    await context.close();
  }
  // 3. 결제 완료 영수증
  {
    const { page, context, errors } = await open(`${v}.html?mode=web&clean=1&step=done`, W);
    const r3 = await inspect(`${v} 결제 완료`, page, errors);
    clean(`${v} 결제 완료`, r3.text);
    ok(`${v} 결제 완료: 영수증 보임`, await page.locator('[data-qa=done]').isVisible());
    ok(`${v} 결제 완료: 주문번호`, (await txt(page, '[data-qa=order]')) === 'SYNK-202702-0041');
    ok(`${v} 결제 완료: 데모 코드`, (await txt(page, '[data-qa=code]')) === 'SYNK-DEMO-2027');
    await shot(page, `${v}-3-done.png`);
    await context.close();
  }
  // 4. 솔리오 앱 결제
  {
    const { page, context, errors } = await open(`${v}.html?mode=app&clean=1`, W);
    const r4 = await inspect(`${v} 앱 결제`, page, errors);
    clean(`${v} 앱 결제`, r4.text);
    ok(`${v} 앱: 서재 탭 구조`, (await page.locator('.sx-tab').allInnerTexts()).join('|') === '홈|사무실|서재');
    ok(`${v} 앱: 결제 버튼 보임`, await page.locator('[data-qa=pay]').isVisible());
    await page.waitForTimeout(300);
    await fits(`${v} 앱 결제`, page, '[data-qa=pay]');
    await fits(`${v} 앱 결제 동의`, page, '[data-qa=agree]');
    await shot(page, `${v}-4-app.png`);
    await context.close();
  }
  // 5. 모바일 첫 화면
  {
    const { page, context, errors } = await open(`${v}.html?mode=web&clean=1`, M);
    const r5 = await inspect(`${v} 모바일`, page, errors);
    clean(`${v} 모바일`, r5.text);
    if (v === 'c') ok('c 모바일 첫 화면: 구매 바 숨김', !(await barShown(page)));
    if (v === 'c') await fits('c 모바일 첫 화면 히어로 구매', page, '[data-qa=hero] [data-qa=buy-open]');
    const titles = { a: ['.a-h1', '.a-promise'], b: ['.b-h1', '.b-promise'], c: ['.c-h1', '.c-title'] }[v];
    for (const t of titles) await noOrphan(`${v} 모바일`, page, t);
    await shot(page, `${v}-5-mobile.png`);
    await context.close();
  }

  // 클릭 시험: 웹 결제 전 과정
  {
    const { page, context, errors } = await open(`${v}.html?mode=web&clean=1`, W);
    if (v === 'c') {
      await page.click('[data-qa=buy-open]');
      await page.waitForTimeout(650);
      ok('c 클릭: 지금 구매하기로 시트 열림', (await page.locator('[data-qa=sheet]').getAttribute('data-open')) === '1');
    }
    ok(`${v} 클릭: 기본 39,000원`, (await txt(page, '[data-qa=price]')) === '39,000원');
    await page.click('[data-qa=opt][data-v=s12]');
    ok(`${v} 클릭: 구성 바꾸면 결제 금액 59,000원`, (await txt(page, '[data-qa=price]')) === '59,000원');
    ok(`${v} 클릭: 공급가액 53,636원과 부가세 5,364원`, (await txt(page, '[data-qa=supply]')) === '53,636원' && (await txt(page, '[data-qa=vat]')) === '5,364원');
    ok(`${v} 클릭: 결제 버튼 금액 갱신`, (await txt(page, '[data-qa=pay-label]')).includes('59,000원'));
    if (v === 'c') ok('c 클릭: 구매 바 금액 갱신', (await txt(page, '[data-live-price]')) === '59,000원');
    await page.click('[data-qa=method][data-v=kakao]');
    ok(`${v} 클릭: 결제 수단 카카오페이 선택`, (await page.locator('[data-qa=method][data-v=kakao]').getAttribute('aria-pressed')) === 'true');
    await page.click('[data-qa=proof][data-v=biz]');
    await page.fill('[data-qa=email]', 'demo-reader@example.com');
    await page.click('[data-qa=pay]');
    await page.waitForTimeout(800);
    ok(`${v} 클릭: 동의 없이 결제하면 안내가 뜨고 넘어가지 않음`, (await page.locator('[data-qa=err]').isVisible()) && (await page.locator('[data-qa=done]').count()) === 0);
    await page.check('[data-qa=agree]');
    await page.click('[data-qa=pay]');
    await page.waitForSelector('[data-qa=done]', { state: 'visible', timeout: 3000 }).catch(() => {});
    ok(`${v} 클릭: 결제하면 영수증으로 전환`, await page.locator('[data-qa=done]').isVisible());
    if (await page.locator('[data-qa=done]').count()) {
      ok(`${v} 클릭: 영수증 데모 코드`, (await txt(page, '[data-qa=code]')) === 'SYNK-DEMO-2027');
      ok(`${v} 클릭: 영수증 결제 수단과 금액`, (await txt(page, '[data-qa=paid-method]')) === '카카오페이' && (await txt(page, '[data-qa=paid-amount]')) === '59,000원');
      ok(`${v} 클릭: 영수증 이메일`, (await txt(page, '[data-qa=done]')).includes('demo-reader@example.com'));
      for (const q of ['dl-pdf', 'dl-kit', 'open-web', 'synced']) ok(`${v} 클릭: 즉시 수령 ${q}`, await page.locator(`[data-qa=${q}]`).isVisible());
      await page.click('[data-qa=copy]');
      await page.waitForTimeout(150);
      ok(`${v} 클릭: 복사됨 피드백`, (await txt(page, '[data-qa=copy]')) === '복사됨');
      await page.waitForTimeout(1700);
      ok(`${v} 클릭: 1.6초 뒤 복사로 돌아옴`, (await txt(page, '[data-qa=copy]')) === '복사');
      await inspect(`${v} 클릭 뒤 영수증`, page, errors);
      await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), page.click('[data-qa=restart]')]);
      await page.waitForTimeout(400);
      ok(`${v} 클릭: 처음으로 돌아가기`, (await page.locator('[data-qa=done]').count()) === 0 && (await page.locator('[data-qa=checkout]').count()) === 1);
    }
    await context.close();
  }
  // 클릭 시험: 모바일 결제
  {
    const { page, context, errors } = await open(`${v}.html?mode=web&clean=1`, M);
    if (v === 'c') { await page.click('[data-qa=buy-open]'); await page.waitForTimeout(650); await fits('c 모바일 시트', page, '[data-qa=pay]'); }
    await page.locator('[data-qa=agree]').scrollIntoViewIfNeeded();
    await page.check('[data-qa=agree]');
    await page.click('[data-qa=pay]');
    await page.waitForSelector('[data-qa=done]', { state: 'visible', timeout: 3000 }).catch(() => {});
    ok(`${v} 모바일 클릭: 결제 완료`, await page.locator('[data-qa=done]').isVisible());
    await inspect(`${v} 모바일 영수증`, page, errors);
    await context.close();
  }
  // 클릭 시험: 앱 결제 뒤 서재 잠금 해제
  {
    const { page, context, errors } = await open(`${v}.html?mode=app&clean=1`, W);
    const item = page.locator('[data-qa=shelf-item]');
    ok(`${v} 앱 클릭: 처음에는 잠김`, (await item.getAttribute('data-locked')) === '1');
    await page.check('[data-qa=agree]');
    await page.click('[data-qa=pay]');
    await page.waitForFunction(() => document.querySelector('[data-qa=shelf-item]')?.dataset.locked === '0', null, { timeout: 3000 }).catch(() => {});
    ok(`${v} 앱 클릭: 결제 뒤 서재 잠금 해제`, (await item.getAttribute('data-locked')) === '0');
    ok(`${v} 앱 클릭: 앱 안 영수증 데모 코드`, (await txt(page, '[data-qa=code]')) === 'SYNK-DEMO-2027');
    if (v === 'c') { await page.click('[data-qa=to-shelf]'); await page.waitForTimeout(650); }
    else { await page.locator('[data-qa=sheet-close]').first().evaluate((el) => el.click()); await page.waitForTimeout(650); }
    for (const q of ['open-pdf', 'open-week', 'install-kit']) ok(`${v} 앱 클릭: 서재 ${q} 단추`, await page.locator(`[data-qa=${q}]`).isVisible());
    await inspect(`${v} 앱 잠금 해제`, page, errors);
    fs.mkdirSync(path.join(outDir, 'extra'), { recursive: true });
    await page.screenshot({ path: path.join(outDir, 'extra', `${v}-app-unlocked.png`) });
    await context.close();
  }
  // 도크: clean이 아니면 보이고 링크가 맞다
  {
    const { page, context, errors } = await open(`${v}.html?mode=web`, W);
    const dock = page.locator('[data-qa=dock]');
    ok(`${v} 도크: 보임`, await dock.isVisible());
    const t = await dock.innerText();
    ok(`${v} 도크: 전환 항목`, ['홈페이지 결제', '솔리오 앱 결제', '비교 허브', 'A', 'B', 'C'].every((w) => t.includes(w)));
    ok(`${v} 도크: 시안 안내(실제 결제 없음, 예시 가격)`, t.includes('실제 결제는 일어나지 않') && t.includes('가격은 예시'));
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), dock.locator('text=솔리오 앱 결제').click()]);
    ok(`${v} 도크: 앱 결제로 전환`, (await page.locator('[data-qa=app]').count()) === 1);
    await inspect(`${v} 도크 앱`, page, errors);
    await context.close();
  }
}

// 비교 허브
{
  const { page, context, errors } = await open('index.html', { width: 1440, height: 900 });
  await inspect('허브', page, errors);
  ok('허브: 시안 안내 보임', await page.locator('[data-qa=hub-note]').isVisible() && (await txt(page, '[data-qa=hub-note]')).includes('실제 결제는 일어나지 않'));
  await page.click('[data-qa=hub-variant] [data-v=b]');
  await page.click('[data-qa=hub-view] [data-v=app]');
  ok('허브: 시안 B 앱 결제로 전환', (await page.locator('[data-qa=hub-frame]').getAttribute('src')) === 'b.html?mode=app&clean=1');
  ok('허브: 새 탭 링크 갱신', (await page.locator('[data-qa=hub-open]').getAttribute('href')) === 'b.html?mode=app');
  await page.click('[data-qa=hub-view] [data-v=m]');
  const box = await page.locator('[data-qa=hub-frame]').boundingBox();
  ok('허브: 모바일 390×844 프레임', box && Math.round(box.width) === 390 && Math.round(box.height) === 844);
  await page.click('[data-qa=hub-ref]');
  ok('허브: 참고 실측 13곳 표', (await page.locator('[data-qa=hub-ref-panel] table').first().locator('tbody tr').count()) === 13);
  ok('허브: Recent 인터랙션 5종', (await page.locator('[data-qa=hub-ref-panel] table').nth(1).locator('tbody tr').count()) === 5);
  await page.waitForTimeout(900);
  await inspect('허브 참고 패널', page, errors);
  await context.close();
}

await browser.close();
server.close();

console.log(`캡처 ${shots}장(참고용 잠금 해제 3장은 extra/),  통과 ${passes.length}건, 실패 ${fails.length}건`);
if (fails.length) {
  for (const f of fails) console.log('  실패: ' + f);
  process.exit(1);
}
console.log('모두 통과');
