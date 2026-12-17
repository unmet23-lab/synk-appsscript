// SYNK Calm 자동 검사 (숨 곡선판, 2026-12-09)
// 사진 판 아래 글 판에서 남은 초와 숨 곡선으로 숨을 이끄는 화면을 실제 브라우저로 열어 첫 로딩, 장면 고르기, 소리, 숨 안내,
// 조작, 시트, 끝 화면, 기록, 휴대폰과 낮은 가로 화면, 여러 화면 크기의 맞춤을 확인하고 캡처를 남긴다.
// 실행: node experiences/synk-calm/qa/verify.mjs   (여러 화면 크기 맞춤 훑기를 빼려면 끝에 --빠르게)
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.join(ROOT, '.tmp', 'synk-calm-app-shots');
mkdirSync(OUT, { recursive: true });
const QUICK = process.argv.includes('--빠르게');

const { 화면시험, 닫기 } = require(path.join(ROOT, 'tools', 'lib', '화면시험.cjs'));
const { chromium } = require(require.resolve('playwright', { paths: [ROOT] }));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
};

const GLOBAL_FORBIDDEN = ['528Hz', '432Hz', '솔페지오', '해요', '드려요', '봐요', '—', '·'];
// 첫 화면에 보이면 안 되는 전문어. 숨 곡선판은 기법과 주파수 줄(.k-spec)을 화면에서 빼므로 보이는 글 전체를 본다.
const FIRST_SCREEN_FORBIDDEN = ['SYNK SHIFT', '바이노럴', '브라운', '핑크', '0.1Hz 공명'];
// 숨 도면의 가로 한 폭이 보이는 시간(score.mjs와 같은 값)
const SCORE_WINDOW_SEC = Number((readFileSync(path.join(APP_DIR, 'score.mjs'), 'utf8').match(/WINDOW_SEC\s*=\s*(\d+)/) || [])[1] || 14);

const failures = [];
const checks = [];
const ok = (msg) => { checks.push({ ok: true, msg }); console.log(`  ✓ ${msg}`); };
const fail = (msg) => { failures.push(msg); checks.push({ ok: false, msg }); console.log(`  ✗ ${msg}`); };
const expect = (cond, good, bad) => (cond ? ok(good) : fail(bad));

// ---------------------------------------------------------------- 0. 원천 점검 (금지 소리 설정, 외부 글꼴과 스크립트, 부르는 파일)
async function staticChecks() {
  console.log('\n[0] 원천 점검');
  const read = (rel) => readFileSync(path.join(APP_DIR, rel), 'utf8');
  const soundSrc = ['core/sound-engine.mjs', 'core/protocols.mjs', 'core/session-engine.mjs', 'app.mjs'].map(read).join('\n');
  const banned = [
    ['sawtooth', /sawtooth/],
    ['square 파형', /['"]square['"]/],
    ['DynamicsCompressor', /DynamicsCompressor/],
    ['bandpass', /bandpass/],
    ['528Hz', /\b528\b/],
    ['432Hz', /\b432\b/],
    ['솔페지오', /솔페지오/],
  ];
  const hits = banned.filter(([, re]) => re.test(soundSrc)).map(([name]) => name);
  expect(hits.length === 0, '금지 소리 설정 0건 (sawtooth, square, 압축기, 좁은 bandpass, 528Hz, 432Hz, 솔페지오)', `금지 소리 설정 발견: ${hits.join(', ')}`);

  const html = read('index.html');
  const css = read('app.css');
  const js = ['app.mjs', 'plate.mjs', 'score.mjs'].map(read).join('\n');
  const manifest = read('manifest.webmanifest');
  const external = /(src|href)\s*=\s*["']https?:\/\//i.test(html) || /url\(\s*["']?https?:\/\//i.test(css) || /@import\s+url\(\s*["']?https?:/i.test(css);
  expect(!external, '외부 CDN 글꼴과 스크립트 0건 (브랜드 폰트 로컬 사용)', '외부 주소에서 글꼴이나 스크립트를 읽는다');
  expect(/(?:\.\/assets\/fonts\/|docs\/브랜드_폰트\/)/.test(css), '글꼴은 로컬 브랜드 폰트(./assets/fonts/ 또는 docs/브랜드_폰트/)에서만 읽는다', 'app.css에 로컬 브랜드 폰트 경로가 없다');

  // 앱이 부르는 로컬 파일이 모두 있다(지운 파일을 부르는 곳이 남지 않았다)
  const refs = new Set();
  for (const m of html.matchAll(/(?:src|href)\s*=\s*"\.\/([^"]+)"/g)) refs.add(m[1]);
  for (const m of css.matchAll(/url\(\s*['"]?\.\/([^'")]+)['"]?\s*\)/g)) refs.add(m[1]);
  for (const m of js.matchAll(/['"`]\.\/([^'"`$]+\.(?:mjs|webp|png|svg|woff2|json))['"`]/g)) refs.add(m[1]);
  for (const m of manifest.matchAll(/"src"\s*:\s*"\.\/([^"]+)"/g)) refs.add(m[1]);
  const { PROTOCOLS } = await import(pathToFileURL(path.join(APP_DIR, 'core', 'protocols.mjs')).href);
  for (const p of PROTOCOLS) for (const size of ['1440', '2048']) refs.add(`assets/world-${p.id}-${size}.webp`);
  const missing = [...refs].filter((r) => !existsSync(path.join(APP_DIR, r.split(/[?#]/)[0])));
  expect(missing.length === 0, `앱이 부르는 로컬 파일 ${refs.size}개가 모두 있다`, `없는 파일을 부른다: ${missing.join(', ')}`);
  const gone = ['living-canvas', 'world-depth', 'sky-canvas'].filter((w) => (html + css + js).includes(w));
  expect(gone.length === 0, '지운 장면 엔진(WebGL)과 깊이 그림을 부르는 곳이 없다', `지운 파일을 아직 부른다: ${gone.join(', ')}`);
}

// ---------------------------------------------------------------- 로컬 정적 서버 (포트 0)
function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      const file = path.resolve(ROOT, '.' + rel);
      if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
      const st = statSync(file);
      if (!st.isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, {
        'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      createReadStream(file).pipe(res);
    } catch (_) {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launchBrowser() {
  const args = ['--autoplay-policy=no-user-gesture-required'];
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, args });
  } catch (_) {
    return await chromium.launch({ headless: true, args });
  }
}

// ---------------------------------------------------------------- 실제 픽셀 대비 (WCAG 2.1, 4.5:1 이상)
// 글자 바로 바깥(글자 상자 기준 3px, 큰 글은 글자 크기의 12%)의 실제 화면 픽셀을 배경으로 본다. 자간을 좁힌 큰 숫자와 제목은
// 글자 획이 글자 상자 밖으로 조금 나오므로 3px 바깥이 획 위에 떨어지지 않게 한다. 단추처럼 불투명한 바탕이 있으면 바탕 안쪽을 본다.
// 재는 자리: 고른 글마다 글자색, 실제 투명도, 배경으로 볼 점을 정한다. 페이지 안에서 돈다.
const CONTRAST_SPOTS = (sel) => {
  const parseColor = (str) => {
    const m = str.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return { r: 245, g: 243, b: 238, a: 1 };
    return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  };
  const effectiveOpacity = (node) => {
    let o = 1;
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  };
  // 보이는 글마다 글자 상자를 모아 둔다(획이 상자 밖으로 넘치는 만큼 넓혀서). 큰 숫자와 두 줄 제목은 글자 상자가
  // 줄 높이보다 커서, 재는 글의 바깥 점이 이웃 글의 획 위에 떨어질 수 있다. 그 점은 배경이 아니라 이웃 글이므로 뺀다.
  const inks = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent.trim()) continue;
    const pe = t.parentElement;
    const cs = getComputedStyle(pe);
    if (cs.display === 'none' || cs.visibility === 'hidden' || pe.closest('[hidden]') || effectiveOpacity(pe) < 0.05) continue;
    const rr = document.createRange();
    rr.selectNodeContents(t);
    const pad = Math.max(2, (parseFloat(cs.fontSize) || 16) * 0.12);
    inks.push({ node: t, rects: Array.from(rr.getClientRects()).map((r) => [r.left - pad, r.top - pad, r.right + pad, r.bottom + pad]) });
  }
  const onOtherInk = (el, x, y) => inks.some((k) => !el.contains(k.node) && k.rects.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b));
  const half = (v) => Math.round(v * 2) / 2;
  const range = document.createRange();
  const rows = [];
  for (const el of document.querySelectorAll(sel)) {
    if (!el.textContent.trim()) continue;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const opacity = effectiveOpacity(el);
    if (opacity < 0.05) continue;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    const solid = parseColor(style.backgroundColor).a >= 0.5;
    range.selectNodeContents(el);
    const tr = solid ? box : range.getBoundingClientRect();
    // 둥근 단추는 모서리 바깥을 재지 않도록 양 끝의 반지름 안쪽과 위아래 가운데를 본다
    const inset = Math.max(8, tr.height / 2);
    const off = Math.max(3, Math.round(parseFloat(style.fontSize) * 0.12));
    const pts = solid
      ? [
          [tr.left + inset, tr.top + tr.height * 0.5], [tr.right - inset, tr.top + tr.height * 0.5],
          [tr.left + tr.width * 0.5, tr.top + 4], [tr.left + tr.width * 0.5, tr.bottom - 4],
        ]
      : [
          [tr.left - off, tr.top + tr.height * 0.5], [tr.right + off, tr.top + tr.height * 0.5],
          [tr.left + tr.width * 0.25, tr.top - off], [tr.left + tr.width * 0.75, tr.top - off],
          [tr.left + tr.width * 0.25, tr.bottom + off], [tr.left + tr.width * 0.75, tr.bottom + off],
          [tr.left + tr.width * 0.5, tr.top - off], [tr.left + tr.width * 0.5, tr.bottom + off],
        ];
    // 이웃 글 위에 떨어진 점은 뺀다(사진이나 곡선처럼 글이 없는 것 위의 점은 그대로 배경으로 잰다)
    const usable = solid ? pts : pts.filter(([x, y]) => !onOtherInk(el, x, y));
    const fg = parseColor(style.color);
    rows.push({
      text: el.textContent.trim(),
      fg: [fg.r, fg.g, fg.b],
      a: Math.round(fg.a * opacity * 1000) / 1000,
      pts: (usable.length ? usable : pts).map(([x, y]) => [half(x), half(y)]),
    });
  }
  return { vw: window.innerWidth, vh: window.innerHeight, rows };
};

// 캡처 한 장에서 정해 둔 점의 픽셀만 읽어 대비를 낸다(이때의 페이지 상태와는 상관없다). 점마다 재서 가장 낮은 값을 쓴다.
async function sampleContrast(page, shotBuf, spots) {
  return page.evaluate(async ({ pngBase64, spots }) => {
    const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${pngBase64}`)).blob());
    const cv = document.createElement('canvas');
    cv.width = bmp.width;
    cv.height = bmp.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const sx = bmp.width / spots.vw;
    const sy = bmp.height / spots.vh;
    const lin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return spots.rows.map(({ text, fg, a, pts }) => {
      let ratio = Infinity;
      for (const [x, y] of pts) {
        const px = Math.min(bmp.width - 1, Math.max(0, Math.round(x * sx)));
        const py = Math.min(bmp.height - 1, Math.max(0, Math.round(y * sy)));
        const d = ctx.getImageData(px, py, 1, 1).data;
        const l1 = lum(fg[0] * a + d[0] * (1 - a), fg[1] * a + d[1] * (1 - a), fg[2] * a + d[2] * (1 - a));
        const l2 = lum(d[0], d[1], d[2]);
        ratio = Math.min(ratio, (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
      }
      return { text: text.slice(0, 20), ratio: Math.round(ratio * 100) / 100 };
    });
  }, { pngBase64: shotBuf.toString('base64'), spots });
}

// 캡처와 글 상태를 같은 순간으로 맞춘다. 숨 방향 글과 남은 초는 몇 초마다 바뀌고, 위 줄은 가만히 두면 물러난다.
// 캡처 바로 앞뒤로 정한 재는 자리(글, 색, 투명도, 점)가 같을 때만 그 캡처로 잰다. 끝내 같은 순간을 못 잡으면
// 옛 캡처로 대신 재지 않고 null을 낸다(옛 캡처를 새 글자 자리에 대면 이웃 획을 배경으로 재 1:1이 나온다).
async function settledContrast(page, sel, before = null) {
  for (let i = 0; i < 8; i++) {
    // 물러나는 조작은 잴 때마다 다시 깨운다(컴퓨터가 바쁘면 한 번 재는 사이에 물러난다)
    if (before) await before();
    // 잴 동안은 페이지 시계를 멈춘다. 남은 초, 숨을 따르는 숫자 굵기, 위 줄이 물러나는 시각이 그대로 선다
    // (12-09 다른 세션의 영상 작업으로 CPU가 97%일 때 캡처 한 장이 1초를 넘겨, 매초 바뀌는 숫자를 끝내 못 잡았다)
    const frozen = await freezeClock(page);
    let first;
    let shot;
    let second;
    try {
      first = await page.evaluate(CONTRAST_SPOTS, sel);
      shot = await page.screenshot();
      second = await page.evaluate(CONTRAST_SPOTS, sel);
    } finally {
      if (frozen) await page.clock.resume();
    }
    if (JSON.stringify(first) === JSON.stringify(second)) return sampleContrast(page, shot, first);
    await page.waitForTimeout(250);
  }
  return null;
}

// 페이지 시계: 여정 페이지는 처음 열기 전에 시계를 단다(시간은 그대로 흐른다). 잴 때만 멈췄다가 다시 흘린다.
const clocked = new WeakSet();
async function installClock(page) {
  await page.clock.install();
  clocked.add(page);
}
async function freezeClock(page) {
  if (!clocked.has(page)) return false;
  // 페이지 시각을 읽고 멈추는 사이에도 시간이 흐른다. 바쁜 컴퓨터에서는 그 틈이 50ms를 넘어 「지난 시각으로는 못 간다」가 난다(12-09).
  // 틈을 넓혀 가며 다시 잡는다. 3.2초 뒤 물러나는 위 줄보다 늘 짧다.
  for (const ahead of [50, 200, 500, 1000]) {
    const t = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(t + ahead);
      return true;
    } catch (err) {
      if (!/past/i.test(String(err))) throw err;
    }
  }
  throw new Error('페이지 시계를 멈추지 못했다(지난 시각만 잡힘)');
}

// 고른 글마다 따로 잰다(빨리 바뀌는 글 하나가 다른 글의 재기를 흔들지 않게). 잴 글이 보이지 않거나 같은 순간을
// 못 잡으면 조용히 넘기지 않고 실패로 적는다.
async function contrastCheck(page, label, selectors, before = null) {
  const rows = [];
  const unseen = [];
  const unsettled = [];
  for (const sel of selectors) {
    const got = await settledContrast(page, sel, before);
    if (!got) unsettled.push(sel);
    else if (!got.length) unseen.push(sel);
    else rows.push(...got.map((r) => ({ sel, ...r })));
  }
  if (unseen.length) fail(`[${label}] 대비를 잴 글이 보이지 않는다: ${unseen.join(', ')}`);
  if (unsettled.length) fail(`[${label}] 글이 계속 바뀌어 캡처와 같은 순간을 잡지 못했다: ${unsettled.join(', ')}`);
  if (!rows.length) return;
  const low = rows.filter((r) => r.ratio < 4.5);
  const min = Math.min(...rows.map((r) => r.ratio));
  expect(low.length === 0, `[${label}] 실제 픽셀 대비 ${rows.length}곳 모두 4.5:1 이상 (최저 ${min}:1)`, `[${label}] 대비 4.5:1 미만: ${JSON.stringify(low)}`);
}

// 넘침은 visualViewport로, 가림은 elementFromPoint로 본다
async function layoutCheck(page, label, { tappable = [], firstScreen = false } = {}) {
  const info = await page.evaluate(async ({ sels }) => {
    await document.fonts.ready;
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const de = document.documentElement;
    const overflowX = Math.max(0, de.scrollWidth - vw);
    const overflowY = Math.max(0, de.scrollHeight - vh);
    const loadedFonts = Array.from(document.fonts).filter((f) => f.status === 'loaded').map((f) => f.family);
    const imgs = Array.from(document.querySelectorAll('img')).filter((i) => !i.complete || i.naturalWidth === 0).length;
    const covered = [];
    const outside = [];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || el.closest('[hidden], [inert]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) outside.push(`${sel} ${Math.round(r.right)}x${Math.round(r.bottom)}`);
        const cx = Math.min(vw - 1, Math.max(0, r.left + r.width / 2));
        const cy = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
        const hit = document.elementFromPoint(cx, cy);
        if (!hit || !(hit === el || el.contains(hit))) covered.push(`${sel} ← ${hit ? (hit.id || hit.className || hit.tagName) : '없음'}`);
      }
    }
    const text = document.body.innerText || '';
    return { overflowX, overflowY, loadedFonts, imgs, covered, outside, text, firstText: text };
  }, { sels: tappable });

  expect(info.overflowX <= 0 && info.overflowY <= 0, `[${label}] 화면 넘침 0px`, `[${label}] 화면 넘침 가로 ${info.overflowX}px, 세로 ${info.overflowY}px`);
  expect(info.loadedFonts.some((f) => f.includes('SUIT')), `[${label}] SUIT 로컬 글꼴 적재`, `[${label}] SUIT 글꼴 미적재: ${info.loadedFonts.join(', ')}`);
  if (info.imgs > 0) fail(`[${label}] 깨진 이미지 ${info.imgs}건`);
  if (tappable.length) {
    expect(info.covered.length === 0 && info.outside.length === 0, `[${label}] 누를 곳 모두 화면 안에서 가림 없이 눌림`, `[${label}] 가림 ${JSON.stringify(info.covered)} 화면 밖 ${JSON.stringify(info.outside)}`);
  }
  const bad = GLOBAL_FORBIDDEN.filter((w) => info.text.includes(w));
  expect(bad.length === 0, `[${label}] 금지 표현 0건`, `[${label}] 금지 표현 노출: ${bad.join(', ')}`);
  if (firstScreen) {
    const badFirst = FIRST_SCREEN_FORBIDDEN.filter((w) => info.firstText.includes(w));
    expect(badFirst.length === 0, `[${label}] 첫 화면 전문어 0건`, `[${label}] 첫 화면 전문어 노출: ${badFirst.join(', ')}`);
  }
}

// 글 판 세로 맞춤: 판 안의 줄이 잘리거나 겹치거나 판 밖, 화면 밖으로 넘치지 않는다.
// 곡선 캔버스는 이음매에 걸려 판 흐름 밖에 있으니 머리줄 글과 판 첫 줄을 덮지 않는지만 본다.
const PANEL_FIT = (sample) => {
  const layer = [...document.querySelectorAll('.calm-app .layer')].find((l) => !l.hasAttribute('inert') && getComputedStyle(l).visibility !== 'hidden' && getComputedStyle(l).display !== 'none');
  if (!layer) return { err: '보이는 층 없음', bad: [] };
  const panel = layer.querySelector('.k-panel');
  if (!panel) return { err: '글 판 없음', bad: [] };
  const g = panel.querySelector('.k-guide-text');
  if (sample && g) g.textContent = sample;
  const pcs = getComputedStyle(panel);
  const pr = panel.getBoundingClientRect();
  const cTop = pr.top + parseFloat(pcs.paddingTop);
  const cBot = pr.bottom - parseFloat(pcs.paddingBottom);
  const name = (n) => (n.className || n.tagName).toString().split(' ')[0];
  // 머리줄은 칸이 아니라 그 안에 실제로 그려진 글과 그림의 아래 끝을 잰다
  const top = layer.querySelector('.k-top');
  let topBot = 0;
  if (top) {
    const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim()) continue;
      const cs = getComputedStyle(t.parentElement);
      if (cs.display === 'none' || cs.visibility === 'hidden' || t.parentElement.closest('[hidden]')) continue;
      const rg = document.createRange();
      rg.selectNodeContents(t);
      const cr = rg.getBoundingClientRect();
      if (cr.width && cr.height) topBot = Math.max(topBot, cr.bottom);
    }
    for (const c of top.querySelectorAll('svg, img')) {
      const cs = getComputedStyle(c);
      if (cs.display === 'none' || cs.visibility === 'hidden' || c.closest('[hidden]')) continue;
      const cr = c.getBoundingClientRect();
      if (cr.width && cr.height) topBot = Math.max(topBot, cr.bottom);
    }
  }
  const kids = [...panel.children].filter((n) => {
    const cs = getComputedStyle(n);
    return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed';
  });
  const bad = [];
  let prevBottom = null;
  let prevName = '';
  for (const n of kids) {
    const cs = getComputedStyle(n);
    const b = n.getBoundingClientRect();
    if (b.bottom > cBot + 0.5) bad.push(`${name(n)} 판 아래로 ${Math.round(b.bottom - cBot)}px 넘침`);
    if (b.top < cTop - 0.5) bad.push(`${name(n)} 판 위로 ${Math.round(cTop - b.top)}px 넘침`);
    if ((cs.overflow !== 'visible' || cs.overflowY !== 'visible') && n.scrollHeight > n.clientHeight + 1) bad.push(`${name(n)} 세로 잘림 ${n.clientHeight}/${n.scrollHeight}`);
    if (cs.overflow !== 'visible' && n.scrollWidth > n.clientWidth + 1) bad.push(`${name(n)} 가로 잘림 ${n.clientWidth}/${n.scrollWidth}`);
    if (prevBottom !== null && b.top < prevBottom - 0.5) bad.push(`${prevName}과 ${name(n)} ${Math.round(prevBottom - b.top)}px 겹침`);
    prevBottom = b.bottom;
    prevName = name(n);
    for (const c of n.querySelectorAll('*')) {
      const ccs = getComputedStyle(c);
      if (ccs.display === 'none' || ccs.visibility === 'hidden') continue;
      const cr = c.getBoundingClientRect();
      if (!cr.width || !cr.height) continue;
      if (cr.right > window.innerWidth + 0.5) { bad.push(`${name(c)} 화면 오른쪽 밖`); break; }
      if (ccs.overflow !== 'visible' && c.children.length === 0 && c.scrollWidth > c.clientWidth + 1) { bad.push(`${name(c)} 가로 잘림`); break; }
    }
  }
  const first = kids[0] ? kids[0].getBoundingClientRect().top : cTop;
  if (pr.top <= 1 && top && first < topBot + 12) bad.push(`첫 줄이 머리줄 글에 ${Math.round(topBot + 12 - first)}px 붙음`);
  for (const n of [...panel.children]) {
    const cs = getComputedStyle(n);
    if (cs.display === 'none' || cs.position !== 'absolute') continue;
    const b = n.getBoundingClientRect();
    if (top && b.top < topBot + 8) bad.push(`${name(n)}이 머리줄 글에 ${Math.round(topBot + 8 - b.top)}px 붙음`);
    if (kids[0] && b.bottom > kids[0].getBoundingClientRect().top - 6) bad.push(`${name(n)}과 첫 줄 ${Math.round(b.bottom - kids[0].getBoundingClientRect().top + 6)}px 붙음`);
  }
  for (const c of panel.querySelectorAll('.k-live canvas, .k-score canvas')) {
    const cr = c.getBoundingClientRect();
    if (getComputedStyle(c).display === 'none' || !cr.width) continue;
    if (cr.left < -0.5 || cr.right > window.innerWidth + 0.5) bad.push(`곡선 캔버스 화면 밖 ${Math.round(cr.left)}~${Math.round(cr.right)}`);
  }
  return { side: pr.top <= 1, bad };
};

async function fitCheck(page, label) {
  const r = await page.evaluate(PANEL_FIT, null);
  expect(!r.err && r.bad.length === 0, `[${label}] 글 판 안의 줄이 잘리거나 겹치거나 넘치지 않는다`, `[${label}] 글 판 맞춤 걸림: ${r.err || r.bad.join(' / ')}`);
}

const dbg = (page, fn, arg) => page.evaluate(fn, arg);
const waitFor = (page, fn, arg, timeout = 8000) => page.waitForFunction(fn, arg ?? null, { timeout });
const waitReady = (page, timeout = 60000) => waitFor(page, () => {
  const d = window.__synkCalmDebug;
  return Boolean(d) && d.getLoadedPlates() === 4 && document.fonts.status === 'loaded' && !document.querySelector('.calm-app.is-opening');
}, null, timeout);
const waitRunning = (page, timeout = 8000) => waitFor(page, () => {
  const d = window.__synkCalmDebug;
  return d.getView() === 'session' && d.getState().status === 'running';
}, null, timeout).catch(() => {});

// 사진 판 쪽 빈자리(머리줄 아래, 글 판 위. 옆판이면 글 판 왼쪽). 그 자리를 누르면 단추가 아니라 화면이 받는다.
async function emptySpot(page) {
  return dbg(page, () => {
    const layer = document.querySelector('.calm-app .layer:not([inert])') || document.getElementById('stageSession');
    const top = layer.querySelector('.k-top').getBoundingClientRect();
    const panel = layer.querySelector('.k-panel').getBoundingClientRect();
    const xMax = panel.left > 40 ? panel.left : window.innerWidth;
    const y = Math.round(panel.top > top.bottom + 40 ? (top.bottom + panel.top) / 2 : window.innerHeight / 2);
    for (const fx of [0.5, 0.3, 0.7]) {
      const x = Math.round(xMax * fx);
      const hit = document.elementFromPoint(x, y);
      if (hit && !hit.closest('button, input, a, .k-top, .k-foot, .more-menu, .sheet')) return { x, y };
    }
    return { x: Math.round(xMax / 2), y };
  });
}

// 숨은 조작을 사람처럼 깨운다(마우스는 움직이고, 휴대폰은 빈자리를 톡 누른다)
async function wake(page, touch = false) {
  const s = await emptySpot(page);
  if (touch) await page.touchscreen.tap(s.x, s.y);
  else {
    await page.mouse.move(s.x - 6, s.y);
    await page.mouse.move(s.x, s.y);
  }
  await page.waitForTimeout(200);
}

// 세션 위 줄 단추를 누른다. 물러난 위 줄은 눌리지 않으므로(app.css is-ambient) 깨운 뒤 누르고, 컴퓨터가 바빠 누르기 전에
// 다시 물러나면(3.2초) 한 번 더 깨워 누른다. 실제 마우스는 단추로 가는 움직임이 먼저 깨운다
async function clickTop(page, sel) {
  for (let i = 0; ; i++) {
    await wake(page);
    try { await page.locator(sel).click({ timeout: 2500 }); return; } catch (err) { if (i >= 3) throw err; }
  }
}

// 누를 자리 크기, 휴대폰이면 엄지가 닿는 아래쪽인지
async function targetSizeCheck(page, label, phone) {
  const s = await dbg(page, () => {
    const r = (q) => { const b = document.querySelector(q).getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height), cy: Math.round(b.top + b.height / 2) }; };
    return { tab: r('.k-tab'), go: r('#playBtn'), sound: r('#previewToggle'), more: r('#homeMoreBtn'), vh: window.innerHeight };
  });
  expect(s.tab.h >= 48 && s.go.h >= 56 && s.sound.w >= 44 && s.sound.h >= 44 && s.more.h >= 44,
    `[${label}] 누를 자리가 충분히 크다 (장면 ${s.tab.w}x${s.tab.h}, 시작 ${s.go.w}x${s.go.h}, 소리 ${s.sound.w}x${s.sound.h})`, `[${label}] 누를 자리가 작다: ${JSON.stringify(s)}`);
  if (phone) {
    expect(s.go.cy > s.vh * 0.6 && s.tab.cy > s.vh * 0.6, `[${label}] 시작 단추와 장면 줄이 엄지가 닿는 아래쪽에 있다 (시작 ${Math.round(s.go.cy / s.vh * 100)}%, 장면 ${Math.round(s.tab.cy / s.vh * 100)}%)`,
      `[${label}] 시작 단추나 장면 줄이 너무 위에 있다: ${JSON.stringify(s)}`);
  }
}

// 장면 이름 사이가 고르고 줄 양끝에 맞으며, 고른 표시선은 이름 너비만큼이다
async function tabsGeometryCheck(page, label) {
  const t = await dbg(page, () => {
    const names = [...document.querySelectorAll('#sceneRow .k-tab-name')].map((n) => n.getBoundingClientRect());
    const row = document.querySelector('#sceneRow').getBoundingClientRect();
    const gaps = names.slice(1).map((r, i) => r.left - names[i].right);
    const on = document.querySelector('#sceneRow .k-tab.is-focused');
    const bar = on ? getComputedStyle(on, '::before') : null;
    const onName = on ? on.querySelector('.k-tab-name').getBoundingClientRect() : { width: 0 };
    const onBox = on ? on.getBoundingClientRect() : { width: 0 };
    const barW = bar ? onBox.width - parseFloat(bar.left) - parseFloat(bar.right) : 0;
    return { spread: Math.max(...gaps) - Math.min(...gaps), minGap: Math.min(...gaps), leftEdge: Math.abs(names[0].left - row.left), rightEdge: Math.abs(row.right - names[names.length - 1].right), barDiff: Math.abs(barW - onName.width), on: Boolean(on) };
  });
  expect(t.on && t.spread <= 1.5 && t.minGap >= 10 && t.leftEdge <= 1 && t.rightEdge <= 1 && t.barDiff <= 1,
    `[${label}] 장면 이름 사이가 고르고 줄 양끝에 맞으며, 고른 표시선은 이름 너비만큼이다 (간격 차 ${t.spread.toFixed(1)}px)`, `[${label}] 장면 줄 자리 이상: ${JSON.stringify(t)}`);
}

// 소리와 더보기가 위 오른쪽에 나란히 붙어 있다 (보조 기능이 흩어지지 않는다)
async function topRightCheck(page, label) {
  const g = await dbg(page, () => {
    const s = document.getElementById('soundBtn').getBoundingClientRect();
    const m = document.getElementById('moreBtn').getBoundingClientRect();
    return { gap: Math.round(m.left - s.right), dy: Math.round(Math.abs((s.top + s.height / 2) - (m.top + m.height / 2))), moreRight: Math.round(m.right), vw: window.innerWidth };
  });
  expect(g.gap >= 0 && g.gap <= 24 && g.dy <= 1 && g.moreRight >= g.vw - 40, `[${label}] 소리와 더보기가 위 오른쪽에 나란히 있다`, `[${label}] 보조 단추가 흩어져 있다: ${JSON.stringify(g)}`);
}

function watchErrors(page, bucket) {
  page.on('console', (m) => { if (m.type() === 'error') bucket.console.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) bucket.console.push(`HTTP ${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => bucket.page.push(String(e)));
}

const LONGTASK_PROBE = () => {
  window.__lt = [];
  try {
    new PerformanceObserver((list) => { for (const e of list.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true });
  } catch (_) { /* 지원하지 않는 브라우저 */ }
};

const rectOf = (page, sel) => dbg(page, (s) => JSON.stringify(document.querySelector(s).getBoundingClientRect()), sel);

// ---------------------------------------------------------------- 1. 데스크톱 1440x900 전체 여정
async function desktopJourney(browser, appUrl, errors) {
  console.log('\n[1] 데스크톱 1440x900: 첫 로딩, 장면 고르기, 소리, 숨 안내, 조작, 시트, 끝 화면, 기록');
  // 첫 로딩은 빈 캐시의 새 맥락으로 세 번까지 재서 가장 빠른 판을 본다. 다른 일로 컴퓨터가 바쁘면 한 번 잰 값은 앱의 무게가
  // 아니라 그때의 부하다(12-09 같은 앱이 0.2초와 11.4초로 갈렸다). 세 번 모두 기준을 넘으면 실패다.
  let boot = null;
  for (let i = 0; i < 3 && !(boot && boot.loadMs < 4000 && boot.maxLt < 1500); i++) {
    const lctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const lpage = await lctx.newPage();
    watchErrors(lpage, errors);
    await lpage.addInitScript(LONGTASK_PROBE);
    const t0 = Date.now();
    await lpage.goto(`${appUrl}?mode=reset`, { waitUntil: 'load', timeout: 60000 });
    const loadMs = Date.now() - t0;
    await waitReady(lpage, 60000);
    const lt = await dbg(lpage, () => window.__lt || []);
    const maxLt = lt.length ? Math.max(...lt) : 0;
    // 기준을 넘은 판이 있으면 그 가운데 가장 빠른 판을, 없으면 가장 빠른 판을 남긴다
    // (가장 빠른 판만 남기면 로딩은 빠르지만 오래 멈춘 판이 기준을 넘은 판을 밀어내 실패로 적혔다)
    const pass = (b) => b.loadMs < 4000 && b.maxLt < 1500;
    const cand = { loadMs, maxLt, lt, tries: i + 1 };
    if (!boot || (pass(cand) && !pass(boot)) || (pass(cand) === pass(boot) && loadMs < boot.loadMs)) boot = cand;
    await lctx.close();
  }
  expect(boot.loadMs < 4000 && boot.maxLt < 1500, `첫 로딩 ${boot.loadMs}ms, 가장 긴 멈춤 ${boot.maxLt}ms (1.5초 미만, ${boot.tries}번째 잼)`,
    `첫 로딩이 멈춘다: 세 번 가운데 가장 빠른 판 load ${boot.loadMs}ms, longtask ${JSON.stringify(boot.lt)}`);

  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  watchErrors(page, errors);
  await installClock(page);
  await page.goto(`${appUrl}?mode=reset`, { waitUntil: 'load' });
  await waitReady(page, 60000);
  const plates = await dbg(page, () => ({
    plates: window.__synkCalmDebug.getLoadedPlates(),
    on: [...document.querySelectorAll('.k-plate img')].map((i) => i.classList.contains('is-on')),
    focus: window.__synkCalmDebug.getFocus(),
  }));
  expect(plates.plates === 4 && plates.on.filter(Boolean).length === 1 && plates.on[plates.focus] === true, '장면 사진 네 장이 실리고 고른 장면 한 장만 보인다', `사진 판 이상: ${JSON.stringify(plates)}`);

  await page.waitForTimeout(1200);
  await layoutCheck(page, 'home-1440', { tappable: ['.k-tab', '#playBtn', '#previewToggle', '#homeMoreBtn'], firstScreen: true });
  await page.screenshot({ path: path.join(OUT, 'home-1440.png') });
  await contrastCheck(page, 'home-1440', ['.k-title', '.k-feel', '#scoreDims span', '.k-tab-name', '.k-go-label', '.k-go-min', '#homeMoreBtn']);
  await targetSizeCheck(page, 'home-1440', false);
  await tabsGeometryCheck(page, 'home-1440');
  await fitCheck(page, 'home-1440');

  // 첫 장면(과열 식히기)의 숨 도면: 한 번 더 들이쉬는 구간은 들숨에 묶이고, 들숨 글은 제 구간 눈금 안에 든다
  const dims0 = (await page.locator('#scoreDims').innerText()).replace(/\s+/g, ' ').trim();
  const dimsFit0 = await dbg(page, (win) => {
    const box = document.querySelector('#scoreDims').getBoundingClientRect();
    const s = [...document.querySelectorAll('#scoreDims span')].map((n) => n.getBoundingClientRect());
    const pps = box.width / win;
    return { ok: s.length === 2 && s[0].left >= box.left - 0.5 && s[0].right <= box.left + 3 * pps + 1 && s[1].left >= box.left + 3 * pps - 1 && s[1].right <= box.right + 0.5, inhaleRight: Math.round(s[0] ? s[0].right - box.left : -1), tick: Math.round(3 * pps) };
  }, SCORE_WINDOW_SEC);
  expect(/^두 번 들숨 3초 날숨 6초$/.test(dims0) && dimsFit0.ok, `숨 도면에 구간마다 할 일과 초가 제 구간 안에 적힌다 (${dims0})`, `숨 도면 글 이상: 「${dims0}」 ${JSON.stringify(dimsFit0)}`);
  const goText = (await page.locator('#playBtn').innerText()).replace(/\s+/g, ' ').trim();
  const tabText = (await page.locator('#sceneRow').innerText()).replace(/\s+/g, ' ').trim();
  const tabImgs = await dbg(page, () => document.querySelectorAll('#sceneRow img, #sceneRow canvas').length);
  expect(/^시작하기 \d+분$/.test(goText) && !/\d/.test(tabText) && tabImgs === 0, `몇 분인지는 시작 단추에만 있고 장면 줄은 이름뿐이다 (「${goText}」)`, `시작 단추나 장면 줄 글 이상: 「${goText}」 「${tabText}」 그림 ${tabImgs}`);

  // 소리 미리 듣기는 켜고 끄는 스위치다(처음에는 켜져 있고, 첫 손길 뒤에 소리가 난다). 켜면 그 장면 소리가 나고 끄면 멈춘다
  const readSwitch = () => dbg(page, () => {
    const b = document.querySelector('#previewToggle');
    return { role: b.getAttribute('role'), checked: b.getAttribute('aria-checked'), rms: window.__synkCalmDebug.getTelemetry().rms };
  });
  const toggle = async () => { await page.locator('#previewToggle').click(); await page.waitForTimeout(150); return readSwitch(); };
  const sw0 = await readSwitch();
  if ((await toggle()).checked !== 'true') await toggle();
  await waitFor(page, () => window.__synkCalmDebug.getTelemetry().rms > 0.0003, null, 5000).catch(() => {});
  const swOn = await readSwitch();
  await toggle();
  await page.waitForTimeout(1500);
  const swOff = await readSwitch();
  if (swOff.checked !== sw0.checked) await toggle();
  const swEnd = await readSwitch();
  expect(sw0.role === 'switch' && sw0.checked === 'true' && swOn.checked === 'true' && swOn.rms > 0.0003 && swOff.checked === 'false' && swOff.rms < Math.max(0.0003, swOn.rms * 0.2) && swEnd.checked === sw0.checked,
    `소리 미리 듣기는 켜고 끄는 스위치이고, 켜면 그 장면 소리가 나고 끄면 멈춘다 (켠 RMS ${swOn.rms.toFixed(4)}, 끈 RMS ${swOff.rms.toFixed(4)})`, `미리 듣기 스위치 이상: ${JSON.stringify({ sw0, swOn, swOff, swEnd })}`);

  // 첫 화면 위쪽은 소리 켜기와 「더보기」 둘뿐이다. 회복 기록과 저장한 소리는 그 메뉴 안에서 연다
  const homeBar = await dbg(page, () => Array.from(document.querySelectorAll('#stageHome .k-top-end > button')).filter((b) => b.offsetParent !== null).map((b) => b.id));
  await page.locator('#homeMoreBtn').click();
  await page.waitForTimeout(350);
  const hm = await dbg(page, () => ({
    open: window.__synkCalmDebug.isMenuOpen() && !document.getElementById('homeMenu').hidden,
    expanded: document.getElementById('homeMoreBtn').getAttribute('aria-expanded'),
    items: Array.from(document.querySelectorAll('#homeMenu .menu-item')).map((b) => b.textContent.trim()),
  }));
  await page.screenshot({ path: path.join(OUT, 'home-1440-menu.png') });
  const beforeFocus = await dbg(page, () => window.__synkCalmDebug.getFocus());
  await page.keyboard.press('ArrowRight');
  const hmKeys = await dbg(page, () => ({ f: window.__synkCalmDebug.getFocus(), open: window.__synkCalmDebug.isMenuOpen() }));
  await page.locator('#homeMenu [data-open-sheet="records"]').click();
  await page.waitForTimeout(700);
  const hmRec = await dbg(page, () => ({ drawer: window.__synkCalmDebug.getOpenDrawer(), menu: window.__synkCalmDebug.isMenuOpen() }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(560);
  const hmBack = await dbg(page, () => ({ drawer: window.__synkCalmDebug.getOpenDrawer(), focus: document.activeElement && document.activeElement.id }));
  expect(homeBar.join(',') === 'previewToggle,homeMoreBtn' && hm.open && hm.expanded === 'true' && hm.items.join(',') === '회복 기록,저장한 소리'
    && hmKeys.open && hmKeys.f === beforeFocus && hmRec.drawer === 'records' && !hmRec.menu && hmBack.drawer === null && hmBack.focus === 'homeMoreBtn',
    '첫 화면 위쪽은 소리 켜기와 더보기뿐이고, 더보기에서 회복 기록을 열고 닫으면 초점이 더보기로 돌아온다',
    `첫 화면 더보기 이상: ${JSON.stringify({ homeBar, hm, hmKeys, hmRec, hmBack })}`);

  // 장면 고르기: 마우스를 올리기만 해서는 바뀌지 않고, 누르면 사진과 이름만 바뀌며 시작하지 않는다
  const title0 = await page.locator('#sceneNameText').innerText();
  const tb3 = await page.locator('.k-tab[data-idx="3"]').boundingBox();
  await page.mouse.move(tb3.x + tb3.width / 2, tb3.y + tb3.height / 2);
  await page.waitForTimeout(500);
  const hoverFocus = await dbg(page, () => window.__synkCalmDebug.getFocus());
  expect(hoverFocus === beforeFocus, '마우스를 올리기만 해서는 장면이 바뀌지 않는다', `마우스를 올리자 장면이 바뀌었다: ${beforeFocus} → ${hoverFocus}`);
  await page.locator('.k-tab[data-idx="2"]').click();
  await page.waitForTimeout(900);
  const pick = await dbg(page, () => ({
    view: window.__synkCalmDebug.getView(),
    f: window.__synkCalmDebug.getFocus(),
    w: window.__synkCalmDebug.getWorld(),
    on: [...document.querySelectorAll('.k-plate img')].findIndex((i) => i.classList.contains('is-on')),
    pressed: document.querySelector('.k-tab[data-idx="2"]').getAttribute('aria-checked'),
  }));
  const title1 = await page.locator('#sceneNameText').innerText();
  await page.locator('.k-tab[data-idx="2"]').click();
  await page.waitForTimeout(500);
  const again = await dbg(page, () => window.__synkCalmDebug.getView());
  expect(pick.view === 'home' && pick.f === 2 && pick.w === 2 && pick.on === 2 && pick.pressed === 'true' && title1 !== title0 && again === 'home',
    `장면 이름을 누르면 사진과 이름만 바뀌고, 또 눌러도 시작하지 않는다 (${title0} → ${title1})`, `장면 고르기 이상: ${JSON.stringify({ pick, title0, title1, again })}`);
  const dims2 = (await page.locator('#scoreDims').innerText()).replace(/\s+/g, ' ').trim();
  const dimsGap = await dbg(page, () => {
    const s = [...document.querySelectorAll('#scoreDims span')].map((n) => n.getBoundingClientRect());
    const box = document.querySelector('#scoreDims').getBoundingClientRect();
    return s.every((r, i) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5 && (i === 0 || r.left >= s[i - 1].right + 4));
  });
  expect(/^들숨 \d+초 날숨 \d+초$/.test(dims2) && dimsGap, `장면을 바꾸면 숨 도면도 그 장면의 숨으로 바뀌고 글끼리 겹치지 않는다 (${dims2})`, `숨 도면 이상: 「${dims2}」 겹침 없음 ${dimsGap}`);

  // 키보드: →, 4, ←로 장면을 고른다
  await page.mouse.move(720, 200);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('4');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(700);
  const kb = await dbg(page, () => ({ f: window.__synkCalmDebug.getFocus(), w: window.__synkCalmDebug.getWorld() }));
  expect(kb.f === 2 && kb.w === 2, '키보드 →, 4, ←로 장면을 고른다', `키보드 장면 고르기 실패: ${JSON.stringify(kb)}`);

  // 키보드: 장면 칸은 고른 칸 하나만 Tab에 선다. 칸에서 방향키로 고르면 초점이 따라가고, Tab은 장면을 바꾸지 않고 시작 단추로 간다
  // (12-09 카본 B1: 넷 다 Tab에 서 있어 시작 단추로 가는 길에 지나는 칸마다 장면이 바뀌었다)
  await page.keyboard.press('1');
  await page.waitForTimeout(300);
  await page.locator('#homeMoreBtn').focus();
  await page.keyboard.press('Tab');
  const tabIn = await dbg(page, () => ({ idx: document.activeElement?.dataset?.idx ?? null, f: window.__synkCalmDebug.getFocus(),
    stops: [...document.querySelectorAll('#sceneRow .k-tab')].filter((t) => t.tabIndex === 0).length }));
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const tabMove = await dbg(page, () => ({ idx: document.activeElement?.dataset?.idx ?? null, f: window.__synkCalmDebug.getFocus(),
    checked: document.querySelector('#sceneRow .k-tab[data-idx="1"]').getAttribute('aria-checked') }));
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  await page.keyboard.press('Tab');
  const tabOut = await dbg(page, () => ({ id: document.activeElement?.id ?? null, f: window.__synkCalmDebug.getFocus() }));
  expect(tabIn.idx === '0' && tabIn.stops === 1 && tabMove.idx === '1' && tabMove.f === 1 && tabMove.checked === 'true' && tabOut.id === 'playBtn' && tabOut.f === 0,
    '장면 칸은 고른 칸 하나만 Tab에 서고, 방향키로 고르면 초점이 따라가며, Tab은 장면을 바꾸지 않고 시작 단추로 간다',
    `장면 칸 키보드 이상: ${JSON.stringify({ tabIn, tabMove, tabOut })}`);

  // 시작 단추 하나로 시작한다. 사진 판과 글 판의 경계는 움직이지 않는다
  await page.locator('.k-tab[data-idx="0"]').click();
  await page.waitForTimeout(400);
  const plateHome = await rectOf(page, '.k-plate');
  await page.locator('#playBtn').click();
  await waitFor(page, () => {
    const d = window.__synkCalmDebug;
    const t = d.getTelemetry();
    return d.getView() === 'session' && t.contextState === 'running' && t.rms > 0.0005;
  }, null, 8000).catch(() => {});
  const a = await dbg(page, () => {
    const d = window.__synkCalmDebug;
    const t = d.getTelemetry();
    const s = d.getState();
    return { view: d.getView(), status: s.status, id: s.protocolId, ctx: t.contextState, rms: t.rms, am: t.amHz, world: d.getWorld() };
  });
  expect(a.view === 'session' && a.status === 'running' && a.id === 'reset' && a.world === 0, '시작 단추 하나로 고른 장면이 바로 시작한다', `시작 실패: ${JSON.stringify(a)}`);
  expect(a.ctx === 'running' && a.rms > 0.0005 && a.am > 7, `소리가 실제로 나온다 (RMS ${a.rms.toFixed(4)}, 진폭 변조 ${a.am.toFixed(1)}Hz)`, `소리 출력 부족: ${JSON.stringify(a)}`);
  const plateSession = await rectOf(page, '.k-plate');
  expect(plateHome === plateSession, '시작해도 사진 판과 글 판의 경계가 움직이지 않는다', `경계가 움직였다: ${plateHome} → ${plateSession}`);

  // 숨 계기: 남은 초(단위 붙음), 숨 방향 글, 숨 곡선. 숫자 굵기와 사진 그늘이 숨을 따라 바뀐다
  await page.waitForTimeout(2600);
  const inst = await dbg(page, () => {
    const c = document.querySelector('#scoreLive');
    const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 40) lit += 1;
    return { count: document.querySelector('#kNum').textContent, unit: document.querySelector('#kCount .k-unit').getBoundingClientRect().width > 0, phase: document.querySelector('#kPhase').textContent, lit, weight: document.querySelector('#kCount').style.fontWeight, mode: document.querySelector('.calm-app').dataset.count };
  });
  expect(inst.mode === 'breath' && /^[1-9]$/.test(inst.count) && inst.unit && /들이마십니다|내쉽니다/.test(inst.phase) && inst.lit > 300,
    `남은 초(단위 붙음)와 숨 방향 글, 숨 곡선이 보인다 (${inst.count}초, ${inst.phase}, 곡선 ${inst.lit}점)`, `숨 계기 이상: ${JSON.stringify(inst)}`);
  const shades = [];
  for (let i = 0; i < 12; i++) {
    shades.push(await dbg(page, () => window.__synkCalmDebug.getShade()));
    await page.waitForTimeout(400);
  }
  const shadeRange = Math.max(...shades) - Math.min(...shades);
  const w2 = await dbg(page, () => document.querySelector('#kCount').style.fontWeight);
  expect(w2 !== inst.weight, `숫자 굵기가 숨의 양을 따라 바뀐다 (${inst.weight} → ${w2})`, `숫자 굵기가 그대로다: ${inst.weight}`);
  expect(shadeRange > 0.05, `숨 쉬는 동안 사진이 숨을 따라 밝아지고 어두워진다 (그늘 폭 ${shadeRange.toFixed(2)})`, `사진 그늘이 숨을 따르지 않는다: ${JSON.stringify(shades)}`);

  await wake(page);
  await layoutCheck(page, 'session-1440', { tappable: ['#backToHomeBtn', '#soundBtn', '#moreBtn', '#primaryActionBtn', '#stopBtn'], firstScreen: true });
  await page.screenshot({ path: path.join(OUT, 'session-1440-reset.png') });
  await contrastCheck(page, 'session-1440', ['#kNum', '#kCount .k-unit', '#kPhase', '#timerReadout', '#primaryActionBtn']);
  await contrastCheck(page, 'session-1440 위 줄', ['#soundBtn', '#moreBtn'], () => wake(page));
  await topRightCheck(page, 'session-1440');
  await fitCheck(page, 'session-1440');

  // 가만히 두면 위 줄은 물러나도 멈춤은 흐려지지 않은 채 눌리고, 읽기만 하는 남은 시간보다 뚜렷이 밝다
  await page.waitForTimeout(4300);
  const amb = await dbg(page, () => {
    const b = document.querySelector('#primaryActionBtn');
    const r = b.getBoundingClientRect();
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const op = (s) => Number(getComputedStyle(document.querySelector(s)).opacity);
    const lum = (el) => { const m = getComputedStyle(el).color.match(/[\d.]+/g).map(Number); return Math.round((m[0] + m[1] + m[2]) / 3 * (m[3] ?? 1)); };
    return {
      ambient: document.querySelector('.calm-app').classList.contains('is-ambient'),
      top: op('.session-layer .k-top'), actions: op('.session-layer .k-actions'), hit: b === t || b.contains(t), h: Math.round(r.height),
      btnLum: Math.round(lum(b) * op('.session-layer .k-actions')), timeLum: Math.round(lum(document.querySelector('.session-layer .k-time')) * op('.session-layer .k-time')),
    };
  });
  await page.screenshot({ path: path.join(OUT, 'session-1440-ambient.png') });
  expect(amb.ambient && amb.top < 0.05 && amb.actions === 1 && amb.hit && amb.h >= 56, `가만히 두면 위 줄은 물러나고 멈춤은 흐려지지 않은 채 눌린다 (위 줄 ${amb.top}, 멈춤 ${amb.actions})`, `조작 물러남 이상: ${JSON.stringify(amb)}`);
  expect(amb.btnLum - amb.timeLum >= 60, `누르는 멈춤이 읽기만 하는 남은 시간보다 뚜렷이 밝다 (멈춤 ${amb.btnLum}, 남은 시간 ${amb.timeLum})`, `멈춤과 남은 시간이 갈리지 않는다: ${JSON.stringify(amb)}`);
  // 글 세 단: 따라 할 말(크고 굵은 흰 글) > 누를 멈춤(작은 중간 굵기) > 읽기만 하는 남은 시간(회색 숫자)
  const tiers = await dbg(page, () => {
    const f = (s) => { const c = getComputedStyle(document.querySelector(s)); return { size: parseFloat(c.fontSize), weight: Number(c.fontWeight) }; };
    return { say: f('#kPhase'), press: f('#primaryActionBtn'), read: f('#timerReadout') };
  });
  expect(tiers.say.weight >= 700 && tiers.say.size >= tiers.press.size + 6 && tiers.press.weight >= 500 && tiers.press.size >= tiers.read.size + 1,
    `따라 할 말, 누를 멈춤, 읽는 남은 시간이 크기와 굵기로 세 단으로 갈린다 (말 ${tiers.say.size}px ${tiers.say.weight}, 멈춤 ${tiers.press.size}px ${tiers.press.weight}, 남은 시간 ${tiers.read.size}px ${tiers.read.weight})`,
    `글 단이 갈리지 않는다: ${JSON.stringify(tiers)}`);
  // 남은 시간은 막대 없이 글 하나로, 멈춤과 같은 줄의 오른쪽 끝에 선다
  const foot = await dbg(page, () => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const b = r('#primaryActionBtn');
    const c = r('#timerReadout');
    const row = r('.session-layer .k-foot');
    return { dy: Math.abs((c.top + c.height / 2) - (b.top + b.height / 2)), right: Math.abs(row.right - c.right), gap: c.left - b.right, bar: document.querySelector('#journeyTrack, .k-journey') === null, text: document.querySelector('#timerReadout').textContent, live: r('#scoreLive').top };
  });
  expect(foot.bar && foot.dy <= 3 && foot.right <= 1 && foot.gap >= 24 && /^−\d\d:\d\d$/.test(foot.text),
    `남은 시간은 막대 없이 멈춤과 같은 줄 오른쪽 끝에 선다 (${foot.text})`, `남은 시간 자리 이상: ${JSON.stringify(foot)}`);
  await wake(page);
  const shown = await dbg(page, () => !document.querySelector('.calm-app').classList.contains('is-ambient'));
  expect(shown, '마우스를 움직이면 물러났던 조작이 돌아온다', '마우스를 움직여도 조작이 돌아오지 않는다');

  // 한 번 눌러 멈춤, 다시 눌러 이어 감. 멈추면 이어서 듣기와 마치기가 나란히 서고 시간과 곡선이 선다
  const readPlayer = () => dbg(page, () => ({
    status: window.__synkCalmDebug.getState().status,
    elapsed: window.__synkCalmDebug.getState().elapsedSec,
    solid: document.getElementById('primaryActionBtn').classList.contains('is-solid'),
    label: document.getElementById('primaryLabel').textContent,
    stop: getComputedStyle(document.getElementById('stopBtn')).display !== 'none',
  }));
  const runP = await readPlayer();
  await page.locator('#primaryActionBtn').click();
  await page.waitForTimeout(600);
  const pauseP = await readPlayer();
  const pFoot = await dbg(page, () => {
    const r = (s) => document.querySelector(s).getBoundingClientRect();
    const c = r('#timerReadout');
    const a2 = r('.session-layer .k-actions');
    const row = r('.session-layer .k-foot');
    const live = r('#scoreLive');
    const above = Math.max(live.bottom, r('#guideBlock').bottom, r('#kPhase').bottom);
    return { up: a2.top - c.bottom, right: Math.abs(row.right - c.right), full: Math.abs(a2.width - row.width), live: live.top, clear: c.top - above };
  });
  await page.screenshot({ path: path.join(OUT, 'session-1440-paused.png') });
  await page.waitForTimeout(1300);
  const pauseP2 = await readPlayer();
  await page.locator('#primaryActionBtn').click();
  await page.waitForTimeout(600);
  const resumeP = await readPlayer();
  expect(runP.status === 'running' && !runP.solid && !runP.stop && pauseP.status === 'paused' && pauseP.solid && pauseP.label === '이어서 듣기' && pauseP.stop && resumeP.status === 'running' && !resumeP.solid,
    '한 번 누르면 멈추고 이어서 듣기와 마치기가 나란히 서며, 다시 누르면 이어 간다', `멈춤과 이어 감 이상: ${JSON.stringify({ runP, pauseP, resumeP })}`);
  expect(Math.abs(pauseP2.elapsed - pauseP.elapsed) < 0.05, '멈춘 동안 시간과 곡선이 서 있다', `멈춘 동안 시간이 흐른다: ${pauseP.elapsed} → ${pauseP2.elapsed}`);
  expect(pFoot.up >= 8 && pFoot.right <= 1 && pFoot.full <= 1 && Math.abs(pFoot.live - foot.live) <= 1 && pFoot.clear >= 4,
    `멈추면 단추 둘이 너비를 채우고 남은 시간은 그 위 오른쪽으로 오른다 (곡선은 제자리)`, `멈춘 화면 자리 이상: ${JSON.stringify(pFoot)}`);
  const spot = await emptySpot(page);
  await page.mouse.click(spot.x, spot.y);
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const sp1 = (await readPlayer()).status;
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const sp2 = (await readPlayer()).status;
  expect(sp1 === 'paused' && sp2 === 'running', '스페이스로 멈추고 이어 간다', `스페이스 조작 이상: ${sp1} → ${sp2}`);

  // 더보기 메뉴: 열기, 화살표 이동, Esc 닫기와 초점 되돌리기
  await clickTop(page, '#moreBtn');
  await page.waitForTimeout(300);
  const menuOpen = await dbg(page, () => window.__synkCalmDebug.isMenuOpen() && !document.getElementById('moreMenu').hidden);
  await page.keyboard.press('ArrowDown');
  const menuFocus = await dbg(page, () => Boolean(document.activeElement && document.activeElement.closest('#moreMenu')));
  await page.screenshot({ path: path.join(OUT, 'session-1440-more.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const menuBack = await dbg(page, () => !window.__synkCalmDebug.isMenuOpen() && document.activeElement && document.activeElement.id === 'moreBtn');
  expect(menuOpen && menuFocus && menuBack, '더보기 메뉴가 열리고, 화살표로 옮기고, Esc로 닫히면 초점이 더보기로 돌아간다', `더보기 메뉴 오류: open=${menuOpen}, focus=${menuFocus}, back=${menuBack}`);

  // 시간 고르기
  await clickTop(page, '#moreBtn');
  await page.waitForTimeout(250);
  const durBtns = page.locator('#durationTabs .duration-tab');
  const durCount = await durBtns.count();
  if (durCount > 1) {
    const wantSec = Number(await durBtns.nth(durCount - 1).getAttribute('data-duration-sec'));
    await durBtns.nth(durCount - 1).click();
    await page.waitForTimeout(200);
    const gotSec = await dbg(page, () => window.__synkCalmDebug.getState().durationSec);
    expect(gotSec === wantSec, `시간 고르기가 회복 시간을 바꾼다 (${Math.round(wantSec / 60)}분)`, `시간 고르기 미반영: ${gotSec} ≠ ${wantSec}`);
  } else {
    fail(`시간 고르기 단추가 부족하다: ${durCount}개`);
  }

  // 손끝 호흡: 켜면 숫자 세기가 물러나고, 누르는 동안 들숨, 떼면 날숨
  await page.locator('#touchBreathSwitch').click();
  await page.waitForTimeout(200);
  const touchOn = await page.locator('#touchBreathSwitch').getAttribute('aria-checked');
  if (await dbg(page, () => window.__synkCalmDebug.isMenuOpen())) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  await page.waitForTimeout(1500);
  const countMode = await dbg(page, () => document.querySelector('.calm-app').dataset.count);
  const b0 = await dbg(page, () => window.__synkCalmDebug.getState().breath.breathValue);
  const holdAt = await emptySpot(page);
  await page.mouse.move(holdAt.x, holdAt.y);
  await page.mouse.down();
  // 숨 값은 화면이 그려질 때마다 한 번에 0.25초까지만 나아간다. 실제 시간을 세지 않고 값이 바뀔 때까지 기다린다(바쁜 컴퓨터)
  const breathNow = () => window.__synkCalmDebug.getState().breath.breathValue;
  await waitFor(page, (v) => window.__synkCalmDebug.getState().breath.breathValue > v + 0.18, b0, 15000).catch(() => {});
  await page.screenshot({ path: path.join(OUT, 'session-1440-touch.png') });
  const bHeld = await dbg(page, breathNow);
  await page.mouse.up();
  await waitFor(page, (v) => window.__synkCalmDebug.getState().breath.breathValue < v - 0.1, bHeld, 15000).catch(() => {});
  const bRel = await dbg(page, breathNow);
  expect(touchOn === 'true' && countMode === 'none' && bHeld > b0 + 0.18 && bRel < bHeld - 0.1,
    `손끝 호흡: 켜면 숫자 세기가 물러나고, 누르면 들숨(${b0.toFixed(2)} → ${bHeld.toFixed(2)}), 떼면 날숨(→ ${bRel.toFixed(2)})`, `손끝 호흡 오류: on=${touchOn}, 숫자 ${countMode}, ${b0} → ${bHeld} → ${bRel}`);
  await clickTop(page, '#moreBtn');
  await page.waitForTimeout(200);
  await page.locator('#touchBreathSwitch').click();
  if (await dbg(page, () => window.__synkCalmDebug.isMenuOpen())) await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 사운드 공간 시트
  await clickTop(page, '#soundBtn');
  await page.waitForTimeout(520);
  const sheetOpen = await dbg(page, () => window.__synkCalmDebug.getOpenDrawer() === 'sound' && !document.getElementById('soundDrawer').hidden);
  expect(sheetOpen, '사운드 공간 시트가 열린다', '사운드 공간 시트가 열리지 않는다');
  let trapped = true;
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press('Tab');
    const inside = await dbg(page, () => Boolean(document.activeElement && document.activeElement.closest('#soundDrawer')));
    if (!inside) { trapped = false; break; }
  }
  expect(trapped, 'Tab 초점이 시트 밖으로 새지 않는다', 'Tab 초점이 시트 밖으로 샌다');
  const amBefore = await dbg(page, () => window.__synkCalmDebug.getTelemetry().amDepth);
  await page.locator('#intensityJelly [data-intensity="deep"]').click();
  await page.waitForTimeout(150);
  const amDeep = await dbg(page, () => window.__synkCalmDebug.getTelemetry().amDepth);
  expect(amDeep > amBefore, `세기 「강하게」가 리듬 깊이를 올린다 (${amBefore.toFixed(3)} → ${amDeep.toFixed(3)})`, `세기 미반영: ${amBefore} → ${amDeep}`);
  const rainBox = await page.locator('.cc-slider[data-layer-key="rain"]').boundingBox();
  await page.mouse.click(rainBox.x + rainBox.width * 0.78, rainBox.y + rainBox.height * 0.5);
  const windBox = await page.locator('.cc-slider[data-layer-key="wind"]').boundingBox();
  await page.mouse.click(windBox.x + windBox.width * 0.44, windBox.y + windBox.height * 0.5);
  await page.waitForTimeout(150);
  const layers = await dbg(page, () => window.__synkCalmDebug.getState().mix.layers);
  expect(Math.abs(layers.rain - 0.78) < 0.06 && Math.abs(layers.wind - 0.44) < 0.06, `소리 막대는 누른 자리로 간다 (빗소리 ${Math.round(layers.rain * 100)}%, 바람 ${Math.round(layers.wind * 100)}%)`, `소리 막대 미반영: ${JSON.stringify(layers)}`);
  await page.locator('.cc-slider[data-layer-key="rain"]').focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(100);
  const rainKb = await dbg(page, () => window.__synkCalmDebug.getState().mix.layers.rain);
  expect(Math.abs(rainKb - (layers.rain - 0.05)) < 0.02, `소리 막대를 키보드로 5%씩 조절한다 (→ ${Math.round(rainKb * 100)}%)`, `소리 막대 키보드 미반영: ${layers.rain} → ${rainKb}`);
  const binBefore = await page.locator('#binauralSwitch').getAttribute('aria-checked');
  await page.locator('#binauralSwitch').click();
  await page.waitForTimeout(120);
  const binAfter = await page.locator('#binauralSwitch').getAttribute('aria-checked');
  expect(binBefore !== binAfter, '이어폰 입체 주파수 스위치가 켜지고 꺼진다', '이어폰 입체 주파수 스위치가 반응하지 않는다');
  await page.locator('#binauralSwitch').click();
  await page.locator('#presetNameInput').fill('새벽 빗소리');
  await page.locator('.preset-save-btn').click();
  await page.waitForTimeout(200);
  const presets = await dbg(page, () => window.__synkCalmDebug.getPresets().length);
  const listed = (await page.locator('#presetList').innerText()).includes('새벽 빗소리');
  expect(presets === 1 && listed, '소리 조합을 저장하면 목록에 보인다', `소리 조합 저장 실패: count=${presets}, listed=${listed}`);
  await page.screenshot({ path: path.join(OUT, 'session-1440-sound.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const sheetBack = await dbg(page, () => window.__synkCalmDebug.getOpenDrawer() === null && document.activeElement && document.activeElement.matches('#soundBtn'));
  expect(sheetBack, 'Esc로 시트가 닫히고 초점이 연 단추로 돌아간다', '시트를 닫은 뒤 초점이 돌아가지 않는다');

  // 근거 시트 (더보기 안)
  await clickTop(page, '#moreBtn');
  await page.waitForTimeout(250);
  await page.locator('#moreMenu [data-open-sheet="science"]').click();
  await page.waitForTimeout(520);
  const sci = await page.locator('#scienceModal').innerText();
  const { UX_COPY } = await import(pathToFileURL(path.join(APP_DIR, 'core', 'protocols.mjs')).href);
  expect(sci.includes('Balban') && sci.includes(UX_COPY.scienceFooter), '작동 원리와 논문 근거 시트에 출처와 꼬리말이 보인다', `근거 시트 내용 누락: ${sci.slice(0, 100)}`);
  const claimHits = ['과학적 근거', '입증', '개선', '유의미', '효과', '촉진', '유도', '치료'].filter((w) => sci.includes(w));
  expect(claimHits.length === 0, '근거 시트에 효과를 단정하는 말이 없다', `근거 시트에 효과 단정 표현: ${claimHits.join(', ')}`);
  await page.screenshot({ path: path.join(OUT, 'session-1440-science.png') });
  await page.locator('#scienceModal [data-close-sheet]').click();
  await page.waitForTimeout(450);

  // 초점 모으기: 숨을 세지 않고 남은 시간을 크게 보이며, 더보기에 「끝나면 3분 뇌 식히기」가 보인다
  await clickTop(page, '#backToHomeBtn');
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'home', null, 5000).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.k-tab[data-protocol-id="focus"]').click();
  await page.waitForTimeout(300);
  await page.locator('#playBtn').click();
  await waitRunning(page);
  await page.waitForTimeout(1500);
  const fc = await dbg(page, () => ({ count: document.querySelector('.calm-app').dataset.count, num: document.getElementById('kNum').textContent, unit: getComputedStyle(document.querySelector('#kCount .k-unit')).display }));
  expect(fc.count === 'clock' && /^\d{1,2}:\d\d$/.test(fc.num) && fc.unit === 'none', `초점 모으기는 숨을 세지 않고 남은 시간을 크게 보인다 (${fc.num})`, `초점 모으기 숫자 이상: ${JSON.stringify(fc)}`);
  await clickTop(page, '#moreBtn');
  await page.waitForTimeout(250);
  const coolVisible = await page.locator('#autoCooldownSwitch').isVisible();
  const nsdrHiddenHere = !(await page.locator('#nsdrSwitch').isVisible());
  await page.locator('#autoCooldownSwitch').click();
  await page.waitForTimeout(120);
  const coolOn = await page.locator('#autoCooldownSwitch').getAttribute('aria-checked');
  expect(coolVisible && nsdrHiddenHere && coolOn === 'true', '초점 모으기에서만 「끝나면 3분 뇌 식히기」가 보이고 켜진다', `식히기 스위치 오류: visible=${coolVisible}, nsdrHidden=${nsdrHiddenHere}, on=${coolOn}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'session-1440-focus.png') });
  await contrastCheck(page, 'session-1440-focus', ['#kNum', '#kPhase', '#primaryActionBtn']);

  // 깊은 이완: 몸 이완 안내가 숨 방향 아래 한 줄로 나온다
  await clickTop(page, '#backToHomeBtn');
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'home', null, 5000).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.k-tab[data-protocol-id="recover"]').click();
  await page.waitForTimeout(300);
  await page.locator('#playBtn').click();
  await waitRunning(page);
  await wake(page);
  await page.waitForTimeout(1200);
  const nsdr = await dbg(page, () => ({ text: document.getElementById('guideLine').textContent, on: document.getElementById('guideBlock').classList.contains('is-on'), phase: document.getElementById('kPhase').textContent }));
  await clickTop(page, '#moreBtn');
  await page.waitForTimeout(250);
  const nsdrVisible = await page.locator('#nsdrSwitch').isVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  expect(nsdrVisible && nsdr.on && nsdr.text.includes('눈꺼풀에 들어간 힘') && nsdr.phase && nsdr.phase !== nsdr.text, '깊은 이완에서 몸 이완 안내가 숨 방향 아래 한 줄로 나온다', `몸 이완 안내 없음: visible=${nsdrVisible}, ${JSON.stringify(nsdr)}`);
  await wake(page);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'session-1440-recover.png') });
  await contrastCheck(page, 'session-1440-recover', ['#kNum', '#kPhase', '#guideLine', '#timerReadout'], () => wake(page));
  await fitCheck(page, 'session-1440-recover');

  // 마치기 → 끝 화면 → 평가 → 기록
  await dbg(page, () => {
    const st = window.__synkCalmDebug.storage;
    const now = new Date();
    const d1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 16, 0);
    const d2 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 22, 0);
    st.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 180, completed: true, endedAt: d1, rating: 5, dominantLayer: 'brown' });
    st.recordSession({ protocolId: 'focus', durationSec: 600, completedSec: 600, completed: true, endedAt: d2, rating: 4, dominantLayer: 'rain' });
  });
  await page.locator('#primaryActionBtn').click();
  await page.waitForTimeout(500);
  await page.locator('#stopBtn').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'done', null, 4000).catch(() => {});
  await page.waitForTimeout(1200);
  const plateDone = await rectOf(page, '.k-plate');
  expect(plateDone === plateHome, '끝 화면에서도 사진 판과 글 판의 경계가 그대로다', `끝 화면에서 경계가 움직였다: ${plateDone}`);
  const knob0 = await dbg(page, () => {
    const k = document.querySelector('.k-lift-knob');
    const s = getComputedStyle(k);
    const r = k.getBoundingClientRect();
    const l = document.querySelector('#liftSlider').getBoundingClientRect();
    return { op: Number(s.opacity), bg: s.backgroundColor, mid: Math.abs((r.left + r.width / 2) - (l.left + l.width / 2)) < 2 };
  });
  expect(knob0.op === 1 && knob0.bg !== 'rgb(255, 255, 255)' && knob0.mid, '답하기 전에는 속이 빈 손잡이가 가운데에 있다', `손잡이 처음 모습 이상: ${JSON.stringify(knob0)}`);
  // 답하기 전에는 화면 낭독기도 답하지 않았다고 읽고, 첫 방향키는 가운데에서 한 칸 옮겨 답한다
  // (12-09 카본 B2: 가운데 점수 이름으로 읽혀 답한 것처럼 들렸고, 첫 방향키는 옮기지 않고 가운데를 기록했다)
  const liftAria0 = await dbg(page, () => document.getElementById('liftSlider').getAttribute('aria-valuetext'));
  await page.locator('#liftSlider').focus();
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(300);
  const liftKb0 = await dbg(page, () => ({ ...window.__synkCalmDebug.getLift(), aria: document.getElementById('liftSlider').getAttribute('aria-valuenow'),
    text: document.getElementById('liftSlider').getAttribute('aria-valuetext'),
    saved: window.__synkCalmDebug.storage.getHistory().some((h) => h.protocolId === 'recover' && h.rating === 2) }));
  expect(liftAria0 === '아직 고르지 않음' && liftKb0.rated && liftKb0.aria === '2' && liftKb0.text === '조금 풀림' && liftKb0.saved,
    '답하기 전에는 화면 낭독기도 「아직 고르지 않음」으로 읽고, 첫 방향키는 가운데에서 한 칸 옮겨 답한다', `손잡이 첫 키보드 이상: ${JSON.stringify({ liftAria0, liftKb0 })}`);
  const lb = await page.locator('#liftSlider').boundingBox();
  await page.mouse.click(lb.x + lb.width * 0.74, lb.y + lb.height / 2);
  await page.waitForTimeout(700);
  const lift = await dbg(page, () => ({
    ...window.__synkCalmDebug.getLift(),
    now: document.getElementById('liftNow').textContent,
    saved: window.__synkCalmDebug.storage.getHistory().some((h) => h.protocolId === 'recover' && h.rating === 4),
  }));
  expect(lift.rated && Math.abs(lift.value - 0.75) < 0.01 && lift.now === '차분해짐' && lift.saved, `손잡이가 누른 자리로 가고, 그 뜻이 글로 보이며 기록에 남는다 (${lift.now})`, `끝 화면 평가 이상: ${JSON.stringify(lift)}`);
  await contrastCheck(page, 'done-1440 답한 뒤', ['#liftNow', '.k-lift-ends span']);
  await page.locator('#liftSlider').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  // 맨 끝 점수에서는 가운데 글이 끝 이름과 겹치지 않게 숨고, 끝 이름이 굵어진다
  const liftKb = await dbg(page, () => {
    const now = document.getElementById('liftNow');
    const ends = document.querySelectorAll('.k-lift-ends span');
    return { ...window.__synkCalmDebug.getLift(), now: now.textContent, aria: document.getElementById('liftSlider').getAttribute('aria-valuenow'),
      nowHidden: getComputedStyle(now).visibility === 'hidden', endWeight: Number(getComputedStyle(ends[ends.length - 1]).fontWeight) };
  });
  expect(Math.abs(liftKb.value - 1) < 0.01 && liftKb.aria === '5' && liftKb.nowHidden && liftKb.endWeight >= 600,
    `손잡이를 키보드로 한 칸씩 옮긴다 (→ ${liftKb.now}, 끝 이름이 굵어지고 가운데 글은 숨는다)`, `손잡이 키보드 이상: ${JSON.stringify(liftKb)}`);
  await layoutCheck(page, 'done-1440', { tappable: ['#liftSlider', '#doneHomeBtn', '#doneRestartBtn', '#doneRecordsBtn'] });
  await page.screenshot({ path: path.join(OUT, 'done-1440.png') });
  await contrastCheck(page, 'done-1440', ['#doneHeading span', '#doneHeading b', '#doneMeta', '#doneQuestion', '.k-lift-ends span', '#doneHomeBtn', '#doneRestartBtn', '#doneRecordsBtn']);
  await fitCheck(page, 'done-1440');
  const doneActs = await dbg(page, () => Array.from(document.querySelectorAll('.done-layer .k-actions > button')).map((b) => `${b.id}:${b.classList.contains('is-solid') ? '흰 단추' : '선 단추'}`));
  expect(doneActs.join(',') === 'doneHomeBtn:흰 단추,doneRestartBtn:선 단추', '끝 화면의 할 일은 둘이다 (다른 장면 고르기가 흰 단추, 한 번 더는 선 단추)', `끝 화면 단추 이상: ${doneActs.join(',')}`);

  await page.locator('#doneRecordsBtn').click();
  await page.waitForTimeout(700);
  const rec = await page.locator('#recordsDrawer').innerText();
  const bars = await page.locator('#recordsDrawer .bar-col').count();
  expect(bars === 7 && rec.includes('평균') && rec.includes('이번 주 회복 시간') && !rec.includes('연속'), '끝 화면에서 바로 연 회복 기록에 7일 막대, 평균 안정감이 보이고 연속 기록 압박이 없다', `회복 기록 이상: bars=${bars}, ${rec.slice(0, 120)}`);
  // 1분이 안 되는 세션은 목록에서도 초로 적혀, 이번 주 합계와 어긋나지 않는다
  const firstRow = await page.locator('#recordsDrawer .history-row .history-sub').first().innerText();
  expect(/\/ \d+초$/.test(firstRow.trim()), `1분이 안 되는 세션은 기록 목록에서도 초로 적는다 (${firstRow.trim()})`, `기록 목록 길이 표기 이상: ${firstRow}`);
  await page.screenshot({ path: path.join(OUT, 'done-1440-records.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const recBack = await dbg(page, () => window.__synkCalmDebug.getOpenDrawer() === null && document.activeElement && document.activeElement.id === 'doneRecordsBtn');
  await page.locator('#doneHomeBtn').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'home', null, 4000).catch(() => {});
  const backHome = await dbg(page, () => window.__synkCalmDebug.getView());
  expect(recBack && backHome === 'home', '기록을 닫으면 초점이 기록 단추로 돌아오고, 다른 장면 고르기로 첫 화면에 간다', `끝 화면 돌아가기 이상: recBack=${recBack}, view=${backHome}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 2. 휴대폰 390x844
async function mobileJourney(browser, appUrl, errors) {
  console.log('\n[2] 휴대폰 390x844: 첫 화면, 숨 쉬는 화면, 아래 시트, 끝 화면');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  watchErrors(page, errors);
  await installClock(page);
  await page.goto(appUrl, { waitUntil: 'load' });
  await waitReady(page);
  await page.waitForTimeout(1200);
  await layoutCheck(page, 'home-390', { tappable: ['.k-tab', '#playBtn', '#previewToggle', '#homeMoreBtn'], firstScreen: true });
  await page.screenshot({ path: path.join(OUT, 'home-390.png') });
  await contrastCheck(page, 'home-390', ['.k-title', '.k-feel', '#scoreDims span', '.k-tab-name', '.k-go-label', '.k-go-min', '#homeMoreBtn']);
  await targetSizeCheck(page, 'home-390', true);
  await tabsGeometryCheck(page, 'home-390');
  await fitCheck(page, 'home-390');
  // 첫 화면 「더보기」는 휴대폰에서도 폭 전체가 아니라 오른쪽 작은 판으로 펼친다
  await page.locator('#homeMoreBtn').tap();
  await page.waitForTimeout(500);
  const homeMenu390 = await dbg(page, () => { const m = document.getElementById('homeMenu'); const r = m.getBoundingClientRect(); return { open: !m.hidden && window.__synkCalmDebug.isMenuOpen(), w: Math.round(r.width), right: Math.round(innerWidth - r.right) }; });
  expect(homeMenu390.open && homeMenu390.w <= 240 && homeMenu390.right <= 16, `[home-390] 첫 화면 더보기는 오른쪽 작은 판으로 펼친다 (폭 ${homeMenu390.w}px)`, `[home-390] 첫 화면 더보기 판이 어긋났다: ${JSON.stringify(homeMenu390)}`);
  await page.locator('#homeMoreBtn').tap();
  await page.waitForTimeout(400);

  await page.locator('.k-tab[data-protocol-id="recover"]').tap();
  await page.waitForTimeout(400);
  await page.locator('#playBtn').tap();
  await waitRunning(page);
  await wake(page, true);
  await page.waitForTimeout(1200);
  await layoutCheck(page, 'session-390', { tappable: ['#backToHomeBtn', '#soundBtn', '#moreBtn', '#primaryActionBtn', '#stopBtn'], firstScreen: true });
  await page.screenshot({ path: path.join(OUT, 'session-390.png') });
  await contrastCheck(page, 'session-390', ['#kNum', '#kCount .k-unit', '#kPhase', '#guideLine', '#timerReadout', '#primaryActionBtn'], () => wake(page, true));
  await contrastCheck(page, 'session-390 위 줄', ['#soundBtn', '#moreBtn'], () => wake(page, true));
  await topRightCheck(page, 'session-390');
  await fitCheck(page, 'session-390');
  const geo = await dbg(page, () => {
    const t = document.querySelector('.session-layer .k-top').getBoundingClientRect();
    const c = document.getElementById('kCount').getBoundingClientRect();
    const p = document.getElementById('primaryActionBtn').getBoundingClientRect();
    return { tBottom: Math.round(t.bottom), cTop: Math.round(c.top), pCy: Math.round(p.top + p.height / 2), vh: window.innerHeight };
  });
  expect(geo.cTop > geo.tBottom + 8 && geo.pCy > geo.vh * 0.6, `휴대폰 숨 화면: 숫자는 위 조작 아래에 서고, 멈춤은 엄지가 닿는 아래쪽에 있다 (멈춤 ${Math.round(geo.pCy / geo.vh * 100)}%)`, `휴대폰 숨 화면 자리 이상: ${JSON.stringify(geo)}`);

  await wake(page, true);
  await page.locator('#soundBtn').tap();
  await page.waitForTimeout(700);
  const sheet = await dbg(page, () => {
    const r = document.getElementById('soundDrawer').getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, h: window.innerHeight, open: window.__synkCalmDebug.getOpenDrawer() };
  });
  expect(sheet.open === 'sound' && sheet.top >= 0 && Math.abs(sheet.bottom - sheet.h) < 2, '휴대폰: 사운드 공간이 아래에서 올라오는 시트로 열린다', `휴대폰 시트 이상: ${JSON.stringify(sheet)}`);
  await page.screenshot({ path: path.join(OUT, 'session-390-sound.png') });
  await ctx.close();

  const dctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const dpage = await dctx.newPage();
  dpage.setDefaultTimeout(60000);
  watchErrors(dpage, errors);
  await installClock(dpage);
  await dpage.goto(`${appUrl}?view=done&mode=sleep`, { waitUntil: 'load' });
  await waitReady(dpage);
  await dpage.waitForTimeout(900);
  await layoutCheck(dpage, 'done-390', { tappable: ['#liftSlider', '#doneHomeBtn', '#doneRestartBtn', '#doneRecordsBtn'] });
  await dpage.screenshot({ path: path.join(OUT, 'done-390.png') });
  await contrastCheck(dpage, 'done-390', ['#doneHeading span', '#doneHeading b', '#doneMeta', '#doneQuestion', '.k-lift-ends span', '#doneHomeBtn', '#doneRestartBtn', '#doneRecordsBtn']);
  await fitCheck(dpage, 'done-390');
  await dctx.close();
}

// ---------------------------------------------------------------- 3. 낮은 가로 화면 844x390
async function landscapeCheck(browser, appUrl, errors) {
  console.log('\n[3] 낮은 가로 화면 844x390');
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  watchErrors(page, errors);
  await installClock(page);
  await page.goto(appUrl, { waitUntil: 'load' });
  await waitReady(page);
  await page.waitForTimeout(1200);
  await layoutCheck(page, 'home-844x390', { tappable: ['.k-tab', '#playBtn', '#previewToggle', '#homeMoreBtn'], firstScreen: true });
  await page.screenshot({ path: path.join(OUT, 'home-844x390.png') });
  await contrastCheck(page, 'home-844x390', ['.k-title', '.k-feel', '.k-tab-name', '.k-go-label', '.k-go-min', '#homeMoreBtn']);
  await fitCheck(page, 'home-844x390');

  await page.locator('.k-tab[data-protocol-id="focus"]').tap();
  await page.waitForTimeout(400);
  await page.locator('#playBtn').tap();
  await waitRunning(page);
  await wake(page, true);
  await page.waitForTimeout(1200);
  await layoutCheck(page, 'session-844x390', { tappable: ['#backToHomeBtn', '#soundBtn', '#moreBtn', '#primaryActionBtn', '#stopBtn'] });
  await page.screenshot({ path: path.join(OUT, 'session-844x390.png') });
  await contrastCheck(page, 'session-844x390', ['#kNum', '#kPhase', '#primaryActionBtn']);
  await fitCheck(page, 'session-844x390');
  await ctx.close();
}

// ---------------------------------------------------------------- 4. 줄인 움직임 설정
async function reducedMotionCheck(browser, appUrl, errors) {
  console.log('\n[4] 줄인 움직임 설정');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(60000);
  watchErrors(page, errors);
  await page.goto(`${appUrl}?mode=reset`, { waitUntil: 'load' });
  await waitReady(page);
  const plateFade = await dbg(page, () => parseFloat(getComputedStyle(document.querySelector('.k-plate img')).transitionDuration) || 0);
  await page.locator('.k-tab[data-idx="2"]').click();
  await page.waitForTimeout(80);
  const swapped = await dbg(page, () => Number(getComputedStyle(document.querySelectorAll('.k-plate img')[2]).opacity));
  expect(plateFade <= 0.002 && swapped > 0.98, `줄인 움직임 설정이면 장면 사진이 겹쳐 흐르지 않고 바로 바뀐다 (전환 ${plateFade}s)`, `줄인 움직임 미반영: 전환 ${plateFade}s, 바꾼 직후 불투명도 ${swapped}`);
  await ctx.close();
}

// ---------------------------------------------------------------- 5. 여러 화면 크기 맞춤 훑기
async function fitSweep(browser, appUrl, errors) {
  console.log('\n[5] 여러 화면 크기 맞춤 훑기: 글 판 안의 줄이 잘리거나 겹치거나 넘치지 않는다');
  const touch = { deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const views = [
    ...[[600, 541], [800, 600], [861, 700], [900, 560], [1024, 600], [1280, 600], [1280, 720], [1280, 800], [1366, 657], [1366, 768], [1440, 789], [1440, 900], [1470, 836], [1536, 730], [1536, 864], [1920, 960], [1920, 1080], [2560, 1300]]
      .map(([w, h]) => ({ name: `${w}x${h}`, viewport: { width: w, height: h }, deviceScaleFactor: 1 })),
    ...[[1024, 768], [1180, 820], [1366, 1024]].map(([w, h]) => ({ name: `${w}x${h}t`, viewport: { width: w, height: h }, ...touch })),
    ...[[320, 568], [360, 640], [375, 667], [360, 780], [390, 844], [414, 896], [430, 932], [768, 1024], [820, 1180], [834, 1194], [667, 375], [740, 360], [844, 390], [932, 430]]
      .map(([w, h]) => ({ name: `${w}x${h}m`, viewport: { width: w, height: h }, ...touch })),
    // 주소창과 아래 막대가 보이는 휴대폰 브라우저의 실제 높이(12-09 카본 A3: 가로로 들면 300~340px만 남아 아래 줄이 밀렸다)
    ...[[375, 548], [390, 664], [568, 320], [667, 320], [740, 304], [844, 340]]
      .map(([w, h]) => ({ name: `${w}x${h}b`, viewport: { width: w, height: h }, ...touch })),
  ];
  const screens = [
    ['home', 'mode=reset'],
    ['home-sleep', 'mode=sleep'],
    ['session', 'mode=recover&view=session'],
    ['session-clock', 'mode=focus&view=session'],
    ['done', 'mode=recover&view=done'],
  ];
  const rows = [];
  for (const v of views) {
    const ctx = await browser.newContext({ ...v, locale: 'ko-KR' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(60000);
    watchErrors(page, errors);
    for (const [sname, q] of screens) {
      // 한 칸이 늦게 열려도 훑기 전체를 멈추지 않고 그 칸을 걸림으로 남긴다
      try {
        // 컴퓨터가 바빠 열기만 늦은 칸은 한 번 더 열어 본다(두 번 다 못 열면 걸림으로 남는다)
        await page.goto(`${appUrl}?${q}`, { waitUntil: 'load', timeout: 30000 }).catch(() => page.goto(`${appUrl}?${q}`, { waitUntil: 'load', timeout: 60000 }));
        // 준비가 안 된 채 재면 덜 그려진 판이 맞는다고 적힐 수 있다. 준비를 못 마친 칸은 걸림으로 남긴다
        const ready = await waitReady(page).then(() => true, () => false);
        if (!ready) {
          rows.push({ view: v.name, screen: sname, err: '준비 안 됨(앱이 준비를 알리지 않았다)', bad: [] });
          continue;
        }
        await page.waitForTimeout(sname.startsWith('session') ? 900 : 300);
        // 가장 긴 안내로 잰다(짧은 본보기로 재던 때는 좁은 화면의 말줄임을 놓쳤다, 12-10 Fable)
        const r = await page.evaluate(PANEL_FIT, '배가 부드럽게 부풀었다 가라앉는 움직임만 느낍니다');
        rows.push({ view: v.name, screen: sname, ...r });
      } catch (e) {
        rows.push({ view: v.name, screen: sname, err: `열기 실패 ${String(e.message || e).split('\n')[0].slice(0, 80)}`, bad: [] });
      }
    }
    await ctx.close();
  }
  const bad = rows.filter((r) => r.err || r.bad.length);
  expect(bad.length === 0, `화면 크기 ${views.length}가지와 화면 ${screens.length}가지, ${rows.length}칸 모두 글 판 안에 맞는다`,
    `글 판 맞춤 걸림 ${bad.length}칸: ${bad.slice(0, 8).map((r) => `${r.view} ${r.screen} ${r.err || r.bad.join(' / ')}`).join(' | ')}`);
}

화면시험({ 분: 20 }, async () => {
  await staticChecks();
  const server = await startServer();
  const appUrl = `http://127.0.0.1:${server.address().port}/experiences/synk-calm/index.html`;
  const browser = await launchBrowser();
  const errors = { console: [], page: [] };
  try {
    await desktopJourney(browser, appUrl, errors);
    await mobileJourney(browser, appUrl, errors);
    await landscapeCheck(browser, appUrl, errors);
    await reducedMotionCheck(browser, appUrl, errors);
    if (!QUICK) await fitSweep(browser, appUrl, errors);

    console.log('\n[6] 오류');
    expect(errors.console.length === 0, 'console.error 0건', `console.error ${errors.console.length}건: ${errors.console.join(' | ')}`);
    expect(errors.page.length === 0, 'pageerror 0건', `pageerror ${errors.page.length}건: ${errors.page.join(' | ')}`);
  } catch (err) {
    fail(`검사 도중 멈춤: ${err && err.message ? err.message.split('\n')[0] : err}`);
  } finally {
    writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ checks, failures, errors }, null, 2));
    await 닫기(browser, { 초: 10 });
    server.close();
  }
  console.log(`\n총 점검 ${checks.length}건 중 통과 ${checks.length - failures.length}건, 실패 ${failures.length}건`);
  console.log(`캡처: ${OUT}`);
  if (failures.length > 0) process.exitCode = 1;
});
