import {
  fmtDateTime, isTestMail, isFollowupDone, tallyItems, readOriginals, readAttachments,
  readChanges, isIsoDayStr,
} from './format.mjs';

export function summarizeReport(rep) {
  const allItems = Array.isArray(rep.items) ? rep.items : [];
  const items = allItems.filter(it => !isTestMail(it));
  const testItems = allItems.filter(isTestMail);
  const hasFollowups = Array.isArray(rep.followups);
  const followups = hasFollowups ? rep.followups.filter(it => it && typeof it === 'object') : [];
  const todoItems = followups.filter(it => !isFollowupDone(it));
  const doneItems = followups.filter(isFollowupDone);
  const { urgent, need, direct, wait, byStatus } = tallyItems(items);
  const originals = readOriginals(rep);
  return { items, testItems, hasFollowups, todoItems, doneItems, urgent, need, direct, wait, byStatus, originals };
}

export function appendReportHeader(sec, { el, num, sc, rep, brief }, { urgent, need, direct, wait, originals }) {
  /* 보고 시각, 범위, 긴급·답장 필요·직접 처리·회신 대기 집계 */
  const metaBox = el('div', 'ar-brief-reporthead');
  const titleLine = el('div', 'ar-brief-rtitleline');
  titleLine.append(el('h4', 'ar-brief-rtitle', rep.title || '메일 정리 보고'));
  if (brief.error) titleLine.append(el('span', 'ar-brief-stale', '지난 결과'));
  if (rep.grouped) titleLine.append(el('span', 'ar-brief-mode', '거래처별 묶음'));
  metaBox.append(titleLine);

  const sumDl = el('dl', 'ar-sumrow ar-brief-sumrow');
  const addStat = (label, valNode, tone = '') => {
    const cell = el('div', 'ar-brief-stat' + (tone ? ' ' + tone : ''));
    cell.append(el('dt', '', label));
    const dd = el('dd', '');
    if (typeof valNode === 'string') dd.textContent = valNode;
    else dd.append(valNode);
    cell.append(dd);
    sumDl.append(cell);
  };
  if (rep.period) addStat('범위', rep.period);
  if (rep.at != null) addStat('보고 시각', num(fmtDateTime(rep.at)));
  const fmtCnt = n => (rep.partial && n === 0 ? '확인분 없음' : n + '건');
  addStat('긴급', num(fmtCnt(urgent)), urgent > 0 ? 'is-urgent' : '');
  addStat('답장 필요', num(fmtCnt(need)), need > 0 ? 'is-need' : '');
  if (rep.originals != null || direct > 0) addStat('직접 처리', num(fmtCnt(direct)), direct > 0 ? 'is-need' : '');
  addStat('회신 대기', num(fmtCnt(wait)));
  const ioParts = [];
  if (rep.received != null && (!rep.partial || rep.received > 0)) ioParts.push(['받은 ', rep.received + '건']);
  if (rep.sent != null && (!rep.partial || rep.sent > 0)) ioParts.push(['보낸 ', rep.sent + '건']);
  if (ioParts.length) {
    const ioSpan = el('span', '');
    ioParts.forEach(([lab, val], i) => {
      if (i > 0) ioSpan.append(el('span', '', ', '));
      ioSpan.append(el('span', '', lab), num(val));
    });
    addStat('수발신', ioSpan);
  } else if (rep.partial) {
    addStat('수발신', '일부만 확인됨');
  }
  metaBox.append(sumDl);
  const isStaleReport = Boolean(
    brief.error || sc.briefUnreadable || brief.reportError || brief.reportLoadFailed || brief.reportUnreadable || rep.error
  );
  const invalidOrig = rep?.originals != null && originals === null;
  const attachments = readAttachments(rep);
  if (attachments) {
    const attLine = el('p', 'ar-brief-privacy ar-brief-attstat');
    attLine.style.margin = '8px 0 0';
    attLine.style.maxWidth = '100%';
    attLine.style.overflowWrap = 'anywhere';
    attLine.append(
      el('span', '', '첨부 '),
      num(attachments.total + '건'),
      el('span', '', ' 중 읽은 첨부 '),
      num(attachments.read + '건'),
      el('span', '', ', 직접 확인할 첨부 '),
      num(attachments.review + '건'),
      el('span', '', '입니다.')
    );
    metaBox.append(attLine);
  }
  if (typeof rep.fileCheck === 'boolean') {
    const fcLine = el(
      'p',
      'ar-brief-privacy',
      rep.fileCheck
        ? '이번 보고에서 이 컴퓨터에 별도 등록된 Gmail의 첨부 확인을 켰습니다.'
        : '이번 보고에서는 첨부를 확인하지 않았습니다.'
    );
    fcLine.style.margin = '4px 0 0';
    fcLine.style.maxWidth = '100%';
    fcLine.style.overflowWrap = 'anywhere';
    metaBox.append(fcLine);
  }
  sec.append(metaBox);
  return { isStaleReport, invalidOrig };
}

export function appendAgenda(sec, { rep, el, num, btn }, todoItems) {
  const rawAgenda = rep.agenda;
  const agendaDay = rawAgenda && typeof rawAgenda === 'object' && !Array.isArray(rawAgenda) && typeof rawAgenda.day === 'string'
    ? rawAgenda.day.trim()
    : '';
  if (isIsoDayStr(agendaDay) && Array.isArray(rawAgenda.ids)) {
    const todoById = new Map();
    for (const it of todoItems) {
      const tid = typeof it?.id === 'string' ? it.id.trim() : '';
      if (tid && !todoById.has(tid)) todoById.set(tid, it);
    }
    const seenAgendaIds = new Set();
    const agendaList = [];
    for (const rawId of rawAgenda.ids) {
      const aid = typeof rawId === 'string' ? rawId.trim() : '';
      if (!aid || seenAgendaIds.has(aid)) continue;
      const matchedTodo = todoById.get(aid);
      if (!matchedTodo) continue;
      seenAgendaIds.add(aid);
      agendaList.push(matchedTodo);
    }
    const agendaBox = el('details', 'ar-brief-agenda');
    agendaBox.setAttribute('open', '');
    agendaBox.open = true;
    agendaBox.style.boxSizing = 'border-box';
    agendaBox.style.width = '100%';
    agendaBox.style.maxWidth = '100%';
    agendaBox.style.margin = '10px 0';
    agendaBox.style.padding = '8px 12px';
    agendaBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    const agendaSum = el('summary', 'ar-brief-agendasum');
    agendaSum.style.cursor = 'pointer';
    agendaSum.style.userSelect = 'none';
    agendaSum.style.display = 'flex';
    agendaSum.style.flexWrap = 'wrap';
    agendaSum.style.alignItems = 'center';
    agendaSum.style.gap = '4px 8px';
    const agendaCountWrap = el('span', 'ar-brief-privacy');
    agendaCountWrap.append(num(agendaList.length + '건'));
    agendaSum.append(
      el('strong', 'ar-brief-kicker', '오늘 할 일'),
      el('span', 'ar-brief-privacy', agendaDay),
      agendaCountWrap
    );
    if (typeof agendaSum.addEventListener === 'function') {
      agendaSum.addEventListener('focus', () => {
        agendaSum.style.outline = '2px solid CanvasText';
        agendaSum.style.outlineOffset = '2px';
      });
      agendaSum.addEventListener('blur', () => {
        agendaSum.style.outline = '';
        agendaSum.style.outlineOffset = '';
      });
      agendaSum.addEventListener('keydown', e => {
        if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (typeof e.preventDefault === 'function') e.preventDefault();
          if (e.repeat) return;
          const isOpen = agendaBox.open === true || (typeof agendaBox.hasAttribute === 'function' && agendaBox.hasAttribute('open'));
          if (!isOpen) {
            agendaBox.setAttribute('open', '');
            agendaBox.open = true;
          } else {
            if (typeof agendaBox.removeAttribute === 'function') agendaBox.removeAttribute('open');
            agendaBox.open = false;
          }
        }
      });
    }
    agendaBox.append(agendaSum);
    const agendaNote = el('p', 'ar-brief-privacy ar-brief-agendanote', '내일 이후로 다시 알림을 예약한 일은 그날까지 오늘 목록에서 빠지고 마감 알림은 유지됩니다.');
    agendaNote.style.margin = '4px 0 0';
    agendaBox.append(agendaNote);
    if (agendaList.length === 0) {
      const emptyLine = el('p', 'ar-brief-privacy ar-brief-agendaempty', '오늘 할 일이 없습니다.');
      emptyLine.style.margin = '6px 0 0';
      agendaBox.append(emptyLine);
    } else {
      const agendaBody = el('div', 'ar-brief-agendabody');
      agendaBody.style.marginTop = '6px';
      agendaBody.style.maxWidth = '100%';
      const topUl = el('ul', 'ar-brief-agendalist');
      topUl.style.listStyle = 'none';
      topUl.style.margin = '0';
      topUl.style.padding = '0';
      topUl.style.maxWidth = '100%';
      const moreUl = agendaList.length > 3 ? el('ul', 'ar-brief-agendalist') : null;
      if (moreUl) {
        moreUl.style.listStyle = 'none';
        moreUl.style.margin = '4px 0 0';
        moreUl.style.padding = '0';
        moreUl.style.maxWidth = '100%';
      }
      for (let idx = 0; idx < agendaList.length; idx += 1) {
        const item = agendaList[idx];
        const li = el('li', 'ar-brief-agendaitem');
        li.style.display = 'flex';
        li.style.flexWrap = 'wrap';
        li.style.alignItems = 'center';
        li.style.justifyContent = 'space-between';
        li.style.gap = '4px 8px';
        li.style.padding = '5px 0';
        li.style.borderTop = '1px solid rgba(127, 127, 127, 0.18)';
        li.style.boxSizing = 'border-box';
        li.style.maxWidth = '100%';
        const info = el('div', 'ar-brief-agendainfo');
        info.style.minWidth = '0';
        info.style.maxWidth = '100%';
        info.style.flex = '1 1 200px';
        info.style.overflowWrap = 'anywhere';
        const lineEl = el('div', 'ar-brief-agendaline');
        lineEl.style.overflowWrap = 'anywhere';
        const partyText = String(item.party || '').trim();
        const subjText = String(item.subject || '').trim() || '(제목 없음)';
        if (partyText) lineEl.append(el('span', 'ar-brief-agendaparty', partyText + ' · '));
        lineEl.append(el('strong', 'ar-brief-agendasubj', subjText));
        info.append(lineEl);
        const pObj = item.planning && typeof item.planning === 'object' && !Array.isArray(item.planning) ? item.planning : null;
        const refDay = pObj && typeof pObj.today === 'string' && isIsoDayStr(pObj.today.trim()) ? pObj.today.trim() : agendaDay;
        const pDue = pObj && typeof pObj.due === 'string' && isIsoDayStr(pObj.due.trim()) ? pObj.due.trim() : '';
        const pWake = pObj && typeof pObj.wake === 'string' && isIsoDayStr(pObj.wake.trim()) ? pObj.wake.trim() : '';
        const rawDead = String(item.deadline || '').trim();
        const dueLabel = pDue
          ? (pDue < refDay ? (pObj?.manual === true ? `기한 지남 ${pDue} (수동 마감)` : `기한 지남 ${pDue}`) : (pObj?.manual === true ? `수동 마감 ${pDue}` : `마감 ${pDue}`))
          : rawDead
            ? (isIsoDayStr(rawDead) ? (rawDead < refDay ? `기한 지남 ${rawDead}` : `마감 ${rawDead}`) : rawDead)
            : '';
        const wakeLabel = pWake ? `다시 알림 ${pWake}` : '';
        const kindLabel = String(item.kind || '').trim();
        const metaParts = [kindLabel, dueLabel, wakeLabel].filter(Boolean);
        if (metaParts.length) {
          const metaLine = el('span', 'ar-brief-privacy ar-brief-agendameta', metaParts.join(' · '));
          metaLine.style.display = 'block';
          metaLine.style.overflowWrap = 'anywhere';
          info.append(metaLine);
        }
        const jumpBtn = btn('상세 보기', 'ar-brief-today', String(item.id || '').trim(), 'oss-ghost', false);
        jumpBtn?.addEventListener?.('click', () => {
          const oss = jumpBtn.closest?.('.oss');
          if (oss) globalThis.setTimeout?.(() => {
            const ok = n => n?.isConnected ?? n?.parentNode, d = oss.querySelector?.('.ar-brief-detail');
            if (ok(d)) { d.setAttribute?.('tabindex', '-1'); d.focus?.({ preventScroll: true }); d.scrollIntoView?.({ block: 'start' }); }
          }, 30);
        });
        li.append(info, jumpBtn);
        if (idx < 3 || !moreUl) topUl.append(li);
        else moreUl.append(li);
      }
      agendaBody.append(topUl);
      if (moreUl) {
        const moreCount = agendaList.length - 3;
        const moreBox = el('details', 'ar-brief-agendamore');
        moreBox.style.marginTop = '4px';
        const moreSum = el('summary', 'ar-brief-privacy ar-brief-agendamoresum', `더 보기 (${moreCount}건)`);
        moreSum.style.cursor = 'pointer';
        moreSum.style.userSelect = 'none';
        if (typeof moreSum.addEventListener === 'function') {
          moreSum.addEventListener('focus', () => {
            moreSum.style.outline = '2px solid CanvasText';
            moreSum.style.outlineOffset = '2px';
          });
          moreSum.addEventListener('blur', () => {
            moreSum.style.outline = '';
            moreSum.style.outlineOffset = '';
          });
          moreSum.addEventListener('keydown', e => {
            if (!e || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
              if (typeof e.preventDefault === 'function') e.preventDefault();
              if (e.repeat) return;
              const isOpen = moreBox.open === true || (typeof moreBox.hasAttribute === 'function' && moreBox.hasAttribute('open'));
              if (!isOpen) {
                moreBox.setAttribute('open', '');
                moreBox.open = true;
              } else {
                if (typeof moreBox.removeAttribute === 'function') moreBox.removeAttribute('open');
                moreBox.open = false;
              }
            }
          });
        }
        moreBox.append(moreSum, moreUl);
        agendaBody.append(moreBox);
      }
      agendaBox.append(agendaBody);
    }
    sec.append(agendaBox);
  }
}

export function appendChanges(sec, view, { isStaleReport, invalidOrig }) {
  const { rep, el, num, providers, brief, only, activeConnected, needsReconnect, sc, busy, btn } = view;
  const changes = (!rep.partial && !rep.grouped && !isStaleReport && !invalidOrig) ? readChanges(rep) : null;
  if (changes) {
    const changeTitle = changes.since === 0 ? '현재 남은 일' : '지난 보고 이후';
    const changeBox = el('div', 'ar-brief-changes');
    changeBox.setAttribute('role', 'region');
    changeBox.setAttribute('aria-label', changeTitle);
    changeBox.style.boxSizing = 'border-box';
    changeBox.style.width = '100%';
    changeBox.style.maxWidth = '100%';
    changeBox.style.margin = '10px 0';
    changeBox.style.padding = '10px 12px';
    changeBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    const changeLead = el('p', 'ar-brief-changeline');
    changeLead.style.margin = '0';
    changeLead.style.maxWidth = '100%';
    changeLead.style.overflowWrap = 'anywhere';
    changeLead.append(el('strong', 'ar-brief-kicker', changeTitle), el('br'), el('span', '', '\n'));
    if (changes.since === 0) {
      changeLead.append(
        el('span', '', '현재 남은 업무는 '),
        num(changes.open + '건'),
        el('span', '', '(그중 이월 '),
        num(changes.carried + '건'),
        el('span', '', ')입니다. 다음 보고부터 이 컴퓨터에서 만든 지난 7일 보고와 비교합니다.')
      );
    } else {
      changeLead.append(
        el('span', '', '이 컴퓨터에서 '),
        num(fmtDateTime(changes.since)),
        el('span', '', '에 만든 지난 7일 보고와 비교했습니다. 직전 보고 시각부터 현재까지 새 업무(재분류 제외) '),
        num(changes.added + '건'),
        el('span', '', ', 완료한 업무 '),
        num(changes.completed + '건')
      );
      if (changes.reopened > 0) {
        changeLead.append(el('span', '', ', 다시 연 업무 '), num(changes.reopened + '건'));
      }
      changeLead.append(
        el('span', '', '이고, 현재 남은 업무는 '),
        num(changes.open + '건'),
        el('span', '', '(그중 이월 '),
        num(changes.carried + '건'),
        el('span', '', ')')
      );
      if (changes.reclassified > 0) {
        changeLead.append(el('span', '', ', 재분류된 원문 메일은 '), num(changes.reclassified + '통'));
      }
      changeLead.append(el('span', '', '입니다.'));
    }
    const changeNote = el(
      'p',
      'ar-brief-privacy',
      '업무는 건수로 셉니다. 분류를 바꾼 메일은 새 업무에서 빼고 메일 수로 따로 셉니다. 자동 판단으로 되돌려 지난 보고 때와 분류가 같으면 재분류 수에서 빠집니다. 남은 업무는 재분류로 새로 생긴 일까지 포함한 현재 미완료 수입니다. 이월은 이번 조회에 나오지 않은 일입니다.'
    );
    changeNote.style.margin = '4px 0 0';
    changeNote.style.maxWidth = '100%';
    changeNote.style.overflowWrap = 'anywhere';
    changeBox.append(changeLead, changeNote);
    sec.append(changeBox);
  }

  const RESTORE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const RESTORE_CORR_LABELS = { reply: '답장 필요', direct: '직접 처리', note: '참고' };
  const activeRepIds = new Set(
    (Array.isArray(rep.items) ? rep.items : [])
      .filter(it => it && typeof it === 'object' && String(it.status || '').trim() !== '시험 메일')
      .map(it => (typeof it.id === 'string' ? it.id.trim() : ''))
      .filter(Boolean)
  );
  const restorableList = [];
  if (!rep.partial && !rep.grouped && !invalidOrig && Array.isArray(rep.restorable)) {
    const seenRestore = new Set();
    for (const r of rep.restorable) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const id = typeof r.id === 'string' ? r.id.trim() : '';
      if (!RESTORE_UUID_RE.test(id) || seenRestore.has(id) || activeRepIds.has(id)) continue;
      if (!Object.hasOwn(RESTORE_CORR_LABELS, r.correction)) continue;
      if (typeof r.subject !== 'string' || typeof r.date !== 'string') continue;
      seenRestore.add(id);
      restorableList.push({ id, subject: r.subject.trim(), date: r.date.trim(), correction: r.correction });
    }
  }
  if (restorableList.length > 0) {
    const rProvList = Array.isArray(providers) ? providers : [];
    const rRawConnFalse = brief.connected === false;
    const rProvDisconnected = rProvList.length > 0 && !rProvList.some(p => p.connected && !p.reconnect);
    const rIsDisconnected = only ? !activeConnected : (rRawConnFalse || rProvDisconnected);
    const rHasReconnect = needsReconnect || brief.reconnect === true || rProvList.some(p => p.reconnect);
    const rConnPending = Boolean(sc.briefDisconnect || sc.briefConnect);
    const rNonBusyBlocked = rIsDisconnected || rHasReconnect || rConnPending || isStaleReport;
    const rBlocked = busy || rNonBusyBlocked;
    const rBlockReason = busy
      ? '요청을 처리하는 중에는 자동 판단으로 복원할 수 없습니다.'
      : rHasReconnect
        ? '메일 연결이 끊겨 다시 연결한 뒤에 복원할 수 있습니다.'
        : rIsDisconnected
          ? '메일함이 연결되어 있지 않아 복원할 수 없습니다.'
          : rConnPending
            ? '메일 연결 설정을 확인하는 중에는 복원할 수 없습니다.'
            : isStaleReport
              ? '최신 보고를 불러오지 못한 상태에서는 복원할 수 없습니다. 다시 조회한 뒤 시도해 주세요.'
              : '';
    const restoreBox = el('div', 'ar-brief-restorable');
    restoreBox.setAttribute('role', 'region');
    restoreBox.setAttribute('aria-label', '목록에서 빠진 직접 분류 메일');
    restoreBox.style.boxSizing = 'border-box';
    restoreBox.style.width = '100%';
    restoreBox.style.maxWidth = '100%';
    restoreBox.style.margin = '10px 0';
    restoreBox.style.padding = '10px 12px';
    restoreBox.style.border = '1px solid rgba(127, 127, 127, 0.28)';
    const restoreHead = el('p', 'ar-brief-changeline');
    restoreHead.style.margin = '0';
    restoreHead.style.maxWidth = '100%';
    restoreHead.style.overflowWrap = 'anywhere';
    restoreHead.append(
      el('strong', 'ar-brief-kicker', '목록에서 빠진 직접 분류 메일'),
      el('br'),
      el('span', '', '\n'),
      el('span', '', '같은 대화의 대표 메일이 바뀌어 현재 목록에서 빠진 메일입니다.')
    );
    restoreBox.append(restoreHead);
    if (rBlockReason) {
      const rReasonEl = el('p', 'ar-brief-privacy ar-brief-blockreason', rBlockReason);
      rReasonEl.style.margin = '4px 0 0';
      rReasonEl.style.maxWidth = '100%';
      rReasonEl.style.overflowWrap = 'anywhere';
      restoreBox.append(rReasonEl);
    }
    const restoreUl = el('ul', 'ar-brief-restorelist');
    restoreUl.style.listStyle = 'none';
    restoreUl.style.margin = '8px 0 0';
    restoreUl.style.padding = '0';
    restoreUl.style.maxWidth = '100%';
    for (const item of restorableList) {
      const li = el('li', 'ar-brief-restoreitem');
      li.style.display = 'flex';
      li.style.flexWrap = 'wrap';
      li.style.alignItems = 'center';
      li.style.justifyContent = 'space-between';
      li.style.gap = '6px 10px';
      li.style.padding = '6px 0';
      li.style.borderTop = '1px solid rgba(127, 127, 127, 0.18)';
      li.style.boxSizing = 'border-box';
      li.style.maxWidth = '100%';
      const info = el('div', 'ar-brief-restoreinfo');
      info.style.minWidth = '0';
      info.style.maxWidth = '100%';
      info.style.flex = '1 1 200px';
      info.style.overflowWrap = 'anywhere';
      const subjEl = el('strong', 'ar-brief-restoresubj', item.subject || '(제목 없음)');
      subjEl.style.display = 'block';
      subjEl.style.overflowWrap = 'anywhere';
      const metaEl = el(
        'span',
        'ar-brief-privacy ar-brief-restoremeta',
        (item.date ? `${fmtDateTime(item.date)} · ` : '') + `분류: ${RESTORE_CORR_LABELS[item.correction]}`
      );
      metaEl.style.display = 'block';
      metaEl.style.overflowWrap = 'anywhere';
      info.append(subjEl, metaEl);
      const rBtn = btn(
        '자동 판단으로 복원',
        'ar-brief-restore',
        item.id,
        'oss-ghost' + (rBlocked ? ' is-disabled' : ''),
        rNonBusyBlocked
      );
      if (rBlocked) {
        rBtn.setAttribute('aria-disabled', 'true');
        if (rBlockReason) rBtn.title = rBlockReason;
        rBtn.style.opacity = '0.48';
        rBtn.style.cursor = 'not-allowed';
      }
      if (typeof rBtn.addEventListener === 'function') {
        rBtn.addEventListener('click', e => {
          if (rBtn.disabled || rBtn.getAttribute?.('aria-disabled') === 'true') {
            if (e && typeof e.preventDefault === 'function') e.preventDefault();
            if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          }
        });
      }
      rBtn.style.boxSizing = 'border-box';
      rBtn.style.maxWidth = '100%';
      li.append(info, rBtn);
      restoreUl.append(li);
    }
    restoreBox.append(restoreUl);
    sec.append(restoreBox);
  }
}
