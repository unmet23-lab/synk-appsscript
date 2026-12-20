import { isTestMail, isFollowupDone, fmtDateTime, isIsoDayStr } from './format.mjs';

export function appendDetailActions(selection, view, attachedLife) {
  const { active, isFollowupFilter, curFilter, detail } = selection;
  const { only, el, brief, providers, activeConnected, needsReconnect, sc, busy, btn } = view;
  const canDraft = !only && !isFollowupFilter && !isTestMail(active) && !!active.canDraft;
  const canOpen = !!active.canOpen;
  if (!only && canDraft) {
    detail.append(el('p', 'ar-brief-privacy', '답장 초안을 만들면 선택한 메일 내용이 외부 AI에 전달될 수 있습니다. 초안은 자동으로 발송되지 않습니다.'));
  }
  const activeFollowupId = typeof active?.id === 'string' ? active.id.trim() : '';
  if (isFollowupFilter && activeFollowupId && !isFollowupDone(active)) {
    const rawConnFalse = brief.connected === false;
    const provDisconnected = providers.length > 0 && !providers.some(p => p.connected && !p.reconnect);
    const isDisconnected = only ? !activeConnected : (rawConnFalse || provDisconnected);
    const hasReconnect = needsReconnect || brief.reconnect === true || providers.some(p => p.reconnect);
    const isOffline = sc.offline === true || brief.offline === true || globalThis.navigator?.onLine === false;
    const connPending = Boolean(sc.briefDisconnect || sc.briefConnect);
    const followupNonBusyBlocked = isDisconnected || hasReconnect || isOffline || connPending || Boolean(sc.briefFollowupUnreadable);
    const followupBlocked = busy || followupNonBusyBlocked;

    const rawComp = active.completion && typeof active.completion === 'object' && !Array.isArray(active.completion)
      ? active.completion
      : null;
    const compReason = typeof rawComp?.reason === 'string' ? rawComp.reason.trim() : '';
    const compAt = typeof rawComp?.at === 'string' ? rawComp.at.trim() : '';
    const compToken = typeof rawComp?.token === 'string' ? rawComp.token.trim() : '';
    if (
      compReason &&
      compAt &&
      /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}|\b)/.test(compAt) &&
      !Number.isNaN(new Date(compAt).getTime()) &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(compToken)
    ) {
      const compBox = el('div', 'ar-brief-completion');
      compBox.setAttribute('role', 'region');
      compBox.setAttribute('aria-label', '완료 제안');
      compBox.style.boxSizing = 'border-box';
      compBox.style.width = '100%';
      compBox.style.maxWidth = '100%';
      compBox.style.marginTop = '10px';
      compBox.style.padding = '8px 10px';
      compBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
      const compHead = el('div', 'ar-brief-comphead');
      compHead.style.display = 'flex';
      compHead.style.flexWrap = 'wrap';
      compHead.style.alignItems = 'center';
      compHead.style.justifyContent = 'space-between';
      compHead.style.gap = '4px 8px';
      compHead.append(
        el('strong', 'ar-brief-kicker', '완료 제안'),
        el('span', 'ar-brief-privacy', fmtDateTime(compAt))
      );
      const compReasonEl = el('p', 'ar-brief-compreason', compReason);
      compReasonEl.style.margin = '4px 0 0';
      compReasonEl.style.overflowWrap = 'anywhere';
      const compFoot = el('div', 'ar-brief-compacts');
      compFoot.style.display = 'flex';
      compFoot.style.flexWrap = 'wrap';
      compFoot.style.alignItems = 'center';
      compFoot.style.justifyContent = 'space-between';
      compFoot.style.gap = '6px 8px';
      compFoot.style.marginTop = '6px';
      compFoot.append(
        el('span', 'ar-brief-privacy', '자동으로 완료되지 않습니다. 아래 완료로 표시를 누르거나 제안을 닫아 주세요.'),
        btn('제안 닫기', 'ar-brief-skip', activeFollowupId, 'oss-ghost', followupBlocked)
      );
      compBox.append(compHead, compReasonEl, compFoot);
      detail.append(compBox);
    }

    const rawPlan = active.planning && typeof active.planning === 'object' && !Array.isArray(active.planning)
      ? active.planning
      : null;
    const planToday = typeof rawPlan?.today === 'string' ? rawPlan.today.trim() : '';
    const planDueOk = rawPlan && (rawPlan.due === undefined || rawPlan.due === '' || (typeof rawPlan.due === 'string' && isIsoDayStr(rawPlan.due.trim())));
    const planWakeOk = rawPlan && (rawPlan.wake === undefined || rawPlan.wake === '' || (typeof rawPlan.wake === 'string' && isIsoDayStr(rawPlan.wake.trim())));
    const planManualOk = rawPlan && (rawPlan.manual === undefined || typeof rawPlan.manual === 'boolean');
    const planOrigOk = rawPlan && (rawPlan.original === undefined || typeof rawPlan.original === 'string');
    if (rawPlan && isIsoDayStr(planToday) && planDueOk && planWakeOk && planManualOk && planOrigOk) {
      const planDue = typeof rawPlan.due === 'string' && rawPlan.due.trim() ? rawPlan.due.trim() : '';
      const planWake = typeof rawPlan.wake === 'string' && rawPlan.wake.trim() ? rawPlan.wake.trim() : '';
      const isManual = rawPlan.manual === true;
      const planOrig = typeof rawPlan.original === 'string' ? rawPlan.original.replace(/[\r\n\t]+/g, ' ').trim() : '';
      const planBox = el('div', 'ar-brief-planning');
      planBox.setAttribute('role', 'group');
      planBox.setAttribute('aria-label', '마감일 및 다시 알림');
      planBox.style.boxSizing = 'border-box';
      planBox.style.width = '100%';
      planBox.style.maxWidth = '100%';
      planBox.style.marginTop = '10px';
      planBox.style.padding = '8px 10px';
      planBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
      const dueState = planDue
        ? (isManual ? `수동 마감 ${planDue}` : `마감일 ${planDue}`)
          + (planDue < planToday ? ' (기한 지남)' : '')
          + (isManual && planOrig ? ` · 원래 기한 ${planOrig}` : '')
        : isManual
          ? '수동 마감 설정됨' + (planOrig ? ` · 원래 기한 ${planOrig}` : '')
          : '설정된 마감일 없음';
      const wakeState = planWake ? `다시 알림 ${planWake}` : '예약된 다시 알림 없음';
      const planState = el('p', 'ar-brief-privacy ar-brief-planstate', `${dueState} · ${wakeState}`);
      planState.style.margin = '0 0 6px';
      planState.style.overflowWrap = 'anywhere';
      const planRow = el('div', 'ar-brief-planrow');
      planRow.style.display = 'flex';
      planRow.style.flexWrap = 'wrap';
      planRow.style.alignItems = 'center';
      planRow.style.gap = '6px 8px';
      const dateInputId = 'ar-brief-plandate-' + activeFollowupId.replace(/[^a-zA-Z0-9_-]/g, '_');
      const dateLab = el('label', 'ar-brief-planlabel', '날짜 선택');
      dateLab.htmlFor = dateInputId;
      dateLab.setAttribute('for', dateInputId);
      dateLab.style.fontSize = '12px';
      const hold = typeof sc.briefHold === 'object' && sc.briefHold, hid = String(hold?.id ?? '').trim();
      const hd = hid === activeFollowupId ? String(hold?.date || '').trim() : '';
      const initPlanDate = (isIsoDayStr(hd) ? hd : '') || planDue || planWake || '';
      const dateIn = el('input', 'fx-in ar-brief-datein');
      dateIn.type = 'date';
      dateIn.id = dateInputId;
      dateIn.setAttribute('aria-label', '마감일 또는 다시 알림 날짜 선택');
      dateIn.value = initPlanDate;
      dateIn.disabled = followupBlocked;
      dateIn.style.boxSizing = 'border-box';
      dateIn.style.minWidth = '136px';
      dateIn.style.maxWidth = '100%';
      dateIn.style.padding = '4px 8px';
      const initHasDate = isIsoDayStr(initPlanDate);
      const initPairArg = `${activeFollowupId}|${initHasDate ? initPlanDate : ''}`;
      const initDateBtnOff = followupBlocked || !initHasDate;
      const deadlineBtn = btn('마감일 변경', 'ar-brief-deadline', initPairArg, 'oss-ghost', initDateBtnOff);
      const remindBtn = btn('다시 알림', 'ar-brief-remind', initPairArg, 'oss-ghost', initDateBtnOff);
      const syncPlanBtns = () => {
        const curVal = typeof dateIn.value === 'string' ? dateIn.value.trim() : '';
        const hasDate = isIsoDayStr(curVal);
        const nextArg = `${activeFollowupId}|${hasDate ? curVal : ''}`;
        if (deadlineBtn.dataset) deadlineBtn.dataset.fxArg = nextArg;
        deadlineBtn.setAttribute('data-fx-arg', nextArg);
        if (remindBtn.dataset) remindBtn.dataset.fxArg = nextArg;
        remindBtn.setAttribute('data-fx-arg', nextArg);
        const disableDateBtns = followupBlocked || !hasDate;
        deadlineBtn.disabled = disableDateBtns;
        remindBtn.disabled = disableDateBtns;
      };
      syncPlanBtns();
      if (typeof dateIn.addEventListener === 'function') {
        dateIn.addEventListener('input', syncPlanBtns);
        dateIn.addEventListener('change', syncPlanBtns);
        dateIn.addEventListener('keyup', syncPlanBtns);
        dateIn.addEventListener('blur', syncPlanBtns);
      }
      for (const dBtn of [deadlineBtn, remindBtn]) {
        if (typeof dBtn.addEventListener === 'function') {
          dBtn.addEventListener('focus', syncPlanBtns);
          dBtn.addEventListener('pointerdown', syncPlanBtns);
          dBtn.addEventListener('click', e => {
            syncPlanBtns();
            if (dBtn.disabled) {
              if (e && typeof e.preventDefault === 'function') e.preventDefault();
              if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
            }
          });
        }
      }
      planRow.append(dateLab, dateIn, deadlineBtn, remindBtn);
      if (isManual) {
        planRow.append(btn('원래 마감으로', 'ar-brief-reset-deadline', activeFollowupId, 'oss-ghost', followupBlocked));
      }
      if (planWake) {
        planRow.append(btn('다시 알림 해제', 'ar-brief-cancel-remind', activeFollowupId, 'oss-ghost', followupBlocked));
      }
      let planHelpText = '다시 알림은 내일부터 예약할 수 있습니다. 마감 알림은 유지됩니다.';
      if (brief.on !== true) {
        planHelpText += ' 정기 보고가 꺼져 있어 정기 보고를 켜야 알림이 표시됩니다.';
      }
      if (!busy && followupNonBusyBlocked) {
        planHelpText += hasReconnect
          ? ' 메일 계정을 다시 연결한 뒤 변경할 수 있습니다.'
          : isOffline
            ? ' 오프라인 상태에서는 일정을 변경할 수 없습니다.'
            : isDisconnected || connPending
              ? ' 메일함이 연결된 상태에서 변경할 수 있습니다.'
              : ' 치프 할 일 조회에 실패해 다시 불러온 뒤 변경할 수 있습니다.';
      }
      const planHelp = el('p', 'ar-brief-privacy ar-brief-planhelp', planHelpText);
      planHelp.style.margin = '6px 0 0';
      planHelp.style.overflowWrap = 'anywhere';
      planBox.append(planState, planRow, planHelp);
      detail.append(planBox);
      if (hold?.busy && (!hid || hid === activeFollowupId)) globalThis.setTimeout?.(() => {
        const ok = n => n?.isConnected ?? n?.parentNode;
        !dateIn.disabled ? ok(dateIn) && dateIn.focus?.() : ok(planBox) && planBox.scrollIntoView?.({ block: 'nearest' });
      }, 0);
    }
  }

  appendVerification(selection, view, attachedLife);
  const acts = el('div', 'ar-brief-detacts');
  if (isFollowupFilter) {
    const done = isFollowupDone(active);
    acts.append(
      done
        ? btn('완료 취소', 'ar-brief-reopen', active.id ?? '', 'oss-ghost ar-brief-accent', !active.id || busy)
        : btn('완료로 표시', 'ar-brief-done', active.id ?? '', 'oss-ghost ar-brief-accent', !active.id || busy)
    );
  } else if (!only && curFilter !== '시험 메일' && !isTestMail(active)) {
    acts.append(btn('답장 초안 만들기', 'ar-brief-draft', active.id ?? '', 'oss-ghost ar-brief-accent', !canDraft || busy));
  }
  acts.append(btn('원문 보기', 'ar-brief-open', active.id ?? '', 'oss-ghost', !canOpen || busy));
  const rawNotice = String(sc?.briefNotice || '');
  const hideDetailTell =
    rawNotice.startsWith('마감일을 변경했습니다.') ||
    rawNotice.startsWith('다시 알림을 예약했습니다.') ||
    rawNotice.startsWith('다시 알림을 해제했습니다.') ||
    rawNotice.startsWith('원래 마감') ||
    rawNotice.startsWith('완료 제안을 닫았습니다.');
  const notice = hideDetailTell ? '' : rawNotice;
  const tell = el('p', 'oss-tell', notice);
  tell.setAttribute('aria-hidden', 'true');
  tell.hidden = !notice;
  detail.append(acts, tell);

  if (only || isFollowupFilter || curFilter === '시험 메일' || isTestMail(active)) {
    if (!canOpen) {
      detail.append(el('p', 'ar-brief-unavail', '이 메일은 원문 바로가기를 지원하지 않습니다.'));
    }
  } else if (!canDraft || !canOpen) {
    const note = !canDraft && !canOpen
      ? '이 메일은 원문 보기와 답장 초안 작성을 사용할 수 없습니다.'
      : !canDraft
        ? '이 메일은 이미 처리했거나 초안이 있거나, 지금 답장 초안을 만들 수 없는 상태일 수 있습니다.'
        : '이 메일은 원문 바로가기를 지원하지 않습니다.';
    detail.append(el('p', 'ar-brief-unavail', note));
  }
}

function appendVerification({ active, isFollowupFilter, detail }, { rep, el, num, btn, busy }, attachedLife) {
  const verifyTaskId = typeof active?.id === 'string' ? active.id.trim() : '';
  const verifyDone = isFollowupDone(active);
  let activeCheck = null;
  if (isFollowupFilter && verifyTaskId && Array.isArray(rep?.checks)) {
    for (const c of rep.checks) {
      if (c && typeof c === 'object' && !Array.isArray(c) && String(c.id ?? '').trim() === verifyTaskId) activeCheck = c;
    }
  }
  const verifyMethodEntries = [['site', '사이트'], ['app', '앱'], ['phone', '전화'], ['elsewhere', '기타']];
  const verifyMethodNames = { site: '사이트', app: '앱', phone: '전화', elsewhere: '기타' };
  const fmtVerifyTime = rawAt => {
    if (typeof rawAt === 'number' && Number.isFinite(rawAt) && rawAt > 0) {
      const d = new Date(rawAt < 1e11 ? rawAt * 1000 : rawAt);
      if (!Number.isNaN(d.getTime())) {
        const s = String(fmtDateTime(d.toISOString()) || '').trim();
        if (s) return s;
        const p = n => String(n).padStart(2, '0');
        return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
      }
    } else if (typeof rawAt === 'string' && rawAt.trim()) {
      return String(fmtDateTime(rawAt.trim()) || '').trim() || rawAt.trim();
    }
    return '';
  };
  if (verifyDone && verifyTaskId && attachedLife && typeof attachedLife === 'object') {
    if (attachedLife.verifyMethods && typeof attachedLife.verifyMethods === 'object') {
      delete attachedLife.verifyMethods[verifyTaskId];
    }
    if (typeof attachedLife.verifyFocus === 'string' && attachedLife.verifyFocus.startsWith(`${verifyTaskId}|`)) {
      delete attachedLife.verifyFocus;
    }
  }
  if (isFollowupFilter && !verifyDone && active.kind === '직접 처리') {
    const verifyBox = el('div', 'ar-brief-verify');
    verifyBox.setAttribute('role', 'region');
    verifyBox.setAttribute('aria-label', '직접 처리 확인');
    verifyBox.style.margin = '10px 0 0';
    const rawProof = activeCheck?.proof && typeof activeCheck.proof === 'object' && !Array.isArray(activeCheck.proof) ? activeCheck.proof : null;
    const proofId = typeof rawProof?.id === 'string' ? rawProof.id.trim() : '';
    const proofAtText = fmtVerifyTime(rawProof?.at);
    const proofReasonText = typeof rawProof?.reason === 'string' ? rawProof.reason.trim() : '';
    if (rawProof && (proofId || proofAtText || proofReasonText)) {
      const proofBox = el('div', 'ar-brief-proof');
      proofBox.style.margin = '0 0 10px';
      const proofTop = el('div', 'ar-brief-dettop');
      proofTop.append(el('span', 'ar-brief-st', '아직 확인 필요'), el('span', 'ar-brief-cat', '후속 확인 메일 후보'));
      if (proofAtText) proofTop.append(num(proofAtText, 'ar-brief-date'));
      const proofReasonEl = el('p', 'ar-brief-privacy', proofReasonText || '관련 확인 메일 후보가 있으나 아직 완료로 확정되지 않았습니다.');
      proofReasonEl.style.margin = '6px 0 0';
      proofReasonEl.style.overflowWrap = 'anywhere';
      const proofActs = el('div', 'ar-brief-detacts');
      proofActs.style.margin = '6px 0 0';
      proofActs.append(btn('확인 메일 원문 보기', 'ar-brief-open', proofId, 'oss-ghost', !proofId || busy));
      proofBox.append(proofTop, proofReasonEl, proofActs);
      verifyBox.append(proofBox);
    }
    const sessionKey = typeof rep?.localKey === 'string' ? rep.localKey : '';
    const savedLife = attachedLife && typeof attachedLife === 'object' && attachedLife.verifyMethods && typeof attachedLife.verifyMethods === 'object' ? attachedLife.verifyMethods[verifyTaskId] : null;
    const fromLife = savedLife && typeof savedLife === 'object' && (!sessionKey || !savedLife.session || savedLife.session === sessionKey) ? savedLife.method : '';
    const candMethod = String(fromLife || '');
    let selectedMethod = verifyTaskId && Object.hasOwn(verifyMethodNames, candMethod) ? candMethod : '';
    const makeVerifyBtn = m => btn('확인한 방법과 함께 완료', 'ar-brief-verified', verifyTaskId && m ? `${verifyTaskId}|${m}` : '', 'oss-ghost ar-brief-accent', !verifyTaskId || !m || busy);
    const submitBtn = makeVerifyBtn(selectedMethod);
    const methodGuide = el('p', 'ar-brief-privacy', '외부에서 처리한 방법을 선택한 뒤 완료해 주세요.');
    methodGuide.style.margin = '0 0 6px';
    methodGuide.style.overflowWrap = 'anywhere';
    const methodRow = el('div', 'ar-brief-detacts');
    methodRow.setAttribute('role', 'group');
    methodRow.setAttribute('aria-label', '외부에서 처리한 방법 선택');
    const methodBtns = [];
    const syncVerifyUi = nextMethod => {
      selectedMethod = nextMethod;
      if (attachedLife && typeof attachedLife === 'object') {
        if (!attachedLife.verifyMethods || typeof attachedLife.verifyMethods !== 'object') attachedLife.verifyMethods = {};
        attachedLife.verifyMethods[verifyTaskId] = { session: sessionKey, method: nextMethod };
      }
      for (const [mKey, mNode] of methodBtns) {
        const on = mKey === nextMethod;
        mNode.className = on ? 'oss-ghost ar-brief-accent is-selected' : 'oss-ghost';
        mNode.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      const probe = makeVerifyBtn(nextMethod);
      submitBtn.disabled = Boolean(probe.disabled);
      if (probe.attributes && typeof submitBtn.setAttribute === 'function') {
        for (const attr of probe.attributes) submitBtn.setAttribute(attr.name, attr.value);
      }
      if (probe.dataset && submitBtn.dataset) {
        for (const k of Object.keys(probe.dataset)) submitBtn.dataset[k] = probe.dataset[k];
      }
      for (const k of Object.keys(probe)) {
        if (!['parentNode', 'children', 'childNodes', 'style', 'dataset', 'attributes', 'listeners', '_listeners', 'events', '_events'].includes(k)) {
          try { submitBtn[k] = probe[k]; } catch {}
        }
      }
    };
    for (const [mKey, mLabel] of verifyMethodEntries) {
      const on = selectedMethod === mKey;
      const mBtn = btn(mLabel, 'ar-brief-verify-method', verifyTaskId ? `${verifyTaskId}|${mKey}` : '', on ? 'oss-ghost ar-brief-accent is-selected' : 'oss-ghost', !verifyTaskId || busy);
      mBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      mBtn.addEventListener?.('click', () => { if (verifyTaskId && !busy) syncVerifyUi(mKey); });
      if (attachedLife && typeof attachedLife === 'object' && attachedLife.verifyFocus === `${verifyTaskId}|${mKey}`) {
        delete attachedLife.verifyFocus;
        globalThis.setTimeout?.(() => { const ok = n => n?.isConnected ?? n?.parentNode; if (ok(mBtn)) mBtn.focus?.(); }, 0);
      }
      methodBtns.push([mKey, mBtn]);
      methodRow.append(mBtn);
    }
    const verifyActs = el('div', 'ar-brief-detacts');
    verifyActs.style.margin = '6px 0 0';
    verifyActs.append(submitBtn);
    verifyBox.append(methodGuide, methodRow, verifyActs);
    detail.append(verifyBox);
  } else if (isFollowupFilter && verifyDone && (active.kind === '직접 처리' || activeCheck)) {
    const doneMethodKey = typeof activeCheck?.method === 'string' && Object.hasOwn(verifyMethodNames, activeCheck.method) ? activeCheck.method : '';
    const doneMethodText = doneMethodKey ? verifyMethodNames[doneMethodKey] : '';
    const doneAtText = fmtVerifyTime(activeCheck?.at ?? active?.doneAt ?? active?.completedAt);
    const doneBox = el('div', 'ar-brief-verify is-done');
    doneBox.style.margin = '10px 0 0';
    const doneDl = el('dl', 'ar-brief-dl');
    const addVerifyRow = (dtLabel, ddValue, muted = false) => {
      const r = el('div', 'ar-brief-dlrow');
      const ddEl = el('dd', muted ? 'is-muted' : '', ddValue);
      ddEl.style.overflowWrap = 'anywhere';
      r.append(el('dt', '', dtLabel), ddEl);
      doneDl.append(r);
    };
    addVerifyRow('처리 방법', doneMethodText || '완료로 표시 (방법 미선택)', !doneMethodText);
    addVerifyRow('완료 일시', doneAtText || '일시 기록 없음', !doneAtText);
    const doneNote = el('p', 'ar-brief-privacy', doneMethodText ? '사용자가 선택한 처리 방법과 함께 기록된 완료 내역입니다.' : '처리 방법 선택 없이 완료로 표시된 항목입니다.');
    doneNote.style.margin = '6px 0 0';
    doneNote.style.overflowWrap = 'anywhere';
    doneBox.append(doneDl, doneNote);
    detail.append(doneBox);
  }
}
