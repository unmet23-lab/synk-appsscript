// 유학 60초 확인 화면. 글은 모두 textContent와 글 노드로 넣는다(HTML 문자열을 해석시키지 않는다).
// 1화면: 과정 · 한국어 급수 · 준비한 자금. 2화면: 상단 검정 판(비자 재정 기준과 차이) · 대학 공개 과정 · 조건표 복사.
import {
  DEFAULT_STATE, TRACKS, MAX_TOPIK, MAX_FUNDS_MANWON, MAX_LIVING_MANWON, MAX_SETTLEMENT_MANWON, MAX_FX_RATE, APP_URL,
  LIVING_PARTS, presetPatch, clearEstimatesPatch, livingPartsPatch,
  createStore, detectLang, normalizeState, isReady, parseAmount, fundChips, evaluate, buildSummary,
  windowText, lineLabel, missingNames, conditionTexts, livingLine, localText, gapSentence, programNotes,
  currencyPatch, proofText, hiddenText, scholarshipPendingText, dataNoteText, conditionsLine, glossaryText,
  hasConditionalScholarship, hasNextPublishedSchedule
} from './core.mjs?v=12';
import {
  LANGS, LANG_NAMES, HTML_LANG, CURRENCIES, t, pickData, dataLang, formatWon, formatWonShort, formatGap, regionName, hashLang
} from './i18n.mjs?v=12';
import { buildShareCardModel, saveShareCard } from './share-card.mjs?v=12';

const root = document.getElementById('app');
const store = createStore(() => window.sessionStorage);
let state = store.load() || { ...DEFAULT_STATE };
// 몽골어 유학 쪽(/study-abroad/mn/)의 단추는 #mn으로 들어온다. 주소의 언어가 저장된 언어와 기기 언어보다 먼저다.
// 읽은 뒤에는 저장하고 주소에서 지운다(그 뒤 손님이 언어를 바꾸면 새로 고쳐도 바꾼 언어로 남는다).
const urlLang = hashLang(location.hash);
// SYNK 앱들이 함께 쓰는 상자(play-common/me). 어느 앱에서든 나중에 고르신 말로 연다. 상자를 못 받았으면 지금처럼 이 앱의 기록만 쓴다.
const me = globalThis.SynkMe?.start('cost');
const saidLang = me?.lang() ?? null;
const dropHash = () => { try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* 주소를 못 고쳐도 화면은 그대로 */ } };
if (urlLang) {
  state = store.save({ ...state, lang: urlLang });
  // 다른 앱에서 고르신 말과 다르면 주소를 남겨, 새로 고쳐도 같은 말로 열리게 한다.
  if (!saidLang || saidLang === urlLang) dropHash();
} else state = { ...state, lang: saidLang ?? state.lang ?? detectLang(navigator) };
let fundsError = false;
let needFirst = false;
let pendingOpen = false;
let copyStatus = null;
let extrasOpen = Boolean(state.livingManwon !== null || state.settlementManwon !== null || state.fxRate);
// 결과 카드 저장 결과('saved' | 'shared' | 'failed'). 조건이 바뀌면 지운다.
let cardStatus = null;
let cardSeq = 0;
let cardBusy = false;
let mineOpen = false;
// 좁은 화면에서 몽골 서류 · 예정 안내 접이식 안내를 펼쳤는지(넓은 화면은 늘 펼친 가로 띠).
let policyOpen = false;
let heroBox = null;
let actsBox = null;
let notesBox = null;
let listBox = null;
let mineLine = null;
let lastResult = null;
// 복사 시도 번호와 조건 변경 번호. 늦게 끝난 복사가 더 새 복사나 바뀐 조건을 덮지 않게 견준다.
let copySeq = 0;
let stateRev = 0;
// 직접 입력칸의 글 그대로(틀린 글도 다시 그릴 때 지우지 않는다). 칩이나 결과로 넘어가면 비운다.
// 결과 화면 「내 조건」에서 지우거나 틀리게 고친 글도 여기 남겨, 다시 그려도 이전 금액이 칸에 되살아나지 않게 한다.
let fundsDraft = null;
// 마지막으로 누른 자리와, 결과 화면을 연 누름. 금액을 두 번 누른 손님의 둘째 누름이 같은 자리에 뜬 결과의 단추(카드 저장, 앱 열기)에 닿지 않게 한다.
let lastTap = null;
let openingTap = null;
root.addEventListener('click', (e) => {
  const o = openingTap;
  if (o && e.detail > 0 && state.screen === 'result' && e.timeStamp - o.at < 600 && Math.hypot(e.clientX - o.x, e.clientY - o.y) < 24) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }
  lastTap = { x: e.clientX, y: e.clientY, at: e.timeStamp };
}, true);
// 넓은 화면(1024px 이상)에서는 결과 오른쪽 위 「내 조건」을 늘 펼쳐 두고, 좁은 화면에서는 한 줄 요약으로 접는다.
const WIDE = window.matchMedia('(min-width: 1024px)');

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  ok: ['M4.5 10.5l3.5 3.5 7.5-8'],
  lack: ['M10 3.2a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6z', 'M6.6 10h6.8'],
  check: ['M10 3.2a6.8 6.8 0 1 0 0 13.6 6.8 6.8 0 0 0 0-13.6z'],
  down: ['M5 7.5l5 5 5-5'],
  copy: ['M7 7h9v9H7z', 'M4 13V4h9'],
  out: ['M8 4h8v8', 'M16 4L5 15']
};

function icon(name) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 20 20');
  s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', '1.9');
  s.setAttribute('stroke-linecap', 'round');
  s.setAttribute('stroke-linejoin', 'round');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  for (const d of ICONS[name]) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    s.append(p);
  }
  return s;
}

/** 요소 하나. 문자열 자식은 글 노드로만 넣는다. */
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'value') n.value = v;
    else if (k === 'open') n.open = Boolean(v);
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    n.append(typeof kid === 'string' || typeof kid === 'number' ? document.createTextNode(String(kid)) : kid);
  }
  return n;
}

const L = (key, vars) => t(state.lang, key, vars);
/** 대학 자료 글. 몽골어 화면에서는 영어 원문이므로 lang을 붙인다. */
const dataText = (tag, cls, pair) => el(tag, { class: cls, lang: dataLang(state.lang) === HTML_LANG[state.lang] ? null : dataLang(state.lang), text: pickData(pair, state.lang) });
const dateSpan = (d) => el('span', { class: 'date', text: d });
const codeSpan = (c) => el('span', { class: 'code', text: c });
/** 배열에서 빈 자리(null 등)를 뺀다. replaceChildren에 null을 넘기면 「null」 글자가 찍힌다. */
const clean = (list) => list.filter((x) => x !== null && x !== undefined && x !== false);
const DATE_RE = /(\d{4}-\d{2}-\d{2})/;
/** 글 속 날짜(2026-12-28)는 줄이 바뀌어도 쪼개지지 않게 묶는다. */
function nobrDates(text) {
  return String(text).split(DATE_RE).filter((x) => x !== '').map((part) => (DATE_RE.test(part) ? el('span', { class: 'nobr', text: part }) : part));
}
const VISA_RE = /(D-\d)/;
/** 글 속 비자 코드(D-2 · D-4)는 「D-」와 숫자가 줄에서 갈라지지 않게 묶는다. */
function nobrVisa(text) {
  return String(text).split(VISA_RE).filter((x) => x !== '').map((part) => (VISA_RE.test(part) ? el('span', { class: 'nobr', text: part }) : part));
}
/** 바깥 링크. 끝의 ↗는 마지막 낱말과 묶어 혼자 다음 줄로 떨어지지 않게 한다. */
function extLink(href, text, attrs = {}) {
  const i = text.lastIndexOf(' ');
  const head = i >= 0 ? text.slice(0, i + 1) : '';
  const tail = i >= 0 ? text.slice(i + 1) : text;
  return el('a', { href, target: '_blank', rel: 'noopener noreferrer', class: 'ext', ...attrs }, head, el('span', { class: 'nowrap' }, tail + ' ↗'));
}
const KEY_FACT_RE = /(TOPIK\s*(?:level\s*\d|\d급?)|two terms|two semesters|₩[\d,]+|[\d,]+원|\d{4}-\d{2}-\d{2})/g;
/** 요강 설명 문장 속 핵심 급수 · 금액만 절제해 굵게 묶는다(문자열 노드와 DOM 요소만 사용). */
function factNodes(sentence) {
  const out = [];
  let last = 0;
  for (const m of String(sentence).matchAll(KEY_FACT_RE)) {
    if (m.index > last) out.push(sentence.slice(last, m.index));
    const tok = m[0];
    if (DATE_RE.test(tok)) out.push(el('span', { class: 'nobr', text: tok }));
    else out.push(el('strong', { class: 'fact-k', text: tok }));
    last = m.index + tok.length;
  }
  if (last < sentence.length) out.push(sentence.slice(last));
  return out;
}
/** 대학 자료의 긴 글(요강 설명). 문장 단위로 쪼개 구분선과 점이 있는 항목으로 만들고, 몽골어 화면은 영어 원문이라 lang을 붙인다. */
function dataLong(tag, cls, pair, { bullets = false } = {}) {
  const raw = pickData(pair, state.lang);
  const lang = dataLang(state.lang) === HTML_LANG[state.lang] ? null : dataLang(state.lang);
  if (!bullets) return el(tag, { class: cls, lang }, nobrDates(raw));
  // 뒤돌아보기 정규식은 iOS Safari 16.3 이하에서 모듈 전체를 깨므로, 문장 끝 부호 뒤 공백만 나눔 표지로 바꿔 쪼갠다.
  const parts = String(raw).replace(/([.!?])\s+/g, '$1\u0000').split('\u0000').map((s) => s.trim()).filter(Boolean);
  if (parts.length <= 1) return el(tag, { class: cls, lang }, factNodes(raw));
  return el(tag, { class: cls, lang }, el('ul', { class: 'note-pts' }, parts.map((s) => el('li', {}, factNodes(s)))));
}

/** 조건이 바뀔 때: 「복사했어요」 안내는 지우고, 열려 있는 수동 복사 칸은 두어 최신 조건표로 다시 채운다(actsContent). */
function resetCopy() {
  if (copyStatus?.ok) copyStatus = null;
  cardStatus = null;
}

function save() { state = store.save(state); }

function setState(patch, { full = true } = {}) {
  state = normalizeState({ ...state, ...patch });
  stateRev++;
  save();
  if (full) render(); else refresh();
}

function seg(items, { label, className = 'seg', key }) {
  return el('div', { class: className, role: 'group', 'aria-label': label },
    items.map((it) => el('button', {
      type: 'button', 'aria-pressed': it.pressed ? 'true' : 'false', 'data-key': key + ':' + it.id, onclick: it.onClick
    }, it.kids)));
}

function langBar() {
  return el('header', { class: 'top' },
    el('a', { class: 'brand', href: '/path/', 'aria-label': 'SYNK PATH' },
      el('img', { src: './assets/brand/synk-master-dark.svg', alt: 'SYNK', height: '20' }),
      el('span', { class: 'brand-sub', text: 'PATH' })),
    // 언어 전환은 평면 글자 탭이다.
    seg(LANGS.map((lang) => ({
      id: lang, pressed: state.lang === lang, kids: [el('span', { lang: HTML_LANG[lang], text: LANG_NAMES[lang] })],
      onClick: () => { me?.pick('lang', lang); if (location.hash) dropHash(); resetCopy(); setState({ lang }); }
    })), { label: L('langLabel'), className: 'langs', key: 'lang' }));
}

function trackSeg() {
  return seg(Object.entries(TRACKS).map(([id, tr]) => ({
    id, pressed: state.track === id, kids: [el('span', { text: L(tr.label) }), codeSpan(tr.visa)],
    onClick: () => { me?.pick('aim', id); picked({ track: id }); }
  })), { label: L('q1'), className: 'seg is-track', key: 'track' });
}

function topikSeg() {
  const levels = Array.from({ length: MAX_TOPIK + 1 }, (_, i) => i);
  return seg(levels.map((n) => ({
    id: String(n), pressed: state.topik === n, kids: [el('span', { text: n === 0 ? L('topikNone') : L('topikLevel', { n }) })],
    onClick: () => { me?.pick('grade', n); picked({ topik: n }); }
  })), { label: L('q2') + ' (' + L('q2Hint') + ')', className: 'seg is-topik', key: 'topik' });
}

// 다른 SYNK 앱이나 지난번에 알려 주신 것을 아직 고르지 않으신 칸에 골라만 둔다. 까닭과 되돌리기는 그 칸 아래에 두고, 직접 누르시면 걷는다.
// 골라 둔 칸은 state.given에 적어, 새로 고치거나 함께 쓰기를 끄신 뒤에도 직접 고르신 것과 섞이지 않게 한다.
const SLOTS = { track: '어떤 과정', topik: '한국어 급수' };
const hints = {};
const notGiven = (...keys) => state.given.filter((k) => !keys.includes(k));
function suggest() {
  const next = { ...state, given: [] };
  for (const [key, slot] of Object.entries(SLOTS)) {
    const open = state[key] === null || state.given.includes(key);
    hints[key] = open ? me?.seat(slot) ?? null : null; // 공용 파일을 못 받았으면 까닭도 되돌리기도 보일 수 없으니, 골라 두었던 칸을 비우고 여쭙는다
    if (open) next[key] = hints[key]?.value ?? null;
    if (hints[key]) next.given.push(key);
  }
  state = normalizeState(next);
}
const because = (text, label, key, onClick) => el('p', { class: 'because' }, el('span', { text }), el('button', { type: 'button', 'data-key': key, text: label, onclick: onClick }));
function hintLine(key) {
  const seat = hints[key];
  return seat ? because(seat.why(state.lang), me.words(state.lang).undo, 'undo:' + key, () => {
    seat.undo();
    hints[key] = null;
    resetCopy();
    setState({ [key]: null, given: notGiven(key) });
    root.querySelector(`[data-key^="${key}:"]`)?.focus(); // 결과에서 되돌리시면 그 칸만 빈 첫 화면으로 돌아온다
  }) : null;
}
/** 함께 쓰기를 켜고 끄는 줄. 여쭈어 답하신 뒤에만 보인다. */
function sharingLine() {
  const on = me?.sharing() ?? null;
  if (on === null) return null;
  const words = me.words(state.lang);
  return because(on ? words.on : words.off, on ? words.stop : words.join, 'sharing', () => {
    me.share(!on);
    resetCopy();
    suggest();
    setState({});
  });
}

/** 과정이나 급수를 골랐을 때. 자금 칩을 먼저 눌러 기다리던 중이면 다 갖춰진 순간 결과를 연다. */
function picked(choice) {
  for (const key of Object.keys(choice)) hints[key] = null;
  const patch = { ...choice, given: notGiven(...Object.keys(choice)) };
  resetCopy();
  const next = normalizeState({ ...state, ...patch });
  if (pendingOpen && state.screen !== 'result' && isReady(next)) {
    state = next;
    chooseFunds(next.fundsManwon);
    return;
  }
  if (next.track && next.topik !== null) needFirst = false;
  setState(patch);
}

/** 자금을 정했을 때. 앞의 두 가지가 다 있으면 결과 화면을 연다. */
function chooseFunds(manwon) {
  me?.pick('fund', manwon * 10000);
  fundsError = false;
  fundsDraft = null;
  resetCopy();
  const next = normalizeState({ ...state, fundsManwon: manwon });
  if (!isReady(next)) {
    needFirst = true;
    pendingOpen = true;
    setState({ fundsManwon: manwon });
    return;
  }
  const opening = state.screen !== 'result';
  needFirst = false;
  pendingOpen = false;
  if (opening) openingTap = lastTap;
  setState({ fundsManwon: manwon, screen: 'result' });
  if (opening) {
    try { if (history.state?.studyCheck !== 'result') history.pushState({ studyCheck: 'result' }, ''); } catch { /* 기록을 못 남겨도 화면은 연다 */ }
    window.scrollTo(0, 0);
    root.querySelector('.hero h1')?.focus({ preventScroll: true });
  }
}

/** 빠른 자금 칩의 눌림을 지금 금액에 맞춘다(직접 적은 금액이 칩과 다르면 칩은 풀린다). */
function syncChips(manwon) {
  for (const b of root.querySelectorAll('.seg.is-chips button')) {
    b.setAttribute('aria-pressed', manwon !== null && b.getAttribute('data-key') === 'chip:' + manwon ? 'true' : 'false');
  }
}

/** 직접 적은 금액(만 원)을 원으로 풀어 보인다. 틀리거나 비면 숨긴다. */
function echoFunds(node, manwon) {
  node.hidden = manwon === null;
  node.textContent = manwon === null ? '' : '= ' + formatWon(manwon * 10000, state.lang);
}

/** 칩 한 묶음. 과정을 골랐으면 그 비자 기준 둘은 큰 주 타일, 다른 과정 기준 둘은 아래 작은 보조 단추로 나눈다. */
function chipSeg(list, className) {
  // 다른 과정 기준(보조 단추)은 금액과 지역을 한 줄 글(「800만 원 · D-4 지방」)로 이어 밑줄이 한 줄로 이어지게 한다.
  const inline = className.includes('is-other');
  return seg(list.map((c) => ({
    id: String(c.manwon), pressed: state.fundsManwon === c.manwon,
    kids: inline
      ? [el('span', { class: 'chip-line' }, el('span', { class: 'chip-won', text: formatWonShort(c.won, state.lang) }),
        ' · ', codeSpan(c.visa), ' ' + regionName(c.region, state.lang))]
      : [el('span', { class: 'chip-won', text: formatWonShort(c.won, state.lang) }),
        el('small', {}, codeSpan(c.visa), ' ' + regionName(c.region, state.lang))],
    onClick: () => chooseFunds(c.manwon)
  })), { label: L('q3'), className, key: 'chip' });
}

function chipsBlock() {
  const chips = fundChips(undefined, state.track);
  const visa = TRACKS[state.track]?.visa;
  if (!visa) return chipSeg(chips, 'seg is-chips');
  const main = chips.filter((c) => c.visa === visa);
  const other = chips.filter((c) => c.visa !== visa);
  return el('div', { class: 'chips' },
    chipSeg(main, 'seg is-chips'),
    other.length ? el('div', { class: 'chips-other' },
      el('span', { class: 'chips-other-h', text: L('chipOther') }),
      chipSeg(other, 'seg is-chips is-other')) : null);
}

function fundsBlock(live) {
  const draft = fundsDraft;
  const draftBad = live && draft !== null && draft.trim() !== '' && parseAmount(draft, { max: MAX_FUNDS_MANWON }) === null;
  const input = el('input', {
    id: 'funds', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'go',
    placeholder: L('fundsPlaceholder'), value: draft !== null ? draft : state.fundsManwon === null ? '' : String(state.fundsManwon),
    'aria-describedby': 'funds-echo funds-err', 'aria-invalid': fundsError || draftBad ? 'true' : 'false'
  });
  const echo = el('p', { class: 'echo', id: 'funds-echo', 'data-echo': '' });
  const err = el('p', { class: 'err', id: 'funds-err', role: 'alert', hidden: !(fundsError || draftBad), text: L('fundsError', { max: MAX_FUNDS_MANWON.toLocaleString('en-US') }) });
  echoFunds(echo, draft !== null ? parseAmount(draft, { max: MAX_FUNDS_MANWON }) : state.fundsManwon);
  const commit = () => {
    const v = parseAmount(input.value, { max: MAX_FUNDS_MANWON });
    if (v === null) { fundsError = true; render(); root.querySelector('#funds')?.focus(); return; }
    chooseFunds(v);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
  // 결과에서 고치신 금액과, 어느 화면에서든 비우신 것을 알린다. 첫 화면에 적으신 금액은 결과를 여실 때 알린다(chooseFunds).
  input.addEventListener('change', () => {
    if (input.value.trim() === '') me?.pick('fund', null);
    else if (live && state.fundsManwon !== null) me?.pick('fund', state.fundsManwon * 10000);
  });
  input.addEventListener('input', () => {
    const raw = input.value.trim();
    const v = raw === '' ? null : parseAmount(raw, { max: MAX_FUNDS_MANWON });
    echoFunds(echo, v);
    syncChips(v);
    // 맞게 고치거나 비우면 앞서 남은 오류(fundsError)를 걷고 오류 글 · aria-invalid도 함께 내린다.
    if (v !== null || raw === '') fundsError = false;
    if (!live) {
      err.hidden = !fundsError;
      input.setAttribute('aria-invalid', fundsError ? 'true' : 'false');
      // 1화면: 적은 금액을 바로 자금 값으로 삼는다(틀리거나 비면 null). 뒤이어 과정 · 급수를 눌러도 이 금액으로 연다.
      fundsDraft = input.value;
      state = normalizeState({ ...state, fundsManwon: v });
      stateRev++;
      save();
      return;
    }
    // 결과 화면에서는 적는 대로 다시 계산한다. 지우거나 틀리게 고치면 이전 금액을 남기지 않고 바로 비운다
    // (stateRev가 올라 기다리던 복사의 「복사했어요」도 무효가 되고, 판은 「금액 입력 필요」, 복사는 막힌다).
    err.hidden = v !== null || raw === '';
    input.setAttribute('aria-invalid', v === null && raw !== '' ? 'true' : 'false');
    fundsDraft = v === null ? input.value : null;
    if (v === null) { copyStatus = null; cardStatus = null; } else resetCopy();
    if (v !== state.fundsManwon || v === null) setState({ fundsManwon: v }, { full: false });
  });
  return el('div', {},
    chipsBlock(),
    // 안내 글은 입력칸 바로 위에 둔다(적기 전에 읽힌다).
    el('label', { class: 'label funds-label', for: 'funds', text: L('fundsInput') }),
    el('div', { class: 'row' },
      el('div', { class: 'field has-unit' }, input, el('span', { class: 'unit', 'aria-hidden': 'true', text: L('fundsUnit') })),
      live ? null : el('button', { type: 'button', class: 'go', 'data-key': 'go', onclick: commit, text: L('fundsGo') })),
    echo,
    err,
    needFirst ? el('p', { class: 'err', role: 'alert', text: L('needFirst') }) : null);
}

function extrasBlock() {
  const living = el('input', {
    id: 'living', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: L('livingPlaceholder'),
    value: state.livingManwon !== null ? String(state.livingManwon) : ''
  });
  const livingMax = { max: MAX_LIVING_MANWON.toLocaleString('en-US') };
  const livingErr = el('p', { id: 'living-err', class: 'err', role: 'alert', hidden: true, text: L('livingError', livingMax) });
  const livingLive = el('p', { class: 'vh', role: 'status', 'aria-live': 'polite' });
  // 세부 네 칸(월 주거비, 식비, 교통과 통신비, 건강보험과 기타). 하나를 고치면 그 합이 바로 월 생활비 칸에 들어간다.
  const partInputs = {};
  const partErrs = {};
  const partBlocks = LIVING_PARTS.map((k) => {
    const id = 'living-' + k;
    const input = el('input', {
      id, type: 'text', inputmode: 'numeric', autocomplete: 'off', 'data-part': k,
      value: state[k + 'Manwon'] !== null ? String(state[k + 'Manwon']) : ''
    });
    const err = el('p', { class: 'err', role: 'alert', hidden: true, text: L('livingError', { max: MAX_LIVING_MANWON.toLocaleString('en-US') }) });
    input.addEventListener('input', () => {
      // 한 칸을 고칠 때마다 네 칸을 모두 다시 읽는다. 합이 상한 안이면 네 칸 모두 상태에 넣고 합계 오류를 숨긴다.
      // 넘을 때만 지금 고친 칸 값을 받지 않고 합계 오류를 보인다(말없이 자르지 않고, 화면과 상태가 어긋나지 않는다).
      const raws = Object.fromEntries(LIVING_PARTS.map((p) => [p, partInputs[p].value]));
      const { patch, over, invalid } = livingPartsPatch(raws, k);
      for (const p of LIVING_PARTS) {
        partErrs[p].hidden = !invalid[p];
        partInputs[p].setAttribute('aria-invalid', invalid[p] || (over && p === k) ? 'true' : 'false');
      }
      resetCopy();
      setState(patch, { full: false });
      living.value = state.livingManwon !== null ? String(state.livingManwon) : '';
      livingErr.textContent = L(over ? 'livingSumError' : 'livingError', livingMax);
      livingErr.hidden = !over;
      living.setAttribute('aria-invalid', 'false');
      livingLive.textContent = state.livingManwon === null ? '' : L('summaryLiving') + ' ' + formatWon(state.livingManwon * 10000, state.lang);
    });
    partInputs[k] = input;
    partErrs[k] = err;
    return el('div', { class: 'part' }, el('label', { class: 'label', for: id, text: L(k + 'Input') }), el('div', { class: 'field' }, input), err);
  });
  living.addEventListener('input', () => {
    const raw = living.value.trim();
    const prevLiving = state.livingManwon;
    const v = raw === '' ? null : parseAmount(raw, { max: MAX_LIVING_MANWON });
    livingErr.textContent = L('livingError', livingMax);
    livingErr.hidden = raw === '' || v !== null;
    living.setAttribute('aria-invalid', livingErr.hidden ? 'false' : 'true');
    // 틀린 값이면 앞의 맞는 값도 바로 비운다(옛 값으로 계속 셈하지 않는다). 0은 0원 생활비로 받는다.
    // 총액을 직접 고치면 세부 네 칸은 비운다(합과 총액이 서로 다르게 남지 않는다).
    const patch = { livingManwon: v };
    for (const k of LIVING_PARTS) {
      patch[k + 'Manwon'] = null;
      partInputs[k].value = '';
      // 비운 칸에 앞의 오류 표시가 남지 않게 함께 거둔다
      partErrs[k].hidden = true;
      partInputs[k].setAttribute('aria-invalid', 'false');
    }
    resetCopy();
    setState(patch, { full: false });
    livingLive.textContent = v === null
      ? (prevLiving !== null ? L('costTitle') : '')
      : L('summaryLiving') + ' ' + formatWon(v * 10000, state.lang);
  });
  // 초기 1회 정착비(보증금, 항공권, 유심, 초기 생활용품). 월 생활비와 따로 한 번만 더한다.
  const settlement = el('input', {
    id: 'settlement', type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: L('settlementPlaceholder'),
    value: state.settlementManwon !== null ? String(state.settlementManwon) : ''
  });
  const settlementErr = el('p', { class: 'err', role: 'alert', hidden: true, text: L('settlementError', { max: MAX_SETTLEMENT_MANWON.toLocaleString('en-US') }) });
  settlement.addEventListener('input', () => {
    const raw = settlement.value.trim();
    const v = raw === '' ? null : parseAmount(raw, { max: MAX_SETTLEMENT_MANWON });
    settlementErr.hidden = raw === '' || v !== null;
    settlement.setAttribute('aria-invalid', settlementErr.hidden ? 'false' : 'true');
    resetCopy();
    setState({ settlementManwon: v }, { full: false });
  });
  // 1클릭 참고값과 비우기. 누른 뒤 칸을 모두 새 값으로 다시 그린다(초점은 data-key로 되살린다).
  const presets = el('div', { class: 'presets', role: 'group', 'aria-label': L('livingDetailNote') },
    el('button', { type: 'button', class: 'preset', 'data-key': 'preset:local', onclick: () => { resetCopy(); setState(presetPatch('local')); }, text: L('livingPresetLocal') }),
    el('button', { type: 'button', class: 'preset', 'data-key': 'preset:metro', onclick: () => { resetCopy(); setState(presetPatch('metro')); }, text: L('livingPresetMetro') }),
    el('button', { type: 'button', class: 'preset is-clear', 'data-key': 'preset:clear', onclick: () => { resetCopy(); setState(clearEstimatesPatch()); }, text: L('livingClear') }));
  const rate = el('input', {
    id: 'fx', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: L('fxPlaceholder'),
    value: state.fxRate ? String(state.fxRate) : ''
  });
  const rateErr = el('p', { class: 'err', role: 'alert', hidden: true, text: L('fxError') });
  // 「0.68」 · 「2,450.5」을 적는 중의 「0」 · 「0.」 · 「12.」 · 「2,450.」 · 「2,4」처럼 아직 덜 적은 글은 값만 비우고 오류 글은 칸을 떠나거나 Enter를 칠 때 보인다.
  const rateTyping = (raw) => /^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)\.$/.test(raw) || /^0+(?:\.0*)?$/.test(raw) || /^[1-9]\d{0,2}(?:,\d{3})*,\d{0,2}$/.test(raw);
  const rateCheck = () => {
    const raw = rate.value.trim();
    const bad = raw !== '' && parseAmount(raw, { max: MAX_FX_RATE, decimal: true }) === null;
    rateErr.hidden = !bad;
    rate.setAttribute('aria-invalid', bad ? 'true' : 'false');
  };
  rate.addEventListener('blur', rateCheck);
  rate.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rateCheck(); } });
  rate.addEventListener('input', () => {
    const raw = rate.value.trim();
    const v = raw === '' ? null : parseAmount(raw, { max: MAX_FX_RATE, decimal: true });
    const bad = raw !== '' && v === null && !rateTyping(raw);
    rateErr.hidden = !bad;
    rate.setAttribute('aria-invalid', bad ? 'true' : 'false');
    // 「0.68」 뒤에 「0,68」처럼 틀리게 고치면 앞의 환율을 바로 비우고 결과와 복사표를 다시 그린다.
    resetCopy();
    setState({ fxRate: v }, { full: false });
  });
  const details = el('details', { class: 'more', open: extrasOpen },
    el('summary', { 'data-key': 'extras' }, el('span', { text: L('extras') }), icon('down')),
    el('div', { class: 'more-in' },
      el('p', { class: 'hint', text: L('extrasHint') }),
      // 대학 공식 금액과 섞이지 않게, 내 예상치 묶음 바로 위에 「대학 공식 금액 아님」을 적는다.
      el('div', { class: 'estimates', 'data-estimates': '' },
        el('p', { class: 'estimate-note', 'data-estimate-note': '', text: L('livingDetailNote') }),
        presets,
        el('div', { class: 'parts' }, partBlocks),
        el('div', {}, el('label', { class: 'label', for: 'living', text: L('livingInput') }), el('div', { class: 'field' }, living), livingErr, livingLive),
        el('div', {}, el('label', { class: 'label', for: 'settlement', text: L('settlementInput') }), el('div', { class: 'field' }, settlement), settlementErr)),
      el('div', {},
        el('p', { class: 'label', id: 'fx-cur', text: L('fxCurrency') }),
        seg(CURRENCIES.map((c) => ({
          id: c.id, pressed: state.fxCurrency === c.id, kids: [codeSpan(c.id)],
          // 통화를 바꾸면 앞 통화의 환율을 비운다. 옛 환율로 새 통화를 셈하지 않는다.
          onClick: () => { resetCopy(); setState(currencyPatch(state, c.id)); }
        })), { label: L('fxCurrency'), key: 'cur' }),
        el('label', { class: 'label', for: 'fx', text: L('fxInput') }), el('div', { class: 'field' }, rate), rateErr,
        el('p', { class: 'hint', text: L('fxHint') }))));
  details.addEventListener('toggle', () => { extrasOpen = details.open; });
  return details;
}

function notice() {
  return el('p', { class: 'notice', 'data-notice': '', text: L('notice') });
}

function inputScreen() {
  return el('div', { class: 'wrap' },
    langBar(),
    el('h1', { class: 'h1', text: L('title') }),
    el('p', { class: 'lead', text: L('lead') }),
    el('section', { class: 'card', 'aria-labelledby': 'q1' },
      el('h2', { class: 'q', id: 'q1' }, el('span', { class: 'q-n', text: '1' }), L('q1')), trackSeg(), hintLine('track')),
    el('section', { class: 'card', 'aria-labelledby': 'q2' },
      el('h2', { class: 'q', id: 'q2' }, el('span', { class: 'q-n', text: '2' }), L('q2'), el('small', { text: L('q2Hint') })), topikSeg(), hintLine('topik')),
    el('section', { class: 'card', 'aria-labelledby': 'q3' },
      el('h2', { class: 'q', id: 'q3' }, el('span', { class: 'q-n', text: '3' }), L('q3'), el('small', { text: L('q3Hint') })), fundsBlock(false)),
    extrasBlock(),
    notice(),
    sharingLine());
}

/** 큰 숫자 글을 노드로 나눈다. 원화 기호(₩)만 <span class="hero-cur">로 감싸 가볍게 보이고, 나머지(+ · − · 숫자)는 글 노드다.
 *  이어 붙인 textContent는 받은 글과 똑같다. */
function heroNumNodes(text) {
  const out = [];
  String(text).split('₩').forEach((part, i) => {
    if (i) out.push(el('span', { class: 'hero-cur', text: '₩' }));
    if (part) out.push(part);
  });
  return out;
}

function heroContent(r) {
  const h = r.hero;
  const kids = [el('h1', { class: 'hero-k', tabindex: '-1' }, L('heroKicker', { visa: h.visa }))];
  if (h.rule && h.gap !== null) {
    const fx = localText(h.gap, r.fx, state.lang);
    kids.push(
      el('strong', { class: 'hero-num', 'data-gap': String(h.gap) }, ...heroNumNodes(formatGap(h.gap, state.lang))),
      el('p', { class: 'hero-say', text: gapSentence(h.gap, state.lang) }),
      fx ? el('p', { class: 'hero-note', text: fx }) : null,
      el('dl', { class: 'hero-facts' },
        el('div', {}, el('dt', { text: L('heroStandard', { region: regionName(h.region, state.lang) }) }), el('dd', { text: formatWonShort(h.rule.won, state.lang) })),
        el('div', {}, el('dt', { text: L('heroMine') }), el('dd', { text: formatWonShort(r.fundsWon, state.lang) }))));
  } else if (r.fundsWon === null) {
    // 자금 칸을 비우거나 틀리게 고친 때: 이전 차액을 남기지 않고 금액을 넣어 달라고만 한다.
    kids.push(el('p', { class: 'hero-check hero-status', 'data-hero-status': 'funds', text: L('fundsNeeded') }), el('p', { class: 'hero-note', text: L('fundsNeededNote') }));
  } else {
    kids.push(el('p', { class: 'hero-check hero-status', 'data-hero-status': '', text: L('needsCheck') }), el('p', { class: 'hero-note', text: L(h.reason) }));
  }
  kids.push(el('button', {
    type: 'button', class: 'toggle', 'aria-pressed': h.region === 'metro' ? 'true' : 'false', 'data-key': 'metro',
    onclick: () => { resetCopy(); setState({ region: state.region === 'metro' ? 'local' : 'metro' }); }
  }, el('i', { 'aria-hidden': 'true' }), el('span', { text: L('heroMetroToggle') })));
  // 검정 판 안에는 큰 숫자 · 상태 · 비교 2칸 · 수도권 토글과 한 줄 출처 · 확인일만 둔다(몽골 서류 · 예정 안내는 판 아래 notesContent).
  const src = h.rule || h.staleRule;
  if (src) {
    kids.push(el('p', { class: 'hero-src', 'data-meta': 'source' },
      el('span', { class: 'hero-src-k', text: L('source') + ' ' }),
      extLink(src.source.url, pickData(src.source.title, state.lang), { lang: state.lang === 'mn' ? 'en' : null }),
      el('span', { class: 'hero-date' }, L('checked') + ' ', dateSpan(src.checkedAt))));
  }
  return clean(kids);
}

/** 몽골 서류 글에서 굵게 보일 핵심 조건(발급 기한 · 예치 기간 · 출금 금지). 글은 core의 proofText 그대로이고 여기서는 찾기만 한다. */
function proofKeys(proof, lang) {
  const i = proof.issuedWithinDays, h = proof.heldDays;
  if (lang === 'en') return ['within ' + i + ' days', 'at least ' + h + ' days', 'without withdrawal'];
  if (lang === 'mn') return [i + ' хоногийн дотор', h + ' хоног ба түүнээс дээш', 'таталгүй'];
  return [i + '일 안', h + '일 이상', '출금하지 않고'];
}

/** 글 속 낱말을 <strong> 노드로 나눠 돌려준다(HTML 문자열 해석 없이 글자 노드만). 못 찾은 낱말은 건너뛴다. */
function emphasize(text, keys) {
  const out = [];
  let rest = text;
  for (;;) {
    let at = -1, key = '';
    for (const k of keys) {
      const i = rest.indexOf(k);
      if (i !== -1 && (at === -1 || i < at)) { at = i; key = k; }
    }
    if (at === -1) break;
    if (at > 0) out.push(rest.slice(0, at));
    out.push(el('strong', { text: key }));
    rest = rest.slice(at + key.length);
  }
  if (rest) out.push(rest);
  return out;
}

/** 판과 복사 단추 아래 밝은 안내 줄: 위쪽 전체 폭 소제목 + 내용(몽골 서류 · 예정 안내). 없으면 빈 목록. */
function notesContent(r) {
  const kids = [];
  const item = (key, ...body) => kids.push(el('div', { class: 'side-note', 'data-note': key }, el('h3', { class: 'side-note-h', text: L(key) }), el('p', {}, ...body)));
  if (r.proof) item('proofLabel', ...emphasize(proofText(r.proof, state.lang), proofKeys(r.proof, state.lang)), ' ', extLink(r.proof.source.url, L('kvacName')));
  // 날짜(2026-10-07)는 줄 끝에서 쪼개지지 않게 묶는다.
  for (const w of r.waivers) item('planLabel', ...nobrDates(L('waiver', { level: w.topik, date: w.basis })));
  if (!kids.length) return [];
  // 좁은 화면: 제목 줄(몽골 서류 · 예정 안내)과 부제 줄(발급 · 예치 · 출금 조건)을 깔끔히 나눈 접이식 안내. 넓은 화면: 늘 펼친 가로 2열 띠.
  const sum = policySummary(r);
  const fold = el('details', { class: 'policy-fold', 'data-policy-fold': '', open: WIDE.matches || policyOpen },
    el('summary', { class: 'policy-sum', 'data-key': 'policy' },
      el('span', { class: 'policy-line' },
        el('span', { class: 'policy-title' }, ...nobrVisa(sum.head), sum.tail ? el('span', { class: 'policy-title-sub' }, ...nobrVisa(sum.tail)) : null),
        sum.sub ? el('span', { class: 'policy-sub' }, ...nobrVisa(sum.sub)) : null),
      icon('down')),
    el('div', { class: 'policy-in' }, kids));
  fold.addEventListener('toggle', () => {
    if (WIDE.matches) { if (!fold.open) fold.open = true; return; }
    policyOpen = fold.open;
  });
  return [fold];
}

/** 접이식 안내의 제목(항목 이름)과 부제(핵심 서류 조건). */
function policySummary(r) {
  const titles = [];
  if (r.proof) titles.push(L('proofLabel'));
  if (r.waivers.length) titles.push(L('planLabel'));
  return {
    head: titles[0] || '',
    tail: titles.length > 1 ? ' · ' + titles.slice(1).join(' · ') : '',
    sub: r.proof ? L('foldProof', { issued: r.proof.issuedWithinDays, held: r.proof.heldDays }) : ''
  };
}

function actsContent(r) {
  // 자금이 비면 복사 단추를 막는다(이전 금액이나 빈 금액으로 조건표를 만들지 않는다).
  const noFunds = r.fundsWon === null;
  const kids = [
    el('button', {
      type: 'button', id: 'btn-copy', class: 'cta', 'data-key': 'copy', 'data-copy': '', disabled: noFunds,
      'aria-describedby': noFunds ? 'copy-need' : null, onclick: () => { doCopy(); }
    }, icon('copy'), el('span', { text: L('copy') })),
    el('a', { class: 'cta-2', href: APP_URL, 'data-app': '' }, el('span', { class: 'cta-2-in', text: L('openApp') }), icon('out')),
    // 결과 카드(그림 파일)는 이 브라우저에서만 그린다. 자금이 비면 복사처럼 막는다.
    el('button', {
      type: 'button', id: 'btn-card', class: 'cta-card', 'data-key': 'card', disabled: noFunds,
      'aria-describedby': noFunds ? 'copy-need' : null, onclick: () => { doSaveCard(); }
    }, el('span', { text: L('saveCard') })),
    el('p', {
      id: 'card-note', class: 'copy-note card-note' + (cardStatus ? (cardStatus === 'failed' ? ' warn' : ' ok') : ''), role: 'status', 'aria-live': 'polite',
      text: !noFunds && cardStatus ? L(CARD_NOTES[cardStatus]) : ''
    })
  ];
  if (noFunds) {
    kids.push(el('p', { class: 'copy-note warn', id: 'copy-need', 'data-copy-need': '', text: L('copyNeedsFunds') }));
  } else if (copyStatus) {
    kids.push(el('p', { class: 'copy-note ' + (copyStatus.ok ? 'ok' : 'warn'), role: 'status', text: L(copyStatus.ok ? 'copyOk' : 'copyFail') }));
    if (!copyStatus.ok) {
      // 수동 복사 칸은 늘 지금 조건(필터 · 지역 · 환율 포함)의 조건표로 다시 채운다.
      copyStatus.text = buildSummary(r, state.lang);
      kids.push(el('label', { class: 'label', for: 'manual', text: L('manualLabel') }),
        el('textarea', { id: 'manual', class: 'manual', readonly: true, value: copyStatus.text }));
    }
  }
  return kids;
}

function programCard(item, r) {
  const p = item.program;
  const kids = [];
  // ① 접수 상태: 모든 카드의 맨 위 같은 자리.
  // 마감 과정은 배지 안에 짧은 상태 한 줄만, 「다음 학기 요강 대기」는 배지 옆 작은 보조 글씨로 둔다(대학명이 카드의 주인공).
  const closedNow = item.window.state === 'closed';
  kids.push(el('p', { class: 'status is-' + item.window.state, 'data-status': item.window.state, 'data-closed': item.closed ? '' : null },
    el('span', { class: 'status-chip' }, el('span', { class: 'vh', text: L('statusLabel') + ': ' }),
      closedNow ? L('closedShort') : nobrDates(windowText(item, state.lang))),
    closedNow ? el('span', { class: 'status-sub', text: L(hasNextPublishedSchedule(p) ? 'closedSeeSchedule' : 'closedNext') }) : null));
  // ② 대학명 · 지역 · 입학 시기
  kids.push(dataText('h4', 'pg-nm', p.name));
  kids.push(el('p', { class: 'pg-sub' }, dataText('span', '', p.place), ', ', dataText('span', '', p.majors)));
  if (p.term) kids.push(dataText('p', 'pg-sub', p.term));
  // ③ 한국어 · 재정 기준
  kids.push(el('ul', { class: 'conds' }, conditionTexts(item, state.lang).map((c) => {
    const kind = c.ok === null ? 'check' : c.ok ? 'ok' : 'lack';
    return el('li', { class: 'is-' + kind }, icon(kind), el('span', { text: c.text }));
  })));
  if (item.stale) kids.push(el('p', { class: 'stale' }, L('needsCheck') + ': ' + L('staleReason')));

  // ④ 첫 해 비용 표와 합계에 빠진 항목
  const dl = el('dl', {});
  for (const line of item.costs.lines) {
    dl.append(
      el('dt', {}, lineLabel(line, state.lang), line.note ? dataText('small', '', line.note) : null),
      el('dd', { class: line.won < 0 ? 'minus' : null, text: formatWon(line.won, state.lang) }));
  }
  // 장학금 감면이 없는 카드도 같은 줄 수로 맞추도록 조용한 「장학금 | 해당 없음」 줄을 둔다.
  // 90일 경과 과정(stale)과 장학금 확인 대기(scholarshipPending)에는 붙이지 않는다(옛 자료로 없다고 단정하지 않는다).
  if (!item.stale && !item.costs.scholarshipPending && !item.costs.lines.some((x) => x.key === 'scholarship')) {
    dl.append(el('dt', { class: 'is-none', 'data-scholarship-none': '' }, L('scholarshipNoneLabel')),
      el('dd', { class: 'is-none', text: L(hasConditionalScholarship(p) ? 'scholarshipConditional' : 'scholarshipNone') }));
  }
  // 합계는 따로 묶어 비용 상자 아래쪽에 붙인다(장학금 줄이 없는 카드도 넓은 화면에서 합계 선이 같은 높이에 온다).
  const totalDl = el('dl', { class: 'cost-total' },
    el('dt', { class: 'sum', text: L('total') }), el('dd', { class: 'sum', 'data-total': String(item.costs.total), text: formatWon(item.costs.total, state.lang) }));
  const fx = localText(item.costs.total, r.fx, state.lang);
  const pending = scholarshipPendingText(item.costs, state.lang);
  kids.push(el('div', { class: 'cost' }, el('h4', { text: L('costTitle') }), dl, totalDl,
    fx ? el('p', { class: 'fx', text: fx }) : null,
    pending ? el('p', { class: 'pending', 'data-pending': '', text: pending }) : null));
  if (item.costs.missing.length) {
    kids.push(el('p', { class: 'miss', 'data-missing': '' }, el('b', { text: L('missing') + ':' }), ' ' + missingNames(item.costs.missing, state.lang).join(', ')));
  }
  const ll = livingLine(item, state.lang);
  if (ll) {
    const fx2 = localText(item.myTotal, r.fx, state.lang);
    kids.push(el('p', { class: 'living', 'data-living': '' }, ll, fx2 ? ' ' + fx2 : null));
  }
  // ⑤ 지원 조건 · 비용 안내는 그대로, 장학금 · 접수 상세는 비용 표 바로 아래에 접어 둔다(세 열이 같은 가로선에 맞고 빈 공백도 없다).
  const notes = programNotes(p, state.lang);
  // 지원 조건 · 비용 안내는 작은 인라인 라벨이 붙은 차분한 본문 한 구역(비용 표 · 합계보다 한 단계 물러선다).
  const shown = el('dl', { class: 'notes is-brief' });
  const more = el('dl', { class: 'notes' });
  for (const note of notes) {
    if (note.key === 'requiresNote' || note.key === 'costsNote') {
      shown.append(el('div', { class: 'brief' }, el('dt', { text: note.label }), dataLong('dd', '', p[note.key], { bullets: true })));
    } else {
      more.append(el('dt', { text: note.label }), dataLong('dd', '', p[note.key]));
    }
  }
  if (more.childNodes.length) {
    kids.push(el('details', { class: 'card-more' },
      el('summary', { 'data-key': 'more:' + p.id }, el('span', { text: L('cardMore') }), icon('down')), more));
  }
  if (state.lang === 'mn' && shown.childNodes.length) {
    // 몽골어 화면: 영어로 보이는 지원 조건 · 비용 안내를 「대학 공식 영어 요강 인용」 상자 하나로 묶고, 낯선 용어 풀이를 붙인다.
    const gloss = glossaryText(p, state.lang);
    kids.push(el('figure', { class: 'en-quote', 'data-en-quote': '' },
      el('figcaption', { class: 'en-quote-h', text: L('enQuoteLabel') }),
      shown,
      gloss ? el('p', { class: 'gloss', 'data-gloss': '', text: gloss }) : null));
  } else {
    kids.push(shown);
  }
  // ⑥ 모집 요강 출처는 설명 바로 아래에 붙인다.
  kids.push(el('p', { class: 'src' }, L('officialGuide') + ': ',
    extLink(p.source.url, pickData(p.source.title, state.lang), { lang: state.lang === 'mn' ? 'en' : null }),
    el('span', { class: 'sep' }, L('checked') + ' ', dateSpan(p.checkedAt))));
  return el('li', { class: 'pg ' + (item.fit ? 'is-fit' : 'is-review'), 'data-program': p.id }, el('div', { class: 'pg-in' }, kids));
}

function listContent(r) {
  const hidden = hiddenText(r, state.lang);
  const kids = [
    el('h2', { class: 'list-h', text: L('listTitle') }),
    el('p', { class: 'preface', text: L('listPreface') })
  ];
  // 영어 자료 안내와 약어 풀이는 목록 제목 아래 차분한 한 줄 부제로 둔다(색 상자를 쌓지 않는다).
  const note = dataNoteText(r, state.lang);
  if (note) kids.push(el('p', { class: 'data-note', 'data-data-note': '', text: note }));
  kids.push(el('div', { class: 'filter' },
    el('button', {
      type: 'button', class: 'toggle', 'aria-pressed': state.openOnly ? 'true' : 'false', 'data-key': 'openOnly',
      onclick: () => { resetCopy(); setState({ openOnly: !state.openOnly }); }
    }, el('i', { 'aria-hidden': 'true' }), el('span', { text: L('openOnly') })),
    hidden ? el('small', { 'data-hidden': '', text: hidden }) : null));
  // 숨김은 evaluate가 이미 했다(복사표와 같은 목록).
  for (const [key, cls, shown] of [['groupFit', 'is-fit', r.groups.fit], ['groupReview', 'is-review', r.groups.review]]) {
    kids.push(el('h3', { class: 'sec ' + cls }, el('span', { text: L(key) }), el('b', { text: String(shown.length) })));
    if (!shown.length) kids.push(el('p', { class: 'empty', text: L('groupEmpty') }));
    else kids.push(el('ul', { class: 'pgs is-n' + Math.min(shown.length, 3), 'data-group': key }, shown.map((item) => programCard(item, r))));
  }
  // 몽골어 화면에만: 대학별 비용을 몽골어로 읽는 쪽으로 가는 글 링크 하나(장 261214-MARKETING-path-mn-search-pages).
  if (state.lang === 'mn') kids.push(el('p', { class: 'mn-pages' }, el('a', { href: '/study-abroad/mn/', hreflang: 'mn', 'data-mn-pages': '', text: L('mnPagesLink') + '\u00a0→' })));
  return clean(kids);
}

function resultScreen() {
  const r = evaluate(state);
  lastResult = r;
  heroBox = el('section', { class: 'hero', 'aria-live': 'polite' }, heroContent(r));
  actsBox = el('div', { class: 'acts' }, actsContent(r));
  notesBox = el('div', { class: 'side-notes', 'data-side-notes': '' }, notesContent(r));
  // 목록 전체는 aria-live로 두지 않는다(글자를 칠 때마다 카드 전체가 다시 읽힌다). 바뀐 차액은 위 검정 판이 알린다.
  listBox = el('section', { class: 'list' }, listContent(r));
  mineLine = el('span', { class: 'mine-val' }, ...nobrVisa(conditionsLine(state, state.lang)));
  // 좁은 화면: 「내 조건: …」 한 줄과 「조건 바꾸기」만 보이고, 누르면 그 자리에서 펼쳐 고친다. 넓은 화면: 늘 펼침.
  const mine = el('details', { class: 'mine', 'data-mine': '', open: WIDE.matches || mineOpen },
    el('summary', { class: 'mine-sum', 'data-key': 'mine' },
      el('span', { class: 'mine-line' }, el('b', { text: L('mineTitle') + ': ' }), mineLine),
      el('span', { class: 'mine-edit' }, el('span', { text: L('mineEdit') }), icon('down'))),
    el('section', { class: 'mine-in', 'aria-labelledby': 'mine-h' },
      el('h2', { class: 'q', id: 'mine-h', text: L('mineTitle') }),
      el('div', {}, el('p', { class: 'label', text: L('q1') }), trackSeg(), hintLine('track')),
      // 질문과 시험 이름을 두 줄로 나눈다(몽골어에서 「(TOPIK))」만 다음 줄로 떨어지지 않게).
      el('div', {}, el('p', { class: 'label' }, L('q2'), el('small', { class: 'label-sub', text: L('q2Hint') })), topikSeg(), hintLine('topik')),
      el('div', {}, el('p', { class: 'label', text: L('q3') }), fundsBlock(true)),
      extrasBlock()));
  mine.addEventListener('toggle', () => {
    if (WIDE.matches) { if (!mine.open) mine.open = true; return; }
    mineOpen = mine.open;
  });
  // 조건을 고치는 곳은 「내 조건」 한 곳이다(좁은 화면은 접힌 한 줄, 넓은 화면은 오른쪽 위 카드).
  // 넓은 화면: 위 2열(왼쪽 검정 판 · 복사 · 고지, 오른쪽 내 조건) + 아래 전체 폭 비교 카드.
  return el('div', { class: 'wrap is-result' },
    langBar(),
    el('div', { class: 'grid' },
      // 고지는 상단 판과 복사 단추 바로 아래 한 번만 둔다(390px 첫 화면 안에서 보인다).
      // 몽골 서류 · 예정 안내는 검정 판 밖, 복사 단추 아래 밝은 안내 줄로 둔다.
      el('div', { class: 'side' }, heroBox, actsBox, notesBox, notice()),
      el('div', { class: 'mine-col' }, mine),
      el('div', { class: 'main' }, listBox,
        el('a', { class: 'cta-2 to-expiry', href: '/study-abroad/topik-expiry/#' + state.lang, 'data-expiry': '' }, el('span', { class: 'cta-2-in', text: L('openExpiry') })))),
    sharingLine());
}

// 넓은 화면에서는 summary를 숨기므로, 좁을 때 접어 둔 「내 조건」 · 안내가 넓어지는 순간 반드시 펼친다(닫힌 채 숨지 않게).
function syncWide() {
  const mine = root.querySelector('details.mine');
  if (mine) mine.open = WIDE.matches || mineOpen;
  const fold = root.querySelector('details.policy-fold');
  if (fold) fold.open = WIDE.matches || policyOpen;
}
if (typeof WIDE.addEventListener === 'function') WIDE.addEventListener('change', syncWide);
else if (typeof WIDE.addListener === 'function') WIDE.addListener(syncWide);
// 창 크기 바뀜 알림을 놓치는 브라우저도 넓은 화면에서 닫힌 채 남지 않게 한 번 더 맞춘다.
window.addEventListener('resize', () => { if (WIDE.matches) syncWide(); });

/** 조건 칸의 글을 고칠 때: 입력 칸은 두고 결과만 다시 그린다(적던 칸의 초점을 잃지 않는다). */
function refresh() {
  if (state.screen !== 'result' || !heroBox) return;
  const r = evaluate(state);
  lastResult = r;
  heroBox.replaceChildren(...clean(heroContent(r)));
  actsBox.replaceChildren(...clean(actsContent(r)));
  notesBox.replaceChildren(...clean(notesContent(r)));
  listBox.replaceChildren(...clean(listContent(r)));
  if (mineLine) mineLine.replaceChildren(...clean(nobrVisa(conditionsLine(state, state.lang))));
}

function render() {
  const active = document.activeElement?.closest?.('[data-key]')?.getAttribute('data-key') || null;
  // data-key가 없는 칸(결과 화면 자금 칸 #funds 등)은 id로 초점을 되살린다(Enter로 다시 그려도 초점이 body로 떨어지지 않게).
  const activeId = active ? null : document.activeElement?.id || null;
  document.documentElement.lang = HTML_LANG[state.lang];
  document.title = L('pageTitle');
  heroBox = actsBox = notesBox = listBox = mineLine = lastResult = null;
  root.replaceChildren(state.screen === 'result' ? resultScreen() : inputScreen());
  if (active) {
    const again = [...root.querySelectorAll('[data-key]')].find((n) => n.getAttribute('data-key') === active);
    again?.focus({ preventScroll: true });
  } else if (activeId) {
    const again = document.getElementById(activeId);
    if (again && root.contains(again)) again.focus({ preventScroll: true });
  }
}

/**
 * 조건표를 클립보드에 넣는다. isStillCurrent는 이 복사가 아직 최신인지(더 새 복사가 없고 조건도 그대로인지) 묻는다.
 * 새 방식(writeText)이 늦게 거절된 사이 더 새 복사가 시작됐거나 조건이 바뀌었으면, 옛 글로 최신 클립보드를 덮지 않게
 * 옛 방식(execCommand) 대체 복사를 하지 않고 바로 false로 끝낸다.
 */
async function copyText(text, isStillCurrent = () => true) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* 아래의 옛 방식으로 한 번 더(아직 최신일 때만) */ }
  if (!isStillCurrent()) return false;
  let area = null;
  try {
    area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    return document.execCommand('copy') === true;
  } catch {
    return false;
  } finally {
    area?.remove();
  }
}

/**
 * 복사가 끝났을 때. 더 새 복사가 시작됐으면 아무것도 바꾸지 않는다. 실패면 끝난 시점의 최신 조건으로 수동 복사 칸을 채우고,
 * 성공이어도 기다리는 동안 조건이 바뀌었으면 옛 조건표를 「복사했어요」로 알리지 않는다.
 */
function copyDone(seq, rev, ok, summaryText, startedOnCopyBtn = false) {
  if (seq !== copySeq) return;
  if (ok && rev !== stateRev) return;
  // 기다리는 사이 자금 칸이 비었으면 수동 복사 칸도 열지 않는다(복사 단추가 막힌 상태 그대로).
  if (state.fundsManwon === null) return;
  copyStatus = ok ? { ok: true, text: summaryText } : { ok: false, text: '' };
  if (state.screen !== 'result' || !actsBox) return;
  // actsContent가 지금 상태로 조건표를 다시 만든다(실패 칸은 늘 최신 조건).
  // 복사 단추를 새로 만들면 초점이 body로 떨어지므로, 단추에 있던 초점(또는 execCommand 임시 영역 제거로 떨어진 초점)은 새 단추로 돌려놓는다.
  const active = document.activeElement;
  const hadCopyFocus = active?.id === 'btn-copy' || (startedOnCopyBtn && (!active || active === document.body));
  const hadAppFocus = active?.classList?.contains('cta-2') === true;
  actsBox.replaceChildren(...clean(actsContent(lastResult || evaluate(state))));
  if (ok && hadCopyFocus) root.querySelector('#btn-copy')?.focus({ preventScroll: true });
  else if (ok && hadAppFocus) root.querySelector('.cta-2')?.focus({ preventScroll: true });
  if (!ok) {
    const area = root.querySelector('#manual');
    area?.focus({ preventScroll: true });
    area?.select();
  }
}

async function doCopy() {
  // 자금이 비었으면 복사하지 않는다(단추도 막혀 있다). 이전 금액으로 만든 조건표를 내보내지 않는다.
  if (state.fundsManwon === null) return;
  const seq = ++copySeq;
  const rev = stateRev;
  const startedOnCopyBtn = document.activeElement?.id === 'btn-copy';
  const fresh = evaluate(state);
  if (lastResult && fresh.today !== lastResult.today) refresh();
  const summaryText = buildSummary(lastResult || fresh, state.lang);
  // 대체 복사(execCommand) 직전에 묻는다: 더 새 복사가 없고 조건도 그대로인가.
  const isStillCurrent = () => seq === copySeq && rev === stateRev;
  const ok = await copyText(summaryText, isStillCurrent);
  if (ok) {
    copyDone(seq, rev, true, summaryText, startedOnCopyBtn);
  } else {
    copyDone(seq, rev, false, summaryText, startedOnCopyBtn);
  }
}

const CARD_NOTES = Object.freeze({ saved: 'cardSaved', shared: 'cardShared', failed: 'cardFailed' });

/** 결과 카드 저장. 그리는 사이 조건이 바뀌거나 다시 누르면 늦게 온 결과로 안내를 덮지 않는다. 서버로는 아무것도 보내지 않는다. */
async function doSaveCard() {
  if (state.fundsManwon === null || cardBusy) return;
  const seq = ++cardSeq;
  const rev = stateRev;
  const fresh = evaluate(state);
  if (lastResult && fresh.today !== lastResult.today) refresh();
  const model = buildShareCardModel(lastResult || fresh, state.lang);
  cardBusy = true;
  root.querySelector('#btn-card')?.setAttribute('aria-busy', 'true');
  let out = 'failed';
  try {
    out = model ? await saveShareCard(model, { doc: document, nav: navigator, win: window }) : 'failed';
  } catch {
    // 어떤 브라우저, WebView 예외도 미처리 거부 없이 실패 안내로 모은다
    out = 'failed';
  } finally {
    cardBusy = false;
    root.querySelector('#btn-card')?.removeAttribute('aria-busy');
  }
  if (seq !== cardSeq || rev !== stateRev || out === 'cancelled') return;
  cardStatus = out;
  // 이미 있는 알림 칸(role=status)에 글만 넣어 화면 낭독기가 읽게 한다.
  const note = root.querySelector('#card-note');
  if (!note) return;
  note.textContent = L(CARD_NOTES[out]);
  note.className = 'copy-note card-note ' + (out === 'failed' ? 'warn' : 'ok');
}

window.addEventListener('popstate', (ev) => {
  if (ev.state && ev.state.studyCheck === 'result' && state.track && state.topik !== null) {
    if (state.screen !== 'result') { copyStatus = null; cardStatus = null; fundsDraft = null; setState({ screen: 'result' }); }
  } else if (state.screen === 'result') {
    copyStatus = null; cardStatus = null; fundsDraft = null; setState({ screen: 'input' });
  }
});

// 한국 날짜 자정이 지나 탭으로 돌아오면 복사 전에도 접수 상태를 바로 다시 계산한다.
function refreshIfDateChanged() {
  if (state.screen !== 'result' || !lastResult) return;
  const fresh = evaluate(state);
  if (fresh.today !== lastResult.today) refresh();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshIfDateChanged(); });
window.addEventListener('focus', refreshIfDateChanged);

// 이 탭에 적어 두신 것 가운데 상자가 아직 모르는 것을 알리고, 빈칸을 채운다. 옛 탭을 새로 고치신 것일 수 있어, 다른 탭에서 나중에 고르신 것은 덮지 않는다(true).
const mine = (key) => (state.given.includes(key) ? null : state[key]);
me?.tell({ aim: mine('track'), grade: mine('topik'), fund: state.fundsManwon === null ? null : state.fundsManwon * 10000 }, true);
suggest();
save();
render();
// 알려 주신 것으로 이 화면이 달라질 때만, 화면이 다 선 뒤에 한 번 여쭙는다.
if (me && me.sharing() === null) setTimeout(() => {
  if (state.screen === 'result') return;
  me.invite({
    slots: Object.fromEntries(Object.entries(SLOTS).map(([key, slot]) => [slot, () => state.screen !== 'result' && state[key] === null])), lang: () => state.lang, foot: 'page',
    done: (yes) => { if (yes) suggest(); setState({}); }
  });
}, 700);
