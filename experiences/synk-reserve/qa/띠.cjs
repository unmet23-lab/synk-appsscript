'use strict';
/* 사전예약 두 앱 띠(12-07 유호님 「지금 좀 단촐하고 좀 뭔가 아쉬워」) 화면 점검. 빌드한 dist를 가짜 주소(http://reserve.test)로 열어 찍고 잰다.
 *   node experiences/synk-reserve/build.mjs
 *   node experiences/synk-reserve/qa/띠.cjs <찍을 폴더> [--폭 1440x900,390x844] [--언어 ko,en,mn]
 * 보는 것(크기 × 언어마다)
 *   가로 넘침(visualViewport 폭), 빠진 파일(404), 띠 안 글줄이 서로 겹치거나 제 줄 밖으로 나가는지(단계 · 날 줄),
 *   글 덩이와 무대(휴대폰 · 동네 길)가 겹치는지, 무대가 창 높이 안에 다 들어오는지(띠를 창 가운데에 두었을 때).
 *   WORLD: 휴대폰이 보이면 그 언어의 첫 녹화(card-actor)가 돌고(currentTime이 는다), 지금 단계의 진행 줄(--p)이 차는지.
 *   몽글: 그림이 보이면 첫날부터 날이 넘어가고, 그날까지의 간판이 켜졌는지.
 * 흐름(1440 · 390, 언어마다 한 번): 단계를 누르면 그 녹화로 가는지, 멈추기 · 이어 보기, 언어를 바꾸면 같은 단계의 그 언어 녹화로 바뀌는지,
 *   날을 누르면 그날까지 켜지는지, 7일째에 길 전체가 제 빛깔(.all)인지, 「이 앱 소식 받기」가 그 앱을 고른 채 폼으로 가는지.
 * 움직임 줄이기: 녹화를 틀지 않고 첫 장면만, 간판이 다 켜진 길, 멈추기 단추는 숨은 채. */
const fs = require('node:fs');
const path = require('node:path');
const REPO = path.resolve(__dirname, '../../..');
const { chromium } = require(path.join(REPO, 'node_modules/playwright'));
const { 화면시험, 닫기 } = require(path.join(REPO, 'tools/lib/화면시험.cjs'));
const C = require('../src/copy.js');

const DIST = path.join(__dirname, '../dist');
const arg = (name, def) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : def; };
const OUT = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(require('node:os').tmpdir(), 'synk-reserve-띠'));
const SIZES = arg('--폭', '1920x1080,1440x900,1366x657,1280x600,1024x768,820x1180,600x960,430x932,390x844,360x740').split(',').map(s => s.split('x').map(Number));
const LANGS = arg('--언어', 'ko,en,mn').split(',');
const FLOW_W = [1440, 390];
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', webp: 'image/webp', mp4: 'video/mp4', woff2: 'font/woff2', jpg: 'image/jpeg', png: 'image/png', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', ico: 'image/x-icon' };
const PUBLISH_GIT = process.env.SYNK_PUBLISH_GIT || path.join(require('node:os').homedir(), 'Documents/synk-vendor/synk-policy-publish.git');
const fromPublish = rel => { const r = require('node:child_process').spawnSync('git', ['--git-dir', PUBLISH_GIT, 'show', `origin/main:${rel}`], { encoding: 'buffer', maxBuffer: 1 << 26 }); return r.status === 0 ? r.stdout : null; };

async function serve(page, posts, missing) {
  await page.route('http://reserve.test/**', r => {
    let u = decodeURIComponent(new URL(r.request().url()).pathname);
    if (u.endsWith('/')) u += 'index.html';
    const f = path.join(DIST, u);
    if (!u.startsWith('/reserve/') && !u.startsWith('/lab/')) {
      const body = fromPublish(u.slice(1));
      if (body) return r.fulfill({ body, headers: { 'content-type': TYPE[path.extname(u).slice(1)] || 'application/octet-stream' } });
    }
    if (!f.startsWith(DIST) || !fs.existsSync(f)) { missing.push(u); return r.fulfill({ status: 404, body: '' }); }
    const body = fs.readFileSync(f), type = TYPE[path.extname(f).slice(1)] || 'application/octet-stream';
    // 영상은 범위 요청(Range)에 206으로 답해야 브라우저가 끝까지 돌린다.
    const range = r.request().headers().range;
    if (range && type === 'video/mp4') {
      const [a, b] = range.replace('bytes=', '').split('-');
      const s = +a, e = b ? Math.min(+b, body.length - 1) : body.length - 1;
      return r.fulfill({ status: 206, body: body.subarray(s, e + 1), headers: { 'content-type': type, 'content-range': `bytes ${s}-${e}/${body.length}`, 'accept-ranges': 'bytes' } });
    }
    return r.fulfill({ body, headers: { 'content-type': type, 'accept-ranges': 'bytes' } });
  });
  await page.route('https://docs.google.com/**', r => { posts.push(r.request().postData() || ''); return r.fulfill({ status: 200, body: '' }); });
}
const settle = async page => { let last = -1, same = 0; for (let i = 0; i < 40 && same < 3; i++) { await page.waitForTimeout(100); const y = await page.evaluate(() => scrollY); same = y === last ? same + 1 : 0; last = y; } };
// 띠를 창 가운데에 둔다(띠가 창보다 크면 무대가 가운데에 오게).
const center = (page, id) => page.evaluate(id => {
  const sec = document.getElementById(id), stage = sec.querySelector('.bd-stage');
  const s = sec.getBoundingClientRect(), g = stage.getBoundingClientRect();
  const target = s.height <= innerHeight ? s.top + scrollY - (innerHeight - s.height) / 2 : g.top + scrollY - (innerHeight - g.height) / 2;
  window.scrollTo({ top: Math.max(0, target), behavior: 'instant' });
}, id);

// 한 띠의 글 덩이 · 무대 · 글줄을 잰다(페이지 안에서 돈다).
const measure = id => {
  const sec = document.getElementById(id);
  const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const lines = el => { const rg = document.createRange(); rg.selectNodeContents(el); return [...rg.getClientRects()].filter(q => q.width > 0.5 && q.height > 0.5).map(q => ({ x: q.left, y: q.top, r: q.right, b: q.bottom })); };
  const hit = (a, z, pad = 0) => a.x < z.r - pad && a.r > z.x + pad && a.y < z.b - pad && a.b > z.y + pad;
  const out = { id, sec: box(sec), no: [] };
  const stage = sec.querySelector('.bd-stage > :first-child');
  out.stage = box(stage);
  out.stageFits = out.stage.h <= innerHeight + 1;
  // 글 덩이(제목 · 줄 목록 · 단추 줄)가 무대와 겹치지 않는다
  for (const sel of ['.bd-head', '.wi-steps', '.mi-days', '.bd-foot']) {
    const el = sec.querySelector(sel);
    if (!el) continue;
    for (const q of [...el.querySelectorAll('h2, p, .wi-t, .wi-s, .mi-d, .mi-w, .mi-new, a')].flatMap(lines)) if (hit(q, out.stage, 1)) { out.no.push(`${sel} 글이 무대에 닿음`); break; }
  }
  // 줄 목록: 줄마다 글줄이 그 줄 상자 안에 있고, 한 줄 안의 조각끼리 겹치지 않는다
  for (const row of sec.querySelectorAll('.wi-step, .mi-day')) {
    const rb = box(row);
    const parts = [...row.querySelectorAll(':scope > span:not(.wi-bar)')].map(p => ({ c: p.className, ls: lines(p) }));
    for (const p of parts) for (const q of p.ls) if (q.r > rb.r + 1 || q.x < rb.x - 1 || q.b > rb.b + 1 || q.y < rb.y - 1) { out.no.push(`${row.className} ${p.c} 글이 줄 밖으로`); break; }
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      if (parts[i].ls.some(a => parts[j].ls.some(b => hit(a, b, 1)))) out.no.push(`${row.className} ${parts[i].c}와 ${parts[j].c} 겹침`);
    }
    out.rows = (out.rows || 0) + 1;
    out.rowH = Math.max(out.rowH || 0, Math.round(rb.h));
  }
  out.vw = visualViewport.width;
  out.sw = document.documentElement.scrollWidth;
  return out;
};

async function run(browser, lang, [w, h], opts = {}) {
  const tag = `${lang}-${w}x${h}${opts.reduce ? '-줄임' : ''}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: opts.reduce ? 'reduce' : 'no-preference', locale: 'ko-KR' });
  const page = await ctx.newPage();
  const posts = [], missing = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await serve(page, posts, missing);
  await page.goto(`http://reserve.test/reserve/?guide=0&lang=${lang}`, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const no = [];
  const res = { tag, no };

  // WORLD 띠
  await center(page, 'world-in');
  await page.waitForTimeout(opts.reduce ? 600 : 2600);
  const wm = await page.evaluate(measure, 'world-in');
  const wv = await page.evaluate(() => {
    const v = document.querySelector('.wi-vid'), cur = document.querySelector('.wi-step[aria-current="true"]');
    return { src: v.currentSrc || v.getAttribute('src') || '', poster: v.poster, t: v.currentTime, paused: v.paused, step: cur ? +cur.dataset.step : -1, p: cur ? parseFloat(getComputedStyle(cur).getPropertyValue('--p') || '0') : 0, pauseShown: !document.querySelector('#world-in .bd-pause').hidden };
  });
  res.world = { ...wm, video: wv };
  await page.locator('#world-in').screenshot({ path: path.join(OUT, `${tag}-WORLD띠.png`) });
  if (opts.reduce) {
    if (wv.src) no.push(`움직임 줄이기인데 녹화를 튼다(${wv.src})`);
    if (!wv.poster.endsWith(`clips/${lang}/card-actor.webp`)) no.push(`첫 장면이 그 언어 것이 아니다(${wv.poster})`);
    if (wv.pauseShown) no.push('움직임 줄이기인데 WORLD 멈추기 단추가 보인다');
  } else {
    if (!wv.src.endsWith(`/clips/${lang}/card-actor.mp4`)) no.push(`WORLD 첫 녹화가 아니다(${wv.src})`);
    if (!(wv.t > 0.4) || wv.paused) no.push(`WORLD 녹화가 돌지 않는다(t=${wv.t.toFixed(2)}, paused=${wv.paused})`);
    if (!(wv.p > 0.02)) no.push(`WORLD 진행 줄이 차지 않는다(--p=${wv.p})`);
    if (!wv.pauseShown) no.push('WORLD 멈추기 단추가 숨어 있다');
  }

  // 몽글 띠
  await center(page, 'mongle-in');
  await page.waitForTimeout(opts.reduce ? 600 : 6200);
  const mm = await page.evaluate(measure, 'mongle-in');
  const ms = await page.evaluate(() => {
    const cur = document.querySelector('.mi-day[aria-current="true"]');
    return { day: cur ? +cur.dataset.day : 0, on: [...document.querySelectorAll('.ms-lit.on')].map(e => e.dataset.lit).sort(), all: document.querySelector('.ms').classList.contains('all'), pauseShown: !document.querySelector('#mongle-in .bd-pause').hidden,
      d: [...document.querySelectorAll('.mi-d')].map(e => e.textContent), g: [...document.querySelectorAll('.mi-g')].map(e => e.textContent) };
  });
  res.mongle = { ...mm, state: ms };
  await page.locator('#mongle-in').screenshot({ path: path.join(OUT, `${tag}-몽글띠.png`) });
  const litTo = d => C.DAYS.slice(0, d).flatMap(x => x.lit).sort();
  const t = C[lang];
  if (ms.d[0] !== t.miDay.replace('{n}', '1') || ms.d[6] !== t.miDay.replace('{n}', '7')) no.push(`날 이름이 화면 언어가 아니다(${ms.d[0]} · ${ms.d[6]})`);
  const gloss = t.miGloss === '-' ? [] : t.miGloss.split('|');
  if (ms.g.join('|') !== C.DAYS.map((_, i) => gloss[i] || '').join('|')) no.push(`낱말 뜻이 맞지 않는다(${ms.g.join('|')})`);
  if (opts.reduce) {
    if (!ms.all || ms.on.join() !== litTo(7).join()) no.push(`움직임 줄이기인데 다 켜진 길이 아니다(${ms.on})`);
    if (ms.pauseShown) no.push('움직임 줄이기인데 몽글 멈추기 단추가 보인다');
  } else {
    if (ms.day < 2) no.push(`몽글 날이 넘어가지 않는다(${ms.day}일째)`);
    const want = litTo(ms.day), wantPrev = litTo(ms.day - 1);
    if (ms.on.join() !== want.join() && ms.on.join() !== wantPrev.join()) no.push(`${ms.day}일째인데 켜진 간판이 ${ms.on}`);
  }

  for (const m of [wm, mm]) {
    if (m.sw > m.vw + 1) no.push(`가로 넘침 ${m.sw}>${m.vw}`);
    if (!m.stageFits) no.push(`${m.id} 무대가 창보다 크다(${Math.round(m.stage.h)}>${h})`);
    if (m.stage.h < 200 || m.stage.w < 120) no.push(`${m.id} 무대가 거의 안 보인다(${Math.round(m.stage.w)}x${Math.round(m.stage.h)})`);
    no.push(...m.no.map(x => `${m.id} ${x}`));
  }

  // 흐름
  if (opts.flow && !opts.reduce) {
    const flow = {};
    await center(page, 'world-in');
    // 좁은 화면은 단계 줄이 휴대폰 아래에 있다: 누르면 휴대폰이 보이게 올라오고(app.js showStage), 보이는 순간 녹화가 돈다.
    await page.click('.wi-step[data-step="2"]');
    await page.waitForTimeout(2200);
    flow.step = await page.evaluate(() => { const v = document.querySelector('.wi-vid'); return { src: v.currentSrc, t: v.currentTime, cur: +document.querySelector('.wi-step[aria-current="true"]').dataset.step }; });
    if (!flow.step.src.endsWith(`/clips/${lang}/special.mp4`) || flow.step.cur !== 2 || !(flow.step.t > 0.3)) no.push(`3단계를 눌렀는데 ${JSON.stringify(flow.step)}`);
    await page.click('#world-in .bd-pause');
    await page.waitForTimeout(700);
    flow.paused = await page.evaluate(() => { const v = document.querySelector('.wi-vid'), b = document.querySelector('#world-in .bd-pause'); return { paused: v.paused, pressed: b.getAttribute('aria-pressed'), label: b.getAttribute('aria-label'), t: v.currentTime }; });
    await page.waitForTimeout(800);
    const t2 = await page.evaluate(() => document.querySelector('.wi-vid').currentTime);
    if (!flow.paused.paused || flow.paused.pressed !== 'true' || flow.paused.label !== t.bdPlay || Math.abs(t2 - flow.paused.t) > 0.05) no.push(`WORLD 멈추기가 멈추지 않는다 ${JSON.stringify(flow.paused)} → ${t2}`);
    await page.click('#world-in .bd-pause');
    await page.waitForTimeout(900);
    flow.resumed = await page.evaluate(() => !document.querySelector('.wi-vid').paused);
    if (!flow.resumed) no.push('WORLD 이어 보기가 다시 틀지 않는다');
    // 언어 바꾸기: 같은 단계의 그 언어 녹화로
    const other = lang === 'ko' ? 'en' : 'ko';
    const langBtn = await page.$(`[data-lang="${other}"]`);
    if (langBtn) {
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await langBtn.click();
      await center(page, 'world-in');
      await page.waitForTimeout(1500);
      flow.lang = await page.evaluate(() => { const v = document.querySelector('.wi-vid'); return { src: v.currentSrc, poster: v.poster, cur: +document.querySelector('.wi-step[aria-current="true"]').dataset.step, t1: document.querySelector('.wi-step[data-step="0"] .wi-t').textContent }; });
      if (!flow.lang.src.includes(`/clips/${other}/`) || flow.lang.cur !== 2) no.push(`언어를 바꿨는데 녹화가 ${JSON.stringify(flow.lang)}`);
      if (flow.lang.t1 !== C[other].wiStep1) no.push(`언어를 바꿨는데 단계 글이 ${flow.lang.t1}`);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.click(`[data-lang="${lang}"]`);
    } else no.push(`언어 단추 ${other}를 찾지 못했다`);
    // 몽글: 날 누르기 · 7일째 · 멈추기
    await center(page, 'mongle-in');
    await page.click('.mi-day[data-day="4"]');
    await page.waitForTimeout(700);
    flow.day4Seen = await page.evaluate(() => { const r = document.querySelector('.ms').getBoundingClientRect(); return Math.round((Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / r.height * 100); });
    if (flow.day4Seen < 60) no.push(`날을 눌렀는데 몽글 길이 ${flow.day4Seen}%만 보인다`);
    flow.day4 = await page.evaluate(() => ({ cur: +document.querySelector('.mi-day[aria-current="true"]').dataset.day, on: [...document.querySelectorAll('.ms-lit.on')].map(e => e.dataset.lit).sort(), all: document.querySelector('.ms').classList.contains('all') }));
    if (flow.day4.cur !== 4 || flow.day4.on.join() !== litTo(4).join() || flow.day4.all) no.push(`4일째를 눌렀는데 ${JSON.stringify(flow.day4)}`);
    await page.click('.mi-day[data-day="7"]');
    await page.waitForTimeout(1800);
    flow.day7 = await page.evaluate(() => ({ cur: +document.querySelector('.mi-day[aria-current="true"]').dataset.day, on: [...document.querySelectorAll('.ms-lit.on')].map(e => e.dataset.lit).sort(), all: document.querySelector('.ms').classList.contains('all'), mo: document.querySelector('.ms-mo').style.cssText }));
    if (flow.day7.cur !== 7 || flow.day7.on.join() !== litTo(7).join() || !flow.day7.all) no.push(`7일째를 눌렀는데 ${JSON.stringify(flow.day7)}`);
    await page.locator('#mongle-in').screenshot({ path: path.join(OUT, `${tag}-몽글띠-7일째.png`) });
    await page.click('#mongle-in .bd-pause');
    const d0 = await page.evaluate(() => +document.querySelector('.mi-day[aria-current="true"]').dataset.day);
    await page.waitForTimeout(5500);
    const d1 = await page.evaluate(() => +document.querySelector('.mi-day[aria-current="true"]').dataset.day);
    if (d0 !== d1) no.push(`몽글 멈추기 뒤에도 날이 넘어간다(${d0}→${d1})`);
    await page.click('#mongle-in .bd-pause');
    // 소식 받기: 그 앱을 고른 채 폼으로
    for (const [id, pick] of [['world-in', 'world'], ['mongle-in', 'mongle']]) {
      await center(page, id);
      await page.click(`#${id} .bd-go`);
      await settle(page);
      const got = await page.evaluate(() => { const r = document.querySelector('input[name="app"]:checked'), f = document.getElementById('signup').getBoundingClientRect(); return { v: r ? r.value : '', formTop: Math.round(f.top), focus: document.activeElement && (document.activeElement.id || document.activeElement.tagName) }; });
      if (got.v !== pick || got.formTop > h * 0.5 || got.formTop < -h) no.push(`${id} 소식 받기 → ${JSON.stringify(got)}`);
      flow[`go-${pick}`] = got;
    }
    res.flow = flow;
  }
  if (errors.length) no.push(`스크립트 오류 ${errors.join(' | ')}`);
  if (missing.length) no.push(`빠진 파일 ${[...new Set(missing)].join(', ')}`);
  await ctx.close();
  return res;
}

화면시험({ 분: 30 }, async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const rows = [];
  try {
    for (const lang of LANGS) for (const size of SIZES) rows.push(await run(browser, lang, size, { flow: FLOW_W.includes(size[0]) }));
    rows.push(await run(browser, 'ko', [1440, 900], { reduce: true }));
    rows.push(await run(browser, 'mn', [390, 844], { reduce: true }));
  } finally { await 닫기(browser); }
  fs.writeFileSync(path.join(OUT, '잰값.json'), JSON.stringify(rows, null, 1), 'utf8');
  let bad = 0;
  for (const r of rows) {
    const line = `${r.tag}: ${r.no.length ? r.no.join(' / ') : '좋음'}  (WORLD 줄 높이 ${r.world.rowH}px · 몽글 줄 높이 ${r.mongle.rowH}px · 무대 ${Math.round(r.world.stage.h)} · ${Math.round(r.mongle.stage.h)}px)`;
    console.log(line);
    bad += r.no.length ? 1 : 0;
  }
  console.log(`\n${rows.length}장면 중 걸린 곳 ${bad} · 찍은 곳 ${OUT}`);
  if (bad) process.exitCode = 2;
});
