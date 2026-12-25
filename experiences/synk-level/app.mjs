// SYNK LEVEL 문(synk.im/level/). 여기서는 화면을 그리고 바꾸기만 한다. 셈은 lib/, 글은 content/copy.json이 맡는다.
// 문의 화면은 일곱이다: ask 물음, score 점수, plan 시험, check 10분 확인 들어가기, sound 소리 확인, quiz 문항, seat 시작할 곳.
// 4급 과정이 열리면 둘이 더 있다: today 오늘, study 15분 공부. 그리는 일은 study.mjs가 맡고, 오늘 화면에 처음 설 때 받아 온다.
// 사진(하늘과 앞 그림)은 화면이 바뀌어도 제자리에 있고, 하늘의 글과 흰 판만 바뀐다.
import calendarRaw from '../play-common/topik-calendar.json' with { type: 'json' };
import { readTopikCalendar, TOPIK_HOME } from '../play-common/topik-calendar.mjs';
import { chromeIntentOf, inAppOf, isAndroid } from '../mongle-app/lib/inapp.mjs';
import { button, go, h, icon, onward, quiet, quietLink } from './dom.mjs';
import { chooseLang, around, dayLong, dayOf, glue, LANG_KEY, LANG_NAMES, LANG_SHORT, LANGS, nth, stepName, t } from './copy.mjs';
import { atCheck, linkOf, MARK, merge, readHash } from './lib/carry.mjs';
import { answer, begin, canResume, loseSound, readSet, where } from './lib/check.mjs';
import { createReporter } from './lib/level-action.mjs';
import { choicesOf, COURSE, localDay, today } from './lib/plan.mjs';
import { createPlayer } from './lib/player.mjs';
import { PARTS, readPoint, scoreOf } from './lib/score.mjs';
import { across, cover, frame, LOOK, RIM, TIP, road } from './lib/stage.mjs';
import { homeOf, KEY, keptPlan, openStore } from './lib/store.mjs';
import { openBlanks, splitAfter } from './lib/text.mjs';
import { courseOf, readWeeks } from './lib/weeks.mjs';

/* global __SHOTS__, __CHECK__, __HELLO__, __WEEKS__, __UNITS__, __OPEN__, __THINGS__ */ // 묶을 때 들어오는 지문 붙은 주소와 열두 주의 상태, 열린 단원이 있는지, 그 단원의 말마다의 공통 번호(tools/build-synk-level.mjs)

const $ = (id) => document.getElementById(id);
const app = $('app'), stage = $('stage'), back = $('back'), sky = $('sky'), pane = $('pane'), body = $('body'), dock = $('dock'), dialog = $('dialog'), toast = $('toast');
const wide = matchMedia('(min-width: 900px)');
const still = matchMedia('(prefers-reduced-motion: reduce)'), calm = { get matches() { return still.matches || me?.calm() === true; } }; // 다른 SYNK 앱에서 움직임을 줄이셨으면 여기서도 줄인다
const EASE = 'cubic-bezier(.22,1,.36,1)';
const UA = navigator.userAgent;
// 사파리는 7일 동안 열지 않은 쪽의 기록을 지운다. 아이폰과 아이패드의 모든 브라우저와 맥의 사파리가 그렇다. 아이패드의 사파리는 제 이름을 맥이라고 적는다
const FORGETS = /iP(hone|ad|od)/.test(UA) || /Macintosh.*Version\/.*Safari\//.test(UA);

const store = openStore();
const me = globalThis.SynkMe?.start('level'); // SYNK 앱들이 함께 쓰는 상자(play-common/me). 못 받았으면 이 앱의 기록만으로 지금처럼 연다
const report = createReporter(store);
const player = createPlayer();
const calendar = readTopikCalendar(calendarRaw);
const weeks = readWeeks(__WEEKS__);
const keep = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막혀도 이번 화면은 바뀐다 */ } }, drop(k) { try { localStorage.removeItem(k); } catch { /* 저장이 막힌 곳에는 지울 것도 없다 */ } } };

const saved = store.get();
const ui = {
  lang: chooseLang({ search: location.search, saved: me?.lang() ?? keep.get(LANG_KEY), nav: navigator.language }),
  view: null, season: null, number: null, flat: false, rise: false, // flat: 사진을 물리고 흰 바탕에 글만 둔 화면인지. rise: 그 흰 바탕이 사진 위의 제목 아래에서 시작해, 밀면 사진을 덮고 올라오는지
  exam: saved.scores?.exam ?? 2, points: { 1: {}, 2: {} }, ibt: false, settle: 0,
  set: null, setState: 'idle', run: saved.check, choice: null, swapped: false, heard: false, sound: true, stay: false, how: false,
};
if (saved.scores) for (const part of PARTS[saved.scores.exam]) ui.points[saved.scores.exam][part] = saved.scores[part];
ui.told = JSON.stringify(ui.points[ui.exam]); // 함께 쓰는 상자에 이미 남긴 점수. 다시 보시기만 했는데 새로 알려 주신 것처럼 적지 않는다
const T = (id, vars) => t(ui.lang, id, vars);
if (!keep.get(LANG_KEY) && LANGS.includes(new URLSearchParams(location.search).get('lang'))) keep.set(LANG_KEY, ui.lang); // 몽골어 링크로 처음 온 사람은 다음에 주소만 치고 들어와도 몽골어다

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
  const w = app.clientWidth, h = app.clientHeight, phone = !wide.matches, reading = ui.flat && !ui.rise;
  if (!w || !h) return;
  const style = getComputedStyle(app), size = (name) => parseFloat(style.getPropertyValue(name)), text = leafIn() ? null : sky.firstElementChild;
  // 글이 위 띠에 닿지 않으려면 지붕선이 적어도 need까지는 내려와야 한다. 판은 그만큼 늘 비켜 준다(app.css의 max-height)
  // 공부하는 동안에는 물음마다 판의 높이가 달라져도 사진은 제자리에 둔다. 사진은 화면의 --still만큼 보이고 판은 그보다 낮아지지 않는다. 지붕선은 그 --rest 높이다
  const still = phone && !reading && ui.view === 'study' ? h * size('--still') : 0;
  const need = Math.max(still * size('--rest'), text?.matches('.n') ? size('--top') + 12 + text.offsetHeight + size('--rise') : text ? size('--top') + 18 + text.offsetHeight + size('--over') : 0);
  app.style.setProperty('--need', px(need));
  const open = need + (still - need) * 0.36; // 읽는 글의 흰 종이가 시작하는 높이. 제목과 종이 사이로 그 방의 물건이 보인다
  app.style.setProperty('--open', px(open));
  const top = reading ? size('--top') : ui.rise ? open : h - pane.offsetHeight; // 판의 윗변(휴대폰)
  const seen = !phone || reading ? h : Math.max(top, still);
  const shot = back.lastElementChild, room = shot?.dataset.room; // 새 사진이 스며드는 동안 앞 사진은 제자리에 남는다
  const now = { w, h, top, phone, reading, shot, kind: text?.className, ...frame({ w, h, seen, need, phone, lift: still > 0, rim: RIM[room] }) }, was = spot, { x, y, long, high } = now;
  spot = now;
  pane.style.minHeight = '';
  if (!phone && !reading) { const more = cover(now, pane.offsetTop, room ? TIP[room] ?? null : undefined); if (more) pane.style.minHeight = px(pane.offsetHeight + more); }
  shot?.style.setProperty('--fit', `${px(long)} ${px(high)}`);
  shot?.style.setProperty('--at', `${px(phone && room ? across(now, LOOK[room]) : x)} ${px(y)}`); // 장소 사진은 방마다 보여 줄 물건이 있는 쪽을 가운데에 둔다
  app.style.setProperty('--hz', px(now.sky));
  const moves = was && !calm.matches && !document.hidden && phone && was.phone && was.w === w && was.h === h;
  stand(moves);
  if (!moves) return;
  const move = { duration: 420, easing: EASE };
  if (Math.abs(was.top - top) > 1) pane.animate([{ transform: `translateY(${px(was.top - top)})` }, { transform: 'none' }], move);
  if (reading || was.reading || was.shot !== shot) return;
  const k = was.high / high;
  if (Math.abs(was.y - y) > 1 || Math.abs(k - 1) > 0.002) back.animate([{ transform: `translate(${px(was.x - x * k)},${px(was.y - y * k)}) scale(${k})` }, { transform: 'none' }], move);
  if (text?.matches('.n') && was.kind === now.kind && Math.abs(was.sky - now.sky) > 1) text.animate([{ transform: `translateY(${px(was.sky - now.sky)})` }, { transform: 'none' }], move);
}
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
  if (name.startsWith('room-')) { fresh.style.backgroundImage = `url(${shotOf(name)})`; fresh.dataset.room = name.slice(5); } // 계절의 사진은 app.css가 부른다
  back.append(fresh);
  if (spot) place();
  if (first || calm.matches) return clear();
  fresh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-in-out' }).finished.then(clear, () => {});
}

// ── 다른 SYNK 앱에서 알려 주신 것 ──
const blank = () => { const { seat: placed, check: going, done, now } = store.get(); return !(placed || going || done.length || now); };
/** 이 앱의 기록이 아직 없을 때 골라 두는 시작할 곳. 누르시기 전에는 기록에 적지 않는다 */
const given = () => (blank() ? me?.seat('시작 자리') ?? null : null);
/** 골라 둔 까닭 한 줄과 되돌리기. 달라진 그 자리 곁에 둔다 */
const because = (hint, then) => h('p', { class: 'fine because' }, h('span', {}, glue(ui.lang, hint.why(ui.lang))), ' ', h('button', { type: 'button', class: 'link', onclick: () => { hint.undo(); then(); } }, me.words(ui.lang).undo));
/** 알려 주신 것으로 지금 이 화면이 달라진다면 여기서도 쓸지 한 번만 여쭌다. 화면이 다 선 뒤에, 다른 창이 떠 있지 않을 때 묻는다. 카드가 늦게 떠도 그새 화면이 바뀌었으면 내지 않는다 */
function wonder(slots, then) {
  const { drawn } = ui, same = () => ui.drawn === drawn && !dialog.open;
  clearTimeout(ui.wonderLater);
  if (me && me.sharing() === null) ui.wonderLater = setTimeout(() => me.invite({
    slots: Object.fromEntries(Object.entries(slots).map(([name, fits]) => [name, (v) => same() && fits(v)])), lang: () => ui.lang, foot: 'menu',
    done: (yes) => { if (yes) (same() ? then : again)(); },
  }), 700);
}
const again = () => { draw(); place(); };
/** 지금 화면을 다시 그린다. 그새 다른 창에서 기록을 지우시거나 함께 쓰기를 끄셔서 이 화면에 설 까닭이 없어졌으면, 설 수 있는 화면으로 간다 */
const renew = () => { if (allowed(ui.view) === ui.view) again(); else show(ui.view); };

// ── 하늘의 글 ──
const skyNote = h('p', { class: 'vh', role: 'status' });
/** 제목과 한 줄. 쉼표가 있으면 줄은 거기서 바뀐다(한국어). label은 제목 위의 작은 글 */
const question = (title, text, label) => speak('q', label ? h('p', { class: 'lab' }, label) : null, h('h1', { tabindex: '-1' }, title), text ? h('p', {}, splitAfter(text, /(,) /g).flatMap((part, i) => [i ? ' ' : null, h('span', { class: 'part' }, part)])) : null);
/** 하늘에 글 한 덩이를 세운다. 제목 h1이 하나 있어야 한다 */
function speak(kind, ...kids) {
  ui.number = null;
  clearTimeout(ui.sayLater);
  const q = h('div', { class: kind }, kids);
  sky.replaceChildren(q, skyNote);
  app.toggleAttribute('data-leaf', kind === 'leaf');
  skyNote.textContent = '';
  return q;
}
/** 지면: 큰 화면에서 읽고 쓰는 글은 하늘 대신 왼쪽의 흰 종이에 선다(app.css의 .leaf). 같은 종이가 이미 서 있으면 건드리지 않아 읽던 자리가 남는다 */
const leafIn = () => sky.querySelector('.leaf');
const lay = (page) => { if (!sky.contains(page)) speak('leaf', page); };
/** 지면은 왼쪽에서 들어오고, 할 일을 마치면 왼쪽으로 비켜 사진을 내준다. 비켜나는 종이는 하늘의 글 뒤에 있다. was는 바꾸기 전의 지면과 그 너비, 밀어 둔 자리 */
function turnLeaf({ leaf: was, wide: width, top }) {
  const now = leafIn();
  if (now && !was) now.animate(ASIDE, MOVE);
  if (!was || now) return;
  was.inert = true; was.style.width = px(width);
  sky.before(was);
  if (was.firstElementChild) was.firstElementChild.scrollTop = top; // 옮겨 심으면 밀어 둔 자리가 처음으로 돌아간다
  was.animate(ASIDE, { ...MOVE, direction: 'reverse' }).finished.then(() => was.remove(), () => was.remove());
}
const leafNow = () => { const leaf = leafIn(); return { leaf, wide: leaf?.offsetWidth, top: leaf?.firstElementChild.scrollTop }; };
/** 큰 숫자 하나. 같은 화면 안에서 값이 바뀌면 숫자가 굴러 새 값으로 간다. value가 글이면 낱말로 크게 쓴다 */
function number({ label = '', before = '', value, after = '' }) {
  ui.big = 'number';
  let n = sky.querySelector('.n');
  const fresh = !n, word = typeof value !== 'number';
  if (fresh) {
    n = h('div', { class: 'n' }, h('p', { class: 'lab' }), h('h1', { class: 'big', tabindex: '-1' }, h('span', { class: 'pre' }), h('strong', {}), h('span', {})));
    sky.replaceChildren(n, skyNote);
    app.removeAttribute('data-leaf');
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
  ui.at = i; // 지금 화면이 뒤로 가기 기록의 몇 째인지. 창이 열려 있을 때의 뒤로 가기가 이것을 본다
  show(view, 1);
}
function goBack() {
  if ((history.state?.i ?? 0) > 0) { history.back(); return; }
  history.replaceState({ view: 'ask', i: 0 }, '', location.pathname + location.search);
  ui.at = 0;
  show('ask', -1);
}
/** 그 화면에 설 수 있는지. 못 서면 설 수 있는 가까운 화면. fresh는 단추를 눌러 새로 들어설 때다 */
function allowed(view, fresh = false) {
  // 기록을 지운 뒤 뒤로 가거나 다른 창에서 지웠다. 시험 화면을 다시 그리면 권하는 시험이 곧바로 적혀, 다 지웠다던 기록이 되살아난다
  const { plan: chosen, seat: placed, done, now } = store.get();
  if (!fresh && (view === 'plan' ? !(chosen || placed) : view === 'today' && !(chosen || placed || done.length || now))) return 'ask';
  if (view === 'sound' && !ui.set) return 'check';
  if (view === 'quiz' && !(ui.set && ui.run && !where(ui.set, ui.run).over)) return 'check';
  if (view === 'seat' && !(placed || given())) return 'ask';
  if (view === 'study' && !lesson?.running()) return allowed('today');
  if (view === 'today' && !units.length) return store.get().plan ? 'plan' : 'ask';
  return view in VIEWS ? view : 'ask';
}
function show(wanted, dir = 0) {
  player.stop();
  swap(() => { ui.view = allowed(wanted, dir > 0); app.dataset.view = ui.view; draw(); }, dir);
}
/** 화면을 바꾸고(change) 앞 화면에서 새 화면으로 옮겨 가는 움직임을 보인다. dir은 나아가면 1, 돌아가면 -1, 0이면 움직이지 않는다 */
function swap(change, dir = 0) {
  const box = pane.getBoundingClientRect(), wasFlat = ui.flat, wasLeaf = leafNow(), wasNumber = Boolean(sky.querySelector('.n')), wasTitle = sky.querySelector('h1')?.textContent;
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
    turnLeaf(wasLeaf);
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
// 밀려 올라온 종이가 위 띠에 닿으면 띠도 희어진다
body.addEventListener('scroll', () => app.toggleAttribute('data-up', ui.rise && body.scrollTop > parseFloat(app.style.getPropertyValue('--open')) - $('top').offsetHeight - 6), { passive: true });
const MOVE = { duration: 420, easing: EASE }, ASIDE = [{ opacity: 0, transform: 'translateX(-24px)' }, { opacity: 1, transform: 'none' }];
const stretch = (box, now) => { if (Math.abs(box.height - now.height) > 1) pane.animate([{ height: px(box.height) }, { height: px(now.height) }], MOVE); };
/** 같은 화면 안에서 판에 글이 더해질 때(풀이, 모범 답) 판이 새 높이로 늘어난다 */
function grow(change) {
  const box = pane.getBoundingClientRect(), wasLeaf = leafNow();
  change();
  ui.turned = Date.now();
  place();
  if (!wide.matches || ui.flat || calm.matches) return;
  stretch(box, pane.getBoundingClientRect());
  turnLeaf(wasLeaf);
}
// 단추를 두 번 두드리면 둘째 두드림이 같은 자리에 새로 선 단추를 누른다. 화면이나 창이 바뀐 바로 뒤(0.3초)의 누름은 받지 않는다. 저절로 뜬 창은 다른 것을 누르려던 손에 닫히지 않게 조금 더 기다린다(offer)
const early = (since = ui.turned, wait = 300) => { const gone = Date.now() - since; return gone > 0 && gone < wait; };
const once = (el, soon) => el.addEventListener('click', (e) => { if (e.isTrusted && soon()) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
once(dock, () => early()); once($('top'), () => early()); once(dialog, () => early(ui.opened, ui.wait));
/** 다시 그리면서 누른 단추가 사라졌으면 초점을 같은 일을 하는 단추로, 없으면 새 제목으로 옮긴다. 쪽 맨 앞으로 떨어지면 자판이나 화면 낭독기를 쓰는 사람은 처음부터 다시 찾아야 한다 */
function hold(was) {
  if (was.isConnected) return;
  const group = was.closest('[role=radiogroup]')?.getAttribute('aria-label');
  const same = group ? [...app.querySelectorAll('[role=radiogroup]')].find((x) => x.getAttribute('aria-label') === group)?.querySelector('[aria-checked=true]') : was.matches('.lang') ? app.querySelector('.lang[aria-pressed=true]') : null;
  (same ?? body.querySelector('[data-head]') ?? sky.querySelector('[data-head]') ?? sky.querySelector('h1'))?.focus({ preventScroll: true });
}
/** 지금 화면을 다시 그린다(말을 바꾸거나 값이 바뀌었을 때) */
function draw() {
  const was = document.activeElement;
  ui.drawn = (ui.drawn ?? 0) + 1;
  const made = VIEWS[ui.view]();
  ui.flat = Boolean(made.flat); ui.rise = Boolean(made.rise);
  app.toggleAttribute('data-read', ui.flat); app.toggleAttribute('data-rise', ui.rise);
  body.replaceChildren(...made.body.filter(Boolean));
  dock.replaceChildren(...(made.dock ?? []).filter(Boolean));
  made.fill?.();
  const top = $('top');
  if (!made.top) drawTop(); else if (top.firstChild !== made.top) top.replaceChildren(made.top); // 공부하는 동안에는 위 띠가 어디까지 했는지를 보여 준다
  if (was) hold(was);
  ui.turned = Date.now();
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
  ui.lang = code; keep.set(LANG_KEY, code); me?.pick('lang', code);
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) { url.searchParams.delete('lang'); history.replaceState(history.state, '', url.pathname + url.search); }
  player.stop();
  dress(); renew();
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
/** 기록을 남기고 보낼 행동을 보낸다. 시작할 곳이나 시험을 정했으면 하다 만 10분 확인은 접는다. 남겨 두면 다시 열 때마다 그 앞에 선다. 저장이 막힌 브라우저면 한 번만 알린다 */
function save(patch) {
  const placed = Boolean(patch.seat || patch.plan);
  if (placed) ui.run = null;
  store.set(placed ? { ...patch, check: null } : patch);
  if (!store.kept && !ui.warned) { ui.warned = true; say(T('not_saved')); }
  report();
}

// ── 1. 물음 ──
function ask() {
  season('winter');
  question(T('ask_h'), T('ask_p'), T('ask_lab'));
  flags.forEach((x, i) => { x.firstChild.textContent = T(i ? 'mark_goal' : 'mark_now').replace(/\u00a0/g, ' '); });
  const reads = ui.reads ? null : me?.seat('한글부터 묻기'); // 방금 여기서 누르신 답으로는 줄을 거두지 않는다. 잘못 누르고 돌아오셨을 수 있다
  const rows = [['ask_score', () => goTo('score')], ['ask_check', () => { me?.pick('script', true); ui.reads = true; loadSet(); goTo('check'); }], ['ask_zero', () => { me?.pick('script', false); save({ seat: { at: 0, from: 'zero', when: Date.now() } }); goTo('seat'); }]].slice(0, reads?.value === true ? 2 : 3);
  return {
    fill: () => wonder({ '시작 자리': blank, '한글부터 묻기': (v) => v === true }, () => { if (given()) goTo('seat', { replace: true }); else again(); }),
    body: [...rows.map(([id, onclick]) => h('button', { type: 'button', class: 'pick', onclick }, h('div', {}, h('b', {}, T(id)), h('span', {}, T(`${id}_s`))), id === 'ask_zero' ? null : figure(T(`${id}_n`)), icon('next'))), reads?.value === true ? because(reads, again) : null],
  };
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
  const to = ui.ibt && !r.complete ? 'ibt' : r.goto; // 인터넷시험이라고 펼쳐 두면 말한 대로 10분 확인으로 보낸다. 점수를 다 넣으면 그 점수의 길로 간다
  const act = {
    ibt: () => [button(T('go_check'), () => { loadSet(); goTo('check'); })],
    plan: () => [button(T('go_plan'), () => { settle(true); goTo('plan'); })],
    check: () => [button(T('go_check'), () => { settle(true); loadSet(); goTo('check'); })],
    seat: () => [button(T('go_seat'), () => { settle(true); goTo('seat'); })],
    expiry: () => [go(T('r2_done_btn'), PLACES.expiry()), quiet(onward(T('r2_again')), () => { settle(true); goTo('plan'); })],
  }[to]?.() ?? [button(T('next'), null, { disabled: true })];
  const slot = dock.firstElementChild, name = `${to}:${ui.lang}`;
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
  if (r.complete) ui.settle = setTimeout(() => settle(), 1500);
}
/** 넣으신 점수로 시작할 곳을 정한다. 이미 정한 점수면 단추를 누르실 때(pressed)만 다시 정한다. 잠깐 멈추시거나 창을 닫으실 때마다 다시 정하면, 그새 다른 창에서 고르신 자리를 덮는다 */
function settle(pressed = false) {
  clearTimeout(ui.settle);
  if (ui.view !== 'score') return; // 그새 돌아가 다른 자리를 골랐으면 덮지 않는다
  const r = result(), told = JSON.stringify(ui.points[ui.exam]), fresh = told !== ui.told;
  if (r.complete && fresh) { ui.told = told; me?.pick('grade', r.level); if (r.weakest) me?.pick('weak', r.weakest); }
  if (r.seat && (fresh || pressed) && store.get().seat?.at !== r.seat) save({ seat: { at: r.seat, from: `score${r.exam}`, when: Date.now() } });
}

// ── 3. 시험 고르기 ──
function plan() {
  const course = courseOf(weeks, today()), now = localDay(), { done, plan: noted, now: going } = store.get();
  const begun = Boolean(done.length || going), kept = keptPlan(store.get());
  // 한국 날짜는 여는 날을 지킬 때만 쓴다. 열린 뒤에는 사는 곳의 날짜로 센다. 한국 날짜로 세면 몽골에서는 밤 11시부터 하루를 덜 센다
  const { start, list, pick } = choicesOf({ now, opens: course.open ? now : course.from, rounds: calendar?.pbt ?? [], left: COURSE.blocks - done.length });
  // 고른 시험은 사람이 다른 시험을 누를 때만 바꾼다. 하루 90분으로도 모자라게 가까워졌어도(tight) 하던 분량 그대로 둔다. 이미 접수한 시험일 수 있다. 다른 시험을 눌러 본 뒤에도 그 칸으로 돌아올 수 있다
  if (list.some((r) => r.round === kept?.round && !r.fits)) ui.tight = kept;
  const rows = list.map((r) => (r.fits || r.round !== ui.tight?.round ? r : { ...r, tight: true, blocks: ui.tight.blocks, minutes: ui.tight.blocks * COURSE.minutes }));
  const held = rows.find((r) => r.round === kept?.round), best = rows.find((r) => r.round === pick), hint = kept ? null : me?.seat('볼 시험'), mine = hint && rows.find((r) => r.fits && r.exam === hint.value); // mine은 다른 앱에서 정하신 시험 날에 맞춘 것
  const picked = held ?? mine ?? best;
  const top = head(T('plan_h'));
  if (!picked) {
    question(T('plan_h'));
    return { body: [head(), h('p', { class: 'lead' }, T('plan_none'))], dock: [go(T('plan_none_btn'), TOPIK_HOME, { target: '_blank', rel: 'noopener' }), quietLink(T('plan_mock'), PLACES.mock())] };
  }
  const choose = (r, more) => save({ plan: { round: r.round, start, blocks: r.blocks, at: Date.now(), ...more } });
  // 처음 온 사람에게는 권하는 시험을 적어 두고, 고른 시험이 있으면 남은 날에 맞춰 분량만 고친다. 골라만 둔 것은 그렇게 표시해, 새로 고치셔도 까닭과 되돌리기가 남는다
  if (kept ? held && held.blocks !== kept.blocks : !(mine && noted?.round === mine.round && noted.blocks === mine.blocks)) choose(picked, mine ? { given: true } : {});
  // 고른 시험이 지났으면(over) 지났다고 말하고 다음 시험을 가리켜 둔다. 사람이 고르거나 공부로 갈 때 적는다
  const last = kept && !held ? examOf(kept.round) : null, over = Boolean(kept) && !held && !(last >= now);
  // 시험 날에는 아직 지난 것이 아니다. 오늘이 시험 날이라고 말하고, 다음 시험은 사람이 고를 때만 적는다
  const note = picked.tight ? T('plan_tight', { date: dayOf(picked.exam, ui.lang) }) : last && last <= now ? T(over ? 'plan_past' : 'plan_exam_day', { date: dayOf(last, ui.lang) }) : null;
  season(seasonOf(picked.exam));
  list.forEach((r) => fetchSeason(seasonOf(r.exam)));
  number({ label: T('plan_until', { date: dayOf(picked.exam, ui.lang) }), ...around(ui.lang, 'plan_big', 'min', picked.minutes) });
  const move = () => { slide(draw); body.querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); }, { at } = store.get().plan;
  const exams = jelly(T('plan_h'), rows.indexOf(picked), rows.map((r) => ({
    class: 'exam', disabled: !r.fits && !r.tight, 'data-focus': r === picked, onclick: () => { me?.pick('exam', r.exam); choose(r); move(); },
    'aria-label': `${dayLong(r.exam, ui.lang)}, ${T('round', { n: nth(ui.lang, r.round), year: r.exam.slice(0, 4) })}, ${r.fits ? T('plan_min', { min: r.minutes }) : T('plan_late')}`,
    kids: [h('b', {}, dayOf(r.exam, ui.lang)), r.fits ? figure(T('plan_min_s', { min: r.minutes })) : h('span', {}, T('plan_late_s'))],
  })), 'exams');
  // 열두 주 가운데 어디까지 열렸는지. 여는 날이 지났는데 아직 못 연 때는 아무 말도 하지 않는다
  const rest = COURSE.weeks - course.open - course.soon, row = (n, name, says, on) => (n ? h('p', { class: on ? 'when on' : 'when' }, h('span', {}, T(name, { n })), ' ', h('b', {}, says)) : null);
  // 처음 시작하실 때는 가리켜 둔 시험 날로 정하신 것이다. 그날을 다른 앱도 안다. 다른 앱에서 온 날이면 이미 안다
  const begin = () => { if (over || mine) choose(picked); if ((over || !begun) && !mine) me?.pick('exam', picked.exam); goTo('today'); };
  const says = course.open || course.opens ? h('div', { class: 'course' }, h('h3', {}, T('plan_course')),
    row(course.open, 'wk_first', T('plan_open_now'), true),
    row(course.soon, course.open ? 'wk_next' : 'wk_first', course.opens ? T('plan_open_soon', { date: dayOf(course.opens, ui.lang) }) : '', !course.open),
    row(rest, 'wk_rest', T('plan_rest'), false)) : null;
  return {
    fill: () => { if (!kept) wonder({ '볼 시험': (v) => rows.some((r) => r.fits && r !== picked && r.exam === v) }, () => { if (store.get().plan?.at === at) store.set({ plan: null }); again(); }); },
    body: [top, note ? h('p', { class: 'fine tight' }, note) : null, exams, mine ? because(hint, move) : null, h('button', { type: 'button', class: 'link', 'aria-haspopup': 'dialog', onclick: () => openBasis(picked, start) }, T('plan_info_h'), icon('next')), says],
    dock: course.open ? [button(T(begun ? 'plan_go' : 'plan_start'), begin), quietLink(T('plan_mock'), PLACES.mock())]
      : [go(T('plan_notify'), PLACES.reserve('level-plan', 'world')), quietLink(T('plan_mock'), PLACES.mock())],
  };
}
/** 접수 날짜와 하루 분량을 셈한 법. 고른 시험이 너무 가까워지면(tight) 전에 정한 분량 그대로라 오늘부터 나눈 셈이 아니다 */
function openBasis({ exam, registerStart, registerEnd, minutes, tight }, start) {
  const day = (ymd) => dayOf(ymd, ui.lang), dates = { start: day(start), date: day(exam) }, part = (title, ...ids) => h('section', { class: 'basis' }, h('h3', {}, title), ids.map((id) => h('p', {}, T(id, dates))));
  open(T('plan_info_h'), [part(T('plan_reg_row', { from: day(registerStart), to: day(registerEnd) }), 'plan_info_reg', 'plan_info_asia'), part(T('plan_min', { min: minutes }), ...(tight ? ['plan_tight'] : ['plan_info_day', 'plan_info_move']), 'plan_info_72'), h('div', { class: 'acts' }, quiet(T('close'), shut))], { mid: true });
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
  return { body: [head(), playRow(__HELLO__, (how) => { if (how === 'ended') ui.heard = true; if (how === 'failed') say(T('load_fail')); yes.disabled = !ui.heard; })], dock: [yes, quiet(T('sound_no'), () => start(false))] };
}
/** 소리 줄 하나. 누르면 나고, 나는 동안 누르면 멈춘다. 몇 번이든 다시 들을 수 있다. again은 앞에서 이미 들은 소리라 처음부터 「다시 듣기」다 */
function playRow(url, after, cut, again = false) {
  let heard = again ? 'sound_replay' : 'sound_play';
  const paint = (mark, name) => row.replaceChildren(icon(mark), h('span', {}, T(name)));
  const row = h('button', { type: 'button', class: 'play', 'data-play': true, 'data-focus': true, onclick: async () => {
    if (row.dataset.on) { player.stop(); return; }
    row.dataset.on = '1'; paint('stop', 'sound_stop');
    const how = await player.play(url, (p) => row.style.setProperty('--t', p), cut);
    delete row.dataset.on;
    row.style.setProperty('--t', 0);
    if (how === 'ended') heard = 'sound_replay';
    paint('play', heard);
    after?.(how);
  } });
  paint('play', heard);
  return row;
}

// ── 5. 문항 ──
function quiz() {
  season('winter');
  const at = where(ui.set, ui.run);
  const item = ui.set.items.get(at.id), done = ui.choice !== null;
  question(T('check_h'));
  const leave = () => { if (canResume(ui.set, ui.run)) say(T(store.kept ? 'check_quit' : 'not_saved')); goBack(); }; // 낸 답이 없으면 이어서 할 것도 없다
  const lost = (how) => { if (how !== 'failed' || ui.view !== 'quiz') return; ui.run = loseSound(ui.set, ui.run); ui.choice = null; ui.swapped = true; save({ check: ui.run }); draw(); };
  const list = h('div', { class: 'choices', role: 'radiogroup', 'aria-labelledby': 'ask' }, item.choices.map((text, i) => h('button', { type: 'button', class: 'choice', role: 'radio', 'aria-checked': String(ui.choice === i), 'data-choice': String(i), onclick: () => mark(i) }, h('i', {}, String(i + 1)), h('span', {}, text))));
  return {
    flat: true,
    body: [h('div', { class: 'quiz', lang: 'ko' },
      h('div', { class: 'steps', lang: ui.lang }, h('button', { type: 'button', class: 'icon', 'aria-label': T('close'), onclick: leave }, icon('close')), h('div', { class: 'run', 'aria-hidden': 'true' }, h('i', { vars: { '--t': (at.step - 1) / at.of } })), h('span', { class: 'of' }, `${at.step} / ${at.of}`)),
      ui.swapped ? h('p', { class: 'swap', lang: ui.lang, role: 'status' }, T('sound_swap')) : null,
      item.audio ? h('div', { lang: ui.lang }, playRow(`./${item.audio}`, lost)) : null,
      item.passage ? h('div', { class: 'paper' }, item.passage.split('\n').map(paperLine)) : null,
      h('p', { class: 'ask', id: 'ask', tabindex: '-1', 'data-head': true }, openBlanks(item.question)), list)],
    dock: [quiet(T('check_dunno'), () => next(null)), button(T('next'), () => next(ui.choice), { disabled: !done, id: 'next' })],
  };
}
/** 지문 한 줄. 안내문의 이름은 가운데에, 점이나 (가)로 시작하는 줄은 둘째 줄이 글에 맞게 */
function paperLine(raw) {
  const line = openBlanks(raw);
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
  const hint = given(), { at, unheard } = store.get().seat ?? { at: hint.value }, course = courseOf(weeks, today());
  season('winter');
  if (at === 5) number({ label: T('seat_h'), value: T('seat_big5') });
  else if (at === 0) number({ label: T('seat_h'), value: T('lv0') });
  else level(T('seat_h'), at);
  const soon = !course.open && course.opens ? { date: dayOf(course.opens, ui.lang) } : null;
  const text = (at === 3 || at === 4) && soon ? T(`seat_${at}_soon`, soon) : T(`seat_${at}`);
  const sit = (to) => save({ seat: { at: to, from: 'pick', when: Date.now() } }), move = (to) => { sit(to); draw(); body.querySelector('[aria-checked=true]')?.focus({ preventScroll: true }); };
  const start = () => { if (hint) sit(at); goTo('today'); }; // 골라 둔 자리에서 공부를 시작하시면 그 자리로 정하신 것이다
  const mock1 = (kind) => go(T('seat_mock1'), PLACES.mock(), { class: kind }), mock2 = (kind) => (kind ? go(T('seat_mock2'), PLACES.mock(), { class: kind }) : quietLink(T('seat_mock2'), PLACES.mock()));
  const MAIN = 'btn', name = ui.lang === 'mn'; // 이름을 한글로 만드는 쪽은 몽골어로만 되어 있다
  const docks = {
    0: () => (name ? [go(T('seat_card'), PLACES.card()), quietLink(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle'))] : [go(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle'))]),
    1: () => [go(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle')), name ? quietLink(T('seat_card'), PLACES.card()) : null],
    2: () => [mock1(MAIN), quietLink(T('seat_notify'), PLACES.reserve('level-hangul', 'mongle'))],
    3: () => (course.open ? [button(T('seat_try4'), start), mock2()] : [mock2(MAIN), quiet(onward(T('go_plan')), () => goTo('plan'))]),
    4: () => [button(T('go_plan'), () => goTo('plan')), course.open ? quiet(onward(T('seat_try4')), start) : mock2()],
    5: () => [mock2(MAIN)],
  };
  return {
    body: [head(text.split('\n')[0]), h('p', { class: 'fine' }, text.split('\n')[1]), hint ? because(hint, () => goTo('ask', { replace: true })) : null, unheard ? h('p', { class: 'fine' }, T('seat_listen', { n: unheard })) : null,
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
    const [made, helper, ...data] = await Promise.all([__OPEN__ ? import('./study.mjs') : null, __TEACHER__ ? import('./teach.mjs').catch(() => null) : null, ...units.map(unitFile)]); // 선생님 조각을 못 받아도 공부는 한다
    lesson = made.createStudy({
      teach: helper ? (tools) => helper.createTeach({ ...tools, plan: __TEACHER__, link: __TEACHER_LINK__ }) : null,
      ui, T, store, player, calm, wide, EASE, body, dock, sky, did: (act, more) => me?.did({ act, ...more }), quiet: () => me?.quiet() === true, things: __THINGS__, save, offer, say, season, seasonOf, fetchSeason, question, speak, lay, number, jelly, slide, draw, show, swap, grow, goTo, goBack, playRow, paperLine, examOf,
      units: data, weekOf: (unit) => weeks.find((w) => w.unit === unit)?.week,
      openDialog: open, shut: () => dialog.close(), notify: () => go(T('plan_notify'), PLACES.reserve('level-plan', 'world')), mock: () => quietLink(T('plan_mock'), PLACES.mock()), writing: (label) => h('a', { class: 'link', href: PLACES.writing(), target: '_blank', rel: 'noopener' }, label, icon('next')),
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
/** 문장이 끝나는 곳에서 줄을 바꾼다: 「… 있어요. 이어서 할까요?」 */
const byLine = (text) => splitAfter(text, /([.?!])\s+/g).flatMap((x, i) => [i ? ' ' : null, h('span', { class: 'one' }, x)]);
function open(name, kids, { mid = false, onclose } = {}) {
  Object.assign(ui, { opened: Date.now(), wait: 300 });
  dialog.className = mid ? 'mid' : '';
  dialog.setAttribute('aria-label', name);
  dialog.replaceChildren(...[mid && h('h2', { tabindex: '-1' }, byLine(name)), ...kids].filter(Boolean));
  dialog.onclose = () => { ui.turned = Date.now(); onclose?.(); if (document.activeElement === document.body) $('top').querySelector('.tools:last-child .icon')?.focus(); }; // 창이 열린 동안 위 띠를 다시 그렸으면 돌아갈 단추가 사라지고 없다
  // 열린 채로 내용만 바꾸면 누른 단추가 사라져 초점이 창 밖으로 떨어진다. 새 제목이나 고른 말로 옮긴다
  if (dialog.open) (dialog.querySelector('h2') ?? dialog.querySelector('[aria-pressed=true]') ?? dialog.querySelector('button'))?.focus(); else dialog.showModal();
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
    h('p', { class: 'fine' }, T(store.kept ? 'saved_here' : 'not_saved')),
    FORGETS && store.kept ? h('p', { class: 'fine' }, T('ios_week')) : null,
    sharing(),
  ]);
}
/** 다른 SYNK 앱에서 알려 주신 것을 함께 쓸지 켜고 끄는 줄. 여쭈어 답하신 뒤에만 보인다 */
function sharing() {
  const on = me?.sharing() ?? null;
  if (on === null) return null;
  const say = me.words(ui.lang);
  return h('p', { class: 'fine because' }, h('span', {}, glue(ui.lang, on ? say.on : say.off)), ' ', h('button', { type: 'button', class: 'link', onclick: () => { me.share(!on); show(ui.view); openMenu(); } }, on ? say.stop : say.join));
}
function carryLink() {
  const url = new URL(location.pathname, location.href);
  url.searchParams.set('lang', ui.lang);
  return linkOf(url.href, store.get(), ui.view === 'check'); // 10분 확인에 서서 옮기면 옮긴 브라우저에서도 그 화면에 선다
}
/** 이어 하기 주소와 복사 단추가 있는 창. lead는 단추 앞에 세우는 다른 길(크롬에서 열기) */
function openLink(name, text, lead = () => null) {
  const href = carryLink();
  const url = h('input', { class: 'url', type: 'text', readonly: true, value: href, 'aria-label': T('carry_h'), onfocus: (e) => e.target.select() });
  const copy = button(T('carry_copy'), async () => {
    try { await navigator.clipboard.writeText(href); } catch { url.focus(); url.select(); try { if (!document.execCommand('copy')) return; } catch { return; } }
    copy.textContent = T('carry_copied');
  });
  open(name, [h('p', { class: 'lead' }, text), url, h('div', { class: 'acts' }, lead(href), copy, quiet(T('close'), shut))], { mid: true });
}
const inChrome = (href) => { const intent = inAppOf(UA) && isAndroid(UA) ? chromeIntentOf(href) : null; return intent ? go(T('out_chrome'), intent) : null; };
const openCarry = () => openLink(T('carry_h'), T(inAppOf(UA) ? 'carry_out' : 'carry_p'), inChrome);
/** 다른 앱 안에서 공부하는 사람에게 크롬이나 사파리로 옮기는 길을 보인다. how는 아이폰의 여는 법을 펼친 때다. 그 앱의 메뉴는 지금 주소를 그대로 열어서, 여는 법을 보이는 동안에만 주소에 이어 하기를 붙인다 */
function openOut(how = false) {
  const chrome = inChrome(carryLink());
  open(T('out_h'), [h('p', { class: 'lead' }, T(how ? 'out_safari_p' : 'carry_out')), h('div', { class: 'acts' },
    chrome ?? (how || isAndroid(UA) ? null : button(T('out_safari'), () => { history.replaceState(history.state, '', carryLink()); openOut(true); })), quiet(T('out_stay'), shut))], { mid: true, onclose: dropHash });
}
const OFFER_KEY = 'synk.level.offer', AGAIN = 12;
/**
 * 오늘 화면에 설 때 부른다. 기록이 지워지기 쉬운 곳에서 공부하면 첫 공부를 끝낸 뒤에 한 번, 그 뒤로는 공부 열두 개마다 한 번, 열린 공부를 다 끝냈을 때 한 번 더 알린다. 다 끝낸 사람은 한동안 열지 않아 기록이 지워지기 가장 쉽다.
 * 다른 앱 안에서 열었으면 크롬이나 사파리로 옮기라고, 사파리나 저장이 막힌 브라우저면 이어 하기 주소를 보내 두라고 말한다. 주소에는 그때까지 한 것만 들어 있어 한 번으로는 모자란다
 */
function offer() {
  const { done } = store.get(), inside = inAppOf(UA), last = ui.offered ?? Number(keep.get(OFFER_KEY) ?? -AGAIN), all = done.length >= units.length * (COURSE.blocks / COURSE.weeks);
  if (!done.length || done.length < last + (all ? 1 : AGAIN) || !(inside || FORGETS || !store.kept)) return;
  clearTimeout(ui.offerLater);
  ui.offerLater = setTimeout(() => {
    if (ui.view !== 'today' || dialog.open) return;
    ui.offered = done.length; keep.set(OFFER_KEY, String(done.length));
    if (inside) openOut(); else openLink(T('carry_save_h'), `${T(store.kept ? 'ios_week' : 'not_saved')} ${T('carry_save_p')}`);
    ui.wait = 600;
  }, 900); // 방금 마친 결과를 먼저 본다
}
function openReset() {
  open(T('menu_reset'), [h('p', { class: 'lead' }, T('reset_ask')), h('div', { class: 'acts' }, button(T('reset_yes'), () => {
    store.clear(); keep.drop(OFFER_KEY); lesson?.forget(); me?.forget();
    Object.assign(ui, { exam: 2, points: { 1: {}, 2: {} }, told: null, reads: false, tight: null, offered: null, run: null, choice: null, heard: false, ibt: false });
    shut(); goTo('ask');
  }), quiet(T('reset_no'), shut))], { mid: true });
}
const dropHash = () => { if (location.hash) history.replaceState(history.state, '', location.pathname + location.search); };
/** 이어 하기 주소로 왔을 때. 언제나 한 번 묻고, 고르면 주소에서 지운다 */
function receive() {
  if (!location.hash.startsWith(MARK)) return false;
  const theirs = readHash(location.hash), toCheck = atCheck(location.hash), mine = store.get();
  // 메신저에서 옮기다 뒤가 잘린 주소다. 말없이 첫 화면을 보이면 기록이 사라진 줄 안다
  if (!theirs) { open(T('carry_bad'), [h('div', { class: 'acts' }, quiet(T('close'), shut))], { mid: true, onclose: dropHash }); return true; }
  const joined = merge(mine, theirs);
  if (!joined.news) { dropHash(); if (toCheck) goTo('check', { replace: true }); return false; }
  const n = joined.data.done.length, came = joined.data.done.filter((x) => !mine.done.includes(x)).sort().at(-1), here = mine.done.length || mine.now || mine.plan || mine.seat;
  const yes = () => { dropHash(); save({ ...joined.data, ...(came ? { moved: came.slice(0, 3) } : {}) }); shut(); goTo(toCheck ? 'check' : home(), { replace: true }); };
  // 같은 휴대폰에서 크롬으로 옮길 때도 온다. 「다른 기기」라고 말하지 않고 물음을 바로 제목으로 보인다. 이 기기에도 끝낸 공부가 있으면 합친 수이고 지워지는 것은 없다고 알린다
  open(n ? T('carry_ask', { n }) : T('carry_ask0'), [mine.done.length ? h('p', { class: 'lead' }, byLine(T('carry_sum'))) : null, h('div', { class: 'acts' }, button(T('carry_yes'), yes), quiet(T(here ? 'carry_stay' : 'carry_no'), shut))], { mid: true, onclose: dropHash });
  return true;
}

// ── 자판과 단축키 ──
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || dialog.open || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  const n = Number(e.key);
  if ((e.key === 'Enter' || e.key === ' ') && (e.repeat || early())) { e.preventDefault(); return; } // 눌러 둔 글쇠로 화면이 줄줄이 넘어가지 않게 한다
  if (arrows(e)) return;
  if (ui.view === 'study' || ui.view === 'today') { if (lesson?.key(e)) e.preventDefault(); return; } // 오늘 화면에는 뒤로 단추가 없다. Esc를 눌러도 그대로 있는다
  if (e.key === 'Escape' && ui.view !== 'ask') { goBack(); return; }
  if (ui.view === 'ask' && n >= 1 && n <= 3) { e.preventDefault(); body.querySelectorAll('.pick')[n - 1]?.click(); return; }
  if (ui.view === 'plan' && n >= 1 && n <= 3) { const el = body.querySelectorAll('.exam')[n - 1]; if (el && !el.disabled) el.click(); return; }
  if (ui.view === 'quiz' && n >= 1 && n <= 4) { mark(n - 1); return; }
  if (ui.view === 'quiz' && e.key === 'Enter' && !e.target.closest?.('a, button:not(.choice)')) { e.preventDefault(); const go = $('next'); if (!go.disabled) go.click(); return; }
  if (e.key === ' ' && ['quiz', 'sound'].includes(ui.view) && !(e.target instanceof HTMLButtonElement)) { const p = body.querySelector('[data-play]'); if (p) { e.preventDefault(); p.click(); } }
});
/** 고르는 줄에서 화살표로 옮겨 다닌다. 옮기면 바로 고른 것이다. 공부 화면의 물음만은 고르는 순간 답이 되니 초점만 옮기고, 엔터로 답한다. 다시 그려져 단추가 바뀌면 draw의 hold가 새 단추로 초점을 옮긴다. 답: 화살표가 할 일을 했는지 */
function arrows(e) {
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], group = step && e.target.closest?.('[role=radiogroup]');
  if (!group) return false;
  const all = [...group.querySelectorAll('[role=radio]:not(:disabled)')], to = all[(all.indexOf(e.target) + step + all.length) % all.length];
  if (!to) return false;
  e.preventDefault();
  if (!(ui.view === 'study' && group.matches('.choices'))) to.click();
  if (to.isConnected) to.focus();
  return true;
}

// ── 창 크기: 자판이 올라오면 보이는 만큼만 쓴다 ──
let tall = { w: 0, h: 0 }; // 이 너비에서 가장 컸던 높이. 어떤 앱 안의 브라우저는 자판이 올라오면 쪽의 높이까지 함께 줄여, 지금 높이끼리 견주면 자판을 모른다
function fit() {
  const view = window.visualViewport;
  if (view && Math.abs(view.scale - 1) > 0.01) return; // 손으로 키워 보는 중에는 건드리지 않는다
  tall = tall.w === innerWidth ? { w: innerWidth, h: Math.max(tall.h, innerHeight) } : { w: innerWidth, h: innerHeight };
  const high = Math.round(view?.height ?? innerHeight), writing = document.activeElement, typing = (writing instanceof HTMLInputElement || writing instanceof HTMLTextAreaElement) && !wide.matches && high < tall.h - 120;
  app.style.setProperty('--vh', `${high}px`);
  app.style.setProperty('--vt', `${Math.round(view?.offsetTop ?? 0)}px`);
  app.classList.toggle('typing', typing);
  app.classList.toggle('writing', typing && writing instanceof HTMLTextAreaElement);
  if (typing && body.contains(writing)) (writing.closest('.field, .slot') ?? writing).scrollIntoView({ block: writing instanceof HTMLTextAreaElement ? 'nearest' : 'center' });
}
window.visualViewport?.addEventListener('resize', fit);
window.visualViewport?.addEventListener('scroll', fit);
addEventListener('resize', fit);
wide.addEventListener('change', () => { player.stop(); const name = ui.season; ui.season = null; back.replaceChildren(); spot = null; season(name); renew(); });
const sizes = new ResizeObserver(() => place());
sizes.observe(app); sizes.observe(pane);

// 창이 열려 있을 때 뒤로 가면 창만 닫는다. 브라우저는 이미 앞 화면의 자리로 갔으니 한 걸음 되돌아오고, 그때 오는 알림은 흘려보낸다. 여기서 자리를 새로 쌓으면 브라우저가 못 나가게 막는 쪽으로 보고, 다음 뒤로 가기에서 이 앱을 통째로 건너뛴다
let coming = false;
addEventListener('popstate', (e) => {
  if (coming) { coming = false; return; }
  if (dialog.open) { shut(); if (e.state && e.state.i === ui.at - 1) { coming = true; history.forward(); return; } }
  ui.at = e.state?.i ?? 0;
  show(e.state?.view ?? 'ask', -1);
});
addEventListener('hashchange', () => { receive(); });
addEventListener('offline', () => say(T(store.kept ? 'offline' : 'offline_open')));
addEventListener('pagehide', () => { player.stop(); lesson?.save(); settle(); }); // 점수를 다 넣고 바로 만료일로 가셔도 급수가 남는다
// 휴대폰은 탭을 며칠씩 켜 둔다. 다시 보일 때 날이 바뀌었거나 다른 창에서 공부했으면 기록을 다시 읽고 오늘과 시험 화면을 새로 그린다. 공부하는 중에는 기록만 읽는다
let day = localDay();
function wake() {
  const now = localDay(), fresh = store.refresh();
  if (fresh && ui.view !== 'quiz') ui.run = store.get().check;
  if (!fresh && now === day) return;
  day = now;
  if (allowed(ui.view) !== ui.view || ui.view === 'today' || ui.view === 'plan') renew();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) lesson?.save(); else wake(); });
addEventListener('pageshow', (e) => { if (e.persisted) wake(); });
addEventListener('storage', (e) => {
  if (e.key === KEY || e.key === null) wake();
  else if (allowed(ui.view) !== ui.view) { show(ui.view); ui.turned = 0; } // 다른 창에서 함께 쓰기를 끄셨으면 골라만 둔 자리에서 물음으로 돌아간다. 이 창을 누르신 것이 아니라 두 번 두드림을 막지 않는다
});

const home = () => { const at = homeOf(store.get(), units.length > 0); return at === 'ask' && given() ? 'seat' : at; };
dress(); fit();
if (result().complete) me?.tell({ grade: result().level, weak: result().weakest }); // 전에 넣으신 점수. 함께 쓰는 상자가 아직 모를 때만 적힌다
const from = allowed(history.state?.view ?? home()); // 하던 공부를 새로 고치면 오늘 화면부터 선다. 되돌아갈 자리에도 그 화면을 적는다
ui.at = history.state?.i ?? 0;
history.replaceState({ view: from, i: ui.at }, '', location.href);
show(from);
place();
receive();
report();
document.documentElement.dataset.ready = '1';
