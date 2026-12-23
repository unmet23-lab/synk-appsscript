import {
  el, NEON_COPY, nextDeskId, getTodayKst, TASK_KINDS, addOneYearIso, isValidIsoDate, cleanServerLine,
  clearNode, TONE_OPTIONS, fmtWon, MISSING, TASK_STAGE_ORDER, TASK_STAGE_LABELS, TASK_KIND_LABELS,
  parseMinutePair, setInvalid,
} from './common.mjs';
import { makeTextInput, makeSelect, mapDeskError } from './controls.mjs';

export function buildTaskBoard({
  desk, panel, view, order, loadList, mutateDesk, dropStaleQuote, syncPaidGuideNotes,
}) {
  const { doc, syncAllControls } = view;
  const { box, isPaidLive, ratesSigOf } = order;

  const memBox = el(doc, 'div', 'sst-box');
  memBox.setAttribute('data-desk', 'memory-panel');
  memBox.appendChild(el(doc, 'strong', '', '현재 사업 기준 기억'));
  memBox.appendChild(el(doc, 'p', 'sdz-note', NEON_COPY.businessMemory.guide));

  const memConflictEl = el(doc, 'p', 'sdz-note sst-fb', '');
  memConflictEl.hidden = true;
  memConflictEl.setAttribute('data-tone', 'err');
  memConflictEl.setAttribute('data-desk', 'memory-conflict');
  memBox.appendChild(memConflictEl);

  const memStateEl = el(doc, 'p', 'sdz-note sst-fb', '기억된 사업 기준을 확인하고 있습니다.');
  memStateEl.setAttribute('data-desk', 'memory-state');
  memBox.appendChild(memStateEl);

  const memConsentId = nextDeskId('mc');
  const memConsentRow = el(doc, 'label', 'sst-check');
  memConsentRow.setAttribute('for', memConsentId);
  const memConsentChk = el(doc, 'input');
  memConsentChk.type = 'checkbox';
  memConsentChk.setAttribute('type', 'checkbox');
  memConsentChk.id = memConsentId;
  memConsentChk.setAttribute('id', memConsentId);
  memConsentChk.setAttribute('data-desk', 'memory-consent');
  memConsentRow.appendChild(memConsentChk);
  memConsentRow.appendChild(el(doc, 'span', '', '현재 사업과 주문의 기준 상품에 단가, 단위, 말투, 진행 조건을 이 기기에 저장하는 데 동의합니다.'));
  memBox.appendChild(memConsentRow);

  const memActRow = el(doc, 'div', 'sdz-actions');
  const learnBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.businessMemory.buttons.remember);
  learnBtn.type = 'button';
  learnBtn.setAttribute('type', 'button');
  learnBtn.setAttribute('data-desk', 'memory-learn');

  const forgetBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.businessMemory.buttons.forget);
  forgetBtn.type = 'button';
  forgetBtn.setAttribute('type', 'button');
  forgetBtn.setAttribute('data-desk', 'memory-forget');

  desk.boardCancelBtn = el(doc, 'button', 'sdz-btn', '작업 취소');
  desk.boardCancelBtn.type = 'button';
  desk.boardCancelBtn.setAttribute('type', 'button');
  desk.boardCancelBtn.setAttribute('data-desk', 'desk-cancel');
  desk.boardCancelBtn.hidden = true;

  memActRow.appendChild(learnBtn);
  memActRow.appendChild(forgetBtn);
  memActRow.appendChild(desk.boardCancelBtn);
  memBox.appendChild(memActRow);

  const boardStatusEl = el(doc, 'p', 'sdz-note sst-fb', '');
  boardStatusEl.hidden = true;
  boardStatusEl.setAttribute('role', 'status');
  boardStatusEl.setAttribute('aria-live', 'polite');
  boardStatusEl.setAttribute('data-desk', 'board-status');
  memBox.appendChild(boardStatusEl);
  box.appendChild(memBox);

  const taskSec = el(doc, 'details', 'sst-box sst-desk-fold');
  taskSec.open = true;
  taskSec.setAttribute?.('open', '');
  taskSec.setAttribute('data-desk', 'task-section');
  const taskSum = el(doc, 'summary');
  taskSum.appendChild(el(doc, 'span', '', '미처리 문의와 일정 관리'));
  const taskBadge = el(doc, 'span', 'sst-pill', '조회 대기');
  taskBadge.setAttribute('data-desk', 'task-badge');
  taskSum.appendChild(taskBadge);
  taskSec.appendChild(taskSum);

  const taskBody = el(doc, 'div', 'sst-fold-body');
  taskBody.appendChild(el(doc, 'p', 'sdz-note', `${NEON_COPY.taskBoard.guide} ${NEON_COPY.taskBoard.completeNotice}`));
  const taskSummaryEl = el(doc, 'p', 'sdz-note sst-fb', '할 일 목록을 확인하고 있습니다.');
  taskSummaryEl.setAttribute('data-desk', 'task-summary');
  taskBody.appendChild(taskSummaryEl);

  const initToday = getTodayKst();
  const taskGrid = el(doc, 'div', 'sst-grid');
  const fTaskTitle = makeTextInput(doc, {
    label: '작업 제목',
    help: '64자 이내 직접 지정, 문의 원문 금지',
    maxLen: 64,
    numeric: false,
    deskId: 'task-title',
    initVal: '',
  });
  const fTaskKind = makeSelect(doc, {
    label: '업무 분류',
    deskId: 'task-kind',
    options: TASK_KINDS,
    initVal: 'inquiry',
  });
  const fTaskDue = makeTextInput(doc, {
    label: '확인 기한',
    help: '오늘부터 1년 이내',
    maxLen: 10,
    numeric: false,
    deskId: 'task-due',
    initVal: initToday,
    inputType: 'date',
  });
  fTaskDue.inp.min = initToday;
  fTaskDue.inp.max = addOneYearIso(initToday);
  fTaskDue.inp.setAttribute?.('min', initToday);
  fTaskDue.inp.setAttribute?.('max', addOneYearIso(initToday));

  taskGrid.appendChild(fTaskTitle.wrap);
  taskGrid.appendChild(fTaskKind.wrap);
  taskGrid.appendChild(fTaskDue.wrap);
  taskBody.appendChild(taskGrid);

  const taskAddRow = el(doc, 'div', 'sdz-actions');
  const taskAddBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.taskBoard.buttons.addTask);
  taskAddBtn.type = 'button';
  taskAddBtn.setAttribute('type', 'button');
  taskAddBtn.setAttribute('data-desk', 'task-add');
  taskAddRow.appendChild(taskAddBtn);
  taskBody.appendChild(taskAddRow);

  const taskFeedbackEl = el(doc, 'p', 'sdz-note sst-fb', '');
  taskFeedbackEl.hidden = true;
  taskFeedbackEl.setAttribute('role', 'status');
  taskFeedbackEl.setAttribute('aria-live', 'polite');
  taskFeedbackEl.setAttribute('data-desk', 'task-feedback');
  taskBody.appendChild(taskFeedbackEl);

  const taskListEl = el(doc, 'div', 'sst-task-list');
  taskListEl.setAttribute('data-desk', 'task-list');
  taskBody.appendChild(taskListEl);
  taskSec.appendChild(taskBody);

  const reportSec = el(doc, 'details', 'sst-box sst-desk-fold');
  reportSec.open = false;
  reportSec.setAttribute('data-desk', 'report-section');
  const reportSum = el(doc, 'summary');
  reportSum.appendChild(el(doc, 'span', '', NEON_COPY.monthlyReport.buttons.viewReport));
  const reportBadge = el(doc, 'span', 'sst-pill', '집계 대기');
  reportBadge.setAttribute('data-desk', 'report-badge');
  reportSum.appendChild(reportBadge);
  reportSec.appendChild(reportSum);

  const reportBody = el(doc, 'div', 'sst-fold-body');
  reportBody.appendChild(el(doc, 'p', 'sdz-note', `${NEON_COPY.monthlyReport.guide} ${NEON_COPY.monthlyReport.sampleNotice}`));
  const reportDetailEl = el(doc, 'div', 'sst-act');
  reportDetailEl.setAttribute('data-desk', 'report-detail');
  reportBody.appendChild(reportDetailEl);
  reportSec.appendChild(reportBody);

  const checkSec = el(doc, 'details', 'sst-box sst-desk-fold');
  checkSec.open = false;
  checkSec.setAttribute('data-desk', 'check-section');
  const checkSum = el(doc, 'summary');
  checkSum.appendChild(el(doc, 'span', '', '필수 항목과 상태 점검'));
  checkSum.appendChild(el(doc, 'span', 'sst-pill', '읽기 전용'));
  checkSec.appendChild(checkSum);

  const checkBody = el(doc, 'div', 'sst-fold-body');
  checkBody.appendChild(el(doc, 'p', 'sdz-note', `${NEON_COPY.selfCheck.guide} ${NEON_COPY.selfCheck.monitorNotice}`));
  const checkActRow = el(doc, 'div', 'sdz-actions');
  const runCheckBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.selfCheck.buttons.runCheck);
  runCheckBtn.type = 'button';
  runCheckBtn.setAttribute('type', 'button');
  runCheckBtn.setAttribute('data-desk', 'self-check-run');

  const reloadDeskBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.selfCheck.buttons.recheck);
  reloadDeskBtn.type = 'button';
  reloadDeskBtn.setAttribute('type', 'button');
  reloadDeskBtn.setAttribute('data-desk', 'desk-reload');

  checkActRow.appendChild(runCheckBtn);
  checkActRow.appendChild(reloadDeskBtn);
  checkBody.appendChild(checkActRow);

  const checkResultEl = el(doc, 'div', 'sst-act');
  checkResultEl.setAttribute('data-desk', 'self-check-result');
  checkResultEl.setAttribute('role', 'status');
  checkResultEl.setAttribute('aria-live', 'polite');
  checkBody.appendChild(checkResultEl);
  checkSec.appendChild(checkBody);

  const foldGroup = [taskSec, reportSec, checkSec];
  foldGroup.forEach((sec) => {
    sec.addEventListener?.('toggle', () => {
      if (!sec.open) return;
      foldGroup.forEach((other) => {
        if (other !== sec && other.open) other.open = false;
      });
    });
    box.appendChild(sec);
  });

  const setBoardStatus = (tone, text) => {
    boardStatusEl.hidden = !text;
    boardStatusEl.textContent = text || '';
    if (tone) boardStatusEl.setAttribute('data-tone', tone);
    else boardStatusEl.removeAttribute?.('data-tone');
  };

  const setTaskFeedback = (tone, text) => {
    taskFeedbackEl.hidden = !text;
    taskFeedbackEl.textContent = text || '';
    if (tone) taskFeedbackEl.setAttribute('data-tone', tone);
    else taskFeedbackEl.removeAttribute?.('data-tone');
  };

  let dynamicTaskControls = [];
  const rebuildBoardControls = () => {
    desk.boardControls = [
      memConsentChk,
      learnBtn,
      forgetBtn,
      fTaskTitle.inp,
      fTaskKind.sel,
      fTaskDue.inp,
      taskAddBtn,
      runCheckBtn,
      reloadDeskBtn,
      ...dynamicTaskControls,
    ];
    syncAllControls();
  };

  const VALID_TASK_KINDS = new Set(['quote', 'inquiry', 'delivery']);
  const VALID_TASK_STAGES = new Set(['today', 'later', 'overdue', 'soon']);
  const isValidDeskRecord = (rec) => {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
    if (typeof rec.rev !== 'string' || (rec.rev !== '0' && !/^[0-9a-f]{32}$/i.test(rec.rev))) return false;
    if (typeof rec.today !== 'string' || !isValidIsoDate(rec.today)) return false;
    if (!Array.isArray(rec.tasks)) return false;
    for (const t of rec.tasks) {
      if (!t || typeof t !== 'object' || Array.isArray(t)) return false;
      if (typeof t.id !== 'string' || !t.id.trim()) return false;
      if (typeof t.title !== 'string' || !cleanServerLine(t.title, 64)) return false;
      if (typeof t.due !== 'string' || !isValidIsoDate(t.due)) return false;
      if (!VALID_TASK_KINDS.has(t.kind) || !VALID_TASK_STAGES.has(t.stage)) return false;
    }
    if (typeof rec.changed !== 'boolean') return false;
    if (rec.preference !== null && (typeof rec.preference !== 'object' || Array.isArray(rec.preference))) return false;
    if (typeof rec.month !== 'string' || !/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(rec.month)) return false;
    if (!Number.isInteger(rec.completed) || rec.completed < 0) return false;
    if (!Number.isInteger(rec.samples) || rec.samples < 0) return false;
    if (typeof rec.savedMinutes !== 'number' || !Number.isFinite(rec.savedMinutes)) return false;
    return true;
  };
  const taskTimeCache = new Map();

  const renderDeskRecordView = () => {
    dynamicTaskControls = [];
    for (const entry of taskTimeCache.values()) {
      entry.timeBox.parentNode?.removeChild?.(entry.timeBox);
    }
    clearNode(taskListEl);
    clearNode(reportDetailEl);

    if (!panel.listLoaded || !isValidDeskRecord(panel.deskRecord)) {
      if (panel.listLoaded || panel.deskRecord) {
        panel.listLoaded = false;
        panel.deskRecord = null;
        if (!panel.listLoadError) panel.listLoadError = mapDeskError('', 'list');
      }
      const msg = panel.listLoadError || '기기 기록을 아직 불러오지 못했습니다. 상태 다시 조회를 눌러 확인해 주세요.';
      memStateEl.textContent = msg;
      taskBadge.textContent = panel.listLoadError ? '조회 실패' : '조회 대기';
      taskSummaryEl.textContent = msg;
      if (!panel.listLoaded && panel.listLoadError) {
        const retryRow = el(doc, 'div', 'sdz-actions');
        const retryBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.selfCheck.buttons.recheck);
        retryBtn.type = 'button';
        retryBtn.setAttribute('type', 'button');
        retryBtn.setAttribute('data-desk', 'task-retry-load');
        retryBtn.addEventListener('click', () => {
          loadList(false, false);
        });
        dynamicTaskControls.push(retryBtn);
        retryRow.appendChild(retryBtn);
        taskListEl.appendChild(retryRow);
      }
      reportBadge.textContent = panel.listLoadError ? '조회 실패' : '집계 대기';
      reportDetailEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', msg));
      rebuildBoardControls();
      if (isPaidLive()) desk.journeyCtl?.update?.();
      return;
    }

    const rec = panel.deskRecord;
    memConflictEl.hidden = !rec.changed;
    memConflictEl.textContent = rec.changed ? NEON_COPY.businessMemory.conflictNotice : '';

    if (rec.preference && typeof rec.preference === 'object') {
      const pf = rec.preference;
      const toneTxt = (TONE_OPTIONS.find((t) => t[0] === pf.tone) || ['', '기본 말투'])[1];
      const pTxt = typeof pf.price === 'number' ? `${fmtWon(pf.price)}원` : MISSING;
      const uTxt = cleanServerLine(pf.unit, 16) || MISSING;
      const tmTxt = cleanServerLine(pf.terms, 80);
      memStateEl.textContent = rec.changed
        ? `이전 기준(단가 ${pTxt}, 단위 ${uTxt})은 사업 정보 변경으로 자동 적용이 중지되었습니다.`
        : `기억된 기준은 단가 ${pTxt}, 단위 ${uTxt}, ${toneTxt}${tmTxt ? `, 조건 「${tmTxt}」` : ''}입니다.`;
    } else if (rec.changed) {
      memStateEl.textContent = '이전 사업 기준이 기기에 남아 있으나 사업 정보 변경으로 자동 적용이 중지되었습니다. 동의 후 이 사업 기준 기억하기를 누르면 새 기준으로 저장됩니다.';
    } else {
      memStateEl.textContent = '현재 기억된 사업 기준이 없습니다. 동의 후 이 사업 기준 기억하기를 누르면 다음 방문 때 자동 반영됩니다.';
    }

    if (isValidIsoDate(rec.today)) {
      const maxDue = addOneYearIso(rec.today);
      fTaskDue.inp.min = rec.today;
      fTaskDue.inp.max = maxDue;
      fTaskDue.inp.setAttribute?.('min', rec.today);
      fTaskDue.inp.setAttribute?.('max', maxDue);
      if (!fTaskDue.inp.value || fTaskDue.inp.value < rec.today) {
        fTaskDue.inp.value = rec.today;
      }
    }

    const activeTaskIds = new Set(rec.tasks.map((t) => t.id));
    for (const cachedId of taskTimeCache.keys()) {
      if (!activeTaskIds.has(cachedId)) taskTimeCache.delete(cachedId);
    }
    const mountedTimeIds = new Set();
    const sortedTasks = [...rec.tasks].sort((a, b) => {
      const sa = TASK_STAGE_ORDER[a?.stage] ?? 9;
      const sb = TASK_STAGE_ORDER[b?.stage] ?? 9;
      if (sa !== sb) return sa - sb;
      const da = String(a?.due || '');
      const db = String(b?.due || '');
      return da < db ? -1 : da > db ? 1 : 0;
    });

    let overdueCnt = 0;
    let todayCnt = 0;
    let soonCnt = 0;
    sortedTasks.forEach((t) => {
      if (t?.stage === 'overdue') overdueCnt += 1;
      else if (t?.stage === 'today') todayCnt += 1;
      else if (t?.stage === 'soon') soonCnt += 1;
    });

    taskBadge.textContent = `오늘 ${todayCnt}건, 지남 ${overdueCnt}건`;
    taskSummaryEl.textContent = `오늘 남은 일 ${todayCnt}건, 기한 지난 일 ${overdueCnt}건, 임박 일정 ${soonCnt}건, 전체 남은 일 ${sortedTasks.length}건입니다. 회신이나 계약 완료 여부는 단정하지 않고 직접 확인 후 종료합니다.`;

    if (!sortedTasks.length) {
      taskListEl.appendChild(el(doc, 'p', 'sdz-note sst-fb', '현재 등록된 미처리 할 일이 없습니다. 필요한 문의 후속이나 납기 일정을 등록해 두세요.'));
    } else {
      sortedTasks.forEach((item) => {
        const taskId = typeof item?.id === 'string' ? item.id : '';
        if (!taskId) return;
        const card = el(doc, 'div', 'sst-task-card');
        card.setAttribute('data-desk', 'task-item');

        const meta = el(doc, 'div', 'sst-meta-row');
        const stageKey = TASK_STAGE_LABELS[item.stage] ? item.stage : 'later';
        const stagePill = el(doc, 'span', 'sst-pill', TASK_STAGE_LABELS[stageKey]);
        stagePill.setAttribute('data-stage', stageKey);
        meta.appendChild(stagePill);
        meta.appendChild(el(doc, 'span', 'sst-pill', TASK_KIND_LABELS[item.kind] || '업무 확인'));
        meta.appendChild(el(doc, 'span', '', `확인 기한 ${cleanServerLine(item.due, 16) || MISSING}`));
        card.appendChild(meta);

        card.appendChild(el(doc, 'strong', '', cleanServerLine(item.title, 64) || MISSING));

        let timeFields = !mountedTimeIds.has(taskId) ? taskTimeCache.get(taskId) : null;
        if (!timeFields) {
          const nextBox = el(doc, 'div', 'sst-grid');
          nextBox.hidden = true;
          nextBox.setAttribute('data-desk', 'task-time-fields');
          const nextBefore = makeTextInput(doc, {
            label: '이전 소요 시간(분)',
            help: '0부터 1440까지 정수, 비우면 추정 안 함',
            maxLen: 4,
            numeric: true,
            deskId: 'task-before',
            initVal: '',
          });
          const nextAfter = makeTextInput(doc, {
            label: '이번 소요 시간(분)',
            help: '0부터 1440까지 정수, 비우면 추정 안 함',
            maxLen: 4,
            numeric: true,
            deskId: 'task-after',
            initVal: '',
          });
          nextBox.appendChild(nextBefore.wrap);
          nextBox.appendChild(nextAfter.wrap);
          timeFields = { timeBox: nextBox, fBefore: nextBefore, fAfter: nextAfter };
          if (!mountedTimeIds.has(taskId)) taskTimeCache.set(taskId, timeFields);
        }
        mountedTimeIds.add(taskId);
        const { timeBox, fBefore, fAfter } = timeFields;
        card.appendChild(timeBox);

        const btnRow = el(doc, 'div', 'sdz-actions');
        const timeBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.monthlyReport.buttons.recordTime);
        timeBtn.type = 'button';
        timeBtn.setAttribute('type', 'button');
        timeBtn.setAttribute('data-desk', 'task-time-toggle');

        const doneBtn = el(doc, 'button', 'sdz-btn sdz-main', NEON_COPY.taskBoard.buttons.markDone);
        doneBtn.type = 'button';
        doneBtn.setAttribute('type', 'button');
        doneBtn.setAttribute('data-desk', 'task-finish');

        const delBtn = el(doc, 'button', 'sdz-btn', NEON_COPY.taskBoard.buttons.deleteTask);
        delBtn.type = 'button';
        delBtn.setAttribute('type', 'button');
        delBtn.setAttribute('data-desk', 'task-remove');

        btnRow.appendChild(doneBtn);
        btnRow.appendChild(timeBtn);
        btnRow.appendChild(delBtn);
        card.appendChild(btnRow);

        timeBtn.addEventListener('click', () => {
          timeBox.hidden = !timeBox.hidden;
          if (!timeBox.hidden) {
            try {
              fBefore.inp.focus?.();
            } catch {}
          }
        });

        doneBtn.addEventListener('click', () => {
          const pair = parseMinutePair(fBefore.inp.value, fAfter.inp.value);
          setInvalid(fBefore.inp, !pair.ok);
          setInvalid(fAfter.inp, !pair.ok);
          if (!pair.ok) {
            timeBox.hidden = false;
            setTaskFeedback('err', pair.msg);
            return;
          }
          mutateDesk('finish', {
            op: 'finish',
            id: taskId,
            before: pair.before,
            after: pair.after,
          });
        });

        delBtn.addEventListener('click', () => {
          mutateDesk('remove', {
            op: 'remove',
            id: taskId,
          });
        });

        dynamicTaskControls.push(fBefore.inp, fAfter.inp, timeBtn, doneBtn, delBtn);
        taskListEl.appendChild(card);
      });
    }

    const monthStr = cleanServerLine(rec.month, 16);
    const compCnt = rec.completed;
    const sampCnt = rec.samples;
    const savedMin = rec.savedMinutes;

    reportBadge.textContent = `${monthStr} 완료 ${compCnt}건`;
    reportDetailEl.appendChild(el(doc, 'strong', '', `집계 기간 ${monthStr}, 완료 작업 ${compCnt}건, 시간 기록 표본 ${sampCnt}건`));
    if (sampCnt <= 0) {
      reportDetailEl.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          '전후 소요 시간을 직접 기록한 표본이 0건이므로 절약 시간을 추정하지 않습니다. 할 일 완료 시 이전 소요 분과 이번 소요 분을 함께 입력하면 집계됩니다.',
        ),
      );
    } else if (savedMin < 0) {
      reportDetailEl.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          `기록된 ${sampCnt}건 표본 합산 소요 시간 차이는 ${savedMin}분입니다. 이전보다 ${Math.abs(savedMin)}분 더 소요된 음수 결과도 그대로 표시합니다.`,
        ),
      );
    } else {
      reportDetailEl.appendChild(
        el(
          doc,
          'p',
          'sdz-note',
          `기록된 ${sampCnt}건 표본 합산 절약 시간은 ${savedMin}분입니다.`,
        ),
      );
    }

    // 초안을 만들 때의 가격표와 다를 때만 위쪽 초안을 숨긴다. 장부 판(rev)은 거래 저장, 할 일, 기준 기억처럼 가격표와 상관없는 쓰기에도 바뀐다(12-17 재개 화면 검수 Fable F1)
    if (panel.deskRecord && isValidDeskRecord(panel.deskRecord)) dropStaleQuote(ratesSigOf(panel.deskRecord));
    rebuildBoardControls();
    syncPaidGuideNotes();
    if (isPaidLive()) desk.journeyCtl?.update?.();
  };

  return {
    memConsentChk, learnBtn, forgetBtn, fTaskTitle, fTaskKind, fTaskDue, taskAddBtn, runCheckBtn,
    reloadDeskBtn, checkResultEl, setBoardStatus, setTaskFeedback, isValidDeskRecord,
    renderDeskRecordView,
  };
}
