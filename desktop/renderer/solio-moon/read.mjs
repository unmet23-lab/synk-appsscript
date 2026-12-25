/* 저녁에 한 말을 약속, 손님이 한 말, 하루 이야기로 나누는 규칙. AI를 부르지 않고, 화면도 본체도 모른다.
   read(글, {today, names}) -> 조각들. 날짜는 모두 그 PC의 자정(Date)이고 시각은 하루의 분이다.
   모르는 것은 지어내지 않는다. 시각이 없으면 at이 null이고, 지난 일로 들리면 약속으로 잡지 않는다 */
const DOW = '일월화수목금토';
export const next = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const same = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const dowOf = d => DOW[d.getDay()];
export const day = d => `${d.getMonth() + 1}월 ${d.getDate()}일 ${dowOf(d)}요일`;
export const clock = m => { const h = Math.floor(m / 60), r = m % 60; return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${r ? ` ${r}분` : ''}`; };
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const from = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const minuteOf = d => d.getHours() * 60 + d.getMinutes();
export const atOf = (d, m) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60).getTime();
export const call = who => (!who || /(?:상점|가게|유치원|학교|학원|회사|상사|식당|카페|병원|님)$/.test(who) ? who : `${who} 님`);
/* 받침에 맞춰 토씨를 고른다. 「로」는 ㄹ 받침 뒤에서도 「로」다 */
export const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1) - 0xac00, z = c >= 0 && c < 11172 ? c % 28 : 0; return w + (z && !(a === '으로' && z === 8) ? a : b); };
const NUM = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
/* 받아쓰기는 「세 시 반」처럼 말로 적기도 한다 */
const digits = t => t.replace(/(^|[^가-힣])(열 ?한|열 ?두|다섯|여섯|일곱|여덟|아홉|열|한|두|세|네) ?시(?!간|작|장|절|험|내|골|선|도)/g, (_, a, n) => `${a}${NUM[n.replace(' ', '')]}시`);

const DAY = /(다다음 ?주|다음 ?주|이번 ?주)? ?([월화수목금토일])요일|오늘|내일모레|내일|모레|글피|(?:(\d{1,2})월 ?)?(\d{1,2})일(?! ?(?:동안|간|전|뒤|후|째|치|분))/g;
function days(t, today) {
  const out = [], mon = next(today, -((today.getDay() + 6) % 7));
  for (const m of t.matchAll(DAY)) {
    let d;
    if (m[2]) {
      const k = (DOW.indexOf(m[2]) + 6) % 7, week = (m[1] || '').replace(' ', '');
      d = next(mon, k + ({ 이번주: 0, 다음주: 7, 다다음주: 14 }[week] ?? 0)); if (!week && d <= today) d = next(d, 7);
    } else if (m[4]) {
      const mo = m[3] ? m[3] - 1 : today.getMonth(), n = +m[4]; d = new Date(today.getFullYear(), mo, n); if (d.getDate() !== n || mo > 11) continue;
      if (d < today) d = m[3] ? new Date(today.getFullYear() + 1, mo, n) : new Date(today.getFullYear(), mo + 1, n);
    } else d = next(today, { 오늘: 0, 내일: 1, 내일모레: 2, 모레: 2, 글피: 3 }[m[0]]);
    out.push({ d, word: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}
const TIME = /(오전|아침|새벽|오후|낮|저녁|밤)? ?(\d{1,2})(?:시(?!간) ?(?:(반)|(\d{1,2})분)?|:(\d{2}))/;
function time(t) {
  const m = TIME.exec(t); if (!m) return null;
  let h = +m[2]; const part = m[1] || '', min = m[3] ? 30 : +(m[4] || m[5] || 0); if (h > 23 || min > 59) return null;
  if (h < 12 && (/오후|낮|저녁|밤/.test(part) || (!part && h < 9 && !m[5]))) h += 12; if (h === 12 && /오전|새벽|밤/.test(part)) h = 0;
  return h * 60 + min;
}
const ACT = /보재|보자|만나|뵙|미팅|회의|상담|예약|오신|오기로|오겠|온대|온다|가기로|간다|찾으러|픽업|배달|배송|방문|전화|통화|마감|납품|발주|주문|촬영|병원|치과|은행|약속|미루|미뤄|옮기|옮겨|바꾸|바꿔|해야|하기로|까지|잡았|잡아|수업|강의|면접|검진|입금/;
const NOTE = /단가|가격|금액|할인|깎|알레르기|수량|추가|빼 ?달|넣어 ?달|달라|달래|원하|원한|좋아하|싫어하|부탁|못 드|안 드|선물|생일/;
/* 지난 일로 들리는 말. 「하기로 했다」, 「잡았다」, 「온다고 했다」는 앞날의 약속이다 */
const PAST = /(?:[았었였했갔왔났봤됐샀] ?(?:다|어|어요|습니다|네|는데|고|지만|던)|셨(?:다|어|는데))/, PLAN = /기로|잡았|잡아|예약|보재|온대|오신대|온다|오신다|달라|달래|미뤘|옮겼|바꿨|약속/;
const WHAT = [[/미팅|보재|보자|만나|뵙/, '미팅'], [/회의/, '회의'], [/상담/, '상담'], [/찾으러|픽업|찾아가/, '찾아가기'], [/배달|배송/, '배달'], [/납품/, '납품'], [/발주/, '발주'], [/촬영/, '촬영'], [/면접/, '면접'], [/전화|통화/, '전화'], [/방문|오신|오기로|온대|오겠|온다/, '방문']];
const NOT = /^(?:우리|저희|손|선생|사장|대표|고객|단골|부모|어머|아버|할머|할아버|그|이|저|또|아까|오늘|내일|어제|새로|처음|다른|모든|여러)$/;
/* 「한빛 유치원」처럼 두 낱말인 곳의 이름은 통째로 부른다 */
const PLACE = /(?:([가-힣A-Za-z0-9]{2,8}) ?)(유치원|어린이집|상점|상사|식당|카페|학원|학교|회사)(?= ?(?:사장님|대표님|원장님|실장님|선생님|담당자|에서|이|은|는|과|와|랑|하고|에|미팅|상담|방문|$))/;
const placed = t => { const m = PLACE.exec(t); return m && !NOT.test(m[1]) && !/(?:에|은|는|이|가|시|반|일|주)$/.test(m[1]) ? m[0].trim() : ''; };
const named = (t, names) => names.find(n => t.includes(n)) || placed(t) || [...t.matchAll(/([가-힣]{2,8}) ?(?:사장님|대표님|원장님|실장님|팀장님|과장님|선생님|고객님|손님|님)(?=이|은|께|하고|과|한테|에게|도|의|,| |$)/g)].map(m => m[1]).find(n => !NOT.test(n)) || '';
/* 약속의 이름. 날짜와 시각과 풀이말을 덜어 낸 나머지다 */
function titleOf(say, who, what) {
  if (who) return `${who} ${what || '약속'}`;
  const t = say.replace(DAY, ' ').replace(TIME, ' ').replace(/(?:^|\s)(?:에는|에|까지는?|부터|말고|쯤|전에|후에|나는|나|내가|저는|꼭|또|좀|이제|그리고|근데|그런데)(?=\s|$)/g, ' ').replace(/[.!?…,~]/g, ' ')
    .replace(/(?:(?:를|을|가|이|에|은|는)?\s*(?:가|하|해|보내|사|챙겨|내|맡기|준비해|끝내|넣어)야\s*(?:해요?|한다|돼요?|된다|하는데|겠다|지)|하기로\s*(?:했다|했어요?|함)|(?:이|가)?\s*있(?:다|어요?|음|는데)|(?:을|를)?\s*잡았(?:다|어요?|음)|예정(?:이다|이에요)?)\s*$/, '').replace(/\s+/g, ' ').trim();
  return (t.length >= 2 ? t : what || '약속').slice(0, 40);
}

export function read(text, { today, names = [] }) {
  const parts = text.split(/(?<=[.!?…])\s*|,(?!\d)\s*|\n+/).map(s => s.trim()).filter(s => /[가-힣A-Za-z0-9]/.test(s)), out = []; let who = '';
  for (const say of parts) {
    const t = digits(say), n = named(t, names), at = time(t), all = days(t, today), ds = all.filter(d => d.word !== '오늘' || (at !== null && ACT.test(t))); if (n) who = n;
    const move = /미루|미뤄|미뤘|옮기|옮겨|옮겼|바꾸|바꿔|바꿨|당기|당겨/.test(t), swap = ds.length > 1 && (move || /말고|대신|에서|이었는데|였는데/.test(t.slice(ds[0].end, ds[1].end))), to = ds.length ? ds[swap ? 1 : 0].d : null, gone = PAST.test(t) && !PLAN.test(t);
    const kind = to && !gone && (ACT.test(t) || at !== null || n) ? 'cal' : who && (NOTE.test(t) || (n && !gone)) ? 'note' : 'day', last = out.at(-1);
    if (last && last.kind === kind && kind !== 'cal' && (kind === 'day' || last.who === who)) { last.say += ` ${say}`; continue; }
    const what = WHAT.find(([r]) => r.test(t))?.[1] || '';
    out.push({ id: `p${out.length}`, say, kind, who: kind === 'day' ? '' : who, from: swap ? ds[0].d : null, to, at, ...(kind === 'cal' ? { what, title: titleOf(t, who === n ? n : '', what), move: swap || move } : {}) });
  }
  return out;
}
/* 이 말이 이미 잡힌 약속을 옮기자는 것인지. 옮기는 말이고 이름이 같은 약속이 있을 때만 그렇다 */
export function oldOf(p, events) {
  if (!p.who) return null; const mine = events.filter(e => e.title.includes(p.who)).sort((a, b) => a.start - b.start);
  return (p.from ? mine.find(e => same(new Date(e.start), p.from)) : null) ?? (p.move && !p.from ? mine[0] : null) ?? (p.from && mine.length === 1 ? mine[0] : null);
}
/* 그날 비어 있는 시각. 바라던 시각에서 가까운 것부터 */
export function freeOn(events, d, want, minutes, skip) {
  const busy = events.filter(e => e.id !== skip).map(e => [e.start - (e.before || 0) * 6e4, e.start + ((e.minutes || 60) + (e.after || 0)) * 6e4]), out = [];
  for (let m = 9 * 60; m + minutes <= 21 * 60; m += 30) { const a = atOf(d, m); if (m !== want && !busy.some(([s, z]) => a < z && s < a + minutes * 6e4)) out.push(m); }
  return out.sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b);
}
/* 아침에 보낼 답장 한 통. 정해진 날과 시각, 들은 말만 적는다. 바라던 시각을 못 드렸으면 여쭙는다 */
export function letter({ who, title, start, moved, asked = null, note = '' }) {
  const d = new Date(start), when = `${day(d)} ${clock(minuteOf(d))}`, what = /단가|가격|금액|할인|깎/.test(note) ? ' 말씀하신 금액은 그날 자료로 함께 말씀드리겠습니다.' : /알레르기/.test(note) ? ' 알레르기도 꼭 챙기겠습니다.' : '';
  const main = asked !== null && asked !== minuteOf(d) ? `말씀하신 ${clock(asked)}에는 먼저 잡힌 약속이 있어 ${josa(when, '으로', '로')} 비워 두었습니다. 괜찮으실까요?`
    : /찾아가기/.test(title) ? `${when}에 맞춰 준비해 두겠습니다.` : moved ? `약속은 ${josa(when, '으로', '로')} 옮겨 두었습니다. 그때 뵙겠습니다.` : /전화/.test(title) ? `${when}에 전화드리겠습니다.` : `${when}에 뵙겠습니다.`;
  return `${call(who)}, 안녕하세요. ${main}${what}`;
}
export const tired = t => /힘들|지쳤|지친|피곤|쉬고 싶|녹초|버거|죽겠/.test(t);
