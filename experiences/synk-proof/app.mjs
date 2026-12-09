// SYNK Proof 화면
// - 사용자 데이터는 모두 textContent로만 그린다(HTML 문자열 주입 없음).
// - 초안 본문은 메모리에만 있다. 저장소에는 최근 고른 독자 하나만 남는다(core/storage.mjs).
// - 개인정보 가림은 외부 전송과 검색어에 항상 적용된다. 화면 토글은 보기 전환일 뿐 해제 설정이 아니다.
// - 글 파일(.txt, .md)은 이 브라우저 안에서만 읽어 초안 메모리에 담는다. 리포트 카드 PNG도 이 브라우저 캔버스에서만 만든다.

import {
  COPY, MICROCOPY, PERSONAS, SAMPLE_DRAFT, MAX_DRAFT_CHARS,
  runLocalCheck, runExternalPass, composeFinal, previewMask, mask,
  buildSearchQuery, isSafeHttpUrl, SOURCE_LABEL, ENGINE_ERROR,
  createProofStorage, createDraftMemory, normalizeDraft,
  IMPORT_ACCEPT, IMPORT_ERROR, readImportFiles,
  COPY_FORMATS, DEFAULT_COPY_FORMAT, formatForCopy,
  REPORT_SIZE, REPORT_FONTS, buildReportSummary, paintReportCard,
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
  notice: '', // 상태 줄 안내(빈 초안, 길이 초과, 파일 불러오기 결과)
  previousDraft: null, // 샘플이나 파일로 바꾸기 전 내 초안과 점검 상태(메모리 1회 보관, 저장소에 쓰지 않는다)
  swapKind: 'sample', // previousDraft를 만든 동작(sample, file)
  loadedText: null, // 마지막으로 불러온 파일 글. 손대지 않은 채라면 내 초안으로 보관하지 않는다
  copyFormat: DEFAULT_COPY_FORMAT, // 마감본 복사 형식(text, markdown). 메모리에만 둔다
  importId: 0, // 파일을 잇달아 놓으면 늦게 끝난 앞 읽기는 버린다
  reportBusy: false,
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
  el.count = h('span', { class: 'count', text: '0' });
  el.counter = h('div', { class: 'counter', 'aria-hidden': 'true' }, [h('span', { class: 'drop-tip', text: MICROCOPY.dropHint }), el.count]);
  el.dropCover = h('div', { class: 'drop-cover', 'aria-hidden': 'true' }, [h('span', { text: MICROCOPY.dropHint })]);
  el.fileInput = h('input', { type: 'file', id: 'fileInput', accept: IMPORT_ACCEPT, hidden: true, tabindex: '-1', onchange: onFilePicked });
  el.fileBtn = h('button', { type: 'button', class: 'btn', id: 'fileBtn', 'aria-controls': 'draft', text: MICROCOPY.fileButton, onclick: () => el.fileInput.click() });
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
    h('div', { class: 'editor-box', id: 'editorBox' }, [el.draft, el.masked, el.counter, el.dropCover]),
    h('div', { class: 'actions' }, [el.start, el.sample, el.fileBtn, el.clearBtn]),
    el.fileInput,
    h('div', { class: 'pii-row' }, [el.piiBadge, el.maskToggle]),
    el.adapterNotice,
  ]);

  el.summary = h('div', { class: 'summary', id: 'summary' });
  el.applyAll = h('button', { type: 'button', class: 'btn btn-sm', id: 'applyAllBtn', text: COPY.buttons.applyAll, disabled: true, onclick: onApplyAll });
  el.copyBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'copyBtn', text: COPY.buttons.copyFinal, disabled: true, onclick: onCopy });
  el.reportBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'reportBtn', text: MICROCOPY.reportButton, disabled: true, onclick: onSaveReport });
  el.formatGroup = h('div', { class: 'format-toggle', id: 'formatToggle', role: 'group', 'aria-label': MICROCOPY.copyFormatGroup },
    COPY_FORMATS.map((f) => h('button', { type: 'button', class: 'fmt', dataset: { format: f }, 'aria-pressed': String(f === state.copyFormat), text: MICROCOPY.copyFormats[f], onclick: () => setCopyFormat(f) })));
  el.statusLine = h('p', { class: 'status-line', id: 'statusLine', role: 'status', 'aria-live': 'polite' });
  el.restoreBtn = h('button', { type: 'button', class: 'btn btn-sm', id: 'restoreBtn', hidden: true, text: MICROCOPY.restoreDraft, onclick: onRestoreDraft });
  el.statusRow = h('div', { class: 'status-row' }, [el.statusLine, el.restoreBtn]);
  el.placeholder = h('div', { class: 'placeholder', 'aria-hidden': 'true' }, [h('span'), h('span'), h('span'), h('span'), h('span')]);
  el.cards = h('ol', { class: 'cards', id: 'cards' });
  el.finalText = h('pre', { class: 'final-text', id: 'finalText', tabindex: '0' });
  el.final = h('div', { class: 'final', hidden: true }, [
    h('div', { class: 'final-head' }, [h('span', { class: 'field-label final-label', text: MICROCOPY.finalLabel }), el.formatGroup]),
    el.finalText,
  ]);

  const results = h('section', { class: 'pane results', 'aria-labelledby': 'resultsTitle' }, [
    h('div', { class: 'results-head' }, [
      h('h2', { class: 'results-title', id: 'resultsTitle', text: MICROCOPY.resultsLabel }),
      h('div', { class: 'results-actions' }, [el.applyAll, el.copyBtn, el.reportBtn]),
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
  el.count.textContent = `${t.length.toLocaleString('ko-KR')} / ${MAX_DRAFT_CHARS.toLocaleString('ko-KR')}`;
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

/* 지금 칸의 글이 내가 직접 쓰거나 고친 초안인지(샘플, 손대지 않은 불러온 파일, 빈 칸은 아니다) */
function isOwnDraft(current, incoming = null) {
  return Boolean(current.trim()) && current !== SAMPLE_DRAFT && current !== state.loadedText && current !== incoming;
}

function snapshotDraft(current) {
  return { text: current, result: state.result, decisions: state.decisions, external: state.external, externalRolled: state.externalRolled, stale: state.stale };
}

function onSample() {
  const current = draft.get();
  if (isOwnDraft(current)) {
    // 내가 쓴 초안은 메모리에 한 번만 보관해 되돌릴 수 있게 한다(저장소에는 쓰지 않는다)
    state.previousDraft = snapshotDraft(current);
  }
  const keep = state.previousDraft;
  state.importId++; // 읽는 중인 파일은 버린다
  setDraft(SAMPLE_DRAFT);
  if (state.showMasked) onToggleMask();
  onStart();
  state.previousDraft = keep;
  state.swapKind = 'sample';
  render();
}

// ───────── 글 파일 불러오기(.txt, .md) ─────────
function hasFiles(e) {
  const types = e.dataTransfer && e.dataTransfer.types;
  return Boolean(types && Array.prototype.includes.call(types, 'Files'));
}

function onFilePicked() {
  const files = el.fileInput.files;
  importFiles(files).finally(() => { el.fileInput.value = ''; });
}

async function importFiles(files) {
  const myId = ++state.importId;
  const res = await readImportFiles(files);
  if (myId !== state.importId) return;
  if (!res.ok) {
    state.notice = MICROCOPY.importErrors[res.code] || MICROCOPY.importErrors[IMPORT_ERROR.READ_FAILED];
    render({ animate: false });
    return;
  }
  const current = draft.get();
  // 내가 쓴 초안은 메모리에 한 번만 보관해 되돌릴 수 있게 한다(샘플과 같은 방식, 저장소에는 쓰지 않는다).
  // 샘플이나 손대지 않은 파일 글, 같은 파일을 다시 불러온 경우에는 이미 보관한 내 초안을 그대로 둔다
  if (isOwnDraft(current, normalizeDraft(res.text))) state.previousDraft = snapshotDraft(current);
  const keep = state.previousDraft;
  state.swapKind = 'file';
  state.runId++; // 진행 중인 외부 교정 응답은 버린다
  resetResult();
  if (state.showMasked) onToggleMask();
  setDraft(res.text);
  state.previousDraft = keep;
  state.loadedText = draft.get();
  if (res.markdown) setCopyFormat('markdown', { silent: true });
  state.notice = res.truncated ? MICROCOPY.tooLong : MICROCOPY.fileLoaded;
  render();
  el.draft.scrollTop = 0;
  el.draft.focus({ preventScroll: true });
  el.draft.setSelectionRange(0, 0);
}

// 파일을 끌어 오면 화면 어디에 놓아도 초안으로 받는다. 글자를 끄는 경우(파일 아님)는 건드리지 않는다.
// 창 밖으로 나가거나 놓으면 표시를 거둔다. 브라우저가 파일을 열어 화면을 떠나는 기본 동작은 막는다.
let dragDepth = 0;
function setDragging(on) {
  el.dropCover.parentElement.classList.toggle('is-drag', on);
}
window.addEventListener('dragenter', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth++;
  setDragging(true);
});
window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
window.addEventListener('dragleave', (e) => {
  if (!hasFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) setDragging(false);
});
window.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  setDragging(false);
  importFiles(e.dataTransfer.files);
});

// ───────── 복사 형식 ─────────
function setCopyFormat(format, { silent = false } = {}) {
  if (!COPY_FORMATS.includes(format)) return;
  state.copyFormat = format;
  for (const b of el.formatGroup.querySelectorAll('.fmt')) b.setAttribute('aria-pressed', String(b.dataset.format === format));
  if (!silent) render({ animate: false });
}

// ───────── 마감 리포트 카드(1080x1350 PNG) ─────────
let reportAssets = null;
function loadReportAssets() {
  if (!reportAssets) {
    const fonts = document.fonts
      ? Promise.all(REPORT_FONTS.map((f) => document.fonts.load(f, 'Proof 가0').catch(() => null)))
      : Promise.resolve();
    const logo = new Image();
    logo.src = './assets/brand/synk-master-white.svg';
    const logoReady = (logo.decode ? logo.decode() : Promise.resolve()).then(() => logo, () => null);
    const loading = Promise.all([fonts, logoReady]).then(([, img]) => ({ logo: img }));
    reportAssets = loading;
    // 로고를 못 풀었거나 실패하면 이번 카드는 로고 없이 그리고, 다음 저장 때 다시 불러온다
    const retry = () => { if (reportAssets === loading) reportAssets = null; };
    loading.then((a) => { if (!a.logo) retry(); }, retry);
  }
  return reportAssets;
}

function stamp(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function onSaveReport() {
  if (!state.result || state.stale || state.reportBusy) return;
  // 카드에는 숫자와 정해진 라벨만 들어간다(초안 문장, 마감본, 개인정보 원문은 넣지 않는다)
  const summary = buildReportSummary({
    result: state.result,
    decisions: state.decisions,
    external: state.external,
    externalRolled: state.externalRolled,
    persona: state.persona,
    date: new Date(),
  });
  if (!summary) return;
  state.reportBusy = true;
  render({ animate: false });
  try {
    const { logo } = await loadReportAssets();
    const canvas = document.createElement('canvas');
    canvas.width = REPORT_SIZE.width;
    canvas.height = REPORT_SIZE.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    paintReportCard(ctx, summary, { logo });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('no blob');
    downloadBlob(blob, `synk-proof-report-${stamp()}.png`);
    toast(MICROCOPY.reportSaved);
  } catch {
    toast(MICROCOPY.reportFailed);
  } finally {
    state.reportBusy = false;
    render({ animate: false, focus: { report: true } });
  }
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
  state.loadedText = null;
  state.notice = '';
  state.runId++;
  state.importId++; // 읽는 중인 파일은 버린다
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
    // 고른 형식(순수 텍스트, 마크다운) 그대로 복사한다. 마감본 미리 보기와 같은 글이다
    await navigator.clipboard.writeText(formatForCopy(text, state.copyFormat));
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
  if (state.previousDraft) return state.swapKind === 'file' ? MICROCOPY.fileLoaded : MICROCOPY.sampleSwapped;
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
  el.reportBtn.disabled = !r || state.stale || state.reportBusy;
  el.restoreBtn.hidden = !state.previousDraft;
  if (focus && focus.report) el.reportBtn.focus();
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
  // 마감본 미리 보기는 고른 복사 형식 그대로 보인다(복사되는 글과 같다)
  el.finalText.textContent = formatForCopy(composeFinal(r.segments, appliedMap()), state.copyFormat);
  if (focus && focus.sid) {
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
