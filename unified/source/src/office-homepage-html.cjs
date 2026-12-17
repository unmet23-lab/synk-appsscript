'use strict';
/*
 * 홈페이지 제작(유료 4)의 HTML 다루기(12-04).
 * - sanitizeHomepageHtml: AI가 쓴 HTML을 조각으로 나눈 뒤 허용한 꼬리표 · 속성 · CSS만으로 처음부터 다시 조립한다.
 *   위험한 글을 골라 지우지 않는다. 허용 목록에 없는 것은 새 문서에 쓰이지 않는다. 같은 글을 두 번 넣어도 결과가 같다.
 * - extractDesignSignals: 참고 사이트의 HTML에서 제목 · 섹션 · 버튼 글 · 색 · 글꼴 · 바탕의 밝기를 뽑는다.
 * 두 함수 모두 남이 쓴 글을 받으므로 글을 앞에서 뒤로 한 번만 훑는다.
 */
const {clean} = require('./office-feature-files.cjs');

const MAX_BYTES = 80 * 1024;
const MAX_INPUT = 200 * 1024;
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none';";
const set = s => new Set(s.split(' '));
const RAW = set('script style textarea title xmp iframe noembed noframes noscript plaintext');
const VOID = set('area base br col embed hr img input link meta param source track wbr frame');
/* 속까지 버리는 꼬리표 */
const DROP = set('script iframe object embed applet noscript noembed noframes xmp plaintext template math foreignobject audio video frameset portal fencedframe');
const SVG = set('svg g path circle ellipse rect line polyline polygon defs lineargradient radialgradient stop clippath');
const TAGS = new Set([...SVG, ...set('a abbr address article aside b blockquote br button caption cite code col colgroup dd details dfn div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hgroup hr i img input kbd label li main mark meter nav ol optgroup option p pre progress q s section select small span strong sub summary sup table tbody td textarea tfoot th thead time tr u ul wbr')]);
const TEXT_ATTR = set('class title alt placeholder role lang dir datetime scope autocomplete inputmode');
const NUMBER_ATTR = set('width height colspan rowspan span start value min max low high optimum tabindex');
const FLAG_ATTR = set('checked disabled open hidden readonly selected reversed required multiple novalidate autofocus');
const SVG_ATTR = set('viewbox preserveaspectratio fill fill-rule fill-opacity clip-rule clip-path clippathunits stroke stroke-width stroke-linecap stroke-linejoin stroke-dasharray stroke-dashoffset stroke-opacity stroke-miterlimit d cx cy r rx ry x y x1 y1 x2 y2 fx fy points transform offset stop-color stop-opacity opacity gradientunits gradienttransform vector-effect width height');
const INPUT_TYPES = set('text email tel search number checkbox radio range date');
const DATA_IMAGE = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i;
/* 디자인실 시안(2026-12-08 설계 2.2 A4 · CA6 · GA10 · GA11): 생성기 · 삽입기 · 무해화기가 같은 세 가지 MIME만 쓴다 */
/* GA13: image/jpg 같은 비표준 이름은 받지 않는다(png · jpeg · webp 세 가지만) */
const DESIGN_DATA_IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i;
const DESIGN_HTML_LIMITS = Object.freeze({maxInputBytes: 3 * 1024 * 1024, maxMarkupBytes: 120 * 1024, maxImageDataChars: 2_400_000, maxSingleImageDataChars: 700_000});
/* 한 번의 무해화 동안만 바뀌는 그림 규칙. 무해화는 동기 함수라 호출 사이에 섞이지 않는다 */
let imageRule = {pattern: DATA_IMAGE, single: Infinity};
const imageOK = v => v.length <= imageRule.single && imageRule.pattern.test(v);
const NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_:.-]{0,79}$/u;

const lower = s => s.replace(/[A-Z]+/g, m => m.toLowerCase()); // 글자 수가 바뀌지 않게 영문만 내린다
const space = c => c === ' ' || c === '\n' || c === '\t' || c === '\r' || c === '\f';

/* HTML을 조각으로: {type: 'text' | 'open' | 'close', name, attrs: Map, self, text}. 닫지 않은 꼬리표와 주석 뒤는 버린다 */
function* tokens(html) {
  const low = lower(html), n = html.length;
  let i = 0, svg = 0;
  while (i < n) {
    const at = html.indexOf('<', i);
    if (at < 0) { yield {type: 'text', text: html.slice(i)}; return; }
    if (at > i) yield {type: 'text', text: html.slice(i, at)};
    if (low.startsWith('<!--', at)) {
      const end = low.indexOf('-->', at + 4);
      if (end < 0) return;
      i = end + 3; continue;
    }
    const close = low[at + 1] === '/', head = at + (close ? 2 : 1);
    if (!/[a-z]/.test(low[head] || '')) {
      if (low[at + 1] === '!' || low[at + 1] === '?' || close) {
        const end = low.indexOf('>', at);
        if (end < 0) return;
        i = end + 1; continue;
      }
      yield {type: 'text', text: '<'}; i = at + 1; continue;
    }
    let j = head;
    while (j < n && !space(low[j]) && low[j] !== '/' && low[j] !== '>') j++;
    const name = low.slice(head, j), attrs = new Map();
    let self = false;
    for (;;) {
      while (j < n && (space(low[j]) || low[j] === '/')) { self = low[j] === '/'; j++; }
      if (j >= n) return;
      if (low[j] === '>') { j++; break; }
      self = false;
      const a = j++;
      while (j < n && !space(low[j]) && low[j] !== '/' && low[j] !== '>' && low[j] !== '=') j++;
      const key = low.slice(a, j);
      while (j < n && space(low[j])) j++;
      let value = '';
      if (low[j] === '=') {
        j++;
        while (j < n && space(low[j])) j++;
        const q = low[j];
        if (q === '"' || q === "'") {
          const end = html.indexOf(q, j + 1);
          if (end < 0) return;
          value = html.slice(j + 1, end); j = end + 1;
        } else {
          const v = j;
          while (j < n && !space(low[j]) && low[j] !== '>') j++;
          value = html.slice(v, j);
        }
      }
      if (!attrs.has(key) && attrs.size < 60) attrs.set(key, value);
    }
    i = j;
    if (name === 'svg') svg = close ? Math.max(0, svg - 1) : svg + (self ? 0 : 1);
    if (close) { yield {type: 'close', name}; continue; }
    // 그림 안의 <title/>처럼 스스로 닫은 것은 속이 비어 있다. 닫는 꼬리표를 찾지 않는다
    if (self && svg && RAW.has(name)) { yield {type: 'raw', name, attrs, text: ''}; continue; }
    if (!RAW.has(name)) { yield {type: 'open', name, attrs, self}; continue; }
    // 속이 글뿐인 꼬리표: 같은 이름으로 닫는 곳까지가 속이다
    let end = low.indexOf('</' + name, i);
    while (end >= 0 && !(space(low[end + 2 + name.length] || '') || '/>'.includes(low[end + 2 + name.length] || ' '))) end = low.indexOf('</' + name, end + 2);
    const stop = end < 0 ? n : end, gt = end < 0 ? n : low.indexOf('>', end);
    yield {type: 'raw', name, attrs, text: html.slice(i, stop)};
    i = gt < 0 ? n : gt + 1;
  }
}

// ───────────── 글자 표기 ─────────────

const ENTITY = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', colon: ':', tab: '\t', newline: '\n', lpar: '(', rpar: ')', sol: '/', bsol: '\\', num: '#', commat: '@', semi: ';', comma: ',', period: '.'};
/* 쌍반점 없이도 글자가 되는 이름(HTML5). 속성값에서는 바로 뒤가 「=」나 영문 · 숫자면 글자로 바꾸지 않는다 */
const LEGACY = /^(amp|AMP|lt|LT|gt|GT|quot|QUOT|nbsp)/;
const decode = (text, attr = false) => text.replace(/&(?:#x([0-9a-f]{1,8});?|#(\d{1,8});?|([a-z][a-z0-9]{1,31})(;?))/gi, (whole, hex, dec, name, semi, at) => {
  if (name) {
    if (semi && Object.hasOwn(ENTITY, name.toLowerCase())) return ENTITY[name.toLowerCase()];
    const old = LEGACY.exec(name)?.[1];
    if (!old || (attr && (name.length > old.length || (!semi && text[at + whole.length] === '=')))) return whole;
    return ENTITY[old.toLowerCase()] + whole.slice(old.length + 1);
  }
  const code = hex ? parseInt(hex, 16) : +dec;
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
});
const escapeText = s => s.replace(/\u0000/g, '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeSoft = s => escapeText(s).replace(/"/g, '&quot;');
const escapeHard = s => escapeSoft(s.replace(/&/g, '&amp;'));

// ───────────── CSS ─────────────

const URL_CALL = /url\s*\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)?/gi;
const URL_OK = v => /^#[\w-]{1,80}$/.test(v) || imageOK(v);
const CSS_BAD = /@(?:import|charset|namespace|-moz-document)|expression\s*\(|(?:java|vb)script\s*:|-moz-binding|(?<![\w-])behavior\s*:|image-set\s*\(|(?<![\w-])(?:src|image|cross-fade|element)\s*\(|<\s*[/!]|-->|\\/i;
/* CSS 주석을 빈칸으로. 따옴표 글 안의 「/*」는 글이다. 따옴표는 줄이 바뀌면 끝나고, 닫지 않은 주석 뒤는 버린다 */
function stripComments(css) {
  const out = [];
  let from = 0, quote = '';
  const step = /\\[\s\S]?|["'\n\r\f]|\/\*/g;
  for (let m; (m = step.exec(css));) {
    const c = m[0];
    if (c[0] === '\\') continue;
    if (c === '/*') {
      if (quote) continue;
      out.push(css.slice(from, m.index));
      const end = css.indexOf('*/', m.index + 2);
      if (end < 0) return out.join(' ');
      from = step.lastIndex = end + 2;
    } else if (c === '"' || c === "'") quote = quote === c ? '' : quote || c;
    else quote = '';
  }
  out.push(css.slice(from));
  return out.join(' ');
}
/* CSS를 무해하게: 이스케이프를 푼 뒤 밖을 부르는 것과 실행되는 것을 지운다. 그래도 남으면 통째로 버린다 */
function sanitizeCss(source) {
  let css = source;
  for (let i = 0; i < 4; i++) { // 지우면서 따옴표 짝이 바뀔 수 있다. 더 바뀌지 않을 때까지 다시 본다
    const next = cssOnce(css);
    if (next === css) return next;
    css = next;
  }
  return cssOnce(css) === css ? css : '';
}
function cssOnce(source) {
  let css = source.replace(/[\u0000\u000b\u000e-\u001f]/g, '')
    .replace(/\\(?:([0-9a-f]{1,6})\s?|([\s\S])|$)/gi, (_, hex, ch) => {
      const c = hex ? (code => (code > 0x1f && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ''))(parseInt(hex, 16)) : ch || '';
      return /^[\p{L}\p{N}\p{S}\p{Pd}\p{Pi}\p{Pf}.,!?#%_ ]$/u.test(c) && c !== '<' && c !== '>' ? c : '';
    });
  css = stripComments(css).replace(/@(?:import|charset|namespace|-moz-document)[^;{}]*;?/gi, ' ')
    .replace(URL_CALL, (_, a, b, c) => { const v = (a ?? b ?? c ?? '').trim(); return URL_OK(v) ? `url("${v}")` : 'none'; })
    .replace(/expression\s*\([^;{}]*/gi, 'none').replace(/(?:java|vb)script\s*:/gi, '').replace(/(?<![\w-])behavior\s*:[^;{}]*;?/gi, '').replace(/-moz-binding\s*:?[^;{}]*;?/gi, '')
    .replace(/(?:-webkit-)?image-set\s*\([^;{}]*/gi, 'none').replace(/(?<![\w-])(?:src|image|cross-fade|element)\s*\([^;{}]*/gi, 'none').replace(/<\s*[/!]|-->/g, ''); // 「</style」와 주석 표시를 막는다. 범위를 견주는 「<」는 남는다
  if (CSS_BAD.test(css)) return '';
  for (const m of css.matchAll(/url\s*\(([^)]*)\)?/gi)) if (!URL_OK(m[1].trim().replace(/^"|"$/g, ''))) return '';
  return css.trim();
}

// ───────────── 다시 조립하기 ─────────────

/* 퍼센트로 적은 한글 같은 문서 안 링크. 푼 글에 제어 글자, 빈칸, 스킴이 있으면 받지 않는다 */
function safeFragment(v) {
  if (v.length > 800 || !/^#[A-Za-z0-9._~:@!$&'()*+,;=%-]+$/.test(v)) return false;
  let text;
  try { text = decodeURIComponent(v); } catch { return false; }
  return !/[\p{C}\s<>"\\]/u.test(text) && !/^#[a-z][a-z0-9+.-]*:/i.test(text);
}
function safeHref(raw) {
  const v = decode(raw, true).trim();
  if (/^#[\p{L}\p{N}_:.-]{0,80}$/u.test(v)) return {href: v || '#'};
  if (/^mailto:[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,5}$/i.test(v) || /^tel:\+?[\d-]{3,20}$/i.test(v)) return {href: v};
  if (safeFragment(v)) return {href: v};
  // 바깥 주소는 새 창으로만 연다. sandbox 미리보기는 새 창을 막으므로 미리보기에서 밖으로 나가지 않는다
  const {sourceUrl} = require('./office-feature-contests.cjs');
  const url = /^https:\/\//i.test(v) ? sourceUrl(v) : null;
  return url ? {href: url.href, external: true} : {href: '#'};
}
/* 길이는 글자 표기를 푼 원문으로 센다. 표기한 글(&quot;)로 세면 다시 저장할 때마다 잘린다 */
function textValue(raw) {
  const text = [...decode(raw, true)];
  return text.length <= 1000 ? escapeSoft(raw) : escapeHard(text.slice(0, 1000).join(''));
}
const MEDIA_LENGTH = '-?\\d{0,5}(?:\\.\\d{1,4})?(?:px|em|rem|ch|vw|vh|cm|mm|in|pt)?';
const MEDIA_FEATURE = '\\( ?(?:(?:min-|max-)?(?:width|height) ?: ?' + MEDIA_LENGTH + '|(?:min-|max-)?aspect-ratio ?: ?\\d{1,4}(?: ?/ ?\\d{1,4})?|(?:min-|max-)?resolution ?: ?\\d{1,4}(?:\\.\\d{1,3})?(?:dppx|dpi|dpcm|x)' +
  '|(?:width|height) ?[<>]=? ?' + MEDIA_LENGTH + '|' + MEDIA_LENGTH + ' ?[<>]=? ?(?:width|height)(?: ?[<>]=? ?' + MEDIA_LENGTH + ')?' +
  '|orientation ?: ?(?:portrait|landscape)|prefers-color-scheme ?: ?(?:dark|light)|prefers-reduced-motion ?: ?(?:reduce|no-preference)|prefers-contrast ?: ?(?:more|less|no-preference|custom)' +
  '|(?:any-)?hover ?: ?(?:hover|none)|(?:any-)?pointer ?: ?(?:fine|coarse|none)|color|monochrome) ?\\)';
const MEDIA_QUERY = new RegExp('^(?:(?:(?:not|only) )?(?:all|screen|print|speech)|(?:not )?' + MEDIA_FEATURE + ')(?: and (?:not )?' + MEDIA_FEATURE + '){0,6}$');
/* <style media>의 조건. 아는 꼴이면 그 조건, 조건이 없으면 빈 글, 모르는 꼴이면 null이다 */
function mediaOf(raw) {
  const text = lower(decode(raw || '', true)).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length <= 200 && text.split(',').every(q => MEDIA_QUERY.test(q.trim())) ? text : null;
}
/* 화면 글의 가운뎃점과 줄표(글자 표기로 숨은 것도)를 쉼표로, 숫자 사이의 줄표는 물결로. 문단 맨 앞의 것은 뺀다 */
const DOT = '(?:·|&middot;?|&centerdot;|&#0*183(?!\\d);?|&#x0*b7(?![0-9a-f]);?)', DASH = '(?:—|&mdash;|&#0*(?:8212|151)(?!\\d);?|&#x0*(?:2014|97)(?![0-9a-f]);?)';
const DASH_RANGE = new RegExp('(\\d) ?' + DASH + ' ?(?=\\d)', 'gi'), MARK_HEAD = new RegExp('^(\\s*)(?:(?:' + DOT + '|' + DASH + ')\\s?)+', 'i'), MARK = new RegExp('[ \\t]?(?:' + DOT + '|' + DASH + ')(?:[ \\t]?(?:' + DOT + '|' + DASH + '))*[ \\t]?', 'gi');
const plainMarks = (text, head = true) => { const t = text.replace(DASH_RANGE, '$1~'); return (head ? t.replace(MARK_HEAD, '$1') : t).replace(MARK, ', '); };
/* CSS에서 화면에 보이는 글은 content의 따옴표 글뿐이다. 선택자와 이름은 바꾸지 않는다 */
const cssMarks = css => css.replace(/(?<![\w-])content\s*:(?:"[^"\n]*"|'[^'\n]*'|[^;{}"'])*/gi, decl => decl.replace(/"[^"\n]*"|'[^'\n]*'/g, q => q.replace(/·/g, ',').replace(/—/g, '-')));
function attributes(name, attrs, tidy = false, allowExternalHref = true) {
  const say = v => (tidy ? plainMarks(v) : v);
  const out = [], svg = SVG.has(name), kind = name === 'input' ? lower(attrs.get('type') || '').trim() : '';
  let external = false;
  for (const [k, raw] of attrs) {
    if (k === 'id' || k === 'for') { if (NAME.test(raw)) out.push([k, raw]); }
    else if (TEXT_ATTR.has(k) || /^aria-[a-z]{2,24}$/.test(k)) out.push([k, textValue(/^(?:class|role|lang|dir|datetime|scope|autocomplete|inputmode)$/.test(k) || /^aria-(?!label$|description$|roledescription$|valuetext$|placeholder$)/.test(k) ? raw : say(raw)), true]);
    else if (k === 'style') { const css = sanitizeCss(decode(raw, true).replace(/[{}]/g, ' ')); if (css) out.push([k, escapeHard(css), true]); }
    else if (svg && SVG_ATTR.has(k)) { if (/^(?:[\w\s#.,%()+-]*|url\(#[\w-]+\))$/.test(raw) && (!/url/i.test(raw) || /^url\(#[\w-]+\)$/.test(raw))) out.push([k, raw]); }
    // 하나만 고르는 단추의 묶음 이름과 날짜 칸의 처음 값
    else if (k === 'name' && kind === 'radio') { if (/^[A-Za-z0-9_-]{1,64}$/.test(raw)) out.push([k, raw]); }
    else if (k === 'value' && kind === 'date') { if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) out.push([k, raw]); }
    else if (NUMBER_ATTR.has(k)) { if (/^-?\d{1,5}(?:\.\d{1,3})?%?$/.test(raw)) out.push([k, raw]); }
    else if (FLAG_ATTR.has(k)) out.push([k, '']);
    else if (k === 'href' && name === 'a') {
      const h = safeHref(raw);
      // GA6 · GA8: 자립형 디자인 시안(allowEmbeddedImages)에서는 검증된 내부 앵커(#...)만 남기고 HTTPS · mailto · tel 등 모든 외부 이동을 막는다
      if (!allowExternalHref) { out.push([k, h.href.startsWith('#') ? escapeHard(h.href) : '#', true]); }
      else { external = !!h.external; out.push([k, escapeHard(h.href), true]); }
    }
    else if (k === 'src' && name === 'img') { const v = raw.trim(); if (imageOK(v)) out.push([k, v]); }
    else if (k === 'type' && name === 'input') out.push([k, INPUT_TYPES.has(raw.toLowerCase()) ? raw.toLowerCase() : 'text']);
  }
  if (external) out.push(['target', '_blank'], ['rel', 'noopener noreferrer']);
  if (name === 'button') out.push(['type', 'button']);
  return out.map(([k, v, done]) => ` ${k}="${done ? v : escapeSoft(v)}"`).join('');
}
/* 자립형 HTML 문서 하나를 무해하게 다시 짓는다. 글이 아니거나 너무 크면 빈 글이다 */
function sanitizeHomepageHtml(source, options = {}) {
  const {tidy = false, allowEmbeddedImages = false} = options || {};
  const limits = allowEmbeddedImages ? {...DESIGN_HTML_LIMITS, ...pickLimits(options)} : {maxInputBytes: MAX_INPUT, ...pickLimits(options)};
  if (typeof source !== 'string' || Buffer.byteLength(source) > limits.maxInputBytes) return '';
  const before = imageRule;
  imageRule = allowEmbeddedImages ? {pattern: DESIGN_DATA_IMAGE, single: limits.maxSingleImageDataChars ?? DESIGN_HTML_LIMITS.maxSingleImageDataChars} : {pattern: DATA_IMAGE, single: Infinity};
  let out;
  try { out = rebuild(source, tidy, !allowEmbeddedImages); } finally { imageRule = before; }
  // GA11: 디자인 판은 돌려주기 전에 같은 한도(마크업 · 그림 합계 · 그림 한 장)로 다시 재고, 넘으면 실패 규약(빈 글)을 따른다
  if (allowEmbeddedImages && out) {
    const {maxMarkupBytes, maxImageDataChars, maxSingleImageDataChars} = limits;
    if (!fitsDesignHtml(out, {maxInputBytes: Number.MAX_SAFE_INTEGER, maxMarkupBytes, maxImageDataChars, maxSingleImageDataChars})) return '';
  }
  return out;
}
const LIMIT_KEYS = ['maxInputBytes', 'maxMarkupBytes', 'maxImageDataChars', 'maxSingleImageDataChars'];
function pickLimits(options) {
  const out = {};
  for (const k of LIMIT_KEYS) if (Number.isSafeInteger(options?.[k]) && options[k] > 0) out[k] = options[k];
  return out;
}
function rebuild(source, tidy, allowExternalHref = true) {
  const body = [], styles = [], stack = [];
  let title = '', root = '', bodyAttrs = null, skip = null, depth = 0, head = true;
  const say = (text, first = head) => (tidy ? plainMarks(text, first) : text);
  const open = (name, attrs) => { body.push(`<${name}${attributes(name, attrs, tidy, allowExternalHref)}>`); if (!VOID.has(name)) stack.push(name); };
  const closeTop = () => body.push(`</${stack.pop()}>`);
  for (const t of tokens(source.toWellFormed())) {
    if (skip) {
      if (t.name === skip) { if (t.type === 'open' && !t.self) depth++; else if (t.type === 'close' && --depth === 0) skip = null; }
      continue;
    }
    if (t.type === 'text') { body.push(escapeText(say(t.text))); if (t.text.trim()) head = false; continue; }
    const name = t.name === 'form' ? 'div' : t.name; // 보내는 양식은 그냥 칸으로 바꾼다
    if (t.type === 'raw') {
      if (name === 'style') {
        const media = mediaOf(t.attrs.get('media')), text = media === null ? '' : tidy ? cssMarks(sanitizeCss(t.text)) : sanitizeCss(t.text);
        if (text) { if (styles.length && styles.at(-1).media === media) styles.at(-1).css.push(text); else styles.push({media, css: [text]}); }
      }
      // 그림 안의 제목은 그 그림의 이름이다. 문서의 제목과 섞지 않는다
      else if (name === 'title' && stack.includes('svg')) body.push(`<title${attributes(name, t.attrs, tidy)}>${escapeText(say(t.text, true))}</title>`);
      else if (name === 'title') title ||= clean(say(decode(t.text), true), 120);
      else if (name === 'textarea') body.push(`<textarea${attributes(name, t.attrs, tidy)}>${escapeText(say(t.text, true))}</textarea>`);
      continue;
    }
    if (t.type === 'close') {
      const at = stack.lastIndexOf(name);
      if (at >= 0) { while (stack.length > at) closeTop(); head = false; }
      continue;
    }
    if (DROP.has(name)) { if (!VOID.has(name) && !t.self) { skip = name; depth = 1; } continue; }
    if (name === 'html') { root ||= attributes(name, new Map([...t.attrs].filter(([k]) => k === 'class' || k === 'style'))); continue; }
    if (name === 'body') { bodyAttrs ??= attributes(name, new Map([...t.attrs].filter(([k]) => k === 'class' || k === 'style' || k === 'id'))); continue; }
    if (!TAGS.has(name)) continue;
    if (stack.length >= 200) continue;
    open(name, t.attrs);
    head = true;
    if (t.self && SVG.has(name)) closeTop();
  }
  while (stack.length) closeTop();
  const text = body.join('').trim();
  if (!text) return '';
  return ['<!doctype html>', `<html lang="ko"${root}>`, '<head>', '<meta charset="utf-8">', `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">', `<title>${escapeText(title.replace(/&/g, '&amp;')) || '홈페이지'}</title>`,
    ...styles.map(s => `<style${s.media ? ` media="${escapeHard(s.media)}"` : ''}>${s.css.join('\n')}</style>`), '</head>', `<body${bodyAttrs || ''}>`, text, '</body>', '</html>', ''].join('\n');
}
/* 저장해도 되는 판인지: 무해화를 거쳐도 그대로이고 80KB 안이다 */
const fits = html => !!html && Buffer.byteLength(html) <= MAX_BYTES;
/* 디자인실 시안의 크기 검사. 그림 한 장 · 그림 합계 · 그림을 뺀 마크업과 CSS 바이트를 따로 잰다 */
const DATA_URI = /data:image\/[a-z0-9.+-]{1,20};base64,[A-Za-z0-9+/=]*/iy;
/*
 * GA12: 실제로 그림이 되는 자리만 잰다 — <img src="data:..."> 속성과 CSS url(...) 값(<style> 안과 style 속성).
 * 본문 글이나 다른 속성에 적힌 예시 「data:image/...」 글은 마크업으로 세고 지우지 않는다.
 * 돌려주는 값: [{start, end, value}] (겹치지 않고 앞에서 뒤로)
 */
function embeddedImageRanges(html) {
  const out = [];
  const grab = at => {
    DATA_URI.lastIndex = at;
    const m = DATA_URI.exec(html);
    if (!m || !m[0].length) return null;
    const item = {start: at, end: at + m[0].length, value: m[0]};
    out.push(item);
    return item;
  };
  // GA8 · GA9: 해당 CSS 구간 [from, to]만 잘라 훑고, 주석과 CSS 문자열 리터럴("...", '...', &quot;...&quot;, &#39;...&#39;) 안의 url(은 건너뛴다
  const cssUrls = (from, to) => {
    if (to <= from) return;
    const sub = html.slice(from, to);
    const tok = /\/\*[\s\S]*?(?:\*\/|$)|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|&quot;(?:\\[\s\S]|(?!&quot;)[\s\S])*?&quot;|&#39;(?:\\[\s\S]|(?!&#39;)[\s\S])*?&#39;|url\(\s*(&quot;|&#39;|["'])?/gi;
    for (let m; (m = tok.exec(sub));) {
      if (!/^url\(/i.test(m[0])) continue;
      const hit = grab(from + tok.lastIndex);
      const q = m[1] || '';
      if (hit) {
        let next = hit.end - from;
        if (q && sub.startsWith(q, next)) next += q.length;
        tok.lastIndex = Math.max(tok.lastIndex, next);
      } else if (q) {
        const close = sub.indexOf(q, tok.lastIndex);
        if (close >= 0) tok.lastIndex = close + q.length;
      }
    }
  };
  const scan = /<!--[\s\S]*?(?:-->|$)|(<style\b[^>]*>)([\s\S]*?)(?:<\/style\s*>|$)|<([a-z][a-z0-9-]*)\b([^>]*)>?/gi;
  for (let m; (m = scan.exec(html));) {
    if (m[1] !== undefined) { const from = m.index + m[1].length; cssUrls(from, from + m[2].length); continue; }
    if (m[3] === undefined) continue;
    const attrsAt = m.index + 1 + m[3].length, attrs = m[4] || '', end = attrsAt + attrs.length;
    const attr = /\s([a-z][a-z0-9:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
    for (let a; (a = attr.exec(attrs));) {
      const name = a[1].toLowerCase(), value = a[2] ?? a[3] ?? a[4] ?? '';
      const valueAt = attrsAt + a.index + a[0].length - value.length - (a[4] === undefined ? 1 : 0);
      if (name === 'src' && m[3].toLowerCase() === 'img') { const lead = value.length - value.trimStart().length; grab(valueAt + lead); }
      else if (name === 'style') cssUrls(valueAt, valueAt + value.length);
    }
    scan.lastIndex = Math.max(scan.lastIndex, end);
  }
  return out;
}
function measureDesignHtml(html) {
  const text = String(html || '');
  let total = 0, largest = 0, count = 0, badMime = false, imageBytes = 0;
  for (const r of embeddedImageRanges(text)) {
    count++; total += r.value.length; largest = Math.max(largest, r.value.length); imageBytes += r.value.length; // base64는 ASCII라 글자 수 = 바이트
    if (!DESIGN_DATA_IMAGE.test(r.value)) badMime = true;
  }
  const markupBytes = Buffer.byteLength(text) - imageBytes;
  return {count, total, largest, badMime, markupBytes};
}
function fitsDesignHtml(html, options = {}) {
  if (!html || typeof html !== 'string') return false;
  const limits = {...DESIGN_HTML_LIMITS, ...pickLimits(options)};
  if (Buffer.byteLength(html) > limits.maxInputBytes) return false;
  const m = measureDesignHtml(html);
  return !m.badMime && m.largest <= limits.maxSingleImageDataChars && m.total <= limits.maxImageDataChars && m.markupBytes <= limits.maxMarkupBytes;
}
/* 내장 그림을 모두 뺀 판(그림 예산을 넘었을 때 SVG로 바꾸기 전 단계, 슬롭 검사의 글 부분) */
function stripEmbeddedImages(html, replacement = '') {
  const text = String(html || ''), parts = [];
  let at = 0;
  for (const r of embeddedImageRanges(text)) { parts.push(text.slice(at, r.start), replacement); at = r.end; }
  parts.push(text.slice(at));
  return parts.join('');
}

// ───────────── 디자인 시그널 ─────────────

const BREAK = set('br div p li hr');
const hex2 = v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0');
function colorsIn(css) {
  const out = [];
  for (const m of css.matchAll(/(?<=[:,(\s])#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])|rgba?\(\s{0,4}(\d{1,3})[\s,]{1,4}(\d{1,3})[\s,]{1,4}(\d{1,3})(?:[\s,/]{1,4}(0?\.?\d{1,4}%?))?/gi)) {
    if (m[1]) { const h = m[1].length < 6 ? [...m[1]].map(c => c + c).join('') : m[1]; if (h.length === 8 && h.endsWith('00')) continue; out.push('#' + h.slice(0, 6).toUpperCase()); }
    else if (!(m[5] !== undefined && parseFloat(m[5]) === 0)) out.push(('#' + hex2(+m[2]) + hex2(+m[3]) + hex2(+m[4])).toUpperCase());
  }
  return out;
}
const bright = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const tally = list => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]); };
const GENERIC = /^(?:inherit|initial|unset|revert|sans-serif|serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont|var\(.*|emoji|math)$/i;
/* 여러 줄로 적은 CSS에서 html · body · :root의 바탕색. 조건이 붙은 묶음(@media 등)은 처음 화면이 아니므로 보지 않는다 */
const ROOT_SELECTOR = /^(?:(?:html|:root)(?:\s*>?\s*body)?|body)$/i, OPEN_AT = /^@(?:layer|supports|media\s+(?:all|screen)\s*$)/i;
const backOf = decls => {
  let out = null;
  for (const m of decls.matchAll(/(?:^|[;\s])background(?:-color)?\s{0,4}:([^;]{1,200})/gi)) {
    const named = /(?:^|\s)(black|white)(?=\s|!|$)/i.exec(m[1])?.[1].toLowerCase();
    out = colorsIn(':' + m[1])[0] || (named ? (named === 'black' ? '#000000' : '#FFFFFF') : out);
  }
  return out;
};
function rootStyles(source) {
  const css = stripComments(source), found = {html: null, body: null, dark: false}, open = [];
  const step = /["'{}]/g;
  let from = 0, line = -1;
  for (let m; (m = step.exec(css));) {
    const c = m[0], at = m.index;
    if (c === '"' || c === "'") {
      // 글 속의 중괄호는 묶음이 아니다. 줄이 바뀌면 글이 끝난다
      if (line < at) { line = css.indexOf('\n', at); if (line < 0) line = css.length; }
      let end = at;
      do end = css.indexOf(c, end + 1); while (end > 0 && css[end - 1] === '\\' && end < line);
      if (end < 0) end = line;
      step.lastIndex = Math.min(end, line) + 1;
      continue;
    }
    const part = css.slice(from, at);
    from = at + 1;
    if (c === '{') {
      const prelude = part.slice(part.lastIndexOf(';') + 1).trim(), up = open.at(-1), shown = !up || up.shown;
      const roots = prelude.startsWith('@') || (up && !up.at) ? [] : prelude.slice(0, 2000).split(',').map(x => x.trim()).filter(x => ROOT_SELECTOR.test(x));
      open.push({at: prelude.startsWith('@') && (!up || up.at), // 위까지 모두 @묶음인지를 한 칸에 쌓는다
         shown: shown && (!prelude.startsWith('@') || OPEN_AT.test(prelude)), roots});
    } else {
      const rule = open.pop();
      if (!rule?.shown || !rule.roots.length) continue;
      const back = backOf(part);
      if (back) for (const r of rule.roots) found[/body$/i.test(r) ? 'body' : 'html'] = back;
      if (/color-scheme\s{0,4}:\s{0,4}dark/i.test(part)) found.dark = true;
    }
  }
  return found;
}
/* <style media>가 보통 화면에 조건 없이 쓰이는지. print 전용이나 조건이 붙은 스타일은 처음 화면의 바탕이 아니다 */
const onScreen = media => { const text = lower(decode(media || '', true)).trim(); return !text || text.split(',').some(q => /^(?:only\s+)?(?:all|screen)$/.test(q.trim())); };
/* 참고 사이트의 HTML 하나에서 디자인 시그널을 뽑는다 */
function extractDesignSignals(source) {
  const html = String(source).slice(0, 3 * 1024 * 1024).toWellFormed();
  const count = {section: 0, nav: 0, footer: 0, header: 0, article: 0}, heads = {h1: [], h2: []}, cta = [], css = [], inline = [];
  let title = '', description = '', theme = '', dark = false, capture = null, cssSize = 0, template = 0, screen = [];
  const own = {html: null, body: null};
  for (const t of tokens(html)) {
    // <template> 속은 화면에 보이지 않는다
    if (t.name === 'template') { template = Math.max(0, template + (t.type === 'open' ? 1 : -1)); continue; }
    if (template) continue;
    if (t.attrs?.get('style') && inline.length < 5000) inline.push(decode(t.attrs.get('style').slice(0, 2000), true));
    if (t.type === 'raw') {
      if (t.name === 'title') title ||= clean(decode(t.text), 160);
      else if (t.name === 'style' && cssSize < 600_000) { const part = t.text.slice(0, 600_000 - cssSize); css.push(part); cssSize += part.length; if (onScreen(t.attrs.get('media'))) screen.push(part); }
      continue;
    }
    if (t.type === 'text') { if (capture && capture.text.length < 400) capture.text += t.text.slice(0, 400); continue; }
    if (t.type === 'close') {
      if (capture?.name !== t.name) continue;
      const text = clean(decode(capture.text), capture.max);
      if (text) (heads[t.name] || cta).push(text);
      capture = null;
      continue;
    }
    if (capture && BREAK.has(t.name)) capture.text += ' '; // 줄을 바꾸는 꼬리표만 글을 띄운다
    if (Object.hasOwn(count, t.name)) count[t.name]++;
    if (t.name === 'meta') {
      const key = lower(t.attrs.get('name') || t.attrs.get('property') || ''), value = t.attrs.get('content') || '';
      if (key === 'description' || (key === 'og:description' && !description)) description = clean(decode(value, true), 240);
      else if (key === 'theme-color') theme ||= value;
      else if (key === 'color-scheme' && /^\s*dark\b/i.test(value)) dark = true;
    }
    if ((t.name === 'html' || t.name === 'body') && t.attrs.get('style')) {
      const style = stripComments(decode(t.attrs.get('style').slice(0, 2000), true));
      own[t.name] ??= backOf(style);
      if (/color-scheme\s{0,4}:\s{0,4}dark/i.test(style)) dark = true;
    }
    if (t.name === 'html' || t.name === 'body') dark ||= /(?:^|[\s_-])dark(?:$|[\s_-])/i.test([t.attrs.get('class'), t.attrs.get('data-theme'), t.attrs.get('data-color-mode')].join(' '));
    if (t.name === 'h1' || t.name === 'h2') capture = {name: t.name, text: '', max: 120};
    // 메뉴를 여닫는 단추는 버튼 글로 세지 않는다
    else if (!capture && !t.self && !t.attrs.has('aria-expanded') && !t.attrs.has('aria-haspopup') && (t.name === 'button' || (t.name === 'a' && /(?:^|[\s_-])(?:btn|button|cta)/i.test(t.attrs.get('class') || '')))) capture = {name: t.name, text: '', max: 40};
  }
  const sheet = css.join('\n'), all = sheet + '\n' + inline.map(s => ':' + s).join(';\n');
  const rules = rootStyles(screen.join('\n'));
  dark ||= rules.dark;
  // body의 바탕이 html의 바탕을 덮고, 꼬리표에 적은 것이 스타일보다 먼저다
  let tone = 'unknown', back = own.body ?? rules.body ?? own.html ?? rules.html;
  back ??= colorsIn(':' + theme)[0] || null;
  if (back) tone = bright(back) < 0.5 ? 'dark' : 'light'; else if (dark) tone = 'dark';
  const fonts = [];
  for (const m of all.matchAll(/font-family\s{0,4}:\s{0,4}([^;{}]{1,200})/gi)) {
    const f = m[1].split(',').map(x => clean(x.replace(/["'\\]|!important/g, ''), 40)).find(x => x && !GENERIC.test(x) && /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*$/u.test(x));
    if (f) fonts.push(f);
  }
  const rhythm = list => ({count: list.length, averageLength: list.length ? Math.round(list.reduce((s, x) => s + [...x].length, 0) / list.length) : 0, samples: list.slice(0, 5)});
  return {title, description, h1: rhythm(heads.h1), h2: rhythm(heads.h2), structure: {sections: count.section, nav: count.nav, header: count.header, footer: count.footer, articles: count.article},
    cta: [...new Set(cta.filter(x => [...x].length <= 30))].slice(0, 6), colors: tally(colorsIn(all)).slice(0, 6).map(([hex, n]) => ({hex, count: n})), fonts: tally(fonts).slice(0, 4).map(x => x[0]), background: tone};
}

/* 실제 HTML에 있는 섹션의 이름을 위에서부터. 섹션마다 첫 제목(없으면 aria-label), 섹션 밖에서는 h1 · h2,
   제목이 없는 맨 바깥 header · footer는 「머리 영역」 · 「바닥 영역」이다 */
const PART = {section: '', header: '머리 영역', footer: '바닥 영역'};
function sectionsOf(html) {
  const out = [], stack = [];
  let capture = null, title = '';
  const finish = part => { if (part.name !== 'section' || !part.titled) { const text = part.titled ? '' : part.label || PART[part.name]; if (text) out[part.at] = text; } };
  for (const t of tokens(html)) {
    if (t.type === 'raw' && t.name === 'title') title ||= clean(decode(t.text), 60);
    if (t.type === 'open' && Object.hasOwn(PART, t.name)) {
      if (t.name === 'section' || !stack.length) { stack.push({name: t.name, at: out.length, label: clean(decode(t.attrs.get('aria-label') || '', true), 60), titled: false}); out.push(''); }
      else stack.push({name: t.name, inner: true});
    } else if (t.type === 'close' && Object.hasOwn(PART, t.name)) {
      const part = stack.pop();
      if (part && !part.inner) finish(part);
    } else if (t.type === 'open' && /^h[1-4]$/.test(t.name) && !capture) {
      const part = stack.findLast(p => !p.inner);
      if (part ? !part.titled : /^h[12]$/.test(t.name)) capture = {name: t.name, text: ''};
    } else if (t.type === 'open' && capture && BREAK.has(t.name)) capture.text += ' ';
    else if (t.type === 'text' && capture) capture.text += t.text;
    else if (t.type === 'close' && capture?.name === t.name) {
      const text = clean(decode(capture.text), 60), part = stack.findLast(p => !p.inner);
      if (text) { if (part) { out[part.at] = text; part.titled = true; } else out.push(text); }
      capture = null;
    }
  }
  for (const part of stack) if (!part.inner) finish(part);
  const names = [...new Set(out.filter(Boolean))].slice(0, 12);
  return names.length ? names : [title || '본문'];
}
/* 스타일이나 링크, 이름표가 가리키는 id. null이면 모든 id를 남긴다 */
function usedIds(list) {
  const used = new Set();
  const css = text => { for (const m of text.matchAll(/#([\p{L}\p{N}_-]+)/gu)) used.add(m[1]); return /\[\s*id\b/i.test(text); };
  for (const t of list) {
    if (t.type === 'raw' && t.name === 'style' && css(t.text)) return null;
    for (const [k, raw] of t.attrs || []) {
      const v = decode(raw, true);
      if (k === 'for' || k === 'headers' || k === 'list' || /^aria-/.test(k)) for (const x of v.split(/\s+/)) used.add(x);
      else if (k === 'href' && v.trim().startsWith('#')) { const x = v.trim().slice(1); used.add(x); try { used.add(decodeURIComponent(x)); } catch {} }
      else if (k === 'style' || /url\s*\(/i.test(v)) css(v);
    }
  }
  return used;
}
/* 두 시안이 사실상 같은지 보는 지문: 제목(<title>)과 아무도 가리키지 않는 id를 뺀 본문의 구조 · 글과 스타일 */
function designPrint(html) {
  const out = [], list = [...tokens(html)], used = usedIds(list);
  let inSvg = 0;
  const squash = s => lower(decode(s)).replace(/[\s\p{P}]+/gu, '');
  for (const t of list) {
    if (t.name === 'svg' && !t.self) inSvg += t.type === 'open' ? 1 : -1;
    if (t.type === 'text') { const s = squash(t.text); if (s) out.push(s); }
    else if (t.name === 'meta') continue;
    else if (t.type === 'raw' && t.name === 'title' && inSvg <= 0) continue;
    else if (t.type === 'raw') out.push('<' + t.name + '>' + (t.attrs.get('media') || '') + (t.name === 'style' ? lower(stripComments(t.text)).replace(/[\s;]+/g, '') : squash(t.text)));
    else if (t.type === 'close') out.push('</' + t.name + '>');
    else out.push('<' + t.name + [...t.attrs].filter(([k, v]) => k !== 'id' || !used || used.has(decode(v, true).trim())).map(([k, v]) => ' ' + k + '=' + (k === 'class' ? v.trim().split(/\s+/).sort().join(' ') : v.trim())).sort().join('') + '>');
  }
  return out.join('');
}

module.exports = {sanitizeHomepageHtml, sectionsOf, designPrint, plainMarks, sanitizeCss, extractDesignSignals, fits, tokens, CSP, MAX_BYTES, MAX_INPUT,
  fitsDesignHtml, measureDesignHtml, stripEmbeddedImages, DESIGN_HTML_LIMITS, DESIGN_DATA_IMAGE};
