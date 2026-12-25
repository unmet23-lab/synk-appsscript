// 시안의 무대. 큰 쪽(휴대폰에서는 화면 전체)이 앱끼리 함께 쓰는 휴대폰, 작은 흑백 쪽이 같은 분이 지금처럼 따로 쓰시는 휴대폰이다.
// 두 휴대폰은 같은 엔진(엔진.mjs)과 같은 표(표.mjs)로 움직이고 같은 손짓을 함께 받는다. 다른 것은 하나, 지금의 앱은 제 안에서 있었던 일만 안다.

import { DAY, answer, book, empty, fit, next, note, read, say } from './엔진.mjs';
import { results, tables as all } from './표.mjs';
import { APPS, ASKS, ASK_ONCE, FORMS, GUIDE, NEXT, ORDER, ORDERS, OWN, PEEK, ROADS, START_WORD, TELL, UNDO } from './글.mjs';
import { Sound } from './잔/sound.js';
import { dayOf, h, move, photo, ruler, views, warmGlass } from './앱.mjs';

const HOUR = 3600000, TODAY = new Date(2026, 11, 25, 20).getTime(), $ = (id) => document.getElementById(id);
const tables = { ...all, calls: all.calls.filter((c) => APPS[c.app]) };
const axisOf = Object.fromEntries(all.axes.map((a) => [a.id, a]));
const STOCK = { '손님이 할 말': ORDERS, '길잡이가 할 말': ROADS, '되살리기 맨 앞': NEXT.photo }; // 앱마다 가진 말. 놓치신 말이 그 앱에 없으면 그 칸은 안 온 것으로 친다
const fill = (app, box, at) => fit(app, tables, box, at).map((c) => {
  const have = STOCK[c.slot]; if (!have || !c.used) return c;
  const value = c.value.filter((t) => have[t]), home = c.cell.value.find((w) => w.thing === value[0])?.app; // 화면에 나오는 것은 맨 앞의 말 하나라, 온 곳도 그 말이 온 앱 하나다
  return home ? { ...c, value, from: home === app ? [] : [home], cell: { ...c.cell, by: { [home]: 1 } } } : { ...c, value: c.need.plain, used: false, changed: false, from: [] };
});

/* ── 소리 ── */

class Ear extends Sound {
  #ping(f, g, d, type = 'sine', to = f) { if (!this.wake()) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.003); a.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(a).connect(this.out); o.start(t); o.stop(t + d + 0.02); }
  #puff(f, g, d, to = f) { if (!this.wake()) return; const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.Q.value = 0.9; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(to, t + d); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + d * 0.25); a.gain.exponentialRampToValueAtTime(1e-4, t + d); s.connect(b).connect(a).connect(this.out); s.start(t, Math.random()); s.stop(t + d + 0.02); }
  tick() { this.#ping(2100, 0.03, 0.03, 'triangle'); }
  flick() { this.#puff(1500, 0.22, 0.2, 3600); }
  miss() { this.#ping(210, 0.16, 0.16, 'sine', 150); }
  go() { this.#puff(240, 0.55, 1.3, 1900); }
}
const sound = new Ear(), hush = new Proxy({}, { get: () => () => {} }); // 작은 휴대폰은 소리를 내지 않는다

/* ── 이 분에 대해 아는 것은 상자 하나뿐이다 ── */

// passed는 오늘이고 day는 눈금으로 보고 계신 날이다. 그날의 앱을 여시면 그날이 오늘이 된다. 때는 앞으로만 가고, 적는 시각은 언제나 오늘로 센다
const fresh = () => ({ box: empty(), solo: {}, clock: TODAY, day: 0, passed: 0, name: '', at: { level: { lang: false, exam: false, done: 0, missed: [], more: false, on: null, asked: false }, travel: { kept: null } }, did: {}, eased: null, dial: false, cup: null, pal: null, show: false });
const me = fresh();
globalThis.synk = me;
const today = () => TODAY + me.passed * DAY, now = () => me.clock + me.day * DAY;
// 지금의 앱은 제 안에서 있었던 일만 안다. 그래서 앱마다 제 상자가 따로 있다
const alone = (app) => (me.solo[app] ??= empty());
const write = (app, e) => { const row = { at: (me.clock += 7000) + me.passed * DAY, app, ...e }; note(alone(app), tables, row); return note(me.box, tables, row); };
const cellsOf = (list) => Object.fromEntries(list.map((c) => [c.slot, c]));
const stuckIn = (box) => book(box, now()).filter((w) => w.state === 'stuck' || (w.state === 'eased' && !w.rest)).map((w) => w.thing); // 아직 볼 말. 게임에서 알아들으신 말도 사흘이 지나면 문제로 한 번 더 본다

/* ── 휴대폰 ── */

const wire = new EventTarget(); // 큰 쪽에서 붓고 떼고 출발하신 손짓이 작은 쪽에도 닿는다. 두 휴대폰은 같은 손에 있다

class Phone {
  constructor(el, live) { this.el = el; this.live = live; this.screen = h('div', { class: 'screen' }); el.append(this.screen); }
  open(app, { from = null } = {}) {
    this.unhook?.(); this.unhook = null; if (this.live) { other.unhook?.(); other.unhook = null; }
    const old = this.on, root = h('section', { class: `app ${app}`, 'data-app': app, tabindex: -1, 'aria-label': app === 'home' ? '홈' : APPS[app].name }), stop = new AbortController();
    if (this.live) this.el.dataset.app = app;
    const box = this.live || alike() ? me.box : alone(app), filled = fill(app, box, now()), cells = cellsOf(filled), date = dayOf(today()).iso; // 따로 쓰시면 두 휴대폰이 똑같다
    const scoreday = app === 'level' && results[told('exam')?.[0]] === date && !graded(date), eased = joint() && !scoreday && me.eased && me.passed - me.eased.day < 3 ? me.eased : null; // 게임에서 알아들으신 말은 사흘 쉰다
    const ctx = {
      app, cells, live: this.live, sound: this.live ? sound : hush, signal: stop.signal, name: me.name, today: today(), dayno: me.passed, scoreday, own: stuckIn(box), eased, at: this.live ? me.at[app] : structuredClone(me.at[app]),
      tell: (k, v) => this.live && wire.dispatchEvent(Object.assign(new Event(k), { v })), hear: (k, fn) => this.live || wire.addEventListener(k, (e) => fn(e.v), { signal: stop.signal }),
      note: (e) => this.live && write(app, e), go, guide: (k, about) => this.live && guide(k, about), turned: () => this.follow(root),
      say: () => { const s = say(filled, me.box); return s && { slot: s.slot, text: s.need.line(s), undo: UNDO[s.slot] ?? '되돌리기' }; },
      shown: (slot, row) => { if (this.live && !me.seen.has(slot)) { me.seen.set(slot, row); came(app); } }, // 눈에 보이게 된 뒤에야 왼쪽 표에 적는다
      undo: (slot) => { answer(me.box, [cells[slot]].filter((c) => c?.used), 'undid', now()); came(app); },
      joined: () => this.live && !alike(), join: (v) => { share(v); came(app); return cellsOf(fill(app, me.box, now())); },
      named, tomorrow: () => { me.day = me.passed + 1; go('level'); }, cup: (g) => { me.cup = g; }, did: () => { if (this.live) me.did[app] = true; },
      served: (thing) => { if (this.live) { me.eased = thing && { thing, app, day: me.passed }; me.dial = me.did[app] = true; } },
    };
    this.on = { app, root, stop };
    this.screen.append(root);
    if (app === 'home') home(root, ctx, this); else views[app](root, ctx);
    this.follow(root);
    if (this.live) { // 아직 다를 것이 없는 화면은 큰 쪽을 그대로 비춘다. 그럴 때는 비교하기 단추도 쉰다
      const same = app === 'name' || app === 'travel' || (app === 'level' && (scoreday || me.at.level.done < ASKS.length || (!eased && stuckIn(alone(app)).join() === stuckIn(me.box).join())));
      if (same) other.reflect(root, stop.signal); document.body.classList.toggle('same', same || alike()); if (same || alike()) peek(false);
    }
    const done = () => { old?.stop.abort(); for (const x of [...this.screen.children]) if (x !== root && x !== this.on?.root) x.remove(); };
    if (!old || !this.live) return done();
    if (from) { root.style.zIndex = 3; move(root, [{ clipPath: `inset(${from.top}px ${from.right}px ${from.bottom}px ${from.left}px round 16px)` }, { clipPath: 'inset(0px 0px 0px 0px round 0px)' }], { duration: 560, fill: 'both' }).finished.then(() => { root.style.zIndex = ''; done(); }, done); } else if (app === 'home') { old.root.style.zIndex = 3; move(old.root, [{ clipPath: 'inset(0px 0px 0px 0px round 0px)', opacity: 1 }, { clipPath: 'inset(11% 5% 40% 5% round 18px)', opacity: 0 }], { duration: 420, fill: 'both' }).finished.then(done, done); } else done();
  }
  // 화면이 바뀌면 키보드 자리도 새 화면으로 옮긴다
  follow(root) { this.born = performance.now(); const a = document.activeElement; if (this.live && (a === document.body || (this.el.contains(a) && !root.contains(a)))) root.focus({ preventScroll: true }); }
  reflect(root, signal) {
    this.unhook?.(); this.on?.stop.abort(); this.on = null; let wait = 0, off = false;
    const copy = () => { wait = 0; if (off) return; const c = root.cloneNode(true); c.style.zIndex = ''; const from = root.querySelectorAll('input'); c.querySelectorAll('input').forEach((x, i) => { x.value = from[i].value; }); this.screen.replaceChildren(c); };
    const eye = new MutationObserver(() => { wait ||= requestAnimationFrame(copy); }); eye.observe(root, { childList: true, subtree: true, attributes: true, characterData: true }); root.addEventListener('input', copy, { signal }); this.unhook = () => { off = true; eye.disconnect(); }; signal.addEventListener('abort', this.unhook); copy();
  }
}
let mine, other;

/* ── 앱에서 앱으로 ── */

const opened = () => ({ ...me.box, open: { v: true, at: now() } }); // 함께 쓰기를 켜셨다면 어떨지 미리 본다
const crosses = (app) => fill(app, opened(), now()).some((c) => c.used && c.changed && c.from.length && axisOf[c.axis].cross === 'open');
let lastFrom = null;
function go(app, from = null) {
  if (app === 'home') { came(); mine.open('home'); other.open('home'); return; }
  lastFrom = from ?? lastFrom;
  if (me.box.open === null && crosses(app)) return askOnce(app);
  me.seen = new Map(); if (app === 'me') me.pal = likeness(); else me.passed = me.day; // 눈금으로 보시던 날의 앱을 여시면 그날이 오늘이 된다. 내 SYNK는 어느 날에서나 들여다보신다
  // 채우는 것이 먼저, 여셨다고 적는 것이 나중이다. 거꾸로 하면 「며칠 만에」가 늘 0이 된다
  other.open(app); mine.open(app, { from: lastFrom }); lastFrom = null; came(app); write(app, { act: 'open' });
  if (mine.on.root.dataset.step === 'review') me.eased = null; // 줄어든 모습을 보신 뒤에야 비운다
}
// 앱을 처음 옮겨 가는 순간 한 번만 여쭌다. 무엇을 가져가는지는 그 앱의 말로 말한다
function askOnce(app) {
  if (mine.el.querySelector('.ask-once')) return; guide('open');
  const cells = cellsOf(fill(app, opened(), now())), word = ['손님이 할 말', '길잡이가 할 말'].some((s) => cells[s]?.used && cells[s].from.length), named = app === 'kitchen' && me.name;
  const lead = word ? ASK_ONCE[app] : cells['첫 줄']?.used ? ASK_ONCE.calm : named ? ASK_ONCE.name : ASK_ONCE.other, back = (v) => { mine.screen.inert = $('me').querySelector('.tag').inert = v; }; // 여쭙는 동안 뒤 화면은 눌리지 않는다
  const shut = (v) => { back(false); share(v); move(card, [{ transform: 'none' }, { transform: 'translateY(105%)' }], { duration: 320, fill: 'both', easing: 'cubic-bezier(.5,0,.9,.5)' }); move(dim, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, fill: 'both' }).finished.then(() => sheet.remove()); card.inert = true; go(app); };
  const dim = h('i', { class: 'veil', 'aria-hidden': 'true' });
  const card = h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': lead.join(' ') }, h('h2', {}, h('b', {}, lead[0]), h('span', {}, lead[1])), h('p', {}, `${named && word ? ASK_ONCE.too : ''}${ASK_ONCE.why}`), h('div', { class: 'pair' }, h('button', { type: 'button', class: 'main', onclick: () => shut(true) }, ASK_ONCE.yes), h('button', { type: 'button', class: 'ghost', onclick: () => shut(false) }, ASK_ONCE.no)));
  const sheet = h('div', { class: 'ask-once' }, dim, card); back(true); mine.el.append(sheet); mine.born = performance.now();
  move(dim, [{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); move(card, [{ transform: 'translateY(105%)' }, { transform: 'none' }], { duration: 480 }); card.querySelector('.main').focus({ preventScroll: true });
}
// 따로 쓰시겠다고 하시면 두 휴대폰이 똑같아지고 미리 보시던 날도 오늘로 돌아온다. 그 자리에서 언제든 함께 써 보실 수 있다
const alike = () => me.box.open?.v === false, joint = () => me.box.open?.v === true;
const big = (fin) => { document.body.classList.toggle('fin', fin); $('start').textContent = me.show ? START_WORD.first : alike() ? START_WORD.own : fin ? START_WORD.fin : START_WORD.first; }; // 글 아래의 큰 단추. 첫 장면과 따로 쓰실 때와 끝에만 보인다
function share(v) {
  me.box.open = { v, at: now() }; sound.set(); document.body.classList.toggle('own', !v); document.body.classList.toggle('same', !v); $('cap').textContent = v ? '앱끼리 함께 쓰면' : '따로 쓰시면'; big(false);
  if (!v) { delete $('me').dataset.named; me.day = me.passed; } else if (me.name) wear();
}
function named(v, plate) { me.name = v; if (me.box.open?.v) wear(); sound.set(); move(plate, [{ transform: 'none', opacity: 1 }, { transform: 'translate(34%, -92%) scale(.26)', opacity: 0 }], { duration: 520, fill: 'both' }).finished.then(() => go(me.at.level.done < ASKS.length ? 'level' : 'home')); }
// 이름은 함께 쓰기를 켜신 뒤에만 앱을 옮겨 다닌다
function wear() { const t = $('me').querySelector('.tag'); t.replaceChildren(h('span', {}, me.name)); t.setAttribute('aria-label', `${me.name}, 내 SYNK 열기`); $('me').dataset.named = '1'; move(t, [{ transform: 'scale(.4)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, delay: 380 }); }

const rim = (el, root) => { const z = root.getBoundingClientRect(), r = el.getBoundingClientRect(), k = root.offsetWidth / z.width; return { top: (r.top - z.top) * k, left: (r.left - z.left) * k, right: (z.right - r.right) * k, bottom: (z.bottom - r.bottom) * k }; }; // 누르신 자리에서 새 화면이 펼쳐진다

/* ── 홈: 오늘 하나가 맨 위에 크게, 나머지는 아래에 접혀 있다 ── */

function home(root, ctx, phone) {
  const live = phone.live, tiles = {}, deck = h('div', { class: 'deck' }), date = h('header', { class: 'date' });
  const rank = (at) => { const got = live && !alike() ? next(tables, me.box, at) : [], ids = got.map((g) => g.app); return [...got, ...ORDER.filter((a) => !ids.includes(a)).map((app) => ({ app, why: null }))]; };
  for (const app of ORDER) {
    const a = APPS[app], spot = app === 'travel' ? me.at.travel.kept?.[0] : null, art = app === 'name' ? h('div', { class: 'plate' }, h('b', { class: me.name ? null : 'blank' }, me.name || '이름')) : [h('img', { src: photo(spot ?? a.cover), alt: '', style: `object-position:${spot ? '50% 50%' : a.at}` }), a.low ? h('img', { class: 'low', src: photo(a.low), alt: '' }) : null]; // 접혀 있을 때는 가게, 펴지면 사람이 보인다
    tiles[app] = h('button', { type: 'button', class: `tile ${app}${a.small ? ' tiny' : ''}`, 'aria-label': `${a.name} 열기`, onclick: (e) => go(app, rim(e.currentTarget, root)) }, h('div', { class: 'art' }, art), a.small ? h('img', { class: 'small', src: photo(a.small), alt: '' }) : null, h('span', { class: 'who' }, a.name), h('span', { class: 'why' }));
  }
  deck.append(...ORDER.map((a) => tiles[a]));
  const exam = told('exam')?.[0], trip = told('trip')?.[0], score = results[exam], far = ahead, days = [[exam, '시험'], [trip, '서울'], [score, '성적 발표']].filter(([iso]) => iso && far(iso) >= 0); // 성적 나오는 날은 말씀하신 적이 없어도 시험 날에서 안다
  const marks = {}; for (const [iso, word] of days) marks[far(iso)] = marks[far(iso)] ? `${marks[far(iso)]}, ${word}` : word; // 같은 날이면 함께 적는다
  const dialled = live && joint() && me.dial && days.length > 0; // 날짜를 하나라도 말씀하셨고 함께 쓰실 때만 자가 보인다
  const pal = live && !alike() ? likeness() : null, visitor = pal && pal !== me.pal && $('me').dataset.named; if (live) me.pal = pal; // 새 친구가 와 있으면 이름 쪽으로 한 번만 이끈다
  let slow = 0, top = null; phone.lay = lay;
  // 그날 화면에 맞는 안내. 굵은 줄은 언제나 지금 하실 일이다
  const tale = (at) => {
    const { iso } = dayOf(at), d = me.did; if (iso === exam || eveOf(at)) { d.eve = true; return [iso === exam ? 'examday' : 'night']; }
    if (iso === score && !me.at.level.asked) { d.score = true; return ['score']; } if (iso === trip && me.at.travel.kept?.length) { d.trip = true; return todo() === 'fin' ? ['dawn'] : ['tripday', GUIDE[todo()][0]]; }
    return d.eve && !d.score && iso > exam && iso < score ? ['after'] : [todo()];
  };
  function lay(at, first) {
    const d = dayOf(at), dawn = morning(at), list = rank(dawn ? at - 11 * HOUR : at), night = live && !alike() && (eveOf(at) || d.iso === exam); root.classList.toggle('dark', night); // 쉬실 때인 시험 전날 밤과 시험 날 저녁에는 화면도 어둡다
    const left = exam ? Math.round((Date.parse(exam) - Date.parse(d.iso)) / DAY) : -1, got = told('grade')?.[0], idle = (app) => (app !== 'level' ? APPS[app].idle : left >= 0 ? APPS.level.left(left) : got ? APPS.level.got(got) : APPS.level.idle);
    date.replaceChildren(h('b', {}, `${d.m}월 ${d.d}일`), h('span', {}, `${d.w} ${dawn ? '아침' : '밤'}`));
    list.forEach(({ app, why }, i) => {
      const t = tiles[app]; t.style.setProperty('--i', i); t.classList.toggle('up', i === 0); t.classList.toggle('lit', live && i === 0 && !!why); if (i === 0 && top && top !== app) ctx.sound.flick();
      const w = t.querySelector('.why'), text = i === 0 ? (why ? cut(why) : idle(app)) : []; if (w.textContent !== text.join('')) { w.replaceChildren(...text.map((x, k) => h(k ? 'span' : 'b', {}, x))); if (i === 0) move(w, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 160 }); }
    });
    top = list[0].app; if (live) rows(roots(list[0].why));
    if (dialled) { clearTimeout(slow); if (first) guide(...(visitor ? ['card'] : tale(at))); else slow = setTimeout(() => { if (!ctx.signal.aborted) guide(...tale(at)); }, 160); } // 자를 미는 동안에는 글이 따라 바뀌지 않는다
    if (first) requestAnimationFrame(() => requestAnimationFrame(() => deck.classList.add('live')));
  }
  root.append(date, deck);
  if (dialled) {
    const d = dayOf(today()); root.append(ruler({ days: Math.max(45, ...Object.keys(marks).map((x) => Number(x) + 8)), at: me.day - me.passed, marks: { 0: `${d.m}월 ${d.d}일`, ...marks }, stops: [...(exam && far(exam) > 0 ? [far(exam) - 1] : []), ...days.map(([iso]) => far(iso))].sort((a, b) => a - b), sound, beckon: !me.did.beckon, onday: (x) => { me.day = me.passed + x; lay(now()); other.lay?.(now()); } })); root.classList.add('dial'); me.did.beckon = true;
  } else if (live) guide(me.show ? 'two' : visitor ? 'card' : todo());
  lay(now(), true);
}
/* 지금 하실 일 하나. 앞의 것을 하시면 다음 것이 된다 */
function todo() {
  const d = me.did, kept = me.at.travel.kept;
  if (me.at.level.done < ASKS.length) return 'tolevel';
  if (!d.kitchen) return 'end';
  if (joint() && told('exam') && !d.eve && ahead(told('exam')[0]) > 0) return 'eve'; // 눈금은 함께 쓰실 때만 있고, 이미 지난 날로는 가 보시라고 하지 않는다
  if (!d.travel) return 'totravel';
  if (!d.drive) return 'todrive';
  return joint() && told('trip') && kept?.length && !d.trip && ahead(told('trip')[0]) > 0 ? 'totrip' : 'fin';
}
// 지금 내 SYNK에 와 있는 친구
const likeness = () => { const c = cellsOf(fit('me', tables, me.box, me.clock + me.passed * DAY))['닮은 친구']; return c.used ? c.value.like : null; };
// 말씀해 주신 값과 그 말씀을 들은 앱과 들은 때
const told = (axis) => { const hit = Object.entries(me.box.rows).find(([k, r]) => k.startsWith(`${axis}|`) && r.said); return hit && [hit[1].said.v, hit[0].split('|')[1], hit[1].said.at]; };
const ahead = (iso) => Math.round((Date.parse(`${iso}T20:00:00`) - today()) / DAY), eveOf = (at) => told('exam')?.[0] === dayOf(at + DAY).iso, graded = (iso) => { const g = told('grade'); return !!g && dayOf(g[2]).iso === iso; };
const morning = (at) => { const t = told('trip'), { iso } = dayOf(at); return t?.[0] === iso && dayOf(t[2]).iso !== iso && iso !== told('exam')?.[0] && !eveOf(at); }; // 서울에 가시는 날만 아침이다. 시험과 겹치거나 오늘로 고르셨으면 그대로 밤이다
const cut = (s) => { const i = s.search(/[,.] /); return (i > 0 ? [s.slice(0, i), s.slice(i + 2)] : [s]).map((t) => t.replace('시험 보', '시험\u00a0보')); }; // 줄이 바뀌어도 「시험 보시느라」는 붙어 다닌다

/* ── 휴대폰 밖의 안내 ── */

let said = ['', ''];
function guide(k, about) {
  if (k === 'card') move($('me').querySelector('.tag'), [{ transform: 'none' }, { transform: 'scale(1.22)' }, { transform: 'none' }], { duration: 760, delay: 700 }); // 누르실 곳이 한 번 부풀었다 돌아온다
  let g = typeof GUIDE[k] === 'function' ? GUIDE[k](about) : GUIDE[k]; if (!g) return;
  if (alike()) g = [k === 'me' || k === 'nobody' ? OWN.me : k === 'fin' ? OWN.fin : g[0], OWN.light]; // 따로 쓰실 때도 다음에 하실 일은 그대로다
  big(joint() && (k === 'fin' || k === 'dawn')); if (said.join() === g.join()) return; said = g; if (document.body.classList.contains('peek')) return; speak(g);
  for (const [id, d] of [['bold', 0], ['light', 70]]) move($(id), [{ opacity: 0, transform: 'translateY(.28em)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: d });
}
const speak = ([bold, light]) => { $('bold').textContent = bold; $('light').textContent = light; };
// 왼쪽 아래 표. 지금 화면에 보이는 것이 어디서 왔는지만 적는다. 줄마다 [무엇, 값, 온 앱]
function rows(list) {
  if ($('came').textContent === list.map(([k, v, from]) => `${k}${v}${APPS[from]?.name ?? from}에서`).join('')) return;
  $('came').replaceChildren(...list.map(([k, v, from], i) => { const r = h('div', {}, h('dt', {}, k), h('dd', {}, h('b', {}, v), h('span', {}, `${APPS[from]?.name ?? from}에서`))); move(r, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 200 + 90 * i }); return r; }));
}
const LATE = ['화면 말', '되살리기 맨 앞']; // 그 앱에서 조금 뒤에야 화면에 나오는 것
function came(app) {
  if (alike()) return rows([]); // 따로 쓰실 때는 온 것이 없다
  const rest = [...(me.seen?.values() ?? [])].filter(Array.isArray);
  const cells = app ? fill(app, me.box, now()).filter((c) => c.used && c.changed && c.from.length && TELL[c.slot] && (!LATE.includes(c.slot) || me.seen?.has(c.slot))) : [];
  rows([...rest, ...cells.map((c) => [...TELL[c.slot](c.value), c.from[0]]).filter((t) => t[1])]);
}
// 홈에서는 맨 위에 온 앱의 까닭이 어느 앱에서 온 것인지 적는다
function roots(why = '') {
  const day = (v) => { const [, m, d] = v.split('-').map(Number); return `${m}월 ${d}일`; };
  const exam = /시험|성적/.test(why) && told('exam'), trip = /서울|오늘은|가시는 날/.test(why) && told('trip'), spots = /오늘은|담아 두신/.test(why) && read(me.box, tables, now()).spots, word = /놓치신/.test(why) && book(me.box, now()).find((w) => w.state === 'stuck');
  return [exam && ['시험 날', day(exam[0]), exam[1]], trip && ['서울에 가시는 날', day(trip[0]), trip[1]], spots && ['담아 두신 곳', spots.value.join(', '), Object.keys(spots.by)[0]], word && ['놓치신 말', FORMS[word.thing].ko, word.app]].filter(Boolean);
}

/* ── 시작 ── */

mine = new Phone($('me'), true); other = new Phone($('now'), false);
$('me').append(h('button', { type: 'button', class: 'tag', onclick: (e) => mine.on.app !== 'me' && go('me', rim(e.currentTarget, $('me'))) }));
$('again').onclick = () => location.reload();
$('ear').onclick = () => { sound.on = !sound.on; $('ear').textContent = sound.on ? '소리 끄기' : '소리 켜기'; if (!sound.on) sound.stop(true); else sound.set(); };
// 앞 누름에서 0.34초가 안 지났는데 그새 화면이 바뀌었으면, 이 누름도 앞 화면에 하신 것이다. 두 번 누르셔도 다음 물음이 저절로 답해지지 않는다
let hit = -1e4; addEventListener('click', (e) => { if (e.timeStamp - hit > 340 || mine.born < hit) hit = e.timeStamp; else { e.preventDefault(); e.stopPropagation(); } }, true);
// 휴대폰에서 비교하기. 누르고 계신 동안 보이고, 짧게 톡 누르시면 다시 누르실 때까지 보인다
let held = 0;
function peek(v) { if (document.body.classList.contains('peek') === v) return; document.body.classList.toggle('peek', v); $('hold').setAttribute('aria-pressed', v); $('hold').textContent = v ? '돌아가기' : '비교하기'; speak(v ? PEEK : said); }
$('hold').addEventListener('pointerdown', (e) => { e.preventDefault(); const on = document.body.classList.contains('peek'); held = on ? 0 : e.timeStamp; peek(!on); });
for (const t of ['pointerup', 'pointercancel', 'pointerleave']) $('hold').addEventListener(t, (e) => { if (held && e.timeStamp - held > 320) peek(false); held = 0; });
$('hold').addEventListener('click', (e) => { if (e.detail === 0) peek(!document.body.classList.contains('peek')); }); // 키보드로 누르실 때
$('hold').addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('contextmenu', (e) => { if (e.target.closest?.('.phone')) e.preventDefault(); });

// 첫 장면은 서울에 도착하신 날 아침의 홈 둘이다. 보기로 넣어 둔 분의 상자이고, 「직접 해 보기」를 누르시면 빈 상자로 새로 시작한다. 끝까지 해 보시면 이 화면에 다시 닿는다
Object.assign(me, { show: true, day: 29 }); me.box.open = { v: true, at: TODAY };
write('travel', { act: 'pick', what: 'trip', pick: dayOf(TODAY + 29 * DAY).iso, by: 'said' }); write('travel', { act: 'save', spot: ['북촌', '경복궁'], by: 'said' });
$('me').inert = true; other.open('home'); mine.open('home'); document.body.classList.add('two', 'ready');
function start() {
  if (!me.show) return; Object.assign(me, fresh()); $('me').inert = false; document.body.classList.remove('two'); big(false); rows([]); sound.set();
  const { offsetWidth: w, offsetHeight: t } = $('me'); other.open('name'); mine.open('name', { from: { top: t * 0.3, right: w * 0.05, bottom: t * 0.38, left: w * 0.05 } }); guide('name'); write('name', { act: 'open' });
}
$('start').onclick = () => { if (me.show) return start(); if (!alike()) return location.reload(); share(true); go(mine.on.app); }; $('me').parentElement.addEventListener('click', start);
document.fonts?.ready.then(() => { sound.warm(); warmGlass().catch(() => {}); });
export { me, tables, go };
