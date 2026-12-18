// 미리 서울 — 새 한글 주의 앱 본체 (2026-12-15)
//
// 꺼진 간판을 낱자부터 풀어 읽으면 불이 들어온다. 검정 판 = 아직 못 읽은 자리, 흰 판 = 읽어 낸 자리.
//   - 하루는 자료다(week-days.mjs). 걸음 하나가 함수 하나이고, 글자는 그림이 아니라 여기서 그린다(ink.mjs).
//   - 진도와 설정은 lib/course.mjs의 저장 칸(이 앱을 비운 차례마다 하나), 배운 것의 기록은 lib/record.mjs를 거쳐 새 엔진이 맡는다.
//     판을 여닫는 때, 진도 칸을 고르는 대조, 비우기는 기록 약속 개정안 5-4, 5-6을 따른다(docs/디자인/몽글앱_1년설계_20261207/기록약속_개정안_20261209.md).
//   - 옛 첫 주(index.html, app.mjs)와 저장 칸이 달라 나란히 열린다.
import { handEl, loadFelt } from './glyphs.mjs';
import { ink, liveWord, loadAllPaths, loadPaths, tile, widthOf } from './ink.mjs';
import { createSound } from './sound.mjs';
import { keyboard, liftOf } from './keys.mjs';
import { isSyllable, join, split, strokesOf, typedAt, unshift } from './lib/compose.mjs';
import * as C from './lib/course.mjs';
import { COACH_OPTIONS, accountOptions, accountTransport, createRecord, guestOptions, itemOf, revised } from './lib/record.mjs';
import * as A from './lib/account.mjs';
import { ACCOUNT_COPY } from './account-copy.mjs';
import { maxAsks } from './lib/bank.mjs';
import { cardOf, searchNames } from './lib/names.mjs';
import { chromeIntentOf, inAppNoticeDue, isAndroid } from './lib/inapp.mjs';
import { sendFirstDayOne, sendLater } from './lib/core-action.mjs';
import { keepLoadLog, readyOffline, startOffline, warmUrls } from './lib/offline.mjs';
import { pickTutorLine } from './lib/tutor-pick.mjs';
import { COPY, OWN } from './week-copy.mjs';
import { STREET_COPY } from './street-copy.mjs';
import { ART, BUILT, DAYS, FRIENDS, NEXT_STREET, PICS, SOUND, STOPS, TOPIK_BASIC, WEEK, WORDS, assetsUpTo, atlasUnits, knownBefore, letterOf, meaningOf, nearSounds, orderOf, partsOf, planOf, signOf, signsOf, soundOf, stepsOf, streetOf, unitOf, wordsOf, wordsUpTo } from './week-days.mjs';
import { moreSteps } from './week-steps.mjs';
import { streetSteps } from './street-steps.mjs';

const app = document.querySelector('#app');
const el = document.querySelector('#phone');
const sound = createSound();
const { store: storage, durable } = safeStorage();
// 탭 사이의 자물쇠(Web Locks). 없는 브라우저는 비우지 않고 바닥도 쓰지 않는다(개정안 5-6)
const locks = typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function' ? navigator.locks : null;
const now = () => Date.now();
// 이 탭이 읽은 진도의 차례(개정안 5-6의 state.turn). 처음에는 바닥의 칸으로 첫 화면을 그린다
let atTurn = C.readFloor(storage);
let state = C.load(storage, atTurn);
// 이 탭의 손님 책 이름과, 고르는 칸을 합칠 바탕(이 탭이 마지막으로 저장하거나 읽은 문서). 책 이름은 열 때 자물쇠 안에서 정한다(계정 잇기 설계 D5)
let book = state.book;
let base = state;
// 이은 계정(D3). 있으면 진도는 그 계정 칸(atTurn은 그 계정의 이 앱 세대)에, 사건은 계정 코치에 쌓인다.
// link는 계정 서버를 부르는 손잡이, up은 계정 칸 올리기, acctGen은 지금 계정 코치를 만든 세대다
let acct = null, link = null, up = null, acctGen = null;
// 계정을 잇기 전 안내(동의, learningSync 꺼짐)가 떠 있는 동안의 사람과 손잡이 { who, handle, run } — 다른 탭의 로그아웃을 받으면 함께 정리한다(GPT 화면 GB4)
let noting = null;
const tabStore = safeTab();
const env = { local: storage, tab: tabStore, locks, now: () => Date.now(), uuid: () => crypto.randomUUID(), kit: loadKit };
const ns = () => acct?.id ?? null;
let dim = { H: 844, bleed: 0, st: 0, sb: 0, desk: false, pw: 390, k: 1 };
const quiet = createRecord(); // 기록하지 않고 걷는 판을 여는 기록 다리
let record = quiet;
let coach = null; // 준비가 끝난 코치(ready 뒤). 이 개정을 모르는 옛 엔진이면 기록하지 않는다
let coaching = null; // 엔진을 여는 중인 약속. 걷기와 비우기가 10초까지 기다린다
// 다른 앱 안의 브라우저로 열렸으면 첫 화면 아래에 한 번 알린다. 알린 것으로 적되, 이번에 연 동안은 첫 화면에 계속 둔다
let inapp = null;
let set = null;
let startedAt = 0; // 첫 간판을 읽기 시작한 때
let run = 0; // 지금 걷는 길의 번호. 나가면 올라가고, 앞 길의 남은 일은 버려진다
const timers = new Set();

const MIN_HEIGHT = 744;
const COLOR = { off: '#46506F', coral: '#F2674F', cream: '#F4EAD8', butter: '#F9CB4A', brown: '#2A1F19', pale: '#CDBB9E' };
// 길 화면에서 아직 안 간 간판의 글자. 간판 바탕색을 밝힌 색이라 꺼진 글자로 보이되 읽힌다(반투명은 글자 모양을 다듬을 때 지워져 쓰지 않는다)
const UNREAD = { sign1: '#5A679A', sign2: '#4F9A72', sign3: '#B4506A', sign4: '#A07358', sign5: '#7C726E', sign6: '#4FADA9', sign7: '#6478B4' };
const lift = (hex, k = .32) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + 255 * k).toString(16).padStart(2, '0')).join('')}`;
const unreadOf = (day) => UNREAD[`sign${day}`] ?? lift(PICS[`sign${day}`]?.off ?? COLOR.off);
const offOf = (pic) => PICS[pic].off ?? COLOR.off;
const ICON = {
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  ear: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5H4z" fill="currentColor"/><path d="M15.4 9a4.2 4.2 0 010 6M18 6.4a8 8 0 010 11.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor"/><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5L8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5L16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  set: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h16M4 16h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M9 4.8v6.4M15 12.8v6.4" stroke="currentColor" stroke-width="3.6" stroke-linecap="round"/></svg>',
};

/* ── 작은 도구 ── */
function safeStorage() {
  try { const s = window.localStorage; s.getItem('x'); return { store: s, durable: true }; } catch {
    const m = new Map(); // 저장이 막힌 브라우저에서는 이번에 연 동안만 기억한다. 이때는 비우지 않는다(개정안 5-6)
    return { store: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, keys: () => [...m.keys()] }, durable: false };
  }
}
// 이 탭에만 두는 저장소(계정 세션). 막힌 브라우저에서는 이번에 연 동안만 기억한다
function safeTab() {
  try { const s = window.sessionStorage; s.getItem('x'); return s; } catch {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  }
}
// 계정 화면의 입구(/account/dist/mongle.js)를 부른다. 없거나 끊겼으면 null이고 손님으로 쓴다
async function loadKit() {
  if (window.SynkMongleAccount) return window.SynkMongleAccount;
  try { await import('/account/dist/mongle.js'); } catch { return null; }
  return window.SynkMongleAccount ?? null;
}
// 자물쇠를 잡을 때마다 옮기다 만 책을 가리는 데 쓰는 엔진 책 읽기(D5). 계정 코치는 손님 저장소를 옆으로 열어 읽는다. 코치가 서지 않았거나 이 개정을
// 모르면 읽지 못한다 — 그때 「옮기는 중」 칸이 있는 손님 책에는 쓰지 않는다
const canMove = (c) => { try { return c?.capabilities?.()?.appMove === true; } catch { return false; } };
const settleWith = () => ({ books: coach && canMove(coach) ? () => coach.books() : null, uuid: env.uuid });
// 진도는 이 탭의 차례 칸에, 탭 사이의 자물쇠 안에서 바닥을 다시 본 뒤 쓴다. 바닥이 앞서 있으면 쓰지 않고 대조로 다시 선다(개정안 5-6).
// owed를 주면 그 판의 갚을 마침을 같은 자물쇠 안에서 먼저 적는다(5-1). 걸음을 마친 뒤 판을 닫는 곳은 이 약속을 기다린다(5-4)
const save = (owed = null) => {
  const turn = atTurn, s = state;
  // 저장할 진도를 알린다. 사람 대신 걸어 보는 시험(걷기.cjs)이 이것으로 지금 걸음을 읽는다 — 저장 자체는 자물쇠를 기다려 늦게 닿는다.
  // 시험이 읽는 Day의 걸음과 마침만 싣는다(이름 같은 손님 정보는 싣지 않는다)
  document.dispatchEvent(new CustomEvent('miri:save', { detail: { days: s.days } }));
  // 손님은 이 탭의 책 이름과 칸의 이름을 견줘 낡은 탭을 막고(D5 「낡은 탭」, 아직 이름을 모르는 탭은 견주지 않는다), 계정은 그 계정 칸에 로그인 표시를
  // 다시 본 뒤 쓴다(D3)
  const id = ns(), from = base;
  let told = null;
  return C.persist({ storage, locks }, turn, s, owed, { ns: id, base: from, book: id ? undefined : (book ?? undefined), settle: settleWith(), done: (r) => { told = r; } })
    .then((ok) => { if (ok) saved(told, s, turn, id); else unsaved(told); return ok; }, (e) => { console.warn(e); return false; });
};
// 저장한 뒤: 합친 문서를 새 바탕으로 삼는다. 저장을 기다리는 사이 이 탭이 더 바꾼 것은 그대로 둔다. 계정 칸이면 몇 초 모아 올린다(D6)
function saved(r, s, turn, id) {
  if (!r?.doc || turn !== atTurn || id !== ns()) return;
  state = state === s ? r.doc : C.merge(r.doc, state, s);
  base = r.doc;
  if (id) up?.kick();
}
// 쓰지 못한 까닭마다: 비운 뒤(바닥)는 대조로 다시 서고, 다른 탭이 이 책을 옮겼으면 새 책으로 가고, 옮기는 중이면 그 걸음을 버리고 알리며,
// 다른 탭이 로그아웃했으면 손님으로 돌아간다
let movingTold = 0;
function unsaved(r) {
  if (r?.why === 'stale') { setTimeout(() => movedAway(), 0); return; }
  if (r?.why === 'moving') { if (Date.now() - movingTold > 8000) { movingTold = Date.now(); toast(ta().movingElsewhere); } return; }
  if (r?.why === 'signed-out') { setTimeout(() => leaveAccount(), 0); return; }
  reconcile();
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl = (s) => esc(s).replace(/\n/g, '<br>');
const lang = () => state.prefs.language ?? (/^mn\b/i.test(navigator.language || '') ? 'mn' : 'en');
const t = () => COPY[lang()];
const t2 = () => STREET_COPY[lang()];
const ta = () => ACCOUNT_COPY[lang()];
const mean = (w) => meaningOf(w, lang());
const own = (u) => OWN[lang()][u] ?? [u, ''];
const img = (k) => `assets/img/${k}.webp`;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const calm = () => state.prefs.reduceMotion === 'on' || still.matches;
// 화면을 떠난 뒤에 끝난 소리는 앞 화면의 남은 일을 깨우지 않는다. 지운 타이머처럼 그 자리에 멈춰 둔다
const play = (k) => { const mine = run; return sound.play(k).then((r) => (mine === run ? r : new Promise(() => {}))); };
const speak = async (text) => { let r = true; for (const part of text.split(' ').map((w) => [...w].filter(isSyllable).join('')).filter(Boolean)) { r = await play(part); if (r === null) break; } return r; };
const later = (f, ms) => { const id = setTimeout(() => { timers.delete(id); f(); }, ms); timers.add(id); return id; };
const sleep = (ms) => new Promise((r) => later(r, calm() ? Math.min(ms, 120) : ms));
const $ = (q, r = el) => r.querySelector(q);
// 다음 Day까지 걸음이 쓰는 소리와 그림(아침 길은 지난 Day의 문항을 다른 장면에서 다시 꺼낸다). 연결이 끊겨도 나오게 워커에 넣어 둔다
const aheadUrls = (day) => assetsUpTo(day, lang());
// 다른 탭이 먼저 보이고 저장한 것도 본 것으로 친다(두 탭에서 같은 Day를 마쳐도 한 번만 보인다)
const firstTime = (tag) => {
  let seen = state.shown.includes(tag);
  if (!seen) { try { seen = C.load(storage, atTurn, ns()).shown.includes(tag); } catch { seen = false; } }
  state = C.markShown(state, tag); if (!seen) save();
  return !seen;
};
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

/* ── 화면 크기: 너비 390을 기준으로 그리고 통째로 맞춘다 ──
   휴대폰과 세운 태블릿: 사진이 위, 판이 아래. 넓은 화면: 사진이 왼쪽 칸을 다 채우고 판은 오른쪽 칸에 선다
   dim.pw는 사진 칸의 너비, dim.k는 사진 속 판과 글자를 휴대폰보다 몇 배로 키우는지 */
const PANEL = 480;
let typing = false; // 글자판이 올라와 창이 줄어든 동안에는 크기를 다시 재지 않는다
function layout() {
  if (typing) return;
  const vw = window.innerWidth, vh = window.innerHeight, cs = getComputedStyle(app), desk = vw >= 900 && vw > vh;
  let s, H;
  if (desk) { s = Math.max(.7, Math.min(1.25, vh / 844)); H = vh / s; } else { s = vw / 390; H = vh / s; if (H < MIN_HEIGHT) { H = MIN_HEIGHT; s = vh / H; } }
  const bleed = desk ? (PANEL - 390) / 2 : Math.max(0, (vw / s - 390) / 2), pw = desk ? vw / s - PANEL : 390 + bleed * 2;
  dim = { H, bleed, desk, pw, k: desk ? Math.max(1, Math.min(2, (pw / 390) * .82, H / 528)) : 1, st: desk ? 18 : (parseFloat(cs.paddingTop) || 0) / s, sb: desk ? 30 : (parseFloat(cs.paddingBottom) || 0) / s };
  app.classList.toggle('desk', desk);
  el.style.height = `${H}px`;
  el.style.left = desk ? `${vw - (PANEL * s) / 2}px` : '';
  el.style.transform = `scale(${s})`;
  for (const [k, v] of [['--bleed', dim.bleed], ['--st', dim.st], ['--sb', dim.sb], ['--pw', dim.pw]]) el.style.setProperty(k, `${v.toFixed(2)}px`);
  if (shot.cam) aim(true);
}

/* ── 사진 무대 ── */
const shot = { cam: null, name: null, opt: null, base: 0, board: null, word: null };
const tone = (day) => {
  el.classList.toggle('day', day);
  document.querySelector('meta[name=theme-color]').content = day ? '#ffffff' : '#0b0b0b';
};
// 판이 놓일 자리에서 거꾸로 사진의 크기와 자리를 정한다. 사진은 늘 보이는 네모를 다 덮는다
//   넓은 화면에서는 판을 사진 칸의 가운데보다 조금 위에 둔다. yd로 높이를 따로 정할 수 있고, all이면 사진 전체가 보이게 줄인다
//   fit이면 휴대폰에서도 사진 전체가 보이게 줄인다(남는 자리는 같은 그림을 흐리게 깐다). 간판 일곱이 한 화면에 다 보여야 하는 마지막 연출이 쓴다
function aimOf(name, { bw = 330, yc = 190, sh = 356, yd = null, all = false, fit = false, hud = false, hudAll = false, keep = null } = {}) {
  const P = PICS[name], [l, top, w, h] = P.box, ratio = P.size[1] / P.size[0], wide = dim.pw, ph = dim.desk ? dim.H : dim.H - sh + 40;
  if ((dim.desk && all) || fit) { const W = Math.min(wide, ph / ratio); return { W, Hp: W * ratio, x: (wide - W) / 2, y: (ph - W * ratio) / 2, ph }; }
  let W = Math.max((bw * dim.k) / (w / 100), wide);
  if (W * ratio < ph) W = ph / ratio;
  const Hp = W * ratio, mid = dim.desk ? yd ?? dim.H * .43 : yc + dim.st;
  const x = Math.max(wide - W, Math.min(0, wide / 2 - ((l + w / 2) / 100) * W));
  // see: 넓은 화면에서 간판만이 아니라 함께 보여야 하는 위아래 범위(%). 액자는 그림과 이름표가 같이 보여야 한다
  const at = dim.desk && P.see ? ph / 2 - ((P.see[0] + P.see[1]) / 200) * Hp : mid - ((top + h / 2) / 100) * Hp;
  let y = Math.max(ph - Hp, Math.min(0, at));
  // hud: 휴대폰 길 화면에서 오른쪽 위 설정 단추 밑에 간판이 깔리지 않게, 겹치는 만큼 사진을 내린다. 크기를 다시 잴 때마다 새로 잰다
  // 사진 윗변이 화면 위로 내려오면 검은 띠가 생긴다(위쪽 안전 영역이 있는 홈 화면 앱). 그 앞에서 멈추고, 남는 겹침은 단추가 덮는다
  // keep(오늘 간판)이 아래 판에 가려지기 전에서도 멈춘다. 낮은 화면에서는 오늘 간판이 보이는 쪽이 먼저다
  const room = keep ? ph - 46 - ((keep[1] + keep[3]) / 100) * Hp : 0;
  if (hud && !dim.desk) for (let i = 0; i < 3 && y < 0; i += 1) { const more = underHud({ x, y, W, Hp }, hud, hudAll); if (more <= 0) break; const next = Math.min(0, y + more, Math.max(y, room)); if (next <= y) break; y = next; }
  return { W, Hp, x, y, ph };
}
function aim(cut = false) {
  const { cam, name, opt } = shot;
  const a = aimOf(name, opt);
  el.style.setProperty('--ph', `${a.ph}px`); el.style.setProperty('--sh', `${opt.sh ?? 356}px`);
  cam.classList.toggle('cut', cut);
  cam.style.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px) scale(${(a.W / shot.base).toFixed(4)})`;
  if (cut) { cam.getBoundingClientRect(); cam.classList.remove('cut'); }
}
// 사진을 놓는다. 같은 사진이면 카메라만 옮기고, 다른 사진이면 새 사진이 위로 떠오른다. cut이면 떠오르지 않고 바로 바뀐다
function scene(name, opt = {}) {
  const same = shot.name === name && !opt.fresh;
  shot.opt = { ...opt };
  // 넓은 화면에서 그림 전체를 보이느라 남는 양옆은 같은 그림을 흐리게 깔아 채운다(fit은 휴대폰의 위아래도)
  const stage = $('#stage');
  stage.classList.toggle('fill', Boolean(opt.all || opt.fit));
  stage.classList.toggle('fit', Boolean(opt.fit));
  if (opt.all || opt.fit) stage.style.setProperty('--fill', `url("${new URL(img(PICS[name].src), location.href).href}")`);
  if (!same) {
    const P = PICS[name], old = shot.cam, a = aimOf(name, opt);
    const cam = document.createElement('div');
    cam.className = 'cam cut';
    cam.innerHTML = `<img src="${img(P.src)}" alt=""><div class="board" role="button" tabindex="0"></div>`;
    Object.assign(cam.style, { width: `${a.W}px`, height: `${a.Hp}px` });
    const [l, top, w, h] = P.box;
    Object.assign($('.board', cam).style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
    // 사진을 못 받으면 한 번 더 부르고, 그래도 없으면 글자가 읽히는 빈 판만 남긴다
    const pic = $('img', cam);
    pic.onerror = () => { if (pic.dataset.again) { pic.remove(); cam.classList.add('blank', P.tone); } else { pic.dataset.again = '1'; pic.src = `${img(P.src)}?again`; } };
    $('#stage').appendChild(cam);
    Object.assign(shot, { cam, name, base: a.W, board: $('.board', cam), word: null });
    aim(true);
    if (old) {
      if (opt.cut) old.remove();
      else if (opt.slide && !calm()) {
        cam.animate([{ translate: `${dim.pw}px 0` }, { translate: '0 0' }], { duration: 300, easing: 'cubic-bezier(.3,.8,.3,1)' });
        old.animate([{ translate: '0 0' }, { translate: `${-dim.pw}px 0` }], { duration: 300, easing: 'cubic-bezier(.3,.8,.3,1)', fill: 'forwards' });
        setTimeout(() => old.remove(), 320);
      } else { cam.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, easing: 'ease-out' }); setTimeout(() => old.remove(), 380); }
    }
  } else aim();
  shot.cam.classList.toggle('dim', opt.dim !== false);
  $('.photo').classList.toggle('low', !!opt.low); // 아래쪽에 친구가 서 있는 그림은 검은 그늘을 낮게 깐다
  if (same) { shot.cam.querySelectorAll('.bubble, .from').forEach((x) => x.remove()); shot.board.style.justifyItems = ''; }
  const b = shot.board; b.onclick = null; b.setAttribute('aria-label', t().listen); // 낱말을 세우면 그 낱말이 이름이 된다
  b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.onclick?.(); } };
  return b;
}
// 그림마다 판이 설 자리. 글자가 넓거나 높은 판은 자료에 따로 적어 둔다
const optOf = (pic, sh) => ({ bw: PICS[pic].bw ?? 332, yc: PICS[pic].yc ?? 190, sh });
const fitPx = (text, name, opt, { max = 120, fill = .84, tall = .86 } = {}) => {
  const a = aimOf(name, opt), [, , w, h] = PICS[name].box;
  return Math.min(max * dim.k, ((a.W * w) / 100) * fill / (widthOf(text, 1000) / 1000), ((a.Hp * h) / 100) * tall);
};
// 판에 낱말을 세운다
function put(text, { px, color, light } = {}) {
  const P = PICS[shot.name];
  const w = liveWord(text, px ?? fitPx(text, shot.name, shot.opt), { color, shadow: light ?? (P.tone === 'dark' ? 'dark' : 'light') });
  shot.board.replaceChildren(w.el);
  shot.board.setAttribute('aria-label', text);
  shot.word = w;
  return w;
}
const inkOn = (name = shot.name) => (PICS[name].tone === 'dark' ? COLOR.cream : COLOR.brown);
const litOn = (name = shot.name) => (PICS[name].tone === 'dark' ? COLOR.butter : COLOR.brown);
const coralOn = () => COLOR.coral;
// 읽어 낸 순간: 글자에 하나씩 불이 들어오고 사진이 밝아진다. 그날의 큰 매듭에서만 아래 판이 흰색이 된다
async function light(w, { white = false } = {}) {
  play('achieve');
  const gap = calm() ? 0 : 90;
  let d = 0;
  w.count.forEach((n, i) => { for (let p = 0; p < n; p += 1) { later(() => w.set(i, p, litOn(), { pop: true }), d); d += gap; } });
  if (PICS[shot.name].tone === 'dark') w.el.classList.add('lit');
  shot.cam.classList.remove('dim');
  await sleep(d + 160);
  // 판이 흰색으로 바뀌는 사이에 앞 글이 검게 비치지 않게 먼저 걷는다
  if (white) { $('#sheet .in')?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: calm() ? 1 : 140, fill: 'forwards' }); await sleep(120); tone(true); }
}
// 알아낸 뜻만 그 자리에서 보여 주고 저절로 넘어간다. 먼저 눌러도 된다
const flash = (big, small, hear) => until((ok) => {
  const n = sheet(`<p class="say" style="font-size:40px;margin-top:8px">${nl(big)}</p>${small ? `<p class="body soft" style="font-size:18px">${esc(small)}</p>` : ''}`);
  fitLines($('.say', n), 30);
  n.onclick = ok; shot.board.onclick = hear ?? null;
  later(ok, 1450 + ([...big].length + [...(small ?? '')].length) * 24);
});
// 보기 네 칸. 긴 보기가 하나라도 있으면 넷을 같이 줄여 칸 가장자리에 여백을 남긴다
const fourOf = (list, label) => {
  const texts = list.map(label);
  return `<div class="four push${texts.some((x) => [...x].length > 12) ? ' long' : ''}">${list.map((w, i) => `<button data-w="${w}">${texts[i] ? `<span lang="${lang()}">${esc(texts[i])}</span>` : ''}</button>`).join('')}</div>`;
};
// 읽고 난 뒤의 판: 낮게 깔고 사진을 넓힌다
const DONE_SH = 252;
function reveal({ big, small, wide = true, sh = DONE_SH, size = 44, rest = null }, hear) {
  return until((ok) => {
    if (wide) { shot.opt = { ...shot.opt, bw: Math.min(shot.opt.bw, WIDE[shot.name] ?? shot.opt.bw), yc: shot.opt.yc + 14, sh }; aim(); } else { shot.opt = { ...shot.opt, sh }; aim(); }
    const n = sheet(`<p class="say" style="font-size:${size}px">${esc(big)}</p>${small ? `<p class="body" style="font-size:19px;margin-top:8px">${esc(small).replace(/\*(.+?)\*/, '<b>$1</b>')}</p>` : ''}${goButton(esc(rest ? t().keepOn : t().next), 'data-go', 'push')}${rest ? `<button class="txt" data-rest>${esc(t().rest)}</button>` : ''}`);
    $('[data-go]', n).onclick = ok;
    if (rest) $('[data-rest]', n).onclick = rest;
    if (hear) shot.board.onclick = hear;
  });
}
const WIDE = { sign1: 306, sign2: 300, sign3: 300, sign4: 300, sign5: 300, sign6: 300, sign7: 300, board: 346, tag: 196, mango: 284, shop: 320 };

/* ── 아래 판 ── */
// 친구의 일이 걸린 안내에는 그 친구의 얼굴을 앞에 둔다
const told = (text, who, size = 27) => `<div class="told">${who ? `<img class="face" src="${img(`f-${who}`)}" alt="">` : ''}<p class="say" style="font-size:${size}px">${nl(text)}</p></div>`;
const nameOf = (who) => t().friends[who];
// 안내 글은 두 줄 안에 들어오게 글자를 줄인다. 끝까지 줄여도 넘치는 글만 세 줄로 간다
const fitLines = (p, least = 18) => {
  const start = parseFloat(p.style.fontSize) || 24;
  for (const rows of [2, 3]) for (let k = start; k >= least; k -= 1) { p.style.fontSize = `${k}px`; if (p.offsetHeight <= k * 1.16 * rows + 3) return; }
};
function sheet(html, { fade = true, cls = '' } = {}) {
  const n = document.createElement('div');
  n.className = `in${fade ? ' fade' : ''}${cls ? ` ${cls}` : ''}`;
  n.innerHTML = html;
  $('#sheet').replaceChildren(n);
  $('#over').replaceChildren();
  $('#hud').classList.remove('ink');
  $('.photo').inert = false;
  n.querySelectorAll('.row .say, .told .say').forEach((p) => fitLines(p));
  growSheet(n);
  return n;
}
// 글이 길어 판이 넘치거나 단추에 닿으면, 판을 그만큼 키우고 사진을 줄인다. 판은 천천히 커지니 다 커진 높이에서 잰다.
// 그린 뒤에 판 안에 무엇을 더했을 때(링크 복사가 막혀 연 주소 칸)도 부른다
function growSheet(n) {
  if (shot.opt) Object.assign(n.style, { bottom: 'auto', height: `${shot.opt.sh ?? 356}px` });
  const end = n.lastElementChild, go = $('.go.push, .dual.push', n), up = go?.previousElementSibling;
  const tight = up ? Math.max(0, 14 - (go.offsetTop - up.offsetTop - up.offsetHeight)) : 0;
  const over = end ? Math.ceil(Math.max(tight, end.offsetTop + end.offsetHeight + parseFloat(getComputedStyle(n).paddingBottom) - n.clientHeight + tight)) : 0;
  Object.assign(n.style, { bottom: '', height: '' });
  if (over > 0 && shot.opt) { shot.opt = { ...shot.opt, sh: (shot.opt.sh ?? 356) + over }; aim(); }
}
const paper = (html) => {
  tone(true); sheet('');
  const p = document.createElement('div'); p.className = 'page'; p.innerHTML = html;
  // 판이 길어 스크롤되면 글이 머리 줄의 닫기 단추 밑으로 지나간다. 머리 줄 높이만큼 판 색 띠를 판 위에 두어 둘이 겹쳐 보이지 않게 한다(Fable 화면 F1)
  const cap = document.createElement('div'); cap.className = 'pagecap'; cap.setAttribute('aria-hidden', 'true');
  $('#over').replaceChildren(p, cap); $('#hud').classList.add('ink');
  // 판이 열린 동안 사진 속 Day 단추는 눌리지도 초점을 받지도 않는다. 넓은 화면에서 옆에 보여도 계정 물음을 두고 걷기를 시작하지 못한다(GPT 화면 GB8)
  $('.photo').inert = true;
  return p;
};
const hud = (html) => { $('#hud').innerHTML = html; $('#hud [data-x]')?.addEventListener('click', leave); };
const walkHud = (parts, k) => { hud(`<button class="ic" data-x aria-label="${esc(t().close)}">${ICON.x}</button><div class="segs" aria-hidden="true">${parts.map(() => '<i><b></b></i>').join('')}</div>`); progress(parts, k); };
function progress(parts, k) {
  let left = k;
  $('#hud').querySelectorAll('.segs b').forEach((b, i) => { b.style.transform = `scaleX(${Math.max(0, Math.min(1, left / parts[i]))})`; left -= parts[i]; });
}
// 한 걸음 안에서도 막대가 조금씩 찬다. 첫 간판은 3분이 넘게 걸려, 걸음이 끝날 때만 차면 멈춘 것처럼 보인다
let within = () => {};
const toast = (msg) => {
  $('.toast')?.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = msg;
  el.appendChild(d); setTimeout(() => d.remove(), Math.min(6000, Math.max(2200, msg.length * 60)));
};
// 처음 한 번, 무엇을 누르는지 손가락이 보여 준다. 먼저 누르면 나오지 않는다
function showHand(target, tag, wait = 1300) {
  if (!target || state.shown.includes(tag)) return;
  let early = false;
  target.addEventListener('pointerdown', () => { early = true; }, { once: true });
  later(() => {
    if (early) return;
    if (!target.isConnected || !firstTime(tag)) return;
    const a = el.getBoundingClientRect(), k = a.width / 390, b = target.getBoundingClientRect();
    const x = (b.left - a.left + b.width * .56) / k, y = (b.top - a.top + b.height * .5) / k;
    const h = document.createElement('div'); h.className = 'hand'; h.appendChild(handEl());
    Object.assign(h.style, { left: `${x - 8}px`, top: `${y - 4}px` });
    $('#over').appendChild(h);
    const go = calm() ? null : h.animate([{ transform: 'translate(22px,34px)', opacity: 0 }, { transform: 'translate(0,0)', opacity: 1, offset: .34 }, { transform: 'translate(0,0) scale(.88)', offset: .46 }, { transform: 'translate(0,0)', offset: .58 }, { transform: 'translate(0,0)', opacity: 1, offset: .85 }, { transform: 'translate(10px,16px)', opacity: 0 }], { duration: 1500, iterations: 2, easing: 'ease-in-out' });
    target.addEventListener('pointerdown', () => h.remove(), { once: true });
    if (go) go.onfinish = () => h.remove(); else setTimeout(() => h.remove(), 2400);
  }, wait);
}
// 한 걸음을 다음까지 기다린다. 길을 나가면 이 약속은 끝나지 않고 버려진다
const until = (make) => { const mine = run; return new Promise((res) => make((v) => { if (mine === run) res(v); })); };
const goButton = (label, attr = 'data-go', cls = '') => `<button class="go ${cls}" ${attr}>${label}</button>`;
const ear = (label) => `${ICON.ear}<span>${esc(label)}</span>`;

/* ── 엔진에 넘기는 판(기록 약속 개정안 5-4) ── */
// 기록하는 조건(5-6): 마지막 대조가 확인한 엔진 차례가 이 탭의 차례와 같고, 코치가 이 개정을 알 때만 코치로 판을 연다
let checked = null; // 마지막 대조가 확인한 엔진 차례. 모르거나 따라잡기 전이면 null
let checkedPoint = null; // 그때의 비운 자리 { gen, turn }. 판을 열 때 들고, 갚을 마침에 적는다
let behind = false; // 바닥이 엔진 차례보다 앞서 엔진 쪽 비우기를 마저 하는 중이다(설정의 비우기 자리가 알린다)
let bound = null; // 지금 기록 다리가 쥔 코치
let span = null; // 지금 연 판의 자리 { order, length, asked, point }. 판 길이는 이어지는 같은 차례 걸음들이 낼 수 있는 가장 많은 문항 수다
let relink = false; // 늦게 선 코치를 다음 문항 앞에서 이을 차례
const onTrouble = (e) => console.warn('기록을 멈춤', e);
const recordOn = () => Boolean(coach) && revised(coach) && checked !== null && checked === atTurn;
// 기록하는 조건이 바뀌면 기록 다리를 바꾼다. 꺼질 때 걷던 판은 기록 없는 판으로 이어 걷고, 켜질 때는 다음 문항 앞에서 잇는다.
// 꺼질 때 엔진에 열려 있던 판은 마침 없이 닫는다 — 열어 둔 채 다른 차례의 판을 열면 엔진이 틀림으로 받아 그 문서의 기록이 멈춘다.
// 엔진이 이 앱을 비우며 세션을 버린 알림(onAppCleared) 안에서는 그 판이 이미 없으니 닫지 않는다(inEngine)
function syncRecord({ inEngine = false } = {}) {
  const want = recordOn() ? coach : null;
  if (want === bound) return;
  bound = want;
  record = want ? createRecord({ coach: want, onTrouble }) : quiet;
  if (!want && span && set?.setId != null) {
    const live = set;
    set = quiet.start(span.order, { length: 0 });
    if (!inEngine) live.end(false);
  }
  if (want && span) relink = true;
}
// 판을 연다. 앞 판은 마침 없이 닫는다. 길이가 0이면 엔진에 열지 않고 기록 없이 걷는다
function startSet(order, length) {
  endSet(false);
  const live = recordOn() && length > 0;
  if (live) payOwed(); // 다음 판을 열기 전에 지금 차례의 갚을 마침을 갚는다(5-1)
  span = { order, length, asked: 0, point: live ? checkedPoint : null };
  set = (live ? record : quiet).start(order, { length: live ? length : 0 });
  relink = false;
  return set;
}
// 엔진이 걷기보다 늦게 섰거나 다시 기록할 수 있게 되었으면, 문항을 내기 바로 앞에서 그 걸음의 차례로 남은 문항 수만큼 판을 열어 잇는다
// (이미 보인 문항의 답은 싣지 않는다, 5-4)
function relinkIfDue() {
  if (!relink || !span || set?.setId != null || !recordOn()) return;
  relink = false;
  const left = span.length - span.asked;
  if (left < 1) return;
  payOwed();
  set = record.start(span.order, { length: left });
  span.point = checkedPoint;
}
// 판을 닫는다 → 마침 결과(true 저장됨, false 못 씀, null 쓸 것 없음)
function endSet(done) { const s = set; set = null; span = null; relink = false; return s ? s.end(done) : Promise.resolve(null); }
// 걸음을 마친 뒤 판을 닫을 때: 그 판의 갚을 마침과 진도를 한 번의 저장으로 적고, 그 저장과 마침 쓰기가 끝나기를 기다린다(5-4).
// 마침이 저장되었거나 쓸 것이 없었으면 갚을 마침 칸을 지운다
async function settleSet() {
  const s = set, at = span, id = ns();
  const owed = s && s.setId != null && s.shown > 0 && at?.point ? { setId: s.setId, variant: s.variant, point: at.point } : null;
  const saved = await save(owed);
  if (s !== set) return null; // 그 사이 걷기를 버렸다(다시 세우기, 나가기)
  const done = await endSet(saved);
  if (owed && done !== false) C.dropOwed(storage, owed.setId, id);
  return done;
}
// 지금 차례의 갚을 마침을 completeSet으로 갚는다. 기록하는 조건이 선 뒤(코치를 이은 뒤, 다음 판을 열기 전)에만 부른다(5-1)
const paying = new Set();
function payOwed() {
  if (!recordOn()) return;
  const c = coach, id = ns();
  for (const o of C.owedAt(storage, atTurn, id)) {
    if (paying.has(o.setId)) continue;
    paying.add(o.setId);
    // 다음 판을 열기 전에 엔진에 부른다(그 자리에서 부르고, 던진 틀림도 같은 길로 받는다)
    let paid;
    try { paid = Promise.resolve(c.completeSet(o)); } catch (e) { paid = Promise.reject(e); }
    paid
      .then((r) => { if (r?.ok) C.dropOwed(storage, o.setId, id); }, (e) => { if (e instanceof TypeError) C.dropOwed(storage, o.setId, id); else console.warn('갚을 마침', e); })
      .finally(() => paying.delete(o.setId));
  }
}
const NO_ASK = { heard() {}, help() {}, answer() {} };
// 지금 무엇을 묻는지 알린다. 사람 대신 걸어 보는 시험(걷기.cjs)이 듣는다
const askItem = (item) => {
  document.dispatchEvent(new CustomEvent('miri:ask', { detail: item }));
  relinkIfDue();
  if (span) span.asked += 1;
  return set ? set.ask(item) : NO_ASK;
};
const ask = (kind, text, format) => askItem(itemOf({ kind, text, units: atlasUnits(text), format }));
// 엔진이 고르는 판(아침 길, 돌아온 날, 더 하기)의 걸음이 다음 문항을 고른다 → { item, why, idle, engine } | null(그 걸음을 거기서 끝낸다)
const pick = (candidates) => {
  relinkIfDue();
  if (set) return set.pick(candidates);
  return candidates.length ? { item: candidates[0], why: null, idle: false, engine: false } : null;
};

/* ── 대조와 다시 세우기(개정안 5-6) ── */
// 어느 칸을 읽을지 정한다. 대조하는 동안 온 알림은 하나로 모아 끝난 뒤 한 번 더 한다
let checking = null;
let recheck = false;
function reconcile() {
  if (checking) { recheck = true; return checking; }
  checking = (async () => {
    do {
      recheck = false;
      const c = coach && revised(coach) ? coach : null;
      let r;
      try { r = acct ? accountCheck(c) : await C.reconcile({ storage, locks }, c); } catch (e) { console.warn(e); r = { view: Math.max(atTurn, C.readFloor(storage, ns())), engine: null, point: null, behind: false }; }
      if (c !== (coach && revised(coach) ? coach : null)) { recheck = true; continue; } // 그 사이 코치가 바뀌었다
      if (r.view !== atTurn) { rebuild(r.view); return; }
      checked = r.engine; checkedPoint = r.point; behind = r.behind === true;
      syncRecord();
      payOwed();
    } while (recheck);
  })().finally(() => { checking = null; });
  return checking;
}
// 계정 칸의 대조(D6 「열 때의 차례」) — 계정 코치는 판을 열기 전에 저장소의 이 앱 차례를 만든 세대까지 맞춘다. 엔진은 계정 코치의 비운 자리를 내지
// 않으므로(손님 코치만 낸다), 그 코치가 선 동안은 이 기기가 아는 그 계정의 세대를 기록할 차례로 보고 갚을 마침은 적지 않는다. 그 세대보다 낮은 칸은 지운다
function accountCheck(c) {
  const floor = C.readFloor(storage, acct.id);
  C.sweep(storage, floor, acct.id);
  return { view: floor, engine: c && acctGen === floor ? floor : null, point: null, behind: false };
}
// 걷기를 버리고, 열린 판을 마침 없이 닫고, 코치를 놓았다가 새로 세우고, 보는 차례의 칸을 읽어 홈으로 간다
let coachGen = 0;
function rebuild(view) {
  const keep = lang();
  run += 1; timers.forEach(clearTimeout); timers.clear(); hush(); parting.forEach((f) => f()); parting.clear();
  endSet(false);
  const old = coach;
  coach = null; bound = null; record = quiet; checked = null; checkedPoint = null; behind = false;
  coachGen += 1;
  try { old?.dispose?.(); } catch (e) { console.warn(e); }
  atTurn = view;
  state = C.load(storage, view, ns());
  base = state;
  if (!acct) book = state.book;
  // 다른 탭이 비운 새 칸에는 아직 화면 언어가 없을 수 있다. 보던 말을 그대로 둔다
  if (!state.prefs.language) state = C.setPref(state, 'language', keep);
  el.classList.toggle('rm', calm());
  home();
  coaching = acct ? openCoach() : openGuest();
  return coaching;
}
// 손님으로 열 때: 자물쇠 안에서 책 이름부터 정하고(D5 「책」, 비운 뒤의 새 칸도 이때 이름을 받는다) 그 이름으로 코치를 연다. 옮기다 만 책이라
// 엔진 꼬리가 필요하면 코치가 선 뒤 한 번 더 가린다. 그사이 다시 섰으면 이 길의 코치는 열지 않는다
function openGuest() {
  const gen = coachGen;
  const opened = nameBook({ early: true }).catch((e) => console.warn(e)).then(() => (gen === coachGen ? openCoach() : null));
  opened.then(() => (gen === coachGen && bookPending && !acct ? nameBook() : null)).catch((e) => console.warn(e));
  return opened;
}
// 엔진이 이 앱의 비운 줄을 알리면 그 자리에서 기록을 멈추고 대조한다(그 알림은 세션을 버리는 호출 안에서 온다)
const onAppCleared = () => { checked = null; checkedPoint = null; syncRecord({ inEngine: true }); setTimeout(acct ? recheckGen : reconcile, 0); };
// 다른 체험이 손님 기록을 통째로 비웠거나 저장소가 닫혔으면 다시 세운다. 이 앱의 차례는 그대로라 진도는 같은 칸에 남는다
let closedAt = -Infinity;
const onAccount = (d) => {
  // 계정 코치: 세션이 끊겼으면 손님으로 돌아가고(D3), 판이나 쓰기 허용이 바뀌었으면 계정을 다시 읽는다(D4 「열린 탭에서 꺼지면」)
  if (acct && d?.kind === 'auth') { setTimeout(() => lostSession(), 0); return; }
  if (acct && ['account', 'writes', 'switch', 'other'].includes(d?.kind)) { setTimeout(() => recheckAccount(), 0); return; }
  if (d?.code !== 'STORE_CLEARED' && d?.code !== 'STORE_CLOSED') return;
  if (d.code === 'STORE_CLOSED') { if (now() - closedAt < 5000) return; closedAt = now(); } // 닫힘이 거듭되면 엔진 없이 걷는다
  setTimeout(() => rebuild(Math.max(atTurn, C.readFloor(storage, ns()))), 0);
};
// 걷기 전에: 코치를 서게 하고(입구 파일 받기 포함) 대조를 마치기까지 모두 합쳐 10초까지 기다린다. 그 안에 끝나지 않으면 기록 없이 걷고,
// 늦게 끝난 대조가 다음 문항 앞에서 잇는다(5-4)
const COACH_WAIT = 10000;
const pause = (ms) => new Promise((r) => { setTimeout(r, Math.max(0, ms)); });
let settled = false; // 코치 열기가 끝났다(섰든 못 섰든)
async function ready(pic = null) {
  const end = Date.now() + COACH_WAIT;
  // 기다려야 하면 그동안 그날의 첫 그림을 보인다(아래 판은 비운다)
  if (!settled) { try { tone(false); if (pic && PICS[pic]) scene(pic, optOf(pic, 318)); sheet(''); } catch (e) { console.warn(e); } }
  await Promise.race([coaching ?? Promise.resolve(), pause(COACH_WAIT)]);
  await Promise.race([reconcile(), pause(end - Date.now())]);
}

/* ── 걸음: 간판을 낱자부터 풀어 읽기 ── */
const SH = 356; // 풀기와 짓기가 쓰는 아래 판의 높이
const foundRow = (word, seen, bold = () => false) => `<div class="found" aria-hidden="true">${[...word].map((ch, i) => split(ch).map((j, p) => { if (!seen.has(unitOf(j, p))) return '<b class="no"></b>'; const x = letterOf(lang(), ch, p); return x ? `<b class="${bold(i, p) ? 'on' : ''}">${esc(x)}</b>` : ''; }).join('')).join('<span class="gap"></span>')}</div>`;

async function decode({ pic, word, say, who, done, first }, ctx) {
  const known = new Set(ctx.known);
  const opt = optOf(pic, SH);
  tone(false);
  scene(pic, opt);
  const has = (i, p) => known.has(unitOf(split([...word][i])[p], p));
  const w = put(word, { px: pic === 'line' ? 96 * dim.k : undefined, color: (i, p) => (has(i, p) ? inkOn() : offOf(pic)) });
  const steps = planOf(word, known), gaps = steps.filter((s) => s.kind === 'letter').length;
  if (say) {
    await until((ok) => {
      const s = sheet(`${who ? told(t().ask[say], who) : `<p class="say">${nl(t().ask[say])}</p>`}${foundRow(word, known)}${goButton(esc(gaps ? t().learn(gaps) : t().next), 'data-go', 'push')}`);
      $('.found', s).style.marginTop = '34px';
      $('[data-go]', s).onclick = ok;
    });
  }
  for (const [i, s] of steps.entries()) {
    if (s.kind === 'letter') await letterStep(w, word, s, known);
    else await blendStep(w, word, s, known);
    within((i + 1) / (steps.length + 1));
  }
  const main = pic.startsWith('sign');
  if ([...word].length > 1) await wholeStep(w, word, known, main); else await light(w, { white: main });
  if (!main) { const [big, small] = done ? t().done[done] : [cap(WORDS[word][lang()][1])]; await (pic === 'tag' ? reveal({ big, small }, () => play(word)) : flash(big, small, () => play(word))); return; }
  const secs = Math.round((now() - startedAt) / 1000);
  first = first && startedAt && !ctx.again; // 처음 읽은 시간은 다시 걸을 때 새로 적지 않는다
  if (first) { state = C.setFirst(state, secs); save(); }
  await reveal({ big: cap(WORDS[word][lang()][1]), small: first && secs < 240 ? t().took(Math.floor(secs / 60), secs % 60) : done ? t().done[done][1] : '' }, () => play(word));
}

// 글자마다 잉크의 가운데가 다르다(у는 아래로, г는 낮게 선다). 옆에 선 한글과 눈높이를 맞춘다
const pen = document.createElement('canvas').getContext('2d');
const level = (n) => { const c = getComputedStyle(n); pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; const m = pen.measureText(n.textContent); return (m.fontBoundingBoxDescent - m.fontBoundingBoxAscent + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2; };
const letterStep = (w, word, s, known) => until((ok) => {
  const letter = letterOf(lang(), [...word][s.i], s.p), hint = own(s.u)[1], mute = !SOUND[s.u];
  // 같은 글자는 간판에서도 함께 켜진다: 한 번 배우면 어디에 있든 읽는다
  [...word].forEach((ch, i) => split(ch).forEach((j, p) => { if (unitOf(j, p) === s.u) w.set(i, p, coralOn(), { pop: i === s.i && p === s.p }); }));
  const n = sheet(`${foundRow(word, known)}<div class="pair"><button class="big" aria-label="${s.j}"></button><div class="own${letter.length > 1 ? ' long' : ''}"><i></i></div></div><p class="hint"></p><div class="dual solo push"><button class="ear" data-ear aria-label="${esc(t().listen)}">${ICON.ear}</button>${goButton(mute ? esc(t().next) : ear(t().listen))}</div>`);
  const big = $('.big', n), go = $('[data-go]', n);
  big.appendChild(ink(s.j, 122, COLOR.coral));
  let heard = false;
  const hear = () => {
    if (!mute) play(SOUND[s.u]);
    if (!calm()) big.firstChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.1)', offset: .35 }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.3,1,.4,1)' });
    if (heard) return;
    heard = true;
    known.add(s.u);
    const o = $('.own', n);
    if (letter) { o.innerHTML = `<span>${esc(letter)}</span>`; o.firstChild.style.translate = `0 ${level(o.firstChild).toFixed(1)}px`; }
    if (letter && !calm()) o.firstChild.animate([{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, delay: 120, fill: 'backwards', easing: 'cubic-bezier(.3,1.2,.4,1)' });
    $('.hint', n).textContent = hint;
    $('.found', n).outerHTML = foundRow(word, known, (i, p) => unitOf(split([...word][i])[p], p) === s.u);
    go.textContent = t().next;
    if (!mute) $('.dual', n).classList.remove('solo'); // 들은 소리는 언제든 다시 듣는다
  };
  if (mute) hear(); // 소리가 없는 글자는 설명을 바로 보여 준다
  big.onclick = hear; shot.board.onclick = hear; $('[data-ear]', n).onclick = hear;
  go.onclick = () => {
    if (!heard) { hear(); return; }
    [...word].forEach((ch, i) => split(ch).forEach((j, p) => { if (unitOf(j, p) === s.u) w.set(i, p, inkOn()); }));
    ok();
  };
  showHand(go, 'hand:listen');
});

// 낱자를 벌려 두고 먼저 스스로 읽게 한 뒤, 누르면 붙으면서 소리가 난다
const blendStep = (w, word, s, known) => until((ok) => {
  const ch = [...word][s.i], ps = split(ch), now_ = s.upto === 1 ? join(ps[0], ps[1]) : ch;
  const mine = (i, p) => i === s.i && p <= s.upto;
  const n = sheet(`${foundRow(word, known, mine)}<button class="joined" aria-label="${now_}"></button><p class="hint">${esc(t().readSelf)}</p>${goButton(ear(t().check), 'data-go', 'push')}`);
  const lw = liveWord(now_, 124, { color: COLOR.cream });
  $('.joined', n).appendChild(lw.el);
  const side = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅣ'.includes(ps[1]);
  const apart = side ? [[-12, 0], [12, 0], [0, 13]] : [[0, s.upto === 2 ? -10 : -12], [0, s.upto === 2 ? 0 : 10], [0, 10]];
  const pcs = [...lw.el.children];
  pcs.forEach((p, i) => { p.style.transform = `translate(${apart[i][0]}px,${apart[i][1]}px)`; });
  const go = $('[data-go]', n);
  let heard = false;
  const hear = async () => {
    if (heard) return;
    heard = true;
    pcs.forEach((p) => { p.style.transform = 'none'; });
    $('.hint', n).textContent = '';
    const full = await play(now_);
    await sleep(full === false ? 900 : 300);
    ok();
  };
  $('.joined', n).onclick = hear; shot.board.onclick = hear; go.onclick = hear;
  if (s.upto === ps.length - 1) ps.forEach((_, p) => w.set(s.i, p, inkOn(), { pop: p === s.upto }));
});

const wholeStep = (w, word, known, white = false) => until((ok) => {
  const n = sheet(`${foundRow(word, known, () => true)}<p class="say" style="margin-top:34px;text-align:center">${nl(t().whole)}</p>${goButton(ear(t().check), 'data-go', 'push')}`);
  let on = false;
  const hear = async () => { if (on) return; on = true; $('[data-go]', n).disabled = true; play(word); await sleep(520); await light(w, { white }); await sleep(240); ok(); };
  $('[data-go]', n).onclick = hear; shot.board.onclick = hear;
});

/* ── 걸음: 한글 자판으로 치기 ── */
const boardKeys = (known, word) => new Set([...[...known].map((u) => u.replace('_', '')), ...strokesOf(word)].filter((j) => j !== '⇧'));
const shake = (b) => { if (!calm()) b.animate([{ translate: '0 0' }, { translate: '-5px 0' }, { translate: '4px 0' }, { translate: '0 0' }], { duration: 220 }); };
async function write({ pic = 'board', word, words, ghost, say, friend, who, done: end }, ctx) {
  const opt = friend ? { bw: 230, yc: 246, sh: 296 } : { bw: pic === 'board' ? 352 : 296, yc: pic === 'board' ? 214 : 232, sh: 290 };
  tone(false);
  scene(pic, opt);
  if (friend) sender(who, ctx.known);
  if (words) word = await pickReply(words, friend);
  const chars = [...word], keys = strokesOf(word);
  const px = friend ? Math.min(50, 184 / (widthOf(word, 1000) / 1000)) * dim.k : fitPx(word, pic, opt, { max: pic === 'board' ? 150 : 108, fill: .86, tall: .84 });
  const q = ask('build', word, 'cup-compose');
  const base = inkOn();
  // 글자가 설 자리마다 한 칸을 두어, 치는 동안 앞 글자가 밀리지 않게 한다
  const row = document.createElement('span');
  row.className = `lw ${PICS[pic].tone === 'dark' ? 'dark' : 'light'}`;
  Object.assign(row.style, { width: `${widthOf(word, px)}px`, height: `${px}px` });
  const pad = Math.ceil(px * .08), over = (c2) => { c2.style.position = 'absolute'; return c2; };
  const slots = chars.map((ch, i) => {
    if (ch === ' ') return null; // 띄어쓰기와 문장부호는 저절로 놓인다
    const mark = !isSyllable(ch);
    const x = document.createElement('span');
    x.className = `slot${ghost || mark ? '' : ' empty'}`;
    Object.assign(x.style, { left: `${widthOf(chars.slice(0, i).join(''), px) - pad}px`, top: `${-pad}px`, width: `${widthOf(ch, px) + pad * 2}px`, height: `${px + pad * 2}px` });
    if (ghost) x.appendChild(over(ink(ch, px, (_, p) => (!i && !p ? COLOR.coral : offOf(pic)))));
    if (mark) { x.dataset.ch = ch; x.appendChild(over(ink(ch, px, base))); }
    row.appendChild(x);
    return x;
  });
  shot.board.replaceChildren(row);
  shot.word = null;
  if (friend) { row.style.marginRight = '15px'; talk(friend, word, px, '#C9BFAB'); }
  await until((ok) => {
    const n = sheet(`<div class="row"><button class="ear" data-ear aria-label="${esc(t().listen)}">${ICON.ear}</button><p class="say" style="font-size:${say && t()[say].length > 22 ? 20 : 24}px">${nl(words ? t().typePick(mean(word)) : say ? t()[say] : t().write)}</p></div><div class="push"></div>`);
    n.classList.add('typing');
    const hear = () => { speak(word).then((r) => { if (r !== null) q.heard(r); }); };
    $('[data-ear]', n).onclick = hear; shot.board.onclick = hear;
    later(hear, 420);
    let done = 0, misses = 0, slip = false;
    const draw = () => typedAt(word, done).forEach((ch, i) => {
      const x = slots[i];
      if (!x || !ch || x.dataset.ch === ch) return;
      x.dataset.ch = ch;
      const c2 = over(ink(ch, px, base));
      x.replaceChildren(c2); x.classList.remove('empty');
      if (!calm()) c2.animate([{ transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
    });
    const kb = keyboard({ on: boardKeys(ctx.known, word), onKey: async (j, b) => {
      if (done >= keys.length) return;
      if (j !== keys[done]) {
        misses += 1; slip = true;
        if (j !== '⇧') play(SOUND[j] ?? '');
        shake(b);
        if (ghost || misses >= 2) { q.help('hint'); kb.want(keys[done]); }
        return;
      }
      misses = 0; kb.want(null); done += 1;
      if (j === '⇧') { kb.shift(true); return; }
      if (kb.up) kb.shift(false);
      draw();
      if (done < keys.length) { const now_ = typedAt(word, done).filter((x) => /[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(x)).at(-1); play(/[가-힣]/.test(now_) ? now_ : SOUND[j] ?? ''); return; }
      q.answer({ correct: !slip, selected: slip ? '다른낱자' : word, right: word });
      await sleep(240);
      // 빈칸 든 말(케이크 하나, 라테 한 잔 주세요)은 통째 낱말 소리가 없어 낱말마다 이어 읽는다
      if (friend || word.includes(' ')) await speak(word); else { play(word); await sleep(420); }
      shot.cam.classList.remove('dim');
      play('achieve');
      if (friend) talk(friend, word, px, COLOR.butter);
      slots.forEach((x, i) => { if (!x) return; const c2 = over(ink(chars[i], px, litOn())); later(() => x.replaceChildren(c2), i * 90); });
      if (PICS[pic].tone === 'dark') row.classList.add('lit');
      await sleep(420); ok();
    } });
    n.appendChild(kb.el);
    if (ghost) kb.want(keys[0]);
    if (ghost) showHand(kb.at(keys[0]), 'hand:write', 1500);
  });
  const [big, small] = words ? [cap(mean(word)), t().sent] : end ? t().done[end] : [cap(mean(word))];
  await flash(big, small, () => speak(word));
}
// 무엇을 답할지 먼저 고른다. 맞고 틀림이 없다
const pickReply = (words, friend) => until((ok) => {
  shot.board.replaceChildren(); shot.word = null; friendSays(friend);
  const n = sheet(`<p class="say" style="margin-top:14px">${esc(t().choose)}</p><div class="duo push">${words.map((w) => `<button data-w="${w}" aria-label="${w}"><span data-ink></span></button>`).join('')}</div>`);
  n.querySelectorAll('[data-w]').forEach((b) => {
    const lw = liveWord(b.dataset.w, b.dataset.w.length > 1 ? 66 : 84, { color: COLOR.cream });
    $('[data-ink]', b).appendChild(lw.el);
    b.onclick = async () => { n.querySelectorAll('[data-w]').forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); }); lw.all(COLOR.butter, { pop: true }); play(b.dataset.w); await sleep(760); ok(b.dataset.w); };
  });
});
// 전화기 맨 위: 보낸 친구의 얼굴과 이름. 이름에서 아직 배우지 않은 낱자는 흐리게 둔다. 누르면 이름을 듣는다
function sender(who, known) {
  shot.cam.querySelector('.from')?.remove();
  const k = dim.k, b = document.createElement('button'), name = FRIENDS[who];
  b.className = 'from'; b.setAttribute('aria-label', name);
  b.innerHTML = `<img src="${img(`f-${who}`)}" alt="">`;
  // 아직 안 배운 낱자는 흐리게 선다. 반투명 색은 펠트 결을 입힐 때 지워지므로 조각째 불투명도를 낮춘다
  const lw = liveWord(name, 23 * k, { shadow: 'light', color: COLOR.brown });
  [...name].forEach((ch, i) => {
    const miss = split(ch).map((j, p) => !known.has(unitOf(j, p)));
    if (lw.count[i] === miss.length) miss.forEach((m, p) => { if (m) lw.slot(i, p).classList.add('later'); });
    else if (miss.some(Boolean)) lw.slot(i, 0)?.classList.add('later'); // 글자 모양을 아직 못 받아 통째로 그린 글자
  });
  b.appendChild(lw.el);
  Object.assign(b.style, { left: `${PICS[shot.name].box[0]}%`, top: '13.9%', gap: `${9 * k}px` });
  Object.assign($('img', b).style, { width: `${38 * k}px`, height: `${38 * k}px` });
  b.onclick = () => play(name);
  shot.cam.appendChild(b);
}
// 전화기 화면: 위에는 친구의 말, 아래에는 내가 짓는 답
function friendSays(friend) {
  shot.cam.querySelectorAll('.bubble').forEach((x) => x.remove());
  const [l, top, , h] = PICS[shot.name].box, k = 34 * dim.k, you = document.createElement('div');
  you.className = 'bubble';
  you.append(tile('', widthOf(friend, k) + 24, k + 24, { base: '#FFFFFF' }), ink(friend, k, COLOR.brown));
  Object.assign(you.style, { left: `${l}%`, top: `${top - h * .92}%` });
  shot.cam.appendChild(you);
}
function talk(friend, mine, px, base) {
  friendSays(friend);
  const me = tile('', widthOf(mine, px) + 30, px + 34, { base });
  me.style.gridArea = '1/1';
  shot.board.querySelector(':scope > canvas')?.remove();
  shot.board.prepend(me); shot.board.style.justifyItems = 'end';
}
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());

/* ── 걸음: 글자 하나만 바꾸기 ── */
async function swap({ from, to, tag }, ctx) {
  const opt = { bw: 350, yc: 200, sh: SH };
  tone(false);
  scene('board', opt);
  const a = [...from].map(split), b = [...to].map(split);
  let at = null;
  a.forEach((ps, i) => ps.forEach((j, p) => { if (j !== b[i][p]) at = { i, p, j: b[i][p], was: j }; }));
  const u = unitOf(at.j, at.p), px = fitPx(from, 'board', opt, { max: 150, fill: .86, tall: .84 });
  const w = put(from, { px, color: COLOR.cream });
  w.set(at.i, at.p, COLOR.coral);
  const known = new Set(ctx.known);
  await until((ok) => {
    const n = sheet(`<div class="row"><button class="ear" data-ear aria-label="${esc(t().listen)}">${ICON.ear}</button><p class="say" style="font-size:24px">${nl(t().swap(cap(WORDS[to][lang()][1])))}</p></div><div class="push"></div>`);
    n.classList.add('typing');
    $('[data-ear]', n).onclick = () => play(to); shot.board.onclick = () => play(to);
    later(() => play(to), 420);
    let used = false;
    const kb = keyboard({ on: [at.j], onKey: async () => {
      if (used) return;
      used = true; kb.want(null);
      const pc = w.el.querySelectorAll('.pc')[a.slice(0, at.i).reduce((s, x) => s + x.length, 0) + at.p];
      if (!calm()) pc.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(46px) rotate(8deg)', opacity: 0 }], { duration: 260, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' });
      await sleep(240);
      const w2 = put(to, { px, color: (i, p) => (i === at.i && p === at.p ? COLOR.coral : COLOR.cream) });
      if (!calm()) w2.el.querySelectorAll('.pc')[b.slice(0, at.i).reduce((s, x) => s + x.length, 0) + at.p].animate([{ transform: 'translateY(40px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.3,1.2,.4,1)' });
      await sleep(260); ok();
    } });
    n.appendChild(kb.el); kb.want(at.j);
    showHand(kb.at(at.j), 'hand:swap', 1400);
  });
  if (!known.has(u)) await letterStep(shot.word, to, { ...at, u }, known);
  await blendStep(shot.word, to, { i: at.i, upto: b[at.i].length - 1 }, known);
  await wholeStep(shot.word, to, known);
  if (tag) {
    tone(false);
    scene('tag', { bw: 214, yc: 214, sh: 356 });
    put(to, { color: COLOR.brown });
    await sleep(380);
    play('mii'); shot.cam.classList.remove('dim');
    const [big, small] = t().done.tag;
    await reveal({ big, small }, () => play(to)); // 길동무를 처음 소개하는 자리라 눌러야 넘어간다
  } else await flash(cap(WORDS[to][lang()][1]), t().swapped, () => play(to));
}

/* ── 걸음: 한 글자씩 바꾸어 가기. 낱말이 바뀌면 가게의 진열창이나 액자 속 그림이 통째로 바뀐다 ── */
async function ladder({ pic, from, to, pieces }) {
  const wall = pic === 'gallery', opt = wall ? { ...optOf(pic, 274), dim: false } : { bw: 318, yc: 238, sh: 274, dim: false };
  [from, ...to].forEach((w) => { new Image().src = img(wall ? `art-${ART[w]}` : PICS[w].src); });
  tone(false);
  if (wall) scene(pic, opt);
  const px = fitPx(from, wall ? pic : from, opt, { tall: wall ? .84 : .8 });
  let frame = null;
  // 액자 속 그림. 그림이 없는 낱말이 되면 빈 액자로 남는다
  const hang = (word) => {
    if (!frame) { const [l, top, w, h] = PICS[pic].frame; frame = document.createElement('div'); frame.className = 'art'; Object.assign(frame.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` }); shot.cam.insertBefore(frame, shot.board); }
    if (frame.dataset.w === word) return;
    frame.dataset.w = word;
    const old = [...frame.children];
    if (ART[word]) { const x = new Image(); x.src = img(`art-${ART[word]}`); x.alt = ''; frame.appendChild(x); if (!calm()) x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' }); }
    old.forEach((x) => { if (!calm() && !ART[word]) x.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }); setTimeout(() => x.remove(), calm() ? 0 : 340); });
  };
  const slotOf = (a, b) => split(b).findIndex((j, i) => j !== split(a)[i]);
  let cur = from;
  const stand = (word, { hot = -1, fresh = -1 } = {}) => {
    if (wall) hang(word); else if (PICS[word]) scene(word, opt);
    const w = put(word, { px, color: (_, p) => (p === hot ? COLOR.coral : litOn()) }); if (PICS[shot.name].tone === 'dark') w.el.classList.add('lit');
    if (fresh >= 0 && !calm()) w.el.children[fresh].animate([{ transform: 'translateY(36px)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.3,1.2,.4,1)' });
  };
  const trade = (word, j, at) => { const ps = split(word); ps[at] = j; return join(...ps); };
  async function change(word, slot) {
    const pc = shot.word.el.children[slot];
    if (!calm()) { pc.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(34px) rotate(7deg)', opacity: 0 }], { duration: 190, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }); await sleep(180); }
    stand(word, { fresh: slot });
  }
  stand(from);
  await until((ok) => {
    const n = sheet(`<div class="row" style="min-height:54px"><button class="ear" data-ear aria-label="${esc(t().listen)}">${ICON.ear}</button><p class="say" data-ask style="font-size:24px"></p></div><div class="push"></div><div data-kb></div>`);
    n.classList.add('typing');
    let k = 0, misses = 0, slip = false, busy = false, q = NO_ASK, kb = null;
    const say = (text, won = false) => { const p = $('[data-ask]', n); p.textContent = text; p.style.fontSize = won ? '34px' : '24px'; $('[data-ear]', n).hidden = won; $('[data-kb]', n).classList.toggle('rest', won); fitLines(p); };
    const hear = () => play(to[k]).then((r) => { if (r !== null) q.heard(r); });
    const turn = () => {
      const slot = slotOf(cur, to[k]), right = split(to[k])[slot];
      q = ask('build', to[k], 'single-choice'); misses = 0; slip = false;
      stand(cur, { hot: slot });
      say(t().makeFirst(mean(to[k])));
      let hint = false;
      const point = () => kb.want(unshift(right) && !kb.up ? '⇧' : right);
      kb = keyboard({ on: pieces[k], onKey: async (j, b) => {
        if (busy) return;
        if (j === '⇧') { kb.shift(!kb.up); if (hint) point(); return; }
        const made = trade(cur, j, slot);
        kb.want(null); if (kb.up) kb.shift(false);
        if (made === cur) { shake(b); return; }
        busy = true;
        await change(made, slot);
        play(made);
        if (made === to[k]) {
          q.answer({ correct: !slip, selected: slip ? '다른낱자' : made, right: made });
          say(cap(mean(made)), true); cur = made; k += 1; within(k / (to.length + .5));
          await sleep(1350);
          if (k === to.length) { ok(); return; }
          turn(); busy = false; return;
        }
        // 다른 낱말이 되었다: 그 낱말을 잠깐 보여 주고 돌아온다
        slip = true; misses += 1;
        say(mean(made) ? t().made(mean(made)) : t().noWord);
        await sleep(1250);
        stand(cur, { hot: slot });
        say(t().makeFirst(mean(to[k]))); hear();
        if (misses >= 2) { q.help('hint'); hint = true; point(); }
        busy = false;
      } });
      $('[data-kb]', n).replaceChildren(kb.el);
      later(hear, 260);
      if (!k) showHand(kb.at(right), 'hand:ladder', 1900);
    };
    $('[data-ear]', n).onclick = hear; shot.board.onclick = hear;
    turn();
  });
}

/* ── 걸음: 네 자리 가운데 내 자리 고르기(노선도의 역, 터미널의 버스) ── */
async function stops({ pic, names, right, say, who, done, rest }, ctx) {
  const P = PICS[pic], gate = P.tone === 'dark', opt = { bw: P.bw, yc: P.yc + 18, sh: gate ? 300 : 196 };
  tone(false);
  scene(pic, opt);
  const q = ask('read', right, 'single-choice');
  // 넓은 화면에서는 판이 커진 만큼 역 이름도 함께 커진다
  const grown = (aimOf(pic, opt).W * P.box[2]) / 100 / opt.bw, px = 37 * grown;
  const box = document.createElement('div');
  box.className = 'stops';
  names.forEach((name, i) => {
    const b = document.createElement('button');
    b.style.left = `${STOPS[pic][i]}%`; b.style.width = `${84 * grown}px`; b.setAttribute('aria-label', name);
    b.appendChild(ink(name, px, inkOn())); box.appendChild(b);
  });
  shot.board.replaceChildren(box); shot.board.removeAttribute('role'); shot.board.tabIndex = -1; shot.board.setAttribute('aria-label', '');
  await until((ok) => {
    sheet(`<div style="margin-top:34px">${told(t()[say], who)}</div>`);
    // 다시 고른 답도 싣는다(기록 약속 개정안 5-6 「모든 답」 — 엔진은 첫 답만 혼자 낸 근거로 센다)
    box.querySelectorAll('button').forEach((b, i) => { b.onclick = async (e) => {
      e.stopPropagation();
      const name = names[i], good = name === right;
      q.answer({ correct: good, selected: name, right });
      play(name);
      if (!good) { if (!calm()) b.animate([{ translate: '0 0' }, { translate: '-6px 0' }, { translate: '5px 0' }, { translate: '0 0' }], { duration: 240 }); b.style.opacity = .32; return; }
      box.querySelectorAll('button').forEach((x) => { if (x !== b) x.style.opacity = .28; x.disabled = true; });
      b.replaceChildren(ink(name, px, gate ? COLOR.butter : '#C23B2A'));
      shot.cam.classList.remove('dim'); await sleep(820); play('earn'); tone(true); await sleep(160); ok();
    }; });
  });
  if (rest) within(1); // 「절반 끝」이라고 말할 때 맨 위 막대도 딱 절반이 찬다
  await reveal({ big: t().done[done][0], small: rest ? t().half(rest) : '', wide: false, sh: rest ? 322 : 236, size: 34, rest: rest && !ctx.again ? () => stopAt(ctx) : null });
}
// 하루의 가운데에서 쉬고 나간다. 다음에는 그다음 걸음부터 잇는다
function stopAt(ctx) { state = C.reach(state, ctx.day, ctx.k + 1, now()); save(); leave(); }

/* ── 걸음: 읽고 뜻 고르기, 듣고 글자 고르기 ── */
async function choose({ pic, word, options }, kind) {
  const opt = optOf(pic, 318);
  if (kind === 'hear') opt.bw = Math.min(300, opt.bw);
  tone(false);
  scene(pic, opt);
  const q = ask(kind === 'hear' ? 'hear' : 'read', word, 'single-choice');
  if (kind === 'what') put(word, { color: inkOn() }); else { shot.board.replaceChildren(); shot.word = null; shot.board.setAttribute('aria-label', t().listen); }
  const list = shuffle(options);
  await until((ok) => {
    const n = sheet(`<div class="row" style="min-height:54px">${kind === 'hear' ? `<button class="ear" data-ear aria-label="${esc(t().listen)}">${ICON.ear}</button>` : ''}<p class="say" style="font-size:24px">${nl(kind === 'hear' ? t().hear : t().what)}</p></div>${fourOf(list, (w) => (kind === 'what' ? WORDS[w][lang()][0] : ''))}`);
    n.style.paddingBottom = `calc(8px + var(--sb))`;
    const hear = () => play(word).then((r) => { if (r !== null) q.heard(r); });
    if (kind === 'hear') {
      n.querySelectorAll('.four button').forEach((b) => { b.setAttribute('aria-label', b.dataset.w); b.appendChild(ink(b.dataset.w, 48, '#FFFFFF', { k: .3 })); });
      $('[data-ear]', n).onclick = hear; shot.board.onclick = hear; later(hear, 420);
      showHand($('[data-ear]', n), 'hand:ear', 2600);
    }
    // 다시 고른 답도 싣는다(5-6 「모든 답」)
    n.querySelectorAll('.four button').forEach((b) => { b.onclick = async () => {
      const w = b.dataset.w, good = w === word;
      q.answer({ correct: good, selected: w, right: word });
      play(w);
      if (!good) { b.classList.add('no'); b.disabled = true; return; }
      n.querySelectorAll('.four button').forEach((x) => { x.disabled = true; if (x !== b) x.classList.add('no'); });
      b.classList.add('ok');
      if (kind === 'hear') { b.replaceChildren(ink(w, 48, '#000000', { k: .3 })); put(word, { color: inkOn() }); if (!calm()) shot.word.el.animate([{ opacity: 0, transform: 'translateY(40px) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3,1.1,.4,1)' }); }
      await sleep(360); await light(shot.word); ok();
    }; });
  });
  await flash(cap(WORDS[word][lang()][1]), '', () => play(word));
}

/* ── 걸음: 먼저 스스로 읽고 소리로 맞춰 보기 ── */
async function readFirst({ pic, word, say, who, done }, ctx) {
  const opt = pic === 'phone' ? { bw: 224, yc: 190, sh: 300 } : optOf(pic, 300);
  tone(false);
  scene(pic, opt);
  const px = pic === 'phone' ? fitPx(word, pic, opt, { fill: .74, max: 64 }) : fitPx(word, pic, opt);
  const w = put(word, { color: inkOn(), px });
  if (pic === 'phone') { const bw = widthOf(word, px) + 30, bh = px + 34, b = tile('', bw, bh, { base: '#FFFFFF' }); b.style.gridArea = '1/1'; shot.board.prepend(b); sender(who, ctx.known); }
  const line = t()[say];
  await until((ok) => {
    const n = sheet(`<div style="margin-top:14px">${told(typeof line === 'function' ? line(nameOf(who)) : line, pic === 'phone' ? null : who)}</div>${goButton(ear(t().check), 'data-go', 'push')}`);
    let on = false;
    const hear = async () => { if (on) return; on = true; $('[data-go]', n).disabled = true; await speak(word); await light(w); ok(); };
    $('[data-go]', n).onclick = hear; shot.board.onclick = hear;
  });
  const [big, small] = t().done[done];
  await flash(big, small, () => speak(word));
}

/* ── 걸음: 내 이름을 한글로. 남산이 보이는 지붕 위 간판에, 적는 대로 내 이름이 선다 ── */
async function nameStep(_, ctx) {
  const known = knownBefore(ctx.day, stepsOf(ctx.day, lang()).length, lang()), old = knownBefore(ctx.day, 0, lang()), later_ = ctx.day > 1, pic = ctx.day === WEEK ? 'names' : 'name';
  if (later_ && (!state.name || (ctx.day < WEEK && String(cardOf(state.name.ko, old)) === String(cardOf(state.name.ko, known))))) return;
  const typingOpt = { bw: 372, yc: 152, sh: dim.desk ? 520 : dim.H - 252, dim: false }, doneOpt = { bw: 372, yc: 190, sh: 318, dim: false, low: true };
  await loadAllPaths();
  if (ctx.live?.() === false) return;
  // 이제 읽을 수 있는 낱자는 켜지고, 나머지는 꺼진 채 자리를 지킨다
  const draw = (ko, on = true) => {
    const marks = cardOf(ko, known), was = later_ ? cardOf(ko, old) : null;
    const lit = (i, p) => (on ? marks[i][p] : was?.[i][p]);
    const w = put(ko, { px: fitPx(ko, pic, shot.opt, { max: 96, fill: .88, tall: .78 }), color: (i, p) => (lit(i, p) ? COLOR.butter : offOf(pic)) });
    marks.forEach((m, i) => m.forEach((_yes, p) => { if (lit(i, p)) w.slot(i, p)?.classList.add('glow'); }));
    return { w, marks };
  };
  let pick = state.name;
  for (;;) {
    if (!pick) {
      pick = await until((ok) => {
        tone(false);
        scene(pic, typingOpt); shot.board.replaceChildren(); shot.word = null;
        const n = sheet(`<p class="say">${esc(t().name)}</p><form class="nameline"><input class="field" type="text" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" maxlength="24" placeholder="${esc(t().namePh)}" aria-label="${esc(t().namePh)}"><button class="go" disabled>${esc(t().ok)}</button></form><div class="names"></div><button class="txt" data-skip>${esc(t().skip)}</button>`);
        const f = $('.field', n), list = $('.names', n), go = $('.go', n);
        let mine = null;
        const choose_ = (x) => { f.blur(); ok({ ko: x.ko, own: x.own }); };
        const show = () => {
          const found = searchNames(f.value, lang()), typed = f.value.trim().length > 1;
          mine = typed ? found[0] ?? null : null;
          go.disabled = !mine;
          if (mine) draw(mine.ko); else { shot.board.replaceChildren(); shot.word = null; }
          // 몽골 화면에는 흔한 이름을 먼저 놓는다. 영어 화면은 어느 나라 이름이 올지 몰라 적은 뒤에만 잇는 이름을 놓는다
          const rows = typed ? found.slice(1, 4) : lang() === 'mn' ? found.slice(0, 4) : [];
          list.replaceChildren(...rows.map((x) => {
            const b = document.createElement('button');
            b.type = 'button'; b.innerHTML = `<span>${esc(x.own)}</span>`; b.appendChild(ink(x.ko, 28, COLOR.cream, { k: .25 })); b.setAttribute('aria-label', `${x.own} ${x.ko}`);
            b.onclick = () => choose_(x);
            return b;
          }));
        };
        f.oninput = show; f.onfocus = () => { typing = true; }; f.onblur = () => { typing = false; later(layout, 200); };
        $('.nameline', n).onsubmit = (e) => { e.preventDefault(); if (mine) choose_(mine); };
        $('[data-skip]', n).onclick = () => { f.blur(); ok(null); };
        show();
      });
      if (!pick) return;
      state = C.setName(state, pick.ko, pick.own); save();
    }
    tone(false);
    scene(pic, doneOpt);
    const { w, marks } = draw(pick.ko, false);
    const all = marks.every((m) => m.every(Boolean)), full = !later_ || all;
    let d_ = 420;
    marks.forEach((m, i) => m.forEach((yes, p) => { if (!yes) return; later(() => { w.set(i, p, COLOR.butter, { pop: true }); w.slot(i, p)?.classList.add('glow'); }, d_); d_ += calm() ? 0 : 130; }));
    later(() => play('achieve'), 380);
    const again = await until((ok) => {
      const n = sheet(`<p class="say" style="font-size:38px">${esc(pick.own)}</p><p class="body" style="font-size:18px">${esc(all ? t().nameAll : later_ ? t().nameMore : t().nameBody)}</p><div class="push"></div>${goButton(esc(t().next))}${full ? `<div class="two" style="margin-top:6px"><button class="txt" data-keep>${esc(t().nameKeep)}</button><button class="txt" data-other>${esc(t().nameOther)}</button></div>` : ''}`);
      if (full) { $('[data-keep]', n).onclick = () => keepCard(pick, pic); $('[data-other]', n).onclick = () => ok(true); }
      $('[data-go]', n).onclick = () => ok(false);
    });
    if (!again) return;
    pick = null;
  }
}
// 이름 간판을 그림 한 장으로 건넨다(휴대폰은 공유 창, 컴퓨터는 내려받기). 보내는 그림에서는 이름 전체에 불이 들어와 있다
async function keepCard(pick, pic) {
  const P = PICS[pic], W = 1080, H = 1350, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), im = new Image();
  im.src = img(P.src); await im.decode();
  const s = Math.max(W / P.size[0], H / P.size[1]), iw = P.size[0] * s, ih = P.size[1] * s, ox = (W - iw) / 2, oy = (H - ih) / 2;
  g.drawImage(im, ox, oy, iw, ih);
  const [l, top, w, h] = P.box, bw = (iw * w) / 100, bh = (ih * h) / 100;
  const px = Math.min((bw * .86) / (widthOf(pick.ko, 1000) / 1000), bh * .76);
  const word = ink(pick.ko, px / 2, COLOR.butter), k = px / 2 / (word.height / 1.16); // 캔버스의 화면 배율을 걷어 낸 크기
  const ww = word.width * k * 2, wh = word.height * k * 2;
  g.shadowColor = 'rgba(247,201,72,.55)'; g.shadowBlur = 34;
  g.drawImage(word, ox + (iw * l) / 100 + (bw - ww) / 2, oy + (ih * top) / 100 + (bh - wh) / 2, ww, wh);
  g.shadowBlur = 0; g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
  g.font = '760 46px "Inter Tight"'; g.textAlign = 'left'; g.fillText(pick.own, 64, H - 72);
  g.font = '640 30px "Inter Tight"'; g.textAlign = 'right'; g.fillText('SYNK HANGUL 365', W - 64, H - 74);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const file = new File([blob], 'my-korean-name.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(t().saved);
}

/* ── 걸음: 하루 끝 ── */
async function closeStep(_, ctx) {
  const words = wordsOf(ctx.day, lang());
  play('achieve');
  await until((ok) => {
    tone(true);
    scene(`sign${ctx.day}`, { bw: 332, yc: 170, sh: 470, dim: false });
    const w = put(signOf(ctx.day, lang()), { color: COLOR.butter }); w.el.classList.add('lit');
    const n = sheet(`<p class="say" style="font-size:32px">${esc(ctx.day === WEEK ? t().endWeek : t().end(words.length))}</p><p class="body">${esc(t().endBody)}</p><div class="wall${words.length > 10 ? ' small' : ''}">${words.map((x) => `<button data-w="${x}" aria-label="${x}"></button>`).join('')}</div>${goButton(esc(t().next), 'data-go', 'push')}`);
    n.querySelectorAll('[data-w]').forEach((b) => { b.appendChild(ink(b.dataset.w, words.length > 10 ? 29 : 38, '#000000', { k: .25, pad: 3 })); b.onclick = () => { play(b.dataset.w); if (!calm()) b.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 260 }); }; });
    $('[data-go]', n).onclick = ok;
  });
  if (!state.remind && !state.shown.includes('remind')) {
    state = C.markShown(state, 'remind'); save();
    const d = new Date(now()), minute = (d.getHours() * 60 + Math.round(d.getMinutes() / 5) * 5) % 1440;
    const clock = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    await until((ok) => {
      tone(false);
      const day = Math.min(WEEK, ctx.day + 1), next = signOf(ctx.day + 1, lang());
      scene(`sign${day}`, { bw: 332, yc: 170, sh: 452 });
      const known = knownBefore(ctx.day, stepsOf(ctx.day, lang()).length, lang());
      if (next) put(next, { color: (i, p) => (known.has(unitOf(split([...next][i])[p], p)) ? COLOR.cream : offOf(`sign${day}`)) });
      const n = sheet(`<p class="say">${esc(t().remind)}</p><div class="plan">${t().plan.map(([at, what]) => `<p><b>${esc(t().planDay(at))}</b><span>${esc(what)}</span></p>`).join('')}</div><div class="push"></div>${goButton(esc(t().remindYes(clock)), 'data-yes')}<button class="txt" data-go>${esc(t().remindNo)}</button>`);
      $('[data-yes]', n).onclick = () => {
        const text = C.reminderFile({ minute, title: 'SYNK HANGUL 365', now: now(), url: location.origin + location.pathname });
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); a.download = 'miri-seoul.ics'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        state = C.setRemind(state, minute); save(); ok();
      };
      $('[data-go]', n).onclick = ok;
    });
  }
}

/* ── 튜터 ── */
let LINES = null;
const tutorNow = () => (state.prefs.tutor === 'both' ? ['yuzu', 'noya'][C.doneCount(state) % 2] : state.prefs.tutor);
const spoken = new Map();
// 같은 날 같은 자리에서는 같은 말을 한다
// 한글 주에만 맞는 돌아보기 줄(「다시 볼 글자」). 둘째 거리부터는 이미 보인 줄처럼 맨 뒤로 미룬다
const HANGUL_WEEK_ONLY = ['week.n01', 'week.y04'];
function tutorLine(reason, later = []) {
  const tutor = tutorNow();
  if (!LINES) return '';
  const key = [C.dateOf(now()), reason, tutor, lang()].join('|');
  if (!spoken.has(key)) {
    try { const line = pickTutorLine({ reason, lang: lang(), tutor, used: [...state.said, ...later] }, LINES); spoken.set(key, line.text); state = C.markSaid(state, line.id); save(); } catch (e) { console.warn(e); spoken.set(key, ''); }
  }
  return spoken.get(key);
}
const tutorRow = (text) => (text ? `<div class="tline"><img class="face" src="${img(`f-${tutorNow()}`)}" alt=""><p><b>${esc(nameOf(tutorNow()))}</b>${esc(text)}</p></div>` : '');

/* ── 골라서 하는 1분: 골목 읽기 ── */
async function alley() {
  run += 1; endSet(false); // 1분 골목 읽기는 시간에 쫓긴 답이라 싣지 않는다(판을 열지 않는다)
  const day = Math.max(1, C.doneCount(state));
  const words = wordsUpTo(day, lang()), known = knownBefore(day + 1, 0, lang());
  const fronts = shuffle(Array.from({ length: Math.min(BUILT, Math.max(WEEK, day)) }, (_, i) => `sign${i + 1}`));
  fronts.forEach((k) => { new Image().src = img(PICS[k].src); });
  const opt = { bw: 332, yc: 190, sh: 322 };
  const mine = run;
  hud(`<button class="ic" data-x aria-label="${esc(t().close)}">${ICON.x}</button><div class="bar"><i></i></div>`);
  await until((ok) => {
    tone(false); scene('sign6', { ...opt, fresh: true }); shot.board.replaceChildren();
    const n = sheet(`<p class="say" style="font-size:32px">${esc(t().alley)}</p><p class="body" style="font-size:19px">${esc(t().alleyBody)}</p><div class="push"></div>${goButton(esc(t().alleyGo))}`);
    $('[data-go]', n).onclick = ok;
  });
  const end = now() + 60000;
  const bar = $('#hud .bar i');
  bar.style.transition = 'none'; bar.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: 60000, fill: 'forwards' });
  // 시간에 쫓긴 답이라 배움의 기록에는 싣지 않는다. 켠 간판 수만 바로 앞 기록과 견준다
  let lit = 0, k = 0, bag = [];
  while (now() < end && mine === run) {
    if (!bag.length) bag = shuffle(words);
    const word = bag.pop(), list = shuffle([word, ...nearSounds(word, words, lang(), known)]);
    const front = fronts[k % fronts.length]; k += 1;
    tone(false);
    scene(front, { ...opt, slide: k > 1, fresh: true });
    const w = put(word, { color: COLOR.cream });
    const got = await Promise.race([new Promise((r) => later(() => r('time'), Math.max(0, end - now()))), until((ok) => {
      const n = sheet(fourOf(list, (x) => soundOf(x, lang())), { fade: false });
      n.style.paddingBottom = `calc(20px + var(--sb))`;
      n.querySelectorAll('button').forEach((b) => { b.onclick = () => { const good = b.dataset.w === word; b.classList.add(good ? 'ok' : 'no'); n.querySelectorAll('button').forEach((x) => { x.disabled = true; if (!good && x.dataset.w === word) x.classList.add('ok'); }); ok(good); }; });
    })]);
    if (mine !== run) return;
    if (got === 'time') break;
    if (got) { lit += 1; play(word); w.all(COLOR.butter); w.el.classList.add('lit'); shot.cam.classList.remove('dim'); await sleep(430); } else { play(word); await sleep(820); }
  }
  if (mine !== run) return;
  const r = C.addAlley(state, { lit, day }, now()); state = r.state; save();
  play('earn');
  shot.cam.classList.remove('dim'); tone(true);
  const more = await until((ok) => {
    const n = sheet(`<p class="say" style="font-size:40px">${esc(t().alleyEnd(lit))}</p>${r.prev == null ? '' : `<p class="body" style="font-size:20px">${esc(t().alleyPrev(r.prev))}</p>`}<div class="push"></div>${goButton(esc(t().home))}<button class="txt" data-more>${esc(t().alleyMore)}</button>`);
    $('[data-go]', n).onclick = () => ok(false); $('[data-more]', n).onclick = () => ok(true);
  });
  if (more) { alley(); return; }
  home();
}

/* ── 걸음 파일에 건네는 도구 ── */
let walking = 0; // 지금 걷는 Day
const parting = new Set(); // 길을 나갈 때 닫을 것(마이크)
let mic = false;
// 방금 녹음한 소리를 들려준다
function playBlob(blob) {
  return new Promise((ok) => {
    const a = new Audio(URL.createObjectURL(blob)), end = (r) => { URL.revokeObjectURL(a.src); if (reel === a) reel = null; ok(r); }; // 앞 녹음이 멈추며 새 녹음의 자리를 비우지 않는다
    sound.stop(); reel?.pause(); reel = a;
    a.onended = () => end(true); a.onerror = () => end(false); a.onpause = () => { if (!a.ended) end(null); };
    a.play().catch(() => end(false));
  });
}
let reel = null;
const hush = () => { sound.stop(); reel?.pause(); };
const KIT = { within: (f) => within(f), COLOR, $, aim: () => aim(), aimOf, ask, askItem, calm, cap, dayOf: () => walking || C.doneCount(state), dim: () => dim, ear, el, esc, firstTime, fitLines, fitPx, growSheet, flash, fourOf, goButton, hush, icon: ICON, inkOn, keepMine: (key, value) => { state = C.keepMine(state, key, value); save(); }, lang, later, light, litOn,
  mic: (on) => { mic = on; }, nl, now, onLeave: (f) => parting.add(f), optOf, own, pick, play, playBlob, put, reveal, scene, sheet, shot, showHand, shuffle, sleep, speak, state: () => state, stopAt, t, told, tone, sender, until, warm: (keys) => sound.warm(keys) };

/* ── 하루 걷기 ── */
const STEP = { decode, write, reply: write, swap, ladder, stops, what: (d) => choose(d, 'what'), hear: (d) => choose(d, 'hear'), read: readFirst, name: nameStep, close: closeStep,
  ...moreSteps(KIT), ...streetSteps(KIT) };
// 걸음의 차례(5-4 차례 표). 다시 걷기는 모든 걸음이 더 하기 한 판이다
const orderAt = (day, k, again) => (again ? 'more' : orderOf(day, k, lang()));
// 판 길이: k번째 걸음부터 같은 차례로 이어지는 걸음들이 낼 수 있는 가장 많은 문항 수의 합(아침 길은 차례 수에 다시 만나기 몫 둘을 더한 값)
function lengthAt(day, k, again) {
  const steps = stepsOf(day, lang()), order = orderAt(day, k, again);
  let n = 0;
  for (let j = k; j < steps.length && orderAt(day, j, again) === order; j += 1) n += maxAsks(day, j, { lang: lang(), again });
  return n;
}
async function walk(day, { again = false } = {}) {
  const mine = (run += 1);
  endSet(false); // 앞서 그만둔 걷기의 판을 마침 없이 닫는다
  walking = day;
  const steps = stepsOf(day, lang());
  let k = again ? 0 : Math.min(C.stepOf(state, day), steps.length - 1);
  const parts = partsOf(day, lang());
  walkHud(parts, k);
  if (!k) startedAt = now();
  if (DAYS[day]?.street) { await loadAllPaths(); if (mine !== run) return; } // 거리의 낱말과 이름은 한 주 글자 밖이라, 앱을 열자마자 걸어도 글자가 빠지지 않게 모든 글자 모양을 먼저 받는다
  steps.slice(k).flatMap(([, d]) => [d?.pic, ...Object.values({ ...d?.fresh, ...d?.again })]).filter(Boolean).forEach((x) => { new Image().src = img(PICS[x].src); });
  await ready(steps[k]?.[1]?.pic); // 엔진이 서기 전에는 첫 문항을 내지 않는다(10초까지)
  if (mine !== run) return;
  for (; k < steps.length; k += 1) {
    const [kind, d] = steps[k], order = orderAt(day, k, again);
    if (span?.order !== order) startSet(order, lengthAt(day, k, again));
    else if (coach && !recordOn()) reconcile(); // 따라잡기가 실패한 뒤 다시 한다
    within = (f) => progress(parts, k + Math.max(0, Math.min(f >= 1 ? 1 : .94, f))); // 1은 그 걸음을 마친 자리(쉬어 가는 화면)
    await STEP[kind](d, { day, k, again, known: knownBefore(day, k, lang()), live: () => mine === run });
    if (mine !== run) return;
    progress(parts, k + 1);
    if (!again) state = C.reach(state, day, k + 1, now());
    // 다음 걸음의 차례가 다르거나 마지막 걸음이면 갚을 마침과 진도를 함께 저장하고 판을 닫는다(5-4)
    if (k + 1 >= steps.length || orderAt(day, k + 1, again) !== order) { await settleSet(); if (mine !== run) return; }
    else if (!again) save();
  }
  // Day 1을 처음 닫으면 익명 완료 집계 한 줄을 보낸다(synk.im에서 방문 집계를 허락한 브라우저만, 끊겼으면 다음에 열 때, lib/core-action.mjs)
  if (!again) { const first = !C.isDone(state, day); state = C.finish(state, day, now()); save(); sendFirstDayOne(day, first, { store: storage }); warmUrls(aheadUrls(day + 1)); }
  if (!again && day % WEEK === 0) { await lookBack(day); if (mine !== run) return; }
  // 지은 마지막 Day를 처음 닫으면 첫 거리부터 간판이 차례로 켜진다(장의 흐름 8, 한 번)
  if (!again && day === BUILT && firstTime(`end:${day}`)) { await glowStreets(); if (mine !== run) return; }
  // 계정 권유(D4) — Day 1, 7, 21을 처음 닫을 때 한 번씩. 손님이고, 이 기기에만 두기로 정한 책이 아니고, 자물쇠가 있는 브라우저일 때만
  if (!again && A.INVITE_ON && !acct && locks && C.inviteDue(state, day) && firstTime(`invite:${day}`)) { await invite(); if (mine !== run) return; }
  home({ justDone: again ? 0 : day });
}
// 거리 하나를 다 걸은 날, 튜터가 한 주를 한 장으로 돌아본다. 지은 마지막 Day면 간판 연출에 쓸 거리 그림을 이때 미리 풀어 둔다
const lookBack = (day) => until((ok) => {
  if (day === BUILT) streetPics().forEach(decodePic);
  const signs = Array.from({ length: WEEK }, (_, i) => signOf(day - WEEK + 1 + i, lang())), [small, big] = t2().look[day] ?? ['', ''], next = day < BUILT ? t2().lookNext[day] : '';
  hud('');
  const p = paper(`${tutorRow(tutorLine('week.card', day > WEEK ? HANGUL_WEEK_ONLY : []))}<p class="body soft" style="margin-top:30px">${esc(small)}</p><p class="say" style="font-size:37px;margin-top:4px">${esc(big)}</p><div class="wall signs">${signs.map((w, i) => `<button data-i="${i}" aria-label="${esc(w)}"></button>`).join('')}</div><div class="push"></div>${next ? `<p class="body" style="margin-bottom:14px">${esc(next)}</p>` : ''}${goButton(esc(t().next))}`);
  p.querySelectorAll('[data-i]').forEach((b, i) => { b.appendChild(ink(signs[i], 40, '#000000', { k: .25, pad: 3, s: .42 })); b.onclick = () => speak(signs[i]); });
  $('[data-go]', p).onclick = ok;
});

/* ── 지은 거리를 모두 걸은 날: 첫 거리부터 마지막 거리까지 간판이 앞에서부터 하나씩 켜진다 ──
   거리 사이는 자르기로 넘기고 화면을 밀거나 키우지 않는다. 거리 그림은 간판 일곱이 다 보이게 통째로 보인다(fit).
   움직임 줄이기에서는 한 거리의 간판을 한꺼번에 켜고 멈춘 채 보인다.
   어디든 누르거나 Enter, 빈칸, Esc를 치면 바로 끝난다(기다리던 시간을 깨운다). 거리 하나에 1.4초 안팎이다.
   손을 뗀 뒤에 끝나도록 누름(click)으로 받는다 — 누르는 순간(pointerdown)에 끝나면 떼는 손이 첫 화면의 단추를 누른다.
   연출이 시작된 뒤에 눌린(pointerdown) 누름만 센다 — 돌아보기의 「다음」 누름이 아직 퍼지는 중에 연출이 시작되므로, 그 누름이 위로 퍼져 와도 끝내지 않는다 */
// 거리 그림을 미리 풀어 둔다. 그림이 늦게 오면 간판 글만 검은 화면에 먼저 뜬다
const streetPics = () => Array.from({ length: streetOf(BUILT) }, (_, i) => (i ? `street${i + 1}` : 'street'));
const decoded = new Map();
const decodePic = (name) => {
  if (!decoded.has(name)) { const i = new Image(); i.src = img(PICS[name].src); decoded.set(name, i.decode().catch(() => {})); }
  return decoded.get(name);
};
async function glowStreets() {
  const mine = run, far = streetOf(BUILT), L = lang();
  let skip = false, armed = false, wake = () => {};
  const woke = new Promise((r) => { wake = r; });
  const stop = () => { skip = true; wake(); };
  const arm = () => { armed = true; }, tap = () => { if (armed) stop(); };
  const key = (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } };
  // 걷기를 버리고 다시 세우면(rebuild) 지운 타이머가 끝나지 않아 아래 finally에 닿지 못한다. 그때는 길을 나갈 때 닫을 것(parting)이 듣개를 뗀다
  const off = () => { el.removeEventListener('pointerdown', arm); el.removeEventListener('click', tap); removeEventListener('keydown', key, true); };
  el.addEventListener('pointerdown', arm); el.addEventListener('click', tap); addEventListener('keydown', key, true); parting.add(off);
  const wait = (p) => Promise.race([p, woke]);
  try {
    for (let st = 1; st <= far && !skip; st += 1) {
      const signs = signsOf(st), from = (st - 1) * WEEK, pic = st === 1 ? 'street' : `street${st}`;
      await wait(Promise.race([decodePic(pic), pause(800)])); // 보통은 돌아보기 동안 다 풀렸다. 못 받으면 0.8초 뒤 그대로 간다
      if (mine !== run) return;
      if (skip) break;
      hud(''); tone(false);
      scene(pic, { sh: 132, dim: false, fresh: true, fit: true, cut: true });
      const a = aimOf(pic, shot.opt);
      const words = signs.map(([l, top, w, h], i) => {
        const text = signOf(from + i + 1, L) ?? '', b = document.createElement('div');
        b.className = 'board'; b.setAttribute('aria-hidden', 'true');
        Object.assign(b.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
        const bw = (a.W * w) / 100, bh = (a.Hp * h) / 100, px = Math.min(bh * .82, (bw * .86) / (widthOf(text, 1000) / 1000));
        const lw = liveWord(text, px, { color: COLOR.cream, k: .3 });
        b.appendChild(lw.el); shot.cam.appendChild(b);
        return lw;
      });
      shot.board.remove();
      sheet(`<p class="say" style="font-size:30px" role="status">${esc(t2().streets[st])}</p>`);
      if (calm()) { words.forEach((lw) => { lw.all(COLOR.butter); lw.el.classList.add('lit'); }); await wait(pause(1200)); }
      else {
        for (const lw of words) { await wait(sleep(150)); if (mine !== run || skip) break; lw.all(COLOR.butter, { pop: true }); lw.el.classList.add('lit'); }
        if (!skip) await wait(sleep(380));
      }
      if (mine !== run) return;
    }
  } finally { off(); parting.delete(off); }
}

/* ── 이미 읽을 줄 아는 사람: 간판 다섯을 읽어 보이면 여덟째 날을 연다 ── */
const PROOF = [['한국어', 'cheer'], ['편의점', 'store'], ['떡볶이', 'bunsik'], ['화장실', 'restroom'], ['예약', 'reserve']];
async function proof() {
  const mine = (run += 1), L = lang(), words = wordsUpTo(WEEK, L), known = knownBefore(WEEK + 1, 0, L);
  endSet(false);
  walkHud([PROOF.length], 0);
  await ready(); if (mine !== run) return;
  startSet('check', PROOF.length);
  let right = 0;
  for (const [i, [word, pic]] of PROOF.entries()) {
    tone(false);
    scene(pic, { ...optOf(pic, 318), slide: i > 0, fresh: true });
    const w = put(word, { color: inkOn() }), q = ask('read', word, 'single-choice'), list = shuffle([word, ...nearSounds(word, words, L, known)]);
    const good = await until((ok) => {
      const n = sheet(`<p class="say" style="font-size:24px">${nl(t().what)}</p>${fourOf(list, (x) => soundOf(x, L))}`);
      n.style.paddingBottom = 'calc(8px + var(--sb))';
      n.querySelectorAll('.four button').forEach((b) => { b.onclick = async () => {
        const hit = b.dataset.w === word;
        q.answer({ correct: hit, selected: b.dataset.w, right: word });
        n.querySelectorAll('.four button').forEach((x) => { x.disabled = true; x.classList.add(x.dataset.w === word ? 'ok' : 'no'); });
        play(word);
        if (hit) { w.all(litOn(), { pop: true }); shot.cam.classList.remove('dim'); }
        await sleep(hit ? 820 : 1300); ok(hit);
      }; });
    });
    if (mine !== run) return;
    right += good ? 1 : 0; progress([PROOF.length], i + 1);
  }
  const yes = right >= PROOF.length - 1;
  if (yes) state = C.openAfter(state, WEEK);
  await settleSet(); if (mine !== run) return;
  if (yes) play('achieve');
  tone(yes);
  await until((ok) => {
    const n = sheet(`<p class="say" style="font-size:36px">${esc(yes ? t2().proofYes : t2().proofNo)}</p><p class="body" style="font-size:19px">${esc(yes ? t2().proofYesBody : t2().proofNoBody)}</p>${goButton(esc(t().go(yes ? WEEK + 1 : 1)), 'data-go', 'push')}`);
    $('[data-go]', n).onclick = ok;
  });
  walk(yes ? WEEK + 1 : 1);
}

/* ── 돌아온 날: 사흘 넘게 쉬었으면 아는 것 여섯부터 만난다. 밀린 수는 세지 않는다 ── */
const COMEBACK = 6;
async function comeback() {
  const mine = (run += 1), day = C.doneCount(state), L = lang(), onTurn = (k) => progress([COMEBACK], k);
  endSet(false);
  walking = day + 1;
  walkHud([COMEBACK], 0);
  await ready(); if (mine !== run) return;
  startSet('return', COMEBACK + 2); // 차례 수에 다시 만나기 몫 둘(5-4)
  if (day > WEEK) await STEP.recall({ n: COMEBACK, onTurn }, { day: day + 1 });
  else {
    const maps = Array.from({ length: day }, (_, i) => stepsOf(i + 1, L).find(([k]) => k === 'morning')?.[1]).filter(Boolean);
    await STEP.morning({ fresh: Object.assign({}, ...maps.map((m) => m.fresh)), again: Object.assign({}, ...maps.map((m) => m.again)), order: 'return', onTurn }, { day: day + 1, known: knownBefore(day + 1, 0, L) });
  }
  if (mine !== run) return;
  state = C.touch(state, now());
  await settleSet(); if (mine !== run) return;
  play('achieve');
  await flash(t2().backDone, '');
  if (mine === run) home();
}
function leave() { run += 1; timers.forEach(clearTimeout); timers.clear(); hush(); parting.forEach((f) => f()); parting.clear(); endSet(false); home(); }

/* ── 첫 화면과 길 ── */
function title() {
  run += 1;
  tone(false);
  const L = lang();
  document.documentElement.lang = L; el.lang = L;
  // 로그인한 채 진도가 없는 첫 화면(이 앱 기록을 비운 뒤나 빈 계정)에서도 설정으로 계정을 보고 로그아웃할 수 있게 설정 단추를 둔다(GPT 화면 GB3).
  // 진도가 있는 홈처럼 언어는 설정 안에서 바꾼다 — 휴대폰 폭에서 언어 단추 둘과 설정 단추가 한 줄에 들지 않아 낱말이 끊긴다.
  hud(`<b class="brand">SYNK HANGUL 365</b>${acct ? `<div style="flex:1"></div><button class="ic" data-set aria-label="${esc(t().settings)}">${ICON.set}</button>` : `<div class="lang" role="group" aria-label="${esc(t().language)}">${[['mn', 'Монгол'], ['en', 'English']].map(([v, n]) => `<button data-l="${v}" aria-pressed="${L === v}">${n}</button>`).join('')}</div>`}`);
  const set = $('#hud [data-set]'); if (set) set.onclick = settings;
  scene('sign1', { bw: 356, yc: 142, sh: 250, low: true });
  put(signOf(1, L), { color: offOf('sign1') });
  const intent = inapp?.android ? chromeIntentOf(location.href) : null;
  const note = !inapp ? '' : `<div class="inapp" role="note"><p>${esc(intent ? t().inapp : `${t().inapp} ${t().inappIos}`)}</p>${intent ? `<a class="txt" href="${esc(intent)}">${esc(t().inappChrome)}</a>` : ''}<button class="txt" data-copy>${esc(t().inappCopy)}</button></div>`;
  const resume = A.INVITE_ON && !acct && locks && A.linkedAt(storage) != null;
  const go = resume ? `${goButton(esc(ta().resume), 'data-login', 'push')}<button class="txt" data-go>${esc(ta().guest)}</button>` : goButton(esc(t().start), 'data-go', 'push');
  const n = sheet(`<p class="say" style="font-size:33px;line-height:1.08;margin-top:-34px">${nl(t().title)}</p>${go}${BUILT > WEEK ? `<button class="txt" data-can>${esc(t2().can)}</button>` : ''}${note}`);
  // 앱 안 브라우저 안내는 첫 화면에 실제로 붙인 뒤에야 보였다고 적는다(글꼴을 기다리다 닫으면 다음에 다시 뜬다)
  if (inapp && !state.shown.includes('inapp')) { state = C.markShown(state, 'inapp'); save(); }
  const copy = $('[data-copy]', n); if (copy) copy.onclick = copyLink;
  const can = $('[data-can]', n); if (can) can.onclick = () => { sound.unlock(); proof(); };
  el.querySelectorAll('[data-l]').forEach((b) => { b.onclick = () => { state = C.setPref(state, 'language', b.dataset.l); save(); title(); }; });
  $('[data-go]', n).onclick = () => { sound.unlock(); walk(1); };
  const li = $('[data-login]', n); if (li) li.onclick = () => { sound.unlock(); login(); };
}
// 설정 단추(오른쪽 20px 안쪽의 44px 네모)와 겹치는 간판이 있으면, 그 간판 윗변이 단추 아래로 내려오려면 사진을 몇 px 내려야 하는지
// 거리가 둘 넘게 열려 거리 이름 줄이 위에 서면(all) 위쪽 띠 전체를 본다
const underHud = (a, signs, all = false) => {
  const x1 = dim.bleed + 370, x0 = all ? dim.bleed : x1 - 44, y1 = dim.st + 52;
  let need = 0;
  (Array.isArray(signs) ? signs : signsOf(1)).forEach(([l, top, w, h]) => {
    const sx = a.x + (l / 100) * a.W, sy = a.y + (top / 100) * a.Hp;
    if (sx + (w / 100) * a.W > x0 && sx < x1 && sy + (h / 100) * a.Hp > dim.st && sy < y1) need = Math.max(need, y1 + 4 - sy);
  });
  return need;
};
// 이레 막대는 달력이다. 칸 아래에 요일을 달고, 오늘(맨 오른쪽)만 진하게 쓴다
const weekdays = () => { const t0 = Date.parse(C.dateOf(now())); return Array.from({ length: 7 }, (_, i) => t().weekdays[new Date(t0 - (6 - i) * 86400000).getUTCDay()]); };
// 다음 거리가 열리는 날(NEXT_STREET, YYYY-MM-DD)을 화면 언어로 적는다
const nextText = () => { const [, m, d] = NEXT_STREET.split('-').map(Number); return t2().nextOn(t2().dateOf(m, d)); };
const daysAway = () => { const last = state.dates.at(-1); return last ? Math.round((Date.parse(C.dateOf(now())) - Date.parse(last)) / 86400000) : 0; };
function home({ justDone = 0, street = null } = {}) {
  run += 1; walking = 0;
  const done = C.doneCount(state), cur = C.currentDay(state, BUILT), L = lang();
  document.documentElement.lang = L; el.lang = L;
  if (!done && !C.stepOf(state, 1)) { title(); return; }
  tone(false);
  // 거리가 둘 넘게 열렸으면 앞뒤 거리로 걸어가 볼 수 있다
  const D = cur ?? done, far = streetOf(D), st = street ?? streetOf(justDone || D), signs = signsOf(st), from = (st - 1) * WEEK;
  const way = (icon, to, label) => `<button class="ic" data-st="${to}" aria-label="${esc(label)}"${to >= 1 && to <= far ? '' : ' disabled'}>${ICON[icon]}</button>`;
  hud(`${far > 1 ? `<div class="way">${way('back', st - 1, t2().prev)}<b>${esc(t2().streets[st])}</b>${way('on', st + 1, t2().after)}</div>` : ''}<div style="flex:1"></div><button class="ic" data-set aria-label="${esc(t().settings)}">${ICON.set}</button>`);
  $('#hud').querySelectorAll('[data-st]').forEach((b) => { b.onclick = () => home({ street: Number(b.dataset.st) }); });
  $('[data-set]').onclick = settings;
  const away = done > 1 && cur && daysAway() > 3;
  const line = tutorLine(justDone ? 'day.close' : !cur ? 'idle' : daysAway() > 3 ? 'day.return' : 'day.open');
  const sh = (line ? 314 : 262) + (cur ? 0 : 12); // 요일 줄 18px를 더한 판 높이. 더 길면 sheet()가 늘리고 다시 맞춘다
  const pic = st === 1 ? 'street' : `street${st}`;
  scene(pic, { bw: 430, yc: 0, sh, dim: false, fresh: true });
  // 길 전체에서 오늘 간판이 보이는 높이로 맞춘다
  const today = signs[(justDone && st === streetOf(justDone) ? justDone : st === far ? D : from + 4) - from - 1], [, sy] = today;
  const a = aimOf(pic, shot.opt), at = (y) => y + a.Hp / 2 - (sy / 100) * a.Hp;
  shot.opt.yc = at((dim.H - sh) * .52); shot.opt.yd = at(dim.H * .48);
  shot.opt.hud = signs; // 설정 단추 밑에 간판이 깔리지 않게(aimOf). 보이는 거리의 간판 자리를 넘긴다
  shot.opt.hudAll = far > 1; // 거리 이름 줄이 서면 그 밑에도 간판이 깔리지 않게
  shot.opt.keep = today; // 그래도 오늘 간판은 판에 가리지 않게
  aim(true);
  // 읽을 줄 아는 낱자는 아직 안 간 간판에서도 크림색으로 선다. 한 주를 마치면 모든 낱자를 안다
  const upto = Math.min(done, WEEK), known = upto ? knownBefore(upto, stepsOf(upto, L).length, L) : new Set();
  signs.forEach(([l, top, w, h], i) => {
    const day = from + i + 1, text = signOf(day, L) ?? '';
    const b = document.createElement('button');
    b.className = 'board'; b.setAttribute('aria-label', `${t().day(day)} ${text}`);
    Object.assign(b.style, { left: `${l}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` });
    const bw = (a.W * w) / 100, bh = (a.Hp * h) / 100, px = Math.min(bh * .82, (bw * .86) / (widthOf(text, 1000) / 1000));
    const on = C.isDone(state, day);
    const lw = liveWord(text, px, { color: on && day !== justDone ? COLOR.butter : (i, p) => (known.has(unitOf(split([...text][i])[p], p)) ? COLOR.cream : unreadOf(day)), k: .3 });
    if (on) { lw.el.classList.add('lit'); if (day === justDone) later(() => { lw.all(COLOR.butter, { pop: true }); speak(text); }, 700); }
    b.appendChild(lw.el);
    b.onclick = () => { if (on) walk(day, { again: true }); else if (day === cur || day <= done) walk(day); else toast(day > BUILT ? t().soon : t().go(cur)); };
    shot.cam.appendChild(b);
  });
  shot.board.remove();
  const r = C.rhythm(state, now());
  const days = Math.max(1, r.total), resume = cur && C.stepOf(state, cur) > 0;
  const n = sheet(away ? `${tutorRow(line)}<p class="say" style="font-size:30px;margin-top:14px">${esc(t2().back)}</p><p class="body" style="margin-top:6px;font-size:17px">${esc(t2().backBody)}</p>${goButton(esc(t2().backGo), 'data-go', 'push')}` :
    `${tutorRow(line)}<div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:${line ? 14 : 2}px"><p class="say" style="font-size:30px">${esc(cur ? t().day(cur) : t().studied(days))}</p>${cur ? `<p class="mono soft" style="flex:none">${esc(t().studied(days))}</p>` : ''}</div>${cur ? '' : `<p class="body soft" style="margin-top:4px;font-size:16px">${esc(NEXT_STREET ? nextText() : t().soon)}</p>`}<div class="week" style="margin-top:14px" aria-hidden="true">${r.week.map((x) => `<i class="${x ? 'on' : ''}"></i>`).join('')}</div><div class="wd" aria-hidden="true">${weekdays().map((d, i) => `<b${i === 6 ? ' class="now"' : ''}>${esc(d)}</b>`).join('')}</div>${cur ? '' : `<p class="body topik">${esc(t2().topik)} <a href="${TOPIK_BASIC}" target="_blank" rel="noopener">${esc(t2().topikGo)}</a></p>`}<div class="push" style="min-height:18px"></div>${cur ? goButton(esc(resume ? t().resume : t().go(cur))) : goButton(esc(t().alley), 'data-alley')}${done ? (cur ? `<button class="txt" data-alley>${esc(t().alley)}</button>` : '') : ''}`);
  const go = $('[data-go]', n); if (go) go.onclick = () => (away ? comeback() : walk(cur));
  const al = $('[data-alley]', n); if (al) al.onclick = alley;
}

/* ── 설정 ── */
const SAMPLE = { noya: 'open.n11', yuzu: 'open.y05' };
function settings() {
  run += 1;
  tone(true);
  hud(`<button class="ic" data-x aria-label="${esc(t().close)}">${ICON.x}</button>`);
  let sure = false, busy = false, drawn = false;
  const draw = () => {
    // 다시 그려도 보던 자리를 지킨다. 처음 그릴 때만 맨 위에서 연다(Fable 화면 F1)
    const top = drawn ? $('#over .page')?.scrollTop ?? 0 : 0;
    drawn = true;
    const T = t();
    const seg = (name, value, list) => `<p class="body" style="margin:26px 0 8px;font-weight:700">${esc(name)}</p><div class="two" style="grid-template-columns:repeat(${list.length},1fr)">${list.map(([k, v, label]) => `<button class="go ghost" data-k="${k}" data-v="${v}" aria-pressed="${value === v}" style="min-height:52px;padding:0 12px;font-size:16px;line-height:1.15;${value === v ? 'background:#000!important;color:#fff' : ''}">${esc(label)}</button>`).join('')}</div>`;
    // 튜터는 얼굴로 고르고, 고른 튜터가 제 말투로 한마디 한다
    const who = state.prefs.tutor, say = LINES?.lines['day.open'][who]?.find((x) => x.id === SAMPLE[who]);
    const tutors = `<p class="body" style="margin:26px 0 8px;font-weight:700">${esc(T.tutor)}</p><div class="faces">${['both', 'noya', 'yuzu'].map((v) => `<button data-k="tutor" data-v="${v}" aria-pressed="${who === v}"><img src="${img(`f-${v}`)}" alt=""><b>${esc(T.friends[v] ?? T.both)}</b></button>`).join('')}</div><p class="body" style="margin-top:12px;min-height:47px">${esc(say?.[lang()] ?? (who === 'both' ? T.turns : ''))}</p>`;
    const TA = ta();
    const account = acct
      ? `<p class="body" style="margin:26px 0 8px;font-weight:700">${esc(TA.account)}</p>${acct.email ? `<p class="body soft">${esc(TA.signedInAs(acct.email))}</p>` : ''}<button class="txt" data-signout style="margin-top:6px">${esc(TA.signOut)}</button>`
      : A.INVITE_ON && locks && !state.kept ? `<p class="body" style="margin:26px 0 8px;font-weight:700">${esc(TA.account)}</p><button class="txt" data-login style="margin-top:6px">${esc(TA.saveToAccount)}</button>` : '';
    const p = paper(`<p class="say" style="font-size:32px">${esc(T.settings)}</p>${seg(T.language, lang(), [['language', 'mn', 'Монгол'], ['language', 'en', 'English']])}${seg(T.motion, state.prefs.reduceMotion, [['reduceMotion', 'system', T.motionSystem], ['reduceMotion', 'on', T.motionOn]])}${tutors}${account}<div class="push"></div>${behind ? `<p class="body soft" style="margin-bottom:12px">${esc(T.wipeBusy)}</p>` : sure ? `<p class="body${busy ? ' soft' : ''}" style="margin-bottom:12px"${busy ? ' role="status"' : ''}>${esc(busy ? T.wipeWorking : acct ? TA.wipeAccountAsk : T.wipeAsk)}</p><div class="two"><button class="go ghost" data-no>${esc(T.no)}</button><button class="go" data-yes>${esc(T.yes)}</button></div>` : `<button class="txt" data-wipe>${esc(T.wipe)}</button>`}`);
    // 비우는 동안은 설정 단추와 확인 단추, 머리 줄의 닫기(Esc도 이 단추를 누른다)를 모두 막고 「지우는 중」을 보인다(다시 그려도 막힌 채로 둔다)
    p.scrollTop = top;
    if (busy) p.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const x = $('#hud [data-x]'); if (x) x.disabled = busy;
    p.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { state = C.setPref(state, b.dataset.k, b.dataset.v); save(); el.classList.toggle('rm', calm()); draw(); }; });
    const on = (q, f) => { const b = $(q, p); if (b) b.onclick = f; };
    // 확인을 열면 물음과 두 단추가 보이는 자리로 판을 민다. 계정 줄이 더해진 판은 화면보다 길어 단추가 접힘 아래에 남는다(Fable 화면 F1)
    on('[data-wipe]', () => {
      sure = true; draw();
      const page = $('#over .page'), yes = page && $('[data-yes]', page);
      yes?.closest('.two')?.previousElementSibling?.scrollIntoView({ block: 'nearest' });
      yes?.scrollIntoView({ block: 'nearest' });
    });
    on('[data-login]', () => { login(); });
    // 로그아웃을 누르면 열려 있던 비우기 확인은 닫는다. 로그아웃하는 동안 「지우는 중」을 보이지 않는다(GPT 화면 GB11)
    on('[data-signout]', async () => { if (busy || !acct) return; busy = true; sure = false; draw(); await signOut(); busy = false; });
    on('[data-no]', () => { sure = false; draw(); });
    // 이 앱만 비운다(개정안 5-6): 바닥을 먼저 올려 지난 차례의 칸을 지우고, 엔진에서 이 앱의 기록을 지운 뒤 다시 선다.
    // 저장이 막혔거나 탭 사이의 자물쇠가 없는 브라우저, 엔진이 서지 않았을 때는 아무것도 지우지 않고 까닭을 알린다
    on('[data-yes]', async () => {
      if (busy) return;
      // 로그인을 이어 둔 계정은 그 계정의 이 앱 기록을 비운다(D7): 계정 코치로 서버부터 비우고 이 기기의 그 계정 몫을 지운 뒤 새 세대로 다시 선다.
      // 서버는 비웠는데 이 기기 몫이 남았으면 「마저 지우는 중」을 알리고, 다음에 열 때 계정 코치가 같은 세대로 마저 지운다
      if (acct) {
        busy = true; draw();
        const mine = run, keep = lang(), who = acct;
        endSet(false);
        if (!coach) await Promise.race([coaching ?? Promise.resolve(), pause(COACH_WAIT)]);
        let r = { ok: false, why: 'server' };
        if (acct === who && coach?.capabilities?.()?.appReset === true) { try { r = await A.clearAccountApp(env, who, coach, { settle: settleWith() }); } catch (e) { console.warn(e); } }
        busy = false;
        if (acct !== who) return;
        if (r.ok || r.why === 'device') {
          rebuild(r.gen);
          state = C.setPref(state, 'language', keep); save();
          toast(r.ok && r.guest ? TA.wipeAccountDone : TA.wipeAccountPending);
          return;
        }
        if (mine === run) { sure = false; draw(); toast(r.why === 'moving' ? TA.movingElsewhere : t().wipeFail); }
        return;
      }
      // 앞선 비우기를 엔진이 아직 마저 지우는 중이면 다시 비우지 않고 그 안내를 보인다
      if (behind) { sure = false; draw(); return; }
      busy = true; draw();
      const mine = run, keep = lang(), from = atTurn; // from: 손님이 확인한 때 보던 차례(그사이 다른 탭이 비웠으면 다시 비우지 않는다)
      endSet(false);
      const idb = typeof indexedDB !== 'undefined' && indexedDB !== null;
      if (idb && durable && locks && !coach) { // 코치가 서 있지 않으면 먼저 세운다(다시 세우기까지 모두 합쳐 10초까지)
        const end = Date.now() + COACH_WAIT;
        await Promise.race([coaching ?? Promise.resolve(), pause(COACH_WAIT)]);
        if (!coach && settled) await Promise.race([(coaching = openCoach()), pause(end - Date.now())]);
      }
      if (behind) { busy = false; if (mine === run) { sure = false; draw(); } return; }
      const r = await C.clearApp({ storage, durable, locks, idb }, coach, from, settleWith());
      busy = false;
      if (!r.ok && r.why === 'moved') { // 다른 탭이 먼저 비웠다. 대조로 그 차례에 다시 서고(새 코치의 대조까지 10초 안에서 기다린다), 비운 것을 알린다
        if (mine === run) { sure = false; draw(); }
        const end = Date.now() + COACH_WAIT;
        await reconcile();
        await Promise.race([coaching ?? Promise.resolve(), pause(end - Date.now())]);
        // 엔진이 있는 기기에서는 대조가 엔진의 비운 자리를 확인한 때만(checked) 연습 기록까지 지웠다고 알린다. 확인하지 못했으면(코치가 10초 안에
        // 서지 않았다) 다음에 열 때 따라잡기가 마저 지우므로 「마저 지워진다」로 알린다
        toast(behind || (idb && checked == null) ? t().wipePending : t().wipeElsewhere);
        return;
      }
      if (!r.ok) {
        console.warn('비우지 못했다', r.why);
        if (mine === run) { sure = false; draw(); toast(r.why === 'moving' ? ta().movingElsewhere : r.why === 'no-storage' ? t().wipeNoStorage : r.why === 'unsupported' ? t().wipeUnsupported : r.why === 'no-engine' || r.why === 'no-point' ? t().wipeOffline : t().wipeFail); }
        return;
      }
      // 새 차례의 칸으로 다시 선다. 화면 언어는 그대로 둔다. 엔진 쪽이 남았으면 따라잡기가 끝날 때까지 설정의 비우기 자리가 그것을 알린다
      rebuild(r.turn);
      if (r.engine === 'pending') behind = true;
      state = C.setPref(state, 'language', keep); save();
      // 이은 기기에서 세션 없이 비웠으면 이 기기 몫만 지운 것이다(F5). 계정 기록은 로그인한 뒤 지운다
      toast(A.linkedAt(storage) != null ? ta().wipeDeviceOnly : r.engine === 'pending' ? t().wipePending : t().wipeDone);
    });
  };
  draw();
}

/* ── SYNK ID로 이어 쓰기(계정 잇기 설계 D3 · D4 · D5 · D7, docs/디자인/몽글앱_계정잇기_20261218/README.md) ── */
// 열 때 손님 책 이름 정하기(D5 「책」) — 자물쇠 안에서 옮기다 만 책을 먼저 가리고, 칸에 문서가 없거나 이름 없는 문서면 새 이름을 적는다.
// 옮기다 만 책을 가리려면 엔진 꼬리를 읽어야 해서, 엔진이 서기 전이면 그 책에는 쓰지 않고(bookPending) 코치가 선 뒤 한 번 더 한다
let bookPending = false;
async function nameBook({ early = false } = {}) {
  if (acct || !locks) return;
  const turn = atTurn;
  const r = await C.openBook({ storage, locks }, turn, settleWith());
  if (acct || turn !== atTurn) return;
  bookPending = r.why === 'moving';
  if (r.why) return;
  if (r.moved) { // 닫힌 탭이 옮기기로 정한 책을 마저 넘겼다 — 새 책으로 선다
    toast(ta().movedElsewhere);
    if (early) { state = r.doc; base = r.doc; book = r.doc.book; if ($('.week')) home(); } else rebuild(atTurn);
    return;
  }
  state = C.merge(r.doc, state, base); base = r.doc; book = r.doc.book;
  if (!early && book && typeof coach?.setBook === 'function') { try { coach.setBook(book); } catch (e) { console.warn(e); } }
}
// 다른 탭이 이 손님 책을 계정으로 옮겨 손님 칸에 새 책이 섰다(D5 「낡은 탭」) — 기록을 멈추고 새 책으로 첫 화면을 연다
function movedAway() {
  if (acct) return;
  const d = C.load(storage, atTurn);
  if (!d.book || d.book === book) return;
  rebuild(atTurn);
  toast(ta().movedElsewhere);
}
// SYNK ID 로그인으로 간다(D2). 이 기기에 「다시 확인」 표시가 있으면 계정 화면이 다시 로그인 길로 보낸다(D3)
async function login() {
  const kit = await loadKit();
  const config = kit ? await kit.loadConfig().catch(() => null) : null;
  if (!config) { toast(ta().offline); return; }
  try { location.assign(await kit.startMongleLogin({ config, storage: tabStore, local: storage })); } catch (e) { console.warn(e); toast(ta().offline); }
}
// 이 탭에 세션이 있으면 계정을 읽어 어디로 열지 정한다(D3 · D4). 세션이 없거나 계정을 못 읽으면 손님으로 쓰고 다음에 열 때 다시 본다
let starting = null;
function startAccount() {
  if (starting) return starting;
  starting = (async () => {
    const r = await A.openSession(env);
    if (r.mode === 'lost') toast(ta().relogin);
    else if (r.mode === 'consent') accountNote(r.who, r.link, 'consent');
    else if (r.mode === 'sync-off') accountNote(r.who, r.link, 'off');
    else if (r.mode === 'account') await enterAccount(r.who, r.link);
  })().catch((e) => console.warn(e)).finally(() => { starting = null; });
  return starting;
}
// 로그인을 이어 둔다(D3 · D6 「열 때의 차례」) — 서버의 세대와 문서를 먼저 읽어 그 계정 칸을 맞춘 뒤 그 칸과 계정 코치로 다시 서고, 계정 칸을 올린다.
// 받기가 안 되면 잇지 않고 손님처럼 쓴다
async function enterAccount(who, handle) {
  const r = await A.link(env, who, handle, settleWith());
  if (!r.ok) {
    // 이미 계정으로 선 탭이 판이 올라 다시 잇다 실패하면 계정 모드를 정리한다. 끊긴 것이면 지금 업로더를 그대로 두어 다음 올리기가 다시
    // 읽게 한다(카본 화면 B3)
    if (acct) {
      if (r.why === 'auth') await lostSession(); else if (r.why === 'signed-out') leaveAccount(); else if (r.why === 'off') await turnOff();
      return;
    }
    if (r.why === 'auth') { await A.sessionLost(env, who.id, handle); toast(ta().relogin); } else if (r.why === 'off') accountNote(who, handle, 'off');
    // 계정을 읽는 사이 다른 탭이 로그아웃했다. 이 세션은 그 앞의 것이라 지우고 폐기를 부르며 손님으로 이어 간다(GPT 화면 GA3)
    else if (r.why === 'signed-out') await A.dropStale(env, who, handle);
    return;
  }
  up?.stop();
  acct = { ...who, cleared: r.clearedRevision }; link = handle;
  up = A.uploader(env, who, handle, () => atTurn, { onGen: () => setTimeout(recheckGen, 0), onOff: () => setTimeout(recheckAccount, 0), onAuth: () => setTimeout(lostSession, 0), onDoc: serverDoc });
  await rebuild(r.gen);
  if (acct?.id !== who.id) return;
  up.kick({ now: true });
  await offerMove();
}
// 올리다 서버 문서와 합쳤다(D6) — 이 탭이 그 뒤로 바꾼 것은 두고 합친 문서를 새 바탕으로 삼는다
function serverDoc(doc) {
  if (!acct || C.readFloor(storage, acct.id) !== atTurn) return;
  state = C.merge(doc, state, base); base = doc;
}
// 돌아옴 물음(D5 「언제 묻나」) — 정하지 않은 손님 책이 있으면 요약을 보이고 묻는다. 자물쇠가 없거나 엔진이 이 개정을 모르면 묻지 않고 다음에 본다
async function offerMove() {
  if (!acct || !locks || !coach || !canMove(coach)) return false;
  const turn = C.readFloor(storage), doc = C.load(storage, turn), c = coach;
  if (!C.undecided(doc)) return false;
  let read = null;
  try { read = await c.books(); } catch (e) { console.warn(e); return false; }
  const sum = acct && c === coach ? A.summaryOf(doc, read?.current, acct, atTurn) : null;
  if (!sum) return false;
  askMove(sum, turn);
  return true;
}
// 이 기기의 손님 기록을 요약하고 옮길 계정을 가린 이메일로 함께 보인다. 답은 책 전체에 대한 둘이다(옮기기, 이 기기에만 두기)
function askMove(sum, turn) {
  run += 1;
  tone(true);
  hud(`<button class="ic" data-x aria-label="${esc(t().close)}">${ICON.x}</button>`);
  let keeping = false, busy = false;
  const draw = () => {
    const T = ta();
    const facts = [sum.day >= 1 ? T.moveDay(sum.day) : T.moveStarted, sum.name ? T.moveName : null].filter(Boolean);
    const p = paper(`<p class="say" style="font-size:30px">${esc(T.moveAsk)}</p><p class="body" style="margin-top:16px;font-weight:700">${esc(facts.join(', '))}</p>${sum.email ? `<p class="body soft" style="margin-top:8px">${esc(T.moveTo(sum.email))}</p>` : ''}<div class="push"></div>${keeping
      ? `<p class="body" style="margin-bottom:12px">${esc(T.keepAsk)}</p><div class="two"><button class="go ghost" data-back>${esc(T.back)}</button><button class="go" data-keepyes>${esc(T.keepYes)}</button></div>`
      : `<div class="two"><button class="go ghost" data-keep>${esc(T.keep)}</button><button class="go" data-move>${esc(T.move)}</button></div>`}`);
    if (busy) p.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const x = $('#hud [data-x]'); if (x) x.disabled = busy;
    const on = (q, f) => { const b = $(q, p); if (b) b.onclick = f; };
    on('[data-keep]', () => { keeping = true; draw(); });
    on('[data-back]', () => { keeping = false; draw(); });
    // 다시 요약해 묻는다(요지가 바뀌었다). 이미 정해진 책이면 묻지 않고 길로 돌아간다. 옮기기가 받은 서버 세대가 이 탭의 세대와 다르면(다른
    // 기기가 비웠다) 그 세대로 먼저 다시 선 뒤 묻는다 — 그러지 않으면 같은 옛 세대로 요약해 「다시 보여 드려요」만 되풀이된다(Fable 화면 F3)
    const again = async (gist) => {
      if (Number.isSafeInteger(gist?.gen) && gist.gen !== atTurn) {
        const who = acct;
        await recheckGen(); await Promise.race([Promise.resolve(coaching).catch(() => null), pause(10000)]); // 엔진이 서기를 10초까지 기다린다
        if (acct !== who) return;
      }
      home(); if (await offerMove()) toast(ta().changed);
    };
    on('[data-move]', async () => {
      if (busy || !acct) return;
      busy = true; draw();
      const who = acct, c = coach;
      let r;
      try { r = await A.moveBook(env, who, link, turn, sum.gist, { guest: null, account: c && canMove(c) ? c : null }, settleWith()); } catch (e) { console.warn(e); r = { ok: false, why: 'failed' }; }
      busy = false;
      if (acct !== who) return;
      if (r.ok) {
        const doc = C.load(storage, atTurn, ns());
        state = C.merge(doc, state, base); base = doc;
        home();
        toast(r.moved ? ta().moved : ta().moving);
        up?.kick({ now: true });
        return;
      }
      if (r.why === 'changed') { await again(r.gist); return; }
      // 다른 탭이 로그아웃했다. 이 탭도 그 알림으로 손님으로 돌아가니 물음만 닫는다(GPT 화면 GA4)
      if (r.why === 'signed-out') { home(); return; }
      draw();
      toast(r.why === 'offline' ? ta().offline : r.why === 'moving' ? ta().movingElsewhere : ta().moveFail);
    });
    on('[data-keepyes]', async () => {
      if (busy) return;
      busy = true; draw();
      let r;
      try { r = await C.keepBook({ storage, locks }, turn, A.withoutGen(sum.gist), settleWith()); } catch (e) { console.warn(e); r = { ok: false, why: 'moving' }; }
      busy = false;
      if (r.ok || r.why === 'empty' || r.why === 'unsupported') { home(); return; }
      if (r.why === 'changed') { await again(); return; }
      draw();
      toast(ta().movingElsewhere);
    });
  };
  draw();
}
// 학습 기록 저장이 꺼진 계정(D4) — 「저장하기」는 동의를 켜고 잇는다. 「나중에」와 learningSync가 꺼진 계정은 로그인을 이어 두지 않고 손님으로 이어 간다.
// 두 안내 아래의 작은 줄은 켜져 있던 동안 이 계정에 올라간 이 앱 기록을 지운다(손님 책은 지우지 않는다)
function accountNote(who, handle, kind) {
  run += 1;
  tone(true);
  hud('');
  // 이 안내가 떠 있는 동안 다른 탭이 로그아웃하면 이 세션도 그 앞의 것이라 함께 정리한다(storage 알림이 본다, GPT 화면 GB4)
  noting = { who, handle, run };
  let busy = false, sure = false;
  const draw = () => {
    const T = ta();
    const head = kind === 'consent' ? `<p class="say" style="font-size:30px">${esc(T.consent)}</p><p class="body" style="margin-top:14px">${esc(T.consentBody)}</p>` : `<p class="say" style="font-size:28px">${esc(T.syncOff)}</p>`;
    const act = kind === 'consent' ? `<div class="two"><button class="go ghost" data-later>${esc(T.notNow)}</button><button class="go" data-yes>${esc(T.consentYes)}</button></div>` : goButton(esc(T.ok), 'data-later');
    // 계정에 남은 이 앱 기록 지우기는 어느 계정의 무엇을 지우는지 보이고 한 번 더 묻는다. 설정의 계정 비우기와 같은 글과 단추다(GPT 화면 GB6)
    const clear = sure
      ? `${who.email ? `<p class="body soft" style="margin-bottom:8px">${esc(T.signedInAs(who.email))}</p>` : ''}<p class="body${busy ? ' soft' : ''}" style="margin-bottom:12px"${busy ? ' role="status"' : ''}>${esc(busy ? t().wipeWorking : T.wipeAccountAsk)}</p><div class="two"><button class="go ghost" data-clearno>${esc(t().no)}</button><button class="go" data-clearyes>${esc(t().yes)}</button></div>`
      : `${act}<button class="txt" data-clear style="margin-top:6px;font-size:14px;font-weight:600">${esc(T.clearServer)}</button>`;
    const p = paper(`${head}<div class="push"></div>${clear}`);
    if (busy) p.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const on = (q, f) => { const b = $(q, p); if (b) b.onclick = f; };
    const asGuest = async (msg) => { noting = null; try { await A.later(env, who, handle, settleWith()); } catch (e) { console.warn(e); } home(); if (msg) toast(msg); };
    on('[data-later]', async () => { if (busy) return; busy = true; draw(); await asGuest(kind === 'consent' ? ta().later : null); });
    on('[data-yes]', async () => {
      if (busy) return;
      busy = true; draw();
      const w = await A.enableLearning(who, handle);
      busy = false;
      if (!w) { draw(); toast(ta().offline); return; }
      if (!w.sync) { accountNote(w, handle, 'off'); return; }
      noting = null;
      home();
      await enterAccount(w, handle);
    });
    on('[data-clear]', () => { if (busy) return; sure = true; draw(); });
    on('[data-clearno]', () => { if (busy) return; sure = false; draw(); });
    on('[data-clearyes]', async () => {
      if (busy) return;
      busy = true; draw();
      const r = await A.clearServerApp(env, who, handle, acct ? null : coach, settleWith());
      busy = false;
      if (r.ok) { await asGuest(ta().clearServerDone); return; }
      if (r.why === 'auth') { noting = null; await A.sessionLost(env, who.id, handle); home(); toast(ta().relogin); return; }
      draw();
      toast(ta().clearServerFail);
    });
  };
  draw();
}
// 계정을 놓고 손님 칸과 손님 코치로 다시 선다
function backToGuest(msg) {
  acctGen = null;
  rebuild(C.readFloor(storage));
  if (msg) toast(msg);
}
// 이 탭이 로그아웃이나 저장 끄기로 놓는 중인 계정. 계정 코치는 손님으로 다시 설 때까지 열려 있어 그사이 판이나 세대가 오른다는 알림이 올 수 있는데,
// 그 알림으로 계정을 다시 잇거나 「다시 로그인」을 알리지 않는다 — 놓기가 끝나면 손님으로 선다(계정 상태표 점검, 화면 설계 검토 12-18)
let leaving = null;
// 로그아웃(D3) — 1 표지, 2 올려 보기, 3 탭 세션 지우기와 폐기, 4 서버가 받은 만큼만 진도 지우기, 5 이은 기기 표지 지우기 뒤 손님으로 돌아간다
async function signOut() {
  if (!acct || leaving === acct) return;
  const who = acct, handle = link, u = up;
  up = null; leaving = who;
  endSet(false);
  try { await A.logout(env, who, handle, u, { settle: settleWith() }); } catch (e) { console.warn(e); } finally { if (leaving === who) leaving = null; }
  if (acct !== who) return;
  acct = null; link = null;
  backToGuest(ta().signedOut);
}
// 다른 탭이 로그아웃했거나 세션이 끊겼다(D3) — 같은 탭 정리(계정 코치 닫기, 메모리 버리기, 자기 탭 세션 지우기와 폐기 부르기) 뒤 손님으로 돌아간다
function leaveAccount() {
  if (!acct) return;
  const who = acct, handle = link;
  up?.stop(); up = null;
  const session = handle?.session?.() ?? A.readSession(tabStore);
  A.dropSession(tabStore); handle?.drop?.();
  A.revoke(handle?.kit, handle?.config, session, who.sessionId); // 기다리지 않는다
  acct = null; link = null;
  backToGuest(ta().signedOut);
}
// 이 탭의 세션이 끊겼다(D3, 5-A7) — 그 계정의 로그인 표시와 이름 카드를 지우고 탭 세션을 지운 뒤 손님으로 돌아가 다시 로그인을 알린다
async function lostSession() {
  if (!acct || leaving === acct) return;
  const who = acct, handle = link;
  up?.stop(); up = null;
  try { await A.sessionLost(env, who.id, handle); } catch (e) { console.warn(e); }
  if (acct !== who) return;
  acct = null; link = null;
  backToGuest(ta().relogin);
}
// 열린 탭에서 이 계정의 학습 기록 저장이 꺼졌다(D4) — 계정 코치를 닫고 로그아웃의 1, 3, 4, 5를 밟는다(올리지 않고 진도는 남긴다)
async function turnOff() {
  if (!acct || leaving === acct) return;
  const who = acct, handle = link, u = up;
  up = null; leaving = who;
  endSet(false);
  try { await A.logout(env, who, handle, u, { settle: settleWith(), keep: true }); } catch (e) { console.warn(e); } finally { if (leaving === who) leaving = null; }
  if (acct !== who) return;
  acct = null; link = null;
  backToGuest(ta().turnedOff);
}
// 계정의 판이나 쓰기 허용이 바뀌었다는 알림(엔진 onAccount, 올리기의 403) — 계정을 다시 읽어 저장이 꺼졌으면 손님으로 이어 가고, 판만 올랐으면
// 새 판으로 다시 잇는다. 같은 판에서 켜져 있으면 그대로 둔다(엔진이 다시 올려 본다)
let rereading = null;
function recheckAccount() {
  if (!acct || leaving === acct || rereading) return rereading;
  rereading = (async () => {
    const who = acct, handle = link;
    let data;
    try { data = await handle.client.load(); } catch (e) { if (e?.code === 'AUTH_REQUIRED' || e?.status === 401) await lostSession(); return; }
    if (acct !== who) return;
    if (data?.account?.synk_user_id !== who.id) { leaveAccount(); return; }
    if (data.learning?.enabled !== true || data.capabilities?.learningSync !== true) { await turnOff(); return; }
    const revision = Number.isSafeInteger(data.learning?.revision) ? data.learning.revision : who.revision;
    if (revision === who.revision) return;
    const { cleared, ...rest } = who;
    await enterAccount({ ...rest, revision }, handle); // 업로더는 다시 이은 뒤에 enterAccount가 바꾼다
  })().catch((e) => console.warn(e)).finally(() => { rereading = null; });
  return rereading;
}
// 그 계정의 이 앱 세대가 올랐다(다른 기기의 비우기, 앱 문서의 409 APP_GEN, 엔진의 비운 알림 — D7 「다른 기기」) — 서버의 세대와 문서를 다시 받아
// 따라잡고 그 칸으로 다시 선다. 세대가 그대로면 대조로 기록을 다시 잇는다
let regen = null;
function recheckGen() {
  if (!acct || leaving === acct || regen) return regen;
  regen = (async () => {
    const who = acct;
    const r = await A.link(env, who, link, settleWith(), { again: true });
    if (acct !== who) return;
    if (!r.ok) {
      if (r.why === 'auth') await lostSession(); else if (r.why === 'signed-out') leaveAccount(); else if (r.why === 'off') await recheckAccount();
      return;
    }
    if (r.gen !== atTurn) rebuild(r.gen); else { state = C.merge(r.doc, state, base); base = r.doc; reconcile(); }
    up?.kick({ now: true });
  })().catch((e) => console.warn(e)).finally(() => { regen = null; });
  return regen;
}
// 계정 권유 한 장(D4). 「SYNK ID로 저장하기」는 로그인으로 가고, 「나중에」는 길로 돌아간다
function invite() {
  return until((done) => {
    tone(true);
    hud('');
    const T = ta();
    const p = paper(`<p class="say" style="font-size:30px">${esc(T.invite)}</p><p class="body" style="margin-top:14px">${esc(T.inviteBody)}</p><div class="push"></div>${goButton(esc(T.save), 'data-login')}<button class="txt" data-later style="margin-top:6px">${esc(T.notNow)}</button>`);
    $('[data-login]', p).onclick = () => { sound.unlock(); login(); };
    $('[data-later]', p).onclick = () => done();
  });
}

// 복사가 막힌 브라우저(앱 안 브라우저에서 흔하다)에서는 안내 칸 안에 주소를 고를 수 있는 칸으로 보인다. 알림은 복사했을 때만 쓴다
async function copyLink(e) {
  const href = location.href.split('#')[0];
  let ok = false;
  try { await navigator.clipboard.writeText(href); ok = true; } catch {
    const a = document.createElement('textarea'); a.value = href; a.readOnly = true; Object.assign(a.style, { position: 'fixed', opacity: '0', top: '0' });
    document.body.appendChild(a); a.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    a.remove();
  }
  if (ok) { toast(t().inappCopied); return; }
  const box = e?.currentTarget?.closest?.('.inapp') ?? $('#sheet .inapp');
  if (!box) { toast(href); return; }
  let field = $('.inapp-url', box);
  if (!field) {
    field = document.createElement('input');
    Object.assign(field, { className: 'inapp-url', readOnly: true, value: href, spellcheck: false });
    field.setAttribute('aria-label', t().inappCopy);
    field.onfocus = field.onclick = () => field.select();
    box.appendChild(field);
    // 판이 주소 칸만큼 커진다. 커지는 동안 판 안이 밀려 올라가지 않게 초점은 자리를 옮기지 않고 준다
    const panel = box.closest('#sheet > .in');
    if (panel) growSheet(panel);
  }
  field.focus({ preventScroll: true }); field.select();
}

/* ── 컴퓨터 글쇠: 두벌식 자리 그대로 치고, 1~4로 고르고, 스페이스로 듣고, Enter로 넘기고, Esc로 나간다 ── */
const CODES = Object.fromEntries([['QWERTYUIOP', 'ㅂㅈㄷㄱㅅㅛㅕㅑㅐㅔ'], ['ASDFGHJKL', 'ㅁㄴㅇㄹㅎㅗㅓㅏㅣ'], ['ZXCVBNM', 'ㅋㅌㅊㅍㅠㅜㅡ']].flatMap(([a, b]) => [...a].map((c, i) => [`Key${c}`, [...b][i]])));
function onKeyboard(e) {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input')) return;
  const tap = (q, i = 0) => { const b = el.querySelectorAll(q)[i]; if (!b || b.disabled) return false; e.preventDefault(); sound.unlock(); b.click(); return true; };
  const key = (j) => tap(`#sheet .key[data-k="${j}"]`), j = CODES[e.code];
  if (e.key === 'Escape') { tap('#hud [data-x]'); return; }
  if ($('#sheet .kb')) {
    if (j) { const up = e.shiftKey ? liftOf(j) : null; if (up && !$(`#sheet .key[data-k="${up}"]`)) key('⇧'); key(up ?? j); } else if (e.key === 'Backspace') key('⌫'); else if (e.code === 'Space') tap('#sheet [data-ear]');
    return;
  }
  if (/^[1-9]$/.test(e.key) && tap('#sheet .four button, #sheet .duo [data-w]', Number(e.key) - 1)) return;
  if (document.activeElement && document.activeElement !== document.body) return; // 단추에 초점이 있으면 브라우저가 누른다
  // 첫 화면에 「SYNK ID로 이어서 하기」가 큰 단추로 서면 그것이 기본 동작이다(손님 시작은 작은 단추다, GPT 화면 GB12)
  if (e.key === 'Enter') tap('#sheet [data-login].push, #sheet [data-go], #over [data-go]'); else if (e.code === 'Space') tap('#sheet [data-ear]') || tap('#sheet [data-login].push, #sheet [data-go]');
}

/* ── 시작 ── */
// 엔진은 첫 화면보다 늦게 설 수 있다. 서면 대조를 하고, 걷는 중이면 다음 문항 앞에서 잇는다(5-4). 다시 세운 뒤에 선 옛 코치는 놓는다
async function openCoach() {
  const mine = coachGen;
  let c = null;
  settled = false;
  try {
    const loaded = await import('/atlas/loader.js');
    const Atlas = loaded?.SynkAtlas ?? window.SynkAtlas;
    const gen = acct ? atTurn : null;
    const opts = acct
      ? accountOptions({ account: acct.id, revision: acct.revision, transport: accountTransport(link.client, acct.revision), onAccount, appGen: gen, clearedRevision: acct.cleared ?? 0 })
      : { ...guestOptions(book), host: { ...COACH_OPTIONS.host, onAccount } };
    c = Atlas.coach({ ...opts, banks: [...COACH_OPTIONS.banks], setVariants: [...COACH_OPTIONS.setVariants], onAppCleared });
    await c.ready;
    if (mine !== coachGen) { c.dispose?.(); return; }
    acctGen = gen;
    if (!revised(c)) console.info('이 앱보다 옛 학습 엔진이라 기록하지 않는다');
    coach = c;
    await reconcile();
  } catch (e) {
    if (c && mine === coachGen && coach !== c) { try { c.dispose?.(); } catch { /* 놓기 실패는 그대로 둔다 */ } }
    console.info('학습 엔진 없이 시작한다', String(e?.message ?? e));
  } finally {
    if (mine === coachGen) settled = true;
  }
}
async function boot() {
  el.innerHTML = '<div class="photo"><div id="stage"></div><div class="topshade"></div><div class="shade"></div></div><section class="sheet" id="sheet"></section><header class="hud" id="hud"></header><div id="over"></div>';
  layout();
  el.classList.toggle('rm', calm());
  addEventListener('resize', layout);
  addEventListener('pointerdown', () => sound.unlock(), { passive: true });
  addEventListener('keydown', onKeyboard);
  // 대조하는 때(개정안 5-6): 바닥 칸이 다른 탭에서 바뀌었을 때와 화면이 다시 보일 때. 코치는 선 뒤에만 부른다(coach는 ready 뒤에 선다)
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.stop(); else reconcile(); });
  addEventListener('storage', (e) => {
    if (e.key === C.FLOOR_KEY || e.key === null) reconcile();
    // 다른 탭이 로그아웃했거나 세션이 끊겼다(D3) — 같은 탭 정리를 하고 손님으로 돌아간다
    if (acct && A.signedOutBy(e, acct.id)) { leaveAccount(); return; }
    // 계정을 잇기 전 안내가 떠 있는 동안 다른 탭이 로그아웃했다. 이 세션은 그 앞의 것이라 지우고 폐기를 부르며 안내를 닫는다(GPT 화면 GB4)
    if (!acct && noting?.run === run && A.signedOutBy(e, noting.who.id)) {
      const n = noting; noting = null;
      A.dropStale(env, n.who, n.handle).catch((err) => console.warn(err));
      home(); toast(ta().signedOut);
      return;
    }
    // 다른 탭이 이 책을 옮겨 손님 칸의 책 이름이 바뀌었다(D5 「낡은 탭」) — 기록을 멈추고 새 책으로 첫 화면을 연다
    if (!acct && book && e.key === C.slotKey(atTurn)) { const d = C.load(storage, atTurn); if (d.book && d.book !== book) movedAway(); }
  });
  // 계정 칸은 화면이 가려질 때와 다시 연결될 때도 올린다(D6 「올리는 때」)
  document.addEventListener('visibilitychange', () => { if (document.hidden) up?.kick({ now: true }); });
  addEventListener('online', () => up?.kick({ now: true }));
  keepLoadLog();
  const ua = navigator.userAgent || '';
  if (inAppNoticeDue(ua, state.shown)) inapp = { android: isAndroid(ua) };
  reconcile(); // 처음 열 때: 바닥 아래 칸을 지운다. 첫 화면은 이미 바닥의 칸으로 그렸고 바닥은 내려가지 않는다
  // 손님으로 열고(책 이름부터), 그다음 이 탭에 세션이 있으면 계정을 읽어 어디로 열지 정한다(D3 · D4)
  coaching = openGuest();
  const opened = coaching;
  await Promise.all([loadPaths('assets/glyph/paths.json'), document.fonts.load('760 48px "SUIT Variable"', '가'), document.fonts.load('700 20px "Inter Tight"', 'Aя'), loadFelt(img('felt')), (async () => { const i = new Image(); i.src = img(C.doneCount(state) || C.stepOf(state, 1) ? 'w-street' : 'w-sign1'); await i.decode().catch(() => {}); })()]);
  const lines = fetch('tutor/lines.json').then((r) => (r.ok ? r.json() : null)).then((j) => { LINES = j; if (j && $('.week')) home(); }).catch((e) => console.warn(e));
  home();
  // 계정은 첫 화면을 그린 뒤에 읽는다. 글꼴과 그림보다 먼저 끝난 계정 물음(동의, 꺼짐, 옮기기)을 첫 화면이 덮지 않게 한다(카본 화면 B1)
  opened.then(() => startAccount()).catch((e) => console.warn(e));
  // 연결이 끊겨도 다시 열 수 있게 워커를 부르고, 다음 Day까지의 낱말 소리와 그림을 넣어 두라고 알린다(synk.im에서만, lib/offline.mjs)
  startOffline({ more: () => aheadUrls(C.doneCount(state) + 1) });
  // 끊긴 채 Day 1을 마쳐 못 보낸 익명 완료 집계가 있으면 지금의 허락을 보고 한 번 보낸다(lib/core-action.mjs)
  sendLater({ store: storage });
  sound.warm(['mii', 'achieve', 'earn', ...Object.values(SOUND), '모', '몽', '고', '골', '몽골', '마', '망', '망고']);
  const later = new Promise((r) => { setTimeout(r, 800); }).then(() => { ['w-board', 'w-tag', 'w-line', 'w-street'].forEach((k) => { new Image().src = img(k); }); return loadAllPaths(); });
  // 엔진과, 첫 화면 뒤에 받는 튜터 줄과 글자 모양 표 전체까지 받으면 이번에 새로 받은 화면 코드와 엔진을 워커가 한꺼번에 지금 판으로 옮긴다.
  // 그 뒤에 받은 새 판 파일이 다음 판 칸에만 남아 끊긴 채 열 때 옛 표와 섞이지 않게 한다(lib/offline.mjs readyOffline, sw.js)
  Promise.all([opened, lines, later]).then(() => { if (coach) readyOffline(); });
}
boot();
