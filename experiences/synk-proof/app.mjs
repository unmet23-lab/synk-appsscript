// SYNK Proof 화면
// - 사용자 데이터는 모두 textContent로만 그린다(HTML 문자열 주입 없음).
// - 초안 본문은 메모리에만 있다. 저장소에는 최근 고른 독자 하나만 남는다(core/storage.mjs).
// - 개인정보 가림은 외부 전송과 검색어에 항상 적용된다. 화면 토글은 보기 전환일 뿐 해제 설정이 아니다.

import {
  COPY, MICROCOPY, PERSONAS, SAMPLE_DRAFT, MAX_DRAFT_CHARS,
  runLocalCheck, runExternalPass, composeFinal, previewMask, mask,
  buildSearchQuery, isSafeHttpUrl, SOURCE_LABEL, ENGINE_ERROR,
  createProofStorage, createDraftMemory, normalizeDraft,
} from './core/index.mjs';

/* 어댑터 자체가 실패한 롤백(연결 오류, 잘못된 응답)은 「사실 변경 감지」가 아니므로 복구 배지에 세지 않는다 */
const ADAPTER_CODES = new Set([ENGINE_ERROR.ADAPTER_FAILED, ENGINE_ERROR.ADAPTER_INVALID]);

const storage = createProofStorage();
const draft = createDraftMemory();

const state = {
  persona: storage.loadPersona(),
  result: null, // runLocalCheck 결과(메모리 전용)
  // { [sid]: { d:'apply'|'keep', text } } 적용을 누른 순간의 제안 글을 그대로 고정한다(늦게 온 외부 제안이 덮어쓰지 않는다)
  decisions: Object.create(null),
  external: Object.create(null), // { [sid]: { revised, status, code } } 2차 결과(바뀐 문장)
  externalRolled: Object.create(null), // { [sid]: { code } } 2차에서 사실 변경 감지로 원문 복구된 문장
  showMasked: false,
  stale: false,
  adapter: null,
  runId: 0, // 점검마다 늘어난다. 늦게 끝난 외부 교정 응답은 runId가 다르면 버린다
  notice: '', // 상태 줄 안내(빈 초안, 길이 초과)
  previousDraft: null, // 샘플로 바꾸기 전 내 초안과 점검 상태(메모리 1회 보관, 저장소에 쓰지 않는다)
};

// ───────── DOM 도우미(텍스트만) ─────────
function h(tag, props = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = String(v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'hidden') el.hidden = Boolean(v);
    else if (k === 'disabled') el.disabled = Boolean(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }
/* 확정 제목을 첫 쉼표에서 가는 줄과 굵은 줄로 나눈다. 두 줄 사이 공백 한 칸을 남겨 textContent가 원문과 같다 */
function titleLines(text) {
  const cut = text.indexOf(', ');
  if (cut < 0) return [h('span', { class: 'l2', text })];
  return [h('span', { class: 'l1', text: text.slice(0, cut + 1) }), ' ', h('span', { class: 'l2', text: text.slice(cut + 2) })];
}
function badge(text, tone, extra) {
  return h('span', { class: 'badge', dataset: tone ? { tone } : undefined }, [text, extra ? h('span', { class: 'num', text: extra }) : null]);
}

// ───────── 뼈대 ─────────
const el = {};
function build(root) {
  el.draft = h('textarea', {
    class: 'draft', id: 'draft', placeholder: COPY.empty, 'aria-label': MICROCOPY.draftLabel,
    spellcheck: 'false', autocomplete: 'off',
    oninput: onDraftInput,
  });
  el.masked = h('pre', { class: 'masked-view', id: 'maskedView', hidden: true, 'aria-label': MICROCOPY.maskedLabel, tabindex: '0' });
  el.counter = h('div', { class: 'counter', 'aria-hidden': 'true', text: '0' });
  el.chips = h('div', { class: 'chips', role: 'group', 'aria-label': MICROCOPY.personaGroup },
    PERSONAS.map((p) => h('button', { type: 'button', class: 'chip', dataset: { persona: p.id }, 'aria-pressed': String(p.id === state.persona), text: p.label, onclick: () => selectPersona(p.id) })));
  el.start = h('button', { type: 'button', class: 'btn btn-primary', id: 'startBtn', text: COPY.buttons.start, onclick: onStart });
  el.sample = h('button', { type: 'button', class: 'btn', id: 'sampleBtn', text: COPY.buttons.sample, onclick: onSample });
  el.clearBtn = h('button', { type: 'button', class: 'btn btn-text', id: 'clearBtn', text: COPY.buttons.clear, onclick: onClear });
  el.piiBadge = badge(COPY.badges.piiActive, 'info');
  el.piiBadge.id = 'piiBadge';
  el.maskToggle = h('button', { type: 'button', class: 'btn btn-sm', id: 'maskToggle', 'aria-controls': 'maskedView', text: COPY.maskToggle.preview, onclick: onToggleMask });
  el.adapterNotice = h('p', { class: 'notice', id: 'adapterNotice', hidden: true, text: COPY.adapterNotice });

  const editor = h('section', { class: 'pane editor', 'aria-label': MICROCOPY.draftLabel }, [
    h('span', { class: 'label', id: 'personaLabel', text: MICROCOPY.personaGroup }),
    el.chips,
    h('label', { class: 'label', for: 'draft', text: MICROCOPY.draftLabel }),
    h('div', { class: 'editor-box' }, [el.draft, el.masked, el.counter]),
    h('div', { class: 'actions' }, [el.start, el.sample, el.clearBtn]),
    h('div', { class: 'pii-row' }, [el.piiBadge, el.maskToggle]),
    el.adapterNotice,
  ]);

  el.summary = h('div', { class: 'summary', id: 'summary' });
  el.applyAll = h('button', { type: 'button', class: 'btn btn-sm', id: 'applyAllBtn', text: COPY.buttons.applyAll, disabled: true, onclick: onApplyAll });
  el.copyBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'copyBtn', text: COPY.buttons.copyFinal, disabled: true, onclick: onCopy });
  el.statusLine = h('p', { class: 'status-line', id: 'statusLine', role: 'status', 'aria-live': 'polite' });
  el.restoreBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'restoreBtn', hidden: true, text: MICROCOPY.restoreDraft, onclick: onRestoreDraft });
  el.statusRow = h('div', { class: 'status-row' }, [el.statusLine, el.restoreBtn]);
  el.placeholder = h('div', { class: 'placeholder', 'aria-hidden': 'true' }, [h('span'), h('span'), h('span'), h('span'), h('span')]);
  el.cards = h('ol', { class: 'cards', id: 'cards' });
  el.finalText = h('pre', { class: 'final-text', id: 'finalText', tabindex: '0' });
  el.final = h('div', { class: 'final', hidden: true }, [h('span', { class: 'field-label final-label', text: MICROCOPY.finalLabel }), el.finalText]);

  const results = h('section', { class: 'pane results', 'aria-labelledby': 'resultsTitle' }, [
    h('div', { class: 'results-head' }, [
      h('h2', { class: 'results-title', id: 'resultsTitle', text: MICROCOPY.resultsLabel }),
      h('div', { class: 'results-actions' }, [el.applyAll, el.copyBtn]),
    ]),
    el.summary,
    el.statusRow,
    el.placeholder,
    el.cards,
    el.final,
  ]);

  el.toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
  // 위: 순흑 밴드(머리 + 선언문), 가운데: 순백과 오프화이트 2단 작업 무대, 아래: 순흑 꼬리(초대형 synk 워드마크)
  const app = h('div', { class: 'proof-app' }, [
    h('div', { class: 'hero-band' }, [
      h('header', { class: 'topbar' }, [
        h('div', { class: 'brand' }, [
          h('img', { class: 'brand-logo', src: './assets/brand/synk-master-white.svg', alt: 'SYNK', height: '24' }),
          h('span', { class: 'brand-rule', 'aria-hidden': 'true' }),
          h('span', { class: 'brand-sub', text: 'Proof' }),
        ]),
        h('p', { class: 'privacy', id: 'privacyNotice', text: COPY.privacy }),
      ]),
      h('section', { class: 'hero-copy', 'aria-labelledby': 'heroTitle' }, [
        h('span', { class: 'kick', 'aria-hidden': 'true', text: 'SYNK SHIFT / PROOF' }),
        h('h1', { class: 'hero-title', id: 'heroTitle' }, titleLines(COPY.title)),
        h('p', { class: 'hero-sub', text: COPY.subtitle }),
      ]),
    ]),
    h('main', { class: 'grid' }, [editor, results]),
    h('footer', { class: 'foot' }, [
      h('div', { class: 'foot-row' }, [
        h('strong', { class: 'foot-name', text: 'SYNK SHIFT / SYNK Proof' }),
        h('p', { class: 'foot-note', text: '© 2026 SYNK' }),
      ]),
      h('div', { class: 'word', 'aria-hidden': 'true', text: 'synk' }),
    ]),
    el.toast,
  ]);
  clear(root);
  root.append(app);
}

// ───────── 동작 ─────────
function setDraft(text) {
  const t = normalizeDraft(text);
  draft.set(t);
  if (el.draft.value !== t) el.draft.value = t;
  el.counter.textContent = `${t.length.toLocaleString('ko-KR')} / ${MAX_DRAFT_CHARS.toLocaleString('ko-KR')}`;
  if (state.showMasked) el.masked.textContent = previewMask(t);
  updatePiiBadge();
}

function updatePiiBadge() {
  const n = draft.get() ? mask(draft.get()).order.length : 0;
  const num = el.piiBadge.querySelector('.num');
  if (n > 0) {
    if (num) num.textContent = String(n);
    else el.piiBadge.append(h('span', { class: 'num', text: String(n) }));
  } else if (num) num.remove();
}

function onDraftInput() {
  // 직접 고치면 샘플 전 초안 보관본은 바로 버린다
  state.previousDraft = null;
  // 강제 maxlength 대신 원래 길이를 본다: 2만 자를 넘긴 붙여넣기, 입력은 잘라 담고 상태 줄에 잘렸다고 알린다
  const over = el.draft.value.length > MAX_DRAFT_CHARS;
  const value = el.draft.value;
  state.notice = over ? MICROCOPY.tooLong : '';
  if (over) {
    // 넘친 만큼은 방금 넣은 글(커서 바로 앞)에서 덜어 낸다. 가운데에 넣어도 기존 글 꼬리가 지워지지 않고 커서가 끝으로 튀지 않는다
    const caret = el.draft.selectionEnd ?? value.length;
    const after = normalizeDraft(value.slice(caret));
    let before = normalizeDraft(value.slice(0, caret));
    before = before.slice(0, Math.max(0, MAX_DRAFT_CHARS - after.length));
    setDraft(before + after);
    el.draft.setSelectionRange(before.length, before.length);
  } else {
    setDraft(value);
  }
  if (state.result && !state.stale) {
    state.stale = true;
    state.runId++; // 진행 중인 외부 교정 응답은 버린다
  }
  render({ animate: false });
}

function selectPersona(id) {
  state.persona = id;
  storage.savePersona(id);
  for (const b of el.chips.querySelectorAll('.chip')) b.setAttribute('aria-pressed', String(b.dataset.persona === id));
  if (state.result && !state.stale) {
    state.result = runLocalCheck(draft.get(), { persona: id });
    render({ animate: false });
  }
}

function resetResult() {
  state.result = null;
  state.decisions = Object.create(null);
  state.external = Object.create(null);
  state.externalRolled = Object.create(null);
  state.stale = false;
}

async function onStart() {
  const text = draft.get();
  const r = runLocalCheck(text, { persona: state.persona });
  const myRunId = ++state.runId;
  resetResult();
  state.result = r.ok ? r : null;
  state.notice = '';
  if (!r.ok) {
    // 가림 보기 중이면 원문 입력창으로 돌아가 이유를 알린다
    if (state.showMasked) onToggleMask();
    state.notice = r.code === ENGINE_ERROR.TOO_LONG ? MICROCOPY.tooLong : MICROCOPY.emptyDraft;
    render();
    el.draft.focus();
    return;
  }
  render();
  if (state.adapter) {
    const pass = await runExternalPass(r.segments, state.adapter);
    // 그사이 다시 점검했거나 초안이 바뀌었으면 늦게 온 응답은 버린다
    if (myRunId !== state.runId || state.result !== r || state.stale) return;
    for (const x of pass.results) {
      if (x.status === 'changed') {
        // 이미 고른 카드(적용, 원문 유지)는 사용자 동의 없이 바꾸지 않는다
        if (!state.decisions[x.sid]) state.external[x.sid] = x;
      } else if (x.status === 'rolledback' && !ADAPTER_CODES.has(x.code)) {
        state.externalRolled[x.sid] = x;
      }
    }
    render({ animate: false });
  }
}

function onSample() {
  const current = draft.get();
  if (current.trim() && current !== SAMPLE_DRAFT) {
    // 내가 쓴 초안은 메모리에 한 번만 보관해 되돌릴 수 있게 한다(저장소에는 쓰지 않는다)
    state.previousDraft = {
      text: current,
      result: state.result,
      decisions: state.decisions,
      external: state.external,
      externalRolled: state.externalRolled,
      stale: state.stale,
    };
  }
  const keep = state.previousDraft;
  setDraft(SAMPLE_DRAFT);
  if (state.showMasked) onToggleMask();
  onStart();
  state.previousDraft = keep;
  render();
}

function onRestoreDraft() {
  const prev = state.previousDraft;
  if (!prev) return;
  state.previousDraft = null;
  state.runId++;
  setDraft(prev.text);
  state.result = prev.result;
  state.decisions = prev.decisions;
  state.external = prev.external;
  state.externalRolled = prev.externalRolled;
  state.stale = prev.stale;
  state.notice = '';
  render({ animate: false });
  el.draft.focus();
}

function onClear() {
  state.previousDraft = null;
  state.notice = '';
  state.runId++;
  draft.clear();
  el.draft.value = '';
  resetResult();
  setDraft('');
  if (state.showMasked) onToggleMask();
  render();
  el.draft.focus();
}

function onToggleMask() {
  state.showMasked = !state.showMasked;
  el.maskToggle.textContent = state.showMasked ? COPY.maskToggle.original : COPY.maskToggle.preview;
  el.draft.hidden = state.showMasked;
  el.masked.hidden = !state.showMasked;
  if (state.showMasked) el.masked.textContent = previewMask(draft.get());
}

/** 아직 고르지 않은 카드에 보일 제안(외부 제안이 왔으면 그것, 아니면 로컬 제안). null이면 제안 없음, 빈 글이면 문장 삭제 제안 */
function suggestionFor(sid) {
  if (state.external[sid]) return state.external[sid].revised;
  const f = state.result && state.result.findings.find((x) => x.sid === sid);
  return f && f.status === 'proposed' && typeof f.suggestion === 'string' ? f.suggestion : null;
}

function appliedMap() {
  const out = {};
  for (const [sid, d] of Object.entries(state.decisions)) {
    if (d && d.d === 'apply' && typeof d.text === 'string') out[sid] = d.text;
  }
  return out;
}

function decide(sid, d, action) {
  if (!state.result || state.stale) return;
  const text = d === 'apply' ? suggestionFor(sid) : null;
  if (d === 'apply' && text === null) return;
  state.decisions[sid] = { d, text };
  // 카드를 다시 그려도 움직임은 다시 재생하지 않고, 누른 버튼에 포커스를 돌려준다
  render({ animate: false, focus: { sid, action } });
}

function onApplyAll() {
  if (!state.result || state.stale) return;
  for (const seg of state.result.segments) {
    if (state.decisions[seg.sid]) continue;
    const text = suggestionFor(seg.sid);
    if (text !== null) state.decisions[seg.sid] = { d: 'apply', text };
  }
  render({ animate: false });
}

let toastTimer = 0;
function toast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('is-on'), 2200);
}

async function onCopy() {
  // 초안이 바뀐 뒤(재점검 전)에는 옛 마감본을 복사하지 않는다
  if (!state.result || state.stale) return;
  const text = composeFinal(state.result.segments, appliedMap());
  try {
    await navigator.clipboard.writeText(text);
    toast(MICROCOPY.copied);
  } catch {
    // 클립보드 권한이 없으면 마감본을 선택해 둔다
    const range = document.createRange();
    range.selectNodeContents(el.finalText);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    toast(MICROCOPY.copyFailed);
  }
}

function openSource(claim) {
  // 개인정보 9종을 지운 검색어만 내보낸다
  const q = buildSearchQuery(claim.text);
  const url = `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`;
  if (!q || !isSafeHttpUrl(url)) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}

// ───────── 그리기 ─────────
function statusText(r, hasCards) {
  // 길이 초과 안내는 재점검 안내보다 먼저 보인다(잘린 사실을 놓치지 않게)
  if (state.notice) return state.notice;
  if (state.stale) return MICROCOPY.stale;
  if (state.previousDraft) return MICROCOPY.sampleSwapped;
  if (r && !hasCards) return MICROCOPY.noFindings;
  return '';
}

function render({ animate = true, focus = null } = {}) {
  const r = state.result;
  clear(el.summary);
  clear(el.cards);
  el.placeholder.hidden = Boolean(r);
  // 재점검 전에는 옛 마감본을 숨기고 복사를 막는다
  el.final.hidden = !r || state.stale;
  el.applyAll.disabled = !r || state.stale || !r.segments.some((s) => !state.decisions[s.sid] && suggestionFor(s.sid) !== null);
  el.copyBtn.disabled = !r || state.stale;
  el.restoreBtn.hidden = !state.previousDraft;
  if (!r) {
    el.statusLine.textContent = statusText(null, false);
    el.finalText.textContent = '';
    return;
  }

  const extRolled = Object.keys(state.externalRolled);
  const rolled = new Set([...r.findings.filter((f) => f.status === 'rolledback').map((f) => f.sid), ...extRolled]).size;
  if (r.factLocked && !extRolled.length) el.summary.append(badge(COPY.badges.factLocked, 'ok'));
  if (rolled) el.summary.append(badge(COPY.badges.factRestored, 'warn', String(rolled)));
  if (r.findings.length) el.summary.append(badge(COPY.badges.slop, 'warn', String(r.findings.length)));
  if (r.readerStops.length) el.summary.append(badge(COPY.badges.readerStop, 'info', String(r.readerStops.length)));
  if (r.claims.length) el.summary.append(badge(SOURCE_LABEL.unverified, 'bad', String(r.claims.length)));

  const bySid = new Map();
  const slot = (sid) => { if (!bySid.has(sid)) bySid.set(sid, {}); return bySid.get(sid); };
  for (const f of r.findings) slot(f.sid).finding = f;
  for (const s of r.readerStops) slot(s.sid).stop = s;
  for (const c of r.claims) slot(c.sid).claim = c;
  for (const sid of Object.keys(state.external)) slot(sid).external = state.external[sid];
  for (const sid of extRolled) slot(sid).externalRolled = state.externalRolled[sid];

  const order = new Map(r.segments.map((s, i) => [s.sid, i + 1]));
  const ordered = r.segments.filter((s) => bySid.has(s.sid));
  el.statusLine.textContent = statusText(r, ordered.length > 0);
  ordered.forEach((seg, i) => el.cards.append(renderCard(seg, bySid.get(seg.sid), i, order.get(seg.sid), animate)));
  el.finalText.textContent = composeFinal(r.segments, appliedMap());
  if (focus) {
    const btn = el.cards.querySelector(`.card[data-sid="${focus.sid}"] button[data-action="${focus.action}"]`);
    if (btn) btn.focus();
  }
}

function renderCard(seg, info, i, position, animate) {
  const { finding, stop, claim, externalRolled } = info;
  const decided = state.decisions[seg.sid];
  const decision = decided ? decided.d : '';
  const suggestion = decided && decided.d === 'apply' ? decided.text : suggestionFor(seg.sid);
  const card = h('li', { class: animate ? 'card' : 'card is-settled', dataset: { sid: seg.sid, decision } });
  if (animate) card.style.animationDelay = `${Math.min(i, 8) * 40}ms`; // CSSOM 설정(CSP style-src 'self'에서 허용)

  const badges = h('div', { class: 'card-badges' });
  if (finding) badges.append(badge(COPY.badges.slop, 'warn'));
  if ((finding && finding.status === 'rolledback') || externalRolled) badges.append(badge(COPY.badges.factRestored, 'warn'));
  if (stop) badges.append(badge(COPY.badges.readerStop, 'info'));
  if (claim) {
    const tone = claim.status === 'verified' ? 'ok' : 'bad';
    badges.append(badge(SOURCE_LABEL[claim.status] || COPY.badges.unverified, tone));
  }
  badges.append(h('span', { class: 'card-sid', text: MICROCOPY.sentenceNo(position) }));
  card.append(badges);

  const applied = decision === 'apply' && suggestion !== null;
  card.append(h('span', { class: 'field-label', text: MICROCOPY.originalLabel }));
  card.append(h('p', { class: applied ? 'sentence is-old' : 'sentence', text: seg.text }));

  if (finding && finding.phrases.length) {
    card.append(h('ul', { class: 'phrases' }, finding.phrases.map((p) => h('li', { class: 'phrase', text: p }))));
  }
  if (stop) card.append(h('p', { class: 'reason', text: stop.reasonText }));

  if (suggestion !== null) {
    card.append(h('div', { class: 'suggestion' }, [
      h('span', { class: 'field-label', text: MICROCOPY.suggestionLabel }),
      suggestion === ''
        ? h('p', { class: 'sentence is-removal', text: MICROCOPY.removalSuggestion })
        : h('p', { class: 'sentence', text: suggestion }),
    ]));
  }

  const actions = h('div', { class: 'card-actions' });
  if (suggestion !== null && !state.stale) {
    actions.append(
      h('button', { type: 'button', class: 'btn btn-sm', dataset: { action: 'keep' }, 'aria-pressed': String(decision === 'keep'), text: COPY.buttons.keep, onclick: () => decide(seg.sid, 'keep', 'keep') }),
      h('button', { type: 'button', class: 'btn btn-sm', dataset: { action: 'apply' }, 'aria-pressed': String(decision === 'apply'), text: COPY.buttons.apply, onclick: () => decide(seg.sid, 'apply', 'apply') }),
    );
  }
  if (claim && !state.stale) {
    actions.append(h('button', { type: 'button', class: 'btn btn-sm', dataset: { action: 'source' }, text: COPY.buttons.checkSource, onclick: () => openSource(claim) }));
  }
  if (actions.childNodes.length) card.append(actions);
  if (decision) card.append(h('p', { class: 'decision-note', text: decision === 'apply' ? MICROCOPY.applied : MICROCOPY.kept }));
  return card;
}

/**
 * 선택형 외부 교정 어댑터 연결(1단계 기본값은 연결 없음).
 * 어댑터는 { segments:[{sid,text}] }(개인정보 패턴을 가린 본문)만 받는다.
 */
export function connectAdapter(fn) {
  state.adapter = typeof fn === 'function' ? fn : null;
  el.adapterNotice.hidden = !state.adapter;
}

// ───────── 시작 ─────────
build(document.getElementById('app'));
setDraft('');
render();
