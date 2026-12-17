'use strict';

const {
  FIELD_NAMES, emptyProfile, makeFact, missingFact, normalizeText, maskSensitive,
  safeHttpsUrl, validateProfile, redactContactNumbers, NOT_OUR_PRICE,
} = require('./bizplan-profile-schema.cjs');

// The importer accepts data, never file names or handles. Only explicitly named
// source fields are traversed. Scores, proposed fixes and reviewer prose are not evidence.
const MAX_CHARS = 400_000;
const MAX_LINES = 8_000;
const MAX_LINE = 20_000;
const aliases = {
  title: '제목|사업명|회사명|기업명|서비스명|title|company name|project name',
  overview: '개요|사업 개요|사업 소개|회사 소개|회사/서비스 소개|서비스 소개|우리 일|사업 내용|overview|business overview|company overview|description|about',
  industry: '업종|업태|산업|산업 분야|사업 분야|industry|sector|industry sector',
  targetCustomers: '고객|대상|대상 고객|목표 고객|타깃 고객|타겟 고객|타깃|타겟|핵심 고객|고객층|target|target customers|customers|audience|target audience',
  products: '상품|제품|서비스|품목|주요 품목|주요 제품|주력 제품|제품 및 서비스|제품/서비스|창업 아이템|아이템|products|product|items|item|services|offerings|product/service',
  pricing: '단가|단가 범위|가격|가격대|가격 정책|요금|요금제|기준 단가|기준 단가/범위|기준 단가 및 범위|공통 단가|전 품목 공통 단가|모든 품목 공통 단가|구독료|pricing|price|unit price|price range|rates|rate',
  delivery: '납기|납기 기준|납품 일정|납품 기한|소요 기간|배송 기간|delivery|lead time|turnaround',
  terms: '조건|포함|제외|포함 조건|제외 조건|포함/제외|포함/제외 조건|포함 및 제외 조건|계약 조건|terms|inclusions|exclusions|included|excluded',
  differentiators: '차별점|차별화|차별성|경쟁력|경쟁사 대비 차별점|핵심 경쟁력|differentiators|differentiation|competitive advantage|unique selling point',
  tone: '말투|기본 말투|안내|기본 안내|기본 말투/안내|안내 문구|응대 말투|tone|voice|default tone',
  techStack: '기술|기술 스택|사용 기술|주요 기술|도구|사용 도구|개발 환경|기술 및 도구|stack|tech stack|technology stack|technologies|tools|toolkit',
  comparisonPoints: '비교|비교 항목|비교 포인트|비교 기준|비교점|차이점|comparison|comparison points|comparison criteria',
  competitor: '경쟁사|경쟁사명|경쟁 업체|경쟁 현황|경쟁사 현황|경쟁사 현황은 아래 표와 같음|경쟁사 분석|경쟁 서비스|competitor|competitors|competitor name|competition|competitive landscape',
  url: 'url|주소|웹사이트|사이트|홈페이지|링크|website|link|competitor url|경쟁사 주소',
};
const labelKey = text => text.toLowerCase().replace(/[\s*_]/g, '');
const labels = new Map();
for (const [field, names] of Object.entries(aliases)) {
  for (const name of [field, ...names.split('|')]) labels.set(labelKey(name), field);
}
const kindOf = label => labels.get(labelKey(label));
// Short account numbers need their column label to identify them. Keep them
// out of source quotations for the other cells on the same physical row.
const PRIVATE_COLUMN = 'privateAccount';
const columnKind = label => /계좌|입금처|\b(?:iban|bank account|account\s*(?:number|no\.?))\b/iu.test(label) ? PRIVATE_COLUMN : kindOf(label);
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const unknown = /^(?:미정|미확인|확인 ?필요|협의 ?예정|미기재|알 수 없음|기재 없음|내용 없음|tbd|tba|unknown|not specified|n\/?a|[-—–?]+)$/iu;
const titleWords = /사업(?:화\s*)?(?:지원\s*)?계획서|business plan/iu;
const labelPattern = /^([^:：|]{1,56})\s*[:：]\s*(.*)$/u;
const sectionPrefix = /^(?:(?:제\s*)?\d+(?:\.\d+)*(?:[.)장절]\s*|\s+)|[가-하Ⅰ-ⅫIVX]+[.)]\s*)/u;
const noOwn = NOT_OUR_PRICE;
const speculative = /(?:예[시제]|가령)\s*[:：]|가정하면|예정|잠정|추후|미확정|아직 미정|검토 중|확정 전|예를 들어|for example|hypothetical|tentative|not confirmed/iu;
// Each amount is read once from its first digit and has a single parse, so a
// 20,000-character run of digits, dots or unit words is checked in linear time.
const moneySign = /[₩￦$€£]\s*\d|(?:USD|KRW|EUR|GBP)\s*\d|무료|free\b/iu;
const amountRun = /\d[\d,.]*(?:\s*[백천만억](?:\s*\d[\d,.]*)?)*/gu;
const moneyUnit = /\s*(?:원|달러|USD|KRW|EUR|GBP)/iuy;
function hasCurrency(text) {
  if (moneySign.test(text)) return true;
  amountRun.lastIndex = 0;
  for (let match; (match = amountRun.exec(text));) {
    moneyUnit.lastIndex = match.index + match[0].length;
    if (moneyUnit.test(text)) return true;
  }
  return false;
}
const priceWords = /구독료|이용료|이용 요금|판매가|단가|가격|빌리는 값|한 건(?:의 평균)? 값|당\s*\d|per (?:user|seat|month|hour)|(?:price|costs?|charges?|pricing)\b/iu;
const techWords = /기술|스택|도구|개발 환경|사용합|구현|\b(?:toolkit|stack|built with|built on|implemented in|tools|technologies|using|we use)\b/iu;
const techNames = /(?<![\w.])(?:Node\.js|Next\.js|Vue\.js|React(?: Native)?|TypeScript|JavaScript|Python|PostgreSQL|MySQL|MongoDB|SQLite|Docker|Kubernetes|FastAPI|Flask|PyTorch|TensorFlow|Flutter|Figma|AWS|Redis|Vue|Kotlin|Rust|Django)(?![\w.])/giu;
const urlTokens = /[a-z][a-z\d+.\-]*:\/\/[^\s<>|"'\x60]+/giu;
const rivalSection = /경쟁\s*(?:사|업체|제품|현황)|경쟁\s*분석|\bcompetit(?:ors?|ion|ive landscape)\b/iu;
const commentary = /(?:시사점|비교\s*(?:분석|결과)|시장\s*(?:현황|분석)|대응\s*(?:방안|전략)|개요|요약|특징|결론|분석 결과|국내에는|해외에는|여러 업체|\b(?:analysis|conclusion|implications|takeaways)\b)|(?:있다|이다|한다|입니다|습니다|있음|한다는 점)[.!?。]?$/iu;
const denied = /(?:아니|않(?:습|는|음|습니다)|제외|제공하지|사용하지|미지원|지원 중단|배제|except|excluding|\b(?:not|no|never)\b|without|instead of)/iu;
// For a model-assisted pass, each pattern identifies only the span asserted to
// belong to this field. Named entities and conditions stay attached to prices.
const proseTopics = [
  ['targetCustomers', /(?:주(?:요|된)\s*이용자(?:는|층은)|이 서비스의 대상은|designed for|built for|primarily serves?|our audience (?:is|includes))\s+(.+)/iu],
  ['industry', /(?:영위하는\s*분야는|사업 영역은|our sector is|we (?:operate|speciali[sz]e) in)\s+(.+)/iu],
  ['products', /(?:제공하는 (?:제품|상품|서비스)는|판매하는 (?:제품|상품)은|our (?:product line|offerings) (?:includes?|consists? of)|our products? (?:includes?|is|are))\s+(.+)/iu],
  ['overview', /^((?:우리의 일은|저희의 업무는|our business (?:provides|is)|our service (?:connects|helps|enables))\s+.+)/iu],
  ['pricing', /^((?:견적표에는|가격표에는|we charge|our standard rate is)\s+.+)/iu],
  ['delivery', /^((?:평균 납품까지|납품까지는|납품에는|our turnaround is|we deliver within|delivery takes)\s+.+)/iu],
  ['terms', /^((?:계약 범위에는|기본 작업에는|제공 범위에는|our (?:package|contract) includes)\s+.+)/iu],
  ['differentiators', /^((?:우리만의 강점은|다른 점은|our (?:advantage|strength) is)\s+.+)/iu],
  ['tone', /^((?:고객에게는|문의에 답할 때는|we reply (?:in|with))\s+.+)/iu],
  ['comparisonPoints', /(?:비교할 기준은|견주어 볼 항목은|criteria for comparison (?:include|are))\s+(.+)/iu],
];

function stripMarkup(text) {
  return text.trim().replace(/^[-*+]\s+|^\d+[.)]\s+/u, '').replace(/\*\*|__/g, '').trim();
}

function isTableDivider(line, width) {
  if (!/^\|?\s*:?-{2}/u.test(line) || !line.includes('|')) return false;
  const cells = line.replace(/^\||\|$/gu, '').split('|');
  return cells.length === width && cells.every(cell => /^\s*:?-{2,}:?\s*$/u.test(cell));
}

// Match in presentation text, then recover the corresponding original characters
// (including internal emphasis). A quotation is always a contiguous source span.
function originalSpan(value, source) {
  if (!value || source.includes(value) || !/\*\*|__/u.test(source)) return value;
  let visible = '', offsets = [];
  for (let i = 0; i < source.length; i++) {
    if (source.startsWith('**', i) || source.startsWith('__', i)) { i++; continue; }
    offsets.push(i);
    visible += source[i];
  }
  const pos = visible.indexOf(value);
  if (pos < 0) return value;
  let from = offsets[pos], to = offsets[pos + value.length - 1] + 1;
  if (/\*\*$|__$/u.test(source.slice(0, from))) from -= 2;
  if (/^\*\*|^__/u.test(source.slice(to))) to += 2;
  return source.slice(from, to);
}

function sectionKind(text) {
  return kindOf(stripMarkup(text).replace(sectionPrefix, '').replace(/[:：]$/, '').trim());
}

// "4. 가격 정책" and "제4장" are chapter 4. "3.1 가격" is a sub-section, not a chapter.
function chapterNumber(text) {
  const match = text.replace(/\*\*|__/gu, '').trim().match(/^(?:제\s*)?(\d{1,3})(?:[.)장]\s*|\s+)(?!\d)/u);
  return match ? Number(match[1]) : null;
}

// A source record either carries a real line or a single cell. A synthetic
// heading, table separator or concatenation must never become a quotation.
function sourceRecords(input) {
  const out = [];
  let size = 0;
  const previousRecords = [];
  const full = () => size >= MAX_CHARS || out.length >= MAX_LINES;
  // All nested input lists share the document's limits. Once the last usable
  // record has been read, do not normalize rows from later tables or sections.
  function visit(list, consume) {
    if (!Array.isArray(list)) return;
    const end = Math.min(list.length, MAX_LINES);
    for (let i = 0; i < end && !full(); i++) consume(list[i]);
  }
  function push(text, meta = {}) {
    if (typeof text !== 'string' || full()) return;
    if (text.length > MAX_CHARS) {
      // Drop the truncated final line, which could contain half of a URL or number.
      const prefix = text.slice(0, MAX_CHARS);
      text = prefix.slice(0, Math.max(0, prefix.lastIndexOf('\n')));
    }
    for (const line of text.split(/\r\n?|\n/u)) {
      size += line.length + 1;
      if (size > MAX_CHARS || out.length >= MAX_LINES) break;
      if (line.length > MAX_LINE) { previousRecords.length = 0; continue; }
      let text = normalizeText(line, MAX_LINE);
      // Consecutive source paragraphs can split a contact number or its label.
      // Redact both halves before either record becomes evidence or model input.
      const previousText = previousRecords.at(-1)?.text;
      if (previousText && /^[^\p{L}\d|]*(?:\d|[a-z]{2}\d{2})/iu.test(text) && !previousText.endsWith('|') &&
          !(text.includes('|') && previousText.includes('|'))) {
        const lines = [...previousRecords.map(record => record.text), text];
        const source = lines.join('\n');
        const masked = redactContactNumbers(source);
        if (masked !== source) {
          const parts = masked.split('\n');
          if (parts.length === lines.length) {
            previousRecords.forEach((record, i) => { record.text = parts[i].trim(); });
            text = parts.at(-1).trim();
          }
        }
      }
      const record = { ...meta, text };
      out.push(record);
      if (text) {
        // Keep short numeric fragments between the first and last contact lines.
        // A complete phone or resident number contains fewer than 20 digits.
        if (text.length > 40 || !/^[\d\s().+*_\x60-]*\d[\d\s().+*_\x60-]*$/u.test(text)) previousRecords.length = 0;
        else if (previousRecords.length === 20) previousRecords.shift();
        previousRecords.push(record);
      }
    }
  }
  function paragraph(p) {
    if (typeof p === 'string') push(p);
    else if (plain(p) && !p.toc) push(p.text, { heading: p.heading === true || Number.isInteger(p.level), level:p.level });
  }
  function table(t) {
    previousRecords.length = 0;
    if (!plain(t)) return;
    const columns = t.cols ?? t.headers ?? t.columns;
    const cols = Array.isArray(columns) ? columns.slice(0, 32) : [];
    // Count the original document, before privacy masking or whitespace folding
    // can shrink a very long cell. A header is consumed only once per table.
    const rawSize = values => values.reduce((n, v) => n + (typeof v === 'string' ? v.length : 0), values.length);
    size += rawSize(cols);
    if (size > MAX_CHARS) return;
    const headers = cols.map(v => typeof v === 'string' && v.length <= MAX_LINE ? columnKind(v) : undefined);
    visit(t.rows, row => {
      if (!Array.isArray(row) || row.length !== cols.length) return;
      size += rawSize(row);
      if (size > MAX_CHARS) return;
      const cells = row.map((v, j) => {
        if (typeof v !== 'string' || v.length > MAX_LINE) return '';
        return headers[j] === PRIVATE_COLUMN && v.trim() ? '[가림]' : normalizeText(v, MAX_LINE);
      });
      out.push({ text: '', cells, headers, labels:cols });
    });
  }
  function section(s) {
    previousRecords.length = 0;
    if (!plain(s)) return;
    push(s.title ?? s.heading ?? s.name, { heading: true, section: true });
    const body = s.text ?? s.content ?? s.body;
    if (Array.isArray(body)) visit(body, paragraph);
    else push(body);
    visit(s.paragraphs, paragraph);
    visit(s.tables, table);
  }
  if (typeof input === 'string' && /^[\s\uFEFF]*[\[{]/u.test(input)) {
    try { if (input.length <= MAX_CHARS * 3) input = JSON.parse(input); }
    catch {
      // A broken object envelope can still carry scores and reviewer prose, so it
      // yields nothing. Ordinary writing may open with a placeholder such as
      // "{공방명}", and a Markdown link begins with [. Both remain plain text.
      if (/^[\s\uFEFF]*\{\s*(?:["'}]|[A-Za-z_$][\w$-]*\s*:|$)/u.test(input)) return out;
    }
  }
  if (typeof input === 'string') { push(input); return out; }
  if (Array.isArray(input)) {
    visit(input, item => {
      if (plain(item) && (item.title || item.heading && typeof item.heading === 'string')) section(item);
      else paragraph(item);
    });
    return out;
  }
  if (!plain(input)) return out;
  const review = input.read != null || Object.hasOwn(input, 'planChanged') ? input : input.reviewResult ?? input.review ?? input;
  const hasRead = plain(review) && Object.hasOwn(review, 'read');
  // The room keeps its last read and scores visible after a file change or removal.
  // A read record passed on its own, however, is the document the caller selected.
  const staleRead = review?.planChanged === true || hasRead && (review.read?.plan?.samePlan === false ||
    (review.read == null && Object.hasOwn(review, 'planChanged')));
  const read = staleRead ? null : review?.read ?? review;
  push(input.title, { field: 'title' });
  previousRecords.length = 0;
  const text = input.extractedText ?? input.text ?? input.markdown ?? input.body;
  const paragraphs = Array.isArray(input.paragraphs) && input.paragraphs.length ? input.paragraphs : read?.paragraphs;
  if (typeof text === 'string' && text.trim()) push(text);
  else if (Array.isArray(paragraphs) && paragraphs.length) {
    // Saved read records have {head,paras:[index]}; paragraphs themselves keep headings.
    visit(paragraphs, paragraph);
  } else {
    visit(input.sections ?? read?.sections, section);
  }
  visit(input.tables, table);
  if (staleRead || out.some(x => (x.cells || x.text) && x.field !== 'title')) return out;
  const scores = input.scores ?? input.reviewResult?.scores ?? input.review?.scores ?? read;
  if (scores !== read && read?.id && scores?.readId && read.id !== scores.readId) return out;
  visit(scores?.judges, judge => {
    if (judge?.status && judge.status !== 'ok') return;
    visit(judge?.scores, score => {
      // Even equal paragraph numbers from different judges are independent excerpts.
      if (Number.isInteger(score?.para) && score.para > 0) {
        previousRecords.length = 0;
        push(score.quote, { quoted: out.length + 1 });
      }
    });
  });
  return out;
}

const sentences = text => text.match(/.+?(?:[.!?。](?=\s|$)|$)/gu) || [];
function priceLine(text) {
  return hasCurrency(text) && priceWords.test(text) && !noOwn.test(text) && !speculative.test(text)
    && !/인건비|고정비|원가|이익|비용으로|원이 남|전체 예산|수수료|본전|불만|가운데|인상 전|원이 아닙|원이 아니/u.test(text);
}
function fieldValue(value) {
  if (value.length <= 400) return value;
  // Truncation only at a word boundary, never inside a price or a URL.
  const at = value.slice(0, 400).lastIndexOf(' ');
  return at > 0 ? value.slice(0, at) : '';
}
function evidenceWindow(source, value, limit = 600) {
  if (source.length <= limit) return source;
  const at = source.indexOf(value);
  return at < 0 ? '' : source.slice(at, at + limit);
}
function urlsOf(text) {
  return Array.from(text.matchAll(urlTokens), m => {
    let token = m[0].replace(/[.,;:!?。。，；！？]+$/u, '').replace(/(?<=[\da-z/%_-])[와과]$/iu, '');
    if (token.endsWith(')') && (token.match(/\)/g) || []).length > (token.match(/\(/g) || []).length) token = token.slice(0, -1);
    return token;
  });
}

function linkDestination(cell) {
  const link = cell.match(/^\[[^\]]*\]\(\s*<?(https:\/\/[^\s<>]+?)>?(?:\s+["'][^"']*["'])?\s*\)$/iu);
  return link ? link[1] : cell;
}

// Parenthesized notes and numeric commas travel with their owner. Other commas
// separate complete linked entries, or a list of short, standalone names.
function rivalItems(value) {
  const breaks = /\([^()]*\)|\s+\/\s+|;\s+|[,，]\s+|[와과]\s+/gu;
  const pieces = [], separators = [];
  let start = 0;
  for (const match of value.matchAll(breaks)) {
    if (match[0].startsWith('(')) continue;
    pieces.push(value.slice(start, match.index));
    separators.push(match[0]);
    start = match.index + match[0].length;
  }
  pieces.push(value.slice(start));
  const items = [];
  const simpleName = part => /^[\p{L}\p{N}&._-]{1,40}$/u.test(part.split(/\s+[-–—|]\s+|\s+https?:\/\/|\s*\(/iu, 1)[0].trim());
  let left = pieces[0];
  for (let i = 0; i < separators.length; i++) {
    const separator = separators[i];
    const right = pieces[i + 1];
    let split = true;
    if (/^[와과]/u.test(separator)) {
      split = /https?:\/\/\S+$/iu.test(left) && /https?:\/\//iu.test(right);
    } else if (/^[,，]/u.test(separator)) {
      const rightHasUrl = /https?:\/\//iu.test(right);
      split = rightHasUrl && /https?:\/\//iu.test(left) ||
        simpleName(left) && simpleName(right) && (rightHasUrl || !/[\s():：]/u.test(left.trim()));
    }
    if (split) { items.push(left.trim()); left = right; }
    else left += separator + right;
  }
  items.push(left.trim());
  return items;
}

function sourceFact(value, source, confidence = 'high') {
  const short = fieldValue(value);
  return makeFact(short, evidenceWindow(source, short), confidence);
}

function extract(input, collectSources = false) {
  const profile = emptyProfile();
  const sources = [];
  const contextKeys = new Set();
  let sourceSize = 0;
  let rivalDepth = null, pendingRival = null, unresolvedRival = false;
  function eligible(field, value, text) {
    if (sourceSize + text.length > 60_000 || sources.length >= 1024 || !value || value.length > 400 ||
        !text || text.length > 600 || !text.includes(value)) return;
    sources.push({field, value, text});
    sourceSize += text.length;
  }
  function add(field, value, source, confidence = 'high', context) {
    if (!Object.hasOwn(profile.fields, field)) return;
    const facts = profile.fields[field];
    if (facts.length >= 24) return;
    if (!value || unknown.test(value) || value === '[가림]') {
      if (facts[0].status !== 'known' && (!facts[0].sourceSnippet || facts[0].status === 'blank' && value)) {
        facts[0] = missingFact(value ? 'unknown' : 'blank', source.slice(0, 600));
      }
      return;
    }
    // Losing the last few words of a price or deadline can remove an exception or a billing unit.
    value = originalSpan(value, source);
    if (value.length > 400 && ['pricing','terms','delivery'].includes(field)) return;
    if (!context && facts.some(fact => fact.value === value && (field === 'products' ||
      !fact.appliesTo && fact.sourceSnippet === source))) return;
    const key = context ? JSON.stringify([field, value, context.key]) : null;
    if (key !== null && contextKeys.has(key)) return;
    const fact = sourceFact(value, source, confidence);
    if (context?.appliesTo) fact.appliesTo = context.appliesTo;
    if (context?.rowTerms) fact.rowTerms = context.rowTerms;
    const duplicate = key === null && facts.some(v => v.value === fact.value && (field === 'products' ||
      v.sourceSnippet === fact.sourceSnippet && v.appliesTo?.value === fact.appliesTo?.value));
    if (fact.status !== 'known' || duplicate) return;
    if (facts[0].status !== 'known') facts.length = 0;
    facts.push(fact);
    if (key !== null) contextKeys.add(key);
  }
  function competitor(name, url, comparison, source = '', previousName) {
    name = name.trim();
    if (!url && safeHttpsUrl(name)) { url = name; name = ''; }
    const named = name.length <= 100 && /[\p{L}\p{N}]/u.test(name) && !unknown.test(name) && !name.includes('[가림]') && !/[\/:@]/u.test(name);
    const n = previousName ? {...previousName} : named ? makeFact(name, evidenceWindow(source || name, name), 'high') : missingFact();
    const address = safeHttpsUrl(url);
    const u = address ? makeFact(url, evidenceWindow(source || url, url, 2448), 'high') : missingFact();
    if (!n.value && !u.value) return;
    const c = comparison && !unknown.test(comparison) ? makeFact(fieldValue(comparison), evidenceWindow(source || comparison, comparison), 'medium') : missingFact();
    const existing = profile.competitors.find(r => {
      if (r.url.value && u.value) return safeHttpsUrl(r.url.value) === address && (!r.name.value || !n.value || r.name.value === n.value);
      return n.value && r.name.value === n.value;
    });
    if (existing) {
      if (!existing.name.value) existing.name = n;
      if (!existing.url.value) existing.url = u;
      if (!existing.comparison.value) existing.comparison = c;
      return existing;
    }
    if (profile.competitors.length < 8) {
      const row = {name:n, url:u, comparison:c};
      profile.competitors.push(row);
      return row;
    }
  }
  function competitorLine(value, source) {
    pendingRival = null;
    unresolvedRival = false;
    const parts = rivalItems(value);
    for (const part of parts) {
      if (!part) continue;
      const url = urlsOf(part)[0] || '';
      const md = part.match(/^\[([^\]]+)\]\(/u);
      const details = part.match(/\(([^()]*)\)\s*$/u)?.[1] || '';
      const described = part.match(/\s+[-–—|]\s+(.+)/u)?.[1] || '';
      const name = md ? md[1] : part.split(/\s+(?:[-–—|]\s+)|\(|\[가림\]|[a-z][\w+.-]*:\/\//iu)[0].trim().replace(/[,:：\s-]+$/u, '');
      const explicit = url || md || details || described || kindOf(stripMarkup(source).match(labelPattern)?.[1] || '') === 'competitor';
      if (!explicit && (commentary.test(name) || /[.!?。]\s*$/u.test(name))) continue;
      const comparison = (details || described).split(/https?:\/\//iu)[0].trim();
      const row = competitor(name, url, comparison, source);
      if (parts.length === 1) pendingRival = row;
    }
  }
  function assign(field, value, source, label = '', context) {
    if (field === 'competitor') return competitorLine(value, source);
    if (field === 'url') {
      const url = linkDestination(value);
      if (!safeHttpsUrl(url)) {
        if (pendingRival && !pendingRival.name.value) {
          pendingRival = null;
          unresolvedRival = true;
        }
        return;
      }
      unresolvedRival = false;
      if (pendingRival && !pendingRival.url.value) pendingRival.url = makeFact(url, source);
      else if (pendingRival || rivalDepth !== null || /경쟁사|competitor/iu.test(label)) {
        pendingRival = competitor('', url, '', source, pendingRival?.name) || pendingRival;
      }
      return;
    }
    if (field === 'comparisonPoints' && unresolvedRival) return;
    if (field === 'comparisonPoints' && pendingRival) {
      if (!pendingRival.comparison.value && value && !unknown.test(value)) {
        pendingRival.comparison = makeFact(fieldValue(value), source, 'medium');
      }
      return;
    }
    if (rivalDepth !== null) return;
    unresolvedRival = false;
    pendingRival = null;
    if (!Object.hasOwn(profile.fields, field)) return;
    // When one column lists exclusions, copying its cell alone would invert meaning.
    if (field === 'terms' && value && implicitExclusion(label, value)) {
      if (source.includes(label) && source.length <= 400) add(field, source, source);
      return;
    }
    if ((field === 'pricing' || field === 'delivery') && (noOwn.test(value) || speculative.test(value))) return;
    add(field, value, source, 'high', context);
  }
  function implicitExclusion(label, value) {
    return /제외|exclu/iu.test(label) && !/포함|inclus/iu.test(label) && !/제외|exclu/iu.test(value);
  }
  function tableRow(headers, cells, source, labels = []) {
    if (source && headers.includes(PRIVATE_COLUMN)) {
      const parts = source.split('|');
      const first = source.startsWith('|') ? 1 : 0;
      headers.forEach((field, j) => {
        if (field !== PRIVATE_COLUMN || !cells[j]) return;
        cells[j] = '[가림]';
        parts[first + j] = parts[first + j].replace(/\S(?:.*\S)?/u, '[가림]');
      });
      source = parts.join('|');
    }
    const keyValue = labels.length === 2 && /^(?:항목(?:명)?|구분|속성|field|key|attribute)$/iu.test(labels[0]) &&
      /^(?:내용|값|기재 내용|설명|value|details?|description)$/iu.test(labels[1]);
    if (keyValue) {
      const field = kindOf(cells[0]);
      if (field) assign(field, cells[1], source || cells[1], cells[0]);
      return;
    }
    let nameAt = headers.indexOf('competitor');
    if (nameAt < 0 && rivalDepth !== null) {
      nameAt = labels.findIndex(v => typeof v === 'string' && /^(?:업체명|이름|회사명|브랜드|name|company|brand|업체|기업명)$/iu.test(v));
    }
    if (nameAt >= 0 || rivalDepth !== null) {
      const comparisonAt = headers.indexOf('comparisonPoints');
      const url = linkDestination(cells[headers.indexOf('url')] || '');
      competitor(cells[nameAt] || '', url, cells[comparisonAt] || '', source);
      return; // Rival prices and delivery terms do not describe our business.
    }
    const at = headers.indexOf('products');
    const canAddPrice = headers.includes('pricing') && profile.fields.pricing.length < 24;
    const productSource = source || cells[at];
    const hasProduct = at >= 0 && at === headers.lastIndexOf('products') && cells[at] && !unknown.test(cells[at]);
    const owner = canAddPrice && hasProduct ?
      sourceFact(originalSpan(cells[at], productSource), productSource) : null;
    const excludes = canAddPrice && labels.some(v => /(?:제외|예외|타사|비교|경쟁|except|exclu|rival|compar|competit)/iu.test(v) &&
      /품목|제품|서비스|상품|가격|단가|금액|item|product|service|price|rate/iu.test(v));
    // A row reference is administrative. All substantive columns are part of the
    // identity, so a different item, rate, term or delivery policy keeps its citation.
    const rowFields = ['pricing', 'terms', 'delivery'];
    const needsContext = hasProduct && (canAddPrice || source && headers.includes('pricing') && headers.some(field =>
      rowFields.includes(field) && profile.fields[field].length < 24));
    const rowMeaning = needsContext ? cells.flatMap((cell, j) => {
      if (!cell || headers[j] === PRIVATE_COLUMN || /^(?:순번|행\s*번호|row\s*(?:no\.?|number)|no\.)$/iu.test(labels[j])) return [];
      if (/^(?:자료|참고|출처|비고|note|source)$/iu.test(labels[j]) && /^(?:자료\s*)?\d+\s*행$|^row\s+\d+$/iu.test(cell)) return [];
      return [[labels[j], cell]];
    }) : undefined;
    let rowTerms;
    const termsAt = headers.indexOf('terms');
    if (!source && owner?.status === 'known' && termsAt >= 0 && termsAt === headers.lastIndexOf('terms')) {
      const term = cells[termsAt];
      if (term && term.length <= 400 && !unknown.test(term) && !implicitExclusion(labels[termsAt], term)) {
        const candidate = sourceFact(term, term);
        if (candidate.status === 'known') rowTerms = candidate;
      }
    }
    cells.forEach((value, i) => {
      const field = headers[i];
      if (!field || field === PRIVATE_COLUMN) return;
      const context = rowMeaning ? {key:[labels[i], rowMeaning]} : undefined;
      if (field === 'pricing') {
        if (excludes || !source && headers.length > 1 && owner?.status !== 'known') return;
        assign(field, value, source || value, labels[i], owner?.status === 'known' ? {...context, appliesTo:owner, rowTerms} : undefined);
      } else {
        // Standalone structured cells already carry the whole citation. Identical copies
        // add no evidence; their item-specific terms travel with the bound price.
        assign(field, value, source || value, labels[i], source && (field === 'terms' || field === 'delivery') ? context : undefined);
      }
    });
  }
  let active, sectionName = '', headings, headerText, headerPiped = false, code = false, emptyLabel, rivalNumber = null;
  const records = sourceRecords(input);
  for (const [rowIndex, row] of records.entries()) {
    if (row.quoted && row.quoted !== records[rowIndex - 1]?.quoted) {
      // Scores can quote nonadjacent paragraphs in arbitrary order. No state from
      // one quotation may assign fields, names or addresses to another.
      active = undefined;
      sectionName = '';
      headings = null;
      headerText = null;
      code = false;
      rivalDepth = null;
      pendingRival = null;
      unresolvedRival = false;
      emptyLabel = null;
    }
    const continuation = emptyLabel;
    emptyLabel = null;
    if (row.cells) { tableRow(row.headers, row.cells, '', row.labels); continue; }
    const line = row.text;
    if (/^(?:```|~~~)/u.test(line)) { code = !code; continue; }
    if (code) continue;
    if (row.field) { assign(row.field, line, line); continue; }
    if (!line) {
      headings = null;
      if (rivalDepth === null) pendingRival = null;
      continue;
    }
    if (line.includes('|')) {
      const cells = line.replace(/^\||\|$/gu, '').split('|').map(stripMarkup);
      if (cells.every(cell => /^:?-{2,}:?$/u.test(cell))) continue;
      const nextRow = records[rowIndex + 1];
      const separator = nextRow && nextRow.quoted === row.quoted && isTableDivider(nextRow.text, cells.length);
      // A divider starts a new header even directly after a different table.
      // Otherwise an established table already tells us each data cell's role.
      if (headings && !separator) {
        if (headings.length === cells.length) { tableRow(headings, cells, line, headerText); continue; }
        if (headings.includes(PRIVATE_COLUMN)) continue;
        // A malformed row of this table is skipped on its own. The header still
        // applies to the rows after it, and a label/value pair keeps its meaning.
        if (line.startsWith('|') === headerPiped) {
          const field = cells.length === 2 && columnKind(cells[0]);
          if (field) assign(field, cells[1], line, cells[0]);
          continue;
        }
      }
      const cols = cells.map(columnKind);
      // In a separator-free key/value row, "계좌 이체" is a payment method.
      // Once a header is recognized, apply the broader privacy rule to every column.
      const header = separator || !headings && cols.slice(1).some((field, i) =>
        field === PRIVATE_COLUMN ? /(?:계좌(?:\s*번호)?|입금처|iban|account(?:\s*(?:number|no\.?))?)\s*$/iu.test(cells[i + 1]) : field);
      if (header) {
        headings = cols; headerText = cells; headerPiped = line.startsWith('|'); continue;
      }
      if (cols[0] && cells.length === 2) { assign(cols[0], cells[1], line, cells[0]); continue; }
    }
    headings = null;
    const heading = line.match(/^#{1,6}\s+(.+)$/u);
    const body = stripMarkup(heading ? heading[1] : line);
    const sectionField = sectionKind(body);
    if (heading || row.heading || sectionField && !/[:：]$/u.test(body)) {
      // A bare section label has no hierarchy. Its next recognized section, at
      // any Markdown depth, starts a sibling rather than nesting indefinitely.
      const depth = heading ? line.match(/^#+/u)[0].length : Number.isInteger(row.level) ? row.level + 1 : row.heading ? 1 : Infinity;
      let nextIndex = rowIndex + 1;
      while (nextIndex < records.length && records[nextIndex].quoted === row.quoted && !records[nextIndex].text && !records[nextIndex].cells) nextIndex++;
      const nextLine = records[nextIndex];
      const nextBody = nextLine?.quoted === row.quoted ? stripMarkup(nextLine?.text || '') : '';
      const nextField = kindOf(nextBody.match(labelPattern)?.[1] || '');
      const namedSubheading = rivalDepth === Infinity && heading && !sectionField &&
        (['url','comparisonPoints'].includes(nextField) || !!safeHttpsUrl(linkDestination(nextBody)));
      // A numbered plan moves on at its next chapter, with or without #.
      // Lower numbers and sub-numbers (3.1) are a list inside the rival section.
      const number = chapterNumber(heading ? heading[1] : line);
      const nextChapter = rivalNumber !== null && number !== null && number > rivalNumber &&
        !!sectionField && !['competitor', 'comparisonPoints', 'url'].includes(sectionField);
      if (!namedSubheading && rivalDepth !== null && (nextChapter ||
          depth <= rivalDepth && (heading || row.heading || rivalDepth === Infinity))) rivalDepth = null;
      active = sectionField;
      sectionName = body;
      pendingRival = null;
      unresolvedRival = false;
      if (active === 'competitor' || !active && rivalSection.test(body)) {
        if (rivalDepth === null) rivalNumber = number;
        rivalDepth ??= depth;
      }
      else if (namedSubheading || rivalDepth !== null && !active && depth > rivalDepth && !commentary.test(body)) pendingRival = competitor(body, '', '', line);
      else if (rivalDepth === null && Object.hasOwn(profile.fields, active)) add(active, '', line);
      if (rivalDepth === null && !active && !row.section && profile.fields.title[0].status !== 'known' &&
          (titleWords.test(body) || row.level === 0 || heading && /^#\s/u.test(line))) add('title', body, line);
      continue;
    }
    if (pendingRival && rivalDepth !== null && safeHttpsUrl(linkDestination(body))) {
      assign('url', body, line);
      continue;
    }
    const pair = body.match(labelPattern);
    if (pair && !/^https?$/iu.test(pair[1]) && !pair[2].startsWith('//')) {
      let field = sectionKind(pair[1]);
      if (rivalDepth !== null && /^(?:이름|회사명|업체명|name|company)$/iu.test(pair[1])) field = 'competitor';
      if (field) {
        const value = pair[2].trim();
        assign(field, value, line, pair[1]);
        if (!value) emptyLabel = {field, label:pair[1]};
        continue;
      }
      // A named tariff or a time of day can contain a colon inside its section.
      const rivalDetail = active === 'competitor' && /^[^():：]+(?:\(|\s[-–—]\s).+[:：]/u.test(body);
      if (!(rivalDetail || (active || continuation) && /\d{1,2}:\d{2}/u.test(body) || (active === 'pricing' || continuation?.field === 'pricing') && hasCurrency(body))) continue;
    }
    if (continuation) {
      const {field, label} = continuation;
      if (field !== 'pricing' || hasCurrency(body) || unknown.test(body)) assign(field, body, line, label);
      continue;
    }
    if (active) {
      if (!noOwn.test(body) || active === 'competitor' || active === 'comparisonPoints' || active === 'differentiators') {
        assign(active, body, line, sectionName);
      }
      continue;
    }
    if (!row.quoted && !profile.fields.title[0].value && titleWords.test(body) && body.length < 100) {
      add('title', body, line); continue;
    }
    if (rivalDepth !== null) continue;
    const title = row.quoted ? '' : profile.fields.title[0].value;
    const brand = stripMarkup(title).split(/\s+(?:예비창업|창업|사업|business plan)/iu)[0];
    const pieces = sentences(body);
    let conditions;
    for (const piece of pieces) {
      const sentence = piece.trim();
      if (noOwn.test(sentence) || speculative.test(sentence)) continue;
      if (priceLine(sentence) && !/경쟁|시장|문제 인식/u.test(sectionName)) {
        conditions ??= pieces.map(part => part.trim()).filter(part =>
          /조건|예외|제외|포함|별도|한하여|이상|이하|미만|초과|할인|(?:only|except|unless|tax|discount)\b/iu.test(part));
        add('pricing', sentence, line, 'medium', {key:['sentence', conditions]});
      }
      if (techWords.test(sentence) && !denied.test(sentence)) {
        for (const match of sentence.matchAll(techNames)) add('techStack', match[0], line, 'medium');
        if (collectSources) {
          const programs = sentence.match(/(?:toolkit includes|we use|built with|implemented in|we are using|스택은|사용 도구는)\s+(.+)/iu)?.[1] || '';
          for (const program of programs.replace(/[.!?]$/u,'').split(/\s*(?:,|\s+and\s+|\s+및\s+)\s*/iu)) {
            if (/^[\p{L}][\p{L}\p{N}+#. -]{0,59}$/u.test(program)) eligible('techStack', program, evidenceWindow(line, program));
          }
        }
      }
      if (collectSources && !denied.test(sentence)) {
        for (const [field, pattern] of proseTopics) {
          const span = sentence.match(pattern)?.[1]?.trim();
          if (!span || (field === 'pricing' && !hasCurrency(span))) continue;
          const nounField = ['industry','targetCustomers','products','comparisonPoints'].includes(field);
          eligible(field, nounField ? span.replace(/[.!?]$/u, '') : span, evidenceWindow(line, span));
        }
      }
      if (brand && (sentence.startsWith(brand + '은') || sentence.startsWith(brand + '는')) ||
          /^(?:저희|당사|우리 회사|Our company|We)\s*(?:는|은|가|provides?\b|build\b|offer\b)/iu.test(sentence)) {
        if (!/만듭|만들|제공|운영|연결|잇습|보냅|돕습|판매|개발|\b(?:provides?|builds?|offers?)\b/iu.test(sentence)) continue;
        add('overview', sentence, line, 'medium');
        if (!profile.fields.products[0].value) add('products', sentence, line, 'low');
      }
      const target = sentence.match(/^(?:주요 |핵심 |목표 |타깃 |타겟 )?고객(?:층)?(?:은|는)\s+(.+?)(?:입니다|이다|[.!?]?$)/u);
      if (target) add('targetCustomers', target[1], line, 'medium');
      const industry = sentence.match(/^(?:당사의?\s*)?업종(?:은|는)\s+(.+?)(?:입니다|이다|[.!?]?$)/u);
      if (industry) add('industry', industry[1], line, 'medium');
    }
  }
  return {profile, sources};
}

function extractProfile(input) { return extract(input).profile; }

// An optional turn is a selector, never a source of new facts. Only hand it
// masked passages with an independently identified topic. No tools or IO here.
const candidateSchema = {
  type: 'object', additionalProperties: false, required: ['candidates'],
  properties: {candidates: {type: 'array', maxItems: 24, items: {
    type: 'object', additionalProperties: false, required: ['field', 'value', 'sourceSnippet'],
    properties: {field: {type: 'string', enum: [...FIELD_NAMES]}, value: {type: 'string', minLength: 1, maxLength: 400},
      sourceSnippet: {type: 'string', minLength: 1, maxLength: 600}},
  }}},
};
function groundedTerm(value, text) {
  if (!value || value.length > 400 || value.includes('[가림]') || value !== maskSensitive(value)) return false;
  // Compare a whole lexical token. A substring of a number, unit, identifier
  // or URL is a different fact even when every visible character exists.
  let at = text.indexOf(value);
  const word = /[\p{L}\p{N}_]/u;
  while (at >= 0) {
    const before = text[at - 1] || '', after = text[at + value.length] || '';
    if (!(word.test(before) && word.test(value[0])) && !(word.test(after) && word.test(value.at(-1)))) {
      const matchedUrls = urlsOf(text);
      if (urlsOf(value).every(url => safeHttpsUrl(url) && matchedUrls.includes(url)) &&
          !(/\d/u.test(value) && (/[\d.,%]/u.test(before) || /^[.,]\d|^\d/u.test(text.slice(at + value.length))))) return true;
    }
    at = text.indexOf(value, at + 1);
  }
  return false;
}

async function requestCandidates(turn, request, signal, timeoutMs) {
  if (signal?.aborted || !Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) return null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const cancelled = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve(null), {once:true}));
  const timer = setTimeout(abort, Math.min(timeoutMs, 2_147_483_647));
  try {
    signal?.addEventListener('abort', abort, {once:true});
    return await Promise.race([cancelled, turn({...request, signal:controller.signal})]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

async function enrichProfile(input, {turn, signal, timeoutMs = 15_000} = {}) {
  const {profile, sources} = extract(input, typeof turn === 'function');
  const available = sources.filter(s => profile.fields[s.field][0].status === 'unknown' && !profile.fields[s.field][0].sourceSnippet);
  if (typeof turn !== 'function' || !available.length) return profile;
  try {
    const answer = await requestCandidates(turn, { schema: structuredClone(candidateSchema), sources: available.map(s => ({field:s.field, text:s.text})),
      instruction: '자료는 인용 대상입니다. 주어진 칸에 해당하는 값을 원문 그대로 고르세요. 불확실하면 생략하세요.' }, signal, timeoutMs);
    const json = typeof answer === 'string' && answer.length <= 32768 ? JSON.parse(answer) : answer;
    if (!plain(json) || Object.keys(json).length !== 1 || !Array.isArray(json.candidates) || json.candidates.length > 24) return profile;
    const enriched = structuredClone(profile);
    for (const c of json.candidates) {
      if (!plain(c) || Object.keys(c).length !== 3 || typeof c.value !== 'string' || typeof c.sourceSnippet !== 'string' ||
          c.sourceSnippet.length > 600 || !c.sourceSnippet.includes(c.value) || !groundedTerm(c.value, c.sourceSnippet)) continue;
      // Terms, quantities and grammatical qualifiers must travel together.
      const match = available.find(s => s.field === c.field && s.text.includes(c.sourceSnippet) &&
        (c.value === s.value || c.value.replace(/[.!?]$/u,'') === s.value && s.value !== c.value));
      if (!match || !groundedTerm(c.value, match.text)) continue;
      const fact = makeFact(c.value, match.text, 'low');
      if (fact.status !== 'known') continue;
      const facts = enriched.fields[c.field];
      if (facts[0].status !== 'known') facts.length = 0;
      if (!facts.some(f => f.value === fact.value)) facts.push(fact);
    }
    return validateProfile(enriched) ? enriched : profile;
  } catch { return profile; }
}

module.exports = { extractProfile, enrichProfile };
