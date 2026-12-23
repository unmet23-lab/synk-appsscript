import { mountExamples } from '../solio-journey-view.mjs';
import {
  ensurePracticeStyle, el, NEON_COPY, INDUSTRY_SPECS, clearNode, matchIndustrySpec, checkNameInput,
  checkUnitInput, parseStrictInt, setInvalid, cleanServerLine, fmtWon, MISSING, stripBrokenSurrogates,
  detachNode,
} from './common.mjs';
import {
  getApiRunner, makeSelect, makeTextInput, callDesk, isFatalDeskCode, mapDeskError,
} from './controls.mjs';

export function createTrialDesk({ doc, api, get } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, sync() {}, reset() {}, dispose() {} };
  }

  let root = null, host = null, curStamp = '', curVer, curPhase = null, epoch = 0, reqSeq = 0, busy = false;
  let controls = [], runBtn = null, cancelBtn = null, guardBtn = null, examplesCtl = null;

  const readState = () => (typeof get === 'function' ? get() || {} : {});
  const canShow = (st) => Boolean(st && st.stamp && (st.phase === 'closed' || st.phase === 'offer'));

  function syncControls(st = readState()) {
    const dis = Boolean(!st.active || !canShow(st) || busy);
    controls.forEach((c) => {
      if (c) c.disabled = dis;
    });
    if (runBtn) runBtn.disabled = dis;
    if (guardBtn) guardBtn.disabled = Boolean(!st.active || !canShow(st));
    if (cancelBtn) {
      cancelBtn.hidden = !busy;
      cancelBtn.disabled = !busy || !st.active;
    }
  }

  function build(st) {
    ensurePracticeStyle(doc);
    const myEpoch = ++epoch;
    const box = el(doc, 'div', 'sst-box');
    box.setAttribute('data-outcome', 'trial');
    box.setAttribute('data-desk', 'trial-panel');

    const head = el(doc, 'div', 'sst-line');
    head.appendChild(el(doc, 'strong', '', '솔리오 무료 견적 예시와 첫 업무 준비'));
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '업종과 상품, 단가, 수량을 넣고 견적 미리보기를 누르면 결제나 발송 없이 견적이 바로 나옵니다. 설정 제안가는 한 번 49만원이고 월 구독과 따로입니다.',
      ),
    );
    head.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.unitPreview.guide));
    if (st.phase === 'closed') {
      head.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.paymentGuard.guide));
      const gRow = el(doc, 'div', 'sdz-actions');
      guardBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.paymentGuard.buttons.checkStatus);
      guardBtn.type = 'button';
      guardBtn.setAttribute('type', 'button');
      guardBtn.setAttribute('data-desk', 'payment-guard-btn');
      const gNote = el(doc, 'p', 'sdz-note sst-fb', '');
      gNote.hidden = true;
      gNote.setAttribute('data-desk', 'payment-guard-note');
      guardBtn.addEventListener('click', () => {
        gNote.hidden = !gNote.hidden;
        gNote.textContent = gNote.hidden
          ? ''
          : '현재 사업자 등록과 가맹 절차 전이므로 실제 결제와 환불 실행은 닫혀 있으며 이 화면의 무료 견적 미리보기만 저장 없이 확인할 수 있습니다.';
      });
      gRow.appendChild(guardBtn);
      head.appendChild(gRow);
      head.appendChild(gNote);
    }
    box.appendChild(head);

    const industryOptions = [
      ['', '미분류 직접 확인'],
      ...INDUSTRY_SPECS.map((sp) => [sp.industry, `${sp.industry} (권장 단위 ${sp.unit})`]),
    ];

    const grid = el(doc, 'div', 'sst-grid');
    const fInd = makeSelect(doc, { label: '업종', deskId: 'free-industry', options: industryOptions, initVal: '' });
    const fMeasure = makeTextInput(doc, {
      label: '적용 단위',
      help: '비우면 자동, 8자까지',
      maxLen: 8,
      numeric: false,
      deskId: 'free-unit',
      initVal: '개',
    });
    const fProd = makeTextInput(doc, {
      label: '상품명',
      help: '견적에 담을 이름',
      maxLen: 64,
      numeric: false,
      dataAttr: 'data-job-product',
      initVal: '맞춤 제작 답례품 세트',
    });
    const fPrice = makeTextInput(doc, {
      label: '단가',
      help: '원 단위 숫자',
      maxLen: 0,
      numeric: true,
      dataAttr: 'data-job-unit',
      initVal: '25000',
    });
    const fQty = makeTextInput(doc, {
      label: '수량',
      help: '1부터 1000까지',
      maxLen: 0,
      numeric: true,
      dataAttr: 'data-job-qty',
      initVal: '10',
    });
    const fBrand = makeTextInput(doc, {
      label: '상호(선택)',
      help: '견적에 넣을 가게 이름',
      maxLen: 64,
      numeric: false,
      dataAttr: 'data-job-brand',
      initVal: '',
    });

    grid.appendChild(fInd.wrap);
    grid.appendChild(fMeasure.wrap);
    let freeAutoProd = fProd.inp.value;
    let freeAutoPrice = fPrice.inp.value;
    let freeProdEdited = false;
    let freePriceEdited = false;
    ['input', 'change'].forEach((ev) => {
      fProd.inp.addEventListener(ev, () => {
        if (fProd.inp.value.trim() !== freeAutoProd) freeProdEdited = true;
      });
      fPrice.inp.addEventListener(ev, () => {
        if (fPrice.inp.value.trim() !== freeAutoPrice) freePriceEdited = true;
      });
    });
    grid.appendChild(fProd.wrap);
    grid.appendChild(fPrice.wrap);
    grid.appendChild(fQty.wrap);
    grid.appendChild(fBrand.wrap);
    box.appendChild(grid);

    const indGuideEl = el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.unitPreview.unclassifiedNotice);
    indGuideEl.setAttribute('data-desk', 'free-industry-guide');
    box.appendChild(indGuideEl);

    const act = el(doc, 'div', 'sst-act');
    const row = el(doc, 'div', 'sdz-actions');
    runBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.unitPreview.buttons.preview);
    runBtn.type = 'button';
    runBtn.setAttribute('type', 'button');
    runBtn.setAttribute('data-job-run', '');
    runBtn.setAttribute('data-desk', 'free-quote-run');

    const unitFocusBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.unitPreview.buttons.changeUnit);
    unitFocusBtn.type = 'button';
    unitFocusBtn.setAttribute('type', 'button');
    unitFocusBtn.setAttribute('data-desk', 'free-unit-change');

    cancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    cancelBtn.type = 'button';
    cancelBtn.setAttribute('type', 'button');
    cancelBtn.setAttribute('data-desk', 'free-quote-cancel');
    cancelBtn.hidden = true;

    row.appendChild(runBtn);
    row.appendChild(unitFocusBtn);
    row.appendChild(cancelBtn);
    act.appendChild(row);

    const hintEl = el(doc, 'p', 'sdz-note sst-fb', '');
    hintEl.hidden = true;
    act.appendChild(hintEl);
    box.appendChild(act);

    const resultEl = el(doc, 'div', 'sst-act');
    resultEl.setAttribute('data-job-result', '');
    resultEl.setAttribute('data-desk', 'free-quote-result');
    resultEl.setAttribute('role', 'status');
    resultEl.setAttribute('aria-live', 'polite');
    resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '견적 미리보기를 누르면 여기에 결과가 나옵니다.'));
    box.appendChild(resultEl);

    const examplesHost = el(doc, 'div');
    examplesHost.setAttribute('data-desk', 'free-examples-host');
    box.appendChild(examplesHost);

    const invalidate = () => {
      if (busy) {
        reqSeq += 1;
        busy = false;
        syncControls();
      }
      clearNode(resultEl);
      resultEl.hidden = true;
      hintEl.hidden = false;
      hintEl.textContent = NEON_COPY.unitPreview.guide;
    };

    fInd.sel.addEventListener('change', () => {
      const spec = matchIndustrySpec(fInd.sel.value);
      if (spec) {
        fMeasure.inp.value = spec.unit;
        if (!freeProdEdited && fProd.inp.value.trim() === freeAutoProd && spec.product) {
          freeAutoProd = String(spec.product).trim();
          fProd.inp.value = freeAutoProd;
        }
        const nextSpecPrice = spec.price != null ? String(spec.price).replace(/[^0-9]/g, '') : '';
        if (!freePriceEdited && fPrice.inp.value.trim() === freeAutoPrice && nextSpecPrice) {
          freeAutoPrice = nextSpecPrice;
          fPrice.inp.value = freeAutoPrice;
        }
        indGuideEl.textContent = `${spec.industry} 권장 단위는 ${spec.unit}이며 예시 품목은 ${spec.product}, 주요 확인 사항은 ${spec.check}입니다.`;
      } else {
        indGuideEl.textContent = NEON_COPY.unitPreview.unclassifiedNotice;
      }
      invalidate();
    });

    unitFocusBtn.addEventListener('click', () => {
      const cur = readState();
      if (busy || !cur.active || !canShow(cur)) return;
      const spec = matchIndustrySpec(fInd.sel.value);
      if (spec && !fMeasure.inp.value.trim()) {
        fMeasure.inp.value = spec.unit;
      }
      try {
        fMeasure.inp.focus?.();
        fMeasure.inp.select?.();
      } catch {}
    });

    [fMeasure.inp, fProd.inp, fPrice.inp, fQty.inp, fBrand.inp].forEach((inp) => {
      ['input', 'change'].forEach((ev) => inp.addEventListener(ev, invalidate));
    });

    cancelBtn.addEventListener('click', () => {
      if (!busy) return;
      reqSeq += 1;
      busy = false;
      clearNode(resultEl);
      hintEl.hidden = false;
      hintEl.textContent = '견적 미리보기를 취소했습니다.';
      syncControls();
    });

    runBtn.addEventListener('click', async () => {
      const cur = readState();
      if (busy || myEpoch !== epoch || !cur.active || !canShow(cur) || cur.stamp !== curStamp || cur.version !== curVer || cur.phase !== curPhase) {
        sync();
        return;
      }
      hintEl.hidden = true;
      hintEl.textContent = '';
      clearNode(resultEl);
      resultEl.hidden = false;

      const pChk = checkNameInput(fProd.inp.value, false, '상품명');
      const bChk = checkNameInput(fBrand.inp.value, true, '상호');
      const mChk = checkUnitInput(fMeasure.inp.value, true);
      const uVal = parseStrictInt(fPrice.inp.value, 1000000000);
      const qVal = parseStrictInt(fQty.inp.value, 1000);

      setInvalid(fProd.inp, !pChk.ok);
      setInvalid(fBrand.inp, !bChk.ok);
      setInvalid(fMeasure.inp, !mChk.ok);
      setInvalid(fPrice.inp, uVal === null);
      setInvalid(fQty.inp, qVal === null);

      if (uVal === null || qVal === null) {
        const errP = el(doc, 'p', 'sdz-note sst-fb', '수량은 1부터 1000까지, 단가는 1원부터 10억원까지 정수만 계산할 수 있습니다.');
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }
      if (!pChk.ok || !bChk.ok || !mChk.ok) {
        const msg = !pChk.ok ? pChk.msg : !bChk.ok ? bChk.msg : mChk.msg;
        const errP = el(doc, 'p', 'sdz-note sst-fb', msg);
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }

      const mySeq = ++reqSeq;
      const reqStamp = cur.stamp;
      const reqVer = cur.version;
      busy = true;
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '맞춤 견적 미리보기를 계산하고 있습니다.'));
      syncControls(cur);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: {
          op: 'quote',
          brand: bChk.val,
          industry: cleanServerLine(fInd.sel.value, 64),
          product: pChk.val,
          price: uVal,
          qty: qVal,
          unit: mChk.val,
          tone: 'polite',
          terms: '',
          inquiry: '',
        },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.active || !canShow(after) || after.stamp !== reqStamp || after.version !== reqVer || after.phase !== myPhase) {
        sync();
        return;
      }
      clearNode(resultEl);
      resultEl.hidden = false;
      syncControls(after);

      if (!res.ok) {
        if (isFatalDeskCode(res.code)) {
          reset();
          return;
        }
        const errP = el(doc, 'p', 'sdz-note sst-fb', mapDeskError(res.code, 'quote'));
        errP.setAttribute('data-tone', 'err');
        resultEl.appendChild(errP);
        return;
      }

      const d = res.desk;
      const ready = d.ready === true && typeof d.total === 'number' && Number.isFinite(d.total);
      const unitStr = typeof d.unit === 'string' ? cleanServerLine(d.unit, 16) : '';
      const priceTxt = typeof d.price === 'number' && Number.isFinite(d.price) ? `${fmtWon(d.price)}원` : MISSING;
      const qtyTxt = typeof d.qty === 'number' && Number.isFinite(d.qty) ? `${fmtWon(d.qty)}${unitStr}` : MISSING;
      const sumTxt = ready ? `예상 합계 금액 ${fmtWon(d.total)}원 (단가 ${priceTxt}, 수량 ${qtyTxt})` : `예상 합계 금액 ${MISSING}`;
      resultEl.appendChild(el(doc, 'strong', '', sumTxt));

      if (!ready) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.unconfirmedNotice));
      }
      if (typeof d.quote === 'string' && d.quote.trim()) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note', stripBrokenSurrogates(d.quote.trim())));
      }
      if (typeof d.reply === 'string' && d.reply.trim() && d.reply.trim() !== String(d.quote || '').trim()) {
        resultEl.appendChild(el(doc, 'p', 'sdz-note', stripBrokenSurrogates(d.reply.trim())));
      }
      if (Array.isArray(d.flags) && d.flags.length) {
        d.flags.forEach((flag) => {
          const txt = typeof flag === 'string' ? stripBrokenSurrogates(flag).trim() : '';
          if (txt) {
            const fp = el(doc, 'p', 'sdz-note sst-fb', txt);
            fp.setAttribute('data-tone', 'err');
            resultEl.appendChild(fp);
          }
        });
      }
      if (Array.isArray(d.questions) && d.questions.length) {
        d.questions.forEach((q) => {
          const txt = typeof q === 'string' ? stripBrokenSurrogates(q).trim() : '';
          if (txt) resultEl.appendChild(el(doc, 'p', 'sdz-note', `확인 질문   ${txt}`));
        });
      }
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.guide));
    });

    const myStamp = st.stamp;
    const myVer = st.version;
    const myPhase = st.phase;
    curStamp = myStamp;
    curVer = myVer;
    curPhase = myPhase;
    root = box;
    controls = [fInd.sel, fMeasure.inp, fProd.inp, fPrice.inp, fQty.inp, fBrand.inp, unitFocusBtn];
    const isTrialLive = () => {
      const cur = readState();
      return Boolean(
        myEpoch === epoch &&
        root === box &&
        cur &&
        cur.active &&
        canShow(cur) &&
        cur.stamp === myStamp &&
        cur.version === myVer &&
        cur.phase === myPhase &&
        curStamp === myStamp &&
        curVer === myVer &&
        curPhase === myPhase,
      );
    };
    examplesCtl = mountExamples({
      doc,
      host: examplesHost,
      live: isTrialLive,
      sources: [fInd.sel, fMeasure.inp, fProd.inp, fPrice.inp, fQty.inp, fBrand.inp],
      fields: () => {
        const indChk = checkNameInput(fInd.sel.value, true, '업종');
        const bChk = checkNameInput(fBrand.inp.value, true, '상호');
        const pChk = checkNameInput(fProd.inp.value, false, '상품명');
        const mChk = checkUnitInput(fMeasure.inp.value, true);
        const uVal = parseStrictInt(fPrice.inp.value, 1000000000);
        const rawQty = String(fQty.inp.value ?? '').trim();
        const qVal = rawQty ? parseStrictInt(rawQty, 1000) : null;
        if (!indChk.ok || !bChk.ok || !pChk.ok || !mChk.ok || uVal === null || (rawQty && qVal === null)) {
          return null;
        }
        return {
          op: 'quote',
          industry: indChk.val,
          brand: bChk.val,
          product: pChk.val,
          price: uVal,
          unit: mChk.val,
          qty: qVal,
          terms: '',
          tone: 'polite',
          inquiry: '',
        };
      },
      ask: async (cmd) => {
        if (!isTrialLive()) return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
        if (!cmd || typeof cmd !== 'object' || Array.isArray(cmd)) {
          return { ok: false, code: 'VALUE', transient: false };
        }
        const res = await callDesk(api, {
          stamp: myStamp,
          version: myVer,
          cmd: { ...cmd },
        });
        if (!isTrialLive()) {
          sync();
          return { ok: false, code: 'ACCOUNT_CHANGED', transient: false };
        }
        if (!res.ok && isFatalDeskCode(res.code)) {
          reset();
          return { ok: false, code: res.code, transient: false };
        }
        return res;
      },
    });
  }

  function reset() {
    epoch += 1;
    reqSeq += 1;
    busy = false;
    const prevExamples = examplesCtl;
    examplesCtl = null;
    detachNode(root);
    curStamp = '';
    root = null;
    controls = [];
    runBtn = null;
    cancelBtn = null;
    guardBtn = null;
    curVer = undefined;
    curPhase = null;
    prevExamples?.reset?.();
  }

  function mount(container) {
    if (!container) {
      host = null;
      reset();
      return;
    }
    host = container;
    const st = readState();
    if (!st.active || !canShow(st)) {
      reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version || curPhase !== st.phase) {
      reset();
      build(st);
    }
    syncControls(st);
    detachNode(root);
    container.appendChild(root);
    examplesCtl?.update?.();
  }

  function sync() {
    const st = readState();
    if (!st.active || !canShow(st)) {
      if (root || curStamp) reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version || curPhase !== st.phase) {
      if (host) mount(host);
      else if (root || curStamp) reset();
      return;
    }
    syncControls(st);
    examplesCtl?.update?.();
  }

  return {
    mount,
    sync,
    reset,
    dispose() {
      host = null;
      reset();
    },
  };
}
