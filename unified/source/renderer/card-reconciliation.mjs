const PAGE_SIZE = 12;
const COUNT_KEYS = ['statementFiles', 'receiptFiles', 'statementRows', 'receiptRows', 'pending', 'invalid'];
const ERRORS = {
  CARD_INVALID_ROWS: '읽을 수 없는 행이 있어 기존 대조는 그대로 유지하고 선택한 파일은 전혀 반영하지 않았습니다. CSV는 형식 도움에서 명세·영수증 구분과 출처·상태·날짜·금액이 맞는지 확인해 주세요. 신한 XLSX는 수식·오류 셀이나 명세 머리줄이 없는 다른 시트가 있는지 확인하고 카드사에서 다시 내려받은 원본을 선택해 주세요.',
  CARD_FORMAT: '파일 형식이 맞지 않습니다. 신한 이용내역 XLSX인지, CSV 머리줄(첫 줄 항목 이름)과 열 형식이 맞는지 형식 도움에서 확인해 주세요.',
  CARD_READ: '선택한 파일을 읽지 못했습니다. 파일이 네트워크 드라이브나 공유 폴더에 있다면 이 PC의 로컬 폴더로 복사한 뒤 다시 선택해 주세요.',
  CARD_LOCAL_UNAVAILABLE: '이 PC에서는 로컬 파일 위치 확인을 할 수 없어 명세·영수증 대조 기능을 사용할 수 없습니다.',
  CARD_LIMIT: '처리 가능한 용량 또는 행 한도(최대 2만 행)를 초과했습니다.',
  CARD_TIMEOUT: '처리 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',
  CARD_BUSY: '이미 다른 대조 작업이 진행 중입니다.',
  SIGN_IN_REQUIRED: '로그인이 필요합니다.',
  AUTH_RENEWING: '같은 회원의 로그인 갱신을 확인 중입니다. 기존 대조 자료는 유지되니 잠시 후 다시 시도해 주세요.',
  AUTH_CHANGED: '로그인 회원이 변경되어 이전 작업을 중단했습니다.',
  INVALID_INPUT: '요청 입력값을 확인해 주세요.',
};

const countOf = (v) => (Array.isArray(v) ? v.length : Number(v) || 0);
const numberFormatter = new Intl.NumberFormat('ko-KR', {
  maximumFractionDigits: 4,
});

const fmtMoney = (v, cur) => {
  if (v == null) return '미확인';
  if (typeof v !== 'number' || !Number.isFinite(v)) return String(v);

  const formatted = numberFormatter.format(v === 0 ? 0 : v);
  const amount = formatted === '-0' ? '0' : formatted;
  return !cur || cur === 'KRW' ? `${amount}원` : `${amount} ${cur}`;
};

const koText = (v) => (typeof v === 'string' && /[가-힣]/.test(v) ? v.trim() : '');

const CARD_HINTS = {
  bank: "같은 명세 행을 두 번 가져왔다면 사본에 하나만 남겨 주세요. 원본에 청구가 두 건이라면 각 주문번호가 일치하는 영수증을 모두 추가하고, 영수증이 하나뿐이면 청구액과 차액은 ‘미확인’으로 두고 가맹점 또는 카드사에 확인해 주세요.",
  receipt: "같은 영수증을 두 번 담았다면 사본에 하나만 남겨 주세요. 서로 다른 주문은 시각만으로 구분할 수 없으니 원본의 서로 다른 주문번호를 각각 적어 주세요.",
  reload: "이름이나 폴더가 다른 사본은 이미 선택한 파일과 함께 대조되므로, ‘자료 비우기’ 후 고친 사본과 필요한 나머지 파일을 ‘명세 추가’와 ‘영수증 추가’로 다시 선택해 주세요.",
  refund: "원본의 주문번호나 원거래일로 어느 구매인지 확인한 뒤, 명세 CSV라면 그 값만 환불 행에 적고 같은 파일을 다시 선택해 주세요. 원래 구매와 연결되기 전에는 명세 확인액에 더하지 않습니다.",
  missing: "청구 후보가 없는 주문은 원래 구매 청구가 포함된 기간의 카드 명세를 ‘명세 추가’에서 선택해 주세요.",
  location: (count, page, totalRows) => {
    const label = `미대조 카드 환불 ${count}건`;
    if (totalRows <= PAGE_SIZE) return label;
    return count === 1 ? `${label}은 ${page}쪽에 있습니다.` : `${label} 중 첫 환불은 ${page}쪽에 있습니다.`;
  },
  ambiguous: "양쪽 원본의 주문번호로 후보를 구별해 주세요. 주문번호가 없으면 카드 청구액과 차액을 확인할 수 없습니다.",
};

function chargeCandidateGuide(ambiguous, candidate, receipt) {
  if (ambiguous) {
    return CARD_HINTS.ambiguous;
  }
  if (typeof candidate !== "number" || !Number.isFinite(candidate) || typeof receipt !== "number" || !Number.isFinite(receipt)) {
    return "";
  }
  if (candidate !== receipt) {
    return "카드 후보와 영수증 금액이 서로 다르므로, 같은 주문번호가 양쪽 원본에 있고 같은 한 거래로 좁혀졌을 때만 차액을 확인할 수 있습니다.";
  }
  return "금액이 같은 단일 후보라도 양쪽 원자료의 실제 주문번호를 확인하거나, 가맹점·통화·금액과 실제 거래 날짜·시각까지 같아야 한 건을 연결할 수 있습니다.";
}

function displayCardTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}$/.test(value)) {
    return '';
  }
  return value.replace('T', ' ').replace(/\.000$/, '');
}

function formatItem(it) {
  const cur = it.currency || '';
  const st = koText(it.status);
  const head = [it.label || it.merchant || '미상', it.date || '미확인'].join(' · ');
  const parts = [
    `카드 청구 ${fmtMoney(it.chargeAmount, cur)}`,
    `영수증 ${fmtMoney(it.receiptAmount, cur)}`,
    `차액 ${fmtMoney(it.receiptDifference, cur)}`,
  ];
  if (it.candidateChargeAmount != null) parts.push(`청구 후보 ${fmtMoney(it.candidateChargeAmount, cur)}`);
  const candDiff = it.candidateReceiptDifference ?? it.candidateChargeDifference ?? it.estimatedReceiptDifference ?? it.estimatedDifference;
  if (candDiff != null) parts.push(`추정 차액 ${fmtMoney(candDiff, cur)}`);
  const rs = koText(it.refundStatus);
  if (rs && rs !== '대상 아님') parts.push(`환불 상태 ${rs}`);
  if (it.refundExpected != null && (rs !== '대상 아님' || it.refundExpected !== 0)) parts.push(`환불 통보액 ${fmtMoney(it.refundExpected, cur)}`);
  if (it.refundAmount != null && (rs !== '대상 아님' || it.refundAmount !== 0)) parts.push(`명세 확인액 ${fmtMoney(it.refundAmount, cur)}`);
  for (const [label, value] of [
    ['영수증 거래 시각', it.receiptOccurredAt],
    ['카드 청구 시각', it.chargeOccurredAt],
    ['청구 후보 시각', it.candidateChargeOccurredAt],
  ]) {
    const formatted = displayCardTime(value);
    if (formatted) parts.push(label + ' ' + formatted);
  }
  const issues = [...new Set((Array.isArray(it.issues) ? it.issues : []).map(koText).filter(Boolean).map(s => s === '카드 청구액과 기준액이 다름' ? '카드 청구액과 영수증 금액이 다름' : s))];
  if (issues.length) parts.push(issues.join(', '));
  const ambiguous = issues.includes('카드 청구를 한 거래로 특정할 수 없음') || issues.includes('영수증을 한 거래로 특정할 수 없음');
  const guide = chargeCandidateGuide(ambiguous, it.candidateChargeAmount, it.receiptAmount);
  if (guide) parts.push(guide);
  return `${st ? `[${st}] ` : ''}${head} — ${parts.join(' · ')}`;
}

function formatEntry(e, label) {
  const src = e.source === 'statement' ? '명세' : e.source === 'receipt' ? '영수증' : koText(e.source);
  const kind = e.kind === 'refund' ? '환불' : e.kind === 'charge' ? '청구' : koText(e.kind);
  const badge = [label, src, e.candidateOnly ? '후보만' : '', e.uncertain ? '모호·미확인' : ''].filter(Boolean).join('·');
  return `[${badge}] ${[e.label || e.merchant || '미상', (e.occurredAt && displayCardTime(e.occurredAt)) || e.date].filter(Boolean).join(' · ')} — ${kind ? `${kind} ` : ''}${fmtMoney(e.amount, e.currency)}`;
}

function visibleGroup(rows) {
  return Array.isArray(rows) && rows[0] !== null && typeof rows[0] === 'object' ? rows : [];
}

function hasMultipleChargeCandidates(item) {
  return Array.isArray(item.issues) && (item.issues.includes('카드 청구를 한 거래로 특정할 수 없음') ||
    item.issues.includes('영수증을 한 거래로 특정할 수 없음'));
}

function makeReportHints(d) {
  if (!d || typeof d !== 'object' || !d.report || typeof d.report !== 'object' || Array.isArray(d.report)) {
    return [];
  }
  const r = d.report;
  const sum = r.summary && typeof r.summary === 'object' && !Array.isArray(r.summary) ? r.summary : r;
  const [ds, dr, ss, sr] = [
    'duplicateStatements',
    'duplicateReceipts',
    'suspectedDuplicateStatements',
    'suspectedDuplicateReceipts',
  ].map((k) => countOf(sum[k] ?? r[k]));

  const hints = [];
  if (ds > 0 || dr > 0 || ss > 0 || sr > 0) {
    hints.push(`중복 명세 ${ds}·영수증 ${dr}건 / 중복 의심 명세 ${ss}·영수증 ${sr}건`);
  }

  let hasUnmatchedCharge = false;
  let unmatchedRefunds = 0;
  let firstRefundIndex = -1;
  let hasUncertainCharge = false;
  let hasUncertainReceipt = false;
  const unmatched = visibleGroup(r.unmatchedEntries);
  for (const [index, e] of unmatched.entries()) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) continue;
    if (e.source === 'statement') {
      if (e.kind === 'charge') {
        hasUnmatchedCharge = true;
        if (ss > 0 && e.uncertain === true) hasUncertainCharge = true;
      } else if (e.kind === 'refund') {
        if (unmatchedRefunds === 0) firstRefundIndex = index;
        unmatchedRefunds += 1;
      }
    } else if (sr > 0 && e.source === 'receipt' && e.uncertain === true) {
      hasUncertainReceipt = true;
    }
  }

  const showBank = hasUncertainCharge;
  const showReceipt = d.receiptFiles > 0 && hasUncertainReceipt;
  if (showBank) hints.push(CARD_HINTS.bank);
  if (showReceipt) hints.push(CARD_HINTS.receipt);
  if (showBank || showReceipt) hints.push(CARD_HINTS.reload);

  if (d.statementFiles > 0 && d.receiptFiles > 0 && (hasUnmatchedCharge || unmatchedRefunds > 0)) {
    const items = visibleGroup(r.items);
    let needsChargeGuide = false;
    let needsRefundGuide = false;
    let needsPurchaseStatement = false;
    for (const item of items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const missingPurchase = item.chargeAmount == null && item.candidateChargeAmount == null && !hasMultipleChargeCandidates(item);
      if (hasUnmatchedCharge && missingPurchase) {
        needsChargeGuide = true;
      }
      if (!unmatchedRefunds) {
        if (needsChargeGuide) break;
        continue;
      }
      if (!Number.isFinite(item.refundExpected) || item.refundExpected <= 0) continue;
      const unresolved = item.refundAmount == null && (item.refundStatus === '미확인' || item.refundStatus === '확인 필요');
      const partial = item.refundStatus === '부분 반영' && Number.isFinite(item.refundAmount) &&
        item.refundAmount >= 0 && item.refundAmount < item.refundExpected;
      if (unresolved || partial) {
        needsRefundGuide = true;
        if (missingPurchase) needsPurchaseStatement = true;
        if (needsPurchaseStatement && (!hasUnmatchedCharge || needsChargeGuide)) break;
      }
    }
    if (needsChargeGuide) {
      hints.push('청구 후보가 없는 주문은 연결되지 않은 명세의 가맹점명 띄어쓰기와 통화를 원본과 대조해 주세요. 주문번호나 거래 날짜와 시각도 확인해 주세요.');
    }
    if (needsRefundGuide) {
      const page = Math.floor((items.length + firstRefundIndex) / PAGE_SIZE) + 1;
      hints.push(CARD_HINTS.location(unmatchedRefunds, page, items.length + unmatched.length));
      if (needsPurchaseStatement) hints.push(CARD_HINTS.missing);
      hints.push(CARD_HINTS.refund);
    }
  }
  return hints;
}

function pageRows(r, page, includeRows = true) {
  const groups = [[visibleGroup(r.items), formatItem], [visibleGroup(r.unmatchedEntries), (e) => formatEntry(e, '미대조')]];
  const total = groups.reduce((n, [a]) => n + a.length, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const cur = Math.min(Math.max(0, page), pages - 1);
  if (!includeRows) return { total, pages, cur };
  const rows = [];
  let offset = 0;
  for (const [arr, fmt] of groups) {
    for (let i = Math.max(0, cur * PAGE_SIZE - offset), end = Math.min(arr.length, (cur + 1) * PAGE_SIZE - offset); i < end; i += 1) rows.push(fmt(arr[i]));
    offset += arr.length;
  }
  return { total, pages, cur, rows };
}

export function createCardReconciliationView({ getOwner, changed, getBridge = () => globalThis.synkDesktop?.cardReconciliation } = {}) {
  let state = { owner: null, open: false, help: false, page: 0, pending: false, live: '', data: null };
  let sessionGen = 0;
  let reqSeq = 0;
  let appliedSeq = 0;
  let mutationSeq = 0;
  let doneSeq = 0;
  let activeOps = 0;
  const readOwner = () => { const v = getOwner?.(); return v === undefined || v === null || v === '' ? null : v; };
  const readBridge = () => { const b = getBridge?.(); return b && ['status', 'select', 'clear'].some((k) => typeof b[k] === 'function') ? b : null; };
  const wipe = (owner = null) => {
    sessionGen += 1;
    activeOps = 0;
    appliedSeq = 0;
    mutationSeq = 0;
    doneSeq = 0;
    state = { owner, open: false, help: false, page: 0, pending: false, live: '', data: null };
  };
  const syncOwner = () => { const cur = readOwner(); if (cur === state.owner) return false; wipe(cur); return true; };
  const toData = (res, fallback = null) => {
    const next = { report: res.report !== undefined ? (res.report ?? null) : (fallback?.report ?? null) };
    for (const k of COUNT_KEYS) {
      const raw = res[k] !== undefined ? res[k] : res.summary?.[k];
      next[k] = raw !== undefined ? countOf(raw) : (fallback?.[k] ?? 0);
    }
    next.hints = makeReportHints(next);
    return next;
  };

  async function run(kind, task, doneMsg) {
    const reqOwner = state.owner;
    const bridge = readBridge();
    if (!reqOwner || !bridge) return;
    if (kind === 'clear') {
      sessionGen += 1;
      activeOps = 0;
    }
    const reqSession = sessionGen;
    const mySeq = ++reqSeq;
    const snapMut = mutationSeq;
    const snapDone = doneSeq;
    activeOps += 1;
    state.pending = true;
    state.live = '처리 중입니다...';
    changed?.();
    const isStale = () => {
      const curOwner = readOwner();
      if (curOwner !== reqOwner) {
        if (state.owner === reqOwner) { wipe(curOwner); changed?.(); }
        return true;
      }
      return reqSession !== sessionGen || state.owner !== reqOwner;
    };
    try {
      let res;
      try { res = await task(bridge, reqOwner); } catch (err) { res = { ok: false, code: typeof err?.code === 'string' ? err.code : '' }; }
      if (isStale()) return;
      if (res?.canceled) {
        if (state.open && activeOps <= 1) state.live = '파일 선택을 취소했습니다.';
        return;
      }
      if (!res || res.ok !== true) {
        if (state.open && activeOps <= 1 && doneSeq === snapDone) {
          state.live = ERRORS[res?.code] || '요청을 처리하지 못했습니다.';
        }
        return;
      }
      if (kind === 'status' && (mutationSeq !== snapMut || mySeq < appliedSeq)) return;
      if (kind !== 'status') mutationSeq += 1;
      doneSeq += 1;
      appliedSeq = Math.max(appliedSeq, mySeq);
      const next = toData(res);
      Object.assign(state, { data: next, page: 0 });
      if (state.open) state.live = doneMsg || (activeOps > 1 ? '처리 중입니다...' : '');
    } finally {
      if (reqSession === sessionGen && state.owner === reqOwner) {
        activeOps = Math.max(0, activeOps - 1);
        state.pending = activeOps > 0;
        if (state.open) changed?.();
      }
    }
  }

  function lines() {
    syncOwner();
    if (!state.owner || !readBridge()) { if (state.open || state.data || state.pending) wipe(state.owner); return []; }
    if (!state.open) return [['acts', [['명세·영수증 대조', 'card-open', '', '']]]];
    const busy = state.pending;
    const out = [
      ['acts', [['명세 추가', 'card-statement', '', busy ? 'off' : ''], ['영수증 추가', 'card-receipt', '', busy ? 'off' : ''], ['자료 비우기', 'card-clear', '', ''], ['닫기', 'card-close', '', '']]],
      ['note', '신한 이용내역 XLSX와 명세·영수증 CSV 파일을 대조합니다.'],
      ['note', '파일을 추가하면 바로 대조합니다. 파일을 고쳤다면 ‘명세 추가’ 또는 ‘영수증 추가’에서 같은 파일을 다시 선택해 주세요.'],
      ['note', '선택한 파일은 이 PC에서만 읽습니다. 로그아웃하거나 앱을 종료하면 대조 자료가 지워집니다.'],
      ['acts', [[state.help ? '형식 도움 접기' : '형식 도움', 'card-help', '', '']]],
    ];
    if (state.help) out.push(
      ['note', '명세와 영수증 CSV는 두 파일로 따로 저장합니다. 첫 줄에 정확한 항목 이름을 공백 없이 넣고(열 순서 자유), 각 행의 열 수를 첫 줄과 맞춰 주세요. 아래 머리줄과 예시 줄은 한 줄씩 복사할 수 있습니다.'],
      ['note', '명세 CSV 필수 항목은 거래일,가맹점명,종류,금액,통화,출처,상태이며 주문번호·원거래일은 선택입니다. 출처는 카드명세이고, 청구는 종류 청구·상태 청구확정, 환불은 종류 환불·상태 환불확정으로 입력합니다.'],
      ['cmd', '거래일,가맹점명,종류,금액,통화,출처,상태,주문번호'],
      ['cmd', '2026-01-02,합성상점,청구,10000,KRW,카드명세,청구확정,ORD-1001'],
      ['note', '영수증 CSV 필수 항목은 거래일,가맹점명,종류,금액,통화이며 출처·상태·주문번호·원거래일은 선택입니다. 출처·상태를 쓰면 출처는 영수증이고, 청구는 종류 청구·상태 결제완료, 환불은 종류 환불·상태 환불완료로 입력합니다.'],
      ['cmd', '거래일,가맹점명,종류,금액,통화,출처,상태,주문번호'],
      ['cmd', '2026-01-02,합성상점,청구,10000,KRW,영수증,결제완료,ORD-1001'],
      ['note', '각 거래가 단일 주문으로 먼저 연결되어야 수치 계산을 확정할 수 있습니다. 가맹점명은 명세에 적힌 띄어쓰기를 포함해 그대로 적고, 통화도 명세와 같게 맞춰 주세요. 신한 XLSX의 통화는 KRW입니다. 같은 가맹점·통화에서 양쪽 주문번호가 일치하면 위 예시처럼 날짜만 있어도 구매를 연결해 카드 청구액과 차액까지 볼 수 있습니다. 환불은 연결된 원청구와 카드사의 확정 환불 명세 행이 따로 확인되어야 명세 확인액으로 보이며, 업체 환불 통보만으로는 명세 확인액을 알 수 없습니다.'],
      ['note', '양쪽 주문번호를 맞출 수 없으면 가맹점·통화·금액이 같고 실제 거래 날짜·시각까지 정확히 일치해야 한 건을 연결할 수 있습니다. 신한 XLSX에는 주문번호 칸이 없으니, 영수증과 XLSX 양쪽에 실제 거래시각이 있으면 영수증 CSV 거래일에 시각까지 적어 주세요(예: 2026-01-02 14:30 또는 2026-01-02 14:30:25). 영수증에 실제로 기록된 시각·주문번호만 쓰고, 없는 시각이나 주문번호는 만들어 넣지 말아 주세요.'],
      ['note', '카드 후보가 여럿이거나 영수증과 금액이 다를 때는 거래 시각만으로 확정할 수 없으며, 원자료에 있는 주문번호로 한 건을 구별해야 합니다.'],
      ['note', '날짜만 있거나 거래시각을 확인할 수 없어 날짜·가맹점·통화·금액만 같은 건은 후보이며, 명세에 금액이 있어도 특정 영수증의 카드 청구·차액·환불로 확정할 수 없습니다.'],
      ['note', '업체 영수증의 환불완료는 카드 환불확정을 뜻하지 않습니다. 업체 영수증(결제완료·환불완료)과 카드 명세(청구확정·환불확정)의 청구·환불 상태 값을 섞지 말아 주세요.'],
    );
    if (state.live) out.push(['live', state.live]);
    if (!state.data) return out;
    const d = state.data;
    out.push(['say', `명세 ${d.statementFiles}개(${d.statementRows}행) · 영수증 ${d.receiptFiles}개(${d.receiptRows}행)`]);
    if (d.pending > 0) out.push(['note', `보류·미확정 ${d.pending}행`]);
    if (!d.report) { out.push(['note', '명세 또는 영수증 파일을 추가해 주세요.']); return out; }
    for (const hint of d.hints) out.push(['note', hint]);
    const paged = pageRows(d.report, state.page);
    state.page = paged.cur;
    if (!paged.total) { out.push(['note', '표시할 대조 내역이 없습니다.']); return out; }
    for (const row of paged.rows) out.push(['say', row]);
    if (paged.pages > 1) out.push(
      ['note', `${paged.cur + 1} / ${paged.pages}쪽 (총 ${paged.total}건)`],
      ['acts', [['이전', 'card-prev', '', paged.cur > 0 ? '' : 'off'], ['다음', 'card-next', '', paged.cur + 1 < paged.pages ? '' : 'off']]],
    );
    return out;
  }

  function handle(act) {
    const ownerChanged = syncOwner();
    const bridge = readBridge();
    if (!state.owner || !bridge || typeof act !== 'string' || !act.startsWith('card-')) return void (ownerChanged && changed?.());
    if (act === 'card-open') {
      if (state.open) return void (ownerChanged && changed?.());
      Object.assign(state, { open: true, help: false, page: 0, live: state.pending ? '처리 중입니다...' : '' });
      return !state.pending && typeof bridge.status === 'function' ? run('status', (b, o) => b.status(o), '') : void changed?.();
    }
    if (!state.open) return void (ownerChanged && changed?.());
    if (act === 'card-close') { Object.assign(state, { open: false, help: false, live: '' }); return void changed?.(); }
    if (act === 'card-help') { state.help = !state.help; return void changed?.(); }
    if (act === 'card-prev' || act === 'card-next') {
      if (!state.data?.report) return;
      const { pages, cur } = pageRows(state.data.report, state.page, false);
      const next = act === 'card-prev' ? Math.max(0, cur - 1) : Math.min(pages - 1, cur + 1);
      if (next !== cur) { state.page = next; changed?.(); }
      return;
    }
    if (act === 'card-clear') {
      return typeof bridge.clear === 'function'
        ? run('clear', (b, o) => b.clear(o), '이번 자료를 비웠습니다.')
        : void (wipe(state.owner), Object.assign(state, { open: true, live: '이번 자료를 비웠습니다.' }), changed?.());
    }
    if (state.pending) return void (ownerChanged && changed?.());
    if (act === 'card-statement') return typeof bridge.select === 'function' ? run('select', (b, o) => b.select('statement', o), '명세 자료를 반영했습니다.') : undefined;
    if (act === 'card-receipt') return typeof bridge.select === 'function' ? run('select', (b, o) => b.select('receipt', o), '영수증 자료를 반영했습니다.') : undefined;
  }

  return { lines, handle, reset: () => wipe(null) };
}
