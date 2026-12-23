import {
  el, MISSING, INDUSTRY_SPECS, TONE_OPTIONS, NEON_COPY, clearNode, cleanServerLine, fmtWon,
  stripBrokenSurrogates,
} from './common.mjs';
import { makeSelect, makeTextInput, makeTextArea, createCopyCard } from './controls.mjs';

export function buildQuotePanel({ desk, panel, view, order, initial, formatReuseLine, st }) {
  const { doc, readState, canShowPaid, makeKey, syncAllControls, sync } = view;
  const { myEpoch, myKey, box, dirtyFields } = order;
  const {
    initBrand, initProd, rawProdTrim, initTarget, initIndustry, rawPriceLabel, autoPrice, initUnit,
  } = initial;

  const head = el(doc, 'div', 'sst-line');
  head.appendChild(el(doc, 'strong', '', '내 사업 첫 업무 초안'));
  head.appendChild(
    el(
      doc,
      'p',
      'sdz-note',
      '본인 주문과 이 기기에 저장된 사업 정보에 신규 문의와 진행 조건을 더해 맞춤 견적, 고객 답장, 상품 소개 초안을 만듭니다. 문의 원문과 초안은 저장하거나 외부로 보내지 않으니 확인 후 직접 복사해 사용해 주세요.',
    ),
  );
  head.appendChild(el(doc, 'p', 'sdz-note', '계정이나 주문, 사업 정보가 바뀌면 이전 초안을 즉시 비웁니다.'));
  head.appendChild(
    el(
      doc,
      'p',
      'sdz-note',
      `비어 있거나 미확정인 항목은 ${MISSING}로 표시하며 조건이 모두 확인되었을 때만 금액을 약속합니다.`,
    ),
  );
  head.appendChild(
    el(
      doc,
      'p',
      'sdz-note',
      `사업 정보 기준 업종은 ${initIndustry || MISSING}, 주요 고객층은 ${initTarget || MISSING}, 등록 가격은 ${rawPriceLabel || MISSING}입니다.`,
    ),
  );
  const reuseText = typeof formatReuseLine === 'function'
    ? formatReuseLine(st.days)
    : '7일과 30일 셀프 점검 재방문 때도 저장된 사업 정보로 초안을 다시 만들 수 있습니다.';
  desk.reuseEl = el(doc, 'p', 'sdz-note sst-fb', reuseText);
  head.appendChild(desk.reuseEl);

  if (!initProd) {
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note sst-fb',
        rawProdTrim
          ? (rawProdTrim.length > 64
              ? '등록된 상품명이 64자를 넘어 잘라서 자동 채우지 않았습니다. 사용할 상품명을 64자 이내로 직접 입력해 주세요.'
              : '등록된 상품명에 줄바꿈이나 제어 문자가 있어 자동 채우지 않았습니다. 사용할 상품명을 64자 이내로 직접 입력해 주세요.')
          : '등록된 상품명이 없어 상품명 칸을 비워 두었습니다. 사용할 상품명을 64자 이내로 직접 입력해 주세요.',
      ),
    );
  }
  if (autoPrice === null) {
    head.appendChild(
      el(
        doc,
        'p',
        'sdz-note sst-fb',
        rawPriceLabel
          ? '등록 가격이 협의 또는 범위형이거나 단일 원화 정가로 확인되지 않아 단가 칸을 비워 두었습니다. 정가 단가를 입력하거나 미확정 확인 질문 초안을 생성해 보세요.'
          : '등록된 단가 정보가 없어 단가 칸을 비워 두었습니다. 원 단위 정수 단가를 입력하거나 미확정 확인 질문 초안을 생성해 보세요.',
      ),
    );
  }
  box.appendChild(head);

  const industryOpts = [['', '미분류 직접 확인']];
  if (initIndustry && !INDUSTRY_SPECS.some((sp) => sp.industry === initIndustry)) {
    industryOpts.push([initIndustry, `${initIndustry} (등록 업종)`]);
  }
  INDUSTRY_SPECS.forEach((sp) => {
    industryOpts.push([sp.industry, `${sp.industry} (권장 단위 ${sp.unit})`]);
  });

  const grid = el(doc, 'div', 'sst-grid');
  const fInd = makeSelect(doc, { label: '업종', deskId: 'paid-industry', options: industryOpts, initVal: initIndustry });
  const fProd = makeTextInput(doc, {
    label: '상품명',
    help: '1자부터 64자까지',
    maxLen: 64,
    numeric: false,
    dataAttr: 'data-job-product',
    initVal: initProd,
  });
  const fPrice = makeTextInput(doc, {
    label: '단가(원)',
    help: '1원부터 10억원까지 정수, 미확정 시 빈칸',
    maxLen: 0,
    numeric: true,
    dataAttr: 'data-job-unit',
    initVal: autoPrice !== null ? String(autoPrice) : '',
  });
  const fQty = makeTextInput(doc, {
    label: '수량',
    help: '1부터 1000까지 정수, 비우면 문의 원문에서 확인',
    maxLen: 0,
    numeric: true,
    dataAttr: 'data-job-qty',
    initVal: '',
  });
  const fMeasure = makeTextInput(doc, {
    label: '직접 단위',
    help: '비우면 업종 자동 또는 1자부터 8자까지',
    maxLen: 8,
    numeric: false,
    deskId: 'paid-unit',
    initVal: initUnit,
  });
  const fTone = makeSelect(doc, { label: '답장 말투', deskId: 'paid-tone', options: TONE_OPTIONS, initVal: 'polite' });
  const fBrand = makeTextInput(doc, {
    label: '상호(선택)',
    help: '64자 이내',
    maxLen: 64,
    numeric: false,
    dataAttr: 'data-job-brand',
    initVal: initBrand,
  });
  const fTerms = makeTextInput(doc, {
    label: '진행 조건(선택)',
    help: '납품 범위, 수정 횟수, 일정 조건 등 240자 이내',
    maxLen: 240,
    numeric: false,
    deskId: 'paid-terms',
    initVal: '',
  });

  grid.appendChild(fInd.wrap);
  grid.appendChild(fProd.wrap);
  grid.appendChild(fPrice.wrap);
  grid.appendChild(fQty.wrap);
  grid.appendChild(fMeasure.wrap);
  grid.appendChild(fTone.wrap);
  grid.appendChild(fBrand.wrap);
  grid.appendChild(fTerms.wrap);
  box.appendChild(grid);

  const fInquiry = makeTextArea(doc, {
    label: '받은 고객 문의 원문(선택)',
    help: '1200자 이하, 원문만으로 수량과 일정 요청을 확인하며 저장하지 않음',
    maxLen: 1200,
    rows: 3,
    deskId: 'paid-inquiry',
    placeholder: '고객에게 받은 메시지나 문의 글을 붙여넣으면 수량과 요청 일정, 수정 조건을 분석합니다',
  });
  box.appendChild(fInquiry.wrap);

  const act = el(doc, 'div', 'sst-act');
  const actRow = el(doc, 'div', 'sdz-actions');
  const runBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.inquiryDraft.buttons.generate);
  runBtn.type = 'button';
  runBtn.setAttribute('type', 'button');
  runBtn.setAttribute('data-job-run', '');
  runBtn.setAttribute('data-desk', 'paid-quote-run');

  desk.quoteCancelBtn = el(doc, 'button', 'sdz-btn', '취소');
  desk.quoteCancelBtn.type = 'button';
  desk.quoteCancelBtn.setAttribute('type', 'button');
  desk.quoteCancelBtn.setAttribute('data-desk', 'paid-quote-cancel');
  desk.quoteCancelBtn.hidden = true;

  actRow.appendChild(runBtn);
  actRow.appendChild(desk.quoteCancelBtn);
  act.appendChild(actRow);

  const quoteHintEl = el(doc, 'p', 'sdz-note sst-fb', '');
  quoteHintEl.hidden = true;
  quoteHintEl.setAttribute('data-desk', 'paid-quote-hint');
  act.appendChild(quoteHintEl);
  box.appendChild(act);

  const resultEl = el(doc, 'div', 'sst-act');
  resultEl.setAttribute('data-job-result', '');
  resultEl.setAttribute('data-desk', 'paid-quote-result');
  resultEl.setAttribute('role', 'status');
  resultEl.setAttribute('aria-live', 'polite');
  box.appendChild(resultEl);

  const journeyHost = el(doc, 'div');
  journeyHost.setAttribute('data-desk', 'paid-journey-host');
  box.appendChild(journeyHost);

  let initialPendingActive = false;
  let initialPendingLead = null;
  let initialPendingSeq = 0;
  let initialPendingText = '';
  const pickResultLead = () =>
    resultEl.firstChild || resultEl.children?.[0] || resultEl.childNodes?.[0] || null;
  const clearInitialPendingState = () => {
    initialPendingActive = false;
    initialPendingLead = null;
  };
  const isInitialPendingVisible = () =>
    Boolean(
      initialPendingActive &&
        resultEl &&
        !resultEl.hidden &&
        !desk.quoteBusy &&
        !panel.lastQuoteRes &&
        desk.copyButtons.length === 0 &&
        desk.draftSeq === initialPendingSeq &&
        resultEl.textContent === initialPendingText &&
        (!initialPendingLead || pickResultLead() === initialPendingLead),
    );

  const renderInitialPendingResult = () => {
    desk.draftSeq += 1;
    desk.copyButtons = [];
    clearNode(resultEl);
    resultEl.hidden = false;
    const leadEl = el(doc, 'strong', '', `예상 합계 금액 ${MISSING}`);
    resultEl.appendChild(leadEl);
    resultEl.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        `수량이나 받은 문의 원문을 입력한 뒤 초안 만들기를 눌러 주세요. 미확정 항목은 ${MISSING}로 남겨 두며 확정 전에는 금액을 약속하지 않습니다.`,
      ),
    );
    resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.guide));
    initialPendingActive = true;
    initialPendingLead = pickResultLead() === leadEl ? leadEl : null;
    initialPendingSeq = desk.draftSeq;
    initialPendingText = resultEl.textContent;
  };

  const renderQuoteResponse = (d) => {
    clearInitialPendingState();
    const myDraftSeq = ++desk.draftSeq;
    panel.lastQuoteRes = d;
    desk.copyButtons = [];
    clearNode(resultEl);
    resultEl.hidden = false;

    const isReady = d.ready === true && typeof d.total === 'number' && Number.isFinite(d.total);
    const unitStr = typeof d.unit === 'string' ? cleanServerLine(d.unit, 16) : '';
    const priceDisp = typeof d.price === 'number' && Number.isFinite(d.price) ? `${fmtWon(d.price)}원` : MISSING;
    const qtyDisp = typeof d.qty === 'number' && Number.isFinite(d.qty) ? `${fmtWon(d.qty)}${unitStr}` : MISSING;

    const sumLine = el(
      doc,
      'strong',
      '',
      isReady
        ? `예상 합계 금액 ${fmtWon(d.total)}원 (기준 단가 ${priceDisp}, 수량 ${qtyDisp})`
        : `예상 합계 금액 ${MISSING} (기준 단가 ${priceDisp}, 수량 ${qtyDisp})`,
    );
    sumLine.setAttribute('data-desk', 'quote-summary');
    resultEl.appendChild(sumLine);

    const metaBits = [];
    if (typeof d.label === 'string' && d.label.trim()) metaBits.push(cleanServerLine(d.label, 48));
    if (unitStr) metaBits.push(`적용 단위 ${unitStr}`);
    if (typeof d.date === 'string' && d.date.trim()) {
      metaBits.push(`요청 희망일 ${cleanServerLine(d.date, 32)} (일정 확정 전 확인 필요)`);
    }
    if (typeof d.revisions === 'number' && Number.isFinite(d.revisions)) {
      metaBits.push(`확인된 수정 횟수 ${d.revisions}회`);
    }
    if (metaBits.length) {
      resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', metaBits.join(', ')));
    }

    if (!isReady) {
      const unconf = el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.unconfirmedNotice);
      unconf.setAttribute('data-tone', 'err');
      resultEl.appendChild(unconf);
    }

    if (Array.isArray(d.flags) && d.flags.length > 0) {
      const flagWrap = el(doc, 'div', 'sst-box');
      flagWrap.setAttribute('data-desk', 'quote-flags');
      flagWrap.appendChild(el(doc, 'strong', '', '확인이 필요한 원인'));
      d.flags.forEach((rawFlag) => {
        const txt = typeof rawFlag === 'string' ? stripBrokenSurrogates(rawFlag).trim() : '';
        if (txt) {
          const p = el(doc, 'p', 'sdz-note sst-fb', txt);
          p.setAttribute('data-tone', 'err');
          flagWrap.appendChild(p);
        }
      });
      flagWrap.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.priceGuardNotice));
      resultEl.appendChild(flagWrap);
    }

    const canCopyNow = () => {
      const cur = readState();
      return Boolean(
        myEpoch === desk.paidEpoch &&
        myDraftSeq === desk.draftSeq &&
        box.parentNode &&
        box.isConnected !== false &&
        cur.active &&
        canShowPaid(cur) &&
        makeKey(cur) === myKey,
      );
    };

    if (Array.isArray(d.questions) && d.questions.length > 0) {
      const qLines = d.questions
        .map((q) => (typeof q === 'string' ? stripBrokenSurrogates(q).trim() : ''))
        .filter(Boolean);
      if (qLines.length) {
        const qCard = createCopyCard(doc, {
          title: '고객에게 보낼 확인 질문',
          bodyText: qLines.join('\n'),
          btnLabel: '확인 질문 복사',
          jobCopyKind: '',
          deskKind: 'questions',
          canCopyNow,
          onStale: () => sync(),
        });
        desk.copyButtons.push(qCard.btn);
        resultEl.appendChild(qCard.card);
      }
    }

    const canFillQty = !fQty.inp.value.trim() && typeof d.qty === 'number' && Number.isSafeInteger(d.qty) && d.qty >= 1 && d.qty <= 1000;
    const canFillUnit = !fMeasure.inp.value.trim() && Boolean(unitStr) && /^[A-Za-z가-힣]{1,8}$/.test(unitStr);
    if (canFillQty || canFillUnit) {
      const fillRow = el(doc, 'div', 'sdz-actions');
      const fillBtn = el(doc, 'button', 'sdz-btn', '확인된 수량과 단위 입력칸에 채우기');
      fillBtn.type = 'button';
      fillBtn.setAttribute('type', 'button');
      fillBtn.setAttribute('data-desk', 'apply-detected');
      const fillNote = el(doc, 'p', 'sdz-note sst-fb', '');
      fillNote.hidden = true;
      fillBtn.addEventListener('click', () => {
        if (!canCopyNow()) {
          sync();
          return;
        }
        if (canFillQty) {
          fQty.inp.value = String(d.qty);
          dirtyFields.add('qty');
        }
        if (canFillUnit) {
          fMeasure.inp.value = unitStr;
          dirtyFields.add('unit');
        }
        fillBtn.hidden = true;
        fillNote.hidden = false;
        fillNote.setAttribute('data-tone', 'ok');
        fillNote.textContent = '문의에서 확인된 수량과 단위를 입력칸에 반영했습니다. 등록 단가는 문의 금액으로 덮어쓰지 않고 그대로 유지했습니다.';
      });
      desk.copyButtons.push(fillBtn);
      fillRow.appendChild(fillBtn);
      resultEl.appendChild(fillRow);
      resultEl.appendChild(fillNote);
    }

    const draftEntries = [
      ['quote', '견적 초안', typeof d.quote === 'string' && d.quote.trim() ? stripBrokenSurrogates(d.quote.trim()) : MISSING, '견적 복사'],
      ['reply', '고객 답장 초안', typeof d.reply === 'string' && d.reply.trim() ? stripBrokenSurrogates(d.reply.trim()) : MISSING, '고객 답장 복사'],
      ['intro', '상품 소개 초안', typeof d.intro === 'string' && d.intro.trim() ? stripBrokenSurrogates(d.intro.trim()) : MISSING, '소개 글 복사'],
    ];
    const unconfirmedDraft =
      d.ready === false ||
      d.confirmed === false ||
      d.unitConfirmed === false ||
      d.qtyConfirmed === false ||
      d.quantityConfirmed === false ||
      d.needsClarification === true ||
      Boolean(typeof d.clarification === 'string' && d.clarification.trim()) ||
      (draftEntries[0][2] !== MISSING && draftEntries[0][2] === draftEntries[2][2]);
    if (unconfirmedDraft && draftEntries[1][2] === MISSING) {
      const clarifyTxt =
        typeof d.clarification === 'string' && d.clarification.trim()
          ? stripBrokenSurrogates(d.clarification.trim())
          : draftEntries[0][2];
      if (clarifyTxt !== MISSING) draftEntries[1][2] = clarifyTxt;
    }
    if (unconfirmedDraft && draftEntries[0][2] !== MISSING && draftEntries[0][2] !== draftEntries[1][2]) {
      const quoteHoldEl = el(doc, 'p', 'sdz-note', draftEntries[0][2]);
      quoteHoldEl.setAttribute('data-desk', 'quote-hold-note');
      quoteHoldEl.setAttribute?.('style', 'white-space:pre-line');
      resultEl.appendChild(quoteHoldEl);
    }
    (unconfirmedDraft ? [draftEntries[1]] : draftEntries).forEach(([kind, title, text, label]) => {
      const built = createCopyCard(doc, {
        title,
        bodyText: text,
        btnLabel: label,
        jobCopyKind: kind,
        deskKind: kind,
        canCopyNow,
        onStale: () => sync(),
      });
      desk.copyButtons.push(built.btn);
      resultEl.appendChild(built.card);
    });

    resultEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', NEON_COPY.inquiryDraft.guide));
    syncAllControls();
  };

  const invalidatePaidDraft = () => {
    clearInitialPendingState();
    if (desk.quoteBusy) {
      desk.quoteSeq += 1;
      desk.quoteBusy = false;
      syncAllControls();
    }
    panel.lastQuoteRes = null;
    panel.draftRates = null;
    desk.draftSeq += 1;
    desk.copyButtons.forEach((b) => {
      if (b) b.disabled = true;
    });
    desk.copyButtons = [];
    clearNode(resultEl);
    resultEl.hidden = true;
    quoteHintEl.hidden = false;
    quoteHintEl.textContent = '입력값이 수정되어 이전 초안을 숨겼습니다. 초안 만들기를 눌러 최신 결과를 확인해 주세요.';
  };

  return {
    fInd, fProd, fPrice, fQty, fMeasure, fTone, fBrand, fTerms, fInquiry, runBtn, quoteHintEl, resultEl,
    journeyHost, isInitialPendingVisible, renderInitialPendingResult, renderQuoteResponse,
    invalidatePaidDraft,
  };
}
