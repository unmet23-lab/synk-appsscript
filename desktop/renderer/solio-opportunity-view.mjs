const NEON = {
  recTitle: '공고 추천',
  recBody: '기업마당의 최근 일부 공고 중 입력하신 업종, 지역, 관심어와 일치한 단어 기준으로 추천해 드립니다. 자격 판정이나 선정 보장은 아니므로 기한과 비용은 반드시 원문 공고에서 확인해 주세요.',
  docTitle: '서류 준비와 기한 안내',
  docBody: '서류 준비 체크 박스로 필요한 항목을 점검하고, 기한이 임박한 공고는 화면 안내로 확인하실 수 있습니다. 솔리오 사업 기회 도구는 자동 발송, 자동 접수, 외부 알림을 제공하지 않으니 제출은 직접 진행해 주세요.',
  calcTitle: '손익 계산',
  calcBody: '예상 판매량과 별도로 준비할 재고, 판매 단가, 원가, 실제 부담할 참가비, 추가 비용을 가정해 손익을 가늠해 볼 수 있습니다. 입력하신 가정에 따른 참고 계산이며 실제 성과를 보장하지 않습니다.',
  saveTitle: '기기 저장과 이어쓰기 및 복구',
  saveBody: '이 기기에는 공고 제목과 일정, 직접 입력한 계획과 숫자 및 준비 상태, 사업 정보 사본만 저장됩니다. 저장한 지난 자료를 이어 쓰고 다음 준비에 다시 활용하실 수 있습니다. 자료가 손상되면 마지막 정상 사본으로 복구되며, 최근 변경 내용은 사라질 수 있습니다.',
  tplDraft: '신청서 초안\n1. 사업 소개: [상호명]은 [업종, 지역]에서 [주력 상품]을 운영합니다.\n2. 목적: 이번 기회에 참여해 [알리고 싶은 내용]을 준비하고자 합니다.\n3. 실행 계획: [일정]에 맞춰 [상품 구성, 홍보, 운영 방안]을 진행하겠습니다.\n4. 확인 사항: 원문 공고의 기한, 자부담 비용, 필수 서류를 확인 후 접수합니다.',
  tplPromo: '주력 상품 소개\n[상품명]은 [핵심 특징]을 담은 대표 상품입니다. [주요 고객]이 [이용 상황]에서 편하게 쓰도록 [장점]을 더했습니다.\n\n15초 영상 촬영 순서\n1. 0초부터 3초: 대표 상품과 상호명을 또렷하게 보여줍니다.\n2. 4초부터 8초: 사용 장면이나 질감을 가까이 담아 특징을 전합니다.\n3. 9초부터 12초: 준비 과정이나 포장 모습을 짧게 비춥니다.\n4. 13초부터 15초: 상품명과 한 줄 소개로 마무리합니다.',
};

const OPP_CSS = `#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity{--st-bg:#ffffff;--st-sub:#f7f8fa;--st-bd:#d0d5dd;--st-fg:#111827;--st-mu:#4b5563;--st-ac:#0f172a;--st-er:#b42318;--st-ok:#067647;display:flex;flex-direction:column;gap:10px;box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin:0;padding:12px;border:1px solid var(--st-ac);border-radius:0;background:var(--st-bg);color:var(--st-fg);font-family:inherit;font-size:15px;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
@media (prefers-color-scheme:dark){#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity{--st-bg:#14171c;--st-sub:#1b2028;--st-bd:#2e3642;--st-fg:#f3f4f6;--st-mu:#9ca3af;--st-ac:#e5e7eb;--st-er:#f97066;--st-ok:#47cd89}}
:is([data-theme="dark"],[data-color-mode="dark"],.dark,.theme-dark) #solio-opportunity,#portal-entry .room-design #solio-starter:is([data-theme="dark"],[data-theme="dark"] *,[data-color-mode="dark"],[data-color-mode="dark"] *,.dark,.dark *,.theme-dark,.theme-dark *) #solio-opportunity{--st-bg:#14171c;--st-sub:#1b2028;--st-bd:#2e3642;--st-fg:#f3f4f6;--st-mu:#9ca3af;--st-ac:#e5e7eb;--st-er:#f97066;--st-ok:#47cd89}
:is([data-theme="light"],[data-color-mode="light"],.light,.theme-light) #solio-opportunity,#portal-entry .room-design #solio-starter:is([data-theme="light"],[data-theme="light"] *,[data-color-mode="light"],[data-color-mode="light"] *,.light,.light *,.theme-light,.theme-light *) #solio-opportunity{--st-bg:#ffffff;--st-sub:#f7f8fa;--st-bd:#d0d5dd;--st-fg:#111827;--st-mu:#4b5563;--st-ac:#0f172a;--st-er:#b42318;--st-ok:#067647}
#solio-opportunity *,#solio-opportunity *::before,#solio-opportunity *::after{box-sizing:border-box;border-radius:0;max-width:100%}
#solio-opportunity [hidden]{display:none!important}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sst-box{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0;padding:10px;border:1px solid var(--st-bd);background:var(--st-sub);color:var(--st-fg)}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sst-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:8px;width:100%;min-width:0}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sst-field{display:flex;flex-direction:column;gap:4px;width:100%;min-width:0;font-size:14px;font-weight:600}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sdz-note{margin:0;font-size:14px;line-height:1.6;color:var(--st-fg)}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sdz-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;width:100%;min-width:0}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) :is(.sdz-input,.sdz-select){display:block;width:100%;min-width:0;min-height:42px;padding:8px 10px;border:1px solid var(--st-bd);background:var(--st-bg);color:var(--st-fg);font:inherit;font-size:15px;line-height:1.5;overflow:auto}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) textarea.sdz-input{min-height:84px;resize:vertical}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sdz-btn{appearance:none;display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:9px 14px;border:1px solid var(--st-bd);background:var(--st-bg);color:var(--st-fg);font:inherit;font-size:14px;font-weight:600;line-height:1.35;cursor:pointer}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sdz-btn.sdz-main{background:var(--st-ac);border-color:var(--st-ac);color:var(--st-bg);-webkit-text-fill-color:var(--st-bg)}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) :is(.sdz-btn,.sdz-input,.sdz-select):disabled{background:var(--st-sub);border-color:var(--st-bd);color:var(--st-mu);-webkit-text-fill-color:var(--st-mu);cursor:not-allowed}
#solio-opportunity details.sop-fold{width:100%;min-width:0;border:1px solid var(--st-bd);background:var(--st-bg)}
#solio-opportunity details.sop-fold>summary{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;cursor:pointer;font-size:15px;font-weight:600;list-style:none;background:var(--st-sub)}
#solio-opportunity details.sop-fold>summary::-webkit-details-marker{display:none}
#solio-opportunity details.sop-fold[open]>summary{border-bottom:1px solid var(--st-bd)}
#solio-opportunity .sop-pad{display:flex;flex-direction:column;gap:8px;padding:10px;min-width:0}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sop-scroll{display:flex;flex-direction:column;gap:8px;max-height:240px;overflow:auto;width:100%;min-width:0}
:is(#solio-opportunity,#portal-entry .room-design #solio-starter #solio-opportunity) .sop-card{display:flex;flex-direction:column;flex-shrink:0;gap:6px;padding:10px;border:1px solid var(--st-bd);background:var(--st-bg);min-width:0}
#solio-opportunity .sop-doc{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px;width:100%;min-width:0}
#solio-opportunity .sop-status[data-tone="err"]{color:var(--st-er);border-color:var(--st-er)}
#solio-opportunity .sop-status[data-tone="ok"]{color:var(--st-ok)}
#solio-opportunity .sop-pre{margin:0;padding:8px 10px;border:1px solid var(--st-bd);background:var(--st-bg);max-height:200px;overflow:auto;white-space:pre-wrap;font:inherit;font-size:14px}`;

const CTRL_ONE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const CTRL_MUL = /(?!\r?\n)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const fmtUpdated = (v) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s || /^\d{4}-\d{2}-\d{2}(?: \d{2}:\d{2}(?::\d{2})?)?$/.test(s)) return s.slice(0, 16);
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? new Date(ms + 324e5).toISOString().slice(0, 16).replace('T', ' ') : s;
};
const STATUS_MAP = { active: '준비 중', submitted: '접수 완료', hold: '보류' };
const NUM_FIELDS = [
  ['price', '판매 단가(원)', '1~10억', 1, 1000000000],
  ['cost', '단위 원가(원)', '0~10억', 0, 1000000000],
  ['stock', '준비할 재고(개)', '0~100만', 0, 1000000],
  ['qty', '예상 판매량(개)', '0~100만', 0, 1000000],
  ['fee', '실부담 참가비(원)', '0~10억', 0, 1000000000],
  ['extra', '추가 비용(원)', '0~10억', 0, 1000000000],
];
const BUSY_TEXT = {
  list: '저장 목록과 기한 요약을 불러오는 중입니다.',
  find: '최근 추천 공고를 조회하는 중입니다.',
  open: '원문 공고 화면을 여는 중입니다.',
  preview: '손익 계산과 복사용 초안을 준비하는 중입니다.',
  save: '입력한 내용을 이 기기에 저장하는 중입니다.',
  restore: '마지막 정상 사본으로 복구하는 중입니다.',
  remove: '선택한 항목을 저장 목록에서 지우는 중입니다.',
  copy: '클립보드에 텍스트를 복사하는 중입니다.',
};

function el(doc, tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

function clearNode(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

function makeBtn(doc, label, opp, main, onClick) {
  const b = el(doc, 'button', main ? 'sdz-btn sdz-main' : 'sdz-btn', label);
  b.type = 'button';
  b.setAttribute('data-opp', opp);
  b.addEventListener('click', () => onClick());
  return b;
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (!(Number(y) >= 2000 && Number(y) <= 2099)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function normNum(v, min = 0, max = 1000000000) {
  return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max ? v : null;
}

function revealAndFocus(box, target) {
  try {
    box?.scrollIntoView?.({ block: 'nearest' });
  } catch {
    try {
      box?.scrollIntoView?.();
    } catch {}
  }
  try {
    if (target && !target.disabled) target.focus?.();
    else box?.focus?.();
  } catch {}
}

function mapWorkErr(code) {
  if (code === 'BUSY') return '다른 작업을 처리하고 있습니다. 잠시 후 다시 시도해 주세요.';
  if (code === 'UNAVAILABLE') return '일시적으로 도구를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
  if (code === 'STALE') return '다른 작업으로 저장 목록이 변경되었습니다. 편집 중인 내용을 덮어쓰지 않도록 아래에서 처리 방식을 선택해 주세요.';
  if (code === 'CORRUPT') return '저장 자료에서 손상이 감지되었습니다. 원본은 보존되어 있으며 목록 다시 읽기로 정상 사본을 확인해 주세요.';
  if (code === 'RECOVERY') return '복구가 필요한 상태입니다. 남아 있는 정상 사본을 확인한 뒤 복구를 실행해야 새로 저장할 수 있습니다.';
  if (code === 'NETWORK') return '최근 공고를 불러오지 못했습니다. 다시 조회하거나 아래 편집 칸에 제목과 일정을 직접 입력해 진행해 주세요.';
  if (code === 'FULL') return '저장 한도(최대 30개)에 도달했습니다. 아래 저장 목록에서 기존 자료를 불러와 수정하거나 목록에서 지운 뒤 저장해 주세요.';
  if (code === 'VALUE') return '입력 값을 다시 확인해 주세요. 허용 범위나 날짜 형식, 공백 여부를 점검한 뒤 다시 진행해 주세요.';
  if (code === 'SECRET_DETECTED') return '비밀번호나 인증키 등 민감한 값으로 보이는 내용이 포함되어 중단했습니다. 해당 값을 지운 뒤 다시 시도해 주세요.';
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
}

export function createOpportunity({ doc, api, get } = {}) {
  if (!doc || typeof api?.run !== 'function') {
    return { render: () => null, sync() {}, reset() {}, dispose() {} };
  }

  let root = null, refs = {};
  let hasBound = false, boundStamp = '', boundVersion = undefined, wAct = false, sEp = -1, rL, rF, eL, eF, bT = 0, sF = null, fAt = 0, fK = '', sA = null, aId = '';
  const kDay = () => new Date(Date.now() + 324e5).toISOString().slice(0, 10);
  let epoch = 0, busyOp = '', booted = false, listLoaded = false, bootTimer = null, retryTimer = null, retryResolve = null;
  let findBusy = false, findSeq = 0, findTimer = null, findResolve = null, feedStale = false, feedErrMsg = '';
  let rev = '', recovery = false, today = '', items = [], alerts = [], issues = [], defaultPrice = null, feed = null;
  let currentId = '', conflictId = '', curSourceId = '', docs = [], cleanSnap = '', userActed = false, reuseReady = false, clonedNums = null;
  let editGen = 0, analysis = null, analysisGen = -1, analysisSnap = '';
  let tone = '', statusText = '', statusSeq = 0, retryFn = null, staleMode = false, staleShown = false, restoreAsk = false, askState = null, confirmShown = false;
  let docControls = [], feedControls = [], savedControls = [], summaryControls = [];

  const readInfo = () => (typeof get === 'function' ? get() || {} : {});

  function ensureStyle() {
    if (doc.getElementById?.('solio-opportunity-style')) return;
    const target = doc.head || doc.documentElement;
    if (!target?.appendChild) return;
    const st = el(doc, 'style');
    st.id = 'solio-opportunity-style';
    st.textContent = OPP_CSS;
    target.appendChild(st);
  }

  function clearTimers() {
    if (bootTimer !== null) {
      clearTimeout(bootTimer);
      bootTimer = null;
    }
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (retryResolve) {
      const fn = retryResolve;
      retryResolve = null;
      fn();
    }
    if (findTimer !== null) {
      clearTimeout(findTimer);
      findTimer = null;
    }
    if (findResolve) {
      const fn = findResolve;
      findResolve = null;
      fn();
    }
  }

  function waitFindMs(ms) {
    return new Promise((resolve) => {
      findResolve = resolve;
      findTimer = setTimeout(() => {
        findTimer = null;
        findResolve = null;
        resolve();
      }, ms);
    });
  }

  function dispose() {
    clearTimers();
    epoch += 1;
    findSeq += 1;
    busyOp = '';
    findBusy = false;
    feedStale = false;
    feedErrMsg = '';
    booted = false;
    listLoaded = false;
    hasBound = false;
    boundStamp = '';
    boundVersion = undefined;
    rev = '';
    recovery = false;
    today = '';
    items = [];
    alerts = [];
    issues = [];
    defaultPrice = null;
    feed = null;
    currentId = '';
    conflictId = '';
    curSourceId = '';
    docs = [];
    cleanSnap = '';
    userActed = false;
    reuseReady = false;
    clonedNums = null;
    editGen = 0;
    analysis = null;
    analysisGen = -1;
    analysisSnap = '';
    tone = '';
    statusText = '';
    statusSeq = 0;
    retryFn = null;
    staleMode = false;
    staleShown = false;
    restoreAsk = false;
    askState = null;
    confirmShown = false;
    docControls = [];
    feedControls = [];
    savedControls = [];
    summaryControls = [];
    Object.values(refs).forEach((n) => {
      if (n && typeof n.value === 'string') n.value = '';
      if (n && typeof n.textContent === 'string' && n.tagName === 'TEXTAREA') n.textContent = '';
    });
    if (root) {
      clearNode(root);
      root.parentNode?.removeChild?.(root);
    }
    root = null;
    refs = {};
  }

  function guardSession() {
    const info = readInfo();
    if (!info.stamp) {
      if (hasBound || root) dispose();
      return null;
    }
    if (hasBound && (info.stamp !== boundStamp || info.version !== boundVersion)) {
      dispose();
      return null;
    }
    return info;
  }

  function waitMs(ms) {
    return new Promise((resolve) => {
      retryResolve = resolve;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        retryResolve = null;
        resolve();
      }, ms);
    });
  }

  function snapshotInputs() {
    if (!refs.title) return '';
    return JSON.stringify([
      curSourceId,
      refs.title.value,
      refs.deadline.value,
      refs.status.value,
      refs.price.value,
      refs.cost.value,
      refs.stock.value,
      refs.qty.value,
      refs.fee.value,
      refs.extra.value,
      refs.goal.value,
      refs.plan.value,
      docs.map((d) => [d.name, Boolean(d.done)]),
    ]);
  }

  const isDirty = () => Boolean(refs.title && snapshotInputs() !== cleanSnap);

  function setStatus(nextTone, msg, onRetry = null) {
    statusSeq += 1;
    tone = nextTone || '';
    statusText = msg || '';
    retryFn = typeof onRetry === 'function' ? onRetry : null;
    syncUi();
  }

  function openConfirm(nextAsk) {
    askState = nextAsk;
    confirmShown = false;
    syncUi();
  }

  function syncAnalysisDom() {
    if (!refs.outText) return;
    const valid = Boolean(analysis && analysisGen === editGen && analysisSnap === snapshotInputs());
    const tVal = valid ? analysis.text : '';
    const dVal = valid ? analysis.draft : '';
    const mVal = valid ? analysis.marketing : '';
    refs.outText.value = tVal;
    refs.outText.textContent = tVal;
    refs.outDraft.value = dVal;
    refs.outDraft.textContent = dVal;
    refs.outMarketing.value = mVal;
    refs.outMarketing.textContent = mVal;
    if (refs.outBadge) {
      refs.outBadge.textContent = busyOp === 'preview' ? '계산 중' : valid ? '최신 입력 기준 결과' : '미리보기 필요';
    }
    clearNode(refs.outIssues);
    const list = valid && Array.isArray(analysis.issues) ? analysis.issues : [];
    refs.outIssues.hidden = list.length === 0;
    list.forEach((line) => refs.outIssues.appendChild(el(doc, 'p', 'sdz-note', `점검: ${line}`)));
  }

  function invalidateAnalysis() {
    editGen += 1;
    analysis = null;
    analysisGen = -1;
    analysisSnap = '';
    syncAnalysisDom();
  }

  const isFormEditBlocked = () => Boolean(['save', 'restore', 'remove'].includes(busyOp) || askState || recovery);

  function renderDocs() {
    if (!refs.docList) return;
    clearNode(refs.docList);
    docControls = [];
    refs.docCount.textContent = `등록 서류 ${docs.length} / 12개`;
    const info = readInfo();
    const inpOff = Boolean(!info.active || isFormEditBlocked());
    const btnOff = Boolean(inpOff || busyOp);
    docs.forEach((d, idx) => {
      const row = el(doc, 'div', 'sop-doc');
      const chkLabel = el(doc, 'label', 'sst-check');
      const chk = el(doc, 'input');
      chk.type = 'checkbox';
      chk.name = 'docDone';
      chk.checked = Boolean(d.done);
      chk.disabled = inpOff;
      chk.setAttribute('aria-label', `${idx + 1}번 서류 준비 완료`);
      chk.setAttribute('data-opp', 'toggle-doc');
      chk.addEventListener('change', () => {
        if (isFormEditBlocked() || !guardSession()) {
          chk.checked = Boolean(docs[idx]?.done);
          return;
        }
        docs[idx].done = Boolean(chk.checked);
        userActed = true;
        invalidateAnalysis();
        syncUi();
      });
      chkLabel.appendChild(chk);
      chkLabel.appendChild(el(doc, 'span', '', '완료'));
      const nameInp = el(doc, 'input', 'sdz-input');
      nameInp.type = 'text';
      nameInp.name = 'docName';
      nameInp.maxLength = 60;
      nameInp.value = d.name;
      nameInp.disabled = inpOff;
      nameInp.setAttribute('aria-label', `${idx + 1}번 서류 이름`);
      nameInp.setAttribute('data-opp', 'edit-doc');
      nameInp.addEventListener('input', () => {
        if (isFormEditBlocked() || !guardSession()) {
          nameInp.value = String(docs[idx]?.name || '');
          return;
        }
        docs[idx].name = nameInp.value;
        userActed = true;
        invalidateAnalysis();
        syncUi();
      });
      const delBtn = makeBtn(doc, '제외', 'remove-doc', false, () => {
        if (busyOp || isFormEditBlocked() || !guardSession()) return;
        docs.splice(idx, 1);
        userActed = true;
        invalidateAnalysis();
        renderDocs();
        syncUi();
      });
      delBtn.disabled = btnOff;
      docControls.push({ chk, nameInp, delBtn });
      row.appendChild(chkLabel);
      row.appendChild(nameInp);
      row.appendChild(delBtn);
      refs.docList.appendChild(row);
    });
  }

  function writeFormToInputs(src) {
    if (!refs.title) return;
    curSourceId = typeof src?.sourceId === 'string' && !CTRL_ONE.test(src.sourceId) ? src.sourceId.trim() : '';
    refs.title.value = typeof src?.title === 'string' ? src.title : '';
    refs.deadline.value = typeof src?.deadline === 'string' ? src.deadline : '';
    refs.status.value = STATUS_MAP[src?.status] ? src.status : 'active';
    NUM_FIELDS.forEach(([key, , , min, max]) => {
      const v = normNum(src?.[key], min, max);
      refs[key].value = v === null ? '' : String(v);
    });
    refs.goal.value = typeof src?.goal === 'string' ? src.goal : '';
    refs.plan.value = typeof src?.plan === 'string' ? src.plan : '';
    refs.docDraft.value = '';
    docs = Array.isArray(src?.docs)
      ? src.docs.slice(0, 12).map((d) => ({ name: String(d?.name || ''), done: Boolean(d?.done) }))
      : [];
    renderDocs();
  }

  function askBeforeSwitch(msg, yesLabel, fn) {
    if (busyOp || askState || !guardSession()) return;
    if (!isDirty() && !reuseReady) {
      askState = null;
      fn();
      return;
    }
    openConfirm({ msg, yesLabel, fn });
  }

  function validateAndBuildForm() {
    const rawTitle = refs.title.value;
    if (CTRL_ONE.test(rawTitle) || !rawTitle.trim() || rawTitle.trim().length > 160) {
      return { err: '공고 제목은 줄바꿈, 탭이나 눈에 보이지 않는 문자 없이 1~160자로 입력해야 합니다. 붙여넣은 값을 지우고 직접 입력해 주세요.' };
    }
    const rawDl = refs.deadline.value;
    if (CTRL_ONE.test(rawDl)) {
      return { err: '마감일에 탭이나 보이지 않는 문자가 들어 있습니다. 다시 입력해 주세요.' };
    }
    if (rawDl.length > 0 && !rawDl.trim()) {
      return { err: '마감일은 비워 두거나 2000년부터 2099년 사이의 YYYY-MM-DD 형식으로 입력해 주세요.' };
    }
    const deadline = rawDl.trim();
    if (deadline && !isValidDate(deadline)) {
      return { err: '마감일은 2000년부터 2099년 사이의 실제 달력에 있는 YYYY-MM-DD 날짜로 입력해 주세요.' };
    }
    const nums = {};
    for (const [key, label, , min, max] of NUM_FIELDS) {
      const raw = refs[key].value;
      if (CTRL_ONE.test(raw) || (raw.length > 0 && !raw.trim())) {
        return { err: `${label} 칸에는 공백, 탭이나 눈에 보이지 않는 문자만 입력할 수 없습니다. 붙여넣은 값을 지우고 직접 입력해 주세요.` };
      }
      const s = raw.trim();
      if (s === '') {
        nums[key] = null;
      } else {
        if (!/^(?:0|[1-9]\d*)$/.test(s)) return { err: `${label} 항목은 ${min}~${max.toLocaleString('ko-KR')} 정수로 입력해 주세요.` };
        const n = Number(s);
        if (!Number.isSafeInteger(n) || n < min || n > max) {
          return { err: `${label} 항목은 ${min}~${max.toLocaleString('ko-KR')} 사이 정수로 입력해 주세요.` };
        }
        nums[key] = n;
      }
    }
    if (nums.qty !== null && nums.stock !== null && nums.qty > nums.stock) {
      return { err: '예상 판매량은 준비할 재고 수량 이하로 입력해 주세요.' };
    }
    const goal = refs.goal.value.replace(/\r\n/g, '\n');
    const plan = refs.plan.value.replace(/\r\n/g, '\n');
    if (CTRL_MUL.test(goal) || CTRL_MUL.test(plan)) {
      return { err: '목적과 실행 계획에 탭이나 눈에 보이지 않는 문자가 포함되어 있습니다. 붙여넣은 값을 지우고 직접 입력해 주세요.' };
    }
    if ((goal.length > 0 && !goal.trim()) || (plan.length > 0 && !plan.trim())) {
      return { err: '목적과 실행 계획 칸에 공백만 입력할 수 없습니다. 내용을 작성하거나 비워 주세요.' };
    }
    if (goal.length > 600 || plan.length > 600) {
      return { err: '목적과 실행 계획은 각각 600자 이내로 입력해 주세요.' };
    }
    const status = STATUS_MAP[refs.status.value] ? refs.status.value : '';
    if (!status) return { err: '진행 상태를 올바르게 선택해 주세요.' };
    if (docs.length > 12) return { err: '필요 서류는 최대 12개까지 등록할 수 있습니다.' };
    const cleanDocs = [];
    for (let i = 0; i < docs.length; i += 1) {
      const nm = String(docs[i]?.name || '');
      if (CTRL_ONE.test(nm) || !nm.trim() || nm.trim().length > 60) {
        return { err: `${i + 1}번 서류 이름은 단어 사이 공백을 넣을 수 있지만 공백만 입력할 수 없고, 탭이나 눈에 보이지 않는 문자 없이 1~60자로 입력해야 합니다. 붙여넣은 값을 지우고 직접 입력해 주세요.` };
      }
      cleanDocs.push({ name: nm.trim(), done: Boolean(docs[i]?.done) });
    }
    const sourceId = typeof curSourceId === 'string' && !CTRL_ONE.test(curSourceId) ? curSourceId.trim() : '';
    return {
      form: {
        sourceId,
        title: rawTitle.trim(),
        deadline,
        price: nums.price,
        cost: nums.cost,
        stock: nums.stock,
        qty: nums.qty,
        fee: nums.fee,
        extra: nums.extra,
        goal,
        plan,
        status,
        docs: cleanDocs,
      },
    };
  }

  async function callWork(cmd, allowBusyRetry = false) {
    if (!hasBound || busyOp) return { aborted: true };
    const before = guardSession();
    if (!before || !before.active) return { aborted: true };
    if (before.busy) return { blocked: true };
    const myEpoch = epoch, reqStamp = before.stamp, reqVer = before.version;
    busyOp = cmd.op;
    syncUi();
    let tries = 0, res = null;
    while (true) {
      tries += 1;
      try {
        res = await api.run({ action: 'work', stamp: reqStamp, version: reqVer, payload: JSON.stringify(cmd) });
      } catch {
        res = { ok: false, code: 'UNAVAILABLE' };
      }
      if (!hasBound || myEpoch !== epoch) return { aborted: true };
      const after = guardSession();
      if (!after || after.stamp !== reqStamp || after.version !== reqVer) {
        dispose();
        return { aborted: true };
      }
      if (!after.active) {
        busyOp = '';
        syncUi();
        return { aborted: true };
      }
      const code = String(res?.code || '').toUpperCase();
      if (!res?.ok && code === 'BUSY' && allowBusyRetry && tries === 1) {
        await waitMs(90);
        if (!hasBound || myEpoch !== epoch) return { aborted: true };
        const next = guardSession();
        if (!next || next.stamp !== reqStamp || next.version !== reqVer) {
          dispose();
          return { aborted: true };
        }
        if (!next.active) {
          busyOp = '';
          syncUi();
          return { aborted: true };
        }
        continue;
      }
      break;
    }
    busyOp = '';
    if (res?.ok) {
      if (res.phase !== 'paid' || !res.work || typeof res.work !== 'object') {
        dispose();
        return { aborted: true };
      }
      syncUi();
      return { ok: true, work: res.work };
    }
    const errCode = String(res?.code || '').toUpperCase();
    if (
      ['ACCOUNT_CHANGED', 'LOGIN', 'VERSION_CONFLICT', 'NOT_READY'].includes(errCode) ||
      (typeof res?.phase === 'string' && res.phase !== 'paid')
    ) {
      dispose();
      return { aborted: true };
    }
    syncUi();
    return { ok: false, code: errCode || 'UNKNOWN' };
  }

  async function callFind(kw, allowBusyRetry = false) {
    if (!hasBound || findBusy) return { aborted: true };
    const before = guardSession();
    if (!before || !before.active) return { aborted: true };
    if (before.busy) return { blocked: true };
    const myEpoch = epoch, mySeq = ++findSeq, reqStamp = before.stamp, reqVer = before.version;
    findBusy = true;
    renderFeed();
    syncUi();
    let tries = 0, res = null;
    while (true) {
      tries += 1;
      try {
        res = await api.run({ action: 'work', stamp: reqStamp, version: reqVer, payload: JSON.stringify({ op: 'find', keywords: kw }) });
      } catch {
        res = { ok: false, code: 'UNAVAILABLE' };
      }
      if (!hasBound || myEpoch !== epoch || mySeq !== findSeq) return { aborted: true };
      const after = guardSession();
      if (!after || after.stamp !== reqStamp || after.version !== reqVer) {
        dispose();
        return { aborted: true };
      }
      if (!after.active) {
        findBusy = false;
        renderFeed();
        syncUi();
        return { aborted: true };
      }
      const code = String(res?.code || '').toUpperCase();
      if (!res?.ok && code === 'BUSY' && allowBusyRetry && tries === 1) {
        await waitFindMs(90);
        if (!hasBound || myEpoch !== epoch || mySeq !== findSeq) return { aborted: true };
        const next = guardSession();
        if (!next || next.stamp !== reqStamp || next.version !== reqVer) {
          dispose();
          return { aborted: true };
        }
        if (!next.active) {
          findBusy = false;
          renderFeed();
          syncUi();
          return { aborted: true };
        }
        continue;
      }
      break;
    }
    findBusy = false;
    if (res?.ok) {
      if (res.phase !== 'paid' || !res.work || typeof res.work !== 'object') {
        dispose();
        return { aborted: true };
      }
      return { ok: true, work: res.work };
    }
    const errCode = String(res?.code || '').toUpperCase();
    if (
      ['ACCOUNT_CHANGED', 'LOGIN', 'VERSION_CONFLICT', 'NOT_READY'].includes(errCode) ||
      (typeof res?.phase === 'string' && res.phase !== 'paid')
    ) {
      dispose();
      return { aborted: true };
    }
    return { ok: false, code: errCode || 'UNKNOWN' };
  }

  function loadSavedItem(item, silent = false) {
    currentId = String(item?.id || '');
    conflictId = '';
    reuseReady = false;
    clonedNums = null;
    askState = null;
    staleMode = false;
    writeFormToInputs(item?.form || {});
    cleanSnap = snapshotInputs();
    editGen += 1;
    if (item?.analysis && typeof item.analysis === 'object') {
      analysis = {
        text: String(item.analysis.text || ''),
        draft: String(item.analysis.draft || ''),
        marketing: String(item.analysis.marketing || ''),
        issues: Array.isArray(item.analysis.issues) ? item.analysis.issues.map(String) : [],
      };
      analysisGen = editGen;
      analysisSnap = cleanSnap;
    } else {
      analysis = null;
      analysisGen = -1;
      analysisSnap = '';
    }
    renderSaved();
    syncAnalysisDom();
    if (!silent) {
      setStatus('ok', recovery ? '마지막 정상 사본 내용을 조회 전용으로 불러왔습니다. 복구 완료 후 편집과 새 저장을 진행할 수 있습니다.' : '저장된 자료를 불러왔습니다.');
    } else {
      syncUi();
    }
  }

  function cloneNumbersFrom(srcForm) {
    currentId = '';
    conflictId = '';
    askState = null;
    staleMode = false;
    clonedNums = {
      price: normNum(srcForm?.price, 1, 1000000000),
      cost: normNum(srcForm?.cost, 0, 1000000000),
      stock: normNum(srcForm?.stock, 0, 1000000),
      qty: normNum(srcForm?.qty, 0, 1000000),
      fee: normNum(srcForm?.fee, 0, 1000000000),
      extra: normNum(srcForm?.extra, 0, 1000000000),
    };
    writeFormToInputs({
      sourceId: '',
      title: '',
      deadline: '',
      ...clonedNums,
      goal: '',
      plan: '',
      status: 'active',
      docs: [],
    });
    cleanSnap = snapshotInputs();
    reuseReady = true;
    userActed = true;
    renderSaved();
    invalidateAnalysis();
    setStatus('ok', '이전 항목의 단가, 원가, 재고, 수량, 비용 숫자만 복제했습니다. 공고를 선택하거나 제목을 입력해 주세요.');
  }

  function resetToBlankForm(silent = false) {
    currentId = '';
    conflictId = '';
    reuseReady = false;
    clonedNums = null;
    askState = null;
    staleMode = false;
    writeFormToInputs({ price: defaultPrice });
    cleanSnap = snapshotInputs();
    renderSaved();
    invalidateAnalysis();
    if (!silent) {
      userActed = true;
      setStatus('ok', '새 공고 직접 입력 상태로 비웠습니다.');
    } else {
      syncUi();
    }
  }

  function applyRowPick(row) {
    const useCloned = Boolean(reuseReady && clonedNums);
    const baseNums = useCloned ? clonedNums : { price: defaultPrice };
    currentId = '';
    conflictId = '';
    reuseReady = false;
    clonedNums = null;
    askState = null;
    staleMode = false;
    writeFormToInputs({
      sourceId: '',
      title: '',
      deadline: '',
      ...baseNums,
      goal: '',
      plan: '',
      status: 'active',
      docs: [],
    });
    cleanSnap = snapshotInputs();
    curSourceId = typeof row?.sourceId === 'string' && !CTRL_ONE.test(row.sourceId) ? row.sourceId.trim() : '';
    refs.title.value = typeof row?.title === 'string' ? row.title : '';
    refs.deadline.value = typeof row?.deadline === 'string' ? row.deadline : '';
    userActed = true;
    renderSaved();
    invalidateAnalysis();
    setStatus(
      'ok',
      useCloned
        ? '복제한 숫자를 유지하고 선택한 공고의 제목과 마감일을 새 항목으로 반영했습니다. 기한과 비용은 원문 공고에서 반드시 확인해 주세요.'
        : '선택한 공고의 제목과 마감일을 새 항목으로 반영했습니다. 기한과 비용은 원문 공고에서 반드시 확인해 주세요.'
    );
  }

  function askRemoveItem(it) {
    if (busyOp || askState || !guardSession()) return;
    if (recovery) {
      setStatus('err', '복구가 필요한 상태에서는 목록에서 지울 수 없습니다. 정상 사본 확인 후 복구를 먼저 실행해 주세요.');
      return;
    }
    const targetId = typeof it?.id === 'string' ? it.id : '';
    const curItem = items.find((x) => x?.id === targetId);
    if (!targetId || !rev || !curItem) {
      setStatus('err', '지울 저장 항목을 확인할 수 없습니다. 목록 다시 읽기를 먼저 실행해 주세요.');
      return;
    }
    const itemTitle = curItem?.form?.title || '(제목 없음)';
    const snapRev = rev;
    openConfirm({
      msg: `"${itemTitle}" 항목을 목록에서 지우시겠습니까? 직전 복구본에는 다음 저장까지 남을 수 있으며, 저장되지 않은 입력 내용은 사라집니다.`,
      yesLabel: '지우기',
      fn: () => doRemove(curItem.id, itemTitle, snapRev),
    });
  }

  async function doRemove(targetId, itemTitle, expectedRev) {
    if (busyOp || !guardSession()) return;
    if (recovery) {
      setStatus('err', mapWorkErr('RECOVERY'));
      return;
    }
    const matched = items.find((x) => x?.id === targetId);
    if (!rev || (expectedRev && rev !== expectedRev) || !matched || matched.id !== targetId) {
      setStatus('err', '저장 목록 상태가 변경되어 지우기를 중단했습니다. 목록 다시 읽기로 최신 항목을 확인해 주세요.');
      return;
    }
    const editingSame = currentId === matched.id || conflictId === matched.id;
    const r = await callWork({ op: 'remove', rev, id: matched.id }, false);
    if (r.aborted) return;
    if (r.blocked) {
      setStatus('err', '다른 작업이 끝난 뒤 다시 시도해 주세요.');
      return;
    }
    if (!r.ok) {
      if (r.code === 'STALE') {
        if (currentId) {
          conflictId = currentId;
          currentId = '';
          renderSaved();
        }
        staleMode = true;
        staleShown = false;
      }
      if (r.code === 'RECOVERY') {
        recovery = true;
        renderSummary();
      }
      setStatus('err', mapWorkErr(r.code));
      return;
    }
    if (conflictId === targetId) {
      conflictId = '';
      staleMode = false;
    }
    applyListWork(r.work, false);
    if (editingSame) {
      resetToBlankForm(true);
    }
    setStatus(
      'ok',
      editingSame
        ? `"${itemTitle}" 항목을 목록에서 지우고 편집 양식을 초기화했습니다. (보관 ${items.length} / 30건)`
        : `"${itemTitle}" 항목을 목록에서 지웠습니다. (보관 ${items.length} / 30건)`
    );
  }

  function applyListWork(work, isInitial = false) {
    rev = typeof work.rev === 'string' ? work.rev : '';
    recovery = Boolean(work.recovery);
    if (!recovery) restoreAsk = false;
    today = typeof work.today === 'string' ? work.today : '';
    items = Array.isArray(work.items) ? work.items : [];
    alerts = Array.isArray(work.alerts) ? work.alerts.map(String) : [];
    issues = Array.isArray(work.issues) ? work.issues.map(String) : [];
    defaultPrice = normNum(work.price, 1, 1000000000);
    if (isInitial && !userActed && !currentId && !isDirty() && defaultPrice !== null && refs.price && refs.price.value === '') {
      refs.price.value = String(defaultPrice);
      cleanSnap = snapshotInputs();
    }
    if (currentId && !items.some((it) => it?.id === currentId)) {
      currentId = '';
    }
    renderSummary();
    renderSaved();
  }

  var restoreRev = null, restoreRetry = null;
  function renderSummary() {
    if (!refs.summaryBox) return;
    clearNode(refs.summaryBox);
    summaryControls = [];
    refs.headBadge.textContent = listLoaded ? `${today ? `기준일 ${today}, ` : ''}보관 ${items.length} / 30건` : today ? `기준일 ${today}` : '';
    const incomplete = listLoaded
      ? items.filter((it) => it?.form?.status !== 'submitted' && it?.form?.status !== 'hold')
      : [];
    alerts.forEach((a) => refs.summaryBox.appendChild(el(doc, 'p', 'sdz-note', `기한 및 요약: ${a}`)));
    if (incomplete.length > 0) {
      const box = el(doc, 'div', 'sop-card');
      box.appendChild(el(doc, 'strong', '', `미완료 준비 항목 ${incomplete.length}건`));
      incomplete.slice(0, 5).forEach((it) => {
        const f = it.form || {};
        const totalDocs = Array.isArray(f.docs) ? f.docs.length : 0;
        const leftDocs = totalDocs ? f.docs.filter((d) => !d?.done).length : 0;
        const row = el(doc, 'div', 'sdz-actions');
        const desc = [
          f.title || '(제목 없음)',
          STATUS_MAP[f.status] || '준비 중',
          f.deadline ? `마감 ${f.deadline}` : '',
          leftDocs ? `미완료 서류 ${leftDocs}개` : '',
        ]
          .filter(Boolean)
          .join(', ');
        row.appendChild(el(doc, 'span', 'sdz-note', desc));
        const incBtn = makeBtn(doc, recovery ? '사본 내용 보기' : '바로 이어쓰기', 'open-incomplete', false, () => {
          if (busyOp || askState || !guardSession()) return;
          askBeforeSwitch(
            recovery
              ? '저장하지 않은 편집 내용이 있습니다. 현재 입력을 비우고 선택한 정상 사본 내용을 확인하시겠습니까?'
              : '저장하지 않은 편집 내용이 있습니다. 선택한 미완료 항목을 불러오시겠습니까?',
            recovery ? '사본 보기' : '불러오기',
            () => loadSavedItem(it)
          );
        });
        summaryControls.push(incBtn);
        row.appendChild(incBtn);
        box.appendChild(row);
      });
      refs.summaryBox.appendChild(box);
    } else if (listLoaded && !alerts.length && !issues.length && !recovery) {
      refs.summaryBox.appendChild(el(doc, 'p', 'sdz-note', '현재 미완료로 남은 저장 항목이나 임박한 기한 알림이 없습니다.'));
    }
    if (issues.length > 0 || recovery) {
      const diag = el(doc, 'div', 'sop-card');
      diag.appendChild(el(doc, 'strong', '', recovery ? '자료 손상 감지 및 정상 사본 복구 안내' : '사업 정보 진단 및 보관 현황'));
      issues.forEach((iss) => diag.appendChild(el(doc, 'p', 'sdz-note', `진단: ${iss}`)));
      const remainTitles = items.slice(0, 5).map((it) => it?.form?.title || '(제목 없음)').join(', ');
      diag.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          items.length > 0
            ? `남아 있는 정상 사본 ${items.length}건: ${remainTitles}${items.length > 5 ? ' 외' : ''}`
            : '남아 있는 정상 사본 항목이 없습니다(0건).'
        )
      );
      if (isDirty()) {
        diag.appendChild(el(doc, 'p', 'sdz-note', '현재 편집 칸에 아직 저장하지 않은 입력 내용이 남아 있습니다.'));
      }
      if (recovery) {
        diag.appendChild(el(doc, 'p', 'sdz-note', '복구 전에는 이전 사본 조회만 가능하며 편집과 새 저장은 잠깁니다. 아래 저장 목록에서 남아 있는 사본을 확인한 뒤 복구를 실행해 주세요.'));
        const act = el(doc, 'div', 'sdz-actions');
        if (!restoreAsk) {
          const askBtn = makeBtn(doc, '정상 사본 확인 완료, 복구 준비', 'ask-restore', true, () => {
            if (busyOp || askState || !guardSession()) return;
            restoreAsk = true;
            restoreRev = rev;
            renderSummary();
            syncUi();
          });
          summaryControls.push(askBtn);
          act.appendChild(askBtn);
        } else {
          diag.appendChild(el(doc, 'p', 'sdz-note', `마지막 정상 사본(${items.length}건)으로 복구합니다. 손상 이후의 최근 변경 내용은 사라질 수 있습니다.`));
          const cfBtn = makeBtn(doc, '복구 확정', 'confirm-restore', true, () => doRestore());
          const ccBtn = makeBtn(doc, '복구 취소', 'cancel-restore', false, () => {
            if (busyOp || askState) return;
            restoreAsk = false;
            restoreRev = null;
            if (restoreRetry && retryFn === restoreRetry) retryFn = null;
            restoreRetry = null;
            renderSummary();
            syncUi();
          });
          summaryControls.push(cfBtn, ccBtn);
          act.appendChild(cfBtn);
          act.appendChild(ccBtn);
        }
        diag.appendChild(act);
      }
      refs.summaryBox.appendChild(diag);
    }
  }

  function renderFeed() {
    if (!refs.feedList) return;
    clearNode(refs.feedList);
    feedControls = [];
    const rows = Array.isArray(feed?.rows) ? feed.rows : [];
    if (findBusy) {
      refs.feedMeta.textContent = feed
        ? `최근 추천 공고를 다시 조회하는 중입니다. (${feed.source || '기업마당'}, 기존 추천 ${rows.length}건 표시 중)`
        : '최근 추천 공고를 조회하는 중입니다. 조회 중에도 아래에서 직접 입력과 미리보기, 저장을 진행하실 수 있습니다.';
    } else if (feedStale) {
      refs.feedMeta.textContent = feed
        ? `최신 공고 조회에 실패하여 이전에 불러온 옛 추천 목록을 표시하고 있습니다(${feed.source || '기업마당'}${feed.asOf ? `, 이전 기준 ${feed.asOf}` : ''}, 추천 ${rows.length}건). 다시 시도해 주세요.`
        : `최근 추천 공고를 불러오지 못했습니다. ${feedErrMsg || '다시 시도하거나 아래 편집 칸에 직접 입력해 주세요.'}`;
    } else {
      refs.feedMeta.textContent = feed
        ? `${feed.source || '기업마당'}${feed.asOf ? `, 기준 ${feed.asOf}` : ''}, 추천 ${rows.length}건 (전체 ${Number(feed.total || rows.length)}건)`
        : '최근 공고를 조회하거나 아래 편집 칸에 직접 입력하실 수 있습니다.';
    }
    if (!rows.length) {
      refs.feedList.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          findBusy
            ? '추천 공고 목록을 불러오고 있습니다. 기다리지 않고 아래 양식에 직접 입력하실 수 있습니다.'
            : feed
              ? '조건과 일치하는 최근 추천 공고가 없습니다. 관심어를 바꾸거나 아래에 직접 입력해 주세요.'
              : feedStale
                ? '추천 공고 조회에 실패했습니다. 추천 다시 조회를 누르거나 아래에 직접 입력해 주세요.'
                : '공고 조회 단추를 눌러 최근 공고를 확인해 주세요.'
        )
      );
      return;
    }
    rows.forEach((row) => {
      const card = el(doc, 'div', 'sop-card');
      card.appendChild(el(doc, 'strong', '', String(row?.title || '')));
      const rawReason = typeof row?.reason === 'string' ? row.reason.trim() : '';
      const reasonText = rawReason
        ? /^(?:일치|최근\s*공고)|일치하는\s*단어\s*없음/.test(rawReason)
          ? rawReason.replace(/^일치\s+(?=일치)/, '')
          : `일치한 단어 ${rawReason}`
        : '';
      const dl = typeof row?.deadline === 'string' ? row.deadline.trim() : '';
      const isToday = Boolean(dl && (dl === new Date(Date.now() + 32400000).toISOString().slice(0, 10) || (today && dl === today)));
      const sub = [dl ? `마감 ${dl}${isToday ? ' (오늘 마감, 원문에서 접수 종료 시각을 별도로 확인해 주세요)' : ''}` : '', row?.period ? `기간 ${row.period}` : '', reasonText]
        .filter(Boolean)
        .join(', ');
      if (sub) card.appendChild(el(doc, 'p', 'sdz-note', sub));
      const act = el(doc, 'div', 'sdz-actions');
      const pickBtn = makeBtn(doc, '이 공고로 작성', 'pick-row', true, () => {
        if (busyOp || askState || recovery || !guardSession()) return;
        if (isDirty()) {
          openConfirm({
            msg: '저장하지 않은 편집 내용이 있습니다. 입력 내용을 초기화하고 선택한 공고를 새 항목으로 작성하시겠습니까?',
            yesLabel: '공고 전환',
            fn: () => {
              reuseReady = false;
              clonedNums = null;
              applyRowPick(row);
            },
          });
          return;
        }
        applyRowPick(row);
      });
      feedControls.push({ btn: pickBtn, kind: 'pick' });
      act.appendChild(pickBtn);
      if (row?.sourceId) {
        const openBtn = makeBtn(doc, '원문 공고 열기', 'open-row', false, () => {
          if (busyOp || askState || !guardSession()) return;
          doOpen(String(row.sourceId));
        });
        feedControls.push({ btn: openBtn, kind: 'open' });
        act.appendChild(openBtn);
      }
      card.appendChild(act);
      refs.feedList.appendChild(card);
    });
  }

  function renderSaved() {
    if (!refs.savedList) return;
    clearNode(refs.savedList);
    savedControls = [];
    refs.savedBadge.textContent = listLoaded ? `${items.length} / 30건` : '';
    if (!items.length) {
      if (listLoaded) refs.savedList.appendChild(el(doc, 'p', 'sdz-note', '이 기기에 저장된 공고 준비 자료가 아직 없습니다. 최대 30개까지 저장하고 다시 불러올 수 있습니다.'));
      return;
    }
    items.forEach((it) => {
      const f = it?.form || {};
      const card = el(doc, 'div', 'sop-card');
      card.appendChild(el(doc, 'strong', '', `${f.title || '(제목 없음)'}${it?.id === currentId ? ' [편집 중]' : ''}`));
      const dAll = Array.isArray(f.docs) ? f.docs.length : 0;
      const dDone = dAll ? f.docs.filter((d) => d?.done).length : 0;
      const meta = [
        STATUS_MAP[f.status] || '준비 중',
        f.deadline ? `마감 ${f.deadline}` : '마감 미지정',
        `서류 ${dDone}/${dAll}`,
        it?.brand ? `상호 ${it.brand}` : '',
        fmtUpdated(it?.updated) ? `수정 ${fmtUpdated(it.updated)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      card.appendChild(el(doc, 'p', 'sdz-note', meta));
      const act = el(doc, 'div', 'sdz-actions');
      const loadBtn = makeBtn(doc, recovery ? '사본 내용 보기' : '불러와 이어쓰기', 'load-item', true, () => {
        if (busyOp || askState || !guardSession()) return;
        askBeforeSwitch(
          recovery
            ? '저장하지 않은 편집 내용이 있습니다. 현재 입력을 비우고 선택한 정상 사본 내용을 확인하시겠습니까?'
            : '저장하지 않은 편집 내용이 있습니다. 현재 입력을 버리고 선택한 저장 자료를 불러오시겠습니까?',
          recovery ? '사본 보기' : '불러오기',
          () => loadSavedItem(it)
        );
      });
      savedControls.push({ btn: loadBtn, kind: 'load' });
      act.appendChild(loadBtn);
      const cloneBtn = makeBtn(doc, '숫자만 새 공고로 복제', 'clone-numbers', false, () => {
        if (busyOp || askState || recovery || !guardSession()) return;
        if (isDirty()) {
          openConfirm({
            msg: '저장하지 않은 편집 내용이 있습니다. 현재 입력을 버리고 선택한 자료의 숫자만 새 공고로 복제하시겠습니까?',
            yesLabel: '숫자 복제',
            fn: () => cloneNumbersFrom(f),
          });
          return;
        }
        cloneNumbersFrom(f);
      });
      savedControls.push({ btn: cloneBtn, kind: 'clone' });
      act.appendChild(cloneBtn);
      if (f.sourceId) {
        const openBtn = makeBtn(doc, '원문 공고 열기', 'open-saved', false, () => {
          if (busyOp || askState || !guardSession()) return;
          doOpen(String(f.sourceId));
        });
        savedControls.push({ btn: openBtn, kind: 'open' });
        act.appendChild(openBtn);
      }
      const remBtn = makeBtn(doc, '목록에서 지우기', 'remove-item', false, () => askRemoveItem(it));
      savedControls.push({ btn: remBtn, kind: 'remove' });
      act.appendChild(remBtn);
      card.appendChild(act);
      refs.savedList.appendChild(card);
    });
  }

  async function doList(manual = false, staleAction = '') {
    if (askState) return false;
    const prevId = currentId || conflictId;
    const prevRev = rev, pG = editGen, pS = snapshotInputs();
    let wasDirty = isDirty();
    const r = await callWork({ op: 'list' }, !manual);
    if (r.aborted) return false;
    if (r.blocked) {
      if (manual) setStatus('err', '화면 동기화가 끝난 뒤 다시 시도해 주세요.', () => doList(true));
      return false;
    }
    if (!r.ok) {
      if (r.code === 'RECOVERY') recovery = true;
      renderSummary();
      setStatus('err', mapWorkErr(r.code), () => doList(true));
      return false;
    }
    listLoaded = true; rL = eL = false; bT = 0;
    const chg = editGen !== pG || snapshotInputs() !== pS;
    wasDirty = !!(wasDirty || isDirty() || chg);
    const nextRev = typeof r.work.rev === 'string' ? r.work.rev : '';
    const revChanged = Boolean(prevRev && nextRev && nextRev !== prevRev);
    applyListWork(r.work, !manual && !staleAction && !prevId);
    if (prevId) {
      const found = items.find((it) => it?.id === prevId) || null;
      if (!found) {
        currentId = '';
        conflictId = '';
        staleMode = false;
        renderSaved();
        setStatus('ok', '최신 저장 목록에서 기존 항목을 찾을 수 없어 연결을 해제했습니다. 새 항목으로 저장하거나 목록에서 다른 자료를 불러올 수 있습니다.');
        return true;
      }
      if (staleAction === 'discard' && !chg) {
        conflictId = '';
        staleMode = false;
        loadSavedItem(found, true);
        setStatus('ok', '최신 저장 자료를 다시 불러왔습니다.');
        return true;
      }
      if (staleAction === 'overwrite') {
        currentId = found.id;
        conflictId = '';
        staleMode = false;
        renderSaved();
        setStatus('ok', '최신 저장 목록을 반영하고 기존 항목 덮어쓰기를 선택했습니다. 내용을 확인한 뒤 저장을 눌러 주세요.');
        return true;
      }
      if (staleAction === 'detach' || staleAction === true) {
        currentId = '';
        conflictId = '';
        staleMode = false;
        renderSaved();
        setStatus('ok', '최신 저장 목록을 반영하고 기존 항목과의 연결을 해제했습니다. 새 항목으로 저장하거나 목록에서 다시 불러올 수 있습니다.');
        return true;
      }
      if (revChanged || staleMode) {
        currentId = '';
        conflictId = found.id;
        staleMode = true;
        staleShown = false;
        renderSaved();
        setStatus('err', '저장 목록이 최신 상태로 변경되어 기존 항목 연결을 해제했습니다. 아래 단추에서 새 항목 전환, 최신 자료 다시 불러오기, 기존 항목 덮어쓰기 중 하나를 선택해 주세요.');
        return true;
      }
      if (manual) {
        if (wasDirty) {
          currentId = '';
          conflictId = '';
          staleMode = false;
          renderSaved();
          setStatus('ok', '저장 목록을 다시 읽어 기존 항목과의 연결을 해제했습니다. 새 항목으로 저장하거나 아래 저장 목록에서 다시 불러와 이어쓰실 수 있습니다.');
        } else {
          conflictId = '';
          staleMode = false;
          loadSavedItem(found, true);
          setStatus('ok', '저장 목록을 다시 읽고 선택한 자료를 최신 상태로 다시 불러왔습니다.');
        }
        return true;
      }
    }
    staleMode = false;
    conflictId = '';
    if (staleAction) {
      setStatus('ok', '최신 저장 목록을 반영했습니다. 입력 중이던 내용은 그대로 유지되었으니 확인 후 다시 저장해 주세요.');
    } else if (manual) {
      setStatus('ok', '저장 목록과 기한 안내를 최신 상태로 다시 읽었습니다.');
    } else if (!statusText && !retryFn) {
      setStatus('', '');
    } else {
      syncUi();
    }
    return true;
  }

  async function doFind(manual = false) {
    if (findBusy || (manual && (askState || ['save', 'restore', 'remove'].includes(busyOp)))) return false;
    let kw = '';
    if (refs.keywords) {
      const raw = refs.keywords.value;
      if (CTRL_ONE.test(raw) || (raw.length > 0 && !raw.trim()) || raw.trim().length > 60) {
        if (manual) {
          setStatus('err', '관심어는 단어 사이 공백을 넣을 수 있지만 공백만 입력할 수 없고, 탭이나 눈에 보이지 않는 문자 없이 60자 이내로 입력하거나 빈칸으로 둘 수 있습니다. 붙여넣은 값을 지우고 직접 입력하거나 비워 주세요.');
          return false;
        }
      } else {
        kw = raw.trim();
      }
    }
    const reqStatusSeq = statusSeq;
    const r = await callFind(kw, !manual);
    if (r.aborted) return false;
    if (r.blocked) {
      if (manual && !busyOp) setStatus('err', '다른 작업이 끝난 뒤 다시 조회해 주세요.', () => doFind(true));
      return false;
    }
    if (!r.ok) {
      feedStale = true;
      feedErrMsg = mapWorkErr(r.code);
      renderFeed();
      if (!busyOp && statusSeq === reqStatusSeq) {
        setStatus('err', feed ? `최신 공고 조회에 실패하여 이전 추천 목록을 유지합니다. ${feedErrMsg}` : feedErrMsg, () => doFind(true));
      } else {
        syncUi();
      }
      return false;
    }
    feed = r.work;
    feedStale = false;
    feedErrMsg = '';
    renderFeed();
    if (manual && !busyOp && statusSeq === reqStatusSeq) {
      setStatus('ok', '최근 추천 공고 목록을 갱신했습니다.');
    } else {
      syncUi();
    }
    return true;
  }

  async function doOpen(sourceId) {
    if (!sourceId || CTRL_ONE.test(sourceId) || askState) return;
    const r = await callWork({ op: 'open', sourceId: sourceId.trim() }, false);
    if (r.aborted) return;
    if (r.blocked) {
      setStatus('err', '다른 작업이 끝난 뒤 원문 열기를 다시 눌러 주세요.', () => doOpen(sourceId));
      return;
    }
    if (!r.ok) {
      setStatus('err', mapWorkErr(r.code), () => doOpen(sourceId));
      return;
    }
    setStatus('ok', '외부 브라우저로 원문 공고를 열었습니다. 기한과 자부담 조건을 확인해 주세요.');
  }

  async function doPreview() {
    if (busyOp || askState) return;
    const built = validateAndBuildForm();
    if (built.err) {
      setStatus('err', built.err);
      return;
    }
    const reqGen = editGen;
    const reqSnap = snapshotInputs();
    const r = await callWork({ op: 'preview', id: currentId, form: built.form }, false);
    if (r.aborted) return;
    if (r.blocked) {
      setStatus('err', '다른 작업이 끝난 뒤 미리보기를 다시 눌러 주세요.', () => doPreview());
      return;
    }
    if (!r.ok) {
      setStatus('err', mapWorkErr(r.code), ['BUSY', 'UNAVAILABLE'].includes(r.code) ? () => doPreview() : null);
      return;
    }
    if (editGen !== reqGen || snapshotInputs() !== reqSnap) {
      invalidateAnalysis();
      setStatus('err', '계산 중 입력 내용이 바뀌어 이전 결과를 비웠습니다. 미리보기를 다시 눌러 주세요.');
      return;
    }
    analysis = {
      text: String(r.work.text || ''),
      draft: String(r.work.draft || ''),
      marketing: String(r.work.marketing || ''),
      issues: Array.isArray(r.work.issues) ? r.work.issues.map(String) : [],
    };
    analysisGen = reqGen;
    analysisSnap = reqSnap;
    syncAnalysisDom();
    setStatus('ok', '손익 계산과 복사용 초안을 새로 생성했습니다. 아래 출력 칸에서 바로 확인하고 복사할 수 있습니다.');
    revealAndFocus(refs.outBox, refs.outText);
  }

  async function doSave() {
    if (busyOp || askState) return;
    if (!recovery && !staleMode && !listLoaded) {
      setStatus('err', '저장 목록을 불러오지 못해 아직 저장할 수 없습니다. 저장 목록을 다시 읽은 뒤 저장해 주세요.');
      return;
    }
    if (recovery) {
      setStatus('err', '복구 전에는 새로 저장할 수 없습니다. 상단 안내에서 정상 사본을 확인한 뒤 복구를 먼저 진행해 주세요.');
      return;
    }
    if (staleMode) {
      setStatus('err', '저장 목록 변경 충돌을 먼저 해결해 주세요. 상단 안내에서 처리 방식을 선택해 주세요.');
      revealAndFocus(refs.staleBox, refs.staleKeepBtn);
      return;
    }
    if (!currentId && items.length >= 30) {
      setStatus('err', mapWorkErr('FULL'));
      return;
    }
    if (typeof refs.docDraft?.value === 'string' && refs.docDraft.value.trim()) {
      setStatus('err', '미등록 필요 서류가 남아 있습니다. 서류 추가를 눌러 등록하거나 입력 칸을 비운 뒤 저장해 주세요.');
      refs.docDraft.focus?.();
      return;
    }
    const built = validateAndBuildForm();
    if (built.err) {
      setStatus('err', built.err);
      return;
    }
    const reqId = currentId;
    const reqGen = editGen;
    const reqSnap = snapshotInputs();
    const r = await callWork({ op: 'save', id: reqId, rev, form: built.form }, false);
    if (r.aborted) return;
    if (r.blocked) {
      setStatus('err', '다른 작업이 끝난 뒤 저장을 다시 눌러 주세요.', () => doSave());
      return;
    }
    if (!r.ok) {
      if (r.code === 'STALE') {
        if (currentId) {
          conflictId = currentId;
          currentId = '';
          renderSaved();
        }
        staleMode = true;
        staleShown = false;
      }
      if (r.code === 'RECOVERY') {
        recovery = true;
        renderSummary();
      }
      setStatus('err', mapWorkErr(r.code), ['BUSY', 'UNAVAILABLE'].includes(r.code) ? () => doSave() : null);
      return;
    }
    listLoaded = true;
    staleMode = false;
    conflictId = '';
    userActed = true;
    applyListWork(r.work, false);
    const listItems = Array.isArray(r.work.items) ? r.work.items : [];
    const saved = (reqId && listItems.find((it) => it?.id === reqId)) || listItems[0] || null;
    if (saved && !r.work.recovery) {
      if (editGen === reqGen && snapshotInputs() === reqSnap) {
        loadSavedItem(saved, true);
      } else {
        currentId = String(saved.id || '');
        renderSaved();
      }
    }
    setStatus('ok', `이 기기에 저장했습니다. (보관 ${items.length} / 30건)`);
  }

  async function doRestore(expectedRev = restoreRev) {
    if (busyOp || askState) return;
    if (!recovery || !restoreAsk || expectedRev == null || expectedRev !== rev) {
      if (restoreRetry && retryFn === restoreRetry) retryFn = null;
      restoreRetry = null;
      if (recovery && restoreAsk && expectedRev !== rev) {
        restoreAsk = false;
        restoreRev = null;
        renderSummary();
        setStatus('err', '복구 대상 판 정보가 변경되었습니다. 정상 사본을 다시 확인한 뒤 복구를 진행해 주세요.');
        return;
      }
      syncUi();
      return;
    }
    const reqRev = rev;
    const r = await callWork({ op: 'restore', rev: reqRev }, false);
    if (r.aborted) return;
    if (r.blocked) {
      restoreRetry = () => doRestore(reqRev);
      setStatus('err', '다른 작업이 끝난 뒤 복구를 다시 시도해 주세요.', restoreRetry);
      return;
    }
    if (!r.ok) {
      if (r.code === 'STALE') {
        if (currentId) {
          conflictId = currentId;
          currentId = '';
          renderSaved();
        }
        staleMode = true;
        staleShown = false;
      }
      restoreRetry = ['BUSY', 'UNAVAILABLE'].includes(r.code) ? () => doRestore(reqRev) : null;
      setStatus('err', mapWorkErr(r.code), restoreRetry);
      return;
    }
    listLoaded = true;
    restoreAsk = false;
    restoreRev = null;
    restoreRetry = null;
    staleMode = false;
    conflictId = '';
    applyListWork(r.work, false);
    setStatus('ok', '마지막 정상 사본으로 복구했습니다. 내용을 확인한 뒤 이어서 저장할 수 있습니다.');
  }

  async function doCopy(field, label, area) {
    if (busyOp || askState) return;
    const info = guardSession();
    if (!info || !info.active) return;
    if (!analysis || analysisGen !== editGen || analysisSnap !== snapshotInputs()) {
      invalidateAnalysis();
      setStatus('err', '입력 내용이 변경되어 이전 결과를 복사할 수 없습니다. 미리보기를 다시 실행해 주세요.');
      return;
    }
    const val = String(analysis[field] || '');
    if (!val) {
      setStatus('err', `복사할 ${label} 결과가 없습니다. 미리보기를 먼저 실행해 주세요.`);
      return;
    }
    const clip = globalThis.navigator?.clipboard?.writeText
      ? globalThis.navigator.clipboard
      : doc.defaultView?.navigator?.clipboard?.writeText
        ? doc.defaultView.navigator.clipboard
        : null;
    if (!clip) {
      area?.focus?.();
      area?.select?.();
      setStatus('err', `클립보드 기능을 사용할 수 없습니다. 아래 읽기 전용 ${label} 칸을 직접 선택해 복사해 주세요.`);
      return;
    }
    const myEpoch = epoch, reqStamp = info.stamp, reqVer = info.version;
    busyOp = 'copy';
    syncUi();
    try {
      await clip.writeText(val);
      if (!hasBound || myEpoch !== epoch) return;
      const after = guardSession();
      if (!after || after.stamp !== reqStamp || after.version !== reqVer || !after.active) return;
      setStatus('ok', `${label} 텍스트를 복사했습니다.`);
    } catch {
      if (!hasBound || myEpoch !== epoch) return;
      const after = guardSession();
      if (!after || after.stamp !== reqStamp || after.version !== reqVer || !after.active) return;
      area?.focus?.();
      area?.select?.();
      setStatus('err', `클립보드 복사에 실패했습니다. 아래 읽기 전용 ${label} 칸을 직접 선택해 복사해 주세요.`);
    } finally {
      const fin = hasBound && myEpoch === epoch ? guardSession() : null;
      if (hasBound && myEpoch === epoch) {
        busyOp = '';
        if (fin) syncUi();
      }
    }
  }

  function addDoc() {
    if (busyOp || isFormEditBlocked() || !guardSession()) return;
    if (docs.length >= 12) {
      setStatus('err', '필요 서류는 최대 12개까지 추가할 수 있습니다.');
      return;
    }
    const raw = refs.docDraft.value;
    if (CTRL_ONE.test(raw) || !raw.trim() || raw.trim().length > 60) {
      setStatus('err', '추가할 서류 이름은 단어 사이 공백을 넣을 수 있지만 공백만 입력할 수 없고, 탭이나 눈에 보이지 않는 문자 없이 1~60자로 입력해야 합니다. 붙여넣은 값을 지우고 직접 입력해 주세요.');
      return;
    }
    docs.push({ name: raw.trim(), done: false });
    refs.docDraft.value = '';
    userActed = true;
    invalidateAnalysis();
    renderDocs();
    setStatus('ok', '서류 항목을 추가했습니다.');
  }

  const cEp = () => { if (sEp !== epoch) { sEp = epoch; rL = rF = eL = eF = false; bT = 0; sF = null; fAt = 0; fK = ''; } }, fExp = () => (cEp(), !!(feedStale || !feed || !fAt || fK !== kDay() || Date.now() - fAt >= 3e5)), wList = () => (cEp(), (!listLoaded || rL) && !eL), wFind = () => (cEp(), !eF && !findBusy && ((!feed && !feedStale && !feedErrMsg) || rF)), wWork = () => wList() || (listLoaded && !eL && wFind());
  async function runAutoBoot(fromRetry = false) {
    cEp();
    if (fromRetry) { if (eL || !listLoaded) rL = true; if (eF || fExp()) rF = true; eL = eF = false; bT = 0; }
    if (!hasBound || busyOp || askState) return;
    const info = guardSession();
    if (!info || !info.active) return;
    if (info.busy) {
      scheduleBoot(70);
      return;
    }
    booted = true;
    const pDay = today;
    if (wList()) {
      rL = false;
      const ok = await doList(false);
      if (!hasBound) return;
      if (!ok) {
        if (!listLoaded && !statusText && bT++ < 2) {
          booted = false;
          const cur = guardSession();
          if (cur && cur.active) scheduleBoot(90);
          return;
        }
        if (guardSession()?.active) eL = true; else rL = true;
        if (!fromRetry) retryFn = () => runAutoBoot(true);
        syncUi();
        return;
      }
    }
    if (feed && (fExp() || (pDay && today && today !== pDay))) rF = true;
    const cur = guardSession();
    if (!cur || !cur.active) return;
    if (cur.busy) { scheduleBoot(70); return; }
    if (listLoaded && !eL && wFind()) { rF = false; void doFind(false).then((ok) => { if (ok && feed && !feedErrMsg) { fAt = Date.now(); fK = kDay(); } else if (hasBound && guardSession()?.active) eF = true; }); }
  }

  function scheduleBoot(delay = 50) {
    if (!hasBound || bootTimer !== null || !wWork()) return;
    const myEpoch = epoch;
    bootTimer = setTimeout(() => {
      bootTimer = null;
      if (!hasBound || myEpoch !== epoch) return;
      const cur = guardSession();
      if (!cur || !cur.active) return;
      if (cur.busy || busyOp) {
        scheduleBoot(70);
        return;
      }
      if (!listLoaded) {
        booted = false;
        runAutoBoot(false);
      } else if (wWork()) {
        void runAutoBoot(false);
      }
    }, delay);
  }

  function syncUi() {
    cEp(); if (feed !== sF) { sF = feed; if (feed && !feedErrMsg) { fAt = Date.now(); fK = kDay(); rF = eF = false; } else if (!feed) { fAt = 0; fK = ''; } }
    if (analysis !== sA) { sA = analysis; aId = analysis ? currentId : ''; } else if (analysis && !aId && currentId) aId = currentId;
    if (analysis && aId && currentId !== aId) { sA = null; aId = ''; invalidateAnalysis(); }
    if (!root || !refs.statusBox) return;
    const info = readInfo();
    const inactive = !info.active;
    const asking = Boolean(askState);
    const mutating = busyOp === 'save' || busyOp === 'restore' || busyOp === 'remove';
    const workBusy = Boolean(busyOp);
    const locked = Boolean(inactive || workBusy);
    const otherLocked = Boolean(locked || asking);
    const formInputLocked = Boolean(inactive || mutating || asking || recovery);
    const feedInputLocked = Boolean(inactive || mutating || asking || findBusy);

    const liveMsg = workBusy
      ? BUSY_TEXT[busyOp] || '작업을 처리하는 중입니다.'
      : statusText || (findBusy ? BUSY_TEXT.find : '');
    refs.statusBox.hidden = !liveMsg && !retryFn;
    refs.statusText.textContent = liveMsg || '';
    if (!workBusy && statusText && tone) refs.statusBox.setAttribute('data-tone', tone);
    else refs.statusBox.removeAttribute?.('data-tone');
    refs.retryBtn.hidden = Boolean(workBusy || !retryFn);
    refs.retryBtn.disabled = otherLocked;

    if (refs.actionStatus) {
      const actMsg = workBusy ? BUSY_TEXT[busyOp] || '작업을 처리하는 중입니다.' : statusText;
      refs.actionStatus.hidden = !actMsg;
      refs.actionStatus.textContent = actMsg || '';
      if (!workBusy && statusText && tone) refs.actionStatus.setAttribute('data-tone', tone);
      else refs.actionStatus.removeAttribute?.('data-tone');
    }

    const hasConflictTarget = Boolean(currentId || conflictId);
    refs.staleBox.hidden = !staleMode;
    if (staleMode) {
      refs.staleKeepBtn.textContent = hasConflictTarget
        ? '입력 유지, 기존 연결 해제 후 새 항목으로 전환'
        : '입력 유지하고 최신 목록 반영';
      if (refs.staleOverwriteBtn) refs.staleOverwriteBtn.hidden = !hasConflictTarget;
      refs.staleDropBtn.textContent = hasConflictTarget
        ? '현재 입력 버리고 최신 저장본 다시 불러오기'
        : '입력 비우고 최신 목록 다시 읽기';
    }

    refs.confirmBox.hidden = !askState;
    if (askState) {
      refs.confirmMsg.textContent = askState.msg;
      refs.confirmYes.textContent = askState.yesLabel || '계속 진행';
    }

    const modeLabel = recovery
      ? currentId
        ? '정상 사본 조회 중 (복구 전 편집 잠금)'
        : '복구 대기 중 (편집 잠금)'
      : currentId
        ? '저장된 항목 이어쓰기 중'
        : reuseReady
          ? '이전 숫자 복제 후 새 공고 작성 중'
          : '새 공고 작성 중';
    refs.editMode.textContent = `${modeLabel}${curSourceId ? ' (추천 공고 연결됨)' : ' (직접 입력)'}${isDirty() ? ', 미저장 변경 있음' : ''}`;
    refs.openCurBtn.hidden = !curSourceId;
    refs.clearSrcBtn.hidden = !curSourceId;
    refs.cloneCurBtn.hidden = !currentId;

    const validAnalysis = Boolean(analysis && analysisGen === editGen && analysisSnap === snapshotInputs());
    if (refs.outBadge) {
      refs.outBadge.textContent = busyOp === 'preview' ? '계산 중' : validAnalysis ? '최신 입력 기준 결과' : '미리보기 필요';
    }
    const copyOk = Boolean(!otherLocked && validAnalysis);
    refs.copyTextBtn.disabled = !copyOk || !analysis?.text;
    refs.copyDraftBtn.disabled = !copyOk || !analysis?.draft;
    refs.copyMktBtn.disabled = !copyOk || !analysis?.marketing;
    refs.saveBtn.disabled = Boolean(otherLocked || recovery || staleMode || !listLoaded || (!currentId && items.length >= 30));

    if (refs.keywords) refs.keywords.disabled = feedInputLocked;
    if (refs.findBtn) refs.findBtn.disabled = feedInputLocked;
    if (refs.retryFindBtn) {
      refs.retryFindBtn.hidden = Boolean(!feedStale || findBusy);
      refs.retryFindBtn.disabled = feedInputLocked;
    }

    [refs.title, refs.deadline, refs.status, refs.goal, refs.plan, refs.docDraft].forEach((inp) => {
      if (inp) inp.disabled = formInputLocked;
    });
    NUM_FIELDS.forEach(([k]) => {
      if (refs[k]) refs[k].disabled = formInputLocked;
    });
    docControls.forEach(({ chk, nameInp, delBtn }) => {
      if (chk) chk.disabled = formInputLocked;
      if (nameInp) nameInp.disabled = formInputLocked;
      if (delBtn) delBtn.disabled = Boolean(otherLocked || recovery);
    });
    feedControls.forEach(({ btn, kind }) => {
      if (btn) btn.disabled = kind === 'pick' ? Boolean(otherLocked || recovery) : otherLocked;
    });
    savedControls.forEach(({ btn, kind }) => {
      if (btn) btn.disabled = kind === 'clone' || kind === 'remove' ? Boolean(otherLocked || recovery) : otherLocked;
    });
    summaryControls.forEach((btn) => {
      if (btn) btn.disabled = otherLocked;
    });

    [refs.reloadBtn, refs.openCurBtn, refs.previewBtn, refs.staleKeepBtn, refs.staleOverwriteBtn, refs.staleDropBtn].forEach((b) => {
      if (b) b.disabled = otherLocked;
    });
    [refs.newBtn, refs.clearSrcBtn, refs.cloneCurBtn, refs.resetBtn, refs.addDocBtn].forEach((b) => {
      if (b) b.disabled = Boolean(otherLocked || recovery);
    });
    [refs.confirmYes, refs.confirmNo].forEach((b) => {
      if (b) b.disabled = locked;
    });

    if (askState && !confirmShown) {
      confirmShown = true;
      revealAndFocus(refs.confirmBox, refs.confirmYes);
    } else if (!askState) {
      confirmShown = false;
    }
    if (staleMode && !staleShown && !askState) {
      staleShown = true;
      revealAndFocus(refs.staleBox, refs.staleKeepBtn);
    } else if (!staleMode) {
      staleShown = false;
    }
  }

  function buildDom() {
    root = el(doc, 'section', 'sst-box sop-root');
    root.id = 'solio-opportunity';
    root.setAttribute('data-opp', 'root');
    ['click', 'input', 'change'].forEach((ev) => {
      root.addEventListener?.(ev, (e) => e?.stopPropagation?.());
    });

    const head = el(doc, 'div', 'sst-row');
    head.appendChild(el(doc, 'strong', '', '솔리오 사업 기회 도구'));
    const headRight = el(doc, 'div', 'sdz-actions');
    refs.headBadge = el(doc, 'span', 'sst-badge', '목록 준비 중');
    refs.reloadBtn = makeBtn(doc, '목록 다시 읽기', 'reload-list', false, () => doList(true));
    headRight.appendChild(refs.headBadge);
    headRight.appendChild(refs.reloadBtn);
    head.appendChild(headRight);
    root.appendChild(head);

    refs.statusBox = el(doc, 'div', 'sst-box sop-status');
    refs.statusBox.setAttribute('role', 'status');
    refs.statusBox.setAttribute('aria-live', 'polite');
    refs.statusBox.setAttribute('data-opp', 'status');
    refs.statusBox.hidden = true;
    refs.statusText = el(doc, 'p', 'sdz-note', '');
    refs.retryBtn = makeBtn(doc, '다시 시도', 'retry', false, () => {
      const fn = retryFn;
      if (fn && !busyOp) fn();
    });
    refs.statusBox.appendChild(refs.statusText);
    refs.statusBox.appendChild(refs.retryBtn);
    root.appendChild(refs.statusBox);

    refs.staleBox = el(doc, 'div', 'sst-box');
    refs.staleBox.tabIndex = -1;
    refs.staleBox.hidden = true;
    refs.staleBox.appendChild(el(doc, 'p', 'sdz-note', '저장 목록이 최신 상태로 변경되었습니다. 편집 중인 내용이 기존 자료를 덮어쓰지 않도록 아래에서 처리 방식을 선택해 주세요.'));
    const staleAct = el(doc, 'div', 'sdz-actions');
    refs.staleKeepBtn = makeBtn(doc, '입력 유지하고 최신 목록 반영', 'resolve-stale', true, () => {
      if (busyOp || askState || !guardSession()) return;
      doList(true, currentId || conflictId ? 'detach' : 'sync');
    });
    refs.staleOverwriteBtn = makeBtn(doc, '현재 입력으로 기존 항목 덮어쓰기 선택', 'overwrite-stale', false, () => {
      if (busyOp || askState || !guardSession()) return;
      if (!(currentId || conflictId)) return;
      openConfirm({
        msg: '최신 저장 자료 대신 현재 화면에 입력한 내용으로 기존 항목을 덮어쓰도록 선택하시겠습니까?',
        yesLabel: '덮어쓰기 선택',
        fn: () => doList(true, 'overwrite'),
      });
    });
    refs.staleDropBtn = makeBtn(doc, '현재 입력 버리고 최신 저장본 다시 불러오기', 'discard-stale', false, () => {
      if (busyOp || askState || !guardSession()) return;
      const hasTarget = Boolean(currentId || conflictId);
      if (hasTarget && !isDirty()) {
        doList(true, 'discard');
        return;
      }
      openConfirm({
        msg: hasTarget
          ? '현재 입력 중인 내용을 버리고 최신 저장 자료를 다시 불러오시겠습니까?'
          : '현재 입력 중인 내용을 폐기하고 최신 저장 목록 상태로 초기화하시겠습니까?',
        yesLabel: hasTarget ? '다시 불러오기' : '입력 폐기',
        fn: async () => {
          if (hasTarget) {
            await doList(true, 'discard');
          } else {
            resetToBlankForm(true);
            await doList(true);
          }
        },
      });
    });
    staleAct.appendChild(refs.staleKeepBtn);
    staleAct.appendChild(refs.staleOverwriteBtn);
    staleAct.appendChild(refs.staleDropBtn);
    refs.staleBox.appendChild(staleAct);
    root.appendChild(refs.staleBox);

    refs.confirmBox = el(doc, 'div', 'sst-box');
    refs.confirmBox.tabIndex = -1;
    refs.confirmBox.setAttribute('data-opp', 'confirm-box');
    refs.confirmBox.hidden = true;
    refs.confirmMsg = el(doc, 'p', 'sdz-note', '');
    const cAct = el(doc, 'div', 'sdz-actions');
    refs.confirmYes = makeBtn(doc, '계속 진행', 'confirm-yes', true, () => {
      const cur = askState;
      askState = null;
      syncUi();
      if (cur?.fn) cur.fn();
    });
    refs.confirmNo = makeBtn(doc, '계속 편집', 'confirm-no', false, () => {
      askState = null;
      syncUi();
    });
    cAct.appendChild(refs.confirmYes);
    cAct.appendChild(refs.confirmNo);
    refs.confirmBox.appendChild(refs.confirmMsg);
    refs.confirmBox.appendChild(cAct);
    root.appendChild(refs.confirmBox);

    refs.summaryBox = el(doc, 'div', 'sst-box');
    refs.summaryBox.appendChild(el(doc, 'p', 'sdz-note', '기한 알림과 미완료 항목을 확인하고 있습니다.'));
    root.appendChild(refs.summaryBox);

    const recFold = el(doc, 'details', 'sop-fold');
    recFold.open = true;
    const recSum = el(doc, 'summary');
    recSum.appendChild(el(doc, 'span', '', NEON.recTitle));
    recSum.appendChild(el(doc, 'span', 'sst-badge', '최근 일부 조회'));
    recFold.appendChild(recSum);
    const recPad = el(doc, 'div', 'sop-pad');
    recPad.appendChild(el(doc, 'p', 'sdz-note', NEON.recBody));
    const kwLabel = el(doc, 'label', 'sst-field');
    kwLabel.appendChild(el(doc, 'span', '', '지역, 관심어 추가 검색 (선택, 최대 60자)'));
    refs.keywords = el(doc, 'input', 'sdz-input');
    refs.keywords.type = 'text';
    refs.keywords.name = 'keywords';
    refs.keywords.maxLength = 60;
    refs.keywords.placeholder = '예: 서울, 식품, 박람회 (비워 두면 기본 추천)';
    kwLabel.appendChild(refs.keywords);
    recPad.appendChild(kwLabel);
    const recAct = el(doc, 'div', 'sdz-actions');
    refs.findBtn = makeBtn(doc, '공고 조회', 'find', true, () => doFind(true));
    refs.retryFindBtn = makeBtn(doc, '추천 다시 조회', 'retry-find', false, () => doFind(true));
    refs.retryFindBtn.hidden = true;
    refs.newBtn = makeBtn(doc, '새 공고 직접 입력', 'new-form', false, () => {
      if (isFormEditBlocked()) return;
      askBeforeSwitch('저장하지 않은 편집 내용이 있습니다. 입력을 비우고 새 공고 직접 입력을 시작하시겠습니까?', '입력 비우기', () => resetToBlankForm(false));
    });
    recAct.appendChild(refs.findBtn);
    recAct.appendChild(refs.retryFindBtn);
    recAct.appendChild(refs.newBtn);
    recPad.appendChild(recAct);
    refs.feedMeta = el(doc, 'p', 'sdz-note', '최근 추천 공고를 불러오는 중입니다.');
    refs.feedList = el(doc, 'div', 'sop-scroll');
    recPad.appendChild(refs.feedMeta);
    recPad.appendChild(refs.feedList);
    recFold.appendChild(recPad);
    root.appendChild(recFold);

    const saveFold = el(doc, 'details', 'sop-fold');
    saveFold.open = true;
    const saveSum = el(doc, 'summary');
    saveSum.appendChild(el(doc, 'span', '', NEON.saveTitle));
    refs.savedBadge = el(doc, 'span', 'sst-badge', '0 / 30건');
    saveSum.appendChild(refs.savedBadge);
    saveFold.appendChild(saveSum);
    const savePad = el(doc, 'div', 'sop-pad');
    savePad.appendChild(el(doc, 'p', 'sdz-note', `${NEON.saveBody} 보관 한도는 최대 30개이며 기존 자료를 불러와 수정하거나 목록에서 지울 수 있습니다.`));
    refs.savedList = el(doc, 'div', 'sop-scroll');
    savePad.appendChild(refs.savedList);
    saveFold.appendChild(savePad);
    root.appendChild(saveFold);

    const editBox = el(doc, 'div', 'sst-box');
    const editTop = el(doc, 'div', 'sst-row');
    refs.editMode = el(doc, 'strong', '', '새 공고 작성 중');
    const editTopAct = el(doc, 'div', 'sdz-actions');
    refs.openCurBtn = makeBtn(doc, '연결된 원문 공고 열기', 'open-current', false, () => doOpen(curSourceId));
    refs.clearSrcBtn = makeBtn(doc, '직접 입력으로 전환', 'clear-source', false, () => {
      if (busyOp || isFormEditBlocked() || !guardSession()) return;
      curSourceId = '';
      userActed = true;
      invalidateAnalysis();
      setStatus('ok', '공고 연결을 해제하고 직접 입력 상태로 전환했습니다.');
    });
    refs.cloneCurBtn = makeBtn(doc, '현재 숫자만 새 공고로 복제', 'clone-current', false, () => {
      if (busyOp || isFormEditBlocked() || !guardSession()) return;
      const curNums = {};
      NUM_FIELDS.forEach(([k, , , min, max]) => {
        const s = refs[k].value.trim();
        curNums[k] = /^(?:0|[1-9]\d*)$/.test(s) ? normNum(Number(s), min, max) : null;
      });
      if (isDirty()) {
        openConfirm({
          msg: '수정 중인 내용을 저장하지 않고 현재 숫자만 새 공고로 복제하시겠습니까?',
          yesLabel: '숫자 복제',
          fn: () => cloneNumbersFrom(curNums),
        });
        return;
      }
      cloneNumbersFrom(curNums);
    });
    refs.resetBtn = makeBtn(doc, '입력 초기화', 'reset-form', false, () => {
      if (isFormEditBlocked()) return;
      askBeforeSwitch('입력 중인 내용을 모두 폐기하고 빈 양식으로 초기화하시겠습니까?', '입력 폐기', () => resetToBlankForm(false));
    });
    editTopAct.appendChild(refs.openCurBtn);
    editTopAct.appendChild(refs.clearSrcBtn);
    editTopAct.appendChild(refs.cloneCurBtn);
    editTopAct.appendChild(refs.resetBtn);
    editTop.appendChild(refs.editMode);
    editTop.appendChild(editTopAct);
    editBox.appendChild(editTop);

    const onFieldEdit = () => {
      if (isFormEditBlocked() || !guardSession()) return;
      userActed = true;
      invalidateAnalysis();
      syncUi();
    };

    const baseGrid = el(doc, 'div', 'sst-grid');
    const titleField = el(doc, 'label', 'sst-field');
    titleField.appendChild(el(doc, 'span', '', '공고 제목 (필수, 160자 이내)'));
    refs.title = el(doc, 'input', 'sdz-input');
    refs.title.type = 'text';
    refs.title.name = 'title';
    refs.title.maxLength = 160;
    refs.title.placeholder = '추천 공고를 선택하거나 직접 입력';
    refs.title.addEventListener('input', onFieldEdit);
    titleField.appendChild(refs.title);
    baseGrid.appendChild(titleField);

    const dlField = el(doc, 'label', 'sst-field');
    dlField.appendChild(el(doc, 'span', '', '마감일 (선택, YYYY-MM-DD)'));
    refs.deadline = el(doc, 'input', 'sdz-input');
    refs.deadline.type = 'text';
    refs.deadline.name = 'deadline';
    refs.deadline.maxLength = 10;
    refs.deadline.placeholder = '예: 2026-12-31 또는 비움';
    refs.deadline.addEventListener('input', onFieldEdit);
    dlField.appendChild(refs.deadline);
    baseGrid.appendChild(dlField);

    const stField = el(doc, 'label', 'sst-field');
    stField.appendChild(el(doc, 'span', '', '진행 상태'));
    refs.status = el(doc, 'select', 'sdz-select');
    refs.status.name = 'status';
    Object.entries(STATUS_MAP).forEach(([val, txt]) => {
      const opt = el(doc, 'option', '', txt);
      opt.value = val;
      refs.status.appendChild(opt);
    });
    refs.status.value = 'active';
    refs.status.addEventListener('change', onFieldEdit);
    stField.appendChild(refs.status);
    baseGrid.appendChild(stField);
    editBox.appendChild(baseGrid);

    const calcBox = el(doc, 'div', 'sop-card');
    calcBox.appendChild(el(doc, 'strong', '', NEON.calcTitle));
    calcBox.appendChild(el(doc, 'p', 'sdz-note', `${NEON.calcBody} 비용 칸을 비워 두면 미입력 상태로 처리되며 0원 입력과 구분됩니다.`));
    calcBox.appendChild(el(doc, 'p', 'sdz-note', '자동 저장되지 않으므로 다른 메뉴로 가기 전 기기에 저장하지 않으면 작성한 내용이 사라집니다.'));
    const numGrid = el(doc, 'div', 'sst-grid');
    NUM_FIELDS.forEach(([key, label, ph]) => {
      const cell = el(doc, 'label', 'sst-field');
      cell.appendChild(el(doc, 'span', '', label));
      const inp = el(doc, 'input', 'sdz-input');
      inp.type = 'text';
      inp.name = key;
      inp.inputMode = 'numeric';
      inp.maxLength = 10;
      inp.placeholder = ph;
      inp.addEventListener('input', onFieldEdit);
      refs[key] = inp;
      cell.appendChild(inp);
      numGrid.appendChild(cell);
    });
    calcBox.appendChild(numGrid);
    editBox.appendChild(calcBox);

    const planGrid = el(doc, 'div', 'sst-grid');
    const goalField = el(doc, 'label', 'sst-field');
    goalField.appendChild(el(doc, 'span', '', '신청 목적 (선택, 600자 이내)'));
    refs.goal = el(doc, 'textarea', 'sdz-input');
    refs.goal.name = 'goal';
    refs.goal.rows = 3;
    refs.goal.maxLength = 600;
    refs.goal.placeholder = '이번 기회에 참여해 알리고 싶은 내용과 목표';
    refs.goal.addEventListener('input', onFieldEdit);
    goalField.appendChild(refs.goal);
    planGrid.appendChild(goalField);

    const planField = el(doc, 'label', 'sst-field');
    planField.appendChild(el(doc, 'span', '', '실행 계획 (선택, 600자 이내)'));
    refs.plan = el(doc, 'textarea', 'sdz-input');
    refs.plan.name = 'plan';
    refs.plan.rows = 3;
    refs.plan.maxLength = 600;
    refs.plan.placeholder = '일정에 맞춘 상품 구성, 홍보, 운영 방안';
    refs.plan.addEventListener('input', onFieldEdit);
    planField.appendChild(refs.plan);
    planGrid.appendChild(planField);
    editBox.appendChild(planGrid);

    const docBox = el(doc, 'div', 'sop-card');
    const docHead = el(doc, 'div', 'sst-row');
    docHead.appendChild(el(doc, 'strong', '', NEON.docTitle));
    refs.docCount = el(doc, 'span', 'sst-badge', '등록 서류 0 / 12개');
    docHead.appendChild(refs.docCount);
    docBox.appendChild(docHead);
    docBox.appendChild(el(doc, 'p', 'sdz-note', NEON.docBody));
    const docAddLabel = el(doc, 'label', 'sst-field');
    docAddLabel.appendChild(el(doc, 'span', '', '필요 서류 추가 (항목당 60자 이내, 최대 12개)'));
    refs.docDraft = el(doc, 'input', 'sdz-input');
    refs.docDraft.type = 'text';
    refs.docDraft.name = 'docDraft';
    refs.docDraft.maxLength = 60;
    refs.docDraft.placeholder = '예: 사업자등록증 사본, 참가신청서';
    refs.docDraft.addEventListener('keydown', (e) => {
      if (e?.key === 'Enter') {
        e.preventDefault?.();
        addDoc();
      }
    });
    docAddLabel.appendChild(refs.docDraft);
    docBox.appendChild(docAddLabel);
    const docAddAct = el(doc, 'div', 'sdz-actions');
    refs.addDocBtn = makeBtn(doc, '서류 추가', 'add-doc', false, addDoc);
    docAddAct.appendChild(refs.addDocBtn);
    docBox.appendChild(docAddAct);
    refs.docList = el(doc, 'div', 'sop-pad');
    docBox.appendChild(refs.docList);
    editBox.appendChild(docBox);

    const mainAct = el(doc, 'div', 'sdz-actions');
    refs.previewBtn = makeBtn(doc, '손익 계산 및 초안 미리보기', 'preview', false, () => doPreview());
    refs.saveBtn = makeBtn(doc, '이 기기에 저장', 'save', true, () => doSave());
    mainAct.appendChild(refs.previewBtn);
    mainAct.appendChild(refs.saveBtn);
    editBox.appendChild(mainAct);
    refs.actionStatus = el(doc, 'p', 'sdz-note sop-status', '');
    refs.actionStatus.setAttribute('data-opp', 'action-status');
    refs.actionStatus.hidden = true;
    editBox.appendChild(refs.actionStatus);
    root.appendChild(editBox);

    const outBox = el(doc, 'div', 'sst-box');
    outBox.tabIndex = -1;
    refs.outBox = outBox;
    const outHead = el(doc, 'div', 'sst-row');
    outHead.appendChild(el(doc, 'strong', '', '계산 결과 및 복사용 초안 출력'));
    refs.outBadge = el(doc, 'span', 'sst-badge', '미리보기 필요');
    outHead.appendChild(refs.outBadge);
    outBox.appendChild(outHead);
    refs.outIssues = el(doc, 'div', 'sop-card');
    refs.outIssues.hidden = true;
    outBox.appendChild(refs.outIssues);

    const makeOutBlock = (title, name, btnText, oppKey, field) => {
      const wrap = el(doc, 'div', 'sop-card');
      const lbl = el(doc, 'label', 'sst-field');
      lbl.appendChild(el(doc, 'span', '', title));
      const area = el(doc, 'textarea', 'sdz-input');
      area.name = name;
      area.readOnly = true;
      area.rows = 4;
      area.placeholder = '손익 계산 및 초안 미리보기를 실행하면 결과가 표시됩니다.';
      lbl.appendChild(area);
      wrap.appendChild(lbl);
      const act = el(doc, 'div', 'sdz-actions');
      const btn = makeBtn(doc, btnText, oppKey, false, () => doCopy(field, title, area));
      act.appendChild(btn);
      wrap.appendChild(act);
      outBox.appendChild(wrap);
      return [area, btn];
    };

    [refs.outText, refs.copyTextBtn] = makeOutBlock('손익 계산 결과', 'analysisText', '손익 결과 복사', 'copy-text', 'text');
    [refs.outDraft, refs.copyDraftBtn] = makeOutBlock('신청서 초안', 'analysisDraft', '신청서 초안 복사', 'copy-draft', 'draft');
    [refs.outMarketing, refs.copyMktBtn] = makeOutBlock('주력 상품 소개 및 15초 영상 초안', 'analysisMarketing', '홍보 초안 복사', 'copy-marketing', 'marketing');

    const tplFold = el(doc, 'details', 'sop-fold');
    tplFold.setAttribute('data-opp', 'template-guide');
    const tplSum = el(doc, 'summary');
    tplSum.appendChild(el(doc, 'span', '', '복사용 초안 기본 문구 틀 보기'));
    tplFold.appendChild(tplSum);
    const tplPad = el(doc, 'div', 'sop-pad');
    tplPad.appendChild(el(doc, 'pre', 'sop-pre', NEON.tplDraft));
    tplPad.appendChild(el(doc, 'pre', 'sop-pre', NEON.tplPromo));
    tplFold.appendChild(tplPad);
    outBox.appendChild(tplFold);
    root.appendChild(outBox);

    cleanSnap = snapshotInputs();
    renderSaved();
    renderFeed();
    renderDocs();
    syncAnalysisDom();
    syncUi();
  }

  function render() {
    const info = guardSession();
    if (!info) return null;
    if (!hasBound) {
      if (!info.active) return null;
      hasBound = true;
      boundStamp = info.stamp;
      boundVersion = info.version; wAct = true; sEp = -1; sA = null; aId = '';
      ensureStyle();
      buildDom();
    }
    if (info.active) scheduleBoot(50);
    syncUi();
    return root;
  }

  function sync() {
    const info = guardSession();
    if (!info || !hasBound) return;
    if (!info.active && bootTimer !== null) {
      clearTimeout(bootTimer);
      bootTimer = null;
    }
    if (!info.active) wAct = false; else if (!wAct) { wAct = true; const d = kDay(); if (fExp()) rF = true; rL = true; eL = eF = false; bT = 0; if ((listLoaded || today) && today !== d) { today = d; renderSummary(); renderSaved(); } }
    if (info.active && !info.busy && wWork() && !busyOp && !askState) {
      if (bootTimer !== null) {
        clearTimeout(bootTimer);
        bootTimer = null;
      }
      scheduleBoot(20);
    }
    syncUi();
  }

  const hasUnsaved = () => Boolean(hasBound && (isDirty() || refs?.docDraft?.value?.trim?.() || askState || busyOp));
  return { render, sync, reset: dispose, dispose, hasUnsaved };
}
