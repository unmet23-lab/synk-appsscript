import {
  detachNode, ensurePracticeStyle, pickSafeText64, cleanServerLine, stripBrokenSurrogates,
  SINGLE_INVIS_G, parseSingleWonPrice, matchIndustrySpec, el, clearNode, TONE_SET, hasMultiBadChars,
  NEON_COPY,
} from './common.mjs';
import { getApiRunner, paidReloadByApi, callDesk, isFatalDeskCode, mapDeskError } from './controls.mjs';
import { bindPaidActions } from './paid-actions.mjs';
import { buildTaskBoard } from './paid-board.mjs';
import { connectPaidJourney } from './paid-journey.mjs';
import { buildQuotePanel } from './paid-quote.mjs';
import { pruneSetupUnitMemo, resolveSetupUnit } from './setup-import.mjs';

export function createPaidDesk({ doc, api, get, formatReuseLine } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, sync() {}, clear() {}, onErased() {}, reset() {}, dispose() {} };
  }

  // 화면을 다시 지어도 이전 요청과 타이머가 같은 순번과 현재 화면을 확인한다.
  const desk = {
    paidEpoch: 0, quoteSeq: 0, deskSeq: 0, draftSeq: 0,
    paidKey: '', paidRoot: null, reuseEl: null,
    quoteBusy: false, deskBusy: '',
    quoteControls: [], copyButtons: [], boardControls: [],
    quoteCancelBtn: null, boardCancelBtn: null,
    reloadFn: null, eraseHandlerFn: null, journeyCtl: null,
    initLoading: false,
  };
  let paidHost = null;

  const triggerReload = () => {
    if (desk.reloadFn && desk.paidRoot) desk.reloadFn();
  };

  const readState = () => (typeof get === 'function' ? get() || {} : {});

  function canShowPaid(st) {
    return Boolean(
      st &&
      st.active &&
      st.stamp &&
      st.versionMatch &&
      !st.syncing &&
      st.canUseJob &&
      st.phase === 'paid' &&
      !st.needsSetup &&
      !st.refundReceipt &&
      !st.refundStatus &&
      st.firstJob &&
      typeof st.firstJob === 'object',
    );
  }

  function makeKey(st) {
    return `${st.stamp}|${String(st.version)}|${st.orderRef || ''}`;
  }

  // 방금 비운 가격표(되돌리기용). 다른 화면에 다녀오면 거래 화면이 새로 지어지므로 여기서 계정과 주문에 묶어 들고 있는다.
  // 화면을 접는 동안에는 계정과 주문이 빈 값으로 오니, 다른 값이 온 때만 버린다. 사업 정보를 고쳐 판 번호만 바뀐 때도 남긴다
  let wipedRates = { stamp: '', orderRef: '', value: null };
  function bindWipedRates(st) {
    if (!st.stamp) return;
    if (st.stamp === wipedRates.stamp && (!st.orderRef || st.orderRef === wipedRates.orderRef)) return;
    wipedRates = { stamp: st.stamp, orderRef: st.orderRef || '', value: null };
  }

  function syncAllControls(st = readState()) {
    if (desk.initLoading && desk.deskBusy !== 'list') desk.initLoading = false;
    const valid = Boolean(st.active && canShowPaid(st) && makeKey(st) === desk.paidKey && desk.paidRoot);
    const qDis = !valid || desk.quoteBusy || desk.initLoading;
    desk.quoteControls.forEach((c) => {
      if (c) c.disabled = qDis;
    });
    desk.copyButtons.forEach((b) => {
      if (b) b.disabled = !valid;
    });
    if (desk.quoteCancelBtn) {
      desk.quoteCancelBtn.hidden = !desk.quoteBusy;
      desk.quoteCancelBtn.disabled = !valid || !desk.quoteBusy;
    }
    const bDis = !valid || Boolean(desk.deskBusy);
    desk.boardControls.forEach((c) => {
      if (c) c.disabled = bDis;
    });
    if (desk.boardCancelBtn) {
      desk.boardCancelBtn.hidden = !desk.deskBusy;
      desk.boardCancelBtn.disabled = !valid || !desk.deskBusy;
    }
  }

  function clear() {
    desk.paidEpoch += 1;
    desk.quoteSeq += 1;
    desk.deskSeq += 1;
    desk.draftSeq += 1;
    desk.quoteBusy = false;
    desk.deskBusy = '';
    const prevJourney = desk.journeyCtl;
    desk.journeyCtl = null;
    detachNode(desk.paidRoot);
    desk.paidKey = '';
    desk.paidRoot = null;
    desk.reuseEl = null;
    desk.quoteControls = [];
    desk.copyButtons = [];
    desk.boardControls = [];
    desk.quoteCancelBtn = null;
    desk.boardCancelBtn = null;
    desk.reloadFn = null;
    desk.eraseHandlerFn = null;
    if (paidReloadByApi.get(api) === triggerReload) paidReloadByApi.delete(api);
    pruneSetupUnitMemo(doc, readState());
    prevJourney?.reset?.();
  }

  function build(st) {
    ensurePracticeStyle(doc);
    const fj = st.firstJob || {};
    const initBrand = pickSafeText64(fj.brand);
    const initProd = pickSafeText64(fj.product);
    const rawProdTrim = typeof fj.product === 'string' ? fj.product.trim() : '';
    const initTarget = cleanServerLine(fj.target, 64);
    const initIndustry = cleanServerLine(fj.industry, 64);
    const rawPriceClean = typeof fj.price === 'number' && Number.isFinite(fj.price)
      ? String(fj.price)
      : typeof fj.price === 'string'
        ? stripBrokenSurrogates(fj.price.replace(SINGLE_INVIS_G, ' ')).trim()
        : '';
    const rawPriceLabel = rawPriceClean.length > 64 ? `${cleanServerLine(rawPriceClean, 64)}…` : rawPriceClean;
    const autoPrice = parseSingleWonPrice(fj.price);
    const initSpec = matchIndustrySpec(initIndustry);
    const importedUnit = resolveSetupUnit(doc, st);
    const initUnit = importedUnit || (initSpec ? initSpec.unit : '');

    const myEpoch = ++desk.paidEpoch;
    const myKey = makeKey(st);
    const dirtyFields = new Set();
    // 장부와 초안은 이번 주문 화면에서만 공유한다. 다시 지으면 이전 요청은 이전 화면의 상태만 본다.
    const panel = {
      prefApplied: false,
      lastQuoteRes: null,
      deskRecord: null,
      listLoaded: false,
      listLoadError: '',
      paidBooted: false,
      // 지금 초안을 만들 때 대조한 가격표. 장부를 읽지 못한 채 만든 초안은 가격표 없이 계산했으니 빈 표로 적고 그 사실(unread)을 남긴다
      draftRates: null,
      journeyWriteBusy: 0,
      journeyWriteGen: 0,
      unitNoticeActive: Boolean(importedUnit),
    };
    const ratesSigOf = (rec) => JSON.stringify(rec && Array.isArray(rec.rates) ? rec.rates : []);
    let lastAutoGuideText = '';

    const box = el(doc, 'div', 'sst-box');
    box.setAttribute('data-outcome', 'paid');
    box.setAttribute('data-desk', 'paid-panel');
    const myStamp = st.stamp;
    const myVer = st.version;
    const myOrder = st.orderRef;
    const isPaidLive = () => {
      const cur = readState();
      return Boolean(
        myEpoch === desk.paidEpoch &&
        desk.paidRoot === box &&
        desk.paidKey === myKey &&
        cur &&
        cur.active &&
        canShowPaid(cur) &&
        cur.stamp === myStamp &&
        cur.version === myVer &&
        cur.orderRef === myOrder &&
        makeKey(cur) === myKey,
      );
    };

    const view = { doc, api, readState, canShowPaid, makeKey, syncAllControls, clear, sync };
    const order = { myEpoch, myKey, myStamp, myVer, myOrder, box, isPaidLive, dirtyFields, ratesSigOf };
    const initial = {
      initBrand, initProd, rawProdTrim, initTarget, initIndustry, rawPriceLabel, autoPrice, initUnit,
    };

    const quote = buildQuotePanel({ desk, panel, view, order, initial, formatReuseLine, st });
    const {
      fInd, fProd, fPrice, fQty, fMeasure, fTone, fBrand, fTerms, fInquiry, runBtn, quoteHintEl,
      resultEl, isInitialPendingVisible, renderInitialPendingResult, invalidatePaidDraft,
    } = quote;

    const board = buildTaskBoard({
      desk, panel, view, order, loadList, mutateDesk, dropStaleQuote, syncPaidGuideNotes,
    });
    const {
      memConsentChk, fTaskTitle, setBoardStatus, setTaskFeedback, isValidDeskRecord,
      renderDeskRecordView,
    } = board;

    const MULTI_RATE_NOTICE = '등록된 가격표가 여러 행일 때는 문의 내용에 상품명을 정확히 명시해야 해당 단가로 계산됩니다.';

    function hasMultiRates() {
      return Boolean(panel.deskRecord && Array.isArray(panel.deskRecord.rates) && panel.deskRecord.rates.length > 1);
    }

    /* ratesSig는 지금 가격표다. 대조할 수 없으면 null을 주고, 그때는 초안을 숨기는 쪽을 고른다 */
    function dropStaleQuote(ratesSig) {
      if (!panel.paidBooted || !panel.draftRates) return;
      if (panel.draftRates.sig === ratesSig) {
        panel.draftRates.unread = false;
        return;
      }
      const { unread } = panel.draftRates;
      panel.draftRates = null;
      const hasStaleResult = Boolean(resultEl && !resultEl.hidden && !isInitialPendingVisible());
      const hadActive = Boolean(desk.quoteBusy || panel.lastQuoteRes || desk.copyButtons.length > 0 || hasStaleResult);
      if (desk.quoteBusy) {
        desk.quoteSeq += 1;
        desk.quoteBusy = false;
      }
      if (hadActive) {
        invalidatePaidDraft();
        // 사람이 입력을 고친 것이 아니니 까닭도 그렇게 적는다(12-17 재개 화면 검수 Fable F1). 장부를 못 읽는 동안 만든 초안이면 가격표가 바뀐 것이 아니라 이제 불러온 것이다(12-19)
        if (quoteHintEl) {
          quoteHintEl.textContent = (unread ? '저장한 가격표를 불러와' : '가격표가 바뀌어')
            + ' 이전 초안을 숨겼습니다. 초안 만들기를 눌러 최신 결과를 확인해 주세요.';
        }
        panel.lastQuoteRes = null;
        if (resultEl && !resultEl.hidden) {
          clearNode(resultEl);
          resultEl.hidden = true;
        }
        syncAllControls();
      }
    }

    function syncPaidGuideNotes() {
      if (!panel.paidBooted || !quoteHintEl || desk.quoteBusy || (resultEl && !resultEl.hidden)) return;
      const unitNotice =
        panel.unitNoticeActive && importedUnit && !dirtyFields.has('unit') && fMeasure?.inp?.value === importedUnit
          ? `소개글에서 불러온 단위(${importedUnit})를 기본값으로 제안했습니다. 단가와 단위 등 입력 내용을 직접 확인해 주세요.`
          : '';
      const parts = [];
      if (unitNotice) parts.push(unitNotice);
      if (hasMultiRates()) parts.push(MULTI_RATE_NOTICE);
      const nextAuto = parts.join(' ');
      const curText = String(quoteHintEl.textContent ?? '').trim();
      if (!curText || curText === lastAutoGuideText) {
        lastAutoGuideText = nextAuto;
        quoteHintEl.hidden = !nextAuto;
        quoteHintEl.textContent = nextAuto;
      } else if (hasMultiRates() && !curText.includes(MULTI_RATE_NOTICE)) {
        quoteHintEl.hidden = false;
        quoteHintEl.textContent = `${curText} ${MULTI_RATE_NOTICE}`;
      } else if (!hasMultiRates() && curText.includes(MULTI_RATE_NOTICE)) {
        const stripped = curText.replace(MULTI_RATE_NOTICE, '').trim();
        quoteHintEl.hidden = !stripped;
        quoteHintEl.textContent = stripped;
      }
    }

    const applyPreferenceIfSafe = (rec) => {
      if (!rec || rec.changed || !rec.preference || typeof rec.preference !== 'object') return;
      const curProd = fProd.inp.value.trim();
      if (!initProd || curProd !== initProd) return;
      const pf = rec.preference;
      let appliedAny = false;
      let valueChanged = false;
      if (!dirtyFields.has('price') && typeof pf.price === 'number' && Number.isSafeInteger(pf.price) && pf.price >= 1 && pf.price <= 1000000000) {
        const next = String(pf.price);
        if (fPrice.inp.value !== next) valueChanged = true;
        fPrice.inp.value = next;
        appliedAny = true;
      }
      if (!dirtyFields.has('unit') && !importedUnit && fMeasure.inp.value === initUnit && typeof pf.unit === 'string' && /^[A-Za-z가-힣]{1,8}$/.test(pf.unit.trim())) {
        const next = pf.unit.trim();
        if (fMeasure.inp.value !== next) valueChanged = true;
        fMeasure.inp.value = next;
        appliedAny = true;
      }
      if (!dirtyFields.has('tone') && TONE_SET.has(pf.tone)) {
        if (fTone.sel.value !== pf.tone) valueChanged = true;
        fTone.sel.value = pf.tone;
        appliedAny = true;
      }
      if (!dirtyFields.has('terms') && typeof pf.terms === 'string' && !hasMultiBadChars(pf.terms) && pf.terms.length <= 240) {
        const next = pf.terms.trim();
        if (fTerms.inp.value !== next) valueChanged = true;
        fTerms.inp.value = next;
        appliedAny = true;
      }
      if (appliedAny) {
        panel.prefApplied = true;
        if (valueChanged && (desk.quoteBusy || panel.lastQuoteRes || desk.copyButtons.length > 0)) {
          invalidatePaidDraft();
        }
      }
    };

    const revertAppliedPref = () => {
      if (!panel.prefApplied) return false;
      panel.prefApplied = false;
      let reverted = false;
      if (!dirtyFields.has('price')) {
        const next = autoPrice !== null ? String(autoPrice) : '';
        if (fPrice.inp.value !== next) reverted = true;
        fPrice.inp.value = next;
      }
      if (!dirtyFields.has('unit')) {
        const spec = matchIndustrySpec(fInd.sel.value);
        const next = dirtyFields.has('industry') ? (spec ? spec.unit : '') : initUnit;
        if (fMeasure.inp.value !== next) reverted = true;
        fMeasure.inp.value = next;
      }
      if (!dirtyFields.has('tone')) {
        if (fTone.sel.value !== 'polite') reverted = true;
        fTone.sel.value = 'polite';
      }
      if (!dirtyFields.has('terms')) {
        if (fTerms.inp.value !== '') reverted = true;
        fTerms.inp.value = '';
      }
      return reverted;
    };

    async function loadList(isInitial, preserveNotice) {
      const cur = readState();
      if (myEpoch !== desk.paidEpoch || !canShowPaid(cur) || makeKey(cur) !== myKey) return;
      if (!cur.orderRef) {
        panel.listLoaded = false;
        panel.listLoadError = '유료 주문 식별 정보를 확인한 뒤 기기 기록을 불러옵니다.';
        renderDeskRecordView();
        return;
      }
      const mySeq = ++desk.deskSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      const reqOrder = cur.orderRef;
      desk.deskBusy = 'list';
      if (!preserveNotice) {
        setBoardStatus('', '기기에 저장된 기준과 할 일 목록을 불러오고 있습니다.');
      }
      syncAllControls(cur);

      let res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'list', orderRef: reqOrder },
      });

      if (!res.ok && res.transient && myEpoch === desk.paidEpoch && mySeq === desk.deskSeq) {
        const mid = readState();
        if (canShowPaid(mid) && mid.stamp === reqStamp && mid.version === reqVer && mid.orderRef === reqOrder) {
          res = await callDesk(api, {
            stamp: reqStamp,
            version: reqVer,
            cmd: { op: 'list', orderRef: reqOrder },
          });
        }
      }
      if (res.ok && !isValidDeskRecord(res.desk)) {
        res = { ok: false, code: '' };
      }

      if (myEpoch !== desk.paidEpoch || mySeq !== desk.deskSeq) return;
      desk.deskBusy = '';
      const after = readState();
      if (!canShowPaid(after) || after.stamp !== reqStamp || after.version !== reqVer || after.orderRef !== reqOrder || makeKey(after) !== myKey) {
        sync();
        return;
      }

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          clear();
          return;
        }
        panel.listLoaded = false;
        panel.deskRecord = null;
        panel.listLoadError = mapDeskError(res.code, 'list');
        if (!preserveNotice) setBoardStatus('err', panel.listLoadError);
        renderDeskRecordView();
        return;
      }

      panel.deskRecord = res.desk;
      panel.listLoaded = true;
      panel.listLoadError = '';
      if (isInitial) applyPreferenceIfSafe(panel.deskRecord);
      if (!preserveNotice) {
        setBoardStatus(
          panel.deskRecord.changed ? 'err' : 'ok',
          panel.deskRecord.changed
            ? NEON_COPY.businessMemory.conflictNotice
            : isInitial
              ? '기기 기록을 확인했습니다.'
              : '최신 기기 기록을 다시 불러왔습니다.',
        );
      }
      renderDeskRecordView();
      return true;
    }

    async function mutateDesk(kind, extraCmd) {
      const cur = readState();
      if (desk.deskBusy || myEpoch !== desk.paidEpoch || !cur.active || !canShowPaid(cur) || makeKey(cur) !== myKey) {
        sync();
        return;
      }
      if (!cur.orderRef) {
        setBoardStatus('err', '주문 번호가 확인되지 않아 저장할 수 없습니다. 재조회 후 다시 시도해 주세요.');
        return;
      }
      const rev = typeof panel.deskRecord?.rev === 'string' ? panel.deskRecord.rev : '';
      if (!panel.listLoaded || !rev) {
        setBoardStatus('err', '먼저 최신 기록 상태를 불러온 뒤 진행해 주세요. 목록을 다시 조회합니다.');
        await loadList(false, true);
        return;
      }

      const mySeq = ++desk.deskSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      const reqOrder = cur.orderRef;
      desk.deskBusy = kind;
      setBoardStatus('', '요청한 기기 기록을 반영하고 있습니다.');
      if (kind === 'add' || kind === 'finish' || kind === 'remove') setTaskFeedback('', '');
      syncAllControls(cur);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: {
          ...extraCmd,
          orderRef: reqOrder,
          rev,
        },
      });

      if (myEpoch !== desk.paidEpoch || mySeq !== desk.deskSeq) return;
      desk.deskBusy = '';
      const after = readState();
      if (!canShowPaid(after) || after.stamp !== reqStamp || after.version !== reqVer || after.orderRef !== reqOrder || makeKey(after) !== myKey) {
        sync();
        return;
      }

      if (res.ok && !isValidDeskRecord(res.desk)) {
        panel.listLoaded = false;
        panel.deskRecord = null;
        panel.listLoadError = mapDeskError('', 'list');
        setBoardStatus('err', panel.listLoadError);
        if (kind === 'add' || kind === 'finish' || kind === 'remove') setTaskFeedback('err', panel.listLoadError);
        renderDeskRecordView();
        return;
      }

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          clear();
          return;
        }
        const errMsg = mapDeskError(res.code, kind);
        setBoardStatus('err', errMsg);
        if (kind === 'add' || kind === 'finish' || kind === 'remove') setTaskFeedback('err', errMsg);
        syncAllControls(after);
        if (res.code === 'STALE' || res.code === 'VERSION_CONFLICT' || res.transient) {
          await loadList(false, true);
        }
        return;
      }

      panel.deskRecord = res.desk;
      panel.listLoaded = true;
      panel.listLoadError = '';
      if (kind === 'learn') {
        setBoardStatus('ok', '이 사업 기준을 기기에 기억했습니다. 다음 방문 때 자동으로 반영됩니다.');
      } else if (kind === 'forget') {
        memConsentChk.checked = false;
        if (revertAppliedPref()) invalidatePaidDraft();
        setBoardStatus('ok', '기억된 사업 기준을 해제했습니다.');
      } else if (kind === 'add') {
        fTaskTitle.inp.value = '';
        setBoardStatus('ok', '새 할 일을 기기에 등록했습니다.');
        setTaskFeedback('ok', '할 일을 등록했습니다. 기한순으로 상단에서 바로 확인할 수 있습니다.');
      } else if (kind === 'finish') {
        setBoardStatus('ok', '확인 후 완료 처리를 마쳤습니다. 외부 발송 없이 기기 기록만 갱신되었습니다.');
        setTaskFeedback('ok', '할 일을 완료 처리하고 월간 기록에 반영했습니다.');
      } else if (kind === 'remove') {
        setBoardStatus('ok', '선택한 할 일 기록을 삭제했습니다.');
        setTaskFeedback('ok', '할 일 기록을 삭제했습니다.');
      }
      renderDeskRecordView();
    }

    const actions = bindPaidActions({
      desk, panel, view, order, initial, quote, board, revertAppliedPref, syncPaidGuideNotes, loadList,
      hasMultiRates, MULTI_RATE_NOTICE, mutateDesk,
    });
    const { runSelfCheck } = actions;

    desk.paidKey = myKey;
    desk.paidRoot = box;
    desk.quoteControls = [
      fInd.sel,
      fProd.inp,
      fPrice.inp,
      fQty.inp,
      fMeasure.inp,
      fTone.sel,
      fBrand.inp,
      fTerms.inp,
      fInquiry.area,
      runBtn,
    ];

    connectPaidJourney({
      desk, panel, view, order, initial, quote, board, actions, wipedRates, loadList, dropStaleQuote,
      syncPaidGuideNotes,
    });

    paidReloadByApi.set(api, triggerReload);
    renderInitialPendingResult();
    renderDeskRecordView();
    desk.initLoading = true;
    const prevQuoteHint = quoteHintEl.textContent;
    const prevQuoteHintHidden = quoteHintEl.hidden;
    const initQuoteHint = '기억된 사업 기준을 조회하는 중입니다. 미확정 단가 사용을 막기 위해 첫 조회가 끝날 때까지 견적 입력과 초안 만들기가 잠시 잠깁니다.';
    quoteHintEl.hidden = false;
    quoteHintEl.textContent = initQuoteHint;
    const initLoadP = loadList(true, false);
    syncAllControls();
    Promise.resolve(initLoadP).finally(() => {
      if (myEpoch === desk.paidEpoch) {
        desk.initLoading = false;
        if (quoteHintEl.textContent === initQuoteHint) {
          quoteHintEl.textContent = prevQuoteHint;
          quoteHintEl.hidden = prevQuoteHintHidden;
        }
        syncAllControls();
        if (panel.checkShown) runSelfCheck();
      }
    });
  }

  function mount(container) {
    if (!container) {
      paidHost = null;
      clear();
      return;
    }
    paidHost = container;
    const st = readState();
    bindWipedRates(st);
    if (!canShowPaid(st)) {
      clear();
      return;
    }
    const nextKey = makeKey(st);
    if (!desk.paidRoot || desk.paidKey !== nextKey) {
      clear();
      build(st);
    } else if (desk.reuseEl && typeof formatReuseLine === 'function') {
      desk.reuseEl.textContent = formatReuseLine(st.days);
    }
    syncAllControls(st);
    detachNode(desk.paidRoot);
    container.appendChild(desk.paidRoot);
    desk.journeyCtl?.update?.();
  }

  function sync() {
    const st = readState();
    bindWipedRates(st);
    if (!canShowPaid(st)) {
      if (desk.paidRoot || desk.paidKey) clear();
      return;
    }
    if (!desk.paidRoot || desk.paidKey !== makeKey(st)) {
      if (paidHost) mount(paidHost);
      else if (desk.paidRoot || desk.paidKey) clear();
      return;
    }
    if (desk.reuseEl && typeof formatReuseLine === 'function') {
      desk.reuseEl.textContent = formatReuseLine(st.days);
    }
    syncAllControls(st);
    desk.journeyCtl?.update?.();
  }

  function onErased() {
    wipedRates.value = null;
    if (desk.eraseHandlerFn && desk.paidRoot) {
      desk.eraseHandlerFn();
    } else if (desk.reloadFn && desk.paidRoot) {
      desk.reloadFn();
    }
  }

  return {
    mount,
    sync,
    clear,
    onErased,
    reset: clear,
    dispose() {
      paidHost = null;
      clear();
    },
  };
}
