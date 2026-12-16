(function () {
  'use strict';

  var PROVIDERS = ['gmail', 'naver', 'outlook'];
  var PROVIDER_LABELS = {
    gmail: 'Gmail',
    naver: '네이버',
    outlook: 'Outlook'
  };
  var HANDOFF_TARGETS = ['견적 담당', '디자인 담당', '고객지원 담당'];
  var TAX_OPTIONS = [
    { value: 'undecided', label: '부가세 미정' },
    { value: 'add10', label: '부가세 10% 추가' },
    { value: 'none', label: '부가세 없음' }
  ];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function normalizeThreadStatus(thread) {
    if (!thread) return 'excluded';
    var s = String(thread.status || '').trim().toLowerCase();
    if (s === 'reply' || s === 'promise' || s === 'draft') {
      return s;
    }
    if (s === 'review') {
      return 'review';
    }
    if (s === 'waiting') {
      return 'waiting';
    }
    if (
      s === 'done' ||
      s === 'marked' ||
      s === 'completed' ||
      s === 'closed' ||
      s === 'resolved' ||
      s === 'handled' ||
      thread.status === '완료'
    ) {
      return 'done';
    }
    if (s === 'excluded' || s === 'spam' || s === 'auto') {
      return 'excluded';
    }
    return 'review';
  }

  function getThreadBucket(thread) {
    var st = normalizeThreadStatus(thread);
    if (st === 'reply' || st === 'promise' || st === 'draft') {
      return 'action';
    }
    if (st === 'review') {
      return 'review';
    }
    if (st === 'waiting' || st === 'done') {
      return 'waiting_done';
    }
    return 'excluded';
  }

  function isActionableThread(thread) {
    return getThreadBucket(thread) === 'action';
  }

  function threadStatusLabel(thread) {
    var st = normalizeThreadStatus(thread);
    if (st === 'reply') return '답장 필요';
    if (st === 'promise') return '약속';
    if (st === 'draft') return '미발송';
    if (st === 'review') return '직접 확인';
    if (st === 'waiting') return '회신 대기';
    if (st === 'done') return '완료';
    return '자동 안내';
  }

  function isHandoffFinished(item) {
    if (!item) return false;
    var s = String(item.status || item.phase || '').toLowerCase();
    return (
      s === 'done' ||
      s === 'finished' ||
      s === 'completed' ||
      s === 'closed' ||
      Boolean(item.finishedAt) ||
      item.status === '완료'
    );
  }

  function isHandoffAccepted(item) {
    if (!item || isHandoffFinished(item)) return false;
    var s = String(item.status || item.phase || '').toLowerCase();
    return (
      s === 'accepted' ||
      s === 'in_progress' ||
      s === 'working' ||
      s === 'active' ||
      Boolean(item.acceptedAt) ||
      item.accepted === true ||
      item.status === '접수'
    );
  }

  function formatSubtotal(val) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
      return '미정';
    }
    return Number(val).toLocaleString('ko-KR') + '원';
  }

  function formatTax(val) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
      return '부가세 미정';
    }
    return Number(val).toLocaleString('ko-KR') + '원';
  }

  function formatTotal(val) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) {
      return '부가세 미정 (합계 보류)';
    }
    return Number(val).toLocaleString('ko-KR') + '원';
  }

  function parseOptionalInt(raw) {
    var trimmed = String(raw === null || raw === undefined ? '' : raw).trim();
    if (trimmed === '') {
      return { blank: true, valid: true, value: null };
    }
    if (!/^\d+$/.test(trimmed)) {
      return { blank: false, valid: false, value: null };
    }
    return { blank: false, valid: true, value: parseInt(trimmed, 10) };
  }

  function phaseLabel(phase) {
    var p = String(phase || '').trim().toLowerCase();
    if (p === 'complete' || p === 'completed') {
      return '전체 확인 완료';
    }
    if (p === 'partial') {
      return '일부 확인됨';
    }
    if (p === 'scanning' || p === 'syncing' || p === 'checking' || p === 'running' || p === 'reading' || p === 'loading') {
      return '확인 중';
    }
    if (p === 'ready' || p === 'connected' || p === 'idle' || p === 'ok') {
      return '연결됨';
    }
    if (p === 'error' || p === 'failed') {
      return '점검 필요';
    }
    if (p === 'pending' || p === 'waiting' || p === 'queued' || p === '') {
      return '대기';
    }
    if (/[가-힣]/.test(String(phase))) {
      return String(phase);
    }
    return '상태 확인';
  }

  function formatKoreanTime(val) {
    if (val === null || val === undefined) return '';
    var s = String(val).trim();
    if (!s) return '';
    if (/[가-힣]/.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      var dp = s.split('-');
      return Number(dp[0]) + '년 ' + Number(dp[1]) + '월 ' + Number(dp[2]) + '일';
    }
    var d = new Date(typeof val === 'number' ? val : s);
    if (!Number.isNaN(d.getTime())) {
      var y = d.getFullYear();
      var m = d.getMonth() + 1;
      var day = d.getDate();
      var hr = d.getHours();
      var min = d.getMinutes();
      var ampm = hr < 12 ? '오전' : '오후';
      var hr12 = hr % 12 || 12;
      var minStr = min < 10 ? '0' + min : String(min);
      return y + '년 ' + m + '월 ' + day + '일 ' + ampm + ' ' + hr12 + ':' + minStr;
    }
    return '확인 기록 있음';
  }

  function getThreadExcerpt(thread) {
    if (!thread) return '';
    if (thread.excerpt !== undefined && thread.excerpt !== null && String(thread.excerpt).trim() !== '') {
      return String(thread.excerpt).trim();
    }
    if (thread.evidence !== undefined && thread.evidence !== null && String(thread.evidence).trim() !== '') {
      return String(thread.evidence).trim();
    }
    return '';
  }

  function getThreadEvidenceKey(thread) {
    if (!thread) return '';
    var eid = thread.evidenceId !== undefined && thread.evidenceId !== null ? String(thread.evidenceId) : '';
    return eid + '::' + getThreadExcerpt(thread);
  }

  function isExactIsoDate(val) {
    if (val == null || typeof val === 'object') return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(val).trim());
    if (!m) return false;
    var year = Number(m[1]);
    var month = Number(m[2]);
    var day = Number(m[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    var isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
    var maxDay = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
    return day <= maxDay;
  }

  function createEmptyQuoteForm(thread) {
    return {
      referenceId: '',
      title: '',
      scope: '',
      deadline: '',
      deadlineMode: 'exact',
      terms: '',
      quantity: '',
      buildMinutes: '',
      revisionMinutes: '',
      hourlyRate: '',
      directCost: '',
      subcontractCost: '',
      allocation: '',
      taxMode: 'undecided',
      replyFormat: 'paragraph',
      loadedEvidenceKey: thread ? getThreadEvidenceKey(thread) : null,
      loadedEvidenceId: thread && thread.evidenceId != null ? String(thread.evidenceId) : null,
      stale: false
    };
  }

  function createEmptyJobForm() {
    return {
      title: '',
      scope: '',
      deadline: '',
      deadlineMode: 'exact',
      terms: '',
      quantity: '',
      buildMinutes: '',
      revisionMinutes: '',
      directCost: '',
      subcontractCost: ''
    };
  }

  function createEmptyHandoffForm(thread) {
    return {
      to: HANDOFF_TARGETS[0],
      conditions: '',
      next: '',
      due: '',
      dueMode: 'exact',
      reference: '',
      loadedEvidenceKey: thread ? getThreadEvidenceKey(thread) : null,
      loadedEvidenceId: thread && thread.evidenceId != null ? String(thread.evidenceId) : null,
      confirmedEvidenceKey: null,
      confirmedEvidenceId: null,
      stale: false
    };
  }

  function hasQuoteUserEdits(qf) {
    if (!qf) return false;
    var keys = [
      'referenceId',
      'title',
      'scope',
      'deadline',
      'terms',
      'quantity',
      'buildMinutes',
      'revisionMinutes',
      'hourlyRate',
      'directCost',
      'subcontractCost',
      'allocation'
    ];
    for (var i = 0; i < keys.length; i++) {
      if (String(qf[keys[i]] || '').trim() !== '') return true;
    }
    return Boolean(
      (qf.taxMode && qf.taxMode !== 'undecided') ||
      (qf.deadlineMode && qf.deadlineMode !== 'exact') ||
      (qf.replyFormat && qf.replyFormat !== 'paragraph')
    );
  }

  function hasHandoffUserEdits(hf) {
    if (!hf) return false;
    var keys = ['conditions', 'next', 'due', 'reference'];
    for (var i = 0; i < keys.length; i++) {
      if (String(hf[keys[i]] || '').trim() !== '') return true;
    }
    return Boolean(hf.confirmedEvidenceKey) || Boolean(hf.to && hf.to !== HANDOFF_TARGETS[0]);
  }

  function mountApp() {
    var root = document.getElementById('estimate-root');
    if (!root) return;

    var hasLiveApi = Boolean(window.solioEstimate);
    var hasPortableDemo = !hasLiveApi && Boolean(window.solioEstimateDemo);
    var api = hasLiveApi ? window.solioEstimate : (hasPortableDemo ? window.solioEstimateDemo : null);
    if (!api) {
      clearNode(root);
      var unavailableWrap = el('div', 'app-fail');
      unavailableWrap.appendChild(el('p', '', '견적 비서를 열지 못했습니다. 솔리오에서 다시 열어 주세요.'));
      root.appendChild(unavailableWrap);
      return;
    }

    var state = {
      data: {
        boxes: [],
        threads: [],
        jobs: [],
        quotes: [],
        handoffs: [],
        capabilities: {
          providers: PROVIDERS.slice(),
          readyProviders: [],
          connect: false,
          connectionNote: ''
        },
        hasMore: false,
        scanning: false
      },
      loaded: false,
      activeTab: 'mail',
      sheet: false,
      pendingScan: false,
      busyCount: 0,
      noticeText: '',
      noticeError: false,
      selectedThreadId: null,
      openEvidence: {},
      selectedBoxId: null,
      confirmDisconnectBoxId: null,
      connectForm: {
        provider: 'gmail',
        address: '',
        password: ''
      },
      renderedConnectKey: '',
      openBuckets: {
        review: true,
        waiting_done: false,
        excluded: false
      },
      openSaved: null,
      openHandoffDocs: {},
      quoteThreadId: null,
      quoteView: 'thread',
      quoteOrphanId: null,
      quoteThreadCache: {},
      quoteForms: {},
      jobFormOpen: false,
      jobForm: createEmptyJobForm(),
      handoffThreadId: null,
      handoffMode: 'item',
      handoffItemId: null,
      handoffThreadCache: {},
      handoffForms: {},
      handoffFilter: 'all'
    };

    // 메신저 주문 칸은 실제 솔리오 창에서만 연다(예시 화면에는 주문 정리 도구가 붙지 않는다).
    var hasOrderTab = hasLiveApi && !(api.demo === true || api.isDemo === true || api.mode === 'demo');
    var TAB_ORDER = ['mail', 'quote', 'handoff', 'order', 'connections'];
    var TAB_INFO = {
      mail: { l: '답장할 메일', s: '메일' },
      quote: { l: '견적', s: '견적' },
      handoff: { l: '직원 인계', s: '인계' },
      order: { l: '메신저 주문', s: '주문' },
      connections: { l: '메일 연결', s: '연결' }
    };
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var ICONS = {
      search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6L14 14',
      down: 'M4 6l4 4 4-4',
      up: 'M4 10l4-4 4 4',
      left: 'M10 3L5 8l5 5',
      plus: 'M8 3v10M3 8h10'
    };

    function icon(name) {
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('class', 'i');
      svg.setAttribute('aria-hidden', 'true');
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', ICONS[name] || '');
      svg.appendChild(path);
      return svg;
    }

    var refs = {
      shell: el('div', 'app'),
      topRegion: el('header', 'a-head'),
      tabsNav: el('nav', 'tabs'),
      tabButtons: {},
      body: el('div', 'a-body'),
      footRegion: el('footer', 'a-foot'),
      toast: el('div', 'toast'),
      sheetTops: {},

      mailView: el('section', 'view'),
      quoteView: el('section', 'view'),
      handoffView: el('section', 'view'),
      orderView: el('section', 'view one'),
      connectionsView: el('section', 'view'),

      mailList: el('div', 'pane p-list'),
      mailDetail: el('div', 'pane p-detail'),
      quoteList: el('div', 'pane p-list'),
      quoteDetail: el('div', 'pane p-detail'),
      handoffListPane: el('div', 'pane p-list'),
      handoffDetail: el('div', 'pane p-detail'),
      connList: el('div', 'pane p-list'),
      connDetail: el('div', 'pane p-detail'),
      orderPane: el('div', 'pane p-one'),
      orderFallback: null,

      threadsRegion: el('div', ''),
      mailDetailRegion: el('div', ''),

      boxesListRegion: el('div', ''),
      boxDetailRegion: el('div', ''),
      boxConnectWrapper: el('div', 'd-wrap'),
      boxConnectHeader: el('div', ''),
      boxConnectProviderRow: el('div', 'seg'),
      boxConnectBody: el('div', ''),
      naverPasswordInput: null,
      connectSubmitBtn: null,

      quoteThreadsRegion: el('div', ''),
      quoteSavedRegion: el('div', ''),
      quoteDetailWrap: el('div', 'd-wrap'),
      quoteFormHeader: el('div', ''),
      quotesListRegion: el('div', ''),
      quoteCalc: el('div', ''),
      quoteJobsRegion: el('section', 'd-sec'),
      jobFormSection: el('div', 'd-sub'),
      jobSubmitBtn: null,
      quoteFormFields: el('div', ''),
      quoteSubmitBtn: null,

      handoffListRegion: el('div', ''),
      handoffPickerRegion: el('div', ''),
      handoffItemRegion: el('div', ''),
      handoffEditorSection: el('div', 'd-wrap'),
      handoffFormHeader: el('div', ''),
      handoffFormFields: el('div', ''),
      handoffSubmitBtn: null
    };

    function makeSheetTop(tab) {
      var top = el('div', 'sheet-top');
      var back = el('button', 'back');
      back.type = 'button';
      back.appendChild(icon('left'));
      back.appendChild(document.createTextNode('목록'));
      back.addEventListener('click', function () { setSheet(false, true); });
      var nav = el('div', 's-nav');
      var count = el('span', 'n', '');
      var prev = el('button', 'nv');
      prev.type = 'button';
      prev.setAttribute('aria-label', '이전 항목');
      prev.appendChild(icon('up'));
      prev.addEventListener('click', function () { moveRow(-1); });
      var next = el('button', 'nv');
      next.type = 'button';
      next.setAttribute('aria-label', '다음 항목');
      next.appendChild(icon('down'));
      next.addEventListener('click', function () { moveRow(1); });
      nav.appendChild(count);
      nav.appendChild(prev);
      nav.appendChild(next);
      top.appendChild(back);
      top.appendChild(nav);
      refs.sheetTops[tab] = { node: top, count: count, prev: prev, next: next };
      return top;
    }

    function buildHead() {
      var id = el('div', 'a-id');
      var orb = el('span', 'orb');
      orb.setAttribute('aria-hidden', 'true');
      orb.appendChild(el('i'));
      orb.appendChild(el('i'));
      id.appendChild(orb);
      id.appendChild(el('span', 'a-logo', 'SOLIO'));
      id.appendChild(el('span', 'a-name', '견적 비서'));
      if (isDemoMode()) id.appendChild(el('span', 'a-demo', '예시 화면'));
      refs.topRegion.appendChild(id);

      refs.tabsNav.setAttribute('aria-label', '견적 비서 자리');
      TAB_ORDER.forEach(function (tab) {
        if (tab === 'order' && !hasOrderTab) return;
        var b = el('button', 'tab');
        b.type = 'button';
        b.dataset.tab = tab;
        if (tab === 'connections') b.id = 'connections';
        b.appendChild(el('span', 'l', TAB_INFO[tab].l));
        b.appendChild(el('span', 's', TAB_INFO[tab].s));
        var dot = el('span', 'dot');
        dot.hidden = true;
        b.appendChild(dot);
        b.addEventListener('click', function () { switchTab(tab, 'tab'); });
        refs.tabButtons[tab] = b;
        refs.tabsNav.appendChild(b);
      });
      refs.topRegion.appendChild(refs.tabsNav);

      var tools = el('div', 'a-tools');
      var find = el('button', 'a-find');
      find.type = 'button';
      find.setAttribute('aria-label', '찾기와 명령, Ctrl K');
      find.appendChild(icon('search'));
      find.appendChild(el('span', 'w', '찾기'));
      find.appendChild(el('kbd', '', 'Ctrl K'));
      find.addEventListener('click', function () { openPalette(); });
      tools.appendChild(find);
      refs.topRegion.appendChild(tools);
    }

    (function buildSkeleton() {
      buildHead();

      refs.toast.hidden = true;
      refs.toast.setAttribute('role', 'status');
      refs.toast.setAttribute('aria-live', 'polite');
      refs.toast.addEventListener('mouseenter', function () { clearTimeout(toastTimer); });
      refs.toast.addEventListener('mouseleave', function () { if (!refs.toast.hidden) armToast(2500); });

      [refs.mailList, refs.quoteList, refs.handoffListPane, refs.connList, refs.mailDetail, refs.quoteDetail, refs.handoffDetail, refs.connDetail, refs.orderPane].forEach(function (pane) {
        pane.tabIndex = -1;
      });
      refs.mailList.setAttribute('aria-label', '메일 목록');
      refs.mailDetail.setAttribute('aria-label', '메일 자세히');
      refs.quoteList.setAttribute('aria-label', '견적 문의 목록');
      refs.quoteDetail.setAttribute('aria-label', '견적 자세히');
      refs.handoffListPane.setAttribute('aria-label', '인계 목록');
      refs.handoffDetail.setAttribute('aria-label', '인계 자세히');
      refs.connList.setAttribute('aria-label', '메일함 목록');
      refs.connDetail.setAttribute('aria-label', '메일함 자세히');

      refs.mailView.setAttribute('aria-label', TAB_INFO.mail.l);
      refs.mailList.appendChild(refs.threadsRegion);
      refs.mailDetail.appendChild(makeSheetTop('mail'));
      refs.mailDetail.appendChild(refs.mailDetailRegion);
      refs.mailView.appendChild(refs.mailList);
      refs.mailView.appendChild(refs.mailDetail);

      refs.quoteView.setAttribute('aria-label', TAB_INFO.quote.l);
      refs.quoteList.appendChild(refs.quoteThreadsRegion);
      refs.quoteList.appendChild(refs.quoteSavedRegion);
      refs.quoteCalc.appendChild(refs.quoteJobsRegion);
      refs.quoteCalc.appendChild(refs.jobFormSection);
      refs.quoteCalc.appendChild(refs.quoteFormFields);
      refs.quoteDetailWrap.appendChild(refs.quoteFormHeader);
      refs.quoteDetailWrap.appendChild(refs.quotesListRegion);
      refs.quoteDetailWrap.appendChild(refs.quoteCalc);
      refs.quoteDetail.appendChild(makeSheetTop('quote'));
      refs.quoteDetail.appendChild(refs.quoteDetailWrap);
      refs.quoteView.appendChild(refs.quoteList);
      refs.quoteView.appendChild(refs.quoteDetail);

      refs.handoffView.setAttribute('aria-label', TAB_INFO.handoff.l);
      refs.handoffListPane.appendChild(refs.handoffListRegion);
      refs.handoffListPane.appendChild(refs.handoffPickerRegion);
      refs.handoffEditorSection.appendChild(refs.handoffFormHeader);
      refs.handoffEditorSection.appendChild(refs.handoffFormFields);
      refs.handoffDetail.appendChild(makeSheetTop('handoff'));
      refs.handoffDetail.appendChild(refs.handoffItemRegion);
      refs.handoffDetail.appendChild(refs.handoffEditorSection);
      refs.handoffView.appendChild(refs.handoffListPane);
      refs.handoffView.appendChild(refs.handoffDetail);

      if (hasOrderTab) {
        refs.orderView.setAttribute('aria-label', TAB_INFO.order.l);
        var orderHead = el('div', 'o-head');
        orderHead.appendChild(el('p', 't-k', '메신저 주문'));
        var orderSay = el('h1', 't-say');
        orderSay.appendChild(el('span', '', '카톡과 인스타 주문을'));
        orderSay.appendChild(el('span', 'l2', '한 번에 정리합니다.'));
        orderHead.appendChild(orderSay);
        orderHead.appendChild(el('p', 't-tail', '복사한 주문 글이나 캡처 한 장을 넣으면 날짜, 시각, 종류, 크기, 수량, 문구를 정리하고 빠진 것만 묻는 답장 초안을 만듭니다. 메일 연결 없이 이 PC 안에서만 처리하고, 원문과 이미지, 손님 이름, 초안은 저장하지 않습니다.'));
        refs.orderFallback = el('p', 't-quiet', '주문 정리 칸을 불러오지 못했습니다. 견적 비서 창을 닫았다가 다시 열어 주세요.');
        var orderHost = el('div', '');
        orderHost.id = 'scx-host';
        refs.orderPane.appendChild(orderHead);
        refs.orderPane.appendChild(refs.orderFallback);
        refs.orderPane.appendChild(orderHost);
        refs.orderView.appendChild(refs.orderPane);
      }

      refs.connectionsView.setAttribute('aria-label', TAB_INFO.connections.l);
      refs.boxConnectProviderRow.setAttribute('role', 'group');
      refs.boxConnectProviderRow.setAttribute('aria-label', '메일 서비스');
      refs.boxConnectWrapper.appendChild(refs.boxConnectHeader);
      refs.boxConnectWrapper.appendChild(refs.boxConnectProviderRow);
      refs.boxConnectWrapper.appendChild(refs.boxConnectBody);
      refs.boxConnectWrapper.hidden = true;
      refs.connList.appendChild(refs.boxesListRegion);
      refs.connDetail.appendChild(makeSheetTop('connections'));
      refs.connDetail.appendChild(refs.boxDetailRegion);
      refs.connectionsView.appendChild(refs.connList);
      refs.connectionsView.appendChild(refs.connDetail);

      refs.body.appendChild(refs.mailView);
      refs.body.appendChild(refs.quoteView);
      refs.body.appendChild(refs.handoffView);
      if (hasOrderTab) refs.body.appendChild(refs.orderView);
      refs.body.appendChild(refs.connectionsView);

      refs.shell.appendChild(refs.topRegion);
      refs.shell.appendChild(refs.body);
      refs.shell.appendChild(refs.footRegion);
      refs.shell.appendChild(refs.toast);

      clearNode(root);
      root.appendChild(refs.shell);
    })();

    function isDemoMode() {
      return hasPortableDemo;
    }

    var origState = { seq: 0, active: null, dialog: null, title: null, meta: null, note: null, body: null, closeBtn: null, expandedChoices: Object.create(null) };

    const displayedReceiptMap = new Map();

    function displayedReceiptKey(ctx) {
      const parts = [ctx?.memberKey ?? '', ctx?.boxId ?? '', ctx?.threadId ?? '', ctx?.evidenceId ?? ''];
      return parts.some(Boolean) ? JSON.stringify(parts) : '';
    }

    function displayedReceiptToken(ctx) {
      const token = ctx?.thread?.receiptToken || '';
      return token && displayedReceiptMap.get(displayedReceiptKey(ctx)) === token ? token : '';
    }

    function rememberDisplayedReceipt(ctx, token) {
      const key = displayedReceiptKey(ctx);
      if (!key || !token) return;
      displayedReceiptMap.delete(key);
      displayedReceiptMap.set(key, token);
      while (displayedReceiptMap.size > 100) {
        displayedReceiptMap.delete(displayedReceiptMap.keys().next().value);
      }
    }

    function isOrigAuthValid() {
      if (!state || !state.data) return false;
      if (state.authenticated === false || state.data.authenticated === false) return false;
      if (state.auth && state.auth.authenticated === false) return false;
      if (state.data.auth && state.data.auth.authenticated === false) return false;
      return true;
    }

    function pickOrigEntityId(obj, keys) {
      if (!obj) return '';
      if (typeof obj === 'string' || typeof obj === 'number') return String(obj).trim();
      if (typeof obj !== 'object') return '';
      for (var i = 0; i < keys.length; i++) {
        var v = obj[keys[i]];
        if (typeof v === 'string' && v.trim()) return keys[i] + '=' + v.trim();
        if (typeof v === 'number' && isFinite(v)) return keys[i] + '=' + String(v);
      }
      return '';
    }

    function getOrigMemberKey(box) {
      var idKeys = ['id', 'memberId', 'userId', 'accountId', 'email', 'loginId'];
      var topKeys = ['memberId', 'userId', 'accountId', 'memberEmail', 'userEmail'];
      var d = (state && state.data) || null;
      return [
        pickOrigEntityId(state, topKeys),
        pickOrigEntityId(state && state.member, idKeys),
        pickOrigEntityId(state && state.user, idKeys),
        pickOrigEntityId(state && state.account, idKeys),
        pickOrigEntityId(state && state.auth, idKeys),
        pickOrigEntityId(d, topKeys),
        pickOrigEntityId(d && d.member, idKeys),
        pickOrigEntityId(d && d.user, idKeys),
        pickOrigEntityId(d && d.account, idKeys),
        pickOrigEntityId(d && d.auth, idKeys),
        pickOrigEntityId(d && d.session, idKeys),
        box ? String(box.id || '') : '',
        box ? String(box.email || '').trim().toLowerCase() : '',
        pickOrigEntityId(box, ['memberId', 'userId', 'accountId'])
      ].join('|');
    }

    function getOrigConvKey() {
      if (!state) return '';
      var handoffId = state.handoffThreadId || (state.handoff && typeof state.handoff === 'object' ? state.handoff.threadId : '') || '';
      return [
        String(state.quoteThreadId || ''),
        String(handoffId || ''),
        String(state.selectedThreadId || ''),
        String(state.activeThreadId || '')
      ].join('|');
    }

    function normalizeOriginalChoices(rawChoices) {
      if (!Array.isArray(rawChoices) || !rawChoices.length) return [];
      var list = [];
      var seenReadIds = Object.create(null);
      var subjCounts = Object.create(null);
      for (var i = 0; i < rawChoices.length; i++) {
        var item = rawChoices[i];
        if (!item || typeof item !== 'object') continue;
        var readId = typeof item.readId === 'string'
          ? item.readId.trim()
          : (typeof item.readId === 'number' && isFinite(item.readId) ? String(item.readId) : '');
        if (!readId || seenReadIds[readId]) continue;
        seenReadIds[readId] = true;
        var label = typeof item.label === 'string' ? item.label.trim() : '';
        var subject = typeof item.subject === 'string' ? item.subject.trim() : '';
        var baseSubject = subject || '(제목 없음)';
        subjCounts[baseSubject] = (subjCounts[baseSubject] || 0) + 1;
        list.push({ readId: readId, label: label, subject: subject, baseSubject: baseSubject });
      }
      var subjSeen = Object.create(null);
      var usedSubjects = Object.create(null);
      for (var j = 0; j < list.length; j++) {
        var c = list[j];
        var total = subjCounts[c.baseSubject] || 0;
        c.displayLabel = c.label || ('후보 ' + (j + 1));
        var disp = c.baseSubject;
        if (total > 1 || usedSubjects[disp]) {
          var n = (subjSeen[c.baseSubject] || 0) + 1;
          subjSeen[c.baseSubject] = n;
          disp = c.baseSubject + ' (' + n + ')';
          while (usedSubjects[disp] || (disp !== c.baseSubject && subjCounts[disp])) {
            n++;
            subjSeen[c.baseSubject] = n;
            disp = c.baseSubject + ' (' + n + ')';
          }
        }
        usedSubjects[disp] = true;
        c.displaySubject = disp;
      }
      return list;
    }

    function getChoicesSig(choices) {
      if (!Array.isArray(choices)) return '';
      var out = [];
      for (var i = 0; i < choices.length; i++) {
        out.push(choices[i].readId + '\t' + choices[i].displayLabel + '\t' + choices[i].displaySubject);
      }
      return out.join('\n');
    }

    function findOriginalChoice(ctx, readId) {
      if (!ctx || !ctx.choiceMode || !readId || !Array.isArray(ctx.choices)) return null;
      for (var i = 0; i < ctx.choices.length; i++) {
        if (ctx.choices[i].readId === readId) return ctx.choices[i];
      }
      return null;
    }

    function sameOriginalTarget(cur, ref) {
      if (!cur || !ref) return false;
      if (cur.threadId !== ref.threadId || cur.boxId !== ref.boxId || cur.memberKey !== ref.memberKey) return false;
      if (Boolean(cur.choiceMode) !== Boolean(ref.choiceMode)) return false;
      if (ref.choiceMode) {
        if (ref.readId && !findOriginalChoice(cur, ref.readId)) return false;
        return Array.isArray(cur.choices) && cur.choices.length > 0;
      }
      return cur.evidenceId === ref.evidenceId;
    }

    function getOriginalCtx(threadOrId) {
      let thread = findThread(
        typeof threadOrId === 'string'
          ? threadOrId
          : (threadOrId && typeof threadOrId === 'object' ? threadOrId.id : null)
      );
      if (!thread || isDemoMode() || !isOrigAuthValid()) return null;
      if (!state.data || !Array.isArray(state.data.boxes)) return null;
      var box = state.data.boxes.find(function (item) { return item.id === thread.boxId; });
      if (!box) return null;
      var memberKey = getOrigMemberKey(box);
      var evId = typeof thread.evidenceId === 'string'
        ? thread.evidenceId.trim()
        : (thread.evidenceId == null ? '' : String(thread.evidenceId).trim());
      if (thread.awaitingEvidence) {
        if (evId) return null;
        var choices = normalizeOriginalChoices(thread.originalChoices);
        if (!choices.length) return null;
        return {
          thread: thread, box: box, threadId: thread.id, evidenceId: '', boxId: box.id,
          memberKey: memberKey, choiceMode: true, choices: choices,
          directOriginal: false, canReadOriginal: true, canOpenMailbox: true
        };
      }
      if (!evId) return null;
      return {
        thread: thread, box: box, threadId: thread.id, evidenceId: evId, boxId: box.id,
        memberKey: memberKey, choiceMode: false, choices: [],
        directOriginal: thread.directOriginal === true, canReadOriginal: thread.canReadOriginal === true,
        canOpenMailbox: true
      };
    }

    function onOrigKeydown(e) {
      if (origState.active && (e.key === 'Escape' || e.key === 'Esc')) {
        e.preventDefault();
        closeOriginalDialog(true);
      }
    }

    function closeOriginalDialog(restoreFocus) {
      var prev = origState.active;
      origState.active = null;
      origState.seq++;
      document.removeEventListener('keydown', onOrigKeydown, true);
      var dlg = origState.dialog;
      if (dlg) {
        origState.title.textContent = '';
        origState.meta.textContent = '';
        origState.note.textContent = '';
        origState.note.hidden = true;
        origState.body.textContent = '';
        if (typeof dlg.close === 'function' && dlg.open) {
          try { dlg.close(); } catch (_) {}
        }
        dlg.removeAttribute('open');
        if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      }
      if (restoreFocus && prev) {
        var target = prev.opener && prev.opener.isConnected ? prev.opener : null;
        if (!target && prev.openerKey) {
          var scopeRoot = prev.inQuoteHeader && refs.quoteFormHeader ? refs.quoteFormHeader : refs.shell;
          var list = scopeRoot.querySelectorAll('button[data-orig-key]');
          for (var i = 0; i < list.length; i++) {
            if (list[i].getAttribute('data-orig-key') === prev.openerKey) { target = list[i]; break; }
          }
        }
        if (target && !target.disabled && typeof target.focus === 'function') target.focus();
      }
    }

    function syncOriginalContext() {
      var expKeys = Object.keys(origState.expandedChoices);
      for (var i = 0; i < expKeys.length; i++) {
        var expKey = expKeys[i];
        var exp = origState.expandedChoices[expKey];
        var expCur = exp ? getOriginalCtx(exp.threadId) : null;
        var invalidQuoteScope = exp && exp.scope === 'quote' && state.quoteThreadId !== exp.threadId;
        if (!exp || invalidQuoteScope || !expCur || !expCur.choiceMode || expCur.boxId !== exp.boxId || expCur.memberKey !== exp.memberKey) {
          if (exp && exp.panel) {
            exp.panel.textContent = '';
            exp.panel.hidden = true;
          }
          if (exp && exp.toggleBtn) {
            exp.toggleBtn.setAttribute('aria-expanded', 'false');
          }
          delete origState.expandedChoices[expKey];
        } else if (exp.panel && !exp.panel.hidden) {
          var nextSig = getChoicesSig(expCur.choices);
          if (nextSig !== exp.sig) {
            exp.sig = nextSig;
            fillOriginalChoicePanel(exp.panel, expCur);
          }
        }
      }
      var act = origState.active;
      if (!act) return;
      if (state.quoteThreadId !== act.quoteThreadId || getOrigConvKey() !== act.convKey) {
        closeOriginalDialog(false);
        return;
      }
      var cur = getOriginalCtx(act.threadId);
      if (!sameOriginalTarget(cur, act) || !cur.canReadOriginal) {
        closeOriginalDialog(false);
      }
    }

    function matchDoneAction(req) {
      if (!req || req.seq !== origState.seq) return null;
      if (state.quoteThreadId !== req.quoteThreadId || getOrigConvKey() !== req.convKey) return null;
      var cur = getOriginalCtx(req.threadId);
      if (!sameOriginalTarget(cur, req)) return null;
      return cur;
    }

    function ensureOrigDialog() {
      if (origState.dialog) return origState.dialog;
      var dlg = el('dialog', 'card');
      dlg.setAttribute('aria-modal', 'true');
      dlg.style.cssText = 'position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(680px,92vw);max-width:92vw;max-height:85vh;overflow-y:auto;overflow-x:hidden;padding:16px;';
      dlg.addEventListener('cancel', function (e) {
        e.preventDefault();
        closeOriginalDialog(true);
      });
      var head = el('div', 'row');
      var headText = el('div', '');
      var title = el('h3', '', '');
      title.id = 'solio-orig-title';
      dlg.setAttribute('aria-labelledby', title.id);
      var meta = el('p', 'muted', '');
      headText.appendChild(title);
      headText.appendChild(meta);
      var act = el('div', 'actions');
      var closeBtn = el('button', '', '닫기');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', function () { closeOriginalDialog(true); });
      act.appendChild(closeBtn);
      head.appendChild(headText);
      head.appendChild(act);
      var note = el('p', 'muted', '');
      note.hidden = true;
      var body = el('div', '', '');
      body.style.cssText = 'margin-top:12px;white-space:pre-wrap;overflow-wrap:anywhere;word-break:break-word;';
      dlg.appendChild(head);
      dlg.appendChild(note);
      dlg.appendChild(body);
      origState.dialog = dlg;
      origState.title = title;
      origState.meta = meta;
      origState.note = note;
      origState.body = body;
      origState.closeBtn = closeBtn;
      return dlg;
    }

    function runOriginalAction(kind, ctx, btn, openerKey, readId) {
      if (!api || typeof api.action !== 'function') return;
      var targetReadId = ctx && ctx.choiceMode && typeof readId === 'string' ? readId.trim() : '';
      var checkRef = ctx ? {
        threadId: ctx.threadId,
        boxId: ctx.boxId,
        memberKey: ctx.memberKey,
        choiceMode: Boolean(ctx.choiceMode),
        evidenceId: ctx.evidenceId,
        readId: targetReadId
      } : null;
      var curCtx = ctx ? getOriginalCtx(ctx.threadId) : null;
      var validKind = curCtx && (curCtx.choiceMode
        ? (Boolean(targetReadId) && (kind === 'readOriginal' || kind === 'openMailbox'))
        : (kind === 'openMailbox' ? curCtx.canOpenMailbox : (kind === 'openOriginal' ? curCtx.directOriginal : (kind === 'readOriginal' && curCtx.canReadOriginal))));
      if (!curCtx || !validKind || !sameOriginalTarget(curCtx, checkRef)) {
        closeOriginalDialog(false);
        setNotice('메일함을 다시 확인하고 현재 문의를 열어 주세요.',true,btn);
        return;
      }
      if (origState.active) closeOriginalDialog(false);
      var seq = ++origState.seq;
      var req = {
        seq: seq,
        threadId: curCtx.threadId,
        evidenceId: curCtx.evidenceId,
        readId: targetReadId,
        choiceMode: curCtx.choiceMode,
        boxId: curCtx.boxId,
        memberKey: curCtx.memberKey,
        quoteThreadId: state.quoteThreadId,
        convKey: getOrigConvKey()
      };
      if (kind === 'readOriginal' || (kind === 'openOriginal' && curCtx && curCtx.thread && curCtx.thread.needsReceiptReview === true)) {
        var curChoice = curCtx.choiceMode ? findOriginalChoice(curCtx, req.readId) : null;
        origState.active = {
          seq: seq,
          threadId: req.threadId,
          evidenceId: req.evidenceId,
          readId: req.readId,
          choiceMode: req.choiceMode,
          boxId: req.boxId,
          memberKey: req.memberKey,
          quoteThreadId: req.quoteThreadId,
          convKey: req.convKey,
          opener: btn,
          openerKey: openerKey || '',
          inQuoteHeader: Boolean(btn && refs.quoteFormHeader && refs.quoteFormHeader.contains(btn))
        };
        var dlg = ensureOrigDialog();
        var boxLabel = curCtx.box.label || curCtx.thread.boxLabel || curCtx.box.email || curCtx.box.id;
        origState.title.textContent = (curChoice ? curChoice.displaySubject : curCtx.thread.subject) || '메일 원문';
        origState.meta.textContent = '메일함: ' + boxLabel + (curChoice && curChoice.displayLabel ? ', ' + curChoice.displayLabel : '');
        origState.note.textContent = '';
        origState.note.hidden = true;
        origState.body.textContent = '원문을 불러오는 중…';
        if (!dlg.parentNode) refs.shell.appendChild(dlg);
        if (typeof dlg.showModal === 'function') {
          try { if (!dlg.open) dlg.showModal(); } catch (_) { dlg.setAttribute('open', ''); }
        } else {
          dlg.setAttribute('open', '');
        }
        document.addEventListener('keydown', onOrigKeydown, true);
        origState.closeBtn.focus();
        var readPayload = req.choiceMode
          ? { threadId: req.threadId, readId: req.readId }
          : { threadId: req.threadId, evidenceId: req.evidenceId };
        Promise.resolve().then(function () {
          return api.action(kind, readPayload);
        }).then(function (res) {
          if (!origState.active || origState.active.seq !== req.seq) return;
          var live = matchDoneAction(req);
          if (!live || !live.canReadOriginal) { closeOriginalDialog(false); return; }
          var liveChoice = req.choiceMode ? findOriginalChoice(live, req.readId) : null;
          if (req.choiceMode && !liveChoice) { closeOriginalDialog(false); return; }
          var orig = res && res.ok && res.original;
          var respIdOk = Boolean(orig && (req.choiceMode
            ? (typeof orig.readId === 'string' ? orig.readId.trim() : '') === req.readId
            : String(orig.evidenceId || '').trim() === req.evidenceId));
          if (!orig || orig.threadId !== req.threadId || !respIdOk || typeof orig.text !== 'string') {
            var mismatch = Boolean(orig && (orig.threadId !== req.threadId || !respIdOk));
            closeOriginalDialog(true);
            if (!mismatch) {
              setNotice((res && (res.error || res.message)) || '원문을 불러오지 못했습니다. 메일함에서 확인해 주세요.', true, btn);
            }
            return;
          }
          var liveBoxLabel = live.box.label || live.thread.boxLabel || live.box.email || live.box.id;
          var origSubject = typeof orig.subject === 'string' ? orig.subject.trim() : '';
          var resolvedSubject = origSubject
            ? (liveChoice && origSubject === liveChoice.subject ? liveChoice.displaySubject : origSubject)
            : ((liveChoice && liveChoice.displaySubject) || live.thread.subject || '메일 원문');
          origState.title.textContent = resolvedSubject;
          origState.meta.textContent = '메일함: ' + liveBoxLabel + (liveChoice && liveChoice.displayLabel ? ', ' + liveChoice.displayLabel : '');
          origState.note.textContent = orig.partial ? '일부 내용만 불러왔습니다.' : '';
          origState.note.hidden = !orig.partial;
          origState.body.textContent = orig.text;
          if (origState.dialog.open && !req.choiceMode && !orig.partial && orig.text.trim() && res.receiptToken) {
            rememberDisplayedReceipt(live, res.receiptToken);
            renderDataRegions();
          }
        }, function (err) {
          if (!origState.active || origState.active.seq !== req.seq) return;
          var live = matchDoneAction(req);
          closeOriginalDialog(Boolean(live));
          if (live) {
            setNotice((err && err.message) || '원문을 불러오지 못했습니다. 메일함에서 확인해 주세요.', true, btn);
          }
        });
        return;
      }
      var payload = req.choiceMode
        ? { threadId: req.threadId, readId: req.readId }
        : (kind === 'openMailbox'
          ? { boxId: req.boxId, threadId: req.threadId, evidenceId: req.evidenceId }
          : { threadId: req.threadId, evidenceId: req.evidenceId });
      Promise.resolve().then(function () {
        return api.action(kind, payload);
      }).then(function (res) {
        var live = matchDoneAction(req);
        if (!live) return;
        if (!res || res.ok === false || res.opened === false) {
          var msg = (res && (res.error || res.message)) || (kind === 'openMailbox' ? '메일함을 열지 못했습니다.' : '메일 링크를 열지 못했습니다. 메일함에서 확인해 주세요.');
          setNotice(msg, true, btn);
        }
      }, function (err) {
        var live = matchDoneAction(req);
        if (!live) return;
        var msg = (err && err.message) || (kind === 'openMailbox' ? '메일함을 열지 못했습니다.' : '메일 링크를 열지 못했습니다. 메일함에서 확인해 주세요.');
        setNotice(msg, true, btn);
      });
    }

    function fillOriginalChoicePanel(panel, ctx) {
      panel.textContent = '';
      panel.appendChild(el('p', 'muted', '순서를 단정할 수 없는 메일 후보입니다. 확인할 원문을 골라 주세요.'));
      for (var i = 0; i < ctx.choices.length; i++) {
        (function (choice) {
          var row = el('div', 'row');
          row.setAttribute('data-orig-choice', choice.readId);

          var badge = choice.displayLabel.charAt(0) === '[' ? choice.displayLabel : ('[' + choice.displayLabel + ']');
          var choiceTitle = badge + ' ' + choice.displaySubject;

          var readBtn = el('button', '', choiceTitle + ' 원문 보기');
          readBtn.type = 'button';
          readBtn.disabled = state.busyCount > 0;
          var readKey = ctx.threadId + ':read:' + choice.readId;
          readBtn.setAttribute('data-orig-key', readKey);
          readBtn.addEventListener('click', function () {
            runOriginalAction('readOriginal', ctx, readBtn, readKey, choice.readId);
          });
          row.appendChild(readBtn);

          var mailActions = el('div', 'actions');
          var mailBtn = el('button', '', '메일함 열기');
          mailBtn.type = 'button';
          mailBtn.disabled = state.busyCount > 0;
          var mailKey = ctx.threadId + ':mailbox:' + choice.readId;
          mailBtn.setAttribute('data-orig-key', mailKey);
          mailBtn.setAttribute('aria-label', choiceTitle + ' 메일함 열기');
          mailBtn.addEventListener('click', function () {
            runOriginalAction('openMailbox', ctx, mailBtn, mailKey, choice.readId);
          });
          mailActions.appendChild(mailBtn);
          row.appendChild(mailActions);

          panel.appendChild(row);
        })(ctx.choices[i]);
      }
    }

    function mailboxOpenLabel(box) {
      var name = box && PROVIDER_LABELS[box.provider];
      if (!name) return '메일함 열기';
      return (box.provider === 'naver' ? '네이버 메일' : name) + '에서 열기';
    }

    function appendOriginalControls(host, thread, scope) {
      if (!host) return null;
      var ctx = getOriginalCtx(thread);
      if (!ctx) return null;
      var wrap = host.classList && host.classList.contains('actions') ? host : el('div', 'actions');
      var count = 0;
      if (ctx.choiceMode) {
        var scopeName = scope || 'card';
        var scopeKey = scopeName + ':' + ctx.threadId;
        var prevExp = origState.expandedChoices[scopeKey];
        if (prevExp && (prevExp.boxId !== ctx.boxId || prevExp.memberKey !== ctx.memberKey || (scopeName === 'quote' && state.quoteThreadId !== ctx.threadId))) {
          delete origState.expandedChoices[scopeKey];
          prevExp = null;
        }
        var isExpanded = Boolean(prevExp);
        var panelId = 'orig-choices-' + scopeName + '-' + String(ctx.threadId).replace(/[^a-zA-Z0-9_-]/g, '_');

        var toggleBtn = el('button', '', '원문 후보 보기');
        toggleBtn.type = 'button';
        toggleBtn.disabled = state.busyCount > 0;
        var toggleKey = ctx.threadId + ':primary';
        toggleBtn.setAttribute('data-orig-key', toggleKey);
        toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
        toggleBtn.setAttribute('aria-controls', panelId);

        var panel = el('div', 'orig-choices');
        panel.id = panelId;
        panel.hidden = !isExpanded;
        panel.setAttribute('data-orig-panel', scopeKey);
        if (isExpanded) {
          fillOriginalChoicePanel(panel, ctx);
          origState.expandedChoices[scopeKey] = {
            scope: scopeName,
            threadId: ctx.threadId,
            boxId: ctx.boxId,
            memberKey: ctx.memberKey,
            sig: getChoicesSig(ctx.choices),
            panel: panel,
            toggleBtn: toggleBtn
          };
        }

        toggleBtn.addEventListener('click', function () {
          var liveCtx = getOriginalCtx(ctx.threadId);
          if (!liveCtx || !liveCtx.choiceMode || liveCtx.boxId !== ctx.boxId || liveCtx.memberKey !== ctx.memberKey) {
            delete origState.expandedChoices[scopeKey];
            panel.textContent = '';
            panel.hidden = true;
            toggleBtn.setAttribute('aria-expanded', 'false');
            closeOriginalDialog(false);
            setNotice('메일함을 다시 확인하고 현재 문의를 열어 주세요.', true, toggleBtn);
            return;
          }
          var nextOpen = panel.hidden;
          if (origState.active && (origState.active.threadId !== liveCtx.threadId || !nextOpen)) {
            closeOriginalDialog(false);
          }
          if (nextOpen) {
            fillOriginalChoicePanel(panel, liveCtx);
            panel.hidden = false;
            toggleBtn.setAttribute('aria-expanded', 'true');
            origState.expandedChoices[scopeKey] = {
              scope: scopeName,
              threadId: liveCtx.threadId,
              boxId: liveCtx.boxId,
              memberKey: liveCtx.memberKey,
              sig: getChoicesSig(liveCtx.choices),
              panel: panel,
              toggleBtn: toggleBtn
            };
          } else {
            delete origState.expandedChoices[scopeKey];
            panel.textContent = '';
            panel.hidden = true;
            toggleBtn.setAttribute('aria-expanded', 'false');
          }
        });

        wrap.appendChild(toggleBtn);
        if (wrap !== host) host.appendChild(wrap);
        if (!scope) {
          host.appendChild(panel);
          return null;
        }
        return panel;
      }
      function addBtn(label, kind, roleKey) {
        var b = el('button', '', label);
        b.type = 'button';
        b.disabled = state.busyCount > 0;
        var key = ctx.threadId + ':' + roleKey;
        b.setAttribute('data-orig-key', key);
        b.addEventListener('click', function () { runOriginalAction(kind, ctx, b, key); });
        wrap.appendChild(b);
        count++;
      }
      if (ctx.directOriginal) {
        addBtn('원문 열기', 'openOriginal', 'primary');
        if (ctx.canReadOriginal) addBtn('솔리오에서 원문 보기', 'readOriginal', 'reader');
      } else if (ctx.canReadOriginal) {
        addBtn('원문 보기', 'readOriginal', 'primary');
      }
      if (ctx.canOpenMailbox) addBtn(mailboxOpenLabel(ctx.box), 'openMailbox', 'mailbox');
      if (ctx.thread && ctx.thread.needsReceiptReview === true) {
        var receiptToken = displayedReceiptToken(ctx);
        var receiptBtn = el('button', '', ctx.thread.needsTermsReview === true ? (ctx.thread.sentQuoteReply === true ? '이 회신은 별도 안내입니다' : '아직 견적을 보내지 않았습니다') : '수신 확인만 보냈습니다');
        receiptBtn.type = 'button';
        receiptBtn.disabled = Boolean(isLocked()) || !receiptToken;
        if (!receiptToken) {
          receiptBtn.title = '원문을 먼저 열어 확인해 주세요.';
        }
        receiptBtn.addEventListener('click', function () {
          var live = getOriginalCtx(ctx.threadId);
          var liveToken = displayedReceiptToken(live);
          if (!live || live.memberKey !== ctx.memberKey || live.boxId !== ctx.boxId || live.evidenceId !== ctx.evidenceId || !live.thread || live.thread.needsReceiptReview !== true || !liveToken || isLocked()) {
            return;
          }
          runAction('confirmReceipt', { threadId: live.threadId, evidenceId: live.evidenceId, receiptToken: live.thread.receiptToken }, live.thread.needsTermsReview === true ? '이 회신을 확인했습니다.' : '보낸 메일을 수신 확인으로 처리했습니다.', false);
        });
        wrap.appendChild(receiptBtn);
        count++;
      }
      if (count > 0 && wrap !== host) host.appendChild(wrap);
      return null;
    }

    function isScanRunning() {
      if (state.pendingScan) return true;
      if (state.data && state.data.scanning) return true;
      var boxes = (state.data && state.data.boxes) || [];
      for (var i = 0; i < boxes.length; i++) {
        var p = String((boxes[i] && boxes[i].phase) || '').trim().toLowerCase();
        if (p === 'scanning' || p === 'syncing' || p === 'checking' || p === 'running' || p === 'reading' || p === 'loading') {
          return true;
        }
      }
      return false;
    }

    function isLocked() {
      return state.busyCount > 0;
    }

    function getConnectRenderKey() {
      var cap = state.data && state.data.capabilities;
      var prov = state.connectForm.provider;
      var ready = Boolean(cap && cap.readyProviders && cap.readyProviders.indexOf(prov) !== -1);
      return prov + '|' + String(Boolean(cap && cap.connect)) + '|' + String(ready) + '|' + String(isDemoMode()) + '|' + String((cap && cap.connectionNote) || '');
    }

    function getShownQuoteThread(threadId) {
      if (!threadId) return null;
      var live = findThread(threadId);
      if (live) return live;
      if (threadId !== state.quoteThreadId) return null;
      var cached = state.quoteThreadCache ? state.quoteThreadCache[threadId] : null;
      return cached && cached.awaitingEvidence === true ? cached : null;
    }

    function getShownHandoffThread(threadId) {
      if (!threadId) return null;
      var live = findThread(threadId);
      if (live) return live;
      if (threadId !== state.handoffThreadId) return null;
      var cached = state.handoffThreadCache ? state.handoffThreadCache[threadId] : null;
      return cached && cached.awaitingEvidence === true ? cached : null;
    }

    function hasCurrentEvidence(item) {
      if (typeof item.currentEvidence === 'boolean') return item.currentEvidence;
      var thread = findThread(item.threadId);
      return Boolean(thread && item.evidenceId && item.evidenceId === thread.evidenceId);
    }

    function isHandoffExcerptConfirmed(threadId) {
      if (!threadId) return false;
      var hf = state.handoffForms[threadId];
      var th = threadId ? findThread(threadId) : null;
      if (!hf || !th || hf.stale) return false;
      if (th.awaitingEvidence || typeof th.evidenceId !== "string" || !th.evidenceId.trim()) return false;
      if (!getThreadExcerpt(th)) return false;
      var curKey = getThreadEvidenceKey(th);
      if (hf.confirmedEvidenceKey !== curKey) return false;
      if (th.evidenceId != null && String(th.evidenceId) !== '' && hf.confirmedEvidenceId !== String(th.evidenceId)) {
        return false;
      }
      return true;
    }

    function findThread(threadId) {
      if (!threadId) return null;
      var threads = (state.data && Array.isArray(state.data.threads) ? state.data.threads : []).concat(
        state.data && Array.isArray(state.data.selectedThreads) ? state.data.selectedThreads : []
      );
      for (var i = 0; i < threads.length; i++) {
        if (threads[i].id === threadId) {
          return threads[i];
        }
      }
      return null;
    }

    function getQuotesForThread(threadId) {
      var quotes = (state.data && state.data.quotes) || [];
      var list = [];
      for (var i = 0; i < quotes.length; i++) {
        if (quotes[i].threadId === threadId) {
          list.push(quotes[i]);
        }
      }
      list.sort(function (a, b) {
        return Number(b.version || 0) - Number(a.version || 0);
      });
      return list;
    }

    function currentThreadQuote(thread) {
      if (!thread || !thread.evidenceId) return null;
      return getQuotesForThread(thread.id).find(function (quote) {
        return quote.evidenceId === thread.evidenceId;
      }) || null;
    }

    function ensureQuoteForm(threadId, thread) {
      var refThread = thread || getShownQuoteThread(threadId);
      if (!state.quoteForms[threadId]) {
        state.quoteForms[threadId] = createEmptyQuoteForm(refThread);
      } else if (refThread && state.quoteForms[threadId].loadedEvidenceKey === null) {
        state.quoteForms[threadId].loadedEvidenceKey = getThreadEvidenceKey(refThread);
        state.quoteForms[threadId].loadedEvidenceId = refThread.evidenceId != null ? String(refThread.evidenceId) : null;
      }
      if (!state.quoteForms[threadId].replyFormat) {
        state.quoteForms[threadId].replyFormat = 'paragraph';
      }
      return state.quoteForms[threadId];
    }

    function ensureHandoffForm(threadId, thread) {
      var refThread = thread || getShownHandoffThread(threadId);
      if (!state.handoffForms[threadId]) {
        state.handoffForms[threadId] = createEmptyHandoffForm(refThread);
      } else if (refThread && state.handoffForms[threadId].loadedEvidenceKey === null) {
        state.handoffForms[threadId].loadedEvidenceKey = getThreadEvidenceKey(refThread);
        state.handoffForms[threadId].loadedEvidenceId = refThread.evidenceId != null ? String(refThread.evidenceId) : null;
      }
      return state.handoffForms[threadId];
    }

    function setNotice(text, isError, button) {
      var besideButton = false;
      if (isError) {
        button = button || document.activeElement;
        if (button && typeof button.matches === 'function' && button.matches('button') && button.isConnected && button.parentNode) {
          var label = button.parentNode.querySelector('.action-error') || el('p', 'action-error');
          label.setAttribute('role', 'alert');
          label.textContent = text;
          button.insertAdjacentElement('afterend', label);
          besideButton = true;
        }
      }
      // 오류는 상태줄에 남기고, 알림은 잠깐 띄웠다가 사라지게 한다.
      state.noticeText = isError ? String(text || '') : '';
      state.noticeError = Boolean(isError && text);
      if (!isError && text) showToast(String(text));
      // 좁은 창은 상태줄이 숨거나(자세히 덮개) 한 줄로 잘리므로, 누른 단추 옆에 붙이지 못한 오류는 알림 띠로도 띄운다
      if (isError && text && !besideButton && isNarrow()) showToast(String(text), null, true);
      renderFoot();
    }

    // 도메인이 만든 글 가운데 화면에서만 다듬는 것. 저장 값은 증거 지문과 공방 주문 정리에 그대로 쓰이므로 자료가 화면에 들어올 때만 바꾼다.
    // 제목과 본문 첫 줄을 잇던 줄표는 문장 이음으로, 옛 판이 저장한 「고객의 요청」 까닭은 「손님 요청」으로 보인다.
    var OLD_REPLY_REASON = '고객의 요청 뒤에 보낸 답장이 없어요.';
    function shownText(text) {
      if (typeof text !== 'string' || text.indexOf(' — ') === -1) return text;
      return text.replace(/ — /g, function (m, at, all) { return /[.?!…。？！]$/.test(all.slice(0, at)) ? ' ' : '. '; });
    }
    function shownItem(item) {
      if (!item || typeof item !== 'object') return item;
      var out = Object.assign({}, item);
      ['request', 'evidence', 'excerpt'].forEach(function (k) { if (typeof out[k] === 'string') out[k] = shownText(out[k]); });
      if (out.reason === OLD_REPLY_REASON) out.reason = '손님 요청 뒤에 보낸 답장이 없어요.';
      return out;
    }

    function normalizeData(raw) {
      var d = raw || {};
      var boxes = Array.isArray(d.boxes) ? d.boxes : [];
      var threads = Array.isArray(d.threads) ? d.threads.map(shownItem) : [];
      var jobs = Array.isArray(d.jobs) ? d.jobs : [];
      var selectedThreads = Array.isArray(d.selectedThreads) ? d.selectedThreads.map(shownItem) : [];
      var observedThreads = threads.concat(selectedThreads);
      var checkedIds = new Set(Array.isArray(d.checkedThreadIds) ? d.checkedThreadIds : []);
      var quotes = Array.isArray(d.quotes) ? d.quotes : [];
      var handoffs = Array.isArray(d.handoffs) ? d.handoffs.map(shownItem) : [];
      var cap = d.capabilities && typeof d.capabilities === 'object' ? d.capabilities : {};
      var providers = PROVIDERS.slice();
      if (Array.isArray(cap.providers)) {
        cap.providers.forEach(function (p) {
          var key = String(p || '').toLowerCase();
          if (key && providers.indexOf(key) === -1) providers.push(key);
        });
      }
      var readyProviders = Array.isArray(cap.readyProviders)
        ? cap.readyProviders.map(function (p) { return String(p || '').toLowerCase(); })
        : [];
      var connectAllowed = hasLiveApi && cap.connect === true;
      var connectionNote = String(cap.connectionNote || d.connectionNote || '').trim();
      var topPhase = String(d.phase || '').trim().toLowerCase();
      var topScanning = Boolean(d.scanning) || topPhase === 'scanning' || topPhase === 'syncing' || topPhase === 'checking' || topPhase === 'running';

      function purge(id) {
        delete state.quoteThreadCache?.[id];
        delete state.handoffThreadCache?.[id];
        delete state.quoteForms?.[id];
        delete state.handoffForms?.[id];
        if (state.quoteThreadId === id) {
          state.quoteThreadId = null;
          clearNode(refs.quoteFormFields); dropDock(refs.quoteDetailWrap); refs.quoteSubmitBtn = null; refs.quoteHelp = null;
        }
        if (state.handoffThreadId === id) {
          state.handoffThreadId = null;
          clearNode(refs.handoffFormFields); dropDock(refs.handoffEditorSection); refs.handoffSubmitBtn = null;
        }
      }
      var boxIds = new Set(boxes.map(function (box) { return box.id; }));
      var threadIds = new Set(observedThreads.map(function (thread) { return thread.id; }));
      var selectedIds = new Set([state.quoteThreadId, state.handoffThreadId]);
      Object.entries(Object.assign({}, state.handoffThreadCache, state.quoteThreadCache)).forEach(function (entry) {
        var id = entry[0];
        var cached = entry[1];
        if (!cached || !boxIds.has(cached.boxId)) {
          purge(id);
          return;
        }
        if (!threadIds.has(id) && (checkedIds.has(id) || selectedIds.has(id) || !d.hasMore)) {
          if (
            !selectedIds.has(id) &&
            !(state.quoteForms && state.quoteForms[id] ? hasQuoteUserEdits(state.quoteForms[id]) : false) &&
            !(state.handoffForms && state.handoffForms[id] ? hasHandoffUserEdits(state.handoffForms[id]) : false) &&
            !Object.values(repeatStates || {}).some(function (saved) {
              return (
                saved &&
                saved.threadId === id &&
                (String(saved.rev || '').trim() || String(saved.alloc || '').trim())
              );
            })
          ) {
            purge(id);
            return;
          }
          var awaiting = {
            id: id, boxId: cached.boxId, subject: cached.subject, kind: cached.kind,
            awaitingEvidence: true, evidenceId: '', evidence: '', request: '',
            status: 'review', reason: '원문 확인이 필요합니다.'
          };
          state.quoteThreadCache[id] = awaiting;
          state.handoffThreadCache[id] = awaiting;
          if (state.quoteForms && state.quoteForms[id]) {
            state.quoteForms[id].stale = true;
          }
          if (state.handoffForms && state.handoffForms[id]) {
            state.handoffForms[id].stale = true;
            state.handoffForms[id].confirmedEvidenceKey = null;
            state.handoffForms[id].confirmedEvidenceId = null;
          }
        }
      });
      if (state.selectedBoxId && !boxes.some(function (box) { return box.id === state.selectedBoxId; })) state.selectedBoxId = null;

      for (var i = 0; i < observedThreads.length; i++) {
        var th = observedThreads[i];
        if (th && th.id) {
          var nextKey = getThreadEvidenceKey(th);
          var nextEid = th.evidenceId != null ? String(th.evidenceId) : null;

          var qf = state.quoteForms[th.id];
          if (qf) {
            var qChanged = (qf.loadedEvidenceKey !== null && qf.loadedEvidenceKey !== nextKey) ||
              (qf.loadedEvidenceId !== null && nextEid !== null && qf.loadedEvidenceId !== nextEid);
            if (qChanged) {
              if (hasQuoteUserEdits(qf)) {
                qf.stale = true;
              } else {
                qf.loadedEvidenceKey = nextKey;
                qf.loadedEvidenceId = nextEid;
              }
            } else if (qf.loadedEvidenceKey === null) {
              qf.loadedEvidenceKey = nextKey;
              qf.loadedEvidenceId = nextEid;
            }
          }

          var hf = state.handoffForms[th.id];
          if (hf) {
            var hChanged = (hf.loadedEvidenceKey !== null && hf.loadedEvidenceKey !== nextKey) ||
              (hf.loadedEvidenceId !== null && nextEid !== null && hf.loadedEvidenceId !== nextEid);
            if (hChanged) {
              if (state.handoffThreadId === th.id || hasHandoffUserEdits(hf)) {
                hf.stale = true;
                hf.confirmedEvidenceKey = null;
                hf.confirmedEvidenceId = null;
              } else {
                hf.loadedEvidenceKey = nextKey;
                hf.loadedEvidenceId = nextEid;
              }
            } else if (hf.loadedEvidenceKey === null) {
              hf.loadedEvidenceKey = nextKey;
              hf.loadedEvidenceId = nextEid;
            }
          }

          state.quoteThreadCache[th.id] = th;
          state.handoffThreadCache[th.id] = th;
        }
      }

      if (isDemoMode()) {
        state.confirmDisconnectBoxId = null;
      } else if (state.confirmDisconnectBoxId) {
        var stillExists = false;
        for (var b = 0; b < boxes.length; b++) {
          if (boxes[b].id === state.confirmDisconnectBoxId) {
            stillExists = true;
          }
        }
        if (!stillExists) {
          state.confirmDisconnectBoxId = null;
        }
      }

      return {
        boxes: boxes,
        threads: threads,
        selectedThreads: selectedThreads,
        checkedThreadIds: Array.from(checkedIds),
        jobs: jobs,
        quotes: quotes,
        handoffs: handoffs,
        capabilities: {
          providers: providers,
          readyProviders: readyProviders,
          connect: connectAllowed,
          connectionNote: connectionNote
        },
        hasMore: Boolean(d.hasMore),
        scanning: topScanning
      };
    }

    var requestOrder = 0, lastAppliedOrder = 0, lastSnapshotSequence = 0;
    function applyIncomingData(raw, order) {
      if (order === undefined) order = ++requestOrder;
      if (Number.isSafeInteger(raw.snapshotSequence) && raw.snapshotSequence > 0) {
        if (raw.snapshotSequence <= lastSnapshotSequence) return;
        lastSnapshotSequence = raw.snapshotSequence;
      } else if (lastSnapshotSequence || order < lastAppliedOrder) return;
      lastAppliedOrder = Math.max(lastAppliedOrder, order);
      state.data = normalizeData(raw);
      state.loaded = true;
      syncOriginalContext();
      renderDataRegions();
    }

    function syncTabVisibility() {
      if (state.activeTab === 'order' && !hasOrderTab) state.activeTab = 'mail';
      refs.shell.className = 'app' + (isDemoMode() ? ' demo' : '') + (state.sheet ? ' sheet' : '');
      if (!state.sheet) refs.toast.style.bottom = '';
      refs.mailView.hidden = state.activeTab !== 'mail';
      refs.quoteView.hidden = state.activeTab !== 'quote';
      refs.handoffView.hidden = state.activeTab !== 'handoff';
      refs.orderView.hidden = state.activeTab !== 'order';
      refs.connectionsView.hidden = state.activeTab !== 'connections';
      placeConnect();
      if (refs.orderFallback) refs.orderFallback.hidden = Boolean(document.getElementById('scx-tool'));
    }

    function isEmptyLive() {
      return !isDemoMode() && state.loaded && (state.data.boxes || []).length === 0;
    }

    // 메일함 연결 칸 하나를, 처음 쓰는 날에는 메일 자세히에, 평소에는 메일 연결 자세히에 둔다.
    function placeConnect() {
      var wrap = refs.boxConnectWrapper;
      var inMail = state.activeTab === 'mail' && isEmptyLive();
      var inConn = state.activeTab === 'connections' && !state.selectedBoxId;
      var host = inMail ? refs.mailDetail : (inConn ? refs.connDetail : null);
      if (host && wrap.parentNode !== host) host.appendChild(wrap);
      wrap.hidden = !host;
    }

    function syncInteractiveLocks() {
      var actionBusy = state.busyCount > 0;
      if (refs.connectSubmitBtn) {
        var cap = state.data.capabilities;
        var providerReady = cap.readyProviders.indexOf(state.connectForm.provider) !== -1;
        refs.connectSubmitBtn.disabled = isDemoMode() || !cap.connect || !providerReady || actionBusy;
      }
      if (refs.jobSubmitBtn) {
        refs.jobSubmitBtn.disabled = actionBusy;
      }
      if (refs.quoteSubmitBtn) {
        var qf = state.quoteThreadId ? state.quoteForms[state.quoteThreadId] : null;
        var liveQuoteThread = state.quoteThreadId ? findThread(state.quoteThreadId) : null;
        var hasValidQuoteEvidence = Boolean(
          liveQuoteThread &&
          typeof liveQuoteThread.evidenceId === "string" &&
          liveQuoteThread.evidenceId.trim() &&
          !liveQuoteThread.awaitingEvidence
        );
        refs.quoteSubmitBtn.disabled = Boolean(actionBusy) || Boolean(qf && qf.stale) || !hasValidQuoteEvidence;
        // 지금 메일로 저장한 견적이 있으면 다음 할 일은 답장 복사다. 노란 단추는 그쪽으로 넘기고 저장은 고칠 때 쓰는 단추가 된다.
        var leadQuote = state.quoteThreadId ? getQuotesForThread(state.quoteThreadId).find(hasCurrentEvidence) : null;
        var copyLeads = Boolean(leadQuote && leadQuote.replyDraft);
        refs.quoteSubmitBtn.classList.toggle('go', !copyLeads);
        refs.quoteSubmitBtn.classList.toggle('primary', copyLeads);
        refs.quoteSubmitBtn.textContent = copyLeads ? '고친 내용으로 다시 저장' : '견적 초안 저장';
        if (refs.quoteHelp) {
          var helpSpan = refs.quoteHelp.querySelector('span');
          if (helpSpan && helpSpan.lastChild) helpSpan.lastChild.nodeValue = refs.quoteSubmitBtn.textContent;
        }
      }
      if (refs.handoffSubmitBtn) {
        refs.handoffSubmitBtn.disabled = actionBusy || !isHandoffExcerptConfirmed(state.handoffThreadId);
      }
    }

    function renderLive() {
      renderTopRegion();
      renderBoxesList();
      renderThreadsList();
      renderMailDetail();
      renderQuoteThreads();
      renderQuoteFormHeader();
      renderQuotesList();
      renderHandoffList();
      renderHandoffPicker();
      renderHandoffFormHeader();
      renderHandoffDetail();
      syncInteractiveLocks();
    }

    function runAction(name, payload, successMessage, isScan, opts) {
      var order = ++requestOrder;
      function markSubmittedFormStale() {
        if (!payload || (name !== 'quote' && name !== 'handoff')) return;
        var forms = name === 'quote' ? state.quoteForms : state.handoffForms;
        var form = forms[payload.threadId];
        if (!form || !payload.evidenceId || form.loadedEvidenceId !== String(payload.evidenceId)) return;
        form.stale = true;
        if (name === 'handoff') {
          form.confirmedEvidenceKey = null;
          form.confirmedEvidenceId = null;
        }
      }
      var button = ({ connect: refs.connectSubmitBtn, job: refs.jobSubmitBtn, quote: refs.quoteSubmitBtn, handoff: refs.handoffSubmitBtn })[name];
      if (button && button.parentNode) button.parentNode.querySelector('.action-error')?.remove();
      if (isScan && isScanRunning()) {
        return Promise.resolve(false);
      }
      if (!isScan && state.busyCount > 0) {
        return Promise.resolve(false);
      }

      if (isScan) {
        state.pendingScan = true;
      } else {
        state.busyCount += 1;
      }
      renderLive();

      return Promise.resolve()
        .then(function () {
          return api.action(name, payload || {});
        })
        .then(function (res) {
          if (res && res.ok) {
            state.noticeText = '';
            state.noticeError = false;
            if (successMessage) {
              showToast(successMessage, opts && opts.undo);
            }
            if (res.data) {
              applyIncomingData(res.data, order);
              return true;
            }
            return loadSnapshotQuietly().then(function () {
              return true;
            });
          }
          var isStale = Boolean(
            res && (
              String(res.code || '').toUpperCase() === 'STALE' ||
              String(res.error || '').toUpperCase() === 'STALE' ||
              /stale/i.test(String(res.message || ''))
            )
          );
          if (isStale) {
            markSubmittedFormStale();
            var staleNotice = (res && res.message && /[가-힣]/.test(String(res.message)))
              ? String(res.message)
              : '작성 중 새 메일이 도착했습니다. 최신 메일 내용을 확인한 뒤 다시 시도해 주세요.';
            if (res && res.data) {
              applyIncomingData(res.data, order);
            } else {
              loadSnapshotQuietly();
            }
            setNotice(staleNotice, true, button);
            return false;
          }
          if (res && res.data) {
            applyIncomingData(res.data, order);
          } else if (res && res.connectionNote) {
            state.data.capabilities.connectionNote = String(res.connectionNote).trim();
            renderBoxConnectHeaderAndButtons();
          }
          var errMsg = (res && (res.message || res.connectionNote)) ? String(res.message || res.connectionNote) : '요청을 처리하지 못했습니다.';
          setNotice(errMsg, true, button);
          return false;
        })
        .catch(function (err) {
          var rawErr = err && err.message ? String(err.message) : '';
          if (/stale/i.test(rawErr)) {
            markSubmittedFormStale();
            loadSnapshotQuietly();
            setNotice('작성 중 새 메일이 도착했습니다. 최신 메일 내용을 확인해 주세요.', true, button);
            return false;
          }
          var fallbackMsg = rawErr || '작업 중 오류가 발생했습니다.';
          setNotice(fallbackMsg, true, button);
          return false;
        })
        .finally(function () {
          if (isScan) {
            state.pendingScan = false;
          } else {
            state.busyCount = Math.max(0, state.busyCount - 1);
          }
          renderLive();
        });
    }

    function closeConnectCapabilities(note) {
      var firstLoad = !state.loaded;
      state.loaded = true;
      state.data.capabilities.connect = false;
      state.data.capabilities.readyProviders = [];
      if (note) state.data.capabilities.connectionNote = String(note).trim();
      renderBoxConnectHeaderAndButtons();
      if (!refs.boxConnectBody.firstChild || state.renderedConnectKey !== getConnectRenderKey()) {
        renderBoxConnectBody();
      }
      if (firstLoad) {
        renderLive();
        placeConnect();
      } else {
        syncInteractiveLocks();
      }
    }

    function loadSnapshotQuietly() {
      var order = ++requestOrder;
      return Promise.resolve()
        .then(function () {
          return isDemoMode()
            ? api.snapshot()
            : api.snapshot(
                [state.quoteThreadId, state.handoffThreadId]
                  .map(function (id) { return typeof id === 'string' ? id.trim() : ''; })
                  .filter(function (id, index, list) { return Boolean(id) && list.indexOf(id) === index; })
              );
        })
        .then(function (res) {
          if (res && res.ok && res.data) {
            applyIncomingData(res.data, order);
          } else {
            if (order < lastAppliedOrder) return;
            if (res && res.data) {
              applyIncomingData(res.data, order);
            }
            closeConnectCapabilities(res && res.connectionNote);
            if (res && !res.ok && (res.message || res.connectionNote)) {
              setNotice(String(res.message || res.connectionNote), true);
            }
          }
        })
        .catch(function (err) {
          if (order < lastAppliedOrder) return;
          closeConnectCapabilities();
          setNotice(err && err.message ? String(err.message) : '데이터를 불러오지 못했습니다.', true);
        });
    }

    function openQuoteForThread(thread, opts) {
      if (!thread || !thread.id) return;
      opts = opts || {};
      var prevId = state.quoteThreadId;
      state.quoteThreadId = thread.id;
      state.quoteView = 'thread';
      if (state.quoteThreadId !== prevId && !isDemoMode()) {
        loadSnapshotQuietly();
      }
      state.quoteThreadCache[thread.id] = thread;
      ensureQuoteForm(thread.id, thread);
      if (state.activeTab !== 'quote') state.sheet = false;
      state.activeTab = 'quote';
      closeCtx();
      syncTabVisibility();
      renderTopRegion();
      renderQuoteThreads();
      renderQuoteJobs();
      renderQuoteFormHeader();
      renderQuotesList();
      if (prevId !== thread.id || !refs.quoteFormFields.firstChild) {
        renderQuoteFormFields();
      }
      syncInteractiveLocks();
      afterSelect('quote', !opts.noSheet);
    }

    function openQuoteFromHandoff(item) {
      if (!item) return;
      var thread = findThread(item.threadId);
      if (!thread || !item.evidenceId || item.evidenceId !== thread.evidenceId) {
        setNotice('메일 목록에서 최신 문의를 확인한 뒤 견적을 작성해 주세요.', true);
        return;
      }
      openQuoteForThread(thread);
    }

    function openSavedQuote(threadId, opts) {
      opts = opts || {};
      state.openSaved = true;
      var live = findThread(threadId);
      if (live) {
        openQuoteForThread(live, opts);
        return;
      }
      if (!getQuotesForThread(threadId).length) return;
      state.quoteView = 'orphan';
      state.quoteOrphanId = threadId;
      if (state.activeTab !== 'quote') state.sheet = false;
      state.activeTab = 'quote';
      closeCtx();
      syncTabVisibility();
      renderTopRegion();
      renderQuoteThreads();
      renderQuoteFormHeader();
      renderQuotesList();
      syncInteractiveLocks();
      afterSelect('quote', !opts.noSheet);
    }

    function openHandoffForThread(thread, opts) {
      if (!thread || !thread.id) return;
      opts = opts || {};
      var prevId = state.handoffThreadId;
      state.handoffThreadId = thread.id;
      state.handoffMode = 'editor';
      if (state.handoffThreadId !== prevId && !isDemoMode()) {
        loadSnapshotQuietly();
      }
      state.handoffThreadCache[thread.id] = thread;
      ensureHandoffForm(thread.id, thread);
      if (state.activeTab !== 'handoff') state.sheet = false;
      state.activeTab = 'handoff';
      closeCtx();
      syncTabVisibility();
      renderTopRegion();
      renderHandoffList();
      renderHandoffPicker();
      renderHandoffFormHeader();
      if (prevId !== thread.id || !refs.handoffFormFields.firstChild) {
        renderHandoffFormFields();
      }
      renderHandoffDetail();
      syncInteractiveLocks();
      afterSelect('handoff', !opts.noSheet);
    }

    function switchTab(tab, focusMode) {
      if (tab === 'order' && !hasOrderTab) tab = 'mail';
      if (!refs.tabButtons[tab]) tab = 'mail';
      closeOriginalDialog(false);
      closeCtx();
      var changed = state.activeTab !== tab;
      state.activeTab = tab;
      if (changed) state.sheet = false;
      syncTabVisibility();
      renderTopRegion();
      if (tab === 'quote') {
        var autoPick = null;
        if (changed && state.quoteView === 'thread' && !state.quoteThreadId) {
          var list = quoteThreadList();
          autoPick = list.find(function (t) { return t.sentQuoteReply !== true && !currentThreadQuote(t); }) || list[0] || null;
        }
        if (autoPick) openQuoteForThread(autoPick, { noSheet: true });
        else renderQuoteFormHeader();
      }
      if (tab === 'handoff') renderHandoffDetail();
      updateSheetNav();
      if (focusMode === 'connections') {
        var provBtn = refs.boxConnectProviderRow.querySelector('button.selected') || refs.boxConnectProviderRow.querySelector('button');
        if (provBtn) provBtn.focus();
      } else if (focusMode === 'tab') {
        var activeTabBtn = refs.tabButtons[tab];
        if (activeTabBtn) activeTabBtn.focus();
      } else if (focusMode === 'list') {
        focusList();
      }
    }

    function openConnect() {
      if (isEmptyLive()) {
        switchTab('mail');
        setSheet(true);
      } else {
        state.selectedBoxId = null;
        state.confirmDisconnectBoxId = null;
        switchTab('connections');
        renderBoxesList();
        setSheet(true);
      }
      var provBtn = refs.boxConnectProviderRow.querySelector('button.selected') || refs.boxConnectProviderRow.querySelector('button');
      if (provBtn) provBtn.focus();
    }

    function tabCounts() {
      var mail = 0;
      var quote = 0;
      (state.data.threads || []).forEach(function (t) {
        var b = getThreadBucket(t);
        if (b === 'action') mail += 1;
        if (t.kind === 'quote' && (b === 'action' || b === 'review') && t.sentQuoteReply !== true && !currentThreadQuote(t)) quote += 1;
      });
      var handoff = (state.data.handoffs || []).filter(function (h) {
        return !isHandoffFinished(h) && hasCurrentEvidence(h);
      }).length;
      return { mail: mail, quote: quote, handoff: handoff };
    }

    function renderTopRegion() {
      var counts = tabCounts();
      Object.keys(refs.tabButtons).forEach(function (tab) {
        var b = refs.tabButtons[tab];
        if (state.activeTab === tab) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
        var n = counts[tab] || 0;
        var dot = b.querySelector('.dot');
        dot.hidden = !n;
        dot.textContent = n ? String(n) : '';
        b.setAttribute('aria-label', TAB_INFO[tab].l + (n ? ', ' + n + '건' : ''));
      });
      renderFoot();
    }

    function runScan() {
      runAction('scan', {}, '메일함을 다시 확인했습니다.', true);
    }

    function canScan() {
      return !(isScanRunning() || state.busyCount > 0 || (!isDemoMode() && state.data.boxes.length === 0));
    }

    function renderFoot() {
      var foot = refs.footRegion;
      keepFocus(foot, function () {
        clearNode(foot);
        var left;
        if (state.noticeError && state.noticeText) {
          left = el('div', 'f-err');
          left.setAttribute('role', 'alert');
          left.appendChild(el('i'));
          var errText = el('span', '', state.noticeText);
          errText.title = state.noticeText;
          left.appendChild(errText);
          var dismiss = el('button', 'x', '닫기');
          dismiss.type = 'button';
          dismiss.setAttribute('aria-label', '오류 알림 닫기');
          dismiss.addEventListener('click', function () {
            state.noticeText = '';
            state.noticeError = false;
            renderFoot();
          });
          left.appendChild(dismiss);
        } else if (isScanRunning()) {
          left = el('div', 'f-run');
          var bar = el('span', 'bar');
          bar.appendChild(el('i'));
          left.appendChild(bar);
          left.appendChild(el('span', '', '메일함을 확인하는 중입니다'));
        } else {
          left = el('div', 'f-left');
          var boxes = state.data.boxes || [];
          if (isDemoMode()) {
            left.appendChild(el('span', 'on', '예시 메일함'));
            left.appendChild(el('span', '', '실제 메일을 읽거나 보내지 않습니다'));
          } else if (!state.loaded) {
            left.appendChild(el('span', '', '메일함 정보를 불러오는 중입니다'));
          } else if (!boxes.length) {
            left.appendChild(el('span', '', '연결된 메일함이 없습니다'));
          } else {
            left.appendChild(el('span', 'on', '메일함 ' + boxes.length + '곳 연결'));
            var last = 0;
            boxes.forEach(function (b) { var ms = toMs(b.completedAt); if (ms > last) last = ms; });
            left.appendChild(el('span', '', last ? '마지막 확인 ' + fmtWhen(last) : '아직 전체 확인 전'));
            var bad = boxes.filter(function (b) { return /^(error|failed)$/i.test(String(b.phase || '').trim()); }).length;
            if (bad) left.appendChild(el('span', 'late', '점검 필요 ' + bad + '곳'));
          }
        }
        foot.appendChild(left);
        var right = el('div', 'f-right');
        var scanBtn = el('button', '', '다시 확인');
        scanBtn.type = 'button';
        scanBtn.setAttribute('data-fk', 'scan');
        scanBtn.disabled = !canScan();
        scanBtn.addEventListener('click', runScan);
        right.appendChild(scanBtn);
        foot.appendChild(right);
      });
    }

    function threadBuckets() {
      var out = { action: [], review: [], waiting_done: [], excluded: [] };
      (state.data.threads || []).forEach(function (t) { out[getThreadBucket(t)].push(t); });
      return out;
    }

    function listedThread(id) {
      if (!id) return null;
      var list = state.data.threads || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
      }
      return null;
    }

    function workOrder() {
      var bk = threadBuckets();
      return bk.action.concat(bk.review).map(function (t) { return t.id; });
    }

    var lastWorkOrder = [];
    // 고른 메일이 목록에서 빠지면 바로 옆 메일로 넘어간다. 처음에는 맨 위 답장할 메일을 고른다.
    function ensureMailSelection() {
      var order = workOrder();
      var id = state.selectedThreadId;
      if (id && listedThread(id)) {
        lastWorkOrder = order;
        return;
      }
      var next = null;
      var at = id ? lastWorkOrder.indexOf(id) : -1;
      if (at !== -1) {
        for (var i = at + 1; i < lastWorkOrder.length && !next; i++) {
          if (order.indexOf(lastWorkOrder[i]) !== -1) next = lastWorkOrder[i];
        }
        for (var j = at - 1; j >= 0 && !next; j--) {
          if (order.indexOf(lastWorkOrder[j]) !== -1) next = lastWorkOrder[j];
        }
      }
      state.selectedThreadId = next || order[0] || null;
      revealThreadBucket(state.selectedThreadId);
      lastWorkOrder = order;
    }

    function revealThreadBucket(id) {
      var t = id ? findThread(id) : null;
      if (!t) return;
      var bucket = getThreadBucket(t);
      if (bucket !== 'action') state.openBuckets[bucket] = true;
    }

    function neighbourId(id) {
      var order = workOrder();
      var at = order.indexOf(id);
      if (at === -1) return state.selectedThreadId;
      return order[at + 1] || order[at - 1] || null;
    }

    // 목록 줄과 자세히 머리의 첫 이름. 아직 견적이 없는 견적 문의는 다음 할 일인 「견적 필요」로 부른다(견적 탭과 같은 말)
    function rowStatusLabel(t) {
      if (t && t.kind === 'quote' && t.sentQuoteReply !== true && normalizeThreadStatus(t) === 'reply' && getThreadBucket(t) === 'action' && !currentThreadQuote(t)) return '견적 필요';
      return threadStatusLabel(t);
    }

    function mailRow(t) {
      var bucket = getThreadBucket(t);
      var work = bucket === 'action' || bucket === 'review';
      var li = el('li', 't-item' + (work ? '' : ' dim'));
      var b = el('button', 't-row');
      b.type = 'button';
      b.setAttribute('data-row-key', 't:' + t.id);
      b.setAttribute('data-fk', 'row:t:' + t.id);
      b.setAttribute('data-thread-id', String(t.id));
      if (state.selectedThreadId === t.id) b.setAttribute('aria-current', 'true');
      var main = el('span', 't-main');
      main.appendChild(el('span', 't-t', t.subject || '(제목 없음)'));
      var d = el('span', 't-d');
      d.appendChild(el('em', '', rowStatusLabel(t)));
      d.appendChild(document.createTextNode((work ? t.request : t.reason) || t.reason || ''));
      main.appendChild(d);
      b.appendChild(main);
      b.appendChild(el('span', 't-meta', shortTime(t.lastAt)));
      b.addEventListener('click', function () { selectThread(t.id, { open: true }); });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        var at = menuPoint(e, b);
        selectThread(t.id);
        openCtx(at.x, at.y, mailMenu(t.id), 'row:t:' + t.id);
      });
      li.appendChild(b);
      return li;
    }

    function renderThreadsList() {
      ensureMailSelection();
      var pane = refs.mailList;
      var top = pane.scrollTop;
      keepFocus(refs.threadsRegion, function () {
        clearNode(refs.threadsRegion);
        buildMailList(refs.threadsRegion);
      });
      pane.scrollTop = top;
      updateSheetNav();
    }

    function buildMailList(R) {
      if (isEmptyLive()) {
        buildFirstRun(R);
        return;
      }
      var boxes = state.data.boxes || [];
      var threads = state.data.threads || [];
      var bk = threadBuckets();
      var kicker = isDemoMode()
        ? '예시 메일함 ' + boxes.length + '곳'
        : (boxes.length === 1 ? (boxes[0].label || '메일함 1곳') : (boxes.length ? '메일함 ' + boxes.length + '곳' : '답장할 메일'));
      R.appendChild(el('p', 't-k', kicker));
      if (!state.loaded) {
        sayLines(R, '메일함을', '불러오고 있습니다.');
        ghostRows(R, 4);
        return;
      }
      if (!threads.length) {
        if (isScanRunning()) {
          sayLines(R, '메일함을 읽고 있습니다.', '곧 목록이 채워집니다.');
          ghostRows(R, 4);
        } else {
          sayLines(R, '아직 읽은 메일이 없습니다.', '새 메일을 기다립니다.');
          R.appendChild(el('p', 't-tail', '아래 상태줄의 다시 확인을 누르면 메일함을 새로 읽습니다.'));
        }
        if (state.data.hasMore) appendMore(R);
        return;
      }
      sayLines(R, '메일 ' + threads.length + '통을 살폈습니다.', bk.action.length ? bk.action.length + '통에 답장하면 됩니다.' : '지금 답장할 메일은 없습니다.');
      if (bk.review.length) R.appendChild(el('p', 't-tail', '직접 확인이 필요한 ' + bk.review.length + '통은 아래에 따로 모았습니다.'));
      if (bk.action.length) {
        var ul = el('ul', 't-list');
        bk.action.forEach(function (t) { ul.appendChild(mailRow(t)); });
        R.appendChild(ul);
      } else {
        R.appendChild(el('p', 't-quiet', '새 메일이 오면 여기에 먼저 올라옵니다.'));
      }
      var aux = el('div', 't-aux');
      [['review', '직접 확인할 메일'], ['waiting_done', '회신 대기와 처리한 메일'], ['excluded', '자동 안내']].forEach(function (g) {
        var items = bk[g[0]];
        if (!items.length) return;
        var open = Boolean(state.openBuckets[g[0]]);
        var btn = el('button', 't-more');
        btn.type = 'button';
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('data-fk', 'grp:' + g[0]);
        var label = el('span', '', g[1]);
        label.appendChild(el('b', '', String(items.length)));
        btn.appendChild(label);
        btn.appendChild(icon('down'));
        btn.addEventListener('click', function () {
          state.openBuckets[g[0]] = !open;
          renderThreadsList();
        });
        aux.appendChild(btn);
        if (open) {
          var sub = el('ul', 't-list t-sub');
          items.forEach(function (t) { sub.appendChild(mailRow(t)); });
          aux.appendChild(sub);
        }
      });
      if (aux.firstChild) R.appendChild(aux);
      if (state.data.hasMore) appendMore(R);
    }

    function appendMore(R) {
      var wrap = el('div', 't-load');
      var more = el('button', 'btn s', '메일 더 불러오기');
      more.type = 'button';
      more.disabled = isLocked();
      more.setAttribute('data-fk', 'more');
      more.addEventListener('click', function () {
        if (!isLocked()) runAction('more', {}, '', false);
      });
      wrap.appendChild(more);
      R.appendChild(wrap);
    }

    function buildFirstRun(R) {
      R.appendChild(el('p', 't-k', '처음 쓰는 날'));
      sayLines(R, '아직 연결된 메일함이 없습니다.', '메일함 하나만 연결하면 됩니다.');
      R.appendChild(el('p', 't-tail', '연결하면 솔리오가 답장할 메일과 견적 문의를 먼저 골라 둡니다. 원본 메일은 읽기만 하고 바꾸지 않습니다.'));
      var narrowRow = el('div', 't-tools only-narrow');
      var narrowBtn = el('button', 'primary', '메일함 연결하기');
      narrowBtn.type = 'button';
      narrowBtn.addEventListener('click', function () { openConnect(); });
      narrowRow.appendChild(narrowBtn);
      R.appendChild(narrowRow);
      var steps = el('ol', 't-steps');
      [
        ['01', '메일함 연결', '쓰고 있는 메일함 하나를 고릅니다.'],
        ['02', '솔리오가 읽기', '답장할 메일과 견적 문의를 먼저 골라 둡니다.'],
        ['03', '답장과 견적', '초안을 다듬어 메일함에서 보내면 끝납니다.']
      ].forEach(function (s) {
        var li = el('li');
        li.appendChild(el('small', 'n', s[0]));
        var body = el('div');
        body.appendChild(el('b', '', s[1]));
        body.appendChild(el('span', '', s[2]));
        li.appendChild(body);
        steps.appendChild(li);
      });
      R.appendChild(steps);
      if (hasOrderTab) {
        var alt = el('div', 't-alt');
        alt.appendChild(el('span', '', '메일 없이 카톡과 인스타 주문만 정리할 수도 있습니다.'));
        var orderBtn = el('button', 'btn s', '메신저 주문 열기');
        orderBtn.type = 'button';
        orderBtn.addEventListener('click', function () { switchTab('order', 'tab'); });
        alt.appendChild(orderBtn);
        R.appendChild(alt);
      }
    }

    var lastMailDetailId = null;
    function renderMailDetail() {
      ensureMailSelection();
      var pane = refs.mailDetail;
      var t = isEmptyLive() ? null : listedThread(state.selectedThreadId);
      var same = Boolean(t) && lastMailDetailId === t.id;
      var top = pane.scrollTop;
      keepFocus(refs.mailDetailRegion, function () {
        clearNode(refs.mailDetailRegion);
        if (isEmptyLive()) return;
        refs.mailDetailRegion.appendChild(t ? buildMailDetail(t, !same) : mailEmpty());
      });
      if (same) pane.scrollTop = top;
      else if (lastMailDetailId !== (t ? t.id : null)) pane.scrollTop = 0;
      lastMailDetailId = t ? t.id : null;
      placeConnect();
      updateSheetNav();
    }

    function mailEmpty() {
      var w = el('div', 'd-wrap d-empty');
      var h = el('h2', 'd-h');
      if (!state.loaded) {
        h.appendChild(document.createTextNode('메일함을'));
        h.appendChild(el('b', '', '불러오고 있습니다.'));
        w.appendChild(h);
        return w;
      }
      if ((state.data.threads || []).length) {
        h.appendChild(document.createTextNode('지금 답장할'));
        h.appendChild(el('b', '', '메일이 없습니다.'));
        w.appendChild(h);
        w.appendChild(el('p', 'd-lead', '회신을 기다리는 메일과 처리한 메일은 왼쪽 아래 묶음에서 다시 볼 수 있습니다.'));
      } else {
        h.appendChild(document.createTextNode('새 메일이 오면'));
        h.appendChild(el('b', '', '여기서 바로 답장합니다.'));
        w.appendChild(h);
        w.appendChild(el('p', 'd-lead', '솔리오가 답장할 메일을 먼저 골라 초안까지 써 둡니다.'));
      }
      return w;
    }

    function draftFor(t) {
      if (!t || t.sentQuoteReply === true) return '';
      var b = getThreadBucket(t);
      if (b !== 'action' && b !== 'review') return '';
      var q = currentThreadQuote(t);
      return String((q && q.replyDraft) || t.replyDraft || '');
    }

    function buildMailDetail(t, entering) {
      var bucket = getThreadBucket(t);
      var isAction = bucket === 'action';
      var isReview = bucket === 'review';
      var work = isAction || isReview;
      var busy = state.busyCount > 0;
      var w = el('div', 'd-wrap' + (entering ? ' enter' : ''));

      var k = el('p', 'd-k');
      var stepLabel = rowStatusLabel(t);
      k.appendChild(el('span', isAction ? 'on' : '', stepLabel));
      if (t.kind === 'quote' && stepLabel !== '견적 필요') k.appendChild(el('span', '', '견적 문의'));
      if (t.boxLabel) k.appendChild(el('span', '', t.boxLabel));
      var when = fmtWhen(t.lastAt);
      if (when) k.appendChild(el('span', 'n', when));
      w.appendChild(k);
      w.appendChild(el('h2', 'd-h', t.subject || '(제목 없음)'));
      if (t.reason) w.appendChild(el('p', 'd-lead', t.reason));

      if (work && t.request) {
        var reqSec = el('section', 'd-sec');
        reqSec.appendChild(secHead(isReview ? '확인할 내용' : requestHeading(t)));
        reqSec.appendChild(el('blockquote', 'd-quote', t.request));
        w.appendChild(reqSec);
        var facts = t.quoteRequest;
        if (facts && t.kind === 'quote') {
          var asked = t.asked || [];
          // 초안이 묻는 조건만 찾지 못했다고 적는다. 나머지는 메일이나 첨부에 적혀 있을 수 있고, 납품 범위는 제목에라도 적혀 있어 원문을 보게 한다.
          var condition = function (name, key, value, cls) {
            if (value) return [name, value, cls];
            return [name, key !== 'scope' && asked.indexOf(key) >= 0 ? '찾지 못했습니다' : '원문에서 확인', 'muted'];
          };
          var revisions = Number.isInteger(facts.revisions) ? facts.revisions + '회' : '';
          // 조건이 모두 빠졌거나, 읽은 값도 빠진 조건도 없으면 줄마다 같은 말이 되풀이되므로 제목 옆 한 줄로 줄인다.
          var known = facts.scope || facts.quantity || revisions || facts.deadline;
          var rows = asked.length < (t.withoutDrafts ? 3 : 4) && (known || asked.length) ? [
            condition('납품 범위', 'scope', facts.scope),
            condition('수량', 'quantity', facts.quantity ? String(facts.quantity) + (facts.unit || '') : '', 'n'),
            revisions || !t.withoutDrafts ? condition('수정', 'revisions', revisions, 'n') : null,
            condition('납기', 'deadline', facts.deadline ? (facts.deadlineIsLimit === true ? facts.deadline + '까지 납품' : '희망 ' + facts.deadline) : '')
          ].filter(Boolean) : [];
          var caution = Boolean(facts.review || !facts.scope || !facts.quantity);
          if (rows.length || caution) {
            var factSec = el('section', 'd-sec');
            factSec.appendChild(secHead('솔리오가 읽은 조건', rows.length ? '' : asked.length ? '메일에서 조건을 찾지 못했습니다' : '정확한 값을 읽지 못했습니다'));
            if (rows.length) factSec.appendChild(tabRows(rows));
            if (caution) factSec.appendChild(el('p', 'd-note warn', '금액은 원문에서 조건을 한 번 더 확인한 뒤 정합니다.'));
            w.appendChild(factSec);
          }
        }
      }

      var shownDraft = draftFor(t);
      var latestQuote = work ? currentThreadQuote(t) : null;
      if ((isAction || (isReview && shownDraft)) && t.sentQuoteReply !== true) {
        var draftSec = el('section', 'd-sec');
        draftSec.appendChild(secHead('답장 초안', latestQuote && latestQuote.replyDraft ? '저장한 견적 기준' : ''));
        var box = el('div', 'd-draft');
        box.appendChild(el('div', shownDraft ? 'd-txt' : 'd-txt muted', shownDraft || '아직 준비된 답장 초안이 없습니다.'));
        var bar = el('div', 'd-bar');
        bar.appendChild(el('span', 'd-hint', '보내기는 메일함에서 직접 합니다.'));
        if (shownDraft) {
          var copyBtn = el('button', 'btn s');
          copyBtn.type = 'button';
          copyBtn.setAttribute('data-fk', 'copy');
          copyBtn.appendChild(document.createTextNode('초안 복사'));
          copyBtn.addEventListener('click', function () { copyText(shownDraft, copyBtn, '초안을 복사했습니다.'); });
          bar.appendChild(copyBtn);
        }
        box.appendChild(bar);
        draftSec.appendChild(box);
        w.appendChild(draftSec);
      }

      var act = el('div', 'd-btns actions');
      var primaryLabel = '';
      function addBtn(label, cls, fk, fn, primary) {
        var b = el('button', cls, label);
        b.type = 'button';
        b.disabled = busy;
        b.setAttribute('data-fk', fk);
        if (primary) {
          b.setAttribute('data-primary', '');
          primaryLabel = label;
        }
        b.addEventListener('click', fn);
        act.appendChild(b);
        return b;
      }
      var canQuote = t.kind === 'quote' && t.sentQuoteReply !== true;
      if (isAction) {
        if (canQuote) {
          addBtn('견적 작성', 'go', 'quote', function () { openQuoteForThread(t); }, true);
          addBtn('완료 표시', '', 'mark', function () { markThread(t); });
        } else {
          addBtn('완료 표시', 'go', 'mark', function () { markThread(t); }, true);
        }
        addBtn('직원에게 넘기기', '', 'handoff', function () { openHandoffForThread(t); });
      } else if (isReview) {
        addBtn('다시 열기', 'primary', 'reopen', function () { reopenThread(t); }, true);
        addBtn('완료 표시', '', 'mark', function () { markThread(t); });
        if (canQuote) addBtn('견적 작성', '', 'quote', function () { openQuoteForThread(t); });
        addBtn('직원에게 넘기기', '', 'handoff', function () { openHandoffForThread(t); });
      } else {
        addBtn('다시 열기', 'primary', 'reopen', function () { reopenThread(t); }, true);
      }
      w.appendChild(act);
      var orig = el('div', 'd-btns d-orig actions');
      var choicePanel = appendOriginalControls(orig, t, 'mail');
      if (orig.firstChild) w.appendChild(orig);
      if (choicePanel) w.appendChild(choicePanel);
      w.appendChild(helpLine([
        primaryLabel ? [['Ctrl', 'Enter'], primaryLabel] : null,
        work ? [['E'], '완료 표시'] : null,
        shownDraft ? [['C'], '초안 복사'] : null,
        [['J', 'K'], '다음과 이전 메일']
      ]));

      var det = el('details', '');
      det.open = Boolean(state.openEvidence[t.id]);
      det.addEventListener('toggle', function () { state.openEvidence[t.id] = det.open; });
      det.appendChild(el('summary', '', '검토 근거 보기'));
      if (t.boxLabel) det.appendChild(el('p', 'muted', '메일함: ' + t.boxLabel));
      if (t.reason) det.appendChild(el('p', 'muted', '이렇게 분류한 까닭: ' + t.reason));
      if (t.reading && !t.reading.complete) {
        det.appendChild(el('p', 'muted', t.reading.source === 'snippet'
          ? '메일 미리보기만 확인했습니다. 견적을 작성하기 전에 원문을 열어 주세요.'
          : t.reading.reason || '견적을 작성하기 전에 메일 원문을 확인해 주세요.'));
      }
      if (getThreadExcerpt(t)) det.appendChild(el('p', '', '검토 근거: ' + getThreadExcerpt(t)));
      if (latestQuote) {
        det.appendChild(el('p', 'muted', '최근 견적: ' + latestQuote.title + ', 합계 ' + formatTotal(latestQuote.total)));
      }
      w.appendChild(det);
      return w;
    }

    function markThread(t) {
      if (!t || isLocked()) return;
      var id = t.id;
      var next = neighbourId(id);
      var wasSelected = state.selectedThreadId === id;
      var before = normalizeThreadStatus(t);
      var review = before === 'review';
      runAction('mark', { threadId: id, evidenceId: t.evidenceId }, review ? '완료로 표시했습니다. 처리한 메일에서 다시 열 수 있습니다.' : '완료로 표시했습니다.', false, review ? null : {
        undo: function () { undoMark(id, before); }
      }).then(function (ok) {
        if (ok && wasSelected && state.selectedThreadId === id && next !== id) {
          state.selectedThreadId = next;
          revealThreadBucket(next);
          renderThreadsList();
          renderMailDetail();
        }
      });
    }

    function undoMark(id, before) {
      var t = findThread(id);
      if (!t || isLocked()) return;
      runAction('reopen', { threadId: id, evidenceId: t.evidenceId }, before === 'reply' ? '되돌렸습니다. 답장할 메일로 돌아왔습니다.' : '답장할 메일로 다시 열었습니다.', false).then(function (ok) {
        if (ok) selectThread(id);
      });
    }

    function reopenThread(t) {
      if (!t || isLocked()) return;
      runAction('reopen', { threadId: t.id, evidenceId: t.evidenceId }, '답장할 메일로 다시 열었습니다.', false);
    }

    function selectThread(id, opts) {
      opts = opts || {};
      var t = listedThread(id);
      if (!t) return;
      var bucket = getThreadBucket(t);
      if (bucket !== 'action') state.openBuckets[bucket] = true;
      if (state.activeTab !== 'mail') {
        state.activeTab = 'mail';
        state.sheet = false;
        closeCtx();
        syncTabVisibility();
        renderTopRegion();
      }
      var changed = state.selectedThreadId !== id;
      state.selectedThreadId = id;
      renderThreadsList();
      if (changed || !refs.mailDetailRegion.firstChild) renderMailDetail();
      revealCurrent('mail');
      if (opts.open) setSheet(true);
      updateSheetNav();
    }

    function mailMenu(id) {
      var t = listedThread(id);
      if (!t) return [];
      var bucket = getThreadBucket(t);
      var work = bucket === 'action' || bucket === 'review';
      var busy = isLocked();
      var items = [{ label: '열기', run: function () { selectThread(id, { open: true }); } }];
      if (work && t.kind === 'quote' && t.sentQuoteReply !== true) {
        items.push({ label: '견적 작성', disabled: busy, run: function () { var cur = findThread(id); if (cur) openQuoteForThread(cur); } });
      }
      if (work) items.push({ label: '완료 표시', key: 'E', disabled: busy, run: function () { markThread(findThread(id)); } });
      if (bucket !== 'action') items.push({ label: '다시 열기', disabled: busy, run: function () { reopenThread(findThread(id)); } });
      if (work) items.push({ label: '직원에게 넘기기', disabled: busy, run: function () { var cur = findThread(id); if (cur) openHandoffForThread(cur); } });
      var draft = draftFor(t);
      if (draft) {
        items.push({ sep: true });
        items.push({ label: '초안 복사', key: 'C', run: function () { copyText(draftFor(findThread(id)) || draft, null, '초안을 복사했습니다.'); } });
      }
      return items;
    }

    function renderBoxesList() {
      var pane = refs.connList;
      var top = pane.scrollTop;
      keepFocus(refs.boxesListRegion, function () {
        clearNode(refs.boxesListRegion);
        buildBoxList(refs.boxesListRegion);
      });
      pane.scrollTop = top;
      renderBoxDetail();
      updateSheetNav();
    }

    function buildBoxList(R) {
      var boxes = state.data.boxes || [];
      R.appendChild(el('p', 't-k', '메일 연결'));
      if (boxes.length) sayLines(R, '메일함 ' + boxes.length + '곳이', '연결되어 있습니다.');
      else sayLines(R, '아직 연결된', '메일함이 없습니다.');
      R.appendChild(el('p', 't-tail', isDemoMode() ? '예시 계정입니다. 실제 메일함과 연결되지 않습니다.' : '원본 메일함은 읽기만 하고 바꾸거나 지우지 않습니다.'));
      var ul = el('ul', 't-list');
      boxes.forEach(function (box) { ul.appendChild(boxRow(box)); });
      var addItem = el('li', 't-item');
      var add = el('button', 't-row');
      add.type = 'button';
      add.setAttribute('data-row-key', 'b:new');
      add.setAttribute('data-fk', 'row:b:new');
      if (!state.selectedBoxId) add.setAttribute('aria-current', 'true');
      var addMain = el('span', 't-main');
      var addLabel = el('span', 't-add');
      addLabel.appendChild(icon('plus'));
      addLabel.appendChild(document.createTextNode('새 메일함 연결'));
      addMain.appendChild(addLabel);
      add.appendChild(addMain);
      add.addEventListener('click', function () { selectBox(null, { open: true }); });
      addItem.appendChild(add);
      ul.appendChild(addItem);
      R.appendChild(ul);
    }

    function boxRow(box) {
      var providerName = PROVIDER_LABELS[box.provider] || '메일 서비스';
      var bad = /^(error|failed)$/i.test(String(box.phase || '').trim());
      var li = el('li', 't-item' + (bad ? ' late' : ''));
      var b = el('button', 't-row');
      b.type = 'button';
      b.setAttribute('data-row-key', 'b:' + box.id);
      b.setAttribute('data-fk', 'row:b:' + box.id);
      b.dataset.boxSelect = String(box.id);
      if (state.selectedBoxId === box.id) b.setAttribute('aria-current', 'true');
      var main = el('span', 't-main');
      main.appendChild(el('span', 't-t', box.label || providerName));
      var d = el('span', 't-d');
      d.appendChild(el('em', '', phaseLabel(box.phase)));
      d.appendChild(document.createTextNode(providerName + (isDemoMode() ? ' 예시 계정' : '')));
      main.appendChild(d);
      b.appendChild(main);
      b.appendChild(el('span', 't-meta', shortTime(box.completedAt)));
      b.addEventListener('click', function () { selectBox(box.id, { open: true }); });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        var at = menuPoint(e, b);
        selectBox(box.id);
        openCtx(at.x, at.y, [
          { label: '열기', run: function () { selectBox(box.id, { open: true }); } },
          { label: '연결 해제', disabled: isDemoMode() || isLocked(), run: function () { askDisconnect(box.id); } }
        ], 'row:b:' + box.id);
      });
      li.appendChild(b);
      return li;
    }

    function selectBox(id, opts) {
      opts = opts || {};
      var changed = state.selectedBoxId !== (id || null);
      state.selectedBoxId = id || null;
      if (state.confirmDisconnectBoxId && state.confirmDisconnectBoxId !== id) state.confirmDisconnectBoxId = null;
      if (state.activeTab !== 'connections') {
        state.activeTab = 'connections';
        state.sheet = false;
        closeCtx();
        syncTabVisibility();
        renderTopRegion();
      }
      renderBoxesList();
      if (changed) refs.connDetail.scrollTop = 0;
      revealCurrent('connections');
      if (opts.open) setSheet(true);
    }

    function askDisconnect(id) {
      if (isDemoMode() || isLocked()) return;
      state.selectedBoxId = id;
      state.confirmDisconnectBoxId = id;
      if (state.activeTab !== 'connections') {
        state.activeTab = 'connections';
        state.sheet = false;
        syncTabVisibility();
        renderTopRegion();
      }
      renderBoxesList();
      setSheet(true);
      var cancelBtn = findByData(refs.connDetail, 'data-cancel-disconnect', String(id));
      if (cancelBtn) cancelBtn.focus();
    }

    function renderBoxDetail() {
      var box = null;
      (state.data.boxes || []).forEach(function (b) { if (b.id === state.selectedBoxId) box = b; });
      keepFocus(refs.boxDetailRegion, function () {
        clearNode(refs.boxDetailRegion);
        if (box) refs.boxDetailRegion.appendChild(buildBoxDetail(box));
      });
      placeConnect();
    }

    function buildBoxDetail(box) {
      var providerName = PROVIDER_LABELS[box.provider] || '메일 서비스';
      var bad = /^(error|failed)$/i.test(String(box.phase || '').trim());
      var w = el('div', 'd-wrap');
      var k = el('p', 'd-k');
      k.appendChild(el('span', bad ? 'late' : 'on', phaseLabel(box.phase)));
      k.appendChild(el('span', '', providerName));
      if (isDemoMode()) k.appendChild(el('span', '', '예시 계정'));
      w.appendChild(k);
      w.appendChild(el('h2', 'd-h', box.label || providerName));
      w.appendChild(el('p', 'd-lead', isDemoMode()
        ? '예시 계정이라 실제 메일함과 연결되지 않습니다.'
        : '이 메일함을 읽기만 합니다. 원본 메일은 메일 서비스에 그대로 남습니다.'));
      var sec = el('section', 'd-sec');
      sec.appendChild(secHead('연결 상태'));
      sec.appendChild(tabRows([
        ['상태', phaseLabel(box.phase)],
        ['마지막 전체 확인', formatKoreanTime(box.completedAt) || '아직 없음'],
        Number.isInteger(box.checked) && box.checked >= 0 ? ['확인한 항목', box.checked + '개', 'n'] : null,
        box.detail ? ['읽은 범위', box.detail] : null,
        box.connectionNote && box.connectionNote !== box.detail ? ['안내', box.connectionNote] : null
      ]));
      w.appendChild(sec);
      var act = el('div', 'd-btns actions');
      var ask = el('button', 'danger', '연결 해제');
      ask.type = 'button';
      ask.setAttribute('data-fk', 'disconnect');
      ask.disabled = isDemoMode() || isLocked();
      ask.addEventListener('click', function () { askDisconnect(box.id); });
      act.appendChild(ask);
      w.appendChild(act);
      if (!isDemoMode() && state.confirmDisconnectBoxId === box.id) {
        w.appendChild(buildDisconnectConfirm(box, providerName));
      }
      return w;
    }

    function guardExplicitActivation(btn) {
      var repeatBlocked = false;
      var spaceArmed = false;
      function clearRepeatBlock() {
        repeatBlocked = false;
      }
      btn.addEventListener('pointerdown', clearRepeatBlock);
      btn.addEventListener('mousedown', clearRepeatBlock);
      btn.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (e.repeat) {
            repeatBlocked = true;
            e.preventDefault();
            Promise.resolve().then(clearRepeatBlock);
            return;
          }
          repeatBlocked = false;
          if (e.key === ' ' || e.key === 'Spacebar') {
            spaceArmed = true;
          }
        }
      });
      btn.addEventListener('keyup', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          if (e.key === ' ' || e.key === 'Spacebar') {
            if (!spaceArmed) {
              repeatBlocked = true;
              e.preventDefault();
              Promise.resolve().then(clearRepeatBlock);
              return;
            }
            spaceArmed = false;
          }
          repeatBlocked = false;
        }
      });
      btn.addEventListener('blur', function () {
        repeatBlocked = false;
        spaceArmed = false;
      });
      return function (e) {
        if (repeatBlocked && (!e || e.detail === 0)) {
          repeatBlocked = false;
          if (e) e.preventDefault();
          return true;
        }
        return false;
      };
    }

    function buildDisconnectConfirm(box, providerName) {
      var confirmBox = el('div', 'notice');
      var noticeId = 'disconnect-notice-' + String(box.id).replace(/[^a-zA-Z0-9_-]/g, '_');
      var confirmNotice = el(
        'p',
        '',
        (box.label || providerName) +
          ' 메일함을 솔리오에서 연결 해제할까요? 이 PC에 저장한 이 메일함의 문의, 견적, 인계 기록과 여기서 기억한 가격표가 지워집니다. 원본 메일은 메일 서비스에 남습니다.'
      );
      confirmNotice.id = noticeId;
      confirmBox.setAttribute('role', 'group');
      confirmBox.setAttribute('aria-labelledby', noticeId);
      confirmBox.appendChild(confirmNotice);
      var confirmActions = el('div', 'actions');
      var confirmYes = el('button', 'danger', '연결 해제 확인');
      confirmYes.type = 'button';
      confirmYes.dataset.confirmDisconnect = String(box.id);
      confirmYes.setAttribute('aria-describedby', noticeId);
      confirmYes.disabled = isLocked();
      var confirmNo = el('button', '', '취소');
      confirmNo.type = 'button';
      confirmNo.dataset.cancelDisconnect = String(box.id);
      confirmNo.disabled = Boolean(isLocked());
      var ignoreConfirmRepeatClick = guardExplicitActivation(confirmYes);
      confirmYes.addEventListener('click', function (e) {
        if (ignoreConfirmRepeatClick(e)) return;
        if (isLocked()) return;
        var targetId = box.id;
        confirmYes.disabled = true;
        confirmNo.disabled = true;
        runAction('disconnect', { id: targetId, confirm: true }, '메일함 연결을 해제했습니다. 원본 메일함은 그대로 있습니다.', false).then(function (ok) {
          if (ok) {
            state.confirmDisconnectBoxId = null;
            if (state.selectedBoxId === targetId) {
              state.selectedBoxId = null;
            }
          }
          renderBoxesList();
        });
      });
      var ignoreCancelRepeatClick = guardExplicitActivation(confirmNo);
      confirmNo.addEventListener('click', function (e) {
        if (ignoreCancelRepeatClick(e)) return;
        if (isLocked()) return;
        state.confirmDisconnectBoxId = null;
        renderBoxesList();
        var backBtn = findByData(refs.connDetail, 'data-fk', 'disconnect');
        if (backBtn && !backBtn.disabled) backBtn.focus();
      });
      confirmActions.appendChild(confirmYes);
      confirmActions.appendChild(confirmNo);
      confirmBox.appendChild(confirmActions);
      return confirmBox;
    }

    function renderBoxConnectHeaderAndButtons() {
      var cap = state.data.capabilities;
      clearNode(refs.boxConnectHeader);
      var k = el('p', 'd-k');
      k.appendChild(el('span', 'on', '메일함 연결'));
      if (isDemoMode()) k.appendChild(el('span', '', '예시 화면'));
      refs.boxConnectHeader.appendChild(k);
      refs.boxConnectHeader.appendChild(el('h2', 'd-h', '쓰는 메일을 고릅니다.'));
      var lead = isDemoMode()
        ? '실제 연결은 PC 솔리오의 견적 비서에서 합니다. 여기서는 연결 방법만 미리 봅니다.'
        : (!cap.connect
          ? '이 앱에는 아직 메일 연결 설정이 없습니다.'
          : '고른 메일함을 읽기만 합니다. 원본 메일은 바꾸거나 지우지 않습니다.');
      refs.boxConnectHeader.appendChild(el('p', 'd-lead', lead));
      if (cap.connectionNote && (isDemoMode() || state.connectForm.provider !== 'gmail' || cap.connectionNote !== '네이버는 IMAP 앱 비밀번호로 연결해요. Gmail과 Outlook은 솔리오 전용 앱 연결 설정이 필요해요.')) {
        refs.boxConnectHeader.appendChild(el('p', 'notice', cap.connectionNote));
      }

      var providers = cap.providers || PROVIDERS;
      if (providers.indexOf(state.connectForm.provider) === -1 && providers.length > 0) {
        state.connectForm.provider = providers[0];
      }
      // 처음 고른 서비스는 연결할 수 있는 첫 서비스로 둔다. 회원이 고른 뒤에는 바꾸지 않는다(0.5.8 Fable — 공개 빌드는 네이버만 준비돼 있다).
      if (!state.connectForm.chosen && !isDemoMode() && cap.readyProviders.length && cap.readyProviders.indexOf(state.connectForm.provider) === -1) {
        state.connectForm.provider = cap.readyProviders[0];
      }

      keepFocus(refs.boxConnectProviderRow, function () {
        clearNode(refs.boxConnectProviderRow);
        for (var i = 0; i < providers.length; i++) {
          (function (prov) {
            var isReady = Boolean(cap.connect && cap.readyProviders.indexOf(prov) !== -1);
            var label = (PROVIDER_LABELS[prov] || '메일 서비스') + (isDemoMode() || isReady ? '' : (prov === 'gmail' ? ' (연결 준비)' : ' (준비 중)'));
            var on = state.connectForm.provider === prov;
            var btn = el('button', on ? 'selected' : '', label);
            btn.type = 'button';
            btn.dataset.provider = prov;
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
            btn.setAttribute('data-fk', 'prov:' + prov);
            btn.addEventListener('click', function () {
              state.connectForm.chosen = true;
              if (state.connectForm.provider !== prov) {
                state.connectForm.provider = prov;
                state.connectForm.password = '';
                renderBoxConnectHeaderAndButtons();
                renderBoxConnectBody();
              }
              var focusedBtn = refs.boxConnectProviderRow.querySelector('button[data-provider="' + prov + '"]');
              if (focusedBtn) focusedBtn.focus();
            });
            refs.boxConnectProviderRow.appendChild(btn);
          })(providers[i]);
        }
      });
      syncInteractiveLocks();
    }

    function renderBoxConnectBody() {
      clearNode(refs.boxConnectBody);
      refs.naverPasswordInput = null;
      refs.connectSubmitBtn = null;
      state.renderedConnectKey = getConnectRenderKey();

      var prov = state.connectForm.provider;
      var cap = state.data.capabilities;
      var isReady = Boolean(cap.connect && cap.readyProviders.indexOf(prov) !== -1);
      var providerTitle = PROVIDER_LABELS[prov] || '메일 서비스';

      function submitRow(label, disabled) {
        var row = el('div', 'd-btns actions');
        var btn = el('button', 'go', label);
        btn.type = 'button';
        btn.disabled = Boolean(disabled);
        btn.setAttribute('data-primary', '');
        btn.setAttribute('data-fk', 'connect');
        row.appendChild(btn);
        refs.boxConnectBody.appendChild(row);
        refs.connectSubmitBtn = btn;
        return btn;
      }

      if (isDemoMode()) {
        var demoGuides = {
          gmail: '아직 Gmail을 연결하지 않아 예시 문의가 보입니다. 새 PC라면 먼저 견적 비서 창을 닫고 ‘오늘’ 화면의 ‘사업 점검’ 안 ‘새 PC에서 Gmail 연결 준비’에서 ‘설정 파일 선택’을 하세요. 그다음 견적 비서에서 Gmail을 선택해 따로 동의하세요.',
          naver: '네이버 메일 환경설정에서 IMAP을 켜고, 앱 비밀번호는 네이버ID 보안설정의 2단계 인증 관리에서 발급하세요. PC의 솔리오에서 견적 비서를 열고 메일 연결에 주소와 앱 비밀번호를 넣으면 됩니다.',
          outlook: 'PC의 솔리오에서 견적 비서를 열고 메일 연결을 고르세요. 브라우저에서 Microsoft 계정에 로그인해 메일 읽기를 허용하면 연결됩니다.'
        };
        refs.boxConnectBody.appendChild(
          el('p', 'd-note', demoGuides[prov] || 'PC의 솔리오에서 견적 비서를 열고 메일 연결을 고르세요.')
        );
        return;
      }

      if (prov === 'naver') {
        if (!hasLiveApi || !isReady) {
          refs.boxConnectBody.appendChild(
            el(
              'p',
              'd-note',
              '네이버 메일은 메일 환경설정에서 IMAP 사용을 켜고, 네이버ID 보안설정의 2단계 인증 관리에서 발급한 앱 비밀번호로 연결합니다. 연결 준비가 확인되기 전에는 앱 비밀번호 입력칸이 열리지 않습니다.'
            )
          );
          submitRow('네이버 메일함 연결', true);
          syncInteractiveLocks();
          return;
        }

        refs.boxConnectBody.appendChild(el(
          'p',
          'd-note',
          '메일 환경설정에서 IMAP을 켠 뒤, 로그인 비밀번호가 아니라 네이버ID 보안설정의 2단계 인증 관리에서 발급한 앱 비밀번호를 넣어 주세요. 연결을 누르면 비밀번호 칸은 바로 비워집니다.'
        ));

        var grid = el('div', 'grid');

        var addrField = el('label', 'field');
        addrField.appendChild(el('span', '', '네이버 메일 주소'));
        var addrInput = el('input', '');
        addrInput.type = 'email';
        addrInput.name = 'address';
        addrInput.placeholder = 'example@naver.com'; // 공개허용: 주소 입력 형식을 보여 주는 예시 자리표시자.
        addrInput.autocomplete = 'off';
        addrInput.value = state.connectForm.address;
        addrInput.addEventListener('input', function () {
          state.connectForm.address = addrInput.value;
        });
        addrField.appendChild(addrInput);
        grid.appendChild(addrField);

        var pwField = el('label', 'field');
        pwField.appendChild(el('span', '', '네이버 앱 비밀번호'));
        var pwInput = el('input', '');
        pwInput.type = 'password';
        pwInput.name = 'password';
        pwInput.placeholder = '앱 비밀번호';
        pwInput.autocomplete = 'new-password';
        pwInput.value = state.connectForm.password;
        pwInput.addEventListener('input', function () {
          state.connectForm.password = pwInput.value;
        });
        pwField.appendChild(pwInput);
        grid.appendChild(pwField);

        refs.naverPasswordInput = pwInput;
        refs.boxConnectBody.appendChild(grid);

        var naverBtn = submitRow('네이버 메일함 연결', false);
        naverBtn.addEventListener('click', function () {
          var address = String(state.connectForm.address || '').trim();
          var password = String(state.connectForm.password || '');
          if (!address || !password) {
            setNotice('네이버 메일 주소와 앱 비밀번호를 모두 넣어 주세요.', true);
            return;
          }
          var payload = {
            provider: 'naver',
            address: address,
            password: password
          };
          state.connectForm.password = '';
          pwInput.value = '';
          runAction('connect', payload, '네이버 메일함을 연결했습니다.', false);
        });
      } else {
        if (!isReady && prov === 'gmail') {
          if (!isDemoMode()) refs.boxConnectBody.appendChild(el('strong', '', "새 PC 연결 준비 순서"));
          refs.boxConnectBody.appendChild((function () {
            var list = el('ol', '', '');
            Object.assign(list.style, { listStyle: 'none', margin: '0.75rem 0', padding: '0', maxWidth: '44rem' });
            [
              "솔리오 데스크톱 앱에서 견적 비서 창을 닫고 ‘오늘’ 화면의 ‘사업 점검’을 누릅니다.",
              "‘새 PC에서 Gmail 연결 준비’에서 ‘설정 파일 선택’을 눌러 PC 소유자가 Google에서 직접 발급받은 데스크톱 앱용 설정 파일이나 기존 솔리오 메일 설정 파일 중 하나를 고릅니다.",
              "설정 파일을 저장해도 메일은 열리지 않습니다. 다시 견적 비서에서 ‘메일 연결’을 눌러 Gmail을 고르고 별도로 동의합니다."
            ].forEach(function (text, i) {
              var item = el('li', '', '');
              var copy = el('span', '', '');
              Object.assign(item.style, { display: 'grid', gridTemplateColumns: '2rem minmax(0, 1fr)', gap: '0.5rem', margin: '0 0 0.65rem' });
              text.split(/(‘[^’]+’)/).filter(Boolean).forEach(function (part) {
                copy.appendChild(el(part.charAt(0) === '‘' ? 'strong' : 'span', '', part));
              });
              item.appendChild(el('strong', '', '0' + (i + 1)));
              item.appendChild(copy);
              list.appendChild(item);
            });
            return list;
          })());
          refs.boxConnectBody.appendChild(el('p', 'd-note', '파일이 없으면 설정 담당자에게 도움을 요청하세요. 비밀번호와 설정 파일은 보내지 마세요.'));
        } else if (!isReady) {
          var vendor = prov === 'outlook' ? 'Microsoft' : providerTitle;
          refs.boxConnectBody.appendChild(
            el(
              'p',
              'd-note',
              providerTitle + ' 연결은 ' + vendor + ' 앱 등록이 끝나야 쓸 수 있습니다. 등록이 끝나면 브라우저 로그인으로 읽기 전용 연결을 합니다.'
            )
          );
        } else {
          refs.boxConnectBody.appendChild(
            el('p', 'd-note', providerTitle + ' 계정은 브라우저 로그인 창에서 인증해 연결합니다.')
          );
        }
        if (prov === 'gmail') {
          if (!isDemoMode()) refs.boxConnectBody.appendChild(el('strong', '', "읽는 메일함과 확인 범위"));
          refs.boxConnectBody.appendChild((function () {
            var group = el('div', '', '');
            [
              ["동의 직후", "자동 확인이 꺼져도 선택한 계정에서 보관한 메일과 스팸함, 휴지통을 포함해 기존 대화 본문까지 읽기 시작합니다."],
              ["5분마다 확인은 선택", "지원 업종(케이크 공방, 꽃집, 사진관, 주문제작)일 때 자동 확인을 따로 켜면 솔리오 앱이 실행되는 동안 연결된 메일함 전체를 확인합니다."],
              ["읽기 전용", "견적 비서는 메일을 보내거나 수정하거나 삭제하지 않습니다."]
            ].forEach(function (row, i) {
              var line = el('p', i ? 'd-note' : 'notice', '');
              var label = el('strong', '', row[0]);
              Object.assign(line.style, { display: 'block', margin: '0 0 0.75rem', maxWidth: '44rem' });
              Object.assign(label.style, { display: 'block', marginBottom: '0.2rem', fontSize: i ? '1em' : '1.08em' });
              line.appendChild(label);
              line.appendChild(el('span', '', row[1]));
              group.appendChild(line);
            });
            return group;
          })());
          refs.boxConnectBody.appendChild((function () {
            var warning = el('p', 'notice', "주문 전용 Gmail 연결을 권장합니다. Google 심사를 아직 제출하지 않아 미인증 앱 안내나 조직 차단이 뜨면 연결을 멈춰 주세요.");
            Object.assign(warning.style, { margin: '0.75rem 0', maxWidth: '44rem', fontWeight: '600' });
            return warning;
          })());
        }
        var oauthBtn = submitRow('브라우저에서 ' + providerTitle + ' 연결', !isReady);
        oauthBtn.addEventListener('click', function () {
          if (!state.data.capabilities.connect || state.data.capabilities.readyProviders.indexOf(prov) === -1) return;
          runAction('connect', { provider: prov }, providerTitle + ' 메일함을 연결했습니다.', false);
        });
      }

      syncInteractiveLocks();
    }

    function requestHeading(t) {
      return normalizeThreadStatus(t) === 'promise' ? '지킬 약속' : '손님 요청';
    }

    function isOpenQuoteThread(t) {
      var b = getThreadBucket(t);
      return b === 'action' || b === 'review';
    }

    function quoteThreadList() {
      return (state.data.threads || []).filter(function (t) {
        var b = getThreadBucket(t);
        return t.kind === 'quote' && (b === 'action' || b === 'review');
      });
    }

    function savedQuoteGroups(exclude) {
      var byThread = {};
      (state.data.quotes || []).forEach(function (q) {
        if (!q || !q.threadId || exclude[q.threadId]) return;
        (byThread[q.threadId] = byThread[q.threadId] || []).push(q);
      });
      return Object.keys(byThread).map(function (id) {
        var list = byThread[id].slice().sort(function (a, b) { return Number(b.version || 0) - Number(a.version || 0); });
        return { threadId: id, latest: list[0], count: list.length };
      }).sort(function (a, b) { return toMs(b.latest.createdAt) - toMs(a.latest.createdAt); });
    }

    function wonShort(val) {
      if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '합계 보류';
      return Number(val).toLocaleString('ko-KR') + '원';
    }

    function renderQuoteThreads() {
      var pane = refs.quoteList;
      var top = pane.scrollTop;
      keepFocus(pane, function () {
        clearNode(refs.quoteThreadsRegion);
        clearNode(refs.quoteSavedRegion);
        buildQuoteList();
      });
      pane.scrollTop = top;
      updateSheetNav();
    }

    function buildQuoteList() {
      var R = refs.quoteThreadsRegion;
      var list = quoteThreadList();
      var inList = {};
      list.forEach(function (t) { inList[t.id] = true; });
      var groups = savedQuoteGroups(inList);
      var viewingThread = state.quoteView === 'thread' && state.quoteThreadId;
      if (viewingThread && !inList[state.quoteThreadId] && !groups.some(function (g) { return g.threadId === state.quoteThreadId; })) {
        var shown = getShownQuoteThread(state.quoteThreadId);
        if (shown) {
          list.unshift(shown);
          inList[shown.id] = true;
        }
      }
      var open = list.filter(isOpenQuoteThread);
      var need = open.filter(function (t) { return t.sentQuoteReply !== true && !currentThreadQuote(t); }).length;
      R.appendChild(el('p', 't-k', '견적'));
      var many = open.length > 1;
      if (!list.length) sayLines(R, '견적 문의가 아직 없습니다.', '메일이 오면 여기 모입니다.');
      else if (!open.length) sayLines(R, '견적을 기다리는', '문의가 없습니다.');
      else if (!need) sayLines(R, '견적 문의 ' + open.length + '건', (many ? '모두 ' : '') + '견적을 만들었습니다.');
      else if (need === open.length) sayLines(R, '견적 문의 ' + open.length + '건이', (many ? '모두 ' : '') + '견적을 기다립니다.');
      else sayLines(R, '견적 문의 ' + open.length + '건 가운데', need + '건이 견적을 기다립니다.');
      if (list.length) {
        var ul = el('ul', 't-list');
        list.forEach(function (t) { ul.appendChild(quoteRow(t)); });
        R.appendChild(ul);
      } else if (state.data.hasMore) {
        R.appendChild(el('p', 't-quiet', '불러온 메일에는 견적 문의가 없습니다. 메일을 더 불러오면 다시 찾습니다.'));
      }
      if (state.data.hasMore) appendMore(R);

      if (!groups.length) return;
      var S = refs.quoteSavedRegion;
      var openSaved = typeof state.openSaved === 'boolean' ? state.openSaved : groups.some(function (g) {
        return (state.quoteView === 'orphan' && state.quoteOrphanId === g.threadId) || (state.quoteView === 'thread' && state.quoteThreadId === g.threadId);
      });
      var aux = el('div', 't-aux');
      var toggle = el('button', 't-more');
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', openSaved ? 'true' : 'false');
      toggle.setAttribute('data-fk', 'grp:saved');
      var label = el('span', '', '저장한 견적');
      label.appendChild(el('b', '', String(groups.length)));
      toggle.appendChild(label);
      toggle.appendChild(icon('down'));
      toggle.addEventListener('click', function () {
        state.openSaved = !openSaved;
        renderQuoteThreads();
      });
      aux.appendChild(toggle);
      if (openSaved) {
        var sub = el('ul', 't-list t-sub');
        groups.forEach(function (g) { sub.appendChild(savedRow(g)); });
        aux.appendChild(sub);
      }
      S.appendChild(aux);
    }

    function quoteRow(t) {
      var q = currentThreadQuote(t);
      var li = el('li', 't-item');
      var b = el('button', 't-row');
      b.type = 'button';
      b.setAttribute('data-row-key', 'q:' + t.id);
      b.setAttribute('data-fk', 'row:q:' + t.id);
      if (state.quoteView === 'thread' && state.quoteThreadId === t.id) b.setAttribute('aria-current', 'true');
      var main = el('span', 't-main');
      main.appendChild(el('span', 't-t', t.subject || '(제목 없음)'));
      var d = el('span', 't-d');
      var stillOpen = isOpenQuoteThread(t);
      d.appendChild(el('em', '', q ? '견적 저장됨' : (t.sentQuoteReply === true ? '답장 보냄' : (stillOpen ? '견적 필요' : threadStatusLabel(t)))));
      d.appendChild(document.createTextNode((stillOpen ? t.request : t.reason) || t.reason || ''));
      main.appendChild(d);
      b.appendChild(main);
      b.appendChild(el('span', 't-meta', q ? wonShort(q.total) : shortTime(t.lastAt)));
      b.addEventListener('click', function () {
        var cur = getShownQuoteThread(t.id) || t;
        openQuoteForThread(cur);
      });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        var at = menuPoint(e, b);
        openCtx(at.x, at.y, [
          { label: '열기', run: function () { openQuoteForThread(getShownQuoteThread(t.id) || t); } },
          { label: '답장할 메일에서 보기', disabled: !listedThread(t.id), run: function () { selectThread(t.id, { open: true }); } },
          { label: '직원에게 넘기기', disabled: isLocked(), run: function () { openHandoffForThread(getShownQuoteThread(t.id) || t); } }
        ], 'row:q:' + t.id);
      });
      li.appendChild(b);
      return li;
    }

    function savedRow(g) {
      var q = g.latest;
      var li = el('li', 't-item');
      var b = el('button', 't-row');
      b.type = 'button';
      b.setAttribute('data-row-key', 's:' + g.threadId);
      b.setAttribute('data-fk', 'row:s:' + g.threadId);
      var on = (state.quoteView === 'orphan' && state.quoteOrphanId === g.threadId) || (state.quoteView === 'thread' && state.quoteThreadId === g.threadId);
      if (on) b.setAttribute('aria-current', 'true');
      var main = el('span', 't-main');
      main.appendChild(el('span', 't-t', q.title || '견적 초안'));
      var d = el('span', 't-d');
      if ((q.version || 1) > 1) d.appendChild(el('em', '', (q.version - 1) + '번 고침'));
      d.appendChild(document.createTextNode(q.subject || ''));
      main.appendChild(d);
      b.appendChild(main);
      b.appendChild(el('span', 't-meta', wonShort(q.total)));
      b.addEventListener('click', function () { openSavedQuote(g.threadId); });
      li.appendChild(b);
      return li;
    }

    function applyJobToQuoteForm(job) {
      if (!state.quoteThreadId || state.quoteView !== 'thread') {
        setNotice('먼저 왼쪽에서 견적 문의를 골라 주세요.', true);
        return;
      }
      var form = ensureQuoteForm(state.quoteThreadId);
      form.referenceId = job.id;
      form.buildMinutes = job.buildMinutes !== undefined && job.buildMinutes !== null ? String(job.buildMinutes) : '';
      form.revisionMinutes = job.revisionMinutes !== undefined && job.revisionMinutes !== null ? String(job.revisionMinutes) : '';
      form.directCost = job.directCost !== undefined && job.directCost !== null ? String(job.directCost) : '';
      form.subcontractCost = job.subcontractCost !== undefined && job.subcontractCost !== null ? String(job.subcontractCost) : '';
      renderQuoteJobs();
      renderQuoteFormHeader();
      renderQuoteFormFields();
      showToast('지난 작업의 개당 시간과 비용을 채웠습니다.');
    }

    function jobSummary(job) {
      var parts = [];
      if (job.scope) parts.push(job.scope);
      if (job.deadline) parts.push('당시 납기 ' + job.deadline);
      if (job.terms) parts.push('당시 조건 ' + job.terms);
      if (job.quantity !== null && job.quantity !== undefined) parts.push('수량 ' + job.quantity);
      if (job.buildMinutes !== null && job.buildMinutes !== undefined) parts.push('개당 제작 ' + job.buildMinutes + '분');
      if (job.revisionMinutes !== null && job.revisionMinutes !== undefined) parts.push('개당 수정 ' + job.revisionMinutes + '분');
      if (job.directCost !== null && job.directCost !== undefined) parts.push('개당 생성비 ' + formatSubtotal(job.directCost));
      if (job.subcontractCost !== null && job.subcontractCost !== undefined) parts.push('개당 외주비 ' + formatSubtotal(job.subcontractCost));
      return parts.join(', ');
    }

    function renderQuoteJobs() {
      var R = refs.quoteJobsRegion;
      keepFocus(R, function () {
        clearNode(R);
        var head = secHead('지난 작업', '고르면 개당 시간과 비용을 그대로 가져옵니다');
        var headActions = el('div', 'actions');
        var toggleJobBtn = el('button', 'btn s' + (state.jobFormOpen ? ' selected' : ''), state.jobFormOpen ? '기록 입력 닫기' : '실제 작업 기록 추가');
        toggleJobBtn.type = 'button';
        toggleJobBtn.setAttribute('data-fk', 'job-toggle');
        toggleJobBtn.setAttribute('aria-expanded', state.jobFormOpen ? 'true' : 'false');
        toggleJobBtn.addEventListener('click', function () {
          state.jobFormOpen = !state.jobFormOpen;
          refs.jobFormSection.hidden = !state.jobFormOpen;
          if (state.jobFormOpen && !refs.jobFormSection.firstChild) {
            renderJobForm();
          }
          renderQuoteJobs();
          if (state.jobFormOpen) {
            var first = refs.jobFormSection.querySelector('input, select, textarea');
            if (first) first.focus();
          }
        });
        headActions.appendChild(toggleJobBtn);
        head.appendChild(headActions);
        R.appendChild(head);

        var jobs = state.data.jobs || [];
        var canFill = Boolean(state.quoteThreadId && state.quoteView === 'thread');
        var activeForm = canFill ? ensureQuoteForm(state.quoteThreadId) : null;
        var activeRefId = activeForm ? activeForm.referenceId : '';

        if (jobs.length === 0) {
          R.appendChild(el('p', 'd-note', '아직 저장한 작업 기록이 없습니다. 끝낸 작업 하나를 기록해 두면 다음 견적부터 바로 채웁니다.'));
          return;
        }
        for (var i = 0; i < jobs.length; i++) {
          (function (job) {
            var isSelected = Boolean(activeRefId && activeRefId === job.id);
            var row = el('div', 'j-row' + (isSelected ? ' on' : ''));
            var info = el('div', '');
            info.appendChild(el('b', '', job.title || '지난 작업'));
            info.appendChild(el('span', '', jobSummary(job)));
            row.appendChild(info);
            if (canFill) {
              var act = el('div', 'actions');
              if (isSelected) {
                var clearRefBtn = el('button', 'btn s', '해제');
                clearRefBtn.type = 'button';
                clearRefBtn.setAttribute('data-fk', 'job-clear:' + job.id);
                clearRefBtn.setAttribute('aria-label', (job.title || '지난 작업') + ' 선택 해제');
                clearRefBtn.addEventListener('click', function () {
                  activeForm.referenceId = '';
                  renderQuoteJobs();
                  renderQuoteFormHeader();
                });
                act.appendChild(clearRefBtn);
              } else {
                var pickBtn = el('button', 'btn s', '채우기');
                pickBtn.type = 'button';
                pickBtn.setAttribute('data-fk', 'job-fill:' + job.id);
                pickBtn.setAttribute('aria-label', (job.title || '지난 작업') + ' 기준으로 채우기');
                pickBtn.addEventListener('click', function () {
                  applyJobToQuoteForm(job);
                });
                act.appendChild(pickBtn);
              }
              row.appendChild(act);
            }
            R.appendChild(row);
          })(jobs[i]);
        }
      });
    }

    function makeBoundField(labelText, tagName, inputType, fieldName, holder, key, placeholder) {
      var wrap = el('label', 'field');
      wrap.appendChild(el('span', '', labelText));
      var control = el(tagName, '');
      if (tagName === 'input') {
        control.type = inputType || 'text';
        if (inputType === 'number') {
          control.min = '0';
          control.step = '1';
        }
      }
      if (tagName === 'textarea') {
        control.rows = 2;
      }
      control.name = fieldName;
      control.required = labelText.endsWith('*');
      if (fieldName === 'quantity' || fieldName === 'hourlyRate') control.min = '1';
      if (placeholder) {
        control.placeholder = placeholder;
      }
      control.value = holder[key] !== undefined && holder[key] !== null ? String(holder[key]) : '';
      control.addEventListener('input', function () {
        holder[key] = control.value;
      });
      wrap.appendChild(control);
      return { wrap: wrap, control: control };
    }

    function makeDateOrTextField(labelText, fieldName, holder, valueKey, modeKey, textPlaceholder) {
      var wrap = el('div', 'field');
      var topRow = el('div', 'row');
      topRow.appendChild(el('span', '', labelText));

      if (!holder[modeKey]) {
        var initVal = String(holder[valueKey] || '').trim();
        holder[modeKey] = (!initVal || isExactIsoDate(initVal)) ? 'exact' : 'text';
      }

      var modeSelect = el('select', '');
      modeSelect.name = fieldName + 'Mode';
      modeSelect.setAttribute('aria-label', labelText + ' 입력 방식');
      var modeItems = [
        { value: 'exact', label: '정확한 날짜 선택' },
        { value: 'text', label: '문구 직접 입력' },
        { value: 'undecided', label: '미정' }
      ];
      for (var i = 0; i < modeItems.length; i++) {
        var opt = el('option', '', modeItems[i].label);
        opt.value = modeItems[i].value;
        if (holder[modeKey] === modeItems[i].value) {
          opt.selected = true;
        }
        modeSelect.appendChild(opt);
      }
      topRow.appendChild(modeSelect);
      wrap.appendChild(topRow);

      var inputSlot = el('div', '');
      var stateNote = el('span', 'muted', '');
      wrap.appendChild(inputSlot);
      wrap.appendChild(stateNote);

      function syncStateNote() {
        var mode = holder[modeKey];
        var val = String(holder[valueKey] || '').trim();
        if (mode === 'undecided') {
          stateNote.textContent = '상태: 미정';
        } else if (mode === 'exact') {
          stateNote.textContent = isExactIsoDate(val)
            ? ('상태: 정확한 날짜 지정 (' + val + ')')
            : '상태: 날짜 미선택 (미정)';
        } else {
          stateNote.textContent = val ? ('상태: 조건이나 문구 (' + val + ')') : '상태: 미입력';
        }
      }

      function mountModeControl() {
        clearNode(inputSlot);
        var mode = holder[modeKey];
        if (mode === 'undecided') {
          holder[valueKey] = '';
          syncStateNote();
          return;
        }
        var input = el('input', '');
        input.name = fieldName;
        input.setAttribute('aria-label', labelText);
        if (mode === 'exact') {
          input.type = 'date';
          var curVal = String(holder[valueKey] || '').trim();
          input.value = isExactIsoDate(curVal) ? curVal : '';
        } else {
          input.type = 'text';
          if (textPlaceholder) {
            input.placeholder = textPlaceholder;
          }
          input.value = holder[valueKey] !== undefined && holder[valueKey] !== null ? String(holder[valueKey]) : '';
        }
        input.addEventListener('input', function () {
          holder[valueKey] = input.value;
          syncStateNote();
        });
        input.addEventListener('change', function () {
          holder[valueKey] = input.value;
          syncStateNote();
        });
        inputSlot.appendChild(input);
        syncStateNote();
      }

      modeSelect.addEventListener('change', function () {
        holder[modeKey] = modeSelect.value;
        if (holder[modeKey] === 'exact' && !isExactIsoDate(holder[valueKey])) {
          holder[valueKey] = '';
        } else if (holder[modeKey] === 'undecided') {
          holder[valueKey] = '';
        }
        mountModeControl();
      });

      mountModeControl();
      return { wrap: wrap };
    }

    function renderJobForm() {
      clearNode(refs.jobFormSection);
      refs.jobFormSection.hidden = !state.jobFormOpen;
      refs.jobSubmitBtn = null;

      refs.jobFormSection.appendChild(el('h3', '', '새 작업 기록'));
      refs.jobFormSection.appendChild(el('p', 'd-note', '시간과 비용은 개당 기준으로 적습니다. 별표가 붙은 칸을 모두 채워야 저장됩니다.'));

      var jf = state.jobForm;
      var textGrid = el('div', 'grid');
      textGrid.appendChild(makeBoundField('작업 이름 *', 'input', 'text', 'title', jf, 'title', '예: 브로슈어 8쪽 제작').wrap);
      textGrid.appendChild(makeBoundField('납품 범위 *', 'input', 'text', 'scope', jf, 'scope', '예: 시안 2종과 인쇄 데이터').wrap);
      textGrid.appendChild(makeDateOrTextField('납기 기록', 'deadline', jf, 'deadline', 'deadlineMode', '예: 5영업일 걸림').wrap);
      textGrid.appendChild(makeBoundField('작업 조건', 'input', 'text', 'terms', jf, 'terms', '예: 수정 1회 포함').wrap);
      refs.jobFormSection.appendChild(textGrid);

      var numGrid = el('div', 'grid');
      numGrid.appendChild(makeBoundField('수량 *', 'input', 'number', 'quantity', jf, 'quantity', '').wrap);
      numGrid.appendChild(makeBoundField('제작 시간 (개당 분) *', 'input', 'number', 'buildMinutes', jf, 'buildMinutes', '').wrap);
      numGrid.appendChild(makeBoundField('수정 시간 (개당 분) *', 'input', 'number', 'revisionMinutes', jf, 'revisionMinutes', '').wrap);
      var directField = makeBoundField('직접 생성비 (개당 원) *', 'input', 'number', 'directCost', jf, 'directCost', '없으면 0');
      var subField = makeBoundField('외주비 (개당 원) *', 'input', 'number', 'subcontractCost', jf, 'subcontractCost', '없으면 0');
      numGrid.appendChild(directField.wrap);
      numGrid.appendChild(subField.wrap);
      refs.jobFormSection.appendChild(numGrid);

      var act = el('div', 'd-btns actions');
      var zeroBtn = el('button', '', '빈 비용 0원으로 채우기');
      zeroBtn.type = 'button';
      zeroBtn.addEventListener('click', function () {
        if (String(jf.directCost).trim() === '') {
          jf.directCost = '0';
          directField.control.value = '0';
        }
        if (String(jf.subcontractCost).trim() === '') {
          jf.subcontractCost = '0';
          subField.control.value = '0';
        }
      });

      var saveJobBtn = el('button', 'primary', '작업 기록 저장');
      saveJobBtn.type = 'button';
      saveJobBtn.addEventListener('click', function () {
        var numericKeys = ['quantity', 'buildMinutes', 'revisionMinutes', 'directCost', 'subcontractCost'];
        var dlVal = jf.deadlineMode === 'undecided' ? '' : String(jf.deadline || '').trim();
        var dlExact = jf.deadlineMode === 'exact' && isExactIsoDate(dlVal);
        var payload = {
          title: String(jf.title || '').trim(),
          scope: String(jf.scope || '').trim(),
          deadline: dlVal,
          deadlineMode: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
          deadlineState: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
          terms: String(jf.terms || '').trim()
        };
        for (var k = 0; k < numericKeys.length; k++) {
          var key = numericKeys[k];
          var parsed = parseOptionalInt(jf[key]);
          if (!parsed.valid) {
            setNotice('숫자 칸에는 0 이상의 정수만 넣어 주세요.', true);
            return;
          }
          payload[key] = parsed.blank ? null : parsed.value;
        }
        var submittedSnapshot = JSON.stringify(jf);
        runAction('job', payload, '작업 기록을 저장했습니다.', false).then(function (ok) {
          if (ok && state.jobForm === jf && JSON.stringify(state.jobForm) === submittedSnapshot) {
            state.jobForm = createEmptyJobForm();
            renderJobForm();
          }
        });
      });
      refs.jobSubmitBtn = saveJobBtn;
      act.appendChild(saveJobBtn);
      act.appendChild(zeroBtn);

      refs.jobFormSection.appendChild(act);
      syncInteractiveLocks();
    }

    var repeatStates = {};
    var repeatReqSeq = 0;

    function renderRepeat(container, thread) {
      function parseVal(raw, bad) {
        if (bad) return { present: true, invalid: true, token: '!' };
        var s = String(raw == null ? '' : raw).trim();
        if (s === '') return { present: false, token: '' };
        var n = Number(s);
        return Number.isFinite(n) ? { present: true, value: n, token: 'n:' + n } : { present: true, value: s, token: 's:' + s };
      }

      function getCtx(threadId) {
        var live = findThread(threadId);

        // 최신 고객 요청 뒤에 답장을 보낸 문의는 반복 견적 칸을 열지 않는다. 일반 견적 작성과 답장 초안은 그대로 보인다.
        if (!live || live.awaitingEvidence || live.needsReceiptReview === true || !live.evidenceId || live.sentQuoteReply === true || live.repliedSinceRequest !== false) return null;
        if (live.kind !== 'quote' || ['reply','draft','promise'].indexOf(normalizeThreadStatus(live)) === -1) return null;
        var active = ((state.data && state.data.quotes) || []).find(function (q) { return q && q.repeatMethod; });
        var rm = active && active.repeatMethod;
        var methodId = !rm ? '' : (typeof rm === 'string' ? rm : String(rm.id || rm.methodId || active.methodId || active.id || ''));
        if (!active || !methodId || (active.threadId === live.id && live.canRepeatSameThread !== true)) return null;
        var ev = live.evidence;
        var evidenceId = live.evidenceId != null && live.evidenceId !== ''
          ? String(live.evidenceId)
          : String((ev && (ev.id || ev.evidenceId)) || live.latestEvidenceId || live.currentEvidenceId || '');
        var scope = (rm && rm.source && rm.source.scope) || (rm && rm.scope) || (active.source && active.source.scope) || active.scope || '';
        return { threadId: live.id, evidenceId: evidenceId, methodId: methodId, scope: scope, unit: rm.unit || '개', key: JSON.stringify([live.id, evidenceId, methodId, getThreadEvidenceKey(live)]) };
      }

      var ctx = container && thread && getCtx(thread.id);
      for (const key of Object.keys(repeatStates)) {
        var saved = repeatStates[key];
        var id = saved && saved.threadId;
        var current = id ? getCtx(id) : null;
        if (current) {
          if (current.key !== key) delete repeatStates[key];
        } else if (
          id &&
          state.quoteThreadCache &&
          state.quoteThreadCache[id] &&
          (state.quoteThreadCache[id].awaitingEvidence ||
            (findThread(id) && findThread(id).awaitingEvidence) ||
            (!findThread(id) &&
              state.data &&
              state.data.hasMore === true &&
              (state.data.checkedThreadIds || []).indexOf(id) === -1))
        ) {
          saved.loading = false;
          saved.reqId = ++repeatReqSeq;
          saved.valid = false;
          saved.preview = null;
          saved.confirmTitle = false;
          saved.askedTitle = false;
          saved.previewOpts = {};
        } else {
          delete repeatStates[key];
        }
      }
      if (!ctx) {
        // 기억한 방식이 있는데 보낸 답장 때문에 반복 견적이 닫힌 문의에는 까닭을 한 줄로 알린다(0.5.8 — 접수 인사만 보냈어도 닫힌다).
        var lockedLive = container && thread && findThread(thread.id);
        var hasMethod = ((state.data && state.data.quotes) || []).some(function (q) { return q && q.repeatMethod; });
        if (lockedLive && hasMethod && lockedLive.kind === 'quote' && lockedLive.repliedSinceRequest === true && lockedLive.sentQuoteReply !== true) {
          var lockedNote = el('div', 'notice');
          lockedNote.textContent = '손님 요청 뒤에 보낸 답장이 있어 이 문의에는 「지난번처럼 해줘」를 쓰지 않습니다. 보낸 답장과 맞게 아래에서 견적을 정해 주세요.';
          container.appendChild(lockedNote);
        }
        return;
      }
      var st = repeatStates[ctx.key] || (repeatStates[ctx.key] = {
        key: ctx.key, threadId: ctx.threadId, reqId: 0, loading: false, preview: null, valid:false,
        askedRev: false, askedAlloc: false, rev: '', alloc: '', revBad: false, allocBad: false,
        previewKey: '|', previewOpts: {}
      });
      var box = el('div', 'notice');
      st.box = box;
      container.appendChild(box);

      function inputKey() {
        return (st.askedRev ? parseVal(st.rev, st.revBad).token : '') + '|' + (st.askedAlloc ? parseVal(st.alloc, st.allocBad).token : '') + '|' + (st.askedTitle && st.confirmTitle ? '1' : '0');
      }

      function canSave() {
        var cur = getCtx(ctx.threadId);
        var p = st.preview;
        if (!cur || cur.key !== st.key || state.busyCount > 0 || st.loading || !st.valid || !p || !p.canSave) return false;
        if (p.threadId !== cur.threadId || String(p.evidenceId || '') !== cur.evidenceId || String(p.methodId || '') !== cur.methodId) return false;
        return inputKey() === st.previewKey;
      }

      function makeBtn(label, name, disabled, onClick) {
        var b = el('button', '', label);
        b.type = 'button';
        b.name = name;
        b.setAttribute('aria-label', label);
        b.disabled = disabled;
        b.addEventListener('click', onClick);
        return b;
      }

      function makeInput(label, name, val, onChange) {
        var id = 'repeat-' + name;
        var wrap = el('label', '', label);
        wrap.htmlFor = id;
        var inp = el('input', '');
        inp.id = id;
        inp.type = 'number';
        inp.step = 'any';
        inp.name = name;
        inp.value = val;
        inp.disabled = state.busyCount > 0 || st.loading;
        inp.addEventListener('input', function () { onChange(inp.value, Boolean(inp.validity && inp.validity.badInput)); });
        inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); requestPreview(); } });
        wrap.appendChild(inp);
        return wrap;
      }

      function requestPreview() {
        var cur = getCtx(ctx.threadId);
        if (!cur || cur.key !== st.key || state.busyCount > 0 || st.loading) return;
        var r = st.askedRev ? parseVal(st.rev, st.revBad) : { present: false, token: '' };
        var a = st.askedAlloc ? parseVal(st.alloc, st.allocBad) : { present: false, token: '' };
        if (r.invalid || a.invalid) return setNotice('숫자 형식을 확인해 주세요.', true);
        var payload = { threadId: cur.threadId, evidenceId: cur.evidenceId, methodId: cur.methodId };
        if (r.present) payload.revisionMinutes = r.value;
        if (a.present) payload.allocation = a.value;
        var c = Boolean(st.askedTitle && st.confirmTitle);
        if (c) payload.confirmedTitle = true;
        var sentKey = r.token + '|' + a.token + '|' + (c ? '1' : '0');
        if (payload.confirmedTitle === true) payload.titleConfirmationKey = st.preview && st.preview.titleConfirmationKey;
        var reqId = ++repeatReqSeq;
        st.reqId = reqId;
        st.loading = true;
        st.valid = false;
        st.redraw();
        api.action('repeatPreview', payload).then(function (res) {
          if (repeatStates[st.key] !== st || st.reqId !== reqId) return;
          st.loading = false;
          var latest = getCtx(cur.threadId);
          if (!latest || latest.key !== st.key) return;
          var p = res && res.preview;
          if (!res || !res.ok || !p) {
            setNotice((res && res.message) || '미리보기를 불러오지 못했습니다.', true);
            if (res && res.code === 'STALE') void loadSnapshotQuietly();
            return st.redraw();
          }
          if (p.threadId !== cur.threadId || String(p.evidenceId || '') !== cur.evidenceId || String(p.methodId || '') !== cur.methodId) {
            void loadSnapshotQuietly();
            return st.redraw();
          }
          if (state.noticeError) setNotice('', false);
          st.preview = p;
          st.valid = true;
          st.askedRev = Boolean(st.askedRev || p.needsRevisionMinutes);
          st.askedAlloc = Boolean(st.askedAlloc || p.needsAllocation);
          st.previewKey = sentKey;
          st.askedTitle = Boolean(st.askedTitle || p.needsTitleConfirmation);
          st.previewOpts = { revPresent: r.present, rev: r.value, allocPresent: a.present, alloc: a.value, confirmedTitle: c };
          st.redraw();
        }, function (err) {
          if (repeatStates[st.key] !== st || st.reqId !== reqId) return;
          st.loading = false;
          var latest = getCtx(cur.threadId);
          if (!latest || latest.key !== st.key) return;
          setNotice((err && err.message) || '미리보기를 불러오지 못했습니다.', true);
          st.redraw();
        });
      }

      st.redraw = function () {
        var target = st.box;
        if (!target || !target.parentNode) return;
        clearNode(target);
        var cur = getCtx(ctx.threadId);
        if (!cur || cur.key !== st.key) return target.remove();
        var busy = state.busyCount > 0 || st.loading;
        var headRow = el('div', 'row');
        if (cur.scope) headRow.appendChild(el('span', 'muted', '기준 범위: ' + cur.scope));
        headRow.appendChild(makeBtn('지난번처럼 해줘', 'repeatPreview', busy, requestPreview));
        target.appendChild(headRow);
        var p = st.preview;
        if (!p) return;
        var resultBlock = el('div', '');
        var draft = el('div', '', p.replyDraft || '');
        draft.style.whiteSpace = 'pre-line';
        resultBlock.appendChild(draft);
        if (Array.isArray(p.notes) && p.notes.length) {
          var ul = el('ul', 'muted');
          for (var i = 0; i < p.notes.length; i++) ul.appendChild(el('li', '', p.notes[i]));
          resultBlock.appendChild(ul);
        }
        target.appendChild(resultBlock);
        var pending = el('p', 'muted', st.loading ? '견적을 다시 계산하고 있습니다.' : '현재 조건으로 다시 계산하면 답장 초안을 볼 수 있습니다.');
        target.appendChild(pending);
        var saveBtn = makeBtn('이 견적 초안 저장', 'saveRepeatedQuote', !canSave(), function () {
          if (!canSave()) { saveBtn.disabled = true; return; }
          var live = getCtx(ctx.threadId);
          if (!live || live.key !== st.key) return;
          var savePayload = {
            threadId: live.threadId, evidenceId: live.evidenceId, methodId: live.methodId,
            expectedQuoteId: p.expectedQuoteId, expectedDraft: p.replyDraft, previewKey: p.previewKey
          };
          if (st.previewOpts.revPresent) savePayload.revisionMinutes = st.previewOpts.rev;
          if (st.previewOpts.allocPresent) savePayload.allocation = st.previewOpts.alloc;
          if (st.previewOpts.confirmedTitle) savePayload.confirmedTitle = true;
          if (savePayload.confirmedTitle === true) savePayload.titleConfirmationKey = p.titleConfirmationKey;
          var savedInputKey = inputKey();
          Promise.resolve(runAction('saveRepeatedQuote', savePayload, '견적 초안을 저장했습니다.', false)).then(function (ok) {
            if (ok && repeatStates[st.key] === st && inputKey() === savedInputKey) { delete repeatStates[st.key]; renderQuoteFormHeader(); }
          });
        });
        function syncPreview() {
          resultBlock.hidden = st.loading || !st.valid || inputKey() !== st.previewKey;
          pending.hidden = !resultBlock.hidden;
          saveBtn.disabled = !canSave();
        }
        syncPreview();
        if (st.askedTitle) {
          var th = findThread(cur.threadId);

          var subjEl = el('div', 'muted', '제목: ' + ((th && th.subject) || ''));
          var reqEl = el('div', 'muted', '최근 메일 발췌문: ' + ((th && getThreadExcerpt(th)) || '메일함에서 원문을 확인해 주세요.'));
          reqEl.style.whiteSpace = 'pre-line';
          var chkRow = el('div', 'row');
          var chkWrap = el('label', '', '메일함에서 최신 원문을 읽고 제목에 별도 견적 조건이 없음을 확인했습니다');
          chkWrap.htmlFor = 'repeat-repeatConfirmTitle';
          var chk = el('input', '');
          chk.id = 'repeat-repeatConfirmTitle';
          chk.type = 'checkbox';
          chk.name = 'repeatConfirmTitle';
          chk.checked = Boolean(st.confirmTitle);
          chk.disabled = busy;
          var onChk = function () { st.confirmTitle = Boolean(chk.checked); syncPreview(); };
          chk.addEventListener('change', onChk);
          chk.addEventListener('input', onChk);
          chkWrap.appendChild(chk);
          chkRow.appendChild(chkWrap);
          target.appendChild(subjEl);
          target.appendChild(reqEl);
          target.appendChild(chkRow);
        }
        if (st.askedRev || st.askedAlloc || st.askedTitle) {
          var row = el('div', 'row');
          if (st.askedRev) row.appendChild(makeInput(cur.unit + '당 수정 시간(분)', 'repeatRevisionMinutes', st.rev, function (v, bad) { st.rev = v; st.revBad = bad; syncPreview(); }));
          if (st.askedAlloc) row.appendChild(makeInput('구독료 배분액(원)', 'repeatAllocation', st.alloc, function (v, bad) { st.alloc = v; st.allocBad = bad; syncPreview(); }));
          row.appendChild(makeBtn('다시 계산', 'repeatRecalculate', busy, requestPreview));
          target.appendChild(row);
        }
        target.appendChild(saveBtn);
      };

      st.redraw();
    }

    var lastQuoteDetailKey = null;
    function renderQuoteFormHeader() {
      syncOriginalContext();
      var H = refs.quoteFormHeader;
      var orphan = state.quoteView === 'orphan' && state.quoteOrphanId && getQuotesForThread(state.quoteOrphanId).length > 0;
      if (state.quoteView === 'orphan' && !orphan) state.quoteView = 'thread';
      var back = orphan ? findThread(state.quoteOrphanId) : null;
      if (back) {
        orphan = false;
        state.quoteView = 'thread';
        state.quoteThreadId = back.id;
        state.quoteThreadCache[back.id] = back;
        ensureQuoteForm(back.id, back);
      }
      refs.quoteCalc.hidden = Boolean(orphan);
      Array.prototype.forEach.call(refs.quoteDetailWrap.children, function (c) {
        if (c.classList.contains('d-dock')) c.hidden = Boolean(orphan);
      });
      keepFocus(H, function () {
        clearNode(H);
        if (orphan) {
          buildOrphanHeader(H);
          return;
        }
        if (!state.quoteThreadId) {
          buildQuoteEmpty(H);
          return;
        }
        buildQuoteHeader(H);
      });
      var key = orphan ? 'orphan:' + state.quoteOrphanId : 'thread:' + (state.quoteThreadId || '');
      if (key !== lastQuoteDetailKey) {
        lastQuoteDetailKey = key;
        refs.quoteDetailWrap.classList.remove('enter');
        void refs.quoteDetailWrap.offsetWidth;
        refs.quoteDetailWrap.classList.add('enter');
        refs.quoteDetail.scrollTop = 0;
      }
      if (back) renderQuoteFormFields();
      updateSheetNav();
    }

    function buildQuoteEmpty(H) {
      var w = el('div', 'd-empty');
      var h = el('h2', 'd-h');
      h.appendChild(document.createTextNode('견적 문의를 고르면'));
      h.appendChild(el('b', '', '계산 칸이 열립니다.'));
      w.appendChild(h);
      w.appendChild(el('p', 'd-lead', '지난 작업을 고르면 개당 시간과 비용이 채워지고, 저장하면 손님에게 보낼 답장 초안도 함께 만들어집니다.'));
      H.appendChild(w);
    }

    function buildOrphanHeader(H) {
      var quotes = getQuotesForThread(state.quoteOrphanId);
      var latest = quotes[0] || {};
      var k = el('p', 'd-k');
      k.appendChild(el('span', 'on', '저장한 견적'));
      if ((latest.version || 1) > 1) k.appendChild(el('span', 'n', (latest.version - 1) + '번 고침'));
      var when = fmtWhen(latest.createdAt);
      if (when) k.appendChild(el('span', 'n', when));
      H.appendChild(k);
      H.appendChild(el('h2', 'd-h', latest.subject || latest.title || '저장한 견적'));
      H.appendChild(el('p', 'd-lead', '지금 메일 목록에 없는 문의의 견적입니다. 메일함을 다시 확인하면 이어서 고칠 수 있습니다.'));
    }

    function buildQuoteHeader(H) {
      var thread = getShownQuoteThread(state.quoteThreadId);
      var form = ensureQuoteForm(state.quoteThreadId, thread);
      var bucket = thread ? getThreadBucket(thread) : '';

      var k = el('p', 'd-k');
      k.appendChild(el('span', 'on', '견적 작성'));
      if (thread) {
        k.appendChild(el('span', '', threadStatusLabel(thread)));
        if (thread.boxLabel) k.appendChild(el('span', '', thread.boxLabel));
        var when = fmtWhen(thread.lastAt);
        if (when) k.appendChild(el('span', 'n', when));
      }
      H.appendChild(k);
      H.appendChild(el('h2', 'd-h', thread && thread.subject ? thread.subject : '선택한 문의'));
      if (thread && thread.request && bucket !== 'waiting_done' && bucket !== 'excluded') {
        H.appendChild(el('blockquote', 'd-quote', thread.request));
      }
      if (form.referenceId) {
        var jobs = state.data.jobs || [];
        var refName = '고른 지난 작업';
        for (var i = 0; i < jobs.length; i++) {
          if (jobs[i].id === form.referenceId && jobs[i].title) {
            refName = jobs[i].title;
          }
        }
        H.appendChild(el('p', 'd-note', refName + '의 시간과 비용으로 채웠습니다.'));
      }

      var quoteChoicePanel = null;
      if (thread) {
        var rightAct = el('div', 'd-btns actions');
        var handoffBtn = el('button', '', '직원에게 넘기기');
        handoffBtn.type = 'button';
        handoffBtn.disabled = state.busyCount > 0;
        handoffBtn.setAttribute('data-fk', 'q-handoff');
        handoffBtn.addEventListener('click', function () {
          openHandoffForThread(thread);
        });
        rightAct.appendChild(handoffBtn);
        if (listedThread(thread.id)) {
          var mailBtn = el('button', '', '답장할 메일에서 보기');
          mailBtn.type = 'button';
          mailBtn.setAttribute('data-fk', 'q-mail');
          mailBtn.addEventListener('click', function () { selectThread(thread.id, { open: true }); });
          rightAct.appendChild(mailBtn);
        }
        quoteChoicePanel = appendOriginalControls(rightAct, thread, 'quote');
        H.appendChild(rightAct);
      }
      if (quoteChoicePanel) H.appendChild(quoteChoicePanel);
      renderRepeat(H, thread);

      if (form.stale && (!thread || thread.awaitingEvidence || !thread.evidenceId || !getThreadExcerpt(thread))) {
        H.appendChild(el('div', 'notice', '지금은 원문을 확인할 수 없어 적어 둔 내용만 그대로 두었습니다.'));
      } else if (form.stale) {
        var staleBox = el('div', 'notice');
        staleBox.appendChild(el('strong', '', '새 메일이 와서 다시 확인이 필요합니다'));
        staleBox.appendChild(el('p', '', '적어 둔 견적은 그대로 있습니다. 아래 메일 내용이 이번 견적의 기준이 맞는지 확인해 주세요.'));
        if (thread && getThreadExcerpt(thread)) {
          staleBox.appendChild(el('p', 'muted', '새 메일 내용: ' + getThreadExcerpt(thread)));
        }
        var reconfirmActions = el('div', 'actions');
        var reconfirmBtn = el('button', 'primary', '새 메일 기준으로 이어서 쓰기');
        reconfirmBtn.type = 'button';
        reconfirmBtn.addEventListener('click', function () {
          var curThread = getShownQuoteThread(state.quoteThreadId);
          form.loadedEvidenceKey = curThread ? getThreadEvidenceKey(curThread) : null;
          form.loadedEvidenceId = curThread && curThread.evidenceId != null ? String(curThread.evidenceId) : null;
          form.stale = false;
          renderQuoteFormHeader();
          syncInteractiveLocks();
        });
        reconfirmActions.appendChild(reconfirmBtn);
        staleBox.appendChild(reconfirmActions);
        H.appendChild(staleBox);
      }

      var handoffs = state.data.handoffs || [];
      for (var h = 0; h < handoffs.length; h++) {
        var hItem = handoffs[h];
        if (thread && hItem.threadId === thread.id && hItem.evidenceId && hItem.evidenceId === thread.evidenceId &&
            hItem.to === '견적 담당' && !isHandoffFinished(hItem)) {
          var hoNote = el('div', 'notice');
          hoNote.appendChild(el('strong', '', '견적 담당에게 넘어온 내용'));
          hoNote.appendChild(el('p', '', '다음 할 일: ' + (hItem.next || '없음') + ', 기한: ' + (hItem.due || '없음')));
          if (hItem.conditions) hoNote.appendChild(el('p', 'muted', '조건: ' + hItem.conditions));
          H.appendChild(hoNote);
          break;
        }
      }

      if (thread && (getThreadExcerpt(thread) || thread.boxLabel)) {
        var det = el('details', '');
        det.open = Boolean(form.stale);
        det.appendChild(el('summary', '', '검토 근거 보기'));
        if (thread.boxLabel) det.appendChild(el('p', 'muted', '메일함: ' + thread.boxLabel));
        if (getThreadExcerpt(thread)) det.appendChild(el('p', '', '검토 근거: ' + getThreadExcerpt(thread)));
        H.appendChild(det);
      }
    }

    // 좁은 창에서 칸 끝에 붙는 단추 줄은 자세히 묶음(d-wrap)의 바로 아래 자식이어야 붙는 범위가 자세히 전체가 된다
    function dock(wrap, node, hidden) {
      node.classList.add('d-dock');
      node.hidden = Boolean(hidden);
      wrap.appendChild(node);
    }

    function dropDock(wrap) {
      Array.prototype.slice.call(wrap.children).forEach(function (c) {
        if (c.classList.contains('d-dock')) wrap.removeChild(c);
      });
    }

    function renderQuoteFormFields() {
      clearNode(refs.quoteFormFields);
      dropDock(refs.quoteDetailWrap);
      refs.quoteSubmitBtn = null;
      refs.quoteHelp = null;

      if (!state.quoteThreadId) {
        return;
      }

      var threadId = state.quoteThreadId;
      var qf = ensureQuoteForm(threadId);

      var aboutSec = el('section', 'd-sec');
      aboutSec.appendChild(secHead('견적 내용'));
      var textGrid = el('div', 'grid');
      textGrid.appendChild(makeBoundField('작업 이름 *', 'input', 'text', 'title', qf, 'title', '예: 신제품 패키지 3종 디자인').wrap);
      textGrid.appendChild(makeBoundField('납품 범위 *', 'textarea', 'text', 'scope', qf, 'scope', '포함 작업과 결과물').wrap);
      textGrid.appendChild(makeDateOrTextField('마감일 (납기)', 'deadline', qf, 'deadline', 'deadlineMode', '예: 착수 후 7영업일').wrap);
      textGrid.appendChild(makeBoundField('진행과 결제 조건', 'textarea', 'text', 'terms', qf, 'terms', '예: 선금 50%, 수정 2회 포함').wrap);
      aboutSec.appendChild(textGrid);
      refs.quoteFormFields.appendChild(aboutSec);

      var costSec = el('section', 'd-sec');
      costSec.appendChild(secHead('시간과 비용', '시간과 생성비, 외주비는 개당 기준'));
      var workGrid = el('div', 'grid');
      workGrid.appendChild(makeBoundField('수량 *', 'input', 'number', 'quantity', qf, 'quantity', '').wrap);
      workGrid.appendChild(makeBoundField('제작 시간 (개당 분) *', 'input', 'number', 'buildMinutes', qf, 'buildMinutes', '').wrap);
      workGrid.appendChild(makeBoundField('수정 시간 (개당 분) *', 'input', 'number', 'revisionMinutes', qf, 'revisionMinutes', '').wrap);
      workGrid.appendChild(makeBoundField('목표 단가 (시간당 원) *', 'input', 'number', 'hourlyRate', qf, 'hourlyRate', '').wrap);
      costSec.appendChild(workGrid);

      var costGrid = el('div', 'grid');
      var directF = makeBoundField('직접 생성비 (개당 원) *', 'input', 'number', 'directCost', qf, 'directCost', '없으면 0');
      var subF = makeBoundField('외주비 (개당 원) *', 'input', 'number', 'subcontractCost', qf, 'subcontractCost', '없으면 0');
      var allocF = makeBoundField('구독료 배분 (일감 전체 원) *', 'input', 'number', 'allocation', qf, 'allocation', '없으면 0');
      costGrid.appendChild(directF.wrap);
      costGrid.appendChild(subF.wrap);
      costGrid.appendChild(allocF.wrap);

      var taxWrap = el('label', 'field');
      taxWrap.appendChild(el('span', '', '부가세 방식'));
      var taxSelect = el('select', '');
      taxSelect.name = 'taxMode';
      for (var t = 0; t < TAX_OPTIONS.length; t++) {
        var opt = el('option', '', TAX_OPTIONS[t].label);
        opt.value = TAX_OPTIONS[t].value;
        if (qf.taxMode === TAX_OPTIONS[t].value) {
          opt.selected = true;
        }
        taxSelect.appendChild(opt);
      }
      taxSelect.addEventListener('change', function () {
        qf.taxMode = taxSelect.value;
      });
      taxWrap.appendChild(taxSelect);
      costGrid.appendChild(taxWrap);

      if (qf.replyFormat !== 'items' && qf.replyFormat !== 'paragraph') {
        qf.replyFormat = 'paragraph';
      }
      var replyFormatWrap = el('label', 'field');
      replyFormatWrap.appendChild(el('span', '', '답장 형식'));
      var replyFormatSelect = el('select', '');
      replyFormatSelect.id = 'qf-reply-format';
      replyFormatSelect.name = 'replyFormat';
      var replyFormatOptions = [
        { value: 'paragraph', label: '문장형' },
        { value: 'items', label: '항목형' }
      ];
      for (var rf = 0; rf < replyFormatOptions.length; rf++) {
        var rfOpt = el('option', '', replyFormatOptions[rf].label);
        rfOpt.value = replyFormatOptions[rf].value;
        if (qf.replyFormat === replyFormatOptions[rf].value) {
          rfOpt.selected = true;
        }
        replyFormatSelect.appendChild(rfOpt);
      }
      replyFormatSelect.addEventListener('change', function () {
        qf.replyFormat = replyFormatSelect.value;
      });
      replyFormatWrap.appendChild(replyFormatSelect);
      costGrid.appendChild(replyFormatWrap);
      costSec.appendChild(costGrid);
      costSec.appendChild(el('p', 'd-note', '개당 제작 시간과 수정 시간을 시간으로 바꿔 목표 단가를 곱하고, 개당 생성비와 외주비를 더한 값에 수량을 곱합니다. 마지막에 일감 전체의 구독료 배분을 한 번 더합니다.'));

      var actionsRow = el('div', 'd-btns actions');
      var saveQuoteBtn = el('button', 'go', '견적 초안 저장');
      saveQuoteBtn.type = 'button';
      saveQuoteBtn.setAttribute('data-primary', '');
      saveQuoteBtn.addEventListener('click', function () {
        if (qf.stale) {
          setNotice('새 메일이 도착했습니다. 위에서 최신 내용을 확인한 뒤 저장해 주세요.', true);
          return;
        }
        var shownThread = getShownQuoteThread(threadId);
        var dlVal = qf.deadlineMode === 'undecided' ? '' : String(qf.deadline || '').trim();
        var dlExact = qf.deadlineMode === 'exact' && isExactIsoDate(dlVal);
        var intFields = [
          'quantity',
          'buildMinutes',
          'revisionMinutes',
          'hourlyRate',
          'directCost',
          'subcontractCost',
          'allocation'
        ];
        var payload = {
          threadId: threadId,
          title: String(qf.title || '').trim(),
          scope: String(qf.scope || '').trim(),
          deadline: dlVal,
          deadlineMode: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
          deadlineState: dlExact ? 'exact' : (dlVal ? 'text' : 'undecided'),
          terms: String(qf.terms || '').trim(),
          taxMode: qf.taxMode || 'undecided',
          replyFormat: qf.replyFormat === 'items' ? 'items' : 'paragraph'
        };
        if (shownThread && shownThread.evidenceId !== undefined && shownThread.evidenceId !== null) {
          payload.evidenceId = shownThread.evidenceId;
        }
        if (qf.referenceId) {
          payload.referenceId = qf.referenceId;
        }
        for (var k = 0; k < intFields.length; k++) {
          var fieldKey = intFields[k];
          var parsed = parseOptionalInt(qf[fieldKey]);
          if (!parsed.valid) {
            setNotice('숫자 칸에는 0 이상의 정수만 넣어 주세요.', true);
            return;
          }
          payload[fieldKey] = parsed.blank ? null : parsed.value;
        }
        runAction('quote', payload, '견적 초안을 저장했습니다. 답장 초안도 새로 만들었습니다.', false).then(function (ok) {
          if (ok && state.quoteThreadId === threadId) {
            refs.quoteDetail.scrollTop = 0;
            revealNextGo(refs.quoteDetail);
          }
        });
      });
      refs.quoteSubmitBtn = saveQuoteBtn;
      actionsRow.appendChild(saveQuoteBtn);

      var fillZeroCostBtn = el('button', '', '빈 비용 0원으로 채우기');
      fillZeroCostBtn.type = 'button';
      fillZeroCostBtn.addEventListener('click', function () {
        if (String(qf.directCost).trim() === '') {
          qf.directCost = '0';
          directF.control.value = '0';
        }
        if (String(qf.subcontractCost).trim() === '') {
          qf.subcontractCost = '0';
          subF.control.value = '0';
        }
        if (String(qf.allocation).trim() === '') {
          qf.allocation = '0';
          allocF.control.value = '0';
        }
      });
      actionsRow.appendChild(fillZeroCostBtn);
      refs.quoteFormFields.appendChild(costSec);
      var quoteHelp = helpLine([[['Ctrl', 'Enter'], '견적 초안 저장']]);
      dock(refs.quoteDetailWrap, actionsRow, refs.quoteCalc.hidden);
      dock(refs.quoteDetailWrap, quoteHelp, refs.quoteCalc.hidden);
      refs.quoteHelp = quoteHelp;
      syncInteractiveLocks();
    }

    var REPEAT_UNIT_OPTIONS = ['편', '개', '장', '건', '세트', '부', '종'];

    function findRememberedQuote() {
      var quotes = (state.data && state.data.quotes) || [];
      for (var i = 0; i < quotes.length; i++) {
        if (quotes[i] && quotes[i].repeatMethod) {
          return quotes[i];
        }
      }
      return null;
    }

    function canRememberQuote(q, linkedThread) {
      if (!q || !linkedThread) return false;
      if (q.evidenceId == null || q.evidenceId === '' || linkedThread.evidenceId == null || linkedThread.evidenceId === '') {
        return false;
      }
      var targetEvidenceId = String(linkedThread.evidenceId);
      if (String(q.evidenceId) !== targetEvidenceId) return false;
      var sameEvidenceQuotes = (getQuotesForThread(q.threadId) || []).filter(function (item) {
        return item && item.evidenceId != null && item.evidenceId !== '' && String(item.evidenceId) === targetEvidenceId;
      });
      var latest = sameEvidenceQuotes[0];
      return Boolean(latest && latest.id === q.id);
    }

    function getQuoteTaxLabel(taxMode) {
      for (var i = 0; i < TAX_OPTIONS.length; i++) {
        if (TAX_OPTIONS[i].value === taxMode) {
          return TAX_OPTIONS[i].label;
        }
      }
      return taxMode || '미정';
    }

    function getReplyFormatLabel(replyFormat) {
      return replyFormat === 'items' ? '항목형' : '문장형';
    }

    function createRepeatControls(q) {
      var savedMethod = q.repeatMethod || null;
      var disabled = state.busyCount > 0;

      var unitId = 'repeat-unit-' + q.id;
      var unitWrap = el('div', '');
      var unitLabel = el('label', '', '수량 단위');
      unitLabel.htmlFor = unitId;
      var unitSelect = el('select', '');
      unitSelect.id = unitId;
      unitSelect.name = 'unit';
      var initialUnit = savedMethod && savedMethod.unit ? savedMethod.unit : REPEAT_UNIT_OPTIONS[0];
      for (var i = 0; i < REPEAT_UNIT_OPTIONS.length; i++) {
        var opt = el('option', '', REPEAT_UNIT_OPTIONS[i]);
        opt.value = REPEAT_UNIT_OPTIONS[i];
        if (REPEAT_UNIT_OPTIONS[i] === initialUnit) {
          opt.selected = true;
        }
        unitSelect.appendChild(opt);
      }
      unitSelect.disabled = disabled;
      unitWrap.appendChild(unitLabel);
      unitWrap.appendChild(unitSelect);

      var revId = 'repeat-revisions-' + q.id;
      var revWrap = el('div', '');
      var revLabel = el('label', '', '기준 수정 횟수');
      revLabel.htmlFor = revId;
      var revInput = el('input', '');
      revInput.id = revId;
      revInput.name = 'includedRevisions';
      revInput.type = 'number';
      revInput.min = '0';
      revInput.step = '1';
      revInput.required = true;
      revInput.value = savedMethod && savedMethod.includedRevisions !== undefined && savedMethod.includedRevisions !== null
        ? String(savedMethod.includedRevisions)
        : '';
      revInput.disabled = disabled;
      revWrap.appendChild(revLabel);
      revWrap.appendChild(revInput);

      return { unitWrap: unitWrap, unitSelect: unitSelect, revWrap: revWrap, revInput: revInput };
    }

    function buildRepeatMethodForm(q, linkedThread, source) {
      var form = el('form', '');
      form.noValidate = true;

      var fmtWon = function (v) {
        return v != null && v !== '' && isFinite(Number(v)) ? Number(v).toLocaleString('ko-KR') + '원' : '-';
      };
      var fmtMin = function (v) {
        return v != null && v !== '' && isFinite(Number(v)) ? String(Number(v)) + '분' : '-';
      };
      var scopeText = q.scope != null && String(q.scope).trim() !== '' ? String(q.scope).trim() : '미지정';
      var summaryText = '납품 범위 ' + scopeText
        + ', 시간당 ' + fmtWon(q.hourlyRate)
        + ', 수량 한 단위당 제작 ' + fmtMin(q.buildMinutes)
        + ', 한 단위당 수정 ' + fmtMin(q.revisionMinutes)
        + ', 수량 한 단위의 직접 생성비 ' + fmtWon(q.directCost) + ' 및 외주비 ' + fmtWon(q.subcontractCost)
        + ', 작업 전체의 구독료 배분액 ' + fmtWon(q.allocation)
        + ', 세금 ' + (getQuoteTaxLabel(q.taxMode) || '-')
        + ', 답장 형식 ' + (getReplyFormatLabel(q.replyFormat) || '-');
      form.appendChild(el('p', 'muted', summaryText + ' 기준으로 기억합니다. 손님마다 다른 납기와 조건은 매번 새 문의에서 읽습니다.'));

      var savedMethod = q.repeatMethod || null;
      if (source && source.id !== q.id) {
        form.appendChild(el('p', 'notice', '확정하면 기존(' + (source.title || '이전 견적') + ') 대신 이 견적으로 회원 가격표를 교체합니다.'));
      } else if (savedMethod) {
        var curRev = savedMethod.includedRevisions != null ? String(savedMethod.includedRevisions) : '0';
        form.appendChild(el('p', 'muted', '이미 기억한 견적입니다. 저장된 단위 ' + (savedMethod.unit || '-') + ', 기준 수정 횟수 ' + curRev + '회'));
      } else {
        form.appendChild(el('p', 'muted', '확정하면 이 단가와 답장 형식을 다음 견적에 쓸 방식으로 기억합니다.'));
      }

      var controls = createRepeatControls(q);
      form.appendChild(controls.unitWrap);
      form.appendChild(controls.revWrap);

      var errEl = el('p', 'muted', '');
      errEl.hidden = true;
      form.appendChild(errEl);
      controls.revInput.addEventListener('input', function () {
        errEl.textContent = '';
        errEl.hidden = true;
      });

      var actRow = el('div', 'actions');
      var saveBtn = el('button', '', '방식 확정 저장');
      saveBtn.type = 'submit';
      saveBtn.name = 'confirmRepeatMethod';
      saveBtn.disabled = state.busyCount > 0;
      actRow.appendChild(saveBtn);
      form.appendChild(actRow);

      form.addEventListener('submit', function (evt) {
        evt.preventDefault();
        if (state.busyCount > 0) return;
        var rawVal = String(controls.revInput.value || '').trim();
        var revNum = Number(rawVal);
        var badInput = Boolean(controls.revInput.validity && controls.revInput.validity.badInput);
        if (badInput || rawVal === '' || !isFinite(revNum) || revNum < 0 || Math.floor(revNum) !== revNum) {
          errEl.textContent = rawVal === '' && !badInput
            ? '기준 수정 횟수를 입력해 주세요.'
            : '기준 수정 횟수는 0 이상의 정수로 입력해 주세요.';
          errEl.hidden = false;
          controls.revInput.focus();
          return;
        }
        runAction('rememberQuote', {
          threadId: q.threadId,
          evidenceId: linkedThread.evidenceId,
          quoteId: q.id,
          expectedMethodId: source && source.repeatMethod ? (source.repeatMethod.id || '') : '',
          unit: controls.unitSelect.value,
          includedRevisions: revNum === 0 ? 0 : revNum
        }, '방식을 기억했습니다.', false);
      });

      return form;
    }

    function renderRepeatMethodControl(q, linkedThread, drafts) {
      var hasSaved = Boolean(q && q.repeatMethod);
      var eligible = canRememberQuote(q, linkedThread);
      if (!hasSaved && !eligible) {
        return null;
      }
      var wrap = el('div', '');
      if (hasSaved) {
        var savedRevText = q.repeatMethod.includedRevisions != null ? String(q.repeatMethod.includedRevisions) + '회' : '-';
        wrap.appendChild(el('p', 'muted', '기억한 방식: 수량 단위 ' + (q.repeatMethod.unit || '-') + ', 기준 수정 횟수 ' + savedRevText));
      }
      if (!eligible) {
        return wrap;
      }
      var source = findRememberedQuote();
      var details = el('details', '');
      var key = JSON.stringify([q.id, linkedThread.evidenceId, source && source.repeatMethod.id]);
      details.dataset.repeatDraft = key;
      details.appendChild(el('summary', '', '이 견적 방식 기억하기'));
      details.appendChild(buildRepeatMethodForm(q, linkedThread, source));
      var previous = drafts.get(key);
      if (previous) {
        details.open = previous.open;
        details.querySelector('[name="unit"]').value = previous.unit;
        details.querySelector('[name="includedRevisions"]').value = previous.revisions;
      }
      wrap.appendChild(details);
      return wrap;
    }

    var drafts = new Map();
    function renderQuotesList() {
      var openHistory = new Set(Array.from(refs.quotesListRegion.querySelectorAll('details[data-quote-history][open]')).map(function (entry) { return entry.dataset.quoteHistory; }));
      var focusKey, focusName;
      refs.quotesListRegion.querySelectorAll('details[data-repeat-draft]').forEach(function (details) {
        var focused = document.activeElement;
        if (details.contains(focused) && (focused.name === 'unit' || focused.name === 'includedRevisions')) {
          focusKey = details.dataset.repeatDraft;
          focusName = focused.name;
        }
        drafts.set(details.dataset.repeatDraft, { open: details.open, unit: details.querySelector('[name="unit"]').value,
          revisions: details.querySelector('[name="includedRevisions"]').value });
      });
      var storedQuotes = (state.data && state.data.quotes) || [];
      var currentRemembered = findRememberedQuote();
      var currentRepeatMethodId = currentRemembered && currentRemembered.repeatMethod && currentRemembered.repeatMethod.id;
      var validDraftKeys = new Set();
      storedQuotes.forEach(function (q) {
        if (!q) return;
        var thread = findThread(q.threadId);
        if (thread && thread.evidenceId && thread.evidenceId !== q.evidenceId) {
          return;
        }
        validDraftKeys.add(JSON.stringify([q.id, q.evidenceId, currentRepeatMethodId]));
      });
      Array.from(drafts.keys()).forEach(function (key) {
        if (!validDraftKeys.has(key)) {
          drafts.delete(key);
        }
      });
      clearNode(refs.quotesListRegion);

      var orphan = state.quoteView === 'orphan' && state.quoteOrphanId;
      var targetId = orphan ? state.quoteOrphanId : (state.quoteView === 'thread' ? state.quoteThreadId : null);
      if (!targetId) return;
      var quotes = getQuotesForThread(targetId);
      if (!quotes.length) return;

      var sec = el('section', 'd-sec');
      var savedHead = secHead('저장한 견적', quotes.length > 1 ? '모두 ' + quotes.length + '개' : '');
      if (!orphan && state.quoteThreadId === targetId) {
        var editBtn = el('button', 'd-edit', '견적 고치기');
        editBtn.type = 'button';
        editBtn.setAttribute('data-fk', 'q-edit');
        editBtn.addEventListener('click', function () {
          var field = refs.quoteFormFields && refs.quoteFormFields.querySelector('input:not([type=hidden]):not([disabled]), textarea:not([disabled])');
          if (!field) return;
          var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          field.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
          field.focus({ preventScroll: true });
        });
        savedHead.appendChild(editBtn);
      }
      sec.appendChild(savedHead);
      var shownMain = false;
      quotes.forEach(function (q, index) {
        var linkedThread = findThread(q.threadId);
        var current = hasCurrentEvidence(q) && getQuotesForThread(q.threadId).find(hasCurrentEvidence)?.id === q.id;
        var asMain = current || (orphan && index === 0 && !shownMain);
        if (asMain) {
          shownMain = true;
          sec.appendChild(quoteCard(q, current, current ? linkedThread : null));
          return;
        }
        var old = el('details', 'd-old');
        old.dataset.quoteHistory = q.id;
        old.open = openHistory.has(q.id);
        var oldLabel = orphan || hasCurrentEvidence(q) ? '이전 견적 ' : '이전 메일 기준 견적 ';
        var oldWhen = fmtWhen(q.createdAt);
        old.appendChild(el('summary', '', oldLabel.trim() + ', ' + (oldWhen ? oldWhen + ' 저장, ' : '') + formatTotal(q.total)));
        old.appendChild(quoteCard(q, false, null));
        sec.appendChild(old);
      });
      refs.quotesListRegion.appendChild(sec);

      if (focusKey) {
        var restored = Array.from(refs.quotesListRegion.querySelectorAll('details[data-repeat-draft]')).find(function (details) {
          return details.open && details.dataset.repeatDraft === focusKey;
        });
        if (restored) restored.querySelector('[name="' + focusName + '"]').focus({preventScroll:true});
      }
    }

    function quoteCard(q, current, linkedThread) {
      var card = el('div', 'd-card');
      card.appendChild(el('p', 'c-t', q.title || '견적 초안'));
      var sub = [];
      var saved = fmtWhen(q.createdAt);
      if (saved) sub.push(saved + ' 저장');
      if ((q.version || 1) > 1) sub.push((q.version - 1) + '번 고침');
      if (q.referenceTitle) sub.push(q.referenceTitle + ' 작업 기준');
      card.appendChild(el('p', 'c-sub', sub.join(', ')));
      var rows = [
        ['공급가액', formatSubtotal(q.subtotal), 'n'],
        ['부가세', formatTax(q.tax), 'n'],
        ['합계', formatTotal(q.total), 'n sum']
      ];
      if (q.deadline) rows.push(['납기', isExactIsoDate(q.deadline) ? formatKoreanTime(q.deadline) + '까지' : q.deadline]);
      if (q.terms) rows.push(['조건', q.terms]);
      card.appendChild(tabRows(rows));

      if (q.replyDraft) {
        var box = el('div', 'd-draft');
        box.appendChild(el('div', 'd-txt', q.replyDraft));
        var bar = el('div', 'd-bar');
        bar.appendChild(el('span', 'd-hint', current ? '견적을 담은 답장 초안입니다. 메일함에서 보내 주세요.' : '그때 만든 답장 초안입니다.'));
        var copyBtn = el('button', current ? 'btn s go' : 'btn s', '답장 복사');
        copyBtn.type = 'button';
        copyBtn.setAttribute('data-fk', 'qcopy:' + q.id);
        copyBtn.addEventListener('click', function () { copyText(q.replyDraft, copyBtn, '답장 초안을 복사했습니다.'); });
        bar.appendChild(copyBtn);
        box.appendChild(bar);
        card.appendChild(box);
      }

      var repeatControl = renderRepeatMethodControl(q, current ? linkedThread : null, drafts);
      if (repeatControl) {
        card.appendChild(repeatControl);
      }

      return card;
    }

    function handoffRank(item) {
      if (isHandoffFinished(item)) return 2;
      return hasCurrentEvidence(item) ? 0 : 1;
    }

    function sortedHandoffs() {
      var list = (state.data.handoffs || []).slice();
      list.sort(function (a, b) {
        var ra = handoffRank(a);
        var rb = handoffRank(b);
        if (ra !== rb) return ra - rb;
        return toMs(b.updatedAt || b.createdAt) - toMs(a.updatedAt || a.createdAt);
      });
      return list;
    }

    function visibleHandoffs() {
      var f = state.handoffFilter;
      return sortedHandoffs().filter(function (item) { return f === 'all' || item.to === f; });
    }

    function findHandoff(id) {
      if (!id) return null;
      var list = state.data.handoffs || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === id) return list[i];
      }
      return null;
    }

    function handoffStateLabel(item) {
      if (isHandoffFinished(item)) return '완료';
      if (!hasCurrentEvidence(item)) return '이전 메일';
      return isHandoffAccepted(item) ? '진행 중' : '접수 대기';
    }

    function handoffSubject(item) {
      var linked = getShownHandoffThread(item.threadId);
      return item.subject || (linked && linked.subject) || '(제목 없음)';
    }

    function handoffDocText(item) {
      return [
        '받는 담당: ' + (item.to || '-'),
        '다음 할 일: ' + (item.next || '-'),
        '전달 조건: ' + (item.conditions || '-'),
        '기한: ' + (item.due || '-'),
        '참고 자료: ' + (item.reference || '-'),
        '확인한 발췌문: ' + (item.excerpt || '-')
      ].join('\n');
    }

    function renderHandoffList() {
      var pane = refs.handoffListPane;
      var top = pane.scrollTop;
      keepFocus(refs.handoffListRegion, function () {
        clearNode(refs.handoffListRegion);
        buildHandoffList(refs.handoffListRegion);
      });
      pane.scrollTop = top;
      updateSheetNav();
    }

    function buildHandoffList(R) {
      var all = state.data.handoffs || [];
      var open = all.filter(function (h) { return !isHandoffFinished(h) && hasCurrentEvidence(h); });
      var waiting = open.filter(function (h) { return !isHandoffAccepted(h); }).length;
      var staleOpen = all.filter(function (h) { return !isHandoffFinished(h) && !hasCurrentEvidence(h); }).length;
      R.appendChild(el('p', 't-k', '직원 인계'));
      if (!all.length) sayLines(R, '아직 넘긴 일이 없습니다.', '넘길 메일은 아래에 있습니다.');
      else if (waiting) sayLines(R, '인계 ' + all.length + '건 가운데', waiting + '건이 접수를 기다립니다.');
      else if (open.length) sayLines(R, '인계 ' + all.length + '건 가운데', open.length + '건이 진행 중입니다.');
      else if (staleOpen) sayLines(R, '인계 ' + all.length + '건 가운데', staleOpen + '건은 새 메일을 확인해야 합니다.');
      else sayLines(R, '인계 ' + all.length + '건', (all.length > 1 ? '모두 ' : '') + '마무리했습니다.');
      if (!all.length) return;

      var targets = HANDOFF_TARGETS.slice();
      all.forEach(function (h) { if (h.to && targets.indexOf(h.to) === -1) targets.push(h.to); });
      if (state.handoffFilter !== 'all' && targets.indexOf(state.handoffFilter) === -1) state.handoffFilter = 'all';
      var seg = el('div', 'seg s');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', '받는 담당으로 거르기');
      [{ value: 'all', label: '전체' }].concat(targets.map(function (t) { return { value: t, label: t }; })).forEach(function (opt) {
        var on = state.handoffFilter === opt.value;
        var b = el('button', on ? 'selected' : '', opt.label);
        b.type = 'button';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.setAttribute('data-fk', 'hf:' + opt.value);
        b.addEventListener('click', function () {
          state.handoffFilter = opt.value;
          renderHandoffList();
          renderHandoffDetail();
        });
        seg.appendChild(b);
      });
      R.appendChild(seg);

      var list = visibleHandoffs();
      if (!list.length) {
        R.appendChild(el('p', 't-quiet', state.handoffFilter + '에게 넘긴 일이 없습니다.'));
        return;
      }
      var ul = el('ul', 't-list');
      list.forEach(function (item) { ul.appendChild(handoffRow(item)); });
      R.appendChild(ul);
    }

    function handoffRow(item) {
      var finished = isHandoffFinished(item);
      var current = hasCurrentEvidence(item);
      var li = el('li', 't-item' + (finished || !current ? ' dim' : ''));
      var b = el('button', 't-row');
      b.type = 'button';
      b.setAttribute('data-row-key', 'h:' + item.id);
      b.setAttribute('data-fk', 'row:h:' + item.id);
      if (state.handoffMode === 'item' && state.handoffItemId === item.id) b.setAttribute('aria-current', 'true');
      var main = el('span', 't-main');
      main.appendChild(el('span', 't-t', handoffSubject(item)));
      var d = el('span', 't-d');
      d.appendChild(el('em', '', handoffStateLabel(item)));
      if (item.to) d.appendChild(el('em', 'k', item.to));
      d.appendChild(document.createTextNode(item.next || item.request || ''));
      main.appendChild(d);
      b.appendChild(main);
      var meta = item.due && !finished
        ? (isExactIsoDate(item.due) ? dueShort(item.due) : item.due)
        : shortTime(item.updatedAt || item.createdAt);
      b.appendChild(el('span', 't-meta', meta));
      b.addEventListener('click', function () { selectHandoffItem(item.id, { open: true }); });
      b.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        var at = menuPoint(e, b);
        selectHandoffItem(item.id);
        openCtx(at.x, at.y, handoffMenu(item.id), 'row:h:' + item.id);
      });
      li.appendChild(b);
      return li;
    }

    function handoffPickList() {
      var threads = (state.data.threads || []).filter(function (t) {
        var b = getThreadBucket(t);
        return b === 'action' || b === 'review';
      });
      if (state.handoffThreadId) {
        var ensured = getShownHandoffThread(state.handoffThreadId);
        if (ensured && !threads.some(function (t) { return t.id === state.handoffThreadId; })) {
          threads.unshift(ensured);
        }
      }
      return threads;
    }

    function renderHandoffPicker() {
      var pane = refs.handoffListPane;
      var top = pane.scrollTop;
      keepFocus(refs.handoffPickerRegion, function () {
        clearNode(refs.handoffPickerRegion);
        var threads = handoffPickList();
        var group = el('div', 't-group');
        var gl = el('p', 't-gl');
        gl.appendChild(el('span', '', '넘길 수 있는 메일'));
        gl.appendChild(el('b', '', String(threads.length)));
        group.appendChild(gl);
        if (!threads.length) {
          group.appendChild(el('p', 't-quiet', '지금 넘길 메일이 없습니다. 답장할 메일이 오면 여기서 고릅니다.'));
          refs.handoffPickerRegion.appendChild(group);
          return;
        }
        var ul = el('ul', 't-list');
        threads.forEach(function (t) {
          var hideReq = getThreadBucket(t) === 'waiting_done' || getThreadBucket(t) === 'excluded';
          var li = el('li', 't-item');
          var b = el('button', 't-row');
          b.type = 'button';
          b.setAttribute('data-row-key', 'p:' + t.id);
          b.setAttribute('data-fk', 'row:p:' + t.id);
          if (state.handoffMode === 'editor' && state.handoffThreadId === t.id) b.setAttribute('aria-current', 'true');
          var main = el('span', 't-main');
          main.appendChild(el('span', 't-t', t.subject || '(제목 없음)'));
          var d = el('span', 't-d');
          d.appendChild(el('em', '', rowStatusLabel(t)));
          d.appendChild(document.createTextNode(hideReq ? '' : (t.request || '')));
          main.appendChild(d);
          b.appendChild(main);
          b.appendChild(el('span', 't-meta', shortTime(t.lastAt)));
          b.addEventListener('click', function () { openHandoffForThread(getShownHandoffThread(t.id) || t); });
          li.appendChild(b);
          ul.appendChild(li);
        });
        group.appendChild(ul);
        refs.handoffPickerRegion.appendChild(group);
      });
      pane.scrollTop = top;
    }

    function renderHandoffFormHeader() {
      var H = refs.handoffFormHeader;
      keepFocus(H, function () {
        clearNode(H);
        if (!state.handoffThreadId) return;

        var thread = getShownHandoffThread(state.handoffThreadId);
        var hf = ensureHandoffForm(state.handoffThreadId, thread);
        var excerpt = getThreadExcerpt(thread);
        var bucket = thread ? getThreadBucket(thread) : '';

        var k = el('p', 'd-k');
        k.appendChild(el('span', 'on', '인계 쓰기'));
        if (thread) {
          k.appendChild(el('span', '', threadStatusLabel(thread)));
          if (thread.boxLabel) k.appendChild(el('span', '', thread.boxLabel));
        }
        H.appendChild(k);
        H.appendChild(el('h2', 'd-h', thread && thread.subject ? thread.subject : '선택한 문의'));
        H.appendChild(el('p', 'd-lead', '받는 담당과 할 일, 기한을 적어 넘깁니다. 담당자는 아래 내용만 보고 일을 시작합니다.'));

        if (hf.stale && (!thread || thread.awaitingEvidence || !thread.evidenceId || !getThreadExcerpt(thread))) {
          H.appendChild(el('div', 'notice', '적어 둔 내용은 그대로 있습니다. 메일 원문을 다시 확인해야 인계할 수 있습니다.'));
        } else if (hf.stale) {
          var staleWarn = el('div', 'notice');
          staleWarn.appendChild(el('strong', '', '새 메일이 와서 다시 확인이 필요합니다'));
          staleWarn.appendChild(el('p', '', '적어 둔 인계 내용은 그대로 있습니다. 아래 내용을 확인한 뒤 확인란에 다시 표시해 주세요.'));
          H.appendChild(staleWarn);
        }

        var sec = el('section', 'd-sec');
        sec.appendChild(secHead('넘길 내용', thread && thread.boxLabel ? thread.boxLabel : ''));
        if (excerpt) {
          sec.appendChild(el('blockquote', 'd-quote', excerpt));
        } else {
          sec.appendChild(el('p', 'd-note warn', '넘길 수 있는 발췌문이 없어 인계할 수 없습니다.'));
        }
        if (thread && thread.request && bucket !== 'waiting_done' && bucket !== 'excluded' && thread.request !== excerpt) {
          sec.appendChild(el('p', 'd-note', requestHeading(thread) + ': ' + thread.request));
        }
        var latest = currentThreadQuote(thread);
        if (latest) {
          sec.appendChild(el('p', 'd-note', '저장한 견적: ' + latest.title + ', 합계 ' + formatTotal(latest.total)));
        }

        if (excerpt) {
          var confirmLabel = el('label', 'check');
          var confirmCheck = el('input', '');
          confirmCheck.type = 'checkbox';
          confirmCheck.name = 'excerptReviewed';
          confirmCheck.setAttribute('data-fk', 'ho-check');
          confirmCheck.checked = isHandoffExcerptConfirmed(state.handoffThreadId);
          confirmCheck.addEventListener('change', function () {
            var curTh = getShownHandoffThread(state.handoffThreadId);
            if (confirmCheck.checked && curTh && getThreadExcerpt(curTh)) {
              hf.loadedEvidenceKey = getThreadEvidenceKey(curTh);
              hf.loadedEvidenceId = curTh.evidenceId != null ? String(curTh.evidenceId) : null;
              hf.confirmedEvidenceKey = hf.loadedEvidenceKey;
              hf.confirmedEvidenceId = hf.loadedEvidenceId;
              hf.stale = false;
            } else {
              hf.confirmedEvidenceKey = null;
              hf.confirmedEvidenceId = null;
            }
            renderHandoffFormHeader();
            syncInteractiveLocks();
          });
          confirmLabel.appendChild(confirmCheck);
          confirmLabel.appendChild(el('span', '', '위 내용을 확인했고 직원에게 넘기는 데 동의합니다.'));
          sec.appendChild(confirmLabel);
        }

        if (!isHandoffExcerptConfirmed(state.handoffThreadId)) {
          sec.appendChild(el('p', 'd-note', '확인란에 표시해야 인계를 보낼 수 있습니다.'));
        }
        H.appendChild(sec);
      });
    }

    function renderHandoffFormFields() {
      clearNode(refs.handoffFormFields);
      dropDock(refs.handoffEditorSection);
      refs.handoffSubmitBtn = null;

      if (!state.handoffThreadId) {
        return;
      }

      var threadId = state.handoffThreadId;
      var hf = ensureHandoffForm(threadId);

      var sec = el('section', 'd-sec');
      sec.appendChild(secHead('받는 사람과 할 일'));
      var grid = el('div', 'grid');

      var toWrap = el('label', 'field');
      toWrap.appendChild(el('span', '', '받는 담당'));
      var toSelect = el('select', '');
      toSelect.name = 'to';
      for (var i = 0; i < HANDOFF_TARGETS.length; i++) {
        var opt = el('option', '', HANDOFF_TARGETS[i]);
        opt.value = HANDOFF_TARGETS[i];
        if (hf.to === HANDOFF_TARGETS[i]) {
          opt.selected = true;
        }
        toSelect.appendChild(opt);
      }
      toSelect.addEventListener('change', function () {
        hf.to = toSelect.value;
      });
      toWrap.appendChild(toSelect);
      grid.appendChild(toWrap);

      grid.appendChild(makeBoundField('다음 할 일 *', 'input', 'text', 'next', hf, 'next', '예: 인쇄 사양 확인 후 시안 착수').wrap);
      grid.appendChild(makeDateOrTextField('기한 (마감일)', 'due', hf, 'due', 'dueMode', '예: 금요일 15:00').wrap);
      grid.appendChild(makeBoundField('참고 자료', 'input', 'text', 'reference', hf, 'reference', '예: 견적 초안, 첨부 사양서').wrap);
      grid.appendChild(makeBoundField('전달 조건과 주의할 점', 'textarea', 'text', 'conditions', hf, 'conditions', '손님이 말한 조건과 주의할 점').wrap);
      sec.appendChild(grid);

      var act = el('div', 'd-btns actions');
      var submitBtn = el('button', 'go', '인계 보내기');
      submitBtn.type = 'button';
      submitBtn.setAttribute('data-primary', '');
      submitBtn.addEventListener('click', function () {
        var shownThread = getShownHandoffThread(threadId);
        if (!shownThread || hf.stale || !isHandoffExcerptConfirmed(threadId)) {
          setNotice(
            hf.stale
              ? '새 메일이 도착했습니다. 최신 메일에서 넘길 내용을 다시 확인해 주세요.'
              : '넘길 내용을 확인하고 확인란에 먼저 표시해 주세요.',
            true
          );
          return;
        }
        var dueVal = hf.dueMode === 'undecided' ? '' : String(hf.due || '').trim();
        var dueExact = hf.dueMode === 'exact' && isExactIsoDate(dueVal);
        var payload = {
          threadId: threadId,
          to: hf.to || HANDOFF_TARGETS[0],
          conditions: String(hf.conditions || '').trim(),
          next: String(hf.next || '').trim(),
          due: dueVal,
          dueMode: dueExact ? 'exact' : (dueVal ? 'text' : 'undecided'),
          dueState: dueExact ? 'exact' : (dueVal ? 'text' : 'undecided'),
          reference: String(hf.reference || '').trim()
        };
        if (shownThread.evidenceId !== undefined && shownThread.evidenceId !== null) {
          payload.evidenceId = shownThread.evidenceId;
        }
        var submittedForm = JSON.stringify(hf);
        runAction('handoff', payload, payload.to + '에게 넘겼습니다.', false).then(function (ok) {
          if (ok && state.handoffForms[threadId]?.loadedEvidenceId === payload.evidenceId &&
              JSON.stringify(state.handoffForms[threadId]) === submittedForm) {
            if (state.handoffFilter !== 'all' && state.handoffFilter !== payload.to) {
              state.handoffFilter = 'all';
            }
            state.handoffForms[threadId] = createEmptyHandoffForm(getShownHandoffThread(threadId));
            var made = (state.data.handoffs || []).filter(function (h) {
              return h.threadId === threadId && h.to === payload.to;
            }).sort(function (a, b) {
              return toMs(b.createdAt || b.updatedAt) - toMs(a.createdAt || a.updatedAt);
            })[0];
            if (made) {
              state.handoffMode = 'item';
              state.handoffItemId = made.id;
            }
            renderHandoffFormHeader();
            renderHandoffFormFields();
            renderHandoffList();
            renderHandoffPicker();
            renderHandoffDetail();
            revealCurrent('handoff');
            syncInteractiveLocks();
          }
        });
      });
      refs.handoffSubmitBtn = submitBtn;
      act.appendChild(submitBtn);
      refs.handoffFormFields.appendChild(sec);
      dock(refs.handoffEditorSection, act, false);
      dock(refs.handoffEditorSection, helpLine([[['Ctrl', 'Enter'], '인계 보내기']]), false);
      syncInteractiveLocks();
    }

    function ensureHandoffSelection() {
      var list = visibleHandoffs();
      if (state.handoffItemId && list.some(function (h) { return h.id === state.handoffItemId; })) return;
      state.handoffItemId = list.length ? list[0].id : null;
    }

    var lastHandoffDetailKey = null;
    function renderHandoffDetail() {
      var editor = state.handoffMode === 'editor' && Boolean(state.handoffThreadId);
      if (!editor) {
        state.handoffMode = 'item';
        ensureHandoffSelection();
      }
      refs.handoffEditorSection.hidden = !editor;
      refs.handoffItemRegion.hidden = editor;
      var item = editor ? null : findHandoff(state.handoffItemId);
      var key = editor ? 'e:' + state.handoffThreadId : (item ? 'h:' + item.id : '');
      var same = key === lastHandoffDetailKey;
      var pane = refs.handoffDetail;
      var top = pane.scrollTop;
      keepFocus(refs.handoffItemRegion, function () {
        clearNode(refs.handoffItemRegion);
        if (!editor) refs.handoffItemRegion.appendChild(item ? buildHandoffItem(item, !same) : handoffEmpty());
      });
      if (same) {
        pane.scrollTop = top;
      } else {
        pane.scrollTop = 0;
        if (editor) {
          refs.handoffEditorSection.classList.remove('enter');
          void refs.handoffEditorSection.offsetWidth;
          refs.handoffEditorSection.classList.add('enter');
        }
      }
      lastHandoffDetailKey = key;
      updateSheetNav();
    }

    function handoffEmpty() {
      var w = el('div', 'd-wrap d-empty');
      var h = el('h2', 'd-h');
      h.appendChild(document.createTextNode('메일을 고르면'));
      h.appendChild(el('b', '', '인계서를 씁니다.'));
      w.appendChild(h);
      w.appendChild(el('p', 'd-lead', handoffPickList().length
        ? '왼쪽 아래 넘길 수 있는 메일에서 하나를 고르면 받는 담당과 할 일, 기한을 적어 직원에게 넘길 수 있습니다.'
        : '답장할 메일이 오면 여기서 바로 직원에게 넘길 수 있습니다.'));
      return w;
    }

    function buildHandoffItem(item, entering) {
      var finished = isHandoffFinished(item);
      var accepted = isHandoffAccepted(item);
      var current = hasCurrentEvidence(item);
      var busy = state.busyCount > 0;
      var w = el('div', 'd-wrap' + (entering ? ' enter' : ''));

      var k = el('p', 'd-k');
      k.appendChild(el('span', finished ? '' : (current ? 'on' : 'late'), handoffStateLabel(item)));
      if (item.to) k.appendChild(el('span', '', item.to));
      var when = fmtWhen(item.updatedAt || item.createdAt);
      if (when) k.appendChild(el('span', 'n', when));
      w.appendChild(k);
      w.appendChild(el('h2', 'd-h', handoffSubject(item)));
      w.appendChild(el('p', 'd-lead', finished
        ? '마무리한 인계입니다.'
        : (!current
          ? '이전 메일을 기준으로 넘긴 일입니다. 메일 목록에서 최신 문의를 확인한 뒤 다시 넘겨 주세요.'
          : (accepted ? '담당자가 접수했습니다. 일을 마치면 인계 완료를 눌러 주세요.' : '담당자가 아직 접수하지 않았습니다.'))));

      var sec = el('section', 'd-sec');
      sec.appendChild(secHead('맡긴 일'));
      var dueText = item.due ? (isExactIsoDate(item.due) ? formatKoreanTime(item.due) + '까지' : item.due) : '정하지 않음';
      sec.appendChild(tabRows([
        ['받는 담당', item.to || '-'],
        ['다음 할 일', item.next || '-'],
        ['기한', dueText],
        ['조건', item.conditions || '-'],
        ['참고 자료', item.reference || '-']
      ]));
      w.appendChild(sec);

      if (item.request) {
        var reqSec = el('section', 'd-sec');
        reqSec.appendChild(secHead('손님 요청'));
        reqSec.appendChild(el('blockquote', 'd-quote', item.request));
        w.appendChild(reqSec);
      }

      if (!current) {
        var oldSec = el('section', 'd-sec');
        oldSec.appendChild(secHead('그때 확인한 발췌문'));
        oldSec.appendChild(el('blockquote', 'd-quote', item.excerpt || '-'));
        w.appendChild(oldSec);
      }

      var act = el('div', 'd-btns actions');
      var primaryLabel = '';
      function addBtn(label, cls, fk, fn, primary) {
        var b = el('button', cls, label);
        b.type = 'button';
        b.disabled = busy;
        b.setAttribute('data-fk', fk);
        if (primary) {
          b.setAttribute('data-primary', '');
          primaryLabel = label;
        }
        b.addEventListener('click', fn);
        act.appendChild(b);
        return b;
      }
      if (current) {
        if (!accepted && !finished) {
          // 접수와 완료는 되돌릴 수 없어 Ctrl Enter의 대상에서 뺀다
          addBtn('인계 접수', 'go', 'ho-accept', function () {
            runAction('accept', { id: item.id }, '인계를 접수했습니다. 이제 일을 시작할 수 있습니다.', false);
          }, false);
        }
        if (item.to === '견적 담당') {
          var currentMail = findThread(item.threadId);
          if (currentMail && item.evidenceId && currentMail.evidenceId === item.evidenceId) {
            var quoteFirst = accepted && !finished;
            addBtn('이 문의로 견적 작성', quoteFirst ? 'go' : '', 'ho-quote', function () { openQuoteFromHandoff(item); }, quoteFirst);
          }
        }
        if (accepted && !finished) {
          var finishFirst = item.to !== '견적 담당';
          addBtn('인계 완료', finishFirst ? 'go' : '', 'ho-finish', function () {
            runAction('finish', { id: item.id }, '인계를 완료했습니다.', false);
          }, false);
        }
      }
      if (listedThread(item.threadId)) {
        var mailBtn = el('button', '', '답장할 메일에서 보기');
        mailBtn.type = 'button';
        mailBtn.setAttribute('data-fk', 'ho-mail');
        mailBtn.addEventListener('click', function () { selectThread(item.threadId, { open: true }); });
        act.appendChild(mailBtn);
      }
      if (act.firstChild) w.appendChild(act);
      if (current && item.to === '견적 담당') {
        var mailNow = findThread(item.threadId);
        if (!mailNow || !item.evidenceId || mailNow.evidenceId !== item.evidenceId) {
          w.appendChild(el('p', 'd-note', '메일 목록에서 최신 문의를 확인한 뒤 견적을 작성해 주세요.'));
        }
      }

      if (accepted || finished) {
        var docDetails = el('details', '');
        var docKey = String(item.id || (String(item.threadId || '') + ':' + String(item.to || '')));
        docDetails.open = Boolean(state.openHandoffDocs[docKey]);
        docDetails.addEventListener('toggle', function () {
          state.openHandoffDocs[docKey] = docDetails.open;
        });
        docDetails.appendChild(el('summary', '', '인계문 보기'));
        var docTextarea = el('textarea', '');
        docTextarea.readOnly = true;
        docTextarea.rows = 6;
        docTextarea.name = 'handoffDocument';
        docTextarea.setAttribute('aria-label', '직원에게 전달할 인계문');
        docTextarea.value = handoffDocText(item);
        docDetails.appendChild(docTextarea);
        var docAct = el('div', 'actions');
        var docCopy = el('button', 'btn s', '인계문 복사');
        docCopy.type = 'button';
        docCopy.setAttribute('data-fk', 'ho-doc-copy');
        docCopy.addEventListener('click', function () { copyText(handoffDocText(item), docCopy, '인계문을 복사했습니다.'); });
        docAct.appendChild(docCopy);
        docDetails.appendChild(docAct);
        w.appendChild(docDetails);
      }

      w.appendChild(helpLine([
        primaryLabel ? [['Ctrl', 'Enter'], primaryLabel] : null,
        [['J', 'K'], '다음과 이전 인계']
      ]));
      return w;
    }

    function selectHandoffItem(id, opts) {
      opts = opts || {};
      var picked = findHandoff(id);
      if (!picked) return;
      if (state.handoffFilter !== 'all' && picked.to !== state.handoffFilter) state.handoffFilter = 'all';
      state.handoffMode = 'item';
      state.handoffItemId = id;
      if (state.activeTab !== 'handoff') {
        state.activeTab = 'handoff';
        state.sheet = false;
        closeCtx();
        syncTabVisibility();
        renderTopRegion();
      }
      renderHandoffList();
      renderHandoffPicker();
      renderHandoffDetail();
      revealCurrent('handoff');
      if (opts.open) setSheet(true);
      updateSheetNav();
    }

    function handoffMenu(id) {
      var item = findHandoff(id);
      if (!item) return [];
      var finished = isHandoffFinished(item);
      var accepted = isHandoffAccepted(item);
      var current = hasCurrentEvidence(item);
      var busy = isLocked();
      var items = [{ label: '열기', run: function () { selectHandoffItem(id, { open: true }); } }];
      if (current && !accepted && !finished) {
        items.push({ label: '인계 접수', disabled: busy, run: function () { runAction('accept', { id: id }, '인계를 접수했습니다. 이제 일을 시작할 수 있습니다.', false); } });
      }
      if (current && accepted && !finished) {
        items.push({ label: '인계 완료', disabled: busy, run: function () { runAction('finish', { id: id }, '인계를 완료했습니다.', false); } });
      }
      if (current && item.to === '견적 담당') {
        var mail = findThread(item.threadId);
        if (mail && item.evidenceId && mail.evidenceId === item.evidenceId) {
          items.push({ label: '이 문의로 견적 작성', disabled: busy, run: function () { openQuoteFromHandoff(findHandoff(id) || item); } });
        }
      }
      if (listedThread(item.threadId)) {
        items.push({ label: '답장할 메일에서 보기', run: function () { selectThread(item.threadId, { open: true }); } });
      }
      if (accepted || finished) {
        items.push({ sep: true });
        items.push({ label: '인계문 복사', run: function () { copyText(handoffDocText(findHandoff(id) || item), null, '인계문을 복사했습니다.'); } });
      }
      return items;
    }

    function renderDataRegions() {
      syncTabVisibility();
      renderTopRegion();
      renderThreadsList();
      renderMailDetail();
      renderBoxesList();
      renderBoxConnectHeaderAndButtons();
      if (!refs.boxConnectBody.firstChild || state.renderedConnectKey !== getConnectRenderKey()) {
        renderBoxConnectBody();
      }
      renderQuoteThreads();
      renderQuoteJobs();
      refs.jobFormSection.hidden = !state.jobFormOpen;
      renderQuoteFormHeader();
      renderQuotesList();
      renderHandoffList();
      renderHandoffPicker();
      renderHandoffFormHeader();
      renderHandoffDetail();
      syncInteractiveLocks();
    }

    // 화면 부품: 목록 머리, 자세히 칸 머리, 표, 단축키 안내
    function sayLines(R, first, second) {
      var h = el('h1', 't-say');
      h.appendChild(el('span', '', first));
      if (second) h.appendChild(el('span', 'l2', second));
      R.appendChild(h);
    }

    function ghostRows(R, n) {
      var ul = el('ul', 't-ghost');
      ul.setAttribute('aria-hidden', 'true');
      for (var i = 0; i < n; i++) {
        var li = el('li');
        li.appendChild(el('i'));
        li.appendChild(el('i'));
        ul.appendChild(li);
      }
      R.appendChild(ul);
    }

    function secHead(title, sub) {
      var h = el('div', 'd-s');
      h.appendChild(el('b', '', title));
      if (sub) h.appendChild(el('small', '', sub));
      return h;
    }

    function tabRows(rows) {
      var dl = el('dl', 'd-tab');
      (rows || []).forEach(function (r) {
        if (!r) return;
        dl.appendChild(el('dt', '', r[0]));
        dl.appendChild(el('dd', r[2] || '', r[1]));
      });
      return dl;
    }

    function helpLine(items) {
      var p = el('p', 'd-help');
      (items || []).forEach(function (it) {
        if (!it) return;
        var s = el('span', '');
        it[0].forEach(function (key) { s.appendChild(el('kbd', '', key)); });
        s.appendChild(document.createTextNode(it[1]));
        p.appendChild(s);
      });
      return p;
    }

    function findByData(rootNode, attr, value) {
      if (!rootNode) return null;
      var list = rootNode.querySelectorAll('[' + attr + ']');
      for (var i = 0; i < list.length; i++) {
        if (list[i].getAttribute(attr) === value) return list[i];
      }
      return null;
    }

    // 다시 그려도 누르던 단추에 초점이 남는다. 그 단추가 사라지면 그 칸에 초점을 둔다.
    function keepFocus(container, fn) {
      var active = document.activeElement;
      var key = active && active !== document.body && container.contains(active) ? active.getAttribute('data-fk') : null;
      fn();
      if (!key) return;
      var target = findByData(container, 'data-fk', key);
      if (target && !target.disabled && !target.closest('[hidden]')) {
        target.focus({ preventScroll: true });
        return;
      }
      if (!document.activeElement || document.activeElement === document.body) {
        var pane = container.closest('.pane');
        if (pane) pane.focus({ preventScroll: true });
      }
    }

    // 시각: 목록은 짧게, 자세히는 날짜까지
    function toMs(v) {
      if (v === null || v === undefined || v === '') return 0;
      if (typeof v === 'number') return isFinite(v) ? v : 0;
      var s = String(v).trim();
      if (/^\d+$/.test(s)) return Number(s);
      var t = Date.parse(s);
      return isNaN(t) ? 0 : t;
    }

    function hm(d) {
      var h = d.getHours();
      var m = d.getMinutes();
      return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + ':' + (m < 10 ? '0' + m : String(m));
    }

    function dayDiff(d) {
      var now = new Date();
      var a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      var b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      return Math.round((a - b) / 86400000);
    }

    function shortTime(v) {
      var ms = toMs(v);
      if (!ms) return '';
      var d = new Date(ms);
      var diff = dayDiff(d);
      if (diff === 0) return hm(d);
      if (diff === 1) return '어제';
      if (d.getFullYear() === new Date().getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
      return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '.';
    }

    function dueShort(due) {
      var p = String(due).split('-').map(Number);
      var d = new Date(p[0], p[1] - 1, p[2]);
      var diff = dayDiff(d);
      if (diff === 0) return '오늘까지';
      if (diff === -1) return '내일까지';
      if (diff === 1) return '어제까지';
      if (d.getFullYear() === new Date().getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일까지';
      return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일까지';
    }

    function fmtWhen(v) {
      var ms = toMs(v);
      if (!ms) return '';
      var d = new Date(ms);
      var diff = dayDiff(d);
      if (diff === 0) return '오늘 ' + hm(d);
      if (diff === 1) return '어제 ' + hm(d);
      if (d.getFullYear() === new Date().getFullYear()) return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + hm(d);
      return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
    }

    // 복사: 이 창은 클립보드 권한을 닫아 두었으므로 고른 글 복사를 먼저 쓴다.
    function copyText(text, btn, message) {
      var value = String(text || '');
      if (!value) return;
      var prev = document.activeElement;
      var ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try {
        ok = document.execCommand('copy');
      } catch (err) {
        ok = false;
      }
      ta.remove();
      if (prev && prev !== document.body && typeof prev.focus === 'function' && prev.isConnected) prev.focus({ preventScroll: true });
      if (ok) {
        showToast(message || '복사했습니다.');
        return;
      }
      var failed = function () {
        setNotice('복사하지 못했습니다. 글을 직접 골라 복사해 주세요.', true, btn || null);
      };
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(value).then(function () { showToast(message || '복사했습니다.'); }, failed);
          return;
        }
      } catch (err2) {
        // 아래에서 알린다.
      }
      failed();
    }

    // 알림: 왼쪽 아래 흰 띠. 되돌릴 수 있으면 7초, 아니면 4초 뒤 사라진다.
    var toastTimer = null;
    var toastUndo = null;
    function showToast(message, undo, isError) {
      var t = refs.toast;
      clearTimeout(toastTimer);
      clearNode(t);
      toastUndo = typeof undo === 'function' ? undo : null;
      t.classList.toggle('err', Boolean(isError));
      if (isError) t.appendChild(el('i', 'toast-dot'));
      t.appendChild(el('span', 'toast-t', message));
      if (toastUndo) {
        var b = el('button', 'toast-b');
        b.type = 'button';
        b.appendChild(document.createTextNode('되돌리기'));
        b.appendChild(el('kbd', '', 'Ctrl Z'));
        b.addEventListener('click', runToastUndo);
        t.appendChild(b);
      }
      t.hidden = false;
      t.style.bottom = toastLift();
      t.classList.remove('enter');
      void t.offsetWidth;
      t.classList.add('enter');
      armToast(isError ? 8000 : (toastUndo ? 7000 : 4000));
    }

    function toastLift() {
      if (!state.sheet) return '';
      var pane = activeDetailPane();
      if (!pane || !pane.classList.contains('p-detail')) return '';
      var bars = pane.querySelectorAll('.d-btns');
      var paneBottom = pane.getBoundingClientRect().bottom;
      for (var i = 0; i < bars.length; i++) {
        if (!bars[i].querySelector(':scope > button.go')) continue;
        var r = bars[i].getBoundingClientRect();
        // 자세히가 들어오며 4px 움직이는 동안에도 붙은 줄로 알아보도록 8px까지 같은 자리로 본다
        if (r.height && Math.abs(r.bottom - paneBottom) < 8) return Math.round(r.height + 16) + 'px';
      }
      return '';
    }

    // 저장한 뒤 다음에 누를 노란 단추가 창 아래로 밀려 있으면, 칸 아래 흐림(56px) 위로 올라올 만큼만 내린다
    function revealNextGo(pane) {
      if (!pane || !pane.isConnected) return;
      var list = pane.querySelectorAll('button.go');
      var go = null;
      for (var i = 0; i < list.length; i++) {
        if (list[i].getClientRects().length && !list[i].closest('[hidden]')) { go = list[i]; break; }
      }
      if (!go) return;
      for (var n = go.parentElement; n && n !== pane; n = n.parentElement) {
        if (window.getComputedStyle(n).position === 'sticky') return;
      }
      var over = go.getBoundingClientRect().bottom - (pane.getBoundingClientRect().bottom - 64);
      if (over <= 0) return;
      var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      pane.scrollBy({ top: Math.ceil(over), behavior: calm ? 'auto' : 'smooth' });
    }

    function armToast(ms) {
      clearTimeout(toastTimer);
      toastTimer = setTimeout(hideToast, ms);
    }

    function hideToast() {
      clearTimeout(toastTimer);
      refs.toast.hidden = true;
      toastUndo = null;
    }

    function runToastUndo() {
      var fn = toastUndo;
      hideToast();
      if (fn) fn();
    }

    // 오른쪽 클릭 메뉴
    var ctxState = null;
    function menuPoint(e, node) {
      var r = node.getBoundingClientRect();
      var x = e && typeof e.clientX === 'number' ? e.clientX : -1;
      var y = e && typeof e.clientY === 'number' ? e.clientY : -1;
      var inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      return inside ? { x: x, y: y } : { x: r.left + 24, y: r.top + Math.round(r.height * 0.7) };
    }

    function openCtx(x, y, items, returnKey) {
      closeCtx(false);
      items = (items || []).filter(Boolean);
      if (!items.some(function (it) { return !it.sep; })) return;
      var menu = el('div', 'ctx');
      menu.setAttribute('role', 'menu');
      items.forEach(function (it) {
        if (it.sep) {
          if (menu.lastChild && !menu.lastChild.classList.contains('ctx-sep')) menu.appendChild(el('div', 'ctx-sep'));
          return;
        }
        var b = el('button', 'ctx-i');
        b.type = 'button';
        b.setAttribute('role', 'menuitem');
        b.appendChild(el('span', '', it.label));
        if (it.key) b.appendChild(el('kbd', '', it.key));
        b.disabled = Boolean(it.disabled);
        b.addEventListener('click', function () {
          closeCtx(true);
          it.run();
        });
        menu.appendChild(b);
      });
      if (menu.lastChild && menu.lastChild.classList.contains('ctx-sep')) menu.removeChild(menu.lastChild);
      menu.style.left = '0px';
      menu.style.top = '0px';
      refs.shell.appendChild(menu);
      var r = menu.getBoundingClientRect();
      var left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
      var top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8));
      menu.style.left = left + 'px';
      menu.style.top = top + 'px';
      var onDown = function (e) { if (!menu.contains(e.target)) closeCtx(false); };
      var onAway = function () { closeCtx(false); };
      ctxState = { menu: menu, returnKey: returnKey, onDown: onDown, onAway: onAway };
      menu.addEventListener('keydown', ctxKeys);
      var first = menu.querySelector('.ctx-i:not(:disabled)');
      if (first) first.focus({ preventScroll: true });
      setTimeout(function () {
        if (!ctxState || ctxState.menu !== menu) return;
        document.addEventListener('mousedown', onDown, true);
        window.addEventListener('blur', onAway);
        window.addEventListener('resize', onAway);
        document.addEventListener('scroll', onAway, true);
      }, 0);
    }

    function closeCtx(restoreFocus) {
      if (!ctxState) return;
      var s = ctxState;
      ctxState = null;
      document.removeEventListener('mousedown', s.onDown, true);
      window.removeEventListener('blur', s.onAway);
      window.removeEventListener('resize', s.onAway);
      document.removeEventListener('scroll', s.onAway, true);
      var hadFocus = s.menu.contains(document.activeElement);
      s.menu.remove();
      if ((restoreFocus || hadFocus) && s.returnKey) {
        var back = findByData(refs.shell, 'data-fk', s.returnKey);
        if (back) back.focus({ preventScroll: true });
      }
    }

    function ctxKeys(e) {
      if (!ctxState) return;
      var list = Array.from(ctxState.menu.querySelectorAll('.ctx-i:not(:disabled)'));
      var at = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!list.length) return;
        var next = e.key === 'ArrowDown' ? (at + 1) % list.length : (at <= 0 ? list.length - 1 : at - 1);
        list[next].focus();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        if (list.length) list[e.key === 'Home' ? 0 : list.length - 1].focus();
      } else if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        closeCtx(true);
      }
    }

    // Ctrl K: 메일, 견적, 인계를 찾고 할 일을 바로 고른다.
    var pal = null;
    function paletteGroups(query) {
      var groups = [];
      var q = String(query || '').trim().toLowerCase();
      var match = function (it) {
        if (!q) return true;
        return (String(it.label) + ' ' + String(it.sub || '')).toLowerCase().indexOf(q) !== -1;
      };
      function push(title, items, limit) {
        var list = items.filter(Boolean).filter(match);
        if (!q && limit) list = list.slice(0, limit);
        if (list.length) groups.push({ title: title, items: list });
      }

      var cur = state.activeTab === 'mail' ? listedThread(state.selectedThreadId) : null;
      if (cur) {
        var bucket = getThreadBucket(cur);
        var work = bucket === 'action' || bucket === 'review';
        var busy = isLocked();
        push('이 메일', [
          work && cur.kind === 'quote' && cur.sentQuoteReply !== true ? { label: '견적 작성', sub: cur.subject, run: function () { openQuoteForThread(cur); } } : null,
          work && !busy ? { label: '완료 표시', sub: cur.subject, key: 'E', run: function () { markThread(cur); } } : null,
          bucket !== 'action' && !busy ? { label: '다시 열기', sub: cur.subject, run: function () { reopenThread(cur); } } : null,
          work ? { label: '직원에게 넘기기', sub: cur.subject, run: function () { openHandoffForThread(cur); } } : null,
          draftFor(cur) ? { label: '초안 복사', sub: cur.subject, key: 'C', run: function () { copyText(draftFor(cur), null, '초안을 복사했습니다.'); } } : null
        ]);
      }

      var tabs = visibleTabs();
      push('자리 이동', tabs.map(function (tab, i) {
        return { label: TAB_INFO[tab].l, sub: '', key: 'Ctrl ' + (i + 1), run: function () { switchTab(tab, 'list'); } };
      }));

      push('할 일', [
        canScan() ? { label: '메일함 다시 확인', sub: '새 메일을 읽어 옵니다', run: runScan } : null,
        state.data.hasMore && !isLocked() ? { label: '메일 더 불러오기', sub: '지난 메일을 더 읽어 옵니다', run: function () { runAction('more', {}, '', false); } } : null,
        { label: '새 메일함 연결', sub: 'Gmail, 네이버, Outlook', run: openConnect },
        hasOrderTab ? { label: '카톡과 인스타 주문 정리', sub: '메신저 주문 칸을 엽니다', run: function () { switchTab('order', 'tab'); } } : null
      ]);

      push('메일', (state.data.threads || []).map(function (t) {
        return {
          label: t.subject || '(제목 없음)',
          sub: threadStatusLabel(t) + (t.boxLabel ? ', ' + t.boxLabel : '') + (t.request ? ', ' + t.request : ''),
          run: function () { selectThread(t.id, { open: true }); if (!isNarrow()) focusRow(); }
        };
      }), 8);

      push('저장한 견적', savedQuoteGroups({}).map(function (g) {
        return {
          label: g.latest.title || '견적 초안',
          sub: (g.latest.subject ? g.latest.subject + ', ' : '') + formatTotal(g.latest.total),
          run: function () { openSavedQuote(g.threadId); }
        };
      }), 5);

      push('인계', sortedHandoffs().map(function (h) {
        return {
          label: handoffSubject(h),
          sub: handoffStateLabel(h) + (h.to ? ', ' + h.to : '') + (h.next ? ', ' + h.next : ''),
          run: function () { selectHandoffItem(h.id, { open: true }); }
        };
      }), 5);
      return groups;
    }

    function openPalette() {
      if (pal) {
        pal.input.focus();
        pal.input.select();
        return;
      }
      closeCtx(false);
      closeOriginalDialog(false);
      var prevFocus = document.activeElement;
      var back = el('div', 'pal-back');
      var box = el('div', 'pal');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.setAttribute('aria-label', '찾기와 명령');
      var inWrap = el('div', 'pal-in');
      inWrap.appendChild(icon('search'));
      var input = el('input', '');
      input.type = 'text';
      input.placeholder = '메일, 견적, 인계를 찾거나 할 일을 고르세요';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-controls', 'pal-list');
      input.setAttribute('aria-autocomplete', 'list');
      inWrap.appendChild(input);
      var list = el('div', 'pal-list');
      list.id = 'pal-list';
      list.setAttribute('role', 'listbox');
      var foot = el('div', 'pal-foot');
      [[['↑', '↓'], '고르기'], [['Enter'], '실행'], [['Esc'], '닫기']].forEach(function (f) {
        var s = el('span', '');
        f[0].forEach(function (key) { s.appendChild(el('kbd', '', key)); });
        s.appendChild(document.createTextNode(f[1]));
        foot.appendChild(s);
      });
      box.appendChild(inWrap);
      box.appendChild(list);
      box.appendChild(foot);
      back.appendChild(box);
      refs.shell.appendChild(back);
      pal = { back: back, input: input, list: list, flat: [], index: 0, prevFocus: prevFocus };
      back.addEventListener('mousedown', function (e) {
        if (e.target === back) {
          e.preventDefault();
          closePalette(true);
        } else if (e.target !== input && e.target !== list) {
          e.preventDefault();
        }
      });
      input.addEventListener('input', function () {
        pal.index = 0;
        fillPalette();
      });
      input.addEventListener('keydown', palKeys);
      fillPalette();
      input.focus();
    }

    function fillPalette() {
      if (!pal) return;
      var groups = paletteGroups(pal.input.value);
      clearNode(pal.list);
      pal.flat = [];
      if (!groups.length) {
        pal.list.appendChild(el('p', 'pal-none', '찾는 항목이 없습니다.'));
        pal.input.removeAttribute('aria-activedescendant');
        return;
      }
      if (pal.index >= 0 && pal.index >= groups.reduce(function (n, g) { return n + g.items.length; }, 0)) pal.index = 0;
      groups.forEach(function (g) {
        pal.list.appendChild(el('div', 'pal-g', g.title));
        g.items.forEach(function (it) {
          var n = pal.flat.length;
          var row = el('div', 'pal-i');
          row.id = 'pal-o-' + n;
          row.setAttribute('role', 'option');
          row.setAttribute('aria-selected', n === pal.index ? 'true' : 'false');
          var text = el('div', '');
          text.appendChild(el('b', '', it.label));
          if (it.sub) text.appendChild(el('span', '', it.sub));
          row.appendChild(text);
          if (it.key) row.appendChild(el('kbd', '', it.key));
          row.addEventListener('mousemove', function () {
            if (pal && pal.index !== n) markPalette(n);
          });
          row.addEventListener('mousedown', function (e) { e.preventDefault(); });
          row.addEventListener('click', function () { runPalette(n); });
          pal.list.appendChild(row);
          pal.flat.push({ item: it, row: row });
        });
      });
      markPalette(pal.index);
    }

    function markPalette(n) {
      if (!pal || !pal.flat.length) return;
      pal.index = Math.max(0, Math.min(n, pal.flat.length - 1));
      pal.flat.forEach(function (f, i) { f.row.setAttribute('aria-selected', i === pal.index ? 'true' : 'false'); });
      var row = pal.flat[pal.index].row;
      pal.input.setAttribute('aria-activedescendant', row.id);
      row.scrollIntoView({ block: 'nearest' });
    }

    function runPalette(n) {
      if (!pal || !pal.flat[n]) return;
      var it = pal.flat[n].item;
      closePalette(false);
      it.run();
      if (!document.activeElement || document.activeElement === document.body) {
        if (state.sheet && isNarrow()) {
          var detail = activeDetailPane();
          if (detail) detail.focus({ preventScroll: true });
        } else {
          focusList();
        }
      }
    }

    function palKeys(e) {
      if (!pal) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!pal.flat.length) return;
        var n = pal.index + (e.key === 'ArrowDown' ? 1 : -1);
        if (n < 0) n = pal.flat.length - 1;
        if (n >= pal.flat.length) n = 0;
        markPalette(n);
      } else if (e.key === 'PageDown' || e.key === 'PageUp') {
        e.preventDefault();
        markPalette(pal.index + (e.key === 'PageDown' ? 6 : -6));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        runPalette(pal.index);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closePalette(true);
      } else if (e.key === 'Tab') {
        e.preventDefault();
      }
    }

    function closePalette(restoreFocus) {
      if (!pal) return;
      var p = pal;
      pal = null;
      p.back.remove();
      if (restoreFocus && p.prevFocus && p.prevFocus.isConnected && typeof p.prevFocus.focus === 'function') {
        p.prevFocus.focus({ preventScroll: true });
      }
    }

    // 좁은 창: 자세히가 목록을 덮는 시트가 된다.
    var narrowMq = typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 760px)') : null;
    function isNarrow() {
      return Boolean(narrowMq && narrowMq.matches);
    }

    function visibleTabs() {
      return TAB_ORDER.filter(function (tab) { return Boolean(refs.tabButtons[tab]); });
    }

    function activeDetailPane() {
      return ({ mail: refs.mailDetail, quote: refs.quoteDetail, handoff: refs.handoffDetail, connections: refs.connDetail, order: refs.orderPane })[state.activeTab] || null;
    }

    function activeListPane() {
      return ({ mail: refs.mailList, quote: refs.quoteList, handoff: refs.handoffListPane, connections: refs.connList, order: refs.orderPane })[state.activeTab] || null;
    }

    function listPaneOf(tab) {
      return ({ mail: refs.mailList, quote: refs.quoteList, handoff: refs.handoffListPane, connections: refs.connList })[tab] || null;
    }

    function rowsIn(pane) {
      if (!pane) return [];
      return Array.from(pane.querySelectorAll('[data-row-key]')).filter(function (r) { return !r.closest('[hidden]'); });
    }

    function currentRowIn(pane) {
      var rows = rowsIn(pane);
      for (var i = 0; i < rows.length; i++) {
        if (rows[i].getAttribute('aria-current') === 'true') return rows[i];
      }
      return null;
    }

    function setSheet(on, focusBack) {
      var was = state.sheet;
      state.sheet = Boolean(on);
      refs.shell.classList.toggle('sheet', state.sheet);
      refs.toast.style.bottom = state.sheet && !refs.toast.hidden ? toastLift() : '';
      if (state.sheet && !was && isNarrow()) {
        var detail = activeDetailPane();
        if (detail) detail.focus({ preventScroll: true });
      }
      if (!state.sheet && was && focusBack) focusList();
      updateSheetNav();
    }

    function revealCurrent(tab) {
      var row = currentRowIn(listPaneOf(tab || state.activeTab));
      if (row) row.scrollIntoView({ block: 'nearest' });
    }

    function focusRow() {
      var row = currentRowIn(activeListPane());
      if (row) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'nearest' });
        return true;
      }
      return false;
    }

    function focusList() {
      if (focusRow()) return;
      var pane = activeListPane();
      if (pane) pane.focus({ preventScroll: true });
    }

    function afterSelect(tab, openSheet) {
      revealCurrent(tab);
      if (openSheet) setSheet(true);
      updateSheetNav();
    }

    function activateRow(key) {
      var at = key.indexOf(':');
      var kind = key.slice(0, at);
      var id = key.slice(at + 1);
      if (kind === 't') selectThread(id);
      else if (kind === 'q') {
        var qt = getShownQuoteThread(id) || findThread(id);
        if (qt) openQuoteForThread(qt, { noSheet: true });
      } else if (kind === 's') openSavedQuote(id, { noSheet: true });
      else if (kind === 'h') selectHandoffItem(id);
      else if (kind === 'p') {
        var pt = getShownHandoffThread(id) || findThread(id);
        if (pt) openHandoffForThread(pt, { noSheet: true });
      } else if (kind === 'b') selectBox(id === 'new' ? null : id);
    }

    function moveRow(dir) {
      if (state.activeTab === 'order') return;
      var pane = activeListPane();
      var rows = rowsIn(pane);
      if (!rows.length) return;
      var cur = currentRowIn(pane);
      var at = cur ? rows.indexOf(cur) : -1;
      var next = at === -1 ? (dir > 0 ? 0 : rows.length - 1) : at + dir;
      if (next < 0 || next >= rows.length) return;
      var inList = pane.contains(document.activeElement);
      activateRow(rows[next].getAttribute('data-row-key'));
      if (inList) focusRow();
      else revealCurrent();
      updateSheetNav();
    }

    function updateSheetNav() {
      Object.keys(refs.sheetTops).forEach(function (tab) {
        var top = refs.sheetTops[tab];
        var rows = rowsIn(listPaneOf(tab));
        var cur = currentRowIn(listPaneOf(tab));
        var at = cur ? rows.indexOf(cur) : -1;
        top.count.textContent = at >= 0 ? (at + 1) + ' / ' + rows.length : '';
        top.prev.disabled = at <= 0;
        top.next.disabled = at === -1 || at >= rows.length - 1;
      });
    }

    // 단축키: 글을 쓰는 칸과 한글 조합 중에는 글자 키를 가로채지 않는다.
    function isTypingTarget(t) {
      return Boolean(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
    }

    function primaryIn(pane) {
      if (!pane) return null;
      var list = pane.querySelectorAll('[data-primary]');
      for (var i = 0; i < list.length; i++) {
        if (!list[i].disabled && !list[i].closest('[hidden]') && list[i].getClientRects().length) return list[i];
      }
      return null;
    }

    var lastPrimaryKeyAt = 0;

    function onGlobalKey(e) {
      if (e.defaultPrevented) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (pal) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closePalette(true);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          pal.input.focus();
        }
        return;
      }
      if (ctxState) return;
      if (document.querySelector('dialog[open]')) return;
      var key = e.key;
      var code = e.code || '';
      var mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey) {
        if (code === 'KeyK' || key === 'k' || key === 'K') {
          e.preventDefault();
          if (!e.repeat) openPalette();
          return;
        }
        if (/^Digit[1-5]$/.test(code)) {
          var tabs = visibleTabs();
          var n = Number(code.slice(5)) - 1;
          if (tabs[n]) {
            e.preventDefault();
            if (!e.repeat) switchTab(tabs[n], 'list');
          }
          return;
        }
        if (key === 'Enter') {
          // 한 동작이 끝나면 으뜸 단추가 다음 단추로 바뀌므로, 길게 누른 자동 반복과 방금 누른 뒤 0.8초 안의 다시 누름은 받지 않는다
          if (e.repeat || Date.now() - lastPrimaryKeyAt < 800) {
            e.preventDefault();
            return;
          }
          var primary = primaryIn(activeDetailPane());
          if (primary) {
            e.preventDefault();
            lastPrimaryKeyAt = Date.now();
            primary.click();
          }
          return;
        }
        if ((code === 'KeyZ' || key === 'z' || key === 'Z') && toastUndo && !isTypingTarget(e.target)) {
          e.preventDefault();
          if (!e.repeat) runToastUndo();
        }
        return;
      }
      if (mod || e.altKey) return;
      if (key === 'Escape') {
        if (state.sheet && isNarrow()) {
          e.preventDefault();
          setSheet(false, true);
        }
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (e.target && e.target.closest && e.target.closest('#scx-host')) return;
      var target = e.target;
      var listPane = activeListPane();
      var inListOrBody = !target || target === document.body || target === document.documentElement || Boolean(listPane && listPane.contains(target));
      if (e.shiftKey) return;
      if (code === 'KeyJ' || key === 'j' || key === 'J') {
        e.preventDefault();
        moveRow(1);
        return;
      }
      if (code === 'KeyK' || key === 'k' || key === 'K') {
        e.preventDefault();
        moveRow(-1);
        return;
      }
      if ((key === 'ArrowDown' || key === 'ArrowUp') && inListOrBody && state.activeTab !== 'order') {
        e.preventDefault();
        moveRow(key === 'ArrowDown' ? 1 : -1);
        return;
      }
      if (state.activeTab !== 'mail') return;
      var cur = listedThread(state.selectedThreadId);
      if (!cur) return;
      if (code === 'KeyE' || key === 'e' || key === 'E') {
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        var b = getThreadBucket(cur);
        if ((b === 'action' || b === 'review') && !isLocked()) {
          e.preventDefault();
          markThread(cur);
        }
        return;
      }
      if (code === 'KeyC' || key === 'c' || key === 'C') {
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        var draft = draftFor(cur);
        if (draft) {
          e.preventDefault();
          copyText(draft, null, '초안을 복사했습니다.');
        }
      }
    }

    renderBoxConnectHeaderAndButtons();
    renderBoxConnectBody();
    renderJobForm();
    renderDataRegions();
    document.addEventListener('keydown', onGlobalKey);
    // 단추에 초점을 둔 채 Enter를 길게 누르면 다시 그려진 같은 자리 단추가 거듭 눌리므로, 단추에서는 자동 반복 Enter를 받지 않는다
    document.addEventListener('keydown', function (e) {
      if (e.repeat && e.key === 'Enter' && e.target && e.target.closest && e.target.closest('button')) e.preventDefault();
    }, true);
    if (narrowMq) {
      var onNarrowChange = function () { updateSheetNav(); };
      if (typeof narrowMq.addEventListener === 'function') narrowMq.addEventListener('change', onNarrowChange);
      else if (typeof narrowMq.addListener === 'function') narrowMq.addListener(onNarrowChange);
    }

    if (typeof api.onChanged === 'function') {
      api.onChanged(function (incoming) {
        if (incoming && typeof incoming === 'object') {
          if (incoming.ok === true && incoming.data) {
            applyIncomingData(incoming.data);
            return;
          }
          if (
            Array.isArray(incoming.threads) ||
            Array.isArray(incoming.boxes) ||
            Array.isArray(incoming.quotes) ||
            Array.isArray(incoming.handoffs)
          ) {
            applyIncomingData(incoming);
            return;
          }
        }
        loadSnapshotQuietly();
      });
    }

    loadSnapshotQuietly();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountApp);
  } else {
    mountApp();
  }
})();
