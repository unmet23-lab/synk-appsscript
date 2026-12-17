'use strict';

const { createHash } = require('node:crypto');
const { collect, links, address, date, fields, won } = require('./solio-ops-shop-source.cjs');
const { imagePrices } = require('./solio-ops-shop-ocr.cjs');
const { faq } = require('./solio-ops-shop-faq.cjs');

const schemas = {
  가게정보: ['출처', '항목', '내용', '확인일'],
  예약가능: ['날짜', '시작', '종료', '예약창'],
};
const guide = {
  가게정보: [
    '직접 확인한 고객 공개용 내용은 출처를 “기준”으로, 고객에게 보이는 내용은 네이버 지도, 인스타 프로필, 상세페이지 이미지 등 위치별로 적습니다.',
    '출처와 항목별로 한 줄만 적습니다. 예) 기준,영업시간,10:00~18:00,2026-12-14',
    '항목은 ' + fields.join(', ') + '입니다. 가격은 원 단위 정수입니다. 상품이 여럿이면 가격/상품명으로 구분합니다.',
    '예약링크와 문의링크에는 누구나 열 수 있는 공개 주소만 적으세요. 휴대폰 방식으로 주소에 접속해 확인하며 예약하거나 문의를 보내지 않습니다.',
    '필요하면 출처별로 관리주소 항목에 직접 사용하는 공개 HTTPS 경로를 한 개 적으세요. ?나 # 뒤의 값은 빼세요. 이 주소는 내부 점검표에만 표시하고 접속하지 않습니다.',
    '가게 폴더에 공개 안내 사본을 넣어도 됩니다. UTF-8 TXT, MD, HTML에서 “영업시간: 10:00~18:00”처럼 이름이 있는 항목을 읽습니다. 문서는 최대 512KB씩 총 4MB까지 읽습니다.',
    '윈도우에서 한국어 인식이 가능하면 PNG, JPG의 가격 후보도 살핍니다. 최대 8장, 합계 12MB입니다.',
    '문의와 받은 메일을 합쳐 오늘까지 30일 동안 두 번 이상 나온 질문을 묶습니다. 답변에는 기준과 사업계획서의 명확한 항목만 씁니다.',
  ].join('\n'),
  예약가능: '실제로 예약을 받을 수 있는 시간대만 한 줄씩 적고 손님에게 보이는 예약창 상태를 공개, 미개방, 마감, 미확인 중에서 고르세요. 예) 2027-01-05,10:00,11:00,미개방. 오늘부터 다음 달 말까지 점검합니다.',
};

// 엑셀이 09:30을 9:30으로 저장해도 정렬과 시간대 대조는 HH:MM으로 한다.
const clock = s => /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(s) ? s.padStart(5, '0') : '';
const normalizeWindow = r => ({ ...r, 시작: clock(r.시작), 종료: clock(r.종료) });
const validWindow = r => date(r.날짜) && r.시작 && r.종료 && r.시작 < r.종료;
function reservation({ tables, today, nowHHmm, state }, notes, checks) {
  const slots = tables.예약가능;
  if (!slots?.length) {
    notes.push('예약 공백은 미확인입니다. 사업자료.xlsx의 예약가능 시트에 예약을 받을 시간과 손님에게 보이는 상태를 적어 주세요.');
    return;
  }
  const next = new Date(today.slice(0, 7) + '-01');
  next.setUTCMonth(next.getUTCMonth() + 1);
  const month = next.toISOString().slice(0, 7);
  const held = new Set((tables.대기자 || []).filter(r => ['연락', '입금대기', '입금완료', '확정'].includes(r.상태)).map(r => r.자리번호));
  const busy = Map.groupBy((tables.취소자리 || []).map(normalizeWindow).filter(r => {
    const key = 'sales_wait_' + createHash('sha256').update(JSON.stringify([r.자리번호])).digest('hex').slice(0, 24);
    return validWindow(r) && (r.상태 !== '취소' || held.has(r.자리번호) || ['closed', 'hold', 'contact'].includes(state?.[key]?.phase));
  }), r => r.날짜);
  const now = clock(nowHHmm) || '23:59';
  const future = slots.map(normalizeWindow).filter((r, i) => {
    if (!validWindow(r) || !['공개', '미개방', '마감', '미확인'].includes(r.예약창)) {
      notes.push('예약가능 시트의 ' + (i + 1) + '번째 기록의 날짜, 시각과 예약창 상태를 확인하세요.');
      return false;
    }
    return r.날짜.slice(0, 7) <= month && (r.날짜 > today || (r.날짜 === today && r.시작 > now));
  });
  let registered = 0, closed = 0, open = 0;
  for (const [day, rows] of Map.groupBy(future, r => r.날짜)) {
    rows.sort((a, b) => a.시작.localeCompare(b.시작));
    let until = '';
    for (const [i, r] of rows.entries()) {
      const overlap = until > r.시작 || rows[i + 1]?.시작 < r.종료;
      if (r.종료 > until) until = r.종료;
      const when = day + ' ' + r.시작 + '~' + r.종료;
      if (overlap || busy.get(day)?.some(b => r.시작 < b.종료 && b.시작 < r.종료)) {
        notes.push(when + '에 ' + (overlap ? '예약 가능 시간이 겹칩니다.' : '대기 연락 또는 기존 예약 기록과 충돌합니다.') + ' 먼저 예약표를 대조하세요.');
        continue;
      }
      if (day.startsWith(month)) registered++;
      if (r.예약창 === '공개') open++;
      else if (r.예약창 === '미확인') notes.push(when + ' 예약창이 열렸는지 확인하세요.');
      else {
        if (day.startsWith(month)) closed++;
        notes.push(when + '은 예약 가능한 시간인데 예약창에 ' + r.예약창 + ' 상태입니다. 예약 관리에서 해당 날짜의 공개 시간과 잔여 인원을 확인하세요.');
      }
    }
  }
  if (!registered) notes.push(month + '에 확인된 자료가 없어 다음 달 예약창을 점검하지 못했습니다.');
  else if (registered === closed) notes.push('다음 달(' + month + ')에 등록한 ' + registered + '개 시간대의 예약창이 모두 닫혀 있습니다.');
  if (open) checks.push('예약가능 시트에서 오늘부터 다음 달 말까지 공개로 확인한 시간은 ' + open + '개입니다.');
}

function route(source) {
  if (/네이버|플레이스|naver/i.test(source)) return '네이버 스마트플레이스의 업체 정보와 예약 관리';
  if (/인스타|instagram/i.test(source)) return '인스타그램 프로필 편집의 소개와 링크';
  if (/카카오/i.test(source)) return '카카오 비즈니스의 매장 관리';
  if (/상품|상세|이미지|사진/i.test(source)) return '상품 관리의 상세 설명과 이미지';
  if (/^가게\/|^https?:\/\//.test(source)) return '해당 문서와 홈페이지 편집 화면';
  return '해당 채널에서 고객에게 보이는 정보와 링크를 편집하는 화면';
}

function inspectLinks(rows, sites, checks, notes, destination) {
  const probes = new Map();
  for (const s of sites) {
    const url = address(s.url);
    if (!url || (probes.get(url)?.mobile && !s.mobile)) continue;
    probes.set(url, s);
  }
  const targets = Map.groupBy(rows.filter(r => r.url), r => r.url);
  for (const url of probes.keys()) if (!targets.has(url)) targets.set(url, []);
  for (const [url, uses] of targets) {
    const probe = probes.get(url), ok = probe?.status === 'ok';
    const locations = uses.map(r => r.where + ' ' + r.field);
    const location = locations.join(', ') || '등록한 공개 주소';
    const status = ok ? '응답을 확인했습니다.' : probe?.status === 'down' ? '열리지 않았습니다.' : '도달 여부를 확인하지 못했습니다.';
    const how = probe?.mobile ? '모바일 요청으로 ' : probe && probe.status !== 'unknown' ? '이전 점검에서 ' : '';
    (ok ? checks : notes).push(location + ' ' + url + '  ' + how + status +
      (ok || !uses.length ? '' : ' 주소를 확인하세요.\n수정 위치  ' + destination(uses[0].source)));
  }
  if (targets.size) checks.push('주소의 응답만 확인했습니다. 휴대폰에서 버튼을 직접 눌러 예약이나 문의가 되는지 확인하세요.');
  for (const key of ['예약링크', '문의링크']) if (!rows.some(r => r.field === key)) notes.push(key + ' 주소를 확인할 자료가 없습니다.');
  return probes;
}

function confirmed({ rows, invalid, notes }, probes) {
  const facts = new Map();
  for (const [field, group] of Map.groupBy(rows.filter(r => r.basis), r => r.field)) {
    if (invalid.has(field) || group.filter(r => r.basis === 'owner').length > 1 || new Set(group.map(r => r.match)).size > 1) {
      notes.push(field + ' 기준이 중복되거나 서로 다릅니다. ' + group.map(r => r.where + ' ' + r.value).join(', ') + ' 중 현재 내용을 확인하세요.');
      continue;
    }
    const row = group[0];
    if (!row.url || (probes.get(row.url)?.mobile && probes.get(row.url).status === 'ok')) facts.set(field, row);
    else notes.push(field + '의 현재 모바일 연결을 확인하지 못해 안내문에서 제외했습니다.');
  }
  return facts;
}

function compare(listed, facts, notes, checks, destination) {
  const changes = [], copies = new Map();
  for (const [key, rows] of Map.groupBy(listed, r => r.field)) {
    if (!facts.has(key) && new Set(rows.map(r => r.match)).size > 1) {
      notes.push(key + ' 표기가 출처마다 다릅니다. ' + rows.slice(0, 4).map(r => r.where + ' ' + r.value).join(', ') + ' 중 현재 내용을 확인하세요.');
    }
  }
  for (const [source, entries] of Map.groupBy(listed, r => r.source)) {
    const groups = Map.groupBy(entries, r => r.field);
    if ((groups.has('연락처') || groups.has('문의링크')) && !groups.has('주말문의')) {
      if (facts.has('주말문의')) groups.set('주말문의', []);
      else notes.push(source + '에서 주말 문의 안내를 찾지 못했습니다. 상담 가능 시간과 답변 방법을 확인하세요.');
    }
    const approved = [], before = changes.length;
    for (const [key, rows] of groups) {
      const fact = facts.get(key), old = rows[0];
      if (rows.length > 1) {
        notes.push(source + '에 ' + key + ' 항목이 여러 개입니다. 같은 상품과 조건인지 확인하세요.');
        continue;
      }
      if (!fact) {
        if (!old.url) notes.push(old.where + '의 ' + key + '에 대조할 기준이 없습니다. 사업자료.xlsx의 가게정보 시트에 확인한 내용을 적어 주세요.');
        continue;
      }
      approved.push(fact);
      if (old?.match === fact.match) {
        checks.push(old.where + '의 ' + key + ' 표기가 ' + fact.where + '의 내용과 일치합니다.');
        continue;
      }
      changes.push((old?.where || source) + '의 ' + key + '  ' + (old?.value || '자료에 없음') + ' → ' + fact.value +
        '\n확인한 자료  ' + fact.where + '\n수정 위치  ' + destination(source));
    }
    if (changes.length > before) copies.set(source, approved);
  }
  return { changes, copies };
}

function replyFacts(ctx) {
  const data = collect({tables:ctx.tables,canon:ctx.canon,today:ctx.today});
  return confirmed(data, new Map((ctx.sites || []).map(item => [address(item.url), item])));
}

async function build(ctx, recognize) {
  const data = collect(ctx), { rows, notes, images } = data;
  const listed = rows.filter(r => !r.basis), checks = [];
  const destination = source => data.management.get(source) || route(source);
  const probes = inspectLinks(rows, ctx.sites || [], checks, notes, destination);
  const facts = confirmed(data, probes);
  const { changes, copies } = compare(listed, facts, notes, checks, destination);
  reservation(ctx, notes, checks);
  if (!listed.length) notes.push('사업자료.xlsx의 가게정보 시트에 고객이 보는 내용을 출처별로 적거나 가게 폴더에 공개 안내 사본을 넣어 주세요.');
  const prices = ctx.ocr?.get('prices') || await imagePrices(images, ctx.signal, recognize);
  ctx.ocr?.set('prices',prices);
  for (const f of images) {
    const amounts = prices.get(f.name), price = facts.get('가격');
    if (!amounts) notes.push(f.name + '의 가격을 읽지 못했습니다. 원본 이미지를 직접 확인하세요.');
    else {
      const mismatch = price && !amounts.includes(price.match);
      notes.push(f.name + '에서 읽은 금액 후보 ' + amounts.slice(0, 5).map(won).join(', ') +
        (mismatch ? '이 기준 가격 ' + price.value + '과 다를 수 있습니다.' : '입니다.') + ' 상세페이지의 상품과 가격을 원본에서 확인하세요.');
    }
  }
  const report = [ctx.today + ' 가게 안내 점검', '교정 대상', ...changes, '확인이 필요한 내용', ...notes, '점검한 내용', ...checks].join('\n');
  const outputs = [{ name: '가게점검/수정 위치와 점검 결과.txt', bytes: report }];
  const draft = [];
  for (const [source, list] of copies) {
    const lines = list.map(r => r.field + '  ' + r.value).join('\n');
    const file = '교정본 ' + outputs.length + '.txt';
    draft.push(source + ' (' + file + ')\n' + lines);
    outputs[0].bytes += '\n' + file + '  ' + source;
    outputs.push({ name: '가게점검/' + file, bytes: lines });
  }
  const empty = !rows.length && !probes.size && !ctx.tables.예약가능?.length && !images.length;
  const title = changes.length ? '가게 안내에서 ' + changes.length + '개 항목을 고칠 수 있습니다' :
    empty ? '가게 안내와 기준을 연결해 주세요' : notes.length ? '가게 안내에서 확인할 내용이 있습니다' : '가게 안내를 점검했습니다';
  const summary = [...changes, ...notes, ...checks];
  const detail = [ctx.today + ' 기준. 원본과 공개 화면은 변경하지 않습니다.',
    ...summary.slice(0, 75), summary.length > 75 && '나머지 항목은 점검 결과를 저장해 확인하세요.'].filter(Boolean).join('\n');
  const card = { id: 'shop-audit', kind: 'shop', title, detail };
  return [empty ? { ...card, blocked: true } : { ...card, draft: draft.join('\n\n'),
    label: draft.length ? '교정 사본과 점검 결과 저장' : '점검 결과 저장', outputs }, faq(ctx, facts, listed)];
}

module.exports = { schemas, guide, links, build, replyFacts };
