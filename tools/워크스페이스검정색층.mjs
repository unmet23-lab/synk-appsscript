#!/usr/bin/env node
// 워크스페이스 안쪽 화면 검정 색 층 만들기(2026-12-06 유호님 「검정을 고르면 안쪽 탭까지 모두 검정」).
// 회사 서버가 싣는 안쪽 모듈 CSS를 읽어 색에 관한 선언(글자 · 바탕 · 테두리 · 그림자 · 아이콘 · 색 변수 · color-scheme)만 다시 적고,
// 한 범위(검정 테마의 안쪽 판 · 교사 전용 셸 · 떠 있는 내 수업 판 · 워크스페이스 위 공용 창) 안에 중첩 규칙으로 넣는다.
// 결과는 workspace-jelly.css의 표시 사이에 들어간다. 새 정적 파일을 만들지 않는다(회사 서버 판의 파일 목록을 건드리지 않는다).
//   node tools/워크스페이스검정색층.mjs          → 다시 만들어 쓴다
//   node tools/워크스페이스검정색층.mjs --check  → 지금 파일이 최신인지 본다(다르면 1로 끝난다)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'docs/마케팅/온라인마케팅지도/engagement/company/public');
const TARGET = path.join(PUB, 'workspace-jelly.css');
export const BEGIN = '/* ── 검정 안쪽 색 층: tools/워크스페이스검정색층.mjs가 만든다. 손으로 고치지 않는다 ── */';
export const END = '/* ── 검정 안쪽 색 층 끝 ── */';
// 오프라인 학원의 교사 전용 셸과 떠 있는 내 수업 판은 2026-12-16에 걷어 내 범위에서 뺐다
export const SCOPE = 'html[data-lobby-theme="night"] :is(.synk-workspace:not([data-view="home"]):not([data-view="members"]) .workspace-main,body:has(.synk-workspace) [id="overlay"]:not(:has(.org-sheet)))';

// 홈(사무실) · 사람 · 입구 · 메신저 겉 · 이미 검정을 따로 짠 파일은 빼고, 페이지가 싣는 순서대로 읽는다
// 12-13: 클라이언트 틀(workspace-client.css)은 제 토큰으로 검정과 흰 판을 함께 짜서 뺀다
// 12-18: ACADEMY 강사 화면(shift-trainers.css)도 클라이언트 틀의 --cl-* 토큰만 쓰고 글쇠 색 두 줄은 두 테마를 직접 나눠 적어 뺀다
//        (다시 적으면 흰 기본 단추 위 글쇠 표시를 흰 글자로 바꿔 검정 테마에서 보이지 않게 된다)
const SKIP_FILES = new Set(['workspace-lobby.css', 'workspace-jelly.css', 'workspace-client.css', 'member-organization.css', 'marin-home.css', 'path-cases.css', 'shift-trainers.css']);
const readLf = full => fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');

// CB10: 속성 순서 · ?v= 쿼리 · 닫는 슬래시에 흔들리지 않게 link를 읽고, @import도 원본에서 직접 따라간다. 빠진 파일이 있으면 조용히 넘기지 않고 멈춘다
export function sourceFiles(pubDir = PUB) {
  const html = readLf(path.join(pubDir, 'index.html'));
  const order = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?stylesheet["']?/i.test(tag)) continue;
    const href = /\bhref\s*=\s*["']\/([^"'?#]+\.css)(?:[?#][^"']*)?["']/i.exec(tag);
    if (href) order.push(href[1]);
  }
  const out = [], visiting = new Set();
  const add = name => {
    if (SKIP_FILES.has(name) || out.includes(name) || visiting.has(name)) return;
    const full = path.join(pubDir, name);
    if (!fs.existsSync(full)) throw new Error(`원본 CSS를 찾을 수 없다: ${name}`);
    visiting.add(name);
    const src = stripComments(readLf(full));
    for (const imp of src.matchAll(/@import\s+(?:url\(\s*)?["']\/([^"'?#]+\.css)(?:[?#][^"']*)?["']\s*\)?[^;]*;/gi)) add(imp[1]);
    visiting.delete(name);
    out.push(name);
  };
  for (const name of order) add(name);
  if (!out.length) throw new Error('index.html에서 읽을 CSS 목록이 비어 있다');
  return out;
}

// ── CSS 읽기 ──
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
function parseBlocks(src) {
  let i = 0;
  const readUntilBrace = () => { let j = i, q = null, d = 0; for (; j < src.length; j++) { const c = src[j]; if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') d--; else if ((c === '{' || c === ';' || c === '}') && d === 0) break; } return j; };
  const readBody = () => { let j = i, q = null, depth = 1; for (; j < src.length; j++) { const c = src[j]; if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) break; } } return j; };
  const walk = () => {
    const out = [];
    while (i < src.length) {
      const j = readUntilBrace();
      if (j >= src.length) { i = src.length; break; }
      const head = src.slice(i, j).trim();
      if (src[j] === '}') { i = j + 1; return out; }
      if (src[j] === ';') { i = j + 1; continue; }
      i = j + 1;
      if (/^@(media|supports|container)\b/.test(head)) { out.push({ type: 'at', head, children: walk() }); continue; }
      if (head.startsWith('@')) { const e = readBody(); i = e + 1; continue; }
      const e = readBody(); const body = src.slice(i, e); i = e + 1;
      if (body.includes('{')) continue;
      out.push({ type: 'rule', sel: head, body });
    }
    return out;
  };
  return walk();
}
const splitTop = (s, sep) => { const out = []; let d = 0, q = null, cur = ''; for (let k = 0; k < s.length; k++) { const c = s[k]; if (q) { cur += c; if (c === '\\') { cur += s[++k] ?? ''; } else if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; if (c === sep && d === 0) { out.push(cur); cur = ''; continue; } cur += c; } if (cur.trim()) out.push(cur); return out.map(x => x.trim()).filter(Boolean); };
const splitSpaces = s => { const out = []; let d = 0, q = null, cur = ''; for (const c of s) { if (q) { cur += c; if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; if (c === '(') d++; if (c === ')') d--; if (/\s/.test(c) && d === 0) { if (cur) out.push(cur); cur = ''; continue; } cur += c; } if (cur) out.push(cur); return out; };

// ── 색 ──
const NAMED = { white: [255, 255, 255], black: [0, 0, 0] };
const hexRgb = h => { h = h.replace('#', ''); if (h.length <= 4) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16)).concat(h.length === 8 ? [parseInt(h.slice(6, 8), 16) / 255] : []); };
const toHex = rgb => '#' + rgb.slice(0, 3).map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();
const fmt = (rgb, a) => a === undefined || a >= 1 ? toHex(rgb) : `rgba(${rgb.slice(0, 3).map(v => Math.round(v)).join(',')},${a === 0 ? '0' : String(+a.toFixed(3)).replace(/^0\./, '.')})`;
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const lstar = rgb => { const y = lum(rgb); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
const rgbToHsl = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; };
const hslToRgb = ([h, s, l]) => { if (!s) return [l * 255, l * 255, l * 255]; const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }; const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; };
const mix = (a, b, t) => a.map((v, k) => v * t + b[k] * (1 - t));
// 12-13 클라이언트 틀의 검정 판(#0a0a0a 바탕, 무채색 회색)에 맞춰 푸른 기 없는 회색으로 옮긴다
export const SURFACE = hexRgb('121212'), SUBTLE = hexRgb('1A1A1A');
const neutral = rgb => Math.max(...rgb.slice(0, 3)) - Math.min(...rgb.slice(0, 3)) <= 18;
// 밝기 뒤집기(무채색): 흰 판 → 흑요석 판, 먹 글 → 미색 글. 가운데 회색도 순서를 지킨 채 옮긴다
const NEUTRAL_MAP = [[100, '121212'], [97.5, '161616'], [96, '1A1A1A'], [93, '202020'], [88, '2A2A2A'], [80, '3A3A3A'], [70, '555555'], [58, '8A8A8A'], [46, 'A3A3A3'], [32, 'C9C9C9'], [12, 'F5F5F5'], [0, 'FAFAFA']].map(([l, h]) => [l, hexRgb(h)]);
const mapNeutral = rgb => { const L = lstar(rgb); for (let k = 0; k < NEUTRAL_MAP.length - 1; k++) { const [l1, c1] = NEUTRAL_MAP[k], [l2, c2] = NEUTRAL_MAP[k + 1]; if (L <= l1 && L >= l2) return mix(c1, c2, (L - l2) / (l1 - l2 || 1)); } return L > 100 ? NEUTRAL_MAP[0][1] : NEUTRAL_MAP.at(-1)[1]; };
const lighten = (rgb, min = 4.6, against = SUBTLE) => { let [h, s, l] = rgbToHsl(rgb); s = Math.min(s, 0.85); let out = hslToRgb([h, s, l]); while (contrast(out, against) < min && l < 0.95) { l += 0.02; out = hslToRgb([h, s, l]); } return out; };
const isYellow = rgb => { const [h, s, l] = rgbToHsl(rgb); return h > 0.09 && h < 0.18 && s > 0.6 && l > 0.45 && l < 0.8; };

// role: fg(글 · 아이콘) | bg(바탕) | line(테두리 · 초점선) | shadow
export function mapColor(rgb, a, role, opts = {}) {
  const alpha = a === undefined ? 1 : a;
  // CB7: 완전히 투명한 색(알파 0)은 보이는 색으로 올리지 않고 그대로 둔다
  if (alpha === 0) return fmt(rgb, 0);
  if (opts.keepExact) return fmt(rgb, a);
  if (role === 'auto') role = (a === undefined || a >= 1) && !neutral(rgb) && rgbToHsl(rgb)[2] < 0.78 && contrast(rgb, SUBTLE) < 3 ? 'fg' : 'bg';
  if (neutral(rgb)) {
    const L = lstar(rgb);
    if (opts.keepNeutral) return fmt(rgb, a);
    if (alpha < 1) {
      if (role === 'shadow') return L < 50 ? fmt(rgb, a) : fmt([255, 255, 255], Math.min(alpha, 0.08));
      if (L < 50) {
        if (role === 'fg') return fmt([245, 245, 245], Math.max(alpha, 0.72));
        if (role === 'bg' && alpha >= 0.3) return fmt([0, 0, 0], Math.max(alpha, 0.5));
        return fmt([255, 255, 255], Math.min(alpha * 1.25, 0.5));
      }
      if (role === 'fg') return fmt([20, 20, 20], Math.max(alpha, 0.72));
      if (role === 'bg') return alpha >= 0.5 ? fmt([18, 18, 18], alpha) : fmt([255, 255, 255], Math.max(alpha * 0.2, 0.03));
      return fmt([255, 255, 255], Math.min(Math.max(alpha * 0.3, 0.08), 0.2));
    }
    if (role === 'shadow') return L < 50 ? fmt(rgb) : fmt([255, 255, 255], 0.08);
    // 먹 주 단추는 밤에 흰 단추가 된다(12-13 클라이언트 틀의 검정 판 약속, 노랑은 배지에만 남긴다), 그 위 글은 먹
    if (opts.yellow) { if (role === 'fg') return '#0A0A0A'; if (L < 25) return L < 12 ? '#FFFFFF' : '#E8E8E8'; }
    if (opts.keepDark && (role === 'fg' ? L > 80 : L < 20)) return fmt(rgb);
    let out = mapNeutral(rgb);
    if (role === 'fg' && L < 50 && contrast(out, SUBTLE) < 4.5) out = lighten(out, 4.5);
    return fmt(out);
  }
  if (isYellow(rgb) && lstar(rgb) > 70) return fmt(rgb, a);
  const [h, s, l] = rgbToHsl(rgb);
  if (alpha < 1) {
    if (role === 'shadow') return fmt(rgb, a);
    if (role === 'fg' || role === 'line') return l < 0.55 ? fmt(lighten(rgb, 3), Math.min(alpha * 1.3, 1)) : fmt(rgb, a);
    return fmt(rgb, Math.min(alpha * 1.4, 0.4));
  }
  // CB6: 밝은 파스텔(l >= 0.78) 판 · 선도 어두운 판에 그 색을 조금 탄 톤으로 낮춰 흰 글 대비를 지킨다
  if (l >= (role === 'bg' ? 0.78 : 0.88)) {
    const vivid = hslToRgb([h, Math.min(1, s), 0.55]);
    if (role === 'fg') return fmt(lighten(rgb, 6.5));
    return fmt(mix(vivid, SURFACE, role === 'line' ? 0.42 : 0.2));
  }
  if (role === 'fg' || role === 'line') return contrast(rgb, SUBTLE) < (role === 'fg' ? 4.5 : 3) ? fmt(lighten(rgb, role === 'fg' ? 6.5 : 3.2)) : fmt(rgb);
  if (role === 'shadow') return fmt(rgb);
  return l < 0.2 && s < 0.5 ? fmt(mapNeutral(rgb)) : fmt(rgb);
}

const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*\)|(?<![-\w])(?:white|black)(?![-\w])/g;
// CB1 · GA3 · CA2: var(...) 자리표시자(\u0000)와 RGB 채널 %는 거절하고, 알파 %는 0~1 숫자로 환산한다
export const parseColor = tok => {
  if (tok.startsWith('#')) { const v = hexRgb(tok); if ([3, 4, 6, 8].includes(tok.length - 1) && v.every(n => !Number.isNaN(n))) return { rgb: v.slice(0, 3), a: v[3] }; return null; }
  if (NAMED[tok]) return { rgb: NAMED[tok] };
  const m = /^rgba?\(([^)]*)\)$/.exec(tok); if (!m) return null;
  if (/[\u0000]|\bvar\b/i.test(m[1])) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;
  if (parts.slice(0, 3).some(p => p.includes('%'))) return null;
  const rgb = parts.slice(0, 3).map(Number);
  if (rgb.some(n => !Number.isFinite(n))) return null;
  let a;
  if (parts[3] !== undefined) {
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)%?$/.test(parts[3])) return null;
    a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : Number(parts[3]);
    if (!Number.isFinite(a)) return null;
  }
  return { rgb, a };
};
// var(...) 안의 대체값은 건드리지 않는다(변수가 먼저 풀린다)
export function mapValue(value, role, opts) {
  const holes = []; let out = '';
  for (let k = 0; k < value.length; k++) {
    if (value.startsWith('var(', k)) { let d = 0, j = k; for (; j < value.length; j++) { if (value[j] === '(') d++; else if (value[j] === ')' && !--d) break; } holes.push(value.slice(k, j + 1)); out += `\u0000${holes.length - 1}\u0000`; k = j; continue; }
    out += value[k];
  }
  out = out.replace(/url\((["']?)(data:[^)]*?)\1\)/g, (all, q, data) => `url(${q}${data.replace(/(%23|#)([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g, (x, p, hex) => p + mapColor(hexRgb(hex), undefined, 'fg', opts).slice(1))}${q})`);
  out = out.replace(/url\([^)]*\)/g, m => { holes.push(m); return `\u0000${holes.length - 1}\u0000`; });
  out = out.replace(COLOR_RE, tok => { const c = parseColor(tok); return c ? mapColor(c.rgb, c.a, role, opts) : tok; });
  return out.replace(/\u0000(\d+)\u0000/g, (x, n) => holes[n]);
}
const hasColor = v => { const bare = v.replace(/var\((?:[^()]|\([^()]*\))*\)/g, ''); COLOR_RE.lastIndex = 0; return COLOR_RE.test(bare) || /%23[0-9a-fA-F]{3,6}/.test(bare); };
const varRefs = v => [...v.matchAll(/var\(\s*(--[\w-]+)/g)].map(m => m[1]);

// ── 선언 고르기 ──
const IMAGE_TOKEN = /^(?:url\(|(?:repeating-)?(?:linear|radial|conic)-gradient\(|image-set\(|-webkit-image-set\(|none$)/;
const COLOR_TOKEN = /^(?:#[0-9a-fA-F]{3,8}|rgba?\(.*\)|hsla?\(.*\)|color-mix\(.*\)|transparent|currentColor|currentcolor|white|black|inherit|initial|unset|revert)$/i;
// GB3 · CB3: --sw-control · --yellow 같은 색 변수가 w\b에 걸리지 않도록, -w / -bw / width / radius / size만 굵기 변수로 뺀다
const WIDTH_VAR_RE = /(?:width|radius|size|-(?:w|bw|thickness))\b/i;
function backgroundParts(value, imageVars) {
  if (/^(inherit|initial|unset|revert|none)$/i.test(value.trim())) return { color: /none/i.test(value) ? 'transparent' : value.trim(), image: /none/i.test(value) ? 'none' : value.trim() };
  const layers = splitTop(value, ','); const images = []; let color = 'transparent';
  layers.forEach((layer, k) => {
    let img = 'none';
    for (const tok of splitSpaces(layer)) {
      const v = /^var\((--[\w-]+)/.exec(tok);
      if (IMAGE_TOKEN.test(tok) || (v && imageVars.has(v[1]))) img = tok;
      else if (k === layers.length - 1 && (COLOR_TOKEN.test(tok) || (v && !imageVars.has(v[1])))) color = tok;
    }
    images.push(img);
  });
  return { color, image: images.join(',') };
}
const LONG = new Set(['color', 'background-color', 'background-image', 'outline-color', 'box-shadow', 'text-shadow', 'fill', 'stroke', 'caret-color', 'text-decoration-color', 'accent-color', '-webkit-text-fill-color', 'border-color', 'scrollbar-color', 'column-rule-color', 'text-emphasis-color']);
const roleOf = prop => /^(color|fill|stroke|caret-color|-webkit-text-fill-color|text-decoration-color|text-emphasis-color|accent-color)$/.test(prop) ? 'fg' : /shadow/.test(prop) ? 'shadow' : /^background/.test(prop) ? 'bg' : 'line';
// CB8 · r2 GA1 · CA1: 글자/바탕 역할 분류 — 명백한 바탕과 글자/표시점(dot·led·mark)을 먼저 가르고, 전경(fill·stroke·color)에도 쓰이는 색 변수는 fg로 밝힌다
export function classifyVarRole(prop, usedBg = false, usedFg = false) {
  const n = prop.toLowerCase();
  if (/shadow/.test(n)) return 'shadow';
  if (/(?:^|-)(?:bg|surface|paper|canvas|wash|backdrop)(?:-|$)/.test(n)) return 'bg';
  if (/(?:^|-)(?:ink|text|fg|label|icon|chev|arrow|grip|dot|led|mark)(?:-|$)/.test(n)) return 'fg';
  if (/(?:^|-)(?:line|border|hair|rule|ring|outline|stroke)(?:-|$)/.test(n)) return 'line';
  if (usedBg && !usedFg) return 'bg';
  if (/(?:^|-)(?:fill|back|tint|glass|soft|panel|card|chip|pill|base|track)(?:-|$)/.test(n)) return 'bg';
  if (usedFg) return 'fg';
  if (/(?:^|-)(?:color|title|muted|link|alert|danger|warn|ok|due|good|error|success|info|coral|green|red|blue)(?:-|$)/.test(n)) return 'fg';
  return 'auto';
}
function colorDecls(body, ctx) {
  const out = [];
  for (const raw of splitTop(body, ';')) {
    const c = raw.indexOf(':'); if (c < 0) continue;
    const prop = raw.slice(0, c).trim(); let value = raw.slice(c + 1).trim(); const imp = /!important$/i.test(value) ? ' !important' : ''; value = value.replace(/\s*!important$/i, '');
    const lower = prop.toLowerCase();
    if (lower.startsWith('--')) { if (ctx.colorVars.has(prop) && !/^--(ws|lobby)-/.test(prop)) out.push([prop, value, imp, 'var']); continue; }
    // GA2: 날짜 입력 등에 직접 박힌 color-scheme:light는 검정 테마에서 color-scheme:dark로 덮어 달력 아이콘이 보이게 한다
    if (lower === 'color-scheme' && /^light$/i.test(value)) { out.push(['color-scheme', 'dark', imp, 'scheme']); continue; }
    if (lower === 'background') { const p = backgroundParts(value, ctx.imageVars); out.push(['background-color', p.color, imp, 'bg'], ['background-image', p.image, imp, 'bg']); continue; }
    let m;
    if ((m = /^border(-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?$/.exec(lower))) { const tok = splitSpaces(value).find(t => COLOR_TOKEN.test(t) || (/^var\(/.test(t) && !WIDTH_VAR_RE.test(t))) || 'currentColor'; out.push([`border${m[1] || ''}-color`, tok, imp, 'line']); continue; }
    if (/^border(-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?-color$/.test(lower)) { out.push([lower, value, imp, 'line']); continue; }
    if (lower === 'outline') { const tok = splitSpaces(value).find(t => COLOR_TOKEN.test(t) || (/^var\(/.test(t) && !WIDTH_VAR_RE.test(t))) || 'currentColor'; out.push(['outline-color', tok, imp, 'line']); continue; }
    if (lower === 'text-decoration') { const tok = splitSpaces(value).find(t => COLOR_TOKEN.test(t) || (/^var\(/.test(t) && !WIDTH_VAR_RE.test(t))); if (tok) out.push(['text-decoration-color', tok, imp, 'fg']); continue; }
    if (LONG.has(lower)) out.push([lower, value, imp, roleOf(lower)]);
  }
  return out;
}

// ── 선택자 옮기기 ──
const ANCESTOR = /^(?::root|html|body|#app|\.app-shell\.synk-workspace|\.synk-workspace\.app-shell|\.app-shell|\.synk-workspace|\.workspace-body|\.workspace-main(?:\.main)?|main#main|#main)(?=\s|$)/;
const OUTSIDE = /\.auth-|\.synk-id-login|\.synk-confirm|\.boot-|\.boot-shell|\.pulse-lounge|data-lobby-theme|\.next-home|\.wj-|\.ws-side|\.ws-tab(?:bar)?\b|\.ws-tools-drawer|\.ws-subnav|#toast|\.org-sheet|\.org-|data-view="(?:home|members)"/;
const PRIMARY = /primary|[-.]cta\b|is-main|main-action|\.st-go\b|\.mt-pill(?![-\w])|\[data-client="new"\]|submit|send-button|is-primary/i;
// GB4 · 학생 카드/요약 판: 어두운 바탕용 로고 미리보기(.src-art.is-dark), 어두운 요약 판(.st-stat), 유채색 카드 기본 흰 글(.st-hc)은 어둠을 지킨다
const KEEP_DARK = /media|video|player|frame|letterbox|thumb|poster|lightbox|viewer|tooltip|toast|scrim|backdrop|island|is-dark|src-art|st-stat|\.st-hc(?=$|[\s.:[])/i;
const INNER_BASE = '.synk-workspace:not([data-view="home"]):not([data-view="members"]) .workspace-main';
const OVERLAY_BASE = 'body:has(.synk-workspace) #overlay:not(:has(.org-sheet))';
export const OVERLAY = `html[data-lobby-theme="night"] ${OVERLAY_BASE}`;
// CB2: #overlay 바로 뒤에 붙은 클래스·가상요소는 공백 없이 이어 붙이고, #overlay-close 같은 다른 id는 건드리지 않는다
export function moveSelector(sel) {
  if (OUTSIDE.test(sel)) return null;
  let s = sel.trim().replace(/^(?::root|html|body)\s+(?=[#:])/, '');
  const ov = /^#overlay(?=$|[\s>+~.:[#])([\s\S]*)$/.exec(s);
  if (ov) return { outer: `${OVERLAY}${ov[1]}`, subject: s };
  const is = /^:is\(([^()]*)\)\s+(.+)$/.exec(s);
  if (is && /#overlay|\.synk-workspace/.test(is[1])) {
    const args = splitTop(is[1], ',').map(a => a === '#overlay' ? OVERLAY_BASE : a.startsWith('.synk-workspace ') ? `${INNER_BASE} ${a.slice(16)}` : null);
    if (args.includes(null)) return null;
    return { outer: `html[data-lobby-theme="night"] :is(${args.join(',')}) ${is[2]}`, subject: is[2] };
  }
  if (/#overlay(?=$|[\s>+~.:[#])/.test(s)) return null;
  for (;;) { const m = ANCESTOR.exec(s); if (!m) break; s = s.slice(m[0].length).replace(/^\s*>\s*|^\s+/, ''); }
  if (/^(?::root|html|body)\b/.test(s)) return null;
  if (/^\.synk-workspace\b/.test(s) || /^\.app-shell\b/.test(s)) return null;
  return { nested: s, subject: s };
}
// CA6: CSS Nesting Level 1(Chrome 112~119 · Safari 16.5~17.1) 호환을 위해 태그/전체 선택자로 시작하는 중첩 선택자 앞에 & 를 붙인다
const nestSafe = s => /^[a-zA-Z*]/.test(s) ? `& ${s}` : s;
const subjectOf = sel => { const last = sel.split(/\s*[ >+~]\s*(?![^()]*\))/).pop() || '&'; const names = last.replace(/::?[\w-]+(\([^)]*\))?/g, '').replace(/\[[^\]]*\]/g, '').match(/[.#]?[\w-]+/g); return names && names.length ? names : ['&']; };

function emitFile(name, ctx) {
  const src = stripComments(readLf(path.join(ctx.pubDir, name)));
  const nested = [], overlay = [];
  const rules = (blocks, wrap) => {
    for (const b of blocks) {
      if (b.type === 'at') { rules(b.children, [...wrap, b.head]); continue; }
      const decls = colorDecls(b.body, ctx); if (!decls.length) continue;
      const moved = splitTop(b.sel, ',').map(moveSelector).filter(Boolean); if (!moved.length) continue;
      const inner = moved.filter(m => m.nested !== undefined), outer = moved.filter(m => m.outer !== undefined);
      const rootOnly = inner.some(m => m.nested === '');
      const bgDecls = decls.filter(d => d[3] === 'bg');
      const fgDecls = decls.filter(d => d[3] === 'fg');
      const keepDark = KEEP_DARK.test(b.sel);
      // GB2 · CA2: 바탕이 유지되는 색(노랑 · 진한 색 단추 · 유지되는 색 변수 var(--wfb-yellow) 등)이면 그 위 글자도 유지한다
      const bgKept = bgDecls.some(([, v]) => {
        if (/--ws-(cta|decide)\b|--wj-solid|--wj-c\b|--ws-(lab|shift|pulse|path)\b/.test(v)) return true;
        if (varRefs(v).some(vr => ctx.keptBgVars.has(vr))) return true;
        const bare = v.replace(/var\((?:[^()]|\([^()]*\))*\)/g, ''); let kept = false;
        for (const tok of bare.match(COLOR_RE) || []) { const c = parseColor(tok); if (!c || (c.a !== undefined && c.a < 0.6)) continue; const L = lstar(c.rgb); if ((isYellow(c.rgb) && L > 70) || (!neutral(c.rgb) && rgbToHsl(c.rgb)[2] < 0.78)) kept = true; if (neutral(c.rgb) && keepDark && L < 20) kept = true; }
        return kept;
      });
      const subjects = moved.map(m => subjectOf(m.subject));
      const yellow = PRIMARY.test(b.sel) && !keepDark && bgDecls.some(([, v]) => (v.replace(/var\((?:[^()]|\([^()]*\))*\)/g, '').match(COLOR_RE) || []).some(tok => { const c = parseColor(tok); return c && (c.a === undefined || c.a >= 0.9) && neutral(c.rgb) && lstar(c.rgb) < 25; }));
      const inheritParentInk = /\.mt-pill-arrow\b/.test(b.sel);
      const isClassOrId = c => c.startsWith('.') || c.startsWith('#');
      const mapped = [];
      for (const [prop, value, imp, role] of decls) {
        if (role === 'scheme') { mapped.push([prop, `${prop}:${value}${imp}`, role]); continue; }
        if (inheritParentInk && prop === 'color') { mapped.push([prop, `color:currentColor${imp}`, role]); continue; }
        if (inheritParentInk && prop === 'background-color') { mapped.push([prop, `background-color:rgba(0,0,0,.10)${imp}`, role]); continue; }
        let r = role === 'bg' && /scrollbar/.test(b.sel) ? 'line' : role;
        if (role === 'var') r = ctx.varRoles.get(prop) || classifyVarRole(prop);
        // GA1 · GB1 · CA1: 밝은 노랑/호박 바탕 변수 위에만 쓰이는 어두운 글자 변수(--st-warn-ink 등)는 밝히지 않고 원색을 지킨다
        const keepExact = role === 'var' && ctx.keptBrightInkVars.has(prop);
        const opts = { keepDark, keepNeutral: r === 'fg' && bgKept, keepExact, yellow };
        const v = hasColor(value) ? mapValue(value, r, opts) : value;
        const key = role === 'var' ? prop : prop.replace(/^border-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?-color$/, 'border-color');
        if (v !== value) {
          for (const sub of subjects) for (const c of sub) if (isClassOrId(c)) ctx.changed.add(key + '|' + c);
          mapped.push([prop, `${prop}:${v}${imp}`, role]);
          continue;
        }
        if (ctx.pass === 2 && (role === 'var' || (value !== 'inherit' && subjects.some(sub => sub.some(c => isClassOrId(c) && ctx.changed.has(key + '|' + c)))))) {
          mapped.push([prop, `${prop}:${v}${imp}`, role]);
        }
      }
      if (!mapped.length) continue;
      // 12-13: 같은 규칙에 바탕과 글자가 함께 있으면(상태 배지처럼 옅은 판 위의 같은 색 글) 옮긴 둘끼리도 4.5:1을 지킨다.
      // 글자는 검정 판(SUBTLE)에 견줘 밝혔으니, 그 규칙의 판이 더 밝으면 글자를 그 판에 견줘 한 번 더 밝힌다
      const bgOut = mapped.find(x => x[0] === 'background-color'), fgOut = mapped.find(x => x[0] === 'color');
      if (bgOut && fgOut) {
        const solid = txt => { const m = /^[\w-]+:([^;!]+?)(\s*!important)?$/.exec(txt); const c = m && parseColor(m[1].trim()); return c && (c.a === undefined || c.a >= 0.99) ? c.rgb : null; };
        const bgC = solid(bgOut[1]), fgC = solid(fgOut[1]);
        if (bgC && fgC && lstar(fgC) > lstar(bgC) && contrast(fgC, bgC) < 4.5) fgOut[1] = fgOut[1].replace(/^(color:)[^;!]+/, `$1${fmt(lighten(fgC, 4.6, bgC))}`);
      }
      const put = (list, sels, txt) => { if (!sels.length || !txt) return; const body = `${sels.join(',')}{${txt}}`; list.push(wrap.length ? wrap.map(w => w + '{').join('') + body + '}'.repeat(wrap.length) : body); };
      const fullText = mapped.map(x => x[1]).join(';');
      const nonRootInner = inner.filter(m => m.nested !== '').map(m => nestSafe(m.nested));
      // CB9: :root/body 규칙에 색 변수와 일반 색 선언이 섞여 있어도 색 변수 몫은 &에 반드시 내보낸다
      if (rootOnly) {
        const varText = mapped.filter(x => x[2] === 'var').map(x => x[1]).join(';');
        if (varText) put(nested, ['&'], varText);
      }
      put(nested, nonRootInner, fullText);
      put(overlay, outer.map(m => m.outer), fullText);
    }
  };
  rules(parseBlocks(src), []);
  return { nested, overlay };
}

export function build(pubDir = PUB) {
  const files = sourceFiles(pubDir);
  const ctx = {
    pubDir,
    colorVars: new Set(), imageVars: new Set(), varDefs: new Map(),
    varUsedBg: new Set(), varUsedFg: new Set(), varRoles: new Map(),
    keptBgVars: new Set(), keptBrightBgVars: new Set(), keptBrightInkVars: new Set()
  };
  const parsed = new Map(), varAliases = new Map();
  for (const name of files) {
    const src = stripComments(readLf(path.join(pubDir, name)));
    const blocks = parseBlocks(src);
    parsed.set(name, blocks);
    for (const m of src.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
      const k = m[1], v = m[2].trim();
      if (hasColor(v) || /url\(|gradient\(/.test(v)) { ctx.colorVars.add(k); ctx.varDefs.set(k, v); }
      if (/url\(|gradient\(/.test(v)) ctx.imageVars.add(k);
      for (const vr of varRefs(v)) {
        let set = varAliases.get(k);
        if (!set) { set = new Set(); varAliases.set(k, set); }
        set.add(vr);
      }
    }
  }
  // 0차 패스: 각 색 변수가 바탕과 글자(fill·stroke 포함) 어디에서 쓰이는지 모으고, 변수 별칭(--mm-brand: var(--mm-shift) 등)까지 따라 전파한다
  const scanUsage = blocks => {
    for (const b of blocks) {
      if (b.type === 'at') { scanUsage(b.children); continue; }
      for (const [, val, , role] of colorDecls(b.body, ctx)) {
        if (role === 'bg') for (const vr of varRefs(val)) ctx.varUsedBg.add(vr);
        if (role === 'fg') for (const vr of varRefs(val)) ctx.varUsedFg.add(vr);
      }
    }
  };
  for (const blocks of parsed.values()) scanUsage(blocks);
  const propagateUsage = set => {
    const queue = [...set];
    while (queue.length) {
      const k = queue.pop();
      for (const target of varAliases.get(k) || []) if (!set.has(target)) { set.add(target); queue.push(target); }
    }
  };
  propagateUsage(ctx.varUsedBg);
  propagateUsage(ctx.varUsedFg);
  for (const [k, raw] of ctx.varDefs) {
    const role = classifyVarRole(k, ctx.varUsedBg.has(k), ctx.varUsedFg.has(k));
    ctx.varRoles.set(k, role);
    if ((role === 'bg' || role === 'auto') && !/^--(ws|lobby)-/.test(k)) {
      const bare = raw.replace(/var\((?:[^()]|\([^()]*\))*\)/g, '');
      for (const tok of bare.match(COLOR_RE) || []) {
        const c = parseColor(tok); if (!c || (c.a !== undefined && c.a < 0.6)) continue;
        const keptYellow = isYellow(c.rgb) && lstar(c.rgb) > 70;
        const keptColored = !neutral(c.rgb) && rgbToHsl(c.rgb)[2] < 0.78;
        if (keptYellow || keptColored) {
          ctx.keptBgVars.add(k);
          if (lum(c.rgb) >= 0.30) ctx.keptBrightBgVars.add(k);
        }
      }
    }
  }
  // 밝은 유지 바탕(예: --st-warn-1/2) 위에만 쓰이는 어두운 글자 변수(--st-warn-ink 등) 식별
  const inkOnBright = new Set(), inkElsewhere = new Set();
  const scanInkOnBright = blocks => {
    for (const b of blocks) {
      if (b.type === 'at') { scanInkOnBright(b.children); continue; }
      const ds = colorDecls(b.body, ctx);
      const hasBrightBg = ds.some(d => d[3] === 'bg' && varRefs(d[1]).some(vr => ctx.keptBrightBgVars.has(vr)));
      for (const [, val, , role] of ds) {
        if (role !== 'fg') continue;
        for (const vr of varRefs(val)) (hasBrightBg ? inkOnBright : inkElsewhere).add(vr);
      }
    }
  };
  for (const blocks of parsed.values()) scanInkOnBright(blocks);
  for (const vr of inkOnBright) if (!inkElsewhere.has(vr)) ctx.keptBrightInkVars.add(vr);

  ctx.changed = new Set(); ctx.pass = 1;
  for (const name of files) emitFile(name, ctx);
  ctx.pass = 2;
  const nested = [], overlay = [];
  for (const name of files) { const r = emitFile(name, ctx); if (r.nested.length) nested.push(`/* ${name} */`, ...r.nested); overlay.push(...r.overlay); }
  return `${BEGIN}\n${SCOPE}{\n${nested.join('\n')}\n}\n${overlay.join('\n')}\n${END}`;
}

// CB11 · r2 GA4: 표식 앞뒤의 줄끝은 원문 그대로 보존하고 새로 넣는 색 층의 줄끝만 대상 파일에 맞춘다
export function apply(css, block) {
  const a = css.indexOf(BEGIN), b = css.indexOf(END);
  if (a >= 0 && b > a) {
    const inside = css.slice(a, b + END.length);
    const eol = inside.includes('\r\n') || (!inside.includes('\n') && css.includes('\r\n')) ? '\r\n' : '\n';
    const nextBlock = block.replace(/\r\n/g, '\n');
    return css.slice(0, a) + (eol === '\r\n' ? nextBlock.replace(/\n/g, '\r\n') : nextBlock) + css.slice(b + END.length);
  }
  throw new Error('workspace-jelly.css에 검정 안쪽 색 층 표시가 없다');
}

// GB5: 생성을 먼저 끝낸 뒤 대상을 읽어 다른 작업의 표식 밖 수정이 덮어씌워지는 창을 최소화한다
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const block = build();
  const css = fs.readFileSync(TARGET, 'utf8'), next = apply(css, block);
  if (process.argv.includes('--check')) { if (next !== css) { console.error('검정 안쪽 색 층이 원본 CSS와 다르다. node tools/워크스페이스검정색층.mjs로 다시 만든다.'); process.exit(1); } console.log('검정 안쪽 색 층 최신'); }
  else { fs.writeFileSync(TARGET, next); console.log(`검정 안쪽 색 층 ${Math.round(Buffer.byteLength(block) / 1024)}KB를 적었다`); }
}
