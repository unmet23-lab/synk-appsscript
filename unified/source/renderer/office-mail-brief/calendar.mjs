import { appendProposals } from './calendar-proposals.mjs';

export function appendCalendar(sec, view, { testItems, items }, { attachedLife, draftMap }) {
  const { rep, brief, sc, busy, btn, el, num } = view;
  const calHex64Re = /^[0-9a-f]{64}$/i;
  const calUuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const calDayRe = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
  const calTimeRe = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
  const calKindNames = { meeting: '미팅', submit: '제출 마감', pay: '결제 예정' };
  const isValidCalDay = v => {
    if (typeof v !== 'string' || !calDayRe.test(v)) return false;
    const [y, m, d] = v.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  };
  const readInpVal = node => {
    if (!node) return '';
    if (typeof node.value === 'string') return node.value.trim();
    if (typeof node.getAttribute === 'function') return String(node.getAttribute('value') || '').trim();
    return '';
  };
  const rawLocalKey = typeof rep.localKey === 'string' ? rep.localKey.trim() : '';
  const validLocalKey = calHex64Re.test(rawLocalKey) ? rawLocalKey : '';
  const rawCal = validLocalKey && rep.calendar && typeof rep.calendar === 'object' && !Array.isArray(rep.calendar)
    ? rep.calendar
    : null;
  const calZone = rawCal
    ? (rawCal.zone === undefined ? 'Asia/Seoul' : (typeof rawCal.zone === 'string' ? rawCal.zone.trim() : ''))
    : '';
  if (rawCal && calZone === 'Asia/Seoul' && (Array.isArray(rawCal.proposals) || Array.isArray(rawCal.events))) {
    const testIdSet = new Set(
      testItems
        .map(it => (typeof it?.id === 'string' ? it.id.trim() : ''))
        .filter(Boolean)
    );
    const itemById = new Map();
    for (const it of items) {
      const iid = typeof it?.id === 'string' ? it.id.trim() : '';
      if (iid && !itemById.has(iid)) itemById.set(iid, it);
    }
    const calEvents = [];
    const seenEventIds = new Set();
    if (Array.isArray(rawCal.events)) {
      for (const ev of rawCal.events) {
        if (!ev || typeof ev !== 'object' || Array.isArray(ev)) continue;
        const id = typeof ev.id === 'string' ? ev.id.trim() : '';
        const kind = typeof ev.kind === 'string' ? ev.kind.trim() : '';
        const day = typeof ev.day === 'string' ? ev.day.trim() : '';
        const rawTime = ev.time === undefined || ev.time === null ? '' : (typeof ev.time === 'string' ? ev.time.trim() : null);
        if (!calUuidRe.test(id) || seenEventIds.has(id) || !Object.hasOwn(calKindNames, kind) || !isValidCalDay(day)) continue;
        if (rawTime === null || (rawTime !== '' && !calTimeRe.test(rawTime))) continue;
        if (typeof ev.subject !== 'string') continue;
        const mailId = typeof ev.mailId === 'string' ? ev.mailId.trim() : '';
        if (mailId && testIdSet.has(mailId)) continue;
        seenEventIds.add(id);
        calEvents.push({ id, kind, day, time: rawTime, subject: ev.subject.trim(), mailId });
      }
    }
    const calProposals = [];
    const seenPropIds = new Set();
    if (Array.isArray(rawCal.proposals)) {
      for (const p of rawCal.proposals) {
        if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
        const id = typeof p.id === 'string' ? p.id.trim() : '';
        const mailId = typeof p.mailId === 'string' ? p.mailId.trim() : '';
        const kind = typeof p.kind === 'string' ? p.kind.trim() : '';
        if (!calUuidRe.test(id) || seenPropIds.has(id) || seenEventIds.has(id)) continue;
        if (!mailId || testIdSet.has(mailId) || !Object.hasOwn(calKindNames, kind)) continue;
        const rawDay = p.day === undefined || p.day === null ? '' : (typeof p.day === 'string' ? p.day.trim() : null);
        const rawTime = p.time === undefined || p.time === null ? '' : (typeof p.time === 'string' ? p.time.trim() : null);
        if (rawDay === null || rawTime === null) continue;
        const day = isValidCalDay(rawDay) ? rawDay : '';
        const time = calTimeRe.test(rawTime) ? rawTime : '';
        if (typeof p.reason !== 'string' || !p.reason.trim()) continue;
        seenPropIds.add(id);
        calProposals.push({ id, mailId, kind, day, time, reason: p.reason.trim() });
      }
    }

    const calOps = attachedLife && typeof attachedLife === 'object' ? (attachedLife.mailCal || null) : null;
    const calState = attachedLife && typeof attachedLife === 'object' && attachedLife.mailCalState && attachedLife.mailCalState.localKey === validLocalKey
      ? attachedLife.mailCalState
      : null;
    const calReportStale = Boolean(
      brief.error ||
      brief.reportError ||
      brief.reportLoadFailed ||
      brief.reportUnreadable ||
      rep.error ||
      sc.misses > 0
    );
    const calBlocked = Boolean(
      busy ||
      calState?.inFlight ||
      calReportStale ||
      sc.briefDisconnect ||
      sc.briefConnect
    );
    const hasChiefAgenda = typeof globalThis.synkDesktop?.solioChief?.agenda === 'function';

    const makeActionBtn = (label, variant, disabled, onClick) => {
      const node = btn(label, '', '', variant, disabled);
      if (node) {
        node.type = 'button';
        node.setAttribute?.('type', 'button');
        if (typeof node.addEventListener === 'function') {
          node.addEventListener('click', e => {
            e?.preventDefault?.();
            e?.stopPropagation?.();
            if (node.disabled || calBlocked) return;
            onClick();
          });
        }
      }
      return node;
    };

    const calBox = el('details', 'ar-brief-calendar');
    const savedOpen = draftMap ? draftMap.get('__cal_open__') : undefined;
    if (savedOpen !== false) {
      calBox.setAttribute?.('open', '');
      calBox.open = true;
    }
    calBox.style.boxSizing = 'border-box';
    calBox.style.width = '100%';
    calBox.style.maxWidth = '100%';
    calBox.style.margin = '10px 0';
    calBox.style.padding = '8px 12px';
    calBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    if (typeof calBox.addEventListener === 'function') {
      calBox.addEventListener('toggle', () => {
        draftMap?.set('__cal_open__', Boolean(calBox.open));
      });
    }

    const calSum = el('summary', 'ar-brief-calsum');
    calSum.style.cursor = 'pointer';
    calSum.style.userSelect = 'none';
    calSum.style.display = 'flex';
    calSum.style.flexWrap = 'wrap';
    calSum.style.alignItems = 'center';
    calSum.style.gap = '4px 8px';
    if (typeof calSum.addEventListener === 'function') {
      calSum.addEventListener('focus', () => {
        calSum.style.outline = '2px solid CanvasText';
        calSum.style.outlineOffset = '2px';
      });
      calSum.addEventListener('blur', () => {
        calSum.style.outline = '';
        calSum.style.outlineOffset = '';
      });
      calSum.addEventListener('keydown', e => {
        if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (e.repeat) return;
          const isOpen = calBox.open === true || (typeof calBox.hasAttribute === 'function' && calBox.hasAttribute('open'));
          if (!isOpen) {
            calBox.setAttribute?.('open', '');
            calBox.open = true;
            draftMap?.set('__cal_open__', true);
          } else {
            calBox.removeAttribute?.('open');
            calBox.open = false;
            draftMap?.set('__cal_open__', false);
          }
        }
      });
    }
    const propCntSpan = el('span', 'ar-brief-privacy', '제안 ');
    propCntSpan.append(num(calProposals.length + '건'));
    const evCntSpan = el('span', 'ar-brief-privacy', '등록 ');
    evCntSpan.append(num(calEvents.length + '건'));
    calSum.append(
      el('strong', 'ar-brief-kicker', '메일 일정'),
      propCntSpan,
      evCntSpan,
      el('span', 'ar-brief-privacy', '서울 시간 (Asia/Seoul)')
    );
    calBox.append(calSum);

    const calBody = el('div', 'ar-brief-calbody');
    calBody.style.boxSizing = 'border-box';
    calBody.style.width = '100%';
    calBody.style.maxWidth = '100%';
    calBody.style.marginTop = '8px';

    if (!hasChiefAgenda) {
      const localOnlyLine = el('p', 'ar-brief-privacy ar-brief-cal-localonly', '이 PC의 메일 일정에만 등록됩니다.');
      localOnlyLine.style.margin = '0 0 4px';
      localOnlyLine.style.overflowWrap = 'anywhere';
      calBody.append(localOnlyLine);
    }
    const guideLine = el(
      'p',
      'ar-brief-privacy',
      hasChiefAgenda
        ? '일정은 서울 시간을 기준으로 사용자가 직접 확인해 등록하며 자동으로 등록하거나 메일 원문·개인정보를 외부로 보내지 않습니다. 시각이 있는 등록 일정만 일정 비서에서 확인해 회사 일정으로 따로 추가할 수 있습니다.'
        : '일정은 서울 시간을 기준으로 사용자가 직접 확인해 등록하며 자동으로 등록하거나 메일 원문·개인정보를 외부로 보내지 않습니다.'
    );
    guideLine.style.margin = '0 0 6px';
    guideLine.style.overflowWrap = 'anywhere';
    calBody.append(guideLine);

    if (calReportStale) {
      const staleLine = el('p', 'ar-brief-privacy ar-brief-cal-stale', '지난 결과에서는 일정을 등록하거나 취소할 수 없습니다. 메일 보고를 새로 조회한 뒤 진행해 주세요.');
      staleLine.style.margin = '0 0 6px';
      staleLine.style.overflowWrap = 'anywhere';
      calBody.append(staleLine);
    }

    const calNoticeEl = el('p', 'ar-brief-privacy ar-brief-cal-notice', calState?.notice || '');
    calNoticeEl.setAttribute?.('role', 'status');
    calNoticeEl.setAttribute?.('aria-live', 'polite');
    calNoticeEl.style.margin = calState?.notice ? '0 0 8px' : '0';
    calNoticeEl.style.overflowWrap = 'anywhere';
    if (!calState?.notice) calNoticeEl.style.display = 'none';
    const showCalNotice = text => {
      calNoticeEl.textContent = text || '';
      calNoticeEl.style.display = text ? 'block' : 'none';
      calNoticeEl.style.margin = text ? '0 0 8px' : '0';
    };
    calBody.append(calNoticeEl);

    appendEvents({
      el, num, btn, calBody, calEvents, calKindNames, calState, calBlocked,
      hasChiefAgenda, makeActionBtn, calOps, validLocalKey,
    });
    appendProposals({
      el, num, btn, calBody, calProposals, validLocalKey, calState, draftMap,
      calKindNames, itemById, calBlocked, readInpVal, makeActionBtn, calOps,
      isValidCalDay, calTimeRe, calEvents, showCalNotice,
    });
    calBox.append(calBody);
    sec.append(calBox);
  }
}

function appendEvents({
  el, num, btn, calBody, calEvents, calKindNames, calState, calBlocked,
  hasChiefAgenda, makeActionBtn, calOps, validLocalKey,
}) {
  const evSection = el('div', 'ar-brief-cal-events');
  evSection.setAttribute?.('role', 'region');
  evSection.setAttribute?.('aria-label', '등록한 메일 일정');
  evSection.style.boxSizing = 'border-box';
  evSection.style.width = '100%';
  evSection.style.maxWidth = '100%';
  const evHead = el('div', 'ar-brief-cal-subhead');
  evHead.style.display = 'flex';
  evHead.style.flexWrap = 'wrap';
  evHead.style.alignItems = 'center';
  evHead.style.gap = '4px 8px';
  evHead.style.marginBottom = '6px';
  const evHeadCnt = el('span', 'ar-brief-privacy');
  evHeadCnt.append(num(calEvents.length + '건'));
  evHead.append(el('strong', 'ar-brief-kicker', '등록한 메일 일정'), evHeadCnt);
  evSection.append(evHead);

  if (!calEvents.length) {
    const emptyEv = el('p', 'ar-brief-privacy', '등록한 메일 일정이 없습니다.');
    emptyEv.style.margin = '0 0 8px';
    evSection.append(emptyEv);
  } else {
    const evUl = el('ul', 'ar-brief-cal-list');
    evUl.style.listStyle = 'none';
    evUl.style.margin = '0 0 8px';
    evUl.style.padding = '0';
    for (const ev of calEvents) {
      const li = el('li', 'ar-brief-cal-item ar-brief-cal-event');
      li.style.boxSizing = 'border-box';
      li.style.width = '100%';
      li.style.maxWidth = '100%';
      li.style.padding = '8px 0';
      li.style.borderTop = '1px solid rgba(127, 127, 127, 0.22)';

      const kindTitle = calKindNames[ev.kind] || '일정';
      const durPart = ev.kind === 'meeting' ? ' · 30분' : '';
      const whenLabel = ev.time
        ? `${kindTitle}${durPart} · ${ev.day} ${ev.time} (서울 시간)`
        : `${kindTitle} · ${ev.day} (서울 기준 · 시각 없음)`;
      const metaLine = el('span', 'ar-brief-privacy', whenLabel);
      metaLine.style.display = 'block';
      metaLine.style.overflowWrap = 'anywhere';
      li.append(metaLine);

      const subjLine = el('strong', 'ar-brief-cal-subj', ev.subject || kindTitle);
      subjLine.style.display = 'block';
      subjLine.style.maxWidth = '100%';
      subjLine.style.overflowWrap = 'anywhere';
      subjLine.style.wordBreak = 'break-word';
      subjLine.style.margin = '2px 0 4px';
      li.append(subjLine);

      if (!ev.time) {
        const noTimeLine = el('span', 'ar-brief-privacy ar-brief-cal-notime', '시각이 없는 일정은 이 PC의 메일 일정에만 등록됩니다.');
        noTimeLine.style.display = 'block';
        noTimeLine.style.margin = '0 0 4px';
        noTimeLine.style.overflowWrap = 'anywhere';
        li.append(noTimeLine);
      }

      const evStartMs = ev.time ? Date.parse(`${ev.day}T${ev.time}:00+09:00`) : NaN;
      const chiefSavedKey = Number.isFinite(evStartMs) ? `${ev.id}:${evStartMs}` : '';
      const alreadyChiefSaved = Boolean(chiefSavedKey && calState?.chiefSaved?.has(chiefSavedKey));

      const actRow = el('div', 'ar-brief-cal-actions');
      actRow.style.display = 'flex';
      actRow.style.flexWrap = 'wrap';
      actRow.style.alignItems = 'center';
      actRow.style.gap = '6px';
      actRow.style.marginTop = '4px';

      if (ev.mailId) {
        const openMailBtn = btn('원문 보기', 'ar-brief-open', ev.mailId, 'oss-ghost', calBlocked);
        if (openMailBtn) actRow.append(openMailBtn);
      }

      const evNoticeText = calState?.eventNotices?.get(ev.id) || '';
      const evMsgEl = el('p', 'ar-brief-privacy ar-brief-cal-evmsg', evNoticeText);
      evMsgEl.setAttribute?.('role', 'status');
      evMsgEl.setAttribute?.('aria-live', 'polite');
      evMsgEl.style.margin = evNoticeText ? '6px 0 0' : '0';
      evMsgEl.style.overflowWrap = 'anywhere';
      if (!evNoticeText) evMsgEl.style.display = 'none';
      const setEvMsg = text => {
        evMsgEl.textContent = text || '';
        evMsgEl.style.display = text ? 'block' : 'none';
        evMsgEl.style.margin = text ? '6px 0 0' : '0';
      };

      if (ev.time && hasChiefAgenda) {
        if (alreadyChiefSaved) {
          actRow.append(el('span', 'ar-brief-privacy', '회사 일정 비서에 추가됨'));
        }
        const chiefBtn = makeActionBtn(
          alreadyChiefSaved ? '일정 비서에서 다시 확인' : '일정 비서에서 확인',
          'oss-ghost',
          calBlocked,
          async () => {
            if (!calOps || typeof calOps.previewChief !== 'function') {
              setEvMsg('현재 화면에서 일정 비서 연결을 확인할 수 없습니다. 다시 조회해 주세요.');
              return;
            }
            const r = await calOps.previewChief({ session: validLocalKey, id: ev.id });
            if (r && r.ok === false && r.message) setEvMsg(r.message);
          }
        );
        if (chiefBtn) actRow.append(chiefBtn);
      }

      const confirmWrap = el('div', 'ar-brief-cal-confirm');
      confirmWrap.style.boxSizing = 'border-box';
      confirmWrap.style.width = '100%';
      confirmWrap.style.maxWidth = '100%';
      confirmWrap.style.marginTop = '6px';
      confirmWrap.style.padding = '6px 8px';
      confirmWrap.style.border = '1px solid rgba(127, 127, 127, 0.28)';
      const isConfirmOpen = calState?.confirmCancelId === ev.id;
      confirmWrap.style.display = isConfirmOpen ? 'block' : 'none';

      const confirmTxt = el(
        'p',
        'ar-brief-privacy',
        hasChiefAgenda
          ? '이 메일 일정을 취소할까요? 회사 일정 비서에 추가한 일정은 따로 관리되며 메일 일정 취소와 별개입니다.'
          : '이 메일 일정을 취소할까요?'
      );
      confirmTxt.style.margin = '0 0 6px';
      confirmTxt.style.overflowWrap = 'anywhere';
      const confirmBtns = el('div', 'ar-brief-cal-confirmbtns');
      confirmBtns.style.display = 'flex';
      confirmBtns.style.flexWrap = 'wrap';
      confirmBtns.style.gap = '6px';

      const cancelTrigBtn = makeActionBtn('일정 취소', 'oss-ghost', calBlocked, () => {
        confirmWrap.style.display = 'block';
        calOps?.setCancelConfirm?.(ev.id);
      });
      if (cancelTrigBtn) actRow.append(cancelTrigBtn);

      const doCancelBtn = makeActionBtn('일정 취소 확인', 'oss-ghost ar-brief-danger', calBlocked, async () => {
        if (!calOps || typeof calOps.cancelEvent !== 'function') {
          setEvMsg('일정 취소 요청을 처리할 수 없습니다. 보고를 다시 조회해 주세요.');
          return;
        }
        const r = await calOps.cancelEvent({ session: validLocalKey, id: ev.id });
        if (r && r.ok === false && r.message) setEvMsg(r.message);
      });
      const keepEvBtn = makeActionBtn('유지', 'oss-ghost', calBlocked, () => {
        confirmWrap.style.display = 'none';
        calOps?.setCancelConfirm?.('');
      });
      if (doCancelBtn) confirmBtns.append(doCancelBtn);
      if (keepEvBtn) confirmBtns.append(keepEvBtn);
      confirmWrap.append(confirmTxt, confirmBtns);

      li.append(actRow, confirmWrap);

      const activePv = hasChiefAgenda && ev.time && calState?.chiefPreview &&
        calState.chiefPreview.eventId === ev.id &&
        calState.chiefPreview.localKey === validLocalKey &&
        calState.chiefPreview.day === ev.day &&
        calState.chiefPreview.time === ev.time &&
        calState.chiefPreview.kind === ev.kind
        ? calState.chiefPreview
        : null;
      if (activePv) {
        const pvBox = el('div', 'ar-brief-cal-chiefpreview');
        pvBox.setAttribute?.('role', 'region');
        pvBox.setAttribute?.('aria-label', '회사 일정 비서 추가 확인');
        pvBox.style.boxSizing = 'border-box';
        pvBox.style.width = '100%';
        pvBox.style.maxWidth = '100%';
        pvBox.style.marginTop = '6px';
        pvBox.style.padding = '8px 10px';
        pvBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';

        const pvTitleLine = el(
          'p',
          'ar-brief-privacy',
          `전달 제목: ${activePv.title} (메일 제목·본문·주소는 보내지 않고 종류 제목만 전달합니다)`
        );
        pvTitleLine.style.margin = '0 0 4px';
        pvTitleLine.style.overflowWrap = 'anywhere';

        const pvTimeLine = el(
          'p',
          'ar-brief-privacy',
          `서울 일시 및 길이: ${activePv.day} ${activePv.time} (서울 시간 · 30분)`
        );
        pvTimeLine.style.margin = '0 0 4px';
        pvTimeLine.style.overflowWrap = 'anywhere';

        const pvPolicyLine = el(
          'p',
          'ar-brief-privacy',
          '회사 일정은 일정 비서에서 따로 관리되며 메일 일정 취소와 별개입니다. 구글 등 외부 캘린더로 전송하지 않습니다.'
        );
        pvPolicyLine.style.margin = '0 0 6px';
        pvPolicyLine.style.overflowWrap = 'anywhere';

        const pvBtnRow = el('div', 'ar-brief-cal-pvbtns');
        pvBtnRow.style.display = 'flex';
        pvBtnRow.style.flexWrap = 'wrap';
        pvBtnRow.style.gap = '6px';
        const confirmChiefBtn = makeActionBtn('회사 일정에 추가 확정', 'oss-ghost ar-brief-accent', calBlocked, async () => {
          if (!calOps || typeof calOps.saveChief !== 'function') {
            setEvMsg('회사 일정 저장을 진행할 수 없습니다. 다시 확인해 주세요.');
            return;
          }
          const r = await calOps.saveChief({ session: validLocalKey, id: ev.id });
          if (r && r.message) setEvMsg(r.message);
        });
        const closePvBtn = makeActionBtn('닫기', 'oss-ghost', calBlocked, () => {
          pvBox.style.display = 'none';
          calOps?.clearChiefPreview?.(ev.id);
        });
        if (confirmChiefBtn) pvBtnRow.append(confirmChiefBtn);
        if (closePvBtn) pvBtnRow.append(closePvBtn);

        pvBox.append(pvTitleLine, pvTimeLine, pvPolicyLine, pvBtnRow);
        li.append(pvBox);
      }

      li.append(evMsgEl);
      evUl.append(li);
    }
    evSection.append(evUl);
  }
  calBody.append(evSection);
}
