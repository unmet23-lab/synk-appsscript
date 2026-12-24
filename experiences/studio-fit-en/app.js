/* 영문 60초 광고 견적 진단 화면(/en/studio/fit/): 네 가지 고르기, 추천 구성과 준비 메모, 이 브라우저에서만 만드는 1장 광고 진단서.
   접근성, 인계 1회 소비, 철회 동기화, 복사 흐름은 한국어 experiences/studio-fit/app.js와 같다. */
import {
  STORE_KEY, REQUEST_OPENS_AT, REQUEST_OPENS_NOTE, AUDIT_OPENS_NOTE, CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, NOTICES, COPY, HANDOFF_NOTES,
} from './data.mjs?v=1';
import {
  cleanPick, isComplete, isDimBudget, resultOf, memoOf, makeStore, whatLabel, labelOf, auditRequestText, requestUrlOf,
} from './core.mjs?v=1';
import {
  AUDIT_LIMITS, HOOK_LABELS, AUDIT_NONE_LINE, checkAuditForm, buildAudit, freshAuditState, auditAfterPick, auditText, auditTitle,
  auditMailHref, showFound,
} from './audit.mjs?v=1';
import {
  HANDOFF_REDEEM_URL, HANDOFF_REVOKED_KEY, DIAGNOSIS_URL, EMPTY_STATUSES, parseDiagnosisHandoff, redeemDiagnosisHandoff, applyDiagnosisHandoff,
  cleanHandoffUrl, handoffRevoked, revokedStore,
} from './handoff.mjs?v=1';
import { buildShareCardModel, saveShareCard } from './share-card.mjs?v=1';

const app = document.getElementById('app');
const A = COPY.audit;

/** 진단 인계 답을 기다리는 사이에 손님이 직접 고른 칸 이름(처음부터는 'reset'). 늦게 온 답은 여기 없는 칸만 채운다 */
const userTouched = new Set();
/** 진단에서 넘어온 코드를 채우지 못했을 때 한 줄 안내. 손님이 직접 고르거나 결과를 열거나 처음부터 누르면 지운다 */
let handoffNote = '';
/** #audit로 들어온 손님은 결과가 열릴 때 진단서 칸으로 한 번 데려간다 */
let wantsAudit = /(^|[#&])audit(&|$)/.test(window.location.hash);

/** 작은 요소 만들기. 글은 늘 textContent로 넣는다 */
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const QUESTIONS = [
  { key: 'cat', no: '01', ...COPY.q.cat, list: CATEGORIES },
  { key: 'place', no: '02', ...COPY.q.place, list: PLACES },
  { key: 'budget', no: '03', ...COPY.q.budget, list: BUDGETS },
  { key: 'feel', no: '04', ...COPY.q.feel, list: FEELS },
];
const INDUSTRY_Q = { key: 'ind', ...COPY.q.ind, list: INDUSTRIES };

let store;
let state;
/** 결과 화면의 조건 바꾸기를 펼쳐 두었는지(다시 그려도 그대로 둔다) */
let changeOpen = false;
/** 복사 차례 번호: 복사가 끝나기 전에 화면이 바뀌면 늦게 온 결과로 새 화면을 건드리지 않는다 */
let copySeq = 0;
/** 카드 차례 번호: 그리는 사이에 조건이 바뀌거나 다시 누르면 늦게 온 결과로 안내를 덮지 않는다 */
let cardSeq = 0;
let cardBusy = false;
/* 진단서: 적던 칸과 만든 진단서. 이 창의 기억에만 두고 저장하지 않는다 */
let auditState = freshAuditState();

const save = () => store.save(state);

function top() {
  return h('header', { class: 'top' },
    h('a', { class: 'brand', href: '/en/studio/', 'aria-label': 'SYNK PULSE' },
      h('img', { src: '/assets/v13/img/synk-master-dark.svg', alt: 'SYNK', width: '89', height: '22' }),
      h('span', { class: 'brand-sub' }, 'PULSE')),
    h('span', { class: 'top-right' },
      h('span', { class: 'meta' }, COPY.noSignIn),
      h('a', { class: 'lang-switch', href: COPY.koHref, hreflang: 'ko', lang: 'ko' }, COPY.koLink)));
}

function show(...nodes) {
  app.replaceChildren(...nodes);
}

/** 다시 그린 뒤에도 방금 누른 칸에 초점을 돌려준다 */
function keepFocus(fn) {
  const key = document.activeElement?.dataset?.key;
  fn();
  if (key) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

const MOVE_KEYS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * 고르는 줄 안의 화살표, Home, End 이동(WAI-ARIA 라디오 묶음): 옮긴 칸을 바로 고르고 초점도 옮긴다.
 * 넷째 물음을 화살표로 채워도 결과는 바로 열지 않는다(결과 보기 단추나 아무 칸을 누르면 열린다).
 */
function grooveKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const opts = [...e.currentTarget.querySelectorAll('[role="radio"]')];
  let at = opts.indexOf(document.activeElement);
  if (at < 0) at = Math.max(0, opts.findIndex((o) => o.getAttribute('aria-checked') === 'true'));
  let to;
  if (e.key in MOVE_KEYS) to = (at + MOVE_KEYS[e.key] + opts.length) % opts.length;
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = opts.length - 1;
  else return;
  e.preventDefault();
  const dataKey = String(opts[to].dataset.key || '');
  const [key, id] = dataKey.split(':');
  if (key && id) {
    choose(key, id, { fromArrow: true });
    document.querySelector(`[data-key="${CSS.escape(dataKey)}"]`)?.focus({ preventScroll: true });
  } else opts[to].focus();
}

/* 고르는 줄: 회색 홈 하나 안에 고른 칸만 검은 알약이 뜬다. compact는 글자 길이만큼의 알약이 줄을 바꿔 가며 놓인다 */
function groove(q, { compact = false } = {}) {
  const value = state.pick[q.key];
  return h('div', { class: `groove g-${q.key}${compact ? ' compact' : ''}`, role: 'radiogroup', 'aria-label': q.short, onkeydown: grooveKey },
    q.list.map((o, i) => {
      const on = value === o.id;
      const dim = q.key === 'budget' && isDimBudget(state.pick.cat, o.id);
      return h('button', {
        type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', tabindex: on || (!value && i === 0) ? '0' : '-1',
        class: `opt${on ? ' on' : ''}${dim ? ' dim' : ''}`, 'data-key': `${q.key}:${o.id}`,
        onclick: () => choose(q.key, o.id),
      },
      optLabel(q, o),
      !compact && o.sub ? h('span', { class: 'opt-sub' }, dim ? `${o.sub}, ${COPY.productOnly}` : o.sub) : null);
    }));
}

/** 칸 이름. 예산 칸은 통화와 숫자를 나눠 다섯 가격이 한눈에 비교되게 한다(글은 원문 그대로) */
function optLabel(q, o) {
  const m = q.key === 'budget' ? /^(KRW )(.+)$/.exec(o.label) : null;
  if (!m) return h('span', { class: 'opt-label' }, o.label);
  return h('span', { class: 'opt-label' }, h('span', { class: 'opt-unit' }, m[1]), h('span', { class: 'opt-num' }, m[2]));
}

/** 제품 광고일 때만 첫 물음 바로 아래 붙는 작은 라벨과 얇은 홈 */
function industryGroove() {
  if (state.pick.cat !== 'product') return null;
  return h('div', { class: 'sub-pick' }, h('p', { class: 'sub-title' }, INDUSTRY_Q.title), groove(INDUSTRY_Q, { compact: true }));
}

function budgetHint() {
  return isDimBudget(state.pick.cat, state.pick.budget) ? h('p', { class: 'hint', role: 'note' }, NOTICES.photoOnly) : null;
}

function choose(key, id, { fromArrow = false } = {}) {
  userTouched.add(key);
  // 업종은 제품 광고에만 있다: 업종을 골랐으면 갈래도 직접 고른 것으로 본다
  if (key === 'ind') userTouched.add('cat');
  handoffNote = '';
  const before = state.pick;
  // 화살표로 다 채운 뒤 고른 칸을 Enter, Space로 누르면 결과를 연다
  if (!fromArrow && state.screen === 'pick' && before[key] === id && isComplete(before)) {
    openResult();
    return;
  }
  state = { ...state, pick: cleanPick({ ...state.pick, [key]: id, ...(key === 'cat' && id !== 'product' ? { ind: null } : {}) }) };
  copySeq += 1;
  cardSeq += 1;
  auditState = auditAfterPick(auditState, before, state.pick).audit;
  // 네 물음이 다 찬 채로 누르면 결과를 연다(화살표로 먼저 다 채운 뒤에도). 제품 업종만 바꿀 때는 머문다
  if (!fromArrow && state.screen === 'pick' && key !== 'ind' && isComplete(state.pick)) {
    openResult();
    return;
  }
  save();
  keepFocus(() => (state.screen === 'result' ? renderResult(false) : renderPick()));
}

function openResult() {
  handoffNote = '';
  state = { ...state, screen: 'result' };
  changeOpen = false;
  save();
  renderResult(true);
}

/** 화살표로 네 물음을 다 채워 고르기 화면에 머물 때 결과로 가는 단추. 누르면 지금 네 값을 모두 직접 고른 것으로 본다 */
function seeResultButton() {
  if (!isComplete(state.pick)) return null;
  return h('button', { type: 'button', class: 'primary', id: 'see-result-btn', onclick: () => { QUESTIONS.forEach((q) => userTouched.add(q.key)); openResult(); } }, COPY.seeResult);
}

const openQuestions = () => QUESTIONS.filter((q) => !state.pick[q.key]);
const doneCount = () => QUESTIONS.length - openQuestions().length;
const progressBar = (cls) => h('div', { class: cls, 'aria-hidden': 'true' }, QUESTIONS.map((q) => h('span', { class: state.pick[q.key] ? 'on' : null })));

/* 1화면: 네 가지 고르기 */
function renderPick() {
  app.className = 'screen-pick';
  const left = openQuestions();
  const nextQ = left[0];
  show(
    top(),
    h('div', { class: 'pick-layout' },
      h('section', { class: 'intro pick-intro' },
        h('h1', { id: 'pick-title', tabindex: '-1' }, COPY.h1),
        h('p', { class: 'lead' }, COPY.lead),
        h('div', { class: 'progress' },
          h('p', { class: 'progress-text' }, h('b', {}, `${doneCount()} / ${QUESTIONS.length}`), ` ${COPY.selected}`),
          progressBar('progress-bar'),
          nextHint()),
        editorialCount()),
      h('div', { class: 'pick-main' },
        h('ol', { class: 'questions' },
          QUESTIONS.map((q) => h('li', { class: q === nextQ ? 'q is-next' : 'q' },
            h('h2', { class: 'q-title' }, h('span', { class: 'no', 'aria-hidden': 'true' }, q.no), h('span', {}, q.title)),
            q === nextQ && left.length === 1 ? h('p', { class: 'q-next-cue' }, COPY.lastCue) : null,
            groove(q),
            q.key === 'cat' ? industryGroove() : null,
            q.key === 'budget' ? budgetHint() : null))),
        seeResultButton(),
        storeLine(),
        diagBack())),
  );
}

/* 넓은 화면 왼쪽 열: 고른 개수를 큰 숫자로 보이고 다음 한 줄만 말한다 */
function editorialCount() {
  const done = doneCount();
  return h('div', { class: 'editorial-count' },
    h('p', { class: 'count-figure' },
      h('span', { class: 'sr-only' }, `${done} / ${QUESTIONS.length} ${COPY.selected}`),
      h('span', { class: 'count-now', 'aria-hidden': 'true' }, String(done)),
      h('span', { class: 'count-total', 'aria-hidden': 'true' }, `/ ${QUESTIONS.length}`)),
    progressBar('count-bar'),
    nextHint('count-next'));
}

/** 진행 표시 옆 다음 물음 한 줄 */
function nextHint(cls = 'progress-next') {
  const next = openQuestions()[0];
  return next ? h('p', { class: cls }, `${COPY.nextStep} ${next.no} ${next.short}`) : null;
}

/** 60초 진단으로 돌아가는 조용한 글 링크 한 줄 */
function diagBack() {
  return h('div', { class: 'diag-back' },
    handoffNote ? h('p', { class: 'diag-note', role: 'status' }, handoffNote) : null,
    h('p', {}, h('a', { href: DIAGNOSIS_URL }, COPY.diagBack)));
}

function storeLine() {
  return h('p', { class: 'foot-note' }, store.ok ? COPY.stored : COPY.notStored);
}

/** 지금 고른 조건 네 조각 */
function pickSummary(pick) {
  return [whatLabel(pick), labelOf(PLACES, pick.place), labelOf(BUDGETS, pick.budget), labelOf(FEELS, pick.feel)]
    .map((t) => h('span', { class: 'sum-item' }, t));
}

/* 결과 맨 위의 조건 요약 띠. 펼쳐서 누르면 바로 다시 계산한다 */
function changeBox(pick) {
  const list = pick.cat === 'product' ? [QUESTIONS[0], INDUSTRY_Q, ...QUESTIONS.slice(1)] : QUESTIONS;
  const rows = list.map((q) => h('div', { class: 'change-row' }, h('p', { class: 'row-label' }, q.short), groove(q, { compact: true })));
  return h('section', { class: 'change change-box', 'aria-label': COPY.selectedAnswers },
    h('div', { class: 'change-bar' },
      h('p', { class: 'change-sum' }, pickSummary(pick)),
      h('div', { class: 'change-acts' },
        h('button', {
          type: 'button', class: 'quiet toggle', id: 'change-toggle',
          'aria-expanded': changeOpen ? 'true' : 'false', 'aria-controls': 'change-panel', onclick: toggleChange,
        }, COPY.change),
        h('button', { type: 'button', class: 'quiet ghost', onclick: restart }, COPY.restart))),
    h('div', { class: 'change-rows', id: 'change-panel', hidden: !changeOpen }, rows));
}

function toggleChange() {
  changeOpen = !changeOpen;
  document.getElementById('change-panel').hidden = !changeOpen;
  document.getElementById('change-toggle').setAttribute('aria-expanded', changeOpen ? 'true' : 'false');
}

const arrow = () => h('span', { class: 'arr', 'aria-hidden': 'true' }, '→');

/* 2화면: 추천 구성이 먼저, 그다음 준비 메모 */
/** 의뢰서가 다시 열리기 전까지만 의뢰서 단추 위에 보이는 안내 */
const opensNote = (text) => (Date.now() < REQUEST_OPENS_AT ? h('p', { class: 'opens-note' }, text) : null);

function renderResult(fresh) {
  const r = resultOf(state.pick);
  if (!r) { state = { ...state, screen: 'pick' }; save(); renderPick(); return; }
  const memoText = memoOf(r);
  app.className = 'screen-result';
  show(
    top(),
    h('section', { class: 'intro result-intro' },
      h('h1', { tabindex: '-1', id: 'result-title' }, `${COPY.resultTitle} ${labelOf(CATEGORIES, r.pick.cat)}`)),
    changeBox(r.pick),
    h('div', { class: 'result-grid' },
      h('article', { class: 'pick-card', 'aria-labelledby': 'main-name' },
        h('p', { class: 'card-tag' }, COPY.mainTag),
        h('h2', { class: 'main-name', id: 'main-name' }, r.main.name),
        h('p', { class: 'price' }, r.main.price),
        h('p', { class: 'reason' }, r.reason),
        r.notices.filter((n) => n !== NOTICES.photoOnly).map((n) => h('p', { class: 'notice' }, n)),
        h('dl', { class: 'facts' },
          h('div', { class: 'fact-dir' }, h('dt', {}, COPY.direction), h('dd', {}, r.displayDirection)),
          h('div', { class: 'fact-alt' }, h('dt', {}, COPY.alt), h('dd', {}, h('b', {}, r.alt.name), ` ${r.alt.price}`))),
        h('p', { class: 'price-note' }, r.priceNote)),
      h('section', { class: 'memo-panel', 'aria-labelledby': 'memo-title' },
        h('h2', { id: 'memo-title' }, COPY.materials),
        h('ol', { class: 'mats' }, r.materials.map((m) => h('li', {}, m))),
        h('button', { type: 'button', class: 'primary', id: 'copy-btn', onclick: () => doCopy() }, COPY.copyBrief),
        h('p', { id: 'copy-note', class: 'copy-note', 'aria-live': 'polite' }),
        h('button', { type: 'button', class: 'card-save', id: 'card-btn', onclick: () => { doSaveCard(); } }, COPY.saveCard),
        h('p', { id: 'card-note', class: 'copy-note', role: 'status', 'aria-live': 'polite' }),
        opensNote(REQUEST_OPENS_NOTE),
        h('a', {
          class: 'request', id: 'memo-request-link', href: requestUrlOf(r), target: '_blank', rel: 'noopener',
          onclick: () => { doCopy(); },
        }, `${COPY.copyAndOpen} `, arrow()),
        h('details', { class: 'memo-raw', id: 'memo-details' },
          h('summary', {}, COPY.previewBrief),
          h('pre', { class: 'memo', id: 'memo', tabindex: '0', 'aria-label': COPY.briefLabel }, memoText))),
      h('section', { class: 'warn-section', 'aria-labelledby': 'warn-title' },
        h('h2', { id: 'warn-title' }, COPY.warnings),
        h('ol', { class: 'warns' }, r.warnings.map(warnItem)))),
    h('section', { class: 'bespoke-fit', 'aria-labelledby': 'bespoke-fit-title' },
      h('div', { class: 'bespoke-fit-copy' },
        h('p', { class: 'bespoke-fit-k' }, COPY.bespokeTag),
        h('h2', { id: 'bespoke-fit-title' }, COPY.bespokeTitle),
        h('p', { class: 'bespoke-fit-p' }, COPY.bespokeText)),
      h('div', { class: 'bespoke-fit-acts' },
        h('a', { class: 'bespoke-fit-btn primary-fit', href: '/en/pulse/casting/' }, `${COPY.bespokeCasting} `, arrow()),
        h('a', { class: 'bespoke-fit-btn', href: '/en/pulse/casting/proposal/' }, `${COPY.bespokeProposal} `, arrow()))),
    auditSection(),
    storeLine(),
    diagBack(),
  );
  if (!fresh) return;
  if (wantsAudit) {
    wantsAudit = false;
    const title = document.getElementById('audit-title');
    title.scrollIntoView({ block: 'start' });
    title.focus({ preventScroll: true });
    return;
  }
  window.scrollTo(0, 0);
  document.getElementById('result-title').focus({ preventScroll: true });
}

/** 확인 사항 한 줄: 끝의 괄호 근거는 한 단계 작은 보조 글자로 줄을 나눈다 */
function warnItem(w) {
  const m = /^(.*?)\s*\(([^()]+)\)\.$/.exec(w);
  if (!m) return h('li', {}, w);
  return h('li', {}, h('span', { class: 'warn-main' }, `${m[1]}.`), h('span', { class: 'warn-ref' }, m[2]));
}

/** 고른 값, 진단서 칸, 늦게 올 답을 모두 처음으로 돌린다 */
function resetAll() {
  state = { pick: cleanPick(null), screen: 'pick' };
  changeOpen = false;
  copySeq += 1;
  cardSeq += 1;
  auditState = freshAuditState();
}

function restart() {
  userTouched.add('reset');
  handoffNote = '';
  resetAll();
  save();
  renderPick();
  window.scrollTo(0, 0);
  document.getElementById('pick-title')?.focus({ preventScroll: true });
}

/* 1장 광고 진단서: 이 브라우저에서만 만든다 */
const AUDIT_FIELDS_UI = [
  { key: 'productName', label: A.name, attrs: { type: 'text', maxlength: String(AUDIT_LIMITS.name), placeholder: A.namePlaceholder } },
  { key: 'productText', label: A.text, long: true, hint: A.textHint, attrs: { rows: '5', maxlength: String(AUDIT_LIMITS.text), placeholder: A.textPlaceholder } },
];

function auditSection() {
  const fields = AUDIT_FIELDS_UI.map((f) => {
    const id = `audit-${f.key}`;
    const bad = auditState.error?.field === f.key;
    const attrs = {
      id, name: f.key, ...f.attrs, autocomplete: 'off', spellcheck: 'false', 'aria-required': 'true',
      'aria-invalid': bad ? 'true' : null,
      'aria-describedby': [f.hint ? `${id}-hint` : '', bad ? 'audit-err' : ''].filter(Boolean).join(' ') || null,
      oninput: (e) => { auditState.draft[f.key] = e.target.value; },
    };
    const input = f.long ? h('textarea', attrs) : h('input', attrs);
    input.value = auditState.draft[f.key] || '';
    return h('div', { class: 'audit-field' },
      h('label', { for: id }, f.label, h('span', { class: 'audit-need' }, A.required)),
      f.hint ? h('p', { class: 'audit-hint', id: `${id}-hint` }, f.hint) : null,
      input);
  });
  const form = h('form', { class: 'audit-form', novalidate: true, onsubmit: submitAudit, 'aria-describedby': 'audit-privacy' },
    fields,
    h('p', { class: 'audit-privacy', id: 'audit-privacy' }, A.privacy),
    h('p', { class: 'audit-err', id: 'audit-err', role: 'alert' }, auditState.error?.message || ''),
    h('button', { type: 'submit', class: 'primary', id: 'audit-go' }, A.submit));
  return h('section', { class: 'audit', id: 'audit', 'aria-labelledby': 'audit-title' },
    h('div', { class: 'audit-head' },
      h('p', { class: 'card-tag' }, A.tag),
      h('h2', { id: 'audit-title', tabindex: '-1' }, A.title),
      h('p', { class: 'audit-lead' }, A.lead)),
    h('div', { class: 'audit-body' }, form, auditState.result ? auditCard(auditState.result) : null));
}

function auditCard(a) {
  const r = resultOf(state.pick);
  return h('article', { class: 'audit-card', id: 'audit-card', tabindex: '-1', 'aria-labelledby': 'audit-card-title' },
    h('h3', { id: 'audit-card-title' }, auditTitle(a)),
    h('p', { class: 'audit-sum' }, a.summary),
    h('h4', {}, A.strengths),
    h('ol', { class: 'audit-list' }, a.strengths.map((s) => h('li', {}, s))),
    h('h4', {}, A.risks),
    a.risks.length
      ? h('ul', { class: 'audit-risks' }, a.risks.map((x) => h('li', {},
        h('p', { class: 'risk-word' }, h('b', {}, x.word), showFound(x) ? h('span', { class: 'risk-found' }, `${A.found} ${x.found}`) : null),
        h('p', { class: 'risk-why' }, x.why),
        h('p', { class: 'risk-fix' }, x.suggest))))
      : h('p', { class: 'audit-none' }, `${AUDIT_NONE_LINE} ${A.noneNext}`),
    h('h4', {}, A.hooks),
    h('ol', { class: 'audit-hooks' }, a.hooks.map((x) => h('li', {}, h('span', { class: 'hook-type' }, HOOK_LABELS[x.type]), h('span', { class: 'hook-line' }, x.line)))),
    h('p', { class: 'audit-disclaimer' }, a.disclaimer),
    h('div', { class: 'audit-acts' },
      h('button', { type: 'button', class: 'primary', onclick: () => copyAudit(false) }, A.copy),
      opensNote(AUDIT_OPENS_NOTE),
      h('a', {
        class: 'request', href: requestUrlOf(r), target: '_blank', rel: 'noopener', onclick: () => { copyAudit(true); },
      }, `${A.request} `, arrow()),
      h('a', { class: 'request', href: auditMailHref(a, r) }, A.mail)),
    h('p', { class: 'copy-note', id: 'audit-copy-note', 'aria-live': 'polite' }),
    // 바로 복사가 막혔을 때 복사할 글 전체를 펼쳐 골라 두는 자리
    h('pre', { class: 'memo audit-copy-raw', id: 'audit-copy-raw', tabindex: '0', 'aria-label': A.rawLabel, hidden: true }));
}

function paintAudit(focusId) {
  const old = document.getElementById('audit');
  if (!old) return;
  old.replaceWith(auditSection());
  const memoLink = document.getElementById('memo-request-link');
  const r = resultOf(state.pick);
  if (memoLink && r) memoLink.setAttribute('href', requestUrlOf(r));
  document.getElementById(focusId)?.focus({ preventScroll: false });
}

function submitAudit(e) {
  e.preventDefault();
  copySeq += 1;
  const checked = checkAuditForm(auditState.draft);
  if (!checked.ok) {
    auditState = { ...auditState, error: { field: checked.field, message: checked.message } };
    paintAudit(`audit-${checked.field}`);
    return;
  }
  auditState = { ...auditState, error: null, result: buildAudit(checked.form, state.pick) };
  paintAudit('audit-card');
}

async function copyAudit(withMemo) {
  const a = auditState.result;
  if (!a) return;
  const seq = ++copySeq;
  const text = withMemo ? auditRequestText(a, resultOf(state.pick)) : auditText(a);
  const done = await copyText(text);
  if (seq !== copySeq) return;
  const note = document.getElementById('audit-copy-note');
  if (!note) return;
  if (done) {
    note.textContent = withMemo ? A.copiedWithBrief : A.copied;
    note.className = 'copy-note ok';
    return;
  }
  const raw = document.getElementById('audit-copy-raw');
  if (raw) { raw.textContent = text; raw.hidden = false; selectNode(raw); }
  note.textContent = A.copyBlocked;
  note.className = 'copy-note warn';
}

async function doCopy() {
  const seq = ++copySeq;
  const r = resultOf(state.pick);
  if (!r) return;
  const memoText = memoOf(r);
  const ok = await copyText(memoText);
  if (ok) {
    if (seq !== copySeq) return;
    const note = document.getElementById('copy-note');
    if (!note) return;
    note.textContent = COPY.copied;
    note.className = 'copy-note ok';
  } else {
    if (seq !== copySeq) return;
    const note = document.getElementById('copy-note');
    const memo = document.getElementById('memo');
    if (!note || !memo) return;
    document.getElementById('memo-details').open = true;
    selectNode(memo);
    note.textContent = COPY.copyBlocked;
    note.className = 'copy-note warn';
  }
}

/* 결과 카드(PNG): 이 브라우저에서만 그려 저장하거나 공유한다 */
async function doSaveCard() {
  if (cardBusy) return;
  const r = resultOf(state.pick);
  const model = r ? buildShareCardModel(r) : null;
  const seq = ++cardSeq;
  cardBusy = true;
  document.getElementById('card-btn')?.setAttribute('aria-busy', 'true');
  let out = 'failed';
  try {
    out = model ? await saveShareCard(model, { doc: document, nav: navigator, win: window }) : 'failed';
  } catch {
    out = 'failed';
  } finally {
    cardBusy = false;
    document.getElementById('card-btn')?.removeAttribute('aria-busy');
  }
  if (seq !== cardSeq) return;
  const note = document.getElementById('card-note');
  if (!note || out === 'cancelled') return;
  note.textContent = out === 'shared' ? COPY.cardShared : out === 'saved' ? COPY.cardSaved : COPY.cardFailed;
  note.className = out === 'failed' ? 'copy-note warn' : 'copy-note ok';
}

/** 옛 방식(같은 누름 안에서 바로 끝남)을 먼저 쓰고, 안 되면 클립보드 기능을 쓴다. 새 탭이 열려도 복사가 먼저 끝난다 */
async function copyText(text) {
  try {
    const ta = h('textarea', { class: 'offscreen', readonly: true, 'aria-hidden': 'true' });
    ta.value = text;
    document.body.append(ta);
    let done = false;
    try {
      ta.select();
      ta.setSelectionRange(0, text.length);
      done = document.execCommand('copy');
    } finally {
      ta.remove();
    }
    if (done) return true;
  } catch { /* 아래 클립보드 기능으로 */ }
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 복사 막힘 */ }
  return false;
}

function selectNode(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  node.focus({ preventScroll: false });
}

/** 그린 화면을 지금 상태대로 다시 그린다 */
function paint(fresh = false) {
  if (state.screen === 'result' && isComplete(state.pick)) renderResult(fresh);
  else { state = { ...state, screen: 'pick' }; renderPick(); }
}

/**
 * 진단 화면에서 철회한 코드로 채운 값이면 지운다(이 탭을 열 때, 다른 탭이 철회를 알릴 때).
 * 손님이 그 뒤에 고친 값도 그 코드에서 시작한 값이므로 함께 지운다. 지웠으면 true
 */
function dropRevokedHandoff() {
  if (!handoffRevoked(state, revokedStore())) return false;
  resetAll();
  handoffNote = HANDOFF_NOTES.revoked;
  save();
  return true;
}

/**
 * 진단에서 넘어온 값을 고른 값에 얹는다. #handoff=SYNK-… 코드는 서버에서 1회 꺼내고(이미 쓰였거나 철회, 만료면 채우지 않음),
 * 답이 확정된 뒤에만 인계 칸을 주소에서 지운다(utm_* 같은 측정 칸은 그대로). 서버에 닿지 못하면 주소를 남겨 새로 고침으로 다시 시도한다.
 * 답을 기다리는 사이 손님이 직접 고른 칸(userTouched)은 늦게 온 답이 덮거나 지우지 않고, 나머지 칸만 채운다.
 */
async function takeDiagnosisHandoff() {
  const loc = window.location;
  if (!/(^|[#?&])(handoff|from)=/.test(`${loc.search}${loc.hash}`)) return false;
  let tab = null;
  try { tab = window.sessionStorage; } catch { tab = null; }
  const snap = { pathname: loc.pathname, search: loc.search, hash: loc.hash };
  const legacy = parseDiagnosisHandoff(snap.search, tab);
  let handoff = null;
  try {
    handoff = (await redeemDiagnosisHandoff({
      hash: snap.hash, search: snap.search, storage: tab, revokedStorage: revokedStore(),
      fetchImpl: (url, init) => fetch(HANDOFF_REDEEM_URL, init),
    })) || legacy;
  } catch { handoff = legacy; }
  if (!handoff) return false;
  // 답이 확정됐을 때만 인계 칸을 지운다: 응답 전에 지우면 실패했을 때 다시 시도할 코드를 잃는다
  if (handoff.settled !== false) {
    try { window.history.replaceState(window.history.state, '', cleanHandoffUrl(snap)); } catch { /* 주소 정리는 못 해도 화면은 이어 간다 */ }
  }
  if (userTouched.has('reset')) return false;
  if (EMPTY_STATUSES.includes(handoff.status)) {
    // 손님이 이미 직접 고르기 시작했으면 안내로 방해하지 않는다
    if (userTouched.size) return false;
    // 이미 쓴 코드(409) 등: 이 탭에 저장된 견적 값은 그대로 두고 안내 줄만 보인다.
    // 다만 지금 값이 바로 그 코드에서 온 것인데 서버가 철회, 만료(gone)라고 하면 지운다
    if (handoff.status === 'gone' && handoff.code && state.sourceHandoffCode === handoff.code) resetAll();
    handoffNote = HANDOFF_NOTES[handoff.status] || HANDOFF_NOTES.invalid;
  } else {
    const before = state.pick;
    const handoffPick = applyDiagnosisHandoff(before, handoff);
    const open = Object.keys(handoff.pick || {}).filter((k) => !userTouched.has(k) && !(k === 'ind' && userTouched.has('cat') && before.cat !== 'product'));
    // 넘어온 칸을 손님이 모두 직접 골랐으면 이 코드에서 온 값이 하나도 없다
    if (userTouched.size && !open.length) return false;
    const pick = cleanPick({ ...before, ...Object.fromEntries(open.map((k) => [k, handoffPick[k]])) });
    copySeq += 1;
    cardSeq += 1;
    state = { ...state, pick, screen: isComplete(pick) ? 'result' : 'pick' };
    if (handoff.code) state = { ...state, sourceHandoffCode: handoff.code };
    auditState = auditAfterPick(auditState, before, pick).audit;
    handoffNote = '';
  }
  save();
  // 고르는 중이면 방금 누른 칸에 초점을 돌려준다
  if (state.screen === 'result') paint(true);
  else keepFocus(() => paint(true));
  return true;
}

function start() {
  store = makeStore(() => window.sessionStorage, STORE_KEY);
  state = store.load();
  dropRevokedHandoff();
  takeDiagnosisHandoff();
  // 저장된 결과로 돌아온 손님은 보던 자리를 지키고, #audit로 온 손님만 진단서 칸으로 데려간다
  paint(wantsAudit);
  // 다른 탭(진단 화면)에서 동의를 철회하면 그 코드로 채운 값을 바로 지운다
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== HANDOFF_REVOKED_KEY) return;
    if (dropRevokedHandoff()) { renderPick(); window.scrollTo(0, 0); }
  });
  // 같은 탭에서 뒤로, 앞으로 돌아와 화면이 통째로 되살아날 때(bfcache)는 storage 알림이 없으니 다시 확인한다
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && dropRevokedHandoff()) { renderPick(); window.scrollTo(0, 0); }
  });
}

start();
