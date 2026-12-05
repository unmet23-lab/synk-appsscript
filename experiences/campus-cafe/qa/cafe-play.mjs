// 실제 브라우저로 7일을 끝까지 눌러 보는 화면 시험.
//   node experiences/campus-cafe/qa/cafe-play.mjs                 여섯 판(1440 한국어, 390 한국어, 390 영어, 1440 영어, 390 몽골어, 1440 몽골어)
//   node experiences/campus-cafe/qa/cafe-play.mjs --only 390-ko   한 판만
//   --headed                                                 브라우저 창을 띄워서
// 판마다 진짜 마우스로 누른다(Playwright가 누르기 전에 가림과 움직임을 확인한다). 콘솔 오류, 실패한 요청,
// 가로 넘침, 화면 밖 단추, 가려진 단추, 잘린 글, 낱말 중간에서 바뀐 줄, 휴대폰에서 40px보다 작은 단추를 세고,
// 하나라도 있으면 실패로 끝난다.
// 크롬이나 엣지가 깔려 있으면 그것을 쓴다.
// 캡처와 결과는 저장소 뿌리 .tmp/campus-cafe-qa/<시각>/<판>/에 남는다.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startServer } from './cafe-serve.mjs';
import { nextClick } from './cafe-next-click.mjs';
import { CONTENT } from '../core/cafe-content.mjs';
import { stepById } from '../core/cafe-engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..', '..');
const require = createRequire(import.meta.url);
const { 화면시험, 닫기 } = require('../../../tools/lib/화면시험.cjs');

// 워크트리에는 node_modules가 없을 수 있다. 그때는 같은 저장소의 본 작업본에서 찾는다.
function loadPlaywright() {
  const bases = [import.meta.url];
  try {
    const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: here, encoding: 'utf8' }).trim();
    bases.push(pathToFileURL(path.join(path.dirname(common), 'package.json')).href);
  } catch { /* git이 없으면 첫 자리만 본다 */ }
  for (const base of bases) {
    try { return createRequire(base)('playwright'); } catch { /* 다음 자리 */ }
  }
  throw new Error('playwright를 찾지 못했다. 저장소 뿌리에서 npm install을 한 뒤 다시 돌린다.');
}

const DESK = { viewport: { width: 1440, height: 900 } };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const RUNS = [
  {
    name: '1440-ko', ctx: DESK, lang: 'ko', seed: 11, shots: 'all',
    policy: { answers: 'right' },
    extras: [{ day: 4, phase: 'open', do: 'notebook' }, { phase: 'week', do: 'restart' }],
  },
  {
    name: '390-ko', ctx: PHONE, lang: 'ko', seed: 22, shots: 'all',
    policy: { answers: 'wrongFirst', fit: false, seat: 'group', mode: 'tap', secondFirst: true },
    extras: [
      { day: 2, phase: 'counter', do: 'idle' },
      { day: 3, phase: 'counter', do: 'reload' },
      { day: 5, phase: 'open', do: 'erase', who: 'park' },
    ],
  },
  {
    name: '390-en', ctx: { ...PHONE, reducedMotion: 'reduce' }, lang: 'en', seed: 33, shots: 'key',
    policy: { answers: 'wrong', skipWriting: true, skipSay: true },
    extras: [{ day: 3, phase: 'open', do: 'notebook' }],
  },
  {
    name: '1440-en', ctx: DESK, lang: 'en', seed: 44, shots: 'key',
    policy: { answers: 'wrongFirst', mode: 'speak' },
    extras: [{ day: 2, phase: 'open', do: 'lang' }],
  },
  // 몽골어 화면: 낱말이 길어 휴대폰에서 잘리거나 넘치기 쉬우므로 휴대폰 판은 모든 장면을 찍는다
  {
    name: '390-mn', ctx: PHONE, lang: 'mn', seed: 55, shots: 'all',
    policy: { answers: 'wrongFirst', mode: 'speak', secondFirst: true },
    extras: [{ day: 2, phase: 'counter', do: 'idle' }, { day: 3, phase: 'open', do: 'notebook' }, { day: 4, phase: 'open', do: 'lang' }],
  },
  {
    name: '1440-mn', ctx: DESK, lang: 'mn', seed: 66, shots: 'key',
    policy: { answers: 'right', fit: false },
    extras: [{ day: 2, phase: 'open', do: 'lang' }, { phase: 'week', do: 'restart' }],
  },
];

// 걸리면 실패로 세는 것: 콘솔 오류, 실패한 요청, 가로 넘침, 화면 밖 단추, 가려진 단추, 잘린 글, 낱말 중간에서 바뀐 줄, 손가락 기기의 40px 밑 단추, 고른 칸에서 벗어난 흰 알약,
// 상태와 다른 화면(모범 · 코치 · 말하기 상자가 안 보임), 흐름 문제
const KINDS = ['errors', 'failed', 'overflow', 'offscreen', 'occluded', 'clipped', 'split', 'small', 'jelly', 'mirror', 'problems'];
const RUN_MS = 8 * 60_000;
const STALL_MS = 12_000;

const sel = (k) => `[data-k="${k.replace(/["\\]/g, '\\$&')}"]`;

// 화면에서 한 번에 읽는 것: 상태, 누를 수 있는 단추, 가로 넘침, 화면 밖 단추, 가려진 단추
function snapshot() {
  const c = window.__cafe;
  if (!c || !window.__liveKeys) return { ready: false };
  const dialog = document.querySelector('dialog[open]');
  const scope = dialog || document;
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const sw = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
  const desc = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
  const live = [...scope.querySelectorAll('[data-k]')]
    .filter((e) => !e.disabled && !e.closest('[inert]') && !e.closest('[hidden]') && e.getClientRects().length);
  const box = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  // 붙박이 머리띠 밑으로 스크롤되어 들어간 단추는 가림이 아니라 스크롤이다
  const pinned = (n) => {
    for (let e = n; e && e !== document.documentElement; e = e.parentElement) {
      const p = getComputedStyle(e).position;
      if (p === 'fixed' || p === 'sticky') return e;
    }
    return null;
  };
  // 안쪽 스크롤 상자 밖으로 밀려난 단추도 가림이 아니라 스크롤이다
  const shownInScrollers = (el, r) => {
    for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const c = e.getBoundingClientRect();
      if (r.top < c.top - 1 || r.bottom > c.bottom + 1 || r.left < c.left - 1 || r.right > c.right + 1) return false;
    }
    return true;
  };
  const offscreen = [];
  const occluded = [];
  const small = [];
  // 손가락으로 누르는 기기에서만 누를 자리 크기를 본다(마우스로는 32px 단추도 넉넉하다)
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  for (const el of live) {
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) offscreen.push({ k: el.dataset.k, left: Math.round(r.left), right: Math.round(r.right) });
    // 누를 자리는 움직임(눌림 효과의 축소)과 상관없는 배치 크기로 잰다
    if (coarse && Math.min(el.offsetWidth, el.offsetHeight) < 40) small.push({ k: el.dataset.k, w: el.offsetWidth, h: el.offsetHeight });
    if (r.top >= 0 && r.bottom <= vh && r.left >= 0 && r.right <= vw && shownInScrollers(el, r)) {
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!hit || !(el === hit || el.contains(hit))) {
        const pin = hit ? pinned(hit) : null;
        occluded.push({ k: el.dataset.k, by: hit ? desc(hit) : null, under: !!pin && !pin.contains(el), at: box(r), byAt: hit ? box(hit.getBoundingClientRect()) : null });
      }
    }
  }
  // 고르는 줄의 흰 알약이 고른 칸에서 벗어났는지(글꼴이 늦게 오거나 화면을 눕힌 뒤)
  const jelly = [];
  for (const t of scope.querySelectorAll('[data-jelly]')) {
    const on = t.querySelector('.seg.on');
    const thumb = t.querySelector('.jelly');
    if (!on || !t.getClientRects().length || thumb.getAnimations().length) continue;
    const [a, b] = [thumb.getBoundingClientRect(), on.getBoundingClientRect()];
    const off = Math.max(Math.abs(a.left - b.left), Math.abs(a.right - b.right), Math.abs(a.top - b.top), Math.abs(a.bottom - b.bottom));
    if (off > 1.5) jelly.push({ k: t.dataset.jelly, off: Math.round(off * 10) / 10 });
  }
  // 고르는 칸의 글이 칸 끝에 닿거나 넘치는지(두 줄짜리 영어 칸)
  const inner = document.createRange();
  for (const seg of scope.querySelectorAll('[data-jelly] .seg')) {
    if (!seg.getClientRects().length) continue;
    inner.selectNodeContents(seg);
    const [a, b] = [inner.getBoundingClientRect(), seg.getBoundingClientRect()];
    const over = Math.max(b.top - a.top, a.bottom - b.bottom, b.left - a.left, a.right - b.right);
    if (over > -3) jelly.push({ k: seg.dataset.k, over: Math.round(over * 10) / 10 });
  }
  return {
    ready: true,
    jelly,
    state: c.state,
    dom: {
      model: !!scope.querySelector('.model'),
      isModel: !!scope.querySelector('.opt.is-model'),
      coach: !!scope.querySelector('.coach'),
      say: !!scope.querySelector('.say-box'),
      chrome: !!scope.querySelector('.chrome-chip'),
    },
    keys: window.__liveKeys(scope),
    dialog: !!dialog,
    overflow: sw > Math.ceil(vw) + 1 ? { sw, vw: Math.round(vw) } : null,
    offscreen,
    occluded,
    small,
  };
}

// 넘침을 숨기는 상자 밖으로 삐져나간 글(잘린 글)
function clippedText() {
  const out = [];
  const root = document.querySelector('dialog[open]') || document.getElementById('app');
  if (!root) return out;
  const own = (el) => [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
  for (const box of [root, ...root.querySelectorAll('*')]) {
    const cs = getComputedStyle(box);
    const hides = ['hidden', 'clip', 'auto', 'scroll'];
    const hx = hides.includes(cs.overflowX);
    const hy = hides.includes(cs.overflowY);
    const scrollY = cs.overflowY === 'auto' || cs.overflowY === 'scroll';
    const scrollX = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
    if (!hx && !hy && cs.textOverflow !== 'ellipsis') continue;
    const b = box.getBoundingClientRect();
    if (b.width <= 2 || b.height <= 2) continue; // 화면 읽기 전용 글
    const texts = own(box) ? [box] : [];
    for (const el of box.querySelectorAll('*')) if (own(el)) texts.push(el);
    for (const el of texts) {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue;
      const r = el === box ? { left: b.left, right: b.left + box.scrollWidth, top: b.top, bottom: b.top + box.scrollHeight } : el.getBoundingClientRect();
      // 상자 밖에 통째로 있는 글(좁은 화면에서 장면 가장자리가 잘려 안 보이는 메뉴판)은 잘린 글이 아니다
      const meets = r.right > b.left + 1 && r.left < b.right - 1 && r.bottom > b.top + 1 && r.top < b.bottom - 1;
      if (el !== box && !meets) continue;
      const outX = hx && !scrollX && (r.left < b.left - 1 || r.right > b.right + 1);
      const outY = hy && !scrollY && (r.top < b.top - 1 || r.bottom > b.bottom + 1);
      const ell = cs.textOverflow === 'ellipsis' && box.scrollWidth > box.clientWidth + 1;
      if (outX || outY || (el === box && ell)) {
        out.push({ text: own(el).slice(0, 40), box: `${box.tagName.toLowerCase()}.${String(box.className || '').trim().split(/\s+/).join('.')}`, axis: outX || ell ? 'x' : 'y' });
      }
    }
  }
  return out;
}

// 낱말 중간에서 줄이 바뀐 한국어와 몽골어(키릴 글자). 줄은 띄어쓰기에서만 바뀐다.
function splitWords() {
  const out = [];
  const root = document.querySelector('dialog[open]') || document.getElementById('app');
  if (!root) return out;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!/[가-힣Ѐ-ӿ]/.test(n.data) || !el || el.closest('svg') || !el.getClientRects().length) continue;
    const b = el.getBoundingClientRect();
    if (b.width <= 2 || b.height <= 2) continue; // 화면 읽기 전용 글
    for (const m of n.data.matchAll(/\S*[가-힣Ѐ-ӿ]\S*/g)) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const tops = [...range.getClientRects()].filter((r) => r.width > 0.5).map((r) => r.top);
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 4) out.push({ word: m[0].slice(0, 30), in: `${el.tagName.toLowerCase()}.${String(el.className || '').trim().split(/\s+/).join('.')}` });
    }
  }
  return out;
}

// 상태가 보여 주라는 것(모범, 코치, 말하기 상자, 칩 알림)이 화면에 실제로 있는지
function mirrorGaps(s, dom) {
  const gaps = [];
  const cur = s.current;
  if ((s.phase === 'counter' || s.phase === 'afterhours') && cur) {
    if (cur.finished) {
      if (cur.chrome && !dom.chrome) gaps.push('칩 알림이 안 보임');
    } else if (cur.say) {
      if (!dom.say) gaps.push('말하기 상자가 안 보임');
    } else {
      const step = stepById(cur.steps[cur.i], CONTENT);
      if (cur.model && !dom.model) gaps.push('모범 상자가 안 보임');
      if (cur.model && step?.type === 'pick' && !dom.isModel) gaps.push('모범 보기가 표시되지 않음');
      if (cur.coach && !dom.coach) gaps.push('코치 줄이 안 보임');
    }
  }
  if (s.phase === 'writing' && s.today.writing) {
    const open = Object.values(s.today.writing.blanks).some((b) => b.model && !b.done);
    if (open && !dom.model) gaps.push('글쓰기 모범이 안 보임');
  }
  return gaps;
}

async function ready(page) {
  await page.waitForFunction(() => !!window.__cafe, null, { timeout: 15_000 });
  await page.evaluate(async () => {
    window.__liveKeys = (await import(new URL('qa/cafe-next-click.mjs', location.href).href)).liveKeys;
  });
}

async function settle(page, limit = 2000) {
  await page.evaluate(async (ms) => {
    await document.fonts.ready;
    const t0 = performance.now();
    while (performance.now() - t0 < ms) {
      const busy = document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity);
      if (!busy) return;
      await new Promise((r) => setTimeout(r, 40));
    }
  }, limit);
}

async function shot(page, rec, name) {
  rec.n += 1;
  const file = path.join(rec.dir, `${String(rec.n).padStart(3, '0')}-${name}.png`);
  await page.waitForTimeout(120);
  await settle(page);
  await page.screenshot({ path: file, fullPage: true });
  rec.scenes.push(path.relative(repo, file).replaceAll('\\', '/'));
}

async function clickKey(page, k, timeout = 6000) {
  await page.locator(sel(k)).filter({ visible: true }).first().click({ timeout });
}

// 장면 이름: 「all」판은 날마다 단계마다 한 장, 「key」판은 첫날과 처음 보는 장면만
function scenesOf(s, run) {
  const out = [];
  const d = `d${s.day}`;
  if (run.shots === 'all' || s.day === 1) out.push(`${d}-${s.phase}`);
  const cur = s.current;
  if ((s.phase === 'counter' || s.phase === 'afterhours') && cur) {
    if (run.shots === 'all') out.push(`${d}-counter-${cur.conv}`);
    if (cur.react && !cur.model) out.push('react');
    if (cur.model) out.push('model');
    if (cur.say) out.push('say');
    if (cur.finished && cur.chrome) out.push('chrome');
  }
  if (s.phase === 'arrival' && s.arrival?.pair) out.push('pair');
  if (s.phase === 'afterhours') out.push('afterhours');
  if (s.phase === 'writing') {
    const w = s.today.writing;
    out.push(`writing-${w.task}`);
    if (Object.values(w.blanks).some((b) => b.model && !b.done)) out.push('writing-model');
  }
  if (s.phase === 'grant') out.push('grant');
  if (s.phase === 'shop' && s.unlocked?.terrace) out.push('shop-terrace');
  if (s.phase === 'week') out.push('week');
  return out;
}

async function doExtra(page, x, rec, url) {
  const log = (m) => console.log(`  [${rec.name}] ${m}`);
  switch (x.do) {
    case 'notebook':
      await clickKey(page, 'tool:notebook');
      await shot(page, rec, 'notebook');
      await clickKey(page, 'nb:close');
      log('단골 수첩 열고 닫음');
      break;
    case 'erase':
      await clickKey(page, 'tool:notebook');
      await settle(page);
      await clickKey(page, `erase:${x.who}`);
      await shot(page, rec, `notebook-erase-ask-${x.who}`);
      await clickKey(page, `erase:yes:${x.who}`);
      await shot(page, rec, `notebook-erased-${x.who}`);
      await clickKey(page, 'nb:close');
      {
        const m = await page.evaluate((who) => window.__cafe.state.memory[who] || null, x.who);
        if (m && (m.notes.length || m.visits)) rec.problems.push(`수첩에서 지운 ${x.who}의 기억이 남음`);
      }
      log(`${x.who} 기억 지움`);
      break;
    case 'idle':
      await page.waitForTimeout(1900);
      {
        const idle = await page.evaluate(() => !!window.__cafe.state.current?.idle);
        if (!idle) rec.problems.push('카운터에서 기다려도 「천천히 하세요」가 뜨지 않음');
      }
      await shot(page, rec, 'counter-idle');
      log('카운터에서 기다림 확인');
      break;
    case 'reload': {
      const pick = () => {
        const s = window.__cafe.state;
        return JSON.stringify({ day: s.day, phase: s.phase, conv: s.current?.conv, i: s.current?.i, attempt: s.current?.attempt, funds: s.funds });
      };
      const before = await page.evaluate(pick);
      await page.goto(`${url}?fast&qa&lang=${rec.lang}`);
      await ready(page);
      await settle(page);
      const after = await page.evaluate(pick);
      if (before !== after) rec.problems.push(`다시 열었더니 이어지지 않음: ${before} → ${after}`);
      await shot(page, rec, 'reloaded');
      log(`새로 고침 뒤 그대로 이어짐 ${after === before ? '✓' : '✗'}`);
      break;
    }
    case 'lang': {
      // 다른 두 말로 바꿔 찍고, 판의 말로 되돌린다. 바꿀 때마다 뜻 줄이 그 말을 따르는지 본다.
      for (const l of ['ko', 'en', 'mn'].filter((x) => x !== rec.lang).concat(rec.lang)) {
        await clickKey(page, `lang:${l}`);
        await settle(page);
        const seen = await page.evaluate(() => ({ lang: document.getElementById('app')?.dataset.lang, means: [...document.querySelectorAll('#app .mean, #app .sub')].map((el) => el.lang) }));
        const want = l === 'mn' ? 'mn' : 'en';
        if (seen.lang !== l) rec.problems.push(`언어를 ${l}로 바꿨는데 화면은 ${seen.lang}`);
        if (seen.means.some((x) => x && x !== want)) rec.problems.push(`${l} 화면에 ${want}가 아닌 뜻 줄: ${[...new Set(seen.means)].join(', ')}`);
        if (l !== rec.lang) await shot(page, rec, `lang-${l}`);
      }
      log('언어 바꿨다 되돌림');
      break;
    }
    case 'restart': {
      await clickKey(page, 'restart');
      await shot(page, rec, 'restart-ask');
      await clickKey(page, 'restart:yes');
      await settle(page);
      const s = await page.evaluate(() => ({ day: window.__cafe.state.day, phase: window.__cafe.state.phase }));
      if (s.day !== 1 || s.phase !== 'open') rec.problems.push(`처음부터 다시 했더니 ${s.day}일 ${s.phase}`);
      await shot(page, rec, 'restarted');
      log('처음부터 다시 시작 확인');
      break;
    }
    default:
      throw new Error(`모르는 덤 동작 ${x.do}`);
  }
}

function noteOnce(rec, list, item, key) {
  if (rec.seenIssue.has(key)) return;
  rec.seenIssue.add(key);
  list.push(item);
}

async function play(browser, url, run, outDir) {
  const rec = {
    name: run.name, lang: run.lang, dir: path.join(outDir, run.name), n: 0, scenes: [],
    errors: [], failed: [], overflow: [], offscreen: [], occluded: [], clipped: [], split: [], small: [], jelly: [], mirror: [], problems: [],
    seenIssue: new Set(), clicks: 0, days: [],
  };
  fs.mkdirSync(rec.dir, { recursive: true });
  const context = await browser.newContext({ ...run.ctx, locale: { ko: 'ko-KR', mn: 'mn-MN' }[run.lang] || 'en-US' });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') rec.errors.push(m.text()); });
  page.on('pageerror', (e) => rec.errors.push(String(e)));
  page.on('requestfailed', (r) => rec.failed.push(`${r.url()} ${r.failure()?.errorText || ''}`));
  page.on('response', (r) => { if (r.status() >= 400) rec.failed.push(`${r.status()} ${r.url()}`); });

  const t0 = Date.now();
  try {
    await page.goto(`${url}?new&seed=${run.seed}&fast&qa&lang=${run.lang}`);
    await ready(page);
    const seen = new Set();
    const extras = (run.extras || []).map((x) => ({ ...x, done: false }));
    let sig = '';
    let since = Date.now();
    let fails = 0;
    let lastDay = 0;
    for (;;) {
      if (Date.now() - t0 > RUN_MS) throw new Error(`한 판이 ${RUN_MS / 60000}분을 넘김`);
      const snap = await page.evaluate(snapshot);
      if (!snap.ready) { await page.waitForTimeout(50); continue; }
      const s = snap.state;
      if (s.day !== lastDay) {
        lastDay = s.day;
        rec.days.push({ day: s.day, at: Date.now() - t0 });
        console.log(`  [${run.name}] ${s.day}일째`);
      }

      if (snap.overflow) noteOnce(rec, rec.overflow, { day: s.day, phase: s.phase, ...snap.overflow }, `ov|${s.phase}`);
      for (const o of snap.offscreen) noteOnce(rec, rec.offscreen, { day: s.day, phase: s.phase, ...o }, `off|${o.k}`);
      for (const o of snap.small) noteOnce(rec, rec.small, { phase: s.phase, ...o }, `sm|${o.k.replace(/:\d+$/, '')}`);
      for (const o of snap.jelly) noteOnce(rec, rec.jelly, { phase: s.phase, ...o }, `je|${o.k}`);
      // 움직이는 중에 잠깐 겹친 것은 빼고, 멈춘 뒤 1초 넘게 계속 가려져 있으면 적고 찍어 둔다
      let occ = snap.occluded.filter((o) => !o.under && !rec.seenIssue.has(`oc|${o.k}`));
      for (let i = 0; occ.length && i < 4; i += 1) {
        await settle(page, 1500);
        await page.waitForTimeout(250);
        const again = (await page.evaluate(snapshot)).occluded || [];
        occ = again.filter((o) => !o.under && occ.some((p) => p.k === o.k));
      }
      for (const o of occ) {
        noteOnce(rec, rec.occluded, { day: s.day, phase: s.phase, ...o }, `oc|${o.k}`);
        await shot(page, rec, `occluded-${o.k.replace(/[^\w-]+/g, '_')}`);
      }

      for (const scene of scenesOf(s, run)) {
        if (seen.has(scene)) continue;
        seen.add(scene);
        await shot(page, rec, scene);
      }

      const x = extras.find((e) => !e.done && e.phase !== 'week' && (e.day == null || e.day === s.day) && e.phase === s.phase
        && (s.phase !== 'counter' || (s.current && !s.current.finished && !s.current.say && !s.current.idle)));
      if (x) {
        x.done = true;
        await doExtra(page, x, rec, url);
        continue;
      }

      if (snap.keys.includes('notice:ok')) {
        rec.problems.push(`알림이 떴음(${s.day}일 ${s.phase})`);
        await clickKey(page, 'notice:ok');
        continue;
      }

      const d = nextClick(s, snap.keys, run.policy);
      const now = JSON.stringify([s.phase, s.day, s.current?.i, s.current?.attempt, s.current?.say, snap.keys]);
      if (now !== sig) {
        sig = now;
        since = Date.now();
        // 새 화면마다 한 번 잘린 글을 센다. 끝난 판(한 주 마무리)과 홀처럼 기다리기만 하는 화면도 빠지지 않게 멈추기 전에 본다.
        const clip = await page.evaluate(clippedText);
        if (clip.length) {
          await settle(page, 1500);
          const again = await page.evaluate(clippedText);
          for (const c of again) noteOnce(rec, rec.clipped, { day: s.day, phase: s.phase, ...c }, `cl|${c.box}|${c.text}`);
        }
        for (const w of await page.evaluate(splitWords)) noteOnce(rec, rec.split, { day: s.day, phase: s.phase, ...w }, `sp|${w.in}|${w.word}`);
      }
      if (d.done) break;
      if (d.wait) {
        if (Date.now() - since > STALL_MS) throw new Error(`${s.day}일 ${s.phase}에서 ${STALL_MS / 1000}초 동안 누를 것이 없음: ${snap.keys.join(', ')}`);
        await page.waitForTimeout(40);
        continue;
      }

      if (mirrorGaps(s, snap.dom).length) {
        await settle(page, 1500);
        const again = await page.evaluate(snapshot);
        for (const g of mirrorGaps(again.state, again.dom)) {
          noteOnce(rec, rec.mirror, { day: again.state.day, phase: again.state.phase, gap: g }, `mi|${g}`);
          await shot(page, rec, `mirror-${rec.mirror.length}`);
        }
      }

      try {
        await clickKey(page, d.click);
        rec.clicks += 1;
        fails = 0;
      } catch (err) {
        fails += 1;
        if (fails >= 3) throw new Error(`「${d.click}」를 누르지 못함: ${String(err.message).split('\n').slice(0, 6).join(' / ')}`);
      }
    }

    // 끝난 판의 모습
    const end = await page.evaluate(() => {
      const s = window.__cafe.state;
      return { day: s.day, phase: s.phase, funds: s.funds, decor: s.decor, terrace: !!s.unlocked.terrace };
    });
    rec.end = end;
    if (end.phase !== 'week' || end.day !== 7) rec.problems.push(`7일을 다 마치지 못함: ${end.day}일 ${end.phase}`);
    for (const x of extras) {
      if (!x.done && x.phase === 'week') { x.done = true; await doExtra(page, x, rec, url); }
    }
    for (const x of extras) if (!x.done) rec.problems.push(`덤 동작을 못 해 봄: ${x.do}(${x.day ?? ''}일 ${x.phase})`);
  } catch (err) {
    rec.problems.push(String(err.message || err));
    try { await page.screenshot({ path: path.join(rec.dir, 'fail.png'), fullPage: true }); } catch { /* 이미 닫힘 */ }
  } finally {
    rec.ms = Date.now() - t0;
    await context.close().catch(() => {});
  }
  delete rec.seenIssue;
  return rec;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

화면시험({ 분: 25 }, async () => {
  const args = process.argv.slice(2);
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const runs = only ? RUNS.filter((r) => r.name === only) : RUNS;
  if (!runs.length) throw new Error(`그런 판이 없다: ${only} (있는 판: ${RUNS.map((r) => r.name).join(', ')})`);
  const outDir = path.join(repo, '.tmp', 'campus-cafe-qa', stamp());
  fs.mkdirSync(outDir, { recursive: true });

  const { chromium } = loadPlaywright();
  const { server, url } = await startServer(0);
  // 설치된 크롬이나 엣지를 먼저 쓴다. Playwright 묶음 브라우저는 판이 바뀌면 따로 받아야 해서 마지막에 본다.
  const headless = !args.includes('--headed');
  let browser = null;
  for (const channel of ['chrome', 'msedge', undefined]) {
    try {
      browser = await chromium.launch({ headless, timeout: 30_000, ...(channel ? { channel } : {}) });
      break;
    } catch (err) {
      if (channel === undefined) throw err;
    }
  }
  const results = [];
  try {
    for (const run of runs) {
      console.log(`▶ ${run.name} (${run.ctx.viewport.width}px, ${run.lang})`);
      const r = await play(browser, url, run, outDir);
      results.push(r);
      const bad = KINDS.filter((k) => r[k].length);
      console.log(`  ${bad.length ? '✗' : '✓'} ${(r.ms / 1000).toFixed(1)}초, 누름 ${r.clicks}번, 캡처 ${r.scenes.length}장`
        + `${r.end ? `, 끝 ${r.end.day}일 ${r.end.phase} 남은 돈 ${r.end.funds}` : ''}`);
      for (const k of bad) console.log(`    ${k} ${r[k].length}: ${JSON.stringify(r[k].slice(0, 4))}`);
    }
  } finally {
    await 닫기(browser);
    server.close();
  }
  fs.writeFileSync(path.join(outDir, '결과.json'), JSON.stringify(results, null, 2));
  const total = results.reduce((n, r) => n + KINDS.reduce((m, k) => m + r[k].length, 0), 0);
  console.log(`${total ? '✗' : '✓'} ${results.length}판, 걸린 것 ${total}건 → ${path.relative(repo, outDir).replaceAll('\\', '/')}`);
  if (total) process.exitCode = 1;
});
