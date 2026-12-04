import { STORE_KEY, REQUEST_URL, CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, NOTICES } from './data.mjs';
import { cleanPick, isComplete, isDimBudget, resultOf, memoOf, makeStore, whatLabel, labelOf } from './core.mjs';

const app = document.getElementById('app');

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
  { key: 'cat', no: '01', title: '무엇을 알리시나요?', short: '알릴 것', list: CATEGORIES },
  { key: 'place', no: '02', title: '어디에 주로 올리시나요?', short: '올릴 곳', list: PLACES },
  { key: 'budget', no: '03', title: '예산 감각은 어느 쪽인가요?', short: '예산 감각', list: BUDGETS },
  { key: 'feel', no: '04', title: '보고 나서 어떤 느낌이 남길 바라시나요?', short: '남길 느낌', list: FEELS },
];

let store;
let state;
/** 2화면의 조건 바꾸기를 펼쳐 두었는지(다시 그려도 그대로 둔다) */
let changeOpen = false;
/** 복사 차례 번호: 복사가 끝나기 전에 화면이 바뀌면(다시 고르기, 처음부터) 늦게 온 결과로 새 화면을 건드리지 않는다 */
let copySeq = 0;

const save = () => store.save(state);

function top() {
  return h('header', { class: 'top' },
    h('a', { class: 'brand', href: '/studio/' }, 'SYNK PULSE'),
    h('span', { class: 'meta' }, '로그인 없이 바로 확인'));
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

/** 고르는 줄 안의 화살표 · Home · End 이동. 초점만 옮기고, 고르기는 Enter나 Space로 한다(넷째 물음에서 화살표만으로 결과가 열리지 않게) */
function grooveKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const opts = [...e.currentTarget.querySelectorAll('[role="radio"]')];
  const at = opts.indexOf(document.activeElement);
  if (at < 0) return;
  let to;
  if (e.key in MOVE_KEYS) to = (at + MOVE_KEYS[e.key] + opts.length) % opts.length;
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = opts.length - 1;
  else return;
  e.preventDefault();
  opts[to].focus();
}

/* 고르는 줄: 회색 홈 하나 안에 고른 칸만 흰 알약이 뜬다. compact는 글자 길이만큼의 알약이 줄을 바꿔 가며 놓인다(옆으로 밀거나 잘리지 않는다) */
function groove(q, { compact = false } = {}) {
  const value = state.pick[q.key];
  return h('div', { class: `groove g-${q.key}${compact ? ' compact' : ''}`, role: 'radiogroup', 'aria-label': q.short, onkeydown: grooveKey },
    q.list.map((o) => {
      const on = value === o.id;
      const dim = q.key === 'budget' && isDimBudget(state.pick.cat, o.id);
      return h('button', {
        type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false',
        class: `opt${on ? ' on' : ''}${dim ? ' dim' : ''}`, 'data-key': `${q.key}:${o.id}`,
        onclick: () => choose(q.key, o.id),
      },
      optLabel(q, o),
      !compact && o.sub ? h('span', { class: 'opt-sub' }, dim ? `${o.sub} · 제품 광고 전용` : o.sub) : null);
    }));
}

/** 칸 이름. 03 예산 감각의 「…만원부터」는 숫자와 단위를 나눠 다섯 가격이 한눈에 비교되게 한다(글은 원문 그대로) */
function optLabel(q, o) {
  const m = q.key === 'budget' ? /^(.*?)(만원부터)$/.exec(o.label) : null;
  if (!m) return h('span', { class: 'opt-label' }, o.label);
  return h('span', { class: 'opt-label' }, h('span', { class: 'opt-num' }, m[1]), h('span', { class: 'opt-unit' }, m[2]));
}

const INDUSTRY_Q = { key: 'ind', short: '제품 종류', list: INDUSTRIES };

/** 제품 광고일 때만 01번 홈 바로 아래 붙는 작은 라벨과 얇은 홈(따로 번호 붙은 물음처럼 보이지 않게) */
function industryGroove() {
  if (state.pick.cat !== 'product') return null;
  return h('div', { class: 'sub-pick' },
    h('p', { class: 'sub-title', id: 'ind-title' }, '제품 종류'),
    h('div', { class: 'groove g-ind compact', role: 'radiogroup', 'aria-labelledby': 'ind-title', onkeydown: grooveKey },
      INDUSTRIES.map((o) => {
        const on = state.pick.ind === o.id;
        return h('button', {
          type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false',
          class: `opt${on ? ' on' : ''}`, 'data-key': `ind:${o.id}`, onclick: () => choose('ind', o.id),
        }, h('span', { class: 'opt-label' }, o.label));
      })));
}

function budgetHint() {
  return isDimBudget(state.pick.cat, state.pick.budget) ? h('p', { class: 'hint', role: 'note' }, NOTICES.photoOnly) : null;
}

function choose(key, id) {
  const wasComplete = isComplete(state.pick);
  state = { ...state, pick: cleanPick({ ...state.pick, [key]: id }) };
  copySeq += 1;
  if (state.screen === 'pick' && !wasComplete && isComplete(state.pick)) {
    state = { ...state, screen: 'result' };
    changeOpen = false;
    save();
    renderResult(true);
    return;
  }
  save();
  keepFocus(() => (state.screen === 'result' ? renderResult(false) : renderPick()));
}

/* 1화면: 네 가지 고르기 */
function renderPick() {
  app.className = 'screen-pick';
  const done = QUESTIONS.filter((q) => state.pick[q.key]).length;
  const left = QUESTIONS.filter((q) => !state.pick[q.key]);
  const nextQ = left[0];
  show(
    top(),
    h('div', { class: 'pick-layout' },
      h('section', { class: 'intro pick-intro' },
        h('h1', { id: 'pick-title', tabindex: '-1' }, '내 가게에 맞는 광고,', h('br'), '60초면 예상 비용까지 보여요'),
        h('p', { class: 'lead' }, '네 가지만 고르면 추천 구성과 의뢰서 준비 메모를 한 장에 정리해 드려요.'),
        h('div', { class: 'progress' },
          h('p', { class: 'progress-text' }, h('b', {}, `${done} / ${QUESTIONS.length}`), ' 고름'),
          h('div', { class: 'progress-bar', 'aria-hidden': 'true' },
            QUESTIONS.map((q) => h('span', { class: state.pick[q.key] ? 'on' : null }))),
          nextHint()),
        editorialCount()),
      h('div', { class: 'pick-main' },
        h('ol', { class: 'questions' },
          QUESTIONS.map((q) => h('li', { class: q === nextQ ? 'q is-next' : 'q' },
            h('h2', { class: 'q-title' }, h('span', { class: 'no', 'aria-hidden': 'true' }, q.no), h('span', {}, q.title)),
            q === nextQ && left.length === 1 ? h('p', { class: 'q-next-cue' }, '하나를 고르면 바로 결과가 열려요') : null,
            groove(q),
            q.key === 'cat' ? industryGroove() : null,
            q.key === 'budget' ? budgetHint() : null))),
        storeLine())),
  );
}

/* 넓은 화면 왼쪽 열: 카드 없이 하늘 위에 놓이는 큰 숫자 지표. 단계 번호는 오른쪽 물음에만 두고, 여기서는 고른 개수와 다음 한 줄만 말한다 */
function editorialCount() {
  const done = QUESTIONS.filter((q) => state.pick[q.key]).length;
  return h('div', { class: 'editorial-count' },
    h('p', { class: 'count-figure' },
      h('span', { class: 'sr-only' }, `${QUESTIONS.length}개 중 ${done}개 고름`),
      h('span', { class: 'count-now', 'aria-hidden': 'true' }, String(done)),
      h('span', { class: 'count-total', 'aria-hidden': 'true' }, `/ ${QUESTIONS.length}`)),
    h('div', { class: 'count-bar', 'aria-hidden': 'true' },
      QUESTIONS.map((q) => h('span', { class: state.pick[q.key] ? 'on' : null }))),
    nextHint('count-next'));
}

/** 진행 표시 옆 다음 물음 한 줄. 마지막 하나가 남으면 고르는 즉시 결과가 열린다는 것까지 알린다 */
function nextHint(cls = 'progress-next') {
  const left = QUESTIONS.filter((q) => !state.pick[q.key]);
  if (!left.length) return null;
  const text = left.length === 1 ? `${left[0].no} ${left[0].short}을 고르면 바로 결과가 열려요` : `다음은 ${left[0].no} ${left[0].short}`;
  return h('p', { class: cls }, text);
}

function storeLine() {
  return h('p', { class: 'foot-note' }, store.ok
    ? '고르신 내용은 이 창에만 잠시 남고 어디로도 보내지 않아요.'
    : '이 브라우저는 저장이 막혀 있어 새로 열면 처음부터 고르게 돼요. 진단과 복사는 그대로 쓸 수 있어요.');
}

/** 2화면 제목: 고른 대상만 짧게 세우고, 추천 구성 이름과 정가는 아래 카드가 처음 말한다. 예: 제품 광고 맞춤 진단 결과 */
function resultTitle(r) {
  return `${labelOf(CATEGORIES, r.pick.cat)} 맞춤 진단 결과`;
}

/** 지금 고른 조건 네 조각. 항목마다 묶어 두어 좁은 화면에서도 줄 끝이나 줄 머리에 구분 기호가 홀로 남지 않는다 */
function pickSummary(pick) {
  return [whatLabel(pick), labelOf(PLACES, pick.place), labelOf(BUDGETS, pick.budget), labelOf(FEELS, pick.feel)]
    .map((t) => h('span', { class: 'sum-item' }, t));
}

/* 2화면 맨 위의 조건 요약 띠. 펼치면 모든 칸이 줄을 바꿔 가며 다 보이고, 누르면 바로 다시 계산한다 */
function changeBox(pick) {
  const rows = QUESTIONS.map((q) => h('div', { class: 'change-row' },
    h('p', { class: 'row-label' }, q.short), groove(q, { compact: true })));
  if (pick.cat === 'product') {
    rows.splice(1, 0, h('div', { class: 'change-row' }, h('p', { class: 'row-label' }, INDUSTRY_Q.short), groove(INDUSTRY_Q, { compact: true })));
  }
  return h('section', { class: 'change change-box', 'aria-label': '고른 조건' },
    h('div', { class: 'change-bar' },
      h('p', { class: 'change-sum' }, pickSummary(pick)),
      h('div', { class: 'change-acts' },
        h('button', {
          type: 'button', class: 'quiet toggle', id: 'change-toggle',
          'aria-expanded': changeOpen ? 'true' : 'false', 'aria-controls': 'change-panel', onclick: toggleChange,
        }, '조건 바꾸기'),
        h('button', { type: 'button', class: 'quiet ghost', onclick: restart }, '처음부터'))),
    h('div', { class: 'change-rows', id: 'change-panel', hidden: !changeOpen }, rows));
}

function toggleChange() {
  changeOpen = !changeOpen;
  document.getElementById('change-panel').hidden = !changeOpen;
  document.getElementById('change-toggle').setAttribute('aria-expanded', changeOpen ? 'true' : 'false');
}

/* 2화면: 추천 구성이 먼저, 그다음 준비 메모 */
function renderResult(fresh) {
  const r = resultOf(state.pick);
  if (!r) { state = { ...state, screen: 'pick' }; save(); renderPick(); return; }
  const memoText = memoOf(r);
  app.className = 'screen-result';
  show(
    top(),
    h('section', { class: 'intro result-intro' },
      h('h1', { tabindex: '-1', id: 'result-title' }, resultTitle(r))),
    changeBox(r.pick),
    // 모든 너비에서 추천 구성 → 준비물과 복사 → 알아 둘 것 차례. 넓은 화면은 왼쪽에 추천 카드만, 오른쪽에 행동과 알아 둘 것이 한 열로 잇는다
    h('div', { class: 'result-grid' },
      h('article', { class: 'pick-card', 'aria-labelledby': 'main-name' },
        h('p', { class: 'card-tag' }, '추천 구성'),
        h('h2', { class: 'main-name', id: 'main-name' }, r.main.name),
        h('p', { class: 'price' }, r.main.price),
        h('p', { class: 'reason' }, r.reason),
        r.notices.filter((n) => n !== NOTICES.photoOnly).map((n) => h('p', { class: 'notice' }, n)),
        h('dl', { class: 'facts' },
          h('div', { class: 'fact-dir' }, h('dt', {}, '추천 연출 방향'), h('dd', {}, r.displayDirection)),
          h('div', { class: 'fact-alt' }, h('dt', {}, '대안'), h('dd', {}, h('b', {}, r.alt.name), ` ${r.alt.price}`))),
        h('p', { class: 'price-note' }, r.priceNote)),
      h('section', { class: 'memo-panel', 'aria-labelledby': 'memo-title' },
        h('h2', { id: 'memo-title' }, '의뢰 전에 챙길 준비물'),
        h('ol', { class: 'mats' }, r.materials.map((m) => h('li', {}, m))),
        h('button', { type: 'button', class: 'primary', id: 'copy-btn', onclick: () => doCopy() }, '준비 메모 복사하기'),
        h('p', { id: 'copy-note', class: 'copy-note', 'aria-live': 'polite' }),
        h('a', {
          class: 'request', href: REQUEST_URL, target: '_blank', rel: 'noopener',
          onclick: () => { doCopy(); },
        }, '준비 메모 복사하고 의뢰서 열기 ', h('span', { class: 'arr', 'aria-hidden': 'true' }, '→')),
        h('details', { class: 'memo-raw', id: 'memo-details' },
          h('summary', {}, '메모 원문 미리 보기'),
          h('pre', { class: 'memo', id: 'memo', tabindex: '0', 'aria-label': '준비 메모' }, memoText))),
      h('section', { class: 'warn-section', 'aria-labelledby': 'warn-title' },
        h('h2', { id: 'warn-title' }, '의뢰 전에 알아 둘 것'),
        h('ol', { class: 'warns' }, r.warnings.map(warnItem)))),
    storeLine(),
  );
  if (fresh) {
    window.scrollTo(0, 0);
    document.getElementById('result-title').focus({ preventScroll: true });
  }
}

/** 주의 한 줄: 끝의 괄호 근거는 한 단계 작은 보조 글자로 줄을 나눈다(원문 문자열은 그대로 둔다) */
function warnItem(w) {
  const m = /^(.*)\(([^()]+)\)\.$/.exec(w);
  if (!m) return h('li', {}, w);
  return h('li', {}, h('span', { class: 'warn-main' }, `${m[1]}.`), h('span', { class: 'warn-ref' }, m[2]));
}

function restart() {
  state = { pick: cleanPick(null), screen: 'pick' };
  changeOpen = false;
  copySeq += 1;
  save();
  renderPick();
  window.scrollTo(0, 0);
  document.getElementById('pick-title')?.focus({ preventScroll: true });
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
    note.textContent = '복사했어요. 의뢰서의 요청 칸에 붙여 넣으시면 됩니다.';
    note.className = 'copy-note ok';
  } else {
    if (seq !== copySeq) return;
    const note = document.getElementById('copy-note');
    const memo = document.getElementById('memo');
    if (!note || !memo) return;
    document.getElementById('memo-details').open = true;
    selectNode(memo);
    note.textContent = '이 브라우저는 바로 복사가 막혀 있어요. 아래 메모 원문을 펼쳐 골라 두었으니 길게 누르거나 Ctrl+C 또는 Command+C로 복사해 주세요.';
    note.className = 'copy-note warn';
  }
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

function start() {
  store = makeStore(() => window.sessionStorage, STORE_KEY);
  state = store.load();
  if (state.screen === 'result' && isComplete(state.pick)) renderResult(false);
  else { state = { ...state, screen: 'pick' }; renderPick(); }
}

start();
