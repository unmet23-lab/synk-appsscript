'use strict';

const { suggestions } = require('./solio-ops-sales-requests.cjs');

// 모든 계산은 해당 통화의 최소 단위로 한다. 소수 입력을 부동소수점으로 곱하지 않는다.
const currencies = new Set(Intl.supportedValuesOf('currency'));
function currency(code) {
  if (!currencies.has(code)) return;
  const decimals = new Intl.NumberFormat('ko', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits;
  return {
    read(text) {
      if (!/^\d{1,16}(?:\.\d{1,4})?$/.test(text)) return NaN;
      const [units, fraction = ''] = text.split('.');
      if (fraction.length > decimals) return NaN;
      const amount = Number(units + fraction.padEnd(decimals, '0'));
      return Number.isSafeInteger(amount) ? amount : NaN;
    },
    show(value) {
      const digits = String(value).padStart(decimals + 1, '0');
      const units = decimals ? digits.slice(0, -decimals) : digits;
      return Number(units).toLocaleString('ko-KR') + (decimals ? '.' + digits.slice(-decimals) : '') +
        (code === 'KRW' ? '원' : ' ' + code);
    },
  };
}

function payments(rows, code, money, { today }, { date }) {
  const original = new Map();
  const seen = new Set();
  for (const r of rows) {
    const amount = money.read(r.금액);
    if (!date(r.날짜) || r.날짜 > today || r.통화 !== code || !(amount > 0) ||
        !['입금', '환불', '취소'].includes(r.구분)) return { error: '입금표의 날짜, 구분, 금액과 견적 통화를 확인하세요.' };
    const match = [r.날짜, r.구분, amount, r.원거래번호 || ''].join('|');
    if (seen.has(match)) return { error: '같은 날 같은 금액의 거래가 겹칩니다. 중복 여부를 확인하세요.' };
    seen.add(match);
    if (r.구분 === '입금') {
      if (r.원거래번호) return { error: '입금에는 원거래번호를 기입하지 마세요.' };
      original.set(r.거래번호, { amount, left: amount, day: r.날짜 });
    }
  }
  for (const r of rows) {
    if (r.구분 === '입금') continue;
    const source = original.get(r.원거래번호);
    const amount = money.read(r.금액);
    if (!source || source.day > r.날짜 || source.left < amount || (r.구분 === '취소' && source.amount !== amount)) {
      return { error: '입금 취소와 환불은 원래 입금의 번호, 날짜와 금액에 맞춰 주세요.' };
    }
    source.left -= amount;
  }
  let paid = 0;
  for (const r of original.values()) paid += r.left;
  return Number.isSafeInteger(paid) ? { paid } : { error: '입금 합계가 계산 범위를 넘었습니다.' };
}

// 손님께 보내는 글의 첫 줄: 어느 견적의 무엇을 알리는 글인지 말하는 대로 적는다. 판은 견적을 여러 번 보낸 때만 적는다
const about = (g, r, today, what) => (r.날짜.slice(0, 4) === today.slice(0, 4) ? '' : r.날짜.slice(0, 4) + '년 ') + Number(r.날짜.slice(5, 7)) + '월 ' +
  Number(r.날짜.slice(8, 10)) + '일에 확정한 견적' + (g.견적.length > 1 ? ' ' + r.판 + '판' : '') + what + ' 안내해 드립니다.';

function balance(g, ctx, helpers, quotes) {
  const { positive, compact } = helpers;
  const { latest, approved, error } = quotes(g, ctx.today);
  if (error) return { error };
  if (!latest) return { error: '추가 요청이나 입금에 대응하는 견적이 없습니다.' };
  if (latest.상태 === '취소') return { error: '취소된 견적입니다. 기존 입금의 환불 여부를 확인하세요.' };
  if (!approved) return { error: '고객과 확정한 견적이 없어 금액을 청구할 수 없습니다.' };
  const { 고객: name, 판: version, 통화: code } = approved;
  const money = currency(code);
  const base = money?.read(approved.금액);
  if (!Number.isSafeInteger(base) || !approved.합의내용) return { error: '확정한 견적의 합의내용, 통화와 금액을 확인하세요.' };
  const ledger = payments(g.입금 || [], code, money, ctx, helpers);
  if (ledger.error) return ledger;

  const confirmed = [], offered = [], uncertain = [], seen = new Set();
  const versions = new Set(g.견적.map(r => r.판));
  const normalize = text => compact(text).replace(/\s/g, '').toLowerCase();
  const scope = normalize(approved.합의내용);
  let total = base, extra = 0;
  for (const r of g.추가요청 || []) {
    if (!versions.has(r.판)) return { error: '추가 요청이 연결된 견적의 판을 찾지 못했습니다.' };
    if (r.판 !== version) continue;
    const label = compact(r.내용 || '');
    if (!label || !positive(r.수량) || ![r.단가승인, r.고객동의].every(v => ['예', '아니오', ''].includes(v || ''))) {
      return { error: '추가 요청의 내용, 수량과 승인 여부를 확인하세요.' };
    }
    const item = normalize(label);
    if (scope.includes(item) || seen.has(item)) return { error: '기존 합의나 다른 요청과 겹치는 항목이 있습니다. ' + label };
    seen.add(item);
    if (r.단가승인 !== '예') {
      if (r.고객동의 === '예') return { error: '고객이 동의한 단가와 사업자가 승인한 단가를 대조하세요.' };
      uncertain.push(label + ' 단가 승인 필요');
      continue;
    }
    const price = money.read(r.단가);
    const subtotal = price * Number(r.수량);
    if (!Number.isSafeInteger(subtotal)) return { error: '추가 요청의 단가와 수량을 확인하세요.' };
    const line = label + ' ' + r.수량 + '개 × ' + money.show(price) + ' = ' + money.show(subtotal);
    if (r.고객동의 === '예') {
      confirmed.push(line);
      total += subtotal;
    } else if (r.고객동의 === '아니오') uncertain.push(label + ' 고객 미동의로 제외');
    else {
      offered.push(line);
      extra += subtotal;
    }
  }
  const detected = suggestions(g, approved, ctx, helpers, money);
  offered.push(...detected.offered);
  extra += detected.amount;
  if (!Number.isSafeInteger(total + extra)) return { error: '견적 합계가 계산 범위를 넘었습니다.' };
  const terms = ['확정 견적 ' + version + '판 (' + approved.날짜 + ')', compact(approved.합의내용) + ' ' + money.show(base),
    ...confirmed, '확정 합계 ' + money.show(total)];
  const detail = [...terms, ...uncertain, ...detected.notes], said = [...terms.slice(1, -1), '합계 ' + money.show(total)];
  if (latest !== approved) detail.push('새 제안 ' + latest.판 + '판은 확정 전이라 제외했습니다.');
  const choices = detected.choices;
  // 빈 표만으로 미입금을 추론하지 않는다. 확인은 이 건의 당일 견적과 근거에만 유효하다.
  const recorded = !!g.입금?.length;
  let zeroConfirmed = false;
  if (!recorded && Array.isArray(ctx.tables.입금) && total > 0) {
    const key = 'sales_zero_' + helpers.hash(g.ref);
    const stamp = helpers.hash(ctx.today, g.견적, g.추가요청, g.conversation?.문의, g.conversation?.후속);
    zeroConfirmed = ctx.state?.[key] === stamp;
    choices.push(zeroConfirmed ? { id: 'undoNoPayment', label: '미입금 확인 취소', key, value: null } :
      { id: 'noPayment', label: '입금이 없었음을 확인', key, value: stamp });
  }
  const diff = total - ledger.paid;
  const billable = (recorded || zeroConfirmed) && diff > 0;
  if (!recorded && !zeroConfirmed) {
    detail.push(ctx.tables.입금 ? '이 건의 입금 기록을 확인하지 못했습니다.' : '사업자료.xlsx의 입금 시트에 거래를 적어 주세요.');
    if (ctx.tables.입금 && total > 0) detail.push('계약금과 중도금을 포함해 지금까지 받은 금액이 전혀 없을 때만 미입금을 확인하세요.');
  }
  else {
    detail.push(zeroConfirmed ? ctx.today + '에 사장님이 직접 확인한 누적 입금액 ' + money.show(0) :
      '환불과 취소를 뺀 입금액 ' + money.show(ledger.paid) + ' (' + g.입금.length + '건 대조)');
    detail.push(diff < 0 ? '초과 입금 ' + money.show(-diff) + ' 확인 필요' : '잔금 ' + money.show(diff));
  }
  const outputs = [], parts = [];
  if (offered.length) {
    const change = [about(g, approved, ctx.today, '에서 바뀌는 내용을'), ...said, '', '아직 확정하지 않은 추가 작업', ...offered,
      '추가 제안액 ' + money.show(extra), '모두 동의하실 경우 총액 ' + money.show(total + extra),
      '추가 작업은 동의하신 뒤 진행합니다. 원하시는 항목을 알려 주세요.'].join('\n');
    outputs.push({ name: '변경견적.txt', bytes: name + '님\n' + change });
    parts.push(change);
    detail.push('동의 전 추가 제안 ' + money.show(extra) + '은 잔금에서 제외했습니다.');
  }
  if (billable) {
    const bill = [about(g, approved, ctx.today, '의 남은 금액을'), ...said, ...(ledger.paid ? ['입금하신 금액 ' + money.show(ledger.paid)] : []),
      '남은 금액 ' + money.show(diff) + '을 확인해 주세요.'].join('\n');
    outputs.push({ name: '잔금안내.txt', bytes: name + '님\n' + bill });
    parts.push(bill);
  }
  const title = name + '님 ' + [offered.length && '변경 견적', billable && '잔금 안내'].filter(Boolean).join(' 및 ');
  const check = detected.notes.length ? '추가 요청 확인' : '정산 확인';
  return { title: parts.length ? title : name + '님 ' + check, detail: detail.join('\n'),
    settlement:{known:recorded||zeroConfirmed,diff,code,paid:ledger.paid,total},
    ...(choices.length ? { choices } : {}),
    ...(parts.length ? { draft: name + '님, 안녕하세요.\n' + parts.join('\n\n'), outputs, label: '견적과 정산 자료 저장' }
      : choices.length ? {} : { blocked: true }) };
}

module.exports = { balance, currency, payments };
