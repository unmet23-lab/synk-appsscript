/* 가게 한 장: 솔리오, PULSE, 책, 수업이 함께 읽는 열여섯 줄 (2026-12-24)
 * 원본은 packages/shop-sheet/shop-sheet.mjs 하나다. 다른 폴더의 같은 이름 파일은 `node tools/가게한장.mjs 맞추기`가 옮긴 사본이라 거기서 고치지 않는다.
 * 계산만 한다. 저장하거나 보내지 않고 아무것도 불러오지 않아서 브라우저, Electron, Node가 같은 파일을 쓴다. 뜻과 쓰는 법은 docs/가게한장.md.
 * 줄의 차례와 id는 바꾸지 않는다. 주소에 실린 한 장은 차례로 읽는다. 새 줄은 맨 뒤에 더한다. */

/* id, 이름, 묻는 말, 보기, 글자 한도, 제품마다 그 줄이 들어갈 칸, 다른 화면과 문서가 같은 줄을 부르는 이름.
 * solio는 사업계획서(desktop/src/solio-canon.cjs)의 묶음.칸, pulse는 의뢰서 답(pulse-app/request-data.mjs)의 칸, desk는 사장님 업무실의 profile 칸이다.
 * 칸이 빈 곳은 글이 그대로 들어가지 않는 자리라 받는 화면이 따로 읽는다(솔리오의 견주는 곳, PULSE와 업무실의 고르는 칸). */
const ROWS = [
  ['name', '이름', '손님이 검색할 때 치는 가게 이름은 무엇인가요?', '연두지붕 케이크 공방', 80, 'identity.brandName', 'company', 'shop', '상호 가게이름 브랜드이름 상호나브랜드이름 회사'],
  ['type', '하는 일', '무엇을 팔거나 해 주는 가게인가요?', '기념일 케이크를 주문받아 만드는 동네 공방', 120, 'identity.industry', '', '', '업종'],
  ['line', '한 줄 소개', '처음 온 손님께 어떤 가게라고 한마디로 말하나요?', '설탕을 줄여 어른도 끝까지 드시는 주문 케이크', 200, 'identity.oneLiner', 'oneThing', '', '한문장소개 소개'],
  ['goods', '파는 것', '손님이 제일 많이 찾는 상품은 무엇인가요?', '도시락 문구 케이크, 제철 과일 1호, 부모님 생신용 2호', 600, 'essence.products', 'name', 'service', '대표상품 상품과서비스 주요상품과서비스 상품 파는것과가격'],
  ['price', '값', '크기나 개수별 값과 추가 비용은 얼마인가요?', '도시락 22,000원, 1호 43,000원, 2호 58,000원, 그림 추가 5,000원', 600, 'essence.pricing', '', 'price', '가격 가격구조 가격과단위 대표가격안내'],
  ['who', '주 손님', '주로 어떤 손님이 무슨 일로 찾나요?', '부모님 생신과 아이 백일을 챙기는 동네 손님', 600, 'audience.targetCustomers', 'audience', '', '주고객 핵심고객 고객 보는사람'],
  ['worry', '손님의 걱정', '손님이 사기 전에 자주 묻거나 망설이는 점은요?', '너무 달까 봐, 사진과 다르게 나올까 봐', 600, 'audience.customerPain', '', '', '고민 고객의고민'],
  ['why', '고르는 까닭', '단골손님이 우리 가게가 좋다며 칭찬하는 점은요?', '덜 달아 어른도 다 드신다, 찾으러 오기 전에 완성 사진을 보내 준다', 600, 'essence.differentiators', 'facts', '', '선택이유 차별점 차별점과강점 옆가게와다른점'],
  ['proof', '확인한 근거', '숫자로 적을 판매나 단골 기록과 확인한 날짜는요?', '3년 동안 1,840개, 다시 주문한 손님 410명(12월 20일 장부)', 600, 'essence.proof', 'facts', '', '근거 성과근거 확인된근거와성과 확인한자료와날짜 확인한자료 확인자료와날짜 믿게할사실'],
  ['act', '바라는 행동', '글을 본 손님이 바로 무엇부터 하면 좋겠나요?', '찾아갈 날짜와 크기, 넣을 문구를 문자로 보내기', 600, 'audience.conversionGoal', '', '', '원하는행동과전환목표 원하는행동 원하는행동과행동할곳 보고나서'],
  ['way', '알게 되는 길', '새 손님은 주로 어디서 보고 찾아오나요?', '지도 검색, 먼저 먹어 본 이웃의 소개', 600, 'audience.channels', '', '', '유입경로 주요유입통로'],
  ['tone', '말투', '손님께 자주 보내는 문장을 그대로 적으면요?', '네, 토요일 오후로 잡아 드릴게요. 넣을 문구만 알려 주세요', 600, 'taste.voiceTone', '', '', '내말투 응대말투 손님에게쓰는말투'],
  ['mood', '분위기', '사진이나 안내물은 어떤 색감과 느낌이 좋나요?', '낮 햇살이 드는 나무 탁자, 연한 미색과 연두색', 600, 'taste.brandMood', '', '', '화면분위기 원하는분위기'],
  ['avoid', '피할 것', '글이나 사진에 쓰기 싫은 말과 피할 느낌은요?', '지금 안 사면 품절이라는 재촉, 눈이 아픈 원색', 600, 'taste.avoidStyle', 'avoidNote', '', '피하고싶은느낌 피할느낌 피할말'],
  ['rival', '견주는 곳', '우리 가게에 안 오면 손님이 대신 가는 곳은요?', '역 앞 대형 빵집, 옆 동네 주문 케이크 가게', 600, '', '', '', '경쟁사 경쟁대안 대안두곳 경쟁가게와대안'],
  ['terms', '운영 조건', '여는 시간이나 예약, 취소처럼 꼭 알릴 약속은요?', '화요일부터 토요일 12시에서 19시, 이틀 전 저녁 6시 마감, 매장 수령, 사흘 전까지 환불', 1000, 'promise.terms', '', 'rules', '마감한도환불 예약과배송및매장규칙 영업조건 제공방식과조건'],
];
export const LINES = Object.freeze(ROWS.map(([id, label, ask, eg, max, solio, pulse, desk, also]) =>
  Object.freeze({id, label, ask, eg, max, solio, pulse, desk, also: Object.freeze(also.split(' '))})));
export const IDS = Object.freeze(LINES.map(l => l.id));
export const TITLE = '우리 가게 한 장';

const BAD = /[\p{Cc}\p{Cs}\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/gu;
const tidy = (v, max) => [...String(v ?? '').normalize('NFC').replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n')
  .map(row => row.replace(BAD, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')].slice(0, max).join('').trim();

/** 아는 줄만 남기고 글을 다듬는다. 빈 줄은 넣지 않는다 */
export function cleanSheet(input) {
  const out = {};
  if (input && typeof input === 'object') for (const {id, max} of LINES) {
    const v = Object.hasOwn(input, id) && typeof input[id] === 'string' ? tidy(input[id], max) : '';
    if (v) out[id] = v;
  }
  return out;
}
export const countLines = sheet => Object.keys(cleanSheet(sheet)).length;

/** 사람이 읽고 AI에게도 그대로 붙일 수 있는 글 */
export function sheetText(sheet, {date = ''} = {}) {
  const s = cleanSheet(sheet);
  return [TITLE + (date ? ` (${date})` : ''), '', ...LINES.filter(l => s[l.id]).map(l => `${l.label}: ${s[l.id]}`)].join('\n') + '\n';
}

const plainLabel = s => s.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '');
const NAMES = new Map(LINES.flatMap(l => [l.label, ...l.also].map(name => [plainLabel(name), l.id])));
// 가게마다 다른 약속의 이름. 이름까지 운영 조건 줄에 담는다(「배달: 하지 않는다」).
const TERMS = new Set('배달 배송 할인 마감 주문마감 환불 취소 교환 상품문제 수령 받아가는법 예약 예약안내 예약바꾸기 예약변경 영업시간 영업일 휴무일 쉬는날 주말문의 주차 오는길 위치 주소 결제 포장 준비물 소요시간'.split(' '));
// 책을 따라 적은 메모의 제목과, 답장을 받으려고 맨 밑에 두는 줄
const MEMO = /(^|\n)\s*우리 가게 정보\s*(\n|$)/, MEMO_END = '가게정보에없는것';
// 「이름: 값」, 「- **말투** : 값」, 「8. 한 줄 소개: 값」
const PAIR = /^[\s>*•\-#]*(?:\d{1,2}[.)]\s*)?([^:：]{1,24})[:：](.*)$/u;
// 값이 다음 줄에 오는 제목: 「### 말투」, 「[말투]」, 「**말투**」, 「말투」
const HEAD = /^[\s>*•\-#[「]*(?:\d{1,2}[.)]\s*)?([\p{L}\p{N} ,()]{1,24}?)[\]」*\s]*$/u;
const EMPTY = /^[\s_()[\]\\*.·-]*$|^\[?\s*확인 필요\s*\]?$|^\[[^\]]*\]$/u;

/** 붙여 넣은 글에서 열여섯 줄을 읽는다. 우리가 내보낸 글, 책을 따라 적은 가게 정보, 수업 활동지, 솔리오가 내보낸 사업계획서를 모두 읽는다.
 *  모르는 줄은 앞줄에 이어 붙이고, 빈 줄이 나오면 그 칸을 닫는다 */
export function readSheetText(text) {
  const all = String(text ?? '').slice(0, 40000).normalize('NFC').replace(/\r\n?/g, '\n'), memo = MEMO.test(all), out = {};
  let at = '', under = false; // under: 지금 칸이 제목으로 열렸다
  const put = (id, v) => { const row = v.replace(/^\**\s*|\s*\**$/g, ''); if (id && !EMPTY.test(row)) out[id] = out[id] ? `${out[id]}\n${row}` : row; };
  for (const row of all.split('\n')) {
    if (!row.trim()) { if (out[at]) at = ''; continue; }
    const pair = PAIR.exec(row), key = pair && plainLabel(pair[1]), named = pair && NAMES.get(key);
    if (named) { at = named; under = false; put(at, pair[2]); continue; }
    if (key === MEMO_END) { at = ''; continue; }
    if (pair && (TERMS.has(key) || memo && !/^https?$/i.test(key))) {
      if (!under) at = 'terms';
      if (!EMPTY.test(pair[2])) put('terms', `${pair[1].replace(/^[\s>*•\-#]+|\**\s*$/g, '')}: ${pair[2].replace(/^\**\s*/, '').trim()}`);
      continue;
    }
    const head = HEAD.exec(row), titled = head && NAMES.get(plainLabel(head[1]));
    if (titled) { at = titled; under = true; continue; }
    if (/^\s*#/.test(row)) { at = ''; continue; }
    put(at, row.trim());
  }
  return cleanSheet(out);
}

/* 주소에 싣는 꼴. 첫 글자가 b면 줄인 것이고 a면 그대로다(CompressionStream이 없는 옛 브라우저).
 * 화면이 저장하거나 보내기 전에는 # 뒤에만 실어, 주소를 열어도 적은 글이 서버로 가지 않는다. */
const GAP = '\u001f', PACKED = /^[ab][A-Za-z0-9_-]{2,20000}$/, MAX_BYTES = 40000;
const toB64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function through(bytes, stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  for (let size = 0; ;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) { await reader.cancel(); throw new RangeError('한 장이 너무 길다'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
export async function packSheet(sheet) {
  const s = cleanSheet(sheet), bytes = new TextEncoder().encode(IDS.map(id => s[id] || '').join(GAP).replace(/\u001f+$/, ''));
  if (typeof CompressionStream !== 'function') return 'a' + toB64(bytes);
  return 'b' + toB64(await through(bytes, new CompressionStream('deflate-raw')));
}
/** 읽지 못하면 null */
export async function unpackSheet(code) {
  if (typeof code !== 'string' || !PACKED.test(code)) return null;
  try {
    const raw = fromB64(code.slice(1)), bytes = code[0] === 'a' ? raw : await through(raw, new DecompressionStream('deflate-raw'));
    const rows = new TextDecoder('utf-8', {fatal: true}).decode(bytes).split(GAP);
    const sheet = cleanSheet(Object.fromEntries(IDS.map((id, i) => [id, rows[i] || ''])));
    return countLines(sheet) ? sheet : null;
  } catch { return null; }
}

/** 한 장을 제품의 칸으로 옮긴다. 같은 칸으로 가는 줄은 줄을 바꿔 잇는다. to: 'solio' | 'pulse' | 'desk' */
export function sheetTo(to, sheet) {
  const s = cleanSheet(sheet), out = {};
  for (const l of LINES) if (l[to] && s[l.id]) out[l[to]] = out[l[to]] ? `${out[l[to]]}\n${s[l.id]}` : s[l.id];
  return out;
}
/** 제품의 칸에서 한 장을 만든다. 두 줄이 한 칸을 함께 쓰면 앞줄에 담는다 */
export function sheetFrom(to, fields) {
  const out = {}, seen = new Set();
  for (const l of LINES) if (l[to] && !seen.has(l[to])) { seen.add(l[to]); out[l.id] = fields?.[l[to]]; }
  return cleanSheet(out);
}
