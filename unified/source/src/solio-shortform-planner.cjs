'use strict';
/*
 * 가게 숏폼 1단계 계획기. 홍보 틀 3종과 한 줄 소개, 가게 사실(메뉴명 · 가격 · 매장 특징)을 받아
 * 정확히 30fps 450프레임(15.0초) · 5~7컷(컷당 54~105프레임)의 장면 · 자막 계획을 만든다.
 * - 마스코트 외 매장 사진 1장 이상(서로 다른 SHA-256)과 가게 고유 사실 2종 이상이 없으면 INSUFFICIENT_STORE_ASSETS.
 * - 마지막 컷은 가게 색 · 가게명 · 마지막 문구로 합성하는 그래픽 끝 장면(90~105프레임)이다.
 *   주 배경(primaryVisualId)마다 최대 180프레임, 인접 2컷 같은 주 배경 금지, 컷 경계를 넘는 같은 화면 정지 120프레임 초과 금지.
 * - 자막: 줄당 14글자(그래핌) · 2줄 · 최소 36프레임 · 초당 13글자 이하. 번들 OFL 한글 글꼴의 실제 글자 폭으로
 *   비대칭 안전 영역(x 65~920 · 중심 492 · 폭 855 이하 · y 269~1428)을 계산하고, 넘으면 한 단계 줄이고 그래도 넘으면 SHORTFORM_SUBTITLE_OVERFLOW.
 *   (안전 영역 · 음량 수치의 출처는 사내 납품 검사 규격이며 제품 코드는 그 파일을 부르지 않는다)
 * - 비용: 실행을 허용하는 어댑터는 local-ffmpeg(0센트) 하나뿐이다. 정수 센트 합이 250을 넘거나 정수가 아니면 SHORTFORM_COST_LIMIT.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {hasSecret} = require('./solio-member-file.cjs');

const FPS = 30;
const TOTAL_FRAMES = 450;
const CUT_MIN = 54, CUT_MAX = 105;
const END_MIN = 90, END_MAX = 105;
const VISUAL_CAP = 180;
const FREEZE_MAX = 120;
const SAFE = Object.freeze({xMin: 65, xMax: 920, centerX: 492, maxWidth: 855, yMin: 269, yMax: 1428});
const SUB = Object.freeze({maxGraphemes: 14, maxLines: 2, minFrames: 36, maxRate: 13, sizes: [64, 54], pad: 24, lineGap: 1.3, top: 1180});
const TITLE = Object.freeze({maxGraphemes: 14, maxLines: 3, sizes: [76, 62], top: 640});
const COST_CAP_CENTS = 250;
const FONT_FILE = path.join(__dirname, '..', 'assets', 'shortform', 'SUIT-SemiBold.otf');
const HEX = /^#[0-9A-Fa-f]{6}$/;

const PRESETS = Object.freeze({
  'sf-cafe-15s': Object.freeze({label: '신메뉴 홍보', cuts: 6, fillers: ['오늘 새로 나왔어요', '한 번 맛보러 오세요', '자신 있게 준비했어요'], last: '지금 매장에서 만나요'}),
  'sf-lunch-15s': Object.freeze({label: '점심과 특가 안내', cuts: 5, fillers: ['점심에 들러 주세요', '든든한 한 끼 준비했어요', '빠르게 준비해 드려요'], last: '오늘 점심은 여기서'}),
  'sf-event-15s': Object.freeze({label: '시즌 이벤트', cuts: 7, fillers: ['이번 시즌 한정이에요', '놓치지 마세요', '함께 즐겨요', '기다리고 있을게요'], last: '기간 한정 이벤트'}),
});
const PRESET_IDS = Object.freeze(Object.keys(PRESETS));
const FACT_KEYS = Object.freeze(['menuName', 'price', 'feature']);
const FIXED_ACCENTS = Object.freeze(['#111111', '#FFFFFF', '#FFD84D', '#2F6BFF']);

const fail = (code, extra = {}) => Object.assign(new Error(code), {code}, extra);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const sha256 = v => crypto.createHash('sha256').update(v).digest('hex');
const segmenter = new Intl.Segmenter('ko', {granularity: 'grapheme'});
const graphemes = s => [...segmenter.segment(String(s))].map(x => x.segment);
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;
const clean = s => String(s ?? '').normalize('NFC').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();

/* ── 번들 글꼴의 글자 폭(OpenType cmap · hmtx) ── */
let fontCache = null;
function loadFont(file = FONT_FILE) {
  if (fontCache && fontCache.file === file) return fontCache;
  try { return (fontCache = parseFont(file)); } catch (e) { if (e && e.code === 'SHORTFORM_FONT_MISSING') throw e; throw fail('SHORTFORM_FONT_MISSING', {cause: e?.code || e?.message}); }
}
function parseFont(file) {
  const b = fs.readFileSync(file);
  const numTables = b.readUInt16BE(4);
  const tables = {};
  for (let i = 0; i < numTables; i++) { const o = 12 + i * 16; tables[b.toString('latin1', o, o + 4)] = {offset: b.readUInt32BE(o + 8), length: b.readUInt32BE(o + 12)}; }
  for (const t of ['head', 'hhea', 'hmtx', 'cmap']) if (!tables[t]) throw fail('SHORTFORM_FONT_MISSING');
  const unitsPerEm = b.readUInt16BE(tables.head.offset + 18);
  const nMetrics = b.readUInt16BE(tables.hhea.offset + 34);
  const advances = [];
  for (let i = 0; i < nMetrics; i++) advances.push(b.readUInt16BE(tables.hmtx.offset + i * 4));
  const cmap = new Map();
  const c = tables.cmap.offset, n = b.readUInt16BE(c + 2);
  let best = null;
  for (let i = 0; i < n; i++) {
    const pid = b.readUInt16BE(c + 4 + i * 8), eid = b.readUInt16BE(c + 6 + i * 8), off = b.readUInt32BE(c + 8 + i * 8);
    const fmt = b.readUInt16BE(c + off);
    if (fmt === 12 && (pid === 3 && eid === 10 || pid === 0)) best = {off: c + off, fmt};
    else if (fmt === 4 && !best && (pid === 3 && eid === 1 || pid === 0)) best = {off: c + off, fmt};
  }
  if (!best) throw fail('SHORTFORM_FONT_MISSING');
  if (best.fmt === 12) {
    const groups = b.readUInt32BE(best.off + 12);
    for (let g = 0; g < groups; g++) {
      const o = best.off + 16 + g * 12, start = b.readUInt32BE(o), end = b.readUInt32BE(o + 4), gid = b.readUInt32BE(o + 8);
      for (let cp = start; cp <= end; cp++) cmap.set(cp, gid + cp - start);
    }
  } else {
    const segX2 = b.readUInt16BE(best.off + 6), seg = segX2 / 2;
    const ends = best.off + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < seg; s++) {
      const end = b.readUInt16BE(ends + s * 2), start = b.readUInt16BE(starts + s * 2), delta = b.readInt16BE(deltas + s * 2), ro = b.readUInt16BE(ranges + s * 2);
      for (let cp = start; cp <= end && cp !== 0xffff; cp++) {
        let gid;
        if (ro === 0) gid = (cp + delta) & 0xffff;
        else { const at = ranges + s * 2 + ro + (cp - start) * 2; gid = b.readUInt16BE(at); if (gid) gid = (gid + delta) & 0xffff; }
        if (gid) cmap.set(cp, gid);
      }
    }
  }
  const advanceOf = gid => advances[Math.min(gid, advances.length - 1)] || 0;
  const notdef = advanceOf(0);
  if (!unitsPerEm || !advances.length) throw fail('SHORTFORM_FONT_MISSING');
  return {file, unitsPerEm, widthUnits: cp => (cmap.has(cp) ? advanceOf(cmap.get(cp)) : notdef), hasGlyph: cp => cmap.has(cp)};
}
/* 글자 줄 하나의 실제 폭(px) */
function textWidth(text, size, font = loadFont()) {
  let units = 0;
  for (const ch of String(text)) units += font.widthUnits(ch.codePointAt(0));
  return units * size / font.unitsPerEm;
}

/* ── 자막 줄 나누기 · 안전 영역 ── */
/* 어절 단위로 채운다(한 어절이 maxG보다 길면 그 어절만 글자에서 끊는다) */
function wordWrap(text, maxG) {
  const lines = [];
  let cur = [];
  for (const w of text.split(' ').filter(Boolean)) {
    let g = graphemes(w);
    while (g.length) {
      const room = cur.length ? maxG - cur.length - 1 : maxG;
      if (g.length <= room) { cur = cur.length ? [...cur, ' ', ...g] : g; g = []; }
      else if (!cur.length) { lines.push(g.slice(0, maxG).join('')); g = g.slice(maxG); }
      else { lines.push(cur.join('')); cur = []; }
    }
  }
  if (cur.length) lines.push(cur.join(''));
  return lines;
}
/* 글자(그래핌) 단위로 줄을 꽉 채운다(줄 머리의 띄어쓰기는 버린다) */
function graphemeWrap(text, maxG) {
  const lines = [];
  let cur = [];
  for (const g of graphemes(text)) {
    if (!cur.length && g === ' ') continue;
    cur.push(g);
    if (cur.length === maxG) { lines.push(cur.join('').trimEnd()); cur = []; }
  }
  if (cur.length && cur.join('').trim()) lines.push(cur.join('').trimEnd());
  return lines;
}
/* 줄당 maxG 글자, 최대 maxLines 줄. 어절에서 먼저 끊고, 줄 수가 넘치면 글자 단위로 채운다. 그래도 넘치면 null */
function wrapLines(text, maxG, maxLines) {
  const t = clean(text);
  if (!t) return null;
  const byWord = wordWrap(t, maxG);
  if (byWord.length && byWord.length <= maxLines) return byWord;
  const byGrapheme = graphemeWrap(t, maxG);
  return byGrapheme.length && byGrapheme.length <= maxLines ? byGrapheme : null;
}
/* 글상자 하나를 안전 영역에 맞춘다. sizes 차례로 줄여 보고 그래도 넘으면 SHORTFORM_SUBTITLE_OVERFLOW.
 * narrow가 켜지면(가게명 제목) 줄당 글자 수도 줄여 가며 넓은 글자를 여러 줄로 나눠 본다 */
/* 번들 글꼴에 없는 글자(이모지 · 전각 숫자 등)는 렌더하면 빈 네모가 되므로 자막에 쓰지 않는다(띄어쓰기 · 제어 · ZWJ는 뺀다) */
const ZWJ = 0x200d;
const glyphExempt = ch => ch.codePointAt(0) === ZWJ || /^[\s\p{Cc}]$/u.test(ch);
const glyphsOk = (text, font = loadFont()) => [...String(text)].every(ch => glyphExempt(ch) || font.hasGlyph(ch.codePointAt(0)));
function assertGlyphs(text) { if (!glyphsOk(text)) throw fail('SHORTFORM_SUBTITLE_OVERFLOW'); }
/* 글꼴에 있는 글자로만 된 그래핌만 남긴다(브리프 이모지 걸러내기) */
const supportedOnly = text => clean(graphemes(clean(text)).filter(g => glyphsOk(g)).join(''));
function fitBox(text, {maxGraphemes, maxLines, sizes, top}, pad = SUB.pad, narrow = false) {
  assertGlyphs(clean(text));
  const total = graphemes(clean(text)).length;
  const minG = narrow ? Math.min(maxGraphemes, Math.max(1, Math.ceil(total / maxLines))) : maxGraphemes;
  for (const size of sizes) {
    for (let g = maxGraphemes; g >= minG; g--) {
      const lines = wrapLines(text, g, maxLines);
      if (!lines) continue;
      const w = Math.ceil(Math.max(...lines.map(l => textWidth(l, size)))) + pad * 2;
      const h = Math.ceil(lines.length * size * SUB.lineGap) + pad * 2;
      const x = Math.round(SAFE.centerX - w / 2), y = top;
      if (w <= SAFE.maxWidth && x >= SAFE.xMin && x + w <= SAFE.xMax && y >= SAFE.yMin && y + h <= SAFE.yMax) return {lines, fontSize: size, box: {x, y, w, h}};
    }
  }
  throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
}
const fitCaption = text => fitBox(text, SUB);
const fitTitle = text => fitBox(text, TITLE, SUB.pad, true);
const fits = text => { try { fitCaption(text); return true; } catch { return false; } };
/* 그 자막을 읽기에 필요한 최소 프레임(보이는 띄어쓰기를 포함한 초당 13글자 · 최소 36프레임). 줄 목록은 join('')으로 넘긴다 */
const captionMinFrames = text => Math.max(SUB.minFrames, CUT_MIN, Math.ceil(graphemes(clean(text)).length * FPS / SUB.maxRate));

/* ── 비용 ── */
const ADAPTERS = Object.freeze({
  'local-ffmpeg': Object.freeze({cents: 0, enabled: true}),
  'creatify-api': Object.freeze({cents: 120, enabled: false}),
  'heygen-api': Object.freeze({cents: 95, enabled: false}),
});
const adapterOf = id => (typeof id === 'string' && Object.hasOwn(ADAPTERS, id) ? ADAPTERS[id] : null);
function estimateAdapter(id) { const a = adapterOf(id); if (!a) throw fail('VALUE'); return {adapter: id, cents: a.cents, enabled: a.enabled}; }
function assertAdapter(id) { const a = adapterOf(id); if (!a) throw fail('VALUE'); if (!a.enabled || a.cents !== 0) throw fail('ADAPTER_DISABLED'); return a; }
function assertCost(totalCents) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0 || totalCents > COST_CAP_CENTS) throw fail('SHORTFORM_COST_LIMIT');
  return totalCents;
}
/* 실행 하나의 누적 센트에 이번 비용을 더한다(둘 다 0 이상의 안전한 정수여야 하고, 더한 값도 같은 상한을 넘으면 막는다) */
const nonNegInt = x => Number.isSafeInteger(x) && x >= 0;
function addCost(totalCents, cents) {
  if (!nonNegInt(totalCents) || !nonNegInt(cents)) throw fail('SHORTFORM_COST_LIMIT');
  return assertCost(assertCost(totalCents) + cents);
}

/* ── 가게 색 · 이름(브랜딩 키트 공개 읽기 계약) ── */
/* office-features.snapshot(a, { feature: 'branding', departmentId })의 답에서 읽는 칸은 이것뿐이다 */
const BRAND_KIT_READ_KEYS = Object.freeze(['ok', 'feature', 'departmentId', 'activeKit.v', 'activeKit.id', 'activeKit.readId', 'activeKit.departmentId', 'activeKit.brandName',
  'activeKit.palette.primary', 'activeKit.palette.secondary', 'activeKit.palette.accent', 'activeKit.confirmedAt', 'activeKit.updatedAt']);
const brandNameOf = raw => {
  if (typeof raw !== 'string' || hasSecret(raw)) return null;
  const name = clean(raw);
  return name && graphemes(name).length <= 40 && !hasSecret(name) ? name : null;
};
function brandFromKit(res, departmentId) {
  if (typeof departmentId !== 'string' || !departmentId) return null;
  if (!isObj(res) || res.ok !== true || res.feature !== 'branding' || res.departmentId !== departmentId) return null;
  const k = res.activeKit;
  if (!isObj(k) || k.v !== 1 || typeof k.id !== 'string' || !k.id.trim().length || typeof k.readId !== 'string' || !k.readId.trim().length || !isObj(k.palette)) return null;
  if (k.departmentId !== undefined && (typeof k.departmentId !== 'string' || k.departmentId !== departmentId)) return null;
  const name = brandNameOf(k.brandName);
  if (!name) return null;
  if (typeof k.palette.primary !== 'string' || typeof k.palette.secondary !== 'string' || !HEX.test(k.palette.primary) || !HEX.test(k.palette.secondary)) return null;
  if (!Number.isSafeInteger(k.confirmedAt) || k.confirmedAt <= 0 || !Number.isSafeInteger(k.updatedAt) || k.updatedAt <= 0) return null;
  return {source: 'brand_kit', kitId: k.id, kitVersion: k.updatedAt, brandName: name, primary: k.palette.primary.toUpperCase(), secondary: k.palette.secondary.toUpperCase(),
    accent: typeof k.palette.accent === 'string' && HEX.test(k.palette.accent) ? k.palette.accent.toUpperCase() : null};
}
async function readBrandKit(snapshot, account, departmentId) {
  if (typeof snapshot !== 'function') return null;
  let res;
  try { res = await snapshot(account, {feature: 'branding', departmentId}); } catch { return null; }
  return brandFromKit(res, departmentId);
}
/* 직접 입력: 가게명 1~40자 · 색 2개(글꼴은 번들 한글 글꼴 고정) */
function brandFromManual(m) {
  if (!isObj(m) || !Object.keys(m).every(k => ['brandName', 'primary', 'secondary'].includes(k))) return null;
  const name = brandNameOf(m.brandName);
  if (!name) return null;
  if (typeof m.primary !== 'string' || typeof m.secondary !== 'string' || !HEX.test(m.primary) || !HEX.test(m.secondary)) return null;
  return {source: 'manual', kitId: null, kitVersion: null, brandName: name, primary: m.primary.toUpperCase(), secondary: m.secondary.toUpperCase(), accent: null};
}
const accentChoices = brand => [...new Set([brand?.primary, brand?.secondary, brand?.accent, ...FIXED_ACCENTS].filter(c => HEX.test(c || '')).map(c => c.toUpperCase()))];

/* ── 가게 사실 · 소개 ── */
/* 사실 하나는 자막 2줄(fitCaption)에 들어가야 한다(최대 28글자) */
function checkFacts(raw) {
  if (!isObj(raw) || !Object.keys(raw).every(k => FACT_KEYS.includes(k))) throw fail('VALUE');
  const facts = {};
  for (const k of FACT_KEYS) {
    if (raw[k] === undefined || raw[k] === null) continue;
    if (typeof raw[k] !== 'string') throw fail('VALUE');
    if (hasSecret(raw[k])) throw fail('SECRET_IN_BRIEF');
    const v = clean(raw[k]);
    if (hasSecret(v)) throw fail('SECRET_IN_BRIEF');
    if (graphemes(v).length > SUB.maxGraphemes * SUB.maxLines) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
    if (graphemes(v.replace(/ /g, '')).length < 2) continue;
    fitCaption(v);
    facts[k] = v;
  }
  return facts;
}
function checkBrief(brief) {
  if (typeof brief !== 'string') throw fail('VALUE');
  if (hasSecret(brief)) throw fail('SECRET_IN_BRIEF');
  const v = clean(brief);
  if (!v || [...v].length > 300) throw fail('VALUE');
  if (hasSecret(v)) throw fail('SECRET_IN_BRIEF');
  return v;
}
/* 숫자 토큰 중간(1,5|00 · 1.|5)에서 자르지 않는다 */
const DIGIT = /^[0-9０-９]$/, NUM_JOIN = /^[.,．，]$/;
const midNumber = (g, n) => n > 0 && n < g.length && (
  (DIGIT.test(g[n - 1]) && (DIGIT.test(g[n]) || (NUM_JOIN.test(g[n]) && DIGIT.test(g[n + 1] || '')))) ||
  (NUM_JOIN.test(g[n - 1]) && DIGIT.test(g[n - 2] || '') && DIGIT.test(g[n])));
/* 앞 조각이 숫자(배수)로 끝나고 뒤 조각이 숫자 · 금액 단위로 이어지면 금액 중간이다(1만 | 5천원 · 5천 | 원) */
const NUM_TAIL = /\d(?:[.,]\d+)*[십백천만억]?$/, NUM_HEAD = /^(?:\d|[.,]\d|원|만 ?원|천 ?원|백 ?원|%|달러|엔|유로)/;
const midAmount = (head, tail) => NUM_TAIL.test(head) && NUM_HEAD.test(tail);
/* 잘려 나가는 뒷부분에 있으면 앞부분만 보여 줄 때 뜻이 뒤집히는 말(부정 · 종료 · 예외) */
const NEGATION = /종료|마감|불가|제외|아닙|없습|안 |끝났|중단|취소/;
/* fitCaption을 통과하는 가장 긴 앞부분(maxG글자 안)과 잘려 나간 뒷부분. 어절 경계를 먼저 보고(금액 중간이면 그 숫자 어절까지 뺀다),
 * 없으면 숫자 · 금액 중간을 피해 글자에서 자른다. 없으면 text '' */
function safePrefix(text, maxG = SUB.maxGraphemes * SUB.maxLines) {
  const t = clean(text);
  const ok = s => !!s && graphemes(s).length <= maxG && fits(s);
  if (ok(t)) return {text: t, cut: ''};
  const words = t.split(' ');
  const rest = pre => clean(t.slice(pre.length));
  for (let n = words.length - 1; n >= 1; n--) {
    let m = n;
    while (m >= 1 && midAmount(words[m - 1], words[m])) m--;
    if (m < 1) continue;
    const s = words.slice(0, m).join(' ');
    if (ok(s)) return {text: s, cut: rest(s)};
  }
  const g = graphemes(t);
  for (let n = Math.min(g.length - 1, maxG); n >= 1; n--) {
    if (midNumber(g, n) || midAmount(g.slice(0, n).join('').trimEnd(), g.slice(n).join('').trimStart())) continue;
    const s = g.slice(0, n).join('').trim();
    if (ok(s)) return {text: s, cut: rest(s)};
  }
  return {text: '', cut: t};
}
/* 잘린 뒷부분이 뜻을 뒤집으면(부정 · 종료 · 예외) null */
const safeCut = (text, maxG) => { const r = safePrefix(text, maxG); return r.cut && NEGATION.test(r.cut + ' ') ? null : r.text; };
const HOOK_FALLBACK = '새 소식을 전해요';
/* 소개의 첫 줄 · 첫 문장을 첫 자막으로(자막 2줄에 들어가는 가장 긴 앞부분). 글꼴에 없는 글자(이모지)는 거르고,
 * 잘라 쓰면 뜻이 뒤집히는 소개는 메뉴명(없으면 일반 안내)으로 대신한다 */
function hookOf(brief, facts = {}) {
  const firstLine = String(brief ?? '').split(/\r\n|\r|\n|\u2028|\u2029/).map(supportedOnly).find(Boolean) || '';
  const first = clean(firstLine.split(/(?<=[.!?。])\s/)[0]) || firstLine;
  const hook = safeCut(first);
  if (hook !== null) return hook;
  const name = typeof facts?.menuName === 'string' ? clean(facts.menuName) : '';
  return name && fits(name) ? name : HOOK_FALLBACK;
}
const factCaption = (k, v) => v;
/* 사실 찾기: 띄어쓰기 · 숫자 사이 쉼표를 지우고(4,500=4500 · 딸기 라떼=딸기라떼) 숫자 경계를 본다(1,500원 안의 500원은 아니다) */
const factNorm = s => halfwidth(clean(s)).replace(/\s+/g, '').replace(/(?<=\d),(?=\d)/g, '');
function factIn(text, fact) {
  const t = factNorm(text), f = factNorm(fact);
  if (!f) return false;
  const numStart = /^\d/.test(f), numEnd = /\d$/.test(f);
  for (let i = t.indexOf(f); i !== -1; i = t.indexOf(f, i + 1)) {
    if (numStart && i > 0 && (/\d/.test(t[i - 1]) || (/[.,]/.test(t[i - 1]) && /\d/.test(t[i - 2] || '')))) continue;
    const j = i + f.length;
    if (numEnd && j < t.length && (/\d/.test(t[j]) || (/[.,]/.test(t[j]) && /\d/.test(t[j + 1] || '')))) continue;
    return true;
  }
  return false;
}
/* 자막 글에 들어 있는 가게 사실 열쇠 */
const matchedFactKeys = (text, facts) => FACT_KEYS.filter(k => typeof facts?.[k] === 'string' && facts[k] && factIn(text, facts[k]));

/* ── 숫자 확인(AI 문구 · 직접 쓴 글) ── */
const halfwidth = s => String(s ?? '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  .replace(/．/g, '.').replace(/，/g, ',').replace(/％/g, '%');
/* 숫자 + (배수)(화폐) 또는 %. 배수는 십 · 백 · 천 · 만 · 억과 그 겹침(백만 · 천만 · 십만), 화폐는 원 · 달러 · 엔 · 유로 */
const NUM_RE = /(\d+(?:[.,]\d+)*)(?: ?((?:[십백천]?만|[백천]|억)(?: ?(?:원|달러|엔|유로))?|원|달러|엔|유로|%))?/g;
const MULTIPLIERS = ['만', '천', '억'];
const MULT_VAL = Object.freeze({십: 10, 백: 100, 천: 1000, 만: 1e4, 억: 1e8});
const round2 = v => String(Math.round(v * 100) / 100);
/* 숫자 토큰: num(천 단위 쉼표만 지운 원문 · 소수점 유지), unit(붙은 배수 · 화폐), parts(날짜 · 나열 표기의 구성 정수),
 * amount(배수를 곱한 정규 금액 "50000원" · 화폐 없는 배수는 원으로 본다) */
function numberTokens(s) {
  const t = halfwidth(String(s ?? '').normalize('NFC'));
  const out = [];
  for (const m of t.matchAll(NUM_RE)) {
    const raw = m[1], unit = (m[2] || '').replace(/ /g, '');
    const after = t[m.index + m[0].length] || '';
    let num = raw, parts = [];
    if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw)) num = raw.replace(/,/g, '');
    else if (raw.includes(',')) parts = raw.split(/[.,]/);
    else if (raw.includes('.') && !unit && !/\p{L}/u.test(after)) parts = raw.split('.');
    const [, mult, currency] = unit.match(/^([십백천만억]*)(.*)$/);
    const value = Number(num) * [...mult].reduce((a, c) => a * MULT_VAL[c], 1);
    const amount = (currency && currency !== '%') || mult ? (Number.isFinite(value) && !parts.length ? round2(value) + (currency || '원') : null) : null;
    out.push({num, unit, mult, currency, amount, parts: parts.flatMap(p => [p, String(Number(p))])});
  }
  return out;
}
const numbersIn = s => numberTokens(s).map(t => t.num + t.unit);
/* 한글 수사 금액 · 할인 표현(오천원 · 삼만 원 · 다섯 천원 · 반값 · 무료 · 1+1 …). 금액 뒤에는 끝 · 기호 · 조사만 온다(원두 · 원래는 아니다) */
const SINO_AMOUNT = /(?<![가-힣0-9.,])([일이삼사오육칠팔구십백천만억]+) ?(원|만 ?원|천 ?원|백 ?원|달러|엔|유로)(?=$|[^가-힣]|이|에|으|짜리|씩|부터|까지|대|의|은|을|도|어치|할인|특가|만|입|요|권|로|짜)/g;
const NATIVE_AMOUNT = /(?<![가-힣0-9.,])(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열) ?(원|만 ?원|천 ?원)(?=$|[^가-힣]|이|에|으|짜리|씩|부터|까지|대|의|은|을|도|어치|할인|특가|만|입|요|권|로|짜)/g;
const PROMO_WORDS = /반값|무료|공짜|50%|1\+1/g;
const SINO_DIGIT = Object.freeze({일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9});
const NATIVE_NUM = Object.freeze({한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10});
function sinoValue(s) {
  let total = 0, section = 0, digit = 0;
  for (const ch of s) {
    if (SINO_DIGIT[ch]) digit = SINO_DIGIT[ch];
    else if (ch === '십' || ch === '백' || ch === '천') { section += (digit || 1) * MULT_VAL[ch]; digit = 0; }
    else { total += ((section + digit) || 1) * MULT_VAL[ch]; section = 0; digit = 0; }
  }
  return total + section + digit;
}
/* 화폐 칸(만원 · 천원 · 원 · 달러 …)을 배수와 화폐로 */
const unitOf = u => { const x = u.replace(/ /g, ''); const mult = /^[만천백]/.test(x) && x.length > 1 ? MULT_VAL[x[0]] : 1; return {mult, currency: mult > 1 ? x.slice(1) : x}; };
/* 한글로 쓴 금액 · 할인 표현은 입력 원문에 같은 표현이나 같은 금액이 있을 때만 쓴다 */
function wordAmountsVerified(text, allowed) {
  const t = halfwidth(clean(text));
  const source = allowed.source || '';
  const amounts = allowed.amounts || new Set();
  const seen = (phrase, value, unit) => {
    if (source.includes(phrase.replace(/\s+/g, ''))) return true;
    const {mult, currency} = unitOf(unit);
    return amounts.has(round2(value * mult) + currency);
  };
  for (const m of t.matchAll(SINO_AMOUNT)) if (!seen(m[0], sinoValue(m[1]), m[2])) return false;
  for (const m of t.matchAll(NATIVE_AMOUNT)) if (!seen(m[0], NATIVE_NUM[m[1]], m[2])) return false;
  for (const m of t.matchAll(PROMO_WORDS)) if (!source.includes(m[0])) return false;
  return true;
}
/* 입력 글에서 허용 숫자 표를 만든다: 숫자 → 함께 쓰인 단위 목록. 구성 정수는 단위 없이만 쓸 수 있다.
 * 표에는 정규 금액 묶음(amounts)과 띄어쓰기를 지운 원문(source)도 붙는다 */
function allowedNumbers(inputs) {
  const map = new Map();
  const amounts = new Set();
  const entry = n => { if (!map.has(n)) map.set(n, new Set()); return map.get(n); };
  for (const s of inputs) for (const t of numberTokens(s)) {
    entry(t.num).add(t.unit);
    for (const p of t.parts) entry(p);
    if (t.amount) amounts.add(t.amount);
  }
  map.amounts = amounts;
  map.source = inputs.map(s => halfwidth(clean(s)).replace(/\s+/g, '')).join('\n');
  // 입력에 한글로 쓴 금액(오천원)이 있으면 같은 금액의 숫자 표기(5,000원)도 허용한다
  for (const s of inputs) {
    const t = halfwidth(clean(s));
    for (const m of t.matchAll(SINO_AMOUNT)) { const {mult, currency} = unitOf(m[2]); amounts.add(round2(sinoValue(m[1]) * mult) + currency); }
    for (const m of t.matchAll(NATIVE_AMOUNT)) { const {mult, currency} = unitOf(m[2]); amounts.add(round2(NATIVE_NUM[m[1]] * mult) + currency); }
  }
  return map;
}
function numbersVerified(text, allowed) {
  const amounts = allowed.amounts || new Set();
  for (const t of numberTokens(text)) {
    if (t.amount && amounts.has(t.amount)) continue;
    const units = allowed.get(t.num);
    if (!units) return false;
    if (!t.unit) continue;
    if (units.has(t.unit) || (MULTIPLIERS.includes(t.unit) && units.has(t.unit + '원'))) continue;
    // 입력의 순수 숫자(4500 · 4,500)는 원을 붙여 쓸 수 있다
    if (t.unit === '원' && units.has('')) continue;
    return false;
  }
  return wordAmountsVerified(text, allowed);
}
function verifyAiCaptions(captions, inputs) {
  if (!Array.isArray(captions)) throw fail('VALUE');
  const allowed = allowedNumbers(inputs);
  for (const c of captions) {
    if (typeof c !== 'string' || hasSecret(c) || !clean(c) || hasSecret(clean(c))) throw fail('VALUE');
    if (!numbersVerified(c, allowed)) throw fail('SHORTFORM_UNVERIFIED_FACT');
  }
  return captions.map(clean);
}

/* ── 프레임 나누기 ── */
/* 순열(첫 번째는 원래 차례) */
function* permutations(arr) {
  if (arr.length <= 1) { yield arr.slice(); return; }
  for (let i = 0; i < arr.length; i++) for (const rest of permutations([...arr.slice(0, i), ...arr.slice(i + 1)])) yield [arr[i], ...rest];
}
/* 내용 컷 목록(visualId · minFrames)에 프레임을 나눈다. 끝 장면은 90..105, 합은 450, 주 배경(같은 그림)마다 180 이하 */
function allocateFrames(cuts, endMin = END_MIN) {
  for (let end = endMin; end <= END_MAX; end++) {
    const target = TOTAL_FRAMES - end;
    const frames = cuts.map(c => Math.min(CUT_MAX, Math.max(CUT_MIN, c.minFrames)));
    if (cuts.some(c => c.minFrames > CUT_MAX)) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
    const per = new Map();
    cuts.forEach((c, i) => per.set(c.visualId, (per.get(c.visualId) || 0) + frames[i]));
    if ([...per.values()].some(v => v > VISUAL_CAP)) continue;
    let rest = target - frames.reduce((a, b) => a + b, 0);
    if (rest < 0) continue;
    let moved = true;
    while (rest > 0 && moved) {
      moved = false;
      for (let i = 0; i < cuts.length && rest > 0; i++) {
        if (frames[i] >= CUT_MAX || per.get(cuts[i].visualId) >= VISUAL_CAP) continue;
        frames[i] += 1; per.set(cuts[i].visualId, per.get(cuts[i].visualId) + 1); rest -= 1; moved = true;
      }
    }
    if (rest === 0) return {frames, endFrames: end};
  }
  throw fail('SHORTFORM_PLAN_IMPOSSIBLE');
}

/* ── 계획 검사(계획 · 글자 고치기 · 렌더 직전 공통) ── */
/* 같은 그림(SHA-256)은 다른 자산 번호로 올려도 같은 화면이다 */
const visualKeyOf = c => c.visualSha256 || c.primaryVisualId;
const screenKey = c => [visualKeyOf(c), c.stickerSha256 || c.sticker || '', (c.caption?.lines || []).join('\n')].join('|');
/* 글상자(자막 · 제목): 상자 x · y · w · h가 유한수이고 w · h > 0, 안전 영역 안, 글자 크기가 양수이며 각 줄의 실제 폭이 안전 폭 이하, 글꼴에 있는 글자만 */
const boxOk = b => isObj(b) && [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w > 0 && b.h > 0 &&
  b.x >= SAFE.xMin && b.x + b.w <= SAFE.xMax && b.w <= SAFE.maxWidth && b.y >= SAFE.yMin && b.y + b.h <= SAFE.yMax;
const textBlockOk = blk => boxOk(blk.box) && Number.isFinite(blk.fontSize) && blk.fontSize > 0 &&
  blk.lines.every(l => glyphsOk(l) && textWidth(l, blk.fontSize) <= SAFE.maxWidth);
function validateStoryboard(plan) {
  if (!isObj(plan) || plan.fps !== FPS || !Array.isArray(plan.cuts)) throw fail('SHORTFORM_PLAN_INVALID');
  const cuts = plan.cuts;
  if (cuts.length < 5 || cuts.length > 7) throw fail('SHORTFORM_PLAN_INVALID');
  if (cuts.some(c => !isObj(c))) throw fail('SHORTFORM_PLAN_INVALID');
  if (cuts.reduce((a, c) => a + c.frames, 0) !== TOTAL_FRAMES) throw fail('SHORTFORM_PLAN_INVALID');
  for (const c of cuts) if (!Number.isSafeInteger(c.frames) || c.frames < CUT_MIN || c.frames > CUT_MAX) throw fail('SHORTFORM_PLAN_INVALID');
  const end = cuts[cuts.length - 1];
  if (end.kind !== 'endcard' || end.frames < END_MIN || end.frames > END_MAX || cuts.slice(0, -1).some(c => c.kind === 'endcard')) throw fail('SHORTFORM_PLAN_INVALID');
  // 컷 경계를 넘어 같은 화면(같은 그림 · 스티커 · 자막)이 이어지는 정지 구간
  let run = 0, prev = null;
  for (const c of cuts) {
    const k = screenKey(c);
    run = k === prev ? run + c.frames : c.frames;
    prev = k;
    if (run > FREEZE_MAX) throw fail('SHORTFORM_STATIC_FREEZE');
  }
  for (let i = 1; i < cuts.length; i++) if (cuts[i].primaryVisualId === cuts[i - 1].primaryVisualId) throw fail('SHORTFORM_PLAN_INVALID', {rule: 'consecutivePrimaryCuts'});
  const per = new Map();
  for (const c of cuts) if (c.kind !== 'endcard') per.set(visualKeyOf(c), (per.get(visualKeyOf(c)) || 0) + c.frames);
  if ([...per.values()].some(v => v > VISUAL_CAP)) throw fail('SHORTFORM_PLAN_INVALID', {rule: 'visualCap'});
  for (const c of cuts) {
    const cap = c.caption;
    if (!cap) continue;
    if (!Array.isArray(cap.lines) || !cap.lines.length || cap.lines.length > SUB.maxLines || cap.lines.some(l => typeof l !== 'string' || graphemes(l).length > SUB.maxGraphemes)) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
    if (c.frames < SUB.minFrames) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
    const g = graphemes(cap.lines.join('')).length;
    if (g * FPS > SUB.maxRate * c.frames) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
    if (!textBlockOk(cap)) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
  }
  // 끝 장면의 가게명 제목도 같은 안전 영역 · 실제 글자 폭을 본다
  const t = end.title;
  if (!isObj(t) || !Array.isArray(t.lines) || !t.lines.length || t.lines.length > TITLE.maxLines ||
    t.lines.some(l => typeof l !== 'string' || !l || graphemes(l).length > TITLE.maxGraphemes) || !textBlockOk(t)) throw fail('SHORTFORM_SUBTITLE_OVERFLOW', {rule: 'endcardTitle'});
  const photos = new Set(cuts.filter(c => c.visualKind === 'store_photo').map(c => c.visualSha256));
  const facts = new Set(cuts.flatMap(c => c.caption?.factKeys || []));
  if (photos.size < 1 || facts.size < 2) throw fail('INSUFFICIENT_STORE_ASSETS');
  return true;
}
/* 장면 순서 · 자막이 같은지 보는 열쇠(강조색은 넣지 않는다) */
const storyboardKey = plan => sha256(JSON.stringify(plan.cuts.map(c => [c.kind === 'endcard' ? 'endcard' : c.visualSha256 || c.primaryVisualId, (c.caption?.lines || []).join('\n'), (c.title?.lines || []).join('\n')])));
/* 직전 완료 · 내보낸 실행 5건과 같으면 SHORTFORM_DUPLICATE_STORYBOARD(자기 runId의 이전 판본은 뺀다) */
function assertNotDuplicate(key, runs, selfRunId = null) {
  const recent = (Array.isArray(runs) ? runs : []).filter(r => r.status === 'completed' && r.runId !== selfRunId)
    .sort((a, b) => (b.completedAt || b.createdAt || 0) - (a.completedAt || a.createdAt || 0)).slice(0, 5);
  if (recent.some(r => r.storyboardKey === key)) throw fail('SHORTFORM_DUPLICATE_STORYBOARD');
}

/* ── 계획 만들기 ── */
/* assets: 원장의 자산 행. 마스코트는 반드시 1장 이상(기본 마스코트를 대신 넣지 않는다).
 * totalCents · adapter: 이 실행의 누적 센트와 쓸 어댑터(견적만 더해 상한을 본다. 실행 허용 여부는 assertAdapter가 따로 본다) */
function buildPlan({preset, brief, facts, brand, assets, aiCaptions = null, accent = null, lastPhrase = null, totalCents = 0, adapter = 'local-ffmpeg'}) {
  if (typeof preset !== 'string' || !Object.hasOwn(PRESETS, preset)) throw fail('VALUE');
  const p = PRESETS[preset];
  const b = checkBrief(brief);
  const f = checkFacts(facts || {});
  if (!isObj(brand) || typeof brand.brandName !== 'string' || typeof brand.primary !== 'string' || typeof brand.secondary !== 'string' ||
    !HEX.test(brand.primary) || !HEX.test(brand.secondary)) throw fail('SHORTFORM_BRAND_REQUIRED');
  // 직접 넘어온 가게 정보도 키트 · 직접 입력과 같은 가게명 규칙(비밀 금지 · 정리 뒤 1~40그래핌)을 지킨다
  if (hasSecret(brand.brandName)) throw fail('SECRET_IN_BRIEF');
  const brandName = clean(brand.brandName);
  if (hasSecret(brandName)) throw fail('SECRET_IN_BRIEF');
  if (!brandName || graphemes(brandName).length > 40) throw fail('SHORTFORM_BRAND_REQUIRED');
  brand = {...brand, brandName};
  addCost(totalCents, estimateAdapter(adapter).cents);
  const list = (Array.isArray(assets) ? assets : []).filter(isObj);
  const mascots = list.filter(a => a.kind === 'mascot');
  if (!mascots.length) throw fail('SHORTFORM_MASCOT_REQUIRED');
  // 마스코트와 같은 그림(SHA-256)은 매장 사진으로 세지 않는다
  const mascotShas = new Set(mascots.map(a => a.sha256));
  const photoBySha = new Map();
  for (const a of list) if (a.kind === 'store_photo' && !mascotShas.has(a.sha256) && !photoBySha.has(a.sha256)) photoBySha.set(a.sha256, a);
  const photos = [...photoBySha.values()];
  if (photos.length < 1 || Object.keys(f).length < 2) throw fail('INSUFFICIENT_STORE_ASSETS');
  const mascotBySha = new Map();
  for (const a of mascots) if (!mascotBySha.has(a.sha256)) mascotBySha.set(a.sha256, a);
  const bgMascots = [...mascotBySha.values()];
  const allowed = allowedNumbers([b, brand.brandName, ...Object.values(f)]);
  // 마지막 문구: 직접 쓴 글은 비밀 · 입력에 없는 숫자를 막는다
  let last = p.last;
  if (lastPhrase !== null && lastPhrase !== undefined) {
    if (typeof lastPhrase !== 'string') throw fail('VALUE');
    if (hasSecret(lastPhrase)) throw fail('SECRET_IN_BRIEF');
    last = clean(lastPhrase);
    if (!last) throw fail('VALUE');
    if (hasSecret(last)) throw fail('SECRET_IN_BRIEF');
    if (!numbersVerified(last, allowed)) throw fail('SHORTFORM_UNVERIFIED_FACT');
  }
  const contentCount = p.cuts - 1;
  // 자막 슬롯: 소개 → 사실 → 틀의 채움 문구
  const localSlots = hookText => {
    let slots = hookText ? [{slot: 'hook', text: hookText, source: 'local'}] : [];
    for (const k of FACT_KEYS) if (f[k]) slots.push({slot: k, text: factCaption(k, f[k]), source: 'local'});
    for (const filler of p.fillers) slots.push({slot: 'filler', text: filler, source: 'local'});
    slots = slots.slice(0, contentCount);
    while (slots.length < contentCount) slots.push({slot: 'filler', text: p.fillers[slots.length % p.fillers.length], source: 'local'});
    return slots;
  };
  const hook = hookOf(brief, f);
  const local = localSlots(hook);
  // AI 문구: 비밀이 섞였거나 입력에 없는 숫자 · 금액이 있으면 계획 전체를 멈춘다(조용히 로컬로 바꾸지 않는다).
  // 문자열이 아니거나 안전 영역을 넘거나 사실 슬롯에 그 사실이 없으면 그 슬롯만 로컬 문구로 둔다
  let ai = null;
  if (Array.isArray(aiCaptions)) {
    for (const t of aiCaptions) {
      if (typeof t !== 'string') continue;
      if (hasSecret(t) || hasSecret(clean(t))) throw fail('SECRET_IN_BRIEF');
      if (clean(t) && !numbersVerified(clean(t), allowed)) throw fail('SHORTFORM_UNVERIFIED_FACT');
    }
    ai = local.map((s, i) => {
      const t = aiCaptions[i];
      if (typeof t !== 'string') return s;
      const cleaned = clean(t);
      if (!cleaned || !fits(cleaned)) return s;
      // 사실 슬롯은 그 사실을 품을 때만 AI 문구로 바꾼다(노출 사실 2종 유지)
      if (FACT_KEYS.includes(s.slot) && !factIn(cleaned, f[s.slot])) return s;
      return {...s, text: cleaned, source: 'ai'};
    });
    if (!ai.some(s => s.source === 'ai')) ai = null;
  }
  // 주 배경 차례: 매장 사진과 마스코트를 번갈아(인접 중복 없음)
  const visuals = [];
  const longest = Math.max(photos.length, bgMascots.length);
  for (let i = 0; i < longest; i++) { if (photos[i]) visuals.push(photos[i]); if (bgMascots[i]) visuals.push(bgMascots[i]); }
  const picks = Array.from({length: contentCount}, (_, i) => visuals[i % visuals.length]);
  const sticker = mascots[0];
  // 프레임 나누기: AI 문구가 안 맞으면 로컬 문구로, 그래도 안 되면 짧은 소개 · 채움 문구로 되돌려 다시 나눈다
  // (짧은 소개도 잘린 뒷부분이 뜻을 뒤집으면 쓰지 않는다)
  const shortHook = hook ? safeCut(hook, SUB.maxGraphemes) : null;
  const attempts = [ai, local, shortHook ? localSlots(shortHook) : null, hook ? localSlots('') : null].filter(Boolean);
  let fitted = null, frames = null, endFrames = null, lastErr = null;
  for (const slots of attempts) {
    try {
      const fit = slots.map(s => ({...s, fit: fitCaption(s.text)}));
      // 한 배경에 긴 자막이 몰려 그 배경이 180프레임을 넘으면, 소개는 첫 컷에 두고 나머지 슬롯 순서를 바꿔 다른 배경에 나눠 본다
      const head = fit[0]?.slot === 'hook' ? 1 : 0;
      let placed = null;
      for (const order of permutations(fit.slice(head).map((_, i) => i + head))) {
        const seq = [...fit.slice(0, head), ...order.map(i => fit[i])];
        const pre = picks.map((v, i) => ({visualId: v.sha256 || v.assetId, minFrames: captionMinFrames(seq[i].fit.lines.join(''))}));
        try { placed = {seq, ...allocateFrames(pre)}; break; } catch (e) { if (e?.code !== 'SHORTFORM_PLAN_IMPOSSIBLE') throw e; lastErr = e; }
      }
      if (!placed) continue;
      ({frames, endFrames} = placed);
      fitted = placed.seq;
      break;
    } catch (e) {
      if (e?.code !== 'SHORTFORM_PLAN_IMPOSSIBLE' && e?.code !== 'SHORTFORM_SUBTITLE_OVERFLOW') throw e;
      lastErr = e;
    }
  }
  if (!fitted) throw lastErr || fail('SHORTFORM_PLAN_IMPOSSIBLE');
  const endFit = fitCaption(last);
  if (captionMinFrames(endFit.lines.join('')) > endFrames) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
  const title = fitTitle(brandName);
  const colors = accentChoices(brand);
  const acc = accent ? String(accent).toUpperCase() : colors[0];
  if (!colors.includes(acc)) throw fail('VALUE');
  let at = 0;
  const cuts = picks.map((v, i) => {
    const onPhoto = v.kind === 'store_photo';
    const c = {index: i, kind: 'content', primaryVisualId: v.assetId, visualKind: v.kind, visualSha256: v.sha256,
      sticker: onPhoto ? sticker.assetId : null, stickerSha256: onPhoto ? sticker.sha256 || null : null, frames: frames[i], startFrame: at,
      caption: {text: fitted[i].text, lines: fitted[i].fit.lines, fontSize: fitted[i].fit.fontSize, box: fitted[i].fit.box, source: fitted[i].source, slot: fitted[i].slot,
        factKeys: matchedFactKeys(fitted[i].text, f)}};
    at += frames[i];
    return c;
  });
  cuts.push({index: cuts.length, kind: 'endcard', primaryVisualId: 'endcard', visualKind: 'endcard', visualSha256: null, sticker: null, stickerSha256: null, frames: endFrames, startFrame: at,
    caption: {text: last, lines: endFit.lines, fontSize: endFit.fontSize, box: endFit.box, source: lastPhrase == null ? 'local' : 'user', slot: 'last', factKeys: matchedFactKeys(last, f)},
    title: {lines: title.lines, fontSize: title.fontSize, box: title.box}});
  const plan = finishPlan({preset, fps: FPS, totalFrames: TOTAL_FRAMES, brief: b, facts: f, brand, accent: acc, accentChoices: colors, lastPhrase: last, cuts});
  validateStoryboard(plan);
  return plan;
}
/* 노출 구간 · 고유 자산 수 · AI 문구 채택 여부를 다시 계산한다 */
function finishPlan(plan) {
  const photos = new Map(), facts = new Map();
  for (const c of plan.cuts) {
    const span = {fromFrame: c.startFrame, toFrame: c.startFrame + c.frames};
    if (c.visualKind === 'store_photo') { const row = photos.get(c.primaryVisualId) || {assetId: c.primaryVisualId, sha256: c.visualSha256, spans: []}; row.spans.push(span); photos.set(c.primaryVisualId, row); }
    for (const k of c.caption?.factKeys || []) { const row = facts.get(k) || {key: k, spans: []}; row.spans.push(span); facts.set(k, row); }
  }
  plan.usedStoreAssets = {photos: [...photos.values()], facts: [...facts.values()]};
  plan.uniqueStoreAssetCount = photos.size + facts.size;
  plan.aiCopyAdopted = plan.cuts.some(c => c.caption?.source === 'ai');
  plan.stickerFrames = plan.cuts.filter(c => c.sticker).reduce((a, c) => a + c.frames, 0);
  plan.storyboardKey = storyboardKey(plan);
  return plan;
}
/* 글자 고치기: 자막(컷 번호 → 글) · 강조색 · 마지막 문구만 바꾼다. 컷 길이 · 배경은 그대로 두고 전체 검사를 다시 한다.
 * 글이 그대로인 자막은 출처(AI · 로컬)를 바꾸지 않는다 */
function reviseCaptions(plan, edits) {
  if (!isObj(edits) || !Object.keys(edits).every(k => ['captions', 'accent', 'lastPhrase'].includes(k))) throw fail('VALUE');
  const next = JSON.parse(JSON.stringify(plan));
  let changed = false;
  if (edits.captions !== undefined) {
    if (!isObj(edits.captions)) throw fail('VALUE');
    for (const [k, v] of Object.entries(edits.captions)) {
      const i = Number(k);
      if (!/^\d$/.test(k) || i >= next.cuts.length - 1 || typeof v !== 'string') throw fail('VALUE');
      if (hasSecret(v)) throw fail('VALUE');
      const text = clean(v);
      if (!text || hasSecret(text)) throw fail('VALUE');
      const cut = next.cuts[i];
      if (cut.caption && text === cut.caption.text) continue;
      const fit = fitCaption(text);
      if (captionMinFrames(fit.lines.join('')) > cut.frames) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
      cut.caption = {text, lines: fit.lines, fontSize: fit.fontSize, box: fit.box, source: 'user', slot: cut.caption?.slot, factKeys: []};
      changed = true;
    }
  }
  if (edits.lastPhrase !== undefined) {
    if (typeof edits.lastPhrase !== 'string' || hasSecret(edits.lastPhrase)) throw fail('VALUE');
    const text = clean(edits.lastPhrase);
    if (!text || hasSecret(text)) throw fail('VALUE');
    const end = next.cuts[next.cuts.length - 1];
    if (!end.caption || text !== end.caption.text) {
      const fit = fitCaption(text);
      if (captionMinFrames(fit.lines.join('')) > end.frames) throw fail('SHORTFORM_SUBTITLE_OVERFLOW');
      end.caption = {text, lines: fit.lines, fontSize: fit.fontSize, box: fit.box, source: 'user', slot: 'last', factKeys: []};
      next.lastPhrase = text;
      changed = true;
    }
  }
  if (edits.accent !== undefined) {
    const acc = typeof edits.accent === 'string' ? edits.accent.toUpperCase() : '';
    if (!next.accentChoices.includes(acc)) throw fail('VALUE');
    // 지금 강조색과 같으면(대소문자 무시) 바뀐 것으로 세지 않는다
    if (acc !== String(next.accent || '').toUpperCase()) { next.accent = acc; changed = true; }
  }
  if (!changed) throw fail('VALUE');
  // 모든 컷(끝 장면 포함)의 노출 사실을 자막 글에서 다시 찾는다
  for (const c of next.cuts) if (c.caption) c.caption.factKeys = matchedFactKeys(c.caption.text, plan.facts);
  // 고친 자막에도 입력에 없는 숫자는 넣지 않는다(직접 쓴 글은 가게 사실 · 소개의 숫자만)
  const inputs = [plan.brief, plan.brand.brandName, ...Object.values(plan.facts)];
  verifyAiCaptions(next.cuts.map(c => c.caption.text), inputs);
  finishPlan(next);
  validateStoryboard(next);
  return next;
}

module.exports = {PRESETS, PRESET_IDS, FACT_KEYS, FPS, TOTAL_FRAMES, CUT_MIN, CUT_MAX, END_MIN, END_MAX, VISUAL_CAP, FREEZE_MAX, SAFE, SUB, TITLE, COST_CAP_CENTS,
  FONT_FILE, ADAPTERS, BRAND_KIT_READ_KEYS, loadFont, textWidth, wrapLines, fitCaption, fitTitle, captionMinFrames, estimateAdapter, assertAdapter, assertCost, addCost,
  brandFromKit, readBrandKit, brandFromManual, accentChoices, checkFacts, checkBrief, hookOf, numbersIn, numberTokens, allowedNumbers, numbersVerified, verifyAiCaptions,
  matchedFactKeys, allocateFrames, validateStoryboard, screenKey, storyboardKey, assertNotDuplicate, buildPlan, finishPlan, reviseCaptions, graphemes, clean};
