#!/usr/bin/env node
// PATH 홈 C 판을 1440과 390에서 열어 보고 구간마다 찍는다(2026-12-15).
//   node docs/디자인/PATH_클라이언트_20261214/홈C_시험.mjs [http://127.0.0.1:5411] [--찍기]
// 미리 보기 서버(미리보기.cjs 5411)가 떠 있어야 한다.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '캡처');
const base = (process.argv.find((a) => a.startsWith('http')) || 'http://127.0.0.1:5411') + '/docs/디자인/PATH_클라이언트_20261214/홈C.html?shot';
const shoot = process.argv.includes('--찍기');
let pass = 0, fail = 0;
const ok = (c, msg) => { c ? pass++ : (fail++, console.log('  실패:', msg)); };

async function settled(p) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    document.querySelectorAll('img[loading=lazy]').forEach((i) => { i.loading = 'eager'; });
    await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
  });
  await p.waitForTimeout(500);
}
async function save(file, buf) {
  for (let i = 0; ; i++) { try { fs.writeFileSync(file, buf); return; } catch (e) { if (i >= 8) throw e; await new Promise((r) => setTimeout(r, 400 * (i + 1))); } }
}
// 구간 하나를 화면 맨 위에 두고 그 화면 높이만큼 찍는다(사람이 그 자리에서 보는 그대로)
async function at(p, sel, name, w) {
  await p.evaluate((s) => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY); }, sel);
  await p.waitForTimeout(650);
  if (shoot) await save(path.join(OUT, `홈C_${name}_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 86 }));
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
for (const [w, h, dsf] of [[1440, 900, 1], [390, 844, 2]]) {
  const phone = w < 600, tag = String(w);
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, isMobile: phone, hasTouch: phone, locale: 'ko-KR' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto(base, { waitUntil: 'networkidle' });
  await settled(p);

  const f = await p.evaluate(() => ({
    over: document.documentElement.scrollWidth - window.innerWidth,
    due: !document.querySelector('#due').hidden && document.querySelector('#due').textContent.replace(/\s+/g, ' ').trim(),
    dues: [...document.querySelectorAll('#dues li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
    duesShown: getComputedStyle(document.querySelector('#dues')).display !== 'none',
    nav: [...document.querySelectorAll('.top nav a')].map((a) => a.textContent.trim()),
    h1: [...document.querySelectorAll('.hero h1 > span')].map((s) => s.scrollWidth <= s.clientWidth + 1 && s.getBoundingClientRect().right <= window.innerWidth),
    steps: document.querySelectorAll('#steps li').length,
    walkImg: [...document.querySelectorAll('#steps img')].map((i) => decodeURIComponent(i.getAttribute('src'))),
    walkGo: [...document.querySelectorAll('#steps a')].map((a) => a.getAttribute('href')),
    rows: document.querySelectorAll('#ptbody tr').length, fee: document.querySelector('#ptbody td.r')?.textContent,
    strip: document.querySelectorAll('#strip button').length, stage: document.querySelector('#stage-t').textContent,
    stageImg: decodeURIComponent(document.querySelector('#stage > img.on')?.getAttribute('src') || ''),
    links: [...document.querySelectorAll('a[href*="앱"]')].map((a) => a.getAttribute('href')).filter((x) => !/앱C\.html/.test(x) && !/^홈/.test(x)),
    // 노랑(지금 단계 표시 색)은 홈에 쓰지 않는다: 붉은 값이 높고 푸른 값이 낮은 글자나 바탕이 있는지 본다
    yellow: [...document.querySelectorAll('body *')].some((el) => { const cs = getComputedStyle(el); return [cs.color, cs.backgroundColor].some((c) => { const m = c.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/); return m && (m[4] == null || +m[4] > 0.1) && +m[1] > 220 && +m[2] > 160 && +m[3] < 90; }); }),
    broken: [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.getAttribute('src')),
  }));
  ok(f.over <= 0, `${tag}: 가로 넘침 ${f.over}`);
  ok(f.due && /D-\d+|오늘/.test(f.due), `${tag}: 첫 화면의 가장 가까운 마감 ${f.due}`);
  ok(f.dues.length >= 2 && f.dues.every((x) => /D-\d+|오늘/.test(x)) && f.duesShown === !phone, `${tag}: 다가오는 접수 판(넓은 화면만) ${f.dues.length}줄 ${f.duesShown}`);
  ok(!f.nav.some((x) => /SHIFT|엔터테인먼트|앱 열기/.test(x)) && f.nav.includes('대학 비교'), `${tag}: 머리줄은 PATH 메뉴, 앱 열기는 첫 화면 단추 하나 ${f.nav.join(', ')}`);
  ok(f.h1.every(Boolean), `${tag}: 큰 제목 두 줄이 화면 안에`);
  ok(f.steps === 5 && f.walkImg.every((s) => /^그림\/내길\/[a-z]+\.webp$/.test(s)) && f.walkGo.join() === ['programs', 'docs', 'practice', 'settle', 'jobs'].map((g) => `앱C.html#/${g}`).join(), `${tag}: 다섯 걸음은 사진 연작과 앱의 그 화면 링크 ${f.walkImg.join(', ')}`);
  ok(f.rows >= 5 && /만 원$|만 [\d,]+원$/.test(f.fee || ''), `${tag}: 과정 표 ${f.rows}줄, 금액 꼴 ${f.fee}`);
  ok(f.strip === 8 && f.stage === '입학 면접' && /그림\/연습\/interview\.webp$/.test(f.stageImg), `${tag}: 연습 첫 장면은 실사 면접 ${f.stageImg}`);
  ok(!f.links.length, `${tag}: 앱 링크는 모두 앱 C로 ${f.links.join(', ')}`);
  ok(!f.yellow, `${tag}: 노랑 없음`);
  ok(!f.broken.length, `${tag}: 깨진 그림 ${f.broken.join(', ')}`);

  // 다섯 걸음: 사진이 모두 뜨고 설명과 누르면 할 일(과정 비교하기 따위)이 펼치지 않아도 보인다. 넓은 화면은 한 줄 다섯 칸, 휴대폰은 사진이 왼쪽인 줄
  await p.locator('#steps').scrollIntoViewIfNeeded();
  await p.waitForFunction(() => [...document.querySelectorAll('#steps img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {});
  const wk = await p.evaluate(() => [...document.querySelectorAll('#steps li')].map((li) => { const ph = li.querySelector('.ph').getBoundingClientRect(), cap = li.querySelector('.cap').getBoundingClientRect(), ds = li.querySelector('.ds').getBoundingClientRect();
    const cta = li.querySelector('.cta'), cr = cta?.getBoundingClientRect();
    return { top: Math.round(ph.top), left: ph.right <= cap.left + 1, below: ph.bottom <= cap.top + 1, ds: ds.height > 18, img: li.querySelector('img').naturalWidth > 0, cta: !!cr && cr.height > 10 && cr.top >= ds.bottom - 1 && /\S/.test(cta.textContent) }; }));
  ok(wk.every((x) => x.img && x.ds && x.cta) && (phone ? wk.every((x) => x.left) : new Set(wk.map((x) => x.top)).size === 1 && wk.every((x) => x.below)), `${tag}: 다섯 걸음 짜임 ${JSON.stringify(wk)}`);
  if (!phone) {
    await p.hover('#strip button[data-i="5"]');
    await p.waitForTimeout(500);
    ok(/카페/.test(await p.locator('#stage-t').textContent()), `${tag}: 장면 줄에 손을 올리면 무대가 바뀐다`);
    await p.hover('#strip button[data-i="0"]');
    await p.mouse.move(5, 5);
  } else {
    await p.click('#strip button[data-i="5"]');
    await p.waitForTimeout(400);
    ok(/카페/.test(await p.locator('#stage-t').textContent()), `${tag}: 장면을 누르면 무대가 바뀐다`);
    await p.click('#strip button[data-i="0"]');
    await p.waitForTimeout(400);
  }
  ok(!errs.length, `${tag}: 콘솔 오류 ${errs.join(' | ')}`);

  if (shoot) {
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400);
    await save(path.join(OUT, `홈C_첫화면_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 86 }));
    await at(p, '.walk', '걸음', w);
    await at(p, '.proof', '표', w);
    await at(p, '.practice .pr-wrap', '연습', w);
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(300);
    await save(path.join(OUT, `홈C_전체_${w}.jpg`), await p.screenshot({ type: 'jpeg', quality: 80, fullPage: true }));
  }
  await ctx.close();
}
} finally { await browser.close(); }
console.log(`PATH 홈 C 시험: ${pass}개 통과, ${fail}개 실패`);
process.exit(fail ? 1 : 0);
