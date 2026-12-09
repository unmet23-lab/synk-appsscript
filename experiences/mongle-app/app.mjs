// 미리 서울 — 앱 본체: 화면을 잇고, 진도와 기록을 맡긴다 (2026-12-10)
//
// 장: docs/오리진/판/261207-ACADEMY-mongle-first-three-weeks.md
// 하루: 길 → 아침 길 → 오늘 장면 → 숙제 → Day 닫힘 → (첫날만) 튜터 고르기 → 밤 정리 → 하루 끝 → 길
//   - 진도 · 설정 · 튜터가 한 말은 lib/progress.mjs의 저장 칸 하나에만 둔다.
//   - 배운 것의 기록과 「무엇을 다시 볼까」는 lib/record.mjs를 거쳐 새 엔진(Atlas 코치)이 맡는다. 이 파일에는 간격이나 약점 규칙이 없다.
//   - 엔진이 서지 못해도 수업은 그대로 된다.
import { felted, glyph, stemRight, loadFelt } from './glyphs.mjs';
import { createFrames, box, esc, XI } from './frames.mjs';
import { createRounds } from './rounds.mjs';
import { createSound } from './sound.mjs';
import { COPY, SOUND_TEXT } from './copy.mjs';
import { LITS, LIT_SOUNDS, MG, MORE_SPOT, PIN, PLACES, LIT, ROAD, SIGN, SPOT_OF, TAG } from './street.mjs';
import * as P from './lib/progress.mjs';
import { addRecommendation, linkSet } from './lib/recommend.mjs';
import { pickTutorLine, tutorLineById } from './lib/tutor-pick.mjs';
import { COACH_OPTIONS, createRecord, itemOf, parseKey } from './lib/record.mjs';

const LAST_BUILT = 3; // 지금 걸을 수 있는 마지막 Day
const MORNING_WORDS = { 2: 3, 3: 4 };
const EXTRA_WORDS = 5;
// 아침에 튜터가 말하는 까닭. 아침 낱말은 모두 이미 배운 것이라 「처음 만난다」(unit.new)와 「남은 게 없다」(idle)는 거짓말이 된다. 그때는 잠자코 있다
const MORNING_REASONS = ['unit.retry', 'unit.shaky', 'unit.due', 'pace.breather'];
const MIN_HEIGHT = 744; // 이보다 낮은 화면은 통째로 줄이고 양옆으로 그림을 넓힌다
const GEAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h16" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M9 4.8v6.4M15 12.8v6.4" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>';
const NAME = { kkamong: '까몽', marin: '마린' };

const app = document.querySelector('#app');
const el = document.querySelector('#phone');
const storage = safeStorage();
const sound = createSound();
const now = () => Date.now();

let { state, recs } = P.loadRecord(storage);
let DAYS = {};
let LINES = null;
let record = createRecord();
let set = null;
let coach = null;
let dim = { H: 844, bleed: 0, st: 0, sb: 0 };
let onNext = null;
let fits = [];
let timers = new Set();
let bar = { i: 0, n: 0 };
let redraw = () => {};

function safeStorage() {
  try { const s = window.localStorage; s.getItem('x'); return s; } catch {
    const m = new Map(); // 저장이 막힌 브라우저에서는 이번에 연 동안만 기억한다
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  }
}
function save() { try { P.saveRecord(storage, { state, recs }); } catch (e) { console.warn(e); } }
const status = () => P.progressStatus(state, now());
const lang = () => state.prefs.language ?? (/^mn\b/i.test(navigator.language || '') ? 'mn' : 'en');
const t = () => COPY[lang()];
const img = (k) => `assets/img/${k}.webp`;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const rm = () => state.prefs.reduceMotion === 'on' || (state.prefs.reduceMotion === 'system' && still.matches);
const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.add(id); return id; };
const local = (e) => { const r = el.getBoundingClientRect(); const s = r.width / 390; return [(e.clientX - r.left) / s, (e.clientY - r.top) / s]; };
const play = (k) => sound.play(k);
const guide = (frame) => {
  const tag = `hand:${frame}`;
  if (state.prefs.fingerGuide === 'off' || state.shown.includes(tag)) return false;
  state = P.markShown(state, tag); save(); return true;
};
const first = (tag) => { if (state.shown.includes(tag)) return false; state = P.markShown(state, tag); save(); return true; };

/* ── 화면 크기: 너비 390을 기준으로 그리고 통째로 맞춘다 ── */
function layout() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const cs = getComputedStyle(app);
  const desk = vw > 560;
  let s, H;
  if (desk) { H = 844; s = Math.min(1, (vh - 24) / H); } else { s = vw / 390; H = vh / s; if (H < MIN_HEIGHT) { H = MIN_HEIGHT; s = vh / H; } }
  dim = { H, bleed: desk ? 0 : Math.max(0, (vw / s - 390) / 2), st: desk ? 14 : (parseFloat(cs.paddingTop) || 0) / s, sb: desk ? 10 : (parseFloat(cs.paddingBottom) || 0) / s };
  app.classList.toggle('desk', desk);
  app.classList.toggle('short', H < 790);
  el.style.height = `${H}px`;
  el.style.transform = desk ? `translateY(-50%) scale(${s})` : `scale(${s})`;
  el.style.transformOrigin = desk ? '50% 50%' : '50% 0';
  for (const [k, v] of [['--bleed', dim.bleed], ['--st', dim.st], ['--sb', dim.sb]]) el.style.setProperty(k, `${v.toFixed(2)}px`);
  fits.forEach((f) => f());
}

/* ── 화면 하나를 보이고, 다음으로 넘어갈 때까지 기다린다 ── */
function draw(screen) {
  timers.forEach(clearTimeout); timers.clear(); fits = [];
  const L = lang();
  document.documentElement.lang = L; el.lang = L; el.classList.toggle('rm', rm());
  el.innerHTML = screen.html;
  el.querySelectorAll('[data-next]').forEach((b) => { b.onclick = () => { if (!b.disabled) next(); }; });
  el.querySelectorAll('[data-x]').forEach((b) => { b.onclick = leave; });
  el.querySelectorAll('[data-snd]').forEach((b) => { b.onclick = () => play(b.dataset.snd); });
  screen.mount?.(el);
}
// 그림이 아직 오지 않았으면 앞 화면에 잠깐 머문다(빈 판 위에 글자만 뜨지 않게). 길어지면 그냥 연다
const cached = new Set();
function pictures(html) {
  const wait = [...new Set([...html.matchAll(/src="(assets\/img\/[^"]+)"/g)].map((m) => m[1]))].filter((u) => !cached.has(u));
  if (!wait.length) return null;
  const all = Promise.all(wait.map((u) => { const im = new Image(); im.src = u; return im.decode().then(() => cached.add(u), () => {}); }));
  return Promise.race([all, new Promise((r) => setTimeout(r, 1500))]);
}
let turn = 0;
function show(make) {
  const mine = ++turn;
  return new Promise((res) => {
    const open = (screen) => { if (mine !== turn) return; el.inert = false; onNext = res; redraw = () => draw(make()); draw(screen); };
    const screen = make();
    const wait = pictures(screen.html);
    // 그림을 기다리는 동안 남아 있는 앞 화면은 눌리지 않는다(두 번 누르면 판이 두 번 열렸다)
    if (wait) { el.inert = true; wait.then(() => open(screen)); } else open(screen);
  });
}
function next(value) { const f = onNext; onNext = null; f?.(value); }
// 하던 것을 두고 길로 나간다. 마친 걸음까지는 남아 있어 다시 오면 거기서 잇는다
function leave() { turn += 1; onNext = null; sound.stop(); endSet(false); home(); }

const toast = (msg) => {
  el.querySelectorAll('.toast').forEach((n) => n.remove());
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = msg;
  el.appendChild(d); setTimeout(() => d.remove(), 2400);
};
const top = (_, float) => `<button class="x${float ? ' f' : ''}" data-x aria-label="${esc(t().close)}">${XI}</button>${bar.n ? `<div class="prog${float ? ' lite' : ''}"><b style="width:${(((bar.i + 1) / bar.n) * 100).toFixed(1)}%"></b></div>` : ''}`;

/* ── 엔진에 넘기는 판 ── */
function startSet(order, length) {
  endSet(false);
  if (coach && !record.ready) record = createRecord({ coach, onTrouble: (e) => console.warn('기록을 멈춤', e) });
  set = record.start(order, { length });
  // 오늘 튜터가 권한 말이 있으면, 그 말을 보고 처음 연 판을 잇는다
  const today = status().today;
  const said = state.said.findLast?.((s) => s.key === today && s.rec);
  if (said && set.setId) {
    const r = linkSet(recs, { recId: said.rec, setId: set.setId }, now());
    if (r.linked) { recs = r.recs; save(); }
  }
  return set;
}
function endSet(completed) { const s = set; set = null; s?.end(completed); }
const unitsOf = (text) => {
  for (const d of Object.values(DAYS)) for (const h of [...d.homework.must, ...d.homework.more]) if (h.word === text) return h.units;
  return [];
};
const NO_ASK = { heard() {}, help() {}, answer() {} };
const ask = ({ kind, text }) => (set ? set.ask(itemOf({ kind, text, units: unitsOf(text) })) : NO_ASK);
const hear = (q, key) => { play(key).then((ok) => { if (ok !== null) q.heard(ok); }); };

function complete(order) {
  try {
    // 새벽 4시를 넘겨 밤 정리를 마치면 다음 Day에 적히지 않게 「더 하기」로 친다
    const st = status();
    const as = order === 'night' && st.open !== P.MORE ? P.MORE : order;
    const r = P.completeOrder(state, as, now());
    state = r.state; save(); return r;
  } catch (e) { console.warn(e); return { closedDay: null, notices: {} }; }
}

/* ── 튜터의 말 ── */
function tutorSay(reason, { slots = {}, sticky = false, advise = false, key = status().today } = {}) {
  const tutor = state.prefs.tutor;
  if (!tutor || !LINES) return null;
  const base = { reason, lang: lang(), tutor, slots };
  if (sticky) {
    const was = P.saidToday(state, key, reason, (s) => tutorLineById(s.id, base, LINES));
    const line = was && tutorLineById(was.id, base, LINES);
    if (line) return line.text;
  }
  try {
    const line = pickTutorLine({ ...base, used: state.said.map((s) => s.id) }, LINES);
    let rec = null;
    if (advise) { const r = addRecommendation(recs, { reason }, now()); recs = r.recs; rec = r.id; }
    state = P.addSaid(state, { key, reason, id: line.id, rec }); save();
    return line.text;
  } catch (e) { console.warn(e); return null; }
}
const tutorRow = (text, label = NAME[state.prefs.tutor], cls = '') => (text ? `<div class="tut ${cls}"><img src="${img(`tutor-${state.prefs.tutor}`)}" alt=""><p>${label ? `<b>${esc(label)}</b>` : ''}${esc(text)}</p></div>` : '');
const morningTalk = () => state.prefs.tutorTalk === 'morning_night';

const ctx = { el, t, img, play, later, rm, guide, next: () => next(), ask, hear, top, local, toast, sound: (k) => SOUND_TEXT[lang()][k] ?? k, size: () => dim, onFit: (f) => fits.push(f) };
const F = createFrames(ctx);
const R = createRounds(ctx, F);
const label = (day, order) => `<span>${esc(t().day(day))}</span><span class="sep"></span><span>${esc(t().order[order])}</span>`;

/* ── 오늘 장면 ── */
const SCENES = {
  intro: () => ({ html: `<div class="scr scene">${F.stage()}<button class="x f" data-x aria-label="${esc(t().close)}">${XI}</button>
      <div class="sheet"><p class="say">${esc(t().introSay)}</p><p class="body" style="margin:-6px 0 0">${esc(t().introBody)}</p></div></div>`, mount(r) { F.bindSign(r, false); } }),
  meetA: () => ({ html: `<div class="scr">${top()}<div class="lesson"><div class="lbl">${esc(t().newLetter)}</div><p class="say">${esc(t().aSay)}</p>
      <div class="glyphbox" id="gA" style="width:280px;height:280px;margin-top:20px;cursor:pointer"></div>
      <div class="center" style="margin-top:8px">${F.spk(t().listen, 'a')}</div><p class="body" style="margin-top:22px">${esc(t().aBody)}</p></div>
      <div class="act"><button class="cta k" data-next>${esc(t().next)}</button></div></div>`,
  mount(r) {
    const bx = r.querySelector('#gA'), c = felted(glyph('ㅏ', 200, '#AE322A', 280)); bx.appendChild(c);
    const sr = stemRight(c);
    const grow = () => { if (rm()) return; c.style.transition = 'none'; c.style.clipPath = `inset(0 ${280 - sr}px 0 0)`; c.getBoundingClientRect(); c.style.transition = 'clip-path .5s cubic-bezier(.3,1,.4,1) .15s'; c.style.clipPath = 'inset(0 0 0 0)'; };
    grow(); play('a'); bx.onclick = () => { grow(); play('a'); };
  } }),
  meetG: () => F.meet('meetG', { say: t().gSay, body: t().gBody, ch: 'ㄱ', snd: 'g', img: 'lamp', h: 246, word: '가로등', wsnd: 'garodeung' }),
  buildGa: () => F.make('buildGa', { pic: 'tote', body: t().gaBody, steps: [{ ch: '가', move: [0], known: [], snd: 'ga', say: t().gaSay, done: t().gaDone }] }),
  buildNa: () => F.make('buildNa', { pic: 'tote', obj: 'laptop', hear: 'n', body: t().naBody, steps: [{ ch: '나', move: [0], known: [], snd: 'na', say: t().naSay, done: t().naDone }] }),
  trace: () => ({ html: `<div class="scr">${top()}<div class="lesson"><div class="lbl">${esc(t().write)}</div><p class="say">${esc(t().trSay)}</p>
      <div class="trace" id="tr"><button class="clear" data-clear>${esc(t().clear)}</button></div><p class="fb" id="fb"></p></div>
      <div class="act"><button class="cta k" data-next disabled>${esc(t().next)}</button></div></div>`, mount(r) { F.traceMount(r); } }),
  listen: () => F.quiz('listen', t().hear, [['ga', '가'], ['na', '나']], 2),
  // 주문 쪽지의 빈 ㄱ을 채워 가방을 고른다(실수 고치기 이야기는 첫 주에 둘째 날 하루만 둔다)
  errand: () => F.help('errand', {
    lbl: t().slip, wrote: t().yourSlip, slip: true, word: '가방', say: t().askSay, img: ['askbag', 'gotbag'],
    note: (n) => [['가', n ? '#AE322A' : '#D8D1C5', { idx: [1], col: '#2a1f19' }], ['방', '#2a1f19']],
    gl: ['', t().bag], fix: t().askFix, snd: 'gabang', want: t().hear, ps: [['g', 'ㄱ'], ['n', 'ㄴ']], ok: 'g', right: t().askRight, wrong: t().askWrong,
  }),
  sign: () => ({ html: `<div class="scr scene">${F.stage()}${top(null, true)}${F.readSheet(t().sgAsk[0], t().sgBody)}</div>`, mount(r) { F.bindSign(r, true); } }),

  meetB: () => F.meet('meetB', { say: t().bSay, body: t().bBody, ch: 'ㅂ', snd: 'b', img: 'basket', h: 178, word: '바구니', wsnd: 'baguni' }),
  meetNg: () => F.meet('meetNg', { say: t().ngSay, body: t().ngBody, ch: '방', lab: 'ㅇ', under: true, snd: 'ang', img: 'ball', h: 140, word: '공', wsnd: 'gong' }),
  build2: () => F.make('build2', { pic: 'board', steps: [{ ch: '방', move: [0, 2], known: [1], ms: ['b', 'ang'], snd: 'bang', say: t().bangSay, done: t().bangGloss },
    { ch: '빵', move: [1], known: [2], from: [0, null, 1, 2], snd: 'bbang', say: `${t().bangGloss} ${t().ppSay}`, done: t().ppGloss, note: t().ppNote }] }),
  puff: () => F.puff(),
  listen2: () => F.quiz('listen2', t().hear, [['bang', '방'], ['bbang', '빵']], 2),
  fix: () => F.help('fix', { word: '빵', say: t().te2Say, img: ['key', 'gotbread'], hi: 224, note: (a) => [[a ? '빵' : '방', '#AE322A']], gl: [t().room, t().bread], fix: t().fix2, snd: 'bbang', want: t().hear, ps: [['n', 'ㄴ'], ['b', 'ㅂ']], ok: 'b', right: t().te2Right, wrong: t().te2Wrong }),
  sign2: () => F.signDay('day2', { off: ['dimPP', 'dimNG'], on: 'litBread', glow: 'glowPpang', word: '빵', snd: 'bbang', ps: [['bang', '방'], ['bbang', '빵']], say: t().sg2Say, body: t().sg2Body }),

  meetO: () => F.meetO(),
  meetCh: () => F.meet('meetCh', { say: t().chSay, body: t().chBody, ch: '꽃', lab: 'ㅊ', under: true, snd: 'at', img: 'hung', h: 148, word: '꽃', wsnd: 'kkot' }),
  build3: () => F.make('build3', { pic: 'planter', bloom: true, steps: [{ ch: '공', move: [0], known: [1, 2], snd: 'gong', say: t().gongSay, done: t().gongGloss, note: t().gongNote, thing: 'ball' },
    { ch: '꽃', move: [2, 3], known: [], from: { 0: 0, 1: 1 }, ms: [['g', 'kk'], 'at'], snd: 'kkot', say: t().kkotSay, done: t().kkotGloss, note: t().kkotNote }] }),
  // 꽃집에 보내는 내 문자를 조각 둘로 짓는다
  order3: () => F.help('order3', {
    lbl: t().text, wrote: t().yourText, msg: true, word: '꽃', say: t().ask3Say, img: ['askflower', 'gotflower'], hi: 224,
    note: (n, g) => [[!n ? '고' : n > 1 ? '꽃' : g.has('g') ? '꼬' : '곷', '#AE322A']],
    gl: ['', t().flower], fix: t().fix3, snd: 'kkot', want: t().hear, ps: [['ch', 'ㅊ'], ['n', 'ㄴ'], ['g', 'ㄱ']], ok: ['g', 'ch'], right: t().ask3Right, wrong: t().ask3Wrong,
  }),
  sign3: () => F.signDay('day3', { off: ['dimKK', 'dimO', 'dimCH'], on: 'litFlower', glow: 'glowKkot', word: '꽃', snd: 'kkot', ps: [['gong', '공'], ['kkot', '꽃']], say: t().sg3Say, body: t().sg3Body }),
};
// [화면, 그 화면에서 엔진에 넘기는 문항 수]
const LESSONS = {
  1: [['intro', 0], ['meetA', 0], ['meetG', 0], ['buildGa', 0], ['buildNa', 0], ['trace', 0], ['listen', 2], ['errand', 1], ['sign', 1]],
  2: [['meetB', 0], ['meetNg', 0], ['build2', 0], ['puff', 0], ['listen2', 2], ['fix', 1], ['sign2', 1]],
  3: [['meetO', 0], ['meetCh', 0], ['build3', 0], ['order3', 1], ['sign3', 1]],
};

async function runScene(day, replay = false) {
  const steps = LESSONS[day];
  const from = replay ? 0 : Math.min(P.halfwayAt(state, day, 'scene'), steps.length - 1);
  startSet(replay ? 'more' : 'scene', steps.slice(from).reduce((a, s) => a + s[1], 0));
  for (let i = from; i < steps.length; i++) {
    bar = { i, n: steps.length };
    await show(SCENES[steps[i][0]]);
    if (!replay && i + 1 < steps.length) { state = P.setHalfway(state, { day, order: 'scene', at: i + 1 }); save(); }
  }
  endSet(true);
}

/* ── 낱말을 읽는 차례들 ── */
const wordsUpTo = (day) => {
  const out = [];
  for (let d = 1; d <= Math.min(day, LAST_BUILT); d++) {
    const D = DAYS[d];
    for (const w of [...D.scene.flatMap((s) => s.options ?? []), ...D.homework.must.map((h) => h.word), ...D.homework.more.map((h) => h.word)]) if (!out.includes(w)) out.push(w);
  }
  return out;
};
const HOMEWORK_SPOT = { 가방: 'sign1' };

async function runHomework(day) {
  const list = DAYS[day].homework.must;
  const from = Math.min(P.halfwayAt(state, day, 'homework'), list.length - 1);
  startSet('homework', list.length - from);
  for (let i = from; i < list.length; i++) {
    const text = list[i].word;
    bar = { i, n: list.length };
    await show(() => R.read({ day, text, spot: HOMEWORK_SPOT[text] ?? SPOT_OF[text], lbl: label(day, 'homework'), tail: `<button class="later" data-x>${esc(t().later)}</button>` }));
    if (i + 1 < list.length) { state = P.setHalfway(state, { day, order: 'homework', at: i + 1 }); save(); }
  }
  endSet(true);
}

// 엔진이 고르는 판: 아는 낱말을 후보로 주고, 엔진이 고른 것을 낸다. 더 낼 것이 없으면 일찍 끝난다
async function runChosen(order, { day, words, n, lead = null, speak = false }) {
  const s = startSet(order, n);
  const left = words.slice();
  let asked = 0;
  for (; asked < n; asked++) {
    let text, spot, why = null;
    if (lead && asked === 0) { text = lead.text; spot = lead.spot; } else {
      const got = s.pick(left.map((w) => itemOf({ kind: 'read', text: w, units: unitsOf(w) })));
      if (!got) break;
      text = parseKey(got.item.itemKey).text; why = got.why;
    }
    const at = left.indexOf(text); if (at >= 0) left.splice(at, 1);
    const said = speak && morningTalk() && MORNING_REASONS.includes(why?.code) ? tutorSay(why.code, { slots: { name: text } }) : null;
    bar = { i: asked, n };
    await show(() => R.read({ day, text, spot: spot ?? SPOT_OF[text], lbl: order === 'morning' ? label(day, 'morning') : `<span>${esc(t().order[order])}</span>`, tail: said ? tutorRow(said) : '' }));
  }
  endSet(true);
  return asked;
}

const endPic = (day) => (day === 1 ? 'dayend' : `dayend${day}`);
async function runNight(day) {
  // 다음 화면의 사진과 튜터 얼굴을 미리 받아 둔다(느린 전화에서 빈 카드가 먼저 보였다)
  [endPic(day), 'day1', 'tutor-kkamong', 'tutor-marin'].forEach((k) => { new Image().src = img(k); });
  // 새벽 4시를 넘겨 들어와도 방금 닫은 Day를 하던 날의 것을 본다
  const key = state.closed.findLast?.((c) => c.day === day)?.key ?? status().today;
  const since = P.dayStart(key);
  const missed = record.missedSince(since).filter((w) => SPOT_OF[w]).slice(0, 3);
  const today = tutorSay('day.close', { sticky: true, key });
  const ahead = t().preview[day + 1];
  const tail = () => `${tutorRow(today, t().today, 'tline')}${ahead ? `<div class="tut"><img src="" alt="" style="visibility:hidden"><p>${esc(ahead)}</p></div>` : ''}`.replace('<img src="" alt="" style="visibility:hidden">', '<span style="width:40px;flex:none"></span>');
  if (missed.length) startSet('night', missed.length);
  for (let i = 0; i < Math.max(1, missed.length); i++) {
    const final = i >= missed.length - 1;
    bar = missed.length > 1 ? { i, n: missed.length } : { i: 0, n: 0 };
    await show(() => R.night({ day, text: missed[i] ?? null, pic: endPic(day), lbl: label(day, 'night'), mid: final ? tail() : '', last: final ? t().finish : undefined }));
  }
  if (missed.length) endSet(true);
}

/* ── 튜터 고르기 ── */
const tutorPick = () => ({
  html: `<div class="scr tpick"><div class="pic-top"><img src="${img('day1')}" alt=""></div>
    <div class="head"><div class="lbl">${esc(t().dayDone(1))}</div><p class="say">${esc(t().tutorAsk)}</p></div>
    <div class="foot"><div class="cards">${['kkamong', 'marin'].map((k) => `<button class="card" data-t="${k}"><img src="${img(`tutor-${k}`)}" alt=""><span class="nm" lang="ko">${NAME[k]}</span><p class="who">${esc(t().tutors[k][0])}</p><p class="line">${esc(t().tutors[k][1])}</p></button>`).join('')}</div>
    <p class="nt">${esc(t().tutorReads)}</p><p class="nt sub">${esc(t().tutorChange)}</p></div></div>`,
  mount(r) {
    let done = false;
    r.querySelectorAll('.card').forEach((b) => { b.onclick = () => {
      if (done) return; done = true;
      b.classList.add('on'); play('earn');
      state = P.setPrefs(state, { tutor: b.dataset.t }); save();
      later(next, rm() ? 0 : 450);
    }; });
  },
});

/* ── 하루 끝 ── */
const TILES = {
  1: [['가', 'ga', 'ㄱ<i>+</i>ㅏ'], ['나', 'na', 'ㄴ<i>+</i>ㅏ']],
  2: [['방', 'bang', 'ㅂ<i>+</i>ㅏ<i>+</i>ㅇ'], ['빵', 'bbang', 'ㅃ<i>+</i>ㅏ<i>+</i>ㅇ']],
  3: [['공', 'gong', 'ㄱ<i>+</i>ㅗ<i>+</i>ㅇ'], ['꽃', 'kkot', 'ㄲ<i>+</i>ㅗ<i>+</i>ㅊ']],
};
function calendar() {
  if (state.prefs.calendar === 'hidden') return '';
  const st = status();
  return `<div class="cal"><div><div class="n">${st.closedDays}</div><div class="nl">${esc(t().closedDays(st.closedDays))}</div></div>
    <div class="week">${st.week.map((d, i) => `<i class="${d.studied ? 'on' : ''}${i === 6 ? ' now' : ''}" aria-label="${d.key}${d.studied ? ` ${esc(t().studied)}` : ''}">${esc(t().week[P.weekdayOf(d.key)])}</i>`).join('')}</div></div>`;
}
const dayEnd = (day) => () => ({
  html: `<div class="scr"><div class="endimg"><img src="${img(endPic(day))}" alt=""></div>
      <div class="endbody"><div class="donehead"><p class="say">${esc(t().dayDone(day))}</p></div>
      <div class="lbl">${esc(t().canReadNow)}</div>
      <div class="tiles" lang="ko">${TILES[day].map(([c, s, p]) => `<div class="rdc"><button class="rd" data-snd="${s}" aria-label="${c}" data-c="${c}"></button><span class="parts">${p}</span></div>`).join('')}</div>${calendar()}</div>
      <div class="act"><button class="cta k" data-next>${esc(t().street)}</button></div></div>`,
  mount(r) {
    play('earn');
    const body = r.querySelector('.endbody');
    const fit = () => el.style.setProperty('--eb', `${body.offsetHeight + dim.sb + 90 + 4}px`);
    fit(); ctx.onFit(fit);
    r.querySelectorAll('.rd').forEach((b) => { b.style.backgroundImage = `url(${img('felt')})`; b.appendChild(felted(glyph(b.dataset.c, 50, '#2a1f19', 84), .5)); });
    if (!rm()) r.querySelectorAll('.rdc').forEach((c, i) => c.animate([{ transform: 'scale(.9)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 280, delay: 120 + i * 120, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'backwards' }));
  },
});

/* ── 돌아온 날 ── */
const returnDay = (line, day) => () => ({
  html: `<div class="scr scene"><div class="cover" id="cv"><img src="${img('street')}" alt="" style="object-position:50% 62%"></div>
    <div class="sheet rs"><div class="lbl">${esc(t().order.return)}</div><p class="say">${esc(t().backSay)}</p>
    <ol class="steps">${t().backSteps(day).slice(0, day <= LAST_BUILT ? 3 : 2).map((s, i) => `<li><span class="mono">${i + 1}</span>${esc(s)}</li>`).join('')}</ol>${tutorRow(line)}
    <button class="cta k" data-next style="margin-top:16px">${esc(t().begin)}</button></div></div>`,
  mount(r) { coverFit(r); },
});
const recap = (day) => () => ({
  html: `<div class="scr scene"><div class="cover" id="cv"><img src="${img(endPic(day))}" alt="" style="object-position:50% 56%"></div>${top(null, true)}
    <div class="sheet rs"><div class="lbl">${esc(t().storySay)}</div><p class="say">${esc(t().mapSay[(day - 1) * 2 + 1])}</p><button class="cta k" data-next style="margin-top:20px">${esc(t().next)}</button></div></div>`,
  mount(r) { coverFit(r); },
});
function coverFit(r) {
  const fit = () => { r.querySelector('#cv').style.height = `${dim.H - r.querySelector('.sheet').offsetHeight + 24}px`; };
  fit(); ctx.onFit(fit);
}
async function runReturn() {
  const st = status();
  const closed = state.closed.at(-1)?.day ?? 0;
  const line = tutorSay('day.return', { sticky: true, advise: true });
  bar = { i: 0, n: 0 };
  await show(returnDay(line, st.day));
  if (closed) await show(recap(Math.min(closed, LAST_BUILT)));
  const words = closed ? wordsUpTo(closed) : ['가', '나'];
  await runChosen('return', { day: 0, words, n: Math.min(EXTRA_WORDS, words.length) });
  complete('return');
  home();
}

/* ── 하루를 잇는 길 ── */
async function runDay() {
  let st = status();
  if (st.open !== 'day' || st.day > LAST_BUILT) { home(); return; }
  if (st.pickTutor) await show(tutorPick);
  const day = st.day;
  for (const order of ['morning', 'scene', 'homework']) {
    st = status();
    if (st.day !== day || st.open !== 'day' || !st.orders.includes(order) || st.done.includes(order)) continue;
    if (order === 'morning') { const words = wordsUpTo(day - 1); await runChosen('morning', { day, words, n: Math.min(MORNING_WORDS[day], words.length), speak: true }); }
    if (order === 'scene') await runScene(day);
    if (order === 'homework') await runHomework(day);
    const r = complete(order);
    if (r.closedDay) { await closeDay(r.closedDay); return; }
  }
  home();
}
async function closeDay(day) {
  bar = { i: 0, n: 0 };
  if (status().pickTutor) await show(tutorPick);
  await runNight(day);
  complete('night');
  await show(dayEnd(day));
  home();
}
async function runReplay(day) {
  await runScene(day, true);
  complete(P.MORE);
  bar = { i: 0, n: 0 };
  await show(dayEnd(day));
  home();
}
async function runMore() {
  const day = Math.min(state.closed.at(-1)?.day ?? 1, LAST_BUILT);
  const extra = DAYS[day].homework.more[0]?.word;
  const words = wordsUpTo(day);
  await runChosen('more', { day, words, n: Math.min(EXTRA_WORDS, words.length), lead: extra ? { text: extra, spot: MORE_SPOT[day] } : null });
  complete(P.MORE);
  home();
}

/* ── 첫 화면 ── */
const title = () => ({
  html: `<div class="scr home-a"><div class="tst" id="tst"><img class="base" src="${img('titlePlate')}" alt="">
      <img class="mg1" id="mg1" src="${img('titleMongle')}" alt="" style="${box(SIGN.title.mongle)}"><img src="${img('titleCase')}" alt="" style="${box(SIGN.title.case)}"></div>
      <button class="tapgo" data-go aria-label="${esc(t().start(1))}"></button>
      <div class="a-top"><div class="row"><div class="brand">${esc(t().brand)}</div></div><p class="say">${esc(t().titleSay)}</p></div>
      <div class="cue" aria-hidden="true"><b>${esc(t().tapStart)}</b><span class="mono">${esc(t().cueSub)}</span></div></div>`,
  mount(r) {
    const fit = () => {
      const w = Math.max(421.6, 390 + dim.bleed * 2 + 4), h = w * 1.5;
      Object.assign(r.querySelector('#tst').style, { width: `${w}px`, height: `${h}px`, left: `${-(w - 390) / 2}px`, top: `${dim.H - h}px` });
      el.style.setProperty('--pt', `${Math.max(0, dim.H - h)}px`);
    };
    fit(); ctx.onFit(fit);
    const m = r.querySelector('#mg1'); let going = false;
    const hop = () => { if (!rm()) m.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(0) scale(1.04,1)', offset: .2 }, { transform: 'translateY(-18px) scale(.985,1.03)', offset: .5 }, { transform: 'translateY(0) scale(1.04,1)', offset: .8 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 640, easing: 'ease-in-out' }); };
    if (!rm()) m.animate([{ transform: 'scale(1,1)' }, { transform: 'scale(1.012,.988)' }, { transform: 'scale(1,1)' }], { duration: 3200, delay: 1700, iterations: Infinity, easing: 'ease-in-out' });
    r.querySelector('[data-go]').onclick = () => { if (going) return; going = true; m.getAnimations().forEach((a) => a.cancel()); hop(); play('mii'); later(runDay, rm() ? 0 : 560); };
    if (first('hop')) later(hop, 900);
  },
});

/* ── 길 ── */
function mapScreen() {
  const st = status();
  const closed = state.closed.length;
  const walking = st.open === 'day' && st.day <= LAST_BUILT;
  const D = walking ? st.day : Math.max(1, Math.min(closed, LAST_BUILT));
  const halfway = walking && (state.halfway?.day === D || (st.done ?? []).length > 0);
  const lf = Math.min(closed, LAST_BUILT);
  const X = SIGN.street, g = MG[D - 1];
  const lit = LIT[walking ? D - 1 : D] ?? LIT[D - 1];
  const pct = (p) => `left:${p[0]}%;top:${p[1]}%`;
  const evening = st.open === P.MORE && st.night;
  const line = walking && morningTalk() ? tutorSay('day.open', { sticky: true, advise: true }) : null;
  const nextTag = !walking && TAG[D] ? `<button class="place next" data-place="${D}" style="${pct(TAG[D])}"><span>${esc(t().places[D])}</span>${closed < LAST_BUILT ? `<span class="mono">${esc(t().tomorrow)}</span>` : ''}</button>` : '';
  const pin = walking ? `<button class="place today" id="pin" data-go style="${pct(PIN[D - 1])}"><span>${esc(halfway ? t().resume : t().goTo[D - 1])}</span></button>`
    : evening ? `<button class="place today" id="pin" data-evening style="${pct(PIN[D - 1])}"><span>${esc(t().evening)}</span></button>`
      : `<button class="place more" data-more style="${pct(PIN[D - 1])}"><span>${esc(t().readMore)}</span></button>`;
  const say = !walking && closed >= LAST_BUILT && !evening ? `${t().mapSay[5]}\n${t().soon}` : t().mapSay[(D - 1) * 2 + (walking ? 0 : 1)];
  return {
    html: `<div class="scr home-b"><div class="map" style="--sx:${lit[0]}%;--sy:${lit[1]}%"><img class="m0" src="${img('street')}" alt=""><img class="m1" src="${img('street')}" alt="">${LITS.slice(0, lf).flat().map((k) => `<img class="lit" id="${k}" src="${img(k)}" alt="" style="${box(X[k])}">`).join('')}
        <div class="mg" id="mg" style="${pct(g)};transform:scale(${g[2]})"><i></i><img src="${img('streetMongle')}" alt=""></div></div>
        <div class="map over">${PLACES.map((p, i) => `<button class="spot" data-place="${i}" style="${pct(p)}" aria-label="${esc(t().places[i])}"></button>`).join('')}${nextTag}${pin}</div>
        <div class="a-top b"><div class="row"><div class="brand">${esc(walking ? t().day(D) : t().dayDone(D))}</div><button class="gear" data-set aria-label="${esc(t().settings)}">${GEAR}</button></div>${line ? tutorRow(line) : `<p class="say">${esc(say)}</p>`}</div></div>`,
    mount(r) {
      const fit = () => {
        const w = Math.max(453.5, 390 + dim.bleed + 41.5), h = w * 1.5;
        r.querySelectorAll('.map').forEach((n) => Object.assign(n.style, { left: '-40.8px', top: `${dim.H - h + (dim.H < 790 ? 26 : 0)}px`, width: `${w}px`, height: `${h}px` }));
        const mw = (X.mongle.w / 100) * w; Object.assign(r.querySelector('#mg img').style, { width: `${mw.toFixed(1)}px`, marginLeft: `${(-mw / 2).toFixed(1)}px` });
        // 화면 가장자리의 이름표는 안쪽으로 밀어 넣는다
        const pr = el.getBoundingClientRect(), k = pr.width / 390;
        r.querySelectorAll('.place').forEach((e) => { e.style.marginLeft = '0px'; const b = e.getBoundingClientRect(), L = (b.left - pr.left) / k, Rr = (b.right - pr.left) / k; const d = L < 10 ? 10 - L : Rr > 380 ? 380 - Rr : 0; if (d) e.style.marginLeft = `${d}px`; });
        // 내일 갈 가게 이름표와 단추가 닿으면 단추를 내린다(둘이 붙으면 무엇이 안내이고 무엇이 누르는 것인지 갈리지 않는다)
        const tag = r.querySelector('.place.next'), go = r.querySelector('.place.today,.place.more'); go.style.marginTop = '0px';
        if (tag) { const a = tag.getBoundingClientRect(), b = go.getBoundingClientRect(); if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom + 10 * k > b.top) go.style.marginTop = `${(a.bottom + 10 * k - b.top) / k}px`; }
      };
      fit(); ctx.onFit(fit);
      r.querySelector('[data-set]').onclick = settings;
      r.querySelectorAll('[data-go]').forEach((b) => { b.onclick = runDay; });
      r.querySelectorAll('[data-evening]').forEach((b) => { b.onclick = () => closeDay(D); });
      r.querySelectorAll('[data-more]').forEach((b) => { b.onclick = runMore; });
      r.querySelectorAll('[data-place]').forEach((b) => { b.onclick = () => {
        const d = Number(b.dataset.place) + 1;
        if (d <= closed || (walking && d === st.day)) openCard(d);
        else toast(d > LAST_BUILT ? t().soon : t().opensOn(d));
      }; });
      const mg = r.querySelector('#mg'), im = mg.querySelector('img'), p = r.querySelector('#pin'); let wait = 900;
      // 새 아침: 몽글이 어제 가게에서 오늘 가게 앞까지 길을 따라 오른다
      if (walking && ROAD[D] && first(`walk:${D}`) && !rm()) {
        const Q = ROAD[D], n = Q.length - 1, ms = 420, d0 = 600, s0 = MG[D - 2][2], s1 = g[2]; wait = d0 + ms * n + 700;
        mg.animate(Q.map((q, i) => ({ left: `${q[0]}%`, top: `${q[1]}%`, transform: `scale(${(s0 + ((s1 - s0) * i) / n).toFixed(3)})` })), { duration: ms * n, delay: d0, fill: 'backwards' });
        im.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-11px)', offset: .5 }, { transform: 'translateY(0)' }], { duration: ms, delay: d0, iterations: n, easing: 'ease-in-out' });
        p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: d0 + ms * n, fill: 'backwards' });
      }
      // 막 마친 날: 오늘 읽은 글자가 간판에서 하나씩 켜진다(둘째 날에는 첫날의 가 옆 방까지 켜져 가방이 된다)
      if (!walking && closed && first(`lit:${D}`)) LIT_SOUNDS[D - 1].forEach(([id, s], i) => {
        const e = r.querySelector(`#${id}`), d = 500 + i * 1100;
        if (!rm()) e.animate([{ opacity: 0, transform: 'scale(1.18)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 420, delay: d, fill: 'backwards', easing: 'cubic-bezier(.3,1.3,.5,1)' });
        later(() => play(s), d + 60);
      });
      if (p && walking) later(() => {
        if (!p.isConnected || !guide('pin')) return;
        const pr = el.getBoundingClientRect(), k = pr.width / 390, b = p.getBoundingClientRect(), x = (b.left - pr.left) / k + (b.width / k) * .34, y = (b.top - pr.top) / k + (b.height / k) * .6;
        F.hint([[x + 46, y + 80], [x + 46, y + 80], [x, y], [x, y]], 1500);
      }, wait);
    },
  };
}

/* ── 오늘 한 장(가게를 누르면) ── */
const CARDS = {
  1: { pic: 'day1', snd: 'gabang', word: '가방', ch: '가', off: ['dimB'], on: (n) => (n >= 2 ? ['litA', 'litB'] : ['litA', 'dimB']) },
  2: { pic: 'day2', snd: 'bbang', word: '빵', ch: '빵', off: ['dimPP', 'dimNG'], on: () => ['litBread'] },
  3: { pic: 'day3', snd: 'kkot', word: '꽃', ch: '꽃', off: ['dimKK', 'dimO', 'dimCH'], on: () => ['litFlower'] },
};
function openCard(d) {
  const n = state.closed.length, did = n >= d, C = CARDS[d];
  const say = t().cSay[d][did ? (d === 1 && n >= 2 ? 2 : 1) : 0];
  show(() => ({
    html: `<div class="scr home-c"><div class="chead"><div class="brand">${esc(t().places[d - 1])}</div><div class="mono">${esc(t().day(d))}</div></div>
        <div class="photo"><img src="${img(C.pic)}" alt="">${(did ? C.on(n) : C.off).map((k) => `<img class="ov" data-ov="${k}" src="${img(k)}" alt="">`).join('')}<button class="hitp" data-snd="${C.snd}" aria-label="${C.word}"></button></div>
        <div class="c-body"><p class="say">${esc(say)}</p>${F.eqRow(C.ch, did)}</div>
        <div class="act"><button class="cta k" data-start><span>${esc(did ? t().replay(d) : t().start(d))}</span></button><button class="link bk" data-x>${esc(t().street)}</button></div></div>`,
    mount(r) {
      F.eqDraw(r);
      r.querySelector('[data-start]').onclick = () => (did ? runReplay(d) : runDay());
      // 꺼진 글자 그림을 사진의 object-fit: cover(가운데, 위 20%) 자리에 맞춰 얹는다
      const fit = () => {
        const ph = r.querySelector('.photo'), G = d === 1 ? SIGN : SIGN[C.pic], [W0, H0] = G.size, bw = ph.clientWidth, bh = ph.clientHeight, s = Math.max(bw / W0, bh / H0), rw = W0 * s, rh = H0 * s, ox = (bw - rw) * .5, oy = (bh - rh) * .2;
        r.querySelectorAll('[data-ov]').forEach((o) => { const q = G[o.dataset.ov]; Object.assign(o.style, { left: `${ox + (q.l / 100) * rw}px`, top: `${oy + (q.t / 100) * rh}px`, width: `${(q.w / 100) * rw}px`, height: `${(q.h / 100) * rh}px` }); });
      };
      fit(); ctx.onFit(fit);
    },
  }));
}

/* ── 설정 ── */
function settings() {
  let asking = false;
  const seg = (name, opts, title) => `<div class="seg" role="group" aria-label="${esc(title)}">${opts.map(([v, text, face]) => `<button data-k="${name}" data-v="${v}" aria-pressed="${String(name === 'language' ? lang() : state.prefs[name]) === v}">${face ? `<img src="${img(`tutor-${face}`)}" alt="">` : ''}<span>${esc(text)}</span></button>`).join('')}</div>`;
  const make = () => {
    const s = t().set;
    const row = (name, body) => `<div class="srow"><p class="nm">${esc(name)}</p>${body}</div>`;
    return {
      html: `<div class="scr"><button class="x" data-x aria-label="${esc(t().close)}">${XI}</button><div class="setb"><h1>${esc(t().settings)}</h1>
        ${row(s.language, seg('language', [['mn', 'Монгол'], ['en', 'English']], s.language))}
        ${state.closed.length ? row(s.tutor, seg('tutor', [['kkamong', '까몽', 'kkamong'], ['marin', '마린', 'marin']], s.tutor)) + row(s.talk, seg('tutorTalk', [['morning_night', s.talkBoth], ['night', s.talkNight]], s.talk)) : ''}
        ${row(s.finger, seg('fingerGuide', [['once_per_new_frame', s.on], ['off', s.off]], s.finger))}
        ${row(s.motion, seg('reduceMotion', [['system', s.motionDevice], ['on', s.motionLess]], s.motion))}
        ${row(s.calendar, seg('calendar', [['shown', s.show], ['hidden', s.hide]], s.calendar))}
        ${row(s.clear, asking ? `<p class="ask">${esc(s.clearAsk)}</p><div class="seg" role="group" aria-label="${esc(s.clear)}"><button data-keep>${esc(s.keep)}</button><button data-clear>${esc(s.clearYes)}</button></div>` : `<button class="wipe" data-ask>${esc(s.clear)}</button>`)}</div></div>`,
      mount(r) {
        r.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { state = P.setPrefs(state, { [b.dataset.k]: b.dataset.v }); save(); again(); }; });
        const on = (q, f) => { const b = r.querySelector(q); if (b) b.onclick = f; };
        on('[data-ask]', () => { asking = true; again(); });
        on('[data-keep]', () => { asking = false; again(); });
        on('[data-clear]', wipe);
      },
    };
  };
  const again = () => { const y = el.querySelector('.setb')?.scrollTop ?? 0; redraw(); const b = el.querySelector('.setb'); if (b) b.scrollTop = asking ? b.scrollHeight : y; };
  show(make);
}
// 「연습 기록 비우기」: 이 앱의 저장 칸과, 엔진이 이 기기에 둔 손님 기록을 함께 비운다. 화면 언어는 남긴다
async function wipe() {
  endSet(false);
  const language = state.prefs.language;
  el.inert = true;
  try {
    // 엔진이 아직 열리는 중이면 기다리고, 못 열렸으면 한 번 더 연다. 그래도 없으면 비우지 않고 알린다(진도만 비우면 지난 기억이 새 Day 1에 이어진다)
    await coaching;
    if (!coach) await (coaching = openCoach());
    if (!coach || !(await coach.reset())?.ok) { el.inert = false; toast(t().set.clearFail); return; }
    ({ state, recs } = P.clearPracticeRecords(storage));
    if (language) { state = P.setPrefs(state, { language }); save(); }
    record = createRecord({ coach });
    home();
  } catch (e) { el.inert = false; console.warn(e); toast(t().set.clearFail); }
}

function home() {
  bar = { i: 0, n: 0 };
  const st = status();
  onNext = null;
  if (st.open === P.RETURN) { runReturn(); return; }
  turn += 1;
  const fresh = st.day === 1 && !state.opened.length && !state.halfway;
  const mine = turn;
  const make = () => (fresh ? title() : mapScreen());
  const screen = make();
  const open = () => { if (mine !== turn) return; el.inert = false; redraw = () => draw(make()); draw(screen); };
  const wait = pictures(screen.html);
  if (wait) { el.inert = true; wait.then(open); } else open();
}

/* ── 시작 ── */
let coaching = null;
async function openCoach() {
  try {
    const loaded = await import('/atlas/loader.js');
    const Atlas = loaded?.SynkAtlas ?? window.SynkAtlas;
    const c = Atlas.coach({ ...COACH_OPTIONS, banks: [...COACH_OPTIONS.banks], host: { ...COACH_OPTIONS.host } });
    await c.ready;
    coach = c;
    if (!set) record = createRecord({ coach, onTrouble: (e) => console.warn('기록을 멈춤', e) });
  } catch (e) { console.warn('학습 엔진 없이 시작한다', e); }
}
async function boot() {
  layout();
  addEventListener('resize', layout);
  addEventListener('pointerdown', () => sound.unlock(), { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.stop(); else if (!onNext && !set && el.querySelector('.home-a, .home-b')) home(); });
  const json = (u) => fetch(u).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${u} ${r.status}`))));
  coaching = openCoach();
  const [d1, d2, d3, lines] = await Promise.all([json('days/01.json'), json('days/02.json'), json('days/03.json'), json('tutor/lines.json'),
    document.fonts.load('760 48px "SUIT Variable"', '가'), document.fonts.load('650 20px "Inter Tight"', 'Aя'), loadFelt(img('felt'))]);
  DAYS = { 1: d1, 2: d2, 3: d3 }; LINES = lines;
  // 이미 하던 사람은 엔진이 지난 기억을 읽을 때까지 잠깐 기다린다(길어지면 먼저 연다)
  if (state.closed.length) await Promise.race([coaching, new Promise((r) => setTimeout(r, 1500))]);
  home();
  sound.warm(['mii', 'ga', 'na', 'a', 'g', 'n', 'earn', 'gabang']);
  const ahead = state.day <= 1 ? ['day1', 'tote', 'lamp', 'laptop', 'askbag', 'gotbag', 'hw-choco', 'hw-exit', 'hw-phone'] : state.day === 2 ? ['day2', 'board', 'puff', 'key', 'gotbread', 'hw-fruit', 'board8', 'hw-window'] : ['day3', 'planter', 'hung', 'askflower', 'gotflower', 'hw-workshop', 'hw-ballcase'];
  setTimeout(() => ahead.forEach((k) => { new Image().src = img(k); }), 600);
}
boot();
