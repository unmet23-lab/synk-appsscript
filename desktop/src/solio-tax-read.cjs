'use strict';
// 홈택스와 은행에서 받은 표(solio-tax-sheet.cjs)가 무엇인지 알아보고 거래 줄로 바꾼다(2026-12-19 솔리오 장부).
// 파일 이름이 아니라 머리줄로 가른다. 은행과 카드사는 칸 이름이 저마다 달라서 같은 뜻의 이름을 모아 두고,
// 그래도 모르면 사람이 고른 칸(map)으로 읽는다. 파일과 저장소는 건드리지 않는 순수 계산이다.
const {createHash} = require('node:crypto');
const {storeOf, coTold, coOf, sureCo, issuerIn, vague, differs} = require('./solio-tax-words.cjs');
const {index, sum} = require('./solio-tax-days.cjs');

/* 자료 여섯. io 매출 세금계산서, ii 매입 세금계산서, card 카드 매출, cash 현금영수증 매출, biz 사업용 카드와 지출증빙, bank 통장 */
const KINDS = Object.freeze(['io', 'ii', 'card', 'cash', 'biz', 'bank']);
const HEAD_ROWS = 40;

const squash = v => String(v ?? '').replace(/[\s()[\]{}/·.,:_\-*'"]/g, '').toLowerCase();
/* 칸의 뜻마다 같은 이름들. 앞에 있는 이름이 먼저다 */
const NAMES = Object.freeze({
  date: ['작성일자', '거래일시', '거래일자', '승인일시', '승인일자', '매출일시', '매출일자', '사용일시', '사용일자', '이용일시', '이용일자', '매입일자', '결제일자', '판매일자', '거래날짜', '거래일', '승인일', '사용일', '이용일', '매출일', '결제일', '승인년월', '매출년월', '거래년월', '사용년월', '귀속년월', '년월', '매출월', '승인월', '거래월', '귀속월', '일자', '날짜'],
  time: ['거래시간', '거래시각', '승인시간', '이용시간', '시간', '시각'],
  approve: ['승인번호', '국세청승인번호', '카드승인번호'],
  seller: ['공급자사업자등록번호', '공급자등록번호', '공급자사업자번호'],
  buyer: ['공급받는자사업자등록번호', '공급받는자등록번호', '공급받는자사업자번호'],
  shopNo: ['가맹점사업자등록번호', '가맹점사업자번호', '사업자등록번호', '사업자번호', '가맹점번호'],
  shop: ['가맹점명', '이용가맹점명', '이용가맹점', '가맹점상호', '가맹점', '사용처', '이용처', '이용하신곳', '상호명', '상호', '거래처명', '거래처'],
  desc: ['거래기록사항', '기재내용', '의뢰인수취인', '의뢰인수취인명', '보낸분받는분', '받는분보낸분', '받는분보내는분', '보내는분받는분', '입금자수취인', '상대계좌예금주명', '상대예금주명', '예금주명', '거래상대', '거래상대방', '적요내용', '거래내용', '내용', '적요', '거래내역', '받는분', '보낸분', '의뢰인', '통장메모', '메모', '비고'],
  out: ['출금액', '출금금액', '찾으신금액', '지급금액', '인출금액', '지급액', '출금'],
  inn: ['입금액', '입금금액', '맡기신금액', '예입금액', '입금'],
  flow: ['입출금구분', '입출구분', '입금출금', '입출금', '거래구분', '구분'],
  left: ['거래후잔액', '거래후잔고', '잔액', '잔고', '남은금액'],
  supply: ['공급가액', '공급가', '공급금액'],
  vat: ['부가가치세액', '부가가치세', '부가세액', '부가세', '세액'],
  total: ['합계금액', '매출액계', '매출액합계', '총매출액', '총금액', '합계액', '승인금액', '이용금액', '사용금액', '매출금액', '매출액', '결제금액', '거래금액', '매입금액', '국내이용금액', '합계', '총액', '금액'],
  count: ['매출건수', '승인건수', '결제건수', '거래건수', '건수'],
  state: ['승인구분', '승인상태', '거래상태', '매출상태', '결제상태', '매출구분', '거래유형', '거래구분', '상태', '구분'],
  undo: ['취소여부', '승인취소여부', '승인취소구분', '취소구분'],
  cancel: ['취소금액', '승인취소금액', '매출취소금액', '부분취소금액'],
  deduct: ['공제여부결정', '공제여부', '공제구분'],
  type: ['과세유형', '과세구분', '과세여부', '가맹점유형', '사업자유형'],
  trade: ['업종', '업종명', '업태'],
  card: ['카드사', '카드사명', '매입사', '매입카드사', '발급사', '카드종류', '카드구분'],
  cardNo: ['카드번호', '이용카드', '이용카드번호', '신용카드번호'],
  fee: ['가맹점수수료', '수수료계', '수수료'],
  item: ['품목명', '상품명', '품목'],
  exempt: ['면세금액', '면세액', '면세매출', '비과세금액', '비과세', '면세'],
  means: ['발급수단', '발급수단번호', '신분확인', '신분확인번호'],
});
/* 읽은 금액을 여쭙지 않아도 되는 꼴. 내주는 곳에서 확인한 칸 이름이 이대로 다 있는 표다(홈택스의 신용카드 매출자료, 현금영수증 매출내역, 사업용 신용카드 사용내역과 카드 매출 조회 서비스의 승인내역).
   그 밖의 카드, 현금영수증, 지출 표는 적힌 합계와 검산이 되지 않으면 달마다 읽은 금액을 보이고 맞는지 한 번 여쭙는다 */
const FORMS = Object.freeze({
  card: [['승인년월', '건수', '매출액계', '신용카드결제'], ['거래일자', '카드사', '승인번호', '승인금액']],
  cash: [['매출일시', '공급가액', '부가세', '총금액', '승인번호', '발급수단', '거래구분']],
  biz: [['승인일자', '카드번호', '가맹점사업자번호', '공급가액', '세액', '합계금액', '공제여부결정']],
});
const formed = (kind, head) => { const keys = new Set(head.map(label)); return (FORMS[kind] || []).some(l => l.every(k => keys.has(k))); };
/* 사람이 직접 고르는 칸. 거래일과 금액이 있어야 읽는다 */
const PICK = Object.freeze(['date', 'shop', 'desc', 'total', 'inn', 'out', 'vat']);
/* 사람이 묻지 않고도 아는 칸. 고르신 칸과 겹치지 않으면 함께 읽는다(입출금 구분, 잔액, 취소, 공제 여부) */
const HELP = ['time', 'approve', 'seller', 'buyer', 'shopNo', 'flow', 'left', 'supply', 'state', 'undo', 'cancel', 'deduct', 'type', 'trade', 'card', 'cardNo', 'count', 'fee', 'item', 'exempt', 'means'];
const withHelp = (at, own = {}) => { const took = new Set(Object.values(own)); return {...Object.fromEntries(HELP.filter(k => at[k] !== undefined && !took.has(at[k])).map(k => [k, at[k]])), ...own}; };

/* ── 칸 하나의 값 ── */
/* 부호와 원 표시가 제자리에 있고 괄호가 짝이 맞으며 쉼표가 천 단위마다 있을 때만 금액이다. 빼기는 「5,500-」처럼 뒤에 적기도 한다. 「10000+2000」을 한 수로 잇지 않는다. by는 「천원」 같은 단위다 */
const money = v => amount(v, 1);
function amount(v, by) {
  const raw = String(v ?? '').trim(), m = /\d\s+\d/.test(raw) ? null : /^(\()?([-+△▲−])?[₩￦\\]?([-+△▲−])?(\d+|\d{1,3}(?:,\d{3})+)(\.\d+)?원?([-−])?(\))?$/.exec(raw.replace(/\s/g, ''));
  if (!m || !m[1] !== !m[7] || [m[2], m[3], m[6]].filter(Boolean).length > 1) return null;
  const sign = m[2] || m[3] || m[6] || '', n = Math.round(Number(m[4].replace(/,/g, '') + (m[5] || '')) * by);
  return (m[1] || (sign && sign !== '+')) && n ? -n : n;
}
const UNITS = {원: 1, 천: 1000, 만: 10000, 십만: 100000, 백만: 1000000};
/* 「매출액(천원)」과 「단위: 천원」의 단위. 적혀 있지 않으면 0이다 */
const unitOf = (v, must = false) => UNITS[(must ? /단위\s*[:：]?\s*(천|만|십만|백만)\s*원/ : /[([]\s*(?:단위\s*[:：]?\s*)?(천|만|십만|백만|(?=원))\s*원\s*[)\]]/).exec(String(v ?? ''))?.[1] || ''] || (!must && /[([]\s*(?:단위\s*[:：]?\s*)?원\s*[)\]]/.test(String(v ?? '')) ? 1 : 0);
const plus = v => /^\s*\+/.test(String(v ?? ''));
/* 「오후 2:30」은 14시 30분이다 */
const clock12 = (s, h, m) => { let n = Number(h); if (/오후|pm/i.test(s) && n < 12) n += 12; else if (/오전|am/i.test(s) && n === 12) n = 0; return `${pad(n)}:${pad(m)}`; };
const pad = n => String(n).padStart(2, '0');
const real = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return y >= 2015 && y <= 2099 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
/* { day: 'YYYY-MM-DD', time } · 달마다 합계인 파일은 { month: 'YYYY-MM' }. 「5월 1일 ~ 5월 31일」 같은 기간은 하루가 아니다 */
function when(v) {
  const s = String(v ?? '').trim();
  // 「20260630-20260701」은 기간이다. 뒤의 연도를 20시 26분으로 읽지 않는다
  if (/^\d{8}\D+\d{8}(?!\d)/.test(s)) return null;
  let m = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?:\s*일)?(?:\D+(\d{1,2})\s*[:시]\s*(\d{1,2}))?/.exec(s) || /^(\d{4})(\d{2})(\d{2})(?:\D*(\d{2}):?(\d{2}))?/.exec(s);
  if (!m) { m = /^(\d{2})[-./](\d{1,2})[-./](\d{1,2})(?:\D+(\d{1,2}):(\d{1,2}))?/.exec(s); if (m) m = [m[0], '20' + m[1], ...m.slice(2)]; }
  // 「2026-05-01 ~ 2026-05-31」처럼 뒤에 다른 날이 이어지면 거래한 날이 아니다
  if (m && (/[~∼〜–—]/.test(m[0]) || /[~∼〜–—]|부터|까지|^[^\d]*-\s*\d{1,4}\s*[-./년월]|\d{4}\s*[-./년]\s*\d{1,2}/.test(s.slice(m[0].length)))) return null;
  if (m) { const [y, mo, d] = m.slice(1, 4).map(Number); return real(y, mo, d) ? {day: `${y}-${pad(mo)}-${pad(d)}`, time: m[4] ? clock12(s, m[4], m[5]) : ''} : null; }
  m = /^(\d{4})\s*[-./년]?\s*(\d{1,2})\s*월?$/.exec(s);
  return m && real(Number(m[1]), Number(m[2]), 1) ? {month: `${m[1]}-${pad(m[2])}`} : null;
}
/* 적힌 초. 같은 분에 같은 금액이 두 번 오간 것을 가르는 데만 쓴다. 0초는 초를 적지 않는 파일의 것과 같게 본다 */
const secOf = v => { const s = (/\d{1,2}\s*[:시]\s*\d{1,2}\s*[:분]\s*(\d{1,2})/.exec(v) || /^\d{8}\D*\d{4}(\d{2})(?!\d)/.exec(v) || /^\d{4}(\d{2})$/.exec(v))?.[1] || ''; return Number(s) ? ':' + pad(Number(s)) : ''; };
/* 시각 칸. 「14:30」「14시 30분」「143005」를 받는다 */
const clockOf = v => { const m = /^(?:오전|오후|am|pm)?\s*(\d{1,2})\s*[:시]\s*(\d{1,2})/i.exec(v) || /^([01]\d|2[0-3])([0-5]\d)(?:[0-5]\d)?$/.exec(v); return m ? clock12(v, m[1], m[2]) : ''; };
const bizNo = v => { const s = String(v ?? '').replace(/\D/g, ''); return s.length === 10 ? s : ''; };

/* ── 머리줄 ── */
/* 「출금(원)」「금액(단위: 천원)」의 단위는 이름이 아니다 */
const label = v => squash(String(v ?? '').replace(/[([]\s*(?:단위\s*[:：]?\s*)?(?:(?:천|만|십만|백만)?\s*원|₩|￦|krw|won)\s*[)\]]/gi, ''));
const OTHERS = /율|률|%|비중|비율|건수|횟수|여부|구분|번호|일자|일시|유형|코드|상태|방법|한도|단위/;
/* 「매출액(부가세 별도)」는 세액을 뺀 금액이고 「부가세 포함 금액」은 세액까지 든 금액이다. 둘 다 세액 칸이 아니다 */
const NET = /(?:부가세|부가가치세|세액|vat)(?:별도|제외|불포함|미포함)/, GROSS = /(?:부가세|부가가치세|세액|vat)포함/;
function columns(head) {
  const keys = head.map(label), at = {};
  for (const [field, names] of Object.entries(NAMES)) {
    for (const n of names) { const i = keys.indexOf(n); if (i >= 0) { at[field] = i; break; } }
  }
  for (const [field, said] of [['supply', NET], ['total', GROSS]]) if (at[field] === undefined) { const i = keys.findIndex(k => said.test(k) && !OTHERS.test(k) && k.length <= 16); if (i >= 0) at[field] = i; }
  // 「출금액(원)」「승인금액 합계」처럼 뒤에 말이 붙은 이름은 앞부분이 같을 때만 받는다. 「부가세율」과 「매출액 비중」은 금액이 아니다
  for (const [field, names] of Object.entries(NAMES)) if (at[field] === undefined && ['out', 'inn', 'left', 'supply', 'vat', 'total', 'fee'].includes(field)) {
    const i = keys.findIndex(k => names.some(n => n.length > 2 && k.startsWith(n) && !OTHERS.test(k.slice(n.length))) && k.length <= 14 && (field === 'supply' || !NET.test(k)) && (field === 'total' || !GROSS.test(k)));
    if (i >= 0 && !Object.values(at).includes(i)) at[field] = i;
  }
  // 포스의 「총매출액, 할인액, 실매출액」 가운데 받은 돈은 실매출액이다. 취소금액이 함께 있으면 줄마다 셈이 맞는지 보고 정한다
  const got = keys.findIndex(k => /^실매출금?액?$/.test(k)); if (got >= 0 && (at.cancel === undefined || at.total === undefined)) at.total = got;
  return at;
}
const known = at => Object.keys(at).filter(k => !['item', 'trade', 'time', 'cancel'].includes(k)).length;
function headAt(rows) {
  let best = null;
  for (let i = 0; i < Math.min(rows.length - 1, HEAD_ROWS); i++) {
    const at = columns(rows[i]);
    // 머리줄이 두 줄로 갈린 표(「결제」 아래 「신용카드」「계」)는 아랫줄을 이어 붙여 한 번 더 본다
    let use = {row: i, body: i + 1, head: rows[i], at};
    const under = rows[i + 1] || [];
    if (!under.some(v => when(v) || money(v) !== null)) {
      const both = Array.from({length: Math.max(rows[i].length, under.length)}, (_, c) => under[c] || rows[i][c] || ''), two = columns(both);
      if (known(two) > known(at) && two.date !== undefined) use = {row: i, body: i + 2, head: both, at: two};
    }
    // 앞줄(계좌번호 따위)을 머리줄에 잘못 이어 붙이지 않게, 같은 수면 한 줄짜리 머리가 이긴다
    const n = known(use.at) - (use.body > i + 1 ? .5 : 0);
    if (use.at.date !== undefined && n >= 2 && (!best || n > best.n)) best = {...use, n};
  }
  return best;
}
/* 머리줄의 모양. 한 번 고른 칸을 다음 파일에도 쓴다 */
const signature = head => createHash('sha256').update(head.map(squash).join('|')).digest('hex').slice(0, 24);

/* 표 맨 위의 사업자 정보. 홈택스 목록은 첫 줄에 사업자 등록번호, 상호, 대표자 명이 선다 */
const INFO = /^(?:사업자(?:등록)?번호|등록번호|상호명?|법인명상호|대표자명?|성명대표자|성명|예금주명?|고객명|계좌번호|계좌명|계좌종류|예금종[류별]|상품명|은행명?|통화|현재잔액|잔액|출금가능(?:금?액|잔액)|총?(?:입금|출금|지급|예입|승인|매출|취소|이용|사용|결제)(?:총액|합계(?:금?액)?|총?금?액|총?건수)|(?:대출|통장)한도액?|통장(?:명|별명)|(?:개설|신규|만기)일자?|관리점|개설점|(?:관리|개설|거래)(?:영업점|지점)|가맹점(?:번호|명|상호)|카드번호|카드명|결제일자?|(?:조회|거래)기간|(?:조회|출력|기준)일[자시]?|조회구분|과세기간|업태|종목|업종|주소|사업장(?:소재지|주소)?|전화번호|총?건수)$/;
const named = v => INFO.test(squash(v));
/* 한 칸에 「상호: 만든회사 대표자: 김가상」처럼 이름과 값을 함께 적은 것 */
function inline(v) {
  const s = String(v), out = []; let from = 0;
  // 쌍점 바로 앞의 낱말 셋까지에서 아는 이름을 찾는다. 「대표자 명」처럼 띄어 적기도 하고, 앞에 「■」나 「[조회조건]」이 붙기도 한다
  const close = to => { if (out.length) { const x = out.at(-1); x[1] = s.slice(from, to).replace(/\s+[^\s:：]{2,14}\s*[:：].*$/, '').trim(); } };
  for (const m of s.matchAll(/[:：]/g)) {
    const words = [...s.slice(from, m.index).matchAll(/\S+/g)].slice(-3), at = words.map(w => [from + w.index, s.slice(from + w.index, m.index).replace(/^.*[\])】]/, '').replace(/^[^\p{L}\p{N}]+/u, '')]).find(([, k]) => named(k));
    if (at) { close(at[0]); out.push([squash(at[1]), '']); from = m.index + 1; }
  }
  close(s.length); return out;
}
/* 안내 칸의 이름과 값. 값은 오른쪽 칸에 있고, 이름만 나란한 줄이면 바로 아랫줄에 있다. 옆 칸도 이름이면 값이 빈 것이다 */
const factsOf = rows => rows.flatMap((row, i) => {
  const full = row.filter(Boolean), across = full.length > 1 && full.every(named);
  return row.flatMap((v, c) => { if (!v) return []; if (!named(v)) return inline(v); const next = (across ? rows[i + 1]?.[c] : row.slice(c + 1).find(Boolean)) || ''; return [[squash(v), named(next) ? '' : next]]; });
});
function ownerFrom(facts) {
  const of = re => facts.find(([k, v]) => v && re.test(k))?.[1] || '';
  return {no: bizNo(of(/^(사업자등록번호|사업자번호|등록번호)$/)), name: of(/^(상호|상호명|법인명상호)$/).slice(0, 60), boss: of(/^(대표자명|대표자|성명대표자|예금주|예금주명)$/).slice(0, 30)};
}
const ownerOf = (rows, until) => ownerFrom(factsOf(rows.slice(0, until)));
/* 표 위에 적힌 제목. 누구인지를 적은 값은 뺀다. 「종목 통신판매업」과 「상호 중고차매입」은 무슨 자료인지 말하는 글이 아니다 */
const WHO = /^(?:상호명?|법인명상호|대표자명?|성명대표자|성명|예금주명?|고객명|계좌명|통장(?:명|별명)|가맹점(?:명|상호)|업태|종목|업종|주소|사업장(?:소재지|주소)?)$/;
const titleOf = rows => { const mine = ([k, v]) => v && WHO.test(k), who = new Set(factsOf(rows).filter(mine).map(x => x[1])); return rows.flat().map(v => (who.has(v) ? '' : inline(v).filter(mine).reduce((s, [, w]) => s.replace(w, ''), String(v)))).filter(Boolean).join(' '); };
/* 계좌번호. 「123-456-789***01」처럼 가린 번호는 앞부분만 떼어 쓰지 않고 가린 꼴 그대로 준다. 숫자로만 된 것이 아니면 어느 계좌인지 확실하지 않은 것이다 */
function accountOf(rows, until = rows.length) {
  const top = rows.slice(0, until), told = factsOf(top).find(([k, v]) => k === '계좌번호' && /^[\d\s*＊xX●○•#-]{8,30}$/.test(v)), m = told ? [0, told[1]] : /계좌번호[^\d*＊xX●○•#]{0,12}([\d*＊xX●○•#-]{8,30})/.exec(top.map(r => r.join(' ')).join(' '));
  return m && /\d/.test(m[1]) ? m[1].replace(/[\s-]/g, '') : '';
}
/* 거래 없이 안내 칸만 있는 작은 표인가. 웹 문서는 사업자와 계좌를 거래 표 위의 다른 표에 적는다. 안내 칸의 이름과 값이 아닌 글이 섞여 있으면 아니다 */
function infoOf(rows) {
  if (rows.length > 15) return null;
  const says = [];
  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i].filter(Boolean);
    // 이름만 나란한 줄의 아랫줄은 그 값이다. 이름이 없는 칸에 다른 글이 있으면 안내 표가 아니다
    if (cells.length > 1 && cells.every(named) && rows[i + 1] && !rows[i + 1].some(named)) { if (rows[i + 1].some((v, c) => v && !rows[i][c])) return null; i++; continue; }
    if (cells.length === 1 && !named(cells[0]) && !inline(cells[0]).length) { if (/\d{5}/.test(cells[0])) return null; says.push(cells[0]); continue; }
    for (let c = 0; c < cells.length; c++) if (named(cells[c])) { if (cells[c + 1] && !named(cells[c + 1])) c++; } else if (!inline(cells[c]).length) return null;
  }
  const facts = factsOf(rows);
  return facts.some(([, v]) => v) ? {title: says.join(' '), ...ownerFrom(facts), acct: accountOf(rows)} : null;
}

/* ── 무슨 자료인가 ── */
/* 이름에서 회사 꼴과 빈칸을 뺀 것. 두 글자는 넘어야 같은 곳인지 견준다 */
const plainName = v => squash(String(v ?? '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)/g, '')), sameName = (a, b) => { const x = plainName(a), y = plainName(b); return x.length > 1 && y.length > 1 && (x.includes(y) || y.includes(x)); };
/* 카드 매출 가운데 카드사가 아니라 결제대행이나 네이버페이 같은 곳을 거친 자료인가. 같은 달이라도 신용카드 자료와 다른 매출이다. 홈택스의 「신용카드·판매(결제)대행 매출자료」는 둘을 함께 담은 것이다(모두) */
const viaOf = (...says) => {
  // 어느 페이인지 적혀 있으면 그것이 먼저다. 제목이 「간편결제 매출내역」뿐이면 파일 이름에서 찾는다
  const agent = s => /결제대행|판매대행|간편결제/.test(s), all = says.map(squash);
  for (const s of all) { const via = agent(s) && /신용카드/.test(s) ? '모두' : storeOf(s); if (via) return via; }
  return all.some(agent) ? '대행' : '';
};
/* 거래인 줄. 날짜를 읽을 수 있고 「합계」라고 적히지 않은 것이다. 그런 줄이 없으면 있는 줄을 다 본다 */
const dealsOf = (rows, body, at, n) => { const all = rows.slice(body, body + n), list = all.filter(r => (at.date === undefined || when(r[at.date])) && !WHOLE.test(squash(r[at.shop]))); return list.length ? list : all; };
/* 답이 'either'면 판 자료인지 산 자료인지 적혀 있지 않은 승인내역이다 */
function kindOf({at, rows, body, head, title, name, my, shop}) {
  // 파일 이름은 사람이 바꿀 수 있다. 표 제목에 무슨 자료인지 적혀 있으면 그것만 믿는다
  const top = squash(title), say = /매출|매입|판매|지출증빙|사업용|사용내역|이용내역|이용대금/.test(top) ? top : top + '|' + squash(name), has = k => at[k] !== undefined;
  if (has('approve') && has('seller') && has('buyer')) {
    const body1 = rows.slice(body, body + 30), hit = k => body1.filter(r => my && bizNo(r[at[k]]) === my).length;
    // 판 것과 산 것이 한 목록에 섞여 있어도 된다. 어느 쪽인지는 readRows가 줄마다 다시 가른다
    if (hit('seller') || hit('buyer')) return hit('seller') >= hit('buyer') ? 'io' : 'ii';
    // 내 사업자번호를 모르면 모든 줄에 같은 번호가 서는 쪽이 나다
    // 상대의 번호가 가려져 있으면 그 사람이 여럿인지 모르니 이것으로 정하지 않는다. 표 제목에 적힌 것과 어긋나면 여쭙는다
    const one = k => new Set(body1.map(r => bizNo(r[at[k]])).filter(Boolean)).size, [s, b] = [one('seller'), one('buyer')], same = body1.length > 2 && Math.min(s, b) === 1 && Math.max(s, b) > 1 ? (s === 1 ? 'io' : 'ii') : '';
    const told = v => (/매출/.test(v) && !/매입/.test(v) ? 'io' : /매입/.test(v) && !/매출/.test(v) ? 'ii' : ''), says = told(top);
    return says && same && says !== same ? '' : says || same || told(say);
  }
  if (has('out') && has('inn')) return 'bank';
  if (has('left') && (has('total') || has('out') || has('inn')) && (has('flow') || has('desc'))) return 'bank';
  // 카드사의 「매입」은 우리가 판 전표를 카드사가 사들였다는 말이기도 하다. 가맹점수수료가 적혀 있으면 판 쪽의 자료다
  // 「매출전표 수취내역」은 물건을 사고 받은 전표다. 사업용 카드, 지출증빙, 공제 여부처럼 산 쪽에만 있는 말이 있으면 「매출」이라는 낱말로 우리 가게의 것이라고 보지 않는다
  const got = /매출전표[^|]{0,4}수취|수취[^|]{0,6}매출전표/, sure = /지출증빙|사업용/.test(say) || got.test(say) || has('deduct');
  const spend = /지출증빙|사업용|사용내역|이용내역|이용대금/.test(say) || got.test(say), buys = spend || /매입/.test(say), sells = /매출|판매/.test(say.replace(/매출전표[^|]{0,4}수취|수취[^|]{0,6}매출전표/g, '')), cashy = /현금영수증/.test(top) || (!/카드/.test(top) && /현금영수증/.test(squash(name))) || has('means');
  if (!spend && !cashy && has('fee') && /^가맹점수수료/.test(squash(head[at.fee])) && (has('total') || has('supply'))) return 'card';
  // 앞의 몇 줄만 보고 정하지 않는다. 뒤에 다른 가맹점이 나오면 하나뿐인 표가 아니다
  const deals = has('shop') || has('shopNo') ? dealsOf(rows, body, at, rows.length) : [], shops = has('shop') ? new Set(deals.map(r => squash(r[at.shop])).filter(Boolean)).size : 0;
  // 가맹점이 모든 줄에 하나뿐이고 매출 자료라고 적혔거나, 적힌 가맹점 사업자번호가 모두 내 번호이면 그 가맹점은 우리 가게다. 매장과 온라인을 다른 이름으로 적기도 한다
  const nos = my && has('shopNo') ? deals.map(r => bizNo(r[at.shopNo])).filter(Boolean) : [], own = nos.length > 0 && nos.every(n => n === my), named = own && /^가맹점/.test(squash(head[at.shopNo])), mine = has('shop') && ((shops === 1 && sells && !sure && !(cashy && buys)) || named);
  // 가맹점 사업자번호가 내 번호이면 「매입」이라고 적혀 있어도 우리 가게가 판 것이다
  const only = buys && !sells && !named;
  // 가맹점이 하나뿐인데 판 것인지 산 것인지 적혀 있지 않으면, 그 이름이 우리 가게일 때만 매출로 본다. 혼자 정하지 않고 여쭙는다
  const bought = spend || has('deduct') || ['date', 'shop', 'total'].some(k => has(k) && /이용|사용/.test(squash(head[at[k]])));
  if (shops === 1 && !mine && !sells && !bought && !(cashy && buys) && (has('total') || has('supply')) && (has('card') || has('cardNo') || has('approve'))) {
    // 이름이 같아도 사업자번호가 내 것과 다르면 남의 가게다
    const line = deals.find(r => squash(r[at.shop])), no = has('shopNo') ? bizNo(line[at.shopNo]) : '';
    // 이름의 일부만 같은 곳(「솔리오」와 「솔리오문구」)은 남의 가게일 수 있어 여쭙는다
    const other = !!(my && no && no !== my);
    if (!other && plainName(shop).length > 1 && plainName(line[at.shop]) === plainName(shop)) return cashy ? 'cash' : 'card';
    // 「매입」이라고 적혀 있고 사업자번호까지 남의 것이면 쓴 돈이다. 상호만 다른 것은 단말기에 적어 둔 우리 가게의 다른 이름일 수 있어 여쭙는다
    if (!buys || !other) return 'either';
  }
  // 「사업자등록번호」라고만 적힌 칸이 모두 내 번호이고 가맹점이 여럿이면, 우리 매장이 여럿인지 쓴 사람의 번호를 적은 것인지 모른다
  // 현금영수증은 가맹점이 하나여도 우리 가게의 이름이 아니면 모른다
  if (own && !named && (cashy ? shops > 0 && !buys && !(shops === 1 && plainName(shop).length > 1 && plainName(deals.map(r => r[at.shop]).find(Boolean)) === plainName(shop)) : shops > 1) && !sells && !bought && (has('total') || has('supply'))) return 'either';
  // 「현금영수증 발급내역」은 우리가 끊어 준 것일 수도, 받은 것일 수도 있다
  if (cashy && !spend && !buys && !sells && !mine && !has('deduct') && has('shop') && /발급|발행/.test(say) && (has('total') || has('supply'))) return 'either';
  // 판 것인지 산 것인지는 카드와 같은 말로 가른다. 두 말이 함께 적혔거나, 거래처 칸이 비어 있고 아무 말도 없으면 여쭙는다
  if (cashy && (has('total') || has('supply'))) return mine || own ? (only ? 'biz' : 'cash') : has('deduct') || (buys && !sells) ? 'biz' : buys ? 'either' : sells || !has('shop') ? 'cash' : shops ? 'biz' : 'either';
  if (has('shop') && !mine && (has('total') || has('supply')) && (!sells || buys)) return 'biz';
  // 가맹점 칸이 없는 표. 공제 여부나 「사업용」이라는 말이 있으면 쓴 것이고, 「이용금액」이나 「매입」만으로는 판 것인지 쓴 것인지 모른다
  // 「법인카드 승인내역」처럼 판 것이라는 말(매출 금액, 결제대행, 내 사업자번호)이 하나도 없는 표도 여쭙는다
  const tells = own || !!viaOf(title, name) || ['total', 'supply', 'count'].some(k => has(k) && /매출|판매/.test(squash(head[at[k]])));
  if (!has('shop') && !sells && (bought || only || !tells) && (has('total') || has('supply')) && (has('card') || has('cardNo') || has('approve') || has('count'))) return has('deduct') || spend ? 'biz' : 'either';
  if ((has('total') || has('supply')) && (has('count') || has('card') || has('cardNo') || has('approve')) && (sells || mine || !has('shop'))) return only ? 'biz' : 'card';
  return '';
}

/* ── 거래 줄 ── */
const hash = s => createHash('sha256').update(s).digest('base64url').slice(0, 22);
/* 날짜, 승인번호, 금액으로 세운 열쇠가 같은 줄이라도 카드사나 사업자번호가 다르면(differs) 다른 거래다. 먼저 온 줄이 그 열쇠를 쓰고, 다른 거래의 줄은 farId를 쓰면서 처음 열쇠를 base에 적어 둔다.
   같은 거래의 줄을 찾을 때는 늘 base가 같은 줄끼리 견준다. 그래서 어느 줄이 먼저 적혔는지와 상관없이 같은 거래는 한 열쇠에 모인다(시트끼리는 아래의 readTable, 파일끼리는 solio-tax-book.cjs의 settleIds) */
const baseOf = r => r.base || r.id, farId = r => r.kind + ':' + hash([baseOf(r), issuerIn(r), r.no || ''].join('|'));
/* 같은 base의 줄들(list) 가운데 r과 같은 거래인 것. 여럿이면 같은 카드사가 적힌 것이 먼저다 */
const twinOf = (list, r) => { const l = list.filter(x => !differs(x, r)); return l.find(x => issuerIn(x) === issuerIn(r)) || l[0]; };
/* 줄 r에 앞에 온 같은 거래(was)의 열쇠를 준다 */
const keyed = (r, was) => { const {base, ...x} = r; return {...x, id: was.id, ...(was.base ? {base: was.base} : {})}; };
const CANCEL = /취소|환불|반품/;
/* 모두 면세라는 말인가. 「과세/면세」나 「면세포함」처럼 섞어 적은 것은 적힌 세액을 따른다 */
const noTax = s => /면세|비과세|영세율/.test(s) && !/과세|포함|일부|혼합|복합/.test(s.replace(/비과세/g, ''));
/* 승인인지 취소인지 적는 칸. 「매출구분」에는 일시불이라고만 적고 「상태」에 취소를 적는 파일이 있어 있는 대로 다 본다 */
const STATE = /^(?:승인|매출|거래|결제|처리)?(?:구분|상태|유형)$/;
/* 줄 하나가 통째로 합계임을 말하는 칸 */
const WHOLE = /^(?:합계|소계|총계|누계|총합계|월계|일계|전체|계)$/;
/* 앞의 칸에 합계라고 적힌 줄인가. 「푸른세무회계」와 「대한기계」는 거래처다 */
const isSum = cells => { const all = [...cells, cells.join('')].map(squash); return /합계|소계|총계|누계/.test(all.at(-1)) || all.some(v => WHOLE.test(v) || /\d[년월일]계$/.test(v)); };
/* 돈이 오간 뒤의 잔액은 앞줄과 견주는가(-1, 옛것부터) 뒷줄과 견주는가(1, 새것부터). 금액이 고만고만해 어느 쪽으로도 맞으면 날짜가 흐르는 쪽을 따르고, 그래도 모르면 0이다. 날짜가 흐르는 쪽과 어긋나면(ok가 거짓) 조회에서 빠진 거래가 있어 우연히 맞은 것이라 믿지 않는다 */
function stepOf(list, at, moved) {
  const day = list.map(r => { const d = when(r[at.date]); return d?.day ? d.day + (d.time || (at.time === undefined ? '' : clockOf(String(r[at.time] ?? '').trim()))) : ''; }).filter(Boolean), flow = day.length < 2 || day[0] === day.at(-1) ? 0 : day[0] < day.at(-1) ? -1 : 1;
  const fit = d => list.reduce((n, _, i) => n + (moved(i, i + d) ? 1 : 0), 0), up = fit(-1), down = fit(1);
  const step = up === down ? flow : up > down ? -1 : 1;
  return {up, down, step, ok: !flow || step === flow};
}
const movedBy = (left, g) => (i, j) => (left[i] === null || left[j] === null || left[i] === undefined || left[j] === undefined || !g[i] ? 0 : Math.abs(left[i] - left[j]) === Math.abs(g[i]) ? Math.sign(left[i] - left[j]) : 0);
/* 입금과 출금 칸이 따로 있는 통장에서, 음수로 적은 출금이 나간 돈인가를 줄마다 준다. 잔액이 줄었으면 나간 돈이고 늘었으면 되돌아온 돈이다.
   잔액으로 알 수 없는 줄은 이 통장이 출금을 음수로 적는 곳일 때(다른 줄의 잔액이 그렇거나 양수인 출금이 없을 때) 나간 돈으로 보되, 취소라는 말이 있으면 되돌아온 돈이다 */
function minusOut(list, at, num) {
  if (at.out === undefined) return [];
  const pays = list.map(r => num(r, 'out') ?? 0), neg = pays.flatMap((n, i) => (n < 0 ? [i] : []));
  if (!neg.length) return [];
  const moved = movedBy(list.map(r => num(r, 'left')), list.map((r, i) => pays[i] || (num(r, 'inn') ?? 0))), {step, ok} = stepOf(list, at, moved), went = pays.map((n, i) => (n < 0 && ok ? moved(i, i + step) : 0)), fell = went.filter(n => n < 0).length, rose = went.filter(n => n > 0).length;
  const rule = fell || rose ? fell > rose : !pays.some(n => n > 0);
  return pays.map((n, i) => n < 0 && (went[i] ? went[i] < 0 : rule && !CANCEL.test(list[i].join(' '))));
}
/* 「입금취소」는 되돌린 돈이고, 「취소입금」은 취소해서 들어온 돈이다 */
const turned = f => /(?:입금|예입|맡기신|출금|지급|인출|이체|찾으신|^입|^출)[^입출]*(?:취소|정정)/.test(f);
/* 금액이 한 칸뿐인 통장에서 돈이 온 쪽과 간 쪽. 구분 칸, 부호, 잔액이 늘고 준 것 차례로 본다. 끝내 모르면 ''이고, 짐작해서 매출로 적지 않는다. num: 칸마다 적힌 단위까지 맞춘 금액 */
function sidesOf(list, at, num) {
  const g = list.map(r => num(r, 'total') ?? 0), up1 = list.map(r => at.total !== undefined && plus(r[at.total])), left = list.map(r => num(r, 'left'));
  const moved = movedBy(left, g), {up, down, step, ok} = stepOf(list, at, moved);
  const went = list.map((_, i) => (ok ? moved(i, i + step) : 0)), says = list.map(r => { const f = at.flow === undefined ? '' : squash(r[at.flow]); return {f, to: /출금|지급|인출|이체출|찾으신|^출$/.test(f) ? 'out' : /입금|예입|맡기신|^입$/.test(f) ? 'in' : ''}; });
  // 나간 돈을 음수로 적는 통장인가. 양수인 줄의 잔액이 줄었거나 음수인 줄의 잔액이 늘었으면, 음수는 취소한 줄일 뿐이다
  const outs = g.some((n, i) => n > 0 && says[i].to === 'out' && !/취소|정정/.test(says[i].f)), sure = Math.max(up, down) >= 3 && up !== down, signed = !outs && g.some(n => n < 0) && !g.some((n, i) => (n > 0 && went[i] < 0) || (n < 0 && went[i] > 0)), turn = {in: 'out', out: 'in'};
  return list.map((r, i) => {
    const {f, to} = says[i], d = went[i] ? (went[i] > 0 ? 'in' : 'out') : '';
    // 「입금취소」와, 입금인데 음수인 줄은 되돌린 돈이다. 출금을 늘 음수로 적는 통장에서는 음수가 되돌렸다는 뜻이 아니다
    const word = !to ? '' : turned(f) || (g[i] < 0 && (to === 'in' || outs)) ? turn[to] : to;
    // 잔액이 줄마다 맞아떨어져도 구분 칸에 적힌 쪽과 다르면 조회에서 빠진 거래 때문일 수 있다. 어느 쪽도 고르지 않고 못 읽은 줄로 알린다. 한두 줄만 맞았으면 구분 칸에 적힌 것이 먼저다
    if (word) return d && sure && d !== word ? '' : word;
    if (d && (sure || !up !== !down)) return d;
    if (signed) return g[i] < 0 ? 'out' : 'in';
    return d || (up1[i] ? 'in' : '');
  });
}
/* 통장에 「구분」과 「거래구분」이 함께 있으면, 들어온 돈인지 나간 돈인지가 적힌 쪽을 본다. 다른 쪽에는 「타행이체」 같은 방법만 적혀 있다 */
const WAY = /출금|지급|인출|이체출|찾으신|^출$|입금|예입|맡기신|^입$/;
function flowAt(at, head, rows) {
  if (at.flow === undefined) return at;
  const taken = PICK.map(k => at[k]), n = c => rows.reduce((a, r) => a + (WAY.test(squash(r[c])) ? 1 : 0), 0);
  let best = at.flow, most = n(best);
  head.forEach((h, c) => { if (c !== at.flow && !taken.includes(c) && NAMES.flow.includes(label(h)) && n(c) > most) { best = c; most = n(c); } });
  return best === at.flow ? at : {...at, flow: best};
}
/* 같은 달의 합계 줄이 또 있으면 앞의 줄에 더한다. 한쪽에만 세액이 적혔으면 적힌 것은 지키고, 안 적힌 쪽은 금액의 11분의 1로 센다 */
function plusMonth(was, t) {
  const g = was.g + t.g, part = x => x.taxed ?? (x.mix && x.vat ? x.vat * 11 : x.g);
  if (was.mix || t.mix) Object.assign(was, {mix: true, taxed: part(was) + part(t)});
  if (was.vat !== undefined || t.vat !== undefined) { const vat = x => x.vat ?? Math.round(x.g / 11); was.vat = vat(was) + vat(t); }
  // 건수를 적지 않은 줄이 섞이면 모두 몇 건인지 모른다
  if (was.count !== undefined && t.count !== undefined) was.count += t.count; else delete was.count;
  for (const k of ['took', 'back']) if (was[k] || t[k]) was[k] = (was[k] || 0) + (t[k] || 0);
  was.g = g; if (t.fee !== undefined) was.fee = (was.fee || 0) + t.fee;
}
/* ── 합계 줄 ── */
/* LAST: 앞의 것을 다 더해 온 값. STEPS: 두 말이 같은 날에 함께 적혔을 때 잘게 나뉜 것부터 */
const LAST = /^(?:누계|총)/, STEPS = ['일계', '소계', '합계', '계', '전체', '월계'], monthOf = t => t.date.slice(0, 7);
/* 그 합계에 들 수 있는 줄인가. 자료나 오간 쪽, 매장, 카드사가 서로 다르게 적혔으면 아니다 */
const beside = (t, x) => t.kind === x.kind && (t.dir || '') === (x.dir || '') && !(t.store && x.store && t.store !== x.store) && !(t.card && x.card && sureCo(t.card) && sureCo(x.card) && sureCo(t.card) !== sureCo(x.card));
const tally = list => ({list, n: list.length, net: sum(list, x => x.g), plus: sum(list, x => Math.max(0, x.g)), up: sum(list, x => (x.g > 0 ? x.count || 1 : 0)), down: sum(list, x => (x.g < 0 ? x.count || 1 : 0))});
/* 셀 줄(on)을 어떻게 더한 것이 그 합계 줄과 맞는지 찾는다: 다 더한 것, 그달, 그날, 바로 앞이나 뒤에 이어진 것, 그날까지 쌓인 것. sums: 표의 합계 줄. → 맞은 묶음이나 null
   합계는 취소를 뺀 금액으로도, 빼기 전의 금액으로도 적는다. 취소한 금액이 적혀 있으면 뺀 금액이 맞아야 하고, 물린 줄을 더한 것이 그 금액을 넘을 수 없다. took은 읽을 때 이미 뺀 것, back은 뺀 금액인지 몰라 그대로 둔 것, none은 취소가 0원이라고 적힌 것이다. 적힌 금액끼리 셈이 어긋나는 합계(odd)는 아무것도 말해 주지 않는다. 한두 줄과 금액이 같은 것은 우연일 수 있어 건수까지 본다.
   「월계」는 그달의 줄로만, 「일계」는 그날의 줄로만 맞춰 본다. 「합계」라고만 적힌 줄도 그달에 다른 줄이 없으면 그달의 매출일 수 있어, 다른 달의 줄을 더한 값과 같다고 빼지 않는다 */
function checker(on, sums) {
  const memo = new Map(), days = index(on, x => x.date), months = index(on, monthOf), runs = new Map(), line = [...on.map(x => [x.line, x, true]), ...sums.map(x => [x.line, x, false])].sort((a, b) => a[0] - b[0]);
  for (const word of new Set(sums.map(t => t.whole || ''))) { let run = [], last = null; for (const [, x, own] of line) if (own) run.push(x); else if ((x.whole || '') === word) { runs.set(x, [run]); if (last) runs.get(last).push(run); last = x; run = []; } if (last) runs.get(last).push(run); }
  const of = (at, list, t) => { const k = [at, t.kind, t.dir || '', t.store || '', sureCo(t.card || '')].join('|'); let v = memo.get(k); if (!v) memo.set(k, v = tally((list || []).filter(x => beside(t, x)))); return v; };
  const fits = (t, v, day = false) => {
    const cut = v.plus - v.net;
    if (!v.n || t.odd || !(t.took ? v.net === t.g && cut <= t.took : t.back ? (v.net === t.g - t.back && cut <= t.back) || (v.net === t.g && cut === t.back) : t.g === v.net || (t.g && t.g === v.plus && !t.none))) return false;
    // 합계라고 적힌 거래일 수도 있는 줄은 한두 건과 금액이 같다는 것만으로 합계로 보지 않는다
    if (!t.sum && !t.month && !t.foot) return (v.n > 2 || !t.time) && (!day || v.n > 1);
    return v.n > 2 || ((!t.count || [v.up + v.down, v.up, v.up - v.down].includes(t.count)) && !(v.n === 1 && t.date && v.list[0].date !== t.date && !LAST.test(t.whole || '')));
  };
  return t => {
    const last1 = !t.date || LAST.test(t.whole || ''), just = last1 ? '' : t.whole === '일계' ? 'day' : t.whole === '월계' || (t.month && !t.whole) ? 'month' : '', inMonth = t.date ? months.get(monthOf(t)) || [] : [], onDay = t.date ? days.get(t.date) || [] : [];
    const sets = just === 'day' ? [[t.date, onDay, true]] : just ? [[monthOf(t), inMonth]] : [...(last1 || inMonth.some(x => beside(t, x)) ? [['', on]] : []), ...(t.date ? [[monthOf(t), inMonth], [t.date, onDay, true]] : [])];
    const run = l => tally(l.filter(x => beside(t, x) && (just === 'day' ? x.date === t.date : !just || monthOf(x) === monthOf(t)))), there = v => last1 || v.list.some(x => monthOf(x) === monthOf(t));
    const hit = sets.map(([at, l, day]) => [of(at, l, t), day]).find(([v, day]) => fits(t, v, day))?.[0] || (runs.get(t) || []).map(run).find(v => fits(t, v) && there(v));
    if (hit || !t.date || !last1) return hit || null;
    return [4, 7, 0].map(n => of('~' + n + t.date, on.filter(x => x.date <= t.date && x.date.slice(0, n) === t.date.slice(0, n)), t)).find(v => fits(t, v)) || null;
  };
}
/* 가장 많은 날(달)에 적힌 말 */
function wordOf(list, key) {
  const met = new Map(); for (const t of list) { if (!met.has(t.whole)) met.set(t.whole, new Set()); met.get(t.whole).add(key(t)); }
  const [word = '', at = new Set()] = [...met].sort((a, b) => b[1].size - a[1].size || STEPS.indexOf(a[0]) - STEPS.indexOf(b[0]))[0] || [];
  return {word, n: at.size};
}
/* 표 하나에는 낱낱과 하루 합계, 달 합계, 누계가 섞여 있을 수 있다. 달마다 가장 잘게 나뉜 것 하나만 세고, 나머지는 그것을 더한 값과 맞는지 대 보는 데만 쓴다.
   맞지 않으면 넣지 않은 줄로 알리고, 읽은 금액을 여쭌다(off). foots: 날짜 없이 맨 아래에 적힌 합계. → rows: 셀 줄, proved: 셀 줄이 모두 적힌 합계와 맞았는가 */
function countable(out, foots, skipped) {
  const fine = new Set(out.filter(t => !t.whole && !t.month).map(monthOf)), base = [], rest = [], left = [], lone = [], lasts = [], proof = new Set();
  for (const t of out) (t.whole || (t.month && fine.has(monthOf(t))) ? rest : base).push(t);
  if (!rest.length && !foots.length) return {rows: base, off: false, proved: false};
  const sums = [...rest, ...foots], first = base.length ? checker(base, sums) : () => null, byDate = index(base, x => x.date), byMonth = index(base, monthOf), total = t => t.month || t.sum;
  const day = wordOf(rest.filter(t => t.sum && !LAST.test(t.whole)), t => t.date), month = wordOf(rest.filter(t => t.month && t.whole && !LAST.test(t.whole)), t => t.month);
  // 취소를 빼기 전의 금액과만 맞은 합계는 취소한 줄이 맞는지까지 말해 주지 않는다
  let off = false; const good = (v, t) => { for (const x of v.list) if (x.g >= 0 || t.back || t.g === v.net) proof.add(x); };
  for (const t of rest) {
    const mine = t.month ? byMonth.get(t.month) : [...(byDate.get(t.date) || []), ...(byMonth.get(monthOf(t)) || []).filter(x => x.month)];
    // 0원이라고 적힌 합계는 셀 것은 아니고, 맞춰 볼 줄이 있을 때만 견준다
    if (!t.g && t.sum && !LAST.test(t.whole) && !(mine || []).some(x => beside(t, x))) continue;
    if (!total(t) || !t.g && t.sum || (mine || []).some(x => beside(t, x)) || base.length === 1) { left.push(t); continue; }
    if (LAST.test(t.whole)) { lasts.push(t); continue; }
    // 날마다 같은 말로 적힌 합계는 금액이 우연히 나머지를 더한 것과 같아도 그날의 매출이다
    const w = t.month ? month : day, hit = w.n > 1 && t.whole === w.word ? null : first(t);
    if (hit) good(hit, t); else lone.push(t);
  }
  // 낱낱이 없는 날이나 달의 합계는 그것이 매출이다. 두 말이 함께 적혔으면 한 가지 말만 센다
  const on = [...base], take = (list, word) => { const words = new Set(list.map(t => t.whole)), w = words.has(word) ? word : STEPS.find(x => words.has(x)) || [...words][0]; for (const t of list) (t.whole === w ? on : left).push(t); };
  for (const list of index(lone, monthOf).values()) { const days = list.filter(t => !t.month); if (days.length) { for (const l of index(days, t => t.date).values()) take(l, day.word); left.push(...list.filter(t => t.month)); } else take(list, month.word); }
  // 누계와 총계뿐인 달은 가장 큰 것 하나가 그 달의 매출이다
  if (lasts.length) { const now = on.length ? checker(on, sums) : () => null, has = new Set(on.map(monthOf)); for (const [m, list] of index(lasts, monthOf)) { const open = list.filter(t => { const hit = now(t); if (hit) good(hit, t); return !hit; }).sort((a, b) => b.g - a.g); if (!has.has(m) && open.length) on.push(open.shift()); left.push(...open); } }
  const added = on.length > base.length, last = added ? checker(on, sums) : first;
  for (const t of left) { const hit = last(t) || (added && first(t)); if (hit) good(hit, t); else { skipped.push(t.line); off = true; } }
  // 맨 아래의 「누계」에는 이 표에 없는 앞 달의 것까지 들어 있기도 하다
  for (const t of foots) { const hit = last(t); if (hit) good(hit, t); else if (!/^누계/.test(t.whole)) off = true; }
  const proved = !off && on.length > 2 && on.every(x => proof.has(x));
  return {rows: on.sort((a, b) => a.line - b.line), off: off || (added && (base.length > 0 || !proved)) || on.some(t => t.twice), proved};
}
/* common: 한 파일의 시트들이 함께 쓰는 셈. 계좌도 시각도 승인번호도 없는 같은 줄이 두 시트에 있으면 다른 거래로 센다 */
function readRows({kind, at: said0, rows, body, head: names, title, name: called = '', my, account, named, sig, file, tab = 0, helped = false, common = new Map(), sums = new Set(), branch = ''}) {
  const at = kind === 'bank' ? flowAt(said0, names, rows.slice(body)) : said0, cell = (r, k) => (at[k] === undefined ? '' : String(r[at[k]] ?? '').trim()), unit = unitOf(title, true) || 1, by = Object.fromEntries(Object.entries(at).map(([k, c]) => [k, k === 'count' ? 1 : unitOf(names[c]) || unit])), num = (r, k) => amount(cell(r, k), by[k]);
  // 세금계산서에는 「상호」가 두 번 나온다. 사업자번호 칸 바로 뒤부터 다음 사업자번호 칸 앞까지에 있는 것이 그 번호의 상호다
  const head = names.map(squash), ends = ['seller', 'buyer'].map(k => at[k]).filter(c => c !== undefined);
  const isName = h => /^(?:상호|상호명|법인명|상호법인명|법인명상호)$/.test(h), isBoss = h => /^(?:대표자명?|대표자성명|성명대표자|성명)$/.test(h), upward = ends.length === 2 && !head.some((h, i) => i > Math.max(...ends) && isName(h)) && head.some((h, i) => i < Math.min(...ends) && isName(h));
  // 「공급자 상호」처럼 누구의 것인지 적혀 있으면 그것이다. 상호가 번호보다 앞에 서는 표는 바로 앞의 것이다
  const nameAfter = (k, is = isName) => {
    if (at[k] === undefined) return -1;
    const tag = k === 'seller' ? '공급자' : '공급받는자', full = head.findIndex(h => h.startsWith(tag) && is(h.slice(tag.length)));
    if (full >= 0) return full;
    const [from, to] = upward ? [Math.max(-1, ...ends.filter(c => c < at[k])) + 1, at[k]] : [at[k] + 1, Math.min(head.length, ...ends.filter(c => c > at[k]))];
    for (let i = from; i < to; i++) if (is(head[i])) return i;
    return -1;
  };
  // 승인번호 칸의 「-」와 「없음」, 0뿐인 것은 번호가 아니다
  const apNo = r => { const s = cell(r, 'approve').replace(/\s/g, ''); return /[1-9]/.test(s) || (/\d/.test(s) && /[a-z]/i.test(s)) ? s : ''; };
  const from = '@' + file + '#' + tab, seen = new Map(), heads = new Map(), out = [], skipped = [], data = rows.slice(body), side = kind === 'bank' && at.inn === undefined && at.out === undefined ? sidesOf(data, at, num) : null, minus = kind === 'bank' && !side ? minusOut(data, at, num) : [], lone = [], foots = [], bills = new Set();
  // 통장의 잔액이 그 줄에서 늘었는가(1), 줄었는가(-1), 모르는가(0)
  const move2 = kind === 'bank' ? (() => { const moved = movedBy(data.map(r => num(r, 'left')), data.map(r => num(r, 'inn') || num(r, 'out') || num(r, 'total') || 0)), {step, ok} = stepOf(data, at, moved); return i => (ok ? moved(i, i + step) : 0); })() : () => 0;
  // 「취소여부」 칸은 Y와 N으로 적기도 한다. 「미취소」와 「취소없음」은 취소가 아니고, 「취소요청」과 「취소실패」는 아직 되돌린 것이 아니다
  const said = (v, yes) => { const s = squash(v); return !/(미|비)(취소|환불|반품)|(취소|환불|반품)(없|안|아님|아니|불가|실패|거절|거부|오류|요청|신청|접수|대기|예정|진행|중$|x$|n$)/.test(s) && (CANCEL.test(s) || (yes && /^(y|예|네|o|1|true)/.test(s))); };
  // 「승인구분」에는 일시불과 할부만 적고 「취소여부」를 따로 두는 파일이 있어 두 칸을 다 본다
  const marks = head.flatMap((h, c) => (STATE.test(h) ? [c] : [])), stated = r => [cell(r, 'state'), ...marks.map(c => String(r[c] ?? '').trim())];
  // 승인이 나지 않은 줄은 오간 돈이 없다
  // 「응답결과」와 「매입상태」를 따로 두는 파일도 있다. 매입상태의 「매입거절」은 승인은 난 결제라 그대로 둔다
  const col = re => head.flatMap((h, c) => (re.test(h) ? [c] : [])), answers = col(/^(?:응답|처리|승인|거래|결제)?결과$|^(?:응답|처리)(?:메시지|내용)$/), taking = col(/^매입(?:상태|구분|결과)$/), hears = (r, cols, re) => cols.some(c => re.test(squash(String(r[c] ?? ''))));
  const failed = r => stated(r).some(v => { const s = squash(v); return /실패|거절|거부|미승인|승인불가/.test(s) && !CANCEL.test(s); }) || hears(r, answers, /실패|거절|거부|미승인|불가|오류/) || hears(r, taking, /승인(?:실패|거절|거부|불가|오류)|미승인/);
  // 구분은 「취소」인데 처리상태는 「취소실패」나 「취소대기」인 줄은 물리려다 못 했거나 아직 물리지 않은 것이다. 오간 돈이 없다. 매입상태의 거절은 카드사가 대금을 아직 안 받은 것이라 보지 않는다
  const stuck = r => [cell(r, 'state'), cell(r, 'undo'), ...marks.filter(c => !taking.includes(c)).map(c => String(r[c] ?? ''))].some(v => /(?:취소|환불|반품)(?:불가|실패|거절|거부|오류|요청|신청|접수|대기|예정|진행|중$)/.test(squash(v)));
  // 승인 금액과 취소 금액 옆에 뺀 금액까지 적는 표가 있다. 셈이 맞으면 뺀 금액이 그 줄의 매출이다
  const nets = at.cancel === undefined ? [] : head.flatMap((h, c) => (c !== at.total && c !== at.cancel && NAMES.total.includes(h.replace(/\(.*$/, '')) ? [c] : [])), lefts = [...nets, ...col(/^[순실]매출금?액?원?$/)], won1 = (r, c) => amount(String(r[c] ?? '').trim(), unitOf(names[c]) || unit), netOf = (r, g, gone) => lefts.some(c => won1(r, c) === g - gone);
  // 총매출액 옆에 할인과 취소, 실매출액을 나눠 적는 표. 받은 돈은 실매출액이다
  const reals = at.cancel === undefined ? [] : col(/^실매출금?액?원?$/).filter(c => c !== at.total), offs = col(/^총?할인금?액?원?$/);
  /* 실매출액이 적힌 줄에서 총매출액과 받은 돈의 차이. 총매출액에서 할인과 취소를 뺀 것과 맞지 않으면 null, 실매출액이 없으면 undefined. 거래 줄도 맨 아래의 합계 줄도 이 식으로 본다 */
  const lessOf = (r, g, back, vat) => { const real = g > 0 ? reals.map(c => won1(r, c)).find(v => v !== null) : undefined, dc = real === undefined ? 0 : sum(offs, c => Math.abs(won1(r, c) || 0)); return real === undefined ? undefined : [back + dc, back].find(n => [0, Math.abs(vat || 0)].some(v => g - n - v === real)) ?? null; };
  // 매장을 나눠 적는 표의 매장. 두 매장의 같은 달 매출은 금액이 같아도 다른 매출이다
  const stores = col(/^(?:가맹점번호|가맹점명|매장명?|매장코드|지점명?|점포명?)$/), storesIn = r => stores.map(c => squash(String(r[c] ?? ''))).filter(Boolean), storeIn = r => storesIn(r).filter(v => !WHOLE.test(v)).join('/') || branch;
  // 매장 칸에 매장 이름과 「전체」가 섞여 있으면 「전체」는 매장이 아니라 합계다
  const shared = data.some(r => storesIn(r).some(v => !WHOLE.test(v)));
  const undone = r => stated(r).some(v => said(v, false)) || said(cell(r, 'undo'), /여부$/.test(head[at.undo]));
  // 세액이 받거나 낸 돈의 다섯에 하나를 넘으면 칸이 밀린 것이다. 할인한 요금은 열에 하나를 조금 넘기도 해서 넉넉히 본다
  const taxed = (vat, g) => Number.isSafeInteger(vat) && vat * g >= 0 && Math.abs(vat) <= Math.abs(g) / 5 + 10;
  // 면세 계산서 목록인가. 파일 이름은 사람마다 세금계산서를 「계산서」라고도 줄여 적어서 표 제목만 믿는다
  const exempt = /계산서/.test(title) && !/세금계산서/.test(squash(title));
  // 상대의 대표자는 상호 대신 그 이름으로 오간 돈을 알아보는 데 쓴다(solio-tax-bank.cjs의 payees, solio-bill-find.cjs). 메일과 영수 표시는 끊어 드린 것에만 남긴다. 다음에 그곳에 끊을 때 채우고, 이미 받고 끊은 것을 못 받은 돈으로 말하지 않는다
  const buyers = kind === 'io' || kind === 'ii' ? {boss: nameAfter('buyer', isBoss), seller: nameAfter('seller', isBoss), mail: head.findIndex(h => /^공급받는자이메일1?$/.test(h)), claim: head.findIndex(h => /^영수청구(?:구분)?$/.test(h))} : null, about = (r, k, n) => (buyers[k] < 0 ? '' : String(r[buyers[k]] ?? '').trim().slice(0, n));
  let unsure = 0, strange = 0;
  const via = kind === 'card' ? viaOf(title, called) : '';
  // 매입사 옆에 발급사가 따로 적혀 있고 같은 망이면 발급사를 쓴다. 우리카드와 하나카드는 둘 다 비씨로 매입돼도 다른 매출이다. 매입사 칸이 비었거나 「신용」처럼 카드의 종류만 적혀 있어도 발급사를 쓴다.
  // 카드사는 칸에 적힌 것이 먼저고, 칸이 없거나 「신용」「체크」 같은 카드의 종류만 적혀 있으면 제목과 파일 이름에 적힌 것이다
  const told = kind === 'card' && !via ? coTold(title) || coTold(called) : '', issuers = col(/^발급(?:카드)?사명?$/), cardOf = r => { const v0 = cell(r, 'card'), v = issuers.map(c => String(r[c] ?? '').trim()).find(x => x && (!coOf(v0) || coOf(x) === coOf(v0))) || v0; return told && /^(?:(?:신용|체크|직불|선불|기프트|개인|법인|국내|해외)(?:카드)?)*$/.test(squash(v)) ? told : v; };
  // 홈택스가 달마다 합쳐 주는 매출. 카드사와 단말기 회사가 저마다 올린 것을 다 담은 자료라, 같은 달의 다른 자료는 여기에 든 것이다
  const covers = kind === 'card' ? /신용카드(?:판매결제대행)?매출자료/.test(squash(title)) || (head.includes('승인년월') && (head.includes('매출액계') || head.includes('신용카드결제'))) : kind === 'cash' && /현금영수증.*누계/.test(squash(title));
  const top = squash(title), cashBuy = kind === 'biz' && (/현금영수증|지출증빙/.test(top) || at.means !== undefined || (!/카드/.test(top) && /현금영수증|지출증빙/.test(squash(called))));
  // 달마다 한 줄인 표는 날짜 칸에 그 달 1일이 들어 있기도 하다. 칸 이름이 「월」로 끝나거나, 건수가 있고 여러 달의 1일뿐이면 달 합계다
  const days = data.map(r => when(cell(r, 'date'))).filter(Boolean), monthly = /월$/.test(head[at.date]) || (at.count !== undefined && kind !== 'bank' && days.every(d => d.day?.endsWith('-01') && !d.time) && new Set(days.map(d => d.day)).size > 1 && !data.some(r => /\d/.test(apNo(r) + cell(r, 'time'))));
  // 날마다 한 줄로 합친 표. 「합계」라는 말이 없어도 승인번호와 시각, 카드번호가 하나도 없고 건수가 여럿인 줄이 있으면 하루치를 더한 것이다
  const daily = !monthly && at.count !== undefined && (kind === 'card' || kind === 'cash') && !days.some(d => d.time || d.month) && !data.some(r => /\d/.test(apNo(r) + cell(r, 'time') + cell(r, 'cardNo'))) && data.some(r => num(r, 'count') > 1 && when(cell(r, 'date'))?.day && !r.some(v => WHOLE.test(squash(v))));
  // 물리지 않은 결제의 승인번호. 결제 금액과 취소한 금액이 한 줄에 함께 적힌 표에서, 그 줄이 물린 줄인지 처음 결제한 줄인지 가린다
  const apOf = r => squash(apNo(r)).replace(/^0+(?=.)/, ''), firsts = new Map(), whenOf = r => { const d = when(cell(r, 'date')); return [d?.day || '', d?.time || clockOf(cell(r, 'time')) || '']; }, after = ([a, s], [b, t]) => !!a && !!b && (a > b || (a === b && !!s && !!t && s > t));
  if (at.cancel !== undefined) for (const r of data) { const k = apOf(r), g = num(r, 'total'); if (k && g > 0 && !num(r, 'cancel') && !undone(r)) firsts.set(k, [...(firsts.get(k) || []), {g, card: cardOf(r), at: whenOf(r)}]); }
  // 처음 결제한 금액은 물린 금액보다도, 물린 줄에 적힌 승인금액보다도 작을 수 없다
  const began = (r, g) => (firsts.get(apOf(r)) || []).some(x => x.g >= g && !after(x.at, whenOf(r)) && !differs({card: x.card}, {card: cardOf(r)}));
  // 달이나 날의 「승인금액」 옆에 「취소금액」이 있고 뺀 금액 칸이 없으면, 승인금액은 취소하기 전의 금액이다
  const gross = at.cancel !== undefined && !nets.length && /^총?승인금액|^총매출/.test(head[at.total] || '');
  data.forEach((r, i) => {
    const line = i + 1;
    if (r.torn || (r.cut && when(cell(r, 'date')))) { skipped.push(line); return; }
    let d = when(cell(r, 'date'));
    if (d?.day && monthly) d = {month: d.day.slice(0, 7)};
    // 날짜가 빈 줄도 금액이 있으면 빠뜨린 줄로 알린다. 합친 칸 때문에 날짜가 비기도 한다. 합계 시트가 따로 있는 파일의 품목 시트만 빼고 본다
    if (!d) { if (sums.size && at.total === undefined && (kind === 'io' || kind === 'ii')) return; const won = ['total', 'inn', 'out', 'supply'].map(k => num(r, k)).find(Boolean), sup = num(r, 'supply'), said1 = num(r, 'total') ?? (sup === null ? null : sup + (num(r, 'vat') || 0)), cells = r.filter(Boolean).length; const summed = isSum(r.slice(0, 3)); if (cells === 1 && won) lone.push([line, won]); else if (cells > 1 && (cell(r, 'date') || won) && !summed) skipped.push(line);
      // 맨 아래의 합계 줄은 읽은 금액을 검산하는 데 쓴다. 0원이라고 적힌 것도 맞춰 본다
      if (summed && cells > 1 && said1 !== null && ['card', 'cash', 'biz'].includes(kind)) foots.push({kind, line, foot: true, whole: r.map(squash).find(v => WHOLE.test(v)) || '합계', count: num(r, 'count') || 0, g: said1, ...(num(r, 'cancel') === 0 ? {none: true} : {}), ...((gone, less) => ({back: less ?? gone, ...(less === null ? {odd: true} : {})}))(Math.abs(num(r, 'cancel') || 0), lessOf(r, said1, Math.abs(num(r, 'cancel') || 0), num(r, 'vat')))});
      return; }
    const t = {kind, line, date: d.day || d.month + '-01', time: d.time || clockOf(cell(r, 'time')), src: String(sig || '').slice(0, 8)};
    if (d.month) t.month = d.month;
    // 아래로 합친 금액 칸은 품목이 여럿이어도 한 번 낸 돈이다. 승인번호나 날짜까지 함께 합쳤으면 앞줄과 같은 거래이고, 승인번호가 따로 있으면 다른 거래다. 어느 쪽인지 모르면 넣지 않은 줄로 알린다
    const held = k => at[k] !== undefined && !!r.held?.has(at[k]), paid = ['total', 'inn', 'out', 'supply'].find(k => num(r, k));
    if (held(paid) && !(apNo(r) && !held('approve'))) { if (!held('approve') && !(held('date') && (at.time === undefined || held('time')))) skipped.push(line); return; }
    // 같은 분에 있는 같은 금액을 가를 때만 초까지 본다
    const clock = t.time + (t.time ? secOf(cell(r, d.time ? 'date' : 'time')) : '');
    // 승인번호가 있거나 잔액이 그 금액만큼 오간 줄은 비고에 「합계」라고 적혀 있어도 거래다. 계산서는 상대의 사업자번호로도 안다
    const proof = apNo(r).length > 3 || ((kind === 'io' || kind === 'ii') && ['seller', 'buyer'].every(k => bizNo(cell(r, k)))) || (kind === 'bank' && move2(i) !== 0);
    const all1 = proof ? '' : [...['card', 'shop', 'desc'].map(k => cell(r, k)), ...stated(r), ...(shared ? storesIn(r) : [])].map(squash).find(v => WHOLE.test(v)); if (all1) t.whole = all1;
    // 날마다 적은 표의 「월계」는 그날이 아니라 그 달의 합계다
    if (all1 === '월계' && !t.month && (kind === 'card' || kind === 'cash')) { t.month = t.date.slice(0, 7); t.date = t.month + '-01'; }
    // 날마다 합계 한 줄씩 적는 매출 자료. 건별 줄이 하나라도 있는 표에서는 아래에서 뺀다
    if ((t.whole || daily) && !t.month && (kind === 'card' || kind === 'cash')) t.sum = true;
    let key;
    if (kind === 'io' || kind === 'ii') {
      // 합계가 적힌 시트에 이미 있는 계산서의 품목 줄은 같은 돈을 나눠 적은 것이다
      if (at.total === undefined && sums.has(apNo(r))) return;
      // 내 번호를 알면 줄마다 내가 판 쪽인지 산 쪽인지 본다. 양쪽 다 내가 아닌 줄은 남의 증빙이다. 번호가 빈 줄도 내 것이라는 근거가 없어 넣지 않는다
      const sold = bizNo(cell(r, 'seller')), bought = bizNo(cell(r, 'buyer'));
      if (my && ends.length === 2 && sold !== my && bought !== my) { if (sold || bought) strange++; skipped.push(line); return; }
      if (my && sold !== bought) { if (sold === my) t.kind = 'io'; else if (bought === my) t.kind = 'ii'; }
      const other = t.kind === 'io' ? 'buyer' : 'seller', n = nameAfter(other), mineAt = nameAfter(t.kind === 'io' ? 'seller' : 'buyer'), total = num(r, 'total');
      t.supply = num(r, 'supply');
      // 세액을 읽을 수 없다고 면세로 보지 않는다. 합계와 공급가액의 차이로 세고, 그것도 없으면 넣지 않은 줄로 알린다
      // 세액 칸이 없는 표를 손수 골라 주셨으면 판 것은 세액이 든 금액으로 세고, 산 것은 빼 주지 않는다
      // 면세 계산서라고 적히지 않은 표에 세액 칸이 없고 공급가액과 합계가 같으면, 면세인지 세액을 안 적은 것인지 모른다
      const unsaid = at.vat === undefined && total !== null && total === t.supply && !exempt;
      if (unsaid) t.supply = null;
      const told = at.vat === undefined ? null : num(r, 'vat'), vat = told ?? (t.supply !== null && total !== null ? total - t.supply : exempt ? 0 : helped && at.vat === undefined && total !== null ? (t.kind === 'io' ? Math.round(total / 11) : 0) : null);
      // 합계와 공급가액, 세액이 서로 맞지 않으면 칸이 밀린 줄이다
      if (vat === null || !Number.isSafeInteger(vat) || (total !== null && t.supply !== null && total !== t.supply + vat) || (!(told !== null && t.supply === 0) && !taxed(vat, total ?? t.supply + vat))) { skipped.push(line); return; }
      t.vat = vat; t.g = total ?? (t.supply === null ? null : t.supply + vat);
      t.no = bizNo(cell(r, other)); t.name = (n >= 0 ? r[n] : at.shop === mineAt ? '' : cell(r, 'shop')) || t.no || '상호 없음'; t.item = cell(r, 'item'); t.ap = apNo(r);
      if (vat === 0 && (exempt || at.vat === undefined)) t.free = true;
      const boss = about(r, t.kind === 'io' ? 'boss' : 'seller', 30); if (boss) t.boss = boss;
      if (t.kind === 'io') { const mail = about(r, 'mail', 80); Object.assign(t, mail ? {mail} : {}, squash(about(r, 'claim', 10)) === '영수' ? {paid: true} : {}); }
      // 승인번호는 계산서마다 하나다. 품목마다 줄을 나누고 계산서 전체의 금액을 되풀이해 적은 표에서는 한 번만 센다. 품목의 금액 칸이 따로 없으면 겹쳐 적은 줄로 알린다
      if (t.ap) { const once = [t.kind, t.ap, t.date, t.no, t.g, t.vat].join('|'); if (bills.has(once)) { if (!head.some(h => /^품목.*(?:가액|금액|세액)/.test(h))) skipped.push(line); return; } bills.add(once); }
      key = t.ap || [t.date, t.no, t.g].join('|');
    } else if (kind === 'bank') {
      // 금액 칸에 숫자가 있는데 금액으로 읽히지 않으면 적요가 없어도 못 읽은 줄이다
      if (['inn', 'out', 'total'].some(k => /\d/.test(cell(r, k)) && num(r, k) === null)) { skipped.push(line); return; }
      let inn = num(r, 'inn') ?? 0, pay = num(r, 'out') ?? 0;
      if (side) {
        const g = Math.abs(num(r, 'total') ?? 0);
        if (g && !side[i]) { unsure++; skipped.push(line); return; }
        if (side[i] === 'out') pay = g; else inn = g;
      }
      // 한 줄에 들어온 돈과 나간 돈이 함께 있거나 달마다 한 줄이면 거래가 아니라 합계다. 빼서 하나로 적지 않고 못 읽은 줄로 알린다
      if (t.month || (inn && pay)) { if (!t.whole) skipped.push(line); return; }
      if (minus[i]) pay = -pay;
      // 칸이 나뉘어 있어도 구분 칸에 「입금취소」라고 적혔으면 되돌린 돈이다. 잔액이 늘고 준 것을 알면 그것을 따른다
      const f = side ? '' : squash(cell(r, 'flow'));
      if (turned(f) && ((inn > 0 && /입금|예입|맡기신|^입/.test(f)) || (pay > 0 && /출금|지급|인출|찾으신|^출/.test(f)))) { const g = inn || pay, rose = move2(i); [inn, pay] = (rose ? rose > 0 : !inn) ? [g, 0] : [0, g]; }
      // 취소로 되돌아온 줄은 은행마다 음수로 적기도 한다. 부호를 바꿔 반대쪽으로 옮긴다
      if (inn < 0) { pay -= inn; inn = 0; } if (pay < 0) { inn -= pay; pay = 0; }
      if (!inn && !pay) { if (cell(r, 'desc')) skipped.push(line); return; }
      t.dir = inn >= pay ? 'in' : 'out'; t.g = Math.abs(inn - pay); t.vat = 0;
      t.name = cell(r, 'desc') || cell(r, 'shop') || '내용 없음'; t.left = num(r, 'left'); if (account) t.acct = account;
      // 적요가 「이체」뿐이고 다른 칸에 이름이 있으면 그 이름까지 함께 둔다
      const more = [...new Set(NAMES.desc.map(n => head.indexOf(n)).filter(c => c >= 0 && c !== at.desc).map(c => String(r[c] ?? '').trim()).filter(Boolean))].join(' ');
      if (more) t.memo = more.slice(0, 80);
      // 구분 칸에만 취소라고 적는 은행도 있다. 되돌아온 돈임을 거래에 남긴다
      if (!CANCEL.test(t.name + more) && CANCEL.test(cell(r, 'flow'))) t.memo = (cell(r, 'flow') + ' ' + (t.memo || '')).trim().slice(0, 80);
      key = [account, t.date, t.left === null ? clock : t.time, t.dir, t.g, t.left ?? '', t.name].join('|');
    } else {
      if (failed(r) || (undone(r) && stuck(r))) { skipped.push(line); return; }
      const supply = num(r, 'supply'), total = num(r, 'total');
      let vat = num(r, 'vat');
      // 세액 칸이 없어도 공급가액과 합계가 따로 적혀 있으면 그 차이가 세액이다
      if (vat === null && supply && total !== null && total / supply >= 1 && total / supply <= 1.1001) vat = total - supply;
      // 파는 쪽 자료에 면세라고 적힌 매출은 부가세가 없다
      const ty = squash(cell(r, 'type')), till = kind !== 'biz', spared = num(r, 'exempt') || 0, allFree = !!spared && !vat && spared === (total ?? (supply || spared));
      // 세액이 적혀 있으면 면세금액이 공급가액과 같아도 모두 면세인 것이 아니다
      // 「면세」라고 적혀 있어도 세액이 적혔거나 면세금액이 일부뿐이면 과세분이 섞인 매출이다
      if (till && ((noTax(ty + squash(stated(r).join(''))) && !vat && !(spared && vat === null)) || allFree)) { t.free = true; vat = 0; } else if (allFree) vat = 0;
      // 한 줄에 과세분과 면세분이 함께 적혀 있으면 면세분에는 세액이 없다
      const mixed = !t.free && spared * (total ?? supply ?? 0) > 0;
      if (mixed && total !== null && (till ? !vat : vat === null) && Math.abs(spared) < Math.abs(total)) vat = Math.round((total - spared) / 11);
      // 공급가액만 적힌 매출은 세액을 더해야 받은 돈이 된다
      if (till && total === null && supply !== null && vat === null) vat = Math.sign(supply) * Math.round(Math.abs(supply) / 10);
      // 합계 칸이 없으면 면세분도 더한다. 적힌 세액이 면세분을 뺀 공급가액의 열에 하나면 공급가액에 이미 들어 있는 것이다
      const apart = mixed && total === null && !(Math.abs(supply) >= Math.abs(spared) && Math.abs((Math.abs(supply) - Math.abs(spared)) / 10 - Math.abs(vat)) <= 10);
      t.g = total ?? (t.free || allFree ? supply || spared || null : supply === null ? null : supply + (vat ?? 0) + (apart ? spared : 0));
      const whole = Math.abs(t.g);
      // 달이나 날의 합계는 앞 달에 판 것을 물려 취소한 금액이 더 크기도 하다. 승인금액에서 취소금액을 뺀 것이거나, 뺀 금액이 따로 적혀 있어 셈이 맞을 때만 그대로 받는다
      // 결제한 금액과 취소한 금액이 한 줄에 함께 있으면, 처음 결제한 줄이 따로 있을 때만 취소한 금액만큼 물린 줄이다. 없으면 남은 금액인지 물린 금액인지 모르니 넣지 않고 알린다
      const back = Math.abs(num(r, 'cancel') || 0);
      // 실매출액이 적혀 있으면 총매출액에서 할인과 취소를 뺀 것과 맞는지 본다. 맞지 않으면 무엇이 받은 돈인지 몰라 넣지 않고 알린다
      const less = lessOf(r, t.g, back, vat);
      if (less === null) { skipped.push(line); return; }
      const net = less !== undefined || netOf(r, t.g, back), summed = t.month || t.sum || t.whole, known = back && (summed ? gross || net : (t.g >= back ? !began(r, t.g) : !apNo(r) && !t.time) && net), gone = summed || known ? 0 : back, drop = known || !back ? less ?? (known ? back : 0) : 0;
      if (drop) { if (vat !== null && Math.abs(vat * 11 - t.g) < Math.abs(vat * 11 - (t.g - drop))) vat = t.g ? Math.round(vat * (t.g - drop) / t.g) : null; t.g -= drop; }
      if (summed && back) t[known ? 'took' : 'back'] = back; else if (summed && num(r, 'cancel') === 0) t.none = true;
      if (gone && !t.g) t.g = -gone;
      else if (gone && t.g > 0) {
        if (!began(r, t.g) || gone > t.g) { skipped.push(line); return; }
        if (vat !== null) vat = Math.round(vat * gone / t.g);
        t.g = -gone;
      }
      // 남은 금액으로 적은 줄의 「부분취소」는 물린 줄이라는 말이 아니다
      if (t.g !== null && !known && undone(r) && t.g > 0) t.g = -t.g;
      // 부가세를 나누지 않는 단말기는 세액을 모두 0으로 적는다. 면세라는 말이 없으면 면세로 보지 않고, 0원이라고 적혀 있었음만 남긴다
      if (till && vat === 0 && !t.free) { vat = null; t.zero = true; }
      if (vat !== null) t.vat = t.g < 0 ? -Math.abs(vat) : vat;
      if (till && mixed) t.mix = true;
      if (vat !== null && t.g && !taxed(t.vat, t.g)) { skipped.push(line); return; }
      // 승인번호가 있으면 그것이 거래를 가리킨다. 시각이나 카드사가 더 적힌 파일을 받아도 같은 거래로 안다. 엑셀이 지운 앞자리 0도 맞춘다
      t.ap = apNo(r); const bare = t.ap.replace(/^0+(?=\d)/, '');
      if (kind === 'biz') {
        t.name = cell(r, 'shop') || cell(r, 'desc') || '이름 없는 가맹점'; if (at.shopNo !== undefined) t.no = bizNo(cell(r, 'shopNo')); t.trade = cell(r, 'trade');
        // 빼 준다고 똑똑히 적힌 것만 빼 준다. 「공제불가」와 「공제 제외」는 빼 주지 않는다는 말이고, 모르는 말이면 여쭙는다
        const de = squash(cell(r, 'deduct'));
        t.deduct = /선택/.test(de) ? '' : /불공제|미공제|비공제|제외|불가|안됨|안함|아님|아니/.test(de) ? 'no' : /^(매입세액|당연)?공제(대상|가능|확정|완료|됨)?$/.test(de) ? 'yes' : '';
        if (/면세/.test(ty)) t.type = 'free'; else if (/간이/.test(ty) && !/발급|발행/.test(ty.replace(/(?:미|영수증)(?:발급|발행)|(?:발급|발행)(?:불가|제외|안|못|아님|없음)/g, ''))) t.type = 'simple';
        if (cashBuy) t.cash = true;
        if (cardOf(r)) t.card = cardOf(r);
        // 승인번호가 없으면 카드와 시각까지 봐야 같은 날 같은 가게에서 두 번 쓴 돈을 가른다
        key = t.month ? ['m', from, t.month, t.no || t.name, cell(r, 'cardNo').replace(/\s/g, ''), t.deduct, t.type || '', ...(t.card ? [t.card] : []), ...(t.whole ? ['계'] : [])].join('|') : t.ap ? ['a', t.date, bare, t.g].join('|') : [t.date, t.no || t.name, t.g, cell(r, 'cardNo').replace(/\s/g, ''), clock].join('|');
      } else {
        if (via) t.via = via;
        const store = storeIn(r); if (store) t.store = store.slice(0, 60);
        t.name = ''; t.card = cardOf(r); const n = num(r, 'count'); if (n !== null) t.count = n;
        // 면세분이 따로 적힌 줄의 과세분은 적힌 금액 그대로 센다. 세액으로 되짚으면 버린 끝수만큼 어긋난다. 봉사료처럼 세액과 맞지 않는 돈이 들었으면 세액을 따른다
        const part = mixed && t.vat && Math.abs(t.g) === whole ? Math.sign(t.g) * (whole - Math.abs(spared)) : 0;
        if (part && Math.abs(part - t.vat * 11) <= 11 * (t.count || (t.month || t.sum ? 500 : 1))) t.taxed = part;
        // 취소한 줄의 수수료는 돌려받은 것이다
        const fee = num(r, 'fee'); if (fee !== null) t.fee = t.g < 0 ? -Math.abs(fee) : Math.abs(fee);
        // 달이나 날의 합계는 시트마다 다른 자료다. 다른 시트나 파일의 합계와 같은 매출인지는 장부가 정한다(solio-tax-sales.cjs). 신용카드 자료와 결제대행 자료, 세액을 0원이라고 적은 것, 합계 줄은 같은 달이라도 다른 줄이다. 취소만 모은 줄도 따로 둔다. 읽은 금액을 확인하시기 전에는 취소로 매출을 덜지 않는다
        if (covers && t.month && !store && !sureCo(t.card)) t.cover = true;
        key = t.month || t.sum ? [t.month ? 'm' : 'd', from, t.month || t.date, t.card, ...(store ? [store] : []), ...(via ? [via] : []), ...(t.free ? ['면세'] : []), ...(t.zero ? ['0원'] : []), ...(t.whole ? ['계'] : []), ...(t.g < 0 ? ['취소'] : [])].join('|') : t.ap ? ['a', t.date, bare, t.g].join('|') : [t.date, clock, (at.card === undefined ? cell(r, 'cardNo') : '') || t.card || cell(r, 'cardNo'), t.g].join('|');
      }
    }
    // 달마다 합친 매출이 0원이 된 것은 다 취소됐다는 정정이라 받아 둔다
    if (!Number.isSafeInteger(t.g) || (t.g === 0 && !((t.month || t.sum && t.whole) && (kind === 'card' || kind === 'cash'))) || Math.abs(t.g) > 1e12) { if (t.g !== 0) skipped.push(line); return; }
    t.name = String(t.name).slice(0, 80);
    const total = t.month || t.sum, vague = !total && !t.ap && !t.time && (kind === 'bank' ? !named && t.left === null : kind === 'biz' ? !cell(r, 'cardNo') : kind === 'card' || kind === 'cash'), counts = vague ? common : seen;
    t.id = t.kind + ':' + hash(key);
    if (!total && t.ap) { const was = heads.get(t.id); if (!was) heads.set(t.id, t); else if (differs(was, t)) { t.base = t.id; t.id = farId(t); } }
    const mark = t.id + (total && t.whole ? '|' + t.whole : '');
    const n = (counts.get(mark) || 0) + 1;
    counts.set(mark, n);
    if (n > 1 && !total) { t.id = t.kind + ':' + hash(t.id + '|' + n); if (t.base) t.base = t.kind + ':' + hash(t.base + '|' + n); }
    // 「일계」와 「총계」는 같은 날에 적혀 있어도 서로 다른 합계라 더하지 않는다
    if (total && n > 1) { const was = out.find(x => x.id === t.id && x.whole === t.whole); plusMonth(was, t); if (t.whole) was.twice = true; return; }
    if (file) t.file = file; if (total && tab) t.tab = tab;
    out.push(t);
  });
  const got = countable(out, foots, skipped);
  // 금액만 덩그러니 있는 줄. 나머지를 다 더한 총계가 아니면 날짜를 읽지 못한 거래다
  const tops = new Set([undefined, 'in', 'out'].flatMap(d => { const v = tally(d ? got.rows.filter(t => t.dir === d) : got.rows); return [v.net, v.plus]; })); for (const [line, g] of lone) if (!tops.has(g)) skipped.push(line);
  for (const t of got.rows) for (const k of ['whole', 'twice', 'took', 'back', 'none']) delete t[k];
  return {...got, skipped, unsure, strange};
}

/* 따옴표 없이 「11,000」이라고 적은 쉼표 파일은 금액이 두 칸으로 갈라져 11원이 된다. 머리줄보다 칸이 넘치는 줄은 갈라진 금액을 도로 붙이고,
   어느 쉼표가 금액 속의 것인지 하나로 정할 수 없으면 torn이라고 적어 그 줄을 넣지 않고 알린다 */
function rejoin(rows, {head, body}) {
  const used = r => r.findLastIndex(Boolean) + 1, wide = used(head);
  const join = r => { const out = []; let n = 0, open = false, sure = false; for (const v of r) { if (open && /^\d{3}원?$/.test(v)) { out[out.length - 1] += v; n++; sure ||= v[0] === '0'; open = /\d$/.test(v); } else { out.push(v); open = /^[-+₩]?[1-9]\d{0,2}$/.test(v); } } return {out, n, sure}; };
  // 줄 끝에 늘 쉼표를 더 적는 파일인가. 갈라질 금액이 없는 줄도 머리줄보다 길면 그만큼은 갈라진 것이 아니다
  const plain = rows.slice(body).filter(r => r.some(Boolean) && !join(r).n), long = plain.filter(r => r.length > head.length && used(r) <= wide).map(r => r.length - head.length), tail = long.length ? Math.min(...long) : 0;
  // 쉼표를 더 적은 줄과 그러지 않은 줄이 섞여 있으면, 남는 칸이 갈라진 금액 때문인지 알 수 없다
  const loose = new Set(long).size > 1 || (tail > 0 && plain.some(r => r.length <= head.length));
  return rows.map((r, i) => {
    // 맨 뒤의 빈 칸까지 세어 넘치기도 한다. 「11,000,」은 글이 있는 칸만 세면 넘치지 않는다
    const over = used(r) - wide, blank = r.length - head.length - tail;
    if (i < body) return r;
    const {out, n, sure} = join(r);
    // 견줄 줄이 하나도 없으면, 맨 뒤의 빈 칸 하나가 늘 적는 쉼표인지 갈라진 금액 때문인지 모른다. 「000」처럼 저 혼자 설 수 없는 조각이 있어야 붙인다
    if (over <= 0 && blank > 0 && n && !sure && !plain.length) return Object.assign([...r], {torn: true});
    if (over <= 0 && loose && n && r.length > head.length) return Object.assign([...r], {torn: true});
    if (over <= 0 && blank <= 0) return r;
    // 내려받다 끊긴 마지막 줄(cut)은 칸을 붙인 뒤에도 끊긴 줄이다
    return n && (n === over || n === blank) ? Object.assign(out, r.cut ? {torn: true} : null) : over <= 0 && !n ? r : Object.assign([...r], {torn: true});
  });
}
/* 시트 이름이 「강남점」처럼 매장이면 그 이름. 「Sheet1」과 「5월」은 매장이 아니다. 베낀 시트에 붙는 「(2)」는 떼고 본다 */
const branchOf = sheet => { const s = squash(String(sheet.title || '').replace(/\s*\(\d+\)\s*$/, '')); return /^(?=.*[가-힣a-z]).{1,20}점$/.test(s) ? s : ''; };
/* 달마다 읽은 금액. 솔리오가 얼마로 읽었는지 화면에 그대로 보여 드린다. 통장은 들어온 돈만 더한다 */
function monthsOf(rows) {
  const at = new Map();
  for (const r of rows) if (r.kind !== 'bank' || r.dir === 'in') { const month = r.date.slice(0, 7), k = r.kind + month, m = at.get(k); if (m) m.g += r.g; else at.set(k, {kind: r.kind, month, g: r.g}); }
  return [...at.values()].sort((a, b) => (a.kind + a.month < b.kind + b.month ? -1 : 1));
}
/* sheets: 시트마다 글자 표. opts: name 파일 이름, my 이미 아는 내 사업자번호, shop 이미 아는 상호, maps { 머리줄 모양: { kind, at } }, pick 사람이 방금 고른 것(tab은 여쭌 시트), file 파일 열쇠
   → { ok, kind, kinds, parts, rows, skipped, owner, from, to, part: 못 알아본 시트가 있는가, doubts: 읽은 금액을 여쭐 표와 거기서 읽은 달마다의 금액, ask: 칸을 여쭐 시트, as: 고르신 칸을 기억해 둘 자료의 종류 } 또는 { ok: false, code, head, sample, sig } */
function readTable(sheets, {name = '', my = '', shop = '', maps = {}, pick = null, file = ''} = {}) {
  const found = [], plan = [], bill = k => k === 'io' || k === 'ii';
  const whole = new Map(), stores1 = new Map(), bosses = new Set(), shops = new Set();
  let near = null, guess = null, odd = false, mine = my, who = {no: '', name: '', boss: ''}, lost = 0, lead = '', info = null;
  // 한 파일에 시트가 여럿이면(달마다 한 장씩) 알아본 시트를 모두 읽는다. 똑같은 시트가 또 들어 있으면 한 번만 읽는다
  for (const sheet of sheets) {
    const h = headAt(sheet), g = h || guessHead(sheet), rows = g && sheet.comma ? rejoin(sheet, g) : sheet;
    // 거래 표 위에 따로 있는 안내 표는 뒤에 오는 표의 사업자와 계좌를 말해 준다
    const facts = h ? null : infoOf(sheet);
    // 이어진 안내 표 둘의 사업자번호가 다르면 뒤의 거래가 누구의 것인지 모르고, 계좌번호가 다르면 어느 계좌의 것인지 모른다(two)
    if (facts) { if (facts.no && [mine, info && !info.used ? info.no : ''].some(no => no && no !== facts.no)) return {ok: false, code: 'OTHER', owner: facts}; if (facts.title) lead = [lead, facts.title].filter(Boolean).join(' '); const two = info && !info.used && (info.two || (info.acct && facts.acct && info.acct !== facts.acct)); info = info && !info.used ? {...Object.fromEntries(Object.keys(facts).map(k => [k, info[k] || facts[k]])), ...(two ? {two: true, acct: ''} : {})} : facts; continue; }
    // 똑같은 표라도 위에 적힌 계좌나 사업자, 시트 이름에 적힌 매장이 다르면 다른 자료다. 바로 앞의 제목이 다른 것도 마찬가지다(카드 매출과 현금영수증 매출)
    const all = createHash('sha256').update([info?.no, info?.name, info?.acct].join('|')); for (const r of sheet) all.update(JSON.stringify(r));
    const same = all.digest('base64'), leads = whole.get(same) || whole.set(same, new Set()).get(same), branch = branchOf(sheet), shops1 = stores1.get(same) || stores1.set(same, new Set()).get(same), far = branch && shops1.size && !shops1.has(branch) && !shops1.has(''); shops1.add(branch); if (leads.size && !far && (!lead || leads.has(lead))) { lead = ''; continue; }
    leads.add(lead);
    // 머리를 찾지 못한 시트는 못 알아본 표로 남긴다. 세무사님께 드릴 원본에서 빼야 한다. 한 칸짜리 제목만 있는 것은 바로 뒤에 오는 표의 제목이다
    if (!g) { const only = rows.length === 1 && rows[0].filter(Boolean).length === 1 ? rows[0].find(Boolean) : ''; if (only && !/\d{5}|계좌|예금주|번호/.test(only)) lead = [lead, only].filter(Boolean).join(' '); else odd = true; continue; }
    const row = h ? h.row : g.body - 1, at = h ? h.at : columns(g.head), sig = signature(g.head), title = [lead, titleOf(rows.slice(0, row))].join(' ').trim(), owner = ownerOf(rows, row);
    lead = '';
    if (info) { info.used = true; for (const k of ['no', 'name', 'boss']) owner[k] ||= info[k]; }
    if (owner.no && mine && owner.no !== mine) return {ok: false, code: 'OTHER', owner};
    mine ||= owner.no; if (owner.no && !who.no) who = owner; if (owner.boss) bosses.add(owner.boss); if (owner.name) shops.add(owner.name);
    const say = h ? kindOf({at, rows, body: h.body, head: h.head, title, name, my: owner.no || mine, shop: shop || owner.name || who.name}) : '', names = say === 'either' && at.shop !== undefined ? [...new Set(dealsOf(rows, h.body, at, rows.length).map(r => plainName(r[at.shop])).filter(Boolean))].sort() : [], one = names.length > 1 ? hash(names.join('|')) : names[0] || '', either = say === 'either', auto = either ? '' : say;
    const tab = sheets.indexOf(sheet), aim = !!pick && pick.tab === tab;
    plan.push({sheet, tab, aim, rows, h, g, at, row, sig, title, owner, acct: info?.acct || '', one, either, auto, picked: !!pick && (!pick.sig || pick.sig === sig) && (aim || (pick.one || (pick.tab === undefined ? one : '')) === one) && (pick.tab === undefined || aim || !auto || auto === pick.kind)});
  }
  // 뒤에 거래 표가 없는 안내 표와 제목은 무엇을 말하는지 모른다
  if ((info && !info.used) || lead) odd = true;
  // 방금 고르신 것은 여쭌 시트의 답이다. 머리가 같아도 다른 자료라고 스스로 적어 둔 시트와, 가맹점이 다른 시트에는 번지지 않는다. 가맹점이 여럿이면 그 이름이 모두 같아야 같은 시트로 본다(one)
  const open = plan.some(x => x.picked && !x.auto);
  for (const {sheet, tab, aim, rows, h, g, at, row, sig, title, owner, acct, one, either, auto, picked} of plan) {
    const memo = picked && (aim || !open || !auto) ? pick : picked ? null : (auto && maps[sig + '|@' + auto]) || maps[either && one ? sig + '|' + one : sig];
    // 매출과 매입 세금계산서는 칸 모양이 같다. 기억해 둔 모양이라도 사업자번호와 제목으로 그때마다 다시 가른다
    // 다른 자료도 기억해 둔 종류와 이번 파일에 적힌 것이 어긋나면 혼자 정하지 않고 다시 여쭙는다
    // 판 것인지 산 것인지 적혀 있지 않은 표는, 앞에서 정하신 것과 가맹점까지 같을 때만 그대로 따른다. 가맹점 칸이 없는 표는 판 것이라고 정하신 것만 따른다
    const kind = !memo ? auto : either && memo !== pick && !(one ? memo.one === one : ['card', 'cash'].includes(memo.kind)) ? '' : bill(memo.kind) ? (bill(auto) ? auto : memo === pick ? memo.kind : '') : memo === pick || !auto || auto === memo.kind ? memo.kind : '';
    const here = {asked: memo === pick, sheet, tab, aim, auto, rows, row, body: g.body, head: g.head, helped: !!memo, at: memo ? withHelp(at, memo.at) : at, kind, title, name, owner, acct, sig, either, one};
    if (KINDS.includes(kind)) found.push(here);
    else if (h) { const n = rows.slice(h.body).filter(r => when(r[at.date])).length; if (!near || (n && !near.n)) near = {...here, n}; lost += n; } else {
      // 이름을 하나도 모르는 머리여도 아래에 날짜와 금액이 함께 선 줄이 있으면 거래 표로 본다
      const n = rows.slice(g.body).filter(r => r.some(v => when(v)) && r.some(v => money(v) !== null && !when(v))).length;
      if (n && !guess?.n) guess = {...here, n}; else guess ??= here;
      lost += n;
    }
  }
  // 통장에는 사업자번호 없이 예금주만 적혀 있기도 하다. 시트마다 다른 이름이면 누구인지 정하지 않는다
  // 번호가 없는 파일도 적힌 상호는 남긴다. 둘 이상이면 이어 적어, 어느 하나와 같은 것으로 보지 않는다
  who = {...who, name: who.no ? who.name : [...shops].join(' ').slice(0, 60), boss: bosses.size === 1 ? [...bosses][0] : ''};
  const ask = t => ({ok: false, code: 'UNKNOWN', head: [...t.head], sample: t.rows.slice(t.body, t.body + 3), sig: t.sig, tab: t.tab, ...(t.one ? {one: t.one} : {}), ...(t.either ? {either: true, at: Object.fromEntries(PICK.filter(k => t.at[k] !== undefined).map(k => [k, t.at[k]]))} : {})});
  // 거래가 든 시트를 여쭌다. 앞에 빈 양식만 있는 시트를 보여 드리면 고르실 것이 없다
  const puzzle = [near, guess].find(x => x?.n) || near || guess;
  if (!found.length) return puzzle ? ask(puzzle) : {ok: false, code: 'EMPTY'};
  // 합계가 적힌 계산서 시트부터 읽는다. 거기서 제대로 읽은 계산서의 품목 줄만 같은 돈으로 보고 건너뛴다
  const summed = t => bill(t.kind) && t.at.total !== undefined && t.at.approve !== undefined, sums = new Set();
  const common = new Map(), read = t => { const no = t.kind === 'bank' ? accountOf(t.rows, t.row) || t.acct : ''; const x = {t, ...readRows({...t, branch: branchOf(t.sheet), my: t.owner.no || mine, account: no || (t.kind === 'bank' ? t.sig : ''), named: /^\d+$/.test(no), file, common, sums})}; if (summed(t)) for (const r of x.rows) if (r.ap) sums.add(r.ap); return [t, x]; };
  const took = new Map([...found.filter(summed), ...found.filter(t => !summed(t))].map(read)), got = found.map(t => took.get(t));
  // 내 번호가 파는 쪽에도 사는 쪽에도 없는 계산서뿐이면 다른 사업자의 파일이다
  if (got.some(x => x.strange && !x.rows.length)) return {ok: false, code: 'OTHER', owner: who};
  // 승인번호와 금액이 같아도 카드사나 사업자번호가 다르면 다른 거래라 따로 둔다
  // 읽은 금액을 여쭐 표(shaky: 1 처음 보는 꼴, 2 적힌 합계와 읽은 금액이 어긋난 것)에서 온 줄에는 그 시트를 적는다. 두 시트에 겹쳐 적힌 거래는 덜 의심스러운 시트의 것으로 본다. 그래야 여쭌 금액과 장부에 든 금액이 같다
  const rows = [], seats = new Map(), shaky = new Map(got.filter(({t, rows: l, off, proved}) => l.length && FORMS[t.kind] && (off || !(proved || formed(t.kind, t.head)))).map(({t, off}) => [t.tab, off ? 2 : 1])), doubtOf = r => shaky.get(r.sheet) || 0;
  // 카드사는 두 줄 가운데 또렷한 쪽의 것을 남긴다
  for (const {t, rows: l} of got) for (const r of l) {
    if (shaky.has(t.tab)) r.sheet = t.tab;
    const base = baseOf(r), seat = seats.get(base), was = seat && twinOf(seat.map(i => rows[i]), r);
    if (!seat) seats.set(base, [rows.push(r) - 1]);
    else if (!was) seat.push(rows.push(seat.some(i => rows[i].id === r.id) ? {...r, base, id: farId(r)} : r) - 1);
    else { const x = doubtOf(r) < doubtOf(was) ? keyed(r, was) : was, card = (vague(r) < vague(was) ? r : was).card; rows[seat.find(i => rows[i] === was)] = card === x.card ? x : {...x, card}; }
  }
  const skipped = sum(got, x => x.skipped.length), bad = got.find(x => x.skipped.length);
  // 머리줄은 맞는데 거래가 한 줄도 없으면 빈 파일이다. 줄은 있는데 못 읽었으면 칸을 다시 고르게 한다
  if (!rows.length) return got.some(x => x.unsure) ? {ok: false, code: 'SIDE', kind: 'bank'} : bad ? ask(bad.t) : {ok: false, code: 'NONE', kind: found[0].kind};
  // 처음 보는 꼴이라 읽은 금액을 여쭐 표. off는 적힌 합계와 읽은 금액이 어긋나, 같은 꼴을 앞에서 확인하셨어도 다시 여쭐 것이다
  const asking = index(rows.filter(r => r.sheet !== undefined), r => r.sheet), doubts = got.filter(({t}) => asking.has(t.tab)).map(({t, off}) => { const {head, sample, sig} = ask(t); return {tab: t.tab, months: monthsOf(asking.get(t.tab)), key: [t.kind, sig, PICK.map(k => t.at[k] ?? '').join('.')].join(':'), off, head, sample, sig, at: {kind: t.kind, ...Object.fromEntries(PICK.filter(k => t.at[k] !== undefined).map(k => [k, t.at[k]]))}, ...(t.one ? {one: t.one} : {})}; });
  const days = rows.map(r => r.date).sort(), parts = [...new Set(rows.map(r => r.kind))].map(kind => ({kind, n: rows.filter(r => r.kind === kind).length}));
  const kinds = [...new Set([...found.map(t => t.kind), ...parts.map(x => x.kind)])], rest = lost && (near || guess?.n) ? ask(puzzle) : null;
  return {ok: true, kind: parts[0].kind, kinds, parts, rows, skipped: skipped + lost, owner: who, sig: (found.find(t => t.asked && t.one) || found.find(t => t.asked) || found[0]).sig, from: days[0], to: days.at(-1), ...(pick && found.some(t => t.asked && t.one) ? {one: found.find(t => t.asked && t.one).one} : {}), ...(pick && found.some(t => t.asked && t.auto === pick.kind && (t.aim || pick.tab === undefined)) ? {as: pick.kind} : {}), part: !!near || !!guess || odd, doubts, ask: rest && {head: rest.head, sample: rest.sample, sig: rest.sig, tab: rest.tab, ...(rest.one ? {one: rest.one} : {}), ...(rest.either ? {either: true, at: rest.at} : {})}};
}
/* 아는 칸이 모자라면 글자만 있는 줄 가운데 칸이 가장 많은 줄을 머리로 보고, 사람에게 칸을 묻는다 */
function guessHead(rows) {
  let best = null;
  for (let i = 0; i < Math.min(rows.length - 1, HEAD_ROWS); i++) {
    const words = rows[i].filter(v => v && !when(v) && money(v) === null).length;
    // 두 칸짜리 표는 바로 아래에 날짜와 금액이 나란히 설 때만 거래 표다
    const under = rows[i + 1], day = under.some(v => when(v)), won = under.some(v => money(v) !== null && !when(v));
    if ((words >= 3 ? day || under.some(v => money(v) !== null) : words === 2 && day && won) && (!best || words > best.n)) best = {n: words, head: rows[i], body: i + 1, rows, sig: signature(rows[i])};
  }
  return best;
}

module.exports = {baseOf, farId, twinOf, readTable, monthsOf, KINDS, PICK, NAMES, money, when, bizNo, signature};
