import { ensurePracticeStyle, el, NEON_COPY, nextDeskId, detachNode } from './common.mjs';
import { getApiRunner, isFatalDeskCode, paidReloadByApi, mapDeskError, callDesk } from './controls.mjs';

export function createEraseDesk({ doc, api, get, onErased } = {}) {
  if (!doc || !getApiRunner(api)) {
    return { mount() {}, sync() {}, reset() {}, dispose() {} };
  }

  const isEraseTicket = (v) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

  let root = null, chk1 = null, step1Btn = null, step2Wrap = null, chk2 = null, confirmBtn = null, cancelBtn = null, noteEl = null;
  let curStamp = '', curVer, host = null, epoch = 0, reqSeq = 0, busy = false, step2Open = false, eraseTicket = '';

  const readState = () => (typeof get === 'function' ? get() || {} : {});

  function setNote(tone, text) {
    if (!noteEl) return;
    noteEl.hidden = !text;
    noteEl.textContent = text || '';
    if (tone) noteEl.setAttribute('data-tone', tone);
    else noteEl.removeAttribute?.('data-tone');
  }

  function closeStep2() {
    step2Open = false;
    eraseTicket = '';
    if (chk2) chk2.checked = false;
    if (step2Wrap) step2Wrap.hidden = true;
  }

  function syncControls(st = readState()) {
    const dis = Boolean(!st.active || !st.stamp || !st.visible || st.locked || busy);
    const ready2 = step2Open && isEraseTicket(eraseTicket);
    if (chk1) chk1.disabled = dis;
    if (step1Btn) step1Btn.disabled = dis;
    if (chk2) chk2.disabled = dis || !ready2;
    if (confirmBtn) confirmBtn.disabled = dis || !ready2;
    if (cancelBtn) cancelBtn.disabled = !st.active || (!ready2 && !busy);
    if (step2Wrap) step2Wrap.hidden = !ready2;
  }

  function failErase(res, after) {
    closeStep2();
    if (!res?.ok && isFatalDeskCode(res?.code)) {
      reset();
      return;
    }
    if (res?.transient || res?.ok || res?.code === 'STALE' || res?.code === 'VERSION_CONFLICT') {
      paidReloadByApi.get(api)?.();
    }
    const base = mapDeskError(res?.code, 'erase');
    const guide = '처음부터 다시 확인한 뒤 진행해 주세요.';
    setNote('err', base ? (base.includes('처음부터') ? base : `${base} ${guide}`) : guide);
    syncControls(after);
  }

  function build() {
    ensurePracticeStyle(doc);
    const box = el(doc, 'details', 'sst-box sst-desk-fold');
    box.open = false;
    box.setAttribute('data-desk', 'erase-section');

    const sum = el(doc, 'summary');
    sum.appendChild(el(doc, 'span', '', NEON_COPY.taskBoard.buttons.resetAll));
    sum.appendChild(el(doc, 'span', 'sst-pill', '이중 확인'));
    box.appendChild(sum);

    const body = el(doc, 'div', 'sst-fold-body');
    body.appendChild(
      el(
        doc,
        'p',
        'sdz-note',
        '환불 이후에도 로그인한 본인이 이 기기에 저장한 모든 주문의 기억 기준, 할 일, 고객 코드별 거래, 변경 전 사본, 완료 집계와 월간 기록만 복구할 수 없게 삭제할 수 있습니다. 지우기 전에 필요한 거래는 먼저 백업해 두시기를 권장하며 사업 정보와 결제 원거래 기록은 바뀌지 않습니다.',
      ),
    );

    const c1Id = nextDeskId('ec1');
    const c1Row = el(doc, 'label', 'sst-check');
    c1Row.setAttribute('for', c1Id);
    chk1 = el(doc, 'input');
    chk1.type = 'checkbox';
    chk1.setAttribute('type', 'checkbox');
    chk1.id = c1Id;
    chk1.setAttribute('id', c1Id);
    chk1.setAttribute('data-desk', 'erase-check-1');
    c1Row.appendChild(chk1);
    c1Row.appendChild(el(doc, 'span', '', '이 기기에 저장된 본인 계정의 모든 주문 기준, 할 일, 고객 코드별 거래, 변경 전 사본, 완료 집계와 월간 기록을 복구할 수 없게 초기화하며 백업 권장 안내와 사업 정보 및 원거래가 유지됨을 확인했습니다.'));
    body.appendChild(c1Row);

    const row1 = el(doc, 'div', 'sdz-actions');
    step1Btn = el(doc, 'button', 'sdz-btn', NEON_COPY.taskBoard.buttons.resetAll);
    step1Btn.type = 'button';
    step1Btn.setAttribute('type', 'button');
    step1Btn.setAttribute('data-desk', 'erase-step1');
    row1.appendChild(step1Btn);
    body.appendChild(row1);

    step2Wrap = el(doc, 'div', 'sst-box');
    step2Wrap.hidden = true;
    step2Wrap.setAttribute('data-desk', 'erase-step2');

    const c2Id = nextDeskId('ec2');
    const c2Row = el(doc, 'label', 'sst-check');
    c2Row.setAttribute('for', c2Id);
    chk2 = el(doc, 'input');
    chk2.type = 'checkbox';
    chk2.setAttribute('type', 'checkbox');
    chk2.id = c2Id;
    chk2.setAttribute('id', c2Id);
    chk2.setAttribute('data-desk', 'erase-check-2');
    c2Row.appendChild(chk2);
    c2Row.appendChild(el(doc, 'span', '', '고객 코드별 거래, 변경 전 사본, 완료 집계를 포함해 삭제한 기기 보조 기록은 복구할 수 없고 되돌릴 수 없음을 두 번째로 확인했으며 지금 초기화를 실행합니다.'));
    step2Wrap.appendChild(c2Row);

    const row2 = el(doc, 'div', 'sdz-actions');
    confirmBtn = el(doc, 'button', 'sdz-btn sdz-main', '초기화 최종 실행');
    confirmBtn.type = 'button';
    confirmBtn.setAttribute('type', 'button');
    confirmBtn.setAttribute('data-desk', 'erase-confirm');

    cancelBtn = el(doc, 'button', 'sdz-btn', '취소');
    cancelBtn.type = 'button';
    cancelBtn.setAttribute('type', 'button');
    cancelBtn.setAttribute('data-desk', 'erase-cancel');

    row2.appendChild(confirmBtn);
    row2.appendChild(cancelBtn);
    step2Wrap.appendChild(row2);
    body.appendChild(step2Wrap);

    noteEl = el(doc, 'p', 'sdz-note sst-fb', '');
    noteEl.hidden = true;
    noteEl.setAttribute('role', 'status');
    noteEl.setAttribute('aria-live', 'polite');
    noteEl.setAttribute('data-desk', 'erase-status');
    body.appendChild(noteEl);

    box.appendChild(body);

    chk1.addEventListener('change', () => {
      if (!chk1.checked) {
        if (busy && !step2Open) {
          reqSeq += 1;
          busy = false;
        }
        closeStep2();
      }
      setNote('', '');
      syncControls();
    });

    step1Btn.addEventListener('click', async () => {
      const st = readState();
      if (busy || !st.active || !st.stamp || !st.visible || st.locked) return;
      if (!chk1.checked) {
        closeStep2();
        setNote('err', '먼저 첫 번째 확인 안내에 체크한 뒤 눌러 주세요.');
        syncControls(st);
        return;
      }
      closeStep2();
      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const reqStamp = st.stamp;
      const reqVer = st.version;
      busy = true;
      setNote('', '초기화 대상을 확인하고 있습니다.');
      syncControls(st);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'planErase' },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.stamp || after.stamp !== reqStamp) {
        reset();
        return;
      }
      if (!after.active || !after.visible || after.version !== reqVer) {
        closeStep2();
        sync();
        return;
      }
      if (after.locked || !chk1 || !chk1.checked) {
        closeStep2();
        if (!after.locked) setNote('err', '먼저 첫 번째 확인 안내에 체크한 뒤 눌러 주세요.');
        else setNote('', '');
        syncControls(after);
        return;
      }
      const ticket = res?.desk?.ticket;
      if (!res?.ok || !isEraseTicket(ticket)) {
        failErase(res, after);
        return;
      }
      eraseTicket = ticket;
      step2Open = true;
      if (chk2) chk2.checked = false;
      setNote('', '아래 두 번째 최종 확인에 체크한 뒤 초기화 최종 실행을 눌러 주세요.');
      syncControls(after);
    });

    cancelBtn.addEventListener('click', () => {
      if (busy) {
        reqSeq += 1;
        busy = false;
        closeStep2();
        if (chk1) chk1.checked = false;
        setNote('', '초기화 대기를 취소했습니다. 실제 반영 여부는 상태 다시 조회로 확인해 주세요.');
        syncControls();
        return;
      }
      closeStep2();
      setNote('', '기기 기록 초기화를 취소했습니다.');
      syncControls();
    });

    confirmBtn.addEventListener('click', async () => {
      const st = readState();
      if (busy || !step2Open || !st.active || !st.stamp || !st.visible || st.locked) return;
      if (!isEraseTicket(eraseTicket)) {
        closeStep2();
        setNote('err', '초기화 확인 정보가 없습니다. 처음부터 다시 확인한 뒤 진행해 주세요.');
        syncControls(st);
        return;
      }
      if (!chk1.checked || !chk2.checked) {
        if (!chk1.checked) closeStep2();
        setNote('err', '두 가지 확인 항목에 모두 체크한 뒤 초기화 최종 실행을 눌러 주세요.');
        syncControls(st);
        return;
      }
      const ticket = eraseTicket;
      const myEpoch = epoch;
      const mySeq = ++reqSeq;
      const reqStamp = st.stamp;
      const reqVer = st.version;
      busy = true;
      setNote('', '이 기기의 보조 기록을 초기화하고 있습니다.');
      syncControls(st);

      const res = await callDesk(api, {
        stamp: reqStamp,
        version: reqVer,
        cmd: { op: 'erase', confirm: true, scope: 'allCases', ticket },
      });

      if (myEpoch !== epoch || mySeq !== reqSeq) return;
      busy = false;
      const after = readState();
      if (!after.stamp || after.stamp !== reqStamp) {
        reset();
        return;
      }
      if (!after.active || !after.visible || after.version !== reqVer) {
        closeStep2();
        sync();
        return;
      }
      if (!res?.ok || res.desk?.erased !== true) {
        failErase(res, after);
        return;
      }
      if (chk1) chk1.checked = false;
      closeStep2();
      setNote('ok', '이 기기에 저장된 모든 주문의 기억 기준, 할 일, 고객 코드별 거래, 변경 전 사본, 완료 집계와 월간 기록을 삭제하고 화면을 갱신했습니다.');
      onErased?.();
      syncControls(after);
    });

    root = box;
  }

  function reset() {
    epoch += 1;
    reqSeq += 1;
    busy = false;
    step2Open = false;
    eraseTicket = '';
    curStamp = '';
    curVer = undefined;
    detachNode(root);
    root = null;
    chk1 = null;
    step1Btn = null;
    step2Wrap = null;
    chk2 = null;
    confirmBtn = null;
    cancelBtn = null;
    noteEl = null;
  }

  function mount(container) {
    if (!container) {
      host = null;
      reset();
      return;
    }
    host = container;
    const st = readState();
    if (!st.active || !st.stamp || !st.visible) {
      reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      reset();
      curStamp = st.stamp;
      curVer = st.version;
      build();
    }
    if (!root || curStamp !== st.stamp) {
      reset();
      curStamp = st.stamp;
      build();
    }
    syncControls(st);
    detachNode(root);
    container.appendChild(root);
  }

  function sync() {
    const st = readState();
    if (!st.active || !st.stamp || !st.visible) {
      if (root || curStamp) reset();
      return;
    }
    if (!root || curStamp !== st.stamp || curVer !== st.version) {
      if (host) mount(host);
      else if (root || curStamp) reset();
      return;
    }
    syncControls(st);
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
