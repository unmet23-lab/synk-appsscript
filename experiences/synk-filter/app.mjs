// SYNK Filter 1단계 웹 화면 (WaveC v0.6 5절)
// - 문구는 core/copy.mjs의 FILTER_COPY만 쓴다. 외부에서 온 글(제목, 출처, 목표)은 textContent로만 그린다(innerHTML 없음).
// - 외부 호출은 core/egress.mjs 한 곳으로만 나간다. 저장은 기본 순수 메모리(core/storage.mjs).
// - 소리 없음: 3분 브리핑은 텍스트 대본만 보인다.

import { FILTER_COPY, fill, reasonLine, errorLine, DRAWER_ORDER } from './core/copy.mjs';
import { splitInput, normalizeGoals, applyMetaResult } from './core/intake.mjs';
import { runFilter, seenEntriesOf, storableDecisions } from './core/pipeline.mjs';
import { CAP, markUseful, discardCard, rescue, rebuildState } from './core/cap3-selector.mjs';
import { buildCard, buildScript } from './core/brief-script.mjs';
import { createStorage, createReporter, profileOf, withProfile } from './core/storage.mjs';
import { createEgress, EGRESS } from './core/egress.mjs';
import { handoffToThink, copyTodo, removeFilterItems, cleanupExpired, ENABLE_THINK_HANDOFF } from './core/handoff.mjs';
import { dayKeyOf } from './core/budget.mjs';

const C = FILTER_COPY;
// FILTER_COPY 밖의 짧은 보조 이름표(닫힌 목록, 정적 시험이 지킨다)
const L = Object.freeze({
  goal: '목표',
  kw: '열쇠말',
  ex: '빼 달라는 낱말',
  kwHint: '포함할 열쇠말(쉼표 구분)',
  exHint: '뺄 낱말(쉼표 구분)',
  sensitive: '민감한 목표',
  third: '다른 사람의 글',
  cancel: '취소',
  pickGoal: '이 목표 선택',
  copied: '할 일 문장을 복사했습니다.',
  copyFail: '복사하지 못했습니다. 다시 눌러 주세요.',
  unit: '건',
});
const TEST = globalThis.__SYNK_FILTER_TEST__ || null;
const now = () => Date.now();
const locks = globalThis.navigator?.locks && typeof globalThis.navigator.locks.request === 'function' ? globalThis.navigator.locks : null;
const ls = (() => { try { return globalThis.localStorage || null; } catch { return null; } })();

// ── 상태 ──
const storage = createStorage({ localStorage: ls, locks, win: globalThis, now, onWipeHandoff: (subjectId) => removeFilterItems({ storage: ls, locks, subjectId }) });
const opened = storage.open();
const egress = createEgress({ fetchImpl: TEST?.fetchImpl, getGeneration: () => storage.generation(), now });
let metricsOn = false;
const reporter = createReporter({ enabled: () => metricsOn, send: (events) => egress.sendMetrics(events) });

const S = {
  goals: [],
  lastGoalVersions: null,
  items: [],
  profile: profileOf(storage.load()),
  seen: [],
  state: null,
  cards: [],
  script: null,
  reading: 0, // 읽는 중인 링크 수(S.items의 pending 수)
  readTotal: 0, // 지금 읽기 묶음의 전체 링크 수(진행 막대의 분모)
  inputError: '', // 마지막 넣기에서 보인 안내(읽기가 끝나면 상태 줄에 되돌린다)
  drawerOpen: false,
  briefOpen: false,
  groupShown: {},
  status: '',
  lockedNotice: opened.code === 'STORAGE_LOCKED',
  wipeGen: 0, // 기록 모두 지우기 세대(다르면 늦게 온 결과를 되살리거나 저장하지 않는다)
};

// ── DOM 도우미 (textContent 전용) ──
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
/** 숫자만 Inter Tight로 감싼 글 조각 */
function numText(str) {
  const frag = document.createDocumentFragment();
  for (const part of String(str).split(/(\d+)/)) if (part) frag.append(/^\d+$/.test(part) ? h('span', { class: 'num', text: part }) : document.createTextNode(part));
  return frag;
}

const app = document.getElementById('app');
const refs = {};

// ── 머리와 입력 띠 ──
function buildShell() {
  const top = h('header', { class: 'top dk' }, h('div', { class: 'wrap' },
    h('p', { class: 'logo', 'aria-label': 'SYNK Filter' }, h('b', { text: 'SYNK' }), h('span', { text: 'Filter' })),
    h('div', { class: 'top-actions' },
      refs.editGoals = h('button', { class: 'tbtn', type: 'button', 'data-act': 'edit-goals', text: C.buttons.editGoals, onclick: () => refs.goalInputs[0]?.text.focus() }),
      h('button', { class: 'tbtn', type: 'button', 'data-act': 'wipe-top', text: C.buttons.wipeAll, onclick: wipeAll }))));

  refs.goalInputs = [];
  const goalRows = [0, 1, 2].map((i) => {
    const text = h('input', { type: 'text', maxlength: '40', placeholder: C.goalExamples[i], 'aria-label': `${C.goalTitle} ${String(i + 1).padStart(2, '0')}`, 'data-goal': String(i) });
    const kw = h('input', { type: 'text', class: 'small', maxlength: '180', placeholder: L.kwHint, 'aria-label': `${L.goal} ${i + 1} ${L.kw}`, 'data-goal-kw': String(i) });
    const ex = h('input', { type: 'text', class: 'small', maxlength: '180', placeholder: L.exHint, 'aria-label': `${L.goal} ${i + 1} ${L.ex}`, 'data-goal-ex': String(i) });
    const sens = h('input', { type: 'checkbox', autocomplete: 'off', 'data-goal-sensitive': String(i) });
    const third = h('input', { type: 'checkbox', autocomplete: 'off', 'data-goal-third': String(i) });
    refs.goalInputs.push({ text, kw, ex, sens, third });
    return h('div', { class: 'goal-row' },
      h('span', { class: 'goal-no num', text: String(i + 1).padStart(2, '0') }),
      h('div', { class: 'goal-fields' }, text,
        h('label', { class: 'field' }, h('span', { class: 'field-hint', 'aria-hidden': 'true', text: L.kw }), kw),
        h('label', { class: 'field' }, h('span', { class: 'field-hint', 'aria-hidden': 'true', text: L.ex }), ex),
        h('div', { class: 'goal-flags' },
          h('label', { class: 'check' }, sens, h('span', { text: L.sensitive })),
          h('label', { class: 'check' }, third, h('span', { text: L.third })))));
  });

  refs.dropText = h('textarea', { placeholder: C.dropHint, 'aria-label': C.dropHint, 'data-drop': '' });
  refs.mine = h('input', { type: 'checkbox', autocomplete: 'off', 'data-mine': '' });
  refs.dropBtn = h('button', { class: 'btn-primary', type: 'button', text: C.buttons.drop, onclick: onDrop });
  refs.progress = h('i');
  refs.status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' });

  const input = h('section', { class: 'input-band dk', 'aria-label': C.heroTitle }, h('div', { class: 'wrap' },
    h('div', { class: 'hero' }, h('h1', { text: C.heroTitle }), h('p', { text: C.heroSub })),
    h('div', { class: 'goals' }, h('h2', { text: C.goalTitle }), goalRows),
    h('div', { class: 'drop' }, refs.dropText,
      h('div', { class: 'progress', 'aria-hidden': 'true' }, refs.progress),
      h('div', { class: 'drop-foot' }, h('label', { class: 'check' }, refs.mine, h('span', { text: C.settings.mine })), refs.dropBtn)),
    refs.status));

  refs.result = h('section', { class: 'result-band wh', 'data-result': '' });
  refs.persist = h('input', { type: 'checkbox', autocomplete: 'off', 'data-persist': '', onchange: onPersistToggle });
  refs.metrics = h('input', { type: 'checkbox', autocomplete: 'off', 'data-metrics': '', onchange: () => { metricsOn = refs.metrics.checked; } });
  const foot = h('footer', { class: 'foot wh' }, h('div', { class: 'wrap' },
    h('p', { text: C.notices.record }),
    h('p', { text: C.notices.linkWeb }),
    h('div', { class: 'foot-row' },
      h('label', { class: 'check' }, refs.persist, h('span', { text: C.settings.persistLocal })),
      h('label', { class: 'check' }, refs.metrics, h('span', { text: C.settings.metrics })),
      h('button', { class: 'tbtn soft', type: 'button', 'data-act': 'wipe-foot', text: C.buttons.wipeAll, onclick: wipeAll }))));

  refs.dialog = h('dialog', { class: 'choose', 'aria-labelledby': 'choose-title', onclick: onDialogClick });
  refs.toast = h('p', { class: 'toast', role: 'status', 'aria-live': 'polite', 'data-toast': '' });
  app.append(top, h('main', {}, input, refs.result), foot, refs.dialog, refs.toast);
  for (const el of [...refs.goalInputs.flatMap((g) => [g.text, g.kw, g.ex]), refs.dropText]) el.setAttribute('autocomplete', 'off'); // 브라우저가 지운 글을 되살리지 않게
  if (opened.persistLocal) refs.persist.checked = true;
}

// 잠금(다른 탭이 쓰는 중) 동안에는 잠금 안내만 보인다.
function setStatus(text) { S.status = S.lockedNotice ? errorLine('STORAGE_LOCKED') : (text || ''); refs.status.textContent = S.status; }
function setProgress(done, total) { refs.progress.style.width = total ? `${Math.round((done / total) * 100)}%` : '0'; }
/** 상태 줄과 진행 막대를 지금 읽는 중인 링크 수에 맞춘다. 읽는 사이 메모를 더 넣어도 끊기거나 굳지 않는다. */
function syncReading() {
  S.reading = S.items.filter((it) => it.fetchState === 'pending').length;
  if (S.reading) {
    S.readTotal = Math.max(S.readTotal, S.reading);
    setStatus(fill(C.reading, { n: S.reading }));
    setProgress(S.readTotal - S.reading, S.readTotal);
  } else {
    S.readTotal = 0;
    setStatus(S.inputError);
    setProgress(0, 0);
  }
}
/** 모아 둔 지표를 보낸다(설정을 켰을 때만). 실패하면 다음 때 다시 보낸다. */
function flushMetrics() { if (metricsOn) reporter.flush().catch(() => null); }
let toastTimer = null;
function showToast(text) {
  refs.toast.textContent = text || '';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = text ? setTimeout(() => { refs.toast.textContent = ''; toastTimer = null; }, 5000) : null;
}
/** 잠금이면 입력, 던져 넣기, 목표 고치기, 카드 피드백, 기록 남기기를 모두 막는다. 기록 모두 지우기만 남는다. */
function applyLock() {
  const off = S.lockedNotice;
  for (const g of refs.goalInputs) for (const el of Object.values(g)) el.disabled = off;
  refs.dropText.disabled = off; refs.mine.disabled = off; refs.dropBtn.disabled = off; refs.persist.disabled = off; refs.editGoals.disabled = off;
  if (off) setStatus('');
}

// ── 목표 ──
function readGoals() {
  const raw = refs.goalInputs.map((g) => ({ text: g.text.value, keywords: g.kw.value, excludeTerms: g.ex.value, sensitive: g.sens.checked, thirdParty: g.third.checked }));
  return normalizeGoals(raw, { now: now(), prev: S.goals });
}
function writeGoals(goals) {
  goals.forEach((g, i) => {
    const r = refs.goalInputs[i];
    if (!r) return;
    r.text.value = g.text; r.kw.value = (g.keywords || []).join(', '); r.ex.value = (g.excludeTerms || []).join(', ');
    r.sens.checked = g.sensitivity !== 'daily_taste'; r.third.checked = g.thirdParty === true;
  });
}

// ── 이전 결정에서 항목 되살리기(새로고침 뒤 재거르기용, 본문 없음) ──
function itemFromDecision(d) {
  return {
    itemId: d.itemId, dayKey: d.dayKey, enteredAt: d.enteredAt, kind: d.itemKind || 'url', url: d.url, displayUrl: d.displayUrl, fetchUrl: null, dedupeKey: null, canonicalUrl: null,
    sourceKey: d.sourceKey, siteName: d.siteName, title: d.title, publishedAt: d.publishedAt, urlVerdict: d.urlVerdict, sensitivity: d.sensitivity, thirdParty: d.thirdParty,
    fetchState: d.decision === 'blocked' ? 'blocked' : d.decision === 'unreadable' ? 'unreadable' : (d.fetchState === 'meta_only' ? 'meta_only' : 'ok'),
    reasonCode: d.reasonCode, scoreTerms: d.scoreTerms, cardPreview: d.cardPreview, lede: '',
  };
}

// ── 거르기 ──
const idOf = (x) => (typeof x === 'string' ? x : x?.itemId);

async function onDrop() {
  if (S.lockedNotice) { setStatus(''); return; }
  const g = readGoals();
  if (g.error) { setStatus(errorLine(g.error)); return; }
  S.goals = g.goals;
  const raw = refs.dropText.value;
  const today = dayKeyOf(now());
  const split = splitInput(raw, { mine: refs.mine.checked, now: now(), todayCount: S.items.filter((it) => it.dayKey === today).length });
  S.inputError = split.errors.length ? errorLine(split.errors[0]) : '';
  if (!split.items.length) {
    syncReading();
    if (S.inputError) setStatus(S.inputError);
    // 새 자료가 없어도 고친 목표로 다시 거르고 목표를 남긴다.
    if (S.items.length) await filterNow();
    else { renderResult(); await persist(); }
    return;
  }
  const gen = S.wipeGen;
  const alive = () => gen === S.wipeGen;
  refs.dropText.value = '';
  S.items.push(...split.items);
  const pend = split.items.filter((it) => it.fetchState === 'pending');
  if (S.reading) S.readTotal += pend.length; // 앞 묶음을 읽는 중이면 이어서 센다
  syncReading();
  refs.dropBtn.disabled = true;
  try {
    if (pend.length) {
      const ids = new Set(pend.map((it) => it.itemId));
      let running;
      try {
        running = Promise.resolve(egress.fetchMeta(pend, {
          onResult: (x, r) => {
            if (!alive()) return;
            const i = S.items.findIndex((it) => it.itemId === idOf(x));
            if (i >= 0 && r && typeof r === 'object') S.items[i] = applyMetaResult(S.items[i], r);
            syncReading();
          },
        }));
      } catch (e) { running = Promise.reject(e); }
      // 읽기가 실패했거나 결과를 버려(날짜가 바뀜 등) 남은 항목은 읽지 못한 글로 두고 거르기는 이어 간다.
      running = running.catch(() => null).then(() => {
        if (!alive()) return;
        S.items = S.items.map((it) => (ids.has(it.itemId) && it.fetchState === 'pending' ? applyMetaResult(it, { fetchState: 'unreadable', reasonCode: 'fetch_failed' }) : it));
        syncReading();
      });
      const early = await Promise.race([running.then(() => 'done'), new Promise((r) => setTimeout(() => r('early'), EGRESS.EARLY_MS))]);
      if (early === 'early') running.then(() => (alive() ? filterNow() : null)).catch(() => null);
    }
  } catch {
    // 읽기 쪽에서 무엇이 터져도 아래에서 이미 들어온 항목을 거른다.
  } finally {
    if (alive()) refs.dropBtn.disabled = S.lockedNotice;
  }
  if (!alive()) return;
  await filterNow();
}

async function filterNow() {
  if (!S.goals.length) return;
  const gen = S.wipeGen;
  const versions = S.goals.map((g) => g.goalVersion).join(',');
  const goalsChanged = S.lastGoalVersions != null && S.lastGoalVersions !== versions;
  const prevDecisions = S.state ? S.state.decisions : {};
  const run = runFilter({ items: S.items, goals: S.goals, profile: S.profile, seen: priorSeen(), prevDecisions, now: now(), goalsChanged });
  if (gen !== S.wipeGen) return;
  if (run.error) { setStatus(errorLine(run.error)); return; }
  S.lastGoalVersions = versions;
  S.state = run.result;
  recordMains();
  refreshCards();
  renderResult();
  reporter.report('session_summary', { totalItems: S.items.length, keptCards: S.cards.length });
  flushMetrics();
  await persist();
}

function recordMains() {
  const day = dayKeyOf(now());
  const counts = {};
  for (const d of S.state.main) if (d.goalId) counts[d.goalId] = (counts[d.goalId] || 0) + 1;
  const log = (S.profile.mainLog || []).filter((r) => r.dayKey !== day);
  for (const [goalId, count] of Object.entries(counts)) log.push({ dayKey: day, goalId, count });
  S.profile = { ...S.profile, mainLog: log.slice(-60) };
}

function refreshCards() {
  const main = S.state.main.slice(0, CAP.MAIN_CAP);
  S.cards = main.map((d) => buildCard(d, { goals: S.goals }));
  S.script = S.cards.length ? buildScript({ cards: S.cards, N: S.state.stats.N, D: S.state.stats.D, dayKey: dayKeyOf(now()) }) : null;
}

async function persist() {
  if (S.lockedNotice) return;
  const gen = S.wipeGen;
  const day = dayKeyOf(now());
  const decisions = S.state ? storableDecisions(S.state) : null;
  const seenAdd = S.state ? seenEntriesOf(S.state, day) : [];
  const saved = await storage.save((b) => {
    if (gen !== S.wipeGen) return b;
    const seen = mergeSeen(b.seen, seenAdd);
    S.seen = seen;
    const days = decisions ? { ...b.days, [day]: { decisions } } : (b.days || {});
    return withProfile({ ...b, days, seen }, { ...S.profile, goals: S.goals });
  });
  // 다른 탭이 기록 남기기를 껐으면 이 탭의 표시도 맞춘다.
  if (saved?.code === 'STALE_META') refs.persist.checked = storage.isPersisting();
}
/** 오늘 들어간 고리는 빼고 전날까지의 고리만 거르기에 넘긴다. */
function priorSeen() {
  const today = dayKeyOf(now());
  return (S.seen || []).filter((x) => x && x.dayKey < today);
}
/** 본 소식 고리: 같은 제목 해시와 같은 날은 한 번만 둔다. 오늘 들어간 고리는 dedupe가 오늘 거르기에 쓰지 않는다(전날 것만 seen_before). */
function mergeSeen(prev, add) {
  const out = [];
  const keys = new Set();
  for (const x of [...(Array.isArray(prev) ? prev : []), ...add]) {
    if (!x || !x.hash) continue;
    const k = `${x.hash}|${x.dayKey}`;
    if (keys.has(k)) continue;
    keys.add(k); out.push(x);
  }
  return out;
}

// ── 카드 피드백 ──
function applyStateChange(r, reportCode) {
  if (!r || r.error) { showToast(errorLine(r?.error || 'VALUE')); return false; }
  S.state = rebuildState(r.state, r.state.decisions); S.profile = r.profile;
  refreshCards();
  if (reportCode) { reporter.report(reportCode, { n: 1 }); flushMetrics(); }
  return true;
}
async function onUseful(itemId) {
  if (S.lockedNotice || !S.state) return;
  if (applyStateChange(markUseful(S.state, itemId, { goals: S.goals, profile: S.profile, now: now() }), 'card_useful')) { renderResult(); await persist(); }
}
async function onDiscard(itemId) {
  if (S.lockedNotice || !S.state) return;
  if (applyStateChange(discardCard(S.state, itemId, { goals: S.goals, profile: S.profile, now: now() }), 'card_discard')) { showToast(C.afterDiscard); renderResult(); await persist(); }
}
async function onRescue(itemId, opts = {}) {
  if (S.lockedNotice || !S.state) return;
  const r = rescue(S.state, itemId, { goals: S.goals, profile: S.profile, seen: priorSeen(), now: now(), ...opts });
  if (r.error) { showToast(errorLine(r.error)); return; }
  if (r.needGoalChoice) {
    openChooser(C.rescueChoice.goal, S.goals.map((g) => ({ id: g.goalId, label: g.text, button: L.pickGoal })), (goalId) => onRescue(itemId, { ...opts, targetGoalId: goalId }));
    return;
  }
  if (r.needChoice) {
    const title = r.reason === 'source' ? C.rescueChoice.source : C.rescueChoice.full;
    const list = r.candidates.map((id) => ({ id, label: S.state.decisions[id]?.title || '', button: C.buttons.swapThis, preselect: id === r.preselect }));
    openChooser(title, list, (cardId) => onRescue(itemId, { ...opts, replaceCardId: cardId }));
    return;
  }
  if (applyStateChange(r, 'rescue')) { renderResult(); await persist(); }
}
/** noopener를 넘기면 브라우저가 null을 돌려주어 늘 막힘으로 보이므로, 연 뒤 opener를 끊는다. */
function openThink(u) {
  const w = globalThis.open(u, '_blank');
  if (w) { try { w.opener = null; } catch { /* 다른 출처 창은 무시 */ } }
  return w;
}
async function onThink(card) {
  const r = await handoffToThink({ card, subjectId: storage.meta.subjectId, persistLocal: storage.meta.persistLocal, enabled: ENABLE_THINK_HANDOFF, storage: ls, locks, getGeneration: () => storage.generation(), openWindow: openThink, clipboard: globalThis.navigator?.clipboard, now: now() }).catch(() => ({ ok: false, code: 'VALUE' }));
  if (!r || r.ok === false) { showToast(L.copyFail); return; }
  showToast(r?.notice || (r?.code ? errorLine(r.code) : ''));
}
async function onTodo(card) {
  const r = await copyTodo(card, globalThis.navigator?.clipboard).catch(() => ({ ok: false }));
  showToast(r && r.ok ? L.copied : L.copyFail);
}

// ── 고르기 창 ──
function openChooser(title, list, onPick) {
  const d = refs.dialog;
  d.replaceChildren(h('h2', { id: 'choose-title', text: title }), ...list.map((x, i) => h('div', { class: 'choice' },
    h('p', { id: `choose-item-${i}`, text: x.label }),
    h('button', { class: 'sq', type: 'button', 'data-choice': x.id, 'aria-describedby': `choose-item-${i}`, autofocus: x.preselect ? true : null, onclick: () => { d.close(); onPick(x.id); }, text: x.button }))),
  h('div', { class: 'choose-foot' }, h('button', { class: 'tbtn soft', type: 'button', 'data-act': 'choose-cancel', text: L.cancel, onclick: () => d.close() })));
  d.showModal();
  const pre = d.querySelector('[autofocus]');
  if (pre) pre.focus();
}
/** 창 바깥(배경)을 누르면 닫는다. 창 안쪽 여백을 누른 것은 닫지 않는다. */
function onDialogClick(e) {
  const d = refs.dialog;
  if (e.target !== d) return;
  const r = d.getBoundingClientRect();
  const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  if (!inside) d.close();
}

// ── 결과 그리기 ──
/** 다시 그리기 전 초점 자리를 기억했다가 같은 열쇠의 단추로 되돌린다. 사라졌으면 결과 머리로 옮긴다. */
function renderResult() {
  const root = refs.result;
  const active = globalThis.document?.activeElement;
  const hadFocus = !!(active && root.contains(active));
  const focusKey = hadFocus ? active.getAttribute('data-focus-key') : null;
  drawResult();
  if (!hadFocus || root.contains(globalThis.document.activeElement)) return;
  const back = focusKey ? [...root.querySelectorAll('[data-focus-key]')].find((el) => el.getAttribute('data-focus-key') === focusKey) : null;
  const target = back || root.querySelector('[data-head]');
  if (target) target.focus();
}

function drawResult() {
  const root = refs.result;
  const kids = [];
  if (!S.state || (!S.state.main.length && !Object.values(S.state.decisions).length)) { root.replaceChildren(); root.hidden = true; return; }
  root.hidden = false;
  const { N, D } = S.state.stats;
  const main = S.state.main.slice(0, CAP.MAIN_CAP);
  const K = main.length;
  // 남긴 글이 아직 없는데 링크를 읽는 중이면 빈 결과 문구를 띄우지 않고 상태 줄의 「읽는 중」만 둔다.
  if (K === 0 && (S.state.stats.pending > 0 || S.reading > 0)) { root.replaceChildren(); root.hidden = true; return; }
  const drawerTotal = ['over_cap', 'off_goal', 'duplicate', 'promo_lowq', 'user_discard'].reduce((n, g) => n + (S.state.drawer[g]?.length || 0), 0);
  const headKids = [];
  if (K > 0) {
    headKids.push(h('h2', { class: 'head-text', 'data-head': '', tabindex: '-1' },
      h('span', { class: 'lead' }, numText(fill(C.resultHeadLead, { N, D }))),
      h('span', { class: 'tail' }, numText(fill(C.resultHeadTail, { K })))));
  } else {
    headKids.push(h('h2', { class: 'head-text', 'data-head': '', tabindex: '-1' }, h('span', { class: 'tail', text: drawerTotal > 0 ? C.emptyWithDrawer : C.emptyNothing })));
  }
  const headRight = S.script ? h('button', { class: 'tbtn', type: 'button', 'data-act': 'brief', 'data-focus-key': 'brief', 'aria-expanded': String(S.briefOpen), text: C.buttons.viewBrief, onclick: () => { S.briefOpen = !S.briefOpen; if (S.briefOpen) { reporter.report('brief_open', { n: 1 }); flushMetrics(); } renderResult(); } }) : null;
  kids.push(h('div', { class: 'wrap' },
    h('div', { class: 'head' }, h('div', {}, ...headKids), headRight),
    K > 0 && K < CAP.MAIN_CAP ? h('p', { class: 'note', text: fill(C.fewResult, { K }) }) : null,
    S.briefOpen && S.script ? renderBrief() : null,
    h('ol', { class: 'cards' }, main.map((d, i) => renderCard(d, S.cards[i], i))),
    renderDrawer(D)));
  root.replaceChildren(...kids);
}

function renderBrief() {
  return h('div', { class: 'brief', 'data-brief': '' },
    ...S.script.segments.map((s) => h('p', { text: s.text })),
    h('p', { class: 'est', text: S.script.estimateLine }),
    h('p', { class: 'est', text: C.settings.refineLogin }));
}

function renderCard(d, card, i) {
  if (!card) return null;
  const hasUrl = !!card.sourceUrl;
  const lock = S.lockedNotice;
  const key = (act) => `${act}:${d.itemId}`;
  const link = hasUrl ? h('a', { href: card.sourceUrl, target: '_blank', rel: 'noopener noreferrer', text: `${card.siteName || card.sourceUrl} ↗` }) : null;
  return h('li', { class: 'card', 'data-card': d.itemId },
    h('div', { class: 'card-meta' }, h('span', { class: 'card-no', text: String(i + 1).padStart(2, '0') }), h('span', { class: 'card-kind', text: C.kinds[card.kind] || C.kinds.none })),
    h('div', { class: 'card-body' },
      h('h3', { text: card.title }),
      h('p', { class: 'why', text: card.why }),
      card.facts.length ? h('ul', { class: 'facts' }, card.facts.map((f) => h('li', { text: f }))) : h('p', { class: 'why', text: card.noFactsLine }),
      link ? h('p', { class: 'source' }, link) : null,
      card.urlVerdict === 'caution' ? h('p', { class: 'caution', text: C.notices.caution }) : null,
      h('p', { class: 'todo', text: card.action.line }),
      h('div', { class: 'card-actions' },
        h('button', { class: 'sq', type: 'button', 'data-act': 'think', 'data-focus-key': key('think'), text: C.buttons.toThink, onclick: () => onThink(card) }),
        h('button', { class: 'sq', type: 'button', 'data-act': 'todo', 'data-focus-key': key('todo'), text: C.buttons.copyTodo, onclick: () => onTodo(card) }),
        hasUrl ? h('a', { class: 'sq', href: card.sourceUrl, target: '_blank', rel: 'noopener noreferrer', 'data-act': 'open', 'data-focus-key': key('open'), text: C.buttons.openSource }) : null),
      h('div', { class: 'card-feedback' },
        h('button', { class: 'tbtn soft', type: 'button', 'data-act': 'useful', 'data-focus-key': key('useful'), disabled: lock, 'aria-pressed': String(d.userAction === 'useful'), text: C.buttons.useful, onclick: () => onUseful(d.itemId) }),
        h('button', { class: 'tbtn soft', type: 'button', 'data-act': 'discard', 'data-focus-key': key('discard'), disabled: lock, text: C.buttons.discard, onclick: () => onDiscard(d.itemId) }))));
}

function renderDrawer(D) {
  const dr = S.state.drawer;
  const total = DRAWER_ORDER.reduce((n, g) => n + (dr[g]?.length || 0), 0);
  if (!total) return null;
  const toggle = h('button', { class: 'drawer-toggle', type: 'button', 'aria-expanded': String(S.drawerOpen), 'data-act': 'drawer', 'data-focus-key': 'drawer', onclick: () => { S.drawerOpen = !S.drawerOpen; renderResult(); } },
    h('span', {}, `${C.buttons.openDrawer} `, h('span', { class: 'num', text: String(D) }), L.unit), h('span', { class: 'mark', 'aria-hidden': 'true', text: '+' }));
  const sum = h('p', { class: 'drawer-sum', text: fill(C.drawerSummary, { a: dr.duplicate.length, b: dr.promo_lowq.length, c: dr.off_goal.length }) });
  const body = S.drawerOpen ? h('div', { class: 'drawer-body', 'data-drawer': '' }, DRAWER_ORDER.filter((g) => dr[g]?.length).map((g) => renderGroup(g, dr[g]))) : null;
  return h('div', { class: 'drawer' }, toggle, sum, body);
}

function renderGroup(g, list) {
  const shown = S.groupShown[g] || 5;
  const rows = list.slice(0, shown).map((d) => renderRow(g, d));
  const more = list.length > shown ? h('button', { class: 'tbtn soft', type: 'button', 'data-act': 'more', 'data-focus-key': `more:${g}`, text: C.buttons.more, onclick: () => { S.groupShown[g] = shown + 5; renderResult(); } }) : null;
  return h('section', { class: 'group', 'data-group': g }, h('h4', {}, C.groups[g], h('span', { class: 'num', text: String(list.length) })), rows, more);
}

function renderRow(g, d) {
  // n이 빠진 옛 기록은 빈 숫자 대신 참인 아랫값을 쓴다(묶음은 두 건 이상, 본 소식은 하루 이상 전).
  const fallbackN = d.reasonCode === 'dup_title' ? 2 : d.reasonCode === 'seen_before' ? 1 : '';
  const values = { n: Number.isFinite(d.n) && d.n > 0 ? d.n : fallbackN };
  const reason = h('p', { class: 'row-reason', text: reasonLine(d.reasonCode, values) });
  if (g === 'blocked') {
    return h('div', { class: 'row', 'data-row': d.itemId }, h('div', { class: 'row-text' }, h('p', { class: 'row-url', text: d.displayUrl || d.url || '' }), reason));
  }
  const title = d.title || d.displayUrl || '';
  const canRescue = ['over_cap', 'off_goal', 'duplicate', 'promo_lowq', 'user_discard'].includes(g);
  return h('div', { class: 'row', 'data-row': d.itemId },
    h('div', { class: 'row-text' }, h('p', { class: 'row-title', text: title }), d.siteName ? h('p', { class: 'row-source', text: d.siteName }) : null, reason),
    canRescue ? h('button', { class: 'tbtn', type: 'button', 'data-act': 'rescue', 'data-focus-key': `rescue:${d.itemId}`, disabled: S.lockedNotice, text: C.buttons.rescue, onclick: () => onRescue(d.itemId) }) : null);
}

// ── 설정 ──
async function onPersistToggle() {
  if (S.lockedNotice) { refs.persist.checked = !!storage.meta.persistLocal; return; }
  if (refs.persist.checked) {
    // 아직 거르지 않은 목표도 켜는 순간 함께 남긴다.
    const g = readGoals();
    if (!g.error) S.goals = g.goals;
    const r = await storage.enablePersist();
    if (!r.ok) { refs.persist.checked = false; showToast(r.code === 'NO_LOCKS' ? C.settings.noLocks : errorLine(r.code)); return; }
    await persist();
  } else {
    const r = await storage.disablePersist();
    if (r && r.ok === false) { refs.persist.checked = true; showToast(errorLine(r.code)); }
  }
}

/** 화면과 화면 메모리를 처음 빈 상태로 되돌린다. 저장소의 메모리를 비운(또는 다시 연) 뒤에 부른다. 늦게 온 읽기 · 저장은 wipeGen이 달라 버려진다. */
function clearScreenToBlank() {
  S.wipeGen += 1;
  S.goals = []; S.items = []; S.state = null; S.cards = []; S.script = null; S.seen = []; S.reading = 0; S.readTotal = 0; S.inputError = '';
  S.profile = profileOf(storage.load()); S.briefOpen = false; S.drawerOpen = false; S.groupShown = {}; S.lastGoalVersions = null;
  for (const g of refs.goalInputs) { g.text.value = ''; g.kw.value = ''; g.ex.value = ''; g.sens.checked = false; g.third.checked = false; }
  refs.dropText.value = ''; refs.mine.checked = false;
  refs.persist.checked = storage.isPersisting();
  applyLock();
  syncReading();
  showToast('');
  if (refs.dialog.open) refs.dialog.close();
  refs.dialog.replaceChildren();
  renderResult();
}

async function wipeAll() {
  if (!globalThis.confirm(C.settings.wipeAsk)) return;
  // 진행 중인 읽기와 거르기의 늦은 결과가 지운 뒤에 되살아나지 않게 순번을 먼저 올린다.
  S.wipeGen += 1;
  await storage.wipeAll();
  if (storage.meta.persistLocal) await storage.disablePersist();
  S.lockedNotice = false;
  clearScreenToBlank();
}

// ── 화면을 떠날 때와 뒤로 가기로 돌아올 때 ──
// 기본 메모리 모드: 떠나는 순간 화면과 메모리를 모두 비워, 공용 PC에서 뒤로 가기(bfcache)로 앞 사람의 목표와 결과가 보이지 않게 한다.
// storage.mjs의 pagehide가 먼저 묶여 있어, 여기서 부르는 storage.load()는 이미 빈 번들이다.
function leaveNothing() {
  clearScreenToBlank();
  metricsOn = false; refs.metrics.checked = false;
}
globalThis.addEventListener('pagehide', () => {
  flushMetrics();
  if (!storage.isPersisting()) leaveNothing();
});
globalThis.addEventListener('pageshow', (e) => {
  if (!e.persisted) return;
  if (!storage.isPersisting()) { leaveNothing(); return; }
  // 기록 남기기 모드: 기기 사본을 다시 열어 최신 저장 상태(민감 목표 제외)만 그린다. 그사이 다른 탭이 껐으면 빈 화면이 된다.
  S.lockedNotice = storage.open().code === 'STORAGE_LOCKED';
  clearScreenToBlank();
  if (storage.isPersisting()) { restore(); renderResult(); }
});

// ── 시작 ──
function restore() {
  const b = storage.load();
  S.profile = profileOf(b);
  S.seen = b.seen || [];
  const goals = (b.profile?.goals || []);
  if (goals.length) { S.goals = goals; writeGoals(goals); }
  const day = dayKeyOf(now());
  const decisions = b.days?.[day]?.decisions;
  if (decisions && Object.keys(decisions).length) {
    S.items = Object.values(decisions).map(itemFromDecision);
    S.state = rebuildState({}, decisions);
    S.lastGoalVersions = goals.map((g) => g.goalVersion).join(',');
    refreshCards();
  }
}

buildShell();
restore();
applyLock();
renderResult();
if (ls && locks && storage.meta.persistLocal) cleanupExpired({ storage: ls, locks, now: now() }).catch(() => null);
