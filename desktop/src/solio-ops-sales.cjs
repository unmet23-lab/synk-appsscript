'use strict';

const { createHash } = require('node:crypto');
const { balance } = require('./solio-ops-sales-balance.cjs');
const { replyFor } = require('./solio-ops-shop-faq.cjs');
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
function directReply(text, pricing) {
  const request = text.replace(/^안녕하세요[\s,.!~]*/, '');
  if (/취소|위약금|환불/.test(text) && !/다시\s*예약|재예약/.test(text)) return '예약 내역을 확인한 뒤 적용되는 취소 및 환불 조건을 알려 드릴게요.';
  const product = /^(.{1,40}?)(?:은|는|의)?\s*(?:가격|비용|요금|얼마)/.exec(request)?.[1].trim();
  if (product && !/할인|여러|추가|견적|계약/.test(request)) {
    const amount = rates(pricing).get(product.replace(/\s/g, '').toLowerCase());
    if (amount) return product + ' 가격은 ' + amount.toLocaleString('ko-KR') + '원입니다.';
  }
  if (/추가|변경/.test(text)) return '요청하신 변경 사항을 확인했습니다. 기존 작업에 포함된 범위와 추가 비용이 있는지 먼저 안내드릴게요.';
  if (/가격|비용|얼마|견적/.test(text)) return '필요한 수량과 원하시는 일정을 알려 주시면 그에 맞춰 견적을 보내 드릴게요.';
  if (/예약|방문/.test(text)) return '원하시는 날짜와 시간을 알려 주시면 예약할 수 있는지 확인해 드릴게요.';
  return '문의해 주셔서 감사합니다. 자세한 내용을 확인해 안내드리겠습니다.';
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

  if (g.문의.some(r => r.동의 === '아니오')) return;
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
  const refused = inbound.some(r => optOut.test(r.내용));
  if (!question) return { error: '고객이 문의한 내용을 연결해야 합니다.' };
  const intent = inquiryIntent(question.내용);
  const reorder = follow?.재주문일;
  const promise = follow?.약속일;
  const closed = follow?.상태 === '완료' || (approved && latest === approved);
  const due = [[promise, '약속한 연락일'], [reorder, '재주문 예정일']]
    .filter(([d, why]) => d && d <= ctx.today && d > last.날짜 && (!closed || why === '재주문 예정일'))
    .sort(([a], [b]) => b.localeCompare(a))[0];
  const pending = last.방향 === '수신';
  const days = (Date.parse(ctx.today) - Date.parse(last.날짜)) / 86400000;
  const action = contactAction({
    intent, pending, days, refused, closed, due, scheduled:promise || reorder,
    cancelledCase:latest?.상태 === '취소' || follow?.상태 === '취소',
    answered:messages.some(r => r.방향 === '발신'),
    // 접수 안내와 견적을 나눠 보낼 수 있다. 발신 횟수가 아닌 실제 후속 문구로 중복을 막는다.
    reminded:/다시\s*연락|재차\s*문의|검토해\s*보셨|앞서\s*보내\s*드린\s*안내에서\s*궁금한\s*점|^궁금하신\s*부분이\s*있으실까요[?？.!~\s]*$/.test(last.내용)
  });
  if (action === 'none') return;
  const key = 'sales_lead_' + hash(g.ref, name);
  const mark = hash('v2', question.날짜, question.내용, last.방향, last.날짜, last.내용, due);
  const saved = ctx.state?.[key];
  if (saved === mark || saved === hash(last.문의번호, last.날짜, last.내용, due)) return;
  const handled = { id:'handled', label:'이 연락은 처리했어요', key, value:mark };
  const appointment = due ? due[1] + ' ' + due[0] : '';
  if (action === 'check') return {
    title:name + '님 문의 확인 필요',
    detail:[appointment, question.날짜 + ' 문의에서 취소나 변경을 원하시는지 원문을 확인하세요.'].filter(Boolean).join('\n'),
    choices:[handled]
  };
  const direct = action === 'reply' || action === 'read';
  const mailOnly = !direct && g.문의.every(r => ctx.mailProof?.has(r.문의번호));
  const consentKey = mailOnly ? 'sales_permission_' + hash(g.ref, name) : '';
  const consentMark = mailOnly ? hash(ctx.today, g.문의.map(r => ctx.mailProof.get(r.문의번호)), follow, due) : '';
  const confirmed = mailOnly && ctx.state?.[consentKey] === consentMark;
  if (!confirmed && !messages.some(r => r.동의 === '예') && action !== 'reply') {
    if (mailOnly) return {
      title: name + '님 재연락 동의 확인',
      detail: last.날짜 + ' 메일입니다. 이 건에 대해 고객이 다시 연락받는 데 동의했는지 원문을 확인하세요. 확인은 오늘 이 대화에만 적용됩니다.',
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
  const known = direct && replyFor(question.내용, ctx.facts);
  const body = direct ? known || directReply(question.내용, ctx.canon?.pricing) :
    due?.[1] === '재주문 예정일' ? '다시 주문하실 시기가 되었는데 이번에도 같은 내용으로 준비해 드릴까요?' :
    due ? '약속드린 대로 진행에 필요한 내용을 함께 확인해 볼까요?' :
    '앞서 보내 드린 안내에서 궁금한 점이나 조정이 필요한 부분이 있으실까요?';
  const draft = name + '님, 안녕하세요. ' + (ctx.canon?.brandName ? ctx.canon.brandName + '입니다. ' : '') +
    (known ? '문의해 주신 내용에 답변드립니다.' : direct ? subject + ' 관련 답변입니다.' : subject + ' 건으로 연락드립니다.') +
    '\n' + body + (!direct && follow?.안내자료 ? '\n참고 자료  ' + follow.안내자료 : '');
  return { title: direct ? name + '님 문의에 답변이 필요합니다' : name + '님에게 다시 연락하기', detail, draft,
    outputs: [{ name: '연락문.txt', bytes: draft }], label: '연락문 저장',
    choices: [handled,
      ...(confirmed ? [{ id: 'undoConsent', label: '재연락 동의 확인 취소', key: consentKey, value: null }] : [])] };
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
    if (error) return warning(primary + ' 번호를 확인하세요', error);
    const start = cards.length;
    let noConsent = 0;
    for (const g of result.values()) {
      if (kind === 'lead' && !g.문의 && !g.후속) continue;
      if (kind === 'lead' && g.문의) conversations.set(g.ref, g);
      if (kind === 'balance') g.conversation = conversations.get(g.ref);
      const item = g.error ? g : run(g, ctx, helpers, quotes);
      if (!item) continue;
      if (item.noConsent) { noConsent++; continue; }
      const card = item.error ? { title: primary + ' 확인 필요', detail: item.error, blocked: true } : item;
      cards.push({ kind, id: id + '-' + hash(g.ref), ...card, detail: field + ' ' + g.ref + '\n' + card.detail });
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

module.exports = { schemas, guide, build, contactAction };
