import { mountJourney } from '../solio-journey-view.mjs';
import {
  setInvalid, checkInquiryInput, cleanServerLine, checkNameInput, checkUnitInput, checkTermsInput,
  parseStrictInt, TONE_SET, clearNode, matchIndustrySpec,
} from './common.mjs';
import { callDesk, isFatalDeskCode } from './controls.mjs';
import { clearSetupUnitMemo } from './setup-import.mjs';

export function connectPaidJourney({
  desk, panel, view, order, initial, quote, board, actions, wipedRates, loadList, dropStaleQuote,
  syncPaidGuideNotes,
}) {
  const { doc, api, readState, canShowPaid, makeKey, clear, sync } = view;
  const { myEpoch, myKey, myStamp, myVer, myOrder, isPaidLive, dirtyFields, ratesSigOf } = order;
  const { initProd, autoPrice, initUnit } = initial;
  const {
    fInd, fProd, fPrice, fQty, fMeasure, fTone, fBrand, fTerms, fInquiry, journeyHost,
    invalidatePaidDraft,
  } = quote;
  const { memConsentChk, checkResultEl, setBoardStatus, isValidDeskRecord, renderDeskRecordView } = board;
  const { reloadDeskWithCheck } = actions;

  // 조건 변경 견적은 위쪽 견적칸을 잠시 빌려 앞 거래 조건을 채운다. 빌리기 전의 새 거래 칸(값, 직접 고친 표시, 기준 자동 적용)을
  // 맡아 두었다가 「새 건으로 돌아가기」에서 되돌린다. 돌려놓지 않으면 앞 거래의 품목과 단가, 단위가 다음 손님 거래에 남는다(12-17 재개)
  const DRAFT_KEYS = ['product', 'price', 'qty', 'unit', 'terms'];
  const draftInputs = () => ({ product: fProd.inp, price: fPrice.inp, qty: fQty.inp, unit: fMeasure.inp, terms: fTerms.inp });
  const takeDraft = () => {
    const inputs = draftInputs();
    return {
      values: Object.fromEntries(DRAFT_KEYS.map((k) => [k, String(inputs[k].value ?? '')])),
      dirty: DRAFT_KEYS.filter((k) => dirtyFields.has(k)),
      // 문의 본문도 맡아 둔다. 변경 견적에서 적은 앞 손님의 변경 요청 글과 그 날짜가 다음 손님 거래에 남지 않게(12-17 재개 화면 검수 Fable F2)
      inquiry: String(fInquiry.area.value ?? ''),
      prefApplied: panel.prefApplied,
      loaded: loadedRecordVals ? { ...loadedRecordVals } : null,
    };
  };
  const putDraft = (d) => {
    const inputs = draftInputs();
    for (const k of DRAFT_KEYS) {
      inputs[k].value = d.values[k];
      if (d.dirty.includes(k)) dirtyFields.add(k);
      else dirtyFields.delete(k);
      setInvalid(inputs[k], false);
    }
    if (typeof d.inquiry === 'string') {
      fInquiry.area.value = d.inquiry;
      setInvalid(fInquiry.area, false);
    }
    panel.prefApplied = d.prefApplied;
    loadedRecordVals = d.loaded;
    invalidatePaidDraft();
  };
  const holdsLoaded = () =>
    Boolean(loadedRecordVals) &&
    String(fProd.inp.value ?? '') === loadedRecordVals.product &&
    String(fPrice.inp.value ?? '') === loadedRecordVals.price &&
    String(fMeasure.inp.value ?? '') === loadedRecordVals.unit;

  desk.journeyCtl = mountJourney({
    doc,
    host: journeyHost,
    live: isPaidLive,
    wiped: wipedRates,
    sources: [
      fInd.sel,
      fProd.inp,
      fPrice.inp,
      fQty.inp,
      fMeasure.inp,
      fTone.sel,
      fBrand.inp,
      fTerms.inp,
      fInquiry.area,
    ],
    state: () => (isPaidLive() ? panel.deskRecord : null),
    readQuote: (record) => {
      if (!isPaidLive() || !record || typeof record !== 'object') return null;
      const inqChk = checkInquiryInput(
        String(fInquiry.area.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, ''),
      );
      if (!inqChk.ok) return null;
      const nextProd = cleanServerLine(typeof record.product === 'string' ? record.product : '', 64);
      const pChk = checkNameInput(nextProd, true, '상품명');
      const uChk = checkUnitInput(typeof record.unit === 'string' ? record.unit : '', true);
      const rawTerms = typeof record.terms === 'string' ? record.terms : '';
      const tChk = checkTermsInput(rawTerms);
      return {
        op: 'quote',
        price: parseStrictInt(record.price, 1000000000),
        unit: uChk.ok ? uChk.val : '',
        qty: parseStrictInt(record.qty, 1000),
        product: pChk.ok ? pChk.val : '',
        terms: tChk.ok ? tChk.val : '',
        brand: '',
        industry: '',
        tone: 'plain',
        inquiry: inqChk.val,
      };
    },
    fields: () => {
      const indChk = checkNameInput(fInd.sel.value, true, '업종');
      const bChk = checkNameInput(fBrand.inp.value, true, '상호');
      const pChk = checkNameInput(fProd.inp.value, false, '상품명');
      const mChk = checkUnitInput(fMeasure.inp.value, true);
      const priceVal = parseStrictInt(fPrice.inp.value, 1000000000);
      const rawQty = String(fQty.inp.value ?? '').trim();
      const qtyVal = rawQty ? parseStrictInt(rawQty, 1000) : null;
      const termsChk = checkTermsInput(fTerms.inp.value);
      const inqChk = checkInquiryInput(
        String(fInquiry.area.value ?? '').replace(/\r\n|\r|[\u2028\u2029]/g, '\n').replace(/\p{Cf}/gu, ''),
      );
      const toneVal = TONE_SET.has(fTone.sel.value) ? fTone.sel.value : 'polite';
      if (
        !indChk.ok ||
        !bChk.ok ||
        !pChk.ok ||
        !mChk.ok ||
        priceVal === null ||
        (rawQty && qtyVal === null) ||
        !termsChk.ok ||
        !inqChk.ok
      ) {
        return null;
      }
      return {
        op: 'quote',
        industry: indChk.val,
        brand: bChk.val,
        product: pChk.val,
        price: priceVal,
        unit: mChk.val,
        qty: qtyVal,
        terms: termsChk.val,
        tone: toneVal,
        inquiry: inqChk.val,
      };
    },
    // opts.borrow: 조건 변경 견적을 위해 잠시 빌린다(처음 빌릴 때의 새 거래 칸을 맡아 둔다). 빌리지 않는 불러오기는 사람이 고른 것이라 맡긴 칸을 놓는다
    load: (record, opts) => {
      if (!isPaidLive() || !record || typeof record !== 'object') return;
      if (opts && opts.borrow === true) {
        if (!borrowedDraft) borrowedDraft = takeDraft();
      } else {
        borrowedDraft = null;
      }
      const nextProd = cleanServerLine(typeof record.product === 'string' ? record.product : '', 64);
      const pVal = parseStrictInt(record.price, 1000000000);
      const qVal = parseStrictInt(record.qty, 1000);
      const uChk = checkUnitInput(typeof record.unit === 'string' ? record.unit : '', true);
      const rawTerms = typeof record.terms === 'string' ? record.terms : '';
      const tChk = checkTermsInput(rawTerms);
      fProd.inp.value = nextProd;
      fPrice.inp.value = pVal !== null ? String(pVal) : '';
      fQty.inp.value = qVal !== null ? String(qVal) : '';
      fMeasure.inp.value = uChk.ok ? uChk.val : '';
      fTerms.inp.value = tChk.ok ? tChk.val : cleanServerLine(rawTerms, 240);
      dirtyFields.add('product');
      dirtyFields.add('price');
      dirtyFields.add('qty');
      dirtyFields.add('unit');
      dirtyFields.add('terms');
      loadedRecordVals = {
        product: String(fProd.inp.value ?? ''),
        price: String(fPrice.inp.value ?? ''),
        qty: String(fQty.inp.value ?? ''),
        unit: String(fMeasure.inp.value ?? ''),
        terms: String(fTerms.inp.value ?? ''),
      };
      setInvalid(fProd.inp, false);
      setInvalid(fPrice.inp, false);
      setInvalid(fQty.inp, false);
      setInvalid(fMeasure.inp, false);
      setInvalid(fTerms.inp, false);
      if (panel.prefApplied && fProd.inp.value.trim() !== initProd) {
        panel.prefApplied = false;
      }
      invalidatePaidDraft();
    },
    // 조건 변경 견적에서 나갈 때 부른다. fields는 빌린 견적칸을 되돌린 것, inquiry는 그사이 달라진 문의 본문까지 되돌린 것,
    // loaded는 사람이 직접 불러온 앞 거래 조건이 칸에 그대로 있는 것이다
    release: () => {
      const back = { fields: false, inquiry: false, loaded: false };
      if (!isPaidLive()) return back;
      if (borrowedDraft) {
        const d = borrowedDraft;
        borrowedDraft = null;
        back.fields = true;
        back.inquiry = String(fInquiry.area.value ?? '') !== d.inquiry;
        putDraft(d);
      }
      back.loaded = holdsLoaded();
      return back;
    },
    ...(() => {
      const WRITE_CASE_OPS = new Set(['saveCase', 'markCase', 'undoCase', 'restoreCase', 'deleteCase', 'catalogCase', 'postponeCase']);
      const READ_ONLY_CASE_OPS = new Set(['sheetCase', 'pdfCase', 'rateQuoteCase']);
      const RECEIPT_SLOT = Symbol('deskReceipt');
      const isRevValue = (v) => (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'string';
      const isSameSession = (st, stamp, ver, order) =>
        Boolean(
          isPaidLive() &&
            myEpoch === desk.paidEpoch &&
            myOrder &&
            st &&
            typeof st === 'object' &&
            canShowPaid(st) &&
            makeKey(st) === myKey &&
            st.stamp === stamp &&
            st.version === ver &&
            st.orderRef === order &&
            stamp === myStamp &&
            ver === myVer &&
            order === myOrder,
        );
      let journeyAskSeq = 0;
      return {
        ask: async (cmd) => {
          if (!isPaidLive()) return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
          if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) {
            return { ok: false, code: 'VALUE', transient: false };
          }
          const myAskSeq = ++journeyAskSeq;
          const isWriteOp = !READ_ONLY_CASE_OPS.has(cmd.op) && WRITE_CASE_OPS.has(cmd.op);
          const before = isWriteOp ? readState() : null;
          const reqStamp = before && typeof before === 'object' ? before.stamp : undefined;
          const reqVer = before && typeof before === 'object' ? before.version : undefined;
          const reqOrder = before && typeof before === 'object' ? before.orderRef : undefined;
          const reqDeskSeq = desk.deskSeq;
          const canCapture = Boolean(
            isWriteOp &&
              !desk.deskBusy &&
              panel.listLoaded &&
              isValidDeskRecord(panel.deskRecord) &&
              isRevValue(panel.deskRecord.rev) &&
              isSameSession(before, reqStamp, reqVer, reqOrder),
          );
          const prevRev = canCapture ? panel.deskRecord.rev : undefined;
          const hasCmdRev = isRevValue(cmd.rev) && cmd.rev !== '';
          const curDeskRev = panel.deskRecord && isRevValue(panel.deskRecord.rev) && panel.deskRecord.rev !== '' ? panel.deskRecord.rev : undefined;
          const wireCmd = !hasCmdRev && curDeskRev !== undefined
            ? { ...cmd, rev: curDeskRev, orderRef: myOrder }
            : { ...cmd, orderRef: myOrder };
          if (isWriteOp) panel.journeyWriteBusy += 1;
          let res;
          try {
            res = await callDesk(api, {
              stamp: myStamp,
              version: myVer,
              cmd: wireCmd,
            });
          } finally {
            if (isWriteOp) panel.journeyWriteBusy = Math.max(0, panel.journeyWriteBusy - 1);
          }
          if (!isPaidLive()) {
            sync();
            return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
          }
          if (!res.ok) {
            if (isFatalDeskCode(res.code)) {
              clearSetupUnitMemo(doc);
              clear();
              return { ok: false, code: res.code, transient: false };
            }
            if (res.code === 'STALE' || res.code === 'VERSION_CONFLICT') {
              await loadList(false, true);
              if (!isPaidLive()) {
                sync();
                return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
              }
            }
            return res;
          }
          if (isWriteOp) {
            panel.journeyWriteGen += 1;
            if (cmd.op === 'catalogCase') {
              dropStaleQuote(isValidDeskRecord(res.desk) ? ratesSigOf(res.desk) : null);
              syncPaidGuideNotes();
            }
          }
          if (
            canCapture &&
            myAskSeq === journeyAskSeq &&
            desk.deskSeq === reqDeskSeq &&
            !desk.deskBusy &&
            panel.listLoaded &&
            isValidDeskRecord(panel.deskRecord) &&
            panel.deskRecord.rev === prevRev &&
            isSameSession(readState(), reqStamp, reqVer, reqOrder) &&
            isValidDeskRecord(res.desk) &&
            isRevValue(res.desk.rev) &&
            res.desk.rev !== prevRev
          ) {
            const meta = {
              used: false,
              askSeq: myAskSeq,
              deskSeq: reqDeskSeq,
              prevRev,
              stamp: reqStamp,
              version: reqVer,
              orderRef: reqOrder,
              desk: res.desk,
            };
            if (Object.isExtensible(res)) {
              Object.defineProperty(res, RECEIPT_SLOT, { value: meta, configurable: true });
            } else {
              const out = { ...res };
              Object.defineProperty(out, RECEIPT_SLOT, { value: meta, configurable: true });
              return out;
            }
          }
          return res;
        },
        reload: async (receipt) => {
          const meta = receipt && typeof receipt === 'object' ? receipt[RECEIPT_SLOT] : null;
          if (meta) {
            try {
              delete receipt[RECEIPT_SLOT];
            } catch (_) {}
          }
          if (meta && !meta.used) {
            meta.used = true;
            if (
              isPaidLive() &&
              meta.askSeq === journeyAskSeq &&
              desk.deskSeq === meta.deskSeq &&
              !desk.deskBusy &&
              panel.listLoaded &&
              isValidDeskRecord(panel.deskRecord) &&
              panel.deskRecord.rev === meta.prevRev &&
              isSameSession(readState(), meta.stamp, meta.version, meta.orderRef) &&
              isValidDeskRecord(meta.desk) &&
              isRevValue(meta.desk.rev) &&
              meta.desk.rev !== meta.prevRev
            ) {
              desk.deskSeq += 1;
              desk.deskBusy = '';
              panel.deskRecord = meta.desk;
              panel.listLoaded = true;
              panel.listLoadError = '';
              renderDeskRecordView();
              return true;
            }
          }
          if (!isPaidLive()) return false;
          try {
            const ok = await loadList(false, true);
            return Boolean(ok && isPaidLive() && panel.listLoaded && isValidDeskRecord(panel.deskRecord) && !panel.listLoadError);
          } catch (_) {
            return false;
          }
        },
      };
    })(),
  });
  var loadedRecordVals = null;
  var borrowedDraft = null;
  desk.reloadFn = () => reloadDeskWithCheck();
  desk.eraseHandlerFn = () => {
    if (!isPaidLive()) return;
    // 변경 견적으로 빌린 칸이 있으면 먼저 사람이 적던 새 거래 칸으로 되돌린 뒤 초기화한다
    if (borrowedDraft) {
      const d = borrowedDraft;
      borrowedDraft = null;
      putDraft(d);
    }
    panel.deskRecord = null;
    panel.listLoaded = false;
    panel.listLoadError = '';
    panel.prefApplied = false;
    memConsentChk.checked = false;
    panel.checkShown = false;
    desk.journeyCtl?.reset?.();
    invalidatePaidDraft();
    clearNode(checkResultEl);
    if (loadedRecordVals) {
      if (String(fProd.inp.value ?? '') === loadedRecordVals.product) {
        dirtyFields.delete('product');
        setInvalid(fProd.inp, false);
      }
      if (String(fPrice.inp.value ?? '') === loadedRecordVals.price) {
        dirtyFields.delete('price');
        setInvalid(fPrice.inp, false);
      }
      if (String(fQty.inp.value ?? '') === loadedRecordVals.qty) {
        dirtyFields.delete('qty');
        setInvalid(fQty.inp, false);
      }
      if (String(fMeasure.inp.value ?? '') === loadedRecordVals.unit) {
        dirtyFields.delete('unit');
        setInvalid(fMeasure.inp, false);
      }
      if (String(fTerms.inp.value ?? '') === loadedRecordVals.terms) {
        dirtyFields.delete('terms');
        setInvalid(fTerms.inp, false);
      }
      loadedRecordVals = null;
    }
    if (!dirtyFields.has('product')) fProd.inp.value = initProd;
    if (!dirtyFields.has('price')) fPrice.inp.value = autoPrice !== null ? String(autoPrice) : '';
    if (!dirtyFields.has('qty')) fQty.inp.value = '';
    if (!dirtyFields.has('unit')) {
      const spec = matchIndustrySpec(fInd.sel.value);
      fMeasure.inp.value = dirtyFields.has('industry') ? (spec ? spec.unit : '') : initUnit;
    }
    if (!dirtyFields.has('tone')) fTone.sel.value = 'polite';
    if (!dirtyFields.has('terms')) fTerms.inp.value = '';
    setBoardStatus('ok', '기기 기록 초기화가 완료되어 최신 상태를 다시 불러옵니다.');
    renderDeskRecordView();
    loadList(false, true);
  };
}
