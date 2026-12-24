/* 60초 진단 화면: 네 물음, 1순위 경로와 사다리, 실물 준비서 1장, 동의 기반 이어받기.
   한국어와 영문 화면이 함께 쓰는 정본이다. 언어마다 다른 글, 주소, 흐름 값은 data.mjs에만 두고,
   고친 뒤 node experiences/boss-diagnosis/sync-en.mjs로 영문 폴더에 옮긴다. */
import {
  COPY, QUESTIONS, PATHS, STORE_KEY, HANDOFF_SESSION_KEY, AI_HANDOFF_STORE_KEY, SOLIO_HANDOFF_STORE_KEY, FLOW,
} from './data.mjs?v=5';
import {
  cleanPick, isComplete, recommendLadder, buildDeliverable, buildHandoffPayload, makeStore, freshState, firstOpenStep,
  idempotencyKeyOf, nextUrlOf, newNonce, withdrawnState, addOrphan, dropOrphan, expiresAtOf, deliverableMailHref,
} from './core.mjs?v=5';
import {
  requestHandoff, withdrawHandoff, handoffRequestBody, writeSessionRecord, markRevoked, HANDOFF_ENDPOINT, HANDOFF_WITHDRAW_URL,
} from './handoff-client.mjs?v=5';
import { buildShareCardModel, downloadShareCard } from './share-card.mjs?v=5';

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

// 저장소 이름을 글자 그대로 적는다(공개 사본 검사가 전역 객체의 계산된 속성 접근을 막는다)
const safeStorage = (name) => () => {
  try { return name === 'sessionStorage' ? window.sessionStorage : window.localStorage; } catch { return null; }
};

/** 이어받기 서버로 보내는 요청은 허용된 두 주소 상수로만 직접 부른다(handoff-client.mjs는 전역 요청 함수를 쓰지 않는다) */
const handoffFetch = (url, init) => (url === HANDOFF_WITHDRAW_URL ? fetch(HANDOFF_WITHDRAW_URL, init) : fetch(HANDOFF_ENDPOINT, init));
const sessionStore = safeStorage('sessionStorage');
const localStore = safeStorage('localStorage');

let store;
let state;
let busy = false;
let note = '';
/** 철회 완료 안내 한 줄(새 코드를 받기 시작하면 바로 비운다) */
let withdrawMsg = '';
/** 늦게 온 답이 새 화면을 건드리지 않게 하는 차례 번호(요청 시퀀스) */
let seq = 0;
/** 진행 중인 발급 요청(다시 고르기, 동의 해제 때 멈춘다) */
let inflight = null;

const save = () => store.save(state);

function show(...nodes) { app.replaceChildren(...nodes); }

function top() {
  return h('header', { class: 'top' },
    h('a', { class: 'brand', href: COPY.homeHref, 'aria-label': 'SYNK' },
      h('img', { src: '/assets/v13/img/synk-master-dark.svg', alt: 'SYNK', width: '97', height: '24', decoding: 'async' })),
    h('span', { class: 'top-links' },
      h('a', { class: 'top-link', href: COPY.quoteHref }, COPY.quoteLink),
      h('a', { class: 'top-link lang', href: COPY.langHref, hreflang: COPY.langCode, lang: COPY.langCode }, COPY.langLink)));
}

function focusTitle(id) {
  const el = document.getElementById(id);
  if (el) el.focus({ preventScroll: false });
}

function removeKey(storage, key) {
  try { storage?.removeItem(key); } catch { /* 막힌 저장소는 지울 것도 없다 */ }
}

/* ── 서버에 남을 수 있는 코드 정리 ── */

/** 철회 요청 하나를 화면과 상관없이 보낸다. 서버에 남은 것이 없게 되면 true */
async function quietWithdraw(args) {
  try {
    const out = await withdrawHandoff({ ...args, storage: sessionStore(), fetchImpl: handoffFetch });
    return out.server === 'withdrawn' || out.server === 'already_gone' || out.server === 'skipped';
  } catch { return false; }
}

/** 임시 기록 코드로 받았을 때 같은 요청 번호로 다시 물어 철회할 값(고른 값으로 다시 만든다) */
function recoveryOf(hnd, pick) {
  if (hnd?.mode !== 'local-fallback' || !hnd.recoveryKey) return null;
  const hp = buildHandoffPayload(pick);
  if (!hp) return null;
  return { idempotencyKey: hnd.recoveryKey, requestBody: handoffRequestBody({ ...hp, idempotencyKey: hnd.recoveryKey }) };
}

/** 서버에 남았을지 모르는 코드 하나를 철회 대기 목록 항목으로(코드 + 토큰, 또는 코드를 모르는 멱등 복구 값) */
function orphanOf(hnd, pick) {
  if (!hnd) return null;
  if (hnd.mode === 'server' && hnd.handoffCode && hnd.withdrawToken) {
    return { handoffCode: hnd.handoffCode, withdrawToken: hnd.withdrawToken, expiresAt: hnd.expiresAt };
  }
  const pendingRecovery = hnd.pendingRecovery || recoveryOf(hnd, pick);
  if (!pendingRecovery) return null;
  return { pendingRecovery, expiresAt: hnd.expiresAt || expiresAtOf(new Date().toISOString()) };
}

/** 철회 대기 목록에 남겨 저장한다(오프라인으로 닫았다가 다시 열어도 다음 접속 때 거둔다) */
function keepOrphan(entry) {
  if (!entry) return;
  state = { ...state, orphans: addOrphan(state.orphans, entry) };
  save();
}

let flushing = false;
/** 철회하지 못한 이전 코드, 응답 유실 기록을 다음 접속, 연결 복구 때 다시 거둔다(고아 기록 방지) */
async function flushOrphans() {
  if (flushing) return;
  flushing = true;
  try {
    for (const o of [...(state.orphans || [])]) {
      const ok = o.handoffCode
        ? await quietWithdraw({ handoffCode: o.handoffCode, withdrawToken: o.withdrawToken })
        : await quietWithdraw({ pendingRecovery: o.pendingRecovery });
      if (ok) {
        // 지금 상태(철회 뒤 초기화됐을 수도 있다)에서 그 항목만 뺀다. 고른 값은 건드리지 않는다
        state = { ...state, orphans: dropOrphan(state.orphans, o) };
        save();
      }
    }
  } finally { flushing = false; }
}

/** 고른 값을 버리기 전에 활성 코드를 서버에서 거둔다. 철회가 확인될 때까지 철회 대기 목록에 남긴다 */
function retireHandoff(hnd, pick) {
  if (!hnd) return;
  const code = hnd.mode === 'server' ? hnd.handoffCode : hnd.localToken;
  try {
    const tab = sessionStore();
    const cur = JSON.parse(tab?.getItem(HANDOFF_SESSION_KEY) || 'null');
    if (cur && cur.code === code) removeKey(tab, HANDOFF_SESSION_KEY);
  } catch { /* 막힌 저장소 */ }
  keepOrphan(orphanOf(hnd, pick));
  flushOrphans();
}

/** 늦게 온 발급 답(다시 고르기, 동의 해제 뒤): 화면에 쓰지 않고 서버에 생겼을지 모르는 기록을 거둔다(못 거두면 대기 목록) */
function discardLate(out) {
  const entry = out?.mode === 'server'
    ? { handoffCode: out.handoffCode, withdrawToken: out.withdrawToken, expiresAt: out.expiresAt }
    : out?.pendingRecovery ? { pendingRecovery: out.pendingRecovery, expiresAt: expiresAtOf(new Date().toISOString()) } : null;
  if (!entry) return;
  keepOrphan(entry);
  flushOrphans();
}

function stopInflight() {
  seq += 1;
  if (inflight) { try { inflight.abort(); } catch { /* 이미 끝남 */ } }
  inflight = null;
  busy = false;
  note = '';
  // 멈춘 요청의 요청 번호는 다시 쓰지 않는다(서버에 생겼다면 대기 목록이 거둔다)
  if (state) state = { ...state, nonce: newNonce() };
}

/* ── 1화면: 한 번에 한 물음 ── */

const MOVE = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** 라디오 묶음 키보드: 화살표, Home, End로 옮기면 그 칸을 바로 고른다(WAI-ARIA 라디오 그룹) */
function gridKey(e) {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const opts = [...e.currentTarget.querySelectorAll('[role="radio"]')];
  let at = opts.indexOf(document.activeElement);
  if (at < 0) at = Math.max(0, opts.findIndex((o) => o.getAttribute('aria-checked') === 'true'));
  let to;
  if (e.key in MOVE) to = (at + MOVE[e.key] + opts.length) % opts.length;
  else if (e.key === 'Home') to = 0;
  else if (e.key === 'End') to = opts.length - 1;
  else return;
  e.preventDefault();
  const [key, id] = String(opts[to].dataset.key || '').split(':');
  if (key && id) choose(key, id);
  else opts[to].focus();
}

function choose(key, id) {
  if (state.pick[key] === id) { document.querySelector(`[data-key="${CSS.escape(`${key}:${id}`)}"]`)?.focus({ preventScroll: true }); return; }
  stopInflight();
  retireHandoff(state.handoff, state.pick);
  withdrawMsg = '';
  state = { ...state, pick: cleanPick({ ...state.pick, [key]: id }), handoff: null, consent: false, nonce: newNonce() };
  save();
  renderPick(`${key}:${id}`);
}

function go(delta) {
  const q = QUESTIONS[state.step];
  if (delta > 0 && !state.pick[q.key]) return;
  if (delta > 0 && state.step === QUESTIONS.length - 1) {
    if (!isComplete(state.pick)) { state = { ...state, step: firstOpenStep(state.pick) }; save(); renderPick(); return; }
    state = { ...state, screen: 'result' };
    save();
    renderResult(true);
    return;
  }
  state = { ...state, step: Math.min(Math.max(state.step + delta, 0), QUESTIONS.length - 1) };
  save();
  renderPick(null, true);
}

function restart() {
  stopInflight();
  withdrawMsg = '';
  const old = state.handoff;
  const oldPick = state.pick;
  state = { ...freshState(), nonce: newNonce(), orphans: state.orphans || [] };
  retireHandoff(old, oldPick);
  save();
  renderPick(null, true);
}

function renderPick(focusKey = null, focusQuestion = false, focusId = null) {
  app.className = 'screen-pick';
  const q = QUESTIONS[Math.min(Math.max(state.step, 0), QUESTIONS.length - 1)];
  const value = state.pick[q.key];
  const last = state.step === QUESTIONS.length - 1;
  const any = Object.values(state.pick).some(Boolean);
  document.title = COPY.title;
  show(
    top(),
    h('section', { class: 'intro' },
      h('h1', {}, COPY.h1),
      h('p', { class: 'lead' }, COPY.lead)),
    h('section', { class: 'ask', 'aria-labelledby': 'q-title' },
      h('div', { class: 'progress' },
        h('p', { class: 'progress-text', 'aria-live': 'polite' }, `${state.step + 1} / ${QUESTIONS.length}`),
        h('div', {
          class: 'progress-line', role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': String(QUESTIONS.length),
          'aria-valuenow': String(state.step + 1), 'aria-label': COPY.progress,
        }, h('span', { style: `width:${((state.step + 1) / QUESTIONS.length) * 100}%` }))),
      h('h2', { class: 'q-title', id: 'q-title', tabindex: '-1' }, h('span', { class: 'q-no' }, q.no), ' ', q.title),
      h('div', { class: 'grid', role: 'radiogroup', 'aria-labelledby': 'q-title', onkeydown: gridKey },
        q.list.map((o, i) => {
          const on = value === o.id;
          return h('button', {
            type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false',
            tabindex: on || (!value && i === 0) ? '0' : '-1',
            class: `cell${on ? ' on' : ''}`, 'data-key': `${q.key}:${o.id}`, onclick: () => choose(q.key, o.id),
          }, h('span', { class: 'cell-label' }, o.label), h('span', { class: 'cell-sub' }, o.sub));
        })),
      withdrawMsg ? h('p', { class: 'handoff-status', id: 'withdraw-done', role: 'status', 'aria-live': 'polite', tabindex: '-1' }, withdrawMsg) : null,
      h('div', { class: 'nav' },
        state.step > 0 ? h('button', { type: 'button', class: 'ghost', onclick: () => go(-1) }, COPY.prev) : h('span'),
        h('button', {
          type: 'button', class: 'primary', 'aria-disabled': value ? null : 'true', onclick: () => go(1),
        }, last ? COPY.finish : COPY.next)),
      any ? h('button', { type: 'button', class: 'text-btn', onclick: restart }, COPY.restart) : null),
  );
  if (focusKey) document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  else if (focusQuestion) focusTitle('q-title');
  else if (focusId) document.getElementById(focusId)?.focus({ preventScroll: false });
}

/* ── 2화면: 결과 ── */

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 막힘: 아래 방식으로 */ }
  const ta = h('textarea', { class: 'sr-only', 'aria-hidden': 'true', readonly: true });
  ta.value = text;
  document.body.append(ta);
  try { ta.select(); return document.execCommand('copy'); } catch { return false; } finally { ta.remove(); }
}

function flash(btn, done, label) {
  btn.textContent = done;
  setTimeout(() => { if (btn.isConnected) btn.textContent = label; }, 1800);
}

function ladderSection(r) {
  return h('section', { class: 'ladder', 'aria-labelledby': 'ladder-title' },
    h('h2', { id: 'ladder-title' }, COPY.ladderTitle),
    h('ol', { class: 'steps' },
      r.ladder.map((s) => h('li', { class: `step rank-${s.rank}` },
        h('p', { class: 'step-label' }, s.label),
        h('p', { class: 'step-text' }, s.text),
        s.rank === 1 ? h('p', { class: 'step-mark' }, COPY.topPick) : s.rank === 2 ? h('p', { class: 'step-mark' }, COPY.secondPrefix) : null))));
}

/** 상담 메일에 실을 수 있는 활성 서버 이어받기 코드(SYNK- 코드만, LOCAL 임시 토큰 제외) */
function activeCode() {
  const hnd = state.handoff;
  const code = hnd?.mode === 'server' ? hnd.handoffCode : '';
  return code && !hnd.cleared && !hnd.used ? code : '';
}

let cardBusy = false;
/** 결과 카드 PNG: 이 브라우저에서 그려 휴대폰은 공유 시트, 데스크톱은 바로 내려받기. 서버로 보내지 않는다 */
async function saveCard(btn, status, r, d) {
  if (cardBusy) return;
  cardBusy = true;
  btn.setAttribute('aria-disabled', 'true');
  status.textContent = '';
  try {
    const model = buildShareCardModel(r, d);
    const out = model ? await downloadShareCard(model, { doc: document, nav: navigator, win: window }) : 'failed';
    status.textContent = out === 'shared' ? COPY.cardShared : out === 'saved' ? COPY.cardSaved : out === 'cancelled' ? '' : COPY.cardFailed;
  } catch {
    status.textContent = COPY.cardFailed;
  } finally {
    cardBusy = false;
    btn.removeAttribute('aria-disabled');
  }
}

function deliverableSection(r, d) {
  const status = h('p', { class: 'copy-status', 'aria-live': 'polite' });
  async function doCopy() {
    const ok = await copyText(d.text);
    if (ok) { flash(copyBtn, COPY.copied, COPY.copyAll); status.textContent = COPY.copied; } else {
      const range = document.createRange();
      range.selectNodeContents(doc);
      const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
    }
  }
  const copyBtn = h('button', { type: 'button', class: 'primary', onclick: doCopy }, COPY.copyAll);
  const cardBtn = h('button', { type: 'button', class: 'ghost', onclick: () => saveCard(cardBtn, status, r, d) }, COPY.saveCard);
  const doc = h('article', { class: 'sheet', id: 'sheet', tabindex: '0', 'aria-labelledby': 'sheet-title' },
    h('h3', { id: 'sheet-title' }, d.title),
    h('dl', { class: 'sheet-facts' }, d.facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))),
    d.sections.map((s) => h('section', { class: 'sheet-part' },
      h('h4', {}, s.heading),
      s.block ? h('pre', { class: 'prompt' }, s.items.join('\n'))
        : h(s.checklist || s.plain ? 'ul' : 'ol', { class: s.checklist ? 'checks' : s.plain ? 'plain' : 'nums' }, s.items.map((x) => h('li', {}, x))))));
  const code = activeCode();
  const mailHref = code ? deliverableMailHref(r, d, code) : deliverableMailHref(r, d);
  return h('section', { class: 'deliverable', 'aria-labelledby': 'deliv-title' },
    h('div', { class: 'deliv-head' },
      h('h2', { id: 'deliv-title' }, COPY.deliverableTitle),
      h('div', { class: 'deliv-actions' },
        copyBtn,
        h('button', { type: 'button', class: 'ghost', onclick: () => window.print() }, COPY.print),
        h('a', { class: 'ghost', href: mailHref }, COPY.mailDeliverable),
        cardBtn)),
    status,
    doc,
    r.primary === 'marketing' ? h('p', { class: 'deliv-follow' }, h('a', { class: 'sub-link', href: COPY.auditHref }, `${COPY.auditLink} →`)) : null);
}

/**
 * 같은 탭 이어받기 기록이 빠졌을 때만 다시 쓴다(다른 탭에서 다시 연 경우). 발급 때의 savedAt, expiresAt을 그대로 쓰고,
 * 다시 그릴 때마다 시각을 새로 덮지 않는다. 철회를 시도한 뒤(cleared), 이미 넘긴 코드(used)는 되살리지 않는다.
 * 실제로 남았는지(sessionSaved)를 돌려준다.
 */
function sessionRecord(hnd, hp) {
  return writeSessionRecord(sessionStore(), hnd, hp).sessionSaved;
}

/** 견적 화면 값은 철회한 코드로 채운 것일 때만 지운다. 손님이 따로 작성한 견적(코드 없음, 다른 코드)은 남긴다 */
function removeFitStoreIfMatched(tab, key, codes) {
  let saved = null;
  try { saved = JSON.parse(tab?.getItem(key) || 'null'); } catch { /* 막힌 저장소, 깨진 기록 */ }
  if (saved?.sourceHandoffCode && codes.includes(saved.sourceHandoffCode)) removeKey(tab, key);
}

/** 철회가 끝나면 이 브라우저에 남은 진단 흔적을 지운다(이어받기 기록, 견적 화면 값, 진단 답변). 견적 값의 범위는 FLOW가 정한다 */
function wipeBrowserRecords(codes = []) {
  for (const tab of [sessionStore(), localStore()]) {
    removeKey(tab, HANDOFF_SESSION_KEY);
    for (const key of FLOW.fitStoreKeys) {
      if (FLOW.keepOwnFit) removeFitStoreIfMatched(tab, key, codes);
      else removeKey(tab, key);
    }
    removeKey(tab, AI_HANDOFF_STORE_KEY);
    removeKey(tab, SOLIO_HANDOFF_STORE_KEY);
    removeKey(tab, STORE_KEY);
  }
  // 다른 탭에서 이미 이 코드로 채운 견적 값도 지우도록 철회된 코드를 공용 기록에 남긴다(storage 이벤트)
  markRevoked(localStore(), codes);
  store.clear();
  // 아직 철회를 확인하지 못한 이전 코드는 다음 접속 때 다시 거두도록 남긴다(답변, 코드는 남기지 않는다)
  if (state.orphans?.length) store.save({ ...freshState(), nonce: state.nonce, orphans: state.orphans });
}

async function issue(r, hp) {
  if (busy || !state.consent) return;
  if (state.handoff?.cleared) return;
  if (state.handoff?.used) {
    // 이미 넘긴 코드 대신 새 코드를 받는다: 이전 코드는 대기 목록으로 거둔다(다른 탭의 견적 값은 지우지 않도록 공용 철회 기록은 남기지 않는다)
    const old = state.handoff;
    state = { ...state, handoff: null, nonce: newNonce() };
    keepOrphan(orphanOf(old, state.pick));
    flushOrphans();
  } else if (state.handoff) return;
  busy = true;
  note = COPY.issuing;
  withdrawMsg = '';
  const my = ++seq;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  inflight = ctrl;
  let nonce = state.nonce || newNonce();
  state = { ...state, nonce };
  save();
  renderResult(false, 'handoff-status');
  const ask = (key) => requestHandoff({
    payload: hp.payload, allowedFields: hp.allowedFields, snapshotHash: hp.snapshotHash, sourceService: hp.sourceService,
    targetService: hp.targetService, purpose: hp.purpose, consentVersion: hp.consentVersion,
    idempotencyKey: key, storage: sessionStore(), signal: ctrl?.signal, fetchImpl: handoffFetch,
    online: navigator.onLine !== false, extra: { fit: hp.fitPick },
  });
  let idempotencyKey = idempotencyKeyOf(hp.snapshotHash, nonce);
  let out = await ask(idempotencyKey);
  if (out.mode === 'local-fallback' && out.reason === 'stale' && my === seq && !ctrl?.signal.aborted) {
    // 이 요청 번호는 이미 끝난 기록(철회, 만료, 사용)을 가리킨다: 새 번호로 한 번만 다시 받는다
    nonce = newNonce();
    state = { ...state, nonce };
    save();
    idempotencyKey = idempotencyKeyOf(hp.snapshotHash, nonce);
    out = await ask(idempotencyKey);
  }
  if (inflight === ctrl) inflight = null;
  if (my !== seq || out.mode === 'aborted' || ctrl?.signal.aborted) { discardLate(out); return; }
  busy = false;
  note = '';
  const { payload, pendingRecovery, sessionSaved, ...kept } = out;
  state = {
    ...state,
    handoff: {
      ...kept,
      snapshotHash: hp.snapshotHash,
      savedAt: out.savedAt || new Date().toISOString(),
      recoveryKey: pendingRecovery ? idempotencyKey : '',
    },
  };
  // 응답을 잃었을지 모르는 발급은 코드를 몰라도 다음 접속 때 거둘 수 있게 멱등 복구 값을 대기 목록에 남긴다
  if (pendingRecovery) state = { ...state, orphans: addOrphan(state.orphans, { pendingRecovery, expiresAt: out.expiresAt }) };
  save();
  renderResult(false, out.mode === 'server' ? 'code-title' : 'local-note');
}

async function withdraw(r, hp) {
  if (busy || !state.handoff) return;
  busy = true;
  // 앞선 안내(복사됨, 이전 철회 실패)를 지워 포커스가 가는 #handoff-status가 진행 중 문구만 읽게 한다
  if (FLOW.singleStatus) { note = COPY.withdrawing; withdrawMsg = ''; }
  const my = ++seq;
  const hnd = state.handoff;
  const pendingRecovery = recoveryOf(hnd, state.pick);
  const entry = orphanOf(hnd, state.pick);
  // 지운 기록을 다시 그리면서 되살리지 않고, 철회를 마치기 전까지 이 코드로 이동하지 못하게 먼저 표시한다
  state = { ...state, handoff: { ...hnd, cleared: true } };
  save();
  renderResult(false, 'handoff-status');
  const out = await withdrawHandoff({
    handoffCode: hnd.handoffCode, withdrawToken: hnd.withdrawToken, localToken: hnd.localToken, pendingRecovery, storage: sessionStore(),
    fetchImpl: handoffFetch,
  });
  if (my !== seq) return;
  busy = false;
  if (out.server === 'failed') {
    // 서버 기록이 살아 있을 수 있다: 대기 목록에 남겨 연결이 돌아오면 다시 거두고, 화면에는 다시 시도만 둔다
    if (entry) state = { ...state, orphans: addOrphan(state.orphans, entry) };
    save();
    note = out.reason === 'missing-token' ? COPY.withdrawFailed : hnd.mode === 'local-fallback' ? COPY.withdrawRetryLater : COPY.withdrawFailed;
    renderResult(false, 'withdraw-retry');
    return;
  }
  note = '';
  withdrawMsg = out.server === 'already_gone' ? COPY.alreadyGone : out.server === 'skipped' ? COPY.withdrawnPick : COPY.withdrawn;
  const codes = [hnd.handoffCode, hnd.localToken, out.handoffCode].filter(Boolean);
  // 철회한 코드, 요청 번호는 대기 목록에서도 뺀다
  let orphans = entry ? dropOrphan(state.orphans, entry) : state.orphans;
  if (out.handoffCode) orphans = orphans.filter((o) => o.handoffCode !== out.handoffCode);
  // 메모리 상태까지 완전히 처음으로: 늦게 끝난 대기 목록 정리가 save()를 불러도 이전 답변이 다시 저장되지 않는다
  state = withdrawnState({ orphans });
  wipeBrowserRecords(codes);
  renderPick(null, false, 'withdraw-done');
}

/** 이 코드로 다음 화면에 넘어갈 때: 같은 탭 기록을 다시 쓰지 않도록 사용 표시를 하고 새 시도 번호를 준비한다 */
function markUsed() {
  const hnd = state.handoff;
  if (!hnd || hnd.cleared || hnd.used) return;
  // 뒤로 가기(bfcache)로 돌아왔을 때 옛 「복사됨」 안내가 #handoff-status에 남지 않게 비운다
  if (FLOW.singleStatus) { note = ''; withdrawMsg = ''; }
  state = { ...state, handoff: { ...hnd, used: true }, consent: false, nonce: newNonce() };
  save();
}

/**
 * 결과의 대표 버튼(세 경로 공통): 서버 코드 또는 sessionStorage에 저장된 임시 코드가 있으면 그 코드로 바로 이어받는다.
 * sessionStorage가 막혀 임시 기록을 못 남겼으면 #handoff= 없이 기본 경로로 열고 markUsed를 부르지 않는다.
 * 코드가 없으면 마케팅은 동의 칸으로 안내하고(빈 견적 화면을 열지 않는다), 아카데미, SHIFT는 안내 화면을 바로 연다.
 */
function heroCta(r, p, localReady = false) {
  const hnd = state.handoff;
  const code = hnd?.mode === 'server' ? hnd.handoffCode : hnd?.mode === 'local-fallback' && localReady ? hnd.localToken : '';
  if (code && !hnd.cleared && !hnd.used) {
    return h('a', { class: 'primary', href: nextUrlOf(r, code), 'data-cta': 'handoff', onclick: markUsed }, p.cta.label);
  }
  // 철회 실패 뒤에는 세 경로 모두 이 코드로 이동하지 않고 다시 시도 단추로만 안내한다
  const pending = hnd?.cleared === true;
  if (!pending && hnd?.mode === 'local-fallback' && !localReady && !hnd.used) {
    // 서버 장애와 sessionStorage 차단이 겹치면 코드 없이 빈 화면이 열리므로 「이어서 넣기」라고 쓰지 않는다
    return h('a', { class: 'primary', href: nextUrlOf(r) }, r.primary === 'marketing' ? COPY.localOpenMarketingFallback : p.cta.label);
  }
  if (!pending && r.primary !== 'marketing') return h('a', { class: 'primary', href: p.cta.href }, p.cta.label);
  return h('a', {
    class: 'primary', href: '#handoff-title', 'data-cta': pending ? 'withdraw-pending' : 'consent',
    onclick: (e) => {
      e.preventDefault();
      if (!busy) note = pending ? COPY.withdrawPending : COPY.needConsent;
      const line = document.getElementById('handoff-status');
      if (line) line.textContent = note;
      document.getElementById('handoff-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const box = document.getElementById(pending ? 'withdraw-retry' : 'consent');
      (box || line)?.focus({ preventScroll: true });
    },
  }, p.cta.label);
}

/** 동의 체크 + 코드 받기 단추(처음 받기, 넘긴 코드 대신 새로 받기 모두) */
function consentRow(r, hp, statusLine, label) {
  const box = h('input', { type: 'checkbox', id: 'consent' });
  box.checked = state.consent === true;
  box.addEventListener('change', () => {
    if (!box.checked && busy) {
      // 발급 중 동의를 거두면 요청을 멈추고 늦은 답은 버린다(서버에 생겼을지 모르는 기록은 바로 거둔다)
      stopInflight();
      statusLine.textContent = '';
    }
    state = { ...state, consent: box.checked };
    save();
    btn.setAttribute('aria-disabled', box.checked && !busy ? 'false' : 'true');
  });
  const btn = h('button', {
    type: 'button', class: 'primary', 'aria-disabled': state.consent && !busy ? 'false' : 'true', onclick: () => issue(r, hp),
  }, label);
  return [h('label', { class: 'consent', for: 'consent' }, box, h('span', {}, COPY.consent)), h('div', { class: 'row' }, btn)];
}

function handoffSection(r, hp, localReady = null) {
  const hnd = state.handoff;
  const statusLine = h('p', { class: 'handoff-status', id: 'handoff-status', role: 'status', 'aria-live': 'polite', tabindex: '-1' },
    note || withdrawMsg);
  const preview = h('div', { class: 'preview' },
    h('h3', {}, COPY.previewTitle),
    h('dl', {}, hp.preview.map((f) => h('div', {}, h('dt', {}, f.label), h('dd', {}, f.value)))),
    h('p', { class: 'privacy' }, COPY.noPersonal));
  const parts = [h('h2', { id: 'handoff-title', tabindex: '-1' }, COPY.handoffTitle), h('p', { class: 'handoff-lead' }, COPY.handoffLead), preview];
  const withdrawBtn = h('button', { type: 'button', class: 'text-btn', 'aria-disabled': busy ? 'true' : null, onclick: () => withdraw(r, hp) }, COPY.withdraw);
  const withdrawFailed = hnd?.cleared === true;

  if (withdrawFailed) {
    // 철회를 요청한 코드: 이동 단추, 코드 복사 없이 정직한 안내와 다시 시도만 둔다(다시 소비되지 않게)
    parts.push(h('div', { class: 'code-box' },
      // singleStatus면 진행 중 문구를 #handoff-status 한 곳에서만 읽는다
      busy && FLOW.singleStatus ? null : h('p', { class: 'local-note' }, busy ? COPY.withdrawing : COPY.withdrawPending),
      h('div', { class: 'row' },
        h('button', {
          type: 'button', class: 'primary', id: 'withdraw-retry', 'aria-disabled': busy ? 'true' : null, onclick: () => withdraw(r, hp),
        }, COPY.withdrawRetry))));
  } else if (hnd?.used) {
    // 이미 다음 화면으로 넘긴 코드: 같은 탭 기록을 다시 쓰지 않고, 새 코드를 바로 받을 수 있게 연다
    parts.push(h('div', { class: 'code-box' },
      h('p', { class: 'local-note', id: 'used-note', tabindex: '-1' }, COPY.usedNote),
      ...consentRow(r, hp, statusLine, COPY.issueAgain),
      withdrawBtn));
  } else if (hnd?.mode === 'server') {
    sessionRecord(hnd, hp);
    const codeBtn = h('button', {
      type: 'button', class: 'ghost',
      onclick: async () => { if (await copyText(hnd.handoffCode)) { flash(codeBtn, COPY.copied, COPY.copyCode); note = COPY.copied; statusLine.textContent = COPY.copied; } },
    }, COPY.copyCode);
    parts.push(h('div', { class: 'code-box' },
      h('p', { class: 'code-label', id: 'code-title', tabindex: '-1' }, COPY.codeLabel),
      h('p', { class: 'code' }, hnd.handoffCode),
      hnd.expiresAt ? h('p', { class: 'code-exp' }, `${COPY.expires} ${hnd.expiresAt.slice(0, 10)}`) : null,
      h('p', { class: 'code-hint' }, COPY.codeHint),
      h('div', { class: 'row' },
        codeBtn,
        h('a', { class: 'primary', href: nextUrlOf(r, hnd.handoffCode), onclick: markUsed }, COPY.goWithCode)),
      withdrawBtn));
  } else if (hnd?.mode === 'local-fallback') {
    const sessionSaved = localReady === null ? sessionRecord(hnd, hp) : localReady;
    const honest = !sessionSaved ? COPY.sessionBlocked : store.persistent ? COPY.localSaved : COPY.memoryOnly;
    parts.push(h('div', { class: 'code-box' },
      h('p', { class: 'local-note', id: 'local-note', tabindex: '-1' }, honest),
      h('div', { class: 'row' }, h('a', {
        class: 'primary',
        href: sessionSaved ? nextUrlOf(r, hnd.localToken) : nextUrlOf(r),
        onclick: sessionSaved ? markUsed : null,
      }, sessionSaved ? COPY.localOpen : r.primary === 'marketing' ? COPY.localOpenMarketingFallback : PATHS[r.primary].cta.label)),
      withdrawBtn));
  } else {
    parts.push(...consentRow(r, hp, statusLine, COPY.issue));
  }
  parts.push(statusLine);
  return h('section', { class: 'handoff', id: 'handoff', 'aria-labelledby': 'handoff-title' }, parts);
}

function renderResult(fresh, focusId = null) {
  const r = recommendLadder(state.pick);
  if (!r) { state = { ...state, screen: 'pick', step: Math.min(firstOpenStep(state.pick), QUESTIONS.length - 1) }; save(); renderPick(); return; }
  const d = buildDeliverable(r);
  const hp = buildHandoffPayload(r);
  const p = PATHS[r.primary];
  const hnd = state.handoff;
  const localReady = hnd?.mode === 'local-fallback' && !hnd.cleared && !hnd.used ? sessionRecord(hnd, hp) : false;
  app.className = `screen-result path-${r.primary}`;
  document.title = COPY.title;
  show(
    top(),
    h('section', { class: 'hero', 'aria-labelledby': 'result-title' },
      h('p', { class: 'badge' }, r.badge),
      h('h1', { id: 'result-title', tabindex: '-1' }, r.title),
      h('p', { class: 'desc' }, r.desc),
      h('div', { class: 'row' },
        heroCta(r, p, localReady),
        r.sub ? h('a', { class: 'sub-link', href: r.sub.href }, r.sub.label) : null),
      h('dl', { class: 'why' },
        h('div', {}, h('dt', {}, COPY.whyPrefix), h('dd', {}, r.reason)),
        h('div', {}, h('dt', {}, `${COPY.secondPrefix}${COPY.secondSep}${r.secondLabel}`), h('dd', {}, r.secondReason)))),
    ladderSection(r),
    deliverableSection(r, d),
    handoffSection(r, hp, localReady),
    h('div', { class: 'foot' }, h('button', { type: 'button', class: 'text-btn', onclick: restart }, COPY.restart)),
  );
  if (fresh) focusTitle('result-title');
  else if (focusId) document.getElementById(focusId)?.focus({ preventScroll: false });
}

function paint() {
  if (state.screen === 'result' && isComplete(state.pick)) renderResult(false);
  else renderPick();
}

function start() {
  store = makeStore(safeStorage('localStorage'), STORE_KEY, sessionStore);
  state = store.load();
  paint();
  flushOrphans();
  // 연결이 돌아오면 철회 대기 목록을 다시 거둔다
  window.addEventListener('online', () => { flushOrphans(); });
  // 견적 화면에서 뒤로 돌아왔을 때(페이지 보관): 저장된 상태(사용 표시 등)로 다시 그린다
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted || busy) return;
    state = store.load();
    paint();
  });
}

start();
