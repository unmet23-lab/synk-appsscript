'use strict';

const { moneyTokens } = require('./office-page-money.cjs');
const keyOf = s => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

// 사업계획서의 '품목: 금액'과 '품목 금액'만 사용한다. 조건부 가격이나 범위는 추정하지 않는다.
function rates(pricing) {
  const out = new Map();
  for (const raw of (pricing || '').split(/[\n;]|(?<=원)\s*,/)) {
    const line = raw.normalize('NFKC').trim().replace(/^[-*]\s+/, '');
    const tokens = moneyTokens(line);
    const name = line.split(':')[0];
    const label = keyOf(name !== line ? name : line.slice(0, tokens[0]?.start));
    if (!label || /^(공통|기본)?(가격|단가|요금|견적)$/.test(label)) continue;
    const token = tokens[0];
    const price = tokens.length === 1 && token.end === line.length && token.value > 0 &&
      keyOf(line.slice(0, token.start).replace(/:\s*$/, '')) === label ? token.value : null;
    out.set(label, out.has(label) && out.get(label) !== price ? null : price);
  }
  return out;
}

function requests(body) {
  const items = [];
  for (const text of body.split(/[。.!?？\n]/)) {
    if (!/추가|도\s*같이|더\s*해/.test(text) || !/주세요|부탁|가능|요청|해줘|되나요|될까요/.test(text)) continue;
    const phrase = text.trim().replace(/^(?:안녕하세요|그리고|혹시|추가로|또한|아울러)[,\s]+/, '')
      .replace(/(?:\s+추가|같이|더\s*해|부탁|가능|해\s*주세요|해줘).*$/, '').trim();
    for (const part of phrase.split(/(?:과|와|하고)\s+|\s+(?:및|그리고)\s+|[,·+]/)) {
      const item = part.trim().replace(/(?:을|를|도)$/, '').trim();
      if (item) items.push(item);
    }
  }
  return items;
}

// 단가 확인은 변경 제안에만 쓰인다. 계약 금액으로 바꾸는 유일한 경로는 추가요청표의 별도 고객동의다.
function suggestions(g, approved, ctx, { date, hash, fresh }, money) {
  const result = { notes: [], choices: [], offered: [], amount: 0 };
  const conversation = g.conversation;
  if (!conversation || conversation.error) return result;
  const inbound = conversation.문의.filter(r => r.방향 === '수신' && date(r.날짜) &&
    r.날짜 >= approved.날짜 && r.날짜 <= ctx.today && r.고객 === approved.고객);
  if (!inbound.length) return result;
  const found = new Map();
  const manual = (g.추가요청 || []).filter(r => r.판 === approved.판).map(r => keyOf(r.내용));
  for (const row of inbound.sort((a, b) => a.날짜.localeCompare(b.날짜))) {
    const body = fresh(row.내용);
    if (/취소|제외|빼\s*주|하지\s*(?:마|말)|필요\s*없|보류|그만/.test(body)) {
      found.clear();
      continue;
    }
    for (const item of requests(body)) {
      const id = keyOf(item);
      if (id.length < 2 || item.length > 60 || /[<>@]|https?:/.test(item)) continue;
      if (manual.some(s => s.includes(id) || id.includes(s))) continue;
      found.set(id, { day: row.날짜, item });
    }
  }
  if (!found.size) return result;
  const catalog = rates(ctx.canon?.pricing);
  const scope = keyOf(approved.합의내용);
  const stamp = hash(g.견적, g.추가요청, conversation.문의, ctx.canon?.pricing);
  for (const [id, { item, day }] of found) {
    const source = day + ' 고객 요청 ‘' + item + '’';
    if (scope.includes(id) || id.includes(scope)) {
      result.notes.push(source + '은 기존 합의와 겹쳐 제외했습니다.');
      continue;
    }
    const price = approved.통화 === 'KRW' && catalog.get(id);
    if (!price || /[0-9]\s*(?:개|건|장|회|편)|여러/.test(item)) {
      result.notes.push(source + '의 수량과 단가를 사업자료.xlsx의 추가요청 시트에서 확인하세요.');
      continue;
    }
    const key = 'sales_price_' + hash(g.ref, id);
    const confirmed = ctx.state?.[key] === stamp;
    const line = item + ' 1건 ' + money.show(price);
    result.notes.push(source + '의 사업계획서 단가가 1건 ' + money.show(price) + '입니다.');
    result.choices.push({ id: 'price_' + hash(id), label: confirmed ? item + ' 제안에서 빼기' : line + ' 제안에 넣기',
      key, value: confirmed ? null : stamp });
    if (confirmed) {
      result.offered.push(line);
      result.amount += price;
    }
  }
  return result;
}

module.exports = { suggestions, rates };
