/**
 * synk.im 공개 쪽의 SEO · GEO · AEO 기본기를 네트워크 없이 검사한다.
 *
 *   node tools/seo/seo-audit.mjs [--public <경로>] [--scope <경로>] [--extra <경로1,경로2>] [--json]
 *
 * 보는 것: 쪽마다 제목 · 설명 · 정규 주소 · h1 하나, JSON-LD 문법과 조직 식별자, FAQ 구조화 데이터와 화면 글의 1:1 일치,
 * 사이트맵의 날짜 · 중복 · 방문 측정 분류, llms.txt의 필수 글과 금지 표현.
 * 런타임 JS가 <h1>을 그리는 SPA 껍데기(DEFAULTS.dynamicH1 파일 또는 DYNAMIC_H1_ROUTES 경로)는 <h1> 0개를 허용하고 2개 이상만 막는다. 제목 · 설명 · 정규 주소 · JSON-LD는 똑같이 엄격하게 본다.
 * 오류 0건이면 종료 0, 1건 이상이면 종료 1, 인자가 틀리면 종료 2.
 * --public만 주고 --scope를 빼면 방문 범위는 <public>/site-visit-scope.json을 쓴다. --extra로 준 파일은 경로를 모르므로 도메인만 본다.
 * 기본 경로는 저장소 뿌리, 직접 준 경로는 실행한 자리를 기준으로 푼다. --extra에서 없는 파일은 건너뛰고 그 사실을 적는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { SaxesParser } from 'saxes';

const { 범위검사 } = createRequire(import.meta.url)('../사이트방문/측정범위.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ORIGIN = 'https://synk.im';
const HTML_NS = 'http://www.w3.org/1999/xhtml';
const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
export const ORG_ID = `${ORIGIN}/#org`;
export const FOUNDER_ID = `${ORIGIN}/#founder`;
const MIN_ORG_SAME_AS = 15;
const MIN_FOUNDER_SAME_AS = 5;
const ORG_ROUTES = new Set(['/', '/en/']);
const FOUNDER_ROUTES = new Set(['/founder/', '/en/founder/']);

export const DEFAULTS = Object.freeze({
  public: 'experiences/synk-home-v2/public',
  scope: 'experiences/synk-home-v2/public/site-visit-scope.json',
  /** 공개 폴더 밖의 독립 화면 [파일, 공개 경로]. 경로를 함께 주어 canonical이 그 경로와 같은지 본다(GA7). */
  extra: Object.freeze([
    Object.freeze(['experiences/boss-diagnosis/index.html', '/diagnosis/']),
    Object.freeze(['experiences/synk-ai-book/dist/ai/book/index.html', '/ai/book/']),
    Object.freeze(['experiences/synk-ai-book/dist/ai/book/en/index.html', '/ai/book/en/']),
    Object.freeze(['experiences/synk-ai-book/dist/ai/book/mn/index.html', '/ai/book/mn/']),
    Object.freeze(['experiences/studio-fit/index.html', '/studio/fit/']),
    Object.freeze(['experiences/study-cost-check/index.html', '/study-abroad/check/']),
    Object.freeze(['experiences/idiom-daily/index.html', '/korean/idioms/']),
    Object.freeze(['experiences/ai-one-task/index.html', '/shift/ai-one-task/']),
    Object.freeze(['experiences/path-app/index.html', '/path/app/']),
    Object.freeze(['experiences/solio-community/public/index.html', '/solio/community/']),
  ]),
  /** 정적 HTML에 <h1>이 없고 실행 중에 그리는 클라이언트 렌더링 쪽. 여기만 allowDynamicH1로 검사한다. */
  dynamicH1: Object.freeze([
    'experiences/studio-fit/index.html',
    'experiences/study-cost-check/index.html',
    'experiences/idiom-daily/index.html',
    'experiences/ai-one-task/index.html',
    'experiences/path-app/index.html',
    'experiences/solio-community/public/index.html',
  ]),
});

/** 런타임이 <h1>을 그리는 공개 경로. 파일 자리와 상관없이(--public 후보 폴더에서도) 경로로 allowDynamicH1을 준다(GA9). */
export const DYNAMIC_H1_ROUTES = new Set(['/studio/fit/', '/study-abroad/check/', '/korean/idioms/', '/shift/ai-one-task/', '/path/app/', '/solio/community/']);
export const EXTRA_FILES = DEFAULTS.extra;

const normalize = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const excerpt = (s, n = 60) => { const t = normalize(s); return t.length > n ? `${t.slice(0, n)}…` : t; };
const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
const isHtml = (node, tag) => node.namespaceURI === HTML_NS && node.tagName === tag;

/** 문서 차례대로 모든 노드를 돈다. <template> 안은 parse5가 따로 두므로 들어가지 않는다. */
function* walk(node) {
  const stack = [node];
  while (stack.length) {
    const n = stack.pop();
    yield n;
    const kids = n.childNodes || [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
  }
}
const rawText = (node) => [...walk(node)].filter((n) => n.nodeName === '#text').map((n) => n.value).join('');

// ── JSON-LD ──────────────────────────────────────────────

function jsonLdFrom(tree) {
  const blocks = [], errors = [];
  let index = 0;
  for (const node of walk(tree)) {
    if (!isHtml(node, 'script') || (attr(node, 'type') || '').trim().toLowerCase() !== 'application/ld+json') continue;
    index += 1;
    try { blocks.push(JSON.parse(rawText(node))); } catch (e) { errors.push(`JSON-LD ${index}번째 블록을 읽을 수 없다: ${e.message}`); }
  }
  return { blocks, errors };
}

/** @returns {{ blocks: any[], errors: string[] }} 읽은 JSON-LD 블록들과 문법 오류 */
export function extractJsonLd(html) {
  return jsonLdFrom(parse(String(html)));
}

/** JSON-LD 안의 모든 객체(@graph와 중첩 객체 포함) */
function* jsonNodes(value) {
  if (Array.isArray(value)) { for (const v of value) yield* jsonNodes(v); return; }
  if (!value || typeof value !== 'object') return;
  yield value;
  for (const v of Object.values(value)) yield* jsonNodes(v);
}
const asList = (v) => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const hasType = (node, type) => asList(node['@type']).includes(type);

// ── 화면 글 ──────────────────────────────────────────────

const SKIP = new Set(['script', 'style', 'template', 'noscript']);
/** 글 사이를 띄우지 않는 태그. <b>29만원</b>부터 → 「29만원부터」. 나머지 태그는 앞뒤를 띄운다. */
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd', 'label', 'mark', 'q', 'ruby', 's', 'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var', 'wbr']);

const HIDDEN_CLASS = new Set(['sr-only', 'visually-hidden']);
const STYLE_PROPS = new Set(['display', 'visibility', 'opacity', 'font-size']);

/**
 * 인라인 style의 선언을 차례로 읽어 속성마다 이기는 값을 준다(GA4 · GA9).
 * CSS 주석을 먼저 걷고, 같은 속성은 나중 선언이 이기되 !important 선언은 그 뒤의 보통 선언에 지지 않는다.
 */
export function parseInlineStyle(style) {
  const out = new Map();
  for (const decl of String(style ?? '').replace(/\/\*[\s\S]*?\*\//g, '').split(';')) {
    const colon = decl.indexOf(':');
    if (colon < 0) continue;
    const prop = decl.slice(0, colon).trim().toLowerCase();
    if (!STYLE_PROPS.has(prop)) continue;
    let value = decl.slice(colon + 1).trim().toLowerCase();
    const important = /!\s*important\s*$/.test(value);
    if (important) value = value.replace(/!\s*important\s*$/, '').trim();
    if (!value) continue;
    if (out.get(prop)?.important && !important) continue;
    out.set(prop, { value, important });
  }
  return new Map([...out].map(([k, v]) => [k, v.value]));
}

/** 인라인 style이 글을 눈에 안 보이게 하는가 — 마지막에 이긴 값만 본다 */
function styleHides(style) {
  const m = parseInlineStyle(style);
  if (m.get('display') === 'none') return true;
  if (['hidden', 'collapse'].includes(m.get('visibility'))) return true;
  const opacity = m.get('opacity');
  if (opacity !== undefined && /^[+-]?(?:\d+\.?\d*|\.\d+)%?$/.test(opacity) && parseFloat(opacity) === 0) return true;
  return /^[+-]?0*\.?0*(?:px|rem|em)?$/.test(m.get('font-size') ?? 'x') && /\d/.test(m.get('font-size'));
}

/**
 * 읽는 사람의 눈에 보이지 않는 노드(hidden 속성 · 인라인 스타일 · 숨김 클래스). 접힌 <details>는 펼치면 보이므로 숨김이 아니다(GA5).
 * aria-hidden="true"는 화면에는 그대로 보이므로 숨김이 아니다(GA3).
 */
function isHidden(n) {
  if (attr(n, 'hidden') !== undefined) return true;
  if (styleHides(attr(n, 'style') || '')) return true;
  return (attr(n, 'class') || '').split(/\s+/).some((c) => HIDDEN_CLASS.has(c));
}
const skipNode = (n) => !n.tagName || SKIP.has(n.tagName) || isHidden(n);
const bodyOf = (tree) => tree.childNodes.find((n) => n.tagName === 'html')?.childNodes.find((n) => n.tagName === 'body');

/** 노드들의 보이는 글. 숨긴 노드는 서브트리째 건너뛴다. */
function visibleTextOf(nodes) {
  let out = '';
  const stack = [...nodes].reverse();
  while (stack.length) {
    const n = stack.pop();
    if (typeof n === 'string') { out += n; continue; }
    if (n.nodeName === '#text') { out += n.value; continue; }
    if (skipNode(n)) continue;
    const gap = INLINE.has(n.tagName) ? '' : ' ';
    stack.push(gap);
    for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push(n.childNodes[i]);
    stack.push(gap);
  }
  return normalize(out);
}

function visibleTextFrom(tree) {
  const body = bodyOf(tree);
  return body ? visibleTextOf([body]) : '';
}

const classes = (n) => (attr(n, 'class') || '').split(/\s+/);

/**
 * 보이는 <details>마다 { q: <summary> 글, a: 나머지 글 } — FAQ 질문과 답이 같은 묶음에 있는지 보려고(GA6).
 * id="faq" 구역 안이나 class에 faq-item이 있는 <details>를 먼저 고르고, 그런 것이 없을 때만 모든 <details>를 준다(GA2).
 */
function detailsPairsFrom(tree) {
  const body = bodyOf(tree);
  if (!body) return [];
  const all = [], faqOnly = [];
  const stack = [[body, false]];
  while (stack.length) {
    const [n, inFaq] = stack.pop();
    if (n.nodeName === '#text' || skipNode(n)) continue;
    const here = inFaq || attr(n, 'id') === 'faq';
    if (isHtml(n, 'details')) {
      const summary = n.childNodes.find((c) => isHtml(c, 'summary'));
      const pair = { q: summary ? visibleTextOf([summary]) : '', a: visibleTextOf(n.childNodes.filter((c) => c !== summary)) };
      all.push(pair);
      if (here || classes(n).includes('faq-item')) faqOnly.push(pair);
    }
    for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push([n.childNodes[i], here]);
  }
  return faqOnly.length ? faqOnly : all;
}

/** 질문으로 쓰이는 요소와 그 순위. 질문 뒤 답 구역은 순위가 같거나 높은(숫자가 작거나 같은) 다음 요소 앞에서 끝난다. */
const QUESTION_RANK = new Map([['h1', 1], ['h2', 2], ['h3', 3], ['h4', 4], ['dt', 5], ['strong', 6], ['button', 6]]);
const QUESTION_TAGS = new Set(['h2', 'h3', 'h4', 'dt', 'strong', 'button']);

/**
 * <details>가 아닌 FAQ의 질문 · 답 쌍(GA2). 질문 요소(h2 · h3 · h4 · dt · strong · button)의 보이는 글을 q로,
 * 그 요소 뒤부터 같은 순위 이상의 다음 요소(h1~h4 포함) 앞까지의 보이는 글을 a로 준다.
 */
function headingPairsFrom(tree) {
  const body = bodyOf(tree);
  if (!body) return [];
  const items = [];
  const stack = [body];
  while (stack.length) {
    const n = stack.pop();
    if (typeof n === 'string' || n.close) { items.push(n); continue; }
    if (n.nodeName === '#text') { items.push(n.value); continue; }
    if (skipNode(n)) continue;
    const gap = INLINE.has(n.tagName) ? '' : ' ';
    const rank = isHtml(n, n.tagName) ? QUESTION_RANK.get(n.tagName) : undefined;
    const close = rank ? { close: true } : null;
    if (close) stack.push(close);
    stack.push(gap);
    for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push(n.childNodes[i]);
    stack.push(gap);
    if (rank) stack.push({ open: true, tag: n.tagName, rank, close });
  }
  const pairs = [];
  items.forEach((it, i) => {
    if (!it?.open || !QUESTION_TAGS.has(it.tag)) return;
    const j = items.indexOf(it.close, i);
    let k = j + 1;
    while (k < items.length && !(items[k]?.open && items[k].rank <= it.rank)) k++;
    const text = (from, to) => normalize(items.slice(from, to).filter((x) => typeof x === 'string').join(''));
    pairs.push({ q: text(i + 1, j), a: text(j + 1, k) });
  });
  return pairs;
}

/** 보이는 <details>의 질문 · 답 쌍 */
export function extractDetailsPairs(html) {
  return detailsPairsFrom(parse(String(html)));
}

/** 보이는 질문 요소(h2 · h3 · h4 · dt · strong · button)와 그 뒤 구역의 질문 · 답 쌍 */
export function extractHeadingPairs(html) {
  return headingPairsFrom(parse(String(html)));
}

/** <body>에서 읽는 사람에게 보이는 글. 접힌 <details>는 펼치면 보이므로 포함한다. */
export function extractVisibleText(html) {
  return visibleTextFrom(parse(String(html)));
}

// ── HTML 한 쪽 ───────────────────────────────────────────

function checkSameAs(node, min, label, fail) {
  if (!Array.isArray(node.sameAs)) { fail('sameAs', `${label}에 sameAs 배열이 없다`); return; }
  const valid = new Set();
  for (const u of node.sameAs) {
    let ok = false;
    try { ok = typeof u === 'string' && u.startsWith('https://') && Boolean(new URL(u).hostname); } catch { /* 아래에서 오류로 적는다 */ }
    if (ok) valid.add(u); else fail('sameAs', `${label}의 sameAs에 https:// 주소가 아닌 값이 있다: ${excerpt(JSON.stringify(u))}`);
  }
  if (valid.size < min) fail('sameAs', `${label}의 sameAs는 서로 다른 주소 ${min}개 이상이어야 한다(지금 ${valid.size}개)`);
}

/** 질문 글 견주기 — 공백을 고르고 말미의 구두점 · 공백만 떼어 정확히 같아야 한다(GA10) */
const questionKey = (s) => normalize(s).replace(/[\s?？!！.。…:：]+$/u, '');

/**
 * FAQ 구조화 데이터와 화면의 1:1 일치.
 *  - FAQ용 <details>의 <summary> 중 하나라도 JSON-LD 질문과 같으면, 모든 질문이 각자 다른 <details> 하나에 답과 함께 짝지어 있어야 한다(GA6 · GA10).
 *    <details> 하나는 질문 하나에만 쓴다(used).
 *  - 그렇지 않으면(<details>가 없거나 약관 접기 따위 무관한 것뿐이면) 질문 요소와 그 뒤 구역으로 짝을 보고(GA2),
 *    질문 요소를 찾지 못한 질문만 전체 글 포함 검사로 본다.
 */
function checkFaq(faq, visible, details, headings, fail) {
  const questions = asList(faq.mainEntity);
  if (!questions.length) { fail('faq', 'FAQPage에 mainEntity 질문이 없다'); return; }
  const str = (v) => (typeof v === 'string' ? normalize(v) : '');
  const items = questions.map((q) => {
    const answers = asList(q?.acceptedAnswer).map((a) => str(a?.text));
    return { name: str(q?.name), answers: answers.length ? answers : [''] };
  });
  const useDetails = items.some(({ name }) => name && details.some((p) => questionKey(p.q) === questionKey(name)));
  const used = new Set();
  items.forEach(({ name, answers }, i) => {
    if (!name) fail('faq', `FAQ ${i + 1}번째 질문이 비었다`);
    for (const a of answers) if (!a) fail('faq', `FAQ ${i + 1}번째 답이 비었다`);
    if (!name) return;
    const real = answers.filter(Boolean);
    const pool = useDetails ? details : headings;
    const where = useDetails ? '<details>' : '질문 요소';
    const same = pool.filter((p) => questionKey(p.q) === questionKey(name));
    if (!same.length) {
      if (useDetails) { fail('faq', `FAQ ${i + 1}번째 질문이 화면 <details>의 <summary>에 그대로 없다: “${excerpt(name)}”`); return; }
      if (!visible.includes(name)) fail('faq', `FAQ ${i + 1}번째 질문이 화면 글에 그대로 없다: “${excerpt(name)}”`);
      for (const a of real) if (!visible.includes(a)) fail('faq', `FAQ ${i + 1}번째 답이 화면 글에 그대로 없다: “${excerpt(a)}”`);
      return;
    }
    const free = same.filter((p) => !used.has(p));
    if (!free.length) { fail('faq', `FAQ ${i + 1}번째 질문의 ${where}가 이미 다른 질문과 짝지어 있다: “${excerpt(name)}”`); return; }
    const holder = free.find((p) => real.every((a) => p.a.includes(a))) || free[0];
    used.add(holder);
    for (const a of real) {
      if (holder.a.includes(a)) continue;
      fail('faq', pool.some((p) => p !== holder && p.a.includes(a))
        ? `FAQ ${i + 1}번째 답이 질문과 다른 ${where}에 엇갈려 있다: “${excerpt(a)}”`
        : `FAQ ${i + 1}번째 답이 질문의 ${where} 뒤에 그대로 없다: “${excerpt(a)}”`);
    }
  });
}

/**
 * @param {{ file?: string, route?: string|null, html: string, requireSameAsOrg?: boolean, requireFounderPerson?: boolean, allowDynamicH1?: boolean }} page
 *   route를 주면 정규 주소가 그 경로와 같은지도 본다. allowDynamicH1이면 <h1> 0개(런타임에 그림)를 허용하고 2개 이상만 막는다.
 * @returns {{ file: string|null, route: string|null, rule: string, message: string }[]}
 */
export function auditHtmlPage({ file = null, route = null, html, requireSameAsOrg = false, requireFounderPerson = false, allowDynamicH1 = false }) {
  const errors = [];
  const fail = (rule, message) => errors.push({ file, route, rule, message });
  const tree = parse(String(html));
  const found = { title: [], description: [], canonical: [], h1: [] };
  let noindex = false;
  for (const n of walk(tree)) {
    if (isHtml(n, 'title')) found.title.push(rawText(n));
    else if (isHtml(n, 'h1')) found.h1.push(n);
    else if (isHtml(n, 'meta') && (attr(n, 'name') || '').trim().toLowerCase() === 'description') found.description.push(attr(n, 'content'));
    else if (isHtml(n, 'meta') && (attr(n, 'name') || '').trim().toLowerCase() === 'robots' && /(^|[\s,])(noindex|none)([\s,]|$)/i.test(attr(n, 'content') || '')) noindex = true;
    else if (isHtml(n, 'link') && (attr(n, 'rel') || '').toLowerCase().split(/\s+/).includes('canonical')) found.canonical.push(attr(n, 'href'));
  }

  // robots noindex 쪽(옛 주소의 넘김 쪽, 앱 화면, 결제 화면)은 검색 결과에 나오지 않으므로 설명과 <h1>을 요구하지 않는다.
  // 정규 주소는 없어도 되고, 있으면 넘겨 갈 곳을 가리킬 수 있어 도메인만 본다. 제목과 JSON-LD는 그대로 본다.
  const needed = noindex ? [['title', '<title>']] : [['title', '<title>'], ['description', 'meta description'], ['canonical', 'canonical 링크']];
  for (const [key, label] of needed) {
    if (found[key].length !== 1) fail(key, `${label}은 정확히 1개여야 한다(지금 ${found[key].length}개)`);
    else if (!normalize(found[key][0])) fail(key, `${label}이 비었다`);
  }
  if (noindex && found.canonical.length > 1) fail('canonical', `canonical 링크는 많아야 1개여야 한다(지금 ${found.canonical.length}개)`);
  if (!noindex && (allowDynamicH1 ? found.h1.length > 1 : found.h1.length !== 1)) {
    fail('h1', allowDynamicH1 ? `<h1>은 많아야 1개여야 한다(지금 ${found.h1.length}개)` : `<h1>은 정확히 1개여야 한다(지금 ${found.h1.length}개)`);
  }
  if (found.canonical.length === 1 && normalize(found.canonical[0])) {
    const href = found.canonical[0].trim();
    let url = null;
    try { url = new URL(href); } catch { /* 상대 주소도 아래에서 막는다 */ }
    if (url?.origin !== ORIGIN) fail('canonical', `canonical은 ${ORIGIN} 절대 주소여야 한다: ${href}`);
    else if (route && !noindex && url.href !== ORIGIN + route) fail('canonical', `canonical이 쪽 주소와 다르다: ${href} (맞는 값 ${ORIGIN}${route})`);
  }

  const { blocks, errors: syntax } = jsonLdFrom(tree);
  for (const message of syntax) fail('json-ld', message);
  const nodes = [...jsonNodes(blocks)];
  const orgs = nodes.filter((n) => hasType(n, 'Organization'));
  for (const org of orgs) {
    if (org['@id'] !== ORG_ID) fail('organization', `Organization의 @id는 ${ORG_ID}이어야 한다(지금 ${org['@id'] ?? '없음'})`);
  }
  // 종류 없이 @id로만 가리킨 참조도 같은 식별자를 써야 한 조직으로 이어진다.
  for (const n of nodes) {
    if (!n['@type'] && /^https?:\/\/(?:www\.)?synk\.im\/.*#org(?:anization)?$/i.test(n['@id'] ?? '') && n['@id'] !== ORG_ID) {
      fail('organization', `조직 참조 @id는 ${ORG_ID}이어야 한다(지금 ${n['@id']})`);
    }
  }
  if (requireSameAsOrg) {
    const org = orgs.find((n) => n['@id'] === ORG_ID && n.sameAs !== undefined) || orgs.find((n) => n['@id'] === ORG_ID);
    if (org) checkSameAs(org, MIN_ORG_SAME_AS, 'Organization', fail);
    else fail('organization', `@id가 ${ORG_ID}인 Organization이 없다`);
    if (!nodes.some((n) => hasType(n, 'WebSite'))) fail('website', 'WebSite 구조화 데이터가 없다');
  }
  if (requireFounderPerson) {
    const people = nodes.filter((n) => hasType(n, 'Person') && n['@id'] === FOUNDER_ID);
    const founder = people.find((n) => n.sameAs !== undefined) || people[0];
    if (founder) checkSameAs(founder, MIN_FOUNDER_SAME_AS, '창업자 Person', fail);
    else fail('founder', `@id가 ${FOUNDER_ID}인 Person이 없다`);
  }
  const faqs = nodes.filter((n) => hasType(n, 'FAQPage'));
  if (faqs.length) {
    const visible = visibleTextFrom(tree);
    const details = detailsPairsFrom(tree);
    const headings = headingPairsFrom(tree);
    for (const faq of faqs) checkFaq(faq, visible, details, headings, fail);
  }
  return errors;
}

// ── 사이트맵과 방문 측정 범위 ────────────────────────────

/** 사이트맵의 <url>마다 loc와 lastmod를 모두 모은다(이름공간이 다른 확장 태그는 세지 않는다). */
function sitemapEntries(xmlText) {
  const entries = [], stack = [];
  let entry = null, text = null;
  const xml = new SaxesParser({ xmlns: true });
  xml.on('error', (e) => { throw e; });
  xml.on('doctype', () => { throw new Error('사이트맵에는 DTD를 쓸 수 없다'); });
  xml.on('opentag', (tag) => {
    const local = tag.uri === SITEMAP_NS ? tag.local : null;
    stack.push(local);
    if (stack.length === 1 && local !== 'urlset') throw new Error('표준 urlset이 아니다');
    if (stack.length === 2 && local === 'url') entries.push(entry = { loc: [], lastmod: [] });
    if (stack.length === 3 && stack[1] === 'url' && (local === 'loc' || local === 'lastmod')) text = '';
  });
  const append = (t) => { if (text !== null) text += t; };
  xml.on('text', append);
  xml.on('cdata', append);
  xml.on('closetag', () => {
    const local = stack.pop();
    if (stack.length === 2 && text !== null) { entry[local].push(text.trim()); text = null; }
  });
  xml.write(String(xmlText ?? '')).close();
  return entries;
}

function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === s;
}

/** @param {{ sitemapXml: string, scopeJson: string|object }} input */
export function auditSitemapAndScope({ sitemapXml, scopeJson }) {
  const errors = [];
  const fail = (rule, message) => errors.push({ file: rule === 'scope' ? 'site-visit-scope.json' : 'sitemap.xml', route: null, rule, message });
  let classified = null, entries = [];
  try {
    const scope = 범위검사(typeof scopeJson === 'string' ? JSON.parse(scopeJson) : scopeJson);
    classified = new Set([...scope.measured, ...scope.excluded]);
  } catch (e) { fail('scope', `방문 측정 범위를 읽을 수 없다: ${e.message}`); }
  try {
    entries = sitemapEntries(sitemapXml);
    if (!entries.length) fail('sitemap', '사이트맵에 주소가 없다');
  } catch (e) { fail('sitemap', `사이트맵을 읽을 수 없다: ${e.message}`); }

  const seen = new Set();
  entries.forEach((entry, i) => {
    const loc = entry.loc[0];
    const name = loc || `${i + 1}번째 url`;
    if (entry.loc.length !== 1 || !loc) fail('sitemap', `${name}: loc는 정확히 1개여야 한다`);
    if (entry.lastmod.length !== 1 || !isDate(entry.lastmod[0])) fail('lastmod', `${name}: lastmod가 YYYY-MM-DD 날짜 1개여야 한다(지금 ${entry.lastmod.join(', ') || '없음'})`);
    if (!loc) return;
    let url = null;
    try { url = new URL(loc); } catch { /* 아래에서 오류로 적는다 */ }
    if (url?.origin !== ORIGIN || url.search || url.hash || url.username || url.password) { fail('sitemap', `${name}: ${ORIGIN}의 표준 쪽 주소가 아니다`); return; }
    if (seen.has(url.href)) fail('sitemap', `${name}: loc가 중복이다`);
    seen.add(url.href);
    if (classified && !classified.has(url.pathname)) fail('scope', `${url.pathname}: 사이트맵에 있지만 measured와 excluded 어디에도 없다`);
  });
  return errors;
}

// ── llms.txt ─────────────────────────────────────────────

export const LLMS_REQUIRED = Object.freeze(['SYNK 엔터테인먼트', 'SYNK SHIFT', '솔리오', `${ORIGIN}/guides/`, `${ORIGIN}/diagnosis/`, `${ORIGIN}/ai/book/`]);

/** tools/공개.js의 같은 이름 정규식 사본. 그 파일이 내보내지 않아 옮겨 두고, tests/seo-audit.test.mjs가 원문과 같은지 본다. */
export const 금지식 = Object.freeze({
  AI이름: /\b(?:claude(?:\.ai)?|anthropic|chatgpt|openai|codex|gpt-?[0-9][\w.]*|gpt[- ]?image|gpt|monogpt|gemini|copilot|midjourney|higgsfield|suno|udio|nano[ -]?banana|elevenlabs|seedance|kling|typecast|demucs|cosy ?voice|mmaudio|seedvr2?|hyperframes|comfy ?ui|qwen|hailuo|veo[- ]?[0-9]|sora[- ]?[0-9]|flux[ .-]?[0-9]|fable|argon|(?:opus|sonnet|haiku)[- ]?[0-9])\b/i,
  AI한글이름: /지피티|제미나이|타입캐스트|힉스필드|나노 ?바나나|미드저니|일레븐 ?랩스|앤[트스]로픽|오픈 ?(?:AI|에이아이)|코파일럿|(?<![가-힣])(?:클로드|클링|수노|코덱스|제미니|[씨시]댄스|페이블|아르곤|아스트라)/i,
  AI표현: /AI ?생성|AI로 만든|AI가 만든|AI-generated|generated (?:by|with) AI|made (?:by|with) AI/i,
});

export function auditLlmsTxt(text) {
  const errors = [];
  const fail = (rule, message) => errors.push({ file: 'llms.txt', route: null, rule, message });
  const body = String(text ?? '');
  for (const s of LLMS_REQUIRED) if (!body.includes(s)) fail('llms-required', `필수 글이 없다: ${s}`);
  body.split(/\r?\n/).forEach((line, i) => {
    const chars = [...new Set(line.match(/[·—–]/g) || [])];
    if (chars.length) fail('llms-char', `${i + 1}줄에 금지 문자 ${chars.join(' ')}: “${excerpt(line)}”`);
    for (const [name, re] of Object.entries(금지식)) {
      const m = re.exec(line);
      if (m) fail('llms-ai', `${i + 1}줄에 금지 표현(${name}) “${m[0]}”`);
    }
  });
  return errors;
}

// ── 전체 실행 ────────────────────────────────────────────

const slash = (p) => p.split(path.sep).join('/');
const display = (p) => { const r = path.relative(ROOT, p); return slash(r.startsWith('..') || path.isAbsolute(r) ? p : r); };

function htmlFiles(dir) {
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.html?$/i.test(e.name))
    .map((e) => path.join(e.parentPath, e.name)).sort();
}

/** @returns {{ ok: boolean, pages: number, skipped: string[], errors: object[] }} 경로는 모두 절대 경로로 준다 */
/**
 * extraFiles는 경로 문자열이나 [경로, 공개 경로] 쌍. 공개 경로를 주면 canonical을 그 경로와 견주고 DYNAMIC_H1_ROUTES도 경로로 본다.
 * scopeFile을 주지 않으면 publicDir/site-visit-scope.json을 쓴다.
 */
export function runAudit({ publicDir, scopeFile = path.join(publicDir, 'site-visit-scope.json'), extraFiles = [], dynamicH1Files = [] }) {
  const errors = [], skipped = [];
  const dynamicH1 = new Set(dynamicH1Files.map((f) => path.resolve(f)));
  let pages = 0;
  const read = (file) => {
    try { return fs.readFileSync(file, 'utf8'); } catch (e) {
      errors.push({ file: display(file), route: null, rule: 'file', message: `파일을 읽을 수 없다(${e.code || e.message})` });
      return null;
    }
  };
  const page = (file, route) => {
    const html = read(file);
    if (html === null) return;
    pages += 1;
    errors.push(...auditHtmlPage({
      file: display(file), route, html,
      requireSameAsOrg: ORG_ROUTES.has(route), requireFounderPerson: FOUNDER_ROUTES.has(route), allowDynamicH1: dynamicH1.has(path.resolve(file)) || Boolean(route && DYNAMIC_H1_ROUTES.has(route)),
    }));
  };

  let files = [];
  try { files = htmlFiles(publicDir); } catch { /* 아래에서 0쪽 오류로 적는다 */ }
  if (!files.length) errors.push({ file: display(publicDir), route: null, rule: 'file', message: '공개 폴더에 HTML이 없다' });
  for (const file of files) page(file, `/${slash(path.relative(publicDir, file)).replace(/(^|\/)index\.html$/, '$1')}`);
  for (const item of extraFiles) {
    const [file, route = null] = Array.isArray(item) ? item : [item, null];
    if (fs.existsSync(file)) page(file, route);
    else skipped.push(display(file));
  }

  const sitemapXml = read(path.join(publicDir, 'sitemap.xml'));
  const scopeJson = read(scopeFile);
  if (sitemapXml !== null && scopeJson !== null) errors.push(...auditSitemapAndScope({ sitemapXml, scopeJson }));
  const llms = read(path.join(publicDir, 'llms.txt'));
  if (llms !== null) errors.push(...auditLlmsTxt(llms));
  return { ok: errors.length === 0, pages, skipped, errors };
}

export function parseArgs(argv) {
  const root = (p) => path.join(ROOT, p);
  const options = { publicDir: root(DEFAULTS.public), scopeFile: root(DEFAULTS.scope), extraFiles: DEFAULTS.extra.map(([f, r]) => [root(f), r]), dynamicH1Files: DEFAULTS.dynamicH1.map(root), json: false };
  let publicGiven = false, scopeGiven = false;
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i];
    if (name === '--json') { options.json = true; continue; }
    if (!['--public', '--scope', '--extra'].includes(name)) throw new Error(`모르는 인자: ${name}`);
    const value = argv[++i];
    if (value === undefined || value.startsWith('--')) throw new Error(`${name} 뒤에 경로가 필요하다`);
    if (name === '--extra') options.extraFiles = value.split(',').map((s) => s.trim()).filter(Boolean).map((s) => path.resolve(s));
    else if (name === '--public') { options.publicDir = path.resolve(value); publicGiven = true; }
    else { options.scopeFile = path.resolve(value); scopeGiven = true; }
  }
  // --public만 주면 방문 범위도 그 후보 폴더의 것을 본다(GA8)
  if (publicGiven && !scopeGiven) options.scopeFile = path.join(options.publicDir, 'site-visit-scope.json');
  return options;
}

function main(argv) {
  let options;
  try { options = parseArgs(argv); } catch (e) {
    console.error(`${e.message}\n사용: node tools/seo/seo-audit.mjs [--public <경로>] [--scope <경로>] [--extra <경로1,경로2>] [--json]`);
    return 2;
  }
  const result = runAudit(options);
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const s of result.skipped) console.log(`건너뜀(파일 없음): ${s}`);
    for (const e of result.errors) console.log(`✗ ${e.file} [${e.rule}] ${e.message}`);
    console.log(result.ok ? `통과: HTML ${result.pages}쪽, 오류 0건` : `오류 ${result.errors.length}건 (HTML ${result.pages}쪽)`);
  }
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
