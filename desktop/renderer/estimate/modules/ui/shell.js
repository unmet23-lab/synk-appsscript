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
  // watch: 연결하면서 먼저 읽어 두기를 함께 켤지. 고르기 전(null)에는 지금 상태를 따르고, 첫 메일함이면 켜져 있다
  // again: 다시 잇는 중인 메일함의 번호
  connectForm: {
    provider: 'gmail',
    address: '',
    password: '',
    watch: null,
    again: ''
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
