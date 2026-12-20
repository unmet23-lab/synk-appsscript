function makeEl(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.setAttribute('class', className);
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function setHidden(node, hide) {
  if (!node) return;
  const flag = Boolean(hide);
  node.hidden = flag;
  if (flag) {
    node.setAttribute('hidden', '');
  } else if (typeof node.removeAttribute === 'function') {
    node.removeAttribute('hidden');
  } else if (node.attributes && typeof node.attributes === 'object') {
    delete node.attributes.hidden;
  }
}

function setDisabled(node, off) {
  if (!node) return;
  const flag = Boolean(off);
  node.disabled = flag;
  if (flag) {
    node.setAttribute('disabled', '');
  } else if (typeof node.removeAttribute === 'function') {
    node.removeAttribute('disabled');
  } else if (node.attributes && typeof node.attributes === 'object') {
    delete node.attributes.disabled;
  }
}

function clearNode(node) {
  if (!node) return;
  if (typeof node.removeChild === 'function') {
    while (node.firstChild) node.removeChild(node.firstChild);
    while (node.children && node.children.length) node.removeChild(node.children[0]);
  } else if (Array.isArray(node.children)) {
    node.children.length = 0;
  }
  node.textContent = '';
}

function listen(node, type, fn) {
  if (!node) return;
  if (typeof node.addEventListener === 'function') {
    node.addEventListener(type, fn);
  } else {
    node['on' + type] = fn;
  }
}

function fmtNum(val) {
  const num = Number(val);
  return Number.isFinite(num) ? num.toLocaleString('ko-KR') : '0';
}

function isValidDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const y = Number(str.slice(0, 4));
  const m = Number(str.slice(5, 7));
  const d = Number(str.slice(8, 10));
  if (m < 1 || m > 12 || d < 1) return false;
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const maxDay = m === 2 ? (leap ? 29 : 28) : ([4, 6, 9, 11].includes(m) ? 30 : 31);
  return d <= maxDay;
}

function findMatchingRates(rates, rawText) {
  const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  let hay = norm(rawText);
  if (!hay || !Array.isArray(rates) || !rates.length) return [];
  const byName = new Map();
  for (const item of rates) {
    if (!item || typeof item !== 'object') continue;
    const key = norm(item.product);
    if (!key || key.includes('\0')) continue;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(item);
  }
  const names = Array.from(byName.keys()).sort((a, b) => b.length - a.length);
  const matched = new Set();
  for (const name of names) {
    if (hay.includes(name)) {
      for (const item of byName.get(name)) matched.add(item);
      hay = hay.split(name).join('\0'.repeat(name.length));
    }
  }
  return rates.filter((item) => matched.has(item));
}

function resolveDeal(st, selected) {
  if (!st || !selected) return null;
  if (typeof selected === 'object' && selected.alias && selected.code) {
    const found = Array.isArray(st.book)
      ? st.book.find((b) => b && b.alias === selected.alias && b.code === selected.code)
      : null;
    return found ? { ...selected, ...found } : selected;
  }
  return null;
}

function normalizePreviewRates(rawRates) {
  if (!Array.isArray(rawRates) || rawRates.length === 0) {
    return { ok: false, msg: '불러온 가격표에 유효한 품목이 없습니다.' };
  }
  if (rawRates.length > 100) {
    return { ok: false, msg: '가격표는 최대 100행까지만 불러올 수 있습니다.' };
  }
  const clean = [];
  for (let i = 0; i < rawRates.length; i += 1) {
    const row = rawRates[i];
    const product = row && typeof row === 'object' ? String(row.product ?? '').trim() : '';
    const rawPrice = row && typeof row === 'object' ? row.price : NaN;
    const price = typeof rawPrice === 'number'
      ? rawPrice
      : (typeof rawPrice === 'string' && /^\d+(?:\.\d+)?$/.test(rawPrice.trim()) ? Number(rawPrice.trim()) : NaN);
    const unit = row && typeof row === 'object' ? String(row.unit ?? '').trim() : '';
    if (!product) return { ok: false, msg: '품목명이 비어 있는 행이 있어 불러올 수 없습니다.' };
    if (!Number.isFinite(price) || price < 0) {
      return { ok: false, msg: '단가는 0 이상의 숫자만 입력할 수 있습니다.' };
    }
    clean.push({ product, price, unit });
  }
  return { ok: true, rates: clean };
}

const rateRows = (list) => (Array.isArray(list) ? list : []).map((r) => ({ product: r.product, price: r.price, unit: r.unit }));
const sameRates = (a, b) => JSON.stringify(rateRows(a)) === JSON.stringify(rateRows(b));

function buildSupportSummary(st) {
  const deals = st && Array.isArray(st.book) ? st.book.length : 0;
  const tasks = st && Array.isArray(st.tasks) ? st.tasks.length : 0;
  const rates = st && Array.isArray(st.rates) ? st.rates.length : 0;
  const followUps = st && Array.isArray(st.attention) ? st.attention.length : 0;
  return `솔리오 지원 요약 | 거래 ${deals}건, 업무 ${tasks}건, 가격표 ${rates}건, 오늘 확인 ${followUps}건`;
}

function contentSignature(st, selected, mode) {
  if (!st) return '';
  const ratesSig = Array.isArray(st.rates)
    ? st.rates.map((r) => `${r.product}\t${r.price}\t${r.unit}`).join('\n')
    : '';
  const deal = resolveDeal(st, selected);
  const dealSig = deal
    ? `${deal.alias}\t${deal.code}\t${deal.total}\t${deal.paid}\t${deal.left}\t${deal.terms}\t${deal.due}`
    : '';
  return `${st.rev ?? ''}|${st.changed ?? ''}|${mode || ''}|${dealSig}|${ratesSig}`;
}

export function mountOfferTools({ doc, host, ctx, notify, open, live, invalidate, adopt, busy, copy }) {
  let currentSt = null;
  let currentSelected = null;
  let currentMode = '';
  let sessionToken = 0;
  let viewToken = 0;
  let pending = false;
  let copyPending = false;
  let ratesOpen = false;
  let previewRates = null;
  // 가격표 비우기: 확인을 묻는 중인지, 방금 비운 표(wiped.value, 되돌리기용으로 메모리에만 둔다), 화면을 통째로 비운 차례.
  // 다른 화면에 다녀오면 이 칸은 새로 지어지므로 비운 표는 부르는 쪽이 계정과 주문에 묶어 들고 있고, 버리는 일도 그쪽이 한다
  let clearAsked = false;
  const wiped = (ctx && ctx.wiped) || { value: null };
  let wipeToken = 0;
  let lastSig = '';
  let boundInquiryEl = null;
  const dueDrafts = new Map();
  let dynamicBtns = [];
  let adoptBtns = [];

  const isLive = () => (typeof live === 'function' ? Boolean(live()) : true);
  const isBusy = () => pending || (typeof busy === 'function' && Boolean(busy()));
  const safeNotify = (msg) => { if (isLive() && typeof notify === 'function') notify(msg); };
  const safeInvalidate = () => { if (isLive() && typeof invalidate === 'function') invalidate(); };

  clearNode(host);
  // 칸마다 위쪽 선이 앞 칸의 단추에 붙지 않게 사이를 띄운다
  host.setAttribute('style', 'display:flex;flex-direction:column;gap:12px;box-sizing:border-box;max-width:100%;overflow-wrap:anywhere;');
  setHidden(host, true);

  const ratesBox = makeEl(doc, 'div', 'sst-box');
  const ratesHead = makeEl(doc, 'div', 'sdz-actions');
  ratesHead.setAttribute('style', 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;');
  const ratesTitle = makeEl(doc, 'strong', '', '가격표');
  const ratesToggleBtn = makeEl(doc, 'button', 'sdz-btn', '가격표 펼치기');
  ratesToggleBtn.setAttribute('type', 'button');
  ratesToggleBtn.setAttribute('data-journey', 'rates-toggle');
  ratesToggleBtn.setAttribute('aria-expanded', 'false');
  ratesHead.appendChild(ratesTitle);
  ratesHead.appendChild(ratesToggleBtn);
  ratesBox.appendChild(ratesHead);

  const ratesBody = makeEl(doc, 'div', '');
  setHidden(ratesBody, true);
  const ratesList = makeEl(doc, 'div', '');
  ratesBody.appendChild(ratesList);

  const clearRow = makeEl(doc, 'div', 'sdz-actions');
  const ratesClearBtn = makeEl(doc, 'button', 'sdz-btn', '가격표 비우기');
  ratesClearBtn.setAttribute('type', 'button');
  ratesClearBtn.setAttribute('data-journey', 'rates-clear-open');
  clearRow.appendChild(ratesClearBtn);
  const clearBox = makeEl(doc, 'div', 'sst-box');
  const clearText = makeEl(doc, 'p', 'sdz-note', '');
  clearText.setAttribute('data-journey', 'rates-clear-text');
  const clearActions = makeEl(doc, 'div', 'sdz-actions');
  const ratesClearConfirmBtn = makeEl(doc, 'button', 'sdz-btn sdz-main', '비우기 확정');
  ratesClearConfirmBtn.setAttribute('type', 'button');
  ratesClearConfirmBtn.setAttribute('data-journey', 'rates-clear-confirm');
  const ratesClearCancelBtn = makeEl(doc, 'button', 'sdz-btn', '취소');
  ratesClearCancelBtn.setAttribute('type', 'button');
  ratesClearCancelBtn.setAttribute('data-journey', 'rates-clear-cancel');
  clearActions.appendChild(ratesClearConfirmBtn);
  clearActions.appendChild(ratesClearCancelBtn);
  clearBox.appendChild(clearText);
  clearBox.appendChild(clearActions);
  const undoBox = makeEl(doc, 'div', '');
  const undoText = makeEl(doc, 'p', 'sdz-note', '');
  undoText.setAttribute('data-journey', 'rates-undo-text');
  undoText.setAttribute('style', 'margin:0 0 8px;');
  const undoActions = makeEl(doc, 'div', 'sdz-actions');
  const ratesUndoBtn = makeEl(doc, 'button', 'sdz-btn', '비운 가격표 되돌리기');
  ratesUndoBtn.setAttribute('type', 'button');
  ratesUndoBtn.setAttribute('data-journey', 'rates-clear-undo');
  undoActions.appendChild(ratesUndoBtn);
  undoBox.appendChild(undoText);
  undoBox.appendChild(undoActions);
  for (const part of [clearRow, clearBox, undoBox]) {
    part.setAttribute('style', 'margin:6px 0 14px;');
    setHidden(part, true);
    ratesBody.appendChild(part);
  }

  const importGuide = makeEl(doc, 'div', 'sdz-note', '표 맨 위에 품목, 단가, 단위 제목 줄을 두고 100행까지 붙여넣어 주세요. 단가는 숫자만 적습니다. 파일은 CSV나 시트가 하나인 XLSX만 읽고, 여러 시트나 숨긴 행, 수식이 든 파일은 읽지 않습니다. 저장하면 지금 가격표 전체가 바뀌지만 이미 저장한 거래의 금액은 그대로입니다. 손님 이름이나 연락처는 넣지 마세요.');
  const ratesText = makeEl(doc, 'textarea', 'sdz-input');
  ratesText.setAttribute('aria-label', '가격표 붙여넣기(품목, 단가, 단위)');
  ratesText.setAttribute('data-journey', 'rates-text');
  ratesText.setAttribute('rows', '3');
  ratesText.setAttribute('placeholder', '품목\t단가\t단위');
  ratesText.setAttribute('style', 'box-sizing:border-box;width:100%;max-width:100%;margin:6px 0;');
  const importActions = makeEl(doc, 'div', 'sdz-actions');
  importActions.setAttribute('style', 'display:flex;flex-wrap:wrap;gap:6px;');
  const ratesReadBtn = makeEl(doc, 'button', 'sdz-btn', '붙여넣기 미리보기');
  ratesReadBtn.setAttribute('type', 'button');
  ratesReadBtn.setAttribute('data-journey', 'rates-read');
  const ratesFileBtn = makeEl(doc, 'button', 'sdz-btn', '파일 불러오기 (CSV/XLSX)');
  ratesFileBtn.setAttribute('type', 'button');
  ratesFileBtn.setAttribute('data-journey', 'rates-file');
  importActions.appendChild(ratesReadBtn);
  importActions.appendChild(ratesFileBtn);
  ratesBody.appendChild(importGuide);
  ratesBody.appendChild(ratesText);
  ratesBody.appendChild(importActions);

  const previewBox = makeEl(doc, 'div', 'sst-box');
  setHidden(previewBox, true);
  const previewSummary = makeEl(doc, 'div', 'sdz-note', '');
  const previewList = makeEl(doc, 'div', '');
  const confirmLabel = makeEl(doc, 'label', 'sdz-note');
  confirmLabel.setAttribute('style', 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;');
  const ratesConfirm = makeEl(doc, 'input', '');
  ratesConfirm.setAttribute('type', 'checkbox');
  ratesConfirm.setAttribute('data-journey', 'rates-confirm');
  const confirmSpan = makeEl(doc, 'span', '', '새 가격표로 전체 교체에 동의합니다 (기존 거래에는 소급 적용되지 않음)');
  confirmLabel.appendChild(ratesConfirm);
  confirmLabel.appendChild(confirmSpan);
  const previewActions = makeEl(doc, 'div', 'sdz-actions');
  const ratesSaveBtn = makeEl(doc, 'button', 'sdz-btn sdz-main', '가격표 전체 교체');
  ratesSaveBtn.setAttribute('type', 'button');
  ratesSaveBtn.setAttribute('data-journey', 'rates-save');
  previewActions.appendChild(ratesSaveBtn);
  previewBox.appendChild(previewSummary);
  previewBox.appendChild(previewList);
  previewBox.appendChild(confirmLabel);
  previewBox.appendChild(previewActions);
  ratesBody.appendChild(previewBox);
  ratesBox.appendChild(ratesBody);

  const recommendBox = makeEl(doc, 'div', 'sdz-note');
  setHidden(recommendBox, true);
  ratesBox.appendChild(recommendBox);
  host.appendChild(ratesBox);

  const attentionBox = makeEl(doc, 'div', 'sst-box');
  const attentionHead = makeEl(doc, 'div', 'sdz-note', '오늘 확인할 거래입니다. 미루기는 내부 확인일만 옮기고, 손님과 약속한 납기와 잔금일은 그대로 둡니다.');
  const attentionList = makeEl(doc, 'div', '');
  attentionBox.appendChild(attentionHead);
  attentionBox.appendChild(attentionList);
  host.appendChild(attentionBox);

  const pdfBox = makeEl(doc, 'div', 'sst-box');
  setHidden(pdfBox, true);
  const pdfTitle = makeEl(doc, 'strong', '', '');
  const pdfMeta = makeEl(doc, 'div', 'sdz-note', '');
  const pdfLogoRow = makeEl(doc, 'label', 'sdz-note');
  pdfLogoRow.setAttribute('style', 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px;');
  const pdfLogo = makeEl(doc, 'input', '');
  pdfLogo.setAttribute('type', 'checkbox');
  pdfLogo.setAttribute('data-journey', 'pdf-logo');
  pdfLogoRow.appendChild(pdfLogo);
  pdfLogoRow.appendChild(makeEl(doc, 'span', '', '로고 사용 (저장 시 로고 파일 선택 대화상자 열림)'));
  const pdfConfirmRow = makeEl(doc, 'label', 'sdz-note');
  pdfConfirmRow.setAttribute('style', 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:6px 0;');
  const pdfConfirm = makeEl(doc, 'input', '');
  pdfConfirm.setAttribute('type', 'checkbox');
  pdfConfirm.setAttribute('data-journey', 'pdf-confirm');
  pdfConfirmRow.appendChild(pdfConfirm);
  pdfConfirmRow.appendChild(makeEl(doc, 'span', '', '거래 별칭과 코드, 금액과 조건을 확인했습니다'));
  const pdfActions = makeEl(doc, 'div', 'sdz-actions');
  const pdfSaveBtn = makeEl(doc, 'button', 'sdz-btn sdz-main', 'PDF 저장');
  pdfSaveBtn.setAttribute('type', 'button');
  pdfSaveBtn.setAttribute('data-journey', 'pdf-save');
  pdfActions.appendChild(pdfSaveBtn);
  pdfBox.appendChild(pdfTitle);
  pdfBox.appendChild(pdfMeta);
  pdfBox.appendChild(pdfLogoRow);
  pdfBox.appendChild(pdfConfirmRow);
  pdfBox.appendChild(pdfActions);
  host.appendChild(pdfBox);

  const supportBox = makeEl(doc, 'div', 'sst-box');
  const supportNote = makeEl(doc, 'div', 'sdz-note', '');
  const supportActions = makeEl(doc, 'div', 'sdz-actions');
  const supportCopyBtn = makeEl(doc, 'button', 'sdz-btn', '지원용 개수 요약 복사');
  supportCopyBtn.setAttribute('type', 'button');
  supportCopyBtn.setAttribute('data-journey', 'support-copy');
  supportActions.appendChild(supportCopyBtn);
  supportBox.appendChild(supportNote);
  supportBox.appendChild(supportActions);
  host.appendChild(supportBox);

  function canAdoptRate() {
    return currentMode ? currentMode === 'new' : !currentSelected;
  }

  function syncDisabled() {
    const locked = isBusy();
    const adoptLocked = locked || !canAdoptRate();
    setDisabled(ratesText, locked);
    setDisabled(ratesReadBtn, locked);
    setDisabled(ratesFileBtn, locked);
    setDisabled(ratesSaveBtn, locked);
    setDisabled(ratesClearBtn, locked);
    setDisabled(ratesClearConfirmBtn, locked);
    setDisabled(ratesClearCancelBtn, locked);
    setDisabled(ratesUndoBtn, locked);
    setDisabled(pdfSaveBtn, locked);
    setDisabled(supportCopyBtn, copyPending);
    for (let i = 0; i < dynamicBtns.length; i += 1) setDisabled(dynamicBtns[i], locked);
    for (let i = 0; i < adoptBtns.length; i += 1) setDisabled(adoptBtns[i], adoptLocked);
  }

  function clearRatesPreview() {
    previewRates = null;
    clearNode(previewList);
    previewSummary.textContent = '';
    setHidden(previewBox, true);
    ratesConfirm.checked = false;
  }

  function askClear(on) {
    clearAsked = Boolean(on);
    renderClear();
  }

  function clearPreviewAndConsents(resetLogo) {
    clearRatesPreview();
    askClear(false);
    pdfConfirm.checked = false;
    if (resetLogo) pdfLogo.checked = false;
  }

  async function runSerial(taskFn, fallbackErr) {
    if (!isLive() || isBusy()) return;
    const reqSession = sessionToken;
    pending = true;
    syncDisabled();
    try {
      await taskFn(reqSession);
    } catch {
      if (isLive() && reqSession === sessionToken) {
        safeNotify(fallbackErr || '요청 처리 중 오류가 발생했습니다. 다시 시도해 주세요.');
      }
    } finally {
      pending = false;
      if (isLive()) syncDisabled();
    }
  }

  async function handleFailure(res, reqSession, cancelMsg, fallbackMsg) {
    const code = res && res.code ? String(res.code) : '';
    if (code === 'CANCELLED') {
      safeNotify(cancelMsg || '작업을 취소했습니다.');
      return;
    }
    if (code === 'STALE' || code === 'VERSION_CONFLICT') {
      clearPreviewAndConsents(false);
      safeInvalidate();
      if (ctx && typeof ctx.reload === 'function') await ctx.reload();
      if (!isLive() || reqSession !== sessionToken) return;
      safeNotify('화면이 오래되어 최신 목록을 다시 불러왔습니다. 내용을 다시 확인해 주세요.');
      return;
    }
    safeNotify(fallbackMsg || '요청을 처리하지 못했습니다. 입력 내용을 다시 확인해 주세요.');
  }

  function applyRateItem(item) {
    if (!isLive() || isBusy() || !currentSt || !canAdoptRate()) return;
    if (typeof adopt !== 'function' || adopt({ product: item.product, price: item.price, unit: item.unit }) === false) {
      return;
    }
    safeInvalidate();
  }

  function renderCatalogAndRecommend() {
    adoptBtns = [];
    clearNode(ratesList);
    clearNode(recommendBox);
    const saved = currentSt && Array.isArray(currentSt.rates) ? currentSt.rates : [];
    ratesTitle.textContent = `가격표 (${saved.length}건)`;
    ratesToggleBtn.textContent = ratesOpen ? '가격표 접기' : '가격표 펼치기';
    ratesToggleBtn.setAttribute('aria-expanded', ratesOpen ? 'true' : 'false');
    setHidden(ratesBody, !ratesOpen);

    const inquiryText = boundInquiryEl ? String(boundInquiryEl.value || '') : '';
    const matches = findMatchingRates(saved, inquiryText);
    const singleMatch = matches.length === 1 ? matches[0] : null;

    if (!saved.length) {
      ratesList.appendChild(makeEl(doc, 'div', 'sdz-note', '저장된 가격표가 없습니다. 아래에서 붙여넣거나 파일을 불러오세요.'));
    } else {
      for (let i = 0; i < saved.length; i += 1) {
        const item = saved[i];
        const isRec = singleMatch === item;
        const row = makeEl(doc, 'div', '');
        row.setAttribute('style', 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;padding:4px 0;');
        if (isRec) row.setAttribute('data-recommended', 'true');
        const unitLabel = item.unit ? ` / ${item.unit}` : '';
        const prefix = isRec ? '[추천] ' : '';
        row.appendChild(makeEl(doc, 'span', '', `${prefix}${item.product} ${fmtNum(item.price)}원${unitLabel}`));
        const useBtn = makeEl(doc, 'button', isRec ? 'sdz-btn sdz-main' : 'sdz-btn', '적용');
        useBtn.setAttribute('type', 'button');
        useBtn.setAttribute('data-journey', 'rate-use');
        listen(useBtn, 'click', () => applyRateItem(item));
        adoptBtns.push(useBtn);
        row.appendChild(useBtn);
        ratesList.appendChild(row);
      }
    }

    if (singleMatch) {
      setHidden(recommendBox, false);
      recommendBox.setAttribute('data-recommended', 'true');
      recommendBox.setAttribute('style', 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-top:6px;');
      const unitText = singleMatch.unit ? ` / ${singleMatch.unit}` : '';
      recommendBox.appendChild(makeEl(doc, 'strong', '', `문의 추천 품목: ${singleMatch.product} (${fmtNum(singleMatch.price)}원${unitText})`));
      const recBtn = makeEl(doc, 'button', 'sdz-btn sdz-main', '추천 적용');
      recBtn.setAttribute('type', 'button');
      recBtn.setAttribute('data-journey', 'rate-use');
      listen(recBtn, 'click', () => applyRateItem(singleMatch));
      adoptBtns.push(recBtn);
      recommendBox.appendChild(recBtn);
    } else if (matches.length >= 2) {
      setHidden(recommendBox, false);
      recommendBox.setAttribute('data-recommended', 'multiple');
      recommendBox.appendChild(makeEl(doc, 'span', '', `문의와 일치하는 품목이 ${matches.length}개 있습니다. 가격표를 펼쳐 직접 품목을 확인해 주세요.`));
    } else {
      setHidden(recommendBox, true);
    }
  }

  /* 저장한 표가 있으면 비우기를, 방금 비워 표가 없으면 되돌리기를 보인다 */
  function renderClear() {
    const saved = currentSt && Array.isArray(currentSt.rates) ? currentSt.rates.length : 0;
    // 새 표가 저장됐으면 앞 표를 되돌릴 자리가 아니다. 비우기 전 판을 아직 들고 있을 때는 거두지 않는다
    if (saved && wiped.value && currentSt.rev !== wiped.value.fromRev) wiped.value = null;
    if (!saved) clearAsked = false;
    const undoable = currentSt && !saved && wiped.value ? wiped.value.rates.length : 0;
    setHidden(clearRow, !saved);
    ratesClearBtn.setAttribute('aria-expanded', clearAsked ? 'true' : 'false');
    setHidden(clearBox, !clearAsked);
    clearText.textContent = clearAsked
      ? `저장한 품목 ${saved}건을 모두 비웁니다. 저장한 거래의 금액은 그대로이고, 다음 견적부터는 위쪽 견적칸에 적은 단가로 바로 계산합니다. 계속할까요?`
      : '';
    setHidden(undoBox, !undoable);
    undoText.textContent = undoable
      ? `방금 비운 가격표 ${undoable}건은 여기서 되돌릴 수 있습니다. 새 가격표를 저장하거나 앱을 닫으면 되돌릴 수 없습니다.`
      : '';
  }

  /* 누른 단추가 잠기거나 사라져 초점이 갈 곳을 잃었을 때만 같은 자리의 다음 단추로 옮긴다. 그사이 다른 곳으로 간 초점은 빼앗지 않는다 */
  function settleFocus() {
    if (!isLive()) return;
    const at = doc.activeElement;
    if (at && at !== doc.body && ![ratesClearBtn, ratesClearConfirmBtn, ratesClearCancelBtn, ratesUndoBtn].includes(at)) return;
    const next = !undoBox.hidden ? ratesUndoBtn : (clearAsked ? ratesClearConfirmBtn : ratesClearBtn);
    if (typeof next.focus === 'function') next.focus({ preventScroll: true });
  }

  function renderPreview() {
    clearNode(previewList);
    if (!previewRates || !currentSt) {
      setHidden(previewBox, true);
      return;
    }
    setHidden(previewBox, false);
    const oldRates = Array.isArray(currentSt.rates) ? currentSt.rates : [];
    const rateKey = (r) => `${String(r.product ?? '').trim()}\0${String(r.unit ?? '').trim()}`;
    const matchedOld = new Set();
    const pairedOld = new Array(previewRates.length).fill(-1);
    for (let i = 0; i < previewRates.length; i += 1) {
      const next = previewRates[i];
      const key = rateKey(next);
      for (let j = 0; j < oldRates.length; j += 1) {
        const cand = oldRates[j];
        if (matchedOld.has(j) || !cand || !String(cand.product ?? '').trim()) continue;
        if (rateKey(cand) === key && Number(cand.price) === next.price) {
          matchedOld.add(j);
          pairedOld[i] = j;
          break;
        }
      }
    }
    for (let i = 0; i < previewRates.length; i += 1) {
      if (pairedOld[i] >= 0) continue;
      const key = rateKey(previewRates[i]);
      for (let j = 0; j < oldRates.length; j += 1) {
        const cand = oldRates[j];
        if (matchedOld.has(j) || !cand || !String(cand.product ?? '').trim()) continue;
        if (rateKey(cand) === key) {
          matchedOld.add(j);
          pairedOld[i] = j;
          break;
        }
      }
    }
    let added = 0;
    let changed = 0;
    let kept = 0;
    for (let i = 0; i < previewRates.length; i += 1) {
      const next = previewRates[i];
      const prev = pairedOld[i] >= 0 ? oldRates[pairedOld[i]] : null;
      const nextUnit = next.unit ? `/${next.unit}` : '';
      let line = '';
      if (!prev) {
        added += 1;
        line = `[신규] ${next.product} ${fmtNum(next.price)}원${nextUnit}`;
      } else if (Number(prev.price) !== next.price) {
        changed += 1;
        const prevUnitStr = String(prev.unit ?? '').trim();
        const prevUnit = prevUnitStr ? `/${prevUnitStr}` : '';
        line = `[변경] ${next.product} 기존 ${fmtNum(prev.price)}원${prevUnit}, 새 값 ${fmtNum(next.price)}원${nextUnit}`;
      } else {
        kept += 1;
        line = `[유지] ${next.product} ${fmtNum(next.price)}원${nextUnit}`;
      }
      previewList.appendChild(makeEl(doc, 'div', '', line));
    }
    let removed = 0;
    for (let i = 0; i < oldRates.length; i += 1) {
      const oldItem = oldRates[i];
      const oldProd = oldItem && oldItem.product ? String(oldItem.product).trim() : '';
      if (oldProd && !matchedOld.has(i)) {
        removed += 1;
        const oldUnitStr = String(oldItem.unit ?? '').trim();
        const oldUnit = oldUnitStr ? `/${oldUnitStr}` : '';
        previewList.appendChild(makeEl(doc, 'div', 'sdz-note', `[제외 예정] ${oldProd} 기존 ${fmtNum(oldItem.price)}원${oldUnit}`));
      }
    }
    previewSummary.textContent = `지금 가격표 ${oldRates.length}건이 새 목록 ${previewRates.length}건으로 바뀝니다. 새로 생기는 품목 ${added}건, 값이 바뀌는 품목 ${changed}건, 그대로인 품목 ${kept}건, 빠지는 품목 ${removed}건입니다.`;
  }

  function renderAttention() {
    clearNode(attentionList);
    const items = currentSt && Array.isArray(currentSt.attention) ? currentSt.attention : [];
    // 확인할 거래가 없으면 「오늘 확인할 거래입니다」와 미루기 설명을 숨기고 없다는 말만 둔다(12-17 재개 화면 검수 Fable F5)
    attentionHead.hidden = !items.length;
    if (!items.length) {
      attentionList.appendChild(makeEl(doc, 'div', 'sdz-note', '오늘 확인할 거래가 없습니다.'));
      return;
    }
    for (let i = 0; i < items.length; i += 1) {
      const att = items[i];
      const row = makeEl(doc, 'div', '');
      row.setAttribute('style', 'padding:6px 0;display:flex;flex-direction:column;gap:4px;');
      const head = makeEl(doc, 'div', '', `${att.alias} (${att.code})`);
      head.setAttribute('style', 'font-weight:700;');
      row.appendChild(head);
      const reasons = Array.isArray(att.reasons) && att.reasons.length ? att.reasons : ['확인이 필요한 거래입니다.'];
      for (const why of reasons) row.appendChild(makeEl(doc, 'div', 'sdz-note', String(why)));
      // 내부 확인일이 된 거래는 까닭 줄에 날짜가 이미 있다. 같은 날짜를 두 줄로 되풀이하지 않는다
      if (!reasons.some((why) => String(why).startsWith('내부 확인일'))) {
        row.appendChild(makeEl(doc, 'div', 'sdz-note', att.due ? `내부 확인일은 ${att.due}입니다.` : '내부 확인일은 아직 정하지 않았습니다.'));
      }

      const controls = makeEl(doc, 'div', 'sdz-actions');
      controls.setAttribute('style', 'display:flex;flex-wrap:wrap;align-items:center;gap:6px;');
      const openBtn = makeEl(doc, 'button', 'sdz-btn', '열기');
      openBtn.setAttribute('type', 'button');
      openBtn.setAttribute('data-journey', 'attention-open');
      listen(openBtn, 'click', () => {
        if (!isLive() || isBusy() || !currentSt) return;
        const rec = Array.isArray(currentSt.book)
          ? currentSt.book.find((b) => b && b.alias === att.alias && b.code === att.code)
          : null;
        if (!rec) {
          safeNotify('해당 거래를 장부에서 찾을 수 없습니다.');
          return;
        }
        if (typeof open === 'function') open(rec);
      });

      const draftKey = `${att.alias}\0${att.code}`;
      const dueInput = makeEl(doc, 'input', 'sdz-input');
      dueInput.setAttribute('type', 'date');
      dueInput.setAttribute('data-journey', 'attention-due');
      dueInput.setAttribute('aria-label', `${att.alias} (${att.code}) 내부 확인일`);
      dueInput.setAttribute('placeholder', 'YYYY-MM-DD');
      dueInput.value = dueDrafts.get(draftKey) || '';
      listen(dueInput, 'input', () => {
        if (!isLive()) return;
        dueDrafts.set(draftKey, String(dueInput.value || ''));
      });

      const delayBtn = makeEl(doc, 'button', 'sdz-btn', '내부 확인일 미루기');
      delayBtn.setAttribute('type', 'button');
      delayBtn.setAttribute('data-journey', 'attention-delay');
      listen(delayBtn, 'click', () => {
        if (!isLive() || isBusy() || !currentSt) return;
        const rec = Array.isArray(currentSt.book)
          ? currentSt.book.find((b) => b && b.alias === att.alias && b.code === att.code)
          : null;
        if (!rec) {
          safeNotify('해당 거래를 장부에서 찾을 수 없습니다.');
          return;
        }
        const nextDue = String(dueInput.value || '').trim();
        if (!isValidDate(nextDue)) {
          safeNotify('미룰 내부 확인일을 유효한 YYYY-MM-DD 형식으로 입력해 주세요.');
          return;
        }
        if (isValidDate(currentSt.today) && nextDue <= currentSt.today) {
          safeNotify('내부 확인일은 오늘 이후의 미래 날짜로만 미룰 수 있습니다.');
          return;
        }
        const rawTaskId = rec.taskId !== undefined ? rec.taskId : att.taskId;
        const taskId = typeof rawTaskId === 'string' || typeof rawTaskId === 'number' ? String(rawTaskId).trim() : '';
        let hasTask = Boolean(taskId);
        if (hasTask && currentSt.tasks && typeof currentSt.tasks === 'object') {
          hasTask = Array.isArray(currentSt.tasks)
            ? currentSt.tasks.some((t) => t && String(t.id ?? t.taskId ?? '').trim() === taskId)
            : Boolean(currentSt.tasks[taskId]);
        }
        if (hasTask) {
          if (isValidDate(att.due) && nextDue <= att.due) {
            safeNotify('기존 내부 확인일보다 늦은 날짜로만 미룰 수 있습니다.');
            return;
          }
          if (isValidDate(currentSt.today)) {
            const dt = new Date(Date.UTC(
              Number(currentSt.today.slice(0, 4)),
              Number(currentSt.today.slice(5, 7)) - 1,
              Number(currentSt.today.slice(8, 10)) + 366
            ));
            const maxDue = `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
            if (nextDue > maxDue) {
              safeNotify('내부 확인일은 오늘부터 최대 366일 뒤까지만 미룰 수 있습니다.');
              return;
            }
          }
        }
        const reqRev = currentSt.rev;
        runSerial(async (reqSession) => {
          if (!isLive() || reqSession !== sessionToken || !currentSt) return;
          const res = await ctx.ask({
            op: 'postponeCase',
            rev: reqRev,
            alias: att.alias,
            code: att.code,
            due: nextDue,
            confirm: true
          });
          if (!isLive() || reqSession !== sessionToken || !currentSt) return;
          if (!res || !res.ok) {
            await handleFailure(res, reqSession, null, '내부 확인일 미루기에 실패했습니다. 다시 확인해 주세요.');
            return;
          }
          dueDrafts.delete(draftKey);
          if (typeof ctx.reload === 'function') await ctx.reload(res);
          if (!isLive() || reqSession !== sessionToken) return;
          safeNotify('내부 확인일을 미래 날짜로 미뤘습니다. 손님과 약속한 납기와 잔금일은 그대로입니다.');
        }, '내부 확인일 미루기 중 오류가 발생했습니다.');
      });

      dynamicBtns.push(openBtn, delayBtn);
      controls.appendChild(openBtn);
      controls.appendChild(dueInput);
      controls.appendChild(delayBtn);
      row.appendChild(controls);
      attentionList.appendChild(row);
    }
  }

  function renderPdfSection() {
    const prevStyle = typeof pdfMeta.getAttribute === 'function' ? String(pdfMeta.getAttribute('style') || '').trim() : '';
    if (!prevStyle.includes('white-space:pre-line')) {
      const prefix = prevStyle ? (prevStyle.endsWith(';') ? prevStyle : `${prevStyle};`) : '';
      pdfMeta.setAttribute('style', `${prefix}white-space:pre-line;`);
    }
    if (pdfMeta.style && typeof pdfMeta.style === 'object') pdfMeta.style.whiteSpace = 'pre-line';
    const deal = resolveDeal(currentSt, currentSelected);
    if (!currentSt || !deal || currentMode !== 'read') {
      pdfTitle.textContent = '';
      pdfMeta.textContent = '';
      setHidden(pdfBox, true);
      return;
    }
    setHidden(pdfBox, false);
    pdfTitle.textContent = 'PDF로 저장하기 전에 출력할 내용을 확인해 주세요';
    const fmtMoney = (val) => {
      if (val === null || val === undefined || val === '' || typeof val === 'boolean') return '확인 전';
      if (typeof val === 'number') return Number.isFinite(val) ? `${fmtNum(val)}원` : '확인 전';
      const s = String(val).trim();
      if (!s) return '확인 전';
      const n = Number(s);
      return Number.isFinite(n) ? `${fmtNum(n)}원` : s;
    };
    const fmtVal = (val, fallback) => {
      if (val === null || val === undefined || typeof val === 'boolean') return fallback;
      const s = String(val).trim();
      return s || fallback;
    };
    const fmtCount = (val, fallback) => {
      if (val === null || val === undefined || val === '' || typeof val === 'boolean') return fallback;
      if (typeof val === 'number') return Number.isFinite(val) ? `${fmtNum(val)}회` : fallback;
      const s = String(val).trim();
      if (!s) return fallback;
      const n = Number(s);
      return Number.isFinite(n) ? `${fmtNum(n)}회` : s;
    };
    const fmtQty = (val) => {
      if (val === null || val === undefined || val === '' || typeof val === 'boolean') return '확인 전';
      if (typeof val === 'number') return Number.isFinite(val) ? fmtNum(val) : '확인 전';
      const s = String(val).trim();
      if (!s) return '확인 전';
      const n = Number(s);
      return Number.isFinite(n) ? fmtNum(n) : s;
    };
    const facts = deal.facts && typeof deal.facts === 'object' ? deal.facts : {};
    const lines = [
      `품목 ${fmtVal(deal.product, '확인 전')}, 단위 ${fmtVal(deal.unit, '확인 전')}, 수량 ${fmtQty(deal.qty)}`,
      `단가 ${fmtMoney(deal.price)}, 옵션 ${fmtMoney(deal.fee)}, 할인 ${fmtMoney(deal.discount)}, 전체 금액 ${fmtMoney(deal.total)}`,
      `선입금 ${fmtMoney(deal.paid)}, 잔금 ${fmtMoney(deal.left)}`,
      `손님 요청(확정 전): 희망일 ${fmtVal(facts.wish, '없음')}, 요청한 수정 횟수 ${fmtCount(facts.requested, '없음')}`,
      `손님과 확정한 약속: 납기 ${fmtVal(facts.promised, '확인 전')}, 포함 수정 횟수 ${fmtCount(facts.revisions, '확인 전')}, 잔금일 ${fmtVal(facts.payBy, '확인 전')}`,
      `진행 조건: ${fmtVal(deal.terms, '별도 조건 없음')}`
    ];
    // 손님에게 보이는 내용이 바뀐 거래만 앞 총액이 온다. 단계만 바꾼 고침은 보통 견적서로 나간다(PDF와 같은 기준).
    const hasPrevTotal = typeof deal.previousTotal === 'number' && Number.isFinite(deal.previousTotal);
    if (deal.undo === true && hasPrevTotal) {
      const hasCurrTotal = typeof deal.total === 'number' && Number.isFinite(deal.total);
      if (hasCurrTotal) {
        const diff = deal.total - deal.previousTotal;
        const diffText = diff > 0
          ? `+${fmtMoney(diff)} (증액)`
          : (diff < 0 ? `-${fmtMoney(Math.abs(diff))} (감액)` : '0원 (동일)');
        lines.push('변경 견적서로 저장되어 이전 총액과 차이가 PDF에 함께 나갑니다.');
        lines.push(`이전 총액 ${fmtMoney(deal.previousTotal)}, 지금 총액 ${fmtMoney(deal.total)}, 차이 ${diffText}`);
      } else {
        lines.push('변경 견적서로 저장되어 이전 총액이 PDF에 함께 나갑니다.');
        lines.push(`이전 총액 ${fmtMoney(deal.previousTotal)}`);
      }
    }
    lines.push('내부 확인일과 거래 별칭, 코드는 PDF에 넣지 않습니다.');
    pdfMeta.textContent = lines.join('\n');
  }

  function renderAll() {
    dynamicBtns = [];
    renderCatalogAndRecommend();
    renderClear();
    renderPreview();
    renderAttention();
    renderPdfSection();
    supportNote.textContent = buildSupportSummary(currentSt);
    syncDisabled();
  }

  function onInquiryInput() {
    if (!isLive() || !currentSt) return;
    dynamicBtns = [];
    renderCatalogAndRecommend();
    renderAttention();
    syncDisabled();
  }

  function ensureInquiryBinding() {
    const el = ctx && Array.isArray(ctx.sources) ? ctx.sources[8] : null;
    if (!el || el === boundInquiryEl) return;
    if (boundInquiryEl && typeof boundInquiryEl.removeEventListener === 'function') {
      boundInquiryEl.removeEventListener('input', onInquiryInput);
    }
    boundInquiryEl = el;
    listen(el, 'input', onInquiryInput);
  }

  async function requestSheetPreview(textArg, cancelMsg) {
    if (!isLive() || isBusy() || !currentSt) return;
    viewToken += 1;
    clearRatesPreview();
    askClear(false);
    const reqRev = currentSt.rev;
    const reqView = viewToken;
    await runSerial(async (reqSession) => {
      const res = await ctx.ask({ op: 'sheetCase', rev: reqRev, text: textArg });
      if (!isLive() || reqSession !== sessionToken || !currentSt) return;
      if (!res || !res.ok) {
        if (reqView !== viewToken && (!res || res.code !== 'STALE')) return;
        clearRatesPreview();
        await handleFailure(res, reqSession, cancelMsg, '가격표 미리보기를 불러오지 못했습니다. 표 형식과 숫자 단가를 확인해 주세요.');
        return;
      }
      if (reqView !== viewToken || currentSt.rev !== reqRev) return;
      const checked = normalizePreviewRates(res.desk && res.desk.rates);
      if (!checked.ok) {
        clearRatesPreview();
        safeNotify(checked.msg);
        return;
      }
      previewRates = checked.rates;
      ratesConfirm.checked = false;
      renderPreview();
      safeNotify(`가격표 ${previewRates.length}건을 미리보기로 불러왔습니다. 기존 목록과 비교 후 동의해 주세요.`);
    }, '가격표 불러오기 중 오류가 발생했습니다.');
  }

  listen(ratesToggleBtn, 'click', () => {
    if (!isLive() || !currentSt) return;
    ratesOpen = !ratesOpen;
    ratesToggleBtn.textContent = ratesOpen ? '가격표 접기' : '가격표 펼치기';
    ratesToggleBtn.setAttribute('aria-expanded', ratesOpen ? 'true' : 'false');
    setHidden(ratesBody, !ratesOpen);
  });

  listen(ratesText, 'input', () => {
    if (!isLive()) return;
    viewToken += 1;
    previewRates = null;
    clearNode(previewList);
    previewSummary.textContent = '';
    setHidden(previewBox, true);
    ratesConfirm.checked = false;
  });

  listen(ratesReadBtn, 'click', () => {
    if (!isLive() || isBusy() || !currentSt) return;
    const raw = String(ratesText.value || '');
    if (!raw.trim()) {
      clearPreviewAndConsents(false);
      safeNotify('붙여넣은 가격표가 비어 있습니다. 품목, 단가, 단위가 담긴 표를 붙여넣어 주세요.');
      return;
    }
    requestSheetPreview(raw, '붙여넣기 미리보기를 취소했습니다.');
  });

  listen(ratesFileBtn, 'click', () => {
    requestSheetPreview(null, '파일 선택을 취소했습니다.');
  });

  listen(ratesSaveBtn, 'click', () => {
    if (!isLive() || isBusy() || !currentSt) return;
    if (!previewRates || !previewRates.length) {
      safeNotify('먼저 가격표 미리보기를 불러와 비교해 주세요.');
      return;
    }
    if (!ratesConfirm.checked) {
      safeNotify('가격표 전체 교체 동의에 체크해 주세요.');
      return;
    }
    const reqRev = currentSt.rev;
    const sentText = String(ratesText.value || '');
    const nextRates = previewRates.map((r) => ({ product: r.product, price: r.price, unit: r.unit }));
    runSerial(async (reqSession) => {
      const res = await ctx.ask({ op: 'catalogCase', rev: reqRev, rates: nextRates, consent: true });
      if (!isLive() || reqSession !== sessionToken || !currentSt) return;
      if (!res || !res.ok) {
        await handleFailure(res, reqSession, null, '가격표 저장에 실패했습니다. 내용을 다시 확인해 주세요.');
        return;
      }
      if (String(ratesText.value || '') === sentText) ratesText.value = '';
      clearRatesPreview();
      if (typeof ctx.reload === 'function') await ctx.reload(res);
      if (!isLive() || reqSession !== sessionToken) return;
      safeNotify('새 가격표로 전체 교체했습니다. 기존 거래에는 소급 적용되지 않습니다.');
    }, '가격표 저장 중 오류가 발생했습니다.');
  });

  /* 가격표를 통째로 비우거나(rates가 null) 비운 표를 되돌린다. 응답이 끊겨도 장부에는 이미 적혔을 수 있으니, 다시 읽은 목록이 말하는 대로 알린다 */
  function replaceRates(rates, said) {
    const reqRev = currentSt.rev;
    const reqWipe = wipeToken;
    return runSerial(async (reqSession) => {
      const res = await ctx.ask({ op: 'catalogCase', rev: reqRev, rates, consent: true });
      if (!isLive() || reqWipe !== wipeToken) return;
      const code = res && res.code ? String(res.code) : '';
      if (code === 'STALE' || code === 'VERSION_CONFLICT') {
        if (rates === null) wiped.value = null;
        if (reqSession === sessionToken && currentSt) await handleFailure(res, reqSession);
        return;
      }
      const ok = Boolean(res && res.ok);
      const read = typeof ctx.reload === 'function' ? await ctx.reload(ok ? res : undefined) : true;
      if (!isLive() || reqWipe !== wipeToken) return;
      const seen = read !== false && currentSt ? currentSt : null;
      const landed = ok || Boolean(seen && seen.rev !== reqRev && sameRates(seen.rates, rates || []));
      if (!landed && seen && rates === null) wiped.value = null;
      safeNotify(landed ? (seen ? said.done : said.unread) : (seen ? said.failed : said.unknown));
    }, said.unknown).then(settleFocus);
  }

  listen(ratesClearBtn, 'click', () => {
    if (!isLive() || isBusy() || !currentSt) return;
    askClear(!clearAsked);
  });

  listen(ratesClearCancelBtn, 'click', () => {
    if (!isLive() || isBusy()) return;
    askClear(false);
    settleFocus();
  });

  listen(ratesClearConfirmBtn, 'click', () => {
    if (!isLive() || isBusy() || !currentSt || !clearAsked) return;
    const rows = rateRows(currentSt.rates);
    if (!rows.length) return;
    // 보내기 전에 챙긴다. 비워진 것이 확인돼야 되돌리기가 보인다(renderClear)
    wiped.value = { rates: rows, fromRev: currentSt.rev };
    replaceRates(null, {
      done: '가격표를 비웠습니다. 저장한 거래의 금액은 그대로입니다. 잘못 비웠다면 가격표 칸의 「비운 가격표 되돌리기」를 눌러 주세요.',
      unread: '가격표는 비웠지만 목록을 다시 읽지 못했습니다. 「최신 기록 다시 읽기」를 눌러 주세요.',
      failed: '가격표를 비우지 못했습니다. 가격표는 그대로 있으니 잠시 뒤 다시 눌러 주세요.',
      unknown: '가격표를 비웠는지 확인하지 못했습니다. 「최신 기록 다시 읽기」로 지금 가격표를 확인해 주세요.',
    });
  });

  listen(ratesUndoBtn, 'click', () => {
    if (!isLive() || isBusy() || !currentSt || !wiped.value) return;
    // 지금 저장한 표가 있으면 덮지 않는다
    if (Array.isArray(currentSt.rates) && currentSt.rates.length) return;
    const rows = wiped.value.rates;
    replaceRates(rows, {
      done: `비우기 전 가격표 ${rows.length}건을 되돌렸습니다.`,
      unread: '비우기 전 가격표는 되돌렸지만 목록을 다시 읽지 못했습니다. 「최신 기록 다시 읽기」를 눌러 주세요.',
      failed: '비운 가격표를 되돌리지 못했습니다. 잠시 뒤 다시 눌러 주세요.',
      unknown: '가격표를 되돌렸는지 확인하지 못했습니다. 「최신 기록 다시 읽기」로 지금 가격표를 확인해 주세요.',
    });
  });

  listen(pdfSaveBtn, 'click', () => {
    if (!isLive() || isBusy() || !currentSt) return;
    const deal = resolveDeal(currentSt, currentSelected);
    if (!deal || currentMode !== 'read') return;
    if (!pdfConfirm.checked) {
      safeNotify('거래 금액과 조건 확인에 체크한 뒤 PDF를 저장해 주세요.');
      return;
    }
    const reqRev = currentSt.rev;
    const useLogo = Boolean(pdfLogo.checked);
    runSerial(async (reqSession) => {
      const res = await ctx.ask({
        op: 'pdfCase',
        rev: reqRev,
        alias: deal.alias,
        code: deal.code,
        logo: useLogo,
        confirm: true
      });
      if (!isLive() || reqSession !== sessionToken || !currentSt) return;
      if (!res || !res.ok) {
        // 같은 이름 때문에 멈춘 때만 이름을 바꾸라고 하고, 다른 까닭에는 이름 탓을 하지 않는다(12-17 재개 검수 CA3).
        if (res && res.code === 'EXISTS') {
          safeNotify('같은 이름의 PDF가 이미 있어 저장하지 않았습니다. 앞서 저장한 파일은 그대로 두었으니 다른 이름으로 저장해 주세요.');
          return;
        }
        await handleFailure(res, reqSession, 'PDF 저장을 취소했습니다.', 'PDF를 저장하지 못했습니다. 잠시 뒤 다시 저장해 주세요.');
        return;
      }
      if (res.desk && res.desk.saved === false) {
        safeNotify('PDF 저장을 취소했습니다.');
        return;
      }
      safeNotify('거래 조건 PDF를 저장했습니다.');
    }, 'PDF 저장 중 오류가 발생했습니다.');
  });

  listen(supportCopyBtn, 'click', async () => {
    if (!isLive() || !currentSt || copyPending) return;
    const reqSession = sessionToken;
    const text = buildSupportSummary(currentSt);
    copyPending = true;
    syncDisabled();
    try {
      const ok = typeof copy === 'function' ? Boolean(await copy(text)) : false;
      if (!isLive() || reqSession !== sessionToken) return;
      safeNotify(ok ? '지원용 개수 요약을 복사했습니다.' : '지원용 개수 요약 복사에 실패했습니다.');
    } catch {
      if (isLive() && reqSession === sessionToken) safeNotify('지원용 개수 요약 복사에 실패했습니다.');
    } finally {
      copyPending = false;
      if (isLive()) syncDisabled();
    }
  });

  ensureInquiryBinding();

  /* 기록을 읽지 못한 동안 화면만 비운다. 방금 비운 가격표는 같은 기록의 것이라 다시 읽으면 되돌릴 수 있게 남긴다 */
  function blank() {
    sessionToken += 1;
    viewToken += 1;
    currentSt = null;
    currentSelected = null;
    currentMode = '';
    lastSig = '';
    ratesOpen = false;
    dueDrafts.clear();
    dynamicBtns = [];
    adoptBtns = [];
    ratesText.value = '';
    clearPreviewAndConsents(true);
    clearNode(ratesList);
    clearNode(recommendBox);
    clearNode(attentionList);
    pdfTitle.textContent = '';
    pdfMeta.textContent = '';
    supportNote.textContent = '';
    setHidden(ratesBody, true);
    setHidden(recommendBox, true);
    setHidden(pdfBox, true);
    setHidden(host, true);
  }

  /* 화면을 떠나거나 계정, 주문, 기록이 바뀔 때 부른다. 보내 둔 비우기와 되돌리기의 답은 이 화면에서 더 다루지 않는다 */
  function reset() {
    wipeToken += 1;
    blank();
  }

  function refresh(st, selected, mode) {
    if (!isLive()) return;
    if (!st) {
      blank();
      return;
    }
    ensureInquiryBinding();
    if (currentSt && currentSt.rev !== st.rev) dueDrafts.clear();
    const nextMode = String(mode || '');
    const nextSig = contentSignature(st, selected, nextMode);
    if (nextSig !== lastSig) {
      viewToken += 1;
      clearPreviewAndConsents(true);
      lastSig = nextSig;
    }
    currentSt = st;
    currentSelected = selected || null;
    currentMode = nextMode;
    setHidden(host, false);
    renderAll();
  }

  return { refresh, reset };
}
