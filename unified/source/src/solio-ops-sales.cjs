'use strict';

const { createHash } = require('node:crypto');
const { balance } = require('./solio-ops-sales-balance.cjs');
const { cakeShop,caseNote,describe } = require('./solio-cake-inquiry.cjs');
const { replyFor } = require('./solio-ops-shop-faq.cjs');
const { shopNote } = require('./solio-order-shop.cjs');
const { refused: contactStop } = require('./solio-order-mail.cjs');
const { waiting } = require('./solio-ops-sales-wait.cjs');
const { rates } = require('./solio-ops-sales-requests.cjs');

const schemas = {
  문의: ['문의번호', '고객', '날짜', '방향', '내용', '동의', '건번호'],
  후속: ['건번호', '고객', '상태', '약속일', '재주문일', '안내자료'],
  견적: ['건번호', '고객', '판', '날짜', '상태', '합의내용', '금액', '통화'],
  추가요청: ['요청번호', '건번호', '판', '내용', '수량', '단가', '단가승인', '고객동의'],
  입금: ['거래번호', '건번호', '날짜', '구분', '금액', '통화', '원거래번호'],
  취소자리: ['자리번호', '날짜', '시작', '종료', '상태'],
  대기자: ['대기번호', '자리번호', '고객', '날짜', '시작', '종료', '순서', '동의', '상태', '응답기한'],
};
const guide = {
  문의: '한 대화는 같은 건번호를 쓰고, 메시지마다 고유한 문의번호를 적으세요. 같은 날은 먼저 주고받은 순서로 적습니다. 날짜는 2026-12-14처럼, 방향은 수신 또는 발신입니다. 동의는 해당 건의 재연락 허락을 확인한 때만 예, 거절은 아니오, 미확인은 빈칸입니다. 발신 후 사흘이 지나면 후속 연락을 살핍니다.',
  후속: '문의와 같은 건번호와 고객으로 한 줄씩 적습니다. 상태는 진행, 완료, 취소 중 하나입니다. 약속일과 재주문일은 2026-12-15처럼 적고 해당 없으면 비워 두세요. 안내자료에는 이 고객에게 알려도 되는 자료명이나 주소만 넣으세요.',
  견적: '건번호별로 판을 1부터 올리고 날짜는 2026-12-14처럼 적습니다. 상태는 제안, 확정, 취소 중 하나입니다. 확정은 고객이 동의한 전체 계약을 뜻합니다. 합의내용과 총액을 매번 다시 적고 이전 판의 추가금은 이월하지 않습니다. 취소하면 해당 건 전체를 닫습니다. 금액은 쉼표 없이, 통화는 KRW 등 세 글자입니다.',
  추가요청: '기존 합의 범위를 벗어난 항목만 견적의 건번호와 판에 연결하세요. 요청번호는 고유해야 합니다. 수량은 양의 정수, 단가는 해당 견적 통화입니다. 단가승인은 사업자의 승인, 고객동의는 해당 금액에 대한 고객의 승낙입니다. 각각 예, 아니오, 미확인 시 빈칸으로 두세요. 사업계획서에 썸네일 10,000원처럼 품목별로 가격을 적으면 대화에서 발견한 추가 요청에 적용할 수 있습니다. 고객이 제안에 동의하면 여기에 기록하세요.',
  입금: '날짜는 2026-12-14처럼 적습니다. 구분은 입금, 환불, 취소 중 하나이고 금액은 모두 양수입니다. 통화는 견적과 같아야 합니다. 거래번호는 거래마다 다르게 적고, 환불이나 전액 취소에는 원래 입금의 거래번호를 원거래번호에 적으세요. 확정한 계약에서 받은 돈이 전혀 없다면 입금 시트를 비워 두고 오늘에서 해당 건의 미입금을 직접 확인하세요. 확인은 당일에만 유효합니다.',
  취소자리: '빈 자리마다 고유한 자리번호를 씁니다. 날짜는 2026-12-15, 시작과 종료는 14:00, 15:30처럼 현지 시각으로 적으세요. 상태가 취소인 자리만 안내합니다. 입금대기, 확정, 마감이면 다음 연락을 멈춥니다.',
  대기자: '대기번호는 고유하게 적고, 자리번호별로 순서를 1부터 배정하세요. 날짜와 희망 시작 및 종료 시각은 취소자리 형식과 같습니다. 동의는 예 또는 아니오입니다. 상태는 대기, 연락, 입금대기, 거절, 확정, 입금완료 중 하나입니다. 응답기한은 선택이며 2026-12-15 13:30처럼 적으세요. 안내를 보냈다면 실제 연락을 확인해 주세요.',
};

function hash(...parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);
}
function date(s) {
  return /^[1-9]\d{3}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s;
}
const positive = s => /^[1-9]\d*$/.test(s) && Number.isSafeInteger(Number(s));
const short = s => !!s && s.length <= 100 && !/[\x00-\x1f]/.test(s);
const compact = s => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
const helpers = { hash, date, positive, short, compact, fresh };

// 같은 번호가 서로 다른 건에 나타나면 두 건 모두 검토 대상으로 남긴다.
function groups(tables, field, keys) {
  const result = new Map();
  for (const [name, key] of Object.entries(keys)) {
    const seen = new Map();
    for (const row of tables[name] || []) {
      const ref = row[field];
      if (!short(ref)) return { error: name + ' 시트의 ' + field + '를 확인하세요.' };
      if (!result.has(ref)) result.set(ref, { ref });
      const group = result.get(ref);
      (group[name] ||= []).push(row);
      const token = name === '견적' ? hash(ref, row.판) : row[key];
      if (!short(token)) group.error = name + ' 시트의 ' + key + '를 확인하세요.';
      else if (seen.has(token)) {
        group.error = seen.get(token).error = name + ' 시트의 ' + key + '가 중복됩니다.';
      } else seen.set(token, group);
    }
  }
  return { result };
}

function quotes(g, today) {
  const list = (g.견적 || []).slice().sort((a, b) => +a.판 - +b.판);
  const bad = list.some((r, i) => !positive(r.판) || !short(r.고객) || r.고객 !== list[0].고객 ||
    !date(r.날짜) || r.날짜 > today || !['제안', '확정', '취소'].includes(r.상태) ||
    (i && (r.날짜 < list[i - 1].날짜 || list[i - 1].상태 === '취소')));
  if (bad) return { error: '견적의 고객, 판, 날짜와 취소 여부를 확인하세요.' };
  return { latest: list.at(-1), approved: list.findLast(r => r.상태 === '확정') };
}

const optOut = /수신\s*거부|연락.{0,10}(?:말아|하지\s*마|하지\s*말|그만|거부|싫)|문자.{0,6}(?:거부|그만|마세요)/;
// 손님이 앞으로 연락하지 말아 달라고 한 글
const declines = text => optOut.test(text) || contactStop.test(text);
const questionForm = /[?？]|문의|얼마|궁금|알려\s*주|(?:나요|까요|는지|됩니까|인가요|되죠)|다시\s*(?:예약|주문|진행)|재예약/;
const cancelled = /(?:취소\s*(?:할게요?|합니다|하겠습니다|해\s*주세요|해\s*줘요?|부탁(?:드려요|드립니다)|요청(?:합니다|드립니다)|했어요|했습니다)|진행.{0,6}(?:않겠습니다|안\s*할게요))[.!~\s]*(?:감사합니다|고맙습니다)?[.!~\s]*$/;
function fresh(text) {
  const lines = [];
  for (const line of (text || '').split(/\r?\n/)) {
    if (/^\s*(?:On .+wrote:|[- ]*(?:Original Message|Forwarded message|원본 메일)|보낸\s*사람\s*:|From:|--\s*$)/i.test(line)) break;
    if (!/^\s*>/.test(line)) lines.push(line);
  }
  return compact(lines.join(' '));
}
function subjectOf(text) {
  const topic = text.replace(/https?:\/\/\S+|\S+@\S+|\d[\d -]{6,}\d/g, '')
    .replace(/^(?:안녕하세요|안녕하십니까)[\s.!~,]*/, '')
    .replace(/(?:을|를|이|가|도)?\s*(?:알려\s*주세요|궁금합니다|부탁드립니다|추가해\s*주세요|가능할까요|문의드립니다|얼마인가요)[.?!\s]*$/, '')
    .replace(/[.!?]+$/, '').trim();
  return topic ? '‘' + topic.slice(0, 36) + (topic.length > 36 ? '…' : '') + '’' : '지난 문의';
}
// Dates, times and counts here only suppress questions. Never take a booking,
// promise availability or set a price from the customer's own description.
// One expression of a dimension, amount, duration or date must not double as
// another field. Consume whole spans, keeping a separator between their neighbours.
function inquirySignals(text) {
  // Normalize compatibility units (㎜, ㎝, ㎖, ℓ) only in the classifier.
  let rest = text.normalize('NFKC').replace(/오늘\s*(?:미리\s*)?예약\s*(?:하면|할\s*경우|시)/g, ' ');
  function take(pattern, accept = () => true, {keepRejected=false} = {}) {
    let found = false;
    rest = rest.replace(pattern, (...args) => {
      if (!accept(...args)) return keepRejected ? args[0] : ' ';
      found = true;
      return ' ';
    });
    return found;
  }
  const valid = (year,month,day) => date([year,month.padStart(2,'0'),day.padStart(2,'0')].join('-'));
  const dimensions = take(/(?<![\d.])\d+(?:\.\d+)?(?:\s*[x×*]\s*\d+(?:\.\d+)?)+(?:\s*(?:mm|cm|m|inch|in|ml|l|밀리|센티|인치|리터)(?![a-z]))?|(?<![\d.])\d+(?:\.\d+)?\s*(?:mm|cm|inch|ml|밀리|센티|인치|리터)(?![a-z])|\b[ab][0-6]\b/gi);
  // Do not detach the last number of a date or clock time as in "12/24 M" or "14:00 L".
  // "12.16 M" can denote a pickup date followed by a clothing size. Prefer a valid
  // dotted MM.DD here only with a separated M/L and no explicit measurement field.
  const shortUnit = take(/(?<![\d.])(?:\d+\.\d+|(?<!\d\s*[./:-]\s*)\d+)\s*(?:m|l|in)(?![a-z])/gi,
    (token,at,source) => {
      const candidate = /^(\d{2})\.(\d{2})\s+[ml]$/i.exec(token);
      if (!candidate || !valid('2000', candidate[1], candidate[2])) return true;
      return /(?:규격|길이|너비|높이|폭|용량|두께|크기|부피)\s*[:=]?\s*$/.test(source.slice(0,at));
    }, {keepRejected:true});
  const label = take(/(?<!\S)(?:XS|S|M|L|XL|XXL)\s*사이즈/gi);
  const size = dimensions || shortUnit || label;
  const budget = take(/(?<![\d.,])\d+(?:,\d{3})*(?:\.\d+)?\s*(?:만|천|백)?\s*원(?!하|래)|(?:^|\s)[일이삼사오육칠팔구십백천]*[만천백]\s*원|예산.{0,8}(?:자유|상관없|맡)/g);

  // A two-digit year needs the same separator twice. Thus 12/24-25
  // and 12/24-12/26 still start with the date 12/24.
  const korean = take(/(?<!\d)(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일/g,
    (_,y,m,d) => valid(y || '2000',m,d));
  // "12월 16일 전까지" has a specific day. Only remove bare durations after matching it.
  take(/(?<![\d.])\d+(?:\.\d+)?\s*(?:kg|mg|g|t|그램|톤)(?![a-z])|(?<!\d)\d+\s*박\s*\d+\s*일|(?<!\d)\d+\s*일(?:간|짜리|차|\s*(?:이용권|권|동안|이내|코스|숙박|대여|후|전까지|분량|기념))/gi);
  const longYear = take(/(?<![\d.])(\d{4})\s*([./-])\s*(\d{1,2})\s*\2\s*(\d{1,2})(?!\d)/g,
    (_,y,sep,m,d) => valid(y,m,d));
  // The last component in '12. 16. 50개' or '12. 16. 15:00' belongs to
  // the next field. Leave it in place when consuming the month and day.
  const shortYear = take(/(?<![\d.])(\d{2})\s*([./-])\s*(\d{1,2})\s*\2\s*(\d{1,2})(?!\d|,\d{3})/g,
    (token,y,sep,m,d,at,source) => {
      // 26.12.16 시술 cannot start with a month. Only split off a following
      // quantity or hour when the first two components are themselves a date.
      const monthDay = valid('2000',y,m);
      if (monthDay && /^\s*(?::|시(?!제품)|개|세트|박스|상자|장|명|매|부|권|대|건|벌|송이|묶음)/.test(source.slice(at+token.length))) return false;
      return valid('20'+y,m,d) || monthDay;
    }, {keepRejected:true});
  const units = /^(?:개|명|인|시|매|건|주|장|벌|부|권|세트|박스|상자|대)(?:$|[^가-힣]|이하|이상|까지|부터|정도|입니다|으로|만큼|쯤|이면|면|을|를|에|의)/;
  // A colon separates clock parts only after digits. A field label like 수령일: can precede either form.
  // An attached 시 is a time unit regardless of the following particle ("2-3시엔").
  // With a space, keep product names ("12-16 시술") for the date matcher.
  const hourRange = take(/(?<![\d./-]|\d:)(?:[01]?\d|2[0-3])(?::[0-5]\d)?\s*-\s*(?:[01]?\d|2[0-3])(?::[0-5]\d(?!\d)|(\s*)시(?!간|제품|\s*[6-9]\d\s*분))/g,
    (token,space,at,source) => {
      if (space === undefined) return true;
      const suffix = source.slice(at+token.length);
      if (space === '') return !/^(?:술|공|승|트지|연|험|안(?!에))/.test(suffix);
      return /^(?:$|[^가-힣]|에|엔|쯤|경|반|부터|부턴|까지|까진|정도|사이|로|가량|입니다|예요|요|면|인|이고|중|가능|예약|방문|픽업|수령|는|도|가|나|만|라|를|일까요|이요|보다|와|랑|하고|께|여도|이면|밖에|든지|이후|이나|전)/.test(suffix);
    }, {keepRejected:true});
  const shortDate = take(/(?<![\d.x×*]|\d:)(\d{1,2})\s*([./-])\s*(\d{1,2})(?!\d|\.\d)/gi,
    (token,m,sep,d,at,source) => {
      const tail = source.slice(at+token.length);
      if (sep==='.' && /^[a-z]/i.test(tail)) return false;
      // A separated product name in "12-16 상자 50개" is not a unit of 16.
      const range = sep==='-' && !/^\s+(?:세트|박스|상자)/.test(tail);
      if (units.test(tail.trimStart()) && (range || !/^\s/.test(tail))) return false;
      return valid('2000',m,d);
    }, {keepRejected:true});
  const hasDay = korean || longYear || shortYear || shortDate ||
    /(?<!\d)(?:0?[1-9]|[12]\d|3[01])\s*일(?!정|간|주일|짜리|차)|[월화수목금토일]요일|오늘|모레|내일|글피/.test(rest);
  const hasTime = take(/(?<!\d|\d:)(?:[01]?\d|2[0-3])(?::[0-5]\d(?!\d)|\s*시(?!간|제품|\s*[6-9]\d\s*분))|(?:^|\s|오전|오후|저녁)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열한|열두|열)\s*시(?!간)|정오|자정/g) || hourRange;
  // Numeric counts accept Korean endings such as 10개면 and 200매로.
  // Native numerals need a word boundary on both sides to avoid "튼튼한 상자".
  const numeric = /(?<![a-z\d.,×*/-])(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)\s*(?:개(?!월)|세트|장|매|명|벌|부(?!터)|건|묶음|송이|상자|박스|대|권)(?!당)/i;
  const native = /(?<![^\s,(])(?:한|두|세|네|열)\s*(?:개(?!월)|세트|장|매|명|벌|부(?!터)|건|묶음|송이|상자|박스|대|권)(?=$|[^가-힣]|은|는|이|가|을|를|도|에|의|로|과|와|씩|짜리|정도|부터|까지|만|입니다|인데|하고|요|제작|주문|견적|추가|인쇄)/;
  return {size,budget,hasDay,hasTime,hasCount:numeric.test(rest)||native.test(rest)};
}
// Compare the whole word, not its initial syllable. "10 개가" is
// a quantity, while "4521 개정본" names a revision of drawing 4521.
function isDrawingMeasure(id, tail) {
  if (/^\d+(?:ea|pcs?|mm|cm|kg)$/i.test(id)) return true;
  if (!/^[\d./-]+$/.test(id)) return false;
  if (/^(?:\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}\/\d{1,2})$/.test(id)) return true;
  const word = /^\s*([가-힣a-z]+)/i.exec(tail)?.[1] || '';
  // With an explicit drawing label, read "4521대로" like "4521 대로".
  // A short attached "3대로" or "3건으로" still denotes a quantity.
  if (/^(?:건으로|대로)$/.test(word)) return !/^\s/.test(tail) && !/^\d{4,}$/.test(id);
  if (word === '부터') return false;
  if (word === '까지') return true;
  const unit = /^(?:개|세트|장|매|명|벌|부|건|묶음|송이|상자|박스|대|권|롤|ea|pcs?|mm|cm|kg|월|일|년|시|원)/i.exec(word);
  if (!unit) return false;
  const ending = word.slice(unit[0].length);
  return /^(?:씩|만|당|정도|짜리|이하|이상|쯤|까지|부터|내외|경)?(?:은|는|을|를|가|이|의|에|에서|도|면|이면|와|과|요|이요|로|으로|으로만|씩|만|이고|이며|인데|입니다|예요|이에요|입니다만|이나|나|추가|제작|주문)?$/.test(ending);
}
function hasDrawingReference(text) {
  const normalized = text.normalize('NFKC').replace(/[‐‑–−]/g, '-');
  const field = /(도면\s*번호|버전|판본|(?<![a-z0-9])rev\.?|(?<![a-z0-9])v(?=\s*\d))(?:은|는|이|가)?\s*[:=#]?\s*((?:[가-힣]+[-_]?(?=\d))?[a-z0-9]+(?:[-_./][a-z0-9]+)*)/gi;
  for (const match of normalized.matchAll(field)) {
    const [, label, id] = match;
    if (/^(?:없이|없음|없어|없고|없는데|미상|미정|모르|몰라|모름|총|약)\D*\d/.test(id)) continue;
    if (!/\d/.test(id)) {
      if (/^(?:rev|버전|판본)/i.test(label) && /^[a-z]$/i.test(id)) return true;
      continue;
    }
    const tail = normalized.slice(match.index + match[0].length);
    if (!isDrawingMeasure(id.replace(/^[가-힣]+[-_]?/, ''), tail)) return true;
  }
  return /도면\s+[a-z]+[-_]\d+/i.test(normalized);
}
function directReply(text, pricing, known) {
  if (known) {
    if (/배송|택배/.test(text) && /^배송 안내  (?:매장|방문|현장)\s*(?:수령|픽업)만(?:\s*가능(?:합니다)?|\s*받습니다)?[.。]?$/.test(known)) {
      return known + '\n매장에 직접 들르실 수 있을까요?';
    }
    return known;
  }
  if (/취소|위약금|환불/.test(text) && !/다시\s*예약|재예약/.test(text)) return '예약 내역을 확인한 뒤 적용되는 취소 및 환불 조건을 알려 드릴게요.';
  const request = text.replace(/^안녕하세요[\s,.!~]*/, '');
  const booking = /예약|방문/.test(text), discount = /할인/.test(text), stock = /재고/.test(text);
  const shipping = /배송|택배|퀵서비스/.test(text) && !/(?:배송|택배|퀵서비스)\s*(?:말고|대신|없이|제외)/.test(text);
  const quote = /견적/.test(text), price = /가격|비용|요금|얼마/.test(text);
  const product = /^(.{1,40}?)(?:은|는|의)?\s*(?:가격|비용|요금|얼마)/.exec(request)?.[1].trim();
  if (product && !booking && !shipping && !stock && !discount && !quote && !/여러|추가|계약/.test(request)) {
    const amount = rates(pricing).get(product.replace(/\s/g, '').toLowerCase());
    if (amount) return product + ' 가격은 ' + amount.toLocaleString('ko-KR') + '원입니다.';
  }
  if (/추가|변경/.test(text) && !discount && !stock && !shipping) {
    if (/도면/.test(text) && /제작|가공|생산/.test(text)) {
      return (hasDrawingReference(text) ? '' : '기준으로 삼을 도면의 번호나 버전을 알려 주실 수 있을까요? ') +
        '기존 합의 범위와 제작 가능 여부를 확인한 뒤 별도 견적이 필요한지 안내드릴게요.';
    }
    return '요청하신 변경 사항을 확인했습니다. 기존 작업에 포함된 범위와 추가 비용이 있는지 먼저 안내드릴게요.';
  }
  const {hasDay,hasTime,hasCount,size,budget} = inquirySignals(request);
  const needs = [], checks = [];
  if (quote) checks.push('견적');
  else if (price) checks.push('가격');
  if (stock) checks.push('재고');
  if (shipping) checks.push('배송이 가능한지와 배송비');
  const flowers = !shipping && /꽃다발|꽃바구니/.test(text) && /할인|예약|찾아|픽업|수령/.test(text);
  if (flowers) {
    if (!budget) needs.push('예산');
    if (!hasDay) needs.push('수령 날짜');
    if (!hasTime) needs.push('수령 시간');
    checks.push('꽃 입고 일정', '제작 시간', '예약 가능 여부');
  } else if (booking) {
    if (!hasDay && !hasTime) needs.push('날짜와 시간');
    else if (!hasDay) needs.push('날짜');
    else if (!hasTime) needs.push('시간');
    checks.push('예약 가능 여부');
  }
  if (!flowers && (quote || (price && /시제품|제작|인쇄/.test(text)))) {
    if (!hasCount) needs.push('필요한 수량');
    if (!size && /상자|포장|박스|완충재/.test(request)) needs.push('상자 규격');
    else if (!size && /시제품|제작|인쇄/.test(request)) needs.push('제품 규격');
    if (!booking && !hasDay && !/(?:이번|다음|다다음)\s*(?:주|달)|주말|월말|월초/.test(request)) needs.push('희망 일정');
  }
  if (discount) checks.push('할인 적용 여부');
  if (!checks.length) return '문의해 주셔서 감사합니다. 자세한 내용을 확인해 안내드리겠습니다.';
  const ask = needs.length ? needs.join(', ') + (/날짜$/.test(needs.at(-1)) ? '를' : '을') + ' 알려 주실 수 있을까요? ' : '';
  return ask + checks.join(', ') + (/가격$|견적$/.test(checks.at(-1)) ? '을' : '를') + ' 확인해 안내드릴게요.';
}
// 마지막 수신의 의도와 연락 시기를 따로 판단한다. 확인이 필요한 대화에는 문안을 붙이지 않는다.
function inquiryIntent(text) {
  const returning = /다시\s*(?:예약|주문|진행)|재예약|재주문/.test(text);
  const terms = /(?:취소|환불).{0,16}(?:조건|규정|정책|기준|수수료|위약금|약관)/.test(text);
  const asking = questionForm.test(text);
  if (cancelled.test(text)) return 'cancel';
  if (returning) return 'returning';
  if (terms) return 'question';
  if (/취소|환불/.test(text)) return asking ? 'refundQuestion' : 'unclear';
  if (!asking && /필요\s*없|다음에\s*할게|진행.{0,6}(?:않|안\s*할)/.test(text)) return 'unclear';
  if (asking || /가능|주세요|부탁/.test(text)) return 'question';
  if (/^(?:네|예|넵|알겠|감사|고맙|확인했|확인하겠|검토하겠|연락드릴)/.test(text)) return 'ack';
  return 'other';
}

function contactAction({ intent, refused, cancelledCase, closed, pending, due, scheduled, answered, days, reminded }) {
  if (refused || intent === 'cancel') return 'none';
  if (pending && intent === 'returning') return 'reply';
  if (cancelledCase) return 'none';
  if (intent === 'unclear') return pending || due ? 'check' : 'none';
  if (pending && (intent === 'question' || intent === 'refundQuestion')) return 'reply';
  if (due) return intent === 'refundQuestion' ? 'check' : 'scheduled';
  if (closed || scheduled) return 'none';
  if (pending) return intent === 'ack' || answered ? 'none' : 'read';
  if (intent === 'refundQuestion' || days < 3 || reminded) return 'none';
  return 'remind';
}

// 우리가 이미 한 번 더 연락한 글. 「다시 연락」은 앞으로 연락하겠다는 말(확인한 뒤 다시 연락드리도록 하겠습니다), 연락을 부탁하는 말(다시 연락 주세요),
// 연락할 길을 알리는 말(이 번호로 다시 연락하시면 됩니다)에도 쓰므로, 지금 연락한다거나 연락했다는 말일 때만 문장마다 가린다.
// 고쳐 알리거나 빠뜨린 것을 보내는 글도 손님이 다시 볼 것이 생긴 것이지 재촉이 아니다.
// 어느 쪽인지 모르면 재촉하지 않은 것으로 본다. 한 번 더 권하는 줄은 보고 넘길 수 있지만, 말없이 빠진 줄은 아무도 모른다
const checking = /재차\s*문의|검토해\s*보셨|견적을\s*확인하셨을까요|앞서\s*보내\s*드린\s*안내에서\s*궁금한\s*점/;
const again = /(?:다시\s*(?:한\s*번\s*(?:더\s*)?)?|한\s*번\s*더\s*)연락(?:을|도)?\s*(?:드(?:립|렸|린|리는\s*(?:점|이유|건)|리니|리게|리오|리네)|드려(?!도)|합니다|해요|해\s*봅|했|하였|하게\s*되|남[깁겨겼])/;
const later = /(?:[가-힣](?:보고|하고|해서|하여|되면|지면|나면|오면)|뒤|후|대로|다음(?:\s*주)?|내일|모레|이따가?|곧|금방)(?:에|엔)?\s*(?:바로\s*|꼭\s*)?다시\s*(?:한\s*번\s*)?연락/;
const mending = /잘못\s*(?:적|쓰|썼|보내|안내|말씀|계산|기재)|빠뜨|빠트|누락|정정|바로잡|바꿔|바꾼|(?:수정|변경)(?:해서|하여|한|했|된)/;
const nudging = text => checking.test(text) || /^궁금하신\s*부분이\s*있으실까요[?？.!~\s]*$/.test(text) ||
  !mending.test(text) && text.split(/(?<=[.!?？])/).some(s => again.test(s) && !later.test(s));
// 쓴 사람이 확인하거나 생각해 보고 더 알려 주기로 한 말인가. 부탁하거나 답을 기다린다는 말은 그 반대다
const tells = /확인|검토|생각|고민|상의|의논|논의|비교|결정|정해|정하|준비|정리|계산|알아|연락|안내|말씀|회신|알려|답(?:변|을|\s*드|할|하|해)/;
const owing = text => text.split(/(?<=[.!?？])/).some(s => tells.test(s) && /겠|[볼할릴갈둘][게께]|봐야/.test(s) && !/시면|주세요|부탁|바랍|기다리/.test(s));
// 이 글을 쓰고 나면 손님의 답을 기다리는가. 손님의 글이면 인사만 했거나, 물은 것 없이 생각해 보겠다고만 한 것이다
const awaits = r => r.ours ? !owing(r.text) : courtesy.test(r.text) || owing(r.text) && !questionForm.test(r.text) && !/주세요|부탁/.test(r.text);
// 이미 한 번 더 연락한 마지막 날. 없으면 빈 글이다. 견적 줄(solio-ops-sources.cjs)과 문의 줄이 이 함수 하나로 가린다.
// rows는 오간 글을 차례로 담은 것이고(ours는 우리가 쓴 글, opens는 새 견적을 적어 보낸 글), sent는 견적을 보낸 날이다.
// 재촉은 손님의 답을 기다리다가 뒤의 날에 또 쓴 글이다. 그날 덧붙인 글, 손님이 물은 것에 답한 글, 확인해서 알려 드리겠다고 한 뒤에 알린 글은
// 「다시 연락드립니다」로 시작해도 재촉이 아니다. 보낸 것을 확인했는지 묻는 글은 견적을 카톡으로 보냈을 수도 있어 처음 쓴 글이어도 센다
function nudgedOn(rows, sent = '') {
  // 손님의 마지막 말부터 본다. 손님의 글이 없으면 우리가 처음 쓴 글부터다
  const at = rows.findLastIndex(r => !r.ours), talk = rows.slice(Math.max(at, 0)).map(r => ({ ...r, text: fresh(r.text) })), first = talk.find(r => r.ours);
  return talk.findLast((r, i) => r.ours && !r.opens && r.day > sent && nudging(r.text) &&
    (checking.test(r.text) ? !!sent || r === first || r.day > first.day : i > 0 && r.day > talk[i - 1].day && awaits(talk[i - 1])))?.day || '';
}
// 인사로만 된 글. 정해진 주문의 대화에 이것만 왔으면 할 일이 아니다
const courtesy = /^(?:(?:네|넵|넹|예)[\s,.!~]*)?(?:(?:정말|너무|대단히|항상|늘)\s*)?(?:감사(?:합니다|드립니다|드려요|해요)|고맙습니다|고마워요|알겠습니다|확인했습니다|수고하세요|좋은\s*하루\s*(?:되세요|보내세요)|[\s,.!~^ㅎㅋ]|잘\s*(?:받았습니다|받았어요|부탁드립니다))+$/;
// 더 재촉하지 않을 대화. 견적을 메일로 보낸 대화면 그 주문(solio-daily-ledger.cjs)도 이 표시를 따른다
// refused는 그 가운데 손님이 연락을 마다한 대화다. 같은 견적을 다른 대화에도 보냈으면 거기서도 재촉하지 않는다.
// chased는 이미 한 번 더 연락한 대화와 그날, handled는 처리했다고 적은 대화와 그때의 마지막 글이 오간 날이다.
// 문의 줄이 서지 않는 대화로 보낸 견적도 이 둘은 따른다
const quietly = (ctx, ref, why, day) => {
  (ctx.hush ??= new Set()).add(ref);
  if (why === 'refused') (ctx.refused ??= new Set()).add(ref);
  else if (why) (ctx[why] ??= new Map()).set(ref, day);
};
const quotesIn = text => text.match(/synk\.im\/shift\/solio\/confirm\/#[\w-]+/g) || [];

function lead(g, ctx) {
  const { latest, approved, error } = quotes(g, ctx.today);
  if (error) return { error };
  const follow = g.후속?.[0];
  if (!g.문의?.length) return { error: '사업자료.xlsx의 문의 시트에 이 건의 대화를 적어 주세요.' };
  const name = g.문의[0].고객;
  if (!short(name) || g.문의.some(r => r.고객 !== name || !r.내용 || !date(r.날짜) ||
      r.날짜 > ctx.today || !['수신', '발신'].includes(r.방향) || !['예', '아니오', ''].includes(r.동의 || '')) ||
      (follow && (follow.고객 !== name || !['진행', '완료', '취소'].includes(follow.상태) ||
        [follow.약속일, follow.재주문일].some(d => d && !date(d)))) ||
      (latest && latest.고객 !== name)) return { error: '문의와 후속 자료의 고객, 날짜, 방향, 상태와 동의를 확인하세요.' };

  const hush = (why, day) => quietly(ctx, g.ref, why, day);
  if (g.문의.some(r => r.동의 === '아니오')) return hush('refused');
  const seen = new Set();
  const messages = g.문의.map(r => ({ ...r, 내용: fresh(r.내용) })).filter(r => {
    const key = hash(r.날짜, r.방향, r.내용);
    if (!r.내용 || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.날짜.localeCompare(b.날짜));
  const last = messages.at(-1);
  const inbound = messages.filter(r => r.방향 === '수신');
  const question = inbound.at(-1);
  const refused = inbound.some(r => declines(r.내용));
  if (!question) return { error: '고객이 문의한 내용을 연결해야 합니다.' };
  const recent = inbound.length<=10 && Date.parse(question.날짜)-Date.parse(inbound[0].날짜)<=7*86400000;
  const cake = recent && cakeShop(ctx.canon) && g.문의.every(r=>ctx.mailProof?.has(r.문의번호))
    ? caseNote(inbound.map(r=>r.내용)) : null;
  const originalIntent = inquiryIntent(question.내용);
  const closed = follow?.상태 === '완료' || (approved && latest === approved);
  // 손님의 마지막 말이 취소나 환불 이야기였어도, 그 뒤에 견적을 새로 보냈으면 이제 그 견적의 답을 기다리는 대화다
  const offered = messages.slice(messages.indexOf(question) + 1).some(r => quotesIn(r.내용).length);
  const intent = offered ? 'other'
    : cake && !closed && originalIntent==='other' && /주문|예약|픽업|수령/.test(question.내용) ? 'question' : originalIntent;
  const reorder = follow?.재주문일;
  const promise = follow?.약속일;
  const key = 'sales_lead_' + hash(g.ref, name), saved = ctx.state?.[key];
  // 「처리했어요」는 누를 때까지 오간 말과 그때 서 있던 약속에 걸린다
  const markOf = (list, due, form = 'v3') => {
    const asked = list.findLast(r => r.방향 === '수신'), end = list.at(-1);
    return hash(form, asked?.날짜, asked?.내용, end.방향, end.날짜, end.내용, due);
  };
  // 0.6.31까지의 표시(v2와 그 앞 것)에는 마지막 글이 온 날까지의 약속이 들어 있지 않다. 그 글보다 앞선 날의 약속은 그때 함께 처리한 것으로 본다.
  // 같은 날의 약속은 처리하기 전에 적은 것인지 뒤에 적은 것인지 그 표시로는 알 수 없어, 말없이 빠지지 않게 다시 세운다
  const handledAt = (list, due) => {
    const end = list.at(-1), held = due?.[0] < end.날짜 ? undefined : due;
    return [markOf(list, due), markOf(list, held, 'v2'), hash(end.문의번호, end.날짜, end.내용, held)].includes(saved);
  };
  // 약속은 그날이나 그 뒤에 우리가 보낸 글, 또는 「처리했어요」로 지켜진다. 손님이 먼저 쓴 글만으로는 지킨 것으로 보지 않는다
  const wrote = messages.findLast(r => r.방향 === '발신')?.날짜 || '';
  const [next] = [[promise, '약속한 연락일'], [reorder, '재주문 예정일']]
    .filter(([d, why]) => d && d <= ctx.today && d > wrote && (!closed || why === '재주문 예정일'))
    .sort(([a], [b]) => b.localeCompare(a));
  const due = next && !messages.some((r, i) => i && handledAt(messages.slice(0, i), next)) ? next : undefined;
  // 따로 약속한 연락은 견적에 온 답과 다른 일이다. 주문이 이 대화를 맡아도 이 줄은 남긴다(solio-studio-service.cjs의 brief)
  g.promised = !!due;
  const pending = last.방향 === '수신';
  const days = (Date.parse(ctx.today) - Date.parse(last.날짜)) / 86400000;
  // 접수 안내와 견적을 나눠 보낼 수 있다. 발신 횟수가 아닌 실제 후속 문구로 중복을 막는다. 재촉한 뒤에 다른 글을 더 보냈어도 재촉한 것이다.
  // 새 견적을 적어 보냈으면 거기서부터 다시 센다. 그 글은 「다시 연락드립니다」로 시작했어도 재촉이 아니고, 앞 견적을 재촉한 것이 새 견적까지 재촉한 것은 아니다
  const links = new Set(), talk = messages.map(r => {
    const ours = r.방향 === '발신', news = ours ? quotesIn(r.내용).filter(link => !links.has(link)) : [];
    news.forEach(link => links.add(link));
    return { ours, day: r.날짜, text: r.내용, opens: news.length > 0 };
  });
  const nudged = nudgedOn(talk, talk.findLast(r => r.opens)?.day), reminded = !!nudged;
  const fromMail = g.문의.every(r => ctx.mailProof?.has(r.문의번호));
  const consentKey = fromMail ? 'sales_permission_' + hash(g.ref, name) : '';
  const consentMark = fromMail ? hash(ctx.today, g.문의.map(r => ctx.mailProof.get(r.문의번호)), follow, due) : '';
  const consented = fromMail && ctx.state?.[consentKey] === consentMark;
  const agreed = consented || messages.some(r => r.동의 === '예');
  if (refused || reminded || !agreed) hush(refused ? 'refused' : reminded ? 'chased' : '', nudged);
  const action = contactAction({
    intent, pending, days, refused, closed, due, scheduled:promise || reorder,
    cancelledCase:latest?.상태 === '취소' || follow?.상태 === '취소',
    answered:messages.some(r => r.방향 === '발신'), reminded
  });
  // 견적을 보낸 대화에 손님 글이 마지막으로 남아 있으면, 승낙이든 취소든 앱이 뜻을 정하지 않고 줄 하나를 세운다.
  // 그 글을 주문이 이미 보여 주고 있을 때만 접는다(solio-studio-service.cjs의 takes)
  const loose = action === 'none' && pending && ctx.offers?.get(g.ref)?.length > 0;
  if (action === 'none' && !loose) return;
  if (handledAt(messages, due)) return pending ? undefined : hush('handled', last.날짜);
  const mark = markOf(messages, due), handled = { id:'handled', label:'이 연락은 처리했어요', key, value:mark };
  if (loose) {
    const heard = messages.slice(messages.findLastIndex(r => r.방향 === '발신') + 1).map(r => r.내용);
    const said = heard.at(-1).replace(/https?:\/\/\S+|\S+@\S+|\d[\d -]{6,}\d/g, '').trim();
    return { loose:heard.every(text => courtesy.test(text)) ? 'ack' : 'said', title:name + '님이 보낸 글 확인하기',
      detail:'견적을 보낸 대화에 ' + last.날짜 + ' 글이 왔습니다. 원문을 읽고 주문에 적을 것이 있는지 확인하세요.' +
        (said ? '\n온 글  ' + said.slice(0, 60) + (said.length > 60 ? '…' : '') : ''), choices:[handled] };
  }
  const appointment = due ? due[1] + ' ' + due[0] : '';
  if (action === 'check') return {
    title:name + '님 문의 확인 필요',
    detail:[appointment, question.날짜 + ' 문의에서 취소나 변경을 원하시는지 원문을 확인하세요.'].filter(Boolean).join('\n'),
    choices:[handled]
  };
  const direct = action === 'reply' || action === 'read';
  if (direct && cake) {
    const {summary,draft} = describe(shopNote(cake,inbound.map(r=>r.내용).join('\n'),ctx));
    const title = name + '님 케이크 문의';
    if (!draft || action!=='reply' || closed) return {title,detail:summary,choices:[handled]};
    return {title,detail:summary,draft,outputs:[{name:'연락문.txt',bytes:draft},{name:'주문 정리.txt',bytes:summary}],
      label:'주문과 답장 저장',choices:[handled]};
  }
  const mailOnly = !direct && fromMail;
  if (!agreed && action !== 'reply') {
    if (mailOnly) return {
      remind: action === 'remind' && 'ask',
      title: name + '님 재연락 동의 확인',
      detail: [appointment, last.날짜 + ' 메일입니다. 이 건에 대해 고객이 다시 연락받는 데 동의했는지 원문을 확인하세요. 확인은 오늘 이 대화에만 적용됩니다.'].filter(Boolean).join('\n'),
      choices: [{ id: 'consent', label: '재연락 동의를 직접 확인했어요', key: consentKey, value: consentMark },
        { id: 'skip', label: '이 건은 다시 연락하지 않기', key, value: mark }]
    };
    if (direct) return { title: name + '님 문의에 답변이 필요합니다',
      detail: last.날짜 + '에 받은 문의를 직접 확인하세요. 재연락 동의가 없어 별도 연락문은 만들지 않았습니다.', choices:[handled] };
    return { noConsent: true };
  }
  const reason = direct ? ['마지막 문의에 답한 기록이 없습니다.', appointment].filter(Boolean).join(' ') : appointment ||
    (latest?.상태 === '제안' || /견적/.test(last.내용) ? '견적 안내' : '마지막 답변') + ' 후 ' + days + '일 동안 회신이 없습니다.';
  const subject = subjectOf(question.내용);
  const detail = [reason, last.날짜 + ' ' + last.방향 + ' 기록을 확인했습니다.',
    latest && '관련 견적 ' + latest.판 + '판 (' + latest.상태 + ') ' + compact(latest.합의내용 || '').slice(0, 100),
    follow?.안내자료 && '함께 확인할 자료  ' + follow.안내자료].filter(Boolean).join('\n');
  const known = direct && !/재고/.test(question.내용) && replyFor(question.내용, ctx.facts);
  const body = direct ? directReply(question.내용, ctx.canon?.pricing, known) :
    due?.[1] === '재주문 예정일' ? '다시 주문하실 시기가 되었는데 이번에도 같은 내용으로 준비해 드릴까요?' :
    due ? '약속드린 대로 진행에 필요한 내용을 함께 확인해 볼까요?' :
    '앞서 보내 드린 안내에서 궁금한 점이나 조정이 필요한 부분이 있으실까요?';
  const draft = name + '님, 안녕하세요. ' + (ctx.canon?.brandName ? ctx.canon.brandName + '입니다. ' : '') +
    (known ? '문의해 주신 내용에 답변드립니다.' : direct ? subject + ' 관련 답변입니다.' : subject + ' 건으로 연락드립니다.') +
    '\n' + body + (!direct && follow?.안내자료 ? '\n참고 자료  ' + follow.안내자료 : '');
  // remind는 답을 재촉하는 줄(ask면 재촉해도 되는지 묻는 줄), answer는 손님이 물은 것에 답하는 글이다. 견적을 보낸 대화면 그 주문이 이 둘을 맡는다
  return { remind: action === 'remind', answer: direct && questionForm.test(question.내용) ? draft : '',
    title: direct ? name + '님 문의에 답변이 필요합니다' : name + '님에게 다시 연락하기', detail, draft,
    outputs: [{ name: '연락문.txt', bytes: draft }], label: '연락문 저장',
    choices: [handled,
      ...(mailOnly && consented ? [{ id: 'undoConsent', label: '재연락 동의 확인 취소', key: consentKey, value: null }] : [])] };
}

function build(ctx) {
  const cards = [];
  const conversations = new Map();
  function section(kind, field, keys, primary, run) {
    const id = 'sales-' + kind;
    const tables = ctx.tables;
    const warning = (title, detail) => cards.push({ kind, id, title, detail, blocked: true });
    if (!tables[primary]) return warning(primary + ' 자료를 연결하세요', '사업자료.xlsx의 ' + primary + ' 시트에 자료를 채워 주세요.');
    const { result, error } = groups(tables, field, keys);
    // 표를 읽지 못하면 어느 대화에도 문의 줄이 서지 않는다
    if (error && kind === 'lead') ctx.loneAll = true;
    if (error) return warning(primary + ' 번호를 확인하세요', error);
    const start = cards.length;
    let noConsent = 0;
    for (const g of result.values()) {
      if (kind === 'lead' && !g.문의 && !g.후속) continue;
      if (kind === 'lead' && g.문의) conversations.set(g.ref, g);
      // 견적 비서가 맡은 대화라 카드는 만들지 않는다. 더 재촉하지 않을 대화인지는 그래도 본다(hush)
      const muted = kind === 'lead' && ctx.muted?.has(g.ref);
      if (kind === 'balance') g.conversation = conversations.get(g.ref);
      const item = g.error ? g : run(g, ctx, helpers, quotes);
      // 자료가 어긋나 판단하지 못한 대화에도 문의 줄이 서지 않는다. 다시 연락해도 되는지 물을 자리가 없다
      if (kind === 'lead' && item?.error) (ctx.lone ??= new Set()).add(g.ref);
      if (!item || muted) continue;
      if (item.noConsent) { noConsent++; continue; }
      const card = item.error ? { title: primary + ' 확인 필요', detail: item.error, blocked: true } : item;
      const received=kind==='lead'&&g.문의?.filter(r=>r.방향==='수신').map(r=>r.날짜).sort().at(-1);
      cards.push({ kind, id: id + '-' + hash(g.ref), ref:g.ref, received, promised:g.promised, ...card, detail: field + ' ' + g.ref + '\n' + card.detail });
    }
    if (noConsent) warning('재연락 대상에서 제외했습니다', '재연락 동의를 확인하지 못한 ' + noConsent + '건은 연락문을 만들지 않았습니다.');
    if (cards.length === start) warning(primary + ' 확인 결과', !tables[primary].length ?
      primary + ' 시트에 아직 기록이 없습니다.' : '현재 자료에서 새로 처리할 건은 없습니다.');
  }
  section('lead', '건번호', { 문의: '문의번호', 후속: '건번호', 견적: '판' }, '문의', lead);
  section('balance', '건번호', { 견적: '판', 추가요청: '요청번호', 입금: '거래번호' }, '견적', balance);
  section('wait', '자리번호', { 취소자리: '자리번호', 대기자: '대기번호' }, '취소자리', waiting);
  return cards;
}

module.exports = { schemas, guide, build, contactAction, declines, nudgedOn };
