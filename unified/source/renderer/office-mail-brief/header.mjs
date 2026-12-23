import { PRESET_QUERIES, PROVIDER_LABELS, BRIEF_ONLY_ERRORS, describeError } from './format.mjs';

export function buildBriefHeader(K, view) {
  const { el, btn, sc, brief, rep, only, busy, providers, activeConnected, needsReconnect } = view;
  /* 펼친 상태: 상단 제목과 정기 보고 전환 줄, 조회 입력, 보고 본문 */
  const sec = el('section', 'ar-brief ar-brief-open');
  sec.setAttribute('aria-label', '메일 비서');

  const head = el('div', 'ar-brief-head');
  const titleBox = el('div', 'ar-brief-titlebox');
  const titleEl = el('h2', 'ar-brief-title', '메일 비서');
  titleEl.tabIndex = -1;
  titleEl.dataset.fxHead = '';
  titleBox.append(
    titleEl,
    el('span', (activeConnected ? 'ar-sendon' : 'ar-sendoff') + ' ar-brief-conn', activeConnected ? '메일함 연결됨' : needsReconnect ? '다시 연결 필요' : '메일함 미연결')
  );

  const headActs = el('div', 'ar-brief-headacts');
  const schedBtn = btn(
    brief.on ? '정기 보고 끄기' : '정기 보고 켜기',
    'ar-brief-schedule',
    '',
    'oss-ghost ar-brief-sched',
    busy || (only && !brief.on && !activeConnected)
  );
  schedBtn.setAttribute('aria-pressed', String(!!brief.on));

  const clearBtn = btn('기록 지우기', 'ar-brief-clear', 'ask', 'oss-ghost', busy);
  if (sc.briefClear) clearBtn.setAttribute('aria-expanded', 'true');

  headActs.append(schedBtn, clearBtn);
  if (!only) {
    const closeBtn = btn('기존 답장으로 전환', 'ar-brief-toggle', '', 'oss-ghost');
    closeBtn.setAttribute('aria-expanded', 'true');
    headActs.append(closeBtn);
  }
  head.append(titleBox, headActs);
  sec.append(head);

  /* 설치판 전용 상단 메일 계정별 연결 · 다시 연결 · 연결 해제 */
  if (only && providers.length) {
    const acctBox = el('div', 'ar-brief-clearbox ar-brief-accounts');
    acctBox.setAttribute('role', 'region');
    acctBox.setAttribute('aria-label', '메일 계정 연결');
    acctBox.style.display = 'grid';
    acctBox.style.gap = '8px';
    for (const p of providers) {
      const pLabel = PROVIDER_LABELS[p.id] || p.id;
      const hasConn = Boolean(p.connected || p.reconnect || p.address);
      const isReconn = p.reconnect === true;
      const isActive = p.connected === true && !isReconn;
      const acctRow = el('div', 'ar-brief-bar ar-brief-acct');
      acctRow.dataset.provider = p.id;
      acctRow.style.flexWrap = 'wrap';
      const info = el('div', 'ar-brief-barinfo');
      info.style.minWidth = '0';
      info.style.flex = '1 1 200px';
      info.append(
        el('strong', 'ar-brief-kicker', pLabel),
        el('span', (isActive ? 'ar-sendon' : 'ar-sendoff') + ' ar-brief-conn', isActive ? '연결됨' : isReconn ? '다시 연결 필요' : '미연결')
      );
      if (p.address) {
        const addrEl = el('span', 'ar-brief-bartext ar-brief-addr', p.address);
        addrEl.style.overflowWrap = 'anywhere';
        addrEl.style.wordBreak = 'break-all';
        addrEl.style.minWidth = '0';
        info.append(addrEl);
      }
      const acctActs = el('div', 'ar-brief-headacts');
      if (!p.configured) {
        acctActs.append(btn('설정 필요', 'ar-brief-connect', p.id, 'oss-ghost', true));
      } else if (hasConn) {
        acctActs.append(btn('다시 연결', 'ar-brief-connect', p.id, isReconn ? 'oss-ghost ar-brief-accent' : 'oss-ghost', busy));
      } else {
        acctActs.append(btn('연결', 'ar-brief-connect', p.id, 'oss-ghost ar-brief-accent', busy));
      }
      if (hasConn) {
        const discBtn = btn('연결 해제', 'ar-brief-disconnect', 'ask:' + p.id, 'oss-ghost', busy);
        discBtn.setAttribute('aria-expanded', String(sc.briefDisconnect === p.id));
        acctActs.append(discBtn);
      }
      acctRow.append(info, acctActs);
      acctBox.append(acctRow);
    }
    sec.append(acctBox);
  }

  /* 계정 연결 및 다시 연결 시 초기화 경고 확인 */
  const connTarget = only && sc.briefConnect
    ? providers.find(p => p.id === sc.briefConnect && p.configured !== false) || { id: sc.briefConnect, address: '', connected: false, reconnect: false }
    : null;
  if (connTarget) {
    const pLabel = PROVIDER_LABELS[connTarget.id] || connTarget.id;
    const hasTargetConn = Boolean(connTarget.connected || connTarget.reconnect || connTarget.address);
    const hasSavedFollowups = Array.isArray(rep?.followups) && rep.followups.length > 0;
    const connBox = el('div', 'ar-brief-clearbox ar-brief-discbox');
    connBox.setAttribute('role', 'region');
    connBox.setAttribute('aria-label', `${pLabel} ${hasTargetConn ? '다시 연결' : '연결'} 확인`);
    const leadSay = hasTargetConn
      ? `${pLabel}${connTarget.address ? ` (${connTarget.address})` : ''} 메일함을 다시 연결할까요?`
      : `${pLabel} 메일함을 새로 연결할까요?`;
    const stateSay = hasSavedFollowups || (Boolean(rep) && !sc.briefUnreadable)
      ? ''
      : ' 현재 메일 보고를 불러올 수 없어 저장된 업무 기록을 확인할 수 없습니다.';
    const connBodySay = hasTargetConn
      ? ' 같은 계정으로 다시 연결하면 저장된 보고서와 정기 보고 예약, 일정, 분류 수정, 치프 할 일과 완료한 일, 발신자 설정이 유지됩니다. 다른 주소의 계정이면 새 연결이 차단됩니다.'
      : ' 새 메일함을 추가하면 저장된 보고서와 정기 보고 예약, 치프 할 일, 완료한 일이 모두 초기화됩니다. 기록은 같은 메일 연결을 유지하는 동안에만 남습니다. 발신자 설정도 함께 지워집니다. 분류 수정도 함께 지워집니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워집니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.';
    const connText = el(
      'p',
      'ar-brief-cleartext',
      `${leadSay}${stateSay}${connBodySay}`
    );
    connText.style.overflowWrap = 'anywhere';
    connText.style.wordBreak = 'break-all';
    const connActs = el('div', 'ar-brief-clearacts');
    connActs.append(
      hasTargetConn
        ? btn('다시 연결', 'ar-brief-connect', 'yes:' + connTarget.id, 'oss-ghost ar-brief-accent', busy)
        : btn('초기화하고 연결', 'ar-brief-connect', 'yes:' + connTarget.id, 'oss-ghost ar-brief-danger', busy),
      btn('취소', 'ar-brief-connect', 'no', 'oss-ghost', busy)
    );
    connBox.append(connText, connActs);
    sec.append(connBox);
  }

  /* 계정 연결 해제 실수 방지 별도 확인 */
  const discTarget = only && sc.briefDisconnect
    ? providers.find(p => p.id === sc.briefDisconnect && (p.connected || p.reconnect || p.address))
    : null;
  if (discTarget) {
    const pLabel = PROVIDER_LABELS[discTarget.id] || discTarget.id;
    const discBox = el('div', 'ar-brief-clearbox ar-brief-discbox');
    discBox.setAttribute('role', 'region');
    discBox.setAttribute('aria-label', `${pLabel} 연결 해제 확인`);
    const discText = el(
      'p',
      'ar-brief-cleartext',
      `${pLabel}${discTarget.address ? ` (${discTarget.address})` : ''} 연결을 해제할까요? 연결을 해제하면 저장된 보고서와 정기 보고 예약이 초기화됩니다. 치프 할 일과 완료 기록도 함께 지워집니다. 발신자 설정도 함께 지워집니다. 분류 수정도 함께 지워집니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워집니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.`
    );
    discText.style.overflowWrap = 'anywhere';
    discText.style.wordBreak = 'break-all';
    const discActs = el('div', 'ar-brief-clearacts');
    discActs.append(
      btn('연결 해제 확인', 'ar-brief-disconnect', 'yes:' + discTarget.id, 'oss-ghost ar-brief-danger', busy),
      btn('취소', 'ar-brief-disconnect', 'no', 'oss-ghost', busy)
    );
    discBox.append(discText, discActs);
    sec.append(discBox);
  }

  /* 저장 보고 및 예약 삭제 확인 (한 번 확인) */
  if (sc.briefClear) {
    const clearBox = el('div', 'ar-brief-clearbox');
    clearBox.setAttribute('role', 'region');
    clearBox.setAttribute('aria-label', '기록 지우기 확인');
    clearBox.append(el('p', 'ar-brief-cleartext', '저장된 보고서와 정기 보고 설정을 모두 지울까요? 발신자 설정도 함께 지워집니다. 분류 수정도 함께 지워집니다.'));
    const clearActs = el('div', 'ar-brief-clearacts');
    clearActs.append(
      btn('지우기', 'ar-brief-clear', 'yes', 'oss-ghost ar-brief-danger', busy),
      btn('취소', 'ar-brief-clear', 'no', 'oss-ghost', busy)
    );
    clearBox.append(clearActs);
    sec.append(clearBox);
  }

  /* 읽기 미연결 안내 (발송 연결과 구분) */
  if (!activeConnected) {
    const alertText = !only
      ? '사무실에서 메일함 연결을 켜 주세요. 답장 발송 연결과는 별개입니다.'
      : providers.length && providers.every(p => !p.configured)
        ? '메일 연결 설정이 준비되지 않았습니다. 설정을 확인한 뒤 위에서 메일함을 연결해 주세요.'
        : needsReconnect
          ? '메일 읽기 연결이 끊겼습니다. 위에서 계정을 다시 연결해 주세요.'
          : '위에서 Gmail이나 Outlook 메일함을 연결해 주세요. 메일은 읽기 전용으로만 조회합니다.';
    sec.append(el('p', 'ar-brief-alert', alertText));
  }

  /* 서버 오류 및 지난 결과 표시 */
  if (brief.error) {
    const errBox = el('div', 'ar-brief-alert is-err');
    errBox.setAttribute('role', 'alert');
    errBox.append(el('p', 'ar-brief-errline', (only && BRIEF_ONLY_ERRORS[brief.error]) || describeError(brief.error)));
    if (rep) {
      errBox.append(el('p', 'ar-brief-errsub', '새로 불러오지 못해 지난 보고 결과를 보여 드립니다.'));
    }
    sec.append(errBox);
  }

  /* 텍스트 질문 입력과 빠른 조회 예문 */
  const qBox = el('div', 'ar-brief-query');
  const qRow = el('div', 'ar-brief-qrow');
  const qIn = el('input', 'fx-in ar-brief-in');
  qIn.type = 'text';
  qIn.maxLength = 120;
  qIn.dataset.fxF = 'ar-brief-query';
  qIn.placeholder = '오늘 메일 정리해 줘';
  qIn.setAttribute('aria-label', '메일 조회 요청');
  qIn.value = sc.briefQuery != null ? String(sc.briefQuery) : '';

  const askBtn = btn('조회', 'ar-brief-scan', 'input', 'oss-ghost ar-brief-accent', busy);
  const weekBtn = btn('최근 7일 정리', 'ar-brief-scan', '', 'oss-ghost', busy);

  qIn.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      if (!askBtn.disabled) askBtn.click();
    }
  });

  qRow.append(qIn, askBtn, weekBtn);
  qBox.append(qRow, K.liveSpot());

  const preRow = el('div', 'ar-brief-presets');
  preRow.append(el('span', 'ar-brief-prelab', '빠른 조회'));
  for (const preset of PRESET_QUERIES) {
    preRow.append(btn(preset, 'ar-brief-scan', preset, 'oss-ghost ar-brief-chip', busy));
  }
  qBox.append(preRow);
  qBox.append(
    el(
      'p',
      'ar-brief-schedhint',
      (brief.on
        ? '솔리오 실행 중 오전 9시와 오후 5시에 보고합니다.'
        : '정기 보고를 켜면 솔리오 실행 중 오전 9시와 오후 5시에 보고합니다.') +
        (only
          ? ' 정기 보고를 켜고 솔리오에 로그인한 상태로 실행해 두면 약 4분마다 긴급 메일을 확인해 건수만 알려드립니다. 답장과 영업 초안은 해당 부서에서만 보이며 자동으로 보내지 않습니다.'
          : '') +
        ' 이 컴퓨터에 별도 등록된 Gmail만 받은 첨부 PDF, PNG, JPEG를 기기 안에서 확인하고 한글(HWP, HWPX), 워드(DOC, DOCX), 엑셀(XLS, XLSX) 판독도 시도하며, 정기 보고와 최근 7일 원문 보고 및 새 메일 긴급 점검에서만 가능합니다. 구형 문서와 복잡한 양식은 일부만 읽거나 사용자가 직접 확인해야 합니다. 일반 Gmail과 다른 계정은 이 컴퓨터에서 본문만 확인합니다. 검색과 지난 기간은 첨부 확인에서 제외되어 미리보기를 사용하며, 용량이나 형식에 따라 건너뛸 수 있습니다. 특정 거래처명이나 자유 검색은 지원하지 않습니다.'
    )
  );
  if (sc.briefClear) {
    for (const box of sec.querySelectorAll('.ar-brief-clearbox')) {
      if (!box.classList.contains('ar-brief-discbox')) {
        const p = box.querySelector('p');
        if (p) p.textContent = (p.textContent || '').trim() + ' 치프 할 일과 완료 기록도 함께 지워집니다. 등록한 메일 일정과 당일 알림, 고친 초안, 입력한 실측 시간도 함께 지워집니다. 회사 일정 비서에 따로 추가한 일정은 남습니다.';
      }
    }
  }
  sec.append(qBox);
  return sec;
}
