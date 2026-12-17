/* Solio Pick 1단계 화면(WaveA_정밀계약_20261209.md 1.2절).
   - openBlindPick: 공용 블라인드 1:1 <dialog>. 좌우 균일 무대, 키보드 ArrowLeft · ArrowRight · ArrowDown · Escape, 비차단 이유 칩 4종, 최종 공개 또는 no_winner 안내
   - mountPickRoom: 자유 비교실과 내 취향 기준표 방(커스텀 목록 · Ctrl+K가 연다)
   - 홈페이지 초안 srcdoc 보안: stripExternalResources(html)가 HTML 토큰 단위로 다시 짓는다. 주석, <script>, <base>, meta refresh, on* 속성을 빼고
     주소 속성은 문자 참조를 풀어 본 값으로, CSS는 이스케이프를 풀어 본 값으로 바깥 주소(data: 밖의 모든 scheme과 //)를 무력화한다.
     그 뒤 doctype과 <html> 바로 뒤 <head> 맨 첫 줄에 CSP meta(default-src 'none')를 넣고 iframe sandbox="" · referrerpolicy="no-referrer"로만 보인다
   모든 글은 textContent로 넣는다. 화면 글에는 가운뎃점, 줄표, 「Claude Code」를 쓰지 않는다 */
import {
  PICK_COPY, PICK_DOMAINS, PICK_REASON_CHIPS, arenaReduce, arenaOutcome, initialArenaState, pickProgressText, pickErrorText, isAuthChange,
  toWireCandidates, suggestionActions, ruleActions, motifNotice, candidatesFromTexts, pickScope,
} from './solio-pick-model.mjs';

export const PICK_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:;";
const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${PICK_CSP}">`;
const URL_ATTRS = new Set(['src', 'href', 'srcset', 'action', 'formaction', 'poster', 'data', 'background', 'xlink:href', 'ping', 'manifest', 'cite', 'longdesc', 'codebase',
  'imagesrcset', 'lowsrc', 'dynsrc', 'archive', 'classid', 'icon', 'code']);
const SRCSET_ATTRS = new Set(['srcset', 'imagesrcset']);
const SVG_ANIMATE = new Set(['animate', 'set', 'animatemotion', 'animatetransform']);
const ANIMATE_ATTRS = new Set(['values', 'to', 'from', 'by']);
/* 안의 글이 태그로 읽히지 않는 요소. 본문은 다음 </이름 까지 잘라 따로(다시 토큰으로) 씻는다 */
const RAW_TEXT = new Set(['style', 'textarea', 'title', 'xmp', 'iframe', 'noembed', 'noframes', 'noscript']);
const WS = '[\\t\\n\\f\\r ]';
const isWs = c => c === ' ' || c === '\t' || c === '\n' || c === '\f' || c === '\r';
const NAMED = Object.freeze({ colon: ':', sol: '/', bsol: '\\', tab: '\t', newline: '\n', nbsp: '\u00a0', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", lpar: '(', rpar: ')', period: '.', comma: ',', num: '#', percnt: '%', commat: '@', excl: '!', quest: '?', equals: '=', plus: '+', lowbar: '_', hyphen: '-', dash: '-' });

/* HTML 문자 참조(&#58; · &#x3a; · &colon; …)를 푼 값. 판정에만 쓴다 */
export function decodeHtmlEntities(value) {
  return String(value ?? '').replace(/&(?:#[xX]([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z][a-zA-Z0-9]*));?/g, (m, hex, dec, name) => {
    if (hex || dec) {
      const cp = parseInt(hex || dec, hex ? 16 : 10);
      return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : '\ufffd';
    }
    return NAMED[name.toLowerCase()] ?? m;
  });
}
/* CSS 이스케이프(\75 · \u …)를 푼 값. 판정에만 쓴다 */
function cssUnescape(value) {
  return String(value ?? '').replace(/\\(?:([0-9a-fA-F]{1,6})[\t\n\f\r ]?|([\s\S]))/g, (m, hex, ch) => {
    if (hex) { const cp = parseInt(hex, 16); return cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff) ? String.fromCodePoint(cp) : '\ufffd'; }
    return ch === '\n' ? '' : ch;
  });
}
/* 푼 값이 바깥으로 나가는 주소인가. data: 밖의 모든 scheme(http · https · javascript · vbscript · file …)과 // · \\ 시작을 막는다 */
export function isExternalUrl(value) {
  const s = String(value ?? '').replace(/[\u0000-\u0020\u007f-\u009f\u00a0]/g, '').toLowerCase();
  if (/^[/\\]{2}/.test(s)) return true;
  const m = /^([a-z][a-z0-9+.-]*):/.exec(s);
  return !!m && m[1] !== 'data';
}
const externalAttr = (name, decoded) => (SRCSET_ATTRS.has(name)
  ? decoded.split(',').some(part => isExternalUrl(part.trim().split(/[\t\n\f\r ]+/)[0] || ''))
  : isExternalUrl(decoded));

/* CSS의 바깥 url(...) · src(...) · 바깥 주소 문자열 · @import(이스케이프와 대소문자 포함)를 무력화한다. 주석은 공백으로 바꾼다 */
const CSS_IDENT = '(?:[a-zA-Z0-9_\\-\\u0080-\\uffff]|\\\\[0-9a-fA-F]{1,6}[\\t\\n\\f\\r ]?|\\\\[^\\n\\r\\f0-9a-fA-F])+';
const CSS_STRING = `"(?:[^"\\\\\\n\\r\\f]|\\\\[\\s\\S])*"?|'(?:[^'\\\\\\n\\r\\f]|\\\\[\\s\\S])*'?`;
const CSS_TOKEN = new RegExp(`(${CSS_STRING})|(\\/\\*[\\s\\S]*?(?:\\*\\/|$))|@(${CSS_IDENT})|(${CSS_IDENT})\\(|\\\\[\\s\\S]`, 'g');
const CSS_URL_ARG = new RegExp(`^[\\t\\n\\f\\r ]*(${CSS_STRING}|[^)]*)[^)]*\\)?`);
const CSS_TO_SEMI = new RegExp(`(?:${CSS_STRING}|[^;"'])*;?`, 'y');
const unquote = s => (s[0] === '"' || s[0] === "'" ? s.slice(1, s.length > 1 && s.endsWith(s[0]) ? -1 : undefined) : s.trim());
export function cleanCss(css) {
  const s = String(css ?? '');
  let out = '', i = 0, m;
  CSS_TOKEN.lastIndex = 0;
  while ((m = CSS_TOKEN.exec(s))) {
    out += s.slice(i, m.index);
    i = CSS_TOKEN.lastIndex;
    const [tok, str, comment, at, fn] = m;
    if (str !== undefined) { out += isExternalUrl(cssUnescape(unquote(str))) ? str[0] + str[0] : tok; continue; }
    if (comment !== undefined) { out += ' '; continue; }
    if (at !== undefined) {
      if (cssUnescape(at).toLowerCase() !== 'import') { out += tok; continue; }
      CSS_TO_SEMI.lastIndex = i;
      CSS_TO_SEMI.exec(s);
      i = CSS_TOKEN.lastIndex = Math.max(CSS_TO_SEMI.lastIndex, i);
      continue;
    }
    if (fn !== undefined && ['url', 'src'].includes(cssUnescape(fn).toLowerCase())) {
      const arg = CSS_URL_ARG.exec(s.slice(i));
      const len = arg ? arg[0].length : 0;
      out += arg && isExternalUrl(cssUnescape(unquote(arg[1]))) ? 'none' : tok + s.slice(i, i + len);
      i = CSS_TOKEN.lastIndex = i + len;
      continue;
    }
    out += tok;
  }
  return out + s.slice(i);
}

/* 시작 태그나 끝 태그 하나를 HTML 토큰 규칙대로 읽는다. j는 이름 첫 글자. 닫히지 않으면 null(브라우저도 버린다) */
function scanTag(src, j) {
  const n = src.length;
  let k = j;
  while (k < n && !isWs(src[k]) && src[k] !== '/' && src[k] !== '>') k++;
  const name = src.slice(j, k);
  const attrs = [];
  let selfClose = false;
  for (;;) {
    while (k < n && (isWs(src[k]) || src[k] === '/')) { selfClose = src[k] === '/' && src[k + 1] === '>'; k++; }
    if (k >= n) return null;
    if (src[k] === '>') return { name, attrs, end: k + 1, selfClose };
    const a = k++;
    while (k < n && !isWs(src[k]) && !'/>='.includes(src[k])) k++;
    const an = src.slice(a, k);
    while (k < n && isWs(src[k])) k++;
    let raw = null;
    if (src[k] === '=') {
      k++;
      while (k < n && isWs(src[k])) k++;
      if (src[k] === '"' || src[k] === "'") {
        const e = src.indexOf(src[k], k + 1);
        if (e < 0) return null;
        raw = src.slice(k + 1, e); k = e + 1;
      } else { const b = k; while (k < n && !isWs(src[k]) && src[k] !== '>') k++; raw = src.slice(b, k); }
    }
    attrs.push({ name: an, raw });
  }
}
/* 다시 짓는 속성 값은 " · < · >를 참조로 바꿔 어느 해석에서도 값 밖으로 새지 않게 한다 */
const escAttr = v => String(v).replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const blocked = name => ` data-pick-blocked-${name.replace(/[^a-z]/g, '')}=""`;
function rebuildTag(tag) {
  const tn = tag.name.toLowerCase();
  if (tn === 'base') return '';
  if (tn === 'meta' && tag.attrs.some(a => a.name.toLowerCase() === 'http-equiv' && decodeHtmlEntities(a.raw ?? '').trim().toLowerCase() === 'refresh')) return '';
  let out = '<' + tag.name;
  for (const { name, raw } of tag.attrs) {
    const ln = name.toLowerCase();
    if (/^on/.test(ln) || ln === 'srcdoc') { out += ln === 'srcdoc' ? blocked(ln) : ''; continue; }
    if (raw === null) { out += ' ' + name; continue; }
    const decoded = decodeHtmlEntities(raw);
    if ((URL_ATTRS.has(ln) || (SVG_ANIMATE.has(tn) && ANIMATE_ATTRS.has(ln))) && externalAttr(ln, decoded)) { out += blocked(ln); continue; }
    if (ln === 'style') { const css = cleanCss(decoded); out += ` ${name}="${css === decoded ? escAttr(raw) : escAttr(css.replace(/&/g, '&amp;'))}"`; continue; }
    out += ` ${name}="${escAttr(raw)}"`;
  }
  return out + (tag.selfClose ? '/>' : '>');
}
/* 날 글 요소 본문 안의 <!-- · -->는 뺀다(CSS에서는 뜻이 없고, 다른 해석에서 주석이 열리지 않게 한다) */
function dropCommentMarks(s) { let t = s; while (/<!--|--!?>/.test(t)) t = t.replace(/<!--|--!?>/g, ''); return t; }
/* <style> 본문: 태그 조각을 먼저 빼고(url(ht</>tps:…)와 @im</>port가 이어 붙지 않게) CSS를 더 바뀌지 않을 때까지 최대 3번 씻는다.
   그래도 바깥 주소 꼴이 남으면 본문 전체를 버린다 */
const CSS_LEFTOVER = /https?:|\/\/|@import|(?:url|src)\((?!\)|['"]?(?:data:|#))/i;
/* 이미 안전하다고 본 url(data:…) · url(#…) 인자. 정형 꼴(따옴표 있거나 없음, 괄호 · 백슬래시 · 제어문자 없음)만 받는다.
   판정 전에 이 인자를 안전 표식 url()로 비워(블록 주석은 cleanCss가 공백으로 바꾼다), base64 안의 //가 정상 <style> 전체를 버리게 하지 않는다 */
const SAFE_URL_ARG = '(?:data:[a-z0-9.+-]+/[a-z0-9.+-]+(?:;[a-z0-9=+.-]+)*,[A-Za-z0-9+/=%_-]*|#[-A-Za-z0-9_:.]+)';
const SAFE_URL = new RegExp(`url\\([\\t\\n\\f\\r ]*(?:"${SAFE_URL_ARG}"|'${SAFE_URL_ARG}'|${SAFE_URL_ARG})[\\t\\n\\f\\r ]*\\)`, 'gi');
const maskSafeCss = css => css.replace(SAFE_URL, 'url()'); // 블록 주석은 cleanCss가 이미 공백으로 바꿨다
function cleanStyleBody(body) {
  let css = sanitizeMarkup(body);
  for (let n = 0; n < 3; n++) {
    const next = sanitizeMarkup(cleanCss(css));
    if (next === css) break;
    css = next;
  }
  const probe = cssUnescape(maskSafeCss(cleanCss(css))).replace(/[\u0000-\u0020\u007f-\u009f\u00a0]/g, '');
  return CSS_LEFTOVER.test(probe) ? '' : css;
}
function sanitizeMarkup(src) {
  const n = src.length;
  let out = '', i = 0;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { out += src.slice(i); break; }
    out += src.slice(i, lt);
    i = lt;
    const next = src[i + 1] || '';
    if (src.startsWith('<!--', i)) {
      // 주석은 통째로 뺀다(<!-- <head> --> 속 가짜 head가 CSP 자리를 빼앗지 못한다). 닫히지 않으면 끝까지 주석이다
      if (src.startsWith('<!-->', i)) { i += 5; continue; }
      if (src.startsWith('<!--->', i)) { i += 6; continue; }
      const re = /--!?>/g; re.lastIndex = i + 4;
      const e = re.exec(src);
      i = e ? re.lastIndex : n;
      continue;
    }
    if (/^<!doctype/i.test(src.slice(i, i + 9))) { const e = src.indexOf('>', i); const end = e < 0 ? n : e + 1; out += src.slice(i, end); i = end; continue; }
    if (next === '!' || next === '?') { const e = src.indexOf('>', i); i = e < 0 ? n : e + 1; continue; }
    if (next === '/') {
      if (/[a-zA-Z]/.test(src[i + 2] || '')) {
        const t = scanTag(src, i + 2);
        if (!t) break;
        out += `</${t.name}>`; i = t.end; continue;
      }
      if (src[i + 2] === '>') { i += 3; continue; }
      if (i + 2 >= n) { out += '&lt;/'; break; }
      const e = src.indexOf('>', i); i = e < 0 ? n : e + 1; continue;
    }
    if (!/[a-zA-Z]/.test(next)) { out += '&lt;'; i += 1; continue; }
    const t = scanTag(src, i + 1);
    if (!t) break;
    const tn = t.name.toLowerCase();
    if (tn === 'script' || RAW_TEXT.has(tn)) {
      const close = new RegExp(`</${tn}(?=${WS}|/|>)`, 'ig');
      close.lastIndex = t.end;
      const c = close.exec(src);
      const bodyEnd = c ? c.index : n;
      if (tn !== 'script') {
        const body = dropCommentMarks(src.slice(t.end, bodyEnd));
        out += rebuildTag(t) + (tn === 'style' ? cleanStyleBody(body) : sanitizeMarkup(body));
      }
      i = bodyEnd;
      if (tn === 'script' && c) { const e = scanTag(src, c.index + 2); i = e ? e.end : n; }
      continue;
    }
    out += rebuildTag(t);
    i = t.end;
  }
  return out;
}
/* 외부로 나가는 주소를 미리 무력화한다(CSP 앞의 첫 겹). 태그는 모두 다시 지어 브라우저가 읽는 꼴과 씻은 꼴이 같다 */
export function stripExternalResources(html) {
  return sanitizeMarkup(String(html ?? ''));
}
/* doctype과 <html> 바로 뒤 <head> 맨 첫 줄에 CSP meta를 넣은 srcdoc. 본문 뒤에 잘못 놓인 <head>에는 끼우지 않는다 */
export function secureSrcdoc(html) {
  const clean = stripExternalResources(html);
  const lead = /^((?:[\t\n\f\r ]|\ufeff)*(?:<!doctype[^>]*>)?[\t\n\f\r ]*(?:<html(?=[\t\n\f\r />])[^>]*>)?[\t\n\f\r ]*)(<head(?=[\t\n\f\r />])[^>]*>)?/i.exec(clean);
  const pre = lead[1], head = lead[2];
  return head ? `${pre}${head}${CSP_META}${clean.slice(lead[0].length)}` : `${pre}<head>${CSP_META}</head>${clean.slice(pre.length)}`;
}
/* 블라인드 미리보기 iframe. sandbox를 먼저 걸고 글을 넣는다 */
export function createBlindFrame(doc, html, title) {
  const f = doc.createElement('iframe');
  f.setAttribute('sandbox', '');
  f.setAttribute('referrerpolicy', 'no-referrer');
  f.setAttribute('title', title);
  f.setAttribute('srcdoc', secureSrcdoc(html));
  f.className = 'spk-frame';
  return f;
}

/* 1.4절 표 밖의 네온 확정 문구(변형 금지) */
export const PICK_ROOM_COPY = Object.freeze({
  lengthBias: '최근 선택에서 긴 분량의 안을 자주 골랐습니다. 분량과 내용을 따로 살펴보세요.',
  clearHistory: '비교 기록 지우기',
  clearConfirmText: '비교 기록을 지우면 고정하지 않은 기준도 다음 비교부터 사라집니다. 계속할까요?',
  clearConfirm: '기록 지우기 확인',
  clearCancel: '취소',
});
const HEX = /^#[0-9a-f]{6}$/i;
const DOMAIN_LABEL = Object.freeze({ design_visual: '디자인 시안', copy_tone: '글과 문구', biz_strategy: '사업 전략', reply_voice: '답장 말투', shortform_hook: '숏폼 첫 문장' });
const SIDE_LABEL = Object.freeze({ left: '왼쪽 후보', right: '오른쪽 후보', solo: '후보 미리보기' });

function ensureStyle(doc) {
  const href = new URL('./solio-pick.css', import.meta.url).href;
  const root = doc.head || doc.documentElement;
  if (!root || [...root.querySelectorAll('link[rel="stylesheet"]')].some(l => l.getAttribute('href') === href)) return;
  const link = doc.createElement('link');
  link.setAttribute('rel', 'stylesheet');
  link.setAttribute('href', href);
  root.append(link);
}
function kit(doc) {
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const btn = (label, cls, on) => { const b = el('button', cls, label); b.type = 'button'; if (on) b.addEventListener('click', on); return b; };
  return { el, btn };
}
/* 후보 하나의 무대(좌우가 같은 틀) */
function stageOf(doc, cand, side) {
  const { el } = kit(doc);
  const box = el('section', 'spk-side');
  box.dataset.side = side;
  box.setAttribute('aria-label', SIDE_LABEL[side] || '후보');
  if (!cand) return box;
  if (cand.kind === 'html') box.append(createBlindFrame(doc, cand.blind, SIDE_LABEL[side] || '후보 미리보기'));
  else if (cand.kind === 'palette') {
    let p = null;
    try { p = JSON.parse(cand.blind); } catch { p = null; }
    const sw = el('div', 'spk-swatches');
    sw.setAttribute('aria-hidden', 'true');
    for (const v of Object.values(p?.palette || {})) { if (!HEX.test(String(v))) continue; const i = el('i', 'spk-swatch'); i.style.setProperty('background', v); sw.append(i); }
    box.append(sw, el('p', 'spk-head', String(p?.headline || '')), el('p', 'spk-sub', String(p?.subline || '')), el('p', 'spk-tag', String(p?.tagline || '')));
  } else box.append(el('div', 'spk-text', String(cand.blind ?? '')));
  return box;
}

/* ── 공용 블라인드 대결 ──
   candidates: solio-pick-model의 후보(sourceKey 포함). 결과 Promise는 { status, winnerId, sourceKey, confirmed } 또는 null(닫음)로 끝난다.
   onConfirm은 「이 안으로 확정」을 눌렀을 때만, 그리고 completed && winnerId일 때만 불린다 */
export function openBlindPick({ doc, api, scope, domain, candidates, onConfirm = null, onClose = null, onAuthClosed = null, subscribeAuth = null, authIdentity = null, readAuth = null } = {}) {
  const sc = pickScope(scope || {});
  if (!doc || !api || typeof api.startSession !== 'function' || !sc || !PICK_DOMAINS.includes(domain)) return null;
  ensureStyle(doc);
  const { el, btn } = kit(doc);
  const list = Array.isArray(candidates) ? candidates : [];
  const bySource = new Map(list.map(c => [c.id, c]));
  let state = initialArenaState(), blind = new Map(), closed = false, resolveDone, offAuth = null;
  const done = new Promise(r => { resolveDone = r; });

  const dialog = el('dialog', 'spk spk-arena');
  dialog.setAttribute('aria-label', PICK_COPY.entry);
  const head = el('header', 'spk-top'), lead = el('p', 'spk-lead', PICK_COPY.matchLead), prog = el('div', 'spk-prog');
  const closeBtn = btn(PICK_COPY.buttons.close, 'spk-close', () => close(null));
  head.append(lead, prog, closeBtn);
  const stage = el('div', 'spk-stage'), choices = el('div', 'spk-choices'), chips = el('div', 'spk-chips'), live = el('p', 'spk-live'), result = el('section', 'spk-result');
  chips.setAttribute('role', 'group');
  live.setAttribute('role', 'status');
  const choose = {
    left: btn(PICK_COPY.chooseLeft, 'spk-choose', () => vote('left')),
    right: btn(PICK_COPY.chooseRight, 'spk-choose', () => vote('right')),
    both_bad: btn(PICK_COPY.chooseBothBad, 'spk-choose spk-bad', () => vote('both_bad')),
  };
  choose.left.dataset.outcome = 'left'; choose.right.dataset.outcome = 'right'; choose.both_bad.dataset.outcome = 'both_bad';
  choices.append(choose.left, choose.both_bad, choose.right);
  const chipBtns = PICK_REASON_CHIPS.map(c => { const b = btn(PICK_COPY.reasonChips[c], 'spk-chip', () => { state = arenaReduce(state, { type: 'chip', chip: c }); paint(); }); b.dataset.chip = c; b.setAttribute('aria-pressed', 'false'); chips.append(b); return b; });
  dialog.append(head, stage, choices, chips, live, result);

  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(null); return; }
    if (state.phase !== 'match' || state.busy) return;
    const map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'both_bad' };
    if (map[e.key]) { e.preventDefault(); vote(map[e.key]); }
  });
  dialog.addEventListener('cancel', e => { e.preventDefault?.(); close(null); });

  function paint() {
    const p = state.progress ? pickProgressText(state.progress) : null;
    prog.replaceChildren(...(p ? [el('span', 'spk-count', p.current), el('span', 'spk-left', p.remaining), ...(p.tiebreak ? [el('span', 'spk-tie', p.tiebreak)] : [])] : []));
    const playing = state.phase === 'match' || (state.phase === 'loading');
    for (const n of [stage, choices, chips, lead]) n.hidden = !playing;
    for (const b of Object.values(choose)) b.disabled = state.phase !== 'match' || state.busy;
    chipBtns.forEach(b => b.setAttribute('aria-pressed', String(state.chip === b.dataset.chip)));
    if (state.phase === 'match' && state.match) {
      const key = state.match.matchId;
      if (stage.dataset.match !== key) {
        stage.dataset.match = key;
        stage.replaceChildren(stageOf(doc, blind.get(state.match.leftId), 'left'), stageOf(doc, blind.get(state.match.rightId), 'right'));
        // 앞 투표 동안 단추가 잠겨 초점이 바깥(body)으로 빠졌어도 다음 대결에서 키보드 선택이 이어진다
        try { if (!state.busy) choose.left.focus(); } catch { /* 초점은 사람이 옮길 수 있다 */ }
      }
    }
    live.textContent = state.phase === 'error' ? state.error : '';
    result.replaceChildren();
    result.hidden = !['completed', 'no_winner'].includes(state.phase);
    if (!result.hidden) paintResult();
  }
  function paintResult() {
    const o = arenaOutcome(state), r = state.result || {};
    const title = el('h2', 'spk-title', o.title);
    result.append(title, el('p', 'spk-sub', o.sub));
    if (o.unplayedId) {
      result.append(el('p', 'spk-unplayed', o.unplayedText));
      const solo = el('div', 'spk-solo');
      solo.append(stageOf(doc, blind.get(o.unplayedId), 'solo'));
      result.append(solo);
    }
    if (o.winnerId || !o.unplayedId) {
      const ul = el('ul', 'spk-reveal');
      for (const x of Array.isArray(r.reveal) ? r.reveal : []) {
        const li = el('li', x.id === o.winnerId ? 'spk-win' : '');
        li.append(el('b', '', String(x.title || '')), el('span', '', String(x.revealLabel || '')));
        ul.append(li);
      }
      if (ul.childElementCount) result.append(ul);
    }
    if (r.suggestions?.lengthBias === true) result.append(el('p', 'spk-note spk-bias', PICK_ROOM_COPY.lengthBias));
    const sugs = [...(r.suggestions?.adopt || []), ...(r.suggestions?.avoid || [])];
    if (sugs.length) {
      const box = el('div', 'spk-sugs'), note = el('p', 'spk-note');
      note.setAttribute('role', 'status');
      for (const s of sugs) {
        const row = el('div', 'spk-sug');
        row.append(el('span', 'spk-sug-label', String(s.label || '')));
        const rowBtns = [];
        for (const a of suggestionActions(s, { motifAvailable: sc.scopeKind === 'self' })) {
          const b = btn(a.label, 'spk-mini', async () => {
            if (!a.action) { row.remove(); return; }
            if (b.disabled) return;
            // 한 행의 반영은 한 번만 보낸다. 실패하면 단추를 되살리고 행을 남긴다
            for (const x of rowBtns) x.disabled = true;
            let res;
            try { res = typeof api[a.action] === 'function' ? await api[a.action]({ ...sc, ...a.input }) : { ok: false, code: 'VALUE' }; } catch { res = { ok: false, code: 'VALUE' }; }
            if (closed) return;
            if (res?.ok === false && isAuthChange(res.code)) { state = arenaReduce(state, { type: 'auth' }); close(null); return; }
            if (res && res.ok === true) { note.textContent = motifNotice(res.motifResult); row.remove(); return; }
            note.textContent = pickErrorText(res?.code);
            for (const x of rowBtns) x.disabled = false;
          });
          rowBtns.push(b);
          row.append(b);
        }
        box.append(row);
      }
      result.append(box, note);
    }
    const row = el('div', 'spk-row');
    if (o.canConfirm && typeof onConfirm === 'function') row.append(btn(PICK_COPY.buttons.confirm, 'spk-pill', () => {
      const winner = bySource.get(o.winnerId);
      const out = { status: 'completed', winnerId: o.winnerId, sourceKey: winner?.sourceKey ?? null, confirmed: true };
      close(out);
      try { onConfirm(out); } catch { /* 방의 일이다 */ }
    }));
    row.append(btn(PICK_COPY.buttons.close, 'spk-ghost', () => close({ status: state.phase === 'completed' ? 'completed' : 'no_winner', winnerId: o.winnerId, sourceKey: null, confirmed: false, unplayedCandidateId: o.unplayedId })));
    result.append(row);
  }
  async function vote(outcome) {
    if (closed || state.phase !== 'match' || state.busy) return;
    const matchId = state.match.matchId, chip = state.chip;
    state = arenaReduce(state, { type: 'voting' });
    paint();
    let res;
    try { res = await api.recordVote({ ...sc, sessionId: state.sessionId, matchId, outcome, reasonChip: chip }); } catch { res = { ok: false, code: 'VALUE' }; }
    if (closed) return;
    state = arenaReduce(state, { type: 'response', res });
    if (state.phase === 'closed') { close(null); return; }
    paint();
  }
  function close(out) {
    if (closed) return;
    closed = true;
    offAuth?.();
    try { if (typeof dialog.close === 'function') dialog.close(); } catch { /* 이미 닫혔다 */ }
    dialog.remove();
    resolveDone(out);
    try { onClose?.(out, state); } catch { /* 방의 일이다 */ }
    if (state.closedByAuth) { try { onAuthClosed?.(PICK_COPY.errors.AUTH_CHANGED); } catch { /* 방의 일이다 */ } }
  }
  // 같은 계정의 토큰 갱신과 라이브러리 읽기 알림은 넘기고, 다른 계정이나 로그아웃일 때만 닫는다
  offAuth = watchAuth({ subscribe: subscribeAuth, identity: authIdentity, read: readAuth, onSwitch: () => { if (!closed) { state = arenaReduce(state, { type: 'auth' }); close(null); } } });

  (doc.body || doc.documentElement).append(dialog);
  try { if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', ''); } catch { dialog.setAttribute('open', ''); }
  state = arenaReduce(state, { type: 'start' });
  paint();
  (async () => {
    let res;
    try { res = await api.startSession({ ...sc, domain, candidates: toWireCandidates(list) }); } catch { res = { ok: false, code: 'VALUE' }; }
    if (closed) return;
    if (res?.ok !== false && Array.isArray(res?.candidates)) blind = new Map(res.candidates.map(c => [c.id, c]));
    state = arenaReduce(state, { type: 'response', res });
    if (state.phase === 'closed') { close(null); return; }
    paint();
    try { choose.left.focus(); } catch { /* 초점은 사람이 옮길 수 있다 */ }
  })();
  return { dialog, done, close: () => close(null), state: () => state };
}

/* 방에서 부르는 한 줄: 본체 다리와 문서를 찾아 대결을 열고, 확정을 눌렀을 때만 onConfirm을 부른다. 열지 못하면 null */
export function pickBridge(win = globalThis.window) {
  const api = win?.synkDesktop?.solioPick;
  return api && typeof api.startSession === 'function' && typeof api.recordVote === 'function' ? api : null;
}
export function launchBlindPick({ win = globalThis.window, scope = { compartmentId: 'personal', scopeKind: 'self' }, domain, candidates, onConfirm, onClose = null, onAuthClosed = null, authIdentity = null } = {}) {
  const api = pickBridge(win), doc = win?.document;
  if (!api || !doc || !Array.isArray(candidates) || candidates.length < 2) return null;
  return openBlindPick({ doc, api, scope, domain, candidates, onConfirm, onClose, onAuthClosed, subscribeAuth: authSubscriber(win), authIdentity, readAuth: authReader(win) });
}
/* 본체의 로그인 계정 바뀜 구독(없으면 null). 돌려받은 함수로 구독을 푼다 */
export function authSubscriber(win = globalThis.window) {
  return typeof win?.synkDesktop?.onAuthChanged === 'function' ? fn => { const off = win.synkDesktop.onAuthChanged(fn); return typeof off === 'function' ? off : null; } : null;
}
/* 지금 로그인 상태를 읽는 함수(getAuthState는 바로, authStatus는 Promise로 답한다). 없으면 null */
export function authReader(win = globalThis.window) {
  const d = win?.synkDesktop;
  if (typeof d?.getAuthState === 'function') return () => d.getAuthState();
  if (typeof d?.authStatus === 'function') return () => d.authStatus();
  return null;
}
/* 로그인 알림의 회원 ID와 세션 세대 */
const authIdOf = ev => { const id = ev?.account?.synk_user_id ?? ev?.synk_user_id ?? ev?.accountId; return typeof id === 'string' && id ? id : null; };
const authGenOf = ev => (Number.isSafeInteger(ev?.sessionGeneration) ? ev.sessionGeneration : null);
/* 기준값으로 삼을 수 있는 로그인 상태면 { id, gen }, 로그아웃이거나 회원 ID가 없으면 null */
export function authIdentityOf(ev) {
  if (!ev || typeof ev !== 'object' || ev.status === 'signed-out') return null;
  // 이미 정규화된 { id, gen } 꼴도 그대로 받는다
  if (typeof ev.id === 'string' && ev.id && (ev.gen === null || Number.isSafeInteger(ev.gen))) return { id: ev.id, gen: ev.gen };
  const id = authIdOf(ev);
  return id ? { id, gen: authGenOf(ev) } : null;
}
/* 이 알림으로 비교 화면을 닫아야 하는가(office-idea-view의 회원 ID와 세션 세대 비교를 따른다).
   - 값이 없거나 객체가 아니면 계정이 바뀐 것으로 보고 닫는다
   - 로그아웃이면 닫는다
   - 같은 계정의 토큰 갱신 중(restoring)이면 회원 ID가 달라지지 않는 한 그대로 둔다
   - 그 밖에는 회원 ID와 세션 세대가 기준값과 둘 다 같을 때만 그대로 둔다(기준값을 모르면 닫는다) */
export function authEventCloses(base, ev) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return true;
  if (ev.status === 'signed-out') return true;
  const id = authIdOf(ev);
  if (ev.status === 'restoring') return !!(base && id && id !== base.id);
  if (ev.signedIn === false) return true;
  if (!base) return true;
  // 같은 계정 · 같은 세대의 오류 알림은 잠깐의 통신 실패로 본다
  if (ev.status === 'error' && (!id || id === base.id) && authGenOf(ev) === base.gen) return false;
  return id !== base.id || authGenOf(ev) !== base.gen;
}
/* 구독을 걸고 계정이 실제로 바뀌었을 때만 onSwitch를 부른다. 돌려받은 함수로 구독을 푼다 */
const adoptable = ev => !!ev && typeof ev === 'object' && ev.signedIn !== false && ev.status !== 'signed-out' && !!authIdOf(ev);
function watchAuth({ subscribe, identity, read, onSwitch, adopt = null }) {
  if (typeof subscribe !== 'function') return null;
  // identity가 함수면 부를 때마다 기준값을 읽는다(방이 연 뒤에 기준값을 채울 수 있다)
  if (typeof identity === 'function') {
    let stopped = false, off = null;
    try {
      off = subscribe(ev => {
        if (stopped) return;
        const cur = identity();
        if (cur === null && typeof adopt === 'function' && adoptable(ev)) { adopt(authIdentityOf(ev)); return; }
        if (authEventCloses(cur, ev)) onSwitch();
      });
    } catch { off = null; }
    return () => { stopped = true; try { off?.(); } catch { /* 이미 풀렸다 */ } };
  }
  let base = authIdentityOf(identity), stopped = false;
  if (!base && typeof read === 'function') {
    let r = null;
    try { r = read(); } catch { r = null; }
    if (r && typeof r.then === 'function') r.then(v => { if (!base && !stopped) base = authIdentityOf(v); }, () => {});
    else base = authIdentityOf(r);
  }
  let off = null;
  try {
    off = subscribe(ev => {
      if (stopped) return;
      // 기준값을 아직 못 읽었으면(토큰 갱신 중 등) 처음 온 유효한 로그인 알림을 기준값으로 삼는다. 로그아웃은 바로 닫는다
      if (base === null && adoptable(ev)) { base = authIdentityOf(ev); return; }
      if (authEventCloses(base, ev)) onSwitch();
    });
  } catch { off = null; }
  return () => { stopped = true; try { off?.(); } catch { /* 이미 풀렸다 */ } };
}

/* ── 자유 비교실과 내 취향 기준표 ──
   늦게 온 답(reload · act)은 세대 토큰으로 버리고, 기준표와 알림 줄만 고쳐 그린다(적던 후보 칸과 프로젝트 칸의 초점과 한글 조합을 끊지 않는다).
   닫을 때와 로그인 계정이 바뀔 때 앞 계정의 후보 원문과 기준표를 모두 비운다 */
const roomFresh = () => ({ scope: { compartmentId: 'personal', scopeKind: 'self' }, domain: 'copy_tone', texts: ['', ''], snap: null, note: '' });
export function mountPickRoom({ doc, api, onClose = null, onAuthClosed = null, subscribeAuth = null, authIdentity = null, readAuth = null } = {}) {
  if (!doc || !api || typeof api.snapshot !== 'function') return { open: () => false, close() {}, isOpen: () => false };
  const { el, btn } = kit(doc);
  const authSub = () => (typeof subscribeAuth === 'function' ? subscribeAuth : authSubscriber(doc.defaultView));
  const authRead = () => (typeof readAuth === 'function' ? readAuth : authReader(doc.defaultView));
  let dialog = null, arena = null, gen = 0, offAuth = null, ui = null, roomIdentity = null, confirmClear = false;
  let { scope, domain, texts, snap, note } = roomFresh();

  async function reload() {
    const my = ++gen, d = dialog;
    let res;
    try { res = await api.snapshot({ ...scope }); } catch { res = { ok: false, code: 'VALUE' }; }
    if (my !== gen || !dialog || dialog !== d) return;
    if (res?.ok === false && isAuthChange(res.code)) { closeByAuth(); return; }
    snap = res?.ok === false ? null : res;
    note = res?.ok === false ? pickErrorText(res.code) : '';
    paintRubric(); paintNote();
  }
  async function act(action, input) {
    if (!dialog) return;
    if (typeof api[action] !== 'function') { note = pickErrorText('VALUE'); paintNote(); return; }
    const my = ++gen, d = dialog;
    let res;
    try { res = await api[action]({ ...scope, ...input }); } catch { res = { ok: false, code: 'VALUE' }; }
    // 그사이 스코프를 바꿨거나 닫았으면 앞 스코프의 답은 버린다
    if (my !== gen || !dialog || dialog !== d) return;
    if (res?.ok === false && isAuthChange(res.code)) { closeByAuth(); return; }
    if (res?.ok !== false) snap = res;
    note = res?.ok === false ? pickErrorText(res.code) : motifNotice(res?.motifResult);
    paintRubric(); paintNote();
  }
  function paintNote() { if (ui) ui.msg.textContent = note; }
  function focusIn(root, sel) { try { root?.querySelector(sel)?.focus(); } catch { /* 초점은 사람이 옮길 수 있다 */ } }
  function paintRubric() {
    if (!ui) return;
    const rub = ui.rub;
    const motifAvailable = snap?.motifAvailable === true;
    const rules = Array.isArray(snap?.rules) ? snap.rules : [];
    const parts = [el('h3', 'spk-h', '내 취향 기준표')];
    if (PICK_DOMAINS.some(d => snap?.suggestions?.[d]?.lengthBias === true)) parts.push(el('p', 'spk-note spk-bias', PICK_ROOM_COPY.lengthBias));
    const ul = el('ul', 'spk-rules');
    for (const r of rules) {
      const li = el('li', 'spk-rule ' + (r.polarity === 'avoid' ? 'avoid' : 'adopt'));
      li.append(el('span', 'spk-rule-dom', DOMAIN_LABEL[r.domain] || ''), el('b', '', String(r.label || '')), el('span', 'spk-pol', r.polarity === 'avoid' ? '피함' : '선호'));
      for (const a of ruleActions(r, { motifAvailable })) { const b = btn(a.label, 'spk-mini', () => act(a.action, a.input)); if (a.pressed !== undefined) b.setAttribute('aria-pressed', String(a.pressed)); li.append(b); }
      ul.append(li);
    }
    if (ul.childElementCount) parts.push(ul);
    const sugBox = el('div', 'spk-sugs');
    for (const d of PICK_DOMAINS) {
      const s = snap?.suggestions?.[d];
      for (const x of [...(s?.adopt || []), ...(s?.avoid || [])]) {
        const rowS = el('div', 'spk-sug');
        rowS.append(el('span', 'spk-rule-dom', DOMAIN_LABEL[d]), el('span', 'spk-sug-label', String(x.label || '')), el('span', 'spk-pol', x.polarity === 'avoid' ? '피함' : '선호'));
        for (const a of suggestionActions(x, { motifAvailable })) rowS.append(btn(a.label, 'spk-mini', () => (a.action ? act(a.action, a.input) : rowS.remove())));
        sugBox.append(rowS);
      }
    }
    if (sugBox.childElementCount) parts.push(sugBox);
    if (!rules.length && !sugBox.childElementCount) parts.push(el('p', 'spk-note', '비교를 몇 번 하면 자주 고른 특징이 여기에 모입니다.'));
    if (snap && snap.matchCount > 0) {
      // 두 단계로 지운다: 첫 단추는 확인 영역만 열고, 「기록 지우기 확인」을 눌렀을 때만 지운다
      if (!confirmClear) parts.push(btn(PICK_ROOM_COPY.clearHistory, 'spk-link', () => { confirmClear = true; paintRubric(); focusIn(ui?.rub, '.spk-clear-ok'); }));
      else {
        const box = el('div', 'spk-confirm');
        box.setAttribute('role', 'group');
        const ask = el('p', 'spk-note', PICK_ROOM_COPY.clearConfirmText);
        const row = el('div', 'spk-row');
        row.append(
          btn(PICK_ROOM_COPY.clearConfirm, 'spk-mini spk-clear-ok', () => { confirmClear = false; void act('clearHistory', {}); }),
          btn(PICK_ROOM_COPY.clearCancel, 'spk-mini spk-clear-cancel', () => { confirmClear = false; paintRubric(); focusIn(ui?.rub, '.spk-link'); }),
        );
        box.append(ask, row);
        parts.push(box);
      }
    } else confirmClear = false;
    rub.replaceChildren(...parts);
  }
  function textBox(i) {
    const ta = el('textarea', 'spk-ta');
    ta.rows = 3; ta.value = texts[i] ?? ''; ta.setAttribute('aria-label', `후보 ${i + 1}`);
    ta.addEventListener('input', () => { texts[i] = ta.value; });
    return ta;
  }
  /* 창의 뼈대는 열 때 한 번만 짓는다 */
  function build() {
    const top = el('header', 'spk-top');
    top.append(el('h2', 'spk-title', 'Solio Pick'), btn(PICK_COPY.buttons.close, 'spk-close', close));
    // 칸과 고객사 프로젝트
    const where = el('div', 'spk-where');
    const comp = el('select', 'spk-select'), kind = el('select', 'spk-select'), proj = el('input', 'spk-input');
    comp.setAttribute('aria-label', '칸');
    for (const [v, t] of [['personal', '개인'], ['company', '회사']]) { const o = el('option', '', t); o.value = v; if (scope.compartmentId === v) o.selected = true; comp.append(o); }
    kind.setAttribute('aria-label', '기준을 쌓을 곳');
    for (const [v, t] of [['self', '내 작업'], ['client', '고객사 프로젝트']]) { const o = el('option', '', t); o.value = v; if (scope.scopeKind === v) o.selected = true; kind.append(o); }
    proj.type = 'text'; proj.value = scope.projectId || ''; proj.placeholder = '프로젝트 이름(영문 소문자와 숫자)'; proj.hidden = scope.scopeKind !== 'client'; proj.setAttribute('aria-label', '고객사 프로젝트 이름');
    const apply = () => {
      const pid = proj.value.trim();
      proj.hidden = kind.value !== 'client';
      const next = pickScope({ compartmentId: comp.value, scopeKind: kind.value, projectId: pid });
      // 아직 덜 적은 고객사 프로젝트: 앞 스코프의 늦은 답이 덮어쓰지 못하게 세대를 올리고 기준표를 비운다
      confirmClear = false;
      if (!next) { gen += 1; scope = { compartmentId: comp.value, scopeKind: 'client', projectId: pid }; snap = null; note = pid ? pickErrorText('VALUE') : ''; paintRubric(); paintNote(); return; }
      scope = next; snap = null; note = ''; paintRubric(); paintNote(); void reload();
    };
    comp.addEventListener('change', apply); kind.addEventListener('change', apply); proj.addEventListener('change', apply);
    // 적는 동안에는 스코프 값만 따라가고(앞 스코프의 늦은 답은 버린다) 다시 읽기는 칸을 떠날 때 한다
    proj.addEventListener('input', () => {
      if (scope.scopeKind !== 'client') return;
      const pid = proj.value.trim();
      if (pid === (scope.projectId || '')) return;
      gen += 1; scope = { ...scope, projectId: pid }; snap = null; paintRubric();
    });
    where.append(comp, kind, proj);
    // 자유 비교
    const free = el('section', 'spk-free');
    const dom = el('select', 'spk-select');
    dom.setAttribute('aria-label', '비교할 종류');
    for (const d of PICK_DOMAINS) { const o = el('option', '', DOMAIN_LABEL[d]); o.value = d; if (d === domain) o.selected = true; dom.append(o); }
    dom.addEventListener('change', () => { domain = dom.value; });
    const boxes = el('div', 'spk-boxes');
    texts.forEach((_, i) => boxes.append(textBox(i)));
    const row = el('div', 'spk-row');
    const add = btn('후보 추가', 'spk-ghost', () => {
      if (texts.length >= 16) return;
      texts.push('');
      const ta = textBox(texts.length - 1);
      boxes.append(ta);
      add.disabled = texts.length >= 16;
      try { ta.focus(); } catch { /* 초점은 사람이 옮길 수 있다 */ }
    });
    add.disabled = texts.length >= 16;
    row.append(add, btn(PICK_COPY.entry, 'spk-pill', () => {
      if (arena) return;
      const cands = candidatesFromTexts(texts);
      if (cands.length < 2) { note = pickErrorText('TOO_FEW'); paintNote(); return; }
      if (cands.length > 16) { note = pickErrorText('TOO_MANY'); paintNote(); return; }
      if (!pickScope(scope)) { note = pickErrorText('VALUE'); paintNote(); return; }
      note = ''; paintNote();
      arena = openBlindPick({ doc, api, scope, domain, candidates: cands, subscribeAuth: authSub(), authIdentity: roomIdentity, readAuth: authRead(), onClose: (out, st) => {
        arena = null;
        // 로그인 계정이 바뀌어 닫힌 대결이면 새 계정으로 다시 읽지 않고 방 전체를 닫는다
        if (st?.closedByAuth) { closeByAuth(); return; }
        if (dialog) void reload();
      } });
      if (!arena) { note = pickErrorText('VALUE'); paintNote(); }
    }));
    free.append(el('h3', 'spk-h', '자유 비교실'), dom, boxes, row);
    const rub = el('section', 'spk-rubric');
    const msg = el('p', 'spk-live', note);
    msg.setAttribute('role', 'status');
    dialog.replaceChildren(top, where, free, rub, msg);
    ui = { rub, msg };
    paintRubric();
  }
  function open() {
    if (dialog) return true;
    ensureStyle(doc);
    const d = dialog = el('dialog', 'spk spk-room');
    d.setAttribute('aria-label', 'Solio Pick');
    d.addEventListener('keydown', e => { if (e.key === 'Escape' && !arena) { e.preventDefault(); close(); } });
    // 초점이 바깥(body)에 있어도 Escape로 닫히면 방 상태와 onClose를 함께 정리한다
    d.addEventListener('cancel', e => { e.preventDefault?.(); if (dialog === d) close(); });
    d.addEventListener('close', () => { if (dialog === d) close(); });
    build();
    (doc.body || doc.documentElement).append(d);
    try { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); } catch { d.setAttribute('open', ''); }
    // 연 때의 계정을 기준으로 삼아 같은 계정의 알림은 넘기고 다른 계정이나 로그아웃일 때만 닫는다
    roomIdentity = authIdentityOf(authIdentity);
    if (!roomIdentity) {
      const read = authRead();
      let r = null;
      try { r = read ? read() : null; } catch { r = null; }
      if (r && typeof r.then === 'function') r.then(v => { if (dialog === d && !roomIdentity) roomIdentity = authIdentityOf(v); }, () => {});
      else roomIdentity = authIdentityOf(r);
    }
    offAuth = watchAuth({ subscribe: authSub(), identity: () => roomIdentity, read: null, adopt: v => { if (dialog === d && !roomIdentity) roomIdentity = v; }, onSwitch: () => { if (dialog === d) closeByAuth(); } });
    void reload();
    return true;
  }
  /* 로그인 계정이 바뀌어 닫는다. 부른 쪽 알림 줄에 확정 문구를 넘긴다 */
  function closeByAuth() {
    if (!dialog) return;
    close({ authChanged: true, message: PICK_COPY.errors.AUTH_CHANGED });
    try { onAuthClosed?.(PICK_COPY.errors.AUTH_CHANGED); } catch { /* 컨트롤러의 일이다 */ }
  }
  function close(info) {
    if (!dialog) return;
    const d = dialog;
    dialog = null; ui = null; gen += 1; roomIdentity = null; confirmClear = false;
    try { offAuth?.(); } catch { /* 이미 풀렸다 */ }
    offAuth = null;
    const a = arena;
    arena = null;
    a?.close();
    // 다음 계정이나 다음 열기에 앞 후보 원문과 기준표가 남지 않는다
    ({ scope, domain, texts, snap, note } = roomFresh());
    try { if (typeof d.close === 'function') d.close(); } catch { /* 이미 닫혔다 */ }
    d.remove();
    try { onClose?.(info && info.authChanged ? info : undefined); } catch { /* 컨트롤러의 일이다 */ }
  }
  return { open, close: () => close(), isOpen: () => !!dialog };
}
