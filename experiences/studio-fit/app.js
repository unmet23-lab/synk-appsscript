import { STORE_KEY, REQUEST_URL, REQUEST_OPENS_AT, REQUEST_OPENS_NOTE, AUDIT_OPENS_NOTE, CATEGORIES, INDUSTRIES, PLACES, BUDGETS, FEELS, NOTICES } from './data.mjs?v=5';
import {
  cleanPick, isComplete, isDimBudget, resultOf, memoOf, makeStore, whatLabel, labelOf, auditRequestText, requestUrlOf,
} from './core.mjs?v=5';
import {
  AUDIT_URL, AUDIT_TIMEOUT_MS, AUDIT_LIMITS, HOOK_LABELS, AUDIT_UNCHECKED_LINE, AUDIT_NONE_LINE, AUDIT_MAIL_FAILED,
  checkAuditForm, auditRequestBody, normalizeServerAudit, settleAudit, freshAuditState, auditAfterPick, auditText,
} from './audit.mjs?v=5';
import {
  HANDOFF_REDEEM_URL, HANDOFF_REVOKED_KEY, EMPTY_STATUSES, parseDiagnosisHandoff, redeemDiagnosisHandoff, applyDiagnosisHandoff,
  cleanHandoffUrl, handoffRevoked, revokedStore,
} from './handoff.mjs?v=5';
import { buildShareCardModel, saveShareCard } from './share-card.mjs?v=5';

const app = document.getElementById('app');

const DIAGNOSIS_URL = '/diagnosis/';
/** 진단 인계 답을 기다리는 사이에 손님이 직접 칸을 골랐는지(늦게 온 답이 방금 고른 값을 덮지 않게) */
let userInteracted = false;
/** 진단에서 넘어온 코드를 채우지 못했을 때 한 줄 안내(빈 화면으로 시작) */
let handoffNote = '';
const HANDOFF_NOTES = {
  consumed: '이미 한 번 쓰인 이어받기 코드라 진단 값을 넣지 않았어요. 진단 화면에서 새 코드를 받아 주세요.',
  gone: '기한이 지났거나 철회된 이어받기 코드라 진단 값을 넣지 않았어요.',
  rejected: '확인되지 않는 이어받기 코드라 진단 값을 넣지 않았어요.',
  invalid: '확인되지 않는 이어받기 코드라 진단 값을 넣지 않았어요.',
  'local-missing': '이 창에 남은 진단 기록이 없어 빈 화면으로 시작해요. 네 가지를 직접 골라 주세요.',
  'network-error': '서버와 연결되지 않아 이어받기 코드를 확인하지 못했어요. 연결된 뒤 이 화면을 새로 고치면 다시 불러와요.',
  revoked: '진단 화면에서 동의를 철회해 이어받은 값을 지웠어요. 네 가지를 직접 골라 주세요.',
};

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
  { key: 'cat', no: '01', title: '알릴 대상을 선택하세요', short: '알릴 대상', list: CATEGORIES },
  { key: 'place', no: '02', title: '주로 올릴 채널을 선택하세요', short: '게시 채널', list: PLACES },
  { key: 'budget', no: '03', title: '예상 예산 범위를 선택하세요', short: '예산 범위', list: BUDGETS },
  { key: 'feel', no: '04', title: '시청 후 남길 인상을 선택하세요', short: '남길 인상', list: FEELS },
];

let store;
let state;
/** 2화면의 조건 바꾸기를 펼쳐 두었는지(다시 그려도 그대로 둔다) */
let changeOpen = false;
/** 복사 차례 번호: 복사가 끝나기 전에 화면이 바뀌면(다시 고르기, 처음부터) 늦게 온 결과로 새 화면을 건드리지 않는다 */
let copySeq = 0;

const save = () => store.save(state);

/* 진단서: 적던 칸 · 받은 진단서 · 보내는 중. 이 창의 기억에만 두고 저장하지 않는다.
   조건을 바꿔도 적던 칸은 남지만, 갈래나 업종이 바뀌면 받은 진단서는 지우고, 처음부터를 누르면 이메일 · 동의까지 모두 비운다 */
let auditState = freshAuditState();
const AUDIT_BUSY = '진단서를 생성하고 있습니다';
/** 진단서 차례 번호: 보내는 사이에 처음부터를 누르면 늦게 온 답을 버린다 */
let auditSeq = 0;

function top() {
  return h('header', { class: 'top' },
    h('a', { class: 'brand', href: '/studio/', 'aria-label': 'SYNK PULSE' },
      h('img', { src: './assets/brand/synk-master-dark.svg', alt: 'SYNK', height: '22' }),
      h('span', { class: 'brand-sub' }, 'PULSE')),
    h('span', { class: 'top-right' },
      h('span', { class: 'meta' }, '로그인 없이 바로 확인'),
      h('a', { class: 'lang-switch', href: '/en/studio/fit/', hreflang: 'en', lang: 'en', 'aria-label': 'English version' }, 'ENG')));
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
 * 고르는 줄 안의 화살표 · Home · End 이동(WAI-ARIA 라디오 묶음): 옮긴 칸을 바로 고르고(aria-checked · 저장까지) 초점도 옮긴다.
 * 넷째 물음을 화살표로 채워도 결과는 바로 열지 않는다(Enter나 Space로 고른 칸을 누르면 열린다).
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
      !compact && o.sub ? h('span', { class: 'opt-sub' }, dim ? `${o.sub}, 제품 광고 전용` : o.sub) : null);
    }));
}

/** 칸 이름. 03 예산 감각의 「…만원」과 「…만원부터」는 숫자와 단위를 나눠 다섯 가격이 한눈에 비교되게 한다(글은 원문 그대로) */
function optLabel(q, o) {
  const m = q.key === 'budget' ? /^(.*?)(만원(?:부터)?)$/.exec(o.label) : null;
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

function choose(key, id, { fromArrow = false } = {}) {
  userInteracted = true;
  const wasComplete = isComplete(state.pick);
  const before = state.pick;
  // 화살표로 다 채운 뒤 고른 칸을 Enter · Space로 누르면 결과를 연다
  if (!fromArrow && state.screen === 'pick' && before[key] === id && isComplete(before)) {
    state = { ...state, screen: 'result' };
    changeOpen = false;
    save();
    renderResult(true);
    return;
  }
  state = { ...state, pick: cleanPick({ ...state.pick, [key]: id }) };
  copySeq += 1;
  cardSeq += 1;
  const after = auditAfterPick(auditState, before, state.pick);
  if (after.reset) { auditState = after.audit; auditSeq += 1; }
  if (!fromArrow && state.screen === 'pick' && !wasComplete && isComplete(state.pick)) {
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
        h('h1', { id: 'pick-title', tabindex: '-1' }, h('span', { class: 'l1' }, '내 가게에 맞는 광고,'), h('br'), h('span', { class: 'l2' }, '60초 만에 예상 비용까지 확인하세요')),
        h('p', { class: 'lead' }, '4가지만 선택하면 추천 구성과 의뢰 준비 메모를 1장으로 정리합니다.'),
        h('div', { class: 'progress' },
          h('p', { class: 'progress-text' }, h('b', {}, `${done} / ${QUESTIONS.length}`), ' 선택'),
          h('div', { class: 'progress-bar', 'aria-hidden': 'true' },
            QUESTIONS.map((q) => h('span', { class: state.pick[q.key] ? 'on' : null }))),
          nextHint()),
        editorialCount()),
      h('div', { class: 'pick-main' },
        h('ol', { class: 'questions' },
          QUESTIONS.map((q) => h('li', { class: q === nextQ ? 'q is-next' : 'q' },
            h('h2', { class: 'q-title' }, h('span', { class: 'no', 'aria-hidden': 'true' }, q.no), h('span', {}, q.title)),
            q === nextQ && left.length === 1 ? h('p', { class: 'q-next-cue' }, '선택을 마치면 바로 결과가 나옵니다') : null,
            groove(q),
            q.key === 'cat' ? industryGroove() : null,
            q.key === 'budget' ? budgetHint() : null))),
        storeLine(),
        diagBack())),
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
  const text = left.length === 1 ? `${left[0].no} ${left[0].short}까지 선택하면 바로 결과가 나옵니다` : `다음 단계: ${left[0].no} ${left[0].short}`;
  return h('p', { class: cls }, text);
}

/** 60초 통합 진단으로 돌아가는 조용한 글 링크 한 줄 */
function diagBack() {
  return h('div', { class: 'diag-back' },
    handoffNote ? h('p', { class: 'diag-note', role: 'status' }, handoffNote) : null,
    h('p', {}, h('a', { href: DIAGNOSIS_URL }, '60초 통합 진단으로 돌아가기')));
}

function storeLine() {
  return h('p', { class: 'foot-note' }, store.ok
    ? '선택한 내용은 이 창에만 임시 저장됩니다. 진단서 신청 시 선택한 업종과 입력 내용(동의 시 이메일 포함)만 전송됩니다.'
    : '이 브라우저는 저장 기능이 제한되어 새로 열면 선택 내용이 초기화됩니다. 진단과 복사 기능은 그대로 사용할 수 있습니다.');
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

/** 의뢰서가 다시 열리기 전까지만 의뢰서 단추 위에 보이는 안내 */
const opensNote = (text) => (Date.now() < REQUEST_OPENS_AT ? h('p', { class: 'opens-note' }, text) : null);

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
        h('h2', { id: 'memo-title' }, '의뢰 전 준비물'),
        h('ol', { class: 'mats' }, r.materials.map((m) => h('li', {}, m))),
        h('button', { type: 'button', class: 'primary', id: 'copy-btn', onclick: () => doCopy() }, '준비 메모 복사하기'),
        h('p', { id: 'copy-note', class: 'copy-note', 'aria-live': 'polite' }),
        h('button', { type: 'button', class: 'card-save', id: 'card-btn', onclick: () => { doSaveCard(); } }, CARD_COPY.button),
        h('p', { id: 'card-note', class: 'copy-note', role: 'status', 'aria-live': 'polite' }),
        opensNote(REQUEST_OPENS_NOTE),
        h('a', {
          class: 'request', id: 'memo-request-link', href: requestUrlOf(r, auditState.result), target: '_blank', rel: 'noopener',
          onclick: () => { doCopy(); },
        }, '준비 메모 복사하고 의뢰서 열기 ', h('span', { class: 'arr', 'aria-hidden': 'true' }, '→')),
        h('details', { class: 'memo-raw', id: 'memo-details' },
          h('summary', {}, '메모 원문 미리 보기'),
          h('pre', { class: 'memo', id: 'memo', tabindex: '0', 'aria-label': '준비 메모' }, memoText))),
      h('section', { class: 'warn-section', 'aria-labelledby': 'warn-title' },
        h('h2', { id: 'warn-title' }, '의뢰 전 확인 사항'),
        h('ol', { class: 'warns' }, r.warnings.map(warnItem)))),
    h('section', { class: 'bespoke-fit', 'aria-labelledby': 'bespoke-fit-title' },
      h('div', { class: 'bespoke-fit-copy' },
        h('p', { class: 'bespoke-fit-k' }, '전속 모델과 마스코트'),
        h('h2', { id: 'bespoke-fit-title' }, '우리 브랜드만의 전용 모델이나 마스코트 제작도 필요하신가요?'),
        h('p', { class: 'bespoke-fit-p' }, '다른 브랜드에 절대 출연하지 않는 독점 얼굴과 캐릭터를 제작하고, 전용 학습 파일, 캐릭터 시트, 활용 가이드북과 10가지 실전 특전까지 함께 제공합니다.')),
      h('div', { class: 'bespoke-fit-acts' },
        h('a', { class: 'bespoke-fit-btn primary-fit', href: '/pulse/casting/#bespoke-extras' }, '10가지 전속 특전 체험하기 ', h('span', { 'aria-hidden': 'true' }, '→')),
        h('a', { class: 'bespoke-fit-btn', href: '/pulse/casting/proposal/' }, '전속 1장 제안서 보기 (PDF) ', h('span', { 'aria-hidden': 'true' }, '→')))),
    auditSection(),
    storeLine(),
    diagBack(),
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
  userInteracted = true;
  state = { pick: cleanPick(null), screen: 'pick' };
  changeOpen = false;
  copySeq += 1;
  cardSeq += 1;
  auditSeq += 1;
  // 적던 칸 · 이메일 · 동의 · 받은 진단서 · 오류 · 보내는 중을 모두 처음으로(새로 고른 제품에 이전 이메일이 실려 가지 않게)
  auditState = freshAuditState();
  save();
  renderPick();
  window.scrollTo(0, 0);
  document.getElementById('pick-title')?.focus({ preventScroll: true });
}

/* 내 제품 광고 진단서 한 장 */
const AUDIT_FIELDS_UI = [
  { key: 'productName', label: '제품이나 매장 이름', need: true, attrs: { type: 'text', autocomplete: 'off', maxlength: String(AUDIT_LIMITS.name), placeholder: '예: 우리밀 통밀 쿠키' } },
  { key: 'pageUrl', label: '제품 판매 페이지 주소', need: 'one', attrs: { type: 'url', inputmode: 'url', autocomplete: 'url', maxlength: String(AUDIT_LIMITS.url), placeholder: 'https://' } },
  { key: 'productText', label: '제품 설명 직접 붙여 넣기', need: 'one', long: true, hint: '스마트스토어처럼 주소 자동 읽기가 막힌 페이지는 제품 특징 3~5줄을 그대로 붙여 넣으세요.', attrs: { rows: '5', maxlength: String(AUDIT_LIMITS.text), placeholder: '예: 국산 통밀과 버터로 매일 아침 굽습니다. 한 봉지 120g, 설탕을 줄여 담백합니다.' } },
  { key: 'email', label: '이메일', attrs: { type: 'email', inputmode: 'email', autocomplete: 'email', maxlength: String(AUDIT_LIMITS.email), placeholder: 'name@example.com' } },
];

function auditSection() {
  const err = h('p', { class: 'audit-err', id: 'audit-err', role: 'alert' }, auditState.error?.message || '');
  const fields = AUDIT_FIELDS_UI.map((f) => {
    const id = `audit-${f.key}`;
    const bad = auditState.error?.field === f.key;
    const attrs = {
      id, name: f.key, ...f.attrs, spellcheck: 'false',
      'aria-invalid': bad ? 'true' : null,
      'aria-describedby': [f.hint ? `${id}-hint` : '', bad ? 'audit-err' : ''].filter(Boolean).join(' ') || null,
      oninput: (e) => { auditState.draft[f.key] = e.target.value; },
    };
    const input = f.long ? h('textarea', attrs) : h('input', attrs);
    input.value = auditState.draft[f.key] || '';
    return h('div', { class: 'audit-field' },
      h('label', { for: id }, f.label, h('span', { class: f.need ? 'audit-need' : 'audit-opt' }, f.need === 'one' ? '둘 중 하나 필수' : f.need ? '필수' : '선택')),
      f.hint ? h('p', { class: 'audit-hint', id: `${id}-hint` }, f.hint) : null,
      input);
  });
  const consent = h('input', {
    type: 'checkbox', id: 'audit-consent', name: 'marketingConsent',
    'aria-invalid': auditState.error?.field === 'consent' ? 'true' : null,
    onchange: (e) => { auditState.draft.marketingConsent = e.target.checked; },
  });
  consent.checked = auditState.draft.marketingConsent === true;
  // 사람에게 보이지 않는 칸: 자동 입력 프로그램만 채운다(채워져 오면 서버가 아무것도 하지 않는다)
  const trap = h('div', { class: 'audit-trap sr-only', 'aria-hidden': 'true' },
    h('label', { for: 'audit-website' }, '웹사이트'),
    h('input', { type: 'text', id: 'audit-website', name: 'website', tabindex: '-1', autocomplete: 'off', oninput: (e) => { auditState.draft.website = e.target.value; } }));
  const form = h('form', { class: 'audit-form', novalidate: true, onsubmit: submitAudit, 'aria-describedby': 'audit-privacy' },
    fields,
    h('label', { class: 'audit-consent', for: 'audit-consent' }, consent,
      h('span', {}, '진단서를 이메일로 보관하고 SYNK 광고 활용 소식을 받습니다 (선택)')),
    trap,
    h('p', { class: 'audit-privacy', id: 'audit-privacy' },
      '입력한 제품 정보는 진단서 생성에만 사용됩니다. 이메일은 동의 시에만 수집하여 90일간 보관하며, 언제든 삭제를 요청할 수 있습니다. ',
      h('a', { href: '/privacy/', target: '_blank', rel: 'noopener' }, '개인정보처리방침')),
    err,
    // 보내는 동안에도 초점이 남도록 disabled 대신 aria-disabled를 쓰고, 다시 누르는 것은 submitAudit 첫 줄이 막는다
    h('button', { type: 'submit', class: 'primary', id: 'audit-go', 'aria-disabled': auditState.busy ? 'true' : null, 'aria-busy': auditState.busy ? 'true' : null },
      auditState.busy ? AUDIT_BUSY : '진단서 1장 무료로 받기'),
    h('p', { class: 'audit-status', id: 'audit-status', role: 'status', 'aria-live': 'polite' }));
  return h('section', { class: 'audit', id: 'audit', 'aria-labelledby': 'audit-title' },
    h('div', { class: 'audit-head' },
      h('p', { class: 'card-tag' }, '무료 진단서'),
      h('h2', { id: 'audit-title' }, '내 제품 광고 진단서 1장 받기'),
      h('p', { class: 'audit-lead' }, '제품 설명을 입력하면 소비자가 끌릴 핵심 매력 3가지, 주의할 광고 표현, 첫 3초에 시선을 잡는 도입부 문장 3가지를 1장으로 정리합니다.')),
    h('div', { class: 'audit-body' }, form, auditState.result ? auditCard(auditState.result) : null));
}

function auditCard(a) {
  return h('article', { class: 'audit-card', id: 'audit-card', tabindex: '-1', 'aria-labelledby': 'audit-card-title' },
    h('p', { class: 'card-tag' }, '광고 진단서'),
    h('h3', { id: 'audit-card-title' }, a.productName ? `${a.productName} 광고 진단서` : '광고 진단서'),
    a.summary ? h('p', { class: 'audit-sum' }, a.summary) : null,
    a.fetchNote ? h('p', { class: 'notice' }, a.fetchNote) : null,
    h('h4', {}, '소비자가 끌릴 핵심 매력 3가지'),
    h('ol', { class: 'audit-list' }, a.strengths.map((s) => h('li', {}, s))),
    h('h4', {}, '주의할 광고 표현 점검'),
    a.risks.length
      ? h('ul', { class: 'audit-risks' }, a.risks.map((r) => h('li', {},
        h('p', { class: 'risk-word' }, h('b', {}, r.word), r.found && r.found !== r.word ? h('span', { class: 'risk-found' }, `적힌 말: ${r.found}`) : null),
        r.why ? h('p', { class: 'risk-why' }, r.why) : null,
        r.suggest ? h('p', { class: 'risk-fix' }, r.suggest) : null)))
      : a.unchecked
        ? h('p', { class: 'audit-none' }, `${AUDIT_UNCHECKED_LINE} 제품 설명을 붙여 넣고 다시 받으면 주의할 광고 표현까지 확인합니다.`)
        : h('p', { class: 'audit-none' }, `${AUDIT_NONE_LINE} 게시 전에 숫자와 효과를 말하는 문장만 한 번 더 확인하세요.`),
    h('h4', {}, '첫 3초 시선 잡는 도입부 문장 3가지'),
    h('ol', { class: 'audit-hooks' }, a.hooks.map((x) => h('li', {}, h('span', { class: 'hook-type' }, HOOK_LABELS[x.type] || '도입부'), h('span', { class: 'hook-line' }, x.line)))),
    h('p', { class: 'audit-disclaimer' }, a.disclaimer),
    a.mailed ? h('p', { class: 'audit-mailed' }, '적어 주신 이메일로 같은 진단서를 보내 드렸어요.') : null,
    a.mailFailed ? h('p', { class: 'audit-mailed audit-mail-failed', role: 'note' }, AUDIT_MAIL_FAILED) : null,
    h('div', { class: 'audit-acts' },
      h('button', { type: 'button', class: 'primary', onclick: () => copyAudit(false) }, '진단서 복사하기'),
      opensNote(AUDIT_OPENS_NOTE),
      h('a', {
        class: 'request', href: requestUrlOf(resultOf(state.pick), a), target: '_blank', rel: 'noopener',
        onclick: () => { copyAudit(true); },
      }, '이 내용으로 의뢰서 열기 ', h('span', { class: 'arr', 'aria-hidden': 'true' }, '→'))),
    h('p', { class: 'copy-note', id: 'audit-copy-note', 'aria-live': 'polite' }),
    // 바로 복사가 막혔을 때 복사할 글 전체(의뢰서용은 준비 메모까지)를 펼쳐 골라 두는 자리
    h('pre', { class: 'memo audit-copy-raw', id: 'audit-copy-raw', tabindex: '0', 'aria-label': '복사할 글', hidden: true }));
}

function paintAudit(focusId) {
  const old = document.getElementById('audit');
  if (!old) return;
  old.replaceWith(auditSection());
  const memoLink = document.getElementById('memo-request-link');
  const r = resultOf(state.pick);
  if (memoLink && r) memoLink.setAttribute('href', requestUrlOf(r, auditState.result));
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: false });
}

async function submitAudit(e) {
  e.preventDefault();
  if (auditState.busy) return;
  const checked = checkAuditForm(auditState.draft);
  if (!checked.ok) {
    auditState.error = { field: checked.field, message: checked.message };
    paintAudit(checked.field === 'consent' ? 'audit-consent' : `audit-${checked.field}`);
    return;
  }
  const seq = ++auditSeq;
  auditState.error = null;
  auditState.busy = true;
  paintAudit('audit-go');
  // 새로 그린 알림 칸에 글을 나중에 넣어야 화면 낭독기가 진행 문구를 읽는다
  setTimeout(() => {
    const status = document.getElementById('audit-status');
    if (status && seq === auditSeq && auditState.busy) status.textContent = AUDIT_BUSY;
  }, 60);
  const pick = state.pick;
  let result = null;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), AUDIT_TIMEOUT_MS);
  try {
    const res = await fetch(AUDIT_URL, {
      method: 'POST', mode: 'cors', credentials: 'omit', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(auditRequestBody(checked.form, pick)), signal: ctrl?.signal,
    });
    if (res.ok) result = normalizeServerAudit(await res.json());
  } catch { /* 서버가 닿지 않으면 아래에서 이 화면의 진단서로 대신한다 */ }
  clearTimeout(timer);
  if (seq !== auditSeq) return;
  // 서버가 닿지 않으면 이 화면의 진단서로 대신하고, 메일을 신청했는데 보내지 못했으면 카드에 알린다
  auditState.result = settleAudit(result, checked.form, pick);
  auditState.busy = false;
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
    note.textContent = withMemo
      ? '진단서와 준비 메모를 함께 복사했습니다. 새로 열린 의뢰서 요청란에 붙여 넣어 사용하세요.'
      : '진단서를 복사했습니다. 메모장이나 메신저에 붙여 넣어 보관하세요.';
    note.className = 'copy-note ok';
  } else {
    // 복사할 글 전체(의뢰서용은 준비 메모까지)를 펼친 칸에 넣고 그 글만 골라 둔다
    const raw = document.getElementById('audit-copy-raw');
    if (raw) { raw.textContent = text; raw.hidden = false; selectNode(raw); }
    note.textContent = withMemo
      ? '이 브라우저는 바로 복사가 막혀 있어요. 진단서와 준비 메모를 아래에 골라 두었으니 길게 누르거나 Ctrl+C 또는 Command+C로 복사해 주세요.'
      : '이 브라우저는 바로 복사가 막혀 있어요. 진단서를 아래에 골라 두었으니 길게 누르거나 Ctrl+C 또는 Command+C로 복사해 주세요.';
    note.className = 'copy-note warn';
  }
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
    note.textContent = '복사했습니다. 의뢰서 요청란에 붙여 넣어 사용하세요.';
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

/* 결과 카드(PNG): 이 브라우저에서만 그려 저장하거나 공유한다. 카드에는 고른 칸 이름과 추천 구성, 대안 구성만 싣는다 */
const CARD_COPY = Object.freeze({
  button: '결과 카드 저장하기',
  saved: '광고 진단 결과 카드(PNG)를 저장했어요.',
  shared: '광고 진단 결과 카드를 공유했어요.',
  failed: '이 브라우저에서는 카드 이미지를 저장하지 못했어요. 위 준비 메모 복사를 이용해 주세요.',
});
/** 카드 차례 번호: 그리는 사이에 조건이 바뀌거나 다시 누르면 늦게 온 결과로 안내를 덮지 않는다 */
let cardSeq = 0;
let cardBusy = false;

async function doSaveCard() {
  if (cardBusy) return;
  const r = resultOf(state.pick);
  const model = r ? buildShareCardModel(r) : null;
  const seq = ++cardSeq;
  cardBusy = true;
  const btn = document.getElementById('card-btn');
  btn?.setAttribute('aria-busy', 'true');
  let out = 'failed';
  try {
    out = model ? await saveShareCard(model, { doc: document, nav: navigator, win: window }) : 'failed';
  } catch {
    // 어떤 브라우저, WebView 예외도 미처리 거부 없이 실패 안내로 모은다
    out = 'failed';
  } finally {
    cardBusy = false;
    document.getElementById('card-btn')?.removeAttribute('aria-busy');
  }
  if (seq !== cardSeq) return;
  const note = document.getElementById('card-note');
  if (!note || out === 'cancelled') return;
  note.textContent = out === 'shared' ? CARD_COPY.shared : out === 'saved' ? CARD_COPY.saved : CARD_COPY.failed;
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
 * 진단 화면에서 철회한 코드로 채운 값이면 지운다(이 탭을 열 때 · 다른 탭이 철회를 알릴 때).
 * 손님이 그 뒤에 고친 값도 그 코드에서 시작한 값이므로 함께 지운다. 지웠으면 true
 */
function dropRevokedHandoff() {
  if (!handoffRevoked(state, revokedStore())) return false;
  state = { pick: cleanPick(null), screen: 'pick' };
  changeOpen = false;
  copySeq += 1;
  cardSeq += 1;
  auditSeq += 1;
  auditState = freshAuditState();
  handoffNote = HANDOFF_NOTES.revoked;
  save();
  return true;
}

/**
 * 진단에서 넘어온 값을 고른 값에 얹는다. #handoff=SYNK-… 코드는 서버에서 1회 꺼내고(이미 쓰였거나 철회 · 만료면 채우지 않음),
 * 답이 확정된 뒤에만 인계 칸을 주소에서 지운다(utm_* 같은 측정 칸은 그대로). 서버에 닿지 못하면 주소를 남겨 새로 고침으로 다시 시도한다.
 * 답을 기다리는 사이 손님이 직접 고른 값(userInteracted)은 늦게 온 답이 덮거나 지우지 않는다.
 * 진단에서 온 주소가 아니면 아무것도 하지 않는다. 끝나면 화면을 다시 그린다.
 */
async function takeDiagnosisHandoff() {
  const loc = window.location;
  if (!/(^|[#?&])(handoff|from)=/.test(`${loc.search}${loc.hash}`)) return false;
  let tab = null;
  try { tab = window.sessionStorage; } catch { tab = null; }
  const snap = { pathname: loc.pathname, search: loc.search, hash: loc.hash };
  const legacy = parseDiagnosisHandoff(window.location.search, tab);
  let handoff = null;
  try {
    handoff = (await redeemDiagnosisHandoff({
      hash: snap.hash, search: snap.search, storage: tab, revokedStorage: revokedStore(),
      fetchImpl: (url, init) => fetch(HANDOFF_REDEEM_URL, init),
    })) || legacy;
  } catch { handoff = legacy; }
  if (!handoff) return false;
  // 답이 확정됐을 때만(또는 예전 주소) 인계 칸을 지운다: 응답 전에 지우면 실패했을 때 다시 시도할 코드를 잃는다
  if (handoff.settled !== false) {
    try { window.history.replaceState(window.history.state, '', cleanHandoffUrl(snap)); } catch { /* 주소 정리는 못 해도 화면은 이어 간다 */ }
  }
  // 기다리는 사이 손님이 직접 고른 값이 있으면 늦게 온 답(성공 · 409 · 410 모두)으로 덮거나 지우지 않는다
  if (userInteracted) return false;
  if (EMPTY_STATUSES.includes(handoff.status)) {
    // 이미 쓴 코드(409) 등: 이 탭에 저장된 견적 값은 그대로 두고 안내 줄만 보인다.
    // 다만 지금 값이 바로 그 코드에서 온 것인데 서버가 철회 · 만료(gone)라고 하면 지운다
    if (handoff.status === 'gone' && handoff.code && state.sourceHandoffCode === handoff.code) {
      state = { pick: cleanPick(null), screen: 'pick' };
    }
    handoffNote = HANDOFF_NOTES[handoff.status] || HANDOFF_NOTES.invalid;
  } else {
    const pick = applyDiagnosisHandoff(state.pick, handoff);
    state = { ...state, pick, screen: isComplete(pick) ? 'result' : 'pick' };
    if (handoff.code) state = { ...state, sourceHandoffCode: handoff.code };
    handoffNote = '';
  }
  save();
  if (state.screen === 'result' && isComplete(state.pick)) renderResult(true);
  else renderPick();
  return true;
}

function start() {
  store = makeStore(() => window.sessionStorage, STORE_KEY);
  state = store.load();
  dropRevokedHandoff();
  takeDiagnosisHandoff();
  paint();
  // 다른 탭(진단 화면)에서 동의를 철회하면 그 코드로 채운 값을 바로 지운다
  window.addEventListener('storage', (e) => {
    if (e.key !== null && e.key !== HANDOFF_REVOKED_KEY) return;
    if (dropRevokedHandoff()) { renderPick(); window.scrollTo(0, 0); }
  });
}

start();
