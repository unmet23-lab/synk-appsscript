'use strict';

// 관리자 화면 「솔리오」 칸(맡기기 설계 9장). 「맡기기」 판에서는 사장님이 맡긴 일을 받아 견적을 내고 결과물을 넘기며,
// 「결제 확인」 판에서는 결제에서 사람이 확인할 일(2단계 사람이 볼 목록)을 처리한다.
// 서버 계약은 /api/admin/solio-orders(맡기기)와 /api/admin/solio-money(결제 확인)이다. 둘 다 관리자 + CSRF + SYNK ID 세션을 보고,
// 쓰기는 최근 15분 안의 SYNK ID 로그인을 더 본다.
// 요청서, 사장님께 하는 말, 관리 메모는 모두 escape()를 거쳐 그린다. 쓰기는 모두 확인 창을 거치고,
// 처리됐는지 모르는 답은 같은 창에서 다시 보내지 않고 목록을 새로 읽게 한다(커뮤니티 칸과 같다).

const SOLIO_ORDERS_ADMIN = '/api/admin/solio-orders';
const SOLIO_MONEY_ADMIN = '/api/admin/solio-money';
const SOLIO_RESTORE_KEY = 'synk.admin.solio.pending';
const SOLIO_RESTORE_MS = 10 * 60 * 1000;
const SOLIO_STALE_MS = 60 * 1000;
// 견적 칸을 처음 채우는 값과 입력 한도. 서버의 SOLIO_ORDERS와 같다(admin-solio.test.mjs가 맞춰 본다).
const SOLIO_KINDS = {
  s15: { label: '15초 광고', n: 2900, days: 10, fixes: 2, gets: '15초 세로 영상 한 편' },
  photo: { label: '제품 사진', n: 1000, days: 3, fixes: 2, gets: '제품을 든 사진 5장' }
};
const SOLIO_LIMITS = { min: 1000, max: 30000, daysMax: 90, fixesMax: 5, text: 300, memo: 1000, link: 2048, autoDays: 7, quoteDays: 7 };
const SOLIO_HOSTS = ['workspace.synk.im', 'synk.im', 'drive.google.com', 'docs.google.com'];
const SOLIO_ORDER_ID = /^[a-f0-9]{32}$/;
const SOLIO_USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SOLIO_PAY_ID = /^(?:so-[a-f0-9]{32}-\d{1,6}-\d{1,6}|sc-[a-f0-9]{32}-1)$/;
const SOLIO_ISSUE_ID = /^[a-f0-9]{32}$/;
// 한 줄 칸(넘길 것, 사장님께 하는 말)에 들어가면 안 되는 글자. 관리 메모는 줄바꿈을 받는다.
const SOLIO_LINE_BREAKS = String.fromCharCode(0x2028, 0x2029);
const SOLIO_CONTROL = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f${SOLIO_LINE_BREAKS}]`);
const SOLIO_MEMO_CONTROL = new RegExp(`[\\u0000-\\u0008\\u000b\\u000c\\u000e-\\u001f\\u007f-\\u009f${SOLIO_LINE_BREAKS}]`);
// 붙여 넣은 글에 섞여 오는 보이지 않는 글자(폭 없는 공백, 방향 표시, 글자 묶음 표시). 사장님 앱은 이런 글자가 든 글을 받지 않고
// 서버(solio-orders.mjs HIDDEN)도 받지 않는다. 한 줄 칸에서는 지우고 보내고, 결과물 주소에서는 다시 넣어 달라고 한다.
const SOLIO_HIDDEN = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
const SOLIO_HIDDEN_ALL = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
// 한 줄 칸에 붙여 넣은 탭과 줄 나눔은 띄어쓰기로 바꿔 보낸다.
const SOLIO_LINE_SPACE = /[\t\n\v\f\r\u2028\u2029]/g;

const SOLIO_STATES = { asked: '새 의뢰', quoted: '견적 보냄', held: '만드는 중', made: '확인 기다림', trouble: '문제', check: '결제 확인 필요', done: '끝남', stopped: '닫힘' };
const SOLIO_OPEN = ['asked', 'quoted', 'held', 'made', 'trouble', 'check'];
const SOLIO_HELD = ['held', 'made', 'trouble', 'check'];
const SOLIO_FILTERS = [['open', '열린 일'], ['asked', '새 의뢰'], ['quoted', '견적 보냄'], ['held', '만드는 중'], ['made', '확인 기다림'], ['trouble', '문제'], ['check', '결제 확인 필요'], ['ended', '끝남']];
const SOLIO_FLAGS = { broken: '어긋남', late: '받을 날 지남', soon: '곧 돌려줌', check: '결제 확인 필요', closed: '결제 닫힘', gone: '계정 지움', mode: '다른 판매 설정' };
const SOLIO_END = {
  owner: '사장님 확인', auto: '자동 확인', staff: 'SYNK 마무리', withdraw: '사장님이 의뢰를 거둠', decline: 'SYNK가 맡지 않음',
  refuse: '사장님이 견적을 거절', 'quote-old': '견적 기한 지남', 'no-quote': '견적 없이 14일 지남', cancel: 'SYNK 취소',
  late: '받을 날이 지나 사장님이 거둠', 'late-auto': '30일 지나 돌려줌', account: '계정 지움', force: '어긋난 줄 닫음'
};
const SOLIO_TROUBLE = { diff: '약속과 달라요', open: '파일이 열리지 않아요', fix: '고칠 곳이 있어요' };
const SOLIO_CHECK_HOW = { owner: '사장님 확인', auto: '자동 확인', staff: 'SYNK 마무리' };
const SOLIO_BRIEF = [['name', '가게 이름'], ['line', '한 줄 소개'], ['field', '업종'], ['goods', '상품'], ['guests', '손님'], ['where', '쓸 곳'], ['mood', '분위기'], ['avoid', '피할 것']];
const SOLIO_ORDER_OPS = ['quote', 'decline', 'made', 'settle', 'cancel', 'note', 'refund', 'force'];
const SOLIO_MONEY_OPS = ['done', 'unfreeze', 'close', 'refunded', 'missing'];

// 결제 확인 판의 까닭(2단계 8-12). [이름, 무엇을 하면 되는지]
const SOLIO_WHY = {
  UNKNOWN: ['결과를 모르는 결제', '하루 넘게 결제 결과를 확인하지 못했어요. 결제한 곳에 이 결제의 기록이 없으면 「기록 없음 닫기」로 닫아요.'],
  MISMATCH: ['장부와 다른 결제 답', '금액이나 상점이 장부와 다른 답이 왔어요. 결제한 곳의 기록을 확인해요. 기록이 없으면 「기록 없음 닫기」로 닫아요.'],
  REFUND: ['멈춘 환불', '세 번 거절된 환불이에요. 결제한 곳에서 직접 돌려준 뒤 「환불 끝」을 눌러요.'],
  CHECK: ['바깥 취소로 멈춘 환불', '이 결제에 우리가 하지 않은 취소가 있어 환불을 보내지 않았어요. 결제한 곳에서 직접 돌려준 뒤 「환불 끝」을 눌러요.'],
  OUTSIDE: ['밖에서 취소된 충전', '결제한 곳에서 취소된 충전이라 남은 크레딧을 얼렸어요. 「풀기」로 뺄 크레딧을 정하거나, 남은 크레딧을 모두 돌려줬으면 「얼린 크레딧 닫기」를 골라요. 얼린 크레딧이 없는 결제의 줄은 「처리 끝내기」로 닫아요.'],
  ACCOUNT: ['계정을 지운 충전', '계정을 지워 남은 충전 크레딧을 얼렸어요. 돌려줄 돈을 돌려준 뒤 「풀기」나 「얼린 크레딧 닫기」로 정하고, 그다음 「처리 끝내기」로 이 줄을 닫아요.'],
  CREDITS: ['넣지 못한 크레딧', '돈을 받고 크레딧을 넣지 못해 하루 한 번 다시 넣고 있어요. 넣거나 더 넣지 않기로 정해지면 「처리 끝내기」로 닫을 수 있어요.'],
  CARD_MISMATCH: ['카드 기록 어긋남', '저장해 둔 카드가 등록한 카드와 달라 결제를 만들지 않았어요. 카드 기록을 확인해요.'],
  CHANNEL: ['결제 설정을 찾지 못함', '이 결제가 쓴 결제 설정을 찾지 못했어요. 설정을 확인한 뒤 「처리 끝내기」로 닫아요.'],
  CONFIG: ['우리 설정 탓의 거절', '우리 결제 설정 탓으로 거절됐어요. 돈은 나가지 않았어요. 설정을 고친 뒤 「처리 끝내기」로 닫아요.'],
  DROP: ['지워지지 않는 카드', '결제한 곳에서 카드 등록이 다섯 번 넘게 지워지지 않았어요. 하루 한 번 다시 지워 봐요.']
};

const SOLIO_LOGIN_TEXT = '솔리오 칸은 SYNK ID로 로그인했을 때만 쓸 수 있어요. 로그아웃한 뒤 「SYNK ID로 로그인」으로 다시 들어와 주세요.';
const SOLIO_UNCERTAIN = '처리됐는지 확인하지 못했어요. 이미 반영됐을 수도 있어요. 목록을 새로 불러와 결과를 먼저 확인해 주세요.';
const SOLIO_OFFLINE = '서버에 닿지 못했어요. 연결을 확인한 뒤 다시 해 주세요.';
const SOLIO_REAUTH_TEXT = '15분 안에 SYNK ID로 다시 로그인해야 이 일을 할 수 있어요.';
const SOLIO_COMMON_TEXT = { REAUTH_REQUIRED: SOLIO_REAUTH_TEXT, SYNK_LOGIN_REQUIRED: SOLIO_LOGIN_TEXT };
const SOLIO_ORDER_TEXT = {
  INVALID_INPUT: '보낸 값을 서버가 받지 않았어요. 입력한 값을 확인해 주세요.',
  NOT_FOUND: '그 주문을 찾지 못했어요.',
  // 바뀐 주문의 답(CHANGED 등)은 그 주문을 다시 읽어 옛 창을 닫은 뒤에 알린다(solioStaleOrder)
  CHANGED: '그사이 이 주문이 바뀌었어요. 지금 상태를 다시 불러왔으니 확인한 뒤 다시 해 주세요.',
  STATE: '지금 상태에서는 할 수 없는 일이에요. 지금 상태를 다시 불러왔어요.',
  DONE: '이미 끝난 주문이에요.',
  CHECK: '결제 확인을 기다리는 주문이에요. 마무리나 모두 돌려주는 취소만 할 수 있어요.',
  STOPPED: '이미 닫힌 주문이에요.',
  PAY_CHECK: '이 일에 잡은 결제 가운데 얼린 것이 있어요. 결제 확인 판에서 먼저 풀어 주세요.',
  PAY_CLOSED: '이 일에 잡은 결제 가운데 닫힌 것이 있어 모두 돌려주는 취소로만 끝낼 수 있어요.',
  FULL_ONLY: '일부 돌려주기는 사장님이 문제를 알린 주문에서만 할 수 있어요.',
  MODE: '다른 판매 설정의 주문이에요. 모두 돌려주는 취소, 메모, 돌려준 것 적기, 어긋난 줄 닫기만 할 수 있어요.',
  NOT_BROKEN: '지갑에 이 일에 잡아 둔 크레딧이 있어 어긋난 줄로 닫지 않았어요.',
  REFUND_OVER: '이 주문에 적은 돌려준 원의 합이 쓴 크레딧 값을 넘어요.',
  TEMPORARY_UNAVAILABLE: '지금은 처리하지 못했어요. 아무것도 바뀌지 않았으니 잠시 뒤 다시 해 주세요.'
};
const SOLIO_MONEY_TEXT = {
  NONE: '그 줄이나 결제를 찾지 못했어요. 이미 처리됐을 수 있으니 목록을 새로 불러와 확인해 주세요.',
  MODE: '다른 판매 설정의 줄이에요. 그 설정으로 띄운 서버에서 처리해요.',
  USE_REFUNDED: '환불이 끝나지 않은 줄은 「환불 끝」으로 닫아요.',
  USE_UNFREEZE: '얼린 충전은 「풀기」나 「얼린 크레딧 닫기」로 먼저 정해요.',
  WAIT_GRANT: '크레딧을 다시 넣는 중이에요. 넣거나 더 넣지 않기로 정해지면 닫을 수 있어요.',
  CHANGED: '그사이 바깥 취소 금액이나 앞서 푼 횟수가 바뀌었어요. 목록을 새로 불러와 다시 확인해 주세요.',
  NOT_FROZEN: '이미 풀렸거나 닫힌 결제예요.',
  SHORT: '뺄 크레딧이 얼린 크레딧보다 많아요.',
  CHANNEL: '이 결제의 결제 설정을 찾지 못해 확인할 일에 올렸어요.',
  UNAVAILABLE: '결제한 곳의 기록을 지금 읽지 못했어요. 잠시 뒤 다시 해 주세요.',
  NOT_REFUNDED: '결제한 곳에 이번 환불만큼 돌려준 기록이 아직 없어요. 돌려준 뒤 다시 눌러 주세요.',
  BUSY: '보내는 중이거나 보낸 지 10분이 안 된 결제예요. 잠시 뒤 다시 해 주세요.',
  FOUND: '결제한 곳에 기록이 있어요. 기록 없음으로 닫지 않았어요.'
};
// 같은 창에서 다시 보내지 않고 목록부터 새로 읽게 하는 답(그사이 바뀐 것)
const SOLIO_STALE_CODES = ['CHANGED', 'STATE', 'DONE', 'CHECK', 'STOPPED', 'NOT_FOUND', 'NONE', 'NOT_FROZEN', 'MODE'];
const SOLIO_LOCKING_CODES = ['REAUTH_REQUIRED', 'SYNK_LOGIN_REQUIRED'];

function newAdminSolioState() {
  return {
    view: 'orders', forbidden: false, forbiddenText: '',
    // cache: 주문 번호마다 가장 새 줄(rev가 큰 것). 목록, 찾기, 하나 읽기, 쓰기 답이 모두 여기에 넣는다.
    cache: new Map(),
    orders: { data: null, error: '', busy: false, seq: 0, at: 0 },
    money: { data: null, mode: undefined, error: '', busy: false, seq: 0, at: 0 },
    filter: 'open', q: '', found: null, sel: null,
    issue: null, pay: null,
    pending: null, restore: null, menu: null, menuFor: null,
    // unsure: 처리됐는지 모르는 답을 받은 줄('판:번호' → 그때 시각). 그 뒤에 그 판 목록을 새로 읽으면 지운다.
    unsure: new Map()
  };
}
let adminSolio = newAdminSolioState();
let solioFindClock = 0;

// savedAt을 주면 그때 남긴 저장본일 때만 지운다(그사이 다른 창이 남긴 저장본은 두고)
function solioForgetSaved(savedAt) {
  try {
    if (savedAt !== undefined) {
      const now = JSON.parse(sessionStorage.getItem(SOLIO_RESTORE_KEY) || 'null');
      if (now?.savedAt !== savedAt) return;
    }
    sessionStorage.removeItem(SOLIO_RESTORE_KEY);
  } catch {}
}
// 로그아웃, 계정 바꾸기, 세션 지우기에서 불린다. 페이지를 처음 띄울 때(아직 회사 사용자가 없을 때)는 다시 로그인에서 돌아온 저장본을 지우지 않는다.
function resetAdminSolio() {
  solioMenuClose();
  adminSolio = newAdminSolioState();
  if (typeof state === 'undefined' || state.user?.id) solioForgetSaved();
}

function adminSolioVisible() {
  return Boolean(typeof state !== 'undefined' && state.synkUserId && typeof adminCanUse === 'function' && adminCanUse());
}
// 지금 이 칸을 보고 있나. 허브는 다른 탭으로 옮겨도 마지막에 본 칸을 기억하니, 관리자 탭인지까지 본다.
function solioShowing() { return typeof adminHub !== 'undefined' && adminHub.section === 'solio' && state.tab === 'admin'; }
function solioStamp() { return typeof companyAuthSnapshot === 'function' ? companyAuthSnapshot() : { userId: state.user?.id || null }; }
function solioCurrent(stamp) { return typeof companyAuthCurrent === 'function' ? companyAuthCurrent(stamp) : state.user?.id === stamp.userId; }
function solioOrdersCall(body) { return api(SOLIO_ORDERS_ADMIN, body, 'POST'); }
function solioMoneyCall(body) { return api(SOLIO_MONEY_ADMIN, body, 'POST'); }

/* 글자 꼴 */
function solioInt(value) { return typeof adminInt === 'function' ? adminInt(value) : String(Number(value) || 0); }
function solioCredits(value) { return `${solioInt(value)}크레딧`; }
function solioWon(value) { return `${solioInt(value)}원`; }
function solioTime(ms) { return Number.isFinite(ms) && ms > 0 ? (typeof adminFormatDateTime === 'function' ? adminFormatDateTime(ms) : new Date(ms).toISOString()) : '없음'; }
function solioDay(ms) { return Number.isFinite(ms) && ms > 0 ? new Date(ms + 9 * 3600000).toISOString().slice(0, 10) : ''; }
function solioShort(id) { return typeof id === 'string' ? id.slice(0, 8) : ''; }
// 줄인 결제 번호: 앞부분과 끝자리를 함께 보여 줄인 것임을 알리고, 끝자리로만 나뉘는 결제도 가려 본다
function solioPayShort(pay) { const text = String(pay || ''); return text.length > 20 ? `${text.slice(0, 11)}…${text.slice(-6)}` : text; }
function solioKind(kind) { return SOLIO_KINDS[kind]?.label || '맡긴 일'; }
function solioAskedAt(row) { return typeof row?.asked === 'number' ? row.asked : row?.asked?.at; }
function solioRealUser(row) { return typeof row?.user === 'string' && SOLIO_USER_ID.test(row.user); }
function solioRid() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return 'a' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/* 줄 모음 */
// 더 새 줄만 넣는다. 늦게 도착한 옛 목록이 방금 쓴 답을 덮지 않게 rev를 본다(같은 rev는 시각 표시만 다를 수 있어 새것으로 바꾼다).
function solioPut(row) {
  if (!row || typeof row.id !== 'string' || !SOLIO_ORDER_ID.test(row.id)) return null;
  const old = adminSolio.cache.get(row.id);
  if (old && Number(old.rev) > Number(row.rev)) return old;
  adminSolio.cache.set(row.id, row);
  return row;
}
function solioRow(id) { return id ? adminSolio.cache.get(id) || null : null; }
function solioListRows() { return (adminSolio.orders.data?.ids || []).map(solioRow).filter(Boolean); }
function solioFoundRows() { return (adminSolio.found?.ids || []).map(solioRow).filter(Boolean); }
function solioTestOrder(row) { return String(row.mode).toUpperCase() === 'TEST'; }
function solioWorkRows() { return solioListRows().filter(row => !solioTestOrder(row)); }
function solioRowOpen(row) { return SOLIO_OPEN.includes(row?.state); }
function solioMatches(row, filter) {
  if (filter === 'open') return solioRowOpen(row);
  if (filter === 'ended') return !solioRowOpen(row);
  return row.state === filter;
}
// 열린 일은 손이 급한 차례(어긋남, 받을 날 지남, 문제, 곧 돌려줌, 결제 확인, 새 의뢰, 만드는 중, 그 밖)로, 같은 차례는 먼저 온 의뢰부터.
// 끝난 일은 최근에 끝난 것부터(설계 9장 「받을 날 지난 줄, 문제 줄, 곧 돌려줄 줄이 위로」).
function solioRank(row) {
  const flags = row.flags || [];
  if (flags.includes('broken')) return 0;
  if (flags.includes('late')) return 1;
  if (row.state === 'trouble') return 2;
  if (flags.includes('soon')) return 3;
  if (row.state === 'check') return 4;
  if (row.state === 'asked') return 5;
  if (row.state === 'held') return 6;
  return 7;
}
function solioSortRows(rows) {
  return rows.slice().sort((a, b) => {
    const aOpen = solioRowOpen(a), bOpen = solioRowOpen(b);
    if (aOpen !== bOpen) return aOpen ? -1 : 1;
    if (!aOpen) return (Number(b.end?.at) || 0) - (Number(a.end?.at) || 0);
    return solioRank(a) - solioRank(b) || (Number(solioAskedAt(a)) || 0) - (Number(solioAskedAt(b)) || 0);
  });
}
function solioVisibleRows() {
  if (adminSolio.found) return solioSortRows(solioFoundRows());
  return solioSortRows(solioListRows().filter(row => solioMatches(row, adminSolio.filter)));
}
// 관리자가 손대야 하는 일: 견적을 기다리는 의뢰, 만드는 중, 문제, 결제 확인, 어긋남. 확인을 기다리는 줄과 견적을 보낸 줄은 사장님 차례라 세지 않는다.
function solioTodoCount() {
  const orders = solioWorkRows().filter(row => ['asked', 'held', 'trouble', 'check'].includes(row.state) || (row.flags || []).includes('broken')).length;
  return orders + (Array.isArray(adminSolio.money.data) ? adminSolio.money.data.length : 0);
}
function solioIssue(id) { return (adminSolio.money.data || []).find(row => row.id === id) || null; }
function solioLots(row) { return Array.isArray(row?.lots) ? row.lots.filter(lot => lot && typeof lot.pay === 'string') : []; }
function solioLotSum(row, key) { return solioLots(row).filter(lot => lot[key] === true).reduce((sum, lot) => sum + (Number(lot.n) || 0), 0); }
// 끝난 뒤 돌려준 것을 적을 수 있는 결제 번호. 서버는 끝난 줄의 lots에 쓴 몫의 결제를 싣고, 그 결제로 쓴 몫까지만 받는다.
function solioRefundPays(row) {
  if (solioRowOpen(row)) return [];
  return [...new Set(solioLots(row).map(lot => lot.pay).filter(pay => SOLIO_PAY_ID.test(pay)))].filter(pay => solioRefundRoom(row, pay) > 0);
}
function solioRefundedWon(row, pay = null) {
  return (Array.isArray(row?.refunds) ? row.refunds : []).filter(item => pay === null || item?.pay === pay).reduce((sum, item) => sum + (Number(item?.won) || 0), 0);
}
// 더 적을 수 있는 원. 주문 전체로 쓴 몫과, 결제를 주면 그 결제로 쓴 몫을 함께 넘지 않는다(서버와 같은 셈).
function solioRefundRoom(row, pay = null) {
  const total = Math.max(0, (Number(row?.end?.used) || 0) * 100 - solioRefundedWon(row));
  if (pay === null) return total;
  const used = solioLots(row).filter(lot => lot.pay === pay).reduce((sum, lot) => sum + (Number(lot.n) || 0), 0);
  return Math.min(total, Math.max(0, used * 100 - solioRefundedWon(row, pay)));
}

// 그 상태에서 할 수 있는 동작(설계 6-1, 6-9, 6-10)
function solioActions(row) {
  if (!row) return [];
  const s = row.state, flags = row.flags || [], other = flags.includes('mode'), broken = flags.includes('broken'), closed = flags.includes('closed');
  const acts = [];
  if (!other && (s === 'asked' || s === 'quoted')) acts.push('quote', 'decline');
  if (!other && !broken && ['held', 'made', 'trouble'].includes(s)) acts.push('made');
  if (!other && !broken && !closed && (s === 'trouble' || s === 'check')) acts.push('settle');
  if (!broken && SOLIO_HELD.includes(s)) acts.push('cancel');
  if (broken && SOLIO_HELD.includes(s)) acts.push('force');
  // 돌려준 것 적기: 쓴 크레딧이 있고, 그 결제를 알고, 더 적을 원이 남았을 때만
  if ((s === 'done' || s === 'stopped') && (Number(row.end?.used) || 0) > 0 && solioRefundPays(row).length && solioRefundRoom(row) > 0) acts.push('refund');
  acts.push('note');
  return acts;
}
function solioIssueActions(row) {
  // 다른 판매 설정의 줄은 서버가 어떤 일도 받지 않는다(그 설정으로 띄운 서버에서 처리한다)
  if (!row || solioOtherMode(row)) return [];
  const acts = [];
  const pay = typeof row.pay === 'string' && SOLIO_PAY_ID.test(row.pay);
  if (pay && ['OUTSIDE', 'ACCOUNT'].includes(row.why) && Number.isSafeInteger(row.seen) && Number.isSafeInteger(row.round)) acts.push('unfreeze', 'close');
  if (pay && ['REFUND', 'CHECK'].includes(row.why)) acts.push('refunded');
  if (pay && ['UNKNOWN', 'MISMATCH'].includes(row.why)) acts.push('missing');
  acts.push('done');
  return acts;
}

/* 그리기 */
function adminSolioTabLabel() {
  const n = adminSolioVisible() && !adminSolio.forbidden ? solioTodoCount() : 0;
  return `솔리오${n ? ` <span class="solio-tab-count" aria-label="손댈 일 ${n}개">${solioInt(n)}</span>` : ''}`;
}
// 판매 설정은 결제한 곳의 시험 결제(TEST)와 실제 결제(LIVE) 가운데 하나다. 화면에는 우리말 이름으로 보인다.
const SOLIO_MODES = { TEST: '시험 결제', LIVE: '실제 결제' };
function solioModeName(mode) {
  if (!mode) return '없음';
  return Object.hasOwn(SOLIO_MODES, mode) ? SOLIO_MODES[mode] : String(mode);
}
function solioModeText() {
  const data = adminSolio.orders.data;
  if (!data) return '';
  return `판매 설정 ${escape(solioModeName(data.mode))}`;
}
function solioViewsMarkup() {
  const open = solioWorkRows().filter(solioRowOpen).length;
  const issues = Array.isArray(adminSolio.money.data) ? adminSolio.money.data.length : 0;
  return [['orders', '맡기기', open], ['money', '결제 확인', issues]].map(([key, label, n]) => {
    const on = adminSolio.view === key;
    return `<button type="button" class="solio-view ${on ? 'is-active' : ''}" data-solio-view="${key}" aria-pressed="${on}">${label}${n ? `<span class="solio-count">${solioInt(n)}</span>` : ''}</button>`;
  }).join('');
}
function solioRootState() { return !adminSolioVisible() ? 'login' : adminSolio.forbidden ? 'forbidden' : 'ready'; }
function adminSolioPanelMarkup() {
  // 로그인 안내에는 새로고침을 세우지 않는다(SYNK ID로 다시 들어와야 읽을 수 있다)
  const rootState = solioRootState();
  const head = `<header class="solio-head"><div class="solio-head-copy"><h2 id="solio-title">솔리오</h2><p>사장님이 맡긴 일을 받아 넘기고, 결제에서 사람이 확인할 일을 처리해요.</p></div>
    <div class="solio-head-tools"><span class="solio-mode" data-solio-mode>${solioModeText()}</span>${rootState === 'login' ? '' : '<button type="button" class="btn small quiet" data-solio-action="refresh">새로고침</button>'}</div></header>`;
  if (rootState === 'login') return `<section class="solio-admin" data-solio-root data-state="login" aria-labelledby="solio-title">${head}<p class="solio-feedback">${SOLIO_LOGIN_TEXT}</p></section>`;
  if (rootState === 'forbidden') return `<section class="solio-admin" data-solio-root data-state="forbidden" aria-labelledby="solio-title">${head}<p class="solio-feedback" role="alert">${escape(adminSolio.forbiddenText || SOLIO_LOGIN_TEXT)}</p></section>`;
  return `<section class="solio-admin" data-solio-root data-state="ready" aria-labelledby="solio-title">
    ${head}
    <nav class="solio-views" data-solio-views aria-label="솔리오 판">${solioViewsMarkup()}</nav>
    <div class="solio-board" data-solio-board data-view="${adminSolio.view}">${adminSolio.view === 'money' ? solioMoneyBoardMarkup() : solioOrdersBoardMarkup()}</div>
  </section>`;
}

/* 맡기기 판 */
function solioOrdersBoardMarkup() {
  return `<div class="solio-toolbar">
      <form class="solio-find" data-solio-form="find" role="search" autocomplete="off">
        <label class="admin-sr" for="solio-find-q">가게 이름이나 번호로 찾기</label>
        <input id="solio-find-q" type="search" name="q" value="${escape(adminSolio.q)}" placeholder="가게 이름이나 번호로 찾기 ( / )" spellcheck="false" maxlength="64" data-solio-find>
        <button type="submit" class="btn small">찾기</button>
      </form>
      <div class="solio-filters" data-solio-filters>${solioFiltersMarkup()}</div>
    </div>
    <div class="solio-split${solioRow(adminSolio.sel) ? ' has-detail' : ''}" data-solio-split>${solioOrdersSplitMarkup()}</div>`;
}
function solioFiltersMarkup() {
  const f = adminSolio.found;
  if (f) {
    const what = f.kind === 'user' ? '이 계정의 모든 줄' : f.kind === 'part' ? '불러온 줄에서 찾은 주문' : '찾은 주문';
    const text = f.busy && !f.ids.length ? '찾는 중이에요.' : f.error ? escape(f.error) : `${what} ${solioInt(f.ids.length)}개`;
    return `<p class="solio-found" role="status"><span>${text}</span><button type="button" class="btn small quiet" data-solio-action="clear-find">모든 줄 보기</button></p>`;
  }
  const rows = solioListRows();
  return `<div class="solio-filter-row" role="group" aria-label="상태로 거르기">${SOLIO_FILTERS.map(([key, label]) => {
    const matches = rows.filter(row => solioMatches(row, key)), on = adminSolio.filter === key;
    const tests = matches.filter(solioTestOrder).length, n = matches.length - tests;
    const extra = tests ? ' (시험 ' + solioInt(tests) + ')' : '';
    return `<button type="button" class="solio-filter ${on ? 'is-active' : ''}" data-solio-filter="${key}" aria-pressed="${on}">${label}<span class="solio-count">${solioInt(n)}</span>${extra}</button>`;
  }).join('')}</div>`;
}
function solioOrdersSplitMarkup() {
  const row = solioRow(adminSolio.sel);
  return `<div class="solio-list" data-solio-list>${solioOrdersListMarkup()}</div>${row ? solioDetailMarkup(row) : '<aside class="solio-detail is-empty" data-solio-detail><p>목록에서 일을 고르면 요청서와 할 일이 여기에 보여요. 화살표 키로 줄을 옮길 수 있어요.</p></aside>'}`;
}
function solioOrdersListMarkup() {
  const o = adminSolio.orders, f = adminSolio.found;
  if (!f) {
    if (o.error) return `<p class="solio-feedback" role="alert">${escape(o.error)} <button type="button" class="btn small" data-solio-action="refresh">다시 시도</button></p>`;
    if (!o.data) return '<p class="solio-feedback" role="status">맡긴 일을 불러오는 중이에요.</p>';
  } else if (f.busy && !f.ids.length) return '<p class="solio-feedback">찾는 중이에요.</p>';
  else if (f.error && !f.ids.length) return `<p class="solio-feedback">${f.kind === 'bad' || f.kind === 'part' ? '가게 이름, 목록의 짧은 번호, 계정 번호 앞자리는 불러온 줄에서 바로 찾아요. 주문 번호 32자나 계정 번호 전체를 넣으면 지난 줄까지 찾아요.' : f.gone ? '번호를 고쳐 다시 찾거나 「모든 줄 보기」로 돌아가 주세요.' : '잠시 뒤 「찾기」를 다시 누르거나 「모든 줄 보기」로 돌아가 주세요.'}</p>`;
  const rows = solioVisibleRows();
  if (!rows.length) return `<p class="solio-feedback">${f ? '찾은 줄이 없어요.' : adminSolio.filter === 'open' ? '지금 열린 일이 없어요.' : '이 상태의 일이 없어요.'}</p>`;
  const focusId = rows.some(row => row.id === adminSolio.sel) ? adminSolio.sel : rows[0].id;
  return `<table class="solio-table" aria-label="맡긴 일 목록">
    <thead><tr><th scope="col">상태</th><th scope="col">가게</th><th scope="col">일</th><th scope="col">보낸 날</th><th scope="col">받을 날</th></tr></thead>
    <tbody>${rows.map(row => solioRowMarkup(row, row.id === focusId)).join('')}</tbody></table>`;
}
function solioDueText(row) {
  if (row.hold?.dueDay && SOLIO_HELD.includes(row.state)) return escape(row.hold.dueDay);
  if (row.state === 'quoted' && row.quote?.until) return `견적 기한 ${escape(solioDay(row.quote.until - 1))}`;
  if (row.end?.at) return `${escape(solioDay(row.end.at))} 끝`;
  return '';
}
// 결제 확인 표시는 늘 「결제 확인 필요」 상태와 함께 오니 상태 이름만 보인다
function solioFlagsMarkup(row) {
  const test = solioTestOrder(row) ? '<span class="solio-flag is-mode">시험 의뢰</span>' : '';
  return test + (row.flags || []).filter(flag => SOLIO_FLAGS[flag] && !(flag === 'check' && row.state === 'check')).map(flag => `<span class="solio-flag is-${flag}">${SOLIO_FLAGS[flag]}</span>`).join('');
}
function solioRowMarkup(row, tabbable) {
  const on = adminSolio.sel === row.id;
  return `<tr class="solio-row ${on ? 'is-selected' : ''}" data-solio-row="${escape(row.id)}" tabindex="${tabbable ? '0' : '-1'}" aria-selected="${on}">
    <td><span class="solio-state is-${escape(row.state)}">${SOLIO_STATES[row.state] || '알 수 없음'}</span>${solioFlagsMarkup(row)}</td>
    <td class="solio-name"><strong>${escape(row.brief?.name || '이름 없는 가게')}</strong><small>${escape(solioShort(row.id))}</small></td>
    <td class="solio-kind">${solioKind(row.kind)}</td>
    <td class="solio-num" data-label="보낸 날">${escape(solioDay(solioAskedAt(row)))}</td>
    <td class="solio-num"${row.hold?.dueDay && SOLIO_HELD.includes(row.state) ? ' data-label="받을 날"' : ''}>${solioDueText(row)}</td>
  </tr>`;
}
const SOLIO_ACTION_LABELS = {
  quote: row => row.state === 'quoted' ? '견적 다시 내기' : '견적 내기',
  decline: () => '맡지 않기',
  made: row => row.made ? '다시 넘기기' : '결과물 넘기기',
  settle: () => '마무리',
  cancel: row => row.state === 'trouble' && !(row.flags || []).includes('mode') ? '취소하고 돌려주기' : '모두 돌려주고 취소',
  note: () => '메모 더하기',
  refund: () => '돌려준 것 적기',
  force: () => '어긋난 줄 닫기'
};
function solioDetailNotes(row) {
  const flags = row.flags || [], notes = [];
  if (flags.includes('broken')) notes.push(['danger', '사장님 지갑에 이 일로 잡아 둔 크레딧이 없어요. 메모를 남긴 뒤 「어긋난 줄 닫기」로 닫아 주세요. 닫아도 크레딧은 움직이지 않아요.']);
  if (flags.includes('mode')) notes.push(['warn', '지금 판매 설정과 다른 줄이에요. 모두 돌려주는 취소, 메모, 돌려준 것 적기, 어긋난 줄 닫기만 할 수 있어요.']);
  if (flags.includes('closed')) notes.push(['danger', '이 일에 잡은 결제 가운데 닫힌 것이 있어요. 결제가 닫혀 취소로만 끝낼 수 있어요. 닫힌 몫은 돌아가지 않고, 일 값도 받지 못해요.']);
  else if (solioLotSum(row, 'frozen') > 0 && SOLIO_HELD.includes(row.state)) notes.push(['warn', '이 일에 잡은 결제 가운데 얼린 것이 있어요. 결제 확인 판에서 풀어야 마무리할 수 있어요.']);
  if (flags.includes('late')) notes.push(['danger', `받을 날(${escape(row.hold?.dueDay || '')})이 지났어요. 받을 날이 끝나고 사흘이 지나면 사장님이 맡긴 크레딧을 거둘 수 있어요.`]);
  if (flags.includes('soon') && row.stale) notes.push(['warn', `${escape(solioTime(row.stale))}에 저절로 닫히고 잡아 둔 크레딧은 사장님께 돌아가요.`]);
  if (flags.includes('gone')) notes.push(['warn', '사장님이 계정을 지웠어요.']);
  return notes.map(([tone, text]) => `<p class="solio-note is-${tone}">${text}</p>`).join('');
}
function solioDetailMarkup(row) {
  const acts = solioActions(row);
  // 꽉 찬 단추는 그 상태의 주된 일 하나(견적, 넘기기, 마무리 가운데 먼저 오는 것)만
  const lead = acts.find(op => ['quote', 'made', 'settle'].includes(op));
  const brief = row.brief && typeof row.brief === 'object' ? row.brief : null;
  const real = solioRealUser(row);
  return `<aside class="solio-detail" data-solio-detail aria-labelledby="solio-detail-title">
    <header class="solio-detail-head">
      <div class="solio-back"><button type="button" class="btn small quiet" data-solio-action="back">목록으로</button></div>
      <p class="solio-kicker"><span>${solioKind(row.kind)}</span><span class="solio-mono">${escape(solioShort(row.id))}</span></p>
      <h3 id="solio-detail-title" tabindex="-1">${escape(brief?.name || '이름 없는 가게')}</h3>
      <p class="solio-detail-state"><span class="solio-state is-${escape(row.state)}">${SOLIO_STATES[row.state] || '알 수 없음'}</span>${row.state === 'trouble' && row.trouble ? `<span>${SOLIO_TROUBLE[row.trouble.why] || '문제'}</span>` : ''}${row.end ? `<span>${SOLIO_END[row.end.how] || '끝'}</span>` : ''}${solioFlagsMarkup(row)}</p>
      ${real ? `<div class="solio-detail-tools"><button type="button" class="btn small quiet" data-solio-action="member" data-id="${escape(row.id)}">회원 보기</button><button type="button" class="btn small quiet" data-solio-action="find-user" data-id="${escape(row.id)}">이 계정의 줄</button></div>` : ''}
    </header>
    ${solioDetailNotes(row)}
    <section class="solio-sec solio-acts" aria-label="할 일">${acts.map(op => `<button type="button" class="btn small ${op === lead ? 'primary' : op === 'force' ? 'danger' : 'quiet'}" data-solio-op="${op}" data-id="${escape(row.id)}">${SOLIO_ACTION_LABELS[op](row)}</button>`).join('')}</section>
    <section class="solio-sec"><h4>요청서</h4>${brief ? `<dl class="solio-kv">${SOLIO_BRIEF.map(([key, label]) => `<div><dt>${label}</dt><dd>${brief[key] ? escape(brief[key]) : '<span class="solio-muted">비어 있음</span>'}</dd></div>`).join('')}</dl>` : '<p class="solio-muted">요청서가 없어요(정리됐거나 계정을 지웠어요).</p>'}</section>
    <section class="solio-sec"><h4>흐름</h4><ol class="solio-flow">${solioFlowMarkup(row)}</ol></section>
    ${solioLotsMarkup(row)}
    ${solioRefundsMarkup(row)}
    ${solioNotesMarkup(row)}
    <footer class="solio-sec solio-ids">
      <dl class="solio-kv">
        <div><dt>주문 번호</dt><dd class="solio-mono">${escape(row.id)} <button type="button" class="solio-link" data-solio-action="copy" data-copy="${escape(row.id)}">복사</button></dd></div>
        <div><dt>계정 번호</dt><dd class="solio-mono">${escape(row.user || '')}${real ? ` <button type="button" class="solio-link" data-solio-action="copy" data-copy="${escape(row.user)}">복사</button>` : ''}</dd></div>
        <div><dt>판매 설정</dt><dd>${escape(solioModeName(row.mode))}</dd></div>
        <div><dt>고친 차례</dt><dd class="solio-num">${solioInt(row.rev)}</dd></div>
      </dl>
    </footer>
  </aside>`;
}
function solioFlowMarkup(row) {
  const items = [];
  const item = (title, body, at) => items.push(`<li><div class="solio-flow-head"><strong>${title}</strong><span class="solio-num">${escape(solioTime(at))}</span></div>${body ? `<div class="solio-flow-body">${body}</div>` : ''}</li>`);
  item('의뢰가 왔어요', '', solioAskedAt(row));
  const q = row.quote;
  if (q) item(q.round > 1 ? `견적 ${solioInt(q.round)}번째` : '견적', `<p>${solioCredits(q.n)}, 맡긴 날부터 ${solioInt(q.days)}일, 수정 ${solioInt(q.fixes)}번</p><p>넘길 것: ${escape(q.gets || '')}</p>${q.say ? `<p>사장님께 한 말: ${escape(q.say)}</p>` : ''}${row.state === 'quoted' ? `<p class="solio-muted">견적 기한 ${escape(solioTime(q.until))}</p>` : ''}`, q.at);
  const h = row.hold;
  if (h) item('사장님이 맡겼어요', `<p>${solioCredits(h.n)} 잡음${h.d ? ` (견적 ${solioCredits(h.list)}에서 할인 ${solioCredits(h.d)})` : ''}</p><p>받을 날 ${escape(h.dueDay || '')}</p>`, h.at);
  const m = row.made;
  if (m) item(m.round > 1 ? `${solioInt(m.round)}번째로 넘겼어요` : '결과물을 넘겼어요', `<p>${solioLinkMarkup(m.link)}</p>${m.say ? `<p>사장님께 한 말: ${escape(m.say)}</p>` : ''}${m.auto && row.state === 'made' ? `<p class="solio-muted">${escape(solioTime(m.auto))}까지 답이 없으면 확인으로 봐요.</p>` : ''}`, m.at);
  const t = row.trouble;
  if (t) item('사장님이 문제를 알렸어요', `<p>${SOLIO_TROUBLE[t.why] || '문제'}</p>${q ? `<p class="solio-muted">약속한 수정 ${solioInt(q.fixes)}번 가운데 ${solioInt(row.fixUsed || 0)}번을 썼어요.</p>` : ''}`, t.at);
  const c = row.check;
  if (c) item('결제 확인을 기다려요', `<p>${SOLIO_CHECK_HOW[c.how] || '끝내기'} 때 잡은 결제가 얼었거나 닫혀 있었어요.</p>${c.seenAt ? `<p class="solio-muted">마지막으로 다시 본 때 ${escape(solioTime(c.seenAt))}</p>` : ''}`, c.at);
  const e = row.end;
  if (e) {
    const parts = [`쓴 ${solioCredits(e.used || 0)}`, `돌아간 ${solioCredits(e.back || 0)}`];
    if (e.gone) parts.push(`결제가 닫혀 돌아가지 못한 ${solioCredits(e.gone)}`);
    if (e.frozen) parts.push(`얼린 채 돌아간 ${solioCredits(e.frozen)}`);
    item(SOLIO_END[e.how] || '끝났어요', `<p>${parts.join(', ')}</p>${e.fee ? `<p class="solio-muted">수수료 ${solioWon(e.fee)}</p>` : ''}${e.say ? `<p>사장님께 한 말: ${escape(e.say)}</p>` : ''}`, e.at);
  }
  return items.join('');
}
// 넘긴 주소는 서버가 정해 둔 곳만 받는다. 화면에서도 같은 규칙을 다시 지킨 주소만 누를 수 있게 그린다.
function solioLinkMarkup(link) {
  const safe = solioLinkProblem(link) ? null : solioParseLink(link);
  if (!safe) return `<span class="solio-mono">${escape(link || '')}</span>`;
  return `<a class="solio-mono" href="${escape(safe.href)}" target="_blank" rel="noopener noreferrer">${escape(safe.host)}${escape(safe.pathname.length > 1 ? safe.pathname.slice(0, 48) : '')}</a>`;
}
function solioLotsMarkup(row) {
  const lots = solioLots(row);
  if (!solioRowOpen(row)) {
    // 끝난 줄의 lots는 쓴 몫의 결제다(끝난 뒤 돌려준 것을 적을 때 고른다)
    if (!(Number(row.end?.used) > 0)) return '';
    if (!lots.length) return '<section class="solio-sec"><h4>쓴 크레딧의 결제</h4><p class="solio-note is-danger">쓴 크레딧의 결제를 찾지 못해 끝난 뒤 돌려준 것을 적을 수 없어요.</p></section>';
    return `<section class="solio-sec"><h4>쓴 크레딧의 결제</h4><table class="solio-mini"><thead><tr><th scope="col">결제 번호</th><th scope="col">크레딧</th></tr></thead><tbody>${lots.map(lot => `<tr>
    <td><button type="button" class="solio-link solio-mono" data-solio-action="go-pay" data-pay="${escape(lot.pay)}" title="결제 확인 판에서 이 결제 보기">${escape(solioPayShort(lot.pay))}</button></td>
    <td class="solio-num">${solioInt(lot.n)}</td></tr>`).join('')}</tbody></table></section>`;
  }
  if (!lots.length) {
    if (SOLIO_HELD.includes(row.state) && row.lots === null) return '<section class="solio-sec"><h4>잡은 크레딧</h4><p class="solio-note is-danger">지갑에서 이 일에 잡아 둔 크레딧을 찾지 못했어요.</p></section>';
    return '';
  }
  return `<section class="solio-sec"><h4>잡은 크레딧</h4><table class="solio-mini"><thead><tr><th scope="col">결제 번호</th><th scope="col">크레딧</th><th scope="col">결제</th></tr></thead><tbody>${lots.map(lot => `<tr>
    <td><button type="button" class="solio-link solio-mono" data-solio-action="go-pay" data-pay="${escape(lot.pay)}" title="결제 확인 판에서 이 결제 보기">${escape(solioPayShort(lot.pay))}</button></td>
    <td class="solio-num">${solioInt(lot.n)}</td>
    <td>${lot.closed ? '<span class="solio-flag is-closed">닫힘</span>' : lot.frozen ? '<span class="solio-flag is-check">얼림</span>' : '<span class="solio-muted">그대로</span>'}</td></tr>`).join('')}</tbody></table></section>`;
}
function solioRefundsMarkup(row) {
  const list = Array.isArray(row.refunds) ? row.refunds : [];
  if (!list.length) return '';
  return `<section class="solio-sec"><h4>끝난 뒤 돌려준 기록</h4><ul class="solio-plain">${list.map(item => `<li><span class="solio-mono">${escape(solioPayShort(item.pay))}</span><span class="solio-num">${solioWon(item.won)}</span><span class="solio-muted">${escape(solioTime(item.at))}</span></li>`).join('')}</ul><p class="solio-muted">더 적을 수 있는 원 ${solioWon(solioRefundRoom(row))}</p></section>`;
}
// 관리 메모 기록의 동작 이름. 지난 일이라 지금 상태에 따라 바뀌는 단추 이름 대신 한 가지 이름을 쓴다(일부만 돌려준 취소도 「취소」).
const SOLIO_NOTE_ACTS = { quote: '견적', decline: '맡지 않기', made: '결과물 넘기기', settle: '마무리', cancel: '취소', note: '메모', refund: '돌려준 것 적기', force: '어긋난 줄 닫기' };
function solioNotesMarkup(row) {
  const list = Array.isArray(row.notes) ? row.notes : [];
  if (!list.length) return '';
  return `<section class="solio-sec"><h4>관리 메모</h4><ul class="solio-notes">${list.map(note => `<li><div class="solio-flow-head"><strong>${Object.hasOwn(SOLIO_NOTE_ACTS, note.act) ? SOLIO_NOTE_ACTS[note.act] : '메모'}</strong><span class="solio-num">${escape(solioTime(note.at))}</span></div><p>${escape(note.text || '')}</p></li>`).join('')}</ul></section>`;
}

/* 결제 확인 판 */
function solioMoneyBoardMarkup() {
  const pay = adminSolio.pay;
  const bar = pay ? `<p class="solio-found" role="status"><span>결제 <span class="solio-mono">${escape(solioPayShort(pay))}</span>의 줄만 보고 있어요.</span><button type="button" class="btn small quiet" data-solio-action="clear-pay">모든 줄 보기</button></p>` : '';
  return `<div class="solio-toolbar">${bar || '<p class="solio-muted solio-money-lead">결제가 장부와 어긋났거나 사람이 정해야 하는 일이에요. 줄을 고르면 할 일이 보여요.</p>'}</div>
    <div class="solio-split${solioIssue(adminSolio.issue) ? ' has-detail' : ''}" data-solio-split>${solioMoneySplitMarkup()}</div>`;
}
function solioMoneyRows() {
  const rows = Array.isArray(adminSolio.money.data) ? adminSolio.money.data : [];
  return adminSolio.pay ? rows.filter(row => row.pay === adminSolio.pay) : rows;
}
function solioMoneySplitMarkup() {
  const issue = solioIssue(adminSolio.issue);
  return `<div class="solio-list" data-solio-list>${solioMoneyListMarkup()}</div>${issue ? solioIssueMarkup(issue) : `<aside class="solio-detail is-empty" data-solio-detail><p>${adminSolio.pay && Array.isArray(adminSolio.money.data) && !solioMoneyRows().length ? '이 결제에는 열린 확인할 일이 없어요.' : '줄을 고르면 무엇을 하면 되는지와 할 일이 여기에 보여요.'}</p></aside>`}`;
}
function solioMoneyListMarkup() {
  const m = adminSolio.money;
  if (m.error) return `<p class="solio-feedback" role="alert">${escape(m.error)} <button type="button" class="btn small" data-solio-action="refresh">다시 시도</button></p>`;
  if (!Array.isArray(m.data)) return '<p class="solio-feedback" role="status">확인할 일을 불러오는 중이에요.</p>';
  const rows = solioMoneyRows();
  if (!rows.length) return `<p class="solio-feedback">${adminSolio.pay ? '이 결제에는 열린 확인할 일이 없어요.' : '지금 확인할 일이 없어요.'}</p>`;
  const focusId = rows.some(row => row.id === adminSolio.issue) ? adminSolio.issue : rows[0].id;
  return `<table class="solio-table" aria-label="결제 확인 목록">
    <thead><tr><th scope="col">까닭</th><th scope="col">결제 번호</th><th scope="col">금액</th><th scope="col">생긴 때</th></tr></thead>
    <tbody>${rows.map(row => {
      const on = adminSolio.issue === row.id;
      return `<tr class="solio-row ${on ? 'is-selected' : ''}" data-solio-issue="${escape(row.id)}" tabindex="${row.id === focusId ? '0' : '-1'}" aria-selected="${on}">
        <td><strong>${escape(SOLIO_WHY[row.why]?.[0] || row.why || '확인할 일')}</strong>${solioOtherMode(row) ? '<span class="solio-flag is-mode">다른 판매 설정</span>' : ''}</td>
        ${row.pay ? `<td class="solio-mono" title="${escape(row.pay)}">${escape(solioPayShort(row.pay))}</td>` : '<td class="solio-muted">없음</td>'}
        <td class="solio-num">${row.won ? solioWon(row.won) : ''}</td>
        <td class="solio-num">${escape(solioDay(row.at))}</td></tr>`;
    }).join('')}</tbody></table>`;
}
// 지금 판매 설정은 결제 확인 목록과 한 답으로 온다. 맡기기 목록을 읽지 못한 동안에도 다른 설정의 줄을 가려낸다.
function solioOtherMode(issue) { return adminSolio.money.mode !== undefined && issue.mode !== adminSolio.money.mode; }
const SOLIO_MONEY_LABELS = { unfreeze: '풀기', close: '얼린 크레딧 닫기', refunded: '환불 끝', missing: '기록 없음 닫기', done: '처리 끝내기' };
function solioIssueMarkup(issue) {
  const [name, help] = SOLIO_WHY[issue.why] || ['확인할 일', '결제 기록을 확인한 뒤 「처리 끝내기」로 닫아요.'];
  const acts = solioIssueActions(issue);
  const refunded = adminSolio.orders.data?.refunds?.[issue.pay];
  const related = solioListRows().concat(solioFoundRows()).filter((row, i, all) => all.findIndex(other => other.id === row.id) === i && solioLots(row).some(lot => lot.pay === issue.pay));
  return `<aside class="solio-detail" data-solio-detail aria-labelledby="solio-issue-title">
    <header class="solio-detail-head">
      <div class="solio-back"><button type="button" class="btn small quiet" data-solio-action="back">목록으로</button></div>
      <p class="solio-kicker"><span>결제 확인</span><span class="solio-mono">${escape(solioShort(issue.id))}</span></p>
      <h3 id="solio-issue-title" tabindex="-1">${escape(name)}</h3>
    </header>
    <p class="solio-help">${escape(help)}</p>
    ${solioOtherMode(issue) ? '<p class="solio-note is-warn">지금 판매 설정과 다른 줄이에요. 그 설정으로 띄운 서버에서 처리해요.</p>' : ''}
    ${acts.length ? `<section class="solio-sec solio-acts" aria-label="할 일">${acts.map(op => `<button type="button" class="btn small ${op === 'done' ? 'quiet' : op === 'close' ? 'danger' : 'primary'}" data-solio-money="${op}" data-id="${escape(issue.id)}">${SOLIO_MONEY_LABELS[op]}</button>`).join('')}</section>` : ''}
    <section class="solio-sec"><dl class="solio-kv">
      <div><dt>결제 번호</dt><dd class="solio-mono">${issue.pay ? `${escape(issue.pay)} <button type="button" class="solio-link" data-solio-action="copy" data-copy="${escape(issue.pay)}">복사</button>` : '없음'}</dd></div>
      <div><dt>금액</dt><dd class="solio-num">${issue.won ? solioWon(issue.won) : '없음'}</dd></div>
      <div><dt>계정 표시</dt><dd class="solio-mono">${escape(issue.user || '없음')}</dd></div>
      <div><dt>생긴 때</dt><dd>${escape(solioTime(issue.at))}</dd></div>
      <div><dt>다시 본 때</dt><dd>${escape(solioTime(issue.seenAt))}</dd></div>
      <div><dt>판매 설정</dt><dd>${escape(solioModeName(issue.mode))}</dd></div>
      ${Number.isSafeInteger(issue.seen) ? `<div><dt>바깥 취소 합</dt><dd class="solio-num">${solioWon(issue.seen)}</dd></div><div><dt>앞서 푼 횟수</dt><dd class="solio-num">${solioInt(issue.round)}번</dd></div>` : ''}
      ${issue.pay && Number.isSafeInteger(refunded) ? `<div><dt>끝난 뒤 돌려준 원</dt><dd class="solio-num">${solioWon(refunded)}</dd></div>` : ''}
    </dl></section>
    ${related.length ? `<section class="solio-sec"><h4>이 결제로 잡은 일</h4><ul class="solio-plain">${related.map(row => `<li><button type="button" class="solio-link" data-solio-action="go-order" data-id="${escape(row.id)}">${escape(row.brief?.name || '이름 없는 가게')}</button><span>${SOLIO_STATES[row.state] || ''}</span><span class="solio-mono">${escape(solioShort(row.id))}</span></li>`).join('')}</ul></section>` : ''}
  </aside>`;
}

/* 칸 다시 그리기 */
// 칸 전체를 다시 그리면 찾기 칸의 글과 초점이 사라지니, 판이 그대로면 바뀌는 부분만 바꾼다.
function solioFocusKeep(root) {
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  if (!active || !root?.contains?.(active)) return null;
  if (active.dataset?.solioRow) return { row: active.dataset.solioRow };
  if (active.dataset?.solioIssue) return { issue: active.dataset.solioIssue };
  if (active.dataset?.solioView) return { view: active.dataset.solioView };
  if (active.dataset?.solioFilter) return { filter: active.dataset.solioFilter };
  if (active.matches?.('[data-solio-find]')) return { find: true };
  if (active.closest?.('[data-solio-detail]')) {
    // 자세히 안에서 누르던 단추를 다시 찾을 수 있게 그 단추의 표시를 남긴다
    // (같은 동작의 단추가 여럿인 「이 결제로 잡은 일」처럼 data-id로 나뉘는 단추는 그 번호까지)
    const d = active.dataset || {}, q = value => (globalThis.CSS?.escape ? CSS.escape(value) : String(value).replace(/["\\]/g, '\\$&'));
    const which = d.pay ? `[data-pay="${q(d.pay)}"]` : d.copy ? `[data-copy="${q(d.copy)}"]` : d.id ? `[data-id="${q(d.id)}"]` : '';
    const pick = d.solioOp ? `[data-solio-op="${q(d.solioOp)}"]` : d.solioMoney ? `[data-solio-money="${q(d.solioMoney)}"]` : d.solioAction ? `[data-solio-action="${q(d.solioAction)}"]${which}` : '';
    return { detail: true, pick };
  }
  return null;
}
function solioFocusRestore(root, keep) {
  if (!keep || !root?.querySelector) return;
  let target = null;
  if (keep.row) target = root.querySelector(`[data-solio-row="${keep.row}"]`) || root.querySelector('[data-solio-row][tabindex="0"]');
  else if (keep.issue) target = root.querySelector(`[data-solio-issue="${keep.issue}"]`) || root.querySelector('[data-solio-issue][tabindex="0"]');
  else if (keep.view) target = root.querySelector(`[data-solio-view="${keep.view}"]`);
  else if (keep.filter) target = root.querySelector(`[data-solio-filter="${keep.filter}"]`);
  else if (keep.find) target = root.querySelector('[data-solio-find]');
  else if (keep.detail) target = (keep.pick && root.querySelector(`[data-solio-detail] ${keep.pick}`)) || root.querySelector('[data-solio-detail] h3');
  target?.focus?.({ preventScroll: true });
}
function adminSolioMount(panel) {
  if (!panel) return;
  const root = panel.querySelector('[data-solio-root]');
  const board = root?.querySelector('[data-solio-board]');
  const keep = solioFocusKeep(panel);
  if (!root || root.dataset.state !== solioRootState() || !board || board.dataset.view !== adminSolio.view) {
    panel.innerHTML = adminSolioPanelMarkup();
    solioFocusRestore(panel, keep);
    return;
  }
  const mode = root.querySelector('[data-solio-mode]'); if (mode) mode.innerHTML = solioModeText();
  const views = root.querySelector('[data-solio-views]'); if (views) views.innerHTML = solioViewsMarkup();
  if (adminSolio.view === 'orders') {
    const filters = root.querySelector('[data-solio-filters]'); if (filters) filters.innerHTML = solioFiltersMarkup();
    const split = root.querySelector('[data-solio-split]'); if (split) { split.innerHTML = solioOrdersSplitMarkup(); split.classList.toggle('has-detail', Boolean(solioRow(adminSolio.sel))); }
  } else board.innerHTML = solioMoneyBoardMarkup();
  solioFocusRestore(panel, keep);
}
function solioPaint() {
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  const tab = document.querySelector('.admin-hub [data-hub-section="solio"]');
  if (tab) tab.innerHTML = adminSolioTabLabel();
  if (typeof adminHub === 'undefined' || adminHub.section !== 'solio') return;
  adminSolioMount(document.querySelector('.admin-hub [data-hub-panel="solio"]'));
}

/* 읽기 */
function solioNoteForbidden(err) {
  if (!err || err.status !== 403) return false;
  adminSolio.forbidden = true;
  adminSolio.forbiddenText = err.code === 'SYNK_LOGIN_REQUIRED' ? SOLIO_LOGIN_TEXT : (err.message || SOLIO_LOGIN_TEXT);
  return true;
}
function solioErrorText(err, board, fallback = '처리하지 못했어요.') {
  const code = typeof err?.code === 'string' ? err.code : '';
  const table = board === 'money' ? SOLIO_MONEY_TEXT : SOLIO_ORDER_TEXT;
  // 연결이 끊기면 브라우저가 영어 글(Failed to fetch)을 준다. 우리 글로 바꿔 보인다
  if (err?.name === 'TypeError') return SOLIO_OFFLINE;
  return SOLIO_COMMON_TEXT[code] || table[code] || err?.message || fallback;
}
// 응답을 받지 못했거나(연결 끊김, 보낸 뒤 요청이 중단됨), 우리 코드 없이 서버 쪽 5xx가 오면 처리됐는지 모른다.
// 계정이 바뀐 중단(SESSION_CHANGED)은 이 함수에 오기 전에 걸러진다.
function solioUnknown(err) {
  if (!err?.status) return true;
  return err.status >= 500 && err.code !== 'TEMPORARY_UNAVAILABLE';
}
// 처리됐는지 모르는 답을 받은 줄. 그 판의 목록을 그 뒤에 새로 읽기 전에는 같은 줄의 창을 잠근 채로만 연다
// (창을 닫고 옛 목록에서 다시 열어 같은 일을 또 보내지 않게).
function solioUnsureKey(board, id) { return `${board}:${id}`; }
function solioMarkUnsure(p) { adminSolio.unsure.set(solioUnsureKey(p.board, p.id), Date.now()); }
function solioClearUnsure(board, since) { for (const [key, at] of adminSolio.unsure) if (key.startsWith(board + ':') && at <= since) adminSolio.unsure.delete(key); }
function solioMarkOpenUnsure(p) {
  if (!adminSolio.unsure.has(solioUnsureKey(p.board, p.id))) return;
  p.uncertain = true; p.error = SOLIO_UNCERTAIN;
}
async function solioLoadOrders() {
  if (!adminSolioVisible() || adminSolio.forbidden) { solioPaint(); return; }
  const o = adminSolio.orders, seq = ++o.seq, stamp = solioStamp(), started = Date.now();
  o.busy = true; o.error = ''; solioPaint();
  try {
    const result = await solioOrdersCall({ op: 'list' });
    if (seq !== o.seq || !solioCurrent(stamp)) return;
    if (result?.ok !== true || !Array.isArray(result.rows)) throw new Error('맡긴 일 목록을 읽지 못했어요.');
    const ids = [];
    for (const row of result.rows) if (solioPut(row)) ids.push(row.id);
    const refunds = {};
    if (result.refunds && typeof result.refunds === 'object') for (const [pay, won] of Object.entries(result.refunds)) if (SOLIO_PAY_ID.test(pay) && Number.isSafeInteger(won)) refunds[pay] = won;
    o.data = { mode: typeof result.mode === 'string' ? result.mode : null, ids, refunds };
    o.at = Date.now();
    solioClearUnsure('orders', started);
  } catch (err) {
    if (seq !== o.seq || !solioCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    if (!solioNoteForbidden(err)) o.error = solioErrorText(err, 'orders', '맡긴 일 목록을 불러오지 못했어요.');
  } finally {
    if (seq === o.seq) { o.busy = false; solioPaint(); solioRefreshGuess(); void solioConsumeRestore(); }
  }
}
async function solioLoadMoney() {
  if (!adminSolioVisible() || adminSolio.forbidden) { solioPaint(); return; }
  const m = adminSolio.money, seq = ++m.seq, stamp = solioStamp(), started = Date.now();
  m.busy = true; m.error = ''; solioPaint();
  try {
    const result = await solioMoneyCall({ op: 'list' });
    if (seq !== m.seq || !solioCurrent(stamp)) return;
    if (result?.ok !== true || !Array.isArray(result.issues)) throw new Error('결제 확인 목록을 읽지 못했어요.');
    m.data = result.issues.filter(row => row && typeof row.id === 'string' && SOLIO_ISSUE_ID.test(row.id)).sort((a, b) => (Number(a.at) || 0) - (Number(b.at) || 0));
    m.mode = result.mode;
    m.at = Date.now();
    solioClearUnsure('money', started);
  } catch (err) {
    if (seq !== m.seq || !solioCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    if (!solioNoteForbidden(err)) m.error = solioErrorText(err, 'money', '결제 확인 목록을 불러오지 못했어요.');
  } finally {
    if (seq === m.seq) { m.busy = false; solioPaint(); void solioConsumeRestore(); }
  }
}
// 새로고침: 권한 안내가 서 있으면 걷고 한 번 다시 묻는다. 아직 권한이 없으면 안내가 다시 선다.
function adminSolioRefresh() {
  if (adminSolio.forbidden) { adminSolio.forbidden = false; adminSolio.forbiddenText = ''; }
  return adminSolioLoad();
}
async function adminSolioLoad() {
  const jobs = [solioLoadOrders(), solioLoadMoney()];
  if (adminSolio.found?.body) jobs.push(solioRunFind(adminSolio.found.q, { again: true }));
  await Promise.all(jobs);
  // 불러온 줄 안에서 거른 찾기는 새로 읽은 줄로 다시 거른다
  if (adminSolio.found?.kind === 'part') await solioRunFind(adminSolio.found.q, { again: true });
}
// 한 주문만 다시 읽는다(그사이 바뀐 답 뒤, 목록 밖의 주문을 열 때).
// 돌려주는 값: 읽은 줄, 서버에 없는 주문이면 null, 읽지 못했으면 undefined(처리됐다고 단정하지 않게 나눈다).
async function solioRefreshRow(id) {
  if (!SOLIO_ORDER_ID.test(id || '')) return null;
  const stamp = solioStamp();
  try {
    const result = await solioOrdersCall({ op: 'get', id });
    if (!solioCurrent(stamp) || result?.ok !== true) return undefined;
    const row = solioPut(result.row);
    solioPaint();
    return row || undefined;
  } catch (err) {
    if (err?.code === 'NOT_FOUND' && solioCurrent(stamp)) { adminSolio.cache.delete(id); solioPaint(); return null; }
    return undefined;
  }
}
// 찾기: 32자 주문 번호는 서버에서 하나 읽고, 계정 번호(UUID) 전체는 서버에서 그 계정의 모든 줄을 읽는다.
// 그 밖의 두 글자 이상(가게 이름, 목록의 짧은 번호, 계정 번호 앞자리)은 불러온 줄 안에서 바로 거른다.
function solioPartMatches(row, q) {
  return row.id.startsWith(q) || String(row.user || '').toLowerCase().startsWith(q) || String(row.brief?.name || '').toLowerCase().includes(q);
}
// 새로 찾으면: 하나면 그 줄을 열고, 여럿이면 보던 줄이 그 안에 있을 때만 그대로 둔다. 좁은 창에서는 자세히가 목록을 가리니 닫고 목록을 보인다.
// 같은 찾기를 다시 읽을 때(again)는 보던 줄이 빠졌을 때만 닫는다(사람이 연 자세히를 저절로 닫거나 열지 않게).
function solioPickFound(ids, again) {
  if (!again && ids.length === 1) { adminSolio.sel = ids[0]; return; }
  if (!ids.includes(adminSolio.sel) || (!again && solioListHidden())) adminSolio.sel = null;
}
function solioListHidden() {
  const list = typeof document !== 'undefined' ? document.querySelector?.('.admin-hub [data-solio-list]') : null;
  return Boolean(list) && list.offsetParent === null;
}
async function solioRunFind(text, { again = false } = {}) {
  const q = String(text || '').trim().toLowerCase();
  adminSolio.q = q;
  if (!q) { adminSolio.found = null; solioPaint(); return; }
  const body = SOLIO_ORDER_ID.test(q) ? { op: 'get', id: q } : SOLIO_USER_ID.test(q) ? { op: 'list', user: q } : null;
  const seq = ++solioFindClock, stamp = solioStamp();
  if (!body) {
    if ([...q].length < 2) { adminSolio.found = { q, kind: 'bad', body: null, ids: [], busy: false, error: '두 글자 이상 넣어 주세요.', seq }; solioPaint(); return; }
    const ids = solioSortRows([...adminSolio.cache.values()].filter(row => solioPartMatches(row, q))).map(row => row.id);
    adminSolio.found = { q, kind: 'part', body: null, ids, busy: false, error: ids.length ? '' : '불러온 줄에서 찾지 못했어요.', seq };
    // 찾은 줄에 없는 주문의 자세히는 남기지 않는다(찾은 줄이 없으면 비운다)
    solioPickFound(ids, again);
    solioPaint();
    return;
  }
  const covered = !again && solioListHidden();
  const f = adminSolio.found = { q, kind: body.op === 'get' ? 'id' : 'user', body, ids: adminSolio.found?.q === q ? adminSolio.found.ids : [], busy: true, error: '', seq };
  solioPaint();
  try {
    const result = await solioOrdersCall(body);
    if (adminSolio.found !== f || seq !== solioFindClock || !solioCurrent(stamp)) return;
    const rows = body.op === 'get' ? [result?.row] : result?.rows;
    if (result?.ok !== true || !Array.isArray(rows)) throw new Error('찾지 못했어요.');
    f.ids = rows.map(solioPut).filter(Boolean).map(row => row.id);
    solioPickFound(f.ids, again);
  } catch (err) {
    if (adminSolio.found !== f || !solioCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    // 앞서 찾은 줄을 다시 읽다 잠깐 실패한 것이면 찾은 줄과 보던 자세히를 그대로 두고 까닭만 알린다
    f.gone = err?.code === 'NOT_FOUND';
    if (f.gone || !f.ids.length) { f.ids = []; adminSolio.sel = null; }
    f.error = f.gone ? '그 번호의 주문이 없어요.' : solioErrorText(err, 'orders', '찾지 못했어요.');
  } finally {
    if (adminSolio.found === f) {
      f.busy = false; solioPaint();
      // 자세히 안에서 「이 계정의 줄」을 눌러 목록이 다시 드러났으면 초점도 목록으로 옮긴다
      if (covered && !adminSolio.sel) document.querySelector('.admin-hub [data-solio-row][tabindex="0"]')?.focus?.({ preventScroll: false });
    }
  }
}

/* 들어오기 */
// 알림 번호만 전달한다. 주문은 로그인한 대표의 관리자 API가 다시 확인한다.
const SOLIO_NOTICE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function adminSolioOpenNotice(notice) {
  if (typeof notice !== 'string' || !SOLIO_NOTICE_ID.test(notice) ||
      state.tab !== 'admin' || typeof adminHub === 'undefined') return false;
  if (!adminSolioVisible() || adminSolio.pending || adminSolio.restore) {
    notify(!adminSolioVisible() ? SOLIO_LOGIN_TEXT : '진행 중인 작업을 마친 뒤 메신저에서 의뢰 알림을 다시 열어 주세요.');
    return false;
  }
  adminHub.section = 'solio';
  adminSolio.view = 'orders';
  adminSolio.sel = adminSolio.found = null;
  adminSolio.q = '';
  if (typeof hubPaint === 'function') hubPaint();
  const stamp = solioStamp(), screen = adminSolio;
  const finding = screen.found = { q: '', kind: 'id', body: null, ids: [], busy: true, error: '', seq: ++solioFindClock };
  const current = () => screen === adminSolio && screen.found === finding && solioCurrent(stamp);
  solioPaint();
  void (async () => {
    try {
      const result = await solioOrdersCall({ op: 'get', notice });
      if (!current()) return;
      const row = result?.ok && solioPut(result.row);
      if (!row) throw new Error('의뢰를 찾을 수 없어요.');
      screen.found = null;
      if (solioShowing() && screen.view === 'orders' && !screen.sel) solioGoOrder(row.id);
    } catch (err) {
      if (!current()) return;
      if (err?.code === 'NOT_FOUND') {
        // 연결할 수 없는 예전 알림은 다른 의뢰를 임의로 고르지 않고 목록을 보여 준다.
        screen.found = null;
        screen.filter = 'open';
        if (solioShowing() && screen.view === 'orders') notify('연결된 의뢰가 없어 맡기기 목록을 열었어요.');
      } else {
        finding.busy = false;
        finding.error = solioErrorText(err, 'orders', '의뢰를 불러오지 못했어요.');
      }
    } finally {
      if (current() && !solioShowing()) screen.found = null;
      if (screen === adminSolio && solioCurrent(stamp)) solioPaint();
    }
  })();
  return true;
}
function adminSolioEnter() {
  const hash = typeof location === 'undefined' ? '' : location.hash || '';
  const notice = hash.startsWith('#solioNotice=') ? hash.slice('#solioNotice='.length) : '';
  if (notice && typeof history !== 'undefined') history.replaceState(history.state, '', location.pathname + location.search);
  if (!adminSolioVisible()) {
    if (SOLIO_NOTICE_ID.test(notice)) notify(SOLIO_LOGIN_TEXT);
    return false;
  }
  const restoring = adminSolioRestore();
  if (restoring && SOLIO_NOTICE_ID.test(notice)) notify('진행 중인 작업을 마친 뒤 메신저에서 의뢰 알림을 다시 열어 주세요.');
  const opened = !restoring && adminSolioOpenNotice(notice);
  void adminSolioLoad();
  return restoring || opened;
}
// 칸을 열 때: 읽은 지 1분이 지났거나 아직 읽지 않았으면 다시 읽는다.
function adminSolioShow() {
  const o = adminSolio.orders, m = adminSolio.money, now = Date.now();
  if ((!o.busy && (!o.data || now - o.at > SOLIO_STALE_MS)) || (!m.busy && (!m.data || now - m.at > SOLIO_STALE_MS))) void adminSolioLoad();
  else solioPaint();
}
// 거르기를 바꾸거나 찾기를 풀어 고른 주문이 목록에서 빠지면 자세히를 비운다(좁은 창에서 숨은 주문의 자세히가 목록을 가리지 않게).
function solioKeepSelShown() {
  if (adminSolio.sel && !solioVisibleRows().some(row => row.id === adminSolio.sel)) adminSolio.sel = null;
}
function solioSelect(id, { focus = false } = {}) {
  if (!solioRow(id)) return;
  adminSolio.sel = id;
  solioPaint();
  if (focus) solioFocusPicked(`.admin-hub [data-solio-row="${id}"]`);
}
function solioSelectIssue(id, { focus = false } = {}) {
  if (!solioIssue(id)) return;
  adminSolio.issue = id;
  solioPaint();
  if (focus) solioFocusPicked(`.admin-hub [data-solio-issue="${id}"]`);
}
// 좁은 화면에서는 목록이 숨으니 자세히의 제목으로 초점을 옮긴다
function solioFocusPicked(selector) {
  const el = document.querySelector(selector);
  if (el && el.offsetParent !== null) { el.focus?.({ preventScroll: false }); return; }
  document.querySelector('.admin-hub [data-solio-detail] h3')?.focus?.({ preventScroll: false });
}
function solioGoPay(pay) {
  if (!SOLIO_PAY_ID.test(pay || '')) return;
  adminSolio.view = 'money';
  adminSolio.pay = pay;
  const first = (adminSolio.money.data || []).find(row => row.pay === pay);
  adminSolio.issue = first ? first.id : null;
  solioPaint();
  // 열린 줄이 있으면 자세히 제목으로, 없으면 「모든 줄 보기」 단추로 초점을 옮긴다(안내 글은 초점을 받지 못한다)
  document.querySelector(first ? '.admin-hub [data-solio-detail] h3' : '.admin-hub [data-solio-action="clear-pay"]')?.focus?.({ preventScroll: true });
}
// 그 주문이 목록에 보이게 찾기와 거르기를 맞추고 고른다. 불러온 목록에 없는 주문(오래전에 끝난 일처럼 하나만 읽은 것)은 찾은 주문으로 보인다.
function solioShowOrder(id) {
  const row = solioRow(id);
  adminSolio.view = 'orders';
  if (adminSolio.found && !adminSolio.found.ids.includes(id)) { adminSolio.found = null; adminSolio.q = ''; }
  if (!adminSolio.found) {
    if (!solioMatches(row, adminSolio.filter)) adminSolio.filter = solioRowOpen(row) ? 'open' : 'ended';
    if (!solioListRows().includes(row)) { adminSolio.q = id; adminSolio.found = { q: id, kind: 'id', body: { op: 'get', id }, ids: [id], busy: false, error: '', seq: ++solioFindClock }; }
  }
  adminSolio.sel = id;
  solioPaint();
}
function solioGoOrder(id) {
  if (!solioRow(id)) return;
  solioShowOrder(id);
  solioFocusPicked(`.admin-hub [data-solio-row="${id}"]`);
}
function solioOpenMember(id) {
  const row = solioRow(id);
  if (!solioRealUser(row) || typeof hubSwitchSection !== 'function' || typeof hubOpenMemberDetail !== 'function') return;
  hubSwitchSection('members');
  void hubOpenMemberDetail(row.user);
}
function solioCopy(text) {
  if (!text) return;
  const done = () => typeof notify === 'function' && notify('복사했어요.');
  const fail = () => typeof notify === 'function' && notify('복사하지 못했어요. 글자를 직접 골라 복사해 주세요.');
  try { navigator.clipboard.writeText(String(text)).then(done, fail); } catch { fail(); }
}

/* 확인 창 */
function solioDefaults(op, row) {
  if (op === 'quote') {
    const q = row.quote, kind = SOLIO_KINDS[row.kind] || SOLIO_KINDS.photo;
    return q ? { n: q.n, days: q.days, fixes: q.fixes, gets: q.gets || kind.gets, say: q.say || '', memo: '' } : { n: kind.n, days: kind.days, fixes: kind.fixes, gets: kind.gets, say: '', memo: '' };
  }
  if (op === 'made') return { link: row.made?.link || '', say: '', memo: '' };
  if (op === 'cancel') return { whole: true, back: Number(row.hold?.n) || 0, memo: '' };
  if (op === 'refund') { const pays = solioRefundPays(row); return { pay: pays.length === 1 ? pays[0] : '', won: '', memo: '' }; }
  if (op === 'decline') return { say: '', memo: '' };
  return { memo: '' };
}
function solioOpen(op, id) {
  if (adminSolio.pending?.busy || !SOLIO_ORDER_OPS.includes(op)) return;
  const row = solioRow(id);
  if (!row || !solioActions(row).includes(op)) return;
  solioMenuClose();
  adminSolio.pending = { board: 'orders', op, id: row.id, row, rev: row.rev, rid: solioRid(), values: solioDefaults(op, row), busy: false, error: '', code: null, uncertain: false, stale: false };
  solioMarkOpenUnsure(adminSolio.pending);
  solioRenderConfirm();
  void solioCheckReauth(adminSolio.pending);
}
// 결제 확인의 풀기: 처음 푸는 결제(앞서 푼 횟수 0)이고 끝난 뒤 돌려준 원을 알 때만 뺄 크레딧을 미리 채운다(설계 6-13).
// 맡기기 목록을 다시 읽는 중이면(방금 돌려준 것을 적은 뒤처럼) 옛 합으로 채우지 않고, 다 읽으면 solioRefreshGuess가 다시 채운다.
function solioRefundedNow(pay) {
  const o = adminSolio.orders;
  if (!o.data || o.busy) return null;
  const won = o.data.refunds?.[pay];
  return Number.isSafeInteger(won) ? won : 0;
}
function solioLessGuess(issue) {
  if (!issue || issue.round !== 0 || !Number.isSafeInteger(issue.seen)) return null;
  const refunded = solioRefundedNow(issue.pay);
  return refunded === null ? null : Math.max(0, Math.floor((issue.seen - refunded) / 100));
}
function solioOpenMoney(op, id) {
  if (adminSolio.pending?.busy || !SOLIO_MONEY_OPS.includes(op)) return;
  const issue = solioIssue(id);
  if (!issue || !solioIssueActions(issue).includes(op)) return;
  solioMenuClose();
  const guess = op === 'unfreeze' ? solioLessGuess(issue) : null;
  adminSolio.pending = { board: 'money', op, id: issue.id, issue, values: { note: '', less: guess === null ? '' : guess, ack: false }, refundedSeen: solioRefundedNow(issue.pay), busy: false, error: '', code: null, uncertain: false, stale: false };
  solioMarkOpenUnsure(adminSolio.pending);
  solioRenderConfirm();
  void solioCheckReauth(adminSolio.pending);
}
// 풀기 창을 연 채 맡기기 목록을 새로 읽으면, 아직 손대지 않은 창의 뺄 크레딧과 돌려준 원을 새 합으로 다시 그린다.
function solioRefreshGuess() {
  const p = adminSolio.pending;
  if (!p || p.board !== 'money' || p.op !== 'unfreeze' || p.dirty || solioLocked(p)) return;
  const guess = solioLessGuess(solioIssue(p.id) || p.issue), refunded = solioRefundedNow(p.issue.pay);
  const less = guess === null ? '' : guess;
  if (p.values?.less === less && p.refundedSeen === refunded) return;
  p.values = { ...p.values, less }; p.refundedSeen = refunded;
  solioRenderConfirm();
}
function solioLocked(p) { return Boolean(p.busy || p.uncertain || p.stale || SOLIO_LOCKING_CODES.includes(p.code)); }
const SOLIO_TITLES = {
  quote: p => [p.row.state === 'quoted' ? '견적 다시 내기' : '견적 내기', '사장님 앱의 오늘 목록에 견적이 보여요.'],
  decline: () => ['맡지 않기', '이 의뢰를 맡지 않고 닫아요.'],
  made: p => [p.row.made ? '다시 넘기기' : '결과물 넘기기', '사장님 앱에서 이 주소를 열어 확인해요.'],
  settle: () => ['마무리', '사장님 확인 없이 SYNK가 끝내요.'],
  cancel: () => ['취소하고 돌려주기', '잡은 크레딧을 돌려주고 일을 닫아요.'],
  note: () => ['메모 더하기', 'SYNK만 보는 메모예요.'],
  refund: () => ['끝난 뒤 돌려준 것 적기', '결제한 곳에서 돌려준 돈을 이 주문에 적어요.'],
  force: () => ['어긋난 줄 닫기', '지갑에 잡아 둔 크레딧이 없는 줄을 크레딧 움직임 없이 닫아요.'],
  done: () => ['처리 끝내기', '이 줄을 확인할 일에서 닫아요.'],
  unfreeze: () => ['얼린 크레딧 풀기', '뺄 크레딧을 정해 나머지를 다시 쓰게 해요.'],
  close: () => ['얼린 크레딧 닫기', '얼린 크레딧을 돌려주지 않고 닫아요.'],
  refunded: () => ['환불 끝', '결제한 곳에서 직접 돌려준 환불을 끝내요.'],
  missing: () => ['기록 없음 닫기', '결제한 곳에 기록이 없는 결제를 닫아요.']
};
// 보내는 단추 이름은 창을 그냥 닫는 「닫기」와 겹치지 않게 무엇을 닫는지까지 적는다
const SOLIO_SUBMIT = { quote: '견적 보내기', decline: '맡지 않고 닫기', made: '넘기기', settle: '마무리하기', cancel: '취소하기', note: '메모 남기기', refund: '적기', force: '어긋난 줄 닫기', done: '처리 끝내기', unfreeze: '풀기', close: '얼린 크레딧 닫기', refunded: '환불 끝내기', missing: '기록 없음으로 닫기' };
function solioDanger(p) { return ['decline', 'cancel', 'force', 'close'].includes(p.op); }
function solioField(label, control, hint = '') { return `<label class="field"><span>${label}${hint ? ` <small>${hint}</small>` : ''}</span>${control}</label>`; }
function solioMemoField(v, need = false) {
  return solioField(need ? '관리 메모' : '관리 메모 (비워도 돼요)', `<textarea name="memo" rows="2" maxlength="${SOLIO_LIMITS.memo}" ${need ? 'required' : ''}>${escape(v.memo || '')}</textarea>`, 'SYNK만 봐요');
}
function solioNoteField(v) {
  return solioField('메모 (비워도 돼요)', `<textarea name="note" rows="2" maxlength="${SOLIO_LIMITS.memo}">${escape(v.note || '')}</textarea>`, 'SYNK만 봐요');
}
function solioLinesMarkup(p) {
  if (p.board === 'money') {
    const i = p.issue;
    return `<dl class="grants-lines"><div><dt>까닭</dt><dd>${escape(SOLIO_WHY[i.why]?.[0] || i.why || '')}</dd></div>${i.won ? `<div><dt>금액</dt><dd>${solioWon(i.won)}</dd></div>` : ''}<div class="solio-wide"><dt>결제 번호</dt><dd class="solio-mono">${escape(i.pay || '없음')}</dd></div></dl>`;
  }
  const r = p.row;
  return `<dl class="grants-lines"><div><dt>가게</dt><dd>${escape(r.brief?.name || '이름 없는 가게')}</dd></div><div><dt>일</dt><dd>${solioKind(r.kind)}</dd></div><div><dt>지금 상태</dt><dd>${SOLIO_STATES[r.state] || ''}</dd></div>${r.hold ? `<div><dt>잡은 크레딧</dt><dd>${solioCredits(r.hold.n)}</dd></div>` : ''}</dl>`;
}
function solioFieldsMarkup(p) {
  const v = p.values || {}, r = p.row, L = SOLIO_LIMITS;
  switch (p.op) {
    case 'quote': return `<div class="solio-fields">
      ${solioField('견적 크레딧', `<input type="number" name="n" min="${L.min}" max="${L.max}" step="1" inputmode="numeric" required value="${escape(v.n)}">`, `${solioInt(L.min)}부터 ${solioInt(L.max)}까지`)}
      ${solioField('기간', `<input type="number" name="days" min="1" max="${L.daysMax}" step="1" inputmode="numeric" required value="${escape(v.days)}">`, '맡긴 날부터 며칠')}
      ${solioField('수정 횟수', `<input type="number" name="fixes" min="0" max="${L.fixesMax}" step="1" inputmode="numeric" required value="${escape(v.fixes)}">`)}
      </div>
      ${solioField('넘길 것', `<input type="text" name="gets" maxlength="${L.text}" required autocomplete="off" value="${escape(v.gets)}">`, '사장님 앱에는 「받으실 것」으로 보여요')}
      ${solioField('사장님께 하는 말 (비워도 돼요)', `<input type="text" name="say" maxlength="${L.text}" autocomplete="off" value="${escape(v.say)}">`, '넘길 것처럼 사장님 앱에 보여요')}
      ${solioMemoField(v)}`;
    case 'decline': return `${solioField('사장님께 하는 말 (비워도 돼요)', `<input type="text" name="say" maxlength="${L.text}" autocomplete="off" value="${escape(v.say)}">`, '맡지 않는 까닭처럼 사장님 앱에 보여요')}${solioMemoField(v)}`;
    case 'made': return `${solioField('결과물 주소', `<input type="url" name="link" maxlength="${L.link}" required autocomplete="off" spellcheck="false" placeholder="https://drive.google.com/..." value="${escape(v.link)}">`, SOLIO_HOSTS.join(', '))}
      ${solioField('사장님께 하는 말 (비워도 돼요)', `<input type="text" name="say" maxlength="${L.text}" autocomplete="off" value="${escape(v.say)}">`)}
      ${solioMemoField(v)}`;
    case 'cancel': {
      // 닫힌 결제의 몫은 돌아가지 않으니, 「모두 돌려주기」에는 실제로 돌아가는 수를 적는다.
      // 일부 돌려줄 수는 「일부만 돌려주기」를 골랐을 때만 적을 수 있다(고르지 않고 적은 수가 무시되지 않게).
      const n = Number(r.hold?.n) || 0, closed = solioLotSum(r, 'closed'), part = solioCanPart(r);
      const whole = closed ? `돌려줄 수 있는 만큼 모두 돌려주기 (${solioCredits(Math.max(0, n - closed))})` : `모두 돌려주기 (${solioCredits(n)})`;
      return `<fieldset class="solio-choice"><legend>돌려줄 크레딧</legend>
        <label class="grants-check"><input type="radio" name="whole" value="1" ${v.whole !== false ? 'checked' : ''}><span>${whole}</span></label>
        ${part.ok ? `<label class="grants-check"><input type="radio" name="whole" value="0" ${v.whole === false ? 'checked' : ''}><span>일부만 돌려주기</span></label>
        ${solioField('돌려줄 크레딧', `<input type="number" name="back" min="1" max="${Math.max(1, n - 1)}" step="1" inputmode="numeric" value="${escape(v.whole === false ? v.back : '')}" ${v.whole === false ? '' : 'disabled'}>`, `1부터 ${solioInt(Math.max(1, n - 1))}까지, 나머지는 써요`)}` : `<p class="grants-note">${part.why}</p>`}
      </fieldset>${solioMemoField(v)}`;
    }
    case 'refund': {
      // 이 일에 잡았던 결제만 고를 수 있다(서버도 그 결제만 받는다). 하나뿐이면 처음부터 골라 둔다.
      const pays = solioRefundPays(r);
      // 결제마다 그 결제로 쓴 몫까지만 적을 수 있어, 고를 때 결제마다 남은 원을 함께 보인다.
      const options = (pays.length > 1 ? `<option value="" ${v.pay ? '' : 'selected'}>결제를 골라 주세요</option>` : '') + pays.map(pay => `<option value="${escape(pay)}" ${v.pay === pay ? 'selected' : ''}>${escape(pay)} (${solioWon(solioRefundRoom(r, pay))}까지)</option>`).join('');
      return `${solioField('결제 번호', `<select name="pay" required>${options}</select>`, '이 일에 잡았던 결제')}
      ${solioField('돌려준 원', `<input type="number" name="won" min="1" step="1" inputmode="numeric" required value="${escape(v.won)}">`, pays.length === 1 ? `${solioWon(solioRefundRoom(r, pays[0]))}까지` : '고른 결제의 남은 원까지')}
      ${solioMemoField(v)}`;
    }
    case 'note': case 'force': return solioMemoField(v, true);
    case 'settle': return solioMemoField(v);
    case 'unfreeze': {
      const i = p.issue, refunded = solioRefundedNow(i.pay);
      const refundedText = refunded !== null ? solioWon(refunded) : adminSolio.orders.busy ? '맡기기 목록을 다시 읽는 중이에요' : '맡기기 목록을 읽지 못해 몰라요';
      return `<dl class="grants-lines solio-money-lines"><div><dt>바깥 취소 합</dt><dd>${solioWon(i.seen)}</dd></div><div><dt>끝난 뒤 돌려준 원</dt><dd>${refundedText}</dd></div><div><dt>앞서 푼 횟수</dt><dd>${solioInt(i.round)}번</dd></div></dl>
        ${solioField('뺄 크레딧', `<input type="number" name="less" min="0" step="1" inputmode="numeric" required value="${escape(v.less)}">`, i.round === 0 ? '(바깥 취소 합 − 끝난 뒤 돌려준 원) ÷ 100, 내림' : '앞서 푼 적이 있어 직접 정해요')}
        <p class="grants-note">끝난 일 값만 돌려줬으면 0이에요. 쓰지 않은 크레딧까지 돌려줬으면 그만큼 빼요. 남은 크레딧을 모두 돌려줬으면 「얼린 크레딧 닫기」를 골라요.</p>
        ${solioNoteField(v)}`;
    }
    case 'close': return `<p class="grants-warning">얼린 크레딧을 돌려주지 않고 닫아요. 되돌릴 수 없어요. 남은 크레딧을 결제한 곳에서 모두 돌려줬을 때만 골라요.</p>
      <label class="grants-check"><input type="checkbox" name="ack" data-solio-ack ${v.ack ? 'checked' : ''}><span>남은 크레딧을 결제한 곳에서 모두 돌려준 것을 확인했어요</span></label>
      ${solioNoteField(v)}`;
    case 'refunded': return `<p class="grants-note">결제한 곳의 기록을 다시 조회해 이번 환불만큼 돌아간 것이 보일 때만 끝내요.</p>${solioNoteField(v)}`;
    case 'missing': return `<p class="grants-note">보내면 결제한 곳에 이 결제의 기록이 있는지 다시 조회해, 기록이 없을 때만 닫아요. 기록이 있으면 닫지 않고 알려 드려요.</p>${solioNoteField(v)}`;
    case 'done': return solioNoteField(v);
    default: return '';
  }
}
// 일부 돌려주기: 사장님이 문제를 알린 줄이고, 지금 판매 설정이고, 잡은 몫이 모두 멀쩡할 때만(설계 6-6)
function solioCanPart(row) {
  const n = Number(row?.hold?.n) || 0;
  if (row?.state !== 'trouble') return { ok: false, why: '일부 돌려주기는 사장님이 문제를 알린 일에서만 할 수 있어요.' };
  if ((row.flags || []).includes('mode')) return { ok: false, why: '다른 판매 설정의 줄이라 모두 돌려주기만 할 수 있어요.' };
  if (solioLotSum(row, 'closed') || solioLotSum(row, 'frozen')) return { ok: false, why: '잡은 결제 가운데 얼거나 닫힌 것이 있어 모두 돌려주기만 할 수 있어요.' };
  if (n < 2) return { ok: false, why: '잡은 크레딧이 적어 모두 돌려주기만 할 수 있어요.' };
  return { ok: true, why: '' };
}
// 창 아래에 지금 입력값으로 무슨 일이 일어나는지 다시 적는다(돌려주는 수, 넘기는 주소는 확인 창에 다시 적는다).
function solioSummaryMarkup(p, v) {
  const r = p.row;
  switch (p.op) {
    case 'quote': {
      const L = SOLIO_LIMITS, n = solioWhole(v.n, L.min, L.max), days = solioWhole(v.days, 1, L.daysMax), fixes = solioWhole(v.fixes, 0, L.fixesMax);
      if (n === null || days === null || fixes === null) return '';
      return `<p>사장님께 <strong>${solioCredits(n)}</strong>, 맡긴 날부터 <strong>${solioInt(days)}일</strong> 안에, 수정 <strong>${solioInt(fixes)}번</strong> 견적을 보내요. ${SOLIO_LIMITS.quoteDays}일 안에 맡기지 않으면 견적이 닫혀요.${r.quote ? ` 앞 견적(${solioCredits(r.quote.n)})은 이 견적으로 바뀌어요.` : ''}</p>`;
    }
    case 'decline': return '<p>이 의뢰를 맡지 않고 닫아요. 크레딧은 움직이지 않아요.</p>';
    case 'made': {
      if (!v.link) return '';
      const problem = solioLinkProblem(v.link);
      if (problem) return `<p class="solio-bad">${escape(problem)}</p>`;
      // 검사처럼 앞뒤 공백(붙여 넣을 때 앞에 섞이는 U+FEFF 포함)을 걷은 주소로 읽는다. 보내는 값도 같은 주소다.
      const url = solioParseLink(String(v.link).trim());
      if (!url) return '';
      return `<p>사장님 앱에 넘길 주소</p><p class="solio-link-check"><strong>${escape(url.host)}</strong><span class="solio-mono">${escape(url.href.slice(url.origin.length) || '/')}</span></p><p>넘긴 뒤 ${SOLIO_LIMITS.autoDays}일 안에 답이 없으면 확인으로 봐요.${r.made ? ' 자동 확인 때가 새로 정해져요.' : ''}</p>`;
    }
    case 'settle': {
      const frozen = solioLotSum(r, 'frozen');
      return `<p>잡은 <strong>${solioCredits(r.hold?.n || 0)}</strong>을 모두 쓰고 끝내요.</p>${frozen ? '<p class="solio-bad">얼린 결제가 있어 지금은 마무리되지 않아요. 결제 확인 판에서 먼저 풀어 주세요.</p>' : ''}`;
    }
    case 'cancel': {
      const n = Number(r.hold?.n) || 0, back = v.whole === false ? solioWhole(v.back, 1, n - 1) : n;
      if (back === null) return '';
      const closed = solioLotSum(r, 'closed'), frozen = solioLotSum(r, 'frozen');
      const lines = [];
      if (v.whole === false) lines.push(`<strong>${solioCredits(back)}</strong>을 돌려주고 <strong>${solioCredits(Math.max(0, n - back))}</strong>은 써요. 쓴 할인은 그대로 둬요.`);
      else {
        if (closed) lines.push(`잡은 <strong>${solioCredits(n)}</strong> 가운데 <strong>${solioCredits(Math.max(0, n - closed))}</strong>을 돌려주고 일을 닫아요. 결제가 닫힌 <strong>${solioCredits(closed)}</strong>은 돌아가지 않아요.`);
        else lines.push(`잡은 <strong>${solioCredits(n)}</strong>을 모두 돌려주고 일을 닫아요.`);
        if (frozen) lines.push(`얼린 결제의 ${solioCredits(frozen)}은 언 채 돌아가요.`);
        if (r.hold?.d) lines.push('쓴 할인은 할인을 쓴 기간 안이면 되돌려요.');
      }
      return lines.map(line => `<p>${line}</p>`).join('');
    }
    case 'refund': {
      const won = v.pay ? solioWhole(v.won, 1, solioRefundRoom(r, v.pay)) : null;
      if (won === null) return '';
      return `<p>결제 <span class="solio-mono">${escape(solioPayShort(v.pay))}</span>에서 <strong>${solioWon(won)}</strong>을 돌려준 것으로 적어요. 적기만 하고 돈은 움직이지 않아요. 결제한 곳에서 먼저 돌려준 뒤 적어 주세요.</p>`;
    }
    case 'force': return '<p>크레딧을 움직이지 않고 이 줄을 닫아요. 메모에 까닭을 남겨 주세요.</p>';
    case 'note': return '<p>메모만 남기고 상태는 그대로 둬요.</p>';
    case 'unfreeze': {
      const less = solioWhole(v.less, 0, 100000000);
      return less !== null ? `<p><strong>${solioCredits(less)}</strong>을 빼고 나머지 얼린 크레딧을 풀어요.</p>` : '';
    }
    case 'done': return '<p>이 줄을 닫아요. 같은 일이 다시 생기면 새 줄로 서요.</p>';
    default: return '';
  }
}
function solioParseLink(link) {
  try { return new URL(String(link)); } catch { return null; }
}
// 서버의 넘김 주소 규칙(solio-orders.mjs safeUrl)과 같다: https://로 시작, 띄어쓰기와 역슬래시 없음, 호스트 앞에 아이디 없음,
// 정해 둔 곳과 호스트가 정확히 같음, 2048자 이하. 다른 포트를 붙인 주소와 보이지 않는 글자가 섞인 주소도 서버처럼 막는다.
// https 기본 포트(:443)를 적은 주소는 URL이 같은 곳으로 읽어 서버(URL.host 대조)와 사장님 앱(safeLink)도 받으니 여기서도 받는다.
const SOLIO_LINK_SHAPE = /^https:\/\/[^/?#\s@\\]+(?:[/?#]\S*)?$/;
function solioLinkProblem(link) {
  const text = String(link || '').trim();
  if (!text) return '결과물 주소를 넣어 주세요.';
  if (text.length > SOLIO_LIMITS.link) return '주소가 너무 길어요.';
  if (!text.startsWith('https://')) return 'https://로 시작하는 주소만 넘길 수 있어요.';
  if (/\s/.test(text)) return '주소 안에 띄어쓰기가 있어요. 주소를 그대로 붙여 넣어 주세요.';
  if (SOLIO_CONTROL.test(text) || SOLIO_HIDDEN.test(text)) return '주소에 보이지 않는 글자가 섞여 있어요. 주소를 다시 복사해 넣어 주세요.';
  if (text.includes('\\')) return '역슬래시(\\)가 든 주소는 넘길 수 없어요.';
  const url = solioParseLink(text);
  if (!url) return '주소 모양을 확인해 주세요.';
  if (url.username || url.password) return '아이디나 비밀번호가 들어간 주소는 넘길 수 없어요.';
  if (url.port) return '다른 포트를 붙인 주소는 넘길 수 없어요.';
  if (!SOLIO_HOSTS.includes(url.hostname)) return `정해 둔 곳(${SOLIO_HOSTS.join(', ')})의 주소만 넘길 수 있어요.`;
  if (!SOLIO_LINK_SHAPE.test(text)) return '주소 모양을 확인해 주세요.';
  return '';
}
function solioText(value, max, { need = false, line = true } = {}) {
  let text = String(value ?? '');
  // 한 줄 칸은 붙여 넣을 때 섞여 오는 탭과 줄 나눔을 띄어쓰기로 바꾸고 보이지 않는 글자를 지운 뒤에 잰다
  if (line) text = text.replace(SOLIO_LINE_SPACE, ' ').replace(SOLIO_HIDDEN_ALL, '');
  text = text.trim();
  if (need && !text) return null;
  if (text.length > max) return null;
  if ((line ? SOLIO_CONTROL : SOLIO_MEMO_CONTROL).test(text)) return null;
  return text;
}
function solioWhole(value, min, max) {
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : null;
}
// 입력값을 서버에 보낼 값으로 바꾼다. 틀리면 { error }.
function solioCheck(p, v) {
  const L = SOLIO_LIMITS, out = {};
  const memo = solioText(v.memo, L.memo, { line: false, need: p.op === 'note' || p.op === 'force' });
  if (p.board === 'orders') {
    if (memo === null) return { error: p.op === 'note' || p.op === 'force' ? '관리 메모를 1,000자 안으로 적어 주세요.' : '관리 메모는 1,000자 안으로 적어 주세요.' };
    if (memo) out.memo = memo;
  }
  const say = () => solioText(v.say, L.text);
  switch (p.op) {
    case 'quote': {
      const n = solioWhole(v.n, L.min, L.max), days = solioWhole(v.days, 1, L.daysMax), fixes = solioWhole(v.fixes, 0, L.fixesMax);
      const gets = solioText(v.gets, L.text, { need: true }), s = say();
      if (n === null) return { error: `견적은 ${solioInt(L.min)}부터 ${solioInt(L.max)}크레딧까지 적어 주세요.` };
      if (days === null) return { error: `기간은 1일부터 ${L.daysMax}일까지 적어 주세요.` };
      if (fixes === null) return { error: `수정 횟수는 0부터 ${L.fixesMax}까지 적어 주세요.` };
      if (gets === null) return { error: '넘길 것을 300자 안으로 한 줄로 적어 주세요.' };
      if (s === null) return { error: '사장님께 하는 말은 300자 안으로 한 줄로 적어 주세요.' };
      return { body: { n, days, gets, fixes, say: s, ...out } };
    }
    case 'decline': { const s = say(); return s === null ? { error: '사장님께 하는 말은 300자 안으로 한 줄로 적어 주세요.' } : { body: { say: s, ...out } }; }
    case 'made': {
      const problem = solioLinkProblem(v.link), s = say();
      if (problem) return { error: problem };
      if (s === null) return { error: '사장님께 하는 말은 300자 안으로 한 줄로 적어 주세요.' };
      return { body: { link: String(v.link).trim(), say: s, ...out } };
    }
    case 'settle': return { body: { ...out } };
    case 'cancel': {
      const n = Number(p.row.hold?.n) || 0;
      if (!Number.isSafeInteger(n) || n < 1) return { error: '잡은 크레딧을 확인하지 못했어요. 목록을 새로 불러와 주세요.' };
      if (v.whole !== false) return { body: { back: n, ...out } };
      if (!solioCanPart(p.row).ok) return { error: solioCanPart(p.row).why };
      const back = solioWhole(v.back, 1, n - 1);
      return back === null ? { error: `돌려줄 크레딧은 1부터 ${solioInt(n - 1)}까지 적어 주세요.` } : { body: { back, ...out } };
    }
    case 'note': case 'force': return { body: { memo } };
    case 'refund': {
      const pay = String(v.pay || '').trim(), won = solioWhole(v.won, 1, 100000000);
      if (!SOLIO_PAY_ID.test(pay) || !solioRefundPays(p.row).includes(pay)) return { error: '이 일에 잡았던 결제 가운데 하나를 골라 주세요.' };
      const room = solioRefundRoom(p.row, pay);
      if (won === null) return { error: '돌려준 원을 1원 이상으로 적어 주세요.' };
      if (won > room) return { error: `이 결제로 더 적을 수 있는 원은 ${solioWon(room)}까지예요.` };
      return { body: { pay, won, ...out } };
    }
  }
  // 결제 확인: 메모는 언제나 보낸다(비워도 된다)
  const note = solioText(v.note, L.memo, { line: false });
  if (note === null) return { error: '메모는 1,000자 안으로 적어 주세요.' };
  const i = p.issue;
  switch (p.op) {
    case 'done': return { body: { op: 'done', id: i.id, note } };
    case 'unfreeze': {
      const less = solioWhole(v.less, 0, 100000000);
      return less === null ? { error: '뺄 크레딧을 0 이상으로 적어 주세요.' } : { body: { op: 'unfreeze', pay: i.pay, less, seen: i.seen, round: i.round, note } };
    }
    case 'close': return v.ack === true ? { body: { op: 'close', pay: i.pay, seen: i.seen, round: i.round, note } } : { error: '남은 크레딧을 모두 돌려준 것을 확인해 주세요.' };
    case 'refunded': return { body: { op: 'refunded', pay: i.pay, note } };
    case 'missing': return { body: { op: 'missing', pay: i.pay, note } };
  }
  return { error: '할 수 없는 일이에요.' };
}
// 서버에 보낼 몸: 맡기기는 { op, id, rev, rid, … }, 결제 확인은 solioCheck가 만든 그대로
function solioPayload(p, checked) {
  if (p.board === 'money') return checked.body;
  return { op: p.op, id: p.id, rev: p.rev, rid: p.rid, ...checked.body };
}
function solioRenderConfirm() {
  const p = adminSolio.pending; if (!p) return;
  const [title, subtitle] = SOLIO_TITLES[p.op] ? SOLIO_TITLES[p.op](p) : ['솔리오', ''];
  const locked = solioLocked(p);
  const desktop = typeof getSynkDesktopBridge === 'function' && getSynkDesktopBridge();
  const reauth = p.code === 'REAUTH_REQUIRED'
    ? `<div class="grants-reauth" role="alert"><p>${escape(p.error || SOLIO_REAUTH_TEXT)}</p>${desktop ? '<p class="grants-sub">데스크톱 앱 안에서는 SYNK ID로 다시 로그인할 수 없어요. 브라우저에서 Workspace를 열어 해 주세요.</p>' : '<button type="button" class="btn primary" data-solio-action="reauth">SYNK ID로 다시 로그인</button><p class="grants-sub">로그인하고 돌아오면 이 창을 다시 열어 드려요. 적던 글은 다시 적어 주세요.</p>'}</div>`
    : p.error ? `<p class="form-error grants-error" role="alert">${escape(p.error)}</p>` : '';
  const fields = solioFieldsMarkup(p);
  // 요약은 입력값을 다시 읽어 그린다. 뜻밖의 값으로 그리다 멈춰도 창은 닫을 수 있게 빈 요약으로 둔다.
  let summary = '';
  try { summary = solioSummaryMarkup(p, p.values || {}); } catch { summary = ''; }
  p.asking = false;
  modal(escape(title), subtitle ? escape(subtitle) : '', `<form data-solio-form="confirm" class="form-stack grants-confirm solio-confirm" novalidate>
    ${solioLinesMarkup(p)}
    ${locked ? `<fieldset class="grants-fields" disabled>${fields}</fieldset>` : fields}
    <div class="solio-summary" data-solio-summary aria-live="polite">${summary}</div>
    ${reauth}
    <div class="modal-actions" data-solio-actions>${solioActionsMarkup(p)}</div>
  </form>`);
  solioLockCloseButtons();
}
function solioActionsMarkup(p) {
  const send = p.uncertain || p.stale
    ? '<button type="button" class="btn" data-solio-action="refresh-close">목록 새로 불러오기</button>'
    : `<button type="submit" class="btn ${solioDanger(p) ? 'danger' : 'primary'}" data-solio-submit ${solioLocked(p) ? 'disabled' : ''}>${p.busy ? '보내는 중' : SOLIO_SUBMIT[p.op] || '확인'}</button>`;
  return `<button type="button" class="btn quiet" data-action="close-modal" ${p.busy ? 'disabled aria-disabled="true"' : ''}>닫기</button>${send}`;
}
// 글을 고친 창을 닫으려 하면(바탕 누르기, Esc, 닫기 단추) 바로 닫지 않고 창 아래 단추 줄에서 버릴지 묻는다.
function solioAskDiscard() {
  const p = adminSolio.pending;
  const actions = typeof document !== 'undefined' ? document.querySelector?.('#overlay .solio-confirm [data-solio-actions]') : null;
  if (!p || !actions) return false;
  if (!p.asking) p.askFrom = document.activeElement || null;
  p.asking = true;
  actions.innerHTML = '<p class="solio-ask" role="alert">적던 글을 버리고 닫을까요?</p><button type="button" class="btn quiet" data-solio-action="keep">계속 쓰기</button><button type="button" class="btn danger" data-solio-action="discard">버리고 닫기</button>';
  actions.querySelector?.('[data-solio-action="keep"]')?.focus?.({ preventScroll: true });
  return true;
}
function solioAskDone(discard) {
  const p = adminSolio.pending; if (!p) return;
  if (discard) { p.asking = false; p.dirty = false; closeModal(); return; }
  p.asking = false;
  const actions = document.querySelector?.('#overlay .solio-confirm [data-solio-actions]');
  if (actions) actions.innerHTML = solioActionsMarkup(p);
  const back = p.askFrom; p.askFrom = null;
  if (back?.isConnected) back.focus?.({ preventScroll: true });
  else actions?.querySelector?.('[data-solio-submit]')?.focus?.({ preventScroll: true });
}
function solioModalBusy() { return Boolean(adminSolio.pending?.busy); }
// 공용 창이 닫히면(닫기 단추, Esc, 바탕) 확인 창 상태를 지우고, 초점을 잃었으면 그 줄로 돌린다.
// 보내는 중에는 닫기를 막으니 여기에 오지 않지만, 오더라도 보내는 중인 상태는 지우지 않는다.
// 창이 열린 동안 본문에 걸린 inert는 바뀜 관찰기가 한 박자 늦게 푸니, 초점은 다음 차례에 옮긴다.
function adminSolioModalClosed() {
  const p = adminSolio.pending;
  if (!p || p.busy) return;
  adminSolio.pending = null;
  if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
  const later = typeof setTimeout === 'function' ? fn => setTimeout(fn, 0) : fn => fn();
  later(() => {
    const active = document.activeElement;
    if (adminSolio.pending || (active && active !== document.body && active !== document.documentElement)) return;
    const el = document.querySelector(`.admin-hub [data-solio-${p.board === 'money' ? 'issue' : 'row'}="${p.id}"]`);
    if (el && el.offsetParent !== null) el.focus?.({ preventScroll: true });
    else document.querySelector('.admin-hub [data-solio-detail] h3, .admin-hub [data-solio-board] h3')?.focus?.({ preventScroll: true });
  });
}
function solioLockCloseButtons() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const busy = solioModalBusy();
  for (const button of document.querySelectorAll('#overlay [data-action="close-modal"]')) {
    button.disabled = busy;
    if (busy) button.setAttribute?.('aria-disabled', 'true'); else button.removeAttribute?.('aria-disabled');
  }
}
function solioReadForm(p, form) {
  const values = { ...(p.values || {}) };
  if (!form?.elements) return values;
  for (const name of ['n', 'days', 'fixes', 'gets', 'say', 'memo', 'link', 'back', 'pay', 'won', 'note', 'less']) {
    const el = form.elements.namedItem?.(name);
    if (el && typeof el.value === 'string') values[name] = el.value;
  }
  const whole = form.querySelector?.('input[name="whole"]:checked');
  if (whole) values.whole = whole.value !== '0';
  const ack = form.querySelector?.('[data-solio-ack]');
  if (ack) values.ack = ack.checked === true;
  return values;
}
async function solioCheckReauth(pending) {
  try {
    const response = await fetch('/api/synk-id/status', { credentials: 'same-origin' });
    const status = await response.json();
    if (adminSolio.pending !== pending || pending.busy || pending.code || pending.uncertain || pending.stale) return;
    if (status?.reauthNeeded === true) { pending.code = 'REAUTH_REQUIRED'; pending.error = SOLIO_REAUTH_TEXT; solioRenderConfirm(); }
  } catch { /* 서버가 쓰기 때 다시 본다. */ }
}
function solioDoneText(p, result) {
  const row = result?.row;
  switch (p.op) {
    case 'quote': return '견적을 보냈어요.';
    case 'decline': return '이 의뢰를 맡지 않고 닫았어요.';
    case 'made': return '결과물을 넘겼어요.';
    case 'settle': return '마무리했어요.';
    case 'cancel': {
      const e = row?.end;
      if (!e) return '취소했어요.';
      return `취소했어요. ${solioCredits(e.back || 0)}이 돌아갔어요.${e.gone ? ` 결제가 닫혀 ${solioCredits(e.gone)}은 돌아가지 못했어요.` : ''}`;
    }
    case 'note': return '메모를 남겼어요.';
    case 'refund': return '돌려준 것을 적었어요.';
    case 'force': return '어긋난 줄을 닫았어요.';
    case 'done': return '이 줄의 처리를 끝냈어요.';
    case 'unfreeze': return Number.isSafeInteger(result?.n) ? `${solioCredits(result.n)}을 풀었어요.` : '얼린 크레딧을 풀었어요.';
    case 'close': return '얼린 크레딧을 닫았어요.';
    case 'refunded': return '환불을 끝냈어요.';
    case 'missing': return '기록 없는 결제를 닫았어요.';
    default: return '처리했어요.';
  }
}
// 확인 창의 값을 서버에 보낸다. 시험은 이 함수를 바로 부른다.
async function solioSend(p, values) {
  if (!p || adminSolio.pending !== p || solioLocked(p)) return;
  p.values = { ...(p.values || {}), ...values };
  const checked = solioCheck(p, p.values);
  if (checked.error) { p.error = checked.error; p.code = null; solioRenderConfirm(); return; }
  const stamp = solioStamp();
  p.busy = true; p.error = ''; p.code = null; solioRenderConfirm();
  try {
    const body = solioPayload(p, checked);
    const result = p.board === 'orders' ? await solioOrdersCall(body) : await solioMoneyCall(body);
    p.busy = false;
    if (!solioCurrent(stamp)) return;
    const shown = adminSolio.pending === p;
    // 200인데 ok가 아니면 처리됐는지 모르는 답으로 본다
    if (result?.ok !== true) {
      p.uncertain = true; p.error = SOLIO_UNCERTAIN; solioMarkUnsure(p);
      if (shown) solioRenderConfirm(); else notify(SOLIO_UNCERTAIN);
      void adminSolioLoad(); return;
    }
    if (p.board === 'orders') solioPut(result.row);
    // 돌려준 것을 적었으면 목록을 다시 읽기 전에도 그 결제의 돌려준 원 합을 늘려 둔다(결제 확인 판의 풀기가 옛 합으로 채우지 않게)
    if (p.op === 'refund' && adminSolio.orders.data?.refunds) {
      const refunds = adminSolio.orders.data.refunds, { pay, won } = checked.body;
      refunds[pay] = (Number.isSafeInteger(refunds[pay]) ? refunds[pay] : 0) + won;
    }
    if (shown) { adminSolio.pending = null; closeModal(); }
    notify(solioDoneText(p, result));
    solioPaint();
    void adminSolioLoad();
  } catch (err) {
    p.busy = false;
    if (!solioCurrent(stamp) || err?.code === 'SESSION_CHANGED') return;
    const unknown = solioUnknown(err);
    if (unknown) solioMarkUnsure(p);
    if (adminSolio.pending !== p) { notify(unknown ? SOLIO_UNCERTAIN : solioErrorText(err, p.board)); void adminSolioLoad(); return; }
    p.code = typeof err?.code === 'string' ? err.code : null;
    p.uncertain = unknown;
    p.stale = !unknown && SOLIO_STALE_CODES.includes(p.code);
    p.error = unknown ? SOLIO_UNCERTAIN : solioErrorText(err, p.board);
    if (solioNoteForbidden(err)) { p.error = adminSolio.forbiddenText; solioPaint(); }
    if (unknown) void adminSolioLoad();
    if (p.stale && p.board === 'orders') return solioStaleOrder(p, err);
    solioRenderConfirm();
  }
}
// 그사이 바뀐 주문: 창을 잠근 채 그 주문을 다시 읽고, 읽으면 옛 창을 닫고 지금 상태를 보인다.
// 읽지 못하면 창을 잠근 채 두고 목록을 새로 불러오게 한다(바뀌었다는 것만 알고 지금 상태는 모르니).
async function solioStaleOrder(p, err) {
  const text = solioErrorText(err, 'orders');
  p.error = '그사이 이 주문이 바뀌었어요. 지금 상태를 다시 읽고 있어요.';
  solioRenderConfirm();
  const row = await solioRefreshRow(p.id);
  if (adminSolio.pending !== p) return;
  if (row === undefined) { p.error = '그사이 이 주문이 바뀌었는데 지금 상태를 읽지 못했어요. 목록을 새로 불러와 확인해 주세요.'; solioRenderConfirm(); return; }
  adminSolio.pending = null; closeModal();
  if (row) adminSolio.sel = row.id;
  notify(text);
  solioPaint();
}
function solioSubmit(form) {
  const p = adminSolio.pending; if (!p || solioLocked(p) || p.asking) return;
  return solioSend(p, solioReadForm(p, form));
}

/* 다시 로그인: 커뮤니티 칸처럼 SYNK ID 포털에서 같은 SYNK ID로 다시 로그인하고 이 창으로 돌아온다.
   남기는 값은 판, 동작, 대상 번호뿐이다. 요청서, 사장님께 하는 말, 메모 같은 글은 담지 않는다. */
async function solioReauth(button) {
  const p = adminSolio.pending; if (!p || !state.synkUserId || !state.user) return;
  if (button) button.disabled = true;
  const saved = { version: 1, userId: state.user.id, synkUserId: state.synkUserId, savedAt: Date.now(), board: p.board, op: p.op, target: p.id };
  try {
    sessionStorage.setItem(SOLIO_RESTORE_KEY, JSON.stringify(saved));
    const response = await fetch('/api/synk-id/start', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login', expectedAccountId: state.synkUserId, returnTo: 'admin', reauth: true }) })
      .catch(() => { throw new Error(SOLIO_OFFLINE); });
    const data = await response.json().catch(() => ({}));
    // 기다리는 사이 이 창을 닫았거나 다른 창을 열었으면 떠나지 않는다(다른 창에 적던 글을 잃지 않게)
    if (adminSolio.pending !== p) { solioForgetSaved(saved.savedAt); return; }
    if (!response.ok || typeof data.authorizationUrl !== 'string') throw new Error(data.error || 'SYNK ID 확인을 시작하지 못했어요.');
    const url = new URL(data.authorizationUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('SYNK ID 확인 주소를 확인하지 못했어요.');
    try { sessionStorage.setItem('synk.workspace.synkAction', 'login'); } catch {}
    location.assign(url.href);
  } catch (err) {
    solioForgetSaved(saved.savedAt);
    if (adminSolio.pending !== p) return;
    if (button?.isConnected) button.disabled = false;
    p.error = err?.message || 'SYNK ID 확인을 시작하지 못했어요.'; solioRenderConfirm();
  }
}
function adminSolioRestore() {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(SOLIO_RESTORE_KEY) || 'null'); } catch { saved = null; }
  solioForgetSaved();
  if (!saved || saved.version !== 1 || saved.userId !== state.user?.id || saved.synkUserId !== state.synkUserId || !(Date.now() - saved.savedAt < SOLIO_RESTORE_MS)) return false;
  const board = saved.board === 'money' ? 'money' : saved.board === 'orders' ? 'orders' : null;
  const target = typeof saved.target === 'string' ? saved.target : '';
  if (!board || !(board === 'orders' ? SOLIO_ORDER_OPS : SOLIO_MONEY_OPS).includes(saved.op) || !(board === 'orders' ? SOLIO_ORDER_ID : SOLIO_ISSUE_ID).test(target)) return false;
  adminSolio.view = board;
  if (board === 'orders') adminSolio.sel = target; else adminSolio.issue = target;
  adminSolio.restore = { board, op: saved.op, target, savedAt: saved.savedAt, userId: state.user?.id || null, synkUserId: state.synkUserId || null };
  if (typeof adminHub !== 'undefined') { adminHub.section = 'solio'; if (typeof hubPaint === 'function') hubPaint(); }
  return true;
}
// 목록을 읽은 뒤 되살릴 창을 연다. 다시 로그인하는 사이 상태가 바뀌어 그 일을 할 수 없으면 알리고 지금 상태를 보인다.
// 목록을 읽지 못했으면 그 줄이 처리됐는지 모르니 처리됐다고 알리지 않는다.
async function solioConsumeRestore() {
  const r = adminSolio.restore; if (!r) return;
  const orders = r.board === 'orders';
  const ready = orders ? Boolean(adminSolio.orders.data) : Array.isArray(adminSolio.money.data);
  const failed = Boolean(orders ? adminSolio.orders.error : adminSolio.money.error);
  if (!ready && !failed) return;
  if (r.userId !== (state.user?.id || null) || r.synkUserId !== (state.synkUserId || null) || !(Date.now() - r.savedAt < SOLIO_RESTORE_MS) || adminSolio.pending || adminSolio.forbidden) { adminSolio.restore = null; return; }
  if (orders) {
    // 맡기기는 그 주문 하나를 따로 읽을 수 있으니 목록을 못 읽었어도 그 주문을 읽어 본다
    adminSolio.restore = null;
    const row = solioRow(r.target) || await solioRefreshRow(r.target);
    if (adminSolio.pending) return;
    if (row === undefined) { notify('그 주문을 읽지 못해 다시 로그인하기 전의 창을 열지 못했어요. 새로고침한 뒤 다시 해 주세요.'); solioPaint(); return; }
    if (!row || !solioActions(row).includes(r.op)) { notify('다시 로그인하는 사이 그 주문의 상태가 바뀌었어요. 지금 상태를 확인해 주세요.'); solioPaint(); return; }
    solioShowOrder(row.id);
    solioOpen(r.op, row.id);
    return;
  }
  // 결제 확인은 목록에서만 그 줄을 알 수 있다. 못 읽었으면 알리고, 다시 읽어 성공하면(10분 안) 그 창을 연다.
  if (!ready) {
    if (!r.warned) { r.warned = true; notify('결제 확인 목록을 읽지 못해 다시 로그인하기 전의 창을 열지 못했어요. 새로고침하면 그 창을 다시 열어 드려요.'); }
    return;
  }
  adminSolio.restore = null;
  const issue = solioIssue(r.target);
  if (!issue || !solioIssueActions(issue).includes(r.op)) { notify('다시 로그인하는 사이 그 줄이 이미 처리됐어요. 목록을 확인해 주세요.'); solioPaint(); return; }
  solioOpenMoney(r.op, issue.id);
}

/* 오른쪽 클릭 메뉴(워크스페이스 공용 ws-menu 꼴) */
function solioMenuClose({ focus = false } = {}) {
  const menu = adminSolio?.menu;
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  const target = adminSolio.menuFor; adminSolio.menuFor = null;
  if (focus && target) document.querySelector(`.admin-hub [data-solio-${target.kind === 'order' ? 'row' : 'issue'}="${target.id}"]`)?.focus?.({ preventScroll: true });
}
// 구분선(null)은 항목 사이에만 남긴다. 앞뒤와 겹친 구분선, 쓸 수 없는 항목(false)은 지운다.
function solioMenuTidy(list) {
  const out = [];
  for (const item of list) {
    if (Array.isArray(item)) out.push(item);
    else if (item === null && out.length && out[out.length - 1]) out.push(null);
  }
  while (out.length && !out[out.length - 1]) out.pop();
  return out;
}
function solioMenuItems(target) {
  if (target.kind === 'order') {
    const row = solioRow(target.id); if (!row) return [];
    const real = solioRealUser(row);
    return solioMenuTidy([['copy-id', '주문 번호 복사'], real ? ['copy-user', '계정 번호 복사'] : false, null, real ? ['member', '회원 보기'] : false, real ? ['find-user', '이 계정의 줄 모두 보기'] : false, null, ...solioActions(row).map(op => [`op:${op}`, SOLIO_ACTION_LABELS[op](row)])]);
  }
  const issue = solioIssue(target.id); if (!issue) return [];
  return solioMenuTidy([issue.pay ? ['copy-pay', '결제 번호 복사'] : false, null, ...solioIssueActions(issue).map(op => [`money:${op}`, SOLIO_MONEY_LABELS[op]])]);
}
function solioMenuOpen(el, x, y) {
  if (typeof document === 'undefined' || !document.body) return;
  const target = el.dataset.solioRow ? { kind: 'order', id: el.dataset.solioRow } : { kind: 'issue', id: el.dataset.solioIssue };
  if (target.kind === 'order') { if (adminSolio.sel !== target.id) solioSelect(target.id); }
  else if (adminSolio.issue !== target.id) solioSelectIssue(target.id);
  // 고르면서 목록을 다시 그렸으면 새로 그린 그 줄에서 자리를 잰다(떨어져 나간 옛 줄은 자리가 0이다)
  if (el.isConnected === false) el = document.querySelector(`.admin-hub [data-solio-${target.kind === 'order' ? 'row' : 'issue'}="${target.id}"]`) || el;
  const items = solioMenuItems(target);
  if (!items.length) return;
  let menu = adminSolio.menu;
  if (!menu?.isConnected) {
    menu = document.createElement('div');
    menu.className = 'ws-menu solio-menu'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', '솔리오 메뉴'); menu.hidden = true;
    document.body.append(menu);
    adminSolio.menu = menu;
  }
  menu.innerHTML = items.map(item => item ? `<button type="button" class="ws-mi" role="menuitem" tabindex="-1" data-solio-mi="${escape(item[0])}"><span>${escape(item[1])}</span></button>` : '<div class="ws-msep" role="separator"></div>').join('');
  adminSolio.menuFor = target;
  menu.hidden = false;
  const box = el.getBoundingClientRect?.() || { left: 0, bottom: 0 };
  if (!x && !y) { x = box.left + 24; y = box.bottom; }
  const rect = menu.getBoundingClientRect?.() || { width: 228, height: items.length * 31 + 10 };
  const vw = Number(window.innerWidth) || 1280, vh = Number(window.innerHeight) || 800;
  menu.style.left = `${Math.round(Math.max(8, Math.min(x, vw - rect.width - 8)))}px`;
  menu.style.top = `${Math.round(Math.max(8, Math.min(y, vh - rect.height - 8)))}px`;
  menu.querySelector('.ws-mi')?.focus?.({ preventScroll: true });
}
function solioMenuRun(key) {
  const target = adminSolio.menuFor;
  // 메뉴에서 확인 창을 열어도 먼저 그 줄에 초점을 두어, 창을 닫으면 그 줄로 돌아온다(회원 보기는 다른 칸으로 옮겨 간다)
  solioMenuClose({ focus: key !== 'member' });
  if (!target) return;
  if (target.kind === 'order') {
    const row = solioRow(target.id); if (!row) return;
    if (key === 'copy-id') return solioCopy(row.id);
    if (key === 'copy-user') return solioCopy(row.user);
    if (key === 'member') return solioOpenMember(row.id);
    if (key === 'find-user') { const input = document.querySelector('.admin-hub [data-solio-find]'); if (input) input.value = row.user; return void solioRunFind(row.user); }
    if (key.startsWith('op:')) return solioOpen(key.slice(3), row.id);
  } else {
    const issue = solioIssue(target.id); if (!issue) return;
    if (key === 'copy-pay') return solioCopy(issue.pay);
    if (key.startsWith('money:')) return solioOpenMoney(key.slice(6), issue.id);
  }
}

/* 사건 */
function solioInPanel(node) { return Boolean(node?.closest?.('.admin-hub [data-hub-panel="solio"]')); }
function solioTyping(node) { return Boolean(node) && ((/^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName || '') && !node.readOnly) || Boolean(node.isContentEditable)); }
// 확인 창을 닫으려는 사건(바탕 누르기, Esc, 닫기 단추)을 다른 처리기보다 먼저 받도록 window의 붙잡기 단계에 단다.
// 쓰기 요청이 진행 중이면 닫지 않는다. 글을 고친 창은 바로 닫지 않고 버릴지 묻는다(묻는 동안 Esc는 「계속 쓰기」).
// 잠긴 창(답을 모름, 그사이 바뀜)은 보낼 수 없으니 묻지 않고 닫는다.
function solioGuardClose(event) {
  const target = event.target, p = adminSolio.pending;
  if (!p || !document.querySelector?.('#overlay .solio-confirm')) return;
  const backdrop = event.type === 'click' && Boolean(target?.classList?.contains?.('modal-backdrop'));
  const closing = event.type === 'keydown'
    ? event.key === 'Escape'
    : Boolean(backdrop || target?.closest?.('[data-action="close-modal"]'));
  if (!closing) return;
  const stop = () => { event.preventDefault?.(); event.stopImmediatePropagation?.(); event.stopPropagation?.(); };
  if (p.busy) { stop(); return; }
  if (!p.dirty || solioLocked(p)) return;
  if (p.asking) { stop(); if (event.type === 'keydown') solioAskDone(false); return; }
  // 물음을 세울 자리를 못 찾으면(창 모양이 다를 때) 막지 않고 닫게 둔다
  if (solioAskDiscard()) stop();
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('click', solioGuardClose, true);
  window.addEventListener('keydown', solioGuardClose, true);
  // 창으로 돌아왔을 때 솔리오 칸을 보고 있고 읽은 지 1분이 지났으면 다시 읽는다.
  window.addEventListener('focus', () => { if (solioShowing() && adminSolioVisible() && !adminSolio.pending) adminSolioShow(); });
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('submit', event => {
    const form = event.target?.closest?.('[data-solio-form]'); if (!form) return;
    event.preventDefault();
    if (form.dataset.solioForm === 'confirm') void solioSubmit(form);
    else if (form.dataset.solioForm === 'find') void solioRunFind(form.elements?.namedItem?.('q')?.value || '');
  });
  document.addEventListener('input', event => {
    const form = event.target?.closest?.('[data-solio-form="confirm"]'); const p = adminSolio.pending;
    if (!form || !p || p.busy) return;
    p.dirty = true;
    p.values = solioReadForm(p, form);
    const summary = form.querySelector('[data-solio-summary]');
    if (summary) summary.innerHTML = solioSummaryMarkup(p, p.values);
  });
  document.addEventListener('change', event => {
    const form = event.target?.closest?.('[data-solio-form="confirm"]'); const p = adminSolio.pending;
    if (!form || !p || p.busy) return;
    p.dirty = true;
    p.values = solioReadForm(p, form);
    // 취소 창: 「일부만 돌려주기」를 고를 때만 돌려줄 수를 적을 수 있다
    if (event.target?.name === 'whole') {
      const back = form.elements?.namedItem?.('back');
      if (back) { back.disabled = p.values.whole !== false; if (!back.disabled) back.focus?.(); }
    }
    const summary = form.querySelector('[data-solio-summary]');
    if (summary) summary.innerHTML = solioSummaryMarkup(p, p.values);
  });
  document.addEventListener('click', event => {
    const target = event.target;
    if (adminSolio.menu && !adminSolio.menu.hidden) {
      const item = target?.closest?.('[data-solio-mi]');
      if (item && adminSolio.menu.contains(item)) { solioMenuRun(item.dataset.solioMi); return; }
      if (!adminSolio.menu.contains(target)) solioMenuClose();
    }
    const confirmAction = target?.closest?.('#overlay [data-solio-action]');
    if (confirmAction && !confirmAction.disabled) {
      const action = confirmAction.dataset.solioAction;
      if (action === 'reauth') return void solioReauth(confirmAction);
      if (action === 'refresh-close') { if (solioModalBusy()) return; adminSolio.pending = null; closeModal(); return void adminSolioLoad(); }
      if (action === 'keep') return solioAskDone(false);
      if (action === 'discard') return solioAskDone(true);
    }
    if (!solioInPanel(target)) return;
    const view = target.closest('[data-solio-view]');
    if (view) { adminSolio.view = view.dataset.solioView === 'money' ? 'money' : 'orders'; solioPaint(); return; }
    const filter = target.closest('[data-solio-filter]');
    if (filter) { adminSolio.filter = filter.dataset.solioFilter; solioKeepSelShown(); solioPaint(); return; }
    const op = target.closest('[data-solio-op]');
    if (op && !op.disabled) return void solioOpen(op.dataset.solioOp, op.dataset.id);
    const money = target.closest('[data-solio-money]');
    if (money && !money.disabled) return void solioOpenMoney(money.dataset.solioMoney, money.dataset.id);
    const button = target.closest('[data-solio-action]');
    if (button && !button.disabled) {
      const action = button.dataset.solioAction;
      if (action === 'refresh') return void adminSolioRefresh();
      if (action === 'back') {
        const orders = adminSolio.view === 'orders', id = orders ? adminSolio.sel : adminSolio.issue;
        if (orders) adminSolio.sel = null; else adminSolio.issue = null;
        solioPaint();
        if (id) document.querySelector(`.admin-hub [data-solio-${orders ? 'row' : 'issue'}="${id}"]`)?.focus?.({ preventScroll: false });
        return;
      }
      if (action === 'clear-find') { adminSolio.found = null; adminSolio.q = ''; const input = document.querySelector('.admin-hub [data-solio-find]'); if (input) input.value = ''; solioKeepSelShown(); solioPaint(); return; }
      if (action === 'clear-pay') { adminSolio.pay = null; solioPaint(); return; }
      if (action === 'go-pay') return solioGoPay(button.dataset.pay);
      if (action === 'go-order') return solioGoOrder(button.dataset.id);
      if (action === 'member') return solioOpenMember(button.dataset.id);
      if (action === 'find-user') { const row = solioRow(button.dataset.id); if (!solioRealUser(row)) return; const input = document.querySelector('.admin-hub [data-solio-find]'); if (input) input.value = row.user; return void solioRunFind(row.user); }
      if (action === 'copy') return solioCopy(button.dataset.copy);
      return;
    }
    const row = target.closest('[data-solio-row]');
    if (row) return solioSelect(row.dataset.solioRow, { focus: true });
    const issue = target.closest('[data-solio-issue]');
    if (issue) return solioSelectIssue(issue.dataset.solioIssue, { focus: true });
  });
  document.addEventListener('contextmenu', event => {
    // 메뉴 키로 열면 초점이 우리 메뉴로 옮겨 가고, 키를 뗄 때 기본 메뉴를 여는 사건이 그 메뉴 위로 따로 온다
    if (adminSolio.menu?.contains?.(event.target)) { event.preventDefault(); return; }
    const el = event.target?.closest?.('[data-solio-row], [data-solio-issue]');
    if (!el || !solioInPanel(el)) return;
    event.preventDefault();
    solioMenuOpen(el, event.clientX, event.clientY);
  });
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.keyCode === 229) return;
    const menu = adminSolio.menu;
    if (menu && !menu.hidden) {
      const items = [...menu.querySelectorAll('.ws-mi:not(:disabled)')];
      const idx = items.indexOf(document.activeElement);
      if (event.key === 'Escape') { event.preventDefault(); solioMenuClose({ focus: true }); return; }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); items[(idx + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); return; }
      if (event.key === 'Tab') { solioMenuClose(); return; }
      return;
    }
    if (!solioShowing() || document.getElementById('overlay')?.children.length) return;
    const active = document.activeElement;
    // 빗금(/)으로 찾기 칸
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !solioTyping(active) && adminSolio.view === 'orders') {
      const input = document.querySelector('.admin-hub [data-solio-find]');
      if (input) { event.preventDefault(); input.focus(); input.select?.(); }
      return;
    }
    if (!solioInPanel(active)) return;
    const rowEl = active?.closest?.('[data-solio-row], [data-solio-issue]');
    if (rowEl && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) { event.preventDefault(); solioMenuOpen(rowEl, 0, 0); return; }
    if (rowEl && ['ArrowDown', 'ArrowUp', 'j', 'k', 'Home', 'End'].includes(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const all = [...rowEl.parentElement.querySelectorAll(rowEl.dataset.solioRow ? '[data-solio-row]' : '[data-solio-issue]')];
      const idx = all.indexOf(rowEl);
      const next = event.key === 'Home' ? all[0] : event.key === 'End' ? all.at(-1) : all[Math.max(0, Math.min(all.length - 1, idx + (['ArrowDown', 'j'].includes(event.key) ? 1 : -1)))];
      if (!next || next === rowEl) return;
      if (next.dataset.solioRow) solioSelect(next.dataset.solioRow, { focus: true }); else solioSelectIssue(next.dataset.solioIssue, { focus: true });
      return;
    }
    if (rowEl && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (rowEl.dataset.solioRow) solioSelect(rowEl.dataset.solioRow); else solioSelectIssue(rowEl.dataset.solioIssue);
      document.querySelector('.admin-hub [data-solio-detail] .solio-acts button')?.focus?.({ preventScroll: false });
      return;
    }
    if (event.key === 'Escape' && active?.closest?.('[data-solio-detail]')) {
      event.preventDefault();
      const orders = adminSolio.view === 'orders', id = orders ? adminSolio.sel : adminSolio.issue, kind = orders ? 'row' : 'issue';
      const back = id ? document.querySelector(`.admin-hub [data-solio-${kind}="${id}"]`) : null;
      if (back && back.offsetParent !== null) { back.focus?.({ preventScroll: false }); return; }
      // 좁은 창에서는 자세히가 목록을 가리고 있으니 「목록으로」처럼 자세히를 닫고 그 줄로 돌아간다
      if (orders) adminSolio.sel = null; else adminSolio.issue = null;
      solioPaint();
      if (id) document.querySelector(`.admin-hub [data-solio-${kind}="${id}"]`)?.focus?.({ preventScroll: false });
    }
  });
  document.addEventListener('scroll', () => solioMenuClose(), true);
}
