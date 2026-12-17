const STAGE_LABELS = { open: '접수', working: '진행 중', done: '완료' };
const STAGE_KEYS = ['open', 'working', 'done'];

function isValidStage(v) {
  return v === 'open' || v === 'working' || v === 'done';
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  if (y < 1000 || m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const maxDay = m === 2 ? (leap ? 29 : 28) : (m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31);
  return d <= maxDay;
}

function describe(facts) {
  const f = facts && typeof facts === 'object' ? facts : {};
  const date = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');
  const count = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  // 적힌 것만 말한다. 「요청한 수정 없음입니다」처럼 빈 값을 낱말로 끼워 넣지 않는다
  const asked = [];
  if (date(f.wish)) asked.push(`희망일 ${date(f.wish)}`);
  if (count(f.requested) !== null) asked.push(`수정 ${count(f.requested)}회`);
  const askLine = asked.length ? `손님이 요청한 것은 ${asked.join(', ')}입니다.` : '손님이 따로 요청한 날짜나 수정 횟수는 없습니다.';
  const promise = [];
  if (date(f.promised)) promise.push(`납기 ${date(f.promised)}`);
  if (count(f.revisions) !== null) promise.push(`포함 수정 ${count(f.revisions)}회`);
  if (date(f.payBy)) promise.push(`잔금일 ${date(f.payBy)}`);
  const stageText = isValidStage(f.stage) ? `지금 ${STAGE_LABELS[f.stage]} 단계입니다.` : '진행 단계는 아직 적지 않았습니다.';
  const promiseLine = promise.length ? `확정한 약속은 ${promise.join(', ')}이고, ${stageText}` : `아직 확정한 약속은 없고, ${stageText}`;
  return `${askLine} ${promiseLine}`;
}

function makeKey(rec, mode) {
  if (mode === 'new') return 'new';
  if (!rec) return `empty:${mode || ''}`;
  const f = rec.facts;
  const snap = f && typeof f === 'object'
    ? [f.wish ?? '', typeof f.requested === 'number' ? f.requested : 'x', f.promised ?? '', typeof f.revisions === 'number' ? f.revisions : 'x', f.payBy ?? '', f.stage ?? ''].join('\x1f')
    : 'empty';
  return `${mode || ''}\x1e${rec.alias ?? ''}\x1e${rec.code ?? ''}\x1e${snap}`;
}

export function mountFacts({ doc, host, onChange }) {
  const el = (tag, cls) => {
    const node = doc.createElement(tag);
    if (cls) node.setAttribute('class', cls);
    return node;
  };
  const root = el('div', 'sst-box');
  const guideEl = el('p', 'sdz-note');
  guideEl.textContent = '손님과 합의한 납기와 수정 범위, 잔금일, 진행 단계만 적습니다. 내부 확인일은 위쪽 후속 기한 칸에서 따로 정합니다.';
  root.appendChild(guideEl);

  const summaryEl = el('p', 'sdz-note');
  summaryEl.hidden = true;
  root.appendChild(summaryEl);

  const makeInput = (labelText, journey, placeholder, numeric) => {
    const field = el('label', 'sdz-field');
    const title = el('span');
    title.textContent = labelText;
    // 위쪽 거래 칸과 같은 입력 모양(잠겨도 브라우저 기본 회색 칸으로 바뀌지 않는다)
    const input = el('input', 'sdz-input');
    input.setAttribute('type', 'text');
    input.setAttribute('data-journey', journey);
    input.setAttribute('placeholder', placeholder);
    input.setAttribute('autocomplete', 'off');
    if (numeric) input.setAttribute('inputmode', 'numeric');
    input.value = '';
    field.appendChild(title);
    field.appendChild(input);
    root.appendChild(field);
    return input;
  };

  const promisedEl = makeInput('확정 납기 (고객 약속일)', 'fact-promised', '예: 2026-12-31', false);
  const revisionsEl = makeInput('포함 수정 횟수 (합의 범위)', 'fact-revisions', '0~100 정수', true);
  const payByEl = makeInput('합의 잔금일 (고객 결제 약속일)', 'fact-payBy', '예: 2026-12-31', false);

  const stageField = el('label', 'sdz-field');
  const stageTitle = el('span');
  stageTitle.textContent = '진행 단계';
  const stageEl = el('select', 'sdz-select');
  stageEl.setAttribute('data-journey', 'fact-stage');
  let allowUnsetStage = null;
  const syncStageOptions = (allowUnset) => {
    const flag = Boolean(allowUnset);
    if (flag === allowUnsetStage) return;
    allowUnsetStage = flag;
    if (typeof stageEl.removeChild === 'function') {
      while (stageEl.firstChild) stageEl.removeChild(stageEl.firstChild);
      while (stageEl.children && stageEl.children.length) stageEl.removeChild(stageEl.children[0]);
    } else if (Array.isArray(stageEl.children)) {
      stageEl.children.length = 0;
    }
    stageEl.textContent = '';
    if (flag) {
      const unsetOpt = el('option');
      unsetOpt.setAttribute('value', '');
      unsetOpt.value = '';
      unsetOpt.textContent = '미기록';
      stageEl.appendChild(unsetOpt);
    }
    for (const key of STAGE_KEYS) {
      const opt = el('option');
      opt.setAttribute('value', key);
      opt.value = key;
      opt.textContent = STAGE_LABELS[key];
      stageEl.appendChild(opt);
    }
  };
  syncStageOptions(false);
  stageEl.value = 'open';
  stageField.appendChild(stageTitle);
  stageField.appendChild(stageEl);
  root.appendChild(stageField);

  const errEl = el('p', 'sdz-note');
  errEl.hidden = true;
  root.appendChild(errEl);
  host.appendChild(root);

  let activeKey = 'new';
  let activeSession = 0;
  const rawSnap = () => `${promisedEl.value ?? ''}\x1f${revisionsEl.value ?? ''}\x1f${payByEl.value ?? ''}\x1f${stageEl.value ?? ''}`;
  let lastRaw = rawSnap();

  const setLocked = (flag) => {
    const off = Boolean(flag);
    promisedEl.disabled = off;
    revisionsEl.disabled = off;
    payByEl.disabled = off;
    stageEl.disabled = off;
  };
  const clearError = () => { errEl.textContent = ''; errEl.hidden = true; };

  const parse = () => {
    const promised = String(promisedEl.value ?? '').trim();
    if (promised && !isValidDate(promised)) return { ok: false, msg: '확정 납기는 달력에 있는 네 자리 연도 날짜로 적어 주세요.' };
    const revRaw = String(revisionsEl.value ?? '').trim();
    let revisions = null;
    if (revRaw !== '') {
      if (!/^\d+$/.test(revRaw)) return { ok: false, msg: '포함 수정 횟수는 0부터 100 사이 정수로 적어 주세요.' };
      revisions = Number(revRaw);
      if (revisions < 0 || revisions > 100) return { ok: false, msg: '포함 수정 횟수는 0부터 100 사이 정수로 적어 주세요.' };
    }
    const payBy = String(payByEl.value ?? '').trim();
    if (payBy && !isValidDate(payBy)) return { ok: false, msg: '합의 잔금일은 달력에 있는 네 자리 연도 날짜로 적어 주세요.' };
    const stage = String(stageEl.value ?? '');
    if (!(allowUnsetStage && stage === '') && !isValidStage(stage)) return { ok: false, msg: '진행 단계를 다시 선택해 주세요.' };
    return { ok: true, data: { promised, revisions, payBy, stage } };
  };

  const bindControl = (ctrl, isSelect) => {
    let seenInput = null;
    const emit = () => {
      const snap = activeSession;
      if (!errEl.hidden) { const c = parse(); if (c.ok) clearError(); else errEl.textContent = c.msg; }
      if (snap === activeSession && typeof onChange === 'function') onChange();
    };
    if (typeof ctrl.addEventListener === 'function') {
      ctrl.addEventListener('input', () => { if (ctrl.disabled) return; lastRaw = rawSnap(); if (isSelect) seenInput = lastRaw; emit(); });
      ctrl.addEventListener('change', () => {
        if (ctrl.disabled) return;
        const now = rawSnap();
        if (isSelect) { if (seenInput === now) { seenInput = null; return; } seenInput = null; lastRaw = now; emit(); }
        else if (now !== lastRaw) { lastRaw = now; emit(); }
      });
    }
  };
  bindControl(promisedEl, false);
  bindControl(revisionsEl, false);
  bindControl(payByEl, false);
  bindControl(stageEl, true);

  function reset() {
    activeSession += 1;
    activeKey = 'new';
    promisedEl.value = '';
    revisionsEl.value = '';
    payByEl.value = '';
    syncStageOptions(false);
    stageEl.value = 'open';
    summaryEl.textContent = '';
    summaryEl.hidden = true;
    clearError();
    root.hidden = false;
    setLocked(false);
    lastRaw = rawSnap();
  }

  function refresh(rec, mode, locked) {
    const isIdle = mode !== 'new' && !rec;
    root.hidden = isIdle;
    // 고른 거래 없이 다른 탭을 잠시 보는 동안에는 새 거래에 적던 약속을 지우지 않는다(12-17 재개 화면 검수 A2)
    if (isIdle) { setLocked(true); return; }
    const nextKey = makeKey(rec, mode);
    if (nextKey !== activeKey) {
      activeKey = nextKey;
      const f = mode !== 'new' && rec && rec.facts && typeof rec.facts === 'object' ? rec.facts : null;
      const hasStage = Boolean(f && isValidStage(f.stage));
      const unsetStage = mode !== 'new' && Boolean(rec) && !hasStage;
      promisedEl.value = f && typeof f.promised === 'string' ? f.promised : '';
      revisionsEl.value = f && typeof f.revisions === 'number' && Number.isFinite(f.revisions) ? String(f.revisions) : '';
      payByEl.value = f && typeof f.payBy === 'string' ? f.payBy : '';
      syncStageOptions(unsetStage);
      stageEl.value = unsetStage ? '' : (hasStage ? f.stage : 'open');
      summaryEl.textContent = mode !== 'new' && rec ? describe(rec.facts) : '';
      summaryEl.hidden = !(mode !== 'new' && rec);
      clearError();
      lastRaw = rawSnap();
    }
    setLocked(Boolean(locked) || mode === 'read' || isIdle);
  }

  function value() {
    const res = parse();
    if (!res.ok) { errEl.textContent = res.msg; errEl.hidden = false; return null; }
    clearError();
    return res.data;
  }

  return { reset, refresh, value, describe };
}
