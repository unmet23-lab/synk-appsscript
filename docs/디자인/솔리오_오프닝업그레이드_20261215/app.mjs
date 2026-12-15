// 솔리오 오프닝 업그레이드 비교 시안(2026-12-15).
// 실제 앱의 검정 구(desktop/renderer/orb-stage.mjs createOrbStage)를 그대로 띄우고, 그 위 투명 캔버스(fx)에 SYNK 점, 블레이드 패싯, 모핑을 겹쳐 그린다.
// 로고는 12-09 정본 SVG(synk-symbol-white.svg, synk-wordmark-white.svg)의 <path d>를 실행 중에 읽어 쓴다.
//
// 시간: 구의 모든 움직임(자세 옮김, 눈꺼풀, 바탕색)은 performance.now와 requestAnimationFrame으로 잰다.
// 이 시안은 두 함수를 「시안 시계」로 바꿔 끼워, 0.4배 속도와 ?at=<ms> 정지 프레임에서도 실제 구가 같은 자리에 서게 한다.
// 시안 시계는 이 파일의 화면 고리만 앞으로 민다. 이 파일은 진짜 rAF(realRAF)와 진짜 시계(realNow)를 따로 쥔다.

import { createOrbStage, HOME_R, easeIO, easeOut, clamp, lerp, smooth } from '/desktop/renderer/orb-stage.mjs';

/* ── 0. 시안 시계 ── */
const realRAF = window.requestAnimationFrame.bind(window);
const realCAF = window.cancelAnimationFrame.bind(window);
let vnow = 0;
Object.defineProperty(window.performance, 'now', { configurable: true, value: () => vnow });
/* 구 모듈(orb-stage.mjs)이 거는 장면만 시안 시계의 줄에 세운다. 다른 코드(브라우저 도구, 자동 캡처의 기다림)의 장면은 진짜 rAF로 보낸다.
   시안 시계의 번호는 음수라 진짜 rAF 번호와 겹치지 않는다 */
const orbFrames = new Map();
let orbFrameId = 0;
const fromOrb = () => /orb-stage\.mjs/.test(new Error().stack || '');
window.requestAnimationFrame = cb => { if (!fromOrb()) return realRAF(cb); const id = --orbFrameId; orbFrames.set(id, cb); return id; };
window.cancelAnimationFrame = id => { if (id < 0) orbFrames.delete(id); else realCAF(id); };
/* 구가 걸어 둔 장면을 지금 시안 시각으로 그린다 */
function flushOrb() {
  if (!orbFrames.size) return;
  const list = [...orbFrames.values()];
  orbFrames.clear();
  for (const cb of list) { try { cb(vnow); } catch (err) { console.error(err); } }
}
/* ?at 정지 프레임을 밟는 동안에는 중간 장면의 화소를 그리지 않는다(구의 상태와 약속은 장마다 그대로 밟고, 마지막 장만 그린다) */
let skipPaint = false;
for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
  if (!C?.prototype?.drawArrays) continue;
  const draw = C.prototype.drawArrays;
  C.prototype.drawArrays = function (...args) { if (skipPaint) return; return draw.apply(this, args); };
}
function withClock(t, fn) { const keep = vnow; vnow = t; try { fn(); } finally { vnow = keep; } }

/* ── 1. 주소와 상태 ── */
const Q = new URLSearchParams(location.search);
const pick = (v, list, d) => (list.includes(v) ? v : d);
const MODES = ['current', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
/* 도크와 단축키 1~5의 차례. 나머지(a, b, c, e, f, g)는 주소(?mode=)로만 연다 */
const DOCK_MODES = ['current', 'd', 'h', 'i', 'j'];
const SPANS = ['full', 'sig', 'quick'];
const ST = {
  mode: pick(Q.get('mode'), MODES, 'h'),
  span: pick(Q.get('span'), SPANS, 'sig'),
  theme: pick(Q.get('theme'), ['dark', 'light'], 'dark'),
  speed: 1,
  sound: true,
  info: false,
};
const AT = Q.has('at') && Q.get('at') !== '' && Number.isFinite(Number(Q.get('at'))) ? Math.max(0, Number(Q.get('at'))) : null;
window.__SOLIO_OPENING_READY = false;

/* ── 2. 곡선과 작은 셈 ── */
const easeOutExpo = t => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const easeInCubic = t => t * t * t;
const k01 = (t, a, d) => (d <= 0 ? (t >= a ? 1 : 0) : clamp((t - a) / d, 0, 1));
const rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(a, 0, 1).toFixed(3)})`;

const BG = { dark: [0, 0, 0], light: [244, 245, 247] };
const PAPER = [243, 241, 236], WHITE = [255, 255, 255], DOT_WHITE = [250, 250, 252], OBSIDIAN = [13, 14, 18];
const BG_MS = 450; // orb-stage.mjs의 바탕색 전환 시간

/* ── 3. DOM ── */
const $ = s => document.querySelector(s);
const root = document.documentElement;
const stageEl = $('#stage');
const fx = $('#fx');
const fxc = fx.getContext('2d');
const todayEl = $('#today');
const glowEl = $('.stage-glow');
const hereOrb = $('#here-orb');
const goBtn = $('#go');
const dock = $('#dock');
const infoEl = $('#info');
const revealEls = [...document.querySelectorAll('[data-r]')];
/* E · G의 건축적 개방: 1px 구분선을 가진 칸(위에서 아래 차례)과 헤드라인 두 줄 */
const lineEls = [...document.querySelectorAll('.td-rhead, .td-groups li, .td-spots')];
const depthEls = [todayEl, $('.here'), $('.more-btn')];
const sayEl = $('.td-say'), sayLines = [$('.td-say .l1'), $('.td-say .l2')];

/* ── 4. 12-09 정본 로고 ── */
const LOGO_DIR = '/docs/디자인/브랜드로고_정본_20261209/svg/';
/* 퓨어 컷 워드마크(synk-wordmark-white.svg)의 원문. 읽기에 실패했을 때만 쓴다 */
const WORDMARK_FALLBACK = 'M40.02702713012695 89.60623931884766Q27.984172821044922 89.60623931884766 19.036333084106445 86.29333877563477Q10.088493347167969 82.98043823242188 5.117048382759094 76.20695495605469Q0.14560341835021973 69.4334716796875 0.0 59.085716247558594H22.50202751159668Q22.798364639282227 63.22006607055664 24.94043731689453 66.04895973205566Q27.082509994506836 68.87785339355469 30.84680461883545 70.31222534179688Q34.61109924316406 71.74659729003906 39.70512771606445 71.74659729003906Q44.24474334716797 71.74659729003906 47.44825553894043 70.64037322998047Q50.65176773071289 69.53414916992188 52.349313735961914 67.5595932006836Q54.04685974121094 65.58503723144531 54.04685974121094 62.995262145996094Q54.04685974121094 60.628135681152344 52.46426582336426 58.94184112548828Q50.88167190551758 57.25554656982422 47.56316375732422 55.950090408325195Q44.24465560913086 54.64463424682617 38.98454666137695 53.6016731262207L29.077524185180664 51.53920364379883Q16.7204647064209 49.00328063964844 9.59414291381836 43.13100242614746Q2.4678211212158203 37.258724212646484 2.4678211212158203 27.229778289794922Q2.4678211212158203 19.068817138671875 7.288532733917236 12.950435638427734Q12.109244346618652 6.832054138183594 20.558907985687256 3.416027069091797Q29.00857162475586 0.0 39.955467224121094 0.0Q51.13739776611328 0.0 59.33670425415039 3.460559844970703Q67.5360107421875 6.921119689941406 72.04631805419922 13.14029312133789Q76.55662536621094 19.359466552734375 76.65113830566406 27.595458984375H54.036685943603516Q53.63561248779297 22.971298217773438 50.088504791259766 20.406097412109375Q46.54139709472656 17.840896606445312 39.8941650390625 17.840896606445312Q35.566585540771484 17.840896606445312 32.66451835632324 18.854541778564453Q29.762451171875 19.868186950683594 28.32420063018799 21.67282485961914Q26.885950088500977 23.477462768554688 26.885950088500977 25.776622772216797Q26.885950088500977 28.23983383178711 28.48641300201416 29.998783111572266Q30.086875915527344 31.757732391357422 33.163957595825195 32.970611572265625Q36.24103927612305 34.18349075317383 40.55848693847656 35.07176971435547L48.63636016845703 36.745182037353516Q55.82791519165039 38.174888610839844 61.306474685668945 40.5444450378418Q66.7850341796875 42.91400146484375 70.49569702148438 46.17534637451172Q74.20635986328125 49.43669128417969 76.06742095947266 53.65075492858887Q77.92848205566406 57.86481857299805 77.92848205566406 63.03275680541992Q77.92848205566406 71.39295196533203 73.39517211914062 77.35194396972656Q68.86186218261719 83.3109359741211 60.393049240112305 86.45858764648438Q51.92423629760742 89.60623931884766 40.02702713012695 89.60623931884766ZM78.14198303222656 1.171875H104.49656677246094L124.28495788574219 37.52329635620117H125.1126708984375L144.98793029785156 1.171875H171.25564575195312L136.44546508789062 59.68616485595703V88.4765625H113.03903198242188V59.68616485595703ZM259.09014892578125 1.171875V88.4765625H239.24505615234375L202.10548400878906 39.01935958862305H201.40550231933594V88.4765625H177.89178466796875V1.171875H198.1251983642578L234.78958129882812 50.54938507080078H235.576416015625V1.171875ZM275.0611877441406 88.4765625V1.171875H295.3913269042969V88.4765625ZM302.50390625 62.12740707397461V36.232513427734375L332.1125183105469 1.171875H359.826171875L326.41107177734375 40.153114318847656L360.469970703125 88.4765625H332.2759704589844L309.06439208984375 54.525211334228516L302.50390625 62.12740707397461Z';
const LOGO = { symbol: null, wordmark: null, source: { symbol: '', wordmark: '' } };

async function fetchPathD(file) {
  const res = await fetch(LOGO_DIR + file, { cache: 'no-store' });
  if (!res.ok) throw new Error(file + ' ' + res.status);
  const doc = new DOMParser().parseFromString(await res.text(), 'image/svg+xml');
  const ds = [...doc.querySelectorAll('path')].map(p => p.getAttribute('d')).filter(Boolean);
  if (!ds.length) throw new Error(file + ' 경로 없음');
  return ds.join(' ');
}
/* 경로의 실제 외곽(곡선 포함)을 브라우저가 잰다 */
function pathBox(d) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '1'); svg.setAttribute('height', '1');
  svg.style.cssText = 'position:absolute;left:-9999px;top:-9999px;visibility:hidden';
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d); svg.append(p); document.body.append(svg);
  const b = p.getBBox(); svg.remove();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}
const makeLogo = d => ({ d, path: new Path2D(d), box: pathBox(d) });
/* 워드마크를 S, Y, N, K 네 묶음으로 나눈다. 경로 값은 그대로 두고 묶기만 한다.
   K는 세로획과 꺾쇠가 따로 떨어진 두 경로이고 그 틈(7.1)이 Y와 N 사이(6.6)보다 넓어서, 틈의 크기가 아니라 글자마다 시작하는 x 자리로 묶는다 */
const LETTER_X = [0, 78.14, 177.89, 275.06].map(x => x / 360.47);
function splitLetters(d) {
  const whole = pathBox(d), groups = LETTER_X.map(() => []);
  for (const sub of d.split(/(?=M)/).map(q => q.trim()).filter(Boolean)) {
    const x = (pathBox(sub).x - whole.x) / whole.w;
    let gi = 0; LETTER_X.forEach((lx, i) => { if (x >= lx - 0.02) gi = i; });
    groups[gi].push(sub);
  }
  return groups.every(g => g.length) ? groups.map(g => makeLogo(g.join(' '))) : [makeLogo(d)];
}
async function loadLogos() {
  const [sym, wm] = await Promise.allSettled([fetchPathD('synk-symbol-white.svg'), fetchPathD('synk-wordmark-white.svg')]);
  const wmD = wm.status === 'fulfilled' ? wm.value : WORDMARK_FALLBACK;
  LOGO.source.wordmark = wm.status === 'fulfilled' ? '정본 SVG를 읽음' : '읽기 실패, 내장 원문 d 사용';
  LOGO.wordmark = makeLogo(wmD);
  LOGO.letters = splitLetters(wmD);
  if (sym.status === 'fulfilled') { LOGO.symbol = makeLogo(sym.value); LOGO.source.symbol = '정본 SVG를 읽음'; }
  else {
    // 심볼을 읽지 못하면 다른 도형을 지어내지 않고, 같은 정본 워드마크의 첫 글자 S 경로를 심볼 자리에 쓴다
    LOGO.symbol = makeLogo(wmD.split(/(?=M)/)[0].trim());
    LOGO.source.symbol = '읽기 실패, 정본 워드마크의 S 경로로 대신함';
  }
}

/* ── 5. 현재 판의 점 synk(desktop/renderer/orb-signature.mjs 원문을 그대로 옮김) ── */
const SIG_GLYPHS = ['M35.8 57.9 25.9 58.5Q25.5 56.6 23.8 55.3Q22.1 53.9 19.3 53.9Q16.7 53.9 15.0 55.0Q13.3 56.0 13.3 57.8Q13.3 59.2 14.4 60.2Q15.5 61.2 18.2 61.8L25.4 63.2Q31.1 64.3 33.9 66.9Q36.7 69.5 36.7 73.8Q36.7 77.7 34.5 80.6Q32.2 83.5 28.3 85.1Q24.4 86.8 19.3 86.8Q11.5 86.8 6.8 83.5Q2.2 80.2 1.4 74.6L12.1 74.1Q12.6 76.5 14.5 77.7Q16.3 78.9 19.3 78.9Q22.1 78.9 23.9 77.8Q25.7 76.7 25.7 75.0Q25.7 72.0 20.6 71.0L13.8 69.6Q8.1 68.5 5.3 65.6Q2.5 62.8 2.5 58.4Q2.5 54.6 4.5 51.9Q6.6 49.2 10.4 47.7Q14.1 46.2 19.1 46.2Q26.6 46.2 30.8 49.3Q35.1 52.5 35.8 57.9Z M44.0 100.7Q41.9 100.7 40.1 100.4Q38.3 100.1 37.1 99.6L39.6 91.5L39.9 91.6Q42.7 92.4 44.6 91.9Q46.6 91.5 47.6 88.8L48.2 87.1L34.1 46.7H45.6L53.7 75.6H54.1L62.3 46.7H73.8L58.6 90.3Q57.5 93.4 55.6 95.8Q53.7 98.1 50.9 99.4Q48.0 100.7 44.0 100.7Z M84.0 63.3V86.0H73.1V46.7H83.8V53.7H84.2Q85.5 50.2 88.4 48.2Q91.4 46.2 95.7 46.2Q99.8 46.2 102.9 48.0Q105.9 49.8 107.6 53.1Q109.3 56.4 109.3 61.0V86.0H98.4V62.9Q98.4 59.4 96.6 57.3Q94.7 55.2 91.4 55.2Q89.2 55.2 87.6 56.2Q85.9 57.2 84.9 59.0Q84.0 60.8 84.0 63.3Z', 'M117.3046875 86.0V33.6171875H126.55078125V62.48046875H127.21875L141.31640625 46.6953125H152.14453125L136.91339111328125 63.68389129638672L153.0234375 86.0H141.94921875L129.9180908203125 69.20931243896484L126.55078125 72.82667541503906V86.0Z'];
const SIG_LETTERS = [...SIG_GLYPHS[0].split(/(?=M)/).map(d => d.trim()).filter(Boolean), SIG_GLYPHS[1]].map((d, i) => [d, [1.4, 34.1, 73.1, 117.3][i], [36.7, 73.8, 109.3, 153.03][i], [1, 1, 2, 0][i]]);
const SIG_BASE = 86, SIG_XH = 39.3, SIG_ASC = 52.4, SIG_DESC = 14.7, SIG_FADE = 320, SIG_STEP = 66;
const SIG_TIMING = { full: { tune: 460, hold: 400 }, quick: { tune: 320, hold: 240 } };
const SIG_SEED = 10; // 원문은 seed 1에서 시작해 재생마다 (seed * 7 + 3) % 97, 첫 재생이 10이다
let sigG = null;
function sigBuild(W) {
  const want = clamp(W * 0.21, 184, 330);
  const c = document.createElement('canvas').getContext('2d');
  const unit = SIG_XH / (want < 230 ? 11 : 14), up = Math.ceil(SIG_ASC / unit - 0.2), rows = up + Math.ceil(SIG_DESC / unit - 0.2);
  const spans = SIG_LETTERS.map(l => Math.ceil((l[2] - l[1]) / unit - 0.15)), cols = spans.reduce((a, b) => a + b, 0) + SIG_LETTERS.reduce((a, l) => a + l[3], 0);
  const pitch = want / cols, dotR = pitch * 0.37, cw = Math.ceil(want + pitch * 16), ch = Math.ceil((rows + 10) * pitch);
  const at = [1 / 6, 0.5, 5 / 6], cells = [];
  let col0 = 0;
  SIG_LETTERS.forEach(([d, x0, , gap], li) => {
    const p = new Path2D(d);
    for (let row = 0; row < rows; row++) for (let col = 0; col < spans[li]; col++) {
      let n = 0;
      for (const sy of at) for (const sx of at) if (c.isPointInPath(p, x0 + (col + sx) * unit, SIG_BASE + (row - up + sy) * unit)) n++;
      if (n >= 5) cells.push([col0 + col, row]);
    }
    col0 += spans[li] + gap;
  });
  const top = Math.min(...cells.map(q => q[1])), bot = Math.max(...cells.map(q => q[1]));
  const gx = (cw - cols * pitch) / 2, gy = (ch - (bot - top + 1) * pitch) / 2 - top * pitch;
  const dots = cells.sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([col, row], i) => ({ x: gx + (col + 0.5) * pitch, y: gy + (row + 0.5) * pitch, row, i }));
  sigG = { dots, pitch, dotR, gx, gy, gc: cols, gr: rows, cw, ch };
}
/* 원문 paint(ms, alpha). 맞춰지는 동안에는 몇 줄씩 묶여 옆으로 밀리고(66ms마다 바뀌는 15fps), 점이 듬성듬성 빠지고, 낟알이 떠돈다 */
function sigPaint(ctx, ox, oy, ms, alpha, tuneMs) {
  const g = sigG;
  const tune = tuneMs ? clamp(ms / tuneMs, 0, 1) : 1, on = tune >= 1, no = Math.floor(ms / SIG_STEP) + SIG_SEED;
  const amp = on ? 0 : 6 * Math.pow(1 - tune, 1.7), keep = on ? 1 : 0.38 + 0.62 * tune * tune, band = 2 + Math.floor(rnd(no, 5.3) * 3);
  const a = (on ? 1 : 0.55 + 0.4 * tune) * alpha;
  ctx.save(); ctx.translate(ox, oy);
  ctx.fillStyle = '#F3F1EC'; ctx.globalAlpha = a; ctx.beginPath();
  for (const d of g.dots) {
    if (!on && rnd(d.i * 0.731, no) > keep) continue;
    const gg = Math.floor(d.row / band), dx = on ? 0 : Math.round((rnd(gg * 3.1, no * 7.3) - 0.5) * 2 * amp * (rnd(gg, no * 1.9) > 0.35 ? 1 : 0.15)) * g.pitch;
    ctx.moveTo(d.x + dx + g.dotR, d.y); ctx.arc(d.x + dx, d.y, g.dotR, 0, 6.2832);
  }
  ctx.fill();
  if (!on) {
    ctx.globalAlpha = a * 0.5; ctx.beginPath();
    for (let i = 0, n = Math.round(36 * (1 - tune)); i < n; i++) {
      const x = g.gx + (Math.floor(rnd(i, no * 3.3) * (g.gc + 14)) - 7 + 0.5) * g.pitch, y = g.gy + (Math.floor(rnd(i * 1.7, no * 5.1) * (g.gr + 6)) - 3 + 0.5) * g.pitch;
      ctx.moveTo(x + g.dotR, y); ctx.arc(x, y, g.dotR, 0, 6.2832);
    }
    ctx.fill();
  }
  ctx.restore();
}

/* ── 6. 화면 치수: 구 자리, 주 단추, 점 매트릭스, 블레이드 잠금 ── */
let W = 1440, H = 900, fxDpr = 1;
const homeC = { x: 40, y: 40 }, btnC = { x: 200, y: 500 };
let dotG = null, bladeG = null;
/* H · I · J가 쓰는 로고 잠금의 크기. H는 구 안에 들어가고, I는 1.22배다 */
let geoH = null, geoI = null, heroR = 189;

function measure() {
  clearDepth(); todayEl.style.transform = '';
  const s = stageEl.getBoundingClientRect();
  W = Math.max(1, s.width); H = Math.max(1, s.height);
  const o = hereOrb.getBoundingClientRect();
  homeC.x = o.left - s.left + o.width / 2; homeC.y = o.top - s.top + o.height / 2;
  const b = goBtn.getBoundingClientRect();
  btnC.x = b.left - s.left + b.width / 2; btnC.y = b.top - s.top + b.height / 2;
  const t = todayEl.getBoundingClientRect();
  todayEl.style.setProperty('--open-x', (homeC.x - (t.left - s.left)) + 'px');
  todayEl.style.setProperty('--open-y', (homeC.y - (t.top - s.top)) + 'px');
  fxDpr = Math.min(window.devicePixelRatio || 1, 3);
  const cw = Math.round(W * fxDpr), ch = Math.round(H * fxDpr);
  if (fx.width !== cw || fx.height !== ch) { fx.width = cw; fx.height = ch; }
  sigBuild(W);
  dotG = buildDots();
  bladeG = buildBlade();
  heroR = Math.min(H * 0.21, W * 0.26);
  geoH = buildBlade(heroR * 1.62, QUICK_R);
  geoI = buildBlade(Math.min(bladeG.lockBox.w * 1.22, W - 48));
  sizeLitBuffer();
}

/* 안 A · C: 퓨어 컷 SYNK를 고른 간격의 원형 점 200~260개로 뜬다. 워드마크를 4배로 그려 화소로 안팎을 가린다 */
function buildDots() {
  const L = LOGO.wordmark, b = L.box, R = 4;
  const rw = Math.ceil(b.w * R) + 4, rh = Math.ceil(b.h * R) + 4;
  const cv = document.createElement('canvas'); cv.width = rw; cv.height = rh;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.setTransform(R, 0, 0, R, (-b.x) * R + 2, (-b.y) * R + 2); c.fillStyle = '#fff'; c.fill(L.path);
  const px = c.getImageData(0, 0, rw, rh).data;
  const inside = (x, y) => { const ix = Math.round((x - b.x) * R + 2), iy = Math.round((y - b.y) * R + 2); return ix >= 0 && iy >= 0 && ix < rw && iy < rh && px[(iy * rw + ix) * 4 + 3] > 127; };
  const at = [1 / 6, 0.5, 5 / 6];
  const sample = u => {
    const cols = Math.ceil(b.w / u), rows = Math.ceil(b.h / u), ox = b.x + (b.w - cols * u) / 2, oy = b.y + (b.h - rows * u) / 2, cells = [];
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      let n = 0;
      for (const sy of at) for (const sx of at) if (inside(ox + (col + sx) * u, oy + (row + sy) * u)) n++;
      if (n >= 5) cells.push({ col, row, x: ox + (col + 0.5) * u, y: oy + (row + 0.5) * u });
    }
    return cells;
  };
  let best = null;
  for (let u = 2.6; u <= 10; u += 0.05) {
    const cells = sample(u), score = Math.abs(cells.length - 232);
    if (!best || score < best.score) best = { u, cells, score };
    if (cells.length < 190) break;
  }
  /* 획 끝에 홀로 튀어나온 점만 한 번 걷는다(8방향 이웃 1개 이하 또는 상하좌우 이웃 0개). 점 수가 190~260개를 벗어나면 그대로 둔다 */
  const taken = new Set(best.cells.map(q => q.col + ',' + q.row)), has = (q, dx, dy) => (taken.has((q.col + dx) + ',' + (q.row + dy)) ? 1 : 0);
  const pruned = best.cells.filter(q => {
    const n4 = has(q, 1, 0) + has(q, -1, 0) + has(q, 0, 1) + has(q, 0, -1);
    return n4 > 0 && n4 + has(q, 1, 1) + has(q, 1, -1) + has(q, -1, 1) + has(q, -1, -1) > 1;
  });
  const cells = pruned.length >= 190 && pruned.length <= 260 ? pruned : best.cells;
  const targetW = clamp(W * 0.3, 210, 440), s = targetW / b.w, cx = W / 2, cy = H / 2;
  const dots = cells.map((q, i) => ({ i, row: q.row, col: q.col, x: cx + (q.x - (b.x + b.w / 2)) * s, y: cy + (q.y - (b.y + b.h / 2)) * s }));
  const minX = Math.min(...dots.map(d => d.x)), maxX = Math.max(...dots.map(d => d.x));
  const rows = Math.max(1, ...dots.map(d => d.row));
  for (const d of dots) { d.xn = (d.x - minX) / Math.max(1, maxX - minX); d.lag = d.xn * 0.84 + (d.row / rows) * 0.1 + rnd(d.i, 9.7) * 0.06; }
  return { dots, pitch: best.u * s, dotR: best.u * s * 0.36, minX, maxX, count: dots.length };
}

/* 안 B · D: 법인 마스터 잠금(synk-master)의 비례로 심볼(왼쪽)과 워드마크(오른쪽)를 놓는다.
   워드마크 높이를 1로 볼 때 심볼 높이 1.181, 사이 0.379, 세로 가운데가 같다 */
const TH = 41 * Math.PI / 180;
const NX = Math.sin(TH), NY = Math.cos(TH);   // 슬릿 선의 법선(오른쪽 아래)
const UX = Math.cos(TH), UY = -Math.sin(TH);  // 슬릿 선의 방향(오른쪽 위로 41도)
function buildBlade(width, quickH) {
  const sb = LOGO.symbol.box, wb = LOGO.wordmark.box;
  const SYM_H = 1.181, GAP = 0.379;
  const unitW = (sb.w / sb.h) * SYM_H + GAP + wb.w / wb.h;
  const LW = width || clamp(W * 0.36, 230, 520), hW = LW / unitW;
  const symS = (hW * SYM_H) / sb.h, symW = sb.w * symS, wmS = hW / wb.h;
  const left = W / 2 - LW / 2, cy = H / 2;
  const sym = { x: left + symW / 2, y: cy, s: symS };
  const wm = { x: left + symW + GAP * hW, y: cy - hW / 2, s: wmS, w: wb.w * wmS, h: hW };
  const maxDim = Math.max(sb.w, sb.h);
  const quickSym = { x: W / 2, y: H / 2, s: (quickH || hW * SYM_H * 1.1) / sb.h };
  const range = (x0, y0, x1, y1) => { const ps = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => x * NX + y * NY); return [Math.min(...ps), Math.max(...ps)]; };
  const symHalfW = symW / 2, symHalfH = sb.h * symS / 2;
  return {
    sym, wm, quickSym, maxDim, endS: (HOME_R * 2) / maxDim,
    lockRange: range(left, cy - symHalfH, left + LW, cy + symHalfH),
    lockBox: { x: left, y: cy - symHalfH, w: LW, h: symHalfH * 2 },
    wmRange: range(wm.x, wm.y, wm.x + wm.w, wm.y + wm.h),
    wmBox: { x: wm.x, y: wm.y, w: wm.w, h: wm.h },
  };
}
function drawSymbol(ctx, x, y, s, color, alpha) {
  const b = LOGO.symbol.box;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
  ctx.globalAlpha = alpha; ctx.fillStyle = rgba(color, 1); ctx.fill(LOGO.symbol.path); ctx.restore();
}
function drawWordmark(ctx, color, alpha) {
  const g = bladeG.wm, b = LOGO.wordmark.box;
  ctx.save(); ctx.translate(g.x, g.y); ctx.scale(g.s, g.s); ctx.translate(-b.x, -b.y);
  ctx.globalAlpha = alpha; ctx.fillStyle = rgba(color, 1); ctx.fill(LOGO.wordmark.path); ctx.restore();
}
/* 워드마크의 글자 묶음 하나(E · G). 잠금 자리에서 dx, dy만큼만 옮겨 그린다 */
function drawLetter(ctx, letter, color, alpha, dx, dy) {
  const g = bladeG.wm, b = LOGO.wordmark.box;
  ctx.save(); ctx.translate(g.x + dx, g.y + dy); ctx.scale(g.s, g.s); ctx.translate(-b.x, -b.y);
  ctx.globalAlpha = alpha; ctx.fillStyle = rgba(color, 1); ctx.fill(letter.path); ctx.restore();
}
function letterRange(letter) {
  const g = bladeG.wm, b = LOGO.wordmark.box, q = letter.box;
  return boxRange({ x: g.x + (q.x - b.x) * g.s, y: g.y + (q.y - b.y) * g.s, w: q.w * g.s, h: q.h * g.s });
}
/* 41도 선의 한쪽(법선 투영이 edge보다 작은 쪽)만 남긴다 */
function clipSlit(ctx, edge) {
  const L = 6000, px = NX * edge, py = NY * edge;
  ctx.beginPath();
  ctx.moveTo(px + UX * L, py + UY * L); ctx.lineTo(px - UX * L, py - UY * L);
  ctx.lineTo(px - UX * L - NX * L, py - UY * L - NY * L); ctx.lineTo(px + UX * L - NX * L, py + UY * L - NY * L);
  ctx.closePath(); ctx.clip();
}
/* 슬릿 자리의 1px 41도 빛줄기. 양 끝은 흐려지고, 로고 상자(가로 6px, 세로 8px 여유) 밖 허공에는 긋지 않는다 */
function drawHairline(ctx, edge, box, color, alpha) {
  if (alpha <= 0.002) return;
  const bx = box.x + box.w / 2, by = box.y + box.h / 2, d = edge - (bx * NX + by * NY);
  const cx = bx + NX * d, cy = by + NY * d, half = box.h / Math.sin(TH) * 0.5 + 34;
  const x0 = cx - UX * half, y0 = cy - UY * half, x1 = cx + UX * half, y1 = cy + UY * half;
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, rgba(color, 0)); g.addColorStop(0.5, rgba(color, alpha)); g.addColorStop(1, rgba(color, 0));
  ctx.save(); ctx.beginPath(); ctx.rect(box.x - 6, box.y - 8, box.w + 12, box.h + 16); ctx.clip();
  ctx.strokeStyle = g; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
}

/* ── 7. 실제 솔리오 검정 구 ── */
let stage = null;
/* 구를 둘 자리. orb-stage의 home 자세는 맨 윗점이 (home.y - 13)이라, 반지름 r일 때 가운데가 y에 오도록 home.y를 y + 13 - r로 준다 */
const orbAt = { x: 40, y: 40, r: HOME_R };
let orbHidden = false;
function createStage() {
  stage = createOrbStage($('#orb'), {
    eyes: true,
    getReducedMotion: () => false,
    getHome: () => (orbHidden ? { x: -400, y: -400 } : { x: orbAt.x, y: orbAt.y + HOME_R - orbAt.r }),
  });
  // 얼굴의 방향을 늘 맞추는 길을 켜 둔다. 쉬는 자세에서 보이는 변화는 없고, 구가 잠들지 않아 매 장(60fps) 그린다
  stage.setAutoFace(true);
}
function placeOrb(x, y, r, lit) { orbHidden = false; orbAt.x = x; orbAt.y = y; orbAt.r = r; stage.snap('home'); stage.setRadius(r); stage.setLit(lit); }
function hideOrb() { orbHidden = true; orbAt.r = HOME_R; stage.snap('home'); stage.setRadius(0.5); stage.setLit(0); }
function restOrb() { orbHidden = false; orbAt.x = homeC.x; orbAt.y = homeC.y; orbAt.r = HOME_R; stage.snap('home'); }
const pointerTo = (x, y) => stage.setPointer(x / W, y / H);
const pointerHome = () => pointerTo(homeC.x, homeC.y);
const pointerButton = () => pointerTo(btnC.x, btnC.y);
function setBgNow(rgb) { withClock(vnow - 10000, () => stage.setBg(rgb)); }
/* 한 판을 시작할 때 구를 놓는 자리. 오프닝은 테마와 상관없이 검정 바탕에서 시작하고, 착지할 때 테마 바탕으로 옮긴다 */
function resetOrb(pose) {
  stage.setDive('solio'); stage.setSpin(0); stage.setHot(null); stage.setFace(null);
  orbHidden = false; orbAt.x = homeC.x; orbAt.y = homeC.y; orbAt.r = HOME_R;
  stage.snap(pose); stage.eyesOff();
  setBgNow(BG.dark);
}

/* ── 8. 소리(desktop/renderer/orb-sound.mjs의 tone · tock 음색 그대로) ── */
const audio = { ac: null, out: null, bus: null, dead: false };
function audioCtx() {
  if (audio.dead) return null;
  try {
    if (!audio.ac) {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) { audio.dead = true; return null; }
      audio.ac = new C(); audio.out = audio.ac.createGain(); audio.out.gain.value = 0.5; audio.out.connect(audio.ac.destination);
    }
    return audio.ac;
  } catch { audio.dead = true; return null; }
}
function hush() {
  const old = audio.bus; audio.bus = null;
  if (old && audio.ac) { try { old.gain.setTargetAtTime(0, audio.ac.currentTime, 0.012); } catch { /* 무시 */ } }
}
/* 맑은 음 하나: 빠르게 올랐다가 길게 가라앉는다(orb-sound.mjs tone) */
function tone(c, to, f, delay, attack, release, gain) {
  const at = c.currentTime + delay, o = c.createOscillator(), v = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f, at);
  v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(gain, at + attack); v.gain.exponentialRampToValueAtTime(0.0001, at + attack + release);
  o.connect(v); v.connect(to); o.start(at); o.stop(at + attack + release + 0.05);
}
/* 짧은 톡 소리: 아주 짧은 바람 소리를 좁은 대역으로 거르고, 낮게 떨어지는 음 하나로 받친다(orb-sound.mjs tock) */
function tock(c, to, delay, gain, freq) {
  const at = c.currentTime + delay, n = Math.floor(c.sampleRate * 0.034), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const src = c.createBufferSource(), bp = c.createBiquadFilter(), v = c.createGain();
  src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = 1.4; v.gain.value = gain;
  src.connect(bp); bp.connect(v); v.connect(to); src.start(at);
  const o = c.createOscillator(), g = c.createGain(), f = freq * 0.09;
  o.type = 'sine'; o.frequency.setValueAtTime(f, at); o.frequency.exponentialRampToValueAtTime(freq * 0.05, at + 0.031);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain * 0.45, at + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.031);
  o.connect(g); g.connect(to); o.start(at); o.stop(at + 0.08);
}
/* 41도 슬릿이 지나가는 동안의 절제된 공기음: 바람 소리를 좁은 대역으로 걸러 낮은 데서 높은 데로 한 번 쓸어 올린다 */
function air(c, to, delay, dur, gain) {
  const at = c.currentTime + delay, n = Math.floor(c.sampleRate * (dur + 0.06)), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource(), bp = c.createBiquadFilter(), v = c.createGain();
  src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = 0.9;
  bp.frequency.setValueAtTime(700, at); bp.frequency.exponentialRampToValueAtTime(3400, at + dur);
  v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(gain, at + dur * 0.55); v.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(bp); bp.connect(v); v.connect(to); src.start(at); src.stop(at + dur + 0.06);
}
/* 실크 공기음(G): 41도 광학 스윕 동안 낮은 공명(130 → 210Hz)과 좁은 대역의 공기음(900 → 2800Hz)이 함께 오른다 */
function silkAir(c, to, delay, dur) {
  const at = c.currentTime + delay, n = Math.floor(c.sampleRate * (dur + 0.06)), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const swell = (v, peak) => { v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(peak, at + dur * 0.55); v.gain.exponentialRampToValueAtTime(0.0001, at + dur); };
  const src = c.createBufferSource(), bp = c.createBiquadFilter(), v = c.createGain();
  src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = 1.1;
  bp.frequency.setValueAtTime(900, at); bp.frequency.exponentialRampToValueAtTime(2800, at + dur); swell(v, 0.022);
  src.connect(bp); bp.connect(v); v.connect(to); src.start(at); src.stop(at + dur + 0.06);
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(130, at); o.frequency.exponentialRampToValueAtTime(210, at + dur); swell(g, 0.008);
  o.connect(g); g.connect(to); o.start(at); o.stop(at + dur + 0.05);
}
/* 크라운 틱(G): 시계 크라운이 한 칸 걸리는 느낌. 460Hz 12ms 몸통과 1900Hz 9ms 모서리 */
function crownTick(c, to, delay, gain = 0.065) {
  const at = c.currentTime + delay;
  for (const [f, len, k] of [[460, 0.012, 1], [1900, 0.009, 0.45]]) {
    const o = c.createOscillator(), v = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f, at);
    v.gain.setValueAtTime(0.0001, at); v.gain.exponentialRampToValueAtTime(gain * k, at + 0.001); v.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(v); v.connect(to); o.start(at); o.stop(at + len + 0.02);
  }
}
const SOUND = {
  silkAir: (c, to, d, dur) => silkAir(c, to, d, dur),
  crownTick: (c, to, d) => crownTick(c, to, d),
  /* 구 림 라이트가 켜지는 프레임(F · G): 따뜻한 9도 화음 A4 + E5 + B5 */
  warmLand: (c, to, d) => { tone(c, to, 440, d, 0.006, 1.05, 0.022); tone(c, to, 659.25, d, 0.006, 1.05, 0.016); tone(c, to, 987.77, d, 0.006, 1.05, 0.009); },
  /* SYNK가 자석처럼 맞물리는 프레임: 아주 낮은 정밀 기계식 틱 */
  lock: (c, to, d) => tock(c, to, d, 0.075, 1050),
  /* 재진입의 착지 1박자 틱 */
  tick: (c, to, d) => tock(c, to, d, 0.06, 1600),
  /* 구가 착지하는 프레임: 맑은 5도 A5 880Hz + E6 1318.51Hz, 낮은 볼륨 */
  land: (c, to, d) => { tone(c, to, 880, d, 0.004, 0.85, 0.018); tone(c, to, 1318.51, d, 0.004, 0.85, 0.013); tone(c, to, 1760, d, 0.003, 0.3, 0.004); tone(c, to, 2637.02, d, 0.003, 0.25, 0.003); },
  air: (c, to, d, dur) => air(c, to, d, dur, 0.03),
};
/* 이 판의 소리를 오디오 시계에 미리 걸어 둔다(화면 장에 매이지 않아 박자가 어긋나지 않는다) */
async function scheduleSounds(r) {
  hush();
  if (!ST.sound || r.still || !r.sounds.length) return;
  const c = audio.ac; if (!c) return;
  if (c.state !== 'running') { try { await Promise.race([c.resume(), new Promise(res => setTimeout(res, 400))]); } catch { /* 무시 */ } }
  if (c.state !== 'running' || run !== r || !ST.sound) return;
  const bus = c.createGain(); bus.connect(audio.out); audio.bus = bus;
  const local = vnow - r.t0;
  for (const s of r.sounds) {
    const d = (s.at - local) / ST.speed / 1000;
    if (d < -0.004) continue;
    try { SOUND[s.kind](c, bus, Math.max(0, d), (s.dur || 0) / ST.speed / 1000); } catch { /* 무시 */ }
  }
}
function unlockAudio() { if (!ST.sound) return; const c = audioCtx(); if (c && c.state !== 'running') void c.resume?.().catch?.(() => {}); }

/* ── 9. 시안 시간표 ── */
/* 전체 오프닝의 앞부분(모든 시안 같음): 구 깨어남 → 눈 뜸 → 구 안으로 다이브. 그 뒤 S0부터 시안마다 다르다 */
const PRE = { rest: [200, 1700], asleep: 700, wake: 1300, dive: [2250, 900] };
const S0_OF = { full: 3150, sig: 240, quick: 200 };
const A_T = {
  full: { align: 380, wave: 90, sweep: [380, 280], cond: [660, 420], spread: 140, wakeAt: 0.6, bounce: 220 },
  quick: { light: 120, wave: 50, cond: [120, 260], spread: 80, wakeAt: 0.6, bounce: 220 },
};
const B_T = {
  full: { slit: 460, hold: 200, morph: [660, 440], close: 300, cross: 0.5, open: 360 },
  quick: { slit: 140, morph: [140, 260], cross: 0.5, open: 120 },
};
/* E · F · G. rimFrom은 림 라이트 호가 시작하는 모핑 진행(km), rimOut은 착지 뒤 호가 구 속으로 녹기까지의 시간 */
const X_T = {
  full: { slit: 460, lock: 240, step: 26, morph: [640, 440], close: 300, cross: 0.5, rimFrom: 0.68, rimOut: 220, wave: 440, lead: 50, open: 420 },
  quick: { slit: 130, lock: 130, step: 0, morph: [110, 220], cross: 0.5, rimFrom: 0.35, rimOut: 120, wave: 120, lead: 20, open: 120 },
};
const SHEEN = { at: 150, dur: 360 };
/* H · I · J. 모든 값은 S0부터 센 ms이고 [시작, 길이]다 */
const QUICK_R = 72;
const H_T = {
  full: { slit: 460, lock: 240, step: 26, lead: 50, absorb: [660, 220], fly: [720, 520], bg: 900, eyes: 1080, ui: 920, uiScale: 460, stagger: 22, dur: 250 },
  quick: { slit: 120, lock: 120, step: 0, lead: 20, absorb: [120, 110], fly: [120, 240], bg: 100, eyes: 300, ui: 270, uiScale: 180, stagger: 10, dur: 86 },
};
const I_T = {
  full: { slit: 440, lock: 240, step: 26, lead: 50, zoom: [620, 560], far: 5.2, ui: [640, 560], blur: 16, from: 0.84, portal: [640, 420], orb: [920, 280] },
  quick: { slit: 120, lock: 120, step: 0, lead: 20, zoom: [120, 260], far: 3.8, ui: [190, 260], blur: 8, from: 0.92, portal: [120, 220], orb: [270, 150] },
};
const J_T = {
  full: { line: 240, rise: [140, 340], fold: [680, 180], open: [740, 500], rules: [940, 28, 260], wake: 1120 },
  quick: { line: 100, rise: [20, 90], fold: null, open: [110, 340], rules: [220, 10, 160], wake: 400 },
};
/* H의 전체 오프닝은 다이브 없이 가운데 구를 그대로 잇는다. 눈을 감는 사이에 로고 자리를 비운다 */
const H_PRE = { S0: 2480, hold: 1900, settle: 300, close: 2200 };
const GAZE = { look: 450, blinkClose: 160 };

function buildRun(mode, span) {
  const events = [], sounds = [], rows = [];
  const ev = (at, fn) => events.push({ at, fn });
  const snd = (at, kind, dur) => sounds.push({ at, kind, dur });
  const row = (label, a, b) => rows.push([label, b === undefined ? `${Math.round(a)}` : `${Math.round(a)}–${Math.round(b)}`]);
  const quick = span === 'quick', hero = mode === 'h', S0 = hero && span === 'full' ? H_PRE.S0 : S0_OF[span], theme = ST.theme;
  const fam = mode === 'a' || mode === 'c' ? 'a' : mode === 'b' || mode === 'd' ? 'b' : mode === 'current' ? 'current' : 'x';
  const living = 'cdfg'.includes(mode);
  const r = { mode, span, fam, living, quick, S0, events, sounds, rows, perFrame: null, settled: false };

  if (span === 'full') {
    ev(0, () => { resetOrb('void'); stage.setPointer(0.5, 0.5); });
    ev(PRE.rest[0], () => { void stage.tween('rest', PRE.rest[1], easeOut, (t, a, b) => lerp(a, b, smooth(0, 0.62, t))); });
    ev(PRE.asleep, () => stage.eyesAsleep());
    ev(PRE.wake, () => { void stage.eyesWake(); });
    if (!hero) ev(PRE.dive[0], () => { stage.setHot('solio'); void stage.tween('inside', PRE.dive[1], easeIO, (t, a) => a * (1 - smooth(0.7, 0.97, t))); });
    row('검정 구 깨어남(void → rest)', PRE.rest[0], PRE.rest[0] + PRE.rest[1]);
    row('잠든 눈 → 눈 뜸(eyesWake)', PRE.asleep, PRE.wake + 620);
    if (!hero) row('구 안으로 다이브(inside)', PRE.dive[0], PRE.dive[0] + PRE.dive[1]);
  } else {
    ev(0, () => resetOrb('inside'));
    row(hero ? '가운데 큰 구가 은은하게 켜짐' : '다이브 끝난 검정 바탕', 0, S0);
  }
  /* 구의 자리는 손의 자리에 따라 반지름의 2.5%까지 밀린다. H는 큰 구가 한가운데 서도록 손의 자리를 가운데에 둔다 */
  if (hero) ev(0, () => pointerTo(W / 2, H / 2)); else ev(S0, () => pointerHome());
  if (hero) return buildHero(r, ev, snd, row);
  if (mode === 'i') return buildPortal(r, ev, snd, row);
  if (mode === 'j') return buildShutter(r, ev, snd, row);

  if (fam === 'current') {
    const T = quick ? SIG_TIMING.quick : SIG_TIMING.full, A0 = S0 + T.tune + T.hold;
    ev(A0, () => {
      stage.setHot(null); restOrb(); stage.setLit(0); stage.setRadius(5); stage.eyesCalm();
      void stage.tween('home', 700, easeOut); stage.setBg(BG[theme]);
    });
    r.fx = tau => {
      const t = tau - S0;
      if (t < 0 || tau >= A0 + SIG_FADE) return false;
      const alpha = tau < A0 ? 1 : 1 - clamp((tau - A0) / SIG_FADE, 0, 1);
      sigPaint(fxc, Math.round(W / 2 - sigG.cw / 2), Math.round(H / 2 - sigG.ch / 2), Math.min(t, T.tune + T.hold), alpha, T.tune);
      return true;
    };
    r.L = A0;
    r.reveal = { start: A0, stagger: 0, dur: 420, dx: 0, dy: 0 };
    r.glow = { start: A0 + 600, dur: 1200 };
    r.end = A0 + 1800;
    row(`소문자 synk 15fps 줄 밀기(${T.tune}ms)`, S0, S0 + T.tune);
    row(`머묾(${T.hold}ms)`, S0 + T.tune, A0);
    row('가운데 투명도 페이드아웃(320ms)', A0, A0 + SIG_FADE);
    row('왼쪽 위 5px 구가 따로 나타나 13px로(700ms)', A0, A0 + 700);
    row('오늘 화면 일괄 페이드(420ms)', A0, A0 + 420);
    return finish(r);
  }

  if (fam === 'a') {
    const P = quick ? A_T.quick : A_T.full;
    const c0 = S0 + P.cond[0], L = c0 + P.cond[1], wake = c0 + P.cond[1] * P.wakeAt;
    r.P = P; r.L = L; r.bgAt = c0;
    ev(S0, () => { hideOrb(); stage.eyesOff(); });
    ev(c0, () => stage.setBg(BG[theme]));
    ev(L, () => stage.eyesCalm(living ? { instant: true } : {}));
    r.perFrame = tau => {
      if (tau < S0) return;
      if (tau < wake) { hideOrb(); return; }
      if (tau < L) { const k = k01(tau, wake, L - wake); placeOrb(homeC.x, homeC.y, lerp(3, 13, easeOut(k)), smooth(0, 0.7, k)); return; }
      if (tau < L + P.bounce) { const k = (tau - L) / P.bounce; placeOrb(homeC.x, homeC.y, HOME_R + 1.2 * Math.sin(Math.PI * easeOut(k)), 1); return; }
      if (!r.settled) { r.settled = true; restOrb(); }
    };
    r.fx = tau => fxCondense(r, tau);
    if (quick) {
      r.reveal = { start: S0 + 300, stagger: 6, dur: 96, dx: -3, dy: -3 };
      row('SYNK 점등(왼쪽 → 오른쪽 50ms 파동)', S0, S0 + P.light);
      row('고속 응축(왼쪽 점부터 2차 베지에)', c0, L);
      row('구 3px → 13px 깨어남', wake, L);
      row('착지와 즉시 개방(총 450ms)', S0 + 300, S0 + 450);
      if (living) { snd(L, 'tick'); row('착지 1박자 틱', L); }
    } else {
      r.reveal = { start: L - 80, stagger: 32, dur: 260, dx: -5, dy: -5 };
      row('퓨어 컷 SYNK 정렬(90ms 파동, easeOutExpo)', S0, S0 + P.align);
      row('정착 스윕(반지름 1.22배, 불투명도 100%)', S0 + P.sweep[0], S0 + P.sweep[0] + P.sweep[1]);
      row('응축 이동(왼쪽 점부터 2차 베지에)', c0, L);
      row('구 3px → 13px 깨어남(응축 60% 지점부터)', wake, L);
      row('착지 탄성 13 → 14.2 → 13px, 1px 잔향 220ms', L, L + P.bounce);
      row('대각선 시차 개방(32ms 간격)', L - 80, L - 80 + 9 * 32 + 260);
      if (living) {
        snd(S0 + P.align, 'lock'); snd(L, 'land');
        row('맞물림 틱(tock)', S0 + P.align);
        row('착지 5도 화음 A5 + E6', L);
      }
    }
    r.glow = { start: r.reveal.start, dur: 500 };
    r.end = quick ? S0 + 450 + P.bounce : L + 1400;
    if (living && !quick) addGaze(r, L, ev, row);
    return finish(r);
  }

  if (fam === 'x') return buildUpgrade(r, ev, snd, row);

  /* fam === 'b' */
  const P = quick ? B_T.quick : B_T.full;
  const m0 = S0 + P.morph[0], L = m0 + P.morph[1], cross = m0 + P.morph[1] * P.cross;
  r.P = P; r.L = L; r.bgAt = m0;
  ev(S0, () => { hideOrb(); stage.eyesOff(); });
  ev(m0, () => stage.setBg(BG[theme]));
  ev(L, () => stage.eyesCalm(living ? { instant: true } : {}));
  r.perFrame = tau => {
    if (tau < S0) return;
    if (tau < cross) { hideOrb(); return; }
    if (tau < L) { const s = bladeSymbolAt(r, tau); placeOrb(s.x, s.y, s.rs, smooth(P.cross, 1, s.km)); return; }
    if (!r.settled) { r.settled = true; restOrb(); }
  };
  r.fx = tau => fxBlade(r, tau);
  if (quick) {
    r.reveal = { start: S0 + 330, stagger: 4, dur: 84, dx: 0, dy: 0, scale: { from: 0.986, start: S0 + 330, dur: P.open } };
    row('블레이드 심볼 단독 41도 슬릿 점등', S0, S0 + P.slit);
    row('왼쪽 위로 이동하며 구로 모핑', m0, L);
    row('즉시 개방(총 450ms)', S0 + 330, S0 + 450);
    if (living) { snd(L, 'tick'); row('착지 1박자 틱', L); }
  } else {
    r.reveal = { start: L, stagger: 24, dur: 300, dx: 0, dy: 0, scale: { from: 0.986, start: L, dur: P.open } };
    row('41도 빛 슬릿 리빌(심볼 + 퓨어 컷 SYNK)', S0, S0 + P.slit);
    row('홀드', S0 + P.slit, m0);
    row('워드마크가 41도 슬릿 뒤로 닫힘', m0, m0 + P.close);
    row('심볼 → 구 이동 모핑(교차는 50%부터)', m0, L);
    row('깊이 개방 0.986 → 1.000', L, L + P.open);
    if (living) {
      snd(S0, 'air', P.slit); snd(S0 + P.slit, 'lock'); snd(L, 'land');
      row('41도 공기음', S0, S0 + P.slit);
      row('슬릿 닫힘 틱', S0 + P.slit);
      row('착지 5도 화음 A5 + E6', L);
    }
  }
  r.glow = { start: r.reveal.start, dur: 500 };
  r.end = quick ? S0 + 450 + 120 : L + 1400;
  if (living && !quick) addGaze(r, L, ev, row);
  return finish(r);
}
/* E(광학 조각), F(림 라이트), G(둘을 합친 시그니처). carve는 글자별 락인과 광학 조각과 건축적 개방, rim은 베지에 이동과 림 라이트와 조명 파면이다 */
function buildUpgrade(r, ev, snd, row) {
  const { mode, quick, S0, living } = r, P = quick ? X_T.quick : X_T.full, theme = ST.theme;
  const carve = mode !== 'f', rim = mode !== 'e';
  const m0 = S0 + P.morph[0], L = m0 + P.morph[1], cross = rim ? 0.42 : P.cross;
  Object.assign(r, { P, L, carve, rim, touch: rim, cross, arch: carve, rimAt: [m0 + P.morph[1] * P.rimFrom, L + P.rimOut] });
  ev(S0, () => { hideOrb(); stage.eyesOff(); });
  /* E는 B처럼 모핑과 함께 바탕을 옮긴다. F · G는 착지까지 검정을 지키고, 라이트에서는 41도 파면이 새 바탕을 드러낸다 */
  if (rim) ev(L, () => setBgNow(BG[theme]));
  else { r.bgAt = m0; ev(m0, () => stage.setBg(BG[theme])); }
  ev(L, () => stage.eyesCalm(living ? { instant: true } : {}));
  r.perFrame = tau => {
    if (tau < S0) return;
    if (tau < m0 + P.morph[1] * cross) { hideOrb(); return; }
    if (tau < L) { const s = flightAt(r, tau); placeOrb(s.x, s.y, s.rs, smooth(cross, 1, s.km)); return; }
    if (!rim && !quick && tau < L + 160) { placeOrb(homeC.x, homeC.y, HOME_R + 0.5 * Math.sin(Math.PI * (tau - L) / 160), 1); return; }
    if (!r.settled) { r.settled = true; restOrb(); }
  };
  r.fx = tau => fxUpgrade(r, tau);
  r.reveal = carve
    ? { start: L, stagger: quick ? 4 : 20, dur: quick ? 84 : 240 }
    : { start: L, stagger: quick ? 4 : 24, dur: quick ? 84 : 300, dx: 0, dy: 0, scale: { from: 0.986, start: L, dur: quick ? 120 : 360 } };
  if (carve) {
    r.lines = { start: L, stagger: quick ? 6 : 28, dur: quick ? 90 : 280 };
    r.say = quick ? [[L, 90], [L + 24, 96]] : [[L, 300], [L + 70, 350]];
  }
  if (rim && !quick) r.sheen = [L + SHEEN.at, SHEEN.dur];
  r.glow = { start: L, dur: 500 };
  r.end = quick ? S0 + 570 : L + 1400;

  if (quick) row(carve ? '심볼 단독 41도 광학 스윕' : '심볼 단독 41도 슬릿 점등', S0, S0 + P.slit);
  else if (carve) {
    row('41도 광학 스윕(로고 안쪽에만)', S0, S0 + P.slit);
    row('심볼, S, Y, N, K 4.5px 자석 락인(26ms 시차)', S0 + P.slit - P.lock - P.step * 4, S0 + P.slit);
  } else row('41도 빛 슬릿 리빌', S0, S0 + P.slit);
  if (!quick) {
    row('홀드', S0 + P.slit, m0);
    row(carve ? 'K, N, Y, S 차례로 접힘' : '워드마크가 41도 슬릿 뒤로 닫힘', m0, m0 + P.close);
  }
  row(rim ? '심볼이 2차 베지에로 구 자리까지' : '심볼이 감속하며 구 자리까지', m0, L);
  if (rim) {
    row('11시부터 260도 림 라이트 점화', r.rimAt[0], r.rimAt[1]);
    if (!quick || theme === 'light') row(theme === 'light' ? '41도 바탕 전환 파면' : '41도 조명 파면(최대 0.055)', L, L + P.wave);
  }
  if (carve) { row('1px 선이 왼쪽에서 오른쪽으로', L, L + P.open); row('헤드라인 2박자 마스크', L, L + P.open); }
  else row('깊이 개방 0.986 → 1.000', L, L + r.reveal.scale.dur);
  if (r.sheen) row('노란 단추 광택 1회', r.sheen[0], r.sheen[0] + r.sheen[1]);
  if (mode === 'g') {
    if (quick) { snd(L, 'crownTick'); row('크라운 틱', L); }
    else {
      snd(S0, 'silkAir', P.slit); snd(S0 + P.slit, 'crownTick');
      row('실크 공기음', S0, S0 + P.slit); row('맞물림 크라운 틱', S0 + P.slit);
    }
  }
  if (rim && !quick) { snd(L, 'warmLand'); row('점화 화음 A4 + E5 + B5', L); addGaze(r, L, ev, row); }
  return finish(r);
}
/* H(3D 구 비행): 가운데 큰 검정 구가 SYNK를 품었다가 직접 왼쪽 위로 날아간다 */
function buildHero(r, ev, snd, row) {
  const { quick, S0, span } = r, P = quick ? H_T.quick : H_T.full, theme = ST.theme, f0 = S0 + P.fly[0], L = f0 + P.fly[1];
  const R0 = () => (quick ? Math.min(QUICK_R, heroR) : heroR);
  Object.assign(r, { P, L, touch: true, R0 });
  if (span === 'full') {
    ev(H_PRE.close, () => { void stage.eyesWake(); });
    ev(H_PRE.close + 160, () => stage.eyesOff());
    row('눈을 감으며 가운데에 머묾', H_PRE.hold, S0);
  } else ev(0, () => stage.eyesOff());
  ev(S0 + P.bg, () => stage.setBg(BG[theme]));
  ev(S0 + P.eyes, () => stage.eyesCalm({ instant: true }));
  r.perFrame = tau => {
    if (span === 'full' && tau < H_PRE.hold) return;
    if (tau < L) { const o = heroAt(r, tau); placeOrb(o.x, o.y, o.r, o.lit); return; }
    if (!r.settled) { r.settled = true; restOrb(); }
  };
  r.fx = tau => fxHero(r, tau);
  r.reveal = { start: S0 + P.ui, stagger: P.stagger, dur: P.dur, dx: quick ? 10 : 26, dy: quick ? 8 : 20, scale: { from: 0.95, start: S0 + P.ui, dur: P.uiScale } };
  r.glow = { start: S0 + P.ui, dur: 500 };
  r.end = quick ? S0 + 600 : L + 1400;
  row(quick ? '구 위에 심볼 점등' : '구 위에 SYNK 각인(41도 광학 스윕)', S0, S0 + P.slit);
  row('로고가 구 속으로 빨려 들어감', S0 + P.absorb[0], S0 + P.absorb[0] + P.absorb[1]);
  row('실제 3D 구가 왼쪽 위로 비행', f0, L);
  row('바탕색 전환 시작', S0 + P.bg); row('두 눈이 켜짐', S0 + P.eyes);
  row('오늘 화면 0.95 → 1.00', S0 + P.ui, S0 + P.ui + P.uiScale);
  heroSounds(r, snd, row, S0 + P.slit, L);
  if (!quick) addGaze(r, L, ev, row);
  return finish(r);
}
/* I(공간 포털): 로고를 뚫고 들어가면 안쪽에 흐려져 있던 오늘 화면의 초점이 맞는다 */
function buildPortal(r, ev, snd, row) {
  const { quick, S0 } = r, P = quick ? I_T.quick : I_T.full, theme = ST.theme, z0 = S0 + P.zoom[0], L = z0 + P.zoom[1], o0 = S0 + P.orb[0], o1 = o0 + P.orb[1];
  Object.assign(r, { P, L, touch: true });
  ev(S0, () => { hideOrb(); stage.eyesOff(); });
  /* 라이트에서는 바탕을 먼저 바꿔 두고, fx의 검정에 뚫린 원이 넓어지며 드러낸다 */
  ev(S0 + P.portal[0], () => setBgNow(BG[theme]));
  ev(L, () => stage.eyesCalm({ instant: true }));
  r.perFrame = tau => {
    if (tau < S0) return;
    if (tau < o0) { hideOrb(); return; }
    if (tau < o1) { const k = k01(tau, o0, P.orb[1]); placeOrb(homeC.x, homeC.y, lerp(22, HOME_R, easeOut(k)), smooth(0, 0.8, k)); return; }
    if (!r.settled) { r.settled = true; restOrb(); }
  };
  r.fx = tau => fxPortal(r, tau);
  r.reveal = { start: 0, stagger: 0, dur: 0, dx: 0, dy: 0 };
  r.depth = { start: S0 + P.ui[0], dur: P.ui[1], from: P.from, blur: P.blur };
  r.glow = { start: S0 + P.ui[0], dur: 600 };
  r.end = quick ? S0 + 600 : L + 1400;
  row(quick ? '심볼 점등' : '1.22배 SYNK 광학 스윕, 0.94 → 1.00', S0, S0 + P.slit);
  if (!quick) row('홀드', S0 + P.slit, z0);
  row('로고를 뚫고 들어감(1 → ' + P.far + '배)', z0, L);
  row('오늘 화면 초점 ' + P.blur + ' → 0px, ' + P.from + ' → 1.00', r.depth.start, r.depth.start + P.ui[1]);
  if (theme === 'light') row('가운데에서 밝은 바탕이 열림', S0 + P.portal[0], S0 + P.portal[0] + P.portal[1]);
  row('구 22 → 13px 안착', o0, o1);
  heroSounds(r, snd, row, S0 + P.slit, L);
  if (!quick) addGaze(r, L, ev, row);
  return finish(r);
}
/* J(아키텍처 셔터): 수평선 위아래로 SYNK와 SOLIO가 갈라져 나온 뒤, 검은 셔터 두 짝이 위아래로 열린다 */
function buildShutter(r, ev, snd, row) {
  const { quick, S0 } = r, P = quick ? J_T.quick : J_T.full, theme = ST.theme, o0 = S0 + P.open[0], L = o0 + P.open[1], wake = S0 + P.wake;
  Object.assign(r, { P, L, touch: true, arch: true });
  /* S0부터 셔터가 창을 다 덮으므로 그 뒤의 바탕과 구와 오늘 화면을 미리 세워 둔다 */
  ev(S0, () => { setBgNow(BG[theme]); restOrb(); stage.eyesAsleep({ instant: true }); });
  r.fx = tau => fxShutter(r, tau);
  r.reveal = { start: S0, stagger: 0, dur: 0, dx: 0, dy: 0 };
  r.lines = { start: S0 + P.rules[0], stagger: P.rules[1], dur: P.rules[2] };
  r.glow = { start: S0, dur: 0 };
  r.end = quick ? S0 + 600 : L + 1400;
  row('1px 수평선이 가운데에서 양 끝으로', S0, S0 + P.line);
  row(quick ? '심볼이 선 위로' : '위로 SYNK, 아래로 SOLIO', S0 + P.rise[0], S0 + P.rise[0] + P.rise[1]);
  if (P.fold) row('다시 선 안으로 접힘', S0 + P.fold[0], S0 + P.fold[0] + P.fold[1]);
  row('검은 셔터가 위아래로 열림', o0, L);
  row('1px 구분선 긋기', r.lines.start, r.lines.start + P.rules[1] * (lineEls.length - 1) + P.rules[2]);
  if (quick) { ev(wake, () => stage.eyesCalm({ instant: true })); snd(o0, 'crownTick'); row('크라운 틱', o0); return finish(r); }
  snd(S0, 'silkAir', 440); snd(S0 + 480, 'crownTick'); snd(wake, 'warmLand');
  row('실크 공기음', S0, S0 + 440); row('크라운 틱', S0 + 480); row('착지 화음 A4 + E5 + B5', wake);
  /* 셔터 끝이 머리줄을 지나는 때에 구가 눈을 뜨며 노란 단추를 본다 */
  ev(wake, () => { void stage.eyesWake(); pointerButton(); });
  const back = wake + 620 + 200;
  ev(back, () => { void stage.eyesWake(); }); ev(back + GAZE.blinkClose, () => pointerHome());
  row('구가 눈을 뜨며 「지금 점검하기」를 봄', wake, back); row('깜빡이고 정면으로', back, back + 620);
  return finish(r);
}
function heroSounds(r, snd, row, lock, L) {
  if (r.quick) { snd(L, 'crownTick'); row('크라운 틱', L); return; }
  snd(r.S0, 'silkAir', r.P.slit); snd(lock, 'crownTick'); snd(L, 'warmLand');
  row('실크 공기음', r.S0, lock); row('크라운 틱', lock); row('착지 화음 A4 + E5 + B5', L);
}
/* 안 C · D · F · G · H · I: 착지하자마자 눈이 노란 「지금 점검하기」 쪽을 0.45초 보고, 한 번 깜빡인 뒤 정면으로 돌아온다(실제 구의 setPointer 눈길과 eyesWake 눈꺼풀) */
function addGaze(r, L, ev, row) {
  ev(L, () => pointerButton());
  ev(L + GAZE.look, () => { void stage.eyesWake(); });
  ev(L + GAZE.look + GAZE.blinkClose, () => pointerHome());
  row('눈길이 「지금 점검하기」로(0.45초)', L, L + GAZE.look);
  row('깜빡이고 정면으로', L + GAZE.look, L + GAZE.look + 620);
}
function finish(r) { r.events.sort((a, b) => a.at - b.at); return r; }

/* ── 10. fx 그리기 ── */
/* 라이트 테마에서 바탕이 밝아지는 정도(구의 바탕색 전환과 같은 450ms, 같은 곡선) */
function bgk(r, tau) {
  if (ST.theme !== 'light' || r.bgAt === undefined) return 0;
  const k = k01(tau, r.bgAt, BG_MS); return 1 - (1 - k) * (1 - k);
}
function fxCondense(r, tau) {
  const G = dotG, P = r.P, t = tau - r.S0;
  if (!G || t < 0) return false;
  const hx = homeC.x, hy = homeC.y, kb = bgk(r, tau);
  const base = mix3(DOT_WHITE, OBSIDIAN, kb), hi = mix3(WHITE, OBSIDIAN, kb);
  const c0 = P.cond[0], cd = P.cond[1], sp = P.spread;
  let drew = false;
  for (const d of G.dots) {
    let x = d.x, y = d.y, rr = G.dotR, a = 0.95, h = 0;
    if (r.quick) {
      const kl = k01(t, d.xn * P.wave, P.light - P.wave), e = easeOut(kl);
      a *= e; rr *= 0.6 + 0.4 * e;
    } else {
      const ka = k01(t, d.xn * P.wave, P.align - P.wave), ea = easeOutExpo(ka);
      const band = Math.floor(d.row / 2);
      const off = ((rnd(band * 3.1, 7.3) - 0.5) * 2 * 7 * (rnd(band, 1.9) > 0.35 ? 1 : 0.25) + (rnd(d.i * 0.731, 2.2) - 0.5) * 2) * G.pitch;
      const offY = (rnd(d.i, 5.1) - 0.5) * 1.2 * G.pitch;
      x += off * (1 - ea); y += offY * (1 - ea);
      a *= smooth(0, 0.3, ka); rr *= 0.5 + 0.5 * ea;
      const ks = k01(t, P.sweep[0], P.sweep[1]);
      if (ks > 0 && ks < 1) {
        const sx = lerp(G.minX - 6 * G.pitch, G.maxX + 6 * G.pitch, easeIO(ks)), q = (d.x - sx) / (4.5 * G.pitch);
        h = Math.exp(-q * q);
      }
    }
    rr *= 1 + 0.22 * h; a = lerp(a, 1, h);
    const kc = k01(t, c0 + d.lag * sp, cd - sp);
    if (kc >= 1) continue;
    if (kc > 0) {
      const e = kc * kc * (3 - 2 * kc), u = 1 - e;
      const qx = lerp(d.x, hx, 0.18), qy = lerp(d.y, hy, 0.88);
      x = u * u * d.x + 2 * u * e * qx + e * e * hx; y = u * u * d.y + 2 * u * e * qy + e * e * hy;
      rr *= 1 - 0.6 * e; a *= 1 - smooth(0.88, 1, kc);
    }
    if (a <= 0.003) continue;
    fxc.fillStyle = rgba(mix3(base, hi, h), a);
    fxc.beginPath(); fxc.arc(x, y, Math.max(0.35, rr), 0, 6.2832); fxc.fill();
    drew = true;
  }
  /* 마지막 점이 닿는 프레임의 1px 잔향 파동 하나(220ms 뒤 사라진다. 상시 테두리가 아니다) */
  const kr = k01(tau, r.L, P.bounce);
  if (kr > 0 && kr < 1) {
    fxc.strokeStyle = rgba(ST.theme === 'light' ? OBSIDIAN : PAPER, 0.42 * (1 - kr)); fxc.lineWidth = 1;
    fxc.beginPath(); fxc.arc(hx, hy, HOME_R + 13 * easeOut(kr), 0, 6.2832); fxc.stroke();
    drew = true;
  }
  return drew;
}
/* 모핑하는 심볼의 자리와 크기. km은 모핑 진행(0~1), rs는 그 크기의 심볼을 감싸는 구의 반지름 */
function bladeSymbolAt(r, tau) {
  const P = r.P, G = bladeG, from = r.quick ? G.quickSym : G.sym;
  const km = k01(tau - r.S0, P.morph[0], P.morph[1]), e = easeIO(km);
  const s = Math.exp(lerp(Math.log(from.s), Math.log(G.endS), e));
  return { km, x: lerp(from.x, homeC.x, e), y: lerp(from.y, homeC.y, e), s, rs: (G.maxDim * s) / 2 };
}
function fxBlade(r, tau) {
  const G = bladeG, P = r.P, t = tau - r.S0;
  if (!G || t < 0 || t >= P.morph[0] + P.morph[1]) return false;
  const kb = bgk(r, tau), col = mix3(WHITE, OBSIDIAN, kb), lineCol = mix3(WHITE, OBSIDIAN, kb);
  const sb = LOGO.symbol.box;
  if (t < P.morph[0]) {
    /* 41도 슬릿 리빌. 빠른 쪽은 슬릿 선 하나가 왼쪽에서 오른쪽으로 지나가며 칼날처럼 드러낸다 */
    const ks = k01(t, 0, P.slit), sym = r.quick ? G.quickSym : G.sym;
    const range = r.quick ? slitRangeOf(sym) : G.lockRange, box = r.quick ? symBoxOf(sym) : G.lockBox;
    const edge = lerp(range[0] - 2, range[1] + 2, easeIO(ks));
    fxc.save(); if (ks < 1) clipSlit(fxc, edge);
    drawSymbol(fxc, sym.x, sym.y, sym.s, col, 1);
    if (!r.quick) drawWordmark(fxc, col, 1);
    fxc.restore();
    if (ks < 1) drawHairline(fxc, edge, box, lineCol, 0.85 * smooth(0.04, 0.14, ks) * (1 - smooth(0.72, 0.92, ks)));
    return true;
  }
  /* 워드마크는 41도 슬릿 뒤로 오른쪽에서 왼쪽으로 닫힌다 */
  if (!r.quick) {
    const kc = k01(t, P.morph[0], P.close);
    if (kc < 1) {
      const edge = lerp(G.wmRange[1] + 2, G.wmRange[0] - 2, easeIO(kc));
      fxc.save(); clipSlit(fxc, edge); drawWordmark(fxc, col, 1); fxc.restore();
      drawHairline(fxc, edge, G.wmBox, lineCol, 0.85 * Math.sin(Math.PI * kc));
    }
  }
  /* 심볼은 왼쪽 위 구 자리로 곧장 옮겨 가며 작아지고, 절반부터 같은 자리 같은 크기의 진짜 구와 겹쳐 둥글게 잘리며 구가 된다 */
  const s = bladeSymbolAt(r, tau), kx = smooth(P.cross, 0.92, s.km);
  const alpha = 1 - smooth(0.6, 1, s.km);
  if (alpha <= 0.003) return true;
  fxc.save();
  if (s.km > P.cross) { fxc.beginPath(); fxc.arc(s.x, s.y, lerp(Math.hypot(sb.w, sb.h) * s.s / 2, s.rs, kx), 0, 6.2832); fxc.clip(); }
  drawSymbol(fxc, s.x, s.y, s.s, col, alpha);
  fxc.restore();
  return true;
}
function symBoxOf(sym) { const b = LOGO.symbol.box, w = b.w * sym.s, h = b.h * sym.s; return { x: sym.x - w / 2, y: sym.y - h / 2, w, h }; }
function slitRangeOf(sym) { return boxRange(symBoxOf(sym)); }
function boxRange(q) { const ps = [[q.x, q.y], [q.x + q.w, q.y], [q.x, q.y + q.h], [q.x + q.w, q.y + q.h]].map(([x, y]) => x * NX + y * NY); return [Math.min(...ps), Math.max(...ps)]; }

/* ── 10-2. E · F · G 그리기. 모두 tau만으로 정해져 0.4배와 ?at에서 같은 장면이 나온다 ── */
/* 심볼의 비행. 부드럽게 떠나 길게 감속한다. F · G는 완만한 2차 베지에, E는 곧은 길이다 */
function flightAt(r, tau) {
  const P = r.P, G = bladeG, from = r.quick ? G.quickSym : G.sym;
  const km = k01(tau - r.S0, P.morph[0], P.morph[1]), e = lerp(easeIO(km), 1 - Math.pow(1 - km, 3), km), u = 1 - e;
  const s = Math.exp(lerp(Math.log(from.s), Math.log(G.endS), e));
  let x = lerp(from.x, homeC.x, e), y = lerp(from.y, homeC.y, e);
  if (r.rim) {
    const qx = lerp(from.x, homeC.x, 0.36), qy = lerp(from.y, homeC.y, 0.7);
    x = u * u * from.x + 2 * u * e * qx + e * e * homeC.x; y = u * u * from.y + 2 * u * e * qy + e * e * homeC.y;
  }
  return { km, x, y, s, rs: (G.maxDim * s) / 2 };
}
const LIT_PAD = 24;
const litCv = document.createElement('canvas'), lit = litCv.getContext('2d');
function sizeLitBuffer() {
  const boxes = [bladeG, geoH, geoI].flatMap(g => [g.lockBox, symBoxOf(g.quickSym)]), a = { w: Math.max(...boxes.map(q => q.w)), h: Math.max(...boxes.map(q => q.h)) };
  litCv.width = Math.ceil((a.w + LIT_PAD * 2) * fxDpr); litCv.height = Math.ceil((a.h + LIT_PAD * 2) * fxDpr);
}
/* 41도 법선 방향의 선형 그라데이션. stops의 자리는 슬릿 경계(edge)에서 잰 px(음수가 이미 지나간 뒤쪽)이다 */
function slitGradient(ctx, edge, stops) {
  const a = stops[0][0], b = stops[stops.length - 1][0];
  const g = ctx.createLinearGradient(NX * (edge + a), NY * (edge + a), NX * (edge + b), NY * (edge + b));
  for (const [d, c] of stops) g.addColorStop((d - a) / (b - a), c);
  return g;
}
const GRAPHITE = { dark: [[28, 30, 36], 0.48], light: [[214, 217, 222], 0.16] };
/* 지나간 뒤쪽은 순백, 경계 앞뒤 14px은 냉백 하이라이트, 그 바로 뒤의 얕은 그늘이 금속 면의 대비를 만든다 */
const LIT_TONE = [[-76, '#FFFFFF'], [-44, '#DCE1EA'], [-20, '#A9B1C0'], [-12, '#E6ECF6'], [-5, '#F4F8FF'], [4, '#F4F8FF'], [14, '#8B93A2']];
const LIT_MASK = [[-2, 'rgba(0,0,0,1)'], [4, 'rgba(0,0,0,.5)'], [14, 'rgba(0,0,0,0)']];
/* 광학 조각: 흑연 윤곽 위에, 오프스크린에서 source-atop으로 로고 화소 안에만 입힌 빛을 얹는다. 로고 밖에는 아무것도 그리지 않는다 */
function drawCarved(r, t, sym) {
  const P = r.P, G = bladeG, ks = k01(t, 0, P.slit);
  const box = r.quick ? symBoxOf(sym) : G.lockBox, range = r.quick ? boxRange(box) : G.lockRange;
  const edge = lerp(range[0] - P.lead, range[1] + 80, lerp(ks, easeIO(ks), 0.45));
  const parts = [{ range: boxRange(symBoxOf(sym)), draw: (c, col, a, dx, dy) => drawSymbol(c, sym.x + dx, sym.y + dy, sym.s, col, a) }];
  if (!r.quick) for (const l of LOGO.letters) parts.push({ range: letterRange(l), draw: (c, col, a, dx, dy) => drawLetter(c, l, col, a, dx, dy) });
  const first = P.slit - P.lock - P.step * 4;
  parts.forEach((p, i) => { const off = -4.5 * (1 - easeOutExpo(k01(t, first + P.step * i, P.lock))); p.dx = UX * off; p.dy = UY * off; });
  const [gc, ga] = GRAPHITE[ST.theme];
  for (const p of parts) p.draw(fxc, gc, ga * smooth(p.range[0] - 90, p.range[0] - 8, edge), p.dx, p.dy);
  const ox = Math.round((box.x - LIT_PAD) * fxDpr) / fxDpr, oy = Math.round((box.y - LIT_PAD) * fxDpr) / fxDpr, bw = litCv.width / fxDpr, bh = litCv.height / fxDpr;
  lit.setTransform(1, 0, 0, 1, 0, 0); lit.globalCompositeOperation = 'source-over'; lit.clearRect(0, 0, litCv.width, litCv.height);
  lit.setTransform(fxDpr, 0, 0, fxDpr, -ox * fxDpr, -oy * fxDpr);
  for (const p of parts) p.draw(lit, WHITE, 1, p.dx, p.dy);
  lit.globalCompositeOperation = 'source-atop'; lit.fillStyle = slitGradient(lit, edge, LIT_TONE); lit.fillRect(ox, oy, bw, bh);
  lit.globalCompositeOperation = 'destination-in'; lit.fillStyle = slitGradient(lit, edge, LIT_MASK); lit.fillRect(ox, oy, bw, bh);
  fxc.drawImage(litCv, ox, oy, bw, bh);
  drawSlitLine(r, sym, edge, ks);
}
/* 1px 41도 실선. 심볼 상자와 워드마크 상자(둘 다 잠금 상자 안) 안에서만 저마다 그리고, 각 상자의 빈 우하단 모서리에 닿기 전에 사라진다 */
function drawSlitLine(r, sym, edge, ks) {
  const fade = 1 - smooth(0.72, 0.9, ks);
  for (const box of r.quick ? [symBoxOf(sym)] : [symBoxOf(sym), bladeG.wmBox]) {
    const [p0, p1] = boxRange(box), q = (edge - p0) / (p1 - p0), alpha = 0.85 * fade * smooth(0.06, 0.2, q) * (1 - smooth(0.55, 0.8, q));
    if (alpha <= 0.002) continue;
    const cy = box.y + box.h / 2, cx = (edge - cy * NY) / NX, half = box.h / NX / 2;
    const x0 = cx - UX * half, y0 = cy - UY * half, x1 = cx + UX * half, y1 = cy + UY * half, g = fxc.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, rgba(WHITE, 0)); g.addColorStop(0.5, rgba(WHITE, alpha)); g.addColorStop(1, rgba(WHITE, 0));
    fxc.save(); fxc.beginPath(); fxc.rect(box.x, box.y, box.w, box.h); fxc.clip();
    fxc.strokeStyle = g; fxc.lineWidth = 1; fxc.beginPath(); fxc.moveTo(x0, y0); fxc.lineTo(x1, y1); fxc.stroke(); fxc.restore();
  }
}
/* F의 리빌: B와 같은 41도 슬릿 */
function drawSlitReveal(r, t, sym) {
  const ks = k01(t, 0, r.P.slit), range = r.quick ? slitRangeOf(sym) : bladeG.lockRange, edge = lerp(range[0] - 2, range[1] + 2, easeIO(ks));
  fxc.save(); if (ks < 1) clipSlit(fxc, edge);
  drawSymbol(fxc, sym.x, sym.y, sym.s, WHITE, 1); if (!r.quick) drawWordmark(fxc, WHITE, 1);
  fxc.restore();
  if (ks < 1) drawSlitLine(r, sym, edge, ks);
}
/* 워드마크 닫힘. E · G는 K, N, Y, S 차례로 3px 밀리며 접히고, F는 슬릿 하나가 지나간다 */
function drawFold(r, t, col) {
  const P = r.P, G = bladeG, tc = t - P.morph[0];
  if (tc >= P.close) return;
  if (!r.carve) {
    fxc.save(); clipSlit(fxc, lerp(G.wmRange[1] + 2, G.wmRange[0] - 2, easeIO(tc / P.close))); drawWordmark(fxc, col, 1); fxc.restore(); return;
  }
  const n = LOGO.letters.length, step = 40, dur = P.close - step * (n - 1);
  LOGO.letters.forEach((l, i) => {
    const k = easeIO(k01(tc, (n - 1 - i) * step, dur)); if (k >= 1) return;
    const q = letterRange(l);
    fxc.save(); if (k > 0) clipSlit(fxc, lerp(q[1] + 2, q[0] - 2, k)); drawLetter(fxc, l, col, 1, -UX * 3 * k, -UY * 3 * k); fxc.restore();
  });
}
/* 림 라이트: 구의 11시(-135도)에서 시계 방향으로 260도를 감는 1.4px 호. 선의 바깥 끝이 구의 반지름을 넘지 않아 테두리로 남지 않는다 */
function drawRim(r, tau) {
  const k = k01(tau, r.rimAt[0], r.rimAt[1] - r.rimAt[0]);
  if (k <= 0 || k >= 1) return;
  const s = tau < r.L ? flightAt(r, tau) : { x: homeC.x, y: homeC.y, rs: HOME_R };
  const head = 260 * easeOut(clamp(k / 0.78, 0, 1)), tail = 260 * Math.pow(clamp((k - 0.3) / 0.7, 0, 1), 1.8), a = smooth(0, 0.12, k) * (1 - smooth(0.7, 1, k));
  const len = head - tail; if (len < 0.5 || a <= 0.003) return;
  const deg = Math.PI / 180, a0 = -135 * deg, g = fxc.createConicGradient(a0, s.x, s.y);
  g.addColorStop(0, rgba(WHITE, 0)); g.addColorStop(tail / 360, rgba(WHITE, 0)); g.addColorStop((tail + len * 0.7) / 360, rgba(WHITE, a)); g.addColorStop((head + 6) / 360, rgba(WHITE, a)); g.addColorStop((head + 6.4) / 360, rgba(WHITE, 0)); g.addColorStop(1, rgba(WHITE, 0));
  fxc.save(); fxc.strokeStyle = g; fxc.lineWidth = 1.4; fxc.lineCap = 'round';
  fxc.beginPath(); fxc.arc(s.x, s.y, s.rs - 0.7, a0 + tail * deg, a0 + head * deg); fxc.stroke(); fxc.restore();
}
/* 41도 조명 파면. 다크는 넓고 옅은 냉백 커튼 한 겹, 라이트는 남은 검정이 41도로 걷히며 새 바탕과 화면을 드러낸다 */
function drawWave(r, tau) {
  const k = (tau - r.L) / r.P.wave;
  if (k < 0 || k >= 1) return;
  const max = W * NX + H * NY, e = lerp(k, easeOut(k), 0.4);
  fxc.save();
  if (ST.theme === 'light') {
    const soft = max * 0.16;
    fxc.beginPath(); fxc.rect(0, 0, W, H); fxc.moveTo(homeC.x + HOME_R - 0.4, homeC.y); fxc.arc(homeC.x, homeC.y, HOME_R - 0.4, 0, 6.2832); fxc.clip('evenodd');
    fxc.fillStyle = slitGradient(fxc, lerp(0, max + soft, e), [[-soft, 'rgba(0,0,0,0)'], [-soft * 0.5, 'rgba(0,0,0,.5)'], [0, 'rgba(0,0,0,1)']]);
  } else if (r.quick) { fxc.restore(); return; }
  else {
    const half = max * 0.24, peak = 0.055 * smooth(0, 0.22, k) * (1 - smooth(0.72, 1, k)), c = q => rgba([226, 235, 252], peak * q);
    fxc.fillStyle = slitGradient(fxc, lerp(homeC.x * NX + homeC.y * NY - half * 0.5, max + half, e), [[-half, c(0)], [-half * 0.5, c(0.5)], [0, c(1)], [half * 0.5, c(0.5)], [half, c(0)]]);
  }
  fxc.fillRect(0, 0, W, H); fxc.restore();
}
function fxUpgrade(r, tau) {
  const G = bladeG, P = r.P, t = tau - r.S0, sb = LOGO.symbol.box;
  if (!G || t < 0) return false;
  if (tau < r.L) {
    const s = flightAt(r, tau), flying = t >= P.morph[0], col = mix3(WHITE, OBSIDIAN, bgk(r, tau));
    const reveal = r.carve ? drawCarved : drawSlitReveal;
    /* 재진입은 스윕의 끝 20ms가 비행의 첫머리와 겹친다 */
    if (t < P.slit) reveal(r, t, s);
    else if (!flying) { drawSymbol(fxc, s.x, s.y, s.s, WHITE, 1); if (!r.quick) drawWordmark(fxc, WHITE, 1); }
    else {
      if (!r.quick) drawFold(r, t, col);
      const kx = smooth(r.cross, 0.92, s.km), alpha = r.rim ? 1 - smooth(0.8, 0.96, s.km) : 1 - smooth(0.6, 1, s.km);
      fxc.save();
      if (s.km > r.cross) {
        fxc.beginPath(); fxc.arc(s.x, s.y, lerp(Math.hypot(sb.w, sb.h) * s.s / 2, s.rs, kx), 0, 6.2832);
        /* F · G: 안쪽에서 차오르는 검은 구가 심볼의 흰 빛을 가장자리로 밀어내고, 그 빛이 림 라이트로 이어진다 */
        if (r.rim && kx > 0) { const hole = Math.max(0.01, (s.rs - 1.4) * kx); fxc.moveTo(s.x + hole, s.y); fxc.arc(s.x, s.y, hole, 0, 6.2832); fxc.clip('evenodd'); } else fxc.clip();
      }
      if (alpha > 0.003) drawSymbol(fxc, s.x, s.y, s.s, col, alpha);
      fxc.restore();
    }
  }
  if (r.rim) { drawWave(r, tau); drawRim(r, tau); }
  return true;
}

/* ── 10-3. H · I · J 그리기 ── */
function withGeo(g, fn) { const keep = bladeG; bladeG = g; try { fn(); } finally { bladeG = keep; } }
function drawLockup(r, col, alpha) {
  const sym = r.quick ? bladeG.quickSym : bladeG.sym;
  drawSymbol(fxc, sym.x, sym.y, sym.s, col, alpha); if (!r.quick) drawWordmark(fxc, col, alpha);
}
/* 창 한가운데를 기준으로 k배 하고, 그 가운데를 (x, y)로 옮긴다 */
function scaleAbout(x, y, k) { fxc.translate(x, y); fxc.scale(k, k); fxc.translate(-W / 2, -H / 2); }
/* H의 구. 가운데에서 켜져 머물다가 완만한 2차 베지에로 왼쪽 위 자리까지 간다. 크기는 지수로 줄어 멀어지는 속도가 고르다 */
function heroAt(r, tau) {
  const P = r.P, R0 = r.R0(), k = k01(tau - r.S0, P.fly[0], P.fly[1]);
  if (k <= 0) {
    if (r.span === 'full') return { x: W / 2, y: H / 2, r: lerp(Math.min(H * 0.21, W * 0.3), R0, easeIO(k01(tau, H_PRE.hold, H_PRE.settle))), lit: 1 };
    const on = clamp(tau / r.S0, 0, 1); return { x: W / 2, y: H / 2, r: R0 * lerp(0.95, 1, easeOut(on)), lit: smooth(0, 1, on) };
  }
  const e = lerp(smooth(0, 1, k), easeOut(k), k * 0.6), u = 1 - e, x0 = W / 2, y0 = H / 2;
  const qx = lerp(x0, homeC.x, 0.4), qy = lerp(y0, homeC.y, 0.78);
  return { x: u * u * x0 + 2 * u * e * qx + e * e * homeC.x, y: u * u * y0 + 2 * u * e * qy + e * e * homeC.y, r: Math.exp(lerp(Math.log(R0), Math.log(HOME_R), e)), lit: 1 };
}
function fxHero(r, tau) {
  const P = r.P, t = tau - r.S0;
  if (t < 0) return false;
  const k = k01(t, P.absorb[0], P.absorb[1]);
  if (k >= 1) return false;
  withGeo(geoH, () => {
    if (t < P.slit) { drawCarved(r, t, r.quick ? geoH.quickSym : geoH.sym); return; }
    /* 살짝 부풀었다가 구의 가운데로 빨려 든다. 자리와 크기는 이미 움직이기 시작한 구를 따라가며 그보다 더 빨리 줄어든다 */
    const o = heroAt(r, tau), pull = k * (1.9 * k - 0.9);
    fxc.save(); scaleAbout(o.x, o.y, lerp(1, 0.18, pull) * (o.r / r.R0())); drawLockup(r, WHITE, 1 - smooth(0.72, 1, k)); fxc.restore();
  });
  return true;
}
function fxPortal(r, tau) {
  const P = r.P, t = tau - r.S0, light = ST.theme === 'light';
  if (t < 0) return false;
  let drew = false, hole = -1;
  if (light && t >= P.portal[0] && t < P.portal[0] + P.portal[1]) {
    const k = k01(t, P.portal[0], P.portal[1]), rim = Math.hypot(W, H) / 2, soft = 0.04;
    hole = rim * 1.2 * lerp(k * k, easeIO(k), 0.5);
    const g = fxc.createRadialGradient(W / 2, H / 2, hole * (1 - soft), W / 2, H / 2, Math.max(1, hole));
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
    fxc.fillStyle = g; fxc.fillRect(0, 0, W, H); drew = true;
  }
  /* 라이트에서는 검은 구가 흰 바탕에 툭 나타나지 않게, 바탕색 한 겹이 걷히며 내려앉는다 */
  const ko = k01(t, P.orb[0], P.orb[1]);
  if (light && ko > 0 && ko < 1) { fxc.fillStyle = rgba(BG.light, 1 - smooth(0, 0.7, ko)); fxc.beginPath(); fxc.arc(homeC.x, homeC.y, 24, 0, 6.2832); fxc.fill(); drew = true; }
  const kz = k01(t, P.zoom[0], P.zoom[1]), alpha = 1 - smooth(0.35, 0.85, kz);
  if (alpha <= 0.003) return drew;
  withGeo(geoI, () => {
    const near = r.quick ? 1 : lerp(0.94, 1, easeOut(k01(t, 0, P.slit)));
    fxc.save(); scaleAbout(W / 2, H / 2, near * Math.pow(P.far, easeIO(kz)));
    if (t < P.slit) drawCarved(r, t, r.quick ? geoI.quickSym : geoI.sym); else drawLockup(r, WHITE, alpha);
    fxc.restore();
    /* 라이트에서 이미 밝아진 원 안쪽의 로고는 먹색으로 보인다 */
    if (light && kz > 0) {
      fxc.save();
      if (hole >= 0) { fxc.beginPath(); fxc.arc(W / 2, H / 2, hole * 0.98, 0, 6.2832); fxc.clip(); }
      scaleAbout(W / 2, H / 2, Math.pow(P.far, easeIO(kz))); drawLockup(r, OBSIDIAN, alpha); fxc.restore();
    }
  });
  return true;
}
const SILVER = [158, 162, 170];
function fxShutter(r, tau) {
  const P = r.P, t = tau - r.S0;
  if (t < 0) return false;
  const e = easeIO(k01(t, P.open[0], P.open[1]));
  if (e >= 1) return false;
  const px = 1 / fxDpr, mid = Math.round(H / 2), snap = v => Math.round(v / px) * px;
  const top = snap(mid * (1 - e)), bot = snap(mid + 1 + (H - mid - 1) * e);
  fxc.fillStyle = '#000'; fxc.fillRect(0, 0, W, top); fxc.fillRect(0, bot, W, H - bot);
  /* 선 뒤에서 나왔다가 선 뒤로 접힌다. 선이 곧 마스크의 경계다 */
  const up = 1 - Math.pow(1 - k01(t, P.rise[0], P.rise[1]), 4), fold = P.fold ? k01(t, P.fold[0], P.fold[1]) : 0, show = up * (1 - fold * fold * fold);
  if (show > 0.001) {
    const box = r.quick ? symBoxOf(bladeG.quickSym) : bladeG.lockBox, rest = top - 22 - (box.y + box.h), away = box.h + 24;
    fxc.save(); fxc.beginPath(); fxc.rect(0, 0, W, top); fxc.clip(); fxc.translate(0, rest + away * (1 - show)); drawLockup(r, WHITE, 1); fxc.restore();
    if (!r.quick) {
      fxc.save(); fxc.beginPath(); fxc.rect(0, bot, W, H - bot); fxc.clip();
      fxc.font = "500 14px 'Inter Tight', SUIT, sans-serif"; fxc.letterSpacing = '6.3px'; fxc.textAlign = 'center'; fxc.textBaseline = 'top'; fxc.fillStyle = 'rgba(255,255,255,.65)';
      fxc.fillText('SOLIO', W / 2 + 3.15, bot + 23 - 40 * (1 - show)); fxc.restore();
    }
  }
  /* 닫혀 있을 때는 가운데에서 양 끝으로 그어지는 선 하나, 열릴 때는 두 셔터의 끝에 붙은 선 둘이다 */
  const half = (W / 2) * easeIO(k01(t, 0, P.line));
  fxc.fillStyle = rgba(ST.theme === 'light' ? mix3(WHITE, SILVER, smooth(0, 0.12, e)) : WHITE, 1);
  if (e <= 0) fxc.fillRect(W / 2 - half, mid, half * 2, 1);
  else { if (top > 0) fxc.fillRect(0, top, W, 1); if (bot < H) fxc.fillRect(0, bot - 1, W, 1); }
  return true;
}

let fxDirty = true;
function drawFx(tau) {
  const active = run && run.fx && tau < run.end;
  if (!active && !fxDirty) return;
  fxc.setTransform(1, 0, 0, 1, 0, 0); fxc.clearRect(0, 0, fx.width, fx.height);
  fxc.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
  fxDirty = active ? run.fx(tau) !== false : false;
}

/* ── 11. 오늘 화면 펼침 ── */
let uiFinal = false;
/* E · G의 건축적 개방. 1px 선은 --line-k(0~1)로 그어지고, 선을 가진 칸의 글은 --rk로 따로 떠올라 선을 가리지 않는다 */
function clearArch() {
  for (const el of lineEls) { el.style.removeProperty('--line-k'); el.style.removeProperty('--rk'); }
  for (const el of sayLines) { el.style.clipPath = ''; el.style.transform = ''; }
  goBtn.style.removeProperty('--sheen');
}
/* I: 오늘 화면과 머리줄이 창 가운데(50% 48%)를 기준으로 함께 다가오며 초점이 맞는다. 끝나면 흔적 없이 지운다 */
function clearDepth() { for (const el of depthEls) { el.style.filter = ''; el.style.transformOrigin = ''; el.style.transform = ''; el.style.opacity = ''; } }
function drawDepth(tau) {
  const d = run.depth, k = k01(tau, d.start, d.dur);
  if (k >= 1) { clearDepth(); return; }
  const e = easeOut(k);
  for (const el of depthEls) {
    el.style.transformOrigin = `${(W * 0.5 - el.offsetLeft).toFixed(1)}px ${(H * 0.48 - el.offsetTop).toFixed(1)}px`;
    el.style.transform = `scale(${lerp(d.from, 1, e).toFixed(5)})`;
    el.style.filter = `blur(${(d.blur * (1 - e)).toFixed(2)}px)`;
    el.style.opacity = smooth(0, 0.6, k).toFixed(4);
  }
}
function drawArch(tau) {
  const { lines, say, reveal: rv } = run;
  lineEls.forEach((el, i) => {
    el.style.opacity = ''; el.style.transform = '';
    el.style.setProperty('--line-k', easeOut(k01(tau, lines.start + i * lines.stagger, lines.dur)).toFixed(4));
    el.style.setProperty('--rk', easeOut(k01(tau, rv.start + Number(el.dataset.r) * rv.stagger, rv.dur)).toFixed(4));
  });
  if (!say) return;
  sayEl.style.opacity = ''; sayEl.style.transform = '';
  sayLines.forEach((el, i) => {
    const k = k01(tau, say[i][0], say[i][1]), e = easeOut(k);
    el.style.clipPath = k >= 1 ? '' : `inset(-4% -3% ${lerp(104, -6, e).toFixed(2)}% -3%)`;
    el.style.transform = k >= 1 ? '' : `translateY(${(7 * (1 - e)).toFixed(2)}px)`;
  });
}
function drawUI(tau) {
  if (!run || tau >= run.end) {
    if (uiFinal) return;
    for (const el of revealEls) { el.style.opacity = ''; el.style.transform = ''; }
    clearArch(); clearDepth(); root.removeAttribute('data-arch');
    todayEl.style.transform = ''; glowEl.style.opacity = ST.theme === 'dark' ? '1' : '0';
    uiFinal = true; return;
  }
  uiFinal = false;
  const rv = run.reveal;
  for (const el of revealEls) {
    const i = Number(el.dataset.r), k = k01(tau, rv.start + i * rv.stagger, rv.dur), e = easeOut(k);
    el.style.opacity = k >= 1 ? '' : e.toFixed(4);
    el.style.transform = k >= 1 || (!rv.dx && !rv.dy) ? '' : `translate(${(rv.dx * (1 - e)).toFixed(2)}px,${(rv.dy * (1 - e)).toFixed(2)}px)`;
  }
  if (run.arch) drawArch(tau);
  if (run.depth) drawDepth(tau);
  if (run.sheen) goBtn.style.setProperty('--sheen', k01(tau, run.sheen[0], run.sheen[1]).toFixed(4));
  if (rv.scale) { const k = k01(tau, rv.scale.start, rv.scale.dur); todayEl.style.transform = k >= 1 ? '' : `scale(${lerp(rv.scale.from, 1, easeOut(k)).toFixed(5)})`; }
  else todayEl.style.transform = '';
  glowEl.style.opacity = ST.theme === 'dark' ? easeOut(k01(tau, run.glow.start, run.glow.dur)).toFixed(3) : '0';
}

/* ── 12. 판 돌리기 ── */
let run = null, frozen = AT !== null, lastReal = null, readySet = false;
function startRun({ still = false } = {}) {
  measureIfNeeded();
  run = buildRun(ST.mode, ST.span);
  run.t0 = vnow; run.next = 0; run.still = still;
  fxDirty = true; uiFinal = false;
  clearArch(); clearDepth(); root.toggleAttribute('data-arch', !!run.arch);
  advance(0);
  void scheduleSounds(run);
  renderInfo();
}
function advance(dv) {
  const target = vnow + dv;
  if (run) {
    const evs = run.events;
    while (run.next < evs.length && run.t0 + evs[run.next].at <= target) {
      const e = evs[run.next++];
      vnow = Math.max(vnow, run.t0 + e.at);
      e.fn();
    }
  }
  vnow = target;
  const tau = run ? vnow - run.t0 : Infinity;
  if (run && run.perFrame && !(run.settled && tau >= run.end)) run.perFrame(tau);
  flushOrb();
  if (skipPaint) return;
  drawFx(tau);
  drawUI(tau);
  if (ST.info) { const n = infoEl.querySelector('.now'); if (n) n.textContent = run ? `${Math.round(Math.min(tau, run.end))} ms` : ''; }
}
function loop(rt) {
  realRAF(loop);
  if (frozen) { lastReal = rt; return; }
  const dt = lastReal === null ? 1000 / 60 : Math.min(rt - lastReal, 64);
  lastReal = rt;
  advance(dt * ST.speed);
  if (!readySet) { readySet = true; window.__SOLIO_OPENING_READY = true; }
}
/* ?at=<ms>: 판 처음부터 60fps 간격으로 그 시각까지 그대로 밟아(구의 눈꺼풀 약속까지 차례대로 풀며) 정지한다 */
const yieldTask = (() => { const ch = new MessageChannel(), q = []; ch.port1.onmessage = () => q.shift()?.(); return () => new Promise(res => { q.push(res); ch.port2.postMessage(0); }); })();
async function simulateTo(at) {
  startRun({ still: true });
  const step = 1000 / 60;
  let lt = 0;
  skipPaint = true;
  try {
    while (lt < at - 1e-6) {
      const d = Math.min(step, at - lt);
      await yieldTask();
      skipPaint = lt + d < at - 1e-6;
      advance(d); lt += d;
    }
  } finally { skipPaint = false; }
  await yieldTask(); await yieldTask();
}

let measuredKey = '';
function measureIfNeeded() {
  const s = stageEl.getBoundingClientRect(), key = `${s.width}x${s.height}/${window.devicePixelRatio}`;
  if (key !== measuredKey) { measuredKey = key; measure(); }
}

/* ── 13. 설명 ── */
const INFO = {
  current: {
    title: '현재 솔리오(기준선)',
    say: '지금 앱 그대로입니다. 점 글자가 가운데서 흐려지는 동안 왼쪽 위에 작은 구가 따로 생겨, 두 움직임이 이어지지 않습니다.',
    refs: ['desktop/renderer/orb-signature.mjs 원문(15fps 줄 밀기, 460ms 정렬 + 400ms 머묾, 재진입 320 + 240ms)', 'desktop/renderer/orb-face-view.mjs arrive(): snap home, 반지름 5px, 700ms easeOut, 소리 없음'],
    files: ['바꾸지 않음(비교 기준)'],
  },
  a: {
    title: 'A 응축 수렴',
    say: '정본 퓨어 컷 SYNK가 점으로 또렷하게 맞물린 뒤, 사라지지 않고 왼쪽 위 구 한 점으로 빨려 들어갑니다. 글자와 구가 하나의 움직임으로 이어집니다.',
    refs: ['Apple Dynamic Island: 작은 점이 내용으로 커지고 다시 한 점으로 모이는 연속 변형', 'Nothing OS: 고른 간격 원형 도트 매트릭스 글자', 'Linear: 빠른 감속 곡선과 짧은 시차의 펼침'],
    files: ['desktop/renderer/orb-signature.mjs: 12-09 워드마크 도트 샘플링, 60fps 정렬과 응축 경로', 'desktop/renderer/orb-face-view.mjs arrive(): 반지름 3 → 13 → 14.2 → 13 곡선과 잔향', 'desktop/renderer/solio-today-oneclick.css: 대각선 시차 펼침'],
  },
  b: {
    title: 'B 1차(블레이드 컷)',
    say: '12-09 블레이드 패싯 심볼과 퓨어 컷 SYNK가 41도 빛 슬릿으로 드러나고, 심볼 자체가 왼쪽 위로 옮겨 가 실제 구가 됩니다.',
    refs: ['Awwwards SOTY 계열 마스크 리빌: 사선 슬릿과 1px 빛줄기', 'Motion.dev 문 열림: 잘라 여는 리빌과 깊이 개방', 'SYNK 12-09 정본: 41도 상승 사선의 블레이드 패싯'],
    files: ['새 파일 desktop/renderer/orb-blade.mjs: 슬릿 리빌과 심볼 → 구 모핑', 'desktop/renderer/orb-face-view.mjs arrive(): 심볼 자리와 크기를 따라가는 구', 'desktop/renderer/solio-today-oneclick.css: 0.986 → 1 깊이 개방'],
  },
  c: {
    title: 'C 살아 있는 착지',
    say: 'A의 응축 위에, 착지한 구가 노란 「지금 점검하기」를 먼저 바라보고 깜빡인 뒤 정면으로 돌아옵니다. 맞물림 틱과 착지 화음이 장면과 같은 박자에 울립니다.',
    refs: ['A의 세 레퍼런스', 'Teenage Engineering: 짧은 기계식 틱과 맑은 음 한 방울', 'Arc: 시선으로 다음 행동을 알려 주는 유도', 'Raycast: 다시 켤 때 0.45초 안에 작업 가능'],
    files: ['A의 세 파일', 'desktop/renderer/orb-sound.mjs: lock(1050Hz 톡)과 land(880 + 1318.51Hz) 악보', 'desktop/renderer/orb-face-view.mjs: 착지 뒤 setPointer 눈길 0.45초와 eyesWake'],
  },
  d: {
    title: 'D 1차(블레이드 리빙)',
    say: 'B의 블레이드 슬릿과 심볼 → 구 모핑에 C의 눈길 유도, 깜빡임, 공기음과 틱과 5도 화음, 0.45초 재진입을 합친 1차 제안입니다.',
    refs: ['B의 세 레퍼런스', 'C의 네 레퍼런스'],
    files: ['B의 세 파일', 'desktop/renderer/orb-sound.mjs: air(41도 공기음), lock, land 악보', 'desktop/renderer/orb-face-view.mjs: 착지 뒤 눈길과 깜빡임'],
  },
  e: {
    title: 'E 광학 조각',
    say: '어둠 속 로고 위로 얇은 조명이 한 번 지나가며 금속 조각처럼 드러나고, 글자가 하나씩 제자리에 맞물립니다. 화면은 선이 먼저 그어지고 제목이 두 박자로 올라오며 열립니다. B와 움직임만 견주도록 소리는 뺐습니다.',
    refs: ['Apple Pro 티타늄 키노트: 어두운 금속 면을 훑는 스튜디오 조명', 'Linear: 빠르게 그어지는 1px 선과 짧은 시차', 'SYNK 12-09 정본: 41도 사선'],
    files: ['새 파일 desktop/renderer/orb-blade.mjs: 글자 묶음, 자석 락인, 광학 조각, 접힘', 'desktop/renderer/orb-face-view.mjs arrive(): 심볼을 따라가는 구', 'desktop/renderer/solio-today-oneclick.css: 1px 선 긋기와 헤드라인 마스크'],
  },
  f: {
    title: 'F 림 라이트',
    say: '심볼의 흰 빛이 구의 가장자리로 밀려나 구를 한 바퀴 감으며 켭니다. 그 자리에서 조명이 화면을 훑고 노란 「지금 점검하기」를 스치면, 구가 단추를 바라보고 깜빡입니다.',
    refs: ['Apple Dynamic Island: 한 형태가 끊기지 않고 다른 형태로 이어지는 변형', '정밀 조명 점화: 한 점에서 시작해 테두리를 감는 빛', 'Arc: 시선으로 다음 행동을 알려 주는 유도'],
    files: ['새 파일 desktop/renderer/orb-blade.mjs: 베지에 이동, 림 라이트, 조명 파면', 'desktop/renderer/orb-face-view.mjs arrive(): 눈길, 깜빡임, 단추와 구의 반응', 'desktop/renderer/orb-sound.mjs: warmLand 화음', 'desktop/renderer/solio-today-oneclick.css: 노란 단추 광택'],
  },
  g: {
    title: 'G 시그니처(2차 제안)',
    say: 'E의 조명으로 깎아 낸 로고와 선이 그어지는 개방에, F의 림 라이트와 눈길을 한 호흡으로 이었습니다. 공기음, 크라운 틱, 따뜻한 화음이 같은 박자에 울립니다. 착지 뒤 구를 누르면 깜빡이며 답합니다.',
    refs: ['E의 세 레퍼런스', 'F의 세 레퍼런스', '시계 크라운과 카메라 셔터: 짧고 낮은 촉각음', '펠트 피아노: 부드러운 어택과 긴 여운'],
    files: ['E와 F의 파일', 'desktop/renderer/orb-sound.mjs: silkAir, crownTick, warmLand 악보'],
  },
  h: {
    title: 'H 3D 구 비행',
    say: '가운데의 큰 검정 구가 SYNK를 품었다가 왼쪽 위 제자리로 직접 날아갑니다. 처음 본 구와 오늘 화면에서 나를 보는 구가 끝까지 같은 하나입니다.',
    refs: ['Apple Dynamic Island: 한 물체가 끊기지 않고 제자리를 찾아가는 변형', 'Apple 제품 키노트: 어둠 속 한 물체와 가는 윤곽 빛', 'Arc: 시선으로 다음 행동을 알려 주는 유도'],
    files: ['desktop/renderer/orb-stage.mjs: 가운데에서 제자리로 가는 비행 자세', 'desktop/renderer/orb-face-view.mjs arrive(): 다이브 대신 비행, 눈길과 깜빡임', '새 파일 desktop/renderer/orb-blade.mjs: 구 위의 로고 각인과 흡수', 'desktop/renderer/orb-sound.mjs: silkAir, crownTick, warmLand', 'desktop/renderer/solio-today-oneclick.css: 0.95 → 1 개방'],
  },
  i: {
    title: 'I 공간 포털',
    say: '커다란 SYNK를 뚫고 안으로 들어가면, 깊은 곳에 흐려져 있던 오늘 화면이 눈앞으로 다가오며 초점이 맞습니다.',
    refs: ['영화의 줌스루 전환: 글자를 지나 다음 장면으로 들어가는 카메라', '카메라 피사계 심도: 흐린 배경에서 또렷한 피사체로 옮겨 가는 초점', 'Apple visionOS: 깊이로 나뉜 앞과 뒤'],
    files: ['새 파일 desktop/renderer/orb-blade.mjs: 로고 확대 통과와 밝은 바탕 열림', 'desktop/renderer/orb-face-view.mjs arrive(): 화면 초점과 구 안착', 'desktop/renderer/orb-sound.mjs: silkAir, crownTick, warmLand'],
  },
  j: {
    title: 'J 아키텍처 셔터',
    say: '한 줄의 수평선에서 위로 SYNK, 아래로 SOLIO가 갈라져 나오고, 검은 막 두 짝이 위아래로 열리며 준비를 마친 오늘 화면이 드러납니다.',
    refs: ['Polestar, Leica: 선 하나와 넓은 여백의 정적', '극장의 막: 준비된 무대를 한 번에 드러내는 개방', 'Linear: 빠르게 그어지는 1px 선'],
    files: ['새 파일 desktop/renderer/orb-shutter.mjs: 수평선, 거울 리빌, 셔터', 'desktop/renderer/orb-face-view.mjs arrive(): 셔터 뒤에서 구와 오늘 화면 준비', 'desktop/renderer/orb-sound.mjs: silkAir, crownTick, warmLand', 'desktop/renderer/solio-today-oneclick.css: 1px 선 긋기'],
  },
};
const SPAN_NAME = { full: '전체 오프닝', sig: 'SYNK 전환만', quick: '재진입 0.45초' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderInfo() {
  if (!ST.info || !run) return;
  const m = INFO[ST.mode];
  const extra = run.fam === 'a' && dotG ? `<p>점 ${dotG.count}개, 점 간격 ${dotG.pitch.toFixed(1)}px</p>` : '';
  infoEl.innerHTML = `<span class="now"></span><h3>${esc(m.title)}</h3><p>${esc(m.say)}</p>${extra}
    <h4>증명 레퍼런스</h4><ul>${m.refs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <h4>시간표: ${esc(SPAN_NAME[ST.span])}(ms, 판 시작이 0)</h4><table>${run.rows.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>
    <h4>실제 반영 때 바꿀 파일</h4><ul>${m.files.map(x => `<li><code>${esc(x)}</code></li>`).join('')}</ul>
    <h4>로고 원본</h4><ul><li>심볼: ${esc(LOGO.source.symbol)}</li><li>워드마크: ${esc(LOGO.source.wordmark)}</li></ul>`;
}

/* ── 14. 도크 ── */
function syncDock({ keepAt = false } = {}) {
  for (const b of dock.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === ST.mode));
  for (const b of dock.querySelectorAll('[data-span]')) b.setAttribute('aria-pressed', String(b.dataset.span === ST.span));
  const act = n => dock.querySelector(`[data-act="${n}"]`);
  act('speed').textContent = ST.speed === 1 ? '1.0×' : '0.4×';
  act('sound').textContent = ST.sound ? '소리 켜짐' : '소리 꺼짐';
  act('theme').textContent = ST.theme === 'dark' ? '다크' : '라이트';
  act('info').setAttribute('aria-pressed', String(ST.info)); act('info').setAttribute('aria-expanded', String(ST.info));
  root.dataset.theme = ST.theme;
  const u = new URL(location.href);
  u.searchParams.set('mode', ST.mode); u.searchParams.set('span', ST.span); u.searchParams.set('theme', ST.theme); if (!keepAt) u.searchParams.delete('at');
  history.replaceState(null, '', u);
}
function replay() { frozen = false; lastReal = null; startRun(); }
function act(name) {
  if (name === 'replay') return replay();
  if (name === 'speed') { ST.speed = ST.speed === 1 ? 0.4 : 1; syncDock(); return replay(); }
  if (name === 'sound') { ST.sound = !ST.sound; if (!ST.sound) hush(); else unlockAudio(); syncDock(); return; }
  if (name === 'theme') { ST.theme = ST.theme === 'dark' ? 'light' : 'dark'; syncDock(); measuredKey = ''; return replay(); }
  if (name === 'info') { ST.info = !ST.info; infoEl.hidden = !ST.info; syncDock(); renderInfo(); return; }
}
dock.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  unlockAudio();
  if (b.dataset.mode) { ST.mode = b.dataset.mode; syncDock(); return replay(); }
  if (b.dataset.span) { ST.span = b.dataset.span; syncDock(); return replay(); }
  if (b.dataset.act) act(b.dataset.act);
});
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('input,textarea,[contenteditable]')) return;
  const n = '12345'.indexOf(e.key);
  if (n >= 0) { unlockAudio(); ST.mode = DOCK_MODES[n]; syncDock(); replay(); e.preventDefault(); return; }
  if (e.code === 'Space' || e.key === ' ') { unlockAudio(); replay(); e.preventDefault(); }
});
/* F~J의 착지 뒤 교감: 노란 단추에 손이 오면 구가 단추를 바라보고, 구를 누르면 한 번 깜빡인다 */
const openingDone = () => !frozen && !!stage && !!run && vnow - run.t0 >= run.end;
let overGo = false;
goBtn.addEventListener('pointerenter', () => { overGo = true; if (openingDone() && run.touch) pointerButton(); });
goBtn.addEventListener('pointerleave', () => { overGo = false; });
hereOrb.addEventListener('click', async () => {
  if (!openingDone() || !run.touch) return;
  void stage.eyesWake();
  if (!'ghij'.includes(ST.mode) || !ST.sound) return;
  const c = audioCtx(); if (!c) return;
  try { if (c.state !== 'running') await c.resume(); crownTick(c, audio.out, 0, 0.03); } catch { /* 무시 */ }
});
/* 오프닝이 끝난 뒤에는 실제 앱처럼 구의 얼굴이 손이 있는 쪽을 본다 */
stageEl.addEventListener('pointermove', e => {
  if (frozen || !stage || (run && vnow - run.t0 < run.end)) return;
  if (overGo && run?.touch) return;
  const s = stageEl.getBoundingClientRect();
  stage.setPointer((e.clientX - s.left) / s.width, (e.clientY - s.top) / s.height);
});
new ResizeObserver(() => { root.style.setProperty('--dock-h', dock.getBoundingClientRect().height + 'px'); }).observe(dock);
window.addEventListener('resize', () => {
  if (!stage) return;
  measureIfNeeded();
  if (!run || vnow - run.t0 >= run.end) { restOrb(); stage.refreshHome(); }
  if (frozen) { fxDirty = true; uiFinal = false; drawFx(vnow - run.t0); drawUI(vnow - run.t0); }
});

/* ── 15. 시작 ── */
async function fontsReady() {
  try { await Promise.all([document.fonts.load('300 16px SUIT'), document.fonts.load('700 16px SUIT'), document.fonts.load('600 14px "Inter Tight"')]); await document.fonts.ready; } catch { /* 무시 */ }
}
async function init() {
  syncDock({ keepAt: AT !== null });
  infoEl.hidden = true;
  // 펼침 전 모습: 오늘 화면은 숨겨 둔다(처음 그리는 장이 덮어쓴다)
  for (const el of revealEls) el.style.opacity = '0';
  await Promise.all([loadLogos(), fontsReady()]);
  measureIfNeeded();
  createStage();
  if (AT !== null) {
    await simulateTo(AT);
    window.__SOLIO_OPENING_READY = true;
    realRAF(loop);
  } else {
    startRun();
    realRAF(loop);
  }
}
init().catch(err => { console.error(err); window.__SOLIO_OPENING_READY = true; });
