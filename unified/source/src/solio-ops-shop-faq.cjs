'use strict';

const { date, isPrice } = require('./solio-ops-shop-source.cjs');

// 메시지 하나에서 같은 주제는 한 번만 센다. 빈도와 안내 누락은 따로 확인한다.
const topics = [
  ['주차', /주차|차를?어디에?대/, '주차는 어떻게 이용하나요?', '오시는 길', '주차 위치와 요금'],
  ['환불', /환불|취소(?:비|수수료|규정|하면|가능)|반품/, '취소하거나 환불받을 때 어떤 조건이 있나요?', '신청 전 유의사항', '신청 기한과 환불 조건'],
  ['배송', /배송|택배|발송|출고|언제도착/, '배송은 어떻게 진행되나요?', '주문 전 안내', '발송 일정과 배송비'],
  ['준비물', /준비물|챙겨|가져가|가져와|지참|뭘준비|뭐준비|준비해야/, '무엇을 준비해야 하나요?', '방문 전 안내', '미리 챙길 준비물'],
  ['가격', /가격|견적|단가|판매가|이용료|수강료|(?:이용|상품|기본)요금/, '가격은 얼마인가요?', '상품 선택', '상품별 가격과 적용 단위'],
  ['예약안내', /예약(?:방법|절차|가능|하려|은어디|은어떻게|어디|어떻게|하고|할|해|링크)|어떻게예약/, '예약은 어떻게 하나요?', '예약 버튼 위', '예약 방법과 확정 절차'],
  ['영업시간', /영업|운영시간|(?<![주방질전영작논창신])문을?(?:열|닫|여(?:나|시나|는|세))|쉬는날|휴무/, '언제 문을 여나요?', '방문 전 안내', '영업일과 시간'],
  ['주말문의', /(?:주말|토요일|일요일).{0,12}(?:상담|문의|연락|답변|전화)/, '주말에는 어떻게 문의하나요?', '문의 버튼 위', '주말 상담 방법과 답변 시간'],
  ['주소', /주소|어디에있|위치|찾아가|가는길/, '어디로 가면 되나요?', '오시는 길', '주소와 찾아오는 길'],
  ['결제', /결제|카드가능|현금영수증/, '어떤 방식으로 결제할 수 있나요?', '신청 전 유의사항', '결제 수단'],
  ['소요시간', /소요시간|시간[이은]?얼마나|몇시간걸/, '시간이 얼마나 걸리나요?', '신청 전 유의사항', '예상 소요 시간'],
];

function questionText(body) {
  const fresh = [];
  for (const line of body.normalize('NFKC').split(/\r\n?|\n/)) {
    if (/^\s*(?:-{2,}\s*(?:Original Message|Forwarded message|원본 메일|전달된 메일)|On .+wrote:|보낸\s*사람\s*:|From:|.+님이 작성\s*:|\[인용\]|<blockquote\b|--\s*$)/i.test(line)) break;
    if (!/^\s*>/.test(line)) fresh.push(line);
  }
  return fresh.join('\n').replace(/https?:\/\/\S+|["“「][^"”」\n]*["”」]/g, ' ').trim();
}
// 묻는 문장의 꼴. 전화 받아쓰기(solio-phone-calls.cjs)도 이 꼴의 문장만 남겨 같은 규칙으로 센다
const ASK = /\?|궁금|문의(?:해|합|드|요|$)|알려(?:주세|주실|줄|주시겠)|부탁|얼마|어떻게|(?:나요|까요|는지|됩니까|입니까)[.!~]*$/;
const pieces = body => body.split(/(?<=[?!。！.])|\n/);
const asks = body => pieces(String(body)).map(s => s.trim()).filter(s => s && ASK.test(s.replace(/\s/g, '')));
// 휴대폰 통화를 받아쓴 줄의 표시. 이 PC의 장부에서 온 줄에만 가게 업무(solio-ops-sources.cjs)이 붙인다.
// 문의 시트에 같은 꼴의 문의번호를 적어도 전화 건수로 세지 않는다. 전화 줄에는 손님 글이 없고 주제 열쇠(주제)만 있다
const PHONE_ROWS = new WeakSet();
const phoneRow = row => { PHONE_ROWS.add(row); return row; };
const TOPIC_KEYS = Object.freeze(topics.map(([key]) => key));
function subjects(body) {
  const found = new Set();
  for (const sentence of pieces(body)) {
    const text = sentence.replace(/\s/g, '');
    if (!ASK.test(text)) continue;
    for (const [field, pattern] of topics) {
      if (field === '주소' && /주차/.test(text) && !/가게|매장/.test(text)) continue;
      if (field === '소요시간' && /배송|택배|환불/.test(text)) continue;
      if (pattern.test(text)) found.add(field);
    }
    if (/몇시(?:에|까지|부터)/.test(text) && !/예약|배송|택배|주차|상담|연락/.test(text)) found.add('영업시간');
    if (/얼마|비용|요금|금액/.test(text) && !/얼마나|주차|배송|택배|환불|취소|시간|수수료|보증금|예약금/.test(text)) found.add('가격');
  }
  return found;
}

function answer(field, facts) {
  if (field === '가격') return [...facts.values()].filter(f => isPrice(f.field));
  if (field === '영업시간') return ['영업일', '영업시간', '휴무일'].map(k => facts.get(k)).filter(Boolean);
  if (field === '예약안내') return ['예약안내', '예약링크'].map(k => facts.get(k)).filter(Boolean);
  return facts.has(field) ? [facts.get(field)] : [];
}

function faq({ today, tables, faqRows }, facts, listed) {
  const card = { id: 'shop-faq', kind: 'faq' };
  const input = faqRows?.length ? [...(tables.문의||[]),...faqRows] : tables.문의;
  if (!input) return { ...card, blocked: true, title: '고객이 자주 묻는 내용을 확인하려면',
    detail: '사업자료.xlsx의 문의 시트에 최근 대화를 채우거나 메일 폴더에 수신한 메일을 넣어 주세요.' };
  if (!input.length) return { ...card, blocked: true, title: '문의 시트에 아직 기록이 없습니다',
    detail: '최근 30일 동안 받은 문의를 입력하면 반복 질문을 찾아드립니다.' };
  const start = new Date(Date.parse(today) - 29 * 86400000).toISOString().slice(0, 10);
  const ids = new Map(), seen = new Set(), counts = new Map();
  for (const row of input) ids.set(row.문의번호, (ids.get(row.문의번호) || 0) + 1);
  let rejected = 0, read = 0, calls = 0;
  const trend=new Map();
  const refused=require('./solio-order-mail.cjs').refused;
  const suppressed=new Set(input.filter(r=>r.동의==='아니오'||refused.test(r.내용||'')).map(r=>r.건번호).filter(Boolean));
  for (const r of input) {
    if (r.방향 === '발신'||suppressed.has(r.건번호)||r.동의==='아니오'||refused.test(r.내용||'') || (date(r.날짜) && r.날짜 < start)) continue;
    const phone = PHONE_ROWS.has(r);
    if (r.방향 !== '수신' || !r.문의번호 || !r.고객 || (phone ? !Array.isArray(r.주제) : !r.내용) || !date(r.날짜) || r.날짜 > today ||
        ids.get(r.문의번호) !== 1 || (r.내용 || '').length > 16000) { rejected++; continue; }
    let fields;
    if (phone) {
      // 같은 손님이 같은 날 같은 주제를 다시 물은 통화는 한 번만 센다(같은 녹음을 다시 받아써도 두 번 세지 않는다)
      const keyOf = field => JSON.stringify(['call', r.고객, r.날짜, field]);
      fields = r.주제.filter(field => !seen.has(keyOf(field)));
      if (r.주제.length && !fields.length) { rejected++; continue; }
      for (const field of fields) seen.add(keyOf(field));
    } else {
      const body = questionText(r.내용);
      if (!body) continue;
      const key = JSON.stringify([r.고객, r.날짜, body.replace(/\s+/g, '')]);
      if (seen.has(key)) { rejected++; continue; }
      seen.add(key);
      fields = subjects(body);
    }
    read++;
    if (phone) calls++;
    const days=(Date.parse(today)-Date.parse(r.날짜))/86400000;
    for (const field of fields){
      counts.set(field,(counts.get(field)||0)+1);
      const pair=trend.get(field)||[0,0];
      if(days<14)pair[days<7?0:1]++;
      trend.set(field,pair);
    }
  }
  const detail = [start + '부터 ' + today + '까지 수신한 고객 메시지 ' + read + '건을 살폈습니다.' +
    (calls ? ' 그 가운데 ' + calls + '건은 휴대폰 통화를 이 PC에서 받아쓴 것입니다.' : '') + ' 한 메시지에서 같은 주제는 한 번만 셌습니다.'];
  if (rejected) detail.push('중복되거나 번호, 고객, 날짜, 방향, 내용이 불분명한 기록 ' + rejected + '건을 제외했습니다.');
  const repeated = topics.filter(([k]) => counts.get(k) >= 2).sort(([a], [b]) => counts.get(b) - counts.get(a));
  if (!repeated.length) return { ...card, blocked: true, title: read ? '두 번 이상 나온 질문을 찾지 못했습니다' : '집계할 수 있는 최근 질문이 없습니다',
    detail: detail.join('\n') };
  const qa = [], page = new Map(), booking = [], pending = [];
  card.promotion=[];
  for (const [field, , question, location, need] of repeated) {
    const [current,previous]=trend.get(field);
    if(current>=2&&current>previous&&!card.demand)card.demand={field,location,current,previous};
    const source = answer(field, facts);
    const visible = listed.filter(r => field === '가격' ? isPrice(r.field) : r.field === field);
    const mismatch = visible.find(r => facts.has(r.field) && r.match !== facts.get(r.field).match);
    const reason = mismatch ? mismatch.source + '에 보이는 내용이 확인한 기준과 다릅니다.' :
      visible.length ? '현재 안내에서 ‘' + need + '’ 항목이 눈에 잘 띄는지 확인하세요.' : '받은 안내 자료에서 해당 항목을 찾지 못했습니다.';
    detail.push(field + ' 질문 ' + counts.get(field) + '건. ' + reason);
    if (!source.length) { pending.push(field); continue; }
    const lines = source.map(f => f.field.replace(/^가격\//, '') + '  ' + f.value);
    detail.push(location + '에 추가할 내용은 ' + [...new Set(source.map(f => f.where))].join(', ') + '에서 가져왔습니다.');
    const reply = source.length === 1 && field === source[0].field ? source[0].value : lines.join('\n    ');
    qa.push('Q. ' + question + '\nA. ' + reply);
    if(!mismatch&&['주차','영업시간','예약안내','준비물','배송'].includes(field)&&
      !/[@<>]|https?:|(?:\d[ -]?){7}/i.test(reply)&&reply.length<=180)card.promotion.push(qa.at(-1));
    if (!page.has(location)) page.set(location, []);
    page.get(location).push(...lines);
    if (field !== '배송') booking.push(...lines);
  }
  if (pending.length) detail.push('사업자료.xlsx의 가게정보 시트에 ' + pending.join(', ') + ' 항목의 공개할 내용을 출처 “기준”으로 적어 주세요. 확인 전까지 문안에서 뺐습니다.');
  if (!qa.length) return { ...card, blocked: true, title: '자주 묻는 질문 ' + repeated.length + '가지의 답을 확인해 주세요', detail: detail.join('\n') };
  const draft = qa.join('\n\n');
  const outputs = [
    { name: '질문안내/자주 묻는 질문.txt', bytes: draft },
    { name: '질문안내/상세페이지.txt', bytes: [...page].map(([name, lines]) => name + '\n' + lines.join('\n')).join('\n\n') },
  ];
  if (booking.length) outputs.push({ name: '질문안내/예약 안내.txt', bytes: '예약 전에 확인해 주세요\n\n' + booking.join('\n') });
  return { ...card, title: '반복 질문 ' + repeated.length + '가지 중 ' + qa.length + '가지 안내가 준비됐습니다',
    detail: detail.join('\n'), draft, label: '질문과 채널별 안내 저장', outputs };
}

// Reuse only owner-confirmed public facts, never the unverified words of a visitor.
function replyFor(text, facts) {
  if (!facts || /추가|변경|할인|특별|예외|취소해|환불해|보상/.test(text)) return '';
  const fields = [...subjects(questionText(text))];
  if (!fields.length || fields.includes('가격')) return '';
  const groups = fields.map(field => answer(field, facts));
  if (groups.some(group => !group.length)) return '';
  return [...new Set(groups.flat().map(item => item.field + ' 안내  ' + item.value))].join('\n');
}
module.exports = { faq, replyFor, asks, subjects, answer, phoneRow, TOPIC_KEYS };
