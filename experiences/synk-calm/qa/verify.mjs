// SYNK Calm 자동 검사 (v5 공간 장면 클라이언트)
// 실제 GPU로 그린 화면을 열어 첫 로딩, 장면 움직임, 소리, 조작, 시트, 기록, 휴대폰과 낮은 가로 화면을 확인하고 캡처를 남긴다.
// 실행: node experiences/synk-calm/qa/verify.mjs
import http from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(HERE, '..');
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.join(ROOT, '.tmp', 'synk-calm-app-shots');
mkdirSync(OUT, { recursive: true });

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
const FIRST_SCREEN_FORBIDDEN = ['SYNK SHIFT', '바이노럴', '브라운', '핑크', '0.1Hz 공명'];

const failures = [];
const checks = [];
const ok = (msg) => { checks.push({ ok: true, msg }); console.log(`  ✓ ${msg}`); };
const fail = (msg) => { failures.push(msg); checks.push({ ok: false, msg }); console.log(`  ✗ ${msg}`); };
const expect = (cond, good, bad) => (cond ? ok(good) : fail(bad));

// ---------------------------------------------------------------- 0. 원천 점검 (금지 소리 설정, 외부 글꼴과 스크립트)
function staticChecks() {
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
  const external = /(src|href)\s*=\s*["']https?:\/\//i.test(html) || /url\(\s*["']?https?:\/\//i.test(css) || /@import\s+url\(\s*["']?https?:/i.test(css);
  expect(!external, '외부 CDN 글꼴과 스크립트 0건 (브랜드 폰트 로컬 사용)', '외부 주소에서 글꼴이나 스크립트를 읽는다');
  expect(/(?:\.\/assets\/fonts\/|docs\/브랜드_폰트\/)/.test(css), '글꼴은 로컬 브랜드 폰트(./assets/fonts/ 또는 docs/브랜드_폰트/)에서만 읽는다', 'app.css에 로컬 브랜드 폰트 경로가 없다');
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
  const args = ['--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--ignore-gpu-blocklist'];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, args });
  } catch (_) {
    return await chromium.launch({ headless: true, args });
  }
}

// ---------------------------------------------------------------- 실제 픽셀 대비 (WCAG 2.1, 4.5:1 이상)
// 글자 바로 바깥(글자 상자 기준 3px)의 실제 화면 픽셀을 배경으로 본다. 단추처럼 불투명한 바탕이 있으면 바탕 안쪽을 본다.
async function measureRealContrast(page, shotBuf, selectors) {
  return page.evaluate(async ({ pngBase64, sels }) => {
    const res = await fetch(`data:image/png;base64,${pngBase64}`);
    const bmp = await createImageBitmap(await res.blob());
    const cv = document.createElement('canvas');
    cv.width = bmp.width;
    cv.height = bmp.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    const sx = bmp.width / window.innerWidth;
    const sy = bmp.height / window.innerHeight;
    const lin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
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
    const range = document.createRange();
    const out = [];
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        if (!el.textContent.trim()) continue;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;
        const opacity = effectiveOpacity(el);
        if (opacity < 0.05) continue;
        const box = el.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) continue;
        const bgc = parseColor(style.backgroundColor);
        const solid = bgc.a >= 0.5;
        range.selectNodeContents(el);
        const tr = solid ? box : range.getBoundingClientRect();
        // 둥근 단추는 모서리 바깥을 재지 않도록 양 끝의 반지름 안쪽과 위아래 가운데를 본다
        const inset = Math.max(8, tr.height / 2);
        const pts = solid
          ? [
              [tr.left + inset, tr.top + tr.height * 0.5], [tr.right - inset, tr.top + tr.height * 0.5],
              [tr.left + tr.width * 0.5, tr.top + 4], [tr.left + tr.width * 0.5, tr.bottom - 4],
            ]
          : [
              [tr.left - 3, tr.top + tr.height * 0.5], [tr.right + 3, tr.top + tr.height * 0.5],
              [tr.left + tr.width * 0.25, tr.top - 3], [tr.left + tr.width * 0.75, tr.top - 3],
              [tr.left + tr.width * 0.25, tr.bottom + 3], [tr.left + tr.width * 0.75, tr.bottom + 3],
              [tr.left + tr.width * 0.5, tr.top - 3], [tr.left + tr.width * 0.5, tr.bottom + 3],
            ];
        // 배경 점마다 대비를 재서 가장 낮은 값을 쓴다 (가장 나쁜 경우).
        // 숨 글처럼 흐린 색에서 차오르는 글은 가장 흐린 순간의 색(--text-floor)으로 잰다.
        const floor = style.getPropertyValue('--text-floor').trim();
        const fg = parseColor(floor || style.color);
        const a = fg.a * opacity;
        let ratio = Infinity;
        for (const [x, y] of pts) {
          const px = Math.min(bmp.width - 1, Math.max(0, Math.round(x * sx)));
          const py = Math.min(bmp.height - 1, Math.max(0, Math.round(y * sy)));
          const d = ctx.getImageData(px, py, 1, 1).data;
          const l1 = lum(fg.r * a + d[0] * (1 - a), fg.g * a + d[1] * (1 - a), fg.b * a + d[2] * (1 - a));
          const l2 = lum(d[0], d[1], d[2]);
          ratio = Math.min(ratio, (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
        }
        out.push({ sel, text: el.textContent.trim().slice(0, 20), ratio: Math.round(ratio * 100) / 100 });
      }
    }
    return out;
  }, { pngBase64: shotBuf.toString('base64'), sels: selectors });
}

// 캡처와 글 상태(자리, 투명도, 글)를 같은 순간으로 맞춘다. 컴퓨터가 바쁘면 캡처와 재는 순간 사이에
// 안내 글이 바뀌며 흐려질 수 있어, 캡처 앞뒤의 글 상태가 같을 때의 캡처로 잰다. 끝내 못 맞추면 받은 캡처를 쓴다.
async function settledShot(page, selectors, fallbackShot) {
  const snap = () => page.evaluate((sels) => sels.flatMap((sel) => Array.from(document.querySelectorAll(sel)).map((el) => {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    const r = el.getBoundingClientRect();
    return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), o.toFixed(2), el.textContent].join(',');
  })).join('|'), selectors);
  for (let i = 0; i < 4; i++) {
    const before = await snap();
    const shot = await page.screenshot();
    if ((await snap()) === before) return shot;
    await page.waitForTimeout(250);
  }
  return fallbackShot;
}

async function contrastCheck(page, label, shot, selectors) {
  const rows = await measureRealContrast(page, await settledShot(page, selectors, shot), selectors);
  if (rows.length === 0) { fail(`[${label}] 대비를 잴 글이 없다`); return; }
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
    return { overflowX, overflowY, loadedFonts, imgs, covered, outside, text: document.body.innerText || '' };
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
    const badFirst = FIRST_SCREEN_FORBIDDEN.filter((w) => info.text.includes(w));
    expect(badFirst.length === 0, `[${label}] 첫 화면 전문어 0건`, `[${label}] 첫 화면 전문어 노출: ${badFirst.join(', ')}`);
  }
}

const dbg = (page, fn, arg) => page.evaluate(fn, arg);
const waitFor = (page, fn, arg, timeout = 8000) => page.waitForFunction(fn, arg ?? null, { timeout });
const waitLive = (page, timeout = 15000) => waitFor(page, () => {
  const d = window.__synkCalmDebug;
  if (!d || d.getLoadedTextures() !== 4 || !d.isDepthLoaded()) return false;
  return d.living.getRenderStatus().live.every((v) => v >= 1);
}, null, timeout);
const waitGuideSettled = (page) => waitFor(page, () => {
  const g = document.getElementById('guidePrimary');
  return g && g.textContent.trim() && !g.classList.contains('is-switching') && Number(getComputedStyle(g).opacity) > 0.98;
}, null, 6000).catch(() => {});

// 장면 이름표가 화면 가운데, 장면 줄 바로 위에 서는가 (고른 창을 따라 옮겨 다니지 않는다)
async function captionCenterCheck(page, label) {
  const c = await dbg(page, () => {
    const cap = document.getElementById('homeCaption').getBoundingClientRect();
    const row = document.getElementById('sceneRow').getBoundingClientRect();
    return {
      dx: Math.round((cap.left + cap.width / 2) - window.innerWidth / 2),
      capL: Math.round(cap.left), capR: Math.round(cap.right), capB: Math.round(cap.bottom),
      rowT: Math.round(row.top), vw: window.innerWidth,
    };
  });
  const ok = Math.abs(c.dx) <= 2 && c.capL >= 15 && c.capR <= c.vw - 15 && c.capB <= c.rowT;
  expect(ok, `[${label}] 장면 이름표가 화면 가운데, 장면 줄 위에 선다 (가운데 차이 ${c.dx}px)`, `[${label}] 이름표 자리 어긋남: ${JSON.stringify(c)}`);
  await tileGoCheck(page, label);
}

// 재생 표시: 고른 창 안에만 떠서 어디를 누르면 시작하는지 보인다. 다른 창의 표시는 숨는다.
async function tileGoCheck(page, label) {
  await page.waitForTimeout(450);
  const g = await dbg(page, () => Array.from(document.querySelectorAll('.scene-tile')).map((t) => {
    const go = t.querySelector('.tile-go');
    const tr = t.getBoundingClientRect();
    const r = go ? go.getBoundingClientRect() : null;
    return {
      focused: t.classList.contains('is-focused'),
      opacity: go ? Number(getComputedStyle(go).opacity) : -1,
      inside: Boolean(r) && r.left >= tr.left + 4 && r.bottom <= tr.bottom - 4 && r.right <= tr.right - 4 && r.top >= tr.top,
      text: go ? go.textContent.trim() : '',
      h: r ? Math.round(r.height) : 0,
    };
  }));
  const on = g.filter((x) => x.focused);
  const off = g.filter((x) => !x.focused);
  const ok = on.length === 1 && on[0].opacity >= 0.95 && on[0].inside && /^\d+분$/.test(on[0].text) && on[0].h >= 18 && off.every((x) => x.opacity <= 0.05);
  expect(ok, `[${label}] 고른 창 안에만 흰 재생 알약이 뜬다 (${on[0] ? on[0].text : '없음'})`, `[${label}] 재생 알약 이상: ${JSON.stringify(g)}`);
}

// 소리와 더보기가 위 오른쪽에 나란히 붙어 있는가 (보조 기능이 위아래로 흩어지지 않는다)
async function sideButtonsCheck(page, label) {
  const g = await dbg(page, () => {
    const s = document.getElementById('soundBtn').getBoundingClientRect();
    const m = document.getElementById('moreBtn').getBoundingClientRect();
    const bar = document.querySelector('.session-layer .titlebar').getBoundingClientRect();
    return { gap: Math.round(m.left - s.right), dy: Math.round(Math.abs(s.top - m.top)), inBar: s.top >= bar.top - 1 && s.bottom <= bar.bottom + 1, moreRight: Math.round(m.right), vw: window.innerWidth };
  });
  expect(g.gap >= 0 && g.gap <= 12 && g.dy <= 1 && g.inBar && g.moreRight >= g.vw - 40, `[${label}] 소리와 더보기가 위 오른쪽에 나란히 있다`, `[${label}] 보조 단추가 흩어져 있다: ${JSON.stringify(g)}`);
}

// 숨 글 차오름: 같은 숨 안에서 안내 글이 숨 길이에 맞춰 흐린 색에서 밝은 색으로 찬다
async function breathFillCheck(page, label, textId) {
  const read = () => dbg(page, (id) => {
    const s = window.__synkCalmDebug.getState();
    const n = document.getElementById(id);
    const sw = document.getElementById('guidePrimary').classList.contains('is-switching');
    return { ph: s.breath.phaseName, txt: n.textContent, fill: Number(n.style.getPropertyValue('--fill') || 1), sw };
  }, textId);
  let hit = null;
  for (let i = 0; i < 10 && !hit; i++) {
    const r1 = await read();
    await page.waitForTimeout(300);
    const r2 = await read();
    if (!r1.sw && !r2.sw && r1.ph === r2.ph && r1.txt === r2.txt && r2.fill > r1.fill + 0.03) hit = { from: r1.fill, to: r2.fill, ph: r1.ph };
  }
  const look = await dbg(page, (id) => {
    const cs = getComputedStyle(document.getElementById(id));
    return { clip: cs.webkitBackgroundClip || cs.backgroundClip, color: cs.color, img: cs.backgroundImage.slice(0, 15) };
  }, textId);
  expect(Boolean(hit) && /text/.test(look.clip) && look.color === 'rgba(0, 0, 0, 0)' && /gradient/.test(look.img),
    `[${label}] 안내 글이 숨 길이에 맞춰 차오른다 (${hit ? `${hit.ph} ${hit.from} → ${hit.to}` : '변화 없음'})`,
    `[${label}] 숨 글 차오름 실패: ${JSON.stringify({ hit, look })}`);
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

// ---------------------------------------------------------------- 1. 데스크톱 1440x900 전체 여정
async function desktopJourney(browser, appUrl, errors) {
  console.log('\n[1] 데스크톱 1440x900: 첫 로딩, 장면, 소리, 조작, 시트, 기록');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.addInitScript(LONGTASK_PROBE);

  const t0 = Date.now();
  await page.goto(appUrl, { waitUntil: 'load' });
  const loadMs = Date.now() - t0;
  await waitLive(page);
  const rs = await dbg(page, () => ({ rs: window.__synkCalmDebug.living.getRenderStatus(), lt: window.__lt || [], webgl: window.__synkCalmDebug.isWebGL() }));
  const maxLt = rs.lt.length ? Math.max(...rs.lt) : 0;
  const worldMs = Math.max(...rs.rs.worldMs.filter((v) => v !== null));
  expect(rs.webgl && rs.rs.worlds.every((s) => s === 'ready'), `WebGL2 장면 프로그램 4개 모두 준비 (가장 늦은 것 ${worldMs}ms, 병렬 번역 ${rs.rs.parallel ? '사용' : '없음'})`, `장면 프로그램 준비 실패: ${JSON.stringify(rs.rs)}`);
  expect(loadMs < 4000 && maxLt < 1500, `첫 로딩 ${loadMs}ms, 가장 긴 멈춤 ${maxLt}ms (1.5초 미만)`, `첫 로딩이 멈춘다: load ${loadMs}ms, longtask ${JSON.stringify(rs.lt)}`);

  await page.waitForTimeout(400);
  await layoutCheck(page, 'home-1440', { tappable: ['.scene-tile', '.home-titlebar .quiet-btn:not(.only-fine)', '#previewToggle'], firstScreen: true });
  const homeShot = await page.screenshot({ path: path.join(OUT, 'home-1440.png') });
  await contrastCheck(page, 'home-1440', homeShot, ['.home-question', '.caption-title', '.caption-feeling', '.brand-mark', '.home-titlebar .quiet-btn']);
  await captionCenterCheck(page, 'home-1440');

  // 미리듣기는 켜고 끄는 스위치로 보인다: 누르면 손잡이가 옮겨 가고, 다시 누르면 꺼진다
  const readSwitch = () => dbg(page, () => {
    const b = document.querySelector('#previewToggle');
    const knob = b.querySelector('.mini-switch span');
    return { role: b.getAttribute('role'), checked: b.getAttribute('aria-checked'), x: knob ? knob.getBoundingClientRect().x : null };
  });
  const sw0 = await readSwitch();
  await page.locator('#previewToggle').click();
  await page.waitForTimeout(700);
  const sw1 = await readSwitch();
  await page.locator('#previewToggle').click();
  await page.waitForTimeout(700);
  const sw2 = await readSwitch();
  expect(sw0.role === 'switch' && sw0.checked === 'false' && sw1.checked === 'true' && sw1.x - sw0.x >= 10 && sw2.checked === 'false' && Math.abs(sw2.x - sw0.x) < 1,
    `미리듣기는 켜고 끄는 스위치로 보인다 (손잡이 ${Math.round(sw1.x - sw0.x)}px 이동)`, `미리듣기 스위치 이상: ${JSON.stringify({ sw0, sw1, sw2 })}`);

  // 첫 화면 위쪽은 소리 켜기와 「더보기」 둘뿐이다. 회복 기록과 저장한 소리는 그 메뉴 안에서 연다
  const homeBar = await dbg(page, () => Array.from(document.querySelectorAll('.home-titlebar .titlebar-end > button'))
    .filter((b) => b.offsetParent !== null).map((b) => b.id));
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

  // 장면이 실제로 움직이는가 (프레임 수와 픽셀)
  const f1 = await dbg(page, () => window.__synkCalmDebug.getFrameCount());
  await page.waitForTimeout(700);
  const f2 = await dbg(page, () => window.__synkCalmDebug.getFrameCount());
  const homeShot2 = await page.screenshot();
  expect(f2 > f1 + 10 && Buffer.compare(homeShot, homeShot2) !== 0, `장면이 실시간으로 움직인다 (+${f2 - f1}프레임, 픽셀 변화)`, `장면 움직임 부족: ${f1} → ${f2}`);

  const tileInfo = await dbg(page, () => ({
    count: document.querySelectorAll('.scene-tile').length,
    text: Array.from(document.querySelectorAll('.scene-tile')).map((t) => t.textContent.trim()).join(''),
    imgs: document.querySelectorAll('.scene-tile img').length,
  }));
  expect(tileInfo.count === 4 && /^(\d+분){4}$/.test(tileInfo.text) && tileInfo.imgs === 0, '홈 장면 4개는 GPU가 그리고, 창 안 글은 재생 알약의 시간뿐이다 (DOM 이미지 0개)', `홈 장면 구조 이상: ${JSON.stringify(tileInfo)}`);

  // 장면 고르기: 마우스 올리기, 키보드
  const caption0 = await page.locator('#captionTitle').innerText();
  await page.locator('.scene-tile[data-idx="1"]').hover();
  await page.waitForTimeout(1300);
  const hov = await dbg(page, () => ({ f: window.__synkCalmDebug.getFocus(), w: window.__synkCalmDebug.getWorld() }));
  const caption1 = await page.locator('#captionTitle').innerText();
  expect(hov.f === 1 && hov.w.a === 1 && !hov.w.mixing && caption1 !== caption0, `마우스를 올리면 무대 장면과 이름이 바뀐다 (${caption0} → ${caption1})`, `장면 바꾸기 실패: ${JSON.stringify(hov)}`);
  const beamShot = await page.screenshot({ path: path.join(OUT, 'home-1440-beam.png') });
  // 빛줄기가 이름표와 질문 뒤를 지나도 글이 또렷한가
  await contrastCheck(page, 'home-1440-beam', beamShot, ['.home-question', '.caption-title', '.caption-feeling']);
  await captionCenterCheck(page, 'home-1440-beam');
  await page.mouse.move(720, 200);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('4');
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(1500);
  const kb = await dbg(page, () => ({ f: window.__synkCalmDebug.getFocus(), w: window.__synkCalmDebug.getWorld() }));
  expect(kb.f === 2 && kb.w.a === 2, '키보드 →, 4, ←로 장면을 고른다 (도중에 바꿔도 마지막 장면에 닿는다)', `키보드 장면 고르기 실패: ${JSON.stringify(kb)}`);

  // 바다 장면을 눌러 바로 시작
  await page.locator('.scene-tile[data-protocol-id="reset"]').click();
  await waitFor(page, () => {
    const d = window.__synkCalmDebug;
    const t = d.getTelemetry();
    return d.getView() === 'session' && d.getTransition() >= 0.99 && t.contextState === 'running' && t.rms > 0.0005;
  }, null, 8000).catch(() => {});
  const a = await dbg(page, () => {
    const d = window.__synkCalmDebug;
    const t = d.getTelemetry();
    const s = d.getState();
    return { view: d.getView(), status: s.status, id: s.protocolId, ctx: t.contextState, rms: t.rms, am: t.amHz, world: d.getWorld().a };
  });
  expect(a.view === 'session' && a.status === 'running' && a.id === 'reset' && a.world === 0, '장면을 누르면 회복실이 바로 시작한다 (과열 식히기, 밤바다)', `회복실 시작 실패: ${JSON.stringify(a)}`);
  expect(a.ctx === 'running' && a.rms > 0.0005 && a.am > 7, `소리가 실제로 나온다 (RMS ${a.rms.toFixed(4)}, 진폭 변조 ${a.am.toFixed(1)}Hz)`, `소리 출력 부족: ${JSON.stringify(a)}`);

  await page.mouse.move(700, 420);
  await waitGuideSettled(page);
  await layoutCheck(page, 'session-1440', { tappable: ['#backToHomeBtn', '#moreBtn', '#primaryActionBtn', '#stopBtn', '#soundBtn'], firstScreen: true });
  const sessShot = await page.screenshot({ path: path.join(OUT, 'session-1440-reset.png') });
  await contrastCheck(page, 'session-1440', sessShot, ['.guide-stage', '.guide-primary .breath-fill', '.guide-secondary .breath-fill', '#timerReadout', '#primaryActionBtn', '#stopBtn', '#backToHomeBtn', '#moreBtn', '.session-title', '#soundBtn']);
  await sideButtonsCheck(page, 'session-1440');
  await breathFillCheck(page, 'session-1440', 'guidePrimaryText');

  // 숨 쉬는 동안 멈춤은 옅은 회색 알약, 마치기는 글 단추. 멈추면 다시 시작만 흰 알약이 된다
  const readPlayer = () => dbg(page, () => {
    const alpha = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const v = m[1].split(',').map(Number); return v.length > 3 ? v[3] : 1; };
    const p = getComputedStyle(document.getElementById('primaryActionBtn'));
    const st = getComputedStyle(document.getElementById('stopBtn'));
    return { status: window.__synkCalmDebug.getState().status, primaryBg: alpha(p.backgroundColor), stopBg: alpha(st.backgroundColor) };
  });
  const runP = await readPlayer();
  await page.mouse.move(700, 430);
  await page.locator('#primaryActionBtn').click();
  await page.waitForTimeout(450);
  const pauseP = await readPlayer();
  await page.locator('#primaryActionBtn').click();
  await page.waitForTimeout(450);
  const resumeP = await readPlayer();
  expect(runP.status === 'running' && runP.primaryBg > 0.05 && runP.primaryBg <= 0.2 && runP.stopBg < 0.05 && pauseP.status === 'paused' && pauseP.primaryBg > 0.9 && pauseP.stopBg < 0.05 && resumeP.status === 'running' && resumeP.primaryBg <= 0.2,
    '숨 쉬는 동안 멈춤은 옅은 회색 알약, 마치기는 글 단추이고, 멈추면 다시 시작만 흰 알약이 된다', `아래 단추 상태 이상: ${JSON.stringify({ runP, pauseP, resumeP })}`);

  // 가만히 두면 조작이 숨고, 움직이면 돌아온다
  await page.waitForTimeout(4300);
  const hidden = await dbg(page, () => document.querySelector('.calm-app').classList.contains('is-ambient'));
  await waitGuideSettled(page);
  const stageGone = await dbg(page, () => Number(getComputedStyle(document.getElementById('journeyLabel')).opacity) < 0.05
    && Number(getComputedStyle(document.getElementById('guidePrimary')).opacity) > 0.9);
  expect(stageGone, '조작이 숨으면 작은 단계 이름도 물러나고, 가운데에는 숨 안내만 남는다', '조작이 숨어도 단계 이름이 남아 있다');
  await page.screenshot({ path: path.join(OUT, 'session-1440-ambient.png') });
  await page.mouse.move(640, 380);
  await page.waitForTimeout(150);
  const shown = await dbg(page, () => !document.querySelector('.calm-app').classList.contains('is-ambient'));
  expect(hidden && shown, '가만히 두면 3.5초 뒤 조작이 숨고, 마우스를 움직이면 돌아온다', `조작 자동 숨김 오류: hidden=${hidden}, shown=${shown}`);

  // 더보기 메뉴: 열기, 화살표 이동, Esc 닫기와 초점 되돌리기
  await page.locator('#moreBtn').click();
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
  await page.locator('#moreBtn').click();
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

  // 직접 호흡 맞추기: 누르는 동안 들숨, 떼면 날숨
  await page.locator('#touchBreathSwitch').click();
  await page.waitForTimeout(150);
  const touchOn = await page.locator('#touchBreathSwitch').getAttribute('aria-checked');
  if (await dbg(page, () => window.__synkCalmDebug.isMenuOpen())) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  const b0 = await dbg(page, () => window.__synkCalmDebug.getState().breath.breathValue);
  await page.mouse.move(300, 560);
  await page.mouse.down();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, 'session-1440-touch.png') });
  const bHeld = await dbg(page, () => window.__synkCalmDebug.getState().breath.breathValue);
  await page.mouse.up();
  await page.waitForTimeout(1200);
  const bRel = await dbg(page, () => window.__synkCalmDebug.getState().breath.breathValue);
  expect(touchOn === 'true' && bHeld > b0 + 0.18 && bRel < bHeld - 0.1, `직접 호흡: 누르면 들숨(${b0.toFixed(2)} → ${bHeld.toFixed(2)}), 떼면 날숨(→ ${bRel.toFixed(2)})`, `직접 호흡 오류: on=${touchOn}, ${b0} → ${bHeld} → ${bRel}`);
  // 사람처럼 마우스를 움직여 숨은 조작을 깨운 뒤 누른다(컴퓨터가 바쁘면 그사이 3.5초가 지나 조작이 숨는다)
  await page.mouse.move(700, 430);
  await page.waitForTimeout(150);
  await page.locator('#moreBtn').click();
  await page.waitForTimeout(200);
  await page.locator('#touchBreathSwitch').click();
  if (await dbg(page, () => window.__synkCalmDebug.isMenuOpen())) await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  // 사운드 공간 시트
  await page.mouse.move(700, 430);
  const soundOpener = page.locator('#soundBtn');
  await soundOpener.click();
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
  await page.locator('#moreBtn').click();
  await page.waitForTimeout(250);
  await page.locator('#moreMenu [data-open-sheet="science"]').click();
  await page.waitForTimeout(520);
  const sci = await page.locator('#scienceModal').innerText();
  expect(sci.includes('Balban') && sci.includes('SYNK SHIFT 사운드 연구'), '작동 원리와 논문 근거 시트에 출처가 보인다', `근거 시트 내용 누락: ${sci.slice(0, 100)}`);
  await page.screenshot({ path: path.join(OUT, 'session-1440-science.png') });
  await page.locator('#scienceModal [data-close-sheet]').click();
  await page.waitForTimeout(450);

  // 초점 모으기: 끝나면 3분 식히기
  await page.locator('#backToHomeBtn').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'home' && window.__synkCalmDebug.getTransition() <= 0.02, null, 5000).catch(() => {});
  await page.waitForTimeout(250);
  await page.locator('.scene-tile[data-protocol-id="focus"]').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'session' && window.__synkCalmDebug.getTransition() >= 0.99, null, 5000).catch(() => {});
  await page.mouse.move(700, 440);
  await page.locator('#moreBtn').click();
  await page.waitForTimeout(250);
  const coolVisible = await page.locator('#autoCooldownSwitch').isVisible();
  const nsdrHiddenHere = !(await page.locator('#nsdrSwitch').isVisible());
  await page.locator('#autoCooldownSwitch').click();
  await page.waitForTimeout(120);
  const coolOn = await page.locator('#autoCooldownSwitch').getAttribute('aria-checked');
  expect(coolVisible && nsdrHiddenHere && coolOn === 'true', '초점 모으기에서만 「끝나면 3분 뇌 식히기」가 보이고 켜진다', `식히기 스위치 오류: visible=${coolVisible}, nsdrHidden=${nsdrHiddenHere}, on=${coolOn}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  await waitGuideSettled(page);
  const focusShot = await page.screenshot({ path: path.join(OUT, 'session-1440-focus.png') });
  await contrastCheck(page, 'session-1440-focus', focusShot, ['.guide-stage', '.guide-primary .breath-fill', '.guide-secondary .breath-fill']);

  // 깊은 이완: 몸 이완 안내
  await page.locator('#backToHomeBtn').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'home' && window.__synkCalmDebug.getTransition() <= 0.02, null, 5000).catch(() => {});
  await page.waitForTimeout(250);
  await page.locator('.scene-tile[data-protocol-id="recover"]').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'session' && window.__synkCalmDebug.getTransition() >= 0.99, null, 5000).catch(() => {});
  await page.mouse.move(700, 440);
  await waitGuideSettled(page);
  const nsdrText = await page.locator('#guidePrimary').innerText();
  await page.locator('#moreBtn').click();
  await page.waitForTimeout(250);
  const nsdrVisible = await page.locator('#nsdrSwitch').isVisible();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  expect(nsdrVisible && nsdrText.includes('눈꺼풀에 들어간 힘'), '깊은 이완에서 몸 이완 안내가 나온다', `몸 이완 안내 없음: visible=${nsdrVisible}, text=${nsdrText}`);
  const recShot = await page.screenshot({ path: path.join(OUT, 'session-1440-recover.png') });
  await contrastCheck(page, 'session-1440-recover', recShot, ['.guide-stage', '.guide-primary .breath-fill', '.guide-secondary .breath-fill']);
  await breathFillCheck(page, 'session-1440-recover', 'guideSecondaryText');

  // 마치기 → 완료 점수 → 기록
  await dbg(page, () => {
    const st = window.__synkCalmDebug.storage;
    const now = new Date();
    const d1 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 2, 16, 0);
    const d2 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 22, 0);
    st.recordSession({ protocolId: 'reset', durationSec: 180, completedSec: 180, completed: true, endedAt: d1, rating: 5, dominantLayer: 'brown' });
    st.recordSession({ protocolId: 'focus', durationSec: 600, completedSec: 600, completed: true, endedAt: d2, rating: 4, dominantLayer: 'rain' });
  });
  await page.locator('#stopBtn').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'done', null, 4000).catch(() => {});
  await page.waitForTimeout(600);
  await page.locator('[data-rating="5"]').click();
  await page.waitForTimeout(300);
  const savedMsg = await page.locator('#doneSavedMsg').innerText();
  expect(savedMsg.includes('맑고 가벼움'), '완료 화면에서 고른 상태가 기록에 저장된다', `완료 점수 저장 문구 없음: ${savedMsg}`);
  await layoutCheck(page, 'done-1440', { tappable: ['.rating-btn', '#doneRestartBtn', '#doneHomeBtn'] });
  const doneShot = await page.screenshot({ path: path.join(OUT, 'done-1440.png') });
  await contrastCheck(page, 'done-1440', doneShot, ['#doneHeading', '#doneMeta', '#doneQuestion', '#doneSavedMsg', '#doneRestartBtn', '#doneHomeBtn']);
  const doneActs = await dbg(page, () => Array.from(document.querySelectorAll('.done-actions > button')).map((b) => `${b.id}:${b.className.split(' ')[0]}`));
  expect(doneActs.join(',') === 'doneHomeBtn:btn-ivory,doneRestartBtn:quiet-btn', '마친 화면의 할 일은 둘이다 (돌아가기가 흰 알약, 한 번 더는 글 단추)', `마친 화면 단추 이상: ${doneActs.join(',')}`);

  await page.locator('#doneHomeBtn').click();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'home', null, 4000).catch(() => {});
  await page.waitForTimeout(500);
  await page.locator('#homeMoreBtn').click();
  await page.waitForTimeout(350);
  await page.locator('#homeMenu [data-open-sheet="records"]').click();
  await page.waitForTimeout(560);
  const rec = await page.locator('#recordsDrawer').innerText();
  const bars = await page.locator('#recordsDrawer .bar-col').count();
  expect(bars === 7 && rec.includes('평균') && rec.includes('이번 주 회복 시간') && !rec.includes('연속'), '회복 기록에 7일 막대, 평균 안정감이 보이고 연속 기록 압박이 없다', `회복 기록 이상: bars=${bars}, ${rec.slice(0, 120)}`);
  // 1분이 안 되는 세션은 목록에서도 초로 적혀, 이번 주 합계와 어긋나지 않는다
  const firstRow = await page.locator('#recordsDrawer .history-row .history-sub').first().innerText();
  expect(/\/ \d+초$/.test(firstRow.trim()), `1분이 안 되는 세션은 기록 목록에서도 초로 적는다 (${firstRow.trim()})`, `기록 목록 길이 표기 이상: ${firstRow}`);
  await page.screenshot({ path: path.join(OUT, 'home-1440-records.png') });
  await ctx.close();
}

// ---------------------------------------------------------------- 2. 휴대폰 390x844
async function mobileJourney(browser, appUrl, errors) {
  console.log('\n[2] 휴대폰 390x844: 홈, 회복실, 아래 시트, 완료');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(appUrl, { waitUntil: 'load' });
  await waitLive(page);
  await page.waitForTimeout(400);
  await layoutCheck(page, 'home-390', { tappable: ['.scene-tile', '.home-titlebar .quiet-btn:not(.only-fine)'], firstScreen: true });
  const homeShot = await page.screenshot({ path: path.join(OUT, 'home-390.png') });
  await contrastCheck(page, 'home-390', homeShot, ['.home-question', '.caption-title', '.caption-feeling']);
  await captionCenterCheck(page, 'home-390');
  // 첫 화면 「더보기」는 휴대폰에서도 폭 전체가 아니라 오른쪽 작은 판으로 펼친다
  await page.locator('#homeMoreBtn').tap();
  await page.waitForTimeout(500);
  const homeMenu390 = await page.evaluate(() => { const m = document.getElementById('homeMenu'); const r = m.getBoundingClientRect(); return { open: !m.hidden && m.classList.contains('is-open'), w: Math.round(r.width), right: Math.round(innerWidth - r.right) }; });
  expect(homeMenu390.open && homeMenu390.w <= 240 && homeMenu390.right <= 16, `[home-390] 첫 화면 더보기는 오른쪽 작은 판으로 펼친다 (폭 ${homeMenu390.w}px)`, `[home-390] 첫 화면 더보기 판이 어긋났다: ${JSON.stringify(homeMenu390)}`);
  await page.locator('#homeMoreBtn').tap();
  await page.waitForTimeout(400);

  await page.locator('.scene-tile[data-protocol-id="recover"]').tap();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'session' && window.__synkCalmDebug.getTransition() >= 0.99, null, 6000).catch(() => {});
  await page.touchscreen.tap(195, 420);
  await waitGuideSettled(page);
  await layoutCheck(page, 'session-390', { tappable: ['#backToHomeBtn', '#moreBtn', '#primaryActionBtn', '#stopBtn', '#soundBtn'], firstScreen: true });
  const sessShot = await page.screenshot({ path: path.join(OUT, 'session-390.png') });
  await contrastCheck(page, 'session-390', sessShot, ['.guide-stage', '.guide-primary .breath-fill', '.guide-secondary .breath-fill', '#timerReadout', '#primaryActionBtn', '#stopBtn', '#backToHomeBtn', '#moreBtn', '#soundBtn']);
  await sideButtonsCheck(page, 'session-390');

  const geo = await dbg(page, () => {
    const g = document.querySelector('.guide').getBoundingClientRect();
    const p = document.getElementById('sessionDock').getBoundingClientRect();
    const t = document.querySelector('.session-layer .titlebar').getBoundingClientRect();
    const more = document.getElementById('moreBtn').getBoundingClientRect();
    return { gTop: g.top, gBottom: g.bottom, pTop: p.top, tBottom: t.bottom, moreRight: more.right, vw: window.innerWidth };
  });
  expect(geo.gBottom < geo.pTop - 8 && geo.gTop > geo.tBottom + 8, '휴대폰 회복실: 안내 글과 위아래 조작이 겹치지 않는다', `휴대폰 회복실 겹침: ${JSON.stringify(geo)}`);
  expect(geo.moreRight > geo.vw - 40, '휴대폰 회복실: 더보기는 오른쪽 끝에 있다', `더보기 자리 이상: right=${geo.moreRight}`);

  await page.touchscreen.tap(195, 420);
  await page.waitForTimeout(300);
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
  watchErrors(dpage, errors);
  await dpage.goto(`${appUrl}?view=done&mode=sleep`, { waitUntil: 'load' });
  await waitLive(dpage);
  await dpage.waitForTimeout(700);
  await layoutCheck(dpage, 'done-390', { tappable: ['.rating-btn', '#doneRestartBtn', '#doneHomeBtn'] });
  const doneShot = await dpage.screenshot({ path: path.join(OUT, 'done-390.png') });
  await contrastCheck(dpage, 'done-390', doneShot, ['#doneHeading', '#doneMeta', '#doneQuestion', '.rating-btn', '#doneRestartBtn', '#doneHomeBtn']);
  await dctx.close();
}

// ---------------------------------------------------------------- 3. 낮은 가로 화면 844x390
async function landscapeCheck(browser, appUrl, errors) {
  console.log('\n[3] 낮은 가로 화면 844x390');
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(appUrl, { waitUntil: 'load' });
  await waitLive(page);
  await page.waitForTimeout(400);
  await layoutCheck(page, 'home-844x390', { tappable: ['.scene-tile', '.home-titlebar .quiet-btn:not(.only-fine)'], firstScreen: true });
  const hg = await dbg(page, () => {
    const q = document.querySelector('.home-question').getBoundingClientRect();
    const c = document.getElementById('homeCaption').getBoundingClientRect();
    const row = document.getElementById('sceneRow').getBoundingClientRect();
    return { qBottom: q.bottom, cTop: c.top, cBottom: c.bottom, rowTop: row.top };
  });
  expect(hg.qBottom < hg.cTop - 6 && hg.cBottom <= hg.rowTop + 1, '낮은 가로 홈: 질문, 장면 이름, 장면 줄이 겹치지 않는다', `낮은 가로 홈 겹침: ${JSON.stringify(hg)}`);
  const homeShot = await page.screenshot({ path: path.join(OUT, 'home-844x390.png') });
  await contrastCheck(page, 'home-844x390', homeShot, ['.home-question', '.caption-title', '.caption-feeling']);
  await captionCenterCheck(page, 'home-844x390');

  await page.locator('.scene-tile[data-protocol-id="focus"]').tap();
  await waitFor(page, () => window.__synkCalmDebug.getView() === 'session' && window.__synkCalmDebug.getTransition() >= 0.99, null, 6000).catch(() => {});
  await page.touchscreen.tap(422, 200);
  await waitGuideSettled(page);
  await layoutCheck(page, 'session-844x390', { tappable: ['#backToHomeBtn', '#moreBtn', '#primaryActionBtn', '#stopBtn', '#soundBtn'] });
  const sg = await dbg(page, () => {
    const g = document.querySelector('.guide').getBoundingClientRect();
    const p = document.getElementById('sessionDock').getBoundingClientRect();
    const t = document.querySelector('.session-layer .titlebar').getBoundingClientRect();
    return { gTop: g.top, gBottom: g.bottom, pTop: p.top, tBottom: t.bottom };
  });
  expect(sg.gBottom <= sg.pTop && sg.gTop >= sg.tBottom, '낮은 가로 회복실: 안내 글과 조작이 겹치지 않는다', `낮은 가로 회복실 겹침: ${JSON.stringify(sg)}`);
  const sessShot = await page.screenshot({ path: path.join(OUT, 'session-844x390.png') });
  await contrastCheck(page, 'session-844x390', sessShot, ['.guide-stage', '.guide-primary .breath-fill', '#primaryActionBtn', '#stopBtn']);
  await ctx.close();
}

// ---------------------------------------------------------------- 4. 줄인 움직임 설정
async function reducedMotionCheck(browser, appUrl, errors) {
  console.log('\n[4] 줄인 움직임 설정');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  watchErrors(page, errors);
  await page.goto(appUrl, { waitUntil: 'load' });
  await waitLive(page);
  const motion = await dbg(page, () => window.__synkCalmDebug.living.getMotion());
  expect(motion <= 0.3, `줄인 움직임 설정이면 장면 움직임을 ${Math.round(motion * 100)}%로 줄인다`, `줄인 움직임 미반영: motion=${motion}`);
  await ctx.close();
}

화면시험({ 분: 8 }, async () => {
  staticChecks();
  const server = await startServer();
  const appUrl = `http://127.0.0.1:${server.address().port}/experiences/synk-calm/index.html`;
  const browser = await launchBrowser();
  const errors = { console: [], page: [] };
  try {
    await desktopJourney(browser, appUrl, errors);
    await mobileJourney(browser, appUrl, errors);
    await landscapeCheck(browser, appUrl, errors);
    await reducedMotionCheck(browser, appUrl, errors);

    console.log('\n[5] 오류');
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
