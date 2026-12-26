import { isDeepStrictEqual } from 'node:util';

// 공고와 답에 적힌 수, 날짜, 시각을 같은 자로 읽어 견준다.
// 두 가지로 읽히는 수는 두 뜻을 함께 간직하고, 답의 수는 원문 수와 뜻이 모두 같을 때만 받는다. 「두 명」 같은 우리말 수는 읽지 않는다.
const MICRO = 1000000n;
const SMALL = { 십: 10n, 백: 100n, 천: 1000n }, BIG = { 만: 10n ** 4n, 억: 10n ** 8n, 조: 10n ** 12n };
const WORDS = '일이삼사오육칠팔구', SCALES = '[일이삼사오육칠팔구십백천만억조]+';
const DAY = String.raw`\(\s*[월화수목금토일](?:요일)?\s*\)`;
const SURE = new RegExp(String.raw`\.?\s*(?:${DAY}|\d{1,2}:\d\d|\d{1,2}\s*시(?!간)|오전|오후)`, 'y');
const GAP = new RegExp(String.raw`\.?\s*(?:${DAY}|[월화수목금토일]요일)?\s*,?\s*`, 'y');
const RANGE = new RegExp(String.raw`^\.?\s*(?:${DAY})?\s*(?:~|부터|에서)\s*(?:최대|약)?\s*$`);
const TIME_GAP = new RegExp(String.raw`^\.?\s*(?:${DAY}|[월화수목금토일]요일)?\s*(?:까지)?\s*,?\s*\(?\s*$`);
const SPOKEN = new RegExp('(' + SCALES + ')( ?)원', 'y'), SPOKEN_NEXT = new RegExp(SCALES + ' ?원', 'y');
const SCALE_END = /[일이삼사오육칠팔구십백천만억조\d]$/;
const match = (pattern, text, index) => { pattern.lastIndex = index; return pattern.exec(text); };
const micro = text => {
  const [whole, part = ''] = text.replaceAll(',', '').split('.');
  return BigInt(whole + part.slice(0, 6).padEnd(6, '0'));
};

// 원문자와 위첨자는 NFKC에서 옆 수에 붙는다(「②3년」이 「23년」이 된다). 먼저 떼어 낸다.
const flat = text => text.replace(/㎡|m²/gi, '제곱미터')
  .replace(/[①-⒛⓪-⓿❶-➓㉑-㉟㊱-㊿²³¹⁰-⁹₀-₉]/g, ' ')
  .normalize('NFKC').toLowerCase().replace(/[‘’ʼ′`´]/g, "'").replace(/[∼〜⁓]/g, '~')
  // 같은 줄의 빈칸 여럿은 하나로 본다(「1억  400만원」). 줄바꿈과 탭은 표의 칸 경계라 그대로 둔다.
  .replace(/[^\S\n\t]+/g, ' ').replace(/(?<=\d ?)m2(?![\da-z])/g, '제곱미터');

// 글자와 숫자만 남긴 글과, 그 글자마다 원래 자리.
function letters(text) {
  let only = '';
  const at = [];
  for (const { 0: letter, index } of text.matchAll(/[\p{L}\p{N}%]/gu)) {
    for (let i = 0; i < letter.length; i++) at.push(index + i);
    only += letter;
  }
  return { only, at };
}

const YMD = [
  /(?<y>\d{4}|'\d{2})\s*(?<mark>[./-])\s*(?<m>\d{1,2})\s*\k<mark>\s*(?<d>\d{1,2})(?!\d)/y,
  /(?<y>1[5-9]|[23]\d|4[0-5])\.\s?(?<m>\d{1,2})\.\s?(?<d>\d{1,2})(?!\d|:|\s*시)/y,
  /(?<y>\d{4}|'?\d{2})\s*(?:년도?|\.)\s*(?<m>\d{1,2})\s*월(?:\s*(?<d>\d{1,2})\s*일(?!간))?/y,
  /(?<y>\d{4}|'?\d{2})\s*년도?\s*(?<m>\d{1,2})\s?[./]\s?(?<d>\d{1,2})(?!\d|\.\d|\s?%|\s?[가-힣](?<!까|부|이|기|현|오))/y,
  /(?<y>\d{4})\s?\.\s?(?<m>\d{1,2})(?!\d|\.\s?\d)(?=\.|\s*(?:$|[~(),\n]|까지|부터|이전|이후|기준|현재|말|초))/y,
  /(?<y>\d{4})\s*(?:학년도|회계연도|년도?|연도)/y, /(?<y>'\d{2})\s*년도?/y, /(?<y>\d{2})\s*년도/y,
  /(?<m>\d{1,2})\s*월(?!세|급)(?:\s*(?<d>\d{1,2})\s*일(?!간))?/y,
];
const within = (value, low, high) => value === undefined || (value >= low && value <= high);

function dateAt(text, index) {
  for (const pattern of YMD) {
    const found = match(pattern, text, index);
    if (!found) continue;
    const date = {};
    for (const key of ['y', 'm', 'd']) {
      const digits = found.groups[key]?.replace("'", '');
      if (digits !== undefined) date[key] = Number(digits) + (key === 'y' && digits.length === 2 ? (digits < '70' ? 2000 : 1900) : 0);
    }
    if (within(date.y, 1900, 2099) && within(date.m, 1, 12) && within(date.d, 1, 31)) return { end: index + found[0].length, date };
  }
  return null;
}

function timeAt(text, index) {
  const found = match(/(?:(오전|오후|낮|밤|저녁|새벽|아침)\s*)?(\d{1,2})(?::([0-5]\d)(?!\d)|\s*시(?:\s*([0-5]?\d)\s*분|\s*(반))?(?!\s*[·ㆍ,/]\s*[군도구])(?=[^가-힣]|$|까지|부터|에|이[전후며]|[전후경쯤로는은를와입]|마감|정각|종료))/y, text, index);
  if (!found) return null;
  const [all, part, hour, colon, minute, half] = found;
  let h = Number(hour);
  if (h > 24) return null;
  if (h < 12 && (['오후', '저녁', '밤'].includes(part) || (part === '낮' && h < 6))) h += 12;
  else if (h === 12 && part === '밤') h = 24;
  else if (h === 12 && ['오전', '새벽'].includes(part)) h = 0;
  return { end: index + all.length, date: { h, mi: Number(colon ?? minute ?? (half ? 30 : 0)) } };
}

// 「12.31」과 「12/31」은 날짜일 수도, 소수나 비율일 수도 있다. 앞뒤 글에 날짜라는 근거가 있을 때만 날짜로도 읽는다.
// 「12-18」은 「12~18세」 같은 범위로 더 흔히 쓰여, 「~」 바로 뒤(「2026-11-04 ~ 12-18」)나 요일, 시각이 붙을 때만 날짜로 읽는다.
function monthDayAt(text, index) {
  const found = match(/(\d{1,2})(\s?[./]\s?|-)(\d{1,2})(?!\d|[./]\d|,\d)/y, text, index);
  if (!found) return null;
  const [all, month, raw, day] = found, mark = raw.trim(), end = index + all.length, date = { m: Number(month), d: Number(day) };
  if (mark === '-' && match(/-\d/y, text, end)) return null;
  const plain = mark === '.' ? { value: micro(month + '.' + day), unit: '' } : { id: month + mark + day };
  if (!within(date.m, 1, 12) || !within(date.d, 1, 31)) return mark === '/' ? { end, reads: [plain] } : null;
  if (match(SURE, text, end)) return { end, date };
  // 빗금은 「1/3 ~ 1/2」 같은 비율의 범위도 같은 꼴이라, 「~」 앞이 맨 빗금 두 수이면 뒤쪽도 맨 수로만 읽고 「~」를 앞쪽 날짜의 근거로 보지도 않는다.
  if (mark === '/' && /(?<![\d./]\s?)\d{1,2}\s?\/\s?\d{1,2}\s*~\s*$/.test(text.slice(Math.max(0, index - 16), index))) return { end, reads: [plain] };
  const before = /~\s*$/.test(text.slice(Math.max(0, index - 3), index)) && !match(/\s?%|[가-힣]/y, text, end);
  const after = mark !== '-' && match(mark === '.' ? /\.(?!\d)|\s*~|(?:까지|부터|이전|이후)|\s*기준/y : /\.(?!\d)/y, text, end);
  if (before || after) return { end, reads: [{ date }, plain] };
  return mark === '/' ? { end, reads: [plain] } : null;
}

const LITERAL = /\d{1,3}(?:,\d{3})+(?:\.\d+)?(?!\d)|\d+(?:\.\d+)?/y;
// 세는 말. 뜻이 같은 말만 한 이름으로 모은다(명과 인, 개월과 달). 건, 곳, 업체, 팀, 개와 %, %p, 날과 날수는 서로 다르다.
const UNITS = [
  [/(?:개월|년|주|일|회)차|번째|번길|번지|분기|분야|주년|세대|세트|가구|가지|과목|과제|단계|등급/y],
  [/개월|달(?!러|성)/y, '개월'], [/개년|년/y, '년'], [/주(?!택|민|식|소|요|말)/y, '주'],
  [/일 ?(?:간|동안)/y, '일간'], [/일(?!반|자리|괄|부(?!터)|정(?!도)|시)/y, '일'],
  [/시간/y, '시간'], [/분(?!류|과|석|의)/y, '분'], [/초(?!과|기|등|중)/y, '초'],
  [/%p|%포인트|퍼센트 ?포인트|프로 ?포인트/y, '%p'], [/%|퍼센트|프로(?!그|젝|모|필|세)/y, '%'],
  [/원/y, '원'], [/명|인/y, '명'], [/세(?!부|무|금|미)|살/y, '세'], [/회(?!사|원|의|계|복)|번(?!호)/y, '회'],
  [/곳|군데|개소/y, '곳'], [/업체|개사|사(?=당|[^가-힣]|$)/y, '업체'], [/건(?!물|강|설|축)/y, '건'], [/팀/y, '팀'], [/개/y, '개'],
  [/제곱미터/y, '제곱미터'], [/층|f(?![a-z])/y, '층'],
];
const SINGLE = new Set(UNITS.map(([, name]) => name).filter(name => name?.length === 1));
const PARTICLE = /이|을|를|은|는|가|와|과|의|에|으로|로|도|만|까지|부터|보다|한도|규모|정도|내|안|미만|초과|약|여|및|또|씩|당|쯤|등|인|후|전|간|동안|마다|짜리/y;

function unitAt(text, index) {
  const attached = text[index] !== ' ', start = attached ? index : index + 1;
  for (const [pattern, name] of UNITS) {
    const found = match(pattern, text, start);
    if (!found) continue;
    const end = start + found[0].length;
    // 띄어 쓴 말은 낱말이 거기서 끝날 때만 세는 말이다(「1 개요」, 「2 세부」).
    if (!attached && match(/[가-힣]/y, text, end) && !match(PARTICLE, text, end)) continue;
    return { unit: name ?? found[0], end, known: true };
  }
  const letter = attached && (match(/[a-z]+/y, text, index) ?? (match(PARTICLE, text, index) ? null : match(/[가-힣]/y, text, index)));
  if (!letter) return { unit: '', end: index };
  // 뒤 글자 때문에 세는 말에서 뺀 글자는 다음 글자까지 붙여 다른 이름으로 둔다(「100분의」는 「100분」이 아니다).
  const unit = SINGLE.has(letter[0]) ? text.slice(index, index + 2) : letter[0];
  return { unit, end: index + unit.length };
}

// 십, 백, 천은 만, 억, 조 앞에서 먼저 더한다(「2천5백만」, 「1조 5천억」).
function amountAt(text, index) {
  // 「제5차」의 수는 차례다. 「결제 25만원」의 「제」는 낱말의 끝 글자라 차례가 아니다.
  const first = match(LITERAL, text, index), ordinal = /(?<![가-힣])제 ?$/.test(text.slice(Math.max(0, index - 3), index));
  if (first && ordinal) return { end: index + first[0].length, value: micro(first[0]), scaled: false };
  let end = index, sum = 0n, part = 0n, small = null, big = null, step = 1n;
  for (;;) {
    const start = end > index && text[end] === ' ' ? end + 1 : end, literal = match(LITERAL, text, start);
    const word = literal || !text[start] ? -1 : WORDS.indexOf(text[start]);
    if (start > end && !literal && !match(SPOKEN_NEXT, text, start)) break;
    const n = literal ? micro(literal[0]) : word < 0 ? null : BigInt(word + 1) * MICRO;
    let at = start + (literal ? literal[0].length : word < 0 ? 0 : 1);
    if (literal && text[at] === ' ' && match(/ [십백천만억조]+(?: ?원|여)/y, text, at)) at++;
    const limit = small ?? big;
    if (limit && n !== null && n >= limit * MICRO) break;
    const mark = text[at];
    if (Object.hasOwn(SMALL, mark ?? '')) {
      if (small && SMALL[mark] >= small) break;
      part += (n ?? MICRO) * SMALL[mark];
      small = step = SMALL[mark];
    } else if (Object.hasOwn(BIG, mark ?? '')) {
      if ((big && BIG[mark] >= big) || (n === null && !part && end > index)) break;
      sum += (part || n !== null ? part + (n ?? 0n) : MICRO) * BIG[mark];
      step = (n === null && small ? small : 1n) * BIG[mark];
      [part, small, big] = [0n, null, BIG[mark]];
    } else {
      if (!literal) break;
      // 바로 아래 자리를 채우는 수만 잇는다(「2천 500명」, 「3만 5000명」). 「1억 5년」, 「1억 3명」, 「5천만 3명」은 두 수다. 「원」 앞의 수는 잇는다.
      const width = BigInt(literal[0].replaceAll(',', '').split('.')[0].length);
      if (end === index || match(/ ?원/y, text, at) ||
        (10n ** width === step && match(/ ?(?:명|개(?!월|년)|곳|건|팀|업체|가구|세대|권)/y, text, at))) [part, end] = [part + n, at];
      break;
    }
    end = at + 1;
  }
  return end === index ? null : { end, value: sum + part, scaled: Boolean(small || big || sum), step, big };
}

// 숫자 없이 적은 돈. 표 머리의 「(단위: 천원)」과 「(백만원)」은 값이 아니라 이름이다.
function wordsAt(text, index) {
  const found = match(SPOKEN, text, index), before = text[index - 1] ?? '';
  if (!found || !/[십백천만억조]/.test(found[1]) || /^구?조$/.test(found[1]) || SCALE_END.test(before)) return null;
  const end = index + found[0].length;
  if (/[수몇]/.test(before)) return { end, reads: [{ id: before + found[1] + '원' }] };
  // 앞 글자가 한글이면 붙였든 띄었든 값으로 읽지 않는다(「불만원인」, 「실천 원칙」, 「단돈천원」). 원문에서도 같은 읽기가 돌아 헛수가 생기기 때문이다.
  // 그런 글은 읽지 못한 수로 보내 원문을 그대로 옮겼는지로만 가른다(unread).
  if (/[가-힣]/.test(before)) return null;
  if (/단위\s*:?\s*$/.test(text.slice(Math.max(0, index - 8), index)) || (before === '(' && text[end] === ')')) return { end, reads: [{ id: found[1] + '원' }] };
  const amount = amountAt(text, index);
  return amount?.end === index + found[1].length ? { ...amount, end, reads: [{ value: amount.value, unit: '원', scaled: true }] } : null;
}

function countAt(text, index) {
  const amount = amountAt(text, index);
  const { unit, end, known } = unitAt(text, amount.end + (match(/여 ?(?=[원명개곳건])/y, text, amount.end)?.[0].length ?? 0));
  const token = { ...amount, end, reads: [{ value: amount.value, unit, scaled: amount.scaled }] };
  const digits = text.slice(index, amount.end);
  if (/^(?:19|20)\d\d$/.test(digits) && !known) {
    // 「2026 사업」처럼 띄어 쓴 낱말이 뒤따르면 해다. 그 밖에는 수와 해 두 뜻을 함께 둔다.
    const year = { date: { y: Number(digits) } };
    token.reads = /^ [가-힣]/.test(text.slice(end)) ? [year] : [...token.reads, year];
  }
  // 「25년」은 기간일 수도 2025년일 수도 있다. 「25년간」, 「25년 이상」처럼 기간이 분명하면 해로 읽지 않는다.
  if (unit === '년' && /^(?:1[5-9]|[23]\d|4[0-5])$/.test(digits) && !match(/ ?(?:간|동안|이상|이하|이내|미만|초과|넘게|째|만에)/y, text, end)) {
    token.reads.push({ date: { y: 2000 + Number(digits) } });
  }
  return token;
}

function tokenAt(text, index) {
  const letter = text[index], before = text[index - 1] ?? '';
  if (/[a-z]/.test(letter)) {
    const name = /[a-z\d]/.test(before) ? null : match(/[a-z]+\d[a-z\d]*(?:[.-]\d[a-z\d]*)*/y, text, index);
    return name && { end: index + name[0].length, reads: [{ id: name[0] }] };
  }
  if (/[오낮밤저새아]/.test(letter)) {
    // 「오」로 시작하는데 시각이 아니면 「오천만 원」 같은 돈일 수 있다.
    const time = timeAt(text, index);
    if (time || letter !== '오') return time;
  }
  if (/[일이삼사오육칠팔구십백천만억조]/.test(letter)) return wordsAt(text, index);
  if (!/[\d']/.test(letter)) return null;
  const phone = match(/(?:0\d{1,2}-\d{3,4}|1\d{3})-\d{4}(?!\d)/y, text, index);
  if (phone) return { end: index + phone[0].length, reads: [{ id: phone[0] }] };
  const pair = match(/1(?: ?: ?|대)1(?!\d|[.,:]\d| ?(?:명|인|개|년|월|일|시|분|건|곳|%))/y, text, index);
  if (pair) return { end: index + pair[0].length, reads: [{ id: '1:1' }] };
  const token = dateAt(text, index) ?? monthDayAt(text, index);
  if (token?.date?.d) {
    const time = timeAt(text, token.end + match(GAP, text, token.end)[0].length);
    if (time) return { end: time.end, date: { ...token.date, ...time.date } };
  }
  return token ?? timeAt(text, index) ?? (letter === "'" ? null : countAt(text, index));
}

const countOf = token => token.reads.find(x => typeof x.value === 'bigint');
const dateOf = token => token.reads.find(x => x.date)?.date;

// 앞쪽에 빠진 단위와 해, 달은 「~」로 이어진 다른 쪽에서 물려받는다(「500~1,000만원」, 「12월 4일부터 18일까지」).
// 다른 쪽이 날이 아닌 단위를 주면 날짜로 읽지 않고, 양쪽이 모두 달날로 읽히면 날짜로 정한다. 문서의 다른 해로 날짜를 채우지 않는다.
function link(text, tokens) {
  const pairs = tokens.slice(1).map((b, i) => [tokens[i], b, text.slice(tokens[i].end, b.start)]);
  for (const [a, b, gap] of pairs) {
    const bare = countOf(a), count = countOf(b), date = dateOf(b), n = bare && bare.value % MICRO === 0n ? Number(bare.value / MICRO) : 0;
    if (!RANGE.test(gap) || !bare || bare.unit || a.sure) continue;
    if (date && !count) {
      if (date.h !== undefined && !date.m && n <= 24) a.reads = [{ date: { h: n, mi: 0 } }];
      else if (date.m && !date.d && within(n, 1, 12)) a.reads = [{ date: { m: n } }];
    } else if (count?.unit || count?.scaled) {
      bare.unit = count.unit;
      if (count.unit !== '일') a.reads = a.reads.filter(x => !x.date);
      if (a.big || (!b.big && a.scaled) || (b.step ?? 1n) === 1n) continue;
      const step = (a.scaled ? [b.big] : [b.step, b.big]).find(x => x && bare.value * x <= count.value);
      if (step) Object.assign(bare, { value: bare.value * step, scaled: true });
      else if (b.big) a.reads = [{ id: text.slice(a.start, b.end) }];
    }
  }
  for (const [a, b, gap] of pairs) {
    const from = dateOf(a), to = dateOf(b), count = countOf(b);
    // 해만 적은 말 바로 뒤의 달날은 그 해의 날짜다(「2026년 12.31」, 「2026년 (12.31.)」).
    if (from?.y && !from.m && /^\s*\(?\s*$/.test(gap) && to?.m && !to.y) {
      to.y = from.y;
      b.reads = [{ date: to }];
      continue;
    }
    if (!from?.m || !RANGE.test(gap)) continue;
    if (to?.m) {
      if (from.d && to.d) [a.reads, b.reads] = [[{ date: from }], [{ date: to }]];
      if (from.y && !to.y) to.y = from.y + (to.m < from.m ? 1 : 0);
      else if (to.y && !from.y) from.y = to.y - (to.m < from.m ? 1 : 0);
    } else if (from.d && count && ['', '일'].includes(count.unit) && !count.scaled && count.value % MICRO === 0n) {
      const d = Number(count.value / MICRO);
      // 범위 끝의 날은 날짜로만 읽는다. 「4일부터 18일까지」의 18일은 열여드레 동안이 아니다.
      if (d > from.d && d <= 31) [a.reads, b.reads] = [[{ date: from }], [{ date: { ...(from.y && { y: from.y }), m: from.m, d } }]];
    }
  }
  // 날 뒤에 떨어져 적은 시각을 그 날에 붙인다(「18일 18:00」, 「12. 31.(18:00 마감)」, 「31일까지 18시」).
  for (let i = tokens.length - 1; i > 0; i--) {
    const a = tokens[i - 1], b = tokens[i], date = dateOf(a), time = b.sure;
    if (!date?.d || date.h !== undefined || time?.h === undefined || time.m !== undefined || time.y !== undefined) continue;
    if (!TIME_GAP.test(text.slice(a.end, b.start))) continue;
    a.reads = [{ date: { ...date, h: time.h, mi: time.mi } }];
    a.end = b.end;
    tokens.splice(i, 1);
  }
  return tokens;
}

// 답의 한 문장 안에서 해만 적은 말과, 그 바로 앞이나 뒤의 해 없는 날짜는 한 날짜로 묶는다(「2026년 마감은 7월 14일」은 2026년 7월 14일이다).
// 사이에 다른 수가 끼면(「2025년 매출 1억 미만, 마감 7월 14일」) 묶지 않는다.
function bind(text, tokens) {
  let masked = text;
  for (const t of tokens) masked = masked.slice(0, t.start) + ' '.repeat(t.end - t.start) + masked.slice(t.end);
  const ends = [...masked.matchAll(/[.!?。\n]/g)].map(m => m.index);
  const sentence = t => ends.filter(at => at < t.start).length;
  const yearOf = t => (t.reads.length === 1 && !t.reads[0].date?.m ? t.reads[0].date?.y : undefined);
  const used = new Set();
  tokens.forEach((t, i) => {
    const date = t.reads.length === 1 ? t.reads[0].date : undefined;
    if (!date?.m || date.y) return;
    const near = [tokens[i - 1], tokens[i + 1]].find(y => y && !used.has(y) && yearOf(y) && sentence(y) === sentence(t));
    if (!near) return;
    date.y = yearOf(near);
    used.add(near);
  });
  return tokens.filter(t => !used.has(t));
}

function numbers(source, answer = false) {
  const text = flat(source), tokens = [];
  for (let start = 0; start < text.length;) {
    const token = tokenAt(text, start);
    if (!token) { start++; continue; }
    tokens.push({ start, ...token, ...(token.date && { sure: token.date, reads: [{ date: token.date }] }) });
    start = token.end;
  }
  link(text, tokens);
  return answer ? bind(text, tokens) : tokens;
}

// 세는 말이 한쪽에 빠졌으면 인용한 자리 안의 수일 때만 받는다. 만, 억처럼 큰 단위로 적은 수는 「원」이 빠져도 돈으로 받는다.
function same(x, y, quoted) {
  if (x.id || y.id) return x.id === y.id;
  if (x.date || y.date) return Boolean(x.date && y.date) && Object.entries(x.date).every(([k, v]) => y.date[k] === v);
  if (x.value !== y.value) return false;
  const bare = (a, b) => !a.unit && (quoted || (a.scaled && b.unit === '원'));
  return x.unit === y.unit || bare(x, y) || bare(y, x);
}

// 답의 수 하나가 원문의 수 하나와 같은가. 두 가지로 읽히는 수는 두 뜻이 모두 맞아야 한다.
// 답이 원문 수의 한쪽 뜻만 골라 풀어 쓰면(「25년」을 「2025년」으로, 「3.5」를 「3월 5일」로) 받지 않는다.
function agrees(answer, source, quoted) {
  return answer.reads.every(x => source.reads.some(y => same(x, y, quoted))) &&
    source.reads.every(y => answer.reads.some(x => same(x, y, quoted)));
}

const LETTER = /[\p{L}\p{N}%]/u;
const surface = text => text.replace(/\s/g, '').replace(/(\d),(?=\d)/g, '$1');
// 끝을 자른 수는 구절이 적은 만큼만 근거가 된다. 세는 말만 잘렸으면 원문의 세는 말을 그대로 쓴다(「상담 10」은 10건이다).
const narrow = (x, y) => ({ ...x, reads: x.reads.map(r => (typeof r.value !== 'bigint' || r.unit ? r
  : y.reads.find(s => typeof s.value === 'bigint' && s.value === r.value && s.unit) ?? r)) });

function readSource(source) {
  const text = flat(source), tokens = numbers(source), { only, at } = letters(text);
  return {
    valued: valued(text, tokens),
    // 구절이 놓인 자리마다 구절의 수를 그 자리의 원문 수와 차례대로 하나씩 맞춘다. 원문 수를 가로질러 자르거나(「25만원」의 「5만원」),
    // 겉모습을 바꾸거나(「2.5억」을 「25억」으로), 자리 안의 원문 수를 빠뜨린 구절은 찾지 못한 것으로 본다.
    // 찾으면 그 자리의 수를 근거로 돌려준다. 끝을 자른 수는 구절이 적은 만큼만 근거가 된다.
    find(quote) {
      const q = flat(quote), { only: part, at: spots } = letters(q), inside = numbers(quote);
      if (part.length < 4) return null;
      let found = null;
      for (let i = only.indexOf(part); i >= 0; i = only.indexOf(part, i + 1)) {
        const from = at[i], to = at[i + part.length - 1] + 1;
        const own = tokens.filter(y => y.start < to && y.end > from), pairs = [];
        const fits = inside.every(x => {
          const k0 = spots.findIndex(p => p >= x.start), k1 = spots.findLastIndex(p => p < x.end);
          if (k0 < 0 || k1 < k0) return false;
          const s0 = at[i + k0], s1 = at[i + k1] + 1, y = own.find(t => t.start <= s0 && s0 < t.end);
          if (!y || pairs.some(p => p.source === y)) return false;
          const cut = LETTER.test(text.slice(y.start, s0)) || LETTER.test(text.slice(s1, y.end));
          if (cut ? !agrees(x, y, true) : surface(q.slice(spots[k0], spots[k1] + 1)) !== surface(text.slice(s0, s1))) return false;
          pairs.push({ source: y, token: cut ? narrow(x, y) : y });
          return true;
        });
        if (!fits || !own.every(y => pairs.some(p => p.source === y))) continue;
        found = [...(found ?? []), ...pairs.map(p => p.token)];
      }
      return found;
    },
    has: token => tokens.some(x => agrees(token, x, false)),
  };
}

// 숫자 없이 적은 수 가운데 읽지 못한 것(「총이천만 원」, 「삼십 명」, 「오십 퍼센트」, 「삼 년간」)이 있으면 그 칸은 맞지 않는 것으로 친다.
// 만, 억, 조 단위로 띄어 쓴 돈(「일억 오천만 원」, 「총일억 오천만 원」)은 뒤 토막만 읽히니 앞 토막을 읽지 못한 수로 친다.
// 수 글자가 낱말 끝에 붙은 글(「다만 원칙」, 「인천 원도심」, 「가구만 오천 원」의 「가구만」)은 글자만 보고는 돈과 가를 수 없다.
// 그래서 읽지 못한 자리가 걸친 낱말들을 낱말 끝까지 넓힌 구절(띄어 쓴 돈의 앞 토막이면 뒤의 돈까지)이 원문에 낱말 경계로 그대로 있을 때만
// 원문을 옮긴 글로 보고 봐준다. 견줄 때 양쪽의 읽힌 수는 값으로 바꿔 놓는다(「가구만 오천 원」과 「가구만 5,000원」은 같은 구절이다).
// 원문과 다르게 풀어 쓴 답이면 칸을 비운다.
const KEY = ['\uE000', '\uE001'];
const keyOf = t => KEY[0] + t.reads.map(r => r.id !== undefined ? 'i' + r.id : r.date ? 'd' + JSON.stringify(r.date) : 'v' + r.value + (r.unit ?? '')).sort().join('|') + KEY[1];
// 읽힌 수를 값으로 바꿔 놓은 글. 「5,000원」과 「오천 원」은 같은 글이 된다.
function valued(text, tokens, from = 0, to = text.length) {
  let out = '', at = from;
  for (const t of tokens) {
    if (t.end <= from || t.start >= to) continue;
    out += text.slice(at, Math.max(at, t.start)) + keyOf(t);
    at = t.end;
  }
  return out + text.slice(at, to);
}
// 구절이 원문에 앞뒤로 한글이 붙지 않은 채 있는가.
function atWordEdge(whole, phrase) {
  for (let i = whole.indexOf(phrase); i >= 0; i = whole.indexOf(phrase, i + 1)) {
    if (!/[가-힣]/.test(whole[i - 1] ?? '') && !/[가-힣]/.test(whole[i + phrase.length] ?? '')) return true;
  }
  return false;
}
const UNREAD = [
  /[일이삼사오육칠팔구십백천만억조]*[십백천만억조] ?원/g,
  /(?:(?<![가-힣])[일이삼사오육칠팔구십백천만억조]*|(?<=[가-힣])[일이삼사오육칠팔구십백천만억조]+)[만억조] (?=[일이삼사오육칠팔구십백천만억조]*[십백천만억조] ?원)/g,
  /(?<![가-힣])(?:[일이삼사오육칠팔구]?[십백천][일이삼사오육칠팔구십백천]*[만억]? ?|[삼사오육칠팔구] )(?:명|개월|개|곳|건|년|달|시간|일|주|회|번|살|세|배|층|팀|퍼센트|프로|가구|세대)(?=(?:간|동안|이상|이하|이내|미만|초과|까지|부터|씩|당|째|을|를|이|가|은|는|의|에|에게|에서|으로|로|도|만)?(?:[^가-힣]|$))/g,
  // 「원」을 빼고 만, 억으로 끝낸 말돈(「지원금 오천만까지」, 「최대 오억」, 「삼만까지」). 「일만」, 「이만」, 「오만」처럼 낱말과 겹치는 한 자리 수의 만은 보지 않는다.
  /(?<![가-힣])(?:[일이삼사오육칠팔구]?[십백천][일이삼사오육칠팔구십백천]*[만억]|[일이삼사오육칠팔구]억|[삼사육칠팔구]만)/g,
];
function unread(answer, sources) {
  const text = flat(answer), tokens = numbers(answer);
  const copied = (start, end) => {
    while (start > 0 && /[가-힣]/.test(text[start - 1])) start--;
    if (text[end - 1] === ' ') end = tokens.find(t => t.start === end)?.end ?? end;
    while (end < text.length && /[가-힣]/.test(text[end])) end++;
    for (const t of tokens) {
      if (t.start < start && t.end > start) start = t.start;
      if (t.start < end && t.end > end) end = t.end;
    }
    const phrase = valued(text, tokens, start, end);
    return sources.some(source => atWordEdge(source, phrase));
  };
  return UNREAD.some(pattern => [...text.matchAll(pattern)].some(m => !/^구?조 ?원$/.test(m[0]) &&
    !tokens.some(x => x.start < m.index + m[0].length && x.end > m.index) && !copied(m.index, m.index + m[0].length)));
}

const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
function matches(value, type) {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return Number.isFinite(value);
  if (type === 'object') return object(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'null') return value === null;
  return typeof value === type;
}

export function fits(value, schema) {
  if (!object(schema)) return false;
  if (schema.type && ![schema.type].flat().some(type => matches(value, type))) return false;
  if (schema.enum && !schema.enum.some(x => isDeepStrictEqual(x, value))) return false;
  if (Array.isArray(value) && schema.items && !value.every(item => fits(item, schema.items))) return false;
  if (object(value)) {
    if (schema.required?.some(k => !Object.hasOwn(value, k))) return false;
    const fields = schema.properties ?? {};
    for (const [k, v] of Object.entries(value)) {
      if (Object.hasOwn(fields, k) ? !fits(v, fields[k]) : schema.additionalProperties === false) return false;
    }
  }
  return true;
}

// 고를 값만 있는 칸(enum)은 글을 담을 수 없으니 그대로 돌려준다.
const choices = schema => Object.entries(object(schema?.properties) ? schema.properties : {})
  .filter(([, field]) => Array.isArray(field?.enum)).map(([k]) => k);
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}%]/gu, '');

function* windows(text) {
  const chars = Array.from(normalize(text));
  for (let i = 24; i <= chars.length; i++) yield chars.slice(i - 24, i).join('');
}

const QUOTES = 3;

// 정해 둔 칸만 다시 담는다. 답 꼴이 여분 칸을 막지 않았더라도 질문문이 다른 칸으로 새어 나가지 않는다.
function checkedText(value, schema, { facts = [], both = [], plain = [], must = [], unless, lens = {} }, input, system) {
  const skip = Boolean(unless) && value[unless.field] === unless.is;
  const answer = {}, prompt = new Set(windows(system ?? '')), picks = new Set(choices(schema));
  for (const k of new Set([...facts, ...facts.map(k => k + '_from'), ...both, ...plain, ...(unless ? [unless.field] : []), ...picks])) {
    if (Object.hasOwn(value, k)) answer[k] = value[k];
  }
  for (const [k, text] of Object.entries(answer)) {
    if (typeof text !== 'string' || picks.has(k)) continue;
    if (!text.trim() || text.length > lens[k] || (skip && k !== unless.field && !both.includes(k))) {
      answer[k] = '';
      continue;
    }
    for (const window of windows(text)) {
      if (prompt.has(window)) { answer[k] = ''; break; }
    }
  }
  const read = k => typeof answer[k] === 'string' ? answer[k] : '';
  const doc = both.length || (!skip && facts.length) ? readSource(input.doc ?? '') : null;
  const store = both.length ? readSource(input.store ?? '') : null;
  for (const k of both) {
    const text = read(k);
    answer[k] = !unread(text, [doc.valued, store.valued]) && numbers(text, true).every(n => doc.has(n) || store.has(n)) ? text : '';
  }
  for (const k of plain) answer[k] = skip ? '' : read(k);
  // 사실 칸은 원문에서 찾은 구절이 받쳐야 하고, 답의 수는 그 구절 자리에 있는 원문의 수와만 견준다.
  // 수가 원문의 여러 곳에 있으면 구절을 「…」로 이어 세 대목까지 적는다. 대목마다 원문에 있어야 한다.
  for (const k of facts) {
    const from = k + '_from', text = read(k), quote = read(from);
    const pieces = quote.split(/\s*(?:…|\.{3,})\s*/u).filter(Boolean);
    const found = skip || !text || !pieces.length || pieces.length > QUOTES ? [null] : pieces.map(piece => doc.find(piece));
    const evidence = found.every(Boolean) ? found.flat() : null;
    const valid = Boolean(evidence) && !unread(text, [doc.valued]) && numbers(text, true).every(n => evidence.some(y => agrees(n, y, true)));
    answer[k] = valid ? text : '';
    answer[from] = valid ? quote : '';
  }
  const missing = must.some(k => (!skip || both.includes(k)) && !read(k));
  return { answer, missing };
}

// 손님 문의를 읽은 답은 앱이 보낸 줄 번호 안에 있는지만 본다. 하나라도 벗어나면 그 줄만 빼지 않고 답을 통째로 버린다.
// 한 줄이 빠진 채 셈하면 틀린 값이 되기 때문이다. 정한 칸만 다시 담아 다른 글이 앱에 닿지 않게 한다.
function checkedRead({ lines, rules, date, human }, { max }, input) {
  const whole = v => Number.isSafeInteger(v) && v >= 1 && v <= 99999;
  const inside = (list, count) => list.length <= max && list.every(x => whole(x.n) && x.n <= input.rows.length && whole(x[count]));
  if (!inside(lines, 'count') || !inside(rules, 'times')) return null;
  const day = /^20\d\d-\d\d-\d\d$/.test(date) ? date : '';
  return { answer: { lines: lines.map(({ n, count }) => ({ n, count })), rules: rules.map(({ n, times }) => ({ n, times })), date: day, human }, missing: false };
}

export function checkAnswer(value, { schema, check, system }, input) {
  if (!fits(value, schema)) return null;
  if (check.kind === 'read') return checkedRead(value, check, input);
  if (check.kind === 'text') return checkedText(value, schema, check, input, system);
  const { list, index, max } = check;
  if (!Array.isArray(value[list])) return null;
  const keep = choices(schema?.properties?.[list]?.items), seen = new Set(), kept = [];
  for (const item of value[list]) {
    const n = item?.[index];
    if (!Number.isInteger(n) || n < 1 || n > input.rows.length || seen.has(n)) continue;
    seen.add(n);
    kept.push(Object.fromEntries([[index, n], ...keep.filter(k => Object.hasOwn(item, k)).map(k => [k, item[k]])]));
    if (kept.length === max) break;
  }
  return { answer: { [list]: kept }, missing: false };
}
