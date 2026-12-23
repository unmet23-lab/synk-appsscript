import {
  matchIndustrySpec, clearNode, checkNameInput, checkUnitInput, parseOptionalInt, checkTermsInput,
  checkInquiryInput, TONE_SET, setInvalid, el, parseStrictInt, TASK_KIND_LABELS, isValidIsoDate,
  getTodayKst, addOneYearIso, stripBrokenSurrogates,
} from './common.mjs';
import { callDesk, isFatalDeskCode, mapDeskError } from './controls.mjs';
import { clearSetupUnitMemo } from './setup-import.mjs';

export function bindPaidActions({
  desk, panel, view, order, initial, quote, board, revertAppliedPref, syncPaidGuideNotes, loadList,
  hasMultiRates, MULTI_RATE_NOTICE, mutateDesk,
}) {
  const { doc, api, readState, canShowPaid, makeKey, syncAllControls, clear, sync } = view;
  const { myEpoch, myKey, dirtyFields, ratesSigOf } = order;
  const { initProd } = initial;
  const {
    fInd, fProd, fPrice, fQty, fMeasure, fTone, fBrand, fTerms, fInquiry, runBtn, quoteHintEl, resultEl,
    renderQuoteResponse, invalidatePaidDraft,
  } = quote;
  const {
    memConsentChk, learnBtn, forgetBtn, fTaskTitle, fTaskKind, fTaskDue, taskAddBtn, runCheckBtn,
    reloadDeskBtn, checkResultEl, setBoardStatus, setTaskFeedback,
  } = board;

  fInd.sel.addEventListener('change', () => {
    dirtyFields.add('industry');
    if (!dirtyFields.has('unit')) {
      const spec = matchIndustrySpec(fInd.sel.value);
      if (spec) fMeasure.inp.value = spec.unit;
    }
    invalidatePaidDraft();
  });

  const onProdChange = () => {
    dirtyFields.add('product');
    if (panel.prefApplied && fProd.inp.value.trim() !== initProd) {
      revertAppliedPref();
      setBoardStatus('', '기준 상품이 아닌 다른 상품이라, 기준 상품에 기억해 둔 단가와 진행 조건은 이번 견적에 쓰지 않습니다.');
    }
    invalidatePaidDraft();
  };
  fProd.inp.addEventListener('input', onProdChange);
  fProd.inp.addEventListener('change', onProdChange);

  const bindDirty = (ctrl, fieldName) => {
    ['input', 'change'].forEach((ev) => {
      ctrl.addEventListener(ev, () => {
        dirtyFields.add(fieldName);
        invalidatePaidDraft();
      });
    });
  };
  bindDirty(fPrice.inp, 'price');
  bindDirty(fQty.inp, 'qty');
  bindDirty(fMeasure.inp, 'unit');
  bindDirty(fTone.sel, 'tone');
  bindDirty(fBrand.inp, 'brand');
  bindDirty(fTerms.inp, 'terms');
  bindDirty(fInquiry.area, 'inquiry');
  fMeasure.inp.addEventListener('input', () => {
    panel.unitNoticeActive = false;
    syncPaidGuideNotes();
  });
  panel.paidBooted = true;
  syncPaidGuideNotes();

  desk.quoteCancelBtn.addEventListener('click', () => {
    if (!desk.quoteBusy) return;
    desk.quoteSeq += 1;
    desk.quoteBusy = false;
    panel.draftRates = null;
    clearNode(resultEl);
    quoteHintEl.hidden = false;
    quoteHintEl.textContent = '초안 생성을 취소했습니다.';
    syncAllControls();
  });

  desk.boardCancelBtn.addEventListener('click', async () => {
    if (!desk.deskBusy) return;
    const wasWrite = desk.deskBusy !== 'list';
    desk.deskSeq += 1;
    desk.deskBusy = '';
    setBoardStatus('', wasWrite ? '대기를 취소했습니다. 실제 저장 여부를 확인하기 위해 최신 목록을 다시 조회합니다.' : '조회 요청을 취소했습니다.');
    syncAllControls();
    if (wasWrite) {
      await loadList(false, true);
    }
  });

  runBtn.addEventListener('click', async () => {
    const cur = readState();
    if (desk.quoteBusy || myEpoch !== desk.paidEpoch || !cur.active || !canShowPaid(cur) || makeKey(cur) !== myKey) {
      sync();
      return;
    }
    quoteHintEl.hidden = true;
    quoteHintEl.textContent = '';
    panel.draftRates = null;

    const pChk = checkNameInput(fProd.inp.value, true, '상품명');
    const bChk = checkNameInput(fBrand.inp.value, true, '상호');
    const indChk = checkNameInput(fInd.sel.value, true, '업종');
    const mChk = checkUnitInput(fMeasure.inp.value, true);
    const priceChk = parseOptionalInt(fPrice.inp.value, 1000000000, '단가', '10억');
    const qtyChk = parseOptionalInt(fQty.inp.value, 1000, '수량', '1000');
    const termsChk = checkTermsInput(fTerms.inp.value);
    const inqChk = checkInquiryInput(String(fInquiry.area.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, ''));
    const toneVal = TONE_SET.has(fTone.sel.value) ? fTone.sel.value : 'polite';

    setInvalid(fProd.inp, !pChk.ok);
    setInvalid(fBrand.inp, !bChk.ok);
    setInvalid(fMeasure.inp, !mChk.ok);
    setInvalid(fPrice.inp, !priceChk.ok);
    setInvalid(fQty.inp, !qtyChk.ok);
    setInvalid(fTerms.inp, !termsChk.ok);
    setInvalid(fInquiry.area, !inqChk.ok);

    const firstErr = [pChk, bChk, indChk, mChk, priceChk, qtyChk, termsChk, inqChk].find((x) => !x.ok);
    if (firstErr) {
      desk.draftSeq += 1;
      desk.copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = false;
      const errP = el(doc, 'p', 'sdz-note sst-fb', firstErr.msg);
      errP.setAttribute('data-tone', 'err');
      resultEl.appendChild(errP);
      return;
    }

    const mySeq = ++desk.quoteSeq;
    const reqStamp = cur.stamp;
    const reqVer = cur.version;
    if (desk.deskBusy || panel.journeyWriteBusy > 0) {
      if (desk.initLoading && desk.deskBusy === 'list') return;
      panel.lastQuoteRes = null;
      desk.draftSeq += 1;
      desk.copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = true;
      quoteHintEl.hidden = false;
      quoteHintEl.textContent = '가격표나 업무 목록을 저장하거나 불러오는 중입니다. 완료된 뒤 다시 계산해 주세요.';
      syncPaidGuideNotes();
      syncAllControls(cur);
      return;
    }
    const reqOrder = cur.orderRef;
    const reqDeskSeq = desk.deskSeq;
    const reqWriteGen = panel.journeyWriteGen;
    const reqListLoaded = panel.listLoaded;
    const reqDeskRev = panel.deskRecord ? panel.deskRecord.rev : undefined;
    const useRateQuote = Boolean(panel.deskRecord && Array.isArray(panel.deskRecord.rates) && panel.deskRecord.rates.length > 0);
    const validRev = (typeof reqDeskRev === 'number' && Number.isFinite(reqDeskRev)) || (typeof reqDeskRev === 'string' && reqDeskRev !== '');
    if (useRateQuote && (!reqOrder || !validRev)) {
      panel.lastQuoteRes = null;
      desk.draftSeq += 1;
      desk.copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = true;
      quoteHintEl.hidden = false;
      quoteHintEl.textContent = '가격표의 최신 판 정보를 확인하고 있습니다. 잠시 후 다시 계산해 주세요.';
      syncPaidGuideNotes();
      syncAllControls(cur);
      if (!desk.deskBusy) loadList(false, true);
      return;
    }
    panel.lastQuoteRes = null;
    desk.quoteBusy = true;
    panel.draftRates = { sig: ratesSigOf(panel.deskRecord), unread: !panel.deskRecord };
    clearNode(resultEl);
    resultEl.hidden = false;
    resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '사업 기준과 문의 내용을 대조해 맞춤 초안을 만들고 있습니다.'));
    syncAllControls(cur);

    const baseQuoteCmd = {
      op: 'quote',
      brand: bChk.val,
      industry: indChk.val,
      product: pChk.val,
      price: priceChk.val,
      qty: qtyChk.val,
      unit: mChk.val,
      tone: toneVal,
      terms: termsChk.val,
      inquiry: inqChk.val,
    };
    const reqCmd = useRateQuote
      ? { op: 'rateQuoteCase', orderRef: reqOrder, rev: reqDeskRev, quote: baseQuoteCmd }
      : baseQuoteCmd;

    const res = await callDesk(api, {
      stamp: reqStamp,
      version: reqVer,
      cmd: reqCmd,
    });

    if (myEpoch !== desk.paidEpoch || mySeq !== desk.quoteSeq) return;
    desk.quoteBusy = false;
    const after = readState();
    if (!after.active || !canShowPaid(after) || after.stamp !== reqStamp || after.version !== reqVer || after.orderRef !== reqOrder || makeKey(after) !== myKey) {
      sync();
      return;
    }
    const curDeskRev = panel.deskRecord ? panel.deskRecord.rev : undefined;
    if (
      desk.deskBusy ||
      panel.journeyWriteBusy > 0 ||
      desk.deskSeq !== reqDeskSeq ||
      panel.journeyWriteGen !== reqWriteGen ||
      panel.listLoaded !== reqListLoaded ||
      curDeskRev !== reqDeskRev
    ) {
      panel.lastQuoteRes = null;
      desk.draftSeq += 1;
      desk.copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = true;
      quoteHintEl.hidden = false;
      quoteHintEl.textContent = '가격표나 업무 목록이 변경되어 이전 계산 결과를 숨겼습니다. 다시 계산해 주세요.';
      syncPaidGuideNotes();
      syncAllControls(after);
      return;
    }
    syncAllControls(after);

    if (!res.ok) {
      if (isFatalDeskCode(res.code)) {
        clearSetupUnitMemo(doc);
        clear();
        return;
      }
      if (res.code === 'STALE' || res.code === 'VERSION_CONFLICT') {
        loadList(false, true);
      }
      desk.draftSeq += 1;
      desk.copyButtons = [];
      clearNode(resultEl);
      resultEl.hidden = false;
      const errP = el(doc, 'p', 'sdz-note sst-fb', mapDeskError(res.code, 'quote'));
      errP.setAttribute('data-tone', 'err');
      resultEl.appendChild(errP);
      if (hasMultiRates()) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note', MULTI_RATE_NOTICE));
      }
      return;
    }

    renderQuoteResponse(res.desk);
    if (hasMultiRates() && !resultEl.hidden) {
      resultEl.appendChild(el(doc, 'p', 'sdz-note', MULTI_RATE_NOTICE));
    }
  });

  learnBtn.addEventListener('click', () => {
    if (!memConsentChk.checked) {
      setBoardStatus('err', '먼저 기준 저장 동의란에 체크한 뒤 이 사업 기준 기억하기를 눌러 주세요.');
      return;
    }
    const curProd = fProd.inp.value.trim();
    if (!initProd || curProd !== initProd) {
      setBoardStatus('err', '등록된 기준 상품과 다른 상품 이름일 때는 기준이 섞이지 않도록 저장할 수 없습니다. 등록 상품 이름을 확인해 주세요.');
      return;
    }
    const priceVal = parseStrictInt(fPrice.inp.value, 1000000000);
    if (priceVal === null) {
      setInvalid(fPrice.inp, true);
      setBoardStatus('err', '기억할 기준 단가를 1원부터 10억원까지의 양의 정수로 입력해 주세요.');
      return;
    }
    setInvalid(fPrice.inp, false);

    let unitCandidate = fMeasure.inp.value.trim();
    if (!unitCandidate && typeof panel.lastQuoteRes?.unit === 'string' && /^[A-Za-z가-힣]{1,8}$/.test(panel.lastQuoteRes.unit.trim())) {
      unitCandidate = panel.lastQuoteRes.unit.trim();
      fMeasure.inp.value = unitCandidate;
    }
    const unitChk = checkUnitInput(unitCandidate, false);
    setInvalid(fMeasure.inp, !unitChk.ok);
    if (!unitChk.ok) {
      setBoardStatus('err', unitChk.msg);
      return;
    }

    const termsChk = checkTermsInput(fTerms.inp.value);
    setInvalid(fTerms.inp, !termsChk.ok);
    if (!termsChk.ok) {
      setBoardStatus('err', termsChk.msg);
      return;
    }
    const toneVal = TONE_SET.has(fTone.sel.value) ? fTone.sel.value : 'polite';

    mutateDesk('learn', {
      op: 'learn',
      consent: true,
      price: priceVal,
      unit: unitChk.val,
      tone: toneVal,
      terms: termsChk.val,
    });
  });

  forgetBtn.addEventListener('click', () => {
    mutateDesk('forget', { op: 'forget' });
  });

  taskAddBtn.addEventListener('click', () => {
    const titleChk = checkNameInput(fTaskTitle.inp.value, false, '작업 제목');
    setInvalid(fTaskTitle.inp, !titleChk.ok);
    if (!titleChk.ok) {
      setTaskFeedback('err', titleChk.msg);
      return;
    }
    const inqText = fInquiry.area.value.trim();
    if (inqText && titleChk.val === inqText) {
      setInvalid(fTaskTitle.inp, true);
      setTaskFeedback('err', '문의 원문은 저장하지 않습니다. 알아보기 쉬운 짧은 작업 제목을 직접 입력해 주세요.');
      return;
    }
    const kindVal = TASK_KIND_LABELS[fTaskKind.sel.value] ? fTaskKind.sel.value : '';
    if (!kindVal) {
      setTaskFeedback('err', '업무 분류를 선택해 주세요.');
      return;
    }
    const baseToday = isValidIsoDate(panel.deskRecord?.today) ? panel.deskRecord.today : getTodayKst();
    const maxDue = addOneYearIso(baseToday);
    const dueVal = String(fTaskDue.inp.value ?? '').trim();
    if (!isValidIsoDate(dueVal) || dueVal < baseToday || dueVal > maxDue) {
      setInvalid(fTaskDue.inp, true);
      setTaskFeedback('err', `확인 기한은 오늘(${baseToday})부터 1년 이내(${maxDue}) 날짜로 입력해 주세요.`);
      return;
    }
    setInvalid(fTaskDue.inp, false);
    if (Array.isArray(panel.deskRecord?.tasks) && panel.deskRecord.tasks.length >= 300) {
      setTaskFeedback('err', '할 일은 최대 300건까지 등록할 수 있습니다. 완료했거나 불필요한 항목을 먼저 정리해 주세요.');
      return;
    }
    mutateDesk('add', {
      op: 'add',
      title: titleChk.val,
      kind: kindVal,
      due: dueVal,
    });
  });

  panel.checkShown = false;
  const runSelfCheck = () => {
    panel.checkShown = true;
    clearNode(checkResultEl);
    const missingFields = [];
    if (!fInd.sel.value.trim()) missingFields.push('업종');
    if (!fProd.inp.value.trim()) missingFields.push('상품명');
    if (parseStrictInt(fPrice.inp.value, 1000000000) === null) missingFields.push('정수 단가');

    checkResultEl.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        missingFields.length
          ? `필수 항목 점검   ${missingFields.join(', ')} 항목을 확인해 주세요.`
          : '필수 항목 점검   업종, 상품명, 정수 단가가 모두 입력되어 있습니다.',
      ),
    );

    if (!panel.listLoaded || !panel.deskRecord || panel.listLoadError) {
      const p = el(
        doc,
        'p',
        'sdz-note sst-fb',
        `기한 및 읽기 점검   기기 기록 조회가 완료되지 않은 미확인 상태입니다(${panel.listLoadError || '조회 대기'}). 실패나 미확인을 정상 0건으로 처리하지 않으니 상태 다시 조회를 눌러 주세요.`,
      );
      p.setAttribute('data-tone', 'err');
      checkResultEl.appendChild(p);
    } else {
      const list = Array.isArray(panel.deskRecord.tasks) ? panel.deskRecord.tasks : [];
      const over = list.filter((t) => t?.stage === 'overdue').length;
      const tod = list.filter((t) => t?.stage === 'today').length;
      const p = el(
        doc,
        'p',
        'sdz-note',
        over > 0
          ? `기한 점검   기한이 지난 미처리 항목이 ${over}건, 오늘 기한 항목이 ${tod}건 있습니다.`
          : `기한 점검   기한 초과 항목은 없으며 오늘 기한 항목은 ${tod}건입니다.`,
      );
      if (over > 0) p.className = 'sdz-note sst-fb';
      if (over > 0) p.setAttribute('data-tone', 'err');
      checkResultEl.appendChild(p);
      checkResultEl.appendChild(el(doc, 'p', 'sdz-note', '기기 기록 읽기 점검   현재 주문의 보조 기록을 정상으로 읽었습니다.'));
    }

    const conflictNotes = [];
    if (panel.deskRecord?.changed) conflictNotes.push('사업 정보가 변경되어 이전 기억 기준 적용이 중지됨');
    if (!panel.lastQuoteRes) {
      conflictNotes.push('현재 입력에 대한 초안 분석이 완료되지 않은 미확인 상태입니다(초안 만들기를 눌러 확인해 주세요)');
    } else if (Array.isArray(panel.lastQuoteRes.flags) && panel.lastQuoteRes.flags.length) {
      panel.lastQuoteRes.flags.forEach((f) => {
        if (typeof f === 'string' && f.trim()) conflictNotes.push(stripBrokenSurrogates(f.trim()));
      });
    }
    const cLine = el(
      doc,
      'p',
      conflictNotes.length ? 'sdz-note sst-fb' : 'sdz-note',
      conflictNotes.length
        ? `가격 및 조건 충돌 점검   ${conflictNotes.join(', ')}`
        : '가격 및 조건 충돌 점검   현재 감지된 가격 충돌이나 기준 불일치가 없습니다.',
    );
    if (conflictNotes.length) cLine.setAttribute('data-tone', 'err');
    checkResultEl.appendChild(cLine);
  };
  runCheckBtn.addEventListener('click', runSelfCheck);

  const reloadDeskWithCheck = async () => {
    if (panel.checkShown) clearNode(checkResultEl);
    await loadList(false, false);
    if (panel.checkShown && myEpoch === desk.paidEpoch) runSelfCheck();
  };

  reloadDeskBtn.addEventListener('click', reloadDeskWithCheck);

  return { runSelfCheck, reloadDeskWithCheck };
}
