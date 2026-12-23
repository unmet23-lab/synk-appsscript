import {
  displayBadges, isFollowupDone, statusTone, providerName, fmtDateTime, isTestMail,
  normClient, normSales, isHoldItem, normCorrection, normPreference,
} from './format.mjs';

export function appendMessageDetail(selection, { el, num, btn, busy }, originals, invalidOriginals, editor) {
  const { active, isFollowupFilter, curFilter, detail } = selection;
  const { findBriefNote, makeEditableDraft } = editor;
  const dTop = el('div', 'ar-brief-dettop');
  const detBadges = displayBadges(active, isFollowupFilter);
  for (const stText of detBadges) {
    const tone = isFollowupFilter && isFollowupDone(active) ? '' : statusTone(stText);
    dTop.append(el('span', ('ar-brief-st ' + tone).trim(), stText));
  }
  const catText = typeof active.category === 'string' ? active.category.trim() : '';
  if (catText && !detBadges.some(st => String(st).trim() === catText)) {
    dTop.append(el('span', 'ar-brief-cat', active.category));
  }
  if (active.provider) dTop.append(el('span', 'ar-brief-prov', providerName(active.provider)));
  if (active.date) dTop.append(num(fmtDateTime(active.date), 'ar-brief-date'));
  detail.append(dTop);

  detail.append(el('h4', 'ar-brief-detsubj', active.subject || '(제목 없음)'));
  detail.append(el('p', 'ar-brief-detsum', active.summary || '핵심 문장이 없습니다.'));

  const dl = el('dl', 'ar-brief-dl');
  const addDetail = (dtText, ddText, cls = '') => {
    const row = el('div', 'ar-brief-dlrow');
    const dd = el('dd', cls, ddText);
    dd.style.overflowWrap = 'anywhere';
    row.append(el('dt', '', dtText), dd);
    dl.append(row);
  };
  const activeTest = isTestMail(active);
  const activeDone = isFollowupDone(active);
  const activeClient = !activeTest ? normClient(active.client) : '';
  const activeSales = !activeTest ? normSales(active.sales) : '';
  if ((activeClient && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(activeClient)) || activeSales || curFilter === '영업 비서') {
    const clientVal = (!/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(activeClient) ? activeClient : '')
      || (!/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(String(active.party || '').trim()) ? String(active.party || '').trim() : '');
    if (String(active.party || '').trim() && !/^(?:미확인|거래처 미확인|고객 미확인|상대방 미상|거래처 미상|고객 미상|미상|원문에서 확인|원문 확인|확인 필요|알 수 없음)$/.test(String(active.party || '').trim()) && clientVal && String(active.party || '').trim() !== clientVal) {
      addDetail('거래처', String(active.party || '').trim());
    }
    addDetail('고객', clientVal || (isFollowupFilter ? '원문에서 확인' : '미확인'), clientVal ? '' : 'is-muted');
  } else {
    addDetail('거래처', active.party || (isFollowupFilter ? '원문에서 확인' : '미확인'));
  }
  if (activeSales) {
    addDetail('영업 구분', activeSales);
  }
  addDetail('기한', active.deadline || (isFollowupFilter ? '원문에서 확인하세요.' : (originals || invalidOriginals ? '확인되지 않습니다. 원문을 확인하세요.' : '미리보기에서 확인되지 않습니다. 원문을 확인하세요.')), active.deadline ? 'is-due' : 'is-muted');
  const confirmText = isFollowupFilter && activeDone ? '다시 처리하려면 완료를 취소하세요.' : (active.reason || '근거 정보 없음');
  addDetail('확인 사항', confirmText);
  detail.append(dl);

  if (!activeTest && !activeDone && (curFilter === '후속 연락' || (!isHoldItem(active) && active.chase === true))) {
    detail.append(el('p', 'ar-brief-privacy', '발신 후 3일이 지났습니다. 다른 대화로 답을 받았는지 확인하세요.'));
  }
  const hasAttReviewInReason = typeof confirmText === 'string'
    && confirmText.includes('첨부')
    && (
      /직접\s*(?:열어(?:서)?\s*)?확인/.test(confirmText)
      || /직접[^\n.!?]*첨부[^\n.!?]*확인/.test(confirmText)
    );
  if (!activeTest && active.attachmentReview === true && !hasAttReviewInReason) {
    const attReviewNote = el('p', 'ar-brief-privacy ar-brief-attreview', '첨부 내용을 직접 확인해 주세요.');
    attReviewNote.style.overflowWrap = 'anywhere';
    detail.append(attReviewNote);
  }

  const suggestionText = typeof active.suggestion === 'string' && active.suggestion.trim()
    ? active.suggestion.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
    : '';
  if (
    suggestionText
    && curFilter !== '완료한 일'
    && curFilter !== '시험 메일'
    && curFilter !== '판단 보류'
    && !activeDone
    && !activeTest
    && !isHoldItem(active)
  ) {
    const draftLabel = active.chase === true || curFilter === '후속 연락' ? '후속 연락 초안' : '답장 초안';
    const suggestionDraftId = String(active.id || JSON.stringify([active.date ?? '', active.party ?? '', active.subject ?? '']));
    const draftBox = el('div', 'ar-brief-suggest');
    draftBox.style.width = '100%';
    draftBox.style.maxWidth = '42rem';
    draftBox.style.boxSizing = 'border-box';
    draftBox.append(el('strong', 'ar-brief-kicker', draftLabel));
    if (findBriefNote('suggestion', suggestionDraftId)) {
      draftBox.append(
        makeEditableDraft(draftLabel, suggestionText, 'suggestion', suggestionDraftId),
        el('p', 'ar-brief-privacy', '이 컴퓨터에서 작성한 초안입니다. 원문을 확인한 뒤 직접 보내세요.')
      );
    } else {
      const draftArea = el('textarea', 'fx-in ar-brief-suggest-in');
      draftArea.readOnly = true;
      draftArea.setAttribute('readonly', '');
      draftArea.setAttribute('aria-label', draftLabel);
      draftArea.rows = Math.min(10, Math.max(4, suggestionText.split('\n').length));
      draftArea.wrap = 'soft';
      draftArea.style.display = 'block';
      draftArea.style.width = '100%';
      draftArea.style.maxWidth = '100%';
      draftArea.style.height = 'auto';
      draftArea.style.minHeight = '6.5rem';
      draftArea.style.boxSizing = 'border-box';
      draftArea.style.marginTop = '6px';
      draftArea.style.whiteSpace = 'pre-wrap';
      draftArea.style.overflowWrap = 'anywhere';
      draftArea.style.font = 'inherit';
      draftArea.style.lineHeight = '1.5';
      draftArea.style.padding = '10px 12px';
      draftArea.style.resize = 'vertical';
      draftArea.value = suggestionText;
      draftArea.addEventListener('focus', () => {
        if (typeof draftArea.select === 'function') draftArea.select();
      });
      draftBox.append(
        draftArea,
        el('p', 'ar-brief-privacy', '이 컴퓨터에서 작성한 초안입니다. 원문을 확인한 뒤 직접 보내세요.')
      );
    }
    detail.append(draftBox);
  }

  const isGeneralReceivedMail = !isFollowupFilter
    && !activeTest
    && !activeDone
    && !isHoldItem(active)
    && active.chase !== true
    && String(active.status || '').trim() !== '회신 대기'
    && curFilter !== '후속 연락'
    && curFilter !== '완료한 일'
    && curFilter !== '시험 메일'
    && curFilter !== '판단 보류';

  const activeDraftId = String(active.id || JSON.stringify([active.date ?? '', active.party ?? '', active.subject ?? '']));
  const personalText = isGeneralReceivedMail && typeof active.personal === 'string' && active.personal.trim()
    ? active.personal.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
    : '';
  if (personalText) {
    const personalLabel = '내 답장 방식 대안 초안';
    const personalBox = el('div', 'ar-brief-suggest ar-brief-personal');
    personalBox.style.width = '100%';
    personalBox.style.maxWidth = '42rem';
    personalBox.style.boxSizing = 'border-box';
    personalBox.append(
      el('strong', 'ar-brief-kicker', personalLabel),
      makeEditableDraft(personalLabel, personalText, 'personal', activeDraftId),
      el('p', 'ar-brief-privacy', '내 답장 방식으로 작성한 대안 초안입니다. 내용을 수정하고 원문을 확인한 뒤 직접 보내세요.')
    );
    detail.append(personalBox);
  }

  const rawHandoff = isGeneralReceivedMail
    && active.handoff
    && typeof active.handoff === 'object'
    && !Array.isArray(active.handoff)
    && (active.handoff.target === 'quote' || active.handoff.target === 'order')
    ? active.handoff
    : null;

  const hasDelegateTargets = Array.isArray(active.targets);
  const allowQuoteTarget = !hasDelegateTargets || active.targets.includes('quote');
  const allowOrderTarget = !hasDelegateTargets || active.targets.includes('order');

  if (isGeneralReceivedMail && active.delegate === true && (allowQuoteTarget || allowOrderTarget)) {
    const delBox = el('div', 'ar-brief-delegate');
    delBox.setAttribute('role', 'region');
    delBox.setAttribute('aria-label', '부서 비서 검토 맡기기');
    delBox.style.width = '100%';
    delBox.style.maxWidth = '42rem';
    delBox.style.boxSizing = 'border-box';
    delBox.style.marginTop = '10px';
    delBox.style.padding = '10px 12px';
    delBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';
    const delActs = el('div', 'ar-brief-clearacts');
    delActs.style.display = 'flex';
    delActs.style.flexWrap = 'wrap';
    delActs.style.gap = '6px 8px';
    const actId = String(active.id ?? '');
    if (allowQuoteTarget) {
      delActs.append(btn(
        '견적 비서에게 검토 맡기기',
        'ar-brief-delegate',
        'quote:' + actId,
        rawHandoff?.target === 'quote' ? 'oss-ghost ar-brief-accent' : 'oss-ghost',
        busy || !actId
      ));
    }
    if (allowOrderTarget) {
      delActs.append(btn(
        '주문 비서에게 검토 맡기기',
        'ar-brief-delegate',
        'order:' + actId,
        rawHandoff?.target === 'order' ? 'oss-ghost ar-brief-accent' : 'oss-ghost',
        busy || !actId
      ));
    }
    const delNote = el('p', 'ar-brief-privacy', '이 부서에서만 검토하며 등록하거나 보내지 않습니다.');
    delNote.style.margin = '6px 0 0';
    delNote.style.overflowWrap = 'anywhere';
    delBox.append(delActs, delNote);
    detail.append(delBox);
  }

  if (rawHandoff) {
    const handoffWho = rawHandoff.target === 'quote' ? '견적 비서' : '주문 비서';
    const handoffFacts = Array.isArray(rawHandoff.facts)
      ? rawHandoff.facts.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean)
      : [];
    const handoffChecks = Array.isArray(rawHandoff.checks)
      ? rawHandoff.checks.filter(x => typeof x === 'string').map(x => x.trim()).filter(Boolean)
      : [];
    const handoffDraft = typeof rawHandoff.draft === 'string'
      ? rawHandoff.draft.replace(/\r\n?/g, '\n').replace(/^\n+|\n+$/g, '')
      : '';

    const hoBox = el('div', 'ar-brief-handoff');
    hoBox.setAttribute('role', 'region');
    hoBox.setAttribute('aria-label', `${handoffWho} 검토 결과`);
    hoBox.style.width = '100%';
    hoBox.style.maxWidth = '42rem';
    hoBox.style.boxSizing = 'border-box';
    hoBox.style.marginTop = '8px';
    hoBox.style.padding = '10px 12px';
    hoBox.style.border = '1px solid rgba(128, 128, 128, 0.25)';

    hoBox.append(el('strong', 'ar-brief-kicker', `${handoffWho} 검토 결과`));
    const hoSafeNote = el('p', 'ar-brief-privacy', '비서가 만든 검토 결과는 이 부서의 암호화된 보고에 남습니다. 주문 등록이나 메일 발송은 하지 않습니다.');
    hoSafeNote.style.margin = '4px 0 0';
    hoSafeNote.style.overflowWrap = 'anywhere';
    hoBox.append(hoSafeNote);

    const addHoSection = (heading, entries, emptySay) => {
      const secWrap = el('div', 'ar-brief-handoff-sec');
      secWrap.style.marginTop = '8px';
      secWrap.append(el('strong', 'ar-brief-kicker', heading));
      if (entries.length === 0) {
        const emptyP = el('p', 'ar-brief-privacy', emptySay);
        emptyP.style.margin = '4px 0 0';
        secWrap.append(emptyP);
      } else {
        const ul = el('ul', 'ar-brief-handoff-list');
        ul.style.margin = '4px 0 0';
        ul.style.paddingLeft = '18px';
        ul.style.maxWidth = '100%';
        for (const entry of entries) {
          const li = el('li', '', entry);
          li.style.overflowWrap = 'anywhere';
          li.style.wordBreak = 'break-word';
          ul.append(li);
        }
        secWrap.append(ul);
      }
      hoBox.append(secWrap);
    };
    addHoSection('확인된 내용', handoffFacts, '확인된 내용이 없습니다.');
    addHoSection('확인할 사항', handoffChecks, '추가로 확인할 사항이 없습니다.');

    const hoDraftWrap = el('div', 'ar-brief-suggest ar-brief-handoff-draft');
    hoDraftWrap.style.width = '100%';
    hoDraftWrap.style.maxWidth = '100%';
    hoDraftWrap.style.boxSizing = 'border-box';
    hoDraftWrap.style.marginTop = '8px';
    const hoDraftLabel = `${handoffWho} 회신 초안`;
    hoDraftWrap.append(
      el('strong', 'ar-brief-kicker', hoDraftLabel),
      makeEditableDraft(hoDraftLabel, handoffDraft, `handoff:${rawHandoff.target}`, activeDraftId)
    );
    hoBox.append(hoDraftWrap);
    detail.append(hoBox);
  }
}

export function appendClassification({ active, isFollowupFilter, detail }, view, weekHolder, isStaleReport) {
  const { brief, providers, only, activeConnected, needsReconnect, sc, busy, el, btn } = view;
  const activeCorr = normCorrection(active, isFollowupFilter);
  if (activeCorr) {
    const rawConnFalse = brief.connected === false;
    const provDisconnected = providers.length > 0 && !providers.some(p => p.connected && !p.reconnect);
    const isDisconnected = only ? !activeConnected : (rawConnFalse || provDisconnected);
    const hasReconnect = needsReconnect || brief.reconnect === true || providers.some(p => p.reconnect);
    const connPending = Boolean(sc.briefDisconnect || sc.briefConnect);
    const nonBusyBlocked = !active.id || isDisconnected || hasReconnect || connPending || isStaleReport;
    const classifyBlocked = busy || nonBusyBlocked;
    const classifyBlockReason = busy
      ? '요청을 처리하는 중에는 분류를 바꿀 수 없습니다.'
      : hasReconnect
        ? '메일 연결이 끊겨 다시 연결한 뒤에 분류를 바꿀 수 있습니다.'
        : isDisconnected
          ? '메일함이 연결되어 있지 않아 분류를 바꿀 수 없습니다.'
          : connPending
            ? '메일 연결 설정을 확인하는 중에는 분류를 바꿀 수 없습니다.'
            : isStaleReport
              ? '최신 보고를 불러오지 못한 상태에서는 분류를 바꿀 수 없습니다. 다시 조회한 뒤 시도해 주세요.'
              : !active.id
                ? '이 메일은 원문 식별 정보가 없어 분류를 바꿀 수 없습니다.'
                : '';
    const corrBox = el('div', 'ar-brief-pref ar-brief-classify');
    corrBox.setAttribute('role', 'group');
    corrBox.setAttribute('aria-label', '이 메일 분류');
    corrBox.style.marginTop = '12px';
    corrBox.style.maxWidth = '100%';
    corrBox.append(el('strong', 'ar-brief-kicker', '이 메일 분류'));
    const rawRec = activeCorr === 'auto' && active.recommendation && typeof active.recommendation === 'object' && !Array.isArray(active.recommendation)
      ? active.recommendation
      : null;
    if (
      rawRec &&
      (rawRec.value === 'note' || rawRec.value === 'reply' || rawRec.value === 'direct') &&
      typeof rawRec.count === 'number' &&
      Number.isSafeInteger(rawRec.count) &&
      rawRec.count > 0
    ) {
      const recLabel = { reply: '답장 필요', direct: '직접 처리', note: '참고' }[rawRec.value];
      const recLine = el(
        'p',
        'ar-brief-privacy ar-brief-recommend',
        `같은 발신자의 비슷한 메일을 ${rawRec.count}번 ${recLabel}로 분류하셨습니다. 아래에서 선택하면 이 메일에만 적용됩니다.`
      );
      recLine.style.margin = '4px 0 0';
      recLine.style.maxWidth = '100%';
      recLine.style.overflowWrap = 'anywhere';
      corrBox.append(recLine);
    }
    const corrSwapNote = el('p', 'ar-brief-privacy', '분류가 바뀌는 순간 같은 대화의 대표 원문이 바뀔 수 있습니다.');
    corrSwapNote.style.margin = '4px 0 0';
    corrSwapNote.style.maxWidth = '100%';
    corrSwapNote.style.overflowWrap = 'anywhere';
    corrBox.append(corrSwapNote);
    if (classifyBlockReason) {
      const corrReason = el('p', 'ar-brief-privacy ar-brief-blockreason', classifyBlockReason);
      corrReason.style.margin = '4px 0 0';
      corrReason.style.maxWidth = '100%';
      corrReason.style.overflowWrap = 'anywhere';
      corrBox.append(corrReason);
    }
    const corrLabel = activeCorr === 'reply' ? '답장 필요'
      : activeCorr === 'direct' ? '직접 처리'
      : activeCorr === 'note' ? '참고'
      : '자동 판단';
    const corrState = el('p', 'ar-brief-prefstate', `현재 분류는 ${corrLabel}입니다.`);
    corrState.setAttribute('role', 'status');
    corrState.style.margin = '4px 0 0';
    corrState.style.overflowWrap = 'break-word';
    const corrActs = el('div', 'ar-brief-prefacts');
    corrActs.style.display = 'flex';
    corrActs.style.flexWrap = 'wrap';
    corrActs.style.gap = '6px';
    corrActs.style.marginTop = '6px';
    corrActs.style.maxWidth = '100%';
    const corrOpts = [
      ['자동 판단', 'ar-brief-class-auto', 'auto'],
      ['답장 필요', 'ar-brief-class-reply', 'reply'],
      ['직접 처리', 'ar-brief-class-direct', 'direct'],
      ['참고', 'ar-brief-class-note', 'note']
    ];
    const activeFocusId = String(active.id ?? '');
    const prevClassAct =
      activeFocusId &&
      weekHolder._classFocusAct &&
      weekHolder._classFocusId === activeFocusId &&
      weekHolder._classFocusEl &&
      globalThis.document?.activeElement === weekHolder._classFocusEl
        ? weekHolder._classFocusAct
        : '';
    for (const [label, actName, val] of corrOpts) {
      const isOn = activeCorr === val;
      const cBtn = btn(
        label,
        actName,
        active.id ?? '',
        'oss-ghost' + (isOn ? ' is-active' : '') + (classifyBlocked ? ' is-disabled' : ''),
        nonBusyBlocked
      );
      if (classifyBlocked) {
        cBtn.setAttribute('aria-disabled', 'true');
        if (classifyBlockReason) cBtn.title = classifyBlockReason;
      }
      cBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      cBtn.style.boxSizing = 'border-box';
      cBtn.style.maxWidth = '100%';
      if (isOn) {
        cBtn.style.backgroundImage = 'none';
        cBtn.style.backgroundColor = '#111827';
        cBtn.style.backgroundColor = 'CanvasText';
        cBtn.style.color = '#ffffff';
        cBtn.style.color = 'Canvas';
        cBtn.style.borderColor = '#111827';
        cBtn.style.borderColor = 'CanvasText';
        cBtn.style.fontWeight = '700';
        cBtn.style.boxShadow = 'none';
      }
      if (classifyBlocked) {
        cBtn.style.opacity = '0.48';
        cBtn.style.cursor = 'not-allowed';
      }
      const rememberClassFocus = () => {
        try {
          Object.defineProperty(weekHolder, '_classFocusAct', { value: actName, configurable: true, writable: true });
          Object.defineProperty(weekHolder, '_classFocusId', { value: activeFocusId, configurable: true, writable: true });
          Object.defineProperty(weekHolder, '_classFocusEl', { value: cBtn, configurable: true, writable: true });
        } catch {}
      };
      if (typeof cBtn.addEventListener === 'function') {
        cBtn.addEventListener('focus', rememberClassFocus);
        cBtn.addEventListener('click', e => {
          if (cBtn.disabled || cBtn.getAttribute?.('aria-disabled') === 'true') {
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            return;
          }
          if (globalThis.document?.activeElement !== cBtn && typeof cBtn.focus === 'function') {
            try { cBtn.focus({ preventScroll: true }); } catch { cBtn.focus(); }
          }
          rememberClassFocus();
        });
      }
      if (!nonBusyBlocked && prevClassAct === actName && typeof globalThis.queueMicrotask === 'function') {
        globalThis.queueMicrotask(() => {
          const activeEl = globalThis.document?.activeElement;
          if ((!activeEl || activeEl === globalThis.document?.body || activeEl === globalThis.document?.documentElement) && typeof cBtn.focus === 'function') {
            try { cBtn.focus({ preventScroll: true }); } catch { cBtn.focus(); }
            try {
              if (globalThis.document?.activeElement === cBtn && typeof cBtn.scrollIntoView === 'function') {
                cBtn.scrollIntoView({ block: 'nearest' });
              }
            } catch {}
          }
        });
      }
      corrActs.append(cBtn);
    }
    const corrNote = el(
      'p',
      'ar-brief-privacy',
      '같은 메일에만 적용됩니다. 새로 온 메일은 따로 판단합니다.'
    );
    corrNote.style.margin = '6px 0 0';
    corrBox.append(corrState, corrActs, corrNote);
    detail.append(corrBox);
  }

  const activePref = normPreference(active, isFollowupFilter);
  if (activePref) {
    const prefBox = el('div', 'ar-brief-pref');
    prefBox.setAttribute('role', 'group');
    prefBox.setAttribute('aria-label', '이 발신자의 메일');
    prefBox.style.marginTop = '12px';
    prefBox.style.maxWidth = '100%';
    prefBox.append(el('strong', 'ar-brief-kicker', '이 발신자의 메일'));
    const prefLabel = activePref === 'high' ? '중요' : activePref === 'low' ? '덜 중요' : '기본값';
    const prefState = el('p', 'ar-brief-prefstate', `현재 설정은 ${prefLabel}입니다.`);
    prefState.setAttribute('role', 'status');
    prefState.style.margin = '4px 0 0';
    prefState.style.overflowWrap = 'break-word';
    const prefActs = el('div', 'ar-brief-prefacts');
    prefActs.style.display = 'flex';
    prefActs.style.flexWrap = 'wrap';
    prefActs.style.gap = '6px';
    prefActs.style.marginTop = '6px';
    prefActs.style.maxWidth = '100%';
    const prefOpts = [
      ['중요', 'ar-brief-high', 'high'],
      ['덜 중요', 'ar-brief-low', 'low'],
      ['기본값', 'ar-brief-normal', 'normal']
    ];
    for (const [label, actName, level] of prefOpts) {
      const isOn = activePref === level;
      const pBtn = btn(
        label,
        actName,
        active.id ?? '',
        'oss-ghost' + (isOn ? ' is-active' : ''),
        false
      );
      if (!active.id || busy) pBtn.setAttribute('aria-disabled', 'true');
      pBtn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
      pBtn.style.boxSizing = 'border-box';
      pBtn.style.maxWidth = '100%';
      if (isOn) {
        pBtn.style.backgroundImage = 'none';
        pBtn.style.backgroundColor = '#111827';
        pBtn.style.backgroundColor = 'CanvasText';
        pBtn.style.color = '#ffffff';
        pBtn.style.color = 'Canvas';
        pBtn.style.borderColor = '#111827';
        pBtn.style.borderColor = 'CanvasText';
        pBtn.style.fontWeight = '700';
        pBtn.style.boxShadow = 'none';
      }
      prefActs.append(pBtn);
    }
    const prefNote = el(
      'p',
      'ar-brief-privacy',
      '같은 발신자의 메일 순서에 반영합니다. 긴급한 일이나 답장할 일은 그대로 표시합니다.'
    );
    prefNote.style.margin = '6px 0 0';
    prefBox.append(prefState, prefActs, prefNote);
    detail.append(prefBox);
  }
}
