// 시험장 화면 — 첫 화면 · 안내 · 시험장(듣기 방송 · 답안지 · 원고지) · 결과 · 연습 · 쓰기 스스로 매기기.
// 상태 계산과 창 자리 규칙은 exam.mjs, 글은 copy.mjs, 그래프는 chart.mjs, 원고지는 writing.mjs가 맡는다. 여기서는 DOM과 시계 · 소리만 다룬다.
// 엄격한 CSP: innerHTML · style 속성을 쓰지 않는다. 길이 값은 CSS 변수(style.setProperty)로만 준다.
// 실전 시험 중에는 대본 · 정답 · 해설을 화면에 그리지 않는다(대본은 합성 음성으로 읽을 때만 쓴다).
// 앱 안 모드(?embed=level): SYNK LEVEL 앱의 월드 틀이 같은 출처 틀로 띄운다. 부모의 init을 받기 전에는 기기 저장소를 건드리지 않고,
// 부모가 준 열쇠 머리 아래에만 적으며, TOPIK II 실전 하나만 연다. 말의 약속과 셈은 embed.mjs가 맡는다(파라미터가 없으면 웹 시험장 그대로).
import {
  itemsOf, pagesOf, newSession, currentSection, remainingMs, startClock, pauseClock, submitSection, closedKey, advance, skipBreak,
  choose, setWriting, reveal, unanswered, nextUnanswered, isAnswered, setFocus, scoreSection, scoredSections, resultLeadKeys, weakness, missedTraps, wrongNotes,
  writingSelfScore, setSelfScore, levelPoints, broadcastPlan, broadcastReady, broadcastStep, notePos, roomTick, recordBook, createSeat, shortcut,
  underlineParts, mmss, serialize, restore, WARN_MS, SECTION_ORDER, STORAGE_KEY,
} from './exam.mjs';
import { t, LANGS, LANG_NAMES, chooseLang } from './copy.mjs';
import { chartTree, renderTree } from './chart.mjs';
import { manuscript, marks, sheetRows, checkMockWriting, COLS } from './writing.mjs';
import { CARD, cardModel, drawCard, saveCanvas } from './card.mjs';
import {
  FULL_MOCK_STATE_V, EMBED_EXAM, isEmbed, headNames, createLink, paperOf, copyBrief, planCopy, freshRun, withResult, withScore, rowOf, leftMs,
  areaCounts, nextStep, nextAreas, AREAS, fitInsert, capOf, capWriting, hasProgress, readRunCopy, isRun, isRow, START_HOW, BLANK_CAP,
} from './embed.mjs';

const EXAM_FILES = { 'topik-i': 'data/topik-i-m01.json', 'topik-ii': 'data/topik-ii-m01.json' };
const EXAM_NAMES = { 'topik-i': 'TOPIK I', 'topik-ii': 'TOPIK II' };
const PLAN_ROWS = {
  'topik-i': [['listening', 1, 30, 40], ['reading', 1, 40, 60]],
  'topik-ii': [['listening', 1, 50, 60], ['writing', 1, 4, 50], ['reading', 2, 50, 70]],
};
const LANG_KEY = `${STORAGE_KEY}.lang`;
const TAB = Math.random().toString(36).slice(2);
const EMBED = isEmbed(window.location.search);
// 저장소가 막혔는지 열쇠 하나를 읽어 본다. 앱 안 모드는 제 열쇠 머리의 사본 열쇠로 본다(머리 밖의 열쇠는 읽지 않는다).
const openStore = (probe = 'x') => { try { const s = window.localStorage; s.getItem(probe); return s; } catch { return null; } };
// 앱 안 모드는 부모의 init을 받은 뒤에야 저장소를 연다(bootEmbed의 onInit). 그 전에는 저장소를 한 번도 읽거나 쓰지 않는다.
let store = EMBED ? null : openStore();
const memory = new Map();
const inMemory = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, v); }, removeItem: k => { memory.delete(k); } };
// 앱 안 모드에서 저장소가 막히면 메모리에 적는 척하지 않는다. 기기 사본을 적지 못하면 새 회를 열지 않는다(storageFailed).
const refusing = { getItem: () => null, setItem: () => { throw new Error('저장소가 막혀 있다'); }, removeItem: () => {} };
let storage = EMBED ? refusing : store || inMemory;
const reduced = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) || me?.calm() === true;
const phone = () => Boolean(window.matchMedia?.('(max-width: 760px)').matches);
// SYNK 앱들이 함께 쓰는 상자(play-common/me). 못 받았으면 지금처럼 이 앱의 기록만 쓴다. 앱 안 모드는 부모가 말과 기록을 준다.
const me = EMBED ? null : globalThis.SynkMe?.start('mock');
const FIELD_SIZING = Boolean(window.CSS?.supports?.('field-sizing', 'content'));

const ui = {
  lang: EMBED ? 'ko' : pickLang(), view: EMBED ? 'wait' : 'entry', pick: { exam: 'topik-ii', scope: 'all' },
  forms: {}, form: null, state: null, plan: null,
  sheetOpen: false, dialog: null, notice: store || EMBED ? null : 'blocked', paused: false, warnSaid: null, loadError: false,
  gapMark: 0, needTap: false, speaking: null, playFailed: null, scrollTo: null, focusItem: false, bigSheet: false,
  ephemeral: false, back: null,
};
// 앱 안 모드의 상태: 부모와의 말길, 열쇠 머리, 시험지 준비, 지금 연 길(copy · new · view)과 회 번호, 지난 회 줄, 결과의 단추를 정하는 값.
const embed = EMBED ? {
  link: null, head: null, paper: 'loading', seq: 0, how: null, run: null, prev: null, canNew: false, hasRun: false, areas: AREAS,
  view: null, shown: null, sealed: false, stopped: false, due: null, gone: false, tick: 0, resumeTimer: 0,
} : null;
// 이 창이 기기 사본을 적는 때: 부모가 init을 주었고, 이 기기의 회를 열었으며(copy · new), 계정에 확인되지 않았고, 멈추지 않았다.
const embedWrites = () => EMBED && Boolean(embed.head) && (embed.how === 'copy' || embed.how === 'new') && !embed.sealed && !embed.stopped;
const send = (type, body) => (EMBED ? embed.link?.post(type, body) ?? false : false);

function pickLang() {
  let saved = null;
  try { saved = storage.getItem(LANG_KEY); } catch { /* 저장소가 막혀 있다 */ }
  const { lang, save } = chooseLang({ hash: window.location.hash, saved: me?.lang() ?? saved, nav: navigator.language }); // 다른 SYNK 앱에서 나중에 고르신 말이 이 앱에 남은 말보다 먼저다
  if (!save) return lang;
  let kept = saved === lang;
  if (!kept) { try { storage.setItem(LANG_KEY, lang); kept = true; } catch { /* 저장이 막혀도 이번 화면은 바뀐다 */ } }
  // 조각(#mn)으로 고른 말이 기기에 남았으면 주소에서 조각을 지운다. 남겨 두면 화면에서 말을 바꾼 뒤 새로 고칠 때 조각 말로 되돌아간다.
  // 기기 저장소가 막혀 메모리에만 적었거나(store 없음) 다른 앱에서 고르신 말과 다르면 조각을 남겨 새로 고쳐도 같은 말로 열리게 한다.
  if (kept && store && (me?.lang() ?? lang) === lang) dropHash();
  return lang;
}
function dropHash() {
  try { window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search); } catch { /* 주소를 못 바꿔도 화면은 그대로다 */ }
}
const T = (key, vars) => t(ui.lang, key, vars);

// ── DOM 돕개 ──
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === 'style') throw new Error('style 속성은 쓰지 않는다(CSP)');
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'vars') {
      for (const [name, v] of Object.entries(value)) {
        if (!name.startsWith('--')) throw new Error(`vars에는 CSS 변수만 준다: ${name}`);
        el.style.setProperty(name, String(v));
      }
    }
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const num = (value, cls = '') => h('span', { class: `num ${cls}`.trim() }, value);
// 단위 글자(분 · min · мин)는 본문 글꼴로 두고 숫자만 고정폭 글꼴로 쓴다(고정폭 글꼴에는 한글 · 키릴 글자가 없다).
const numIn = (key, n) => {
  const [before, after = ''] = T(key, { n: '\u0000', count: n }).split('\u0000');
  return [before, num(n), after];
};
// 숫자 자리가 여럿인 글(앱 안 모드의 「맞은 수 34/50」 등): 값마다 표시를 넣어 나눈 뒤 숫자만 고정폭 글꼴로.
const numsIn = (key, vars) => {
  const names = Object.keys(vars);
  return T(key, Object.fromEntries(names.map((name, i) => [name, `\u0000${i}\u0000`]))).split('\u0000')
    .map((part, i) => (i % 2 ? num(vars[names[Number(part)]]) : part));
};
const isObject = x => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
let sayClear = 0;
function say(text) {
  const box = document.getElementById('say');
  if (!box) return;
  box.textContent = '';
  window.clearTimeout(sayClear);
  window.setTimeout(() => { box.textContent = text; }, 40);
  sayClear = window.setTimeout(() => { if (box.textContent === text) box.textContent = ''; }, 6000);
}
let lastScreen = '';
function clearSayOnNewScreen() {
  const s = ui.state;
  const key = [ui.view, ui.paused, s?.mode, s?.stage, s ? currentSection(s) : '', s?.mode === 'practice' ? s.practiceAt : ''].join('|');
  if (key === lastScreen) return;
  lastScreen = key;
  const box = document.getElementById('say');
  if (box) box.textContent = '';
}

// ── 저장과 창 자리 ──
// 적기 전에 늘 두 가지를 본다: 이 창이 아직 그 시험의 주인인지(seat), 저장본이 이 창이 마지막으로 본 그대로인지(book).
// 하나라도 아니면 적지 않고 멈춘 화면으로 간다. 다른 창에서 푼 답을 옛 답으로 덮지 않는다.
// 앱 안 모드는 init 뒤에 열쇠 머리로 지은 이름(headNames)으로 둘을 다시 짓는다(embedInit). 그 전의 둘은 저장소를 건드리지 않는다.
const makeSeat = names => createSeat({
  tab: TAB, storage: store, locks: navigator.locks, names,
  onLeave: (exam, { last }) => {
    if (ui.state?.exam !== exam || ui.paused) return;
    if (last && !ui.ephemeral && (!EMBED || embedWrites())) book.save(ui.state, performance.now());
    stepAside();
  },
});
let book = recordBook(storage);
let seat = makeSeat();
// 첫 화면은 그릴 때 본 기록만 지운다. 지울지 묻는 동안에는 새로 그리지 않아서, 그사이 다른 창에서 적은 답이 있으면 지우지 않고 다시 고르게 한다.
function refreshEntry() { if (ui.view === 'entry' && !busy && !ui.dialog) render(); }
window.addEventListener('storage', () => { seat.heard(); refreshEntry(); });

let saveTimer = 0, refused = false, lastSave = null;
// 글을 이어 쓰는 동안에도 0.3초마다 적는다.
function saveSoon() { saveTimer ||= window.setTimeout(saveNow, 300); }
// 이 창에서 계속 풀어도 되면 true. 틀린 문제 연습(ephemeral)은 적지 않고 자리만 확인한다.
// 앱 안 모드: 멈춘 뒤에는 적지 않고(false), 결과 보기와 계정에 확인된 회는 기기 사본을 건드리지 않으며(skip), 듣기 방송 중이면 소리 위치를 함께 적는다.
function saveNow() {
  window.clearTimeout(saveTimer);
  saveTimer = 0;
  lastSave = null;
  if (!ui.state || ui.paused) return false;
  if (EMBED) {
    if (embed.stopped) return false;
    if (!embedWrites()) { lastSave = 'skip'; return true; }
    notePosNow();
  }
  const done = !seat.keep(ui.state.exam) ? 'changed' : ui.ephemeral ? 'saved' : book.save(ui.state, performance.now());
  lastSave = done;
  if (done === 'changed') { stepAside(); return false; }
  if (done === 'blocked' && !refused) {
    ui.notice = 'blocked';
    document.querySelector('.notice')?.remove();
    document.querySelector('.desk, .wdesk')?.before(noticeView()); // 글을 쓰는 중에는 화면을 새로 그리지 않으므로 안내만 끼운다
  }
  refused = done === 'blocked';
  return true;
}
// 자리를 잃은 창: 시계 · 소리 · 확인 창 · 답안지를 멈추고 닫는다. 이 창에 남은 답은 더 쓰지 않고, 이어서 풀 때는 저장본에서 연다.
function stepAside() {
  if (ui.paused) return;
  seat.leave();
  holdEverything();
  Object.assign(ui, { paused: true, dialog: null, sheetOpen: false, needTap: false });
  render();
}
function update(next) {
  if (next === ui.state) return;
  ui.state = EMBED ? embedNext(ui.state, next) : next;
  if (!saveNow()) { if (EMBED) embed.due = null; return; }
  render();
  if (EMBED) embedTell();
}

// ── 시험지 불러오기 ──
// 응답이 오다 멈춰도 불러오는 화면에 갇히지 않게 본문까지 45초 안에 받는다. 넘으면 불러오기 실패로 첫 화면에 알린다.
const LOAD_MS = 45000;
async function loadForm(exam) {
  if (ui.forms[exam]) return ui.forms[exam];
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), LOAD_MS);
  try {
    const res = await fetch(EXAM_FILES[exam], { cache: 'no-cache', signal: stop.signal });
    if (!res.ok) throw new Error(String(res.status));
    const form = await res.json();
    if (form.schema !== 'topik-mock-1' || form.exam !== exam || !Array.isArray(form.items)) throw new Error('시험지 꼴');
    ui.forms[exam] = form;
    return form;
  } finally { window.clearTimeout(timer); }
}

// ── 시작 · 이어 풀기 · 넘겨받기 ──
// 시험을 열고 넘겨받고 지우는 일은 한 번에 하나만 한다(끝나기 전에 또 누른 것은 받지 않는다).
let busy = false;
const alone = job => async (...args) => {
  if (busy) return;
  busy = true;
  try { await job(...args); } finally { busy = false; }
};

// 새 시험이나 저장본을 열 때와 첫 화면으로 갈 때: 이 창에 남은 소리 · 확인 창 · 답안지 · 지난 알림을 치운다.
function resetRoom() {
  silence();
  Object.assign(ui, {
    paused: false, ephemeral: false, back: null, dialog: null, sheetOpen: false, needTap: false, playFailed: null, warnSaid: null,
    notice: ui.notice === 'blocked' ? 'blocked' : null,
  });
}

function toEntry(notice = null) {
  resetRoom();
  seat.leave();
  ui.state = null;
  ui.view = 'entry';
  if (notice) ui.notice = notice;
  window.scrollTo({ top: 0 });
  render();
}

// 저장본에서 화면을 다시 세운다. 이어 풀기 · 지난 결과 · 다른 창에서 넘겨받기가 모두 이 길로 연다.
function openSaved(mode) {
  const found = book.load(ui.form, mode);
  if (!found.state) { toEntry(found.notice || 'gone'); return; }
  resetRoom();
  // 창 이름을 바꿔 바로 적어 둔다. 얼어 있던 앞 창이 깨어나도 저장본이 달라져 있어서 옛 답으로 덮지 못한다.
  ui.state = { ...found.state, tabId: TAB };
  ui.view = 'exam';
  if (saveNow()) goOn();
}

// 시험장에 들어오거나 돌아왔을 때: 시계를 다시 흘리고, 듣던 방송을 잇는다.
function goOn() {
  if (!document.hidden && !embed?.stopped) {
    ui.gapMark = performance.now();
    ui.state = startClock(ui.state, ui.gapMark);
    const s = ui.state;
    if (s.stage === 'section' && currentSection(s) === 'listening' && s.broadcast?.phase === 'playing') playOn();
    // 연습에서 듣던 구운 음성은 숨기기 전에 멈춘 자리에서 잇는다. 멈춤을 눌렀거나 끝까지 들었거나 다른 문제로 갔으면 track이 비어 있다.
    // 브라우저가 이어 틀기를 막으면 멈춘 채로 두고(재생 실패로 알리지 않는다), 다시 누르면 처음부터 듣는다.
    else if (s.mode === 'practice' && ui.view === 'exam' && track && track.key === practiceItem()?.id) audio.play().catch(() => {});
  }
  render();
}

const begin = alone(async ({ resume = false, only = null, mode = 'real' } = {}) => {
  if (ui.state && !saveNow()) return; // 저장을 미뤄 둔 것(방금 연 결과 등)부터 적는다
  const exam = ui.pick.exam;
  const back = only ? ui.state : null;
  ui.view = 'loading'; ui.dialog = null;
  render();
  let form;
  try { form = await loadForm(exam); } catch { ui.loadError = true; toEntry(); return; }
  ui.loadError = false;
  if (!(await seat.take(exam))) { toEntry('otherTab'); return; }
  ui.form = form; ui.plan = broadcastPlan(form);
  if (resume) { openSaved(mode); return; }
  // 새로 시작하면 같은 방식의 옛 기록만 지운다. 화면이 보여 준 기록과 달라졌으면 지우지 않고 첫 화면에서 다시 고르게 한다.
  if (!only && !book.remove(exam, mode)) { toEntry('changed'); return; }
  let state = newSession(form, { mode, scope: only ? 'all' : ui.pick.scope, only, tabId: TAB });
  if (only) {
    const sections = [...new Set(form.items.filter(item => only.includes(item.id)).map(item => item.section))];
    state = { ...state, order: SECTION_ORDER[exam].filter(id => sections.includes(id)) };
  }
  resetRoom();
  Object.assign(ui, { state, back, ephemeral: Boolean(only), view: 'exam' });
  saveNow();
  window.scrollTo({ top: 0 });
  render();
});

// 풀던 기록과 지난 결과는 지우기 전에 한 번 묻는다. go는 지우기로 했을 때 할 일이다(새로 시작 · 기록만 지우기 · 이 연습을 처음부터).
// here면 지울 기록이 지금 화면에 열려 있고, result면 지울 것이 끝낸 결과다.
function askRestart(mode, go, { here = false, result = false } = {}) {
  ui.dialog = { kind: 'restart', mode, go, here, result, from: document.activeElement?.dataset?.key };
  render();
}
function startNew(mode) {
  const go = () => begin({ mode });
  const saved = book.peek(ui.pick.exam, mode);
  if (saved) askRestart(mode, go, { result: saved === 'result' }); else go();
}

// 멈춘 창에서 계속하기. 틀린 문제 연습을 하던 창은 그 바탕인 결과를 연다.
const takeOver = alone(async () => {
  if (EMBED) { await takeBack(); return; }
  const { mode } = ui.back || ui.state;
  if (await seat.take(ui.form.exam)) openSaved(mode);
});

// 첫 화면에서 기록 지우기: 자리를 받은 뒤, 화면이 보여 준 기록 그대로일 때만 지운다.
const discard = alone(async mode => {
  const exam = ui.pick.exam;
  ui.dialog = null;
  if (!(await seat.take(exam))) ui.notice = 'otherTab';
  else if (!book.remove(exam, mode)) ui.notice = 'changed';
  else me?.did({ act: 'quit' });
  seat.leave();
  render();
  document.querySelector(`[data-key="${mode === 'real' ? 'start' : 'start-practice'}"]`)?.focus({ preventScroll: true });
});

// ── 소리: 구운 음성(audio) 또는 기기의 합성 음성 ──
// track은 지금 audio에 올린 소리 하나다. 소식(playing 들린다 · blocked 눌러야 들린다 · ended · error)은 이 소리 것만 듣고,
// 끝나거나 끊긴 소식은 한 번만 전한다(파일이 없으면 error 사건과 play()의 거절이 함께 온다).
const audio = new Audio();
audio.preload = 'auto';
let track = null;
function news(from, event) {
  if (!from || from !== track) return;
  if (event === 'ended' || event === 'error') track = null;
  from.on(event);
}
audio.addEventListener('ended', () => news(track, 'ended'));
audio.addEventListener('error', () => { if (audio.error) news(track, 'error'); });
// from: 앱 안 모드가 다시 열 때 그 소리를 이어 틀 자리(초). 웹 시험장은 늘 처음부터다.
function playTrack(key, file, on, from = 0) {
  stopSpeaking();
  track = { key, on };
  audio.src = file;
  try { audio.currentTime = from; } catch { /* 메타데이터 전에는 자리를 못 옮기는 브라우저: 아래에서 다시 옮긴다 */ }
  if (from > 0) {
    const mine = track;
    audio.addEventListener('loadedmetadata', () => { if (track === mine && audio.currentTime < from) { try { audio.currentTime = from; } catch { /* 옮길 수 없다 */ } } }, { once: true });
  }
  resumeTrack();
}
function resumeTrack() {
  const mine = track;
  audio.play().then(() => news(mine, 'playing'), error => {
    if (error?.name === 'AbortError') return; // 우리가 멈추거나 다른 소리로 바꿔서 끊긴 재생이다
    news(mine, error?.name === 'NotAllowedError' ? 'blocked' : 'error');
  });
}
// 소리를 모두 멈추고 올려 둔 것도 내린다. 잠깐 멈췄다 이을 때는 holdEverything을 쓴다.
function silence() {
  track = null;
  audio.pause();
  audio.removeAttribute('src');
  stopSpeaking();
  ui.speaking = null;
}

const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
function koVoices() { try { return (synth?.getVoices() || []).filter(voice => /^ko/i.test(voice.lang)); } catch { return []; } }
// 음성 목록은 늦게 채워질 수 있다. 한국어 음성이 오거나 2초가 지나야 「있다 · 없다」를 정한다.
let voicesLate = false;
const voiceWaiters = [];
const voicesPending = () => Boolean(synth) && !voicesLate && !koVoices().length;
function whenVoicesReady(go) { if (voicesPending()) voiceWaiters.push(go); else go(); }
function voicesChanged() {
  if (!voicesPending()) voiceWaiters.splice(0).forEach(go => go());
  if (!ui.state || (ui.state.mode === 'real' && ui.state.stage === 'section')) return;
  if (document.activeElement?.matches?.('input, textarea')) return;
  render();
}
koVoices(); // 크롬 계열은 처음 부를 때 목록을 채우기 시작한다
synth?.addEventListener?.('voiceschanged', voicesChanged);
window.setTimeout(() => { voicesLate = true; voicesChanged(); }, 2000);

function voicePair() {
  const voices = koVoices();
  if (!voices.length) return null;
  const male = voices.find(v => /injoon|hyunsu|\bmale\b|남/i.test(v.name)) || voices[0];
  const female = voices.find(v => v !== male && /sunhi|heami|yuna|seoyeon|jimin|female|여/i.test(v.name)) || voices.find(v => v !== male) || voices[0];
  return { male, female };
}
let speakToken = 0;
function speakLines(lines, { onLine, onEnd, onError } = {}) {
  const pair = voicePair();
  if (!synth || !pair || !lines.length) return false;
  stopSpeaking();
  const token = speakToken;
  lines.forEach((line, i) => {
    const utter = new SpeechSynthesisUtterance(line.text);
    utter.lang = 'ko-KR';
    utter.voice = line.speaker === '남자' ? pair.male : pair.female;
    if (pair.male === pair.female) utter.pitch = line.speaker === '남자' ? 0.82 : 1.12;
    utter.rate = 0.96;
    utter.onstart = () => { if (token === speakToken) onLine?.(line); };
    utter.onerror = event => {
      if (token !== speakToken || event.error === 'interrupted' || event.error === 'canceled') return;
      stopSpeaking(); // 남은 줄이 대기열에 남아 쉼 도중에 들리지 않게 비운다
      onError?.(event.error);
    };
    if (i === lines.length - 1) utter.onend = () => { if (token === speakToken) onEnd?.(); };
    synth.speak(utter);
  });
  return true;
}
function stopSpeaking() { speakToken += 1; try { synth?.cancel(); } catch { /* 이미 멈췄다 */ } }

function holdEverything() {
  if (ui.state) ui.state = pauseClock(ui.state, performance.now());
  audio.pause();
  stopSpeaking();
  ui.speaking = null;
}

function needTap(on) { if (ui.needTap !== on) { ui.needTap = on; render(); } }

// 방송 소리의 소식. 끊기면 같은 회차를 처음부터 한 번만 다시 튼다(broadcastStep이 정한다).
function onAudio(event) {
  if (event === 'playing' || event === 'blocked') { needTap(event === 'blocked'); return; }
  const s = ui.state;
  if (!s?.broadcast || ui.paused || s.stage !== 'section' || currentSection(s) !== 'listening') return;
  const next = broadcastStep(s.broadcast, ui.plan, event);
  if (next === s.broadcast) return;
  ui.state = { ...s, broadcast: next };
  ui.needTap = false;
  ui.gapMark = performance.now();
  if (event === 'error') say(T(next.phase === 'playing' ? 'listen.retry' : 'listen.failed'));
  if (next.phase === 'playing') playUnit();
  saveSoon();
  render();
}

const unitItem = unit => itemsOf(ui.form, 'listening').find(item => item.number === unit.numbers[0]);
const usesSynth = unit => !(unit.ready && unit.file);
// 방송 안의 한 소리: 단위 · 회차 · 끊겨서 다시 튼 수.
const turnOf = b => `${b.idx}.${b.play}.${b.restart || 0}`;

// 지금 차례의 소리를 처음부터 튼다. 화면이 숨어 있으면 틀지 않고, 돌아왔을 때 goOn이 튼다.
// 다른 창이 이 시험을 넘겨받았는데 저장소 소식이 아직 오지 않았을 수 있어서, 틀기 직전에 자리를 한 번 더 본다.
function playUnit() {
  const b = ui.state?.broadcast;
  const unit = b && ui.plan[b.idx];
  if (!unit || document.hidden || ui.paused || embed?.stopped) return;
  if (!seat.keep(ui.state.exam)) { stepAside(); return; }
  if (!usesSynth(unit)) { playTrack(turnOf(b), unit.file, onAudio, b.pos ?? 0); return; }
  silence();
  ui.needTap = false;
  if (voicesPending()) {
    whenVoicesReady(() => {
      const now = ui.state?.broadcast;
      if (now?.phase === 'playing' && turnOf(now) === turnOf(b) && !ui.paused) playUnit();
    });
    return;
  }
  const ok = speakLines(scriptLines(unitItem(unit)), {
    onEnd: () => onAudio('ended'),
    onError: error => onAudio(error === 'not-allowed' ? 'blocked' : 'error'),
  });
  if (!ok) onAudio('error');
}
// 멈췄던 방송을 잇는다. 올려 둔 소리가 지금 차례의 것일 때만 멈춘 자리에서, 아니면 그 소리의 처음부터 튼다.
function playOn() { if (track?.key === turnOf(ui.state.broadcast)) resumeTrack(); else playUnit(); }

function startBroadcast() {
  const s = ui.state;
  if (!s?.broadcast) return;
  ui.needTap = false;
  ui.gapMark = performance.now();
  ui.state = { ...s, broadcast: broadcastStep(s.broadcast, ui.plan, 'start') };
  if (ui.state.broadcast.phase === 'playing') playOn();
  render();
}

function loop() {
  const s = ui.state;
  if (!s || ui.view !== 'exam' || ui.paused || document.hidden || s.mode !== 'real' || s.stage !== 'section' || embed?.stopped) return;
  const now = performance.now();
  const beat = roomTick(s, ui.plan, now, ui.gapMark);
  ui.gapMark = now;
  ui.state = beat.state;
  if (beat.expired) { endSection(beat.state); return; }
  if (beat.step) {
    if (beat.state.focus.listening !== s.focus.listening) ui.scrollTo = beat.state.focus.listening;
    if (beat.step === 'play') playUnit(); else say(T('listen.done'));
    saveSoon();
    render();
    return;
  }
  const id = currentSection(ui.state);
  if (beat.warn && ui.warnSaid !== id) { ui.warnSaid = id; say(T('room.warnSay')); }
  paintClock(beat.left);
}
window.setInterval(loop, 250);

// 영역이 끝났다(시간이 다 됐거나 답안지를 냈다). 끝난 까닭은 화면과 낭독이 같은 글로 말한다.
function endSection(next) {
  silence();
  ui.state = next;
  ui.dialog = null; ui.sheetOpen = false;
  window.scrollTo({ top: 0 });
  if (saveNow()) { render(); say(T(closedKey(next))); if (EMBED) tellSection(ui.state, currentSection(ui.state)); }
}

// 시계와 「5분 남음」 표시만 고친다. 쓰는 중에 화면을 새로 그리면 조합하던 한글이 끊긴다.
function paintClock(left) {
  const s = ui.state;
  const clock = document.querySelector('[data-clock]');
  if (!clock || !s || !ui.form) return;
  const id = currentSection(s);
  const total = (ui.form.sections.find(x => x.id === id)?.minutes || 1) * 60000;
  const value = left ?? remainingMs(s.sections[id], performance.now());
  clock.textContent = mmss(value);
  if (value <= WARN_MS && !clock.nextElementSibling) clock.after(h('span', { class: 'tag key' }, T('room.warn')));
  document.querySelector('[data-timebar]')?.style.setProperty('--left', String(Math.max(0, Math.min(1, value / total))));
}

// 화면이 숨으면 시계와 소리를 멈추고 저장한다. 돌아오면 아직 이 창의 자리인지 본 뒤 이어 간다.
function onVisibility() {
  if (ui.view === 'loading' || ui.paused) return;
  if (!ui.state) { if (!document.hidden) refreshEntry(); return; }
  if (document.hidden) { holdEverything(); saveNow(); render(); } else if (saveNow()) goOn();
}
document.addEventListener('visibilitychange', onVisibility);
window.addEventListener('pageshow', event => { if (event.persisted) onVisibility(); });
window.addEventListener('pagehide', () => { if (ui.state && !ui.paused) { holdEverything(); saveNow(); } });

// ── 키보드 ──
document.addEventListener('keydown', event => {
  if (ui.dialog && event.key === 'Escape') { closeDialog(); return; }
  if (ui.dialog && event.key === 'Tab') { trapFocus(event); return; }
  if (ui.sheetOpen && event.key === 'Escape') { closeSheet(); return; }
  if (ui.sheetOpen && event.key === 'Tab') { trapFocus(event, '.omr.as-sheet'); return; }
  if (ui.view !== 'exam' || !ui.state || ui.paused || ui.dialog || ui.sheetOpen) return;
  const action = shortcut(event);
  if (!action) return;
  const s = ui.state;
  const section = s.mode === 'practice' ? practiceItem()?.section : currentSection(s);
  if (s.mode === 'real' && (s.stage !== 'section' || section === 'writing')) return;
  if (s.mode === 'practice' && (!section || section === 'writing')) return;
  event.preventDefault();
  if (action.type === 'choose') {
    const item = s.mode === 'practice' ? practiceItem() : focusedItem();
    if (item) pick(item, action.choice);
  } else if (s.mode === 'practice') movePractice(action.by);
  else moveFocus(action.by);
});

// GB9: Tab으로 다른 문항의 보기로 옮기면 지금 문항(숫자 단축키 · 답안지의 지금 줄)도 그 문항을 따라간다(마우스로 고를 때는 pick이 옮긴다).
let restored = null; // 화면을 새로 그리며 초점을 되돌린 단추. 학생이 옮긴 것이 아니다.
document.addEventListener('focusin', event => {
  const s = ui.state;
  if (event.target === restored || !s || ui.view !== 'exam' || ui.paused || ui.dialog || s.mode !== 'real' || s.stage !== 'section' || !event.target.matches(':focus-visible')) return;
  const number = Number(event.target.closest('.page [data-item]')?.dataset.item);
  const section = currentSection(s);
  if (!Number.isInteger(number) || number <= 0 || number === focusedNumber(section)) return;
  if (!itemsOf(ui.form, section).some(item => item.number === number)) return;
  ui.state = setFocus(s, section, number);
  saveSoon();
  window.requestAnimationFrame(render);
});

// 마우스로 누르고 있는 사이 화면을 새로 그리면(방송이 넘어갈 때 등) 눌린 단추가 사라져 클릭이 생기지 않는다. 뗀 자리가 같은 단추면 대신 누른다.
let held = null;
document.addEventListener('pointerdown', event => { held = event.pointerType === 'mouse' && event.button === 0 ? event.target.closest('[data-key]') : null; });
document.addEventListener('pointerup', event => {
  const gone = held && !held.isConnected ? held.dataset.key : null;
  held = null;
  if (gone) event.target.closest?.(`[data-key="${CSS.escape(gone)}"]`)?.click();
});

// ── 답 고르기 ──
function pick(item, choice) {
  const next = choose(ui.state, item, choice, performance.now());
  if (next === ui.state) return;
  ui.state = setFocus(next, item.section, item.number);
  if (!saveNow()) return;
  if (ui.state.mode === 'practice') me?.did({ act: 'answer', result: choice === item.answer ? 'right' : 'wrong' });
  say(T('room.marked', { n: item.number, c: choice + 1 }));
  render();
  focusAnswer();
}
// 연습에서 답을 확정하면 고른 단추가 잠기거나 사라지므로, 키보드 자리를 해설의 첫머리로 옮긴다.
const ANSWER_SPOT = { tabindex: '-1', 'data-key': 'answer' };
function focusAnswer() {
  const spot = document.querySelector('[data-key="answer"]');
  spot?.focus({ preventScroll: true });
  if (spot?.matches(':focus-visible')) spot.scrollIntoView({ block: 'nearest' }); // 키보드로 풀 때만 화면이 따라간다
}
const focusedNumber = section => ui.state.focus[section] ?? itemsOf(ui.form, section)[0]?.number;
function focusedItem() {
  const section = currentSection(ui.state);
  return itemsOf(ui.form, section).find(item => item.number === focusedNumber(section));
}
function moveFocus(by) {
  const section = currentSection(ui.state);
  const items = itemsOf(ui.form, section);
  const index = items.findIndex(item => item.number === focusedNumber(section));
  const next = items[Math.max(0, Math.min(items.length - 1, index + by))];
  if (!next || next.number === focusedNumber(section)) return;
  ui.state = setFocus(ui.state, section, next.number);
  ui.scrollTo = next.number;
  ui.focusItem = Boolean(document.activeElement?.matches('.page [data-item] :focus-visible')); // 키보드로 보기를 짚고 있었으면 함께 간다
  saveSoon();
  render();
}
function goTo(number) {
  if (number == null) return;
  const section = currentSection(ui.state);
  ui.state = setFocus(ui.state, section, number);
  ui.sheetOpen = false; ui.dialog = null;
  ui.scrollTo = number;
  ui.focusItem = true;
  saveSoon();
  render();
}
function scrollToItem(number, focus = false) {
  const target = document.querySelector(`[data-item="${number}"]`);
  if (!target) return;
  const page = target.closest('.page, .wdesk');
  const anchor = page && page.querySelector('[data-item]') === target ? page : target;
  const rect = anchor.getBoundingClientRect();
  const strip = document.querySelector('.strip')?.getBoundingClientRect().bottom || 0;
  if (rect.top < strip + 8 || rect.top > window.innerHeight * 0.6) anchor.scrollIntoView({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
  if (focus) target.querySelector('.choices button, input, textarea')?.focus({ preventScroll: true });
}
// 답안지 안에서 지금 줄이 보이게(바깥 쪽은 움직이지 않는다).
function keepRowVisible() {
  for (const rows of document.querySelectorAll('.rows')) {
    const row = rows.querySelector('.r.now');
    if (!row) continue;
    const top = row.getBoundingClientRect().top - rows.getBoundingClientRect().top + rows.scrollTop;
    const bottom = top + row.offsetHeight;
    if (top < rows.scrollTop + 8) rows.scrollTop = Math.max(0, top - 36);
    else if (bottom > rows.scrollTop + rows.clientHeight - 8) rows.scrollTop = bottom - rows.clientHeight + 36;
  }
}

const pageOf = (section, number) => pagesOf(itemsOf(ui.form, section)).find(page => page.items.some(item => item.number === number));

// ── 그리기 ──
function render() {
  const root = document.getElementById('app');
  const active = document.activeElement;
  const keep = active?.dataset?.key;
  const caret = active && 'selectionStart' in active && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  const unfolded = new Set([...root.querySelectorAll('details[open]')].map(el => el.dataset.fold));
  document.documentElement.lang = ui.lang;
  document.title = T('app.title');
  root.className = `app lang-${ui.lang}${EMBED ? ' embed' : ''}`;
  root.replaceChildren(screen());
  if (ui.dialog) root.append(dialogView());
  for (const el of root.querySelectorAll('details')) el.open = unfolded.has(el.dataset.fold);
  if (keep) {
    const again = root.querySelector(`[data-key="${CSS.escape(keep)}"]`);
    if (again) {
      restored = again;
      again.focus({ preventScroll: true });
      restored = null;
      if (caret && 'setSelectionRange' in again) { try { again.setSelectionRange(...caret); } catch { /* 고를 수 없는 칸 */ } }
    }
  }
  if (ui.dialog) {
    const box = root.querySelector('.dialog');
    if (!box.contains(document.activeElement)) box.querySelector('[data-first]').focus();
  } else if (ui.sheetOpen) {
    const sheet = root.querySelector('.omr.as-sheet');
    if (sheet && !sheet.contains(document.activeElement)) sheet.querySelector('button')?.focus({ preventScroll: true });
  }
  clearSayOnNewScreen();
  if (ui.view === 'exam' && ui.state?.stage === 'section' && ui.state.mode === 'real') paintClock();
  keepRowVisible();
  if (!FIELD_SIZING) for (const box of root.querySelectorAll('.wbox')) fitBox(box);
  if (ui.scrollTo != null) {
    const number = ui.scrollTo, focus = ui.focusItem;
    ui.scrollTo = null; ui.focusItem = false;
    window.requestAnimationFrame(() => scrollToItem(number, focus));
  }
}

function screen() {
  if (ui.view === 'loading') return h('p', { class: 'boot' }, T('app.loading'));
  if (EMBED && ui.paused) return pausedView();
  if (EMBED && ui.view === 'only' && embed.only) return onlyView();
  if (EMBED && (ui.view === 'wait' || !ui.state)) return waitView();
  if (ui.view === 'entry' || !ui.state) return entryView();
  if (ui.paused) return pausedView();
  const s = ui.state;
  if (ui.view === 'self' && s.stage === 'result') return selfView();
  if (s.mode === 'practice') return practiceView();
  if (s.stage === 'guide') return guideView();
  if (s.stage === 'ready') return readyView();
  if (s.stage === 'section') return currentSection(s) === 'writing' ? writingRoom() : choiceRoom();
  if (s.stage === 'closed') return closedView();
  if (s.stage === 'break') return breakView();
  return resultView();
}

function noticeView() {
  if (!ui.notice) return null;
  return h('div', { class: 'notice', role: 'status' }, h('p', {}, T(`notice.${ui.notice}`)),
    h('button', { type: 'button', class: 'notice-x', 'data-key': 'notice-x', onclick: () => { ui.notice = null; render(); } }, T('room.close')));
}

// 펼치는 글: 화면을 다시 그려도 펼쳐 둔 것은 펼친 채로 남는다(key가 같은 것끼리).
function fold(key, label, body, cls = null) {
  return h('details', { class: cls, 'data-fold': key }, h('summary', { 'data-key': `fold-${key}` }, label), body);
}

// 고르기 줄: 1px 먹 테두리 한 칸, 고른 칸만 먹으로 채운다(홈페이지 v13 바닥선, 12-09).
function picker(label, options, value, onPick, { compact = false } = {}) {
  const index = options.findIndex(option => option.value === value);
  return h('div', { class: compact ? 'pick compact' : 'pick', role: 'group', 'aria-label': label, vars: { '--n': options.length, '--i': Math.max(0, index) } },
    index >= 0 ? h('span', { class: 'thumb', 'aria-hidden': 'true' }) : null,
    options.map(option => h('button', {
      type: 'button', class: [option.value === value ? 'on' : '', option.cls || ''].filter(Boolean).join(' ') || null, 'aria-pressed': String(option.value === value), 'aria-label': option.aria || null,
      'data-key': `pick-${label}-${option.value}`, lang: option.lang || null, onclick: () => onPick(option.value),
    }, option.label)));
}

function langSwitch() {
  return h('div', { class: 'lang', role: 'group', 'aria-label': T('lang.label') },
    LANGS.map(code => h('button', { type: 'button', lang: code, class: code === ui.lang ? 'on' : null, 'aria-pressed': String(code === ui.lang), 'data-key': `lang-${code}`, onclick: () => setLang(code) }, LANG_NAMES[code])));
}
function setLang(code) {
  ui.lang = code;
  me?.pick('lang', code);
  if (me && window.location.hash) dropHash();
  try { storage.setItem(LANG_KEY, code); } catch { /* 저장이 막혀도 이번 화면은 바뀐다 */ }
  render();
}
const sectionName = (exam, id) => {
  const row = PLAN_ROWS[exam].find(([sid]) => sid === id);
  return `${T('entry.period', { n: row ? row[1] : 1 })} ${T(`section.${id}`)}`;
};

// 머리줄: 블레이드 패싯 로고와 말 바꾸기(홈페이지 v13 머리줄과 같은 자리). 로고는 build.mjs가 브랜드 정본에서 지문을 확인해 brand/에 넣는다.
function topBar() {
  return h('header', { class: 'top' },
    h('img', { class: 'logo', src: 'brand/synk-master-white.svg', alt: 'SYNK', width: 105, height: 26 }),
    langSwitch());
}

// ── 다른 SYNK 앱에서 알려 주신 것 ──
// 볼 시험이나 먼저 볼 영역 하나를 골라만 두고, 까닭과 되돌리기를 그 곁에 둔다. 직접 누르신 것은 바꾸지 않고, 풀던 기록이 있으면 그것이 먼저라 건드리지 않는다.
const hint = { exam: null, scope: null }, mine = { exam: false, scope: false };
const unstarted = () => !EXAMS.some(exam => ['real', 'practice'].some(mode => book.peek(exam, mode) === 'open'));
function suggest() {
  if (!me) return;
  const seat = slot => (unstarted() ? me.seat(slot) : null);
  if (!mine.exam) { hint.exam = seat('볼 시험'); ui.pick.exam = hint.exam ? 'topik-i' : 'topik-ii'; }
  if (!mine.scope) {
    const weak = hint.exam ? null : seat('먼저 볼 영역');
    hint.scope = weak && SECTION_ORDER[ui.pick.exam].includes(weak.value) ? weak : null;
    ui.pick.scope = hint.scope?.value ?? 'all';
  }
}
function hintView(at) {
  const seat = hint[at];
  if (!seat) return null;
  const back = () => { seat.undo(); hint[at] = null; ui.pick[at] = at === 'exam' ? 'topik-ii' : 'all'; render(); };
  return h('p', { class: 'because' }, h('span', {}, seat.why(ui.lang)), h('button', { type: 'button', 'data-key': 'hint-undo', onclick: back }, me.words(ui.lang).undo));
}
// 함께 쓰기를 켜고 끄는 줄. 여쭈어 답하신 뒤에만 보인다.
function sharingView() {
  const on = me?.sharing() ?? null;
  if (on === null) return null;
  const words = me.words(ui.lang);
  const turn = () => { me.share(!on); suggest(); render(); };
  return h('p', { class: 'because' }, h('span', {}, on ? words.on : words.off), h('button', { type: 'button', 'data-key': 'sharing', onclick: turn }, on ? words.stop : words.join));
}
// 알려 주신 것으로 첫 화면이 달라질 때만, 화면이 다 선 뒤에 한 번 여쭙는다.
function inviteSoon() {
  if (!me || me.sharing() !== null) return;
  const here = () => ui.view === 'entry' && !ui.dialog && unstarted(); // 카드가 늦게 떠도 그새 시험을 여셨으면 내지 않는다
  window.setTimeout(() => {
    me.invite({
      slots: { '볼 시험': () => here() && !mine.exam, '먼저 볼 영역': v => here() && !mine.scope && SECTION_ORDER[ui.pick.exam].includes(v) },
      lang: () => ui.lang, foot: 'page', done: yes => { if (ui.view !== 'entry') return; if (yes) suggest(); render(); },
    });
  }, 700);
}
// 끝까지 푸신 것과 가장 아쉬웠던 영역을 상자에 남긴다. 듣기와 읽기를 다 채점했고 한쪽이 뚜렷이 낮을 때만 영역을 말한다.
function remember() {
  if (!me) return;
  me.did({ act: 'done' });
  const rate = id => { const { points, max } = scoreSection(ui.form, ui.state, id); return points / max; };
  const [low, high] = [...scoredSections(ui.state)].sort((a, b) => rate(a) - rate(b));
  if (high && rate(high) - rate(low) >= 0.1) me.pick('weak', low);
}

// ── 첫 화면: 검은 머리판에 제목(300 대 700), 흰 판에 두 시험과 시간표. 사진은 두지 않는다(맹검 12-04에서 사진 판이 시작 단추를 밀어내 글 판을 골랐다) ──
const EXAMS = ['topik-i', 'topik-ii'];
function entryView() {
  const exam = ui.pick.exam;
  const sections = SECTION_ORDER[exam];
  if (ui.pick.scope !== 'all' && !sections.includes(ui.pick.scope)) { ui.pick.scope = 'all'; hint.scope = null; }
  const pickExam = value => { hint.exam = null; mine.exam = true; ui.pick.exam = value; ui.loadError = false; render(); };
  const pickScope = value => { hint.scope = null; mine.scope = true; mine.exam ||= !hint.exam; ui.pick.scope = value; render(); }; // 영역까지 고르셨으면 펴 두신 시험도 고르신 것이다. 골라 둔 시험은 까닭과 되돌리기를 남긴다
  return h('main', { class: 'entry' },
    h('section', { class: 'hero' }, topBar(),
      h('div', { class: 'hero-in' },
        h('p', { class: 'eyebrow' }, T('entry.eyebrow')),
        h('h1', {}, T('entry.headline')))),
    h('div', { class: 'body' },
      noticeView(),
      ui.loadError ? h('div', { class: 'notice', role: 'alert' }, h('p', {}, T('notice.loadFail'))) : null,
      savedView(exam, 'real'), savedView(exam, 'practice'),
      // 두 시험은 홈페이지의 두 문처럼 이름을 크게 둔다. 단추 이름은 시험 이름 그대로, 설명은 따로 읽힌다.
      h('div', { class: 'doors', role: 'group', 'aria-label': T('entry.exam') }, EXAMS.map(value => h('button', {
        type: 'button', class: value === exam ? 'door on' : 'door', 'aria-pressed': String(value === exam), 'aria-label': EXAM_NAMES[value], 'aria-describedby': `about-${value}`,
        'data-key': `pick-${T('entry.exam')}-${value}`, onclick: () => pickExam(value),
      },
      h('span', { class: 'big', lang: 'en' }, EXAM_NAMES[value]),
      h('span', { class: 'about', id: `about-${value}` }, T(value === 'topik-i' ? 'entry.aboutI' : 'entry.aboutII'))))),
      hintView('exam'),
      h('div', { class: 'grid' },
        h('div', {},
          h('p', { class: 'label' }, T('entry.structure')),
          h('ul', { class: 'plan' }, PLAN_ROWS[exam].map(([id, period, items, minutes]) => h('li', { class: ui.pick.scope === 'all' || ui.pick.scope === id ? null : 'off' },
            h('span', { class: 'per' }, T('entry.period', { n: period })),
            h('span', { class: 'sec' }, T(`section.${id}`)),
            h('span', {}, T('entry.items', { n: items })),
            h('span', {}, T('entry.minutes', { n: minutes })))))),
        h('div', {},
          h('div', { class: 'scope-row' },
            h('span', {}, T('entry.scope')),
            picker(T('entry.scope'), [{ value: 'all', label: T('scope.all') }, ...sections.map(id => ({ value: id, label: T(`section.${id}`) }))], ui.pick.scope, pickScope, { compact: true }),
            hintView('scope')),
          h('div', { class: 'starts' },
            h('div', { class: 'mode' },
              h('button', { type: 'button', class: 'go', 'data-key': 'start', onclick: () => startNew('real') }, T('entry.startReal')),
              h('p', {}, T('entry.modeReal'))),
            h('div', { class: 'mode' },
              h('button', { type: 'button', class: 'second', 'data-key': 'start-practice', onclick: () => startNew('practice') }, T('entry.practiceBtn')),
              h('p', {}, T('entry.modePractice')))),
          book.peek(exam, 'real') === 'result' ? h('button', { type: 'button', class: 'plain last', 'data-key': 'last', onclick: () => begin({ resume: true }) }, T('entry.lastResult')) : null)),
      h('div', { class: 'foot' }, h('p', { class: 'fine' }, T('app.notOfficial')), sharingView())));
}

// 이 기기에 풀던 기록이 있으면 실전과 연습을 따로 보이고 따로 지운다.
function savedView(exam, mode) {
  if (book.peek(exam, mode) !== 'open') return null;
  const real = mode === 'real';
  return h('div', { class: 'resume' },
    h('p', {}, T(real ? 'entry.resumeNote' : 'entry.resumePracticeNote', { exam: EXAM_NAMES[exam] })),
    h('div', { class: 'resume-do' },
      h('button', { type: 'button', class: 'go small', 'data-key': real ? 'resume' : 'resume-practice', onclick: () => begin({ resume: true, mode }) }, T(real ? 'entry.resume' : 'entry.resumePractice')),
      h('button', { type: 'button', class: 'plain', 'data-key': `discard-${mode}`, onclick: () => askRestart(mode, () => discard(mode)) }, T('entry.discard'))));
}

function pausedView() {
  return h('main', { class: 'center' }, h('div', { class: 'card narrow' },
    h('p', { class: 'lead-line' }, T('notice.otherTab')),
    h('button', { type: 'button', class: 'go', 'data-key': 'take', onclick: takeOver }, T('notice.takeOver'))));
}

// ── 안내 · 준비 · 쉬는 시간 · 영역 끝 ──
function stripView(title) {
  return h('header', { class: 'strip' }, h('div', { class: 'strip-in' },
    h('div', { class: 'where' }, h('b', { lang: 'en' }, EXAM_NAMES[ui.state.exam]), h('span', {}, title))),
  h('div', { class: 'timebar idle' }, h('i', {})));
}

function guideView() {
  const s = ui.state, exam = s.exam;
  return h('div', { class: 'shell' }, stripView(T('guide.title')),
    h('main', { class: 'center' }, h('article', { class: 'card' },
      noticeView(),
      h('h1', { class: 'title' }, T('guide.title')),
      h('h2', { class: 'label' }, T('guide.order')),
      h('ol', { class: 'plan' }, s.order.map(id => {
        const sec = ui.form.sections.find(x => x.id === id);
        return h('li', {}, h('b', {}, `${T('entry.period', { n: sec.period })} ${T(`section.${id}`)}`), h('span', {}, T('entry.items', { n: sec.items })), h('span', {}, T('entry.minutes', { n: sec.minutes })));
      })),
      s.order.includes('listening') ? h('ul', { class: 'rules' }, h('li', {}, T(exam === 'topik-i' ? 'guide.playsI' : 'guide.playsII'))) : null,
      h('h2', { class: 'label' }, T('guide.differ')),
      h('ul', { class: 'rules' },
        h('li', {}, T('guide.differClock')),
        h('li', {}, T('guide.differAway')),
        s.order.includes('writing') ? h('li', {}, T('guide.differCells')) : null,
        h('li', {}, T(EMBED ? 'guide.localApp' : 'guide.local'))),
      h('p', { class: 'fine' }, T('app.notOfficial')),
      h('button', { type: 'button', class: 'go', 'data-key': 'guide-go', onclick: () => update(advance(ui.state)) }, T('guide.begin')),
      restartTop())));
}

function readyView() {
  const s = ui.state, id = currentSection(s);
  const sec = ui.form.sections.find(x => x.id === id);
  const listening = id === 'listening';
  const baked = broadcastReady(ui.plan);
  const bySynth = listening && !baked;
  const waiting = bySynth && voicesPending();
  const locked = bySynth && !waiting && !voicePair();
  return h('div', { class: 'shell' }, stripView(`${T('entry.period', { n: sec.period })} ${T(`section.${id}`)}`),
    h('main', { class: 'center' }, h('article', { class: 'card narrow' },
      noticeView(),
      h('h1', { class: 'title' }, T(`section.${id}`)),
      h('p', { class: 'meta' }, h('span', {}, T('entry.items', { n: sec.items })), h('span', {}, T('entry.minutes', { n: sec.minutes }))),
      h('p', { class: 'lead-line' }, listening ? T('ready.listenHint') : T('ready.hint')),
      bySynth && !locked ? h('p', { class: 'synth-note', role: 'note' }, T('listen.synthReal')) : null,
      locked ? h('p', { class: 'warn-box', role: 'note' }, T('listen.lockedReal')) : null,
      locked
        ? h('div', { class: 'row-do' },
          EMBED ? null : h('button', { type: 'button', class: 'go', 'data-key': 'to-practice', onclick: () => { ui.pick.scope = 'listening'; startNew('practice'); } }, T('mode.practice')),
          h('button', { type: 'button', class: 'plain', 'data-key': 'skip', onclick: skipListening }, T('listen.skip')))
        : h('button', { type: 'button', class: 'go', 'data-key': 'ready-go', disabled: waiting, onclick: startSection }, T(`ready.start.${id}`)),
      restartTop())));
}

// 듣기 소리를 낼 수 없을 때 실전에서 듣기를 건너뛴다(결과에서 점수를 매기지 않는다).
function skipListening() {
  const s = ui.state;
  const sections = { ...s.sections, listening: { ...s.sections.listening, closed: true, closedBy: 'skip', runningSince: null } };
  update(advance({ ...s, sections, stage: 'closed', broadcast: s.broadcast ? { ...s.broadcast, phase: 'done' } : null }));
  if (EMBED) tellSection(ui.state, 'listening');
}

function startSection() {
  if (!saveNow()) return;
  const now = performance.now();
  ui.state = startClock(advance(ui.state), now);
  ui.warnSaid = null;
  const id = currentSection(ui.state);
  const first = itemsOf(ui.form, id)[0];
  if (first && ui.state.focus[id] == null) ui.state = setFocus(ui.state, id, first.number);
  window.scrollTo({ top: 0 });
  if (id === 'listening' && ui.state.broadcast) startBroadcast();
  // 앱 안 모드: 회의 시계가 처음 도는 때 한 번만 부모에게 알린다(사본에 표시해 다시 열어도 또 보내지 않는다).
  const opening = EMBED && embedWrites() && !ui.state.started;
  if (opening) ui.state = { ...ui.state, started: true };
  saveNow();
  render();
  if (opening && !ui.paused) send('started', { run: ui.state.run });
}

function closedView() {
  const s = ui.state, id = currentSection(s);
  const last = s.current + 1 >= s.order.length;
  return h('div', { class: 'shell' }, stripView(T(`section.${id}`)),
    h('main', { class: 'center' }, h('article', { class: 'card narrow' },
      h('h1', { class: 'title' }, T(`section.${id}`)),
      h('p', { class: 'lead-line' }, T(closedKey(s))),
      h('button', { type: 'button', class: 'go', 'data-key': 'closed-go', onclick: () => {
        window.scrollTo({ top: 0 });
        update(advance(ui.state));
        if (last && !ui.paused && !EMBED && ui.state?.stage === 'result' && ui.state.mode === 'real') markComplete(); // 다른 창에 자리를 내줬으면 부르지 않는다. 앱 안 모드는 앱이 /world/에서 따로 세므로 웹 완주로 세지 않는다
      } }, T(last ? 'closed.result' : 'closed.next')))));
}

// ── 방문 측정 핵심 행동 자리(topik_mock_complete) ──
// 실전 시험을 끝까지 풀고 결과가 처음 열리는 순간 한 번만 부른다(저장본을 다시 열어 결과를 볼 때는 부르지 않는다).
// 이 앱은 서버로 아무것도 보내지 않는다. synk.im 공개 사본을 만들 때 tools/사이트방문의 쪽 규칙이 이 함수 몸 첫머리에
// 행동 송신 한 줄을 넣는다(README 「공개」). 그 전에는 쪽 안의 다른 코드가 들을 수 있게 사건 하나만 낸다.
const CORE_ACTION = 'topik_mock_complete';
function markComplete() {
  window.dispatchEvent(new CustomEvent('synk:core-action', { detail: { action: CORE_ACTION } }));
  remember();
}

function breakView() {
  return h('div', { class: 'shell' }, stripView(T('break.title')),
    h('main', { class: 'center' }, h('article', { class: 'card narrow' },
      h('h1', { class: 'title' }, T('break.title')),
      h('p', { class: 'lead-line' }, T('break.body')),
      h('button', { type: 'button', class: 'go', 'data-key': 'break-go', onclick: () => update(skipBreak(ui.state)) }, T('break.go')),
      restartTop())));
}

// ── 시험장 위 띠 ──
function roomStrip(id) {
  const s = ui.state, sec = ui.form.sections.find(x => x.id === id);
  const left = remainingMs(s.sections[id], performance.now());
  const open = unanswered(s, ui.form, id).length;
  return h('header', { class: 'strip' },
    h('div', { class: 'strip-in' },
      h('div', { class: 'where' }, h('b', { lang: 'en' }, EXAM_NAMES[s.exam]), h('span', {}, `${T('entry.period', { n: sec.period })} ${T(`section.${id}`)}`)),
      h('div', { class: 'clock' }, h('span', { class: 'lab' }, T('room.left')), h('b', { class: 'num', 'data-clock': '', role: 'timer', 'aria-label': T('room.left') }, mmss(left))),
      id === 'writing' ? h('div', { class: 'left-count' }, h('span', {}, T('room.unanswered')), num(open)) : null,
      h('button', { type: 'button', class: 'submit', 'data-key': 'submit', onclick: openSubmit }, h('span', { class: 'long' }, T('room.submit')), h('span', { class: 'short' }, T('room.submitShort')))),
    h('div', { class: 'timebar', 'data-timebar': '' }, h('i', {})));
}

// ── 듣기 방송 줄 ──
function broadcastLine() {
  const s = ui.state, b = s.broadcast;
  if (!b) return null;
  const unit = ui.plan[b.idx];
  let text;
  if (b.phase === 'done') text = T('listen.done');
  else if (b.phase === 'idle') text = T('listen.idle');
  else if (document.hidden) text = T('listen.paused');
  else if (b.phase === 'answerGap') text = T('listen.gap');
  else if (b.phase === 'replayGap') text = T('listen.again');
  else text = unit.numbers.length > 1 ? T('listen.playingSet', { a: unit.numbers[0], b: unit.numbers.at(-1) }) : T('listen.playing', { n: unit.numbers[0] });
  return h('div', { class: `onair ${b.phase}`, role: 'status' },
    h('span', { class: 'onair-dot', 'aria-hidden': 'true' }),
    h('p', {}, text, b.phase === 'playing' && b.play > 0 ? h('span', { class: 'tag' }, T('listen.again')) : null),
    ui.needTap ? h('button', { type: 'button', class: 'go small', 'data-key': 'tap', onclick: startBroadcast }, T('listen.tap')) : null);
}

// ── 고르기 영역 시험장 ──
function choiceRoom() {
  const s = ui.state, id = currentSection(s);
  const items = itemsOf(ui.form, id);
  const number = focusedNumber(id);
  const page = pageOf(id, number) || pagesOf(items)[0];
  const open = unanswered(s, ui.form, id).length;
  const index = items.findIndex(item => item.number === number);
  return h('div', { class: 'shell room' },
    roomStrip(id),
    noticeView(),
    id === 'listening' ? broadcastLine() : null,
    h('div', { class: 'desk' },
      h('article', { class: 'paper', 'aria-label': T(`section.${id}`) }, pageView(page, { focus: number }),
        h('nav', { class: 'step' },
          h('button', { type: 'button', 'data-key': 'prev', disabled: index <= 0 ? true : null, onclick: () => moveFocus(-1) }, T('room.prev')),
          h('span', { class: 'num' }, `${number} / ${items.at(-1).number}`),
          h('button', { type: 'button', 'data-key': 'next', disabled: index >= items.length - 1 ? true : null, onclick: () => moveFocus(1) }, T('room.next')))),
      omrView(id, number)),
    h('nav', { class: 'bar' },
      h('button', { type: 'button', class: 'prev', 'data-key': 'bar-prev', disabled: index <= 0 ? true : null, onclick: () => moveFocus(-1) }, T('room.prevShort')),
      h('button', { type: 'button', class: 'sheet-btn', 'data-key': 'sheet-btn', 'aria-expanded': String(ui.sheetOpen), 'aria-label': open ? `${T('room.sheet')}, ${T('room.unanswered')} ${open}` : T('room.sheet'), onclick: () => { ui.sheetOpen = !ui.sheetOpen; render(); } }, T('room.sheetShort'), open ? num(open) : null),
      h('button', { type: 'button', class: 'next', 'data-key': 'bar-next', disabled: index >= items.length - 1 ? true : null, onclick: () => moveFocus(1) }, T('room.nextShort'))),
    ui.sheetOpen ? h('div', { class: 'sheet-wrap', onclick: event => { if (event.target === event.currentTarget) closeSheet(); } }, omrView(id, number, true)) : null);
}

// 답안지: 다섯 줄씩 묶어 두 단(앞 절반 | 뒤 절반). 숫자만 두고 표시한 칸만 먹으로 채운다.
function omrView(id, now, asSheet = false) {
  const s = ui.state;
  const items = itemsOf(ui.form, id);
  const open = unanswered(s, ui.form, id);
  const groups = [];
  for (let i = 0; i < items.length; i += 5) groups.push(items.slice(i, i + 5));
  const half = Math.ceil(groups.length / 2);
  const column = list => h('div', { class: 'col' }, list.map(group => h('div', { class: 'grp' }, group.map(item => {
    const mine = s.answers[item.id];
    return h('div', { class: ['r', Number.isInteger(mine) ? 'done' : '', item.number === now ? 'now' : ''].filter(Boolean).join(' ') },
      h('button', { type: 'button', class: 'rn num', 'data-key': `rn-${asSheet}-${item.number}`, 'aria-label': T('result.question', { n: item.number }), onclick: () => goTo(item.number) }, item.number),
      h('div', { class: 'cells' }, [0, 1, 2, 3].map(c => h('button', {
        type: 'button', class: mine === c ? 'c on' : 'c', 'aria-pressed': String(mine === c), 'data-key': `omr-${asSheet}-${item.number}-${c}`,
        'aria-label': T(mine === c ? 'room.cellOn' : 'room.cell', { n: item.number, c: c + 1 }), onclick: () => pick(item, c),
      }, c + 1))));
  }))));
  return h('aside', { class: asSheet ? 'omr as-sheet' : 'omr', 'aria-label': T('room.sheet'), role: asSheet ? 'dialog' : null, 'aria-modal': asSheet ? 'true' : null },
    h('div', { class: 'omr-head' },
      h('div', { class: 't' }, h('b', {}, T('room.sheet')), h('span', { class: 'left' }, open.length ? [T('room.unanswered'), ' ', num(open.length)] : T('room.allDone'))),
      open.length || asSheet ? h('div', { class: 'do' },
        open.length ? h('button', { type: 'button', class: 'jump', 'data-key': `jump-${asSheet}`, onclick: () => goTo(nextUnanswered(s, ui.form, id, now)) }, T('room.jump')) : h('span', {}),
        asSheet ? h('button', { type: 'button', class: 'plain close', 'data-key': 'sheet-close', onclick: closeSheet }, T('room.close')) : null) : null),
    h('div', { class: 'rows' }, column(groups.slice(0, half)), column(groups.slice(half))),
    asSheet ? h('div', { class: 'omr-foot' }, h('button', { type: 'button', class: 'go', 'data-key': 'sheet-submit', onclick: openSubmit }, T('room.submit'))) : null);
}

// 문제지 한 장.
function pageView(page, { focus = null, practice = false } = {}) {
  const first = page.items[0], last = page.items.at(-1);
  const range = page.items.length > 1 ? `[${first.number}~${last.number}]` : `[${first.number}]`;
  const shared = page.items.length > 1 && !page.set;
  const head = page.set
    ? `${range} ${first.section === 'listening' ? '다음을 듣고 물음에 답하십시오.' : '다음을 읽고 물음에 답하십시오.'}`
    : shared ? `${range} ${first.question}` : null;
  return h('section', { class: 'page', lang: 'ko' },
    head ? h('p', { class: 'guide' }, '※ ', markedParts(head)) : null,
    page.set && first.passage ? passageView(first) : null,
    page.items.map(item => itemView(item, { shared, focus, practice, inSet: page.set })));
}

function itemView(item, { shared, focus, practice, inSet }) {
  const s = ui.state;
  const mine = s.answers[item.id];
  const revealed = practice && s.revealed[item.id];
  return h('div', { class: `q${item.number === focus && !practice ? ' now' : ''}`, 'data-item': item.number },
    h('h2', { lang: 'ko' }, h('span', { class: 'qn num' }, `${item.number}.`), shared ? null : h('span', {}, questionParts(item.question))),
    !inSet && item.passage ? passageView(item) : null,
    item.media?.chart ? chartView(item.media.chart) : null,
    item.section === 'listening' && practice ? listenControls(item) : null,
    choicesView(item, mine, { revealed }),
    revealed ? feedbackView(item, mine) : null);
}

// 빈칸 「(    )」은 HTML이 띄어쓰기를 하나로 줄여 「( )」로 붙어 보인다 — 실제 시험지처럼 넓은 빈칸으로 그린다.
const blankParts = text => String(text).split(/(\(\s{2,}\))/u).map((part, i) => (i % 2 ? h('span', { class: 'bl' }, '(', h('span', { class: 'bl-gap' }), ')') : part)).filter(part => part !== '');
const markedParts = text => underlineParts(String(text ?? '')).map(part => (part.underline ? h('u', {}, part.text) : blankParts(part.text)));
const questionParts = markedParts;

function passageView(item) {
  const kind = item.kind || 'plain';
  const lines = String(item.passage).split('\n');
  return h('div', { class: `passage k-${kind}`, lang: 'ko' }, lines.map(line => {
    const trimmed = line.trim();
    if (!trimmed) return h('div', { class: 'gap', 'aria-hidden': 'true' });
    let cls = null;
    if (/^〈.+〉$/.test(trimmed)) cls = 'title';
    else if (/^•/.test(trimmed)) cls = 'bullet';
    else if (/^(받는 사람|보내는 사람|제목)\s*:/.test(trimmed)) cls = 'mailhead';
    else if (/^\[넣을 문장\]/.test(trimmed)) cls = 'insert';
    return h('p', { class: cls }, markedParts(line));
  }));
}

function chartView(spec, compact = false) {
  return h('figure', { class: compact ? 'chart compact' : 'chart', lang: 'ko' }, renderTree(chartTree(spec, { compact, low: phone() }), document));
}

function choicesView(item, mine, { revealed }) {
  const pictures = item.media?.choicePictures, charts = item.media?.choiceCharts;
  const short = item.choices.every(choice => [...String(choice)].length <= 14);
  const cls = pictures ? 'choices figs' : charts ? 'choices figs charts' : short ? 'choices two' : 'choices';
  return h('ol', { class: cls, lang: 'ko' }, item.choices.map((choice, c) => {
    const state = revealed ? (c === item.answer ? 'right' : c === mine ? 'wrong' : 'dim') : (mine === c ? 'on' : '');
    const alt = pictures ? (pictures[c].alt?.[ui.lang] || pictures[c].alt?.ko || choice) : null;
    return h('li', {}, h('button', {
      type: 'button', class: state || null, lang: pictures ? ui.lang : null, 'aria-pressed': String(mine === c), 'data-key': `choice-${item.number}-${c}`,
      'aria-label': pictures ? `${T('room.figure', { c: c + 1 })}: ${alt}` : null,
      disabled: revealed ? true : null, onclick: () => pick(item, c),
    },
    h('span', { class: 'n num' }, c + 1),
    pictures ? (pictures[c].file ? h('img', { src: pictures[c].file, alt: '', loading: 'lazy', width: 480, height: 320 }) : h('span', { class: 't', lang: 'ko' }, choice))
      : charts ? chartView(charts[c], true) : h('span', { class: 't' }, choice)));
  }));
}

// ── 연습: 소리 · 맞음/틀림 · 해설 ──
function listenControls(item) {
  const baked = item.audio?.status === 'ready' && item.audio.file;
  const silent = !baked && !voicesPending() && !voicePair();
  const failed = ui.playFailed === item.id;
  // 들려줄 수 없으면 답을 고르기 전에도 대본을 펼쳐 읽게 한다(고른 뒤에는 해설에 대본이 있다). 실전은 준비 화면에서 막는다.
  const script = (silent || failed) && !ui.state.revealed[item.id] ? scriptFold(item) : null;
  if (silent) return h('div', { class: 'listen' }, h('p', { class: 'fine' }, T('notice.noVoice')), script);
  return h('div', { class: 'listen' },
    h('button', { type: 'button', class: 'go small', 'data-key': `play-${item.number}`, onclick: () => playPractice(item) }, T('listen.play')),
    h('button', { type: 'button', class: 'plain', 'data-key': 'stop', onclick: stopPractice }, T('listen.stop')),
    baked ? null : h('span', { class: 'tag soft' }, T('listen.synth')),
    failed ? h('p', { class: 'fine', role: 'status' }, T('listen.playFailed')) : null,
    script,
    ui.speaking ? h('span', { class: 'speaking', role: 'status' }, T('listen.speaking', { who: speakerName(ui.speaking) })) : null);
}
const speakerName = who => (who === '남자' ? T('listen.male') : who === '여자' ? T('listen.female') : who);

function scriptLines(item) {
  const script = item?.script;
  if (Array.isArray(script)) return script.map(line => ({ speaker: line.speaker || null, text: String(line.text || '') })).filter(line => line.text);
  return String(script || '').split('\n').filter(Boolean).map(line => { const m = /^(남자|여자)\s*:\s*(.*)$/.exec(line); return m ? { speaker: m[1], text: m[2] } : { speaker: null, text: line }; });
}

function playPractice(item) {
  stopPractice();
  if (ui.playFailed) { ui.playFailed = null; render(); }
  const failed = () => { stopPractice(); ui.playFailed = item.id; render(); };
  if (item.audio?.status === 'ready' && item.audio.file) {
    playTrack(item.id, item.audio.file, event => { if (event === 'error' || event === 'blocked') failed(); });
    return;
  }
  const token = speakToken;
  whenVoicesReady(() => {
    if (token !== speakToken) return; // 기다리는 사이 멈췄거나 다른 문제로 갔다
    const speaking = who => { ui.speaking = who; paintSpeaking(); };
    if (!speakLines(scriptLines(item), { onLine: line => speaking(line.speaker), onEnd: () => speaking(null), onError: failed })) failed();
  });
}
function stopPractice() { silence(); paintSpeaking(); }
function paintSpeaking() {
  const box = document.querySelector('.listen');
  if (!box) return;
  box.querySelector('.speaking')?.remove();
  if (ui.speaking) box.append(h('span', { class: 'speaking', role: 'status' }, T('listen.speaking', { who: speakerName(ui.speaking) })));
}

function choiceNotesFor(item) {
  if (ui.lang !== 'ko' && item.choiceNotesI18n?.[ui.lang]) return { notes: item.choiceNotesI18n[ui.lang], lang: ui.lang };
  return { notes: item.choiceNotes || [], lang: 'ko' };
}
const explanationOf = item => item.explanation?.[ui.lang] || item.explanation?.ko || '';

function feedbackView(item, mine) {
  const right = mine === item.answer;
  const { notes, lang } = choiceNotesFor(item);
  return h('div', { class: 'feedback', role: 'status' },
    h('p', { class: right ? 'verdict right' : 'verdict wrong', ...ANSWER_SPOT }, right ? T('practice.right') : T('practice.wrong', { c: item.answer + 1 })),
    h('h3', {}, T('result.explain')),
    h('p', { lang: ui.lang }, explanationOf(item)),
    h('h3', {}, T('result.why')),
    h('ol', { class: 'why', lang }, notes.map((note, c) => h('li', { class: c === item.answer ? 'right' : c === mine ? 'mine' : null }, h('span', { class: 'n' }, c + 1), h('span', {}, note)))),
    item.script ? scriptFold(item) : null);
}

const scriptFold = item => fold(`script-${item.id}`, T('listen.script'), scriptView(item), 'script');
function scriptView(item) {
  return h('div', { class: 'script-lines', lang: 'ko' }, scriptLines(item).map(line => h('p', {}, line.speaker ? h('b', {}, `${line.speaker}: `) : null, line.text)));
}

// ── 쓰기 ──
function writingRoom() {
  const id = 'writing';
  const items = itemsOf(ui.form, id);
  const number = focusedNumber(id);
  const item = items.find(x => x.number === number) || items[0];
  return h('div', { class: 'shell room' },
    roomStrip(id),
    noticeView(),
    h('div', { class: 'wdesk' },
      h('article', { class: 'wq' },
        picker(T('section.writing'), items.map(x => ({ value: x.number, label: String(x.number), ...writingPill(x) })), item.number, value => { ui.state = setFocus(ui.state, id, value); saveSoon(); render(); }),
        writingQuestion(item)),
      writingAnswer(item, { locked: false })));
}

function writingQuestion(item) {
  const nodes = [h('p', { class: 'guide' }, h('span', { class: 'num' }, `${item.number}. `), item.instruction)];
  if (item.number <= 52) {
    nodes.push(h('div', { class: 'passage k-blanks' },
      item.heading ? h('p', { class: 'title' }, `〈${item.heading}〉`) : null,
      (item.passage || []).map(paragraph => h('p', {}, (Array.isArray(paragraph) ? paragraph : [paragraph]).map(part => (typeof part === 'string' ? part : h('span', { class: 'blank' }, '(', h('b', {}, item.blanks.find(b => b.id === part.blank)?.mark || ''), ')')))))));
  } else if (item.number === 53) {
    nodes.push(dataView(item.data || {}));
  } else {
    nodes.push(h('div', { class: 'prompt' }, h('p', {}, item.prompt), h('ul', {}, (item.questions || []).map(q => h('li', {}, `• ${q}`)))));
  }
  return h('div', { class: 'wquestion', lang: 'ko' }, nodes);
}

function dataView(data) {
  return h('div', { class: 'data' },
    (data.charts || []).map(spec => chartView(spec)),
    (data.tables || []).map(table => h('table', { class: 'dtable' },
      table.caption ? h('caption', {}, table.caption) : null,
      h('thead', {}, h('tr', {}, (table.columns || []).map(col => h('th', { scope: 'col' }, col)))),
      h('tbody', {}, (table.rows || []).map(row => h('tr', {}, row.map(cell => h('td', {}, cell))))))),
    (data.lists || []).map(list => h('div', { class: 'dlist' }, h('b', {}, `〈${list.caption}〉`), h('ul', {}, (list.items || []).map(text => h('li', { class: /^[①-⑨]/u.test(text) ? 'numbered' : null }, text))))),
    data.source && !data.charts?.some(spec => spec.source === data.source) ? h('p', { class: 'source' }, `※ 출처: ${data.source}`) : null);
}

function countView(item, result) {
  return h('div', { class: result.cells > item.max ? 'count over' : 'count', 'data-count': '' }, num(result.cells), h('span', { class: 'of' }, `${T('writing.cells')} ${T('writing.target', { min: item.min, max: item.max })}`));
}

function writingAnswer(item, { locked }) {
  const mine = ui.state.writing[item.id] || {};
  if (item.number <= 52) {
    const result = checkMockWriting(item, { a: mine.a || '', b: mine.b || '' });
    return h('section', { class: 'wans', 'data-item': item.number }, item.blanks.map(blank => h('label', { class: 'blank-in' },
      h('span', { class: 'mark', lang: 'ko' }, blank.mark),
      h('input', { type: 'text', lang: 'ko', autocomplete: 'off', spellcheck: 'false', 'data-key': `w-${item.number}-${blank.id}`, value: mine[blank.id] || '', maxlength: EMBED ? BLANK_CAP : null, disabled: locked ? true : null, 'aria-label': T('writing.blank', { mark: blank.mark }), oninput: event => onWrite(item, { [blank.id]: event.target.value }) }))),
    checksView(item, result));
  }
  const text = mine.text || '';
  const result = checkMockWriting(item, text);
  return h('section', { class: 'wans', 'data-item': item.number },
    h('textarea', {
      class: 'wbox', lang: 'ko', rows: 9, spellcheck: 'false', autocomplete: 'off', 'data-key': `w-${item.number}`, 'aria-label': T('writing.box', { n: item.number }), disabled: locked ? true : null,
      oninput: event => { if (EMBED) { capBox(item, event.target, event.isComposing); return; } fitBox(event.target); onWrite(item, { text: event.target.value }); },
      oncompositionend: EMBED ? event => capBox(item, event.target, false) : null,
    }, text),
    countView(item, result),
    h('div', { class: ui.bigSheet ? 'sheet big' : 'sheet' },
      h('div', { class: 'sheet-head' }, h('span', {}, T('writing.sheet')),
        h('button', { type: 'button', class: 'plain zoom', 'data-key': 'zoom', 'aria-pressed': String(ui.bigSheet), onclick: () => { ui.bigSheet = !ui.bigSheet; render(); } }, T(ui.bigSheet ? 'writing.zoomOut' : 'writing.zoomIn'))),
      h('div', { 'data-sheet': '' }, sheetView(text, item.max))),
    checksView(item, result));
}

function fitBox(box) {
  if (FIELD_SIZING || !box) return;
  box.style.setProperty('--h', 'auto');
  box.style.setProperty('--h', `${box.scrollHeight + 2}px`);
}

function sheetView(text, max) {
  const sheet = manuscript(text);
  const rows = sheetRows(sheet.used, max);
  const eyes = new Map(marks(rows).map(m => [m.row, m.value]));
  const at = new Map(sheet.cells.map(cell => [`${cell.row}:${cell.col}`, cell]));
  const grid = h('div', { class: 'mgrid', role: 'img', 'aria-label': `${T('writing.sheet')} ${sheet.used}` });
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = at.get(`${r}:${c}`);
      // 줄표는 두 칸에 걸쳐 한 줄로 긋는다(선은 app.css의 .dash가 그린다). 그래서 줄표 글자는 칸에 따로 적지 않는다.
      const dash = cell?.kind === 'dash' ? 'dash' : cell?.kind === 'dash-end' ? 'dash end' : '';
      // 줄 끝에 매달린 닫는 부호(「—)」처럼 줄표 뒤 칸에 붙은 것)는 칸 오른쪽에 붙이고 선은 그 앞에서 끝낸다(app.css .dash.end.hang).
      const cls = ['m', c === 0 ? 'first' : '', r === 0 ? 'top' : '', cell && /^[0-9a-z]+$/.test(cell.text) ? 'lat' : '', dash, dash && cell.hang ? 'hang' : ''].filter(Boolean).join(' ');
      grid.append(h('span', { class: cls }, cell && cell.kind !== 'dash' ? cell.text : ''));
    }
    grid.append(h('span', { class: 'eye' }, eyes.has(r) ? eyes.get(r) : ''));
  }
  return grid;
}

const checkKey = entry => (entry.id === 'style' ? `writing.check.style.${entry.style}` : `writing.check.${entry.id}`);
function checksView(item, result) {
  const entries = result.items.filter(entry => entry.id !== 'empty');
  return h('div', { class: 'checks', 'data-checks': '' },
    h('b', {}, T('writing.check.heading')),
    h('p', { class: 'fine' }, T('writing.check.lead')),
    entries.length ? h('ul', {}, entries.map(entry => h('li', { class: entry.level === 'note' ? 'note' : null },
      entry.blank ? h('span', { class: 'mark', lang: 'ko' }, `${item.blanks?.find(b => b.id === entry.blank)?.mark || ''} `) : null,
      T(checkKey(entry), { n: entry.length ?? entry.count ?? '', min: entry.min ?? item.min, max: entry.max ?? item.max }),
      entry.id === 'short' && entry.far ? ` ${T('writing.check.shortFar')}` : null,
      entry.quote ? [' ', h('q', { lang: 'ko' }, entry.quote)] : null,
      (entry.spans || []).slice(0, 2).map(span => [' ', h('q', { lang: 'ko' }, span.quote || span.text || '')]),
      entry.labels?.length ? h('span', { class: 'fine', lang: 'ko' }, ` ${entry.labels.slice(0, 4).join(', ')}`) : null))) : h('p', { class: 'fine' }, T('writing.check.none')));
}

let writeTimer = 0;
function onWrite(item, patch) {
  const next = setWriting(ui.state, item, EMBED ? capWriting(item, patch) : patch, performance.now());
  if (next === ui.state) return;
  ui.state = next;
  saveSoon();
  window.clearTimeout(writeTimer);
  writeTimer = window.setTimeout(() => repaintWriting(item), 120);
}
// 앱 안 모드의 원고지: 칸 수(53번 300칸, 54번 700칸)를 넘는 글은 넣은 자리에서 잘라 받는다.
// 한글을 조합하는 동안 칸을 넘으면 기다렸다가 조합이 끝날 때(compositionend) 자른다.
function capBox(item, box, composing) {
  const fit = fitInsert(ui.state.writing[item.id]?.text || '', box.value, capOf(item), box.selectionStart);
  if (fit.text !== box.value) {
    if (composing) return;
    box.value = fit.text;
    try { box.setSelectionRange(fit.caret, fit.caret); } catch { /* 고를 수 없는 칸 */ }
  }
  fitBox(box);
  onWrite(item, { text: fit.text });
}
// 쓰기 알약: 쓴 문항에는 작은 체크를 붙이고(app.css .pick button.done), 아직 안 쓴 문항은 화면 읽기 프로그램에 「안 푼 문제」로 읽힌다.
// 휴대폰 폭은 위 띠의 안 푼 문제 수를 숨기므로 남은 문항은 이 알약에서 본다.
const writingPill = item => (isAnswered(ui.state, item) ? { cls: 'done', aria: null } : { cls: null, aria: `${item.number}, ${T('room.unanswered')}` });
function repaintWriting(item) {
  const section = document.querySelector(`.wans[data-item="${item.number}"]`);
  if (!section) return;
  const mine = ui.state.writing[item.id] || {};
  if (item.number <= 52) {
    const result = checkMockWriting(item, { a: mine.a || '', b: mine.b || '' });
    section.querySelector('[data-checks]')?.replaceWith(checksView(item, result));
  } else {
    const text = mine.text || '';
    const result = checkMockWriting(item, text);
    section.querySelector('[data-count]')?.replaceWith(countView(item, result));
    section.querySelector('[data-sheet]')?.replaceChildren(sheetView(text, item.max));
    section.querySelector('[data-checks]')?.replaceWith(checksView(item, result));
  }
  const strip = document.querySelector('.left-count .num');
  if (strip && ui.state.mode === 'real') strip.textContent = String(unanswered(ui.state, ui.form, currentSection(ui.state)).length);
  // 쓰는 동안에는 다시 그리지 않으므로(한글 조합이 끊긴다) 이 문항 알약의 체크만 바꾼다.
  const pill = document.querySelector(`.wq .pick [data-key="pick-${T('section.writing')}-${item.number}"]`), now = writingPill(item);
  pill?.classList.toggle('done', now.cls === 'done');
  if (now.aria) pill?.setAttribute('aria-label', now.aria); else pill?.removeAttribute('aria-label');
}

// ── 제출 확인 창 ──
function openSubmit() {
  ui.dialog = { kind: 'submit', from: document.activeElement?.dataset?.key || 'submit' };
  ui.sheetOpen = false;
  render();
}
function closeDialog() {
  const back = ui.dialog?.from;
  ui.dialog = null;
  render();
  const target = back && document.querySelector(`[data-key="${CSS.escape(back)}"]`);
  (target || document.querySelector('[data-key="sheet-btn"]'))?.focus();
}
function closeSheet() {
  ui.sheetOpen = false;
  render();
  document.querySelector('[data-key="sheet-btn"]')?.focus();
}
// 화면이 넓어져 아래 막대가 사라지면 서랍도 닫는다.
window.matchMedia?.('(max-width: 760px)').addEventListener?.('change', event => { if (!event.matches && ui.sheetOpen) { ui.sheetOpen = false; render(); } });
const dialogBox = (title, ...kids) => h('div', { class: 'scrim' }, h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-title' },
  h('h2', { id: 'dlg-title' }, title), kids));
const dialogView = () => (ui.dialog.kind === 'restart' ? restartView(ui.dialog) : submitView());
function restartView({ mode, go, here, result }) {
  const real = mode === 'real';
  return dialogBox(T('restart.title'),
    h('p', {}, here || result ? null : [T(real ? 'entry.resumeNote' : 'entry.resumePracticeNote', { exam: EXAM_NAMES[ui.pick.exam] }), ' '], T(result ? 'restart.loseResult' : 'restart.lose')),
    h('div', { class: here ? 'row-do' : 'row-do stack' },
      h('button', { type: 'button', class: 'plain', 'data-key': 'dlg-close', 'data-first': here ? '' : null, onclick: closeDialog }, T('room.close')),
      h('button', { type: 'button', class: here ? 'go small' : 'plain', 'data-key': 'dlg-new', onclick: go }, T('entry.discard')),
      here ? null : h('button', { type: 'button', class: 'go small', 'data-key': 'dlg-resume', 'data-first': '', onclick: () => begin({ resume: true, mode }) }, T(result ? 'entry.lastResult' : real ? 'entry.resume' : 'entry.resumePractice'))));
}
function submitView() {
  const s = ui.state, id = currentSection(s);
  const open = unanswered(s, ui.form, id);
  return dialogBox(T('confirm.title'),
    open.length ? h('p', {}, T('confirm.left', { n: open.length })) : null,
    open.length ? h('div', { class: 'go-list' }, open.slice(0, 12).map(n => h('button', { type: 'button', class: 'plain', 'data-key': `dlg-goto-${n}`, onclick: () => goTo(n) }, T('confirm.goto', { n })))) : null,
    h('p', { class: 'fine' }, T('confirm.lock')),
    h('div', { class: 'row-do' },
      h('button', { type: 'button', class: 'plain', 'data-key': 'dlg-back', 'data-first': '', onclick: closeDialog }, T('confirm.back')),
      h('button', { type: 'button', class: 'go small', 'data-key': 'dlg-submit', onclick: doSubmit }, T('confirm.submit'))));
}
function trapFocus(event, selector = '.dialog') {
  const box = document.querySelector(selector);
  if (!box) return;
  const items = [...box.querySelectorAll('button')];
  if (!items.length) return;
  const first = items[0], last = items.at(-1);
  if (!box.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
  else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
function doSubmit() {
  if (!saveNow()) return;
  const next = submitSection(ui.state, performance.now());
  if (next !== ui.state) { endSection(next); return; }
  ui.dialog = null;
  render();
}

// ── 결과: 점수(실전에서만) · 능력별 약점 · 자주 놓친 정보 · 오답 노트. 등수나 남과의 비교는 없다. ──
function resultView() {
  const s = ui.state, form = ui.form;
  const choiceSections = s.order.filter(id => id !== 'writing');
  const scored = scoredSections(s);
  const name = scored.length ? T(`section.${scored[0]}`) : '';
  const self = s.order.includes('writing') ? writingSelfScore(form, s) : null;
  const notes = wrongNotes(form, s, scored);
  const traps = missedTraps(form, s, scored);
  return h('div', { class: 'shell' },
    h('main', { class: 'result' },
      // 점수는 검은 판에 크게(Inter Tight 800), 제목은 가는 300으로. 머리줄은 첫 화면과 같은 로고 자리에 시험 이름을 둔다.
      h('section', { class: 'result-head' }, h('div', { class: 'wrap' },
        // 앱 안 모드는 부모 시트의 머리줄이 이름을 보이므로 로고 줄을 두지 않는다.
        EMBED ? null : h('header', { class: 'top' },
          h('img', { class: 'logo', src: 'brand/synk-master-white.svg', alt: 'SYNK', width: 105, height: 26 }),
          h('b', { class: 'exam', lang: 'en' }, EXAM_NAMES[s.exam])),
        // 점수 곁에 성적표 카드 미리 보기와 저장 단추를 둔다(카드에 실리는 것이 바로 옆의 점수라는 것이 한눈에 보이게).
        h('div', { class: 'head-grid' },
          h('div', { class: 'head-main' },
            h('h1', { class: 'title' }, T('result.title')),
            h('p', { class: 'lead-line' }, resultLeadKeys(s).map(key => T(key, { name })).join(' ')),
            choiceSections.length ? h('div', { class: 'scores' },
              choiceSections.map(id => {
                if (!scored.includes(id)) return h('div', { class: 'score skipped' }, h('span', { class: 'lab' }, sectionName(s.exam, id)), h('b', {}, '–'));
                const sc = scoreSection(form, s, id);
                return h('div', { class: 'score' }, h('span', { class: 'lab' }, sectionName(s.exam, id)),
                  h('b', {}, num(sc.points, 'big'), h('span', { class: 'of' }, `/ ${sc.max}`)),
                  h('span', { class: 'spent' }, `${T('result.answered')} `, num(`${sc.answered} / ${sc.total}`)),
                  h('span', { class: 'spent' }, `${T('result.spent')} `, numIn('entry.minutes', Math.max(1, Math.round((s.sections[id].spentMs || 0) / 60000)))),
                  EMBED ? correctLine(id, sc) : null);
              })) : null,
            EMBED ? nextView(rowNow()) : null),
          shareView(s, scored, self)))),
      h('div', { class: 'wrap' },
        self ? h('div', { class: 'self-row' },
          // 다 매기기 전에는 영역 이름과 「아직」을 보여 끝난 채점처럼 읽히지 않게 한다(맹검 12-05).
          h('p', {}, h('b', {}, self.scored === self.total ? T('result.selfWriting') : sectionName(s.exam, 'writing')),
            self.scored === self.total ? h('span', { class: 'self-score' }, num(self.points), h('span', { class: 'of' }, `/ ${self.max}`))
              : h('span', { class: 'fine' }, self.started ? T('result.selfPartial', { n: self.scored, total: self.total }) : T('result.selfNotYet')),
            h('span', { class: 'fine' }, T('result.selfNote'))),
          h('button', { type: 'button', class: self.scored === self.total ? 'plain' : 'second small', 'data-key': 'self', onclick: () => { ui.view = 'self'; window.scrollTo({ top: 0 }); render(); } }, T(self.scored === self.total ? 'result.selfReview' : self.started ? 'result.selfContinue' : 'result.selfStart'))) : null,
        scored.map(id => skillsView(id)),
        traps.length ? h('section', { class: 'block' }, h('h2', {}, T('result.traps')), h('p', { class: 'fine' }, T('result.trapsLead')),
          h('ul', { class: 'traps' }, traps.map(row => h('li', {}, h('span', {}, T(`trap.${row.code}`)), h('b', {}, numIn('result.trapCount', row.count)))))) : null,
        scored.length ? h('section', { class: 'block' }, h('h2', {}, T('result.notes')),
          notes.wrong.length ? notes.wrong.map(({ item, mine }) => noteView(item, mine)) : h('p', { class: 'ok-line' }, T('result.notesNone')),
          notes.missed.length ? fold('missed', T('result.missedCount', { n: notes.missed.length }), notes.missed.map(({ item }) => noteView(item, null)), 'missed') : null) : null,
        EMBED ? embedRowDo() : h('div', { class: 'row-do' },
          notes.wrong.length ? h('button', { type: 'button', class: 'go', 'data-key': 'retry', onclick: () => begin({ mode: 'practice', only: notes.wrong.map(x => x.item.id) }) }, T('result.retryWrong')) : null,
          h('button', { type: 'button', class: 'plain', 'data-key': 'again', onclick: () => askRestart('real', () => { ui.pick.scope = s.scope; begin({ mode: 'real' }); }, { here: true, result: true }) }, T('result.again')),
          h('button', { type: 'button', class: 'plain', 'data-key': 'home', onclick: goHome }, T('result.home'))),
        // 「TOPIK 성적이 끝나는 날」 쪽은 웹 시험장에서만 잇는다. 앱 안 모드는 틀 밖으로 나가지 않고, 「내 4급」이 같은 날을 보인다.
        // 4급 공부의 문(experiences/synk-level)은 토픽 II만 하루 분량을 내므로 토픽 II 결과에서만 잇는다. 점수는 넘기지 않는다.
        EMBED ? null : h('div', { class: 'row-do' },
          s.exam === 'topik-ii' ? h('a', { class: 'plain', href: `/level/?lang=${ui.lang}` }, T('result.level')) : null,
          h('a', { class: 'plain', href: `/study-abroad/topik-expiry/#${ui.lang}` }, T('result.expiry'))),
        EMBED ? null : h('div', { class: 'row-do' }, langSwitch()))));
}

function goHome() { saveNow(); toEntry(); }

// ── 성적표 카드: 결과 화면에서만 브라우저 안에서 그려 PNG로 내준다. 이름이나 기기 같은 사람 정보는 싣지 않는다. ──
// 화면을 다시 그려도 같은 결과 · 같은 말이면 그려 둔 캔버스를 그대로 옮겨 단다(다시 칠하지 않는다).
let card = { key: '', canvas: null, drawn: null, failed: false };
function cardData(s, scored, self) {
  const form = ui.form;
  const rows = s.order.filter(id => id !== 'writing').map(id => {
    const period = PLAN_ROWS[s.exam].find(([sid]) => sid === id)?.[1] ?? 1;
    if (!scored.includes(id)) return { section: id, period, skipped: true };
    const sc = scoreSection(form, s, id);
    return { section: id, period, points: sc.points, max: sc.max };
  });
  // 가장 많이 놓친 능력은 영역마다 고른 것 가운데 맞힌 비율이 가장 낮은 하나만 싣는다.
  let weak = null;
  for (const id of scored) {
    for (const row of weakness(form, s, id).rows) {
      const rate = row.answered ? row.correct / row.answered : 1;
      if (row.weakest && (!weak || rate < weak.rate)) weak = { skill: row.skill, rate };
    }
  }
  return { exam: s.exam, rows, self: self && self.scored === self.total ? { points: self.points, max: self.max } : null, weakSkill: weak?.skill ?? null };
}
function shareView(s, scored, self) {
  const selfDone = Boolean(self && self.scored === self.total);
  if (!scored.length && !selfDone) return null;
  const data = cardData(s, scored, self);
  const key = JSON.stringify([ui.lang, data]);
  if (card.key !== key) {
    // 실패 안내는 그 결과 · 그 말의 카드에만 붙는다. 결과나 말이 바뀌면 새 카드로 처음부터.
    const canvas = h('canvas', { width: CARD.width, height: CARD.height, 'aria-hidden': 'true' });
    const model = cardModel(ui.lang, data);
    card = { key, canvas, model, exam: s.exam, failed: false, drawn: drawCard(canvas, model) };
    card.drawn.catch(() => {}); // 실패는 저장을 누를 때 알린다
  }
  return h('section', { class: 'share' }, card.canvas,
    h('div', { class: 'share-do' },
      h('button', { type: 'button', class: 'second small', 'data-key': 'card-save', onclick: saveCard }, T('card.save')),
      card.failed ? h('p', { class: 'fine', role: 'status' }, T('card.failed')) : null));
}
async function saveCard() {
  const mine = card;
  // 앞에서 실패한 카드는 이번 누름에서 같은 캔버스에 다시 그린다(누르지 않으면 다시 그리지 않는다).
  if (mine.failed) mine.drawn = drawCard(mine.canvas, mine.model);
  try {
    await mine.drawn;
    await saveCanvas(mine.canvas, `topik-mock-${mine.exam}.png`, { share: phone() });
    if (mine.failed && card === mine) { mine.failed = false; render(); }
  } catch {
    // 그사이 다른 결과로 넘어갔으면 그 화면에 알리지 않는다.
    if (card !== mine) return;
    mine.failed = true;
    render();
  }
}

function skillsView(id) {
  const w = weakness(ui.form, ui.state, id);
  return h('section', { class: 'block' },
    h('h2', {}, `${T(`section.${id}`)}, ${T('result.skills')}`),
    w.allCorrect ? h('p', { class: 'ok-line' }, T('result.noneMissed')) : w.nothingToCompare ? h('p', { class: 'fine' }, T('result.nothingToCompare')) : null,
    h('ul', { class: 'skills' }, w.rows.filter(row => row.answered > 0).map(row => h('li', { class: row.weakest ? 'weak' : row.compared ? null : 'faint' },
      h('span', { class: 'name' }, T(`skill.${row.skill}`)),
      h('span', { class: 'meter', 'aria-hidden': 'true', vars: { '--rate': row.answered ? (row.correct / row.answered).toFixed(3) : 0 } }, h('i', {})),
      h('span', { class: 'val' }, row.answered ? T('result.skillRow', { n: row.answered, m: row.correct }) : T('result.notCompared')),
      h('span', { class: 'tag key' }, T('result.weakest'))))),
    w.rows.some(row => !row.answered) ? h('p', { class: 'fine' }, T('result.noAnswerSkills', { list: w.rows.filter(row => !row.answered).map(row => T(`skill.${row.skill}`)).join(', ') })) : null);
}

// 빈칸이 든 한 줄이나 밑줄 친 문장처럼 짧은 지문은 무엇을 틀렸는지 읽는 데 꼭 필요해서 오답 노트에서 문제 바로 아래에 펼쳐 둔다. 묶음 지문과 긴 지문만 접는다.
const SHORT_PASSAGE = 90;
function noteView(item, mine) {
  const { notes, lang } = choiceNotesFor(item);
  const short = !item.script && !item.set && Boolean(item.passage) && String(item.passage).length <= SHORT_PASSAGE;
  return h('article', { class: 'wrongnote' },
    h('header', {}, h('span', { class: 'qn' }, numIn('result.question', item.number)), h('span', {}, T(`section.${item.section}`)), h('span', {}, T(`skill.${item.skillId.split('.').pop()}`))),
    h('p', { class: 'nq', lang: 'ko' }, questionParts(item.question)),
    short ? passageView(item) : null,
    h('ul', { class: 'pair' },
      mine != null ? h('li', { class: 'mine' }, h('span', { class: 'tag line' }, T('result.mine')), h('span', { lang: 'ko' }, `${mine + 1}. ${item.choices[mine]}`)) : null,
      h('li', { class: 'right' }, h('span', { class: 'tag ink' }, T('result.correct')), h('span', { lang: 'ko' }, `${item.answer + 1}. ${item.choices[item.answer]}`))),
    noteFigures(item, mine),
    h('p', { lang: ui.lang }, explanationOf(item)),
    fold(`why-${item.id}`, T('result.why'), h('ol', { class: 'why', lang }, notes.map((note, c) => h('li', { class: c === item.answer ? 'right' : c === mine ? 'mine' : null }, h('span', { class: 'n' }, c + 1), h('span', {}, note))))),
    item.script ? fold(`script-${item.id}`, T('listen.script'), scriptView(item)) : item.passage && !short ? fold(`passage-${item.id}`, T('result.passage'), passageView(item)) : null);
}

// 그림 · 그래프가 보기인 문항: 내가 고른 것과 정답을 시험 화면과 같은 그림으로 나란히 둔다.
function noteFigures(item, mine) {
  const pictures = item.media?.choicePictures, charts = item.media?.choiceCharts;
  if (!pictures && !charts) return null;
  const figureOf = c => (pictures ? (pictures[c]?.file ? h('img', { src: pictures[c].file, alt: pictures[c].alt?.[ui.lang] || pictures[c].alt?.ko || item.choices[c], loading: 'lazy', width: 480, height: 320 }) : null)
    : charts[c] ? chartView(charts[c], true) : null);
  const shown = [mine, item.answer].filter((c, k, all) => c != null && all.indexOf(c) === k);
  return h('div', { class: charts ? 'note-figs charts' : 'note-figs' }, shown.map(c => h('figure', { class: c === item.answer ? 'right' : 'mine' },
    figureOf(c),
    h('figcaption', {}, h('span', { class: c === item.answer ? 'tag ink' : 'tag line' }, T(c === item.answer ? 'result.correct' : 'result.mine')), h('span', { class: 'num' }, c + 1)))));
}

// ── 쓰기 스스로 매기기 ──
function selfView() {
  const s = ui.state, items = itemsOf(ui.form, 'writing');
  const total = writingSelfScore(ui.form, s);
  return h('div', { class: 'shell' },
    h('header', { class: 'strip' }, h('div', { class: 'strip-in' }, h('div', { class: 'where' }, h('b', { lang: 'en' }, EXAM_NAMES[s.exam]), h('span', {}, T('self.title'))))),
    h('main', { class: 'result self' }, h('div', { class: 'wrap' },
      h('h1', { class: 'title' }, T('self.title')),
      h('p', { class: 'lead-line' }, T('self.lead')),
      items.map(item => selfItem(item)),
      h('div', { class: 'row-do' },
        h('p', { class: 'self-total' }, num(total.running, 'big'), `/ ${total.max}`),
        h('button', { type: 'button', class: 'go', 'data-key': 'self-done', onclick: () => { ui.view = 'exam'; window.scrollTo({ top: 0 }); render(); } }, T('self.done'))))));
}

function selfItem(item) {
  const s = ui.state, mine = s.writing[item.id] || {}, scored = s.selfScore[item.id] || {};
  const setScore = patch => update(setSelfScore(ui.state, item, patch));
  if (item.number <= 52) {
    return h('article', { class: 'wrongnote' }, h('header', {}, h('span', { class: 'qn' }, numIn('result.question', item.number))),
      item.blanks.map(blank => h('div', { class: 'self-blank' },
        h('p', {}, h('span', { class: 'mark', lang: 'ko' }, blank.mark), ' ', h('span', { lang: 'ko' }, mine[blank.id] || '–')),
        h('p', { class: 'model' }, h('span', { class: 'tag ink' }, T('writing.model')), h('span', { lang: 'ko' }, blank.model)),
        fold(`accept-${item.id}-${blank.id}`, T('writing.accept'), h('p', { class: 'essay', lang: 'ko' }, blank.accept)),
        String(mine[blank.id] ?? '').trim()
          ? picker(`${T('result.question', { n: item.number })} ${blank.mark}`, [{ value: 5, label: `${T('self.right')} 5` }, { value: 0, label: `${T('self.wrong')} 0` }], scored[blank.id] ?? null, value => setScore({ [blank.id]: value }), { compact: true })
          : h('p', { class: 'fine' }, T('self.emptyBlank')))));
  }
  return h('article', { class: 'wrongnote' }, h('header', {}, h('span', { class: 'qn' }, numIn('result.question', item.number))),
    fold(`mine-${item.id}`, T('result.mine'), h('p', { class: 'essay', lang: 'ko' }, mine.text || '–')),
    fold(`model-${item.id}`, T('writing.model'), h('p', { class: 'essay', lang: 'ko' }, item.model)),
    !String(mine.text ?? '').trim() ? h('p', { class: 'fine' }, T('self.emptyEssay')) : item.rubric.map((area, i) => h('div', { class: 'self-area' },
      h('p', {}, h('b', {}, T(`self.area.${area.area}`)), num(String(area.points))),
      h('ol', { class: 'levels' }, area.levels.map((text, level) => h('li', {}, h('button', {
        type: 'button', class: scored[i] === level ? 'on' : null, 'aria-pressed': String(scored[i] === level), 'data-key': `lv-${item.number}-${i}-${level}`, onclick: () => setScore({ [i]: level }),
      }, h('span', { class: 'lv' }, T(`self.level.${level}`), num(levelPoints(area.points, level))), h('span', { class: 't', lang: 'ko' }, text))))))));
}

// ── 연습 ──
function practiceItems() {
  const s = ui.state;
  const items = s.order.flatMap(id => itemsOf(ui.form, id));
  return s.only ? items.filter(item => s.only.includes(item.id)) : items;
}
// 지금 푸는 자리는 저장본과 함께 움직인다(이어 풀기 · 넘겨받기에서 같은 문제를 연다).
const practiceAt = items => Math.min(ui.state.practiceAt, items.length - 1);
function practiceItem() { const items = practiceItems(); return items[practiceAt(items)] || null; }
function movePractice(by) {
  const items = practiceItems(), at = practiceAt(items);
  const next = Math.max(0, Math.min(items.length - 1, at + by));
  if (next === at) return;
  stopPractice();
  update({ ...ui.state, practiceAt: next });
  window.scrollTo({ top: 0 });
}
function practiceAgain() {
  stopPractice();
  ui.dialog = null;
  window.scrollTo({ top: 0 });
  update({ ...ui.state, answers: {}, revealed: {}, writing: {}, practiceAt: 0 });
}
function backToResult() {
  if (!saveNow()) return;
  const result = ui.back;
  resetRoom();
  ui.state = result;
  window.scrollTo({ top: 0 });
  render();
}

function practiceView() {
  const s = ui.state, items = practiceItems(), at = practiceAt(items), item = items[at];
  if (!item) return entryView();
  const section = item.section;
  const setItems = item.set ? itemsOf(ui.form, section).filter(x => x.set?.id === item.set.id) : [item];
  const lead = setItems[0];
  return h('div', { class: 'shell room practice' },
    h('header', { class: 'strip' }, h('div', { class: 'strip-in' },
      h('div', { class: 'where' }, h('b', { lang: 'en' }, EXAM_NAMES[s.exam]), h('span', {}, `${T('mode.practice')} ${T(`section.${section}`)}`)),
      h('div', { class: 'pos num' }, `${at + 1} / ${items.length}`),
      ui.back
        ? h('button', { type: 'button', class: 'plain', 'data-key': 'back-result', onclick: backToResult }, T('practice.backResult'))
        : h('button', { type: 'button', class: 'plain', 'data-key': 'practice-home', onclick: goHome }, T('practice.home')))),
    noticeView(),
    h('div', { class: 'desk single' },
      h('article', { class: 'paper' },
        section === 'writing' ? practiceWriting(item) : h('section', { class: 'page' },
          item.set ? h('p', { class: 'guide', lang: 'ko' }, `※ [${setItems[0].number}~${setItems.at(-1).number}] ${section === 'listening' ? '다음을 듣고 물음에 답하십시오.' : '다음을 읽고 물음에 답하십시오.'}`) : null,
          item.set && lead.passage ? passageView(lead) : null,
          itemView(item, { shared: false, focus: item.number, practice: true, inSet: Boolean(item.set) })),
        h('nav', { class: 'step' },
          h('button', { type: 'button', 'data-key': 'p-prev', disabled: at === 0, onclick: () => movePractice(-1) }, h('span', { class: 'long' }, T('practice.prev')), h('span', { class: 'short' }, T('room.prevShort'))),
          h('span', { class: 'pos' }, numIn('practice.position', item.number)),
          at + 1 < items.length
            ? h('button', { type: 'button', 'data-key': 'p-next', onclick: () => movePractice(1) }, h('span', { class: 'long' }, T('practice.next')), h('span', { class: 'short' }, T('room.nextShort')))
            : h('button', { type: 'button', 'data-key': 'p-again', onclick: () => askRestart('practice', practiceAgain, { here: true }) }, T('practice.restart'))))));
}

function practiceWriting(item) {
  const open = ui.state.revealed[item.id];
  const show = () => { update(reveal(ui.state, item)); focusAnswer(); };
  return h('div', { class: 'practice-w' },
    writingQuestion(item),
    writingAnswer(item, { locked: open }),
    open ? h('div', { class: 'feedback' },
      item.number <= 52
        ? item.blanks.map((blank, i) => h('div', i ? {} : ANSWER_SPOT, h('p', {}, h('span', { class: 'mark', lang: 'ko' }, blank.mark), ' ', h('span', { class: 'tag ink' }, T('writing.model')), ' ', h('span', { lang: 'ko' }, blank.model)), h('p', { class: 'fine', lang: 'ko' }, blank.accept)))
        : [h('h3', ANSWER_SPOT, T('writing.model')), h('p', { class: 'essay', lang: 'ko' }, item.model),
          h('h3', {}, T('writing.rubric')), h('ul', { class: 'rubric' }, item.rubric.map(area => h('li', {}, h('b', {}, T(`self.area.${area.area}`)), h('span', { lang: 'ko' }, area.levels[0]))))],
      h('h3', {}, T('result.explain')), h('p', { lang: ui.lang }, explanationOf(item)))
      : h('div', { class: 'row-do' },
        h('button', { type: 'button', class: 'go', 'data-key': `w-done-${item.number}`, onclick: show }, T('writing.done')),
        h('button', { type: 'button', class: 'plain', 'data-key': `w-peek-${item.number}`, onclick: () => { me?.did({ act: 'help' }); show(); } }, T('writing.peek'))));
}

// ── 앱 안 모드(?embed=level): 부모(SYNK LEVEL 앱의 월드 틀)와의 말 ──
// 모듈이 뜨자마자 hello를 보내고 시험지를 받기 시작한다. init을 받은 뒤에야 저장소를 열고 열쇠 머리로 기록장과 자리를 짓는다.
// init과 시험지가 모두 되면 ready, 시험지를 못 받으면 paperFailed. 그 사이와 start 전의 틀 안은 빈 준비 화면이다.
function bootEmbed() {
  embed.link = createLink(window, { onInit: embedInit, onMessage: embedMessage });
  send('hello', { stateV: FULL_MOCK_STATE_V });
  void loadPaper();
  // 시계가 도는 동안 20초마다 적는다(틀이 갑자기 떨어져도 잃는 답과 시간이 20초를 넘지 않게).
  embed.tick = window.setInterval(() => {
    if (embedWrites() && ui.view === 'exam' && !ui.paused && !document.hidden && ui.state?.stage === 'section') saveNow();
  }, 20000);
}
function embedInit({ head, lang }) {
  embed.head = head;
  ui.lang = LANGS.includes(lang) ? lang : 'ko';
  const names = headNames(head);
  store = openStore(names.record(EMBED_EXAM, 'real'));
  storage = store || refusing;
  book = recordBook(storage, names);
  seat = makeSeat(names);
  render();
  embedReady();
}
async function loadPaper() {
  embed.paper = 'loading';
  try {
    const form = await loadForm(EMBED_EXAM);
    Object.assign(ui, { form, plan: broadcastPlan(form) });
    embed.paper = 'ready';
  } catch { embed.paper = 'failed'; }
  embedReady();
}
function embedReady() {
  if (!embed.head || embed.stopped || embed.paper === 'loading') return;
  if (embed.paper === 'failed') { send('paperFailed'); return; }
  send('ready', { paper: paperOf(ui.form), copy: copyBrief(book.raw(EMBED_EXAM, 'real')) });
}
function embedMessage(data) {
  if (embed.stopped) return;
  if (data.type === 'retryPaper') { if (embed.paper === 'failed') void loadPaper(); else embedReady(); return; }
  if (data.type === 'start') { void embedStart(data); return; }
  if (data.type === 'save') { embedSave(); return; }
  if (data.type === 'sealed') { embedSealed(data.run); return; }
  if (data.type === 'discard') { embedDiscard(data.run); return; }
  if (data.type === 'stop') embedStop();
}

// start: copy(이 기기 사본을 잇는다) · new(옛 사본을 버리고 새 회를 적는다) · view(받은 결과만 보인다, 사본은 읽지도 쓰지도 않는다).
// 늦게 온 start가 이긴다(seq). 자리를 받는 동안 다른 start가 오면 앞의 것은 그만둔다.
async function embedStart(data) {
  if (!ui.form || !START_HOW.includes(data.how)) return;
  const seq = (embed.seq += 1);
  if (ui.state && embedWrites() && !ui.paused) { holdEverything(); saveNow(); } // 열려 있던 회의 마지막 답부터 적는다
  resetRoom();
  Object.assign(embed, {
    how: data.how, run: data.how === 'view' ? null : data.run, view: null, only: null, sealed: false, gone: false, due: null,
    prev: isRow(data.prev) ? data.prev : null, canNew: data.canNew === true, hasRun: data.hasRun === true, areas: nextAreas(data.areas),
  });
  ui.state = null;
  ui.view = 'wait';
  window.scrollTo({ top: 0 });
  if (data.how === 'view') { seat.leave(); openView(data.view); return; }
  if (!isRun(data.run)) { embed.how = null; render(); return; }
  render();
  const mine = await seat.take(EMBED_EXAM);
  if (seq !== embed.seq || embed.stopped) return;
  if (!mine) { ui.paused = true; render(); return; } // 같은 기기의 다른 창이 이 회를 풀고 있다
  if (data.how === 'new') openNew(data.run, isRun(data.replace) ? data.replace : null); else openCopy(data.run);
}
// 이 창이 들고 있던 회를 내려놓고 빈 준비 화면으로.
function dropRun() {
  silence();
  embed.how = null;
  seat.leave();
  ui.state = null;
  ui.view = 'wait';
  render();
}
function openNew(run, replace) {
  const old = readRunCopy(book.raw(EMBED_EXAM, 'real'));
  if (old?.unsupported) { dropRun(); send('unsupported', { stateV: old.v }); return; } // 이 앱보다 새 판이 적은 사본은 지우지 않는다
  // 부모가 정할 때 본 사본의 회(replace)가 아니면 그사이 다른 창이 다른 회를 적은 것이다. 그 회를 지우지 않고 알리면 부모가 다시 정한다.
  if (old && old.run !== replace) { dropRun(); send('changed', { run: old.run }); return; }
  try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* 청할 수 없는 브라우저 */ }
  book.remove(EMBED_EXAM, 'real');
  const state = freshRun(ui.form, run, TAB);
  if (book.save(state, performance.now()) !== 'saved' || !book.kept(EMBED_EXAM, 'real')) { dropRun(); send('storageFailed', { run }); return; }
  ui.state = state;
  ui.view = 'exam';
  render();
}
function openCopy(run) {
  const plan = planCopy(book.raw(EMBED_EXAM, 'real'), ui.form, run, Date.now());
  if (plan.act === 'unsupported') { dropRun(); send('unsupported', { stateV: plan.v }); return; }
  if (plan.act === 'mismatch') { dropRun(); send('mismatch', { run: plan.run }); return; }
  if (plan.act === 'none') {
    dropRun(); embed.gone = true; render();
    // 사본이 그사이 다른 회로 바뀌었으면(다른 창이 새 회를 열었다) 부모가 그 회로 다시 정하게 알린다.
    const now = readRunCopy(book.raw(EMBED_EXAM, 'real'));
    if (now && !now.unsupported && now.run !== run) send('changed', { run: now.run });
    return;
  }
  if (plan.act === 'open') {
    ui.state = { ...plan.state, tabId: TAB };
    ui.view = 'exam';
    if (saveNow()) goOn();
    return;
  }
  // 결과 단계: 결과를 보이고 적어 둔 맞은 수로 done을 다시 보낸다. 시험지가 고쳐졌으면 맞은 수만 보인다.
  if (plan.full) {
    ui.state = { ...plan.state, tabId: TAB };
    ui.view = 'exam';
    if (plan.fixed) saveNow();
  } else {
    embed.only = { row: plan.row };
    ui.view = 'only';
  }
  render();
  send('done', { run: plan.row.run, row: plan.row, state: wireState(plan.full ? ui.state : plan.state) });
}
function openView(view) {
  if (!isObject(view) || !isRow(view.row) || !isObject(view.state)) { embed.how = null; render(); return; }
  embed.view = view;
  const found = view.row.formHash === ui.form.formHash ? restore(JSON.stringify(view.state), ui.form).state : null;
  if (found?.stage === 'result' && found.mode === 'real') {
    ui.state = { ...found, run: view.row.run, tabId: TAB };
    ui.view = 'exam';
  } else {
    embed.only = { row: view.row };
    ui.view = 'only';
  }
  render();
}
// 다른 창에 자리를 내준 뒤 「이 창에서 계속하기」: 그 회를 기기 사본에서 다시 연다(그사이 다른 창이 적은 답부터).
async function takeBack() {
  if (!embed.run || embed.how === 'view') return;
  await embedStart({ how: 'copy', run: embed.run, prev: embed.prev, canNew: embed.canNew, hasRun: embed.hasRun, areas: embed.areas });
}

// 부모에게 보내는 결과 상태: 적는 글 그대로(시계는 멈춘 값). 이 창의 이름(tabId)만 뺀다.
const wireState = state => {
  const value = JSON.parse(serialize(state, performance.now()));
  delete value.tabId;
  return value;
};
// 상태가 바뀔 때: 결과에 들어서면 맞은 수와 끝낸 때를, 쓰기 스스로 매기기를 바꾸면 쓰기 점수를 함께 적고 보낼 말을 정해 둔다(embedTell이 보낸다).
function embedNext(prev, next) {
  if (!next || next.mode !== 'real' || !embed.how || embed.stopped) return next;
  if (next.stage === 'result' && prev?.stage !== 'result' && embed.how !== 'view') {
    embed.due = 'done';
    return withResult(ui.form, next, Date.now());
  }
  if (next.stage === 'result' && prev?.stage === 'result' && next.selfScore !== prev.selfScore) {
    embed.due = 'scored';
    return withScore(ui.form, next, Date.now());
  }
  return next;
}
function embedTell() {
  const due = embed.due;
  embed.due = null;
  const s = ui.state;
  if (!due || !s || ui.paused) return;
  const row = rowOf(s, embed.how === 'view' ? embed.view?.row : null);
  if (!row) return;
  if (due === 'done' && !embed.sealed) send('done', { run: row.run, row, state: wireState(s) });
  if (due === 'scored') send('scored', { run: row.run, row, state: { ...wireState(s), run: row.run } });
}
// 영역을 냈거나 시간이 다 됐다: 낸 영역과 까닭, 아직 안 낸 영역의 남은 시간 합(계정에는 쓰지 않는다).
function tellSection(state, id) {
  if (!embedWrites() || ui.paused || !state?.sections?.[id]?.closed) return;
  send('section', { run: state.run, section: id, closedBy: state.sections[id].closedBy, remainingMs: leftMs(state, performance.now()) });
}
// 듣기 방송 중이면 지금 소리의 위치를 방송 칸에 적어 둔다(다시 열면 그 자리부터). 재생이 막혔거나 다른 소리면 움직이지 않는다.
function notePosNow() {
  const s = ui.state, b = s?.broadcast;
  if (!b || b.phase !== 'playing' || s.stage !== 'section' || !track || track.key !== turnOf(b)) return;
  const next = notePos(b, audio.currentTime);
  if (next !== b) ui.state = { ...s, broadcast: next };
}
// save: 소리를 멈추고, 늦춰 둔 입력과 지금 시계로 바로 적은 뒤 saved로 답한다. 부모가 3초 안에 닫지 않으면 소리를 잇는다.
function embedSave() {
  window.clearTimeout(embed.resumeTimer);
  audio.pause();
  stopSpeaking();
  ui.speaking = null;
  // 다른 창에 자리를 내준 창은 적을 것이 없다(그 회는 자리를 받은 창이 적는다).
  const ok = !ui.state || ui.paused || (saveNow() && lastSave !== 'blocked');
  send('saved', { ok });
  embed.resumeTimer = window.setTimeout(() => {
    const s = ui.state;
    if (embed.stopped || document.hidden || !s || ui.paused || ui.view !== 'exam') return;
    if (s.stage === 'section' && currentSection(s) === 'listening' && s.broadcast?.phase === 'playing') playOn();
  }, 3000);
}
// stop: 마지막으로 한 번 적고 시계 · 소리 · 타이머를 모두 멈춘다. 그 뒤로는 적지도 보내지도 않는다.
function embedStop() {
  if (embed.stopped) return;
  if (ui.state && !ui.paused) { holdEverything(); saveNow(); }
  embed.stopped = true;
  silence();
  for (const id of [saveTimer, writeTimer, embed.resumeTimer]) window.clearTimeout(id);
  window.clearInterval(embed.tick);
  seat.leave();
  embed.link?.stop();
}
// sealed: 그 회는 계정에 확인됐다. 결과 단계의 그 회 사본을 지우고, 이 창이 보이는 회면 더는 적지 않는다(결과 화면과 매기기는 남는다).
function embedSealed(run) {
  if (!isRun(run) || !embed.head) return;
  if (embed.how !== 'view' && embed.run === run) {
    embed.sealed = true;
    window.clearTimeout(saveTimer);
    saveTimer = 0;
    seat.leave();
  }
  const copy = readRunCopy(book.raw(EMBED_EXAM, 'real'));
  if (copy && !copy.unsupported && copy.run === run && copy.stage === 'result') book.remove(EMBED_EXAM, 'real');
}
// discard {run}: 이 머리의 풀던 회(결과 전)가 그 회일 때만 지운다. 이 창에 열려 있던 회면 내려놓는다.
// 다른 회면(그사이 다른 창이 다른 회를 적었다) 지우지 않고 알린다.
function embedDiscard(run) {
  if (!embed.head) return;
  const copy = readRunCopy(book.raw(EMBED_EXAM, 'real'));
  if (!copy || copy.unsupported) return;
  if (copy.run !== run) { send('changed', { run: copy.run }); return; }
  if (copy.stage === 'result') return;
  if (embed.how !== 'view' && embed.run === copy.run) { silence(); embed.how = null; seat.leave(); ui.state = null; ui.view = 'wait'; }
  book.remove(EMBED_EXAM, 'real');
  render();
}

// ── 앱 안 모드의 화면 조각 ──
function waitView() {
  if (embed.gone) return h('main', { class: 'center' }, h('div', { class: 'card narrow' }, h('p', { class: 'lead-line' }, T('embed.gone'))));
  return h('main', { class: 'boot', 'aria-busy': 'true' });
}
// 「처음부터 다시」: 새 회를 열 수 있고 이 회에 적은 것이 있을 때만. 한 번 묻고 부모에게 넘긴다.
function restartTop() {
  if (!EMBED || !embed.canNew || !embedWrites() || !hasProgress(ui.state)) return null;
  const go = () => { ui.dialog = null; render(); send('restart', { from: 'top' }); };
  return h('button', { type: 'button', class: 'plain restart-top', 'data-key': 'restart-top', onclick: () => askRestart('real', go, { here: true }) }, T('embed.restart'));
}
// 결과의 맨 아래 단추: 이 기기에 푸는 회가 있으면 「이어 풀기」, 없으면 새 회를 열 수 있을 때만 「다시 풀기」.
function embedRowDo() {
  if (embed.hasRun) return h('div', { class: 'row-do' }, h('button', { type: 'button', class: 'second', 'data-key': 'resume', onclick: () => send('resume') }, T('embed.resume')));
  if (embed.canNew) return h('div', { class: 'row-do' }, h('button', { type: 'button', class: 'second', 'data-key': 'again', onclick: () => send('restart', { from: 'result' }) }, T('result.again')));
  return null;
}
// 지금 보이는 회의 줄(가장 약한 영역을 고르는 데 쓴다).
function rowNow() {
  const s = ui.state;
  const row = rowOf(s, embed.how === 'view' ? embed.view?.row : null);
  if (row) return row;
  const counts = areaCounts(ui.form, s);
  return { listening: counts.listening, reading: counts.reading, writing: s.writingScore ?? null };
}
// 영역 점수 아래 한 줄: 맞은 수와 지난 회의 맞은 수(지난 회 줄이 있고 그 영역을 매겼을 때).
function correctLine(id, { correct, total }) {
  const before = embed.prev?.[id];
  return h('span', { class: 'spent' }, numsIn('embed.correct', { n: correct, total }), before ? [', ', numsIn('embed.prev', { n: before.correct })] : null);
}
// 결과의 다음 단추: 가장 약한 영역으로 잇는다(늘 보인다). 듣기와 읽기는 학교 화면의 4급 문제, 쓰기는 앱의 쓰기 연습.
// 가장 낮은 비율을 둘 이상이 함께 가지면 「가장 약하다」고 말하지 않고 점수가 같다고만 말한 뒤 정한 차례(읽기, 듣기, 쓰기)의 영역으로 잇는다.
// 앱이 그 영역을 지금 열 수 없으면(공개본에서 쓰기 연습이 준비 중) 곧 열린다고 알리고, 열 수 있는 영역 가운데 약한 쪽으로 잇는다.
function nextView(row) {
  const { area, ties, go } = nextStep(row, embed.areas);
  const lead = go === area ? T(`embed.nextLead.${go}`) : `${T('embed.soon', { name: T(`section.${area}`) })} ${T(`embed.nextLead.${go}`)}`;
  return h('div', { class: 'next-up' },
    h('p', { class: 'next-title' }, ties === 1 ? T('embed.weakest', { name: T(`section.${area}`) }) : ties >= 2 ? T(`embed.tied.${ties}`) : T('embed.startWith', { name: T(`section.${area}`) })),
    go ? h('p', { class: 'next-lead' }, lead) : null,
    go ? h('button', { type: 'button', class: 'second next-go', 'data-key': 'next-area', onclick: () => send('next', { section: go }) }, T(`embed.nextGo.${go}`)) : null);
}
// 맞은 수만 보이는 결과: 시험지가 고쳐져 문항별 풀이와 쓰기 매기기를 그릴 수 없을 때(기기 사본이나 계정의 지난 결과).
function onlyView() {
  const row = embed.only.row;
  return h('div', { class: 'shell' },
    h('main', { class: 'result' },
      h('section', { class: 'result-head' }, h('div', { class: 'wrap' },
        h('div', { class: 'head-main' },
          h('h1', { class: 'title' }, T('result.title')),
          h('p', { class: 'lead-line' }, T('embed.countsOnly')),
          h('div', { class: 'scores' },
            ['listening', 'reading'].map(id => {
              const c = row[id];
              if (!c) return h('div', { class: 'score skipped' }, h('span', { class: 'lab' }, sectionName(EMBED_EXAM, id)), h('b', {}, '–'));
              const before = embed.prev?.[id];
              return h('div', { class: 'score' }, h('span', { class: 'lab' }, sectionName(EMBED_EXAM, id)),
                h('b', {}, num(c.correct, 'big'), h('span', { class: 'of' }, `/ ${c.total}`)),
                before ? h('span', { class: 'spent' }, numsIn('embed.prev', { n: before.correct })) : null);
            })),
          nextView(row)))),
      h('div', { class: 'wrap' }, embedRowDo())));
}

// ── 시작 ──
if (EMBED) bootEmbed(); else suggest();
render();
inviteSoon();
