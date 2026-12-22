// SYNK LEVEL 문(synk.im/level/). 여기서는 화면을 그리고 바꾸기만 한다. 셈은 lib/, 글은 content/copy.json이 맡는다.
// 문의 화면은 일곱이다: ask 물음, score 점수, plan 시험, check 10분 확인 들어가기, sound 소리 확인, quiz 문항, seat 시작할 곳.
// 4급 과정이 열리면 둘이 더 있다: today 오늘, study 15분 공부. 그리는 일은 study.mjs가 맡고, 오늘 화면에 처음 설 때 받아 온다.
// 사진(하늘과 앞 그림)은 화면이 바뀌어도 제자리에 있고, 하늘의 글과 흰 판만 바뀐다.
import calendarRaw from '../play-common/topik-calendar.json' with { type: 'json' };
import { readTopikCalendar, TOPIK_HOME } from '../play-common/topik-calendar.mjs';
import { chromeIntentOf, inAppOf, isAndroid } from '../mongle-app/lib/inapp.mjs';
import { button, go, h, icon, onward, quiet, quietLink } from './dom.mjs';
import { chooseLang, around, dayLong, dayOf, LANG_KEY, LANG_NAMES, LANG_SHORT, LANGS, nth, stepName, t } from './copy.mjs';
import { linkOf, MARK, merge, readHash } from './lib/carry.mjs';
import { answer, begin, canResume, loseSound, readSet, where } from './lib/check.mjs';
import { createReporter } from './lib/level-action.mjs';
import { choicesOf, COURSE, today } from './lib/plan.mjs';
import { createPlayer } from './lib/player.mjs';
import { PARTS, readPoint, scoreOf } from './lib/score.mjs';
import { across, cover, frame, LOOK, SHOT, TIP, road } from './lib/stage.mjs';
import { openStore } from './lib/store.mjs';
import { courseOf, readWeeks } from './lib/weeks.mjs';

/* global __SHOTS__, __CHECK__, __HELLO__, __WEEKS__, __UNITS__, __OPEN__ */ // 묶을 때 들어오는 지문 붙은 주소와 열두 주의 상태, 열린 단원이 있는지(tools/build-synk-level.mjs)

const $ = (id) => document.getElementById(id);
const app = $('app'), stage = $('stage'), back = $('back'), sky = $('sky'), pane = $('pane'), body = $('body'), dock = $('dock'), dialog = $('dialog'), toast = $('toast');
const wide = matchMedia('(min-width: 900px)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const EASE = 'cubic-bezier(.22,1,.36,1)';
const UA = navigator.userAgent;

const store = openStore();
const report = createReporter(store);
const player = createPlayer();
const calendar = readTopikCalendar(calendarRaw);
const weeks = readWeeks(__WEEKS__);
const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막혀도 이번 화면은 바뀐다 */ } } };

const saved = store.get();
const ui = {
  lang: chooseLang({ search: location.search, saved: keep.get(LANG_KEY), nav: navigator.language }),
  view: null, season: null, number: null, flat: false, // flat: 사진을 물리고 흰 바탕에 글만 둔 화면인지
  exam: saved.scores?.exam ?? 2, points: { 1: {}, 2: {} }, ibt: false, settle: 0,
  round: saved.plan?.round ?? null,
  set: null, setState: 'idle', run: saved.check, choice: null, swapped: false, heard: false, sound: true, stay: false, how: false,
};
if (saved.scores) for (const part of PARTS[saved.scores.exam]) ui.points[saved.scores.exam][part] = saved.scores[part];
const T = (id, vars) => t(ui.lang, id, vars);

// ── 이어 줄 곳 ──
const PLACES = {
  // 여기서 이미 정해진 앱을 함께 보낸다. 사전예약 쪽은 앱을 다시 묻지 않고 이메일 칸부터 보인다
  reserve: (from, app) => `/reserve/?from=${from}&app=${app}&lang=${ui.lang}`,
  expiry: () => `/study-abroad/topik-expiry/#${ui.lang}`,
  mock: () => `/korean/topik-mock/#${ui.lang}`,
  card: () => '/korean/name/',
  writing: () => '/world/?exam=topik2&practice=writing', // 손님도 쓰고, 첨삭은 그 앱의 로그인이 맡는다
};

// ── 사진 ──
const px = (n) => `${Math.round(n * 10) / 10}px`;
let spot = null;
/** 보이는 높이와 글의 높이를 재어 사진을 놓는다(셈은 lib/stage.mjs). 바뀌면 사진과 판과 숫자가 앞 자리에서 새 자리로 미끄러진다 */
function place() {
  const w = app.clientWidth, h = app.clientHeight, phone = !wide.matches, reading = ui.flat;
  if (!w || !h) return;
  const style = getComputedStyle(app), size = (name) => parseFloat(style.getPropertyValue(name)), text = leafIn() ? null : sky.firstElementChild;
  // 글이 위 띠에 닿지 않으려면 지붕선이 적어도 need까지는 내려와야 한다. 판은 그만큼 늘 비켜 준다(app.css의 max-height)
  // 공부하는 동안에는 물음마다 판의 높이가 달라져도 사진은 제자리에 둔다. 사진은 화면의 --still만큼 보이고 판은 그보다 낮아지지 않는다
  const still = phone && !reading && ui.view === 'study' ? h * size('--still') : 0;
  const need = Math.max(still * SHOT.sky, text?.matches('.n') ? size('--top') + 12 + text.offsetHeight + size('--rise') : text ? size('--top') + 18 + text.offsetHeight + size('--over') : 0);
  app.style.setProperty('--need', px(need));
  const top = reading ? size('--top') : h - pane.offsetHeight; // 판의 윗변(휴대폰)
  const seen = !phone || reading ? h : Math.max(top, still);
  const now = { w, h, top, phone, reading, kind: text?.className, ...frame({ w, h, seen, need, phone }) }, was = spot, { x, y, long, high } = now;
  spot = now;
  pane.style.minHeight = '';
  if (!phone && !reading) { const more = cover(now, pane.offsetTop, ui.season?.startsWith('room-') ? TIP[ui.season.slice(5)] ?? null : undefined); if (more) pane.style.minHeight = px(pane.offsetHeight + more); }
  app.style.setProperty('--fit', `${px(long)} ${px(high)}`);
  app.style.setProperty('--at', `${px(x)} ${px(y)}`);
  [...back.children].forEach(aim);
  app.style.setProperty('--hz', px(now.sky));
  const moves = was && !calm.matches && !document.hidden && phone && was.phone && was.w === w && was.h === h;
  stand(moves);
  if (!moves) return;
  const move = { duration: 420, easing: EASE };
  if (Math.abs(was.top - top) > 1) pane.animate([{ transform: `translateY(${px(was.top - top)})` }, { transform: 'none' }], move);
  if (reading || was.reading) return;
  const k = was.high / high;
  if (Math.abs(was.y - y) > 1 || Math.abs(k - 1) > 0.002) back.animate([{ transform: `translate(${px(was.x - x * k)},${px(was.y - y * k)}) scale(${k})` }, { transform: 'none' }], move);
  if (text?.matches('.n') && was.kind === now.kind && Math.abs(was.sky - now.sky) > 1) text.animate([{ transform: `translateY(${px(was.sky - now.sky)})` }, { transform: 'none' }], move);
}
/** 장소 사진은 방마다 보여 줄 물건이 있는 쪽을 가운데에 둔다 */
function aim(shot) { shot.style.backgroundPositionX = spot?.phone && shot.dataset.room ? px(across(spot, LOOK[shot.dataset.room])) : ''; }
// 첫 물음의 깃발 둘: 걸어가는 나는 「지금」, 손 흔드는 친구들은 「4급」. 이 둘이 있어 캠퍼스 사진이 물음의 답이 되는 길로 읽힌다.
// 다음 화면부터는 큰 숫자가 주인공이라 세우지 않는다
const flags = ['me', ''].map((name) => h('p', { class: `flag ${name}` }, h('b', {})));
const marks = h('div', { class: 'marks off', 'aria-hidden': 'true' }, flags);
back.after(marks);
let posts = null;
/** 두 깃발을 사진에 맞춰 세운다. 처음에는 차례로 떠오르고, 사진이 미끄러지면 함께 미끄러진다. 말이 길어 오른쪽 끝에 닿으면 뒤 깃발을 두 줄로 접는다 */
function stand(moves = false) {
  const was = posts, find = (two) => { flags[1].classList.toggle('two', two); return road(spot, { right: spot.phone ? spot.w : pane.offsetLeft, low: spot.phone ? spot.top : spot.h, wide: flags.map((x) => x.offsetWidth) }); };
  posts = ui.view === 'ask' && spot ? find(false) ?? find(true) : null;
  marks.classList.toggle('off', !posts);
  posts?.forEach(({ x, y }, i) => {
    flags[i].style.transform = `translate(${px(x)},${px(y)}) translateY(-100%)`;
    if (!was && !calm.matches && !document.hidden) flags[i].animate([{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }], { duration: 520, delay: 380 + i * 180, easing: EASE, fill: 'backwards' });
    else if (was && moves) flags[i].animate([{ translate: `${px(was[i].x - x)} ${px(was[i].y - y)}` }, { translate: '0 0' }], { duration: 420, easing: EASE });
  });
}
const SEASONS = { 3: 'april', 4: 'april', 5: 'may', 6: 'july', 7: 'july', 8: 'july', 9: 'july', 10: 'october', 11: 'october' };
const seasonOf = (ymd) => SEASONS[Number(ymd.slice(5, 7))] ?? 'winter';
const shots = new Map();
// 휴대폰은 화소가 촘촘해서 1200으로는 장소 사진이 흐리다. 계절의 사진은 원본이 작아 크게 보내도 같다
const shotOf = (name) => { const file = `${name}-${wide.matches || (name.startsWith('room-') && devicePixelRatio > 1.3) ? 2048 : 1200}.webp`; return `./img/${file}?v=${__SHOTS__[file]}`; };
/** 사진을 미리 받는다. 못 받으면 지금 사진을 그대로 둔다 */
function fetchSeason(name) {
  const src = shotOf(name);
  if (!shots.has(src)) shots.set(src, Object.assign(new Image(), { src }).decode().then(() => true, () => { shots.delete(src); return false; }));
  return shots.get(src);
}
/** 사진을 바꾼다. name은 계절이나 공부 화면의 장소(room-…)다. 못 받으면 보이는 사진(shown)의 이름으로 돌아가, 다음에 다시 받는다 */
let shown = null;
async function season(name) {
  if (ui.season === name) return;
  const first = ui.season === null;
  ui.season = name;
  const got = first || await fetchSeason(name);
  if (ui.season !== name) return;
  if (!got) { ui.season = shown; return; }
  shown = name;
  const old = [...back.children], fresh = h('div', { class: `shot ${name}` }), clear = () => old.forEach((el) => el.remove());
  if (name.startsWith('room-')) { fresh.style.backgroundImage = `url(${shotOf(name)})`; fresh.dataset.room = name.slice(5); aim(fresh); } // 계절의 사진은 app.css가 부른다
  back.append(fresh);
  if (first || calm.matches) return clear();
  fresh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-in-out' }).finished.then(clear, () => {});
}

// ── 하늘의 글 ──
const skyNote = h('p', { class: 'vh', role: 'status' });
/** 제목과 한 줄. 쉼표가 있으면 줄은 거기서 바뀐다(한국어). label은 제목 위의 작은 글 */
const question = (title, text, label) => speak('q', label ? h('p', { class: 'lab' }, label) : null, h('h1', { tabindex: '-1' }, title), text ? h('p', {}, text.split(/(?<=,) /).flatMap((part, i) => [i ? ' ' : null, h('span', { class: 'part' }, part)])) : null);
/** 하늘에 글 한 덩이를 세운다. 제목 h1이 하나 있어야 한다 */
function speak(kind, ...kids) {
  ui.number = null;
  clearTimeout(ui.sayLater);
  const q = h('div', { class: kind }, kids);
  sky.replaceChildren(q, skyNote);
  skyNote.textContent = '';
  return q;
}
/** 지면: 큰 화면에서 읽고 쓰는 글은 하늘 대신 왼쪽의 흰 종이에 선다(app.css의 .leaf). 같은 종이가 이미 서 있으면 건드리지 않아 읽던 자리가 남는다 */
const leafIn = () => sky.querySelector('.leaf');
const lay = (page) => { if (!page.isConnected) speak('leaf', page); };
/** 큰 숫자 하나. 같은 화면 안에서 값이 바뀌면 숫자가 굴러 새 값으로 간다. value가 글이면 낱말로 크게 쓴다 */
function number({ label = '', before = '', value, after = '' }) {
  ui.big = 'number';
  let n = sky.querySelector('.n');
  const fresh = !n, word = typeof value !== 'number';
  if (fresh) {
    n = h('div', { class: 'n' }, h('p', { class: 'lab' }), h('h1', { class: 'big', tabindex: '-1' }, h('span', { class: 'pre' }), h('strong', {}), h('span', {})));
    sky.replaceChildren(n, skyNote);
  }
  const [lab, big] = n.children, [pre, strong, post] = big.children;
  lab.textContent = label; lab.hidden = !label;
  pre.textContent = before; pre.hidden = !before;
  post.textContent = after; post.hidden = !after;
  big.classList.toggle('word', word);
  post.classList.toggle('tied', /^[-\u2011]/.test(after)); // 몽골어 「3-р」는 숫자에 붙는다
  const from = ui.number;
  ui.number = word ? null : value;
  if (word) { ui.roll = 0; strong.textContent = value; } else roll(strong, from ?? value, value);
  if (!fresh) place();
  clearTimeout(ui.sayLater);
  ui.sayLater = setTimeout(() => { skyNote.textContent = [label, `${before} ${value}${after}`.trim()].filter(Boolean).join('. '); }, 700);
}
/** 큰 급. 점수에서 급으로 바뀔 때는 숫자를 굴리지 않는다. 둘은 다른 것을 센 수다 */
function level(label, n) {
  if (ui.big !== 'level') ui.number = null;
  number({ label, ...around(ui.lang, 'lv', 'n', n) });
  ui.big = 'level';
}
function roll(el, from, to) {
  const mine = ui.roll = (ui.roll ?? 0) + 1;
  if (from === to || calm.matches || document.hidden) { el.textContent = to; return; }
  const start = performance.now(), span = Math.min(620, 260 + Math.abs(to - from) * 6);
  const step = (time) => {
    if (ui.roll !== mine) return;
    const p = Math.min(1, (time - start) / span), eased = 1 - (1 - p) ** 3;
    el.textContent = Math.round(from + (to - from) * eased);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ── 화면 바꾸기 ──
const head = (title) => h('div', { class: 'head' },
  h('button', { type: 'button', class: 'icon', 'aria-label': T('back'), onclick: goBack }, icon('back')),
  title ? h('h2', {}, title) : h('button', { type: 'button', class: 'say', tabindex: '-1', 'aria-hidden': 'true', onclick: goBack }, T('back')));

function goTo(view, { replace = false } = {}) {
  const i = (history.state?.i ?? 0) + (replace ? 0 : 1);
  history[replace ? 'replaceState' : 'pushState']({ view, i }, '', location.pathname + location.search);
  show(view, 1);
}
function goBack() {
  if ((history.state?.i ?? 0) > 0) { history.back(); return; }
  history.replaceState({ view: 'ask', i: 0 }, '', location.pathname + location.search);
  show('ask', -1);
}
/** 그 화면에 설 수 있는지. 못 서면 설 수 있는 가까운 화면 */
function allowed(view) {
  if (view === 'sound' && !ui.set) return 'check';
  if (view === 'quiz' && !(ui.set && ui.run && !where(ui.set, ui.run).over)) return 'check';
  if (view === 'seat' && !store.get().seat) return 'ask';
  if (view === 'study' && !lesson?.running()) return allowed('today');
  if (view === 'today' && !units.length) return store.get().plan ? 'plan' : 'ask';
  return view in VIEWS ? view : 'ask';
}
function show(wanted, dir = 0) {
  player.stop();
  swap(() => { ui.view = allowed(wanted); app.dataset.view = ui.view; draw(); }, dir);
}
/** 화면을 바꾸고(change) 앞 화면에서 새 화면으로 옮겨 가는 움직임을 보인다. dir은 나아가면 1, 돌아가면 -1, 0이면 움직이지 않는다 */
function swap(change, dir = 0) {
  const box = pane.getBoundingClientRect(), wasFlat = ui.flat, wasLeaf = leafIn(), wasNumber = Boolean(sky.querySelector('.n')), wasTitle = sky.querySelector('h1')?.textContent;
  change();
  place();
  body.scrollTop = 0;
  if (!dir) return;
  // 초점은 새 화면으로 옮긴다. 휴대폰에서 넣는 칸에 두면 자판이 먼저 올라오니 제목에 둔다. 써 넣는 물음(data-type)만은 바로 쓰게 한다
  const leaf = leafIn(), first = body.querySelector('[data-focus]') ?? sky.querySelector('[data-type]'), title = ((ui.flat || leaf) && (body.querySelector('[data-head]') ?? sky.querySelector('[data-head]'))) || sky.querySelector('h1');
  (first?.matches('input:not([data-type]),textarea') && !matchMedia('(hover: hover)').matches ? title : first ?? title)?.focus({ preventScroll: true });
  if (calm.matches) return;
  if (wide.matches) {
    const now = pane.getBoundingClientRect();
    // 긴 글에 들어서면 떠 있던 판이 그 자리에서 창 전체로 펴진다. 나올 때는 사진이 다시 떠오른다
    if (ui.flat && !wasFlat) pane.animate([{ clipPath: `inset(${px(box.top - now.top)} ${px(now.right - box.right)} ${px(now.bottom - box.bottom)} ${px(box.left - now.left)})` }, { clipPath: 'inset(0)' }], MOVE);
    else if (wasFlat && !ui.flat) stage.animate([{ opacity: 0 }, { opacity: 1 }], MOVE);
    else stretch(box, now);
    if (leaf && !wasLeaf) leaf.animate([{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }], MOVE);
  }
  for (const el of [body, dock]) el.animate([{ opacity: 0, transform: `translateX(${18 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE });
  const n = sky.querySelector('.n'), q = sky.querySelector('.q');
  // 큰 숫자는 처음 나올 때 캠퍼스 뒤에서 떠오른다. 앞 그림이 아랫부분을 가린다
  if (n && !wasNumber) {
    n.querySelector('strong').animate([{ transform: 'translateY(70%)' }, { transform: 'none' }], { duration: 780, easing: EASE });
    for (const el of n.querySelectorAll('.lab, span')) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 260, fill: 'backwards' });
  }
  if (q && q.querySelector('h1').textContent !== wasTitle) q.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: EASE });
}
const MOVE = { duration: 420, easing: EASE };
const stretch = (box, now) => { if (Math.abs(box.height - now.height) > 1) pane.animate([{ height: px(box.height) }, { height: px(now.height) }], MOVE); };
/** 같은 화면 안에서 판에 글이 더해질 때(풀이, 모범 답) 판이 새 높이로 늘어난다 */
function grow(change) {
  const box = pane.getBoundingClientRect();
  change();
  place();
  if (wide.matches && !ui.flat && !calm.matches) stretch(box, pane.getBoundingClientRect());
}
/** 지금 화면을 다시 그린다(말을 바꾸거나 값이 바뀌었을 때) */
function draw() {
  const made = VIEWS[ui.view]();
  ui.flat = Boolean(made.flat);
  app.toggleAttribute('data-read', ui.flat);
  app.toggleAttribute('data-leaf', Boolean(leafIn()));
  body.replaceChildren(...made.body.filter(Boolean));
  dock.replaceChildren(...(made.dock ?? []).filter(Boolean));
  made.fill?.();
  const top = $('top');
  if (!made.top) drawTop(); else if (top.firstChild !== made.top) top.replaceChildren(made.top); // 공부하는 동안에는 위 띠가 어디까지 했는지를 보여 준다
}
/** 말 고르기. 위 띠에 두고, 휴대폰의 오늘 화면에서는 메뉴에 둔다. 날마다 여는 화면이라 위 띠를 비운다 */
const langsInMenu = () => ui.view === 'today' && !wide.matches;
const langs = (names = wide.matches ? LANG_NAMES : LANG_SHORT) => h('div', { class: 'tools', role: 'group', 'aria-label': T('menu_lang') }, LANGS.map((code) => h('button', { type: 'button', class: 'lang', lang: code, 'aria-label': LANG_NAMES[code], 'aria-pressed': String(code === ui.lang), 'data-name': names[code], onclick: () => turnTo(code) }, names[code])));
function drawTop() {
  $('top').replaceChildren(
    h('a', { class: 'brand', href: '/', 'aria-label': 'SYNK' }, h('img', { src: '/assets/v13/img/synk-master-dark.svg', width: '64', height: '16', alt: '' }), h('b', {}, 'LEVEL')),
    h('div', { class: 'tools' },
      langsInMenu() ? null : langs(),
      h('button', { type: 'button', class: 'icon', 'aria-label': T('menu'), 'aria-haspopup': 'dialog', onclick: openMenu }, icon('menu'))));
}
function turnTo(code) {
  if (code === ui.lang) return;
  ui.lang = code; keep.set(LANG_KEY, code);
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) { url.searchParams.delete('lang'); history.replaceState(history.state, '', url.pathname + url.search); }
  player.stop();
  dress(); draw(); place();
  if (dialog.open) openMenu(); // 메뉴에서 바꿨으면 메뉴의 글도 바꾼다
}
function dress() {
  document.documentElement.lang = ui.lang;
  document.title = `${T('title')} | SYNK LEVEL`;
  document.querySelector('meta[name=description]').content = T('desc');
}
function say(text) {
  toast.textContent = text; toast.hidden = false;
  clearTimeout(ui.toastOff);
  ui.toastOff = setTimeout(() => { toast.hidden = true; }, 4200);
}
/** 기록을 남기고 보낼 행동을 보낸다. 저장이 막힌 브라우저면 한 번만 알린다 */
function save(patch) {
  store.set(patch);
  if (!store.kept && !ui.warned) { ui.warned = true; say(T('not_saved')); }
  report();
}

// ── 1. 물음 ──
function ask() {
  season('winter');
  question(T('ask_h'), T('ask_p'), T('ask_lab'));
  flags.forEach((x, i) => { x.firstChild.textContent = T(i ? 'mark_goal' : 'mark_now').replace(/\u00a0/g, ' '); });
  const rows = [['ask_score', () => goTo('score')], ['ask_check', () => { loadSet(); goTo('check'); }], ['ask_zero', () => { save({ seat: { at: 0, from: 'zero', when: Date.now() } }); goTo('seat'); }]];
  return { body: rows.map(([id, onclick]) => h('button', { type: 'button', class: 'pick', onclick }, h('div', {}, h('b', {}, T(id)), h('span', {}, T(`${id}_s`))), id === 'ask_zero' ? null : figure(T(`${id}_n`)), icon('next'))) };
}
/** 걸리는 시간과 하루 분량. 숫자만 크게(30 초, 60 분) */
function figure(text) {
  const [, big, unit] = /^(\d+)\s*(.*)$/.exec(text);
  return h('strong', {}, big, h('small', {}, unit));
}

// ── 고르는 줄: 회색 홈 하나에 고른 칸만 흰 알약 ──
function jelly(label, at, cells, more = '') {
  return h('div', { class: `seg ${more}`, role: 'radiogroup', 'aria-label': label, vars: { '--of': cells.length, '--at': at } }, h('i', {}),
    cells.map(({ kids, ...props }, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(i === at), ...props }, kids)));
}
/** 화면을 다시 그리고 알약을 앞 자리에서 옮긴다. 가는 쪽 끝이 먼저 닿고 뒤쪽 끝이 따라붙는다 */
function slide(redraw) {
  const spotOf = () => { const seg = body.querySelector('.seg') ?? leafIn()?.querySelector('.seg'); return seg && { pill: seg.firstElementChild, of: seg.children.length - 1, at: Number(seg.style.getPropertyValue('--at')) }; };
  const was = spotOf();
  redraw();
  const now = spotOf();
  if (!was || !now || was.at === now.at || calm.matches) return;
  const edge = (k) => `calc(4px + (100% - 8px) * ${k / now.of})`, lead = { duration: 220, easing: 'cubic-bezier(.3,.7,.3,1)' }, tail = { duration: 460, easing: 'cubic-bezier(.34,1.3,.5,1)' }, on = now.at > was.at;
  now.pill.animate([{ left: edge(was.at) }, { left: edge(now.at) }], on ? tail : lead);
  now.pill.animate([{ right: edge(now.of - 1 - was.at) }, { right: edge(now.of - 1 - now.at) }], on ? lead : tail);
}

// ── 2. 점수 ──
const result = () => scoreOf(ui.exam, ui.points[ui.exam]);
function score() {
  season('winter');
  fetchSeason('april');
  const parts = PARTS[ui.exam];
  const fields = parts.map((part, i) => {
    const input = h('input', { id: `p-${part}`, type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '3', placeholder: '0', enterkeyhint: i === parts.length - 1 ? 'done' : 'next', 'data-part': part, 'aria-describedby': 'told', oninput: typed, onkeydown: stepField, onfocus: (e) => e.target.select() });
    const point = ui.points[ui.exam][part];
    if (point !== null && point !== undefined) input.value = point;
    if (i === parts.findIndex((p) => ui.points[ui.exam][p] == null)) input.dataset.focus = '';
    return h('label', { class: 'field', for: `p-${part}` }, h('span', { class: 'name' }, T(`p_${part}`)), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { class: 'gap' }), h('i', {}), h('span', { class: 'note' })), input);
  });
  const other = 3 - ui.exam;
  return {
    fill: refresh,
    body: [head(T('score_h', { exam: T(`exam${ui.exam}`) })), h('div', { class: 'fields' }, fields),
      h('div', { class: 'ways' },
        h('button', { type: 'button', class: 'link', onclick: () => pickExam(other) }, T('score_other', { exam: T(`exam${other}`) }), icon('next')),
        h('button', { type: 'button', class: 'link', 'aria-expanded': String(ui.ibt), onclick: () => { ui.ibt = !ui.ibt; grow(draw); body.querySelector('[aria-expanded]').focus({ preventScroll: true }); } }, T('score_ibt'), icon('next'))),
      ui.ibt ? h('p', { class: 'fine' }, T('score_ibt_p')) : null,
      h('div', { class: 'told' }, h('p', { class: 'fine', id: 'told', role: 'status' }), h('p', { class: 'fine', id: 'safe' }, T('score_private')))],
    dock: [h('div', { id: 'act' })],
  };
}
function pickExam(exam) {
  ui.exam = exam;
  draw();
  body.querySelector('.field input')?.focus({ preventScroll: true });
}
function typed(e) {
  const input = e.target, part = input.dataset.part, value = readPoint(input.value);
  input.setAttribute('aria-invalid', String(Number.isNaN(value)));
  ui.points[ui.exam][part] = Number.isNaN(value) ? null : value;
  refresh();
  // 100까지라 두 자리가 11 이상이면 더 칠 것이 없다. 다음 칸으로 넘긴다
  if (e.inputType?.startsWith('insert') && (value >= 11 || value === 0 && input.value.length > 1)) nextField(input);
}
function nextField(input) {
  const all = [...body.querySelectorAll('.field input')], next = all[all.indexOf(input) + 1];
  if (next && next.value === '') next.focus();
}
function stepField(e) {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const all = [...body.querySelectorAll('.field input')], empty = all.find((el) => el.value === '');
  if (empty) empty.focus(); else dock.querySelector('.btn:not(:disabled)')?.click();
}
/** 적는 대로 다시 셈해 숫자, 줄, 안내, 단추를 바꾼다 */
function refresh() {
  if (ui.view !== 'score') return;
  const r = result(), points = ui.points[ui.exam], bad = Boolean(body.querySelector('[aria-invalid=true]')), empty = PARTS[ui.exam].every((p) => points[p] == null);
  for (const input of body.querySelectorAll('.field input')) {
    const field = input.closest('.field'), point = points[input.dataset.part], weak = r.goto === 'plan' && r.weakest === input.dataset.part, bar = field.querySelector('.bar');
    bar.style.setProperty('--v', (point ?? 0) / 100);
    if (weak) bar.style.setProperty('--l', r.left / 100); // 노란 칸은 하늘의 큰 숫자와 같은 점수다
    field.classList.toggle('weak', weak);
    field.querySelector('.note').textContent = weak ? T('r2_weak', { left: r.left }) : '';
  }
  $('told').textContent = bad ? T('score_bad')
    : !r.complete ? T('score_hint')
      : r.exam === 1 ? T(r.level === 2 ? 'r1_next2' : r.level === 1 ? 'r1_next1' : 'r1_below')
        : r.goto === 'check' ? T('r2_below') : r.goto === 'expiry' ? T('r2_done_p') : `${T(`p_${r.weakest}`)}: ${T('r2_weak', { left: r.left })}`;
  $('told').classList.toggle('vh', r.goto === 'plan'); // 막대 아래에 이미 보이는 말이라 읽어 주기만 한다
  $('safe').hidden = r.complete && r.goto !== 'plan'; // 결과를 글로 적을 때만 그 글에 자리를 내준다
  const act = {
    plan: () => [button(T('go_plan'), () => { settle(); goTo('plan'); })],
    check: () => [button(T('go_check'), () => { settle(); loadSet(); goTo('check'); })],
    seat: () => [button(T('go_seat'), () => { settle(); goTo('seat'); })],
    expiry: () => [go(T('r2_done_btn'), PLACES.expiry()), quiet(onward(T('r2_again')), () => { settle(); goTo('plan'); })],
  }[r.goto]?.() ?? [button(T('next'), null, { disabled: true })];
  const slot = dock.firstElementChild, name = `${r.goto}:${ui.lang}`;
  if (slot && slot.dataset.name !== name) { slot.dataset.name = name; slot.replaceChildren(...act); }
  // 숫자는 끝에 바꾼다. 숫자가 바뀌면 판과 사진의 자리를 다시 재는데, 그때 글과 단추가 다 있어야 한 번에 맞는다
  if (r.exam === 1 && !(r.complete && r.level)) { const { before, value, after } = around(ui.lang, 'r1_total', 'total', r.total); number({ label: before, value, after }); }
  else if (r.exam === 1) level(`${T('r1_label')}, ${T('r1_total', { total: r.total })}`, r.level);
  else if (r.goto === 'expiry') level(`${T('r2_now', { total: r.total, level: r.level })}. ${T('r2_done')}`, r.level);
  else {
    number({ label: empty ? T('score_first') : r.complete ? (r.level ? T('r2_now', { total: r.total, level: r.level }) : T('r2_total', { total: r.total })) : T('r2_total', { total: r.total }), ...around(ui.lang, 'r2_left', 'left', r.left) });
  }
  save({ scores: { exam: ui.exam, ...points } });
  clearTimeout(ui.settle);
  // 잠깐 멈추면 받은 자리로 본다. 「5」를 치고 「52」로 가는 사이의 셈은 세지 않는다
  if (r.complete) ui.settle = setTimeout(settle, 1500);
}
function settle() {
  clearTimeout(ui.settle);
  const r = result();
  if (r.seat && store.get().seat?.at !== r.seat) save({ seat: { at: r.seat, from: `score${r.exam}`, when: Date.now() } });
}

// ── 3. 시험 고르기 ──
function plan() {
  const course = courseOf(weeks, today()), done = store.get().done.length;
  const { start, list, pick } = choicesOf({ now: today(), opens: course.from, rounds: calendar?.pbt ?? [], left: COURSE.blocks - done });
  const top = head(T('plan_h'));
  if (!pick) {
    question(T('plan_h'));
    return { body: [head(), h('p', { class: 'lead' }, T('plan_none'))], dock: [go(T('plan_none_btn'), TOPIK_HOME, { target: '_blank', rel: 'noopener' }), quietLink(T('plan_mock'), PLACES.mock())] };
  }
  const picked = list.find((r) => r.round === ui.round && r.fits) ?? list.find((r) => r.round === pick);
  const choose = (r) => { ui.round = r.round; save({ plan: { round: r.round, start, blocks: r.blocks, at: Date.now() } }); };
  const kept = store.get().plan;
  if (kept?.round !== picked.round || kept.blocks !== picked.blocks) choose(picked);
  season(seasonOf(picked.exam));
  list.forEach((r) => fetchSeason(seasonOf(r.exam)));
  number({ label: T('plan_until', { date: dayOf(picked.exam, ui.lang) }), ...around(ui.lang, 'plan_big', 'min', picked.minutes) });
  const pickOne = (r) => { choose(r); slide(draw); body.querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); };
  const exams = jelly(T('plan_h'), list.indexOf(picked), list.map((r) => ({
    class: 'exam', disabled: !r.fits, 'data-focus': r === picked, onclick: () => pickOne(r),
    'aria-label': `${dayLong(r.exam, ui.lang)}, ${T('round', { n: nth(ui.lang, r.round), year: r.exam.slice(0, 4) })}, ${r.fits ? T('plan_min', { min: r.minutes }) : T('plan_late')}`,
    kids: [h('b', {}, dayOf(r.exam, ui.lang)), r.fits ? figure(T('plan_min_s', { min: r.minutes })) : h('span', {}, T('plan_late_s'))],
  })), 'exams');
  // 열두 주 가운데 어디까지 열렸는지. 여는 날이 지났는데 아직 못 연 때는 아무 말도 하지 않는다
  const rest = COURSE.weeks - course.open - course.soon, row = (n, name, says, on) => (n ? h('p', { class: on ? 'when on' : 'when' }, h('span', {}, T(name, { n })), ' ', h('b', {}, says)) : null);
  const says = course.open || course.opens ? h('div', { class: 'course' }, h('h3', {}, T('plan_course')),
    row(course.open, 'wk_first', T('plan_open_now'), true),
    row(course.soon, course.open ? 'wk_next' : 'wk_first', course.opens ? T('plan_open_soon', { date: dayOf(course.opens, ui.lang) }) : '', !course.open),
    row(rest, 'wk_rest', T('plan_rest'), false)) : null;
  return {
    body: [top, exams, h('button', { type: 'button', class: 'link', 'aria-haspopup': 'dialog', onclick: () => openBasis(picked, start) }, T('plan_info_h'), icon('next')), says],
    dock: course.open ? [button(T(done || store.get().now ? 'plan_go' : 'plan_start'), () => goTo('today')), quietLink(T('plan_mock'), PLACES.mock())]
      : [go(T('plan_notify'), PLACES.reserve('level-plan', 'world')), quietLink(T('plan_mock'), PLACES.mock())],
  };
}
/** 접수 날짜와 하루 분량을 셈한 법 */
function openBasis({ registerStart, registerEnd, minutes }, start) {
  const day = (ymd) => dayOf(ymd, ui.lang), part = (title, ...ids) => h('section', { class: 'basis' }, h('h3', {}, title), ids.map((id) => h('p', {}, T(id, { start: day(start) }))));
  open(T('plan_info_h'), [part(T('plan_reg_row', { from: day(registerStart), to: day(registerEnd) }), 'plan_info_reg', 'plan_info_asia'), part(T('plan_min', { min: minutes }), 'plan_info_day', 'plan_info_move', 'plan_info_72'), h('div', { class: 'acts' }, quiet(T('close'), shut))], { mid: true });
}

// ── 4. 10분 확인: 들어가기와 소리 ──
async function loadSet() {
  if (ui.set || ui.setState === 'loading') return;
  ui.setState = 'loading';
  try { const res = await fetch(__CHECK__); ui.set = res.ok ? readSet(await res.json()) : null; } catch { ui.set = null; }
  ui.setState = ui.set ? 'ready' : 'failed';
  if (ui.view === 'check') draw();
}
function check() {
  season('winter');
  if (ui.setState === 'idle') loadSet();
  question(T('check_h'));
  const inside = inAppOf(UA);
  const resume = ui.set && ui.run && canResume(ui.set, ui.run), unsure = ui.run && !ui.set;
  if (!location.hash.startsWith(MARK)) ui.how = false; // 사파리로 옮기는 법은 주소에 이어 하기가 붙어 있을 때만 맞는 말이다
  // 다른 앱 안에서 열렸으면 시작하기 전에 옮기기를 먼저 권한다. 하다가 옮기면 처음부터 다시 해야 한다. 하던 것이 있으면 이어 풀 수 있는지부터 본다
  if (inside && !ui.stay && !resume && !unsure) {
    const intent = isAndroid(UA) ? chromeIntentOf(carryLink()) : null;
    return { body: [head(), h('p', { class: 'lead' }, ui.how ? T('out_safari_p') : T('out_p'))],
      dock: [isAndroid(UA) ? intent && go(T('out_chrome'), intent) : ui.how ? null : button(T('out_safari'), () => { ui.how = true; history.replaceState(history.state, '', carryLink()); draw(); }), quiet(T('out_stay'), () => { ui.stay = true; dropHash(); draw(); })] };
  }
  if (ui.setState === 'failed') return { body: [head(), h('p', { class: 'lead', role: 'alert' }, T('load_fail'))], dock: [button(T('retry'), () => { ui.setState = 'idle'; draw(); })] };
  const ready = Boolean(ui.set);
  return {
    body: [head(), h('p', { class: 'lead' }, T('check_p'))],
    dock: resume ? [button(T('check_resume'), () => goTo('quiz')), quiet(T('check_restart'), () => { ui.run = null; save({ check: null }); goTo('sound'); })]
      : [button(ready ? T('check_start') : T('check_loading'), () => goTo('sound'), { disabled: !ready })],
  };
}
function sound() {
  season('winter');
  question(T('sound_h'));
  const start = (on) => { ui.run = begin(ui.set, on); ui.choice = null; save({ check: ui.run }); goTo('quiz', { replace: true }); };
  const yes = button(T('sound_yes'), () => start(true), { disabled: !ui.heard });
  return { body: [head(), playRow(__HELLO__, (how) => { if (how === 'ended') ui.heard = true; if (how === 'failed') say(T('sound_swap')); yes.disabled = !ui.heard; })], dock: [yes, quiet(T('sound_no'), () => start(false))] };
}
/** 소리 줄 하나. 누르면 나고, 나는 동안 누르면 멈춘다. 몇 번이든 다시 들을 수 있다 */
function playRow(url, after, cut) {
  const label = h('span', {}, T('sound_play'));
  const row = h('button', { type: 'button', class: 'play', 'data-play': true, 'data-focus': true, onclick: async () => {
    if (row.dataset.on) { player.stop(); return; }
    row.dataset.on = '1'; row.replaceChildren(icon('stop'), label);
    const how = await player.play(url, (p) => row.style.setProperty('--t', p), cut);
    delete row.dataset.on;
    row.style.setProperty('--t', 0);
    if (how === 'ended') label.textContent = T('sound_replay');
    row.replaceChildren(icon('play'), label);
    after?.(how);
  } }, icon('play'), label);
  return row;
}

// ── 5. 문항 ──
function quiz() {
  season('winter');
  const at = where(ui.set, ui.run);
  const item = ui.set.items.get(at.id), done = ui.choice !== null;
  question(T('check_h'));
  const leave = () => { say(T('check_quit')); goBack(); };
  const lost = (how) => { if (how !== 'failed' || ui.view !== 'quiz') return; ui.run = loseSound(ui.set, ui.run); ui.choice = null; ui.swapped = true; save({ check: ui.run }); draw(); };
  const list = h('div', { class: 'choices', role: 'radiogroup', 'aria-labelledby': 'ask' }, item.choices.map((text, i) => h('button', { type: 'button', class: 'choice', role: 'radio', 'aria-checked': String(ui.choice === i), 'data-choice': String(i), onclick: () => mark(i) }, h('i', {}, String(i + 1)), h('span', {}, text))));
  return {
    flat: true,
    body: [h('div', { class: 'quiz', lang: 'ko' },
      h('div', { class: 'steps', lang: ui.lang }, h('button', { type: 'button', class: 'icon', 'aria-label': T('close'), onclick: leave }, icon('close')), h('div', { class: 'run', 'aria-hidden': 'true' }, h('i', { vars: { '--t': (at.step - 1) / at.of } })), h('span', { class: 'of' }, `${at.step} / ${at.of}`)),
      ui.swapped ? h('p', { class: 'swap', lang: ui.lang, role: 'status' }, T('sound_swap')) : null,
      item.audio ? h('div', { lang: ui.lang }, playRow(`./${item.audio}`, lost)) : null,
      item.passage ? h('div', { class: 'paper' }, item.passage.split('\n').map(paperLine)) : null,
      h('p', { class: 'ask', id: 'ask', tabindex: '-1' }, item.question), list)],
    dock: [quiet(T('check_dunno'), () => next(null)), button(T('next'), () => next(ui.choice), { disabled: !done, id: 'next' })],
  };
}
/** 지문 한 줄. 안내문의 이름은 가운데에, 점이나 (가)로 시작하는 줄은 둘째 줄이 글에 맞게 */
function paperLine(line) {
  if (/^[[〈].*[\]〉]$/.test(line)) return h('p', { class: 'name' }, line);
  const [, sign, rest] = /^([·•]|\([가-힣]\))\s*(.+)$/.exec(line) ?? [];
  return sign ? h('p', { class: 'item' }, h('span', {}, sign), h('span', {}, rest)) : h('p', {}, line);
}
function mark(i) {
  ui.choice = i;
  for (const el of body.querySelectorAll('.choice')) el.setAttribute('aria-checked', String(Number(el.dataset.choice) === i));
  $('next').disabled = false;
}
function next(choice) {
  player.stop();
  ui.run = answer(ui.set, ui.run, choice); ui.choice = null; ui.swapped = false;
  const at = where(ui.set, ui.run);
  if (at.over) {
    ui.run = null;
    save({ check: null, seat: { at: at.seat, from: 'check', when: Date.now(), unheard: at.unheard } });
    goTo('seat', { replace: true });
    return;
  }
  save({ check: ui.run });
  const bar = Number(body.querySelector('.run i')?.style.getPropertyValue('--t') ?? 0);
  draw();
  body.scrollTop = 0;
  const fill = body.querySelector('.run i'), to = fill.style.getPropertyValue('--t');
  if (!calm.matches) {
    fill.animate([{ transform: `scaleX(${bar})` }, { transform: `scaleX(${to})` }], { duration: 420, easing: EASE });
    for (const el of body.querySelectorAll('.quiz > :not(.steps)')) el.animate([{ opacity: 0, transform: 'translateX(18px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE });
  }
  body.querySelector('.ask')?.focus({ preventScroll: true });
}

// ── 6. 시작할 곳 ──
const SEATS = [0, 1, 2, 3, 4];
function seat() {
  const { at, unheard } = store.get().seat, course = courseOf(weeks, today());
  season('winter');
  if (at === 5) number({ label: T('seat_h'), value: T('seat_big5') });
  else if (at === 0) number({ label: T('seat_h'), value: T('lv0') });
  else level(T('seat_h'), at);
  const soon = !course.open && course.opens ? { date: dayOf(course.opens, ui.lang) } : null;
  const text = (at === 3 || at === 4) && soon ? T(`seat_${at}_soon`, soon) : T(`seat_${at}`);
  const move = (to) => { save({ seat: { at: to, from: 'pick', when: Date.now() } }); draw(); body.querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); };
  const mock1 = (kind) => go(T('seat_mock1'), PLACES.mock(), { class: kind }), mock2 = (kind) => (kind ? go(T('seat_mock2'), PLACES.mock(), { class: kind }) : quietLink(T('seat_mock2'), PLACES.mock()));
  const MAIN = 'btn', name = ui.lang === 'mn'; // 이름을 한글로 만드는 쪽은 몽골어로만 되어 있다
  const docks = {
    0: () => (name ? [go(T('seat_card'), PLACES.card()), quietLink(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle'))] : [go(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle'))]),
    1: () => [go(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle')), name ? quietLink(T('seat_card'), PLACES.card()) : null],
    2: () => [mock1(MAIN), quietLink(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle'))],
    3: () => (course.open ? [button(T('seat_try4'), () => goTo('today')), mock2()] : [mock2(MAIN), quiet(onward(T('go_plan')), () => goTo('plan'))]),
    4: () => [button(T('go_plan'), () => goTo('plan')), course.open ? quiet(onward(T('seat_try4')), () => goTo('today')) : mock2()],
    5: () => [mock2(MAIN)],
  };
  return {
    body: [head(text.split('\n')[0]), h('p', { class: 'fine' }, text.split('\n')[1]), unheard ? h('p', { class: 'fine' }, T('seat_listen', { n: unheard })) : null,
      h('div', { class: 'stairs', role: 'radiogroup', 'aria-label': T('seat_h') }, SEATS.map((k) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(k === at), vars: { '--k': k }, onclick: () => k !== at && move(k) }, h('i', {}), h('span', {}, k ? stepName(ui.lang, k) : T('lv0'))))),
      h('p', { class: 'fine' }, T('seat_move'))],
    dock: docks[at](),
  };
}

const VIEWS = { ask, score, plan, check, sound, quiz, seat, today: () => (lesson ? lesson.today() : waiting()), study: () => lesson.study() };

// ── 7. 4급 과정: 오늘과 15분 공부 ──
const units = weeks.filter((w) => w.state === 'open').map((w) => w.unit);
const examOf = (round) => calendar?.pbt.find((r) => r.round === round)?.exam ?? null;
const unitFile = async (name) => { const res = await fetch(__UNITS__[name]); if (!res.ok) throw new Error(name); return res.json(); };
let lesson = null, bringing = null;
/** 공부 화면의 코드와 글, 단원을 받는다. 문만 보는 사람은 받지 않는다. 열린 단원이 없으면 묶음에도 들어가지 않는다 */
async function bring() {
  bringing = 'now';
  try {
    const [made, ...data] = await Promise.all([__OPEN__ ? import('./study.mjs') : null, ...units.map(unitFile)]);
    lesson = made.createStudy({
      ui, T, store, player, calm, wide, EASE, body, dock, sky, save, report, say, season, seasonOf, fetchSeason, question, speak, lay, number, jelly, slide, draw, show, swap, grow, goTo, goBack, playRow, paperLine, examOf,
      units: data, weekOf: (unit) => weeks.find((w) => w.unit === unit)?.week,
      openDialog: open, shut: () => dialog.close(), notify: () => go(T('plan_notify'), PLACES.reserve('level-plan', 'world')), writing: (label) => h('a', { class: 'link', href: PLACES.writing(), target: '_blank', rel: 'noopener' }, label, icon('next')),
    });
  } catch { bringing = 'failed'; }
  if (ui.view === 'today') show('today');
}
/** 받는 동안과 못 받았을 때의 오늘 화면. 못 받은 코드는 같은 쪽에서 다시 받지 못하는 브라우저가 있어 쪽을 새로 연다 */
function waiting() {
  const exam = examOf(store.get().plan?.round), failed = bringing === 'failed';
  season(exam ? seasonOf(exam) : 'winter');
  question(T('today_h'));
  if (!bringing) bring();
  return {
    body: [h('p', { class: 'lead', role: failed ? 'alert' : null }, T(failed ? 'load_fail' : 'check_loading'))],
    dock: failed ? [button(T('retry'), () => { if (navigator.onLine) location.reload(); else say(T('offline')); })] : [],
  };
}

// ── 창: 메뉴, 옮기기, 지우기, 이어 받기 ──
function open(name, kids, { mid = false, onclose } = {}) {
  dialog.className = mid ? 'mid' : '';
  dialog.setAttribute('aria-label', name);
  dialog.replaceChildren(...[mid && h('h2', { tabindex: '-1' }, name), ...kids].filter(Boolean));
  dialog.onclose = () => { onclose?.(); };
  if (!dialog.open) dialog.showModal();
}
const shut = () => dialog.close();
const outside = ({ clientX: x, clientY: y }, { left, right, top, bottom }) => x < left || x > right || y < top || y > bottom;
dialog.addEventListener('click', (e) => { if (e.target === dialog && outside(e, dialog.getBoundingClientRect())) shut(); }); // 창 안쪽의 여백을 눌러도 target은 dialog다
const row = (label, onclick) => h('button', { type: 'button', class: 'row', onclick }, label, icon('next'));

function openMenu() {
  open(T('menu'), [
    langsInMenu() ? h('div', { class: 'row' }, h('span', {}, T('menu_lang')), langs(LANG_NAMES)) : null,
    ...(ui.view === 'today' && lesson ? lesson.menu().map(([name, onclick]) => row(name, onclick)) : []),
    ui.view === 'ask' ? null : row(T('menu_home'), () => { shut(); goTo('ask'); }),
    row(T('menu_carry'), openCarry),
    row(T('menu_reset'), openReset),
    h('a', { class: 'row', href: '/privacy/' }, T('menu_privacy'), icon('next')),
    h('p', { class: 'fine' }, store.kept ? T('saved_here') : T('not_saved')),
  ]);
}
function carryLink() {
  const url = new URL(location.pathname, location.href);
  url.searchParams.set('lang', ui.lang);
  return linkOf(url.href, store.get());
}
function openCarry() {
  const href = carryLink(), intent = inAppOf(UA) && isAndroid(UA) ? chromeIntentOf(href) : null;
  const url = h('input', { class: 'url', type: 'text', readonly: true, value: href, 'aria-label': T('carry_h'), onfocus: (e) => e.target.select() });
  const copy = button(T('carry_copy'), async () => {
    try { await navigator.clipboard.writeText(href); } catch { url.focus(); url.select(); try { if (!document.execCommand('copy')) return; } catch { return; } }
    copy.textContent = T('carry_copied');
  });
  open(T('carry_h'), [h('p', { class: 'lead' }, inAppOf(UA) ? T('carry_out') : T('carry_p')), url, h('div', { class: 'acts' }, intent ? go(T('out_chrome'), intent) : null, copy, quiet(T('close'), shut))], { mid: true });
}
function openReset() {
  open(T('menu_reset'), [h('p', { class: 'lead' }, T('reset_ask')), h('div', { class: 'acts' }, button(T('reset_yes'), () => {
    store.clear();
    Object.assign(ui, { exam: 2, points: { 1: {}, 2: {} }, round: null, run: null, choice: null, heard: false, ibt: false });
    shut(); goTo('ask');
  }), quiet(T('reset_no'), shut))], { mid: true });
}
const dropHash = () => { if (location.hash) history.replaceState(history.state, '', location.pathname + location.search); };
/** 이어 하기 주소로 왔을 때. 언제나 한 번 묻고, 고르면 주소에서 지운다 */
function receive() {
  if (!location.hash.startsWith(MARK)) return false;
  const theirs = readHash(location.hash);
  const joined = theirs ? merge(store.get(), theirs) : null;
  if (!joined?.news) { dropHash(); return false; }
  const n = joined.data.done.length, came = joined.data.done.filter((x) => !store.get().done.includes(x)).sort().at(-1);
  const yes = () => { dropHash(); save({ ...joined.data, ...(came ? { moved: came.slice(0, 3) } : {}) }); ui.round = joined.data.plan?.round ?? null; shut(); goTo(home(), { replace: true }); };
  // 같은 휴대폰에서 크롬으로 옮길 때도 온다. 「다른 기기」라고 말하지 않고 물음을 바로 제목으로 보인다
  open(n ? T('carry_ask', { n }) : T('carry_ask0'), [h('div', { class: 'acts' }, button(T('carry_yes'), yes), quiet(T('carry_no'), shut))], { mid: true, onclose: dropHash });
  return true;
}

// ── 자판과 단축키 ──
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || dialog.open || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const n = Number(e.key);
  if (e.key === 'Escape' && ui.view !== 'ask') { goBack(); return; }
  if (ui.view === 'study' || ui.view === 'today') { if (lesson?.key(e)) e.preventDefault(); return; }
  if (ui.view === 'ask' && n >= 1 && n <= 3) { e.preventDefault(); body.querySelectorAll('.pick')[n - 1].click(); return; }
  if (ui.view === 'plan' && n >= 1 && n <= 3) { const el = body.querySelectorAll('.exam')[n - 1]; if (el && !el.disabled) el.click(); return; }
  if (ui.view === 'quiz' && n >= 1 && n <= 4) { mark(n - 1); return; }
  if (ui.view === 'quiz' && e.key === 'Enter' && !e.target.closest?.('a, button:not(.choice)')) { e.preventDefault(); const go = $('next'); if (!go.disabled) go.click(); return; }
  if (e.key === ' ' && ['quiz', 'sound'].includes(ui.view) && !(e.target instanceof HTMLButtonElement)) { const p = body.querySelector('[data-play]'); if (p) { e.preventDefault(); p.click(); } return; }
  if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    const group = e.target.closest?.('[role=radiogroup]');
    if (!group) return;
    const all = [...group.querySelectorAll('[role=radio]:not(:disabled)')], at = all.indexOf(e.target), to = all[(at + (['ArrowDown', 'ArrowRight'].includes(e.key) ? 1 : -1) + all.length) % all.length];
    if (to) { e.preventDefault(); const index = [...group.querySelectorAll('[role=radio]')].indexOf(to); to.click(); (body.querySelectorAll('[role=radiogroup] [role=radio]')[index] ?? to).focus(); }
  }
});

// ── 창 크기: 자판이 올라오면 보이는 만큼만 쓴다 ──
function fit() {
  const view = window.visualViewport;
  if (view && Math.abs(view.scale - 1) > 0.01) return; // 손으로 키워 보는 중에는 건드리지 않는다
  const high = Math.round(view?.height ?? innerHeight), writing = document.activeElement, typing = (writing instanceof HTMLInputElement || writing instanceof HTMLTextAreaElement) && !wide.matches && high < innerHeight - 120;
  app.style.setProperty('--vh', `${high}px`);
  app.style.setProperty('--vt', `${Math.round(view?.offsetTop ?? 0)}px`);
  app.classList.toggle('typing', typing);
  if (typing && body.contains(writing)) (writing.closest('.field, .slot') ?? writing).scrollIntoView({ block: writing instanceof HTMLTextAreaElement ? 'nearest' : 'center' });
}
window.visualViewport?.addEventListener('resize', fit);
window.visualViewport?.addEventListener('scroll', fit);
addEventListener('resize', fit);
wide.addEventListener('change', () => { player.stop(); const name = ui.season; ui.season = null; back.replaceChildren(); spot = null; season(name); draw(); place(); });
const sizes = new ResizeObserver(() => place());
sizes.observe(app); sizes.observe(pane);

addEventListener('popstate', (e) => { if (dialog.open) shut(); show(e.state?.view ?? 'ask', -1); });
addEventListener('hashchange', () => { receive(); });
addEventListener('offline', () => say(T('offline')));
addEventListener('pagehide', () => player.stop());

/** 다시 왔을 때 설 화면: 고른 시험, 하던 확인, 시작할 곳 차례로 본다 */
function home() {
  const { plan: p, seat: s, check: c, done, now } = store.get();
  if (c) return 'check';
  if (units.length && (done.length || now)) return 'today';
  if (s && s.at !== 4) return 'seat';
  if (p) return 'plan';
  return s ? 'seat' : 'ask';
}
dress(); fit();
const from = allowed(history.state?.view ?? home()); // 하던 공부를 새로 고치면 오늘 화면부터 선다. 되돌아갈 자리에도 그 화면을 적는다
history.replaceState({ view: from, i: history.state?.i ?? 0 }, '', location.href);
show(from);
place();
receive();
report();
document.documentElement.dataset.ready = '1';
