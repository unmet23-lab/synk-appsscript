#!/usr/bin/env node
'use strict';
/**
 * 인포그래픽 SVG 틀 — 네이버 클립(9:16, 1080×1920)과 짝꿍 블로그 인포그래픽 카드에 글자와 수치만 채워 쓰는 OFL 벡터 틀 6종.
 *
 *   node tools/lib/인포그래픽SVG틀.js --목록
 *   node tools/lib/인포그래픽SVG틀.js --굽기 <id> --데이터 <json파일|인라인JSON> --밖 <out.svg|out.png> [--슬러그 <slug>] [--빈칸허용]
 *   node tools/lib/인포그래픽SVG틀.js --검사 <파일.svg> [--슬러그 <slug>] [--폰트필수]
 *
 * 원본 틀(docs/디자인/SNS키트/svg틀/*.svg)은 가볍게 두고, 굽기 때 `/* SYNK_SUIT_FONT_SLOT *\/` 자리에
 * tools/lib/브랜드폰트.js의 OFL SUIT Variable(base64 woff2)을 심는다. 검사기는 심은 woff2의 SHA-256을 정본 지문과 대조하고,
 * Adobe Fonts 흔적 · 바깥 서체와 자산 주소 · 실행 요소(<script> · on* 속성 · javascript:) · 짝이 안 맞는 XML을 막는다.
 * 안전영역: 상단 바(y<220) · 하단 설명/버튼(y>1560) · 우측 좋아요/댓글(x>950)을 피한다. 정적 검사는 글자 폭을 어림하고,
 * PNG 굽기는 크롬에서 실제 getBBox()로 한 번 더 잰다.
 * data-fit="<폭>"이 달린 글 칸은 넘칠 듯하면 글자 크기를 최대 30%까지 줄여 맞춘다(data-fit-min="<px>"이 있으면 그 크기까지 줄이고 남으면 「…」).
 * PNG 굽기 페이지는 CSP로 모든 페이지 JS를 막고, 안전영역은 viewBox 좌표(1080×1920)로 재서 축소 굽기(540×960 등)도 같은 한계로 본다.
 *
 * 종료 코드: 0 통과 · 1 검사 실패 · 2 인자 오류
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const TEMPLATE_DIR = path.join(ROOT, 'docs', '디자인', 'SNS키트', 'svg틀');
const TEMPLATE_IDS = ['before_after', 'three_step', 'metric_card', 'checklist', 'compare_table', 'cta_destination'];
/** 틀의 data-safe-zone(64,220,950,1560)과 같은 값이다. */
const CLIP_SAFE_ZONE = { left: 64, top: 220, right: 950, bottom: 1560, width: 1080, height: 1920 };
/** 검사 한계: 정적 검사는 기준선(y)과 어림 폭으로, 렌더 검사는 실제 글자 상자로 본다. */
const SAFE_ZONE_LIMITS = { minX: 48, maxX: 960, minTop: 200, maxBaseline: CLIP_SAFE_ZONE.bottom, maxBottom: 1575 };
const ADOBE_FONT_RE = /use\.typekit\.net|p\.typekit\.net|fonts\.adobe\.com|typekit|adobe\s*clean|myriad\s*pro|source\s*han|acumin/i;
const FONT_SLOT = '/* SYNK_SUIT_FONT_SLOT */';
/** 사용자가 채우지 않고 굽기가 계산해 채우는 칸. */
const COMPUTED_TOKENS = { metric_card: ['beforeBarWidth', 'afterBarWidth', 'beforeStrikeWidth'] };
const METRIC_BAR = { max: 760, min: 90, fallbackBefore: 300 };
const FIT_MIN_SCALE = 0.7;
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  process.env.SYNK_CHROMIUM_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);

function escapeXml(str) {
  return String(str ?? '')
    // XML 1.0이 받지 않는 제어문자 · 짝 없는 서로게이트는 지우고, 탭 · 줄바꿈은 한 칸 띄어쓰기로 편다(한 줄 <text> 칸이다).
    .replace(/[\t\n\r]+/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFE\uFFFF]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const TOKEN_RE = /\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g;
function tokensOf(text) { return [...new Set([...String(text).matchAll(TOKEN_RE)].map((m) => m[1]))]; }
function templatePath(id) { return path.join(TEMPLATE_DIR, `${id}.svg`); }
function checkId(id) {
  if (!TEMPLATE_IDS.includes(id)) throw new Error(`모르는 틀: ${id} (가능: ${TEMPLATE_IDS.join(', ')})`);
}
const computedOf = (id) => COMPUTED_TOKENS[id] || [];

function listTemplates() {
  return TEMPLATE_IDS.map((id) => {
    const file = templatePath(id);
    const exists = fs.existsSync(file);
    const all = exists ? tokensOf(fs.readFileSync(file, 'utf8')) : [];
    return {
      id, file, relPath: path.relative(ROOT, file).split(path.sep).join('/'), exists,
      tokens: all.filter((k) => !computedOf(id).includes(k)),
      computedTokens: all.filter((k) => computedOf(id).includes(k)),
    };
  });
}

function loadTemplate(id) {
  checkId(id);
  return fs.readFileSync(templatePath(id), 'utf8').replace(/^\uFEFF/, '');
}

/* ── 글자 폭 어림(SUIT Variable 실측: 한글 0.874em · 소문자 0.49~0.55em · 대문자 0.68~0.72em) ── */

function charEm(ch) {
  const c = ch.codePointAt(0);
  if (c === 0x20 || c === 0xa0) return 0.24;
  if ((c >= 0x1100 && c <= 0x11ff) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef)) return 0.88;
  if (c > 0xffff) return 1.0; // 이모지 등
  if (/[A-Z]/.test(ch)) return 0.72;
  if (/[0-9]/.test(ch)) return 0.62;
  if (/[a-z]/.test(ch)) return 0.58;
  if (/[%@#&mwMW]/.test(ch)) return 0.8;
  return 0.45;
}

/** 한 줄 글의 어림 폭(px). letterSpacing은 글자마다 더한다. */
function estimateTextWidth(text, fontSize, letterSpacing = 0) {
  const chars = [...String(text ?? '')];
  return chars.reduce((s, ch) => s + charEm(ch) * fontSize + letterSpacing, 0);
}

/* ── XML 읽기 ─────────────────────────────────────────── */

const 이름엔티티 = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&', nbsp: '\u00a0' };
/** XML 숫자 · 이름 엔티티와 CSS 역슬래시 이스케이프를 푼다(우회 검사용). */
function decodeEntities(s) {
  return String(s ?? '')
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => { const n = parseInt(h, 16); return n <= 0x10ffff ? String.fromCodePoint(n) : ''; })
    .replace(/&#(\d+);?/g, (_, d) => { const n = Number(d); return n <= 0x10ffff ? String.fromCodePoint(n) : ''; })
    .replace(/&([a-z]+);/gi, (m, n) => (이름엔티티[n.toLowerCase()] !== undefined ? 이름엔티티[n.toLowerCase()] : m));
}
function decodeCssEscapes(s) {
  return String(s ?? '').replace(/\\([0-9a-f]{1,6})\s?/gi, (_, h) => { const n = parseInt(h, 16); return n && n <= 0x10ffff ? String.fromCodePoint(n) : ''; }).replace(/\\(.)/g, '$1');
}
const 풀기 = (s) => decodeCssEscapes(decodeEntities(s));

const 데이터주소 = /data:[a-z0-9.+-]+\/[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,[A-Za-z0-9+/=%._~-]*/gi;
const 지우기 = (s) => s.replace(/[^\n]/g, ' ');

/** 주석 · CDATA · 처리지시 · DOCTYPE을 같은 길이 공백으로 지운 뼈대(글자 위치 보존). <style> 본문은 parseXml이 태그를 읽으며 지운다. */
function xmlSkeleton(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, 지우기)
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, 지우기)
    .replace(/<\?[\s\S]*?\?>/g, 지우기)
    .replace(/<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>/gi, 지우기);
}

const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
function attrMap(attrs) {
  const o = {};
  for (const m of String(attrs || '').matchAll(ATTR_RE)) o[m[1]] = m[2] !== undefined ? m[2] : m[3];
  return o;
}

const XML_NAME_RE = /^[A-Za-z_:][\w:.-]*$/;
const 빈칸 = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r';

/**
 * 태그 하나를 글자 단위로 읽는다(상태 기계). 따옴표("…" · '…') 안의 > 에서 끊기지 않는다.
 * 반환: { closing, name, attrList: [{ name, value }], self, end } 또는 { error }
 */
function scanTag(s, i) {
  let j = i + 1;
  const closing = s[j] === '/';
  if (closing) j += 1;
  const nameStart = j;
  while (j < s.length && /[\w:.-]/.test(s[j])) j += 1;
  const name = s.slice(nameStart, j);
  if (!name || !XML_NAME_RE.test(name)) return { error: `${i}번째 글자 「${s.slice(i, i + 24).replace(/\s+/g, ' ')}」가 태그 꼴이 아님` };
  const attrList = [];
  for (;;) {
    const before = j;
    while (j < s.length && 빈칸(s[j])) j += 1;
    if (j >= s.length) return { error: `<${name}> 태그가 닫히지 않고 글이 끝남` };
    if (s[j] === '>') return { closing, name, attrList, self: false, end: j + 1 };
    if (s[j] === '/' && s[j + 1] === '>') return { closing, name, attrList, self: true, end: j + 2 };
    if (j === before) return { error: `<${name}> 태그 안 ${j}번째 글자 「${s.slice(j, j + 16)}」 — 속성 사이에 빈칸이 없음` };
    const an = j;
    while (j < s.length && !빈칸(s[j]) && !'=/>"\'<'.includes(s[j])) j += 1;
    const attrName = s.slice(an, j);
    if (!attrName || !XML_NAME_RE.test(attrName)) return { error: `<${name}> 태그 안 ${an}번째 글자 「${s.slice(an, an + 16)}」가 속성 꼴이 아님` };
    while (j < s.length && 빈칸(s[j])) j += 1;
    if (s[j] !== '=') return { error: `<${name}>의 ${attrName} 속성에 값(="…")이 없음` };
    j += 1;
    while (j < s.length && 빈칸(s[j])) j += 1;
    const q = s[j];
    if (q !== '"' && q !== "'") return { error: `<${name}>의 ${attrName} 속성값이 따옴표로 감싸이지 않음` };
    const close = s.indexOf(q, j + 1);
    if (close < 0) return { error: `<${name}>의 ${attrName} 속성값 따옴표가 닫히지 않음` };
    const value = s.slice(j + 1, close);
    if (value.includes('<')) return { error: `<${name}>의 ${attrName} 속성값 안에 맨 < 가 있음` };
    attrList.push({ name: attrName, value });
    j = close + 1;
  }
}

/**
 * 여는 · 닫는 태그 짝을 맞춘다(따옴표를 아는 글자 단위 토크나이저).
 * 같은 태그의 중복 속성, 뿌리 요소가 둘 이상이거나 뿌리 바깥의 글 · 요소도 문제로 잡는다.
 * 반환: { tags, problems, skeleton, roots }
 */
function parseXml(text) {
  let skeleton = xmlSkeleton(text);
  const tags = [];
  const problems = [];
  const stack = [];
  const roots = [];
  let i = 0;
  let last = 0;
  const 뿌리밖글 = (from, to) => {
    if (stack.length) return false;
    const t = skeleton.slice(from, to);
    if (/\S/.test(t)) { problems.push(`뿌리 요소 바깥의 글 「${t.trim().slice(0, 24)}」`); return true; }
    return false;
  };
  while ((i = skeleton.indexOf('<', i)) !== -1) {
    if (뿌리밖글(last, i)) break;
    const m = scanTag(skeleton, i);
    if (m.error) { problems.push(m.error); break; }
    const { closing, name, attrList, self, end } = m;
    if (closing) {
      if (attrList.length || self) { problems.push(`</${name}> 닫는 태그에 속성이 붙음`); break; }
      const top = stack.pop();
      if (!top || top.name !== name) { problems.push(`</${name}>의 짝이 안 맞음(열려 있는 것: ${top ? `<${top.name}>` : '없음'})`); break; }
      top.closeIndex = i;
      tags.push({ type: 'close', name, index: i, end });
    } else {
      const seen = new Set();
      const dup = attrList.find((a) => (seen.has(a.name) ? true : (seen.add(a.name), false)));
      if (dup) { problems.push(`<${name}>에 ${dup.name} 속성이 두 번 있음`); break; }
      if (!stack.length) {
        roots.push(name);
        if (roots.length > 1) { problems.push(`뿌리 요소가 둘 이상(<${roots[0]}> 다음에 <${name}>) — 정확히 하나의 <svg>여야 함`); break; }
      }
      const attr = {};
      for (const a of attrList) attr[a.name] = a.value;
      const tag = { type: self ? 'self' : 'open', name, attrs: attrList.map((a) => ` ${a.name}="${a.value}"`).join(''), attrList, attr, index: i, end, parent: stack[stack.length - 1] || null };
      tags.push(tag);
      if (!self) {
        stack.push(tag);
        // <style> 본문은 CSS다(> 결합자 등). 짝 닫는 태그까지 같은 길이 공백으로 지운다.
        if (name.toLowerCase() === 'style') {
          const re = /<\/style\s*>/gi;
          re.lastIndex = end;
          const c = re.exec(skeleton);
          if (c) skeleton = skeleton.slice(0, end) + 지우기(skeleton.slice(end, c.index)) + skeleton.slice(c.index);
        }
      }
    }
    i = end;
    last = end;
  }
  if (!problems.length) 뿌리밖글(last, skeleton.length);
  if (!problems.length && stack.length) problems.push(`닫히지 않은 태그: ${stack.map((t) => `<${t.name}>`).join(', ')}`);
  const amp = /&(?!(?:[A-Za-z][\w.-]*|#\d+|#x[0-9A-Fa-f]+);)/.exec(skeleton);
  if (amp) problems.push(`${amp.index}번째 글자의 맨 「&」(엔티티가 아님)`);
  return { tags, problems, skeleton, roots };
}

const 직접글 = (skeleton, tag) => decodeEntities(skeleton.slice(tag.end, skeleton.indexOf('<', tag.end) < 0 ? undefined : skeleton.indexOf('<', tag.end)));
const 첫수 = (v) => { if (v == null) return null; const n = parseFloat(String(v).trim().split(/[\s,]+/)[0]); return Number.isFinite(n) ? n : null; };
function 물려받기(tag, name) {
  for (let t = tag; t; t = t.parent) if (t.attr && t.attr[name] !== undefined) return t.attr[name];
  return undefined;
}
const 장식인가 = (tag) => { for (let t = tag; t; t = t.parent) if (t.attr && t.attr['data-zone'] === 'chrome') return true; return false; };

/** <text>/<tspan>의 기준선 · 어림 폭을 안전영역과 견준다. data-zone="chrome"(자신 또는 감싼 요소)은 장식이라 뺀다. */
function safeZoneBreaches(parsed) {
  const L = SAFE_ZONE_LIMITS;
  const out = [];
  for (const tag of parsed.tags) {
    if (tag.type === 'close' || (tag.name !== 'text' && tag.name !== 'tspan') || 장식인가(tag)) continue;
    const x = 첫수(tag.attr.x);
    const y = 첫수(tag.attr.y);
    const fontSize = 첫수(물려받기(tag, 'font-size')) || 16;
    const spacing = 첫수(물려받기(tag, 'letter-spacing')) || 0;
    const anchor = 물려받기(tag, 'text-anchor') || 'start';
    const body = tag.type === 'self' ? '' : 직접글(parsed.skeleton, tag);
    // 채우기 전 원본 틀의 {{칸}} 자리 글은 폭을 재지 않는다(기준점만 본다).
    const w = /^\s*\{\{\s*\w+\s*\}\}\s*$/.test(body) ? 0 : estimateTextWidth(body.trim(), fontSize, spacing);
    const why = [];
    if (y !== null && y - fontSize * 0.8 < L.minTop) why.push(`y=${y} 글자 윗선 ${Math.round(y - fontSize * 0.8)} < ${L.minTop}`);
    if (y !== null && y > L.maxBaseline) why.push(`y=${y} > ${L.maxBaseline}`);
    if (x !== null) {
      const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
      const right = left + w;
      if (left < L.minX) why.push(`x=${x} 왼쪽 끝 ${Math.round(left)} < ${L.minX}`);
      if (right > L.maxX) why.push(`x=${x} 예상 오른쪽 끝 ${Math.round(right)} > ${L.maxX}`);
    }
    if (why.length) out.push({ tag: tag.name, x, y, why: why.join(', '), text: body.trim().slice(0, 40) });
  }
  return out;
}

/* ── 검사 ─────────────────────────────────────────────── */

let 정본지문 = null;
function suitFingerprint() {
  if (!정본지문) 정본지문 = require('./브랜드폰트.js').지문;
  return 정본지문;
}

/** <style> 본문들(원문 기준). */
function styleBodies(text) { return [...text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)].map((m) => m[1]); }

/** @font-face의 data:font/woff2를 풀어 SUIT Variable 정본 지문과 맞는지 본다. */
function embeddedSuitFontCheck(styles) {
  let found = 0;
  for (const css of styles) {
    const bare = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    for (const m of bare.matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
      const block = 풀기(m[1]);
      if (!/font-family\s*:\s*['"]?SUIT Variable['"]?/i.test(block)) continue;
      const d = /data:font\/woff2;base64,([A-Za-z0-9+/=]+)/.exec(block);
      if (!d) continue;
      found += 1;
      const hash = crypto.createHash('sha256').update(Buffer.from(d[1], 'base64')).digest('hex');
      if (hash === suitFingerprint()) return { ok: true, found };
    }
  }
  return { ok: false, found };
}

const 허용자산 = (target) => {
  const t = String(target || '').trim();
  return t === '' || t.startsWith('#') || /^data:font\/woff2[;,]/i.test(t) || /^data:image\/(?:png|jpe?g|webp)[;,]/i.test(t);
};

/** CSS url(...) — 따옴표 안의 ) 까지 주소로 읽는다(url("bg(1).png")). */
const CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s'"]+))\s*\)/gi;
const cssUrlTarget = (m) => (m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3] || '');

/** 그려지지 않는 그릇(정의 · 가림 · 설명). 이 안의 <text>는 화면 글이 아니다. */
const 안그리는그릇 = new Set(['defs', 'clippath', 'mask', 'pattern', 'marker', 'symbol', 'title', 'desc', 'metadata', 'style']);
function 숨김인가(tag) {
  for (let t = tag; t; t = t.parent) {
    if (안그리는그릇.has(String(t.name).toLowerCase())) return true;
    const a = t.attr || {};
    const st = String(a.style || '').replace(/\s+/g, '');
    if (a.display === 'none' || a.visibility === 'hidden' || /display:none|visibility:hidden/i.test(st)) return true;
  }
  return false;
}
/** 화면에 그려지는 <text>(바깥쪽) 글을 모은다(안쪽 <tspan> 포함, 태그는 뺀다). */
function 표시글(parsed) {
  const out = [];
  for (const t of parsed.tags) {
    if (t.type !== 'open' || t.name !== 'text' || t.closeIndex === undefined || 숨김인가(t)) continue;
    let inner = false;
    for (let p = t.parent; p; p = p.parent) if (p.name === 'text') inner = true;
    if (inner) continue;
    out.push(decodeEntities(parsed.skeleton.slice(t.end, t.closeIndex).replace(데이터주소, ' ').replace(/<[^>]*>/g, ' ')));
  }
  return out.join('\n');
}

function validateSvgTemplate(svgText, { requireEmbeddedFont = false, expectedSlug = null } = {}) {
  const errors = [];
  const warnings = [];
  const text = String(svgText || '').replace(/^﻿/, '');
  const 맨글 = text.replace(데이터주소, 'data:,');
  // 주석을 같은 길이 공백으로 지운 글. <style> · @font-face · 태그 · 속성은 이것만 본다(주석 속 가짜 <style> 우회 차단).
  const noComment = text.replace(/<!--[\s\S]*?-->/g, 지우기);
  const 맨noComment = noComment.replace(데이터주소, 'data:,');

  // 0) 바깥 스타일시트 처리 지시(<?xml-stylesheet href=…?>)는 브라우저가 바로 불러온다.
  if (/<\?xml-stylesheet\b/i.test(noComment)) errors.push('EXTERNAL_STYLESHEET_PI: <?xml-stylesheet …?> 처리 지시는 틀에 둘 수 없다');

  // 2) XML 짝 · 뿌리(따옴표를 아는 토크나이저 — 아래 실행 속성 검사도 이 결과를 쓴다)
  const parsed = parseXml(text);

  // 1) 실행 요소 · 속성. 요소는 엔티티로 만들 수 없으니(&lt;script&gt;는 그냥 글) 원문만 보고, 엔티티 우회는 속성값에서 푼다.
  //    태그 · 속성은 토크나이저 결과로 모두 보고(따옴표 안 > 뒤에 숨긴 속성까지), 짝이 깨져 중간에 멈춘 글은 정규식으로 한 번 더 본다.
  const unsafe = [];
  for (const [re, label] of [
    [/<\s*script\b/i, '<script>'], [/<\s*foreignObject\b/i, '<foreignObject>'], [/<\s*(?:iframe|embed|object|handler)\b/i, '<iframe/embed/object>'],
  ]) if (re.test(맨noComment)) unsafe.push(label);
  const JS_RE = /j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i;
  for (const t of parsed.tags) {
    if (t.type === 'close') continue;
    if (/^(?:script|foreignobject|iframe|embed|object|handler)$/i.test(t.name)) unsafe.push(`<${t.name}>`);
    for (const a of t.attrList || []) {
      if (/^on[a-z]+$/i.test(a.name)) unsafe.push(`on* 속성 「${a.name}」`);
      if (JS_RE.test(풀기(a.value.replace(데이터주소, 'data:,')))) unsafe.push('javascript: 주소');
    }
  }
  for (const m of 맨noComment.matchAll(/<[A-Za-z](?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
    const on = /\s(on[a-z]+)\s*=/i.exec(m[0]);
    if (on) unsafe.push(`on* 속성 「${on[1]}」`);
    if (JS_RE.test(풀기(m[0]))) unsafe.push('javascript: 주소');
  }
  if (styleBodies(맨noComment).some((s) => /javascript\s*:/i.test(풀기(s)))) unsafe.push('javascript: 주소');
  if (unsafe.length) errors.push(`UNSAFE_SVG_ELEMENT: 실행 요소 · 속성(${[...new Set(unsafe)].join(', ')})은 틀에 둘 수 없다`);

  if (parsed.problems.length) errors.push(`MALFORMED_XML: ${parsed.problems[0]}`);
  const root = parsed.tags.find((t) => t.type !== 'close');
  if (!root || root.name !== 'svg' || parsed.roots.length !== 1) errors.push('XML_STRUCTURE: <svg ...>...</svg> 구조가 아님');
  else {
    const vb = root.attr.viewBox;
    if (vb === undefined || vb.trim().split(/[\s,]+/).map(Number).join(' ') !== '0 0 1080 1920') errors.push(`VIEWBOX: viewBox="0 0 1080 1920"이어야 함(지금 ${vb === undefined ? '없음' : `"${vb}"`})`);
  }

  // 3) Adobe Fonts — <style> 본문 · 서체/스타일/주소 속성 · 주석만 본다(보이는 글은 서체 이름을 말해도 된다)
  const styles = styleBodies(noComment);
  const 서체속성 = ['font-family', 'font', 'style', 'href', 'xlink:href', 'src'];
  const 속성값들 = parsed.tags.filter((t) => t.attr).flatMap((t) => Object.entries(t.attr));
  const 볼곳 = [
    ...styles.map((s) => s.replace(데이터주소, 'data:,')),
    ...속성값들.filter(([k]) => 서체속성.includes(k)).map(([, v]) => v.replace(데이터주소, 'data:,')),
    ...[...text.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1]),
  ].map(풀기);
  const adobe = 볼곳.map((s) => ADOBE_FONT_RE.exec(s)).find(Boolean);
  if (adobe) errors.push(`ADOBE_FONT_FORBIDDEN: Adobe Fonts 흔적 「${adobe[0]}」 — OFL SUIT Variable만 쓴다`);

  // 4) 바깥 서체 · 자산 주소
  const 바깥 = new Set();
  if (/<link\b/i.test(맨noComment)) 바깥.add('<link>');
  const 주소값들 = [];
  for (const css of styles.map(풀기)) {
    if (/@import\b/i.test(css)) 바깥.add('@import');
    for (const m of css.matchAll(CSS_URL_RE)) 주소값들.push(['url()', cssUrlTarget(m)]);
  }
  for (const [k, raw] of 속성값들) {
    const v = 풀기(raw);
    if (['href', 'xlink:href', 'src'].includes(k)) 주소값들.push([k, v]);
    for (const m of v.matchAll(CSS_URL_RE)) 주소값들.push(['url()', cssUrlTarget(m)]);
    if (k === 'style' && /@import\b/i.test(v)) 바깥.add('@import');
  }
  for (const [label, target] of 주소값들) {
    if (허용자산(target)) continue;
    const t = target.trim();
    if (/^https?:\/\//i.test(t)) 바깥.add(`${label} http…`);
    else if (t.startsWith('//')) 바깥.add(`${label} //… 프로토콜 상대 주소`);
    else 바깥.add(`${label} 바깥 파일 「${t.slice(0, 40)}」`);
  }
  if (바깥.size) errors.push(`EXTERNAL_FONT_OR_ASSET: 바깥 서체·자산 주소(${[...바깥].join(', ')}) — 오프라인 굽기가 깨진다`);

  // 5) 심은 서체(지문 대조)
  const font = embeddedSuitFontCheck(styles);
  const embeddedSuitFont = font.ok;
  if (requireEmbeddedFont && !embeddedSuitFont) {
    errors.push(font.found
      ? 'FONT_NOT_EMBEDDED: 심은 woff2가 SUIT Variable 정본 지문(SHA-256)과 다르다'
      : 'FONT_NOT_EMBEDDED: data:font/woff2;base64 SUIT Variable이 심겨 있지 않음');
  }

  // 6) 안전영역(정적)
  if (!parsed.problems.length) for (const b of safeZoneBreaches(parsed)) errors.push(`SAFE_ZONE_BREACH: <${b.tag}> ${b.why}${b.text ? ` 「${b.text}」` : ''}`);

  // 7) 도착지: 화면에 실제로 그려지는 <text> 글에서만 synk.im/brief/<slug>를 찾는다
  //    (<defs> · 주석 · 숨긴 요소 안의 글로 검사를 통과하는 우회 차단).
  const { 주소찾기, 슬러그풀기 } = require('./첫3초무음관문.js');
  const 보이는글 = parsed.problems.length ? '' : 표시글(parsed);
  const detectedSlugs = [...new Set(주소찾기(보이는글).filter((a) => a.갈래 === 'brief' && a.슬러그).map((a) => a.슬러그))];
  if (expectedSlug) {
    const 표준 = (s) => (슬러그풀기(s) || String(s)).toLowerCase();
    const want = 표준(expectedSlug);
    const wrong = detectedSlugs.filter((s) => 표준(s) !== want);
    if (wrong.length) errors.push(`DESTINATION_SLUG_MISMATCH: 다른 편 도착지 ${wrong.map((s) => `synk.im/brief/${s}`).join(', ')} (이 편은 ${want})`);
    else if (!detectedSlugs.length) errors.push(`DESTINATION_MISSING: synk.im/brief/${want} 도착지 주소가 틀 안에 없음`);
  }
  const 남은토큰 = tokensOf(text);
  if (남은토큰.length && embeddedSuitFont) warnings.push(`UNRESOLVED_TOKENS: ${남은토큰.join(', ')}`);
  return { ok: errors.length === 0, errors, warnings, embeddedSuitFont, detectedSlugs };
}

const errorCodes = (v) => [...new Set(v.errors.map((e) => e.split(':')[0]))];

/* ── 굽기 ─────────────────────────────────────────────── */

/**
 * 수치 글에서 단위를 환산한 수를 읽는다(막대 비율용). 한국어 · 영문 단위: 억 ×1e8 · 천만 ×1e7 · 백만 ×1e6 · 만 ×1e4 · 천 ×1e3 ·
 * M ×1e6 · k/K ×1e3, 시간 ×3600 · 분 ×60 · 초/s ×1 · ms/밀리초 ×0.001(초 기준). 「1억 2천만」 · 「1분 30초」처럼
 * 큰 단위에서 작은 단위로 이어지는 묶음은 더한다. 못 읽으면 null.
 */
const 단위표 = [
  ['천만', 1e7], ['백만', 1e6], ['억', 1e8], ['만', 1e4], ['천', 1e3], ['밀리초', 1e-3], ['ms', 1e-3],
  ['M', 1e6], ['k', 1e3], ['K', 1e3], ['시간', 3600], ['분', 60], ['초', 1], ['s', 1],
];
const 수치토막 = new RegExp(String.raw`(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(${단위표.map(([u]) => (/^[A-Za-z]+$/.test(u) ? `${u}(?![A-Za-z])` : u)).join('|')})?`, 'y');
function parseMetricNumber(v) {
  const s = String(v ?? '');
  const first = /\d|\.\d/.exec(s);
  if (!first) return null;
  let i = first.index;
  let total = null;
  let lastMul = Infinity;
  for (;;) {
    수치토막.lastIndex = i;
    const m = 수치토막.exec(s);
    if (!m) break;
    const n = Number(m[1].replace(/,/g, ''));
    if (!Number.isFinite(n)) break;
    const mul = m[2] ? 단위표.find(([u]) => u === m[2])[1] : 1;
    if (total !== null && (!m[2] || mul >= lastMul)) break; // 이어지는 토막은 더 작은 단위일 때만 더한다
    total = (total || 0) + n * mul;
    if (!m[2]) break;
    lastMul = mul;
    i = 수치토막.lastIndex;
    while (i < s.length && /\s/.test(s[i])) i += 1;
    if (!/\d/.test(s[i] || '')) break;
  }
  return total !== null && Number.isFinite(total) ? total : null;
}

/** 전 · 후 수치 비율대로 막대 폭을 정한다(단위 환산 후 비교, 못 읽으면 기본 비율 300:760). */
function metricBarWidths(before, after, { max = METRIC_BAR.max, min = METRIC_BAR.min } = {}) {
  const b = parseMetricNumber(before);
  const a = parseMetricNumber(after);
  if (b === null || a === null || Math.max(a, b) <= 0) return { beforeBarWidth: METRIC_BAR.fallbackBefore, afterBarWidth: max, parsed: false };
  const top = Math.max(a, b);
  const w = (n) => Math.max(min, Math.min(max, Math.round((max * n) / top)));
  return { beforeBarWidth: w(b), afterBarWidth: w(a), parsed: true };
}

function computedData(id, data) {
  if (id !== 'metric_card') return {};
  const { beforeBarWidth, afterBarWidth } = metricBarWidths(data.metricBefore, data.metricAfter);
  // 취소선은 BEFORE 수치 글 폭에 맞춘다(72px · 굵기 700 어림, 칸 폭 560 안).
  const strike = Math.round(Math.max(40, Math.min(560, estimateTextWidth(String(data.metricBefore ?? '').trim(), 72) + 8)));
  return { beforeBarWidth: String(beforeBarWidth), afterBarWidth: String(afterBarWidth), beforeStrikeWidth: String(strike) };
}

/** 어림 폭이 fit 안에 들도록 끝을 덜어 「…」를 붙인다(끝 공백 · 문장부호는 뗀다). */
function ellipsize(text, fit, fontSize, letterSpacing = 0) {
  const chars = [...String(text)];
  if (estimateTextWidth(chars.join(''), fontSize, letterSpacing) <= fit) return chars.join('');
  while (chars.length) {
    chars.pop();
    const head = chars.join('').replace(/[\s,;:·\-–—]+$/u, '');
    if (estimateTextWidth(`${head}…`, fontSize, letterSpacing) <= fit) return `${head}…`;
  }
  return '…';
}

/**
 * data-fit="<폭>" 칸의 글이 넘칠 듯하면 font-size를 줄인다. 기본은 최대 30%까지(남는 넘침은 안전영역 검사가 잡는다).
 * data-fit-min="<px>"이 함께 달린 칸(예: compare_table 행 제목 — x=300 구분선을 넘으면 안 된다)은 그 크기까지 줄이고,
 * 그래도 넘치면 끝을 덜어 「…」로 맞춰 data-fit 폭을 절대 넘지 않게 한다.
 */
function fitTextSizes(svg) {
  return svg.replace(/<text\b([^>]*)>([^<]*)<\/text>/g, (whole, attrs, body) => {
    const a = attrMap(attrs);
    const fit = 첫수(a['data-fit']);
    const fs0 = 첫수(a['font-size']);
    if (!fit || !fs0) return whole;
    const ls = 첫수(a['letter-spacing']) || 0;
    const plain = decodeEntities(body).trim();
    const w = estimateTextWidth(plain, fs0, ls);
    if (w <= fit) return whole;
    const minPx = 첫수(a['data-fit-min']);
    const floor = minPx ? Math.min(fs0, minPx) : fs0 * FIT_MIN_SCALE;
    let next = Math.max(floor, Math.floor(((fs0 * fit) / w) * 10) / 10);
    // 글자 사이 간격은 줄지 않으니, 어림이 아직 넘치면 0.1px씩 더 줄인다(바닥까지).
    while (next - 0.1 >= floor && estimateTextWidth(plain, next, ls) > fit) next = Math.round((next - 0.1) * 10) / 10;
    let out = body;
    if (minPx && estimateTextWidth(plain, next, ls) > fit) out = escapeXml(ellipsize(plain, fit, next, ls));
    return `<text${attrs.replace(/(\sfont-size\s*=\s*["'])[^"']*(["'])/, `$1${Number(next.toFixed(1))}$2`)}>${out}</text>`;
  });
}
const fitTextSlots = fitTextSizes;

function renderSvgTemplate(id, data = {}, { embedFont = true, strict = false, fit = true } = {}) {
  const raw = loadTemplate(id);
  const filled = { ...data, ...computedData(id, data) };
  const userTokens = tokensOf(raw).filter((k) => !computedOf(id).includes(k));
  const unresolvedTokens = userTokens.filter((k) => filled[k] === undefined || filled[k] === null);
  const emptyTokens = userTokens.filter((k) => !unresolvedTokens.includes(k) && String(filled[k]).trim() === '');
  if (strict && (unresolvedTokens.length || emptyTokens.length)) {
    throw new Error(`틀 ${id}에 채우지 않은 칸: ${[...unresolvedTokens, ...emptyTokens.map((k) => `${k}(빈 글)`)].join(', ')}`);
  }
  let svg = raw.replace(TOKEN_RE, (_, k) => escapeXml(filled[k] ?? ''));
  if (fit) svg = fitTextSizes(svg);
  if (embedFont) {
    if (!svg.includes(FONT_SLOT)) throw new Error(`틀 ${id}에 서체 자리(${FONT_SLOT})가 없다`);
    const 면 = require('./브랜드폰트.js').면();
    svg = svg.replace(FONT_SLOT, () => 면);
  }
  return { id, svg, unresolvedTokens, emptyTokens, validation: validateSvgTemplate(svg, { requireEmbeddedFont: embedFont }) };
}

function sleepMs(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/** Windows에서 백신 · 색인이 잠깐 쥔 파일 때문에 rename이 실패하면 짧게 다시 해 본다. */
function renameWithRetry(from, to, { tries = 6, waitMs = 60 } = {}) {
  for (let i = 0; ; i += 1) {
    try { fs.renameSync(from, to); return; } catch (e) {
      if (i + 1 >= tries || !['EPERM', 'EBUSY', 'EACCES', 'EEXIST'].includes(e.code)) throw e;
      sleepMs(waitMs * (i + 1));
    }
  }
}

function atomicWrite(file, content) {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  try {
    fs.writeFileSync(tmp, content);
    renameWithRetry(tmp, file);
  } catch (e) {
    try { fs.rmSync(tmp, { force: true }); } catch { /* 이미 없음 */ }
    throw e;
  }
}

function findChrome() {
  return CHROME_CANDIDATES.find((p) => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

async function launchChromium() {
  const { chromium } = require('playwright');
  const exe = findChrome();
  const args = ['--disable-dev-shm-usage', '--font-render-hinting=none'];
  if (process.platform !== 'win32') args.push('--no-sandbox');
  return chromium.launch(exe ? { executablePath: exe, headless: true, args } : { headless: true, args });
}

function pngSize(buf) {
  if (buf.length < 24 || buf.toString('latin1', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const 굽기전차단 = ['XML_STRUCTURE', 'MALFORMED_XML', 'UNSAFE_SVG_ELEMENT'];

function codedError(code, message, extra = {}) {
  const e = new Error(`${code}: ${message}`);
  e.code = code;
  Object.assign(e, extra);
  return e;
}

async function renderSvgToPng(svgText, outPng, { width = 1080, height = 1920, checkSafeZone = true } = {}) {
  const pre = validateSvgTemplate(svgText);
  const block = pre.errors.filter((e) => 굽기전차단.includes(e.split(':')[0]));
  if (block.length) throw codedError(block[0].split(':')[0], block.map((e) => e.replace(/^[A-Z_]+:\s*/, '')).join(' / '), { errors: block });
  const browser = await launchChromium();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    // 바깥으로 나가는 요청은 모두 끊는다(틀은 오프라인으로 서야 한다).
    await page.route(/^(?:https?|wss?|ftp):/, (route) => route.abort());
    // CSP로 페이지 JS(<script> · onload= 등)를 원천 차단한다. 검사기를 빠져나온 실행 요소가 있어도 크롬에서 돌지 않는다.
    // (page.evaluate는 DevTools 경로라 CSP와 상관없이 잰다.)
    const csp = "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:;";
    const html = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><style>html,body{margin:0;padding:0;background:#0B0F17;}svg{display:block;width:${width}px;height:${height}px;}</style></head><body>${svgText}</body></html>`;
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(async () => {
      try { await document.fonts.load("700 40px 'SUIT Variable'", '가A1'); } catch { /* 심은 서체가 없으면 기본 글꼴로 */ }
      await document.fonts.ready;
    });
    if (checkSafeZone) {
      const L = SAFE_ZONE_LIMITS;
      const breaches = await page.evaluate((lim) => {
        const svg = document.querySelector('svg');
        const out = [];
        if (!svg) return out;
        for (const el of svg.querySelectorAll('text')) {
          if (el.closest('[data-zone="chrome"]')) continue;
          const b = el.getBBox();
          if (!b.width && !b.height) continue;
          // 글 상자를 뿌리 <svg>의 viewBox 좌표(1080×1920)로 옮긴다 — 화면 크기(540×960 등)와 상관없이 같은 한계로 본다.
          const rootInv = svg.getScreenCTM() && svg.getScreenCTM().inverse();
          const scr = el.getScreenCTM();
          const m = rootInv && scr ? rootInv.multiply(scr) : el.getCTM();
          const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
            .map(([x, y]) => (m ? [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] : [x, y]));
          const x0 = Math.min(...pts.map((p) => p[0])); const x1 = Math.max(...pts.map((p) => p[0]));
          const y0 = Math.min(...pts.map((p) => p[1])); const y1 = Math.max(...pts.map((p) => p[1]));
          const why = [];
          if (x0 < lim.minX) why.push(`왼쪽 ${Math.round(x0)} < ${lim.minX}`);
          if (x1 > lim.maxX) why.push(`오른쪽 ${Math.round(x1)} > ${lim.maxX}`);
          if (y0 < lim.minTop) why.push(`위 ${Math.round(y0)} < ${lim.minTop}`);
          if (y1 > lim.maxBottom) why.push(`아래 ${Math.round(y1)} > ${lim.maxBottom}`);
          if (why.length) out.push({ text: (el.textContent || '').trim().slice(0, 40), box: { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) }, why: why.join(', ') });
        }
        return out;
      }, L);
      if (breaches.length) {
        throw codedError('SAFE_ZONE_BREACH_RENDERED', breaches.map((b) => `「${b.text}」 ${b.why}`).join(' / '), { breaches });
      }
    }
    const buf = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } });
    const size = pngSize(buf);
    if (!size || size.width !== width || size.height !== height) throw new Error(`PNG 크기 불일치: ${size ? `${size.width}×${size.height}` : '읽지 못함'}`);
    atomicWrite(outPng, buf);
    return { outPath: outPng, width, height, bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
  } finally {
    await browser.close();
  }
}

/* ── CLI ─────────────────────────────────────────────── */

function parseCli(argv) {
  const o = { 플래그: new Set() };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--목록' || a === '--폰트필수' || a === '--빈칸허용') o.플래그.add(a.slice(2));
    else if (['--굽기', '--데이터', '--밖', '--슬러그', '--검사'].includes(a)) {
      if (argv[i + 1] === undefined) throw new Error(`${a} 뒤에 값이 필요하다`);
      o[a.slice(2)] = argv[++i];
    } else throw new Error(`모르는 인자: ${a}`);
  }
  return o;
}

function readData(arg) {
  if (!arg) return {};
  const t = /^\s*\{/.test(arg) ? arg : fs.readFileSync(arg, 'utf8');
  const v = JSON.parse(t.replace(/^\uFEFF/, ''));
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('--데이터는 JSON 객체여야 한다');
  return v;
}

async function main(argv = process.argv.slice(2)) {
  let o;
  try { o = parseCli(argv); } catch (e) { console.error(e.message); return 2; }
  if (o.플래그.has('목록')) {
    for (const t of listTemplates()) console.log(`${t.exists ? '✓' : '✗'} ${t.id}  ${t.relPath}  칸: ${t.tokens.join(', ')}`);
    return 0;
  }
  if (o.검사) {
    const v = validateSvgTemplate(fs.readFileSync(o.검사, 'utf8'), { requireEmbeddedFont: o.플래그.has('폰트필수'), expectedSlug: o.슬러그 || null });
    console.log(JSON.stringify(v, null, 2));
    return v.ok ? 0 : 1;
  }
  if (o.굽기) {
    if (!o.밖) { console.error('--밖 <out.svg|out.png>가 필요하다'); return 2; }
    let data;
    try { checkId(o.굽기); data = readData(o.데이터); } catch (e) { console.error(e.message); return 2; }
    let r;
    try { r = renderSvgTemplate(o.굽기, data, { embedFont: true, strict: !o.플래그.has('빈칸허용') }); } catch (e) {
      console.error(`${e.message} — 일부러 비워 두려면 --빈칸허용`);
      return 1;
    }
    const v = o.슬러그 ? validateSvgTemplate(r.svg, { requireEmbeddedFont: true, expectedSlug: o.슬러그 }) : r.validation;
    if (!v.ok) { console.error(JSON.stringify(v, null, 2)); return 1; }
    let result;
    try {
      if (/\.png$/i.test(o.밖)) result = await renderSvgToPng(r.svg, o.밖);
      else { atomicWrite(o.밖, r.svg); result = { outPath: o.밖, bytes: Buffer.byteLength(r.svg) }; }
    } catch (e) {
      if (e.code) { console.error(e.message); return 1; }
      throw e;
    }
    console.log(JSON.stringify({ id: r.id, ...result, unresolvedTokens: r.unresolvedTokens, emptyTokens: r.emptyTokens, warnings: v.warnings }, null, 2));
    return 0;
  }
  console.error('쓰는 법: --목록 | --굽기 <id> --데이터 <json> --밖 <파일> [--슬러그 <slug>] [--빈칸허용] | --검사 <파일.svg> [--슬러그 <slug>] [--폰트필수]');
  return 2;
}

module.exports = {
  TEMPLATE_IDS, TEMPLATE_DIR, CLIP_SAFE_ZONE, SAFE_ZONE_LIMITS, ADOBE_FONT_RE, FONT_SLOT, CHROME_CANDIDATES, COMPUTED_TOKENS, METRIC_BAR,
  escapeXml, listTemplates, loadTemplate, renderSvgTemplate, validateSvgTemplate, renderSvgToPng, errorCodes,
  estimateTextWidth, metricBarWidths, parseMetricNumber, fitTextSizes, ellipsize, decodeEntities, parseXml,
  launchChromium, findChrome, atomicWrite, renameWithRetry, pngSize, main,
};

if (require.main === module) {
  main().then((code) => { process.exitCode = code; }, (e) => { console.error(e.stack || e.message); process.exitCode = 1; });
}
