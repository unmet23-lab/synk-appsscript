import {
  AUTO_ID,
  ISSUE_KIND_KO, formatDecimalMoney, formatIssueMoneyText, isPositiveAmountString,
} from './domain.mjs';
import { makeEl, isDisabled } from './dom.mjs';

export function createEntries({ doc, uid, state, session, actions, updatePagerButtons }) {
  const { invokeRevenue, applySnapshotPayload, renderBanners, renderPanel, scheduleAutoRefresh } = actions;

  // 왼쪽 3-4: 월 거래 내역 (최근순 50개씩 + 페이지 이동 + 취소)
  const entriesSection = makeEl(doc, 'section', 'rev-section');
  entriesSection.setAttribute('aria-labelledby', `${uid}-sec-entries`);
  const entriesHead = makeEl(doc, 'div', 'rev-sec-head');
  const entriesTitle = makeEl(doc, 'h3', 'rev-sec-title', '거래 내역');
  entriesTitle.id = `${uid}-sec-entries`;
  const entriesSub = makeEl(
    doc,
    'p',
    'rev-sec-sub',
    '줄을 누르면 자세히 보입니다. 내보내기는 등록된 거래만 담습니다.'
  );
  entriesHead.append(entriesTitle, entriesSub);
  const entriesBody = makeEl(doc, 'div', 'rev-entries-body');
  const pagerBar = makeEl(doc, 'div', 'rev-pager');
  const pagerInfo = makeEl(doc, 'span', 'rev-pager-info');
  const pagerBtns = makeEl(doc, 'div', 'rev-pager-btns');
  const prevPageBtn = makeEl(doc, 'button', 'rev-btn-small', '이전 50건');
  prevPageBtn.type = 'button';
  prevPageBtn.setAttribute('data-rev-act', 'prev-page');
  const nextPageBtn = makeEl(doc, 'button', 'rev-btn-small', '다음 50건');
  nextPageBtn.type = 'button';
  nextPageBtn.setAttribute('data-rev-act', 'next-page');
  pagerBtns.append(prevPageBtn, nextPageBtn);
  pagerBar.append(pagerInfo, pagerBtns);
  entriesSection.append(entriesHead, entriesBody, pagerBar);

  // 오른쪽 칸 맨 위: 거래 목록에서 고른 줄의 자세히
  const entryDetail = makeEl(doc, 'section', 'rev-entry-detail');
  entryDetail.setAttribute('aria-label', '고른 거래');
  entryDetail.setAttribute('aria-live', 'polite');
  entryDetail.hidden = true;
  let selectedEntryId = '';
  let entryTableCtx = null;

  const ISSUE_RED_KINDS = new Set(['overdue', 'refund', 'over_refund', 'excess_refund', 'error']);

  function issuesForRef(ref) {
    if (!ref) return [];
    return (state.issues || []).filter(item => item && item.ref === ref);
  }

  function renderEntryDetail() {
    const entry = selectedEntryId ? state.entries.find(e => e.id === selectedEntryId) : null;
    if (!entry) {
      selectedEntryId = '';
      entryDetail.replaceChildren();
      entryDetail.hidden = true;
      return;
    }
    const head = makeEl(doc, 'div', 'rev-detail-head');
    const kindLine = makeEl(doc, 'div', 'rev-detail-kindline');
    const fold = makeEl(doc, 'button', 'rev-btn-small rev-detail-fold', '접기');
    fold.type = 'button';
    fold.setAttribute('aria-label', '고른 거래 접기');
    fold.addEventListener('click', event => {
      if (session.disposed) return;
      event?.preventDefault?.();
      if (entryTableCtx?.rows) selectEntry(selectedEntryId, entryTableCtx.rows);
      else {
        selectedEntryId = '';
        renderEntryDetail();
      }
    });
    kindLine.append(makeEl(doc, 'span', 'rev-detail-kind', entry.voided ? `${entry.type} 취소됨` : entry.type), fold);
    head.append(kindLine, makeEl(doc, 'strong', 'rev-detail-amt', formatDecimalMoney(entry.amount, entry.currency)));
    const dl = makeEl(doc, 'dl', 'rev-detail-list');
    const rows = [['거래일', entry.date], ['관리번호', entry.ref], ['거래번호', entry.id], ['담당 부서', entry.dept || '일반']];
    if (entry.type === '매출' && entry.due) rows.push(['입금기한', entry.due]);
    if (entry.type === '입금' && entry.fee && isPositiveAmountString(entry.fee)) {
      rows.push(['수수료', formatDecimalMoney(entry.fee, entry.currency)]);
    }
    for (const [k, v] of rows) {
      const line = makeEl(doc, 'div', 'rev-detail-row');
      line.append(makeEl(doc, 'dt', '', k), makeEl(doc, 'dd', '', v));
      dl.append(line);
    }
    const parts = [head, dl];
    const notes = issuesForRef(entry.ref);
    if (notes.length) {
      const list = makeEl(doc, 'ul', 'rev-detail-issues');
      for (const item of notes) {
        const li = makeEl(doc, 'li', '');
        li.append(
          makeEl(doc, 'i', ISSUE_RED_KINDS.has(item.kind) ? 'rev-dot is-red' : 'rev-dot is-amber'),
          makeEl(doc, 'span', '', formatIssueMoneyText(item.message) || ISSUE_KIND_KO[item.kind] || '내역을 확인해 주세요.')
        );
        list.append(li);
      }
      parts.push(list);
    }
    const sameRef = entry.ref ? state.entries.filter(e => e.ref === entry.ref && e.id !== entry.id) : [];
    if (sameRef.length) {
      const wrap = makeEl(doc, 'div', 'rev-detail-same');
      wrap.append(makeEl(doc, 'p', 'rev-detail-sub', `지금 보이는 목록의 같은 관리번호 ${sameRef.length}건`));
      const sameList = makeEl(doc, 'dl', 'rev-detail-list');
      for (const e of sameRef) {
        const line = makeEl(doc, 'div', 'rev-detail-row');
        line.append(
          makeEl(doc, 'dt', '', `${e.date} ${e.type}${e.voided ? ' 취소됨' : ''}`),
          makeEl(doc, 'dd', 'is-num', formatDecimalMoney(e.amount, e.currency))
        );
        sameList.append(line);
      }
      wrap.append(sameList);
      parts.push(wrap);
    }
    entryDetail.replaceChildren(...parts);
    entryDetail.hidden = false;
  }

  function selectEntry(id, rows) {
    selectedEntryId = selectedEntryId === id ? '' : id;
    for (const [rid, r] of rows.entries()) {
      const on = rid === selectedEntryId;
      r.tr.className = on ? 'is-selected' : '';
      r.openBtn?.setAttribute('aria-pressed', String(on));
    }
    renderEntryDetail();
  }

  function buildVoidConfirmRow(entry) {
    const confirmTr = makeEl(doc, 'tr', 'rev-void-confirm-row');
    confirmTr.setAttribute('data-confirm-for', entry.id);
    const confirmTd = makeEl(doc, 'td');
    confirmTd.setAttribute('colspan', '7');
    const confirmBox = makeEl(doc, 'div', 'rev-void-confirm-box');
    const confirmMsg = makeEl(
      doc,
      'span',
      '',
      `거래번호 ${entry.id} (${entry.type} ${formatDecimalMoney(entry.amount, entry.currency)}, 관리번호 ${entry.ref}) 행을 취소할까요? 취소 기록은 보존되며 이 거래번호는 다시 사용할 수 없습니다.`
    );
    const confirmActs = makeEl(doc, 'div', 'rev-void-confirm-acts');
    const confirmYes = makeEl(doc, 'button', 'rev-btn-small rev-btn-danger', '취소 확정');
    confirmYes.type = 'button';
    confirmYes.setAttribute('data-rev-act', 'confirm-void');
    confirmYes.setAttribute('data-entry-id', entry.id);
    if (session.busy) confirmYes.setAttribute('aria-disabled', 'true');
    confirmYes.addEventListener('click', event => {
      if (session.disposed || session.busy || isDisabled(confirmYes)) return;
      event?.preventDefault?.();
      void onConfirmVoid(entry.id);
    });

    const confirmNo = makeEl(doc, 'button', 'rev-btn-small', '유지');
    confirmNo.type = 'button';
    confirmNo.setAttribute('data-rev-act', 'cancel-void');
    confirmNo.setAttribute('data-entry-id', entry.id);
    if (session.busy) confirmNo.setAttribute('aria-disabled', 'true');
    confirmNo.addEventListener('click', event => {
      if (session.disposed || session.busy || isDisabled(confirmNo)) return;
      event?.preventDefault?.();
      toggleVoidConfirmRow('', { focusTarget: 'trigger', triggerEntryId: entry.id });
    });

    confirmActs.append(confirmYes, confirmNo);
    confirmBox.append(confirmMsg, confirmActs);
    confirmTd.append(confirmBox);
    confirmTr.append(confirmTd);
    return { confirmTr, confirmYes, confirmNo };
  }

  function toggleVoidConfirmRow(nextId, { focusTarget = '', triggerEntryId = '' } = {}) {
    const prevId = state.confirmVoidId;
    state.confirmVoidId = nextId;
    if (!entryTableCtx) {
      renderEntriesSection();
      if (focusTarget === 'confirm') {
        try { entryTableCtx?.confirmYes?.focus?.({ preventScroll: true }); } catch {}
      } else if (focusTarget === 'trigger') {
        const restoreId = triggerEntryId || prevId;
        try { entryTableCtx?.rows?.get(restoreId)?.voidBtn?.focus?.({ preventScroll: true }); } catch {}
      }
      return;
    }
    const { wrap, tbody, rows } = entryTableCtx;
    const savedScrollLeft = wrap.scrollLeft;

    if (prevId && rows.has(prevId)) {
      rows.get(prevId).voidBtn?.setAttribute('aria-expanded', 'false');
    }
    if (entryTableCtx.confirmTr) {
      const oldTr = entryTableCtx.confirmTr;
      if (typeof oldTr.remove === 'function') {
        oldTr.remove();
      } else if (typeof tbody.removeChild === 'function') {
        try { tbody.removeChild(oldTr); } catch {}
      } else {
        tbody.replaceChildren(...[...rows.values()].map(r => r.tr));
      }
      entryTableCtx.confirmTr = null;
      entryTableCtx.confirmYes = null;
      entryTableCtx.confirmNo = null;
    }

    if (nextId && rows.has(nextId)) {
      const targetRow = rows.get(nextId);
      if (!targetRow.entry.voided) {
        targetRow.voidBtn?.setAttribute('aria-expanded', 'true');
        const built = buildVoidConfirmRow(targetRow.entry);
        entryTableCtx.confirmTr = built.confirmTr;
        entryTableCtx.confirmYes = built.confirmYes;
        entryTableCtx.confirmNo = built.confirmNo;
        if (typeof targetRow.tr.after === 'function') {
          targetRow.tr.after(built.confirmTr);
        } else if (typeof tbody.insertBefore === 'function') {
          tbody.insertBefore(built.confirmTr, targetRow.tr.nextSibling || null);
        } else {
          const nextChildren = [];
          for (const r of rows.values()) {
            nextChildren.push(r.tr);
            if (r.entry.id === nextId) nextChildren.push(built.confirmTr);
          }
          tbody.replaceChildren(...nextChildren);
        }
        if (focusTarget === 'confirm') {
          try { built.confirmYes.focus?.({ preventScroll: true }); } catch {}
        }
      }
    } else if (focusTarget === 'trigger') {
      const restoreId = triggerEntryId || prevId;
      const restoreBtn = restoreId ? rows.get(restoreId)?.voidBtn : null;
      try { restoreBtn?.focus?.({ preventScroll: true }); } catch {}
    }

    if (typeof savedScrollLeft === 'number' && wrap.scrollLeft !== savedScrollLeft) {
      wrap.scrollLeft = savedScrollLeft;
    }
  }

  function renderEntriesSection() {
    const prevScrollLeft = entryTableCtx?.wrap ? entryTableCtx.wrap.scrollLeft : 0;
    let prevFocus = null;
    if (entryTableCtx && doc?.activeElement) {
      const active = doc.activeElement;
      if (active === entryTableCtx.confirmYes) {
        prevFocus = { kind: 'confirmYes', id: state.confirmVoidId };
      } else if (active === entryTableCtx.confirmNo) {
        prevFocus = { kind: 'confirmNo', id: state.confirmVoidId };
      } else {
        for (const [id, r] of entryTableCtx.rows.entries()) {
          if (r.voidBtn && active === r.voidBtn) {
            prevFocus = { kind: 'voidBtn', id };
            break;
          }
          if (r.openBtn && active === r.openBtn) {
            prevFocus = { kind: 'openBtn', id };
            break;
          }
        }
      }
    }

    const total = Math.max(0, state.totalEntries);
    if (!state.entries.length) {
      entryTableCtx = null;
      const empty = makeEl(doc, 'p', 'rev-empty-text', `${state.month}에 등록된 거래 내역이 없습니다.`);
      entriesBody.replaceChildren(empty);
      renderEntryDetail();
      pagerInfo.textContent = total > 0 ? `총 ${total}건 (현재 페이지 항목 없음)` : '총 0건';
      updatePagerButtons();
      return;
    }

    const start = state.offset + 1;
    const end = state.offset + state.entries.length;
    pagerInfo.textContent = `총 ${total}건 중 ${start}~${end}건 (최근순 50건씩 표시)`;
    updatePagerButtons();

    const wrap = makeEl(doc, 'div', 'rev-table-wrap');
    const table = makeEl(doc, 'table', 'rev-table');
    const thead = makeEl(doc, 'thead');
    const headTr = makeEl(doc, 'tr');
    const cols = [
      ['거래일', false],
      ['종류', false],
      ['관리번호 / 거래번호', false],
      ['담당 부서', false],
      ['금액', true],
      ['기한 / 수수료', false],
      ['관리', false],
    ];
    for (const [label, isNum] of cols) {
      const th = makeEl(doc, 'th', isNum ? 'is-num' : '', label);
      th.setAttribute('scope', 'col');
      headTr.append(th);
    }
    thead.append(headTr);

    const tbody = makeEl(doc, 'tbody');
    const rows = new Map();
    const ctx = {
      wrap,
      tbody,
      rows,
      confirmTr: null,
      confirmYes: null,
      confirmNo: null,
    };

    for (const entry of state.entries) {
      const tr = makeEl(doc, 'tr', entry.id === selectedEntryId ? 'is-selected' : '');
      tr.setAttribute('data-entry-id', entry.id);
      tr.addEventListener('click', event => {
        if (session.disposed) return;
        const t = event?.target;
        if (t && t !== tr && (t.tagName === 'BUTTON' || t.closest?.('button'))) return;
        selectEntry(entry.id, rows);
      });
      const refIssues = issuesForRef(entry.ref);
      const typeCell = makeEl(doc, 'td', 'rev-type-cell');
      if (refIssues.length) {
        const red = refIssues.some(item => ISSUE_RED_KINDS.has(item.kind));
        const dot = makeEl(doc, 'i', red ? 'rev-dot is-red' : 'rev-dot is-amber');
        dot.setAttribute('aria-hidden', 'true');
        typeCell.setAttribute('title', refIssues.map(item => ISSUE_KIND_KO[item.kind] || '확인 필요').join(', '));
        typeCell.append(dot);
      }
      typeCell.append(makeEl(doc, 'span', '', entry.type));

      const refCell = makeEl(doc, 'td');
      // 키보드로도 줄을 고를 수 있게 관리번호가 단추를 맡는다(줄 어디를 눌러도 같다)
      const openBtn = makeEl(doc, 'button', 'rev-entry-open', entry.ref || '번호 없음');
      openBtn.type = 'button';
      openBtn.setAttribute('data-rev-act', 'open-entry');
      openBtn.setAttribute('aria-pressed', String(entry.id === selectedEntryId));
      openBtn.setAttribute('aria-label', `${entry.ref || '번호 없음'} ${entry.type} 자세히`);
      openBtn.addEventListener('click', event => {
        if (session.disposed) return;
        event?.preventDefault?.();
        selectEntry(entry.id, rows);
      });
      refCell.append(openBtn);
      if (!AUTO_ID.test(entry.id)) refCell.append(makeEl(doc, 'small', 'rev-entry-sub', `거래번호 ${entry.id}`));

      const amtCell = makeEl(doc, 'td', 'is-num', formatDecimalMoney(entry.amount, entry.currency));

      const extraParts = [];
      if (entry.type === '매출' && entry.due) {
        extraParts.push(`입금기한 ${entry.due}`);
      }
      if (entry.type === '입금' && entry.fee && isPositiveAmountString(entry.fee)) {
        extraParts.push(`수수료 ${formatDecimalMoney(entry.fee, entry.currency)}`);
      }
      const extraCell = makeEl(doc, 'td', '', extraParts.join(' / ') || '-');

      const actCell = makeEl(doc, 'td');
      let voidBtn = null;
      if (entry.voided) {
        actCell.append(makeEl(doc, 'span', 'rev-entry-sub', '취소됨'));
      } else {
        const isConfirming = Boolean(state.confirmVoidId && state.confirmVoidId === entry.id);
        voidBtn = makeEl(doc, 'button', 'rev-btn-small rev-btn-danger', '행 취소');
        voidBtn.type = 'button';
        voidBtn.setAttribute('data-rev-act', 'ask-void');
        voidBtn.setAttribute('data-entry-id', entry.id);
        voidBtn.setAttribute('aria-label', `거래번호 ${entry.id} 행 취소`);
        voidBtn.setAttribute('aria-expanded', String(isConfirming));
        if (session.busy) voidBtn.setAttribute('aria-disabled', 'true');
        voidBtn.addEventListener('click', event => {
          if (session.disposed || session.busy || isDisabled(voidBtn)) return;
          event?.preventDefault?.();
          const opening = state.confirmVoidId !== entry.id;
          toggleVoidConfirmRow(opening ? entry.id : '', {
            focusTarget: opening ? 'confirm' : 'trigger',
            triggerEntryId: entry.id,
          });
        });
        actCell.append(voidBtn);
      }

      tr.append(
        makeEl(doc, 'td', 'is-num rev-date-cell', entry.date),
        typeCell,
        refCell,
        makeEl(doc, 'td', '', entry.dept || '일반'),
        amtCell,
        extraCell,
        actCell
      );
      tbody.append(tr);
      rows.set(entry.id, { entry, tr, voidBtn, openBtn });

      if (state.confirmVoidId && state.confirmVoidId === entry.id && !entry.voided) {
        const built = buildVoidConfirmRow(entry);
        ctx.confirmTr = built.confirmTr;
        ctx.confirmYes = built.confirmYes;
        ctx.confirmNo = built.confirmNo;
        tbody.append(built.confirmTr);
      }
    }

    table.append(thead, tbody);
    wrap.append(table);
    entryTableCtx = ctx;
    entriesBody.replaceChildren(wrap);
    renderEntryDetail();
    if (typeof prevScrollLeft === 'number' && prevScrollLeft > 0) {
      wrap.scrollLeft = prevScrollLeft;
    }
    if (prevFocus) {
      let nextFocusEl = null;
      if (prevFocus.kind === 'confirmYes' && prevFocus.id === state.confirmVoidId) {
        nextFocusEl = ctx.confirmYes;
      } else if (prevFocus.kind === 'confirmNo' && prevFocus.id === state.confirmVoidId) {
        nextFocusEl = ctx.confirmNo;
      } else if (prevFocus.kind === 'voidBtn') {
        nextFocusEl = rows.get(prevFocus.id)?.voidBtn || null;
      } else if (prevFocus.kind === 'openBtn') {
        nextFocusEl = rows.get(prevFocus.id)?.openBtn || null;
      }
      if (nextFocusEl) {
        try { nextFocusEl.focus?.({ preventScroll: true }); } catch {}
        if (typeof prevScrollLeft === 'number' && wrap.scrollLeft !== prevScrollLeft) {
          wrap.scrollLeft = prevScrollLeft;
        }
      }
    }
  }

  async function onConfirmVoid(entryId) {
    if (session.disposed || session.busy || !session.activeOwner || !entryId) return;
    state.statusText = `거래번호 ${entryId} 행을 취소하고 있습니다.`;
    renderBanners();
    const res = await invokeRevenue('void', { id: entryId });
    if (!res || res.ok !== true) return;

    state.confirmVoidId = '';
    applySnapshotPayload(res, { preserveScan: true });
    state.errorText = '';
    state.statusText = `거래번호 ${entryId} 행을 취소했습니다. 취소 기록은 보존되며 이 거래번호는 다시 사용할 수 없습니다.`;
    renderPanel();
    scheduleAutoRefresh();
  }

  function setBusy(next) {
    if (entryTableCtx) {
      for (const r of entryTableCtx.rows.values()) {
        if (!r.voidBtn) continue;
        if (next) r.voidBtn.setAttribute('aria-disabled', 'true');
        else r.voidBtn.removeAttribute('aria-disabled');
      }
      for (const btn of [entryTableCtx.confirmYes, entryTableCtx.confirmNo]) {
        if (!btn) continue;
        if (next) btn.setAttribute('aria-disabled', 'true');
        else btn.removeAttribute('aria-disabled');
      }
    }
  }

  function clear() {
    entriesBody.replaceChildren();
    selectedEntryId = '';
    entryDetail.replaceChildren();
    entryDetail.hidden = true;
  }

  return {
    entriesSection, entryDetail, prevPageBtn, nextPageBtn,
    renderEntriesSection, toggleVoidConfirmRow, setBusy, clear,
    resetTable() { entryTableCtx = null; },
    resetPager() { pagerInfo.textContent = ''; },
  };
}
