export function appendProposals({
  el, num, btn, calBody, calProposals, validLocalKey, calState, draftMap,
  calKindNames, itemById, calBlocked, readInpVal, makeActionBtn, calOps,
  isValidCalDay, calTimeRe, calEvents, showCalNotice,
}) {
  const propSection = el('div', 'ar-brief-cal-proposals');
  propSection.setAttribute?.('role', 'region');
  propSection.setAttribute?.('aria-label', '일정 제안');
  propSection.style.boxSizing = 'border-box';
  propSection.style.width = '100%';
  propSection.style.maxWidth = '100%';
  propSection.style.paddingTop = '8px';
  propSection.style.borderTop = '1px solid rgba(127, 127, 127, 0.28)';
  const propHead = el('div', 'ar-brief-cal-subhead');
  propHead.style.display = 'flex';
  propHead.style.flexWrap = 'wrap';
  propHead.style.alignItems = 'center';
  propHead.style.gap = '4px 8px';
  propHead.style.marginBottom = '6px';
  const propHeadCnt = el('span', 'ar-brief-privacy');
  propHeadCnt.append(num(calProposals.length + '건'));
  propHead.append(el('strong', 'ar-brief-kicker', '일정 제안'), propHeadCnt);
  propSection.append(propHead);

  if (!calProposals.length) {
    const emptyProp = el('p', 'ar-brief-privacy', '확인할 메일 일정 제안이 없습니다.');
    emptyProp.style.margin = '0';
    propSection.append(emptyProp);
  } else {
    const propUl = el('ul', 'ar-brief-cal-list');
    propUl.style.listStyle = 'none';
    propUl.style.margin = '0';
    propUl.style.padding = '0';
    for (const prop of calProposals) {
      const li = el('li', 'ar-brief-cal-item ar-brief-cal-proposal');
      li.style.boxSizing = 'border-box';
      li.style.width = '100%';
      li.style.maxWidth = '100%';
      li.style.padding = '8px 0';
      li.style.borderTop = '1px solid rgba(127, 127, 127, 0.22)';

      const draftKey = `__cal_prop__:${validLocalKey}:${prop.id}`;
      if (calState?.clearedProps?.has(prop.id)) {
        draftMap?.delete(draftKey);
        calState.clearedProps.delete(prop.id);
      }
      const savedEdit = draftMap?.get(draftKey);
      const initDay = savedEdit && typeof savedEdit.day === 'string' ? savedEdit.day : prop.day;
      const initTime = savedEdit && typeof savedEdit.time === 'string' ? savedEdit.time : prop.time;

      const kindTitle = calKindNames[prop.kind] || '일정';
      const kindBadgeText = prop.kind === 'meeting'
        ? '미팅 · 30분 · 서울 시간'
        : `${kindTitle} · 서울 시간`;
      const sugWhen = prop.day
        ? (prop.time
          ? `제안 일시 ${prop.day} ${prop.time}`
          : (prop.kind === 'meeting' ? `제안 날짜 ${prop.day} (시작 시각 입력 필요)` : `제안 날짜 ${prop.day} (시각 생략 가능)`))
        : (prop.kind === 'meeting' ? '날짜·시각 입력 필요' : '날짜 입력 필요 (시각 생략 가능)');
      const topMeta = el('span', 'ar-brief-privacy', `${kindBadgeText} · ${sugWhen}`);
      topMeta.style.display = 'block';
      topMeta.style.overflowWrap = 'anywhere';
      li.append(topMeta);

      const matchedItem = itemById.get(prop.mailId);
      const mailTitle = matchedItem && typeof (matchedItem.subject ?? matchedItem.title) === 'string'
        ? String(matchedItem.subject ?? matchedItem.title).trim()
        : '';
      if (mailTitle) {
        const mailSubjEl = el('strong', 'ar-brief-cal-mailsubj', mailTitle);
        mailSubjEl.style.display = 'block';
        mailSubjEl.style.maxWidth = '100%';
        mailSubjEl.style.overflowWrap = 'anywhere';
        mailSubjEl.style.wordBreak = 'break-word';
        mailSubjEl.style.margin = '2px 0';
        li.append(mailSubjEl);
      }

      const reasonLine = el('p', 'ar-brief-privacy ar-brief-cal-reason');
      reasonLine.style.margin = '2px 0 6px';
      reasonLine.style.maxWidth = '100%';
      reasonLine.style.overflowWrap = 'anywhere';
      reasonLine.style.wordBreak = 'break-word';
      reasonLine.append(
        el('span', 'ar-brief-kicker', '근거 '),
        el('span', 'ar-brief-cal-reasontext', prop.reason)
      );
      li.append(reasonLine);

      const fieldRow = el('div', 'ar-brief-cal-fields');
      fieldRow.style.display = 'flex';
      fieldRow.style.flexWrap = 'wrap';
      fieldRow.style.alignItems = 'flex-end';
      fieldRow.style.gap = '6px 10px';
      fieldRow.style.maxWidth = '100%';

      const dayId = `ar-cal-day-${prop.id}`;
      const dayLabel = el('label', 'ar-brief-cal-label');
      dayLabel.htmlFor = dayId;
      dayLabel.setAttribute?.('for', dayId);
      dayLabel.style.display = 'flex';
      dayLabel.style.flexDirection = 'column';
      dayLabel.style.gap = '2px';
      dayLabel.style.minWidth = '0';
      dayLabel.style.maxWidth = '100%';
      dayLabel.append(el('span', 'ar-brief-privacy', '날짜 (서울 기준)'));

      const dayInput = el('input', 'oss-input ar-brief-cal-day');
      dayInput.type = 'date';
      dayInput.setAttribute?.('type', 'date');
      dayInput.id = dayId;
      dayInput.setAttribute?.('id', dayId);
      dayInput.value = initDay;
      if (initDay) dayInput.setAttribute?.('value', initDay);
      dayInput.setAttribute?.('aria-label', `${kindTitle} 날짜`);
      dayInput.style.boxSizing = 'border-box';
      dayInput.style.maxWidth = '100%';
      dayInput.style.minWidth = '0';
      if (calBlocked) {
        dayInput.disabled = true;
        dayInput.setAttribute?.('disabled', '');
      }
      dayLabel.append(dayInput);

      const timeId = `ar-cal-time-${prop.id}`;
      const timeLabel = el('label', 'ar-brief-cal-label');
      timeLabel.htmlFor = timeId;
      timeLabel.setAttribute?.('for', timeId);
      timeLabel.style.display = 'flex';
      timeLabel.style.flexDirection = 'column';
      timeLabel.style.gap = '2px';
      timeLabel.style.minWidth = '0';
      timeLabel.style.maxWidth = '100%';
      timeLabel.append(
        el(
          'span',
          'ar-brief-privacy',
          prop.kind === 'meeting' ? '시각 (서울 시간 · 30분)' : '시각 (서울 시간 · 생략 가능)'
        )
      );

      const timeInput = el('input', 'oss-input ar-brief-cal-time');
      timeInput.type = 'time';
      timeInput.setAttribute?.('type', 'time');
      timeInput.id = timeId;
      timeInput.setAttribute?.('id', timeId);
      timeInput.value = initTime;
      if (initTime) timeInput.setAttribute?.('value', initTime);
      timeInput.setAttribute?.('aria-label', prop.kind === 'meeting' ? `${kindTitle} 시각` : `${kindTitle} 시각 (선택)`);
      timeInput.style.boxSizing = 'border-box';
      timeInput.style.maxWidth = '100%';
      timeInput.style.minWidth = '0';
      if (calBlocked) {
        timeInput.disabled = true;
        timeInput.setAttribute?.('disabled', '');
      }
      timeLabel.append(timeInput);

      const savedPropErr = calState?.propErrors?.get(prop.id) || '';
      const propErrEl = el('p', 'ar-brief-privacy ar-brief-cal-properr', savedPropErr);
      propErrEl.setAttribute?.('role', 'status');
      propErrEl.setAttribute?.('aria-live', 'polite');
      propErrEl.style.margin = savedPropErr ? '6px 0 0' : '0';
      propErrEl.style.overflowWrap = 'anywhere';
      if (!savedPropErr) propErrEl.style.display = 'none';
      const setPropErr = text => {
        propErrEl.textContent = text || '';
        propErrEl.style.display = text ? 'block' : 'none';
        propErrEl.style.margin = text ? '6px 0 0' : '0';
      };

      const syncDraftInputs = e => {
        if (e && (e.isComposing || e.keyCode === 229)) return;
        const prevDraft = draftMap?.get(draftKey);
        const keepTime = prevDraft && typeof prevDraft.time === 'string' ? prevDraft.time : initTime;
        draftMap?.set(draftKey, {
          day: readInpVal(dayInput),
          time: timeInput?.validity?.badInput ? keepTime : readInpVal(timeInput),
        });
      };
      const preventAutoEnter = e => {
        if (!e || e.isComposing || e.keyCode === 229) return;
        if (e.key === 'Enter') e.preventDefault?.();
      };
      dayInput.addEventListener?.('input', syncDraftInputs);
      dayInput.addEventListener?.('change', syncDraftInputs);
      dayInput.addEventListener?.('keydown', preventAutoEnter);
      timeInput.addEventListener?.('input', syncDraftInputs);
      timeInput.addEventListener?.('change', syncDraftInputs);
      timeInput.addEventListener?.('keydown', preventAutoEnter);

      fieldRow.append(dayLabel, timeLabel);
      if (prop.kind !== 'meeting' && !calBlocked) {
        const clearTimeBtn = makeActionBtn('시각 비우기', 'oss-ghost', false, () => {
          timeInput.value = '';
          timeInput.setAttribute?.('value', '');
          if (timeInput.validity && typeof timeInput.validity === 'object' && timeInput.validity.badInput) {
            try { timeInput.validity.badInput = false; } catch {}
          }
          draftMap?.set(draftKey, { day: readInpVal(dayInput), time: '' });
          setPropErr('');
          calOps?.setPropError?.(prop.id, '');
          calState?.propErrors?.delete?.(prop.id);
        });
        if (clearTimeBtn) fieldRow.append(clearTimeBtn);
      }
      li.append(fieldRow);

      const btnRow = el('div', 'ar-brief-cal-actions');
      btnRow.style.display = 'flex';
      btnRow.style.flexWrap = 'wrap';
      btnRow.style.alignItems = 'center';
      btnRow.style.gap = '6px';
      btnRow.style.marginTop = '6px';

      const openOrigBtn = btn('원문 보기', 'ar-brief-open', prop.mailId, 'oss-ghost', calBlocked);
      if (openOrigBtn) btnRow.append(openOrigBtn);

      const regBtn = makeActionBtn('메일 일정에 등록', 'oss-ghost ar-brief-accent', calBlocked, async () => {
        const curDay = readInpVal(dayInput);
        const badTimeInput = Boolean(timeInput?.validity?.badInput);
        const curTime = readInpVal(timeInput);
        const prevDraft = draftMap?.get(draftKey);
        const keepTime = prevDraft && typeof prevDraft.time === 'string' ? prevDraft.time : initTime;
        draftMap?.set(draftKey, { day: curDay, time: badTimeInput ? keepTime : curTime });
        if (dayInput?.validity?.badInput || !isValidCalDay(curDay)) {
          const msg = '유효한 날짜(YYYY-MM-DD)를 입력해 주세요.';
          setPropErr(msg);
          calOps?.setPropError?.(prop.id, msg);
          return;
        }
        if (badTimeInput) {
          const msg = prop.kind === 'meeting'
            ? '시각 형식이 올바르지 않습니다. 서울 기준 시각(HH:mm)을 입력해 주세요.'
            : '시각은 HH:mm 형식으로 입력하거나 비워 두세요.';
          setPropErr(msg);
          calOps?.setPropError?.(prop.id, msg);
          return;
        }
        if (prop.kind === 'meeting' && !curTime) {
          const msg = '미팅 일정은 서울 기준 시작 시각(HH:mm)을 입력해 주세요.';
          setPropErr(msg);
          calOps?.setPropError?.(prop.id, msg);
          return;
        }
        if (curTime !== '' && !calTimeRe.test(curTime)) {
          const msg = prop.kind === 'meeting'
            ? '시각 형식이 올바르지 않습니다. 서울 기준 시각(HH:mm)을 입력해 주세요.'
            : '시각은 HH:mm 형식으로 입력하거나 비워 두세요.';
          setPropErr(msg);
          calOps?.setPropError?.(prop.id, msg);
          return;
        }
        const dupExisting = calEvents.some(ev => {
          if (ev.id === prop.id) return true;
          if (curTime !== '' && ev.day === curDay && ev.time === curTime) return true;
          if (curTime === '' && ev.time === '' && ev.day === curDay && ev.kind === prop.kind && (!ev.mailId || ev.mailId === prop.mailId)) return true;
          return false;
        });
        if (dupExisting) {
          const msg = '이미 같은 조건으로 등록된 메일 일정이 있습니다.';
          setPropErr(msg);
          calOps?.setPropError?.(prop.id, msg);
          return;
        }
        const seoulOffsetMs = 9 * 60 * 60 * 1000;
        const toSeoulStartMs = (dayStr, timeStr) => {
          const [y, m, d] = dayStr.split('-').map(Number);
          const [hh, mm] = timeStr.split(':').map(Number);
          return Date.UTC(y, m - 1, d, hh, mm) - seoulOffsetMs;
        };
        const nowMs = Date.now();
        const seoulToday = new Date(nowMs + seoulOffsetMs).toISOString().slice(0, 10);
        if (curDay < seoulToday) {
          const msg = '서울 기준 오늘보다 이전 날짜는 등록할 수 없습니다. 오늘 이후 날짜를 입력해 주세요.';
          setPropErr(msg);
          calOps?.setPropError?.(prop.id, msg);
          return;
        }
        if (curTime !== '') {
          const targetStartMs = toSeoulStartMs(curDay, curTime);
          if (targetStartMs <= nowMs) {
            const msg = '서울 기준 이미 지난 시각은 등록할 수 없습니다. 현재 시각 이후로 입력해 주세요.';
            setPropErr(msg);
            calOps?.setPropError?.(prop.id, msg);
            return;
          }
          const minGapMs = 30 * 60 * 1000;
          const conflictEv = calEvents.find(ev => {
            if (!ev || ev.id === prop.id) return false;
            const evDay = typeof ev.day === 'string' ? ev.day.trim() : '';
            const evTime = typeof ev.time === 'string' ? ev.time.trim() : '';
            if (!isValidCalDay(evDay) || !calTimeRe.test(evTime)) return false;
            return Math.abs(targetStartMs - toSeoulStartMs(evDay, evTime)) < minGapMs;
          });
          if (conflictEv) {
            const evDay = conflictEv.day.trim();
            const evTime = conflictEv.time.trim();
            const conflictAt = evDay === curDay ? evTime : `${evDay} ${evTime}`;
            const msg = targetStartMs === toSeoulStartMs(evDay, evTime)
              ? '이미 같은 조건으로 등록된 메일 일정이 있습니다.'
              : `기존 일정(${conflictAt})과 시작 시각 차이가 30분 미만이라 시간이 겹칩니다. 30분 이상 간격을 두고 입력해 주세요.`;
            setPropErr(msg);
            calOps?.setPropError?.(prop.id, msg);
            return;
          }
        }
        setPropErr('');
        calOps?.setPropError?.(prop.id, '');
        if (!calOps || typeof calOps.registerEvent !== 'function') {
          const msg = '일정 등록 기능을 연결할 수 없습니다. 메일 보고를 다시 조회해 주세요.';
          setPropErr(msg);
          showCalNotice(msg);
          return;
        }
        const r = await calOps.registerEvent({
          session: validLocalKey,
          id: prop.id,
          day: curDay,
          time: curTime,
        });
        if (r && r.ok === false && r.message) {
          setPropErr(r.message);
        }
      });
      if (regBtn) btnRow.append(regBtn);

      li.append(btnRow, propErrEl);
      propUl.append(li);
    }
    propSection.append(propUl);
  }
  calBody.append(propSection);
}
