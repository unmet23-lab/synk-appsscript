'use strict';

const childProcess = require('node:child_process');
const path = require('node:path');
const { parse } = require('parse5');

const MAX_MAIL_BYTES = 2 * 1024 * 1024;
const MAX_BATCH_MAILS = 32;
const MAX_BATCH_BYTES = 4 * 1024 * 1024;
const MAX_DECODER_OUTPUT = 1024 * 1024;
// Python의 JSON 행에는 최대 두 자리 인덱스, 괄호, 쉼표, 공백, 줄바꿈이 붙는다.
const BATCH_FRAME_BYTES = 7;
const decoder = path.join(__dirname, '공고메일해독.py');
const excluded = new Set(('head script style template noscript iframe object embed svg math img picture audio video ' +
  'canvas form input textarea button select dialog').split(' '));
const blocks = new Set(('address article aside br caption dd div dl dt footer h1 h2 h3 h4 h5 h6 header hr li main ' +
  'ol p pre section table tr ul').split(' '));
const DESKTOP_WIDTH = 1280;
const inlineTextTags = new Set('a abbr acronym b bdi bdo big cite code data del dfn em font i ins kbd label mark q ruby rp rt s samp small span strike strong sub sup time tt u var wbr'.split(' '));
const length = /^(?:0+(?:\.0*)?|(?:\d+(?:\.\d*)?|\.\d+)(?:px|pt|pc|in|cm|mm|em|rem|ex|ch|vh|vw|vmin|vmax|%))$/;
const keywords = {
  display: /^(?:none|contents|block|inline|inline-block|list-item|flex|inline-flex|grid|inline-grid|flow-root|table|inline-table|table-(?:row|cell|caption|column|column-group|row-group|header-group|footer-group))$/,
  visibility: /^(?:visible|hidden|collapse)$/, 'mso-hide': /^(?:all|none)$/,
  position: /^(?:static|relative|sticky|absolute|fixed)$/, float: /^(?:none|left|right|inline-start|inline-end)$/,
  opacity: /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)%?$/,
  'font-size': /^(?:xx-small|x-small|small|medium|large|x-large|xx-large|xxx-large|smaller|larger)$/,
  height: /^(?:auto|min-content|max-content)$/, 'max-height': /^(?:none|min-content|max-content)$/,
  overflow: /^(?:visible|hidden|clip|scroll|auto)(?: (?:visible|hidden|clip|scroll|auto))?$/,
  'overflow-y': /^(?:visible|hidden|clip|scroll|auto)$/,
  'white-space': /^(?:normal|nowrap|pre|pre-line|pre-wrap|break-spaces)$/,
};
const zero = /^(?:0+(?:\.0*)?|\.0+)(?:[a-z]+|%)?$/i;

function invalidMail() {
  return Object.assign(new Error('읽을 수 없는 메일입니다.'), { code: 'INVALID_MAIL' });
}

// HTML 메일은 1280px 데스크톱 화면 기준으로 읽는다. esbuild의 로컬 CSS 변환은 URL을 열지 않고
// 주석·이스케이프·선언을 파싱한다. 글꼴 전용 Google Fonts API와 @font-face는 표시 판단에 필요하지 않다.
// 다른 외부 스타일, 지원하지 않는 매체 조건이나 복잡한 선택자가 가시성을 결정하면 메일을 보류한다.
function desktopMedia(value = '') {
  if (!value.trim()) return true;
  const choices = value.toLowerCase().split(',').map(query => {
    const whole = query.trim(), negate = /^not\s+/.test(whole);
    const parts = whole.replace(/^(?:only|not)\s+/, '').split(/\s+and\s+/);
    let medium = true;
    if (/^[\w-]+$/.test(parts[0])) {
      const name = parts.shift();
      medium = ['all', 'screen'].includes(name) ? true : ['print', 'speech'].includes(name) ? false : null;
    }
    const conditions = parts.map(part => {
      const m = /^\(\s*(?:(min|max)-)?width\s*:\s*(\d+(?:\.\d+)?)px\s*\)$/.exec(part.trim());
      if (!m) return null;
      const width = Number(m[2]);
      return m[1] === 'min' ? DESKTOP_WIDTH >= width : m[1] === 'max' ? DESKTOP_WIDTH <= width : DESKTOP_WIDTH === width;
    });
    conditions.push(medium);
    const match = conditions.includes(false) ? false : conditions.includes(null) ? null : true;
    return negate && match !== null ? !match : match;
  });
  return choices.includes(true) ? true : choices.includes(null) ? null : false;
}

// 직접 확인한 @font-face 전용 문서를 오프라인 글꼴로 취급한다. CDN의 가변 최신판과 다른 경로에는 적용하지 않는다.
const offlineFontSheets = new Set([
  'https://fonts.googleapis.com/earlyaccess/nanumgothic.css',
  'https://fonts.googleapis.com/earlyaccess/nanummyeongjo.css',
  'https://fonts.googleapis.com/earlyaccess/notosanskr.css',
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css',
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable.min.css',
  'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.min.css',
  'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable.min.css',
  'https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.css',
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css',
]);

function fontStylesheet(value) {
  try {
    const u = new URL(value);
    if (offlineFontSheets.has(u.href)) return true;
    return u.origin === 'https://fonts.googleapis.com' && !u.username && !u.password && /^\/css2?$/.test(u.pathname);
  } catch { return false; }
}

function knownValue(key, value) {
  return (['font-size', 'height', 'max-height'].includes(key) && length.test(value)) ||
    keywords[key].test(value) || ['inherit', 'initial', 'unset'].includes(value);
}

// 실제 글자 크기를 재는 대신 0인지 양수인지 확실할 때만 환산한다. 계산할 수 없는 혼합 단위·변수는 보류한다.
function dimensionValue(key, value) {
  if (!['height', 'max-height', 'font-size'].includes(key)) return value;
  const fn = /^(min|max|clamp)\(([^()]+)\)$/.exec(value);
  if (!fn) return value;
  const args = fn[2].split(',').map(s => s.trim());
  if (!args.every(v => length.test(v)) || (fn[1] === 'clamp' && args.length !== 3)) return value;
  const signs = args.map(v => zero.test(v) ? 0 : /(?:px|pt|pc|in|cm|mm|vw)$/.test(v) ? 1 : null);
  const min = a => a.includes(0) ? 0 : a.every(x => x === 1) ? 1 : null;
  const max = a => a.includes(1) ? 1 : a.every(x => x === 0) ? 0 : null;
  const sign = fn[1] === 'clamp' ? max([signs[0], min(signs.slice(1))]) : fn[1] === 'min' ? min(signs) : max(signs);
  return sign === 0 ? '0' : sign === 1 ? '1px' : value;
}

function mayHideOrReflow({ key, value }) {
  if (key === 'position' || key === 'float') return false; // 높이·넘침으로 가려질 때만 박스 여부를 본다.
  if (!knownValue(key, value)) return true;
  if (key === 'white-space') return !['inherit', 'unset'].includes(value);
  if (['height', 'max-height', 'overflow', 'overflow-y'].includes(key) && value === 'inherit') return true;
  if (key === 'overflow' || key === 'overflow-y') return ['hidden', 'clip'].includes(value.split(/\s+/).at(-1));
  if (key === 'height' || key === 'max-height' || key === 'font-size') return zero.test(value);
  return styleHidden({ [key]: value });
}

function canCreateBox({ key, value }) {
  if (key === 'display') return !['none', 'contents', 'inline', 'initial', 'unset'].includes(value);
  if (key === 'float') return !['none', 'initial', 'unset'].includes(value);
  return key === 'position' && (!knownValue(key, value) || ['absolute', 'fixed', 'inherit'].includes(value));
}

function compoundSelector(text) {
  const tag = /^(\*|[a-zA-Z][\w-]*)/.exec(text)?.[0] || '';
  let at = tag.length;
  const ids = [], classes = [], attributes = [];
  const token = /([.#])([\w-]+)|\[\s*([\w-]+)(?:\s*(=|~=)\s*(?:"([\w -]*)"|'([\w -]*)'|([\w-]+))(?:\s+([is]))?)?\s*\]/gy;
  while (at < text.length) {
    token.lastIndex = at;
    const part = token.exec(text);
    if (!part) return null;
    at = token.lastIndex;
    if (part[1]) (part[1] === '#' ? ids : classes).push(part[2]);
    else {
      const name = part[3].toLowerCase(), operator = part[4];
      // 대소문자 규칙을 확정할 수 있는 문자열 속성과 명시적인 i/s 비교만 값으로 맞춘다.
      if (operator && !part[8] && !/^(?:id$|class$|data-|aria-)/.test(name)) return null;
      attributes.push({ name, operator, expected: part[5] ?? part[6] ?? part[7], insensitive: part[8] === 'i' });
    }
  }
  if (!at || ids.length + classes.length + attributes.length > 32) return null;
  return {
    atoms: ids.length + classes.length + attributes.length + Number(Boolean(tag)),
    rank: 10000 * ids.length + 100 * (classes.length + attributes.length) + Number(Boolean(tag && tag !== '*')),
    matches(node, attrs, names) {
      return Boolean(node.tagName) && (!tag || tag === '*' || node.tagName === tag.toLowerCase()) &&
        ids.every(id => attrs.id === id) && classes.every(c => names.has(c)) &&
        attributes.every(({ name, operator, expected, insensitive }) => {
          if (!Object.hasOwn(attrs, name)) return false;
          if (!operator) return true;
          const actual = insensitive ? attrs[name].toLowerCase() : attrs[name];
          const match = insensitive ? expected.toLowerCase() : expected;
          return operator === '=' ? actual === match : Boolean(match) && actual.split(/[\t\n\f\r ]+/).includes(match);
        });
    },
  };
}

const htmlSpaces = /[\t\n\f\r ]+/;
function isHtmlSpace(code) {
  return code === 9 || code === 10 || code === 12 || code === 13 || code === 32;
}
// 양끝 공백을 한 번씩만 센다. '[\t\n\f\r ]+$'는 가운데의 긴 공백을 위치마다 끝까지 다시 훑는다.
function trimCss(text) {
  let start = 0, end = text.length;
  while (start < end && isHtmlSpace(text.charCodeAt(start))) start++;
  while (end > start && isHtmlSpace(text.charCodeAt(end - 1))) end--;
  return text.slice(start, end);
}
const cssLineBreak = /[\n\r\u2028\u2029]/;
// /^([\w-]+):\s*(.*?)\s*(!important)?;$/와 같은 결과를 공백을 되짚지 않고 낸다.
function cssDeclaration(text) {
  const name = /^[\w-]+:/.exec(text);
  if (!name || !text.endsWith(';')) return null;
  // !important는 쌍반점 바로 앞에 붙어 있을 때만 표지다.
  let value = text.slice(name[0].length, -1);
  const important = value.endsWith('!important');
  if (important) value = value.slice(0, -'!important'.length);
  value = value.trim();
  if (cssLineBreak.test(value)) return null;
  return { key: name[0].slice(0, -1), value, important };
}
const ancestryFields = new WeakMap(), previousElement = new WeakMap();
function selectorChain(text) {
  // 속성 안의 공백은 유지하고, 후손·직접 자식·바로 앞 요소 형제는 HTML 파서가 만든 구조에서 확인한다.
  const tokens = text.match(/(?:\[[^\[\]]*\]|[^\s>+\[\]])+|\s*[>+]\s*|\s+/g);
  if (!tokens || tokens.join('') !== text || tokens.length % 2 !== 1 || tokens.length > 31) return null;
  const parts = [], links = [];
  for (let i = 0; i < tokens.length; i++) {
    if (i % 2) { links.push(tokens[i].trim()); continue; }
    const part = compoundSelector(tokens[i]);
    if (!part) return null;
    parts.push(part);
  }
  if (parts.length === 1) return parts[0];
  if (parts.reduce((n, p) => n + p.atoms, 0) > 32) return null;
  const seen = parts.map(() => new WeakMap());
  function match(node, i, attrs, names) {
    if (!node?.tagName) return false;
    if (!attrs) {
      if (seen[i].has(node)) return seen[i].get(node);
      if (!ancestryFields.has(node)) {
        const fields = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
        ancestryFields.set(node, [fields, new Set((fields.class || '').split(htmlSpaces))]);
      }
      [attrs, names] = ancestryFields.get(node);
    }
    let found = parts[i].matches(node, attrs, names);
    if (found && i > 0) {
      const link = links[i - 1];
      let related = link === '+' ? previousElement.get(node) : node.parentNode;
      found = match(related, i - 1);
      while (!found && link === '' && related?.parentNode) {
        related = related.parentNode;
        found = match(related, i - 1);
      }
    }
    if (i < parts.length - 1) seen[i].set(node, found);
    return found;
  }
  return { rank: parts.reduce((n, p) => n + p.rank, 0), matches: (node, attrs, names) => match(node, parts.length - 1, attrs, names) };
}

// 전체 선택자를 풀 수 없어도 마지막 피선택 요소의 태그가 분명하면 그 태그만 후보로 본다.
// :is(), 속성 문자열, 이스케이프 등에서 중첩된 태그를 선택 대상과 혼동하지 않는다.
function possibleSelectorTarget(selector) {
  const simple = selector.replace(/:nth-(?:last-)?(?:child|of-type)\(\s*(?:[+-]?\d+|[+-]?\d*n(?:\s*[+-]\s*\d+)?|even|odd)\s*\)/gi, ':nth');
  if (/[^\w\s.#:*>+~-]|::/.test(simple)) return null;
  const target = /(?:^|[\s>+~])([a-z][\w-]*)(?:[.#:][\w-]+)*$/i.exec(simple);
  return target ? { matches: node => node.tagName === target[1].toLowerCase() } : null;
}

function selectorRule(selector, declarations, uncertain) {
  selector = trimCss(selector);
  // NBSP 등 CSS 공백 밖의 문자는 이름의 일부다. 지원하지 않는 이름을 자손 결합자로 잘못 해석하지 않는다.
  const plainWhitespace = !/[^\S\t\n\f\r ]/.test(selector);
  const compound = plainWhitespace && selectorChain(selector);
  if (uncertain || !compound) {
    const candidates = compound || (plainWhitespace && possibleSelectorTarget(selector));
    // 복잡한 선택자로 글꼴을 물려주거나 display:block으로 되살리는 선언은 적용하지 않아도
    // 숨은 글을 보내지 않는다. 다른 선언과 합쳐 가릴 수 있거나 줄 경계가 달라질 때만 보류한다.
    if (declarations.some(d => d.key !== 'white-space' && mayHideOrReflow(d))) {
      return { ...candidates, unresolved: true };
    }
    const spaces = declarations.filter(d => d.key === 'white-space').map(d => d.value);
    const box = declarations.some(canCreateBox);
    // 가림이나 줄 경계에 영향이 없는 불확실성은 버린다. 다른 경우는 실제 노드의 가시성과 상속 결과에 대조한다.
    return box || spaces.length ? {
      ...candidates, spaces, uncertainBox: box,
      uncertainFlex: declarations.some(d => d.key === 'display' && /^(?:inline-)?(?:flex|grid)$/.test(d.value)),
      inheritBox: declarations.some(d => d.key === 'display' && d.value === 'inherit'),
    } : null;
  }
  return { ...compound, declarations };
}

// esbuild가 문법을 검증하고 출력한 규칙을 순서대로 읽는다. 렌더링과 관계없는 선언은 버린다.
// inline도 같은 경로를 쓴다. 알 수 없는 표시 값을 기존 선언 위에 덮어 가려진 글을 되살리지 않는다.
function cssRules(css, inline = false, media = true) {
  if (!/\\|@import\b|display|visibility|mso-hide|opacity|font-size|height|overflow|white-space|position|float/i.test(css)) return [];
  if (inline && /[{}]/.test(css)) throw invalidMail();
  let parsed;
  try {
    parsed = require('esbuild').transformSync(inline ? 'x{' + css + '}' : css, {
      sourcefile: 'notice.css', loader: 'css', charset: 'utf8', legalComments: 'none', logLevel: 'silent',
    });
  } catch (e) {
    if (e.errors?.length && e.errors.every(d => d.location?.file === 'notice.css')) throw invalidMail();
    throw Object.assign(new Error('PC의 CSS 해석기를 실행할 수 없습니다.'), { code: 'MAIL_RUNTIME' });
  }
  if (parsed.warnings.length) throw invalidMail();
  const stack = [{ type: 'group', uncertain: media === null }], rules = [];
  for (const raw of parsed.code.replace(/,\n[ \t]*/g, ', ').split('\n')) {
    const s = trimCss(raw), parent = stack.at(-1);
    if (!s) continue;
    if (s === '}') {
      if (stack.length === 1) throw invalidMail();
      const frame = stack.pop();
      if (frame.type === 'rule' && frame.declarations.length) {
        for (const selector of frame.head.split(',')) {
          const rule = selectorRule(selector, frame.declarations, frame.uncertain);
          if (rule) rules.push(rule);
        }
      }
    } else if (s.endsWith('{')) {
      const head = trimCss(s.slice(0, -1));
      if (stack.length > 32) throw invalidMail();
      if (parent.type === 'skip' || /^@(?:font-face|page)\b/i.test(head)) stack.push({ type: 'skip' });
      else if (parent.type !== 'group') throw invalidMail();
      else if (/^@media\s/i.test(head)) {
        const active = desktopMedia(head.slice(6));
        stack.push({ type: active === false ? 'skip' : 'group', uncertain: parent.uncertain || active === null });
      } else if (head.startsWith('@')) stack.push({ type: 'group', uncertain: true });
      else stack.push({ type: 'rule', head, declarations: [], uncertain: parent.uncertain });
    } else if (parent.type === 'skip') continue;
    else if (s.startsWith('@')) {
      const imp = /^@import\s+"([^"]+)"(?:\s+(.+?))?;$/i.exec(s);
      if (!imp || (desktopMedia(imp[2]) !== false && !fontStylesheet(imp[1]))) throw invalidMail();
    } else {
      const d = cssDeclaration(s);
      if (!d) throw invalidMail();
      const key = d.key.toLowerCase();
      if (Object.hasOwn(keywords, key)) {
        const item = { key, value: dimensionValue(key, d.value.toLowerCase()), important: d.important };
        if (parent.type === 'rule') parent.declarations.push(item);
        else if (!parent.uncertain || mayHideOrReflow(item)) throw invalidMail();
      }
    }
  }
  if (stack.length !== 1) throw invalidMail();
  return rules;
}

function displayStyles(root) {
  const rules = [], cache = new Map(), inlineCache = new Map(), pending = [root];
  let count = 0;
  while (pending.length) {
    const node = pending.pop();
    if (++count > 24000) throw invalidMail();
    if (node.tagName === 'link' || node.tagName === 'style') {
      const attrs = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
      const active = desktopMedia(attrs.media);
      if (node.tagName === 'link') {
        if ((attrs.rel || '').toLowerCase().split(/\s+/).includes('stylesheet') &&
            active !== false && !fontStylesheet(attrs.href)) throw invalidMail();
      } else if ((!attrs.type || attrs.type.toLowerCase() === 'text/css') && active !== false) {
        const css = node.childNodes.map(child => child.value || '').join('');
        const cacheKey = String(active) + ':' + css;
        if (!cache.has(cacheKey)) {
          if (cache.size >= 64) throw invalidMail();
          cache.set(cacheKey, cssRules(css, false, active));
        }
        const additions = cache.get(cacheKey);
        if (rules.length + additions.length > 512) throw invalidMail();
        rules.push(...additions);
      }
    }
    const children = node.childNodes || [];
    let previous = null;
    for (const child of children) if (child.tagName) {
      previousElement.set(child, previous);
      previous = child;
    }
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
  }
  return (node, attrs) => {
    const rank = new Map(), style = {};
    function apply(declarations, specificity) {
      for (const { key, value, important } of declarations) {
        const field = key === 'overflow' ? 'overflow-y' : key;
        const priority = specificity + (important ? 1e7 : 0);
        if (priority < (rank.get(field) ?? -1)) continue;
        if (!knownValue(key, value) && key !== 'position' && key !== 'float') throw invalidMail();
        rank.set(field, priority);
        style[field] = key === 'overflow' ? value.split(/\s+/).at(-1) : value;
      }
    }
    const names = new Set((attrs.class || '').split(htmlSpaces));
    for (const rule of rules) {
      if (rule.matches && !rule.matches(node, attrs, names)) continue;
      if (rule.unresolved) throw invalidMail();
      if (rule.spaces) {
        style.uncertainBox ||= rule.uncertainBox;
        style.uncertainFlex ||= rule.uncertainFlex;
        style.inheritBox ||= rule.inheritBox;
        for (const value of rule.spaces) (style.possibleSpaces ??= new Set()).add(value);
      }
      else apply(rule.declarations, rule.rank);
    }
    if (attrs.style) {
      if (!inlineCache.has(attrs.style)) {
        if (inlineCache.size >= 512) throw invalidMail();
        inlineCache.set(attrs.style, cssRules(attrs.style, true)[0]?.declarations || []);
      }
      apply(inlineCache.get(attrs.style), 1e6);
    }
    return style;
  };
}

function effectiveDisplay(style, tag, parentDisplay) {
  let value = style.display || (inlineTextTags.has(tag) ? 'inline' : 'block');
  if (value === 'inherit') value = parentDisplay;
  if (value === 'initial' || value === 'unset') value = 'inline';
  // 보통 인라인 텍스트는 높이·넘침의 적용 대상이 아니다. flex/grid의 직접 자식, float, 절대 위치는 박스가 된다.
  if (value === 'inline' && (/^(?:inline-)?(?:flex|grid)$/.test(parentDisplay) ||
      (style.position && canCreateBox({ key: 'position', value: style.position })) ||
      (style.float && !['none', 'initial', 'unset'].includes(style.float)))) return 'block';
  return value;
}

function styleHidden(style, display) {
  if (style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility) || style['mso-hide'] === 'all') return true;
  if (parseFloat(style.opacity) <= 0 || zero.test(style['font-size'])) return true;
  return (style.uncertainBox || (display !== 'inline' && display !== 'contents')) && ['clip', 'hidden'].includes(style['overflow-y']) &&
    (zero.test(style['max-height']) || zero.test(style.height));
}

function preservesLines(value, inherited, tag) {
  if (!value) return inherited || tag === 'pre';
  if (!knownValue('white-space', value)) throw invalidMail();
  if (value === 'inherit' || value === 'unset') return inherited;
  return ['pre', 'pre-line', 'pre-wrap', 'break-spaces'].includes(value);
}

function htmlText(html, subject) {
  const root = parse(html);
  const styles = displayStyles(root);
  const pieces = [];
  let count = 0;
  const forwarded = /^(?:fw(?:d)?|전달)\s*:/i.test(subject);
  function visit(node, depth, inQuote, output, preformatted = false, parentDisplay = 'block') {
    if (++count > 24000 || depth > 128) throw invalidMail();
    const tag = node.tagName;
    if (excluded.has(tag)) return;
    if (node.nodeName === '#text') {
      output.push(preformatted ? node.value : node.value.replace(/[\t\n\f\r ]+/g, ' '));
      return;
    }
    const attrs = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
    if ('hidden' in attrs || 'inert' in attrs || attrs['aria-hidden']?.toLowerCase() === 'true' ||
        /(?:gmail_signature|moz-signature|preheader)/i.test(attrs.class || '')) return;
    const style = styles(node, attrs);
    const display = effectiveDisplay(style, tag, parentDisplay);
    if (styleHidden(style, display)) return;
    const maybeFlex = style.uncertainFlex || (style.inheritBox && /^(?:inline-)?(?:flex|grid)$/.test(parentDisplay));
    const container = maybeFlex ? 'flex' : display === 'contents' ? parentDisplay : display;
    const preserve = preservesLines(style['white-space'], preformatted, tag);
    if (style.possibleSpaces) for (const value of style.possibleSpaces) {
      if (preservesLines(value, preformatted, tag) !== preserve) throw invalidMail();
    }
    const quote = tag === 'blockquote' || /(?:gmail_quote|yahoo_quoted|moz-cite-prefix|protonmail_quote)/i.test(attrs.class || '');
    if (quote && (!forwarded || inQuote)) return;
    const children = node.childNodes || [];
    if (tag === 'tr') {
      const cells = children.filter(child => child.tagName === 'td' || child.tagName === 'th');
      if (cells.length === 2) {
        const fields = cells.map(cell => {
          const field = [];
          visit(cell, depth + 1, inQuote || quote, field, preserve, container);
          return field.join('').trim();
        });
        const label = fields[0].replace(/[:：]\s*$/, '');
        if (/\p{L}/u.test(label) && label.length <= 45 && !/[\r\n]/.test(label)) {
          output.push('\n', label, ': ', fields[1], '\n');
        } else {
          output.push('\n', ...fields.map(value => value + '\n'));
        }
        return;
      }
    }
    if (blocks.has(tag)) output.push('\n');
    for (const child of children) visit(child, depth + 1, inQuote || quote, output, preserve, container);
    if (blocks.has(tag)) output.push('\n');
  }
  visit(root, 0, false, pieces);
  return pieces.join('');
}

function decoderFailure() {
  return Object.assign(new Error('PC의 Python 3 메일 해독기를 실행할 수 없습니다.'), { code: 'MAIL_RUNTIME' });
}

function runDecoder(input, count, batch) {
  const args = ['-I', '-B', '-X', 'utf8', decoder];
  if (batch) args.push('--batch');
  const result = childProcess.spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    args, {
      input, windowsHide: true, timeout: count * 30000,
      maxBuffer: count * (MAX_DECODER_OUTPUT + (batch ? BATCH_FRAME_BYTES : 0)),
    });
  if (!batch && !result.error && result.status === 65) throw invalidMail();
  if (result.error || result.status !== 0) throw decoderFailure();
  return result.stdout;
}

function visibleMail({ subject, kind, text }) {
  const body = kind === 'text/html' ? htmlText(text, subject) : text;
  if (!body.trim()) throw invalidMail();
  return { subject, body };
}

/** 이 반환값은 아직 로컬의 비공개 평문이다. 모델 호출에는 공고메일.js의 dispatchNotice를 쓴다. */
function readMail(raw) {
  if (!Buffer.isBuffer(raw) || !raw.length || raw.length > MAX_MAIL_BYTES) throw invalidMail();
  return visibleMail(JSON.parse(runDecoder(raw, 1, false).toString('utf8')));
}

/** 폴더 전용. 메일 손상은 그 자리에 null, 실행기나 응답 손상은 묶음 전체 오류다. */
function readMailBatch(raws) {
  if (!raws.length || raws.length > MAX_BATCH_MAILS) throw decoderFailure();
  let total = 0;
  for (const raw of raws) {
    if (!Buffer.isBuffer(raw) || !raw.length || raw.length > MAX_MAIL_BYTES) throw decoderFailure();
    total += raw.length;
  }
  if (total > MAX_BATCH_BYTES) throw decoderFailure();
  const frame = Buffer.allocUnsafe(4 + raws.length * 4 + total);
  let offset = frame.writeUInt32BE(raws.length);
  for (const raw of raws) {
    offset = frame.writeUInt32BE(raw.length, offset);
    offset += raw.copy(frame, offset);
  }

  const stdout = runDecoder(frame, raws.length, true);
  let entries;
  try {
    const lines = new TextDecoder('utf-8', { fatal: true }).decode(stdout).split('\n');
    if (lines.pop() !== '' || lines.length !== raws.length) throw decoderFailure();
    entries = lines.map((line, index) => {
      const lineBytes = Buffer.byteLength(line);
      if (lineBytes + 1 > MAX_DECODER_OUTPUT + BATCH_FRAME_BYTES) throw decoderFailure();
      const pair = JSON.parse(line);
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] !== index) throw decoderFailure();
      // 위에서 [숫자, 값]을 확인했다. JSON 값 자체의 바이트 수는 인덱스 자릿수와 무관하다.
      if (lineBytes > MAX_DECODER_OUTPUT) {
        const payload = line.slice(line.indexOf(',') + 1, line.lastIndexOf(']')).trim();
        if (Buffer.byteLength(payload) > MAX_DECODER_OUTPUT) throw decoderFailure();
      }
      const item = pair[1];
      if (item !== null && (typeof item?.subject !== 'string' || typeof item.text !== 'string' ||
          !['text/plain', 'text/html'].includes(item.kind))) throw decoderFailure();
      return item;
    });
  } catch {
    // JSON 오류 글에는 메일 일부가 포함될 수 있다. 실행 환경 오류 코드만 전달한다.
    throw decoderFailure();
  }
  return entries.map(item => {
    if (item === null) return null;
    try { return visibleMail(item); }
    catch (error) {
      if (error?.code === 'MAIL_RUNTIME') throw error;
      return null;
    }
  });
}

module.exports = { readMail, readMailBatch, MAX_MAIL_BYTES, MAX_BATCH_MAILS, MAX_BATCH_BYTES };
