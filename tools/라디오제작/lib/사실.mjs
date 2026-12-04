// 사실 기준표 추출기 — 브리프 원문(glossary.json factAnchors)과 받아쓰기(fact_mismatch)가 같은 셈을 쓴다(설계 v4 §5-2).
// 숫자 · 금액 · 날짜 · 퍼센트와 법안명 · 공공기관명은 절대 자동 치환하지 않고 비교만 한다.

const UNIT = '(%|퍼센트|프로|조\\s?원|억\\s?원|만\\s?원|천\\s?원|원|조|억|만|배|명|개사|개|년|월|일|분기|GW|MW|TB|B)';
// 부호는 숫자에 바로 붙고 앞이 글자 · 숫자가 아닐 때만 음수로 본다(10-20%의 범위 줄표, 「- 35%」의 글머리표는 부호가 아니다).
const SIGN = '(?:(?<![0-9A-Za-z가-힣%)\\]])([-−－])|(마이너스)\\s?|(?<=[가-힣])([-−－])(?=[\\d.,]+\\s?(?:%|퍼센트|프로)))?';
const NUM = '(\\d[\\d,]*(?:\\.\\d+)?)';
const NUMBER_RE = new RegExp(`${SIGN}${NUM}\\s?${UNIT}`, 'g');

const FULL_DATE_RE = /(?<!\d)(\d{4})(?:([-./])(\d{1,2})\2(\d{1,2})(?!\d)|년[,\s]*(\d{1,2})월[,\s]*(\d{1,2})일)/g;
const YEAR_MONTH_RE = /(?<!\d)(?:(\d{4})년[,\s]*(\d{1,2})월|((?:19|20)\d{2})-(0[1-9]|1[0-2])(?![-\d]))/g;
const MONTH_DAY_RE = /(?<!\d)(\d{1,2})월\s*(\d{1,2})일/g;

// 달러: $1 billion · 1bn dollars · 1B달러 · 10억 달러 · 1조 2000억 달러를 같은 값으로 편다.
const EN_SCALE = { trillion: 1e12, tn: 1e12, t: 1e12, billion: 1e9, bn: 1e9, b: 1e9, million: 1e6, mn: 1e6, m: 1e6, thousand: 1e3, k: 1e3 };
const EN_WORD = '(trillion|billion|million|thousand|tn|bn|mn|[tbmk])';
const DOLLAR_SIGN_RE = new RegExp(`${SIGN}(?:US)?\\$\\s?([-−－])?${NUM}(?:\\s?${EN_WORD}(?![A-Za-z]))?(?:\\s?(?:dollars?|USD|달러))?`, 'gi');
const DOLLAR_WORD_RE = new RegExp(`${SIGN}${NUM}\\s?(?:${EN_WORD}\\s?)?(?:US\\s?)?(?:dollars?|USD)(?![A-Za-z])|${SIGN}${NUM}\\s?${EN_WORD}\\s?달러`, 'gi');
const SMALL = { 천: 1e3, 백: 1e2, 십: 10 }, BIG = { 조: 1e12, 억: 1e8, 만: 1e4 };
const KO_SCALE = '(?:[천백십]\\s?[조억만](?!큼)|[조억만](?!큼)|[천백십])';
// 앞 숫자를 줄인 말(천억 = 1천억, 백만 명). 다른 한글 낱말 속에서는 읽지 않고, 숫자 단위 바로 뒤(1조천억)는 읽는다.
const BARE_HEAD = '(?:(?<![가-힣\\d])|(?<=\\d\\s?[조억만천백]))';
const KO_PART = `(?:\\d[\\d,]*(?:\\.\\d+)?\\s?${KO_SCALE}|${BARE_HEAD}[천백십]{1,2}\\s?[조억만](?!큼))`;
const BARE_BIG = `${BARE_HEAD}[천백십]{1,2}\\s?[조억](?![가-힣]*장자)`;
const DOLLAR_KO_RE = new RegExp(`${SIGN}((?:${KO_PART}\\s?)+(?:\\d[\\d,]*\\s?)?|${NUM}\\s?)(?:미국\\s?)?달러`, 'g');

// 원화 · 인원: 1조 2천억 원 · 3천억 원 · 5백만 명처럼 여러 단위를 이어 말한 것을 통째로 읽는다.
const KO_AMOUNT_RE = new RegExp(`${SIGN}(?:((?:${KO_PART}\\s?)+(?:(?<=[천백십만]\\s?)\\d[\\d,]*\\s?)?)(원|명|개사|개|배)|((?:${KO_PART}\\s?)*(?:\\d[\\d,]*(?:\\.\\d+)?\\s?[천백십]?[조억만](?!큼)|${BARE_BIG}))|${NUM}\\s?(원|명|개사|개|배))`, 'g');
// 범위의 시작값(10-30%의 10, 10~20억 원의 10, 10에서 30%의 10): 끝값의 단위를 빌려 읽는다.
const RANGE_UNIT = '(?:%|퍼센트|프로|원|명|개사|개|배|달러|년|월|일|분기|GW|MW|TB|B)';
const RANGE_RE = new RegExp(`(?<![\\d.,A-Za-z%)\\]−－-])(마이너스\\s?|[-−－])?${NUM}\\s?(?:[-~∼–〜]|에서)\\s?(?=${NUM}\\s?(${KO_SCALE}\\s?${RANGE_UNIT}?|${RANGE_UNIT}))`, 'g');
/** 천 · 백 · 십은 뒤의 만 · 억 · 조에 묶어 읽는다(1천5백억 = 1500억). */
function parseKo(text) {
  let total = 0, section = 0;
  for (const [, num, small, bare, big] of text.matchAll(/(?:(\d[\d,]*(?:\.\d+)?)\s*([천백십]?)|([천백십]))\s*([조억만]?)/g)) {
    section += toNumber(num ?? 1) * (SMALL[small || bare] || 1);
    if (big) { total += section * BIG[big]; section = 0; }
  }
  return total + section;
}
/** 같은 값은 어떻게 말했든 같은 글자로 쓴다(1.5조 · 1조 5천억 → 1조5000억). */
function koNorm(value) {
  let rest = Number(value.toPrecision(15)), out = '';
  for (const big of ['조', '억', '만']) { const n = Math.floor(rest / BIG[big]); if (n) { out += `${n}${big}`; rest -= n * BIG[big]; } }
  return out + (rest || !out ? clean(rest) : '');
}
// 숫자 바로 앞 명사(예산 30억의 「예산」). 꾸밈말과 때를 나타내는 말은 건너뛰고 조사는 뗀다.
const FILLER = /(?:^|\s)(?:약|총|최대|최소|무려|대략|거의|각각|올해|내년|지난해|작년)$/;
const NOT_CONTEXT = /^(?:이상|이하|정도|대비|기준|모두|전체|그리고|하지만)$/;
const NUMBER_TAIL = '\\d[\\d,.]*\\s?(?:[천백십조억만]\\s?)*(?:원|달러|%|퍼센트|프로|명|개사|개|배)?';
const MODIFIED_BY_NUMBER = new RegExp(`${NUMBER_TAIL}(?:인|의|짜리|규모의|규모인|이던|이었던|에\\s?달하는|에\\s?이르는)\\s*$`);
const FOLLOWS_NUMBER = new RegExp(`${NUMBER_TAIL}\\s*$`);
/** { noun, modified: 앞 수치가 꾸미는 명사(30억 원인 예산), afterNumber: 바로 앞이 수치, owned: 「A사 점유율」처럼 주인이 붙은 명사 } */
function contextNoun(text, index) {
  let before = text.slice(0, index).trimEnd();
  while (FILLER.test(before)) before = before.replace(FILLER, '').trimEnd();
  const m = /([가-힣]{2,})\s*[:：]?$/.exec(before);
  const noun = m?.[1].replace(/(?:에서|으로|부터|까지|보다|은|는|이|가|을|를|의|에|도|만|로|와|과)$/, '');
  if (!noun || noun.length < 2 || NOT_CONTEXT.test(noun)) return null;
  const head = before.slice(0, m.index);
  return { noun, modified: MODIFIED_BY_NUMBER.test(head), afterNumber: FOLLOWS_NUMBER.test(head), owned: /[A-Za-z가-힣0-9]\s+$/.test(head) && !FOLLOWS_NUMBER.test(head) };
}
/** 같은 명사라도 금액과 비율, 명과 개는 따로 묶는다. */
export const bindKind = (n) => (n.kind === 'count' ? /[가-힣A-Z]+$/.exec(n.norm)?.[0] || 'count' : n.kind);

const toNumber = (x) => Number(String(x).replace(/,/g, ''));
const clean = (x) => String(Number(x.toPrecision(12)));
const dollarNorm = (value, negative) => {
  const body = value >= 1e8 ? `${clean(value / 1e8)}억달러` : value >= 1e4 ? `${clean(value / 1e4)}만달러` : `${clean(value)}달러`;
  return negative ? `-${body}` : body;
};
const unitKind = (u) => (/%|퍼센트|프로/.test(u) ? 'percent' : /원/.test(u) || /^(조|억|만)$/.test(u) ? 'money' : /년|월|일|분기/.test(u) ? 'date' : 'count');
const canonUnit = (u) => u.replace(/\s+/g, '').replace(/퍼센트|프로/, '%');
const validDate = (m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31;

/** 글에서 단위가 붙은 수치 · 날짜 · 달러 금액을 뽑는다. norm이 같으면 같은 사실로 본다. 완전한 날짜는 한 묶음(2026-1-22)으로만 낸다. */
export const extractNumbers = (text) => analyze(text).numbers;
/** 범위로 말한 두 끝값의 짝(10~20%). loose는 단위를 두 번 말해(5%에서 20%) 범위인지 변화인지 모르는 것이다. */
export const extractRanges = (text) => analyze(text).ranges;
function analyze(text) {
  const out = [];
  const original = String(text || '');
  let s = original;
  const rangeStart = new Map(); // 범위 끝값 위치 → 시작값 위치(앞 명사를 같이 쓴다)
  // 먼저 잡은 자리는 같은 길이의 빈칸으로 지워 낱개로 다시 잡히지 않게 한다.
  const take = (re, kind, normOf) => {
    s = s.replace(re, (...args) => {
      const groups = args.slice(1, typeof args[args.length - 1] === 'object' ? -3 : -2);
      const index = typeof args[args.length - 1] === 'object' ? args[args.length - 3] : args[args.length - 2];
      const norm = normOf(groups);
      if (!norm) return args[0];
      out.push({ raw: args[0].trim(), norm, kind, index, end: index + args[0].trimEnd().length });
      return ' '.repeat(args[0].length);
    });
  };
  take(FULL_DATE_RE, 'date', (g) => {
    const [y, m, d] = [g[0], g[2] ?? g[4], g[3] ?? g[5]].map(Number);
    return validDate(m, d) ? `${y}-${m}-${d}` : null;
  });
  take(YEAR_MONTH_RE, 'date', (g) => {
    const [y, m] = [g[0] ?? g[2], g[1] ?? g[3]].map(Number);
    return validDate(m, 1) ? `${y}-${m}` : null;
  });
  take(MONTH_DAY_RE, 'date', (g) => (validDate(Number(g[0]), Number(g[1])) ? `${Number(g[0])}-${Number(g[1])}` : null));
  s = s.replace(RANGE_RE, (all, sign, start, end, tail, index) => {
    const n = extractNumbers(`${sign ? '마이너스 ' : ''}${start}${tail}`)[0];
    if (!n) return all;
    out.push({ raw: `${start}${tail}`, norm: n.norm, kind: n.kind, index, end: index + all.length });
    rangeStart.set(index + all.length, index);
    return ' '.repeat(all.length);
  });
  take(DOLLAR_SIGN_RE, 'money', (g) => dollarNorm(toNumber(g[4]) * (EN_SCALE[String(g[5] || '').toLowerCase()] || 1), !!(g[0] || g[1] || g[2] || g[3])));
  take(DOLLAR_WORD_RE, 'money', (g) => {
    const k = g[3] !== undefined ? 0 : 5;
    return dollarNorm(toNumber(g[k + 3]) * (EN_SCALE[String(g[k + 4] || '').toLowerCase()] || 1), !!(g[k] || g[k + 1] || g[k + 2]));
  });
  take(DOLLAR_KO_RE, 'money', (g) => dollarNorm(parseKo(g[3]), !!(g[0] || g[1] || g[2])));
  take(KO_AMOUNT_RE, 'money', (g) => `${g[0] || g[1] || g[2] ? '-' : ''}${koNorm(parseKo(g[3] ?? g[5] ?? g[6]))}${g[4] || g[7] || ''}`);
  for (const n of out) if (/(명|개사|개|배)$/.test(n.norm)) n.kind = 'count';
  for (const m of s.matchAll(NUMBER_RE)) {
    const sign = m[1] || m[2] || m[3] ? '-' : '';
    out.push({ raw: m[0].trim(), norm: `${sign}${String(toNumber(m[4]))}${canonUnit(m[5])}`, kind: unitKind(m[5]), index: m.index, end: m.index + m[0].length });
  }
  out.sort((a, b) => a.index - b.index);
  // 문장 번호(소수점은 문장 끝이 아니다)
  const breaks = [...original.matchAll(/[.!?。](?=\s|$)|\n/g)].map((m) => m.index);
  let prev = null;
  for (const n of out) {
    n.sentence = breaks.filter((b) => b < n.index).length;
    const at = rangeStart.get(n.index);
    if (at !== undefined) n.ctx = out.find((x) => x.index === at)?.ctx ?? null; // 범위의 끝값은 시작값과 같은 명사
    else {
      const ctx = n.kind === 'date' ? null : contextNoun(original, n.index);
      // 앞 수치가 꾸미는 명사는 이 수치의 이름이 아니다. 바로 앞이 수치여도 그 수치에 제 이름이 있으면(예산 30억 원 집행액 20억 원) 새 이름이다.
      n.ctx = ctx && !ctx.modified && (!ctx.afterNumber || !!prev?.noun) ? ctx : null;
    }
    n.noun = n.ctx?.noun ?? null;
    prev = n;
  }
  const ranges = [];
  const addRange = (a, b, loose) => { if (a && b && a.kind === b.kind && a.kind !== 'date') ranges.push({ norm: `${a.norm}~${b.norm}`, raw: original.slice(a.index, b.end).trim(), kind: a.kind, index: a.index, loose }); };
  for (const [end, start] of rangeStart) addRange(out.find((x) => x.index === start), out.find((x) => x.index >= end && x.index <= end + 1), false);
  out.forEach((a, i) => {
    const b = out[i + 1];
    if (!b || rangeStart.has(b.index)) return;
    const gap = /^\s*(?:([-~∼–〜])|에서|부터)\s*$/.exec(original.slice(a.end, b.index));
    if (gap && bindKind(a) === bindKind(b)) addRange(a, b, !gap[1]);
  });
  return { numbers: out.map(({ ctx, ...n }) => ({ ...n, owned: !!ctx?.owned })), ranges };
}
/** 옛 용어집에 저장된 값(10000명)도 지금 셈으로 다시 편다(1만명). */
export function renormNumber(norm, kind) {
  if (kind === 'date') return norm;
  const again = extractNumbers(norm);
  return again.length === 1 && again[0].kind !== 'date' ? again[0].norm : norm;
}

/** 완전한 날짜가 확인됐으면 덜 자세하게 말한 것(연도 · 연월 · 월일 · 월)도 같은 사실이다. 날짜끼리 섞은 조합은 만들지 않는다. */
function coarserDates(norm) {
  const full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(norm);
  if (full) return [`${full[1]}-${full[2]}`, `${full[2]}-${full[3]}`, `${full[1]}년`, `${full[2]}월`];
  const ym = /^(\d{4})-(\d{1,2})$/.exec(norm);
  if (ym) return [`${ym[1]}년`, `${ym[2]}월`];
  const md = /^(\d{1,2})-(\d{1,2})$/.exec(norm);
  return md ? [`${md[1]}월`] : [];
}

// 법안명: 「…기본법 · …진흥법 · …보호법 · …법안」과 영어 「… Act」. 방법 · 문법 · 불법 같은 일반어는 꼬리 목록에 없어서 잡히지 않는다.
const LAW_RE = /([A-Za-z가-힣0-9·]*?)(기본법|진흥법|보호법|촉진법|특별법|규제법|육성법|지원법|저작권법|정보통신망법|법안)(?![가-힣]*법)/g;
const ACT_RE = /\b(?:[A-Z][A-Za-z]*\s){0,4}(?:AI\s)?Act\b/g;
// 법 이름이 아니라 그 앞에서 꾸미는 말(「이번 법안」 「통과된 법안」)
const GENERIC_BEFORE = /^(이번|새|새로운|그|이|저|해당|관련|두|세|여러|각|모든|한국|우리|정부|국내|미국|중국|일본|유럽|EU)$|(은|는|을|를|의|한|된|될|할|던|인|로|에|서|도|와|과)$/;
const NAME_BEFORE_AI = /^(생성|생성형|고영향|고위험|범용|차세대|국가|산업|디지털)$/;
const COMPLETE_LAW = /^(저작권법|정보통신망법)$/;
export const normLaw = (x) => String(x).replace(/^(the|under|and|of)\s+/i, '').replace(/\s+/g, '').replace(/인공지능/g, 'ai').replace(/^(한국|우리|정부|국내|미국|중국|일본|유럽|eu)(의)?/i, '').toLowerCase();

export function extractLaws(text) {
  const s = String(text || '');
  const out = [];
  for (const m of s.matchAll(LAW_RE)) {
    const [joined, prefix, tail] = m;
    let start = m.index;
    const wordBefore = () => /([A-Za-z가-힣0-9·]+)\s+$/.exec(s.slice(0, start));
    const takeBefore = (test) => {
      const b = wordBefore();
      if (!b || !test(b[1])) return false;
      start = b.index;
      return true;
    };
    const isAi = (w) => /^(AI|인공지능)$/i.test(w);
    let named = prefix !== '' || COMPLETE_LAW.test(tail);
    if (tail === '법안' && (GENERIC_BEFORE.test(prefix) || prefix === '입')) named = false;
    if (prefix === '' && !named) {
      const b = wordBefore();
      if (b && isAi(b[1])) { start = b.index; named = true; takeBefore((w) => NAME_BEFORE_AI.test(w)); }
      else named = takeBefore((w) => !GENERIC_BEFORE.test(w));
    } else if (prefix !== '' && !COMPLETE_LAW.test(tail)) {
      if (!takeBefore((w) => isAi(w)) && /^(AI|인공지능)$/i.test(prefix)) takeBefore((w) => NAME_BEFORE_AI.test(w));
    }
    if (!named) continue;
    const raw = s.slice(start, m.index + joined.length);
    out.push({ raw, norm: normLaw(raw), kind: 'law', index: start });
  }
  for (const m of s.matchAll(ACT_RE)) out.push({ raw: m[0].trim(), norm: normLaw(m[0].trim()), kind: 'law', index: m.index });
  return out;
}

// 공공 · 정책 기관(회사 이름은 일반 언급이 많아 비교하지 않는다). 같은 기관의 다른 이름은 한 묶음으로 본다.
export const ORG_GROUPS = [
  ['과학기술정보통신부', '과기정통부', '과기부'],
  ['국가AI전략위원회', '국가인공지능전략위원회'],
  ['소프트웨어정책연구소', 'SPRi'],
  ['한국지능정보사회진흥원', 'NIA'],
  ['정보통신정책연구원', 'KISDI'],
  ['방송통신위원회', '방통위'],
  ['개인정보보호위원회', '개인정보위'],
  ['공정거래위원회', '공정위'],
  ['금융위원회', '금융위'],
  ['산업통상자원부', '산업부'],
  ['고용노동부', '노동부'],
  ['교육부'],
  ['EU 집행위원회', '유럽연합 집행위원회', 'European Commission'],
];
// 기관명 뒤에 이어지는 한글이 조사 · 서술격 · 직책일 때만 기관으로 본다(「교육부터」 「산업부문」 「금융위기」는 아니다).
const ORG_TAIL = /^(?:(?:장관|차관|위원장|관계자|대변인|측|산하)?(?:은|는|이|가|을|를|에|의|와|과|도|로|만|에서|으로|까지|에게|한테|께서|부터|처럼|보다|라고|라는|이나|나|하고|마저|조차|입니다|이다|이며|이고|였다|인데|다)*)$/;
export function extractOrgs(text) {
  const s = String(text || '');
  const out = [];
  ORG_GROUPS.forEach((names, group) => {
    for (const name of names) {
      const acronym = name === 'NIA' || name === 'SPRi' || name === 'KISDI';
      const re = new RegExp(`(?<![A-Za-z])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s?')}(?![A-Za-z])`, acronym ? 'g' : 'gi');
      for (const m of s.matchAll(re)) {
        const rest = /^[가-힣]*/.exec(s.slice(m.index + m[0].length))[0];
        if (!ORG_TAIL.test(rest)) continue;
        out.push({ raw: m[0], norm: names[0], kind: 'org', group, index: m.index });
      }
    }
  });
  return out;
}

/** 브리프 원문들에서 사실 기준표를 만든다(glossary.json의 factAnchors). */
export function buildFactAnchors(texts) {
  const numbers = new Map(), laws = new Map(), orgs = new Map(), bound = new Map(), ranges = new Map();
  const addNumber = (norm, raw, kind) => { if (!numbers.has(norm)) numbers.set(norm, { norm, raw, kind }); };
  for (const t of texts) {
    const found = analyze(t);
    for (const r of found.ranges) if (!ranges.has(r.norm)) ranges.set(r.norm, { norm: r.norm, raw: r.raw });
    const bind = (noun, n) => { const key = `${noun}|${bindKind(n)}`; bound.set(key, new Set([...(bound.get(key) || []), n.norm])); };
    for (const n of found.numbers) {
      addNumber(n.norm, n.raw, n.kind);
      if (n.noun) {
        bind(n.noun, n);
        // 「A사 점유율 30%, B사는 20%」: 같은 문장에서 제 이름 없이 이어진 같은 단위 값은 앞 명사의 값일 수 있다.
        for (const o of found.numbers) {
          if (o.index > n.index && o.sentence === n.sentence && bindKind(o) === bindKind(n) && (!o.noun || (n.owned && !o.owned))) bind(n.noun, o);
        }
      }
      if (n.kind === 'date') for (const c of coarserDates(n.norm)) addNumber(c, n.raw, 'date');
    }
    for (const l of extractLaws(t)) if (!laws.has(l.norm)) laws.set(l.norm, { norm: l.norm, raw: l.raw });
    for (const o of extractOrgs(t)) if (!orgs.has(o.norm)) orgs.set(o.norm, { norm: o.norm, raw: o.raw });
  }
  return { numbers: [...numbers.values()], laws: [...laws.values()], orgs: [...orgs.values()], ranges: [...ranges.values()], numberBindings: Object.fromEntries([...bound].map(([noun, norms]) => [noun, [...norms]])) };
}
